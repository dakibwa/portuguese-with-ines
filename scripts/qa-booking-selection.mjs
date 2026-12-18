import { chromium } from "playwright";
import { expect } from "@playwright/test";
import assert from "node:assert/strict";

// Browser choices and request boundaries use isolated fixtures; the matching
// atomic SQL, signed webhooks and email grouping run in integration-test.mjs.
const base = (process.env.QA_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const out = "tmp/qa/selection";
const browser = await chromium.launch({ headless: true });
const types = [
  { id: "trial", slug: "trial", name: "Trial lesson", description: "", duration_minutes: 60, price_cents: 2000 },
  { id: "single", slug: "single", name: "Single lesson", description: "", duration_minutes: 60, price_cents: 2500 },
  { id: "long", slug: "long", name: "Long lesson", description: "", duration_minutes: 90, price_cents: 3500 }
];
const addWeeks = (start, index) => new Date(Date.parse(start) + index * 7 * 86400000).toISOString();
try {
  for (const width of [390, 1280]) {
    // A student on Porto's clock: elsewhere every time shows on the browser's
    // own, so exact time labels would depend on the machine running the check.
    const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce", timezoneId: "Europe/Lisbon" });
    // Nothing said yet about where they live, so their first online booking asks.
    const student = { id: "selection-preview", name: "Preview Student", email: "preview@example.invalid", phone: "", timezone: "Europe/Lisbon", role: "student", residence: "" };
    const requests = [];
    let bookings = [], series = [], rejectNext = false, rates = { 60: 1500 }, onlineOnly = true;
    let terms = { minimumNoticeHours: 14, sameDayFeeCents: 500, noShowFeeCents: 500 };
    let skippedStart = "", review = "", deliveryAddress = student.email;
    let expressionsOpenToStudents = true;
    const sampleExpression = {
      id: "expr-week-1",
      expression: "Dar com a língua nos dentes",
      meaningPt: "Contar um segredo sem querer.",
      meaningEn: "To spill the beans",
      literalEn: "To hit your teeth with your tongue",
    };
    const availabilityPlaces = [];
    const json = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    await context.addInitScript(() => localStorage.setItem("ines-student-session", "isolated-selection-fixture"));
    await context.route("**/me/expressions", route => route.fulfill({ json: { expression: null, canPick: false, hasPublished: false, shuffleLabels: [] } }));
    await context.route("**/me/homework", route => route.fulfill({ json: { homework: [] } }));
    await context.route("**/me", route => json(route, { student, bookings, series, sameDayFeeCents: 500, cardsAccepted: true, connectionCountry: "US" }));
    await context.route("**/me/recurring-rates", route => json(route, { rates }));
    let pendingTerms;
    let holdTerms = width === 390;
    await context.route("**/lesson-types", route => {
      if (holdTerms) {
        pendingTerms = route;
        return;
      }
      return json(route, {
        lessonTypes: types, ...terms,
        paymentMode: "postpay",
        postpay: true,
        paymentReady: true,
        expressionsOpenToStudents,
        expressionOfTheWeek: expressionsOpenToStudents ? sampleExpression : null,
      });
    });
    await context.route("**/availability?*", route => {
      const url = new URL(route.request().url());
      availabilityPlaces.push(url.searchParams.get("location") ?? "online");
      const type = types.find(type => type.id === url.searchParams.get("lessonType")) ?? types[1];
      const slotsByDate = {};
      for (let index = 0; index < 56; index++) {
        const date = new Date(Date.UTC(2026, 8, 14 + index));
        if ([0, 6].includes(date.getUTCDay())) continue;
        const key = date.toISOString().slice(0, 10);
        if (onlineOnly && key === "2026-09-14" && url.searchParams.get("location") === "porto") continue;
        slotsByDate[key] = [9, 10, 14, 16].map(hour => ({
          startAt: new Date(Date.UTC(2026, 8, 14 + index, hour)).toISOString(),
          endAt: new Date(Date.UTC(2026, 8, 14 + index, hour, type.duration_minutes)).toISOString()
        }));
      }
      return json(route, { slotsByDate, timeZone: "Europe/Lisbon", ...terms, horizonDays: 84, lessonType: type });
    });
    await context.route("**/bookings/series/preview", route => {
      const body = route.request().postDataJSON();
      const dates = Array.from({ length: body.weeks ?? 12 }, (_, i) => addWeeks(body.startAt, i));
      return json(route, { weeks: body.weeks, openEnded: body.weeks === null,
        bookable: dates.filter(date => date !== skippedStart), skipped: dates.filter(date => date === skippedStart) });
    });
    await context.route("**/bookings", route => {
      const body = route.request().postDataJSON();
      requests.push(body);
      if (review === "dates") {
        skippedStart = "";
        review = "terms";
        return json(route, { review: "dates", error: "The weekly dates have changed." }, 409);
      }
      if (review === "terms") {
        terms = { minimumNoticeHours: 48, sameDayFeeCents: 1200, noShowFeeCents: 1500 };
        review = "";
        return json(route, { review: "terms", error: "The fees or notice period have changed." }, 409);
      }
      // The Worker keeps where they live, as it says it with each online booking.
      if (typeof body.residence === "string") student.residence = body.residence;
      if (rejectNext) { rejectNext = false; return json(route, { error: "A selected time has just been taken. Nothing has been booked; please review your dates." }, 409); }
      const starts = body.startAts ?? [body.startAt];
      const repeating = "repeat" in body;
      const type = types.find(type => type.id === body.lessonType);
      series = repeating ? starts.map((start, index) => ({
        id: `series-${index}`, lessonTypeId: type.id, lessonType: { id: type.id, name: type.name, durationMinutes: type.duration_minutes, priceCents: body.expectedPriceCents },
        weekday: new Date(start).getUTCDay(), minuteOfDay: 600, location: body.location,
        occurrences: body.repeat, upcomingCount: body.repeat ?? 12, nextStartAt: start, filledTo: "2026-10-06", status: "active"
      })) : [];
      bookings = starts.flatMap((start, index) => Array.from({ length: repeating ? body.repeat ?? 12 : 1 }, (_, i) => ({
        reference: `PREVIEW-${index}-${i}`, status: "confirmed", startAt: addWeeks(start, i),
        endAt: new Date(Date.parse(addWeeks(start, i)) + type.duration_minutes * 60000).toISOString(),
        lessonType: { id: type.id, name: type.name, durationMinutes: type.duration_minutes, priceCents: body.expectedPriceCents },
        location: body.location, notes: "", studentName: student.name, studentEmail: deliveryAddress, studentTimezone: student.timezone,
        paymentStatus: body.expectedPriceCents === 0 ? "free" : "scheduled", amountCents: body.expectedPriceCents, isPast: false,
        seriesId: repeating ? `series-${index}` : null, manageToken: `fixture-${index}-${i}`, sameDayFeeApplies: false
      }))).sort((a, b) => a.startAt.localeCompare(b.startAt));
      return json(route, { booking: bookings[0], selection: {
        booked: bookings.map(row => row.startAt), skipped: [], recurring: repeating, weeks: body.repeat ?? null, weeklyTimes: series.length
      } }, 201);
    });
    // A lesson's own details, as its manage link reads them.
    await context.route("**/bookings/fixture-*", route => {
      const booking = bookings.find(row => route.request().url().endsWith(row.manageToken));
      return json(route, { booking: { ...booking, rescheduleCount: 0, sameDayFeeCents: 500, sameDayFeeAutomatic: false }, isPast: false,
        sameDayFeeApplies: false, sameDayFeeAutomatic: false, changeLocked: false, refundOnCancel: false, recurring: false,
        durationPrices: rates, paymentsDue: { lesson: null, sameDayFee: null } });
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.clock.setFixedTime(new Date("2026-09-11T12:00:00Z"));
    async function start(recurring = false) {
      await page.goto(`${base}/book/?view=book`, { waitUntil: "domcontentloaded" });
      await page.getByRole("radio", { name: recurring ? "Weekly" : "Single", exact: true }).press("Space");
    }
    async function choosePart(time) {
      const part = page.locator(`.time-picker__parts input[value="${time < "14:00" ? "early" : "late"}"]`);
      if (await part.count()) await part.check();
    }
    async function choose(date, time = "10:00") {
      await page.locator(`button[data-date-key="${date}"]`).click();
      await choosePart(time);
      await page.getByRole("button", { name: time, exact: true }).click();
      await page.locator("#booking-confirmation-stage").waitFor();
    }
    // The phone also opens the terms with several lessons selected. qa-flow
    // covers the dialog on desktop and phone, before and after agreeing.
    async function confirm(count, { readTerms = false } = {}) {
      const button = page.getByRole("button", { name: `Book ${count} lessons & agree to pay`, exact: true });
      await button.waitFor();
      assert.equal(await button.isDisabled(), true, "Explicit consent is required for the whole selection");
      const agreement = page.getByRole("button", { name: "Agree to terms & privacy", exact: true });
      assert.equal(await agreement.getAttribute("aria-pressed"), "false", "Agreement starts unselected");
      await agreement.click();
      assert.equal(await agreement.getAttribute("aria-pressed"), "true");
      assert.equal(await button.isEnabled(), true);
      await agreement.press("Space");
      assert.equal(await agreement.getAttribute("aria-pressed"), "false", "Agreement can be withdrawn with the keyboard");
      assert.equal(await button.isDisabled(), true);
      await agreement.press("Enter");
      if (readTerms) await readTheTerms(agreement);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `Terms and agreement fit at ${width}px`);
      await button.click();
    }
    async function readTheTerms(agreement) {
      await page.locator(".booking-agreement__control").getByRole("link", { name: "terms & privacy", exact: true }).click();
      await expect(page.locator("#terms-privacy[open]")).toContainText(`${terms.minimumNoticeHours} hours`);
      assert.equal(await page.locator(".booking-information details").count(), 0);
      assert.equal(await page.getByRole("dialog", { name: "Terms & privacy", exact: true }).count(), 1);
      // The section headings are lilac eyebrows, capitalised by CSS; read the words.
      assert.equal(await page.locator(".policy-information h2").first().textContent(), "Booking");
      assert.equal(await agreement.getAttribute("aria-pressed"), "true", "Reading the terms keeps the selection and agreement");
      await page.getByRole("button", { name: "Close terms & privacy", exact: true }).click();
    }
    async function checkOverflow() {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `No overflow at ${width}px`);
    }
    await start();
    await choose("2026-09-14");
    if (holdTerms) {
      const confirmButton = page.getByRole("button", { name: "Book lesson & agree to pay", exact: true });
      await expect(confirmButton).toBeDisabled();
      await expect(page.locator("#booking-payment-summary")).toContainText("Checking lesson prices and payment terms");
      holdTerms = false;
      await pendingTerms.abort();
      await page.locator("#booking-confirmation-stage").getByRole("button", { name: "Try again" }).click();
      await expect(page.getByRole("button", { name: "Agree to terms & privacy" })).toBeVisible();
      await expect(confirmButton).toBeDisabled();
    }
    await page.getByRole("radio", { name: "In Porto", exact: true }).check();
    await expect.poll(() => availabilityPlaces.includes("porto")).toBe(true);
    // In Porto the day is marked online only and its times are shown, not offered.
    await expect(page.locator('button[data-date-key="2026-09-14"]')).toHaveAttribute("aria-label", /, online only, 4 times$/);
    await page.getByText("Online only on this day", { exact: true }).waitFor();
    await choosePart("10:00");
    assert.equal(await page.getByRole("button", { name: "10:00", exact: true }).count(), 0, "An online-only time cannot be chosen in Porto");
    // Switch to online is pressing Online: the place changes, the day stays.
    await page.getByRole("button", { name: "Switch to online", exact: true }).click();
    await expect(page.getByRole("radio", { name: "Online", exact: true })).toBeChecked();
    await choosePart("10:00");
    await page.getByRole("button", { name: "10:00", exact: true }).click();
    assert.deepEqual(requests, [], "Switching places never submits an unavailable lesson");
    await page.getByRole("button", { name: "Agree to terms & privacy", exact: true }).click();
    // Online, they say where they live: nothing is chosen for them, Portugal
    // and their connection's country come first, and booking waits for it.
    const residence = page.getByRole("combobox", { name: "Where you live" });
    await expect(residence).toHaveValue("");
    await residence.click();
    const options = page.getByRole("listbox", { name: "Countries" }).getByRole("option");
    await expect(options.first()).toHaveAccessibleName("Portugal");
    await expect(options.nth(1)).toHaveAccessibleName("United States");
    await expect(page.getByRole("button", { name: "Book lesson & agree to pay", exact: true })).toBeDisabled();
    await residence.fill("USA");
    await residence.press("Enter");
    await expect(residence).toHaveValue("United States");
    assert.equal(requests.length, 0, "Choosing a country must never submit a booking");
    await checkOverflow();
    await page.getByRole("button", { name: "Book lesson & agree to pay", exact: true }).click();
    await page.getByRole("heading", { name: "You’re booked in.", exact: true }).waitFor();
    // Quiet Expression of the week sits beneath the confirmation card when enabled.
    const eotw = page.locator(".booking-success__expression");
    await expect(eotw).toBeVisible();
    await expect(eotw).toContainText("Expression of the week");
    await expect(eotw).toContainText("Dar com a língua nos dentes");
    await expect(eotw).toContainText("To spill the beans");
    await expect(eotw).toContainText("Literally: To hit your teeth with your tongue");
    assert.equal(await page.locator(".booking-success .booking-success__expression").count(), 0, "Expression of the week is a flat sibling, never nested inside the confirmation card");
    await checkOverflow();
    assert.deepEqual(Object.keys(requests.at(-1)).sort(), ["expectedPriceCents", "expectedTerms", "lessonType", "location", "notes", "paymentConsent", "residence", "startAt", "timezone"]);
    assert.equal(requests.at(-1).residence, "US");
    assert.equal(requests.at(-1).location, "online");
    assert.equal(requests.at(-1).startAt, "2026-09-14T09:00:00.000Z");
    expressionsOpenToStudents = false;
    onlineOnly = false; bookings = []; series = [];
    await start();
    await choose("2026-09-14");
    await page.getByRole("button", { name: /Add another lesson/ }).click();
    await choose("2026-09-22");
    await page.getByRole("button", { name: /Add another lesson/ }).click();
    await choose("2026-09-30");
    // Remove lives inside Change; backing out of a change keeps the lesson.
    await page.getByRole("button", { name: "Change lesson 2", exact: true }).click();
    await page.getByRole("button", { name: "Back to your selection", exact: true }).click();
    assert.equal(await page.locator('.booking-chosen-lessons li').count(), 3, "Going back from Change keeps the lesson");
    const selectionBeforeChangingDay = await page.locator('.booking-chosen-lessons').innerText();
    await page.getByRole("button", { name: "Change lesson 2", exact: true }).click();
    await page.locator('button[data-date-key="2026-09-23"]').click();
    assert.equal(await page.locator(".unified-calendar__change-date").count(), 1, "The selected date has one Change action");
    // A phone swaps the calendar for the day's times; a wide screen shows both.
    if (width < 700) await page.getByRole("button", { name: "Change date", exact: true }).click();
    await page.locator('button[data-date-key="2026-09-23"]').waitFor();
    await page.getByRole("button", { name: "Back to your selection", exact: true }).click();
    assert.equal(await page.locator('.booking-chosen-lessons').innerText(), selectionBeforeChangingDay, "Changing the date then backing out keeps the original lessons");
    await page.getByRole("button", { name: "Change lesson 2", exact: true }).click();
    await page.getByRole("button", { name: "Remove this lesson", exact: true }).click();
    assert.equal(await page.locator('.booking-chosen-lessons li').count(), 2);
    await page.getByRole("button", { name: /Add another lesson/ }).click();
    await choose("2026-09-16");
    await page.getByRole("button", { name: "Change lesson 1", exact: true }).click();
    await choose("2026-09-17");
    await checkOverflow();
    await page.locator('.booking-chosen-lessons').scrollIntoViewIfNeeded();
    rejectNext = true;
    await confirm(3, { readTerms: width === 390 });
    await page.getByRole("alert").filter({ hasText: "Nothing has been booked" }).waitFor({ timeout: 5000 }).catch(async error => {
      console.error(JSON.stringify({ requests, text: await page.locator("body").innerText(), errors }, null, 2));
      await page.screenshot({ path: `${out}/failure-${width}.png` });
      throw error;
    });
    assert.equal(await page.locator('.booking-chosen-lessons li').count(), 3, "Failure retains the entire selection");
    await page.getByRole("button", { name: "Book 3 lessons & agree to pay", exact: true }).click();
    await page.getByRole("heading", { name: "You’re booked in.", exact: true }).waitFor();
    await expect(page.locator(".booking-success__expression")).toHaveCount(0);
    assert.deepEqual(requests.at(-1).startAts.map(start => start.slice(0, 10)).sort(), ["2026-09-16", "2026-09-17", "2026-09-30"]);
    assert.equal(requests.at(-1).expectedPriceCents, 1500, "The student's own price applies to one-off lessons too");
    assert.equal(requests.at(-1).residence, "US", "Each online booking says again where they live, as they said last");
    assert.equal(requests.at(-1).paymentConsent, true, "The short control preserves the server's payment authorisation");
    assert.equal("repeat" in requests.at(-1), false);
    bookings = []; series = [];
    await start(true);
    await choose("2026-09-14");
    await page.getByRole("button", { name: /Add a second weekly time/ }).click();
    const dates = await page.locator('button[data-date-key]').evaluateAll(nodes => nodes.map(node => node.dataset.dateKey));
    assert.deepEqual(dates, Array.from({ length: 7 }, (_, i) => `2026-09-${14 + i}`), "Only the initial Monday–Sunday week can be chosen");
    await page.locator('button[data-date-key="2026-09-14"]').click();
    await choosePart("10:00");
    assert.equal(await page.getByRole("button", { name: "10:00", exact: true }).count(), 0, "An already selected or overlapping time is unavailable");
    if (width < 700) await page.getByRole("button", { name: "Change date", exact: true }).click();
    skippedStart = "2026-09-22T09:00:00.000Z";
    await choose("2026-09-15");
    assert.equal(await page.getByRole("button", { name: /Add a second weekly time/ }).count(), 0);
    await checkOverflow();
    await page.locator('.booking-chosen-lessons').scrollIntoViewIfNeeded();
    review = "dates";
    const note = page.locator(".student-details-form textarea");
    await note.fill("Keep my note");
    await confirm(7, { readTerms: width === 390 });
    const agree = page.getByRole("button", { name: "Agree to terms & privacy", exact: true });
    const bookEight = page.getByRole("button", { name: "Book 8 lessons & agree to pay", exact: true });
    await expect(bookEight).toBeDisabled();
    await expect(agree).toHaveAttribute("aria-pressed", "false");
    const allDates = requests.at(-1).startAts.flatMap(start => [0, 1, 2, 3].map(week => addWeeks(start, week))).sort();
    assert.deepEqual(requests.at(-1).expectedStartAts, allDates.filter(date => date !== "2026-09-22T09:00:00.000Z"));
    await agree.click();
    await bookEight.click();
    await expect(page.locator("#booking-payment-summary")).toContainText("48 hours");
    await expect(page.locator("#booking-payment-summary")).toContainText("€12 to move or cancel later, or €15");
    await expect(agree).toHaveAttribute("aria-pressed", "false");
    await expect(bookEight).toBeDisabled();
    await expect(note).toHaveValue("Keep my note");
    assert.deepEqual(requests.at(-1).expectedTerms, { minimumNoticeHours: 14, sameDayFeeCents: 500, noShowFeeCents: 500 });
    await agree.click();
    if (width === 390) await readTheTerms(agree);
    await bookEight.click();
    await page.getByRole("heading", { name: "You’re booked in.", exact: true }).waitFor();
    await page.getByRole("button", { name: "Show all 8 dates" }).click();
    assert.deepEqual(await page.locator("#booking-success time").evaluateAll(items => items.map(item => item.dateTime)), allDates);
    assert.equal(requests.at(-1).startAts.length, 2);
    assert.deepEqual(requests.at(-1).expectedStartAts, allDates);
    assert.deepEqual(requests.at(-1).expectedTerms, terms);
    assert.equal(requests.at(-1).repeat, 4);
    assert.equal(requests.at(-1).expectedPriceCents, 1500, "Their own price applies to both weekly times");
    await page.getByRole("button", { name: "Back to your lessons", exact: true }).click();
    await page.locator("#upcoming-lessons-heading").waitFor();
    // Both weekly times are on the calendar as weekly lessons; each opens into
    // its own lesson, whose Change and Cancel hold the repeat's choices.
    for (const day of ["2026-09-14", "2026-09-15"]) {
      assert.equal(await page.locator(`#lesson-calendar button[data-date-key="${day}"].has-weekly-booking`).count(), 1, `Weekly time on ${day} is marked`);
    }
    assert.equal(await page.locator(".unified-calendar__legend").getByText("Weekly lesson", { exact: true }).count(), 1);

    // A student Inês made free (16 October 2026): no agreement, no card step.
    rates = { 60: 0, 90: 0 }; bookings = []; series = [];
    deliveryAddress = ""; // The booking reply has no delivery address.
    await start();
    await page.locator(".booking-bar").getByText("60 mins · Free", { exact: true }).waitFor();
    await choose("2026-09-14");
    const freeBook = page.getByRole("button", { name: "Book lesson", exact: true });
    assert.equal(await freeBook.isEnabled(), true, "Nothing to agree to");
    assert.equal(await page.locator(".booking-agreement").count(), 0);
    assert.match(await page.locator("#booking-payment-summary").innerText(), /nothing to pay and no card needed/);
    await checkOverflow();
    await freeBook.click();
    await page.getByRole("heading", { name: "You’re booked in.", exact: true }).waitFor();
    assert.equal(await page.locator(".booking-success__sent").count(), 0, "No promise of email without an address");
    assert.equal(requests.at(-1).expectedPriceCents, 0);
    assert.equal(requests.at(-1).paymentConsent, false);
    await page.getByRole("button", { name: "Back to your lessons", exact: true }).click();
    await page.locator("#upcoming-lessons-heading").waitFor();
    // Its own dialog says it is free, beside its length and place.
    await page.locator('#lesson-calendar button[data-date-key="2026-09-14"]').click();
    const lessonDialog = page.getByRole("dialog");
    await lessonDialog.getByRole("button", { name: "Move lesson", exact: true }).waitFor();
    await lessonDialog.getByText("60 mins · Online · Free", { exact: true }).waitFor();
    assert.doesNotMatch(await lessonDialog.innerText(), /€|card/i, "Nothing about money on a free lesson");
    assert.deepEqual(errors, []);
    await context.close();

    // A Porto Monday morning is still Sunday in Honolulu. The second weekly
    // anchor can be in the following local week while sharing Porto's week.
    const distant = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce", timezoneId: "Pacific/Honolulu" });
    await distant.addInitScript(() => localStorage.setItem("ines-student-session", "isolated-selection-fixture"));
    await distant.route(url => /^\/(me(?:\/|$)|lesson-types$|availability$|bookings(?:\/|$))/.test(url.pathname), route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/me") return json(route, { student, bookings: [], series: [], sameDayFeeCents: 500 });
      if (path === "/me/recurring-rates") return json(route, { rates: {} });
      if (path === "/me/expressions") return json(route, { expression: null, canPick: false, hasPublished: false, shuffleLabels: [] });
      if (path === "/me/homework") return json(route, { homework: [] });
      if (path === "/lesson-types") return json(route, { lessonTypes: types, postpay: false, paymentReady: true });
      if (path === "/availability") return json(route, { horizonDays: 84, slotsByDate: {
        "2026-10-19": [{ startAt: "2026-10-19T09:00:00Z", endAt: "2026-10-19T10:00:00Z" }],
        "2026-10-20": [{ startAt: "2026-10-20T09:00:00Z", endAt: "2026-10-20T10:00:00Z" }]
      } });
      if (path === "/bookings/series/preview") {
        const body = route.request().postDataJSON();
        // Porto turns its clocks back. Monday moves from Sunday night
        // to Monday midnight in Honolulu, but the Porto time stays fixed.
        const start = Date.parse(body.startAt);
        const bookable = Array.from({ length: 4 }, (_, i) => new Date(start + i * 7 * 86400000 + (i ? 3600000 : 0)).toISOString());
        return json(route, { bookable, skipped: [] });
      }
      return route.abort();
    });
    const distantPage = await distant.newPage();
    await distantPage.clock.setFixedTime(new Date("2026-10-16T12:00:00Z"));
    await distantPage.goto(`${base}/book/?view=book`, { waitUntil: "domcontentloaded" });
    await distantPage.getByRole("radio", { name: "Weekly", exact: true }).press("Space");
    await distantPage.locator('button[data-date-key="2026-10-18"]').click();
    await distantPage.getByRole("button", { name: "23:00", exact: true }).click();
    await distantPage.getByRole("button", { name: "Add a second weekly time", exact: true }).click();
    await distantPage.locator('button[data-date-key="2026-10-19"]').click();
    await distantPage.getByRole("button", { name: "23:00", exact: true }).click();
    assert.equal(await distantPage.locator(".booking-chosen-lessons li").count(), 2, "Both local weeks can supply weekly times from one Porto week");
    const lessonDates = distantPage.getByRole("list", { name: "Lesson dates, Honolulu time" });
    await lessonDates.getByRole("listitem").first().waitFor({ timeout: 5000 });
    await expect(lessonDates).toContainText("Sun 18 Oct");
    await expect(lessonDates).toContainText("Mon 26 Oct");
    await expect(lessonDates).toContainText("00:00");
    await distantPage.getByRole("button", { name: "Show all 8 dates" }).press("Enter");
    await expect(lessonDates.getByRole("listitem")).toHaveCount(8);
    await expect(lessonDates.getByRole("listitem").last()).toContainText("Tue 10 Nov");
    await distant.close();
  }
console.log("Booking selection, agreement and combined terms checks passed at 390px and 1280px.");
} finally { await browser.close(); }
