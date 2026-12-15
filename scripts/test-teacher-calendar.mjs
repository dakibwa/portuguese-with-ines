import test from "node:test";
import assert from "node:assert/strict";
import { candidateStartMinutes } from "../workers/booking/availability.mjs";
import { wallTimeToUtc } from "../src/lib/wall-time.ts";
import { csvCell } from "../src/lib/csv.ts";
import { loadStripeJs, resetStripeJsLoader } from "../src/lib/stripe-js.ts";
import { tryOutExpressions } from "../src/lib/expression-try-out.ts";
import { timetableBounds } from "../src/lib/timetable-bounds.ts";
import { hasStudentSide, opensSchedule } from "../src/lib/account-workspace.ts";
import {
  addSpan,
  bookingSegments,
  bookingsAffectedByHours,
  canPaintHours,
  chooseHours,
  dateBlocks,
  dateExtras,
  dateKey,
  daysOff,
  hoursFromRules,
  hoursProblem,
  labelOnlineOnly,
  lessonStarts,
  mondayOf,
  needsYou,
  offersExtraHours,
  onlineOnlyHours,
  onlineOnlyLabel,
  studentProgress,
  studentWorkspace,
  paintHours,
  removeSpan,
  shownAsAdded,
  setOnlineOnlyHours,
  shiftDate,
  timeAhead,
  timeOffClashes,
  weeklyBlocks,
  withDayChanges,
} from "../src/lib/teacher-calendar.ts";

test("timetable trims empty edges without hiding early, late or overnight lessons", () => {
  const normal = { windows: [{ start: 540, end: 1110 }], lessons: [], blocks: [], step: 30, editing: false };
  assert.deepEqual(timetableBounds(normal), { start: 540, end: 1140 });
  assert.deepEqual(timetableBounds({ ...normal, lessons: [{ start: 345, end: 405 }, { start: 1350, end: 1430 }] }), { start: 300, end: 1440 });
  assert.deepEqual(timetableBounds({ ...normal, lessons: [{ start: 0, end: 45 }, { start: 1395, end: 1440 }] }), { start: 0, end: 1440 });
  assert.deepEqual(timetableBounds({ ...normal, blocks: [{ start: 450, end: 510 }, { start: 0, end: 1440 }] }), { start: 420, end: 1140 }, "timed breaks widen the range; a whole day off does not");
  assert.deepEqual(timetableBounds({ ...normal, windows: [] }), { start: 540, end: 1200 });
  assert.deepEqual(timetableBounds({ ...normal, editing: true }), { start: 480, end: 1200 }, "the weekly editor retains empty early cells to paint");
});

test("weekly-hour warnings use Porto time and only changed starts inside booked lessons", () => {
  const before = hoursFromRules([{ weekday: 1, start_minute: 600, last_start_minute: 690 }]);
  const after = { ...before, 1: [{ start: 600, end: 660 }] };
  const bookings = [
    { id: "summer", status: "confirmed", starts_at: "2026-09-07T10:00:00Z", ends_at: "2026-09-07T11:00:00Z" },
    { id: "winter", status: "confirmed", starts_at: "2026-11-02T11:00:00Z", ends_at: "2026-11-02T12:00:00Z" },
    { id: "untouched", status: "confirmed", starts_at: "2026-09-07T09:00:00Z", ends_at: "2026-09-07T10:00:00Z" },
    { id: "cancelled", status: "cancelled", starts_at: "2026-09-07T10:00:00Z", ends_at: "2026-09-07T11:00:00Z" },
    { id: "past", status: "confirmed", starts_at: "2026-08-31T10:00:00Z", ends_at: "2026-08-31T11:00:00Z" },
  ];
  const now = new Date("2026-09-07T08:00:00Z");
  assert.deepEqual(bookingsAffectedByHours(bookings, before, after, now).map(row => row.id), ["summer", "winter"]);
  assert.deepEqual(bookingsAffectedByHours(bookings, before, before, now), []);
  assert.deepEqual(bookingsAffectedByHours(bookings, after, before, now).map(row => row.id), [], "Extending working hours leaves existing lessons inside them");
  const overnight = [{ id: "overnight", status: "confirmed", starts_at: "2026-09-06T22:30:00Z", ends_at: "2026-09-07T00:30:00Z" }];
  const empty = hoursFromRules([]);
  assert.equal(bookingsAffectedByHours(overnight, { ...empty, 1: [{ start: 0, end: 30 }] }, empty, new Date("2026-09-01")).length, 1, "The Monday half of a Sunday-night lesson is included");
});

test("Porto wall times round-trip across DST and reject the missing spring hour", () => {
  const convert = (date, time) => wallTimeToUtc(date, time, "Europe/Lisbon");
  for (const minute of ["01:00", "01:15", "01:30", "01:45"]) {
    assert.throws(() => convert("2027-03-28", minute), /does not exist.*clocks change/);
  }
  assert.equal(convert("2027-03-28", "00:45"), "2027-03-28T00:45:00.000Z");
  assert.equal(convert("2027-03-28", "02:00"), "2027-03-28T01:00:00.000Z");
  assert.equal(convert("2027-01-15", "10:15"), "2027-01-15T10:15:00.000Z");
  assert.equal(convert("2027-07-15", "10:15"), "2027-07-15T09:15:00.000Z");
  for (const time of ["00:00", "00:45", "01:00", "01:15", "01:45", "02:00", "23:45"]) {
    const instant = new Date(convert("2027-10-31", time));
    const actual = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Lisbon", hour: "2-digit", minute: "2-digit" }).format(instant);
    assert.equal(actual, time, "fall's repeated hour must keep the entered time");
  }
  for (const [date, time] of [["2027-02-30", "10:00"], ["2027-03-28", "24:00"], ["2027-13-01", "10:00"], ["invalid", "10:00"]]) {
    assert.throws(() => convert(date, time), /valid date and time/);
  }
});

test("moving an autumn lesson preserves its occurrence of the repeated hour", () => {
  const convert = (time, original) => wallTimeToUtc("2026-10-25", time, "Europe/Lisbon", original);
  assert.equal(convert("01:30", "2026-10-25T00:30:00.000Z"), "2026-10-25T00:30:00.000Z");
  assert.equal(convert("01:30", "2026-10-25T01:30:00.000Z"), "2026-10-25T01:30:00.000Z");
  assert.equal(convert("01:45", "2026-10-25T00:30:00.000Z"), "2026-10-25T00:45:00.000Z");
  assert.equal(convert("01:45", "2026-10-25T01:30:00.000Z"), "2026-10-25T01:45:00.000Z");
  assert.equal(convert("02:00", "2026-10-25T00:30:00.000Z"), "2026-10-25T02:00:00.000Z");
  assert.throws(() => wallTimeToUtc("2027-03-28", "01:30", "Europe/Lisbon", "2027-03-21T01:30Z"), /clocks change/);
});

test("paint and erase preserve the actual bookable starts at the finish she paints", () => {
  const original = [
    { start: 600, end: 690 },
    { start: 810, end: 1140 },
  ];
  const split = paintHours(original, 630, 660, false);
  assert.deepEqual(split, [
    { start: 600, end: 630 },
    { start: 810, end: 1140 },
  ]);
  const added = paintHours(split, 780, 720, true);
  assert.deepEqual(added, [{ start: 600, end: 630 }, { start: 720, end: 1140 }]);
  assert.deepEqual(original, [
    { start: 600, end: 690 },
    { start: 810, end: 1140 },
  ]);
});

test("precise windows preserve each first-start-anchored grid, matching the Worker", () => {
  const precise = [
    { start: 615, end: 700 },
    { start: 680, end: 760 },
  ];
  assert.equal(canPaintHours(precise, 30), false);
  assert.strictEqual(paintHours(precise, 600, 690, false), precise);
  assert.deepEqual(
    lessonStarts(precise),
    candidateStartMinutes({ startRanges: precise, duration: 60, interval: 30 }),
  );
  assert.deepEqual(lessonStarts(precise), [615, 645, 675, 680, 710, 740]);
  const week = hoursFromRules([
    { id: 1, weekday: 1, start_minute: 615, last_start_minute: 700, active: 1 },
    { id: 2, weekday: 2, start_minute: 600, last_start_minute: 690, active: 0 },
  ]);
  assert.deepEqual(week[1], [{ start: 615, end: 700 }]);
  assert.deepEqual(week[2], []);
  assert.equal(hoursProblem(week), null);
  assert.match(
    hoursProblem({ ...week, 1: [{ start: Number.NaN, end: 700 }] }),
    /Monday/,
  );
  assert.match(
    hoursProblem({ ...week, 2: [{ start: 900, end: 800 }] }),
    /Tuesday/,
  );
});

test("receipt CSV treats student-entered formulas as text and preserves quoted data", () => {
  for (const [value, expected] of [
    ['=HYPERLINK("https://example.invalid")', '"\'=HYPERLINK(""https://example.invalid"")"'],
    ["+SUM(1,2)", '"\'+SUM(1,2)"'],
    ["-1+2", "'-1+2"],
    ["@SUM(1)", "'@SUM(1)"],
    ["\t=1+1", "'\t=1+1"],
    [" \r=1+1", '"\' \r=1+1"'],
  ]) {
    assert.equal(csvCell(value), expected);
  }
  assert.equal(csvCell('Inês, "teacher"'), '"Inês, ""teacher"""');
  assert.equal(csvCell("first\rsecond"), '"first\rsecond"');
  assert.equal(csvCell(20.5), "20.5");
  assert.equal(csvCell("123456789"), "123456789");
});

test("whole-day editing does not turn partial blocks, extras or recurring exceptions into days off", () => {
  const base = { date: "2026-09-21", note: "", weekday: null };
  const exceptions = [
    { ...base, id: 1, kind: "blocked", start_minute: null, end_minute: null },
    {
      ...base,
      id: 2,
      date: "2026-09-22",
      kind: "blocked",
      start_minute: 600,
      end_minute: 660,
    },
    {
      ...base,
      id: 3,
      date: "2026-09-23",
      kind: "extra",
      start_minute: 600,
      end_minute: 660,
    },
    {
      ...base,
      id: 4,
      date: "2026-09-24",
      kind: "blocked",
      weekday: 4,
      start_minute: null,
      end_minute: null,
    },
    {
      ...base,
      id: 5,
      date: "2026-09-25",
      kind: "blocked",
      start_minute: 0,
      end_minute: 1440,
    },
  ];
  assert.deepEqual(
    [...daysOff(exceptions).keys()],
    ["2026-09-21", "2026-09-25"],
  );
  assert.deepEqual(dateBlocks(exceptions, "2026-09-22"), [
    { start: 600, end: 660 },
  ]);
  assert.deepEqual(
    dateBlocks(exceptions, "2026-09-21"),
    [],
    "a day off is not an hour block",
  );
  assert.deepEqual(weeklyBlocks(exceptions, 4), [
    { start: 0, end: 1440, note: "" },
  ]);
});

test("taking time off and giving it back merges and splits spans without rounding precise times", () => {
  let spans = addSpan([], { start: 840, end: 870 });
  spans = addSpan(spans, { start: 870, end: 900 });
  assert.deepEqual(
    spans,
    [{ start: 840, end: 900 }],
    "two half hours become one hour",
  );
  spans = addSpan(spans, { start: 615, end: 640 });
  assert.deepEqual(removeSpan(spans, { start: 870, end: 900 }), [
    { start: 615, end: 640 },
    { start: 840, end: 870 },
  ]);
  assert.deepEqual(
    removeSpan(spans, { start: 600, end: 630 }),
    [
      { start: 630, end: 640 },
      { start: 840, end: 900 },
    ],
    "cutting across a precise block keeps the part outside the cut",
  );
  assert.deepEqual(removeSpan(spans, { start: 0, end: 1440 }), []);
});

test("a saving change shows exactly what the Worker will store for that date", () => {
  const exceptions = [
    {
      id: 1,
      date: "2026-10-01",
      weekday: null,
      kind: "blocked",
      note: "Holiday",
      start_minute: null,
      end_minute: null,
    },
    {
      id: 2,
      date: "2026-10-01",
      weekday: null,
      kind: "blocked",
      note: "",
      start_minute: 600,
      end_minute: 660,
    },
    {
      id: 3,
      date: "2026-10-01",
      weekday: null,
      kind: "extra",
      note: "",
      start_minute: 1200,
      end_minute: 1200,
    },
    {
      id: 4,
      date: null,
      weekday: 4,
      kind: "blocked",
      note: "Lunch",
      start_minute: 750,
      end_minute: 810,
    },
  ];
  const reopened = withDayChanges(
    exceptions,
    new Map([["2026-10-01", { dayOff: false }]]),
  );
  assert.deepEqual(
    reopened.map((row) => row.id),
    [2, 3, 4],
    "reopening a day keeps its blocked hours",
  );
  const moved = withDayChanges(
    exceptions,
    new Map([["2026-10-01", { blocks: [{ start: 840, end: 900 }] }]]),
  );
  assert.equal(
    daysOff(moved).get("2026-10-01"),
    "Holiday",
    "the day off and its note stay",
  );
  assert.deepEqual(dateBlocks(moved, "2026-10-01"), [{ start: 840, end: 900 }]);
  assert.ok(
    moved.some((row) => row.id === 3) && moved.some((row) => row.id === 4),
    "extra hours and lunch are untouched",
  );
  const again = withDayChanges(
    exceptions,
    new Map([["2026-10-01", { dayOff: true }]]),
  );
  assert.equal(again, exceptions, "an existing day off is not duplicated");
  assert.ok(
    daysOff(
      withDayChanges([], new Map([["2026-10-02", { dayOff: true }]])),
    ).has("2026-10-02"),
  );
});

test("week navigation is independent of local timezone, DST and year boundaries", () => {
  assert.equal(dateKey(new Date("2026-09-07T23:30:00Z")), "2026-09-08");
  assert.equal(dateKey(new Date("2026-12-07T23:30:00Z")), "2026-12-07");
  assert.equal(mondayOf("2027-01-01"), "2026-12-28");
  assert.equal(shiftDate("2026-12-28", 7), "2027-01-04");
  assert.equal(
    shiftDate("2026-10-19", 7),
    "2026-10-26",
    "the autumn clock change does not skip a day",
  );
});

test("lessons crossing midnight or the autumn clock change stay visible in Porto dates", () => {
  const overnight = {
    id: "overnight",
    starts_at: "2026-09-06T22:30:00Z",
    ends_at: "2026-09-06T23:30:00Z",
  };
  const segments = bookingSegments([overnight], "2026-09-07");
  assert.equal(segments.length, 1);
  assert.deepEqual(
    { date: segments[0].date, start: segments[0].start, end: segments[0].end },
    { date: "2026-09-07", start: 0, end: 30 },
  );
  const repeatedHour = {
    id: "dst",
    starts_at: "2026-10-25T00:30:00Z",
    ends_at: "2026-10-25T01:30:00Z",
  };
  const [segment] = bookingSegments([repeatedHour], "2026-10-19");
  assert.equal(segment.date, "2026-10-25");
  assert.ok(segment.end > segment.start);
});

test("her try-out paints every expression, drafts included, before any comes again, and never one twice in a row", async () => {
  const rows = ["a", "b", "c"].map((id, index) => ({ id, expression: `Expressão ${id}`, published: index === 1 ? 1 : 0 }));
  let seed = 7;
  const source = tryOutExpressions("ines", rows, () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646);
  const atRest = await source.load();
  assert.deepEqual([atRest.expression, atRest.canPick, atRest.shuffleLabels.length], [null, true, 3]);
  const painted = [];
  for (let press = 0; press < 30; press++) painted.push((await source.pick(`press-${press}`)).expression.id);
  for (let round = 0; round < 30; round += 3) assert.deepEqual(painted.slice(round, round + 3).sort(), ["a", "b", "c"]);
  assert.ok(painted.every((id, index) => id !== painted[index - 1]), painted.join(""));
  assert.equal((await source.pick("press-29")).expression.id, painted[29], "the same press paints the same one");
});

test("Needs you lists only what waits on her, once each, and empties on its own", () => {
  const now = new Date("2026-09-07T10:00:00Z");
  const ago = (hours) => new Date(now.getTime() - hours * 3_600_000).toISOString();
  const row = (id, starts, extra = {}) => ({
    id, status: "confirmed", student_name: "Sam Known", student_email: "sam@example.invalid",
    starts_at: `${starts}T10:00:00Z`, ends_at: `${starts}T11:00:00Z`, reschedule_count: 0, ...extra,
  });
  const meet = { configured: true, connected: true, email: null, needsReconnect: true, pending: 0 };
  const student = (id, extra) => ({ id, name: id, email: `${id}@example.invalid`, awaitingWelcome: true, ...extra });
  const lessons = [
    row("changed-recent", "2026-09-10", { student_changed_at: "2026-09-06T12:00:00Z", previous_starts_at: "2026-09-09T10:00:00Z" }),
    row("changed-old", "2026-09-10", { student_changed_at: "2026-09-04T09:00:00Z" }),
    row("moved-by-her", "2026-09-10", { reschedule_count: 1 }),
    row("changed-started", "2026-09-07", { starts_at: "2026-09-07T09:30:00Z", ends_at: "2026-09-07T10:30:00Z", student_changed_at: ago(1) }),
    row("w1", "2026-09-11", { series_id: "s1", student_changed_at: ago(5) }),
    row("w2", "2026-09-18", { series_id: "s1", student_changed_at: ago(5) }),
    row("first-soon", "2026-09-08", { first_lesson: 1 }),
    row("first-far", "2026-09-20", { first_lesson: 1 }),
    row("first-added", "2026-09-08", { first_lesson: 1, added_by_teacher: 1 }),
    // A first lesson the student changes shows once, as changed.
    row("first-changed", "2026-09-15", { first_lesson: 1, student_changed_at: ago(2) }),
    // A lesson she added is never read as the student's first, moved or not.
    row("added-changed", "2026-09-15", { first_lesson: 1, added_by_teacher: 1, student_changed_at: ago(2) }),
    // Booked again after they cancelled it: the cancellation no longer waits on her.
    row("booked-again", "2026-09-14", { student_id: "sam" }),
    // Set up with no email yet, so nothing is listed or sent about them.
    row("no-email", "2026-09-09", { first_lesson: 1, student_email: "no-email:abc" }),
  ];
  const cancellations = [
    row("c1", "2026-09-12", { status: "cancelled", cancelled_by: "student", cancelled_at: ago(2) }),
    row("c-teacher", "2026-09-12", { status: "cancelled", cancelled_by: "teacher", cancelled_at: ago(2) }),
    // A refunded run stamps each lesson separately: still one card.
    row("r1", "2026-09-16", { status: "cancelled", cancelled_by: "student", series_id: "s2", cancelled_at: ago(10) }),
    row("r2", "2026-09-23", { status: "cancelled", cancelled_by: "student", series_id: "s2", cancelled_at: ago(9) }),
    row("c-old", "2026-09-13", { status: "cancelled", cancelled_by: "student", cancelled_at: ago(73) }),
    row("c-again", "2026-09-14", { status: "cancelled", cancelled_by: "student", cancelled_at: ago(3), student_id: "sam" }),
  ];
  const students = [
    student("Ana", { nextLessonAt: "2026-09-09T10:00:00Z" }),
    student("Kai", { nextLessonAt: "2026-09-20T10:00:00Z" }),
    student("Bea", { email: "", nextLessonAt: "2026-09-08T10:00:00Z" }),
    student("Cal", { email: "no-email:xyz", nextLessonAt: "2026-09-08T10:00:00Z" }),
    student("Dot", { awaitingWelcome: false, nextLessonAt: "2026-09-08T10:00:00Z" }),
  ];
  const items = needsYou({ now, meet, payments: [{ id: "p1", reference: "REVIEW-1", payment_status: "processing" }], students, lessons, cancellations });
  assert.deepEqual(new Set(items.map(item => item.key)), new Set([
    // A welcome or first lesson is the student card's own step, never a notice.
    "meet", "payment:p1", "first:first-soon", "changed:changed-recent", "changed:w1", "cancelled:c1", "changed:first-changed", "changed:added-changed", "cancelled:r1",
  ]));
  const changes = items.filter(item => item.kind === "changed");
  assert.equal(changes[0].key, "changed:first-changed", "newest student changes lead older ones");
  const by = (key) => items.find((item) => item.key === key);
  assert.equal(by("meet").reconnect, true);
  assert.equal(by("payment:p1").part, "lesson");
  assert.equal(by("changed:w1").count, 2);
  assert.equal(by("cancelled:r1").count, 2);
  assert.equal(by("changed:first-changed").first, true);
  assert.equal(by("changed:added-changed").first, false);

  // Resolved, started or out of time: nothing waits, and nothing is stored to dismiss.
  assert.deepEqual(needsYou({ now, meet: { ...meet, configured: false }, payments: [], students: [], lessons: [], cancellations: [] }), []);
  assert.deepEqual(needsYou({ now, meet: { ...meet, needsReconnect: false }, payments: [], students: [], lessons: [], cancellations: [] }), []);
  // Each clears on its own: after three days, or once the lesson has begun.
  const alone = (at, rows) => needsYou({ now: new Date(at), meet: null, payments: [], students: [], lessons: rows, cancellations: [] }).map((item) => item.key);
  assert.deepEqual(alone("2026-09-09T11:00:00Z", [lessons[0]]), ["changed:changed-recent"]);
  assert.deepEqual(alone("2026-09-09T13:00:00Z", [lessons[0]]), []);
  const today = row("today", "2026-09-07", { starts_at: "2026-09-07T12:00:00Z", ends_at: "2026-09-07T13:00:00Z", student_changed_at: "2026-09-07T09:00:00Z" });
  assert.deepEqual(alone("2026-09-07T10:00:00Z", [today]), ["changed:today"]);
  assert.deepEqual(alone("2026-09-07T12:30:00Z", [today]), []);
});


test("a declined card is a Needs you card on the student's row, not an email to Inês; a card just saved is none", () => {
  const now = new Date("2026-09-08T10:00:00Z");
  const base = { email: "x@example.invalid", signedIn: true, hasLessons: true, awaitingWelcome: false };
  const students = [
    { ...base, id: "ana", name: "Ana", hasCard: true,
      cardDeclined: [{ bookingId: "b1", reference: "PT-ONE", startsAt: "2026-09-05T15:00:00Z", amountCents: 1500, part: "lesson" },
        { bookingId: "b1", reference: "PT-ONE", startsAt: "2026-09-05T15:00:00Z", amountCents: 500, part: "fee" }] },
    // A card just saved asks nothing of her (12 November 2026, Dan): their row's Card saved says it.
    { ...base, id: "kai", name: "Kai", hasCard: true, cardForAllLessons: true },
    // A student who has paid has nothing to chase.
    { ...base, id: "dot", name: "Dot", hasCard: false, cardDeclined: [] },
  ];
  const items = needsYou({ now, meet: null, payments: [], students, lessons: [], cancellations: [] });
  assert.deepEqual(items.map((item) => item.key), ["declined:b1:lesson", "declined:b1:fee"], "money first, as payments are");
  const workspace = studentWorkspace(students, items, true, []);
  assert.equal(workspace.general.length, 0);
  assert.deepEqual(workspace.sections.needs.map((row) => [row.student.id, row.items.length]), [["ana", 2]]);

  // A declined card is work still to do, so it is never dismissed.
  assert.deepEqual(items.map((item) => item.dismiss), [undefined, undefined]);
  const dismissed = needsYou({ now, meet: null, payments: [], students, lessons: [], cancellations: [], dismissed: new Set(["declined:b1:lesson"]) });
  assert.deepEqual(dismissed.map((item) => item.key), ["declined:b1:lesson", "declined:b1:fee"]);
});

test("a dismissed change stays gone until the student changes that lesson again", () => {
  const now = new Date("2026-09-08T10:00:00Z");
  const changed = (at) => ({ id: "l1", student_name: "Roman", student_email: "roman@example.invalid", status: "confirmed",
    starts_at: "2026-09-10T18:00:00Z", ends_at: "2026-09-10T19:30:00Z", student_changed_at: at });
  const keys = (at, dismissed) => needsYou({ now, meet: null, payments: [], students: [], lessons: [changed(at)], cancellations: [], dismissed }).map((item) => item.dismiss);
  const [once] = keys("2026-09-07T20:00:00Z");
  assert.deepEqual(keys("2026-09-07T20:00:00Z", new Set([once])), []);
  assert.deepEqual(keys("2026-09-08T09:00:00Z", new Set([once])), [`changed:l1:${Date.parse("2026-09-08T09:00:00Z")}`], "a second change is new");

  // A weekly run's notice is the run's: named for its next lesson, it came
  // back as each week's time passed.
  const week = (id, day, extra) => ({ id, series_id: "run", student_name: "Roman", student_email: "roman@example.invalid",
    starts_at: `2026-09-${day}T18:00:00Z`, ends_at: `2026-09-${day}T19:00:00Z`, ...extra });
  const moved = { status: "confirmed", student_changed_at: "2026-09-07T20:00:00Z" };
  const gone = { status: "cancelled", cancelled_by: "student", cancelled_at: "2026-09-07T20:00:00Z" };
  for (const [kind, lessons, cancellations] of [
    ["changed", [week("m1", "09", moved), week("m2", "16", moved)], []],
    ["cancelled", [], [week("c1", "09", gone), week("c2", "16", gone)]]
  ]) {
    const notices = (at, dismissed) => needsYou({ now: new Date(at), meet: null, payments: [], students: [], lessons, cancellations, dismissed }).map((item) => item.dismiss);
    const [dismissedOnce] = notices("2026-09-08T10:00:00Z");
    assert.deepEqual(notices("2026-09-09T19:00:00Z", new Set([dismissedOnce])), [], `${kind}: still dismissed once the first week has passed`);
  }
});

test("each student has three checks and one next step, grouped by whose move it is", () => {
  const student = (id, extra) => ({ id, name: id, email: `${id}@example.invalid`, signedIn: false, hasCard: false, cardForAllLessons: false, hasLessons: true, ...extra });
  const sent = "2026-10-10T10:00:00Z";
  const step = (extra, cards = true) => {
    const { signedIn, card, openLessons, openCents, invitedAt, stage, next } = studentProgress(student("x", extra), cards);
    return [signedIn, card, openLessons, openCents, invitedAt, stage, next];
  };
  // Not in yet: theirs to open once she has sent their link. Owing comes
  // after signing in, since the one link signs them in to pay.
  assert.deepEqual(step({ unpaidPast: 2, unpaidPastCents: 5000 }), [false, false, 2, 5000, null, "todo", "invite"]);
  assert.deepEqual(step({ invitedAt: sent }), [false, false, 0, 0, sent, "waiting", "invite"]);
  assert.deepEqual(step({ signedIn: true, unpaidPast: 1, unpaidPastCents: 2500 }), [true, false, 1, 2500, null, "todo", "pay"]);
  assert.deepEqual(step({ signedIn: true }), [true, false, 0, 0, null, "todo", "card"]);
  // Already paying by card, as Roman does, needs nothing; a card her lessons
  // to come are not on still asks for them.
  assert.deepEqual(step({ signedIn: true, hasCard: true, unpaidUpcoming: 0 }), [true, true, 0, 0, null, "set", null]);
  assert.deepEqual(step({ signedIn: true, hasCard: true, unpaidUpcoming: 12 }), [true, false, 0, 0, null, "todo", "card"]);
  // Having agreed to the card for her lessons is not all set while one of
  // them is still off it (11 November 2026, Dan: all set is "fully set up on
  // the website just paying for their own lessons").
  assert.deepEqual(step({ signedIn: true, hasCard: true, cardForAllLessons: true, unpaidUpcoming: 2 }), [true, false, 0, 0, null, "todo", "card"]);
  // A link left unused never holds back someone already all set.
  assert.deepEqual(step({ signedIn: true, cardForAllLessons: true, invitedAt: sent }), [true, true, 0, 0, sent, "set", null]);
  // With cards switched off, or free at every length, there is no card or debt to chase.
  assert.deepEqual(step({ signedIn: true, unpaidPast: 2, unpaidPastCents: 5000 }, false), [true, null, 0, 0, null, "set", null]);
  assert.deepEqual(step({ signedIn: true, prices: { 60: 0, 90: 0 } }), [true, null, 0, 0, null, "set", null]);
  assert.deepEqual(step({ signedIn: true, prices: { 60: 0, 90: 0 }, unpaidUpcoming: 1 }), [true, false, 0, 0, null, "todo", "card"]);

  const ready = (id, extra = {}) => student(id, { signedIn: true, hasCard: true, cardForAllLessons: true, ...extra });
  const workspaceStudents = [
    ready("regular", { name: "Alex" }),
    student("waiting", { invitedAt: sent }),
    ready("first"),
    student("todo-later", { nextLessonAt: "2026-10-20T10:00:00Z", awaitingWelcome: true }),
    student("todo-soon", { nextLessonAt: "2026-10-15T10:00:00Z" }),
    student("no-email", { email: "", awaitingWelcome: true, hasLessons: false, nextLessonAt: "2026-10-16T10:00:00Z" }),
    ready("owes", { unpaidPast: 1, unpaidPastCents: 2500 }),
    ready("changed-old"),
    ready("changed-new"),
    ready("payment", { name: "Same Name" }),
    ready("same-name", { name: "Same Name" }),
  ];
  const booking = (id, studentId, email, extra = {}) => ({ id, student_id: studentId, student_email: email, starts_at: "2026-10-16T10:00:00Z", ...extra });
  const paymentBooking = booking("pay-one", "payment", "same-name@example.invalid");
  const paymentBookingTwo = booking("pay-two", "payment", "");
  const operational = [
    { kind: "payment", key: "payment:pay-one", review: { id: "pay-one", student_name: "Same Name" }, part: "lesson" },
    { kind: "payment", key: "payment:pay-two", review: { id: "pay-two" }, part: "fee" },
    { kind: "changed", key: "changed:old", booking: booking("old", "changed-old", "", { student_changed_at: "2026-10-13T10:00:00Z" }), count: 1 },
    { kind: "first", key: "first:first", booking: booking("first", "first", "") },
    { kind: "meet", key: "meet", reconnect: true },
    { kind: "cancelled", key: "cancelled:new", booking: booking("new", null, " CHANGED-NEW@EXAMPLE.INVALID ", { cancelled_at: "2026-10-14T10:00:00Z" }), count: 1 },
    { kind: "payment", key: "payment:unmatched", review: { id: "unmatched", student_name: "Same Name" }, part: "refund" },
  ];
  const setupTasks = needsYou({ now: new Date("2026-10-14T10:00:00Z"), meet: null, payments: [], students: workspaceStudents, lessons: [], cancellations: [] });
  const workspace = studentWorkspace(workspaceStudents, [...setupTasks, ...operational], true, [paymentBooking, paymentBookingTwo]);
  const ids = rows => rows.map(row => row.student.id);
  // Each student once: what needs her, her move, theirs, then everyone all set.
  assert.deepEqual(Object.fromEntries(Object.entries(workspace.sections).map(([key, rows]) => [key, ids(rows)])), {
    needs: ["payment", "changed-new", "changed-old", "first"],
    todo: ["todo-soon", "no-email", "todo-later", "owes"],
    waiting: ["waiting"],
    set: ["regular", "same-name"],
  });
  assert.deepEqual(workspace.allSet, { done: 6, total: 11 }, "all set counts every active student whose checks are done");
  assert.deepEqual(workspace.sections.needs[0].items.map(item => item.key), ["payment:pay-one", "payment:pay-two"], "student identity wins over a mismatched email");
  assert.ok(Object.values(workspace.sections).flat().every(row => row.items.every(item => !["lessons", "welcome"].includes(item.kind))), "a card's own next step is never a task card too");
  assert.deepEqual(workspace.general.map(item => item.key), ["meet", "payment:unmatched"], "an unresolved payment never guesses by name");
  const unknownOwner = studentWorkspace(workspaceStudents, [{ kind: "payment", key: "payment:unknown-owner", review: { id: "unknown-owner" }, part: "lesson" }], true,
    [booking("unknown-owner", "another-account", "payment@example.invalid")]);
  assert.deepEqual(unknownOwner.general.map(item => item.key), ["payment:unknown-owner"], "a booking with an explicit unknown owner never falls back to someone else's email");
  assert.equal(workspace.attentionCount, 6, "each student who needs her once, plus general warnings; her own next steps are on their cards");
  // Dormant students rest apart by name, unless something of theirs needs her.
  const changedDormant = { kind: "changed", key: "changed:dormant", booking: booking("dormant", "dormant-changed", "", { student_changed_at: "2026-10-14T09:00:00Z" }), count: 1 };
  const resting = studentWorkspace([...workspaceStudents, student("zed", { name: "Zed", email: "", dormant: true }), ready("dormant-changed", { dormant: true })],
    [...setupTasks, ...operational, changedDormant], true, [paymentBooking, paymentBookingTwo]);
  assert.deepEqual(ids(resting.dormant), ["zed"]);
  assert.ok(ids(resting.sections.needs).includes("dormant-changed"), "a dormant student with something new stays where she will see it");
  assert.equal(resting.attentionCount, workspace.attentionCount + 1, "only the change counts, never a dormant student's checks");
  assert.deepEqual(resting.allSet, workspace.allSet, "dormant students are not counted as all set or not");
});

test("a teacher who is also a student opens Your lessons only when asked; every other teacher opens the schedule", () => {
  const teacher = { role: "teacher", alsoStudent: false };
  const dual = { role: "teacher", alsoStudent: true };
  assert.equal(opensSchedule(teacher, true), true);
  assert.equal(opensSchedule(dual, true), false, "/book/?view=lessons stays on their lessons");
  assert.equal(opensSchedule(dual, false), true, "booking and a plain /book/ still go to the schedule");
  assert.equal(opensSchedule({ role: "student" }, false), false);
  assert.equal(opensSchedule(null, false), false);
  assert.deepEqual([teacher, dual, { role: "student" }].map(hasStudentSide), [false, true, true]);
});

test("online only: her labelled days become the Worker's periods and back", () => {
  let next = 0;
  const id = () => `new-${++next}`;
  const today = "2026-09-07";
  const allDay = { start: 0, end: 1440 };
  const midday = { start: 720, end: 960 };
  // Neighbouring days with the same hours are one period; a gap or other hours are another.
  const labelled = labelOnlineOnly([], ["2026-09-16", "2026-09-14", "2026-09-15", "2026-09-18"], allDay, today, id);
  assert.deepEqual(labelled, [
    { id: "new-1", fromDate: "2026-09-14", toDate: "2026-09-16", startMinute: 0, endMinute: 1440 },
    { id: "new-2", fromDate: "2026-09-18", toDate: "2026-09-18", startMinute: 0, endMinute: 1440 },
  ]);
  assert.deepEqual(labelOnlineOnly(labelled, ["2026-09-17"], allDay, today, id),
    [{ id: "new-1", fromDate: "2026-09-14", toDate: "2026-09-18", startMinute: 0, endMinute: 1440 }], "filling the gap joins them, keeping the first id");
  assert.deepEqual(onlineOnlyHours(labelled, "2026-09-15"), [allDay]);
  assert.deepEqual(onlineOnlyHours(labelled, "2026-09-17"), []);
  assert.equal(onlineOnlyLabel([allDay]), "All day");
  assert.equal(onlineOnlyLabel([midday]), "12:00–16:00");
  assert.equal(onlineOnlyLabel([]), "");

  // Taking the label off days in the middle splits the range; both parts keep their hours.
  const week = [{ id: "week", fromDate: "2026-09-14", toDate: "2026-09-20", startMinute: 720, endMinute: 960 }];
  next = 0;
  assert.deepEqual(labelOnlineOnly(week, ["2026-09-16", "2026-09-17"], null, today, id), [
    { id: "week", fromDate: "2026-09-14", toDate: "2026-09-15", startMinute: 720, endMinute: 960 },
    { id: "new-1", fromDate: "2026-09-18", toDate: "2026-09-20", startMinute: 720, endMinute: 960 },
  ]);
  // New hours for those days sit between the two parts; an edge day just shortens it.
  next = 0;
  assert.deepEqual(labelOnlineOnly(week, ["2026-09-16"], allDay, today, id).map(({ fromDate, toDate, startMinute }) => [fromDate, toDate, startMinute]),
    [["2026-09-14", "2026-09-15", 720], ["2026-09-16", "2026-09-16", 0], ["2026-09-17", "2026-09-20", 720]]);
  assert.deepEqual(labelOnlineOnly(week, ["2026-09-14"], null, today, id), [{ ...week[0], fromDate: "2026-09-15" }]);
  assert.deepEqual(labelOnlineOnly(week, ["2026-09-14", "2026-09-15", "2026-09-16", "2026-09-17", "2026-09-18", "2026-09-19", "2026-09-20"], null, today, id), [], "removing every day clears the list");
  // A date covered by two windows reads as both, merged; labelling it replaces them with one.
  const two = [...week, { id: "morning", fromDate: "2026-09-16", toDate: "2026-09-16", startMinute: 540, endMinute: 600 }];
  assert.equal(onlineOnlyLabel(onlineOnlyHours(two, "2026-09-16")), "09:00–10:00, 12:00–16:00");
  assert.deepEqual(labelOnlineOnly(two, ["2026-09-16"], midday, today, id), [week[0]], "the same hours rejoin the week, keeping its id");

  // Periods wholly past are dropped when saving; one running through today stays whole.
  const past = { id: "past", fromDate: "2026-08-01", toDate: "2026-09-06", startMinute: 0, endMinute: 1440 };
  const running = { id: "running", fromDate: "2026-09-01", toDate: "2026-09-08", startMinute: 0, endMinute: 1440 };
  assert.deepEqual(labelOnlineOnly([past, running], ["2026-10-01"], allDay, today, () => "october").map(period => period.id), ["running", "october"]);

  // Never more than the Worker's 100 periods.
  const alternate = Array.from({ length: 100 }, (_, index) => shiftDate("2026-09-08", index * 2));
  assert.equal(labelOnlineOnly([], alternate, allDay, today, id).length, 100);
  assert.throws(() => labelOnlineOnly([], [...alternate, "2027-06-01"], allDay, today, id), /at most 100/);
  // Its own ids are real UUIDs unless told otherwise.
  assert.match(labelOnlineOnly([], ["2026-09-14"], allDay, today)[0].id, /^[0-9a-f-]{36}$/);
});

test("clashes: a lesson to come on a day off, in hours off, or in person in online-only hours, and nothing else", () => {
  // Porto is an hour ahead of UTC in September: 09:00Z is 10:00 there.
  const hourOf = (hour) => String(hour).padStart(2, "0");
  const at = (id, day, hour, location = "online") => ({ id, status: "confirmed", location,
    starts_at: `2026-09-${day}T${hourOf(hour)}:00:00Z`, ends_at: `2026-09-${day}T${hourOf(hour + 1)}:00:00Z` });
  const blocked = { kind: "blocked", weekday: null, note: "" };
  const exceptions = [
    { ...blocked, id: 1, date: "2026-09-21", start_minute: null, end_minute: null },
    { ...blocked, id: 2, date: "2026-09-22", start_minute: 600, end_minute: 690 },
    // Weekly lunch is her hours, not time off.
    { ...blocked, id: 3, date: null, weekday: 3, start_minute: 780, end_minute: 840 },
    { ...blocked, id: 4, date: "2026-09-28", start_minute: 0, end_minute: 45 },
  ];
  const onlineOnly = [{ id: "away", fromDate: "2026-09-23", toDate: "2026-09-24", startMinute: 720, endMinute: 960 }];
  const bookings = [
    at("in-porto-online-hours", 23, 12, "porto"),
    at("on-day-off", 21, 15),
    at("in-hours-off", 22, 10),
    at("beside-hours-off", 22, 11),
    at("online-in-online-hours", 23, 13),
    at("in-porto-outside-hours", 24, 9, "porto"),
    at("weekly-lunch", 23, 12),
    { ...at("into-monday", 27, 22), starts_at: "2026-09-27T22:30:00Z", ends_at: "2026-09-27T23:30:00Z" },
    at("ends-at-midnight", 27, 22),
    { ...at("cancelled", 21, 9), status: "cancelled" },
    at("already-had", 21, 8),
  ];
  assert.deepEqual(
    timeOffClashes(bookings, exceptions, onlineOnly, new Date("2026-09-21T09:30:00Z")).map(({ booking, reason }) => [booking.id, reason]),
    [["on-day-off", "day off"], ["in-hours-off", "hours off"], ["in-porto-online-hours", "online only"], ["into-monday", "hours off"]],
  );
});

test("hours chosen on the Timetable: time off is never online only or extra hours, extra hours can be online only, and the week lists what is ahead", () => {
  const none = { off: [], online: [], extra: [] };
  const morning = { start: 540, end: 720 };
  // Time off over online-only hours takes them out of the online label, and back.
  assert.deepEqual(chooseHours({ ...none, online: [morning] }, null, "off", { start: 600, end: 660 }),
    { ...none, off: [{ start: 600, end: 660 }], online: [{ start: 540, end: 600 }, { start: 660, end: 720 }] });
  // A pressed block switches kind with the times as she set them.
  assert.deepEqual(chooseHours({ ...none, off: [{ start: 600, end: 660 }] }, { kind: "off", span: { start: 600, end: 660 } }, "online", { start: 600, end: 690 }),
    { ...none, online: [{ start: 600, end: 690 }] });
  // Opening it again leaves the rest of the day as it was.
  assert.deepEqual(chooseHours({ ...none, off: [{ start: 600, end: 660 }, { start: 900, end: 960 }] }, { kind: "off", span: { start: 600, end: 660 } }, null, { start: 600, end: 660 }),
    { ...none, off: [{ start: 900, end: 960 }] });
  assert.deepEqual(chooseHours({ ...none, off: [{ start: 960, end: 1020 }] }, { kind: "off", span: { start: 960, end: 1020 } }, null, { start: 960, end: 990 }),
    { ...none, off: [{ start: 990, end: 1020 }] }, "opening some of a block keeps the rest off");

  // Extra hours are lesson starts, kept as the Worker keeps them: 15:00–17:00
  // at 30 minutes starts 15:00 to 16:30, and times off the grid cover their starts.
  // Offered only where a lesson could not start yet: never inside her hours,
  // and never for a whole day (a day online only from end to end opens on all of it).
  const hours = [{ start: 615, end: 705 }, { start: 780, end: 810 }];
  assert.deepEqual([[630, 660], [690, 750], [690, 780], [780, 840], [0, 1440]].map(([start, end]) => offersExtraHours(hours, { start, end }, 30)), [false, true, true, true, false]);
  // Time off and extra hours are never both, either way round.
  const evening = { start: 1080, end: 1200 };
  assert.deepEqual(chooseHours({ ...none, off: [{ start: 1140, end: 1260 }] }, null, "extra", evening),
    { ...none, off: [{ start: 1200, end: 1260 }], extra: [evening] });
  assert.deepEqual(chooseHours({ ...none, extra: [evening] }, { kind: "extra", span: evening }, "off", { start: 1140, end: 1260 }),
    { ...none, off: [{ start: 1140, end: 1260 }] }, "time off replaces the extra block pressed");
  // Online only labels them and keeps them; the two then move, and go, as one block.
  const both = chooseHours({ ...none, extra: [evening] }, { kind: "extra", span: evening }, "online", evening);
  assert.deepEqual(both, { ...none, online: [evening], extra: [evening] });
  const block = { kind: "extra", span: evening, online: true };
  const later = { start: 1080, end: 1260 };
  assert.deepEqual(chooseHours(both, block, "extra", later), { ...none, online: [later], extra: [later] });
  assert.deepEqual(chooseHours(both, block, "not working", evening), none);
  // An off-grid cut removes those precise minutes from the working window.
  assert.deepEqual(chooseHours({ ...none, extra: [evening] }, { kind: "extra", span: evening }, "not working", { start: 1095, end: 1125 }, 30).extra,
    [{ start: 1080, end: 1095 }, { start: 1125, end: 1200 }]);
  assert.deepEqual(chooseHours(both, block, null, evening), { ...none, extra: [evening] }, "Open again takes only the label off");
  // On a day online only from end to end, extra hours never cut the day's label.
  const allDay = { start: 0, end: 1440 };
  assert.deepEqual(chooseHours({ ...none, online: [allDay] }, { kind: "online", span: allDay }, "extra", evening), { ...none, online: [allDay], extra: [evening] });
  assert.deepEqual(chooseHours({ ...none, online: [allDay], extra: [evening] }, { kind: "extra", span: evening }, "not working", evening), { ...none, online: [allDay] });
  // While saving, a date's extra hours are drawn as the Worker will keep them; weekly ones never change.
  const weeklyExtra = { id: 7, date: null, weekday: 2, kind: "extra", note: "", start_minute: 600, end_minute: 600 };
  const saving = withDayChanges([weeklyExtra, { ...weeklyExtra, id: 8, date: "2026-09-08", weekday: null }], new Map([["2026-09-08", { extra: [{ start: 900, end: 1000 }] }]]), 30);
  assert.deepEqual(saving.map(({ id, start_minute, end_minute }) => [id, start_minute, end_minute]), [[7, 600, 600], [0, 900, 1000]]);
  assert.deepEqual(dateExtras(saving, "2026-09-08", 30), [{ start: 900, end: 1000 }]);

  let count = 0;
  const id = () => `new-${++count}`;
  const week = [{ id: "week", fromDate: "2026-09-14", toDate: "2026-09-18", startMinute: 0, endMinute: 1440 }];
  // One date's hours change; its neighbours keep the week's label.
  assert.deepEqual(setOnlineOnlyHours(week, "2026-09-16", [{ start: 900, end: 1020 }, { start: 600, end: 660 }], "2026-09-14", id)
    .map(({ id, fromDate, toDate, startMinute, endMinute }) => [id === "week", fromDate, toDate, startMinute, endMinute]), [
    [true, "2026-09-14", "2026-09-15", 0, 1440],
    [false, "2026-09-16", "2026-09-16", 600, 660],
    [false, "2026-09-16", "2026-09-16", 900, 1020],
    [false, "2026-09-17", "2026-09-18", 0, 1440],
  ]);
  assert.deepEqual(setOnlineOnlyHours(week, "2026-09-14", [], "2026-09-14", id), [{ ...week[0], fromDate: "2026-09-15" }]);

  const blocked = { kind: "blocked", weekday: null, note: "", start_minute: null, end_minute: null };
  const ahead = timeAhead([
    { ...blocked, id: 1, date: "2026-09-28" },
    { ...blocked, id: 2, date: "2026-09-29" },
    { ...blocked, id: 3, date: "2026-09-08", start_minute: 840, end_minute: 900 },
    { ...blocked, id: 4, date: "2026-09-01" },
    { ...blocked, id: 5, kind: "extra", date: "2026-09-10", start_minute: 1200, end_minute: 1200 },
    { ...blocked, id: 6, kind: "extra", date: "2026-09-10", start_minute: 900, end_minute: 990 },
    // A day off has no extra hours to give.
    { ...blocked, id: 7, kind: "extra", date: "2026-09-28", start_minute: 900, end_minute: 990 },
  ], [{ id: "a", fromDate: "2026-09-05", toDate: "2026-09-09", startMinute: 900, endMinute: 1020 }], "2026-09-07", 30);
  assert.deepEqual(ahead.map(({ dates, label, detail }) => [dates.length, label, detail]), [
    [3, "Mon 7 Sept – Wed 9 Sept", "3 days online only, 15:00–17:00"],
    [1, "Tue 8 Sept", "Off 14:00–15:00"],
    [1, "Thu 10 Sept", "Extra 15:00–17:00, 20:00–20:30"],
    [2, "Mon 28 Sept – Tue 29 Sept", "2 days off"],
  ]);
  // While viewing a later week, the stretches before it end on Sunday.
  const trip = { id: "trip", fromDate: "2026-09-11", toDate: "2026-09-23", startMinute: 0, endMinute: 1440 };
  const leave = ["2026-09-12", "2026-09-13", "2026-09-14"].map((date, id) => ({ ...blocked, id, date }));
  const beforeWeek = (exceptions, periods) => timeAhead(exceptions, periods, "2026-09-07", 30, "2026-09-13").map(row => [row.label, row.detail]);
  assert.deepEqual(beforeWeek([], [trip]), [
    ["Fri 11 Sept – Sun 13 Sept", "3 days online only"],
  ]);
  assert.deepEqual(beforeWeek(leave, []), [
    ["Sat 12 Sept – Sun 13 Sept", "2 days off"],
  ]);
});

test("a lesson she added reads Added by you until the student takes it on: on their card, or free once they are in", () => {
  const added = (extra) => shownAsAdded({ added_by_teacher: 1, payment_status: "not_required", payment_consent_version: null, ...extra });
  assert.equal(added({}), true, "paid to her directly");
  assert.equal(added({ student_signed_in: 1 }), true, "signed in, but not on their card");
  assert.equal(added({ payment_consent_version: "paid-by-hand" }), true, "ticked paid by hand");
  assert.equal(added({ payment_status: "scheduled", payment_consent_version: "2026-10-12-card-on-file-v1" }), false, "on their card");
  assert.equal(added({ payment_status: "paid", payment_consent_version: "2026-10-12-card-on-file-v1" }), false, "paid by their card");
  assert.equal(added({ payment_status: "free" }), true, "free, never signed in");
  assert.equal(added({ payment_status: "free", student_signed_in: 1 }), false, "free, in their own lessons");
  assert.equal(shownAsAdded({ added_by_teacher: 0, payment_status: "pending", payment_consent_version: null }), false, "booked by the student");
});

test("receipt CSV neutralises NFKC full-width formula prefixes and leading control characters", () => {
  assert.equal(csvCell("＝SUM(A1:A2)"), "'＝SUM(A1:A2)");
  assert.equal(csvCell("＋1+1"), "'＋1+1");
  assert.equal(csvCell("－1"), "'－1");
  assert.equal(csvCell("＠SUM(1,2)"), `"'＠SUM(1,2)"`);
  assert.equal(csvCell("\t=1+1"), "'\t=1+1");
  assert.equal(csvCell("\r=1+1"), "\"'\r=1+1\"");
  assert.equal(csvCell("\tplain"), "'\tplain");
  assert.equal(csvCell("\u200B=1+1"), "'\u200B=1+1");
  assert.equal(csvCell("\u3000＝1"), "'\u3000＝1");
  assert.equal(csvCell("Maria"), "Maria");
  assert.equal(csvCell(-5), "-5");
});

test("Needs you surfaces disputed lesson and fee payments until resolved", () => {
  const now = new Date("2026-09-08T10:00:00Z");
  const items = needsYou({
    now,
    meet: null,
    payments: [
      { id: "d1", reference: "PT-D1", payment_status: "disputed", stripe_payment_intent: "pi_d1" },
      { id: "d2", reference: "PT-D2", payment_status: "paid", same_day_fee_status: "disputed", same_day_fee_payment_intent: "pi_d2" }
    ],
    students: [],
    lessons: [],
    cancellations: []
  });
  assert.deepEqual(items.map((item) => [item.key, item.kind === "payment" ? item.part : null]), [
    ["payment:d1", "dispute"],
    ["payment:d2", "fee-dispute"]
  ]);
});

test("loadStripeJs times out a stalled script and resets so a retry succeeds", async () => {
  const origWindow = globalThis.window;
  const origDocument = globalThis.document;
  const scripts = [];
  const fakeWindow = {};
  const fakeDocument = {
    head: {
      appendChild(el) {
        scripts.push(el);
        return el;
      }
    },
    createElement() {
      const el = { src: "", onload: null, onerror: null, removed: false, remove() { el.removed = true; } };
      return el;
    }
  };
  globalThis.window = fakeWindow;
  globalThis.document = fakeDocument;
  resetStripeJsLoader();
  try {
    // First load stalls and times out, removing the script and clearing the cached promise.
    await assert.rejects(() => loadStripeJs(25), /couldn’t load/);
    assert.equal(scripts.length, 1);
    assert.equal(scripts[0].removed, true, "stalled script is removed on timeout");

    // Second load creates a fresh script and resolves once window.Stripe is present.
    const retry = loadStripeJs(200);
    assert.equal(scripts.length, 2, "failed promise was reset so retry mounts a fresh script");
    fakeWindow.Stripe = () => ({ initEmbeddedCheckout: async () => ({ mount() {}, destroy() {} }) });
    scripts[1].onload();
    await retry;
  } finally {
    resetStripeJsLoader();
    if (origWindow === undefined) delete globalThis.window; else globalThis.window = origWindow;
    if (origDocument === undefined) delete globalThis.document; else globalThis.document = origDocument;
  }
});
