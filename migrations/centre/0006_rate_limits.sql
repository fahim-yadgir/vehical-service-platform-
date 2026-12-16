-- Migration number: 0006
-- CENTRE_DB: login aur password badalne ki koshishon ki ginti.
CREATE TABLE rate_limits (
  key          TEXT PRIMARY KEY,
  count        INTEGER NOT NULL,
  window_start TEXT NOT NULL
);
CREATE INDEX idx_rate_limits_window ON rate_limits (window_start);