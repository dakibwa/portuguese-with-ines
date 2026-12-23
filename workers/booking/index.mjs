import { EXTRA_HOURS_NOTE, LESSON_TYPES_SQL, SETTINGS_SQL, availabilityRevisionSql, calendarExceptions, computeAvailability, loadTeachingHours, inTimeOff, isSlotBookable, loadLessonType, loadSettings, normaliseBlockedSpans, normaliseOnlineOnlyPeriods, onlineOnlyProblem, parseSettingsRows } from "./availability.mjs";
import {
  OPEN_ENDED_HORIZON_WEEKS,
  SERIES_LENGTHS,
  normaliseWeeks,
  occurrenceInstants,
  outstandingFor,
  planOccurrences,
  slotOf
} from "./series.mjs";
import { buildCalendarFeed, buildCalendarInvite, buildCalendarSeriesInvite, calendarUid } from "./ics.mjs";
import { deliver as sendEmail, EMAIL_MAX_ATTEMPTS, emailLifecycle, emailLifecycleMatchesSql, LIFECYCLE_EMAIL_KINDS, purgeExpiredEmailPayloads, retryEmail, splitWhen } from "./email.mjs";
import {
  FREE_LABEL, emailChangeConfirm, emailChangeNotice, homeworkPublished, homeworkReturned,
  lessonBookedTeacher, lessonCancelledTeacher, lessonMovedTeacher, lessonReminder,
  mondayDigest, morningBriefing,
  passwordReset, paymentFailed, paymentReceipt, paymentReceivedTeacher, paymentRefunded, priceValue, signInLink, studentBooked,
  studentCancelled, studentMoved, unpaidLessonFollowUp, waitlistSlotOpen, welcome as welcomeTemplate, dormantInvite
} from "./email-templates.mjs";
import { ERASED_EMAIL, NO_EMAIL_YET, isNoEmailYet, isPlaceholderEmail, realEmail, withRealEmail } from "./no-email.mjs";
import { isStudentLike, studentEmailableSql, studentLikeSql } from "./student-like.mjs";
import {
  chargeSavedCard,
  checkoutSessionProblem,
  createCardSetupSession,
  createCheckoutSession,
  createLessonCardSession,
  createStudentCardSession,
  expireCheckoutSession,
  listCompletedCheckoutSessions,
  refundPayment,
  retrieveCharge,
  retrieveCheckoutSession,
  retrievePaymentIntent,
  retrieveRefund,
  retrieveSetupIntent,
  lessonCardSessionProblem,
  setupSessionProblem,
  studentCardSessionProblem,
  stripeConfigured,
  stripeMode,
  stripeProblemIsRetryable,
  stripeRefused,
  stripeReady,
  verifyWebhook
} from "./stripe.mjs";
import {
  NO_SHOW_WINDOW_HOURS,
  PAID_BY_HAND_MARK,
  PAYMENT_CONSENT_VERSION,
  studentConsentVersionAt,
  STUDENT_CARD_CONSENT_VERSION,
  bookingNoticeHours,
  bookingSameDayFeeCents,
  bookingNoShowFeeCents,
  changePolicy,
  lessonTypeChangeProblem,
  planSeriesCancellation
} from "./policy.mjs";
import { verifyGoogleIdToken } from "./google.mjs";
import {
  createResetToken,
  createSession,
  createSignInToken,
  hashPassword,
  normaliseEmail,
  passwordProblem,
  readResetToken,
  readSession,
  readSignInToken,
  sessionVersion,
  sessionHash,
  studentSessionSql,
  verifyPassword
} from "./auth.mjs";
import {
  homeZone,
  addDaysToKey,
  dateKey,
  dayBounds,
  differingZonedTime,
  eachDateKey,
  formatInZone,
  formatShort,
  isValidTimeZone,
  parseDateKey,
  weekdayOf,
  zoneName,
  zonedParts,
  zonedToUtc
} from "./time.mjs";
import { asTutor, currentTutor, tutorOf } from "./tutor.mjs";
import { envForTutor, everyTutor, tutorForRequest } from "./directory.mjs";
import { base64Url, bookingReference, createManageToken, createUnsubscribeToken, readManageToken, readUnsubscribeToken, safeEqual, sign } from "./tokens.mjs";
import { receiptLines, receiptMonth, yearTotals } from "./receipts.mjs";
import { buildMonthlyStatement, renderMonthlyStatementHtml } from "./statement.mjs";
import { ExpressionProblem, expressionsRequest } from "./expressions.mjs";
import { approvedTranslations, pendingTranslationCount, submitTranslation, translationsMissing, translationsReview } from "./expression-translations.mjs";
import { HomeworkProblem, HOMEWORK_PHOTO_BODY_LIMIT, deleteHomework, teacherHomework, studentHomework, homeworkReturns, notifyHomeworkSubmissions, studentNotes, saveStudentPlan } from "./homework.mjs";
import { NOTE_BODY_LIMIT, addStudentNote, deleteStudentNote, editStudentNote, organiseStudent, studentNotePhoto, studentRecord, undoOrganise } from "./student-notes.mjs";
import { WRAP_PATH, handleWrap } from "./wraps.mjs";
import { PAINTING_BODY_LIMIT, PUBLISHED_EXPRESSIONS_SQL, closedExpressions, expressionOfTheWeek, expressionsOpenToStudents, formatExpressionOfTheWeek, keepPainting, pickExpression, studentExpressions, studentPaintings } from "./student-expressions.mjs";
import { findRecurringCode, studentRates, studentLessonType, lessonPriceSnapshot, lessonPriceSnapshotSql, studentTypePriceSql, priceForMove, teacherRate, withDerived, rateLimitAddress, takeRateLimit, recentBookingUsage, bookingBudget, prepareBookingMarkers } from "./rates.mjs";
import { nifProblem, normaliseNif } from "./nif.mjs";
import { DOMESTIC_VAT, connectionCountry, countryName, normaliseCountry, receiptVat } from "./residence.mjs";
import { formatEuros } from "./money.mjs";
import { bookingSelection, claimSelection } from "./selection.mjs";
import { calendarOwnsTeacherInvites, calendarConnectionStatus, startCalendarConnection, finishCalendarConnection, prepareMeeting, meetingUrl, markMeetingNotified, syncPendingMeetings } from "./meeting-service.mjs";

const MAX_BOOKING_HORIZON_DAYS = 365;
const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") ?? "";
  const allowed = String(env.ALLOWED_ORIGIN ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);

  const base = {
    "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,Authorization",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin"
  };

  // Echo the origin only when it is genuinely allowed. Falling back to the
  // first configured origin sends a header that can never match the caller,
  // which the browser reports as a mismatch rather than as "not allowed" —
  // the same confusing error either way, but only one of them is honest.
  return allowed.includes(origin) ? { ...base, "Access-Control-Allow-Origin": origin } : base;
}

function json(data, status, request, env) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HEADERS, ...corsHeaders(request, env) }
  });
}

function fail(message, status, request, env) {
  return json({ error: message }, status, request, env);
}

export function bookingPaymentProblem({ paymentRequired, stripeIsReady, paymentConsent, tutor = currentTutor() }) {
  if (paymentRequired && !stripeIsReady) {
    return {
      status: 503,
      message: `Payment isn’t available just now. Please try again in a few minutes, or message ${tutor.shortName}.`
    };
  }
  if (paymentRequired && paymentConsent !== true) {
    return {
      status: 400,
      message: "Please agree to the saved-card and after-lesson payment terms before booking."
    };
  }
  return null;
}

/**
 * The body as an object, or an empty one.
 *
 * `null`, `7`, `"hi"` and `true` are all valid JSON, so a parse that succeeded
 * was not enough — those went straight into handlers doing `body.notes` and
 * `"repeat" in body`, and a four-byte unauthenticated body turned into a 500.
 */
/**
 * The largest body a POST may send: photos to read, a worksheet being made,
 * a student's answers or painting, a spoken or photographed note, an
 * expression; anything else 32 KB. Checked against
 * Content-Length before anything is read, and again while reading.
 */
function bodyLimitFor(path) {
  if (/^\/admin\/lessons\/[^/]+\/homework\/transcribe$/.test(path)) return HOMEWORK_PHOTO_BODY_LIMIT;
  if (/^\/admin\/lessons\/[^/]+\/homework(?:\/(?:generate|publish|return))?$/.test(path)) return 1048576;
  if (/^\/me\/homework\/[^/]+(?:\/submit)?$/.test(path)) return 262144;
  if (/^\/admin\/students\/[^/]+\/notes$/.test(path)) return NOTE_BODY_LIMIT;
  if (PAINTING_PATH.test(path)) return PAINTING_BODY_LIMIT;
  if (path === "/admin/expressions" || path.startsWith("/admin/expressions/")) return 131072;
  return 32768;
}

async function readJson(request, limit = 32768) {
  const text = await readBody(request, limit);
  try {
    const data = JSON.parse(text);
    return data && typeof data === "object" && !Array.isArray(data) ? data : {};
  } catch {
    return {};
  }
}

async function readBody(request, limit) {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw Object.assign(new Error("Request too large."), { status: 413 });
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(bytes);
}

function siteUrl(env, path = "") {
  return `${tutorOf(env).site.url}${path}`;
}

/** Every student action now opens inside the one booking workspace. */
function studentManageUrl(env, token) {
  return siteUrl(env, `/book/?manage=${encodeURIComponent(token)}`);
}

/*
 * Deliberately narrower than the RFC. The old pattern allowed quotes, brackets,
 * commas and semicolons in the local part — none of which Resend will send to,
 * and all of which then travelled into the iCalendar ATTENDEE line. Refusing
 * them at registration puts the error in front of the person who can fix it.
 */
function isEmail(value) {
  return /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~.-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/.test(
    String(value ?? "").trim()
  );
}

/*
 * Control characters and the invisible marks that reorder or hide text have no
 * place in a name or a note. They used to reach Inês's subject lines, calendar
 * and receipts unchanged: a right-to-left override reversed the rest of a
 * subject, and a NUL silently cut the stored name short. Whitespace controls
 * still collapse to a single space, and the cut counts characters, so it never
 * leaves half of an emoji behind.
 */
const HIDDEN_TEXT = /[\u0000-\u0008\u000E-\u001F\u007F-\u009F\u200B\u2060\u202A-\u202E\u2066-\u2069\uFEFF]/g;

function cleanText(value, maxLength) {
  const text = String(value ?? "").replace(HIDDEN_TEXT, "").replace(/\s+/g, " ").trim();
  return Array.from(text).slice(0, maxLength).join("").trim();
}

/** Public shape of a booking. Never leaks another student's details. */
function publicBooking(row, lessonType, settings) {
  return {
    reference: row.reference,
    status: row.status,
    lessonType: { id: lessonType.id, name: lessonName(lessonType), durationMinutes: lessonType.duration_minutes, priceCents: row.amount_cents ?? lessonType.price_cents },
    startAt: row.starts_at,
    endAt: row.ends_at,
    location: row.location,
    meetingUrl: meetingUrl(row),
    studentName: row.student_name,
    studentEmail: realEmail(row.student_email),
    studentTimezone: row.student_timezone,
    notes: row.notes,
    rescheduleCount: row.reschedule_count,
    minimumNoticeHours: bookingNoticeHours(row, settings),
    sameDayFeeCents: bookingSameDayFeeCents(row, settings),
    sameDayFeeAutomatic: row.payment_status === "scheduled" || row.payment_status === "processing",
    paymentStatus: row.payment_status,
    amountCents: row.amount_cents,
    paidByHand: row.payment_consent_version === PAID_BY_HAND_MARK
  };
}

/**
 * A lesson is named by its length, never "Single lesson": next to a weekly
 * slot that read as "only one" (12 October 2026, Dan). The trial keeps its
 * own name, being a different thing rather than a different length.
 */
function lessonName(lessonType) {
  return lessonType.id === "trial" ? lessonType.name : `${lessonType.duration_minutes}-minute lesson`;
}

/** The same, with the trial's length beside it, for a row that names the lesson. */
function lessonLine(lessonType) {
  return lessonType.id === "trial" ? `${lessonType.name} · ${lessonType.duration_minutes} minutes` : lessonName(lessonType);
}

/** Description lines shared by her calendar entry and the emails. */
function lessonSummary(row, lessonType) {
  return `${lessonName(lessonType)} — ${row.student_name}`;
}

function lessonDescription(row, lessonType, manageUrl) {
  const lines = [
    lessonLine(lessonType),
    `Student: ${row.student_name}`
  ];
  if (!isNoEmailYet(row.student_email)) lines.push(`Email: ${row.student_email}`);
  if (row.student_phone) lines.push(`Phone: ${row.student_phone}`);
  if (row.student_timezone && row.student_timezone !== homeZone()) lines.push(`Their timezone: ${row.student_timezone}`);
  if (row.notes) lines.push(`Notes: ${row.notes}`);
  if (meetingUrl(row)) lines.push(`Join Google Meet: ${meetingUrl(row)}`);
  lines.push(`Reference: ${row.reference}`);
  if (manageUrl) lines.push(`Manage: ${manageUrl}`);
  return lines.join("\n");
}

function locationLabel(row, tutor = currentTutor()) {
  return row.location === tutor.place.inPersonKey ? `In person, ${tutor.place.city}` : "Online";
}

/** Where a student's address would be, for her eyes: theirs, or that there is none yet. */
function shownEmail(address) {
  return realEmail(address) || "No email yet";
}

/** An email row's place, in the site's words; the calendar file keeps `locationLabel`. */
function placeLabel(row, tutor = currentTutor()) {
  return row.location === tutor.place.inPersonKey ? `In ${tutor.place.city}` : "Online";
}

/**
 * The clock a student reads a lesson on, as the site shows it: their own for
 * an online lesson, Porto's for one in Porto, where it happens.
 */
function lessonZone(row) {
  if (row.location === "porto") return homeZone();
  return isValidTimeZone(row.student_timezone) ? row.student_timezone : homeZone();
}

/** "Wednesday 14 October 2026 at 09:00, Los Angeles time": one time, its clock named. */
function lessonWhen(date, zone) {
  return `${formatInZone(date, zone)}, ${zoneName(zone, date)}`;
}

export function normaliseLocation(value, fallback = "online") {
  if (value === "porto" || value === "online") return value;
  return fallback === "porto" ? "porto" : "online";
}

function emailTerms(row, settings) {
  const fee = bookingSameDayFeeCents(row, settings);
  const noShow = bookingNoShowFeeCents(row, settings);
  const hours = bookingNoticeHours(row, settings);
  return {
    notice: `${hours} hour${hours === 1 ? "" : "s"}`,
    fee: fee > 0 ? formatEuros(fee) : "",
    noShowFee: noShow > 0 ? formatEuros(noShow) : ""
  };
}

/**
 * Development or D1 settings can pause Inês's copies without silencing
 * confirmations, calendar updates, password resets, or other student mail.
 * Her address stays configured because it remains the reply-to address on
 * student messages.
 */
function teacherNotificationsEnabled(env, settings = null) {
  if (settings && typeof settings.teacherNotificationsEnabled === "boolean") {
    return settings.teacherNotificationsEnabled;
  }
  return env.TEACHER_NOTIFICATIONS_ENABLED !== "0";
}

/**
 * A student Inês set up and hasn't welcomed yet, who has never signed in
 * (13 October 2026, Dan): she can add their details and lessons first, and
 * the site sends them nothing until she presses `Send welcome email`. Her own
 * calendar, the blocked time and the lesson's NIF are untouched by this.
 */
function awaitingWelcome(student) {
  return Boolean(student && student.role === "student" && student.awaiting_welcome &&
    !student.password_hash && !student.google_sub && !student.last_login_at);
}

/** If the look-up itself fails, the email goes as it always did. */
async function awaitingWelcomeAt(env, email) {
  try {
    const student = await env.DB.prepare(
      "SELECT role, awaiting_welcome, password_hash, google_sub, last_login_at FROM students WHERE email = ?"
    ).bind(normaliseEmail(email)).first();
    return awaitingWelcome(student);
  } catch {
    return false;
  }
}

/**
 * Whether an email about a student's lesson goes to anyone, for her page to
 * say: there is an address, and nothing is held for their welcome. A student
 * set up by name alone who has since signed in from her invite is not held,
 * and still has nowhere to be emailed: saying they had been left her sure a
 * moved or cancelled lesson had reached them.
 */
async function studentIsEmailed(env, email) {
  return Boolean(realEmail(email)) && !await awaitingWelcomeAt(env, email);
}

/** What she sends by her own press, and brings the student in, is never held. */
const SENT_BEFORE_WELCOME = new Set([
  "student_welcome",
  "student_dormant_invite",
  "student_homework_published",
  "student_homework_returned"
]);

/**
 * Every email leaves through here. Anything about lessons for a student still
 * awaiting their welcome is held: added, moved, cancelled, the Meet link,
 * charges. The welcome itself, her come-back email to a dormant student, and
 * sign-in or address emails they ask for, always go.
 */
async function deliver(env, message) {
  if (message.kind?.startsWith("student_") && !SENT_BEFORE_WELCOME.has(message.kind) && await awaitingWelcomeAt(env, message.to)) {
    return { ok: true, held: true };
  }
  return sendEmail(env, message);
}

function emailIncludedMeeting(result, row, allowAlreadySent = false) {
  // A duplicate proves this link only when its dedupe key includes the URL.
  // Retries of other confirmations may replay a body saved before the room
  // existed, so their actual sent text must contain the current URL.
  const url = meetingUrl(row);
  return Boolean(url && result.ok && !result.held &&
    ((!result.skipped && result.meetingUrls?.includes(url)) || (allowAlreadySent && result.skipped === "already-sent")));
}

/**
 * Every student-facing and teacher-facing message for one lifecycle event.
 * Kept in one place so a change to wording cannot drift between the two sides.
 */
export async function notify(env, { event, row, lessonType, settings, manageUrl, previousStartsAt, previousLessonType, previousLocation, teacherChange = null, byTeacher = false, welcome = null, again = false, restored = false, lateChange = null }) {
  const held = byTeacher && await awaitingWelcomeAt(env, row.student_email);
  const notifyingSequence = row.sequence;
  const notifyingStatus = row.status;
  row = await prepareMeeting(env, row).catch(() => row);
  // A newer change owns its own notification; do not send a stale confirmation
  // after a cancellation or move that happened while Google was responding.
  if (row.sequence !== notifyingSequence || row.status !== notifyingStatus) return [];
  lessonType = { ...lessonType, price_cents: row.amount_cents ?? lessonType.price_cents };
  const teacherEmail = env.TEACHER_EMAIL || settings.teacherEmail;
  const replyTo = settings.replyToEmail || teacherEmail || undefined;
  const start = new Date(row.starts_at);

  // Clocks in words, the site's own vocabulary: "(WEST)" was accurate but
  // jargon. The student reads the lesson on its own clock, as the site shows
  // it, one time named once; Inês reads Porto's, with the student's beneath.
  const portoTime = `${formatInZone(start, homeZone())}, ${zoneName(homeZone())}`;
  const studentZone = isValidTimeZone(row.student_timezone) ? row.student_timezone : homeZone();
  // Null unless the student's clock genuinely reads differently from Porto's.
  const studentTime = differingZonedTime(start, studentZone);
  const studentClock = lessonZone(row);
  const studentWhen = lessonWhen(start, studentClock);

  // The date and time is the one thing the reader is looking for, so it is
  // lifted out of the detail table into its own panel rather than being the
  // second row of five.
  const hero = portoTime;
  // "Jessica’s time" over "Tue 13 Oct, 01:00 · Los Angeles time", a labelled fact in the panel.
  const teacherHeroNote = studentTime
    ? { label: `${row.student_name.split(" ")[0]}’s time`, value: `${formatShort(start, studentZone)} · ${zoneName(studentZone, start)}` }
    : "";
  // Her words go to a student who is emailed; one who is held is not.
  const cancellationMessage = event === "cancelled" && byTeacher && !held
    ? row.cancellation_message?.trim() : "";

  // The student's copy also says what it costs and how paying works — the
  // confirmation is the one email everyone reads, and payment shouldn't be a
  // surprise at the door. Not on a cancellation, where a price is just noise,
  // and not on Inês's copy, which would be telling her her own prices.
  // A current booking says when its saved-card charge happens; one from before
  // automatic payment keeps the old pay-in-person terms.
  const isPaid = row.payment_status === "paid";
  const wasRefunded = row.payment_status === "refunded";
  const isOnCard = row.payment_status === "scheduled" || row.payment_status === "payment_due";
  const isFree = row.payment_status === FREE;
  // Ticked "Already paid": paid to Inês by hand, so nothing is owed.
  const isPaidByHand = row.payment_consent_version === PAID_BY_HAND_MARK;
  // A lesson of hers is paid to her as before, as her own booking email said,
  // whoever's change this email is about: one the student moved from their
  // link used to say "Pay on the day, in person", of an online lesson too.
  const priceTerms = isFree ? "free" : isPaid || isPaidByHand ? "paid" : isOnCard ? "card" : welcome?.card ? "untilCard"
    : byTeacher || row.added_by_teacher ? "asUsual" : "onTheDay";
  const price = event === "cancelled" ? null : priceValue({ tutor: tutorOf(env), terms: priceTerms, amount: formatEuros(lessonType.price_cents) });
  const uid = calendarUid(row.id);
  const method = event === "cancelled" ? "CANCEL" : "REQUEST";
  // The manage link is the student's own credential to this booking, so it
  // belongs only on their copy. Inês's copy is built without it: her calendar
  // is shared and synced in ways a per-booking bearer link should never reach.
  const invite = (attendees, showManageUrl = false) =>
    buildCalendarInvite({
      method,
      uid,
      sequence: row.sequence,
      summary: lessonSummary(row, lessonType),
      description: lessonDescription(row, lessonType, showManageUrl ? manageUrl : ""),
      location: locationLabel(row),
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      organiserName: settings.teacherName,
      organiserEmail: tutorOf(env).site.mailSender,
      attendees,
      url: showManageUrl ? manageUrl : ""
    });

  const tutor = tutorOf(env);
  const automaticSameDayFee = row.payment_status === "scheduled" || row.payment_status === "processing";
  const terms = emailTerms(row, settings);
  const { notice } = terms;
  // The actual charge is fixed when the change is made. Later changes to
  // settings can still reduce the prospective fees in a policy footer.
  const fee = row.same_day_fee_cents == null ? terms.fee : formatEuros(row.same_day_fee_cents);
  const late = Boolean(lateChange ?? row.same_day_change);
  const sameDayNotice = !isPaidByHand && row.same_day_change
    ? `This change was made less than ${notice} before the lesson, so the ${fee} fee ${
        automaticSameDayFee ? "is charged automatically to your saved card" : "applies"
      }.`
    : "";
  const studentMoveLateNote = isPaidByHand
    ? late && !byTeacher
      ? `This change was made less than ${notice} before the lesson. Because this lesson is already paid, ${tutor.shortName} handles any adjustment directly.`
      : ""
    : sameDayNotice;
  const teacherMoveLateNote = isPaidByHand
    ? late && !byTeacher
      ? `This was changed less than ${notice} before the lesson. It’s already marked as paid by hand, so handle any adjustment directly.`
      : ""
    : row.same_day_change
      ? `This was changed less than ${notice} before the lesson, so the ${fee} fee ${automaticSameDayFee ? "is charged automatically to the student’s saved card" : "is due"}.`
      : "";
  const teacherLate = Boolean(!byTeacher && (isPaidByHand ? late : row.same_day_change));

  // Subjects carry the date, not the reference: "PT-LS29CT" tells the reader
  // nothing in an inbox list, and the date is what they are scanning for.
  const shortWhen = formatShort(start, homeZone());
  const studentShortWhen = formatShort(start, studentClock);
  const lessonTypeChanged = Boolean(previousLessonType && previousLessonType.id !== lessonType.id);
  // Her one change of when, how long and where (10 November 2026), as words.
  const change = byTeacher && teacherChange ? {
    time: teacherChange.time, minutes: teacherChange.length ? lessonType.duration_minutes : null,
    fromMinutes: teacherChange.length ? previousLessonType?.duration_minutes : null,
    place: teacherChange.place ? row.location : null, fromPlace: teacherChange.place ? previousLocation : null
  } : null;
  const refundNote = wasRefunded
    ? `Refunded in full: your ${formatEuros(row.amount_cents ?? lessonType.price_cents)} is on its way back to your card and usually shows within a few days.`
    : "";
  const first = row.student_name.split(" ")[0];
  const facts = {
    lesson: lessonLine(lessonType), lessonName: lessonName(lessonType), place: placeLabel(row),
    meetingUrl: meetingUrl(row), reference: row.reference
  };
  const policyArgs = { ...terms, manageUrl: event === "cancelled" ? "" : manageUrl };
  const studentCancelNote = wasRefunded
    ? refundNote
    : isPaidByHand
      ? !byTeacher && late
        ? `This lesson was cancelled less than ${notice} before it started. Because it was already paid directly, ${tutor.shortName} handles any refund or adjustment directly.`
        : `This lesson was already paid directly, so ${tutor.shortName} handles any refund or adjustment directly.`
      : byTeacher
        ? refundNote
        : row.same_day_change
          ? sameDayNotice
          : isOnCard
            ? "The lesson price will not be charged."
            : "";
  const teacherCancelNote = wasRefunded
    ? `${formatEuros(row.amount_cents ?? lessonType.price_cents)} was refunded automatically.`
    : isPaidByHand
      ? !byTeacher && late
        ? `This was cancelled less than ${notice} before the lesson. It was marked as paid by hand, so handle any refund or adjustment directly.`
        : "This lesson was marked as paid by hand, so handle any refund or adjustment directly."
      : row.same_day_change
        ? `This was cancelled less than ${notice} before the lesson, so the ${fee} fee applies.`
        : "";

  const student = event === "booked"
    ? studentBooked({ tutor,
        ...facts, ...policyArgs, first, byTeacher, welcome, restored, when: studentWhen, shortWhen: studentShortWhen, price, paid: isPaid,
        // Older already-paid bookings lock inside the window; saved-card ones stay changeable for the fee.
        policy: isFree ? "free" : isPaidByHand ? "paidByHand" : isPaid && !byTeacher ? "paid" : isOnCard ? "card" : "unpaid"
      })
    : event === "rescheduled"
      ? studentMoved({ tutor,
          ...facts, ...policyArgs, first, byTeacher, lengthChanged: lessonTypeChanged, minutes: lessonType.duration_minutes, change,
          when: studentWhen, shortWhen: studentShortWhen, price, lateNote: studentMoveLateNote,
          policy: row.same_day_change && isOnCard ? "late" : isPaid ? "paid" : isOnCard ? "card" : "again"
        })
      : studentCancelled({ tutor,
          ...facts, first, byTeacher, message: cancellationMessage, when: studentWhen, shortWhen: studentShortWhen,
          note: studentCancelNote
        });

  const nif = await studentNif(env, row.student_id);
  const calendarAttached = !(await calendarOwnsTeacherInvites(env));
  const who = {
    name: row.student_name, email: shownEmail(row.student_email), phone: row.student_phone, nif, notes: row.notes
  };
  const teacherFacts = { ...facts, student: who, byTeacher, held, when: hero, heroNote: teacherHeroNote, shortWhen, notice };
  const teacher = event === "booked"
    ? lessonBookedTeacher({ tutor,
        ...teacherFacts, noEmailYet: isNoEmailYet(row.student_email), welcome, calendarAttached, again, restored,
        paidAmount: isPaid ? formatEuros(row.amount_cents ?? lessonType.price_cents) : ""
      })
    : event === "rescheduled"
      ? lessonMovedTeacher({ tutor,
          ...teacherFacts, lengthChanged: lessonTypeChanged, fromMinutes: previousLessonType?.duration_minutes,
          minutes: lessonType.duration_minutes, late: teacherLate, change,
          previousWhen: previousStartsAt ? formatInZone(new Date(previousStartsAt), homeZone()) : "",
          lateNote: teacherMoveLateNote
        })
      : lessonCancelledTeacher({ tutor,
          ...teacherFacts, late: teacherLate, message: cancellationMessage, longWhen: formatInZone(start, homeZone()),
          note: teacherCancelNote
        });

  const sends = [
    deliver(env, {
      to: row.student_email,
      subject: student.subject,
      kind: `student_${event}`,
      bookingId: row.id,
      lifecycle: emailLifecycle([row]),
      dedupeKey: `student:${event}:${row.id}:${row.sequence}`,
      replyTo,
      calendar: { body: invite([{ name: row.student_name, email: row.student_email }], true), method },
      content: student.content
    }).then(async result => {
      if (emailIncludedMeeting(result, row) && event !== "cancelled") await markMeetingNotified(env, row);
      return result;
    })
  ];

  // Inês is told what students do and what money does, not what she did
  // herself (13 November 2026, Dan: "do the less emails for Ines"). While
  // Google Calendar keeps her calendar, her copy of her own add, move, change
  // or cancellation tells her nothing new: the event is already there. Without
  // it, the copy's calendar file is how the lesson reaches her calendar, so it
  // still goes, and so does one that carries money (a refund or a payment).
  const herOwnChange = byTeacher && !calendarAttached && !wasRefunded && !isPaid;
  if (teacherNotificationsEnabled(env, settings) && teacherEmail && !herOwnChange) {
    // Her receipt automation reads these emails, so every copy carries the NIF.
    sends.push(
      deliver(env, {
        to: teacherEmail,
        subject: teacher.subject,
        kind: `teacher_${event}`,
        bookingId: row.id,
        lifecycle: emailLifecycle([row]),
        dedupeKey: `teacher:${event}:${row.id}:${row.sequence}`,
        replyTo: row.student_email,
        calendar: calendarAttached ? { body: invite([{ name: settings.teacherName, email: teacherEmail }]), method } : null,
        content: teacher.content
      })
    );
  }

  return Promise.allSettled(sends);
}
/** A link that was not ready for the confirmation gets its own short email. */
export async function notifyMeetingReady(env, input) {
  const row = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(input.id).first();
  const url = meetingUrl(row);
  if (!url || row.ends_at <= new Date().toISOString()) return false;
  const settings = await loadSettings(env);
  let lessonType = null;
  try {
    lessonType = await env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?").bind(row.lesson_type_id).first();
  } catch {
    // The join link can still reach the student without a lesson-length label.
  }
  const { subject, content } = lessonReminder({ tutor: tutorOf(env),
    linkOnly: true, first: row.student_name.split(" ")[0], reference: row.reference, meetingUrl: url,
    lesson: lessonType ? lessonLine(lessonType) : "", when: lessonWhen(new Date(row.starts_at), lessonZone(row)),
    manageUrl: studentManageUrl(env, await createManageToken(row.id, env.BOOKING_TOKEN_SECRET))
  });
  const result = await deliver(env, {
    to: row.student_email, subject, kind: "student_meeting_ready",
    bookingId: row.id, dedupeKey: `student:meeting:${row.id}:${url}`,
    replyTo: settings.replyToEmail || env.TEACHER_EMAIL || settings.teacherEmail,
    content
  });
  return emailIncludedMeeting(result, row, true);
}

/*
 * The day-before reminder (14 October 2026). About 24 hours before a confirmed
 * lesson the student gets one short email on the lesson's own clock, carrying
 * the Meet link when it is ready. It is sent only while the lesson is still
 * further away than the minimum notice, so the free change its footer names is
 * always still open; after a long outage a lesson already inside that window
 * gets none rather than a late one. There is no calendar file, no price and
 * no copy for Inês.
 */
const REMINDER_KIND = "student_lesson_reminder";
const REMINDER_LEAD_HOURS = 24;
// A lesson booked, added or moved less than this long before it starts has just
// been confirmed to the student by that email, so a reminder would only repeat it.
const REMINDER_QUIET_HOURS = 36;
const REMINDER_BATCH = 6;
const REMINDER_RETRY_MINUTES = 5;

function reminderEmail({ tutor, row, lessonType, settings, manageUrl, meetingLink, meetComing, expression = null }) {
  const start = new Date(row.starts_at);
  const zone = lessonZone(row);
  return lessonReminder({ tutor,
    first: row.student_name.split(" ")[0], lessonName: lessonName(lessonType), lesson: lessonLine(lessonType), place: placeLabel(row),
    reference: row.reference, when: lessonWhen(start, zone), shortWhen: formatShort(start, zone), meetingUrl: meetingLink || "", meetComing, manageUrl,
    cutoff: formatShort(new Date(start.getTime() - bookingNoticeHours(row, settings) * 3600000), zone),
    policy: row.payment_status === FREE ? "free" : row.payment_consent_version === PAID_BY_HAND_MARK ? "paidByHand" : row.payment_status === "paid" ? "paid" : "card",
    fee: emailTerms(row, settings).fee,
    expression
  });
}

/**
 * 5-minute sweep. Which lessons qualify is read from existing columns only, so
 * nothing needs a migration, and "already sent" is the email log's own unique
 * key, written before the send (see deliver in email.mjs).
 *
 * Left out, in the query: a lesson cancelled, outside the window, or created
 * (or whose current version was announced) in the 36 hours before it starts.
 * A whole-run email (a move, her change, her change of length) announces the
 * weeks from the lesson it began from on, so only those count as announced:
 * an earlier week it never touched keeps its reminder. Also left out:
 * a student still waiting for their welcome, so held lessons can't fill the
 * batch every sweep; and a student set up without an email, who has nowhere
 * to receive it.
 */
export async function sendLessonReminders(env, now = new Date()) {
  const settings = await loadSettings(env);
  const hour = 3600000;
  const earliest = now.toISOString();
  const latest = new Date(now.getTime() + REMINDER_LEAD_HOURS * hour).toISOString();
  const retryAfter = new Date(now.getTime() - REMINDER_RETRY_MINUTES * 60000).toISOString();

  // Apply bookingNoticeHours before LIMIT so a longer notice for new
  // bookings cannot suppress older lessons with a free change still open.
  const { results } = await env.DB.prepare(
    `SELECT b.* FROM bookings b
     WHERE b.status = 'confirmed' AND b.starts_at > ?1 AND b.starts_at <= ?2
       AND b.starts_at > strftime('%Y-%m-%dT%H:%M:%fZ', ?1, '+' || MIN(?5, COALESCE(b.notice_hours, ?6)) || ' hours')
       AND julianday(b.created_at) <= julianday(b.starts_at) - ?4
       AND NOT EXISTS (
         SELECT 1 FROM email_log t
         WHERE julianday(t.created_at) > julianday(b.starts_at) - ?4
           AND (t.dedupe_key = 'student:rescheduled:' || b.id || ':' || b.sequence
             OR t.dedupe_key = 'student:booked:' || b.id || ':' || b.sequence
             OR (b.series_id IS NOT NULL
               AND ((t.dedupe_key >= 'student:series-moved:' || b.series_id || ':'
                     AND t.dedupe_key < 'student:series-moved:' || b.series_id || ';')
                 OR (t.dedupe_key >= 'student:series-length:' || b.series_id || ':'
                     AND t.dedupe_key < 'student:series-length:' || b.series_id || ';'))
               AND EXISTS (SELECT 1 FROM bookings began WHERE began.id = t.booking_id AND began.starts_at <= b.starts_at))))
       AND NOT EXISTS (
         SELECT 1 FROM email_log e
         WHERE e.dedupe_key = 'student:reminder:' || b.id || ':' || b.sequence
           AND (e.status NOT IN ('failed', 'pending')
             OR e.attempts >= ${EMAIL_MAX_ATTEMPTS}
             OR e.send_claim_until > ?1
             OR (e.next_retry_at IS NOT NULL AND e.next_retry_at > ?1)
             OR (e.next_retry_at IS NULL AND e.status = 'failed' AND e.created_at > ?3)))
       AND ${studentEmailableSql("b")}
     ORDER BY b.starts_at LIMIT ${REMINDER_BATCH}`
  )
    .bind(earliest, latest, retryAfter, REMINDER_QUIET_HOURS / 24, settings.minimumNoticeHours, tutorOf(env).defaults.noticeHours)
    .all();

  const lessonTypes = new Map();
  let meetComing;
  const weeklyExpression =
    (results?.length ?? 0) > 0 && tutorOf(env).features?.expressions && expressionsOpenToStudents(env, settings)
      ? await expressionOfTheWeek(env.DB, now, homeZone()).catch(() => null)
      : null;
  for (const candidate of results ?? []) {
    try {
      // The version selected may have been cancelled or moved since: a newer
      // change owns its own email, as in notify().
      const row = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(candidate.id).first();
      if (!row || row.status !== "confirmed" || row.sequence !== candidate.sequence || row.starts_at !== candidate.starts_at) continue;
      if (!hasEmail({ email: row.student_email })) continue;
      if (!lessonTypes.has(row.lesson_type_id)) {
        lessonTypes.set(row.lesson_type_id, await env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?").bind(row.lesson_type_id).first());
      }
      const lessonType = lessonTypes.get(row.lesson_type_id);
      if (!lessonType) continue;

      const meetingLink = meetingUrl(row);
      // Promise a link only if one can ever come: the ready sweep emails it.
      if (!meetingLink && row.location === "online" && meetComing === undefined) {
        meetComing = (await calendarConnectionStatus(env).catch(() => ({}))).connected === true;
      }
      const { subject, content } = reminderEmail({ tutor: tutorOf(env),
        row, lessonType, settings, meetingLink,
        meetComing: !meetingLink && row.location === "online" && meetComing === true,
        manageUrl: studentManageUrl(env, await createManageToken(row.id, env.BOOKING_TOKEN_SECRET)),
        expression: weeklyExpression
      });
      const result = await deliver(env, {
        to: row.student_email,
        subject,
        kind: REMINDER_KIND,
        bookingId: row.id,
        dedupeKey: `student:reminder:${row.id}:${row.sequence}`,
        replyTo: settings.replyToEmail || env.TEACHER_EMAIL || settings.teacherEmail || undefined,
        content,
        respectBackoff: true,
        backoffNow: now
      });
      // The link was delivered here, so the "Your online lesson link" email must
      // not follow. A held send delivered nothing and is not marked.
      if (meetingLink && emailIncludedMeeting(result, row)) await markMeetingNotified(env, row);
      if (!result.ok) console.warn("lesson-reminder", row.reference, "send_failed");
    } catch (error) {
      console.error("lesson-reminder", candidate.reference, String(error?.message ?? error));
    }
  }
}

/**
 * A whole run of lessons, in one email each way.
 *
 * Twelve bookings must not mean twelve emails. The student gets one initial
 * confirmation for the run, while Inês gets one message carrying one calendar
 * file holding every occurrence, each under its own booking's UID. Automatic
 * top-ups are silent for the student because the new lessons already appear in
 * their booking workspace; Inês still needs the top-up attachment to reserve
 * the added time in her external calendar. Changing a single week later goes
 * out through the ordinary per-lesson path and matches that event by UID.
 */
export async function notifySeries(env, { rows, lessonType, settings, series, manageUrls, skipped, reason = "booked", byTeacher = false, welcome = null, kept = [], teacherChange = null }) {
  lessonType = { ...lessonType, price_cents: rows[0]?.amount_cents ?? lessonType.price_cents };
  if (!rows.length) return [];
  const held = byTeacher && await awaitingWelcomeAt(env, rows[0].student_email);
  // Bound provider work inside the request. The durable minute sweep finishes
  // larger selections and emails links that were not ready for confirmation.
  const notifyingVersions = new Map(rows.map(row => [row.id, `${row.status}:${row.sequence}`]));
  rows = (await Promise.all(rows.map((row, index) => index < 6 ? prepareMeeting(env, row).catch(() => row) : row)))
    .filter(row => notifyingVersions.get(row.id) === `${row.status}:${row.sequence}`);
  if (!rows.length) return [];

  const teacherEmail = env.TEACHER_EMAIL || settings.teacherEmail;
  const replyTo = settings.replyToEmail || teacherEmail || undefined;
  const first = rows[0];
  // The student reads the run on its own clock, Inês on Porto's.
  const studentClock = lessonZone(first);

  // The per-occurrence manage link is added per recipient below, not baked in
  // here: it is the student's own credential, so only their copy carries it.
  // Inês's copy leaves it out — her calendar is shared and synced in ways a
  // per-booking bearer link should never reach.
  const events = rows.map((row) => ({
    uid: calendarUid(row.id),
    sequence: row.sequence,
    summary: lessonSummary(row, lessonType),
    location: locationLabel(row),
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    organiserName: settings.teacherName,
    organiserEmail: tutorOf(env).site.mailSender,
    manageUrl: manageUrls[row.id] ?? "",
    row
  }));

  const invite = (attendee, showManageUrl = false) =>
    buildCalendarSeriesInvite({
      method: "REQUEST",
      events: events.map(({ manageUrl, row, ...event }) => ({
        ...event,
        description: lessonDescription(row, lessonType, showManageUrl ? manageUrl : ""),
        url: showManageUrl ? manageUrl : "",
        attendees: [attendee]
      }))
    });


  const cadence = series.occurrences ? `${rows.length} lessons` : "Every week, until you stop it";
  const multipleWeeklyTimes = (series.weeklyTimes ?? 1) > 1;
  // A nonexistent spring wall time cannot be represented by an instant.
  // Skipped values also travel through older card-setup metadata, so show
  // dates here rather than interpreting that placeholder as a real time.
  const skippedDate = new Intl.DateTimeFormat("en-GB", {
    timeZone: homeZone(), weekday: "short", day: "numeric", month: "short"
  });
  const skippedNote = skipped.length
    ? `${
        skipped.length === 1
          ? "One lesson time was unavailable and was left out:"
          : `${skipped.length} lesson times were unavailable and were left out:`
      } ${skipped.map((entry) => skippedDate.format(new Date(entry.startAt))).join(", ")}.`
    : "";

  const rowTerms = row => row.payment_status === FREE ? "free"
    : row.payment_status === "paid" || row.payment_consent_version === PAID_BY_HAND_MARK ? "paid"
    : ["scheduled", "payment_due", "processing"].includes(row.payment_status) ? "card"
    : welcome?.card ? "untilCard" : byTeacher || row.added_by_teacher ? "asUsual" : "onTheDay";
  const mixedPrices = new Set(rows.map(row => JSON.stringify([row.amount_cents ?? lessonType.price_cents, rowTerms(row)]))).size > 1;

  // Each copy lists the dates on its reader's clock. Different agreed amounts
  // or payment terms belong beside their own lesson, never a false run price.
  const runOn = (zone, forTeacher = false) => ({
    oneOff: Boolean(series.oneOff), fixed: Boolean(series.occurrences), twoTimes: multipleWeeklyTimes, count: rows.length, skippedNote,
    repeats: { label: series.oneOff ? "Booking" : "Repeats", value: forTeacher && !series.occurrences ? "Every week, until stopped" : cadence },
    occurrences: rows.map((row) => ({
      short: formatShort(new Date(row.starts_at), zone), long: formatInZone(new Date(row.starts_at), zone),
      meetingUrl: meetingUrl(row), online: row.location === "online", place: placeLabel(row),
      price: !forTeacher && mixedPrices ? priceValue({ tutor: tutorOf(env), terms: rowTerms(row), amount: formatEuros(row.amount_cents ?? lessonType.price_cents) }) : null
    })),
    lastShort: formatShort(new Date(rows[rows.length - 1].starts_at), homeZone()),
    kept: keptLessons(kept, zone)
  });

  // Price on the student's copy only, per lesson. Current runs charge each
  // lesson separately after it ends; an older run keeps its pay-on-the-day terms.
  const seriesOnCard = rows.some((row) => row.payment_status === "paid" || row.payment_status === "scheduled");
  const seriesFree = rows.every((row) => row.payment_status === FREE);
  const price = mixedPrices ? null : priceValue({ tutor: tutorOf(env),
    run: true, amount: formatEuros(lessonType.price_cents),
    terms: seriesFree ? "free" : seriesOnCard ? "card" : welcome?.card ? "untilCard" : byTeacher || first.added_by_teacher ? "asUsual" : "onTheDay"
  });
  const weekdayOnTheirClock = new Intl.DateTimeFormat("en-GB", { timeZone: studentClock, weekday: "long" });
  const timeOnTheirClock = new Intl.DateTimeFormat("en-GB", { timeZone: studentClock, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const slotWeekday = weekdayOnTheirClock.format(new Date(first.starts_at));
  const slotTime = timeOnTheirClock.format(new Date(first.starts_at));
  // "Every Tuesday, 13:30" is only true where their clock keeps step with
  // Porto's. A student in São Paulo was told one time for a run whose later
  // weeks, after Portugal's clocks change, are an hour on by theirs; a run
  // like that lists each date with its own time instead.
  const oneSlot = rows.every((row) => weekdayOnTheirClock.format(new Date(row.starts_at)) === slotWeekday &&
    timeOnTheirClock.format(new Date(row.starts_at)) === slotTime);
  // Inês changed how long they are, at the same times (9 November 2026, Dan).
  const lengthChanged = reason === "length";
  // Her one change of when, how long and where, from a week on (10 November 2026).
  const changed = reason === "changed";
  const moved = reason === "moved" || lengthChanged || changed;
  const slotOn = (zone) => ({
    weekday: new Intl.DateTimeFormat("en-GB", { timeZone: zone, weekday: "long" }).format(new Date(first.starts_at)),
    time: new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(first.starts_at))
  });
  const change = (zone) => changed && teacherChange ? {
    slot: teacherChange.time ? slotOn(zone) : null, minutes: teacherChange.length ? lessonType.duration_minutes : null,
    place: teacherChange.place ? first.location : null
  } : null;
  const common = {
    tutor: tutorOf(env), lengthChanged, minutes: lessonType.duration_minutes,
    lesson: lessonLine(lessonType), lessonName: lessonName(lessonType), place: placeLabel(first),
    ...emailTerms(first, settings)
  };
  const studentFacts = {
    ...common, first: first.student_name.split(" ")[0], byTeacher, welcome, price,
    when: lessonWhen(new Date(first.starts_at), studentClock), shortWhen: formatShort(new Date(first.starts_at), studentClock),
    policy: seriesFree ? "free" : seriesOnCard ? "card" : "unpaid",
    lessonsUrl: siteUrl(env, "/book/?view=lessons"),
    run: { ...runOn(studentClock), slot: reason === "booked" && oneSlot ? { weekday: slotWeekday, time: slotTime } : null },
    change: change(studentClock)
  };

  const sends = [];

  // An open-ended run is topped up automatically, normally one lesson each
  // week. Those lessons are already visible in the unified booking calendar;
  // emailing the student on every top-up would turn one booking into a weekly
  // stream of confirmations. A move, cancellation or payment remains a real
  // lifecycle event and continues through its own notification path.
  if (reason === "extended") {
    // So its Meet link has no email to follow either: left unsent, the link
    // sweep emailed "Your online lesson link" for the week just added, twelve
    // weeks off, early on the morning of that day's own lesson, every week.
    // The day-before reminder carries each lesson's link, as their page does.
    await Promise.all(rows.map((row) => markMeetingNotified(env, row)));
  } else {
    const { subject, content } = moved ? studentMoved(studentFacts) : studentBooked(studentFacts);
    sends.push(
      deliver(env, {
        to: first.student_email,
        subject,
        kind: moved ? "student_series_moved" : "student_series_booked",
        bookingId: first.id,
        lifecycle: emailLifecycle(rows),
        dedupeKey: lengthChanged
          ? `student:series-length:${series.id}:${first.id}:${first.sequence}`
          // A student's move and her change share the weekly-move keys, so the
          // day-before reminder stays quiet after either. Each names the lesson
          // it starts from: a run's sequences begin again at 0 with every week
          // added, so the run and a sequence alone repeat, and a second move
          // months later was taken for the first and never emailed.
          : moved
          ? `student:series-moved:${series.id}:${first.id}:${first.sequence}`
          : `student:series:${series.id}:${rows[0].id}`,
        replyTo,
        calendar: { body: invite({ name: first.student_name, email: first.student_email }, true), method: "REQUEST" },
        content
      }).then(async result => {
        await Promise.all(rows.filter(row => emailIncludedMeeting(result, row)).map(row => markMeetingNotified(env, row)));
        return result;
      })
    );
  }

  // Her own run, and a run topped up on its own, are in her Google Calendar
  // already (see notify), so only without it does her copy go, for its
  // calendar file. A top-up that had to leave a week out still tells her.
  const herOwnRun = (byTeacher || (reason === "extended" && !skipped.length)) && await calendarOwnsTeacherInvites(env);
  if (teacherNotificationsEnabled(env, settings) && teacherEmail && !herOwnRun) {
    const teacherFacts = {
      ...common, byTeacher, held, noEmailYet: isNoEmailYet(first.student_email), welcome,
      student: { name: first.student_name, email: shownEmail(first.student_email), phone: first.student_phone, nif: await studentNif(env, first.student_id), notes: first.notes },
      when: `${formatInZone(new Date(first.starts_at), homeZone())}, ${zoneName(homeZone())}`, shortWhen: formatShort(new Date(first.starts_at), homeZone()),
      run: runOn(homeZone(), true), extended: reason === "extended", change: change(homeZone())
    };
    const { subject, content } = moved ? lessonMovedTeacher(teacherFacts) : lessonBookedTeacher(teacherFacts);
    sends.push(
      deliver(env, {
        to: teacherEmail,
        subject,
        kind: reason === "extended" ? "teacher_series_extended" : moved ? "teacher_series_moved" : "teacher_series_booked",
        bookingId: first.id,
        lifecycle: emailLifecycle(rows),
        dedupeKey: lengthChanged
          ? `teacher:series-length:${series.id}:${first.id}:${first.sequence}`
          : moved
          ? `teacher:series-moved:${series.id}:${first.id}:${first.sequence}`
          : `teacher:series:${series.id}:${rows[0].id}`,
        replyTo: first.student_email,
        calendar: await calendarOwnsTeacherInvites(env) ? null : { body: invite({ name: settings.teacherName, email: teacherEmail }), method: "REQUEST" },
        content
      })
    );
  }

  return Promise.allSettled(sends);
}

/**
 * Claim a time, or find out someone else already has.
 *
 * Availability is checked before this, but a check and a separate insert are
 * two statements, and between them another request can pass the same check.
 * Under load that is not theoretical: four different students were confirmed
 * into one lesson in testing. So the decision and the write are one statement,
 * and SQLite settles it — a row is written only if nothing overlapping exists,
 * and zero rows affected means somebody won the race.
 *
 * Overlap, not equality: her lessons are 60 and 90 minutes and start on any
 * quarter hour, so a 90-minute lesson at 17:00 and a 60-minute one at 17:30
 * collide while starting at different times. A unique index on the start time
 * would miss it.
 *
 * `bufferMinutes` widens the lesson on both sides for the check only, which is
 * the same as requiring that much free time between it and any other lesson.
 * Students' lessons pass the setting; Inês's own bookings pass nothing.
 */
async function sameStudentSession(request, env, student) {
  const current = await currentStudent(request, env);
  return current?.id === student.id && (current.session_version ?? 0) === (student.session_version ?? 0);
}

function prepareSlotClaim(env, { columns, values, startAt, endAt, studentId = null, bufferMinutes = 0, seriesSnapshot = null, standingCardStudent = null, sessionIdentity = null, priceSnapshot = null, authorization = null, availabilityRevision = null, minimumNoticeHours = null, budget = null, reservationId = null }) {
  const placeholders = columns.map(() => "?").join(", ");
  const seriesId = values[columns.indexOf("series_id")] ?? null;
  // A pending setup reserves its slot for everyone, including its owner.
  // Ignoring one's own hold allowed two setup webhooks to confirm overlapping
  // lessons. Expired holds do not block a fresh atomic claim.
  return env.DB.prepare(
    `INSERT INTO bookings (${columns.join(", ")})
     SELECT ${placeholders}
     WHERE NOT EXISTS (
       SELECT 1 FROM bookings
       WHERE (status = 'confirmed' OR (status = 'pending_payment' AND hold_expires_at > ?))
         AND starts_at < ?
         AND ends_at > ?
     ) AND (? != 'trial' OR ? IS NULL OR NOT EXISTS (
       SELECT 1 FROM bookings prior WHERE prior.student_id = ? AND prior.status != 'cancelled'
     )) AND (? IS NULL OR EXISTS (SELECT 1 FROM booking_series WHERE id = ? AND status = 'active'))
     ${seriesSnapshot ? `AND EXISTS (SELECT 1 FROM booking_series WHERE id = ? AND ${SERIES_FILL_GUARD})` : ""}
     ${standingCardStudent ? `AND ${standingCardSnapshotSql()}` : ""}
     ${sessionIdentity ? `AND ${studentSessionSql()}` : ""}
     ${priceSnapshot ? `AND ${lessonPriceSnapshotSql()}` : ""}
     ${authorization ? `AND (${authorization.sql})` : ""}
     ${availabilityRevision !== null ? `AND ${availabilityRevisionSql()}` : ""}
     ${minimumNoticeHours !== null ? "AND ? >= ?" : ""}
     ${budget ? `AND ${budget.sql}` : ""}
     ${reservationId ? "AND EXISTS (SELECT 1 FROM request_limits WHERE key = ? AND attempts > 0)" : ""}`
  )
    .bind(
      ...values,
      new Date().toISOString(),
      new Date(Date.parse(endAt) + bufferMinutes * 60000).toISOString(),
      new Date(Date.parse(startAt) - bufferMinutes * 60000).toISOString(),
      values[columns.indexOf("lesson_type_id")],
      studentId,
      studentId,
      seriesId,
      seriesId,
      ...(seriesSnapshot ? [seriesSnapshot.id, ...seriesFillValues(seriesSnapshot)] : []),
      ...(standingCardStudent ? standingCardSnapshotValues(standingCardStudent) : []),
      ...(sessionIdentity ?? []),
      ...(priceSnapshot ?? []),
      ...(authorization?.values ?? []),
      ...(availabilityRevision !== null ? [availabilityRevision] : []),
      ...(minimumNoticeHours !== null ? [startAt, new Date(Date.now() + minimumNoticeHours * 3600000).toISOString()] : []),
      ...(budget?.values ?? []),
      ...(reservationId ? [`booking-reserved:${reservationId}`] : [])
    );
}

async function claimSlot(env, options) {
  const claim = prepareSlotClaim(env, options);
  const id = options.values[options.columns.indexOf("id")];
  const result = options.decisionAt
    ? (await env.DB.batch([claim, prepareBookingMarkers(env, { rows: [id], now: options.decisionAt, reserve: options.reserve ?? 0 })]))[0]
    : await claim.run();

  return (result?.meta?.changes ?? 0) > 0;
}

/**
 * A whole run cancelled, in one email each way.
 *
 * Stopping an open-ended series used to call notify() per lesson, so twelve
 * occurrences meant twenty-four requests to the mail provider in the same
 * instant — most of which its rate limit drops on the floor, silently. One
 * message carries one calendar file cancelling every occurrence, each under its
 * own booking's UID with its own incremented SEQUENCE, which is what a calendar
 * needs to remove them.
 */
/**
 * A run's lessons too close for its change to reach, on one reader's clock.
 * They are still on, so the run's email names them rather than claiming the
 * whole run changed.
 */
function keptLessons(kept, zone) {
  return kept.length ? { count: kept.length, dates: kept.map((row) => formatInZone(new Date(row.starts_at), zone)).join("\n") } : null;
}

async function notifySeriesCancelled(env, { rows, kept = [], lessonType, settings, byTeacher = false, message = null }) {
  if (!rows.length) return [];
  const held = byTeacher && await awaitingWelcomeAt(env, rows[0].student_email);
  // Her words go to a student who is emailed; one who is held is not.
  const cancellationMessage = byTeacher && !held ? message?.trim() ?? "" : "";

  const teacherEmail = env.TEACHER_EMAIL || settings.teacherEmail;
  const replyTo = settings.replyToEmail || teacherEmail || undefined;
  const first = rows[0];

  const events = rows.map((row) => ({
    uid: calendarUid(row.id),
    sequence: row.sequence,
    summary: lessonSummary(row, lessonType),
    description: lessonDescription(row, lessonType, ""),
    location: locationLabel(row),
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    organiserName: settings.teacherName,
    organiserEmail: tutorOf(env).site.mailSender
  }));

  const invite = (attendee) =>
    buildCalendarSeriesInvite({ method: "CANCEL", events: events.map((event) => ({ ...event, attendees: [attendee] })) });

  const datesOn = (zone) => rows.map((row) => formatInZone(new Date(row.starts_at), zone)).join("\n");
  const studentClock = lessonZone(first);
  const count = `${rows.length} ${rows.length === 1 ? "lesson" : "lessons"}`;

  const hasPaidByHand = rows.some((row) => row.payment_consent_version === PAID_BY_HAND_MARK);
  const paidByHandStudentNote = hasPaidByHand
    ? rows.length === 1
      ? `This lesson was already paid directly, so ${tutorOf(env).shortName} handles any refund or adjustment directly.`
      : `Some of these lessons were already paid directly, so ${tutorOf(env).shortName} handles any refund or adjustment directly.`
    : "";
  const paidByHandTeacherNote = hasPaidByHand
    ? rows.length === 1
      ? "This lesson was marked as paid by hand, so handle any refund or adjustment directly."
      : "At least one cancelled lesson was marked as paid by hand, so handle any refund or adjustment directly."
    : "";

  const studentCopy = studentCancelled({ tutor: tutorOf(env),
    first: first.student_name.split(" ")[0], byTeacher, message: cancellationMessage, note: paidByHandStudentNote,
    run: { count, zone: zoneName(studentClock, new Date(first.starts_at)), dates: datesOn(studentClock), kept: keptLessons(kept, studentClock) }
  });
  const sends = [
    deliver(env, {
      to: first.student_email,
      subject: studentCopy.subject,
      kind: "student_series_cancelled",
      bookingId: first.id,
      lifecycle: emailLifecycle(rows),
      dedupeKey: `student:series-cancel:${first.id}:${first.sequence}:${rows.length}`,
      replyTo,
      calendar: { body: invite({ name: first.student_name, email: first.student_email }), method: "CANCEL" },
      content: studentCopy.content
    })
  ];

  // Her own cancellation of a run is in her Google Calendar already (see notify).
  const herOwnCancel = byTeacher && !rows.some(row => row.payment_status === "refunded") && await calendarOwnsTeacherInvites(env);
  if (teacherNotificationsEnabled(env, settings) && teacherEmail && !herOwnCancel) {
    const teacherCopy = lessonCancelledTeacher({ tutor: tutorOf(env),
      byTeacher, held, message: cancellationMessage, note: paidByHandTeacherNote,
      student: { name: first.student_name, email: shownEmail(first.student_email), nif: await studentNif(env, first.student_id) },
      run: { count, zone: zoneName(homeZone()), dates: datesOn(homeZone()), kept: keptLessons(kept, homeZone()) }
    });
    sends.push(
      deliver(env, {
        to: teacherEmail,
        subject: teacherCopy.subject,
        kind: "teacher_series_cancelled",
        bookingId: first.id,
        lifecycle: emailLifecycle(rows),
        dedupeKey: `teacher:series-cancel:${first.id}:${first.sequence}:${rows.length}`,
        replyTo: first.student_email,
        calendar: await calendarOwnsTeacherInvites(env) ? null : { body: invite({ name: settings.teacherName, email: teacherEmail }), method: "CANCEL" },
        content: teacherCopy.content
      })
    );
  }

  return Promise.allSettled(sends);
}

/** The signed-in student, or null. */
async function currentStudent(request, env) {
  const bearer = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!bearer) return null;

  const studentId = await readSession(bearer, env.BOOKING_TOKEN_SECRET);
  if (!studentId) return null;

  // Both reads at once: every signed-in request waits on this.
  const [student, revoked] = await Promise.all([
    env.DB.prepare("SELECT * FROM students WHERE id = ?").bind(studentId).first(),
    sessionHash(bearer).then((hash) => env.DB.prepare("SELECT token_hash FROM revoked_sessions WHERE token_hash = ?").bind(hash).first())
  ]);
  if (!student || student.erased_at || sessionVersion(bearer) !== (student.session_version ?? 0)) return null;
  return revoked ? null : student;
}

function publicStudent(row) {
  return {
    id: row.id,
    email: realEmail(row.email),
    name: row.name,
    phone: row.phone,
    nif: row.nif ?? "",
    timezone: row.timezone,
    role: row.role ?? "student",
    // A teacher Inês has also added as a student (migration 0032): their
    // account opens Your lessons as well as her schedule.
    alsoStudent: row.role === "teacher" && Number(row.also_student) === 1,
    // Only once migration 0022 has added the column, so the site offers the
    // choice of splat only where it can be saved.
    ...("mark" in row ? { mark: row.mark ?? "" } : {}),
    // Where they usually live, for their receipts (migration 0039); empty
    // until they say, which receipts treat as Portugal.
    residence: row.residence_country ?? "",
    // A card at Stripe, and whether it pays for every lesson (saved from the
    // account) or only the bookings it was saved at (migration 0023).
    hasCard: Boolean(row.stripe_customer_id && row.stripe_payment_method),
    cardForAllLessons: Boolean(row.card_consent_at && row.stripe_payment_method)
  };
}

// --- Bringing her students in (12 October 2026, Dan) ----------------------

/**
 * Every way back into an account that was not proven: its pending reset,
 * address change and sign-in links. One list, so the places that retire an
 * unproven account's access never drift apart.
 */
function forgetPendingAccess(env, studentId, snapshot = null) {
  if (!snapshot) return ["password_resets", "email_changes", "sign_in_links"].map(table =>
    env.DB.prepare(`DELETE FROM ${table} WHERE student_id = ?`).bind(studentId));
  // Must immediately follow the account UPDATE in the same D1 batch. A
  // unique, transaction-local marker carries its changes() result across
  // all three deletes; the expected version alone cannot prove we won.
  const marker = `auth-cleanup:${crypto.randomUUID()}`;
  return [
    env.DB.prepare(`INSERT INTO request_limits (key, window, attempts) SELECT ?, ?, 1 WHERE changes() > 0
      AND EXISTS (SELECT 1 FROM students WHERE id = ? AND email = ? AND session_version = ?)`)
      .bind(marker, Math.floor(Date.now() / 900000), studentId, snapshot.email, snapshot.sessionVersion),
    ...["password_resets", "email_changes", "sign_in_links"].map(table =>
      env.DB.prepare(`DELETE FROM ${table} WHERE student_id = ? AND EXISTS (SELECT 1 FROM request_limits WHERE key = ?)`)
        .bind(studentId, marker)),
    env.DB.prepare("DELETE FROM request_limits WHERE key = ?").bind(marker)
  ];
}

/** How long the link in a lesson Inês adds, or one she sends, keeps working. */
const WELCOME_LINK_MINUTES = 14 * 24 * 60;
/** How long a link someone asks for on the sign-in page keeps working. */
const SIGN_IN_LINK_MINUTES = 30;

function cardsTaken(env, settings) {
  return settings.paymentMode === "postpay" && stripeReady(env);
}

/** A lesson Inês adds is charged after it ends only on the student's standing agreement. */
function cardPaysFor(env, settings, student) {
  return cardsTaken(env, settings) && Boolean(
    student.email_verified_at && student.card_consent_at && student.stripe_customer_id && student.stripe_payment_method
  );
}

/**
 * How a lesson Inês adds for this student now is paid, the one decision
 * behind adding a lesson and a student booking one of hers again. On the card
 * only with their standing agreement; at €0 free, card or none; ticked
 * "Already paid" never charged or owed; one already had is a record.
 */
function teacherLessonPayment(env, settings, student, priceCents, { past = false, paid = false } = {}) {
  const cardPays = cardPaysFor(env, settings, student);
  const free = !past && priceCents === 0;
  const paidByHand = paid && priceCents > 0;
  const onCard = cardPays && !past && !free && !paidByHand;
  return { cardPays, free, paidByHand, onCard, status: past ? RECORDED : free ? FREE : onCard ? "scheduled" : "not_required" };
}

/** Check standing consent in the same statement that starts a new obligation. */
function standingCardSql(alias) {
  return `${alias}.email_verified_at IS NOT NULL AND ${alias}.card_consent_at IS NOT NULL
    AND COALESCE(${alias}.stripe_customer_id, '') != '' AND COALESCE(${alias}.stripe_payment_method, '') != ''
    AND ${studentLikeSql(alias)}`;
}

function standingCardSnapshotSql() {
  return `EXISTS (SELECT 1 FROM students card_owner WHERE card_owner.id = ? AND ${standingCardSql("card_owner")}
    AND card_owner.card_consent_at = ? AND card_owner.card_setup_version = ? AND card_owner.session_version = ?)`;
}

function standingCardSnapshotValues(student) {
  return [student.id, student.card_consent_at, student.card_setup_version ?? 0, student.session_version ?? 0];
}

async function issueSignInLink(env, student, minutes, authorization = null) {
  const { token, nonce, expiresAt } = await createSignInToken(student.id, env.BOOKING_TOKEN_SECRET, minutes);
  const issued = await env.DB.prepare(
    `INSERT INTO sign_in_links (nonce, student_id, email, expires_at, created_at)
     SELECT ?, ?, ?, ?, ? WHERE (${authorization?.sql ?? "1"})`
  )
    .bind(nonce, student.id, student.email, expiresAt, new Date().toISOString(), ...(authorization?.values ?? []))
    .run();
  if (!(issued?.meta?.changes > 0)) {
    await authorization?.assert();
    throw new WelcomeChangedError("Their details have changed. Please reload before sending their welcome.");
  }
  // With no address yet, the welcome asks for one beside its button (2
  // November 2026, Dan): it is their only way back in on another device. Not
  // a credential, only which welcome to show.
  const ask = hasEmail(student) ? "" : "&addEmail=1";
  return { url: siteUrl(env, `/book/?signin=${encodeURIComponent(token)}${ask}`), nonce };
}

/**
 * The way in for a student Inês brought: one link that signs them in, when
 * they have never been in or still have a card to add. Null when they need
 * neither, so their email carries the usual manage link instead. A teacher's
 * account is never sent one.
 */
async function issueWelcome(env, settings, student, { always = false, authorization = null } = {}) {
  // Nothing to send a way in to until she has given their address.
  if (student.role === "teacher" || isNoEmailYet(student.email)) return null;
  const card = cardsTaken(env, settings) && !student.card_consent_at && !await paysNothing(env, student.id);
  const neverIn = !student.password_hash && !student.google_sub && !student.last_login_at;
  if (!always && !card && !neverIn) return null;
  return { ...await issueSignInLink(env, student, WELCOME_LINK_MINUTES, authorization), card, neverIn };
}



/**
 * A lesson Inês records after it happened (15 October 2026, Dan):
 * `payment_status = 'recorded'` marks that it was added afterwards, so nobody
 * was told of it, it never moves to a time to come, and nothing reminds,
 * reprices or gives it a Meet. For money it is any past lesson she added
 * (11 November 2026, Dan: "Ines needs to send a link for all three"): open
 * until a card pays it or she ticks "Already paid", priced by
 * `lessonCentsSql`. Named in a link the student agrees to, it goes on their
 * card and from then is an ordinary lesson on it.
 */
const RECORDED = "recorded";

/**
 * What a lesson she added costs, as SQL on the bookings row `alias`: its own
 * amount, or, for a record kept before records carried one, the student's
 * price for its length now. Every statement that reads what a past lesson
 * still owes reads it from here.
 */
function lessonCentsSql(alias) {
  return `COALESCE(${alias}.amount_cents,
    CASE WHEN ${alias}.payment_status = '${RECORDED}' THEN (SELECT ${studentTypePriceSql("priced_type", `${alias}.student_id`)}
      FROM lesson_types priced_type WHERE priced_type.id = ${alias}.lesson_type_id) END,
    (SELECT price_cents FROM lesson_types WHERE id = ${alias}.lesson_type_id))`;
}

/**
 * A lesson at a price Inês set to €0 (16 October 2026, Dan: "can Inês set a
 * student's price to €0 so that student never needs to add a card?"):
 * `payment_status = 'free'`, `amount_cents = 0`. It is a real lesson, emailed,
 * reminded and given its Meet like any other, but nothing that charges,
 * chases, issues receipts, takes a late fee or moves lessons onto a card reads
 * it. A lesson becomes free when it is born at €0 or when its price is set to
 * €0 before anything is settled on it; once free, it stays free.
 */
const FREE = "free";


/**
 * The SET clauses that make a lesson free when its new amount is 0, as a
 * change of length onto a free length does; a priced lesson keeps its status,
 * and a record stays a record (at €0 it is never open). `amount` is SQL,
 * bound or read three times.
 */
const FREE_ON_ZERO = (amount) => `payment_status = CASE WHEN ${amount} = 0 AND payment_status != '${RECORDED}' THEN '${FREE}' ELSE payment_status END,
       payment_consent_at = CASE WHEN ${amount} = 0 AND payment_status != '${RECORDED}' THEN NULL ELSE payment_consent_at END,
       payment_consent_version = CASE WHEN ${amount} = 0 AND payment_status != '${RECORDED}' THEN NULL ELSE payment_consent_version END`;

/**
 * A free lesson changes length only onto another free one: it was booked with
 * no card and no agreement to pay, so a priced length is a new booking.
 */
function freeLengthProblem(row, amountCents) {
  return row.payment_status === FREE && amountCents !== 0
    ? "This lesson is free. To have the other length, cancel it and book that length instead."
    : "";
}

/** Why a lesson can't be ticked or unticked "Already paid", or "". */
function paidTickProblem(row) {
  if (row.status !== "confirmed") return "Only a lesson still on the calendar can be marked paid.";
  if (row.payment_consent_version === PAID_BY_HAND_MARK) return "";
  if (row.payment_status === FREE) return "A free lesson has nothing to pay.";
  if (row.payment_status === RECORDED) return "";
  if (["scheduled", "not_required"].includes(row.payment_status) && !row.charge_started_at) return "";
  if (row.payment_status === "paid") return "This lesson is already paid by card.";
  if (row.payment_status === "payment_due") return "This lesson’s card payment is due, with a payment link sent. It can’t be marked paid by hand.";
  if (row.payment_status === "waived") return "This lesson’s payment was waived, so it can’t be marked paid by hand.";
  return "This lesson’s payment is being processed, so it can’t be marked paid by hand.";
}

/**
 * How a lesson to come is paid once "Already paid" is unticked: as it would
 * be booked now. Her lesson goes on the card if the student's standing
 * agreement covers it, otherwise it is paid to her by hand; a lesson the
 * student booked goes back on their card only if it was on one when ticked.
 * A price set on this lesson stays. Otherwise use the student's current
 * price (no higher than they agreed at checkout), with €0 making it free.
 */
async function untickedTerms(env, row) {
  const [student, lessonType, settings] = await Promise.all([
    env.DB.prepare("SELECT * FROM students WHERE id = ?").bind(row.student_id).first(),
    env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?").bind(row.lesson_type_id).first(),
    loadSettings(env)
  ]);
  const current = row.price_override ? row.amount_cents : (await studentLessonType(env, row.student_id, lessonType)).price_cents;
  const priceSnapshot = row.price_override ? null : lessonPriceSnapshot(row.student_id, { ...lessonType, price_cents: current });
  const teacher = Boolean(row.added_by_teacher);
  const amount = teacher ? current : Math.min(current, row.amount_cents ?? current);
  if (amount === 0) return { status: FREE, amount: 0, consentAt: null, version: null, priceSnapshot };
  if (teacher && student && cardPaysFor(env, settings, student)) {
    return { status: "scheduled", amount, consentAt: student.card_consent_at, version: STUDENT_CARD_CONSENT_VERSION, standingCardStudent: student, priceSnapshot };
  }
  if (!teacher && row.payment_consent_at && student?.stripe_customer_id && student?.stripe_payment_method && cardsTaken(env, settings)) {
    // The tick wrote its mark over the wording they agreed to, so it takes
    // that again: its run's, or the one in force when they agreed. A lesson
    // booked on earlier terms (free to change until the lesson's day) came
    // back on today's, so a tick and untick made a cancellation the student
    // had been promised free cost the fee.
    const run = row.series_id
      ? await env.DB.prepare("SELECT payment_consent_version FROM booking_series WHERE id = ?").bind(row.series_id).first() : null;
    return { status: "scheduled", amount, consentAt: row.payment_consent_at,
      version: run?.payment_consent_version || studentConsentVersionAt(row.payment_consent_at), priceSnapshot };
  }
  return { status: "not_required", amount, consentAt: null, version: null, priceSnapshot };
}

/** Free standard lengths can still have an earlier, individually priced lesson. */
async function paysNothing(env, studentId) {
  const rates = await studentRates(env, studentId).catch(() => ({}));
  if (rates[60] !== 0 || rates[90] !== 0) return false;
  const outstanding = await env.DB.prepare(
    `SELECT 1 FROM bookings WHERE student_id = ? AND price_override = 1 AND status = 'confirmed'
       AND amount_cents > 0 AND payment_status = 'not_required' AND ends_at > ?
       AND COALESCE(payment_consent_version, '') != ? LIMIT 1`
  ).bind(studentId, new Date().toISOString(), PAID_BY_HAND_MARK).first();
  return !outstanding;
}


/** How many lines of lessons a welcome carries before the rest are left to the website. */
const WELCOME_LESSON_LINES = 12;

/**
 * The lessons a welcome tells, as lines (14 October 2026, Dan: "all their
 * lessons and prices already done properly"): a weekly run is one line, its
 * day and time, when it starts and, if it ends, until when, and the weeks it
 * has no lesson; a lesson on its own has its own line. Each carries its
 * place, its length and the price it will be charged or owed, read from the
 * lesson itself, so a price Inês set after adding it, or a lesson that
 * changed length, is right.
 *
 * Each is a bullet of two short lines, when and then the facts (11 November
 * 2026, Dan: "retain all the info easily and clearly and concisely"). Times
 * are on the student's own clock, named once in the title over the list
 * when every line shares it ("porto time can just be said once") and on
 * each line when they differ. A date leaves its year out: every lesson here
 * is still to come.
 */
export function welcomeLessonLines(student, lessons, limit = WELCOME_LESSON_LINES) {
  const onTheirClock = (lesson) => lessonZone({ ...lesson, student_timezone: student.timezone });
  const when = (lesson) => splitWhen(lessonWhen(new Date(lesson.starts_at), onTheirClock(lesson)));
  const price = (lesson) => lesson.payment_status === FREE ? FREE_LABEL : formatEuros(lesson.amount_cents ?? 0);
  const length = (lesson) => `${lesson.duration_minutes} minutes`;
  // The weekday is already said by "Every Tuesday".
  const dayOnly = (lesson) => when(lesson).date.replace(/^\S+ /, "");

  // A lesson belongs to its run while it still sits at the run's own slot,
  // length and place, and keeps the time it has on the student's clock; one
  // that was moved or changed reads as the lesson it now is.
  const runs = new Map();
  const items = [];
  // The days each run has a lesson on, however that lesson now reads.
  const dated = new Set(lessons.filter((lesson) => lesson.series_id)
    .map((lesson) => `${lesson.series_id}|${slotOf(new Date(lesson.starts_at)).dateKey}`));
  for (const lesson of lessons) {
    const slot = lesson.series_id ? slotOf(new Date(lesson.starts_at)) : null;
    const asRun = slot && !lesson.price_override && slot.weekday === lesson.series_weekday && slot.minuteOfDay === lesson.series_minute &&
      (lesson.series_lesson_type == null || lesson.lesson_type_id === lesson.series_lesson_type) &&
      (lesson.series_location == null || lesson.location === lesson.series_location);
    if (asRun) {
      const clock = when(lesson);
      const key = `${lesson.series_id}|${clock.date.split(" ")[0]}|${clock.time.split(" ")[0]}`;
      if (!runs.has(key)) runs.set(key, []);
      runs.get(key).push(lesson);
    } else {
      items.push({ at: lesson.starts_at, lessons: [lesson] });
    }
  }
  // Only the latest stretch of a run with no end goes on being scheduled.
  const latest = new Map();
  for (const group of runs.values()) {
    const current = latest.get(group[0].series_id);
    if (!current || group[group.length - 1].starts_at > current[current.length - 1].starts_at) latest.set(group[0].series_id, group);
  }
  for (const group of runs.values()) {
    const [first] = group;
    const goesOn = first.series_occurrences == null && first.series_status === "active" && latest.get(first.series_id) === group;
    if (group.length > 1 || goesOn) items.push({ at: first.starts_at, lessons: group, run: true, goesOn });
    else items.push({ at: first.starts_at, lessons: group });
  }
  items.sort((a, b) => a.at.localeCompare(b.at));

  const days = (keys) => keys.length > 1 ? `${keys.slice(0, -1).join(", ")} or ${keys[keys.length - 1]}` : keys[0];
  const shown = items.slice(0, limit);
  // "15:00 · Porto time": the hour, and the clock it is on.
  const clockOf = (lesson) => when(lesson).time.split(" · ")[1] ?? "";
  const clocks = new Set(shown.map((item) => clockOf(item.lessons[0])));
  const oneClock = clocks.size === 1 ? [...clocks][0] : "";
  const hour = (lesson) => oneClock ? when(lesson).time.split(" · ")[0] : when(lesson).time;
  const noYear = (text) => text.replace(/ \d{4}$/, "");
  const lines = shown.map((item) => {
    const [first] = item.lessons;
    const { date } = when(first);
    if (!item.run) {
      return {
        lesson: true,
        label: `${noYear(date)}, ${hour(first)}`,
        value: [
          ...(first.lesson_type_id === "trial" ? ["Trial lesson"] : []), placeLabel(first), length(first),
          first.payment_status === "paid" || first.payment_consent_version === PAID_BY_HAND_MARK ? `${price(first)} paid` : price(first)
        ].join(" · ")
      };
    }
    // The price still open is the one the run is on; a lesson already paid, or
    // one she marked paid by hand, keeps the amount it was settled at.
    const priced = item.lessons.find((lesson) =>
      (lesson.payment_status === "not_required" || lesson.payment_status === "scheduled" || lesson.payment_status === FREE) &&
      lesson.payment_consent_version !== PAID_BY_HAND_MARK
    ) ?? first;
    const last = item.lessons[item.lessons.length - 1];
    // A week with no lesson (her day off, a lesson she cancelled) is named,
    // never left to read as one: this may be the only email they get.
    const lastKey = slotOf(new Date(last.starts_at)).dateKey;
    const missing = [];
    for (let key = addDaysToKey(slotOf(new Date(first.starts_at)).dateKey, 7); key && key < lastKey; key = addDaysToKey(key, 7)) {
      if (dated.has(`${first.series_id}|${key}`)) continue;
      const { year, month, day } = parseDateKey(key);
      const instant = zonedToUtc(year, month, day, first.series_minute);
      missing.push(noYear(dayOnly({ ...first, starts_at: instant.toISOString() })));
    }
    return {
      lesson: true,
      label: `Every ${date.split(" ")[0]}, ${hour(first)}`,
      value: [
        `${placeLabel(first)} · ${length(priced)} · ${price(priced)}${priced.payment_status === FREE ? "" : " a lesson"}`,
        // "Every" already says it goes on; an end is named.
        item.goesOn ? `From ${noYear(dayOnly(first))}` : `From ${noYear(dayOnly(first))} to ${noYear(dayOnly(last))}`,
        ...(missing.length ? [`No lesson on ${days(missing)}`] : [])
      ].join("\n")
    };
  });
  const left = items.slice(limit).reduce((total, item) => total + item.lessons.length, 0);
  if (left) lines.push({ fact: `${left} more ${left === 1 ? "lesson is" : "lessons are"} on the website` });
  return lines.length ? [{ title: oneClock ? `Lessons · ${oneClock}` : "Lessons" }, ...lines] : lines;
}

/** Her upcoming lessons for a student, with what a welcome tells of each. */
async function welcomeLessons(env, studentId) {
  const { results } = await env.DB.prepare(
    `SELECT b.starts_at, b.location, b.student_timezone, b.lesson_type_id, b.payment_status, b.payment_consent_version, b.series_id,
       COALESCE(b.amount_cents, l.price_cents) AS amount_cents, b.price_override, l.duration_minutes,
       s.weekday AS series_weekday, s.minute_of_day AS series_minute, s.occurrences AS series_occurrences, s.status AS series_status,
       s.lesson_type_id AS series_lesson_type, s.location AS series_location
     FROM bookings b JOIN lesson_types l ON l.id = b.lesson_type_id LEFT JOIN booking_series s ON s.id = b.series_id
     WHERE b.student_id = ? AND b.status = 'confirmed' AND b.ends_at > ? ORDER BY b.starts_at`
  ).bind(studentId, new Date().toISOString()).all();
  return results ?? [];
}

/**
 * Her welcome, sent from her list of students: their lessons so far and
 * prices, each on its own clock, and the one-click way in. For someone she set
 * up it is the first email the site sends them (13 October 2026, Dan). With
 * no lesson to come it invites them to book their next one instead, with no
 * lesson list (16 October 2026, Inês). A student free at every length is told
 * there is no card and nothing to pay.
 */
async function sendWelcome(env, { student, settings, welcome, lessons = [], dedupeKey = null, authorization = null }) {
  // Never to a placeholder: there is no one to send it to until she gives their address.
  if (isNoEmailYet(student.email)) return { ok: false, error: "no-email-yet" };
  const teacherEmail = env.TEACHER_EMAIL || settings.teacherEmail;
  const first = student.name.split(" ")[0];
  const book = lessons.length === 0;
  const rows = welcomeLessonLines(student, lessons);
  // Already on the price Inês agreed with them, with no code to type
  // (13 October 2026, Dan).
  const prices = await studentRates(env, student.id).catch(() => ({}));
  // After their lessons, each length a short bullet under one title.
  const priced = [60, 90].filter((minutes) => prices[minutes] !== undefined);
  if (priced.length) {
    rows.push({ title: "Your price" }, ...priced.map((minutes) => ({
      fact: `${minutes} minutes: ${prices[minutes] === 0 ? FREE_LABEL : formatEuros(prices[minutes])}`
    })));
  }
  const free = prices[60] === 0 && prices[90] === 0 && !lessons.some(lesson => lesson.amount_cents > 0);
  const { subject, content } = welcomeTemplate({ tutor: tutorOf(env), first, welcome, book, free, rows });
  return deliver(env, {
    to: student.email,
    subject,
    kind: "student_welcome",
    dedupeKey: dedupeKey ?? `welcome:${welcome.nonce}`,
    replyTo: settings.replyToEmail || teacherEmail || undefined,
    content, authorization
  });
}

/**
 * A student Inês marked dormant (22 October 2026, Dan: "an option for Ines to
 * add students to dormant") who has had no lesson since: one of theirs ending
 * after the mark, whoever booked or recorded it, makes them active again
 * without anyone unmarking them. A lesson booked after the mark and then
 * cancelled keeps them active too (Dan: "they can be active after that"); one
 * cancelled from before the mark does not wake them. It is hers alone;
 * nothing a student sees, books or is charged reads it.
 */
function dormantSql(alias) {
  // So does signing in after the mark (13 November 2026, Dan: "mark Raquel as
  // signed in": she had signed in and still read as dormant).
  return `(${alias}.dormant_at IS NOT NULL
    AND (${alias}.last_login_at IS NULL OR ${alias}.last_login_at <= ${alias}.dormant_at)
    AND NOT EXISTS (SELECT 1 FROM bookings dormant_lesson
    WHERE dormant_lesson.student_id = ${alias}.id
      AND ((dormant_lesson.status = 'confirmed' AND dormant_lesson.ends_at > ${alias}.dormant_at)
        OR (dormant_lesson.status = 'cancelled' AND dormant_lesson.created_at > ${alias}.dormant_at))))`;
}

/**
 * Her come-back email (22 October 2026, Dan: "you haven't had a lesson in a
 * while but here is the new website if you're interested in booking a new
 * one"). Each student's is written for them, starting from this default
 * beneath "Olá" and their first name. The default is hers to change and is
 * kept in settings; these are its words until she does.
 */
export function dormantEmail(tutor = currentTutor()) {
  return {
    subject: `It’s been a while! Book your next lesson with ${tutor.shortName}`,
    message: "It’s been a while since your last lesson, and I’d love to see you again.\n\n" +
      "I have a website where you can see when I’m free and book a lesson whenever it suits you.\n\n" +
      `${tutor.language.phrases.goodbye},\n${tutor.shortName}`
  };
}
const DORMANT_SUBJECT_LIMIT = 150;
const DORMANT_MESSAGE_LIMIT = 3000;
/** Each student is sent it at most once a day, so a second press or device never repeats it. */
const DORMANT_EMAIL_GAP_MS = 24 * 3600000;

async function dormantEmailWords(env) {
  const { results } = await env.DB.prepare("SELECT key, value FROM settings WHERE key IN ('dormant_email_subject', 'dormant_email_message')").all();
  const saved = Object.fromEntries((results ?? []).map((row) => [row.key, row.value]));
  return { subject: saved.dormant_email_subject || dormantEmail(tutorOf(env)).subject, message: saved.dormant_email_message || dormantEmail(tutorOf(env)).message };
}

/** Her subject and message as given, tidied, or what is wrong with them. */
function dormantEmailInput(body) {
  const subject = String(body.subject ?? "").replace(/\s+/g, " ").trim();
  const message = String(body.message ?? "").replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
  if (!subject) return { problem: "Please give the email a subject." };
  if (!message) return { problem: "Please write the email’s message." };
  if (subject.length > DORMANT_SUBJECT_LIMIT) return { problem: `Please keep the subject to ${DORMANT_SUBJECT_LIMIT} characters.` };
  if (message.length > DORMANT_MESSAGE_LIMIT) return { problem: `Please keep the message to ${DORMANT_MESSAGE_LIMIT.toLocaleString("en-GB")} characters.` };
  return { subject, message };
}

/**
 * Her authority and the dormant student this email was meant for, at the
 * address and account version it was read at, rechecked at every write.
 */
function dormantAuthorization(env, student, teacher) {
  const sql = `(${teacher.sql}) AND EXISTS (SELECT 1 FROM students dormant_owner
    WHERE dormant_owner.id = ? AND dormant_owner.email = ? AND dormant_owner.session_version = ? AND dormant_owner.role = ?
      AND dormant_owner.dormant_unsubscribed_at IS NULL
      AND ${studentLikeSql("dormant_owner")} AND ${dormantSql("dormant_owner")})`;
  const values = [...teacher.values, student.id, student.email, student.session_version ?? 0, student.role];
  return { sql, values, async assert() {
    await teacher.assert();
    if (!await env.DB.prepare(`SELECT 1 AS allowed WHERE ${sql}`).bind(...values).first()) {
      throw new WelcomeChangedError("Their details have changed, they are no longer dormant, or they’ve unsubscribed. Please reload before sending again.");
    }
  } };
}

function unsubscribeUrl(env, token, apiOrigin = "") {
  const base = String(env.PUBLIC_API_URL || apiOrigin || tutorOf(env).site.url).replace(/\/+$/, "");
  return `${base}/unsubscribe?token=${encodeURIComponent(token)}`;
}

/**
 * Her come-back email to one dormant student. A student is given the
 * one-click way in her welcome uses, so someone she set up and never welcomed
 * isn't turned away for having no password; it then counts as their welcome.
 * Carries RFC 8058 List-Unsubscribe headers and a visible opt-out link.
 * Trying the same words again the same day after a failure resends the first
 * attempt's exact request, so a reply lost on the way never sends it twice.
 */
async function sendDormantInvite(env, { student, settings, words, owner, apiOrigin = "" }) {
  const signIn = student.role === "student" ? await issueSignInLink(env, student, WELCOME_LINK_MINUTES, owner) : null;
  const unsubToken = await createUnsubscribeToken(student.id, env.BOOKING_TOKEN_SECRET);
  const unsubLink = unsubscribeUrl(env, unsubToken, apiOrigin);
  const { subject, content } = dormantInvite({ tutor: tutorOf(env),
    subject: words.subject, message: words.message, signInUrl: signIn?.url ?? "", bookUrl: siteUrl(env, "/book/"),
    unsubscribeUrl: unsubLink
  });
  const sameSend = await sessionHash(JSON.stringify([student.email, words.subject, words.message]));
  return deliver(env, {
    to: student.email,
    subject,
    kind: "student_dormant_invite",
    dedupeKey: `dormant:${student.id}:${student.session_version ?? 0}:${dateKey(new Date(), homeZone())}:${sameSend}`,
    replyTo: settings.replyToEmail || env.TEACHER_EMAIL || settings.teacherEmail || undefined,
    headers: {
      "List-Unsubscribe": `<${unsubLink}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click"
    },
    content, authorization: owner
  });
}

/**
 * Her students at a glance: who is in, who has a card, what comes next. With
 * `studentId`, only that one, for a reply about them. The reads run together.
 */
async function teacherStudentList(env, studentId = null, { includeMeta = false } = {}) {
  const now = new Date().toISOString();
  const batch = [
    env.DB.prepare(
      `SELECT s.id, s.name, s.email, s.phone, COALESCE(s.nif, '') AS nif, COALESCE(s.residence_country, '') AS residence, s.created_at, COALESCE(s.mark, '') AS mark, s.awaiting_welcome,
         s.dormant_at, s.last_login_at, s.dormant_emailed_at, s.dormant_unsubscribed_at,
         (COALESCE(s.stripe_customer_id, '') != '' AND COALESCE(s.stripe_payment_method, '') != '') AS has_card,
         s.card_consent_at,
         (s.password_hash != '' OR s.google_sub IS NOT NULL OR s.last_login_at IS NOT NULL) AS signed_in
       FROM students s WHERE ${studentLikeSql("s")}
         -- Accounts an old launch check registered are never students of hers.
         AND s.email NOT LIKE 'launch-check-%@example.invalid' AND (? IS NULL OR s.id = ?)
       ORDER BY s.name COLLATE NOCASE`
    ).bind(studentId, studentId),
    // Aggregate every booking metric once per student instead of running
    // correlated subqueries per student row.
    env.DB.prepare(
      `SELECT b.student_id,
         MAX(CASE WHEN b.status = 'confirmed' THEN 1 ELSE 0 END) AS has_confirmed,
         SUM(CASE WHEN b.status = 'confirmed' AND b.ends_at <= ? AND b.attendance_status = 'expected' THEN 1 ELSE 0 END) AS lessons_taught,
         COALESCE(SUM(CASE WHEN b.status = 'confirmed' AND b.ends_at <= ? AND b.attendance_status = 'expected' THEN l.duration_minutes ELSE 0 END), 0) AS minutes_taught,
         MIN(CASE WHEN b.status = 'confirmed' AND b.ends_at > ? THEN b.starts_at END) AS next_lesson_at,
         SUM(CASE WHEN b.status = 'confirmed' AND b.ends_at > ? AND b.added_by_teacher = 1 AND b.payment_status = 'not_required'
           AND COALESCE(b.payment_consent_version, '') != '${PAID_BY_HAND_MARK}' THEN 1 ELSE 0 END) AS unpaid_upcoming,
         SUM(CASE WHEN b.starts_at <= ? AND ${CARD_LESSON_TERMS} THEN 1 ELSE 0 END) AS unpaid_past,
         COALESCE(SUM(CASE WHEN b.starts_at <= ? AND ${CARD_LESSON_TERMS} THEN ${lessonCentsSql("b")} ELSE 0 END), 0) AS unpaid_past_cents,
         MAX(CASE WHEN b.status = 'confirmed' THEN b.ends_at END) AS max_confirmed_end,
         MAX(CASE WHEN b.status = 'cancelled' THEN b.created_at END) AS max_cancelled_created
       FROM bookings b JOIN lesson_types l ON l.id = b.lesson_type_id
       WHERE b.student_id IS NOT NULL AND (? IS NULL OR b.student_id = ?)
       GROUP BY b.student_id`
    ).bind(now, now, now, now, now, now, studentId, studentId),
    env.DB.prepare(
      "SELECT DISTINCT student_email FROM bookings WHERE status = 'confirmed' AND student_id IS NULL"
    ),
    env.DB.prepare(
      `SELECT student_id,
         SUM(CASE WHEN paused_at IS NULL THEN 1 ELSE 0 END) AS weekly,
         SUM(CASE WHEN paused_at IS NOT NULL THEN 1 ELSE 0 END) AS paused_weekly
       FROM booking_series
       WHERE status = 'active' AND (? IS NULL OR student_id = ?)
       GROUP BY student_id`
    ).bind(studentId, studentId),
    env.DB.prepare(
      `SELECT student_id, MAX(created_at) AS invited_at
       FROM sign_in_links
       WHERE expires_at > ? AND (? IS NULL OR student_id = ?)
       GROUP BY student_id`
    ).bind(now, studentId, studentId),
    /*
     * A saved card that was declined used to be an email to her and is now a
     * card in Needs you until it is paid (16 October 2026, Dan). Split into an
     * indexed UNION so SQLite uses both payment_status and same_day_fee_status
     * indexes instead of scanning bookings.
     */
    env.DB.prepare(
      `SELECT id, student_id, reference, starts_at, attendance_status, payment_status, same_day_fee_status,
         COALESCE(charged_cents, amount_cents) AS lesson_cents, same_day_fee_cents
       FROM bookings
       WHERE payment_status = 'payment_due' AND student_id IS NOT NULL AND (? IS NULL OR student_id = ?)
       UNION
       SELECT id, student_id, reference, starts_at, attendance_status, payment_status, same_day_fee_status,
         COALESCE(charged_cents, amount_cents) AS lesson_cents, same_day_fee_cents
       FROM bookings
       WHERE same_day_fee_status = 'payment_due' AND student_id IS NOT NULL AND (? IS NULL OR student_id = ?)
       ORDER BY starts_at`
    ).bind(studentId, studentId, studentId, studentId),
    env.DB.prepare("SELECT student_id, duration_minutes, amount_cents FROM student_recurring_rates WHERE ? IS NULL OR student_id = ?")
      .bind(studentId, studentId),
    ...(includeMeta ? [env.DB.prepare("SELECT key, value FROM settings")] : [])
  ];
  const [studentsRes, bookingStatsRes, legacyEmailsRes, seriesStatsRes, invitesRes, declinedRes, ratesRes, settingsRes] = await env.DB.batch(batch);
  const bookingStats = new Map((bookingStatsRes?.results ?? []).map((row) => [row.student_id, row]));
  const legacyEmails = new Set((legacyEmailsRes?.results ?? []).map((row) => row.student_email));
  const seriesStats = new Map((seriesStatsRes?.results ?? []).map((row) => [row.student_id, row]));
  const invites = new Map((invitesRes?.results ?? []).map((row) => [row.student_id, row.invited_at]));
  const declined = {};
  for (const row of declinedRes?.results ?? []) {
    const list = (declined[row.student_id] ??= []);
    if (row.payment_status === "payment_due") {
      list.push({ bookingId: row.id, reference: row.reference, startsAt: row.starts_at, amountCents: row.lesson_cents ?? null,
        part: row.attendance_status === "no_show" ? "no-show" : "lesson" });
    }
    if (row.same_day_fee_status === "payment_due") {
      list.push({ bookingId: row.id, reference: row.reference, startsAt: row.starts_at, amountCents: row.same_day_fee_cents ?? null, part: "fee" });
    }
  }
  const own = {};
  for (const rate of ratesRes?.results ?? []) (own[rate.student_id] ??= {})[rate.duration_minutes] = rate.amount_cents;
  const students = (studentsRes?.results ?? []).map((row) => {
    const stats = bookingStats.get(row.id);
    const run = seriesStats.get(row.id);
    const dormant = Boolean(
      row.dormant_at &&
      (!row.last_login_at || row.last_login_at <= row.dormant_at) &&
      !(stats?.max_confirmed_end && stats.max_confirmed_end > row.dormant_at) &&
      !(stats?.max_cancelled_created && stats.max_cancelled_created > row.dormant_at)
    );
    const hasLessons = Boolean(stats?.has_confirmed || (hasEmail(row) && legacyEmails.has(row.email)));
    return {
      id: row.id,
      name: row.name,
      email: hasEmail(row) ? row.email : "",
      phone: row.phone,
      nif: row.nif ?? "",
      residence: row.residence ?? "",
      mark: row.mark ?? "",
      signedIn: Boolean(row.signed_in),
      awaitingWelcome: Boolean(row.awaiting_welcome) && !row.signed_in,
      hasCard: Boolean(row.has_card),
      hasLessons,
      lessonsTaught: Number(stats?.lessons_taught ?? 0),
      minutesTaught: Number(stats?.minutes_taught ?? 0),
      cardForAllLessons: Boolean(row.has_card && row.card_consent_at),
      nextLessonAt: stats?.next_lesson_at ?? null,
      unpaidUpcoming: Number(stats?.unpaid_upcoming ?? 0),
      unpaidPast: Number(stats?.unpaid_past ?? 0),
      unpaidPastCents: Number(stats?.unpaid_past_cents ?? 0),
      invitedAt: invites.get(row.id) ?? null,
      weekly: Number(run?.weekly ?? 0),
      pausedWeekly: Number(run?.paused_weekly ?? 0),
      dormant,
      dormantEmailedAt: row.dormant_emailed_at ?? null,
      dormantUnsubscribedAt: row.dormant_unsubscribed_at ?? null,
      // What they pay, a 90-minute price derived from a 60-minute one included,
      // and the prices set for them, which is what she edits.
      prices: withDerived(own[row.id] ?? {}),
      ownPrices: own[row.id] ?? {},
      cardDeclined: declined[row.id] ?? []
    };
  });
  if (!includeMeta) return students;
  const allSettings = settingsRes?.results ?? [];
  const dismissedRow = allSettings.find((row) => row.key === DISMISSED_SETTING);
  return {
    students,
    settings: parseSettingsRows(env, allSettings.filter((row) => row.key !== DISMISSED_SETTING)),
    dismissed: parseDismissedNotices(dismissedRow?.value)
  };
}

/*
 * A payment approval link names the lessons Inês ticked (2 November 2026,
 * Dan: "so they can backpay all the lessons"), each shown to the student
 * before they agree. Twenty keeps the student's list readable, the Stripe
 * metadata within its key limit and the saved-card transaction's snapshot
 * within D1's 100 bound values.
 */
const MAX_CARD_LESSONS = 20;
/**
 * A lesson she added that a card can still pay for: `b` the booking, `l` its
 * lesson type. A record is one too (11 November 2026), at its price.
 */
const CARD_LESSON_TERMS = `b.added_by_teacher = 1 AND b.status = 'confirmed'
  AND b.payment_status IN ('not_required', '${RECORDED}') AND b.charge_started_at IS NULL AND b.attendance_status = 'expected'
  AND COALESCE(b.payment_consent_version, '') != '${PAID_BY_HAND_MARK}'
  AND ${lessonCentsSql("b")} > 0`;
const CARD_LESSON_SQL = `b.student_id = ? AND ${CARD_LESSON_TERMS}`;

/** Distinct booking ids, from a list or a link's comma-separated value; null when any is malformed. */
function cardBookingIds(value) {
  const ids = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
  if (!ids.length || ids.length > MAX_CARD_LESSONS || ids.some((id) => typeof id !== "string" || !BOOKING_ID.test(id))) return null;
  return new Set(ids).size === ids.length ? ids : null;
}

/** Explicitly selected unpaid lessons, including ones that have already ended,
 * in time order. No other past lesson is swept into standing card consent. */
async function cardBookings(env, studentId, ids) {
  const { results } = await env.DB.prepare(`SELECT b.*, ${lessonCentsSql("b")} AS card_amount
    FROM bookings b JOIN lesson_types l ON l.id = b.lesson_type_id
    WHERE b.id IN (${ids.map(() => "?").join(", ")}) AND ${CARD_LESSON_SQL}
    ORDER BY b.starts_at`).bind(...ids, studentId).all();
  return results ?? [];
}

async function cardBooking(env, studentId, bookingId) {
  const ids = typeof bookingId === "string" ? cardBookingIds([bookingId]) : null;
  return ids ? (await cardBookings(env, studentId, ids))[0] ?? null : null;
}

/** What she can tick into one link: the lesson she opened and the student's
 * other unpaid lessons that have started, newest first. */
async function cardLessonChoices(env, studentId, openedId) {
  const { results } = await env.DB.prepare(`SELECT b.*, ${lessonCentsSql("b")} AS card_amount
    FROM bookings b JOIN lesson_types l ON l.id = b.lesson_type_id
    WHERE (b.starts_at <= ? OR b.id = ?) AND ${CARD_LESSON_SQL}
    ORDER BY b.id = ? DESC, b.starts_at DESC LIMIT ${MAX_CARD_LESSONS}`)
    .bind(new Date().toISOString(), openedId, studentId, openedId).all();
  return (results ?? []).sort((a, b) => b.starts_at.localeCompare(a.starts_at));
}

/** The lessons a card setup was opened for, as the student reviewed them. */
function approvedCardBookings(metadata = {}) {
  const approved = [];
  // A setup opened before links could name several lessons.
  if (metadata.approved_booking_id) {
    approved.push({ id: metadata.approved_booking_id, amountCents: Number(metadata.approved_booking_amount),
      startAt: metadata.approved_booking_start || "", endAt: metadata.approved_booking_end || "" });
  }
  for (let index = 1; metadata[`approved_booking_${index}`]; index += 1) {
    const [id = "", startAt = "", endAt = "", amount = ""] = String(metadata[`approved_booking_${index}`]).split(" ");
    approved.push({ id, startAt, endAt, amountCents: Number(amount) });
  }
  const valid = approved.length <= MAX_CARD_LESSONS && approved.every((lesson) => BOOKING_ID.test(lesson.id) &&
    Number.isSafeInteger(lesson.amountCents) && lesson.amountCents > 0 &&
    Number.isFinite(Date.parse(lesson.startAt)) && Number.isFinite(Date.parse(lesson.endAt)));
  return valid && new Set(approved.map((lesson) => lesson.id)).size === approved.length ? approved : null;
}

function cardBookingSummary(row) {
  return { id: row.id, reference: row.reference, startAt: row.starts_at, endAt: row.ends_at, amountCents: row.card_amount };
}

/** The lessons for a link's `cardBooking`, comma-separated. */
function cardBookingParam(lessons) {
  return lessons.map((lesson) => encodeURIComponent(lesson.id)).join(",");
}

async function savedCardKey(student) {
  return student.stripe_customer_id && student.stripe_payment_method
    ? sessionHash(`${student.id}:${student.stripe_customer_id}:${student.stripe_payment_method}:${student.card_setup_version ?? 0}`) : "";
}

/** The verified, already-stored card needs new permission, not new card details.
 * A transaction marker makes logout, card removal and a concurrently paid or
 * edited lesson fail closed before either the lesson or repeats are scheduled. */
async function authoriseSavedCard(request, env, student, bookings) {
  const now = new Date().toISOString();
  const bearer = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const marker = `card-authorisation:${crypto.randomUUID()}`;
  // Every reviewed lesson must still match its snapshot, or none is approved.
  // With none named it covers only lessons to come (13 November 2026, Dan:
  // a saved card is agreed to on sign-in, never typed in again).
  const reviewed = bookings.length
    ? bookings.map(() => `(b.id = ? AND b.starts_at = ? AND b.ends_at = ? AND ${lessonCentsSql("b")} = ?)`).join(" OR ") : "0";
  const named = bookings.length ? bookings.map(() => "?").join(", ") : "NULL";
  const [saved] = await env.DB.batch([
    env.DB.prepare(`UPDATE students SET card_consent_at = ?
      WHERE id = ? AND session_version = ? AND card_setup_version = ?
        AND stripe_customer_id = ? AND stripe_payment_method = ? AND email_verified_at IS NOT NULL AND ${studentLikeSql()}
        AND NOT EXISTS (SELECT 1 FROM revoked_sessions WHERE token_hash = ?)
        AND (SELECT COUNT(*) FROM bookings b JOIN lesson_types l ON l.id = b.lesson_type_id
          WHERE b.student_id = students.id AND b.added_by_teacher = 1 AND b.status = 'confirmed'
            AND b.payment_status IN ('not_required', '${RECORDED}') AND b.charge_started_at IS NULL AND b.attendance_status = 'expected'
            AND COALESCE(b.payment_consent_version, '') != '${PAID_BY_HAND_MARK}'
            AND (${reviewed})) = ?`)
      .bind(now, student.id, student.session_version ?? 0, student.card_setup_version ?? 0,
        student.stripe_customer_id, student.stripe_payment_method, await sessionHash(bearer),
        ...bookings.flatMap((booking) => [booking.id, booking.startAt, booking.endAt, booking.amountCents]), bookings.length),
    env.DB.prepare("INSERT INTO request_limits (key, window, attempts) SELECT ?, ?, 1 WHERE changes() > 0")
      .bind(marker, Math.floor(Date.now() / 900000)),
    // A record goes on the card only when named, at the amount reviewed.
    env.DB.prepare(`UPDATE bookings SET payment_status = 'scheduled',
        amount_cents = ${lessonCentsSql("bookings")},
        payment_consent_at = ?, payment_consent_version = ?, updated_at = ?
      WHERE student_id = ? AND added_by_teacher = 1 AND status = 'confirmed'
        AND ((payment_status = 'not_required' AND (starts_at > ? OR id IN (${named})))
          OR (payment_status = '${RECORDED}' AND id IN (${named})))
        AND COALESCE(payment_consent_version, '') != '${PAID_BY_HAND_MARK}'
        AND EXISTS (SELECT 1 FROM request_limits WHERE key = ?)`)
      .bind(now, STUDENT_CARD_CONSENT_VERSION, now, student.id, now, ...bookings.map((booking) => booking.id), ...bookings.map((booking) => booking.id), marker),
    env.DB.prepare(`UPDATE booking_series SET automatic_payment = 1, payment_consent_at = ?, payment_consent_version = ?, updated_at = ?
      WHERE student_id = ? AND added_by_teacher = 1 AND status = 'active' AND automatic_payment = 0
        AND EXISTS (SELECT 1 FROM request_limits WHERE key = ?)`)
      .bind(now, STUDENT_CARD_CONSENT_VERSION, now, student.id, marker),
    env.DB.prepare("DELETE FROM request_limits WHERE key = ?").bind(marker)
  ]);
  if (!(saved?.meta?.changes > 0)) {
    return fail(bookings.length ? `Your card or ${bookings.length > 1 ? "lessons" : "lesson"} changed. Review ${bookings.length > 1 ? "them" : "it"} again before agreeing.`
      : "Your saved card changed. Please refresh and agree again.", 409, request, env);
  }
  return json({ authorised: true }, 200, request, env);
}

async function handleCardBookingPreview(request, env) {
  const student = await currentStudent(request, env);
  if (!student || !isStudentLike(student)) return fail("Please sign in to review this lesson.", 401, request, env);
  const body = await readJson(request);
  // A link names one lesson or several. Any Inês has since marked paid,
  // moved off a card or cancelled is left out; the student agrees only to
  // the ones shown.
  const ids = cardBookingIds(body.bookingIds ?? body.bookingId);
  const rows = ids ? await cardBookings(env, student.id, ids) : [];
  if (!rows.length) {
    return fail(`${ids?.length > 1 ? "These lessons are" : "This lesson is"} no longer waiting for card approval. Please check with ${tutorOf(env).shortName} before paying.`, 409, request, env);
  }
  const settings = await loadSettings(env);
  if (!cardsTaken(env, settings)) return fail("Cards can’t be added just now. Please try again later.", 503, request, env);
  return json({ booking: cardBookingSummary(rows[0]), bookings: rows.map(cardBookingSummary), savedCardKey: await savedCardKey(student),
    sameDayFeeCents: settings.sameDayChangeFeeCents, noShowFeeCents: settings.noShowFeeCents, minimumNoticeHours: settings.minimumNoticeHours }, 200, request, env);
}

/**
 * A card saved from the student's account: Stripe's hosted page, not tied to
 * a booking. Pressing the button is the agreement, and the page says what to
 * before it is pressed.
 */
async function handleStudentCard(request, env) {
  const student = await currentStudent(request, env);
  if (!student) return fail("Please sign in to add a card.", 401, request, env);
  if (!isStudentLike(student)) return fail("Cards are for student accounts.", 403, request, env);
  // Registering proves nothing about an address; a card that pays for the
  // lessons Inês adds belongs to whoever receives her emails.
  if (!student.email_verified_at) {
    return fail("To add a card, first sign in with a link from your email: sign out, then choose “Email me a sign-in link”.", 403, request, env);
  }
  const settings = await loadSettings(env);
  if (!cardsTaken(env, settings)) return fail("Cards can’t be added just now. Please try again later.", 503, request, env);
  const body = await readJson(request);
  if (body.consent !== true) return fail("Please agree to the card terms first.", 400, request, env);
  // The lessons as the student reviewed them: one (`booking`) or several (`bookings`).
  const reviewed = body.bookings !== undefined ? body.bookings : body.booking !== undefined ? [body.booking] : null;
  let approved = [];
  if (reviewed !== null) {
    if (body.bookingConsent !== true) {
      return fail(`Please authorise ${Array.isArray(reviewed) && reviewed.length > 1 ? "these lessons" : "this lesson"} and future card payments first.`, 400, request, env);
    }
    const ids = Array.isArray(reviewed) ? cardBookingIds(reviewed.map((lesson) => lesson?.id)) : null;
    const rows = new Map((ids ? await cardBookings(env, student.id, ids) : []).map((row) => [row.id, row]));
    if (!ids || rows.size !== ids.length || reviewed.some((lesson) => {
      const row = rows.get(lesson.id);
      return lesson.amountCents !== row.card_amount || lesson.startAt !== row.starts_at || lesson.endAt !== row.ends_at;
    })) {
      return fail(ids?.length > 1
        ? "One of these lessons or its price has changed. Review them again before agreeing."
        : "This lesson or its price has changed. Review it again before agreeing.", 409, request, env);
    }
    approved = [...rows.values()].map(cardBookingSummary);
  }
  if (!await takeRateLimit(env, `card:${student.id}`, 10, 3600)) {
    return fail("Too many attempts. Please try again in an hour.", 429, request, env);
  }
  if (body.savedCardKey) {
    if (body.savedCardKey !== await savedCardKey(student)) {
      return fail("Your saved card has changed. Review it again before agreeing.", 409, request, env);
    }
    return authoriseSavedCard(request, env, student, approved);
  }
  try {
    const session = await createStudentCardSession(env, {
      student, approvedBookings: approved,
      successUrl: siteUrl(env, "/book/?view=lessons&card=added"),
      cancelUrl: siteUrl(env, `/book/?view=lessons${approved.length ? `&cardBooking=${cardBookingParam(approved)}` : ""}`)
    });
    if (!session?.url) throw new Error("Stripe returned no card page");
    return json({ checkoutUrl: session.url }, 200, request, env);
  } catch (error) {
    console.error("stripe-student-card", String(error?.message ?? error));
    return fail("We couldn’t open the card form just now. Please try again in a moment.", 502, request, env);
  }
}

/**
 * Taking the agreement back: the card stops paying for lessons Inês adds,
 * and those still to come that have not started charging go back to being
 * paid to her by hand. Stripe keeps the card for bookings the student made
 * themselves, under the agreement each of those had.
 */
async function handleRemoveStudentCard(request, env) {
  const student = await currentStudent(request, env);
  if (!student) return fail("Please sign in.", 401, request, env);
  const now = new Date().toISOString();
  const bearer = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const marker = `card-removal:${crypto.randomUUID()}`;
  // The marker records this UPDATE's result inside the same transaction;
  // matching a version alone cannot prove that the session was not revoked.
  const [removed] = await env.DB.batch([
    env.DB.prepare(`UPDATE students SET card_consent_at = NULL, card_setup_version = card_setup_version + 1
      WHERE id = ? AND session_version = ? AND NOT EXISTS (SELECT 1 FROM revoked_sessions WHERE token_hash = ?)`)
      .bind(student.id, student.session_version ?? 0, await sessionHash(bearer)),
    env.DB.prepare("INSERT INTO request_limits (key, window, attempts) SELECT ?, ?, 1 WHERE changes() > 0")
      .bind(marker, Math.floor(Date.now() / 900000)),
    // Her lessons on the card under the standing agreement, and those put on
    // it from their own link (10 November 2026), which carry the per-lesson one.
    env.DB.prepare(
      `UPDATE bookings SET payment_status = 'not_required', payment_consent_at = NULL, payment_consent_version = NULL, updated_at = ?
       WHERE student_id = ? AND added_by_teacher = 1 AND status = 'confirmed' AND payment_status = 'scheduled'
         AND payment_consent_version IN (?, ?) AND EXISTS (SELECT 1 FROM request_limits WHERE key = ?)`
    ).bind(now, student.id, STUDENT_CARD_CONSENT_VERSION, PAYMENT_CONSENT_VERSION, marker),
    env.DB.prepare(
      `UPDATE booking_series SET automatic_payment = 0, payment_consent_at = NULL, payment_consent_version = NULL, updated_at = ?
       WHERE student_id = ? AND added_by_teacher = 1 AND status = 'active'
         AND EXISTS (SELECT 1 FROM request_limits WHERE key = ?)`
    ).bind(now, student.id, marker),
    env.DB.prepare("DELETE FROM request_limits WHERE key = ?").bind(marker)
  ]);
  if (!(removed?.meta?.changes > 0)) return fail("Please sign in again.", 401, request, env);
  const updated = await currentStudent(request, env);
  if (!updated || updated.id !== student.id || updated.session_version !== student.session_version) return fail("Please sign in again.", 401, request, env);
  return json({ student: publicStudent(updated) }, 200, request, env);
}

/**
 * The card a completed setup session saved, as Stripe's own record of it
 * says: `{ customer, paymentMethod }`, or `{ refusal }` to answer the webhook
 * with, a 502 for Stripe to retry when the record cannot be read, a 409 when
 * the setup is not complete. `label` and `context` go into the log.
 */
async function savedSetupCard(env, session, label, ...context) {
  let intent;
  try {
    intent = await retrieveSetupIntent(env, session.setup_intent);
  } catch (error) {
    console.error(label, ...context, String(error?.message ?? error));
    return { refusal: new Response("Card setup couldn’t be verified.", { status: 502 }) };
  }
  const paymentMethod = typeof intent?.payment_method === "string" ? intent.payment_method : intent?.payment_method?.id;
  const customer = typeof intent?.customer === "string" ? intent.customer : intent?.customer?.id;
  if (intent?.status !== "succeeded" || !paymentMethod || customer !== session.customer) {
    return { refusal: new Response("Card setup is not complete.", { status: 409 }) };
  }
  return { customer, paymentMethod };
}

/**
 * The first address collected in Checkout is also the student's contact
 * address (17 November 2026, Dan). Fill only the no-email stand-in, never
 * replace an address or merge accounts. These statements join the card's
 * guarded transaction, so a rejected or superseded setup cannot write it.
 * Checkout is not mailbox verification: authentication and consent fields
 * stay exactly as they were, including a prior sign-in from her invite.
 */
function checkoutContactStatements(env, studentId, customer, address, guard = { sql: "1", values: [] }) {
  const email = normaliseEmail(address);
  if (!customer || !isEmail(email) || email.length > 254) return [];
  return [
    env.DB.prepare(`UPDATE students SET email = ?
      WHERE id = ? AND role = 'student' AND email LIKE '${NO_EMAIL_YET}%' AND stripe_customer_id = ?
        AND NOT EXISTS (SELECT 1 FROM students other WHERE other.id != ? AND lower(trim(other.email)) = ?)
        AND (${guard.sql})`)
      .bind(email, studentId, customer, studentId, email, ...guard.values),
    // A stand-in is not a historical address: remove it from past lessons too.
    env.DB.prepare(`UPDATE bookings SET student_email = ?, updated_at = ?
      WHERE student_id = ? AND student_email LIKE '${NO_EMAIL_YET}%'
        AND EXISTS (SELECT 1 FROM students WHERE id = ? AND role = 'student' AND email = ? AND stripe_customer_id = ?)
        AND (${guard.sql})`)
      .bind(email, new Date().toISOString(), studentId, studentId, email, customer, ...guard.values)
  ];
}

/** Repair older card setups which saved the card but discarded its email. */
export async function syncMissingCheckoutContacts(env) {
  if (!stripeReady(env)) return;
  const window = Math.floor(Date.now() / 3600000) * 3600;
  const { results } = await env.DB.prepare(`SELECT id, stripe_customer_id, card_setup_version, session_version FROM students s
    WHERE s.role = 'student' AND s.email LIKE '${NO_EMAIL_YET}%'
      AND s.stripe_customer_id IS NOT NULL AND s.stripe_payment_method IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM request_limits r WHERE r.key = 'stripe-contact:' || s.id AND r.window = ?)
    ORDER BY s.id LIMIT 10`).bind(window).all();
  for (const student of results ?? []) {
    if (!await takeRateLimit(env, `stripe-contact:${student.id}`, 1, 3600)) continue;
    try {
      const sessions = await listCompletedCheckoutSessions(env, student.stripe_customer_id);
      const session = (sessions.data ?? []).find((item) =>
        item.status === "complete" && item.mode === "setup" && item.customer === student.stripe_customer_id &&
        item.metadata?.student_id === student.id && ["student_card", "lesson_card"].includes(item.metadata?.purpose) &&
        String(item.metadata?.card_setup_version ?? "0") === String(student.card_setup_version ?? 0) &&
        (item.metadata.purpose !== "student_card" || String(item.metadata?.session_version ?? "0") === String(student.session_version ?? 0)) &&
        isEmail(item.customer_details?.email)
      );
      if (!session) continue;
      const statements = checkoutContactStatements(env, student.id, student.stripe_customer_id, session.customer_details.email, {
        sql: "EXISTS (SELECT 1 FROM students WHERE id = ? AND card_setup_version = ? AND session_version = ?)",
        values: [student.id, student.card_setup_version ?? 0, student.session_version ?? 0]
      });
      if (statements.length) await env.DB.batch(statements);
    } catch {
      // No provider payload or contact details in logs; retry next hour.
      console.warn("stripe-contact-sync-unavailable", student.id);
    }
  }
}

/**
 * Stripe has saved the card. From now on the lessons Inês added that are
 * still to come pay for themselves after they end, on the same terms as a
 * lesson the student books. Past lessons stay unchanged unless the student
 * explicitly approved those named in this session's reviewed snapshot.
 */
async function confirmStudentCard(env, session) {
  const studentId = String(session.metadata?.student_id ?? "");
  const student = studentId ? await env.DB.prepare("SELECT * FROM students WHERE id = ?").bind(studentId).first() : null;
  if (!student) return new Response("Unknown student.", { status: 200 });
  const problem = studentCardSessionProblem(session, student);
  if (problem) {
    console.warn("stripe-student-card-rejected", problem);
    return new Response("Session does not match student.", { status: 400 });
  }
  // Removing a card also retires setups that were already open, including a
  // first setup while consent is still NULL. Identity changes retire them via
  // session_version. Old sessions without these fields belong to generation 0.
  const setupVersion = String(session.metadata?.card_setup_version ?? "0");
  const accountVersion = String(session.metadata?.session_version ?? "0");
  if (!student.email_verified_at || !isStudentLike(student) ||
      setupVersion !== String(student.card_setup_version ?? 0) ||
      accountVersion !== String(student.session_version ?? 0)) {
    return new Response("ok", { status: 200 });
  }

  const { refusal, customer, paymentMethod } = await savedSetupCard(env, session, "retrieve-student-card");
  if (refusal) return refusal;

  const now = new Date().toISOString();
  /*
   * The agreement is given when the student presses the button that opens
   * Stripe's page, which is when the session is created; that moment also
   * orders the card. Stripe does not promise to deliver webhooks in order,
   * so an older setup arriving after a newer one changes nothing rather
   * than putting back the card the student replaced.
   */
  const consentedAt = Number.isFinite(session.created) ? new Date(session.created * 1000).toISOString() : now;
  const eligible = `card_setup_version = ? AND session_version = ? AND email_verified_at IS NOT NULL AND ${studentLikeSql()}`;
  const current = `EXISTS (SELECT 1 FROM students WHERE id = ? AND card_consent_at = ? AND ${eligible})`;
  const approved = approvedCardBookings(session.metadata ?? {});
  if (!approved) return new Response("Invalid approved lesson.", { status: 400 });
  const approvedIds = approved.length ? approved.map((lesson) => lesson.id) : [""];
  const [saved] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE students SET stripe_customer_id = ?, stripe_payment_method = ?, card_consent_at = ?
       WHERE id = ? AND (card_consent_at IS NULL OR card_consent_at <= ?) AND ${eligible}`
    ).bind(customer, paymentMethod, consentedAt, student.id, consentedAt, setupVersion, accountVersion),
    env.DB.prepare(
      `UPDATE bookings SET payment_status = 'scheduled',
         amount_cents = COALESCE(amount_cents, (SELECT price_cents FROM lesson_types WHERE id = bookings.lesson_type_id)),
         payment_consent_at = ?, payment_consent_version = ?, updated_at = ?
       WHERE student_id = ? AND added_by_teacher = 1 AND status = 'confirmed' AND payment_status = 'not_required' AND starts_at > ?
         AND id NOT IN (${approvedIds.map(() => "?").join(", ")})
         AND COALESCE(payment_consent_version, '') != '${PAID_BY_HAND_MARK}' AND ${current}`
    ).bind(consentedAt, STUDENT_CARD_CONSENT_VERSION, now, student.id, now, ...approvedIds, student.id, consentedAt, setupVersion, accountVersion),
    // Snapshot conditions run at the write: paid, cancelled, moved or repriced
    // while Stripe was open means that named lesson is never charged by it.
    ...approved.map((lesson) => env.DB.prepare(`UPDATE bookings SET payment_status = 'scheduled', amount_cents = ?,
        payment_consent_at = ?, payment_consent_version = ?, updated_at = ?
      WHERE id = ? AND student_id = ? AND added_by_teacher = 1 AND status = 'confirmed'
        AND payment_status IN ('not_required', '${RECORDED}') AND charge_started_at IS NULL AND attendance_status = 'expected'
        AND COALESCE(payment_consent_version, '') != '${PAID_BY_HAND_MARK}'
        AND starts_at = ? AND ends_at = ?
        AND ${lessonCentsSql("bookings")} = ? AND ${current}`)
      .bind(lesson.amountCents, consentedAt, STUDENT_CARD_CONSENT_VERSION, now, lesson.id, student.id,
        lesson.startAt, lesson.endAt, lesson.amountCents, student.id, consentedAt, setupVersion, accountVersion)),
    env.DB.prepare(
      `UPDATE booking_series SET automatic_payment = 1, payment_consent_at = ?, payment_consent_version = ?, updated_at = ?
       WHERE student_id = ? AND added_by_teacher = 1 AND status = 'active' AND automatic_payment = 0 AND ${current}`
    ).bind(consentedAt, STUDENT_CARD_CONSENT_VERSION, now, student.id, student.id, consentedAt, setupVersion, accountVersion),
    ...checkoutContactStatements(env, student.id, customer, session.customer_details?.email, {
      sql: current, values: [student.id, consentedAt, setupVersion, accountVersion]
    })
  ]);
  if (!(saved?.meta?.changes > 0)) {
    console.warn("stripe-student-card-superseded", student.id);
    return new Response("ok", { status: 200 });
  }

  /*
   * Nothing is sent to Inês: their row says Card saved (12 November 2026,
   * Dan; until then a week in Needs you, and before 16 October an email). A
   * lesson a student already paid her for by hand comes off the card with
   * `Already paid` before it ends (12 October 2026: never charge twice).
   */
  return new Response("ok", { status: 200 });
}

/**
 * Sign in by email. Existing accounts only, the same answer whether or not
 * the address has one, and three links an hour per account.
 */
async function handleEmailLink(request, env, ctx) {
  const body = await readJson(request);
  const email = normaliseEmail(body.email);
  const student = isEmail(email)
    ? await env.DB.prepare("SELECT * FROM students WHERE email = ? AND role = 'student'").bind(email).first()
    : null;

  // The work happens after the reply, so its timing says nothing about
  // whether the address has an account.
  if (student) ctx.waitUntil((async () => {
    if (!await takeRateLimit(env, `signin:${student.id}`, 3, 3600)) return;
    const link = await issueSignInLink(env, student, SIGN_IN_LINK_MINUTES);
    const settings = await loadSettings(env);
    const { subject, content } = signInLink({ tutor: tutorOf(env), first: student.name.split(" ")[0], url: link.url });
    await deliver(env, {
      to: student.email,
      subject,
      kind: "sign_in_link",
      dedupeKey: `signin:${link.nonce}`,
      replyTo: settings.replyToEmail || env.TEACHER_EMAIL || settings.teacherEmail || undefined,
      content
    });
  })());

  return json({ ok: true }, 200, request, env);
}

async function handleEmailLinkConfirm(request, env) {
  const body = await readJson(request);
  const parsed = await readSignInToken(body.token, env.BOOKING_TOKEN_SECRET);
  if (!parsed) return fail("That sign-in link has expired. Enter your email for a new one.", 400, request, env);
  const before = await env.DB.prepare("SELECT * FROM students WHERE id = ?").bind(parsed.studentId).first();
  if (!before || before.role !== "student") return fail("That sign-in link is no longer valid. Enter your email for a new one.", 400, request, env);
  const version = before.session_version ?? 0;

  // Spent before anything else: of two clicks racing, one signs in. Only
  // while the account still has the address the link was sent to.
  const now = new Date().toISOString();
  const spent = await env.DB.prepare(
    `DELETE FROM sign_in_links WHERE nonce = ? AND student_id = ? AND expires_at > ?
       AND email = ? AND email = (SELECT email FROM students WHERE id = ? AND role = 'student' AND session_version = ?)`
  )
    .bind(parsed.nonce, parsed.studentId, now, before.email, parsed.studentId, version)
    .run();
  if (!(spent?.meta?.changes > 0)) {
    return fail("That sign-in link has already been used. Enter your email for a new one.", 400, request, env);
  }

  /*
   * The link reached the address, which proves it. An account registered
   * with a password before that was proven may belong to whoever got there
   * first, so it gets a Google first link's transition: the password, other
   * sessions and any pending reset or address change go. Proven accounts keep
   * everything.
   */
  let changed;
  let confirmedVersion = version;
  if (!before.email_verified_at && before.password_hash) {
    confirmedVersion += 1;
    [changed] = await env.DB.batch([
      env.DB.prepare(`UPDATE students SET password_hash = '', session_version = session_version + 1, card_consent_at = NULL,
        email_verified_at = COALESCE(email_verified_at, ?), last_login_at = ?
        WHERE id = ? AND email = ? AND session_version = ? AND email_verified_at IS NULL`)
        .bind(now, now, before.id, before.email, version),
      ...forgetPendingAccess(env, before.id, { email: before.email, sessionVersion: confirmedVersion })
    ]);
  } else {
    [changed] = await env.DB.batch([
      env.DB.prepare("UPDATE students SET email_verified_at = COALESCE(email_verified_at, ?), last_login_at = ? WHERE id = ? AND email = ? AND session_version = ?")
        .bind(now, now, before.id, before.email, version),
      // One link used retires the others still waiting in old emails.
      env.DB.prepare(`DELETE FROM sign_in_links WHERE student_id = ?
        AND EXISTS (SELECT 1 FROM students WHERE id = ? AND email = ? AND session_version = ?)`)
        .bind(before.id, before.id, before.email, confirmedVersion)
    ]);
  }
  if (!(changed?.meta?.changes > 0)) return fail("Your account changed. Enter your email for a new sign-in link.", 409, request, env);
  const student = await env.DB.prepare("SELECT * FROM students WHERE id = ? AND email = ? AND session_version = ?")
    .bind(before.id, before.email, confirmedVersion).first();
  if (!student) return fail("Your account changed. Enter your email for a new sign-in link.", 409, request, env);
  return json(
    { student: publicStudent(student), session: await createSession(student.id, env.BOOKING_TOKEN_SECRET, confirmedVersion) },
    200,
    request,
    env
  );
}

/*
 * Every booking id is a UUID. Sessions are signed with the same key, so a
 * session token also verifies as a manage token, for "<student>.<expiry>.<version>";
 * only a UUID is looked up, so no other signed value can ever name a booking.
 */
const EXPRESSIONS_PATH = /^\/(?:admin\/|me\/)?expressions(?:\/|$)|^\/admin\/expression-translations(?:\/|$)|^\/admin\/students\/[^/]+\/paintings$/;
const PAINTING_PATH = /^\/me\/expressions\/([a-zA-Z0-9-]{1,100})\/painting$/;
const BOOKING_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function getBookingByToken(env, token) {
  const bookingId = await readManageToken(token, env.BOOKING_TOKEN_SECRET);
  if (!bookingId || !BOOKING_ID.test(bookingId)) return null;
  return env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(bookingId).first();
}

/** HMAC-hash the normalized client IP before storing it in `request_limits`. */
async function rateLimitIp(env, request) {
  const normalized = rateLimitAddress(request.headers.get("CF-Connecting-IP"));
  return sign(`ip:${normalized}`, env.BOOKING_TOKEN_SECRET);
}

function escapeHtmlPage(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function unsubscribeHtmlResponse(title, bodyHtml, status = 200) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtmlPage(title)}</title><style>body{font-family:system-ui,-apple-system,sans-serif;background:#f5ecd9;color:#1a3169;margin:0;padding:40px 16px}main{max-width:460px;margin:0 auto;background:#fbf4e5;border-radius:16px;padding:28px 24px}h1{margin:0 0 12px;font-size:22px}p{margin:0 0 18px;line-height:1.55}button{background:#b43a26;color:#fff;border:0;border-radius:20px;padding:12px 22px;font:600 15px/1.2 inherit;cursor:pointer}</style></head><body><main><h1>${escapeHtmlPage(title)}</h1>${bodyHtml}</main></body></html>`;
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'"
    }
  });
}

/**
 * RFC 8058 one-click unsubscribe for dormant student come-back emails.
 * GET renders a confirmation page and NEVER mutates state (preventing email
 * link scanners from auto-unsubscribing); POST verifies the signed token and
 * records `dormant_unsubscribed_at`.
 */
async function handleUnsubscribe(request, env, url) {
  const tutor = tutorOf(env);
  if (request.method === "GET") {
    const token = url.searchParams.get("token") ?? "";
    const studentId = await readUnsubscribeToken(token, env.BOOKING_TOKEN_SECRET);
    if (!studentId) {
      return unsubscribeHtmlResponse("Invalid unsubscribe link", "<p>This unsubscribe link is not valid.</p>", 400);
    }
    const student = await env.DB.prepare("SELECT dormant_unsubscribed_at FROM students WHERE id = ?").bind(studentId).first();
    if (student?.dormant_unsubscribed_at) {
      return unsubscribeHtmlResponse(
        "Already unsubscribed",
        `<p>You’re already unsubscribed from come-back emails from ${escapeHtmlPage(tutor.brand)}. You’ll still receive emails about any lessons you book.</p>`,
        200
      );
    }
    return unsubscribeHtmlResponse(
      "Unsubscribe from come-back emails",
      `<p>Confirm below to stop receiving come-back emails from ${escapeHtmlPage(tutor.brand)}. You’ll still receive emails about any lessons you book.</p>` +
        `<form method="POST" action="/unsubscribe"><input type="hidden" name="token" value="${escapeHtmlPage(token)}"><input type="hidden" name="List-Unsubscribe" value="One-Click"><button type="submit">Unsubscribe</button></form>`,
      200
    );
  }

  if (request.method !== "POST") return new Response("Method not allowed.", { status: 405 });
  const origin = request.headers.get("Origin");
  const allowed = String(env.ALLOWED_ORIGIN ?? "").split(",").map((value) => value.trim()).filter(Boolean);
  if (origin && origin !== url.origin && !allowed.includes(origin)) {
    return new Response("This origin is not allowed.", { status: 403 });
  }
  const ip = await rateLimitIp(env, request);
  if (!await takeRateLimit(env, `unsubscribe:${ip}`, 30)) {
    return unsubscribeHtmlResponse("Too many requests", "<p>Please wait a few minutes and try again.</p>", 429);
  }
  let token = url.searchParams.get("token") ?? "";
  if (!token) {
    const raw = await readBody(request, 4096);
    const contentType = (request.headers.get("Content-Type") ?? "").toLowerCase();
    if (contentType.startsWith("application/x-www-form-urlencoded")) {
      token = new URLSearchParams(raw).get("token") ?? "";
    } else if (contentType.startsWith("application/json")) {
      try { token = String(JSON.parse(raw)?.token ?? ""); } catch { token = ""; }
    }
  }
  const studentId = await readUnsubscribeToken(token, env.BOOKING_TOKEN_SECRET);
  if (!studentId) {
    return unsubscribeHtmlResponse("Invalid unsubscribe link", "<p>This unsubscribe link is not valid.</p>", 400);
  }
  await env.DB.prepare(
    "UPDATE students SET dormant_unsubscribed_at = COALESCE(dormant_unsubscribed_at, ?) WHERE id = ?"
  ).bind(new Date().toISOString(), studentId).run();
  return unsubscribeHtmlResponse(
    "You’ve been unsubscribed",
    `<p>You won’t receive come-back emails from ${escapeHtmlPage(tutor.brand)} again. You’ll still receive emails about any lessons you book.</p>`,
    200
  );
}

/** Answer one request, as the tutor it belongs to, from their own env. */
async function answer(request, env, ctx) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(request, env) });
  }

  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";

  try {
    if (!env.DB) return fail("The booking database is not bound to this Worker.", 500, request, env);
    // Expressions is Inês's own add-on (9 November 2026, Dan): for any other tutor it does not exist.
    if (!tutorOf(env).features?.expressions && EXPRESSIONS_PATH.test(path)) return fail("Not found.", 404, request, env);
    if (!env.BOOKING_TOKEN_SECRET) return fail("The booking service is not fully configured.", 500, request, env);

    if (path === "/unsubscribe" && (request.method === "GET" || request.method === "POST")) {
      return await handleUnsubscribe(request, env, url);
    }
    if (path === "/waitlist/unsubscribe" && (request.method === "GET" || request.method === "POST")) {
      return await handleWaitlistUnsubscribe(request, env, url);
    }
    // A student's wrapped year: a page of its own, with no account and no other site's data in it.
    if (WRAP_PATH.test(path) && ["GET", "HEAD", "POST"].includes(request.method)) return await handleWrap(request, env, url);
    const studentCalendarFeed = path.match(/^\/calendar\/student\/([A-Za-z0-9_-]{16,128})\.ics$/);
    if (studentCalendarFeed && request.method === "GET") {
      return await handleStudentCalendarFeed(request, env, studentCalendarFeed[1]);
    }

    if (request.method !== "GET" && request.method !== "HEAD" && path !== "/stripe/webhook") {
      const origin = request.headers.get("Origin");
      const allowed = String(env.ALLOWED_ORIGIN ?? "").split(",").map((value) => value.trim()).filter(Boolean);
      if (origin && !allowed.includes(origin)) return fail("This origin is not allowed.", 403, request, env);
      if (request.headers.get("Sec-Fetch-Site") === "cross-site" && !origin) return fail("Origin required.", 403, request, env);
    }

    if (["POST", "PUT", "PATCH"].includes(request.method) && path !== "/stripe/webhook") {
      if (!request.headers.get("Content-Type")?.toLowerCase().startsWith("application/json")) {
        return fail("Send a JSON request.", 415, request, env);
      }
      if (Number(request.headers.get("Content-Length") || 0) > bodyLimitFor(path)) return fail("Request too large.", 413, request, env);
      // Cloudflare supplies this trusted edge header. It cannot be replaced
      // with an arbitrary body/email key to bypass unauthenticated limits, and
      // is HMAC-hashed so raw IPs are never stored in D1.
      const ip = await rateLimitIp(env, request);
      if (path.startsWith("/auth/") && !await takeRateLimit(env, `auth:${ip}`, 40)) {
        return fail("Too many attempts. Please wait 15 minutes.", 429, request, env);
      }
    } else if (request.method === "DELETE" && Number(request.headers.get("Content-Length") || 0) > bodyLimitFor(path)) {
      return fail("Request too large.", 413, request, env);
    }

    /*
     * `await`, not a bare return. The catch below exists to turn any handler
     * failure into a tidy JSON 500, and it never fired: returning a promise
     * from inside a try block does not route its rejection there, because the
     * function has already returned by the time it rejects.
     */
    if (request.method === "GET" && path === "/health") return await handleHealth(request, env);
    if (request.method === "GET" && path === "/google-calendar/callback") {
      const result = await finishCalendarConnection(env, url);
      return new Response(null, { status: 303, headers: {
        Location: siteUrl(env, `/schedule/?meet=${result}`), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer"
      } });
    }
    if (request.method === "GET" && path === "/lesson-types") {
      // Read settings, lesson types, and published expressions in a single D1
      // batch round-trip instead of two sequential waves.
      const wantsExpressions = Boolean(tutorOf(env).features?.expressions);
      let settings;
      let lessonTypes;
      let expressionRows = null;
      try {
        const batchResults = await env.DB.batch([
          env.DB.prepare(SETTINGS_SQL),
          env.DB.prepare(LESSON_TYPES_SQL),
          ...(wantsExpressions ? [env.DB.prepare(PUBLISHED_EXPRESSIONS_SQL)] : [])
        ]);
        settings = parseSettingsRows(env, batchResults[0]?.results);
        lessonTypes = batchResults[1]?.results ?? [];
        expressionRows = wantsExpressions ? (batchResults[2]?.results ?? []) : null;
      } catch (error) {
        if (!wantsExpressions || !/no such table/i.test(String(error?.message ?? error))) throw error;
        const [settingsRes, typesRes] = await env.DB.batch([
          env.DB.prepare(SETTINGS_SQL),
          env.DB.prepare(LESSON_TYPES_SQL)
        ]);
        settings = parseSettingsRows(env, settingsRes?.results);
        lessonTypes = typesRes?.results ?? [];
      }
      const openExpressions = expressionsOpenToStudents(env, settings);
      const weeklyExpression =
        wantsExpressions && openExpressions && expressionRows
          ? formatExpressionOfTheWeek(expressionRows, new Date(), homeZone())
          : null;
      return json(
        {
          lessonTypes,
          paymentMode: settings.paymentMode,
          postpay: settings.paymentMode === "postpay" && stripeReady(env),
          paymentReady: settings.paymentMode !== "postpay" || stripeReady(env),
          minimumNoticeHours: settings.minimumNoticeHours,
          bookingHorizonDays: settings.bookingHorizonDays,
          slotIntervalMinutes: settings.slotIntervalMinutes,
          lessonBufferMinutes: settings.lessonBufferMinutes,
          sameDayFeeCents: settings.sameDayChangeFeeCents,
          noShowFeeCents: settings.noShowFeeCents,
          contactWhatsapp: settings.contactWhatsapp,
          contactEmail: settings.contactEmail,
          portoAddress: settings.portoAddress,
          expressionsOpenToStudents: openExpressions,
          expressionOfTheWeek: weeklyExpression,
          homeworkOn: settings.homeworkOn
        },
        200,
        request,
        env
      );
    }
    if (request.method === "GET" && path === "/availability") return await handleAvailability(request, env, url);
    const shownTranslations = path.match(/^\/expressions\/([^/]+)\/translations$/);
    if (shownTranslations && request.method === "GET") return await handleShownTranslations(request, env, shownTranslations[1]);

    if (request.method === "POST" && path === "/stripe/webhook") return await handleStripeWebhook(request, env, ctx);

    if (request.method === "POST" && path === "/auth/register") return await handleRegister(request, env);
    if (request.method === "POST" && path === "/auth/login") return await handleLogin(request, env);
    if (request.method === "POST" && path === "/auth/google") return await handleGoogleSignIn(request, env);
    if (request.method === "POST" && path === "/auth/forgot") return await handleForgot(request, env, ctx);
    if (request.method === "POST" && path === "/auth/reset") return await handleReset(request, env);
    if (request.method === "POST" && path === "/auth/email-link") return await handleEmailLink(request, env, ctx);
    if (request.method === "POST" && path === "/auth/email-link/confirm") return await handleEmailLinkConfirm(request, env);
    if (request.method === "POST" && path === "/auth/logout") {
      const student = await currentStudent(request, env);
      if (!student) return json({ ok: true }, 200, request, env);
      const bearer = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
      await env.DB.prepare("INSERT OR IGNORE INTO revoked_sessions (token_hash, expires_at) VALUES (?, ?)")
        .bind(await sessionHash(bearer), Number(bearer.split(".")[1])).run();
      return json({ ok: true }, 200, request, env);
    }
    if (request.method === "GET" && (path === "/me" || path === "/student/me")) return await handleMe(request, env);
    if (request.method === "GET" && (path === "/student/statement" || path === "/me/statement")) {
      const student = await currentStudent(request, env);
      if (!student) return fail("Please sign in.", 401, request, env);
      return await handleStatementResponse(request, env, url, student);
    }
    if (path === "/student/calendar-feed" || path === "/me/calendar-feed") {
      if (request.method === "GET") return await handleGetCalendarFeed(request, env, url);
      if (request.method === "DELETE") return await handleRevokeCalendarFeed(request, env);
    }
    if (request.method === "POST" && (path === "/student/calendar-feed/rotate" || path === "/me/calendar-feed/rotate")) {
      return await handleRotateCalendarFeed(request, env, url);
    }
    if (path === "/waitlist" && request.method === "POST") {
      return await handleJoinWaitlist(request, env);
    }
    const deleteWaitlist = path.match(/^\/waitlist\/([^/]+)$/);
    if (deleteWaitlist && request.method === "DELETE") {
      return await handleDeleteWaitlist(request, env, url, decodeURIComponent(deleteWaitlist[1]));
    }
    if ((request.method === "GET" && (path === "/me/expressions" || path === "/me/expressions/paintings")) ||
        (request.method === "POST" && (path === "/me/expressions/pick" || PAINTING_PATH.test(path)))) {
      return await handleStudentExpressions(request, env, path);
    }
    const newTranslation = path.match(/^\/me\/expressions\/([^/]+)\/translations$/);
    if (newTranslation && request.method === "POST") return await handleNewTranslation(request, env, newTranslation[1]);
    if (path === "/me/recurring-rates" && ["GET", "POST"].includes(request.method)) {
      return await handleRecurringRates(request, env);
    }
    if (request.method === "POST" && path === "/me") return await handleUpdateMe(request, env);
    if (request.method === "POST" && path === "/me/email") return await handleRequestEmailChange(request, env, ctx);
    if (request.method === "POST" && path === "/me/email/confirm") return await handleConfirmEmailChange(request, env);
    if (request.method === "POST" && path === "/me/card/preview") return await handleCardBookingPreview(request, env);
    if (request.method === "POST" && path === "/me/card") return await handleStudentCard(request, env);
    if (request.method === "POST" && path === "/me/card/remove") return await handleRemoveStudentCard(request, env);
    if (path === "/me/homework" || /^\/(?:me|student)\/homework\/[^/]+(?:\/(?:submit|take-back))?$/.test(path)) {
      if (!(await loadSettings(env)).homeworkOn) return fail(`Homework isn’t available just now, so this can’t be opened or saved. Ask ${tutorOf(env).shortName} about it.`, 404, request, env);
      const student = await currentStudent(request, env);
      if (!student) return fail("Please sign in.", 401, request, env);
      const bearer = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
      const tokenHash = await sessionHash(bearer);
      const parts = path.split("/");
      const reply = await homeworkReply(request, env, async () => studentHomework(env, student, request.method, parts[3] ?? null,
        request.method === "POST" ? await readJson(request, 262144) : {}, parts[4] ?? "", tokenHash));
      const current = await currentStudent(request, env);
      if (!current || current.id !== student.id || current.session_version !== student.session_version) return fail("Please sign in again.", 401, request, env);
      // Marking has finished by the time a submission replies; tell Inês.
      if (reply.ok && request.method === "POST" && path.endsWith("/submit")) ctx.waitUntil(homeworkNotices(env, parts[3]));
      return reply;
    }

    // Preview before commit: a student is told which weeks are free, and
    // which are not, before anything is booked in their name.
    if (request.method === "POST" && path === "/bookings/series/preview") {
      return await handleSeriesPreview(request, env);
    }

    if (request.method === "POST" && path === "/bookings") return await handleCreate(request, env, ctx);

    const stopSeries = path.match(/^\/series\/([^/]+)\/stop$/);
    if (stopSeries && request.method === "POST") return await handleStopSeries(request, env, ctx, stopSeries[1]);

    const rescheduleSeries = path.match(/^\/series\/([^/]+)\/reschedule$/);
    if (rescheduleSeries && request.method === "POST") {
      return await handleRescheduleSeries(request, env, ctx, rescheduleSeries[1]);
    }

    const manage = path.match(/^\/bookings\/([^/]+)$/);
    if (manage && request.method === "GET") return await handleGetBooking(request, env, manage[1]);

    const reschedule = path.match(/^\/bookings\/([^/]+)\/reschedule$/);
    if (reschedule && request.method === "POST") return await handleReschedule(request, env, ctx, reschedule[1]);

    const cancel = path.match(/^\/bookings\/([^/]+)\/cancel$/);
    if (cancel && request.method === "POST") return await handleCancel(request, env, ctx, cancel[1]);

    const rebook = path.match(/^\/bookings\/([^/]+)\/rebook$/);
    if (rebook && request.method === "POST") return await handleRebook(request, env, ctx, rebook[1]);

    const lessonCard = path.match(/^\/bookings\/([^/]+)\/card$/);
    if (lessonCard && request.method === "POST") return await handleLessonCard(request, env, lessonCard[1]);

    const payment = path.match(/^\/bookings\/([^/]+)\/payment$/);
    if (payment && request.method === "POST") return await handlePaymentRecovery(request, env, payment[1]);

    if (path.startsWith("/admin/")) return await handleAdmin(request, env, ctx, url, path);

    return fail("Not found.", 404, request, env);
  } catch (error) {
    if (error?.status === 413) return fail("Request too large.", 413, request, env);
    console.error("booking-worker", error?.stack ?? String(error));
    return fail("Something went wrong handling that request.", 500, request, env);
  }
}

const worker = {
  async fetch(request, env, ctx) {
    // The tutor this request belongs to, and their own database and secrets.
    // Inês's requests keep the deploy's env exactly as it was. Everything the
    // request does, including work it leaves running, runs as that tutor's.
    const own = await envForTutor(env, tutorForRequest(request));
    return asTutor(own.TUTOR, () => answer(request, own, ctx));
  },

  /**
   * Nightly: pull every open-ended series forward so a student always has a run
   * of lessons in front of them and Inês's calendar is blocked that far ahead.
   *
   * Deliberately not done on a page view. Her calendar has to be right whether
   * or not anyone has opened the site, and a read path that quietly writes
   * bookings is the kind of thing that is impossible to reason about later.
   */
  async scheduled(event, env, ctx) {
    // Each tutor's sweeps run on their own database, one after another's start.
    for (const own of await everyTutor(env)) asTutor(own.TUTOR, () => sweep(event, own, ctx));
  }
};

const SWEEP_LEASE_MS = 6 * 60_000;
const NIGHTLY_LEASE_MS = 5 * 60_000;
const TOKEN_PRUNE_GRACE_MS = 2 * 3600000;
/** How long a student's profile is kept as it stood before a sort, for Undo. The privacy notice says so. */
const EARLIER_PROFILE_MS = 30 * 86400000;

/**
 * Lightweight D1 lease preventing overlapping cron fan-out when a slow sweep
 * outlasts the trigger interval. Released immediately in `finally`, and
 * self-healing after `ttlMs` if an isolate is terminated mid-sweep.
 */
export async function acquireSweepLease(env, name = "minute", ttlMs = SWEEP_LEASE_MS, now = new Date()) {
  const owner = crypto.randomUUID();
  const nowIso = now.toISOString();
  const leasedUntil = new Date(now.getTime() + ttlMs).toISOString();
  const claimed = await env.DB.prepare(
    `INSERT INTO sweep_leases (name, owner, leased_until) VALUES (?, ?, ?)
     ON CONFLICT(name) DO UPDATE SET owner = excluded.owner, leased_until = excluded.leased_until
     WHERE sweep_leases.leased_until <= ?`
  ).bind(name, owner, leasedUntil, nowIso).run();
  return (claimed?.meta?.changes ?? 0) > 0 ? owner : null;
}

export async function releaseSweepLease(env, name, owner) {
  if (!owner) return;
  await env.DB.prepare("DELETE FROM sweep_leases WHERE name = ? AND owner = ?")
    .bind(name, owner).run().catch(() => {});
}

/** Nightly cleanup of expired tokens, sessions, OAuth states, rate windows and earlier profiles. */
export async function pruneExpiredRows(env, now = new Date()) {
  const nowIso = now.toISOString();
  const tokenCutoff = new Date(now.getTime() - TOKEN_PRUNE_GRACE_MS).toISOString();
  await env.DB.batch([
    // A day after its start, any window (an hour at most) has closed.
    env.DB.prepare("DELETE FROM request_limits WHERE window < ?").bind(Math.floor(now.getTime() / 1000) - 86400),
    env.DB.prepare("DELETE FROM revoked_sessions WHERE expires_at < ?").bind(now.getTime()),
    env.DB.prepare("DELETE FROM sign_in_links WHERE expires_at < ?").bind(nowIso),
    env.DB.prepare("DELETE FROM password_resets WHERE created_at < ?").bind(tokenCutoff),
    env.DB.prepare("DELETE FROM email_changes WHERE created_at < ?").bind(tokenCutoff),
    env.DB.prepare("DELETE FROM google_calendar_oauth_states WHERE expires_at < ?").bind(nowIso),
    env.DB.prepare("DELETE FROM waitlist_entries WHERE expires_at <= ?").bind(nowIso),
    env.DB.prepare("DELETE FROM student_notes WHERE kind = 'profile' AND created_at < ?").bind(new Date(now.getTime() - EARLIER_PROFILE_MS).toISOString())
  ]);
}

async function runMinuteSweep(env) {
  const lease = await acquireSweepLease(env, "minute", SWEEP_LEASE_MS);
  if (!lease) return false;
  try {
    await Promise.allSettled([
      syncMissingCheckoutContacts(env).catch((error) => console.error("sync-checkout-contacts", String(error?.message ?? error))),
      chargeDueLessons(env).catch((error) => console.error("charge-due-lessons", String(error?.message ?? error))),
      chargeDueSameDayFees(env).catch((error) => console.error("charge-due-same-day-fees", String(error?.message ?? error))),
      retryPaymentRecovery(env).catch((error) => console.error("retry-payment-recovery", String(error?.message ?? error))),
      retryRefunds(env).catch((error) => console.error("retry-refunds", String(error?.message ?? error))),
      resendFailedEmails(env).catch((error) => console.error("resend-failed-emails", String(error?.message ?? error))),
      syncPendingMeetings(env, row => notifyMeetingReady(env, row), { leadHours: REMINDER_LEAD_HOURS, quietHours: REMINDER_QUIET_HOURS })
        .catch((error) => console.error("sync-pending-meetings", String(error?.message ?? error))),
      sendLessonReminders(env).catch((error) => console.error("send-lesson-reminders", String(error?.message ?? error))),
      sendUnpaidFollowups(env).catch((error) => console.error("unpaid-followups", String(error?.message ?? error))),
      notifyWaitlist(env).catch((error) => console.error("waitlist-notify", String(error?.message ?? error))),
      sendMorningBriefing(env).catch((error) => console.error("morning-briefing", String(error?.message ?? error))),
      sendMondayDigest(env).catch((error) => console.error("monday-digest", String(error?.message ?? error))),
      // Homework whose marking was interrupted, or whose notice failed to send.
      homeworkNotices(env).catch((error) => console.error("homework-notices", String(error?.message ?? error))),
      releaseExpiredHolds(env).catch((error) => console.error("release-holds", String(error?.message ?? error)))
    ]);
    return true;
  } finally {
    await releaseSweepLease(env, "minute", lease);
  }
}

async function runNightlySweep(env) {
  const lease = await acquireSweepLease(env, "nightly", NIGHTLY_LEASE_MS);
  if (!lease) return false;
  try {
    await Promise.allSettled([
      topUpOpenSeries(env).catch((error) => console.error("top-up-series", String(error?.message ?? error))),
      pruneExpiredRows(env).catch((error) => console.error("prune-expired-rows", String(error?.message ?? error)))
    ]);
    return true;
  } finally {
    await releaseSweepLease(env, "nightly", lease);
  }
}

/** One tutor's share of the 5-minute and nightly work. */
function sweep(event, env, ctx) {
  ctx.waitUntil(runMinuteSweep(env));

  // The account has a finite trigger allowance. One 5-minute trigger owns
  // prompt money work, and only its 03:10 UTC tick runs the larger nightly
  // calendar extension and expired-token pruning queries under their own lease.
  const scheduledAt = new Date(event?.scheduledTime ?? Date.now());
  if (!event?.cron || (scheduledAt.getUTCHours() === 3 && scheduledAt.getUTCMinutes() === 10)) {
    ctx.waitUntil(runNightlySweep(env));
  }
}

/**
 * Charge only once the lesson's no-show window has closed, NO_SHOW_WINDOW_HOURS
 * elapsed hours after its scheduled end (none since 2 November 2026: the
 * lesson's end): until then Inês may still record a no-show, which changes the
 * amount. All instants are stored in UTC after being resolved from Porto
 * wall-clock time, so a 17:00–18:00 lesson is due at 18:00 Porto time across
 * both winter and summer time, on the first 5-minute sweep after it.
 *
 * A decline is a fact of card networks, not an exception: the lesson stays
 * confirmed, the student gets a pay-now link, Inês gets a note, and the row
 * is marked 'payment_due' so it is never charged twice.
 */
export async function chargeDueLessons(env, now = new Date()) {
  const settings = await loadSettings(env);
  if (settings.paymentMode !== "postpay" || !stripeReady(env)) return;

  const nowIso = now.toISOString();
  // A teacher request can have read a card just before its owner removed it.
  // Repair any old stale rows, then independently check consent in the charge
  // claim below so a concurrent insert cannot slip between these statements.
  const currentStandingCard = `EXISTS (SELECT 1 FROM students card_owner
    WHERE card_owner.id = bookings.student_id AND ${standingCardSql("card_owner")})`;
  await env.DB.prepare(
    `UPDATE bookings SET payment_status = 'not_required', payment_consent_at = NULL, payment_consent_version = NULL, updated_at = ?
     WHERE added_by_teacher = 1 AND status = 'confirmed' AND payment_status = 'scheduled'
       AND payment_consent_version = ? AND NOT ${currentStandingCard}`
  ).bind(nowIso, STUDENT_CARD_CONSENT_VERSION).run();
  // Lessons that ended at or before this have a closed no-show window.
  const endedBy = new Date(now.getTime() - NO_SHOW_WINDOW_HOURS * 3600000).toISOString();
  const staleProcessing = new Date(now.getTime() - 10 * 60000).toISOString();
  const retryCutoff = new Date(now.getTime() - 23 * 3600000).toISOString();
  const unresolved = await env.DB.prepare("SELECT COUNT(*) AS count FROM bookings WHERE payment_status = 'processing' AND (charge_started_at IS NULL OR charge_started_at < ?)").bind(retryCutoff).first();
  if (unresolved?.count) console.warn("payment-manual-reconciliation-required", "lesson", unresolved.count);
  const { results } = await env.DB.prepare(
    `SELECT * FROM bookings
     WHERE status = 'confirmed' AND ends_at <= ?
       AND NOT EXISTS (SELECT 1 FROM booking_refunds WHERE booking_id = bookings.id AND status = 'pending')
       AND (payment_status = 'scheduled' OR (payment_status = 'processing' AND updated_at < ? AND charge_started_at >= ?))
     ORDER BY ends_at LIMIT 50`
  )
    .bind(endedBy, staleProcessing, retryCutoff)
    .all();

  for (const row of results ?? []) {
    try {
      // Claims the charge before reading the no-show flag. The admin route can
      // only change that flag while payment_status is still scheduled, so the
      // full-price/no-show decision cannot race the PaymentIntent.
      const claimed = await env.DB.prepare(
        `UPDATE bookings SET payment_status = 'processing', updated_at = ?, charge_started_at = COALESCE(charge_started_at, ?)
         WHERE id = ? AND status = 'confirmed' AND ends_at <= ?
           AND NOT EXISTS (SELECT 1 FROM booking_refunds WHERE booking_id = bookings.id AND status = 'pending')
           AND (payment_status = 'processing' OR added_by_teacher != 1
             OR COALESCE(payment_consent_version, '') != '${STUDENT_CARD_CONSENT_VERSION}' OR ${currentStandingCard})
           AND (payment_status = 'scheduled' OR (payment_status = 'processing' AND updated_at < ? AND charge_started_at >= ?))`
      )
        .bind(nowIso, nowIso, row.id, endedBy, staleProcessing, new Date(now.getTime() - 23 * 3600000).toISOString())
        .run();
      if ((claimed?.meta?.changes ?? 0) === 0) continue;

      const due = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(row.id).first();
      const student = await env.DB.prepare("SELECT * FROM students WHERE id = ?").bind(row.student_id).first();
      const lessonType = await env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?")
        .bind(row.lesson_type_id)
        .first();
      if (!due || !student || !lessonType) continue;

      const { noShow, amountCents: plannedAmount, purpose } = lessonChargePlan(due, lessonType, settings);
      const candidate = {
        bookingId: due.id, purpose, customer: student.stripe_customer_id,
        paymentMethod: student.stripe_payment_method, amountCents: plannedAmount,
        description: `${noShow ? "No-show fee" : lessonName(lessonType)} · ${due.reference}`,
        metadata: { booking_reference: due.reference, charge_reason: noShow ? "no_show" : "lesson" }
      };
      await env.DB.prepare("UPDATE bookings SET charge_request = COALESCE(charge_request, ?) WHERE id = ?").bind(JSON.stringify(candidate), due.id).run();
      const storedRequest = await env.DB.prepare("SELECT charge_request FROM bookings WHERE id = ?").bind(due.id).first();
      const chargeRequest = JSON.parse(storedRequest.charge_request);
      const amountCents = chargeRequest.amountCents;
      if (await settleZeroPayment(env, { row: { ...due, charge_request: storedRequest.charge_request }, amountCents, purpose })) continue;

      if (chargeRequest.customer && chargeRequest.paymentMethod) {
        try {
          const intent = await chargeSavedCard(env, chargeRequest);

          await env.DB.prepare(
            `UPDATE bookings SET payment_status = 'paid', stripe_payment_intent = ?, charged_cents = ?, updated_at = ?
             WHERE id = ? AND payment_status = 'processing'`
          )
            .bind(intent.id ?? null, amountCents, new Date().toISOString(), due.id)
            .run();

          await notifyLessonCharged(env, { row: due, lessonType, amountCents, noShow });
          continue;
        } catch (error) {
          console.error("auto-charge", due.reference, String(error?.message ?? error));
          if (stripeProblemIsRetryable(error)) {
            // Leave the claim in `processing`. The stale-claim sweep retries
            // the same idempotency key, so an ambiguous network result can
            // never turn into a second, hosted payment.
            continue;
          }
        }
      }

      await env.DB.prepare(
        "UPDATE bookings SET payment_status = 'payment_due', stripe_session_id = NULL, charged_cents = ?, updated_at = ? WHERE id = ?"
      )
        .bind(amountCents, new Date().toISOString(), due.id)
        .run();
      await notifyPaymentDue(env, {
        row: { ...due, stripe_session_id: null },
        lessonType,
        amountCents,
        purpose: noShow ? "no-show" : "lesson"
      });
    } catch (error) {
      console.error("charge-due", row.reference, String(error?.message ?? error));
    }
  }
}

/** Pure money decision shared with tests; the database claim happens first. */
export function lessonChargePlan(row, lessonType, settings) {
  const noShow = row.attendance_status === "no_show";
  return {
    noShow,
    amountCents: noShow ? bookingNoShowFeeCents(row, settings) : (row.amount_cents ?? lessonType.price_cents),
    purpose: noShow ? "no-show" : "lesson"
  };
}

export function noShowProblem(row, now = new Date()) {
  if (row.status !== "confirmed") return "Only a confirmed lesson can be marked as a no-show.";
  if (row.payment_status !== "scheduled") {
    return "That lesson’s payment has already started, so its attendance can no longer be changed.";
  }
  if (now < new Date(row.starts_at)) return "Wait until the lesson starts before marking a no-show.";
  // The lesson's charge waits for this window, so the two never overlap.
  if (now.getTime() >= Date.parse(row.ends_at) + NO_SHOW_WINDOW_HOURS * 3600000) {
    if (!NO_SHOW_WINDOW_HOURS) return "Attendance can be changed until the lesson ends, and it has ended.";
    const span = NO_SHOW_WINDOW_HOURS === 1 ? "an hour" : `${NO_SHOW_WINDOW_HOURS} hours`;
    return `Attendance can be changed until ${span} after the lesson ends, and that time has passed.`;
  }
  return "";
}

/** Attempt the one same-day action fee recorded on a booking. */
async function chargeOneSameDayFee(env, bookingId, now = new Date()) {
  const settings = await loadSettings(env);
  if (settings.paymentMode !== "postpay" || !stripeReady(env)) return "not_ready";

  const nowIso = now.toISOString();
  const staleProcessing = new Date(now.getTime() - 10 * 60000).toISOString();
  const claimed = await env.DB.prepare(
    `UPDATE bookings SET same_day_fee_status = 'processing', updated_at = ?, same_day_fee_started_at = COALESCE(same_day_fee_started_at, ?)
     WHERE id = ? AND (same_day_fee_status = 'scheduled'
       OR (same_day_fee_status = 'processing' AND updated_at < ? AND same_day_fee_started_at >= ?))`
  )
    .bind(nowIso, nowIso, bookingId, staleProcessing, new Date(now.getTime() - 23 * 3600000).toISOString())
    .run();
  if ((claimed?.meta?.changes ?? 0) === 0) return "unchanged";

  const row = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(bookingId).first();
  const student = row
    ? await env.DB.prepare("SELECT * FROM students WHERE id = ?").bind(row.student_id).first()
    : null;
  const lessonType = row
    ? await env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?").bind(row.lesson_type_id).first()
    : null;
  if (!row || !student || !lessonType) return "missing";

  const candidate = {
    bookingId: row.id, purpose: "same-day-fee", customer: student.stripe_customer_id,
    paymentMethod: student.stripe_payment_method,
    amountCents: row.same_day_fee_cents ?? bookingSameDayFeeCents(row, settings),
    description: `Late lesson change fee · ${row.reference}`,
    metadata: { booking_reference: row.reference, charge_reason: "same_day_change" }
  };
  await env.DB.prepare("UPDATE bookings SET same_day_fee_request = COALESCE(same_day_fee_request, ?) WHERE id = ?").bind(JSON.stringify(candidate), row.id).run();
  const storedRequest = await env.DB.prepare("SELECT same_day_fee_request FROM bookings WHERE id = ?").bind(row.id).first();
  const chargeRequest = JSON.parse(storedRequest.same_day_fee_request);
  const amountCents = chargeRequest.amountCents;
  if (await settleZeroPayment(env, { row: { ...row, same_day_fee_request: storedRequest.same_day_fee_request }, amountCents, purpose: "same-day-fee" })) return "not_required";
  try {
    if (!chargeRequest.customer || !chargeRequest.paymentMethod) {
      const error = new Error("No saved card");
      error.stripeStatus = 400; // This immutable request never reached Stripe.
      throw error;
    }
    const intent = await chargeSavedCard(env, chargeRequest);
    await env.DB.prepare(
      `UPDATE bookings SET same_day_fee_status = 'paid', same_day_fee_payment_intent = ?, updated_at = ?
       WHERE id = ? AND same_day_fee_status = 'processing'`
    )
      .bind(intent.id ?? null, new Date().toISOString(), row.id)
      .run();
    await notifySameDayFeeCharged(env, { row, lessonType, amountCents });
    return "paid";
  } catch (error) {
    console.error("same-day-charge", row.reference, String(error?.message ?? error));
    if (stripeProblemIsRetryable(error)) return "retrying";
    await env.DB.prepare("UPDATE bookings SET same_day_fee_status = 'payment_due', same_day_fee_session_id = NULL, updated_at = ? WHERE id = ?")
      .bind(new Date().toISOString(), row.id)
      .run();
    await notifyPaymentDue(env, { row, lessonType, amountCents, purpose: "same-day-fee" });
    return "payment_due";
  }
}

export async function chargeDueSameDayFees(env, now = new Date()) {
  const staleProcessing = new Date(now.getTime() - 10 * 60000).toISOString();
  const retryCutoff = new Date(now.getTime() - 23 * 3600000).toISOString();
  const unresolved = await env.DB.prepare("SELECT COUNT(*) AS count FROM bookings WHERE same_day_fee_status = 'processing' AND (same_day_fee_started_at IS NULL OR same_day_fee_started_at < ?)").bind(retryCutoff).first();
  if (unresolved?.count) console.warn("payment-manual-reconciliation-required", "same-day-fee", unresolved.count);
  const { results } = await env.DB.prepare(
    `SELECT id FROM bookings
     WHERE same_day_fee_status = 'scheduled'
        OR (same_day_fee_status = 'processing' AND updated_at < ? AND same_day_fee_started_at >= ?)
     ORDER BY updated_at LIMIT 50`
  )
    .bind(staleProcessing, retryCutoff)
    .all();
  for (const row of results ?? []) {
    try {
      await chargeOneSameDayFee(env, row.id, now);
    } catch (error) {
      console.error("same-day-fee-sweep", row.id, String(error?.message ?? error));
    }
  }
}

/**
 * The student's NIF for the fiscal document, or "" for none. Read at payment
 * time, so the document carries the NIF the student had then.
 */
async function studentNif(env, studentId) {
  if (!studentId) return "";
  const student = await env.DB.prepare("SELECT nif FROM students WHERE id = ?").bind(studentId).first();
  return student?.nif ?? "";
}

/** Their NIF and where they live, read together at payment time for the receipt reminder. */
async function studentTax(env, studentId) {
  if (!studentId) return { nif: "", residence: "" };
  const student = await env.DB.prepare("SELECT nif, residence_country FROM students WHERE id = ?").bind(studentId).first();
  return { nif: student?.nif ?? "", residence: student?.residence_country ?? "" };
}


async function notifyLessonCharged(env, { row, lessonType, amountCents, noShow = false, missingOnly = false, keySuffix = "" }) {
  const settings = await loadSettings(env);
  const teacherEmail = env.TEACHER_EMAIL || settings.teacherEmail;
  return notifyPaid(env, { row, lessonType, settings, teacherEmail, amountCents, item: noShow ? "no-show" : "lesson", missingOnly,
    student: { kind: "student_lesson_charged", dedupeKey: `charged:${row.id}${keySuffix}` },
    teacher: { kind: "teacher_lesson_charged", dedupeKey: `charged-teacher:${row.id}${keySuffix}` } });
}

async function notifySameDayFeeCharged(env, { row, lessonType, amountCents, missingOnly = false }) {
  const settings = await loadSettings(env);
  const teacherEmail = env.TEACHER_EMAIL || settings.teacherEmail;
  return notifyPaid(env, { row, lessonType, settings, teacherEmail, amountCents, item: "fee", missingOnly,
    student: { kind: "student_same_day_fee_paid", dedupeKey: `same-day-paid:${row.id}` },
    teacher: { kind: "teacher_same_day_fee_paid", dedupeKey: `same-day-paid-teacher:${row.id}` } });
}

/**
 * A charge that went through: the student's receipt and Inês's reminder to
 * issue its fiscal document, which goes even while her other copies are
 * paused. A fee is a payment like any other, so it gets the same reminder.
 */
async function notifyPaid(env, { row, lessonType, settings, teacherEmail, amountCents, item, student, teacher, missingOnly = false }) {
  const missing = async key => !await env.DB.prepare("SELECT 1 AS present FROM email_log WHERE dedupe_key = ?").bind(key).first();
  const studentOwed = !missingOnly || await missing(student.dedupeKey);
  const teacherOwed = teacherEmail && (!missingOnly || await missing(teacher.dedupeKey));
  if (!studentOwed && !teacherOwed) return [];
  const start = new Date(row.starts_at);
  const amount = formatEuros(amountCents);
  const { nif, residence } = await studentTax(env, row.student_id);
  const sends = [];
  if (studentOwed) {
    const receipt = paymentReceipt({ tutor: tutorOf(env),
      first: row.student_name.split(" ")[0], item, amount, lesson: lessonLine(lessonType), lessonName: lessonName(lessonType),
      shortWhen: formatShort(start, lessonZone(row)), reference: row.reference, nif, noticeHours: bookingNoticeHours(row, settings)
    });
    sends.push(deliver(env, {
      to: row.student_email, subject: receipt.subject, ...student, bookingId: row.id,
      replyTo: settings.replyToEmail || teacherEmail || undefined, content: receipt.content
    }));
  }
  if (teacherOwed) {
    const received = paymentReceivedTeacher({ tutor: tutorOf(env),
      studentName: row.student_name, item, amount, lessonName: lessonName(lessonType), longWhen: formatInZone(start, homeZone()),
      shortWhen: formatShort(start, homeZone()), reference: row.reference, nif, noticeHours: bookingNoticeHours(row, settings),
      // The VAT her receipt takes, from where the lesson was and where the
      // student says they live (28 November 2026).
      online: row.location === "online", livesIn: countryName(residence), vat: receiptVat(row.location, residence)
    });
    sends.push(deliver(env, {
      to: teacherEmail, subject: received.subject, ...teacher, bookingId: row.id, replyTo: row.student_email, content: received.content
    }));
  }
  return Promise.allSettled(sends);
}

/** A captured €0 obligation needs neither a provider payment nor a receipt. */
async function settleZeroPayment(env, { row, amountCents, purpose }) {
  if (amountCents !== 0) return false;
  const fee = purpose === "same-day-fee";
  const request = fee ? row.same_day_fee_request : row.charge_request;
  // A positive immutable request must survive even if the fee setting or a
  // mutable booking amount has since become zero.
  if (request && JSON.parse(request).amountCents !== 0) throw new Error("The captured payment amount changed. Please refresh.");
  const now = new Date().toISOString();
  if (fee) {
    await env.DB.prepare(
      `UPDATE bookings SET same_day_fee_status = 'not_required', same_day_fee_cents = 0,
         same_day_fee_started_at = NULL, same_day_fee_request = NULL, same_day_fee_session_id = NULL,
         same_day_change = 0, updated_at = ?
       WHERE id = ? AND same_day_fee_status = ? AND same_day_fee_status IN ('scheduled', 'processing', 'payment_due')
         AND same_day_fee_payment_intent IS NULL AND same_day_fee_cents IS ?
         AND same_day_fee_request IS ? AND same_day_fee_session_id IS ?`
    ).bind(now, row.id, row.same_day_fee_status, row.same_day_fee_cents, request, row.same_day_fee_session_id).run();
  } else {
    // A waived no-show took nothing, but its booked price stays for the record.
    const noShow = purpose === "no-show" ? 1 : 0;
    await env.DB.prepare(
      `UPDATE bookings SET payment_status = '${FREE}', amount_cents = CASE WHEN ? = 1 THEN amount_cents ELSE 0 END,
         charged_cents = CASE WHEN ? = 1 THEN 0 ELSE NULL END,
         charge_started_at = NULL, charge_request = NULL, stripe_session_id = NULL,
         payment_consent_at = NULL, payment_consent_version = NULL, updated_at = ?
       WHERE id = ? AND payment_status = ? AND payment_status IN ('scheduled', 'processing', 'payment_due')
         AND stripe_payment_intent IS NULL AND amount_cents IS ? AND charged_cents IS ?
         AND charge_request IS ? AND stripe_session_id IS ?`
    ).bind(noShow, noShow, now, row.id, row.payment_status, row.amount_cents, row.charged_cents, request, row.stripe_session_id).run();
  }
  // A concurrent winner must not make this stale €0 request contact Stripe.
  return true;
}

async function recoverySession(env, { row, lessonType, amountCents, purpose }) {
  if ((amountCents ?? lessonType.price_cents) === 0) throw new Error("This payment has nothing to pay. Please refresh.");
  const fee = purpose === "same-day-fee";
  const column = fee ? "same_day_fee_session_id" : "stripe_session_id";
  const statusColumn = fee ? "same_day_fee_status" : "payment_status";
  const previousId = row[column] ?? null;
  if (previousId) {
    const previous = await retrieveCheckoutSession(env, previousId);
    if (previous.status === "open" && previous.url) return previous;
    // Complete/pending/unknown is never permission to create a second charge.
    if (previous.status !== "expired") throw new Error("This payment is being confirmed. Please refresh shortly.");
  }
  const student = await env.DB.prepare("SELECT stripe_customer_id FROM students WHERE id = ?").bind(row.student_id).first();
  const session = await createCheckoutSession(env, {
    booking: row, lessonType, customerEmail: row.student_email,
    customer: student?.stripe_customer_id ?? null, forceHosted: true,
    checkoutPurpose: `${purpose}-due`, amountCents,
    recoveryGeneration: previousId ?? "",
    productName: fee ? "Late lesson change fee" : purpose === "no-show" ? "Lesson no-show fee" : lessonName(lessonType),
    productDescription: `${row.reference} · ${tutorOf(env).brand}`,
    successUrl: siteUrl(env, "/book/?view=lessons&paid=1"),
    cancelUrl: studentManageUrl(env, await createManageToken(row.id, env.BOOKING_TOKEN_SECRET))
  });
  if (!session.id || !session.url) throw new Error("The secure payment link is not ready. Please try again shortly.");
  await env.DB.prepare(`UPDATE bookings SET ${column} = ? WHERE id = ? AND ${statusColumn} = 'payment_due' AND ${column} IS ?`)
    .bind(session.id, row.id, previousId).run();
  const stored = await env.DB.prepare(`SELECT ${column} AS session, ${statusColumn} AS status FROM bookings WHERE id = ?`).bind(row.id).first();
  if (stored?.session !== session.id || stored?.status !== "payment_due") throw new Error("This payment changed. Please refresh shortly.");
  return session;
}

async function handlePaymentRecovery(request, env, token) {
  const row = await getBookingByToken(env, token);
  if (!row) return fail("That booking link is not valid.", 404, request, env);
  if (!stripeReady(env) || (await loadSettings(env)).paymentMode !== "postpay") return fail("Card payments are not available yet.", 503, request, env);
  if (!await takeRateLimit(env, `recovery:${row.id}`, 8)) return fail("Please wait 15 minutes before trying again.", 429, request, env);
  const body = await readJson(request);
  if (!["lesson", "same-day-fee"].includes(body.purpose)) return fail("Choose the payment to settle.", 400, request, env);
  const fee = body.purpose === "same-day-fee";
  if ((fee ? row.same_day_fee_status : row.payment_status) !== "payment_due") return fail("This payment is not outstanding. Please refresh.", 409, request, env);
  const lessonType = await env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?").bind(row.lesson_type_id).first();
  try {
    const amountCents = fee ? row.same_day_fee_cents : row.charged_cents ?? row.amount_cents;
    const purpose = fee ? "same-day-fee" : row.attendance_status === "no_show" ? "no-show" : "lesson";
    if (await settleZeroPayment(env, { row, amountCents, purpose })) return fail("This payment is not outstanding. Please refresh.", 409, request, env);
    const session = await recoverySession(env, { row, lessonType, amountCents, purpose });
    return json({ url: session.url }, 200, request, env);
  } catch {
    return fail("The secure payment link is not ready. Please refresh and try again shortly.", 503, request, env);
  }
}

async function notifyPaymentDue(env, { row, lessonType, amountCents, purpose = "lesson" }) {
  if (await settleZeroPayment(env, { row, amountCents, purpose })) return;
  const settings = await loadSettings(env);
  const teacherEmail = env.TEACHER_EMAIL || settings.teacherEmail;
  const start = new Date(row.starts_at);
  const amount = formatEuros(amountCents);
  const isSameDayFee = purpose === "same-day-fee";
  const isNoShow = purpose === "no-show";

  let payUrl = "";
  try {
    await recoverySession(env, { row, lessonType, amountCents, purpose });
    // The email opens a durable booking page, not an expiring Stripe URL.
    payUrl = studentManageUrl(env, await createManageToken(row.id, env.BOOKING_TOKEN_SECRET));
  } catch (error) {
    console.error("payment-due-link", row.reference, String(error?.message ?? error));
  }

  // Retry creation on the next scheduled sweep. Do not spend the notification's
  // dedupe key on an email which promises a secure button but has no payment link.
  if (!payUrl) return;

  const { subject, content } = paymentFailed({ tutor: tutorOf(env),
    first: row.student_name.split(" ")[0], item: isSameDayFee ? "fee" : isNoShow ? "no-show" : "lesson", amount,
    lesson: lessonLine(lessonType), lessonName: lessonName(lessonType), shortWhen: formatShort(start, lessonZone(row)),
    reference: row.reference, payUrl
  });
  await deliver(env, {
    to: row.student_email,
    subject,
    kind: isSameDayFee ? "student_same_day_fee_due" : "student_payment_due",
    bookingId: row.id,
    dedupeKey: `payment-due:${purpose}:${row.id}`,
    replyTo: settings.replyToEmail || teacherEmail || undefined,
    content
  });
  // Inês is no longer emailed (16 October 2026, Dan): the declined payment is
  // a card in her Needs you until it is paid (`cardDeclined` on GET /admin/students).
}

/** Repair payment links, then recover exact notices for their current obligation. */
export async function retryPaymentRecovery(env) {
  const settings = await loadSettings(env);
  if (settings.paymentMode === "postpay" && stripeReady(env)) {
    const { results } = await env.DB.prepare(`WITH outstanding AS (
        SELECT b.*, CASE WHEN attendance_status = 'no_show' THEN 'no-show' ELSE 'lesson' END AS purpose,
          COALESCE(charged_cents, amount_cents) AS captured_amount,
          ${studentEmailableSql("b")} AS can_notify
        FROM bookings b), repair AS (
        SELECT *, (payment_status = 'payment_due' AND (stripe_session_id IS NULL
            OR (can_notify AND captured_amount > 0
              AND (charge_request IS NULL OR CASE WHEN json_valid(charge_request)
                THEN json_extract(charge_request, '$.amountCents') = captured_amount
                  AND json_extract(charge_request, '$.purpose') = purpose ELSE 0 END)
              AND NOT EXISTS (SELECT 1 FROM email_log WHERE dedupe_key = 'payment-due:' || purpose || ':' || outstanding.id)))) AS repair_lesson,
          (same_day_fee_status = 'payment_due' AND (same_day_fee_session_id IS NULL
            OR (can_notify AND same_day_fee_cents > 0
              AND (same_day_fee_request IS NULL OR CASE WHEN json_valid(same_day_fee_request)
                THEN json_extract(same_day_fee_request, '$.amountCents') = same_day_fee_cents
                  AND json_extract(same_day_fee_request, '$.purpose') = 'same-day-fee' ELSE 0 END)
              AND NOT EXISTS (SELECT 1 FROM email_log WHERE dedupe_key = 'payment-due:same-day-fee:' || outstanding.id)))) AS repair_fee
        FROM outstanding)
      SELECT * FROM repair WHERE repair_lesson OR repair_fee ORDER BY updated_at LIMIT 20`).all();
    for (const row of results ?? []) {
      try {
        const lessonType = await env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?").bind(row.lesson_type_id).first();
        if (!lessonType) continue;
        if (row.repair_lesson) {
          try {
            await notifyPaymentDue(env, { row, lessonType, amountCents: row.charged_cents ?? row.amount_cents,
              purpose: row.attendance_status === "no_show" ? "no-show" : "lesson" });
          } catch (error) {
            console.error("payment-recovery-lesson", row.reference ?? row.id, String(error?.message ?? error));
          }
        }
        if (row.repair_fee) {
          try {
            await notifyPaymentDue(env, { row, lessonType, amountCents: row.same_day_fee_cents, purpose: "same-day-fee" });
          } catch (error) {
            console.error("payment-recovery-fee", row.reference ?? row.id, String(error?.message ?? error));
          }
        }
      } catch (error) {
        console.error("payment-recovery-row", row.reference ?? row.id, String(error?.message ?? error));
      }
    }
  }

  // Settlement can commit before either notification reaches email_log. An
  // absent key proves no provider attempt was made: deliver logs before send.
  // Existing rows, including ambiguous legacy rows, always keep their original
  // payload and are handled by the exact-request retry below.
  const teacherEmail = env.TEACHER_EMAIL || settings.teacherEmail || "";
  const { results: missingReceipts } = await env.DB.prepare(`WITH receipts AS (
      SELECT b.*, CASE WHEN attendance_status = 'no_show' THEN 'no-show' ELSE 'lesson' END AS purpose,
        'charged:' || id AS student_key, 'charged-teacher:' || id AS teacher_key,
        charged_cents AS captured_amount, charge_request AS captured_request
      FROM bookings b WHERE payment_status = 'paid' AND stripe_payment_intent IS NOT NULL AND charged_cents > 0
      UNION ALL
      SELECT b.*, 'same-day-fee' AS purpose,
        'same-day-paid:' || id AS student_key, 'same-day-paid-teacher:' || id AS teacher_key,
        same_day_fee_cents AS captured_amount, same_day_fee_request AS captured_request
      FROM bookings b WHERE same_day_fee_status = 'paid' AND same_day_fee_payment_intent IS NOT NULL AND same_day_fee_cents > 0)
    SELECT * FROM receipts b
    WHERE (captured_request IS NULL OR CASE WHEN json_valid(captured_request)
        THEN json_extract(captured_request, '$.amountCents') = captured_amount
          AND json_extract(captured_request, '$.purpose') = purpose ELSE 0 END)
      AND ((${studentEmailableSql("b")}
          AND NOT EXISTS (SELECT 1 FROM email_log WHERE dedupe_key = b.student_key))
        OR (? != '' AND NOT EXISTS (SELECT 1 FROM email_log WHERE dedupe_key = b.teacher_key)))
    ORDER BY updated_at LIMIT 25`).bind(teacherEmail).all();
  for (const row of missingReceipts ?? []) {
    try {
      const lessonType = await env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?").bind(row.lesson_type_id).first();
      if (!lessonType) continue;
      if (row.purpose === "same-day-fee") {
        await notifySameDayFeeCharged(env, { row, lessonType, amountCents: row.captured_amount, missingOnly: true });
      } else {
        await notifyLessonCharged(env, { row, lessonType, amountCents: row.captured_amount, noShow: row.purpose === "no-show", missingOnly: true });
      }
    } catch (error) { console.error("payment-email-first-attempt", row.reference, String(error?.message ?? error)); }
  }

  // Saving a Checkout session is not proof that its email arrived. Neither is
  // a successful charge proof that its receipt/fiscal reminder arrived. Their
  // saved payloads recover independently of Stripe and ordinary teacher copies.
  const now = new Date().toISOString();
  const cutoff = new Date(Date.now() - 23 * 3600000).toISOString();
  const failedBefore = new Date(Date.now() - 5 * 60000).toISOString();
  const { results: notices } = await env.DB.prepare(`WITH payment AS (
      SELECT b.*, CASE WHEN attendance_status = 'no_show' THEN 'no-show' ELSE 'lesson' END AS purpose,
        COALESCE(charged_cents, amount_cents) AS captured_amount FROM bookings b)
    SELECT e.dedupe_key FROM email_log e JOIN payment b ON b.id = e.booking_id
    WHERE (
        (e.status = 'failed' AND ((e.next_retry_at IS NOT NULL AND e.next_retry_at <= ?4) OR (e.next_retry_at IS NULL AND e.created_at < ?1)))
        OR e.status = 'pending'
      )
      AND e.attempts < ${EMAIL_MAX_ATTEMPTS}
      AND e.request_json IS NOT NULL AND e.created_at > ?2
      AND (e.first_attempt_at IS NULL OR e.first_attempt_at > ?3)
      AND (e.send_claim_until IS NULL OR e.send_claim_until <= ?4)
      AND (
        (b.captured_amount > 0
          AND (b.charge_request IS NULL OR CASE WHEN json_valid(b.charge_request)
            THEN json_extract(b.charge_request, '$.amountCents') = b.captured_amount
              AND json_extract(b.charge_request, '$.purpose') = b.purpose ELSE 0 END)
          AND ((e.kind = 'student_payment_due' AND b.payment_status = 'payment_due'
              AND e.dedupe_key = 'payment-due:' || b.purpose || ':' || b.id)
            OR (b.payment_status = 'paid' AND b.charged_cents > 0 AND b.stripe_payment_intent IS NOT NULL
              AND ((e.kind = 'student_lesson_charged' AND e.dedupe_key = 'charged:' || b.id)
                OR (e.kind = 'teacher_lesson_charged' AND e.dedupe_key = 'charged-teacher:' || b.id)))))
        OR (b.same_day_fee_cents > 0
          AND (b.same_day_fee_request IS NULL OR CASE WHEN json_valid(b.same_day_fee_request)
            THEN json_extract(b.same_day_fee_request, '$.amountCents') = b.same_day_fee_cents
              AND json_extract(b.same_day_fee_request, '$.purpose') = 'same-day-fee' ELSE 0 END)
          AND ((e.kind = 'student_same_day_fee_due' AND b.same_day_fee_status = 'payment_due'
              AND e.dedupe_key = 'payment-due:same-day-fee:' || b.id)
            OR (b.same_day_fee_status = 'paid' AND b.same_day_fee_payment_intent IS NOT NULL
              AND ((e.kind = 'student_same_day_fee_paid' AND e.dedupe_key = 'same-day-paid:' || b.id)
                OR (e.kind = 'teacher_same_day_fee_paid' AND e.dedupe_key = 'same-day-paid-teacher:' || b.id)))))
      )
      AND ((e.kind LIKE 'student_%' AND e.recipient = b.student_email AND ${studentEmailableSql("b")})
        OR (e.kind LIKE 'teacher_%' AND e.recipient = ?5))
    ORDER BY COALESCE(e.next_retry_at, e.created_at) LIMIT 25`)
    .bind(failedBefore, cutoff, cutoff, now, env.TEACHER_EMAIL || settings.teacherEmail || "").all();
  for (const notice of notices ?? []) {
    try { await retryEmail(env, notice.dedupe_key); }
    catch (error) { console.error("payment-email-retry", notice.dedupe_key, String(error?.message ?? error)); }
  }
}

/**
 * Automated one-shot 3-day unpaid-lesson follow-up email.
 * Fires 72h after a failed postpay charge (and within 10 days so ancient rows
 * are never surprised on deploy). Idempotent via `bookings.unpaid_followup_sent_at`
 * plus `email_log.dedupe_key`. Skips paid, waived, cancelled and erased students.
 */
const UNPAID_FOLLOWUP_MIN_HOURS = 72;
const UNPAID_FOLLOWUP_MAX_DAYS = 10;

/**
 * Optional morning briefing for Inês: strictly gated off by default until
 * `morning_briefing_enabled = '1'` in D1 `settings`. Fires once per Porto day
 * between 07:30 and 11:00 Porto time, skipping quiet days with zero lessons.
 */
export async function sendMorningBriefing(env, now = new Date()) {
  const settings = await loadSettings(env);
  if (!settings.morningBriefingEnabled) return false;
  const teacherEmail = env.TEACHER_EMAIL || settings.teacherEmail;
  if (!teacherEmail) return false;

  const zone = homeZone();
  const wall = zonedParts(now, zone);
  const minuteOfDay = wall.hour * 60 + wall.minute;
  if (minuteOfDay < 450 || minuteOfDay >= 660) return false; // 07:30..11:00 Porto time

  const today = dateKey(now, zone);
  const dedupeKey = `teacher:morning-briefing:${today}`;
  const existing = await env.DB.prepare("SELECT 1 AS ok FROM email_log WHERE dedupe_key = ?").bind(dedupeKey).first();
  if (existing) return false;

  const { start, end } = dayBounds(today, zone);
  const { results } = await env.DB.prepare(
    `SELECT b.*, l.name AS lesson_name, l.duration_minutes
     FROM bookings b JOIN lesson_types l ON l.id = b.lesson_type_id
     WHERE b.status = 'confirmed' AND b.starts_at >= ? AND b.starts_at < ?
     ORDER BY b.starts_at ASC`
  ).bind(start.toISOString(), end.toISOString()).all();

  if (!results?.length) return false;
  const tutor = tutorOf(env);
  const lessons = results.map((row) => {
    const lt = { id: row.lesson_type_id, name: row.lesson_name, duration_minutes: row.duration_minutes };
    const startDate = new Date(row.starts_at);
    const p = zonedParts(startDate, zone);
    const hhmm = `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
    return {
      time: hhmm,
      studentName: row.student_name,
      lessonName: lessonName(lt),
      place: placeLabel(row, tutor),
      meetingUrl: meetingUrl(row) || "",
      note: (row.teacher_note || "").trim().slice(0, 140)
    };
  });

  const dateLabel = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    weekday: "long",
    day: "numeric",
    month: "long"
  }).format(now);

  const rendered = morningBriefing({
    tutor,
    dateLabel,
    lessons,
    scheduleUrl: siteUrl(env, "/schedule/")
  });
  const result = await deliver(env, {
    to: teacherEmail,
    subject: rendered.subject,
    kind: "teacher_morning_briefing",
    bookingId: null,
    dedupeKey,
    content: rendered.content
  });
  return Boolean(result?.ok);
}

/**
 * Optional Monday week-ahead digest for Inês: strictly gated off by default
 * until `monday_digest_enabled = '1'` in D1 `settings`. Fires once per Porto
 * Monday between 07:30 and 12:00 Porto time.
 */
export async function sendMondayDigest(env, now = new Date()) {
  const settings = await loadSettings(env);
  if (!settings.mondayDigestEnabled) return false;
  const teacherEmail = env.TEACHER_EMAIL || settings.teacherEmail;
  if (!teacherEmail) return false;

  const zone = homeZone();
  const today = dateKey(now, zone);
  if (weekdayOf(today) !== 1) return false; // Monday only
  const wall = zonedParts(now, zone);
  const minuteOfDay = wall.hour * 60 + wall.minute;
  if (minuteOfDay < 450 || minuteOfDay >= 720) return false; // 07:30..12:00 Porto time

  const dedupeKey = `teacher:monday-digest:${today}`;
  const existing = await env.DB.prepare("SELECT 1 AS ok FROM email_log WHERE dedupe_key = ?").bind(dedupeKey).first();
  if (existing) return false;

  const weekStart = dayBounds(today, zone).start;
  const weekEnd = dayBounds(addDaysToKey(today, 6), zone).end;
  const nowIso = now.toISOString();
  const [{ results: lessonRows }, declinedRow, waitlistRow, hwReturns] = await Promise.all([
    env.DB.prepare(
      `SELECT b.*, l.name AS lesson_name, l.duration_minutes
       FROM bookings b JOIN lesson_types l ON l.id = b.lesson_type_id
       WHERE b.status = 'confirmed' AND b.starts_at >= ? AND b.starts_at < ?
       ORDER BY b.starts_at ASC`
    ).bind(weekStart.toISOString(), weekEnd.toISOString()).all(),
    env.DB.prepare(
      "SELECT COUNT(*) AS count FROM bookings WHERE payment_status = 'payment_due' OR same_day_fee_status = 'payment_due'"
    ).first(),
    env.DB.prepare(
      "SELECT COUNT(*) AS count FROM waitlist_entries WHERE notified_at IS NULL AND expires_at > ?"
    ).bind(nowIso).first(),
    settings.homeworkOn ? homeworkReturns(env) : { submissions: [] }
  ]);

  const declinedCount = Number(declinedRow?.count ?? 0);
  const waitlistCount = Number(waitlistRow?.count ?? 0);
  const homeworkCount = hwReturns?.submissions?.length ?? 0;
  if (!(lessonRows?.length) && !declinedCount && !waitlistCount && !homeworkCount) return false;

  const tutor = tutorOf(env);
  const lessons = (lessonRows ?? []).map((row) => {
    const lt = { id: row.lesson_type_id, name: row.lesson_name, duration_minutes: row.duration_minutes };
    return {
      when: formatShort(new Date(row.starts_at), zone),
      studentName: row.student_name,
      lessonName: lessonName(lt),
      place: placeLabel(row, tutor)
    };
  });
  const weekLabel = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    day: "numeric",
    month: "long"
  }).format(now);

  const rendered = mondayDigest({
    tutor,
    weekLabel: `week of ${weekLabel}`,
    lessons,
    declinedCount,
    homeworkCount,
    waitlistCount,
    scheduleUrl: siteUrl(env, "/schedule/")
  });
  const result = await deliver(env, {
    to: teacherEmail,
    subject: rendered.subject,
    kind: "teacher_monday_digest",
    bookingId: null,
    dedupeKey,
    content: rendered.content
  });
  return Boolean(result?.ok);
}

/** Email a student when Inês publishes homework or returns marked feedback. */
async function notifyStudentHomework(env, { bookingId, event, submissionId = "" }) {
  try {
    const row = await env.DB.prepare(
      `SELECT b.id, b.student_id, b.student_name, b.student_email, b.starts_at, b.student_timezone, b.location,
              json_extract(h.published_json, '$.title') AS title
       FROM bookings b JOIN lesson_homework h ON h.booking_id = b.id AND h.student_id = b.student_id
       WHERE b.id = ? AND h.published_at IS NOT NULL`
    ).bind(bookingId).first();
    if (!row || !row.student_id) return false;
    const student = await env.DB.prepare("SELECT * FROM students WHERE id = ?").bind(row.student_id).first();
    if (!student || student.erased_at || !hasEmail(student)) return false;

    const settings = await loadSettings(env);
    const teacherEmail = env.TEACHER_EMAIL || settings.teacherEmail;
    const needsSignInLink = student.role === "student" && (awaitingWelcome(student) || (!student.password_hash && !student.google_sub && !student.last_login_at));
    let url = siteUrl(env, `/book/?view=lessons&homework=${encodeURIComponent(bookingId)}`);
    let hasSignInLink = false;
    if (needsSignInLink) {
      const owner = welcomeAuthorization(env, student);
      const link = await issueSignInLink(env, student, WELCOME_LINK_MINUTES, owner);
      url = `${link.url}&homework=${encodeURIComponent(bookingId)}`;
      hasSignInLink = true;
    }

    const zone = lessonZone(row);
    const when = lessonWhen(new Date(row.starts_at), zone);
    const first = student.name.split(" ")[0];
    const rendered = event === "returned"
      ? homeworkReturned({ tutor: tutorOf(env), first, title: row.title ?? "", when, url, hasSignInLink })
      : homeworkPublished({ tutor: tutorOf(env), first, title: row.title ?? "", when, url, hasSignInLink });
    const dedupeKey = event === "returned"
      ? `student:homework-returned:${bookingId}:${submissionId || "latest"}`
      : `student:homework-published:${bookingId}`;
    const result = await deliver(env, {
      to: student.email,
      subject: rendered.subject,
      kind: event === "returned" ? "student_homework_returned" : "student_homework_published",
      bookingId,
      dedupeKey,
      replyTo: settings.replyToEmail || teacherEmail || undefined,
      content: rendered.content
    });
    return Boolean(result?.ok);
  } catch (error) {
    console.error("student-homework-email", bookingId, event, String(error?.message ?? error));
    return false;
  }
}

export async function sendUnpaidFollowups(env, now = new Date()) {
  const settings = await loadSettings(env);
  if (settings.paymentMode !== "postpay" || !stripeReady(env)) return 0;

  const nowMs = now.getTime();
  const minBefore = new Date(nowMs - UNPAID_FOLLOWUP_MIN_HOURS * 3600000).toISOString();
  const maxBefore = new Date(nowMs - UNPAID_FOLLOWUP_MAX_DAYS * 86400000).toISOString();
  const { results } = await env.DB.prepare(
    `SELECT b.* FROM bookings b
     LEFT JOIN students s ON s.id = b.student_id
     WHERE b.status = 'confirmed'
       AND b.payment_status = 'payment_due'
       AND b.unpaid_followup_sent_at IS NULL
       AND b.waived_at IS NULL
       AND COALESCE(b.charged_cents, b.amount_cents, 0) > 0
       AND COALESCE(b.charge_started_at, b.updated_at) <= ?
       AND COALESCE(b.charge_started_at, b.updated_at) >= ?
       AND (s.id IS NULL OR s.erased_at IS NULL)
       AND ${studentEmailableSql("b")}
     ORDER BY COALESCE(b.charge_started_at, b.updated_at) ASC
     LIMIT 25`
  ).bind(minBefore, maxBefore).all();

  if (!results?.length) return 0;
  const teacherEmail = env.TEACHER_EMAIL || settings.teacherEmail;
  let sent = 0;

  for (const row of results) {
    try {
      const amountCents = row.charged_cents ?? row.amount_cents ?? 0;
      if (amountCents <= 0) continue;
      const lessonType = await env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?").bind(row.lesson_type_id).first();
      if (!lessonType) continue;

      const sentAt = now.toISOString();
      const claimed = await env.DB.prepare(
        `UPDATE bookings SET unpaid_followup_sent_at = ?, updated_at = ?
         WHERE id = ? AND status = 'confirmed' AND payment_status = 'payment_due'
           AND unpaid_followup_sent_at IS NULL AND waived_at IS NULL`
      ).bind(sentAt, sentAt, row.id).run();
      if (!(claimed?.meta?.changes > 0)) continue;

      const payUrl = studentManageUrl(env, await createManageToken(row.id, env.BOOKING_TOKEN_SECRET));
      const cardUrl = siteUrl(env, "/book/?view=details");
      const start = new Date(row.starts_at);
      const { subject, content } = unpaidLessonFollowUp({
        tutor: tutorOf(env),
        first: row.student_name.split(" ")[0],
        amount: formatEuros(amountCents),
        lesson: lessonLine(lessonType),
        lessonName: lessonName(lessonType),
        shortWhen: formatShort(start, lessonZone(row)),
        reference: row.reference,
        payUrl,
        cardUrl
      });
      const result = await deliver(env, {
        to: row.student_email,
        subject,
        kind: "student_unpaid_followup",
        bookingId: row.id,
        dedupeKey: `unpaid-followup:${row.id}`,
        replyTo: settings.replyToEmail || teacherEmail || undefined,
        content
      });
      if (result?.ok) sent += 1;
    } catch (error) {
      console.error("unpaid-followup", row.reference ?? row.id, String(error?.message ?? error));
    }
  }
  return sent;
}

export async function resendFailedEmails(env) {
  await purgeExpiredEmailPayloads(env);
  const now = new Date().toISOString();
  const cutoff = new Date(Date.now() - 5 * 60000).toISOString();
  const settings = await loadSettings(env);
  const teacherEnabled = teacherNotificationsEnabled(env, settings) && Boolean(env.TEACHER_EMAIL || settings.teacherEmail);
  const { results } = await env.DB.prepare(
    `SELECT e.* FROM email_log e JOIN bookings b ON b.id = e.booking_id
     WHERE (
         (e.status = 'failed' AND ((e.next_retry_at IS NOT NULL AND e.next_retry_at <= ?2) OR (e.next_retry_at IS NULL AND e.created_at < ?1)))
         OR e.status = 'pending'
       )
       AND e.attempts < ${EMAIL_MAX_ATTEMPTS}
       AND e.request_json IS NOT NULL AND (e.send_claim_until IS NULL OR e.send_claim_until <= ?2)
       AND e.kind IN (${LIFECYCLE_EMAIL_KINDS.map(kind => `'${kind}'`).join(", ")})
       AND ${emailLifecycleMatchesSql("e")}
       AND (
         (e.kind LIKE 'student_%' AND e.recipient = b.student_email AND ${studentEmailableSql("b")})
         OR (e.kind LIKE 'teacher_%' AND ?3 = 1 AND e.recipient = ?4)
       )
     ORDER BY COALESCE(e.next_retry_at, e.created_at) LIMIT 25`
  )
    // Match every member's immutable snapshot before the limit, including
    // consolidated series and selections. Reminders, Meet and payment notices
    // retain their own owners; superseded lifecycle mail never fills the queue.
    .bind(cutoff, now, teacherEnabled ? 1 : 0, env.TEACHER_EMAIL || settings.teacherEmail)
    .all();

  if (!results?.length) return;

  for (const entry of results) {
    try {
      await retryEmail(env, entry.dedupe_key);
    } catch (error) {
      console.error("email-resend", entry.dedupe_key, String(error?.message ?? error));
    }
  }
}

async function topUpOpenSeries(env) {
  const now = new Date();
  const { results } = await env.DB.prepare(
    `SELECT * FROM booking_series WHERE status = 'active' AND paused_at IS NULL AND occurrences IS NULL
       AND EXISTS (SELECT 1 FROM bookings WHERE series_id = booking_series.id)
       AND NOT EXISTS (SELECT 1 FROM bookings WHERE series_id = booking_series.id AND status = 'pending_payment')`
  ).all();

  for (const series of results ?? []) {
    try {
      // An open run is pulled forward to the horizon, whatever it holds already.
      const outstanding = outstandingFor(series, { now });
      if (!outstanding || outstanding.count <= 0) continue;

      const student = await env.DB.prepare("SELECT * FROM students WHERE id = ?").bind(series.student_id).first();
      const lessonType = await env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?")
        .bind(series.lesson_type_id)
        .first();
      if (!student || !lessonType) continue;

      const filled = await fillSeries(env, {
        series,
        student,
        lessonType,
        fromKey: outstanding.fromKey,
        count: outstanding.count,
        now,
        // A saved-card run keeps its promise as it grows. The legacy prepaid
        // flag keeps an older automatic series from silently changing terms.
        paymentState: series.automatic_payment || series.prepaid ? "scheduled" : "none"
      });

      if (!filled.rows.length) continue;

      const settings = await loadSettings(env);
      const manageUrls = {};
      for (const row of filled.rows) {
        const token = await createManageToken(row.id, env.BOOKING_TOKEN_SECRET);
        manageUrls[row.id] = studentManageUrl(env, token);
      }

      await notifySeries(env, {
        rows: filled.rows,
        lessonType,
        settings,
        series,
        manageUrls,
        skipped: filled.skipped,
        // Not a new booking — this slot was already theirs. The student sees
        // the added lesson in the booking workspace without another email;
        // Inês still receives its external-calendar attachment.
        reason: "extended"
      });
    } catch (error) {
      // One bad series must not stop the rest being extended.
      console.error("series-topup", series.id, String(error?.message ?? error));
    }
  }
}

async function handleHealth(request, env) {
  const missing = [];
  if (!env.DB) missing.push("DB");
  if (!env.BOOKING_TOKEN_SECRET) missing.push("BOOKING_TOKEN_SECRET");
  if (!env.RESEND_API_KEY && env.EMAIL_DRY_RUN !== "1") missing.push("RESEND_API_KEY");

  let lessonTypes = 0;
  let teacherEmail = env.TEACHER_EMAIL || "";
  let settings = null;
  try {
    // Sign-up writes nif (migration 0017), every Google sign-in and password
    // reset writes email_verified_at (0020), receipts read where a student
    // lives (0039), reliability hardening adds dispute/refund, backoff,
    // lease, opt-out and erasure schema (0040), and self-serve/QoL adds notes,
    // waivers, policy snapshots, pause, waitlist, calendar feed and snippets (0041).
    // Batch all read-only schema probes + settings into one D1 round-trip.
    const batchResults = await env.DB.batch([
      env.DB.prepare("SELECT COUNT(*) AS count FROM lesson_types WHERE active = 1"),
      env.DB.prepare("SELECT nif, email_verified_at, residence_country, residence_set_by, dormant_unsubscribed_at, erased_at, calendar_feed_token FROM students LIMIT 0"),
      env.DB.prepare("SELECT price_override, refunded_cents, same_day_fee_refunded_cents, teacher_note, unpaid_followup_sent_at, waived_at, same_day_fee_waived_at, notice_hours, agreed_same_day_fee_cents, agreed_no_show_fee_cents, no_show_undone_at FROM bookings LIMIT 0"),
      env.DB.prepare("SELECT paused_at, paused_until FROM booking_series LIMIT 0"),
      env.DB.prepare("SELECT stretch_id FROM availability_exceptions LIMIT 0"),
      env.DB.prepare("SELECT attempts, next_retry_at FROM email_log LIMIT 0"),
      env.DB.prepare("SELECT id FROM booking_disputes LIMIT 0"),
      env.DB.prepare("SELECT name FROM sweep_leases LIMIT 0"),
      env.DB.prepare("SELECT id FROM waitlist_entries LIMIT 0"),
      env.DB.prepare("SELECT id FROM teacher_snippets LIMIT 0"),
      env.DB.prepare(SETTINGS_SQL),
      // Deleting or erasing a student clears their notes (0044).
      env.DB.prepare("SELECT id FROM student_notes LIMIT 0"),
      // A student's expression is read with their painting of it (0045).
      env.DB.prepare("SELECT painting, painted_at FROM expression_picks LIMIT 0"),
      env.DB.prepare("SELECT page FROM wraps LIMIT 0")
    ]);
    lessonTypes = batchResults[0]?.results?.[0]?.count ?? 0;
    settings = parseSettingsRows(env, batchResults[10]?.results);
    teacherEmail = env.TEACHER_EMAIL || settings.teacherEmail;
  } catch {
    missing.push("schema");
  }

  if (!teacherEmail) missing.push("TEACHER_EMAIL");

  let paymentMode = settings?.paymentMode ?? "off";
  // A schema check that failed first still leaves the settings to read.
  if (!settings) {
    try {
      paymentMode = (await loadSettings(env)).paymentMode;
    } catch {
      // Already reported through `missing` above.
    }
  }

  // Dormant payments are allowed to carry sandbox credentials while the live
  // account is prepared. The instant after-lesson charging is requested, both
  // secrets and the declared test/live mode become health requirements.
  if (paymentMode === "postpay") {
    if (!env.STRIPE_SECRET_KEY) missing.push("STRIPE_SECRET_KEY");
    if (!env.STRIPE_WEBHOOK_SECRET) missing.push("STRIPE_WEBHOOK_SECRET");
    if (stripeConfigured(env) && !stripeReady(env)) {
      missing.push(`STRIPE_MODE_EXPECTED_${String(env.STRIPE_EXPECTED_MODE ?? "configured").toUpperCase()}`);
    }
  }

  return json(
    {
      ok: missing.length === 0,
      missing,
      lessonTypes,
      emailMode: env.RESEND_API_KEY && env.EMAIL_DRY_RUN !== "1" ? "live" : "dry-run",
      teacherNotifications: teacherNotificationsEnabled(env, settings) ? "live" : "paused",
      paymentMode,
      stripe: stripeMode(env),
      stripeReady: stripeReady(env),
      googleSignIn: env.GOOGLE_CLIENT_ID ? "configured" : "not-configured"
    },
    // A health check that always answers 200 cannot be alerted on. Nothing reads
    // the status code today — check-booking-link.mjs parses the body — so this
    // only adds a signal.
    missing.length === 0 ? 200 : 503,
    request,
    env
  );
}

async function handleAvailability(request, env, url, teacher = false) {
  const lessonTypeId = url.searchParams.get("lessonType") ?? "single";
  const now = new Date();
  const todayKey = dateKey(now, homeZone());
  const fromKey = url.searchParams.get("from") || todayKey;
  // With no explicit end date, return the full window allowed by the settings.
  const toKey = url.searchParams.get("to") || addDaysToKey(fromKey, MAX_BOOKING_HORIZON_DAYS);
  const validRange = Boolean(parseDateKey(fromKey) && parseDateKey(toKey));
  const queryStart = validRange && fromKey < todayKey ? todayKey : fromKey;
  const maxToKey = addDaysToKey(todayKey, MAX_BOOKING_HORIZON_DAYS);
  const canPrefetch = validRange && queryStart <= toKey && toKey <= maxToKey;
  const bookedWindow = canPrefetch
    ? {
        startMs: dayBounds(queryStart).start.getTime() - 86400000,
        endMs: dayBounds(toKey).end.getTime() + 86400000
      }
    : null;

  // Run all read-only D1 lookups in a single batch round-trip alongside
  // auth/token verification so a normal calendar load pays one D1 RTT.
  const dbStatements = [
    env.DB.prepare("SELECT * FROM lesson_types WHERE id = ? AND active = 1").bind(lessonTypeId),
    env.DB.prepare(SETTINGS_SQL),
    ...(canPrefetch
      ? [
          env.DB.prepare("SELECT weekday, start_minute, last_start_minute FROM availability_rules WHERE active = 1"),
          env.DB.prepare(
            `SELECT date, weekday, kind, start_minute, end_minute, note FROM availability_exceptions
             WHERE (date BETWEEN ? AND ?) OR weekday IS NOT NULL`
          ).bind(queryStart, toKey),
          env.DB.prepare(
            `SELECT id, series_id, student_id, status, starts_at, ends_at FROM bookings
             WHERE ends_at > ? AND starts_at < ?
               AND (status = 'confirmed' OR (status = 'pending_payment' AND hold_expires_at > ?))`
          ).bind(
            new Date(bookedWindow.startMs).toISOString(),
            new Date(bookedWindow.endMs).toISOString(),
            now.toISOString()
          )
        ]
      : [])
  ];
  const [dbBatch, student, ignoreBookingId] = await Promise.all([
    env.DB.batch(dbStatements),
    teacher ? null : currentStudent(request, env),
    teacher ? null : readManageToken(url.searchParams.get("manage") ?? "", env.BOOKING_TOKEN_SECRET)
  ]);
  const lessonType = dbBatch[0]?.results?.[0] ?? null;
  const settings = parseSettingsRows(env, dbBatch[1]?.results);
  const rules = canPrefetch ? dbBatch[2] : null;
  const exceptions = canPrefetch ? dbBatch[3] : null;
  const booked = canPrefetch ? dbBatch[4] : null;
  if (!lessonType) return fail("That lesson type is not available.", 400, request, env);
  if (!validRange) return fail("Invalid date range.", 400, request, env);

  // A lesson being changed may reuse the time it occupies, so moving it by half
  // an hour or changing its length at the same start is offered. A valid manage
  // link ignores its one booking; a weekly sequence is ignored only for its
  // owner's session. Anything else quietly gets the public answer. A signed-in
  // student's own unfinished card setup is not busy for them either, since
  // their next booking replaces it; everyone else still sees it held.
  const seriesId = url.searchParams.get("series");
  const [ownedSeries, currentLesson] = await Promise.all([
    seriesId && student
      ? env.DB.prepare("SELECT id FROM booking_series WHERE id = ? AND student_id = ? AND status = 'active'")
          .bind(seriesId, student.id)
          .first()
      : null,
    // The current time remains usable outside published hours for a place-only
    // change, but an online lesson cannot become in person in an online-only span.
    ignoreBookingId
      ? env.DB.prepare("SELECT starts_at FROM bookings WHERE id = ?").bind(ignoreBookingId).first()
      : null
  ]);
  const ignoreSeriesId = ownedSeries?.id ?? null;

  const { slotsByDate } = await computeAvailability(env, {
    fromKey, toKey, lessonType, now, ignoreBookingId, ignoreSeriesId, ignoreHoldsOf: student?.id ?? null, teacher,
    location: normaliseLocation(url.searchParams.get("location")),
    preloaded: canPrefetch
      ? { settings, rules, exceptions, exceptionsWindow: { fromKey: queryStart, toKey }, booked, bookedWindow }
      : { settings }
  });
  const currentSlotOnlineOnly = Boolean(currentLesson && onlineOnlyProblem(settings, currentLesson.starts_at,
    new Date(Date.parse(currentLesson.starts_at) + lessonType.duration_minutes * 60000), "porto"));

  return json(
    {
      slotsByDate,
      currentSlotOnlineOnly,
      timeZone: homeZone(),
      minimumNoticeHours: teacher ? 0 : settings.minimumNoticeHours,
      sameDayFeeCents: settings.sameDayChangeFeeCents,
      noShowFeeCents: settings.noShowFeeCents,
      horizonDays: settings.bookingHorizonDays,
      bufferMinutes: teacher ? 0 : settings.lessonBufferMinutes,
      lessonType: {
        id: lessonType.id,
        name: lessonName(lessonType),
        durationMinutes: lessonType.duration_minutes,
        priceCents: lessonType.price_cents
      }
    },
    200,
    request,
    env
  );
}

function changedBookingTerms(terms, settings, request, env) {
  if (terms === undefined || (terms?.minimumNoticeHours === settings.minimumNoticeHours &&
      terms?.sameDayFeeCents === settings.sameDayChangeFeeCents && terms?.noShowFeeCents === settings.noShowFeeCents)) return null;
  return json({ review: "terms", error: "The fees or notice period have changed. Please check the new terms before confirming." }, 409, request, env);
}

async function handleCreate(request, env, ctx) {
  // Booking requires an account. Identity then comes from the signed-in
  // student rather than from whatever was typed into a form, so a person's
  // lessons stay together and /my-lessons can show all of them.
  const student = await currentStudent(request, env);
  if (!student) return fail("Please sign in to book a lesson.", 401, request, env);
  const bearer = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const sessionIdentity = [student.id, student.session_version ?? 0, await sessionHash(bearer)];

  const body = await readJson(request);
  if (!await sameStudentSession(request, env, student)) return fail("Please sign in again.", 401, request, env);
  const now = new Date();

  const notes = cleanText(body.notes, 1000);
  const location = normaliseLocation(body.location);
  const timezone = isValidTimeZone(body.timezone) ? body.timezone : student.timezone;
  // Booking online, the student says where they live, and their receipts
  // follow it (28 November 2026). A page from before sends nothing, which
  // leaves what they said last.
  const residence = "residence" in body ? residenceFields(request, body.residence, "student") : null;
  if ("residence" in body && !residence) return fail(RESIDENCE_PROBLEM, 400, request, env);

  let lessonType = await loadLessonType(env, cleanText(body.lessonType, 40) || "single");
  if (!lessonType) return fail("That lesson type is not available.", 400, request, env);

  // `null` is the deliberate open-ended choice and `undefined` is "not asked
  // for", so the two must not be collapsed. Anything else unrecognised is a
  // refusal rather than a silent fallback to a one-off.
  const wantsRepeat = "repeat" in body && body.repeat !== undefined;
  const repeatWeeks = wantsRepeat ? normaliseWeeks(body.repeat) : undefined;
  if (wantsRepeat && repeatWeeks === undefined) {
    return fail(`Choose ${SERIES_LENGTHS.join(", ")} weeks, or every week.`, 400, request, env);
  }
  if (wantsRepeat && lessonType.id === "trial") return fail("A trial is one first lesson and cannot repeat.", 400, request, env);
  const selection = bookingSelection(body, { recurring: wantsRepeat, durationMinutes: lessonType.duration_minutes, trial: lessonType.id === "trial", tutor: tutorOf(env) });
  if (selection.error) return fail(selection.error, 400, request, env);
  body.startAt = selection.starts[0];
  lessonType = await studentLessonType(env, student.id, lessonType);
  if (body.expectedPriceCents !== undefined && body.expectedPriceCents !== lessonType.price_cents) {
    return json({ review: "price", error: "Your lesson price has changed. Please review it before confirming." }, 409, request, env);
  }
  const priceSnapshot = lessonPriceSnapshot(student.id, lessonType);
  const settings = await loadSettings(env);
  const changedTerms = changedBookingTerms(body.expectedTerms, settings, request, env);
  if (changedTerms) return changedTerms;

  // Compare before replacing a card hold or recording any part of this booking.
  // Keep the actual plans for the atomic claim. Older pages send only the anchors.
  const reviewedPlans = [];
  if (wantsRepeat && body.expectedStartAts !== undefined) {
    for (const startAt of selection.starts) {
      const { dateKey, minuteOfDay } = slotOf(startAt);
      reviewedPlans.push(await planOccurrences(env, {
        fromKey: dateKey, minuteOfDay, count: repeatWeeks ?? OPEN_ENDED_HORIZON_WEEKS,
        lessonType, now, location, ignoreHoldsOf: student.id
      }));
    }
    const planned = reviewedPlans.flatMap(plan => plan.bookable.map(entry => entry.startAt.toISOString())).sort();
    const expected = body.expectedStartAts;
    if (!Array.isArray(expected) || expected.length !== planned.length || expected.some((date, index) => date !== planned[index])) {
      return json({ review: "dates", error: "The weekly dates have changed. Nothing has been booked. Please check the dates again." }, 409, request, env);
    }
  }

  // Backing out of the card form, reloading or closing the tab leaves this
  // student's unfinished setup holding its lessons; the new request replaces it
  // instead of being refused by the student's own hold.
  if (!await releaseOwnCardSetups(env, ctx, student.id, now, sessionIdentity)) {
    return fail("Please sign in again.", 401, request, env);
  }

  // The trial is a first lesson, priced to make starting easy — not a discount
  // for people already having lessons. Anyone with a booking that wasn't
  // cancelled has started; a cancelled trial that never happened doesn't count
  // against booking another. (Dan, 28 August 2026.) An unfinished card setup
  // the student could still complete counts: it may yet become that lesson.
  if (lessonType.id === "trial") {
    const prior = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM bookings WHERE student_id = ? AND status != 'cancelled'"
    )
      .bind(student.id)
      .first();
    if ((prior?.n ?? 0) > 0) {
      return fail(
        `The trial is for your first lesson with ${tutorOf(env).shortName}. You’ve already had a lesson, so choose a single lesson instead.`,
        400,
        request,
        env
      );
    }
  }

  const recent = await recentBookingUsage(env, student.id, now);

  /*
   * Two bounds, because one act can write twelve rows. Counting only acts let a
   * single account take sixty lessons an hour through repeats; counting only
   * rows would lock someone out of their own term booking. So: five decisions,
   * and no more than about two terms' worth of lessons, in an hour.
   */
  if ((recent?.acts ?? 0) >= 5 || (recent?.lessons ?? 0) >= 26) {
    return fail(`That’s several bookings in a short time. Please email ${tutorOf(env).shortName} directly instead.`, 429, request, env);
  }

  // Said once more with every online booking, so it is current when the
  // receipts are issued. It stands even if this time is then refused.
  if (residence) {
    await env.DB.prepare(`UPDATE students SET ${residence.fields.join(", ")} WHERE id = ? AND session_version = ?
      AND NOT EXISTS (SELECT 1 FROM revoked_sessions WHERE token_hash = ?)`).bind(...residence.values, ...sessionIdentity).run();
  }

  const check = await isSlotBookable(env, { startAt: body.startAt, lessonType, now, location });
  if (!check.ok) return fail(check.reason, 409, request, env);

  if (check.availabilityRevision !== settings.availabilityRevision) {
    return json({ review: "terms", error: "The available times or terms have changed. Please check them again." }, 409, request, env);
  }
  if (settings.paymentMode === "prepay") {
    return fail("Online payment is being updated. Please try again shortly.", 503, request, env);
  }
  // A lesson at €0 asks for no agreement, no card and nothing from Stripe.
  const free = lessonType.price_cents === 0;
  const paymentRequired = settings.paymentMode === "postpay" && !free;
  const stripeIsReady = stripeReady(env);
  const paymentProblem = bookingPaymentProblem({ tutor: tutorOf(env),
    paymentRequired,
    stripeIsReady,
    paymentConsent: body.paymentConsent
  });
  if (paymentProblem?.status === 503) {
    console.error("stripe-not-ready", `expected=${env.STRIPE_EXPECTED_MODE || "unset"} actual=${stripeMode(env)}`);
  }
  if (paymentProblem) {
    return fail(paymentProblem.message, paymentProblem.status, request, env);
  }
  const postpay = paymentRequired;
  const hasSavedCard = Boolean(student.stripe_customer_id && student.stripe_payment_method);
  const needsCardSetup = postpay && !hasSavedCard;

  // A hold blocks its slots for 35 minutes with no card entered, and the hourly
  // bounds above are per account. Bound them per connection as well, so fresh
  // accounts cannot keep the calendar held.
  if (needsCardSetup) {
    const ip = await rateLimitIp(env, request);
    if (!await takeRateLimit(env, `hold:${ip}`, 8, 3600)) {
      return fail(`That’s several bookings in a short time. Please email ${tutorOf(env).shortName} directly instead.`, 429, request, env);
    }
  }

  if (selection.starts.length > 1 || reviewedPlans.length) {
    return handleCreateSelection(request, env, ctx, {
      starts: selection.starts, firstCheck: check, reviewedPlans, student, lessonType, now, notes, location, timezone,
      wantsRepeat, repeatWeeks, settings, postpay, needsCardSetup, recentLessons: recent?.lessons ?? 0,
      sessionIdentity, priceSnapshot
    });
  }

  const repeatSlot = wantsRepeat ? slotOf(body.startAt) : null;
  const repeatPlan = wantsRepeat ? await planOccurrences(env, {
    fromKey: repeatSlot.dateKey, minuteOfDay: repeatSlot.minuteOfDay,
    count: repeatWeeks ?? OPEN_ENDED_HORIZON_WEEKS, lessonType, now, location
  }) : null;
  if (repeatPlan && !repeatPlan.bookable.some(occurrence => occurrence.startAt.toISOString() === body.startAt)) {
    return fail("That starting time has just been taken. Please choose again.", 409, request, env);
  }
  const plannedLessons = repeatPlan?.bookable.length ?? 1;
  if (recent.lessons + plannedLessons > 26) {
    return fail("That’s several bookings in a short time. Please wait an hour before adding more.", 429, request, env);
  }

  const id = crypto.randomUUID();
  const reference = bookingReference(tutorOf(env).bookings.referencePrefix);
  const startsAt = new Date(body.startAt).toISOString();
  const timestamp = now.toISOString();
  // The database hold is authoritative: even if Stripe still shows its setup
  // form later, a late webhook cannot confirm this released slot.
  const holdExpiresAt = new Date(now.getTime() + 35 * 60000).toISOString();

  const endsAt = check.endAt.toISOString();
  const claimed = await claimSlot(env, {
    columns: [
      "id", "reference", "lesson_type_id", "student_id", "student_name", "student_email", "student_phone",
      "student_timezone", "location", "notes", "starts_at", "ends_at", "status", "sequence", "created_at",
      "updated_at", "payment_status", "amount_cents", "hold_expires_at", "payment_consent_at",
      "payment_consent_version", "notice_hours", "agreed_same_day_fee_cents", "agreed_no_show_fee_cents"
    ],
    values: [
      id,
      reference,
      lessonType.id,
      student.id,
      student.name,
      student.email,
      student.phone,
      timezone,
      location,
      notes,
      startsAt,
      endsAt,
      needsCardSetup ? "pending_payment" : "confirmed",
      0,
      timestamp,
      timestamp,
      needsCardSetup ? "pending" : postpay ? "scheduled" : free ? FREE : "not_required",
      lessonType.price_cents,
      needsCardSetup ? holdExpiresAt : null,
      postpay ? timestamp : null,
      postpay ? PAYMENT_CONSENT_VERSION : null,
      settings.minimumNoticeHours,
      settings.sameDayChangeFeeCents,
      settings.noShowFeeCents
    ],
    startAt: startsAt,
    endAt: endsAt,
    studentId: student.id,
    bufferMinutes: settings.lessonBufferMinutes,
    sessionIdentity, priceSnapshot, availabilityRevision: check.availabilityRevision, minimumNoticeHours: settings.minimumNoticeHours,
    budget: bookingBudget(student.id, now, plannedLessons), decisionAt: now, reserve: plannedLessons - 1
  });

  if (!claimed) {
    if (!await sameStudentSession(request, env, student)) return fail("Please sign in again.", 401, request, env);
    const usage = await recentBookingUsage(env, student.id, now);
    if (usage.acts >= 5 || usage.lessons + plannedLessons > 26) {
      return fail("That’s several bookings in a short time. Please wait an hour before adding more.", 429, request, env);
    }
    return json({ review: "selection", error: "That time or your lesson price has changed. Please review before confirming." }, 409, request, env);
  }

  try {
    // Keep the account's timezone in step with the browser it was booked from.
    if (timezone !== student.timezone) {
      await env.DB.prepare(`UPDATE students SET timezone = ? WHERE id = ? AND ${studentSessionSql()}`)
        .bind(timezone, student.id, ...sessionIdentity).run();
    }

    const row = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(id).first();
    const token = await createManageToken(id, env.BOOKING_TOKEN_SECRET);
    const manageUrl = studentManageUrl(env, token);

    // A first-time payer authenticates and saves a card, but no money is taken.
    // The held booking confirms only when Stripe's setup webhook proves that
    // reusable payment method exists. A repeat is handled as one hold below.
    if (needsCardSetup && !wantsRepeat) {
      try {
        if (!await sameStudentSession(request, env, student)) {
          await env.DB.prepare("DELETE FROM bookings WHERE id = ? AND status = 'pending_payment' AND stripe_session_id IS NULL").bind(id).run();
          return fail("Please sign in again.", 401, request, env);
        }
        const session = await createCardSetupSession(env, {
          booking: row, student,
          customer: student.stripe_customer_id ?? null,
          customerEmail: student.email,
          successUrl: `${studentManageUrl(env, token)}&card=saved`,
          cancelUrl: siteUrl(env, "/book/?cancelled=1")
        });

        await env.DB.prepare("UPDATE bookings SET stripe_session_id = ? WHERE id = ?").bind(session.id, id).run();
        if (!await sameStudentSession(request, env, student)) return fail("Please sign in again.", 401, request, env);

        // Hosted checkout answers with a URL to send the student to; embedded
        // answers with a client secret the page mounts Stripe's form from.
        return json(
          {
            booking: publicBooking(row, lessonType, settings),
            ...(session.url ? { checkoutUrl: session.url } : { checkoutClientSecret: session.client_secret })
          },
          201,
          request,
          env
        );
      } catch (error) {
        // Never leave a dead hold behind when checkout could not even be created.
        await env.DB.prepare("DELETE FROM bookings WHERE id = ?").bind(id).run();
        console.error("stripe-setup", String(error?.message ?? error));
        return fail("We couldn’t save the card just now. Please try again in a moment.", 502, request, env);
      }
    }

    // A repeat is created only once the first lesson is real, so a failure part
    // way through leaves a booked lesson rather than a series pointing at nothing.
    if (wantsRepeat) {
      const slot = slotOf(startsAt);
      const seriesId = crypto.randomUUID();

      const recipeClaim = env.DB.prepare(
        `INSERT INTO booking_series (id, student_id, lesson_type_id, location, notes, weekday, minute_of_day,
           occurrences, status, filled_to, automatic_payment, payment_consent_at, payment_consent_version,
           created_at, updated_at)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ? WHERE ${studentSessionSql()}
           AND ${lessonPriceSnapshotSql()} AND ${availabilityRevisionSql()}`
      )
        .bind(
          seriesId,
          student.id,
          lessonType.id,
          location,
          notes,
          slot.weekday,
          slot.minuteOfDay,
          repeatWeeks,
          slot.dateKey,
          postpay ? 1 : 0,
          postpay ? timestamp : null,
          postpay ? PAYMENT_CONSENT_VERSION : null,
          timestamp,
          timestamp,
          ...sessionIdentity,
          ...priceSnapshot,
          check.availabilityRevision
        );
      const [recipe] = await env.DB.batch([recipeClaim, prepareBookingMarkers(env, { series: [seriesId], now })]);
      if (!(recipe?.meta?.changes > 0)) {
        if (needsCardSetup) {
          await env.DB.prepare("DELETE FROM bookings WHERE id = ? AND status = 'pending_payment' AND stripe_session_id IS NULL").bind(id).run();
        }
        const accepted = needsCardSetup ? null : await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(id).first();
        if (!await sameStudentSession(request, env, student)) return fail("Please sign in again.", 401, request, env);
        if (accepted) ctx.waitUntil(notify(env, { event: "booked", row: accepted, lessonType, settings, manageUrl }));
        return fail(needsCardSetup
          ? "The availability or your lesson price has changed. Nothing has been booked; please review before confirming."
          : "Your first lesson is booked, but availability or your lesson price changed before the weekly run was added. Please review your lessons before booking again.", 409, request, env);
      }

      await env.DB.prepare("UPDATE bookings SET series_id = ? WHERE id = ?").bind(seriesId, id).run();
      const series = await env.DB.prepare("SELECT * FROM booking_series WHERE id = ?").bind(seriesId).first();

      // The lesson just booked is the first occurrence, so the rest start a week on.
      const remaining = (repeatWeeks ?? OPEN_ENDED_HORIZON_WEEKS) - 1;
      const filled =
        remaining > 0
          ? await fillSeries(env, {
              series,
              student,
              lessonType,
              fromKey: addDaysToKey(slot.dateKey, 7),
              count: remaining,
              plan: { bookable: repeatPlan.bookable.filter(occurrence => occurrence.key !== repeatSlot.dateKey), skipped: repeatPlan.skipped },
              reservationId: id,
              now,
              // A new card setup holds the run until Stripe confirms it. A card
              // already on file schedules every occurrence immediately.
              paymentState: needsCardSetup ? "hold" : postpay ? "scheduled" : "none",
              holdExpiresAt: needsCardSetup ? holdExpiresAt : null,
              sessionIdentity, priceSnapshot, availabilityRevision: check.availabilityRevision
            })
          : { rows: [], skipped: [] };

      const first = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(id).first();
      const allRows = [first, ...filled.rows];

      const seriesPayload = {
        id: seriesId,
        weeks: repeatWeeks,
        openEnded: repeatWeeks === null,
        booked: allRows.map((occurrence) => occurrence.starts_at),
        skipped: filled.skipped.map((occurrence) => occurrence.startAt)
      };

      if (needsCardSetup) {
        try {
          if (!await sameStudentSession(request, env, student)) {
            await env.DB.batch([
              env.DB.prepare("DELETE FROM bookings WHERE (series_id = ? OR id = ?) AND status = 'pending_payment' AND stripe_session_id IS NULL").bind(seriesId, id),
              env.DB.prepare("DELETE FROM booking_series WHERE id = ? AND NOT EXISTS (SELECT 1 FROM bookings WHERE series_id = ?)").bind(seriesId, seriesId)
            ]);
            return fail("Please sign in again.", 401, request, env);
          }
          const session = await createCardSetupSession(env, {
            booking: first, student,
            customer: student.stripe_customer_id ?? null,
            customerEmail: student.email,
            seriesId,
            successUrl: `${manageUrl}&view=lessons&card=saved`,
            cancelUrl: siteUrl(env, "/book/?cancelled=1"),
            skippedStartAts: filled.skipped.map((occurrence) => occurrence.startAt)
          });

          await env.DB.prepare("UPDATE bookings SET stripe_session_id = ? WHERE series_id = ? OR id = ?")
            .bind(session.id, seriesId, id)
            .run();
          if (!await sameStudentSession(request, env, student)) return fail("Please sign in again.", 401, request, env);

          // Emails wait for the webhook; the run is held until its card is saved.
          return json(
            {
              booking: publicBooking(first, lessonType, settings),
              manageUrl,
              manageToken: token,
              series: seriesPayload,
              ...(session.url ? { checkoutUrl: session.url } : { checkoutClientSecret: session.client_secret })
            },
            201,
            request,
            env
          );
        } catch (error) {
          // Never leave a run of dead holds behind when checkout couldn't start.
          await env.DB.prepare("DELETE FROM bookings WHERE series_id = ? OR id = ?").bind(seriesId, id).run();
          await env.DB.prepare("DELETE FROM booking_series WHERE id = ?").bind(seriesId).run();
          console.error("stripe-series-setup", String(error?.message ?? error));
          return fail("We couldn’t save the card just now. Please try again in a moment.", 502, request, env);
        }
      }

      const manageUrls = {};
      for (const occurrence of allRows) {
        const occurrenceToken = await createManageToken(occurrence.id, env.BOOKING_TOKEN_SECRET);
        manageUrls[occurrence.id] = studentManageUrl(env, occurrenceToken);
      }
      if (!await sameStudentSession(request, env, student)) return fail("Please sign in again.", 401, request, env);

      ctx.waitUntil(
        notifySeries(env, { rows: allRows, lessonType, settings, series, manageUrls, skipped: filled.skipped })
      );

      return json(
        {
          booking: publicBooking(first, lessonType, settings),
          manageUrl,
          manageToken: token,
          series: seriesPayload
        },
        201,
        request,
        env
      );
    }

    if (!await sameStudentSession(request, env, student)) return fail("Please sign in again.", 401, request, env);
    ctx.waitUntil(notify(env, { event: "booked", row, lessonType, settings, manageUrl }));

    return json(
      { booking: publicBooking(row, lessonType, settings), manageUrl, manageToken: token },
      201,
      request,
      env
    );
  } finally {
    if (wantsRepeat) {
      const releaseReservation = () => env.DB.prepare("DELETE FROM request_limits WHERE key = ?").bind(`booking-reserved:${id}`).run();
      try { await releaseReservation(); }
      catch (error) {
        // A booked run keeps its success response when housekeeping is delayed.
        // Retry once in the background; the rolling hour bounds any stale space.
        console.error("booking-budget-release", id, String(error?.message ?? error));
        ctx.waitUntil(Promise.resolve().then(releaseReservation).catch(error => {
          console.error("booking-budget-release-retry", id, String(error?.message ?? error));
        }));
      }
    }
  }
}

/** Reserve a selection through one card setup and one combined confirmation. */
async function handleCreateSelection(request, env, ctx, {
  starts, firstCheck, reviewedPlans, student, lessonType, now, notes, location, timezone,
  wantsRepeat, repeatWeeks, settings, postpay, needsCardSetup, recentLessons, sessionIdentity, priceSnapshot
}) {
  const timestamp = now.toISOString();
  const holdExpiresAt = needsCardSetup ? new Date(now.getTime() + 35 * 60000).toISOString() : null;
  const series = [];
  const plannedRows = [];
  const skipped = [];
  for (const [index, startAt] of starts.entries()) {
    const check = index === 0 ? firstCheck : await isSlotBookable(env, { startAt, lessonType, now, location });
    if (!check.ok) return fail(`${formatInZone(new Date(startAt), homeZone())}: ${check.reason} Nothing has been booked.`, 409, request, env);
    const slot = slotOf(startAt);
    const count = wantsRepeat ? repeatWeeks ?? OPEN_ENDED_HORIZON_WEEKS : 1;
    const plan = reviewedPlans[index] ?? (wantsRepeat
      ? await planOccurrences(env, { fromKey: slot.dateKey, minuteOfDay: slot.minuteOfDay, count, lessonType, now, location })
      : { bookable: [{ startAt: new Date(startAt), endAt: check.endAt }], skipped: [] });
    // Both starting lessons must still be available; only later occurrences
    // may be skipped after the preview has shown their dates.
    if (!plan.bookable.some((entry) => entry.startAt.toISOString() === startAt)) {
      return fail("A starting time has just been taken. Nothing has been booked; please choose again.", 409, request, env);
    }
    const seriesId = wantsRepeat ? crypto.randomUUID() : null;
    if (seriesId) series.push({
      id: seriesId, student_id: student.id, lesson_type_id: lessonType.id, location, notes,
      weekday: slot.weekday, minute_of_day: slot.minuteOfDay, occurrences: repeatWeeks,
      status: "active", filled_to: addDaysToKey(slot.dateKey, (count - 1) * 7),
      automatic_payment: postpay ? 1 : 0, payment_consent_at: postpay ? timestamp : null,
      payment_consent_version: postpay ? PAYMENT_CONSENT_VERSION : null, created_at: timestamp, updated_at: timestamp
    });
    skipped.push(...plan.skipped);
    for (const occurrence of plan.bookable) plannedRows.push({
      id: crypto.randomUUID(), reference: bookingReference(tutorOf(env).bookings.referencePrefix), lesson_type_id: lessonType.id, student_id: student.id,
      student_name: student.name, student_email: student.email, student_phone: student.phone,
      student_timezone: timezone, location, notes, starts_at: occurrence.startAt.toISOString(),
      ends_at: occurrence.endAt.toISOString(), status: needsCardSetup ? "pending_payment" : "confirmed", sequence: 0,
      created_at: timestamp, updated_at: timestamp,
      payment_status: needsCardSetup ? "pending" : postpay ? "scheduled" : lessonType.price_cents === 0 ? FREE : "not_required",
      amount_cents: lessonType.price_cents, hold_expires_at: holdExpiresAt, series_id: seriesId,
      payment_consent_at: postpay ? timestamp : null, payment_consent_version: postpay ? PAYMENT_CONSENT_VERSION : null,
      notice_hours: settings.minimumNoticeHours, agreed_same_day_fee_cents: settings.sameDayChangeFeeCents,
      agreed_no_show_fee_cents: settings.noShowFeeCents
    });
  }
  plannedRows.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  // The student's own lessons keep the same free time after each one as
  // anyone else's do.
  const gapMs = settings.lessonBufferMinutes * 60000;
  if (plannedRows.some((row, index) => index && Date.parse(row.starts_at) < Date.parse(plannedRows[index - 1].ends_at) + gapMs)) {
    return fail(
      gapMs
        ? `Two of those lessons are too close together. ${tutorOf(env).shortName} keeps ${settings.lessonBufferMinutes} minutes free after each lesson, so please choose different times.`
        : "Those weekly times overlap on a later date. Please choose different times.",
      409,
      request,
      env
    );
  }
  if (recentLessons + plannedRows.length > 26) {
    return fail("That’s several bookings in a short time. Please wait an hour before adding more.", 429, request, env);
  }
  if (!await claimSelection(env, { rows: plannedRows, series, now, bufferMinutes: settings.lessonBufferMinutes, sessionIdentity, priceSnapshot, availabilityRevision: settings.availabilityRevision, minimumNoticeHours: settings.minimumNoticeHours })) {
    if (!await sameStudentSession(request, env, student)) return fail("Please sign in again.", 401, request, env);
    const usage = await recentBookingUsage(env, student.id, now);
    if (usage.acts >= 5 || usage.lessons + plannedRows.length > 26) {
      return fail("That’s several bookings in a short time. Please wait an hour before adding more.", 429, request, env);
    }
    return json({ review: "selection", error: "A selected time or your lesson terms changed. Nothing has been booked. Please check again." }, 409, request, env);
  }
  if (starts.length === 1 && timezone !== student.timezone) {
    await env.DB.prepare(`UPDATE students SET timezone = ? WHERE id = ? AND ${studentSessionSql()}`)
      .bind(timezone, student.id, ...sessionIdentity).run();
  }
  const ids = JSON.stringify(plannedRows.map((row) => row.id));
  const { results: rows } = await env.DB.prepare("SELECT * FROM bookings WHERE id IN (SELECT value FROM json_each(?)) ORDER BY starts_at").bind(ids).all();
  const first = rows[0];
  const token = await createManageToken(first.id, env.BOOKING_TOKEN_SECRET);
  const selection = {
    booked: rows.map((row) => row.starts_at), skipped: skipped.map((entry) => entry.startAt),
    recurring: wantsRepeat, weeks: wantsRepeat ? repeatWeeks : null, weeklyTimes: series.length
  };
  const singleRun = series.length === 1 ? series[0] : null;
  const payload = {
    booking: publicBooking(first, lessonType, settings), manageUrl: studentManageUrl(env, token), manageToken: token,
    ...(singleRun ? { series: { id: singleRun.id, weeks: repeatWeeks, openEnded: repeatWeeks === null, booked: selection.booked, skipped: selection.skipped } } : { selection })
  };
  if (needsCardSetup) {
    try {
      if (!await sameStudentSession(request, env, student)) {
        await env.DB.batch([
          env.DB.prepare("DELETE FROM bookings WHERE id IN (SELECT value FROM json_each(?)) AND status = 'pending_payment' AND stripe_session_id IS NULL").bind(ids),
          ...series.map((entry) => env.DB.prepare("DELETE FROM booking_series WHERE id = ? AND NOT EXISTS (SELECT 1 FROM bookings WHERE series_id = ?)").bind(entry.id, entry.id))
        ]);
        return fail("Please sign in again.", 401, request, env);
      }
      const session = await createCardSetupSession(env, {
        booking: first, student, customer: student.stripe_customer_id ?? null, customerEmail: student.email,
        seriesId: singleRun?.id, selectionCount: rows.length > 1 ? rows.length : null,
        successUrl: `${payload.manageUrl}&view=lessons&card=saved`, cancelUrl: siteUrl(env, "/book/?cancelled=1"),
        skippedStartAts: selection.skipped
      });
      await env.DB.prepare("UPDATE bookings SET stripe_session_id = ? WHERE id IN (SELECT value FROM json_each(?)) AND status = 'pending_payment'")
        .bind(session.id, ids).run();
      if (!await sameStudentSession(request, env, student)) return fail("Please sign in again.", 401, request, env);
      return json({ ...payload, ...(session.url ? { checkoutUrl: session.url } : { checkoutClientSecret: session.client_secret }) }, 201, request, env);
    } catch (error) {
      await env.DB.batch([
        env.DB.prepare("DELETE FROM bookings WHERE id IN (SELECT value FROM json_each(?)) AND status = 'pending_payment'").bind(ids),
        ...series.map((entry) => env.DB.prepare("DELETE FROM booking_series WHERE id = ? AND NOT EXISTS (SELECT 1 FROM bookings WHERE series_id = ?)").bind(entry.id, entry.id))
      ]);
      console.error("stripe-selection-setup", String(error?.message ?? error));
      return fail("We couldn’t save the card just now. Nothing has been booked; please try again in a moment.", 502, request, env);
    }
  }
  if (!await sameStudentSession(request, env, student)) return fail("Please sign in again.", 401, request, env);
  ctx.waitUntil(notifySelection(env, { rows, lessonType, settings, series, skipped }));
  return json(payload, 201, request, env);
}

async function notifySelection(env, { rows, lessonType, settings, series, skipped }) {
  const manageUrls = {};
  for (const row of rows) manageUrls[row.id] = studentManageUrl(env, await createManageToken(row.id, env.BOOKING_TOKEN_SECRET));
  return notifySeries(env, {
    rows, lessonType, settings, manageUrls, skipped,
    series: series.length === 1 ? series[0] : { id: rows[0].id, oneOff: !series.length, weeklyTimes: series.length,
      occurrences: series.some((entry) => entry.occurrences === null) ? null : rows.length }
  });
}

/**
 * Insert one occurrence of a series. Deliberately the same shape of row as a
 * one-off booking, carrying only `series_id` extra — everything downstream
 * treats it as an ordinary lesson, which is what makes moving or cancelling a
 * single week work without any special case.
 */
/**
 * `paymentState` is the world the occurrence is born into: 'none' for an old
 * pay-in-person run, 'hold' while its first card setup is open, and 'scheduled'
 * for a lesson that will charge the saved card after its end.
 */
// The recipe and bookmark are the optimistic version for a fill. A move or
// another fill changes them even when two writes share the same timestamp.
const SERIES_FILL_GUARD = `status = 'active' AND paused_at IS NULL AND student_id = ? AND lesson_type_id = ?
  AND location = ? AND notes = ? AND weekday = ? AND minute_of_day = ?
  AND occurrences IS ? AND filled_to IS ? AND automatic_payment = ? AND prepaid = ?
  AND payment_consent_at IS ? AND payment_consent_version IS ?`;

function seriesFillValues(series) {
  return [series.student_id, series.lesson_type_id, series.location, series.notes, series.weekday,
    series.minute_of_day, series.occurrences ?? null, series.filled_to ?? null,
    series.automatic_payment, series.prepaid, series.payment_consent_at ?? null, series.payment_consent_version ?? null];
}

function prepareSeriesBookmark(env, series, key, now, sessionIdentity = null, priceSnapshot = null, authorization = null, availabilityRevision = null) {
  return env.DB.prepare(`UPDATE booking_series SET filled_to = ?, updated_at = ? WHERE id = ? AND ${SERIES_FILL_GUARD}
    ${sessionIdentity ? `AND ${studentSessionSql()}` : ""}
    ${priceSnapshot ? `AND ${lessonPriceSnapshotSql()}` : ""}
    ${authorization ? `AND (${authorization.sql})` : ""}
    ${availabilityRevision !== null ? `AND ${availabilityRevisionSql()}` : ""}`)
    .bind(key, now.toISOString(), series.id, ...seriesFillValues(series), ...(sessionIdentity ?? []), ...(priceSnapshot ?? []), ...(authorization?.values ?? []),
      ...(availabilityRevision !== null ? [availabilityRevision] : []));
}

/** Every column a new lesson row is claimed with: a weekly occurrence, or a lesson booked again. */
const LESSON_CLAIM_COLUMNS = [
  "id", "reference", "lesson_type_id", "student_id", "student_name", "student_email", "student_phone",
  "student_timezone", "location", "notes", "starts_at", "ends_at", "status", "sequence", "created_at",
  "updated_at", "payment_status", "amount_cents", "hold_expires_at", "series_id", "payment_consent_at",
  "payment_consent_version", "added_by_teacher", "notice_hours", "agreed_same_day_fee_cents", "agreed_no_show_fee_cents"
];

async function insertOccurrence(env, { series, key, student, lessonType, timezone, location, notes, startAt, endAt, now, paymentState = "none", holdExpiresAt = null, paymentConsentAt = null, paymentConsentVersion = null, bufferMinutes = 0, teacher = false, sessionIdentity = null, priceSnapshot = null, authorization = null, availabilityRevision = null, minimumNoticeHours = null, reservationId = null, agreedTerms = null }) {
  const id = crypto.randomUUID();
  const timestamp = now.toISOString();
  const startsAt = new Date(startAt).toISOString();
  const endsAt = new Date(endAt).toISOString();
  // A week born while the student's price is €0 is free whatever the run
  // agreed; one born after the price rises follows the run's own terms.
  const free = paymentState !== "hold" && lessonType.price_cents === 0;

  const claim = prepareSlotClaim(env, {
    columns: LESSON_CLAIM_COLUMNS,
    values: [
      id,
      bookingReference(tutorOf(env).bookings.referencePrefix),
      lessonType.id,
      student.id,
      student.name,
      student.email,
      student.phone,
      timezone,
      location,
      notes,
      startsAt,
      endsAt,
      paymentState === "hold" ? "pending_payment" : "confirmed",
      0,
      timestamp,
      timestamp,
      paymentState === "hold" ? "pending" : free ? FREE : paymentState === "scheduled" ? "scheduled" : "not_required",
      lessonType.price_cents,
      paymentState === "hold" ? holdExpiresAt : null,
      series.id,
      free ? null : paymentConsentAt,
      free ? null : paymentConsentVersion,
      teacher ? 1 : 0,
      agreedTerms?.noticeHours ?? null,
      agreedTerms?.sameDayFeeCents ?? null,
      agreedTerms?.noShowFeeCents ?? null
    ],
    startAt: startsAt,
    endAt: endsAt,
    studentId: student.id,
    bufferMinutes,
    seriesSnapshot: series,
    sessionIdentity, priceSnapshot, authorization, availabilityRevision, minimumNoticeHours, reservationId
  });

  // Commit the occurrence and bookmark together. Stale jobs may neither add
  // an old appointment nor overwrite the bookmark of a moved/extended recipe.
  const statements = [claim, prepareSeriesBookmark(env, series, key, now, sessionIdentity, priceSnapshot, authorization, availabilityRevision)];
  if (reservationId) statements.push(env.DB.prepare(
    "UPDATE request_limits SET attempts = attempts - 1 WHERE key = ? AND attempts > 0 AND EXISTS (SELECT 1 FROM bookings WHERE id = ?)"
  ).bind(`booking-reserved:${reservationId}`, id));
  const [claimed, advanced] = await env.DB.batch(statements);
  if (!(advanced?.meta?.changes > 0)) return { current: false, id: null };
  // A competing lesson only skips this week; the current recipe still advances.
  if (!(claimed?.meta?.changes > 0)) return { current: true, id: null };
  return { current: true, id };
}

/**
 * Fill a series forward, skipping any week that is not free.
 *
 * `filled_to` moves to the last week *considered*, not the last one booked, so
 * a skipped week is never reconsidered on the next top-up and the run cannot
 * stall on it forever.
 */
/**
 * The weekly runs Inês has placed herself: a student's own run whose day,
 * time or place she has since changed for every week. Kept as a list of run
 * ids in settings, as online-only periods are, so no database needs a
 * migration; it is rewritten with only the runs still going each time one is
 * added. `added_by_teacher` cannot say this: it says who pays how.
 */
const TEACHER_PLACED_RUNS = "teacher_placed_runs";

async function placedByTeacher(env, seriesId) {
  try {
    return Boolean(await env.DB.prepare(
      `SELECT 1 FROM settings s, json_each(s.value) placed
       WHERE s.key = '${TEACHER_PLACED_RUNS}' AND json_valid(s.value) AND placed.value = ? LIMIT 1`
    ).bind(seriesId).first());
  } catch {
    return false;
  }
}

async function fillSeries(env, { series, student, lessonType, fromKey, count, now, paymentState = "none", holdExpiresAt = null, sessionIdentity = null, priceSnapshot = null, authorization = null, availabilityRevision = null, plan = null, reservationId = null }) {
  // New bookings retain the quote already accepted. A nightly extension takes
  // a fresh price, then binds it to both its occurrence and its bookmark.
  if (!priceSnapshot) {
    lessonType = await studentLessonType(env, student.id, lessonType);
    priceSnapshot = lessonPriceSnapshot(student.id, lessonType);
  }
  const teacher = Boolean(series.added_by_teacher);
  // Teacher-placed runs keep her notice and buffer rules when extended.
  // Their payment terms still belong to the student who booked them.
  const hers = teacher || await placedByTeacher(env, series.id);
  const checkedSettings = await loadSettings(env);
  const { lessonBufferMinutes } = checkedSettings;
  availabilityRevision ??= checkedSettings.availabilityRevision;
  const { bookable, skipped } = plan ?? await planOccurrences(env, {
    fromKey,
    minuteOfDay: series.minute_of_day,
    location: series.location,
    count,
    lessonType,
    now,
    teacher: hers
  });

  const ids = [];
  const consideredSkipped = [];
  const pending = [...bookable.map(occurrence => ({ ...occurrence, available: true })),
    ...skipped.map(occurrence => ({ ...occurrence, available: false }))].sort((a, b) => a.key.localeCompare(b.key));
  let currentSeries = series;
  for (const occurrence of pending) {
    if (!occurrence.available) {
      const advanced = await prepareSeriesBookmark(env, currentSeries, occurrence.key, now, sessionIdentity, priceSnapshot, authorization, availabilityRevision).run();
      if (!(advanced?.meta?.changes > 0)) break;
      consideredSkipped.push(occurrence);
      currentSeries = { ...currentSeries, filled_to: occurrence.key };
      continue;
    }
    const { current, id } = await insertOccurrence(env, {
      series: currentSeries,
      key: occurrence.key,
      student,
      lessonType,
      timezone: student.timezone,
      location: series.location,
      notes: series.notes,
      startAt: occurrence.startAt,
      endAt: occurrence.endAt,
      now,
      paymentState,
      holdExpiresAt,
      paymentConsentAt: series.payment_consent_at ?? null,
      paymentConsentVersion: series.payment_consent_version ?? null,
      // Her own weekly slot keeps the spacing she chose, as a single lesson
      // she adds does.
      bufferMinutes: hers ? 0 : lessonBufferMinutes,
      teacher,
      sessionIdentity, priceSnapshot, authorization, availabilityRevision, minimumNoticeHours: hers ? null : checkedSettings.minimumNoticeHours, reservationId,
      agreedTerms: { noticeHours: checkedSettings.minimumNoticeHours, sameDayFeeCents: checkedSettings.sameDayChangeFeeCents, noShowFeeCents: checkedSettings.noShowFeeCents }
    });

    if (!current) break;
    if (id) ids.push(id);
    else consideredSkipped.push({ key: occurrence.key, startAt: occurrence.startAt.toISOString(), reason: "Taken while booking." });
    currentSeries = { ...currentSeries, filled_to: occurrence.key };
  }

  // The weeks it booked, read once.
  const rows = ids.length
    ? (await env.DB.prepare("SELECT * FROM bookings WHERE id IN (SELECT value FROM json_each(?)) ORDER BY starts_at")
        .bind(JSON.stringify(ids)).all()).results ?? []
    : [];
  return { rows, skipped: consideredSkipped };
}

/**
 * What a repeat would actually book, without booking it. Availability is
 * already public, so this preview is public too; identity is still required by
 * the create route where a lesson is actually written. As in /availability, a
 * signed-in student's own unfinished card setup does not count against them.
 *
 * The student sees the skipped weeks before they commit rather than after, so
 * "eight weeks" never quietly turns into seven in their inbox.
 */
async function handleSeriesPreview(request, env) {
  const body = await readJson(request);
  const weeks = normaliseWeeks(body.weeks);
  if (weeks === undefined) {
    return fail(`Choose ${SERIES_LENGTHS.join(", ")} weeks, or every week.`, 400, request, env);
  }

  const lessonType = await loadLessonType(env, cleanText(body.lessonType, 40) || "single");
  if (!lessonType) return fail("That lesson type is not available.", 400, request, env);

  const start = new Date(body.startAt);
  if (Number.isNaN(start.getTime())) return fail("That time couldn’t be understood.", 400, request, env);

  const slot = slotOf(start);
  const now = new Date();
  const count = weeks ?? OPEN_ENDED_HORIZON_WEEKS;
  const student = await currentStudent(request, env);

  const { bookable, skipped } = await planOccurrences(env, {
    fromKey: slot.dateKey,
    minuteOfDay: slot.minuteOfDay,
    count,
    lessonType,
    now,
    ignoreHoldsOf: student?.id ?? null,
    location: normaliseLocation(body.location)
  });

  return json(
    {
      weeks,
      openEnded: weeks === null,
      bookable: bookable.map((o) => o.startAt.toISOString()),
      skipped: skipped.map((o) => o.startAt)
    },
    200,
    request,
    env
  );
}

/**
 * Stop a series. The lessons already booked are left alone unless the student
 * asks for them too: someone who wants to stop repeating usually still intends
 * to come to the ones in their calendar, and silently cancelling those would be
 * the worse mistake of the two.
 */
async function handleStopSeries(request, env, ctx, seriesId) {
  const student = await currentStudent(request, env);
  if (!student) return fail("Please sign in.", 401, request, env);

  const series = await env.DB.prepare("SELECT * FROM booking_series WHERE id = ? AND student_id = ?")
    .bind(seriesId, student.id)
    .first();
  if (!series) return fail("That repeating booking couldn’t be found.", 404, request, env);

  const body = await readJson(request);
  const bearer = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const identity = [student.id, student.session_version ?? 0, await sessionHash(bearer)];
  const cancelRemaining = body.cancelRemaining === true;
  const now = new Date();
  let cancelled = 0;
  let kept = 0;
  let refunded = 0;
  let pendingRefunds = 0;

  // End extension before reading the cancellation set. An occurrence committed
  // first is included below; a stale nightly fill cannot add one afterwards.
  const stopped = await env.DB.prepare(`UPDATE booking_series SET status = 'ended', ended_at = ?, paused_at = NULL, paused_until = NULL, updated_at = ?
    WHERE id = ? AND student_id = ? AND status = 'active' AND ${studentSessionSql()}`)
    .bind(now.toISOString(), now.toISOString(), seriesId, student.id, ...identity)
    .run();
  if (!(stopped?.meta?.changes > 0)) {
    const stillEnded = await env.DB.prepare(
      `SELECT 1 AS ok FROM booking_series WHERE id = ? AND student_id = ? AND status = 'ended' AND ${studentSessionSql()}`
    ).bind(seriesId, student.id, ...identity).first();
    if (!stillEnded) return fail("Please sign in again.", 401, request, env);
  }

  if (cancelRemaining) {
    const { results } = await env.DB.prepare(
      "SELECT * FROM bookings WHERE series_id = ? AND status = 'confirmed' AND starts_at > ? ORDER BY starts_at"
    )
      .bind(seriesId, now.toISOString())
      .all();

    // A bulk action must not become a shortcut around the 14-hour rule. Keep
    // any occurrence inside the fee window; the student can still cancel it
    // individually and pay the fee.
    const settings = await loadSettings(env);
    const plan = planSeriesCancellation(results ?? [], new Date(), settings.minimumNoticeHours);
    kept = plan.kept.length;
    // Too close to cancel, so still on: the email names them.
    const keptRows = plan.kept;
    const lessonType = await env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?")
      .bind(series.lesson_type_id)
      .first();

    const cancelledRows = [];
    let accountChanged = false;
    for (const { row, refund } of plan.cancellable) {
      const current = await currentStudent(request, env);
      if (!current || current.id !== student.id || (current.session_version ?? 0) !== (student.session_version ?? 0)) {
        accountChanged = true;
        break;
      }
      // Earlier refunds may take time. Each remaining occurrence must still
      // be outside the free-change window when its own cancellation starts.
      const cancellationNow = new Date();
      if (Date.parse(row.starts_at) <= cancellationNow.getTime() || changePolicy(row, cancellationNow, settings.minimumNoticeHours).late) {
        kept++;
        keptRows.push(row);
        continue;
      }
      if (refund) {
        if (!await claimRefund(env, row, "student", null, identity, null, settings.availabilityRevision)) { kept++; continue; }
        const updated = await completeRefund(env, row.id);
        if (!updated || updated.refused) { kept++; if (!updated) pendingRefunds++; continue; }
        cancelledRows.push(updated); cancelled++; refunded++;
        continue;
      }
      const result = await env.DB.prepare(
        `UPDATE bookings SET status = 'cancelled', cancelled_at = ?, cancelled_by = 'student',
           sequence = sequence + 1, updated_at = ?
         WHERE id = ? AND status = 'confirmed' AND sequence = ? AND payment_status != 'processing'
           AND payment_status = ? AND amount_cents IS ? AND payment_consent_at IS ?
           AND payment_consent_version IS ? AND charge_started_at IS ?
           AND ${studentSessionSql()} AND ${availabilityRevisionSql()}`
      )
        .bind(cancellationNow.toISOString(), cancellationNow.toISOString(), row.id, row.sequence,
          row.payment_status, row.amount_cents ?? null, row.payment_consent_at ?? null,
          row.payment_consent_version ?? null, row.charge_started_at ?? null, ...identity, settings.availabilityRevision)
        .run();
      if (!(result?.meta?.changes > 0)) { kept++; continue; }
      cancelledRows.push(await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(row.id).first());
      cancelled += 1;
    }

    // One message each way, not one per lesson: a dozen occurrences used to mean
    // two dozen simultaneous requests to the mail provider, and its rate limit
    // drops most of them without saying so.
    if (cancelledRows.length) {
      ctx.waitUntil(notifySeriesCancelled(env, { rows: cancelledRows, kept: keptRows, lessonType, settings }));
      ctx.waitUntil(notifyWaitlist(env, { freedSlot: { startAt: cancelledRows[0].starts_at, endAt: cancelledRows[0].ends_at, location: cancelledRows[0].location } }));
    }
    // A refund already claimed is committed work and can finish safely. Once
    // recovery wins, later rows must not acquire a new cancellation claim.
    const current = await currentStudent(request, env);
    if (accountChanged || !current || current.id !== student.id ||
        (current.session_version ?? 0) !== (student.session_version ?? 0)) {
      return fail("Your account changed. Please sign in again to review the remaining lessons.", 401, request, env);
    }
  }

  return json({ ok: true, stopped: true, cancelled, kept, refunded, pendingRefunds }, 200, request, env);
}

function reviewSeriesDates(request, env) {
  return json({ review: "dates", error: "The weekly dates have changed. Nothing has moved. Check the dates and choose a time again." }, 409, request, env);
}

/**
 * Move every future occurrence of an active sequence to a new weekly slot.
 *
 * The availability preview necessarily happens before the write, so the write
 * repeats the conflict check for the complete proposed run. One CTE-backed
 * UPDATE moves every row or none: a cancellation, individual move, or newly
 * claimed slot arriving during the preview cannot leave half a sequence on the
 * old schedule and half on the new one.
 */
async function handleRescheduleSeries(request, env, ctx, seriesId) {
  const student = await currentStudent(request, env);
  if (!student) return fail("Please sign in.", 401, request, env);
  const bearer = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const sessionIdentity = [student.id, student.session_version ?? 0, await sessionHash(bearer)];

  const series = await env.DB.prepare(
    "SELECT * FROM booking_series WHERE id = ? AND student_id = ? AND status = 'active'"
  )
    .bind(seriesId, student.id)
    .first();
  if (!series) return fail("That recurring lesson couldn’t be found.", 404, request, env);

  let now = new Date();
  let nowIso = now.toISOString();
  const { results } = await env.DB.prepare(
    "SELECT * FROM bookings WHERE series_id = ? AND status = 'confirmed' AND starts_at > ? ORDER BY starts_at"
  )
    .bind(seriesId, nowIso)
    .all();
  // Moving a whole run must not become a route around the 14-hour rule: a
  // lesson inside the window stays where it is, and the rest of the run moves.
  const settings = await loadSettings(env);
  const { minimumNoticeHours, lessonBufferMinutes, availabilityRevision } = settings;
  const gapMs = lessonBufferMinutes * 60000;
  const kept = (results ?? []).filter((row) => changePolicy(row, now, minimumNoticeHours).late);
  const rows = (results ?? []).filter((row) => !kept.includes(row));
  if (!rows.length) {
    return fail(
      kept.length
        ? `Your next lesson is less than ${minimumNoticeHours} hours away, so it stays where it is. There are no later lessons in this sequence to move yet.`
        : "There are no upcoming lessons in this sequence to move.",
      409,
      request,
      env
    );
  }

  const body = await readJson(request);
  if (!await sameStudentSession(request, env, student)) return fail("Please sign in again.", 401, request, env);
  const requestedStart = new Date(body.startAt);
  if (Number.isNaN(requestedStart.getTime())) return fail("That time couldn’t be understood.", 400, request, env);

  // The chosen slot belongs to the first moving lesson. Even when the
  // count agrees, a different set of lessons would shift the reviewed dates.
  const expected = body.expectedMoving;
  if (expected !== undefined && (!Array.isArray(expected) || expected.length !== rows.length ||
      rows.some((row, i) => typeof expected[i] !== "string" || Date.parse(expected[i]) !== Date.parse(row.starts_at)))) {
    return reviewSeriesDates(request, env);
  }

  const previousLessonType = await env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?")
    .bind(series.lesson_type_id)
    .first();
  const lessonTypeId = cleanText(body.lessonType, 40) || series.lesson_type_id;
  const lessonType = await loadLessonType(env, lessonTypeId);
  if (!lessonType) return fail("That lesson type is not available.", 400, request, env);
  const location = normaliseLocation(body.location, series.location);

  const currentLessonTypes = new Map([[previousLessonType.id, previousLessonType]]);
  for (const row of rows) {
    if (!currentLessonTypes.has(row.lesson_type_id)) {
      currentLessonTypes.set(
        row.lesson_type_id,
        await env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?").bind(row.lesson_type_id).first()
      );
    }
    const currentLessonType = currentLessonTypes.get(row.lesson_type_id);
    const typeChangeProblem = lessonTypeChangeProblem(row, currentLessonType, lessonType, tutorOf(env));
    if (typeChangeProblem) return fail(typeChangeProblem, 409, request, env);
  }

  const requestedSlot = slotOf(requestedStart);
  // Each lesson keeps its own week of the run, counted from the first one
  // moving as her every-week change counts them (the week it sits nearest, a
  // lesson moved on its own included), so a week the student cancelled, or
  // one skipped when the run was booked, stays out. Laid out one after
  // another, the lessons closed every gap: cancelled weeks were booked again
  // and the run's last weeks dropped, for the nightly top-up to add back.
  // Never two in one week: a lesson the count would double up takes the next.
  const anchorKey = slotOf(rows[0].starts_at).dateKey;
  const weekOf = (key) => Math.round(daysBetweenKeys(anchorKey, key) / 7);
  const weeks = [];
  for (const row of rows) {
    weeks.push(Math.max(weekOf(slotOf(row.starts_at).dateKey), weeks.length ? weeks[weeks.length - 1] + 1 : 0));
  }
  const occurrences = weeks.map((week) => occurrenceInstants({
    fromKey: addDaysToKey(requestedSlot.dateKey, week * 7),
    minuteOfDay: requestedSlot.minuteOfDay,
    count: 1
  })[0]);
  if (occurrences.some((occurrence) => !occurrence)) return fail("That weekly schedule couldn’t be understood.", 400, request, env);
  // The bookmark keeps its week as well, so the top-up carries on from where
  // it had got to and never adds again a week it had already considered.
  const lastWeek = weeks[weeks.length - 1];
  const filledTo = addDaysToKey(requestedSlot.dateKey, 7 * (
    series.filled_to && parseDateKey(series.filled_to) ? Math.max(weekOf(series.filled_to), lastWeek) : lastWeek
  ));

  const planned = [];
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    const occurrence = occurrences[index];
    const actualSlot = slotOf(occurrence.startAt);
    if (actualSlot.dateKey !== occurrence.key || actualSlot.minuteOfDay !== requestedSlot.minuteOfDay) {
      return fail("That weekly time does not exist on a clock-change day. Choose another time.", 409, request, env);
    }
    const check = await isSlotBookable(env, {
      startAt: occurrence.startAt.toISOString(),
      lessonType,
      now,
      ignoreSeriesId: seriesId,
      location,
      ignoreHorizon: true
    });
    if (!check.ok) {
      return fail(
        `${formatShort(occurrence.startAt, homeZone())} is not free for the new weekly time. Choose another day or time.`,
        409,
        request,
        env
      );
    }
    // The availability check ignored the whole sequence, including a lesson
    // that is staying where it is.
    const clash = kept.find((late) => Date.parse(late.starts_at) < check.endAt.getTime() + gapMs && Date.parse(late.ends_at) + gapMs > occurrence.startAt.getTime());
    if (clash) {
      return fail(
        `${formatShort(occurrence.startAt, homeZone())} overlaps your lesson on ${formatShort(new Date(clash.starts_at), homeZone())}, which stays where it is. Choose another day or time.`,
        409,
        request,
        env
      );
    }
    const amountCents = await priceForMove(env, row, lessonType);
    const freeProblem = freeLengthProblem(row, amountCents);
    if (freeProblem) return fail(freeProblem, 409, request, env);
    if (row.lesson_type_id !== lessonType.id && body.expectedPriceCents !== amountCents) {
      return fail("Please reload and review the changed lesson price. If this run has different lesson lengths or rates, move those lessons individually.", 409, request, env);
    }
    planned.push({
      id: row.id,
      oldStart: row.starts_at,
      oldLessonType: row.lesson_type_id,
      oldLocation: row.location,
      oldSequence: row.sequence,
      oldPaymentStatus: row.payment_status,
      oldAmount: row.amount_cents ?? null,
      oldConsentVersion: row.payment_consent_version ?? null,
      startAt: occurrence.startAt.toISOString(),
      endAt: check.endAt.toISOString(),
      amountCents,
      key: occurrence.key
    });
  }

  // A streamed request or the weekly preview may cross the notice boundary.
  // Refuse this stale plan instead of moving a lesson the next read must keep.
  now = new Date();
  nowIso = now.toISOString();
  if (rows.some(row => Date.parse(row.starts_at) <= now.getTime() || changePolicy(row, now, minimumNoticeHours).late)) {
    return reviewSeriesDates(request, env);
  }
  if (planned.some(entry => Date.parse(entry.startAt) < now.getTime() + minimumNoticeHours * 3600000)) {
    return fail("That new weekly time is now too soon to book. Please reload and choose a later time.", 409, request, env);
  }

  // D1 allows only 100 bound parameters per statement. JSON keeps a whole
  // ongoing run in one atomic move without exhausting that limit after nine
  // lessons, and carries each occurrence's optimistic sequence as well.
  const proposed = JSON.stringify(planned.map(entry => ({
    ...entry,
    // The span that must be clear of other lessons: the lesson plus its gap.
    guardStart: new Date(Date.parse(entry.startAt) - gapMs).toISOString(),
    guardEnd: new Date(Date.parse(entry.endAt) + gapMs).toISOString()
  })));

  const changedLength = planned.find(entry => entry.oldLessonType !== lessonType.id);
  const movePriceSnapshot = changedLength
    ? lessonPriceSnapshot(student.id, { ...lessonType, price_cents: changedLength.amountCents })
    : null;
  const moveBookings = env.DB.prepare(
    `WITH proposed AS MATERIALIZED (
       SELECT json_extract(value, '$.id') AS id, json_extract(value, '$.oldStart') AS old_start,
         json_extract(value, '$.oldLessonType') AS old_lesson_type, json_extract(value, '$.oldLocation') AS old_location,
         json_extract(value, '$.oldSequence') AS old_sequence,
         json_extract(value, '$.oldPaymentStatus') AS old_payment_status,
         json_extract(value, '$.oldAmount') AS old_amount, json_extract(value, '$.oldConsentVersion') AS old_consent_version,
         json_extract(value, '$.startAt') AS new_start, json_extract(value, '$.endAt') AS new_end,
         json_extract(value, '$.amountCents') AS new_amount,
         json_extract(value, '$.guardStart') AS guard_start, json_extract(value, '$.guardEnd') AS guard_end
       FROM json_each(?)
     )
     UPDATE bookings
     SET lesson_type_id = ?, location = ?, previous_starts_at = starts_at,
         price_override = CASE WHEN lesson_type_id = ? THEN price_override ELSE 0 END,
         starts_at = (SELECT new_start FROM proposed WHERE id = bookings.id),
         ends_at = (SELECT new_end FROM proposed WHERE id = bookings.id),
         amount_cents = (SELECT new_amount FROM proposed WHERE id = bookings.id),
         ${FREE_ON_ZERO("(SELECT new_amount FROM proposed WHERE id = bookings.id)")},
         sequence = sequence + 1, reschedule_count = reschedule_count + 1,
         same_day_change = 0, updated_at = ?
     WHERE series_id = ? AND status = 'confirmed' AND starts_at > ?
       AND EXISTS (
         SELECT 1 FROM proposed p
         WHERE p.id = bookings.id AND p.old_start = bookings.starts_at
           AND p.old_lesson_type = bookings.lesson_type_id AND p.old_location = bookings.location
           AND p.old_sequence = bookings.sequence
           AND p.old_payment_status = bookings.payment_status AND p.old_amount IS bookings.amount_cents
           AND p.old_consent_version IS bookings.payment_consent_version
       )
       AND (SELECT COUNT(*) FROM bookings current
            WHERE current.series_id = ? AND current.status = 'confirmed' AND current.starts_at > ?) = ?
       AND (SELECT COUNT(*) FROM bookings current
            JOIN proposed p ON p.id = current.id AND p.old_start = current.starts_at
              AND p.old_lesson_type = current.lesson_type_id AND p.old_location = current.location
              AND p.old_sequence = current.sequence
              AND p.old_payment_status = current.payment_status AND p.old_amount IS current.amount_cents
              AND p.old_consent_version IS current.payment_consent_version
            WHERE current.series_id = ? AND current.status = 'confirmed' AND current.starts_at > ?) = ?
       AND (SELECT status FROM booking_series WHERE id = ? AND student_id = ?) = 'active'
       AND ${studentSessionSql()}
       AND ${availabilityRevisionSql()}
       ${movePriceSnapshot ? `AND ${lessonPriceSnapshotSql()}` : ""}
       AND NOT EXISTS (SELECT 1 FROM bookings processing WHERE processing.series_id = bookings.series_id
         AND processing.status = 'confirmed' AND processing.payment_status = 'processing')
       AND NOT EXISTS (
         SELECT 1 FROM bookings other JOIN proposed p
           ON other.starts_at < p.guard_end AND other.ends_at > p.guard_start
         WHERE (other.status = 'confirmed'
                OR (other.status = 'pending_payment' AND other.hold_expires_at > ?))
           AND other.id NOT IN (SELECT id FROM proposed)
       )`
  ).bind(
    proposed,
    lessonType.id,
    location,
    lessonType.id,
    nowIso,
    seriesId,
    nowIso,
    seriesId,
    nowIso,
    // Every upcoming lesson, including any staying inside the 14-hour window.
    planned.length + kept.length,
    seriesId,
    nowIso,
    planned.length,
    seriesId,
    student.id,
    ...sessionIdentity,
    availabilityRevision,
    ...(movePriceSnapshot ?? []),
    nowIso
  );

  // The recipe only moves if the first statement produced every expected row.
  const updateSeries = env.DB.prepare(
    `WITH expected AS MATERIALIZED (
       SELECT json_extract(value, '$.id') AS id, json_extract(value, '$.startAt') AS new_start,
         json_extract(value, '$.endAt') AS new_end FROM json_each(?)
     )
     UPDATE booking_series
     SET lesson_type_id = ?, location = ?, weekday = ?, minute_of_day = ?, filled_to = ?, updated_at = ?
     WHERE id = ? AND student_id = ? AND status = 'active'
       AND ${studentSessionSql()}
       AND changes() = ?
       AND (SELECT COUNT(*) FROM bookings b JOIN expected e
            ON e.id = b.id AND e.new_start = b.starts_at AND e.new_end = b.ends_at
            WHERE b.series_id = ? AND b.status = 'confirmed') = ?`
  ).bind(
    proposed,
    lessonType.id,
    location,
    requestedSlot.weekday,
    requestedSlot.minuteOfDay,
    filledTo,
    nowIso,
    seriesId,
    student.id,
    ...sessionIdentity,
    planned.length,
    seriesId,
    planned.length
  );

  // Moved by the student, the run is on a time they chose within her hours
  // again, so it is no longer one she placed (see `fillSeries`).
  const forgetPlaced = env.DB.prepare(
    `UPDATE settings SET value = (SELECT json_group_array(placed.value) FROM json_each(settings.value) placed WHERE placed.value != ?)
     WHERE key = '${TEACHER_PLACED_RUNS}' AND json_valid(value) AND changes() = 1`
  ).bind(seriesId);
  const [bookingResult, seriesResult] = await env.DB.batch([moveBookings, updateSeries, forgetPlaced]);
  if (
    (bookingResult?.meta?.changes ?? 0) !== planned.length ||
    (seriesResult?.meta?.changes ?? 0) !== 1
  ) {
    if (!await sameStudentSession(request, env, student)) return fail("Please sign in again.", 401, request, env);
    return fail("That sequence or one of its times has just changed. Please reload and try again.", 409, request, env);
  }

  // Needs you, as for a single lesson: only the rows this move wrote, each on
  // the sequence it wrote, so a lesson kept inside 14 hours is never stamped.
  try {
    await env.DB.prepare(
      `UPDATE bookings SET student_changed_at = ? WHERE series_id = ?
         AND EXISTS (SELECT 1 FROM json_each(?) p WHERE json_extract(p.value, '$.id') = bookings.id
           AND json_extract(p.value, '$.oldSequence') + 1 = bookings.sequence)`
    ).bind(nowIso, seriesId, proposed).run();
  } catch (error) {
    console.warn("student-changed-at", seriesId, String(error));
  }

  const placeholders = planned.map(() => "?").join(", ");
  const { results: updatedResults } = await env.DB.prepare(
    `SELECT * FROM bookings WHERE id IN (${placeholders}) ORDER BY starts_at`
  )
    .bind(...planned.map((entry) => entry.id))
    .all();
  const updatedRows = updatedResults ?? [];
  const updatedSeries = await env.DB.prepare("SELECT * FROM booking_series WHERE id = ?").bind(seriesId).first();
  const manageUrls = {};
  for (const row of updatedRows) {
    const token = await createManageToken(row.id, env.BOOKING_TOKEN_SECRET);
    manageUrls[row.id] = studentManageUrl(env, token);
  }
  if (!await sameStudentSession(request, env, student)) return fail("Please sign in again.", 401, request, env);

  ctx.waitUntil(
    notifySeries(env, {
      rows: updatedRows,
      lessonType,
      settings,
      series: updatedSeries,
      manageUrls,
      skipped: [],
      reason: "moved",
      kept
    })
  );

  return json(
    {
      ok: true,
      moved: updatedRows.length,
      // Start times of lessons left where they are, inside the 14-hour window.
      kept: kept.map((row) => row.starts_at),
      bookings: updatedRows.map((row) => publicBooking(row, lessonType, settings))
    },
    200,
    request,
    env
  );
}

async function handleGetBooking(request, env, token) {
  const row = await getBookingByToken(env, token);
  if (!row) return fail("That booking link is not valid.", 404, request, env);

  const [lessonType, settings, durationPrices] = await Promise.all([
    env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?").bind(row.lesson_type_id).first(),
    loadSettings(env),
    row.student_id ? studentRates(env, row.student_id) : {}
  ]);

  const effectiveNotice = bookingNoticeHours(row, settings);
  const effectiveFee = bookingSameDayFeeCents(row, settings);
  const policy = changePolicy(row, new Date(), effectiveNotice);
  const [offer, card] = await Promise.all([
    // Only a cancelled lesson is ever offered Book again; the write decides for real.
    row.status === "cancelled" ? rebookOffer(env, row, settings) : { canRebook: false },
    // Only a lesson Inês added and is paid to her directly is offered a card here.
    lessonCardOffer(env, row, settings)
  ]);

  return json(
    {
      booking: managedBooking(row, lessonType, settings),
      ...offer,
      ...(card ? { cardOffer: { priceCents: card.priceCents, everyWeek: card.everyWeek, replacesCard: card.replacesCard } } : {}),
      isPast: new Date(row.ends_at) <= new Date(),
      // The field keeps its original name for the site; it now means "inside
      // the agreed notice window". A saved-card booking charges the fee automatically.
      sameDayFeeApplies: policy.feeApplies && effectiveFee > 0,
      sameDayFeeAutomatic: policy.scheduled,
      changeLocked: policy.locked,
      refundOnCancel: policy.refundOnCancel,
      recurring: Boolean(row.series_id),
      durationPrices,
      paymentsDue: {
        lesson: row.payment_status === "payment_due" ? row.charged_cents ?? row.amount_cents : null,
        sameDayFee: row.same_day_fee_status === "payment_due" ? row.same_day_fee_cents : null
      }
    },
    200,
    request,
    env
  );
}

async function handleReschedule(request, env, ctx, token) {
  const row = await getBookingByToken(env, token);
  if (!row) return fail("That booking link is not valid.", 404, request, env);
  if (row.status === "cancelled") return fail("That lesson has already been cancelled.", 409, request, env);

  let now = new Date();
  if (new Date(row.ends_at) <= now) return fail(`That lesson has already ended. Please email ${tutorOf(env).shortName}.`, 409, request, env);

  // Only an older already-paid lesson is locked. A current saved-card lesson
  // stays changeable and the EUR 5 fee is charged below.
  const settings = await loadSettings(env);
  const effectiveNotice = bookingNoticeHours(row, settings);
  const effectiveFee = bookingSameDayFeeCents(row, settings);
  let policy = changePolicy(row, now, effectiveNotice);
  if (policy.locked) {
    return fail(
      `This lesson is less than ${effectiveNotice} hours away, so it can’t be moved. If something has happened, reply to your confirmation email and ${tutorOf(env).shortName} will help.`,
      409,
      request,
      env
    );
  }

  const body = await readJson(request);
  const previousLessonType = await env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?").bind(row.lesson_type_id).first();
  const lessonTypeId = cleanText(body.lessonType, 40) || row.lesson_type_id;
  const lessonType = await loadLessonType(env, lessonTypeId);
  if (!lessonType) return fail("That lesson type is not available.", 400, request, env);
  const location = normaliseLocation(body.location, row.location);

  const sameTime = Number.isFinite(Date.parse(body.startAt)) && Date.parse(body.startAt) === Date.parse(row.starts_at) && lessonType.id === row.lesson_type_id;
  if (sameTime && location === row.location) {
    return json({ booking: publicBooking(row, lessonType, settings), sameDayFeeApplied: false }, 200, request, env);
  }

  const typeChangeProblem = lessonTypeChangeProblem(row, previousLessonType, lessonType, tutorOf(env));
  if (typeChangeProblem) return fail(typeChangeProblem, 409, request, env);
  const placeProblem = onlineOnlyProblem(settings, body.startAt, new Date(Date.parse(body.startAt) + lessonType.duration_minutes * 60000), location);
  if (placeProblem) return fail(placeProblem, 409, request, env);

  // Switching only between online and Porto keeps the time the lesson already
  // holds, so the notice window and published hours, which judge a new time,
  // do not apply. The overlap guard in the write below still does.
  const check = sameTime
    ? { ok: true, endAt: new Date(row.ends_at) }
    : await isSlotBookable(env, { startAt: body.startAt, lessonType, now, ignoreBookingId: row.id, location });
  if (!check.ok) return fail(check.reason, 409, request, env);

  const startsAt = new Date(body.startAt).toISOString();
  const endsAt = check.endAt.toISOString();
  const amountCents = await priceForMove(env, row, lessonType);
  const freeProblem = freeLengthProblem(row, amountCents);
  if (freeProblem) return fail(freeProblem, 409, request, env);
  if (body.expectedPriceCents !== undefined && body.expectedPriceCents !== amountCents) {
    return fail("Please reload and review the lesson price before confirming.", 409, request, env);
  }

  // A new time keeps the free gap from other lessons. A lesson keeping its own
  // time (a location-only change) is not held to a gap its neighbours were
  // booked without.
  const gapMs = sameTime ? 0 : settings.lessonBufferMinutes * 60000;
  const guardStart = new Date(Date.parse(startsAt) - gapMs).toISOString();
  const guardEnd = new Date(Date.parse(endsAt) + gapMs).toISOString();
  const timeChanged = startsAt !== row.starts_at || endsAt !== row.ends_at;

  // The notice boundary may have passed while the student reviewed the fee
  // or while this request checked the new time. Charge only the quote their
  // current page accepted; older clients may omit it as before.
  now = new Date();
  if (new Date(row.ends_at) <= now) return fail(`That lesson has already ended. Please email ${tutorOf(env).shortName}.`, 409, request, env);
  policy = changePolicy(row, now, effectiveNotice);
  if (policy.locked) return fail("That lesson is now inside the change window and cannot be moved. Please reload.", 409, request, env);
  if (!sameTime && Date.parse(startsAt) < now.getTime() + settings.minimumNoticeHours * 3600000) {
    return fail("That new time is now too soon to book. Please reload and choose a later time.", 409, request, env);
  }
  const sameDay = policy.feeApplies && effectiveFee > 0 ? 1 : 0;
  if (body.expectedLateFeeCents !== undefined && body.expectedLateFeeCents !== (sameDay ? effectiveFee : 0)) {
    return fail("The change fee has changed. Please review it before confirming.", 409, request, env);
  }

  // Same gap as creating a booking: the check above and this write are two
  // statements, and a lesson can be claimed between them.
  /*
   * The row must still be exactly where the handler found it. Six round trips
   * happen between reading it and writing it, and without these two extra
   * conditions both of the obvious races land: a cancel arriving in that window
   * was overwritten — the lesson moved after it was cancelled, and the calendar
   * invite brought it back — and two simultaneous moves both reported success
   * while only one of them was true.
   */
  const moved = await env.DB.prepare(
    `UPDATE bookings SET lesson_type_id = ?, location = ?, starts_at = ?, ends_at = ?, previous_starts_at = ?,
       price_override = CASE WHEN lesson_type_id = ? THEN price_override ELSE 0 END,
       amount_cents = ?, sequence = sequence + 1, reschedule_count = reschedule_count + 1,
       ${FREE_ON_ZERO("?")},
       same_day_change = ?,
       same_day_fee_status = CASE
         WHEN ? = 1 AND payment_status = 'scheduled' AND same_day_fee_status = 'not_required' THEN 'scheduled'
         ELSE same_day_fee_status END,
       same_day_fee_cents = CASE
         WHEN ? = 1 AND payment_status = 'scheduled' AND same_day_fee_cents IS NULL THEN ?
         ELSE same_day_fee_cents END,
       attendance_status = CASE WHEN ? = 1 AND payment_status = 'scheduled' AND charge_started_at IS NULL THEN 'expected' ELSE attendance_status END,
       no_show_marked_at = CASE WHEN ? = 1 AND payment_status = 'scheduled' AND charge_started_at IS NULL THEN NULL ELSE no_show_marked_at END,
       updated_at = ?
     WHERE id = ?
       AND status = 'confirmed'
       AND starts_at = ?
       AND lesson_type_id = ?
       AND sequence = ? AND payment_status != 'processing'
       AND payment_status = ? AND amount_cents IS ? AND payment_consent_at IS ?
       AND payment_consent_version IS ? AND charge_started_at IS ?
       AND ${availabilityRevisionSql()}
       ${row.lesson_type_id !== lessonType.id ? `AND ${lessonPriceSnapshotSql()}` : ""}
       AND NOT EXISTS (
         SELECT 1 FROM bookings other
         WHERE (other.status = 'confirmed' OR (other.status = 'pending_payment' AND other.hold_expires_at > ?))
           AND other.id != bookings.id
           AND other.starts_at < ? AND other.ends_at > ?
       )`
  )
    .bind(
      lessonType.id,
      location,
      startsAt,
      endsAt,
      row.starts_at,
      lessonType.id,
      amountCents,
      amountCents, amountCents, amountCents,
      sameDay,
      sameDay,
      sameDay,
      effectiveFee,
      timeChanged ? 1 : 0,
      timeChanged ? 1 : 0,
      now.toISOString(),
      row.id,
      row.starts_at,
      row.lesson_type_id,
      row.sequence,
      row.payment_status,
      row.amount_cents ?? null,
      row.payment_consent_at ?? null,
      row.payment_consent_version ?? null,
      row.charge_started_at ?? null,
      settings.availabilityRevision,
      ...(row.lesson_type_id !== lessonType.id ? lessonPriceSnapshot(row.student_id, { ...lessonType, price_cents: amountCents }) : []),
      now.toISOString(),
      guardEnd,
      guardStart
    )
    .run();

  if ((moved?.meta?.changes ?? 0) === 0) {
    // Say which it was, rather than blaming the slot for a cancellation.
    const current = await env.DB.prepare("SELECT status FROM bookings WHERE id = ?").bind(row.id).first();
    if (current?.status === "cancelled") {
      return fail("That lesson has been cancelled, so it can’t be moved.", 409, request, env);
    }
    return fail("That lesson has just changed. Please reload and try again.", 409, request, env);
  }

  /*
   * Tell Inês the student changed it (Needs you, three days). A separate
   * statement so the fee SQL above is untouched and a missing column only
   * loses the note, never the change; the new sequence means it can never
   * land on a later version someone else wrote.
   */
  try {
    await env.DB.prepare("UPDATE bookings SET student_changed_at = ? WHERE id = ? AND sequence = ?")
      .bind(now.toISOString(), row.id, row.sequence + 1).run();
  } catch (error) {
    console.warn("student-changed-at", row.id, String(error));
  }

  const updated = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(row.id).first();
  const manageUrl = studentManageUrl(env, token);

  if (updated.same_day_fee_status === "scheduled") {
    ctx.waitUntil(chargeOneSameDayFee(env, updated.id));
  }

  ctx.waitUntil(
    notify(env, {
      event: "rescheduled",
      row: updated,
      lessonType,
      settings,
      manageUrl,
      previousStartsAt: row.starts_at,
      previousLessonType,
      lateChange: policy.late
    })
  );

  return json(
    { booking: publicBooking(updated, lessonType, settings), sameDayFeeApplied: Boolean(sameDay) },
    200,
    request,
    env
  );
}

async function claimRefund(env, row, requestedBy, cancellationMessage = null, identity = null, authorization = null, availabilityRevision = null) {
  if (!stripeReady(env)) return false;
  const now = new Date().toISOString();
  const generation = crypto.randomUUID();
  const request = JSON.stringify({ bookingId: row.id, paymentIntent: row.stripe_payment_intent, amountCents: row.charged_cents ?? row.amount_cents ?? undefined });
  const results = await env.DB.batch([
    // A refund Stripe failed leaves its claim `failed` (see `completeRefund`),
    // and a new cancellation replaces it with a fresh per-claim generation so
    // each new attempt reaches Stripe under a key of its own (even if a retry
    // is refused outright before Stripe assigns a refund id). Any other claim stands.
    env.DB.prepare(`INSERT INTO booking_refunds (booking_id, request, requested_by, created_at)
      SELECT id, ?, ?, ? FROM bookings WHERE id = ? AND status = 'confirmed' AND payment_status = 'paid' AND sequence = ?
        ${identity ? `AND ${studentSessionSql()}` : ""}
        ${authorization ? `AND (${authorization.sql})` : ""}
        ${availabilityRevision !== null ? `AND ${availabilityRevisionSql()}` : ""}
      ON CONFLICT(booking_id) DO UPDATE SET request = json_set(excluded.request, '$.generation', ?),
        requested_by = excluded.requested_by, status = 'pending', stripe_refund_id = NULL, created_at = excluded.created_at, attempted_at = NULL
      WHERE booking_refunds.status = 'failed'`)
      .bind(request, requestedBy, now, row.id, row.sequence, ...(identity ?? []), ...(authorization?.values ?? []),
        ...(availabilityRevision !== null ? [availabilityRevision] : []), generation),
    env.DB.prepare(`UPDATE bookings SET payment_status = 'processing', updated_at = ?, cancellation_message = ?
      WHERE id = ? AND status = 'confirmed' AND payment_status = 'paid' AND sequence = ?
        AND EXISTS (SELECT 1 FROM booking_refunds WHERE booking_id = bookings.id AND status = 'pending')
        ${identity ? `AND ${studentSessionSql()}` : ""}
        ${authorization ? `AND (${authorization.sql})` : ""}
        ${availabilityRevision !== null ? `AND ${availabilityRevisionSql()}` : ""}`)
      .bind(now, cancellationMessage, row.id, row.sequence, ...(identity ?? []), ...(authorization?.values ?? []),
        ...(availabilityRevision !== null ? [availabilityRevision] : []))
  ]);
  return (results[0]?.meta?.changes ?? 0) > 0 && (results[1]?.meta?.changes ?? 0) > 0;
}

/**
 * Finish a claimed refund: the cancelled lesson once the money is back, null
 * while Stripe's answer is still to come, or `{ refused }` with Stripe's
 * words when it will not refund or the refund it took has failed, the lesson
 * then booked and paid as before.
 */
async function completeRefund(env, bookingId, now = new Date()) {
  const operation = await env.DB.prepare("SELECT * FROM booking_refunds WHERE booking_id = ? AND status = 'pending'").bind(bookingId).first();
  if (!operation) return null;
  const cutoff = new Date(now.getTime() - 23 * 3600000).toISOString();
  // With a known refund id, retrieval is always safe. Without one, stop before
  // Stripe may forget the idempotency key; a person must reconcile the result.
  if (!operation.stripe_refund_id && operation.created_at < cutoff) return null;
  const attemptAt = now.toISOString();
  const stale = new Date(now.getTime() - 10 * 60000).toISOString();
  const claimed = await env.DB.prepare(
    "UPDATE booking_refunds SET attempted_at = ? WHERE booking_id = ? AND status = 'pending' AND created_at = ? AND (attempted_at IS NULL OR attempted_at < ?)"
  )
    .bind(attemptAt, bookingId, operation.created_at, stale).run();
  if (!(claimed?.meta?.changes > 0)) return null;
  const payload = JSON.parse(operation.request);
  // The money is back with the student, so the lesson is cancelled. Her own
  // cancellation never costs them anything, so it also waives a late change
  // fee still owed or about to be charged, as cancelling an unpaid lesson
  // does; `teacherCancelLesson` has checked its payment page can take nothing.
  const settle = async () => {
    const [settled] = await env.DB.batch([
      env.DB.prepare(`UPDATE bookings SET status = 'cancelled', cancelled_at = ?, cancelled_by = ?, sequence = sequence + 1,
        same_day_change = 0, payment_status = 'refunded', refunded_cents = COALESCE(charged_cents, amount_cents, 0), updated_at = ?,
        same_day_fee_status = CASE WHEN ? = 'teacher' AND same_day_fee_status IN ('scheduled', 'payment_due') THEN 'not_required' ELSE same_day_fee_status END
        WHERE id = ? AND status = 'confirmed' AND payment_status = 'processing'
          AND EXISTS (SELECT 1 FROM booking_refunds WHERE booking_id = bookings.id AND status = 'pending' AND created_at = ? AND attempted_at = ?)`)
        .bind(attemptAt, operation.requested_by, attemptAt, operation.requested_by, bookingId, operation.created_at, attemptAt),
      env.DB.prepare(`UPDATE booking_refunds SET status = 'completed' WHERE booking_id = ? AND status = 'pending' AND created_at = ? AND attempted_at = ?
        AND EXISTS (SELECT 1 FROM bookings WHERE id = booking_refunds.booking_id AND status = 'cancelled' AND payment_status = 'refunded')`)
        .bind(bookingId, operation.created_at, attemptAt)
    ]);
    if (!(settled?.meta?.changes > 0)) return null;
    const row = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(bookingId).first();
    return row?.status === "cancelled" && row.payment_status === "refunded" ? row : null;
  };
  try {
    const refund = operation.stripe_refund_id ? await retrieveRefund(env, operation.stripe_refund_id) : await refundPayment(env, payload);
    if (!refund.id) return null;
    if (!operation.stripe_refund_id) {
      const saved = await env.DB.prepare(
        "UPDATE booking_refunds SET stripe_refund_id = ? WHERE booking_id = ? AND status = 'pending' AND stripe_refund_id IS NULL AND created_at = ? AND attempted_at = ?"
      )
        .bind(refund.id, bookingId, operation.created_at, attemptAt).run();
      if (!(saved?.meta?.changes > 0)) return null;
    }
    if (refund.status === "succeeded") return await settle();
    // Accepted, then failed (a closed card, say) or cancelled in Stripe: that
    // is final, and the money is back in her Stripe balance, not with the
    // student. The lesson used to be asked about every ten minutes for ever,
    // booked, "processing" and closed to every other change. It is given back
    // booked and paid, as a refusal is, and the claim stays as `failed`, which
    // keeps it in her Needs you until a new cancellation replaces it.
    if (refund.status === "failed" || refund.status === "canceled") {
      const restoreStatus = `CASE WHEN EXISTS (SELECT 1 FROM booking_disputes WHERE booking_id = bookings.id AND part = 'lesson'
        AND status IN ('warning_needs_response', 'warning_under_review', 'needs_response', 'under_review')) THEN 'disputed' ELSE 'paid' END`;
      const [released] = await env.DB.batch([
        env.DB.prepare(`UPDATE bookings SET payment_status = ${restoreStatus}, cancellation_message = NULL, updated_at = ?
          WHERE id = ? AND status = 'confirmed' AND payment_status = 'processing'
            AND EXISTS (SELECT 1 FROM booking_refunds WHERE booking_id = bookings.id AND status = 'pending' AND stripe_refund_id = ? AND created_at = ? AND attempted_at = ?)`)
          .bind(attemptAt, bookingId, refund.id, operation.created_at, attemptAt),
        env.DB.prepare(`UPDATE booking_refunds SET status = 'failed' WHERE booking_id = ? AND status = 'pending' AND stripe_refund_id = ? AND created_at = ? AND attempted_at = ?
            AND EXISTS (SELECT 1 FROM bookings WHERE id = booking_refunds.booking_id AND status = 'confirmed' AND payment_status IN ('paid', 'disputed'))`)
          .bind(bookingId, refund.id, operation.created_at, attemptAt)
      ]);
      if (!(released?.meta?.changes > 0)) return null;
      console.warn("refund-failed", bookingId, refund.status, refund.failure_reason ?? "");
      const reason = String(refund.failure_reason ?? "").replaceAll("_", " ");
      return { refused: `The refund ${refund.status === "failed" ? "failed" : "was cancelled"}${reason ? `: ${reason}` : ""}` };
    }
    return null;
  } catch (error) {
    // Stripe's plain refusal of a new refund is its last word: every retry is
    // answered the same, so the lesson used to wait on it for good, booked,
    // "processing" and closed to every other change. A payment already
    // refunded in full (from Stripe's own dashboard, say) has nothing left to
    // return, so the lesson is cancelled as refunded. Any other refusal gives
    // the lesson back as it was, paid and booked, and says so; a retry after
    // an earlier failed refund keeps its claim `failed` so Needs you stays and
    // a later retry gets a new generation key instead of replaying attempt 1.
    if (!operation.stripe_refund_id && stripeRefused(error)) {
      try {
        if (error.stripeCode === "charge_already_refunded") return await settle();
        const restoreStatus = `CASE WHEN EXISTS (SELECT 1 FROM booking_disputes WHERE booking_id = bookings.id AND part = 'lesson'
          AND status IN ('warning_needs_response', 'warning_under_review', 'needs_response', 'under_review')) THEN 'disputed' ELSE 'paid' END`;
        const finalizeClaim = payload.generation
          ? env.DB.prepare(`UPDATE booking_refunds SET status = 'failed' WHERE booking_id = ? AND status = 'pending' AND stripe_refund_id IS NULL AND created_at = ? AND attempted_at = ?
              AND EXISTS (SELECT 1 FROM bookings WHERE id = booking_refunds.booking_id AND status = 'confirmed' AND payment_status IN ('paid', 'disputed'))`)
              .bind(bookingId, operation.created_at, attemptAt)
          : env.DB.prepare(`DELETE FROM booking_refunds WHERE booking_id = ? AND status = 'pending' AND stripe_refund_id IS NULL AND created_at = ? AND attempted_at = ?
              AND EXISTS (SELECT 1 FROM bookings WHERE id = booking_refunds.booking_id AND status = 'confirmed' AND payment_status IN ('paid', 'disputed'))`)
              .bind(bookingId, operation.created_at, attemptAt);
        const [released] = await env.DB.batch([
          env.DB.prepare(`UPDATE bookings SET payment_status = ${restoreStatus}, cancellation_message = NULL, updated_at = ?
            WHERE id = ? AND status = 'confirmed' AND payment_status = 'processing'
              AND EXISTS (SELECT 1 FROM booking_refunds WHERE booking_id = bookings.id AND status = 'pending' AND stripe_refund_id IS NULL AND created_at = ? AND attempted_at = ?)`)
            .bind(attemptAt, bookingId, operation.created_at, attemptAt),
          finalizeClaim
        ]);
        if (released?.meta?.changes > 0) {
          console.warn("refund-refused", bookingId, error.stripeCode || error.stripeStatus);
          return { refused: String(error.message ?? "").slice(0, 200) };
        }
      } catch {
        // Left pending below, for the sweep to ask again.
      }
    }
    console.warn("refund-reconciliation-pending", bookingId);
    return null;
  }
}

export async function retryRefunds(env, now = new Date()) {
  if (!stripeReady(env)) return;
  const cutoff = new Date(now.getTime() - 23 * 3600000).toISOString();
  const { results } = await env.DB.prepare(`SELECT booking_id FROM booking_refunds WHERE status = 'pending'
    AND (stripe_refund_id IS NOT NULL OR created_at >= ?) AND (attempted_at IS NULL OR attempted_at < ?) ORDER BY created_at LIMIT 25`)
    .bind(cutoff, new Date(now.getTime() - 10 * 60000).toISOString()).all();
  for (const operation of results ?? []) {
    try {
      const row = await completeRefund(env, operation.booking_id, now);
      if (!row || row.refused) continue;
      const lessonType = await env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?").bind(row.lesson_type_id).first();
      await notify(env, { event: "cancelled", row, lessonType, settings: await loadSettings(env), manageUrl: "", byTeacher: row.cancelled_by === "teacher" });
    } catch (error) {
      console.error("refund-sweep", operation.booking_id, String(error?.message ?? error));
    }
  }
}

async function handleCancel(request, env, ctx, token) {
  const row = await getBookingByToken(env, token);
  if (!row) return fail("That booking link is not valid.", 404, request, env);
  if (row.status === "cancelled") return fail("That lesson is already cancelled.", 409, request, env);

  let now = new Date();
  if (new Date(row.ends_at) <= now) {
    return fail(`That lesson has already ended. Please email ${tutorOf(env).shortName}.`, 409, request, env);
  }
  const settings = await loadSettings(env);
  const effectiveNotice = bookingNoticeHours(row, settings);
  const effectiveFee = bookingSameDayFeeCents(row, settings);
  const body = await readJson(request);
  now = new Date();
  let policy = changePolicy(row, now, effectiveNotice);

  if (policy.locked) {
    return fail(
      `This lesson is less than ${effectiveNotice} hours away, so it can’t be cancelled. If something has happened, reply to your confirmation email and ${tutorOf(env).shortName} will help.`,
      409,
      request,
      env
    );
  }

  if (policy.refundOnCancel) {
    if (body.expectedLateFeeCents !== undefined && body.expectedLateFeeCents !== 0) {
      return fail("The change fee has changed. Please review it before confirming.", 409, request, env);
    }
    if (!await claimRefund(env, row, "student", null, null, null, settings.availabilityRevision)) return fail("That lesson or its change terms have just changed. Please reload.", 409, request, env);
    const updated = await completeRefund(env, row.id);
    if (!updated) return fail("Your cancellation request is recorded. The refund is being confirmed; the lesson stays reserved and locked until then. Please check back shortly.", 503, request, env);
    if (updated.refused) return fail(`This lesson’s payment couldn’t be refunded, so it hasn’t been cancelled. Please message ${tutorOf(env).shortName}.`, 409, request, env);
    const lessonType = await env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?").bind(row.lesson_type_id).first();
    ctx.waitUntil(notify(env, { event: "cancelled", row: updated, lessonType, settings, manageUrl: "", lateChange: policy.late }));
    if (Date.parse(updated.starts_at) > Date.now()) {
      ctx.waitUntil(notifyWaitlist(env, { freedSlot: { startAt: updated.starts_at, endAt: updated.ends_at, location: updated.location } }));
    }
    return json({ booking: publicBooking(updated, lessonType, settings), sameDayFeeApplied: false }, 200, request, env);
  }

  const lessonType = await env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?").bind(row.lesson_type_id).first();
  now = new Date();
  if (new Date(row.ends_at) <= now) return fail(`That lesson has already ended. Please email ${tutorOf(env).shortName}.`, 409, request, env);
  policy = changePolicy(row, now, effectiveNotice);
  const sameDay = policy.feeApplies && effectiveFee > 0 ? 1 : 0;
  if (body.expectedLateFeeCents !== undefined && body.expectedLateFeeCents !== (sameDay ? effectiveFee : 0)) {
    return fail("The change fee has changed. Please review it before confirming.", 409, request, env);
  }

  const cancelled = await env.DB.prepare(
    `UPDATE bookings SET status = 'cancelled', cancelled_at = ?, cancelled_by = 'student',
       sequence = sequence + 1, same_day_change = ?, updated_at = ?,
       same_day_fee_status = CASE
         WHEN ? = 1 AND payment_status = 'scheduled' AND same_day_fee_status = 'not_required' THEN 'scheduled'
         ELSE same_day_fee_status END,
       same_day_fee_cents = CASE
         WHEN ? = 1 AND payment_status = 'scheduled' AND same_day_fee_cents IS NULL THEN ?
         ELSE same_day_fee_cents END
     WHERE id = ? AND status = 'confirmed' AND sequence = ? AND payment_status != 'processing'
       AND payment_status = ? AND amount_cents IS ? AND payment_consent_at IS ?
       AND payment_consent_version IS ? AND charge_started_at IS ?
       AND ${availabilityRevisionSql()}`
  )
    .bind(
      now.toISOString(),
      sameDay,
      now.toISOString(),
      sameDay,
      sameDay,
      effectiveFee,
      row.id,
      row.sequence,
      row.payment_status,
      row.amount_cents ?? null,
      row.payment_consent_at ?? null,
      row.payment_consent_version ?? null,
      row.charge_started_at ?? null,
      settings.availabilityRevision
    )
    .run();

  if (!(cancelled?.meta?.changes > 0)) return fail("That lesson has just changed. Please reload and try again.", 409, request, env);

  const updated = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(row.id).first();

  if (updated.same_day_fee_status === "scheduled") {
    ctx.waitUntil(chargeOneSameDayFee(env, updated.id));
  }

  ctx.waitUntil(notify(env, { event: "cancelled", row: updated, lessonType, settings, manageUrl: "", lateChange: policy.late }));
  if (Date.parse(updated.starts_at) > Date.now()) {
    ctx.waitUntil(notifyWaitlist(env, { freedSlot: { startAt: updated.starts_at, endAt: updated.ends_at, location: updated.location } }));
  }

  return json({ booking: publicBooking(updated, lessonType, settings), sameDayFeeApplied: Boolean(sameDay) }, 200, request, env);
}

// --- Booking a cancelled lesson again (10 November 2026) -------------------

/**
 * A lesson's public shape as its own link reads it: also whether Inês added
 * it and whether she has been paid for it by hand, so the page knows when to
 * offer the way into the account and a card.
 */
function managedBooking(row, lessonType, settings) {
  return {
    ...publicBooking(row, lessonType, settings),
    addedByTeacher: Boolean(row.added_by_teacher),
    paidByHand: row.payment_consent_version === PAID_BY_HAND_MARK
  };
}

/**
 * Whether a lesson the student cancelled can be booked again from its link,
 * and on what terms (10 November 2026, Inês: a student who cancelled wanted
 * the time back and could not take it). Only their own free cancellation
 * whose money needs nothing undone, at least the notice window away, outside
 * any time off she has taken since, at the student's current price, paid as a
 * new lesson of its kind would be today. The time itself being free is left
 * to the write (or to `rebookOffer` for a read).
 *
 * Returns `{ problem, status }` to refuse, or the new lesson's terms.
 */
async function rebookTerms(env, row, settings, now = new Date(), known = {}) {
  const tutor = tutorOf(env);
  const refuse = (problem, status = 409) => ({ problem, status });
  if (row.status !== "cancelled") return refuse("This lesson hasn’t been cancelled.");
  if (row.cancelled_by !== "student") return refuse(`Only a lesson you cancelled yourself can be booked again here, so please message ${tutor.shortName}.`);
  if (Number(row.same_day_change) !== 0 || row.same_day_fee_status !== "not_required") {
    return refuse(`This lesson was cancelled late, so please message ${tutor.shortName} to book it again.`);
  }
  const unsettled = !["not_required", FREE, "scheduled"].includes(row.payment_status) || row.payment_consent_version === PAID_BY_HAND_MARK ||
    row.charge_started_at || row.stripe_payment_intent ||
    await env.DB.prepare("SELECT 1 FROM booking_refunds WHERE booking_id = ?").bind(row.id).first();
  if (unsettled) return refuse(`This lesson has a payment to sort out, so please message ${tutor.shortName} to book it again.`);
  // The same rule and clock as a student booking a lesson; the claim checks it again.
  if (Date.parse(row.starts_at) < now.getTime() + settings.minimumNoticeHours * 3600000) {
    return refuse(`This lesson is too close now to book again here, so please message ${tutor.shortName}.`);
  }



  // `known` lets a list of lessons (Your lessons) pass the student it holds
  // and share one price look-up per lesson type, rather than asking per row.
  const student = known.student?.id === row.student_id && isStudentLike(known.student) ? known.student
    : row.student_id ? await env.DB.prepare(`SELECT * FROM students WHERE id = ? AND ${studentLikeSql()}`).bind(row.student_id).first() : null;
  if (!student) return refuse(`This lesson can’t be booked again here, so please message ${tutor.shortName}.`);
  // The trial is a first lesson, here as when booking: once they have another
  // lesson the claim refuses it, so it is not offered and says why if asked.
  if (row.lesson_type_id === "trial" && await env.DB.prepare(
    "SELECT 1 FROM bookings WHERE student_id = ? AND status != 'cancelled' LIMIT 1"
  ).bind(student.id).first()) {
    return refuse(`The trial is for your first lesson with ${tutor.shortName}. You’ve already had a lesson, so choose a single lesson instead.`);
  }
  const priced = known.lessonTypes?.get(row.lesson_type_id) ??
    loadLessonType(env, row.lesson_type_id).then((type) => type ? studentLessonType(env, student.id, type) : null);
  known.lessonTypes?.set(row.lesson_type_id, priced);
  const lessonType = await priced;
  if (!lessonType) return refuse(`This lesson can’t be booked again here, so please message ${tutor.shortName}.`);
  const priceCents = lessonType.price_cents;
  // Booked with no card and no agreement to pay, it comes back only while free.
  if (row.payment_status === FREE && priceCents !== 0) return refuse("This lesson is no longer free, so please book it from the calendar.");

  // Report newly taken time off specifically before checking the remaining working hours.
  if (await inTimeOff(env, row.starts_at, row.ends_at)) {
    return refuse(`${tutor.shortName} has taken that time off since, so it can’t be booked again.`);
  }
  const date = dateKey(new Date(row.starts_at));
  const hours = await loadTeachingHours(env, date, date, settings.slotIntervalMinutes);
  const hoursProblem = hours.problem(row.starts_at, row.ends_at);
  if (hoursProblem) return refuse(hoursProblem);
  if (onlineOnlyProblem(settings, row.starts_at, row.ends_at, row.location)) {
    return refuse("That time is now online only, so please book an online lesson from the calendar.");
  }

  const teacher = Boolean(row.added_by_teacher);
  let payment;
  if (teacher) {
    // Exactly what she would give a lesson she adds for them now.
    const decided = teacherLessonPayment(env, settings, student, priceCents);
    payment = decided.onCard
      ? { status: "scheduled", consentAt: student.card_consent_at, version: STUDENT_CARD_CONSENT_VERSION, standingCardStudent: student }
      : { status: decided.status, consentAt: null, version: null, standingCardStudent: null };
  } else if (priceCents === 0) {
    payment = { status: FREE, consentAt: null, version: null, standingCardStudent: null };
  } else if (settings.paymentMode === "prepay") {
    return refuse("Online payment is being updated. Please try again shortly.", 503);
  } else if (settings.paymentMode === "postpay") {
    // As a new booking of theirs today: on their saved card, agreed now.
    if (!stripeReady(env)) return refuse(`Payment isn’t available just now, so please try again in a few minutes or message ${tutor.shortName}.`, 503);
    if (!student.stripe_customer_id || !student.stripe_payment_method) {
      return refuse("You have no saved card now, so please book this lesson from the calendar, where you can add one.");
    }
    payment = { status: "scheduled", consentAt: now.toISOString(), version: PAYMENT_CONSENT_VERSION, standingCardStudent: null };
  } else {
    payment = { status: "not_required", consentAt: null, version: null, standingCardStudent: null };
  }

  return {
    student, lessonType, priceCents, payment, teacher,
    // Her lesson is checked with no gap, as when she adds one; theirs keeps the setting's.
    bufferMinutes: teacher ? 0 : settings.lessonBufferMinutes
  };
}

/** How many cancelled lessons to come Your lessons asks Book again of, soonest first. */
const REBOOK_OFFERS_LISTED = 3;

/**
 * Whether the page should offer Book again now: the terms, and nothing in the
 * way just now. With it, the price and how it would be paid: on their card,
 * free, or to Inês directly.
 */
async function rebookOffer(env, row, settings, now = new Date(), known = {}) {
  const terms = await rebookTerms(env, row, settings, now, known);
  if (terms.problem) return { canRebook: false };
  const gap = terms.bufferMinutes * 60000;
  const taken = await env.DB.prepare(
    `SELECT 1 FROM bookings WHERE (status = 'confirmed' OR (status = 'pending_payment' AND hold_expires_at > ?))
       AND starts_at < ? AND ends_at > ? LIMIT 1`
  ).bind(now.toISOString(), new Date(Date.parse(row.ends_at) + gap).toISOString(), new Date(Date.parse(row.starts_at) - gap).toISOString()).first();
  if (taken) return { canRebook: false };
  const paidBy = terms.payment.status === "scheduled" ? "card" : terms.payment.status === FREE ? "free" : "direct";
  return { canRebook: true, rebookPriceCents: terms.priceCents, rebookPayment: paidBy };
}

/**
 * Book again the lesson this link's cancellation freed: a new lesson, never
 * the cancelled row revived, so its calendar invitation and Meet are new and
 * the cancelled row stays exactly as it was. The link is the authority, as
 * for cancelling. Nothing is charged, refunded or linked here.
 */
async function handleRebook(request, env, ctx, token) {
  const row = await getBookingByToken(env, token);
  if (!row) return fail("That booking link is not valid.", 404, request, env);
  if (!await takeRateLimit(env, `rebook:${row.student_id ?? row.id}`, 8)) return fail("Please wait 15 minutes before trying again.", 429, request, env);

  const body = await readJson(request);
  const settings = await loadSettings(env);
  const changedTerms = changedBookingTerms(body.expectedTerms, settings, request, env);
  if (changedTerms) return changedTerms;
  const now = new Date();
  const terms = await rebookTerms(env, row, settings, now);
  if (terms.problem) return fail(terms.problem, terms.status, request, env);
  const { student, lessonType, payment } = terms;
  if (body.expectedPriceCents !== lessonType.price_cents) {
    return fail("Your lesson price has changed, so please reload and check it before booking again.", 409, request, env);
  }

  // The run it came from, while that run still goes on; stopped, it stands alone.
  const series = row.series_id
    ? await env.DB.prepare("SELECT status FROM booking_series WHERE id = ?").bind(row.series_id).first()
    : null;
  const seriesId = series?.status === "active" ? row.series_id : null;

  const id = crypto.randomUUID();
  const timestamp = now.toISOString();
  const claimed = await claimSlot(env, {
    columns: LESSON_CLAIM_COLUMNS,
    values: [
      // Addressed as the account is now, not as the cancelled lesson was: a
      // cancelled lesson keeps the address it was taken under, so copying it
      // sent the new lesson's emails and manage link to an address the
      // student had since replaced.
      id, bookingReference(tutorOf(env).bookings.referencePrefix), lessonType.id, student.id, student.name, student.email,
      student.phone, student.timezone, row.location, row.notes, row.starts_at, row.ends_at, "confirmed", 0, timestamp,
      timestamp, payment.status, lessonType.price_cents, null, seriesId, payment.consentAt, payment.version, terms.teacher ? 1 : 0,
      settings.minimumNoticeHours, settings.sameDayChangeFeeCents, settings.noShowFeeCents
    ],
    startAt: row.starts_at,
    endAt: row.ends_at,
    studentId: student.id,
    bufferMinutes: terms.bufferMinutes,
    standingCardStudent: payment.standingCardStudent,
    priceSnapshot: lessonPriceSnapshot(student.id, lessonType),
    availabilityRevision: settings.availabilityRevision,
    minimumNoticeHours: settings.minimumNoticeHours
  });

  if (!claimed) {
    // Say which it was: their own lesson already there (a second press or
    // tab), someone else's, or terms that moved under the request.
    const gap = terms.bufferMinutes * 60000;
    const { results } = await env.DB.prepare(
      `SELECT student_id, starts_at FROM bookings WHERE (status = 'confirmed' OR (status = 'pending_payment' AND hold_expires_at > ?))
         AND starts_at < ? AND ends_at > ?`
    ).bind(new Date().toISOString(), new Date(Date.parse(row.ends_at) + gap).toISOString(), new Date(Date.parse(row.starts_at) - gap).toISOString()).all();
    if ((results ?? []).some((other) => other.student_id === student.id && Date.parse(other.starts_at) === Date.parse(row.starts_at))) {
      return fail("You already have this lesson.", 409, request, env);
    }
    if (results?.length) return fail("That time has been taken since, so please choose another from the calendar.", 409, request, env);
    return fail("This lesson or its terms have just changed, so please reload and try again.", 409, request, env);
  }

  const created = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(id).first();
  const manageToken = await createManageToken(id, env.BOOKING_TOKEN_SECRET);
  // The ordinary confirmation and calendar invitation, a new UID at SEQUENCE 0;
  // Inês's copy says it was booked again. A student still awaiting their
  // welcome is held, as every lesson email is.
  ctx.waitUntil(notify(env, { event: "booked", row: created, lessonType, settings, manageUrl: studentManageUrl(env, manageToken), again: true }));

  return json(
    { booking: managedBooking(created, lessonType, settings), manageToken, emailed: Boolean(realEmail(created.student_email)) && !awaitingWelcome(student) },
    201,
    request,
    env
  );
}

// --- Paying by card from a lesson's link (10 November 2026) -----------------

/**
 * A lesson Inês added that a card may still take on from its own link: paid
 * to her directly and untouched by any payment, as `CARD_LESSON_TERMS` asks
 * of one approved from the account. `b` is the booking. The webhook writes
 * only while this still holds.
 */
const LINK_CARD_LESSON_TERMS = `b.added_by_teacher = 1 AND b.status = 'confirmed'
  AND b.payment_status = 'not_required' AND b.charge_started_at IS NULL AND b.stripe_payment_intent IS NULL
  AND b.attendance_status = 'expected' AND COALESCE(b.payment_consent_version, '') != '${PAID_BY_HAND_MARK}'`;

/** Her weekly run that a card may still take on: `s` is the series. */
const LINK_CARD_RUN_TERMS = `s.added_by_teacher = 1 AND s.status = 'active' AND s.automatic_payment = 0 AND COALESCE(s.prepaid, 0) = 0`;

/**
 * Whether this lesson's link may put it on a card (10 November 2026, Dan:
 * "Pay by card" from the lesson's page, no sign-in), and its run with it.
 * Null when not: cards are not taken now, the lesson is not one Inês added
 * that is still to come and paid to her directly at a price, or it has no
 * student account. The agreement is the per-lesson one a student's own
 * booking makes, never the standing one.
 *
 * A student with a standing agreement is never offered it: that card was
 * saved signed in, and it pays for every lesson Inês adds, so a link (which
 * proves less) must not put another card in its place. Any other saved card
 * is replaced by the one added here, and `replacesCard` lets the page say so
 * before the press, since lessons already on a card are then charged to it.
 */
async function lessonCardOffer(env, row, settings, now = new Date()) {
  if (!cardsTaken(env, settings)) return null;
  if (row.status !== "confirmed" || !(Date.parse(row.starts_at) > now.getTime()) || Number(row.added_by_teacher) !== 1) return null;
  if (row.payment_status !== "not_required" || row.payment_consent_version === PAID_BY_HAND_MARK) return null;
  if (!Number.isSafeInteger(row.amount_cents) || row.amount_cents <= 0) return null;
  if (row.charge_started_at || row.stripe_payment_intent || row.attendance_status !== "expected" || !row.student_id) return null;
  const student = await env.DB.prepare(`SELECT * FROM students WHERE id = ? AND ${studentLikeSql()}`).bind(row.student_id).first();
  if (!student || student.card_consent_at) return null;
  // A single week's special price never offers that amount for a whole run.
  const series = row.series_id && !row.price_override
    ? await env.DB.prepare(`SELECT * FROM booking_series s WHERE s.id = ? AND s.student_id = ? AND ${LINK_CARD_RUN_TERMS}
        AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.series_id = s.id AND ${LINK_CARD_LESSON_TERMS}
          AND b.starts_at > ? AND b.amount_cents != ?)`)
      .bind(row.series_id, row.student_id, now.toISOString(), row.amount_cents).first()
    : null;
  return { priceCents: row.amount_cents, everyWeek: Boolean(series), replacesCard: Boolean(student.stripe_payment_method), student, series };
}

/**
 * Start paying by card from a lesson's link: Stripe's hosted page to add a
 * card, for this lesson or its weekly run. The link is the authority, as for
 * cancelling and booking again. Nothing is written and nothing is charged
 * here; the webhook puts the lessons on the card once Stripe has it, and the
 * existing sweep charges each when it ends.
 */
async function handleLessonCard(request, env, token) {
  const row = await getBookingByToken(env, token);
  if (!row) return fail("That booking link is not valid.", 404, request, env);
  if (!await takeRateLimit(env, `lesson-card:${row.student_id ?? row.id}`, 8)) return fail("Please wait 15 minutes before trying again.", 429, request, env);

  const body = await readJson(request);
  if (body.scope !== "lesson" && body.scope !== "run") return fail("Choose this lesson or every week.", 400, request, env);
  const settings = await loadSettings(env);
  const tutor = tutorOf(env);
  if (!cardsTaken(env, settings)) return fail("Cards can’t be added just now. Please try again later.", 503, request, env);
  const offer = await lessonCardOffer(env, row, settings);
  if (!offer) return fail(`This lesson can’t be paid by card here, so please message ${tutor.shortName}.`, 409, request, env);
  if (body.scope === "run" && !offer.everyWeek) {
    return fail(`Your weekly lessons can’t be paid by card here, so please message ${tutor.shortName}.`, 409, request, env);
  }
  if (body.expectedPriceCents !== offer.priceCents) {
    return fail("Your lesson price has changed, so please reload and check it before adding your card.", 409, request, env);
  }

  try {
    const session = await createLessonCardSession(env, {
      booking: row, student: offer.student, scope: body.scope, seriesId: offer.series?.id ?? null,
      // Read by the page to say what was saved; it confirms nothing itself.
      successUrl: `${studentManageUrl(env, token)}&card=${body.scope === "run" ? "weekly" : "lesson"}`,
      cancelUrl: studentManageUrl(env, token)
    });
    if (!session?.url) throw new Error("Stripe returned no card page");
    return json({ url: session.url }, 200, request, env);
  } catch (error) {
    console.error("stripe-lesson-card", String(error?.message ?? error));
    return fail("We couldn’t open the card form just now. Please try again in a moment.", 502, request, env);
  }
}

/**
 * Stripe has saved the card a lesson's link opened. In one guarded batch the
 * card is kept and the lesson, or every week of its run at the agreed price,
 * becomes an ordinary card lesson under the per-lesson agreement, given when
 * the session was created; for a run, weeks added later are too. All of it
 * or none: if the lesson is no longer exactly what was agreed, or the
 * student has since saved a card from their account, nothing goes on the
 * card and the card is not kept. The standing agreement and the proven
 * address are never written: a link proves less than a sign-in. Nothing is
 * charged here.
 */
async function confirmLessonCard(env, session) {
  const problem = lessonCardSessionProblem(session);
  const metadata = session?.metadata ?? {};
  const agreed = {
    bookingId: String(metadata.booking_id ?? ""), studentId: String(metadata.student_id ?? ""), scope: metadata.scope,
    seriesId: metadata.series_id ? String(metadata.series_id) : null, startAt: String(metadata.starts_at ?? ""),
    endAt: String(metadata.ends_at ?? ""), amountCents: Number(metadata.amount_cents), setupVersion: String(metadata.card_setup_version ?? "")
  };
  if (problem || !BOOKING_ID.test(agreed.bookingId) || !agreed.studentId || !["lesson", "run"].includes(agreed.scope) ||
      (agreed.scope === "run") !== Boolean(agreed.seriesId) || !Number.isSafeInteger(agreed.amountCents) || agreed.amountCents <= 0 ||
      !Number.isFinite(Date.parse(agreed.startAt)) || !Number.isFinite(Date.parse(agreed.endAt)) || !/^\d+$/.test(agreed.setupVersion)) {
    console.warn("stripe-lesson-card-rejected", problem || "metadata does not match");
    return new Response("Session does not match lesson.", { status: 400 });
  }
  const row = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(agreed.bookingId).first();
  if (!row) return new Response("Unknown booking.", { status: 200 });
  if (row.student_id !== agreed.studentId) return new Response("Session does not match lesson.", { status: 400 });
  if (agreed.seriesId && row.series_id !== agreed.seriesId) return new Response("Session does not match lesson.", { status: 400 });

  const { refusal, customer, paymentMethod } = await savedSetupCard(env, session, "retrieve-lesson-card", row.reference);
  if (refusal) return refusal;

  // Cards switched off since the page was opened: nothing goes on one.
  if (!cardsTaken(env, await loadSettings(env))) {
    console.warn("stripe-lesson-card-skipped", row.reference, "cards are off");
    return new Response("ok", { status: 200 });
  }

  const now = new Date().toISOString();
  // As for the account's card: pressing `Agree & add card` is the agreement.
  const consentedAt = Number.isFinite(session.created) ? new Date(session.created * 1000).toISOString() : now;
  const run = agreed.scope === "run";
  const marker = `lesson-card-confirm:${crypto.randomUUID()}`;
  const opened = `EXISTS (SELECT 1 FROM bookings b WHERE b.id = ? AND b.student_id = ? AND ${LINK_CARD_LESSON_TERMS}
      AND b.starts_at > ? AND b.starts_at = ? AND b.ends_at = ? AND b.amount_cents = ?
      ${run ? `AND b.price_override = 0 AND b.series_id = ? AND EXISTS (SELECT 1 FROM booking_series s WHERE s.id = b.series_id AND s.student_id = b.student_id AND ${LINK_CARD_RUN_TERMS})` : ""})`;
  const openedValues = [row.id, agreed.studentId, now, agreed.startAt, agreed.endAt, agreed.amountCents, ...(run ? [agreed.seriesId] : [])];
  const marked = "EXISTS (SELECT 1 FROM request_limits WHERE key = ?)";
  const [saved] = await env.DB.batch([
    // The card, kept as a booking's checkout keeps it: the last to arrive is
    // the student's card. Never beside a standing agreement, and not once
    // removing a card has retired this setup.
    env.DB.prepare(
      `UPDATE students SET stripe_customer_id = ?, stripe_payment_method = ?
       WHERE id = ? AND ${studentLikeSql()} AND card_setup_version = ? AND card_consent_at IS NULL AND ${opened}`
    ).bind(customer, paymentMethod, agreed.studentId, Number(agreed.setupVersion), ...openedValues),
    env.DB.prepare("INSERT INTO request_limits (key, window, attempts) SELECT ?, ?, 1 WHERE changes() > 0")
      .bind(marker, Math.floor(Date.now() / 1000)),
    env.DB.prepare(
      `UPDATE bookings SET payment_status = 'scheduled', payment_consent_at = ?, payment_consent_version = ?, updated_at = ?
       WHERE id IN (SELECT b.id FROM bookings b WHERE b.student_id = ? AND ${LINK_CARD_LESSON_TERMS} AND b.starts_at > ? AND b.amount_cents = ?
         AND ${run ? "b.series_id = ?" : "b.id = ? AND b.starts_at = ? AND b.ends_at = ?"})
         AND ${marked}`
    ).bind(consentedAt, PAYMENT_CONSENT_VERSION, now, agreed.studentId, now, agreed.amountCents,
      ...(run ? [agreed.seriesId] : [row.id, agreed.startAt, agreed.endAt]), marker),
    ...(run ? [env.DB.prepare(
      `UPDATE booking_series SET automatic_payment = 1, payment_consent_at = ?, payment_consent_version = ?, updated_at = ?
       WHERE id = ? AND student_id = ? AND added_by_teacher = 1 AND status = 'active' AND automatic_payment = 0 AND COALESCE(prepaid, 0) = 0
         AND ${marked}`
    ).bind(consentedAt, PAYMENT_CONSENT_VERSION, now, agreed.seriesId, agreed.studentId, marker)] : []),
    ...checkoutContactStatements(env, agreed.studentId, customer, session.customer_details?.email, { sql: marked, values: [marker] }),
    env.DB.prepare("DELETE FROM request_limits WHERE key = ?").bind(marker)
  ]);
  if (!(saved?.meta?.changes > 0)) {
    console.warn("stripe-lesson-card-skipped", row.reference);
    return new Response("ok", { status: 200 });
  }
  /*
   * Nothing is sent to Inês, as for a card saved from the account: their row
   * says Card saved. There is no card-saved email to the student to send.
   */
  return new Response("ok", { status: 200 });
}


// --- Stripe -----------------------------------------------------------------

/**
 * Confirms a booking once Stripe says the money arrived.
 *
 * Nothing here trusts the request until the signature verifies, and an
 * authentic event still has to match the exact session, amount and currency
 * stored for the booking. The booking update is conditional and the event id
 * is recorded only after the effect succeeds, so a crash cannot leave a failed
 * delivery permanently labelled as handled. A 200 is returned for events we
 * deliberately ignore, or Stripe keeps retrying them.
 */
const HANDLED_STRIPE_EVENTS = new Set([
  "checkout.session.completed",
  "charge.refunded",
  "refund.created",
  "refund.updated",
  "refund.failed",
  "charge.dispute.created",
  "charge.dispute.updated",
  "charge.dispute.closed"
]);
const OPEN_DISPUTE_STATUSES = new Set([
  "warning_needs_response",
  "warning_under_review",
  "needs_response",
  "under_review"
]);

async function findBookingByPaymentIntent(env, paymentIntentId) {
  if (!paymentIntentId || typeof paymentIntentId !== "string") return null;
  const row = await env.DB.prepare(
    "SELECT * FROM bookings WHERE stripe_payment_intent = ? OR same_day_fee_payment_intent = ? LIMIT 1"
  ).bind(paymentIntentId, paymentIntentId).first();
  if (!row) return null;
  return { row, part: row.stripe_payment_intent === paymentIntentId ? "lesson" : "fee" };
}

/**
 * Recompute a booking's lesson or fee payment status and refunded total from
 * live Stripe Charge state plus recorded Stripe disputes, so Dashboard refunds
 * and disputes never leave `payment_status = 'paid'` inflating receipts or VAT.
 */
async function syncPaymentStateFromCharge(env, { row, part, charge }) {
  const { results: disputes } = await env.DB.prepare(
    "SELECT status FROM booking_disputes WHERE booking_id = ? AND part = ?"
  ).bind(row.id, part).all();
  const hasOpenDispute = (disputes ?? []).some((d) => OPEN_DISPUTE_STATUSES.has(d.status));
  const hasLostDispute = (disputes ?? []).some((d) => d.status === "lost");
  const grossCents = part === "fee"
    ? (row.same_day_fee_cents ?? charge?.amount ?? 0)
    : (row.charged_cents ?? row.amount_cents ?? charge?.amount ?? 0);
  const rawRefunded = Number.isSafeInteger(charge?.amount_refunded) && charge.amount_refunded >= 0
    ? charge.amount_refunded
    : (part === "fee" ? (row.same_day_fee_refunded_cents ?? 0) : (row.refunded_cents ?? 0));
  const refundedCents = grossCents > 0 ? Math.min(grossCents, rawRefunded) : rawRefunded;
  const fullyRefunded = Boolean(charge?.refunded) || (grossCents > 0 && refundedCents >= grossCents);
  const nextStatus = hasOpenDispute ? "disputed"
    : hasLostDispute ? "dispute_lost"
    : fullyRefunded ? "refunded"
    : "paid";
  const now = new Date().toISOString();
  if (part === "fee") {
    await env.DB.prepare(
      `UPDATE bookings SET same_day_fee_status = ?, same_day_fee_refunded_cents = ?, updated_at = ?
       WHERE id = ? AND same_day_fee_payment_intent = ?
         AND same_day_fee_status IN ('paid', 'refunded', 'disputed', 'dispute_lost')`
    ).bind(nextStatus, refundedCents, now, row.id, row.same_day_fee_payment_intent).run();
  } else {
    await env.DB.prepare(
      `UPDATE bookings SET payment_status = ?, refunded_cents = ?, updated_at = ?
       WHERE id = ? AND stripe_payment_intent = ?
         AND payment_status IN ('paid', 'refunded', 'disputed', 'dispute_lost')`
    ).bind(nextStatus, refundedCents, now, row.id, row.stripe_payment_intent).run();
  }
}

async function fetchLiveCharge(env, chargeId) {
  try {
    return { charge: await retrieveCharge(env, chargeId) };
  } catch (error) {
    if (Number(error?.stripeStatus ?? 0) === 404) return { missing: true };
    return { error: true };
  }
}

async function handleStripeChargeRefunded(env, ctx, event) {
  const obj = event.data?.object ?? {};
  if (typeof obj.id !== "string" || !obj.id) return new Response("Invalid charge.", { status: 400 });
  const fetched = await fetchLiveCharge(env, obj.id);
  if (fetched.missing) return new Response("Unknown charge.", { status: 200 });
  if (fetched.error || !fetched.charge || fetched.charge.id !== obj.id) {
    return new Response("Charge couldn’t be verified.", { status: 503 });
  }
  const charge = fetched.charge;
  const paymentIntent = typeof charge.payment_intent === "string" ? charge.payment_intent : "";
  if (!paymentIntent) return new Response("Ignored.", { status: 200 });
  const match = await findBookingByPaymentIntent(env, paymentIntent);
  if (!match) return new Response("Unknown payment.", { status: 200 });
  if (match.part === "lesson" && match.row.payment_status === "processing") {
    const pendingRefund = await env.DB.prepare("SELECT booking_id FROM booking_refunds WHERE booking_id = ? AND status = 'pending'")
      .bind(match.row.id).first();
    if (pendingRefund) {
      const settled = await completeRefund(env, match.row.id);
      if (settled && !settled.refused) {
        const lessonType = await env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?").bind(settled.lesson_type_id).first();
        ctx.waitUntil(notify(env, { event: "cancelled", row: settled, lessonType, settings: await loadSettings(env), manageUrl: "", byTeacher: settled.cancelled_by === "teacher" }));
      }
    }
  }
  const freshRow = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(match.row.id).first();
  if (freshRow) await syncPaymentStateFromCharge(env, { row: freshRow, part: match.part, charge });
  return new Response("ok", { status: 200 });
}

async function handleStripeRefundEvent(env, ctx, event) {
  const obj = event.data?.object ?? {};
  if (typeof obj.id !== "string" || !obj.id) return new Response("Invalid refund.", { status: 400 });
  let refund;
  try {
    refund = await retrieveRefund(env, obj.id);
  } catch (error) {
    if (Number(error?.stripeStatus ?? 0) === 404) return new Response("Unknown refund.", { status: 200 });
    return new Response("Refund couldn’t be verified.", { status: 503 });
  }
  if (!refund || refund.id !== obj.id) return new Response("Refund couldn’t be verified.", { status: 503 });

  let chargeId = typeof refund.charge === "string" ? refund.charge : (typeof obj.charge === "string" ? obj.charge : "");
  let paymentIntent = typeof refund.payment_intent === "string" ? refund.payment_intent : (typeof obj.payment_intent === "string" ? obj.payment_intent : "");
  let charge = null;

  if (!chargeId && paymentIntent) {
    try {
      const pi = await retrievePaymentIntent(env, paymentIntent);
      if (typeof pi?.latest_charge === "string") chargeId = pi.latest_charge;
    } catch (error) {
      if (Number(error?.stripeStatus ?? 0) !== 404) return new Response("Payment couldn’t be verified.", { status: 503 });
    }
  }
  if (chargeId) {
    const fetched = await fetchLiveCharge(env, chargeId);
    if (fetched.missing) return new Response("Unknown charge.", { status: 200 });
    if (fetched.error || !fetched.charge || fetched.charge.id !== chargeId) {
      return new Response("Charge couldn’t be verified.", { status: 503 });
    }
    charge = fetched.charge;
    if (paymentIntent && charge.payment_intent && charge.payment_intent !== paymentIntent) {
      return new Response("Refund does not match charge.", { status: 400 });
    }
    if (!paymentIntent && typeof charge.payment_intent === "string") paymentIntent = charge.payment_intent;
  }
  if (!paymentIntent) return new Response("Ignored.", { status: 200 });
  const match = await findBookingByPaymentIntent(env, paymentIntent);
  if (!match) return new Response("Unknown payment.", { status: 200 });

  if (match.part === "lesson") {
    const operation = await env.DB.prepare("SELECT * FROM booking_refunds WHERE booking_id = ?").bind(match.row.id).first();
    if (operation?.status === "pending" && operation.stripe_refund_id === refund.id &&
        ["succeeded", "failed", "canceled"].includes(refund.status)) {
      const settled = await completeRefund(env, match.row.id);
      if (settled && !settled.refused) {
        const lessonType = await env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?").bind(settled.lesson_type_id).first();
        ctx.waitUntil(notify(env, { event: "cancelled", row: settled, lessonType, settings: await loadSettings(env), manageUrl: "", byTeacher: settled.cancelled_by === "teacher" }));
      }
    } else if (operation?.status === "completed" && operation.stripe_refund_id === refund.id &&
        (refund.status === "failed" || refund.status === "canceled")) {
      // An already-completed refund later failed asynchronously: surface in Needs you.
      await env.DB.prepare("UPDATE booking_refunds SET status = 'failed' WHERE booking_id = ? AND stripe_refund_id = ? AND status = 'completed'")
        .bind(match.row.id, refund.id).run();
    }
  }

  const freshRow = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(match.row.id).first();
  if (freshRow && charge) {
    await syncPaymentStateFromCharge(env, { row: freshRow, part: match.part, charge });
  }
  return new Response("ok", { status: 200 });
}

async function handleStripeDisputeEvent(env, event) {
  const obj = event.data?.object ?? {};
  if (typeof obj.id !== "string" || !obj.id || typeof obj.status !== "string" || !obj.status) {
    return new Response("Invalid dispute.", { status: 400 });
  }
  const chargeId = typeof obj.charge === "string" ? obj.charge : (typeof obj.charge?.id === "string" ? obj.charge.id : "");
  let paymentIntent = typeof obj.payment_intent === "string" ? obj.payment_intent : (typeof obj.payment_intent?.id === "string" ? obj.payment_intent.id : "");
  let charge = null;
  if (chargeId) {
    const fetched = await fetchLiveCharge(env, chargeId);
    if (fetched.missing) return new Response("Unknown charge.", { status: 200 });
    if (fetched.error || !fetched.charge || fetched.charge.id !== chargeId) {
      return new Response("Charge couldn’t be verified.", { status: 503 });
    }
    charge = fetched.charge;
    if (paymentIntent && charge.payment_intent && charge.payment_intent !== paymentIntent) {
      return new Response("Dispute does not match charge.", { status: 400 });
    }
    if (!paymentIntent && typeof charge.payment_intent === "string") paymentIntent = charge.payment_intent;
  }
  if (!paymentIntent) return new Response("Ignored.", { status: 200 });
  const match = await findBookingByPaymentIntent(env, paymentIntent);
  if (!match) return new Response("Unknown payment.", { status: 200 });

  const eventCreated = Number.isSafeInteger(event.created) ? event.created : Math.floor(Date.now() / 1000);
  const amountCents = Number.isSafeInteger(obj.amount) && obj.amount >= 0 ? obj.amount : null;
  const reason = typeof obj.reason === "string" ? obj.reason.slice(0, 120) : "";
  const now = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO booking_disputes (id, booking_id, part, payment_intent, charge_id, status, amount_cents, reason, event_created, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       status = excluded.status,
       amount_cents = COALESCE(excluded.amount_cents, booking_disputes.amount_cents),
       reason = CASE WHEN excluded.reason != '' THEN excluded.reason ELSE booking_disputes.reason END,
       event_created = excluded.event_created,
       updated_at = excluded.updated_at
     WHERE excluded.event_created > booking_disputes.event_created
        OR (excluded.event_created = booking_disputes.event_created
            AND booking_disputes.status NOT IN ('won', 'lost', 'warning_closed'))
        OR (excluded.status IN ('won', 'lost', 'warning_closed')
            AND booking_disputes.status NOT IN ('won', 'lost', 'warning_closed'))`
  ).bind(obj.id, match.row.id, match.part, paymentIntent, chargeId, obj.status, amountCents, reason, eventCreated, now).run();

  const freshRow = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(match.row.id).first();
  if (freshRow) await syncPaymentStateFromCharge(env, { row: freshRow, part: match.part, charge });
  return new Response("ok", { status: 200 });
}

async function handleStripeWebhook(request, env, ctx) {
  if (!env.STRIPE_WEBHOOK_SECRET) return new Response("Not configured.", { status: 503 });
  if (!stripeReady(env)) return new Response("Stripe mode is not ready.", { status: 503 });

  const payload = await readBody(request, 262144);
  const verified = await verifyWebhook(payload, request.headers.get("Stripe-Signature"), env.STRIPE_WEBHOOK_SECRET);
  if (!verified) return new Response("Bad signature.", { status: 400 });

  let event;
  try {
    event = JSON.parse(payload);
  } catch {
    return new Response("Bad payload.", { status: 400 });
  }

  if (!HANDLED_STRIPE_EVENTS.has(event.type)) {
    return new Response("Ignored.", { status: 200 });
  }

  if (event.livemode !== (stripeMode(env) === "live")) return new Response("Wrong payment environment.", { status: 400 });

  if (!event.id || typeof event.id !== "string") return new Response("No event id.", { status: 400 });

  const handled = await env.DB.prepare("SELECT id FROM stripe_events WHERE id = ?").bind(event.id).first();
  if (handled) return new Response("Already handled.", { status: 200 });

  if (event.type === "charge.refunded") {
    const response = await handleStripeChargeRefunded(env, ctx, event);
    if (response.status >= 400) return response;
    return recordStripeEvent(env, event, response);
  }
  if (event.type === "refund.created" || event.type === "refund.updated" || event.type === "refund.failed") {
    const response = await handleStripeRefundEvent(env, ctx, event);
    if (response.status >= 400) return response;
    return recordStripeEvent(env, event, response);
  }
  if (event.type === "charge.dispute.created" || event.type === "charge.dispute.updated" || event.type === "charge.dispute.closed") {
    const response = await handleStripeDisputeEvent(env, event);
    if (response.status >= 400) return response;
    return recordStripeEvent(env, event, response);
  }

  const session = event.data?.object ?? {};
  // A card saved from a student's account names the student, not a booking.
  if (session.metadata?.purpose === "student_card") {
    const saved = await confirmStudentCard(env, session);
    if (saved.status >= 400) return saved;
    return recordStripeEvent(env, event, saved);
  }
  // A card added from a lesson's link names that lesson with its own prefix.
  if (session.metadata?.purpose === "lesson_card") {
    const saved = await confirmLessonCard(env, session);
    if (saved.status >= 400) return saved;
    return recordStripeEvent(env, event, saved);
  }
  const bookingId = session.client_reference_id;
  if (!bookingId) return new Response("No booking reference.", { status: 200 });

  const row = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(bookingId).first();
  if (!row) return new Response("Unknown booking.", { status: 200 });
  const purpose = String(session.metadata?.purpose ?? "initial");
  const student = await env.DB.prepare("SELECT stripe_customer_id FROM students WHERE id = ?").bind(row.student_id).first();
  if (student?.stripe_customer_id && session.customer !== student.stripe_customer_id) {
    // Another legitimate card setup can replace the account's Customer while
    // an earlier Checkout remains payable. Its exact stored session, rather
    // than the later profile, owns that payment. Verify the original object
    // with Stripe before accepting a different Customer.
    const sameDayFee = purpose === "same-day-fee-due";
    const expectedSession = sameDayFee ? row.same_day_fee_session_id : row.stripe_session_id;
    if (!session.id || session.id !== expectedSession) return new Response("Customer does not match booking.", { status: 400 });
    let original;
    try { original = await retrieveCheckoutSession(env, expectedSession); }
    catch { return new Response("Checkout ownership couldn’t be verified.", { status: 503 }); }
    const originalProblem = purpose === "card_setup" ? setupSessionProblem(original, row)
      : checkoutSessionProblem(original, { ...row, stripe_session_id: expectedSession,
        amount_cents: sameDayFee ? row.same_day_fee_cents : row.charged_cents ?? row.amount_cents });
    if (originalProblem || original?.client_reference_id !== row.id || original?.customer !== session.customer ||
        String(original?.metadata?.purpose ?? "initial") !== purpose || original?.mode !== session.mode ||
        (purpose === "card_setup" ? original?.setup_intent !== session.setup_intent : original?.payment_intent !== session.payment_intent)) {
      return new Response("Customer does not match booking.", { status: 400 });
    }
  }

  let response;

  if (purpose === "card_setup") {
    const problem = setupSessionProblem(session, row);
    if (problem) {
      console.warn("stripe-setup-rejected", row.reference, problem);
      return new Response("Session does not match booking.", { status: 400 });
    }
    if (session.metadata?.series_id && row.series_id !== session.metadata.series_id) {
      return new Response("Session does not match booking.", { status: 400 });
    }
    response = await confirmCardSetup(env, session, row);
  } else {
    const sameDayFee = purpose === "same-day-fee-due";
    const expectedAmount = sameDayFee
      ? row.same_day_fee_cents
      : (row.charged_cents ?? row.amount_cents);
    const expectedSession = sameDayFee ? row.same_day_fee_session_id : row.stripe_session_id;
    const problem = checkoutSessionProblem(session, {
      ...row,
      amount_cents: expectedAmount,
      stripe_session_id: expectedSession
    });
    if (problem === "payment is not paid") return new Response("Payment pending.", { status: 200 });
    if (problem) {
      console.warn("stripe-session-rejected", row.reference, problem);
      return new Response("Session does not match booking.", { status: 400 });
    }

    const now = new Date().toISOString();
    if (sameDayFee) {
      await env.DB.prepare(
        `UPDATE bookings SET same_day_fee_status = 'paid', same_day_fee_payment_intent = ?, updated_at = ?
         WHERE id = ? AND same_day_fee_session_id = ? AND same_day_fee_status = 'payment_due'`
      )
        .bind(session.payment_intent, now, row.id, session.id)
        .run();
    } else {
      await env.DB.prepare(
        `UPDATE bookings SET payment_status = 'paid', stripe_payment_intent = ?, charged_cents = ?, updated_at = ?
         WHERE id = ? AND stripe_session_id = ? AND payment_status = 'payment_due'`
      )
        .bind(session.payment_intent, expectedAmount, now, row.id, session.id)
        .run();
    }

    const settled = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(row.id).first();
    const paid = sameDayFee
      ? settled?.same_day_fee_status === "paid" && settled?.same_day_fee_payment_intent === session.payment_intent
      : settled?.payment_status === "paid" && settled?.stripe_payment_intent === session.payment_intent;
    if (!paid) return new Response("Booking couldn’t be settled.", { status: 409 });

    const lessonType = await env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?")
      .bind(settled.lesson_type_id)
      .first();
    if (sameDayFee) {
      ctx.waitUntil(notifySameDayFeeCharged(env, { row: settled, lessonType, amountCents: expectedAmount }));
    } else {
      ctx.waitUntil(
        notifyLessonCharged(env, {
          row: settled,
          lessonType,
          amountCents: expectedAmount,
          noShow: settled.attendance_status === "no_show"
        })
      );
    }
    response = new Response("ok", { status: 200 });
  }

  if (response.status >= 400) return response;
  return recordStripeEvent(env, event, response);
}

/** The event is marked handled only once its effect has succeeded. */
async function recordStripeEvent(env, event, response) {
  try {
    await env.DB.prepare("INSERT INTO stripe_events (id, type, processed_at) VALUES (?, ?, ?)")
      .bind(event.id, event.type, new Date().toISOString())
      .run();
  } catch (error) {
    const message = String(error?.message ?? error);
    if (/UNIQUE|constraint/i.test(message)) return new Response("Already handled.", { status: 200 });
    throw error;
  }

  return response;
}

/**
 * Confirm the exact held group and save its card in one transaction. A setup
 * opened before account recovery/card removal cannot confirm. If another card
 * has been saved meanwhile, this setup must not put these lessons on it or
 * replace it. A repeated delivery may only observe the earlier confirmation.
 */
async function claimHeldCardSetup(env, session, rows, { customer, paymentMethod }) {
  const marker = `booking-card-confirm:${crypto.randomUUID()}`;
  const studentId = rows[0].student_id;
  const now = new Date().toISOString();
  const versions = [String(session.metadata?.session_version ?? "0"), String(session.metadata?.card_setup_version ?? "0")];
  const [claimed] = await env.DB.batch([
    env.DB.prepare(
      `WITH eligible AS MATERIALIZED (
         SELECT (SELECT COUNT(*) FROM bookings pending WHERE pending.stripe_session_id = ?2 AND pending.student_id = ?3) = ?4
           AND NOT EXISTS (SELECT 1 FROM bookings invalid WHERE invalid.stripe_session_id = ?2 AND invalid.student_id = ?3
             AND (invalid.status != 'pending_payment' OR invalid.payment_status != 'pending' OR invalid.hold_expires_at IS NULL OR invalid.hold_expires_at <= ?1
               OR (invalid.series_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM booking_series s
                 WHERE s.id = invalid.series_id AND s.student_id = ?3 AND s.status = 'active'))))
           AND EXISTS (SELECT 1 FROM students WHERE id = ?3 AND session_version = ?5 AND card_setup_version = ?6
             AND (((stripe_customer_id IS NULL OR stripe_customer_id = ?7) AND stripe_payment_method IS NULL AND card_consent_at IS NULL)
               OR (stripe_customer_id = ?7 AND stripe_payment_method = ?8))) AS ready
       )
       UPDATE bookings SET status = 'confirmed', payment_status = 'scheduled', hold_expires_at = NULL, updated_at = ?1
       WHERE stripe_session_id = ?2 AND student_id = ?3 AND (SELECT ready FROM eligible)`
    ).bind(now, session.id, studentId, rows.length, ...versions, customer, paymentMethod),
    env.DB.prepare("INSERT INTO request_limits (key, window, attempts) SELECT ?, ?, 1 WHERE changes() = ?")
      .bind(marker, Math.floor(Date.now() / 1000), rows.length),
    env.DB.prepare(`UPDATE students SET stripe_customer_id = ?, stripe_payment_method = ? WHERE id = ?
      AND EXISTS (SELECT 1 FROM request_limits WHERE key = ?)`)
      .bind(customer, paymentMethod, studentId, marker),
    env.DB.prepare(`UPDATE booking_series SET automatic_payment = 1, updated_at = ? WHERE student_id = ?
      AND id IN (SELECT series_id FROM bookings WHERE stripe_session_id = ? AND student_id = ?)
      AND EXISTS (SELECT 1 FROM request_limits WHERE key = ?)`)
      .bind(now, studentId, session.id, studentId, marker),
    env.DB.prepare("DELETE FROM request_limits WHERE key = ?").bind(marker)
  ]);
  return claimed.meta.changes === rows.length;
}

/** Confirm held lessons after Stripe has authenticated and saved a card. */
async function confirmCardSetup(env, session, anchor) {
  const selection = session.metadata?.selection_count;
  const expected = selection === undefined ? null : Number(selection);
  if (expected !== null && (!Number.isInteger(expected) || expected < 2 || expected > 24)) {
    return new Response("Invalid selection.", { status: 400 });
  }
  const loadRows = async () => (await env.DB.prepare(
    "SELECT * FROM bookings WHERE stripe_session_id = ? AND student_id = ? ORDER BY starts_at"
  ).bind(session.id, anchor.student_id).all()).results ?? [];
  const rows = await loadRows();
  if (!rows.length || (expected !== null && rows.length !== expected) || !rows.some(row => row.id === anchor.id)) {
    return new Response("Selection does not match checkout.", { status: 409 });
  }
  let confirmed = rows;
  if (!rows.every(row => row.status === "confirmed" && row.payment_status !== "pending")) {
    const now = new Date().toISOString();
    if (rows.some(row => row.status !== "pending_payment" || row.payment_status !== "pending" || !row.hold_expires_at || row.hold_expires_at <= now)) {
      return new Response("That booking hold has expired. Please choose your times again.", { status: 409 });
    }
    const card = await savedSetupCard(env, session, "retrieve-booking-setup", anchor.reference);
    if (card.refusal) return card.refusal;
    const claimed = await claimHeldCardSetup(env, session, rows, card);
    confirmed = await loadRows();
    if (!claimed && (confirmed.length !== rows.length || confirmed.some(row => row.status !== "confirmed" || row.payment_status === "pending"))) {
      return new Response("Your card, account or held lessons changed. Please choose your times again.", { status: 409 });
    }
  }
  // A failure after the booking commit must let Stripe retry its confirmation
  // email. Its existing dedupe key and lifecycle guard handle repeated delivery.
  // A later move or cancellation owns its own message, rather than a fresh
  // booking confirmation carrying that later lesson's details.
  if (confirmed.length !== rows.length || confirmed.some(row => row.status !== "confirmed" || row.sequence !== 0)) {
    return new Response("Booking has since changed.", { status: 200 });
  }
  const { results: series } = await env.DB.prepare(
    "SELECT * FROM booking_series WHERE id IN (SELECT DISTINCT series_id FROM bookings WHERE stripe_session_id = ? AND student_id = ?)"
  ).bind(session.id, anchor.student_id).all();
  const lessonType = await env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?").bind(anchor.lesson_type_id).first();
  const settings = await loadSettings(env);
  let skipped = [];
  try { skipped = JSON.parse(session.metadata.skipped ?? "[]").map(startAt => ({ startAt })); } catch { /* Optional display detail. */ }
  let notifications;
  if (expected !== null) {
    notifications = await notifySelection(env, { rows: confirmed, lessonType, settings, series, skipped });
  } else if (session.metadata?.series_id) {
    const manageUrls = {};
    for (const row of confirmed) manageUrls[row.id] = studentManageUrl(env, await createManageToken(row.id, env.BOOKING_TOKEN_SECRET));
    notifications = await notifySeries(env, { rows: confirmed, lessonType, settings, series: series[0], manageUrls, skipped });
  } else {
    notifications = await notify(env, { event: "booked", row: confirmed[0], lessonType, settings,
      manageUrl: studentManageUrl(env, await createManageToken(anchor.id, env.BOOKING_TOKEN_SECRET)) });
  }
  // A successful booking can outlive a transient database or mail outage.
  // Keep the webhook retryable until its notification is safely accounted for.
  // Held/no-email notices are intentional successes from the existing notifier.
  if (notifications.some(result => result.status === "rejected" || !result.value.ok)) {
    return new Response("Booking confirmed; its notification will be retried.", { status: 503 });
  }
  return new Response("ok", { status: 200 });
}

/** How long a recipe with no lessons yet is left for the request still writing it. */
const EMPTY_SERIES_GRACE_MINUTES = 10;

/**
 * Releases slots whose checkout was abandoned, in the 5-minute sweep.
 * Availability already ignores an expired hold, so this is only housekeeping
 * to stop the table filling with dead rows; it once ran, unawaited, on every
 * look at the calendar.
 */
export async function releaseExpiredHolds(env) {
  await env.DB.prepare(
    "DELETE FROM bookings WHERE status = 'pending_payment' AND hold_expires_at IS NOT NULL AND hold_expires_at < ?"
  )
    .bind(new Date().toISOString())
    .run();

  // A saved-card run whose setup was abandoned leaves a series row with no
  // bookings once the holds above are swept; without this it lingers forever.
  // A recipe is written a moment before its first lesson is tied to it, and
  // this can run at any moment, so one only just made is left
  // alone: taking it then failed that booking part way, with its first lesson
  // booked and no run. Holds outlast the wait, so an abandoned setup's recipe
  // still goes in the sweep that takes its holds.
  await env.DB.prepare(
    `DELETE FROM booking_series WHERE id IN (
       SELECT s.id FROM booking_series s
       LEFT JOIN bookings b ON b.series_id = s.id
       WHERE b.id IS NULL AND s.created_at < ?
     )`
  ).bind(new Date(Date.now() - EMPTY_SERIES_GRACE_MINUTES * 60000).toISOString()).run();
}

/**
 * Replace a student's own unfinished card setup before their new booking claims.
 *
 * A setup hold reserves its lessons even from their owner, so backing out of
 * Stripe's form, reloading or closing the tab left the student refused by their
 * own hold, and for 35 minutes it counted as a prior lesson against the trial.
 * A hold goes only once Stripe reports its Checkout Session expired, which it
 * does only to a session that can no longer complete: a setup the student did
 * finish keeps its hold for the webhook to confirm. A lapsed hold can never be
 * confirmed, so it simply goes.
 */
async function releaseOwnCardSetups(env, ctx, studentId, now, sessionIdentity) {
  const identityCurrent = async () => Boolean(await env.DB.prepare(`SELECT 1 AS current WHERE ${studentSessionSql()}`)
    .bind(...sessionIdentity).first());
  const { results } = await env.DB.prepare(
    `SELECT id, series_id, stripe_session_id, hold_expires_at FROM bookings
     WHERE student_id = ? AND status = 'pending_payment' AND payment_status = 'pending'
       AND ${studentSessionSql()}`
  )
    .bind(studentId, ...sessionIdentity)
    .all();
  const holds = results ?? [];
  if (!holds.length) return identityCurrent();

  const nowIso = now.toISOString();
  const released = [];
  for (const sessionId of new Set(holds.map((hold) => hold.stripe_session_id ?? ""))) {
    const group = holds.filter((hold) => (hold.stripe_session_id ?? "") === sessionId);
    // Authorize this exact checkout just before provider work. A recovered
    // owner may already have replaced it, so an account ID alone is not enough.
    const eligible = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM bookings b WHERE b.student_id = ? AND b.status = 'pending_payment' AND b.payment_status = 'pending'
         AND EXISTS (SELECT 1 FROM json_each(?) snapshot WHERE json_extract(snapshot.value, '$.id') = b.id
           AND json_extract(snapshot.value, '$.stripe_session_id') IS b.stripe_session_id
           AND json_extract(snapshot.value, '$.hold_expires_at') IS b.hold_expires_at
           AND json_extract(snapshot.value, '$.series_id') IS b.series_id)
         AND ${studentSessionSql()}`
    ).bind(studentId, JSON.stringify(group), ...sessionIdentity).first();
    if (eligible?.n !== group.length) continue;
    if (group.every((hold) => !hold.hold_expires_at || hold.hold_expires_at <= nowIso)) {
      released.push(...group);
      // Its Stripe form may still be open; completing it would confirm nothing.
      if (sessionId) ctx.waitUntil(expireCheckoutSession(env, sessionId).catch(() => undefined));
    } else if (sessionId && await checkoutSessionExpired(env, sessionId)) {
      released.push(...group);
    }
  }
  if (!released.length) return identityCurrent();

  // Expiry accepted before recovery can finish. Only its original snapshots
  // may be removed, never a newer checkout attached to the recovered account.
  await env.DB.batch([
    env.DB.prepare(
      `DELETE FROM bookings WHERE student_id = ? AND status = 'pending_payment' AND payment_status = 'pending'
         AND EXISTS (SELECT 1 FROM json_each(?) snapshot WHERE json_extract(snapshot.value, '$.id') = bookings.id
           AND json_extract(snapshot.value, '$.stripe_session_id') IS bookings.stripe_session_id
           AND json_extract(snapshot.value, '$.hold_expires_at') IS bookings.hold_expires_at
           AND json_extract(snapshot.value, '$.series_id') IS bookings.series_id)`
    ).bind(studentId, JSON.stringify(released)),
    env.DB.prepare(
      `DELETE FROM booking_series WHERE id IN (SELECT value FROM json_each(?)) AND student_id = ?
         AND NOT EXISTS (SELECT 1 FROM bookings WHERE series_id = booking_series.id)`
    ).bind(JSON.stringify([...new Set(released.map((hold) => hold.series_id).filter(Boolean))]), studentId)
  ]);
  return identityCurrent();
}

/** True only once Stripe reports the session expired, so it can never complete. */
async function checkoutSessionExpired(env, sessionId) {
  try {
    if ((await expireCheckoutSession(env, sessionId))?.status === "expired") return true;
  } catch {
    // Already expired, already complete, or Stripe unreachable: read which.
  }
  try {
    return (await retrieveCheckoutSession(env, sessionId))?.status === "expired";
  } catch {
    return false;
  }
}

// --- Accounts ---------------------------------------------------------------

async function handleRegister(request, env) {
  const body = await readJson(request);
  const email = normaliseEmail(body.email);
  const name = cleanText(body.name, 120);
  const phone = cleanText(body.phone, 40);
  const nif = normaliseNif(body.nif);
  const timezone = isValidTimeZone(body.timezone) ? body.timezone : homeZone();

  if (name.length < 2) return fail("Please give your name.", 400, request, env);
  if (!isEmail(email)) return fail("Please give a valid email address.", 400, request, env);

  const problem = passwordProblem(body.password) ?? nifProblem(nif);
  if (problem) return fail(problem, 400, request, env);

  // Accounts need no email proof, so the address they come from is the only
  // brake on minting them to hold slots or to send mail.
  const ip = await rateLimitIp(env, request);
  if (!await takeRateLimit(env, `register:${ip}`, 5, 3600)) {
    return fail("Too many new accounts from this connection. Please try again in an hour.", 429, request, env);
  }

  const existing = await env.DB.prepare("SELECT id FROM students WHERE email = ?").bind(email).first();
  if (existing) {
    return fail("There is already an account with that email. Try signing in instead.", 409, request, env);
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  const inserted = await env.DB.prepare(
    "INSERT INTO students (id, email, name, phone, nif, timezone, password_hash, created_at, last_login_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING"
  )
    .bind(id, email, name, phone, nif, timezone, await hashPassword(body.password), now, now)
    .run();

  if (!inserted.meta?.changes) {
    return fail("There is already an account with that email. Try signing in instead.", 409, request, env);
  }

  const student = await env.DB.prepare("SELECT * FROM students WHERE id = ?").bind(id).first();
  return json(
    { student: publicStudent(student), session: await createSession(id, env.BOOKING_TOKEN_SECRET) },
    201,
    request,
    env
  );
}

async function handleLogin(request, env) {
  const body = await readJson(request);
  const email = normaliseEmail(body.email);

  if (!isEmail(email)) return fail("Please give a valid email address.", 400, request, env);

  // Reserve one attempt atomically, before the expensive password check. A
  // read-the-count-then-record design let a burst of parallel requests all pass
  // the same check and slip past the budget, and clearing the count on success
  // let one correct guess inside a burst reset it. A fixed-window reservation
  // does neither: eight attempts per 15 minutes per address, whatever they cost.
  if (!await takeRateLimit(env, `login:${email}`, 8)) {
    return fail("Too many attempts. Please wait a few minutes and try again.", 429, request, env);
  }

  const student = await env.DB.prepare("SELECT * FROM students WHERE email = ?").bind(email).first();

  // One message for both cases, so this cannot be used to discover which
  // addresses have accounts. The password is still verified against a dummy
  // hash when there is no account, so the reply takes the same time either way.
  const stored = student?.password_hash || "pbkdf2$6x100000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
  const correct = await verifyPassword(String(body.password ?? ""), stored);

  if (!student || !correct) {
    return fail("That email and password do not match.", 401, request, env);
  }

  // The reservation above is not cleared on success: a correct password inside a
  // guessing burst must not reopen the window for the next guesses.
  const loggedIn = await env.DB.prepare("UPDATE students SET last_login_at = ? WHERE id = ? AND email = ? AND session_version = ? AND password_hash = ?")
    .bind(new Date().toISOString(), student.id, student.email, student.session_version ?? 0, stored)
    .run();
  if (!(loggedIn?.meta?.changes > 0)) return fail("Your account changed. Please sign in again.", 401, request, env);

  return json(
    { student: publicStudent(student), session: await createSession(student.id, env.BOOKING_TOKEN_SECRET, student.session_version ?? 0) },
    200,
    request,
    env
  );
}

/**
 * Signs in with a Google ID token, creating the account on first use.
 *
 * First links need Google authority over the mailbox, or its authenticated,
 * email-verified site account. Returning identities match Google's stable sub.
 */
async function handleGoogleSignIn(request, env) {
  const clientId = env.GOOGLE_CLIENT_ID;
  if (!clientId) return fail("Google sign-in is not configured.", 503, request, env);

  const body = await readJson(request);
  const profile = await verifyGoogleIdToken(body.credential, clientId);
  if (!profile) return fail("That Google sign-in couldn’t be verified. Please try again.", 401, request, env);

  const now = new Date().toISOString();

  /*
   * The Google account id first, the address only as a fallback.
   *
   * Matching on email alone and then overwriting google_sub was an account
   * takeover waiting to happen: anyone who could point their own row at an
   * address someone else uses with Google would receive that person's account
   * on their next sign-in, and keep a password on it afterwards. `sub` is the
   * identifier Google actually promises is stable and unique to one account.
   * Email remains the fallback so someone who registered with a password and
   * later uses Google still lands on their own account — but only when that
   * row is not already claimed by a different Google account.
   */
  let student = await env.DB.prepare("SELECT * FROM students WHERE google_sub = ?").bind(profile.sub).first();
  let linkingIdentity = null;
  let session = "";
  const emailChallenge = "For this Google address, sign in by email first, or create an account with email.";

  if (!student) {
    // Google cannot prove the current owner of a third-party mailbox. Only
    // its already authenticated, email-verified site account may link it.
    let byEmail;
    if (!profile.emailAuthoritative) {
      byEmail = await currentStudent(request, env);
      if (!byEmail || byEmail.email !== profile.email || !byEmail.email_verified_at ||
          (byEmail.google_sub && byEmail.google_sub !== profile.sub)) {
        return fail(emailChallenge, 409, request, env);
      }
      const bearer = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
      linkingIdentity = [byEmail.id, byEmail.session_version ?? 0, await sessionHash(bearer)];
    } else {
      byEmail = await env.DB.prepare("SELECT * FROM students WHERE email = ?").bind(profile.email).first();
    }
    if (byEmail?.google_sub && byEmail.google_sub !== profile.sub) {
      return fail(
        "That address is already linked to a different Google account. Please sign in with your password.",
        409,
        request,
        env
      );
    }
    student = byEmail ?? null;
  }

  if (!student) {
    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO students (id, email, name, phone, timezone, password_hash, google_sub, created_at, last_login_at, email_verified_at)
       VALUES (?, ?, ?, '', ?, '', ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING`
    )
      .bind(id, profile.email, profile.name || profile.email.split("@")[0],
        isValidTimeZone(body.timezone) ? body.timezone : homeZone(), profile.sub, now, now, now)
      .run();
    // Another callback or password registration may have won since the read.
    // Resolve its row through the same verified first-link rules below.
    student = await env.DB.prepare("SELECT * FROM students WHERE email = ?").bind(profile.email).first();
    if (!student) throw new Error("Google account creation did not produce an account");
    if (student.google_sub && student.google_sub !== profile.sub) {
      return fail("That address is linked to another Google account.", 409, request, env);
    }
  }

  if (student) {
    const address = student.email;
    let confirmedVersion = student.session_version ?? 0;
    // The address is deliberately not rewritten here. A student who changed it
    // on the site means that change to stand, and forcing it back to whatever
    // Google holds would both undo them and collide with the unique index.
    if (!student.google_sub) {
      if (linkingIdentity) {
        // This account has already proved its mailbox and authenticated here.
        // Keep its password, sessions and pending mail-based access intact.
        const linked = await env.DB.prepare(`UPDATE students SET google_sub = ?, last_login_at = ?
          WHERE id = ? AND google_sub IS NULL AND email = ? AND email_verified_at IS NOT NULL
            AND ${studentSessionSql()}`)
          .bind(profile.sub, now, student.id, address, ...linkingIdentity).run();
        if (!(linked?.meta?.changes > 0)) return fail(emailChallenge, 409, request, env);
      } else {
        confirmedVersion += 1;
        // Registration did not prove ownership of this email. The verified
        // owner may keep the account's data, but must not inherit an attacker's
        // password or sessions. This first-link transition is atomic under two
        // concurrent Google callbacks; subsequent Google logins change neither.
        await env.DB.batch([
          env.DB.prepare(`UPDATE students SET google_sub = ?, password_hash = '', session_version = session_version + 1, last_login_at = ?,
            email_verified_at = COALESCE(email_verified_at, ?),
            card_consent_at = CASE WHEN email_verified_at IS NULL THEN NULL ELSE card_consent_at END
            WHERE id = ? AND google_sub IS NULL AND email = ? AND session_version = ?`)
            .bind(profile.sub, now, now, student.id, address, confirmedVersion - 1),
          ...forgetPendingAccess(env, student.id, { email: address, sessionVersion: confirmedVersion })
        ]);
      }
    } else {
      // A returning sub proves its identity. Only mailbox authority can also
      // mark an address whose proof was not recorded before.
      await env.DB.prepare(`UPDATE students SET last_login_at = ?,
        email_verified_at = CASE WHEN ? THEN COALESCE(email_verified_at, ?) ELSE email_verified_at END
        WHERE id = ? AND google_sub = ?`)
        .bind(now, profile.emailAuthoritative ? 1 : 0, now, student.id, profile.sub).run();
    }
    session = await createSession(student.id, env.BOOKING_TOKEN_SECRET, confirmedVersion);
    student = await env.DB.prepare(`SELECT * FROM students WHERE id = ? AND email = ? AND session_version = ?
      ${linkingIdentity ? "AND NOT EXISTS (SELECT 1 FROM revoked_sessions WHERE token_hash = ?)" : ""}`)
      .bind(student.id, address, confirmedVersion, ...(linkingIdentity ? [linkingIdentity[2]] : [])).first();
    if (!student || student.google_sub !== profile.sub) return fail("Your account changed. Please sign in again.", 409, request, env);
  }

  return json(
    { student: publicStudent(student), session },
    200,
    request,
    env
  );
}

async function handleForgot(request, env, ctx) {
  const body = await readJson(request);
  const email = normaliseEmail(body.email);
  const student = isEmail(email)
    ? await env.DB.prepare("SELECT * FROM students WHERE email = ?").bind(email).first()
    : null;

  // Three an hour per recipient: the per-address limit on /auth/ alone let one
  // connection send forty resets to the same inbox. Past the limit the answer
  // is unchanged, so the throttle reveals nothing either.
  if (student && await takeRateLimit(env, `forgot:${student.id}`, 3, 3600)) {
    const token = await createResetToken(student.id, env.BOOKING_TOKEN_SECRET);
    const nonce = token.split(".")[2];
    const issued = await env.DB.prepare(`INSERT OR REPLACE INTO password_resets (nonce, student_id, created_at)
      SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM students WHERE id = ? AND email = ? AND session_version = ?)`)
      .bind(nonce, student.id, new Date().toISOString(), student.id, student.email, student.session_version ?? 0)
      .run();
    if (!(issued?.meta?.changes > 0)) return json({ ok: true }, 200, request, env);

    const settings = await loadSettings(env);
    const resetUrl = siteUrl(env, `/reset-password/?token=${encodeURIComponent(token)}`);

    ctx.waitUntil(
      deliver(env, {
        to: student.email,
        ...passwordReset({ tutor: tutorOf(env), first: student.name.split(" ")[0], url: resetUrl }),
        kind: "password_reset",
        dedupeKey: `reset:${nonce}`,
        replyTo: settings.replyToEmail || env.TEACHER_EMAIL || settings.teacherEmail || undefined
      })
    );
  }

  // Always the same answer, whether or not the address has an account.
  return json({ ok: true }, 200, request, env);
}

async function handleReset(request, env) {
  const body = await readJson(request);
  const parsed = await readResetToken(body.token, env.BOOKING_TOKEN_SECRET);
  if (!parsed) return fail("That reset link has expired. Please request a new one.", 400, request, env);

  const problem = passwordProblem(body.password);
  if (problem) return fail(problem, 400, request, env);

  // Single use: the row is the record that this token has not been spent.
  const record = await env.DB.prepare("SELECT * FROM password_resets WHERE nonce = ? AND student_id = ?")
    .bind(parsed.nonce, parsed.studentId)
    .first();
  if (!record) return fail("That reset link has already been used. Please request a new one.", 400, request, env);
  const before = await env.DB.prepare("SELECT * FROM students WHERE id = ?").bind(parsed.studentId).first();
  if (!before) return fail("That reset link is no longer valid.", 400, request, env);
  const confirmedVersion = (before.session_version ?? 0) + 1;

  // The link reached the address on file, so a completed reset proves it.
  const reset = await env.DB.batch([
    env.DB.prepare(`UPDATE students SET password_hash = ?, session_version = session_version + 1,
      email_verified_at = COALESCE(email_verified_at, ?)
      WHERE id = ? AND email = ? AND session_version = ?
        AND EXISTS (SELECT 1 FROM password_resets WHERE nonce = ? AND student_id = students.id)`).bind(
      await hashPassword(body.password),
      new Date().toISOString(),
      parsed.studentId,
      before.email,
      before.session_version ?? 0,
      parsed.nonce
    ),
    ...forgetPendingAccess(env, parsed.studentId, { email: before.email, sessionVersion: confirmedVersion })
  ]);

  if (!(reset[0]?.meta?.changes > 0)) return fail("That reset link has already been used.", 400, request, env);

  const student = await env.DB.prepare("SELECT * FROM students WHERE id = ? AND email = ? AND session_version = ?")
    .bind(parsed.studentId, before.email, confirmedVersion).first();
  if (!student) return fail("Your account changed. Please request a new reset link.", 409, request, env);
  return json(
    { student: publicStudent(student), session: await createSession(student.id, env.BOOKING_TOKEN_SECRET, confirmedVersion) },
    200,
    request,
    env
  );
}

async function handleRecurringRates(request, env) {
  const student = await currentStudent(request, env);
  if (!student) return fail("Please sign in.", 401, request, env);
  if (request.method === "POST") {
    const bearer = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const sessionIdentity = [student.id, student.session_version ?? 0, await sessionHash(bearer)];
    if (!await takeRateLimit(env, `rate:${student.id}`, 8)) {
      return fail("Too many attempts. Please wait 15 minutes before trying again.", 429, request, env);
    }
    const body = await readJson(request);
    // Booking is pricing one length and names it. The profile has none to give,
    // so the code says which length it is for.
    const named = body.durationMinutes !== undefined && body.durationMinutes !== null;
    const rate = findRecurringCode(env.PRIVATE_RECURRING_CODES, body.code, named ? body.durationMinutes : undefined);
    if (!rate) {
      return fail(
        named
          ? `That code isn’t available for this lesson length. Check the code with ${tutorOf(env).shortName}.`
          : `We don’t recognise that code. Check it with ${tutorOf(env).shortName}.`,
        400,
        request,
        env
      );
    }
    // A first grant wins, including simultaneous redemptions. Neither a new
    // code nor removal from the catalogue silently replaces an agreed rate.
    // Each length keeps its own, so a 60 and a 90 minute code sit side by side.
    await env.DB.prepare(
      `INSERT INTO student_recurring_rates (student_id, duration_minutes, amount_cents, redeemed_at)
       SELECT ?, ?, ?, ? WHERE ${studentSessionSql()}
       ON CONFLICT(student_id, duration_minutes) DO NOTHING`
    ).bind(student.id, rate.duration, rate.cents, new Date().toISOString(), ...sessionIdentity).run();
    const rates = await studentRates(env, student.id);
    if (!await sameStudentSession(request, env, student)) return fail("Please sign in.", 401, request, env);
    if (rates[rate.duration] !== rate.cents) {
      return fail(
        `You already have an agreed rate for ${rate.duration}-minute lessons. Ask ${tutorOf(env).shortName} if it needs to change.`,
        409,
        request,
        env
      );
    }
    // Their lessons already booked at that length are on it at once, as any
    // price of theirs is (13 October 2026, Dan).
    await repriceStudent(env, student.id, new Date().toISOString(), sessionIdentity);
    if (!await sameStudentSession(request, env, student)) return fail("Please sign in.", 401, request, env);
    return json({ rates, saved: { durationMinutes: rate.duration, cents: rate.cents } }, 200, request, env);
  }
  const rates = await studentRates(env, student.id);
  if (!await sameStudentSession(request, env, student)) return fail("Please sign in.", 401, request, env);
  return json({ rates }, 200, request, env);
}

async function handleStudentExpressions(request, env, path) {
  const student = await currentStudent(request, env);
  if (!student) return fail("Please sign in.", 401, request, env);
  if (!isStudentLike(student)) return fail("The picker is for student accounts. Use the preview in Expressions.", 403, request, env);
  const listing = path === "/me/expressions/paintings";
  const paintedId = path.match(PAINTING_PATH)?.[1];
  // Closed to students (the default): they read an empty collection, so Your
  // lessons shows no card, and a pick or a painting is refused before anything
  // is written.
  if (!expressionsOpenToStudents(env, await loadSettings(env))) {
    return request.method === "POST"
      ? fail("Expressions are not open yet.", 404, request, env)
      : json(listing ? { paintings: [] } : closedExpressions(), 200, request, env);
  }
  try {
    const bearer = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const authorization = {
      sql: `EXISTS (SELECT 1 FROM students WHERE id = ? AND session_version = ? AND ${studentLikeSql()})
        AND NOT EXISTS (SELECT 1 FROM revoked_sessions WHERE token_hash = ?)`,
      values: [student.id, student.session_version ?? 0, await sessionHash(bearer)]
    };
    const data = paintedId ? await keepPainting(env.DB, student.id, paintedId, await readJson(request, PAINTING_BODY_LIMIT), authorization)
      : listing ? await studentPaintings(env.DB, student.id, true)
      : request.method === "POST" ? await pickExpression(env.DB, student.id, await readJson(request, 1024), authorization)
      : await studentExpressions(env.DB, student.id);
    const current = await currentStudent(request, env);
    if (!current || current.id !== student.id || (current.session_version ?? 0) !== (student.session_version ?? 0)) {
      return fail("Please sign in again.", 401, request, env);
    }
    if (!isStudentLike(current)) return fail("The picker is for student accounts. Use the preview in Expressions.", 403, request, env);
    return json(data, 200, request, env);
  } catch (error) {
    if (error instanceof ExpressionProblem) return fail(error.message, error.status, request, env);
    if (/no such (table: (expressions|expression_picks)|column: (p\.)?paint)/.test(String(error))) {
      return fail("The expressions are not ready yet. Please try again later.", 503, request, env);
    }
    throw error;
  }
}

/** Approved translations only, for anyone reading a published expression; never who wrote them. */
async function handleShownTranslations(request, env, expressionId) {
  try {
    return json(await approvedTranslations(env.DB, expressionId), 200, request, env);
  } catch (error) {
    if (error instanceof ExpressionProblem) return fail(error.message, error.status, request, env);
    if (translationsMissing(error)) return fail("Translations are not ready yet. Please try again later.", 503, request, env);
    throw error;
  }
}

/** A student's own translation, waiting for Inês. Teachers review rather than add. */
async function handleNewTranslation(request, env, expressionId) {
  const student = await currentStudent(request, env);
  if (!student) return fail("Please sign in.", 401, request, env);
  if (student.role !== "student") return fail("Only students can add translations.", 403, request, env);
  if (!expressionsOpenToStudents(env, await loadSettings(env))) return fail("Expressions are not open yet.", 404, request, env);
  try {
    const bearer = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const authorization = {
      sql: `EXISTS (SELECT 1 FROM students WHERE id = ? AND session_version = ? AND role = 'student')
        AND NOT EXISTS (SELECT 1 FROM revoked_sessions WHERE token_hash = ?)`,
      values: [student.id, student.session_version ?? 0, await sessionHash(bearer)]
    };
    const data = await submitTranslation(env.DB, student.id, expressionId, await readJson(request, 4096), authorization, tutorOf(env));
    return json(data, 201, request, env);
  } catch (error) {
    if (error instanceof ExpressionProblem) return fail(error.message, error.status, request, env);
    if (translationsMissing(error)) return fail("Translations are not ready yet. Please try again later.", 503, request, env);
    throw error;
  }
}

async function handleMe(request, env) {
  const student = await currentStudent(request, env);
  if (!student) return fail("Please sign in.", 401, request, env);

  // The settings, lessons and weekly runs are read in one D1 batch round-trip
  // rather than separate queries: Your lessons waits on this reply.
  const now = new Date();
  const meBatch = [
    env.DB.prepare(SETTINGS_SQL),
    env.DB.prepare(
      `SELECT b.*, l.name AS lesson_name, l.duration_minutes, l.price_cents
       FROM bookings b JOIN lesson_types l ON l.id = b.lesson_type_id
       WHERE b.student_id = ? AND EXISTS (SELECT 1 FROM students s WHERE s.id = b.student_id AND s.session_version = ?) ORDER BY b.starts_at DESC`
    ).bind(student.id, student.session_version ?? 0),
    // Only what the page needs to say "this repeats, and here is how to stop it".
    env.DB.prepare(
      `SELECT s.id, s.weekday, s.minute_of_day, s.paused_at, s.paused_until FROM booking_series s
       WHERE s.student_id = ? AND s.status = 'active'
         AND EXISTS (SELECT 1 FROM students owner WHERE owner.id = s.student_id AND owner.session_version = ?)`
    ).bind(student.id, student.session_version ?? 0),
    ...(isStudentLike(student)
      ? [
          // Lessons Inês added that they have had and a card can still pay for
          // (11 November 2026, Dan: "pay for any outstanding lessons"), oldest
          // first, offered on Your lessons; the preview and approval check each again.
          env.DB.prepare(
            `SELECT b.id FROM bookings b JOIN lesson_types l ON l.id = b.lesson_type_id
             WHERE b.starts_at <= ? AND ${CARD_LESSON_SQL}
               AND EXISTS (SELECT 1 FROM students s WHERE s.id = b.student_id AND s.session_version = ?)
             ORDER BY b.starts_at LIMIT ${MAX_CARD_LESSONS}`
          ).bind(now.toISOString(), student.id, student.session_version ?? 0)
        ]
      : [])
  ];
  const [settingsRes, bookingsRes, seriesRes, outstandingRes] = await env.DB.batch(meBatch);
  const settings = parseSettingsRows(env, settingsRes?.results);
  const results = bookingsRes?.results;
  const seriesRows = seriesRes?.results;
  const outstandingRows = isStudentLike(student) ? outstandingRes?.results : [];

  /*
   * Book again is asked only of the soonest few cancelled lessons to come,
   * with the student already held here and one price per lesson type, so a
   * stopped weekly run does not cost a dozen reads per row. Any other one
   * still gets the real answer from its own link.
   */
  const offered = new Set((results ?? [])
    .filter((row) => row.status === "cancelled" && Date.parse(row.starts_at) > now.getTime())
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
    .slice(0, REBOOK_OFFERS_LISTED).map((row) => row.id));
  const known = { student, lessonTypes: new Map() };
  const bookings = await Promise.all(
    (results ?? []).map(async (row) => ({
      reference: row.reference,
      status: row.status,
      startAt: row.starts_at,
      endAt: row.ends_at,
      cancelledAt: row.cancelled_at ?? null,
      location: row.location,
      meetingUrl: meetingUrl(row),
      notes: row.notes,
      lessonType: {
        id: row.lesson_type_id,
        name: lessonName({ id: row.lesson_type_id, name: row.lesson_name, duration_minutes: row.duration_minutes }),
        durationMinutes: row.duration_minutes,
        priceCents: row.amount_cents ?? row.price_cents
      },
      isPast: new Date(row.ends_at) <= now,
      minimumNoticeHours: bookingNoticeHours(row, settings),
      sameDayFeeCents: bookingSameDayFeeCents(row, settings),
      sameDayFeeApplies: changePolicy(row, now, bookingNoticeHours(row, settings)).feeApplies && bookingSameDayFeeCents(row, settings) > 0,
      sameDayFeeAutomatic: row.payment_status === "scheduled" || row.payment_status === "processing",
      changeLocked: changePolicy(row, now, bookingNoticeHours(row, settings)).locked,
      paymentStatus: row.payment_status,
      seriesId: row.series_id ?? null,
      // Whole-run moves use current notice and the original consent version.
      ...(row.series_id && row.status === "confirmed" ? { seriesChangeLate: changePolicy(row, now, settings.minimumNoticeHours).late } : {}),
      // Inês added it; until a card covers it, it is paid to her as before.
      addedByTeacher: Boolean(row.added_by_teacher),
      // She has been paid for it by hand, so no card is asked for it.
      paidByHand: row.payment_consent_version === PAID_BY_HAND_MARK,
      // Asked only of a cancelled lesson still to come.
      ...(offered.has(row.id) ? await rebookOffer(env, row, settings, now, known) : { canRebook: false }),
      manageToken: await createManageToken(row.id, env.BOOKING_TOKEN_SECRET)
    }))
  );

  const series = (seriesRows ?? []).map((row) => ({
    id: row.id,
    weekday: row.weekday,
    minuteOfDay: row.minute_of_day,
    paused: Boolean(row.paused_at),
    pausedAt: row.paused_at ?? null,
    pausedUntil: row.paused_until ?? null
  }));

  const [usualSlot, current] = await Promise.all([
    computeUsualSlot(env, student, results ?? [], now),
    currentStudent(request, env)
  ]);
  if (!current || current.id !== student.id || current.session_version !== student.session_version) return fail("Please sign in again.", 401, request, env);
  const feedOrigin = new URL(request.url).origin;
  const calendarFeedToken = student.calendar_feed_token || null;
  const calendarFeedUrl = calendarFeedToken ? `${feedOrigin}/calendar/student/${encodeURIComponent(calendarFeedToken)}.ics` : null;
  return json(
    { student: publicStudent(student), bookings, series, usualSlot, calendarFeedToken, calendarFeedUrl,
      sameDayFeeCents: settings.sameDayChangeFeeCents, noShowFeeCents: settings.noShowFeeCents, minimumNoticeHours: settings.minimumNoticeHours, cardsAccepted: cardsTaken(env, settings),
      // Where their connection is, so asking where they live can offer it
      // first. Only a suggestion: travel and VPNs make it wrong for some.
      connectionCountry: connectionCountry(request),
      outstandingLessons: cardsTaken(env, settings) ? (outstandingRows ?? []).map((row) => row.id) : [],
      // The card they saved, so agreeing to put lessons to come on it needs
      // no card details again; empty with none.
      savedCardKey: cardsTaken(env, settings) ? await savedCardKey(student) : "" },
    200,
    request,
    env
  );
}

/**
 * "Book again · usual time" hint for a student with no upcoming booking:
 * finds the commonest recent Porto weekday/time/lessonType/location across
 * their last 12 completed non-trial lessons (ties broken by most recent), then
 * probes up to 4 weeks ahead for the soonest bookable date/time.
 */
async function computeUsualSlot(env, student, bookingRows, now = new Date()) {
  const hasUpcoming = (bookingRows ?? []).some(
    (row) => row.status === "confirmed" && Date.parse(row.ends_at) > now.getTime()
  );
  if (hasUpcoming) return null;

  const recent = (bookingRows ?? [])
    .filter((row) =>
      row.status === "confirmed" &&
      row.attendance_status !== "no_show" &&
      row.lesson_type_id !== "trial" &&
      Date.parse(row.ends_at) <= now.getTime()
    )
    .slice(0, 12);
  if (!recent.length) return null;

  const counts = new Map();
  for (let index = 0; index < recent.length; index += 1) {
    const row = recent[index];
    const slot = slotOf(row.starts_at);
    const loc = normaliseLocation(row.location);
    const key = `${slot.weekday}|${slot.minuteOfDay}|${row.lesson_type_id}|${loc}`;
    const existing = counts.get(key);
    if (!existing) {
      counts.set(key, {
        weekday: slot.weekday,
        minuteOfDay: slot.minuteOfDay,
        lessonTypeId: row.lesson_type_id,
        location: loc,
        count: 1,
        bestIndex: index
      });
    } else {
      existing.count += 1;
    }
  }
  const top = [...counts.values()].sort((a, b) => b.count - a.count || a.bestIndex - b.bestIndex)[0];
  if (!top) return null;

  const lessonType = await loadLessonType(env, top.lessonTypeId);
  if (!lessonType) return null;

  const todayKey = dateKey(now, homeZone());
  const todayWeekday = weekdayOf(todayKey);
  const offset = (top.weekday - todayWeekday + 7) % 7;
  let candidateKey = addDaysToKey(todayKey, offset);
  const candidates = [];

  for (let week = 0; week < 5; week += 1) {
    const parsed = parseDateKey(candidateKey);
    if (parsed) {
      const start = zonedToUtc(parsed.year, parsed.month, parsed.day, top.minuteOfDay, homeZone());
      if (start.getTime() > now.getTime()) {
        candidates.push({ key: candidateKey, startIso: start.toISOString() });
      }
    }
    candidateKey = addDaysToKey(candidateKey, 7);
  }

  let nextStartAt = null;
  let nextEndAt = null;
  if (candidates.length) {
    const { slotsByDate } = await computeAvailability(env, {
      fromKey: candidates[0].key,
      toKey: candidates[candidates.length - 1].key,
      lessonType,
      now,
      ignoreHoldsOf: student.id,
      location: top.location,
      dates: new Set(candidates.map((candidate) => candidate.key))
    });
    for (const candidate of candidates) {
      const match = (slotsByDate[candidate.key] ?? []).find((slot) => slot.startAt === candidate.startIso);
      if (match) {
        nextStartAt = match.startAt;
        nextEndAt = match.endAt;
        break;
      }
    }
  }

  return {
    weekday: top.weekday,
    minuteOfDay: top.minuteOfDay,
    lessonTypeId: lessonType.id,
    lessonName: lessonName(lessonType),
    durationMinutes: lessonType.duration_minutes,
    location: top.location,
    nextStartAt,
    nextEndAt,
    bookable: Boolean(nextStartAt)
  };
}

/** Shared JSON / printable-HTML statement responder for student & admin routes. */
async function handleStatementResponse(request, env, url, student) {
  const month = receiptMonth(url.searchParams.get("month") ?? dateKey(new Date(), homeZone()).slice(0, 7));
  if (!month) return fail("Choose a month as YYYY-MM.", 400, request, env);

  const from = zonedToUtc(month.year, month.month, 1, 0, homeZone());
  const to = month.month === 12
    ? zonedToUtc(month.year + 1, 1, 1, 0, homeZone())
    : zonedToUtc(month.year, month.month + 1, 1, 0, homeZone());

  const [bookingsRes, settingsRes] = await env.DB.batch([
    env.DB.prepare(
      `SELECT b.*, l.duration_minutes, l.price_cents, COALESCE(s.nif, '') AS student_nif, COALESCE(s.residence_country, '') AS student_residence
       FROM bookings b JOIN lesson_types l ON l.id = b.lesson_type_id LEFT JOIN students s ON s.id = b.student_id
       WHERE b.student_id = ? AND b.starts_at >= ? AND b.starts_at < ? AND b.status IN ('confirmed', 'cancelled')
       ORDER BY b.starts_at ASC`
    ).bind(student.id, from.toISOString(), to.toISOString()),
    env.DB.prepare(SETTINGS_SQL)
  ]);
  const results = bookingsRes?.results;
  const settings = parseSettingsRows(env, settingsRes?.results);

  const statement = buildMonthlyStatement({
    year: month.year,
    month: month.month,
    student,
    rows: results ?? [],
    tutor: tutorOf(env),
    settings,
    now: new Date()
  });

  if (url.searchParams.get("format") === "html") {
    return new Response(renderMonthlyStatementHtml(statement), {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
        ...corsHeaders(request, env)
      }
    });
  }

  return json(statement, 200, request, env);
}

/** Generate a 256-bit URL-safe token for subscribable student calendar feeds. */
function newCalendarFeedToken() {
  return base64Url(crypto.getRandomValues(new Uint8Array(32)));
}

async function handleGetCalendarFeed(request, env, url) {
  const student = await currentStudent(request, env);
  if (!student) return fail("Please sign in.", 401, request, env);
  const token = student.calendar_feed_token || null;
  const feedUrl = token ? `${url.origin}/calendar/student/${encodeURIComponent(token)}.ics` : null;
  return json({ token, url: feedUrl }, 200, request, env);
}

async function handleRotateCalendarFeed(request, env, url) {
  const student = await currentStudent(request, env);
  if (!student) return fail("Please sign in.", 401, request, env);
  const bearer = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const identity = [student.id, student.session_version ?? 0, await sessionHash(bearer)];
  const token = newCalendarFeedToken();
  const changed = await env.DB.prepare(
    `UPDATE students SET calendar_feed_token = ?
     WHERE id = ? AND erased_at IS NULL AND ${studentSessionSql()}`
  ).bind(token, student.id, ...identity).run();
  if (!(changed?.meta?.changes > 0)) return fail("Please sign in again.", 401, request, env);
  return json({ ok: true, token, url: `${url.origin}/calendar/student/${encodeURIComponent(token)}.ics` }, 200, request, env);
}

async function handleRevokeCalendarFeed(request, env) {
  const student = await currentStudent(request, env);
  if (!student) return fail("Please sign in.", 401, request, env);
  const bearer = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const identity = [student.id, student.session_version ?? 0, await sessionHash(bearer)];
  const changed = await env.DB.prepare(
    `UPDATE students SET calendar_feed_token = NULL
     WHERE id = ? AND erased_at IS NULL AND ${studentSessionSql()}`
  ).bind(student.id, ...identity).run();
  if (!(changed?.meta?.changes > 0)) return fail("Please sign in again.", 401, request, env);
  return json({ ok: true, token: null, url: null }, 200, request, env);
}

async function handleStudentCalendarFeed(request, env, token) {
  const student = await env.DB.prepare(
    "SELECT id, name, email, timezone, erased_at FROM students WHERE calendar_feed_token = ? AND erased_at IS NULL"
  ).bind(token).first();
  if (!student) {
    return new Response("Calendar feed not found.", {
      status: 404,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'"
      }
    });
  }

  const now = new Date();
  const [settingsRes, bookingsRes] = await env.DB.batch([
    env.DB.prepare(SETTINGS_SQL),
    env.DB.prepare(
      `SELECT b.*, l.name AS lesson_name, l.duration_minutes
       FROM bookings b JOIN lesson_types l ON l.id = b.lesson_type_id
       WHERE b.student_id = ? AND b.status = 'confirmed' AND b.ends_at >= ?
       ORDER BY b.starts_at ASC LIMIT 200`
    ).bind(student.id, now.toISOString())
  ]);
  const settings = parseSettingsRows(env, settingsRes?.results);
  const results = bookingsRes?.results;

  const tutor = tutorOf(env);
  const events = await Promise.all((results ?? []).map(async (row) => {
    const manageToken = await createManageToken(row.id, env.BOOKING_TOKEN_SECRET);
    const manageUrl = studentManageUrl(env, manageToken);
    const lt = { id: row.lesson_type_id, name: row.lesson_name, duration_minutes: row.duration_minutes };
    const meet = meetingUrl(row);
    const loc = row.location === "porto"
      ? (settings.portoAddress || `In person, ${tutor.place.city}`)
      : (meet || "Online");
    const descLines = [
      lessonLine(lt),
      `Teacher: ${settings.teacherName || tutor.name}`,
      ...(meet ? [`Join Google Meet: ${meet}`] : []),
      `Reference: ${row.reference}`,
      `Manage: ${manageUrl}`
    ];
    return {
      uid: calendarUid(row.id),
      sequence: row.sequence,
      summary: `${lessonName(lt)} — ${tutor.shortName}`,
      description: descLines.join("\n"),
      location: loc,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      organiserName: settings.teacherName || tutor.name,
      organiserEmail: tutor.site.mailSender,
      url: manageUrl
    };
  }));

  const body = buildCalendarFeed({
    calendarName: `${tutor.brand} — Lessons`,
    events,
    now
  });
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="portuguese-lessons.ics"',
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'"
    }
  });
}

// --- Quiet waitlist --------------------------------------------------------

const WAITLIST_DAYS_TTL = 60;
const WAITLIST_WINDOWS = new Set(["any", "morning", "afternoon", "evening"]);
const WAITLIST_MODES = new Set(["any", "online", "porto"]);

function normalisePreferredDays(value) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > 7) return null;
  const set = new Set();
  for (const day of value) {
    if (typeof day !== "number" || !Number.isInteger(day) || day < 0 || day > 6) return null;
    set.add(day);
  }
  return [...set].sort((a, b) => a - b);
}

function slotMatchesWaitlist(slotStartIso, entry) {
  const slot = slotOf(slotStartIso);
  let days = [];
  try {
    const parsed = JSON.parse(entry.preferred_days || "[]");
    if (Array.isArray(parsed)) days = parsed;
  } catch {
    days = [];
  }
  if (days.length && !days.includes(slot.weekday)) return false;
  if (entry.preferred_window === "morning") return slot.minuteOfDay < 720;
  if (entry.preferred_window === "afternoon") return slot.minuteOfDay >= 720 && slot.minuteOfDay < 1020;
  if (entry.preferred_window === "evening") return slot.minuteOfDay >= 1020;
  return true;
}

async function handleJoinWaitlist(request, env) {
  const ip = await rateLimitIp(env, request);
  if (!await takeRateLimit(env, `waitlist-ip:${ip}`, 10, 3600)) {
    return fail("Too many waitlist requests. Please wait an hour before trying again.", 429, request, env);
  }
  const student = await currentStudent(request, env);
  const body = await readJson(request, 8192);

  let email = "";
  let name = "";
  let studentId = null;
  if (student) {
    email = realEmail(student.email);
    if (!email) return fail("Add an email address to your account before joining the waitlist.", 400, request, env);
    name = student.name;
    studentId = student.id;
  } else {
    email = normaliseEmail(body.email);
    if (!isEmail(email)) return fail("Please enter a valid email address.", 400, request, env);
    name = cleanText(body.name, 120);
  }

  if (!await takeRateLimit(env, `waitlist-email:${await sign(email, env.BOOKING_TOKEN_SECRET)}`, 5, 3600)) {
    return fail("You’ve updated your waitlist recently. Please wait an hour before trying again.", 429, request, env);
  }

  const lessonTypeId = cleanText(body.lesson_type_id ?? body.lessonTypeId ?? body.lessonType, 40) || "single";
  const lessonType = await loadLessonType(env, lessonTypeId);
  if (!lessonType) return fail("That lesson type is not available.", 400, request, env);

  const preferredDays = normalisePreferredDays(body.preferred_days ?? body.preferredDays);
  if (preferredDays === null) return fail("Preferred days must be weekday numbers from 0 (Sunday) to 6 (Saturday).", 400, request, env);

  const preferredWindow = String(body.preferred_window ?? body.preferredWindow ?? "any");
  if (!WAITLIST_WINDOWS.has(preferredWindow)) {
    return fail("Preferred window must be any, morning, afternoon, or evening.", 400, request, env);
  }

  const mode = String(body.mode ?? body.location ?? "any");
  if (!WAITLIST_MODES.has(mode)) return fail("Mode must be any, online, or porto.", 400, request, env);

  const rawTz = typeof body.timezone === "string" ? body.timezone.trim() : "";
  const timezone = rawTz && isValidTimeZone(rawTz) ? rawTz : (student?.timezone && isValidTimeZone(student.timezone) ? student.timezone : homeZone());

  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + WAITLIST_DAYS_TTL * 86400000).toISOString();

  // Dedupe: renew an existing active unnotified entry for the same email + lesson type.
  const existing = await env.DB.prepare(
    `SELECT * FROM waitlist_entries
     WHERE lower(email) = ? AND lesson_type_id = ? AND notified_at IS NULL AND expires_at > ?
     ORDER BY created_at DESC LIMIT 1`
  ).bind(email, lessonType.id, nowIso).first();

  if (existing) {
    await env.DB.prepare(
      `UPDATE waitlist_entries
       SET student_id = COALESCE(student_id, ?), name = CASE WHEN ? != '' THEN ? ELSE name END,
           preferred_days = ?, preferred_window = ?, mode = ?, timezone = ?, expires_at = ?
       WHERE id = ?`
    ).bind(studentId, name, name, JSON.stringify(preferredDays), preferredWindow, mode, timezone, expiresAt, existing.id).run();
    const updated = await env.DB.prepare("SELECT * FROM waitlist_entries WHERE id = ?").bind(existing.id).first();
    return json({
      ok: true,
      entry: {
        id: updated.id,
        lessonTypeId: updated.lesson_type_id,
        preferredDays: JSON.parse(updated.preferred_days || "[]"),
        preferredWindow: updated.preferred_window,
        mode: updated.mode,
        timezone: updated.timezone,
        createdAt: updated.created_at,
        expiresAt: updated.expires_at
      },
      unsubscribeToken: updated.unsubscribe_token
    }, 201, request, env);
  }

  const activeCount = await env.DB.prepare(
    "SELECT COUNT(*) AS count FROM waitlist_entries WHERE lower(email) = ? AND notified_at IS NULL AND expires_at > ?"
  ).bind(email, nowIso).first();
  if (Number(activeCount?.count ?? 0) >= 3) {
    return fail("You already have 3 active waitlist requests. Remove one before adding another.", 409, request, env);
  }

  const id = crypto.randomUUID();
  const unsubscribeToken = base64Url(crypto.getRandomValues(new Uint8Array(24)));
  await env.DB.prepare(
    `INSERT INTO waitlist_entries (id, student_id, email, name, lesson_type_id, preferred_days, preferred_window, mode, timezone, unsubscribe_token, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(id, studentId, email, name, lessonType.id, JSON.stringify(preferredDays), preferredWindow, mode, timezone, unsubscribeToken, nowIso, expiresAt).run();

  return json({
    ok: true,
    entry: {
      id,
      lessonTypeId: lessonType.id,
      preferredDays,
      preferredWindow,
      mode,
      timezone,
      createdAt: nowIso,
      expiresAt
    },
    unsubscribeToken
  }, 201, request, env);
}

async function handleDeleteWaitlist(request, env, url, entryId) {
  const entry = await env.DB.prepare("SELECT * FROM waitlist_entries WHERE id = ?").bind(entryId).first();
  if (!entry) return fail("That waitlist entry couldn’t be found.", 404, request, env);

  let token = url.searchParams.get("token") ?? "";
  if (!token && request.headers.get("Content-Type")?.toLowerCase().startsWith("application/json")) {
    const body = await readJson(request, 4096);
    if (typeof body.token === "string") token = body.token;
  }

  const tokenMatches = Boolean(token) && safeEqual(token, entry.unsubscribe_token);
  const student = !tokenMatches ? await currentStudent(request, env) : null;
  const studentOwns = Boolean(student && (
    (entry.student_id && entry.student_id === student.id) ||
    (realEmail(student.email) && realEmail(student.email) === entry.email)
  ));
  const admin = !tokenMatches && !studentOwns ? await isAdmin(request, env) : null;
  if (admin === "throttled") return fail("Too many attempts. Please wait 15 minutes.", 429, request, env);

  if (!tokenMatches && !studentOwns && !admin) {
    return fail("Not authorised.", 401, request, env);
  }

  await env.DB.prepare("DELETE FROM waitlist_entries WHERE id = ?").bind(entry.id).run();
  return json({ ok: true, deleted: true, id: entry.id }, 200, request, env);
}

async function handleWaitlistUnsubscribe(request, env, url) {
  const tutor = tutorOf(env);
  if (request.method === "GET") {
    const token = url.searchParams.get("token") ?? "";
    if (!token) return unsubscribeHtmlResponse("Invalid waitlist link", "<p>This link is not valid.</p>", 400);
    const entry = await env.DB.prepare("SELECT id FROM waitlist_entries WHERE unsubscribe_token = ?").bind(token).first();
    if (!entry) {
      return unsubscribeHtmlResponse(
        "Already removed",
        `<p>You’re no longer on the waitlist for ${escapeHtmlPage(tutor.brand)}.</p>`,
        200
      );
    }
    return unsubscribeHtmlResponse(
      "Leave the waitlist",
      `<p>Confirm below to remove yourself from the waitlist for ${escapeHtmlPage(tutor.brand)}.</p>` +
        `<form method="POST" action="/waitlist/unsubscribe"><input type="hidden" name="token" value="${escapeHtmlPage(token)}"><button type="submit">Leave waitlist</button></form>`,
      200
    );
  }
  if (request.method !== "POST") return new Response("Method not allowed.", { status: 405 });
  const origin = request.headers.get("Origin");
  const allowed = String(env.ALLOWED_ORIGIN ?? "").split(",").map((value) => value.trim()).filter(Boolean);
  if (origin && origin !== url.origin && !allowed.includes(origin)) {
    return new Response("This origin is not allowed.", { status: 403 });
  }
  const ip = await rateLimitIp(env, request);
  if (!await takeRateLimit(env, `waitlist-unsub:${ip}`, 30)) {
    return unsubscribeHtmlResponse("Too many requests", "<p>Please wait a few minutes and try again.</p>", 429);
  }
  let token = url.searchParams.get("token") ?? "";
  if (!token) {
    const raw = await readBody(request, 4096);
    const contentType = (request.headers.get("Content-Type") ?? "").toLowerCase();
    if (contentType.startsWith("application/x-www-form-urlencoded")) {
      token = new URLSearchParams(raw).get("token") ?? "";
    } else if (contentType.startsWith("application/json")) {
      try { token = String(JSON.parse(raw)?.token ?? ""); } catch { token = ""; }
    }
  }
  if (!token) return unsubscribeHtmlResponse("Invalid waitlist link", "<p>This link is not valid.</p>", 400);
  await env.DB.prepare("DELETE FROM waitlist_entries WHERE unsubscribe_token = ?").bind(token).run();
  return unsubscribeHtmlResponse(
    "Removed from waitlist",
    `<p>You’ve been removed from the waitlist for ${escapeHtmlPage(tutor.brand)} and won’t receive waitlist emails.</p>`,
    200
  );
}

/**
 * Notify active waitlist entries at most once when a matching slot opens or
 * frees up on cancellation. Never spams: sets `notified_at` atomically before
 * sending and uses a unique `waitlist:<id>` dedupe key in `email_log`.
 */
export async function notifyWaitlist(env, { now = new Date(), freedSlot = null } = {}) {
  const nowIso = now.toISOString();
  await env.DB.prepare("DELETE FROM waitlist_entries WHERE expires_at <= ?").bind(nowIso).run();
  const { results: entries } = await env.DB.prepare(
    `SELECT * FROM waitlist_entries
     WHERE notified_at IS NULL AND expires_at > ?
     ORDER BY created_at ASC LIMIT 50`
  ).bind(nowIso).all();
  if (!entries?.length) return 0;

  const settings = await loadSettings(env);
  const teacherEmail = env.TEACHER_EMAIL || settings.teacherEmail;
  const todayKey = dateKey(now, homeZone());
  const horizonKey = addDaysToKey(todayKey, settings.bookingHorizonDays);
  const lessonTypesCache = new Map();
  const slotsCache = new Map();
  let notified = 0;

  const getLessonType = async (id) => {
    if (!lessonTypesCache.has(id)) lessonTypesCache.set(id, await loadLessonType(env, id));
    return lessonTypesCache.get(id);
  };

  const getBookableSlots = async (lessonType, location) => {
    const cacheKey = `${lessonType.id}:${location}`;
    if (!slotsCache.has(cacheKey)) {
      const { slotsByDate } = await computeAvailability(env, {
        fromKey: todayKey,
        toKey: horizonKey,
        lessonType,
        now,
        location
      });
      const flat = Object.values(slotsByDate)
        .flat()
        .map((s) => s.startAt)
        .filter((iso) => Date.parse(iso) > now.getTime())
        .sort();
      slotsCache.set(cacheKey, flat);
    }
    return slotsCache.get(cacheKey);
  };

  for (const entry of entries) {
    try {
      const lt = await getLessonType(entry.lesson_type_id);
      if (!lt) continue;

      // Skip erased accounts or people who already booked an upcoming lesson since joining.
      if (entry.student_id) {
        const studentRow = await env.DB.prepare("SELECT erased_at FROM students WHERE id = ?").bind(entry.student_id).first();
        if (studentRow?.erased_at) {
          await env.DB.prepare("DELETE FROM waitlist_entries WHERE id = ?").bind(entry.id).run();
          continue;
        }
      }
      const alreadyBooked = await env.DB.prepare(
        `SELECT 1 AS ok FROM bookings
         WHERE status = 'confirmed' AND starts_at > ?
           AND ((? IS NOT NULL AND student_id = ?) OR lower(trim(student_email)) = ?)
         LIMIT 1`
      ).bind(nowIso, entry.student_id ?? null, entry.student_id ?? null, entry.email.toLowerCase()).first();
      if (alreadyBooked) {
        await env.DB.prepare("UPDATE waitlist_entries SET notified_at = ? WHERE id = ? AND notified_at IS NULL")
          .bind(nowIso, entry.id).run();
        continue;
      }

      const candidateLocations = entry.mode === "porto" ? ["porto"]
        : entry.mode === "online" ? ["online"]
        : ["online", "porto"];

      let matchedStartAt = null;
      if (freedSlot && Date.parse(freedSlot.startAt) > now.getTime()) {
        if (slotMatchesWaitlist(freedSlot.startAt, entry)) {
          for (const loc of candidateLocations) {
            const check = await isSlotBookable(env, {
              startAt: freedSlot.startAt,
              lessonType: lt,
              now,
              ignoreHoldsOf: entry.student_id ?? null,
              location: loc
            });
            if (check.ok) {
              matchedStartAt = freedSlot.startAt;
              break;
            }
          }
        }
      } else {
        for (const loc of candidateLocations) {
          const allSlots = await getBookableSlots(lt, loc);
          const firstMatch = allSlots.find((iso) => slotMatchesWaitlist(iso, entry));
          if (firstMatch && (!matchedStartAt || firstMatch < matchedStartAt)) {
            matchedStartAt = firstMatch;
          }
        }
      }

      if (!matchedStartAt) continue;

      const claimed = await env.DB.prepare(
        "UPDATE waitlist_entries SET notified_at = ? WHERE id = ? AND notified_at IS NULL"
      ).bind(nowIso, entry.id).run();
      if (!(claimed?.meta?.changes > 0)) continue;

      const zone = isValidTimeZone(entry.timezone) ? entry.timezone : homeZone();
      const first = (entry.name || "").trim().split(" ")[0] || "";
      const bookUrl = siteUrl(env, `/book/?from=waitlist&lesson=${encodeURIComponent(lt.id)}&at=${encodeURIComponent(matchedStartAt)}`);
      const unsubUrl = siteUrl(env, `/waitlist/unsubscribe?token=${encodeURIComponent(entry.unsubscribe_token)}`);
      const rendered = waitlistSlotOpen({
        tutor: tutorOf(env),
        first,
        lessonName: lessonName(lt),
        when: lessonWhen(new Date(matchedStartAt), zone),
        url: bookUrl,
        unsubscribeUrl: unsubUrl
      });
      const sent = await deliver(env, {
        to: entry.email,
        subject: rendered.subject,
        kind: "waitlist_slot_open",
        bookingId: null,
        dedupeKey: `waitlist:${entry.id}`,
        replyTo: settings.replyToEmail || teacherEmail || undefined,
        content: rendered.content
      });
      if (sent?.ok) notified += 1;
    } catch (error) {
      console.error("waitlist-notify", entry.id, String(error?.message ?? error));
    }
  }
  return notified;
}

/**
 * Ask to change the address you sign in with.
 *
 * Nothing moves here. The new address is only written once it has proved it
 * receives mail, because an address change that takes effect on assertion alone
 * is a way to point your account at somebody else's inbox — and, before the
 * Google matching fix that ships with this, a way to take their account.
 *
 * The answer is the same whether or not the address is already taken. Telling
 * the caller "that one exists" would turn this endpoint into a way to test
 * whether a given person has an account, which is the thing sign-in and
 * forgotten-password already go out of their way not to reveal.
 */
async function handleRequestEmailChange(request, env, ctx) {
  const student = await currentStudent(request, env);
  if (!student) return fail("Please sign in.", 401, request, env);

  const body = await readJson(request);
  const email = normaliseEmail(body.email);
  if (!isEmail(email)) return fail("That email address doesn’t look right.", 400, request, env);
  if (email === student.email) return fail("That’s already your email address.", 400, request, env);

  // Each request mails an address the account has not proved it owns, so both
  // the sender and the recipient are bounded. Checked before the taken/free
  // fork so the limit says nothing about whether the address has an account.
  if (
    !await takeRateLimit(env, `email-change:${student.id}`, 3, 3600) ||
    !await takeRateLimit(env, `email-change-to:${email}`, 3, 3600)
  ) {
    return fail("That’s several requests in a short time. Please try again in an hour.", 429, request, env);
  }

  const taken = await env.DB.prepare("SELECT id FROM students WHERE email = ?").bind(email).first();
  const now = new Date().toISOString();

  if (!taken) {
    const token = await createResetToken(student.id, env.BOOKING_TOKEN_SECRET);
    const nonce = token.split(".")[2];

    // One pending change per student: asking again replaces the last request
    // rather than leaving a second live link in a second inbox.
    const bearer = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const current = `EXISTS (SELECT 1 FROM students WHERE id = ? AND email = ? AND session_version = ?)
      AND NOT EXISTS (SELECT 1 FROM revoked_sessions WHERE token_hash = ?)`;
    const identity = [student.id, student.email, student.session_version ?? 0, await sessionHash(bearer)];
    const [, issued] = await env.DB.batch([
      env.DB.prepare(`DELETE FROM email_changes WHERE student_id = ? AND ${current}`).bind(student.id, ...identity),
      env.DB.prepare(`INSERT INTO email_changes (nonce, student_id, new_email, created_at) SELECT ?, ?, ?, ? WHERE ${current}`)
        .bind(nonce, student.id, email, now, ...identity)
    ]);
    if (!(issued?.meta?.changes > 0)) return fail("Please sign in again.", 401, request, env);

    const settings = await loadSettings(env);
    const confirmUrl = siteUrl(env, `/book/?view=lessons&emailToken=${encodeURIComponent(token)}`);

    ctx.waitUntil(
      deliver(env, {
        to: email,
        ...emailChangeConfirm({ tutor: tutorOf(env), first: student.name.split(" ")[0], email, url: confirmUrl }),
        kind: "email_change",
        dedupeKey: `email-change:${nonce}`,
        replyTo: settings.replyToEmail || env.TEACHER_EMAIL || settings.teacherEmail || undefined
      })
    );

    // And a word to the address on file, which is the one that would notice a
    // change nobody asked for.
    ctx.waitUntil(
      deliver(env, {
        to: student.email,
        ...emailChangeNotice({ tutor: tutorOf(env), first: student.name.split(" ")[0], email }),
        kind: "email_change_notice",
        dedupeKey: `email-change-notice:${nonce}`,
        replyTo: settings.replyToEmail || env.TEACHER_EMAIL || settings.teacherEmail || undefined
      })
    );
  }

  return json({ ok: true, pending: email }, 200, request, env);
}

/**
 * Apply a change the new address has proved.
 *
 * Two loose ends are tidied here rather than left for later: any live password
 * reset is dropped, because a reset link already sitting in the old mailbox
 * would otherwise stay valid for its remaining hour and let whoever holds that
 * mailbox set a password on the account; and future lessons are re-addressed,
 * because that is where her confirmations and reminders are sent. Past and
 * cancelled lessons keep the address they were actually taken under — that is
 * the record of what happened, and rewriting it would be a small lie.
 */
async function handleConfirmEmailChange(request, env) {
  const student = await currentStudent(request, env);
  if (!student) return fail("Please sign in.", 401, request, env);

  const body = await readJson(request);
  // readResetToken returns { studentId, nonce }, not a string. Comparing the
  // object to an id was never equal, so every confirmation was refused —
  // including the right person's, with a valid link. It failed closed, so it
  // was a dead feature rather than an open door, but it was completely dead.
  const parsed = await readResetToken(body.token, env.BOOKING_TOKEN_SECRET);
  if (!parsed || parsed.studentId !== student.id) {
    return fail("That link is no longer valid. Please ask for a new one.", 400, request, env);
  }

  const nonce = parsed.nonce;
  const bearer = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const currentAccount = studentSessionSql();
  const tokenHash = await sessionHash(bearer);
  const identity = [student.id, student.session_version ?? 0, tokenHash];
  const clearPending = () => env.DB.prepare(`DELETE FROM email_changes WHERE nonce = ? AND student_id = ? AND ${currentAccount}`)
    .bind(nonce, student.id, ...identity).run();
  const pending = await env.DB.prepare("SELECT * FROM email_changes WHERE nonce = ? AND student_id = ?")
    .bind(nonce, student.id)
    .first();
  if (!pending) return fail("That link has already been used. Please ask for a new one.", 400, request, env);

  const now = new Date().toISOString();

  // Between the request and the click, someone else may have taken it.
  const taken = await env.DB.prepare("SELECT id FROM students WHERE email = ? AND id != ?")
    .bind(pending.new_email, student.id)
    .first();
  if (taken) {
    await clearPending();
    return fail("That address is now in use on another account.", 409, request, env);
  }

  try {
    const changed = await env.DB.batch([
      env.DB.prepare(`UPDATE students SET email = ?, google_sub = NULL, session_version = session_version + 1,
        email_verified_at = COALESCE(email_verified_at, ?)
        WHERE id = ? AND ${currentAccount} AND EXISTS (SELECT 1 FROM email_changes WHERE nonce = ? AND student_id = students.id)`)
        .bind(pending.new_email, now, student.id, ...identity, nonce),
      ...forgetPendingAccess(env, student.id, { email: pending.new_email, sessionVersion: (student.session_version ?? 0) + 1 }),
      // Lessons to come, and any whose money is still to settle: a card is
      // charged after the lesson, so its receipt or pay-now email must reach
      // the new address. Settled past lessons keep the one they were taken under.
      // Still to settle includes a lesson already had and open to pay her: a
      // link she sends can put it on a card, and its receipt once went to the
      // address they had replaced, or nowhere for a student who had just
      // given their first one. The stand-in for no address is no record of
      // anything, so it goes from every lesson.
      env.DB.prepare(`UPDATE bookings SET student_email = ?, updated_at = ?
        WHERE student_id = ? AND ((status IN ('confirmed', 'pending_payment') AND starts_at > ?)
            OR payment_status IN ('scheduled', 'processing', 'payment_due')
            OR same_day_fee_status IN ('scheduled', 'processing', 'payment_due')
            OR (status = 'confirmed' AND payment_status IN ('not_required', '${RECORDED}')
              AND COALESCE(payment_consent_version, '') != '${PAID_BY_HAND_MARK}')
            OR student_email LIKE '${NO_EMAIL_YET}%')
          AND EXISTS (SELECT 1 FROM students WHERE id = ? AND email = ? AND session_version = ?)`)
        .bind(pending.new_email, now, student.id, now, student.id, pending.new_email, (student.session_version ?? 0) + 1)
    ]);
    if (!(changed[0]?.meta?.changes > 0)) return fail("That link has already been used. Please sign in again.", 409, request, env);
  } catch {
    await clearPending();
    return fail("That address is now in use on another account.", 409, request, env);
  }

  const session = await createSession(student.id, env.BOOKING_TOKEN_SECRET, (student.session_version ?? 0) + 1);
  const updated = await env.DB.prepare(`SELECT * FROM students WHERE id = ? AND email = ? AND session_version = ?
    AND NOT EXISTS (SELECT 1 FROM revoked_sessions WHERE token_hash = ?)`)
    .bind(student.id, pending.new_email, (student.session_version ?? 0) + 1, tokenHash).first();
  if (!updated) return fail("Your account changed. Please sign in again.", 409, request, env);
  return json({ student: publicStudent(updated), session }, 200, request, env);
}

// The splats a student can wear beside their name (the site's
// src/lib/student-marks.ts names the same set); empty is their initial.
const STUDENT_MARKS = new Set(["", "burst", "bloom", "pool", "dance", "drift", "four", "duo", "scatter"]);

/*
 * A student she sets up from a name alone (13 October 2026, Dan: "she can
 * build upon that"). Email is the unique sign-in key and cannot be empty, so
 * theirs holds a placeholder no address can equal: every sign-in and send
 * path checks for a real address first, so nobody can sign in as them and
 * nothing is sent to them. Her list shows no email; their lessons and welcome
 * wait for a real one.
 */
function hasEmail(student) {
  return !isPlaceholderEmail(student?.email);
}

/** The details Inês can give for a student she sets up; each is optional. */
function studentDetails(body) {
  const nif = normaliseNif(body.nif);
  const problem = nifProblem(nif);
  if (problem) return { problem };
  const mark = typeof body.mark === "string" ? body.mark : "";
  if (!STUDENT_MARKS.has(mark)) return { problem: "Choose one of the splats." };
  return { phone: cleanText(body.phone, 40), nif, mark };
}

const RESIDENCE_PROBLEM = "Choose the country you live in from the list.";

/**
 * Where a student lives, as the columns that record it: the country, when
 * and by whom it was given, and where their connection was then (28 November
 * 2026). Null for a country not on the list. Inês recording what a student
 * told her keeps no connection country, since hers says nothing about theirs.
 */
function residenceFields(request, value, by) {
  const country = normaliseCountry(value);
  if (country === null) return null;
  return {
    fields: ["residence_country = ?", "residence_declared_at = ?", "residence_set_by = ?", "residence_connection_country = ?"],
    values: [country, new Date().toISOString(), by, by === "student" ? connectionCountry(request) : ""]
  };
}

/**
 * Inês's prices for one student, as sent: a length mapped to cents, or to
 * null for the standard price again. Lengths left out are not touched.
 */
function studentPrices(value) {
  if (value === undefined) return { prices: {} };
  if (!value || typeof value !== "object" || Array.isArray(value)) return { problem: "Those prices couldn’t be read." };
  const prices = {};
  for (const minutes of [60, 90]) {
    if (!(String(minutes) in value)) continue;
    const cents = teacherRate(value[minutes]);
    if (cents === undefined) return { problem: `Each price needs to be ${formatEuros(0)} (free) or between ${formatEuros(100)} and ${formatEuros(10000)}.` };
    prices[minutes] = cents;
  }
  return { prices };
}

/**
 * Her price for a student prices every lesson of theirs at that length
 * (13 October 2026, Dan), and their lessons still to come follow it unless
 * something has already been charged, paid or settled by hand. A lesson they
 * agreed to at checkout follows only a lower price: that agreement was to the
 * amount it showed. A card saved from their account agreed to every lesson's
 * price, so those follow either way. A price of €0 makes those lessons free
 * (16 October 2026); a price raised from €0 leaves lessons already free as
 * they are, and applies to lessons booked from then on. Returns how many
 * lessons changed, or null while migration 0031 has yet to allow €0.
 */
async function setStudentPrices(env, studentId, prices, authorization = null) {
  const now = new Date().toISOString();
  const statements = Object.entries(prices).map(([minutes, cents]) => cents === null
    ? env.DB.prepare(`DELETE FROM student_recurring_rates WHERE student_id = ? AND duration_minutes = ? AND (${authorization?.sql ?? "1"})`).bind(studentId, Number(minutes), ...(authorization?.values ?? []))
    : env.DB.prepare(
      `INSERT INTO student_recurring_rates (student_id, duration_minutes, amount_cents, redeemed_at) SELECT ?, ?, ?, ? WHERE (${authorization?.sql ?? "1"})
       ON CONFLICT(student_id, duration_minutes) DO UPDATE SET amount_cents = excluded.amount_cents, redeemed_at = excluded.redeemed_at`
    ).bind(studentId, Number(minutes), cents, now, ...(authorization?.values ?? [])));
  if (!statements.length) return 0;
  let grantWritten = false;
  try {
    const results = await env.DB.batch(statements);
    grantWritten = results.some(result => result?.meta?.changes > 0);
  } catch (error) {
    if (Object.values(prices).includes(0) && /CHECK constraint/i.test(String(error?.message ?? error))) return null;
    throw error;
  }
  // An accepted price must reach its eligible lessons even if the teacher's
  // session ends after the grant committed; the response still rechecks it.
  if (!grantWritten) await authorization?.assert();
  return repriceStudent(env, studentId, now);
}

/** Their lessons still to come that stay free at a length that is no longer free. */
async function lessonsStayingFree(env, studentId) {
  const rates = await studentRates(env, studentId);
  const priced = [60, 90].filter((minutes) => rates[minutes] !== 0);
  if (!priced.length) return 0;
  const row = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM bookings b JOIN lesson_types l ON l.id = b.lesson_type_id
     WHERE b.student_id = ? AND b.status = 'confirmed' AND b.starts_at > ? AND b.payment_status = '${FREE}'
       AND l.duration_minutes IN (SELECT value FROM json_each(?))`
  ).bind(studentId, new Date().toISOString(), JSON.stringify(priced)).first();
  return Number(row?.n ?? 0);
}

/**
 * Their lessons to come at both lengths, moved to their prices now: a
 * 90-minute price follows a new 60-minute one when it is derived from it.
 * Returns how many lessons changed.
 */
async function repriceStudent(env, studentId, now = new Date().toISOString(), sessionIdentity = null) {
  const rates = await studentRates(env, studentId);
  const results = await env.DB.batch([60, 90].map((minutes) => repriceLessons(env, studentId, minutes, rates[minutes] ?? null, now, sessionIdentity)));
  return results.reduce((total, result) => total + (result?.meta?.changes ?? 0), 0);
}

/**
 * Their lessons still to come at one length, moved to a price (null: the
 * standard one). At €0 they become free, and no agreement to pay is left on
 * them. A free lesson is never in this set, so a raised price passes it by.
 */
function repriceLessons(env, studentId, minutes, cents, now, sessionIdentity = null) {
  const standard = "(SELECT price_cents FROM lesson_types WHERE id = bookings.lesson_type_id)";
  // A newer price save may have finished since studentRates was read. Keep
  // its lessons intact, including a derived 90-minute price and €0; NULL
  // means the student still has no personal price and uses the public one.
  const own = `(SELECT amount_cents FROM student_recurring_rates WHERE student_id = bookings.student_id AND duration_minutes = ${minutes})`;
  const personal = minutes === 90
    ? `COALESCE(${own}, (SELECT ROUND(amount_cents * 1.5) FROM student_recurring_rates WHERE student_id = bookings.student_id AND duration_minutes = 60))`
    : own;
  return env.DB.prepare(
    `UPDATE bookings SET amount_cents = COALESCE(?, ${standard}), ${FREE_ON_ZERO("?")}, updated_at = ?
     WHERE student_id = ? AND status = 'confirmed' AND starts_at > ? AND charge_started_at IS NULL
       AND price_override = 0
       AND lesson_type_id IN (SELECT id FROM lesson_types WHERE duration_minutes = ? AND id != 'trial')
       AND payment_status IN ('scheduled', 'not_required')
       AND COALESCE(payment_consent_version, '') != '${PAID_BY_HAND_MARK}'
       AND COALESCE(amount_cents, -1) != COALESCE(?, ${standard})
       AND (payment_consent_version IS NULL OR payment_consent_version = ?
         OR COALESCE(?, ${standard}) < COALESCE(amount_cents, ${standard}))
       AND ${personal} IS ?
       ${sessionIdentity ? `AND ${studentSessionSql()}` : ""}`
  ).bind(cents, cents, cents, cents, now, studentId, now, minutes, cents, STUDENT_CARD_CONSENT_VERSION, cents, cents, ...(sessionIdentity ?? []));
}

async function handleUpdateMe(request, env) {
  const student = await currentStudent(request, env);
  if (!student) return fail("Please sign in.", 401, request, env);

  const body = await readJson(request);
  // Only write submitted fields. Identity was read before this request's body,
  // and another save can finish after that read; copying its full snapshot
  // back would silently undo that independent save.
  const fields = [];
  const values = [];
  const name = cleanText(body.name, 120);
  if ("name" in body && name) { fields.push("name = ?"); values.push(name); }
  if ("phone" in body) { fields.push("phone = ?"); values.push(cleanText(body.phone, 40)); }
  if ("nif" in body) {
    const nif = normaliseNif(body.nif);
    const problem = nifProblem(nif);
    if (problem) return fail(problem, 400, request, env);
    fields.push("nif = ?"); values.push(nif);
  }
  if (isValidTimeZone(body.timezone)) { fields.push("timezone = ?"); values.push(body.timezone); }
  if ("mark" in body) {
    if (!STUDENT_MARKS.has(body.mark)) return fail("Choose one of the splats.", 400, request, env);
    fields.push("mark = ?"); values.push(body.mark);
  }
  if ("residence" in body) {
    const residence = residenceFields(request, body.residence, "student");
    if (!residence) return fail(RESIDENCE_PROBLEM, 400, request, env);
    fields.push(...residence.fields); values.push(...residence.values);
  }

  if (fields.length) {
    const bearer = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const updated = await env.DB.prepare(`UPDATE students SET ${fields.join(", ")} WHERE id = ? AND session_version = ?
      AND NOT EXISTS (SELECT 1 FROM revoked_sessions WHERE token_hash = ?)`)
      .bind(...values, student.id, student.session_version ?? 0, await sessionHash(bearer))
      .run();
    if (!(updated?.meta?.changes > 0)) return fail("Please sign in again.", 401, request, env);
  }

  const updated = await currentStudent(request, env);
  if (!updated || updated.id !== student.id || updated.session_version !== student.session_version) return fail("Please sign in again.", 401, request, env);
  return json({ student: publicStudent(updated) }, 200, request, env);
}

/**
 * Either the shared token, or a signed-in teacher.
 *
 * The token stays as the way back in if she is ever locked out of her own
 * account; day to day she signs in as herself, which also means her actions are
 * attributable rather than anonymous.
 */
async function isAdmin(request, env) {
  const provided = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");

  // A signed-in teacher is authorised outright, and is never spent against the
  // token-guessing budget below — her ordinary work must not throttle itself.
  const student = await currentStudent(request, env);
  if (student?.role === "teacher") return { via: "account", student };

  // Anything else is trying the shared fallback token (or probing). Spend the
  // per-connection budget BEFORE comparing it, so a locked-out connection is
  // refused even when it finally holds the right token — the comparison stays
  // constant-time, and this caps how fast the token can be tried at all.
  const ip = await rateLimitIp(env, request);
  if (!await takeRateLimit(env, `admin-fail:${ip}`, 20)) return "throttled";
  if (env.ADMIN_TOKEN && safeEqual(provided, env.ADMIN_TOKEN)) return { via: "token", student: null };

  return null;
}

/** Best-effort, like every email: a failure is logged and the sweep retries. */
function homeworkNotices(env, bookingId = null) {
  return (async () => {
    const settings = await loadSettings(env);
    if (!teacherNotificationsEnabled(env, settings)) return;
    await notifyHomeworkSubmissions(env, {
      to: env.TEACHER_EMAIL || settings.teacherEmail, bookingId,
      send: message => deliver(env, message),
      link: (lessonId, studentId) => siteUrl(env, `/schedule/?student=${encodeURIComponent(studentId)}&homework=${encodeURIComponent(lessonId)}`),
    });
  })().catch(error => console.error("homework-notice", String(error?.message ?? error)));
}

async function homeworkReply(request, env, operation) {
  try { return json(await operation(), 200, request, env); }
  catch (error) {
    if (error instanceof HomeworkProblem) return fail(error.message, error.status, request, env);
    throw error;
  }
}

class AdminAuthorizationError extends Error {}
class WelcomeChangedError extends Error {}

function welcomeAuthorization(env, student, teacher = null, onlyIfWaiting = false) {
  const sql = `(${teacher?.sql ?? "1"}) AND EXISTS (SELECT 1 FROM students welcome_owner
    WHERE welcome_owner.id = ? AND welcome_owner.email = ? AND welcome_owner.session_version = ? AND welcome_owner.role = 'student'
      ${onlyIfWaiting ? "AND welcome_owner.awaiting_welcome = 1 AND welcome_owner.password_hash = '' AND welcome_owner.google_sub IS NULL AND welcome_owner.last_login_at IS NULL" : ""})`;
  const values = [...(teacher?.values ?? []), student.id, student.email, student.session_version ?? 0];
  return { sql, values, async assert() {
    await teacher?.assert();
    if (!await env.DB.prepare(`SELECT 1 AS allowed WHERE ${sql}`).bind(...values).first()) {
      throw new WelcomeChangedError("Their details or welcome have changed. Please reload before sending again.");
    }
  } };
}

/** A teacher's authority is captured once, and rechecked at the write itself. */
async function adminAuthorization(request, env, admin) {
  const sql = admin.student
    ? `EXISTS (SELECT 1 FROM students WHERE id = ? AND role = 'teacher' AND session_version = ?)
       AND NOT EXISTS (SELECT 1 FROM revoked_sessions WHERE token_hash = ?)`
    : "1";
  const bearer = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const values = admin.student ? [admin.student.id, admin.student.session_version ?? 0, await sessionHash(bearer)] : [];
  const check = async () => !admin.student || (Number(bearer.split(".")[1]) >= Date.now() &&
    Boolean(await env.DB.prepare(`SELECT 1 AS allowed WHERE ${sql}`).bind(...values).first()));
  return { sql, values, check, async assert() {
    if (!await check()) throw new AdminAuthorizationError("Please sign in again.");
  } };
}

function availabilityRevisionBump(env, authorization) {
  return env.DB.prepare(`INSERT INTO settings (key, value) SELECT 'availability_revision', '1' WHERE (${authorization.sql})
    ON CONFLICT(key) DO UPDATE SET value = CAST(settings.value AS INTEGER) + 1`).bind(...authorization.values);
}

/**
 * One lesson cancelled by her. Her cancellation always refunds a paid lesson,
 * inside the 14-hour window included: a student loses the free change window,
 * she never does, and the money follows automatically so there is nothing to
 * remember. It gives the cancelled row, or why the lesson stays and the
 * status to answer with.
 */
async function teacherCancelLesson(env, row, cancellationMessage, authorization) {
  const changed = { problem: "That lesson has just changed. Please reload.", status: 409 };
  if (row.payment_status === "paid" && row.stripe_payment_intent) {
    // A late change fee still owed goes with her cancellation (see the unpaid
    // lesson below), once its page can no longer take a payment.
    if (row.same_day_fee_status === "payment_due" && row.same_day_fee_session_id && !await checkoutSessionExpired(env, row.same_day_fee_session_id)) {
      return { problem: "A payment for this lesson may be going through. Please reload in a few minutes.", status: 409 };
    }
    if (!await claimRefund(env, row, "teacher", cancellationMessage, null, authorization)) return changed;
    await authorization.assert();
    const updated = await completeRefund(env, row.id);
    if (updated?.refused) {
      return { problem: `Stripe wouldn’t refund this lesson’s payment, so it is still booked and paid. Stripe said: “${updated.refused.replace(/\.$/, "")}”. Check the payment in Stripe.`, status: 409 };
    }
    return updated ? { row: updated } : {
      problem: "The cancellation request is recorded. Its refund is awaiting confirmation; the lesson stays reserved and locked. Review the payment in Stripe before any further action.",
      status: 503, pendingRefund: true
    };
  }

  // A card declined after the lesson, or on a late change fee, leaves money
  // owed and a page to pay it on. Her cancellation never costs them
  // anything (22 October 2026, Dan), so it waives both, once that page can
  // no longer take a payment: one landing on a cancelled lesson would have
  // nothing to refund it.
  const owed = [
    row.payment_status === "payment_due" && row.stripe_session_id,
    row.same_day_fee_status === "payment_due" && row.same_day_fee_session_id
  ].filter(Boolean);
  for (const sessionId of owed) {
    if (!await checkoutSessionExpired(env, sessionId)) {
      return { problem: "A payment for this lesson may be going through. Please reload in a few minutes.", status: 409 };
    }
  }

  const now = new Date().toISOString();
  // A charge may finish after our read without changing sequence. Only the
  // payment we inspected may take this path; a newly paid lesson must reload
  // into the refund claim above rather than becoming cancelled without it.
  const cancelled = await env.DB.prepare(
    `UPDATE bookings SET status = 'cancelled', cancelled_at = ?, cancelled_by = 'teacher',
       sequence = sequence + 1, same_day_change = 0, updated_at = ?, cancellation_message = ?,
       payment_status = CASE WHEN payment_status = 'payment_due' THEN 'not_required' ELSE payment_status END,
       same_day_fee_status = CASE WHEN same_day_fee_status IN ('scheduled', 'payment_due') THEN 'not_required' ELSE same_day_fee_status END
     WHERE id = ? AND status = 'confirmed' AND sequence = ? AND payment_status != 'processing'
       AND payment_status = ? AND amount_cents IS ? AND charged_cents IS ?
       AND stripe_payment_intent IS ? AND stripe_session_id IS ? AND charge_started_at IS ? AND charge_request IS ?
       AND payment_consent_at IS ? AND payment_consent_version IS ?
       AND same_day_fee_status != 'processing' AND same_day_fee_status = ? AND same_day_fee_session_id IS ? AND (${authorization.sql})`
  )
    .bind(now, now, cancellationMessage, row.id, row.sequence,
      row.payment_status, row.amount_cents, row.charged_cents, row.stripe_payment_intent, row.stripe_session_id,
      row.charge_started_at, row.charge_request, row.payment_consent_at, row.payment_consent_version,
      row.same_day_fee_status, row.same_day_fee_session_id ?? null, ...authorization.values)
    .run();
  if (!(cancelled?.meta?.changes > 0)) return changed;
  return { row: await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(row.id).first() };
}

/**
 * Her cancellation of a weekly lesson and every later week of its run
 * (9 November 2026, Dan: "she can cancel them all too"). The run stops first,
 * so no week can be added after the set is read; then each lesson is
 * cancelled exactly as she cancels one. A lesson whose payment is part way
 * through stays and is named in the reply. The student gets one email for
 * the rest, as when they stop a run themselves.
 */
async function teacherCancelFollowing(request, env, ctx, row, message, authorization) {
  if (!row.series_id) return fail("This lesson isn’t part of a weekly run.", 400, request, env);
  const now = new Date();
  if (Date.parse(row.starts_at) <= now.getTime()) return fail("Cancel weekly lessons from one still to come.", 409, request, env);

  const endedAt = now.toISOString();
  const ended = await env.DB.prepare(`UPDATE booking_series SET status = 'ended', ended_at = ?, updated_at = ?
    WHERE id = ? AND status = 'active' AND (${authorization.sql})`)
    .bind(endedAt, endedAt, row.series_id, ...authorization.values)
    .run();
  const endedSeries = (ended?.meta?.changes ?? 0) > 0;
  const { results } = await env.DB.prepare(
    "SELECT * FROM bookings WHERE series_id = ? AND status = 'confirmed' AND starts_at >= ? ORDER BY starts_at"
  )
    .bind(row.series_id, row.starts_at)
    .all();

  const cancelled = [];
  const kept = [];
  for (const lesson of results ?? []) {
    const outcome = await teacherCancelLesson(env, lesson, message, authorization);
    if (outcome.row) cancelled.push(outcome.row);
    else kept.push({ startsAt: lesson.starts_at, reason: outcome.pendingRefund ? "its refund is still going through" : "a payment for it may be going through" });
  }
  if (!cancelled.length) {
    if (endedSeries) {
      await env.DB.prepare(
        "UPDATE booking_series SET status = 'active', ended_at = NULL, updated_at = ? WHERE id = ? AND status = 'ended' AND ended_at = ?"
      )
        .bind(new Date().toISOString(), row.series_id, endedAt)
        .run();
    }
    return fail(kept.length ? "A payment for these lessons may be going through. Please reload in a few minutes." : "That lesson has just changed. Please reload.", 409, request, env);
  }

  const lessonType = await env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?").bind(row.lesson_type_id).first();
  const settings = await loadSettings(env);
  ctx.waitUntil(notifySeriesCancelled(env, { rows: cancelled, lessonType, settings, byTeacher: true, message }));
  if (cancelled.length && Date.parse(cancelled[0].starts_at) > Date.now()) {
    ctx.waitUntil(notifyWaitlist(env, { freedSlot: { startAt: cancelled[0].starts_at, endAt: cancelled[0].ends_at, location: cancelled[0].location } }));
  }
  return json({
    cancelled: cancelled.map((lesson) => lesson.starts_at),
    kept,
    emailed: await studentIsEmailed(env, row.student_email)
  }, 200, request, env);
}

/**
 * Putting back a lesson she cancelled (13 November 2026, Dan: "ok yeah do
 * that"). She had cancelled a lesson and added it again within a minute four
 * times, which emailed the student a cancellation and then a new booking and,
 * from a weekly lesson, left a second weekly run behind. This brings back the
 * same lesson as it was: its id, reference, manage link, price and payment
 * terms, and its calendar event, updated by UID at the next SEQUENCE. Only
 * her own cancellation of a lesson still to come, with no money moved by it,
 * and only while nothing else has taken the time. The student gets one email
 * saying it is back on.
 */
const RESTORABLE_PAYMENTS = ["not_required", "scheduled", FREE];

export function restoreProblem(row, now = new Date()) {
  if (row.status !== "cancelled") return "That lesson isn’t cancelled.";
  if (row.cancelled_by !== "teacher") return "Only a lesson you cancelled can be put back. They can book it again from their own link.";
  if (Date.parse(row.starts_at) <= now.getTime()) return "Its time has passed, so it stays cancelled.";
  if (row.payment_status === "refunded") return "Its payment was refunded, so add it as a new lesson instead.";
  if (!RESTORABLE_PAYMENTS.includes(row.payment_status) || row.charge_started_at) return "Its payment has changed since, so add it as a new lesson instead.";
  return "";
}

async function teacherRestoreLesson(request, env, ctx, id, authorization) {
  const row = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(id).first();
  if (!row) return fail("That booking couldn’t be found.", 404, request, env);
  const now = new Date();
  const problem = restoreProblem(row, now) || authorization.hours.problem(row.starts_at, row.ends_at);
  if (problem) return fail(problem, 409, request, env);

  const clash = await env.DB.prepare(
    `SELECT reference FROM bookings
     WHERE id != ? AND (status = 'confirmed' OR (status = 'pending_payment' AND hold_expires_at > ?)) AND ends_at > ? AND starts_at < ?`
  )
    .bind(row.id, now.toISOString(), row.starts_at, row.ends_at)
    .first();
  if (clash) return fail(`Another lesson has that time now (${clash.reference}), so it can’t go back.`, 409, request, env);

  // The decision and the write are one statement (see prepareSlotClaim): the
  // time is still free, it is still her cancellation as read, and a trial is
  // still their first lesson.
  const restored = await env.DB.prepare(
    `UPDATE bookings SET status = 'confirmed', cancelled_at = NULL, cancelled_by = NULL, cancellation_message = NULL,
       sequence = sequence + 1, same_day_change = 0, updated_at = ?
     WHERE id = ? AND status = 'cancelled' AND cancelled_by = 'teacher' AND sequence = ? AND starts_at > ?
       AND payment_status IN (${RESTORABLE_PAYMENTS.map(() => "?").join(", ")}) AND charge_started_at IS NULL
       AND (lesson_type_id != 'trial' OR student_id IS NULL OR NOT EXISTS (
         SELECT 1 FROM bookings prior WHERE prior.student_id = bookings.student_id AND prior.id != bookings.id AND prior.status != 'cancelled'))
       AND NOT EXISTS (SELECT 1 FROM bookings other WHERE other.id != bookings.id
         AND (other.status = 'confirmed' OR (other.status = 'pending_payment' AND other.hold_expires_at > ?))
         AND other.starts_at < bookings.ends_at AND other.ends_at > bookings.starts_at)
       AND (${authorization.sql})`
  )
    .bind(now.toISOString(), row.id, row.sequence, now.toISOString(), ...RESTORABLE_PAYMENTS, now.toISOString(), ...authorization.values)
    .run();
  if (!(restored?.meta?.changes > 0)) return fail("That lesson or its time has just changed. Please reload.", 409, request, env);

  const updated = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(row.id).first();
  const lessonType = await env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?").bind(row.lesson_type_id).first();
  const settings = await loadSettings(env);
  const token = await createManageToken(row.id, env.BOOKING_TOKEN_SECRET);
  ctx.waitUntil(
    notify(env, { event: "booked", row: updated, lessonType, settings, manageUrl: studentManageUrl(env, token), byTeacher: true, restored: true })
  );
  return json({ booking: publicBooking(updated, lessonType, settings), emailed: await studentIsEmailed(env, updated.student_email) }, 200, request, env);
}

/**
 * Paid to her by hand: ticked "Already paid", with nothing on a card. That
 * never holds her own change back (11 November 2026, Dan: "even if it's
 * already marked as paid Ines should be able to change it"): the lesson
 * changes and stays ticked, at the price of what it now is. A student still
 * cannot change the length of one (`lessonTypeChangeProblem`): another
 * length is hers to arrange.
 */
function paidToHerByHand(row) {
  return row.payment_consent_version === PAID_BY_HAND_MARK && (row.payment_status === "not_required" || row.payment_status === RECORDED);
}

/** Why a lesson keeps its length when she changes it, in a few words, or "". */
function lengthKeptReason(row, currentLessonType, lessonType, amountCents) {
  // A record, or a lesson paid to her by hand, changes length as any lesson
  // paid to her directly does.
  const terms = row.payment_status === RECORDED || paidToHerByHand(row) ? { ...row, payment_status: "not_required", payment_consent_version: null } : row;
  if (!lessonTypeChangeProblem(terms, currentLessonType, lessonType) && !freeLengthProblem(terms, amountCents) && !row.charge_started_at) return "";
  if (currentLessonType.id === "trial") return "it’s a trial lesson";
  if (row.payment_status === "paid" || row.payment_consent_version === PAID_BY_HAND_MARK) return "it’s already paid";
  if (row.payment_status === "payment_due") return "it has a payment due";
  if (row.payment_status === FREE) return "it’s free";
  return "its payment is going through";
}

/**
 * Why a lesson already had can't take her correction, in a few words, or ""
 * (11 November 2026, Dan: "Ines should be able to change previous lessons to
 * like from 60 to 90 too"). Only one with nothing on a card can: paid to her
 * directly or a record, no charge started, ticked "Already paid" or not. One
 * on a card and not yet charged keeps what the card is about to be charged
 * for, and one a card has paid keeps what was paid for.
 */
function pastChangeProblem(row) {
  if (row.payment_status === "paid") return "it’s already paid";
  if (row.payment_status === "payment_due") return "it has a payment due";
  if (row.payment_status === "processing" || row.charge_started_at) return "its payment is going through";
  if (row.payment_status === FREE) return "it’s free";
  if (row.payment_status === "scheduled") return "it’s on their card";
  if (row.payment_status === "not_required" || row.payment_status === RECORDED) return "";
  return "its payment is going through";
}

/** A lesson already had is corrected on its own, never with the weeks after it. */
const PAST_FOLLOWING = "A lesson already had changes on its own.";
/** A lesson already had stays in the past. */
const PAST_STAYS = "A lesson already had stays in the past. Add a new lesson instead.";

/**
 * In a correction's guarded write: the lesson as read is still one already
 * had with nothing on a card (`current`, bound to now once).
 */
const PAST_ROW_SQL = `current.starts_at <= ? AND current.payment_status IN ('not_required', '${RECORDED}')`;

/**
 * A corrected lesson already had may still be running; the Meet sweep leaves
 * it alone until its new end, after which it never reads it, so nothing goes
 * to Google for it.
 */
const PAST_MEET_HOLD = `, meeting_retry_at = MAX(COALESCE(meeting_retry_at, ''), (SELECT end_at FROM proposed WHERE id = bookings.id))`;

/**
 * Every lesson and live hold between two instants: read once for a run's
 * overlap checks, which the guarded write then makes again.
 */
async function lessonsBetween(env, from, to) {
  return (await env.DB.prepare(
    `SELECT id, starts_at, ends_at FROM bookings WHERE (status = 'confirmed' OR (status = 'pending_payment' AND hold_expires_at > ?))
       AND starts_at < ? AND ends_at > ?`
  ).bind(new Date().toISOString(), to, from).all()).results ?? [];
}

/**
 * Her change of a lesson's length, or of it and every later week of its run
 * (9 November 2026, Dan: "change recurring ones from 60 to 90 and they all
 * change"). Each changes to the student's own price for the new length, in
 * one guarded write: all of them or none. A lesson paid, being paid or free,
 * or one the longer lesson would run into another, keeps its length and is
 * named in the reply. With `following` the run's recipe takes the new length
 * too, so weeks added to it later are booked at it. A lesson already had
 * changes on its own, only with nothing on a card, and nobody is told.
 */
async function teacherChangeLength(request, env, ctx, bookingId, body, authorization) {
  const row = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(bookingId).first();
  if (!row || row.status !== "confirmed") return fail("That lesson couldn’t be found.", 404, request, env);
  // One already had is corrected quietly: see `pastChangeProblem`.
  const past = Date.parse(row.starts_at) <= Date.now();
  const following = body.following === true;
  if (past && following) return fail(PAST_FOLLOWING, 400, request, env);
  if (following && !row.series_id) return fail("This lesson isn’t part of a weekly run.", 400, request, env);
  const lessonType = await loadLessonType(env, cleanText(body.lessonType, 40));
  if (!lessonType || lessonType.id === "trial") return fail("Choose 60 or 90 minutes.", 400, request, env);
  const amountCents = (await studentLessonType(env, row.student_id, lessonType)).price_cents;
  if (body.expectedPriceCents !== amountCents) {
    return fail("Their price for that length has changed. Please reload and check it.", 409, request, env);
  }

  const lessons = following
    ? (await env.DB.prepare("SELECT * FROM bookings WHERE series_id = ? AND status = 'confirmed' AND starts_at >= ? ORDER BY starts_at")
        .bind(row.series_id, row.starts_at).all()).results ?? []
    : [row];
  const types = new Map();
  const planned = [];
  const kept = [];
  const endOf = (lesson) => new Date(Date.parse(lesson.starts_at) + lessonType.duration_minutes * 60000).toISOString();
  // Ordered by start, and each takes the same length, so the last ends last.
  const others = lessons.length ? await lessonsBetween(env, lessons[0].starts_at, endOf(lessons.at(-1))) : [];
  for (const lesson of lessons) {
    if (lesson.lesson_type_id === lessonType.id) continue;
    if (!types.has(lesson.lesson_type_id)) {
      types.set(lesson.lesson_type_id, await env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?").bind(lesson.lesson_type_id).first());
    }
    const endAt = endOf(lesson);
    // Her own lessons keep no gap, as when she adds one.
    const reason = (past ? pastChangeProblem(lesson) : authorization.hours.problem(lesson.starts_at, endAt)) ||
      lengthKeptReason(lesson, types.get(lesson.lesson_type_id), lessonType, amountCents) ||
      (others.some((other) => other.id !== lesson.id && other.starts_at < endAt && other.ends_at > lesson.starts_at)
        ? "it would run into another lesson" : "");
    if (reason) {
      kept.push({ startsAt: lesson.starts_at, reason });
      continue;
    }
    planned.push({
      id: lesson.id, startAt: lesson.starts_at, endAt, oldSequence: lesson.sequence, oldLessonType: lesson.lesson_type_id,
      oldPaymentStatus: lesson.payment_status, oldAmount: lesson.amount_cents ?? null,
      oldConsentAt: lesson.payment_consent_at ?? null, oldConsentVersion: lesson.payment_consent_version ?? null
    });
  }
  if (!planned.length) {
    return fail(
      kept.length === 1 ? `This lesson keeps its length: ${kept[0].reason.replace(/\.$/, "")}.`
        : kept.length ? "None of these lessons can change length. Open each one to see why."
        : `${following ? "These lessons are" : "This lesson is"} already ${lessonType.duration_minutes} minutes.`,
      409, request, env
    );
  }

  // One write for every lesson, as a student's weekly move is: JSON keeps a
  // long run inside D1's 100-parameter limit, and the counts make it all or
  // none. A run that gained or lost a lesson since the read is refused too.
  const nowIso = new Date().toISOString();
  const proposed = JSON.stringify(planned);
  const statements = [env.DB.prepare(
    `WITH proposed AS MATERIALIZED (
       SELECT json_extract(value, '$.id') AS id, json_extract(value, '$.startAt') AS start_at, json_extract(value, '$.endAt') AS end_at,
         json_extract(value, '$.oldSequence') AS old_sequence, json_extract(value, '$.oldLessonType') AS old_lesson_type,
         json_extract(value, '$.oldPaymentStatus') AS old_payment_status, json_extract(value, '$.oldAmount') AS old_amount,
         json_extract(value, '$.oldConsentAt') AS old_consent_at, json_extract(value, '$.oldConsentVersion') AS old_consent_version
       FROM json_each(?)
     )
     UPDATE bookings
     SET lesson_type_id = ?, ends_at = (SELECT end_at FROM proposed WHERE id = bookings.id),
       price_override = 0, amount_cents = ?, ${FREE_ON_ZERO("?")}, sequence = sequence + 1, same_day_change = 0, updated_at = ?
       ${past ? PAST_MEET_HOLD : ""}
     WHERE id IN (SELECT id FROM proposed)
       AND (SELECT COUNT(*) FROM bookings current JOIN proposed p ON p.id = current.id
              AND p.start_at = current.starts_at AND p.old_sequence = current.sequence
              AND p.old_lesson_type = current.lesson_type_id AND p.old_payment_status = current.payment_status
              AND p.old_amount IS current.amount_cents AND p.old_consent_at IS current.payment_consent_at
              AND p.old_consent_version IS current.payment_consent_version
            WHERE current.status = 'confirmed' AND ${past ? PAST_ROW_SQL : "current.starts_at > ?"} AND current.charge_started_at IS NULL
              AND current.payment_status != 'processing' AND current.same_day_fee_status != 'processing'
              AND NOT EXISTS (SELECT 1 FROM booking_refunds WHERE booking_id = current.id AND status = 'pending')) = ?
       AND (? IS NULL OR (SELECT COUNT(*) FROM bookings current
            WHERE current.series_id = ? AND current.status = 'confirmed' AND current.starts_at >= ?) = ?)
       AND NOT EXISTS (SELECT 1 FROM bookings other JOIN proposed p ON other.starts_at < p.end_at AND other.ends_at > p.start_at
         WHERE (other.status = 'confirmed' OR (other.status = 'pending_payment' AND other.hold_expires_at > ?))
           AND other.id NOT IN (SELECT id FROM proposed))
       AND ${lessonPriceSnapshotSql()} AND (${authorization.sql})`
  ).bind(
    proposed, lessonType.id, amountCents, amountCents, amountCents, amountCents, nowIso,
    nowIso, planned.length,
    following ? row.series_id : null, row.series_id, row.starts_at, lessons.length,
    nowIso,
    ...lessonPriceSnapshot(row.student_id, { ...lessonType, price_cents: amountCents }), ...authorization.values
  )];
  if (following) {
    statements.push(env.DB.prepare(
      `UPDATE booking_series SET lesson_type_id = ?, updated_at = ? WHERE id = ? AND changes() = ? AND (${authorization.sql})`
    ).bind(lessonType.id, nowIso, row.series_id, planned.length, ...authorization.values));
  }
  const [changed] = await env.DB.batch(statements);
  if ((changed?.meta?.changes ?? 0) !== planned.length) {
    return fail("Those lessons have just changed. Please reload and try again.", 409, request, env);
  }

  const { results: updated = [] } = await env.DB.prepare(
    "SELECT * FROM bookings WHERE id IN (SELECT value FROM json_each(?)) ORDER BY starts_at"
  ).bind(JSON.stringify(planned.map((entry) => entry.id))).all();
  // A lesson already had is not news to anyone: no email, invite or Meet.
  if (past) return json({ changed: updated.map((lesson) => lesson.starts_at), kept, emailed: false }, 200, request, env);
  const settings = await loadSettings(env);
  const manageUrls = {};
  for (const lesson of updated) {
    manageUrls[lesson.id] = studentManageUrl(env, await createManageToken(lesson.id, env.BOOKING_TOKEN_SECRET));
  }
  ctx.waitUntil(updated.length === 1
    ? notify(env, {
        event: "rescheduled", row: updated[0], lessonType, settings, manageUrl: manageUrls[updated[0].id],
        previousLessonType: types.get(planned[0].oldLessonType), byTeacher: true
      })
    : notifySeries(env, {
        rows: updated, lessonType, settings, manageUrls, skipped: [], reason: "length", byTeacher: true,
        series: await env.DB.prepare("SELECT * FROM booking_series WHERE id = ?").bind(row.series_id).first()
      }));
  return json({
    changed: updated.map((lesson) => lesson.starts_at),
    kept,
    emailed: await studentIsEmailed(env, row.student_email)
  }, 200, request, env);
}

/** Days from one Porto date key to another. */
function daysBetweenKeys(fromKey, toKey) {
  const from = parseDateKey(fromKey);
  const to = parseDateKey(toKey);
  return Math.round((Date.UTC(to.year, to.month - 1, to.day) - Date.UTC(from.year, from.month - 1, from.day)) / 86400000);
}

/**
 * Her one change to a lesson, or to it and every later week of its run
 * (10 November 2026, Dan: "allow her malleability to change wholesale
 * recurring stuff from 60 to 90, 90 to 60, the dates, the in porto or online
 * etc"): when, how long and where, saved together with one email.
 *
 * Built as `teacherChangeLength` is, and a change of length alone is handed
 * to it, so it is exactly that change. Otherwise each lesson is planned:
 * every later week takes the new day and Porto time in its own week, counted
 * from the lesson she opened and stepped by date keys as a student's weekly
 * move is, so the clock changes never shift it. A week the student had moved
 * on its own comes back to the new day and time with the rest, so what her
 * page says before she saves ("3 lessons move to Thursdays at 16:00") is
 * what happens. A lesson that cannot take all of the change
 * (being paid, the length rules, a clock-change gap, or another lesson in the
 * way) takes none of it and is named in the reply. A place change is the
 * student's own: the new place and a new sequence, after which `notify`
 * reconciles the one Google event and its Meet room. She is held only by
 * overlap and her saved working hours. Her choice of location still overrides online-only periods, and no fee
 * is ever created. A lesson already had, a record included, is corrected the
 * same way within the past, on its own and with nothing sent to anyone.
 */
async function teacherChangeLesson(request, env, ctx, bookingId, body, authorization) {
  const row = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(bookingId).first();
  if (!row || row.status !== "confirmed") return fail("That lesson couldn’t be found.", 404, request, env);
  const nowMs = Date.now();
  // One already had (a record included) is corrected within the past, on
  // its own and quietly: see `pastChangeProblem`.
  const past = Date.parse(row.starts_at) <= nowMs;
  const following = body.following === true;
  if (past && following) return fail(PAST_FOLLOWING, 400, request, env);
  if (following && !row.series_id) return fail("This lesson isn’t part of a weekly run.", 400, request, env);

  let start = null;
  if (body.startAt !== undefined && body.startAt !== null) {
    start = new Date(body.startAt);
    if (typeof body.startAt !== "string" || Number.isNaN(start.getTime())) return fail("That time couldn’t be understood.", 400, request, env);
    if (past && start.getTime() > nowMs) return fail(PAST_STAYS, 409, request, env);
    if (!past && start.getTime() <= nowMs) return fail("Choose a time still to come.", 409, request, env);
  }
  const timeMoves = Boolean(start) && start.toISOString() !== row.starts_at;
  let location = null;
  if (body.location !== undefined && body.location !== null) {
    if (body.location !== "online" && body.location !== tutorOf(env).place.inPersonKey) return fail("Choose online or in person.", 400, request, env);
    location = body.location;
  }
  let lessonType = null;
  let amountCents = null;
  if (body.lessonType !== undefined && body.lessonType !== null) {
    lessonType = await loadLessonType(env, cleanText(body.lessonType, 40));
    if (!lessonType || lessonType.id === "trial") return fail("Choose 60 or 90 minutes.", 400, request, env);
    amountCents = (await studentLessonType(env, row.student_id, lessonType)).price_cents;
    if (body.expectedPriceCents !== amountCents) {
      return fail("Their price for that length has changed. Please reload and check it.", 409, request, env);
    }
  }

  const lessons = following
    ? (await env.DB.prepare("SELECT * FROM bookings WHERE series_id = ? AND status = 'confirmed' AND starts_at >= ? ORDER BY starts_at")
        .bind(row.series_id, row.starts_at).all()).results ?? []
    : [row];
  // Only a length to change: that is her length change, word for word.
  if (!timeMoves && !lessons.some((lesson) => location && lesson.location !== location)) {
    if (lessonType) return await teacherChangeLength(request, env, ctx, bookingId, body, authorization);
    return fail(`Nothing to change: ${following ? "these lessons are" : "this lesson is"} already as you chose.`, 409, request, env);
  }

  // Every week: the new day and Porto time in that lesson's own week, by date key.
  const fromSlot = slotOf(row.starts_at);
  const toSlot = timeMoves ? slotOf(start) : null;
  const types = new Map();
  const candidates = [];
  const kept = [];
  const refunding = new Set(((await env.DB.prepare(
    "SELECT booking_id FROM booking_refunds WHERE status = 'pending' AND booking_id IN (SELECT value FROM json_each(?))"
  ).bind(JSON.stringify(lessons.map((lesson) => lesson.id))).all()).results ?? []).map((refund) => refund.booking_id));
  for (const lesson of lessons) {
    if (!types.has(lesson.lesson_type_id)) {
      types.set(lesson.lesson_type_id, await env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?").bind(lesson.lesson_type_id).first());
    }
    const currentType = types.get(lesson.lesson_type_id);
    const nextType = lessonType && lesson.lesson_type_id !== lessonType.id ? lessonType : currentType;
    const lengthChanges = nextType.id !== currentType.id;
    let startAt = lesson.starts_at;
    let reason = "";
    if (timeMoves && lesson.id === row.id) {
      startAt = start.toISOString();
    } else if (timeMoves) {
      // Its week is the one it sits nearest, counted from the lesson she opened.
      const weeks = Math.round(daysBetweenKeys(fromSlot.dateKey, slotOf(lesson.starts_at).dateKey) / 7);
      const key = addDaysToKey(toSlot.dateKey, weeks * 7);
      const parsed = parseDateKey(key);
      const instant = zonedToUtc(parsed.year, parsed.month, parsed.day, toSlot.minuteOfDay, homeZone());
      const actual = slotOf(instant);
      if (actual.dateKey !== key || actual.minuteOfDay !== toSlot.minuteOfDay) reason = "that time doesn’t exist when the clocks change";
      startAt = instant.toISOString();
    }
    const nextLocation = location ?? lesson.location;
    if (startAt === lesson.starts_at && !lengthChanges && nextLocation === lesson.location) continue;
    const endAt = startAt === lesson.starts_at && !lengthChanges ? lesson.ends_at
      : new Date(Date.parse(startAt) + nextType.duration_minutes * 60000).toISOString();
    if (lesson.payment_status === "processing" || lesson.charge_started_at || lesson.same_day_fee_status === "processing" || refunding.has(lesson.id)) {
      reason = "its payment is going through";
    }
    if (past) reason ||= pastChangeProblem(lesson);
    else if (startAt !== lesson.starts_at || lengthChanges) reason ||= authorization.hours.problem(startAt, endAt);
    reason ||= lengthChanges ? lengthKeptReason(lesson, currentType, nextType, amountCents) : "";
    if (reason) {
      kept.push({ lesson, reason });
      continue;
    }
    candidates.push({
      lesson, startAt, endAt, lessonTypeId: nextType.id, lengthChanges, location: nextLocation,
      amountCents: lengthChanges ? amountCents : lesson.amount_cents ?? null
    });
  }

  // Another lesson in the way keeps the week where it is. A week kept stays
  // where it was and may then be in the way of another, so this settles. Of
  // two of these lessons that would meet, the later stays: the lesson she
  // opened comes first, then each week in turn.
  const others = candidates.length ? await lessonsBetween(env,
    candidates.reduce((first, entry) => entry.startAt < first ? entry.startAt : first, candidates[0].startAt),
    candidates.reduce((last, entry) => entry.endAt > last ? entry.endAt : last, candidates[0].endAt)) : [];
  for (let settled = false; !settled;) {
    settled = true;
    const moving = new Set(candidates.map((entry) => entry.lesson.id));
    for (const [index, entry] of candidates.entries()) {
      const clash = candidates.slice(0, index).some((other) => other.startAt < entry.endAt && other.endAt > entry.startAt) ||
        kept.some(({ lesson }) => lesson.starts_at < entry.endAt && lesson.ends_at > entry.startAt) ||
        others.some((other) => !moving.has(other.id) && other.starts_at < entry.endAt && other.ends_at > entry.startAt);
      if (!clash) continue;
      candidates.splice(index, 1);
      kept.push({ lesson: entry.lesson, reason: "it would run into another lesson" });
      settled = false;
      break;
    }
  }
  kept.sort((a, b) => a.lesson.starts_at.localeCompare(b.lesson.starts_at));
  const keptReply = kept.map(({ lesson, reason }) => ({ startsAt: lesson.starts_at, reason }));
  if (!candidates.length) {
    return fail(
      kept.length === 1 ? `This lesson stays as it was: ${kept[0].reason.replace(/\.$/, "")}.` : "None of these lessons can change. Open each one to see why.",
      409, request, env
    );
  }

  const planned = candidates.map(({ lesson, ...entry }) => ({
    id: lesson.id, startAt: entry.startAt, endAt: entry.endAt, lessonType: entry.lessonTypeId, location: entry.location,
    amount: entry.amountCents, lengthChanges: entry.lengthChanges ? 1 : 0,
    oldStart: lesson.starts_at, oldEnd: lesson.ends_at, oldSequence: lesson.sequence, oldLessonType: lesson.lesson_type_id,
    oldLocation: lesson.location, oldPaymentStatus: lesson.payment_status, oldAmount: lesson.amount_cents ?? null,
    oldConsentAt: lesson.payment_consent_at ?? null, oldConsentVersion: lesson.payment_consent_version ?? null
  }));
  const lengthChanges = planned.some((entry) => entry.lengthChanges);
  const nowIso = new Date().toISOString();
  const proposed = JSON.stringify(planned);
  // One write for every lesson, as her length change is: all of them or none,
  // refused if any lesson, or the run, changed since it was read.
  const statements = [env.DB.prepare(
    `WITH proposed AS MATERIALIZED (
       SELECT json_extract(value, '$.id') AS id, json_extract(value, '$.startAt') AS start_at, json_extract(value, '$.endAt') AS end_at,
         json_extract(value, '$.lessonType') AS lesson_type, json_extract(value, '$.location') AS location,
         json_extract(value, '$.amount') AS amount, json_extract(value, '$.lengthChanges') AS length_changes,
         json_extract(value, '$.oldStart') AS old_start, json_extract(value, '$.oldEnd') AS old_end,
         json_extract(value, '$.oldSequence') AS old_sequence, json_extract(value, '$.oldLessonType') AS old_lesson_type,
         json_extract(value, '$.oldLocation') AS old_location, json_extract(value, '$.oldPaymentStatus') AS old_payment_status,
         json_extract(value, '$.oldAmount') AS old_amount, json_extract(value, '$.oldConsentAt') AS old_consent_at,
         json_extract(value, '$.oldConsentVersion') AS old_consent_version
       FROM json_each(?)
     )
     UPDATE bookings
     SET starts_at = (SELECT start_at FROM proposed WHERE id = bookings.id),
       ends_at = (SELECT end_at FROM proposed WHERE id = bookings.id),
       lesson_type_id = (SELECT lesson_type FROM proposed WHERE id = bookings.id),
       price_override = CASE WHEN (SELECT length_changes FROM proposed WHERE id = bookings.id) THEN 0 ELSE price_override END,
       location = (SELECT location FROM proposed WHERE id = bookings.id),
       amount_cents = (SELECT amount FROM proposed WHERE id = bookings.id),
       payment_status = CASE WHEN payment_status != '${RECORDED}' AND (SELECT length_changes = 1 AND amount = 0 FROM proposed WHERE id = bookings.id) THEN '${FREE}' ELSE payment_status END,
       payment_consent_at = CASE WHEN payment_status != '${RECORDED}' AND (SELECT length_changes = 1 AND amount = 0 FROM proposed WHERE id = bookings.id) THEN NULL ELSE payment_consent_at END,
       payment_consent_version = CASE WHEN payment_status != '${RECORDED}' AND (SELECT length_changes = 1 AND amount = 0 FROM proposed WHERE id = bookings.id) THEN NULL ELSE payment_consent_version END,
       previous_starts_at = starts_at, reschedule_count = reschedule_count + 1,
       sequence = sequence + 1, same_day_change = 0, updated_at = ?,
       attendance_status = CASE WHEN payment_status = 'scheduled' AND charge_started_at IS NULL
         AND (SELECT start_at != bookings.starts_at OR end_at != bookings.ends_at FROM proposed WHERE id = bookings.id) THEN 'expected' ELSE attendance_status END,
       no_show_marked_at = CASE WHEN payment_status = 'scheduled' AND charge_started_at IS NULL
         AND (SELECT start_at != bookings.starts_at OR end_at != bookings.ends_at FROM proposed WHERE id = bookings.id) THEN NULL ELSE no_show_marked_at END
       ${past ? PAST_MEET_HOLD : ""}
     WHERE id IN (SELECT id FROM proposed)
       AND (SELECT COUNT(*) FROM bookings current JOIN proposed p ON p.id = current.id
              AND p.old_start = current.starts_at AND p.old_end = current.ends_at AND p.old_sequence = current.sequence
              AND p.old_lesson_type = current.lesson_type_id AND p.old_location = current.location
              AND p.old_payment_status = current.payment_status AND p.old_amount IS current.amount_cents
              AND p.old_consent_at IS current.payment_consent_at AND p.old_consent_version IS current.payment_consent_version
            WHERE current.status = 'confirmed' AND ${past ? PAST_ROW_SQL : "current.starts_at > ?"} AND current.charge_started_at IS NULL
              AND current.payment_status != 'processing' AND current.same_day_fee_status != 'processing'
              AND NOT EXISTS (SELECT 1 FROM booking_refunds WHERE booking_id = current.id AND status = 'pending')) = ?
       AND (? IS NULL OR (SELECT COUNT(*) FROM bookings current
            WHERE current.series_id = ? AND current.status = 'confirmed' AND current.starts_at >= ?) = ?)
       AND NOT EXISTS (SELECT 1 FROM bookings other JOIN proposed p ON other.starts_at < p.end_at AND other.ends_at > p.start_at
         WHERE (other.status = 'confirmed' OR (other.status = 'pending_payment' AND other.hold_expires_at > ?))
           AND other.id NOT IN (SELECT id FROM proposed))
       ${lengthChanges ? `AND ${lessonPriceSnapshotSql()}` : ""} AND (${authorization.sql})`
  ).bind(
    proposed, nowIso,
    nowIso, planned.length,
    following ? row.series_id : null, row.series_id, row.starts_at, lessons.length,
    nowIso,
    ...(lengthChanges ? lessonPriceSnapshot(row.student_id, { ...lessonType, price_cents: amountCents }) : []), ...authorization.values
  )];
  if (following) {
    // Weeks added later follow her: the new weekday and time, length and
    // place. Later weeks are stepped from the bookmark, so it takes the new
    // day in its own week, as each lesson did, worked out in the write itself.
    statements.push(env.DB.prepare(
      `UPDATE booking_series SET
         ${timeMoves ? `weekday = ?, minute_of_day = ?,
         filled_to = CASE WHEN filled_to IS NULL THEN NULL
           ELSE date(?, (CAST(ROUND((julianday(filled_to) - julianday(?)) / 7.0) AS INTEGER) * 7) || ' days') END,` : ""}
         lesson_type_id = COALESCE(?, lesson_type_id), location = COALESCE(?, location), updated_at = ?
       WHERE id = ? AND changes() = ? AND (${authorization.sql})`
    ).bind(
      ...(timeMoves ? [toSlot.weekday, toSlot.minuteOfDay, toSlot.dateKey, fromSlot.dateKey] : []),
      lessonType?.id ?? null, location, nowIso,
      row.series_id, planned.length, ...authorization.values
    ));
    // Where and when it is are now hers, so the weeks added later are planned
    // by her rules (`fillSeries`). Written with the recipe or not at all.
    if (timeMoves || location) {
      statements.push(env.DB.prepare(
        `INSERT INTO settings (key, value)
         SELECT '${TEACHER_PLACED_RUNS}', (SELECT json_group_array(s.id) FROM booking_series s WHERE s.status = 'active'
           AND (s.id = ? OR s.id IN (SELECT value FROM json_each(COALESCE(
             (SELECT CASE WHEN json_valid(value) THEN value END FROM settings WHERE key = '${TEACHER_PLACED_RUNS}'), '[]')))))
         WHERE changes() = 1 AND (${authorization.sql})
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`
      ).bind(row.series_id, ...authorization.values));
    }
  }
  const [changed] = await env.DB.batch(statements);
  if ((changed?.meta?.changes ?? 0) !== planned.length) {
    return fail("Those lessons have just changed. Please reload and try again.", 409, request, env);
  }

  // Her own change is not news to her: it clears the student's change on the
  // versions she wrote, and only those.
  try {
    await env.DB.prepare(
      `UPDATE bookings SET student_changed_at = NULL WHERE EXISTS (SELECT 1 FROM json_each(?) p
         WHERE json_extract(p.value, '$.id') = bookings.id AND json_extract(p.value, '$.oldSequence') + 1 = bookings.sequence)`
    ).bind(proposed).run();
  } catch (error) {
    console.warn("student-changed-at", row.id, String(error));
  }

  const { results: updated = [] } = await env.DB.prepare(
    "SELECT * FROM bookings WHERE id IN (SELECT value FROM json_each(?)) ORDER BY starts_at"
  ).bind(JSON.stringify(planned.map((entry) => entry.id))).all();
  // A lesson already had is not news to anyone: no email, invite or Meet.
  if (past) return json({ changed: updated.map((lesson) => lesson.starts_at), kept: keptReply, emailed: false }, 200, request, env);
  const settings = await loadSettings(env);
  const manageUrls = {};
  for (const lesson of updated) {
    manageUrls[lesson.id] = studentManageUrl(env, await createManageToken(lesson.id, env.BOOKING_TOKEN_SECRET));
  }
  const first = planned.find((entry) => entry.id === updated[0]?.id);
  const change = {
    time: planned.some((entry) => entry.startAt !== entry.oldStart),
    length: lengthChanges,
    place: planned.some((entry) => entry.location !== entry.oldLocation)
  };
  const newType = lessonType ?? types.get(updated[0].lesson_type_id);
  ctx.waitUntil(updated.length === 1
    ? notify(env, {
        event: "rescheduled", row: updated[0], lessonType: types.get(updated[0].lesson_type_id) ?? newType, settings, manageUrl: manageUrls[updated[0].id],
        previousStartsAt: first.startAt !== first.oldStart ? first.oldStart : undefined,
        previousLessonType: types.get(first.oldLessonType), previousLocation: first.oldLocation, teacherChange: change, byTeacher: true
      })
    : notifySeries(env, {
        rows: updated, lessonType: newType, settings, manageUrls, skipped: [], reason: "changed", byTeacher: true,
        kept: kept.map(({ lesson }) => lesson), teacherChange: change,
        series: await env.DB.prepare("SELECT * FROM booking_series WHERE id = ?").bind(row.series_id).first()
      }));
  return json({
    changed: updated.map((lesson) => lesson.starts_at),
    kept: keptReply,
    emailed: await studentIsEmailed(env, row.student_email)
  }, 200, request, env);
}

/**
 * Her dismissed Needs you notices: one settings row holding a JSON object of
 * key to when she dismissed it, so no migration and no row per notice. Only
 * the kinds that merely inform, each key ending in when it happened.
 */
const DISMISSED_SETTING = "needs_you_dismissed";
const DISMISS_KEY = /^(changed|cancelled|first):[A-Za-z0-9_-]{1,64}:\d{1,15}$/;
// Every dismissible notice clears itself within a week, so a month is ample;
// the newest hundred bound the row however busy she is.
const DISMISS_KEEP_MS = 30 * 86400000;
const DISMISS_KEEP_COUNT = 100;

function parseDismissedNotices(rawValue) {
  try {
    const kept = JSON.parse(rawValue ?? "{}");
    return kept && typeof kept === "object" && !Array.isArray(kept) ? Object.keys(kept).filter(key => DISMISS_KEY.test(key)) : [];
  } catch {
    return [];
  }
}

async function dismissedNotices(env) {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = ?").bind(DISMISSED_SETTING).first();
  return parseDismissedNotices(row?.value);
}

/**
 * Adds one key and prunes in a single statement, inside the database, so two
 * quick presses on two devices cannot lose either. Guarded by her authority.
 */
function dismissNotice(env, key, authorization) {
  const now = Date.now();
  const path = `$."${key}"`;
  return env.DB.prepare(`INSERT INTO settings (key, value) SELECT ?, json_object(?, CAST(? AS INTEGER)) WHERE (${authorization.sql})
    ON CONFLICT(key) DO UPDATE SET value = (
      SELECT json_group_object(kept.key, kept.value) FROM (
        SELECT key, value FROM json_each(json_set(CASE WHEN json_valid(settings.value) AND json_type(settings.value) = 'object' THEN settings.value ELSE '{}' END, ?, CAST(? AS INTEGER)))
        WHERE value >= ? ORDER BY value DESC LIMIT ?
      ) AS kept
    )`).bind(DISMISSED_SETTING, key, now, ...authorization.values, path, now, now - DISMISS_KEEP_MS, DISMISS_KEEP_COUNT).run();
}

async function handleAdmin(request, env, ctx, url, path) {
  const admin = await isAdmin(request, env);
  if (admin === "throttled") return fail("Too many attempts. Please wait 15 minutes.", 429, request, env);
  if (!admin) return fail("Not authorised.", 401, request, env);
  // Authenticate before accepting photos, then recheck once the entire bounded
  // body has arrived. A request paused during logout cannot keep its authority.
  const wantsJsonBody = ["POST", "PUT", "PATCH"].includes(request.method) ||
    (request.method === "DELETE" && request.headers.get("Content-Type")?.toLowerCase().startsWith("application/json"));
  const adminBody = wantsJsonBody ? await readJson(request, bodyLimitFor(path)) : {};
  const authorization = await adminAuthorization(request, env, admin);
  try {
    await authorization.assert();
    const reply = await handleAdminAction(request, env, ctx, url, path, admin, adminBody, authorization);
    await authorization.assert();
    return reply;
  } catch (error) {
    if (error instanceof AdminAuthorizationError) return fail(error.message, 401, request, env);
    if (error instanceof WelcomeChangedError) return fail(error.message, 409, request, env);
    throw error;
  }
}

async function handleAdminAction(request, env, ctx, url, path, admin, adminBody, authorization) {

  // Bind the timetable snapshot to these writes, including the weeks in a teacher move.
  if (request.method === "POST" && /^\/admin\/bookings(?:\/[^/]+\/(?:change|reschedule|restore))?$/.test(path)) {
    const settings = await loadSettings(env);
    const hours = await loadTeachingHours(env, dateKey(new Date()), "9999-12-31", settings.slotIntervalMinutes);
    authorization = { ...authorization, hours, sql: `(${authorization.sql}) AND ${availabilityRevisionSql()}`,
      values: [...authorization.values, settings.availabilityRevision] };
  }
  // Her picker must offer same-day and back-to-back lessons, just as her
  // booking writes allow. The admin gate above checks accounts and access keys.
  if (request.method === "GET" && path === "/admin/lesson-availability") {
    return handleAvailability(request, env, url, true);
  }

  const homework = path.match(/^\/admin\/lessons\/([^/]+)\/homework(?:\/(transcribe|generate|publish|return))?$/);
  if (homework) {
    if (!(await loadSettings(env)).homeworkOn) return fail("Not found.", 404, request, env);
    const action = homework[2] ?? "";
    const bookingId = homework[1];
    const reply = await homeworkReply(request, env, async () => teacherHomework(env, request.method, bookingId, action,
      request.method === "POST" ? adminBody : {}, authorization));
    if (reply.ok && request.method === "POST" && (action === "publish" || action === "return")) {
      ctx.waitUntil(notifyStudentHomework(env, {
        bookingId,
        event: action === "return" ? "returned" : "published",
        submissionId: action === "return" ? String(adminBody.submissionId ?? "") : ""
      }));
    }
    return reply;
  }

  const adminHomeworkDelete = path.match(/^\/admin\/homework\/([^/]+)$/);
  if (adminHomeworkDelete && request.method === "DELETE") {
    if (!(await loadSettings(env)).homeworkOn) return fail("Not found.", 404, request, env);
    return homeworkReply(request, env, async () => deleteHomework(env, decodeURIComponent(adminHomeworkDelete[1]), authorization));
  }

  // Monthly statement for any student (JSON or printable HTML) for Inês.
  const adminStudentStatement = path.match(/^\/admin\/students\/([^/]+)\/statement$/);
  if (adminStudentStatement && request.method === "GET") {
    const student = await env.DB.prepare("SELECT * FROM students WHERE id = ?").bind(decodeURIComponent(adminStudentStatement[1])).first();
    if (!student) return fail("That student couldn’t be found.", 404, request, env);
    return await handleStatementResponse(request, env, url, student);
  }

  // Quiet waitlist admin endpoints.
  if (request.method === "GET" && path === "/admin/waitlist") {
    const nowIso = new Date().toISOString();
    const { results } = await env.DB.prepare(
      `SELECT w.*, l.name AS lesson_name, l.duration_minutes
       FROM waitlist_entries w JOIN lesson_types l ON l.id = w.lesson_type_id
       WHERE w.notified_at IS NULL AND w.expires_at > ?
       ORDER BY w.created_at ASC`
    ).bind(nowIso).all();
    return json({
      entries: (results ?? []).map((row) => ({
        id: row.id,
        studentId: row.student_id ?? null,
        email: row.email,
        name: row.name,
        lessonTypeId: row.lesson_type_id,
        lessonName: lessonName({ id: row.lesson_type_id, name: row.lesson_name, duration_minutes: row.duration_minutes }),
        preferredDays: JSON.parse(row.preferred_days || "[]"),
        preferredWindow: row.preferred_window,
        mode: row.mode,
        timezone: row.timezone,
        createdAt: row.created_at,
        expiresAt: row.expires_at
      }))
    }, 200, request, env);
  }

  const adminWaitlistDelete = path.match(/^\/admin\/waitlist\/([^/]+)$/);
  if (adminWaitlistDelete && request.method === "DELETE") {
    const id = decodeURIComponent(adminWaitlistDelete[1]);
    const removed = await env.DB.prepare(
      `DELETE FROM waitlist_entries WHERE id = ? AND (${authorization.sql})`
    ).bind(id, ...authorization.values).run();
    if (!(removed?.meta?.changes > 0)) {
      await authorization.assert();
      return fail("That waitlist entry couldn’t be found.", 404, request, env);
    }
    return json({ ok: true, deleted: true, id }, 200, request, env);
  }

  // Saved reusable feedback/lesson-note snippets for Inês (capped at 30).
  const SNIPPET_LIMIT = 30;
  const formatSnippet = (row) => ({
    id: row.id,
    title: row.title,
    body: row.body,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  });

  if (request.method === "GET" && path === "/admin/snippets") {
    const { results } = await env.DB.prepare(
      "SELECT id, title, body, created_at, updated_at FROM teacher_snippets ORDER BY created_at ASC, id ASC"
    ).all();
    return json({ snippets: (results ?? []).map(formatSnippet), limit: SNIPPET_LIMIT }, 200, request, env);
  }

  if (request.method === "POST" && path === "/admin/snippets") {
    if (typeof adminBody.title !== "string" || typeof adminBody.body !== "string") {
      return fail("Provide both a title and body as text.", 400, request, env);
    }
    const title = cleanText(adminBody.title, 120);
    const snippetBody = adminBody.body.replace(HIDDEN_TEXT, "").replace(/\r\n?/g, "\n").trim();
    if (!title) return fail("Give the snippet a title (1 to 120 characters).", 400, request, env);
    if (!snippetBody || Array.from(snippetBody).length > 2000) {
      return fail("Write the snippet body (1 to 2,000 characters).", 400, request, env);
    }
    const id = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const inserted = await env.DB.prepare(
      `INSERT INTO teacher_snippets (id, title, body, created_at, updated_at)
       SELECT ?, ?, ?, ?, ?
       WHERE (SELECT COUNT(*) FROM teacher_snippets) < ? AND (${authorization.sql})`
    ).bind(id, title, snippetBody, nowIso, nowIso, SNIPPET_LIMIT, ...authorization.values).run();
    if (!(inserted?.meta?.changes > 0)) {
      await authorization.assert();
      return fail(`You can save up to ${SNIPPET_LIMIT} snippets. Delete one before adding another.`, 409, request, env);
    }
    const created = await env.DB.prepare("SELECT * FROM teacher_snippets WHERE id = ?").bind(id).first();
    return json({ ok: true, snippet: formatSnippet(created) }, 201, request, env);
  }

  const adminSnippetById = path.match(/^\/admin\/snippets\/([^/]+)$/);
  if (adminSnippetById && (request.method === "PATCH" || request.method === "PUT" || request.method === "DELETE")) {
    const id = decodeURIComponent(adminSnippetById[1]);
    if (request.method === "DELETE") {
      const removed = await env.DB.prepare(
        `DELETE FROM teacher_snippets WHERE id = ? AND (${authorization.sql})`
      ).bind(id, ...authorization.values).run();
      if (!(removed?.meta?.changes > 0)) {
        await authorization.assert();
        return fail("That snippet couldn’t be found.", 404, request, env);
      }
      return json({ ok: true, deleted: true, id }, 200, request, env);
    }
    const existing = await env.DB.prepare("SELECT * FROM teacher_snippets WHERE id = ?").bind(id).first();
    if (!existing) return fail("That snippet couldn’t be found.", 404, request, env);
    if (adminBody.title === undefined && adminBody.body === undefined) {
      return fail("Provide a title or body to update.", 400, request, env);
    }
    let nextTitle = existing.title;
    if (adminBody.title !== undefined) {
      if (typeof adminBody.title !== "string") return fail("Write the snippet title as text.", 400, request, env);
      nextTitle = cleanText(adminBody.title, 120);
      if (!nextTitle) return fail("Give the snippet a title (1 to 120 characters).", 400, request, env);
    }
    let nextBody = existing.body;
    if (adminBody.body !== undefined) {
      if (typeof adminBody.body !== "string") return fail("Write the snippet body as text.", 400, request, env);
      nextBody = adminBody.body.replace(HIDDEN_TEXT, "").replace(/\r\n?/g, "\n").trim();
      if (!nextBody || Array.from(nextBody).length > 2000) {
        return fail("Write the snippet body (1 to 2,000 characters).", 400, request, env);
      }
    }
    const nowIso = new Date().toISOString();
    const updated = await env.DB.prepare(
      `UPDATE teacher_snippets SET title = ?, body = ?, updated_at = ? WHERE id = ? AND (${authorization.sql})`
    ).bind(nextTitle, nextBody, nowIso, id, ...authorization.values).run();
    if (!(updated?.meta?.changes > 0)) {
      await authorization.assert();
      return fail("That snippet couldn’t be found.", 404, request, env);
    }
    const fresh = await env.DB.prepare("SELECT * FROM teacher_snippets WHERE id = ?").bind(id).first();
    return json({ ok: true, snippet: formatSnippet(fresh) }, 200, request, env);
  }

  if (path === "/admin/expressions" || path.startsWith("/admin/expressions/")) {
    try {
      if (path === "/admin/expressions" && request.method === "GET") {
        // Read expressions, settings, and pending translation count in parallel.
        const [data, settings, pendingTranslations] = await Promise.all([
          expressionsRequest(env.DB, request.method, path, {}, authorization),
          loadSettings(env),
          pendingTranslationCount(env.DB)
        ]);
        data.openToStudents = expressionsOpenToStudents(env, settings);
        data.pendingTranslations = pendingTranslations;
        return json(data, 200, request, env);
      }
      const data = await expressionsRequest(env.DB, request.method, path, request.method === "POST" ? adminBody : {}, authorization);
      return json(data, path === "/admin/expressions" && request.method === "POST" ? 201 : 200, request, env);
    } catch (error) {
      if (error instanceof ExpressionProblem) return fail(error.message, error.status, request, env);
      // An unreleased migration must not make the rest of her portal fail.
      if (String(error).includes("no such table: expressions")) return fail("The expressions collection is not ready yet. Please try again after the website update.", 503, request, env);
      throw error;
    }
  }

  if (path === "/admin/expression-translations" || path.startsWith("/admin/expression-translations/")) {
    try {
      return json(await translationsReview(env.DB, request.method, path, url, authorization), 200, request, env);
    } catch (error) {
      if (error instanceof ExpressionProblem) return fail(error.message, error.status, request, env);
      if (translationsMissing(error)) return fail("Translations are not ready yet. Please try again after the website update.", 503, request, env);
      throw error;
    }
  }

  if (request.method === "GET" && path === "/admin/google-calendar") {
    return json(await calendarConnectionStatus(env), 200, request, env);
  }
  if (request.method === "POST" && path === "/admin/google-calendar/connect") {
    if (!admin.student) return fail("Sign in with your teacher account to connect Google Meet.", 403, request, env);
    if (!await takeRateLimit(env, `google-connect:${admin.student.id}`, 5)) return fail("Please wait before trying again.", 429, request, env);
    const session = request.headers.get("Authorization").replace(/^Bearer\s+/i, "");
    try {
      await authorization.assert();
      const authUrl = await startCalendarConnection(env, admin.student, await sessionHash(session), authorization);
      return json({ url: authUrl }, 200, request, env);
    } catch {
      return fail("Google Meet setup is not ready for this account. Please try again after setup.", 503, request, env);
    }
  }

  if (request.method === "GET" && path === "/admin/bookings") {
    const from = url.searchParams.get("from") ?? new Date(Date.now() - 7 * 86400000).toISOString();
    // One student's lessons, for their card's history: by their account, and
    // an older lesson with no account by their address, as her page matches them.
    const student = url.searchParams.get("student");
    // Each student's chosen splat travels with their lessons, so Inês sees it
    // beside their name. Listing all valid statuses when reading the schedule
    // lets SQLite use idx_bookings_window (status, starts_at) instead of a full
    // table scan.
    const bookingsStmt = env.DB.prepare(
      `SELECT b.*, l.name AS lesson_name, COALESCE(s.nif, '') AS student_nif, COALESCE(s.mark, '') AS student_mark,
         (COALESCE(s.awaiting_welcome, 0) = 1 AND COALESCE(s.password_hash, '') = '' AND s.google_sub IS NULL AND s.last_login_at IS NULL) AS student_awaiting_welcome,
         -- Whether the student has ever come in, so a free lesson she added
         -- reads as booked once it is in their own lessons (13 November 2026).
         (COALESCE(s.password_hash, '') != '' OR s.google_sub IS NOT NULL OR s.last_login_at IS NOT NULL) AS student_signed_in,
         -- A student's first lesson, for Needs you: the page only reads from
         -- yesterday on, so it cannot tell for itself. Cancelled lessons never
         -- count as earlier; rows from before accounts match by email. The
         -- unary plus keeps SQLite on idx_bookings_student for the legacy
         -- check; the window index would scan every earlier booking per row.
         (b.student_id IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM bookings earlier WHERE earlier.student_id = b.student_id AND earlier.status = 'confirmed' AND earlier.starts_at < b.starts_at)
           AND NOT EXISTS (SELECT 1 FROM bookings legacy WHERE legacy.student_id IS NULL AND legacy.student_email = b.student_email AND +legacy.status = 'confirmed' AND legacy.starts_at < b.starts_at)) AS first_lesson
       FROM bookings b
       JOIN lesson_types l ON l.id = b.lesson_type_id LEFT JOIN students s ON s.id = b.student_id
       WHERE b.starts_at > ? ${student
         ? `AND (b.student_id = ? OR (b.student_id IS NULL AND lower(trim(b.student_email)) = (SELECT lower(trim(email)) FROM students WHERE id = ?)))`
         : `AND b.status IN ('confirmed', 'cancelled', 'pending_payment')`}
       ORDER BY b.starts_at`
    ).bind(from, ...(student ? [student, student] : []));
    // Payments to reconcile are her schedule's, not one student's history.
    if (student) {
      const { results } = await bookingsStmt.all();
      return json({ bookings: (results ?? []).map(withRealEmail) }, 200, request, env);
    }
    const cutoff = new Date(Date.now() - 23 * 3600000).toISOString();
    // A refund Stripe failed stays until a new cancellation replaces it: the
    // money is back with her, and only she can settle it with the student.
    // Indexed UNION avoids a full table scan of bookings on every schedule load.
    const reconcileCols = "id, reference, payment_status, same_day_fee_status, student_name, starts_at, stripe_payment_intent, same_day_fee_payment_intent";
    const reconcileStmt = env.DB.prepare(
      `SELECT ${reconcileCols} FROM bookings
       WHERE payment_status IN ('processing', 'disputed')
         AND (payment_status = 'disputed' OR charge_started_at IS NULL OR charge_started_at < ?)
       UNION
       SELECT ${reconcileCols} FROM bookings
       WHERE same_day_fee_status IN ('processing', 'disputed')
         AND (same_day_fee_status = 'disputed' OR same_day_fee_started_at IS NULL OR same_day_fee_started_at < ?)
       UNION
       SELECT b.id, b.reference, b.payment_status, b.same_day_fee_status, b.student_name, b.starts_at, b.stripe_payment_intent, b.same_day_fee_payment_intent
       FROM booking_refunds r CROSS JOIN bookings b ON b.id = r.booking_id
       WHERE r.status IN ('pending', 'failed')`
    ).bind(cutoff, cutoff);
    const [bookingsRes, reconcileRes] = await env.DB.batch([bookingsStmt, reconcileStmt]);
    // A lesson for a student with no email yet reads as having none, never as
    // the key that stands in for it.
    return json({ bookings: (bookingsRes?.results ?? []).map(withRealEmail), manualPaymentReconciliation: reconcileRes?.results ?? [] }, 200, request, env);
  }

  if (request.method === "GET" && path === "/admin/availability") {
    const [settingsRes, rules, exceptions] = await env.DB.batch([
      env.DB.prepare(SETTINGS_SQL),
      env.DB.prepare("SELECT * FROM availability_rules ORDER BY weekday, start_minute"),
      // Weekly blocks (lunch) too: the calendar has to show every time students
      // cannot book, not only the one-off dates.
      env.DB.prepare("SELECT * FROM availability_exceptions WHERE date >= ? OR weekday IS NOT NULL ORDER BY date")
        .bind(dateKey(new Date(), homeZone()))
    ]);
    const settings = parseSettingsRows(env, settingsRes?.results);
    return json({ rules: rules?.results ?? [], exceptions: calendarExceptions(exceptions?.results ?? [], settings.slotIntervalMinutes), settings }, 200, request, env);
  }

  if (request.method === "POST" && path === "/admin/online-only") {
    const periods = normaliseOnlineOnlyPeriods(adminBody.periods);
    const revision = adminBody.expectedRevision;
    if (!periods || typeof revision !== "string" || !/^\d{1,15}$/.test(revision)) {
      return fail("Check the dates and hours for each online-only period. Nothing was changed.", 400, request, env);
    }
    // Keep these bounded rules in settings: existing databases need no migration.
    // Every write checks both the teacher session and the editor's revision.
    const guard = `COALESCE((SELECT value FROM settings WHERE key = 'online_only_revision'), '0') = ? AND (${authorization.sql})`;
    const values = [revision, ...authorization.values];
    const results = await env.DB.batch([
      env.DB.prepare(`INSERT INTO settings (key, value) SELECT 'online_only_periods', ? WHERE ${guard}
        ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(JSON.stringify(periods), ...values),
      env.DB.prepare(`INSERT INTO settings (key, value) SELECT 'availability_revision', '1' WHERE ${guard}
        ON CONFLICT(key) DO UPDATE SET value = CAST(settings.value AS INTEGER) + 1`).bind(...values),
      env.DB.prepare(`INSERT INTO settings (key, value) SELECT 'online_only_revision', '1' WHERE ${guard}
        ON CONFLICT(key) DO UPDATE SET value = CAST(settings.value AS INTEGER) + 1`).bind(...values)
    ]);
    if (!results[0].meta.changes) {
      await authorization.assert();
      return fail("Online-only periods have changed. Reload your schedule before saving again.", 409, request, env);
    }
    return json({ ok: true, periods, revision: String(Number(revision) + 1) }, 200, request, env);
  }

  if (request.method === "POST" && path === "/admin/availability") {
    const body = adminBody;
    if (!Array.isArray(body.rules)) return fail("Expected a rules array.", 400, request, env);
    if (body.rules.length > 100) return fail("Use at most 100 weekly time ranges.", 400, request, env);
    // This replaces the whole week with what one page holds. A page says
    // which hours it last read (`expected`), and is refused if they are no
    // longer the hours: her phone may have closed an afternoon since her
    // laptop read them, and the laptop's next save would open it again. A
    // page from before this sends none and saves as it always did.
    if (body.expected !== undefined) {
      if (!Array.isArray(body.expected)) return fail("Invalid weekly time range. No hours were changed.", 400, request, env);
      const { results: held } = await env.DB.prepare("SELECT weekday, start_minute, last_start_minute FROM availability_rules").all();
      const week = (rules) => rules.map((rule) => rule.join(":")).sort().join("|");
      if (week((held ?? []).map((rule) => [rule.weekday, rule.start_minute, rule.last_start_minute])) !==
          week(body.expected.map((rule) => [rule?.weekday, rule?.startMinute, rule?.lastStartMinute]))) {
        return fail("Your weekly hours have changed since this page read them, on another device. Reload the page to see them before saving again.", 409, request, env);
      }
    }

    const statements = [env.DB.prepare(`DELETE FROM availability_rules WHERE (${authorization.sql})`).bind(...authorization.values)];
    for (const rule of body.rules) {
      const weekday = rule?.weekday;
      const start = rule?.startMinute;
      // The existing wire and column names carry her finish time.
      const lastStart = rule?.lastStartMinute;
      if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6 ||
          !Number.isInteger(start) || !Number.isInteger(lastStart) ||
          lastStart <= start || start < 0 || lastStart > 1440) {
        return fail("Invalid weekly time range. No hours were changed.", 400, request, env);
      }
      statements.push(
        env.DB.prepare(
          `INSERT INTO availability_rules (weekday, start_minute, last_start_minute, active) SELECT ?, ?, ?, 1 WHERE (${authorization.sql})`
        ).bind(weekday, start, lastStart, ...authorization.values)
      );
    }

    await env.DB.batch([...statements, availabilityRevisionBump(env, authorization)]);
    return json({ ok: true, count: statements.length - 1 }, 200, request, env);
  }

  // One date's time off and extra hours, from the teacher calendar. `dayOff`,
  // `blocks` and `extra` are independent and each replaces only its own rows,
  // all in one batch, so taking the whole day off never discards the hours
  // blocked within it and time off and extra hours change together. Weekly
  // blocks and weekly extra hours are never touched here.
  if (request.method === "POST" && path === "/admin/exceptions/day") {
    const body = adminBody;
    if (!parseDateKey(body.date)) return fail("Invalid date.", 400, request, env);
    if (body.date < dateKey(new Date(), homeZone())) return fail("That date has already passed.", 400, request, env);
    const dayOff = typeof body.dayOff === "boolean" ? body.dayOff : undefined;
    const blocks = "blocks" in body ? normaliseBlockedSpans(body.blocks) : undefined;
    // Sent as the times she chose; kept as the starts they give at her interval.
    const extra = "extra" in body ? normaliseBlockedSpans(body.extra) : undefined;
    if (blocks === null || extra === null) return fail("Those times couldn’t be saved. Please reload and try again.", 400, request, env);
    if (dayOff === undefined && blocks === undefined && extra === undefined) return fail("Nothing to change.", 400, request, env);
    // As with her weekly hours: the date's whole set is replaced by what one
    // page holds, so the page names the rows it last read for this date
    // (`expectedIds`) and is refused once another device has changed them.
    if (body.expectedIds !== undefined) {
      if (!Array.isArray(body.expectedIds) || !body.expectedIds.every(Number.isInteger)) {
        return fail("Those times couldn’t be saved. Please reload and try again.", 400, request, env);
      }
      const { results: held } = await env.DB.prepare("SELECT id FROM availability_exceptions WHERE date = ? AND weekday IS NULL").bind(body.date).all();
      const rows = (ids) => [...ids].sort((a, b) => a - b).join(",");
      if (rows((held ?? []).map((row) => row.id)) !== rows(body.expectedIds)) {
        return fail("It has changed on another device since this page read it, and is shown as it is now.", 409, request, env);
      }
    }

    const oneOff = "date = ? AND weekday IS NULL AND kind = 'blocked'";
    const wholeDay = "(start_minute IS NULL OR start_minute <= 0) AND (end_minute IS NULL OR end_minute >= 1440)";
    const created = new Date().toISOString();
    const statements = [];
    if (dayOff === false) {
      statements.push(env.DB.prepare(`DELETE FROM availability_exceptions WHERE ${oneOff} AND ${wholeDay} AND (${authorization.sql})`).bind(body.date, ...authorization.values));
    } else if (dayOff) {
      // Idempotent, and an existing day off keeps its note ("Holiday").
      statements.push(
        env.DB.prepare(
          `INSERT INTO availability_exceptions (date, kind, start_minute, end_minute, note, created_at)
           SELECT ?, 'blocked', NULL, NULL, '', ?
           WHERE NOT EXISTS (SELECT 1 FROM availability_exceptions WHERE ${oneOff} AND ${wholeDay}) AND (${authorization.sql})`
        ).bind(body.date, created, body.date, ...authorization.values)
      );
    }
    if (blocks) {
      statements.push(env.DB.prepare(`DELETE FROM availability_exceptions WHERE ${oneOff} AND NOT (${wholeDay}) AND (${authorization.sql})`).bind(body.date, ...authorization.values));
      for (const block of blocks) {
        statements.push(
          env.DB.prepare(
            `INSERT INTO availability_exceptions (date, kind, start_minute, end_minute, note, created_at) SELECT ?, 'blocked', ?, ?, '', ? WHERE (${authorization.sql})`
          ).bind(body.date, block.start, block.end, created, ...authorization.values)
        );
      }
    }
    if (extra) {
      // Save the actual finish, including off-grid minutes.
      statements.push(env.DB.prepare(`DELETE FROM availability_exceptions WHERE date = ? AND weekday IS NULL AND kind = 'extra' AND (${authorization.sql})`).bind(body.date, ...authorization.values));
      for (const range of extra) {
        statements.push(
          env.DB.prepare(
            `INSERT INTO availability_exceptions (date, kind, start_minute, end_minute, note, created_at) SELECT ?, 'extra', ?, ?, ?, ? WHERE (${authorization.sql})`
          ).bind(body.date, range.start, range.end, EXTRA_HOURS_NOTE, created, ...authorization.values)
        );
      }
    }
    await env.DB.batch([...statements, availabilityRevisionBump(env, authorization)]);

    const { results } = await env.DB.prepare(
      "SELECT * FROM availability_exceptions WHERE date = ? AND weekday IS NULL ORDER BY start_minute"
    )
      .bind(body.date)
      .all();
    const { slotIntervalMinutes } = await loadSettings(env);
    return json({ ok: true, exceptions: calendarExceptions(results ?? [], slotIntervalMinutes) }, 200, request, env);
  }

  // --- Bookings on a student's behalf --------------------------------------

  // Her receipts for a month: every amount paid or to be paid for lessons
  // starting in it, with the NIF to issue to (13 October 2026, Dan: "make her
  // automation as easy as possible"). The tab and her automation both read it.
  if (request.method === "GET" && path === "/admin/receipts") {
    const month = receiptMonth(url.searchParams.get("month") ?? dateKey(new Date()).slice(0, 7));
    if (!month) return fail("Choose a month as YYYY-MM.", 400, request, env);
    const from = zonedToUtc(month.year, month.month, 1, 0).toISOString();
    const to = (month.month === 12 ? zonedToUtc(month.year + 1, 1, 1, 0) : zonedToUtc(month.year, month.month + 1, 1, 0)).toISOString();
    // Read each charge once so this month's lines and the year's exemption
    // total reflect the same payments, even if a refund lands during the read.
    const [bookingsRes, settingsRes] = await env.DB.batch([
      env.DB.prepare(
        `SELECT b.*, l.duration_minutes, l.price_cents, COALESCE(s.nif, '') AS student_nif, COALESCE(s.residence_country, '') AS student_residence
         FROM bookings b JOIN lesson_types l ON l.id = b.lesson_type_id LEFT JOIN students s ON s.id = b.student_id
         WHERE b.starts_at >= ? AND b.starts_at < ? AND b.status IN ('confirmed', 'cancelled')
         ORDER BY b.starts_at`
      ).bind(zonedToUtc(month.year, 1, 1, 0).toISOString(), zonedToUtc(month.year + 1, 1, 1, 0).toISOString()),
      env.DB.prepare(SETTINGS_SQL)
    ]);
    const results = bookingsRes?.results;
    const settings = parseSettingsRows(env, settingsRes?.results);
    const yearLines = receiptLines(results ?? [], new Date(), settings.noShowFeeCents);
    const receipts = yearLines.filter(line => line.lessonStartsAt >= from && line.lessonStartsAt < to);
    return json({
      month: `${month.year}-${String(month.month).padStart(2, "0")}`,
      receipts,
      totals: {
        readyCents: receipts.filter((line) => line.ready).reduce((sum, line) => sum + (line.amountCents ?? 0), 0),
        ready: receipts.filter((line) => line.ready).length
      },
      year: {
        year: month.year,
        ...yearTotals(yearLines),
        limitCents: DOMESTIC_VAT.limitCents
      }
    }, 200, request, env);
  }

  if (request.method === "GET" && path === "/admin/students") {
    const [{ students, settings, dismissed }, { submissions }] = await Promise.all([
      teacherStudentList(env, null, { includeMeta: true }),
      homeworkReturns(env)
    ]);
    // Homework waiting for her shows only while homework is on.
    return json({ students: students.map(student => ({ ...student, homeworkToReview: settings.homeworkOn ? submissions.filter(item => item.studentId === student.id) : [] })), cardsAccepted: cardsTaken(env, settings),
      dismissed }, 200, request, env);
  }

  // A Needs you notice that only tells her something, dismissed on every
  // device she uses (11 November 2026, Dan). The page works out the notices;
  // this keeps only their keys.
  if (request.method === "POST" && path === "/admin/needs-you/dismiss") {
    const key = adminBody.key;
    if (typeof key !== "string" || key.length > 100 || !DISMISS_KEY.test(key)) return fail("That notice couldn’t be dismissed.", 400, request, env);
    const result = await dismissNotice(env, key, authorization);
    if (!result.meta.changes) await authorization.assert();
    return json({ ok: true, dismissed: await dismissedNotices(env) }, 200, request, env);
  }

  // Onboarding starts here (13 October 2026, Dan): she sets a student up with
  // their details, adds their lessons, and only then sends their welcome.
  // Nothing is emailed by this. A name is enough; the rest can follow.
  if (request.method === "POST" && path === "/admin/students") {
    const body = adminBody;
    const email = normaliseEmail(body.email);
    const name = cleanText(body.name, 120);
    if (email && !isEmail(email)) return fail("Please check the student’s email address.", 400, request, env);
    if (!name) return fail("Please give the student’s name.", 400, request, env);
    const details = studentDetails(body);
    if (details.problem) return fail(details.problem, 400, request, env);
    const priced = studentPrices(body.prices);
    if (priced.problem) return fail(priced.problem, 400, request, env);
    const id = crypto.randomUUID();
    const added = await env.DB.prepare(
      `INSERT INTO students (id, email, name, phone, nif, mark, timezone, password_hash, created_at, awaiting_welcome)
       SELECT ?, ?, ?, ?, ?, ?, ?, '', ?, 1 WHERE (${authorization.sql}) ON CONFLICT(email) DO NOTHING`
    )
      .bind(id, email || `${NO_EMAIL_YET}${id}`, name, details.phone, details.nif, details.mark, homeZone(), new Date().toISOString(), ...authorization.values)
      .run();
    let studentId = id;
    if (!(added?.meta?.changes > 0)) {
      /*
       * A teacher's email makes their account a student's too (17 October
       * 2026, Dan): they stay a teacher, keep their name and their way in,
       * and are sent nothing, for they already sign in as themselves. Once
       * they are, adding them again is a duplicate like any other.
       */
      const teacher = email
        ? await env.DB.prepare(`UPDATE students SET also_student = 1 WHERE email = ? AND role = 'teacher' AND also_student = 0 AND (${authorization.sql}) RETURNING id`)
          .bind(email, ...authorization.values).first()
        : null;
      if (!teacher) return fail("Someone with that email is already on the site.", 409, request, env);
      studentId = teacher.id;
    }
    if (await setStudentPrices(env, studentId, priced.prices, authorization) === null) {
      // The student stays; only the free price waits for the update.
      return fail("Free lessons need a database update first. The student was added on the standard price.", 503, request, env);
    }
    const [listed] = await teacherStudentList(env, studentId);
    return json({ student: listed }, 201, request, env);
  }

  // Their details, filled in or corrected later. Their email is how they sign
  // in, so she can give or correct it only until they first do; after that
  // they change it from their account, where the new address proves itself.
  const detailedStudent = path.match(/^\/admin\/students\/([^/]+)\/details$/);
  if (detailedStudent && request.method === "POST") {
    const student = await env.DB.prepare(`SELECT * FROM students WHERE id = ? AND ${studentLikeSql()}`).bind(detailedStudent[1]).first();
    if (!student) return fail("That student couldn’t be found.", 404, request, env);
    const body = adminBody;
    // Only what she sends is written, as a student's own save is: her page
    // holds their details as her list last read them, and sending them all
    // back blanked a NIF or phone the student had added in the meantime.
    const name = "name" in body ? cleanText(body.name, 120) : student.name;
    if (!name) return fail("Please give the student’s name.", 400, request, env);
    const details = studentDetails(body);
    if (details.problem) return fail(details.problem, 400, request, env);
    if (!("phone" in body)) details.phone = student.phone;
    if (!("nif" in body)) details.nif = student.nif;
    // Where they live, when they have told her rather than the site.
    const residence = "residence" in body ? residenceFields(request, body.residence, "teacher") : null;
    if ("residence" in body && !residence) return fail(RESIDENCE_PROBLEM, 400, request, env);
    const current = hasEmail(student) ? student.email : "";
    const email = "email" in body ? normaliseEmail(body.email) : current;
    if (email && !isEmail(email)) return fail("Please check the student’s email address.", 400, request, env);
    const moving = email !== current;
    if (moving && (student.password_hash || student.google_sub || student.last_login_at)) {
      return fail("They sign in with that email, so they can change it from their account.", 409, request, env);
    }
    if (moving && !email) return fail("Please give the student’s email address.", 400, request, env);
    const stored = email || student.email;
    // The address only moves while they have still never signed in, checked
    // in the same write so a sign-in landing meanwhile keeps their address.
    const rewrite = env.DB.prepare(
      `UPDATE students SET name = ?, email = ?, phone = ?, nif = ?, mark = CASE WHEN ? THEN ? ELSE mark END,
         email_verified_at = CASE WHEN email = ? THEN email_verified_at ELSE NULL END,
         session_version = session_version + CASE WHEN email = ? THEN 0 ELSE 1 END
       WHERE id = ? AND email = ? AND session_version = ?
         AND NOT EXISTS (SELECT 1 FROM students other WHERE other.email = ? AND other.id != ?)
         AND (? = 0 OR (password_hash = '' AND google_sub IS NULL AND last_login_at IS NULL)) AND (${authorization.sql})`
    ).bind(name, stored, details.phone, details.nif, body.mark === undefined ? 0 : 1, details.mark, stored, stored,
      student.id, student.email, student.session_version ?? 0, stored, student.id, moving ? 1 : 0, ...authorization.values);
    // Every lesson of theirs, past ones too so a receipt reads right, takes
    // their name, phone and any new address in the same write as the account
    // does (14 October 2026, Dan): never one without the other, for she adds
    // "Adam" first and completes him later. Nothing is sent by this; they
    // stay awaiting their welcome until she sends it.
    const [updated] = await env.DB.batch([
      rewrite,
      // Only once the rewrite above has landed, as their lessons' names are.
      ...(residence ? [env.DB.prepare(
        `UPDATE students SET ${residence.fields.join(", ")} WHERE id = ? AND name = ? AND phone = ? AND email = ? AND session_version = ? AND (${authorization.sql})`
      ).bind(...residence.values, student.id, name, details.phone, stored, (student.session_version ?? 0) + (moving ? 1 : 0), ...authorization.values)] : []),
      ...(moving ? forgetPendingAccess(env, student.id, { email: stored, sessionVersion: (student.session_version ?? 0) + 1 }) : []),
      env.DB.prepare(
        `UPDATE bookings SET student_name = ?, student_phone = ?${moving ? ", student_email = ?" : ""} WHERE student_id = ?
           AND EXISTS (SELECT 1 FROM students WHERE id = ? AND name = ? AND phone = ? AND session_version = ?${moving ? " AND email = ?" : ""}) AND (${authorization.sql})`
      ).bind(
        name, details.phone, ...(moving ? [email] : []), student.id,
        student.id, name, details.phone, (student.session_version ?? 0) + (moving ? 1 : 0), ...(moving ? [email] : []), ...authorization.values
      )
    ]);
    if (!(updated?.meta?.changes > 0)) {
      const now = await env.DB.prepare("SELECT password_hash, google_sub, last_login_at, email, session_version FROM students WHERE id = ?").bind(student.id).first();
      if (now && (now.email !== student.email || now.session_version !== student.session_version)) {
        return fail("Their details have changed. Please reload before saving.", 409, request, env);
      }
      return now && (now.password_hash || now.google_sub || now.last_login_at)
        ? fail("They sign in with that email, so they can change it from their account.", 409, request, env)
        : fail("Someone with that email is already on the site.", 409, request, env);
    }
    // A welcome or sign-in link sent to the old address, a mistyped one
    // perhaps, must not open their account now.
    const [listed] = await teacherStudentList(env, student.id);
    return json({ student: listed }, 200, request, env);
  }

  // Her price for a student, per length; null is the standard price again.
  const pricedStudent = path.match(/^\/admin\/students\/([^/]+)\/prices$/);
  if (pricedStudent && request.method === "POST") {
    const student = await env.DB.prepare(`SELECT id FROM students WHERE id = ? AND ${studentLikeSql()}`).bind(pricedStudent[1]).first();
    if (!student) return fail("That student couldn’t be found.", 404, request, env);
    const priced = studentPrices((adminBody).prices);
    if (priced.problem) return fail(priced.problem, 400, request, env);
    const updated = await setStudentPrices(env, student.id, priced.prices, authorization);
    if (updated === null) return fail("Free lessons need a database update first. Nothing was changed.", 503, request, env);
    const [listed] = await teacherStudentList(env, student.id);
    return json({ student: listed, updated, stayFree: await lessonsStayingFree(env, student.id) }, 200, request, env);
  }

  // Prepare a personal approval link without emailing, changing consent or
  // touching Stripe. The student reviews the named lessons after signing in.
  // GET lists what she can tick into it: their unpaid lessons already had
  // (2 November 2026, Dan), with the lesson she opened from her timetable.
  // By student, for an invite that clears what they owe in one link.
  const cardLink = path.match(/^\/admin\/(bookings|students)\/([^/]+)\/card-link$/);
  if (cardLink && (request.method === "POST" || request.method === "GET")) {
    const byStudent = cardLink[1] === "students";
    const studentId = byStudent ? cardLink[2]
      : (await env.DB.prepare("SELECT student_id FROM bookings WHERE id = ?").bind(cardLink[2]).first())?.student_id;
    const student = studentId ? await env.DB.prepare("SELECT * FROM students WHERE id = ? AND role = 'student'").bind(studentId).first() : null;
    const opened = student && !byStudent ? await cardBooking(env, student.id, cardLink[2]) : null;
    // No email needed (2 November 2026): she sends it on WhatsApp, and the
    // one Sign in it carries is what verifies them before any card is saved.
    if (!student || (!byStudent && !opened)) return fail("This lesson is no longer waiting to be paid.", 409, request, env);
    if (!cardsTaken(env, await loadSettings(env))) return fail("Cards can’t be added just now.", 503, request, env);
    if (request.method === "GET") {
      return json({ lessons: (await cardLessonChoices(env, student.id, opened?.id ?? "")).map(cardBookingSummary) }, 200, request, env);
    }
    // Without a list, the one lesson opened, as before.
    const ids = adminBody.bookingIds === undefined && opened ? [opened.id] : cardBookingIds(adminBody.bookingIds);
    if (!ids) return fail(`Choose between 1 and ${MAX_CARD_LESSONS} lessons.`, 400, request, env);
    const rows = await cardBookings(env, student.id, ids);
    if (rows.length !== ids.length) {
      return fail("One of these lessons is no longer waiting to be paid. Close this and open it again.", 409, request, env);
    }
    if (!await takeRateLimit(env, `card-link:${student.id}`, 10, 3600)) return fail("Please wait before creating another link.", 429, request, env);
    const owner = welcomeAuthorization(env, student, authorization);
    await owner.assert();
    const link = await issueSignInLink(env, student, WELCOME_LINK_MINUTES, owner);
    return json({ url: `${link.url}&cardBooking=${cardBookingParam(rows)}`, booking: cardBookingSummary(rows[0]),
      bookings: rows.map(cardBookingSummary) }, 200, request, env);
  }

  // A way in for her to send herself, on WhatsApp or anywhere (2 November
  // 2026, Dan): nothing is emailed, so it also reaches someone with no email
  // yet, who adds their own once in. The link signs them in once, within two
  // weeks, and only while their account is as it was when she made it.
  const inviteLink = path.match(/^\/admin\/students\/([^/]+)\/invite-link$/);
  if (inviteLink && request.method === "POST") {
    const student = await env.DB.prepare(`SELECT * FROM students WHERE id = ? AND ${studentLikeSql()}`).bind(inviteLink[1]).first();
    if (!student) return fail("That student couldn’t be found.", 404, request, env);
    if (student.role === "teacher") return fail("They already sign in as a teacher, so there is no link to send.", 409, request, env);
    if (!await takeRateLimit(env, `invite-link:${student.id}`, 10, 3600)) return fail("Please wait before creating another link.", 429, request, env);
    const owner = welcomeAuthorization(env, student, authorization);
    await owner.assert();
    const link = await issueSignInLink(env, student, WELCOME_LINK_MINUTES, owner);
    return json({ url: link.url }, 200, request, env);
  }

  // Her welcome for a student: their one-click way in and the lessons she has
  // added, the first email the site sends someone she set up. Also a fresh
  // link for someone who lost theirs (12 October 2026, Dan).
  const welcomeStudent = path.match(/^\/admin\/students\/([^/]+)\/welcome$/);
  if (welcomeStudent && request.method === "POST") {
    const student = await env.DB.prepare(`SELECT * FROM students WHERE id = ? AND ${studentLikeSql()}`)
      .bind(welcomeStudent[1])
      .first();
    if (!student) return fail("That student couldn’t be found.", 404, request, env);
    // A teacher who is also a student already signs in as themselves, and a
    // welcome's link is a student's way in, which they are never sent.
    if (student.role === "teacher") return fail("They already sign in as a teacher, so there is no welcome to send.", 409, request, env);
    if (!hasEmail(student)) return fail("Add their email first, so the welcome has somewhere to go.", 400, request, env);
    // Needs you asks for the welcome only while it is still owed. A second
    // device pressing a moment later would otherwise send a second welcome
    // with a fresh sign-in link, and spend the hourly allowance doing it. The
    // Students card sends no such flag, so it can still send one deliberately.
    const welcomeBody = adminBody;
    if (welcomeBody.onlyIfWaiting === true && !awaitingWelcome(student)) {
      return fail("Their welcome has already been sent.", 409, request, env);
    }
    if (!await takeRateLimit(env, `welcome:${student.id}`, 3, 3600)) {
      return fail("A link was sent to them recently. Please wait an hour before sending another.", 429, request, env);
    }
    const settings = await loadSettings(env);
    const onlyIfWaiting = welcomeBody.onlyIfWaiting === true;
    const owner = welcomeAuthorization(env, student, authorization, onlyIfWaiting);
    await owner.assert();
    // A lesson added from a stale read while their address was saved still
    // holds the stand-in; it takes the real one before anything goes out.
    await env.DB.prepare(`UPDATE bookings SET student_email = ? WHERE student_id = ? AND student_email LIKE ? AND (${owner.sql})`)
      .bind(student.email, student.id, `${NO_EMAIL_YET}%`, ...owner.values).run();
    const welcome = await issueWelcome(env, settings, student, { always: true, authorization: owner });
    // First welcomes share a durable provider request. A racing or interrupted
    // request reuses its original sign-in link and cannot send a second email.
    // By the day, as her come-back email is: an attempt that failed and was
    // never retried in time is closed for good, and under one lasting key
    // every later press met that closed attempt and could never send.
    const dedupeKey = onlyIfWaiting
      ? `welcome-first:${student.id}:${student.session_version ?? 0}:${dateKey(new Date(), homeZone())}:${await sessionHash(student.email)}` : null;
    const sent = await sendWelcome(env, { student, settings, welcome, lessons: await welcomeLessons(env, student.id), dedupeKey, authorization: owner });
    if (!sent.ok) {
      await owner.assert();
      return fail(sent.pending ? "Their welcome is already being sent. Please wait before trying again." : "The email couldn’t be sent just now. Please try again.", sent.pending ? 409 : 502, request, env);
    }
    // Only the address and account version this welcome reached may begin
    // receiving lesson emails. A corrected address still awaits its welcome.
    const updated = await env.DB.prepare(`UPDATE students SET awaiting_welcome = 0 WHERE id = ? AND (${owner.sql})`)
      .bind(student.id, ...owner.values).run();
    if (!(updated?.meta?.changes > 0)) {
      await owner.assert();
      return fail("Their details have changed. Please reload before sending their welcome.", 409, request, env);
    }
    return json({ ok: true, card: welcome.card }, 200, request, env);
  }

  // Dormant (22 October 2026, Dan): a student who hasn't had a lesson in a
  // while, kept apart in her list and offered her come-back email. Marking
  // sends nothing. Someone with a lesson to come isn't dormant, and a lesson
  // of theirs ending after the mark makes them active again by itself.
  // What she keeps on a student: her plan and each lesson's notes and, once
  // homework is on, what she has said, snapped or typed about them. Beside it,
  // what they have painted of the expressions they were given.
  const noted = path.match(/^\/admin\/students\/([^/]+)\/(notes|plan|organise|paintings)(?:\/([^/]+)(\/photo)?)?$/);
  if (noted) {
    const [, studentId, what, noteId, notePhoto] = noted;
    const student = await env.DB.prepare(`SELECT id, name FROM students WHERE id = ? AND ${studentLikeSql()}`).bind(studentId).first();
    if (!student) return fail("That student couldn’t be found.", 404, request, env);
    const { homeworkOn } = await loadSettings(env);
    const doing = {
      "GET notes": () => (homeworkOn ? studentRecord : studentNotes)(env, student.id),
      "GET paintings": () => studentPaintings(env.DB, student.id),
      "POST plan": async () => {
        const saved = await saveStudentPlan(env, student.id, adminBody, authorization);
        return homeworkOn ? studentRecord(env, student.id) : saved;
      },
      ...(homeworkOn ? {
        "POST notes": () => addStudentNote(env, student, adminBody, authorization),
        "POST notes/": () => editStudentNote(env, student, noteId, adminBody, authorization),
        "DELETE notes/": () => deleteStudentNote(env, student, noteId, authorization),
        "GET notes/photo": () => studentNotePhoto(env, student, noteId),
        "POST organise": () => organiseStudent(env, student, adminBody, authorization),
        ...(noteId === "undo" ? { "POST organise/": () => undoOrganise(env, student, adminBody, authorization) } : {})
      } : {})
    }[`${request.method} ${what}${noteId ? "/" : ""}${notePhoto ? "photo" : ""}`];
    if (!doing) return fail("Not found.", 404, request, env);
    const work = homeworkReply(request, env, doing);
    // Speech and organising take a while: these get 30 seconds more if she puts her phone away.
    if (request.method === "POST") ctx.waitUntil(work.catch(() => {}));
    return work;
  }

  const dormantStudent = path.match(/^\/admin\/students\/([^/]+)\/dormant$/);
  if (dormantStudent && request.method === "POST") {
    if (typeof adminBody.dormant !== "boolean") return fail("Say whether they are dormant.", 400, request, env);
    const student = await env.DB.prepare(`SELECT id FROM students WHERE id = ? AND ${studentLikeSql()}`).bind(dormantStudent[1]).first();
    if (!student) return fail("That student couldn’t be found.", 404, request, env);
    const now = new Date().toISOString();
    const changed = adminBody.dormant
      ? await env.DB.prepare(`UPDATE students SET dormant_at = ? WHERE id = ? AND NOT EXISTS (SELECT 1 FROM bookings b
          WHERE b.student_id = students.id AND b.status = 'confirmed' AND b.ends_at > ?) AND (${authorization.sql})`)
        .bind(now, student.id, now, ...authorization.values).run()
      : await env.DB.prepare(`UPDATE students SET dormant_at = NULL WHERE id = ? AND (${authorization.sql})`)
        .bind(student.id, ...authorization.values).run();
    if (!(changed?.meta?.changes > 0)) {
      await authorization.assert();
      return fail("They have a lesson to come, so they aren’t dormant.", 409, request, env);
    }
    const [listed] = await teacherStudentList(env, student.id);
    return json({ student: listed }, 200, request, env);
  }

  // Her come-back email's words, as she last saved them.
  if (path === "/admin/dormant-email" && request.method === "GET") {
    return json({ ...await dormantEmailWords(env), standard: dormantEmail(tutorOf(env)) }, 200, request, env);
  }
  if (path === "/admin/dormant-email" && request.method === "POST") {
    const words = dormantEmailInput(adminBody);
    if (words.problem) return fail(words.problem, 400, request, env);
    await env.DB.batch([["dormant_email_subject", words.subject], ["dormant_email_message", words.message]].map(([key, value]) =>
      env.DB.prepare(`INSERT INTO settings (key, value) SELECT ?, ? WHERE (${authorization.sql})
        ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(key, value, ...authorization.values)));
    return json({ subject: words.subject, message: words.message }, 200, request, env);
  }

  // Her come-back email to one dormant student, in the words she wrote for
  // them (greeting included), sent from their own row.
  const dormantInviteFor = path.match(/^\/admin\/students\/([^/]+)\/dormant-email$/);
  if (dormantInviteFor && request.method === "POST") {
    const words = dormantEmailInput(adminBody);
    if (words.problem) return fail(words.problem, 400, request, env);
    const student = await env.DB.prepare(`SELECT s.*, ${dormantSql("s")} AS dormant FROM students s WHERE s.id = ? AND ${studentLikeSql("s")}`)
      .bind(dormantInviteFor[1]).first();
    if (!student) return fail("That student couldn’t be found.", 404, request, env);
    if (!student.dormant) return fail("They aren’t dormant any more.", 409, request, env);
    if (student.dormant_unsubscribed_at) return fail("They’ve unsubscribed from come-back emails.", 409, request, env);
    if (!hasEmail(student)) return fail("Add their email first, so the email has somewhere to go.", 400, request, env);
    const owner = dormantAuthorization(env, student, authorization);
    // Read before the claim, so nothing between the claim and the send can
    // fail without giving it back.
    const settings = await loadSettings(env);
    const now = new Date().toISOString();
    // Claimed before anything is sent: of two presses, or two devices, one sends.
    const claimed = await env.DB.prepare(`UPDATE students SET dormant_emailed_at = ?
      WHERE id = ? AND (dormant_emailed_at IS NULL OR dormant_emailed_at <= ?) AND (${owner.sql})`)
      .bind(now, student.id, new Date(Date.now() - DORMANT_EMAIL_GAP_MS).toISOString(), ...owner.values).run();
    if (!(claimed?.meta?.changes > 0)) {
      await owner.assert();
      return fail("They were sent it in the last day.", 409, request, env);
    }
    let sent = null;
    try {
      sent = await sendDormantInvite(env, { student, settings, words, owner, apiOrigin: url.origin });
    } finally {
      // Not sent, so not counted: she can try again straight away.
      if (!sent?.ok) {
        await env.DB.prepare("UPDATE students SET dormant_emailed_at = ? WHERE id = ? AND dormant_emailed_at = ?")
          .bind(student.dormant_emailed_at ?? null, student.id, now).run();
      }
    }
    if (!sent.ok) {
      await owner.assert();
      return fail("The email couldn’t be sent just now. Please try again.", 502, request, env);
    }
    // It brought them in, as her welcome would have, so their lesson emails
    // may go from now on.
    await env.DB.prepare(`UPDATE students SET awaiting_welcome = 0 WHERE id = ? AND awaiting_welcome = 1 AND (${owner.sql})`)
      .bind(student.id, ...owner.values).run();
    const [listed] = await teacherStudentList(env, student.id);
    return json({ ok: true, student: listed }, 200, request, env);
  }

  // Hard-delete a mistyped student ONLY when they have zero bookings, zero
  // payments, zero disputes, zero series and are not a teacher (409 otherwise).
  const deleteStudent = path.match(/^\/admin\/students\/([^/]+)$/);
  if (deleteStudent && request.method === "DELETE") {
    const studentId = decodeURIComponent(deleteStudent[1]);
    const student = await env.DB.prepare("SELECT * FROM students WHERE id = ?").bind(studentId).first();
    if (!student) return fail("That student couldn’t be found.", 404, request, env);
    if (student.role === "teacher" || student.also_student) {
      return fail("Teacher accounts cannot be deleted.", 409, request, env);
    }
    const originalEmail = String(student.email ?? "");
    const emailLower = originalEmail.trim().toLowerCase();
    const hasRealAddress = hasEmail(student);
    const hasBooking = await env.DB.prepare(
      `SELECT id FROM bookings
       WHERE student_id = ?
          OR (? = 1 AND student_id IS NULL AND lower(trim(student_email)) = ?)
       LIMIT 1`
    ).bind(student.id, hasRealAddress ? 1 : 0, emailLower).first();
    if (hasBooking) {
      return fail("Students with bookings or payment history cannot be deleted. Use erase instead.", 409, request, env);
    }
    const hasSeries = await env.DB.prepare("SELECT id FROM booking_series WHERE student_id = ? LIMIT 1").bind(student.id).first();
    if (hasSeries) {
      return fail("Students with weekly runs cannot be deleted. Use erase instead.", 409, request, env);
    }
    if (student.stripe_payment_method) {
      return fail("Students with a saved card cannot be deleted. Use erase instead.", 409, request, env);
    }
    const emptyGuard = `EXISTS (SELECT 1 FROM students s WHERE s.id = ? AND s.role = 'student' AND COALESCE(s.also_student, 0) = 0
      AND s.stripe_payment_method IS NULL
      AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.student_id = s.id OR (? = 1 AND b.student_id IS NULL AND lower(trim(b.student_email)) = ?))
      AND NOT EXISTS (SELECT 1 FROM booking_series bs WHERE bs.student_id = s.id)
      AND NOT EXISTS (SELECT 1 FROM booking_disputes bd JOIN bookings b2 ON b2.id = bd.booking_id WHERE b2.student_id = s.id))
      AND (${authorization.sql})`;
    const guardValues = [student.id, hasRealAddress ? 1 : 0, emailLower, ...authorization.values];
    const results = await env.DB.batch([
      env.DB.prepare(`DELETE FROM password_resets WHERE student_id = ? AND ${emptyGuard}`).bind(student.id, ...guardValues),
      env.DB.prepare(`DELETE FROM sign_in_links WHERE student_id = ? AND ${emptyGuard}`).bind(student.id, ...guardValues),
      env.DB.prepare(`DELETE FROM email_changes WHERE student_id = ? AND ${emptyGuard}`).bind(student.id, ...guardValues),
      env.DB.prepare(`DELETE FROM login_attempts WHERE email = ? AND ${emptyGuard}`).bind(originalEmail, ...guardValues),
      env.DB.prepare(`DELETE FROM student_recurring_rates WHERE student_id = ? AND ${emptyGuard}`).bind(student.id, ...guardValues),
      env.DB.prepare(`DELETE FROM expression_picks WHERE student_id = ? AND ${emptyGuard}`).bind(student.id, ...guardValues),
      env.DB.prepare(`DELETE FROM expression_translations WHERE student_id = ? AND ${emptyGuard}`).bind(student.id, ...guardValues),
      env.DB.prepare(`DELETE FROM homework_progress WHERE student_id = ? AND ${emptyGuard}`).bind(student.id, ...guardValues),
      env.DB.prepare(`DELETE FROM lesson_homework WHERE student_id = ? AND ${emptyGuard}`).bind(student.id, ...guardValues),
      env.DB.prepare(`DELETE FROM waitlist_entries WHERE student_id = ? AND ${emptyGuard}`).bind(student.id, ...guardValues),
      env.DB.prepare(`DELETE FROM student_notes WHERE student_id = ? AND ${emptyGuard}`).bind(student.id, ...guardValues),
      env.DB.prepare(`DELETE FROM wraps WHERE student_id = ? AND ${emptyGuard}`).bind(student.id, ...guardValues),
      env.DB.prepare(`DELETE FROM students WHERE id = ? AND ${emptyGuard}`).bind(student.id, ...guardValues)
    ]);
    const deletedStudent = results.at(-1);
    if (!(deletedStudent?.meta?.changes > 0)) {
      await authorization.assert();
      return fail("That student now has bookings or history and cannot be deleted.", 409, request, env);
    }
    return json({ ok: true, deleted: true, id: student.id }, 200, request, env);
  }

  // GDPR student account erasure: scrubs PII, sessions, tokens, homework,
  // expressions and queued email bodies while preserving statutory 10-year
  // Portuguese tax/receipt rows (and blocking while upcoming lessons or open
  // payments/disputes exist, per PolicyInformation.tsx).
  const eraseStudent = path.match(/^\/admin\/students\/([^/]+)\/erase$/);
  if (eraseStudent && request.method === "POST") {
    const student = await env.DB.prepare("SELECT * FROM students WHERE id = ?").bind(eraseStudent[1]).first();
    if (!student) return fail("That student couldn’t be found.", 404, request, env);
    if (student.role === "teacher") return fail("Teacher accounts can’t be erased.", 409, request, env);
    if (student.erased_at) {
      const kept = await env.DB.prepare("SELECT COUNT(*) AS count FROM bookings WHERE student_id = ?").bind(student.id).first();
      return json({ ok: true, erased: true, alreadyErased: true, preservedReceipts: Number(kept?.count ?? 0) }, 200, request, env);
    }
    const now = new Date().toISOString();
    const upcoming = await env.DB.prepare(
      "SELECT id FROM bookings WHERE student_id = ? AND status = 'confirmed' AND ends_at > ? LIMIT 1"
    ).bind(student.id, now).first();
    if (upcoming) return fail("Cancel their upcoming lessons before erasing this account.", 409, request, env);

    const unresolved = await env.DB.prepare(
      `SELECT id FROM bookings WHERE student_id = ? AND (
         status = 'pending_payment'
         OR payment_status IN ('pending', 'processing', 'payment_due', 'disputed')
         OR same_day_fee_status IN ('scheduled', 'processing', 'payment_due', 'disputed')
         OR EXISTS (SELECT 1 FROM booking_refunds br WHERE br.booking_id = bookings.id AND br.status = 'pending')
       ) LIMIT 1`
    ).bind(student.id).first();
    if (unresolved) {
      return fail("This account has an open payment, refund or dispute and can’t be erased until it is resolved.", 409, request, env);
    }

    const financialSql = `(
      payment_status IN ('paid', 'refunded', 'dispute_lost')
      OR same_day_fee_status IN ('paid', 'refunded', 'dispute_lost')
      OR COALESCE(payment_consent_version, '') = '${PAID_BY_HAND_MARK}'
      OR (payment_status = 'not_required' AND status = 'confirmed' AND attendance_status != 'no_show' AND ends_at <= ?)
      OR EXISTS (SELECT 1 FROM booking_refunds br WHERE br.booking_id = bookings.id)
      OR EXISTS (SELECT 1 FROM booking_disputes bd WHERE bd.booking_id = bookings.id)
    )`;
    const financialRow = await env.DB.prepare(
      `SELECT id FROM bookings WHERE student_id = ? AND ${financialSql} LIMIT 1`
    ).bind(student.id, now).first();
    const keepTaxEvidence = financialRow ? 1 : 0;
    const erasedEmail = `${ERASED_EMAIL}${student.id}`;
    const originalEmail = String(student.email ?? "");
    const hadRealEmail = hasEmail(student);
    const erasedNowGuard = "EXISTS (SELECT 1 FROM students WHERE id = ? AND erased_at = ?)";

    const [erased] = await env.DB.batch([
      env.DB.prepare(
        `UPDATE students SET
           email = ?, name = 'Erased student', phone = '', mark = '',
           nif = CASE WHEN ? = 1 THEN nif ELSE '' END,
           residence_country = CASE WHEN ? = 1 THEN residence_country ELSE '' END,
           residence_declared_at = CASE WHEN ? = 1 THEN residence_declared_at ELSE NULL END,
           residence_set_by = CASE WHEN ? = 1 THEN residence_set_by ELSE '' END,
           residence_connection_country = CASE WHEN ? = 1 THEN residence_connection_country ELSE '' END,
           password_hash = '', google_sub = NULL, email_verified_at = NULL,
           stripe_customer_id = NULL, stripe_payment_method = NULL, card_consent_at = NULL,
           card_setup_version = card_setup_version + 1,
           session_version = session_version + 1,
           awaiting_welcome = 0, dormant_at = NULL, dormant_emailed_at = NULL,
           dormant_unsubscribed_at = COALESCE(dormant_unsubscribed_at, ?),
           lesson_plan = '', lesson_plan_updated_at = NULL,
           calendar_feed_token = NULL,
           erased_at = ?
         WHERE id = ? AND role = 'student' AND erased_at IS NULL
           AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.student_id = students.id AND (
             (b.status = 'confirmed' AND b.ends_at > ?)
             OR b.status = 'pending_payment'
             OR b.payment_status IN ('pending', 'processing', 'payment_due', 'disputed')
             OR b.same_day_fee_status IN ('scheduled', 'processing', 'payment_due', 'disputed')
             OR EXISTS (SELECT 1 FROM booking_refunds br WHERE br.booking_id = b.id AND br.status = 'pending')
           ))
           AND (${authorization.sql})`
      ).bind(
        erasedEmail, keepTaxEvidence, keepTaxEvidence, keepTaxEvidence, keepTaxEvidence, keepTaxEvidence,
        now, now, student.id, now, ...authorization.values
      ),
      env.DB.prepare(`DELETE FROM password_resets WHERE student_id = ? AND ${erasedNowGuard}`).bind(student.id, student.id, now),
      env.DB.prepare(`DELETE FROM sign_in_links WHERE student_id = ? AND ${erasedNowGuard}`).bind(student.id, student.id, now),
      env.DB.prepare(`DELETE FROM email_changes WHERE student_id = ? AND ${erasedNowGuard}`).bind(student.id, student.id, now),
      env.DB.prepare(`DELETE FROM login_attempts WHERE email = ? AND ${erasedNowGuard}`).bind(originalEmail, student.id, now),
      env.DB.prepare(`DELETE FROM student_recurring_rates WHERE student_id = ? AND ${erasedNowGuard}`).bind(student.id, student.id, now),
      env.DB.prepare(`DELETE FROM expression_picks WHERE student_id = ? AND ${erasedNowGuard}`).bind(student.id, student.id, now),
      env.DB.prepare(`DELETE FROM expression_translations WHERE student_id = ? AND ${erasedNowGuard}`).bind(student.id, student.id, now),
      env.DB.prepare(`DELETE FROM homework_progress WHERE student_id = ? AND ${erasedNowGuard}`).bind(student.id, student.id, now),
      env.DB.prepare(`DELETE FROM lesson_homework WHERE student_id = ? AND ${erasedNowGuard}`).bind(student.id, student.id, now),
      env.DB.prepare(`DELETE FROM student_notes WHERE student_id = ? AND ${erasedNowGuard}`).bind(student.id, student.id, now),
      env.DB.prepare(`DELETE FROM wraps WHERE student_id = ? AND ${erasedNowGuard}`).bind(student.id, student.id, now),
      env.DB.prepare(`DELETE FROM waitlist_entries WHERE (student_id = ? OR lower(trim(email)) = ?) AND ${erasedNowGuard}`)
        .bind(student.id, originalEmail.trim().toLowerCase(), student.id, now),
      env.DB.prepare(
        `DELETE FROM request_limits WHERE key IN (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) AND ${erasedNowGuard}`
      ).bind(
        `login:${originalEmail}`, `email-change-to:${originalEmail}`, `forgot:${student.id}`, `rate:${student.id}`,
        `email-change:${student.id}`, `welcome:${student.id}`, `card-link:${student.id}`, `invite-link:${student.id}`,
        `rebook:${student.id}`, `lesson-card:${student.id}`, `stripe-contact:${student.id}`,
        `student-voice:${student.id}`, `homework-ai:student:${student.id}`,
        student.id, now
      ),
      env.DB.prepare(
        `UPDATE email_log SET recipient = ?, request_json = NULL, lifecycle_json = NULL,
           send_claim_id = NULL, send_claim_until = NULL, next_retry_at = NULL,
           status = CASE WHEN status IN ('pending', 'failed') THEN 'unconfirmed' ELSE status END
         WHERE (recipient = ? OR booking_id IN (SELECT id FROM bookings WHERE student_id = ?)) AND ${erasedNowGuard}`
      ).bind(erasedEmail, originalEmail, student.id, student.id, now),
      env.DB.prepare(
        `UPDATE booking_series SET status = 'ended', ended_at = COALESCE(ended_at, ?), paused_at = NULL, paused_until = NULL, notes = '', updated_at = ?
         WHERE student_id = ? AND ${erasedNowGuard}`
      ).bind(now, now, student.id, student.id, now),
      env.DB.prepare(
        `DELETE FROM bookings WHERE student_id = ? AND NOT (${financialSql}) AND ${erasedNowGuard}`
      ).bind(student.id, now, student.id, now),
      env.DB.prepare(
        `UPDATE bookings SET student_name = 'Erased student', student_email = ?, student_phone = '',
           notes = '', teacher_note = '', cancellation_message = NULL, updated_at = ?
         WHERE student_id = ? AND ${erasedNowGuard}`
      ).bind(erasedEmail, now, student.id, student.id, now),
      ...(hadRealEmail ? [env.DB.prepare(
        `UPDATE bookings SET student_name = 'Erased student', student_email = ?, student_phone = '',
           notes = '', teacher_note = '', cancellation_message = NULL, updated_at = ?
         WHERE student_id IS NULL AND lower(trim(student_email)) = ? AND ${erasedNowGuard}`
      ).bind(erasedEmail, now, originalEmail.trim().toLowerCase(), student.id, now)] : [])
    ]);
    if (!(erased?.meta?.changes > 0)) {
      await authorization.assert();
      return fail("That student couldn’t be erased just now. Please reload and try again.", 409, request, env);
    }
    const kept = await env.DB.prepare("SELECT COUNT(*) AS count FROM bookings WHERE student_id = ?").bind(student.id).first();
    return json({ ok: true, erased: true, preservedReceipts: Number(kept?.count ?? 0) }, 200, request, env);
  }

  if (request.method === "POST" && path === "/admin/bookings") {
    const body = adminBody;
    // A student is named by their account, so one with no email yet can have
    // lessons too (14 October 2026, Dan).
    const studentId = typeof body.studentId === "string" ? body.studentId.trim() : "";
    if (!studentId) return fail("Please choose the student.", 400, request, env);

    let lessonType = await loadLessonType(env, cleanText(body.lessonType, 40) || "single");
    if (!lessonType) return fail("That lesson type is not available.", 400, request, env);

    // The same weekly choices a student has: 4, 6 or 8 weeks, or every week
    // until stopped. Left out, it is one lesson.
    const wantsRepeat = "repeat" in body && body.repeat !== undefined;
    const repeatWeeks = wantsRepeat ? normaliseWeeks(body.repeat) : undefined;
    if (wantsRepeat && repeatWeeks === undefined) {
      return fail(`Choose ${SERIES_LENGTHS.join(", ")} weeks, or every week.`, 400, request, env);
    }
    if (wantsRepeat && lessonType.id === "trial") return fail("A trial is one first lesson and cannot repeat.", 400, request, env);

    // A time is its text: `new Date(null)` is 1970, which was recorded as an unpaid lesson.
    const start = new Date(body.startAt);
    if (typeof body.startAt !== "string" || Number.isNaN(start.getTime())) return fail("That time couldn’t be understood.", 400, request, env);
    const endsAt = new Date(start.getTime() + lessonType.duration_minutes * 60000);

    /*
     * A lesson that has already started is one she is recording (15 October
     * 2026, Dan): nobody is told and no Meet is made. It carries the student's
     * price, quoted as any lesson she adds is, and is open until it is paid
     * (11 November 2026, Dan).
     */
    const past = start <= new Date();
    if (!past) {
      const problem = authorization.hours.problem(start, endsAt);
      if (problem) return fail(problem, 409, request, env);
    }
    if (past && wantsRepeat) return fail("A weekly run starts today or later.", 400, request, env);
    // "Already paid" is per lesson (16 October 2026): a weekly run's lessons
    // are ticked one at a time, from each lesson.
    const paid = body.paid === true;
    if (paid && wantsRepeat) return fail("Tick weekly lessons as paid one at a time, from each lesson.", 400, request, env);

    /*
     * Her bookings fit the working hours and can be back-to-back or at short notice.
     * Both confirmed lessons and active holds can occupy the time.
     */
    const clash = await env.DB.prepare(
      `SELECT reference, student_id, starts_at FROM bookings
       WHERE (status = 'confirmed' OR (status = 'pending_payment' AND hold_expires_at > ?)) AND ends_at > ? AND starts_at < ?`
    )
      .bind(new Date().toISOString(), start.toISOString(), endsAt.toISOString())
      .first();
    if (clash && clash.student_id === studentId && Date.parse(clash.starts_at) === start.getTime()) {
      return fail("They already have this lesson.", 409, request, env);
    }
    if (clash) return fail(`That overlaps an existing lesson (${clash.reference}).`, 409, request, env);

    let student = await env.DB.prepare(`SELECT * FROM students WHERE id = ? AND ${studentLikeSql()}`).bind(studentId).first();
    const now = new Date().toISOString();

    // Every lesson belongs to a student she has set up (13 October 2026, Dan:
    // no loose lessons). Add a student creates them; this never does.
    if (!student) return fail("Add them as a student first.", 404, request, env);

    lessonType = await studentLessonType(env, student.id, lessonType);
    if (body.expectedPriceCents !== undefined && body.expectedPriceCents !== lessonType.price_cents) {
      return fail("Their lesson price has changed. Please review it before confirming.", 409, request, env);
    }

    /*
     * Registering proves nothing about an address, so whoever registered this
     * one first may not be the student Inês means. An unproven account with a
     * password gets the first Google link's transition — password, sessions and
     * pending reset or address change all go — before the lesson exists, so no
     * earlier session can ever read its manage link. The mailbox's owner gets
     * back in with the link in this lesson's email. Teachers, proven addresses
     * and the password-less accounts created here are never touched.
     */
    let reclaimed = false;
    if (student.role !== "teacher" && !student.email_verified_at && student.password_hash) {
      const [cleared] = await env.DB.batch([
        // A card someone else saved here never pays for the owner's lessons.
        env.DB.prepare(`UPDATE students SET password_hash = '', session_version = session_version + 1, card_consent_at = NULL
          WHERE id = ? AND role != 'teacher' AND email_verified_at IS NULL AND password_hash != '' AND (${authorization.sql})`).bind(student.id, ...authorization.values),
        ...forgetPendingAccess(env, student.id, { email: student.email, sessionVersion: (student.session_version ?? 0) + 1 })
      ]);
      reclaimed = (cleared?.meta?.changes ?? 0) > 0;
      if (reclaimed) student = await env.DB.prepare("SELECT * FROM students WHERE id = ?").bind(student.id).first();
    }

    const priceSnapshot = lessonPriceSnapshot(student.id, lessonType);
    const settings = await loadSettings(env);
    /*
     * Charged to a card only with the student's standing agreement, given when
     * they saved it from their account. A card saved at one booking's checkout
     * agreed to that booking alone. Without it the lesson is paid as it always
     * was, and becomes automatic from the moment they add one.
     */
    const { cardPays, paidByHand, onCard, status: paymentStatus } = teacherLessonPayment(env, settings, student, lessonType.price_cents, { past, paid });
    const location = body.location === "porto" ? "porto" : "online";
    const notes = cleanText(body.notes, 1000);

    const id = crypto.randomUUID();
    const reference = bookingReference(tutorOf(env).bookings.referencePrefix);
    const claimed = await claimSlot(env, {
      columns: ["id", "reference", "lesson_type_id", "student_id", "student_name", "student_email", "student_phone",
        "student_timezone", "location", "notes", "starts_at", "ends_at", "status", "sequence", "created_at", "updated_at",
        "payment_status", "amount_cents", "payment_consent_at", "payment_consent_version", "added_by_teacher",
        "meeting_retry_at", "notice_hours", "agreed_same_day_fee_cents", "agreed_no_show_fee_cents"],
      values: [
        id,
        reference,
        lessonType.id,
        student.id,
        student.name,
        student.email,
        student.phone,
        student.timezone,
        location,
        notes,
        start.toISOString(),
        endsAt.toISOString(),
        "confirmed", 0,
        now,
        now,
        paymentStatus,
        lessonType.price_cents,
        onCard ? student.card_consent_at : null,
        onCard ? STUDENT_CARD_CONSENT_VERSION : paidByHand ? PAID_BY_HAND_MARK : null,
        1,
        // One still running is left out of the Meet sweep until it is over.
        past ? endsAt.toISOString() : null,
        settings.minimumNoticeHours,
        settings.sameDayChangeFeeCents,
        settings.noShowFeeCents
      ], startAt: start.toISOString(), endAt: endsAt.toISOString(),
      standingCardStudent: onCard ? student : null,
      priceSnapshot, authorization
    });
    if (!claimed) return fail("That time or their lesson price has changed. Please review before adding it.", 409, request, env);

    const row = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(id).first();
    // Recorded, not booked: no email either way, no invitation, no sign-in link.
    if (past) return json({ booking: publicBooking(row, lessonType, settings), emailed: false }, 201, request, env);
    // The student is told, and given one link into their account when they
    // have never been in or still have a card to add.
    const held = awaitingWelcome(student);
    // The first lesson is accepted. Its recipient link and notification must
    // finish even if the teacher signs out before a later weekly claim.
    const welcome = held ? null : await issueWelcome(env, settings, student, {
      always: reclaimed, authorization: welcomeAuthorization(env, student)
    });

    if (wantsRepeat) {
      // As a student's own run: the first lesson is real before the series
      // that repeats it exists.
      const slot = slotOf(start);
      const seriesId = crypto.randomUUID();
      const recipe = await env.DB.prepare(
        `WITH card(authorized) AS (SELECT ? AND ${standingCardSnapshotSql()})
         INSERT INTO booking_series (id, student_id, lesson_type_id, location, notes, weekday, minute_of_day,
           occurrences, status, filled_to, automatic_payment, payment_consent_at, payment_consent_version,
           added_by_teacher, created_at, updated_at)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, CASE WHEN authorized THEN 1 ELSE 0 END,
           CASE WHEN authorized THEN ? ELSE NULL END, CASE WHEN authorized THEN ? ELSE NULL END, 1, ?, ? FROM card
         WHERE ${lessonPriceSnapshotSql()} AND (${authorization.sql})`
      )
        .bind(cardPays ? 1 : 0, ...standingCardSnapshotValues(student),
          seriesId, student.id, lessonType.id, location, notes, slot.weekday, slot.minuteOfDay, repeatWeeks,
          slot.dateKey, student.card_consent_at, STUDENT_CARD_CONSENT_VERSION, now, now, ...priceSnapshot, ...authorization.values)
        .run();
      if (!(recipe?.meta?.changes > 0)) {
        const accepted = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(id).first();
        const token = await createManageToken(id, env.BOOKING_TOKEN_SECRET);
        ctx.waitUntil(notify(env, {
          event: "booked", row: accepted, lessonType, settings,
          manageUrl: studentManageUrl(env, token), byTeacher: true, welcome
        }));
        return fail("The first lesson was added, but their price changed before the weekly run was added. Please review their lessons before adding more.", 409, request, env);
      }
      await env.DB.prepare(`UPDATE bookings SET series_id = ? WHERE id = ? AND (${authorization.sql})`).bind(seriesId, id, ...authorization.values).run();
      const series = await env.DB.prepare("SELECT * FROM booking_series WHERE id = ?").bind(seriesId).first();
      const remaining = (repeatWeeks ?? OPEN_ENDED_HORIZON_WEEKS) - 1;
      const filled = remaining > 0
        ? await fillSeries(env, {
            series, student, lessonType,
            fromKey: addDaysToKey(slot.dateKey, 7),
            count: remaining,
            now: new Date(),
            paymentState: series.automatic_payment ? "scheduled" : "none",
            priceSnapshot, authorization
          })
        : { rows: [], skipped: [] };
      const first = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(id).first();
      const rows = [first, ...filled.rows];
      const manageUrls = {};
      for (const occurrence of rows) {
        manageUrls[occurrence.id] = studentManageUrl(env, await createManageToken(occurrence.id, env.BOOKING_TOKEN_SECRET));
      }
      ctx.waitUntil(notifySeries(env, { rows, lessonType, settings, series, manageUrls, skipped: filled.skipped, byTeacher: true, welcome }));
      return json({
        booking: publicBooking(first, lessonType, settings),
        series: { id: seriesId, weeks: repeatWeeks, booked: rows.length, skipped: filled.skipped },
        emailed: !held && Boolean(realEmail(student.email))
      }, 201, request, env);
    }

    const token = await createManageToken(id, env.BOOKING_TOKEN_SECRET);
    ctx.waitUntil(
      notify(env, {
        event: "booked",
        row,
        lessonType,
        settings,
        manageUrl: studentManageUrl(env, token),
        byTeacher: true,
        welcome
      })
    );

    return json({ booking: publicBooking(row, lessonType, settings), emailed: !held && Boolean(realEmail(student.email)) }, 201, request, env);
  }

  const adminReschedule = path.match(/^\/admin\/bookings\/([^/]+)\/reschedule$/);
  if (adminReschedule && request.method === "POST") {
    const row = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(adminReschedule[1]).first();
    if (!row) return fail("That booking couldn’t be found.", 404, request, env);

    const body = adminBody;
    const start = new Date(body.startAt);
    if (typeof body.startAt !== "string" || Number.isNaN(start.getTime())) return fail("That time couldn’t be understood.", 400, request, env);
    // A lesson already had stays in the past, as through her one change: a
    // lesson to come is added, and announced, as one. Moved on, one a card had
    // paid could be cancelled from its link for a refund, and a record would
    // become a lesson nobody was told of. Only one still waiting for its card
    // charge, nothing taken, moves on to a new time (see the no-show policy);
    // the write checks it is still waiting, as a charge leaves `sequence` alone.
    const nowMs = Date.now();
    const past = Date.parse(row.starts_at) <= nowMs;
    const intoFuture = past && start.getTime() > nowMs;
    if (intoFuture && !(row.payment_status === "scheduled" && !row.charge_started_at)) return fail(PAST_STAYS, 409, request, env);
    if (!past && start.getTime() <= nowMs) return fail("Choose a time still to come.", 409, request, env);

    const lessonType = await env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?")
      .bind(row.lesson_type_id)
      .first();
    const endsAt = new Date(start.getTime() + lessonType.duration_minutes * 60000);
    if (start.getTime() > Date.now() && (start.getTime() !== Date.parse(row.starts_at) || endsAt.getTime() !== Date.parse(row.ends_at))) {
      const problem = authorization.hours.problem(start, endsAt);
      if (problem) return fail(problem, 409, request, env);
    }

    const clash = await env.DB.prepare(
      `SELECT reference FROM bookings
       WHERE id != ? AND (status = 'confirmed' OR (status = 'pending_payment' AND hold_expires_at > ?)) AND ends_at > ? AND starts_at < ?`
    )
      .bind(row.id, new Date().toISOString(), start.toISOString(), endsAt.toISOString())
      .first();
    if (clash) return fail(`That overlaps an existing lesson (${clash.reference}).`, 409, request, env);

    const now = new Date();
    // Attendance belongs to the old time until payment commits it. Moving an
    // uncharged lesson starts a new attendance window; a same-time save does not.
    const moved = await env.DB.prepare(
      `UPDATE bookings SET starts_at = ?, ends_at = ?, previous_starts_at = ?, sequence = sequence + 1,
         reschedule_count = reschedule_count + 1, same_day_change = 0, updated_at = ?,
         attendance_status = CASE WHEN payment_status = 'scheduled' AND charge_started_at IS NULL
           AND (starts_at != ? OR ends_at != ?) THEN 'expected' ELSE attendance_status END,
         no_show_marked_at = CASE WHEN payment_status = 'scheduled' AND charge_started_at IS NULL
           AND (starts_at != ? OR ends_at != ?) THEN NULL ELSE no_show_marked_at END
       WHERE id = ? AND status = 'confirmed' AND sequence = ? AND payment_status != 'processing'
         AND (? = 0 OR (payment_status = 'scheduled' AND charge_started_at IS NULL))
         AND NOT EXISTS (SELECT 1 FROM bookings other WHERE other.id != bookings.id
           AND (other.status = 'confirmed' OR (other.status = 'pending_payment' AND other.hold_expires_at > ?)) AND other.starts_at < ? AND other.ends_at > ?) AND (${authorization.sql})`
    )
      .bind(start.toISOString(), endsAt.toISOString(), row.starts_at, now.toISOString(),
        start.toISOString(), endsAt.toISOString(), start.toISOString(), endsAt.toISOString(),
        row.id, row.sequence, intoFuture ? 1 : 0, now.toISOString(), endsAt.toISOString(), start.toISOString(), ...authorization.values)
      .run();

    if (!(moved?.meta?.changes > 0)) return fail("That lesson or time has just changed. Please reload.", 409, request, env);

    // Her own move is not news to her: it clears the student's change on the
    // version she wrote, and only that one.
    try {
      await env.DB.prepare("UPDATE bookings SET student_changed_at = NULL WHERE id = ? AND sequence = ?")
        .bind(row.id, row.sequence + 1).run();
    } catch (error) {
      console.warn("student-changed-at", row.id, String(error));
    }

    const updated = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(row.id).first();
    const settings = await loadSettings(env);
    const token = await createManageToken(row.id, env.BOOKING_TOKEN_SECRET);
    // Correcting a lesson she recorded: nobody was told of it.
    if (row.payment_status === RECORDED) {
      return json({ booking: publicBooking(updated, lessonType, settings), emailed: false }, 200, request, env);
    }

    ctx.waitUntil(
      notify(env, {
        event: "rescheduled",
        row: updated,
        lessonType,
        settings,
        manageUrl: studentManageUrl(env, token),
        previousStartsAt: row.starts_at,
        // She moved it, not them. Without this the student is thanked for a
        // change they did not make, and she is told they made it.
        byTeacher: true
      })
    );

    return json({ booking: publicBooking(updated, lessonType, settings), emailed: await studentIsEmailed(env, updated.student_email) }, 200, request, env);
  }

  const adminCancel = path.match(/^\/admin\/bookings\/([^/]+)\/cancel$/);
  if (adminCancel && request.method === "POST") {
    const row = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(adminCancel[1]).first();
    if (!row) return fail("That booking couldn’t be found.", 404, request, env);
    if (row.status === "cancelled") return fail("That lesson is already cancelled.", 409, request, env);

    const body = adminBody;
    if (body.message !== undefined && typeof body.message !== "string") {
      return fail("Write the message as text.", 400, request, env);
    }
    if ((body.message?.length ?? 0) > 1000) {
      return fail("Keep the message to 1,000 characters or fewer.", 400, request, env);
    }
    const cancellationMessage = body.message?.replace(/\r\n?/g, "\n").trim() || null;
    if (body.following === true) return await teacherCancelFollowing(request, env, ctx, row, cancellationMessage, authorization);

    const outcome = await teacherCancelLesson(env, row, cancellationMessage, authorization);
    if (!outcome.row) return fail(outcome.problem, outcome.status, request, env);
    const updated = outcome.row;
    const lessonType = await env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?")
      .bind(row.lesson_type_id)
      .first();
    const settings = await loadSettings(env);

    // A lesson she recorded after it happened was never announced, so its
    // cancellation isn't either.
    if (row.payment_status === RECORDED) return json({ booking: publicBooking(updated, lessonType, settings), emailed: false }, 200, request, env);

    // No same-day fee when she is the one cancelling — and the emails should say
    // she did it, rather than telling the student they cancelled their own lesson.
    ctx.waitUntil(
      notify(env, { event: "cancelled", row: updated, lessonType, settings, manageUrl: "", byTeacher: true })
    );
    if (Date.parse(updated.starts_at) > Date.now()) {
      ctx.waitUntil(notifyWaitlist(env, { freedSlot: { startAt: updated.starts_at, endAt: updated.ends_at, location: updated.location } }));
    }

    return json({ booking: publicBooking(updated, lessonType, settings), emailed: await studentIsEmailed(env, updated.student_email) }, 200, request, env);
  }

  const adminRestore = path.match(/^\/admin\/bookings\/([^/]+)\/restore$/);
  if (adminRestore && request.method === "POST") {
    return await teacherRestoreLesson(request, env, ctx, adminRestore[1], authorization);
  }

  const adminChange = path.match(/^\/admin\/bookings\/([^/]+)\/change$/);
  if (adminChange && request.method === "POST") {
    return await teacherChangeLesson(request, env, ctx, adminChange[1], adminBody, authorization);
  }

  const adminNoShow = path.match(/^\/admin\/bookings\/([^/]+)\/no-show$/);
  if (adminNoShow && request.method === "POST") {
    const row = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(adminNoShow[1]).first();
    if (!row) return fail("That booking couldn’t be found.", 404, request, env);

    const body = adminBody;
    const now = new Date();
    const timingProblem = noShowProblem(row, now);
    if (timingProblem) return fail(timingProblem, 409, request, env);

    const noShow = body.noShow !== false;
    const updatedAt = now.toISOString();
    const changed = await env.DB.prepare(
      `UPDATE bookings SET attendance_status = ?, no_show_marked_at = ?, updated_at = ?
       WHERE id = ? AND status = 'confirmed' AND payment_status = 'scheduled' AND charge_started_at IS NULL
         AND sequence = ? AND starts_at = ? AND ends_at = ? AND starts_at <= ? AND ends_at > ? AND (${authorization.sql})`
    )
      .bind(noShow ? "no_show" : "expected", noShow ? updatedAt : null, updatedAt, row.id,
        row.sequence, row.starts_at, row.ends_at, updatedAt, new Date(now.getTime() - NO_SHOW_WINDOW_HOURS * 3600000).toISOString(), ...authorization.values)
      .run();

    if ((changed?.meta?.changes ?? 0) === 0) {
      return fail("That lesson or its attendance window has just changed. Please reload.", 409, request, env);
    }

    const updated = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(row.id).first();
    return json({ booking: withRealEmail(updated) }, 200, request, env);
  }

  // A price is for this occurrence alone. It never moves the lesson, changes
  // the weekly recipe, sends a calendar update or grants permission to pay.
  const adminPrice = path.match(/^\/admin\/bookings\/([^/]+)\/price$/);
  if (adminPrice && request.method === "POST") {
    const { expectedPriceCents, startAt, endAt } = adminBody;
    const cents = teacherRate(adminBody.amountCents);
    if (cents == null) return fail("Enter 0 for free or a price between €1 and €100.", 400, request, env);
    if (!Number.isSafeInteger(expectedPriceCents) || typeof startAt !== "string" || typeof endAt !== "string") {
      return fail("Please reload and check the lesson and its price.", 400, request, env);
    }
    const id = adminPrice[1];
    const now = new Date().toISOString();
    // Recheck the exact slot, price, teacher and settlement state in the
    // write. A checkout (including older terms) can only get cheaper.
    const changed = await env.DB.prepare(
      `UPDATE bookings SET price_override = 1, amount_cents = ?, ${FREE_ON_ZERO("?")}, updated_at = ?
       WHERE id = ? AND status = 'confirmed' AND starts_at = ? AND ends_at = ? AND starts_at > ? AND ends_at > ?
         AND amount_cents = ? AND amount_cents > 0 AND amount_cents != ?
         AND payment_status IN ('not_required', 'scheduled') AND attendance_status = 'expected'
         AND charge_started_at IS NULL AND charge_request IS NULL AND stripe_payment_intent IS NULL
         AND charged_cents IS NULL AND refunded_cents = 0
         AND COALESCE(payment_consent_version, '') != ?
         AND (amount_cents > ? OR payment_consent_version = ? OR (payment_status = 'not_required' AND payment_consent_version IS NULL))
         AND (${authorization.sql})`
    ).bind(cents, cents, cents, cents, now, id, startAt, endAt, now, now, expectedPriceCents, cents,
      PAID_BY_HAND_MARK, cents, STUDENT_CARD_CONSENT_VERSION, ...authorization.values).run();
    if (!changed.meta.changes) {
      const row = await env.DB.prepare("SELECT payment_status, payment_consent_version, amount_cents FROM bookings WHERE id = ?").bind(id).first();
      if (!row) return fail("That booking couldn’t be found.", 404, request, env);
      if (row.payment_status === "scheduled" && row.payment_consent_version !== STUDENT_CARD_CONSENT_VERSION && cents > row.amount_cents) {
        return fail("The student agreed to this price at checkout. You can only lower it.", 409, request, env);
      }
      return fail("This lesson or its payment has changed. Please reload and check it.", 409, request, env);
    }
    return json({ id, amountCents: cents }, 200, request, env);
  }

  /*
   * "Already paid" on any lesson (16 October 2026, Dan). Ticked, it is never
   * charged, linked or chased, never moved onto a card, and is in Receipts as
   * paid by hand. Unticked, a lesson to come goes back to how it would be paid
   * now (see `untickedTerms`); a record stays a record at the price it was
   * ticked at, open again (11 November 2026).
   * Nothing is emailed either way.
   */
  const adminPaid = path.match(/^\/admin\/bookings\/([^/]+)\/paid$/);
  if (adminPaid && request.method === "POST") {
    const row = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(adminPaid[1]).first();
    if (!row) return fail("That booking couldn’t be found.", 404, request, env);
    const body = adminBody;
    if (typeof body.paid !== "boolean") return fail("Say whether it is paid.", 400, request, env);
    if (body.expectedPriceCents !== undefined && body.expectedPriceCents !== row.amount_cents) {
      return fail("The lesson price has changed. Please reload and check it.", 409, request, env);
    }
    const problem = paidTickProblem(row);
    if (problem) return fail(problem, 409, request, env);
    const ticked = row.payment_consent_version === PAID_BY_HAND_MARK;
    const now = new Date().toISOString();
    let changed = { meta: { changes: 1 } };
    if (body.paid && !ticked) {
      const lessonType = await env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?").bind(row.lesson_type_id).first();
      // What it costs, as the open rule reads it: a record kept with no
      // amount is at the student's price now.
      const price = row.amount_cents ?? (row.payment_status === RECORDED
        ? (await studentLessonType(env, row.student_id, lessonType)).price_cents
        : lessonType.price_cents);
      if (!price) return fail("A free lesson has nothing to pay.", 409, request, env);
      // The agreement it had stays on it, so unticking can restore it.
      changed = await env.DB.prepare(
        `UPDATE bookings SET payment_status = CASE WHEN payment_status = '${RECORDED}' THEN '${RECORDED}' ELSE 'not_required' END,
           amount_cents = ?, payment_consent_version = ?, updated_at = ?
         WHERE id = ? AND status = 'confirmed' AND charge_started_at IS NULL AND sequence = ?
           AND payment_status IN ('scheduled', 'not_required', '${RECORDED}')
           AND amount_cents IS ? AND COALESCE(payment_consent_version, '') != ? AND (${authorization.sql})`
      ).bind(price, PAID_BY_HAND_MARK, now, row.id, row.sequence, row.amount_cents, PAID_BY_HAND_MARK, ...authorization.values).run();
    } else if (!body.paid && ticked) {
      // A lesson of hers already had is open again as it stood, at its own
      // price and off the card, as a record is: one already had goes on a card
      // only when a link names it. Billed "as it would be booked now" it went
      // onto the student's standing card at today's price, and the next sweep
      // charged it, from one untick.
      const had = Boolean(row.added_by_teacher) && Date.parse(row.starts_at) <= Date.now();
      const terms = row.payment_status === RECORDED
        ? { status: RECORDED, amount: row.amount_cents ?? null, consentAt: null, version: null }
        : had ? { status: "not_required", amount: row.amount_cents ?? null, consentAt: null, version: null }
        : await untickedTerms(env, row);
      changed = await env.DB.prepare(
        `UPDATE bookings SET payment_status = ?, amount_cents = ?, payment_consent_at = ?, payment_consent_version = ?, updated_at = ?
         WHERE id = ? AND status = 'confirmed' AND sequence = ? AND payment_status IN ('not_required', '${RECORDED}')
           AND payment_consent_version = ? AND amount_cents IS ?
           ${terms.priceSnapshot ? `AND ${lessonPriceSnapshotSql()}` : ""}
           ${terms.standingCardStudent ? `AND ${standingCardSnapshotSql()}` : ""}
           AND (${authorization.sql})`
      ).bind(terms.status, terms.amount, terms.consentAt, terms.version, now, row.id, row.sequence, PAID_BY_HAND_MARK, row.amount_cents,
        ...(terms.priceSnapshot ?? []),
        ...(terms.standingCardStudent ? standingCardSnapshotValues(terms.standingCardStudent) : []), ...authorization.values).run();
    }
    if (!(changed?.meta?.changes > 0)) return fail("That lesson has just changed. Please reload.", 409, request, env);
    const updated = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(row.id).first();
    return json({ booking: withRealEmail(updated) }, 200, request, env);
  }

  /*
   * A lesson she added that the student already paid her for by hand comes
   * off the card before it is charged, and stays off if the student later
   * changes card (12 October 2026: never charge twice).
   */
  const adminRefundByHand = path.match(/^\/admin\/bookings\/([^/]+)\/refund-by-hand$/);
  if (adminRefundByHand && request.method === "POST") {
    const body = adminBody;
    if (body.refunded !== true) return fail("Confirm that you have refunded the student directly.", 400, request, env);
    const row = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(adminRefundByHand[1]).first();
    if (!row) return fail("That booking couldn’t be found.", 404, request, env);
    if (row.status !== "cancelled" || row.payment_consent_version !== PAID_BY_HAND_MARK ||
        row.stripe_payment_intent || row.charge_started_at || !["not_required", RECORDED, "refunded"].includes(row.payment_status)) {
      return fail("Only a cancelled lesson paid by hand can have a direct refund recorded.", 409, request, env);
    }
    if (row.payment_status !== "refunded") {
      const changed = await env.DB.prepare(
        `UPDATE bookings SET payment_status = 'refunded', updated_at = ?
         WHERE id = ? AND status = 'cancelled' AND payment_consent_version = ?
           AND payment_status IN ('not_required', '${RECORDED}') AND stripe_payment_intent IS NULL AND charge_started_at IS NULL AND (${authorization.sql})`
      ).bind(new Date().toISOString(), row.id, PAID_BY_HAND_MARK, ...authorization.values).run();
      if (!(changed?.meta?.changes > 0)) return fail("That payment has just changed. Please reload.", 409, request, env);
    }
    // This records money already returned by Inês. No provider call or email.
    const updated = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(row.id).first();
    return json({ booking: withRealEmail(updated) }, 200, request, env);
  }

  // Safely reverse an accidental no-show even after lesson end: closes or
  // refunds any open/paid no-show fee, restores expected attendance, and
  // charges the normal lesson price once via saved card (or marks payment_due).
  const adminUndoNoShow = path.match(/^\/admin\/bookings\/([^/]+)\/undo-no-show$/);
  if (adminUndoNoShow && request.method === "POST") {
    const row = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(adminUndoNoShow[1]).first();
    if (!row) return fail("That booking couldn’t be found.", 404, request, env);
    if (row.status !== "confirmed" || row.attendance_status !== "no_show") {
      return fail("Only a confirmed lesson marked as a no-show can be restored.", 409, request, env);
    }
    if (row.payment_status === "processing") {
      return fail("This lesson’s payment is currently processing. Please try again in a minute.", 409, request, env);
    }
    if (row.payment_status === "disputed" || row.payment_status === "dispute_lost") {
      return fail("This payment is disputed and must be handled in Stripe.", 409, request, env);
    }
    const pendingRefund = await env.DB.prepare(
      "SELECT booking_id FROM booking_refunds WHERE booking_id = ? AND status = 'pending'"
    ).bind(row.id).first();
    if (pendingRefund) {
      return fail("A refund is currently pending for this lesson.", 409, request, env);
    }

    const [lessonType, student, settings] = await Promise.all([
      env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?").bind(row.lesson_type_id).first(),
      row.student_id ? env.DB.prepare("SELECT * FROM students WHERE id = ?").bind(row.student_id).first() : null,
      loadSettings(env)
    ]);
    if (!lessonType) return fail("That lesson type couldn’t be found.", 404, request, env);

    const now = new Date();
    const nowIso = now.toISOString();
    const ended = Date.parse(row.ends_at) <= now.getTime();
    const normalPriceCents = row.amount_cents ?? lessonType.price_cents;
    const paidByHand = row.payment_consent_version === PAID_BY_HAND_MARK;
    const postpayReady = settings.paymentMode === "postpay" && stripeReady(env);

    // Determine whether this lesson belongs on a card once restored.
    const hadCardConsent = Boolean(row.payment_consent_at) && !paidByHand;
    const wasZeroNoShow = row.payment_status === FREE && row.charged_cents === 0 && normalPriceCents > 0;
    const standingCardStillValid = !row.added_by_teacher ||
      row.payment_consent_version !== STUDENT_CARD_CONSENT_VERSION ||
      Boolean(student?.card_consent_at && student?.stripe_customer_id && student?.stripe_payment_method);
    const shouldChargeCard = postpayReady && normalPriceCents > 0 && !paidByHand &&
      (row.payment_status === "scheduled" || row.payment_status === "paid" || row.payment_status === "payment_due" ||
        row.payment_status === FREE || row.payment_status === "waived") &&
      (hadCardConsent || wasZeroNoShow || row.payment_status === "paid" || row.payment_status === "payment_due") &&
      standingCardStillValid;

    let refundedNoShowCents = 0;
    let refundId = null;

    if (row.payment_status === "paid" && row.stripe_payment_intent) {
      if (!stripeReady(env)) return fail("Card payments are not configured to refund this no-show fee.", 503, request, env);
      const grossPaid = row.charged_cents ?? 0;
      const alreadyRefunded = Math.max(0, Number(row.refunded_cents ?? 0) || 0);
      const refundable = Math.max(0, grossPaid - alreadyRefunded);
      if (refundable > 0) {
        try {
          const refund = await refundPayment(env, {
            bookingId: row.id,
            paymentIntent: row.stripe_payment_intent,
            amountCents: refundable,
            generation: `undo-no-show:${row.no_show_marked_at || row.updated_at}`
          });
          if (!refund?.id || refund.status === "failed" || refund.status === "canceled") {
            return fail("Stripe couldn’t refund the no-show fee, so nothing was changed.", 409, request, env);
          }
          refundedNoShowCents = refundable;
          refundId = refund.id;
        } catch (error) {
          console.error("undo-no-show-refund", row.reference, String(error?.message ?? error));
          return fail("Stripe couldn’t refund the no-show fee just now. Nothing was changed.", stripeRefused(error) ? 409 : 502, request, env);
        }
      }
    } else if (row.payment_status === "payment_due" && row.stripe_session_id) {
      if (!await checkoutSessionExpired(env, row.stripe_session_id)) {
        return fail("A payment for this no-show fee may be going through. Please reload in a few minutes.", 409, request, env);
      }
    }

    const nextPaymentStatus = paidByHand
      ? row.payment_status
      : normalPriceCents === 0
        ? FREE
        : shouldChargeCard
          ? "scheduled"
          : "not_required";

    const restored = await env.DB.prepare(
      `UPDATE bookings
       SET attendance_status = 'expected',
           no_show_marked_at = NULL,
           no_show_undone_at = ?,
           payment_status = ?,
           stripe_payment_intent = CASE WHEN ? = 1 THEN NULL ELSE stripe_payment_intent END,
           stripe_session_id = NULL,
           charge_started_at = NULL,
           charge_request = NULL,
           charged_cents = NULL,
           refunded_cents = CASE WHEN ? = 1 THEN 0 ELSE refunded_cents END,
           waived_at = NULL,
           unpaid_followup_sent_at = NULL,
           updated_at = ?
       WHERE id = ? AND status = 'confirmed' AND attendance_status = 'no_show'
         AND payment_status = ? AND sequence = ? AND (${authorization.sql})`
    ).bind(
      nowIso,
      nextPaymentStatus,
      row.payment_status === "paid" ? 1 : 0,
      row.payment_status === "paid" ? 1 : 0,
      nowIso,
      row.id,
      row.payment_status,
      row.sequence,
      ...authorization.values
    ).run();

    if (!(restored?.meta?.changes > 0)) {
      await authorization.assert();
      return fail("That lesson has just changed. Please reload.", 409, request, env);
    }

    let chargeOutcome = ended ? (nextPaymentStatus === "scheduled" ? "pending" : nextPaymentStatus) : "scheduled_at_end";

    // If the lesson already ended and belongs on a card, charge the normal lesson price once now.
    if (ended && nextPaymentStatus === "scheduled" && postpayReady && normalPriceCents > 0) {
      const claimAt = new Date().toISOString();
      const claimed = await env.DB.prepare(
        `UPDATE bookings SET payment_status = 'processing', charge_started_at = ?, updated_at = ?
         WHERE id = ? AND status = 'confirmed' AND attendance_status = 'expected' AND payment_status = 'scheduled'`
      ).bind(claimAt, claimAt, row.id).run();

      if ((claimed?.meta?.changes ?? 0) > 0) {
        const chargeRequest = {
          bookingId: row.id,
          purpose: "lesson",
          customer: student?.stripe_customer_id ?? null,
          paymentMethod: student?.stripe_payment_method ?? null,
          amountCents: normalPriceCents,
          description: `${lessonName(lessonType)} · ${row.reference}`,
          metadata: { booking_reference: row.reference, charge_reason: "lesson" }
        };
        await env.DB.prepare("UPDATE bookings SET charge_request = ? WHERE id = ?")
          .bind(JSON.stringify(chargeRequest), row.id).run();

        let charged = false;
        let retrying = false;
        if (chargeRequest.customer && chargeRequest.paymentMethod) {
          try {
            const intent = await chargeSavedCard(env, chargeRequest);
            await env.DB.prepare(
              `UPDATE bookings SET payment_status = 'paid', stripe_payment_intent = ?, charged_cents = ?, updated_at = ?
               WHERE id = ? AND payment_status = 'processing'`
            ).bind(intent.id ?? null, normalPriceCents, new Date().toISOString(), row.id).run();
            charged = true;
            chargeOutcome = "paid";
            const freshPaid = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(row.id).first();
            const priorReceipt = await env.DB.prepare("SELECT 1 AS ok FROM email_log WHERE dedupe_key = ?")
              .bind(`charged:${row.id}`).first();
            ctx.waitUntil(notifyLessonCharged(env, {
              row: freshPaid,
              lessonType,
              amountCents: normalPriceCents,
              noShow: false,
              keySuffix: priorReceipt ? ":after-undo" : ""
            }));
          } catch (error) {
            console.error("undo-no-show-charge", row.reference, String(error?.message ?? error));
            if (stripeProblemIsRetryable(error)) {
              retrying = true;
              chargeOutcome = "processing";
            }
          }
        }
        if (!charged && !retrying) {
          await env.DB.prepare(
            `UPDATE bookings SET payment_status = 'payment_due', stripe_session_id = NULL, charged_cents = ?, updated_at = ?
             WHERE id = ? AND payment_status = 'processing'`
          ).bind(normalPriceCents, new Date().toISOString(), row.id).run();
          chargeOutcome = "payment_due";
          const freshDue = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(row.id).first();
          ctx.waitUntil(notifyPaymentDue(env, {
            row: { ...freshDue, stripe_session_id: null },
            lessonType,
            amountCents: normalPriceCents,
            purpose: "lesson"
          }));
        }
      }
    }

    const updated = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(row.id).first();
    return json({
      ok: true,
      refundedNoShowCents,
      ...(refundId ? { refundId } : {}),
      chargeOutcome,
      booking: withRealEmail(updated)
    }, 200, request, env);
  }

  // Full or partial Stripe refund for a paid lesson or late-change fee.
  // Idempotency-keyed, updates refunded_cents and payment_status, keeps
  // receipts and VAT accurate, and emails the student cleanly.
  const adminRefund = path.match(/^\/admin\/bookings\/([^/]+)\/refund$/);
  if (adminRefund && request.method === "POST") {
    const row = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(adminRefund[1]).first();
    if (!row) return fail("That booking couldn’t be found.", 404, request, env);
    if (!stripeReady(env)) return fail("Stripe refunds are not configured right now.", 503, request, env);

    const body = adminBody;
    const part = body.part === "fee" ? "fee" : body.part === undefined || body.part === "lesson" ? "lesson" : null;
    if (!part) return fail("Choose part as lesson or fee.", 400, request, env);

    const isFee = part === "fee";
    const status = isFee ? row.same_day_fee_status : row.payment_status;
    const paymentIntent = isFee ? row.same_day_fee_payment_intent : row.stripe_payment_intent;
    if (status === "disputed" || status === "dispute_lost") {
      return fail("This payment is disputed and cannot be refunded here.", 409, request, env);
    }
    if (status !== "paid" || !paymentIntent) {
      return fail(isFee ? "This late change fee has no refundable card payment." : "Only a paid card payment can be refunded.", 409, request, env);
    }
    const grossCents = isFee ? (row.same_day_fee_cents ?? 0) : (row.charged_cents ?? row.amount_cents ?? 0);
    const alreadyRefunded = Math.max(0, Number(isFee ? row.same_day_fee_refunded_cents : row.refunded_cents) || 0);
    const remainingCents = Math.max(0, grossCents - alreadyRefunded);
    if (remainingCents <= 0) return fail("This payment has already been refunded in full.", 409, request, env);

    const rawAmount = body.amountCents !== undefined ? body.amountCents : body.amount_cents;
    let amountCents = remainingCents;
    if (rawAmount !== undefined && rawAmount !== null) {
      if (typeof rawAmount !== "number" || !Number.isInteger(rawAmount) || rawAmount < 1 || rawAmount > remainingCents) {
        return fail(`Refund amount must be between ${formatEuros(1)} and ${formatEuros(remainingCents)}.`, 400, request, env);
      }
      amountCents = rawAmount;
    }
    if (body.reason !== undefined && typeof body.reason !== "string") return fail("Write the refund note as text.", 400, request, env);
    const reason = cleanText(body.reason, 300);

    const callerKey = body.idempotencyKey ?? body.idempotency_key;
    if (callerKey !== undefined && (typeof callerKey !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(callerKey))) {
      return fail("Invalid idempotencyKey.", 400, request, env);
    }
    const generation = callerKey
      ? `manual:${part}:${callerKey}`
      : `manual:${part}:${alreadyRefunded}:${amountCents}`;

    let refund;
    try {
      refund = await refundPayment(env, { bookingId: row.id, paymentIntent, amountCents, generation });
    } catch (error) {
      console.error("admin-refund", row.reference, String(error?.message ?? error));
      return fail(
        stripeRefused(error) ? `Stripe refused the refund: ${String(error?.message ?? "").slice(0, 160)}` : "Stripe couldn’t process the refund just now. Try again shortly.",
        stripeRefused(error) ? 409 : 502,
        request,
        env
      );
    }
    if (!refund?.id || refund.status === "failed" || refund.status === "canceled") {
      return fail("Stripe did not accept that refund.", 409, request, env);
    }

    const newRefunded = Math.min(grossCents, alreadyRefunded + amountCents);
    const fullyRefunded = newRefunded >= grossCents;
    const nextStatus = fullyRefunded ? "refunded" : "paid";
    const nowIso = new Date().toISOString();

    const changed = isFee
      ? await env.DB.prepare(
          `UPDATE bookings SET same_day_fee_refunded_cents = ?, same_day_fee_status = ?, updated_at = ?
           WHERE id = ? AND same_day_fee_payment_intent = ? AND same_day_fee_status = 'paid'
             AND COALESCE(same_day_fee_refunded_cents, 0) = ? AND (${authorization.sql})`
        ).bind(newRefunded, nextStatus, nowIso, row.id, paymentIntent, alreadyRefunded, ...authorization.values).run()
      : await env.DB.prepare(
          `UPDATE bookings SET refunded_cents = ?, payment_status = ?, updated_at = ?
           WHERE id = ? AND stripe_payment_intent = ? AND payment_status = 'paid'
             AND COALESCE(refunded_cents, 0) = ? AND (${authorization.sql})`
        ).bind(newRefunded, nextStatus, nowIso, row.id, paymentIntent, alreadyRefunded, ...authorization.values).run();

    if (!(changed?.meta?.changes > 0)) {
      await authorization.assert();
      return fail("That payment changed while refunding. Please reload.", 409, request, env);
    }

    const [updated, lessonType, settings] = await Promise.all([
      env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(row.id).first(),
      env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?").bind(row.lesson_type_id).first(),
      loadSettings(env)
    ]);

    if (lessonType && realEmail(updated.student_email)) {
      const teacherEmail = env.TEACHER_EMAIL || settings.teacherEmail;
      const item = isFee ? "fee" : updated.attendance_status === "no_show" ? "no-show" : "lesson";
      const notice = paymentRefunded({
        tutor: tutorOf(env),
        first: updated.student_name.split(" ")[0],
        amount: formatEuros(amountCents),
        partial: !fullyRefunded,
        item,
        lesson: lessonLine(lessonType),
        lessonName: lessonName(lessonType),
        shortWhen: formatShort(new Date(updated.starts_at), lessonZone(updated)),
        reference: updated.reference,
        reason
      });
      ctx.waitUntil(deliver(env, {
        to: updated.student_email,
        subject: notice.subject,
        kind: "student_refunded",
        bookingId: updated.id,
        dedupeKey: `refund-notice:${updated.id}:${refund.id}`,
        replyTo: settings.replyToEmail || teacherEmail || undefined,
        content: notice.content
      }));
    }

    return json({
      ok: true,
      refundId: refund.id,
      part,
      amountCents,
      refundedCents: newRefunded,
      fullyRefunded,
      booking: withRealEmail(updated)
    }, 200, request, env);
  }

  // Cleanly waive a declined or unpaid postpay lesson or fee so it leaves
  // Needs you without appearing in Receipts or VAT.
  const adminWaive = path.match(/^\/admin\/bookings\/([^/]+)\/waive$/);
  if (adminWaive && request.method === "POST") {
    const row = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(adminWaive[1]).first();
    if (!row) return fail("That booking couldn’t be found.", 404, request, env);

    const body = adminBody;
    const requestedPart = body.part ?? "auto";
    if (!["auto", "lesson", "fee", "both"].includes(requestedPart)) {
      return fail("Choose part as lesson, fee, or both.", 400, request, env);
    }

    const lessonWaivable =
      row.payment_consent_version !== PAID_BY_HAND_MARK &&
      (row.payment_status === "payment_due" ||
        (row.payment_status === "scheduled" && !row.charge_started_at) ||
        (Boolean(row.added_by_teacher) && ["not_required", RECORDED].includes(row.payment_status) && !row.charge_started_at));
    const feeWaivable = row.same_day_fee_status === "payment_due" ||
      (row.same_day_fee_status === "scheduled" && !row.same_day_fee_started_at);

    const waiveLesson = requestedPart === "lesson" || requestedPart === "both" || (requestedPart === "auto" && lessonWaivable);
    const waiveFee = requestedPart === "fee" || requestedPart === "both" || (requestedPart === "auto" && feeWaivable);

    if ((requestedPart === "lesson" && !lessonWaivable) ||
        (requestedPart === "fee" && !feeWaivable) ||
        (!waiveLesson && !waiveFee)) {
      return fail("This lesson has no unpaid postpay balance or fee that can be waived.", 409, request, env);
    }

    // Expire any open Stripe recovery Checkout sessions so a concurrent payment cannot land after waiving.
    if (waiveLesson && row.payment_status === "payment_due" && row.stripe_session_id) {
      if (!await checkoutSessionExpired(env, row.stripe_session_id)) {
        return fail("A payment for this lesson may be going through. Please reload in a few minutes.", 409, request, env);
      }
    }
    if (waiveFee && row.same_day_fee_status === "payment_due" && row.same_day_fee_session_id) {
      if (!await checkoutSessionExpired(env, row.same_day_fee_session_id)) {
        return fail("A payment for this fee may be going through. Please reload in a few minutes.", 409, request, env);
      }
    }

    const nowIso = new Date().toISOString();
    const changed = await env.DB.prepare(
      `UPDATE bookings
       SET payment_status = CASE WHEN ? = 1 THEN 'waived' ELSE payment_status END,
           waived_at = CASE WHEN ? = 1 THEN ? ELSE waived_at END,
           stripe_session_id = CASE WHEN ? = 1 THEN NULL ELSE stripe_session_id END,
           charge_request = CASE WHEN ? = 1 THEN NULL ELSE charge_request END,
           charge_started_at = CASE WHEN ? = 1 THEN NULL ELSE charge_started_at END,
           unpaid_followup_sent_at = CASE WHEN ? = 1 THEN NULL ELSE unpaid_followup_sent_at END,
           same_day_fee_status = CASE WHEN ? = 1 THEN 'waived' ELSE same_day_fee_status END,
           same_day_fee_waived_at = CASE WHEN ? = 1 THEN ? ELSE same_day_fee_waived_at END,
           same_day_fee_session_id = CASE WHEN ? = 1 THEN NULL ELSE same_day_fee_session_id END,
           same_day_fee_request = CASE WHEN ? = 1 THEN NULL ELSE same_day_fee_request END,
           same_day_fee_started_at = CASE WHEN ? = 1 THEN NULL ELSE same_day_fee_started_at END,
           updated_at = ?
       WHERE id = ? AND payment_status = ? AND same_day_fee_status = ?
         AND stripe_session_id IS ? AND same_day_fee_session_id IS ?
         AND (${authorization.sql})`
    ).bind(
      waiveLesson ? 1 : 0, waiveLesson ? 1 : 0, nowIso, waiveLesson ? 1 : 0, waiveLesson ? 1 : 0, waiveLesson ? 1 : 0, waiveLesson ? 1 : 0,
      waiveFee ? 1 : 0, waiveFee ? 1 : 0, nowIso, waiveFee ? 1 : 0, waiveFee ? 1 : 0, waiveFee ? 1 : 0,
      nowIso,
      row.id,
      row.payment_status,
      row.same_day_fee_status,
      row.stripe_session_id ?? null,
      row.same_day_fee_session_id ?? null,
      ...authorization.values
    ).run();

    if (!(changed?.meta?.changes > 0)) {
      await authorization.assert();
      return fail("That payment has just changed. Please reload.", 409, request, env);
    }

    const updated = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(row.id).first();
    const waivedParts = [...(waiveLesson ? ["lesson"] : []), ...(waiveFee ? ["fee"] : [])];
    return json({ ok: true, waived: waivedParts, booking: withRealEmail(updated) }, 200, request, env);
  }

  // Private per-lesson teacher note (prep for upcoming or recap for past),
  // completely decoupled from the Homework feature flag and never exposed to students.
  const adminBookingNote = path.match(/^\/admin\/bookings\/([^/]+)\/note$/);
  if (adminBookingNote && (request.method === "PUT" || request.method === "GET")) {
    const row = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(adminBookingNote[1]).first();
    if (!row) return fail("That booking couldn’t be found.", 404, request, env);
    if (request.method === "GET") {
      return json({ bookingId: row.id, note: row.teacher_note ?? "", teacherNote: row.teacher_note ?? "" }, 200, request, env);
    }
    const rawNote = adminBody.note !== undefined ? adminBody.note
      : adminBody.teacherNote !== undefined ? adminBody.teacherNote
      : adminBody.teacher_note;
    if (typeof rawNote !== "string") return fail("Write the note as text.", 400, request, env);
    const cleaned = rawNote.replace(HIDDEN_TEXT, "").replace(/\r\n?/g, "\n").trim();
    if (Array.from(cleaned).length > 4000) return fail("Keep the note to 4,000 characters or fewer.", 400, request, env);

    const changed = await env.DB.prepare(
      `UPDATE bookings SET teacher_note = ?, updated_at = ? WHERE id = ? AND (${authorization.sql})`
    ).bind(cleaned, new Date().toISOString(), row.id, ...authorization.values).run();
    if (!(changed?.meta?.changes > 0)) {
      await authorization.assert();
      return fail("That booking couldn’t be updated.", 409, request, env);
    }
    const updated = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(row.id).first();
    return json({ ok: true, bookingId: row.id, note: cleaned, teacherNote: cleaned, booking: withRealEmail(updated) }, 200, request, env);
  }

  // Weekly runs list + Pause / Resume (pauses nightly auto-extension and
  // optionally cancels future unpaid occurrences while preserving the weekly slot).
  const formatAdminSeries = (row) => ({
    id: row.id,
    studentId: row.student_id,
    lessonTypeId: row.lesson_type_id,
    location: row.location,
    weekday: row.weekday,
    minuteOfDay: row.minute_of_day,
    occurrences: row.occurrences,
    status: row.status,
    paused: row.status === "active" && Boolean(row.paused_at),
    pausedAt: row.paused_at ?? null,
    pausedUntil: row.paused_until ?? null,
    filledTo: row.filled_to ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    endedAt: row.ended_at ?? null
  });

  if (request.method === "GET" && path === "/admin/series") {
    const studentFilter = url.searchParams.get("student");
    const { results } = await env.DB.prepare(
      `SELECT * FROM booking_series WHERE (? IS NULL OR student_id = ?) ORDER BY created_at DESC`
    ).bind(studentFilter || null, studentFilter || null).all();
    return json({ series: (results ?? []).map(formatAdminSeries) }, 200, request, env);
  }

  const adminSeriesPause = path.match(/^\/admin\/series\/([^/]+)\/pause$/);
  if (adminSeriesPause && request.method === "POST") {
    const series = await env.DB.prepare("SELECT * FROM booking_series WHERE id = ?").bind(adminSeriesPause[1]).first();
    if (!series) return fail("That weekly run couldn’t be found.", 404, request, env);
    if (series.status !== "active") return fail("Only an active weekly run can be paused.", 409, request, env);
    if (series.paused_at) return fail("That weekly run is already paused.", 409, request, env);

    const body = adminBody;
    const rawUntil = body.until ?? body.paused_until ?? body.pausedUntil;
    let pausedUntil = null;
    if (rawUntil !== undefined && rawUntil !== null && rawUntil !== "") {
      if (typeof rawUntil !== "string" || !parseDateKey(rawUntil.trim())) {
        return fail("Choose a valid pause-until date (YYYY-MM-DD).", 400, request, env);
      }
      const trimmedUntil = rawUntil.trim();
      if (trimmedUntil < dateKey(new Date(), homeZone())) {
        return fail("The pause-until date must be today or later.", 400, request, env);
      }
      pausedUntil = trimmedUntil;
    }
    const cancelUpcoming = Boolean(body.cancel_upcoming ?? body.cancelUpcoming);
    const rawMsg = body.message;
    if (rawMsg !== undefined && typeof rawMsg !== "string") return fail("Write the message as text.", 400, request, env);
    if ((rawMsg?.length ?? 0) > 1000) return fail("Keep the message to 1,000 characters or fewer.", 400, request, env);
    const message = rawMsg?.replace(/\r\n?/g, "\n").trim() || null;

    const now = new Date();
    const nowIso = now.toISOString();
    const paused = await env.DB.prepare(
      `UPDATE booking_series SET paused_at = ?, paused_until = ?, updated_at = ?
       WHERE id = ? AND status = 'active' AND paused_at IS NULL AND (${authorization.sql})`
    ).bind(nowIso, pausedUntil, nowIso, series.id, ...authorization.values).run();
    if (!(paused?.meta?.changes > 0)) {
      await authorization.assert();
      return fail("That weekly run has just changed. Please reload.", 409, request, env);
    }

    const cancelled = [];
    const kept = [];
    if (cancelUpcoming) {
      const upperIso = pausedUntil ? dayBounds(pausedUntil).end.toISOString() : "9999-12-31T23:59:59.999Z";
      const { results: upcomingRows } = await env.DB.prepare(
        `SELECT * FROM bookings WHERE series_id = ? AND status = 'confirmed' AND starts_at > ? AND starts_at < ? ORDER BY starts_at ASC`
      ).bind(series.id, nowIso, upperIso).all();
      const cancelledRows = [];
      for (const lesson of upcomingRows ?? []) {
        const isUnpaid = ["not_required", "scheduled", FREE].includes(lesson.payment_status) &&
          !lesson.charge_started_at &&
          lesson.payment_consent_version !== PAID_BY_HAND_MARK;
        if (!isUnpaid) {
          kept.push({ id: lesson.id, startsAt: lesson.starts_at, reason: "already paid or payment in progress" });
          continue;
        }
        const outcome = await teacherCancelLesson(env, lesson, message, authorization);
        if (outcome.row) {
          cancelled.push({ id: outcome.row.id, reference: outcome.row.reference, startsAt: outcome.row.starts_at });
          cancelledRows.push(outcome.row);
        } else {
          kept.push({ id: lesson.id, startsAt: lesson.starts_at, reason: outcome.problem });
        }
      }
      if (cancelledRows.length) {
        const [lessonType, settings] = await Promise.all([
          env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?").bind(series.lesson_type_id).first(),
          loadSettings(env)
        ]);
        ctx.waitUntil(notifySeriesCancelled(env, { rows: cancelledRows, lessonType, settings, byTeacher: true, message }));
        ctx.waitUntil(notifyWaitlist(env, { freedSlot: { startAt: cancelledRows[0].starts_at, endAt: cancelledRows[0].ends_at, location: cancelledRows[0].location } }));
      }
    }

    const updated = await env.DB.prepare("SELECT * FROM booking_series WHERE id = ?").bind(series.id).first();
    return json({ ok: true, series: formatAdminSeries(updated), cancelled, kept }, 200, request, env);
  }

  const adminSeriesResume = path.match(/^\/admin\/series\/([^/]+)\/resume$/);
  if (adminSeriesResume && request.method === "POST") {
    const series = await env.DB.prepare("SELECT * FROM booking_series WHERE id = ?").bind(adminSeriesResume[1]).first();
    if (!series) return fail("That weekly run couldn’t be found.", 404, request, env);
    if (series.status !== "active" || !series.paused_at) {
      return fail("Only a paused weekly run can be resumed.", 409, request, env);
    }

    const body = adminBody;
    const now = new Date();
    const todayKey = dateKey(now, homeZone());
    const rawFrom = body.from_date ?? body.fromDate;
    let fromKey = todayKey;
    if (rawFrom !== undefined && rawFrom !== null && rawFrom !== "") {
      if (typeof rawFrom !== "string" || !parseDateKey(rawFrom.trim())) {
        return fail("Choose a valid resume date (YYYY-MM-DD).", 400, request, env);
      }
      fromKey = rawFrom.trim();
      if (fromKey < todayKey) return fail("The resume date must be today or later.", 400, request, env);
    }

    // Recompute filled_to from the latest remaining future occurrence (or the
    // week before the next matching weekday on/after fromKey) so auto-extension
    // resumes smoothly even if pause cancelled the earlier upcoming weeks.
    const latestFuture = await env.DB.prepare(
      "SELECT MAX(starts_at) AS latest FROM bookings WHERE series_id = ? AND status = 'confirmed' AND starts_at > ?"
    ).bind(series.id, now.toISOString()).first();
    let nextFilledTo = series.filled_to;
    if (latestFuture?.latest) {
      nextFilledTo = dateKey(new Date(latestFuture.latest), homeZone());
    } else {
      const fromWeekday = weekdayOf(fromKey);
      const offset = (series.weekday - fromWeekday + 7) % 7;
      const nextOccurrenceKey = addDaysToKey(fromKey, offset);
      nextFilledTo = addDaysToKey(nextOccurrenceKey, -7);
    }

    const nowIso = now.toISOString();
    const resumed = await env.DB.prepare(
      `UPDATE booking_series SET paused_at = NULL, paused_until = NULL, filled_to = ?, updated_at = ?
       WHERE id = ? AND status = 'active' AND paused_at IS NOT NULL AND (${authorization.sql})`
    ).bind(nextFilledTo, nowIso, series.id, ...authorization.values).run();
    if (!(resumed?.meta?.changes > 0)) {
      await authorization.assert();
      return fail("That weekly run has just changed. Please reload.", 409, request, env);
    }

    const updated = await env.DB.prepare("SELECT * FROM booking_series WHERE id = ?").bind(series.id).first();
    let filled = [];
    let skipped = [];
    if (body.fill_now === true || body.fillNow === true) {
      const [student, lessonType] = await Promise.all([
        env.DB.prepare("SELECT * FROM students WHERE id = ?").bind(updated.student_id).first(),
        env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?").bind(updated.lesson_type_id).first()
      ]);
      const outstanding = outstandingFor(updated, { now });
      if (student && lessonType && outstanding && outstanding.count > 0) {
        const result = await fillSeries(env, {
          series: updated,
          student,
          lessonType,
          fromKey: outstanding.fromKey,
          count: outstanding.count,
          now,
          paymentState: updated.automatic_payment || updated.prepaid ? "scheduled" : "none"
        });
        filled = result.rows.map((r) => ({ id: r.id, reference: r.reference, startsAt: r.starts_at }));
        skipped = result.skipped;
      }
    }

    const finalSeries = await env.DB.prepare("SELECT * FROM booking_series WHERE id = ?").bind(series.id).first();
    return json({ ok: true, series: formatAdminSeries(finalSeries), filled, skipped }, 200, request, env);
  }

  if (request.method === "GET" && path === "/admin/exceptions/stretch") {
    const today = dateKey(new Date(), homeZone());
    const [settings, { results: closedRows }] = await Promise.all([
      loadSettings(env),
      env.DB.prepare(
        `SELECT id, date, note, stretch_id, created_at FROM availability_exceptions
         WHERE stretch_id IS NOT NULL AND date >= ? AND weekday IS NULL AND kind = 'blocked'
         ORDER BY date ASC`
      ).bind(today).all()
    ]);
    const grouped = new Map();
    for (const row of closedRows ?? []) {
      const entry = grouped.get(row.stretch_id);
      if (!entry) {
        grouped.set(row.stretch_id, {
          id: row.stretch_id,
          kind: "closed",
          from_date: row.date,
          until_date: row.date,
          days: 1,
          note: row.note || "",
          createdAt: row.created_at
        });
      } else {
        if (row.date < entry.from_date) entry.from_date = row.date;
        if (row.date > entry.until_date) entry.until_date = row.date;
        entry.days += 1;
      }
    }
    const onlineOnly = settings.onlineOnlyPeriods
      .filter((period) => period.toDate >= today)
      .map((period) => ({
        id: period.id,
        kind: "online_only",
        from_date: period.fromDate,
        until_date: period.toDate,
        days: eachDateKey(period.fromDate, period.toDate).length,
        note: period.note || "",
        startMinute: period.startMinute,
        endMinute: period.endMinute
      }));
    const stretches = [...grouped.values(), ...onlineOnly].sort((a, b) => a.from_date.localeCompare(b.from_date) || a.id.localeCompare(b.id));
    return json({ stretches }, 200, request, env);
  }

  if (request.method === "POST" && path === "/admin/exceptions/stretch") {
    const body = adminBody;
    const fromDate = typeof (body.from_date ?? body.fromDate) === "string" ? String(body.from_date ?? body.fromDate).trim() : "";
    const untilDate = typeof (body.until_date ?? body.untilDate) === "string" ? String(body.until_date ?? body.untilDate).trim() : "";
    const kind = body.kind;
    const clashAction = body.clash_action ?? body.clashAction;
    if (!parseDateKey(fromDate) || !parseDateKey(untilDate)) return fail("Choose valid dates (YYYY-MM-DD).", 400, request, env);
    const today = dateKey(new Date(), homeZone());
    if (fromDate < today) return fail("The start date has already passed.", 400, request, env);
    if (untilDate < fromDate) return fail("The end date must be on or after the start date.", 400, request, env);
    const dates = eachDateKey(fromDate, untilDate);
    if (!dates.length || dates.length > 90) return fail("Choose a date stretch of 1 to 90 days.", 400, request, env);
    if (kind !== "closed" && kind !== "online_only") return fail("Choose either closed or online_only.", 400, request, env);
    if (!["preview", "keep", "cancel"].includes(clashAction)) {
      return fail("Choose clash_action as preview, keep, or cancel.", 400, request, env);
    }
    if (body.note !== undefined && typeof body.note !== "string") return fail("Write the note as text.", 400, request, env);
    const note = cleanText(body.note, 140);
    const rawMsg = body.message ?? body.cancellation_message;
    if (rawMsg !== undefined && typeof rawMsg !== "string") return fail("Write the message as text.", 400, request, env);
    if ((rawMsg?.length ?? 0) > 1000) return fail("Keep the message to 1,000 characters or fewer.", 400, request, env);
    const cancellationMessage = rawMsg?.replace(/\r\n?/g, "\n").trim() || null;

    const now = new Date();
    const spanStart = dayBounds(fromDate).start.toISOString();
    const spanEnd = dayBounds(untilDate).end.toISOString();
    const { results: clashRows } = await env.DB.prepare(
      `SELECT b.*, l.name AS lesson_name, l.duration_minutes
       FROM bookings b JOIN lesson_types l ON l.id = b.lesson_type_id
       WHERE b.status = 'confirmed' AND b.starts_at > ? AND b.starts_at < ? AND b.ends_at > ?
         ${kind === "online_only" ? "AND b.location = 'porto'" : ""}
       ORDER BY b.starts_at ASC`
    ).bind(now.toISOString(), spanEnd, spanStart).all();
    const clashes = (clashRows ?? []).map((row) => ({
      id: row.id,
      reference: row.reference,
      studentId: row.student_id,
      studentName: row.student_name,
      studentEmail: realEmail(row.student_email),
      lessonTypeId: row.lesson_type_id,
      lessonName: lessonName({ id: row.lesson_type_id, name: row.lesson_name, duration_minutes: row.duration_minutes }),
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      location: row.location,
      paymentStatus: row.payment_status,
      amountCents: row.amount_cents
    }));

    if (clashAction === "preview") {
      return json({ preview: true, from_date: fromDate, until_date: untilDate, kind, days: dates.length, note, clashes }, 200, request, env);
    }

    const stretchId = `stretch-${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
    const createdAt = now.toISOString();
    if (kind === "closed") {
      const wholeDay = "(start_minute IS NULL OR start_minute <= 0) AND (end_minute IS NULL OR end_minute >= 1440)";
      const statements = dates.map((d) =>
        env.DB.prepare(
          `INSERT INTO availability_exceptions (date, kind, start_minute, end_minute, note, created_at, stretch_id)
           SELECT ?, 'blocked', NULL, NULL, ?, ?, ?
           WHERE NOT EXISTS (SELECT 1 FROM availability_exceptions WHERE date = ? AND weekday IS NULL AND kind = 'blocked' AND ${wholeDay})
             AND (${authorization.sql})`
        ).bind(d, note, createdAt, stretchId, d, ...authorization.values)
      );
      await env.DB.batch([...statements, availabilityRevisionBump(env, authorization)]);
    } else {
      const currentSettings = await loadSettings(env);
      if (currentSettings.onlineOnlyPeriods.length >= 100) {
        return fail("You can save at most 100 online-only periods. Remove an older one first.", 409, request, env);
      }
      const nextPeriod = { id: stretchId, fromDate, toDate: untilDate, startMinute: 0, endMinute: 1440, ...(note ? { note } : {}) };
      const nextPeriods = [...currentSettings.onlineOnlyPeriods, nextPeriod];
      const guard = `COALESCE((SELECT value FROM settings WHERE key = 'online_only_revision'), '0') = ? AND (${authorization.sql})`;
      const values = [currentSettings.onlineOnlyRevision, ...authorization.values];
      const results = await env.DB.batch([
        env.DB.prepare(`INSERT INTO settings (key, value) SELECT 'online_only_periods', ? WHERE ${guard}
          ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(JSON.stringify(nextPeriods), ...values),
        env.DB.prepare(`INSERT INTO settings (key, value) SELECT 'availability_revision', '1' WHERE ${guard}
          ON CONFLICT(key) DO UPDATE SET value = CAST(settings.value AS INTEGER) + 1`).bind(...values),
        env.DB.prepare(`INSERT INTO settings (key, value) SELECT 'online_only_revision', '1' WHERE ${guard}
          ON CONFLICT(key) DO UPDATE SET value = CAST(settings.value AS INTEGER) + 1`).bind(...values)
      ]);
      if (!results[0].meta.changes) {
        await authorization.assert();
        return fail("Online-only periods have changed. Reload your schedule before saving again.", 409, request, env);
      }
    }

    const cancelled = [];
    const kept = [];
    if (clashAction === "cancel" && (clashRows ?? []).length) {
      const settings = await loadSettings(env);
      for (const clashRow of clashRows ?? []) {
        const outcome = await teacherCancelLesson(env, clashRow, cancellationMessage, authorization);
        if (outcome.row) {
          cancelled.push({ id: outcome.row.id, reference: outcome.row.reference, startsAt: outcome.row.starts_at });
          if (clashRow.payment_status !== RECORDED) {
            const lt = await env.DB.prepare("SELECT * FROM lesson_types WHERE id = ?").bind(clashRow.lesson_type_id).first();
            ctx.waitUntil(notify(env, { event: "cancelled", row: outcome.row, lessonType: lt, settings, manageUrl: "", byTeacher: true }));
          }
        } else {
          kept.push({ id: clashRow.id, reference: clashRow.reference, startsAt: clashRow.starts_at, reason: outcome.problem });
        }
      }
    } else if (clashAction === "keep") {
      for (const clashRow of clashRows ?? []) {
        kept.push({ id: clashRow.id, reference: clashRow.reference, startsAt: clashRow.starts_at });
      }
    }

    return json({
      ok: true,
      id: stretchId,
      from_date: fromDate,
      until_date: untilDate,
      kind,
      days: dates.length,
      note,
      clashCount: clashes.length,
      cancelled,
      kept
    }, 201, request, env);
  }

  const deleteStretchById = path.match(/^\/admin\/exceptions\/stretch\/([^/]+)$/);
  if (request.method === "DELETE" && (path === "/admin/exceptions/stretch" || deleteStretchById)) {
    const id = deleteStretchById
      ? decodeURIComponent(deleteStretchById[1])
      : String(url.searchParams.get("id") ?? adminBody.id ?? "").trim();
    const fromDate = String(url.searchParams.get("from_date") ?? adminBody.from_date ?? adminBody.fromDate ?? "").trim();
    const untilDate = String(url.searchParams.get("until_date") ?? adminBody.until_date ?? adminBody.untilDate ?? "").trim();
    const kind = String(url.searchParams.get("kind") ?? adminBody.kind ?? "").trim();

    if (id) {
      const removedStretch = await env.DB.prepare(
        `DELETE FROM availability_exceptions WHERE stretch_id = ? AND (${authorization.sql})`
      ).bind(id, ...authorization.values).run();
      if ((removedStretch?.meta?.changes ?? 0) > 0) {
        await availabilityRevisionBump(env, authorization).run();
        return json({ ok: true, deleted: removedStretch.meta.changes, id, kind: "closed" }, 200, request, env);
      }
      const settings = await loadSettings(env);
      const filtered = settings.onlineOnlyPeriods.filter((period) => period.id !== id);
      if (filtered.length !== settings.onlineOnlyPeriods.length) {
        const guard = `COALESCE((SELECT value FROM settings WHERE key = 'online_only_revision'), '0') = ? AND (${authorization.sql})`;
        const values = [settings.onlineOnlyRevision, ...authorization.values];
        const results = await env.DB.batch([
          env.DB.prepare(`INSERT INTO settings (key, value) SELECT 'online_only_periods', ? WHERE ${guard}
            ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(JSON.stringify(filtered), ...values),
          env.DB.prepare(`INSERT INTO settings (key, value) SELECT 'availability_revision', '1' WHERE ${guard}
            ON CONFLICT(key) DO UPDATE SET value = CAST(settings.value AS INTEGER) + 1`).bind(...values),
          env.DB.prepare(`INSERT INTO settings (key, value) SELECT 'online_only_revision', '1' WHERE ${guard}
            ON CONFLICT(key) DO UPDATE SET value = CAST(settings.value AS INTEGER) + 1`).bind(...values)
        ]);
        if (!results[0].meta.changes) {
          await authorization.assert();
          return fail("Online-only periods have changed. Reload and try again.", 409, request, env);
        }
        return json({ ok: true, deleted: 1, id, kind: "online_only" }, 200, request, env);
      }
      if (/^\d+$/.test(id)) {
        const removedRow = await env.DB.prepare(
          `DELETE FROM availability_exceptions WHERE id = ? AND (${authorization.sql})`
        ).bind(Number(id), ...authorization.values).run();
        if ((removedRow?.meta?.changes ?? 0) > 0) {
          await availabilityRevisionBump(env, authorization).run();
          return json({ ok: true, deleted: removedRow.meta.changes, id }, 200, request, env);
        }
      }
      await authorization.assert();
      return fail("That stretch couldn’t be found.", 404, request, env);
    }

    if (parseDateKey(fromDate) && parseDateKey(untilDate) && untilDate >= fromDate && (kind === "closed" || kind === "online_only")) {
      if (kind === "closed") {
        const wholeDay = "(start_minute IS NULL OR start_minute <= 0) AND (end_minute IS NULL OR end_minute >= 1440)";
        const removed = await env.DB.prepare(
          `DELETE FROM availability_exceptions WHERE weekday IS NULL AND kind = 'blocked' AND ${wholeDay}
             AND date BETWEEN ? AND ? AND (${authorization.sql})`
        ).bind(fromDate, untilDate, ...authorization.values).run();
        if (!(removed?.meta?.changes > 0)) {
          await authorization.assert();
          return fail("No matching closed stretch was found.", 404, request, env);
        }
        await availabilityRevisionBump(env, authorization).run();
        return json({ ok: true, deleted: removed.meta.changes, kind: "closed", from_date: fromDate, until_date: untilDate }, 200, request, env);
      }
      const settings = await loadSettings(env);
      const filtered = settings.onlineOnlyPeriods.filter((period) => !(period.fromDate === fromDate && period.toDate === untilDate));
      if (filtered.length === settings.onlineOnlyPeriods.length) return fail("No matching online-only stretch was found.", 404, request, env);
      const guard = `COALESCE((SELECT value FROM settings WHERE key = 'online_only_revision'), '0') = ? AND (${authorization.sql})`;
      const values = [settings.onlineOnlyRevision, ...authorization.values];
      const results = await env.DB.batch([
        env.DB.prepare(`INSERT INTO settings (key, value) SELECT 'online_only_periods', ? WHERE ${guard}
          ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(JSON.stringify(filtered), ...values),
        env.DB.prepare(`INSERT INTO settings (key, value) SELECT 'availability_revision', '1' WHERE ${guard}
          ON CONFLICT(key) DO UPDATE SET value = CAST(settings.value AS INTEGER) + 1`).bind(...values),
        env.DB.prepare(`INSERT INTO settings (key, value) SELECT 'online_only_revision', '1' WHERE ${guard}
          ON CONFLICT(key) DO UPDATE SET value = CAST(settings.value AS INTEGER) + 1`).bind(...values)
      ]);
      if (!results[0].meta.changes) {
        await authorization.assert();
        return fail("Online-only periods have changed. Reload and try again.", 409, request, env);
      }
      return json({ ok: true, deleted: settings.onlineOnlyPeriods.length - filtered.length, kind: "online_only", from_date: fromDate, until_date: untilDate }, 200, request, env);
    }

    return fail("Specify the stretch id or date range and kind to remove.", 400, request, env);
  }

  if (request.method === "GET" && path === "/admin/lesson-types") {
    const { results } = await env.DB.prepare(
      "SELECT id, slug, name, description, duration_minutes, price_cents, sort_order, active FROM lesson_types ORDER BY sort_order, id"
    ).all();
    return json({ lessonTypes: results ?? [] }, 200, request, env);
  }

  const adminLessonTypeById = path.match(/^\/admin\/lesson-types\/([^/]+)$/);
  if ((path === "/admin/lesson-types" && request.method === "POST") ||
      (adminLessonTypeById && (request.method === "PATCH" || request.method === "POST"))) {
    const items = adminLessonTypeById
      ? [{ ...adminBody, id: decodeURIComponent(adminLessonTypeById[1]) }]
      : Array.isArray(adminBody.lessonTypes)
        ? adminBody.lessonTypes
        : [adminBody];
    if (!items.length || items.length > 20) return fail("Provide between 1 and 20 lesson types to update.", 400, request, env);
    const { results: existingRows } = await env.DB.prepare(
      "SELECT id, slug, name, description, duration_minutes, price_cents, sort_order, active FROM lesson_types ORDER BY sort_order, id"
    ).all();
    const byId = new Map((existingRows ?? []).map((row) => [row.id, { ...row }]));
    const planned = [];
    for (const item of items) {
      if (!item || typeof item !== "object" || Array.isArray(item)) return fail("Invalid lesson type payload.", 400, request, env);
      const id = typeof item.id === "string" ? item.id.trim() : "";
      if (!id) return fail("Specify which lesson type to update.", 400, request, env);
      const current = byId.get(id);
      if (!current) return fail("That lesson type couldn’t be found.", 404, request, env);

      const nextName = item.name !== undefined ? cleanText(item.name, 80) : current.name;
      if (item.name !== undefined && (typeof item.name !== "string" || !nextName)) {
        return fail("Give the lesson type a name (1 to 80 characters).", 400, request, env);
      }
      const nextDescription = item.description !== undefined ? cleanText(item.description, 300) : current.description;
      if (item.description !== undefined && typeof item.description !== "string") {
        return fail("Write the lesson description as text.", 400, request, env);
      }
      const rawDuration = item.duration_minutes !== undefined ? item.duration_minutes : item.durationMinutes;
      let nextDuration = current.duration_minutes;
      if (rawDuration !== undefined) {
        if (typeof rawDuration !== "number" || !Number.isInteger(rawDuration) || rawDuration < 15 || rawDuration > 240 || rawDuration % 5 !== 0) {
          return fail("Lesson duration must be a multiple of 5 minutes between 15 and 240.", 400, request, env);
        }
        nextDuration = rawDuration;
      }
      const rawPrice = item.price_cents !== undefined ? item.price_cents : item.priceCents;
      let nextPrice = current.price_cents;
      if (rawPrice !== undefined) {
        if (typeof rawPrice !== "number" || !Number.isInteger(rawPrice) || rawPrice < 0 || rawPrice > 50000 || (rawPrice > 0 && rawPrice < 50)) {
          return fail(`Lesson price must be ${formatEuros(0)} or between ${formatEuros(50)} and ${formatEuros(50000)}.`, 400, request, env);
        }
        nextPrice = rawPrice;
      }
      let nextActive = current.active;
      if (item.active !== undefined) {
        if (typeof item.active !== "boolean" && item.active !== 0 && item.active !== 1) {
          return fail("Active must be true or false.", 400, request, env);
        }
        nextActive = item.active ? 1 : 0;
      }
      byId.set(id, { ...current, name: nextName, description: nextDescription, duration_minutes: nextDuration, price_cents: nextPrice, active: nextActive });
      planned.push({ id, name: nextName, description: nextDescription, duration_minutes: nextDuration, price_cents: nextPrice, active: nextActive });
    }
    if (![...byId.values()].some((row) => row.active === 1)) {
      return fail("Keep at least one active lesson type.", 409, request, env);
    }
    const statements = planned.map((entry) =>
      env.DB.prepare(
        `UPDATE lesson_types SET name = ?, description = ?, duration_minutes = ?, price_cents = ?, active = ?
         WHERE id = ? AND (${authorization.sql})`
      ).bind(entry.name, entry.description, entry.duration_minutes, entry.price_cents, entry.active, entry.id, ...authorization.values)
    );
    await env.DB.batch([...statements, availabilityRevisionBump(env, authorization)]);
    const { results: updatedList } = await env.DB.prepare(
      "SELECT id, slug, name, description, duration_minutes, price_cents, sort_order, active FROM lesson_types ORDER BY sort_order, id"
    ).all();
    const updated = adminLessonTypeById
      ? (updatedList ?? []).find((row) => row.id === planned[0].id)
      : undefined;
    return json({ ok: true, ...(updated ? { lessonType: updated } : {}), lessonTypes: updatedList ?? [] }, 200, request, env);
  }

  const formatAdminSettings = (settings) => ({
    minimum_notice_hours: settings.minimumNoticeHours,
    booking_horizon_days: settings.bookingHorizonDays,
    slot_interval_minutes: settings.slotIntervalMinutes,
    lesson_buffer_minutes: settings.lessonBufferMinutes,
    same_day_change_fee_cents: settings.sameDayChangeFeeCents,
    no_show_fee_cents: settings.noShowFeeCents,
    teacher_name: settings.teacherName,
    teacher_email: settings.teacherEmail,
    reply_to_email: settings.replyToEmail,
    contact_whatsapp: settings.contactWhatsapp,
    contact_email: settings.contactEmail,
    porto_address: settings.portoAddress,
    expressions_for_students: settings.expressionsForStudents,
    homework_on: settings.homeworkOn,
    teacher_notifications_enabled: settings.teacherNotificationsEnabled,
    morning_briefing_enabled: settings.morningBriefingEnabled,
    monday_digest_enabled: settings.mondayDigestEnabled,
    payment_mode: settings.paymentMode
  });

  if (request.method === "GET" && path === "/admin/settings") {
    const [settingsRes, typesRes] = await env.DB.batch([
      env.DB.prepare(SETTINGS_SQL),
      env.DB.prepare(
        "SELECT id, slug, name, description, duration_minutes, price_cents, sort_order, active FROM lesson_types ORDER BY sort_order, id"
      )
    ]);
    const settings = parseSettingsRows(env, settingsRes?.results);
    return json({ settings: formatAdminSettings(settings), lessonTypes: typesRes?.results ?? [] }, 200, request, env);
  }

  if (request.method === "POST" && path === "/admin/settings") {
    const body = adminBody;
    const incoming = body.settings !== undefined
      ? (body.settings && typeof body.settings === "object" && !Array.isArray(body.settings) ? body.settings : {})
      : body;
    const allowed = new Set([
      "minimum_notice_hours",
      "booking_horizon_days",
      "slot_interval_minutes",
      "lesson_buffer_minutes",
      "same_day_change_fee_cents",
      "no_show_fee_cents",
      "teacher_name",
      "teacher_email",
      "reply_to_email",
      "contact_whatsapp",
      "contact_email",
      "porto_address",
      "expressions_for_students",
      "homework_on",
      "teacher_notifications_enabled",
      "morning_briefing_enabled",
      "monday_digest_enabled"
    ]);
    // A zero or negative slot interval makes the availability loop never end,
    // so numbers are range-checked and addresses validated before they land.
    // New bookings snapshot notice_hours and agreed fee cents, so lifting the
    // upper caps applies only to future bookings and never increases terms on
    // already-consented ones.
    const ranges = {
      minimum_notice_hours: [0, 168],
      booking_horizon_days: [1, MAX_BOOKING_HORIZON_DAYS],
      slot_interval_minutes: [5, 240],
      lesson_buffer_minutes: [0, 120],
      same_day_change_fee_cents: [0, 10000],
      no_show_fee_cents: [0, 10000]
    };
    const emailKeys = new Set(["teacher_email", "reply_to_email", "contact_email"]);
    const boolKeys = new Set([
      "expressions_for_students",
      "homework_on",
      "teacher_notifications_enabled",
      "morning_briefing_enabled",
      "monday_digest_enabled"
    ]);
    const textLimits = {
      teacher_name: { max: 120, required: true },
      contact_whatsapp: { max: 40, required: false },
      porto_address: { max: 240, required: false }
    };
    const normalized = [];
    for (const [key, value] of Object.entries(incoming)) {
      if (!allowed.has(key)) continue;
      if (ranges[key]) {
        const [min, max] = ranges[key];
        if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
          return fail(`${key} must be a whole number from ${min} to ${max}.`, 400, request, env);
        }
        // Positive EUR card charges must meet Stripe's €0.50 minimum. Zero
        // deliberately disables the fee and never reaches the payment API.
        if ((key === "same_day_change_fee_cents" || key === "no_show_fee_cents") && value > 0 && value < 50) {
          return fail(`The ${key === "no_show_fee_cents" ? "no-show" : "change"} fee must be ${formatEuros(0)} or at least ${formatEuros(50)}.`, 400, request, env);
        }
        normalized.push([key, String(value)]);
      } else if (emailKeys.has(key)) {
        if (typeof value !== "string") return fail(`${key} must be an email address.`, 400, request, env);
        const trimmed = value.trim();
        if (trimmed !== "" && !isEmail(normaliseEmail(trimmed))) {
          return fail(`${key} must be an email address.`, 400, request, env);
        }
        normalized.push([key, trimmed ? normaliseEmail(trimmed) : ""]);
      } else if (boolKeys.has(key)) {
        if (typeof value !== "boolean") return fail(`${key} must be true or false.`, 400, request, env);
        normalized.push([key, value ? "1" : "0"]);
      } else if (textLimits[key]) {
        if (typeof value !== "string") return fail(`${key} must be text.`, 400, request, env);
        const cleaned = cleanText(value, textLimits[key].max);
        if (textLimits[key].required && !cleaned) return fail(`${key} cannot be empty.`, 400, request, env);
        normalized.push([key, cleaned]);
      }
    }
    const statements = normalized.map(([key, value]) =>
      env.DB.prepare(`INSERT INTO settings (key, value) SELECT ?, ? WHERE (${authorization.sql})
        ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(key, value, ...authorization.values)
    );
    if (statements.length) await env.DB.batch([...statements, availabilityRevisionBump(env, authorization)]);
    const freshSettings = await loadSettings(env);
    return json({ ok: true, updated: statements.length, settings: formatAdminSettings(freshSettings) }, 200, request, env);
  }

  return fail("Not found.", 404, request, env);
}

export default worker;
