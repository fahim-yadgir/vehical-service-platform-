-- Migration number: 0008
-- CENTRE_DB: rate ab har vehicle category ke liye alag (Bike, Auto, Car, Pickup, Truck, Bus), aur order me category.
-- Purane "Both" rates do rate ban jaate hain: Bike aur Car, usi price par.

CREATE TABLE rates_new (
  id        TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  kind      TEXT NOT NULL CHECK (kind IN ('service', 'facility')),
  name      TEXT NOT NULL,
  price     INTEGER NOT NULL DEFAULT 0,
  note      TEXT,
  vehicle   TEXT NOT NULL CHECK (vehicle IN ('Bike', 'Auto', 'Car', 'Pickup', 'Truck', 'Bus'))
);
-- Ek centre me ek naam + ek category ka ek hi rate.
CREATE UNIQUE INDEX uq_rates_item ON rates_new (tenant_id, kind, name COLLATE NOCASE, vehicle);

INSERT OR IGNORE INTO rates_new (id, tenant_id, kind, name, price, note, vehicle)
  SELECT id, tenant_id, kind, name, price, note, vehicle FROM rates WHERE vehicle IN ('Car', 'Bike');
INSERT OR IGNORE INTO rates_new (id, tenant_id, kind, name, price, note, vehicle)
  SELECT id, tenant_id, kind, name, price, note, 'Car' FROM rates WHERE vehicle = 'Both';
INSERT OR IGNORE INTO rates_new (id, tenant_id, kind, name, price, note, vehicle)
  SELECT lower(hex(randomblob(16))), tenant_id, kind, name, price, note, 'Bike' FROM rates WHERE vehicle = 'Both';

DROP TABLE rates;
ALTER TABLE rates_new RENAME TO rates;
CREATE INDEX idx_rates_tenant_kind ON rates (tenant_id, kind);

ALTER TABLE orders ADD COLUMN vehicle_category TEXT NOT NULL DEFAULT 'Car';
UPDATE orders SET vehicle_category = CASE
    WHEN lower(vehicle_type) LIKE '%bike%' OR lower(vehicle_type) LIKE '%scooter%' OR lower(vehicle_type) LIKE '%motorcycle%' OR lower(vehicle_type) LIKE '%moped%' THEN 'Bike'
    WHEN lower(vehicle_type) LIKE '%rickshaw%' OR lower(vehicle_type) = 'auto' OR lower(vehicle_type) LIKE '%3 wheel%' OR lower(vehicle_type) LIKE '%three wheel%' OR lower(vehicle_type) LIKE '%loader%' THEN 'Auto'
    WHEN lower(vehicle_type) LIKE '%bus%' OR lower(vehicle_type) LIKE '%traveller%' OR lower(vehicle_type) LIKE '%traveler%' THEN 'Bus'
    WHEN lower(vehicle_type) LIKE '%pickup%' OR lower(vehicle_type) LIKE '%tempo%' OR lower(vehicle_type) LIKE '%mini truck%' OR lower(vehicle_type) LIKE '%chhota%' THEN 'Pickup'
    WHEN lower(vehicle_type) LIKE '%truck%' OR lower(vehicle_type) LIKE '%lorry%' OR lower(vehicle_type) LIKE '%tipper%' OR lower(vehicle_type) LIKE '%tanker%' OR lower(vehicle_type) LIKE '%trailer%' THEN 'Truck'
    ELSE 'Car'
  END;
