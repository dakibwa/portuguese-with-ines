-- Booking system schema for Português com a Inês.
--
-- All instants are stored as ISO-8601 UTC strings ("2026-09-03T09:00:00.000Z").
-- Wall-clock availability is stored as minutes-from-midnight in Porto time and
-- resolved against Europe/Lisbon at query time, so the stored rules survive DST
-- rather than drifting an hour twice a year.

CREATE TABLE IF NOT EXISTS lesson_types (
  id               TEXT PRIMARY KEY,
  slug             TEXT NOT NULL UNIQUE,
  name             TEXT NOT NULL,
  description      TEXT NOT NULL DEFAULT '',
  duration_minutes INTEGER NOT NULL,
  price_cents      INTEGER NOT NULL,
  sort_order       INTEGER NOT NULL DEFAULT 0,
  active           INTEGER NOT NULL DEFAULT 1
);

-- Recurring weekly teaching hours. weekday: 0=Sunday .. 6=Saturday, matching
-- JavaScript's getUTCDay() so there is one convention end to end.
--
-- last_start_minute retains its original name and holds the finish of the teaching window.
CREATE TABLE IF NOT EXISTS availability_rules (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  weekday           INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_minute      INTEGER NOT NULL CHECK (start_minute BETWEEN 0 AND 1440),
  last_start_minute INTEGER NOT NULL CHECK (last_start_minute BETWEEN 0 AND 1440),
  active            INTEGER NOT NULL DEFAULT 1,
  CHECK (last_start_minute >= start_minute)
);

-- One-off overrides on a specific Porto calendar date.
--   kind='blocked' with NULL minutes  -> whole day off
--   kind='blocked' with minutes       -> that window only
--   kind='extra'                      -> bookable outside the weekly rules
-- One-off overrides on a specific Porto date, or — when `weekday` is set and
-- `date` is null — a block that recurs every week, such as lunch.
--   kind='blocked' with NULL minutes  -> whole day off
--   kind='blocked' with minutes       -> that window only
--   kind='extra'                      -> bookable outside the weekly rules
CREATE TABLE IF NOT EXISTS availability_exceptions (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  date         TEXT,
  weekday      INTEGER CHECK (weekday IS NULL OR weekday BETWEEN 0 AND 6),
  kind         TEXT NOT NULL CHECK (kind IN ('blocked', 'extra')),
  start_minute INTEGER,
  end_minute   INTEGER,
  note         TEXT NOT NULL DEFAULT '',
  created_at   TEXT NOT NULL,
  -- Groups multi-day closed stretches created via POST /admin/exceptions/stretch (migration 0041).
  stretch_id   TEXT,
  CHECK (date IS NOT NULL OR weekday IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_exceptions_date ON availability_exceptions (date);
CREATE INDEX IF NOT EXISTS idx_exceptions_weekday ON availability_exceptions (weekday);
CREATE INDEX IF NOT EXISTS idx_exceptions_stretch ON availability_exceptions (stretch_id);

-- Student accounts. Booking requires one, so a student's lessons persist and
-- they can see and change all of them in one place rather than depending on
-- having kept the right confirmation email.
CREATE TABLE IF NOT EXISTS students (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  phone         TEXT NOT NULL DEFAULT '',
  -- Optional Portuguese tax number, 9 digits, for the fatura-recibo Inês
  -- issues (migration 0017). Empty means consumidor final.
  nif           TEXT NOT NULL DEFAULT '',
  -- Where they usually live, as an ISO country code, for the VAT code on
  -- receipts for online lessons (migration 0039); empty is treated as
  -- Portugal. When it was given, by whom ('student' or 'teacher'), and the
  -- country their connection came from then, kept as evidence.
  residence_country TEXT NOT NULL DEFAULT '',
  residence_declared_at TEXT,
  residence_set_by TEXT NOT NULL DEFAULT '',
  residence_connection_country TEXT NOT NULL DEFAULT '',
  -- The splat the student chose to wear beside their name in their account
  -- (migration 0022); empty shows their initial instead.
  mark          TEXT NOT NULL DEFAULT '',
  timezone      TEXT NOT NULL DEFAULT 'Europe/Lisbon',
  password_hash TEXT NOT NULL,
  -- Google's stable account id, and what a Google sign-in matches on. Migration
  -- 0004 added it to the live database but never here, so a database built
  -- fresh from this file had no column for it and Google sign-in failed on its
  -- first query.
  google_sub    TEXT,
  -- 'teacher' grants the admin endpoints. Inês signs in as herself rather than
  -- pasting a shared token, though ADMIN_TOKEN remains as a way back in.
  role          TEXT NOT NULL DEFAULT 'student',
  session_version INTEGER NOT NULL DEFAULT 0,
  -- When the current address was proven to receive mail: a Google sign-in, a
  -- completed password reset or a confirmed email change (migration 0020).
  -- Registration leaves it empty, and a lesson Inês books for an unproven
  -- address with a password first clears that password and its sessions.
  email_verified_at TEXT,
  -- Stripe's opaque identifiers for charging a saved card again (migration
  -- 0009). The card itself lives at Stripe; these are references, not secrets.
  stripe_customer_id    TEXT,
  stripe_payment_method TEXT,
  -- When the student saved a card for every lesson from their account, which
  -- lets lessons Inês adds be charged to it after each one (migration 0023).
  -- A card saved at one booking's checkout leaves this empty.
  card_consent_at TEXT,
  -- Removing a card retires every setup already open, even before the first
  -- card has been confirmed (migration 0033).
  card_setup_version INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL,
  last_login_at TEXT,
  -- 1 for a student Inês set up who hasn't been emailed by the site yet
  -- (migration 0025). Until she sends their welcome, and while they have
  -- never signed in, emails about their lessons are held.
  awaiting_welcome INTEGER NOT NULL DEFAULT 0,
  -- 1 for a teacher who is also one of Inês's students (migration 0032): she
  -- added their email from Add student. They stay a teacher everywhere and
  -- also have lessons, a card and homework like any student.
  also_student INTEGER NOT NULL DEFAULT 0,
  -- When Inês marked them dormant (migration 0036): no lesson in a while, kept
  -- apart in her list. A lesson of theirs ending after it wakes them again.
  dormant_at TEXT,
  -- When her come-back email to dormant students last went to them.
  dormant_emailed_at TEXT,
  -- When the student opted out of dormant come-back emails (RFC 8058, migration 0040).
  dormant_unsubscribed_at TEXT,
  -- When the student's account was erased under GDPR (migration 0040); statutory
  -- tax/receipt rows remain scrubbed of contact PII.
  erased_at TEXT,
  -- Her plan for them, or their profile once she keeps notes on them (migration 0038).
  lesson_plan TEXT NOT NULL DEFAULT '',
  lesson_plan_updated_at TEXT,
  -- Rotatable token for the student's live subscribable .ics calendar feed (migration 0041).
  calendar_feed_token TEXT
);

CREATE INDEX IF NOT EXISTS idx_students_role ON students (role);
CREATE UNIQUE INDEX IF NOT EXISTS idx_students_calendar_feed_token
  ON students (calendar_feed_token) WHERE calendar_feed_token IS NOT NULL;

-- Emails are matched case-insensitively; the column already stores them
-- lower-cased, and this makes the lookup an index hit rather than a scan.
CREATE INDEX IF NOT EXISTS idx_students_email ON students (email);

-- Failed sign-in attempts, so an account can be slowed down under guessing
-- without locking the real student out permanently.
CREATE TABLE IF NOT EXISTS login_attempts (
  email      TEXT NOT NULL,
  at         TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_login_attempts ON login_attempts (email, at);

-- Reset tokens are single-use: the row is deleted when spent, so a link in an
-- old email cannot be replayed.
CREATE TABLE IF NOT EXISTS password_resets (
  nonce      TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- One-click sign-in links (migration 0023). A row is the record that a link
-- is unspent; the address it was sent to must still be the account's.
CREATE TABLE IF NOT EXISTS sign_in_links (
  nonce      TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  email      TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS sign_in_links_student ON sign_in_links (student_id);

-- A requested address change, held here until the new address proves itself.
-- Deliberately not on `students`: an unconfirmed address must never sit in the
-- row that sign-in matches against. See migrations/0008-email-changes.sql.
CREATE TABLE IF NOT EXISTS email_changes (
  nonce      TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students (id),
  new_email  TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_email_changes_student ON email_changes (student_id);

CREATE TABLE IF NOT EXISTS bookings (
  meeting_url TEXT,
  meeting_event_id TEXT,
  meeting_sequence INTEGER,
  meeting_claim_id TEXT,
  meeting_retry_at TEXT,
  meeting_attempts INTEGER NOT NULL DEFAULT 0,
  meeting_notified_at TEXT,
  meeting_notification_claim_until TEXT,
  charge_started_at TEXT,
  same_day_fee_started_at TEXT,
  charge_request TEXT,
  same_day_fee_request TEXT,
  id                TEXT PRIMARY KEY,
  reference         TEXT NOT NULL UNIQUE,
  lesson_type_id    TEXT NOT NULL REFERENCES lesson_types (id),
  student_id        TEXT REFERENCES students (id),
  -- Name and email are copied onto the booking rather than only joined, so a
  -- past lesson still reads correctly if the student later changes either.
  -- Inês's own corrections from Students (the name, phone and, for someone who
  -- never signed in, the email) are the exception: they reach every booking.
  student_name      TEXT NOT NULL,
  student_email     TEXT NOT NULL,
  student_phone     TEXT NOT NULL DEFAULT '',
  student_timezone  TEXT NOT NULL DEFAULT 'Europe/Lisbon',
  location          TEXT NOT NULL DEFAULT 'online' CHECK (location IN ('online', 'porto')),
  notes             TEXT NOT NULL DEFAULT '',
  starts_at         TEXT NOT NULL,
  ends_at           TEXT NOT NULL,
  -- pending_payment is a slot held while Stripe checkout is open. It becomes
  -- confirmed on the webhook, or lapses when hold_expires_at passes.
  status            TEXT NOT NULL DEFAULT 'confirmed'
                      CHECK (status IN ('confirmed', 'cancelled', 'pending_payment')),
  -- ICS SEQUENCE. Every change increments it or calendar clients ignore the update.
  sequence          INTEGER NOT NULL DEFAULT 0,
  reschedule_count  INTEGER NOT NULL DEFAULT 0,
  -- Set when a change landed on the lesson's own Porto date: this is what the
  -- EUR 5 same-day fee is charged against, and why Inês is emailed about it.
  same_day_change   INTEGER NOT NULL DEFAULT 0,
  previous_starts_at TEXT,
  -- When the student last changed this lesson (time, length or place), for Inês's
  -- Needs you; cleared when she moves it (migration 0028).
  student_changed_at TEXT,
  cancelled_at      TEXT,
  cancelled_by      TEXT,
  cancellation_message TEXT,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  -- 'recorded' is a lesson Inês recorded after it happened, for the record
  -- only: no price, never charged, chased or receipted (15 October 2026).
  -- 'free' is a lesson at a price Inês set to €0: amount_cents 0, never
  -- charged, chased, receipted or moved onto a card (16 October 2026).
  payment_status    TEXT NOT NULL DEFAULT 'not_required',
  amount_cents      INTEGER,
  -- The teacher fixed this one lesson's amount at its current length.
  price_override    INTEGER NOT NULL DEFAULT 0 CHECK (price_override IN (0, 1)),
  stripe_session_id TEXT,
  stripe_payment_intent TEXT,
  hold_expires_at   TEXT,
  -- Explicit agreement to an amount decided by the chosen lesson, charged
  -- automatically when that lesson ends. Stripe stores the card itself.
  payment_consent_at TEXT,
  payment_consent_version TEXT,
  attendance_status TEXT NOT NULL DEFAULT 'expected'
                    CHECK (attendance_status IN ('expected', 'no_show')),
  no_show_marked_at TEXT,
  -- The amount actually taken can be the normal lesson price or the EUR 5
  -- no-show amount. Keep it separate from amount_cents, which is the booked
  -- lesson price and must remain available for audit.
  charged_cents INTEGER,
  -- Amount refunded in Stripe (partial or full, Dashboard or app, migration 0040).
  refunded_cents INTEGER NOT NULL DEFAULT 0,
  -- A same-day move/cancellation is a separate charge from the later lesson.
  -- One booking can incur it at most once, even if the action is retried.
  same_day_fee_status TEXT NOT NULL DEFAULT 'not_required',
  same_day_fee_cents INTEGER,
  same_day_fee_refunded_cents INTEGER NOT NULL DEFAULT 0,
  same_day_fee_payment_intent TEXT,
  same_day_fee_session_id TEXT,
  -- Set when this lesson is one occurrence of a weekly series. Nullable: a
  -- one-off booking has no series, and everything else about the row behaves
  -- identically either way.
  series_id         TEXT REFERENCES booking_series (id),
  -- A lesson Inês added herself rather than one the student booked
  -- (migration 0023).
  added_by_teacher  INTEGER NOT NULL DEFAULT 0,
  -- Private teacher prep/recap note per booking, decoupled from Homework (migration 0041).
  teacher_note      TEXT NOT NULL DEFAULT '',
  -- Idempotency marker for the automated 3-day unpaid-lesson follow-up email (migration 0041).
  unpaid_followup_sent_at TEXT,
  -- Waive timestamps for postpay lesson/fee debts (migration 0041).
  waived_at         TEXT,
  same_day_fee_waived_at TEXT,
  -- Snapshot of booking policy terms agreed when booked so raising settings
  -- never retroactively tightens existing bookings (migration 0041).
  notice_hours      INTEGER,
  agreed_same_day_fee_cents INTEGER,
  agreed_no_show_fee_cents INTEGER,
  -- Audit timestamp when an accidental no-show was reversed after lesson end (migration 0041).
  no_show_undone_at TEXT
);

CREATE TABLE IF NOT EXISTS booking_refunds (
  booking_id TEXT PRIMARY KEY REFERENCES bookings(id),
  request TEXT NOT NULL,
  requested_by TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  stripe_refund_id TEXT,
  created_at TEXT NOT NULL,
  attempted_at TEXT
);

-- Stripe disputes tracked per dispute id so out-of-order webhooks never rewind
-- closed outcomes (migration 0040).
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

-- Availability is computed by subtracting confirmed bookings from the rules,
-- so this index carries every read on the hot path.
CREATE INDEX IF NOT EXISTS idx_bookings_window ON bookings (status, starts_at);
CREATE INDEX IF NOT EXISTS idx_bookings_email ON bookings (student_email);
CREATE INDEX IF NOT EXISTS idx_bookings_student ON bookings (student_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_bookings_session ON bookings (stripe_session_id);
CREATE INDEX IF NOT EXISTS idx_bookings_payment_intent ON bookings (stripe_payment_intent);
CREATE INDEX IF NOT EXISTS idx_bookings_same_day_fee_payment_intent ON bookings (same_day_fee_payment_intent);
CREATE INDEX IF NOT EXISTS idx_bookings_due_charge ON bookings (payment_status, ends_at);
CREATE INDEX IF NOT EXISTS idx_bookings_due_same_day_fee ON bookings (same_day_fee_status, updated_at);

-- Stripe delivers webhooks at least once; this makes handling them exactly once.
CREATE TABLE IF NOT EXISTS stripe_events (
  id           TEXT PRIMARY KEY,
  type         TEXT NOT NULL,
  processed_at TEXT NOT NULL
);

-- Delivery record and idempotency guard: a retried request must not send a
-- second confirmation. dedupe_key is what makes that true.
CREATE TABLE IF NOT EXISTS email_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id  TEXT,
  kind        TEXT NOT NULL,
  recipient   TEXT NOT NULL,
  dedupe_key  TEXT NOT NULL UNIQUE,
  status      TEXT NOT NULL,
  provider_id TEXT,
  error       TEXT,
  created_at  TEXT NOT NULL,
  -- Exact retry body and bounded send ownership (migration 0034).
  request_json TEXT,
  -- Immutable membership and terms for a confirmation, move or cancellation.
  -- Checked against every included lesson before retrying its saved body.
  lifecycle_json TEXT,
  first_attempt_at TEXT,
  send_claim_id TEXT,
  send_claim_until TEXT,
  -- Exponential retry backoff and attempt cap (migration 0040).
  attempts INTEGER NOT NULL DEFAULT 0,
  next_retry_at TEXT
);

-- Meet follow-ups for individual and series confirmations (migration 0042).
CREATE INDEX IF NOT EXISTS idx_email_log_meeting_notices
  ON email_log (created_at, booking_id, dedupe_key, kind)
  WHERE kind IN ('student_booked', 'student_rescheduled', 'student_series_booked', 'student_series_moved');

-- Lightweight D1 lease preventing overlapping 1-minute cron sweeps (migration 0040).
CREATE TABLE IF NOT EXISTS sweep_leases (
  name TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  leased_until TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Recurring student bookings. See migrations/0007-booking-series.sql for why
-- the occurrences are real booking rows rather than something derived.
CREATE TABLE IF NOT EXISTS booking_series (
  id             TEXT PRIMARY KEY,
  student_id     TEXT NOT NULL REFERENCES students (id),
  lesson_type_id TEXT NOT NULL REFERENCES lesson_types (id),
  location       TEXT NOT NULL DEFAULT 'online' CHECK (location IN ('online', 'porto')),
  notes          TEXT NOT NULL DEFAULT '',
  weekday        INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  minute_of_day  INTEGER NOT NULL CHECK (minute_of_day BETWEEN 0 AND 1439),
  occurrences    INTEGER CHECK (occurrences IS NULL OR occurrences > 0),
  status         TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended')),
  filled_to      TEXT,
  -- Legacy flag from the earlier prepay experiment (migration 0009).
  prepaid        INTEGER NOT NULL DEFAULT 0,
  -- New series use automatic_payment. `prepaid` remains only so old rows keep
  -- the promise they were created under.
  automatic_payment INTEGER NOT NULL DEFAULT 0,
  payment_consent_at TEXT,
  payment_consent_version TEXT,
  -- A weekly slot Inês set up; its weeks are checked against her lessons and
  -- days off only (migration 0023).
  added_by_teacher INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL,
  ended_at       TEXT,
  -- Pause markers for weekly runs; status stays 'active' while paused (migration 0041).
  paused_at      TEXT,
  paused_until   TEXT
);

CREATE INDEX IF NOT EXISTS idx_students_google ON students (google_sub);
CREATE INDEX IF NOT EXISTS idx_bookings_series ON bookings (series_id);
CREATE INDEX IF NOT EXISTS idx_series_student ON booking_series (student_id);
CREATE INDEX IF NOT EXISTS idx_series_active ON booking_series (status, filled_to);

CREATE TABLE IF NOT EXISTS student_recurring_rates (
  student_id TEXT NOT NULL REFERENCES students(id),
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes IN (60, 90)),
  -- 0 is a length Inês made free (migration 0031); a code is never free.
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  redeemed_at TEXT NOT NULL,
  PRIMARY KEY (student_id, duration_minutes)
);
CREATE TABLE IF NOT EXISTS request_limits (key TEXT PRIMARY KEY, window INTEGER NOT NULL, attempts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS revoked_sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS google_calendar_connections (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  teacher_id TEXT NOT NULL REFERENCES students(id),
  google_sub TEXT NOT NULL,
  email TEXT NOT NULL,
  refresh_token_encrypted TEXT NOT NULL,
  calendar_id TEXT,
  calendar_creation_attempted_at TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'reconnect')),
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS google_calendar_oauth_states (
  state_hash TEXT PRIMARY KEY,
  teacher_id TEXT NOT NULL REFERENCES students(id),
  session_version INTEGER NOT NULL,
  session_hash TEXT NOT NULL,
  verifier_encrypted TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

-- Stage 1: teacher-only expressions. Apply only as part of Dan's approved release.
CREATE TABLE IF NOT EXISTS expressions (
  id TEXT PRIMARY KEY,
  expression TEXT NOT NULL,
  normalized TEXT NOT NULL UNIQUE,
  meaning_pt TEXT NOT NULL DEFAULT '',
  meaning_en TEXT NOT NULL DEFAULT '',
  literal_en TEXT NOT NULL DEFAULT '',
  examples TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(examples) AND json_type(examples) = 'array' AND json_array_length(examples) <= 2),
  notes TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(tags) AND json_type(tags) = 'array' AND json_array_length(tags) <= 8),
  image_url TEXT NOT NULL DEFAULT '',
  image_alt TEXT NOT NULL DEFAULT '',
  published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (published = 0 OR (length(trim(meaning_pt)) > 0 AND length(trim(meaning_en)) > 0 AND json_array_length(examples) BETWEEN 1 AND 2))
);
CREATE INDEX IF NOT EXISTS expressions_order ON expressions(sort_order, id);

-- A student's own draws; another student has an independent collection.
CREATE TABLE IF NOT EXISTS expression_picks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  expression_id TEXT NOT NULL REFERENCES expressions(id) ON DELETE CASCADE,
  request_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  -- The student's own painting of it, as strokes, and when (migration 0045).
  painting TEXT CHECK (painting IS NULL OR json_valid(painting)),
  painted_at TEXT,
  UNIQUE(student_id, expression_id),
  UNIQUE(student_id, request_id)
);
CREATE INDEX IF NOT EXISTS expression_picks_latest ON expression_picks(student_id, id DESC);

-- Students' translations of an expression (migration 0037). Only those Inês
-- approved are shown, and never with the student's name.
CREATE TABLE IF NOT EXISTS expression_translations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  expression_id TEXT NOT NULL REFERENCES expressions(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  language TEXT NOT NULL CHECK (length(language) BETWEEN 1 AND 40),
  text TEXT NOT NULL CHECK (length(text) BETWEEN 1 AND 500),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TEXT NOT NULL,
  reviewed_at TEXT
);
CREATE INDEX IF NOT EXISTS expression_translations_shown ON expression_translations(expression_id, status, id);
CREATE INDEX IF NOT EXISTS expression_translations_review ON expression_translations(status, id);
CREATE UNIQUE INDEX IF NOT EXISTS expression_translations_one_pending
  ON expression_translations(student_id, expression_id) WHERE status = 'pending';
-- Lesson notes stay private. Only the reviewed, published sheet is shared.
CREATE TABLE IF NOT EXISTS lesson_homework (
  booking_id TEXT PRIMARY KEY REFERENCES bookings(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  notes TEXT NOT NULL DEFAULT '',
  level TEXT NOT NULL DEFAULT 'A1',
  minutes INTEGER NOT NULL DEFAULT 15,
  draft_json TEXT CHECK (draft_json IS NULL OR json_valid(draft_json)),
  published_json TEXT CHECK (published_json IS NULL OR json_valid(published_json)),
  published_at TEXT,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS homework_student ON lesson_homework(student_id, published_at);

CREATE TABLE IF NOT EXISTS homework_progress (
  booking_id TEXT PRIMARY KEY REFERENCES lesson_homework(booking_id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  answers_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(answers_json)),
  submission_json TEXT CHECK (submission_json IS NULL OR json_valid(submission_json)),
  completed_at TEXT,
  updated_at TEXT NOT NULL,
  -- The submission Inês was emailed about (migration 0030).
  notified_submission_id TEXT,
  notified_at TEXT
);

-- An atomic, calendar-month ceiling shared by every teacher and lesson.
-- Counts attempts, including failures: retries must never escape the limit.
CREATE TABLE IF NOT EXISTS homework_ai_usage (
  month TEXT PRIMARY KEY,
  calls INTEGER NOT NULL DEFAULT 0
);

-- What she knows about a student, as she gave it, with the profile as it stood
-- before each sort into it and what each lesson's notes said then (migration 0044).
CREATE TABLE IF NOT EXISTS student_notes (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(id),
  kind TEXT NOT NULL CHECK (kind IN ('voice', 'photo', 'text', 'profile', 'lesson')),
  body TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  organised_at TEXT,
  thumb TEXT,
  photo TEXT
);
CREATE INDEX IF NOT EXISTS idx_student_notes_student ON student_notes (student_id, created_at);

-- Quiet waitlist for open slots (migration 0041). Notifies at most once when a
-- matching slot opens or frees up; expires after 60 days.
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

-- Saved reusable feedback and lesson-note snippets for Inês (capped at 30, migration 0041).
CREATE TABLE IF NOT EXISTS teacher_snippets (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 120),
  body TEXT NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 2000),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- A student's year as a wrapped present, closed until `opened` (migration 0046).
CREATE TABLE IF NOT EXISTS wraps (
  year INTEGER NOT NULL,
  slug TEXT NOT NULL,
  student_id TEXT REFERENCES students(id) ON DELETE CASCADE,
  key TEXT NOT NULL CHECK (length(key) >= 20),
  opened INTEGER NOT NULL DEFAULT 0 CHECK (opened IN (0, 1)),
  message TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  picture TEXT,
  page TEXT NOT NULL,
  PRIMARY KEY (year, slug)
);
