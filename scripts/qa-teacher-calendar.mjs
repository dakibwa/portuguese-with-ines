import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";

// All account and calendar endpoints are isolated fixtures. No provider writes.
const base = process.env.QA_BASE_URL;
if (!base) throw new Error("Supply QA_BASE_URL explicitly.");
const browser = await chromium.launch({ headless: true });
const teacher = {
  id: "teacher",
  name: "Inês",
  email: "teacher@example.invalid",
  phone: "",
  timezone: "Europe/Lisbon",
  role: "teacher",
};
const lesson = (id, name, start, location = "online", durationMinutes = 60) => ({
  id,
  reference: `TEST-${id}`,
  lesson_type_id: durationMinutes === 90 ? "long" : "single",
  lesson_name: `${durationMinutes} minutes`,
  student_name: name,
  student_email: `${id}@example.invalid`,
  student_phone: "",
  starts_at: start,
  ends_at: new Date(Date.parse(start) + durationMinutes * 60000).toISOString(),
  status: "confirmed",
  location,
  meeting_url: "https://meet.google.com/abc-defg-hij",
  notes: "",
  same_day_change: 0,
  same_day_fee_status: "not_required",
  reschedule_count: 0,
  payment_status: "scheduled",
  attendance_status: "expected",
});

async function fixture(width, options = {}) {
  const page = await browser.newPage({
    viewport: { width, height: 900 },
    hasTouch: width < 741,
    reducedMotion: "reduce",
  });
  await page.clock.setFixedTime(new Date("2026-09-07T10:15:00Z"));
  if (!options.signedOut) {
    await page.addInitScript(() =>
      localStorage.setItem("ines-student-session", "isolated-teacher-fixture"),
    );
  }
  const state = {
    rules: [
      { id: 1, weekday: 1, start_minute: 600, last_start_minute: 690 },
      { id: 2, weekday: 3, start_minute: 615, last_start_minute: 705 },
      // Keep the afternoon actions below inside this fixture's teaching range.
      { id: 3, weekday: 5, start_minute: 900, last_start_minute: 1110 },
    ],
    exceptions: [
      { id: 1, date: "2026-09-21", kind: "blocked", note: "Holiday" },
      {
        id: 2,
        date: "2026-09-21",
        kind: "blocked",
        start_minute: 600,
        end_minute: 660,
        note: "Short break",
      },
      // Lessons can start 18:00 and 18:30: extra hours 18:00–19:00.
      { id: 3, date: "2026-09-22", kind: "extra", start_minute: 1080, end_minute: 1110, note: "Extra hours" },
      { id: 4, date: "2026-09-21", kind: "blocked", note: "Duplicate day" },
      {
        id: 5,
        date: null,
        weekday: 1,
        kind: "blocked",
        start_minute: 750,
        end_minute: 810,
        note: "Lunch",
      },
    ],
    bookings: [
      {
        ...lesson("now", "Alex", "2026-09-07T10:00:00Z"),
        same_day_fee_cents: 300, same_day_fee_status: "paid", agreed_no_show_fee_cents: 250,
      },
      { ...lesson("next", "Sam", "2026-09-08T13:00:00Z", "porto", 90), amount_cents: 3500 },
    ],
    // Her students; Sam has two past lessons not marked paid, and Nora was set
    // up from a name alone and has no email yet.
    students: [
      { id: "sam", name: "Sam Known", email: "sam@example.invalid", phone: "+351 912 345 678", nif: "123456789", signedIn: false, hasCard: false, cardForAllLessons: false, nextLessonAt: "2026-09-10T16:00:00.000Z", upcoming: 1, unpaidUpcoming: 1, weekly: 0, hasLessons: true, lessonsTaught: 4, minutesTaught: 270, unpaidPast: 2, unpaidPastCents: 5000 },
      { id: "alex", name: "Alex", email: "alex@example.invalid", phone: "", signedIn: true, hasCard: true, cardForAllLessons: true, nextLessonAt: null, upcoming: 0, unpaidUpcoming: 0, weekly: 1, hasLessons: true, lessonsTaught: 6, minutesTaught: 360 },
      { id: "nora", name: "Nora Lima", email: "", phone: "", nif: "", signedIn: false, awaitingWelcome: true, hasCard: false, cardForAllLessons: false, nextLessonAt: null, upcoming: 0, unpaidUpcoming: 0, weekly: 0, hasLessons: false, lessonsTaught: 0, minutesTaught: 0, prices: { 60: 2200, 90: 3300 }, ownPrices: { 60: 2200 } },
    ],
    series: [],
    stretches: [],
    plans: {},
    writes: [],
    accountWrites: [],
    availabilityReads: [],
    account: { ...teacher },
    pendingEmail: "",
    errors: [],
    failHours: 0,
    onlineOnlyPeriods: [],
    onlineOnlyRevision: "0",
    failOnlineOnly: false,
    failDay: "",
    delay: 0,
    dayGate: null,
    nextId: 1000,
    failMove: 0,
    failCancel: 0,
    failBookings: false,
    failCreate: 0,
    conflictMoved: false,
    history: null,
    historyReads: 0,
    historyGate: null,
    failHistory: false,
    studentsReads: 0,
    studentsGate: null,
    studentsReply: options.studentsReply,
    dismissed: [],
    receiptReply: options.receiptReply,
  };
  page.on("pageerror", (error) => state.errors.push(error.message));
  await page.route("**/lesson-types", (route) => route.fulfill({
    json: { lessonTypes: [], postpay: false },
  }));
  await page.route("**/me/recurring-rates", (route) => route.fulfill({ json: { rates: {} } }));
  const availableTimes = route => {
    const url = new URL(route.request().url());
    const query = url.searchParams;
    const lessonType = query.get("lessonType");
    state.availabilityReads.push({ lessonType, path: url.pathname });
    const long = lessonType === "long";
    const date = "2026-09-30";
    const available = (query.get("from") ?? "") <= date && (query.get("to") ?? "") >= date;
    return route.fulfill({ json: {
      slotsByDate: available ? { [date]: [{
        startAt: long ? (state.conflictMoved ? "2026-09-30T17:30:00.000Z" : "2026-09-30T17:00:00.000Z") : "2026-09-30T16:00:00.000Z",
        endAt: long ? (state.conflictMoved ? "2026-09-30T19:00:00.000Z" : "2026-09-30T18:30:00.000Z") : "2026-09-30T17:00:00.000Z",
      }] } : {}, horizonDays: 56,
    } });
  };
  await page.route("**/availability?**", availableTimes);
  await page.route("**/auth/login", (route) => route.fulfill({
    json: { student: state.account, session: "isolated-teacher-fixture" },
  }));
  await page.route("**/auth/logout", (route) => route.fulfill({ json: { ok: true } }));
  await page.route("**/auth/forgot", route => {
    state.accountWrites.push({ path: "/auth/forgot", data: route.request().postDataJSON() });
    return route.fulfill({ json: { ok: true } });
  });
  await page.route("**/me/email", route => {
    const data = route.request().postDataJSON();
    state.accountWrites.push({ path: "/me/email", data, authorization: route.request().headers().authorization });
    state.pendingEmail = data.email;
    return route.fulfill({ json: { ok: true, pending: state.pendingEmail } });
  });
  await page.route("**/me/email/confirm", route => {
    state.accountWrites.push({ path: "/me/email/confirm", data: route.request().postDataJSON(), authorization: route.request().headers().authorization });
    state.account = { ...state.account, email: state.pendingEmail };
    return route.fulfill({ json: { student: state.account, session: "isolated-renewed-teacher-fixture" } });
  });
  await page.route("**/me/expressions", route => route.fulfill({ json: { expression: null, canPick: false, hasPublished: false, shuffleLabels: [] } }));
  await page.route("**/me/homework", route => route.fulfill({ json: { homework: [] } }));
  await page.route("**/me", (route) =>
    route.fulfill({
      json: {
        student: { ...state.account, role: options.student ? "student" : "teacher" },
        bookings: [],
        series: [],
      },
    }),
  );
  await page.route("**/admin/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const data = request.method() === "POST" ? request.postDataJSON() : null;
    const fail = (error) => route.fulfill({ status: 503, json: { error } });
    if (data) state.writes.push({ path, data });
    if (path === "/admin/needs-you/dismiss") {
      state.dismissed.push(data.key);
      return route.fulfill({ json: { ok: true, dismissed: state.dismissed } });
    }
    if (path === "/admin/lesson-availability") {
      assert.equal(request.headers().authorization, "Bearer isolated-teacher-fixture");
      return availableTimes(route);
    }
    if (path === "/admin/google-calendar") return route.fulfill({ json: { configured: false, connected: false, email: null, needsReconnect: false, pending: 0 } });
    if (path === "/admin/exceptions/stretch") {
      if (!data) return route.fulfill({ json: { stretches: state.stretches } });
      const { clash_action: action, ...run } = data;
      const booked = state.bookings.filter(({ starts_at: at }) => run.from_date <= at.slice(0, 10) && at.slice(0, 10) <= run.until_date)
        .map((entry) => ({ id: entry.id, studentName: entry.student_name, startsAt: entry.starts_at, endsAt: entry.ends_at }));
      if (action === "preview") return route.fulfill({ json: { preview: true, clashes: booked } });
      state.stretches.push({ ...run, id: "painted", days: (Date.parse(run.until_date) - Date.parse(run.from_date)) / 86400000 + 1 });
      return route.fulfill({ json: { ok: true, ...run, id: "painted", cancelled: [], kept: booked } });
    }
    if (path === "/admin/waitlist" && request.method() === "GET") return route.fulfill({ json: { entries: [] } });
    if (path === "/admin/settings" && request.method() === "GET") return route.fulfill({ json: { settings: {} } });
    if (path === "/admin/lesson-types" && request.method() === "GET") return route.fulfill({ json: { lessonTypes: [] } });
    if (path === "/admin/snippets" && request.method() === "GET") return route.fulfill({ json: { snippets: [], limit: 30 } });
    if (path === "/admin/series" && request.method() === "GET") {
      const studentFilter = new URL(request.url()).searchParams.get("student");
      const list = studentFilter ? state.series.filter((entry) => entry.studentId === studentFilter) : state.series;
      return route.fulfill({ json: { series: list } });
    }
    const seriesAction = path.match(/^\/admin\/series\/([^/]+)\/(pause|resume)$/);
    if (seriesAction && request.method() === "POST") {
      const target = state.series.find((entry) => entry.id === seriesAction[1]) ?? {
        id: seriesAction[1], studentId: "sam", lessonTypeId: "single", location: "porto",
        weekday: 2, minuteOfDay: 570, occurrences: null, status: "active", paused: false,
        pausedAt: null, pausedUntil: null, filledTo: null, createdAt: "2026-09-01T00:00:00.000Z",
        updatedAt: "2026-09-07T10:15:00.000Z", endedAt: null,
      };
      if (!state.series.includes(target)) state.series.push(target);
      if (seriesAction[2] === "pause") {
        target.paused = true;
        target.pausedAt = "2026-09-07T10:15:00.000Z";
        target.pausedUntil = data?.until ?? null;
        const cancelled = [];
        if (data?.cancel_upcoming) {
          const pool = state.history ?? state.bookings;
          for (const b of pool) {
            if (b.series_id === target.id && b.status === "confirmed") {
              b.status = "cancelled";
              b.cancelled_by = "teacher";
              cancelled.push({ id: b.id, reference: b.reference, startsAt: b.starts_at });
            }
          }
        }
        return route.fulfill({ json: { ok: true, series: target, cancelled, kept: [] } });
      }
      target.paused = false;
      target.pausedAt = null;
      target.pausedUntil = null;
      return route.fulfill({ json: { ok: true, series: target, filled: [{ id: "one" }, { id: "two" }], skipped: [] } });
    }
    if (path === "/admin/expressions" && request.method() === "GET") return route.fulfill({ json: { expressions: [{
      id: "original-1", expression: "Partir o coco a rir", meaningPt: "Rir muito.", meaningEn: "To split your sides laughing",
      literalEn: "To crack the coconut laughing", examples: ["Com aquela história, partimos o coco a rir."],
      notes: "", sourceUrl: "", tags: ["Humor"], imageUrl: "", imageAlt: "", published: 0, sortOrder: 0,
      createdAt: "2026-10-13T00:00:00.000Z", updatedAt: "2026-10-13T00:00:00.000Z",
    }], openToStudents: false } });
    if (path === "/admin/expression-translations" && request.method() === "GET") return route.fulfill({ json: { translations: [], pendingCount: 0 } });
    if (path === "/admin/availability") {
      if (data) {
        if (state.failHours-- > 0)
          return fail("Hours could not be saved. Try again.");
        await state.hoursHeld;
        state.rules = data.rules.map((rule, id) => ({
          id,
          weekday: rule.weekday,
          start_minute: rule.startMinute,
          last_start_minute: rule.lastStartMinute,
        }));
        return route.fulfill({ json: { ok: true, count: data.rules.length } });
      }
      return route.fulfill({
        json: {
          rules: state.rules,
          exceptions: state.exceptions,
          settings: { slotIntervalMinutes: 30, onlineOnlyPeriods: state.onlineOnlyPeriods, onlineOnlyRevision: state.onlineOnlyRevision },
        },
      });
    }
    if (path === "/admin/online-only") {
      if (state.failOnlineOnly) { state.failOnlineOnly = false; return fail("Online-only periods couldn’t be saved. Try again."); }
      assert.equal(data.expectedRevision, state.onlineOnlyRevision);
      state.onlineOnlyPeriods = data.periods;
      state.onlineOnlyRevision = String(Number(state.onlineOnlyRevision) + 1);
      return route.fulfill({ json: { ok: true, periods: state.onlineOnlyPeriods, revision: state.onlineOnlyRevision } });
    }
    if (path === "/admin/exceptions/day") {
      // Mirrors the Worker: a day off, hour blocks and extra hours replace only
      // their own rows, extra hours kept as the starts they give at 30 minutes.
      if (state.dayGate) await state.dayGate;
      if (state.delay)
        await new Promise((done) => setTimeout(done, state.delay));
      if (data.date === state.failDay) {
        state.failDay = "";
        return fail("The booking system is busy. Please try again.");
      }
      const oneOff = (row) =>
        row.date === data.date && row.weekday == null && row.kind === "blocked";
      const whole = (row) =>
        (row.start_minute == null || row.start_minute <= 0) &&
        (row.end_minute == null || row.end_minute >= 1440);
      const row = (start, end) => ({
        id: ++state.nextId,
        date: data.date,
        weekday: null,
        kind: "blocked",
        note: "",
        start_minute: start,
        end_minute: end,
      });
      if (data.dayOff === false)
        state.exceptions = state.exceptions.filter(
          (entry) => !(oneOff(entry) && whole(entry)),
        );
      if (
        data.dayOff === true &&
        !state.exceptions.some((entry) => oneOff(entry) && whole(entry))
      )
        state.exceptions.push(row(null, null));
      if (data.blocks)
        state.exceptions = [
          ...state.exceptions.filter((entry) => !oneOff(entry) || whole(entry)),
          ...data.blocks.map((block) =>
            row(block.startMinute, block.endMinute),
          ),
        ];
      if (data.extra)
        state.exceptions = [
          ...state.exceptions.filter((entry) => !(entry.date === data.date && entry.weekday == null && entry.kind === "extra")),
          ...data.extra.map((span) => ({
            ...row(span.startMinute, span.startMinute + (Math.ceil((span.endMinute - span.startMinute) / 30) - 1) * 30),
            kind: "extra", finish_minute: span.endMinute,
          })),
        ];
      return route.fulfill({
        json: {
          ok: true,
          exceptions: state.exceptions.filter(
            (entry) => entry.date === data.date && entry.weekday == null,
          ),
        },
      });
    }
    if (path === "/admin/bookings") {
      if (!data) {
        if (new URL(request.url()).searchParams.get("from") === "1970-01-01T00:00:00.000Z") {
          state.historyReads++;
          const gate = state.historyGate;
          if (gate) await gate;
          if (state.failHistory) return fail("Lesson history could not be loaded.");
          return route.fulfill({ json: { bookings: state.history ?? state.bookings } });
        }
        if (state.failBookings) return fail("Lessons could not be loaded.");
        return route.fulfill({ json: { bookings: state.bookings } });
      }
      if (state.failCreate > 0) {
        state.failCreate--;
        state.conflictMoved = true;
        return route.fulfill({ status: 409, json: { error: "That time has just been taken. Choose another time." } });
      }
      // Hers are marked as hers, and wait for the student's card.
      const owner = [state.added, ...state.students].find((entry) => entry?.id === data.studentId);
      // One already had is recorded, at the price she was shown.
      const past = Date.parse(data.startAt) <= Date.parse("2026-09-07T10:15:00Z");
      if (owner) Object.assign(owner, { hasLessons: true, ...(past ? {} : { nextLessonAt: data.startAt, upcoming: (owner.upcoming ?? 0) + 1 }) });
      state.bookings.push({
        ...lesson(`manual-${state.bookings.length}`, owner?.name ?? "Sam Known", data.startAt, data.location, data.lessonType === "long" ? 90 : data.lessonType === "trial" ? 30 : 60),
        student_id: owner?.id,
        payment_status: past ? "recorded" : "not_required",
        amount_cents: 2400,
        // Ticked "Already paid" as she adds it.
        ...(data.paid ? { payment_consent_version: "paid-by-hand" } : {}),
        ...(past ? { meeting_url: null } : {}),
        added_by_teacher: 1,
      });
      return route.fulfill({
        json: {
          booking: { reference: "TEST-manual" },
          // A student she has just set up isn't emailed until their welcome.
          emailed: !owner?.awaitingWelcome && !past,
          ...(data.repeat ? { series: { booked: 3, skipped: [{ key: "2026-10-01", startAt: "2026-10-01T16:00:00.000Z", reason: "Day off" }] } } : {}),
        },
      });
    }
    // Her students, for suggestions in the form and her list beneath it.
    if (path === "/admin/students" && data) {
      // Set up quietly: nothing is emailed until her welcome.
      const student = { id: `student-${++state.nextId}`, name: data.name, email: data.email, phone: data.phone, mark: data.mark, prices: data.prices, signedIn: false, awaitingWelcome: true, hasCard: false, cardForAllLessons: false, nextLessonAt: null, upcoming: 0, unpaidUpcoming: 0, weekly: 0, hasLessons: false };
      state.added = student;
      return route.fulfill({ status: 201, json: { student } });
    }
    // Her come-back email's words for dormant students.
    if (path === "/admin/dormant-email") return route.fulfill({ json: data ?? { subject: "It’s been a while!", message: "Book a lesson on my new website.\n\nInês" } });
    // Her WhatsApp invite: a sign-in link for her to send herself, nothing emailed.
    // Any link made for a student is listed as sent, as the Worker lists it.
    const linkSent = id => { const target = [state.added, ...state.students].find(entry => entry?.id === id); if (target) target.invitedAt = "2026-09-07T10:15:00.000Z"; };
    const invite = path.match(/^\/admin\/students\/([^/]+)\/invite-link$/);
    if (invite) {
      linkSent(invite[1]);
      return route.fulfill({ json: { url: `https://portuguesewithines.com/book/?signin=invite-${invite[1]}` } });
    }
    // Their welcome, details, price, dormant mark and come-back email: each answers as the Worker does.
    const studentRoute = path.match(/^\/admin\/students\/([^/]+)\/(welcome|details|prices|dormant|dormant-email)$/);
    if (studentRoute) {
      const target = [state.added, ...state.students].find((entry) => entry?.id === studentRoute[1]);
      if (!target) return fail("That student could not be found.");
      if (studentRoute[2] === "dormant") target.dormant = data.dormant;
      if (studentRoute[2] === "dormant-email") {
        target.dormantEmailedAt = "2026-09-07T10:15:00.000Z";
        return route.fulfill({ json: { ok: true, student: target } });
      }
      // Only the details she changed arrive, and only those are written.
      if (studentRoute[2] === "details") Object.assign(target, Object.fromEntries(["name", "email", "phone", "nif"].filter(key => key in data).map(key => [key, data[key]])));
      if (studentRoute[2] === "prices") {
        target.ownPrices = Object.fromEntries(Object.entries(data.prices).filter(([, cents]) => cents !== null));
        const sixty = target.ownPrices[60];
        target.prices = sixty !== undefined ? { 60: sixty, 90: target.ownPrices[90] ?? Math.round(sixty * 1.5) } : { ...target.ownPrices };
      }
      if (studentRoute[2] === "welcome") {
        target.awaitingWelcome = false;
        linkSent(target.id);
        return route.fulfill({ json: { ok: true, card: true } });
      }
      return route.fulfill({ json: { student: target, ...(studentRoute[2] === "prices" ? { updated: 1 } : {}) } });
    }
    if (path === "/admin/students") {
      state.studentsReads++;
      if (state.studentsReply !== undefined) return route.fulfill({ json: state.studentsReply });
      const json = structuredClone({ cardsAccepted: true, students: [...state.students, ...(state.added ? [state.added] : [])], dismissed: state.dismissed });
      const gate = state.studentsGate;
      state.studentsGate = null;
      if (gate) await gate;
      return route.fulfill({ json });
    }
    // Her receipts: as the Worker lists them, a ticked lesson is paid by hand.
    if (path === "/admin/receipts") {
      if (state.receiptReply !== undefined) return route.fulfill({ json: state.receiptReply });
      const month = new URL(request.url()).searchParams.get("month");
      const receipts = state.bookings.filter((entry) => entry.payment_consent_version === "paid-by-hand" && entry.starts_at.startsWith(month))
        .map((entry) => ({ id: `${entry.id}:lesson`, reference: entry.reference, lessonStartsAt: entry.starts_at, studentName: entry.student_name,
          studentId: entry.student_id, studentEmail: entry.student_email, nif: entry.student_nif ?? "", bookingId: entry.id, kind: "lesson", label: "60-minute lesson",
          amountCents: entry.amount_cents, method: "by hand", state: entry.payment_status === "refunded" ? "refunded" : "paid", ready: entry.payment_status !== "refunded", stripePaymentIntent: "" }));
      const ready = receipts.filter(line => line.ready);
      return route.fulfill({ json: { month, receipts,
        totals: { ready: ready.length, readyCents: ready.reduce((sum, line) => sum + line.amountCents, 0) } } });
    }
    // A payment approval link: the lessons she can tick, then the link.
    const cardLink = path.match(/^\/admin\/(bookings|students)\/([^/]+)\/card-link$/);
    if (cardLink) {
      if (data) {
        if (cardLink[1] === "students") linkSent(cardLink[2]);
        return route.fulfill({ json: { url: `${base}/book/?signin=qa-card-link&cardBooking=${data.bookingIds.join(",")}` } });
      }
      const unpaid = (id, startAt) => ({ id, reference: `TEST-${id}`, startAt, endAt: new Date(Date.parse(startAt) + 5400000).toISOString(), amountCents: 2500 });
      const opened = cardLink[1] === "bookings" ? cardLink[2] : "past-unpaid";
      return route.fulfill({ json: { lessons: [unpaid(opened, "2026-09-08T13:00:00.000Z"), unpaid("earlier-unpaid", "2026-09-01T13:00:00.000Z")] } });
    }
    const match = path.match(
      /^\/admin\/bookings\/([^/]+)\/(reschedule|change|cancel|restore|no-show|paid|price|refund-by-hand)$/,
    );
    if (match) {
      const booking = state.bookings.find((entry) => entry.id === match[1]);
      if (match[2] === "price") {
        booking.amount_cents = data.amountCents;
        if (!data.amountCents) booking.payment_status = "free";
        return route.fulfill({ json: { id: booking.id, amountCents: booking.amount_cents } });
      }
      if (match[2] === "paid") {
        booking.payment_consent_version = data.paid ? "paid-by-hand" : null;
        if (data.paid) booking.amount_cents ??= 2400;
        // As the Worker does: off the card while ticked, and back on it after.
        if (booking.payment_status !== "recorded") booking.payment_status = data.paid ? "not_required" : "scheduled";
      } else if (match[2] === "reschedule") {
        if (state.failMove-- > 0)
          return fail("That time is unavailable. Choose another time.");
        const duration =
          Date.parse(booking.ends_at) - Date.parse(booking.starts_at);
        Object.assign(booking, {
          starts_at: data.startAt,
          ends_at: new Date(Date.parse(data.startAt) + duration).toISOString(),
        });
      } else if (match[2] === "change") {
        // As the Worker answers her one change: every week from the one she
        // opened takes it, except a week the fixture says is in the way.
        if (state.failMove-- > 0) return fail("That time is unavailable. Choose another time.");
        const pool = state.history ?? state.bookings;
        const opened = pool.find((entry) => entry.id === match[1]);
        const lessons = data.following
          ? pool.filter((entry) => entry.series_id === opened.series_id && entry.status === "confirmed" && entry.starts_at >= opened.starts_at)
          : [opened];
        const shift = data.startAt ? Date.parse(data.startAt) - Date.parse(opened.starts_at) : 0;
        const changed = [];
        const kept = [];
        for (const entry of lessons) {
          if (state.inTheWay?.includes(entry.id)) {
            kept.push({ startsAt: entry.starts_at, reason: "it would run into another lesson" });
            continue;
          }
          const minutes = data.lessonType ? (data.lessonType === "long" ? 90 : 60) : (Date.parse(entry.ends_at) - Date.parse(entry.starts_at)) / 60000;
          const start = new Date(Date.parse(entry.starts_at) + shift).toISOString();
          Object.assign(entry, {
            starts_at: start, ends_at: new Date(Date.parse(start) + minutes * 60000).toISOString(),
            ...(data.location ? { location: data.location } : {}), ...(data.lessonType ? { lesson_type_id: data.lessonType } : {}),
          });
          changed.push(start);
        }
        // A lesson already had is corrected with nothing sent.
        return route.fulfill({ json: { changed, kept, emailed: Date.parse(opened.starts_at) > Date.parse("2026-09-07T10:15:00Z") } });
      } else if (match[2] === "cancel") {
        if (state.failCancel-- > 0) return fail("The booking system is busy. Please try again.");
        if (data.following) {
          const pool = state.history ?? state.bookings;
          const opened = pool.find((entry) => entry.id === match[1]);
          const lessons = pool
            .filter((entry) => entry.series_id === opened.series_id && entry.status === "confirmed" && entry.starts_at >= opened.starts_at)
            .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
          for (const entry of lessons) Object.assign(entry, { status: "cancelled", cancelled_by: "teacher" });
          return route.fulfill({ json: { cancelled: lessons.map(entry => entry.starts_at), kept: [], emailed: true } });
        }
        Object.assign(booking, { status: "cancelled", cancelled_by: "teacher" });
      } else if (match[2] === "restore") {
        Object.assign(booking, { status: "confirmed", cancelled_by: null });
        return route.fulfill({ json: { booking, emailed: true } });
      } else if (match[2] === "refund-by-hand") {
        booking.payment_status = "refunded";
      }
      else booking.attendance_status = data.noShow ? "no_show" : "expected";
      return route.fulfill({ json: { booking } });
    }
    // Their plan and notes, on the dashboard beside their lessons.
    const planMatch = path.match(/^\/admin\/students\/([^/]+)\/plan$/);
    if (planMatch && request.method() === "POST") {
      const id = planMatch[1];
      const planUpdatedAt = `2026-09-07T10:16:${String(++state.nextId % 60).padStart(2, "0")}.000Z`;
      state.plans[id] = { plan: data.plan ?? "", planUpdatedAt };
      return route.fulfill({ json: { plan: state.plans[id].plan, planUpdatedAt, lessons: [] } });
    }
    if (/^\/admin\/students\/[^/]+\/paintings$/.test(path)) return route.fulfill({ json: { paintings: [] } });
    const notesMatch = path.match(/^\/admin\/students\/([^/]+)\/notes$/);
    if (notesMatch) {
      const savedPlan = state.plans[notesMatch[1]] ?? { plan: "", planUpdatedAt: null };
      return route.fulfill({ json: { plan: savedPlan.plan, planUpdatedAt: savedPlan.planUpdatedAt, lessons: [] } });
    }
    state.errors.push(
      `Unexpected fixture request: ${request.method()} ${path}`,
    );
    return route.abort();
  });
  await page.goto(`${base}${options.entry ?? "/schedule/"}`, { waitUntil: "domcontentloaded" });
  if (!options.student && !options.signedOut)
    await page.locator("#teacher-week-title").waitFor();
  return { page, state };
}

const slot = (page, day, minute) =>
  page.locator(`[data-slot-day="${day}"][data-slot-minute="${minute}"]`);
const inspector = (page) => page.locator(".teacher-lesson-dialog--lesson");
async function showWeekEdit(page) {
  await page.getByRole("tab", { name: /^(Timetable|Today)/ }).click();
  const edit = page.getByRole("button", { name: "Edit hours", exact: true });
  const done = page.getByRole("button", { name: "Done", exact: true });
  await edit.or(done).first().waitFor();
  if (await edit.isVisible()) await edit.click();
  const oneWeek = page.getByRole("radio", { name: "One week", exact: true });
  if (!(await oneWeek.isChecked())) await oneWeek.locator("..").click();
}
async function showHours(page) {
  await page.getByRole("tab", { name: /^(Timetable|Today)/ }).click();
  const edit = page.getByRole("button", { name: "Edit hours", exact: true });
  const done = page.getByRole("button", { name: "Done", exact: true });
  await edit.or(done).first().waitFor();
  if (await edit.isVisible()) await edit.click();
  const everyWeek = page.getByRole("radio", { name: "Every week", exact: true });
  if (!(await everyWeek.isChecked())) await everyWeek.locator("..").click();
}
async function showLessons(page) {
  await page.getByRole("tab", { name: /^(Timetable|Today)/ }).click();
  const done = page.getByRole("button", { name: "Done", exact: true });
  if (await done.isVisible()) await done.click();
}
async function openStudentCard(page, name) {
  const master = page.locator(".teacher-students-master .teacher-master-row__button").filter({ hasText: name }).first();
  const profileBtn = page.getByRole("button", { name: `Open ${name}’s profile`, exact: true });
  await master.or(profileBtn).first().waitFor({ state: "visible" });
  if (await master.isVisible()) {
    await master.click();
  } else {
    if ((await profileBtn.getAttribute("aria-expanded")) !== "true") await profileBtn.click();
  }
  return studentRow(page, name);
}
// What she changed on a date. Each save also names that date's rows as her
// page last read them (`expectedIds`), which one check below follows.
const dayWrites = (state, date) =>
  state.writes
    .filter((entry) => entry.path === "/admin/exceptions/day")
    .map(({ data }) => Object.fromEntries(Object.entries(data).filter(([field]) => field !== "expectedIds")))
    .filter((entry) => !date || entry.date === date);
const dayRowsRead = (state) => state.writes.findLast((entry) => entry.path === "/admin/exceptions/day").data.expectedIds;
// A time pressed offers a choice at it: a lesson there, or its hours as time
// off or online only, their times set first. Nothing saves until she chooses.
const choiceAt = (page) => page.locator(".teacher-slot-menu");
async function takeOff(page, cell, { tap = false, kind = "Time off" } = {}) {
  if (tap) await cell.tap();
  else await cell.click();
  const item = choiceAt(page).getByRole("button", { name: kind, exact: true });
  if (tap) await item.tap();
  else await item.click();
  await expect(choiceAt(page)).toHaveCount(0);
}
async function dragDown(page, from, to) {
  const start = await from.boundingBox();
  const end = await to.boundingBox();
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, {
    steps: 8,
  });
  await page.mouse.up();
}
const studentRow = (page, name) => page.locator(".teacher-students .teacher-student")
  .filter({ has: page.getByRole("button", { name: `Open ${name}’s profile`, exact: true }) });
const noOverflow = async (page) =>
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
    "Calendar must fit the viewport",
  );

async function lessonLocation(page, name, location) {
  const block = page.getByRole("button", {
    name: new RegExp(`^${name},.*View lesson$`),
  });
  await expect(block.locator(".teacher-lesson-location")).toHaveText(location);
  await expect(block.locator(".teacher-lesson-location")).toBeVisible();
  const contentFits = await block.evaluate((node) => {
    const bounds = node.getBoundingClientRect();
    return [...node.children].every((child) => {
      const content = child.getBoundingClientRect();
      return (
        content.left >= bounds.left &&
        content.right <= bounds.right + 1 &&
        content.top >= bounds.top &&
        content.bottom <= bounds.bottom + 1 &&
        child.scrollWidth <= child.clientWidth + 1
      );
    });
  });
  assert.equal(
    contentFits,
    true,
    `${name}'s time, name and ${location} must fit in the lesson block`,
  );
}

const qaShard = process.env.QA_SHARD ?? "";
if (qaShard && !["1/2", "2/2"].includes(qaShard)) {
  throw new Error(`Unsupported QA_SHARD: ${qaShard}`);
}
const runPart = (part) => !qaShard || qaShard === `${part}/2`;

try {
  if (runPart(1)) {
  // Edit a price from the timetable panel or phone dialog. Cancelling
  // restores focus, and saving posts only this date at its displayed price.
  for (const width of [1280, 390]) {
    const { page, state } = await fixture(width);
    if (width === 390) await page.getByRole("button", { name: "Tuesday 8 September, show lessons" }).click();
    const sam = page.getByRole("button", { name: /^Sam,.*View lesson$/ });
    await sam.click();
    const details = inspector(page);
    const edit = details.getByRole("button", { name: "Change price for this lesson" });
    const field = details.getByLabel("Price for this lesson in euros");
    await edit.click();
    await expect(field).toBeFocused();
    await field.press("Escape");
    await expect(edit).toBeFocused();
    await edit.click();
    await expect(field).toHaveValue("35");
    await expect(details.getByRole("button", { name: "Save lesson price" })).toBeDisabled();
    await field.fill("17,50");
    await expect(details.getByRole("checkbox", { name: "Already paid" })).toBeDisabled();
    await noOverflow(page);
    await field.press("Enter");
    await expect(details).toHaveCount(0);
    assert.deepEqual(state.writes, [{ path: "/admin/bookings/next/price", data: {
      expectedPriceCents: 3500, amountCents: 1750, startAt: "2026-09-08T13:00:00Z", endAt: "2026-09-08T14:30:00.000Z",
    } }]);
    await sam.click();
    await expect(edit).toHaveText("€17.50");
    assert.deepEqual(state.errors, []);
    await page.close();
  }

  // Online only & time off from unified Edit hours -> One week (preserving
  // online-only overrides while keeping normal Timetable day headers clean),
  // with auto-save + 5-second Undo.
  for (const width of [1280, 390]) {
    const { page, state } = await fixture(width);
    // Normal Timetable view has zero noisy Day off / Online only switches in headers.
    await expect(page.getByRole("switch", { name: /Day off|Online only/ })).toHaveCount(0);
    await showWeekEdit(page);
    const note = page.locator(".teacher-week .teacher-save-state");
    if (width === 390) await page.getByRole("button", { name: /^Wednesday 9 September/ }).click();
    const online = page.getByRole("switch", { name: "Online only, Wednesday 9 September", exact: true });
    const off = page.getByRole("switch", { name: "Day off, Wednesday 9 September", exact: true });
    state.failOnlineOnly = true;
    await online.click();
    await expect(page.locator(".teacher-week").getByRole("alert")).toContainText("Wed 9 Sept was not changed.");
    await expect(online).toHaveAttribute("aria-checked", "false");
    await online.click();
    await expect(online).toHaveAttribute("aria-checked", "true");
    await expect(note).toHaveText("Wed 9 Sept is online only.");
    // 5-second Undo restores prior online-only state in one click.
    await page.locator(".teacher-hours-undo").click();
    await expect(online).toHaveAttribute("aria-checked", "false");
    await expect.poll(() => state.onlineOnlyPeriods).toEqual([]);
    await online.click();
    await expect(online).toHaveAttribute("aria-checked", "true");
    await expect(note).toHaveText("Wed 9 Sept is online only.");
    await expect.poll(() => state.onlineOnlyPeriods.map(({ fromDate, toDate, startMinute, endMinute }) => [fromDate, toDate, startMinute, endMinute]))
      .toEqual([["2026-09-09", "2026-09-09", 0, 1440]]);
    // Taking the day off takes its online label away; it is never both.
    await off.click();
    await expect(off).toHaveAttribute("aria-checked", "true");
    await expect(online).toHaveAttribute("aria-checked", "false");
    await expect.poll(() => state.onlineOnlyPeriods).toEqual([]);
    await expect.poll(() => dayWrites(state).at(-1)).toEqual({ date: "2026-09-09", dayOff: true });
    assert.deepEqual(dayRowsRead(state), [], "The date had nothing on it when her page read it");
    await online.click();
    await expect(online).toHaveAttribute("aria-checked", "true");
    await expect(off).toHaveAttribute("aria-checked", "false");
    await expect.poll(() => dayWrites(state).at(-1)).toEqual({ date: "2026-09-09", dayOff: false });
    // Her next save names the day off the last one made, so the Worker can
    // refuse a save made over a change from another device.
    assert.deepEqual(dayRowsRead(state), [state.nextId]);
    await online.click();
    await expect(note).toHaveText("Wed 9 Sept can be booked in Porto again.");
    await expect.poll(() => state.onlineOnlyPeriods).toEqual([]);
    // A label saved outside her usual timetable stays visible and can be reopened.
    await slot(page, 3, 630).click();
    const choice = choiceAt(page);
    await expect(choice.getByRole("button")).toHaveText(["Add a lesson here", "Time off", "Online only"]);
    await choice.getByLabel("From", { exact: true }).fill("20:15");
    await choice.getByLabel("Until", { exact: true }).fill("21:40");
    assert.deepEqual(state.onlineOnlyPeriods, [], "Setting the times alone saves nothing");
    await choice.getByRole("button", { name: "Online only", exact: true }).click();
    await expect(note).toHaveText("20:15–21:40 on Wed 9 Sept is online only.");
    await expect(slot(page, 3, 630)).toBeFocused();
    await expect.poll(() => state.onlineOnlyPeriods.map(({ startMinute, endMinute }) => [startMinute, endMinute])).toEqual([[1215, 1300]]);
    await expect(page.locator(".teacher-block-label", { hasText: "Online only 20:15–21:40" })).toBeVisible();
    // Pressed again it opens as the block it is, and can become time off instead.
    await slot(page, 3, 1230).click();
    await expect(choice.getByRole("button", { name: "Online only", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(choice.getByLabel("Until", { exact: true })).toHaveValue("21:40");
    await choice.getByRole("button", { name: "Time off", exact: true }).click();
    await expect(note).toHaveText("20:15–21:40 on Wed 9 Sept is off.");
    await expect.poll(() => state.onlineOnlyPeriods).toEqual([]);
    await expect.poll(() => dayWrites(state).at(-1)).toEqual({ date: "2026-09-09", blocks: [{ startMinute: 1215, endMinute: 1300 }] });
    await slot(page, 3, 1230).click();
    await choice.getByRole("button", { name: "Open again", exact: true }).click();
    await expect.poll(() => dayWrites(state).at(-1)).toEqual({ date: "2026-09-09", blocks: [] });
    // Extra hours on a date outside her weekly hours (Tuesdays have none):
    // lesson starts, washed as her weekly hours are and labelled.
    if (width === 390) await page.getByRole("button", { name: /^Tuesday 8 September/ }).click();
    await slot(page, 2, 960).click();
    await expect(choice.getByRole("button")).toHaveText(["Add a lesson here", "Time off", "Online only", "Extra hours"]);
    await choice.getByLabel("Until", { exact: true }).fill("18:00");
    await choice.getByRole("button", { name: "Extra hours", exact: true }).click();
    await expect.poll(() => dayWrites(state).at(-1)).toEqual({ date: "2026-09-08", extra: [{ startMinute: 960, endMinute: 1080 }] });
    await expect(note).toHaveText("Working hours 16:00–18:00 on Tue 8 Sept.");
    await expect(page.locator(".teacher-block-label", { hasText: "Extra hours 16:00–18:00" })).toBeVisible();
    for (const minute of [960, 1050]) await expect(slot(page, 2, minute)).toHaveClass(/is-available/);
    // Pressed again they open as their block, their starts in words, and go with Not working.
    await slot(page, 2, 1020).click();
    await expect(choice.getByRole("button", { name: "Extra hours", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(choice.locator(".teacher-slot-menu__starts")).toHaveText("Working hours 16:00–18:00");
    await choice.getByRole("button", { name: "Not working", exact: true }).click();
    await expect.poll(() => dayWrites(state).at(-1)).toEqual({ date: "2026-09-08", extra: [] });
    await expect(page.locator(".teacher-block-label", { hasText: "Extra hours" })).toHaveCount(0);
    await expect(slot(page, 2, 960)).not.toHaveClass(/is-available/);
    await noOverflow(page);
    assert.equal(state.bookings.length, 2, "Her existing lessons remain booked");
    assert.deepEqual(state.errors, []);
    await page.close();
  }

  const { page, state } = await fixture(1440);
  // Both lesson lengths retain visible location text through the week/day layout switch.
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    if (width <= 600)
      await page
        .getByRole("button", { name: "Monday 7 September, show lessons" })
        .click();
    await lessonLocation(page, "Alex", "Online");
    // An online lesson carries its call on the timetable, clear of its time.
    const meet = page.getByRole("link", { name: /^Join Google Meet with Alex,/ });
    await expect(meet).toBeVisible();
    await expect(meet).toHaveAttribute("href", "https://meet.google.com/abc-defg-hij");
    const time = await page
      .getByRole("button", { name: /^Alex,.*View lesson$/ })
      .locator(".teacher-lesson-time")
      .boundingBox();
    const pill = await meet.boundingBox();
    assert.ok(
      pill.y >= time.y + time.height || pill.x >= time.x + time.width,
      `Meet pill covers the lesson time at ${width}px`,
    );
    await expect(page.getByRole("link", { name: /^Join Google Meet with Sam,/ })).toHaveCount(0);
    if (width <= 600)
      await page
        .getByRole("button", { name: "Tuesday 8 September, show lessons" })
        .click();
    await lessonLocation(page, "Sam", "In Porto");
    await noOverflow(page);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  // Wide, the week stands at its full height: no lesson hides in an inner box.
  assert.equal(
    await page
      .locator(".teacher-timetable-scroll")
      .evaluate((box) => box.scrollHeight - box.clientHeight <= 1),
    true,
    "The desktop timetable must not scroll inside itself",
  );
  await showHours(page);
  await dragDown(page, slot(page, 1, 480), slot(page, 1, 540));
  for (const minute of [480, 510, 540])
    await expect(slot(page, 1, minute)).toHaveAttribute("aria-pressed", "true");
  await slot(page, 1, 510).click();
  await expect(slot(page, 1, 510)).toHaveAttribute("aria-pressed", "false");
  await slot(page, 1, 540).focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Space");
  await expect(slot(page, 1, 570)).toHaveAttribute("aria-pressed", "true");
  // Every week mode auto-saves after a short pause and offers 5-second Undo. A
  // slow machine saves more than once on the way, so the last one is waited for.
  await expect.poll(() => state.rules
    .filter((rule) => rule.weekday === 1)
    .map((rule) => [rule.start_minute, rule.last_start_minute]),
  ).toEqual([[480, 510], [540, 690]]);
  await page
    .locator(".teacher-week .teacher-save-state")
    .filter({ hasText: "Weekly hours saved." })
    .waitFor();
  assert.deepEqual(
    state.rules.find((rule) => rule.weekday === 3),
    { id: 2, weekday: 3, start_minute: 615, last_start_minute: 705 },
    "Another day's precise hours must survive painting",
  );
  // A failed auto-save keeps the edit on screen and retries via Try again; Undo puts it back.
  state.failHours = 1;
  await slot(page, 1, 510).click();
  await page
    .getByRole("alert")
    .filter({ hasText: "Hours could not be saved" })
    .waitFor();
  await expect(slot(page, 1, 510)).toHaveAttribute("aria-pressed", "true");
  await page.locator(".teacher-save-strip").getByRole("button", { name: "Try again", exact: true }).click();
  await page
    .locator(".teacher-week .teacher-save-state")
    .filter({ hasText: "Weekly hours saved." })
    .waitFor();
  await page.locator(".teacher-hours-undo").click();
  await expect(slot(page, 1, 510)).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".teacher-week .teacher-save-state")).toContainText("Weekly hours put back.");
  // Invalid exact hours surface an alert and never save until fixed.
  const writesBeforeInvalid = state.writes.length;
  await slot(page, 3, 600).click();
  await expect(page.getByLabel("Wednesday window 1, start time")).toHaveValue(
    "10:15",
  );
  await page.getByLabel("Wednesday window 1, finish time").fill("09:00");
  await expect(page.locator(".teacher-hours-invalid")).toBeVisible();
  await assert.rejects(
    () =>
      page.waitForRequest(
        (req) => new URL(req.url()).pathname.endsWith("/admin/availability") && req.method() !== "GET",
        { timeout: 600 },
      ),
    /Timeout/,
    "Invalid hours must not auto-save",
  );
  assert.equal(state.writes.length, writesBeforeInvalid, "Invalid hours must not auto-save");
  await page.getByLabel("Wednesday window 1, finish time").fill("11:45");
  await expect(page.locator(".teacher-hours-invalid")).toHaveCount(0);
  // Typed while the start is still saving, the finish is all there; and what she
  // types replaces a time wherever the caret is, as Safari leaves it, and however
  // soon after the press it comes.
  {
    const wednesday = () => state.rules.find((rule) => rule.weekday === 3);
    const type = async (which, digits, atOnce) => {
      const field = page.getByLabel(`Wednesday window 1, ${which} time`);
      await field.click();
      if (!atOnce) await field.evaluate((input) => input.setSelectionRange(3, 3));
      await page.keyboard.type(digits, { delay: atOnce ? 25 : 0 });
    };
    let letGo;
    state.hoursHeld = new Promise((resolve) => { letGo = resolve; });
    const saving = page.waitForRequest((req) => new URL(req.url()).pathname.endsWith("/admin/availability") && req.method() !== "GET");
    await type("start", "1045");
    await saving;
    await type("finish", "1230");
    state.hoursHeld = null;
    letGo();
    await expect.poll(() => [wednesday().start_minute, wednesday().last_start_minute]).toEqual([645, 750]);
    await type("start", "1015", true);
    await type("finish", "1145", true);
    await expect.poll(() => [wednesday().start_minute, wednesday().last_start_minute]).toEqual([615, 705]);
  }

  // Desktop lesson inspector sits non-modally beside Timetable without jumping the grid.
  await showLessons(page);
  const gridBeforeInspect = await page.locator(".teacher-timetable").boundingBox();
  await page.getByRole("button", { name: /^Alex,.*View lesson$/ }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const alexPanel = inspector(page);
  await expect(alexPanel).toBeVisible();
  const gridAfterInspect = await page.locator(".teacher-timetable").boundingBox();
  assert.ok(
    Math.abs(gridAfterInspect.x - gridBeforeInspect.x) <= 1 &&
      Math.abs(gridAfterInspect.width - gridBeforeInspect.width) <= 1,
    "Opening the desktop lesson inspector must not jump or resize the Timetable grid",
  );
  // 1-tap Email contact chip and Meet link sit right in the inspector.
  await expect(alexPanel.getByRole("link", { name: "Email", exact: true })).toHaveAttribute("href", "mailto:now@example.invalid");
  await expect(alexPanel.getByRole("link", { name: "Join Google Meet", exact: true })).toHaveAttribute("href", "https://meet.google.com/abc-defg-hij");
  await expect(alexPanel).toContainText("€3 late change fee paid");
  await alexPanel.getByRole("button", { name: "Mark no-show", exact: true }).click();
  await expect(
    alexPanel.getByRole("heading", { name: "Mark as a no-show?" }),
  ).toBeVisible();
  await expect(alexPanel).toContainText("charged only €2.50");
  await alexPanel.getByRole("button", { name: "Confirm no-show" }).click();
  await expect(alexPanel).toHaveCount(0);
  assert.equal(state.bookings[0].attendance_status, "no_show");

  // Drag-to-move a desktop lesson on Timetable shows a clean drop ghost and offers Undo.
  const samBtn = page.getByRole("button", { name: /^Sam,.*View lesson$/ });
  await slot(page, 3, 900).scrollIntoViewIfNeeded();
  const samBox = await samBtn.boundingBox();
  const targetBox = await slot(page, 3, 900).boundingBox();
  await page.mouse.move(samBox.x + samBox.width / 2, samBox.y + samBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(targetBox.x + targetBox.width / 2, targetBox.y + targetBox.height / 2, { steps: 10 });
  await expect(page.locator(".teacher-drop-ghost.is-valid")).toBeVisible();
  await page.mouse.up();
  const movedBanner = page.locator(".teacher-workspace > .teacher-inline-success");
  await expect(movedBanner).toContainText("Moved Sam to Wed 9 Sept, 15:00");
  await expect.poll(() => state.bookings[1].starts_at).toBe("2026-09-09T14:00:00.000Z");
  await movedBanner.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(movedBanner).toContainText("Moved Sam back to Tue 8 Sept, 14:00");
  await expect.poll(() => state.bookings[1].starts_at).toBe("2026-09-08T13:00:00.000Z");

  const sam = page.getByRole("button", { name: /^Sam,.*View lesson$/ });
  await sam.click();
  const samPanel = inspector(page);
  await expect(samPanel.getByRole("link", { name: "Join Google Meet", exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(samPanel).toHaveCount(0);
  await sam.click();
  // Before the lesson starts the control is there, closed, with when it opens.
  await expect(
    samPanel.getByRole("button", { name: "Mark no-show", exact: true }),
  ).toBeDisabled();
  // Open from the start until the end, when the lesson is charged.
  await expect(samPanel).toContainText(/Available \d\d:\d\d–\d\d:\d\d/);
  await samPanel.getByRole("button", { name: "Change lesson", exact: true }).click();
  const thursday = samPanel.getByRole("button", { name: "Thursday 10 September", exact: true });
  await thursday.click();
  await samPanel.getByLabel("Time in Porto").fill("00:30");
  state.failMove = 1;
  await samPanel.getByRole("button", { name: "Save changes" }).click();
  await samPanel
    .getByRole("alert")
    .filter({ hasText: "That time is unavailable" })
    .waitFor();
  await expect(thursday).toHaveAttribute("aria-pressed", "true");
  await expect(samPanel.getByLabel("Time in Porto")).toHaveValue("00:30");
  await samPanel.getByRole("button", { name: "Save changes" }).click();
  await expect(samPanel).toHaveCount(0);
  assert.equal(
    state.bookings[1].starts_at,
    "2026-09-09T23:30:00.000Z",
    "Move must use Porto time across the UTC date boundary",
  );
  assert.deepEqual(state.writes.at(-1), { path: "/admin/bookings/next/change", data: { startAt: "2026-09-09T23:30:00.000Z", following: false } },
    "only what differs is sent: her length and place stay as they are");

  // Edit hours -> One week: free times offer a choice (Time off, Online only, Extra hours)
  // rather than taking themselves off immediately; Escape puts the choice away.
  await showWeekEdit(page);
  const note = page.locator(".teacher-week .teacher-save-state");
  const writesBeforeChoice = state.writes.length;
  await slot(page, 2, 960).click();
  const choice = choiceAt(page);
  await expect(choice.getByRole("button")).toHaveText(["Add a lesson here", "Time off", "Online only", "Extra hours"]);
  await expect(choice.getByRole("button", { name: "Add a lesson here" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(choice).toHaveCount(0);
  await expect(slot(page, 2, 960)).toBeFocused();
  assert.equal(state.writes.length, writesBeforeChoice, "Choosing a time alone must not save");

  // Time off is taken on the calendar itself and saves as she chooses it.
  await takeOff(page, slot(page, 2, 960));
  await expect(slot(page, 2, 960)).toHaveAttribute("aria-pressed", "true");
  await expect(note).toHaveText("16:00–16:30 on Tue 8 Sept is off.");
  await takeOff(page, slot(page, 2, 990));
  await expect(note).toHaveText("16:30–17:00 on Tue 8 Sept is off.");
  assert.deepEqual(dayWrites(state).at(-1), {
    date: "2026-09-08",
    blocks: [{ startMinute: 960, endMinute: 1020 }],
  });
  await expect(
    page.locator(".teacher-block-label", { hasText: "Off 16:00–17:00" }),
  ).toBeVisible();
  // Hours off open as their block; opening some of it keeps the rest off.
  await slot(page, 2, 960).click();
  await expect(choiceAt(page).getByRole("button", { name: "Time off", exact: true })).toHaveAttribute("aria-pressed", "true");
  await choiceAt(page).getByLabel("Until", { exact: true }).fill("16:30");
  await choiceAt(page).getByRole("button", { name: "Open again", exact: true }).click();
  await expect(slot(page, 2, 960)).toHaveAttribute("aria-pressed", "false");
  await expect(note).toHaveText("16:00–16:30 on Tue 8 Sept is open again.");
  assert.deepEqual(dayWrites(state).at(-1), {
    date: "2026-09-08",
    blocks: [{ startMinute: 990, endMinute: 1020 }],
  });

  // A drag offers the same choice for all its times, saving nothing until then.
  const writesBeforeDrag = state.writes.length;
  await dragDown(page, slot(page, 3, 1020), slot(page, 3, 1050));
  await expect(choiceAt(page).getByRole("button")).toHaveText(["Time off", "Online only", "Extra hours"]);
  await expect(choiceAt(page).getByLabel("From", { exact: true })).toHaveValue("17:00");
  await expect(choiceAt(page).getByLabel("Until", { exact: true })).toHaveValue("18:00");
  assert.equal(state.writes.length, writesBeforeDrag, "A drag alone must not save");
  await choiceAt(page).getByRole("button", { name: "Time off", exact: true }).click();
  for (const minute of [1020, 1050])
    await expect(slot(page, 3, minute)).toHaveAttribute("aria-pressed", "true");
  await expect(note).toHaveText("17:00–18:00 on Wed 9 Sept is off.");
  await slot(page, 3, 1050).focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowDown");
  await expect(choiceAt(page).getByRole("button", { name: "Time off", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(note).toHaveText("18:00–18:30 on Wed 9 Sept is off.");
  assert.deepEqual(dayWrites(state).at(-1), {
    date: "2026-09-09",
    blocks: [{ startMinute: 1020, endMinute: 1110 }],
  });

  // Weekly lunch is shown and cannot be toggled per date.
  const writesBefore = state.writes.length;
  await expect(slot(page, 1, 750)).toHaveAttribute("aria-label", /every week$/);
  await expect(
    page
      .locator(".teacher-block-label.is-weekly", { hasText: "Lunch" })
      .first(),
  ).toBeVisible();
  await slot(page, 1, 750).click({ force: true });
  // A weekly block can still hold a lesson she arranges, but can't be taken off.
  await expect(choiceAt(page).getByRole("button")).toHaveText(["Add a lesson here"]);
  await page.keyboard.press("Escape");
  assert.equal(state.writes.length, writesBefore, "Lunch must not be written");

  const mondayOff = page.getByRole("switch", {
    name: "Day off, Monday 7 September",
  });
  await mondayOff.click();
  await expect(mondayOff).toHaveAttribute("aria-checked", "true");
  await expect(note).toHaveText(
    "Mon 7 Sept is a day off. The lesson already booked stays in place.",
  );
  assert.deepEqual(dayWrites(state).at(-1), {
    date: "2026-09-07",
    dayOff: true,
  });
  await expect(
    page.getByRole("button", { name: /^Alex,.*View lesson$/ }),
  ).toBeVisible();
  await expect(slot(page, 1, 600)).toHaveAttribute("aria-label", /day off$/);
  await mondayOff.click();
  await expect(mondayOff).toHaveAttribute("aria-checked", "false");
  await expect(note).toHaveText("Mon 7 Sept is open again.");

  // A failed save puts the date back as it is actually saved.
  state.failDay = "2026-09-11";
  await takeOff(page, slot(page, 5, 600));
  await page
    .getByRole("alert")
    .filter({ hasText: "Fri 11 Sept was not changed." })
    .waitFor();
  await expect(slot(page, 5, 600)).toHaveAttribute("aria-pressed", "false");

  // Quick clicks while a save is in flight coalesce into the latest choice.
  let finishDaySave;
  state.dayGate = new Promise(resolve => { finishDaySave = resolve; });
  await takeOff(page, slot(page, 5, 900));
  await expect.poll(() => dayWrites(state, "2026-09-11").at(-1)).toEqual({
    date: "2026-09-11", blocks: [{ startMinute: 900, endMinute: 930 }],
  });
  for (const minute of [930, 960]) await takeOff(page, slot(page, 5, minute));
  state.dayGate = null;
  finishDaySave();
  await expect(note).toHaveText("16:00–16:30 on Fri 11 Sept is off.");
  await expect.poll(() => state.exceptions
    .filter(entry => entry.date === "2026-09-11")
    .map(entry => [entry.start_minute, entry.end_minute])).toEqual([[900, 990]]);
  assert.deepEqual(dayWrites(state, "2026-09-11").slice(-2), [
    { date: "2026-09-11", blocks: [{ startMinute: 900, endMinute: 930 }] },
    { date: "2026-09-11", blocks: [{ startMinute: 900, endMinute: 990 }] },
  ]);
  assert.deepEqual(
    state.exceptions
      .filter((entry) => entry.date === "2026-09-11")
      .map((entry) => [entry.start_minute, entry.end_minute]),
    [[900, 990]],
  );

  // One pager (14 October 2026): the way back shows only away from the current week.
  const thisWeek = page.getByRole("button", { name: "This week", exact: true });
  await expect(thisWeek).toHaveCount(0);
  await page.getByRole("button", { name: "Previous week" }).click();
  await expect(thisWeek).toBeVisible();
  // A date gone has no switches and can't be taken off, but a lesson she has had can be recorded there.
  await expect(page.getByRole("switch", { name: /Day off|Online only/ })).toHaveCount(0);
  await expect(slot(page, 1, 600)).not.toHaveAttribute("aria-disabled", "true");
  await slot(page, 1, 600).click();
  await expect(choiceAt(page).getByRole("button")).toHaveText(["Add a lesson here"]);
  await page.keyboard.press("Escape");

  // Reopening a holiday removes only whole-day rows; its hours and extras stay.
  await thisWeek.click();
  await expect(page.getByRole("switch", { name: "Day off, Monday 7 September", exact: true })).toBeVisible();
  await expect(page.locator("#teacher-week-title")).toBeFocused();
  await expect(thisWeek).toHaveCount(0);
  await page.getByRole("button", { name: "Next week" }).click();
  await page.getByRole("button", { name: "Next week" }).click();
  await expect(page.locator(".teacher-off-label")).toHaveText(
    "Day off · Holiday · Duplicate day",
  );
  const holiday = page.getByRole("switch", {
    name: "Day off, Monday 21 September",
  });
  await expect(holiday).toHaveAttribute("aria-checked", "true");
  await holiday.click();
  await expect(holiday).toHaveAttribute("aria-checked", "false");
  await expect(
    page.locator(".teacher-block-label", { hasText: "Off 10:00–11:00" }),
  ).toBeVisible();
  assert.deepEqual(
    state.exceptions
      .filter((entry) => ["2026-09-21", "2026-09-22"].includes(entry.date))
      .map((entry) => entry.id),
    [2, 3],
  );
  assert.equal(
    state.bookings.filter((entry) => entry.status === "confirmed").length,
    2,
  );
  await page.getByRole("button", { name: "This week" }).click();

  // Clicking an open slot on Timetable opens the in-place New lesson dialog
  // right on Timetable so Inês never loses context.
  await showLessons(page);
  await slot(page, 5, 1020).click();
  const quickAdd = page.getByRole("dialog", { name: "New lesson" });
  await expect(quickAdd).toBeVisible();
  await quickAdd.getByRole("button", { name: /Sam Known/ }).click();
  await quickAdd.getByRole("radio", { name: "In Porto", exact: true }).check();
  await quickAdd.getByRole("button", { name: "Add lesson and email student", exact: true }).click();
  // Stays right on Timetable after adding, keeping the chosen Porto time.
  await expect(quickAdd).toHaveCount(0);
  await expect(page.getByRole("tab", { name: /^(Timetable|Today)/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".teacher-workspace > .teacher-inline-success")).toContainText("emailed");
  assert.equal(state.writes.find((entry) => entry.path === "/admin/bookings").data.location, "porto");
  assert.equal(state.writes.find((entry) => entry.path === "/admin/bookings").data.studentId, "sam");
  assert.equal(state.writes.find((entry) => entry.path === "/admin/bookings").data.expectedPriceCents, 2500, "Her displayed lesson price is part of confirmation");
  assert.equal(state.writes.find((entry) => entry.path === "/admin/bookings").data.startAt, "2026-09-11T16:00:00.000Z", "The free time keeps its Porto date and time");
  await page.getByRole("button", { name: /^Sam Known, .*11 September.*View lesson$/ }).click();
  const manualPanel = inspector(page);
  // 1-tap WhatsApp / Call / Email chips and clickable student jump sit right in the lesson inspector.
  await expect(manualPanel.getByRole("link", { name: "WhatsApp", exact: true })).toHaveAttribute("href", "https://wa.me/351912345678");
  await expect(manualPanel.getByRole("link", { name: "Call", exact: true })).toHaveAttribute("href", "tel:+351912345678");
  await expect(manualPanel.getByRole("link", { name: "Email", exact: true })).toHaveAttribute("href", "mailto:sam@example.invalid");
  await manualPanel.getByRole("button", { name: "Open Sam Known’s profile", exact: true }).click();
  await expect(page.getByRole("tab", { name: /^Students/ })).toHaveAttribute("aria-selected", "true");
  await expect(studentRow(page, "Sam Known")).toBeVisible();
  await showLessons(page);
  await page.getByRole("button", { name: /^Sam Known, .*11 September.*View lesson$/ }).click();
  await manualPanel
    .getByRole("button", { name: "Cancel lesson", exact: true })
    .click();
  await expect(
    manualPanel.getByRole("heading", { name: "Cancel this lesson?" }),
  ).toBeVisible();
  assert.equal(
    state.bookings.find((entry) => entry.id.startsWith("manual")).status,
    "confirmed",
  );
  const cancellationMessage = "Olá Sam, I’m sorry, I’m unwell today.\nPlease reply and we can find another time.";
  const messageField = manualPanel.getByLabel(/^Add a message to the email \(optional\)/);
  await expect(messageField).toHaveAttribute("maxlength", "1000");
  await messageField.fill(cancellationMessage);
  await manualPanel.getByRole("button", { name: "Back to lesson" }).click();
  await manualPanel.getByRole("button", { name: "Cancel lesson", exact: true }).click();
  await expect(messageField).toHaveValue(cancellationMessage);
  state.failCancel = 1;
  await manualPanel.getByRole("button", { name: "Yes, cancel lesson" }).click();
  await expect(manualPanel.getByRole("alert")).toContainText("Please try again");
  await expect(messageField).toHaveValue(cancellationMessage);
  await manualPanel.getByRole("button", { name: "Yes, cancel lesson" }).click();
  await expect(manualPanel).toHaveCount(0);
  assert.equal(
    state.bookings.find((entry) => entry.id.startsWith("manual")).status,
    "cancelled",
  );
  assert.equal(state.writes.filter(entry => entry.path.endsWith("/cancel")).at(-1).data.message, cancellationMessage);
  // Cancelled by mistake, it goes back as it was from the line that says so.
  const cancelledLine = page.locator(".teacher-workspace > .teacher-inline-success");
  await expect(cancelledLine).toContainText("Lesson cancelled.");
  await cancelledLine.getByRole("button", { name: "Put it back", exact: true }).click();
  await expect(cancelledLine).toHaveText("Lesson put back. Sam has been emailed that it’s back on.");
  assert.equal(state.bookings.find((entry) => entry.id.startsWith("manual")).status, "confirmed");
  assert.ok(state.writes.some(entry => /^\/admin\/bookings\/manual[^/]*\/restore$/.test(entry.path)));

  // Her next lesson sits in the right rail with its call: Alex's is happening now.
  const nextLesson = page.locator(".teacher-next");
  await expect(nextLesson).toContainText("Happening now");
  await expect(nextLesson).toContainText("Alex");
  await expect(
    nextLesson.getByRole("link", { name: "Join Meet with Alex", exact: true }),
  ).toHaveAttribute("href", "https://meet.google.com/abc-defg-hij");
  await nextLesson.locator(".teacher-next__lesson").click();
  await expect(inspector(page)).toContainText("Alex");
  await page.keyboard.press("Escape");
  await expect(inspector(page)).toHaveCount(0);

  // Someone new can be set up right inside QuickAddLesson and booked on Timetable.
  await slot(page, 4, 1080).click();
  const addDialog = page.getByRole("dialog");
  await addDialog.getByRole("button", { name: "New student", exact: true }).click();
  await addDialog.getByLabel("Full name").fill("Kai");
  await addDialog.getByLabel("Email").fill("kai@example.invalid");
  await addDialog.getByRole("button", { name: "Next: their lessons", exact: true }).click();
  await addDialog.getByRole("button", { name: "Add lesson", exact: true }).click();
  await expect(addDialog).toHaveCount(0);
  await expect(page.getByRole("tab", { name: /^(Timetable|Today)/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".teacher-workspace > .teacher-inline-success")).toContainText("18:00");
  await expect(page.locator(".teacher-workspace > .teacher-inline-success")).not.toContainText("emailed");
  assert.equal(
    state.writes.filter((entry) => entry.path === "/admin/bookings").at(-1).data.startAt,
    "2026-09-10T17:00:00.000Z",
    "A lesson added from a time keeps that Porto time",
  );
  await expect(
    page.getByRole("button", { name: /^Kai,.*added by you\. View lesson$/ }),
  ).toHaveClass(/teacher-calendar-lesson--added/);

  // The two past lessons her list says Sam hasn't paid for.
  state.bookings.push(...["2026-08-25T09:00:00Z", "2026-09-01T09:00:00Z"].map((start, week) =>
    ({ ...lesson(`owed-${week}`, "Sam Known", start, "porto"), student_id: "sam", added_by_teacher: 1, payment_status: "not_required", amount_cents: 2500 })));
  // A weekly run added right from Timetable keeps her on Timetable and says which week was left out.
  await slot(page, 2, 1080).click();
  const weeklyDialog = page.getByRole("dialog", { name: "New lesson" });
  await weeklyDialog.getByRole("button", { name: /Sam Known/ }).click();
  await weeklyDialog.getByRole("radio", { name: "Weekly", exact: true }).check();
  await expect(weeklyDialog.getByRole("radio", { name: "Until stopped", exact: true })).toBeChecked();
  await weeklyDialog.getByRole("radio", { name: "4 weeks", exact: true }).check();
  await weeklyDialog.getByRole("button", { name: "Add weekly lessons and email student", exact: true }).click();
  await expect(weeklyDialog).toHaveCount(0);
  await expect(page.locator(".teacher-workspace > .teacher-inline-success")).toContainText("1 Oct left out");
  const weekly = state.writes.filter((entry) => entry.path === "/admin/bookings").at(-1).data;
  assert.deepEqual([weekly.studentId, weekly.repeat], ["sam", 4]);
  // Students: master-detail split on desktop with taught glance line, 1-tap
  // contact links, click-straight-in Plan textarea, and checks + next action.
  const students = page.locator(".teacher-students");
  await page.getByRole("tab", { name: /^Students/ }).click();
  const forSam = await openStudentCard(page, "Sam Known");
  const forSamForm = forSam.getByRole("region", { name: "Sam Known’s profile", exact: true });
  // What Sam owes is said once, on the card that lets her settle it.
  await expect(forSam.locator(".teacher-student__checks li")).toHaveText(["Not signed in", "No card yet"]);
  await expect(forSam.getByRole("region", { name: "Outstanding payments", exact: true })).toContainText("€50 to check");
  await expect(forSam).toContainText("4 lessons · 4.5h taught");
  // 1-tap WhatsApp / Call / Email links sit right inside Details.
  await expect(forSamForm.getByRole("link", { name: "WhatsApp", exact: true })).toHaveAttribute("href", "https://wa.me/351912345678");
  await expect(forSamForm.getByRole("link", { name: "Call", exact: true })).toHaveAttribute("href", "tel:+351912345678");
  await expect(forSamForm.getByRole("link", { name: "Email", exact: true })).toHaveAttribute("href", "mailto:sam@example.invalid");
  // Click-straight-in Plan textarea autosaves cleanly on blur with Saved feedback.
  const planField = forSamForm.getByLabel("Sam Known’s plan", { exact: true });
  await planField.fill("Work on prepositions and everyday Porto phrases.");
  await planField.blur();
  await expect(forSamForm.locator(".teacher-plan__status.is-saved")).toContainText("Saved");
  assert.deepEqual(
    state.writes.filter((entry) => entry.path === "/admin/students/sam/plan").at(-1)?.data,
    { plan: "Work on prepositions and everyday Porto phrases.", updatedAt: null },
  );
  // Her invite asks what they owe with nothing ticked, since many past
  // lessons were paid in cash and never marked. Making the link sends nothing.
  // What agreeing also puts on their card is read from her lessons for Sam,
  // by account and never by name: a weekly run once, and not what was paid by hand.
  const planned = [
    // One week moved to another hour and one at another price: the run still
    // reads once, saying so, and never as one price for every week.
    ...["2026-09-15T08:30:00Z", "2026-09-22T09:30:00Z", "2026-09-29T08:30:00Z"].map((start, week) =>
      ({ ...lesson(`plan-${week}`, "Sam Known", start, "porto"), student_id: "sam", series_id: "sam-weekly", added_by_teacher: 1, payment_status: "not_required", amount_cents: week === 2 ? 3000 : 2500 })),
    { ...lesson("by-hand", "Sam Known", "2026-09-16T09:00:00Z"), student_id: "sam", added_by_teacher: 1, payment_status: "not_required", payment_consent_version: "paid-by-hand" },
    { ...lesson("other-sam", "Sam Known", "2026-09-18T09:00:00Z"), student_id: "someone-else", added_by_teacher: 1, payment_status: "not_required" },
    { ...lesson("name-only", "Sam Known", "2026-09-19T09:00:00Z"), added_by_teacher: 1, payment_status: "not_required" },
  ];
  state.bookings.push(...planned);
  await forSam.getByRole("button", { name: "Invite for Sam Known", exact: true }).click();
  const owed = forSamForm.getByRole("group", { name: "Tick what Sam still owes", exact: true });
  await expect(owed.getByRole("checkbox", { checked: false })).toHaveCount(2);
  // Nothing ticked: the link only signs them in, with nothing to agree to.
  const terms = forSamForm.locator(".teacher-invite__terms");
  await expect(terms).toContainText("Nothing ticked: this link only signs Sam in");
  await expect(terms).not.toContainText("Not owed yet");
  await owed.getByRole("checkbox").first().click();
  await expect(terms).toContainText("€25 for the 1 lesson ticked, charged once Sam agrees.");
  await expect(terms).toContainText("Making or sending the link doesn’t agree to anything for them.");
  await expect(terms).toContainText("Not owed yet. If Sam agrees, these go on their card, charged at the end of each lesson:");
  const weeklyLine = terms.locator("li li").filter({ hasText: "Every Tuesday, 09:30–10:30" });
  await expect(weeklyLine).toHaveCount(1);
  await expect(weeklyLine).toContainText(/€25–€30 a lesson, prices differ · 3 lessons to Tue 29 Sept?, 1 week moved/);
  await expect(weeklyLine).not.toContainText(/€25 a lesson/);
  for (const left of ["Tue 22", "Wed 16", "Fri 18", "Sat 19"]) await expect(terms).not.toContainText(left);
  // Beside the ticked lessons where the card is wide (it stacks on a phone).
  const [pickBox, termsBox] = await Promise.all([owed.locator(".teacher-invite__owed-pick").boundingBox(), terms.boundingBox()]);
  assert.ok(termsBox.x >= pickBox.x + pickBox.width - 1, "At desktop width the agreement sits beside the ticked lessons");
  await owed.getByRole("button", { name: "Make link with €25 to pay", exact: true }).click();
  await expect.poll(() => state.writes.at(-1)).toEqual({ path: "/admin/students/sam/card-link", data: { bookingIds: ["past-unpaid"] } });
  await expect(forSamForm.getByRole("status")).toContainText("Asks them to pay €25 for 1 lesson. Nothing is charged until they agree.");
  await expect(terms).toContainText("Not owed yet.");
  await expect(forSamForm.getByRole("link", { name: /^Send on WhatsApp/ })).toHaveAttribute("href",
    /^https:\/\/wa\.me\/351912345678\?text=Ol%C3%A1%20Sam!.+cardBooking%3Dpast-unpaid$/);
  const approvalText = new URL(await forSamForm.getByRole("link", { name: /^Send on WhatsApp/ }).getAttribute("href")).searchParams.get("text");
  assert.match(approvalText, /pay for your lesson on .+ \(€25\)\. If you agree, your future lessons are then charged to your card at the end of each lesson\.\n\S+cardBooking=past-unpaid$/);
  // Closed, the card stays put and the next move is theirs.
  await forSam.getByRole("button", { name: "Close", exact: true }).click();
  await expect(forSam.getByRole("button", { name: "Send again for Sam Known", exact: true })).toBeVisible();
  await expect(forSam.locator(".teacher-student__checks")).toContainText("Link sent 7 Sept");
  assert.equal(state.writes.filter(entry => entry.path === "/admin/students/sam/welcome").length, 0);
  // If her lessons for them can't be read, the tick list and link still work and the words say so.
  state.failBookings = true;
  await forSam.getByRole("button", { name: "Send again for Sam Known", exact: true }).click();
  await owed.getByRole("checkbox").first().click();
  await expect(terms).toContainText("Their upcoming lessons couldn’t be checked, so what goes on their card besides the lessons ticked isn’t shown.");
  await expect(owed.getByRole("button", { name: "Make link with €25 to pay", exact: true })).toBeEnabled();
  // The read-only preview can be tried again without making anything.
  state.failBookings = false;
  const beforeRetry = state.writes.length;
  await terms.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(terms).toContainText("Not owed yet. If Sam agrees");
  assert.equal(state.writes.length, beforeRetry, "Checking again writes nothing");
  await forSam.getByRole("button", { name: "Close", exact: true }).click();
  state.bookings = state.bookings.filter(entry => !planned.includes(entry));

  // Setting up a student emails nothing, and her price for them shows at once.
  await students.getByRole("button", { name: "Add a student", exact: true }).click();
  const addStudent = page.getByRole("dialog");
  await addStudent.getByLabel("Full name").fill("Ana Costa");
  await addStudent.getByLabel("Email").fill("ana@example.invalid");
  // The rest is folded, so the form opens on just a name and an email.
  await expect(addStudent.getByLabel(/^Phone/)).toBeHidden();
  await addStudent.getByText("Phone, NIF, price and splat", { exact: true }).click();
  await addStudent.getByLabel(/^Phone/).fill("+351 912 345 678");
  await addStudent.getByLabel(/^NIF/).fill("123456789");
  await addStudent.getByRole("button", { name: "Bloom", exact: true }).click();
  // Her price for them from the start; the other length stays standard.
  await addStudent.getByLabel("Price for 60 minutes, in euros").fill("20");
  await addStudent.getByRole("button", { name: "Next: their lessons", exact: true }).click();
  // The save follows the press, so wait for it. Read at once, it was sometimes
  // not there yet on a busy machine (11 November 2026).
  await expect.poll(() => state.writes.filter((entry) => entry.path === "/admin/students").at(-1)?.data).toEqual(
    { email: "ana@example.invalid", name: "Ana Costa", phone: "+351 912 345 678", nif: "123456789", mark: "bloom", prices: { 60: 2000 } });
  const ana = studentRow(page, "Ana Costa");
  const anaForm = ana.getByRole("region", { name: "Ana Costa’s profile", exact: true });
  await expect(anaForm.getByRole("radio", { name: "60 mins, €20" })).toBeVisible();
  await expect(anaForm.getByRole("radio", { name: "90 mins, €35" })).toBeVisible();
  await ana.getByRole("button", { name: "Close", exact: true }).click();
  assert.equal(state.writes.filter(entry => entry.path === `/admin/students/${state.added.id}/welcome`).length, 0, "Setting up Ana does not email her");
  // With no lessons yet she goes straight to their link; an email goes only on her press.
  await students.getByRole("button", { name: "Add a student", exact: true }).click();
  await page.getByRole("dialog").getByLabel("Full name").fill("Rita Sousa");
  await page.getByRole("dialog").getByLabel("Email").fill("rita@example.invalid");
  await page.getByRole("dialog").getByRole("button", { name: "No lessons yet", exact: true }).click();
  const rita = studentRow(page, "Rita Sousa");
  const ritaLink = rita.getByRole("region", { name: "Rita Sousa’s profile", exact: true });
  await expect(ritaLink.getByRole("heading", { name: "Send Rita their link", exact: true })).toBeVisible();
  assert.equal(state.writes.filter(entry => entry.path === `/admin/students/${state.added.id}/welcome`).length, 0, "Adding Rita sends nothing");
  await ritaLink.getByRole("button", { name: "Email instead", exact: true }).click();
  await expect.poll(() => state.writes.filter(entry => entry.path === `/admin/students/${state.added.id}/welcome`).length).toBe(1);
  await expect(rita.locator(".teacher-setup__notice")).toHaveText("Email sent to Rita.");
  await expect(ritaLink.getByRole("heading", { name: "Send Rita their link", exact: true })).toHaveCount(0);

  // Alex is all set, so there is nothing to press; their profile holds the
  // rest, including a fresh sign-in link made only when she asks.
  const alex = await openStudentCard(page, "Alex");
  await expect(alex.locator(".teacher-student__next")).toHaveCount(0);
  const profile = alex.getByRole("region", { name: "Alex’s profile", exact: true });
  await expect(profile).toContainText("No lessons recorded yet.");
  // Her actions sit in the card's top row beside their name, each once.
  for (const action of ["Sign-in link for Alex", "Add a lesson for Alex", "Mark as dormant"])
    await expect(alex.getByRole("button", { name: action, exact: true })).toHaveCount(1);
  await expect(profile.getByRole("button", { name: /^(Sign-in link|Add a lesson|Mark as)/ })).toHaveCount(0);
  // Details and Price edit in place. Plan is a textarea.
  const alexCard = page.locator('.teacher-students .teacher-student[data-student-id="alex"]');
  await expect(alexCard.locator("[data-edit]")).toHaveCount(2);
  await alex.getByRole("button", { name: "Change details for Alex", exact: true }).click();
  await expect(alexCard.getByLabel("Name", { exact: true })).toBeFocused();
  await expect(alexCard.getByLabel("Email", { exact: true })).toHaveCount(0);
  await alexCard.getByLabel("Name", { exact: true }).fill("Alex Rowe");
  await alexCard.getByRole("button", { name: "Save details", exact: true }).click();
  const renamed = studentRow(page, "Alex Rowe");
  await expect(renamed.getByRole("button", { name: "Open Alex Rowe’s profile", exact: true })).toBeVisible();
  assert.equal(state.students.find(student => student.id === "alex").name, "Alex Rowe");
  await renamed.getByRole("button", { name: "Change details for Alex Rowe", exact: true }).click();
  await expect(alexCard.getByLabel("Name", { exact: true })).toHaveValue("Alex Rowe");
  await alexCard.getByLabel("Name", { exact: true }).fill("Alex");
  await alexCard.getByRole("button", { name: "Save details", exact: true }).click();
  await expect(alex.getByRole("button", { name: "Open Alex’s profile", exact: true })).toBeVisible();
  await alex.getByRole("button", { name: "Sign-in link for Alex", exact: true }).click();
  await expect(profile.getByRole("link", { name: /^Send on WhatsApp/ })).toHaveAttribute("href", /signin%3Dinvite-alex$/);
  assert.equal(state.writes.filter(entry => entry.path === "/admin/students/alex/welcome").length, 0);
  await alex.getByRole("button", { name: "Close", exact: true }).click();
  // Dormant (22 October 2026, Dan): marked from the profile, sending nothing;
  // Dormant filter chip appears and each one's come-back email starts from her default.
  await alex.getByRole("button", { name: "Mark as dormant", exact: true }).click();
  const dormantChip = students.locator(".teacher-filter-chip").filter({ hasText: "Dormant" });
  await expect(dormantChip).toContainText("1");
  await expect(alex.locator(".teacher-student__label")).toHaveText("Dormant");
  await alex.getByRole("button", { name: "Come-back email for Alex", exact: true }).click();
  await expect(profile.getByLabel("Message")).toHaveValue("Olá Alex,\n\nBook a lesson on my new website.\n\nInês");
  await profile.getByLabel("Subject").fill("Saudades!");
  await profile.getByRole("button", { name: "Send to Alex", exact: true }).click();
  await expect(alex.locator(".teacher-setup__notice")).toHaveText("Sent to Alex.");
  assert.deepEqual(state.writes.filter(entry => entry.path.startsWith("/admin/students/alex/dormant-email")).map(entry => entry.data),
    [{ subject: "Saudades!", message: "Olá Alex,\n\nBook a lesson on my new website.\n\nInês" }]);
  await alex.getByRole("button", { name: "Mark as active", exact: true }).click();
  await expect(dormantChip).toHaveCount(0);

  // Nora has no email (2 November 2026, Dan: most of her students never gave
  // one): her invite is a WhatsApp link Inês sends herself, emailing nothing.
  const nora = await openStudentCard(page, "Nora Lima");
  const noraProfile = nora.getByRole("region", { name: "Nora Lima’s profile", exact: true });
  await nora.getByRole("button", { name: "Invite for Nora Lima", exact: true }).click();
  await expect(noraProfile.getByRole("link", { name: /^Send on WhatsApp/ })).toHaveAttribute("href",
    /^https:\/\/wa\.me\/\?text=Ol%C3%A1%20Nora!.+%0Ahttps%3A%2F%2Fportuguesewithines\.com%2Fbook%2F%3Fsignin%3Dinvite-nora$/);
  await expect(noraProfile.getByRole("button", { name: "Email instead", exact: true })).toHaveCount(0);
  assert.deepEqual(state.writes.filter(entry => entry.path.startsWith("/admin/students/nora/")).map(entry => entry.path),
    ["/admin/students/nora/invite-link"], "The invite makes a link and emails nothing");
  await nora.getByRole("button", { name: "Close", exact: true }).click();

  const openNora = async (tool) => {
    await openStudentCard(page, "Nora Lima");
    await nora.getByRole("button", { name: `${tool} for Nora Lima`, exact: true }).click();
  };
  // The price row opens both fields, focused on the first.
  await openNora("Change price");
  await expect(noraProfile.getByLabel("Price for 60 minutes, in euros", { exact: true })).toBeFocused();
  await noraProfile.getByLabel("Price for 60 minutes, in euros", { exact: true }).fill("24");
  await noraProfile.getByRole("button", { name: "Save price", exact: true }).click();
  await expect.poll(() => state.writes.filter(entry => entry.path === "/admin/students/nora/prices").at(-1)?.data).toEqual({ prices: { 60: 2400, 90: null } });
  await expect(nora.getByRole("button", { name: "Change price for Nora Lima", exact: true })).toBeFocused();
  await nora.getByRole("button", { name: "Add a lesson for Nora Lima", exact: true }).click();
  await expect(noraProfile.getByRole("radio", { name: "60 mins, €24" })).toBeVisible();
  const picker = noraProfile.getByRole("group", { name: "Choose a date and time", exact: true });
  // Earlier days are hers to choose too, for a lesson already had (15 October 2026).
  const todayChoice = picker.getByRole("button", { name: "Monday 7 September", exact: true });
  await todayChoice.press("ArrowLeft");
  await expect(picker.getByRole("button", { name: "Sunday 6 September", exact: true })).toBeFocused();
  await picker.getByRole("button", { name: "Previous month", exact: true }).click();
  await picker.getByRole("button", { name: "Thursday 27 August", exact: true }).click();
  // Any quarter hour, weekly hours or not; then only its length and adding it.
  await picker.getByLabel("Time in Porto").fill("09:30");
  await expect(noraProfile.getByRole("radio", { name: "Weekly", exact: true })).toHaveCount(0);
  // A record carries its price (11 November 2026); where it was, and whether
  // it is already paid, are hers to say (16 October 2026).
  await expect(noraProfile.getByRole("radio", { name: "60 mins, €24", exact: true })).toBeVisible();
  await noraProfile.getByRole("radio", { name: "In Porto", exact: true }).check();
  const pastTick = noraProfile.getByRole("checkbox", { name: "Already paid", exact: true });
  await expect(pastTick).toHaveAttribute("aria-checked", "false");
  await pastTick.click();
  await expect(pastTick).toHaveAttribute("aria-checked", "true");
  await noraProfile.getByRole("button", { name: "Add past lesson", exact: true }).click();
  await expect(nora.locator(".teacher-setup__notice")).toContainText("27 Aug, 09:30 · recorded · paid");
  assert.deepEqual(state.writes.filter(entry => entry.path === "/admin/bookings").at(-1).data, {
    studentId: "nora", lessonType: "single", startAt: "2026-08-27T08:30:00.000Z", location: "porto", notes: "", expectedPriceCents: 2400, paid: true,
  });
  await openNora("Add a lesson");
  await picker.getByRole("button", { name: "Next month", exact: true }).click();
  await picker.getByRole("button", { name: "Previous month", exact: true }).click();
  await picker.getByRole("button", { name: "Wednesday 30 September", exact: true }).click();
  await picker.getByRole("button", { name: "17:00 Porto time", exact: true }).click();
  // A different length needs that length's availability and a new time choice.
  await noraProfile.getByRole("radio", { name: "90 mins, €36", exact: true }).check();
  await expect(noraProfile.getByRole("button", { name: "Add lesson", exact: true })).toBeDisabled();
  await picker.getByRole("button", { name: "18:00 Porto time", exact: true }).click();
  state.failCreate = 1;
  const beforeConflict = state.writes.filter(entry => entry.path === "/admin/bookings").length;
  await noraProfile.getByRole("button", { name: "Add lesson", exact: true }).click();
  await expect(noraProfile.getByRole("alert")).toContainText("That time has just been taken");
  await expect(noraProfile.getByRole("button", { name: "Add lesson", exact: true })).toBeDisabled();
  await picker.getByRole("button", { name: "18:30 Porto time", exact: true }).click();
  assert.equal(state.writes.filter(entry => entry.path === "/admin/bookings").length, beforeConflict + 1, "A conflict does not automatically create another lesson");
  await noraProfile.getByRole("button", { name: "Add lesson", exact: true }).click();
  await expect(nora.locator(".teacher-setup__notice")).toContainText("30 Sept, 18:30");
  assert.deepEqual(state.writes.filter(entry => entry.path === "/admin/bookings").at(-1).data, {
    studentId: "nora", lessonType: "long", startAt: "2026-09-30T17:30:00.000Z", location: "online", notes: "", expectedPriceCents: 3600,
  });
  assert.ok(state.availabilityReads.some(read => read.lessonType === "long" && read.path === "/admin/lesson-availability"), "Her 90-minute choices use authenticated teacher availability");
  await expect(nora.locator(".teacher-setup__notice")).not.toContainText("emailed");
  assert.equal(state.writes.filter(entry => entry.path === "/admin/students/nora/welcome").length, 0, "A lesson for a student with no email emails nobody");

  // Once she has an email, her link can go by email too.
  // With no email yet, Details says so, and its pencil opens the fields.
  await openStudentCard(page, "Nora Lima");
  await expect(noraProfile).toContainText("No email yet");
  await nora.getByRole("button", { name: "Change details for Nora Lima", exact: true }).click();
  await expect(noraProfile.getByLabel("Name", { exact: true })).toBeFocused();
  await noraProfile.getByLabel("Email", { exact: true }).fill("nora@example.invalid");
  // A background read started before the save must not replace its newer data.
  let releaseOlderStudents;
  state.studentsGate = new Promise(resolve => { releaseOlderStudents = resolve; });
  const beforeStudentsRead = state.studentsReads;
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.clock.setFixedTime(new Date("2026-09-07T10:21:00Z"));
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
    delete document.visibilityState;
  });
  await expect.poll(() => state.studentsReads).toBeGreaterThan(beforeStudentsRead);
  const isStudentRead = response => new URL(response.url()).pathname === "/admin/students" && response.request().method() === "GET";
  const savedStudents = page.waitForResponse(isStudentRead);
  await noraProfile.getByRole("button", { name: "Save details", exact: true }).click();
  await expect.poll(() => state.writes.filter(entry => entry.path === "/admin/students/nora/details").at(-1)?.data).toEqual(
    { email: "nora@example.invalid" });
  await expect(nora.locator(".teacher-setup__notice")).toHaveText("Their details are saved.");
  await (await savedStudents).finished();
  const olderStudents = page.waitForResponse(isStudentRead);
  releaseOlderStudents();
  await (await olderStudents).finished();
  await expect(noraProfile).toContainText("nora@example.invalid");
  await expect(noraProfile).toContainText("60 mins · €24");
  assert.equal(state.writes.filter(entry => entry.path === "/admin/students/nora/welcome").length, 0, "Adding the email does not send Nora's welcome");
  // Her link already went, so it is Send again, now by email if she likes.
  await nora.getByRole("button", { name: "Send again for Nora Lima", exact: true }).click();
  await noraProfile.getByRole("button", { name: "Email instead", exact: true }).click();
  await expect.poll(() => state.writes.filter(entry => entry.path === "/admin/students/nora/welcome").length).toBe(1);
  // Once she is signed in with her card saved, Nora is all set and her
  // profile keeps the lessons she recorded, in Porto and paid.
  Object.assign(state.students.find(student => student.id === "nora"), { signedIn: true, hasCard: true, cardForAllLessons: true });
  await page.reload();
  await page.getByRole("tab", { name: /^Students/ }).click();
  await openStudentCard(page, "Nora Lima");
  await expect(nora.locator(".teacher-student__checks")).toHaveText(/Signed in.*Card saved.*Paid up/);
  await expect(nora.locator(".teacher-student__next")).toHaveCount(0);
  await expect(noraProfile.locator(".teacher-history-lesson")).toHaveCount(2);
  const recorded = noraProfile.getByRole("region", { name: /^Past/ }).locator(".teacher-history-lesson");
  await expect(recorded).toContainText("In Porto");
  // Its Already paid tick is there to untick, in place of a Paid by hand dab.
  const recordedTick = recorded.getByRole("checkbox", { name: "Already paid · Thu 27 Aug", exact: true });
  await expect(recordedTick).toHaveAttribute("aria-checked", "true");
  // The day and time press the whole tile, but never over the tick beside them.
  await recordedTick.scrollIntoViewIfNeeded();
  const tickBox = await recordedTick.boundingBox();
  assert.equal(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[role="checkbox"]') !== null, { x: tickBox.x + tickBox.width / 2, y: tickBox.y + tickBox.height / 2 }), true, "Already paid stays pressable over the stretched day button");
  // Marked as paid, it is still hers to change, and a change leaves it marked
  // (11 November 2026, Dan: "even if it's already marked as paid Ines should
  // be able to change it"). Opening the row shows Change and Cancel side by
  // side — no shortcut pencil skips straight into Change and hides Cancel.
  await expect(recorded.getByRole("button", { name: /^Change lesson ·/ })).toHaveCount(0);
  await recorded.getByRole("button", { name: /^Thu 27 Aug/ }).click();
  const tickedDetails = recorded.locator(".teacher-lesson-row__details");
  await expect(tickedDetails.getByRole("button", { name: "Cancel lesson", exact: true })).toBeVisible();
  await tickedDetails.getByRole("button", { name: "Change lesson", exact: true }).click();
  await tickedDetails.getByRole("radio", { name: "90 mins, €36", exact: true }).check();
  await expect(tickedDetails).toContainText("Stays marked as paid");
  await tickedDetails.getByRole("button", { name: "Close lesson details", exact: true }).click();
  // Unticked, a record is open like any past lesson she added: the tick stays,
  // and nothing says it was recorded (11 November 2026, Dan).
  await recordedTick.click();
  await expect(recordedTick).toHaveAttribute("aria-checked", "false");
  await expect(recorded).not.toContainText("Recorded");
  // Opened, it reads as any past lesson, and its length changes in one request.
  await recorded.getByRole("button", { name: /^Thu 27 Aug/ }).click();
  const recordDetails = recorded.locator(".teacher-lesson-row__details");
  await expect(recordDetails).toContainText("€24 · to pay you directly");
  await expect(recordDetails).not.toContainText(/recorded/i);
  // Homework is hidden for now (11 November 2026, Dan), so nothing here opens it.
  await expect(recordDetails.getByRole("button", { name: "Homework", exact: true })).toHaveCount(0);
  await recordDetails.getByRole("button", { name: "Change lesson", exact: true }).click();
  await expect(recordDetails.getByRole("radio", { name: "This lesson", exact: true })).toHaveCount(0);
  await recordDetails.getByRole("radio", { name: "90 mins, €36", exact: true }).check();
  await expect(recordDetails).toContainText("Becomes 90 minutes, €36");
  await expect(recordDetails).toContainText("No email is sent");
  const recordId = state.bookings.find(entry => entry.student_id === "nora" && entry.payment_status === "recorded").id;
  await recordDetails.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect.poll(() => state.writes.at(-1)).toEqual({ path: `/admin/bookings/${recordId}/change`, data: { lessonType: "long", expectedPriceCents: 3600, following: false } });
  await expect(noraProfile).toContainText("Lesson changed.");
  await nora.getByRole("button", { name: "Close", exact: true }).click();

  await showLessons(page);
  // Paging ahead asks for nothing: her lessons from yesterday on are read
  // already. Paging back to last week reads again, and that read fails here.
  state.failBookings = true;
  await page.getByRole("button", { name: "Previous week" }).click();
  await page
    .getByRole("alert")
    .filter({ hasText: "Lessons could not be loaded" })
    .waitFor();
  await expect(
    page.getByText("No lessons booked this week.", { exact: false }),
  ).toHaveCount(0);
  state.failBookings = false;
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(page.locator(".teacher-timetable")).toBeVisible();
  await noOverflow(page);
  assert.deepEqual(state.errors, []);
  await page.close();
  }

  if (runPart(2)) {
  // Incomplete successful replies must leave a retryable screen, including
  // malformed individual rows, rather than crashing her students or receipts.
  for (const width of [1280, 390]) {
    const { page, state } = await fixture(width, {
      studentsReply: width === 1280 ? {} : { students: [{ id: "broken" }] },
      receiptReply: width === 1280 ? { month: "2026-09" } : { month: "2026-09", receipts: [{ lessonStartsAt: "invalid" }] },
    });
    await page.getByRole("tab", { name: /^Students/ }).click();
    const students = page.locator(".teacher-students");
    await expect(students.getByRole("alert")).toContainText("couldn’t read the booking system’s reply");
    state.studentsReply = undefined;
    await students.getByRole("button", { name: "Try again", exact: true }).click();
    await expect(students.getByRole("alert")).toHaveCount(0);
    // On a phone, pick a student from the list and return to the same filter.
    if (width === 1280) {
      await expect(students.locator(".teacher-students-master .teacher-master-row")).toHaveCount(3);
      await expect(students.locator(".teacher-students-detail .teacher-student")).toHaveCount(1);
      const [masterBox, detailBox] = await Promise.all([
        students.locator(".teacher-students-master").boundingBox(),
        students.locator(".teacher-students-detail").boundingBox(),
      ]);
      assert.ok(detailBox.x >= masterBox.x + masterBox.width - 1, "Master list and detail card sit side by side on desktop");
      // Quick filter chips filter cleanly on desktop.
      await students.locator(".teacher-filter-chip").filter({ hasText: "Weekly" }).click();
      await expect(students.locator(".teacher-students-master .teacher-master-row")).toHaveCount(1);
      await expect(students.locator(".teacher-students-master")).toContainText("Alex");
      await expect(students.locator(".teacher-students-master")).toContainText("6 lessons · 6h taught");
      await students.locator(".teacher-filter-chip").filter({ hasText: "All" }).click();
      await expect(students.locator(".teacher-students-master .teacher-master-row")).toHaveCount(3);
    } else {
      const filters = students.locator(".teacher-students__filter");
      await expect(students.locator(".teacher-master-row")).toHaveCount(3);
      await filters.click();
      await students.locator(".teacher-filter-chip").filter({ hasText: "Weekly" }).click();
      await openStudentCard(page, "Alex");
      await students.getByRole("button", { name: "Students", exact: true }).click();
      await expect(filters).toContainText("Weekly");
      await expect(students.locator(".teacher-master-row")).toHaveCount(1);
    }
    await noOverflow(page);
    await page.getByRole("tab", { name: "Receipts", exact: true }).click();
    const receipts = page.locator(".teacher-receipts");
    await expect(receipts.getByRole("alert")).toContainText("couldn’t read the booking system’s reply");
    state.receiptReply = undefined;
    await receipts.getByRole("button", { name: "Try again", exact: true }).click();
    await expect(receipts.getByRole("alert")).toHaveCount(0);
    await expect(receipts).toContainText("Nothing paid or due");
    assert.deepEqual(state.errors, []);
    assert.deepEqual(state.writes, []);
    await page.close();
  }
  // A teacher arriving on a student page opens her schedule. Which addresses do
  // is opensSchedule's, proven in scripts/test-teacher-calendar.mjs.
  {
    const redirected = await fixture(390, { entry: "/book/?view=lessons" });
    await expect(redirected.page).toHaveURL(`${base}/schedule/`);
    await expect(redirected.page.getByRole("heading", { name: "Your schedule", exact: true })).toBeVisible();
    await expect(redirected.page.locator(".booking-steps")).toHaveCount(0);
    await noOverflow(redirected.page);
    assert.deepEqual(redirected.state.writes, []);
    assert.deepEqual(redirected.state.errors, []);
    await redirected.page.close();
  }
  const signedIn = await fixture(390, { entry: "/book/?view=lessons", signedOut: true });
  await expect(signedIn.page).toHaveURL(`${base}/book/?view=lessons`);
  await signedIn.page.getByLabel("Email", { exact: true }).fill(teacher.email);
  await signedIn.page.getByLabel("Password", { exact: true }).fill("isolated-fixture-password");
  await signedIn.page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(signedIn.page).toHaveURL(`${base}/schedule/`);
  await expect(signedIn.page.locator("#teacher-week-title")).toBeVisible();
  assert.deepEqual(signedIn.state.writes, []);
  assert.deepEqual(signedIn.state.errors, []);
  await signedIn.page.close();

  const mobile = await fixture(390);
  // A phone's day scrolls in its own box, opening at her first teaching hour
  // or the day's first lesson, whichever is earlier: Monday at 10:00, ahead
  // of Alex at 11:00, and Tuesday, which has no hours, at Sam's 14:00.
  const opensAt = (minute) =>
    mobile.page.locator(".teacher-timetable-scroll").evaluate((box, at) => {
      const top = Math.min(
        box.querySelector(`[data-axis-minute="${at}"]`).offsetTop,
        box.scrollHeight - box.clientHeight,
      );
      return Math.abs(box.scrollTop - top) <= 1;
    }, minute);
  assert.equal(await opensAt(600), true, "Monday should open at 10:00");
  await mobile.page
    .getByRole("button", { name: "Tuesday 8 September, show lessons" })
    .tap();
  assert.equal(await opensAt(840), true, "Tuesday should open at Sam's lesson");
  await showWeekEdit(mobile.page);
  await mobile.page
    .getByRole("button", { name: "Tuesday 8 September, show lessons" })
    .tap();
  const tuesdayOff = mobile.page.getByRole("switch", {
    name: "Day off, Tuesday 8 September",
  });
  await expect(
    mobile.page.getByRole("switch", { name: "Day off, Monday 7 September" }),
  ).toBeHidden();
  await tuesdayOff.tap();
  await expect(tuesdayOff).toHaveAttribute("aria-checked", "true");
  await mobile.page
    .locator(".teacher-week .teacher-save-state")
    .filter({ hasText: "The lesson already booked stays in place." })
    .waitFor();
  await expect(
    mobile.page.getByRole("button", { name: /^Sam,.*View lesson$/ }),
  ).toBeVisible();
  await noOverflow(mobile.page);
  await tuesdayOff.tap();
  await expect(tuesdayOff).toHaveAttribute("aria-checked", "false");
  await takeOff(mobile.page, slot(mobile.page, 2, 1080), { tap: true });
  await expect(slot(mobile.page, 2, 1080)).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await mobile.page
    .locator(".teacher-week .teacher-save-state")
    .filter({ hasText: "18:00–18:30 on Tue 8 Sept is off." })
    .waitFor();
  await showHours(mobile.page);
  // Weekends are left out of her week until they have hours of their own, so
  // Saturday is added through Set exact hours, and auto-saves.
  await expect(
    mobile.page.getByRole("button", { name: "Saturday, show weekly hours" }),
  ).toHaveCount(0);
  await mobile.page.getByText("Set exact hours", { exact: true }).tap();
  await mobile.page.getByRole("radio", { name: "Saturday", exact: true }).check();
  await mobile.page
    .getByRole("button", { name: "Add a time window", exact: true })
    .tap();
  await mobile.page
    .getByRole("button", { name: "Saturday, show weekly hours" })
    .tap();
  await expect(slot(mobile.page, 6, 600)).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await mobile.page
    .locator(".teacher-week .teacher-save-state")
    .filter({ hasText: "Weekly hours saved." })
    .waitFor();
  await noOverflow(mobile.page);
  await mobile.page.setViewportSize({ width: 390, height: 844 });
  await showLessons(mobile.page);
  await mobile.page.getByRole("button", { name: "Tuesday 8 September, show lessons" }).tap();
  await mobile.page.getByRole("button", { name: /^Sam,.*View lesson$/ }).tap();
  await mobile.page.getByRole("button", { name: "Cancel lesson", exact: true }).tap();
  const phoneMessage = mobile.page.getByLabel(/^Add a message to the email \(optional\)/);
  const longMessage = "Obrigada! ".repeat(100);
  await phoneMessage.fill(longMessage);
  {
    const confirm = mobile.page.getByRole("button", { name: "Yes, cancel lesson" });
    await confirm.scrollIntoViewIfNeeded();
    const bounds = await mobile.page.getByRole("dialog").boundingBox();
    assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= 845);
    assert.ok(await confirm.evaluate(node => node.scrollWidth <= node.clientWidth + 1), "the full cancellation label fits");
    await expect(phoneMessage).toHaveValue(longMessage);
  }
  await mobile.page.getByRole("button", { name: "Yes, cancel lesson" }).click();
  await expect(mobile.page.getByRole("dialog")).toHaveCount(0);
  assert.equal(mobile.state.writes.filter(entry => entry.path.endsWith("/cancel")).at(-1).data.message, longMessage);
  assert.deepEqual(mobile.state.errors, []);
  await mobile.page.close();

  // A free price (16 October 2026): she types 0, and each length reads Free.
  // At one width: none of its steps differs on a phone.
  {
    const width = 1280;
    const { page, state } = await fixture(width);
    // A lesson she added, still to be paid to her directly.
    Object.assign(state.bookings.find(entry => entry.id === "next"), { student_id: "sam", added_by_teacher: 1, payment_status: "not_required", amount_cents: 2500 });
    await page.getByRole("tab", { name: /^Students/ }).click();
    const alex = await openStudentCard(page, "Alex");
    const pane = alex.getByRole("region", { name: "Alex’s profile", exact: true });
    // The price row opens both fields and regains focus after Cancel.
    await pane.getByRole("button", { name: "Change price for Alex", exact: true }).click();
    await expect(pane.getByLabel("Price for 60 minutes, in euros", { exact: true })).toBeFocused();
    await pane.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(pane.getByRole("button", { name: "Change price for Alex", exact: true })).toBeFocused();
    await pane.getByRole("button", { name: "Change price for Alex", exact: true }).click();
    await pane.getByLabel("Price for 60 minutes, in euros", { exact: true }).fill("0");
    await expect(pane.getByLabel("Price for 90 minutes, in euros", { exact: true })).toHaveAttribute("placeholder", "0");
    await expect(pane).toContainText("0 is free, with no card needed.");
    await pane.getByRole("button", { name: "Save price", exact: true }).click();
    await expect.poll(() => state.writes.at(-1)?.data).toEqual({ prices: { 60: 0, 90: null } });
    await expect(pane).toContainText("60 mins · Free");
    await expect(pane).toContainText("90 mins · Free · as their 60");
    await alex.getByRole("button", { name: "Add a lesson for Alex", exact: true }).click();
    await expect(pane.getByRole("radio", { name: "60 mins, Free", exact: true })).toBeVisible();
    await expect(pane.getByRole("radio", { name: "90 mins, Free", exact: true })).toBeVisible();
    // A free lesson has nothing to pay, so no tick.
    await expect(pane.getByRole("checkbox", { name: "Already paid", exact: true })).toHaveCount(0);
    await alex.getByRole("button", { name: "Close", exact: true }).click();

    // A past lesson keeps its place, In Porto here, and can be ticked paid.
    const samRow = await openStudentCard(page, "Sam Known");
    const samPane = samRow.getByRole("region", { name: "Sam Known’s profile", exact: true });
    const addForSam = async () => {
      await openStudentCard(page, "Sam Known");
      await samRow.getByRole("button", { name: "Add a lesson for Sam Known", exact: true }).click();
    };
    await addForSam();
    const picker = samPane.getByRole("group", { name: "Choose a date and time", exact: true });
    await picker.getByRole("button", { name: "Previous month", exact: true }).click();
    await picker.getByRole("button", { name: "Thursday 27 August", exact: true }).click();
    await picker.getByLabel("Time in Porto").fill("09:30");
    await samPane.getByRole("radio", { name: "In Porto", exact: true }).check();
    await samPane.getByRole("checkbox", { name: "Already paid", exact: true }).click();
    await samPane.getByRole("button", { name: "Add past lesson", exact: true }).click();
    await expect.poll(() => state.writes.at(-1)?.data).toMatchObject({ location: "porto", paid: true });
    assert.equal(state.bookings.at(-1).meeting_url, null, "no Meet for a lesson already had");
    // One to come, ticked as she adds it.
    await addForSam();
    await picker.getByRole("button", { name: "Wednesday 30 September", exact: true }).click();
    await picker.getByRole("button", { name: "17:00 Porto time", exact: true }).click();
    const addTick = samPane.getByRole("checkbox", { name: "Already paid", exact: true });
    await addTick.click();
    await expect(addTick).toHaveAttribute("aria-checked", "true");
    // A weekly run is ticked lesson by lesson, so the tick steps aside.
    await samPane.getByRole("radio", { name: "Weekly", exact: true }).check();
    await expect(addTick).toHaveCount(0);
    await samPane.getByRole("radio", { name: "Once", exact: true }).check();
    await samPane.getByRole("button", { name: /^Add lesson/ }).click();
    await expect.poll(() => state.writes.at(-1)?.data).toMatchObject({ startAt: "2026-09-30T16:00:00.000Z", paid: true });

    // On a lesson's details: ticked, it is paid to her by hand.
    await showLessons(page);
    const openSam = () => page.getByRole("button", { name: /^Sam,.*View lesson$/ }).click();
    await openSam();
    const details = inspector(page);
    // Its payment approval link (2 November 2026): the lesson opened starts
    // ticked, and another unpaid lesson joins only when she ticks it.
    await details.getByRole("button", { name: "Create payment link", exact: true }).click();
    const choices = details.getByRole("group", { name: "Tick what Sam still owes", exact: true });
    await expect(choices.getByRole("checkbox")).toHaveCount(2);
    await expect(choices.getByRole("checkbox", { checked: true })).toHaveCount(1);
    await choices.getByRole("checkbox", { checked: false }).click();
    await choices.getByRole("button", { name: "Create link for €50", exact: true }).click();
    await expect.poll(() => state.writes.at(-1)).toEqual({ path: "/admin/bookings/next/card-link", data: { bookingIds: ["next", "earlier-unpaid"] } });
    await expect(details).toContainText("Link ready: 2 lessons, €50. Nothing sent or charged yet.");
    const message = new URL(await details.getByRole("link", { name: /^Send on WhatsApp/ }).getAttribute("href")).searchParams.get("text");
    assert.match(message, /^Olá Sam! Here’s your link to pay by card for 2 lessons \(€50 in total\)\. It’s just for you:\n\S+cardBooking=next,earlier-unpaid$/);
    const detailTick = details.getByRole("checkbox", { name: "Already paid", exact: true });
    await expect(detailTick).toHaveAttribute("aria-checked", "false");
    await detailTick.click();
    await expect.poll(() => state.writes.at(-1)).toEqual({ path: "/admin/bookings/next/paid", data: { paid: true, expectedPriceCents: 2500 } });
    await expect(details).toHaveCount(0);
    await openSam();
    await expect(detailTick).toHaveAttribute("aria-checked", "true");
    await expect(details).toContainText(/paid to you by hand/i);
    await expect(details.getByRole("button", { name: "Change price for this lesson" })).toHaveCount(0);
    await expect(details.getByRole("button", { name: "Mark no-show", exact: true })).toHaveCount(0);
    await details.getByRole("button", { name: "Cancel lesson", exact: true }).click();
    await expect(details).toContainText("Refund Sam directly for the payment made by hand");
    await expect(details).not.toContainText("refunded in full, automatically");
    await details.getByRole("button", { name: "Yes, cancel lesson", exact: true }).click();
    await expect(details).toHaveCount(0);

    // A past email can since have become someone else's. Edit the owner.
    state.bookings.find(entry => entry.id === "next").student_email = "alex@example.invalid";
    // Receipts: the ticked lessons, paid by hand.
    await page.getByRole("tab", { name: "Receipts", exact: true }).click();
    await expect(page.locator(".teacher-receipts")).toContainText("Paid by hand");
    const paidReceipt = page.locator('[data-receipt-id="next:lesson"]');
    await expect(paidReceipt).toHaveAttribute("data-ready", "true");
    await expect(paidReceipt.getByRole("button", { name: /^Edit details for Sam Known/ })).toBeVisible();
    await page.getByRole("button", { name: /to check/ }).first().click();
    await expect(paidReceipt).toHaveCount(0);
    await page.getByRole("button", { name: /^All ·/ }).click();
    await expect(paidReceipt).toBeVisible();
    const exports = [];
    page.on("download", file => exports.push(file.suggestedFilename()));
    const download = page.getByRole("button", { name: "Download CSV" });
    await download.dblclick();
    await expect.poll(() => exports).toEqual(["receipts-2026-09.csv"]);
    await download.press("Enter");
    await page.getByRole("tab", { name: /^Students/ }).click();
    await openStudentCard(page, "Sam Known");
    const cancelledLesson = samRow.locator(".teacher-history-lesson").filter({ hasText: "Tue 8 Sept" });
    await expect(cancelledLesson).toContainText("Paid by hand");
    const beforeRefund = state.writes.length;
    await cancelledLesson.getByRole("button", { name: "Record refund", exact: true }).click();
    // The confirmation opens inside the lesson's own tile, not over the page.
    const refundDetails = cancelledLesson.getByRole("region", { name: /’s lesson, Tue 8 Sept,/ });
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(refundDetails).toContainText("You have already refunded Sam directly");
    await expect(refundDetails).toContainText("Recording it sends no payment or email");
    await expect(refundDetails.getByRole("button", { name: "Yes, record refund", exact: true })).toBeVisible();
    assert.equal(state.writes.length, beforeRefund, "Opening the confirmation does not record a refund");
    await refundDetails.getByRole("button", { name: "Yes, record refund", exact: true }).click();
    await expect(refundDetails).toHaveCount(0);
    await expect(cancelledLesson).toContainText("Refunded");
    await expect(cancelledLesson.getByRole("button", { name: "Record refund", exact: true })).toHaveCount(0);
    assert.deepEqual(state.writes.at(-1), { path: "/admin/bookings/next/refund-by-hand", data: { refunded: true } });
    await page.getByRole("tab", { name: "Receipts", exact: true }).click();
    await expect(paidReceipt).toContainText("Refunded");
    await expect(paidReceipt).toHaveAttribute("data-ready", "false");
    assert.deepEqual(exports, ["receipts-2026-09.csv", "receipts-2026-09.csv"], "one double click and one deliberate re-export");
    assert.deepEqual(state.errors, []);
    await page.close();
  }

  // Her student's history, at one width: it reads the same on a phone.
  {
    const width = 1280;
    const { page, state } = await fixture(width);
    await page.clock.install({ time: new Date("2026-09-07T10:15:00Z") });
    state.history = [
      { ...lesson("past", "Sam Known", "2025-12-12T09:00:00Z"), student_id: "sam", student_email: "old-address@example.invalid", payment_status: "paid", reschedule_count: 1 },
      { ...lesson("upcoming", "Sam Known", "2026-09-10T16:00:00Z"), student_id: "sam", added_by_teacher: 1, payment_status: "not_required" },
      { ...lesson("running", "Sam Known", "2026-09-07T10:00:00Z"), student_id: "sam" },
      { ...lesson("cancelled", "Sam Known", "2026-09-11T16:00:00Z"), student_id: "sam", status: "cancelled", cancelled_by: "teacher", cancellation_message: "See you next week.", payment_status: "refunded" },
      { ...lesson("no-show", "Sam Known", "2026-08-14T09:00:00Z", "porto"), student_id: "sam", attendance_status: "no_show", payment_status: "paid" },
      { ...lesson("legacy", "Sam Known", "2026-08-01T09:00:00Z"), student_email: "SAM@example.invalid", payment_status: "paid" },
      { ...lesson("other", "Sam Known", "2026-08-02T09:00:00Z"), student_id: "someone-else", student_email: "sam@example.invalid", notes: "ANOTHER ACCOUNT MUST NOT APPEAR" },
      { ...lesson("checkout", "Sam Known", "2026-09-12T09:00:00Z"), student_id: "sam", status: "pending_payment", payment_status: "pending", notes: "UNFINISHED CHECKOUT MUST NOT APPEAR" },
      // A weekly run reads as one card, its weeks opened on request.
      ...["2026-09-15T08:30:00Z", "2026-09-22T08:30:00Z", "2026-09-29T08:30:00Z"].map((start, week) =>
        ({ ...lesson(`weekly-${week}`, "Sam Known", start, "porto"), student_id: "sam", series_id: "sam-weekly", added_by_teacher: 1, payment_status: "not_required" })),
    ];
    state.series.push({
      id: "sam-weekly",
      studentId: "sam",
      lessonTypeId: "single",
      weekday: 2,
      minuteOfDay: 570,
      location: "porto",
      status: "active",
      paused: false,
      pausedUntil: null,
      occurrences: 3,
      upcomingCount: 3,
      nextStartAt: "2026-09-15T08:30:00Z",
    });
    await page.getByRole("tab", { name: /^Students/ }).click();
    const samRow = await openStudentCard(page, "Sam Known");
    const open = samRow.getByRole("button", { name: "Open Sam Known’s profile", exact: true });
    // On desktop, the student list stays beside the open student card (master-detail split).
    const [masterBox, detailBox] = await Promise.all([
      page.locator(".teacher-students-master").boundingBox(),
      page.locator(".teacher-students-detail").boundingBox(),
    ]);
    assert.ok(detailBox.x >= masterBox.x + masterBox.width - 1, "Master list and detail card stay side by side on desktop");
    const history = samRow.getByRole("region", { name: "Sam Known’s profile", exact: true });
    await expect(history.getByRole("heading", { name: "Upcoming · 5" })).toBeVisible();
    await expect(history.getByRole("heading", { name: "Past & cancelled · 4" })).toBeVisible();
    await expect(history.locator(".teacher-history-lesson")).toHaveCount(7);
    // What every lesson shares is said once above them, not on each card;
    // how long each one is stays on its row (11 November 2026, Dan: "60 or 90").
    await expect(history.locator(".teacher-fact").filter({ hasText: "Every lesson" }).filter({ hasText: "60 mins" })).toHaveCount(0);
    await expect(history.locator(".teacher-history-lesson").filter({ hasText: "60 mins" }).first()).toBeVisible();
    const run = history.locator(".teacher-history-run");
    await expect(run).toContainText("Every Tuesday");
    await expect(run).toContainText("09:30–10:30");
    await expect(run).toContainText("3 weeks, Tue 15 Sept to Tue 29 Sept");
    await expect(run).toContainText("In Porto");
    // Inline Change on the collapsed weekly run opens straight onto Change lesson for every week.
    const writesBeforeRunChange = state.writes.length;
    await run.getByRole("button", { name: "Change weekly lessons · Every Tuesday", exact: true }).click();
    const runChangeDetails = history.getByRole("region", { name: /^Sam Known’s lesson, Tue,? 15 Sept/ });
    await expect(runChangeDetails.getByRole("radio", { name: "Every week", exact: true })).toBeChecked();
    await expect(runChangeDetails.getByRole("button", { name: "Tuesday 15 September", exact: true })).toHaveAttribute("aria-pressed", "true");
    assert.equal(state.writes.length, writesBeforeRunChange, "Opening weekly run Change must not write anything yet");
    await runChangeDetails.getByRole("button", { name: "Close lesson details", exact: true }).click();
    await run.getByRole("button", { name: "Hide weeks", exact: true }).click();
    // Inline Pause & Resume on the collapsed weekly run wire directly to Pass 1A series endpoints.
    await run.getByRole("button", { name: "Pause weekly lessons · Every Tuesday", exact: true }).click();
    // Its stops are whole weeks, each to its Sunday: the fourth is Sun 11 Oct.
    await run.getByRole("slider", { name: "Pause until", exact: true }).fill("3");
    await run.getByRole("button", { name: "Pause weekly run", exact: true }).click();
    await expect.poll(() => state.writes.filter((entry) => entry.path === "/admin/series/sam-weekly/pause").at(-1)?.data).toEqual({ until: "2026-10-11" });
    await expect(run).toContainText("Paused until 11 Oct");
    await run.getByRole("button", { name: "Resume weekly lessons · Every Tuesday", exact: true }).click();
    await expect(history.locator(".teacher-inline-success")).toHaveText("Weekly run resumed · 2 lessons added.");
    await expect.poll(() => state.writes.filter((entry) => entry.path === "/admin/series/sam-weekly/resume").at(-1)?.data).toEqual({ fill_now: true });
    await expect(run.getByRole("button", { name: "Pause weekly lessons · Every Tuesday", exact: true })).toBeVisible();
    // Cancel on the weekly run card opens straight onto cancelling every week
    // of the run without making her hunt inside Show weeks first.
    const writesBeforeRunCancel = state.writes.length;
    await run.getByRole("button", { name: "Cancel weekly lessons · Every Tuesday", exact: true }).click();
    const runCancelDetails = history.getByRole("region", { name: /^Sam Known’s lesson, Tue,? 15 Sept/ });
    await expect(runCancelDetails.getByRole("heading", { name: "Cancel these lessons?", exact: true })).toBeVisible();
    await expect(runCancelDetails.getByRole("radio", { name: "Every week", exact: true })).toBeChecked();
    await expect(runCancelDetails.getByRole("button", { name: "Yes, cancel 3 lessons", exact: true })).toBeVisible();
    assert.equal(state.writes.length, writesBeforeRunCancel, "Opening weekly run Cancel must not cancel anything yet");
    await runCancelDetails.getByRole("button", { name: "Close lesson details", exact: true }).click();
    await run.getByRole("button", { name: "Hide weeks", exact: true }).click();
    await run.getByRole("button", { name: "Show weeks", exact: true }).click();
    await expect(history.locator(".teacher-history-lesson")).toHaveCount(10);
    await expect(run.locator(".teacher-history-run__weeks").getByRole("button", { name: /^Change lesson ·/ })).toHaveCount(0);
    // Its weeks are rows of the same ledger, one under another at every width.
    const weekColumns = await run.locator(".teacher-history-run__weeks").evaluate(list => getComputedStyle(list).gridTemplateColumns.split(" ").length);
    assert.equal(weekColumns, 1, `An opened run's weeks are one column at ${width}px, not ${weekColumns}`);
    // A week's whole tile opens it, not a small rectangle around its date: a
    // press at the tile's far side, well away from its words, opens its
    // details in place (no dialog, nothing locked), one lesson's at a time.
    const week = run.locator(".teacher-history-run__weeks > li").filter({ hasText: "Tue 22 Sept" });
    const tile = await week.boundingBox();
    const corner = { x: tile.width - 6, y: tile.height / 2 };
    await week.hover({ position: corner });
    await expect(week).toHaveCSS("background-image", /linear-gradient/);
    await week.click({ position: corner });
    const lessonDetails = history.getByRole("region", { name: /’s lesson, / });
    await expect(lessonDetails).toHaveCount(1);
    await expect(week.getByRole("region", { name: /^Sam Known’s lesson, Tue,? 22 Sept/ })).toBeFocused();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // The inline view has one Change and one Cancel. Opening either shows
    // its form; neither writes anything itself.
    const writesBeforeChange = state.writes.length;
    await lessonDetails.getByRole("button", { name: "Change lesson", exact: true }).click();
    await expect(lessonDetails.getByRole("button", { name: "Tuesday 22 September", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(lessonDetails.getByRole("button", { name: "Save changes", exact: true })).toBeDisabled();
    await lessonDetails.getByRole("button", { name: "Back to lesson", exact: true }).click();
    await lessonDetails.getByRole("button", { name: "Cancel lesson", exact: true }).click();
    await expect(lessonDetails.getByRole("heading", { name: "Cancel this lesson?", exact: true })).toBeVisible();
    await expect(lessonDetails.getByRole("button", { name: "Yes, cancel lesson", exact: true })).toBeVisible();
    assert.equal(state.writes.length, writesBeforeChange, "Opening Change or Cancel must not save or cancel a lesson");
    await lessonDetails.getByRole("button", { name: "Back to lesson", exact: true }).click();
    const nextWeek = run.locator(".teacher-history-run__weeks > li").filter({ hasText: "Tue 29 Sept" });
    await nextWeek.locator(".teacher-lesson-row__when").click();
    await expect(lessonDetails).toHaveCount(1);
    await expect(nextWeek.getByRole("region", { name: /’s lesson, / })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(lessonDetails).toHaveCount(0);
    await expect(nextWeek.locator(".teacher-lesson-row__when")).toBeFocused();
    // Its weeks open inside it, each once, saying only what the run does not.
    await expect(run.locator(".teacher-history-run__weeks > li").filter({ hasText: "Tue 22 Sept" })).toHaveCount(1);
    await expect(run.locator(".teacher-history-run__weeks")).not.toContainText("In Porto");
    await run.getByRole("button", { name: "Hide weeks", exact: true }).click();
    await expect(history.locator(".teacher-history-lesson")).toHaveCount(7);
    await expect(history).toContainText("12 Dec 2025");
    await expect(history).toContainText("Payment arranged directly");
    await expect(history).toContainText("Refunded");
    await expect(history).toContainText("No-show");
    await expect(history).toContainText("Moved once");
    await expect(history).toContainText("Cancelled by you");
    await expect(history).toContainText("See you next week.");
    await expect(history).not.toContainText("MUST NOT APPEAR");
    await expect(history.locator("section").last().locator("li").first()).toContainText("11 Sept ·");
    assert.ok(state.historyReads > 0, "History requests all dates, separately from the current week");
    await expect(history).toContainText("Happening now");
    await page.clock.fastForward(46 * 60_000);
    await expect(history.getByRole("heading", { name: "Upcoming · 4" })).toBeVisible();
    await expect(history.getByRole("heading", { name: "Past & cancelled · 5" })).toBeVisible();
    await expect(history).not.toContainText("Happening now");
    // Their details open together from the one pencil by Details, where they
    // read (10 November 2026, Dan); Escape puts them back, focus on the row.
    const detailsButton = history.getByRole("button", { name: "Change details for Sam Known", exact: true });
    await detailsButton.click();
    await expect(history.getByLabel("Name", { exact: true })).toBeFocused();
    await history.getByLabel("Phone", { exact: true }).press("Escape");
    await expect(detailsButton).toBeFocused();
    assert.equal(await open.locator("button").count(), 0, "The name's button holds no other button");
    await detailsButton.click();
    // The student chooses their splat elsewhere while this unrelated editor
    // still holds its older account snapshot. Saving a phone sends the phone
    // alone, so nothing they have saved since (a splat, a NIF) is put back.
    state.students.find(student => student.id === "sam").mark = "bloom";
    await history.getByLabel("Phone", { exact: true }).fill("+351 922 222 222");
    await history.getByRole("button", { name: "Save details", exact: true }).click();
    await expect.poll(() => state.writes.at(-1)?.path).toBe("/admin/students/sam/details");
    assert.deepEqual(state.writes.at(-1).data, { phone: "+351 922 222 222" });
    assert.equal(state.students.find(student => student.id === "sam").mark, "bloom");
    // Saved, the lines read again with focus on the row; closing returns her to their name in the list.
    await expect(samRow.locator(".teacher-setup__notice")).toHaveText("Their details are saved.");
    await expect(history).toContainText("+351 922 222 222");
    await expect(detailsButton).toBeFocused();
    const samMaster = page.locator('.teacher-students-master [data-student-id="sam"] .teacher-master-row__button');
    await samRow.getByRole("button", { name: "Close", exact: true }).click();
    await expect(history).toHaveCount(0);
    await expect(samMaster).toBeFocused();
    // A failed read stays an error, never an empty history, and can be retried.
    state.failHistory = true;
    await samMaster.click();
    await expect(history.getByRole("alert")).toContainText("could not be loaded");
    await expect(history).not.toContainText("No lessons recorded");
    state.failHistory = false;
    await history.getByRole("button", { name: "Try again", exact: true }).click();
    await expect(history.locator(".teacher-history-lesson")).toHaveCount(7);
    await samRow.getByRole("button", { name: "Close", exact: true }).click();
    // Closing a slow request and opening another account cannot cross the histories.
    let release;
    state.historyGate = new Promise(resolve => { release = resolve; });
    await samMaster.click();
    await expect(history.getByRole("status")).toHaveText("Loading lesson history…");
    await samRow.getByRole("button", { name: "Close", exact: true }).click();
    state.historyGate = null;
    await openStudentCard(page, "Alex");
    const other = studentRow(page, "Alex").getByRole("region", { name: "Alex’s profile", exact: true });
    await expect(other).toContainText("No lessons recorded yet.");
    const lateHistory = page.waitForResponse((response) => new URL(response.url()).searchParams.get("from") === "1970-01-01T00:00:00.000Z");
    release();
    await lateHistory;
    await expect(other.locator(".teacher-history-lesson")).toHaveCount(0);
    // A session loss removes the private view, including a response still in flight.
    await page.evaluate(() => { localStorage.removeItem("ines-student-session"); window.dispatchEvent(new Event("ines:student-session-change")); });
    await expect(other).toHaveCount(0);
    await expect(page.locator(".teacher-workspace")).toHaveCount(0);
    assert.deepEqual(
      state.writes.filter(write => !["/admin/students/sam/details", "/admin/series/sam-weekly/pause", "/admin/series/sam-weekly/resume"].includes(write.path)),
      [],
      "Reading history never updates a booking or sends an email",
    );
    assert.deepEqual(state.errors, []);
    await page.close();
  }

  // Hours off by exact times at the times themselves, and a booked lesson
  // they leave standing listed under the week as a clash that opens it. On a
  // phone, where she chooses the day first.
  {
    const width = 390;
    const { page, state } = await fixture(width);
    const originalBookings = structuredClone(state.bookings);
    const originalRules = structuredClone(state.rules);
    const clashes = page.locator(".teacher-ahead__clashes .teacher-lesson-card");
    await expect(clashes).toHaveCount(0);
    // What is set beyond the week on screen is listed, and turns to its week.
    const holiday = page.locator(".teacher-ahead__upcoming").getByRole("button", { name: /^Mon 21 Sept, Day off/ });
    await holiday.click();
    await showWeekEdit(page);
    await expect(page.getByRole("switch", { name: "Day off, Monday 21 September", exact: true })).toHaveAttribute("aria-checked", "true");
    await expect(holiday).toHaveCount(0);
    await page.getByRole("button", { name: "This week", exact: true }).click();
    await page.getByRole("button", { name: /^Tuesday 8 September/ }).click();
    // The lesson covers its own times, so she presses the one before and sets them.
    await slot(page, 2, 810).click();
    const choice = choiceAt(page);
    await choice.getByLabel("From", { exact: true }).fill("14:00");
    await choice.getByLabel("Until", { exact: true }).fill("13:45");
    await choice.getByRole("button", { name: "Time off", exact: true }).click();
    await expect(choice.getByRole("alert")).toHaveText("Choose an end after the start.");
    assert.deepEqual(dayWrites(state), [], "Times that cannot be saved are not sent");
    await choice.getByLabel("Until", { exact: true }).fill("15:10");
    await choice.getByRole("button", { name: "Time off", exact: true }).click();
    await expect.poll(() => dayWrites(state).at(-1)).toEqual({ date: "2026-09-08", blocks: [{ startMinute: 840, endMinute: 910 }] });
    await expect(clashes).toHaveCount(1);
    await expect(clashes).toContainText("Sam");
    await expect(clashes).toContainText("hours off");
    await clashes.getByRole("button", { name: /^Change lesson for Sam/ }).click();
    await expect(page.getByRole("dialog", { name: "Sam", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Close lesson details", exact: true }).click();
    await expect(clashes.getByRole("button", { name: /^Change lesson for Sam/ })).toBeFocused();
    assert.deepEqual(state.bookings, originalBookings);
    assert.deepEqual(state.rules, originalRules);
    // Weekly edits that cross a booked time warn and auto-save with the stay-booked notice.
    await showHours(page);
    await page.getByRole("button", { name: "Monday, show weekly hours", exact: true }).click();
    await slot(page, 1, 660).click();
    const clash = page.locator(".teacher-hours-warning .teacher-lesson-card");
    await expect(clash).toHaveCount(1);
    await expect(clash).toContainText("Alex");
    await expect(page.locator(".teacher-hours-warning")).toContainText("This lesson is outside your new hours. It stays booked.");
    const changeLesson = clash.getByRole("button", { name: /^Change lesson for Alex/ });
    await changeLesson.click();
    await expect(page.getByRole("dialog", { name: "Alex", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Close lesson details", exact: true }).click();
    await expect(changeLesson).toBeFocused();
    await expect(slot(page, 1, 660)).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator(".teacher-week .teacher-save-state")).toContainText("The lesson already booked stays in place.");
    assert.deepEqual(state.bookings, originalBookings);
    await noOverflow(page);
    assert.deepEqual(state.errors, []);
    await page.close();
  }

  // Time off is painted on a month: press its first day, drag to its last, let
  // go. A lesson booked in those days is shown before anything is saved.
  {
    const { page, state } = await fixture(1280);
    const ahead = page.locator(".teacher-ahead__upcoming");
    await ahead.getByRole("button", { name: "Add time off", exact: true }).click();
    const form = ahead.locator(".teacher-stretch-form");
    const save = form.getByRole("button", { name: "Add time off", exact: true });
    await expect(save).toBeDisabled();
    const day = (date) => form.locator(`[data-day="${date}"]`);
    await day("2026-09-11").scrollIntoViewIfNeeded();
    await dragDown(page, day("2026-09-08"), day("2026-09-11"));
    await expect(form.locator('[data-day][aria-pressed="true"]')).toHaveText(["8", "9", "10", "11"]);
    await expect(form.locator(".teacher-stretch-form__when > *")).toHaveText(["Tue 8 Sept – Fri 11 Sept", "4 days · 1 lesson booked"]);
    await form.getByLabel(/^Note/).fill("Holiday");
    await save.click();
    const run = { from_date: "2026-09-08", until_date: "2026-09-11", kind: "closed", note: "Holiday" };
    await expect(form.getByRole("region", { name: "Lessons during these dates", exact: true })).toContainText("Sam · Tue 8 Sept, 14:00–15:30");
    assert.deepEqual(state.writes, [{ path: "/admin/exceptions/stretch", data: { ...run, clash_action: "preview" } }]);
    // The cross takes back only the question: her days and note stay.
    await form.getByRole("button", { name: "Close", exact: true }).click();
    await expect(form.getByLabel(/^Note/)).toHaveValue("Holiday");
    await save.click();
    await form.getByRole("button", { name: "Keep it", exact: true }).click();
    await expect(ahead.getByRole("status")).toHaveText("Tue 8 Sept – Fri 11 Sept set as off. 1 booked lesson stays in place.");
    assert.deepEqual(state.writes.slice(1), ["preview", "keep"].map((clash_action) => ({ path: "/admin/exceptions/stretch", data: { ...run, clash_action } })));
    await expect(ahead.getByRole("button", { name: "Tue 8 Sept – Fri 11 Sept, 4 days off · Holiday", exact: true })).toBeVisible();
    await noOverflow(page);
    assert.deepEqual(state.errors, []);
    await page.close();
  }

  // Her one Change for every week of a run (10 November 2026): a new day, time
  // and place from the week she opened, one write; a week in the way is named.
  // On a phone, where its form must fit.
  {
    const width = 390;
    const { page, state } = await fixture(width);
    state.history = ["2026-09-15T08:30:00Z", "2026-09-22T08:30:00Z", "2026-09-29T08:30:00Z"].map((start, week) =>
      ({ ...lesson(`weekly-${week}`, "Sam Known", start, "porto"), student_id: "sam", series_id: "sam-weekly", added_by_teacher: 1, payment_status: "not_required" }));
    state.inTheWay = ["weekly-2"];
    await page.getByRole("tab", { name: /^Students/ }).click();
    await page.getByRole("button", { name: "Open Sam Known’s profile", exact: true }).click();
    const history = studentRow(page, "Sam Known").getByRole("region", { name: "Sam Known’s profile", exact: true });
    const run = history.locator(".teacher-history-run");
    await run.getByRole("button", { name: "Show weeks", exact: true }).click();
    await run.locator(".teacher-history-run__weeks > li").filter({ hasText: "Tue 22 Sept" }).locator(".teacher-lesson-row__when").click();
    const details = history.getByRole("region", { name: /’s lesson, / });
    await details.getByRole("button", { name: "Change lesson", exact: true }).click();
    // Mid-run (Tue 22 Sept with Tue 15 Sept earlier), the weekly option names
    // its start date and calls out the earlier week that stays untouched.
    await expect(details.getByRole("radio", { name: "Every week", exact: true })).toHaveCount(0);
    await details.getByRole("radio", { name: "From 22 Sept", exact: true }).check();
    await details.getByRole("button", { name: "Wednesday 23 September", exact: true }).click();
    await details.getByLabel("Time in Porto").fill("10:00");
    await details.getByRole("radio", { name: "Online", exact: true }).check();
    await expect(details.locator(".teacher-confirm-facts > li")).toHaveText([
      "Wed 23 Sept · 10:00 · Online · 60 mins",
      "2 lessons move to Wednesdays at 10:00",
      "They move online",
      "Tue 15 Sept stays as it is",
      "Sam gets one email with the change",
    ]);
    await noOverflow(page);
    await details.getByRole("button", { name: "Save changes", exact: true }).click();
    await expect(history.locator(".teacher-inline-success")).toHaveText("Lesson changed. Tue 29 Sept stays as it is: it would run into another lesson. The student has been emailed.");
    assert.deepEqual(state.writes.map(({ path, data }) => [path, data]), [
      ["/admin/bookings/weekly-1/change", { startAt: "2026-09-23T09:00:00.000Z", location: "online", following: true }],
    ], "one write for the run, holding only what differs");
    // Mid-run Cancel distinguishes From <date> (leaving earlier weeks) from
    // All upcoming (starting at the first upcoming week, weekly-0).
    await run.locator(".teacher-history-run__weeks > li").filter({ hasText: "Wed 23 Sept" }).locator(".teacher-lesson-row__when").click();
    await details.getByRole("button", { name: "Cancel lesson", exact: true }).click();
    await expect(details.getByRole("radio")).toHaveCount(3);
    await details.getByRole("radio", { name: "From 23 Sept", exact: true }).check();
    await expect(details.locator(".teacher-confirm-facts")).toContainText("2 lessons, Wed 23 Sept to Tue 29 Sept");
    await expect(details.locator(".teacher-confirm-facts")).toContainText("Tue 15 Sept stays as it is");
    await expect(details.getByRole("button", { name: "Yes, cancel 2 lessons", exact: true })).toBeVisible();
    await details.getByRole("radio", { name: "All upcoming", exact: true }).check();
    await expect(details.locator(".teacher-confirm-facts")).toContainText("3 lessons, Tue 15 Sept to Tue 29 Sept");
    await expect(details.locator(".teacher-confirm-facts")).not.toContainText("stays as it is");
    await expect(details.getByRole("button", { name: "Yes, cancel 3 lessons", exact: true })).toBeVisible();
    await noOverflow(page);
    // And opening the last upcoming week still offers All upcoming.
    await details.getByRole("button", { name: "Close lesson details", exact: true }).click();
    await run.locator(".teacher-history-run__weeks > li").filter({ hasText: "Tue 29 Sept" }).locator(".teacher-lesson-row__when").click();
    await details.getByRole("button", { name: "Cancel lesson", exact: true }).click();
    await expect(details.getByRole("radio", { name: "This lesson", exact: true })).toBeVisible();
    await expect(details.getByRole("radio", { name: "All upcoming", exact: true })).toBeVisible();
    await details.getByRole("radio", { name: "All upcoming", exact: true }).check();
    await expect(details.getByRole("button", { name: "Yes, cancel 3 lessons", exact: true })).toBeVisible();
    await details.getByRole("button", { name: "Yes, cancel 3 lessons", exact: true }).click();
    await expect(history.locator(".teacher-inline-success")).toHaveText("3 lessons cancelled. The student has been emailed.");
    assert.deepEqual(state.writes.at(-1), { path: "/admin/bookings/weekly-0/cancel", data: { message: "", following: true } },
      "All upcoming cancels from the first upcoming week in the run");
    assert.deepEqual(state.errors, []);
    await page.close();
  }

  // A clash card uses the existing lesson editor, including lessons hidden
  // under More. Moving one refreshes the cards and preserves unsaved hours.
  {
    const width = 1280;
    const { page, state } = await fixture(width);
    for (let week = 1; week <= 5; week++) state.bookings.push(lesson(`repeat-${week}`, `Repeat ${week}`, new Date(Date.parse("2026-09-07T10:00:00Z") + week * 7 * 86400000).toISOString()));
    await page.reload();
    await showHours(page);
    await slot(page, 1, 660).click();
    await expect(page.locator(".teacher-hours-warning .teacher-lesson-card:visible")).toHaveCount(4);
    await page.locator(".teacher-hours-clashes-more > summary").click();
    await expect(page.locator(".teacher-hours-warning .teacher-lesson-card:visible")).toHaveCount(6);
    await page.getByRole("button", { name: /^Change lesson for Repeat 5/ }).click();
    await expect(page.getByRole("dialog", { name: "Repeat 5", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Change lesson", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Tuesday 13 October", exact: true }).click();
    await page.getByRole("dialog").getByLabel("Time in Porto").fill("11:00");
    await page.getByRole("button", { name: "Save changes", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator(".teacher-hours-warning .teacher-lesson-card")).toHaveCount(5);
    await expect(page.locator(".teacher-hours-warning")).not.toContainText("Repeat 5");
    await expect(page.getByRole("tab", { name: /^(Timetable|Today)/ })).toHaveAttribute("aria-selected", "true");
    await expect(slot(page, 1, 660)).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByRole("heading", { name: "Your weekly hours", exact: true })).toBeFocused();
    assert.ok(state.writes.some(({ path }) => path === "/admin/bookings/repeat-5/change"));
    assert.ok(state.bookings.every(booking => booking.status === "confirmed"));
    await noOverflow(page);
    assert.deepEqual(state.errors, []);
    await page.close();
  }

  {
    const width = 1280;
    const tabs = await fixture(width);
    const { page } = tabs;
    // On the first visit from Receipts the default desktop selection must not take over.
    Object.assign(tabs.state.bookings[0], { payment_consent_version: "paid-by-hand", student_id: "alex", amount_cents: 2500 });
    await page.getByRole("tab", { name: "Receipts", exact: true }).click();
    await page.locator(".teacher-receipts").getByRole("button", { name: "Alex", exact: true }).click();
    await expect(studentRow(page, "Alex")).toBeVisible();
    // One tab holds the week and her time off (11 November 2026): an old
    // link to the Time off tab lands on Timetable.
    await page.goto(`${base}/schedule/?tab=time-off`);
    await page.locator("#teacher-week-title").waitFor();
    await expect(page.getByRole("tab", { name: "Timetable", exact: true })).toHaveAttribute("aria-selected", "true");
    assert.deepEqual((await page.getByRole("tab").allInnerTexts()).map((label) => label.trim().toLowerCase()), ["students", "timetable", "receipts", "expressions", "settings"]);
    await page.getByRole("tab", { name: "Timetable", exact: true }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tab", { name: "Receipts", exact: true })).toBeFocused();
    await showHours(page);
    await slot(page, 1, 600).click();
    // Switching away flushes the auto-save cleanly instead of leaving stale drafts.
    await page.getByRole("tab", { name: /^Students/ }).click();
    await expect.poll(() => tabs.state.writes.some((entry) => entry.path === "/admin/availability")).toBe(true);
    await showHours(page);
    await expect(slot(page, 1, 600)).toHaveAttribute("aria-pressed", "false");
    await showLessons(page);
    await page.getByRole("tab", { name: /^Students/ }).click();
    await page.getByRole("tab", { name: /^Students/ }).focus();
    await page.keyboard.press("End");
    await expect(page.getByRole("tab", { name: "Settings", exact: true })).toBeFocused();
    await noOverflow(page);
    {
      await page.setViewportSize({ width: 320, height: 900 });
      await page.locator(".teacher-more").click();
      await expect.poll(() => page.getByRole("tab", { name: "Settings", exact: true }).evaluate(node => {
        const tab = node.getBoundingClientRect();
        const strip = node.closest(".teacher-tabs-scroll").getBoundingClientRect();
        return tab.left >= strip.left - 1 && tab.right <= strip.right + 1;
      })).toBe(true);
      await page.setViewportSize({ width, height: 900 });
      await page.locator("#teacher-tab-settings").focus();
    }
    await page.keyboard.press("Home");
    await expect(page.getByRole("tablist", { name: "Teacher tools" }).getByRole("tab").first()).toBeFocused();
    assert.deepEqual(tabs.state.errors, []);
    await page.close();
  }

  // One reachability check; the Worker integration test owns mutations and permissions.
  const expressions = await fixture(390);
  // qa-flow watches a painting at full motion; hers paints at once.
  await expressions.page.emulateMedia({ reducedMotion: "reduce" });
  await expressions.page.locator(".teacher-more").click();
  await expressions.page.getByRole("tab", { name: "Expressions", exact: true }).click();
  await expect(expressions.page.locator(".teacher-expression .expression-card")).toContainText("Partir o coco a rir");
  // Closed to students, her try-out paints her drafts in her browser alone: nothing is written.
  await expect(expressions.page.getByText("Only you can see expressions for now.", { exact: false })).toBeVisible();
  const tryOut = expressions.page.getByRole("region", { name: "Uma expressão para ti", exact: true });
  await expect(tryOut.getByRole("button", { name: "Paint it", exact: true })).toBeEnabled();
  await expect(tryOut.locator(".expression-reading__text, .paint-sheet canvas")).toHaveCount(0);
  await tryOut.getByRole("button", { name: "Paint it", exact: true }).click();
  await tryOut.getByRole("button", { name: "Show meaning", exact: true }).click({ timeout: 10_000 });
  await expect(tryOut.getByRole("button", { name: "Paint another", exact: true })).toBeEnabled({ timeout: 10_000 });
  await expect(tryOut.getByRole("heading", { name: "Partir o coco a rir", exact: true })).toBeAttached();
  assert.deepEqual(expressions.state.writes, []);
  // Her pencil makes the card its own editor; the tick sends the whole expression, as the old form did.
  const saved = [];
  await expressions.page.route("**/admin/expressions/original-1", route => {
    const data = route.request().postDataJSON();
    saved.push(data);
    const { updatedAt, ...input } = data;
    return route.fulfill({ json: { expression: { ...input, id: "original-1", published: 0, sortOrder: 0, createdAt: updatedAt, updatedAt: "2026-10-14T00:00:00.000Z" } } });
  });
  const card = expressions.page.locator('[data-expression-id="original-1"]');
  await card.getByRole("button", { name: "Edit", exact: true }).click();
  await card.getByLabel("Quer dizer", { exact: true }).fill("Rir muitíssimo.");
  await expressions.page.keyboard.press("Escape"); await expect(card.getByText("Discard your changes?")).toBeVisible(); await expressions.page.keyboard.press("Escape"); // typed text survives a stray Escape
  await card.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(card.getByRole("button", { name: "Edit", exact: true })).toBeFocused();
  assert.deepEqual(saved, [{ expression: "Partir o coco a rir", meaningPt: "Rir muitíssimo.", meaningEn: "To split your sides laughing", literalEn: "To crack the coconut laughing",
    examples: ["Com aquela história, partimos o coco a rir."], notes: "", sourceUrl: "", tags: ["Humor"], imageUrl: "", imageAlt: "", updatedAt: "2026-10-13T00:00:00.000Z" }]);
  await expect(card).toContainText("Rir muitíssimo.");
  assert.deepEqual(expressions.state.errors, []);
  await expressions.page.close();

  // Her profile keeps sign-out and account changes together. Email stays
  // unchanged until its proof link returns and renews this teacher's session.
  const accountFixture = await fixture(390);
  const accountPage = accountFixture.page;
  const accountState = accountFixture.state;
  await accountPage.locator(".teacher-more").click();
  await accountPage.getByRole("tab", { name: "Settings", exact: true }).click();
  const account = accountPage.getByRole("region", { name: "Your profile", exact: true });
  await account.getByRole("button", { name: "Send reset link", exact: true }).click();
  await expect(account.getByRole("status")).toContainText(teacher.email);
  assert.deepEqual(accountState.accountWrites.at(-1), { path: "/auth/forgot", data: { email: teacher.email } });
  await account.getByRole("button", { name: "Change email", exact: true }).click();
  const nextEmail = "verified-teacher@example.invalid";
  await account.getByLabel("Sign-in email", { exact: true }).fill(nextEmail);
  await account.getByRole("button", { name: "Send confirmation link", exact: true }).click();
  await expect(account.getByRole("status")).toContainText(nextEmail);
  await expect(account.getByText(teacher.email, { exact: true })).toBeVisible();
  assert.deepEqual(accountState.accountWrites.at(-1), {
    path: "/me/email", data: { email: nextEmail }, authorization: "Bearer isolated-teacher-fixture",
  });
  await accountPage.goto(`${base}/book/?view=lessons&emailToken=isolated-teacher-email-proof`);
  await expect(accountPage.locator("#teacher-tab-settings")).toHaveAttribute("aria-selected", "true");
  await expect(account.getByRole("status")).toContainText("Your sign-in email has been updated");
  await expect(account.getByText(nextEmail, { exact: true })).toBeVisible();
  assert.equal(new URL(accountPage.url()).pathname, "/schedule/");
  assert.equal(new URL(accountPage.url()).searchParams.has("emailToken"), false);
  assert.equal(await accountPage.evaluate(() => localStorage.getItem("ines-student-session")), "isolated-renewed-teacher-fixture");
  assert.deepEqual(accountState.accountWrites.at(-1), {
    path: "/me/email/confirm", data: { token: "isolated-teacher-email-proof" }, authorization: "Bearer isolated-teacher-fixture",
  });
  await account.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(accountPage.locator(".teacher-workspace")).toBeHidden();
  assert.equal(await accountPage.evaluate(() => localStorage.getItem("ines-student-session")), null);
  assert.deepEqual(accountState.errors, []);
  await accountPage.close();

  // A notice that only tells her something (11 November 2026, Dan): it says
  // it all, a first lesson's note too, so its one button is the cross; inside
  // the student's card it does not say their name again, the cross ends its
  // first line, and it takes the notice away for all her devices.
  {
    const width = 1280;
    const { page, state } = await fixture(width);
    state.students.push({ id: "roman", name: "Roman", email: "roman@example.invalid", phone: "", signedIn: true, hasCard: true, cardForAllLessons: true, nextLessonAt: "2026-09-09T17:00:00.000Z", upcoming: 1, unpaidUpcoming: 0, weekly: 0, hasLessons: true });
    state.bookings.push({ ...lesson("roman-moved", "Roman", "2026-09-09T17:00:00Z", "porto", 90), student_id: "roman", student_changed_at: "2026-09-06T20:00:00Z", previous_starts_at: "2026-09-08T17:00:00Z" });
    state.bookings.push({ ...lesson("lia-first", "Lia", "2026-09-10T15:00:00Z"), first_lesson: 1, notes: "Beginner, keen on speaking" });
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator(".teacher-needs-you:visible .teacher-notice").filter({ hasText: "Roman changed their lesson" })).toBeVisible();
    const first = page.locator(".teacher-needs-you:visible .teacher-notice").filter({ hasText: "Lia’s first lesson" });
    await expect(first.locator(".teacher-notice__note")).toHaveText("Their note Beginner, keen on speaking");
    assert.deepEqual(await first.getByRole("button").evaluateAll((buttons) => buttons.map((button) => button.getAttribute("aria-label"))), ["Dismiss: Lia’s first lesson"]);
    await page.getByRole("tab", { name: /^Students/ }).click();
    const roman = await openStudentCard(page, "Roman");
    const notice = roman.locator(".teacher-notice");
    await expect(notice.locator(".teacher-notice__title")).toHaveText("Changed their lesson");
    const cross = notice.getByRole("button", { name: "Dismiss: Roman changed their lesson", exact: true });
    // No View: the notice already says it all.
    await expect(notice.getByRole("button", { name: /^View/ })).toHaveCount(0);
    await cross.click();
    await expect(notice).toHaveCount(0);
    // The card hides the notice before the save reaches the fixture.
    await expect.poll(() => state.writes.filter((entry) => entry.path === "/admin/needs-you/dismiss").map((entry) => entry.data))
      .toEqual([{ key: `changed:roman-moved:${Date.parse("2026-09-06T20:00:00Z")}` }]);
    await expect(roman.getByRole("button", { name: "Open Roman’s profile", exact: true })).toBeFocused();
    await noOverflow(page);
    assert.deepEqual(state.errors, []);
    await page.close();
  }

  const student = await fixture(390, { student: true });
  await student.page
    .getByRole("status")
    .filter({ hasText: "This page is for Inês" })
    .waitFor();
  await expect(student.page.locator(".teacher-workspace")).toHaveCount(0);
  assert.deepEqual(student.state.writes, []);
  await student.page.close();
  }
  console.log(
    `Teacher calendar passed${qaShard ? ` (shard ${qaShard})` : ""} at 1280 and 390px: online-only days, extra hours, visible locations in 60/90-minute blocks, drag/keyboard/touch hours and time off, day-off switches, painted holidays, weekly lunch, past weeks, failed and coalesced saves, protected exceptions, exact hours, drafts, Porto moves, attendance, cancellation, student cards with their checks, invites and profiles, free prices, paid by hand and refunds, teacher email/password links and verified session renewal, and the access gate.`,
  );
} finally {
  await browser.close();
}
