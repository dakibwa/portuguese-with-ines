/**
 * Unit tests for the parts of the booking Worker that are pure logic and
 * genuinely easy to get wrong: timezone arithmetic across DST, iCalendar
 * escaping and folding, and manage-link signing.
 *
 * Run with `npm run test:booking`. No network, no database, no Worker runtime.
 */

import assert from "node:assert/strict";
import { deliver, EMAIL_MAX_ATTEMPTS, emailBackoffMs, renderEmail, splitWhen } from "./email.mjs";
import * as templates from "./email-templates.mjs";
import { candidateStartMinutes, computeAvailability, isSlotBookable } from "./availability.mjs";
import {
  chargeSavedCard,
  checkoutSessionProblem,
  createCardSetupSession,
  createCheckoutSession,
  expireCheckoutSession,
  refundPayment,
  retrieveCharge,
  retrieveCheckoutSession,
  retrievePaymentIntent,
  setupSessionProblem,
  stripeMode,
  stripeProblemIsRetryable,
  stripeReady,
  stripeRefused,
  verifyWebhook
} from "./stripe.mjs";
import { resetGoogleKeysCache, verifyGoogleIdToken } from "./google.mjs";
import { hashPassword, verifyPassword, passwordProblem } from "./auth.mjs";
import { nifProblem, normaliseNif } from "./nif.mjs";
import { receiptLines, yearTotals } from "./receipts.mjs";
import { buildMonthlyStatement, renderMonthlyStatementHtml } from "./statement.mjs";
import { COUNTRY_CODES, normaliseCountry, receiptVat } from "./residence.mjs";
import { readFileSync } from "node:fs";
import { formatEuros } from "./money.mjs";
import { buildCalendarFeed, buildCalendarInvite, buildCalendarSeriesInvite, calendarUid } from "./ics.mjs";
import { normaliseWeeks, occurrenceInstants, outstandingFor, planOccurrences, slotOf, SERIES_LENGTHS } from "./series.mjs";
import { createManageToken, createUnsubscribeToken, readManageToken, readUnsubscribeToken, safeEqual, bookingReference } from "./tokens.mjs";
import { rateLimitAddress } from "./rates.mjs";
import { expressionWeekIndex, pickExpressionOfTheWeek } from "./student-expressions.mjs";
import {
  PAID_BY_HAND_MARK,
  PAYMENT_CONSENT_VERSION,
  bookingNoticeHours,
  bookingSameDayFeeCents,
  bookingNoShowFeeCents,
  changePolicy,
  lessonTypeChangeProblem,
  planSeriesCancellation
} from "./policy.mjs";
import { bookingPaymentProblem, lessonChargePlan, noShowProblem, normaliseLocation, notify, notifySeries, welcomeLessonLines } from "./index.mjs";
import {
  addDaysToKey,
  dateKey,
  dayBounds,
  eachDateKey,
  differingZonedTime,
  formatInZone,
  formatShort,
  isValidTimeZone,
  offsetMinutes,
  parseDateKey,
  weekdayOf,
  zonedToUtc,
  zoneName
} from "./time.mjs";

let passed = 0;
const failures = [];

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
  } catch (error) {
    failures.push(`${name}\n    ${error.message.split("\n")[0]}`);
  }
}

// --- Time -------------------------------------------------------------------

await test("Porto is UTC+1 in summer and UTC+0 in winter", () => {
  assert.equal(zonedToUtc(2026, 7, 15, 600).toISOString(), "2026-07-15T09:00:00.000Z");
  assert.equal(zonedToUtc(2026, 12, 15, 600).toISOString(), "2026-12-15T10:00:00.000Z");
});

await test("the spring-forward day is 23 hours long", () => {
  const { start, end } = dayBounds("2026-03-29");
  assert.equal((end - start) / 3600000, 23);
});

await test("the autumn fall-back day is 25 hours long", () => {
  const { start, end } = dayBounds("2026-10-25");
  assert.equal((end - start) / 3600000, 25);
});

await test("10:00 Porto stays 10:00 Porto across the DST boundary", () => {
  // The whole point of storing minutes-from-midnight rather than a fixed
  // offset: her 10:00 lesson must not become 09:00 when the clocks change.
  const before = zonedToUtc(2026, 10, 24, 600);
  const after = zonedToUtc(2026, 10, 26, 600);
  assert.equal(formatInZone(before).slice(-5), "10:00");
  assert.equal(formatInZone(after).slice(-5), "10:00");
  // ...even though they are a different number of UTC hours apart.
  assert.notEqual(before.toISOString().slice(11, 16), after.toISOString().slice(11, 16));
});

await test("offsetMinutes tracks the transition", () => {
  assert.equal(offsetMinutes(new Date("2026-07-15T12:00:00Z")), 60);
  assert.equal(offsetMinutes(new Date("2026-12-15T12:00:00Z")), 0);
});

await test("impossible dates are rejected rather than rolled forward", () => {
  assert.equal(parseDateKey("2026-02-31"), null);
  assert.equal(parseDateKey("2026-13-01"), null);
  assert.equal(parseDateKey("not-a-date"), null);
  assert.deepEqual(parseDateKey("2026-02-28"), { year: 2026, month: 2, day: 28 });
});

await test("weekday convention matches JavaScript (0 = Sunday)", () => {
  assert.equal(weekdayOf("2026-08-30"), 0); // Sunday
  assert.equal(weekdayOf("2026-08-31"), 1); // Monday
  assert.equal(weekdayOf("2026-08-29"), 6); // Saturday
});

await test("date arithmetic crosses month and year boundaries", () => {
  assert.equal(addDaysToKey("2026-08-31", 1), "2026-09-01");
  assert.equal(addDaysToKey("2026-12-31", 1), "2027-01-01");
  assert.equal(addDaysToKey("2026-03-01", -1), "2026-02-28");
});

await test("the default booking window is twelve weeks and clamps later availability", async () => {
  const env = {
    DB: {
      prepare(sql) {
        return {
          bind() {
            return this;
          },
          async all() {
            if (sql.includes("FROM availability_rules")) {
              return { results: [{ weekday: 1, start_minute: 600, last_start_minute: 660 }] };
            }
            return { results: [] };
          }
        };
      }
    }
  };

  const { slotsByDate, settings } = await computeAvailability(env, {
    fromKey: "2026-08-30",
    toKey: "2026-12-31",
    lessonType: { duration_minutes: 60 },
    now: new Date("2026-08-30T08:00:00.000Z")
  });

  assert.equal(settings.bookingHorizonDays, 84);
  assert.ok(slotsByDate["2026-11-16"]?.length, "the final Monday inside twelve weeks should be offered");
  assert.equal(slotsByDate["2026-11-23"], undefined, "the first Monday outside twelve weeks must stay closed");
});

await test("moving a recurrence ignores only that sequence's existing lessons", async () => {
  const env = {
    DB: {
      prepare(sql) {
        return {
          bind() {
            return this;
          },
          async all() {
            if (sql.includes("FROM availability_rules")) {
              return { results: [{ weekday: 1, start_minute: 600, last_start_minute: 660 }] };
            }
            if (sql.includes("FROM bookings")) {
              return {
                results: [{
                  id: "series-occurrence",
                  series_id: "series-a",
                  starts_at: "2026-09-07T09:00:00.000Z",
                  ends_at: "2026-09-07T10:00:00.000Z"
                }]
              };
            }
            return { results: [] };
          }
        };
      }
    }
  };

  const input = {
    fromKey: "2026-09-07",
    toKey: "2026-09-07",
    lessonType: { duration_minutes: 60 },
    now: new Date("2026-09-06T08:00:00.000Z")
  };
  const blocked = await computeAvailability(env, input);
  const moving = await computeAvailability(env, { ...input, ignoreSeriesId: "series-a" });

  assert.equal(blocked.slotsByDate["2026-09-07"], undefined);
  assert.equal(moving.slotsByDate["2026-09-07"]?.[0]?.startAt, "2026-09-07T09:00:00.000Z");
});

await test("a late lesson checks bookings after midnight before offering its start", async () => {
  const occupied = { id: "next-day", starts_at: "2026-11-03T00:15:00.000Z", ends_at: "2026-11-03T01:15:00.000Z" };
  const env = { DB: { prepare(sql) {
    let values = [];
    return {
      bind(...args) { values = args; return this; },
      async all() {
        if (sql.includes("FROM availability_rules")) return { results: [{ weekday: 1, start_minute: 1380, last_start_minute: 1440 }] };
        if (sql.includes("FROM bookings")) return { results: occupied.ends_at > values[0] && occupied.starts_at < values[1] ? [occupied] : [] };
        return { results: [] };
      }
    };
  } } };
  const input = { fromKey: "2026-11-02", toKey: "2026-11-02", lessonType: { duration_minutes: 60 }, now: new Date("2026-11-01T08:00:00Z") };
  const { slotsByDate } = await computeAvailability(env, input);
  assert.deepEqual(slotsByDate["2026-11-02"].map(slot => slot.startAt), ["2026-11-02T23:00:00.000Z"]);
});

await test("time off and online-only hours follow elapsed lessons across midnight and both clock changes", async () => {
  for (const mode of ["blocked", "online-only"]) {
    for (const scenario of [
      { day: "2026-11-02", minute: 1410, duration: 60, blockedDay: "2026-11-03", blockedStart: null, blockedEnd: null, free: false },
      { day: "2027-03-28", minute: 30, duration: 60, blockedStart: 120, blockedEnd: 180, free: false },
      { day: "2027-03-28", minute: 30, duration: 60, blockedStart: 60, blockedEnd: 120, free: true },
      { day: "2027-03-28", minute: 30, duration: 60, blockedStart: 90, blockedEnd: 150, free: false },
      { day: "2026-10-25", minute: 45, duration: 90, blockedStart: 120, blockedEnd: 180, free: true },
      { day: "2026-10-25", minute: 45, duration: 60, blockedStart: 60, blockedEnd: 90, free: false },
      { day: "2026-10-25", minute: 75, duration: 60, blockedStart: 60, blockedEnd: 90, free: false },
      { day: "2026-10-25", minute: 90, duration: 60, blockedStart: 60, blockedEnd: 90, free: true }
    ]) {
      const blockedDay = scenario.blockedDay ?? scenario.day;
      const env = { DB: { prepare(sql) {
        let values = [];
        return {
          bind(...args) { values = args; return this; },
          async all() {
            if (mode === "online-only" && sql.includes("FROM settings")) return { results: [{ key: "online_only_periods", value: JSON.stringify([
              { id: "clock-test", fromDate: blockedDay, toDate: blockedDay, startMinute: scenario.blockedStart ?? 0, endMinute: scenario.blockedEnd ?? 1440 }
            ]) }] };
            if (sql.includes("FROM availability_rules")) return { results: [{ weekday: weekdayOf(scenario.day), start_minute: scenario.minute, last_start_minute: Math.min(1440, scenario.minute + 240) }] };
            if (mode === "blocked" && sql.includes("FROM availability_exceptions") && blockedDay >= values[0] && blockedDay <= values[1]) return { results: [{ date: blockedDay, kind: "blocked", start_minute: scenario.blockedStart, end_minute: scenario.blockedEnd }] };
            return { results: [] };
          }
        };
      } } };
      const { year, month, day } = parseDateKey(scenario.day);
      const { slotsByDate } = await computeAvailability(env, {
        fromKey: scenario.day, toKey: scenario.day, lessonType: { duration_minutes: scenario.duration },
        location: "porto",
        now: new Date(`${addDaysToKey(scenario.day, -2)}T08:00:00Z`)
      });
      assert.equal(Boolean(slotsByDate[scenario.day]?.some(slot => slot.startAt === zonedToUtc(year, month, day, scenario.minute).toISOString())), scenario.free, `${mode}: ${scenario.day}`);
    }
  }
});

await test("spring's missing starts neither duplicate availability nor shift a weekly lesson", async () => {
  const env = { DB: { prepare(sql) { return {
    bind() { return this; },
    async all() { return { results: sql.includes("FROM availability_rules")
      ? [{ weekday: 0, start_minute: 0, last_start_minute: 180 }] : [] }; }
  }; } } };
  const lessonType = { duration_minutes: 60 }, now = new Date("2027-03-20T10:00:00Z");
  const { slotsByDate } = await computeAvailability(env, { fromKey: "2027-03-28", toKey: "2027-03-28", lessonType, now });
  const starts = slotsByDate["2027-03-28"].map(slot => slot.startAt);
  const plan = await planOccurrences(env, { fromKey: "2027-03-21", minuteOfDay: 90, count: 3, lessonType, now });
  assert.deepEqual({
    uniqueAvailability: new Set(starts).size === starts.length,
    springBooked: plan.bookable.some(occurrence => occurrence.key === "2027-03-28"),
    springSkipped: plan.skipped.some(occurrence => occurrence.key === "2027-03-28"),
    retainedDates: plan.bookable.map(occurrence => occurrence.key)
  }, {
    uniqueAvailability: true, springBooked: false, springSkipped: true,
    retainedDates: ["2027-03-21", "2027-04-04"]
  });
});

await test("14-hour notice hides early slots, allows the boundary and rejects a stale selection across DST", async () => {
  for (const { day, now, boundary } of [
    { day: "2026-09-07", now: "2026-09-06T19:00:00Z", boundary: "2026-09-07T09:00:00.000Z" },
    { day: "2026-10-25", now: "2026-10-24T20:00:00Z", boundary: "2026-10-25T10:00:00.000Z" }
  ]) {
    const env = {
      DB: {
        prepare(sql) {
          return {
            bind() { return this; },
            async all() {
              // No settings row: this also exercises a freshly provisioned/missing setting.
              return { results: sql.includes("FROM availability_rules")
                ? [{ weekday: weekdayOf(day), start_minute: 570, last_start_minute: 690 }]
                : [] };
            }
          };
        }
      }
    };
    const input = { lessonType: { duration_minutes: 60 }, now: new Date(now) };
    const { slotsByDate, settings } = await computeAvailability(env, { ...input, fromKey: day, toKey: day });
    assert.equal(settings.minimumNoticeHours, 14);
    assert.deepEqual(slotsByDate[day].map((slot) => slot.startAt), [
      boundary, new Date(Date.parse(boundary) + 1800000).toISOString()
    ]);
    assert.equal((await isSlotBookable(env, { ...input, startAt: boundary })).ok, true);
    const stale = await isSlotBookable(env, {
      ...input, startAt: boundary, now: new Date(input.now.getTime() + 1)
    });
    assert.equal(stale.ok, false);
    assert.match(stale.reason, /at least 14 hours’ notice/);
  }
});

await test("eachDateKey is inclusive and refuses to run away", () => {
  assert.deepEqual(eachDateKey("2026-08-30", "2026-09-01"), ["2026-08-30", "2026-08-31", "2026-09-01"]);
  assert.equal(eachDateKey("2026-09-01", "2026-08-01").length, 0);
  assert.ok(eachDateKey("2020-01-01", "2030-01-01").length <= 400);
});

await test("dateKey reports the Porto date, not the UTC one", () => {
  // 00:30 Porto in summer is 23:30 UTC the previous day. A booking then belongs
  // to the Porto date, or her whole day boundary is off by one.
  assert.equal(dateKey(new Date("2026-07-14T23:30:00Z")), "2026-07-15");
});

await test("invalid timezones are rejected", () => {
  assert.equal(isValidTimeZone("Europe/Lisbon"), true);
  assert.equal(isValidTimeZone("Mars/Olympus"), false);
  assert.equal(isValidTimeZone(""), false);
});

// --- Slot generation --------------------------------------------------------

const asTime = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

await test("lessons must fit the saved working hours, including gaps and extra hours", async () => {
  for (const [day, finish, offset] of [["2026-09-07", 1170, 60], ["2026-11-02", 1200, 0]]) {
    const env = { DB: { prepare(sql) { return {
      bind() { return this; },
      async all() {
        if (sql.includes("FROM availability_rules")) return { results: [{ weekday: 1, start_minute: 960, last_start_minute: finish }] };
        if (sql.includes("FROM availability_exceptions")) return { results: [{ date: day, kind: "extra", start_minute: 855, end_minute: 900, note: "Working hours (exact finish)" }] };
        return { results: [] };
      }
    }; } } };
    const now = new Date(`${addDaysToKey(day, -2)}T08:00:00Z`);
    for (const duration of [30, 60, 90]) {
      const lessonType = { duration_minutes: duration };
      const { slotsByDate } = await computeAvailability(env, { fromKey: day, toKey: day, lessonType, now });
      const slots = slotsByDate[day], last = slots.at(-1);
      assert.equal(last.endAt, `${day}T${asTime(finish - offset)}:00.000Z`);
      assert.equal(slots.some(slot => new Date(slot.startAt).getUTCHours() < (960-offset)/60), duration === 30, "a lesson cannot bridge the gap after extra hours");
      const tooLate = new Date(Date.parse(last.startAt) + 15 * 60000);
      const stale = await isSlotBookable(env, { startAt: tooLate, lessonType, now });
      assert.equal(stale.ok, false);
      assert.match(stale.reason, /working hours/);
      const teacherRun = await planOccurrences(env, { fromKey: day, minuteOfDay: finish - duration + 15, count: 2, lessonType, now, teacher: true });
      assert.equal(teacherRun.bookable.length, 0);
    }
  }
});

await test("a 15-minute interval offers every quarter hour, and blocks still remove overlaps", () => {
  const range = [{ start: 600, end: 720 }];
  const starts = candidateStartMinutes({ startRanges: range, duration: 60, interval: 15 }).map(asTime);
  assert.deepEqual(starts, ["10:00", "10:15", "10:30", "10:45", "11:00", "11:15", "11:30", "11:45"]);
  // Time off from 11:00 to 11:30 withholds every start whose hour would touch it.
  const blocked = candidateStartMinutes({
    startRanges: range,
    blockedSpans: [{ start: 660, end: 690 }],
    duration: 60,
    interval: 15
  }).map(asTime);
  assert.deepEqual(blocked, ["10:00", "11:30", "11:45"]);
});

await test("a blocked span withholds every lesson that would overlap it", () => {
  const range = [{ start: 600, end: 1140 }];
  // She is out 13:00-14:00.
  const blockedSpans = [{ start: 780, end: 840 }];
  const starts = candidateStartMinutes({ startRanges: range, blockedSpans, duration: 60, interval: 30 }).map(asTime);

  // 12:30 would run into 13:00, so it goes too — not just the slots inside it.
  assert.ok(!starts.includes("12:30"), "a lesson overlapping the block was still offered");
  assert.ok(!starts.includes("13:00"));
  assert.ok(!starts.includes("13:30"));
  assert.ok(starts.includes("12:00"), "12:00 finishes exactly as the block starts and is fine");
  assert.ok(starts.includes("14:00"), "14:00 begins exactly as the block ends and is fine");
});

await test("a lunch block withholds a long lesson earlier than a short one", () => {
  // Her Mon-Tue rule, with 12:30-13:30 blocked every weekday.
  const startRanges = [{ start: 600, end: 1140 }];
  const blockedSpans = [{ start: 750, end: 810 }];
  const hour = candidateStartMinutes({ startRanges, blockedSpans, duration: 60, interval: 30 }).map(asTime);
  const longer = candidateStartMinutes({ startRanges, blockedSpans, duration: 90, interval: 30 }).map(asTime);

  // An hour ending exactly as lunch begins is fine; the next one is not.
  assert.ok(hour.includes("11:30"));
  assert.ok(!hour.includes("12:00"));
  assert.ok(hour.includes("13:30"));

  // Ninety minutes from 11:30 would run to 13:00, straight through it. This is
  // why lunch is a blocked span rather than a gap between two rules — splitting
  // the rules could not have known the lesson's length.
  assert.ok(!longer.includes("11:30"));
  assert.ok(longer.includes("11:00"));
  assert.ok(longer.includes("13:30"));
});

await test("overlapping rules merge instead of double-offering a time", () => {
  const starts = candidateStartMinutes({
    startRanges: [
      { start: 600, end: 720 },
      { start: 660, end: 780 }
    ],
    duration: 60,
    interval: 30
  });
  assert.equal(new Set(starts).size, starts.length, "a time was offered twice");
  assert.equal(asTime(starts[0]), "10:00");
  assert.equal(asTime(starts.at(-1)), "12:30");
  assert.deepEqual(candidateStartMinutes({
    startRanges: [{ start: 600, end: 660 }, { start: 615, end: 645 }],
    duration: 60, interval: 30
  }), [600, 615, 630], "an extra window keeps its own first start when it overlaps weekly hours");
});

await test("a whole-day block leaves nothing bookable", () => {
  const starts = candidateStartMinutes({
    startRanges: [{ start: 600, end: 1140 }],
    blockedSpans: [{ start: 0, end: 1440 }],
    duration: 60,
    interval: 30
  });
  assert.equal(starts.length, 0);
});

await test("a second timezone is only offered when the clock actually differs", () => {
  const summer = new Date("2026-09-25T18:00:00Z");
  const winter = new Date("2026-12-15T10:00:00Z");

  // Lisbon and London share an offset all year, so showing both is pure noise —
  // "19:00 (WEST) / 19:00 (BST)" is what a UK student was being sent.
  assert.equal(differingZonedTime(summer, "Europe/London"), null);
  assert.equal(differingZonedTime(winter, "Europe/London"), null);
  assert.equal(differingZonedTime(summer, "Europe/Lisbon"), null);
  assert.equal(differingZonedTime(summer, ""), null);

  // A genuinely different clock is still shown.
  assert.match(differingZonedTime(summer, "America/New_York") ?? "", /14:00/);
  assert.match(differingZonedTime(summer, "Europe/Berlin") ?? "", /20:00/);
});

await test("the short form used in subject lines stays short and is Porto-based", () => {
  const summer = new Date("2026-09-25T18:00:00Z");
  assert.equal(formatShort(summer), "Fri 25 Sept, 19:00");

  // Winter, when Porto is UTC — the same instant must not shift the label.
  const winter = new Date("2026-12-15T10:00:00Z");
  assert.equal(formatShort(winter), "Tue 15 Dec, 10:00");

  // Short enough that an inbox does not truncate the sender's meaning away.
  assert.ok(formatShort(summer).length <= 20, formatShort(summer));
});

await test("a clock is named as the site names it, by its place", () => {
  assert.equal(zoneName("Europe/Lisbon"), "Porto time");
  assert.equal(zoneName(""), "Porto time");
  assert.equal(zoneName("America/Los_Angeles"), "Los Angeles time");
  assert.equal(zoneName("America/Argentina/Buenos_Aires"), "Buenos Aires time");
  assert.equal(zoneName("Asia/Calcutta"), "Kolkata time");
  // Offsets are worked out, not worded by Intl, so every runtime agrees.
  assert.equal(zoneName("UTC"), "UTC");
  assert.equal(zoneName("Etc/GMT+5"), "GMT-5");
  assert.equal(zoneName("Etc/GMT-14"), "GMT+14");
  assert.equal(zoneName("Not a zone"), "Not a zone");
});

// --- iCalendar --------------------------------------------------------------

await test("TEXT values escape backslash, semicolon, comma and newline", () => {
  const ics = buildCalendarInvite({
    method: "REQUEST",
    uid: "u@x",
    sequence: 0,
    summary: "A; B, C\\D",
    description: "line one\nline two",
    location: "Online",
    startsAt: "2026-09-03T09:00:00.000Z",
    endsAt: "2026-09-03T10:00:00.000Z",
    organiserName: "Inês",
    organiserEmail: "a@b.com"
  });
  assert.ok(ics.includes("SUMMARY:A\\; B\\, C\\\\D"), "escaping is wrong");
  assert.ok(ics.includes("DESCRIPTION:line one\\nline two"));
});

await test("no line exceeds 75 octets, and accents survive folding", () => {
  const ics = buildCalendarInvite({
    method: "REQUEST",
    uid: calendarUid("abc"),
    sequence: 3,
    summary: "Aula de Português com a Inês — um título deliberadamente longo para forçar a dobragem",
    description: "Inês Dias Baía",
    location: "Porto",
    startsAt: "2026-09-03T09:00:00.000Z",
    endsAt: "2026-09-03T10:00:00.000Z",
    organiserName: "Inês Dias Baía",
    organiserEmail: "a@b.com",
    attendees: [{ name: "Inês Dias Baía", email: "i@example.com" }]
  });

  for (const line of ics.split("\r\n")) {
    assert.ok(new TextEncoder().encode(line).length <= 75, `line too long: ${line}`);
  }
  assert.ok(ics.replace(/\r\n /g, "").includes("Português"), "unfolded text lost its accents");
});

await test("a cancellation is CANCEL/CANCELLED and carries no alarm", () => {
  const ics = buildCalendarInvite({
    method: "CANCEL",
    uid: "u@x",
    sequence: 2,
    summary: "s",
    description: "d",
    location: "l",
    startsAt: "2026-09-03T09:00:00.000Z",
    endsAt: "2026-09-03T10:00:00.000Z",
    organiserName: "I",
    organiserEmail: "a@b.com"
  });
  assert.ok(ics.includes("METHOD:CANCEL"));
  assert.ok(ics.includes("STATUS:CANCELLED"));
  assert.ok(!ics.includes("BEGIN:VALARM"), "a cancelled event should not remind anyone");
});

await test("UID is stable so updates land on the original event", () => {
  assert.equal(calendarUid("abc"), calendarUid("abc"));
  assert.notEqual(calendarUid("abc"), calendarUid("def"));
});

await test("ICS URL is URI-encoded without TEXT backslash escaping, and Unicode line breaks and C0/C1 controls are stripped", () => {
  const ics = buildCalendarInvite({
    method: "REQUEST",
    uid: "uri-test@x",
    sequence: 0,
    summary: "Aula\u2028com\u2029Inês\u0085\v\f\u0000\u0007\u007f\u0090",
    description: "line 1\rline 2\u2028next\u001bclean",
    location: "Porto\u2029Center\u0085",
    startsAt: "2026-09-03T09:00:00.000Z",
    endsAt: "2026-09-03T10:00:00.000Z",
    organiserName: "Inês\u2028\u0085\v\f\u0000",
    organiserEmail: "a@b.com",
    attendees: [{ name: "Ana\u2029\u0007\u0090;Silva", email: "ana@example.com" }],
    url: "https://portuguesewithines.com/book/?a=1;b=2,3&n=Inês Silva\r\nINJECT:1"
  });
  const unfolded = ics.replace(/\r\n /g, "");
  assert.ok(unfolded.includes("URL:https://portuguesewithines.com/book/?a=1;b=2,3&n=In%C3%AAs%20SilvaINJECT:1"), `unexpected URL line in:\n${unfolded}`);
  assert.ok(!unfolded.includes("\\;b=2\\,3"), "URL must not be TEXT-escaped with backslashes");
  assert.ok(!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u2028\u2029]/.test(unfolded), "stripped all C0/C1 controls and Unicode line/paragraph breaks");
  assert.ok(unfolded.includes("SUMMARY:AulacomInês"), "summary keeps clean text without control chars");
  assert.ok(unfolded.includes("DESCRIPTION:line 1\\nline 2nextclean"), "bare CR becomes \\n and controls are stripped");
  assert.ok(unfolded.includes('CN="Ana;Silva":mailto:ana@example.com'), "param keeps quoting while stripping controls");

  const unsafeUrlIcs = buildCalendarInvite({
    method: "REQUEST", uid: "u2@x", sequence: 0, summary: "s", description: "d", location: "l",
    startsAt: "2026-09-03T09:00:00.000Z", endsAt: "2026-09-03T10:00:00.000Z",
    organiserName: "I", organiserEmail: "a@b.com", url: "javascript:alert(1)"
  });
  assert.ok(!unsafeUrlIcs.includes("URL:"), "non-http(s) URLs are omitted");
});

// --- Tokens -----------------------------------------------------------------

await test("a manage token round-trips", async () => {
  const token = await createManageToken("booking-1", "secret");
  assert.equal(await readManageToken(token, "secret"), "booking-1");
});

await test("unsubscribe tokens round-trip and are domain-separated from manage tokens", async () => {
  const unsub = await createUnsubscribeToken("student-1", "secret");
  const manage = await createManageToken("student-1", "secret");
  assert.equal(await readUnsubscribeToken(unsub, "secret"), "student-1");
  assert.equal(await readUnsubscribeToken(`${unsub}x`, "secret"), null);
  assert.equal(await readUnsubscribeToken(manage, "secret"), null, "manage token cannot verify as unsubscribe token");
  assert.equal(await readManageToken(unsub, "secret"), null, "unsubscribe token cannot verify as manage token");
});

await test("a tampered or re-signed token is rejected", async () => {
  const token = await createManageToken("booking-1", "secret");
  assert.equal(await readManageToken(`${token}x`, "secret"), null);
  assert.equal(await readManageToken(token, "other-secret"), null);
  // The signature belongs to that booking id and cannot be moved to another.
  const [, signature] = token.split(".");
  assert.equal(await readManageToken(`booking-2.${signature}`, "secret"), null);
  assert.equal(await readManageToken("nonsense", "secret"), null);
  assert.equal(await readManageToken("", "secret"), null);
});

await test("safeEqual compares correctly", () => {
  assert.equal(safeEqual("abc", "abc"), true);
  assert.equal(safeEqual("abc", "abd"), false);
  assert.equal(safeEqual("abc", "ab"), false);
  assert.equal(safeEqual(undefined, ""), true);
});

await test("booking references avoid ambiguous glyphs", () => {
  for (let index = 0; index < 200; index += 1) {
    const reference = bookingReference();
    assert.match(reference, /^PT-[ACDEFGHJKLMNPQRSTUVWXYZ2345679]{6}$/);
  }
});

// --- Rate-limit keys ----------------------------------------------------------

await test("an IPv6 client is keyed by its /64, however the address is written", () => {
  const key = "2001:db8:0:0::/64";
  assert.equal(rateLimitAddress("2001:0db8:0000:0000:0000:0000:0000:0001"), key, "full form");
  assert.equal(rateLimitAddress("2001:db8::1"), key, "compressed");
  assert.equal(rateLimitAddress("2001:DB8::FFFF:FFFF:FFFF:FFFE"), key, "upper case, far end of the same /64");
  assert.equal(rateLimitAddress("2001:db8:0:1::1"), "2001:db8:0:1::/64", "the next /64 is another client");
  assert.equal(rateLimitAddress("::1"), "0:0:0:0::/64");
});

await test("an IPv4 client keeps its own key, also when mapped into IPv6", () => {
  assert.equal(rateLimitAddress("203.0.113.41"), "203.0.113.41");
  assert.equal(rateLimitAddress("::ffff:203.0.113.41"), "203.0.113.41", "dotted IPv4-mapped");
  assert.equal(rateLimitAddress("::FFFF:CB00:7129"), "203.0.113.41", "hex IPv4-mapped");
  assert.notEqual(rateLimitAddress("::ffff:203.0.113.42"), rateLimitAddress("::ffff:203.0.113.41"), "not pooled as one /64");
  assert.equal(rateLimitAddress(null), "local");
  assert.equal(rateLimitAddress(""), "local");
  assert.equal(rateLimitAddress("not:an:address"), "not:an:address", "anything unreadable is keyed as it came");
});

// --- Stripe webhook signature ------------------------------------------------

const SECRET = "whsec_test_secret";

async function stripeSignature(payload, timestamp, secret = SECRET) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${payload}`));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

await test("a correctly signed webhook is accepted", async () => {
  const payload = JSON.stringify({ id: "evt_1", type: "checkout.session.completed" });
  const timestamp = Math.floor(Date.now() / 1000);
  const header = `t=${timestamp},v1=${await stripeSignature(payload, timestamp)}`;
  assert.equal(await verifyWebhook(payload, header, SECRET), true);
});

await test("any valid v1 signature is accepted during a webhook-secret rotation", async () => {
  const payload = JSON.stringify({ id: "evt_rotating", type: "checkout.session.completed" });
  const timestamp = Math.floor(Date.now() / 1000);
  const valid = await stripeSignature(payload, timestamp);
  const header = `t=${timestamp},v1=${valid},v1=${"0".repeat(64)}`;
  assert.equal(await verifyWebhook(payload, header, SECRET), true);
});

await test("a webhook signed with the wrong secret is rejected", async () => {
  const payload = JSON.stringify({ id: "evt_1" });
  const timestamp = Math.floor(Date.now() / 1000);
  const header = `t=${timestamp},v1=${await stripeSignature(payload, timestamp, "whsec_wrong")}`;
  assert.equal(await verifyWebhook(payload, header, SECRET), false);
});

await test("a tampered payload is rejected even with a valid signature", async () => {
  // The exact attack this guards: marking someone else's booking paid.
  const original = JSON.stringify({ id: "evt_1", amount: 100 });
  const timestamp = Math.floor(Date.now() / 1000);
  const header = `t=${timestamp},v1=${await stripeSignature(original, timestamp)}`;
  const tampered = JSON.stringify({ id: "evt_1", amount: 999999 });
  assert.equal(await verifyWebhook(tampered, header, SECRET), false);
});

await test("an old signature is rejected, so a captured request cannot be replayed", async () => {
  const payload = JSON.stringify({ id: "evt_1" });
  const stale = Math.floor(Date.now() / 1000) - 3600;
  const header = `t=${stale},v1=${await stripeSignature(payload, stale)}`;
  assert.equal(await verifyWebhook(payload, header, SECRET), false);
});

await test("malformed signature headers are rejected", async () => {
  const payload = "{}";
  for (const header of ["", "nonsense", "t=123", "v1=abc", "t=abc,v1=abc", null, undefined]) {
    assert.equal(await verifyWebhook(payload, header, SECRET), false, `accepted: ${header}`);
  }
});

await test("Stripe readiness refuses a test key in the live Worker", () => {
  const shared = { STRIPE_WEBHOOK_SECRET: "whsec_example" };
  assert.equal(
    stripeReady({ ...shared, STRIPE_SECRET_KEY: "rk_test_example", STRIPE_EXPECTED_MODE: "live" }),
    false
  );
  assert.equal(
    stripeReady({ ...shared, STRIPE_SECRET_KEY: "rk_live_example", STRIPE_EXPECTED_MODE: "live" }),
    true
  );
  // Restricted and standard keys alike.
  for (const kind of ["rk", "sk"]) {
    assert.equal(stripeMode({ ...shared, STRIPE_SECRET_KEY: `${kind}_test_example` }), "test");
    assert.equal(stripeMode({ ...shared, STRIPE_SECRET_KEY: `${kind}_live_example` }), "live");
  }
  assert.equal(stripeMode({ ...shared, STRIPE_SECRET_KEY: "something_else" }), "unknown");
});

await test("saved-card charging fails closed and every booking requires explicit consent", () => {
  assert.deepEqual(
    bookingPaymentProblem({ paymentRequired: true, stripeIsReady: false, paymentConsent: true }),
    {
      status: 503,
      message: "Payment isn’t available just now. Please try again in a few minutes, or message Inês."
    }
  );
  assert.equal(
    bookingPaymentProblem({
      paymentRequired: true,
      stripeIsReady: true,
      paymentConsent: false
    })?.status,
    400
  );
  assert.equal(
    bookingPaymentProblem({
      paymentRequired: true,
      stripeIsReady: true,
      paymentConsent: true
    }),
    null
  );
  assert.equal(
    bookingPaymentProblem({ paymentRequired: false, stripeIsReady: false, paymentConsent: false }),
    null
  );
});

await test("a completed setup session must match the held booking", () => {
  const booking = { stripe_session_id: "cs_test_setup" };
  const session = {
    id: "cs_test_setup",
    mode: "setup",
    status: "complete",
    setup_intent: "seti_test_saved",
    customer: "cus_test"
  };
  assert.equal(setupSessionProblem(session, booking), "");
  assert.equal(setupSessionProblem({ ...session, status: "open" }, booking), "card setup is not complete");
  assert.equal(setupSessionProblem({ ...session, id: "cs_other" }, booking), "session does not match");
  assert.equal(setupSessionProblem({ ...session, setup_intent: null }, booking), "setup intent is missing");
});

await test("card setup saves for off-session use and never creates a charge", async () => {
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url, options };
    return new Response(JSON.stringify({ id: "cs_test_setup", client_secret: "cs_test_secret_setup" }), {
      headers: { "Content-Type": "application/json" }
    });
  };

  try {
    await createCardSetupSession(
      { STRIPE_SECRET_KEY: "rk_test_example", STRIPE_UI_MODE: "embedded" },
      {
        booking: { id: "booking_setup", reference: "PT-SET123" },
        student: { session_version: 2, card_setup_version: 3 },
        customerEmail: "student@example.com",
        successUrl: "https://portuguesewithines.com/book/?card=saved",
        cancelUrl: "https://portuguesewithines.com/book/?cancelled=1"
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }

  const body = new URLSearchParams(request.options.body);
  assert.equal(body.get("mode"), "setup");
  assert.equal(body.get("metadata[session_version]"), "2");
  assert.equal(body.get("metadata[card_setup_version]"), "3");
  assert.equal(body.get("customer_creation"), "always");
  assert.equal(body.get("customer_email"), "student@example.com");
  assert.equal(body.has("customer"), false);
  // SetupIntents default to off_session; Checkout's setup_intent_data subset
  // does not accept a usage override.
  assert.equal(body.has("setup_intent_data[usage]"), false);
  assert.equal(body.has("line_items[0][price_data][unit_amount]"), false);
  assert.equal(request.options.headers["Idempotency-Key"], "ines:setup:booking_setup");
});

await test("an abandoned card setup is expired through Stripe's own endpoint", async () => {
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url, options };
    return Response.json({ id: "cs_test_abandoned", status: "expired" });
  };
  try {
    assert.equal((await expireCheckoutSession({ STRIPE_SECRET_KEY: "rk_test_example" }, "cs_test_abandoned")).status, "expired");
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(request.url, "https://api.stripe.com/v1/checkout/sessions/cs_test_abandoned/expire");
  assert.equal(request.options.method, "POST");
  assert.equal(request.options.headers["Stripe-Version"], "2026-08-26.dahlia");
});

await test("a paid Checkout Session must match the booking exactly", () => {
  const booking = { amount_cents: 2500, stripe_session_id: "cs_test_expected" };
  const session = {
    id: "cs_test_expected",
    mode: "payment",
    payment_status: "paid",
    payment_intent: "pi_test_paid",
    currency: "eur",
    amount_total: 2500
  };

  assert.equal(checkoutSessionProblem(session, booking), "");
  assert.equal(checkoutSessionProblem({ ...session, payment_status: "unpaid" }, booking), "payment is not paid");
  assert.equal(checkoutSessionProblem({ ...session, mode: "subscription" }, booking), "session is not a one-time payment");
  assert.equal(checkoutSessionProblem({ ...session, currency: "gbp" }, booking), "currency does not match");
  assert.equal(checkoutSessionProblem({ ...session, amount_total: 2000 }, booking), "amount does not match");
  assert.equal(checkoutSessionProblem({ ...session, id: "cs_test_other" }, booking), "session does not match");
  assert.equal(checkoutSessionProblem({ ...session, payment_intent: null }, booking), "payment intent is missing");
});

await test("Stripe requests pin the API version and identify this checkout integration", async () => {
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url, options };
    return new Response(JSON.stringify({ id: "cs_test_example", client_secret: "cs_test_secret_example" }), {
      headers: { "Content-Type": "application/json" }
    });
  };

  try {
    await createCheckoutSession(
      { STRIPE_SECRET_KEY: "rk_test_example", STRIPE_UI_MODE: "embedded" },
      {
        booking: { id: "booking_1", reference: "PT-ABC234" },
        lessonType: { id: "single", name: "Single lesson", duration_minutes: 60, price_cents: 2500 },
        successUrl: "https://portuguesewithines.com/book/?payment=return",
        cancelUrl: "https://portuguesewithines.com/book/?payment=cancelled",
        customerEmail: "student@example.com"
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(request.url, "https://api.stripe.com/v1/checkout/sessions");
  assert.equal(request.options.headers["Stripe-Version"], "2026-08-26.dahlia");
  assert.equal(request.options.headers["Idempotency-Key"], "ines:checkout:booking_1:initial");
  const body = new URLSearchParams(request.options.body);
  assert.match(body.get("integration_identifier"), /^portugues-com-a-ines-[a-z]{8}$/);
  assert.equal(body.get("ui_mode"), "embedded_page");
  assert.equal(body.get("return_url"), "https://portuguesewithines.com/book/?payment=return");
  assert.equal(body.has("success_url"), false);
  assert.equal(body.has("cancel_url"), false);
  assert.equal(body.get("payment_method_types[0]"), "card");
  assert.equal(body.get("adaptive_pricing[enabled]"), "false");
  assert.equal(body.has("transfer_data[destination]"), false);
  assert.equal(body.has("on_behalf_of"), false);
});

await test("an automatic charge is idempotent and only returns a succeeded PaymentIntent", async () => {
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url, options };
    return new Response(JSON.stringify({ id: "pi_test_paid", status: "succeeded" }), {
      headers: { "Content-Type": "application/json" }
    });
  };

  try {
    const intent = await chargeSavedCard(
      { STRIPE_SECRET_KEY: "rk_test_example" },
      {
        bookingId: "booking_2",
        customer: "cus_test",
        paymentMethod: "pm_test",
        amountCents: 2500,
        description: "60-minute lesson · PT-ABC234"
      }
    );
    assert.equal(intent.status, "succeeded");
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(request.url, "https://api.stripe.com/v1/payment_intents");
  assert.equal(request.options.headers["Idempotency-Key"], "ines:charge:booking_2:lesson");
  const body = new URLSearchParams(request.options.body);
  assert.equal(body.get("confirm"), "true");
  assert.equal(body.get("off_session"), "true");
  assert.equal(body.get("error_on_requires_action"), "true");
  assert.equal(body.get("payment_method_types[0]"), "card");
});

await test("a nonterminal automatic charge checks the same intent's current state before settling", async () => {
  const originalFetch = globalThis.fetch;
  const charge = () => chargeSavedCard(
    { STRIPE_SECRET_KEY: "rk_test_example" },
    {
      bookingId: "booking_3",
      customer: "cus_test",
      paymentMethod: "pm_test",
      amountCents: 2500,
      description: "60-minute lesson · PT-ABC234"
    }
  );
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ id: "pi_test_action", status: "requires_action" }), {
      headers: { "Content-Type": "application/json" }
    });

  try {
    await assert.rejects(
      charge(),
      (error) => /did not succeed \(requires_action\)/.test(error.message) && stripeProblemIsRetryable(error)
    );
    const requests = [];
    globalThis.fetch = async (url, options) => {
      requests.push({ url, options });
      return Response.json({ id: "pi_test_processing", status: options.method === "POST" ? "processing" : "succeeded" });
    };
    assert.equal((await charge()).status, "succeeded");
    assert.deepEqual(requests.map(({ url }) => url), [
      "https://api.stripe.com/v1/payment_intents",
      "https://api.stripe.com/v1/payment_intents/pi_test_processing"
    ], "a cached processing response is reconciled without another payment intent");
    assert.equal(requests.filter(({ options }) => options.method === "POST").length, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

await test("ambiguous Stripe failures retry the same idempotency key instead of opening a second payment", () => {
  assert.equal(stripeProblemIsRetryable(new TypeError("network failed")), true);
  assert.equal(stripeProblemIsRetryable(Object.assign(new Error("Stripe busy"), { stripeStatus: 503 })), true);
  assert.equal(stripeProblemIsRetryable(Object.assign(new Error("rate limited"), { stripeStatus: 429 })), true);
  assert.equal(stripeProblemIsRetryable(Object.assign(new Error("card declined"), { stripeStatus: 402 })), false);
});

await test("a key Stripe rejects (401, 403) is ours to put right: retried and logged, never a card decline or a refusal", async () => {
  const originalFetch = globalThis.fetch;
  const originalError = console.error;
  const logged = [];
  console.error = (...args) => logged.push(args);
  try {
    for (const [status, message] of [
      [401, "Invalid API Key provided: rk_live_****************abcd"],
      [403, "The provided key 'rk_live_****abcd' does not have the required permissions for this endpoint."]
    ]) {
      globalThis.fetch = async () => Response.json({ error: { message, type: "invalid_request_error" } }, { status });
      await assert.rejects(
        chargeSavedCard({ STRIPE_SECRET_KEY: "rk_live_example" }, {
          bookingId: `key-${status}`, customer: "cus_test", paymentMethod: "pm_test", amountCents: 2500
        }),
        // Retryable keeps the charge's processing claim, so the student is
        // never sent a pay-now link for a card nobody tried; not refused
        // keeps a refund waiting rather than giving the lesson back.
        (error) => error.stripeStatus === status && stripeProblemIsRetryable(error) && !stripeRefused(error)
      );
    }
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalError;
  }
  assert.deepEqual(logged, [["stripe-key-rejected", 401, "/payment_intents"], ["stripe-key-rejected", 403, "/payment_intents"]],
    "one tagged line per rejection, with no part of Stripe's message or the key");
});

await test("a refund is idempotent for one booking", async () => {
  const originalFetch = globalThis.fetch;
  let request;
  let requests = 0;
  globalThis.fetch = async (url, options) => {
    requests += 1;
    request = { url, options };
    return new Response(JSON.stringify({ id: "re_test_refund" }), {
      headers: { "Content-Type": "application/json" }
    });
  };

  try {
    for (const amountCents of [0, -1, 12.5, NaN, null]) {
      assert.throws(() => refundPayment(
        { STRIPE_SECRET_KEY: "rk_test_example" },
        { bookingId: "booking_4", paymentIntent: "pi_test_paid", amountCents }
      ), /positive whole number/);
    }
    assert.equal(requests, 0, "an invalid bounded refund must never reach Stripe as a full refund");
    await refundPayment(
      { STRIPE_SECRET_KEY: "rk_test_example" },
      { bookingId: "booking_4", paymentIntent: "pi_test_paid", amountCents: 2500 }
    );
    assert.equal(request.options.headers["Idempotency-Key"], "ines:refund:booking_4");
    // A refund that replaces one Stripe failed is a new request, never the
    // failed one's saved answer replayed.
    await refundPayment(
      { STRIPE_SECRET_KEY: "rk_test_example" },
      { bookingId: "booking_4", paymentIntent: "pi_test_paid", amountCents: 2500, generation: "re_failed" }
    );
    assert.equal(request.options.headers["Idempotency-Key"], "ines:refund:booking_4:re_failed");
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(request.url, "https://api.stripe.com/v1/refunds");
  const body = new URLSearchParams(request.options.body);
  assert.equal(body.get("payment_intent"), "pi_test_paid");
  assert.equal(body.get("amount"), "2500");
  assert.equal(body.get("generation"), null, "the generation names the key, never a Stripe parameter");
});

await test("Stripe redirects never receive the API key or open a second payment path", async () => {
  const originalFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async (url, options) => {
    requests += 1;
    assert.equal(new URL(url).origin, "https://api.stripe.com");
    assert.equal(options.redirect, "manual", "Workers must not forward Authorization to the redirect destination");
    return new Response(null, { status: 307, headers: { Location: "https://redirect.example.invalid/collect" } });
  };
  try {
    await assert.rejects(chargeSavedCard({ STRIPE_SECRET_KEY: "rk_test_example" }, {
      bookingId: "redirected-charge", customer: "cus_test", paymentMethod: "pm_test", amountCents: 2500
    }), (error) => error.stripeStatus === 307 && stripeProblemIsRetryable(error));
    await assert.rejects(retrieveCheckoutSession({ STRIPE_SECRET_KEY: "rk_test_example" }, "cs_test"), /Stripe returned 307/);
    assert.equal(requests, 2, "each API call stops at its original redirect response");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

// --- Password hashing --------------------------------------------------------

const [passwordHashA, passwordHashB] = await Promise.all([
  hashPassword("correct horse battery"),
  hashPassword("correct horse battery")
]);

await test("a password round-trips, and a wrong one does not", async () => {
  const [exact, wrongCase, empty] = await Promise.all([
    verifyPassword("correct horse battery", passwordHashA),
    verifyPassword("Correct horse battery", passwordHashA),
    verifyPassword("", passwordHashA)
  ]);
  assert.equal(exact, true);
  assert.equal(wrongCase, false);
  assert.equal(empty, false);
});

await test("every hash is salted, so identical passwords do not collide", async () => {
  assert.notEqual(passwordHashA, passwordHashB);
  assert.equal(await verifyPassword("correct horse battery", passwordHashB), true);
});

await test("no single PBKDF2 call exceeds the Workers cap of 100,000", () => {
  // The runtime refuses more than this per call, and Miniflare does not
  // enforce it — which is why the deployed Worker was the first thing to fail.
  const [, cost] = passwordHashA.split("$");
  const [rounds, iterations] = cost.split("x").map(Number);
  assert.ok(iterations <= 100000, `single-call iterations too high: ${iterations}`);
  assert.ok(rounds * iterations >= 200000, `work factor too low: ${rounds * iterations}`);
});

await test("a stored hash carries its own cost, so it survives a change of cost", async () => {
  // A single-round record from before chaining must still verify.
  const asSingleRound = passwordHashA.replace(/\$\d+x(\d+)\$/, "$$$1$$");
  assert.notEqual(asSingleRound, passwordHashA);
  // The rewritten record has a different work factor, so it must NOT verify —
  // proving the cost is read from the record rather than assumed.
  assert.equal(await verifyPassword("correct horse battery", asSingleRound), false);
});

await test("malformed hash records are rejected rather than throwing", async () => {
  for (const stored of ["", "nonsense", "pbkdf2$$$", "bcrypt$10$abc$def", "pbkdf2$0x0$YQ$YQ",
    "pbkdf2$1x1$!$AA", "pbkdf2$1x1$YQ$!", "pbkdf2$1x1$YQ$YQ", null, undefined]) {
    assert.equal(await verifyPassword("anything", stored), false, `accepted: ${stored}`);
  }
});

await test("password length is enforced", () => {
  assert.ok(passwordProblem("short"));
  assert.equal(passwordProblem("eight888"), null);
  assert.ok(passwordProblem("x".repeat(500)));
});

await test("a NIF is optional, pasted formats are tidied and the check digit catches typos", () => {
  for (const pasted of [" PT 123 456 789 ", "123.456.789", "123-456-789", "pt123456789", 123456789]) {
    assert.equal(normaliseNif(pasted), "123456789", `pasted: ${pasted}`);
  }
  assert.equal(normaliseNif(undefined), "");
  assert.equal(nifProblem(""), null, "none given is allowed");
  // Remainders 0 and 1 both give a check digit of 0.
  for (const valid of ["123456789", "130000000", "220000000"]) assert.equal(nifProblem(valid), null, `refused: ${valid}`);
  for (const typo of ["123456788", "132456789", "130000001", "012345678", "000000000"]) {
    assert.match(nifProblem(typo), /isn’t valid/, `accepted: ${typo}`);
  }
  for (const shape of ["12345678", "1234567890", "12345678a"]) assert.match(nifProblem(shape), /9 digits/, `accepted: ${shape}`);
});

// --- Google ID tokens --------------------------------------------------------

const CLIENT_ID = "1234.apps.googleusercontent.com";

const b64url = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const encodePart = (object) => b64url(new TextEncoder().encode(JSON.stringify(object)));

const googleKeyPair = await crypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
  true,
  ["sign", "verify"]
);
const publicJwk = await crypto.subtle.exportKey("jwk", googleKeyPair.publicKey);

// Stand in for Google's published keys, so no network is touched.
globalThis.fetch = async () =>
  new Response(JSON.stringify({ keys: [{ ...publicJwk, kid: "test-key", alg: "RS256", use: "sig" }] }), {
    headers: { "Content-Type": "application/json", "Cache-Control": "max-age=3600" }
  });

async function makeIdToken(overrides = {}, { signingKey = googleKeyPair.privateKey, kid = "test-key" } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const header = encodePart({ alg: "RS256", kid, typ: "JWT" });
  const payload = encodePart({
    iss: "https://accounts.google.com",
    aud: CLIENT_ID,
    sub: "10769150350006150715",
    email: "joana@example.com",
    email_verified: true,
    hd: "example.com",
    name: "Joana Ferreira",
    iat: now,
    exp: now + 3600,
    ...overrides
  });
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    signingKey,
    new TextEncoder().encode(`${header}.${payload}`)
  );
  return `${header}.${payload}.${b64url(signature)}`;
}

await test("a genuine Google ID token is accepted", async () => {
  const profile = await verifyGoogleIdToken(await makeIdToken(), CLIENT_ID);
  assert.equal(profile?.email, "joana@example.com");
  assert.equal(profile?.name, "Joana Ferreira");
  assert.equal(profile?.emailAuthoritative, true, "verified Workspace mail has Google authority");
  assert.equal((await verifyGoogleIdToken(await makeIdToken({ email: "joana@gmail.com", hd: undefined }), CLIENT_ID))?.emailAuthoritative, true);
  for (const hd of [undefined, null, "", " ", "bad/domain", "-invalid.example", ["example.com"]]) {
    const external = await verifyGoogleIdToken(await makeIdToken({ hd }), CLIENT_ID);
    assert.equal(external?.emailAuthoritative, false, "email_verified alone cannot prove a third-party mailbox's current owner");
  }
});

await test("a token minted for another app is rejected", async () => {
  // Without the audience check, any Google app's token would sign a person in.
  assert.equal(await verifyGoogleIdToken(await makeIdToken(), "9999.apps.googleusercontent.com"), null);
  assert.equal(await verifyGoogleIdToken(await makeIdToken({ aud: "someone-else" }), CLIENT_ID), null);
});

await test("a token from the wrong issuer is rejected", async () => {
  assert.equal(await verifyGoogleIdToken(await makeIdToken({ iss: "https://evil.example" }), CLIENT_ID), null);
});

await test("an expired token is rejected", async () => {
  const past = Math.floor(Date.now() / 1000) - 7200;
  assert.equal(await verifyGoogleIdToken(await makeIdToken({ iat: past, exp: past + 3600 }), CLIENT_ID), null);
  assert.equal(await verifyGoogleIdToken(await makeIdToken({ exp: Math.floor(Date.now() / 1000) }), CLIENT_ID), null);
});

await test("a token signed by someone else is rejected", async () => {
  const impostor = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"]
  );
  const forged = await makeIdToken({}, { signingKey: impostor.privateKey });
  assert.equal(await verifyGoogleIdToken(forged, CLIENT_ID), null);
});

await test("an unverified Google email is rejected", async () => {
  // Otherwise someone could claim an account belonging to an address they do
  // not control, simply by putting it on a Google profile.
  assert.equal(await verifyGoogleIdToken(await makeIdToken({ email_verified: false }), CLIENT_ID), null);
});

await test("an unsigned token is rejected", async () => {
  const now = Math.floor(Date.now() / 1000);
  const header = encodePart({ alg: "none", kid: "test-key" });
  const payload = encodePart({ iss: "https://accounts.google.com", aud: CLIENT_ID, email: "a@b.com", exp: now + 60 });
  assert.equal(await verifyGoogleIdToken(`${header}.${payload}.`, CLIENT_ID), null);
});

await test("an unknown Google key is refreshed once so a rotated key can sign in, then cooled down for 60s", async () => {
  resetGoogleKeysCache();
  const originalFetch = globalThis.fetch;
  let requests = 0;
  let servedKid = "test-key";
  globalThis.fetch = async (_url, options) => {
    requests += 1;
    assert.ok(options?.signal, "JWKS fetch carries a timeout signal");
    return Response.json({ keys: [{ ...publicJwk, kid: servedKid, alg: "RS256", use: "sig" }] });
  };
  try {
    // Prime cache with initial key.
    assert.equal((await verifyGoogleIdToken(await makeIdToken({}, { kid: "test-key" }), CLIENT_ID))?.email, "joana@example.com");
    assert.equal(requests, 1);

    // Rotated key triggers one forced refresh and succeeds.
    servedKid = "rotated-key";
    assert.equal((await verifyGoogleIdToken(await makeIdToken({}, { kid: "rotated-key" }), CLIENT_ID))?.email, "joana@example.com");
    assert.equal(requests, 2, "refreshes the cached key set on an unfamiliar signing key");

    // Repeated unknown kids inside the 60s cooldown do not refetch JWKS.
    assert.equal(await verifyGoogleIdToken(await makeIdToken({}, { kid: "not-a-real-key-1" }), CLIENT_ID), null);
    assert.equal(await verifyGoogleIdToken(await makeIdToken({}, { kid: "not-a-real-key-2" }), CLIENT_ID), null);
    assert.equal(requests, 2, "unknown-kid refetches are throttled during the 60s cooldown");

    // After 60s, a rotated key can refresh again.
    const realNow = Date.now;
    Date.now = () => realNow() + 61_000;
    try {
      servedKid = "rotated-key-2";
      assert.equal((await verifyGoogleIdToken(await makeIdToken({}, { kid: "rotated-key-2" }), CLIENT_ID))?.email, "joana@example.com");
      assert.equal(requests, 3, "allows another refresh after the 60s cooldown");
    } finally {
      Date.now = realNow;
    }
  } finally {
    globalThis.fetch = originalFetch;
    resetGoogleKeysCache();
  }
});

await test("malformed tokens are rejected", async () => {
  const header = encodePart({ alg: "RS256", kid: "test-key" });
  for (const token of ["", "a.b", "a.b.c", "not-a-token", null, undefined,
    `${encodePart(null)}.${encodePart({})}.x`, `${header}.${encodePart(null)}.x`,
    `${header}.${encodePart({})}.!`, await makeIdToken({ sub: null }), await makeIdToken({ exp: "tomorrow" })]) {
    assert.equal(await verifyGoogleIdToken(token, CLIENT_ID), null, `accepted: ${token}`);
  }
});


// --- Recurring bookings -----------------------------------------------------

await test("a weekly slot keeps its Porto wall-clock time across the autumn change", () => {
  // Portugal goes back to UTC+0 on 25 October 2026, in the middle of this run.
  // Adding 7x24 hours instead of stepping the date would hold the UTC instant
  // and so move every later lesson to 16:30 Porto — an hour earlier than the
  // student agreed to, for the rest of the term.
  const weeks = occurrenceInstants({ fromKey: "2026-10-22", minuteOfDay: 17 * 60 + 30, count: 3 });
  assert.deepEqual(
    weeks.map((week) => week.key),
    ["2026-10-22", "2026-10-29", "2026-11-05"]
  );
  // Before the change: 17:30 Porto is 16:30 UTC.
  assert.equal(weeks[0].startAt.toISOString(), "2026-10-22T16:30:00.000Z");
  // After it: still 17:30 Porto, now 17:30 UTC.
  assert.equal(weeks[1].startAt.toISOString(), "2026-10-29T17:30:00.000Z");
  assert.equal(weeks[2].startAt.toISOString(), "2026-11-05T17:30:00.000Z");
});

await test("the slot is read from the first lesson in Porto terms", () => {
  // 2026-09-09 is a Wednesday. 16:30 UTC is 17:30 Porto in summer time.
  const slot = slotOf("2026-09-09T16:30:00.000Z");
  assert.equal(slot.weekday, 3);
  assert.equal(slot.minuteOfDay, 17 * 60 + 30);
  assert.equal(slot.dateKey, "2026-09-09");
});

await test("a late-evening lesson is not pushed onto the next Porto day", () => {
  // 23:30 Porto on a Friday in summer is 22:30 UTC the same day.
  const slot = slotOf("2026-07-03T22:30:00.000Z");
  assert.equal(slot.dateKey, "2026-07-03");
  assert.equal(slot.weekday, 5);
  assert.equal(slot.minuteOfDay, 23 * 60 + 30);
});

await test("only the offered run lengths are accepted, and open-ended is distinct from invalid", () => {
  for (const weeks of SERIES_LENGTHS) assert.equal(normaliseWeeks(weeks), weeks);
  assert.equal(normaliseWeeks(null), null, "null is the open-ended choice");
  assert.equal(normaliseWeeks("open"), null);
  for (const bad of [1, 3, 5, 52, 0, -4, "many", {}]) {
    assert.equal(normaliseWeeks(bad), undefined, `accepted ${JSON.stringify(bad)}`);
  }
});

await test("rescheduling accepts either lesson location and otherwise keeps the current one", () => {
  assert.equal(normaliseLocation("online", "porto"), "online");
  assert.equal(normaliseLocation("porto", "online"), "porto");
  assert.equal(normaliseLocation(undefined, "porto"), "porto");
  assert.equal(normaliseLocation("elsewhere", "online"), "online");
});

await test("a bounded series stops asking for weeks once it has them all", () => {
  const series = { occurrences: 8, filled_to: "2026-10-28" };
  const now = new Date("2026-09-09T12:00:00.000Z");
  assert.equal(outstandingFor(series, { bookedCount: 8, now }), null);
  const partial = outstandingFor(series, { bookedCount: 5, now });
  assert.equal(partial.count, 3);
  // Resumes the week after the last one considered, never repeating it.
  assert.equal(partial.fromKey, "2026-11-04");
});

await test("an open-ended series is pulled forward to the horizon and no further", () => {
  const now = new Date("2026-09-09T12:00:00.000Z");
  const fresh = outstandingFor({ occurrences: null, filled_to: null }, { bookedCount: 0, now });
  assert.equal(fresh.fromKey, "2026-09-09");
  assert.ok(fresh.count > 0 && fresh.count <= 16);

  // Already filled beyond the horizon: nothing to do.
  const ahead = outstandingFor({ occurrences: null, filled_to: "2027-06-01" }, { bookedCount: 40, now });
  assert.equal(ahead, null);
  const thursday = outstandingFor({ occurrences: null, filled_to: "2026-09-03" }, { bookedCount: 1, now });
  const last = addDaysToKey(thursday.fromKey, (thursday.count - 1) * 7);
  assert.ok(last <= addDaysToKey(dateKey(now), 84), `offered ${last} beyond the twelve-week horizon`);
  const overdue = outstandingFor({ occurrences: null, filled_to: "2025-01-02" }, { bookedCount: 1, now });
  assert.equal(overdue.fromKey, "2026-09-10", "a long-paused sweep resumes at the next real weekly date");
  assert.ok(overdue.count >= 12, "old skipped dates must not consume the per-run limit");
});

await test("one calendar file carries every lesson, each under its own booking's UID", () => {
  const event = (id, day) => ({
    uid: calendarUid(id),
    sequence: 0,
    summary: "Lesson",
    description: "d",
    location: "Online",
    startsAt: `2026-09-${day}T16:30:00.000Z`,
    endsAt: `2026-09-${day}T17:30:00.000Z`,
    organiserName: "Inês",
    organiserEmail: "bookings@portuguesewithines.com",
    attendees: [{ name: "A", email: "a@example.com" }]
  });

  const ics = buildCalendarSeriesInvite({ method: "REQUEST", events: [event("a", "09"), event("b", "16")] });
  assert.equal(ics.split("BEGIN:VCALENDAR").length - 1, 1, "one calendar");
  assert.equal(ics.split("BEGIN:VEVENT").length - 1, 2, "two events");
  // Distinct UIDs are what let one week be moved later without duplicating it.
  assert.ok(ics.includes(`UID:${calendarUid("a")}`));
  assert.ok(ics.includes(`UID:${calendarUid("b")}`));
  assert.ok(ics.trimEnd().endsWith("END:VCALENDAR"));
});

function seriesEmailFixture() {
  const emailLog = [];
  const env = {
    EMAIL_DRY_RUN: "1",
    TEACHER_EMAIL: "ines@example.com",
    MAIL_SENDER_ADDRESS: "bookings@portuguesewithines.com",
    SITE_URL: "https://portuguesewithines.com",
    DB: {
      prepare(sql) {
        let values = [];
        return {
          bind(...next) {
            values = next;
            return this;
          },
          async run() {
            if (sql.startsWith("INSERT INTO email_log")) {
              emailLog.push({ bookingId: values[0], kind: values[1], recipient: values[2], dedupeKey: values[3],
                status: "pending", created_at: values[4], request_json: values[5], lifecycle_json: values[6] });
            }
            return { success: true, meta: { changes: 1 } };
          },
          async first() {
            return emailLog.find(row => row.dedupeKey === values[0]) ?? null;
          }
        };
      }
    }
  };

  const row = (id, startsAt, endsAt) => ({
    id,
    reference: `PT-${id.toUpperCase()}`,
    sequence: 0,
    student_name: "Ana Silva",
    student_email: "ana@example.com",
    student_phone: "",
    student_timezone: "Europe/Lisbon",
    location: "online",
    notes: "",
    starts_at: startsAt,
    ends_at: endsAt,
    payment_status: "not_required"
  });

  return {
    env,
    emailLog,
    rows: [
      row("one", "2026-09-03T16:30:00.000Z", "2026-09-03T17:30:00.000Z"),
      row("two", "2026-09-10T16:30:00.000Z", "2026-09-10T17:30:00.000Z"),
      row("three", "2026-09-17T16:30:00.000Z", "2026-09-17T17:30:00.000Z")
    ],
    lessonType: { name: "Single lesson", duration_minutes: 60, price_cents: 3000 },
    settings: {
      teacherName: "Inês Dias Baía",
      teacherEmail: "ines@example.com",
      replyToEmail: "ines@example.com",
      sameDayChangeFeeCents: 500,
      minimumNoticeHours: 14
    },
    manageUrls: {
      one: "https://portuguesewithines.com/book/?manage=one",
      two: "https://portuguesewithines.com/book/?manage=two",
      three: "https://portuguesewithines.com/book/?manage=three"
    }
  };
}

await test("direct calendar sync omits teacher attachments but preserves student invitations", async () => {
  const fixture = seriesEmailFixture();
  Object.assign(fixture.env, { GOOGLE_CALENDAR_ENABLED: "1", GOOGLE_CALENDAR_CLIENT_ID: "fixture", GOOGLE_CALENDAR_CLIENT_SECRET: "fixture", GOOGLE_CALENDAR_TOKEN_KEY: "aa".repeat(32) });
  for (const row of fixture.rows) Object.assign(row, { status: "confirmed", meeting_event_id: `event-${row.id}`, meeting_sequence: 0, meeting_url: "https://meet.google.com/abc-defg-hij" });
  const prepare = fixture.env.DB.prepare;
  fixture.env.DB.prepare = sql => {
    const statement = prepare(sql);
    const first = statement.first.bind(statement);
    let args = [];
    const bind = statement.bind.bind(statement);
    statement.bind = (...values) => { args = values; return bind(...values); };
    statement.first = async () => sql.includes("email_log") ? first() : sql.includes("google_calendar_connections")
      ? { calendar_id: "fixture@group.calendar.google.com", status: "active" }
      : fixture.rows.find(row => row.id === args[0]);
    return statement;
  };
  const logs = [];
  const originalLog = console.log;
  console.log = message => { try { logs.push(JSON.parse(message)); } catch { /* unrelated logs */ } };
  try {
    await notifySeries(fixture.env, { rows: fixture.rows, lessonType: fixture.lessonType,
      settings: fixture.settings, series: { id: "series-synced", occurrences: 3 }, manageUrls: fixture.manageUrls, skipped: [] });
  } finally { console.log = originalLog; }
  assert.equal(logs.find(row => row.kind === "teacher_series_booked").calendar, null);
  assert.equal(logs.find(row => row.kind === "student_series_booked").calendar, "REQUEST");
});

await test("a repeating booking sends one consolidated email to the client", async () => {
  const fixture = seriesEmailFixture();
  const originalLog = console.log;
  console.log = () => {};
  try {
    await notifySeries(fixture.env, {
      rows: fixture.rows,
      lessonType: fixture.lessonType,
      settings: fixture.settings,
      series: { id: "series-fixed", occurrences: 4 },
      manageUrls: fixture.manageUrls,
      skipped: []
    });
  } finally {
    console.log = originalLog;
  }

  assert.deepEqual(
    fixture.emailLog.map(({ kind, recipient }) => ({ kind, recipient })),
    [
      { kind: "student_series_booked", recipient: "ana@example.com" },
      { kind: "teacher_series_booked", recipient: "ines@example.com" }
    ]
  );

  // A provider redirect is a failed send; never forward its bearer key or
  // the student's email/calendar content to a redirect destination.
  const originalFetch = globalThis.fetch;
  const prepare = fixture.env.DB.prepare;
  const writes = [];
  let calls = 0;
  fixture.env.RESEND_API_KEY = "isolated-email-key";
  fixture.env.EMAIL_DRY_RUN = "0";
  fixture.env.DB.prepare = sql => { writes.push(sql); return prepare(sql); };
  globalThis.fetch = async (url, options) => {
    calls += 1;
    assert.equal(String(url), "https://api.resend.com/emails");
    assert.equal(options.redirect, "manual");
    return new Response(null, { status: 307, headers: { Location: "https://redirect.example.invalid/emails" } });
  };
  try {
    const result = await deliver(fixture.env, {
      to: "ana@example.com", subject: "Lesson", content: { heading: "Lesson", intro: "Hi" },
      dedupeKey: "isolated-provider-redirect", kind: "student_meeting_ready"
    });
    assert.deepEqual(result, { ok: false, error: "HTTP 307" });
    assert.equal(calls, 1, "redirect destinations are never requested");
    assert.ok(writes.some(sql => sql.startsWith("UPDATE email_log SET status = 'failed'")));
    globalThis.fetch = async () => Response.json({ id: "isolated-room-message" });
    const room = await deliver(fixture.env, {
      to: "ana@example.com", subject: "Lesson", content: { heading: "Lesson", intro: "Room https://meet.google.com/abc-defg-hij" },
      dedupeKey: "isolated-room-message", kind: "student_meeting_ready"
    });
    assert.deepEqual(room, { ok: true, id: "isolated-room-message", meetingUrls: ["https://meet.google.com/abc-defg-hij"] });
  } finally {
    globalThis.fetch = originalFetch;
    fixture.env.DB.prepare = prepare;
  }
});

// The student reads a run on the lesson's own clock, as the site shows it:
// theirs online, Porto's in Porto. Inês's copy stays on Porto's.
await test("a run's emails are on each reader's clock", async () => {
  for (const [location, studentFrom] of [["online", "from Thu 3 Sept, 09:30"], ["porto", "from Thu 3 Sept, 17:30"]]) {
    const fixture = seriesEmailFixture();
    for (const row of fixture.rows) Object.assign(row, { student_timezone: "America/Los_Angeles", location });
    const logs = [];
    const originalLog = console.log;
    console.log = message => { try { logs.push(JSON.parse(message)); } catch { /* unrelated logs */ } };
    try {
      await notifySeries(fixture.env, { rows: fixture.rows, lessonType: fixture.lessonType, settings: fixture.settings,
        series: { id: `series-clock-${location}`, occurrences: 3 }, manageUrls: fixture.manageUrls, skipped: [] });
    } finally { console.log = originalLog; }
    assert.ok(logs.find(row => row.kind === "student_series_booked")?.subject.endsWith(studentFrom), JSON.stringify(logs));
    assert.ok(logs.find(row => row.kind === "teacher_series_booked")?.subject.endsWith("from Thu 3 Sept, 17:30"), JSON.stringify(logs));
  }
});

await test("teacher notifications can pause without silencing the student", async () => {
  const fixture = seriesEmailFixture();
  fixture.env.TEACHER_NOTIFICATIONS_ENABLED = "0";
  const originalLog = console.log;
  console.log = () => {};
  try {
    await notifySeries(fixture.env, {
      rows: fixture.rows,
      lessonType: fixture.lessonType,
      settings: fixture.settings,
      series: { id: "series-paused-teacher", occurrences: 6 },
      manageUrls: fixture.manageUrls,
      skipped: []
    });
  } finally {
    console.log = originalLog;
  }

  assert.deepEqual(
    fixture.emailLog.map(({ kind, recipient }) => ({ kind, recipient })),
    [{ kind: "student_series_booked", recipient: "ana@example.com" }]
  );
});

await test("moving a recurring sequence sends one updated calendar to each enabled recipient", async () => {
  const fixture = seriesEmailFixture();
  fixture.rows.forEach((row, index) => { row.sequence = 2; row.payment_status = "scheduled"; row.amount_cents = index === 1 ? 1800 : 1500; });
  fixture.rows[2].payment_consent_version = "paid-by-hand";
  const originalLog = console.log;
  console.log = () => {};
  try {
    await notifySeries(fixture.env, {
      rows: fixture.rows,
      lessonType: fixture.lessonType,
      settings: fixture.settings,
      series: { id: "series-moved", occurrences: 4 },
      manageUrls: fixture.manageUrls,
      skipped: [],
      reason: "moved"
    });
  } finally {
    console.log = originalLog;
  }

  assert.deepEqual(
    fixture.emailLog.map(({ kind, recipient }) => ({ kind, recipient })),
    [
      { kind: "student_series_moved", recipient: "ana@example.com" },
      { kind: "teacher_series_moved", recipient: "ines@example.com" }
    ]
  );
  assert.ok(fixture.emailLog.every(({ dedupeKey }) => dedupeKey.endsWith(":2")));
  const message = JSON.parse(fixture.emailLog[0].request_json);
  // Each date is a lesson of its own, its date over its price and how that is paid.
  assert.match(message.text, /^Thursday 3 September, 17:30: €15 · charged to your saved card at the end of the lesson$/m);
  assert.match(message.text, /^Thursday 10 September, 17:30: €18 · charged to your saved card at the end of the lesson$/m);
  assert.match(message.text, /^Thursday 17 September, 17:30: €15 · paid$/m);
  assert.ok(!message.text.includes("€15 a lesson"), "different agreed prices and terms belong beside their own dates");
});

await test("automatic open-ended top-ups do not send another client email", async () => {
  const fixture = seriesEmailFixture();
  const originalLog = console.log;
  console.log = () => {};
  try {
    await notifySeries(fixture.env, {
      rows: [fixture.rows[0]],
      lessonType: fixture.lessonType,
      settings: fixture.settings,
      series: { id: "series-open", occurrences: null },
      manageUrls: fixture.manageUrls,
      skipped: [],
      reason: "extended"
    });
  } finally {
    console.log = originalLog;
  }

  assert.deepEqual(
    fixture.emailLog.map(({ kind, recipient }) => ({ kind, recipient })),
    [{ kind: "teacher_series_extended", recipient: "ines@example.com" }]
  );
});

// 13 November 2026, Dan: "do the less emails for Ines". While Google Calendar
// keeps her calendar, what she did herself and a run topped up on its own are
// already there; what a student does, and money, still reach her.
await test("with Google Calendar connected, Inês is emailed what students do, not what she did", async () => {
  const connected = () => {
    const fixture = seriesEmailFixture();
    Object.assign(fixture.env, { GOOGLE_CALENDAR_ENABLED: "1", GOOGLE_CALENDAR_CLIENT_ID: "fixture", GOOGLE_CALENDAR_CLIENT_SECRET: "fixture", GOOGLE_CALENDAR_TOKEN_KEY: "aa".repeat(32) });
    for (const row of fixture.rows) Object.assign(row, { status: "confirmed", meeting_event_id: `event-${row.id}`, meeting_sequence: 0, meeting_url: "https://meet.google.com/abc-defg-hij" });
    const prepare = fixture.env.DB.prepare;
    fixture.env.DB.prepare = sql => {
      const statement = prepare(sql);
      const first = statement.first.bind(statement);
      let args = [];
      const bind = statement.bind.bind(statement);
      statement.bind = (...values) => { args = values; return bind(...values); };
      statement.first = async () => sql.includes("email_log") ? first() : sql.includes("google_calendar_connections")
        ? { calendar_id: "fixture@group.calendar.google.com", status: "active" }
        : fixture.rows.find(row => row.id === args[0]) ?? null;
      return statement;
    };
    return fixture;
  };
  const kinds = fixture => fixture.emailLog.map(({ kind }) => kind).sort();
  const quietly = async run => {
    const originalLog = console.log;
    console.log = () => {};
    try { await run(); } finally { console.log = originalLog; }
  };
  const run = (fixture, options) => notifySeries(fixture.env, { rows: fixture.rows, lessonType: fixture.lessonType, settings: fixture.settings,
    series: { id: `series-${options.reason ?? "booked"}-${options.byTeacher ? "hers" : "theirs"}`, occurrences: null }, manageUrls: fixture.manageUrls, skipped: [], ...options });

  let fixture = connected();
  await quietly(() => run(fixture, { byTeacher: true }));
  assert.deepEqual(kinds(fixture), ["student_series_booked"], "her own weekly lessons");
  fixture = connected();
  await quietly(() => run(fixture, { reason: "extended" }));
  assert.deepEqual(kinds(fixture), [], "a run topped up on its own");
  fixture = connected();
  await quietly(() => run(fixture, { reason: "extended", skipped: [{ startAt: "2026-09-24T16:30:00.000Z" }] }));
  assert.deepEqual(kinds(fixture), ["teacher_series_extended"], "a top-up that left a week out still tells her");
  fixture = connected();
  await quietly(() => run(fixture, { reason: "moved" }));
  assert.deepEqual(kinds(fixture), ["student_series_moved", "teacher_series_moved"], "a student's move");

  const single = async (options, mutate = () => {}) => {
    const fixture = connected();
    const [row] = fixture.rows;
    mutate(row);
    await quietly(() => notify(fixture.env, { row, lessonType: fixture.lessonType, settings: fixture.settings,
      manageUrl: fixture.manageUrls.one, ...options }));
    return fixture;
  };
  assert.deepEqual(kinds(await single({ event: "cancelled", byTeacher: true }, row => Object.assign(row, { status: "cancelled", sequence: 1, meeting_sequence: 1 }))),
    ["student_cancelled"], "her own cancellation");
  assert.deepEqual(kinds(await single({ event: "cancelled" }, row => Object.assign(row, { status: "cancelled", sequence: 1, meeting_sequence: 1 }))),
    ["student_cancelled", "teacher_cancelled"], "a student's cancellation");
  assert.deepEqual(kinds(await single({ event: "cancelled", byTeacher: true }, row => Object.assign(row, { status: "cancelled", sequence: 1, meeting_sequence: 1, payment_status: "refunded", amount_cents: 3000 }))),
    ["student_cancelled", "teacher_cancelled"], "her cancellation that refunded a payment");
  assert.deepEqual(kinds(await single({ event: "rescheduled", byTeacher: true, previousStartsAt: "2026-09-02T16:30:00.000Z" })),
    ["student_rescheduled"], "her own move");

  // Put back: one email to the student, at the next SEQUENCE of the same event.
  fixture = await single({ event: "booked", byTeacher: true, restored: true }, row => Object.assign(row, { sequence: 2, meeting_sequence: 2 }));
  assert.deepEqual(kinds(fixture), ["student_booked"], "her lesson put back");
  const back = JSON.parse(fixture.emailLog[0].request_json);
  assert.equal(back.subject, "Your Portuguese lesson is back on · Thu 3 Sept, 17:30");
  assert.match(back.text, /Inês has put back the lesson she cancelled, just as it was\. An updated calendar invitation is attached\./);
  const ics = Buffer.from(back.attachments[0].content, "base64").toString();
  assert.ok(ics.includes("METHOD:REQUEST") && ics.includes("SEQUENCE:2") && ics.includes(`UID:${calendarUid("one")}`));
});

await test("a single invitation is unchanged by the series refactor", () => {
  const ics = buildCalendarInvite({
    method: "REQUEST",
    uid: calendarUid("solo"),
    sequence: 2,
    summary: "Lesson",
    description: "d",
    location: "Online",
    startsAt: "2026-09-09T16:30:00.000Z",
    endsAt: "2026-09-09T17:30:00.000Z",
    organiserName: "Inês",
    organiserEmail: "bookings@portuguesewithines.com",
    attendees: [{ name: "A", email: "a@example.com" }]
  });
  assert.equal(ics.split("BEGIN:VEVENT").length - 1, 1);
  assert.ok(ics.includes("SEQUENCE:2"));
  assert.ok(ics.includes("BEGIN:VALARM"));
  assert.ok(ics.startsWith("BEGIN:VCALENDAR"));
});

// --- Change policy ----------------------------------------------------------
//
// One 14-hour rule: inside the window a saved-card change costs EUR 5 and an
// older paid lesson locks. These pin the matrix down because every branch is
// customer-visible — a wrong `locked` either strands a student or lets a paid
// slot leak, and a wrong `feeApplies` or `refundOnCancel` is money.

await test("a paid lesson inside the 14-hour window is locked, with no refund path", () => {
  const row = { payment_status: "paid", starts_at: "2026-09-09T16:30:00.000Z" };
  const policy = changePolicy(row, new Date("2026-09-09T08:00:00.000Z"));
  assert.equal(policy.locked, true);
  assert.equal(policy.refundOnCancel, false);
});

await test("a paid lesson cancelled 14 hours or more ahead refunds and is not locked", () => {
  const row = { payment_status: "paid", starts_at: "2026-09-09T16:30:00.000Z" };
  // Midday Porto time on the 8th — 29.5 hours ahead.
  const policy = changePolicy(row, new Date("2026-09-08T11:00:00.000Z"));
  assert.equal(policy.locked, false);
  assert.equal(policy.refundOnCancel, true);
});

await test("exactly 14 hours ahead is free; any later is a EUR 5 change", () => {
  const row = { payment_status: "scheduled", starts_at: "2026-09-10T08:00:00.000Z" };
  const boundary = changePolicy(row, new Date("2026-09-09T18:00:00.000Z"));
  assert.equal(boundary.late, false);
  assert.equal(boundary.feeApplies, false);
  const justInside = changePolicy(row, new Date("2026-09-09T18:00:01.000Z"));
  assert.equal(justInside.late, true);
  assert.equal(justInside.feeApplies, true);
  assert.equal(justInside.locked, false);
  // The window follows the live notice setting rather than a second number.
  assert.equal(changePolicy(row, new Date("2026-09-09T08:00:00.000Z"), 24).feeApplies, false);
  assert.equal(changePolicy(row, new Date("2026-09-09T08:00:01.000Z"), 24).feeApplies, true);
});

await test("the evening before is inside the window, whatever the calendar day", () => {
  // 09:00 Porto lesson; 22:00 Porto the night before is 11 hours ahead.
  const row = { payment_status: "scheduled", payment_consent_version: PAYMENT_CONSENT_VERSION, starts_at: "2026-09-10T08:00:00.000Z" };
  assert.equal(changePolicy(row, new Date("2026-09-09T21:00:00.000Z")).feeApplies, true);
  // 22:30 Porto lesson; 08:00 Porto the same day is 14.5 hours ahead.
  const evening = { ...row, starts_at: "2026-09-10T21:30:00.000Z" };
  assert.equal(changePolicy(evening, new Date("2026-09-10T07:00:00.000Z")).feeApplies, false);
});

await test("a booking made under the lesson-day wording is never charged more than it agreed", () => {
  const legacy = { payment_status: "scheduled", payment_consent_version: "2026-09-01-after-lesson-v1", starts_at: "2026-09-10T08:00:00.000Z" };
  // 11 hours ahead but the day before: free under the wording they accepted.
  assert.equal(changePolicy(legacy, new Date("2026-09-09T21:00:00.000Z")).feeApplies, false);
  // On the day and inside 14 hours: both rules charge.
  assert.equal(changePolicy(legacy, new Date("2026-09-10T06:00:00.000Z")).feeApplies, true);
  // On the day but more than 14 hours ahead: the new rule is kinder.
  const evening = { ...legacy, starts_at: "2026-09-10T21:30:00.000Z" };
  assert.equal(changePolicy(evening, new Date("2026-09-10T06:00:00.000Z")).feeApplies, false);
  const overnight = { ...legacy, starts_at: "2026-09-10T22:30:00.000Z" };
  assert.equal(changePolicy(overnight, new Date("2026-09-10T23:15:00.000Z")).feeApplies, true, "the late fee still applies after Porto's midnight during the lesson");
});

await test("an unpaid booking is never locked and never refunded", () => {
  const row = { payment_status: "not_required", starts_at: "2026-09-09T16:30:00.000Z" };
  const sameDay = changePolicy(row, new Date("2026-09-09T08:00:00.000Z"));
  assert.equal(sameDay.locked, false);
  assert.equal(sameDay.refundOnCancel, false);
  const ahead = changePolicy(row, new Date("2026-09-01T08:00:00.000Z"));
  assert.equal(ahead.locked, false);
  assert.equal(ahead.refundOnCancel, false);
});

await test("a pending payment is not treated as paid", () => {
  const row = { payment_status: "pending", starts_at: "2026-09-09T16:30:00.000Z" };
  const policy = changePolicy(row, new Date("2026-09-09T08:00:00.000Z"));
  assert.equal(policy.paid, false);
  assert.equal(policy.locked, false);
});

await test("a scheduled saved-card lesson stays changeable inside the window", () => {
  const row = { payment_status: "scheduled", starts_at: "2026-09-09T16:30:00.000Z" };
  const onDay = changePolicy(row, new Date("2026-09-09T08:00:00.000Z"));
  assert.equal(onDay.locked, false);
  assert.equal(onDay.late, true);
  assert.equal(onDay.feeApplies, true);
  const ahead = changePolicy(row, new Date("2026-09-08T11:00:00.000Z"));
  assert.equal(ahead.locked, false);
  assert.equal(ahead.refundOnCancel, false);
});

await test("a lesson with payment due is not mistaken for an already-paid legacy lesson", () => {
  const row = { payment_status: "payment_due", starts_at: "2026-09-09T16:30:00.000Z" };
  assert.equal(changePolicy(row, new Date("2026-09-09T08:00:00.000Z")).locked, false);
});

await test("a lesson paid by hand never gets the late change fee, lock or Stripe refund", () => {
  const row = { payment_status: "not_required", payment_consent_version: PAID_BY_HAND_MARK, starts_at: "2026-09-09T16:30:00.000Z" };
  const inside = changePolicy(row, new Date("2026-09-09T08:00:00.000Z"));
  assert.deepEqual(
    { paid: inside.paid, paidByHand: inside.paidByHand, late: inside.late, feeApplies: inside.feeApplies, locked: inside.locked, refundOnCancel: inside.refundOnCancel },
    { paid: false, paidByHand: true, late: true, feeApplies: false, locked: false, refundOnCancel: false }
  );
  const ahead = changePolicy(row, new Date("2026-09-08T11:00:00.000Z"));
  assert.deepEqual(
    { paidByHand: ahead.paidByHand, late: ahead.late, feeApplies: ahead.feeApplies, locked: ahead.locked, refundOnCancel: ahead.refundOnCancel },
    { paidByHand: true, late: false, feeApplies: false, locked: false, refundOnCancel: false }
  );
  const plan = planSeriesCancellation(
    [row, { ...row, id: "later", starts_at: "2026-09-16T16:30:00.000Z" }],
    new Date("2026-09-09T08:00:00.000Z")
  );
  assert.equal(plan.kept.length, 1);
  assert.deepEqual(plan.cancellable.map(({ row: entry, refund }) => [entry.id, refund]), [["later", false]]);
});

await test("hand-paid lesson emails never quote the EUR 5 late fee and explain direct adjustment", async () => {
  const runNotify = async (options, mutate = () => {}) => {
    const fixture = seriesEmailFixture();
    const row = {
      ...fixture.rows[0],
      status: options.event === "cancelled" ? "cancelled" : "confirmed",
      payment_status: "not_required",
      payment_consent_version: PAID_BY_HAND_MARK,
      same_day_change: 0
    };
    mutate(row);
    const originalLog = console.log;
    console.log = () => {};
    try {
      await notify(fixture.env, {
        row,
        lessonType: fixture.lessonType,
        settings: fixture.settings,
        manageUrl: fixture.manageUrls.one,
        ...options
      });
    } finally {
      console.log = originalLog;
    }
    return Object.fromEntries(fixture.emailLog.map((entry) => [entry.kind, JSON.parse(entry.request_json)]));
  };

  const booked = await runNotify({ event: "booked", byTeacher: true });
  assert.doesNotMatch(booked.student_booked.text, /€5/);
  assert.match(booked.student_booked.text, /handles any adjustment directly/);

  const lateMove = await runNotify({ event: "rescheduled", previousStartsAt: "2026-09-03T16:30:00.000Z", lateChange: true });
  assert.doesNotMatch(lateMove.student_rescheduled.text, /€5/);
  assert.match(lateMove.student_rescheduled.text, /already paid.*handles any adjustment directly/i);
  assert.match(lateMove.teacher_rescheduled.subject, /^Late change —/);
  assert.doesNotMatch(lateMove.teacher_rescheduled.text, /€5|is due/);
  assert.match(lateMove.teacher_rescheduled.text, /paid by hand.*handle any adjustment directly/i);

  const earlyCancel = await runNotify({ event: "cancelled", lateChange: false });
  assert.doesNotMatch(earlyCancel.student_cancelled.text, /€5/);
  assert.match(earlyCancel.student_cancelled.text, /already paid directly.*handles any refund or adjustment directly/i);
  assert.match(earlyCancel.teacher_cancelled.subject, /^Cancellation —/);
  assert.match(earlyCancel.teacher_cancelled.text, /paid by hand.*handle any refund or adjustment directly/i);

  const lateCancel = await runNotify({ event: "cancelled", lateChange: true });
  assert.doesNotMatch(lateCancel.student_cancelled.text, /€5/);
  assert.match(lateCancel.student_cancelled.text, /less than 14 hours.*already paid directly.*handles any refund or adjustment directly/i);
  assert.match(lateCancel.teacher_cancelled.subject, /^Late cancellation —/);
  assert.doesNotMatch(lateCancel.teacher_cancelled.text, /€5|fee applies/);
  assert.match(lateCancel.teacher_cancelled.text, /paid by hand.*handle any refund or adjustment directly/i);
});

await test("a no-show replaces the lesson price with the dedicated no-show fee, independent of the late change fee", () => {
  const lessonType = { price_cents: 3500 };
  assert.deepEqual(
    lessonChargePlan({ attendance_status: "no_show", amount_cents: 3500 }, lessonType, { sameDayChangeFeeCents: 500, noShowFeeCents: 500 }),
    { noShow: true, amountCents: 500, purpose: "no-show" }
  );
  assert.deepEqual(
    lessonChargePlan({ attendance_status: "no_show", amount_cents: 3500 }, lessonType, { sameDayChangeFeeCents: 0, noShowFeeCents: 500 }),
    { noShow: true, amountCents: 500, purpose: "no-show" },
    "waiving the late change fee does not zero out no-show charges"
  );
  assert.deepEqual(
    lessonChargePlan({ attendance_status: "no_show", amount_cents: 3500 }, lessonType, { sameDayChangeFeeCents: 500, noShowFeeCents: 0 }),
    { noShow: true, amountCents: 0, purpose: "no-show" },
    "waiving the no-show fee settles a no-show at zero"
  );
  assert.deepEqual(
    lessonChargePlan({ attendance_status: "no_show", amount_cents: 3500 }, lessonType, { sameDayChangeFeeCents: 500 }),
    { noShow: true, amountCents: 500, purpose: "no-show" },
    "fallback keeps older callers working"
  );
  assert.deepEqual(
    lessonChargePlan({ attendance_status: "expected", amount_cents: 3500 }, lessonType, { sameDayChangeFeeCents: 500, noShowFeeCents: 500 }),
    { noShow: false, amountCents: 3500, purpose: "lesson" }
  );

  // Student email footer stays accurate when late change fee is €0 and no-show fee is €5.
  const booked = templates.studentBooked({
    first: "Ana", byTeacher: false, lesson: "60-minute lesson", lessonName: "60-minute lesson",
    place: "Online", reference: "PT-ZERO", when: "Thu 3 Sept, 17:30 · Porto time", shortWhen: "Thu 3 Sept, 17:30",
    price: "€25 · charged to your saved card at the end of the lesson", policy: "card",
    notice: "14 hours", fee: "", noShowFee: "€5", manageUrl: "https://portuguesewithines.com/book/?manage=tok"
  });
  assert.ok(booked.content.footer.some((line) => line.includes("A no-show costs €5")));
  assert.ok(!booked.content.footer.some((line) => line.includes("to move or cancel later")));
});

await test("a no-show can only be changed after the lesson starts and before its charge begins", () => {
  const row = {
    status: "confirmed",
    payment_status: "scheduled",
    starts_at: "2026-09-09T16:00:00.000Z",
    ends_at: "2026-09-09T17:00:00.000Z"
  };
  assert.match(noShowProblem(row, new Date("2026-09-09T15:59:59.000Z")), /starts/i);
  assert.equal(noShowProblem(row, new Date("2026-09-09T16:00:00.000Z")), "");
  assert.equal(noShowProblem(row, new Date("2026-09-09T16:59:59.000Z")), "", "open until the lesson ends");
  // Charged when it ends (2 November 2026, Dan), so the window closes then.
  assert.match(noShowProblem(row, new Date("2026-09-09T17:00:00.000Z")), /until the lesson ends/);
  assert.match(noShowProblem({ ...row, payment_status: "processing" }, new Date("2026-09-09T16:30:00.000Z")), /already started/i);
});

await test("bulk sequence cancellation keeps a lesson inside the window and refunds only paid future lessons", () => {
  const today = { id: "today", payment_status: "scheduled", starts_at: "2026-09-09T16:30:00.000Z" };
  const paid = { id: "paid", payment_status: "paid", starts_at: "2026-09-16T16:30:00.000Z" };
  const scheduled = { id: "scheduled", payment_status: "scheduled", starts_at: "2026-09-23T16:30:00.000Z" };
  const plan = planSeriesCancellation([today, paid, scheduled], new Date("2026-09-09T08:00:00.000Z"));

  assert.deepEqual(plan.kept.map((row) => row.id), ["today"]);
  assert.deepEqual(
    plan.cancellable.map(({ row, refund }) => [row.id, refund]),
    [["paid", true], ["scheduled", false]]
  );
});

await test("an unpaid or future saved-card lesson can change between ordinary lesson lengths", () => {
  const single = { id: "single", price_cents: 2500 };
  const long = { id: "long", price_cents: 3500 };
  for (const row of [{ payment_status: "not_required", amount_cents: null }, { payment_status: "scheduled", amount_cents: 2500 }]) {
    assert.equal(lessonTypeChangeProblem(row, single, long), "");
  }
});

await test("a paid lesson cannot silently change price", () => {
  const row = { payment_status: "paid", amount_cents: 2500 };
  const single = { id: "single", price_cents: 2500 };
  const long = { id: "long", price_cents: 3500 };
  assert.match(lessonTypeChangeProblem(row, single, long), /already paid/i);
  // Moving the same lesson type remains valid.
  assert.equal(lessonTypeChangeProblem(row, single, single), "");
});

await test("a lesson with payment due keeps the length used by its checkout", () => {
  const row = { payment_status: "payment_due", amount_cents: 2500 };
  const single = { id: "single", price_cents: 2500 };
  const long = { id: "long", price_cents: 3500 };
  assert.match(lessonTypeChangeProblem(row, single, long), /payment due/i);
});

await test("a trial cannot be converted into a standard lesson", () => {
  const row = { payment_status: "not_required", amount_cents: null };
  const trial = { id: "trial", price_cents: 2000 };
  const single = { id: "single", price_cents: 2500 };
  assert.match(lessonTypeChangeProblem(row, trial, single), /trial lesson/i);
});

await test("email amounts keep their cents and print whole euros bare, as the site does", () => {
  assert.equal(formatEuros(2500), "€25");
  assert.equal(formatEuros(500), "€5");
  assert.equal(formatEuros(2250), "€22.50");
  assert.equal(formatEuros(1999), "€19.99");
  assert.equal(formatEuros(3505), "€35.05");
});

await test("Meet email links are clickable, present in plain text, and reject other hosts", () => {
  const content = { heading: "Lesson", intro: "Hi", rows: [{ label: "Where", value: "Join Google Meet", url: "https://meet.google.com/abc-defg-hij" }], footer: "See you soon" };
  const valid = renderEmail(content);
  assert.match(valid.html, /href="https:\/\/meet.google.com\/abc-defg-hij"/);
  assert.match(valid.text, /https:\/\/meet.google.com\/abc-defg-hij/);
  const invalid = renderEmail({ ...content, rows: [{ ...content.rows[0], url: "https://meet.google.com.evil.invalid/abc-defg-hij", value: "<script>alert(1)</script>" }] });
  assert.ok(!invalid.html.includes('href="https://meet.google.com.evil'));
  assert.ok(!invalid.html.includes("<script>"));
  assert.ok(!invalid.text.includes("evil.invalid"));
  // A booking promotes a valid meeting once and keeps management available either way.
  const booked = meetingUrl => templates.studentBooked({ meetingUrl, first: "Ana", lesson: "60 minutes", place: "Online", price: "€25", manageUrl: "https://x.invalid/m" }).content;
  const online = booked(content.rows[0].url);
  assert.equal(online.action.url, content.rows[0].url);
  assert.equal(online.link.url, "https://x.invalid/m");
  assert.equal(renderEmail(online).text.split(content.rows[0].url).length, 2);
  assert.equal(booked("https://x.invalid/fake").action.url, "https://x.invalid/m");
  // The Meet mark sits only beside a real Meet link.
  assert.match(valid.html, /google-meet\.png/);
  assert.ok(!invalid.html.includes("google-meet.png"));
  // A run's date carries its link as a bullet, and the text part keeps the URL the send path looks for.
  const dated = renderEmail({ ...content, rows: [{ fact: "Thursday 3 September, 17:30", url: "https://meet.google.com/abc-defg-hij", link: "Join Google Meet" }] });
  assert.match(dated.text, /^Thursday 3 September, 17:30 · Join Google Meet: https:\/\/meet\.google\.com\/abc-defg-hij$/m);
  assert.match(dated.html, /href="https:\/\/meet.google.com\/abc-defg-hij"/);
});

await test("an email's time reads as its date, then its time and clock, without 'at'", () => {
  assert.deepEqual(splitWhen("Tuesday, 13 October 2026 at 17:00, Porto time"), { date: "Tuesday 13 October 2026", time: "17:00 · Porto time" });
  assert.deepEqual(splitWhen("Wednesday 14 October 2026 at 09:00"), { date: "Wednesday 14 October 2026", time: "09:00" });
  assert.deepEqual(splitWhen("Sometime soon"), { date: "Sometime soon", time: "" });
  const { html, text } = renderEmail({ heading: "Lesson", intro: "Hi", hero: "Tuesday, 13 October 2026 at 17:00, Porto time", rows: [], footer: "" });
  assert.ok(!/ at 17:00/.test(html) && !/ at 17:00/.test(text));
  assert.match(text, /Tuesday 13 October 2026\n17:00\nPorto time/);

  assert.ok(!html.includes("·") && html.indexOf("17:00") < html.indexOf("Porto time"));
  for (const [template, zone] of [[templates.homeworkSubmitted, "Porto time"], [templates.homeworkPublished, "Los Angeles time"], [templates.homeworkReturned, "GMT+5:30"]]) {
    const homework = renderEmail(template({ name: "Ana Silva", first: "Ana", when: `Tuesday, 13 October 2026 at 17:00, ${zone}`, url: "https://x.invalid/h" }).content);
    assert.ok(homework.text.includes(`Lesson: Tuesday 13 October 2026\n17:00\n${zone}`));
    assert.ok(homework.html.includes(`<br>17:00<br>${zone}`));
  }
  // The same layout with Inês's labelled fact, a one-line note and two facts at the foot (14 October 2026).
  const lesson = renderEmail({
    heading: "Lesson", intro: "Hi", hero: "Wednesday, 14 October 2026 at 12:00, Porto time",
    heroNote: { label: "Jessica’s time", value: "Wed 14 Oct, 04:00 · Los Angeles time" },
    rows: [], callout: "Refunded in full.",
    footer: ["Free to change or cancel until Wed 14 Oct, 19:00.", "After that, there’s a €5 late change fee."]
  });
  // The text part reads as it always did: the facts as sentences, the note on a line of its own.
  assert.match(lesson.text, /Free to change or cancel until Wed 14 Oct, 19:00\. After that, there’s a €5 late change fee\./);
  assert.match(lesson.text, /\nJessica’s time: Wed 14 Oct, 04:00\nLos Angeles time\n/);
  // One dab for the note and one per fact, the amount in coral, and the date the only panel.
  assert.equal(lesson.html.match(/dab-(blue|lavender|coral|ink)\.png/g).length, 3);
  assert.match(lesson.html, /color:#b43a26;white-space:nowrap">€5</);
  assert.equal(lesson.html.match(/class="pwi-panel"/g).length, 1);
  // A date, a time and its clock, and a number and its word never break inside.
  assert.ok(lesson.html.includes("Wed&nbsp;14&nbsp;Oct,&nbsp;19:00."));
  assert.ok(lesson.html.includes("14&nbsp;October&nbsp;2026"));
});

await test("transactional emails include dark mode and phone styles and render without missing values", () => {
  const lesson = { lesson: "60-minute lesson", lessonName: "60-minute lesson", place: "Online", reference: "PT-ONE", when: "Tuesday, 13 October 2026 at 17:00, Porto time", shortWhen: "Tue 13 Oct, 17:00" };
  const student = { name: "Ana Silva", email: "ana@example.invalid", phone: "", nif: "", notes: "" };
  const run = { oneOff: false, fixed: false, count: 2, skippedNote: "", repeats: { label: "Repeats", value: "Every week" }, lastShort: "Tue 20 Oct, 17:00",
    occurrences: [{ short: "Tue 13 Oct, 17:00", long: "Tuesday 13 October 2026 at 17:00", meetingUrl: "", online: true, place: "Online" }] };
  const money = { amount: "€5", noticeHours: 14, nif: "123456789", longWhen: "Tuesday, 13 October 2026 at 17:00", studentName: "Ana Silva" };
  const each = [
    templates.studentBooked({ ...lesson, first: "Ana", price: "€25", policy: "card", notice: "14 hours", fee: "€5", manageUrl: "https://x.invalid/m" }),
    templates.studentBooked({ ...lesson, first: "Ana", byTeacher: true, price: "€25", policy: "unpaid", notice: "14 hours", fee: "€5", lessonsUrl: "https://x.invalid/l", run }),
    templates.lessonBookedTeacher({ ...lesson, student, run, extended: true }),
    templates.lessonReminder({ ...lesson, first: "Ana", manageUrl: "https://x.invalid/m", cutoff: "Tue 13 Oct, 03:00", fee: "€5" }),
    templates.lessonReminder({ ...lesson, first: "Ana", linkOnly: true, meetingUrl: "https://meet.google.com/abc-defg-hij" }),
    templates.studentMoved({ ...lesson, first: "Ana", price: "€25", policy: "again", notice: "14 hours", fee: "€5" }),
    templates.lessonMovedTeacher({ ...lesson, student, notice: "14 hours", run }),
    templates.studentCancelled({ ...lesson, first: "Ana", byTeacher: true }),
    templates.lessonCancelledTeacher({ student, run: { count: "2 lessons", dates: "Tuesday 13 October 2026 at 17:00", kept: { count: 1, dates: "Tuesday 6 October 2026 at 17:00" } } }),
    templates.paymentReceipt({ ...lesson, ...money, first: "Ana", item: "fee" }),
    templates.paymentReceivedTeacher({ ...lesson, ...money, item: "fee" }),
    templates.paymentFailed({ ...lesson, ...money, first: "Ana", item: "no-show", payUrl: "https://x.invalid/p" }),
    templates.welcome({ first: "Ana", welcome: { url: "https://x.invalid/w", card: true }, book: true, card: true, free: false, rows: [] }),
    templates.signInLink({ first: "Ana", url: "https://x.invalid/s" }),
    templates.passwordReset({ first: "Ana", url: "https://x.invalid/r" }),
    templates.emailChangeConfirm({ first: "Ana", email: "new@example.invalid", url: "https://x.invalid/c" }),
    templates.emailChangeNotice({ first: "Ana", email: "new@example.invalid" }),
    templates.homeworkSubmitted({ name: "Ana Silva", url: "https://x.invalid/h" }),
    templates.calendarReconnectRequired({ url: "https://x.invalid/schedule/" })
  ];
  for (const { subject, content } of each) {
    const { html, text } = renderEmail(content);
    for (const part of [subject, html, text]) assert.doesNotMatch(part, /undefined|NaN|\[object Object\]|>null</, subject);
    assert.match(html, /<meta name="color-scheme" content="light dark">/);
    assert.match(html, /@media \(prefers-color-scheme:dark\)/);
    assert.match(html, /\[data-ogsc\] \.pwi-text/, "Outlook.com's dark mode is steered too");
    assert.match(html, /@media only screen and \(max-width:480px\)/);
    // Every text that sits on the card has an explicit colour, never an inherited one.
    assert.ok(!/<p class="[^"]*" style="(?![^"]*color:)/.test(html), subject);
  }
  // A lesson too close to cancel is still on, and the run's email says so.
  const stopped = renderEmail(templates.studentCancelled({ first: "Ana", run: { count: "2 lessons", zone: "Porto time", dates: "Tuesday 13 October 2026 at 17:00",
    kept: { count: 1, dates: "Tuesday 6 October 2026 at 17:00" } } }).content);
  assert.match(stopped.text, /removed from your calendar\. One lesson was too close to cancel and stays as it was\./);
  // The clock is named once, over the cancelled dates; the lesson still on follows on the same clock.
  assert.match(stopped.text, /\nCancelled\nPorto time\nTuesday 13 October, 17:00\n\nStill booked\nTuesday 6 October, 17:00\n/);
  // Her receipt automation reads these words: kept exactly. The VAT rows
  // follow the NIF, and the subject, heading and preheader are unchanged.
  const abroad = templates.paymentReceivedTeacher({ ...lesson, ...money, item: "lesson", online: true, livesIn: "Ireland", vat: receiptVat("online", "IE") });
  const abroadText = renderEmail(abroad.content).text;
  assert.match(abroadText, /^VAT: M44 · IVA – Regras específicas – artigo 6\.º$/m);
  assert.match(abroadText, /^Lives in: Ireland$/m);
  assert.match(abroadText, /^Receipt note: Prestação de ensino online a particular residente fora de Portugal \(Irlanda\)\./m);
  assert.match(abroadText, /^Check first: Lives in Ireland, in the EU, where VAT may be due\./m);
  assert.equal(abroad.content.heading, "A lesson was paid");
  const inPorto = renderEmail(templates.paymentReceivedTeacher({ ...lesson, ...money, item: "lesson", vat: receiptVat("porto", "IE") }).content).text;
  assert.match(inPorto, /^VAT: M07 · Isento artigo 9\.º do CIVA$/m);
  assert.doesNotMatch(inPorto, /Lives in|Receipt note|Check first/);
  const fee = templates.paymentReceivedTeacher({ ...lesson, ...money, item: "fee" });
  assert.equal(fee.subject, "Payment received — Ana Silva, €5 same-day fee");
  assert.equal(fee.content.heading, "A same-day fee was paid");
  assert.equal(fee.content.preheader, "Ana Silva · same-day fee · €5");
  assert.match(renderEmail(fee.content).text, /^NIF: 123456789$/m);
});

await test("a no-show still charging shows on Receipts at the no-show amount, not the lesson price", () => {
  const row = { id: "absent", reference: "PT-ABSENT", starts_at: "2026-10-01T09:00:00.000Z", ends_at: "2026-10-01T10:00:00.000Z", student_name: "Ana",
    student_email: "ana@example.invalid", student_nif: "", status: "confirmed", attendance_status: "no_show", payment_status: "scheduled",
    amount_cents: 2500, charged_cents: null, charge_request: null, same_day_fee_status: "not_required", duration_minutes: 60, price_cents: 2500 };
  const [line] = receiptLines([row], new Date("2026-10-02T00:00:00.000Z"), 500);
  assert.deepEqual([line.kind, line.state, line.amountCents], ["no-show", "charging", 500]);
  assert.equal(receiptLines([{ ...row, agreed_no_show_fee_cents: 500 }], new Date("2026-10-02"), 1500)[0].amountCents, 500);
  // Once claimed, the stored request's amount is the one it takes.
  assert.equal(receiptLines([{ ...row, payment_status: "processing", charge_request: JSON.stringify({ amountCents: 400 }) }], new Date("2026-10-02T00:00:00.000Z"), 500)[0].amountCents, 400);
});
await test("a receipt's VAT follows where the lesson was and where the student says they live", () => {
  // In Porto, or online for someone in Portugal or who hasn't said: her own exemption.
  for (const [place, livesIn] of [["porto", "US"], ["online", "PT"], ["online", ""], ["online", "pt"]]) {
    assert.deepEqual([receiptVat(place, livesIn).code, receiptVat(place, livesIn).reason, receiptVat(place, livesIn).note, receiptVat(place, livesIn).check], ["M07", "Isento artigo 9.º do CIVA", "", ""], `${place} ${livesIn}`);
  }
  // Online for someone living outside the EU: M44, the note she used on 14 September, nothing to check.
  const us = receiptVat("online", "US");
  assert.equal(us.code, "M44");
  assert.equal(us.reason, "IVA – Regras específicas – artigo 6.º");
  assert.match(us.note, /^Prestação de ensino online a particular residente fora de Portugal \(Estados Unidos\)\. IVA não devido em Portugal nos termos do artigo 6\.º, n\.º 9, alínea i\), do CIVA\.$/);
  assert.equal(us.check, "");
  assert.equal(receiptVat("online", "GB").check, "");
  // Elsewhere in the EU, and Monaco, VAT may be due there: she checks first.
  for (const eu of ["IE", "ES", "DE", "MC"]) assert.match(receiptVat("online", eu).check, /in the EU, where VAT may be due/, eu);
  // Places outside the EU's VAT area keep their own code and need no check.
  for (const outside of ["AX", "GP", "RE", "CH", "NO"]) assert.equal(receiptVat("online", outside).check, "", outside);
  assert.equal(normaliseCountry("Atlantis"), null);
  assert.equal(normaliseCountry(" ie "), "IE");

  // Each line carries it, and the year's paid lines split by where they are taxed.
  const lesson = { reference: "PT-1", starts_at: "2026-10-01T09:00:00.000Z", ends_at: "2026-10-01T10:00:00.000Z", student_name: "Adam",
    student_email: "adam@example.invalid", student_nif: "", status: "confirmed", payment_status: "paid", amount_cents: 2500, charged_cents: 2500,
    same_day_fee_status: "paid", same_day_fee_cents: 500, duration_minutes: 60, price_cents: 2500, lesson_type_id: "single" };
  const lines = receiptLines([
    { ...lesson, id: "abroad", location: "online", student_residence: "US" },
    { ...lesson, id: "porto", location: "porto", student_residence: "US", same_day_fee_status: "not_required" }
  ], new Date("2026-10-02T00:00:00.000Z"), 500);
  assert.deepEqual(lines.map((line) => [line.id, line.place, line.livesIn, line.livesInName, line.vatCode]), [
    ["abroad:fee", "online", "US", "United States", "M44"],
    ["abroad:lesson", "online", "US", "United States", "M44"],
    ["porto:lesson", "porto", "US", "United States", "M07"]
  ], "a late change fee takes its lesson's VAT");
  assert.deepEqual(yearTotals(lines), { portugalCents: 2500, abroadCents: 3000 });

  // The site offers exactly the countries the Worker accepts, or a student could choose one the booking refuses.
  const site = readFileSync(new URL("../../src/lib/countries.ts", import.meta.url), "utf8");
  const list = site.slice(site.indexOf("COUNTRY_CODES"), site.indexOf("];", site.indexOf("COUNTRY_CODES")));
  const offered = [...list.matchAll(/"([A-Z]{2})"/g)].map((match) => match[1]);
  assert.deepEqual(offered, COUNTRY_CODES);
});

await test("a welcome tells a weekly run as one line, its gaps and a changed lesson as their own, and says how many it leaves out", () => {
  const thursday = { weekday: 4, minuteOfDay: 17 * 60 }; // 17:00 in Porto
  // October 2026 plus overflow: day 36 is 5 November. Porto is an hour ahead of UTC until 25 October.
  const at = (day, hour = 16) => new Date(Date.UTC(2026, 9, day, hour)).toISOString();
  const base = { series_id: "run", series_weekday: thursday.weekday, series_minute: thursday.minuteOfDay, series_lesson_type: "single", series_occurrences: 6, series_status: "active", lesson_type_id: "single", duration_minutes: 60, amount_cents: 2000, payment_status: "not_required", location: "online" };
  const porto = { timezone: "Europe/Lisbon" };
  const lessons = [
    { ...base, starts_at: at(1) }, { ...base, starts_at: at(8) },
    // Moved off its slot, and lengthened: each reads as the lesson it now is, not as a gap.
    { ...base, starts_at: at(15, 18) },
    { ...base, starts_at: at(22), lesson_type_id: "long", duration_minutes: 90, amount_cents: 3000 },
    { ...base, starts_at: at(29, 17) },
    // 5 November has no lesson (her day off, or one she cancelled); the run goes on after it.
    { ...base, starts_at: at(43, 17) },
    { series_id: null, lesson_type_id: "trial", duration_minutes: 60, amount_cents: 2000, payment_status: "not_required", location: "porto", starts_at: at(5, 9) }
  ];
  // Their clock is said once, over the list; each lesson is when, then its facts.
  const [title, ...lines] = welcomeLessonLines(porto, lessons);
  assert.deepEqual(title, { title: "Lessons · Porto time" });
  assert.ok(lines.every((line) => line.lesson));
  assert.deepEqual(lines.map((line) => line.label), ["Every Thursday, 17:00", "Monday 5 October, 10:00", "Thursday 15 October, 19:00", "Thursday 22 October, 17:00"]);
  assert.deepEqual(lines[0].value.split("\n"), ["Online · 60 minutes · €20 a lesson", "From 1 October to 12 November", "No lesson on 5 November"]);
  assert.equal(lines[1].value, "Trial lesson · In Porto · 60 minutes · €20");
  assert.equal(lines[3].value, "Online · 90 minutes · €30", "a lesson that changed length shows its own price");
  const special = welcomeLessonLines(porto, [
    { ...base, starts_at: at(1), price_override: 1, amount_cents: 1250 },
    { ...base, starts_at: at(8) },
    { ...base, starts_at: at(15), price_override: 1, amount_cents: 0, payment_status: "free" },
    { ...base, starts_at: at(22) }
  ]).slice(1);
  assert.deepEqual(special.map(line => line.value), [
    "Online · 60 minutes · €12.50",
    "Online · 60 minutes · €20 a lesson\nFrom 8 October to 22 October",
    "Online · 60 minutes · Free"
  ], "a custom week has its own date and price and is never a gap or the whole run’s price");
  // Past the limit, the rest are counted, never silently dropped.
  const few = welcomeLessonLines(porto, lessons, 2);
  assert.equal(few.length, 4);
  assert.deepEqual(few[3], { fact: "2 more lessons are on the website" });
  assert.deepEqual(welcomeLessonLines(porto, []), [], "no lessons, no title");

  // A run with no end: one lengthened lesson is a lesson, not a second run; the run's price is the
  // one still open, not a lesson she marked paid by hand; a paid lesson says so; a stopped run does not "go on".
  const open = { ...base, series_occurrences: null };
  const endless = [
    { ...open, starts_at: at(15), amount_cents: 1800, payment_consent_version: "paid-by-hand" },
    { ...open, starts_at: at(22), lesson_type_id: "long", duration_minutes: 90, amount_cents: 3000, payment_status: "paid" },
    { ...open, starts_at: at(29, 17) }
  ];
  const goingOn = welcomeLessonLines(porto, endless).slice(1);
  assert.deepEqual(goingOn.map((line) => line.label), ["Every Thursday, 17:00", "Thursday 22 October, 17:00"]);
  // "Every" says it goes on; only an end is named.
  assert.deepEqual(goingOn[0].value.split("\n"), ["Online · 60 minutes · €20 a lesson", "From 15 October"]);
  assert.equal(goingOn[1].value, "Online · 90 minutes · €30 paid");
  const stopped = welcomeLessonLines(porto, endless.map((lesson) => ({ ...lesson, series_status: "ended" }))).slice(1);
  assert.equal(stopped[0].value.split("\n")[1], "From 15 October to 29 October");

  // On a clock whose summer time ends a week after Porto's, the week in between is its own hour:
  // a lesson of its own, not a gap in the weekly line around it.
  const newYork = welcomeLessonLines({ timezone: "America/New_York" }, [
    { ...base, starts_at: at(22) }, { ...base, starts_at: at(29, 17) }, { ...base, starts_at: at(36, 17) }
  ]);
  assert.deepEqual(newYork.map((line) => line.title ?? line.label), ["Lessons · New York time", "Every Thursday, 12:00", "Thursday 29 October, 13:00"]);
  assert.ok(newYork[1].value.startsWith("Online · 60 minutes · €20 a lesson\nFrom 22 October to 5 November"), newYork[1].value);

  // Two clocks (theirs online, Porto's in Porto): each line names its own, and the title names none.
  const twoClocks = welcomeLessonLines({ timezone: "America/New_York" }, [
    { ...base, series_id: null, starts_at: at(22) },
    { ...base, series_id: null, location: "porto", starts_at: at(23) }
  ]);
  assert.deepEqual(twoClocks.map((line) => line.title ?? line.label), ["Lessons", "Thursday 22 October, 12:00 · New York time", "Friday 23 October, 17:00 · Porto time"]);
});

await test("Stripe POST and GET requests attach a 10s AbortSignal timeout", async () => {
  const originalFetch = globalThis.fetch;
  const signals = [];
  globalThis.fetch = async (url, options) => {
    signals.push({ url: String(url), method: options?.method ?? "GET", hasSignal: options?.signal instanceof AbortSignal });
    return Response.json({ id: "ok_1", status: "complete", url: "https://checkout.stripe.com/ok" });
  };
  try {
    const stripeEnv = { STRIPE_SECRET_KEY: "rk_test_timeout_check" };
    await createCheckoutSession(stripeEnv, {
      booking: { id: "b1", reference: "PT-1" },
      lessonType: { id: "single", name: "Single", duration_minutes: 60, price_cents: 2500 },
      successUrl: "https://example.com/ok", cancelUrl: "https://example.com/cancel", customerEmail: "a@example.com"
    });
    await retrievePaymentIntent(stripeEnv, "pi_123");
    await retrieveCharge(stripeEnv, "ch_123");
    assert.equal(signals.length, 3);
    assert.ok(signals.every((entry) => entry.hasSignal), "both stripeRequest and stripeGet pass AbortSignal.timeout");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

await test("email retry backoff doubles from 5 minutes up to a 6-hour cap with an 8-attempt limit", () => {
  assert.equal(EMAIL_MAX_ATTEMPTS, 8);
  const minutes = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((attempt) => emailBackoffMs(attempt) / 60000);
  assert.deepEqual(minutes, [5, 10, 20, 40, 80, 160, 320, 360, 360]);
});

await test("receipts and VAT yearTotals exclude disputes and full refunds and net partial refunds", () => {
  const now = new Date("2026-10-31T12:00:00Z");
  const base = {
    lesson_type_id: "single", duration_minutes: 60, price_cents: 2500, amount_cents: 2500,
    charged_cents: 2500, status: "confirmed", attendance_status: "expected",
    starts_at: "2026-10-10T10:00:00.000Z", ends_at: "2026-10-10T11:00:00.000Z",
    student_name: "Ana", student_email: "ana@example.com", student_nif: "",
    location: "online", student_residence: "PT"
  };
  const lines = receiptLines([
    // Disputed lesson (Portugal) -> excluded from ready & yearTotals
    { ...base, id: "disp", reference: "PT-D1", payment_status: "disputed", stripe_payment_intent: "pi_d1" },
    // Lost dispute (abroad) -> excluded from ready & yearTotals
    { ...base, id: "lost", reference: "PT-D2", student_residence: "US", payment_status: "dispute_lost", stripe_payment_intent: "pi_d2" },
    // Partially refunded lesson (Portugal): €25 - €10 = €15 net ready
    { ...base, id: "part", reference: "PT-P1", payment_status: "paid", refunded_cents: 1000, stripe_payment_intent: "pi_p1" },
    // Fully refunded via refunded_cents (abroad) -> excluded
    { ...base, id: "full", reference: "PT-F1", student_residence: "GB", payment_status: "paid", refunded_cents: 2500, stripe_payment_intent: "pi_f1" },
    // Paid lesson (abroad) with a disputed fee and a partially refunded fee
    { ...base, id: "fee-disp", reference: "PT-FD", student_residence: "GB", payment_status: "paid", stripe_payment_intent: "pi_fd",
      same_day_fee_status: "disputed", same_day_fee_cents: 500, same_day_fee_payment_intent: "pi_fee_d" },
    { ...base, id: "fee-part", reference: "PT-FP", student_residence: "PT", payment_status: "refunded", refunded_cents: 2500, stripe_payment_intent: "pi_fp",
      same_day_fee_status: "paid", same_day_fee_cents: 500, same_day_fee_refunded_cents: 200, same_day_fee_payment_intent: "pi_fee_p" },
    { ...base, id: "fee-ref", reference: "PT-FR", student_residence: "PT", payment_status: "refunded", refunded_cents: 2500, stripe_payment_intent: "pi_fr",
      same_day_fee_status: "refunded", same_day_fee_cents: 500, same_day_fee_refunded_cents: 500, same_day_fee_payment_intent: "pi_fee_r" }
  ], now);
  const byId = Object.fromEntries(lines.map((line) => [line.id, line]));
  assert.deepEqual({ state: byId["disp:lesson"].state, ready: byId["disp:lesson"].ready }, { state: "disputed", ready: false });
  assert.deepEqual({ state: byId["lost:lesson"].state, ready: byId["lost:lesson"].ready }, { state: "disputed", ready: false });
  assert.deepEqual({ state: byId["part:lesson"].state, ready: byId["part:lesson"].ready, amountCents: byId["part:lesson"].amountCents }, { state: "paid", ready: true, amountCents: 1500 });
  assert.deepEqual({ state: byId["full:lesson"].state, ready: byId["full:lesson"].ready }, { state: "refunded", ready: false });
  assert.deepEqual({ state: byId["fee-disp:fee"].state, ready: byId["fee-disp:fee"].ready }, { state: "disputed", ready: false });
  assert.deepEqual({ state: byId["fee-part:fee"].state, ready: byId["fee-part:fee"].ready, amountCents: byId["fee-part:fee"].amountCents }, { state: "paid", ready: true, amountCents: 300 });
  assert.deepEqual({ state: byId["fee-ref:fee"].state, ready: byId["fee-ref:fee"].ready }, { state: "refunded", ready: false });
  // Portugal: 1500 (part lesson) + 300 (fee-part) = 1800; Abroad: 2500 (fee-disp lesson)
  assert.deepEqual(yearTotals(lines), { portugalCents: 1800, abroadCents: 2500 });
});

await test("buildCalendarFeed generates valid RFC 5545 PUBLISH feed with CRLF, 75-octet folding and no attendees", () => {
  const ics = buildCalendarFeed({
    calendarName: "Português com a Inês — Lessons",
    now: new Date("2026-10-01T08:00:00.000Z"),
    events: [
      {
        uid: calendarUid("abc-123"),
        sequence: 2,
        summary: "60-minute lesson — Inês (with accented português text that forces UTF-8 line folding safely)",
        description: "Line 1\nLine 2; semi, comma \\ slash",
        location: "https://meet.google.com/abc-defg-hij",
        startsAt: "2026-10-05T10:00:00.000Z",
        endsAt: "2026-10-05T11:00:00.000Z",
        organiserName: "Inês Dias Baía",
        organiserEmail: "bookings@portuguesewithines.com",
        url: "https://portuguesewithines.com/book/?manage=tok"
      }
    ]
  });
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n"));
  assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
  assert.ok(ics.includes("METHOD:PUBLISH\r\n"));
  assert.ok(ics.includes("X-WR-CALNAME:Português com a Inês — Lessons\r\n"));
  assert.ok(ics.includes("REFRESH-INTERVAL;VALUE=DURATION:PT1H\r\n"));
  assert.ok(ics.includes("UID:booking-abc-123@portuguesewithines.com\r\n"));
  assert.ok(ics.includes("SEQUENCE:2\r\n"));
  assert.ok(!ics.includes("ATTENDEE"), "subscription feeds omit ATTENDEE lines");
  for (const line of ics.split("\r\n")) {
    assert.ok(new TextEncoder().encode(line).length <= 75, `line exceeds 75 octets: ${line}`);
  }
});

await test("buildMonthlyStatement nets refunds, excludes disputes and waived items, and escapes HTML safely", () => {
  const now = new Date("2026-10-31T12:00:00.000Z");
  const base = {
    lesson_type_id: "single", duration_minutes: 60, price_cents: 2500, amount_cents: 2500,
    charged_cents: 2500, status: "confirmed", attendance_status: "expected",
    starts_at: "2026-10-10T10:00:00.000Z", ends_at: "2026-10-10T11:00:00.000Z",
    student_name: 'Ana <script>alert("xss")</script>', student_email: "ana@example.invalid",
    student_nif: "248899945", location: "online", student_residence: "PT"
  };
  const statement = buildMonthlyStatement({
    year: 2026,
    month: 10,
    student: { id: "s1", name: base.student_name, email: base.student_email, nif: "248899945", residence_country: "PT" },
    tutor: { name: "Inês Dias Baía", brand: "Português com a Inês", place: { currency: "EUR" }, contact: { whatsapp: "+351 963 161 134" } },
    settings: { teacherName: "Inês Dias Baía", noShowFeeCents: 500, contactEmail: "ines@example.invalid", portoAddress: "Rua das Flores 1, Porto" },
    now,
    rows: [
      { ...base, id: "paid-full", reference: "PT-A1", payment_status: "paid", stripe_payment_intent: "pi_1", refunded_cents: 0 },
      { ...base, id: "paid-partial", reference: "PT-A2", payment_status: "paid", stripe_payment_intent: "pi_2", refunded_cents: 1000 },
      { ...base, id: "refunded-full", reference: "PT-A3", payment_status: "refunded", stripe_payment_intent: "pi_3", refunded_cents: 2500 },
      { ...base, id: "disputed-row", reference: "PT-A4", payment_status: "disputed", stripe_payment_intent: "pi_4" },
      { ...base, id: "waived-row", reference: "PT-A5", payment_status: "waived", waived_at: "2026-10-12T10:00:00.000Z" }
    ]
  });
  assert.equal(statement.lines.length, 3, "excludes disputed and waived rows");
  assert.ok(!statement.lines.some((l) => l.bookingId === "disputed-row" || l.bookingId === "waived-row"));
  assert.deepEqual(statement.totals, {
    grossCents: 7500,
    refundedCents: 3500,
    netPaidCents: 4000,
    dueCents: 0,
    lessonCount: 2
  });
  const html = renderMonthlyStatementHtml(statement);
  assert.ok(html.includes("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;"), "escapes untrusted student name");
  assert.ok(!html.includes("<script>"), "contains zero raw script tags");
  assert.ok(html.includes("@media print"), "includes print layout rules");
});

await test("booking policy term helpers never tighten or increase fees on earlier bookings", () => {
  const highSettings = { minimumNoticeHours: 48, sameDayChangeFeeCents: 1500, noShowFeeCents: 2000 };
  const lowSettings = { minimumNoticeHours: 6, sameDayChangeFeeCents: 200, noShowFeeCents: 0 };
  const legacyRow = { notice_hours: null, agreed_same_day_fee_cents: null, agreed_no_show_fee_cents: null };
  const newRow = { notice_hours: 48, agreed_same_day_fee_cents: 1500, agreed_no_show_fee_cents: 2000 };

  assert.equal(bookingNoticeHours(legacyRow, highSettings), 14, "legacy booking stays capped at 14h");
  assert.equal(bookingSameDayFeeCents(legacyRow, highSettings), 500, "legacy booking stays capped at €5");
  assert.equal(bookingNoShowFeeCents(legacyRow, highSettings), 500, "legacy no-show stays capped at €5");

  assert.equal(bookingNoticeHours(legacyRow, lowSettings), 6, "lowering notice relaxes legacy bookings");
  assert.equal(bookingSameDayFeeCents(legacyRow, lowSettings), 200, "lowering fee relaxes legacy bookings");
  assert.equal(bookingNoShowFeeCents(legacyRow, lowSettings), 0, "zeroing fee relaxes legacy bookings");

  assert.equal(bookingNoticeHours(newRow, highSettings), 48, "new booking honors its agreed 48h notice");
  assert.equal(bookingSameDayFeeCents(newRow, highSettings), 1500, "new booking honors its agreed €15 fee");
  assert.equal(bookingNoShowFeeCents(newRow, highSettings), 2000, "new booking honors its agreed €20 no-show fee");
});

await test("new Pass 1A email templates render safely without unescaped HTML", () => {
  const rendered = [
    templates.paymentRefunded({ first: "<b>Ana</b>", amount: "€10", partial: true, item: "lesson", lesson: "60-minute lesson", lessonName: "60-minute lesson", shortWhen: "Tue 6 Oct, 10:00", reference: "PT-1", reason: "<img onerror=1>" }),
    templates.unpaidLessonFollowUp({ first: "Ana", amount: "€25", lesson: "60-minute lesson", lessonName: "60-minute lesson", shortWhen: "Tue 6 Oct, 10:00", reference: "PT-1", payUrl: "https://x.invalid/pay", cardUrl: "https://x.invalid/card" }),
    templates.waitlistSlotOpen({ first: "Ana", lessonName: "60-minute lesson", when: "Tuesday 6 October 2026 at 10:00, Porto time", url: "https://x.invalid/book", unsubscribeUrl: "https://x.invalid/unsub" }),
    templates.homeworkPublished({ first: "Ana", title: "No café", when: "Tuesday 6 October 2026 at 10:00, Porto time", url: "https://x.invalid/hw", hasSignInLink: true }),
    templates.homeworkReturned({ first: "Ana", title: "No café", when: "Tuesday 6 October 2026 at 10:00, Porto time", url: "https://x.invalid/hw", hasSignInLink: false }),
    templates.morningBriefing({ dateLabel: "Tuesday 6 October", lessons: [{ time: "10:00", studentName: "Ana", lessonName: "60-minute lesson", place: "Online", meetingUrl: "https://meet.google.com/abc-defg-hij", note: "Review ser/estar" }], scheduleUrl: "https://x.invalid/schedule" }),
    templates.mondayDigest({ weekLabel: "week of 5 October", lessons: [{ when: "Tue 6 Oct, 10:00", studentName: "Ana", lessonName: "60-minute lesson", place: "Online" }], declinedCount: 1, homeworkCount: 2, waitlistCount: 3, scheduleUrl: "https://x.invalid/schedule" })
  ];
  for (const tpl of rendered) {
    assert.ok(tpl.subject && tpl.content.heading);
    const out = renderEmail(tpl.content);
    assert.ok(out.html.includes("<!doctype html>") && out.text.length > 20);
    assert.ok(!out.html.includes("<b>Ana</b>") && !out.html.includes("<img onerror=1>"));
  }
});

await test("expression of the week is Monday-anchored in Porto time and is painted at a reminder's foot", () => {
  const items = [
    { id: "e1", expression: "Partir o coco a rir", meaningEn: "To laugh your head off", literalEn: "To crack the coconut laughing" },
    { id: "e2", expression: "Ficar a ver navios", meaningEn: "To be left empty-handed", literalEn: "To stay watching ships" },
    { id: "e3", expression: "Dar com a língua nos dentes", meaningEn: "To spill the beans", literalEn: "To hit your teeth with your tongue" }
  ];
  assert.equal(pickExpressionOfTheWeek([], new Date("2026-10-14T12:00:00Z"), "Europe/Lisbon"), null);

  // Sunday 18 Oct 2026 22:59 UTC is 23:59 WEST (still Sunday in Porto).
  // Sunday 18 Oct 2026 23:01 UTC is 00:01 WEST on Monday 19 Oct 2026 (next Porto week).
  const sunNight = new Date("2026-10-18T22:59:00Z");
  const monStart = new Date("2026-10-18T23:01:00Z");
  const friMid = new Date("2026-10-23T15:00:00Z");
  assert.equal(expressionWeekIndex(monStart, "Europe/Lisbon"), expressionWeekIndex(sunNight, "Europe/Lisbon") + 1);
  assert.equal(expressionWeekIndex(monStart, "Europe/Lisbon"), expressionWeekIndex(friMid, "Europe/Lisbon"));
  assert.equal(pickExpressionOfTheWeek(items, monStart, "Europe/Lisbon").id, pickExpressionOfTheWeek(items, friMid, "Europe/Lisbon").id);
  assert.notEqual(pickExpressionOfTheWeek(items, sunNight, "Europe/Lisbon").id, pickExpressionOfTheWeek(items, monStart, "Europe/Lisbon").id);

  // A reminder with an expression paints it in the HTML, readable on its blue where images are blocked, and says it in the plain text.
  const base = {
    first: "Ana", lessonName: "60-minute lesson", lesson: "60-minute lesson", place: "Online",
    reference: "PT-ONE", when: "Tuesday, 13 October 2026 at 17:00, Porto time", shortWhen: "Tue 13 Oct, 17:00",
    manageUrl: "https://x.invalid/m", cutoff: "Tue 13 Oct, 03:00", fee: "€5"
  };
  const withSignOff = renderEmail(templates.lessonReminder({
    ...base,
    expression: { expression: "Ficar a ver navios <script>", meaningEn: "To be left empty-handed", literalEn: "" }
  }).content);
  // Large in the hand, its words break only between them: two held together would not fit a small phone.
  assert.match(withSignOff.html, /lang="pt-PT">Ficar a ver navios &lt;script&gt;/);
  assert.match(withSignOff.html, /<td class="pwi-idiom" bgcolor="#203e82"[^>]*idiom\.gif[\s\S]*color:#fbf4e5[^>]*>To be left/);
  assert.ok(!withSignOff.html.includes("<script>"));
  assert.ok(!/<p class="[^"]*" style="(?![^"]*color:)/.test(withSignOff.html), "every paragraph has an explicit colour");
  assert.match(withSignOff.text, /\n\nFicar a ver navios <script>\nTo be left empty-handed\nportuguesewithines\.com$/);

  // Without expression (or linkOnly), no sign-off is rendered.
  const without = renderEmail(templates.lessonReminder({ ...base, expression: null }).content);
  assert.doesNotMatch(without.html, /lang="pt-PT"/);
  const linkOnly = renderEmail(templates.lessonReminder({
    ...base, linkOnly: true, meetingUrl: "https://meet.google.com/abc-defg-hij", expression: items[0]
  }).content);
  assert.doesNotMatch(linkOnly.html, /Partir o coco a rir/);
});

// --- Report -----------------------------------------------------------------

if (failures.length) {
  console.error(`\n${failures.length} failing:\n`);
  for (const failure of failures) console.error(`  ✗ ${failure}\n`);
  process.exit(1);
}

console.log(`${passed} booking tests passed.`);
