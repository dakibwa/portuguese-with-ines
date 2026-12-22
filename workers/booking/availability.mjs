import {
  homeZone,
  addDaysToKey,
  dateKey,
  dayBounds,
  eachDateKey,
  offsetMinutes,
  parseDateKey,
  weekdayOf,
  zonedParts,
  zonedToUtc
} from "./time.mjs";
import { tutorOf } from "./tutor.mjs";

/**
 * Free slots = weekly teaching hours, plus one-off extra windows, minus blocked
 * windows, minus anything overlapping a confirmed booking, minus anything inside
 * the minimum-notice window.
 *
 * Every window is handled as minutes-from-midnight in Porto time and only
 * converted to a UTC instant at the last step, so a DST day yields the hours she
 * actually intends to teach rather than the hours arithmetic would give.
 */

function overlaps(startA, endA, startB, endB) {
  return startA < endB && startB < endA;
}

// Earlier extra-hour rows stored the last grid start. New saves keep the exact finish.
export const EXTRA_HOURS_NOTE = "Working hours (exact finish)";

function extraFinishMinute(row, interval) {
  if (row.end_minute == null) return 1440;
  return row.note === EXTRA_HOURS_NOTE ? row.end_minute : Math.min(1440, row.end_minute + interval);
}

/** Older open editors still read end_minute as the last start in an extra window. */
export function calendarExceptions(rows, interval) {
  return rows.map(row => {
    if (row.kind !== "extra") return row;
    const finish = extraFinishMinute(row, interval);
    if (row.note !== EXTRA_HOURS_NOTE) return { ...row, finish_minute: finish };
    const start = row.start_minute ?? 0;
    const last = start + Math.max(0, Math.ceil((finish - start) / interval) - 1) * interval;
    return { ...row, end_minute: last, finish_minute: finish, note: "" };
  });
}

/** Bumped in the same transaction as teaching-hour and notice-setting writes. */
export function availabilityRevisionSql() {
  return "COALESCE((SELECT value FROM settings WHERE key = 'availability_revision'), '0') = ?";
}

/**
 * One date's blocked spans as the teacher calendar sends them: whole minutes in
 * Porto time, sorted and merged. Anything malformed rejects the whole request
 * rather than being dropped, so the calendar never shows time off that was not
 * saved. A span covering the whole day is refused too — that is a day off, and
 * stored as a partial block it would outlive the next change to the day's times.
 * Extra hours' spans are held to the same rules: a whole day of lesson starts,
 * midnight to midnight, is never what she means.
 */
export function normaliseBlockedSpans(blocks) {
  if (!Array.isArray(blocks) || blocks.length > 96) return null;
  const spans = [];
  for (const block of blocks) {
    const start = block?.startMinute;
    const end = block?.endMinute;
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 1440 || end <= start) return null;
    spans.push({ start, end });
  }
  const merged = [];
  for (const span of spans.sort((a, b) => a.start - b.start)) {
    const last = merged.at(-1);
    if (last && span.start <= last.end) last.end = Math.max(last.end, span.end);
    else merged.push(span);
  }
  return merged.some((span) => span.start === 0 && span.end === 1440) ? null : merged;
}

/** Date ranges are inclusive; the same real span of teaching-clock time applies each day. */
export function normaliseOnlineOnlyPeriods(periods) {
  if (!Array.isArray(periods) || periods.length > 100) return null;
  const ids = new Set();
  const result = [];
  for (const period of periods) {
    if (typeof period?.id !== "string" || !/^[a-z0-9-]{1,64}$/i.test(period.id) || ids.has(period.id) ||
        typeof period.fromDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(period.fromDate) || !parseDateKey(period.fromDate) ||
        typeof period.toDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(period.toDate) || !parseDateKey(period.toDate) || period.toDate < period.fromDate ||
        !Number.isInteger(period.startMinute) || !Number.isInteger(period.endMinute) ||
        period.startMinute < 0 || period.endMinute > 1440 || period.endMinute <= period.startMinute) return null;
    ids.add(period.id);
    const entry = { id: period.id, fromDate: period.fromDate, toDate: period.toDate, startMinute: period.startMinute, endMinute: period.endMinute };
    if (typeof period.note === "string") {
      const cleaned = period.note.replace(/[\u0000-\u001f\u007f-\u009f]/g, "").trim().slice(0, 140);
      if (cleaned) entry.note = cleaned;
    }
    result.push(entry);
  }
  return result;
}

function onlineOnlySpans(periods, from, to) {
  if (!periods.length) return [];
  return eachDateKey(from, to).flatMap(key => instantSpans(key, periods
    .filter(period => period.fromDate <= key && key <= period.toDate)
    .map(period => ({ start: period.startMinute, end: period.endMinute }))));
}

/** A lesson crossing into an online-only period must also be online. */
export function onlineOnlyProblem(settings, startAt, endAt, location) {
  if (location !== "porto") return "";
  const start = new Date(startAt), end = new Date(endAt);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) return "";
  const spans = onlineOnlySpans(settings.onlineOnlyPeriods, dateKey(start), dateKey(end));
  return spans.some(span => overlaps(start.getTime(), end.getTime(), span.start, span.end))
    ? "That time is online only. Choose Online or another time." : "";
}

/**
 * Candidate start times (minutes from midnight, Porto) for one day.
 *
 * The grid uses each opening minute as its anchor and excludes the finish.
 * The caller checks the elapsed lesson against the working time in real instants.
 */
export function candidateStartMinutes({ startRanges, blockedSpans = [], duration, interval }) {
  const starts = new Set();

  // Each window owns its starting grid. Merging a 10:15 extra window into
  // 10:00 weekly hours would erase 10:15 when the interval is 30 minutes.
  for (const range of startRanges) {
    for (let minute = range.start; minute < range.end; minute += interval) {
      if (blockedSpans.some((span) => overlaps(minute, minute + duration, span.start, span.end))) continue;
      starts.add(minute);
    }
  }

  return [...starts].sort((a, b) => a - b);
}

/** Per-day UTC bounds plus whether the day has a single constant UTC offset. */
function dayFrame(key) {
  const { start, end } = dayBounds(key);
  const startMs = start.getTime();
  const endMs = end.getTime();
  const uniform = endMs - startMs === 86400000 && offsetMinutes(start) === offsetMinutes(new Date(endMs - 60000));
  return { start, end, startMs, endMs, uniform };
}

/** Time off covers actual instants, including both copies of a repeated hour. */
function instantSpans(key, spans, frame = dayFrame(key)) {
  if (!spans.length) return [];
  const { startMs, endMs, uniform } = frame;
  if (spans.some(span => span.start === 0 && span.end === 1440)) return [{ start: startMs, end: endMs }];
  if (uniform) {
    return spans.map(span => ({ start: startMs + span.start * 60000, end: startMs + span.end * 60000 }));
  }

  // Only Porto's two clock-change dates need this bounded minute walk. Using
  // wall-clock endpoints alone loses either a missing or a repeated hour.
  const intervals = [];
  for (let instant = startMs; instant < endMs; instant += 60000) {
    const wall = zonedParts(new Date(instant));
    const minute = wall.hour * 60 + wall.minute;
    if (!spans.some(span => minute >= span.start && minute < span.end)) continue;
    const last = intervals.at(-1);
    if (last?.end === instant) last.end += 60000;
    else intervals.push({ start: instant, end: instant + 60000 });
  }
  return intervals;
}

/** Read one timetable snapshot for a single booking or a whole weekly run. */
export async function loadTeachingHours(env, fromKey, toKey, interval, preloaded = null) {
  const [rules, exceptions] = preloaded
    ? [preloaded.rules, preloaded.exceptions]
    : await Promise.all([
        env.DB.prepare("SELECT weekday, start_minute, last_start_minute FROM availability_rules WHERE active = 1").all(),
        // One-off overrides in range, plus every recurring weekly block.
        env.DB.prepare(
          `SELECT date, weekday, kind, start_minute, end_minute, note FROM availability_exceptions
           WHERE (date BETWEEN ? AND ?) OR weekday IS NOT NULL`
        )
          .bind(fromKey, toKey)
          .all()
      ]);
  const rulesByWeekday = new Map();
  for (const rule of rules.results ?? []) {
    const list = rulesByWeekday.get(rule.weekday) ?? [];
    list.push({ start: rule.start_minute, end: rule.last_start_minute });
    rulesByWeekday.set(rule.weekday, list);
  }

  const exceptionsByDate = new Map();
  const recurringByWeekday = new Map();

  for (const exception of exceptions.results ?? []) {
    if (exception.weekday !== null && exception.weekday !== undefined) {
      const list = recurringByWeekday.get(exception.weekday) ?? [];
      list.push(exception);
      recurringByWeekday.set(exception.weekday, list);
      continue;
    }

    const list = exceptionsByDate.get(exception.date) ?? [];
    list.push(exception);
    exceptionsByDate.set(exception.date, list);
  }

  const days = new Map();
  function day(key) {
    if (days.has(key)) return days.get(key);
    const weekday = weekdayOf(key);
    const exceptions = [...(recurringByWeekday.get(weekday) ?? []), ...(exceptionsByDate.get(key) ?? [])];
    const startRanges = [...(rulesByWeekday.get(weekday) ?? []), ...exceptions.filter(row => row.kind === "extra")
      .map(row => ({ start: row.start_minute ?? 0, end: extraFinishMinute(row, interval) }))];
    const frame = dayFrame(key);
    const open = [];
    // Combine touching windows for coverage, keeping each starting grid for the picker.
    const windows = startRanges.filter(span => span.start < span.end);
    for (const span of instantSpans(key, windows, frame).sort((a, b) => a.start - b.start)) {
      const last = open.at(-1);
      if (last && span.start <= last.end) last.end = Math.max(last.end, span.end);
      else open.push(span);
    }
    const blocked = instantSpans(key, exceptions.filter(row => row.kind === "blocked")
      .map(row => ({ start: row.start_minute ?? 0, end: row.end_minute ?? 1440 })), frame);
    const contains = (start, end) => open.some(span => span.start <= start && end <= span.end)
      && !blocked.some(span => overlaps(start, end, span.start, span.end));
    const value = { startRanges, contains, frame };
    days.set(key, value);
    return value;
  }
  function problem(startAt, endAt) {
    const start = new Date(startAt), end = new Date(endAt);
    return day(dateKey(start)).contains(start.getTime(), end.getTime())
      ? "" : `The whole lesson must fit within ${tutorOf(env).shortName}’s working hours.`;
  }
  return { day, problem };
}

/**
 * True when one-off time off covers any part of the lesson on its Porto
 * date(s): a whole day off, or hours that overlap it. Weekly blocks and her
 * published hours are not consulted, so a lesson she placed outside them is
 * not refused here.
 */
export async function inTimeOff(env, startAt, endAt) {
  const start = new Date(startAt), end = new Date(endAt);
  const fromKey = dateKey(start), toKey = dateKey(new Date(end.getTime() - 1));
  const { results } = await env.DB.prepare(
    "SELECT date, start_minute, end_minute FROM availability_exceptions WHERE weekday IS NULL AND kind = 'blocked' AND date BETWEEN ? AND ?"
  ).bind(fromKey, toKey).all();
  const spans = eachDateKey(fromKey, toKey).flatMap(key => instantSpans(key, (results ?? [])
    .filter(exception => exception.date === key)
    .map(exception => ({ start: exception.start_minute ?? 0, end: exception.end_minute ?? 1440 }))));
  return spans.some(span => overlaps(start.getTime(), end.getTime(), span.start, span.end));
}

export const SETTINGS_SQL = "SELECT key, value FROM settings WHERE key <> 'needs_you_dismissed'";
export const LESSON_TYPES_SQL = "SELECT id, slug, name, description, duration_minutes, price_cents FROM lesson_types WHERE active = 1 ORDER BY sort_order";

export function parseSettingsRows(env, results) {
  const settings = Object.fromEntries((results ?? []).map((row) => [row.key, row.value]));
  const onlineOnlyPeriods = normaliseOnlineOnlyPeriods(JSON.parse(settings.online_only_periods ?? "[]"));
  if (!onlineOnlyPeriods) throw new Error("Online-only availability could not be read.");

  return {
    onlineOnlyPeriods,
    onlineOnlyRevision: String(settings.online_only_revision ?? "0"),
    availabilityRevision: String(settings.availability_revision ?? "0"),
    minimumNoticeHours: Number(settings.minimum_notice_hours ?? tutorOf(env).defaults.noticeHours),
    // Matches what seed.sql writes. The two disagreed for a while, which meant
    // a database missing the row behaved differently from every real one.
    bookingHorizonDays: Number(settings.booking_horizon_days ?? tutorOf(env).defaults.bookingHorizonDays),
    slotIntervalMinutes: Number(settings.slot_interval_minutes ?? 30),
    // Free time kept after every lesson before a student's next one can start.
    // Missing means none, which is how every booking behaved before it existed.
    lessonBufferMinutes: Math.max(0, Number(settings.lesson_buffer_minutes ?? 0) || 0),
    sameDayChangeFeeCents: Number(settings.same_day_change_fee_cents ?? tutorOf(env).defaults.lateChangeFeeCents),
    noShowFeeCents: Number(settings.no_show_fee_cents ?? tutorOf(env).defaults.noShowFeeCents ?? tutorOf(env).defaults.lateChangeFeeCents),
    // 'off' preserves the original pay-in-person flow. 'postpay' saves a card
    // at booking and charges it only when the lesson ends. The retired
    // 'prepay' value remains readable only so a half-finished rollout fails
    // visibly rather than silently behaving as pay-in-person.
    paymentMode: ["postpay", "prepay"].includes(settings.payment_mode) ? settings.payment_mode : "off",
    teacherName: settings.teacher_name || tutorOf(env).name,
    teacherEmail: settings.teacher_email || "",
    replyToEmail: settings.reply_to_email || "",
    contactWhatsapp: settings.contact_whatsapp !== undefined ? settings.contact_whatsapp : (tutorOf(env).contact?.whatsapp ?? ""),
    contactEmail: settings.contact_email ?? "",
    portoAddress: settings.porto_address ?? "",
    expressionsForStudents: settings.expressions_for_students !== undefined
      ? settings.expressions_for_students === "1"
      : env.EXPRESSIONS_FOR_STUDENTS === "1",
    // Homework, and her notes on each student: off until she turns them on.
    homeworkOn: settings.homework_on !== undefined
      ? settings.homework_on === "1"
      : Boolean(tutorOf(env).features?.homework),
    teacherNotificationsEnabled: settings.teacher_notifications_enabled !== undefined
      ? settings.teacher_notifications_enabled === "1"
      : env.TEACHER_NOTIFICATIONS_ENABLED !== "0",
    morningBriefingEnabled: settings.morning_briefing_enabled === "1",
    mondayDigestEnabled: settings.monday_digest_enabled === "1"
  };
}

export async function loadSettings(env) {
  // Her dismissed notices are read only where Needs you is (GET /admin/students).
  const { results } = await env.DB.prepare(SETTINGS_SQL).all();
  return parseSettingsRows(env, results);
}

export async function loadLessonType(env, id) {
  return env.DB.prepare("SELECT * FROM lesson_types WHERE id = ? AND active = 1").bind(id).first();
}

export async function listLessonTypes(env) {
  const { results } = await env.DB.prepare(LESSON_TYPES_SQL).all();
  return results ?? [];
}

/**
 * @param ignoreBookingId lets a reschedule offer the slot the booking already
 *        occupies, instead of the student's own lesson blocking their move.
 * @param ignoreSeriesId does the same for every future occurrence while a
 *        whole weekly sequence is being moved.
 * @param ignoreHoldsOf a signed-in student whose own unfinished card setups
 *        do not count as busy for them: their next booking replaces them.
 * @param dates when given, only these date keys are worked out: a weekly run
 *        reads its whole span once and needs one day a week of it.
 */
export async function computeAvailability(
  env,
  { fromKey, toKey, lessonType, now, ignoreBookingId = null, ignoreSeriesId = null, ignoreHoldsOf = null, ignoreHorizon = false, teacher = false, location = "online", dates = null, preloaded = null }
) {
  const settings = preloaded?.settings ?? await loadSettings(env);
  const duration = Number(lessonType.duration_minutes);
  const durationMs = duration * 60000;
  const interval = settings.slotIntervalMinutes;
  // Each lesson, booked or proposed, reaches this far past its end, so two
  // lessons always keep the gap between them whichever one comes first.
  // Only the authenticated teacher picker opts out of student notice and gaps.
  const bufferMs = teacher ? 0 : settings.lessonBufferMinutes * 60000;

  const todayKey = dateKey(now, homeZone());
  /*
   * The horizon stops a stranger reaching in and taking a slot months out. A
   * student holding their own standing weekly time is the case it is meant to
   * allow, not the one it is meant to stop — and with a 30-day horizon a
   * twelve-week booking would silently become a four-week one. So a series is
   * checked against her actual teaching hours without it.
   */
  const horizonKey = addDaysToKey(todayKey, settings.bookingHorizonDays);
  const start = fromKey < todayKey ? todayKey : fromKey;
  const end = !ignoreHorizon && toKey > horizonKey ? horizonKey : toKey;
  if (!parseDateKey(start) || !parseDateKey(end) || start > end) return { slotsByDate: {}, settings };

  const earliestMs = now.getTime() + (teacher ? 0 : settings.minimumNoticeHours) * 3600000;

  const windowStartMs = dayBounds(start).start.getTime();
  const windowEndMs = dayBounds(end).end.getTime();
  const exceptionsEnd = addDaysToKey(end, Math.ceil(duration / 1440));
  const usePreloadedBooked = Boolean(
    preloaded?.booked &&
    preloaded.bookedWindow &&
    preloaded.bookedWindow.startMs <= windowStartMs - bufferMs &&
    preloaded.bookedWindow.endMs >= windowEndMs + durationMs + bufferMs
  );
  const usePreloadedHours = Boolean(
    preloaded?.rules &&
    preloaded?.exceptions &&
    preloaded.exceptionsWindow &&
    preloaded.exceptionsWindow.fromKey <= start &&
    preloaded.exceptionsWindow.toKey >= end
  );

  const [hours, booked] = await Promise.all([
    loadTeachingHours(env, start, end, interval, usePreloadedHours ? preloaded : null),
    usePreloadedBooked
      ? Promise.resolve(preloaded.booked)
      : // A slot is busy when it is confirmed, and also while it is held for a
        // checkout that has not been abandoned yet — otherwise two students could
        // pay for the same time. An expired hold stops counting automatically.
        env.DB.prepare(
          `SELECT id, series_id, student_id, status, starts_at, ends_at FROM bookings
           WHERE ends_at > ? AND starts_at < ?
             AND (status = 'confirmed' OR (status = 'pending_payment' AND hold_expires_at > ?))`
        )
          .bind(
            new Date(windowStartMs - bufferMs).toISOString(),
            // A final start can finish the next day. Include bookings throughout
            // that lesson, rather than stopping the conflict read at midnight.
            new Date(windowEndMs + durationMs + bufferMs).toISOString(),
            now.toISOString()
          )
          .all()
  ]);

  const busy = (booked.results ?? [])
    .filter((row) => (!ignoreBookingId || row.id !== ignoreBookingId) && (!ignoreSeriesId || row.series_id !== ignoreSeriesId)
      && !(ignoreHoldsOf && row.status === "pending_payment" && row.student_id === ignoreHoldsOf))
    .map((row) => ({ start: new Date(row.starts_at).getTime(), end: new Date(row.ends_at).getTime() + bufferMs }));

  const placeBlocks = !teacher && location === "porto" ? onlineOnlySpans(settings.onlineOnlyPeriods, start, exceptionsEnd) : [];

  const slotsByDate = {};
  const zone = homeZone();

  for (const key of eachDateKey(start, end)) {
    if (dates && !dates.has(key)) continue;
    const { startRanges, contains, frame } = hours.day(key);
    const candidates = candidateStartMinutes({ startRanges, duration, interval });
    if (!candidates.length) continue;
    const parsed = frame.uniform ? null : parseDateKey(key);
    const daySlots = [];

    for (const minute of candidates) {
      let slotStartMs;
      if (frame.uniform) {
        slotStartMs = frame.startMs + minute * 60000;
      } else {
        const slotStart = zonedToUtc(parsed.year, parsed.month, parsed.day, minute, zone);
        const wall = zonedParts(slotStart, zone);
        // The missing spring hour must not reappear as a duplicate, shifted
        // start. Only real minutes from the teaching window are offered.
        if (wall.year !== parsed.year || wall.month !== parsed.month || wall.day !== parsed.day || wall.hour * 60 + wall.minute !== minute) continue;
        slotStartMs = slotStart.getTime();
      }
      const slotEndMs = slotStartMs + durationMs;

      if (slotStartMs < earliestMs || !contains(slotStartMs, slotEndMs)) continue;
      if (placeBlocks.some(span => overlaps(slotStartMs, slotEndMs, span.start, span.end))) continue;
      if (busy.some((entry) => overlaps(slotStartMs, slotEndMs + bufferMs, entry.start, entry.end))) continue;

      daySlots.push({ startAt: new Date(slotStartMs).toISOString(), endAt: new Date(slotEndMs).toISOString() });
    }

    if (daySlots.length) slotsByDate[key] = daySlots;
  }

  return { slotsByDate, settings, hours };
}

/**
 * Authoritative re-check at write time. Availability shown to a student is a
 * snapshot; this is what actually decides, and it closes the window where two
 * people pick the same slot seconds apart.
 */
export async function isSlotBookable(
  env,
  { startAt, lessonType, now, ignoreBookingId = null, ignoreSeriesId = null, ignoreHoldsOf = null, ignoreHorizon = false, location = "online" }
) {
  const start = new Date(startAt);
  if (Number.isNaN(start.getTime())) return { ok: false, reason: "That time couldn’t be understood." };

  const key = dateKey(start, homeZone());
  const { slotsByDate, settings: checkedSettings, hours } = await computeAvailability(env, {
    fromKey: key,
    toKey: key,
    lessonType,
    now,
    ignoreBookingId,
    ignoreSeriesId,
    ignoreHoldsOf,
    ignoreHorizon,
    location
  });

  const match = (slotsByDate[key] ?? []).some((slot) => slot.startAt === start.toISOString());
  if (match) return { ok: true, endAt: new Date(start.getTime() + lessonType.duration_minutes * 60000), availabilityRevision: checkedSettings.availabilityRevision };
  const endAt = new Date(start.getTime() + lessonType.duration_minutes * 60000);
  const placeProblem = onlineOnlyProblem(checkedSettings, start, endAt, location);
  if (placeProblem) return { ok: false, reason: placeProblem };

  /*
   * Say which of these it was. One message covered all of them, so a student
   * trying to book tomorrow morning inside the notice window was told the slot
   * had "just been taken" — which is not true, and sends them off to pick
   * another time that will refuse them for the same reason. Worded from the
   * settings that just refused it.
   */
  const settings = checkedSettings;
  const noticeCutoff = new Date(now.getTime() + settings.minimumNoticeHours * 3600000);
  if (start < noticeCutoff) {
    const hours = settings.minimumNoticeHours;
    return {
      ok: false,
      reason: `That’s too soon. ${tutorOf(env).shortName} needs at least ${hours} hour${hours === 1 ? "" : "s"}’ notice. Please choose a later time.`
    };
  }

  const horizonKey = addDaysToKey(dateKey(now, homeZone()), settings.bookingHorizonDays);
  if (!ignoreHorizon && key > horizonKey) {
    return { ok: false, reason: "That’s further ahead than booking is open. Please choose an earlier date." };
  }

  const hoursProblem = hours?.problem(start, endAt);
  if (hoursProblem) return { ok: false, reason: hoursProblem };
  return { ok: false, reason: "That time has just been taken or is no longer available. Please choose another." };
}
