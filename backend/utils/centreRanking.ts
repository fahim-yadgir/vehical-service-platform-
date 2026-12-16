import { orderWindow } from "@/backend/utils/orderLimit";

// Customer ko centres is order me dikhte hain: plan ki limit aur rating barabar (50-50). Doori ranking me nahi.
const LIMIT_WEIGHT = 0.5;
const RATING_WEIGHT = 0.5;

// Naye centre ko shuru me 4.0 maana jata hai, taaki ek 5-star review se wo 200 reviews wale centre se upar na aa jaye.
const PRIOR_RATING = 4.0;
const PRIOR_REVIEWS = 5;

export const weightedRating = (average: number, count: number) =>
  (count * average + PRIOR_REVIEWS * PRIOR_RATING) / (count + PRIOR_REVIEWS);

/** limit 0 = unlimited plan. Baaki: sabse badi limit ko 0.9, taaki unlimited hamesha thoda upar rahe. */
export function rankScore(input: { limit: number; maxLimit: number; average: number; count: number }) {
  const limitScore = input.limit === 0 ? 1 : (0.9 * input.limit) / Math.max(input.maxLimit, 1);
  const ratingScore = weightedRating(input.average, input.count) / 5;
  return LIMIT_WEIGHT * limitScore + RATING_WEIGHT * ratingScore;
}

/** Full centres sabse neeche, phir score (zyada pehle), phir naam. */
export function sortCentres<T extends { full: boolean; score: number; name: string }>(list: T[]) {
  return [...list].sort(
    (a, b) => Number(a.full) - Number(b.full) || b.score - a.score || a.name.localeCompare(b.name)
  );
}

type PlanInfo = { id: string; limit: number; months: number; days: number; expiresAt: string };

/** Har centre ke apne plan-window me customer bookings ki ginti (walk-in nahi). 30-30 centres ek query me. */
export async function countUsedOrders(db: D1Database, centres: PlanInfo[]) {
  const limited = centres.filter((c) => c.limit > 0);
  const used = new Map<string, number>();
  const chunks: PlanInfo[][] = [];
  for (let i = 0; i < limited.length; i += 30) chunks.push(limited.slice(i, i + 30));

  const statements = chunks.map((chunk) => {
    const values: string[] = [];
    for (const c of chunk) {
      const w = orderWindow(c.months, c.days, c.expiresAt);
      values.push(c.id, w.from, w.to);
    }
    return db
      .prepare(
        `WITH w(tenant_id, from_at, to_at) AS (VALUES ${chunk.map(() => "(?, ?, ?)").join(", ")})
         SELECT w.tenant_id, COUNT(o.id) AS n
         FROM w LEFT JOIN orders o
           ON o.tenant_id = w.tenant_id AND o.source = 'customer'
          AND o.status NOT IN ('cancelled', 'rejected')
          AND o.created_at >= w.from_at AND o.created_at < w.to_at
         GROUP BY w.tenant_id`
      )
      .bind(...values);
  });

  if (statements.length === 0) return used;
  for (const result of await db.batch(statements)) {
    for (const row of result.results as { tenant_id: string; n: number }[]) used.set(row.tenant_id, row.n);
  }
  return used;
}