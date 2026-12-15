import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCustomerDb } from "@/backend/db";
import { hashPassword, verifyPassword } from "@/backend/utils/password";
import { clear, guardAttempts, pruneSessions } from "@/backend/utils/rateLimit";
import { hashToken, sessionCookieOptions } from "@/backend/utils/session";
import {
  CUSTOMER_SESSION_COOKIE,
  createCustomerSession,
  getSessionCustomer,
} from "@/backend/utils/customerSession";

const DAILY_REGISTRATION_LIMIT = 100;
const CUSTOMER_ID_LENGTH = 6;
const MAX_ID_RETRIES = 5;

// Confusing characters (0, O, 1, I, L) hata diye hain taaki UI/admin panel mein padhne mein galti na ho
const CUSTOMER_ID_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  mobile: z.string().trim().regex(/^[6-9]\d{9}$/),
  password: z.string().min(8).max(200).regex(/[A-Za-z]/).regex(/\d/),
  email: z.string().trim().toLowerCase().max(100).pipe(z.email()).or(z.literal("")).optional(),
  homeAddress: z.string().trim().max(300).optional(),
  homeLat: z.number().min(-90).max(90).optional(),
  homeLng: z.number().min(-180).max(180).optional(),
});

const loginSchema = z.object({
  mobile: z.string().trim().regex(/^\d{10}$/),
  password: z.string().min(1).max(200),
});

// Throwaway hash: mobile na mile tab bhi verify chalta hai, taaki response time same rahe.
const DUMMY_HASH =
  "pbkdf2$sha256$100000$zE1CVr45ZCF9JpZeDqZjpg==$KfGELTCZaeUV5zNl+REbdvVwp7GkLk+eUiPBQzdt6/A=";

const INVALID = { error: "Invalid mobile number or password" };

type CustomerUser = { id: string; name: string; mobile: string; email: string | null };

function generate6CharCustomerId(): string {
  const bytes = crypto.randomBytes(CUSTOMER_ID_LENGTH);
  let id = "";
  for (let i = 0; i < CUSTOMER_ID_LENGTH; i++) {
    id += CUSTOMER_ID_ALPHABET[bytes[i] % CUSTOMER_ID_ALPHABET.length];
  }
  return id;
}

function isUniqueIdConflict(err: unknown): boolean {
  const message = err instanceof Error ? err.message.toLowerCase() : "";
  return (
    message.includes("customers.id") ||
    (message.includes("unique") && message.includes("id"))
  );
}

function sessionResponse(user: CustomerUser, token: string, expiresAt: Date, status = 200) {
  const response = NextResponse.json({ user: { ...user, role: "customer" } }, { status });
  response.cookies.set(CUSTOMER_SESSION_COOKIE, token, sessionCookieOptions(expiresAt));
  return response;
}

/* POST /api/customer/auth/register */
export async function customerRegisterController(request: NextRequest): Promise<NextResponse> {
  const raw = await request.json().catch(() => null);
  const parsed = registerSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid details. Password must be at least 8 characters with a letter and a number." },
      { status: 400 }
    );
  }
  const body = parsed.data;
  const db = getCustomerDb();

  // Ek IP se ghante me 5 sign-up. Neeche wala poore din ka cap alag se rehta hai.
  const blockedIp = await guardAttempts(db, request, "register", "all", { perSubject: 100000, perIp: 5, windowSeconds: 3600 });
  if (blockedIp) return blockedIp;

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const recent = await db
    .prepare("SELECT COUNT(*) AS n FROM customers WHERE created_at >= ?")
    .bind(since)
    .first<{ n: number }>();
  if ((recent?.n ?? 0) >= DAILY_REGISTRATION_LIMIT) {
    return NextResponse.json({ error: "Too many sign-ups today. Please try again tomorrow." }, { status: 429 });
  }

  const now = new Date().toISOString();
  const email = body.email ? body.email : null;
  const passwordHash = await hashPassword(body.password);

  let id = "";
  let inserted = false;

  for (let attempt = 0; attempt < MAX_ID_RETRIES; attempt++) {
    const candidateId = generate6CharCustomerId();
    try {
      await db
        .prepare(
          `INSERT INTO customers (id, name, mobile, email, password_hash, home_lat, home_lng, home_address, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          candidateId,
          body.name,
          body.mobile,
          email,
          passwordHash,
          body.homeLat ?? null,
          body.homeLng ?? null,
          body.homeAddress || null,
          now,
          now
        )
        .run();

      id = candidateId;
      inserted = true;
      break;
    } catch (err) {
      if (isUniqueIdConflict(err)) {
        // Same 6-char ID pehle se exist karti hai -> naye ID ke saath retry karo
        continue;
      }

      const message = err instanceof Error ? err.message : "";
      if (message.includes("customers.mobile")) {
        return NextResponse.json(
          { error: "This mobile number is already registered. Please sign in." },
          { status: 409 }
        );
      }
      if (message.includes("customers.email")) {
        return NextResponse.json(
          { error: "This email is already used by another account." },
          { status: 409 }
        );
      }
      console.error("customerRegister failed", err);
      return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
    }
  }

  if (!inserted || !id) {
    console.error("customerRegister failed to allocate a unique 6-char customer ID after retries");
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }

  // Register ke turant baad login, taaki dobara password na daalna pade.
  const device = request.headers.get("user-agent")?.slice(0, 200) ?? null;
  const { token, expiresAt } = await createCustomerSession(db, id, device);
  return sessionResponse({ id, name: body.name, mobile: body.mobile, email }, token, expiresAt, 201);
}

/* POST /api/customer/auth/login */
export async function customerLoginController(request: NextRequest): Promise<NextResponse> {
  const raw = await request.json().catch(() => null);
  const parsed = loginSchema.safeParse(raw);
  if (!parsed.success) return NextResponse.json(INVALID, { status: 400 });

  const { mobile, password } = parsed.data;
  const db = getCustomerDb();

  const blocked = await guardAttempts(db, request, "login", mobile, { perSubject: 5, perIp: 30, windowSeconds: 900 });
  if (blocked) return blocked;

  const customer = await db
    .prepare(
      "SELECT id, name, mobile, email, password_hash, is_blocked FROM customers WHERE mobile = ? AND deleted_at IS NULL"
    )
    .bind(mobile)
    .first<CustomerUser & { password_hash: string; is_blocked: number }>();

  const passwordOk = await verifyPassword(password, customer?.password_hash ?? DUMMY_HASH);
  if (!customer || !passwordOk) return NextResponse.json(INVALID, { status: 401 });

  if (customer.is_blocked === 1) {
    return NextResponse.json({ error: "Your account is blocked. Please contact support." }, { status: 403 });
  }

  await clear(db, `login:s:${mobile}`);
  await pruneSessions(db);

  const device = request.headers.get("user-agent")?.slice(0, 200) ?? null;
  const { token, expiresAt } = await createCustomerSession(db, customer.id, device);
  return sessionResponse(
    { id: customer.id, name: customer.name, mobile: customer.mobile, email: customer.email },
    token,
    expiresAt
  );
}

/* GET /api/customer/auth/me */
export async function customerMeController(request: NextRequest): Promise<NextResponse> {
  const customer = await getSessionCustomer(getCustomerDb(), request.cookies.get(CUSTOMER_SESSION_COOKIE)?.value);
  if (!customer) return NextResponse.json({ error: "Not logged in" }, { status: 401 });
  return NextResponse.json({ user: customer });
}

/* POST /api/customer/auth/logout */
export async function customerLogoutController(request: NextRequest): Promise<NextResponse> {
  const token = request.cookies.get(CUSTOMER_SESSION_COOKIE)?.value;

  if (token) {
    await getCustomerDb()
      .prepare("UPDATE sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL")
      .bind(new Date().toISOString(), await hashToken(token))
      .run();
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(CUSTOMER_SESSION_COOKIE, "", sessionCookieOptions(new Date(0)));
  return response;
}