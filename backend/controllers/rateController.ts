import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCentreDb } from "@/backend/db";
import { requireRole } from "@/backend/utils/authGuard";

const MAX_RATES_PER_TENANT = 200;

const idSchema = z.string().trim().regex(/^[0-9A-Za-z_-]{1,64}$/, "Invalid rate id");

// Ek rate ke fields jo owner badal sakta hai.
const rateFields = z.object({
  name: z.string().trim().min(1).max(60),
  price: z.number().int().min(0).max(10_000_000), // 0 = Free
  note: z.string().trim().max(200).optional(), // "" ko null bana denge
  vehicle: z.enum(["Car", "Bike", "Both"]),
});

const createRateSchema = rateFields.extend({ kind: z.enum(["service", "facility"]) });
const updateRateSchema = rateFields;

type RateRow = {
  id: string;
  kind: "service" | "facility";
  name: string;
  price: number;
  note: string | null;
  vehicle: "Car" | "Bike" | "Both";
};

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

const serverError = (label: string, err: unknown) => {
  console.error(label, err);
  return json({ error: "Something went wrong. Please try again." }, 500);
};

const DUPLICATE_MESSAGE = "You already have this rate for that vehicle type. Edit it instead.";

// note null ho to key hi nahi bhejte (frontend ka RateItem.note optional hai).
const mapRate = (r: RateRow) => ({
  id: r.id,
  kind: r.kind,
  name: r.name,
  price: r.price,
  note: r.note ?? undefined,
  vehicle: r.vehicle,
});

async function findRate(db: D1Database, tenantId: string, id: string) {
  return db
    .prepare("SELECT id, kind, name, price, note, vehicle FROM rates WHERE id = ? AND tenant_id = ?")
    .bind(id, tenantId)
    .first<RateRow>();
}

/* GET /api/centre/rates  (owner, manager, staff) */
export async function listRates(request: NextRequest): Promise<NextResponse> {
  try {
    const guard = await requireRole(request, ["owner", "manager", "staff"]);
    if (!guard.ok) return guard.response;

    const tenantId = guard.user.tenantId;
    if (!tenantId) return json({ error: "Forbidden" }, 403);

    const { results } = await getCentreDb()
      .prepare("SELECT id, kind, name, price, note, vehicle FROM rates WHERE tenant_id = ? ORDER BY rowid")
      .bind(tenantId)
      .all<RateRow>();

    const rows = results ?? [];
    return json({
      rates: {
        services: rows.filter((r) => r.kind === "service").map(mapRate),
        facilities: rows.filter((r) => r.kind === "facility").map(mapRate),
      },
    });
  } catch (err) {
    return serverError("listRates failed", err);
  }
}

/* POST /api/centre/rates  (sirf owner) */
export async function createRate(request: NextRequest): Promise<NextResponse> {
  try {
    const guard = await requireRole(request, ["owner"]);
    if (!guard.ok) return guard.response;

    const tenantId = guard.user.tenantId;
    if (!tenantId) return json({ error: "Forbidden" }, 403);

    const parsed = createRateSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return json({ error: "Invalid request body", details: z.flattenError(parsed.error) }, 400);
    }
    const data = parsed.data;
    const db = getCentreDb();

    const count = await db
      .prepare("SELECT COUNT(*) AS n FROM rates WHERE tenant_id = ?")
      .bind(tenantId)
      .first<{ n: number }>();
    if ((count?.n ?? 0) >= MAX_RATES_PER_TENANT) {
      return json({ error: `You can add up to ${MAX_RATES_PER_TENANT} rates.` }, 409);
    }

    const id = crypto.randomUUID();

    // Duplicate check aur insert ek hi statement me, taaki do ek saath aayen to bhi dono na ghusein.
    // Duplicate = same kind me same naam (case-insensitive) aur overlapping vehicle (Both sabse overlap karta hai).
    const result = await db
      .prepare(
        `INSERT INTO rates (id, tenant_id, kind, name, price, note, vehicle)
         SELECT ?, ?, ?, ?, ?, ?, ?
         WHERE NOT EXISTS (
           SELECT 1 FROM rates
           WHERE tenant_id = ? AND kind = ? AND name = ? COLLATE NOCASE
             AND (vehicle = 'Both' OR ? = 'Both' OR vehicle = ?)
         )`
      )
      .bind(
        id, tenantId, data.kind, data.name, data.price, data.note || null, data.vehicle,
        tenantId, data.kind, data.name, data.vehicle, data.vehicle
      )
      .run();

    if (!result.meta.changes) return json({ error: DUPLICATE_MESSAGE }, 409);

    const rate = await findRate(db, tenantId, id);
    return json({ rate: rate ? mapRate(rate) : null }, 201);
  } catch (err) {
    return serverError("createRate failed", err);
  }
}

/* PATCH /api/centre/rates/[id]  (sirf owner) */
export async function updateRate(request: NextRequest, id: string): Promise<NextResponse> {
  try {
    const guard = await requireRole(request, ["owner"]);
    if (!guard.ok) return guard.response;

    const tenantId = guard.user.tenantId;
    if (!tenantId) return json({ error: "Forbidden" }, 403);

    const parsedId = idSchema.safeParse(id);
    if (!parsedId.success) return json({ error: "Invalid rate id" }, 400);

    const parsed = updateRateSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return json({ error: "Invalid request body", details: z.flattenError(parsed.error) }, 400);
    }
    const data = parsed.data;
    const db = getCentreDb();

    // WHERE me tenant_id: doosre centre ka rate kabhi nahi badlega. Duplicate check bhi isi statement me.
    const result = await db
      .prepare(
        `UPDATE rates SET name = ?, price = ?, note = ?, vehicle = ?
         WHERE id = ? AND tenant_id = ?
           AND NOT EXISTS (
             SELECT 1 FROM rates other
             WHERE other.tenant_id = rates.tenant_id AND other.kind = rates.kind AND other.id != rates.id
               AND other.name = ? COLLATE NOCASE
               AND (other.vehicle = 'Both' OR ? = 'Both' OR other.vehicle = ?)
           )`
      )
      .bind(
        data.name, data.price, data.note || null, data.vehicle,
        parsedId.data, tenantId,
        data.name, data.vehicle, data.vehicle
      )
      .run();

    if (!result.meta.changes) {
      // Ya to rate mila hi nahi, ya duplicate hai. Alag karke sahi message do.
      const exists = await findRate(db, tenantId, parsedId.data);
      return exists ? json({ error: DUPLICATE_MESSAGE }, 409) : json({ error: "Rate not found" }, 404);
    }

    const rate = await findRate(db, tenantId, parsedId.data);
    return json({ rate: rate ? mapRate(rate) : null });
  } catch (err) {
    return serverError("updateRate failed", err);
  }
}

/* DELETE /api/centre/rates/[id]  (sirf owner) */
export async function deleteRate(request: NextRequest, id: string): Promise<NextResponse> {
  try {
    const guard = await requireRole(request, ["owner"]);
    if (!guard.ok) return guard.response;

    const tenantId = guard.user.tenantId;
    if (!tenantId) return json({ error: "Forbidden" }, 403);

    const parsedId = idSchema.safeParse(id);
    if (!parsedId.success) return json({ error: "Invalid rate id" }, 400);

    const result = await getCentreDb()
      .prepare("DELETE FROM rates WHERE id = ? AND tenant_id = ?")
      .bind(parsedId.data, tenantId)
      .run();

    if (!result.meta.changes) return json({ error: "Rate not found" }, 404);
    return json({ ok: true });
  } catch (err) {
    return serverError("deleteRate failed", err);
  }
}