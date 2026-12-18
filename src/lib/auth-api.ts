"use client";

import { saveDraft } from "@/lib/booking-draft";

import { withBookingReadDeadline, type PrimedRead } from "@/lib/booking-read";
import { BOOKING_API_BASE_URL } from "@/lib/config";
import type { BookingStatus } from "@/lib/booking-api";
import { BOOKING_REPLY_ERROR, isApiLesson, isApiRecord, validBookingTerms } from "@/lib/api-response";

export type Student = {
  id: string;
  email: string;
  name: string;
  phone: string;
  /** Optional Portuguese tax number for receipts; empty when none was given. */
  nif?: string;
  /**
   * Where they usually live, as a country code (src/lib/countries.ts), which
   * the VAT on receipts for online lessons follows; empty until they say.
   * Absent from a Worker that can't save it.
   */
  residence?: string;
  /**
   * The splat the student wears beside their name (src/lib/student-marks.ts);
   * empty for their initial. Absent until the Worker can save one.
   */
  mark?: string;
  timezone: string;
  /** "teacher" unlocks the schedule page's admin tools. */
  role: "student" | "teacher";
  /** A teacher Inês has also added as a student: Your lessons opens for them too. */
  alsoStudent?: boolean;
  /** A card is saved at Stripe, from a booking or from the account. */
  hasCard?: boolean;
  /**
   * The card was saved from the account, so it pays for every lesson,
   * including those Inês adds. Absent until the Worker records it.
   */
  cardForAllLessons?: boolean;
};

export type MyBooking = {
  reference: string;
  status: BookingStatus;
  startAt: string;
  endAt: string;
  /** When the lesson was cancelled, independent of its scheduled date. */
  cancelledAt?: string | null;
  location: "online" | "porto";
  meetingUrl?: string | null;
  notes: string;
  lessonType: { id: string; name: string; durationMinutes: number; priceCents: number };
  isPast: boolean;
  sameDayFeeApplies: boolean;
  minimumNoticeHours?: number;
  sameDayFeeCents?: number;
  sameDayFeeAutomatic?: boolean;
  /** Only a legacy lesson already paid under the old policy is locked. */
  changeLocked?: boolean;
  /** The series notice rule at the last account read, including older terms. */
  seriesChangeLate?: boolean;
  paymentStatus?: "not_required" | "pending" | "scheduled" | "processing" | "paid" | "payment_due" | "refunded" | "waived" | "disputed" | "dispute_lost" | "recorded" | "free";
  /** Set when this lesson is one occurrence of a weekly series. */
  seriesId: string | null;
  /** Inês added it herself rather than the student booking it. */
  addedByTeacher?: boolean;
  /** Inês has been paid for it by hand, so no card is asked for it. */
  paidByHand?: boolean;
  /** A cancelled lesson still to come that can be booked again now. */
  canRebook?: boolean;
  manageToken: string;
};

/** An active weekly repeat, as /my-lessons needs to describe it. */
export type LessonSeries = {
  id: string;
  weekday: number;
  minuteOfDay: number;
  paused?: boolean;
  pausedAt?: string | null;
  pausedUntil?: string | null;
};

/** Most recent recurring weekday/time/length/place for one-tap "Book again". */
export type UsualSlot = {
  weekday: number;
  minuteOfDay: number;
  lessonTypeId: string;
  lessonName: string;
  durationMinutes: number;
  location: "online" | "porto";
  nextStartAt: string | null;
  nextEndAt: string | null;
  bookable: boolean;
};

export type StudentStatementLine = {
  id: string;
  bookingId: string;
  reference: string;
  lessonStartsAt: string;
  kind: "lesson" | "no-show" | "late-change-fee";
  label: string;
  place: "online" | "porto";
  method: "card" | "by hand";
  state: "paid" | "refunded" | "due";
  grossCents: number;
  refundedCents: number;
  netCents: number;
  vatCode?: string;
  vatReason?: string;
  vatNote?: string;
};

export type StudentStatement = {
  month: string;
  monthLabel: string;
  currency: string;
  tutor: {
    name: string;
    brand: string;
    email: string;
    whatsapp: string;
    address: string;
  };
  student: {
    id: string;
    name: string;
    email: string;
    nif: string;
    residence: string;
  };
  lines: StudentStatementLine[];
  totals: {
    grossCents: number;
    refundedCents: number;
    netPaidCents: number;
    dueCents: number;
    lessonCount: number;
  };
  generatedAt: string;
};

const SESSION_KEY = "ines-student-session";
// Outlives the session: a student with a booked lesson has signed in here.
const RETURNING_KEY = "ines-returning-student";
export const SESSION_CHANGE_EVENT = "ines:student-session-change";
// The account as last read, so Your lessons opens at once on a return visit
// while the page asks again (11 October 2026, at Dan's request: as near
// instant as it can be). It belongs to the session that read it, lasts a
// week at most and goes with signing out.
const ACCOUNT_KEY = "ines-account-snapshot";
const ACCOUNT_MAX_AGE_MS = 7 * 86_400_000;

export class SessionStorageError extends Error {
  constructor(message = "Your browser couldn’t save your sign-in. Allow site storage, then try signing in again.") {
    super(message);
    this.name = "SessionStorageError";
  }
}

/**
 * The session lives in localStorage rather than a cookie: the site and the
 * booking API are on different origins, so a cookie would have to be
 * SameSite=None and would be dropped by any browser blocking third-party
 * cookies. A bearer token sent explicitly avoids that entirely.
 */
export function readSession() {
  try {
    return window.localStorage.getItem(SESSION_KEY) ?? "";
  } catch {
    return "";
  }
}

export function storeSession(token: string, renewal?: { previousSession: string; studentId: string }) {
  try {
    window.localStorage.setItem(SESSION_KEY, token);
  } catch {
    // Every authenticated request reads this bearer from storage. Continuing
    // after a failed write would claim sign-in without any usable session.
    throw new SessionStorageError();
  }
  // A verified email change renews this account's token. Ordinary sign-ins
  // and storage events still replace the account and clear private views.
  window.dispatchEvent(new CustomEvent(SESSION_CHANGE_EVENT, { detail: renewal }));
}

export function clearSession() {
  const token = readSession();
  if (token) {
    void post("/auth/logout", {}, token).catch(() => {
      // Local sign-out still works offline. Server revocation needs a connection.
    });
  }
  try {
    saveDraft(null);
    window.localStorage.removeItem(SESSION_KEY);
    window.localStorage.removeItem(ACCOUNT_KEY);
    window.dispatchEvent(new Event(SESSION_CHANGE_EVENT));
  } catch {
    // Nothing to clear.
  }
}

/**
 * The server has already refused this session (expired, revoked, or signed out
 * elsewhere), so there is nothing to revoke: just forget it here and let the
 * page show itself signed out. A delayed refusal belongs only to the session
 * that requested it, never to a newer sign-in.
 */
export function forgetSession(expectedSession?: string) {
  try {
    const session = window.localStorage.getItem(SESSION_KEY);
    if (!session || (expectedSession !== undefined && session !== expectedSession)) return;
    saveDraft(null);
    window.localStorage.removeItem(SESSION_KEY);
    window.localStorage.removeItem(ACCOUNT_KEY);
    window.dispatchEvent(new Event(SESSION_CHANGE_EVENT));
  } catch {
    // Nothing stored.
  }
}

/**
 * Whether a student with a booked lesson has been signed in on this browser,
 * or anyone is now. Booking uses it only to choose what to offer first,
 * sign-in rather than a trial; it grants nothing, and a cleared browser simply
 * looks new again. Inês signing in, or an account made and never booked,
 * leaves a newcomer on the same browser their trial.
 */
export function rememberReturningStudent() {
  try {
    window.localStorage.setItem(RETURNING_KEY, "1");
  } catch {
    // Private browsing: the next visit simply looks new.
  }
}

export function isReturningDevice() {
  try {
    return Boolean(window.localStorage.getItem(RETURNING_KEY) || window.localStorage.getItem(SESSION_KEY));
  } catch {
    return false;
  }
}

/** For useSyncExternalStore: the session changed here or in another tab. */
export function subscribeToSession(onChange: (event: Event) => void) {
  window.addEventListener(SESSION_CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(SESSION_CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** A refusal from the account endpoints, keeping its status so a form can offer the next step. */
export class AuthApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
    this.name = "AuthApiError";
  }
}

async function post<T>(path: string, body: unknown, token?: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BOOKING_API_BASE_URL}${path}`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: JSON.stringify(body)
    });
  } catch {
    throw new Error("We couldn’t reach the booking system. Please check your connection and try again.");
  }

  const data: unknown = await response.json().catch(() => null);
  // Google rejects an invalid Google credential with 401; its optional site
  // bearer is separate proof for linking and has not been refused by that reply.
  if (response.status === 401 && token && path !== "/auth/google") forgetSession(token);
  if (!response.ok) {
    const error = isApiRecord(data) && typeof data.error === "string" ? data.error : "";
    throw new AuthApiError(error || "Something went wrong. Please try again.", response.status);
  }
  if (!isApiRecord(data)) throw new AuthApiError(BOOKING_REPLY_ERROR, response.status);
  return data as T;
}

function validStudent(value: unknown): value is Student {
  return isApiRecord(value) && typeof value.id === "string" && Boolean(value.id) &&
    typeof value.name === "string" && typeof value.email === "string" &&
    ["nif", "residence", "mark", "phone", "timezone"].every((field) => value[field] == null || typeof value[field] === "string") &&
    (value.role === undefined || value.role === "student" || value.role === "teacher");
}

function validateStudentReply<T extends { student: Student }>(data: T) {
  if (!validStudent(data.student)) throw new AuthApiError(BOOKING_REPLY_ERROR, 502);
  return data;
}

function validateSignInReply(data: { student: Student; session: string }) {
  validateStudentReply(data);
  if (typeof data.session !== "string" || !data.session) throw new AuthApiError(BOOKING_REPLY_ERROR, 502);
  return data;
}

export function register(input: {
  name: string;
  email: string;
  password: string;
  phone?: string;
  nif?: string;
  timezone?: string;
}) {
  return post<{ student: Student; session: string }>("/auth/register", input).then(validateSignInReply);
}

export function login(input: { email: string; password: string }) {
  return post<{ student: Student; session: string }>("/auth/login", input).then(validateSignInReply);
}

export function signInWithGoogle(credential: string, timezone: string) {
  return post<{ student: Student; session: string }>("/auth/google", { credential, timezone }, readSession() || undefined).then(validateSignInReply);
}

export function requestPasswordReset(email: string) {
  return post<{ ok: true }>("/auth/forgot", { email }).then((data) => {
    if (data.ok !== true) throw new AuthApiError(BOOKING_REPLY_ERROR, 502);
    return data;
  });
}

/** What is said once a sign-in link has been asked for, wherever it was asked. */
export const SIGN_IN_LINK_SENT = "If you have an account, a link is on its way.";

/** One-click sign-in by email, for an account that already exists. */
export function requestSignInLink(email: string) {
  return post<{ ok: true }>("/auth/email-link", { email }).then((data) => {
    if (data.ok !== true) throw new AuthApiError(BOOKING_REPLY_ERROR, 502);
    return data;
  });
}

export function confirmSignInLink(token: string) {
  return post<{ student: Student; session: string }>("/auth/email-link/confirm", { token }).then(validateSignInReply);
}

/**
 * Stripe's page for saving a card to the account. Asking for it is the
 * student's agreement, given beside the terms it shows.
 */
export type CardBooking = { id: string; reference: string; startAt: string; endAt: string; amountCents: number };

/**
 * The lessons a payment approval link names, as they stand now: one, or
 * several Inês ticked (2 November 2026). Any she has since marked paid or
 * cancelled are left out, so the student agrees only to what is shown.
 */
export function previewCardBooking(token: string, bookingIds: string[]) {
  return post<{ bookings: CardBooking[]; savedCardKey: string; sameDayFeeCents: number; noShowFeeCents?: number; minimumNoticeHours: number }>("/me/card/preview", { bookingIds }, token).then(data => {
    const bookings = data.bookings;
    if (typeof data.savedCardKey !== "string" || !Array.isArray(bookings) || !bookings.length ||
        !bookings.every(booking => booking && bookingIds.includes(booking.id) && typeof booking.reference === "string" &&
          Number.isFinite(Date.parse(booking.startAt)) && Number.isFinite(Date.parse(booking.endAt)) &&
          Number.isSafeInteger(booking.amountCents) && booking.amountCents > 0) ||
        !Number.isFinite(data.sameDayFeeCents) ||
        (data.noShowFeeCents !== undefined && (!Number.isFinite(data.noShowFeeCents) || data.noShowFeeCents < 0)) ||
        !Number.isFinite(data.minimumNoticeHours)) {
      throw new AuthApiError(BOOKING_REPLY_ERROR, 502);
    }
    return data;
  });
}

/**
 * The checkout address is checked to be Stripe's where the browser is sent
 * to it (stripePaymentUrl, in CardOnFile), as every payment page's is. Not
 * here: every page loads this module, and importing booking-api into it would
 * bring that along too.
 */
export function openCardPage(token: string, bookings: CardBooking[] = [], savedCardKey?: string) {
  return post<{ checkoutUrl?: string; authorised?: boolean }>("/me/card", {
    consent: true, ...(bookings.length ? { bookings, bookingConsent: true } : {}), ...(savedCardKey ? { savedCardKey } : {})
  }, token).then((data) => {
    if (data.authorised === true) return { authorised: true as const };
    if (typeof data.checkoutUrl !== "string") throw new AuthApiError(BOOKING_REPLY_ERROR, 502);
    return { checkoutUrl: data.checkoutUrl };
  });
}

/** Takes back the card's standing agreement; lessons Inês added go back to being paid by hand. */
export function removeStudentCard(token: string) {
  return post<{ student: Student }>("/me/card/remove", {}, token).then(validateStudentReply);
}

export function resetPassword(token: string, password: string) {
  return post<{ student: Student; session: string }>("/auth/reset", { token, password }).then(validateSignInReply);
}

export function updateProfile(token: string, input: { name?: string; phone?: string; nif?: string; residence?: string; mark?: string; timezone?: string }) {
  return post<{ student: Student }>("/me", input, token).then(validateStudentReply);
}

/**
 * Ask to change the address you sign in with. Nothing changes until the new
 * address confirms, so the answer is the same whether or not it is already in
 * use — otherwise this would be a way to test who has an account.
 */
export function requestEmailChange(token: string, email: string) {
  return post<{ ok: true; pending: string }>("/me/email", { email }, token).then((data) => {
    if (data.ok !== true || typeof data.pending !== "string" || !data.pending) throw new AuthApiError(BOOKING_REPLY_ERROR, 502);
    return data;
  });
}

/** Apply a change the new address has proved, using the token from its email. */
export async function confirmEmailChange(token: string, changeToken: string) {
  const result = await post<{ student: Student; session?: string }>("/me/email/confirm", { token: changeToken }, token).then(validateStudentReply);
  if (result.session !== undefined && (typeof result.session !== "string" || !result.session)) throw new AuthApiError(BOOKING_REPLY_ERROR, 502);
  if (readSession() !== token) throw new AuthApiError("Your account changed while confirming this email. Please check your account.", 409);
  if (result.session) {
    try {
      storeSession(result.session, { previousSession: token, studentId: result.student.id });
    } catch (caught) {
      if (!(caught instanceof SessionStorageError)) throw caught;
      throw new SessionStorageError("Your email was changed, but your browser couldn’t save your sign-in. Allow site storage, then sign in with your new email.");
    }
  }
  return result;
}

declare global {
  interface Window {
    /** The account, asked for by /book's inline script for the stored session. */
    __inesMe?: (PrimedRead & { token: string }) | null;
  }
}

export type Account = {
  student: Student;
  bookings: MyBooking[];
  series?: LessonSeries[];
  usualSlot?: UsualSlot | null;
  calendarFeedToken?: string | null;
  calendarFeedUrl?: string | null;
  sameDayFeeCents: number;
  /** No-show fee; absent from an older Worker. */
  noShowFeeCents?: number;
  /** Hours' notice for a free change; absent from an older Worker. */
  minimumNoticeHours?: number;
  /** Whether a card can be saved from the account just now. */
  cardsAccepted?: boolean;
  /** Lessons Inês added that they have had and a card can still pay for, oldest first; absent means none. */
  outstandingLessons?: string[];
  /** The card they saved, to agree with and not enter again; empty or absent with none. */
  savedCardKey?: string;
  /** The country their connection is in, offered first when they say where they live; empty when unknown. */
  connectionCountry?: string;
};

function isAccount(data: unknown): data is Account {
  return isApiRecord(data) && validBookingTerms(data) && validStudent(data.student) && Array.isArray(data.bookings) && data.bookings.every(isApiLesson) &&
    (data.series === undefined || (Array.isArray(data.series) && data.series.every((series) =>
      isApiRecord(series) && typeof series.id === "string" && Boolean(series.id)
    ))) &&
    (data.outstandingLessons === undefined || (Array.isArray(data.outstandingLessons) && data.outstandingLessons.every((id) => typeof id === "string" && Boolean(id)))) &&
    (data.savedCardKey === undefined || typeof data.savedCardKey === "string") &&
    (data.connectionCountry === undefined || typeof data.connectionCountry === "string");
}

/** The account this session last read here, if it is recent enough to show while asking again. */
export function rememberedAccount(token: string): Account | null {
  if (!token) return null;
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(ACCOUNT_KEY) ?? "null");
    if (!isApiRecord(saved) || saved.token !== token || typeof saved.savedAt !== "number" ||
      Date.now() - saved.savedAt > ACCOUNT_MAX_AGE_MS || !isAccount(saved.data)) return null;
    return saved.data;
  } catch {
    return null;
  }
}

function rememberAccount(token: string, data: Account) {
  try {
    // Only while that session is still the one signed in.
    if (window.localStorage.getItem(SESSION_KEY) !== token) return;
    window.localStorage.setItem(ACCOUNT_KEY, JSON.stringify({ token, savedAt: Date.now(), data }));
  } catch {
    // Storage full or blocked: the page simply asks each time.
  }
}

export async function fetchMe(token: string) {
  // The document's request is used once, and only for the session it was
  // sent with; any later read asks again.
  const primed = typeof window !== "undefined" ? window.__inesMe : null;
  if (primed) window.__inesMe = null;
  const early = primed?.token === token ? primed : null;
  const { response, data } = await withBookingReadDeadline(early, async (signal) => {
    try {
      const response = await (early?.response ?? fetch(`${BOOKING_API_BASE_URL}/me`, {
        headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
        signal
      }));
      const data: unknown = await response.json().catch(() => null);
      if (signal.aborted) throw signal.reason;
      return { response, data };
    } catch {
      throw new Error("We couldn’t reach the booking system. Please check your connection and try again.");
    }
  });

  // An expired or tampered session is not an error to show — it just means
  // signing in again.
  if (response.status === 401) {
    forgetSession(token);
    return null;
  }
  if (!response.ok) {
    const error = isApiRecord(data) && typeof data.error === "string" ? data.error : "";
    throw new AuthApiError(error || "We couldn’t load your lessons.", response.status);
  }
  if (!isAccount(data)) throw new AuthApiError(BOOKING_REPLY_ERROR, response.status);
  rememberAccount(token, data);
  return data;
}

/** Subscribable rotatable calendar feed for a signed-in student. */
async function studentAuthed<T>(token: string, path: string, method: "GET" | "POST" | "DELETE"): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BOOKING_API_BASE_URL}${path}`, {
      method,
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
        ...(method === "POST" ? { "Content-Type": "application/json" } : {}),
      },
      ...(method === "POST" ? { body: "{}" } : {}),
    });
  } catch {
    throw new Error("We couldn’t reach the booking system. Please check your connection and try again.");
  }
  const data: unknown = await response.json().catch(() => null);
  if (response.status === 401) forgetSession(token);
  if (!response.ok) {
    const error = isApiRecord(data) && typeof data.error === "string" ? data.error : "";
    throw new AuthApiError(error || "Something went wrong. Please try again.", response.status);
  }
  if (!isApiRecord(data)) throw new AuthApiError(BOOKING_REPLY_ERROR, response.status);
  return data as T;
}

export function fetchCalendarFeed(token: string) {
  return studentAuthed<{ token: string | null; url: string | null }>(token, "/student/calendar-feed", "GET");
}

export function rotateCalendarFeed(token: string) {
  return studentAuthed<{ ok: true; token: string; url: string }>(token, "/student/calendar-feed/rotate", "POST");
}

export function revokeCalendarFeed(token: string) {
  return studentAuthed<{ ok: true; token: null; url: null }>(token, "/student/calendar-feed", "DELETE");
}

/** Printable monthly statement JSON and HTML for a signed-in student. */
export function fetchStudentStatement(token: string, month: string) {
  return studentAuthed<StudentStatement>(token, `/student/statement?month=${encodeURIComponent(month)}`, "GET").then((data) => {
    if (typeof data.month !== "string" || !Array.isArray(data.lines) || !isApiRecord(data.totals)) {
      throw new AuthApiError(BOOKING_REPLY_ERROR, 502);
    }
    return data;
  });
}

export async function fetchStudentStatementHtml(token: string, month: string) {
  let response: Response;
  try {
    response = await fetch(`${BOOKING_API_BASE_URL}/student/statement?month=${encodeURIComponent(month)}&format=html`, {
      headers: { Accept: "text/html", Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new Error("We couldn’t reach the booking system. Please check your connection and try again.");
  }
  if (response.status === 401) forgetSession(token);
  if (!response.ok) throw new AuthApiError("The printable statement couldn’t be loaded. Please try again.", response.status);
  return await response.text();
}
