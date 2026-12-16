import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCustomerDb } from "@/backend/db";
import { requireRole } from "@/backend/utils/authGuard";
import { hashPassword } from "@/backend/utils/password";
import { generateTempPassword } from "@/lib/tempPassword";

/* ------------------------------------------------------------------ */
/* Schemas                                                             */
/* ------------------------------------------------------------------ */

const emailField = z.string().trim().toLowerCase().max(100).pipe(z.email());
const idSchema = z.string().trim().regex(/^[0-9A-Za-z_-]{1,64}$/, "Invalid customer id");

const FILTERS = ["all", "active", "blocked"] as const;
type CustomerFilter = (typeof FILTERS)[number];

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  filter: z.enum(FILTERS).default("all"),
  q: z.string().trim().max(50).default(""),
});

// Admin can only edit name and email, and block or unblock. Mobile is the login, so it never changes.
const updateCustomerSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    email: emailField.or(z.literal("")).optional(), // "" clears the email
    blocked: z.boolean().optional(),
    blockedReason: z.string().trim().max(200).optional(),
  })
  .refine((v) => v.name !== undefined || v.email !== undefined || v.blocked !== undefined, {
    message: "At least one field is required to update",
  });

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const NO_STORE = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

function serverError(label: string, err: unknown) {
  console.error(label, err);
  return json({ error: "Something went wrong. Please try again." }, 500);
}

// Escape % and _ so the admin's search text is matched literally.
function likePattern(q: string) {
  return `%${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
}

function isUniqueError(err: unknown) {
  return err instanceof Error && err.message.includes("UNIQUE constraint failed");
}

// Only fixed strings here, never user input.
function filterSql(filter: CustomerFilter) {
  if (filter === "active") return "is_blocked = 0";
  if (filter === "blocked") return "is_blocked = 1";
  return "1 = 1";
}

type ListRow = {
  id: string;
  name: string;
  mobile: string;
  email: string | null;
  is_blocked: number;
  created_at: string;
  vehicle_count: number;
};

type DetailRow = ListRow & {
  home_address: string | null;
  blocked_reason: string | null;
  blocked_at: string | null;
};

type VehicleRow = {
  id: string;
  type: string;
  brand: string;
  model: string;
  registration_no: string;
  year: number | null;
  last_service: string | null;
};

type CountRow = { total: number; active_count: number; blocked_count: number };

const mapRow = (r: ListRow) => ({
  id: r.id,
  name: r.name,
  mobile: r.mobile,
  email: r.email,
  blocked: r.is_blocked === 1,
  vehicleCount: r.vehicle_count,
  createdAt: r.created_at,
});

// One customer with vehicles. password_hash is never selected.
async function loadCustomer(db: D1Database, id: string) {
  const [customerResult, vehiclesResult] = await db.batch([
    db
      .prepare(
        `SELECT id, name, mobile, email, home_address, is_blocked, blocked_reason, blocked_at, created_at,
                (SELECT COUNT(*) FROM vehicles WHERE customer_id = customers.id) AS vehicle_count
         FROM customers
         WHERE id = ? AND deleted_at IS NULL`
      )
      .bind(id),
    db
      .prepare(
        `SELECT id, type, brand, model, registration_no, year, last_service
         FROM vehicles
         WHERE customer_id = ?
         ORDER BY created_at DESC
         LIMIT 50`
      )
      .bind(id),
  ]);

  const row = ((customerResult.results ?? [])[0] ?? null) as DetailRow | null;
  if (!row) return null;

  const vehicles = ((vehiclesResult.results ?? []) as VehicleRow[]).map((v) => ({
    id: v.id,
    type: v.type,
    brand: v.brand,
    model: v.model,
    registrationNo: v.registration_no,
    year: v.year,
    lastService: v.last_service,
  }));

  return {
    ...mapRow(row),
    homeAddress: row.home_address,
    blockedReason: row.blocked_reason,
    blockedAt: row.blocked_at,
    vehicles,
  };
}

/* ------------------------------------------------------------------ */
/* GET /api/admin/customers                                            */
/* ------------------------------------------------------------------ */

export async function listCustomers(request: NextRequest): Promise<NextResponse> {
  try {
    const guard = await requireRole(request, ["admin"]);
    if (!guard.ok) return guard.response;

    const parsed = listQuerySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
    if (!parsed.success) return json({ error: "Invalid query" }, 400);

    const { page, limit, filter, q } = parsed.data;
    const offset = (page - 1) * limit;

    const conditions = ["deleted_at IS NULL", filterSql(filter)];
    const binds: unknown[] = [];
    if (q) {
      conditions.push("(name LIKE ? ESCAPE '\\' OR mobile LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\')");
      const pattern = likePattern(q);
      binds.push(pattern, pattern, pattern);
    }

    const db = getCustomerDb();

    const listStmt = db
      .prepare(
        `SELECT id, name, mobile, email, is_blocked, created_at,
                (SELECT COUNT(*) FROM vehicles WHERE customer_id = customers.id) AS vehicle_count
         FROM customers
         WHERE ${conditions.join(" AND ")}
         ORDER BY created_at DESC, id DESC
         LIMIT ? OFFSET ?`
      )
      .bind(...binds, limit + 1, offset);

    // Tab counts ignore the search box and the selected tab, like the Tenants page.
    const countStmt = db.prepare(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(CASE WHEN is_blocked = 0 THEN 1 ELSE 0 END), 0) AS active_count,
              COALESCE(SUM(CASE WHEN is_blocked = 1 THEN 1 ELSE 0 END), 0) AS blocked_count
       FROM customers
       WHERE deleted_at IS NULL`
    );

    const [listResult, countResult] = await db.batch([listStmt, countStmt]);
    const fetched = (listResult.results ?? []) as ListRow[];
    const c = ((countResult.results ?? [])[0] ?? {}) as Partial<CountRow>;

    const hasNextPage = fetched.length > limit;
    const rows = hasNextPage ? fetched.slice(0, limit) : fetched;

    return json({
      customers: rows.map(mapRow),
      page,
      limit,
      hasNextPage,
      counts: {
        all: c.total ?? 0,
        active: c.active_count ?? 0,
        blocked: c.blocked_count ?? 0,
      },
    });
  } catch (err) {
    return serverError("listCustomers failed", err);
  }
}

/* ------------------------------------------------------------------ */
/* GET /api/admin/customers/[id]                                       */
/* ------------------------------------------------------------------ */

export async function getCustomerById(request: NextRequest, id: string): Promise<NextResponse> {
  try {
    const guard = await requireRole(request, ["admin"]);
    if (!guard.ok) return guard.response;

    const parsedId = idSchema.safeParse(id);
    if (!parsedId.success) return json({ error: "Invalid customer id" }, 400);

    const customer = await loadCustomer(getCustomerDb(), parsedId.data);
    if (!customer) return json({ error: "Customer not found" }, 404);

    return json({ customer });
  } catch (err) {
    return serverError("getCustomerById failed", err);
  }
}

/* ------------------------------------------------------------------ */
/* PATCH /api/admin/customers/[id]  (edit, block, unblock)             */
/* ------------------------------------------------------------------ */

export async function updateCustomer(request: NextRequest, id: string): Promise<NextResponse> {
  try {
    const guard = await requireRole(request, ["admin"]);
    if (!guard.ok) return guard.response;

    const parsedId = idSchema.safeParse(id);
    if (!parsedId.success) return json({ error: "Invalid customer id" }, 400);

    const raw = await request.json().catch(() => null);
    const parsed = updateCustomerSchema.safeParse(raw);
    if (!parsed.success) {
      return json({ error: "Invalid request body", details: z.flattenError(parsed.error) }, 400);
    }
    const body = parsed.data;

    const db = getCustomerDb();
    const current = await db
      .prepare("SELECT id, is_blocked, blocked_at FROM customers WHERE id = ? AND deleted_at IS NULL")
      .bind(parsedId.data)
      .first<{ id: string; is_blocked: number; blocked_at: string | null }>();
    if (!current) return json({ error: "Customer not found" }, 404);

    const now = new Date().toISOString();
    const sets: string[] = ["updated_at = ?"];
    const binds: unknown[] = [now];

    if (body.name !== undefined) {
      sets.push("name = ?");
      binds.push(body.name);
    }
    if (body.email !== undefined) {
      sets.push("email = ?");
      binds.push(body.email === "" ? null : body.email);
    }
    if (body.blocked === true) {
      sets.push("is_blocked = 1", "blocked_reason = ?", "blocked_at = ?");
      // Blocking an already blocked customer keeps the original blocked date.
      binds.push(body.blockedReason || null, current.is_blocked === 1 ? current.blocked_at : now);
    } else if (body.blocked === false) {
      sets.push("is_blocked = 0", "blocked_reason = NULL", "blocked_at = NULL");
    }

    const statements = [
      db.prepare(`UPDATE customers SET ${sets.join(", ")} WHERE id = ?`).bind(...binds, current.id),
    ];
    // A blocked customer is logged out everywhere.
    if (body.blocked === true) {
      statements.push(
        db
          .prepare("UPDATE sessions SET revoked_at = ? WHERE customer_id = ? AND revoked_at IS NULL")
          .bind(now, current.id)
      );
    }

    try {
      await db.batch(statements);
    } catch (err) {
      if (isUniqueError(err)) {
        return json({ error: "This email is already used by another customer" }, 409);
      }
      throw err;
    }

    const customer = await loadCustomer(db, current.id);
    return json({ customer });
  } catch (err) {
    return serverError("updateCustomer failed", err);
  }
}

/* ------------------------------------------------------------------ */
/* DELETE /api/admin/customers/[id]                                    */
/* ------------------------------------------------------------------ */

export async function deleteCustomer(request: NextRequest, id: string): Promise<NextResponse> {
  try {
    const guard = await requireRole(request, ["admin"]);
    if (!guard.ok) return guard.response;

    const parsedId = idSchema.safeParse(id);
    if (!parsedId.success) return json({ error: "Invalid customer id" }, 400);

    const db = getCustomerDb();
    const current = await db
      .prepare("SELECT id, is_blocked FROM customers WHERE id = ? AND deleted_at IS NULL")
      .bind(parsedId.data)
      .first<{ id: string; is_blocked: number }>();
    if (!current) return json({ error: "Customer not found" }, 404);
    if (current.is_blocked !== 1) {
      return json({ error: "Block this customer before deleting them" }, 409);
    }

    // Soft delete, same as tenants. The row stays, and orders keep the name and mobile they were placed with.
    // Mobile and email are cleared so the person can register again with the same number.
    const now = new Date().toISOString();
    await db.batch([
      db
        .prepare(
          "UPDATE customers SET deleted_at = ?, updated_at = ?, mobile = 'deleted-' || id, email = NULL WHERE id = ?"
        )
        .bind(now, now, current.id),
      db
        .prepare("UPDATE sessions SET revoked_at = ? WHERE customer_id = ? AND revoked_at IS NULL")
        .bind(now, current.id),
      db.prepare("DELETE FROM push_tokens WHERE customer_id = ?").bind(current.id),
      db.prepare("DELETE FROM password_reset_tokens WHERE customer_id = ?").bind(current.id),
    ]);

    return json({ ok: true });
  } catch (err) {
    return serverError("deleteCustomer failed", err);
  }
}

/* POST /api/admin/customer/[id]/reset-password
   Jinke account par email nahi hai unke liye: admin naya temporary password banata hai aur phone par batata hai. */
export async function resetCustomerPassword(request: NextRequest, id: string): Promise<NextResponse> {
  try {
    const guard = await requireRole(request, ["admin"]);
    if (!guard.ok) return guard.response;

    const parsedId = idSchema.safeParse(id);
    if (!parsedId.success) return json({ error: "Invalid customer id" }, 400);

    const db = getCustomerDb();
    const customer = await db
      .prepare("SELECT id, mobile FROM customers WHERE id = ? AND deleted_at IS NULL")
      .bind(parsedId.data)
      .first<{ id: string; mobile: string }>();
    if (!customer) return json({ error: "Customer not found" }, 404);

    const temporaryPassword = generateTempPassword(10);
    const now = new Date().toISOString();

    // Naya password, purane sab sessions band, aur login ki rukavat hata do.
    await db.batch([
      db.prepare("UPDATE customers SET password_hash = ?, updated_at = ? WHERE id = ?").bind(await hashPassword(temporaryPassword), now, customer.id),
      db.prepare("UPDATE sessions SET revoked_at = ? WHERE customer_id = ? AND revoked_at IS NULL").bind(now, customer.id),
      db.prepare("DELETE FROM rate_limits WHERE key = ?").bind(`login:s:${customer.mobile}`),
    ]);

    return json({ mobile: customer.mobile, temporaryPassword });
  } catch (err) {
    console.error("resetCustomerPassword failed", err);
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
}