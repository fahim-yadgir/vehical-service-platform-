import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCentreDb } from "@/backend/db";
import { requireRole } from "@/backend/utils/authGuard";

// Bill tabhi bante hain jab gaadi ready ho chuki ho (walk-in sale seedha completed hoti hai).
const BILLABLE = ["ready_for_delivery", "delivery_otp_verified", "completed"];

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

const itemSchema = z.object({
  description: z.string().trim().min(1).max(100),
  qty: z.number().int().min(1).max(999),
  rate: z.number().int().min(0).max(10_000_000),
});

const createSchema = z.object({
  items: z.array(itemSchema).min(1).max(30),
  gstPercent: z.union([z.literal(0), z.literal(5), z.literal(12), z.literal(18), z.literal(28)]),
});

type Item = z.infer<typeof itemSchema>;

type BillRow = {
  number: string;
  items: string;
  subtotal: number;
  gst_percent: number;
  gst_amount: number;
  total: number;
  created_by_name: string;
  created_at: string;
};

async function guard(request: NextRequest) {
  const g = await requireRole(request, ["owner", "manager"]);
  if (!g.ok) return { response: g.response } as const;
  if (!g.user.tenantId) return { response: json({ error: "Forbidden" }, 403) } as const;
  return { user: g.user, tenantId: g.user.tenantId } as const;
}

/* GET /api/centre/orders/[id]/bill */
export async function getBill(request: NextRequest, orderId: string): Promise<NextResponse> {
  try {
    const g = await guard(request);
    if ("response" in g) return g.response!;
    const db = getCentreDb();

    const [order, bill, centre] = await db.batch([
      db
        .prepare(
          `SELECT id, customer_name, customer_mobile, vehicle_type, brand, model, registration_no, service,
                  service_date, amount, status FROM orders WHERE id = ? AND tenant_id = ?`
        )
        .bind(orderId, g.tenantId),
      db
        .prepare(
          `SELECT number, items, subtotal, gst_percent, gst_amount, total, created_by_name, created_at
           FROM bills WHERE order_id = ? AND tenant_id = ?`
        )
        .bind(orderId, g.tenantId),
      db
        .prepare(
          `SELECT t.name, t.mobile, p.address, p.city, p.state, p.pincode, p.gstin
           FROM tenants t LEFT JOIN tenant_profiles p ON p.tenant_id = t.id WHERE t.id = ?`
        )
        .bind(g.tenantId),
    ]);

    const o = (order.results as Record<string, string | number>[])[0];
    if (!o) return json({ error: "Order not found." }, 404);
    const b = (bill.results as BillRow[])[0];

    return json({
      centre: (centre.results as Record<string, string | null>[])[0] ?? {},
      order: {
        id: o.id,
        customer: { name: o.customer_name, mobile: o.customer_mobile },
        vehicle: `${o.brand} ${o.model} (${o.registration_no})`,
        vehicleType: o.vehicle_type,
        service: o.service,
        date: o.service_date,
        amount: o.amount,
        billable: BILLABLE.includes(String(o.status)),
      },
      bill: b
        ? {
            number: b.number,
            items: JSON.parse(b.items) as Item[],
            subtotal: b.subtotal,
            gstPercent: b.gst_percent,
            gstAmount: b.gst_amount,
            total: b.total,
            createdBy: b.created_by_name,
            createdAt: b.created_at,
          }
        : null,
    });
  } catch (err) {
    console.error("getBill failed", err);
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
}

/* POST /api/centre/orders/[id]/bill  (ek order ka ek hi bill, baad me badla nahi jaata) */
export async function createBill(request: NextRequest, orderId: string): Promise<NextResponse> {
  try {
    const g = await guard(request);
    if ("response" in g) return g.response!;
    const { user, tenantId } = g;

    const parsed = createSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return json({ error: "Please check the bill items." }, 400);
    const { items, gstPercent } = parsed.data;

    // Rakam hamesha server par jodi jaati hai.
    const subtotal = items.reduce((sum, i) => sum + i.qty * i.rate, 0);
    const gstAmount = Math.round((subtotal * gstPercent) / 100);
    const total = subtotal + gstAmount;
    if (total > 100_000_000) return json({ error: "The bill amount is too large." }, 400);

    const db = getCentreDb();
    const order = await db
      .prepare("SELECT status FROM orders WHERE id = ? AND tenant_id = ?")
      .bind(orderId, tenantId)
      .first<{ status: string }>();
    if (!order) return json({ error: "Order not found." }, 404);
    if (!BILLABLE.includes(order.status)) {
      return json({ error: "The bill can be made once the vehicle is ready for delivery." }, 409);
    }

    const now = new Date().toISOString();
    try {
      // Ek transaction: number badhao, bill likho, order ki rakam bill ke barabar karo, history likho.
      await db.batch([
        db
          .prepare(
            `INSERT INTO bill_counters (tenant_id, last) VALUES (?, 1)
             ON CONFLICT(tenant_id) DO UPDATE SET last = last + 1`
          )
          .bind(tenantId),
        db
          .prepare(
            `INSERT INTO bills (id, tenant_id, order_id, number, items, subtotal, gst_percent, gst_amount, total,
                                created_by_id, created_by_name, created_at)
             VALUES (?, ?, ?, 'INV-' || printf('%04d', (SELECT last FROM bill_counters WHERE tenant_id = ?)),
                     ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(crypto.randomUUID(), tenantId, orderId, tenantId, JSON.stringify(items), subtotal, gstPercent,
                gstAmount, total, user.id, user.name, now),
        db
          .prepare("UPDATE orders SET amount = ?, updated_at = ? WHERE id = ? AND tenant_id = ?")
          .bind(total, now, orderId, tenantId),
        db
          .prepare(
            `INSERT INTO order_events (id, order_id, at, by_user_id, by_name, role, text)
             SELECT ?, id, ?, ?, ?, ?, 'Bill ' || (SELECT number FROM bills WHERE order_id = orders.id) || ' created'
             FROM orders WHERE id = ? AND updated_at = ?`
          )
          .bind(crypto.randomUUID(), now, user.id, user.name, user.role, orderId, now),
      ]);
    } catch (err) {
      if (err instanceof Error && err.message.includes("bills.order_id")) {
        return json({ error: "A bill has already been made for this order." }, 409);
      }
      throw err;
    }

    return json({ ok: true }, 201);
  } catch (err) {
    console.error("createBill failed", err);
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
}
