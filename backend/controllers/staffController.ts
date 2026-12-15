import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCentreDb } from "@/backend/db";
import { requireRole } from "@/backend/utils/authGuard";
import { hashPassword } from "@/backend/utils/password";
import { generateTempPassword } from "@/lib/tempPassword";

const MAX_TEAM_PER_TENANT = 100;

type DbRole = "manager" | "staff";

const idSchema = z.string().trim().regex(/^[0-9A-Za-z_-]{1,64}$/, "Invalid id");

const createSchema = z.object({
  name: z.string().trim().min(1).max(60),
  mobile: z.string().trim().regex(/^[6-9]\d{9}$/),
  email: z.string().trim().toLowerCase().max(100).pipe(z.email()).or(z.literal("")).optional(),
  role: z.enum(["manager", "staff"]),
});

// Mobile login hai, isliye yahan se badalta nahi. Password ke liye alag reset route hai.
const updateSchema = z
  .object({
    name: z.string().trim().min(1).max(60).optional(),
    email: z.string().trim().toLowerCase().max(100).pipe(z.email()).or(z.literal("")).optional(),
    status: z.enum(["Active", "Suspended"]).optional(),
  })
  .refine((v) => v.name !== undefined || v.email !== undefined || v.status !== undefined, {
    message: "At least one field is required to update",
  });

type MemberRow = {
  id: string;
  tenant_id: string;
  role: DbRole;
  name: string;
  mobile: string;
  email: string | null;
  status: "Active" | "Suspended";
  created_at: string;
};

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

const serverError = (label: string, err: unknown) => {
  console.error(label, err);
  return json({ error: "Something went wrong. Please try again." }, 500);
};

// Frontend ka StaffMember jaisa shape: role "Manager" ya "staff".
const mapMember = (r: MemberRow) => ({
  id: r.id,
  tenantId: r.tenant_id,
  name: r.name,
  mobile: r.mobile,
  email: r.email ?? undefined,
  role: r.role === "manager" ? ("Manager" as const) : ("staff" as const),
  status: r.status,
  createdAt: r.created_at.slice(0, 10),
});

const MEMBER_COLUMNS = "id, tenant_id, role, name, mobile, email, status, created_at";

type Actor = { id: string; role: "owner" | "manager"; tenantId: string };

// Owner manager aur staff dono sambhalta hai. Manager sirf staff (drivers).
const canManage = (actor: Actor, target: DbRole) => actor.role === "owner" || target === "staff";

async function authorize(request: NextRequest): Promise<{ ok: true; actor: Actor } | { ok: false; response: NextResponse }> {
  const guard = await requireRole(request, ["owner", "manager"]);
  if (!guard.ok) return guard;
  const tenantId = guard.user.tenantId;
  if (!tenantId || (guard.user.role !== "owner" && guard.user.role !== "manager")) {
    return { ok: false, response: json({ error: "Forbidden" }, 403) };
  }
  return { ok: true, actor: { id: guard.user.id, role: guard.user.role, tenantId } };
}

// Is centre ka hataya na gaya manager ya staff, warna null.
async function findTarget(db: D1Database, actor: Actor, id: string) {
  return db
    .prepare(
      `SELECT ${MEMBER_COLUMNS} FROM users
       WHERE id = ? AND tenant_id = ? AND role IN ('manager', 'staff') AND deleted_at IS NULL`
    )
    .bind(id, actor.tenantId)
    .first<MemberRow>();
}

const isUniqueError = (err: unknown, column: string) =>
  err instanceof Error && err.message.includes("UNIQUE constraint failed") && err.message.includes(column);

const uniqueResponse = (err: unknown) => {
  if (isUniqueError(err, "users.mobile")) return json({ error: "This mobile number is already registered." }, 409);
  if (isUniqueError(err, "users.email")) return json({ error: "This email is already used by another account." }, 409);
  return null;
};

/* GET /api/centre/staff  (owner: managers + staff, manager: sirf staff) */
export async function listStaff(request: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authorize(request);
    if (!auth.ok) return auth.response;
    const { actor } = auth;

    // Sirf fixed strings, user input nahi.
    const roles = actor.role === "owner" ? "('manager', 'staff')" : "('staff')";
    const { results } = await getCentreDb()
      .prepare(
        `SELECT ${MEMBER_COLUMNS} FROM users
         WHERE tenant_id = ? AND role IN ${roles} AND deleted_at IS NULL
         ORDER BY created_at, rowid`
      )
      .bind(actor.tenantId)
      .all<MemberRow>();

    return json({ staff: (results ?? []).map(mapMember) });
  } catch (err) {
    return serverError("listStaff failed", err);
  }
}

/* POST /api/centre/staff */
export async function createStaff(request: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authorize(request);
    if (!auth.ok) return auth.response;
    const { actor } = auth;

    const parsed = createSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return json({ error: "Invalid request body", details: z.flattenError(parsed.error) }, 400);
    const data = parsed.data;

    if (!canManage(actor, data.role)) return json({ error: "Managers can only add staff." }, 403);

    const db = getCentreDb();
    const count = await db
      .prepare("SELECT COUNT(*) AS n FROM users WHERE tenant_id = ? AND role IN ('manager', 'staff') AND deleted_at IS NULL")
      .bind(actor.tenantId)
      .first<{ n: number }>();
    if ((count?.n ?? 0) >= MAX_TEAM_PER_TENANT) {
      return json({ error: `You can add up to ${MAX_TEAM_PER_TENANT} team members.` }, 409);
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    // Temporary password sirf ek baar response me jaata hai, DB me sirf hash.
    const temporaryPassword = generateTempPassword(10);

    try {
      await db
        .prepare(
          `INSERT INTO users (id, tenant_id, role, name, mobile, email, password_hash, must_change_password, status, created_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'Active', ?, ?, ?)`
        )
        .bind(id, actor.tenantId, data.role, data.name, data.mobile, data.email || null, await hashPassword(temporaryPassword), actor.id, now, now)
        .run();
    } catch (err) {
      const conflict = uniqueResponse(err);
      if (conflict) return conflict;
      throw err;
    }

    const member = await findTarget(db, actor, id);
    return json({ member: member ? mapMember(member) : null, credentials: { mobile: data.mobile, temporaryPassword } }, 201);
  } catch (err) {
    return serverError("createStaff failed", err);
  }
}

/* PATCH /api/centre/staff/[id]  (naam, email, Active/Suspended) */
export async function updateStaff(request: NextRequest, id: string): Promise<NextResponse> {
  try {
    const auth = await authorize(request);
    if (!auth.ok) return auth.response;
    const { actor } = auth;

    const parsedId = idSchema.safeParse(id);
    if (!parsedId.success) return json({ error: "Invalid id" }, 400);

    const parsed = updateSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return json({ error: "Invalid request body", details: z.flattenError(parsed.error) }, 400);
    const body = parsed.data;

    const db = getCentreDb();
    const target = await findTarget(db, actor, parsedId.data);
    if (!target) return json({ error: "Team member not found" }, 404);
    if (!canManage(actor, target.role)) return json({ error: "You cannot change this person." }, 403);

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
    if (body.status !== undefined) {
      sets.push("status = ?");
      binds.push(body.status);
    }

    const statements = [
      db.prepare(`UPDATE users SET ${sets.join(", ")} WHERE id = ? AND tenant_id = ?`).bind(...binds, target.id, actor.tenantId),
    ];
    // Suspend karte hi wo har jagah se logout.
    if (body.status === "Suspended") {
      statements.push(
        db.prepare("UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL").bind(now, target.id)
      );
    }

    try {
      await db.batch(statements);
    } catch (err) {
      const conflict = uniqueResponse(err);
      if (conflict) return conflict;
      throw err;
    }

    const member = await findTarget(db, actor, target.id);
    return json({ member: member ? mapMember(member) : null });
  } catch (err) {
    return serverError("updateStaff failed", err);
  }
}

/* POST /api/centre/staff/[id]/reset-password */
export async function resetStaffPassword(request: NextRequest, id: string): Promise<NextResponse> {
  try {
    const auth = await authorize(request);
    if (!auth.ok) return auth.response;
    const { actor } = auth;

    const parsedId = idSchema.safeParse(id);
    if (!parsedId.success) return json({ error: "Invalid id" }, 400);

    const db = getCentreDb();
    const target = await findTarget(db, actor, parsedId.data);
    if (!target) return json({ error: "Team member not found" }, 404);
    if (!canManage(actor, target.role)) return json({ error: "You cannot change this person." }, 403);

    const temporaryPassword = generateTempPassword(10);
    const now = new Date().toISOString();

    // Naya password aur purane sessions ka band hona, ek saath.
    await db.batch([
      db
        .prepare("UPDATE users SET password_hash = ?, must_change_password = 1, updated_at = ? WHERE id = ? AND tenant_id = ?")
        .bind(await hashPassword(temporaryPassword), now, target.id, actor.tenantId),
      db.prepare("UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL").bind(now, target.id),
    ]);

    return json({ credentials: { mobile: target.mobile, temporaryPassword } });
  } catch (err) {
    return serverError("resetStaffPassword failed", err);
  }
}

/* DELETE /api/centre/staff/[id] */
export async function deleteStaff(request: NextRequest, id: string): Promise<NextResponse> {
  try {
    const auth = await authorize(request);
    if (!auth.ok) return auth.response;
    const { actor } = auth;

    const parsedId = idSchema.safeParse(id);
    if (!parsedId.success) return json({ error: "Invalid id" }, 400);

    const db = getCentreDb();
    const target = await findTarget(db, actor, parsedId.data);
    if (!target) return json({ error: "Team member not found" }, 404);
    if (!canManage(actor, target.role)) return json({ error: "You cannot remove this person." }, 403);

    // Soft delete, tenant delete jaisa: row rehti hai (purane orders me naam dikhe), mobile aur email khali ho jaate hain
    // taaki wahi number dobara use ho sake.
    const now = new Date().toISOString();
    await db.batch([
      db
        .prepare(
          `UPDATE users SET deleted_at = ?, status = 'Suspended', mobile = 'deleted-' || id, email = NULL, updated_at = ?
           WHERE id = ? AND tenant_id = ?`
        )
        .bind(now, now, target.id, actor.tenantId),
      db.prepare("UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL").bind(now, target.id),
      db.prepare("DELETE FROM push_tokens WHERE user_id = ?").bind(target.id),
    ]);

    return json({ ok: true });
  } catch (err) {
    return serverError("deleteStaff failed", err);
  }
}