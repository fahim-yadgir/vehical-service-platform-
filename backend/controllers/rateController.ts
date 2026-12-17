import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCentreDb } from "@/backend/db";
import { requireRole } from "@/backend/utils/authGuard";
import { VEHICLE_CATEGORIES, type VehicleCategory } from "@/lib/vehicleCategories";

const MAX_RATES_PER_TENANT = 300;

const idSchema = z.string().trim().regex(/^[0-9A-Za-z_-]{1,64}$/, "Invalid rate id");

const nameField = z.string().trim().min(1).max(60);
const noteField = z.string().trim().max(200).optional(); // "" ko null bana denge
const priceField = z.number().int().min(0).max(10_000_000); // 0 = Free
const categoryField = z.enum(VEHICLE_CATEGORIES);

// Naya rate: ek naam, aur har chuni hui category ka apna price (jaise Oil Change: Bike 300, Car 800, Truck 2500).
const createRateSchema = z.object({
  kind: z.enum(["service", "facility"]),
  name: nameField,
  note: noteField,
  prices: z
    .array(z.object({ vehicle: categoryField, price: priceField }))
    .min(1)
    .max(VEHICLE_CATEGORIES.length)
    .refine((list) => new Set(list.map((p) => p.vehicle)).size === list.length, "Choose each vehicle type once."),
});

// Purana rate badalna: ek (naam, category) ka ek row.
const updateRateSchema = z.object({
  name: nameField,
  note: noteField,
  price: priceField,
  vehicle: categoryField,
});

type RateRow = {
  id: string;
  kind: "service" | "facility";
  name: string;
  price: number;
  note: string | null;
  vehicle: VehicleCategory;
};

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

const serverError = (label: string, err: unknown) => {
  console.error(label, err);
  return json({ error: "Something went wrong. Please try again." }, 500);
};

const DUPLICATE_MESSAGE = "You already have this rate for one of those vehicle types. Edit it instead.";

const isDuplicate = (err: unknown) => err instanceof Error && err.message.includes("UNIQUE constraint failed");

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

/* POST /api/centre/rates  (sirf owner). Ek call me ek naam ke liye kai categories ke rate. */
export async function createRate(request: NextRequest): Promise<NextResponse> {
  try {
    const guard = await requireRole(request, ["owner"]);
    if (!guard.ok) return guard.response;

    const tenantId = guard.user.tenantId;
    if (!tenantId) return json({ error: "Forbidden" }, 403);

    const parsed = createRateSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return json({ error: parsed.error.issues[0]?.message ?? "Invalid request body", details: z.flattenError(parsed.error) }, 400);
    }
    const data = parsed.data;
    const db = getCentreDb();

    const count = await db
      .prepare("SELECT COUNT(*) AS n FROM rates WHERE tenant_id = ?")
      .bind(tenantId)
      .first<{ n: number }>();
    if ((count?.n ?? 0) + data.prices.length > MAX_RATES_PER_TENANT) {
      return json({ error: `You can add up to ${MAX_RATES_PER_TENANT} rates.` }, 409);
    }

    const rows = data.prices.map((p) => ({ id: crypto.randomUUID(), ...p }));

    try {
      // Ek batch = ek transaction. Koi bhi category pehle se ho to unique index poore batch ko roak deta hai.
      await db.batch(
        rows.map((r) =>
          db
            .prepare("INSERT INTO rates (id, tenant_id, kind, name, price, note, vehicle) VALUES (?, ?, ?, ?, ?, ?, ?)")
            .bind(r.id, tenantId, data.kind, data.name, r.price, data.note || null, r.vehicle)
        )
      );
    } catch (err) {
      if (isDuplicate(err)) return json({ error: DUPLICATE_MESSAGE }, 409);
      throw err;
    }

    const created = await Promise.all(rows.map((r) => findRate(db, tenantId, r.id)));
    return json({ rates: created.filter((r): r is RateRow => !!r).map(mapRate) }, 201);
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

    // WHERE me tenant_id: doosre centre ka rate kabhi nahi badlega. Duplicate ko unique index rokta hai.
    let changes = 0;
    try {
      const result = await db
        .prepare("UPDATE rates SET name = ?, price = ?, note = ?, vehicle = ? WHERE id = ? AND tenant_id = ?")
        .bind(data.name, data.price, data.note || null, data.vehicle, parsedId.data, tenantId)
        .run();
      changes = result.meta.changes;
    } catch (err) {
      if (isDuplicate(err)) return json({ error: DUPLICATE_MESSAGE }, 409);
      throw err;
    }
    if (!changes) return json({ error: "Rate not found" }, 404);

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