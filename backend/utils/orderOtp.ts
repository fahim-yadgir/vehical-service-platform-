// Pickup aur delivery OTP (order_otps table). Code database me rehta hai, sirf usi ko dikhta hai jise batana hai.

import { hasProof } from "@/backend/utils/proofs";

export const MAX_OTP_ATTEMPTS = 5;

export type OtpKind = "pickup" | "delivery";

const makeCode = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 10000).padStart(4, "0");

/** Jin orders par OTP chahiye aur abhi nahi bana, unke liye bana do. */
export async function ensureOtps(db: D1Database, kind: OtpKind, orderIds: string[]) {
  if (!orderIds.length) return;
  const now = new Date().toISOString();
  await db.batch(
    orderIds.map((orderId) =>
      db
        .prepare("INSERT OR IGNORE INTO order_otps (id, order_id, kind, code, created_at) VALUES (?, ?, ?, ?, ?)")
        .bind(crypto.randomUUID(), orderId, kind, makeCode(), now)
    )
  );
}

/** Ek attempt gino aur code milao. Gin-na aur padhna ek hi statement me hai, taaki limit paar na ho. */
export async function checkOtp(db: D1Database, orderId: string, kind: OtpKind, code: string) {
  // Photo ke bina handover nahi.
  if (!(await hasProof(db, orderId, kind))) {
    return { ok: false as const, error: "The staff member has to save the vehicle photos first." };
  }

  const row = await db
    .prepare(
      `UPDATE order_otps SET attempts = attempts + 1
       WHERE order_id = ? AND kind = ? AND used_at IS NULL AND attempts < ?
       RETURNING code, attempts`
    )
    .bind(orderId, kind, MAX_OTP_ATTEMPTS)
    .first<{ code: string; attempts: number }>();

  if (!row) return { ok: false as const, error: "Too many wrong attempts. Please contact the service centre." };
  if (row.code === code) return { ok: true as const };

  const left = MAX_OTP_ATTEMPTS - row.attempts;
  return {
    ok: false as const,
    error: left > 0 ? `Wrong OTP. ${left} attempts left.` : "Too many wrong attempts. Please contact the service centre.",
  };
}

/** OTP sahi hone par: order aage badhao, history likho, OTP band karo. */
export async function completeOtp(
  db: D1Database,
  input: { orderId: string; kind: OtpKind; userId: string; userName: string; role: string }
) {
  const { orderId, kind, userId, userName, role } = input;
  const from = kind === "pickup" ? "driver_assigned" : "ready_for_delivery";
  const to = kind === "pickup" ? "pickup_otp_verified" : "delivery_otp_verified";
  const text = kind === "pickup" ? "Pickup OTP verified: vehicle handed to staff" : "Delivery OTP verified: vehicle handed to customer";
  const now = new Date().toISOString();

  const [updated] = await db.batch([
    db.prepare("UPDATE orders SET status = ?, updated_at = ? WHERE id = ? AND status = ?").bind(to, now, orderId, from),
    db
      .prepare(
        `INSERT INTO order_events (id, order_id, at, by_user_id, by_name, role, text)
         SELECT ?, id, ?, ?, ?, ?, ? FROM orders WHERE id = ? AND status = ? AND updated_at = ?`
      )
      .bind(crypto.randomUUID(), now, userId, userName, role, text, orderId, to, now),
    db.prepare("UPDATE order_otps SET used_at = ? WHERE order_id = ? AND kind = ?").bind(now, orderId, kind),
  ]);

  return updated.meta.changes > 0;
}
