import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCentreDb } from "@/backend/db";
import { requireRole } from "@/backend/utils/authGuard";
import { loadProofs } from "@/backend/utils/proofs";
import { orderWindow } from "@/backend/utils/orderLimit";
import type { SessionUser } from "@/backend/utils/session";

// Status ka kram. OTP wale status (driver_assigned, *_otp_verified) yahan se set nahi hote.
const FLOW = [
  "pending", "driver_assigned", "pickup_otp_verified", "in_transit", "at_centre", "inspection",
  "repair_in_progress", "quality_check", "ready_for_delivery", "delivery_otp_verified", "completed",
];
const GUARDED = ["driver_assigned", "pickup_otp_verified", "delivery_otp_verified"];
const CLOSED = ["completed", "cancelled", "rejected"];

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

const serverError = (label: string, err: unknown) => {
  console.error(label, err);
  return json({ error: "Something went wrong. Please try again." }, 500);
};

const stale = () => json({ error: "This order has changed. Please refresh and try again." }, 409);

async function centreGuard(request: NextRequest) {
  const guard = await requireRole(request, ["owner", "manager"]);
  if (!guard.ok) return { response: guard.response } as const;

  const tenantId = guard.user.tenantId;
  if (!tenantId) return { response: json({ error: "Forbidden" }, 403) } as const;

  const tenant = await getCentreDb()
    .prepare("SELECT status, subscription_expires_at, current_plan_id FROM tenants WHERE id = ? AND deleted_at IS NULL")
    .bind(tenantId)
    .first<{ status: string; subscription_expires_at: string | null; current_plan_id: string | null }>();
  if (!tenant) return { response: json({ error: "Forbidden" }, 403) } as const;

  const today = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const locked =
    tenant.status !== "Active" ||
    (!!tenant.subscription_expires_at && tenant.subscription_expires_at.slice(0, 10) < today);

  return { user: guard.user, tenantId, tenant, locked } as const;
}

const eventStatement = (db: D1Database, orderId: string, user: SessionUser, at: string, text: string) =>
  // updated_at = at matlab upar wala UPDATE isi request me hua hai, tabhi event likho.
  db
    .prepare(
      `INSERT INTO order_events (id, order_id, at, by_user_id, by_name, role, text)
       SELECT ?, id, ?, ?, ?, ?, ? FROM orders WHERE id = ? AND updated_at = ?`
    )
    .bind(crypto.randomUUID(), at, user.id, user.name, user.role, text, orderId, at);

type Row = Record<string, string | number | null>;

const displayDate = (value: string) =>
  new Date(`${value}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "2-digit", month: "short", year: "numeric", timeZone: "UTC",
  });

/* GET /api/centre/orders  (owner, manager) */
export async function listOrders(request: NextRequest): Promise<NextResponse> {
  try {
    const guard = await centreGuard(request);
    if ("response" in guard) return guard.response!;
    if (guard.locked) return json({ error: "Your plan has ended or the centre is suspended." }, 403);

    const db = getCentreDb();
    const [orders, events, reviews] = await db.batch([
      db
        .prepare(
          `SELECT o.*, s.name AS supervisor_name, r.name AS responder_name, r.role AS responder_role,
                  c.name AS completer_name, c.role AS completer_role
           FROM orders o
           LEFT JOIN users s ON s.id = o.supervised_by
           LEFT JOIN users r ON r.id = o.responded_by_id
           LEFT JOIN users c ON c.id = o.completed_by_id
           WHERE o.tenant_id = ? ORDER BY o.created_at DESC LIMIT 500`
        )
        .bind(guard.tenantId),
      db
        .prepare(
          `SELECT e.order_id, e.at, e.by_name, e.role, e.text FROM order_events e
           JOIN orders o ON o.id = e.order_id WHERE o.tenant_id = ? ORDER BY e.at`
        )
        .bind(guard.tenantId),
      db
        .prepare("SELECT order_id, rating, comment, created_at FROM reviews WHERE tenant_id = ?")
        .bind(guard.tenantId),
    ]);

    const eventRows = events.results as Row[];
    const proofs = await loadProofs(db, "o.tenant_id = ?", guard.tenantId);
    const actor = (name: unknown, role: unknown, at: unknown) =>
      name ? { name: String(name), role: String(role), at: String(at) } : undefined;

    const list = (orders.results as Row[]).map((o) => ({
      id: o.id,
      tenantId: o.tenant_id,
      customer: { name: o.customer_name, mobile: o.customer_mobile },
      vehicle: {
        type: o.vehicle_type, brand: o.brand, model: o.model,
        registrationNo: o.registration_no, year: o.year ?? undefined,
      },
      service: o.service,
      date: displayDate(String(o.service_date)),
      timeSlot: o.time_slot ?? undefined,
      amount: o.amount,
      notes: o.notes ?? undefined,
      status: o.status,
      source: o.source,
      assignedStaffId: o.assigned_staff_id ?? undefined,
      rejectionReply: o.rejection_reply ?? undefined,
      createdBy: actor(o.created_by_name, o.created_by_role, o.created_at),
      supervisedBy: o.supervisor_name ?? undefined,
      respondedBy: actor(o.responder_name, o.responder_role, o.responded_at),
      respondedAt: o.responded_at ?? undefined,
      completedBy: actor(o.completer_name, o.completer_role, o.completed_at),
      pickup:
        o.pickup_lat !== null && o.pickup_lng !== null
          ? { lat: o.pickup_lat, lng: o.pickup_lng, address: o.pickup_address ?? "" }
          : undefined,
      review: (() => {
        const r = (reviews.results as Row[]).find((x) => x.order_id === o.id);
        return r ? { rating: r.rating, comment: r.comment, createdAt: r.created_at } : undefined;
      })(),
      proofs: proofs.get(String(o.id)),
      history: eventRows
        .filter((e) => e.order_id === o.id)
        .map((e) => ({ at: e.at, by: e.by_name, role: e.role, text: e.text })),
    }));

    return json({ orders: list });
  } catch (err) {
    return serverError("listOrders failed", err);
  }
}

const createSchema = z.object({
  customer: z.object({
    name: z.string().trim().min(2).max(100),
    mobile: z.string().regex(/^[6-9]\d{9}$/),
  }),
  vehicle: z.object({
    type: z.string().trim().min(1).max(30),
    brand: z.string().trim().min(1).max(32),
    model: z.string().trim().min(1).max(32),
    registrationNo: z.string().trim().regex(/^[A-Z0-9-]{4,15}$/),
    year: z.number().int().min(1950).max(2100).optional(),
  }),
  service: z.string().trim().min(1).max(60),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amount: z.number().int().min(0).max(10_000_000),
  notes: z.string().trim().max(500).optional(),
  assignedStaffId: z.string().max(64).optional(),
  pickup: z
    .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), address: z.string().max(300) })
    .optional(),
});

const findStaff = (tenantId: string, id: string) =>
  getCentreDb()
    .prepare(
      "SELECT id, name FROM users WHERE id = ? AND tenant_id = ? AND role = 'staff' AND status = 'Active' AND deleted_at IS NULL"
    )
    .bind(id, tenantId)
    .first<{ id: string; name: string }>();

/* POST /api/centre/orders  (walk-in ya phone order) */
export async function createCentreOrder(request: NextRequest): Promise<NextResponse> {
  try {
    const guard = await centreGuard(request);
    if ("response" in guard) return guard.response!;
    if (guard.locked) return json({ error: "Your plan has ended or the centre is suspended." }, 403);
    const { user, tenantId, tenant } = guard;

    const parsed = createSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return json({ error: "Please check the order details." }, 400);
    const d = parsed.data;

    let staff: { id: string; name: string } | null = null;
    if (d.assignedStaffId) {
      staff = await findStaff(tenantId, d.assignedStaffId);
      if (!staff) return json({ error: "That staff member is not available." }, 400);
    }

    const db = getCentreDb();
    const plan = await db
      .prepare("SELECT months, days, order_limit FROM plans WHERE id = ?")
      .bind(tenant.current_plan_id)
      .first<{ months: number; days: number; order_limit: number }>();
    const limit = plan?.order_limit ?? 0;
    const now = new Date().toISOString();
    const window = orderWindow(plan?.months ?? 0, plan?.days ?? 0, tenant.subscription_expires_at ?? now);

    const id = `BK${crypto.randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase()}`;

    const statements = [
      db
        .prepare(
          `INSERT INTO orders (
             id, tenant_id, customer_name, customer_mobile, vehicle_type, brand, model, registration_no, year,
             service, service_date, amount, notes, status, source, pickup_lat, pickup_lng, pickup_address,
             assigned_staff_id, supervised_by, created_by_id, created_by_name, created_by_role,
             created_at, updated_at)
           SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'centre', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
           WHERE ? = 0 OR (
             SELECT COUNT(*) FROM orders
             WHERE tenant_id = ? AND status NOT IN ('cancelled', 'rejected') AND created_at >= ? AND created_at < ?
           ) < ?`
        )
        .bind(
          id, tenantId, d.customer.name, d.customer.mobile, d.vehicle.type, d.vehicle.brand, d.vehicle.model,
          d.vehicle.registrationNo, d.vehicle.year ?? null, d.service, d.date, d.amount, d.notes || null,
          staff ? "driver_assigned" : "pending", d.pickup?.lat ?? null, d.pickup?.lng ?? null,
          d.pickup?.address ?? null, staff?.id ?? null,
          user.role === "manager" ? user.id : null, user.id, user.name, user.role, now, now,
          limit, tenantId, window.from, window.to, limit
        ),
      eventStatement(db, id, user, now, "Order created"),
    ];
    if (staff) statements.push(eventStatement(db, id, user, now, `Assigned to ${staff.name}`));

    const [inserted] = await db.batch(statements);
    if (!inserted.meta.changes) {
      return json({ error: "You have used all the orders in your plan for this month." }, 409);
    }
    return json({ id }, 201);
  } catch (err) {
    return serverError("createCentreOrder failed", err);
  }
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("accept") }),
  z.object({ action: z.literal("reject"), reply: z.string().trim().min(1).max(500) }),
  z.object({ action: z.literal("assign"), staffId: z.string().min(1).max(64) }),
  z.object({ action: z.literal("status"), to: z.string().max(40) }),
]);

/* PATCH /api/centre/orders/[id] */
export async function updateOrder(request: NextRequest, id: string): Promise<NextResponse> {
  try {
    const guard = await centreGuard(request);
    if ("response" in guard) return guard.response!;
    if (guard.locked) return json({ error: "Your plan has ended or the centre is suspended." }, 403);
    const { user, tenantId } = guard;

    const parsed = actionSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return json({ error: "Invalid request." }, 400);
    const a = parsed.data;

    const db = getCentreDb();
    const order = await db
      .prepare("SELECT status FROM orders WHERE id = ? AND tenant_id = ?")
      .bind(id, tenantId)
      .first<{ status: string }>();
    if (!order) return json({ error: "Order not found." }, 404);

    const from = order.status;
    const now = new Date().toISOString();
    const supervisor = user.role === "manager" ? user.id : null;
    const set: Record<string, string | number | null> = {};
    let text = "";

    if (a.action === "accept" || a.action === "reject") {
      if (from !== "requested") return stale();
      set.status = a.action === "accept" ? "pending" : "rejected";
      set.responded_by_id = user.id;
      set.responded_at = now;
      if (a.action === "reject") set.rejection_reply = a.reply;
      text = a.action === "accept" ? "Booking request accepted" : `Booking request rejected: ${a.reply}`;
    } else if (a.action === "assign") {
      if (from === "requested" || CLOSED.includes(from)) return stale();
      const staff = await findStaff(tenantId, a.staffId);
      if (!staff) return json({ error: "That staff member is not available." }, 400);
      set.assigned_staff_id = staff.id;
      if (from === "pending" || from === "driver_assigned") {
        set.status = "driver_assigned";
      }
      text = `Assigned to ${staff.name}`;
    } else {
      const next = FLOW[FLOW.indexOf(from) + 1];
      const allowed =
        from !== "requested" && !CLOSED.includes(from) &&
        (a.to === "cancelled" || (FLOW.includes(from) && a.to === next && !GUARDED.includes(a.to)));
      if (!allowed) return stale();
      set.status = a.to;
      if (a.to === "completed") {
        set.completed_by_id = user.id;
        set.completed_at = now;
      }
      text = `Status changed to ${a.to.replaceAll("_", " ")}`;
    }

    set.updated_at = now;
    const columns = Object.keys(set); // column naam upar code se aate hain, user input se nahi

    // Naya assignment: purana pickup OTP aur galat attempts hata do.
    if (a.action === "assign" && (from === "pending" || from === "driver_assigned")) {
      await db.batch([
        db.prepare("DELETE FROM order_otps WHERE order_id = ? AND kind = 'pickup'").bind(id),
        db.prepare("DELETE FROM order_proofs WHERE order_id = ? AND kind = 'pickup'").bind(id), // naya staff nayi photo lega
      ]);
    }

    const [updated] = await db.batch([
      db
        .prepare(
          `UPDATE orders SET ${columns.map((c) => `${c} = ?`).join(", ")},
             supervised_by = COALESCE(supervised_by, ?)
           WHERE id = ? AND tenant_id = ? AND status = ?`
        )
        .bind(...columns.map((c) => set[c]), supervisor, id, tenantId, from),
      eventStatement(db, id, user, now, text),
    ]);

    return updated.meta.changes ? json({ ok: true }) : stale();
  } catch (err) {
    return serverError("updateOrder failed", err);
  }
}
