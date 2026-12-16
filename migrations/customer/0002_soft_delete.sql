-- Migration number: 0002
-- CUSTOMER_DB: soft delete (admin Users page) + index for stable paging.
ALTER TABLE customers ADD COLUMN deleted_at TEXT;
CREATE INDEX IF NOT EXISTS idx_customers_created ON customers (created_at, id);