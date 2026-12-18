import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { calendarConnectionStatus, calendarOwnsTeacherInvites, startCalendarConnection, finishCalendarConnection, prepareMeeting, meetingUrl, syncPendingMeetings, markMeetingNotified } from "./meeting-service.mjs";
import worker, { sendLessonReminders } from "./index.mjs";
import { calendarUid } from "./ics.mjs";
import { createSession, sessionHash } from "./auth.mjs";
import { CALENDAR_SCOPE, encryptCalendarToken, decryptCalendarToken } from "./google-calendar.mjs";

const NativeDate = Date;
let clock = NativeDate.parse("2026-09-14T10:00:00.000Z");
globalThis.Date = class extends NativeDate {
  constructor(...args) { super(...(args.length ? args : [clock])); }
  static now() { return clock; }
};
const originalFetch = globalThis.fetch;
const originalWarn = console.warn;
const db = new DatabaseSync(":memory:");
db.exec(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
db.exec(readFileSync(new URL("./seed.sql", import.meta.url), "utf8"));
let beforeRun = null;
const DB = {
  prepare(sql) {
    let args = [];
    const isRead = /^\s*SELECT\b/i.test(sql);
    const statement = {
      isRead,
      bind(...values) { args = values; return statement; },
      first() { return db.prepare(sql).get(...args) ?? null; },
      all() { return { results: db.prepare(sql).all(...args) }; },
      run() { beforeRun?.(sql); const result = db.prepare(sql).run(...args); return { meta: { changes: Number(result.changes), last_row_id: Number(result.lastInsertRowid) } }; },
    };
    return statement;
  },
  async batch(statements) {
    db.exec("BEGIN");
    try { const result = statements.map(statement => statement.isRead ? statement.all() : statement.run()); db.exec("COMMIT"); return result; }
    catch (error) { db.exec("ROLLBACK"); throw error; }
  },
};
const env = {
  DB, GOOGLE_CALENDAR_ENABLED: "1", GOOGLE_CALENDAR_CLIENT_ID: "isolated-calendar-client",
  GOOGLE_CALENDAR_CLIENT_SECRET: "isolated-calendar-secret", GOOGLE_CALENDAR_TOKEN_KEY: "ab".repeat(32),
  GOOGLE_CALENDAR_REDIRECT_URI: "https://api.example.invalid/google-calendar/callback",
};
const iso = offset => new Date(clock + offset).toISOString();
const link = "https://meet.google.com/abc-defg-hij";
// Google treats a repeated conference requestId as the request it already
// has: one that never produced a room stays roomless however often it is sent.
const stuckRequests = new Set();
let requests = [], events = new Map(), sentEmails = [], mode = "ready", duringImport = null, tokenError = false, oauthProfile = {}, oauthScope = CALENDAR_SCOPE, calendarCreationFailure = false, duringCodeExchange = null, authFailCount = 0, accessTokenCounter = 0, failPoll = false;
const warnings = [];
console.warn = (...args) => warnings.push(args);
const keys = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const jwk = { ...await crypto.subtle.exportKey("jwk", keys.publicKey), kid: "meeting-test-key" };
async function idToken() {
  const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
  const value = `${encode({ alg: "RS256", kid: jwk.kid })}.${encode({ iss: "https://accounts.google.com", aud: env.GOOGLE_CALENDAR_CLIENT_ID, sub: "ines-google", email: "ines@example.invalid", email_verified: true, exp: Date.now() / 1000 + 3600, ...oauthProfile })}`;
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", keys.privateKey, new TextEncoder().encode(value));
  return `${value}.${Buffer.from(signature).toString("base64url")}`;
}
globalThis.fetch = async (input, options = {}) => {
  const url = new URL(String(input));
  const method = options.method ?? "GET";
  requests.push({ url: url.href, method, body: options.body });
  if (url.href === "https://api.resend.com/emails") {
    sentEmails.push(JSON.parse(options.body));
    return Response.json({ id: `re_${sentEmails.length}` });
  }
  if (url.href === "https://www.googleapis.com/oauth2/v3/certs") return Response.json({ keys: [jwk] });
  if (url.href === "https://oauth2.googleapis.com/token") {
    assert.equal(options.redirect, "manual", "OAuth credentials stay at the configured token endpoint");
    const body = new URLSearchParams(options.body);
    if (tokenError) return Response.json({ error: "invalid_grant" }, { status: tokenError === true ? 400 : tokenError });
    if (body.get("grant_type") === "authorization_code") { await duringCodeExchange?.(); return Response.json({ refresh_token: "isolated-refresh-only", id_token: await idToken(), scope: oauthScope }); }
    assert.equal(body.get("grant_type"), "refresh_token");
    accessTokenCounter += 1;
    return Response.json({ access_token: `isolated-access-${accessTokenCounter}`, expires_in: 3600 });
  }
  assert.equal(url.origin, "https://www.googleapis.com", "No external network is permitted");
  if (authFailCount > 0) {
    authFailCount -= 1;
    return Response.json({ error: { code: 401, message: "Invalid Credentials" } }, { status: 401 });
  }
  if (url.pathname === "/calendar/v3/calendars" && method === "POST") {
    if (calendarCreationFailure) throw new Error("Isolated lost calendar create response");
    return Response.json({ id: "app-calendar@group.calendar.google.com" });
  }
  if (url.pathname.startsWith("/calendar/v3/users/me/calendarList/") && method === "PATCH") {
    assert.deepEqual(JSON.parse(options.body), { selected: true, hidden: false });
    return Response.json({ id: "app-calendar@group.calendar.google.com" });
  }
  assert.match(url.pathname, /^\/calendar\/v3\/calendars\/[^/]+\/events(?:\/[^/]+)?$/);
  if (mode === "unavailable") return Response.json({ error: "isolated outage" }, { status: 503 });
  const suffix = url.pathname.split("/events")[1];
  if (!suffix && method === "GET") return Response.json({ items: [...events.values()].filter(event => event.iCalUID === url.searchParams.get("iCalUID")) });
  if (suffix === "/import" && method === "POST") {
    await duringImport?.();
    const body = JSON.parse(options.body);
    const event = { ...body, id: `event-${events.size + 1}`, status: "confirmed", ...(mode === "pending" || !body.conferenceData ? {} : { hangoutLink: link }) };
    // As Google reports it: a requested room without a link is pending.
    if (event.conferenceData?.createRequest && !event.hangoutLink) event.conferenceData.createRequest.status = { statusCode: "pending" };
    events.set(event.id, event);
    return Response.json(event);
  }
  const id = decodeURIComponent(suffix.slice(1));
  if (failPoll && method === "GET") return Response.json({ error: "isolated poll outage" }, { status: 503 });
  const event = events.get(id);
  if (!event) return Response.json({}, { status: 404 });
  if (method === "PATCH") {
    const patch = JSON.parse(options.body);
    Object.assign(event, patch);
    if (patch.conferenceData === null) delete event.hangoutLink;
  }
  if (mode === "ready" && event.conferenceData) event.hangoutLink = link;
  if (mode === "fresh-only" && event.conferenceData?.createRequest && !stuckRequests.has(event.conferenceData.createRequest.requestId)) event.hangoutLink = link;
  if (event.conferenceData?.createRequest && !event.hangoutLink) event.conferenceData.createRequest.status = { statusCode: "pending" };
  return Response.json(event);
};

function row(id) { return db.prepare("SELECT * FROM bookings WHERE id = ?").get(id); }
function teacher() { return db.prepare("SELECT * FROM students WHERE id='teacher'").get(); }
function addBooking(id, overrides = {}) {
  db.prepare(`INSERT INTO bookings (id, reference, lesson_type_id, student_id, student_name, student_email, student_phone,
    student_timezone, location, notes, starts_at, ends_at, status, sequence, created_at, updated_at, payment_status)
    VALUES (?, ?, 'single', 'student', 'Ana', 'ana@example.invalid', '', 'Europe/Lisbon', 'online', '', ?, ?, 'confirmed', 0, ?, ?, 'scheduled')`)
    .run(id, id, iso(86400000), iso(90000000), iso(-180000), iso(0));
  for (const [key, value] of Object.entries(overrides)) {
    assert.match(key, /^[a-z_]+$/);
    db.prepare(`UPDATE bookings SET ${key} = ? WHERE id = ?`).run(value, id);
  }
  return row(id);
}
async function reset() {
  beforeRun = null;
  db.exec("DELETE FROM email_log; DELETE FROM bookings; DELETE FROM booking_series; DELETE FROM google_calendar_connections; DELETE FROM google_calendar_oauth_states; DELETE FROM revoked_sessions; DELETE FROM students;");
  for (const id of ["teacher", "student", "other-teacher"]) db.prepare("INSERT INTO students (id, email, name, password_hash, role, google_sub, created_at) VALUES (?, ?, ?, '', ?, ?, ?)")
    .run(id, id === "teacher" ? "ines@example.invalid" : `${id}@example.invalid`, id, id === "student" ? "student" : "teacher", id === "teacher" ? "ines-google" : null, iso(0));
  requests = []; events = new Map(); sentEmails = []; mode = "ready"; duringImport = null; tokenError = false; oauthProfile = {}; oauthScope = CALENDAR_SCOPE; calendarCreationFailure = false; duringCodeExchange = null; authFailCount = 0; failPoll = false; warnings.length = 0;
  await connectFixture();
}
async function connectFixture() {
  db.prepare("INSERT INTO google_calendar_connections (id, teacher_id, google_sub, email, refresh_token_encrypted, status, updated_at) VALUES (1, 'teacher', 'ines-google', 'ines@example.invalid', ?, 'active', ?)")
    .run(await encryptCalendarToken(env, "fixture-refresh"), iso(0));
  db.prepare("UPDATE google_calendar_connections SET calendar_id = 'app-calendar@group.calendar.google.com' WHERE id=1").run();
}
async function begin() {
  const auth = new URL(await startCalendarConnection(env, teacher(), "isolated-session-hash"));
  const callback = new URL(env.GOOGLE_CALENDAR_REDIRECT_URI);
  callback.searchParams.set("state", auth.searchParams.get("state"));
  callback.searchParams.set("code", "isolated-code");
  return { auth, callback };
}
let passed = 0;
async function test(name, body) {
  await reset();
  try { await body(); passed++; }
  catch (error) { console.error(`FAIL: ${name}`); throw error; }
}

try {
  await test("a lesson its student was never emailed about leaves its link to the day-before reminder, unless it is too near for one", async () => {
    const at = (id, hours) => addBooking(id, { starts_at: iso(hours * 3600000), ends_at: iso((hours + 1) * 3600000), created_at: iso(-3 * 86400000) });
    // A weekly slot added while the student awaited their welcome: a week off, and tomorrow.
    for (const lesson of [at("held-far", 7 * 24), at("held-near", 20)]) await prepareMeeting(env, lesson);
    // One they were told of, whose confirmation went without its link.
    await prepareMeeting(env, at("told-far", 8 * 24));
    db.prepare("INSERT INTO email_log (booking_id, kind, recipient, dedupe_key, status, created_at) VALUES ('told-far','student_booked','ana@example.invalid','student:booked:told-far:0','sent',?)").run(iso(0));
    // A move can be the first time the student hears about a lesson.
    await prepareMeeting(env, at("moved-far", 9 * 24));
    db.prepare("INSERT INTO email_log (booking_id, kind, recipient, dedupe_key, status, created_at) VALUES ('moved-far','student_rescheduled','ana@example.invalid','student:rescheduled:moved-far:1','sent',?)").run(iso(0));
    try {
      const sent = [];
      await syncPendingMeetings(env, async booking => { sent.push(booking.id); return true; }, { leadHours: 24, quietHours: 36 });
      assert.deepEqual(sent.sort(), ["held-near", "moved-far", "told-far"], "a link email for every week at once, after a welcome, was a dozen emails");
      assert.equal(row("held-far").meeting_notified_at, null, "its reminder carries the link, and marks it sent then");
    } finally {
      db.prepare("DELETE FROM email_log").run();
    }
  });
  await test("disabled integration never reads provider or exposes connection", async () => {
    const input = addBooking("disabled");
    assert.equal(await prepareMeeting({ ...env, GOOGLE_CALENDAR_ENABLED: "0" }, input), input);
    assert.deepEqual(await calendarConnectionStatus({ ...env, GOOGLE_CALENDAR_ENABLED: "0" }), { configured: false, connected: false, email: null, needsReconnect: false, pending: 0 });
    assert.equal(requests.length, 0);
  });
  await test("future confirmed lessons sync while only online lessons receive a Meet room", async () => {
    for (const [id, overrides] of [["pending", { status: "pending_payment" }], ["cancelled", { status: "cancelled" }], ["past", { starts_at: iso(-7200000), ends_at: iso(-3600000) }]]) await prepareMeeting(env, addBooking(id, overrides));
    assert.equal(requests.length, 0);
    const porto = await prepareMeeting(env, addBooking("porto", { location: "porto" }));
    assert.ok(porto.meeting_event_id);
    assert.equal(porto.meeting_url, null);
    assert.equal(porto.meeting_sequence, 0);
    const inPersonEvent = events.get(porto.meeting_event_id);
    assert.equal(inPersonEvent.location, "Porto");
    assert.equal(inPersonEvent.visibility, "default", "Shared calendar readers can see lesson details");
    assert.equal(inPersonEvent.conferenceData, undefined);
    assert.equal(inPersonEvent.hangoutLink, undefined);
    const portoRequests = requests.length;
    await prepareMeeting(env, porto);
    assert.equal(requests.length, portoRequests, "Unchanged Porto event is not repeatedly synced");
    const result = await prepareMeeting(env, addBooking("online"));
    assert.equal(meetingUrl(result), link);
    assert.equal(result.meeting_sequence, 0);
    assert.equal(result.meeting_claim_id, null);
    assert.equal(result.meeting_retry_at, null);
    const count = requests.length;
    await prepareMeeting(env, result);
    assert.equal(requests.length, count, "An unchanged ready room is not recreated");
    for (const invalid of [{ location: "porto" }, { status: "cancelled" }, { status: "pending_payment" }, { meeting_url: "https://meet.google.com.evil.invalid/abc-defg-hij" }]) assert.equal(meetingUrl({ ...result, ...invalid }), null);
  });
  await test("concurrent provisioning takes one claim and creates one event", async () => {
    const input = addBooking("concurrent");
    let second;
    duringImport = async () => { duringImport = null; second = await prepareMeeting(env, row(input.id)); };
    const result = await prepareMeeting(env, input);
    assert.equal(meetingUrl(result), link);
    assert.equal(second.meeting_url, null);
    assert.equal(requests.filter(request => request.method === "POST" && request.url.includes("/events/import")).length, 1);
  });
  await test("temporary failures schedule retry without failing the booking", async () => {
    mode = "unavailable";
    const result = await prepareMeeting(env, addBooking("retry"));
    assert.equal(result.status, "confirmed");
    assert.equal(result.meeting_attempts, 1);
    assert.equal(result.meeting_retry_at, iso(60000));
    const count = requests.length;
    await prepareMeeting(env, result);
    assert.equal(requests.length, count, "Retry delay is respected");
    clock += 61000; mode = "ready";
    assert.equal(meetingUrl(await prepareMeeting(env, row("retry"))), link);
    assert.equal(row("retry").meeting_attempts, 0);
  });
  await test("pending conference retains provider identity and is polled later", async () => {
    mode = "pending";
    const result = await prepareMeeting(env, addBooking("pending-room"));
    assert.ok(result.meeting_event_id);
    assert.equal(result.meeting_url, null);
    clock += 61000; mode = "ready";
    assert.equal(meetingUrl(await prepareMeeting(env, row(result.id))), link);
    assert.equal(events.size, 1);
  });
  await test("a lesson whose first Meet request never made a room gets one from a fresh request, then one email", async () => {
    // As PT-LULQXE stood on 10 October 2026: booked days ago, its event made,
    // its room never, and the event not yet marked as synced.
    mode = "pending";
    const stuck = await prepareMeeting(env, addBooking("stuck-room", { created_at: iso(-3 * 86400000), sequence: 1 }));
    assert.ok(stuck.meeting_event_id);
    assert.equal(stuck.meeting_url, null);
    const firstRequest = events.get(stuck.meeting_event_id).conferenceData.createRequest.requestId;
    stuckRequests.add(firstRequest);
    db.prepare("UPDATE bookings SET meeting_sequence = NULL, meeting_retry_at = NULL WHERE id = ?").run(stuck.id);
    mode = "fresh-only";
    const sent = [];
    // Within ten minutes a pending room is still waited on, not asked for again.
    clock += 61000;
    await syncPendingMeetings(env, async booking => { sent.push(booking.id); return true; });
    assert.equal(events.get(stuck.meeting_event_id).conferenceData.createRequest.requestId, firstRequest);
    assert.equal(row(stuck.id).meeting_url, null);
    clock += 10 * 60000;
    for (let sweep = 0; sweep < 3 && !row(stuck.id).meeting_notified_at; sweep++) {
      clock += 61000;
      await syncPendingMeetings(env, async booking => { sent.push(booking.id); return true; });
    }
    assert.equal(meetingUrl(row(stuck.id)), link, "A fresh request makes the room");
    assert.notEqual(events.get(stuck.meeting_event_id).conferenceData.createRequest.requestId, firstRequest);
    assert.deepEqual(sent.filter(id => id === stuck.id), [stuck.id], "The student is emailed the link once");
    assert.equal(events.size >= 1 && [...events.values()].filter(event => event.iCalUID === events.get(stuck.meeting_event_id).iCalUID).length, 1, "Still one calendar event");
    mode = "ready";
  });
  await test("online and Porto cancellations soft-cancel the existing event", async () => {
    for (const location of ["online", "porto"]) {
      const ready = await prepareMeeting(env, addBooking(`cancel-${location}`, { location }));
      db.prepare("UPDATE bookings SET status='cancelled', sequence=sequence+1 WHERE id=?").run(ready.id);
      await syncPendingMeetings(env, async () => { throw new Error("Cancelled lesson must not be emailed"); });
      const changed = row(ready.id);
      assert.equal(meetingUrl(changed), null);
      assert.equal(events.get(ready.meeting_event_id).status, "cancelled");
      assert.equal(changed.meeting_sequence, 1);
    }
  });
  await test("online to Porto to online updates one event and adds/removes only the Meet room", async () => {
    const ready = await prepareMeeting(env, addBooking("format-switch"));
    const eventId = ready.meeting_event_id;
    const originalConferenceRequest = events.get(eventId).conferenceData.createRequest.requestId;
    assert.equal(meetingUrl(ready), link);
    await markMeetingNotified(env, ready);
    assert.ok(row(ready.id).meeting_notified_at);
    db.prepare("UPDATE bookings SET location='porto', sequence=1 WHERE id=?").run(ready.id);
    await syncPendingMeetings(env, async () => { throw new Error("Porto lesson must not receive Meet email"); });
    const porto = row(ready.id);
    assert.equal(porto.meeting_sequence, 1);
    assert.equal(porto.meeting_event_id, eventId);
    assert.equal(porto.meeting_url, null);
    assert.equal(porto.meeting_notified_at, null, "Removing the room clears the old notification marker");
    assert.equal(events.get(eventId).status, "confirmed");
    assert.equal(events.get(eventId).location, "Porto");
    assert.equal(events.get(eventId).hangoutLink, undefined);
    db.prepare("UPDATE bookings SET location='online', sequence=2 WHERE id=?").run(ready.id);
    const online = await prepareMeeting(env, row(ready.id));
    assert.equal(online.meeting_event_id, eventId);
    assert.equal(online.meeting_sequence, 2);
    assert.equal(meetingUrl(online), link);
    assert.equal(events.get(eventId).location, "Online");
    const recreatedConferenceRequest = events.get(eventId).conferenceData.createRequest.requestId;
    assert.notEqual(recreatedConferenceRequest, originalConferenceRequest, "Returning online requests a fresh conference after removal");
    assert.equal(events.size, 1);
    assert.equal(online.meeting_notified_at, null);
    let sends = 0;
    await syncPendingMeetings(env, async booking => { sends++; assert.equal(meetingUrl(booking), link); return true; });
    assert.equal(sends, 1, "A newly created room can send its ready notification after returning online");
    assert.ok(row(ready.id).meeting_notified_at);
    db.prepare("UPDATE bookings SET starts_at=?, ends_at=?, sequence=3 WHERE id=?").run(iso(172800000), iso(176400000), ready.id);
    const moved = await prepareMeeting(env, row(ready.id));
    assert.equal(moved.meeting_sequence, 3);
    assert.equal(moved.meeting_event_id, eventId);
    assert.equal(meetingUrl(moved), link);
    assert.equal(events.get(eventId).conferenceData.createRequest.requestId, recreatedConferenceRequest, "A reschedule keeps the existing room");
    assert.ok(moved.meeting_notified_at, "An unchanged room keeps its notification marker");
  });
  await test("background sweep backfills Porto lessons without generating Meet notifications", async () => {
    addBooking("porto-backfill", { location: "porto" });
    await syncPendingMeetings(env, async () => { throw new Error("An in-person lesson has no Meet notification"); });
    const porto = row("porto-backfill");
    assert.ok(porto.meeting_event_id);
    assert.equal(porto.meeting_sequence, porto.sequence);
    assert.equal(porto.meeting_url, null);
    assert.equal(events.get(porto.meeting_event_id).location, "Porto");
  });
  await test("connection status counts unsynced online and Porto lessons, including stale updates", async () => {
    addBooking("status-online");
    addBooking("status-porto", { location: "porto" });
    addBooking("status-stale", { location: "porto", meeting_event_id: "stale-event", meeting_sequence: 0, sequence: 1 });
    addBooking("status-room-pending", { meeting_event_id: "pending-event", meeting_sequence: 0, meeting_url: null });
    addBooking("status-synced-porto", { location: "porto", meeting_event_id: "synced-porto", meeting_sequence: 0 });
    addBooking("status-synced-online", { meeting_event_id: "synced-online", meeting_sequence: 0, meeting_url: link });
    addBooking("status-completed", { ends_at: iso(-1) });
    addBooking("status-cancelled", { status: "cancelled" });
    addBooking("status-payment-pending", { status: "pending_payment" });
    assert.equal((await calendarConnectionStatus(env)).pending, 4);
  });
  await test("teacher invitations stay on the direct calendar route during reconnect", async () => {
    assert.equal(await calendarOwnsTeacherInvites(env), true);
    assert.equal(await calendarOwnsTeacherInvites({ ...env, GOOGLE_CALENDAR_ENABLED: "0" }), false);
    db.prepare("UPDATE google_calendar_connections SET status='reconnect' WHERE id=1").run();
    assert.equal(await calendarOwnsTeacherInvites(env), true, "Reconnect must not reintroduce duplicate ICS invitations");
    db.prepare("UPDATE google_calendar_connections SET calendar_id=NULL WHERE id=1").run();
    assert.equal(await calendarOwnsTeacherInvites(env), false);
    db.exec("DELETE FROM google_calendar_connections");
    assert.equal(await calendarOwnsTeacherInvites(env), false);
    await connectFixture();
    db.prepare("UPDATE students SET role='student' WHERE id='teacher'").run();
    assert.equal(await calendarOwnsTeacherInvites(env), false);
  });
  await test("cancellation during provider work hides link and reconciles same event", async () => {
    const input = addBooking("race-cancel");
    duringImport = async () => { duringImport = null; db.prepare("UPDATE bookings SET status='cancelled', sequence=1 WHERE id=?").run(input.id); };
    const result = await prepareMeeting(env, input);
    assert.equal(meetingUrl(result), null);
    assert.ok(result.meeting_event_id, "Provider identity survives the cancellation race");
    await syncPendingMeetings(env, async () => { throw new Error("Cancelled lesson must not be emailed"); });
    assert.equal(events.get(result.meeting_event_id).status, "cancelled");
  });
  await test("invalid grant asks teacher to reconnect and role loss disables access", async () => {
    tokenError = true;
    await prepareMeeting(env, addBooking("revoked-provider"));
    const status = await calendarConnectionStatus(env);
    assert.equal(status.needsReconnect, true);
    assert.equal(status.connected, false);
    const count = requests.length;
    await prepareMeeting(env, row("revoked-provider"));
    assert.equal(requests.length, count);
    db.prepare("UPDATE students SET role='student' WHERE id='teacher'").run();
    const hidden = await calendarConnectionStatus(env);
    assert.equal(hidden.email, null);
    assert.equal(hidden.connected, false);
  });
  await test("ready notices retry failures, dedupe successful sends and exclude cancelled", async () => {
    const ready = await prepareMeeting(env, addBooking("notify"));
    let sends = 0;
    await syncPendingMeetings(env, async () => { sends++; return false; });
    assert.equal(row(ready.id).meeting_notified_at, null);
    await syncPendingMeetings(env, async () => { sends++; return true; });
    assert.ok(row(ready.id).meeting_notified_at);
    await syncPendingMeetings(env, async () => { sends++; return true; });
    assert.equal(sends, 2);
    const included = await prepareMeeting(env, addBooking("confirmation-included"));
    await markMeetingNotified(env, included);
    await syncPendingMeetings(env, async () => { throw new Error("Already-included link must not be resent"); });
    // Held until their welcome, or with nowhere to go: never picked, so they cannot crowd out a batch.
    db.prepare("INSERT INTO students (id, email, name, password_hash, role, awaiting_welcome, created_at) VALUES ('waiting', 'waiting@example.invalid', 'Wanda', '', 'student', 1, ?)").run(iso(0));
    await prepareMeeting(env, addBooking("held-welcome", { student_email: "waiting@example.invalid" }));
    await prepareMeeting(env, addBooking("held-no-email", { student_email: "no-email:held" }));
    await prepareMeeting(env, addBooking("held-erased", { student_email: "erased:former" }));
    await syncPendingMeetings(env, async booking => { throw new Error(`${booking.id} is held, so it is not picked`); });
  });
  await test("first OAuth setup creates one visible app calendar and reconnect reuses it", async () => {
    db.exec("DELETE FROM google_calendar_connections");
    let { callback } = await begin();
    assert.equal(await finishCalendarConnection(env, callback), "connected");
    assert.equal(db.prepare("SELECT calendar_id FROM google_calendar_connections").get().calendar_id, "app-calendar@group.calendar.google.com");
    const displayRequest = requests.find(request => request.url.includes("/users/me/calendarList/"));
    assert.ok(displayRequest);
    assert.deepEqual(JSON.parse(displayRequest.body), { selected: true, hidden: false });
    ({ callback } = await begin());
    assert.equal(await finishCalendarConnection(env, callback), "connected");
    assert.equal(requests.filter(request => request.url === "https://www.googleapis.com/calendar/v3/calendars" && request.method === "POST").length, 1);
  });
  await test("ambiguous calendar creation is not blindly repeated on reconnect", async () => {
    db.exec("DELETE FROM google_calendar_connections");
    calendarCreationFailure = true;
    let { callback } = await begin();
    assert.equal(await finishCalendarConnection(env, callback), "error");
    const account = db.prepare("SELECT * FROM google_calendar_connections").get();
    assert.equal(account.calendar_id, null);
    assert.ok(account.calendar_creation_attempted_at);
    calendarCreationFailure = false;
    ({ callback } = await begin());
    assert.equal(await finishCalendarConnection(env, callback), "error");
    assert.equal(requests.filter(request => request.url === "https://www.googleapis.com/calendar/v3/calendars" && request.method === "POST").length, 1);
  });
  await test("a confirmed setup recovery resumes from the saved grant once without OAuth", async () => {
    db.exec("UPDATE google_calendar_connections SET calendar_id=NULL, calendar_creation_attempted_at=NULL");
    await syncPendingMeetings(env, async () => true);
    assert.equal(db.prepare("SELECT calendar_id FROM google_calendar_connections").get().calendar_id, "app-calendar@group.calendar.google.com");
    await syncPendingMeetings(env, async () => true);
    assert.equal(requests.filter(request => request.url === "https://www.googleapis.com/calendar/v3/calendars" && request.method === "POST").length, 1);
    assert.ok(!requests.some(request => String(request.body).includes("authorization_code")));
  });
  await test("token failure before calendar creation leaves setup retryable", async () => {
    db.exec("UPDATE google_calendar_connections SET calendar_id=NULL, calendar_creation_attempted_at=NULL");
    tokenError = true;
    await syncPendingMeetings(env, async () => true);
    assert.equal(db.prepare("SELECT calendar_creation_attempted_at FROM google_calendar_connections").get().calendar_creation_attempted_at, null);
    assert.ok(!requests.some(request => request.url === "https://www.googleapis.com/calendar/v3/calendars"));
    tokenError = false;
    await syncPendingMeetings(env, async () => true);
    assert.equal(db.prepare("SELECT calendar_id FROM google_calendar_connections").get().calendar_id, "app-calendar@group.calendar.google.com");
  });
  await test("the background sweep never repeats uncertain calendar creation", async () => {
    db.exec("UPDATE google_calendar_connections SET calendar_id=NULL, calendar_creation_attempted_at=NULL");
    calendarCreationFailure = true;
    await syncPendingMeetings(env, async () => true);
    calendarCreationFailure = false;
    await syncPendingMeetings(env, async () => true);
    assert.equal(requests.filter(request => request.url === "https://www.googleapis.com/calendar/v3/calendars" && request.method === "POST").length, 1);
    assert.equal(db.prepare("SELECT calendar_id FROM google_calendar_connections").get().calendar_id, null);
  });
  await test("revocation during code exchange cannot finish connecting", async () => {
    const { callback } = await begin();
    duringCodeExchange = async () => { db.prepare("UPDATE students SET session_version=session_version+1 WHERE id='teacher'").run(); };
    assert.equal(await finishCalendarConnection(env, callback), "error");
    assert.equal(await decryptCalendarToken(env, db.prepare("SELECT refresh_token_encrypted FROM google_calendar_connections").get().refresh_token_encrypted), "fixture-refresh");
  });
  await test("concurrent ready sweeps claim a notification before sending", async () => {
    await prepareMeeting(env, addBooking("notify-concurrent"));
    let sends = 0;
    await syncPendingMeetings(env, async () => {
      sends++;
      await syncPendingMeetings(env, async () => { sends++; return true; });
      return true;
    });
    assert.equal(sends, 1, "Overlapping cron sweeps must not send the same ready email twice");
  });
  await test("notification leases expire and thrown sends release their lease", async () => {
    const ready = await prepareMeeting(env, addBooking("notification-lease"));
    db.prepare("UPDATE bookings SET meeting_notification_claim_until=? WHERE id=?").run(iso(60000), ready.id);
    let sends = 0;
    await syncPendingMeetings(env, async () => { sends++; return true; });
    assert.equal(sends, 0);
    clock += 61000;
    await assert.rejects(syncPendingMeetings(env, async () => { throw new Error("Isolated email outage"); }), /Isolated email outage/);
    assert.equal(row(ready.id).meeting_notification_claim_until, null);
    assert.equal(row(ready.id).meeting_notified_at, null);
    await syncPendingMeetings(env, async () => { sends++; return true; });
    assert.equal(sends, 1);
  });
  await test("OAuth state and PKCE verifier are random, encrypted, expiring and session-bound", async () => {
    const { auth } = await begin();
    assert.equal(auth.origin, "https://accounts.google.com");
    assert.equal(auth.pathname, "/o/oauth2/v2/auth");
    assert.equal(auth.searchParams.get("code_challenge_method"), "S256");
    assert.equal(CALENDAR_SCOPE, "https://www.googleapis.com/auth/calendar.app.created");
    assert.equal(auth.searchParams.get("scope"), `openid email ${CALENDAR_SCOPE}`);
    const stored = db.prepare("SELECT * FROM google_calendar_oauth_states").get();
    assert.equal(stored.state_hash, Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(auth.searchParams.get("state")))).toString("hex"));
    assert.equal(stored.session_hash, "isolated-session-hash");
    assert.equal(stored.expires_at, iso(600000));
    const verifier = await decryptCalendarToken(env, stored.verifier_encrypted);
    assert.notEqual(stored.verifier_encrypted, verifier);
    const challenge = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))).toString("base64url");
    assert.equal(auth.searchParams.get("code_challenge"), challenge);
    const next = await begin();
    assert.notEqual(next.auth.searchParams.get("state"), auth.searchParams.get("state"));
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM google_calendar_oauth_states").get().count, 1);
    await startCalendarConnection(env, teacher(), "fresh-session-hash");
    const freshState = db.prepare("SELECT * FROM google_calendar_oauth_states").get();
    beforeRun = sql => {
      if (!sql.startsWith("DELETE FROM google_calendar_oauth_states")) return;
      beforeRun = null;
      db.prepare("INSERT INTO revoked_sessions (token_hash,expires_at) VALUES ('isolated-session-hash',?)").run(iso(600000));
    };
    await assert.rejects(startCalendarConnection(env, teacher(), "isolated-session-hash"), /sign in again/);
    assert.deepEqual(db.prepare("SELECT * FROM google_calendar_oauth_states").get(), freshState,
      "A revoked setup request cannot delete a fresh session's OAuth state");
  });
  await test("OAuth connects matching verified identity once, preserving teacher ownership", async () => {
    const { callback } = await begin();
    assert.equal(await finishCalendarConnection(env, callback), "connected");
    const account = db.prepare("SELECT * FROM google_calendar_connections").get();
    assert.equal(account.teacher_id, "teacher");
    assert.equal(await decryptCalendarToken(env, account.refresh_token_encrypted), "isolated-refresh-only");
    assert.equal(await finishCalendarConnection(env, callback), "error");
  });
  await test("OAuth rejects expiry, revocation, role/session changes and wrong Google identity", async () => {
    for (const mutate of [
      () => db.prepare("UPDATE google_calendar_oauth_states SET expires_at=?").run(iso(-1)),
      () => db.prepare("INSERT INTO revoked_sessions (token_hash, expires_at) VALUES ('isolated-session-hash', ?)").run(iso(600000)),
      () => db.prepare("UPDATE students SET session_version=session_version+1 WHERE id='teacher'").run(),
      () => db.prepare("UPDATE students SET role='student' WHERE id='teacher'").run(),
    ]) {
      await reset(); const { callback } = await begin(); mutate();
      const count = requests.length;
      assert.equal(await finishCalendarConnection(env, callback), "error");
      assert.equal(requests.length, count, "Invalid local state never exchanges an OAuth code");
    }
    // A recovery or logout can win after the final read and token encryption.
    // The grant write itself must still prove that the original teacher session holds.
    for (const mutate of [
      () => db.prepare("UPDATE students SET session_version=session_version+1 WHERE id='teacher'").run(),
      () => db.prepare("UPDATE students SET role='student' WHERE id='teacher'").run(),
      () => db.prepare("INSERT INTO revoked_sessions (token_hash, expires_at) VALUES ('isolated-session-hash', ?)").run(iso(600000)),
    ]) {
      await reset(); const { callback } = await begin();
      beforeRun = sql => {
        if (!sql.includes("INSERT INTO google_calendar_connections")) return;
        beforeRun = null; mutate();
      };
      assert.equal(await finishCalendarConnection(env, callback), "error");
      assert.equal(await decryptCalendarToken(env, db.prepare("SELECT refresh_token_encrypted FROM google_calendar_connections").get().refresh_token_encrypted), "fixture-refresh");
    }
    await reset(); const { callback } = await begin(); oauthProfile = { sub: "someone-else", email: "other@example.invalid" };
    assert.equal(await finishCalendarConnection(env, callback), "error");
    assert.equal(db.prepare("SELECT email FROM google_calendar_connections").get().email, "ines@example.invalid");
  });
  await test("OAuth cancellation consumes state; redirects and missing calendar scope are rejected", async () => {
    let { callback } = await begin(); callback.searchParams.set("error", "access_denied");
    assert.equal(await finishCalendarConnection(env, callback), "cancelled");
    assert.equal(await finishCalendarConnection(env, callback), "error");
    ({ callback } = await begin()); tokenError = 307;
    const previousRequests = requests.length;
    assert.equal(await finishCalendarConnection(env, callback), "error");
    assert.equal(requests.length, previousRequests + 1, "A redirect makes no follow-up provider request");
    assert.equal(await decryptCalendarToken(env, db.prepare("SELECT refresh_token_encrypted FROM google_calendar_connections").get().refresh_token_encrypted), "fixture-refresh");
    tokenError = false;
    ({ callback } = await begin()); oauthScope = "openid email";
    assert.equal(await finishCalendarConnection(env, callback), "error");
    await assert.rejects(startCalendarConnection(env, db.prepare("SELECT * FROM students WHERE id='other-teacher'").get(), "other-session"), /another teacher/);
  });
  await test("status endpoint is protected and only signed-in teachers may start OAuth", async () => {
    const runtime = { ...env, BOOKING_TOKEN_SECRET: "isolated-signing-only", ADMIN_TOKEN: "isolated-admin-only", ALLOWED_ORIGIN: "https://site.example.invalid", SITE_URL: "https://site.example.invalid" };
    const studentSession = await createSession("student", runtime.BOOKING_TOKEN_SECRET);
    const teacherSession = await createSession("teacher", runtime.BOOKING_TOKEN_SECRET);
    async function call(path, token, method = "GET") {
      return worker.fetch(new Request(`https://api.example.invalid${path}`, {
        method, headers: { Origin: runtime.ALLOWED_ORIGIN, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(method === "POST" ? { "Content-Type": "application/json" } : {}) },
        ...(method === "POST" ? { body: "{}" } : {}),
      }), runtime, { waitUntil() {} });
    }
    for (const token of [null, studentSession, "invalid-session"]) {
      assert.equal((await call("/admin/google-calendar", token)).status, 401);
      assert.equal((await call("/admin/google-calendar/connect", token, "POST")).status, 401);
    }
    assert.equal((await call("/admin/google-calendar/connect", runtime.ADMIN_TOKEN, "POST")).status, 403);
    const status = await call("/admin/google-calendar", teacherSession);
    assert.equal(status.status, 200);
    const data = await status.json();
    assert.deepEqual(Object.keys(data).sort(), ["configured", "connected", "email", "needsReconnect", "pending"].sort(), "Status never exposes encrypted credentials or OAuth state");
    assert.equal(data.connected, true);
    const connected = await call("/admin/google-calendar/connect", teacherSession, "POST");
    assert.equal(connected.status, 200);
    assert.equal(new URL((await connected.json()).url).origin, "https://accounts.google.com");
    db.prepare("INSERT INTO revoked_sessions (token_hash, expires_at) VALUES (?, ?)").run(await sessionHash(teacherSession), Date.now() + 3600000);
    assert.equal((await call("/admin/google-calendar", teacherSession)).status, 401);
    assert.equal((await call("/admin/google-calendar/connect", teacherSession, "POST")).status, 401);
  });
  await test("her change of place moves the one calendar event, dropping the Meet room for Porto and asking for a new one online", async () => {
    const runtime = { ...env, BOOKING_TOKEN_SECRET: "isolated-signing-only", ALLOWED_ORIGIN: "https://site.example.invalid", SITE_URL: "https://site.example.invalid", EMAIL_DRY_RUN: "1", TEACHER_NOTIFICATIONS_ENABLED: "0" };
    const teacherSession = await createSession("teacher", runtime.BOOKING_TOKEN_SECRET);
    const ready = await prepareMeeting(env, addBooking("teacher-place"));
    const eventId = ready.meeting_event_id;
    assert.equal(meetingUrl(ready), link);
    const change = async location => {
      const tasks = [];
      const response = await worker.fetch(new Request(`https://api.example.invalid/admin/bookings/${ready.id}/change`, {
        method: "POST", headers: { Origin: runtime.ALLOWED_ORIGIN, "Content-Type": "application/json", Authorization: `Bearer ${teacherSession}` },
        body: JSON.stringify({ location, following: false })
      }), runtime, { waitUntil(promise) { tasks.push(promise); } });
      assert.equal(response.status, 200, await response.clone().text());
      await Promise.all(tasks);
      return row(ready.id);
    };
    const porto = await change("porto");
    assert.equal(porto.sequence, 1);
    assert.equal(porto.meeting_sequence, 1, "synced with the confirmation, not left for the sweep");
    assert.equal(porto.meeting_event_id, eventId);
    assert.equal(porto.meeting_url, null);
    assert.equal(events.get(eventId).location, "Porto");
    assert.equal(events.get(eventId).hangoutLink, undefined);
    const online = await change("online");
    assert.equal(online.meeting_event_id, eventId);
    assert.equal(meetingUrl(online), link);
    assert.equal(events.get(eventId).location, "Online");
    assert.equal(events.size, 1);
  });
  await test("single Calendar 401 recovers cleanly; repeated 401 or invalid_grant flips to reconnect, emails teacher once, and stops promising Meet links in reminders", async () => {
    const mailEnv = {
      ...env,
      BOOKING_TOKEN_SECRET: "isolated-signing-only",
      SITE_URL: "https://site.example.invalid",
      RESEND_API_KEY: "re_isolated",
      EMAIL_DRY_RUN: "0",
      TEACHER_EMAIL: "ines@example.invalid",
      TEACHER_NOTIFICATIONS_ENABLED: "1",
    };
    // Single 401 evicts cached access token, refreshes once, succeeds, keeps active, and sends no reconnect email.
    authFailCount = 1;
    const recovered = await prepareMeeting(mailEnv, addBooking("single-401"));
    assert.equal(meetingUrl(recovered), link);
    assert.equal((await calendarConnectionStatus(mailEnv)).connected, true);
    assert.equal(sentEmails.length, 0);

    // While connected, a day-before reminder without a link yet promises one when ready.
    addBooking("rem-connected", { starts_at: iso(20 * 3600000), ends_at: iso(21 * 3600000), created_at: iso(-48 * 3600000) });
    await sendLessonReminders(mailEnv, new Date(clock));
    const connectedReminder = sentEmails.find(mail => mail.text.includes("Reference: rem-connected"));
    assert.ok(connectedReminder);
    assert.ok(connectedReminder.text.includes("We’ll send your Google Meet link as soon as it’s ready."));

    // Double 401 transitions status -> reconnect and emails Inês once.
    authFailCount = 2;
    await prepareMeeting(mailEnv, addBooking("double-401"));
    const disconnected = await calendarConnectionStatus(mailEnv);
    assert.equal(disconnected.needsReconnect, true);
    assert.equal(disconnected.connected, false);
    const reconnectMails = () => sentEmails.filter(mail => mail.to.includes("ines@example.invalid") && mail.subject.includes("Reconnect Google Calendar"));
    assert.equal(reconnectMails().length, 1);
    assert.match(reconnectMails()[0].text, /won’t get Google Meet links/);
    assert.match(reconnectMails()[0].text, /https:\/\/site\.example\.invalid\/schedule\//);

    // A second failure for the same broken connection does not email Inês again.
    db.prepare("UPDATE google_calendar_connections SET status = 'active' WHERE id = 1").run();
    tokenError = true;
    await prepareMeeting(mailEnv, addBooking("same-grant-again"));
    assert.equal(reconnectMails().length, 1, "dedupeKey suppresses duplicate emails for the same broken grant");

    // While status = reconnect, reminders must not promise a Google Meet link is coming.
    addBooking("rem-reconnect", { starts_at: iso(20 * 3600000), ends_at: iso(21 * 3600000), created_at: iso(-48 * 3600000) });
    await sendLessonReminders(mailEnv, new Date(clock));
    const reconnectReminder = sentEmails.find(mail => mail.text.includes("Reference: rem-reconnect"));
    assert.ok(reconnectReminder);
    assert.ok(!reconnectReminder.text.includes("Google Meet"), "disconnected calendar must not promise a Meet link");

    // After reconnecting with a fresh grant, a future breakage emails Inês once again.
    tokenError = false;
    db.prepare("UPDATE google_calendar_connections SET refresh_token_encrypted = ?, status = 'active' WHERE id = 1")
      .run(await encryptCalendarToken(env, "reconnected-refresh"));
    tokenError = true;
    await prepareMeeting(mailEnv, addBooking("new-grant-broken"));
    assert.equal(reconnectMails().length, 2);
  });
  await test("ghost Google events are prevented when creation fails mid-poll or a booking cancels before event ID is stored", async () => {
    // 1. Event is imported as pending, then bounded poll throws 503: error handler persists meeting_event_id.
    mode = "pending";
    failPoll = true;
    const pollFailed = await prepareMeeting(env, addBooking("poll-fail-cancel"));
    assert.ok(pollFailed.meeting_event_id, "verified event ID is persisted even when post-import polling throws");
    assert.equal(pollFailed.meeting_attempts, 1);
    assert.equal(events.get(pollFailed.meeting_event_id).status, "confirmed");
    failPoll = false;
    mode = "ready";
    db.prepare("UPDATE bookings SET status = 'cancelled', sequence = 1, meeting_retry_at = NULL WHERE id = ?").run(pollFailed.id);
    await syncPendingMeetings(env, async () => { throw new Error("Cancelled lesson must not be emailed"); });
    assert.equal(events.get(pollFailed.meeting_event_id).status, "cancelled");
    assert.equal(row(pollFailed.id).meeting_sequence, 1);

    // 2. Worker died after Google created the event without saving meeting_event_id (stale claim OR attempts > 0).
    for (const [id, extra] of [
      ["ghost-claim", { meeting_claim_id: "crashed-claim", meeting_retry_at: iso(-1000) }],
      ["ghost-attempts", { meeting_attempts: 1, meeting_retry_at: iso(-1000) }],
    ]) {
      addBooking(id, { status: "cancelled", sequence: 1, ...extra });
      const ghostEventId = `ghost-${id}`;
      events.set(ghostEventId, {
        id: ghostEventId,
        iCalUID: calendarUid(id),
        status: "confirmed",
        extendedProperties: { private: { app: "portuguese-with-ines", bookingId: id } },
      });
      await syncPendingMeetings(env, async () => { throw new Error("Cancelled lesson must not be emailed"); });
      assert.equal(events.get(ghostEventId).status, "cancelled", `${id} ghost event is soft-cancelled via iCalUID`);
      assert.equal(row(id).meeting_event_id, ghostEventId);
      assert.equal(row(id).meeting_sequence, 1);
      assert.equal(row(id).meeting_claim_id, null);
      assert.equal(row(id).meeting_attempts, 0);
    }

    // 3. Cancelled row with prior attempt where Google never created an event reconciles cleanly and stops retrying.
    addBooking("cancelled-never-created", { status: "cancelled", sequence: 1, meeting_attempts: 1, meeting_retry_at: iso(-1000) });
    await syncPendingMeetings(env, async () => { throw new Error("Cancelled lesson must not be emailed"); });
    assert.equal(row("cancelled-never-created").meeting_event_id, null);
    assert.equal(row("cancelled-never-created").meeting_sequence, 1);
    assert.equal(row("cancelled-never-created").meeting_attempts, 0);
    const afterReconcile = requests.length;
    await syncPendingMeetings(env, async () => true);
    assert.equal(requests.length, afterReconcile, "reconciled empty cancellation is not queried again");
  });
  await test("pending Meet rooms back off up to 15m (keeping 1m within 24h), save meeting_sequence, and never starve real changes", async () => {
    mode = "pending";
    // Far-off lesson (> 24h away): saves meeting_sequence and backs off 1m, 2m, 4m, 8m, 15m, 15m.
    const farStart = iso(7 * 86400000);
    const farEnd = iso(7 * 86400000 + 3600000);
    addBooking("far-pending", { starts_at: farStart, ends_at: farEnd });
    const expectedDelaysMin = [1, 2, 4, 8, 15, 15];
    for (const [index, minutes] of expectedDelaysMin.entries()) {
      const result = await prepareMeeting(env, row("far-pending"));
      assert.equal(result.meeting_sequence, 0, "meeting_sequence is saved while pending");
      assert.equal(result.meeting_attempts, index + 1);
      assert.equal(Date.parse(result.meeting_retry_at) - clock, minutes * 60000, `attempt ${index + 1} backs off ${minutes}m`);
      clock += minutes * 60000 + 1000;
    }

    // Near lesson (within 24h): stays at 1m even after several pending attempts.
    addBooking("near-pending", { starts_at: iso(12 * 3600000), ends_at: iso(13 * 3600000), meeting_attempts: 4 });
    const near = await prepareMeeting(env, row("near-pending"));
    assert.equal(near.meeting_sequence, 0);
    assert.equal(Date.parse(near.meeting_retry_at) - clock, 60000, "within 24h stays at 1m");

    // 6 earlier due pending rooms cannot starve a 7th later lesson that is a real change (new, rescheduled, or cancelled).
    db.exec("DELETE FROM bookings");
    for (let i = 1; i <= 6; i += 1) {
      const start = iso((2 + i) * 86400000);
      addBooking(`pending-${i}`, {
        starts_at: start, ends_at: iso((2 + i) * 86400000 + 3600000),
        meeting_event_id: `pending-event-${i}`, meeting_sequence: 0, meeting_url: null, meeting_retry_at: iso(-1000),
      });
      events.set(`pending-event-${i}`, {
        id: `pending-event-${i}`, iCalUID: calendarUid(`pending-${i}`), status: "confirmed",
        summary: "Portuguese lesson · Ana", description: "Online", location: "Online", visibility: "default",
        start: { dateTime: start }, end: { dateTime: iso((2 + i) * 86400000 + 3600000) },
        extendedProperties: { private: { app: "portuguese-with-ines", bookingId: `pending-${i}` } },
        conferenceData: { createRequest: { requestId: `pwi-pending-${i}-0-0-${clock.toString(36)}`, status: { statusCode: "pending" } } },
      });
    }
    mode = "ready";
    const laterStart = iso(20 * 86400000);
    const laterEnd = iso(20 * 86400000 + 3600000);
    addBooking("later-new", { starts_at: laterStart, ends_at: laterEnd });
    addBooking("later-moved", { starts_at: iso(21 * 86400000), ends_at: iso(21 * 86400000 + 3600000), meeting_event_id: "moved-ev", meeting_sequence: 0, sequence: 1 });
    events.set("moved-ev", {
      id: "moved-ev", iCalUID: calendarUid("later-moved"), status: "confirmed",
      extendedProperties: { private: { app: "portuguese-with-ines", bookingId: "later-moved" } },
      start: { dateTime: iso(19 * 86400000) }, end: { dateTime: iso(19 * 86400000 + 3600000) },
    });
    addBooking("later-cancelled", { starts_at: iso(22 * 86400000), ends_at: iso(22 * 86400000 + 3600000), status: "cancelled", meeting_event_id: "cancel-ev", meeting_sequence: 0, sequence: 1 });
    events.set("cancel-ev", {
      id: "cancel-ev", iCalUID: calendarUid("later-cancelled"), status: "confirmed",
      extendedProperties: { private: { app: "portuguese-with-ines", bookingId: "later-cancelled" } },
    });
    await syncPendingMeetings(env, async () => true);
    assert.equal(meetingUrl(row("later-new")), link, "new booking runs ahead of earlier pending rooms");
    assert.equal(row("later-moved").meeting_sequence, 1, "rescheduled booking runs ahead of earlier pending rooms");
    assert.equal(events.get("cancel-ev").status, "cancelled", "cancelled booking runs ahead of earlier pending rooms");
  });
  await test("nightly top-up weeks do not send Meet link emails 12 weeks early because of an earlier series confirmation", async () => {
    db.prepare("INSERT INTO booking_series (id, student_id, lesson_type_id, weekday, minute_of_day, created_at, updated_at) VALUES ('topup-series', 'student', 'single', 1, 600, ?, ?)")
      .run(iso(-14 * 86400000), iso(-14 * 86400000));
    // Original booking email went out 14 days ago.
    db.prepare("INSERT INTO email_log (booking_id, kind, recipient, dedupe_key, status, created_at) VALUES ('week-1', 'student_series_booked', 'ana@example.invalid', 'student:series:topup-series:week-1', 'sent', ?)")
      .run(iso(-14 * 86400000));
    // Week 1 existed when the original booking email went out; week 13 was added silently by a nightly top-up 7 days later.
    await prepareMeeting(env, addBooking("week-1", {
      series_id: "topup-series",
      starts_at: iso(7 * 86400000), ends_at: iso(7 * 86400000 + 3600000),
      created_at: iso(-14 * 86400000 - 1000),
    }));
    await prepareMeeting(env, addBooking("week-13", {
      series_id: "topup-series",
      starts_at: iso(84 * 86400000), ends_at: iso(84 * 86400000 + 3600000),
      created_at: iso(-7 * 86400000),
    }));
    const sent = [];
    await syncPendingMeetings(env, async booking => { sent.push(booking.id); return true; }, { leadHours: 24, quietHours: 36 });
    assert.deepEqual(sent, ["week-1"], "top-up week waits for its day-before reminder instead of emailing 12 weeks early");
    assert.equal(row("week-13").meeting_notified_at, null);

    // A later series move email AFTER week-13 existed does authorize its link email.
    db.prepare("INSERT INTO email_log (booking_id, kind, recipient, dedupe_key, status, created_at) VALUES ('week-1', 'student_series_moved', 'ana@example.invalid', 'student:series-moved:topup-series:week-1:1', 'sent', ?)")
      .run(iso(-1 * 86400000));
    await syncPendingMeetings(env, async booking => { sent.push(booking.id); return true; }, { leadHours: 24, quietHours: 36 });
    assert.deepEqual(sent, ["week-1", "week-13"]);
    assert.ok(row("week-13").meeting_notified_at);
  });
  console.log(`${passed} meeting service integration tests passed (SQLite, isolated Google/notifications).`);
} finally {
  globalThis.fetch = originalFetch;
  globalThis.Date = NativeDate;
  console.warn = originalWarn;
  db.close();
}
