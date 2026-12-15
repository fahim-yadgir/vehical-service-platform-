import { NextResponse } from "next/server";

/**
 * Fixed-window counter D1 me. Ek hi statement me ginti badhti hai aur nayi window shuru hoti hai,
 * isliye ek saath aayi requests bhi limit paar nahi kar paati.
 */
export async function hit(db: D1Database, key: string, limit: number, windowSeconds: number) {
  const now = Date.now();
  const cutoff = new Date(now - windowSeconds * 1000).toISOString();
  const nowIso = new Date(now).toISOString();

  const row = await db
    .prepare(
      `INSERT INTO rate_limits (key, count, window_start) VALUES (?1, 1, ?2)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN window_start <= ?3 THEN 1 ELSE count + 1 END,
         window_start = CASE WHEN window_start <= ?3 THEN ?2 ELSE window_start END
       RETURNING count, window_start`
    )
    .bind(key, nowIso, cutoff)
    .first<{ count: number; window_start: string }>();

  // Kabhi kabhi purani entries saaf kar do.
  if (Math.random() < 0.02) {
    await db
      .prepare("DELETE FROM rate_limits WHERE window_start < ?")
      .bind(new Date(now - 24 * 60 * 60 * 1000).toISOString())
      .run()
      .catch(() => {});
  }

  const count = row?.count ?? 1;
  const retryAfter = row ? Math.max(1, Math.ceil((Date.parse(row.window_start) + windowSeconds * 1000 - now) / 1000)) : 1;
  return { blocked: count > limit, retryAfter };
}

/** Sahi login par us mobile ki ginti saaf. */
export async function clear(db: D1Database, key: string) {
  await db.prepare("DELETE FROM rate_limits WHERE key = ?").bind(key).run();
}

export function clientIp(request: Request) {
  return (
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown"
  );
}

export function tooMany(retryAfter: number) {
  const minutes = Math.ceil(retryAfter / 60);
  return NextResponse.json(
    { error: `Too many attempts. Please try again in ${minutes} minute${minutes > 1 ? "s" : ""}.` },
    { status: 429, headers: { "Retry-After": String(retryAfter) } }
  );
}

/** Dono limits (mobile ya user, aur IP) check karo. Pehli jo bhar gayi uska 429 wapas. */
export async function guardAttempts(
  db: D1Database,
  request: Request,
  scope: string,
  subject: string,
  opts: { perSubject: number; perIp: number; windowSeconds: number }
) {
  const bySubject = await hit(db, `${scope}:s:${subject}`, opts.perSubject, opts.windowSeconds);
  if (bySubject.blocked) return tooMany(bySubject.retryAfter);
  const byIp = await hit(db, `${scope}:ip:${clientIp(request)}`, opts.perIp, opts.windowSeconds);
  if (byIp.blocked) return tooMany(byIp.retryAfter);
  return null;
}

/** Purane sessions hata do (kabhi kabhi, login ke waqt). */
export async function pruneSessions(db: D1Database) {
  if (Math.random() > 0.02) return;
  await db
    .prepare("DELETE FROM sessions WHERE expires_at < ?")
    .bind(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString())
    .run()
    .catch(() => {});
}