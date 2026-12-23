/* Writes the SQL that puts one embrulho in the database, closed: a student's year as a page, and the
   picture its link shows (1200 × 630 PNG). Loading it again changes both and keeps its key, Inês's
   words and whether it is open. docs-booking-system.md, "A student's year, wrapped", has the rest.
   node scripts/wrap.mjs <name> <page.html> <picture.png> [student id] > wrap.sql */
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";

const [slug, page, picture, student] = process.argv.slice(2), YEAR = 2026;
if (!/^[a-z0-9-]{1,40}$/.test(slug ?? "") || !picture) throw new Error("node scripts/wrap.mjs <name> <page.html> <picture.png> [student id]");
const text = (value) => (value ? `'${value.replaceAll("'", "''")}'` : "NULL"), one = `year = ${YEAR} AND slug = ${text(slug)}`;
// D1 takes 100 KB a statement, so a page goes in by pieces.
const [first, ...rest] = readFileSync(page, "utf8").match(/[\s\S]{1,24000}/gu);
console.log([
  `INSERT INTO wraps (year, slug, key, updated_at, page) VALUES (${YEAR}, ${text(slug)}, '${randomBytes(18).toString("base64url")}', '', '') ON CONFLICT DO NOTHING;`,
  `UPDATE wraps SET student_id = ${text(student)}, updated_at = '${new Date().toISOString()}', picture = '${readFileSync(picture).toString("base64")}', page = ${text(first)} WHERE ${one};`,
  ...rest.map((piece) => `UPDATE wraps SET page = page || ${text(piece)} WHERE ${one};`)
].join("\n"));
