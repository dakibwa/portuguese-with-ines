-- Apply once to each existing database. Existing lessons keep following
-- the student's rate, and the previous Worker can still insert bookings.
ALTER TABLE bookings ADD COLUMN price_override INTEGER NOT NULL DEFAULT 0 CHECK (price_override IN (0, 1));
