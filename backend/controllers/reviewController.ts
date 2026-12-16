import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCentreDb } from "@/backend/db";
import { requireRole } from "@/backend/utils/authGuard";

// Customer review tabhi de sakta hai jab gaadi wapas mil chuki ho.
const REVIEWABLE = ["delivery_otp_verified", "completed"];

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** "Rahul Sharma" -> "Rahul S." Review public hai, isliye poora naam nahi. */
export function publicName(fullName: string) {
  const [first, ...rest] = fullName.trim().split(/\s+/).filter(Boolean);
  if (!first) return "Customer";
  const last = rest[rest.length - 1];
  return last ? `${first} ${last[0].toUpperCase()}.` : first;
}

const reviewSchema = z.object({
  rating: z.number().int().min(1, "Please choose a rating from 1 to 5 stars.").max(5, "Please choose a rating from 1 to 5 stars."),
  comment: z.string().trim().max(500, "Please keep your review under 500 characters."),
});

type ReviewRow = { id: string; order_id: string; public_name: string; rating: number; comment: string; created_at: string };

const mapReview = (r: ReviewRow, withOrder: boolean) => ({
  id: r.id,
  ...(withOrder ? { orderId: r.order_id } : {}),
  customerName: r.public_name,
  rating: r.rating,
  comment: r.comment,
  createdAt: r.created_at,
});

/** Customer ka review save karo. customerController ke PATCH se bulaya jaata hai. */
export async function saveReview(
  customer: { id: string; name: string },
  orderId: string,
  input: unknown
): Promise<NextResponse> {
  const parsed = reviewSchema.safeParse(input);
  if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? "Invalid review." }, 400);

  const db = getCentreDb();
  const marks = REVIEWABLE.map(() => "?").join(", ");
  const result = await db
    .prepare(
      `INSERT OR IGNORE INTO reviews (id, order_id, tenant_id, customer_id, public_name, rating, comment, created_at)
       SELECT ?, id, tenant_id, ?, ?, ?, ?, ? FROM orders
       WHERE id = ? AND customer_id = ? AND status IN (${marks})`
    )
    .bind(
      crypto.randomUUID(), customer.id, publicName(customer.name), parsed.data.rating, parsed.data.comment,
      new Date().toISOString(), orderId, customer.id, ...REVIEWABLE
    )
    .run();

  if (result.meta.changes) return json({ ok: true }, 201);

  const exists = await db.prepare("SELECT 1 AS found FROM reviews WHERE order_id = ?").bind(orderId).first();
  return json(
    { error: exists ? "You have already reviewed this booking." : "You can review a service after your vehicle has been delivered." },
    409
  );
}

/* GET /api/centres/[id]/reviews  (public) */
export async function listPublicReviews(centreId: string): Promise<NextResponse> {
  try {
    const { results } = await getCentreDb()
      .prepare(
        `SELECT id, order_id, public_name, rating, comment, created_at FROM reviews
         WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 50`
      )
      .bind(centreId)
      .all<ReviewRow>();
    return json({ reviews: (results ?? []).map((r) => mapReview(r, false)) });
  } catch (err) {
    console.error("listPublicReviews failed", err);
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
}

/* GET /api/centre/reviews  (owner, manager: apne centre ke) */
export async function listCentreReviews(request: NextRequest): Promise<NextResponse> {
  try {
    const guard = await requireRole(request, ["owner", "manager"]);
    if (!guard.ok) return guard.response;
    const tenantId = guard.user.tenantId;
    if (!tenantId) return json({ error: "Forbidden" }, 403);

    const db = getCentreDb();
    const [list, stats] = await db.batch([
      db
        .prepare(
          `SELECT id, order_id, public_name, rating, comment, created_at FROM reviews
           WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 100`
        )
        .bind(tenantId),
      db.prepare("SELECT COUNT(*) AS n, AVG(rating) AS avg FROM reviews WHERE tenant_id = ?").bind(tenantId),
    ]);

    const s = (stats.results as { n: number; avg: number | null }[])[0];
    return json({
      reviews: (list.results as ReviewRow[]).map((r) => mapReview(r, true)),
      stats: { count: s?.n ?? 0, average: s?.avg ? Math.round(s.avg * 10) / 10 : 0 },
    });
  } catch (err) {
    console.error("listCentreReviews failed", err);
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
}
