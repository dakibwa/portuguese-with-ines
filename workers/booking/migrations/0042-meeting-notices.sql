-- Apply this file alone to staging, then production. Keep the kind predicate
-- in sync with syncPendingMeetings so the minute sweep can seek by creation
-- time and check both individual and series notices in the index.
CREATE INDEX IF NOT EXISTS idx_email_log_meeting_notices
  ON email_log (created_at, booking_id, dedupe_key, kind)
  WHERE kind IN ('student_booked', 'student_rescheduled', 'student_series_booked', 'student_series_moved');
