// Run: node seed.mjs   ->  seed.sql banata hai (50 service centres)
import { pbkdf2Sync, randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

const PASSWORD = "Test@12345"; // sab owners ka temporary password
const AREAS = [
  ["Kothrud", "411038", 18.5074, 73.8077], ["Hadapsar", "411028", 18.5089, 73.9259],
  ["Baner", "411045", 18.559, 73.7868], ["Wakad", "411057", 18.5987, 73.7688],
  ["Viman Nagar", "411014", 18.5679, 73.9143], ["Katraj", "411046", 18.4575, 73.8677],
  ["Camp", "411001", 18.5122, 73.876], ["Aundh", "411007", 18.558, 73.8075],
  ["Kondhwa", "411048", 18.4771, 73.8907], ["Pimpri", "411018", 18.6298, 73.7997],
];
const TIERS = ["Silver", "Golden", "Diamond"];

const q = (v) => (typeof v === "number" ? v : `'${String(v).replaceAll("'", "''")}'`);
const insert = (table, row) =>
  `INSERT INTO ${table} (${Object.keys(row).join(", ")}) VALUES (${Object.values(row).map(q).join(", ")});`;
const hash = (password) => {
  const salt = randomBytes(16);
  const key = pbkdf2Sync(password, salt, 100000, 32, "sha256");
  return `pbkdf2$sha256$100000$${salt.toString("base64")}$${key.toString("base64")}`;
};

const now = new Date().toISOString();
const end = new Date();
end.setFullYear(end.getFullYear() + 1);
const endsOn = end.toISOString().slice(0, 10);
const sql = [];

for (let i = 1; i <= 50; i++) {
  const n = String(i).padStart(2, "0");
  const [area, pincode, lat, lng] = AREAS[(i - 1) % AREAS.length];
  const tier = TIERS[(i - 1) % TIERS.length];
  const planId = `${tier.toLowerCase()}-12m`;
  const tenantId = `seed-t-${n}`;
  const ownerId = `seed-u-${n}`;
  const mobile = `90000000${n}`;
  const email = `seed${n}@example.com`;

  sql.push(
    insert("tenants", { id: tenantId, name: `${area} Auto Care ${n}`, owner_user_id: ownerId, status: "Active", mobile, email, current_plan_id: planId, subscription_expires_at: endsOn, db_shard: 1, created_at: now, updated_at: now }),
    insert("users", { id: ownerId, tenant_id: tenantId, role: "owner", name: `Owner ${n}`, mobile, email, password_hash: hash(PASSWORD), must_change_password: 1, status: "Active", created_at: now, updated_at: now }),
    insert("tenant_profiles", { tenant_id: tenantId, address: `Shop ${i}, Main Road, ${area}`, city: "Pune", state: "Maharashtra", pincode, gstin: "", lat: +(lat + (i % 7) * 0.001).toFixed(6), lng: +(lng + (i % 5) * 0.001).toFixed(6), updated_at: now }),
    insert("subscriptions", { id: `seed-s-${n}`, tenant_id: tenantId, plan_id: planId, plan_name: `${tier} 1 Year`, amount: 0, pay_date: now, starts_on: now, ends_on: endsOn }),
    insert("rates", { id: `seed-r-${n}a`, tenant_id: tenantId, kind: "service", name: "General Service", price: 1500 + (i % 5) * 100, vehicle: "Car" }),
    insert("rates", { id: `seed-r-${n}b`, tenant_id: tenantId, kind: "service", name: "General Service", price: 400 + (i % 5) * 50, vehicle: "Bike" }),
  );
}

writeFileSync("seed.sql", sql.join("\n") + "\n");
console.log("seed.sql ready:", sql.length, "queries");
