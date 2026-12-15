-- Migration number: 0004
-- CUSTOMER_DB: rate limit ki ginti aur password reset ke codes.
CREATE TABLE rate_limits (
  key          TEXT PRIMARY KEY,
  count        INTEGER NOT NULL,
  window_start TEXT NOT NULL
);
CREATE INDEX idx_rate_limits_window ON rate_limits (window_start);

-- Ek mobile ka ek hi active code. Code ka hash rakhte hain, code nahi.
CREATE TABLE password_resets (
  mobile     TEXT PRIMARY KEY,
  code_hash  TEXT NOT NULL,
  attempts   INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);