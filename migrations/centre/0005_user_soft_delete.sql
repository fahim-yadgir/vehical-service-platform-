-- Migration number: 0005
-- CENTRE_DB: staff/manager ko hatane par row rehti hai (orders me naam dikhta rahe), bas deleted_at lag jaata hai.
ALTER TABLE users ADD COLUMN deleted_at TEXT;
