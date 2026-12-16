-- Migration number: 0006
-- CUSTOMER_DB: har gaadi ki category (Bike, Auto, Car, Pickup, Truck, Bus). Purani gaadiyan `type` ke naam se category pati hain.
ALTER TABLE vehicles ADD COLUMN category TEXT NOT NULL DEFAULT 'Car';
UPDATE vehicles SET category = CASE
    WHEN lower(type) LIKE '%bike%' OR lower(type) LIKE '%scooter%' OR lower(type) LIKE '%motorcycle%' OR lower(type) LIKE '%moped%' THEN 'Bike'
    WHEN lower(type) LIKE '%rickshaw%' OR lower(type) = 'auto' OR lower(type) LIKE '%3 wheel%' OR lower(type) LIKE '%three wheel%' OR lower(type) LIKE '%loader%' THEN 'Auto'
    WHEN lower(type) LIKE '%bus%' OR lower(type) LIKE '%traveller%' OR lower(type) LIKE '%traveler%' THEN 'Bus'
    WHEN lower(type) LIKE '%pickup%' OR lower(type) LIKE '%tempo%' OR lower(type) LIKE '%mini truck%' OR lower(type) LIKE '%chhota%' THEN 'Pickup'
    WHEN lower(type) LIKE '%truck%' OR lower(type) LIKE '%lorry%' OR lower(type) LIKE '%tipper%' OR lower(type) LIKE '%tanker%' OR lower(type) LIKE '%trailer%' THEN 'Truck'
    ELSE 'Car'
  END;
