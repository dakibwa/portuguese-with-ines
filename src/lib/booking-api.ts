import { HOME_CLOCK, TUTOR } from "@/lib/tutor";
import { forgetSession, readSession } from "@/lib/auth-api";
import { withBookingReadDeadline, type PrimedRead } from "@/lib/booking-read";
import { BOOKING_API_BASE_URL, BOOKING_TIME_ZONE, MAX_BOOKING_HORIZON_DAYS, formatMoney } from "@/lib/config";
import { BOOKING_REPLY_ERROR, isApiAmount, isApiInstant, isApiLesson, isApiRecord as isRecord, validBookingTerms } from "@/lib/api-response";
import { wallTimeToUtc } from "@/lib/wall-time";

export type LessonType = {
  id: string;
  slug: string;
  name: string;
  description: string;
  duration_minutes: number;
  price_cents: number;
};

export type Slot = { startAt: string; endAt: string };

export type BookingTerms = { minimumNoticeHours: number; sameDayFeeCents: number; noShowFeeCents: number };

export type AvailabilityResponse = {
  slotsByDate: Record<string, Slot[]>;
  timeZone: string;
  minimumNoticeHours: number;
  /** The late change fee; absent from an older Worker. */
  sameDayFeeCents?: number;
  /** The no-show fee; absent from an older Worker. */
  noShowFeeCents?: number;
  /** Older Workers omit the calendar window. */
  horizonDays?: number;
  /** Free time Inês keeps after every lesson; absent from an older Worker. */
  bufferMinutes?: number;
  /** Whether an online lesson's current time can only stay online. */
  currentSlotOnlineOnly?: boolean;
  lessonType: { id: string; name: string; durationMinutes: number; priceCents: number };
};

export type BookingStatus = "confirmed" | "cancelled" | "pending_payment";

export type Booking = {
  reference: string;
  status: BookingStatus;
  lessonType: { id: string; name: string; durationMinutes: number; priceCents: number };
  startAt: string;
  endAt: string;
  location: "online" | "porto";
  meetingUrl?: string | null;
  studentName: string;
  studentEmail: string;
  studentTimezone: string;
  notes: string;
  rescheduleCount: number;
  minimumNoticeHours?: number;
  sameDayFeeCents: number;
  sameDayFeeAutomatic?: boolean;
  /** Automatic-payment states appear once Stripe is on; older bookings say 'not_required'. */
  paymentStatus?: "not_required" | "pending" | "scheduled" | "processing" | "paid" | "payment_due" | "refunded" | "waived" | "disputed" | "dispute_lost" | "recorded" | "free";
  amountCents?: number | null;
  /** Inês added it herself; read from the lesson's own link. */
  addedByTeacher?: boolean;
  /** Inês has been paid for it by hand. */
  paidByHand?: boolean;
};

export type ManagedBooking = {
  paymentsDue?: { lesson: number | null; sameDayFee: number | null };
  recurring?: boolean;
  durationPrices?: Record<number, number>;
  booking: Booking;
  isPast: boolean;
  /** Inside the 14-hour window: moving or cancelling now costs the fee. */
  sameDayFeeApplies: boolean;
  sameDayFeeAutomatic?: boolean;
  /** An older paid lesson inside the 14-hour window: no moves, no cancellation, no refund. */
  changeLocked?: boolean;
  /** Cancelling now returns the money automatically. */
  refundOnCancel?: boolean;
  /** A lesson the student cancelled that can be booked again now, at this price. */
  canRebook?: boolean;
  rebookPriceCents?: number;
  /** How the lesson booked again would be paid. */
  rebookPayment?: "card" | "free" | "direct";
  /**
   * A lesson Inês added, paid to her directly, that a card can pay for from
   * here; `everyWeek` when its run can too, and `replacesCard` when the card
   * added would take the place of one the student has saved.
   */
  cardOffer?: { priceCents: number; everyWeek: boolean; replacesCard: boolean };
};

export type ExpressionOfTheWeek = {
  id: string;
  expression: string;
  meaningPt: string;
  meaningEn: string;
  literalEn: string;
};

export type LessonTypesResponse = {
  lessonTypes: LessonType[];
  paymentMode?: "off" | "prepay" | "postpay";
  /** True when students save a card and the lesson charges after it ends. */
  postpay: boolean;
  paymentReady?: boolean;
  /** Live booking policy & contact settings; absent from an older Worker. */
  minimumNoticeHours?: number;
  bookingHorizonDays?: number;
  slotIntervalMinutes?: number;
  lessonBufferMinutes?: number;
  sameDayFeeCents?: number;
  noShowFeeCents?: number;
  contactWhatsapp?: string;
  contactEmail?: string;
  portoAddress?: string;
  expressionsOpenToStudents?: boolean;
  expressionOfTheWeek?: ExpressionOfTheWeek | null;
};

export type WaitlistEntry = {
  id: string;
  lessonTypeId: string;
  preferredDays: number[];
  preferredWindow: "any" | "morning" | "afternoon" | "evening";
  mode: "any" | "online" | "porto";
  timezone: string;
  createdAt: string;
  expiresAt: string;
};

export class BookingApiError extends Error {
  status: number;
  review?: string;

  constructor(message: string, status: number, review?: string) {
    super(message);
    this.name = "BookingApiError";
    this.status = status;
    this.review = review;
  }
}

function unreadableReply(status = 502): never {
  throw new BookingApiError(BOOKING_REPLY_ERROR, status);
}

/**
 * `primed` is the same request already sent by the document, read here
 * exactly as a fresh one would be.
 */
async function request<T>(path: string, init?: RequestInit, primed?: Promise<Response>): Promise<T> {
  if (!BOOKING_API_BASE_URL) {
    throw new BookingApiError("Booking is not connected yet.", 503);
  }

  // Anything that changes a booking can free or take a time. A weekly run's
  // preview is sent as a POST but books nothing, so the times stay.
  if (init?.method && init.method !== "GET" && path !== SERIES_PREVIEW_PATH) forgetAvailability();

  let response: Response;
  try {
    response = await (primed ?? fetch(`${BOOKING_API_BASE_URL}${path}`, {
      ...init,
      headers: { Accept: "application/json", ...(init?.body ? { "Content-Type": "application/json" } : {}), ...init?.headers }
    }));
  } catch {
    // A network failure here is indistinguishable from the Worker being down,
    // and both mean the same thing to a student: use another way to reach her.
    throw new BookingApiError("We couldn’t reach the booking system. Please check your connection and try again.", 0);
  }

  const data: unknown = await response.json().catch(() => null);
  // A signed request refused as unauthorised means the session died elsewhere
  // (expired, revoked, signed out on another device). Forget it, so the page
  // offers sign-in instead of failing every step with "Please sign in".
  const authorization = new Headers(init?.headers).get("Authorization");
  if (response.status === 401 && authorization?.startsWith("Bearer ")) forgetSession(authorization.slice(7));
  if (!response.ok) {
    const error = isRecord(data) && typeof data.error === "string" ? data.error : "";
    const review = isRecord(data) && typeof data.review === "string" ? data.review : undefined;
    throw new BookingApiError(error || "Something went wrong. Please try again.", response.status, review);
  }

  if (!isRecord(data)) unreadableReply(response.status);
  return data as T;
}

declare global {
  interface Window {
    /** Set by the inline script on /book, before React exists. */
    __inesLessonTypes?: PrimedRead | null;
    /** The first calendar's free times, asked for by the same script. */
    __inesAvailability?: PrimedRead | null;
  }
}

function validateLessonTypes(data: LessonTypesResponse) {
  if (!isRecord(data) || typeof data.postpay !== "boolean" ||
    (data.paymentReady !== undefined && typeof data.paymentReady !== "boolean") ||
    (data.paymentMode !== undefined && !["off", "prepay", "postpay"].includes(data.paymentMode)) ||
    (data.paymentMode !== undefined && data.paymentReady !== false && data.postpay !== (data.paymentMode === "postpay")) ||
    !validBookingTerms(data) ||
    (data.bookingHorizonDays !== undefined && !isApiAmount(data.bookingHorizonDays)) ||
    (data.slotIntervalMinutes !== undefined && !isApiAmount(data.slotIntervalMinutes)) ||
    (data.lessonBufferMinutes !== undefined && !isApiAmount(data.lessonBufferMinutes)) ||
    (data.contactWhatsapp !== undefined && typeof data.contactWhatsapp !== "string") ||
    (data.contactEmail !== undefined && typeof data.contactEmail !== "string") ||
    (data.portoAddress !== undefined && typeof data.portoAddress !== "string") ||
    (data.expressionsOpenToStudents !== undefined && typeof data.expressionsOpenToStudents !== "boolean") ||
    (data.expressionOfTheWeek !== undefined && data.expressionOfTheWeek !== null && (
      !isRecord(data.expressionOfTheWeek) ||
      typeof data.expressionOfTheWeek.id !== "string" ||
      typeof data.expressionOfTheWeek.expression !== "string" ||
      typeof data.expressionOfTheWeek.meaningPt !== "string" ||
      typeof data.expressionOfTheWeek.meaningEn !== "string" ||
      typeof data.expressionOfTheWeek.literalEn !== "string"
    )) ||
    !Array.isArray(data.lessonTypes) || !data.lessonTypes.every((type) =>
    isRecord(type) && typeof type.id === "string" && typeof type.name === "string" &&
    typeof type.duration_minutes === "number" && Number.isFinite(type.duration_minutes) && type.duration_minutes > 0 &&
    typeof type.price_cents === "number" && Number.isFinite(type.price_cents) && type.price_cents >= 0
  )) unreadableReply();
  return data;
}

export function listLessonTypes() {
  // Use the request the document already started, if there was one. Cleared on
  // read so a later call goes to the network rather than replaying a stale list.
  const early = typeof window !== "undefined" ? window.__inesLessonTypes : null;
  if (early) window.__inesLessonTypes = null;
  return readCalendarData<LessonTypesResponse>("/lesson-types", "", early, "Checking lesson prices and payment terms took too long. Please try again.").then(validateLessonTypes);
}

// The deadline belongs to the shared read, independently of any calendar that
// stops listening. Keep it active until the body finishes downloading too.
async function readCalendarData<T>(path: string, session: string, early: PrimedRead | null | undefined, timeoutMessage: string) {
  return withBookingReadDeadline(early, async (signal) => {
    try {
      return await request<T>(path, {
        signal,
        headers: session ? { Authorization: `Bearer ${session}` } : undefined
      }, early?.response);
    } catch (error) {
      if (signal.aborted) throw new BookingApiError(timeoutMessage, 0);
      throw error;
    }
  });
}

/**
 * Free times for one lesson length. Moving a lesson names it — by its manage
 * token, or for a weekly run by the series and the student's session — so the
 * lesson being moved does not count as busy against itself, and a 17:00 lesson
 * can move to 17:30 or grow to 90 minutes in place.
 */
export function fetchAvailability(
  lessonType: string,
  from: string,
  to: string,
  signal?: AbortSignal,
  moving?: { manageToken?: string; seriesId?: string; session?: string; teacher?: boolean; location?: "online" | "porto" }
) {
  const { path, session, key } = availabilityRequest(lessonType, from, to, moving);
  const cached = availabilityCache.get(key);
  let entry = cached && Date.now() - cached.at < AVAILABILITY_REUSE_MS ? cached : null;
  if (!entry) {
    // The document's own request is used once, and only when it asked for
    // exactly this: the same lesson, dates and (lack of) session.
    const primed = typeof window !== "undefined" ? window.__inesAvailability : null;
    if (primed) window.__inesAvailability = null;
    const early = primed && !session && primed.url === `${BOOKING_API_BASE_URL}${path}` ? primed : null;
    const reply = readCalendarData<AvailabilityResponse>(path, session, early, "Checking free times took too long. Please try again.").then((data) => {
      const days = data.horizonDays;
      if (days !== undefined && (!Number.isInteger(days) || days < 1 || days > MAX_BOOKING_HORIZON_DAYS)) unreadableReply();
      if (!validBookingTerms(data)) unreadableReply();
      if (!isRecord(data.slotsByDate) || !Object.values(data.slotsByDate).every((slots) =>
        Array.isArray(slots) && slots.every((slot) =>
          isRecord(slot) && typeof slot.startAt === "string" && typeof slot.endAt === "string" &&
          Number.isFinite(Date.parse(slot.startAt)) && Date.parse(slot.endAt) > Date.parse(slot.startAt)
        )
      )) unreadableReply();
      return data;
    });
    const fresh: AvailabilityEntry = { at: Date.now(), reply };
    entry = fresh;
    availabilityCache.set(key, fresh);
    reply.then(
      (data) => { fresh.data = data; },
      () => { if (availabilityCache.get(key) === fresh) availabilityCache.delete(key); }
    );
  }
  if (!signal) return entry.reply;
  // A shared request is never aborted for everyone; this caller just stops
  // listening.
  const reply = entry.reply;
  return new Promise<AvailabilityResponse>((resolve, reject) => {
    const stop = () => reject(new DOMException("The request was aborted.", "AbortError"));
    if (signal.aborted) return stop();
    signal.addEventListener("abort", stop, { once: true });
    reply.then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
  });
}

/*
 * Free times asked for in the last minute are reused, so going from Your
 * lessons to Book, switching back to a lesson already looked at, or opening
 * Change on a lesson just viewed shows the calendar at once instead of
 * emptying it for a round trip. Booking still checks the time itself, and
 * anything sent to change a booking forgets them all.
 */
const AVAILABILITY_REUSE_MS = 60_000;
type AvailabilityEntry = { at: number; reply: Promise<AvailabilityResponse>; data?: AvailabilityResponse };
const availabilityCache = new Map<string, AvailabilityEntry>();

function availabilityRequest(
  lessonType: string,
  from: string,
  to: string,
  moving?: { manageToken?: string; seriesId?: string; session?: string; teacher?: boolean; location?: "online" | "porto" }
) {
  const query = new URLSearchParams({ lessonType, from, to });
  if (moving?.location === "porto") query.set("location", "porto");
  if (moving?.manageToken) query.set("manage", moving.manageToken);
  if (moving?.seriesId) query.set("series", moving.seriesId);
  // Signed in, the student's own unfinished card-setup hold is not shown as
  // busy to them: their next booking replaces it. Anyone else still sees it.
  const session = moving?.session || readSession();
  // Keep teacher slots behind the admin gate and in a separate cache entry.
  const path = `${moving?.teacher ? "/admin/lesson-availability" : "/availability"}?${query}`;
  return { path, session, key: `${session} ${path}` };
}

/** Free times already in hand for this request, or `null` without waiting. */
export function peekAvailability(
  lessonType: string,
  from: string,
  to: string,
  moving?: { manageToken?: string; seriesId?: string; session?: string; teacher?: boolean; location?: "online" | "porto" }
) {
  const entry = availabilityCache.get(availabilityRequest(lessonType, from, to, moving).key);
  return entry?.data && Date.now() - entry.at < AVAILABILITY_REUSE_MS ? entry.data : null;
}

export function forgetAvailability() {
  availabilityCache.clear();
}

/** A weekly run. `null` means it keeps going until the student stops it. */
export type RepeatChoice = 4 | 6 | 8 | null;

export type SeriesOutcome = {
  id: string;
  weeks: number | null;
  openEnded: boolean;
  /** Every lesson actually booked, first included. */
  booked: string[];
  /** Weeks that were already taken, and so left out. */
  skipped: string[];
};

export type SelectionOutcome = {
  booked: string[];
  skipped: string[];
  recurring: boolean;
  weeks: number | null;
  weeklyTimes: number;
};

const SERIES_PREVIEW_PATH = "/bookings/series/preview";

/**
 * What a repeat would book, before anything is booked. The student is shown the
 * weeks that are unavailable while they can still change their mind.
 */
export function previewSeries(
  session: string,
  payload: { lessonType: string; startAt: string; weeks: RepeatChoice; location?: "online" | "porto" }
) {
  return withBookingReadDeadline(null, (signal) => request<{
    weeks: number | null;
    openEnded: boolean;
    bookable: string[];
    skipped: string[];
  }>(SERIES_PREVIEW_PATH, {
    signal,
    method: "POST",
    ...(session ? { headers: { Authorization: `Bearer ${session}` } } : {}),
    body: JSON.stringify(payload)
  })).then((data) => {
    if (!Array.isArray(data.bookable) || !data.bookable.every(isApiInstant) ||
      !Array.isArray(data.skipped) || !data.skipped.every(isApiInstant)) unreadableReply();
    return data;
  });
}

/** Requires a signed-in student: identity comes from the session, not the form. */
export function createBooking(
  session: string,
  payload: {
    notes: string;
    lessonType: string;
    startAt: string;
    /** Individual dates, or up to two weekly anchors in the same Porto week. */
    startAts?: string[];
    location: "online" | "porto";
    timezone: string;
    /** Where the student lives, sent with every online booking: their receipts' VAT follows it. */
    residence?: string;
    /** Omitted entirely for a one-off lesson. */
    repeat?: RepeatChoice;
    /** Required whenever the saved-card, after-lesson payment mode is active. */
    paymentConsent?: boolean;
    expectedPriceCents?: number;
    expectedTerms: BookingTerms;
    /** The sorted instants the weekly preview included, across both times. */
    expectedStartAts?: string[];
  }
) {
  return request<{
    booking: Booking;
    // Present when a card still needs to be saved: hosted checkout answers with
    // a URL, embedded with a client secret. No money is taken in this step.
    checkoutUrl?: string;
    checkoutClientSecret?: string;
    manageUrl?: string;
    manageToken?: string;
    /** Present only when the lesson was booked as a repeating one. */
    series?: SeriesOutcome;
    selection?: SelectionOutcome;
  }>("/bookings", {
    method: "POST",
    headers: { Authorization: `Bearer ${session}` },
    body: JSON.stringify(payload)
  }).then((data) => {
    validateBookingReply(data);
    if ([data.checkoutClientSecret, data.checkoutUrl, data.manageUrl, data.manageToken].some((value) => value !== undefined && (typeof value !== "string" || !value)) ||
      (data.series !== undefined && (!validSelectionDates(data.series) || typeof data.series.id !== "string" || typeof data.series.openEnded !== "boolean")) ||
      (data.selection !== undefined && (!validSelectionDates(data.selection) || typeof data.selection.recurring !== "boolean" || !Number.isInteger(data.selection.weeklyTimes) || data.selection.weeklyTimes < 0))) unreadableReply();
    // Older Workers supplied only a management link. Use its token in this
    // workspace, so a booking reply never supplies a navigation destination.
    if (!data.manageToken && data.manageUrl) {
      try {
        const link = new URL(data.manageUrl, TUTOR.site.url);
        if (link.origin === new URL(TUTOR.site.url).origin || (typeof window !== "undefined" && link.origin === window.location.origin)) {
          data.manageToken = link.searchParams.get("manage") || link.searchParams.get("token") || undefined;
        }
      } catch { /* The lesson is booked and can still be opened under Your lessons. */ }
    }
    return data;
  });
}

function validateBookingReply<T extends { booking: Booking }>(data: T) {
  if (!isApiLesson(data.booking)) unreadableReply();
  return data;
}

function validSelectionDates(value: unknown) {
  return isRecord(value) && Array.isArray(value.booked) && value.booked.every(isApiInstant) &&
    Array.isArray(value.skipped) && value.skipped.every(isApiInstant) &&
    (value.weeks === null || (Number.isInteger(value.weeks) && Number(value.weeks) > 0));
}

function validateRates<T extends { rates: Record<number, number> }>(data: T) {
  if (!isRecord(data.rates) || !Object.values(data.rates).every((cents) =>
    typeof cents === "number" && Number.isFinite(cents) && cents >= 0
  )) unreadableReply();
  return data;
}

export function fetchRecurringRates(session: string) {
  return request<{ rates: Record<number, number> }>("/me/recurring-rates", {
    headers: { Authorization: `Bearer ${session}` }
  }).then(validateRates);
}

/**
 * Save a code from Inês under Edit details. The code identifies its lesson
 * length. An optional length remains supported for callers that validate one.
 * `saved` is the rate that code set.
 */
export function redeemRecurringRate(session: string, code: string, durationMinutes?: number) {
  return request<{ rates: Record<number, number>; saved?: { durationMinutes: number; cents: number } }>(
    "/me/recurring-rates",
    {
      method: "POST",
      headers: { Authorization: `Bearer ${session}` },
      body: JSON.stringify({ code, ...(durationMinutes === undefined ? {} : { durationMinutes }) })
    }
  ).then((data) => {
    validateRates(data);
    if (data.saved !== undefined && (!isRecord(data.saved) ||
      !Number.isInteger(data.saved.durationMinutes) || data.saved.durationMinutes <= 0 || !isApiAmount(data.saved.cents))) unreadableReply();
    return data;
  });
}

export function recoverBookingPayment(token: string, purpose: "lesson" | "same-day-fee") {
  return request<{ url: string }>(`/bookings/${encodeURIComponent(token)}/payment`, {
    method: "POST", body: JSON.stringify({ purpose })
  });
}

/**
 * Stop a repeating booking. By default the lessons already in the calendar are
 * kept. The explicit bulk-cancel route returns how many were cancelled,
 * kept inside the 14-hour window, and refunded.
 */
export function stopSeries(session: string, seriesId: string, cancelRemaining = false) {
  return request<{ ok: true; stopped: true; cancelled: number; kept: number; refunded: number; pendingRefunds?: number }>(
    `/series/${encodeURIComponent(seriesId)}/stop`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${session}` },
      body: JSON.stringify({ cancelRemaining })
    }
  ).then((data) => {
    if (data.ok !== true || data.stopped !== true ||
      [data.cancelled, data.kept, data.refunded].some((count) => !Number.isInteger(count) || count < 0) ||
      (data.pendingRefunds !== undefined && (!Number.isInteger(data.pendingRefunds) || data.pendingRefunds < 0 || data.pendingRefunds > data.kept))) unreadableReply();
    return data;
  });
}

/** Move every upcoming occurrence in an active weekly sequence together. */
export function rescheduleSeries(
  session: string,
  seriesId: string,
  startAt: string,
  lessonType?: string,
  location?: "online" | "porto",
  expectedPriceCents?: number,
  expectedMoving?: string[]
) {
  // `kept`: start times of lessons left where they were, inside the 14-hour window.
  return request<{ ok: true; moved: number; kept?: string[]; bookings: Booking[] }>(
    `/series/${encodeURIComponent(seriesId)}/reschedule`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${session}` },
      body: JSON.stringify({
        startAt,
        ...(expectedPriceCents === undefined ? {} : { expectedPriceCents }),
        ...(expectedMoving === undefined ? {} : { expectedMoving }),
        ...(lessonType ? { lessonType } : {}),
        ...(location ? { location } : {})
      })
    }
  ).then((data) => {
    if (data.ok !== true || !Number.isInteger(data.moved) || data.moved < 0 ||
      !Array.isArray(data.bookings) || !data.bookings.every(isApiLesson) ||
      (data.kept !== undefined && (!Array.isArray(data.kept) || !data.kept.every(isApiInstant)))) unreadableReply();
    return data;
  });
}

export function fetchBooking(token: string) {
  // This read also checks the fee before saving. A stalled read must release
  // the dialog. Never time out or repeat the write that follows it here.
  return readCalendarData<ManagedBooking>(
    `/bookings/${encodeURIComponent(token)}`, "", null, "Checking your lesson took too long. Please try again."
  ).then((data) => {
    validateBookingReply(data);
    if ([data.isPast, data.sameDayFeeApplies, data.recurring, data.sameDayFeeAutomatic, data.changeLocked, data.refundOnCancel, data.canRebook,
      data.booking.addedByTeacher, data.booking.paidByHand]
      .some((value) => value !== undefined && typeof value !== "boolean") ||
      (data.canRebook === true && (!isApiAmount(data.rebookPriceCents) || !["card", "free", "direct"].includes(data.rebookPayment ?? ""))) ||
      (data.cardOffer !== undefined && (!isRecord(data.cardOffer) || !isApiAmount(data.cardOffer.priceCents) ||
        data.cardOffer.priceCents <= 0 || typeof data.cardOffer.everyWeek !== "boolean" || typeof data.cardOffer.replacesCard !== "boolean")) ||
      (data.paymentsDue !== undefined && (!isRecord(data.paymentsDue) ||
        ![data.paymentsDue.lesson, data.paymentsDue.sameDayFee].every((amount) => amount === null || isApiAmount(amount)))) ||
      (data.durationPrices !== undefined && (!isRecord(data.durationPrices) || !Object.values(data.durationPrices).every(isApiAmount)))) unreadableReply();
    return data;
  });
}

function validateLessonChange<T extends { booking: Booking; sameDayFeeApplied: boolean }>(data: T) {
  validateBookingReply(data);
  if (typeof data.sameDayFeeApplied !== "boolean") unreadableReply();
  return data;
}

export function rescheduleBooking(
  token: string,
  startAt: string,
  lessonType?: string,
  location?: "online" | "porto",
  expectedPriceCents?: number,
  expectedLateFeeCents?: number
) {
  return request<{ booking: Booking; sameDayFeeApplied: boolean }>(
    `/bookings/${encodeURIComponent(token)}/reschedule`,
    {
      method: "POST",
      body: JSON.stringify({
        startAt,
        ...(expectedPriceCents === undefined ? {} : { expectedPriceCents }),
        ...(expectedLateFeeCents === undefined ? {} : { expectedLateFeeCents }),
        ...(lessonType ? { lessonType } : {}),
        ...(location ? { location } : {})
      })
    }
  ).then(validateLessonChange);
}

export function cancelBooking(token: string, expectedLateFeeCents?: number) {
  return request<{ booking: Booking; sameDayFeeApplied: boolean }>(
    `/bookings/${encodeURIComponent(token)}/cancel`,
    { method: "POST", body: JSON.stringify(expectedLateFeeCents === undefined ? {} : { expectedLateFeeCents }) }
  ).then(validateLessonChange);
}

/**
 * Book again a lesson the student cancelled, from its own link: a new lesson
 * at the same time and the price shown. The reply carries the new lesson's
 * manage token, and whether it was emailed.
 */
export function rebookBooking(token: string, expectedPriceCents: number, expectedTerms: BookingTerms) {
  return request<{ booking: Booking; manageToken: string; emailed: boolean }>(
    `/bookings/${encodeURIComponent(token)}/rebook`,
    { method: "POST", body: JSON.stringify({ expectedPriceCents, expectedTerms }) }
  ).then((data) => {
    validateBookingReply(data);
    if (typeof data.manageToken !== "string" || !data.manageToken || typeof data.emailed !== "boolean") unreadableReply();
    return data;
  });
}

/**
 * Pay by card from the lesson's own link (10 November 2026): Stripe's page to
 * add a card for this lesson or every week, at the price shown. The reply's
 * address is checked to be Stripe's before the browser is sent to it.
 */
export function startLessonCard(token: string, scope: "lesson" | "run", expectedPriceCents: number) {
  return request<{ url: string }>(
    `/bookings/${encodeURIComponent(token)}/card`,
    { method: "POST", body: JSON.stringify({ scope, expectedPriceCents }) }
  ).then((data) => {
    if (typeof data.url !== "string") unreadableReply();
    return { url: stripePaymentUrl(data.url) };
  });
}

/** Quiet waitlist: ask to be emailed when a matching slot opens. */
export function joinWaitlist(
  input: {
    lessonTypeId: string;
    preferredDays?: number[];
    preferredWindow?: "any" | "morning" | "afternoon" | "evening";
    mode?: "any" | "online" | "porto";
    timezone?: string;
    email?: string;
    name?: string;
  },
  session?: string,
) {
  return request<{ ok: true; entry: WaitlistEntry; unsubscribeToken: string }>("/waitlist", {
    method: "POST",
    ...(session ? { headers: { Authorization: `Bearer ${session}` } } : {}),
    body: JSON.stringify(input),
  }).then((data) => {
    if (data.ok !== true || !isRecord(data.entry) || typeof data.entry.id !== "string" || typeof data.unsubscribeToken !== "string") {
      unreadableReply();
    }
    return data;
  });
}

export function leaveWaitlist(entryId: string, options: { session?: string; token?: string } = {}) {
  const query = options.token ? `?token=${encodeURIComponent(options.token)}` : "";
  return request<{ ok: true; deleted: true; id: string }>(`/waitlist/${encodeURIComponent(entryId)}${query}`, {
    method: "DELETE",
    ...(options.session ? { headers: { Authorization: `Bearer ${options.session}` } } : {}),
  }).then((data) => {
    if (data.ok !== true) unreadableReply();
    return data;
  });
}

/** The student's own zone, so times can be shown in it alongside Porto time. */
export function browserTimeZone() {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || BOOKING_TIME_ZONE;
    // A device whose zone the browser cannot name reports "Etc/Unknown", which
    // no date can then be formatted in: the booking page threw as it drew and
    // showed nothing at all. Refused here, such a zone reads as Porto's clock.
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return zone;
  } catch {
    return BOOKING_TIME_ZONE;
  }
}

/**
 * Once a lesson is booked, its duration is more useful than repeating the
 * product name on every compact calendar row. Trials stay named because that
 * distinction matters; ordinary and longer lessons become “60 mins” or
 * “90 mins”.
 */
export function formatBookedLessonLabel(lessonType: {
  id: string;
  name: string;
  durationMinutes: number;
}) {
  return lessonType.id === "trial" ? lessonType.name : `${lessonType.durationMinutes} mins`;
}

export function portoDateKey(date: Date) {
  return dateKeyIn(date, BOOKING_TIME_ZONE);
}

/** The calendar date an instant falls on in a zone, as YYYY-MM-DD. */
export function dateKeyIn(date: Date, timeZone: string) {
  let formatter = dateKeyFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
    if (dateKeyFormatters.size >= 16) dateKeyFormatters.clear();
    dateKeyFormatters.set(timeZone, formatter);
  }
  return formatter.format(date);
}

// A loaded calendar formats hundreds of slots. Intl formatter construction is
// much more expensive than formatting another instant with the same settings.
// Keep the two display formats separate and bound the retained time zones.
const slotTimeFormatters = new Map<string, Intl.DateTimeFormat>();
const longDateFormatters = new Map<string, Intl.DateTimeFormat>();
const shortDayFormatters = new Map<string, Intl.DateTimeFormat>();
const dateKeyFormatters = new Map<string, Intl.DateTimeFormat>();

function displayFormatter(
  cache: Map<string, Intl.DateTimeFormat>,
  timeZone: string,
  options: Intl.DateTimeFormatOptions
) {
  let formatter = cache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-GB", { ...options, timeZone });
    if (cache.size >= 16) cache.clear();
    cache.set(timeZone, formatter);
  }
  return formatter;
}

export function addDaysToKey(key: string, days: number) {
  const [year, month, day] = key.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}-${String(
    shifted.getUTCDate()
  ).padStart(2, "0")}`;
}

export function portoWeekKey(startAt: string) {
  return weekKeyOf(portoDateKey(new Date(startAt)));
}

/** The Monday that starts a date's Monday–Sunday week. */
export function weekKeyOf(key: string) {
  const weekday = new Date(`${key}T12:00:00Z`).getUTCDay();
  return addDaysToKey(key, -((weekday + 6) % 7));
}

export function formatSlotTime(startAt: string, timeZone = BOOKING_TIME_ZONE) {
  return displayFormatter(slotTimeFormatters, timeZone, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(new Date(startAt));
}

/** A day in a few words, as it falls in a zone: "Tue 13 Oct". */
export function formatShortDay(value: string | Date, timeZone = BOOKING_TIME_ZONE) {
  return displayFormatter(shortDayFormatters, timeZone, {
    weekday: "short",
    day: "numeric",
    month: "short"
  }).format(typeof value === "string" ? new Date(value) : value);
}

/** A time with its clock named: "17:00 Porto time", "08:00 Los Angeles time". */
export function formatTimeIn(startAt: string, timeZone: string) {
  return `${formatSlotTime(startAt, timeZone)} ${timeZoneName(timeZone)}`;
}

/**
 * Free times grouped by the dates of the zone they are shown in. The Worker
 * groups them by Porto's dates; a student elsewhere sees each one on the day
 * it falls on for them.
 */
export function slotsByDateIn(slotsByDate: Record<string, Slot[]>, timeZone: string) {
  if (timeZone === BOOKING_TIME_ZONE) return slotsByDate;
  const grouped: Record<string, Slot[]> = {};
  for (const slots of Object.values(slotsByDate)) {
    for (const slot of slots) (grouped[dateKeyIn(new Date(slot.startAt), timeZone)] ??= []).push(slot);
  }
  for (const slots of Object.values(grouped)) slots.sort((a, b) => a.startAt.localeCompare(b.startAt));
  return grouped;
}

export function formatLongDate(value: string | Date, timeZone = BOOKING_TIME_ZONE) {
  return displayFormatter(longDateFormatters, timeZone, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric"
  }).format(typeof value === "string" ? new Date(value) : value);
}

let shortMonthFormatter: Intl.DateTimeFormat | undefined;

/**
 * Short month name, for the label that starts each calendar week and for the
 * 1st of a month that begins part-way through one.
 */
export function shortMonth(monthNumber: number, yearHint: string) {
  const [year] = yearHint.split("-").map(Number);
  shortMonthFormatter ??= new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" });
  return shortMonthFormatter.format(new Date(Date.UTC(year, monthNumber - 1, 1)));
}

/**
 * A Porto wall-clock date and time to the UTC instant it names.
 *
 * Two passes, as the Worker does it: the first guesses using the offset at the
 * naive timestamp, the second corrects using the offset actually in force at
 * that guess. Missing spring times are rejected; moving an existing lesson
 * keeps its original occurrence of autumn's repeated hour.
 */
export function portoTimeToUtc(dateKey: string, time: string, originalInstant?: string) {
  return wallTimeToUtc(dateKey, time, BOOKING_TIME_ZONE, originalInstant);
}

export function formatMoneyCents(cents: number) {
  return formatMoney(cents, "EUR");
}

/**
 * A lesson's price as the site says it: "Free" for a price Inês set to €0
 * (16 October 2026), never "€0".
 */
export function formatPriceCents(cents: number) {
  return cents === 0 ? "Free" : formatMoneyCents(cents);
}

/**
 * Payment links come from the API, so they are checked before the browser is
 * sent to one: only an https page on Stripe's own domain is followed.
 */
export function stripePaymentUrl(value: string) {
  let url: URL | null = null;
  try {
    url = new URL(value);
  } catch {
    url = null;
  }
  const onStripe = url !== null && (url.hostname === "stripe.com" || url.hostname.endsWith(".stripe.com"));
  if (!url || url.protocol !== "https:" || !onStripe || url.username || url.password) {
    throw new Error("The secure payment page couldn’t be opened. Please try again shortly.");
  }
  return url.href;
}

// Some browsers still report a few places by their old names.
const RENAMED_PLACES: Record<string, string> = {
  Calcutta: "Kolkata",
  Katmandu: "Kathmandu",
  Kiev: "Kyiv",
  Rangoon: "Yangon",
  Saigon: "Ho Chi Minh City"
};

/**
 * A clock named the way Porto's is: by its place ("London time", "New York
 * time"), taken from the zone's own name, with Porto's own zone always
 * "Porto time". A zone without a place, such as UTC or a bare offset, is
 * named by its offset instead.
 */
export function timeZoneName(zone: string) {
  if (zone === BOOKING_TIME_ZONE) return HOME_CLOCK;
  const place = zone.includes("/") && !zone.startsWith("Etc/") ? zone.slice(zone.lastIndexOf("/") + 1).replace(/_/g, " ") : "";
  if (place) return `${RENAMED_PLACES[place] ?? place} time`;
  try {
    const offset = new Intl.DateTimeFormat("en-GB", { timeZone: zone, timeZoneName: "shortOffset" })
      .formatToParts(new Date())
      .find((part) => part.type === "timeZoneName")?.value;
    if (offset) return offset === "GMT" ? "UTC" : offset;
  } catch {
    // An unknown zone keeps its name.
  }
  return zone;
}

/**
 * Whether a zone's clock reads differently from Porto's at any point in the
 * coming year. London's never does (its times are Porto's under another
 * name); Paris's always does; New York's does, but by a different amount for
 * a few weeks around each clock change.
 */
export function clockDiffersFromPorto(zone: string) {
  if (zone === BOOKING_TIME_ZONE) return false;
  const now = Date.now();
  for (let day = 0; day < 366; day += 15) {
    const instant = new Date(now + day * 86_400_000).toISOString();
    if (formatSlotTime(instant, zone) !== formatSlotTime(instant) || dateKeyIn(new Date(instant), zone) !== portoDateKey(new Date(instant))) return true;
  }
  return false;
}

export type DayCell = { key: string; day: number; month: number; isToday: boolean };
export type BookingWeek = { key: string; cells: DayCell[] };

/**
 * The bookable window as whole Monday-first weeks. An earlier lesson can
 * extend the first week shown without moving today or the end of the window.
 *
 * Deliberately not a calendar month. Late in a month a month grid is mostly
 * dates already gone — on the 28th, four fifths of the grid — and it hides the
 * start of the next month, which is exactly where the free time is. So each
 * week is labelled with the month it starts in, and a month that begins
 * part-way through a week marks its 1st.
 */
export function buildBookingWeeks(fromKey: string, horizonDays: number, earliestKey = fromKey): BookingWeek[] {
  const firstWeek = weekKeyOf(earliestKey < fromKey ? earliestKey : fromKey);
  const gridStart = Date.parse(`${firstWeek}T00:00:00Z`);
  const end = Date.parse(`${fromKey}T00:00:00Z`) + Math.max(horizonDays, 7) * 86400000;

  // These are calendar date keys, not instants in the visitor's time zone. A
  // behind-UTC browser would otherwise render midnight UTC as the previous
  // month (for example 1 October as 30 September).
  const weeks: BookingWeek[] = [];

  for (let start = gridStart; start <= end; start += 7 * 86400000) {
    const cells: DayCell[] = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(start + index * 86400000);
      const key = date.toISOString().slice(0, 10);
      return { key, day: date.getUTCDate(), month: date.getUTCMonth() + 1, isToday: key === fromKey };
    });

    weeks.push({ key: cells[0].key, cells });
  }

  return weeks;
}
