-- Where a student usually lives, for the VAT code on their receipts (28
-- November 2026, Dan: put it "on the onus of the student"). An online lesson
-- for someone who lives outside Portugal is not taxed in Portugal (CIVA art.
-- 6.º n.º 9 i)), so a student booking online says where they live; empty
-- until they do, which receipts treat as Portugal.
--
-- `residence_declared_at` is when it was last given, `residence_set_by` who
-- gave it ('student', or 'teacher' when Inês recorded what they told her),
-- and `residence_connection_country` the country Cloudflare placed their
-- connection in at that moment, kept beside it as evidence. Nothing else
-- reads the connection country.
--
-- Additive. Apply to both databases before deploying the Worker that writes
-- it: /health reports `schema` until the columns exist.
ALTER TABLE students ADD COLUMN residence_country TEXT NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN residence_declared_at TEXT;
ALTER TABLE students ADD COLUMN residence_set_by TEXT NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN residence_connection_country TEXT NOT NULL DEFAULT '';
