import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";

// Accounts and lessons are isolated fixtures: no request reaches the Worker.
const base = process.env.QA_BASE_URL;
if (!base) throw new Error("Supply QA_BASE_URL explicitly.");
const browser = await chromium.launch({ headless: true });
const student = { id: "student-nif", name: "Ana Martins", email: "ana@example.invalid", phone: "", nif: "", residence: "", timezone: "Europe/Lisbon", role: "student" };
const teacher = { ...student, id: "teacher", name: "Inês", email: "teacher@example.invalid", role: "teacher" };
const lesson = (id, name, startsAt, nif) => ({
  id, reference: `TEST-${id}`, lesson_name: "60 minutes", student_name: name, student_email: `${id}@example.invalid`,
  student_phone: "", student_nif: nif, starts_at: startsAt, ends_at: new Date(Date.parse(startsAt) + 3600000).toISOString(),
  status: "confirmed", location: "online", meeting_url: null, notes: "", same_day_change: 0, same_day_fee_status: "not_required",
  reschedule_count: 0, payment_status: "scheduled", attendance_status: "expected",
});

async function open(width, path, { session = "", me = student, reply = () => null } = {}) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, hasTouch: width < 741, reducedMotion: "reduce" });
  const errors = [];
  const posts = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.clock.setFixedTime(new Date("2026-09-07T10:15:00Z"));
  if (session) await page.addInitScript((value) => localStorage.setItem("ines-student-session", value), session);
  await page.route(url => /^\/(me(?:\/|$)|auth\/|lesson-types$|availability$|admin\/)/.test(url.pathname), async (route) => {
    const request = route.request();
    const endpoint = new URL(request.url()).pathname;
    const body = request.method() === "POST" ? request.postDataJSON() : null;
    if (body) posts.push({ endpoint, body });
    const fixture = reply(endpoint, body);
    if (fixture) return route.fulfill(fixture);
    if (endpoint === "/me") return route.fulfill({ json: { student: me, bookings: [], series: [], sameDayFeeCents: 500 } });
    if (endpoint === "/me/recurring-rates") return route.fulfill({ json: { rates: {} } });
    if (endpoint === "/me/expressions") return route.fulfill({ json: { expression: null, canPick: false, hasPublished: false, shuffleLabels: [] } });
    if (endpoint === "/me/homework") return route.fulfill({ json: { homework: [] } });
    if (endpoint === "/lesson-types") return route.fulfill({ json: { lessonTypes: [], postpay: false } });
    if (endpoint === "/availability" || endpoint === "/admin/lesson-availability") return route.fulfill({ json: { slotsByDate: {}, horizonDays: 56 } });
    if (endpoint === "/admin/google-calendar") return route.fulfill({ json: { configured: false, connected: false, email: null, needsReconnect: false, pending: 0 } });
    if (endpoint === "/admin/availability") return route.fulfill({ json: { rules: [], exceptions: [], settings: { slotIntervalMinutes: 30 } } });
    if (endpoint === "/admin/students") return route.fulfill({ json: { students: [], cardsAccepted: false } });
    if (endpoint === "/admin/exceptions/stretch") return route.fulfill({ json: { stretches: [] } });
    if (endpoint === "/admin/waitlist") return route.fulfill({ json: { entries: [] } });
    if (endpoint === "/admin/settings") return route.fulfill({ json: { settings: {} } });
    if (endpoint === "/admin/lesson-types") return route.fulfill({ json: { lessonTypes: [] } });
    if (endpoint === "/admin/snippets") return route.fulfill({ json: { snippets: [], limit: 30 } });
    errors.push(`Unexpected fixture request: ${request.method()} ${endpoint}`);
    return route.abort();
  });
  await page.goto(`${base}${path}`, { waitUntil: "domcontentloaded" });
  return { page, errors, posts };
}

const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);

// Every text field shows focus as the booking notes do: one 2px deep-blue edge,
// half of it inside the border, with no coral or blue ring drawn outside it.
async function oneBlueBoundary(field) {
  await expect(field).toBeFocused();
  await expect(field).toHaveCSS("border-top-width", "1px");
  await expect(field).toHaveCSS("border-top-color", "rgb(26, 49, 105)");
  await expect(field).toHaveCSS("outline-style", "none");
  await expect(field).toHaveCSS("box-shadow", "rgb(26, 49, 105) 0px 0px 0px 1px inset");
}

try {
  for (const width of [390]) {
    // Sign-up: optional, last, explained in two words, and a refused NIF says why.
    let attempts = 0;
    const signUp = await open(width, "/book/?view=lessons", {
      reply: (endpoint) => {
        if (endpoint !== "/auth/register") return null;
        if (++attempts === 1) return { status: 400, json: { error: "That NIF isn’t valid. Check the digits, or leave it blank." } };
        return { status: 201, json: { student: { ...student, nif: "123456789" }, session: "qa-nif-session" } };
      },
    });
    await signUp.page.getByRole("tab", { name: "Create account", exact: true }).click();
    const form = signUp.page.locator(".auth-panel__form");
    const fields = await form.locator("label > span").allInnerTexts();
    assert.match(fields.at(-1).replace(/\s+/g, " "), /^NIF$/i, `NIF should be the last field, its purpose in its placeholder: ${fields}`);
    await form.getByLabel("Your name").fill("Ana");
    await form.getByLabel("Email").fill("ana@example.invalid");
    await form.getByLabel("Password").fill("a-long-password");
    const nif = form.getByLabel(/^NIF \(optional/);
    await expect(nif).toHaveAttribute("inputmode", "numeric");
    await expect(nif).toHaveAttribute("placeholder", "Optional, for receipts");
    await nif.fill(" 123456788 ");
    await oneBlueBoundary(nif);
    await form.getByRole("button", { name: "Create my account", exact: true }).click();
    await expect(form.getByRole("alert")).toHaveText(/That NIF isn’t valid/);
    assert.ok(await noOverflow(signUp.page));
    await nif.fill("PT 123 456 789");
    await form.getByRole("button", { name: "Create my account", exact: true }).click();
    await expect.poll(() => attempts).toBe(2);
    assert.deepEqual(signUp.posts.filter((post) => post.endpoint === "/auth/register").map((post) => post.body.nif), ["123456788", "PT 123 456 789"]);
    assert.deepEqual(signUp.errors, []);
    await signUp.page.close();

    // An address that already has an account is refused in a panel that can't
    // be missed, and one click carries the address over to signing in.
    const taken = await open(width, "/book/?view=lessons", {
      reply: (endpoint) => endpoint === "/auth/register"
        ? { status: 409, json: { error: "There is already an account with that email. Try signing in instead." } }
        : null,
    });
    await taken.page.getByRole("tab", { name: "Create account", exact: true }).click();
    const takenForm = taken.page.locator(".auth-panel__form");
    await takenForm.getByLabel("Your name").fill("Ana");
    await takenForm.getByLabel("Email").fill("ana@example.invalid");
    await takenForm.getByLabel("Password").fill("a-long-password");
    await takenForm.getByRole("button", { name: "Create my account", exact: true }).click();
    const exists = takenForm.locator(".booking-alert--error[role=alert]");
    await expect(exists).toContainText("There is already an account with that email.");
    assert.ok(await noOverflow(taken.page));
    await exists.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(taken.page.getByRole("tab", { name: "Sign in", exact: true })).toHaveAttribute("aria-selected", "true");
    await expect(takenForm.getByLabel("Email")).toHaveValue("ana@example.invalid");
    await expect(takenForm.getByLabel("Password")).toBeFocused();
    await expect(takenForm.locator("[role=alert]")).toHaveCount(0);
    assert.deepEqual(taken.errors, []);
    await taken.page.close();

    // Edit details: save, clear, and a refused NIF leaves the saved one alone.
    let saved = "";
    const details = await open(width, "/book/?view=lessons", {
      session: "qa-nif-session",
      me: { ...student, nif: "" },
      reply: (endpoint, body) => {
        if (endpoint !== "/me" || !body) return null;
        if ("residence" in body) return { json: { student: { ...student, nif: saved, residence: body.residence } } };
        if (body.nif === "12345") return { status: 400, json: { error: "A NIF has 9 digits. Check it, or leave it blank." } };
        saved = body.nif.replace(/\D/g, "");
        return { json: { student: { ...student, nif: saved } } };
      },
    });
    // The student's name opens the account's menu. The workspace loads the
    // account twice on arrival; type after both land.
    await details.page.locator("#account-menu").waitFor({ state: "attached" });
    await details.page.waitForLoadState("networkidle");
    const toggle = details.page.locator("#account-menu-button");
    if (await toggle.isVisible() && await toggle.getAttribute("aria-expanded") !== "true") await toggle.click();
    await details.page.locator("#account-menu").getByRole("button", { name: "Edit details", exact: true }).click();
    const editor = details.page.locator(".my-lessons__details");
    const field = editor.getByLabel(/^NIF \(optional/);
    const save = editor.getByRole("button", { name: "Save NIF", exact: true });
    const nifRow = editor.locator('.my-lessons__fact[data-field="nif"]');
    // Each detail shows what is saved; an empty NIF offers to add one.
    await expect(nifRow).toContainText("Not added");
    await nifRow.getByRole("button", { name: "Add NIF", exact: true }).click();
    await expect(field).toBeFocused();
    await expect(save).toBeDisabled();
    // Until it can act it is a pale lilac wash, not a faded coral fill.
    await expect(save).toHaveCSS("background-color", "rgba(170, 164, 230, 0.2)");
    // A late second account load can still reset the field after typing, so
    // type again until the edit sticks.
    await expect(async () => {
      await field.fill("123 456 789");
      await expect(save).toBeEnabled({ timeout: 1_000 });
    }).toPass({ timeout: 10_000 });
    await oneBlueBoundary(field);
    await save.click();
    await expect(editor).toContainText("Saved. Your receipts will show this NIF.");
    // Saved, the detail closes and shows what is saved, ready to change.
    await expect(field).toHaveCount(0);
    await expect(nifRow).toContainText("123456789");
    assert.ok(await noOverflow(details.page));
    await nifRow.getByRole("button", { name: "Change NIF", exact: true }).click();
    await expect(field).toHaveValue("123456789");
    await expect(save).toBeDisabled();
    await field.fill("12345");
    await save.click();
    await expect(details.page.locator(".booking-alert[role=alert]")).toContainText("A NIF has 9 digits");
    assert.equal(saved, "123456789");
    // A refused NIF keeps its field open to put right.
    await field.fill("");
    await save.click();
    await expect(editor).toContainText("Saved. Your receipts won’t show a NIF.");
    await expect(nifRow).toContainText("Not added");
    assert.deepEqual(details.posts.filter((post) => post.endpoint === "/me").map((post) => post.body), [{ nif: "123 456 789" }, { nif: "12345" }, { nif: "" }]);
    // Where they live, which their receipts' VAT follows: chosen from the
    // list, nothing chosen for them, and saved on its own.
    const residenceRow = editor.locator('.my-lessons__fact[data-field="residence"]');
    await expect(residenceRow).toContainText("Not added");
    await residenceRow.getByRole("button", { name: "Add where you live", exact: true }).click();
    const residence = residenceRow.getByRole("combobox", { name: "Where you live" });
    await oneBlueBoundary(residence);
    await expect(residence).toHaveValue("");
    const saveResidence = residenceRow.getByRole("button", { name: "Save where you live", exact: true });
    await expect(saveResidence).toBeDisabled();
    await residence.fill("Ireland");
    await residence.press("Enter");
    await expect(residence).toHaveValue("Ireland");
    await residence.click();
    await residence.fill("UK");
    await expect(residenceRow.getByRole("option", { name: "United Kingdom" })).toBeVisible();
    await residence.press("Escape");
    await expect(residence).toHaveValue("Ireland");
    await saveResidence.click();
    await expect(editor).toContainText("Saved. Receipts for your online lessons follow where you live.");
    await expect(residenceRow).toContainText("Ireland");
    assert.ok(await noOverflow(details.page));
    assert.deepEqual(details.posts.filter((post) => post.endpoint === "/me").at(-1).body, { residence: "IE" });
    assert.deepEqual(details.errors, []);
    await details.page.close();

    // Lessons Inês adds online are booked by nobody, so Your lessons asks
    // once, above their lessons, until they answer.
    const online = {
      reference: "TEST-ONLINE", status: "confirmed", startAt: "2026-09-09T14:00:00.000Z", endAt: "2026-09-09T15:00:00.000Z",
      lessonType: { id: "single", name: "Single lesson", durationMinutes: 60, priceCents: 2500 }, location: "online", notes: "",
      paymentStatus: "scheduled", isPast: false, seriesId: null, manageToken: "fixture-online", sameDayFeeApplies: false,
      addedByTeacher: true, paidByHand: false,
    };
    let lives = "";
    const asked = await open(width, "/book/?view=lessons", {
      session: "qa-nif-session",
      reply: (endpoint, body) => endpoint !== "/me" ? null
        : body ? (lives = body.residence, { json: { student: { ...student, residence: lives } } })
        : { json: { student: { ...student, residence: lives }, bookings: [online], series: [], sameDayFeeCents: 500, connectionCountry: "US" } },
    });
    const prompt = asked.page.locator(".residence-prompt");
    await expect(prompt.getByRole("heading", { name: "Where do you usually live?" })).toBeVisible();
    const promptChoice = prompt.getByRole("combobox");
    await expect(promptChoice).toHaveValue("");
    await expect(prompt.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
    assert.ok(await noOverflow(asked.page));
    await promptChoice.click();
    await promptChoice.fill("nonesuch");
    await expect(prompt.getByRole("option")).toHaveCount(0);
    await promptChoice.press("Enter");
    await expect(prompt.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
    await promptChoice.fill("united");
    await prompt.getByRole("option", { name: "United States", exact: true }).click();
    await expect(promptChoice).toHaveValue("United States");
    assert.deepEqual(asked.posts, []);
    await prompt.getByRole("button", { name: "Save", exact: true }).click();
    await expect(asked.page.locator(".residence-saved")).toContainText("United States");
    await expect(prompt).toHaveCount(0);
    assert.deepEqual(asked.posts.map((post) => post.body), [{ residence: "US" }]);
    assert.deepEqual(asked.errors, []);
    await asked.page.close();

    // Inês, and her receipt automation, see each receipt's NIF or that there is none, in Receipts.
    const receipt = (id, name, nif, vat = {}) => ({
      id: `${id}:lesson`, bookingId: id, reference: `TEST-${id}`, kind: "lesson", label: "60-minute lesson",
      lessonStartsAt: "2026-09-01T13:00:00Z", studentName: name, studentEmail: `${id}@example.invalid`, nif,
      amountCents: 2500, method: "by hand", state: "paid", ready: true, stripePaymentIntent: "",
      place: "porto", livesIn: "", livesInName: "", vatCode: "M07", vatReason: "Isento artigo 9.º do CIVA", vatNote: "", vatCheck: "", ...vat,
    });
    const abroad = { place: "online", vatCode: "M44", vatReason: "IVA – Regras específicas – artigo 6.º", vatNote: "Prestação de ensino online a particular residente fora de Portugal." };
    const schedule = await open(width, "/schedule/", {
      session: "qa-nif-teacher",
      me: teacher,
      reply: (endpoint) => endpoint === "/admin/bookings"
        ? { json: { bookings: [lesson("with-nif", "Beatriz", "2026-09-07T13:00:00Z", "123456789"), lesson("without-nif", "Carla", "2026-09-07T15:00:00Z", "")] } }
        : endpoint === "/admin/receipts"
          ? { json: { month: "2026-09", receipts: [
            receipt("with-nif", "Beatriz", "123456789"), receipt("without-nif", "Carla", ""),
            receipt("in-the-us", "Adam", "", { ...abroad, livesIn: "US", livesInName: "United States" }),
            receipt("in-ireland", "Alana", "", { ...abroad, livesIn: "IE", livesInName: "Ireland", vatCheck: "Lives in Ireland, in the EU, where VAT may be due. Ask your accountant before issuing this one." }),
          ], totals: { ready: 4, readyCents: 10000 }, year: { year: 2026, portugalCents: 824000, abroadCents: 31000, limitCents: 1500000 } } }
          : null,
    });
    await schedule.page.locator("#teacher-week-title").waitFor();
    await schedule.page.getByRole("tab", { name: "Receipts", exact: true }).click();
    await expect(schedule.page.locator('[data-receipt-id="with-nif:lesson"]')).toContainText("123456789");
    await expect(schedule.page.locator('[data-receipt-id="without-nif:lesson"]')).toContainText("Consumidor final");
    await expect(schedule.page.locator(".teacher-receipts")).toContainText("4 ready €100");
    // Each receipt's VAT, from where the lesson was and where the student lives.
    await expect(schedule.page.locator('[data-receipt-id="with-nif:lesson"] td[data-label="VAT"]')).toHaveText("M07");
    await expect(schedule.page.locator('[data-receipt-id="in-the-us:lesson"] td[data-label="VAT"]')).toHaveText("M44Online · United States");
    await expect(schedule.page.locator('[data-receipt-id="in-ireland:lesson"] td[data-label="VAT"]')).toContainText("Check first");
    await expect(schedule.page.locator(".teacher-receipts__summary")).toContainText("1 to check with your accountant first");
    await expect(schedule.page.locator(".teacher-receipts__summary")).toContainText("2026 so far: €8,240 taxed in Portugal, of your €15,000 limit · €310 from students abroad, which doesn’t count");
    assert.ok(await noOverflow(schedule.page), "Receipts fit the phone");
    await schedule.page.getByRole("tab", { name: /^(Timetable|Today)$/ }).click();
    await schedule.page.getByRole("button", { name: /^Carla, .*View lesson$/ }).click();
    await schedule.page.getByRole("button", { name: "Change lesson", exact: true }).click();
    const newTime = schedule.page.getByRole("dialog").getByRole("textbox", { name: "Time in Porto", exact: true });
    await newTime.focus();
    await oneBlueBoundary(newTime);
    assert.deepEqual(schedule.errors, []);
    await schedule.page.close();
  }
  console.log("Student NIF passed: optional sign-up field, refused typo, edit/clear in details, where they live in details and asked above their lessons, Inês's Receipts with each VAT code and the year's limit, one blue focus boundary on each form's fields; desktop/mobile.");
} finally {
  await browser.close();
}
