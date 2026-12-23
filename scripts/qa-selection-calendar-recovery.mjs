import assert from "node:assert/strict";
import { chromium, firefox, webkit, expect } from "@playwright/test";

// All account changes and booking replies are isolated. These tests never
// create accounts, send emails, change real lessons or contact payment providers.
const base = (process.env.QA_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
// Chromium in a release; another browser by hand, when a fault is that browser's.
const engine = process.env.QA_BROWSER ?? "chromium";
const browserType = { chromium, firefox, webkit }[engine];
if (!browserType) throw new Error(`Unknown QA_BROWSER: ${engine}`);
const browser = await browserType.launch({ headless: true });
const student = { id: "continuity", name: "Ana Martins", email: "ana@example.invalid", nif: "", phone: "", timezone: "Europe/Lisbon", role: "student" };
const types = [
  { id: "trial", name: "Trial lesson", duration_minutes: 60, price_cents: 2000 },
  { id: "single", name: "Single lesson", duration_minutes: 60, price_cents: 2500 },
  { id: "long", name: "Long lesson", duration_minutes: 90, price_cents: 3500 }
];
const lesson = {
  reference: "PT-ACDEFG", status: "confirmed", startAt: "2026-10-05T10:00:00Z", endAt: "2026-10-05T11:00:00Z",
  location: "online", studentName: student.name, studentEmail: student.email, studentTimezone: student.timezone,
  notes: "", rescheduleCount: 0, sameDayFeeCents: 500, paymentStatus: "scheduled",
  lessonType: { id: "single", name: "Single lesson", durationMinutes: 60, priceCents: 2500 },
  isPast: false, sameDayFeeApplies: false, seriesId: null, manageToken: "fixture"
};
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization,content-type", "Access-Control-Allow-Methods": "GET,POST,OPTIONS" };

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

async function fixture(width, reply = async () => null, signed = true) {
  const context = await browser.newContext({ viewport: { width, height: 950 }, reducedMotion: "reduce", timezoneId: "Europe/Lisbon" });
  if (signed) await context.addInitScript(() => {
    if (!sessionStorage.getItem("isolated-account-initialised")) {
      localStorage.setItem("ines-student-session", "isolated-continuity");
      sessionStorage.setItem("isolated-account-initialised", "1");
    }
  });
  const errors = [];
  let inflight = 0;
  const idleWaiters = [];
  const waitForRoutes = () => inflight === 0 ? Promise.resolve() : new Promise(done => idleWaiters.push(done));
  await context.route(url => /^\/(me(?:\/|$)|auth\/|lesson-types$|availability$|bookings(?:\/|$)|series\/|admin\/)/.test(url.pathname), async route => {
    inflight += 1;
    try {
      const request = route.request(), path = new URL(request.url()).pathname;
      if (request.method() === "OPTIONS") return await route.fulfill({ status: 204, headers: cors });
      const answer = await reply(path, request);
      if (answer?.abort) return await route.abort();
      if (answer) return await route.fulfill({ headers: cors, ...answer });
      if (request.method() === "GET") {
        if (path === "/me/expressions") return await route.fulfill({ json: { expression: null, canPick: false, hasPublished: false, shuffleLabels: [] } });
        if (path === "/me/homework") return await route.fulfill({ json: { homework: [] } });
        if (path === "/me") return await route.fulfill({ headers: cors, json: { student, bookings: [lesson], series: [], sameDayFeeCents: 500 } });
        if (path === "/me/recurring-rates") return await route.fulfill({ headers: cors, json: { rates: {} } });
        if (path === "/lesson-types") return await route.fulfill({ headers: cors, json: { lessonTypes: types, postpay: false, paymentReady: true } });
        if (path === "/availability" || path === "/admin/lesson-availability") return await route.fulfill({ headers: cors, json: { slotsByDate: {}, horizonDays: 84, timeZone: "Europe/Lisbon" } });
        if (path === "/bookings/fixture") return await route.fulfill({ headers: cors, json: { booking: lesson, isPast: false, sameDayFeeApplies: false } });
        if (path === "/admin/availability") return await route.fulfill({ headers: cors, json: { rules: [], exceptions: [] } });
        // Her add-a-lesson form asks for her students when she reaches the email.
        if (path === "/admin/students") return await route.fulfill({ headers: cors, json: { students: [], cardsAccepted: false } });
        // An open student card is their dashboard, and reads their plan and notes.
        if (/^\/admin\/students\/[^/]+\/paintings$/.test(path)) return await route.fulfill({ headers: cors, json: { paintings: [] } });
        if (/^\/admin\/students\/[^/]+\/notes$/.test(path)) return await route.fulfill({ headers: cors, json: { plan: "", planUpdatedAt: null, lessons: [] } });
        if (path === "/admin/bookings") return await route.fulfill({ headers: cors, json: { bookings: [] } });
        if (path === "/admin/google-calendar") return await route.fulfill({ headers: cors, json: { configured: false, connected: false, needsReconnect: false, pending: 0 } });
        if (path === "/admin/exceptions/stretch") return await route.fulfill({ headers: cors, json: { stretches: [] } });
        if (path === "/admin/waitlist") return await route.fulfill({ headers: cors, json: { entries: [] } });
        if (path === "/admin/settings") return await route.fulfill({ headers: cors, json: { settings: {} } });
        if (path === "/admin/lesson-types") return await route.fulfill({ headers: cors, json: { lessonTypes: [] } });
        if (path === "/admin/snippets") return await route.fulfill({ headers: cors, json: { snippets: [], limit: 30 } });
        if (path === "/admin/series") return await route.fulfill({ headers: cors, json: { series: [] } });
      }
      errors.push(`Unexpected ${request.method()} ${path}`);
      return await route.abort();
    } finally {
      inflight -= 1;
      if (inflight === 0) while (idleWaiters.length) idleWaiters.shift()();
    }
  });
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  page.on("pageerror", error => errors.push(error.message));
  await page.clock.setFixedTime(new Date("2026-10-02T10:00:00Z"));
  return { page, context, errors, waitForRoutes };
}

async function check(state) {
  if (engine === "webkit") {
    await state.page.waitForLoadState("networkidle");
    // Next schedules link prefetch during browser idle time. Settle that work
    // before a hard reload, which otherwise interrupts it in WebKit.
    await state.page.evaluate(() => new Promise(resolve => {
      const finish = () => requestAnimationFrame(() => resolve(null));
      if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(finish);
      else finish();
    }));
    await state.page.waitForLoadState("networkidle");
  } else {
    await state.page.waitForLoadState("domcontentloaded");
    await state.waitForRoutes();
    await state.page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(null)))));
    await state.waitForRoutes();
  }
  assert.deepEqual(state.errors, []);
  const layout = await state.page.evaluate(() => ({
    width: innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
    outside: [...document.querySelectorAll("body *")].filter(element => {
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && (rect.left < -1 || rect.right > innerWidth + 1);
    }).slice(-20).map(element => ({ tag: element.tagName, className: element.className, text: element.textContent?.slice(0, 120) }))
  }));
  assert.equal(layout.scrollWidth <= layout.width + 1, true, JSON.stringify(layout));
}

function bookingDefaults(path) {
  if(path==='/lesson-types') return { json: {lessonTypes:types,postpay:true,paymentReady:true} };
  if(path==='/availability') return {json:{slotsByDate:{'2026-10-06':[{startAt:'2026-10-06T09:00:00Z',endAt:'2026-10-06T10:00:00Z'}]},timeZone:'Europe/Lisbon',horizonDays:84}};
  return null;
}

const unreadable = "We couldn’t read the booking system’s reply. Please try again.";
const teacher = { ...student, id: "teacher", name: "Inês", role: "teacher" };
const rules = [{ id: 1, weekday: 1, start_minute: 600, last_start_minute: 720 }];

function teacherDefaults(path) {
  if (path === "/me") return { json: { student: teacher, bookings: [], series: [] } };
  if (path === "/admin/availability") return { json: { rules, exceptions: [], settings: { slotIntervalMinutes: 30 } } };
  if (path === "/admin/students") return { json: { students: [], cardsAccepted: false } };
  return null;
}
const slot = (page, day, minute) => page.locator(`[data-slot-day="${day}"][data-slot-minute="${minute}"]`);
// A free time offers a choice at it; time off is one of its options.
async function takeOff(page, cell) {
  await cell.click();
  await page.locator(".teacher-slot-menu").getByRole("button", { name: "Time off", exact: true }).click();
}
async function monday(page) {
  await page.goto(`${base}/schedule/`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Edit hours", exact: true }).click();
  await page.getByRole("button", { name: "Next week", exact: true }).click();
  await page.getByRole("button", { name: "Monday 5 October, show lessons", exact: true }).click();
}
function exceptions(body) {
  return [
    ...(body.dayOff ? [{ id: 99, date: body.date, kind: "blocked", note: "", start_minute: null, end_minute: null }] : []),
    ...(body.blocks ?? []).map((block, id) => ({ id, date: body.date, kind: "blocked", note: "", start_minute: block.startMinute, end_minute: block.endMinute }))
  ];
}
function availability(starts, length, bufferMinutes = 0) {
  const slotsByDate = {};
  for (const startAt of starts) (slotsByDate[startAt.slice(0, 10)] ??= []).push({ startAt, endAt: new Date(Date.parse(startAt) + length * 60000).toISOString() });
  return { slotsByDate, timeZone: "Europe/Lisbon", horizonDays: 84, bufferMinutes };
}
const at = hour => new Date(Date.UTC(2026, 9, 6, 0, hour * 60)).toISOString();
async function choose(page, start) {
  await page.locator(`button[data-date-key="${start.slice(0, 10)}"]`).click();
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Lisbon", hour: "2-digit", minute: "2-digit" }).format(new Date(start));
  const part = page.locator(`.time-picker__parts input[value="${time < "14:00" ? "early" : "late"}"]`);
  if (await part.count()) await part.locator("..").click();
  await page.getByRole("button", { name: time, exact: true }).click();
}
async function startChoices(page, starts) {
  await page.goto(`${base}/book/?view=book`, { waitUntil: "domcontentloaded" });
  await selectRadio(page, "Single");
  for (let index = 0; index < starts.length; index++) {
    if (index) await page.getByRole("button", { name: "Add another lesson", exact: true }).click();
    await choose(page, starts[index]);
  }
}
async function selectRadio(page, name) {
  const radio = page.getByRole("radio", { name, exact: true });
  // Radios are visually hidden inside the real segmented labels. Tap the
  // visible label. A length check can immediately replace this bar with the
  // time picker; each case verifies the resulting selection and request.
  await radio.locator("..").click();
}
// The confirmation holds those choices in one row, which opens in place.
async function changeChoice(page, name) {
  await page.getByRole("button", { name: "Change lesson, place or length", exact: true }).click();
  await selectRadio(page, name);
}
// Her page has no site nav (9 November 2026): the wordmark in its banner is
// the one way out, and it leaves without a reload, as the nav did.
async function leaveForHome(page) {
  await page.getByRole("link", { name: "Português com a Inês, home", exact: true }).click();
  await expect(page).toHaveURL(`${base}/`);
}
async function chooseAccount(page, name) {
  await page.locator("#account-menu").waitFor({ state: "attached" });
  const toggle = page.locator("#account-menu-button");
  if (await toggle.isVisible() && await toggle.getAttribute("aria-expanded") !== "true") await toggle.click();
  await page.locator("#account-menu").getByRole("button", { name, exact: true }).click();
}
function acceptedBooking(request) {
  const body = request.postDataJSON();
  return { json: { booking: { ...lesson, startAt: body.startAt, endAt: new Date(Date.parse(body.startAt) + 90 * 60000).toISOString(), lessonType: { id: "long", name: "Long lesson", durationMinutes: 90, priceCents: 3500 } } } };
}
async function confirm(page) {
  await page.getByRole("button", { name: "Agree to terms & privacy", exact: true }).click();
  await page.locator(".booking-confirm-button").click();
  await expect(page.getByRole("heading", { name: "You’re booked in.", exact: true })).toBeVisible();
}

let cases = 0;
try {
  {
    const width = 390;
    // Free times stay reachable through the final partial week and when the
    // Worker's horizon grows beyond the browser's old 140-day request.
    for (const window of [
      { today: "2026-09-30", horizonDays: 84, lessonDay: "2026-12-22", earlierDay: "2026-10-01" },
      { today: "2026-10-02", horizonDays: 180, lessonDay: "2027-03-11", earlierDay: "2026-10-03" }
    ]) {
      const state = await fixture(width, async (path, request) => {
        if (path !== "/availability") return null;
        const query = new URL(request.url()).searchParams;
        // Match the Worker's range clamp, so an unrequested later slot cannot
        // make a short browser request appear to cover the whole horizon.
        const days = [window.earlierDay, window.lessonDay].filter(day =>
          day && day >= query.get("from") && day <= query.get("to"));
        return { json: {
          horizonDays: window.horizonDays,
          timeZone: "Europe/Lisbon",
          slotsByDate: Object.fromEntries(days.map(day => [day, [{
            startAt: `${day}T10:00:00Z`, endAt: `${day}T11:00:00Z`
          }]]))
        } };
      }, false);
      try {
        const { page } = state;
        await page.clock.setFixedTime(new Date(`${window.today}T10:00:00Z`));
        await page.goto(`${base}/book/?view=book`, { waitUntil: "domcontentloaded" });
        await expect(page.locator(`button[data-date-key="${window.earlierDay}"]`)).toBeEnabled();
        await expect(page.locator("#booking-calendar-weeks")).toHaveAttribute("aria-busy", "false");
        const target = page.locator(`button[data-date-key="${window.lessonDay}"]`);
        const next = page.getByRole("button", { name: "Later weeks", exact: true });
        for (let turns = 0; turns < Math.ceil(window.horizonDays / 28) && !await target.isVisible(); turns++) {
          await expect(next, `${window.lessonDay} must remain reachable`).toBeEnabled();
          const first = page.locator("button[data-date-key]").first();
          const before = await first.getAttribute("data-date-key");
          await next.click();
          await expect(first).not.toHaveAttribute("data-date-key", before);
        }
        await expect(target).toBeVisible();
        await expect(target).toBeEnabled();
        await target.click();
        await expect(page.getByRole("button", { name: "10:00", exact: true })).toBeVisible();
        await check(state); cases += 1;
      } finally { await state.context.close(); }
    }

    // A spring gap has no UTC instant for the intended time. Legacy skipped
    // values still identify the correct date; neither their shifted time nor
    // a normal skipped week's time should be invented in the date list.
    for (const skipped of [
      { startAt: "2027-03-28T01:30:00.000Z", label: "Sun 28 Mar" },
      { startAt: "2027-04-04T00:30:00.000Z", label: "Sun 4 Apr" }
    ]) {
      const startAt = "2027-03-21T01:30:00.000Z";
      const state = await fixture(width, async (path) => {
        if (path === "/availability") return { json: availability([startAt], 60) };
        if (path === "/bookings/series/preview") return { json: { bookable: [startAt], skipped: [skipped.startAt] } };
        return null;
      });
      try {
        const { page } = state;
        await page.clock.setFixedTime(new Date("2027-03-20T10:00:00Z"));
        await startChoices(page, [startAt]);
        await changeChoice(page, "Weekly");
        const warning = page.getByRole("region", { name: "Weekly lesson availability", exact: true });
        await expect(warning).toContainText("Not free");
        await expect(warning.locator(".booking-skipped > span")).toHaveText(skipped.label);
        await expect(warning.locator(".booking-skipped")).not.toContainText(/01:30|02:30/);
        await check(state); cases += 1;
      } finally { await state.context.close(); }
    }

    // A later lesson opens a run with a gap. The first date can still
    // change on its own (6 hours), but falls inside the weekly 14 hours.
    {
      const waiting = deferred(), writes = [], reads = [], moves = [];
      const starts = ["2026-10-12T08:00:00.000Z", "2026-10-19T16:00:00.000Z", "2026-11-02T17:00:00.000Z"];
      const bookings = starts.map((startAt, i) => ({
        ...lesson, reference: `weekly-${i}`, seriesId: "weekly", manageToken: i === 2 ? "fixture" : `earlier-${i}`,
        startAt, endAt: new Date(Date.parse(startAt) + 3600000).toISOString(), minimumNoticeHours: i ? 14 : 6,
        lessonType: { ...lesson.lessonType, priceCents: i === 1 ? 1800 : 2500 }
      }));
      const state = await fixture(width, async (path, request) => {
        if (path === "/me") return { json: { student, bookings, series: [{ id: "weekly", weekday: 1, minuteOfDay: 1020 }], minimumNoticeHours: 14 } };
        if (path === "/bookings/fixture") return { json: { booking: bookings[2], isPast: false, sameDayFeeApplies: false, recurring: true } };
        if (path === "/availability") {
          const query = new URL(request.url()).searchParams;
          if (query.has("series")) reads.push(query.has("manage"));
          return { json: availability([...starts, "2026-10-19T17:00:00.000Z"], 60) };
        }
        if (path === "/series/weekly/reschedule") {
          moves.push(request.postDataJSON().expectedMoving);
          // The device clock was ahead. A fresh account read resolves the
          // earlier lesson under the server's own clock and terms.
          bookings[0].seriesChangeLate = false;
          return { status: 409, json: { review: "dates", error: "The weekly dates have changed. Nothing has moved. Check the dates and choose a time again." } };
        }
        if (path === "/series/weekly/stop") {
          writes.push(request.postDataJSON());
          await waiting.promise;
          return { status: 409, json: { error: "Please review your lessons." } };
        }
        return null;
      });
      try {
        const { page } = state;
        await page.clock.setFixedTime(new Date("2026-10-12T00:00:00Z"));
        await page.goto(`${base}/book/?manage=fixture`, { waitUntil: "domcontentloaded" });
        const dialog = page.getByRole("dialog");
        await dialog.getByText("Mondays at 17:00 Porto time", { exact: true }).waitFor();
        await dialog.getByRole("button", { name: "Change lesson", exact: true }).click();
        await selectRadio(page, "Every week");
        await expect(dialog.locator(".slot-grid button[aria-pressed=true]")).toHaveText("17:00");
        await expect(dialog.locator("button[data-date-key='2026-10-19']")).toHaveAttribute("aria-pressed", "true");
        assert.deepEqual(reads, [false], "The authenticated weekly lookup needs no individual link");
        await expect(dialog.getByRole("button", { name: "Change every week" })).toBeDisabled();
        await dialog.getByRole("button", { name: "18:00" }).click();
        const changes = dialog.getByRole("list", { name: "Proposed lesson changes" }).getByRole("listitem");
        await expect(changes).toHaveCount(3);
        await expect(changes.first()).toContainText("Stays");
        await expect(changes.nth(1)).toContainText("€18");
        await expect(changes.last().locator("time").last()).toHaveAttribute("datetime", "2026-11-02T18:00:00.000Z");
        const move = dialog.getByRole("button", { name: "Change every week", exact: true });
        await move.click();
        await expect(dialog.getByRole("alert")).toContainText("Nothing has moved");
        await expect(move).toBeDisabled();
        await dialog.getByRole("button", { name: "18:00" }).click();
        await expect(changes.first().locator("time").last()).toHaveAttribute("datetime", "2026-10-19T17:00:00.000Z");
        assert.deepEqual(moves, [starts.slice(1)]);
        await move.click();
        await expect(move).toBeDisabled();
        assert.deepEqual(moves, [starts.slice(1), starts]);
        await dialog.getByRole("button", { name: "Back", exact: true }).click();
        await dialog.getByRole("button", { name: "Cancel lesson", exact: true }).click();
        await selectRadio(page, "Every week");
        const cancel = dialog.getByRole("button", { name: "Cancel 2 lessons" });
        await expect(cancel).toBeEnabled();
        await dialog.getByRole("button", { name: "Stop repeating" }).click();
        await expect(dialog.getByRole("button", { name: "Stopping…" })).toBeDisabled();
        await expect(cancel).toBeDisabled();
        await expect(dialog.getByRole("list", { name: "Lessons to keep" }).getByText("Stays", { exact: true })).toHaveCount(3);
        await page.keyboard.press("Escape");
        await expect(dialog).toBeVisible();
        waiting.resolve();
        await expect(dialog.getByRole("alert")).toContainText("Please review your lessons.");
        await expect(cancel).toBeEnabled();
        assert.deepEqual(writes, [{ cancelRemaining: false }]);
        // The evening before, the same account data can describe either
        // legacy lesson-day consent or current terms. Don't promise a count.
        await page.clock.setFixedTime(new Date("2026-10-11T22:00:00Z"));
        await page.goto(`${base}/book/?manage=fixture`, { waitUntil: "domcontentloaded" });
        await dialog.getByText("Mondays at 17:00 Porto time", { exact: true }).waitFor();
        await dialog.getByRole("button", { name: "Cancel lesson", exact: true }).click();
        await selectRadio(page, "Every week");
        await expect(dialog.getByText("May stay", { exact: true })).toBeVisible();
        await expect(dialog.getByRole("button", { name: "Cancel eligible lessons" })).toBeEnabled();
        await check(state); cases += 1;
      } finally { waiting.resolve(); await state.context.close(); }
    }

    // A failed older save cannot discard the latest complete date choice.
    // That a refused, lost or unreadable save each fails alike is proven in
    // scripts/test-reply-validation.mjs; the queue is proven here once.
    {
      const started = deferred(), waiting = deferred(), writes = [];
      const state = await fixture(width, async (path, request) => {
        if (path === "/admin/exceptions/day") {
          const body = request.postDataJSON(); writes.push(body);
          if (writes.length === 1) {
            started.resolve(); await waiting.promise;
            return { json: {} };
          }
          return { json: { ok: true, exceptions: exceptions(body) } };
        }
        return teacherDefaults(path);
      });
      try {
        const { page } = state;
        await monday(page);
        await takeOff(page, slot(page, 1, 600)); await started.promise;
        await takeOff(page, slot(page, 1, 630));
        await page.getByRole("switch", { name: "Day off, Monday 5 October", exact: true }).click();
        await page.getByRole("switch", { name: "Day off, Monday 5 October", exact: true }).click();
        waiting.resolve();
        await expect.poll(() => writes.length).toBe(2);
        await expect(slot(page, 1, 600)).toHaveAttribute("aria-pressed", "true");
        await expect(slot(page, 1, 630)).toHaveAttribute("aria-pressed", "true");
        // Each save names the date's rows as her page last read them: none, the first reply having been unreadable.
        assert.deepEqual(writes[1], { date: "2026-10-05", expectedIds: [], dayOff: false, blocks: [{ startMinute: 600, endMinute: 660 }] });
        await expect(page.locator(".teacher-week .teacher-save-state")).not.toHaveClass(/is-error/);
        await check(state); cases += 1;
      } finally { waiting.resolve(); await state.context.close(); }
    }

    // Rejected save contracts leave the saved calendar intact, without a
    // crash or false success. A new click can retry an idempotent date update.
    // Each unreadable shape is refused in scripts/test-reply-validation.mjs.
    {
      let writes = 0;
      const state = await fixture(width, async (path, request) => {
        if (path === "/admin/exceptions/day") return ++writes === 1 ? { json: {} } : { json: { ok: true, exceptions: exceptions(request.postDataJSON()) } };
        return teacherDefaults(path);
      });
      try {
        const { page } = state;
        await monday(page); await takeOff(page, slot(page, 1, 600));
        await expect(page.locator(".teacher-week .teacher-save-state")).toContainText(unreadable);
        await expect(slot(page, 1, 600)).toHaveAttribute("aria-pressed", "false");
        await check(state);
        await takeOff(page, slot(page, 1, 600));
        await expect(page.locator(".teacher-week .teacher-save-state")).not.toHaveClass(/is-error/);
        await expect(slot(page, 1, 600)).toHaveAttribute("aria-pressed", "true");
        await check(state); assert.equal(writes, 2); cases += 1;
      } finally { await state.context.close(); }
    }
    {
      let writes = 0;
      const state = await fixture(width, async (path, request) => {
        if (path === "/admin/availability" && request.method() === "POST") return ++writes === 1 ? { json: {} } : { json: { ok: true, count: request.postDataJSON().rules.length } };
        return teacherDefaults(path);
      });
      try {
        const { page } = state;
        await monday(page);
        await selectRadio(page, "Every week");
        await page.getByRole("button", { name: "Monday, show weekly hours", exact: true }).click();
        await slot(page, 1, 600).click();
        await expect(page.getByRole("alert").filter({ hasText: unreadable })).toBeVisible();
        await expect(page.getByText("Weekly hours saved.", { exact: false })).toHaveCount(0);
        await slot(page, 1, 630).click();
        await expect(page.getByText("Weekly hours saved.", { exact: false })).toBeVisible();
        await check(state); assert.equal(writes, 2); cases += 1;
      } finally { await state.context.close(); }
    }

    // Leaving the teacher page releases its queue before another account can
    // be signed in. An in-flight write may finish; no queued POST starts later.
    for (const session of ["", "replacement-session"]) {
      const started = deferred(), waiting = deferred(), writes = [];
      const state = await fixture(width, async (path, request) => {
        if (path === "/admin/exceptions/day") {
          const body = request.postDataJSON(); writes.push(body); started.resolve(); await waiting.promise;
          return { json: { ok: true, exceptions: exceptions(body) } };
        }
        return teacherDefaults(path);
      });
      try {
        const { page } = state;
        await monday(page); await takeOff(page, slot(page, 1, 600)); await started.promise;
        await takeOff(page, slot(page, 1, 630));
        await leaveForHome(page);
        await page.evaluate(value => {
          if (value) localStorage.setItem("ines-student-session", value); else localStorage.removeItem("ines-student-session");
          window.dispatchEvent(new StorageEvent("storage", { key: "ines-student-session", newValue: value || null }));
        }, session);
        const response = page.waitForResponse("**/admin/exceptions/day");
        waiting.resolve(); await response; await check(state);
        assert.equal(writes.length, 1);
        await expect(page).toHaveURL(`${base}/`);
        assert.equal(await page.evaluate(() => localStorage.getItem("ines-student-session")), session || null);
        cases += 1;
      } finally { waiting.resolve(); await state.context.close(); }
    }

    // Validate the complete selection after changing length, including the
    // gap and a selected current time that sorts before saved times.
    for (const mode of ["forward", "reverse", "chain", "buffer"]) {
      const starts = mode === "buffer" ? [at(9), at(10.5)] : [at(9), at(10), ...(mode === "chain" ? [at(11)] : [])];
      const order = mode === "reverse" ? [...starts].reverse() : starts;
      const posts = [];
      const state = await fixture(width, async (path, request) => {
        if (path === "/availability") {
          const long = new URL(request.url()).searchParams.get("lessonType") === "long";
          return { json: availability([...starts, at(13)], long ? 90 : 60, long && mode === "buffer" ? 30 : 0) };
        }
        if (path === "/bookings" && request.method() === "POST") { posts.push(request.postDataJSON()); return acceptedBooking(request); }
        return bookingDefaults(path);
      });
      try {
        const { page } = state;
        await startChoices(page, order);
        await changeChoice(page, "90-minute lesson · €35");
        await expect(page.locator(".booking-state-note--notice")).toContainText("too close to another chosen lesson");
        await check(state); assert.equal(posts.length, 0);
        if (mode === "forward" || mode === "buffer") {
          await expect(page.locator(".booking-confirm-button")).toHaveCount(0);
          await page.getByRole("button", { name: "Back to your selection", exact: true }).click();
        }
        await expect(page.locator(".booking-confirm-button")).toHaveText(mode === "chain" ? "Book 2 lessons & agree to pay" : "Book lesson & agree to pay");
        await confirm(page);
        assert.equal(posts.length, 1);
        assert.equal(posts[0].lessonType, "long");
        assert.deepEqual(posts[0].startAts ?? [posts[0].startAt], mode === "chain" ? [at(9), at(11)] : [at(9)]);
        await check(state); cases += 1;
      } finally { await state.context.close(); }
    }

    // Preserve choices while a length lookup fails, then recheck all of them
    // after retry or a legitimate verified renewal triggers a fresh lookup.
    for (const mode of ["current", "saved", "renewed"]) {
      const starts = [at(9), at(12)];
      const fresh = mode === "renewed" ? [at(15)] : mode === "current" ? [at(9), at(15)] : [at(12), at(15)];
      let reads = 0, posts = 0, switched = false;
      const state = await fixture(width, async (path, request) => {
        if (path === "/availability") {
          if (new URL(request.url()).searchParams.get("lessonType") !== "long") return { json: availability(starts, 60) };
          // The page looks up the other length while idle; that fails too, but
          // only lookups once the length changes count towards the failures.
          if (!switched || ++reads <= (mode === "current" ? 2 : 1)) return { status: 503, json: { error: "New length temporarily unavailable." } };
          return { json: availability(fresh, 90) };
        }
        if (path === "/bookings" && request.method() === "POST") { posts += 1; return acceptedBooking(request); }
        return bookingDefaults(path);
      });
      try {
        const { page } = state;
        await startChoices(page, starts);
        const previous = await page.locator(".booking-chosen-lessons").textContent();
        switched = true;
        await changeChoice(page, "90-minute lesson · €35");
        const warning = page.getByRole("status").filter({ hasText: "New length temporarily unavailable." });
        await expect(warning).toBeVisible();
        await expect(page.locator(".booking-chosen-lessons")).toHaveText(previous);
        if (mode === "renewed") {
          await page.evaluate(() => {
            const previousSession = localStorage.getItem("ines-student-session");
            localStorage.setItem("ines-student-session", "isolated-renewed");
            window.dispatchEvent(new CustomEvent("ines:student-session-change", { detail: { previousSession, studentId: "continuity" } }));
          });
        } else {
          await warning.getByRole("button", { name: "Try again", exact: true }).click();
          if (mode === "current") {
            await expect(warning).toBeVisible();
            await expect(page.locator(".booking-chosen-lessons")).toHaveText(previous);
            await warning.getByRole("button", { name: "Try again", exact: true }).click();
          }
        }
        await expect(warning).toHaveCount(0);
        await expect(page.locator(".booking-state-note--notice")).toContainText("not free for this lesson");
        assert.equal(posts, 0);
        if (mode === "saved") await expect(page.locator(".booking-confirm-button")).toHaveText("Book lesson & agree to pay");
        else await expect(page.locator(".booking-confirm-button")).toHaveCount(0);
        await check(state); cases += 1;
      } finally { await state.context.close(); }
    }

    // Retry may finish while another lesson is being added or changed. It
    // updates saved durations before offering times, and Back checks the
    // restored choice against the new availability and the entire selection.
    for (const mode of ["add", "change-taken", "change-overlap", "change-other-taken"]) {
      const starts = mode === "change-overlap" ? [at(9), at(10)] : [at(9), at(12)];
      const fresh = mode === "change-other-taken" ? [at(12), at(15)] : mode === "change-taken" ? [at(9), at(10), at(15)] : [at(9), at(10), at(12), at(15)];
      let reads = 0, switched = false;
      const posts = [];
      const state = await fixture(width, async (path, request) => {
        if (path === "/availability") {
          const long = new URL(request.url()).searchParams.get("lessonType") === "long";
          // As above, the idle lookup of the other length fails uncounted.
          if (long && (!switched || ++reads === 1)) return { status: 503, json: { error: "New length temporarily unavailable." } };
          return { json: availability(long ? fresh : [at(9), at(10), at(12), at(15)], long ? 90 : 60) };
        }
        if (path === "/bookings" && request.method() === "POST") { posts.push(request.postDataJSON()); return acceptedBooking(request); }
        return bookingDefaults(path);
      });
      try {
        const { page } = state;
        await startChoices(page, starts);
        switched = true;
        await changeChoice(page, "90-minute lesson · €35");
        const warning = page.getByRole("status").filter({ hasText: "New length temporarily unavailable." });
        await expect(warning).toBeVisible();
        await page.getByRole("button", { name: mode === "add" ? "Add another lesson" : mode === "change-overlap" ? "Change lesson 1" : "Change lesson 2", exact: true }).click();
        await warning.getByRole("button", { name: "Try again", exact: true }).click();
        await expect(warning).toHaveCount(0);
        if (mode === "add") {
          await page.locator('button[data-date-key="2026-10-06"]').click();
          await expect(page.getByRole("button", { name: "11:00", exact: true })).toHaveCount(0);
          await choose(page, at(15));
          await expect(page.locator(".booking-confirm-button")).toHaveText("Book 3 lessons & agree to pay");
        } else {
          await page.getByRole("button", { name: "Back to your selection", exact: true }).click();
          if (mode === "change-taken") {
            await expect(page.locator(".booking-state-note--notice")).toContainText("not free for this lesson");
            await expect(page.locator(".booking-confirm-button")).toHaveCount(0);
            await page.getByRole("button", { name: "Back to your selection", exact: true }).click();
          } else if (mode === "change-overlap") {
            await expect(page.locator(".booking-state-note--notice")).toContainText("too close to another chosen lesson");
          }
          await expect(page.locator(".booking-confirm-button")).toHaveText("Book lesson & agree to pay");
        }
        assert.equal(posts.length, 0);
        await confirm(page);
        assert.equal(posts[0].lessonType, "long");
        assert.deepEqual(posts[0].startAts ?? [posts[0].startAt], mode === "add" ? [at(9), at(12), at(15)] : [at(mode === "change-other-taken" ? 12 : 9)]);
        await check(state); cases += 1;
      } finally { await state.context.close(); }
    }

    // A submitted hold fixes all the choices shown beside its card form.
    // Test both the response delay and the mounted checkout, including repeat.
    for (const weekly of [false, true]) {
      const started = deferred(), waiting = deferred(), posts = [];
      const state = await fixture(width, async (path, request) => {
        if (path === "/bookings/series/preview") return { json: { bookable: [request.postDataJSON().startAt], skipped: [] } };
        if (path === "/bookings" && request.method() === "POST") {
          const body = request.postDataJSON(); posts.push(body); started.resolve(); await waiting.promise;
          return { json: { booking: { ...lesson, startAt: body.startAt, endAt: new Date(Date.parse(body.startAt) + 60 * 60000).toISOString(), status: "pending_payment" }, checkoutClientSecret: "cs_test_isolated_secret_placeholder" } };
        }
        return bookingDefaults(path);
      });
      await state.context.route("https://js.stripe.com/**", route => route.fulfill({ contentType: "application/javascript", body: 'window.Stripe = () => ({ initEmbeddedCheckout: async () => ({ mount(element) { element.textContent = "Isolated secure payment form"; }, destroy() {} }) });' }));
      try {
        const { page } = state;
        await startChoices(page, [at(9)]);
        if (weekly) await changeChoice(page, "Weekly");
        await page.getByRole("button", { name: "Agree to terms & privacy", exact: true }).click();
        await page.locator(".booking-confirm-button").click(); await started.promise;
        const lessonRow = page.getByLabel("Your lesson", { exact: true });
        for (const control of await lessonRow.locator("button, input").all()) await expect(control).toBeDisabled();
        await expect(page.getByRole("button", { name: "Change date or time", exact: true })).toBeDisabled();
        if (weekly) for (const name of ["60-minute lesson · €25", "Online"]) await expect(page.getByRole("radio", { name, exact: true })).toBeChecked();
        waiting.resolve();
        await expect(page.locator(".booking-payment__mount")).toHaveText("Isolated secure payment form");
        await expect(lessonRow).toContainText("60 mins · Online · €25");
        await expect(page.getByRole("button", { name: /^Change / })).toHaveCount(0);
        await expect(page.getByRole("button", { name: weekly ? "Add a second weekly time" : "Add another lesson", exact: true })).toHaveCount(0);
        await expect(page.locator(".booking-payment .booking-payment-facts")).toContainText("Your time is held while you save a card");
        assert.equal(posts.length, 1);
        assert.equal(posts[0].lessonType, "single"); assert.equal(posts[0].location, "online");
        assert.equal(posts[0].expectedPriceCents, 2500); assert.equal(posts[0].repeat, weekly ? 4 : undefined);
        await check(state);
        cases += 1;
      } finally { waiting.resolve(); await state.context.close(); }
    }

    // An unreadable address confirmation cannot corrupt the active session;
    // an unreadable send acknowledgment leaves the student's edit intact.
    for (const mode of ["pending", "session"]) {
      let writes = 0;
      const state = await fixture(width, async path => {
        if (path === "/me/email") { writes += 1; return { json: { ok: true, pending: { invalid: true } } }; }
        if (path === "/me/email/confirm") { writes += 1; return { json: { student: { ...student, email: "verified@example.invalid" }, session: { invalid: true } } }; }
        return null;
      });
      try {
        const { page } = state;
        await page.goto(`${base}/book/?view=lessons${mode === "session" ? "&emailToken=isolated" : ""}`, { waitUntil: "domcontentloaded" });
        if (mode === "pending") {
          await chooseAccount(page, "Edit details");
          await page.getByRole("button", { name: "Change email", exact: true }).click();
          await page.getByLabel("Email", { exact: true }).fill("updated@example.invalid");
          await page.getByRole("button", { name: "Send confirmation link", exact: true }).click();
          await expect(page.getByLabel("Email", { exact: true })).toHaveValue("updated@example.invalid");
        }
        await expect(page.getByRole("alert").filter({ hasText: unreadable })).toBeVisible();
        assert.equal(writes, 1);
        assert.equal(await page.evaluate(() => localStorage.getItem("ines-student-session")), "isolated-continuity");
        await expect(page.getByText("That’s your email address updated.", { exact: true })).toHaveCount(0);
        await check(state); cases += 1;
      } finally { await state.context.close(); }
    }

    // Do not clear an arranged booking or report an emailed lesson unless
    // the server has supplied a booking acknowledgment. No automatic retry.
    {
      let writes = 0;
      const state = await fixture(width, async (path, request) => {
        if (path === "/admin/bookings" && request.method() === "POST") { writes += 1; return { json: {} }; }
        if (path === "/admin/students") return { json: { students: [{ id: "rui", name: "Rui", email: "rui@example.invalid", phone: "", signedIn: false, awaitingWelcome: true }], cardsAccepted: false } };
        if (path === "/admin/lesson-availability") return bookingDefaults("/availability");
        return teacherDefaults(path);
      });
      try {
        const { page } = state;
        await page.goto(`${base}/schedule/`, { waitUntil: "domcontentloaded" });
        await page.getByRole("tab", { name: /^Students/ }).click();
        await page.getByRole("button", { name: "Open Rui’s profile", exact: true }).click();
        const rui = page.locator('.teacher-setup[data-student-id="rui"]');
        await rui.getByRole("button", { name: "Add a lesson for Rui", exact: true }).click();
        // A student not yet signed in adds their lesson in their own card.
        const form = rui.getByRole("region", { name: "Rui’s profile", exact: true }).locator(".teacher-manual-form");
        await form.getByRole("button", { name: "Tuesday 6 October", exact: true }).click();
        const chosenTime = form.getByRole("button", { name: "10:00 Porto time", exact: true });
        await chosenTime.click();
        await form.getByRole("button", { name: /^Add lesson( and email student)?$/ }).click();
        await expect(page.getByRole("alert").filter({ hasText: unreadable })).toBeVisible();
        await expect(chosenTime).toHaveAttribute("aria-pressed", "true");
        await expect(rui.locator(".teacher-setup__notice")).toBeHidden();
        await check(state); assert.equal(writes, 1); cases += 1;
      } finally { await state.context.close(); }
    }

    // Mutation replies are validated before creating a confirmation or
    // replacing a managed lesson. Preserve the view; do not repeat a write.
    // Every reply shape is refused in scripts/test-reply-validation.mjs; here
    // one booking, one cancellation and one weekly move, each with a screen
    // of its own, show the view kept, nothing reported done and no second write.
    for (const mode of ["create-date", "cancel", "move-series"]) {
      let writes = 0;
      const weekly = { id: "weekly", weekday: 1, minuteOfDay: 660, occurrences: 4, openEnded: false, upcoming: 1 };
      const current = { ...lesson, ...(mode === "move-series" ? { seriesId: "weekly" } : {}) };
      const state = await fixture(width, async (path, request) => {
        if (path === "/me" && mode === "move-series") return { json: { student, bookings: [current], series: [weekly] } };
        if (path === "/bookings/fixture") return { json: { booking: current, isPast: false, sameDayFeeApplies: false, recurring: mode === "move-series" } };
        if (path === "/bookings" && request.method() === "POST") { writes += 1; return { json: { booking: { ...lesson, startAt: "not-a-date" } } }; }
        if (path === "/bookings/fixture/cancel") { writes += 1; return { json: { booking: { ...lesson, lessonType: null }, sameDayFeeApplied: false } }; }
        if (path === "/series/weekly/reschedule") { writes += 1; return { json: { ok: true, moved: 1, bookings: [null], kept: [] } }; }
        return bookingDefaults(path);
      });
      try {
        const { page } = state;
        if (mode === "create-date") {
          await startChoices(page, [at(9)]);
          await page.getByRole("button", { name: "Agree to terms & privacy", exact: true }).click();
          await page.locator(".booking-confirm-button").click();
          await expect(page.locator(".booking-confirm-button")).toBeEnabled();
          await expect(page.getByRole("heading", { name: "You’re booked in.", exact: true })).toHaveCount(0);
        } else {
          await page.goto(`${base}/book/?manage=fixture`, { waitUntil: "domcontentloaded" });
          const dialog = page.getByRole("dialog");
          if (mode === "cancel") {
            await dialog.getByRole("button", { name: "Cancel lesson", exact: true }).click();
            await dialog.getByRole("button", { name: "Yes, cancel it", exact: true }).click();
            await expect(dialog.locator(".lesson-manage-dialog__lesson")).toContainText("Monday, 5 October 2026, 11:00");
          } else {
            await dialog.getByRole("button", { name: "Change lesson", exact: true }).click();
            await dialog.getByRole("radio", { name: "Every week", exact: true }).check();
            await choose(page, at(9));
            await dialog.getByRole("button", { name: "Change every week", exact: true }).click();
            // The change form names the lesson as it stands in its short form.
            await expect(dialog.locator(".managed-lesson__current-time")).toContainText("Mondays at 11:00");
          }
          await expect(dialog.getByRole("heading", { name: "All sorted", exact: true })).toHaveCount(0);
        }
        await expect(page.getByRole("alert").filter({ hasText: unreadable })).toBeVisible();
        await check(state); assert.equal(writes, 1); cases += 1;
      } finally { await state.context.close(); }
    }

    // Bad rows inside otherwise well-formed containers used to crash a whole
    // page or invent skipped dates. Each bad row is refused in
    // scripts/test-reply-validation.mjs; here a student's account and Inês's
    // hours show the alert, keep the account and retry, and a weekly preview
    // says it could not check rather than inventing a date.
    for (const malformed of ["account-booking", "teacher-exception", "preview-skipped"]) {
      let recovered = false;
      const state = await fixture(width, async (path, request) => {
        if (!recovered) {
          if (path === "/me" && malformed === "account-booking") return { json: { student, bookings: [null], series: [] } };
          if (path === "/admin/availability" && malformed === "teacher-exception") return { json: { rules, exceptions: [null] } };
          if (path === "/bookings/series/preview") return { json: { bookable: [request.postDataJSON().startAt], skipped: [null] } };
        }
        if (path === "/bookings/series/preview") return { json: { bookable: [request.postDataJSON().startAt], skipped: [] } };
        return malformed.startsWith("teacher-") ? teacherDefaults(path) : bookingDefaults(path);
      });
      try {
        const { page } = state;
        if (malformed === "preview-skipped") {
          await startChoices(page, [at(9)]);
          await changeChoice(page, "Weekly");
          await expect(page.getByRole("status").filter({ hasText: "We couldn’t check the later weeks just now." })).toBeVisible();
          await expect(page.getByText("Thu 1 Jan", { exact: false })).toHaveCount(0);
          const agree = page.getByRole("button", { name: "Agree to terms & privacy", exact: true });
          await expect(agree).toBeDisabled();
          await expect(page.locator(".booking-confirm-button")).toBeDisabled();
          recovered = true;
          await page.getByRole("button", { name: "Try again", exact: true }).press("Enter");
          const review = page.getByRole("region", { name: "Weekly lesson availability", exact: true });
          await expect(review.locator("time")).toBeVisible();
          assert.equal(Date.parse(await review.locator("time").getAttribute("datetime")), Date.parse(at(9)));
          await expect(review.getByRole("button", { name: "Try again" })).toHaveCount(0);
          await expect(agree).toBeEnabled();
          await expect(agree).toHaveAttribute("aria-pressed", "false");
          await expect(page.getByRole("radio", { name: "4 weeks", exact: true })).toBeChecked();
          await agree.click();
          await selectRadio(page, "6 weeks");
          await expect(agree).toBeEnabled();
          await expect(agree).toHaveAttribute("aria-pressed", "false");
          await expect(page.locator(".booking-confirm-button")).toBeDisabled();
        } else {
          await page.goto(`${base}${malformed.startsWith("teacher-") ? "/schedule/" : "/book/?view=lessons"}`, { waitUntil: "domcontentloaded" });
          const warning = page.getByRole("alert").filter({ hasText: malformed.startsWith("account-") ? "account just now" : unreadable });
          await expect(warning).toBeVisible();
          if (malformed === "account-booking") await expect(page.locator(".lesson-overview__empty")).toHaveCount(0);
          await check(state);
          assert.equal(await page.evaluate(() => localStorage.getItem("ines-student-session")), "isolated-continuity");
          recovered = true;
          if (malformed.startsWith("teacher-")) {
            await page.getByRole("button", { name: "Try again", exact: true }).click();
            await expect(page.getByRole("button", { name: "Edit hours", exact: true })).toBeVisible();
          } else {
            await warning.getByRole("button", { name: "Try again", exact: true }).click();
            await expect(page.locator("#account-menu-button")).toBeAttached();
          }
          await expect(warning).toHaveCount(0);
        }
        await check(state); cases += 1;
      } finally { await state.context.close(); }
    }
  }
  console.log(`${cases} isolated selection and teacher recovery cases passed in ${engine} at 390px.`);
} finally { await browser.close(); }
