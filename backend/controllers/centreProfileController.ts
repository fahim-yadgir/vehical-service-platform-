import { NextRequest, NextResponse } from "next/server";
import { getCentreDb } from "@/backend/db";
import { requireRole } from "@/backend/utils/authGuard";
import { z } from "zod";

type ProfileRow = {
  centre_name: string;
  owner_name: string | null;
  mobile: string | null;
  email: string | null;
  gstin: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  lat: number | null;
  lng: number | null;
};

export async function getProfile(request: NextRequest): Promise<NextResponse> {
  try {
    const guard = await requireRole(request, ["owner", "manager", "staff"]);
    if (!guard.ok) return guard.response;

    // Tenant hamesha session se lo, client se kabhi nahi.
    const tenantId = guard.user.tenantId;
    if (!tenantId)
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const row = await getCentreDb()
      .prepare(
        `SELECT t.name AS centre_name, o.name AS owner_name, t.mobile, t.email,
                tp.gstin, tp.address, tp.city, tp.state, tp.pincode, tp.lat, tp.lng
         FROM tenants t
         LEFT JOIN users o ON o.id = t.owner_user_id
         LEFT JOIN tenant_profiles tp ON tp.tenant_id = t.id
         WHERE t.id = ? AND t.deleted_at IS NULL`,
      )
      .bind(tenantId)
      .first<ProfileRow>();

    if (!row)
      return NextResponse.json({ error: "Profile not found" }, { status: 404 });

    const address = row.address ?? "";
    const city = row.city ?? "";
    const state = row.state ?? "";
    const pincode = row.pincode ?? "";

    const profile = {
      centreName: row.centre_name,
      ownerName: row.owner_name ?? "",
      mobile: row.mobile ?? "",
      email: row.email ?? "",
      gstin: row.gstin ?? "",
      address,
      city,
      state,
      pincode,
      lat: row.lat ?? undefined, // null nahi, undefined: JSON me key hi nahi jaati
      lng: row.lng ?? undefined,
      // Customer ko centre tabhi dikhega jab address aur map pin dono ho
      listed: Boolean(
        address.trim() &&
        city.trim() &&
        state.trim() &&
        pincode.trim() &&
        row.lat != null &&
        row.lng != null,
      ),
    };

    return NextResponse.json(
      { profile },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("getProfile failed", err);
    return NextResponse.json(
      { error: "Something went wrong. Please try again." },
      { status: 500 },
    );
  }
}
// Upar ke imports me ye bhi chahiye: getCentreDb, requireRole (getProfile same file me hai)

const GST_REGEX = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

// Sirf wahi fields jo owner badal sakta hai. Naam, owner ka naam aur mobile sirf admin badalta hai.
const updateProfileSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(100)
    .pipe(z.email())
    .or(z.literal("")),
  gstin: z.string().trim().toUpperCase().regex(GST_REGEX).or(z.literal("")),
  address: z.string().trim().min(1).max(300),
  city: z.string().trim().min(1).max(100),
  state: z.string().trim().min(1).max(100),
  pincode: z
    .string()
    .trim()
    .regex(/^[1-9]\d{5}$/),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export async function updateProfile(
  request: NextRequest,
): Promise<NextResponse> {
  try {
    // Sirf owner. Manager aur staff sirf padh sakte hain.
    const guard = await requireRole(request, ["owner"]);
    if (!guard.ok) return guard.response;

    const tenantId = guard.user.tenantId;
    if (!tenantId)
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const raw = await request.json().catch(() => null);
    const parsed = updateProfileSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid request body",
          details: z.flattenError(parsed.error),
        },
        { status: 400 },
      );
    }
    const data = parsed.data;

    const db = getCentreDb();
    const tenant = await db
      .prepare("SELECT id FROM tenants WHERE id = ? AND deleted_at IS NULL")
      .bind(tenantId)
      .first<{ id: string }>();
    if (!tenant)
      return NextResponse.json({ error: "Profile not found" }, { status: 404 });

    const now = new Date().toISOString();
    const email = data.email === "" ? null : data.email;

    try {
      // Teeno ek saath: ya sab badlenge ya kuch nahi.
      await db.batch([
        db
          .prepare("UPDATE tenants SET email = ?, updated_at = ? WHERE id = ?")
          .bind(email, now, tenantId),
        // Email owner ke login wale user me bhi hai, dono ko ek jaisa rakhna hai.
        db
          .prepare(
            "UPDATE users SET email = ?, updated_at = ? WHERE id = ? AND tenant_id = ?",
          )
          .bind(email, now, guard.user.id, tenantId),
        db
          .prepare(
            `INSERT INTO tenant_profiles (tenant_id, address, city, state, pincode, gstin, lat, lng, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(tenant_id) DO UPDATE SET
               address = excluded.address,
               city = excluded.city,
               state = excluded.state,
               pincode = excluded.pincode,
               gstin = excluded.gstin,
               lat = excluded.lat,
               lng = excluded.lng,
               updated_at = excluded.updated_at`,
          )
          .bind(
            tenantId,
            data.address,
            data.city,
            data.state,
            data.pincode,
            data.gstin,
            data.lat,
            data.lng,
            now,
          ),
      ]);
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      if (
        message.includes("UNIQUE constraint failed") &&
        message.includes("users.email")
      ) {
        return NextResponse.json(
          { error: "Email is already in use by another account" },
          { status: 409 },
        );
      }
      throw err;
    }

    // Naya saved profile wapas bhejo, same shape me jo GET deta hai.
    return getProfile(request);
  } catch (err) {
    console.error("updateProfile failed", err);
    return NextResponse.json(
      { error: "Something went wrong. Please try again." },
      { status: 500 },
    );
  }
}
