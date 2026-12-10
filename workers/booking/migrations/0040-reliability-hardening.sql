-- Reliability, deliverability and privacy hardening ported from Teaches:
--   1. Dispute and partial/Dashboard refund tracking on bookings (booking_disputes,
--      refunded_cents, same_day_fee_refunded_cents, PaymentIntent indexes).
--   2. Exponential retry backoff and attempt cap on email_log (attempts, next_retry_at).
--   3. D1 cron sweep lease (sweep_leases) to prevent overlapping 1-minute fan-out.
--   4. RFC 8058 dormant come-back email opt-out (students.dormant_unsubscribed_at).
--   5. GDPR student account erasure marker (students.erased_at).
--
-- 100% additive. Apply directly with `wrangler d1 execute --file` to staging,
-- then production, before deploying the Worker that reads it (never run
-- `wrangler d1 migrations apply` because the d1_migrations ledger is empty).

ALTER TABLE bookings ADD COLUMN refunded_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN same_day_fee_refunded_cents INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_bookings_payment_intent ON bookings (stripe_payment_intent);
CREATE INDEX IF NOT EXISTS idx_bookings_same_day_fee_payment_intent ON bookings (same_day_fee_payment_intent);

CREATE TABLE IF NOT EXISTS booking_disputes (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL REFERENCES bookings(id),
  part TEXT NOT NULL CHECK (part IN ('lesson', 'fee')),
  payment_intent TEXT NOT NULL,
  charge_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,
  amount_cents INTEGER,
  reason TEXT NOT NULL DEFAULT '',
  event_created INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_booking_disputes_booking ON booking_disputes (booking_id, part);

ALTER TABLE email_log ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE email_log ADD COLUMN next_retry_at TEXT;

CREATE TABLE IF NOT EXISTS sweep_leases (
  name TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  leased_until TEXT NOT NULL
);

ALTER TABLE students ADD COLUMN dormant_unsubscribed_at TEXT;
ALTER TABLE students ADD COLUMN erased_at TEXT;
