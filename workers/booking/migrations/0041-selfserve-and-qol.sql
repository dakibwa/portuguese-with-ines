-- Self-serve teacher settings, billing/attendance controls, private lesson notes,
-- weekly-run pause/resume, quiet waitlist, subscribable student calendar feed,
-- and reusable teacher snippets (Pass 1A).
--
-- 100% additive. Apply directly with `wrangler d1 execute --file` to staging,
-- then production, before deploying the Worker that reads it (never run
-- `wrangler d1 migrations apply` because the d1_migrations ledger is empty).

ALTER TABLE bookings ADD COLUMN teacher_note TEXT NOT NULL DEFAULT '';
ALTER TABLE bookings ADD COLUMN unpaid_followup_sent_at TEXT;
ALTER TABLE bookings ADD COLUMN waived_at TEXT;
ALTER TABLE bookings ADD COLUMN same_day_fee_waived_at TEXT;
ALTER TABLE bookings ADD COLUMN notice_hours INTEGER;
ALTER TABLE bookings ADD COLUMN agreed_same_day_fee_cents INTEGER;
ALTER TABLE bookings ADD COLUMN agreed_no_show_fee_cents INTEGER;
ALTER TABLE bookings ADD COLUMN no_show_undone_at TEXT;

ALTER TABLE availability_exceptions ADD COLUMN stretch_id TEXT;
CREATE INDEX IF NOT EXISTS idx_exceptions_stretch ON availability_exceptions (stretch_id);

ALTER TABLE booking_series ADD COLUMN paused_at TEXT;
ALTER TABLE booking_series ADD COLUMN paused_until TEXT;

ALTER TABLE students ADD COLUMN calendar_feed_token TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_students_calendar_feed_token
  ON students (calendar_feed_token) WHERE calendar_feed_token IS NOT NULL;

CREATE TABLE IF NOT EXISTS waitlist_entries (
  id TEXT PRIMARY KEY,
  student_id TEXT REFERENCES students(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  lesson_type_id TEXT NOT NULL REFERENCES lesson_types(id),
  preferred_days TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(preferred_days) AND json_type(preferred_days) = 'array'),
  preferred_window TEXT NOT NULL DEFAULT 'any' CHECK (preferred_window IN ('any', 'morning', 'afternoon', 'evening')),
  mode TEXT NOT NULL DEFAULT 'any' CHECK (mode IN ('any', 'online', 'porto')),
  timezone TEXT NOT NULL DEFAULT 'Europe/Lisbon',
  unsubscribe_token TEXT NOT NULL UNIQUE,
  notified_at TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_waitlist_active ON waitlist_entries (notified_at, expires_at, created_at);
CREATE INDEX IF NOT EXISTS idx_waitlist_email ON waitlist_entries (email);
CREATE INDEX IF NOT EXISTS idx_waitlist_student ON waitlist_entries (student_id);

CREATE TABLE IF NOT EXISTS teacher_snippets (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 120),
  body TEXT NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 2000),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
