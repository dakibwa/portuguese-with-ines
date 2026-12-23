-- Embrulhos: a student's year as a wrapped present, at portuguesewithines.com/embrulho2026/<name>
-- (22 December 2026, Dan). `page` is the whole page as it was made, `picture` the preview its link
-- shows (a PNG in base64), and `message` the line Inês writes on it herself. Nobody sees one until
-- `opened`; before that, only its `key` opens it. See workers/booking/wraps.mjs.
--
-- Additive. Apply to both databases before deploying the Worker that reads it: that Worker clears
-- these rows when a student is deleted or erased.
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
