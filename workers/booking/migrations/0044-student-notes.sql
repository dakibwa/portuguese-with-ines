-- What she knows about a student, as she gave it (22 December 2026, Dan: "can
-- she also voice dictate the information she knows about her student ... that
-- stores the data then i can run claude on it"): what she said (its words, not
-- the recording), a photo, or what she typed. `organised_at` is when Claude
-- last sorted a note into the student's profile (`students.lesson_plan`). The
-- one 'profile' row holds the profile as it stood before that, for Undo.
-- Hers alone: nothing a student sees, books or is charged reads it.
--
-- Additive. Apply to both databases before deploying the Worker that writes
-- it: that Worker clears these rows when a student is deleted or erased.
CREATE TABLE IF NOT EXISTS student_notes (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(id),
  kind TEXT NOT NULL CHECK (kind IN ('voice', 'photo', 'text', 'profile')),
  body TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  organised_at TEXT,
  -- Small and full-size JPEG data URLs. The big one comes last, so reading a
  -- list of notes never touches it.
  thumb TEXT,
  photo TEXT
);
CREATE INDEX IF NOT EXISTS idx_student_notes_student ON student_notes (student_id, created_at);
