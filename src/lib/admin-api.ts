import { BOOKING_API_BASE_URL } from "@/lib/config";
import { forgetSession } from "@/lib/auth-api";
import { BOOKING_REPLY_ERROR, isApiInstant, isApiRecord } from "@/lib/api-response";
import { isExpression, type Expression, type ExpressionInput } from "@/lib/expressions";
import { readPaintings } from "@/lib/idiom-painting";

export type AdminStudent = {
  id: string;
  name: string;
  /** Empty when she set them up from a name alone and has not given one yet; the Worker never sends its stand-in. */
  email: string;
  phone: string;
  /** Nine digits for their receipts; empty for consumidor final. */
  nif?: string;
  /** Where they live, as a country code, for their receipts' VAT; empty until said (treated as Portugal). */
  residence?: string;
  /** The splat they chose for their account; empty for their initial. */
  mark?: string;
  /** Has ever signed in, or set a password or Google sign-in. */
  signedIn?: boolean;
  /** Set up by her and not emailed yet: the site sends them nothing until she sends their welcome. */
  awaitingWelcome?: boolean;
  hasCard?: boolean;
  /** Has at least one confirmed lesson, including lessons already had. */
  hasLessons?: boolean;
  /** Completed past lessons taught (excluding no-shows and cancellations). */
  lessonsTaught?: number;
  /** Total taught minutes across completed past lessons. */
  minutesTaught?: number;
  /** A card saved from their account, which pays for the lessons she adds. */
  cardForAllLessons?: boolean;
  nextLessonAt?: string | null;
  upcoming?: number;
  /** Lessons to come that are still paid to her by hand. */
  unpaidUpcoming?: number;
  /** Lessons she added that have begun, not on a card and not ticked paid by hand: what a payment link could still ask for. */
  unpaidPast?: number;
  unpaidPastCents?: number;
  /** When their newest unspent sign-in link (welcome, invite or payment link) was made. */
  invitedAt?: string | null;
  /** Active weekly slots. */
  weekly?: number;
  /** Paused weekly slots. */
  pausedWeekly?: number;
  /** She marked them dormant and they have had no lesson since (migration 0036). */
  dormant?: boolean;
  /** When her come-back email last went to them. */
  dormantEmailedAt?: string | null;
  /** When they opted out of dormant come-back emails (RFC 8058). */
  dormantUnsubscribedAt?: string | null;
  /** What they pay per lesson length, in cents, a 90-minute price derived from their 60 included; a missing length is the standard price. */
  prices?: Partial<Record<60 | 90, number>>;
  /** The prices set for them (by her or a code), which is what she edits. */
  ownPrices?: Partial<Record<60 | 90, number>>;
  homeworkToReview?: { bookingId: string; submittedAt: string }[];
  /** Saved-card charges that were declined and are still to pay; the student has a secure payment link. */
  cardDeclined?: { bookingId: string; reference: string; startsAt: string; amountCents: number | null; part: "lesson" | "no-show" | "fee" }[];
};

/** A length mapped to cents, or to null for the standard price again. */
export type StudentPrices = Partial<Record<60 | 90, number | null>>;

export type AvailabilityRule = {
  id: number;
  weekday: number;
  start_minute: number;
  last_start_minute: number;
  active?: number;
};
export type WeeklyRule = { weekday: number; startMinute: number; lastStartMinute: number };
export type AvailabilityException = {
  /** Exact finishing minute for extra hours. Older replies provide the last grid start. */
  finish_minute?: number | null;
  id: number;
  /** Null for a block that repeats every week on `weekday`, such as lunch. */
  date: string | null;
  kind: "blocked" | "extra";
  note: string;
  start_minute?: number | null;
  end_minute?: number | null;
  weekday?: number | null;
};
export type OnlineOnlyPeriod = {
  id: string;
  fromDate: string;
  toDate: string;
  startMinute: number;
  endMinute: number;
  note?: string;
};
export type AdminStretch = {
  id: string;
  kind: "closed" | "online_only";
  from_date: string;
  until_date: string;
  days: number;
  note: string;
  createdAt?: string;
  startMinute?: number;
  endMinute?: number;
};
export type StretchClash = {
  id: string;
  reference: string;
  studentId: string | null;
  studentName: string;
  studentEmail: string;
  lessonTypeId: string;
  lessonName: string;
  startsAt: string;
  endsAt: string;
  location: "online" | "porto";
  paymentStatus: string;
  amountCents: number | null;
};
export type AdminLessonType = {
  id: string;
  slug: string;
  name: string;
  description: string;
  duration_minutes: number;
  price_cents: number;
  sort_order: number;
  active: number;
};
export type AdminSettings = {
  minimum_notice_hours: number;
  booking_horizon_days: number;
  slot_interval_minutes: number;
  lesson_buffer_minutes: number;
  same_day_change_fee_cents: number;
  no_show_fee_cents: number;
  teacher_name: string;
  teacher_email: string;
  reply_to_email: string;
  contact_whatsapp: string;
  contact_email: string;
  porto_address: string;
  expressions_for_students: boolean;
  homework_on: boolean;
  teacher_notifications_enabled: boolean;
  morning_briefing_enabled: boolean;
  monday_digest_enabled: boolean;
  payment_mode: string;
};
export type TeacherSnippet = {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  updatedAt: string;
};
export type AdminWaitlistEntry = {
  id: string;
  studentId: string | null;
  email: string;
  name: string;
  lessonTypeId: string;
  lessonName: string;
  preferredDays: number[];
  preferredWindow: "any" | "morning" | "afternoon" | "evening";
  mode: "any" | "online" | "porto";
  timezone: string;
  createdAt: string;
  expiresAt: string;
};
export type MonthlyStatementLine = {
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
export type MonthlyStatement = {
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
  lines: MonthlyStatementLine[];
  totals: {
    grossCents: number;
    refundedCents: number;
    netPaidCents: number;
    dueCents: number;
    lessonCount: number;
  };
  generatedAt: string;
};
export type AdminBooking = {
  id: string;
  student_id?: string | null;
  reference: string;
  /** The lesson type, so a trial can keep its name where others show their length. */
  lesson_type_id?: string;
  lesson_name: string;
  student_name: string;
  student_email: string;
  student_phone: string;
  /** The student's NIF for their receipt; empty when none was given. */
  student_nif?: string;
  /** The splat the student chose to wear beside their name; empty for none. */
  student_mark?: string;
  /** Their student is set up but not welcomed yet, so no email reaches them. */
  student_awaiting_welcome?: number;
  /** 1 once their student has ever signed in. */
  student_signed_in?: number;
  starts_at: string;
  ends_at: string;
  status: "confirmed" | "cancelled";
  location: "online" | "porto";
  meeting_url?: string | null;
  notes: string;
  cancelled_by?: string | null;
  cancellation_message?: string | null;
  same_day_change: number;
  same_day_fee_status:
    | "not_required"
    | "scheduled"
    | "processing"
    | "paid"
    | "payment_due"
    | "refunded"
    | "waived"
    | "disputed"
    | "dispute_lost";
  reschedule_count: number;
  payment_status:
    | "not_required"
    | "pending"
    | "scheduled"
    | "processing"
    | "paid"
    | "payment_due"
    | "refunded"
    | "waived"
    | "disputed"
    | "dispute_lost"
    /** A lesson she recorded after it happened: for the record only. */
    | "recorded"
    /** A lesson at a price she set to €0: never charged, chased or receipted. */
    | "free";
  attendance_status: "expected" | "no_show";
  /** 1 when Inês added it herself (migration 0023). */
  added_by_teacher?: number;
  /** The lesson's own price, as booked. */
  amount_cents?: number | null;
  /** Amount actually charged to the card, in cents. */
  charged_cents?: number | null;
  /** Amount already refunded from the lesson charge, in cents. */
  refunded_cents?: number | null;
  /** Late-change fee amount, in cents. */
  same_day_fee_cents?: number | null;
  agreed_no_show_fee_cents?: number | null;
  /** Amount already refunded from the late-change fee, in cents. */
  same_day_fee_refunded_cents?: number | null;
  stripe_payment_intent?: string | null;
  same_day_fee_payment_intent?: string | null;
  /** Private per-lesson teacher note (prep or recap), never exposed to students. */
  teacher_note?: string;
  waived_at?: string | null;
  same_day_fee_waived_at?: string | null;
  no_show_undone_at?: string | null;
  /** "paid-by-hand" once she has ticked it Already paid; otherwise the payment agreement it carries. */
  payment_consent_version?: string | null;
  /** Set once its card charge has begun; it can no longer be ticked paid. */
  charge_started_at?: string | null;
  charge_request?: string | null;
  /** 1 when no confirmed lesson of the student's comes before this one. */
  first_lesson?: number;
  /** When the student last changed the lesson themselves; empty after she moves it (migration 0028). */
  student_changed_at?: string | null;
  /** Where the lesson was before its last move. */
  previous_starts_at?: string | null;
  cancelled_at?: string | null;
  /** The weekly run this lesson belongs to. */
  series_id?: string | null;
};

/**
 * A payment or refund Stripe never confirmed, or a refund it failed, for Inês
 * to check in Stripe.
 * Only the id and reference are required; an older Worker sends nothing else.
 */
export type PaymentReview = {
  id: string;
  reference: string;
  student_name?: string;
  starts_at?: string;
  payment_status?: string;
  same_day_fee_status?: string;
  stripe_payment_intent?: string | null;
  same_day_fee_payment_intent?: string | null;
};

/**
 * A lesson Inês added herself, for a booking arranged elsewhere, rather than
 * one a student booked on the site. The booking system records it outright
 * (migration 0023), so it stays hers for how it is paid once the student's
 * card pays for it; whether it still reads `Added by you` is `shownAsAdded`.
 */
export function addedByTeacher(booking: Pick<AdminBooking, "added_by_teacher">) {
  return Boolean(booking.added_by_teacher);
}

export class AdminApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "AdminApiError";
    this.status = status;
  }
}

async function adminRequest<T>(
  token: string,
  path: string,
  init?: RequestInit,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BOOKING_API_BASE_URL}${path}`, {
      ...init,
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
      },
    });
  } catch {
    // The browser's own "Failed to fetch" says nothing useful to Inês.
    throw new Error("We couldn’t reach the booking system. Please check your connection and try again.");
  }

  const data: unknown = await response.json().catch(() => null);
  if (response.status === 401) forgetSession(token);
  if (!response.ok) {
    const error = isApiRecord(data) && typeof data.error === "string" ? data.error : "";
    throw new AdminApiError(
      error || (response.status === 401
        ? "Your sign-in has ended. Please sign in again."
        : `Something went wrong on our side (${response.status}). Please try again in a moment.`),
      response.status,
    );
  }
  if (!isApiRecord(data)) throw new Error(BOOKING_REPLY_ERROR);
  return data as T;
}

export function fetchSchedule(token: string) {
  return adminRequest<{
    rules: AvailabilityRule[];
    exceptions: AvailabilityException[];
    settings?: { slotIntervalMinutes: number; onlineOnlyPeriods?: OnlineOnlyPeriod[]; onlineOnlyRevision?: string };
  }>(token, "/admin/availability").then((data) => {
    if (!Array.isArray(data.rules) || !data.rules.every((row) =>
      isApiRecord(row) && Number.isInteger(row.weekday) && Number(row.weekday) >= 0 && Number(row.weekday) <= 6 &&
      Number.isInteger(row.start_minute) && Number.isInteger(row.last_start_minute) &&
      Number(row.start_minute) >= 0 && Number(row.last_start_minute) <= 1440 && Number(row.start_minute) <= Number(row.last_start_minute)
    ) || !Array.isArray(data.exceptions) || !data.exceptions.every(validException)) throw new Error(BOOKING_REPLY_ERROR);
    if (data.settings?.onlineOnlyPeriods !== undefined && !validOnlineOnlyPeriods(data.settings.onlineOnlyPeriods)) throw new Error(BOOKING_REPLY_ERROR);
    return data;
  });
}

/** Whoever follows her lessons being read afresh: a student's open card reads theirs again. */
const bookingsReloaded = new Set<() => void>();

/** Called after each read of her lessons (not one student's); returns the way to stop. */
export function onBookingsReloaded(listener: () => void) {
  bookingsReloaded.add(listener);
  return () => { bookingsReloaded.delete(listener); };
}

/** Her lessons from `from`, or only `studentId`'s, for their card's history. */
export function fetchBookings(token: string, from?: string, studentId?: string) {
  const query = new URLSearchParams();
  if (from) query.set("from", from);
  if (studentId) query.set("student", studentId);
  const search = query.toString();
  return adminRequest<{
    bookings: AdminBooking[];
    manualPaymentReconciliation?: PaymentReview[];
  }>(
    token,
    `/admin/bookings${search ? `?${search}` : ""}`,
  ).then((data) => {
    if (!Array.isArray(data.bookings) || !data.bookings.every((row) =>
      isApiRecord(row) && typeof row.id === "string" && typeof row.reference === "string" &&
      typeof row.student_name === "string" && typeof row.student_email === "string" && typeof row.lesson_name === "string" &&
      ["confirmed", "cancelled", "pending_payment"].includes(row.status as string) && ["online", "porto"].includes(row.location as string) &&
      ["not_required", "pending", "scheduled", "processing", "paid", "payment_due", "refunded", "waived", "disputed", "dispute_lost", "recorded", "free"].includes(row.payment_status as string) &&
      (row.notes === undefined || typeof row.notes === "string") &&
      isApiInstant(row.starts_at) && isApiInstant(row.ends_at) && Date.parse(row.ends_at) > Date.parse(row.starts_at)
    ) || (data.manualPaymentReconciliation !== undefined && (!Array.isArray(data.manualPaymentReconciliation) || !data.manualPaymentReconciliation.every((row) =>
      isApiRecord(row) && typeof row.id === "string" && typeof row.reference === "string"
    )))) throw new Error(BOOKING_REPLY_ERROR);
    if (!studentId) for (const listener of bookingsReloaded) listener();
    return data;
  });
}

/**
 * Replaces her whole week. `expected` is the week as this page last read it:
 * the Worker refuses the save (409) if another device has changed it since.
 */
export function saveRules(
  token: string,
  rules: WeeklyRule[],
  expected: WeeklyRule[],
) {
  return adminRequest<{ ok: true; count: number }>(
    token,
    "/admin/availability",
    {
      method: "POST",
      body: JSON.stringify({ rules, expected }),
    },
  ).then((data) => {
    if (data.ok !== true || !Number.isInteger(data.count) || data.count < 0) throw new Error(BOOKING_REPLY_ERROR);
    return data;
  });
}

function validOnlineOnlyPeriods(value: unknown): value is OnlineOnlyPeriod[] {
  return Array.isArray(value) && value.every(period => isApiRecord(period) && typeof period.id === "string" &&
    typeof period.fromDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(period.fromDate) &&
    typeof period.toDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(period.toDate) && period.fromDate <= period.toDate &&
    Number.isInteger(period.startMinute) && Number.isInteger(period.endMinute) &&
    Number(period.startMinute) >= 0 && Number(period.endMinute) <= 1440 && Number(period.startMinute) < Number(period.endMinute));
}

export function saveOnlineOnlyPeriods(token: string, periods: OnlineOnlyPeriod[], expectedRevision: string) {
  return adminRequest<{ ok: true; periods: OnlineOnlyPeriod[]; revision: string }>(token, "/admin/online-only", {
    method: "POST", body: JSON.stringify({ periods, expectedRevision }),
  }).then(data => {
    if (data.ok !== true || !validOnlineOnlyPeriods(data.periods) || typeof data.revision !== "string") throw new Error(BOOKING_REPLY_ERROR);
    return data;
  });
}

/**
 * Replaces one date's time off and extra hours. `dayOff`, `blocks` and
 * `extra` (the times she chose, which the Worker keeps as lesson starts) are
 * independent: each replaces only its own rows, and weekly rows are never
 * touched. A part left out is left as it is.
 */
/** Replaces a date's time off or extra hours. `expectedIds` are that date's rows as this page last read them. */
export function saveDayOff(
  token: string,
  date: string,
  change: { dayOff?: boolean; blocks?: { start: number; end: number }[]; extra?: { start: number; end: number }[] },
  expectedIds: number[],
) {
  return adminRequest<{ ok: true; exceptions: AvailabilityException[] }>(
    token,
    "/admin/exceptions/day",
    {
      method: "POST",
      body: JSON.stringify({
        date,
        expectedIds,
        dayOff: change.dayOff,
        blocks: change.blocks?.map((block) => ({
          startMinute: block.start,
          endMinute: block.end,
        })),
        extra: change.extra?.map((span) => ({
          startMinute: span.start,
          endMinute: span.end,
        })),
      }),
    },
  ).then((data) => {
    if (data.ok !== true || !Array.isArray(data.exceptions) || !data.exceptions.every((row) => validException(row) && row.date === date)) throw new Error(BOOKING_REPLY_ERROR);
    return data;
  });
}

function validException(value: unknown): value is AvailabilityException {
  return isApiRecord(value) && (value.date === null || (typeof value.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.date))) &&
    (value.note == null || typeof value.note === "string") &&
    (value.kind === "blocked" || value.kind === "extra");
}

function validateBookingAcknowledgment<T extends { booking: { reference: string } }>(data: T) {
  if (!isApiRecord(data.booking) || typeof data.booking.reference !== "string" || !data.booking.reference) throw new Error(BOOKING_REPLY_ERROR);
  return data;
}

function validStudent(value: unknown): value is AdminStudent {
  if (!isApiRecord(value) || !["id", "name", "email", "phone"].every(key => typeof value[key] === "string") || !value.id) return false;
  if (!["nif", "mark"].every(key => value[key] === undefined || typeof value[key] === "string") ||
    !["signedIn", "awaitingWelcome", "hasCard", "hasLessons", "cardForAllLessons", "dormant"].every(key => value[key] === undefined || typeof value[key] === "boolean") ||
    !["upcoming", "unpaidUpcoming", "weekly", "pausedWeekly", "lessonsTaught", "minutesTaught"].every(key => value[key] === undefined || (Number.isInteger(value[key]) && Number(value[key]) >= 0)) ||
    !(value.nextLessonAt == null || isApiInstant(value.nextLessonAt)) || !(value.dormantEmailedAt == null || isApiInstant(value.dormantEmailedAt))) return false;
  for (const key of ["prices", "ownPrices"]) {
    const prices = value[key];
    if (prices !== undefined && (!isApiRecord(prices) || !Object.values(prices).every(amount => Number.isInteger(amount) && Number(amount) >= 0))) return false;
  }
  const lesson = (row: unknown) => isApiRecord(row) && typeof row.bookingId === "string" && isApiInstant(row.startsAt);
  return (value.homeworkToReview === undefined || (Array.isArray(value.homeworkToReview) && value.homeworkToReview.every(row =>
    isApiRecord(row) && typeof row.bookingId === "string" && isApiInstant(row.submittedAt)))) &&
    (value.cardDeclined === undefined || (Array.isArray(value.cardDeclined) && value.cardDeclined.every(row =>
      lesson(row) && isApiRecord(row) && typeof row.reference === "string" && ["lesson", "no-show", "fee"].includes(row.part as string) &&
      (row.amountCents === null || (Number.isInteger(row.amountCents) && Number(row.amountCents) >= 0)))));
}

function studentReply<T extends { student: AdminStudent }>(data: T, studentId?: string) {
  if (!validStudent(data.student) || (studentId !== undefined && data.student.id !== studentId)) throw new Error(BOOKING_REPLY_ERROR);
  return data;
}

const dismissedKeys = (value: unknown): value is string[] => Array.isArray(value) && value.every(key => typeof key === "string");

/** `dismissed` names the Needs you notices she has dismissed, on any device. */
export function fetchStudents(token: string) {
  return adminRequest<{ students: AdminStudent[]; cardsAccepted?: boolean; dismissed?: string[] }>(token, "/admin/students").then(data => {
    if (!Array.isArray(data.students) || !data.students.every(validStudent) ||
      new Set(data.students.map(student => student.id)).size !== data.students.length ||
      (data.cardsAccepted !== undefined && typeof data.cardsAccepted !== "boolean") ||
      (data.dismissed !== undefined && !dismissedKeys(data.dismissed))) throw new Error(BOOKING_REPLY_ERROR);
    return data;
  });
}

/** Dismisses one Needs you notice for all her devices; answers with every dismissed key. */
export function dismissNeedsYou(token: string, key: string) {
  return adminRequest<{ ok: true; dismissed: string[] }>(token, "/admin/needs-you/dismiss", {
    method: "POST",
    body: JSON.stringify({ key }),
  }).then(data => {
    if (data.ok !== true || !dismissedKeys(data.dismissed)) throw new Error(BOOKING_REPLY_ERROR);
    return data;
  });
}

/**
 * One amount Inês owes a fatura-recibo for: a lesson's price (or the no-show
 * amount) or a late change fee. `id` is stable, so her automation can remember
 * what it has issued; `ready` is true once the money is in.
 */
export type ReceiptLine = {
  id: string;
  bookingId: string;
  reference: string;
  kind: "lesson" | "no-show" | "late-change-fee";
  label: string;
  lessonStartsAt: string;
  studentId?: string | null;
  studentName: string;
  studentEmail: string;
  /** Nine digits, or empty for consumidor final. */
  nif: string;
  amountCents: number | null;
  method: "card" | "by hand";
  state: "paid" | "refunded" | "disputed" | "due" | "charging";
  ready: boolean;
  stripePaymentIntent: string;
  /** Where the lesson was. */
  place?: "online" | "porto";
  /** Where the student says they live, as a country code; empty where they haven't said (treated as Portugal). */
  livesIn?: string;
  livesInName?: string;
  /** The VAT the receipt takes: its code and wording as Portal das Finanças prints them. */
  vatCode?: string;
  vatReason?: string;
  /** The note a receipt for someone abroad carries; empty otherwise. */
  vatNote?: string;
  /** What to check before issuing it (someone living elsewhere in the EU); empty when nothing. */
  vatCheck?: string;
};

/** The year so far: paid amounts taxed in Portugal, which count towards her exemption's limit, and online for students abroad, which don't. */
export type ReceiptYear = { year: number; portugalCents: number; abroadCents: number; limitCents: number | null };

/** A Porto month's receipts ("2026-10"), as her automation reads them too. */
export function fetchReceipts(token: string, month: string) {
  return adminRequest<{ month: string; receipts: ReceiptLine[]; totals: { ready: number; readyCents: number }; year?: ReceiptYear }>(
    token,
    `/admin/receipts?month=${encodeURIComponent(month)}`,
  ).then(data => {
    if (data.month !== month || !Array.isArray(data.receipts) || !data.receipts.every(line =>
      isApiRecord(line) && (["id", "bookingId", "reference", "studentName", "studentEmail", "nif", "label", "stripePaymentIntent"] as const).every(key => typeof line[key] === "string") &&
      (line.studentId == null || typeof line.studentId === "string") &&
      isApiInstant(line.lessonStartsAt) && ["lesson", "no-show", "late-change-fee"].includes(line.kind as string) &&
      ["card", "by hand"].includes(line.method as string) && ["paid", "refunded", "disputed", "due", "charging"].includes(line.state as string) &&
      typeof line.ready === "boolean" && (line.amountCents === null || (Number.isInteger(line.amountCents) && Number(line.amountCents) >= 0))
    )) throw new Error(BOOKING_REPLY_ERROR);
    return data;
  });
}

function expressionReply(data: { expression: Expression }) {
  if (!isExpression(data.expression)) throw new Error(BOOKING_REPLY_ERROR);
  return data.expression;
}
function expressionListReply(data: { expressions: Expression[] }) {
  if (!Array.isArray(data.expressions) || !data.expressions.every(isExpression) ||
      new Set(data.expressions.map((row) => row.id)).size !== data.expressions.length) throw new Error(BOOKING_REPLY_ERROR);
  return data.expressions;
}
/**
 * Her collection, and whether students can see it yet (the Worker's
 * EXPRESSIONS_FOR_STUDENTS switch), so her copy never promises what they see.
 */
export async function fetchExpressions(token: string): Promise<{ expressions: Expression[]; openToStudents: boolean; pendingTranslations: number }> {
  const data = await adminRequest<{ expressions: Expression[]; openToStudents?: unknown; pendingTranslations?: unknown }>(token, "/admin/expressions");
  // A Worker from before the switch has no field: it let students pick, so the copy says they can.
  return {
    expressions: expressionListReply(data),
    openToStudents: typeof data.openToStudents === "boolean" ? data.openToStudents : true,
    pendingTranslations: Number.isInteger(data.pendingTranslations) ? Number(data.pendingTranslations) : 0,
  };
}

export type TranslationStatus = "pending" | "approved" | "rejected";
/** A student's translation as Inês reviews it: their first name is hers alone, never shown publicly. */
export type AdminTranslation = {
  id: number;
  expressionId: string;
  expression: string;
  language: string;
  text: string;
  status: TranslationStatus;
  createdAt: string;
  reviewedAt: string | null;
  studentFirstName: string;
};
function isAdminTranslation(value: unknown): value is AdminTranslation {
  return isApiRecord(value) && Number.isInteger(value.id) && isApiInstant(value.createdAt) &&
    ["expressionId", "expression", "language", "text", "studentFirstName"].every((key) => typeof value[key] === "string") &&
    ["pending", "approved", "rejected"].includes(value.status as string) && (value.reviewedAt === null || isApiInstant(value.reviewedAt));
}
export async function fetchTranslationsToReview(token: string, status: TranslationStatus = "pending") {
  const data = await adminRequest<{ translations: unknown; pendingCount: unknown }>(token, `/admin/expression-translations?status=${status}`);
  if (!Array.isArray(data.translations) || !data.translations.every(isAdminTranslation) || !Number.isInteger(data.pendingCount)) throw new Error(BOOKING_REPLY_ERROR);
  return { translations: data.translations as AdminTranslation[], pendingCount: Number(data.pendingCount) };
}
export async function reviewTranslation(token: string, id: number, action: "approve" | "reject" | "delete") {
  await adminRequest<{ ok: boolean }>(token, `/admin/expression-translations/${id}${action === "delete" ? "" : `/${action}`}`,
    action === "delete" ? { method: "DELETE" } : { method: "POST", body: "{}" });
}
export function saveExpression(token: string, input: ExpressionInput, previous?: Expression) {
  return adminRequest<{ expression: Expression }>(token, `/admin/expressions${previous ? `/${encodeURIComponent(previous.id)}` : ""}`, {
    method: "POST", body: JSON.stringify({ ...input, ...(previous ? { updatedAt: previous.updatedAt } : {}) }),
  }).then(expressionReply);
}
export function publishExpression(token: string, expression: Expression, published: 0 | 1) {
  return adminRequest<{ expression: Expression }>(token, `/admin/expressions/${encodeURIComponent(expression.id)}/publish`, {
    method: "POST", body: JSON.stringify({ published, updatedAt: expression.updatedAt }),
  }).then(expressionReply);
}
export async function deleteExpression(token: string, expression: Expression) {
  const reply = await adminRequest<{ ok: boolean }>(token, `/admin/expressions/${encodeURIComponent(expression.id)}/delete`, {
    method: "POST", body: JSON.stringify({ updatedAt: expression.updatedAt }),
  });
  if (reply.ok !== true) throw new Error(BOOKING_REPLY_ERROR);
}
export function reorderExpressions(token: string, ids: string[], expectedOrder: string[]) {
  return adminRequest<{ expressions: Expression[] }>(token, "/admin/expressions/reorder", {
    method: "POST", body: JSON.stringify({ ids, expectedOrder }),
  }).then(expressionListReply);
}

export type StudentDetailsInput = { email: string; name: string; phone: string; nif: string; mark: string };

/**
 * Sets a student up with their details; nothing is emailed (13 October 2026,
 * Dan). Only the name is needed: an empty email shows as "" until she gives one.
 */
export function addStudent(token: string, input: StudentDetailsInput & { prices?: StudentPrices }) {
  return adminRequest<{ student: AdminStudent }>(token, "/admin/students", {
    method: "POST",
    body: JSON.stringify(input),
  }).then(data => studentReply(data));
}

/** Their details: the ones she changed, the rest left as they are. Their email can change only until they first sign in. */
export function updateStudentDetails(token: string, studentId: string, input: Partial<Omit<StudentDetailsInput, "mark"> & { residence: string }>) {
  return adminRequest<{ student: AdminStudent }>(token, `/admin/students/${encodeURIComponent(studentId)}/details`, {
    method: "POST",
    body: JSON.stringify(input),
  }).then(data => studentReply(data, studentId));
}

/**
 * Her price for a student. It prices every lesson of theirs at that length, and
 * their lessons to come that nothing is settled on follow it; `updated` counts them.
 * `stayFree` counts lessons to come booked free at a length that no longer is.
 */
export function setStudentPrices(token: string, studentId: string, prices: StudentPrices) {
  return adminRequest<{ student: AdminStudent; updated: number; stayFree?: number }>(token, `/admin/students/${encodeURIComponent(studentId)}/prices`, {
    method: "POST",
    body: JSON.stringify({ prices }),
  }).then(data => studentReply(data, studentId));
}

/**
 * Marks a student dormant, or active again; nothing is emailed. Someone with a
 * lesson to come can't be dormant (409), and a lesson of theirs ending after the
 * mark makes them active again by itself.
 */
export function setStudentDormant(token: string, studentId: string, dormant: boolean) {
  return adminRequest<{ student: AdminStudent }>(token, `/admin/students/${encodeURIComponent(studentId)}/dormant`, {
    method: "POST",
    body: JSON.stringify({ dormant }),
  }).then(data => studentReply(data, studentId));
}

/** Her come-back email to dormant students: a subject and her own message. */
export type DormantEmailWords = { subject: string; message: string };

function dormantWords<T extends DormantEmailWords>(data: T) {
  if (typeof data.subject !== "string" || typeof data.message !== "string") throw new Error(BOOKING_REPLY_ERROR);
  return data;
}

/** Her words as last saved, or the standard ones until she saves her own. */
export function fetchDormantEmail(token: string) {
  return adminRequest<DormantEmailWords>(token, "/admin/dormant-email").then(dormantWords);
}

export function saveDormantEmail(token: string, words: DormantEmailWords) {
  return adminRequest<DormantEmailWords>(token, "/admin/dormant-email", {
    method: "POST",
    body: JSON.stringify(words),
  }).then(dormantWords);
}

/**
 * Sends her come-back email to one dormant student, with a one-click way to
 * sign in and book. At most once a day each (409 after that).
 */
export function sendDormantEmail(token: string, studentId: string, words: DormantEmailWords) {
  return adminRequest<{ ok: true; student: AdminStudent }>(token, `/admin/students/${encodeURIComponent(studentId)}/dormant-email`, {
    method: "POST",
    body: JSON.stringify(words),
  }).then(data => studentReply(data, studentId));
}

/**
 * Emails a student their lessons so far and a one-click way into their account.
 * `onlyIfWaiting` sends it only while the welcome is still owed, so a second
 * device pressing later is told it has gone rather than sending another.
 */
export function sendStudentWelcome(token: string, studentId: string, options?: { onlyIfWaiting?: boolean }) {
  return adminRequest<{ ok: true; card?: boolean }>(token, `/admin/students/${encodeURIComponent(studentId)}/welcome`, {
    method: "POST",
    body: JSON.stringify(options?.onlyIfWaiting ? { onlyIfWaiting: true } : {}),
  }).then(data => {
    if (data.ok !== true) throw new Error(BOOKING_REPLY_ERROR);
    return data;
  });
}

/**
 * A lesson for one of her students, named by their account so one with no
 * email yet has lessons too (14 October 2026, Dan).
 */
export function createBookingFor(
  token: string,
  input: {
    studentId: string;
    lessonType: string;
    startAt: string;
    location: "online" | "porto";
    notes: string;
    /** The per-lesson amount shown before adding a financial obligation. */
    expectedPriceCents?: number;
    /** Weekly: 4, 6 or 8 weeks, or "open" until stopped. Left out, one lesson. */
    repeat?: 4 | 6 | 8 | "open";
    /** Ticked "Already paid": never billed, in Receipts as paid by hand. One lesson only. */
    paid?: boolean;
  },
) {
  return adminRequest<{
    booking: { reference: string };
    /** False while the student awaits their welcome: nothing was sent to them. */
    emailed?: boolean;
    series?: { booked: number; skipped: { key: string; startAt: string; reason: string }[] };
  }>(
    token,
    "/admin/bookings",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  ).then(validateBookingAcknowledgment);
}

export function rescheduleBookingAs(
  token: string,
  bookingId: string,
  startAt: string,
) {
  return adminRequest<{ booking: { reference: string }; emailed?: boolean }>(
    token,
    `/admin/bookings/${bookingId}/reschedule`,
    {
      method: "POST",
      body: JSON.stringify({ startAt }),
    },
  ).then(validateBookingAcknowledgment);
}

export function cancelBookingAs(token: string, bookingId: string, message?: string) {
  return adminRequest<{ booking: { reference: string }; emailed?: boolean }>(
    token,
    `/admin/bookings/${bookingId}/cancel`,
    {
      method: "POST",
      body: JSON.stringify({ message }),
    },
  ).then(validateBookingAcknowledgment);
}

/**
 * Put back a lesson she cancelled (13 November 2026, Dan): the same lesson, as
 * it was, with one email to the student. Only her own cancellation of a lesson
 * still to come, with no money moved, while its time is free; the Worker says
 * why when it can't.
 */
export function restoreBookingAs(token: string, bookingId: string) {
  return adminRequest<{ booking: { reference: string }; emailed?: boolean }>(
    token,
    `/admin/bookings/${encodeURIComponent(bookingId)}/restore`,
    { method: "POST", body: JSON.stringify({}) },
  ).then(validateBookingAcknowledgment);
}

/** Whether a cancelled lesson can be put back, as the Worker decides it (`restoreProblem`). */
export function canPutBack(booking: AdminBooking, now: number) {
  return booking.status === "cancelled" && booking.cancelled_by === "teacher" && Date.parse(booking.starts_at) > now &&
    ["not_required", "scheduled", "free"].includes(booking.payment_status) && !booking.charge_started_at;
}

/** A lesson that stayed as it was when she changed several, and why, in a few words. */
export type KeptLesson = { startsAt: string; reason: string };

function validKept(value: unknown): value is KeptLesson[] {
  return Array.isArray(value) && value.every(entry => isApiRecord(entry) && isApiInstant(entry.startsAt) && typeof entry.reason === "string");
}

/**
 * Her one change of a lesson's time, length and place, or of it and every
 * later week of its run (10 November 2026, Dan). Only what differs is sent; a
 * new length is at the student's own price for it. A lesson that can't take
 * all of it (paid, being paid, or another lesson in the way) stays as it is
 * and comes back under `kept`.
 */
export function changeLesson(token: string, bookingId: string, change: {
  startAt?: string; lessonType?: "single" | "long"; expectedPriceCents?: number; location?: "online" | "porto"; following: boolean;
}) {
  return adminRequest<{ changed: string[]; kept: KeptLesson[]; emailed?: boolean }>(token, `/admin/bookings/${encodeURIComponent(bookingId)}/change`, {
    method: "POST", body: JSON.stringify(change),
  }).then(data => {
    if (!Array.isArray(data.changed) || !data.changed.length || !data.changed.every(isApiInstant) || !validKept(data.kept)) throw new Error(BOOKING_REPLY_ERROR);
    return data;
  });
}

/** Only this occurrence, and only at the time and price shown in the timetable. */
export async function setLessonPrice(token: string, booking: AdminBooking, amountCents: number) {
  const data = await adminRequest<{ id: string; amountCents: number }>(token, `/admin/bookings/${encodeURIComponent(booking.id)}/price`, {
    method: "POST",
    body: JSON.stringify({ amountCents, expectedPriceCents: booking.amount_cents, startAt: booking.starts_at, endAt: booking.ends_at }),
  });
  if (data.id !== booking.id || data.amountCents !== amountCents) throw new Error(BOOKING_REPLY_ERROR);
}

/** Cancel a weekly lesson and every later week of its run; the run stops there. */
export function cancelFollowingAs(token: string, bookingId: string, message?: string) {
  return adminRequest<{ cancelled: string[]; kept: KeptLesson[]; emailed?: boolean }>(token, `/admin/bookings/${encodeURIComponent(bookingId)}/cancel`, {
    method: "POST", body: JSON.stringify({ message, following: true }),
  }).then(data => {
    if (!Array.isArray(data.cancelled) || !data.cancelled.length || !data.cancelled.every(isApiInstant) || !validKept(data.kept)) throw new Error(BOOKING_REPLY_ERROR);
    return data;
  });
}

/** Record a refund already made directly, without sending money or email. */
export function recordRefundByHand(token: string, bookingId: string) {
  return adminRequest<{ booking: AdminBooking }>(token, `/admin/bookings/${encodeURIComponent(bookingId)}/refund-by-hand`, {
    method: "POST",
    body: JSON.stringify({ refunded: true }),
  }).then(data => {
    if (!isApiRecord(data.booking) || data.booking.id !== bookingId || data.booking.status !== "cancelled" ||
      data.booking.payment_status !== "refunded" || !paidByHand(data.booking)) throw new Error(BOOKING_REPLY_ERROR);
    return data;
  });
}

/**
 * A lesson she added that the student already paid her for by hand comes off
 * their card before it is charged.
 */
/** True once she has ticked a lesson "Already paid" (paid to her by hand). */
export function paidByHand(booking: Pick<AdminBooking, "payment_consent_version">) {
  return booking.payment_consent_version === "paid-by-hand";
}

/**
 * Whether a booking is this student's: by their account, and only for an older
 * lesson with no account by the exact email. A name never identifies anyone.
 */
export function isStudentsBooking(booking: Pick<AdminBooking, "student_id" | "student_email">, student: Pick<AdminStudent, "id" | "email">) {
  const email = student.email?.trim().toLowerCase() ?? "";
  return booking.student_id
    ? booking.student_id === student.id
    : Boolean(email) && booking.student_email.trim().toLowerCase() === email;
}

/**
 * A sign-in link for her to send the student herself, on WhatsApp or anywhere
 * (2 November 2026, Dan). Nothing is emailed; it works once, for two weeks.
 */
export function createInviteLink(token: string, studentId: string) {
  return adminRequest<{ url: string }>(token, `/admin/students/${encodeURIComponent(studentId)}/invite-link`, {
    method: "POST", body: JSON.stringify({}),
  }).then(data => {
    const url = new URL(data.url);
    if (![window.location.origin, "https://portuguesewithines.com"].includes(url.origin) || url.pathname !== "/book/" || !url.searchParams.get("signin")) {
      throw new Error(BOOKING_REPLY_ERROR);
    }
    return data.url;
  });
}

/** A lesson a payment approval link can name, as the Worker summarises it. */
export type CardApprovalLesson = { id: string; reference: string; startAt: string; endAt: string; amountCents: number };

function isCardApprovalLesson(value: unknown): value is CardApprovalLesson {
  return isApiRecord(value) && typeof value.id === "string" && typeof value.reference === "string" &&
    typeof value.startAt === "string" && Number.isFinite(Date.parse(value.startAt)) &&
    typeof value.endAt === "string" && Number.isFinite(Date.parse(value.endAt)) &&
    typeof value.amountCents === "number" && Number.isSafeInteger(value.amountCents) && value.amountCents > 0;
}

/** Whose unpaid lessons a link is for: from a lesson she opened, or from the student's card on Students. */
export type CardApprovalTarget = { bookingId: string } | { studentId: string };

function cardLinkPath(target: CardApprovalTarget) {
  return "bookingId" in target
    ? `/admin/bookings/${encodeURIComponent(target.bookingId)}/card-link`
    : `/admin/students/${encodeURIComponent(target.studentId)}/card-link`;
}

/**
 * The lessons she can tick into one link (2 November 2026, Dan), newest
 * first: the student's unpaid lessons already had, and the one opened.
 */
export function cardApprovalChoices(token: string, target: CardApprovalTarget) {
  return adminRequest<{ lessons: CardApprovalLesson[] }>(token, cardLinkPath(target)).then(data => {
    if (!Array.isArray(data.lessons) || !data.lessons.every(isCardApprovalLesson) ||
        ("bookingId" in target && !data.lessons.some(lesson => lesson.id === target.bookingId))) {
      throw new Error(BOOKING_REPLY_ERROR);
    }
    return data.lessons;
  });
}

/** Prepare the student's own review link for the lessons ticked. This never sends mail or starts card setup. */
export function createCardApprovalLink(token: string, target: CardApprovalTarget, bookingIds: string[]) {
  return adminRequest<{ url: string }>(token, cardLinkPath(target), {
    method: "POST", body: JSON.stringify({ bookingIds }),
  }).then(data => {
    const url = new URL(data.url);
    const named = (url.searchParams.get("cardBooking") ?? "").split(",");
    if (![window.location.origin, "https://portuguesewithines.com"].includes(url.origin) ||
        url.pathname !== "/book/" || !url.searchParams.get("signin") ||
        named.length !== bookingIds.length || !bookingIds.every(id => named.includes(id))) {
      throw new Error(BOOKING_REPLY_ERROR);
    }
    return data.url;
  });
}

/**
 * Ticks or unticks "Already paid" on one lesson. Ticked, it is never billed
 * and is in Receipts as paid by hand; unticked, it is billed as it would be now.
 */
export function setLessonPaid(token: string, booking: AdminBooking, paid: boolean) {
  const bookingId = booking.id;
  return adminRequest<{ booking: AdminBooking }>(token, `/admin/bookings/${bookingId}/paid`, {
    method: "POST",
    body: JSON.stringify({ paid, expectedPriceCents: booking.amount_cents }),
  }).then((data) => {
    if (!isApiRecord(data.booking) || data.booking.id !== bookingId || paidByHand(data.booking) !== paid) {
      throw new Error(BOOKING_REPLY_ERROR);
    }
    return data;
  });
}

export function setNoShow(token: string, bookingId: string, noShow: boolean) {
  return adminRequest<{ booking: AdminBooking }>(
    token,
    `/admin/bookings/${bookingId}/no-show`,
    {
      method: "POST",
      body: JSON.stringify({ noShow }),
    },
  ).then((data) => {
    if (!isApiRecord(data.booking) || data.booking.id !== bookingId ||
      data.booking.attendance_status !== (noShow ? "no_show" : "expected")) throw new Error(BOOKING_REPLY_ERROR);
    return data;
  });
}

export type GoogleMeetConnection = {
  configured: boolean;
  connected: boolean;
  email: string | null;
  needsReconnect: boolean;
  pending: number;
};

export function fetchGoogleMeetConnection(token: string) {
  return adminRequest<GoogleMeetConnection>(token, "/admin/google-calendar");
}

export function connectGoogleMeet(token: string) {
  return adminRequest<{ url: string }>(token, "/admin/google-calendar/connect", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

/**
 * A student's notes, built up lesson by lesson (9 November 2026, Dan: "Ines
 * can input notes about each lesson etc and it can build up over time"): her
 * plan for them, then each lesson that has been, newest first, with what they
 * worked on and where its homework is. Notes and plan are hers alone.
 */
export type NoteHomework = "none" | "draft" | "published" | "review" | "done";
export type StudentNoteLesson = {
  bookingId: string; lessonAt: string; minutes: number;
  notes: string; level: string | null; homework: NoteHomework;
};
/** Something she said, snapped or typed about a student, kept as she gave it. A photo's words say what it shows. */
export type StudentNote = {
  id: string; kind: "voice" | "photo" | "text"; text: string;
  createdAt: string; updatedAt: string;
  /** Its facts are in the profile already. */
  organised: boolean;
  thumb?: string;
};
export type StudentNotes = {
  /** Her plan for them, which Organise keeps as their profile. */
  plan: string; planUpdatedAt: string | null; lessons: StudentNoteLesson[];
  /** Only while homework is switched on in Settings. */
  notes?: StudentNote[]; speech?: boolean; canOrganise?: boolean; canUndo?: boolean;
};
/** `id` is the page's own, so sending one again is still the same note. */
export type NewStudentNote = { id: string } & ({ text: string } | { photo: string; thumb: string } | { audio: string });

const noteHomework: NoteHomework[] = ["none", "draft", "published", "review", "done"];
function studentNotes(data: StudentNotes) {
  if (typeof data.plan !== "string" || (data.planUpdatedAt !== null && typeof data.planUpdatedAt !== "string") ||
    !Array.isArray(data.lessons) || !data.lessons.every(row => isApiRecord(row) && typeof row.bookingId === "string" &&
      isApiInstant(row.lessonAt) && Number.isFinite(row.minutes) && typeof row.notes === "string" &&
      (row.level === null || typeof row.level === "string") && noteHomework.includes(row.homework as NoteHomework)) ||
    (data.notes !== undefined && !(Array.isArray(data.notes) && data.notes.every(note => isApiRecord(note) && typeof note.id === "string" &&
      ["voice", "photo", "text"].includes(note.kind as string) && typeof note.text === "string" && isApiInstant(note.createdAt) &&
      typeof note.updatedAt === "string" && (note.thumb === undefined || typeof note.thumb === "string"))))) throw new Error(BOOKING_REPLY_ERROR);
  return data;
}

export function fetchStudentNotes(token: string, studentId: string) {
  return adminRequest<StudentNotes>(token, `/admin/students/${encodeURIComponent(studentId)}/notes`).then(studentNotes);
}

/** What a student has painted of their idioms, newest first. */
export function fetchStudentPaintings(token: string, studentId: string) {
  return adminRequest<{ paintings?: unknown }>(token, `/admin/students/${encodeURIComponent(studentId)}/paintings`).then((data) => readPaintings(data.paintings));
}

/** Her plan for a student; refused (409) if it changed in another window. */
export function saveStudentPlan(token: string, studentId: string, plan: string, updatedAt: string | null) {
  return adminRequest<StudentNotes>(token, `/admin/students/${encodeURIComponent(studentId)}/plan`, {
    method: "POST",
    body: JSON.stringify({ plan, updatedAt }),
  }).then(studentNotes);
}

/** Every change answers with their whole page, so what she sees is what is kept. Two minutes is long enough for a
    recording on a weak signal; a send that hangs then comes back as one to try again. */
const changeNotes = (token: string, studentId: string, path: string, body?: object, method = "POST") =>
  adminRequest<StudentNotes>(token, `/admin/students/${encodeURIComponent(studentId)}/${path}`, {
    method, signal: AbortSignal.timeout(120_000), ...(body ? { body: JSON.stringify(body) } : {}),
  }).then(studentNotes);
export const addStudentNote = (token: string, studentId: string, note: NewStudentNote) => changeNotes(token, studentId, "notes", note);
export const editStudentNote = (token: string, studentId: string, { id, updatedAt }: StudentNote, text: string) =>
  changeNotes(token, studentId, `notes/${encodeURIComponent(id)}`, { text, updatedAt });
export const deleteStudentNote = (token: string, studentId: string, id: string) =>
  changeNotes(token, studentId, `notes/${encodeURIComponent(id)}`, undefined, "DELETE");
/** Claude sorts what is new into the profile; Undo puts the profile back as it was. */
export const organiseStudent = (token: string, studentId: string, updatedAt: string | null) => changeNotes(token, studentId, "organise", { updatedAt });
export const undoOrganise = (token: string, studentId: string, updatedAt: string | null) => changeNotes(token, studentId, "organise/undo", { updatedAt });
export const fetchNotePhoto = (token: string, studentId: string, id: string) =>
  adminRequest<{ photo: string }>(token, `/admin/students/${encodeURIComponent(studentId)}/notes/${encodeURIComponent(id)}/photo`).then(({ photo }) => {
    if (typeof photo !== "string" || !photo.startsWith("data:image/")) throw new Error(BOOKING_REPLY_ERROR);
    return photo;
  });

/** Live teacher self-serve settings and standard lesson types. */
export function fetchAdminSettings(token: string) {
  return adminRequest<{ settings: AdminSettings; lessonTypes: AdminLessonType[] }>(token, "/admin/settings").then((data) => {
    if (!isApiRecord(data.settings) || !Array.isArray(data.lessonTypes)) throw new Error(BOOKING_REPLY_ERROR);
    return data;
  });
}

export function saveAdminSettings(token: string, settings: Partial<AdminSettings>) {
  return adminRequest<{ ok: true; updated: number; settings: AdminSettings }>(token, "/admin/settings", {
    method: "POST",
    body: JSON.stringify({ settings }),
  }).then((data) => {
    if (data.ok !== true || !isApiRecord(data.settings)) throw new Error(BOOKING_REPLY_ERROR);
    return data;
  });
}

export function fetchAdminLessonTypes(token: string) {
  return adminRequest<{ lessonTypes: AdminLessonType[] }>(token, "/admin/lesson-types").then((data) => {
    if (!Array.isArray(data.lessonTypes)) throw new Error(BOOKING_REPLY_ERROR);
    return data;
  });
}

export function updateAdminLessonType(
  token: string,
  id: string,
  patch: Partial<Pick<AdminLessonType, "name" | "description" | "duration_minutes" | "price_cents" | "active">>,
) {
  return adminRequest<{ ok: true; lessonType?: AdminLessonType; lessonTypes: AdminLessonType[] }>(
    token,
    `/admin/lesson-types/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(patch),
    },
  ).then((data) => {
    if (data.ok !== true || !Array.isArray(data.lessonTypes)) throw new Error(BOOKING_REPLY_ERROR);
    return data;
  });
}

/** Multi-day holiday / online-only stretches. */
export function fetchStretches(token: string) {
  return adminRequest<{ stretches: AdminStretch[] }>(token, "/admin/exceptions/stretch").then((data) => {
    if (!Array.isArray(data.stretches)) throw new Error(BOOKING_REPLY_ERROR);
    return data.stretches;
  });
}

export function previewStretch(
  token: string,
  input: { from_date: string; until_date: string; kind: "closed" | "online_only"; note?: string },
) {
  return adminRequest<{
    preview: true;
    from_date: string;
    until_date: string;
    kind: "closed" | "online_only";
    days: number;
    note: string;
    clashes: StretchClash[];
  }>(token, "/admin/exceptions/stretch", {
    method: "POST",
    body: JSON.stringify({ ...input, clash_action: "preview" }),
  }).then((data) => {
    if (data.preview !== true || !Array.isArray(data.clashes)) throw new Error(BOOKING_REPLY_ERROR);
    return data;
  });
}

export function createStretch(
  token: string,
  input: {
    from_date: string;
    until_date: string;
    kind: "closed" | "online_only";
    note?: string;
    clash_action: "keep" | "cancel";
    message?: string;
  },
) {
  return adminRequest<{
    ok: true;
    id: string;
    from_date: string;
    until_date: string;
    kind: "closed" | "online_only";
    days: number;
    note: string;
    clashCount: number;
    cancelled: { id: string; reference: string; startsAt: string }[];
    kept: { id: string; reference: string; startsAt: string; reason?: string }[];
  }>(token, "/admin/exceptions/stretch", {
    method: "POST",
    body: JSON.stringify(input),
  }).then((data) => {
    if (data.ok !== true || typeof data.id !== "string") throw new Error(BOOKING_REPLY_ERROR);
    return data;
  });
}

export function deleteStretch(token: string, id: string) {
  return adminRequest<{ ok: true; deleted: number; id: string }>(
    token,
    `/admin/exceptions/stretch/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  ).then((data) => {
    if (data.ok !== true) throw new Error(BOOKING_REPLY_ERROR);
    return data;
  });
}

/** Reverse an accidental no-show even after lesson end. */
export function undoNoShow(token: string, bookingId: string) {
  return adminRequest<{
    ok: true;
    refundedNoShowCents: number;
    refundId?: string;
    chargeOutcome: string;
    booking: AdminBooking;
  }>(token, `/admin/bookings/${encodeURIComponent(bookingId)}/undo-no-show`, {
    method: "POST",
    body: JSON.stringify({}),
  }).then((data) => {
    if (data.ok !== true || !isApiRecord(data.booking)) throw new Error(BOOKING_REPLY_ERROR);
    return data;
  });
}

/** Issue a full or partial Stripe card refund for a lesson or late-change fee. */
export function refundBooking(
  token: string,
  bookingId: string,
  input: { part?: "lesson" | "fee"; amountCents?: number; reason?: string; idempotencyKey?: string },
) {
  return adminRequest<{
    ok: true;
    refundId: string;
    part: "lesson" | "fee";
    amountCents: number;
    refundedCents: number;
    fullyRefunded: boolean;
    booking: AdminBooking;
  }>(token, `/admin/bookings/${encodeURIComponent(bookingId)}/refund`, {
    method: "POST",
    body: JSON.stringify(input),
  }).then((data) => {
    if (data.ok !== true || !isApiRecord(data.booking)) throw new Error(BOOKING_REPLY_ERROR);
    return data;
  });
}

/** Cleanly waive an unpaid/declined postpay lesson balance or late-change fee. */
export function waiveBooking(token: string, bookingId: string, part: "auto" | "lesson" | "fee" | "both" = "auto") {
  return adminRequest<{ ok: true; waived: string[]; booking: AdminBooking }>(
    token,
    `/admin/bookings/${encodeURIComponent(bookingId)}/waive`,
    {
      method: "POST",
      body: JSON.stringify({ part }),
    },
  ).then((data) => {
    if (data.ok !== true || !isApiRecord(data.booking)) throw new Error(BOOKING_REPLY_ERROR);
    return data;
  });
}

/** Private per-lesson teacher note (prep for upcoming, recap for past), decoupled from Homework. */
export function fetchBookingNote(token: string, bookingId: string) {
  return adminRequest<{ bookingId: string; note: string; teacherNote: string }>(
    token,
    `/admin/bookings/${encodeURIComponent(bookingId)}/note`,
  ).then((data) => {
    if (typeof data.note !== "string") throw new Error(BOOKING_REPLY_ERROR);
    return data;
  });
}

export function saveBookingNote(token: string, bookingId: string, note: string) {
  return adminRequest<{ ok: true; bookingId: string; note: string; teacherNote: string; booking: AdminBooking }>(
    token,
    `/admin/bookings/${encodeURIComponent(bookingId)}/note`,
    {
      method: "PUT",
      body: JSON.stringify({ note }),
    },
  ).then((data) => {
    if (data.ok !== true || typeof data.note !== "string") throw new Error(BOOKING_REPLY_ERROR);
    return data;
  });
}

/** Reusable lesson-note snippets for Inês (capped at 30). */
export function fetchSnippets(token: string) {
  return adminRequest<{ snippets: TeacherSnippet[]; limit: number }>(token, "/admin/snippets").then((data) => {
    if (!Array.isArray(data.snippets)) throw new Error(BOOKING_REPLY_ERROR);
    return data;
  });
}

export function createSnippet(token: string, input: { title: string; body: string }) {
  return adminRequest<{ ok: true; snippet: TeacherSnippet }>(token, "/admin/snippets", {
    method: "POST",
    body: JSON.stringify(input),
  }).then((data) => {
    if (data.ok !== true || !isApiRecord(data.snippet)) throw new Error(BOOKING_REPLY_ERROR);
    return data.snippet;
  });
}

export function updateSnippet(token: string, id: string, input: { title?: string; body?: string }) {
  return adminRequest<{ ok: true; snippet: TeacherSnippet }>(token, `/admin/snippets/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  }).then((data) => {
    if (data.ok !== true || !isApiRecord(data.snippet)) throw new Error(BOOKING_REPLY_ERROR);
    return data.snippet;
  });
}

export function deleteSnippet(token: string, id: string) {
  return adminRequest<{ ok: true; deleted: true; id: string }>(token, `/admin/snippets/${encodeURIComponent(id)}`, {
    method: "DELETE",
  }).then((data) => {
    if (data.ok !== true) throw new Error(BOOKING_REPLY_ERROR);
    return data;
  });
}

/** Hard-delete a mistyped student who has zero bookings, series or saved card. */
export function deleteStudent(token: string, studentId: string) {
  return adminRequest<{ ok: true; deleted: true; id: string }>(
    token,
    `/admin/students/${encodeURIComponent(studentId)}`,
    { method: "DELETE" },
  ).then((data) => {
    if (data.ok !== true) throw new Error(BOOKING_REPLY_ERROR);
    return data;
  });
}

/** Active waitlist entries for Inês's schedule. */
export function fetchWaitlist(token: string) {
  return adminRequest<{ entries: AdminWaitlistEntry[] }>(token, "/admin/waitlist").then((data) => {
    if (!Array.isArray(data.entries)) throw new Error(BOOKING_REPLY_ERROR);
    return data.entries;
  });
}

export function deleteWaitlistEntry(token: string, id: string) {
  return adminRequest<{ ok: true; deleted: true; id: string }>(token, `/admin/waitlist/${encodeURIComponent(id)}`, {
    method: "DELETE",
  }).then((data) => {
    if (data.ok !== true) throw new Error(BOOKING_REPLY_ERROR);
    return data;
  });
}

/** Monthly statement JSON or printable HTML for one student, from Inês's schedule. */
export function fetchAdminStudentStatement(token: string, studentId: string, month: string) {
  return adminRequest<MonthlyStatement>(
    token,
    `/admin/students/${encodeURIComponent(studentId)}/statement?month=${encodeURIComponent(month)}`,
  ).then((data) => {
    if (typeof data.month !== "string" || !Array.isArray(data.lines) || !isApiRecord(data.totals)) {
      throw new Error(BOOKING_REPLY_ERROR);
    }
    return data;
  });
}

export type AdminSeries = {
  id: string;
  studentId: string;
  lessonTypeId: string;
  location: "online" | "porto";
  weekday: number;
  minuteOfDay: number;
  occurrences: number | null;
  status: string;
  paused: boolean;
  pausedAt: string | null;
  pausedUntil: string | null;
  filledTo: string | null;
  createdAt: string;
  updatedAt: string;
  endedAt: string | null;
};

/** Recurring weekly series for one student (or all active/paused runs). */
export function fetchAdminSeries(token: string, studentId?: string) {
  const query = studentId ? `?student=${encodeURIComponent(studentId)}` : "";
  return adminRequest<{ series: AdminSeries[] }>(token, `/admin/series${query}`).then((data) => {
    if (!Array.isArray(data.series)) throw new Error(BOOKING_REPLY_ERROR);
    return data.series;
  });
}

/** Pause a weekly run, optionally until a date and/or cancelling unpaid upcoming lessons. */
export function pauseAdminSeries(
  token: string,
  seriesId: string,
  input: { until?: string; cancel_upcoming?: boolean; message?: string } = {},
) {
  return adminRequest<{ ok: true; series: AdminSeries; cancelled: unknown[]; kept: unknown[] }>(
    token,
    `/admin/series/${encodeURIComponent(seriesId)}/pause`,
    { method: "POST", body: JSON.stringify(input) },
  ).then((data) => {
    if (data.ok !== true || !isApiRecord(data.series)) throw new Error(BOOKING_REPLY_ERROR);
    return data;
  });
}

/** Resume a paused weekly run and top up its upcoming weeks. */
export function resumeAdminSeries(
  token: string,
  seriesId: string,
  input: { from_date?: string; fill_now?: boolean } = { fill_now: true },
) {
  return adminRequest<{ ok: true; series: AdminSeries; filled: unknown[]; skipped: unknown[] }>(
    token,
    `/admin/series/${encodeURIComponent(seriesId)}/resume`,
    { method: "POST", body: JSON.stringify(input) },
  ).then((data) => {
    if (data.ok !== true || !isApiRecord(data.series)) throw new Error(BOOKING_REPLY_ERROR);
    return data;
  });
}

export async function fetchAdminStudentStatementHtml(token: string, studentId: string, month: string) {
  let response: Response;
  try {
    response = await fetch(
      `${BOOKING_API_BASE_URL}/admin/students/${encodeURIComponent(studentId)}/statement?month=${encodeURIComponent(month)}&format=html`,
      { headers: { Accept: "text/html", Authorization: `Bearer ${token}` } },
    );
  } catch {
    throw new Error("We couldn’t reach the booking system. Please check your connection and try again.");
  }
  if (response.status === 401) forgetSession(token);
  if (!response.ok) {
    throw new AdminApiError("The printable statement couldn’t be loaded. Please try again.", response.status);
  }
  return await response.text();
}
