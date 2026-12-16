-- Migration number: 0007
-- CENTRE_DB: printable bills. Ek order ka ek bill, aur har centre ka apna 0001, 0002... number.
CREATE TABLE bill_counters (
  tenant_id TEXT PRIMARY KEY REFERENCES tenants (id) ON DELETE CASCADE,
  last      INTEGER NOT NULL
);

CREATE TABLE bills (
  id              TEXT PRIMARY KEY,
  tenant_id       TEXT NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  order_id        TEXT NOT NULL UNIQUE REFERENCES orders (id) ON DELETE CASCADE,
  number          TEXT NOT NULL,
  items           TEXT NOT NULL, -- JSON: [{ description, qty, rate }]
  subtotal        INTEGER NOT NULL,
  gst_percent     INTEGER NOT NULL DEFAULT 0,
  gst_amount      INTEGER NOT NULL DEFAULT 0,
  total           INTEGER NOT NULL,
  created_by_id   TEXT NOT NULL,
  created_by_name TEXT NOT NULL,
  created_at      TEXT NOT NULL,
  UNIQUE (tenant_id, number)
);
CREATE INDEX idx_bills_tenant ON bills (tenant_id, created_at);
