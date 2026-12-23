import { EXPRESSION_SELECT_PREFIXED, ExpressionProblem, unpackExpression } from "./expressions.mjs";
import { dateKey, homeZone, parseDateKey } from "./time.mjs";

const DAY_MS = 86400000;

/**
 * Monday-anchored week index in `timeZone` (Porto by default).
 * 1970-01-01 was a Thursday, so shifting by +3 days starts week 1 on Monday
 * 1970-01-05 and rolls forward every Monday at 00:00 local time.
 */
export function expressionWeekIndex(now = new Date(), timeZone = homeZone()) {
  const parsed = parseDateKey(dateKey(now, timeZone));
  const dayNumber = Math.floor(Date.UTC(parsed.year, parsed.month - 1, parsed.day) / DAY_MS);
  return Math.floor((dayNumber + 3) / 7);
}

/** Deterministically pick one published expression for the week in `timeZone`. */
export function pickExpressionOfTheWeek(published, now = new Date(), timeZone = homeZone()) {
  if (!Array.isArray(published) || !published.length) return null;
  const week = expressionWeekIndex(now, timeZone);
  const index = ((week % published.length) + published.length) % published.length;
  return published[index] ?? null;
}

export const PUBLISHED_EXPRESSIONS_SQL = `SELECT id, expression, meaning_pt AS meaningPt, meaning_en AS meaningEn, literal_en AS literalEn
  FROM expressions WHERE published = 1 ORDER BY sort_order, id`;

export function formatExpressionOfTheWeek(rows, now = new Date(), timeZone = homeZone()) {
  const picked = pickExpressionOfTheWeek(rows ?? [], now, timeZone);
  if (!picked) return null;
  return {
    id: picked.id,
    expression: picked.expression,
    meaningPt: picked.meaningPt ?? "",
    meaningEn: picked.meaningEn ?? "",
    literalEn: picked.literalEn ?? ""
  };
}

/**
 * Quiet weekly Portuguese expression for booking confirmation and lesson
 * reminders. Only published expressions are eligible, ordered stably by
 * `sort_order, id`; returns `null` when none are published.
 */
export async function expressionOfTheWeek(db, now = new Date(), timeZone = homeZone()) {
  let rows;
  try {
    const result = await db.prepare(PUBLISHED_EXPRESSIONS_SQL).all();
    rows = result?.results ?? [];
  } catch (error) {
    if (/no such table/i.test(String(error?.message ?? error))) return null;
    throw error;
  }
  return formatExpressionOfTheWeek(rows, now, timeZone);
}

/**
 * Expressions are Inês's alone until opened to students. D1 `settings.expressions_for_students`
 * overrides the Worker env var `EXPRESSIONS_FOR_STUDENTS`; when unset, only `"1"` opens them.
 */
export const expressionsOpenToStudents = (env, settings = null) =>
  settings && typeof settings.expressionsForStudents === "boolean"
    ? settings.expressionsForStudents
    : env.EXPRESSIONS_FOR_STUDENTS === "1";

/** What a student reads while expressions are closed: nothing to show, so Your lessons shows no card. */
export const closedExpressions = () => ({ expression: null, painting: null, canPick: false, hasPublished: false, shuffleLabels: [] });

// The handler resolves studentId from the session. Clients never choose an
// expression ID, reset their history, or supply another student's identity.
export async function studentExpressions(db, studentId, requestId) {
  // Read the latest picked expression (full row), unseen draw labels, and
  // published presence in one D1 batch round-trip instead of four queries.
  const [pickedRes, unseenRes, availableRes] = await db.batch([
    db.prepare(`SELECT ${EXPRESSION_SELECT_PREFIXED}, p.painting FROM expression_picks p
      JOIN expressions e ON e.id = p.expression_id AND e.published = 1
      WHERE p.student_id = ? ${requestId ? "AND p.request_id = ?" : ""}
      ORDER BY p.id DESC LIMIT 1`).bind(studentId, ...(requestId ? [requestId] : [])),
    db.prepare(`SELECT e.expression FROM expressions e WHERE e.published = 1
      AND NOT EXISTS (SELECT 1 FROM expression_picks p WHERE p.student_id = ? AND p.expression_id = e.id)
      ORDER BY random() LIMIT 8`).bind(studentId),
    db.prepare("SELECT EXISTS(SELECT 1 FROM expressions WHERE published = 1) AS available"),
  ]);
  const picked = pickedRes?.results?.[0] ?? null;
  const { painting = null, ...expression } = picked ?? {};
  const unseen = unseenRes?.results ?? [];
  const available = availableRes?.results?.[0] ?? null;
  return {
    expression: picked && unpackExpression(expression),
    painting: painting && JSON.parse(painting),
    canPick: unseen.length > 0,
    hasPublished: Boolean(available?.available),
    shuffleLabels: unseen.map((row) => row.expression),
  };
}

export async function pickExpression(db, studentId, body, authorization = null) {
  if (Object.keys(body).some((key) => key !== "requestId") || typeof body.requestId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.requestId)) {
    throw new ExpressionProblem("Please try picking the expression again.");
  }
  // Selection and reservation are ONE SQLite write. Each student has a unique
  // expression constraint; a retried request returns its original reservation.
  // Concurrent requests cannot both consume the same expression.
  await db.prepare(`INSERT INTO expression_picks (student_id, expression_id, request_id, created_at)
    SELECT ?, e.id, ?, ? FROM expressions e WHERE e.published = 1
      AND NOT EXISTS (SELECT 1 FROM expression_picks p WHERE p.student_id = ? AND p.expression_id = e.id)
      AND NOT EXISTS (SELECT 1 FROM expression_picks p WHERE p.student_id = ? AND p.request_id = ?)
      AND (${authorization?.sql ?? "1"})
    ORDER BY random() LIMIT 1`)
    .bind(studentId, body.requestId, new Date().toISOString(), studentId, studentId, body.requestId, ...(authorization?.values ?? [])).run();
  return studentExpressions(db, studentId, body.requestId);
}

/*
 * A student's own painting of an expression they were given (22 December 2026,
 * Dan). It is strokes on a sheet 1000 wide and 750 tall: at most 300 of them,
 * each up to 500 points, and 16,000 numbers in all. It is kept on the draw, so
 * there is one for each expression and it goes when the draw does. Six words
 * and whole numbers are all that is ever kept, so a page that shows one is
 * never handed any text.
 */
const PAINTS = ["navy", "coral", "brick", "lilac", "grape", "cream"];
/** The biggest painting that can be kept is about 84 KB as JSON. */
export const PAINTING_BODY_LIMIT = 102400;

const exactly = (value, ...keys) => value !== null && typeof value === "object" && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));

function isPainting(value) {
  if (!exactly(value, "strokes") || !Array.isArray(value.strokes) || value.strokes.length < 1 || value.strokes.length > 300) return false;
  let numbers = 0;
  return value.strokes.every((stroke) => {
    if (!exactly(stroke, "colour", "size", "points") || !PAINTS.includes(stroke.colour) || ![1, 2].includes(stroke.size)) return false;
    const { points } = stroke;
    if (!Array.isArray(points) || points.length < 2 || points.length > 1000 || points.length % 2) return false;
    numbers += points.length;
    return numbers <= 16000 && points.every((at, index) => Number.isInteger(at) && at >= 0 && at <= (index % 2 ? 750 : 1000));
  });
}

/** Keeps a student's painting in place of any earlier one, or takes it down when it is null. */
export async function keepPainting(db, studentId, expressionId, body, authorization = null) {
  const { painting } = body;
  if (!exactly(body, "painting") || (painting !== null && !isPainting(painting))) {
    throw new ExpressionProblem("We couldn’t keep that painting, so please try a simpler one.");
  }
  // One write: the expression is one they were given and their session still
  // stands, or nothing changes.
  const result = await db.prepare(`UPDATE expression_picks SET painting = ?, painted_at = ?
    WHERE student_id = ? AND expression_id = ? AND (${authorization?.sql ?? "1"})`)
    .bind(painting && JSON.stringify(painting), painting && new Date().toISOString(), studentId, expressionId, ...(authorization?.values ?? [])).run();
  if (result.meta.changes) return { painting };
  // Nothing was written: say which condition stopped it.
  if (!await db.prepare("SELECT 1 AS found FROM expression_picks WHERE student_id = ? AND expression_id = ?").bind(studentId, expressionId).first()) {
    throw new ExpressionProblem("That expression was not found.", 404);
  }
  throw new ExpressionProblem("Please sign in again.", 401);
}

/** A student's last 24 paintings, newest first. They see those of published expressions; Inês sees them all. */
export async function studentPaintings(db, studentId, publishedOnly = false) {
  const { results } = await db.prepare(`SELECT e.id, e.expression, p.painting, p.painted_at AS paintedAt
    FROM expression_picks p JOIN expressions e ON e.id = p.expression_id ${publishedOnly ? "AND e.published = 1" : ""}
    WHERE p.student_id = ? AND p.painting IS NOT NULL ORDER BY p.painted_at DESC, p.id DESC LIMIT 24`).bind(studentId).all();
  return { paintings: results.map((row) => ({ ...row, painting: JSON.parse(row.painting) })) };
}
