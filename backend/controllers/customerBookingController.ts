import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCentreDb, getCustomerDb } from "@/backend/db";
import { LISTED, todayIst } from "@/backend/controllers/publicCentreController";
import { requireCustomer } from "@/backend/utils/customerSession";
import { orderWindow } from "@/backend/utils/orderLimit";
import { saveReview } from "@/backend/controllers/reviewController";
import { loadProofs } from "@/backend/utils/proofs";
import { checkOtp, completeOtp, ensureOtps } from "@/backend/utils/orderOtp";

// Ek customer ke ek saath itne hi khule bookings, taaki koi centre ki plan limit bhar na de.
const MAX_OPEN_BOOKINGS = 5;
const CANCELLABLE = ["requested", "pending", "driver_assigned"];

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

const serverError = (label: string, err: unknown) => {
  console.error(label, err);
  return json({ error: "Something went wrong. Please try again." }, 500);
};

const createSchema = z.object({
  centreId: z.string().trim().min(1).max(64),
  vehicleId: z.string().trim().min(1).max(64),
  rateId: z.string().trim().min(1).max(64),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date."),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose the pickup time."),
  notes: z.string().trim().max(500).optional(),
  pickup: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    address: z.string().trim().min(1, "Set your pickup location.").max(300),
  }),
});

type OrderRow = {
  id: string;
  tenant_id: string;
  centre_name: string;
  customer_name: string;
  customer_mobile: string;
  vehicle_type: string;
  vehicle_category: string;
  brand: string;
  model: string;
  registration_no: string;
  year: number | null;
  service: string;
  service_date: string;
  time_slot: string | null;
  amount: number;
  notes: string | null;
  status: string;
  rejection_reply: string | null;
  pickup_lat: number | null;
  pickup_lng: number | null;
  pickup_address: string | null;
  created_by_name: string;
  created_by_role: string;
  created_at: string;
};

type StaffRow = { order_id: string; name: string; mobile: string };
type ReviewRow = { order_id: string; rating: number; comment: string; created_at: string };
type CodeRow = { order_id: string; code: string };

type EventRow = { order_id: string; at: string; by_name: string; role: string; text: string };

/* GET /api/customer/bookings */
export async function listBookings(request: NextRequest): Promise<NextResponse> {
  try {
    const guard = await requireCustomer(request);
    if (!guard.ok) return guard.response;

    const db = getCentreDb();
    const mine = guard.customer.id;

    // Delivery OTP customer ko dikhta hai; gaadi ready hote hi bana do.
    const ready = await db
      .prepare("SELECT id FROM orders WHERE customer_id = ? AND status = 'ready_for_delivery'")
      .bind(mine)
      .all<{ id: string }>();
    await ensureOtps(db, "delivery", (ready.results ?? []).map((o) => o.id));

    const [orders, events, staff, codes, reviews] = await db.batch([
      db
        .prepare(
          `SELECT o.*, t.name AS centre_name FROM orders o JOIN tenants t ON t.id = o.tenant_id
           WHERE o.customer_id = ? ORDER BY o.created_at DESC LIMIT 100`
        )
        .bind(mine),
      db
        .prepare(
          `SELECT e.order_id, e.at, e.by_name, e.role, e.text FROM order_events e
           JOIN orders o ON o.id = e.order_id WHERE o.customer_id = ? ORDER BY e.at`
        )
        .bind(mine),
      db
        .prepare(
          `SELECT o.id AS order_id, u.name, u.mobile FROM orders o JOIN users u ON u.id = o.assigned_staff_id
           WHERE o.customer_id = ? AND o.status NOT IN ('completed', 'cancelled', 'rejected')`
        )
        .bind(mine),
      db
        .prepare(
          `SELECT p.order_id, p.code FROM order_otps p JOIN orders o ON o.id = p.order_id
           WHERE o.customer_id = ? AND o.status = 'ready_for_delivery' AND p.kind = 'delivery' AND p.used_at IS NULL`
        )
        .bind(mine),
      db
        .prepare(
          `SELECT r.order_id, r.rating, r.comment, r.created_at FROM reviews r
           JOIN orders o ON o.id = r.order_id WHERE o.customer_id = ?`
        )
        .bind(mine),
    ]);

    const eventRows = events.results as EventRow[];

    const proofs = await loadProofs(db, "o.customer_id = ?", mine);

    // Shape wahi hai jo frontend ka `Order` type maangta hai.
    const bookings = (orders.results as OrderRow[]).map((o) => ({
      id: o.id,
      tenantId: o.tenant_id,
      centreName: o.centre_name,
      customer: { name: o.customer_name, mobile: o.customer_mobile },
      vehicle: {
        type: o.vehicle_type,
        category: o.vehicle_category,
        brand: o.brand,
        model: o.model,
        registrationNo: o.registration_no,
        year: o.year ?? undefined,
      },
      service: o.service,
      date: new Date(`${o.service_date}T00:00:00Z`).toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }),
      timeSlot: o.time_slot ?? undefined,
      amount: o.amount,
      notes: o.notes ?? undefined,
      status: o.status,
      rejectionReply: o.rejection_reply ?? undefined,
      createdBy: { name: o.created_by_name, role: o.created_by_role, at: o.created_at },
      history: eventRows
        .filter((e) => e.order_id === o.id)
        .map((e) => ({ at: e.at, by: e.by_name, role: e.role, text: e.text })),
      pickup:
        o.pickup_lat !== null && o.pickup_lng !== null
          ? { lat: o.pickup_lat, lng: o.pickup_lng, address: o.pickup_address ?? "" }
          : undefined,
      source: "customer",
      staff: (staff.results as StaffRow[]).find((s) => s.order_id === o.id),
      review: (() => {
        const r = (reviews.results as ReviewRow[]).find((x) => x.order_id === o.id);
        return r ? { rating: r.rating, comment: r.comment, createdAt: r.created_at } : undefined;
      })(),
      proofs: proofs.get(o.id),
      deliveryOtp: proofs.get(o.id)?.delivery
        ? (codes.results as CodeRow[]).find((c) => c.order_id === o.id)?.code
        : undefined,
    }));

    return json({ bookings });
  } catch (err) {
    return serverError("listBookings failed", err);
  }
}

/* POST /api/customer/bookings */
export async function createBooking(request: NextRequest): Promise<NextResponse> {
  try {
    const guard = await requireCustomer(request);
    if (!guard.ok) return guard.response;
    const customer = guard.customer;

    const parsed = createSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? "Invalid details." }, 400);
    const b = parsed.data;

    const when = new Date(`${b.date}T${b.time}:00+05:30`).getTime();
    if (!Number.isFinite(when) || when <= Date.now()) {
      return json({ error: "Choose a pickup time later than the current time." }, 400);
    }
    if (when > Date.now() + 90 * 24 * 60 * 60 * 1000) {
      return json({ error: "You can book up to 90 days ahead." }, 400);
    }

    const db = getCentreDb();

    const centre = await db
      .prepare(
        `SELECT t.id, t.current_plan_id, t.subscription_expires_at ${LISTED} AND t.id = ?2`
      )
      .bind(todayIst(), b.centreId)
      .first<{ id: string; current_plan_id: string | null; subscription_expires_at: string }>();
    if (!centre) return json({ error: "This centre is not taking bookings right now." }, 409);

    const vehicle = await getCustomerDb()
      .prepare(
        `SELECT category, type, brand, model, registration_no, year FROM vehicles WHERE id = ? AND customer_id = ?`
      )
      .bind(b.vehicleId, customer.id)
      .first<{ category: string; type: string; brand: string; model: string; registration_no: string; year: number | null }>();
    if (!vehicle) return json({ error: "Choose your vehicle." }, 400);

    // Price hamesha server se, client se nahi.
    const rate = await db
      .prepare(
        `SELECT name, price FROM rates WHERE id = ? AND tenant_id = ? AND kind = 'service' AND vehicle = ?`
      )
      .bind(b.rateId, centre.id, vehicle.category)
      .first<{ name: string; price: number }>();
    if (!rate) return json({ error: "Choose a service." }, 400);

    const open = await db
      .prepare(
        `SELECT COUNT(*) AS n FROM orders
         WHERE customer_id = ? AND status NOT IN ('completed', 'cancelled', 'rejected')`
      )
      .bind(customer.id)
      .first<{ n: number }>();
    if ((open?.n ?? 0) >= MAX_OPEN_BOOKINGS) {
      return json({ error: `You already have ${MAX_OPEN_BOOKINGS} open bookings.` }, 409);
    }

    const plan = await db
      .prepare("SELECT months, days, order_limit FROM plans WHERE id = ?")
      .bind(centre.current_plan_id)
      .first<{ months: number; days: number; order_limit: number }>();
    const limit = plan?.order_limit ?? 0; // 0 = koi limit nahi
    const window = orderWindow(plan?.months ?? 0, plan?.days ?? 0, centre.subscription_expires_at);

    const now = new Date().toISOString();
    const id = `BK${crypto.randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase()}`;

    // Limit check aur insert ek hi statement me, taaki ek saath aayi bookings limit paar na karein.
    const [inserted] = await db.batch([
      db
        .prepare(
          `INSERT INTO orders (
             id, tenant_id, customer_id, customer_name, customer_mobile, vehicle_id, vehicle_type, vehicle_category, brand, model,
             registration_no, year, service, service_date, time_slot, amount, notes, status, source,
             pickup_lat, pickup_lng, pickup_address, created_by_id, created_by_name, created_by_role,
             created_at, updated_at)
           SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'requested', 'customer',
             ?, ?, ?, ?, ?, 'customer', ?, ?
           WHERE ? = 0 OR (
             SELECT COUNT(*) FROM orders
             WHERE tenant_id = ? AND source = 'customer' AND status NOT IN ('cancelled', 'rejected') AND created_at >= ? AND created_at < ?
           ) < ?`
        )
        .bind(
          id, centre.id, customer.id, customer.name, customer.mobile, b.vehicleId, vehicle.type, vehicle.category, vehicle.brand,
          vehicle.model, vehicle.registration_no, vehicle.year, rate.name, b.date, b.time, rate.price,
          b.notes || null, b.pickup.lat, b.pickup.lng, b.pickup.address, customer.id, customer.name, now, now,
          limit, centre.id, window.from, window.to, limit
        ),
      db
        .prepare(
          `INSERT INTO order_events (id, order_id, at, by_user_id, by_name, role, text)
           SELECT ?, id, ?, ?, ?, 'customer', 'Order created' FROM orders WHERE id = ?`
        )
        .bind(crypto.randomUUID(), now, customer.id, customer.name, id),
    ]);

    if (!inserted.meta.changes) {
      return json({ error: "This centre is not taking new orders right now. Please call the centre." }, 409);
    }
    return json({ id }, 201);
  } catch (err) {
    return serverError("createBooking failed", err);
  }
}

/* PATCH /api/customer/bookings/[id]  { action: "cancel" } ya { action: "pickup_otp", code } */
export async function updateBooking(request: NextRequest, id: string): Promise<NextResponse> {
  try {
    const guard = await requireCustomer(request);
    if (!guard.ok) return guard.response;
    const customer = guard.customer;

    const body = (await request.json().catch(() => null)) as { action?: string; code?: string; rating?: number; comment?: string } | null;
    const db = getCentreDb();

    if (body?.action === "review") return saveReview(customer, id, { rating: body.rating, comment: body.comment ?? "" });

    if (body?.action === "pickup_otp") {
      const code = String(body.code ?? "");
      const order = await db
        .prepare("SELECT status FROM orders WHERE id = ? AND customer_id = ?")
        .bind(id, customer.id)
        .first<{ status: string }>();
      if (order?.status !== "driver_assigned" || !/^\d{4}$/.test(code)) {
        return json({ error: "No OTP is needed right now." }, 409);
      }
      const result = await checkOtp(db, id, "pickup", code);
      if (!result.ok) return json({ error: result.error }, 400);
      const done = await completeOtp(db, {
        orderId: id, kind: "pickup", userId: customer.id, userName: customer.name, role: "customer",
      });
      return done ? json({ ok: true }) : json({ error: "This booking has changed. Please refresh." }, 409);
    }

    if (body?.action !== "cancel") return json({ error: "Invalid request." }, 400);
    const now = new Date().toISOString();
    const marks = CANCELLABLE.map(() => "?").join(", ");

    // Event pehle: wo tabhi banega jab booking abhi cancel ho sakti hai. Dono ek transaction me.
    const [, updated] = await db.batch([
      db
        .prepare(
          `INSERT INTO order_events (id, order_id, at, by_user_id, by_name, role, text)
           SELECT ?, id, ?, ?, ?, 'customer', 'Booking cancelled' FROM orders
           WHERE id = ? AND customer_id = ? AND status IN (${marks})`
        )
        .bind(crypto.randomUUID(), now, customer.id, customer.name, id, customer.id, ...CANCELLABLE),
      db
        .prepare(
          `UPDATE orders SET status = 'cancelled', updated_at = ?
           WHERE id = ? AND customer_id = ? AND status IN (${marks})`
        )
        .bind(now, id, customer.id, ...CANCELLABLE),
    ]);

    return updated.meta.changes
      ? json({ ok: true })
      : json({ error: "This booking can no longer be cancelled." }, 409);
  } catch (err) {
    return serverError("cancelBooking failed", err);
  }
}
