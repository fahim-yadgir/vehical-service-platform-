import { NextRequest, NextResponse } from "next/server";
import { getCustomerDb } from "@/backend/db";
import { generateToken, hashToken } from "@/backend/utils/session";

// Customer ki alag cookie: ek browser me admin/owner aur customer dono login ho sakein, ek doosre ko logout kiye bina.
export const CUSTOMER_SESSION_COOKIE = "vsp_customer_session";
const SESSION_DAYS = 30;

export type SessionCustomer = {
  id: string;
  name: string;
  mobile: string;
  email: string | null;
  role: "customer";
};

export async function createCustomerSession(db: D1Database, customerId: string, device: string | null) {
  const token = generateToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);

  await db
    .prepare(
      "INSERT INTO sessions (id, customer_id, token_hash, device, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)"
    )
    .bind(crypto.randomUUID(), customerId, await hashToken(token), device, now.toISOString(), expiresAt.toISOString())
    .run();

  return { token, expiresAt };
}

// Cookie ke token se logged-in customer. Blocked ya deleted customer ka session valid nahi maana jaata.
export async function getSessionCustomer(db: D1Database, token: string | undefined): Promise<SessionCustomer | null> {
  if (!token) return null;

  const row = await db
    .prepare(
      `SELECT c.id, c.name, c.mobile, c.email
       FROM sessions s
       JOIN customers c ON c.id = s.customer_id
       WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?
         AND c.is_blocked = 0 AND c.deleted_at IS NULL`
    )
    .bind(await hashToken(token), new Date().toISOString())
    .first<{ id: string; name: string; mobile: string; email: string | null }>();

  return row ? { ...row, role: "customer" } : null;
}

type CustomerGuardResult =
  | { ok: true; customer: SessionCustomer }
  | { ok: false; response: NextResponse };

// Customer ke APIs (vehicles, bookings...) ke liye guard, requireRole jaisa.
export async function requireCustomer(request: NextRequest): Promise<CustomerGuardResult> {
  const customer = await getSessionCustomer(getCustomerDb(), request.cookies.get(CUSTOMER_SESSION_COOKIE)?.value);
  if (!customer) {
    return { ok: false, response: NextResponse.json({ error: "Not logged in" }, { status: 401 }) };
  }
  return { ok: true, customer };
}