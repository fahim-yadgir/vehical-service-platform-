import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCentreDb } from "@/backend/db";
import { requireRole } from "@/backend/utils/authGuard";
import { loadProofs } from "@/backend/utils/proofs";
import { checkOtp, completeOtp, ensureOtps } from "@/backend/utils/orderOtp";

// Staff sirf ye kadam khud badha sakta hai. Baaki workshop ke status manager/owner badalte hain.
const STAFF_STEPS: Record<string, string> = {
  pickup_otp_verified: "in_transit",
  in_transit: "at_centre",
  delivery_otp_verified: "completed",
};

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

const serverError = (label: string, err: unknown) => {
  console.error(label, err);
  return json({ error: "Something went wrong. Please try again." }, 500);
};

type Row = Record<string, string | number | null>;

async function staffGuard(request: NextRequest) {
  const guard = await requireRole(request, ["staff"]);
  if (!guard.ok) return { response: guard.response } as const;

  const tenantId = guard.user.tenantId;
  if (!tenantId) return { response: json({ error: "Forbidden" }, 403) } as const;

  const db = getCentreDb();
  const [tenant, me] = await Promise.all([
    db
      .prepare(
        `SELECT t.name, t.status, t.subscription_expires_at,
           (SELECT name FROM users WHERE tenant_id = t.id AND role = 'owner' LIMIT 1) AS owner
         FROM tenants t WHERE t.id = ? AND t.deleted_at IS NULL`
      )
      .bind(tenantId)
      .first<{ name: string; status: string; subscription_expires_at: string | null; owner: string | null }>(),
    db
      .prepare("SELECT name, mobile, email, created_at FROM users WHERE id = ?")
      .bind(guard.user.id)
      .first<{ name: string; mobile: string; email: string | null; created_at: string }>(),
  ]);
  if (!tenant || !me) return { response: json({ error: "Forbidden" }, 403) } as const;

  const today = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const locked =
    tenant.status !== "Active" ||
    (!!tenant.subscription_expires_at && tenant.subscription_expires_at.slice(0, 10) < today);

  return { user: guard.user, tenantId, tenant, me, locked } as const;
}

/* GET /api/centre/staff-orders  (sirf apne assigned orders) */
export async function listStaffOrders(request: NextRequest): Promise<NextResponse> {
  try {
    const guard = await staffGuard(request);
    if ("response" in guard) return guard.response!;
    const { user, tenantId, tenant, me, locked } = guard;

    const profile = {
      me: {
        id: user.id, tenantId, name: me.name, mobile: me.mobile, email: me.email ?? undefined,
        role: "staff", status: "Active", createdAt: me.created_at.slice(0, 10),
      },
      tenant: { id: tenantId, name: tenant.name, owner: tenant.owner ?? "" },
      locked,
    };
    if (locked) return json({ ...profile, orders: [] });

    const db = getCentreDb();
    const { results } = await db
      .prepare(
        `SELECT * FROM orders WHERE tenant_id = ? AND assigned_staff_id = ?
         ORDER BY created_at DESC LIMIT 200`
      )
      .bind(tenantId, user.id)
      .all<Row>();
    const orders = results ?? [];

    await ensureOtps(db, "pickup", orders.filter((o) => o.status === "driver_assigned").map((o) => String(o.id)));

    const [events, otps] = await db.batch([
      db
        .prepare(
          `SELECT e.order_id, e.at, e.by_name, e.role, e.text FROM order_events e
           JOIN orders o ON o.id = e.order_id WHERE o.tenant_id = ? AND o.assigned_staff_id = ? ORDER BY e.at`
        )
        .bind(tenantId, user.id),
      db
        .prepare(
          `SELECT p.order_id, p.code FROM order_otps p JOIN orders o ON o.id = p.order_id
           WHERE o.tenant_id = ? AND o.assigned_staff_id = ? AND o.status = 'driver_assigned'
             AND p.kind = 'pickup' AND p.used_at IS NULL`
        )
        .bind(tenantId, user.id),
    ]);
    const eventRows = events.results as Row[];
    const otpRows = otps.results as Row[];

    const proofs = await loadProofs(db, "o.tenant_id = ? AND o.assigned_staff_id = ?", tenantId, user.id);

    return json({
      ...profile,
      orders: orders.map((o) => ({
        id: o.id,
        tenantId: o.tenant_id,
        customer: { name: o.customer_name, mobile: o.customer_mobile },
        vehicle: {
          type: o.vehicle_type, brand: o.brand, model: o.model,
          registrationNo: o.registration_no, year: o.year ?? undefined,
        },
        service: o.service,
        date: new Date(`${o.service_date}T00:00:00Z`).toLocaleDateString("en-GB", {
          day: "2-digit", month: "short", year: "numeric", timeZone: "UTC",
        }),
        timeSlot: o.time_slot ?? undefined,
        amount: o.amount,
        notes: o.notes ?? undefined,
        status: o.status,
        assignedStaffId: o.assigned_staff_id,
        createdBy: { name: o.created_by_name, role: o.created_by_role, at: o.created_at },
        pickup:
          o.pickup_lat !== null && o.pickup_lng !== null
            ? { lat: o.pickup_lat, lng: o.pickup_lng, address: o.pickup_address ?? "" }
            : undefined,
        // Pickup OTP photo save hone ke baad hi dikhta hai.
        proofs: proofs.get(String(o.id)),
        pickupOtp: proofs.get(String(o.id))?.pickup ? otpRows.find((p) => p.order_id === o.id)?.code : undefined,
        history: eventRows
          .filter((e) => e.order_id === o.id)
          .map((e) => ({ at: e.at, by: e.by_name, role: e.role, text: e.text })),
      })),
    });
  } catch (err) {
    return serverError("listStaffOrders failed", err);
  }
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("delivery_otp"), code: z.string().regex(/^\d{4}$/) }),
  z.object({ action: z.literal("status"), to: z.string().max(40) }),
]);

/* PATCH /api/centre/staff-orders/[id] */
export async function updateStaffOrder(request: NextRequest, id: string): Promise<NextResponse> {
  try {
    const guard = await staffGuard(request);
    if ("response" in guard) return guard.response!;
    const { user, tenantId, locked } = guard;
    if (locked) return json({ error: "The service centre is paused." }, 403);

    const parsed = actionSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return json({ error: "Invalid request." }, 400);
    const a = parsed.data;

    const db = getCentreDb();
    const order = await db
      .prepare("SELECT status FROM orders WHERE id = ? AND tenant_id = ? AND assigned_staff_id = ?")
      .bind(id, tenantId, user.id)
      .first<{ status: string }>();
    if (!order) return json({ error: "Order not found." }, 404);

    const stale = () => json({ error: "This order has changed. Please refresh." }, 409);

    if (a.action === "delivery_otp") {
      if (order.status !== "ready_for_delivery") return stale();
      const result = await checkOtp(db, id, "delivery", a.code);
      if (!result.ok) return json({ error: result.error }, 400);
      const done = await completeOtp(db, { orderId: id, kind: "delivery", userId: user.id, userName: user.name, role: user.role });
      return done ? json({ ok: true }) : stale();
    }

    if (STAFF_STEPS[order.status] !== a.to) return stale();

    const now = new Date().toISOString();
    const completed = a.to === "completed";
    const [updated] = await db.batch([
      db
        .prepare(
          `UPDATE orders SET status = ?, updated_at = ?,
             completed_by_id = COALESCE(?, completed_by_id), completed_at = COALESCE(?, completed_at)
           WHERE id = ? AND status = ?`
        )
        .bind(a.to, now, completed ? user.id : null, completed ? now : null, id, order.status),
      db
        .prepare(
          `INSERT INTO order_events (id, order_id, at, by_user_id, by_name, role, text)
           SELECT ?, id, ?, ?, ?, ?, ? FROM orders WHERE id = ? AND updated_at = ?`
        )
        .bind(crypto.randomUUID(), now, user.id, user.name, user.role, `Status changed to ${a.to.replaceAll("_", " ")}`, id, now),
    ]);

    return updated.meta.changes ? json({ ok: true }) : stale();
  } catch (err) {
    return serverError("updateStaffOrder failed", err);
  }
}
