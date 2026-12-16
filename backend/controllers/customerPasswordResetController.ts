import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCustomerDb } from "@/backend/db";
import { isMailAvailable, sendMail } from "@/backend/utils/mail";
import { hashPassword } from "@/backend/utils/password";
import { clientIp, guardAttempts, hit, tooMany } from "@/backend/utils/rateLimit";
import { hashToken } from "@/backend/utils/session";

const CODE_MINUTES = 10;
const MAX_CODE_ATTEMPTS = 5;

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

const emailField = z.string().trim().toLowerCase().max(100).pipe(z.email());

const requestSchema = z.object({ email: emailField });

const confirmSchema = z.object({
  email: emailField,
  code: z.string().regex(/^\d{6}$/),
  newPassword: z.string().min(8).max(200).regex(/[A-Za-z]/).regex(/\d/),
});

const makeCode = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0");
const codeHash = (customerId: string, code: string) => hashToken(`${customerId}:${code}`);

const findCustomer = (email: string) =>
  getCustomerDb()
    .prepare("SELECT id, name FROM customers WHERE lower(email) = ? AND is_blocked = 0 AND deleted_at IS NULL")
    .bind(email)
    .first<{ id: string; name: string }>();

/* POST /api/customer/auth/forgot-password  -> hamesha ok (account hai ya nahi, pata na chale) */
export async function requestPasswordReset(request: NextRequest): Promise<NextResponse> {
  try {
    const parsed = requestSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return json({ error: "Enter a valid email address." }, 400);
    const { email } = parsed.data;

    if (!isMailAvailable()) {
      return json({ error: "Password reset by email is not available yet. Please contact support." }, 503);
    }

    const db = getCustomerDb();
    const blocked = await guardAttempts(db, request, "forgot", email, { perSubject: 3, perIp: 10, windowSeconds: 3600 });
    if (blocked) return blocked;

    const customer = await findCustomer(email);
    if (customer) {
      const code = makeCode();
      const now = new Date();
      await db
        .prepare(
          `INSERT INTO password_resets (customer_id, code_hash, attempts, expires_at, created_at) VALUES (?1, ?2, 0, ?3, ?4)
           ON CONFLICT(customer_id) DO UPDATE SET code_hash = ?2, attempts = 0, expires_at = ?3, created_at = ?4`
        )
        .bind(customer.id, await codeHash(customer.id, code), new Date(now.getTime() + CODE_MINUTES * 60_000).toISOString(), now.toISOString())
        .run();

      try {
        await sendMail(
          email,
          "Your AutoServe password reset code",
          `Hi ${customer.name.split(" ")[0]},\n\nYour password reset code is ${code}. It is valid for ${CODE_MINUTES} minutes.\n\nIf you did not ask for this, you can ignore this email. Your password has not changed. Never share this code with anyone.\n\nAutoServe`
        );
      } catch (err) {
        console.error("password reset mail failed", err);
      }
    }

    return json({ ok: true });
  } catch (err) {
    console.error("requestPasswordReset failed", err);
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
}

/* POST /api/customer/auth/reset-password */
export async function confirmPasswordReset(request: NextRequest): Promise<NextResponse> {
  try {
    const parsed = confirmSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return json({ error: "Enter the 6-digit code and a new password of at least 8 characters with a letter and a number." }, 400);
    }
    const { email, code, newPassword } = parsed.data;
    const db = getCustomerDb();

    const ip = await hit(db, `reset:ip:${clientIp(request)}`, 20, 3600);
    if (ip.blocked) return tooMany(ip.retryAfter);

    const invalid = () => json({ error: "This code is wrong or has expired. Please request a new one." }, 400);

    const customer = await findCustomer(email);
    if (!customer) return invalid();

    // Attempt pehle gino, phir milao: code guess karne ki koshish 5 tak hi.
    const row = await db
      .prepare(
        `UPDATE password_resets SET attempts = attempts + 1
         WHERE customer_id = ? AND attempts < ? AND expires_at > ? RETURNING code_hash`
      )
      .bind(customer.id, MAX_CODE_ATTEMPTS, new Date().toISOString())
      .first<{ code_hash: string }>();
    if (!row || row.code_hash !== (await codeHash(customer.id, code))) return invalid();

    const now = new Date().toISOString();
    const mobile = (
      await db.prepare("SELECT mobile FROM customers WHERE id = ?").bind(customer.id).first<{ mobile: string }>()
    )?.mobile;

    // Password badlo, saare purane sessions band karo aur code hata do, ek saath.
    await db.batch([
      db.prepare("UPDATE customers SET password_hash = ?, updated_at = ? WHERE id = ?").bind(await hashPassword(newPassword), now, customer.id),
      db.prepare("UPDATE sessions SET revoked_at = ? WHERE customer_id = ? AND revoked_at IS NULL").bind(now, customer.id),
      db.prepare("DELETE FROM password_resets WHERE customer_id = ?").bind(customer.id),
      db.prepare("DELETE FROM rate_limits WHERE key = ?").bind(`login:s:${mobile}`),
    ]);

    return json({ ok: true });
  } catch (err) {
    console.error("confirmPasswordReset failed", err);
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
}
