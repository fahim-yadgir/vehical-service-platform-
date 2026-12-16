import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCustomerDb } from "@/backend/db";
import { CUSTOMER_SESSION_COOKIE, requireCustomer } from "@/backend/utils/customerSession";
import { hashPassword, verifyPassword } from "@/backend/utils/password";
import { clear, guardAttempts } from "@/backend/utils/rateLimit";
import { VEHICLE_CATEGORIES, type VehicleCategory } from "@/lib/vehicleCategories";
import { hashToken } from "@/backend/utils/session";

const MAX_VEHICLES = 20;

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

const serverError = (label: string, err: unknown) => {
  console.error(label, err);
  return json({ error: "Something went wrong. Please try again." }, 500);
};

/* ---------- Vehicles ---------- */

const vehicleSchema = z.object({
  category: z.enum(VEHICLE_CATEGORIES, "Choose the vehicle category."),
  type: z.string().trim().min(1, "Choose the vehicle type.").max(40),
  brand: z.string().trim().min(1, "Enter the brand.").max(30),
  model: z.string().trim().min(1, "Enter the model.").max(30),
  registration: z
    .string()
    .transform((v) => v.replace(/[\s-]/g, "").toUpperCase())
    .pipe(z.string().regex(/^[A-Z0-9]{4,15}$/, "Enter a valid registration number.")),
  year: z.number().int().min(1950).max(new Date().getFullYear() + 1).nullable().optional(),
  chassisNo: z.string().trim().max(30).optional(),
  engineNo: z.string().trim().max(30).optional(),
});

type VehicleRow = {
  id: string;
  category: VehicleCategory;
  type: string;
  brand: string;
  model: string;
  registration_no: string;
  year: number | null;
  chassis_no: string | null;
  engine_no: string | null;
  last_service: string | null;
};

const mapVehicle = (v: VehicleRow) => ({
  id: v.id,
  category: v.category,
  type: v.type,
  brand: v.brand,
  model: v.model,
  registration: v.registration_no,
  year: v.year ?? 0,
  chassisNo: v.chassis_no ?? undefined,
  engineNo: v.engine_no ?? undefined,
  lastService: v.last_service ?? "No Service Yet",
});

/* GET /api/customer/vehicles */
export async function listVehicles(request: NextRequest): Promise<NextResponse> {
  try {
    const guard = await requireCustomer(request);
    if (!guard.ok) return guard.response;

    const { results } = await getCustomerDb()
      .prepare(
        `SELECT id, category, type, brand, model, registration_no, year, chassis_no, engine_no, last_service
         FROM vehicles WHERE customer_id = ? ORDER BY created_at`
      )
      .bind(guard.customer.id)
      .all<VehicleRow>();

    return json({ vehicles: (results ?? []).map(mapVehicle) });
  } catch (err) {
    return serverError("listVehicles failed", err);
  }
}

/* POST /api/customer/vehicles */
export async function createVehicle(request: NextRequest): Promise<NextResponse> {
  try {
    const guard = await requireCustomer(request);
    if (!guard.ok) return guard.response;

    const parsed = vehicleSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? "Invalid details." }, 400);
    const v = parsed.data;
    const db = getCustomerDb();

    const count = await db
      .prepare("SELECT COUNT(*) AS n FROM vehicles WHERE customer_id = ?")
      .bind(guard.customer.id)
      .first<{ n: number }>();
    if ((count?.n ?? 0) >= MAX_VEHICLES) return json({ error: `You can add up to ${MAX_VEHICLES} vehicles.` }, 409);

    const result = await db
      .prepare(
        `INSERT OR IGNORE INTO vehicles
           (id, customer_id, category, type, brand, model, registration_no, year, chassis_no, engine_no, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        crypto.randomUUID(), guard.customer.id, v.category, v.type, v.brand, v.model, v.registration,
        v.year ?? null, v.chassisNo || null, v.engineNo || null, new Date().toISOString()
      )
      .run();

    if (!result.meta.changes) return json({ error: "You have already added this vehicle." }, 409);
    return json({ ok: true }, 201);
  } catch (err) {
    return serverError("createVehicle failed", err);
  }
}

/* ---------- Profile ---------- */

const profileSchema = z.object({
  fullName: z.string().trim().min(2, "Enter your full name.").max(100),
  email: z.string().trim().toLowerCase().max(100).pipe(z.email("Enter a valid email.")).or(z.literal("")),
  age: z.number().int().min(14).max(100).nullable(),
  address: z.string().trim().max(120),
  city: z.string().trim().max(40),
  state: z.string().trim().max(40),
  pincode: z.string().trim().regex(/^\d{0,10}$/, "Pincode can have digits only."),
  location: z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      address: z.string().trim().max(300),
    })
    .nullable(),
});

type ProfileRow = {
  name: string;
  mobile: string;
  email: string | null;
  age: number | null;
  address_line: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  home_lat: number | null;
  home_lng: number | null;
  home_address: string | null;
};

async function readProfile(customerId: string) {
  const r = await getCustomerDb()
    .prepare(
      `SELECT name, mobile, email, age, address_line, city, state, pincode, home_lat, home_lng, home_address
       FROM customers WHERE id = ?`
    )
    .bind(customerId)
    .first<ProfileRow>();
  if (!r) return null;

  return {
    fullName: r.name,
    mobile: r.mobile,
    email: r.email ?? "",
    age: r.age === null ? "" : String(r.age),
    address: r.address_line ?? r.home_address ?? "",
    city: r.city ?? "",
    state: r.state ?? "",
    pincode: r.pincode ?? "",
    location:
      r.home_lat !== null && r.home_lng !== null
        ? { lat: r.home_lat, lng: r.home_lng, address: r.home_address ?? "" }
        : null,
  };
}

/* GET /api/customer/profile */
export async function getProfile(request: NextRequest): Promise<NextResponse> {
  try {
    const guard = await requireCustomer(request);
    if (!guard.ok) return guard.response;

    const profile = await readProfile(guard.customer.id);
    return profile ? json({ profile }) : json({ error: "Account not found" }, 404);
  } catch (err) {
    return serverError("getProfile failed", err);
  }
}

/* PATCH /api/customer/profile  (mobile login id hai, yahan se nahi badalta) */
export async function updateProfile(request: NextRequest): Promise<NextResponse> {
  try {
    const guard = await requireCustomer(request);
    if (!guard.ok) return guard.response;

    const parsed = profileSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? "Invalid details." }, 400);
    const p = parsed.data;

    await getCustomerDb()
      .prepare(
        `UPDATE customers SET name = ?, email = ?, age = ?, address_line = ?, city = ?, state = ?, pincode = ?,
           home_lat = ?, home_lng = ?, home_address = ?, updated_at = ?
         WHERE id = ?`
      )
      .bind(
        p.fullName, p.email || null, p.age, p.address, p.city, p.state, p.pincode,
        p.location?.lat ?? null, p.location?.lng ?? null, p.location?.address ?? null,
        new Date().toISOString(), guard.customer.id
      )
      .run();

    return json({ profile: await readProfile(guard.customer.id) });
  } catch (err) {
    if (err instanceof Error && err.message.includes("customers.email")) {
      return json({ error: "This email is already used by another account." }, 409);
    }
    return serverError("updateProfile failed", err);
  }
}

/* ---------- Password ---------- */

const passwordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(8).max(200).regex(/[A-Za-z]/).regex(/\d/),
});

/* POST /api/customer/auth/change-password */
export async function changeCustomerPassword(request: NextRequest): Promise<NextResponse> {
  try {
    const guard = await requireCustomer(request);
    if (!guard.ok) return guard.response;

    const blocked = await guardAttempts(getCustomerDb(), request, "pw", guard.customer.id, {
      perSubject: 5, perIp: 30, windowSeconds: 900,
    });
    if (blocked) return blocked;

    const parsed = passwordSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return json({ error: "New password must be at least 8 characters with a letter and a number." }, 400);
    }
    const { currentPassword, newPassword } = parsed.data;
    const db = getCustomerDb();

    const row = await db
      .prepare("SELECT password_hash FROM customers WHERE id = ?")
      .bind(guard.customer.id)
      .first<{ password_hash: string }>();
    if (!row || !(await verifyPassword(currentPassword, row.password_hash))) {
      return json({ error: "Current password is incorrect" }, 400);
    }

    await clear(db, `pw:s:${guard.customer.id}`);
    const now = new Date().toISOString();
    const tokenHash = await hashToken(request.cookies.get(CUSTOMER_SESSION_COOKIE)?.value ?? "");

    // Password badlo aur baaki devices ke sessions band karo.
    await db.batch([
      db
        .prepare("UPDATE customers SET password_hash = ?, updated_at = ? WHERE id = ?")
        .bind(await hashPassword(newPassword), now, guard.customer.id),
      db
        .prepare("UPDATE sessions SET revoked_at = ? WHERE customer_id = ? AND revoked_at IS NULL AND token_hash <> ?")
        .bind(now, guard.customer.id, tokenHash),
    ]);

    return json({ ok: true });
  } catch (err) {
    return serverError("changeCustomerPassword failed", err);
  }
}
