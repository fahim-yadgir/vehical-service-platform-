-- Migration number: 0005
-- CUSTOMER_DB: reset code ab mobile ki jagah customer id se juda hai (code email par jaata hai).
DROP TABLE IF EXISTS password_resets;

CREATE TABLE password_resets (
  customer_id TEXT PRIMARY KEY REFERENCES customers (id) ON DELETE CASCADE,
  code_hash   TEXT NOT NULL,
  attempts    INTEGER NOT NULL DEFAULT 0,
  expires_at  TEXT NOT NULL,
  created_at  TEXT NOT NULL
);
