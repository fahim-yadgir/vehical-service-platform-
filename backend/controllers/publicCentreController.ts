import { NextResponse } from "next/server";
import { VEHICLE_CATEGORIES, type VehicleCategory } from "@/lib/vehicleCategories";
import { getCentreDb } from "@/backend/db";
import { countUsedOrders, rankScore, sortCentres } from "@/backend/utils/centreRanking";

// Customer ko sirf wahi centre dikhta hai jo active ho, plan chalu ho, aur address + map pin save ho.
export const LISTED = `
  FROM tenants t
  JOIN tenant_profiles p ON p.tenant_id = t.id
  WHERE t.deleted_at IS NULL
    AND t.status = 'Active'
    AND substr(t.subscription_expires_at, 1, 10) >= ?1
    AND p.address <> '' AND p.city <> '' AND p.pincode <> ''
    AND p.lat IS NOT NULL AND p.lng IS NOT NULL`;

type CentreRow = {
  id: string;
  name: string;
  mobile: string | null;
  created_at: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  lat: number;
  lng: number;
  subscription_expires_at: string;
  plan_months: number | null;
  plan_days: number | null;
  plan_limit: number | null;
  completed_orders: number;
  rating_count: number;
  rating_avg: number | null;
};

type RateRow = {
  id: string;
  tenant_id: string;
  kind: "service" | "facility";
  name: string;
  price: number;
  note: string | null;
  vehicle: VehicleCategory;
};

type TeamRow = { tenant_id: string; role: "manager" | "staff"; n: number };

// Aaj ki date India (IST) ke hisaab se, yyyy-mm-dd.
export const todayIst = () => new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);

/* GET /api/centres  (public: sirf wo jaankari jo customer ko dikhani hai) */
export async function listCentres(): Promise<NextResponse> {
  try {
    const db = getCentreDb();
    const today = todayIst();
    const ids = `SELECT t.id ${LISTED}`;

    const [centres, rates, team] = await db.batch([
      db
        .prepare(
          `SELECT t.id, t.name, t.mobile, t.created_at, p.address, p.city, p.state, p.pincode, p.lat, p.lng, t.subscription_expires_at,
             (SELECT months FROM plans WHERE id = t.current_plan_id) AS plan_months,
             (SELECT days FROM plans WHERE id = t.current_plan_id) AS plan_days,
             (SELECT order_limit FROM plans WHERE id = t.current_plan_id) AS plan_limit,
             (SELECT COUNT(*) FROM orders o WHERE o.tenant_id = t.id AND o.status = 'completed') AS completed_orders,
             (SELECT COUNT(*) FROM reviews r WHERE r.tenant_id = t.id) AS rating_count,
             (SELECT AVG(r.rating) FROM reviews r WHERE r.tenant_id = t.id) AS rating_avg
           ${LISTED} ORDER BY t.name`
        )
        .bind(today),
      db
        .prepare(
          `SELECT id, tenant_id, kind, name, price, note, vehicle FROM rates
           WHERE tenant_id IN (${ids}) ORDER BY rowid`
        )
        .bind(today),
      db
        .prepare(
          `SELECT tenant_id, role, COUNT(*) AS n FROM users
           WHERE role IN ('manager', 'staff') AND status = 'Active' AND deleted_at IS NULL
             AND tenant_id IN (${ids})
           GROUP BY tenant_id, role`
        )
        .bind(today),
    ]);

    const rateRows = rates.results as RateRow[];
    const teamRows = team.results as TeamRow[];

    const rows = centres.results as CentreRow[];

    // Is mahine kitni customer bookings aa chuki hain, aur limit poori hui ya nahi.
    const used = await countUsedOrders(
      db,
      rows.map((c) => ({
        id: c.id,
        limit: c.plan_limit ?? 0,
        months: c.plan_months ?? 0,
        days: c.plan_days ?? 0,
        expiresAt: c.subscription_expires_at,
      }))
    );
    const maxLimit = Math.max(1, ...rows.map((c) => c.plan_limit ?? 0));

    const list = rows.map((c) => {
      const own = rateRows.filter((r) => r.tenant_id === c.id);
      const pick = (kind: RateRow["kind"]) =>
        own
          .filter((r) => r.kind === kind)
          .map((r) => ({ id: r.id, name: r.name, price: r.price, note: r.note ?? undefined, vehicle: r.vehicle }));
      const count = (role: TeamRow["role"]) => teamRows.find((m) => m.tenant_id === c.id && m.role === role)?.n ?? 0;

      const limit = c.plan_limit ?? 0;
      const full = limit > 0 && (used.get(c.id) ?? 0) >= limit;
      const score = rankScore({ limit, maxLimit, average: c.rating_avg ?? 0, count: c.rating_count });

      return {
        full,
        score,
        id: c.id,
        name: c.name,
        mobile: c.mobile ?? "",
        createdAt: c.created_at.slice(0, 10),
        address: c.address,
        city: c.city,
        state: c.state,
        pincode: c.pincode,
        lat: c.lat,
        lng: c.lng,
        completedOrders: c.completed_orders,
        reviewCount: c.rating_count,
        rating: c.rating_avg ? Math.round(c.rating_avg * 10) / 10 : 0,
        managers: count("manager"),
        staff: count("staff"),
        // Customer ke "vehicle type" filter ke liye: jin categories ke service rate maujood hain.
        categories: VEHICLE_CATEGORIES.filter((cat) => own.some((r) => r.kind === "service" && r.vehicle === cat)),
        rates: { services: pick("service"), facilities: pick("facility") },
      };
    });

    // Score ke hisaab se sorted; score customer ko nahi bhejte.
    const ordered = sortCentres(list).map(({ score: _score, ...centre }) => centre);

    return NextResponse.json({ centres: ordered }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("listCentres failed", err);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
