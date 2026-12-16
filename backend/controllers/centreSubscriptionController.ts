import { NextRequest, NextResponse } from "next/server";
import { getCentreDb } from "@/backend/db";
import { requireRole } from "@/backend/utils/authGuard";

type SubscriptionRow = {
  id: string;
  name: string;
  status: string;
  created_at: string;
  subscription_expires_at: string | null;
  plan_name: string | null;
  owner_name: string | null;
};

// yyyy-mm-dd. Admin ke tenants page par bhi yahi .slice(0, 10) hota hai, isliye owner aur admin ko same date dikhegi.
const dateOnly = (iso: string | null) => (iso ? iso.slice(0, 10) : null);

/* GET /api/centre/subscription  (owner, manager, staff: sab apne centre ka plan dekh sakte hain) */
export async function getSubscription(request: NextRequest): Promise<NextResponse> {
  try {
    const guard = await requireRole(request, ["owner", "manager", "staff"]);
    if (!guard.ok) return guard.response;

    // Tenant hamesha session se, client se kabhi nahi.
    const tenantId = guard.user.tenantId;
    if (!tenantId) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const row = await getCentreDb()
      .prepare(
        `SELECT t.id, t.name, t.status, t.created_at, t.subscription_expires_at,
                p.name AS plan_name, o.name AS owner_name
         FROM tenants t
         LEFT JOIN plans p ON p.id = t.current_plan_id
         LEFT JOIN users o ON o.id = t.owner_user_id
         WHERE t.id = ? AND t.deleted_at IS NULL`
      )
      .bind(tenantId)
      .first<SubscriptionRow>();

    if (!row) return NextResponse.json({ error: "Centre not found" }, { status: 404 });

    return NextResponse.json(
      {
        tenant: {
          id: row.id,
          name: row.name,
          owner: row.owner_name ?? "",
          status: row.status, // "Active" | "Suspended"
          plan: row.plan_name ?? "",
          createdAt: dateOnly(row.created_at),
          subscriptionExpiresAt: dateOnly(row.subscription_expires_at),
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("getSubscription failed", err);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}