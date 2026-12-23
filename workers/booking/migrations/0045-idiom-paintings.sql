-- A student's own painting of an idiom they were given (22 December 2026, Dan):
-- their brush strokes, as the JSON the Worker checked, nothing in it but whole
-- numbers and the names of six colours. It is kept on the draw it was painted
-- for, so it goes when that does: with the student, or with the expression.
-- `painted_at` is when they last painted it. Theirs, and Inês's to see.
--
-- Additive. Apply once to each database before deploying the Worker that
-- writes it: that Worker reads `painting` with every student's expression.
ALTER TABLE expression_picks ADD COLUMN painting TEXT CHECK (painting IS NULL OR json_valid(painting));
ALTER TABLE expression_picks ADD COLUMN painted_at TEXT;
