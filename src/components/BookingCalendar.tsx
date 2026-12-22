"use client";

import { readDraft, saveDraft } from "@/lib/booking-draft";
import { LESSON_AREA, LESSON_NEIGHBOURHOOD, HOME_CLOCK, IN_PERSON, LANGUAGE, LANGUAGE_CODE, TUTOR_CITY, TUTOR_NAME } from "@/lib/tutor";
import { proposedStarts, WeeklyChanges, WeeklyDates } from "@/components/WeeklyDates";
import { MeetingLink } from "@/components/MeetingLink";
import { LessonsLoading } from "@/components/LessonsLoading";

import { FormEvent, type ReactNode, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import {
  AlertCircle,
  ArrowLeft,
  Bell,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock3,
  Globe,
  CircleX,
  Plus,
  Repeat,
  UserRound,
  X
} from "lucide-react";
import { AssetMark } from "@/components/BrandMarks";
import { AccountMenu, AccountSignature, type AccountSection } from "@/components/AccountMenu";
import { Choice } from "@/components/Choice";
import { CalendarBookingPrompt } from "@/components/CalendarBookingPrompt";
import { CHARGED_EACH, CHARGED_IT, FeeFacts } from "@/components/FeeFacts";
import { deferred } from "@/lib/deferred";
import { loadStripeJs } from "@/lib/stripe-js";
/*
 * Loaded when it is needed, not before. The sign-in panel — with the Google
 * button, the segmented tabs and the whole account form behind it — is only
 * reached at the last step, and having it in the first chunk meant a student
 * choosing a lesson waited for code they might never see. It is fetched once
 * the calendar is showing and the page is idle, so it is there by the time a
 * time is chosen. The account's own code is fetched with the page whenever a
 * session is stored, since a signed-in student opens on it.
 */
const { Component: AuthPanel, load: loadAuthPanel } = deferred(() => import("@/components/AuthPanel").then((m) => m.AuthPanel), { waiting: "Loading…", reveal: transitionBooking });
const { Component: AccountControls, load: loadAccountControls } = deferred(() => import("@/components/MyLessons").then((m) => m.MyLessons), { reveal: transitionBooking });
const { Component: WeekExpression, load: loadWeekExpression } = deferred(() => import("@/components/expressions/WeekExpression").then((m) => m.WeekExpression), {
  instead: ({ expression }) => <p className="week-expression__phrase"><span className="week-expression__written" lang={LANGUAGE_CODE}>{expression.expression}</span>{expression.meaningEn}</p>,
});
const { Component: PastLessons, load: loadPastLessons } = deferred(() => import("@/components/PastLessons").then((m) => m.PastLessons));
const { Component: ResidenceSelect, load: loadResidenceSelect } = deferred(() => import("@/components/ResidenceSelect").then((m) => m.ResidenceSelect), { waiting: "Loading…" });
// A chunk that fails here is asked for again, with its own Try again, when
// the account shows.
if (typeof window !== "undefined" && readSession()) {
  loadAccountControls().catch(() => {});
  loadPastLessons().catch(() => {});
}
/*
 * Expressions, with their painter, come only with a student's lessons. They
 * draw nothing while the Worker keeps them closed to students, so a visitor
 * booking a lesson never waits for them, and one that fails to load leaves
 * the lessons as they are.
 */
const { Component: StudentExpressions } = deferred(() => import("@/components/expressions/StudentExpressions").then((m) => m.StudentExpressions), { quiet: true });
import { LessonMark, lessonSplat } from "@/components/LessonMarks";
import { clearSession, confirmSignInLink, fetchMe, requestEmailChange, requestSignInLink, isReturningDevice, readSession, rememberedAccount, rememberReturningStudent, SessionStorageError, SIGN_IN_LINK_SENT, storeSession, subscribeToSession, type LessonSeries, type MyBooking, type Student } from "@/lib/auth-api";
import { holdFocus, keepDialogFocus, restoreDialogFocus } from "@/lib/dialog-focus";
import { lockPageScroll } from "@/lib/scroll-lock";
import { SITE_BASE_PATH } from "@/lib/paths";
import { hasStudentSide, opensSchedule } from "@/lib/account-workspace";
import {
  addDaysToKey,
  browserTimeZone,
  buildBookingWeeks,
  BookingApiError,
  cancelBooking,
  createBooking,
  stripePaymentUrl,
  timeZoneName,
  fetchAvailability,
  forgetAvailability,
  fetchBooking,
  peekAvailability,
  fetchRecurringRates,
  recoverBookingPayment,
  formatBookedLessonLabel,
  formatLongDate,
  formatMoneyCents,
  formatPriceCents,
  formatSlotTime,
  joinWaitlist,
  leaveWaitlist,
  clockDiffersFromPorto,
  dateKeyIn,
  formatShortDay,
  formatTimeIn,
  portoDateKey,
  portoTimeToUtc,
  portoWeekKey,
  slotsByDateIn,
  weekKeyOf,
  previewSeries,
  rebookBooking,
  startLessonCard,
  rescheduleBooking,
  rescheduleSeries,
  shortMonth,
  stopSeries,
  type BookingWeek,
  type ExpressionOfTheWeek,
  type ManagedBooking,
  type LessonType,
  type RepeatChoice,
  type SeriesOutcome,
  type SelectionOutcome,
  type Slot
} from "@/lib/booking-api";
import {
  BOOKING_HORIZON_DAYS_FALLBACK,
  MAX_BOOKING_HORIZON_DAYS,
  BOOKING_TIME_ZONE,
  CONTACT_WHATSAPP_URL,
  STRIPE_PUBLISHABLE_KEY,
  STRIPE_PUBLISHABLE_READY,
  formatLessonDuration
} from "@/lib/config";
import { applyBookingTerms, loadLiveLessonTypes, useLiveSiteConfig } from "@/lib/live-config";
import { staticLessonTypes } from "@/lib/lesson-products";

const weekdayLabels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const weekdayNames = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];

/**
 * This lesson, or every week of its run, as Inês's own lesson panel chooses
 * (11 November 2026): the site's slider, starting on This lesson. Where the
 * lesson itself can't be changed, only its run can, so This lesson is closed.
 */
function WeekChoice({ verb, everyWeek, lessonClosed = false, disabled, name, onChange }: {
  verb: string; everyWeek: boolean; lessonClosed?: boolean; disabled: boolean; name: string; onChange: (everyWeek: boolean) => void;
}) {
  return (
    <fieldset className="lesson-week-choice">
      <legend className="visually-hidden">{verb}</legend>
      <div className={`segmented${everyWeek ? " segmented--second" : ""}`}>
        <span aria-hidden="true" className="segmented__thumb" />
        {([[false, "This lesson"], [true, "Every week"]] as const).map(([value, label]) => (
          <label className={everyWeek === value ? "is-active" : ""} key={label}>
            <input
              checked={everyWeek === value}
              disabled={disabled || (!value && lessonClosed)}
              name={name}
              onChange={() => onChange(value)}
              type="radio"
              value={value ? "every-week" : "this-lesson"}
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

type Step = "day" | "time" | "details";

/** Each booked date has its own price, including within a weekly run. */
const bookedPrice = (lesson: Pick<MyBooking, "status" | "lessonType" | "paymentStatus">) =>
  // Held to the word before it, so a line never begins with the dot.
  lesson.status === "confirmed" ? `\u00a0·\u00a0${formatPriceCents(lesson.paymentStatus === "free" ? 0 : lesson.lessonType.priceCents)}` : "";
type BookingIntent = "choose" | "book" | "lessons";
type BookingKind = "" | "trial" | "once" | "recurring";
/** One selected week, or the paged view of four weeks at a time. */
type CalendarWeekCount = 1 | 4;
/** Every calendar shows four weeks; arrows reach the rest of the horizon. */
const CALENDAR_PAGE_WEEKS = 4;

const monthYear = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const monthOnly = new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" });
const shortMonthYear = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
const shortMonthOnly = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" });

/**
 * The calendar's title: the months its rows start in, so "October 2026", or
 * "October – November 2026" where the four
 * weeks cross into the next ("Oct – Nov 2026" on a phone). It stands where a
 * calendar names its month, beside the arrows, rather than as a caption row in
 * the grid.
 */
function calendarMonths(weeks: BookingWeek[]) {
  const [first, last] = [weeks[0], weeks.at(-1)].map((week) => (week ? new Date(`${week.key}T12:00:00Z`) : null));
  if (!first || !last) return { long: "", short: "" };
  if (first.getUTCMonth() === last.getUTCMonth() && first.getUTCFullYear() === last.getUTCFullYear()) {
    return { long: monthYear.format(first), short: monthYear.format(first) };
  }
  return first.getUTCFullYear() === last.getUTCFullYear()
    ? { long: `${monthOnly.format(first)} – ${monthYear.format(last)}`, short: `${shortMonthOnly.format(first)} – ${shortMonthYear.format(last)}` }
    : { long: `${monthYear.format(first)} – ${monthYear.format(last)}`, short: `${shortMonthYear.format(first)} – ${shortMonthYear.format(last)}` };
}

/** How many of a day's free times sit together before they are split in two. */
const TIMES_TOGETHER = 12;

/**
 * A day's free times. A few are simply shown together; only a day with
 * loads of them is split (11 November 2026, Dan: "keep it dynamic … I only
 * split them out before because you might end up with loads of times"), into
 * two fixed halves divided where Inês's day divides (14:00 in Porto) and named
 * by the same span every day (from her earliest start to the divide, and from
 * it to her latest), so a full day of quarter hours is never one wall of
 * buttons. It reads the clock the calendar shows (`zone`). A half with nothing
 * free that day says so, and the picker opens on the half holding the time
 * already chosen, or the first with free times.
 *
 * Times sit side by side in order, with as many to a row as the day has
 * start minutes (four for quarter hours, never fewer than three), and no
 * holes: a time taken leaves no empty place, so one free time before a full
 * hour never stands alone at the end of an empty row (Dan: "this looks
 * weird").
 */
function TimePicker({ disabled, halves, listLabel, renderTime, selected = "", slots, zone }: {
  disabled?: boolean;
  /** Where the day divides and the span its halves are named by; null keeps one list. */
  halves: { first: string; last: string; split: string } | null;
  /** Times shown but not chosen here are a named list rather than buttons. */
  listLabel?: string;
  renderTime: (slot: Slot) => ReactNode;
  selected?: string;
  slots: Slot[];
  zone: string;
}) {
  const name = useId();
  const clock = (startAt: string) => formatSlotTime(startAt, zone);
  const divide = halves?.split ?? "";
  const partOf = (startAt: string) => (clock(startAt) < divide ? "early" : "late");
  const parts = useMemo(
    () => (["early", "late"] as const).map((id) => ({
      id,
      label: !halves
        ? ""
        : id === "early" ? `${halves.first}–${halves.split}` : halves.last === halves.split ? halves.split : `${halves.split}–${halves.last}`,
      slots: slots.filter((slot) => partOf(slot.startAt) === id)
    })),
    // partOf reads only the slot times, in this zone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [slots, halves, zone]
  );
  const [chosen, setChosen] = useState(selected ? partOf(selected) : "");
  if (!slots.length) return null;
  const split = Boolean(halves) && slots.length > TIMES_TOGETHER;
  const current = split
    ? parts.find((part) => part.id === chosen) ?? parts.find((part) => part.slots.length) ?? parts[0]
    : { id: "all", label: "", slots };
  const minutes = [...new Set(slots.map((slot) => clock(slot.startAt).slice(3, 5)))].sort();
  // A day that mixes start minutes (:00, :15, :30) gets a column for each, so
  // a full hour is one row; times that all start on the same minute sit
  // three to a row, rather than one per line (13 October 2026, Dan).
  const columns = minutes.length > 1 && minutes.length <= 4 ? Math.max(minutes.length, 3) : 0;
  return (
    <div className="time-picker">
      {split ? (
        <div
          aria-label={`Part of the day, ${timeZoneName(zone)}`}
          className={`segmented time-picker__parts segmented--position-${current.id === "late" ? 1 : 0}`}
          role="radiogroup"
        >
          <span aria-hidden="true" className="segmented__thumb" />
          {parts.map((part) => (
            <label className={part.id === current.id ? "is-active" : ""} key={part.id}>
              <input checked={part.id === current.id} disabled={disabled} name={name} onChange={() => setChosen(part.id)} type="radio" value={part.id} />
              {part.label}
            </label>
          ))}
        </div>
      ) : null}
      {current.slots.length ? (
        <div
          aria-label={listLabel}
          className="slot-grid time-picker__times"
          key={current.id}
          role={listLabel ? "list" : undefined}
          // At least three columns, so one free time is a time, not a bar
          // across the dialog (13 October 2026, Dan).
          style={columns ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` } : undefined}
        >
          {current.slots.map((slot) => renderTime(slot))}
        </div>
      ) : (
        <p className="booking-state-note time-picker__empty">Nothing free {current.id === "early" ? "before" : "from"} {divide} on this day.</p>
      )}
    </div>
  );
}

/** Where Inês's day divides in Porto: the morning's times, and the rest. */
const DAY_SPLIT = "14:00";

/** Said when someone comes back to what they had chosen: a note, not a problem, so never in coral. */
const CHOICES_KEPT = "Your choices are still here. Times aren’t held until you book.";

function daysBetween(fromKey: string, toKey: string) {
  return Math.round((Date.parse(`${toKey}T12:00:00Z`) - Date.parse(`${fromKey}T12:00:00Z`)) / 86_400_000);
}

/** "once" is a real choice; `null` is the deliberate ongoing weekly run. */
type RepeatOption = "once" | RepeatChoice;
type FormState = { notes: string; location: "online" | "porto"; repeat: RepeatOption };
const emptyForm: FormState = { notes: "", location: "online", repeat: "once" };

function minutesToClock(minutes: number) {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

const RECURRING_OPTIONS: { value: Exclude<RepeatOption, "once">; label: string }[] = [
  { value: 4, label: "4 weeks" },
  { value: 6, label: "6 weeks" },
  { value: 8, label: "8 weeks" },
  { value: null, label: "Ongoing" }
];

/** The wire form: `undefined` books once; `null` repeats until stopped. */
function repeatPayload(option: RepeatOption): RepeatChoice | undefined {
  if (option === "once") return undefined;
  return option;
}

/** Whether two saved-rate maps hold the same price for every length. */
function sameRates(a: Record<number, number>, b: Record<number, number>) {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((key) => a[Number(key)] === b[Number(key)]);
}

/** Shown only on the confirmation, so a time is always chosen by then. */
function RepeatAvailability({
  error,
  preview,
  price,
  ongoing,
  onRetry,
  zone
}: {
  error: string;
  price: number;
  preview: { bookable: string[]; skipped: string[] } | null;
  ongoing: boolean;
  onRetry: () => void;
  zone: string;
}) {
  return (
    <section className="booking-repeat-choice" aria-label="Weekly lesson availability">
      {error ? (
        <div className="booking-alert">
          <AlertCircle size={18} aria-hidden="true" />
          <div className="booking-alert__body">
            <p role="status">{error}</p>
            <div className="booking-alert__actions">
              <button className="button button--outline button--compact" type="button" onClick={onRetry}>Try again</button>
            </div>
          </div>
        </div>
      ) : !preview ? (
        <p className="booking-repeat-note" role="status">Checking which weeks are free…</p>
      ) : (
        <>
          <WeeklyDates starts={preview.bookable} skipped={preview.skipped} zone={zone} ongoing={ongoing} />
          <p className="booking-repeat-note booking-repeat-total">{formatPriceCents(price * preview.bookable.length)} {ongoing ? "for these dates" : "in total"}</p>
        </>
      )}
    </section>
  );
}

// Each selected lesson has its own mark, none shared with the choices above it.
// The last is the repeat row's mark: only single lessons reach eight, and they
// have no repeat row.
const LESSON_MARKS = [
  "/visuals/v2-splats/booking-availability-splat-v2.svg",
  "/visuals/v2-splats/relaxed-practical-blob.webp",
  // A transparent SVG: a generated mark on a white ground showed as a white
  // square once the summary column became sticky (13 October 2026).
  "/visuals/v2-splats/in-porto-or-online-splat-v2.svg",
  "/visuals/v2-splats/one-to-one-splat-v2.svg",
  "/visuals/v2-splats/real-life-splat-v2.svg",
  "/visuals/v2-splats/european-portuguese-splat-v2.svg",
  "/visuals/v2-splats/faq-answers-splat-v2.svg",
  "/visuals/v2-splats/flexible-rescheduling-splat-v2.svg"
];

/**
 * A date that a narrow booking column would wrap onto three or four lines is
 * shown short there, while the long form stays for screen readers.
 */
function WhenText({ long, short }: { long: string; short?: string }) {
  if (!short || short === long) return <>{long}</>;
  return (
    <>
      <span className="when-long">{long}</span>
      <span aria-hidden="true" className="when-short">{short}</span>
    </>
  );
}

function shortWhen(startAt: string, zone: string) {
  return `${formatShortDay(startAt, zone)}, ${formatSlotTime(startAt, zone)}`;
}

function BookingSelectionSummary({
  actionLabel,
  ariaLabel,
  clockLabel,
  detail,
  disabled = false,
  mark,
  onAction,
  shortTitle,
  title
}: {
  /** Names the row's change button, such as "Change lesson 2". */
  actionLabel?: string;
  ariaLabel: string;
  clockLabel?: string;
  detail?: ReactNode;
  disabled?: boolean;
  mark: string;
  onAction?: () => void;
  /** The same moment in a few words, for a narrow column: "Fri 16 Oct, 18:00". */
  shortTitle?: string;
  title: string;
}) {
  return (
    <div className="booking-selection-summary" aria-label={ariaLabel} role="group">
      <AssetMark asset={mark} className="booking-selection-summary__mark" />
      <span className="booking-choice-summary__copy">
        <strong>
          <WhenText long={title} short={shortTitle} />
        </strong>
        {clockLabel ? <small>{clockLabel}</small> : null}
        {detail ? <small>{detail}</small> : null}
      </span>
      {/* The whole summary opens the lesson choices. */}
      {actionLabel && onAction ? (
        <button
          aria-label={actionLabel}
          className="teacher-pencil booking-choice-summary__change"
          disabled={disabled}
          onClick={onAction}
          title="Change"
          type="button"
        >
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}

type Confirmation = {
  meetingUrl?: string | null;
  location: "online" | "porto";
  reference: string;
  startAt: string;
  manageToken: string;
  email: string;
  series?: SeriesOutcome;
  selection?: SelectionOutcome;
};

/**
 * Stripe's embedded checkout: their payment form, mounted inside this page, so
 * paying never means leaving the site. The script is loaded only at the moment
 * a payment actually starts — the booking page carries no Stripe weight for
 * anyone browsing, and none at all until saved-card charging is switched on.
 */
declare global {
  interface Window {
    Stripe?: (publishableKey: string) => {
      initEmbeddedCheckout: (options: { clientSecret: string }) => Promise<{
        mount: (element: HTMLElement) => void;
        destroy: () => void;
      }>;
    };
  }
}

let bookingMotionTimer: number | null = null;
let stageResize: Animation | null = null;
// A handover's first beat, while what it replaces fades down: its update
// waits here, with whatever should follow it, such as guiding the page to the
// next decision.
let handover: { land: () => void; after: (() => void)[] } | null = null;

// Which way the calendar's arrows last turned it: the next decision slides
// the weeks in from that side (11 October 2026, at Dan's request).
let calendarTurn = 0;

// `booking-transitioning` on the root marks a decision's motion while it runs.
// Nothing is styled by it; the journey checks wait for it to clear.
function finishBookingMotion() {
  if (bookingMotionTimer !== null) window.clearTimeout(bookingMotionTimer);
  document.documentElement.classList.remove("booking-transitioning");
  bookingMotionTimer = null;
}

/*
 * What a decision can bring into view. Each one that is new after the
 * decision dissolves in; whatever was already there stays perfectly still,
 * rather than every surface on the page fading again at every click.
 */
const BOOKING_SURFACES = [
  ".unified-calendar",
  ".account-card",
  ".auth-panel",
  ".booking-success",
  ".booking-alert",
  ".booking-bar",
  ".booking-confirmation-stage",
  ".booking-outcome",
  ".booking-selection-stack",
  ".booking-workflow-sign-in",
  ".calendar-weeks",
  ".lesson-overview",
  ".managed-lesson__head",
  ".unified-calendar__panel-content",
  ".unified-calendar__toolbar"
].join(",");

// What a decision that replaces the workspace's content leaves behind.
const BOOKING_CALENDAR = ".unified-calendar-shell";
const CONFIRMATION_STAGE = "#booking-confirmation-stage";

const MOTION_EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
// A resize starts gently, so a long one carries the page rather than flinging
// it most of the way in the first few frames.
const RESIZE_EASE = "cubic-bezier(0.45, 0, 0.2, 1)";
const HANDOVER_MS = 80;

/**
 * A lesson's pop-ups stand at the end of the page, in a column of their own.
 * Safari before 18.4 holds a fixed layer inside a size container, which the
 * booking column is, so on a phone their last buttons stood below the screen.
 */
function OverPage({ children, when = true }: { children: ReactNode; when?: boolean }) {
  return when ? createPortal(<div className="booking-provider booking-layer">{children}</div>, document.body) : children;
}

/** On screen now: laid out and not hidden. A surface that only groups its children counts. */
function showing(element: Element) {
  const style = getComputedStyle(element);
  if (style.display === "contents") return true;
  return element.getClientRects().length > 0 && style.visibility !== "hidden";
}

/**
 * A booking decision happens at once; the workspace then moves to it. The
 * surfaces it brought dissolve in from a few pixels below, and the workspace
 * eases from its old height to its new one, carrying the page beneath with
 * it, instead of snapping. Controls are live throughout; reduced motion gets
 * the new state as it is.
 *
 * A decision that replaces the workspace's content outright (a time bringing
 * the confirmation, Change or Back taking it away, a phone's times taking the
 * calendar's place) names what it replaces in `leaving`, and hands over in two
 * beats: that fades down first, briefly, then the next step dissolves in from
 * nothing, so one view never cuts straight to another (9 October 2026, at
 * Dan's request for smoother booking). A decision taken in the meantime lands
 * the first one before its own.
 */
function transitionBooking(update: () => void, leaving?: string) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    calendarTurn = 0;
    update();
    return;
  }

  handover?.land();
  const stage = document.querySelector<HTMLElement>(".booking-steps");
  const going = leaving && stage ? [...document.querySelectorAll<HTMLElement>(leaving)].filter(showing) : [];
  if (!going.length) {
    moveBooking(update, false);
    return;
  }

  if (bookingMotionTimer !== null) finishBookingMotion();
  document.documentElement.classList.add("booking-transitioning");
  // The arrows' weeks leave sideways, away from where the next ones come in.
  const away: Keyframe[] = calendarTurn
    ? [{ ...seenAt(0), opacity: 1 }, { ...seenAt(-WEEKS_SLIDE * Math.sign(calendarTurn)), opacity: 0 }]
    : [{ opacity: 1, translate: "0 0" }, { opacity: 0, translate: "0 -4px" }];
  const fades = going.map((element) =>
    element.animate(away, {
      duration: HANDOVER_MS,
      easing: "cubic-bezier(0.4, 0, 1, 1)",
      fill: "forwards"
    })
  );
  const step = {
    after: [] as (() => void)[],
    timer: 0,
    land() {
      if (handover !== step) return;
      handover = null;
      window.clearTimeout(step.timer);
      moveBooking(update, true);
      // Whatever the update kept, it keeps as it was.
      for (const fade of fades) fade.cancel();
      for (const follow of step.after) follow();
    }
  };
  step.timer = window.setTimeout(() => step.land(), HANDOVER_MS);
  handover = step;
}

function moveBooking(update: () => void, fromBlank: boolean) {
  if (bookingMotionTimer !== null) finishBookingMotion();
  // The steps section stays put while its content changes, the booking's
  // confirmation card included.
  const stage = document.querySelector<HTMLElement>(".booking-steps");
  // What shows now stays still; what was hidden, like a phone's calendar
  // behind its times, arrives like anything new when it shows again.
  const present = new Set(stage ? [...document.querySelectorAll(BOOKING_SURFACES)].filter(showing) : []);
  // Mid-resize this is the height on screen, so a quick second decision
  // carries on from where the first one had got to.
  const fromHeight = stage?.getBoundingClientRect().height ?? 0;
  const floor = stage ? fillingHeight(stage, fromHeight) : 0;
  // Held through the update: measuring a shorter page would otherwise snap the
  // scroll position up before anything could ease.
  if (stage && fromHeight) stage.style.minHeight = `${fromHeight}px`;
  const turn = calendarTurn;
  calendarTurn = 0;
  const groups = stage ? barGroups(stage) : [];
  document.documentElement.classList.add("booking-transitioning");
  let gliding = 0;
  try {
    flushSync(update);
  } finally {
    if (stage?.isConnected) {
      gliding = Math.max(slideWeeks(turn, present), glideBarGroups(stage, groups));
      settleStage(stage, fromHeight, floor, present, fromBlank);
    } else if (stage) stage.style.minHeight = "";
    bookingMotionTimer = window.setTimeout(finishBookingMotion, Math.max(fromBlank ? 175 : 155, gliding));
  }
}

const WEEKS_SLIDE = 48;

/** Moved sideways but seen through a fixed window: the clip moves against the slide. */
function seenAt(x: number): Keyframe {
  return { translate: `${x}px 0`, clipPath: `inset(-12px ${x}px -12px ${-x}px)` };
}

/**
 * The arrows turn the calendar like a page in a book. Their weeks first slide
 * away to one side (transitionBooking's handover), then the next weeks slide
 * in from the other, each seen only within the weeks' own frame, and the
 * month's name follows (11 October 2026, at Dan's request). Returns how long
 * it runs.
 */
function slideWeeks(turn: number, present: Set<Element>) {
  const arriving = document.querySelector<HTMLElement>("#booking-calendar-weeks");
  if (!turn || !arriving || present.has(arriving) || !showing(arriving)) return 0;
  const distance = WEEKS_SLIDE * Math.sign(turn);
  present.add(arriving);
  arriving.animate([{ ...seenAt(distance), opacity: 0 }, { ...seenAt(0), opacity: 1 }], {
    duration: 185,
    easing: MOTION_EASE
  });
  document.querySelector(".unified-calendar__month")?.animate(
    [{ opacity: 0, translate: `${distance / 3}px 0` }, { opacity: 1, translate: "0 0" }],
    { duration: 175, easing: MOTION_EASE }
  );
  return 200;
}

type BarGroup = { key: string; element: HTMLElement; rect: DOMRect };

/** The booking bar's choices (Lesson, Where, Length, Repeat) as they stand. */
function barGroups(stage: HTMLElement): BarGroup[] {
  return [...stage.querySelectorAll<HTMLElement>(".booking-bar__choices > .booking-bar__group")].filter(showing).map((element) => ({
    key: element.querySelector("legend")?.textContent ?? "",
    element,
    rect: element.getBoundingClientRect()
  }));
}

/**
 * Choosing Weekly brings Repeat, and Single takes it away. Rather than the
 * row jumping, the choices that stay ease to their new widths while Repeat
 * opens out among them (or rises in on a row of its own), and when a choice
 * goes the others ease wider over its place (11 October 2026, at Dan's
 * request). Nothing stands in for what has gone, so the page never holds two
 * of a control. Returns how long it runs.
 */
function glideBarGroups(stage: HTMLElement, before: BarGroup[]) {
  const row = stage.querySelector<HTMLElement>(".booking-bar__choices");
  if (!row || !before.length) return 0;
  const after = barGroups(stage);
  const changed =
    after.length !== before.length ||
    after.some((group) => {
      const old = before.find((entry) => entry.key === group.key);
      return !old || Math.abs(old.rect.width - group.rect.width) > 1 || Math.abs(old.rect.top - group.rect.top) > 1;
    });
  if (!changed) return 0;
  const duration = 210;
  const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
  const firstTop = after[0]?.rect.top ?? 0;
  // Exact sizes that never stretch into room a leaving choice frees, a hair
  // under each end's own, so rounding never wraps the row.
  const basis = (width: number) => `0 1 ${Math.max(0, width - 0.5)}px`;
  for (const group of after) {
    const old = before.find((entry) => entry.key === group.key);
    const sameRow = Math.abs(group.rect.top - firstTop) < 2;
    if (!old) {
      const keyframes: Keyframe[] = sameRow && after.length > 1
        ? [
            // Its options show once it has room for them.
            { flex: basis(0), marginLeft: `${-gap}px`, opacity: 0, overflow: "clip" },
            { opacity: 0, offset: 0.4 },
            { flex: basis(group.rect.width), marginLeft: "0px", opacity: 1, overflow: "clip" }
          ]
        : [{ opacity: 0, translate: "0 10px" }, { opacity: 1, translate: "0 0" }];
      group.element.animate(keyframes, { duration, easing: MOTION_EASE });
    } else if (Math.abs(old.rect.top - group.rect.top) > 1) {
      group.element.animate([{ opacity: 0.3, translate: "0 8px" }, { opacity: 1, translate: "0 0" }], { duration, easing: MOTION_EASE });
    } else if (Math.abs(old.rect.width - group.rect.width) > 1) {
      group.element.animate([{ flex: basis(old.rect.width) }, { flex: basis(group.rect.width) }], { duration, easing: MOTION_EASE });
    }
  }
  return duration + 40;
}

function settleStage(stage: HTMLElement, fromHeight: number, floor: number, present: Set<Element>, fromBlank = false) {
  stageResize?.cancel();
  stageResize = null;
  const toHeight = contentHeight(stage);
  stage.style.minHeight = "";
  // Only the part of the change that shows is eased.
  const start = Math.max(fromHeight, floor);
  const end = Math.max(toHeight, floor);
  if (fromHeight && Math.abs(end - start) > 4) {
    stageResize = stage.animate(
      [{ height: `${start}px`, overflow: "clip" }, { height: `${end}px`, overflow: "clip" }],
      { duration: Math.round(Math.min(285, 155 + Math.abs(end - start) * 0.17)), easing: RESIZE_EASE }
    );
  }

  // Already visible as they start, so a decision never leaves a blank moment;
  // after a handover, whose first beat already cleared the way, from nothing.
  // The rise is a `translate`, which leaves a surface's own transform alone.
  const arrived: Element[] = [];
  for (const surface of document.querySelectorAll(BOOKING_SURFACES)) {
    if (present.has(surface) || arrived.some((outer) => outer.contains(surface)) || !showing(surface)) continue;
    arrived.push(surface);
    // An overlay, like Change's, arrives with the dialogs' own fade.
    if (getComputedStyle(surface).position === "fixed") continue;
    surface.animate(
      fromBlank
        ? [{ opacity: 0, translate: "0 8px" }, { opacity: 1, translate: "0 0" }]
        : [{ opacity: 0.4, translate: "0 6px" }, { opacity: 1, translate: "0 0" }],
      { duration: fromBlank ? 175 : 155, easing: MOTION_EASE }
    );
  }
}

/**
 * The workspace's height at which the page exactly fills the window. A short
 * page is held at the window's height with the footer at its foot, so below
 * this nothing on screen moves. Easing through that part spent the ease's
 * quick start where it couldn't be seen, and the part that showed snapped.
 */
function fillingHeight(stage: HTMLElement, height: number) {
  const column = stage.parentElement;
  if (!column) return 0;
  const columnStyle = getComputedStyle(column);
  const roomBelow =
    column.getBoundingClientRect().bottom - parseFloat(columnStyle.borderBottomWidth) - parseFloat(columnStyle.paddingBottom) -
    stage.getBoundingClientRect().bottom - parseFloat(getComputedStyle(stage).marginBottom);
  const pastWindow = document.documentElement.scrollHeight - window.innerHeight;
  return height + Math.max(0, roomBelow) - Math.max(0, pastWindow);
}

/** The workspace's height as its content lays out, whatever it is held at. */
function contentHeight(stage: HTMLElement) {
  const box = stage.getBoundingClientRect();
  const style = getComputedStyle(stage);
  let bottom = box.top + parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop);
  for (const child of stage.children) {
    const childStyle = getComputedStyle(child);
    if (childStyle.display === "none" || childStyle.position === "fixed" || childStyle.position === "absolute") continue;
    bottom = Math.max(bottom, child.getBoundingClientRect().bottom + parseFloat(childStyle.marginBottom));
  }
  return bottom - box.top + parseFloat(style.paddingBottom) + parseFloat(style.borderBottomWidth);
}

/**
 * A decision should hand the student to the next decision, especially on a
 * phone where the next panel sits below what they just chose. If that decision
 * is already comfortably visible, however, moving the page only makes the
 * workspace feel unstable. The view change settles first, then two animation
 * frames let the browser measure the final position before deciding whether a
 * scroll is actually needed. Reduced-motion preferences are respected.
 */
function orientTo(id: string, focus = false, forceOnMobile = false) {
  const previousFocus = document.activeElement;
  onceDrawn(() => {
    const target = document.getElementById(id);
    if (!target || (focus && !giveFocus(target, previousFocus))) return;
    const bounds = target.getBoundingClientRect();
    const visibleHeight = Math.max(0, Math.min(bounds.bottom, window.innerHeight) - Math.max(bounds.top, 0));
    const enoughVisible = bounds.top >= 12 && visibleHeight >= Math.min(bounds.height, 160);
    const shouldGuideMobile = forceOnMobile && window.matchMedia("(max-width: 699px)").matches;
    if (enoughVisible && !shouldGuideMobile) return;
    target.scrollIntoView({
      behavior: shouldGuideMobile || window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      block: "start"
    });
  });
}

/** Hands the keyboard to what took a pressed control's place, moving nothing. */
function focusOn(id: string) {
  const previousFocus = document.activeElement;
  onceDrawn(() => {
    const target = document.getElementById(id);
    if (target) giveFocus(target, previousFocus);
  });
}

/**
 * A delayed handover must not take focus from a control the student has already
 * reached, such as the account menu opened in the new bar.
 */
function giveFocus(target: HTMLElement, previousFocus: Element | null) {
  const active = document.activeElement;
  if (active && active !== document.body && active !== previousFocus && active !== target) return false;
  target.focus({ preventScroll: true });
  return true;
}

/**
 * The final DOM exists synchronously. Start guiding immediately rather than
 * waiting for the decorative fade to finish, which previously created a
 * noticeable pause followed by a second, separate movement. A handover's
 * final DOM comes with its second beat, so the guiding waits for that.
 */
function onceDrawn(then: () => void) {
  const guide = () => requestAnimationFrame(() => requestAnimationFrame(then));
  if (handover) handover.after.push(guide);
  else guide();
}

export function BookingCalendar({ initialManageToken = "", initialLessonsView = false }: { initialManageToken?: string; initialLessonsView?: boolean } = {}) {
  const [step, setStep] = useState<Step>("day");
  const [intent, setIntent] = useState<BookingIntent>("choose");
  const [accountView, setAccountView] = useState<AccountSection>("upcoming");
  // The lesson whose homework is open, chosen from its row on Your lessons.
  const [homeworkId, setHomeworkId] = useState("");
  /*
   * Seeded from the published lesson copy so the three cards are in the static
   * HTML and on screen at first paint. Before this the first step was an empty
   * panel until the bundle had hydrated and a round trip had returned — four
   * seconds of nothing on a slow phone. The API answer overwrites this as soon
   * as it arrives, so the live table still decides names and prices.
   */
  const [lessonTypes, setLessonTypes] = useState<LessonType[]>(staticLessonTypes);
  // Saved-card charging: set from the API, so the page tells the truth without
  // a rebuild when the switch is flipped.
  const [postpay, setPostpay] = useState<boolean | null>(null);
  const lessonTypesRequest = useRef(0);
  const [paymentConfigurationError, setPaymentConfigurationError] = useState("");
  // The confirmation shows the lesson's choices as one row until they are changed.
  const [choicesOpen, setChoicesOpen] = useState(false);
  const [paymentConsent, setPaymentConsent] = useState(false);
  // Where they live, chosen on this booking by this account; until then,
  // what their account last said (28 November 2026). Never guessed. It holds
  // only while their saved answer is the one it was chosen over: one saved
  // since, under Edit details or by a booking, wins.
  const [residenceDraft, setResidenceDraft] = useState<{ studentId: string; over: string; code: string } | null>(null);
  const [payment, setPayment] = useState<{ clientSecret: string } | null>(null);
  const [paymentError, setPaymentError] = useState("");
  const [paymentAttempt, setPaymentAttempt] = useState(0);
  const paymentMountRef = useRef<HTMLDivElement>(null);

  // Mount Stripe's embedded form when a payment starts; tear it down when the
  // student backs out. Completion never reaches this effect — Stripe returns
  // the student back to this workspace itself.
  useEffect(() => {
    if (!payment || !STRIPE_PUBLISHABLE_READY) return;
    let cancelled = false;
    let mounted: { destroy: () => void } | null = null;

    loadStripeJs()
      .then(() => {
        if (cancelled || !paymentMountRef.current) return;
        if (typeof window.Stripe !== "function") throw new Error("The payment form couldn’t load. Please check your connection and try again.");
        return window.Stripe(STRIPE_PUBLISHABLE_KEY)
          .initEmbeddedCheckout({ clientSecret: payment.clientSecret })
          .then((checkout) => {
            if (cancelled) {
              checkout.destroy();
              return;
            }
            mounted = checkout;
            if (paymentMountRef.current) checkout.mount(paymentMountRef.current);
          });
      })
      .catch((error: Error) => {
        if (!cancelled) setPaymentError(error.message);
      });

    return () => {
      cancelled = true;
      mounted?.destroy();
    };
  }, [payment, paymentAttempt]);
  const [lessonTypeId, setLessonTypeId] = useState("");
  // A lesson card on /lessons names its length (`?lesson=single|long`). The
  // student still chooses one-off or weekly; that choice then starts there.
  const [preferredLessonTypeId, setPreferredLessonTypeId] = useState("");
  const [bookingKind, setBookingKind] = useState<BookingKind>("");
  const [todayKey, setTodayKey] = useState("");
  const [horizonDays, setHorizonDays] = useState(BOOKING_HORIZON_DAYS_FALLBACK);
  // The notice, late change fee and no-show fee as the Worker has them: all
  // are settings Inês may lower. The published terms stand in until the API says.
  const { minimumNoticeHours: noticeHours, sameDayFeeCents: lateFeeCents, noShowFeeCents } = useLiveSiteConfig(false);
  const expectedTerms = { minimumNoticeHours: noticeHours, sameDayFeeCents: lateFeeCents, noShowFeeCents };

  const [expressionsOpenToStudents, setExpressionsOpenToStudents] = useState(false);
  const [expressionOfTheWeek, setExpressionOfTheWeek] = useState<ExpressionOfTheWeek | null>(null);
  // The free time after each lesson, so two picked lessons keep it between
  // them just as the Worker will insist when they are booked.
  const [lessonGapMinutes, setLessonGapMinutes] = useState(0);
  const [slotsByDate, setSlotsByDate] = useState<Record<string, Slot[]>>({});
  const [currentSlotOnlineOnly, setCurrentSlotOnlineOnly] = useState(false);
  const [selectedDate, setSelectedDate] = useState("");
  const [bookingPromptDate, setBookingPromptDate] = useState("");
  const [calendarWeekCount, setCalendarWeekCount] = useState<CalendarWeekCount>(4);
  // The Monday that starts the four weeks on show; empty means the first page,
  // or the page holding the selected date.
  const [calendarPageStart, setCalendarPageStart] = useState("");
  // Some changes need fresh availability without the lesson type changing
  // (choosing the trial again, or moving a lesson of the same length). Bumping
  // this asks for it; relying on the type alone left "Checking what's free…"
  // on screen for good.
  const [availabilityRequest, setAvailabilityRequest] = useState(0);
  // A lesson stays upcoming until it ends, so its Meet link is still there
  // once it has started. Ticks once a minute.
  const [clock, setClock] = useState(() => Date.now());
  const [accountLoadError, setAccountLoadError] = useState("");
  // A one-click sign-in link that could not be used: the sign-in panel then
  // opens on asking for a new one, saying why.
  const [signInLinkError, setSignInLinkError] = useState("");
  const [cardBookingId, setCardBookingId] = useState("");
  // A link from an email waits for a press: mail scanners open links on
  // their own, and spending a one-time link on arrival let them use it up.
  const [pendingSignIn, setPendingSignIn] = useState("");
  // Your lessons holds back while a first-visit step (their email) is open.
  const [accountStep, setAccountStep] = useState(false);
  // A link for someone with no email asks for one on the welcome itself (2
  // November 2026, Dan: "the welcome thing with add your email below if they
  // haven't added it"), and Your lessons is told it has gone.
  const [signInAddEmail, setSignInAddEmail] = useState(false);
  const [welcomeEmail, setWelcomeEmail] = useState("");
  const [welcomeEmailSent, setWelcomeEmailSent] = useState<{ studentId: string; email: string } | null>(null);
  const [usingSignInLink, setUsingSignInLink] = useState(false);
  // Back from saving a card with Stripe: the booking confirms by webhook, so
  // say what is happening until it shows up.
  const [cardReturn, setCardReturn] = useState<{ token: string; state: "confirming" | "confirmed" | "slow" } | null>(null);
  const [selectedSlot, setSelectedSlot] = useState("");
  const [savedChoices, setSavedChoices] = useState<Slot[]>([]);
  // The lesson whose Change is open: kept aside so going back restores it and
  // Remove drops it, while the calendar offers a replacement.
  const [changingChoice, setChangingChoice] = useState<Slot | null>(null);
  // A time kept through a change of lesson on the confirmation is checked
  // against the new lesson's free times once they arrive.
  const restoredStarts = useRef<string[]>([]);
  const firstDay = useRef(true);
  const [hasAutoPickedDay, setHasAutoPickedDay] = useState(false);
  const [slotsLoadedOnce, setSlotsLoadedOnce] = useState(false);
  const slotRecheck = useRef<string[]>([]);
  const [slotNotice, setSlotNotice] = useState("");
  const slotNoteClass = `booking-state-note${slotNotice === CHOICES_KEPT ? "" : " booking-state-note--notice"}`;
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [lessonTypesError, setLessonTypesError] = useState("");
  const [availabilityError, setAvailabilityError] = useState("");
  const loadError = lessonTypesError || availabilityError;
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [previewAttempt, setPreviewAttempt] = useState(0);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [studentZone, setStudentZone] = useState(BOOKING_TIME_ZONE);
  const [student, setStudent] = useState<Student | null>(null);
  // Signed in on the page, the banner becomes the student's (BookingFlow) once
  // Your lessons opens: signing in halfway through a booking keeps `Book a
  // Lesson` above the booking being finished.
  useEffect(() => {
    if (student && intent === "lessons") document.documentElement.setAttribute("data-booking-account", "");
  }, [student, intent]);
  // Set once on arrival from the address, so a teacher who is also a student
  // stays on Your lessons when that is what they opened.
  const [askedForLessons, setAskedForLessons] = useState(false);
  const toSchedule = opensSchedule(student, askedForLessons);

  useEffect(() => {
    // The verified account role selects the workspace, including sign-in
    // halfway through booking. Keep one teacher dashboard and one URL for it.
    if (toSchedule) {
      const destination = new URL(`${SITE_BASE_PATH}/schedule/`, window.location.origin);
      const emailToken = new URLSearchParams(window.location.search).get("emailToken");
      if (emailToken) destination.searchParams.set("emailToken", emailToken);
      window.location.replace(`${destination.pathname}${destination.search}`);
    }
  }, [toSchedule]);
  const [recurringRates, setRecurringRates] = useState<Record<number, number>>({});
  const recurringRatesVersion = useRef(0);
  const [ratesError, setRatesError] = useState("");
  const [ratesAttempt, setRatesAttempt] = useState(0);
  const [ratesReady, setRatesReady] = useState(false);
  const [myBookings, setMyBookings] = useState<MyBooking[]>([]);
  const [lessonSeries, setLessonSeries] = useState<LessonSeries[]>([]);
  // The account as last loaded here. The account panel opens with it, rather
  // than asking for the same account again the moment it appears.
  const [loadedAccount, setLoadedAccount] = useState<Awaited<ReturnType<typeof fetchMe>>>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  // Read after mount, as the server's render cannot know it.
  const [hasStoredSession, setHasStoredSession] = useState(false);
  // The Worker treats any non-cancelled booking as the start of the student's
  // relationship with Inês, including an upcoming first lesson. Mirror that
  // exact rule here: a card the server will refuse is a trap, not a choice.
  const [hasPriorBooking, setHasPriorBooking] = useState(false);
  // Someone who has signed in on this browser before is offered sign-in and
  // no trial; a first-time visitor sees neither until the confirmation.

  // A tab left open overnight moves on to the new day when it is next looked at.
  useEffect(() => {
    const refresh = () => {
      const key = portoDateKey(new Date());
      setTodayKey((current) => (current && current !== key ? key : current));
    };
    const timer = window.setInterval(refresh, 5 * 60_000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  const [offerTrial, setOfferTrial] = useState(true);
  const [managedToken, setManagedToken] = useState("");
  const [managedSeriesId, setManagedSeriesId] = useState<string | null>(null);
  const [managedLessonTypeId, setManagedLessonTypeId] = useState("");
  const [managedLocation, setManagedLocation] = useState<"online" | "porto">("online");
  const [managed, setManaged] = useState<ManagedBooking | null>(null);
  const [manageMode, setManageMode] = useState<
    | "view"
    | "reschedule"
    | "reschedule-sequence"
    | "confirm-cancel"
    | "sequence-stopped"
    | "pay-by-card"
  >("view");
  // Cancel's `This lesson | Every week`, which starts on This lesson.
  const [cancelEveryWeek, setCancelEveryWeek] = useState(false);
  const [manageLoading, setManageLoading] = useState(false);
  // The lesson as the calendar already knows it, shown while its full details
  // load, so opening it is immediate and the dialog never changes size.
  const [managePreview, setManagePreview] = useState<MyBooking | null>(null);
  const managedRequest = useRef(0);
  const accountRequest = useRef(0);
  const bookingRequest = useRef(0);
  const signInLinkRequest = useRef(0);
  const availabilityVersion = useRef(0);
  useEffect(() => () => {
    managedRequest.current += 1;
    accountRequest.current += 1;
    bookingRequest.current += 1;
    signInLinkRequest.current += 1;
    availabilityVersion.current += 1;
  }, []);
  const [manageAction, setManageAction] = useState<"change" | "cancel" | "stop" | "rebook" | "payment" | null>(null);
  const manageWorking = manageAction !== null;
  const [manageError, setManageError] = useState("");
  // The amount being paid from the pop-up, and why its page didn't open.
  const [duePayment, setDuePayment] = useState<{ purpose: "lesson" | "same-day-fee"; error: string } | null>(null);
  const [manageOutcome, setManageOutcome] = useState("");
  // Pay by card from the lesson's link (10 November 2026): which lessons, and,
  // back from Stripe, the wait for the card to be confirmed.
  const [cardScope, setCardScope] = useState<"lesson" | "run">("lesson");
  const [lessonCardReturn, setLessonCardReturn] = useState<{ token: string; weekly: boolean; state: "confirming" | "slow" } | null>(null);
  // The way into the account from an email link, asked for from the lesson (10 November 2026).
  const [lessonSignInLink, setLessonSignInLink] = useState<{ state: "idle" | "sending" | "sent"; error: string }>({ state: "idle", error: "" });
  const [managedCalendarPlaceholderHeight, setManagedCalendarPlaceholderHeight] = useState(0);
  const [showAccountSignIn, setShowAccountSignIn] = useState(false);
  const [upcomingRequestKey, setUpcomingRequestKey] = useState(0);
  const manageDialogRef = useRef<HTMLDivElement>(null);
  // Where focus goes back to when a lesson's dialog closes: the calendar day
  // (or the next-lesson row) that opened it.
  const lessonTrigger = useRef<HTMLElement | null>(null);
  const promptTrigger = useRef<HTMLElement | null>(null);
  const manageWasOpen = useRef(false);
  const managedRescheduleRef = useRef<HTMLDivElement>(null);

  const lessonType = useMemo(() => {
    const type = lessonTypes.find((item) => item.id === lessonTypeId);
    if (!type) return null;
    // The student's own price, from a code or set by Inês, prices every
    // lesson of theirs at that length; the trial keeps its own (13 October 2026).
    return type.id !== "trial"
      ? { ...type, price_cents: recurringRates[type.duration_minutes] ?? type.price_cents }
      : type;
  }, [lessonTypes, lessonTypeId, recurringRates]);

  const rateStudentId = student?.id;
  useEffect(() => {
    let active = true;
    const version = ++recurringRatesVersion.current;
    setRatesReady(false);
    setRecurringRates({});
    setRatesError("");
    if (rateStudentId) {
      fetchRecurringRates(readSession()).then((data) => {
        if (active && version === recurringRatesVersion.current) { setRecurringRates(data.rates); setRatesReady(true); }
      }).catch(() => {
        if (active && version === recurringRatesVersion.current) setRatesError("We couldn’t check your price just now.");
      });
    }
    return () => { active = false; };
  }, [rateStudentId, ratesAttempt]);

  const managedDurationChoices = managed?.booking.lessonType.id === "trial"
    ? []
    : lessonTypes
        .filter((type) => type.id !== "trial" && [60, 90].includes(type.duration_minutes))
        .filter(
          (type, index, choices) =>
            choices.findIndex((choice) => choice.duration_minutes === type.duration_minutes) === index
        );
  const managedPaymentStatus = managed?.booking.paymentStatus ?? "not_required";
  const managedNoticeHours = managed?.booking.minimumNoticeHours ?? noticeHours;
  const selectedManagedType = lessonTypes.find((type) => type.id === managedLessonTypeId);
  // A lesson keeping its length keeps its price; another length costs the
  // student's own price for it, or the standard one.
  const priceForLesson = (type: LessonType) => managed
    ? type.id === managed.booking.lessonType.id
      ? managed.booking.amountCents ?? managed.booking.lessonType.priceCents
      : managed.durationPrices?.[type.duration_minutes] ?? type.price_cents
    : type.price_cents;
  const isManagedReschedule = manageMode === "reschedule" || manageMode === "reschedule-sequence";
  // A step opening takes focus; This lesson and Every week are one step, so
  // the slider keeps it.
  const manageStep = isManagedReschedule ? "change" : manageMode;
  /*
   * The clock each view reads. Online, a lesson is at the student's own time,
   * wherever they are; a lesson in Porto happens there, so it stays on Porto's
   * clock. Booking and changing a lesson follow the place chosen, and Your
   * lessons shows each lesson by its own. Dates follow the same clock, so a
   * lesson falls on the student's own day.
   */
  const zoneOf = (lesson: { location: "online" | "porto" }) => (lesson.location === "porto" ? BOOKING_TIME_ZONE : studentZone);
  const viewZone = managed && isManagedReschedule
    ? zoneOf({ location: managedLocation })
    : intent === "book" && !managed
      ? zoneOf(form)
      : studentZone;
  const viewZoneName = timeZoneName(viewZone);
  const viewTodayKey = todayKey ? dateKeyIn(new Date(clock), viewZone) : "";
  // Free times on the shown clock's days (the Worker groups them by Porto's).
  const viewSlotsByDate = useMemo(() => slotsByDateIn(slotsByDate, viewZone), [slotsByDate, viewZone]);
  const studentClockDiffers = useMemo(() => clockDiffersFromPorto(studentZone), [studentZone]);
  // A time standing on its own names its clock only for a student whose clock
  // differs from Porto's. In Portugal a plain time is unambiguous, as it was;
  // the confirmation and the day's times still name the clock once.
  const lessonTime = useCallback(
    (startAt: string, zone: string) => (studentClockDiffers ? formatTimeIn(startAt, zone) : formatSlotTime(startAt, zone)),
    [studentClockDiffers]
  );
  const canChangeManagedDuration =
    managedDurationChoices.length > 1 && ["not_required", "scheduled", "free"].includes(managedPaymentStatus);

  const applyAccount = useCallback((data: Awaited<ReturnType<typeof fetchMe>>) => {
    setLoadedAccount(data);
    setStudent(data?.student ?? null);
    setMyBookings(data?.bookings ?? []);
    setLessonSeries(data?.series ?? []);
    // An unfinished card-setup hold is released by the next booking, so it is
    // not a lesson yet and must not hide the trial.
    const booked = (data?.bookings ?? []).some((booking) => booking.status === "confirmed");
    setHasPriorBooking(booked);
    if (booked && data?.student?.role !== "teacher") rememberReturningStudent();
  }, []);

  const refreshStudent = useCallback(async () => {
    const request = ++accountRequest.current;
    const session = readSession();
    if (!session) {
      setStudent(null);
      setMyBookings([]);
      setLessonSeries([]);
      setHasPriorBooking(false);
      setLoadedAccount(null);
      return null;
    }

    let data: Awaited<ReturnType<typeof fetchMe>>;
    try {
      data = await fetchMe(session);
    } catch (caught) {
      if (request !== accountRequest.current || readSession() !== session) return null;
      throw caught;
    }
    if (request !== accountRequest.current || readSession() !== session) return null;
    setAccountLoadError("");
    if (data) applyBookingTerms(data);
    applyAccount(data);
    return data;
  }, [applyAccount]);

  const refreshStudentInBackground = useCallback(() => {
    const session = readSession();
    void refreshStudent().catch(() => {
      if (readSession() === session) {
        setAccountLoadError("We couldn’t refresh your account just now. Please check your connection and try again.");
      }
    });
  }, [refreshStudent]);

  // The lessons on offer and how they are paid. Asked again from the alert's
  // `Try again`: a read that failed as the page opened was never repeated, so
  // the page went on with its built-in lessons and "pay on the day", and a
  // booking then needed an agreement to pay it had no way to give.
  const loadLessonTypes = useCallback(() => {
    const request = ++lessonTypesRequest.current;
    setPostpay(null);
    setPaymentConsent(false);
    setPaymentConfigurationError("");
    setLessonTypesError("");
    loadLiveLessonTypes()
      .then(({ lessonTypes: types, postpay: postpayOn, paymentReady, paymentMode, expressionsOpenToStudents: openExpressions, expressionOfTheWeek: weeklyExpression }) => {
        if (request !== lessonTypesRequest.current) return;
        setLessonTypes(types);
        setExpressionsOpenToStudents(Boolean(openExpressions));
        setExpressionOfTheWeek(openExpressions ? weeklyExpression ?? null : null);
        if (paymentMode === "prepay" || paymentReady === false || (postpayOn && !STRIPE_PUBLISHABLE_READY)) {
          setPaymentConfigurationError(
            `Online payment is temporarily unavailable, so booking is paused. Please message ${TUTOR_NAME} instead.`
          );
          return;
        }
        setPaymentConfigurationError("");
        setPostpay(postpayOn);
      })
      .catch((error: Error) => {
        if (request === lessonTypesRequest.current) setLessonTypesError(error.message);
      });
  }, []);

  const closeManagedLesson = useCallback(() => {
    managedRequest.current += 1;
    setManageLoading(false);
    setManaged(null);
    setManagedToken("");
    setManagedSeriesId(null);
    setManagedLessonTypeId("");
    setManagedLocation("online");
    setManageMode("view");
    setManageError("");
    setDuePayment(null);
    setManageOutcome("");
    setLessonSignInLink({ state: "idle", error: "" });
    setLessonCardReturn(null);
    setManagedCalendarPlaceholderHeight(0);
    setSelectedSlot("");
    setSelectedDate("");
    setCalendarWeekCount(4);
    if (new URLSearchParams(window.location.search).has("manage")) {
      window.history.replaceState({}, "", "/book/");
    }
  }, []);

  // A session can change in another tab. Remove its private calendar and
  // management links immediately, and load a replacement account separately.
  // Keep the visitor's unsubmitted booking choices through their own sign-in.
  useEffect(() => {
    let session = readSession();
    return subscribeToSession((event) => {
      const current = readSession();
      if (current === session) return;
      const previous = session;
      session = current;
      managedRequest.current += 1;
      accountRequest.current += 1;
      bookingRequest.current += 1;
      availabilityVersion.current += 1;
      setAvailabilityRequest((value) => value + 1);
      setManageLoading(false);
      setManageAction(null);
      setSubmitting(false);
      if (
        current && event instanceof CustomEvent &&
        event.detail?.previousSession === previous &&
        event.detail?.studentId === student?.id
      ) {
        // The API verified this account's email change. Keep its open editor
        // and drafts while loading the account with the renewed token.
        refreshStudentInBackground();
        return;
      }
      // A lesson open on the page closes as its own Close closes it, Change
      // and all, so nothing of it is left half open for the next account.
      if (managedToken) closeManagedLesson();
      else {
        setManaged(null);
        setManagedToken("");
        setManagedSeriesId(null);
        setManageError("");
        setDuePayment(null);
        setManageOutcome("");
      }
      setBookingPromptDate("");
      setStudent(null);
      setLoadedAccount(null);
      setMyBookings([]);
      setLessonSeries([]);
      setHasPriorBooking(false);
      setConfirmation(null);
      setPayment(null);
      setPaymentError("");
      setCardReturn(null);
      setAccountLoadError("");
      // The one read after any sign-in, here or in another tab: the sign-in
      // forms only show who signed in until it lands.
      if (current) {
        void refreshStudent().catch(() => {
          if (readSession() === current) setAccountLoadError("We couldn’t reach your account just now. Please check your connection and try again.");
        });
      }
    });
  }, [closeManagedLesson, managedToken, refreshStudent, refreshStudentInBackground, student?.id]);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const key = portoDateKey(new Date());
    setTodayKey(key);
    /*
     * A sign-in link from an email (12 October 2026, Dan): taken out of the
     * address bar at once, so a reload or a shared screenshot cannot reuse
     * it, and held for the student's own press of Sign in.
     */
    const requestedCardBooking = params.get("cardBooking") ?? "";
    if (requestedCardBooking) {
      setCardBookingId(requestedCardBooking);
      // The booking id is not a credential. Keep it for reloads and a
      // cancelled Stripe visit; every read still checks the signed-in owner.
      params.set("view", "lessons");
      window.history.replaceState({}, "", `/book/?${params}`);
    }
    const signInToken = params.get("signin") ?? "";
    if (signInToken) {
      setSignInAddEmail(params.get("addEmail") === "1");
      params.delete("signin");
      params.delete("addEmail");
      params.set("view", "lessons");
      window.history.replaceState({}, "", `/book/?${params}`);
      setPendingSignIn(signInToken);
    }
    // From an email about a lesson's homework, which opens in Your lessons.
    const homework = params.get("homework");
    if (homework) {
      setHomeworkId(homework);
      setAccountView("homework");
      params.delete("homework");
      window.history.replaceState({}, "", `/book/?${params}`);
    }
    setHasStoredSession(Boolean(readSession()));
    setStudentZone(browserTimeZone());
    // Back from Stripe with a card for a lesson from its own link: the lesson
    // opens from `manage` as usual, and only the marker goes.
    const lessonCard = params.get("card");
    if ((lessonCard === "lesson" || lessonCard === "weekly") && params.get("manage")) {
      setLessonCardReturn({ token: params.get("manage") ?? "", weekly: lessonCard === "weekly", state: "confirming" });
      params.delete("card");
      window.history.replaceState({}, "", `/book/?${params}`);
    }
    const returningFromCard = params.get("card") === "saved";
    if (returningFromCard) {
      setCardReturn({ token: params.get("manage") ?? "", state: "confirming" });
      params.delete("card");
      params.delete("manage");
      window.history.replaceState({}, "", `/book/${params.toString() ? `?${params}` : ""}`);
    }
    const lessonsByAddress = Boolean(initialLessonsView || returningFromCard || params.get("view") === "lessons");
    setAskedForLessons(lessonsByAddress);
    const draft = !lessonsByAddress && !readSession() &&
      !["manage", "token", "card", "signin", "emailToken"].some((key) => params.has(key)) ? readDraft(params) : null;
    if (draft && (draft.type !== "trial" || !isReturningDevice())) {
      const slots = draft.starts.map((startAt) => ({ startAt, endAt: startAt }));
      const last = draft.reviewing ? slots.pop() : undefined;
      setIntent("book");
      setOfferTrial(!isReturningDevice());
      setBookingKind(draft.type === "trial" ? "trial" : draft.repeat === "once" ? "once" : "recurring");
      setLessonTypeId(draft.type);
      setForm({ ...emptyForm, location: draft.location, repeat: draft.repeat });
      setSelectedDate(last ? dateKeyIn(new Date(last.startAt), draft.location === "porto" ? BOOKING_TIME_ZONE : browserTimeZone()) : draft.date);
      setSavedChoices(slots);
      setSelectedSlot(last?.startAt ?? "");
      setStep(last ? "details" : draft.date ? "time" : "day");
      setLoadingSlots(true);
      firstDay.current = false;
      setHasAutoPickedDay(true);
      if (draft.starts.length) {
        // A return from another page can still have the old calendar in memory.
        // Only check these choices against a newly fetched calendar.
        forgetAvailability();
        restoredStarts.current = draft.starts;
        setSlotNotice(CHOICES_KEPT);
      }
    } else if (lessonsByAddress) {
      // Signed out, needsLessonsSignIn asks them to sign in once the session
      // is checked. A flag set here also caught a lesson's own link, and put
      // Sign in where its Change shows the times.
      setIntent("lessons");
      setUpcomingRequestKey((current) => current + 1);
    } else if (params.get("view") === "book" || params.get("lesson")) {
      setIntent("book");
      if (params.get("lesson") === "single" || params.get("lesson") === "long") {
        setPreferredLessonTypeId(params.get("lesson") ?? "");
      }
      if (params.get("lesson") === "trial" && !isReturningDevice()) {
        setBookingKind("trial");
        setSavedChoices([]);
        setLessonTypeId("trial");
      }
    }

    loadLessonTypes();

    // `fetchMe` already clears a genuinely invalid session on a 401. A network
    // interruption (including a quick reload while this request is in flight)
    // must not sign the student out as a side effect.
    // A read overtaken by a newer one, as when another tab signs in again,
    // says nothing about who is signed in now: its refusal of the old session
    // is not a sign-out. Ask again for the session the page holds, and open on
    // that answer instead of on booking.
    const loadAccount = (): ReturnType<typeof refreshStudent> =>
      refreshStudent().then((data) => (data || !readSession() || !active ? data : loadAccount()));
    // Opens on where the student was going for their next commitment.
    const openOnLessons = (data: Awaited<ReturnType<typeof refreshStudent>>) => {
      if (
        data?.student &&
        !["lessons", "book"].includes(params.get("view") ?? "") &&
        !params.get("lesson") &&
        !params.has("manage") &&
        !params.has("token") &&
        !params.has("emailToken")
      ) {
        setIntent("lessons");
        setCalendarWeekCount(4);
        setStep("day");
        setUpcomingRequestKey((current) => current + 1);
        return true;
      }
      return false;
    };
    // A return visit to Your lessons opens on the account as this session
    // last read it, at once, and the reply below replaces it moments later.
    // Booking and emailed links wait for the reply as before.
    const remembered = rememberedAccount(readSession());
    let openedFromMemory = false;
    if (remembered && (lessonsByAddress || (
      !params.get("view") && !params.get("lesson") && !params.has("manage") && !params.has("token") && !params.has("emailToken")
    ))) {
      applyAccount(remembered);
      if (!lessonsByAddress) openOnLessons(remembered);
      openedFromMemory = true;
      setCheckingSession(false);
    }
    loadAccount()
      .then((data) => {
        if (!active) return;
        // Returning students came here for their next commitment, not for a
        // fork asking whether they want to see it. Explicit lesson, sign-in,
        // and emailed-management URLs retain their own destination.
        // Already open from memory: the student may have moved on since.
        if (openedFromMemory && data?.student) {
          // Nothing to open.
        } else if (openOnLessons(data)) {
          // Opened above.
        } else if (!data?.student) {
          // Anyone not signed in came to book, so the calendar opens ready to
          // book, with the account a click away. Explicit destinations keep
          // their own view.
          setIntent((current) => (current === "choose" ? "book" : current));
        }
      })
      .catch(() => {
        if (!active) return;
        // Still holding a session means the account could not be reached, not
        // that nobody is signed in. Say so instead of offering a sign-in form.
        if (readSession()) setAccountLoadError("We couldn’t reach your account just now. Please check your connection and try again.");
        else setIntent((current) => (current === "choose" ? "book" : current));
      })
      .finally(() => { if (active) setCheckingSession(false); });
    return () => { active = false; };
  }, [applyAccount, initialLessonsView, loadLessonTypes, refreshStudent]);

  // Link creation can finish just after booking confirmation. Refresh the
  // affected lesson a few times without extending the booking request itself.
  const awaitingMeetToken = confirmation?.location === "online" && !confirmation.meetingUrl
    ? confirmation.manageToken
    : managed?.booking.location === "online" && managed.booking.status === "confirmed" && !managed.booking.meetingUrl
      ? managedToken : "";
  useEffect(() => {
    if (!awaitingMeetToken) return;
    let active = true;
    let refreshing = false;
    async function refreshMeeting() {
      if (refreshing) return;
      refreshing = true;
      const request = managedRequest.current;
      try {
        const result = await fetchBooking(awaitingMeetToken);
        if (!active || request !== managedRequest.current) return;
        setConfirmation(current => current?.manageToken === awaitingMeetToken &&
          current.startAt === result.booking.startAt && current.location === result.booking.location
          ? { ...current, meetingUrl: result.booking.meetingUrl, location: result.booking.location } : current);
        // This lookup only fills the missing link. Its older account, payment
        // or time snapshot must never replace an accepted move or cancellation.
        setManaged(current => current?.booking.reference === result.booking.reference &&
          current.booking.startAt === result.booking.startAt && current.booking.endAt === result.booking.endAt &&
          current.booking.status === result.booking.status && current.booking.location === result.booking.location
          ? { ...current, booking: { ...current.booking, meetingUrl: result.booking.meetingUrl } } : current);
        if (result.booking.meetingUrl) refreshStudentInBackground();
      } catch { /* The existing booking remains usable during a network delay. */ }
      finally { refreshing = false; }
    }
    const timers = [3000, 10000, 30000, 65000, 125000].map(delay => window.setTimeout(() => void refreshMeeting(), delay));
    return () => { active = false; timers.forEach(timer => window.clearTimeout(timer)); };
  }, [awaitingMeetToken, refreshStudentInBackground]);

  // Signing in mid-flow can reveal a history the lesson step didn't know
  // about. If the trial is the current choice, dissolve it and put the real
  // choices back in the same place. A large warning makes an eligibility rule
  // feel like the student's mistake; the unavailable option simply leaves.
  useEffect(() => {
    if (!hasPriorBooking || lessonTypeId !== "trial") return;
    const regular = lessonTypes.filter((type) => type.id !== "trial");
    const fallback = regular.find((type) => type.id === preferredLessonTypeId)?.id ?? regular[0]?.id ?? "";
    transitionBooking(() => {
      setBookingKind("once");
      setLessonTypeId(fallback);
      setSelectedSlot("");
      setSavedChoices([]);
      setStep((current) => (current === "details" ? "time" : current));
    });
  }, [hasPriorBooking, lessonTypeId, lessonTypes, preferredLessonTypeId]);

  // Booking opens ready to use. A first visit starts from the trial; anyone else gets
  // a single lesson of the length they came for (or the first on offer). Each
  // choice then changes in place, in the bar above the calendar.
  useEffect(() => {
    if (intent !== "book" || managed || (bookingKind && lessonType) || !lessonTypes.length || checkingSession) return;
    // Settled as booking opens, so creating an account at the confirmation
    // keeps the trial someone is in the middle of booking.
    const trialOffered = !student && !isReturningDevice();
    const choice = defaultLessonChoice(trialOffered);
    if (!choice.typeId) return;
    // The live list can arrive after the built-in trial has been selected.
    // Never carry times chosen for a withdrawn lesson over to its replacement.
    if (bookingKind) {
      setSelectedSlot("");
      setSavedChoices([]);
      setChangingChoice(null);
      setStep("day");
    }
    setOfferTrial(trialOffered);
    setBookingKind(choice.kind);
    setLessonTypeId(choice.typeId);
    setForm((current) => ({ ...current, repeat: "once" }));
  // defaultLessonChoice reads the same state listed here.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intent, managed, bookingKind, lessonType, lessonTypes, checkingSession, hasPriorBooking, preferredLessonTypeId, student]);

  const openManaged = useCallback(async (
    token: string,
    seriesId: string | null = null
  ) => {
    if (!token) return;
    const request = ++managedRequest.current;
    setIntent("lessons");
    setManaged(null);
    setManagedToken(token);
    setManagedSeriesId(seriesId);
    setManagedLessonTypeId("");
    setManageLoading(true);
    setManageError("");
    setDuePayment(null);
    setManageOutcome("");
    setLessonSignInLink({ state: "idle", error: "" });
    setManagedCalendarPlaceholderHeight(0);
    setManageMode("view");
    setSelectedSlot("");
    try {
      const result = await fetchBooking(token);
      if (request !== managedRequest.current) return;
      transitionBooking(() => {
        setManaged(result);
        setManagedLessonTypeId(result.booking.lessonType.id);
        setManagedLocation(result.booking.location);
        // Read here rather than from render state: this callback outlives renders.
        setSelectedDate(dateKeyIn(new Date(result.booking.startAt), result.booking.location === "porto" ? BOOKING_TIME_ZONE : browserTimeZone()));
        setManageMode("view");
        setManageLoading(false);
      });
    } catch (caught) {
      if (request !== managedRequest.current) return;
      transitionBooking(() => {
        setManaged(null);
        setManagedLessonTypeId("");
        setManageError(caught instanceof Error ? caught.message : "That lesson couldn’t be opened.");
        setManageLoading(false);
      });
    }
  }, []);

  useEffect(() => {
    if (initialManageToken) openManaged(initialManageToken);
  }, [initialManageToken, openManaged]);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (cardReturn?.state !== "confirming") return;
    const token = cardReturn.token;
    let active = true;
    let attempts = 0;
    let timer = 0;
    const check = async () => {
      attempts += 1;
      try {
        // Only the returned lesson's token identifies this checkout. An
        // account with older confirmed lessons does not prove a new booking,
        // and every return Stripe is given carries it (`manage`).
        const confirmed = Boolean(token && (await fetchBooking(token)).booking.status === "confirmed");
        if (!active) return;
        if (confirmed) {
          setCardReturn((current) => current && { ...current, state: "confirmed" });
          // Your lessons is handed this read; it needs none of its own.
          refreshStudentInBackground();
          return;
        }
      } catch {
        // A dropped request is retried on the next tick.
      }
      if (!active) return;
      if (attempts >= 16) {
        setCardReturn((current) => current && { ...current, state: "slow" });
        return;
      }
      timer = window.setTimeout(check, 2500);
    };
    timer = window.setTimeout(check, 600);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [cardReturn?.state, cardReturn?.token, refreshStudentInBackground]);

  /*
   * Stripe tells the booking system a moment after the student is back, so
   * the lesson is read again a few times, as the account's own card return
   * waits, until it reads as on the card.
   */
  const lessonCardWaiting = lessonCardReturn?.state === "confirming" && Boolean(managed) && managedToken === lessonCardReturn.token
    ? lessonCardReturn : null;
  useEffect(() => {
    if (!lessonCardWaiting) return;
    const { token, weekly } = lessonCardWaiting;
    let active = true;
    const delays = [600, 2500, 5000, 8000];
    let timer = 0;
    const check = async (attempt: number) => {
      try {
        const fresh = await fetchBooking(token);
        if (!active) return;
        if (fresh.booking.paymentStatus === "scheduled") {
          transitionBooking(() => {
            setManaged(fresh);
            setManageMode("view");
            setManageOutcome(weekly
              ? `Card saved. Your weekly lessons are charged ${CHARGED_EACH}.`
              : `Card saved. This lesson is charged ${CHARGED_IT}.`);
            setLessonCardReturn(null);
          });
          refreshStudentInBackground();
          return;
        }
      } catch {
        // A dropped request is retried on the next tick.
      }
      if (!active) return;
      if (attempt + 1 >= delays.length) {
        setLessonCardReturn((current) => current && { ...current, state: "slow" });
        return;
      }
      timer = window.setTimeout(() => void check(attempt + 1), delays[attempt + 1]);
    };
    timer = window.setTimeout(() => void check(0), delays[0]);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [lessonCardWaiting, refreshStudentInBackground]);

  const availabilityLessonTypeId =
    isManagedReschedule && managed
      ? managedLessonTypeId || managed.booking.lessonType.id
      : lessonTypeId;
  const availabilityLocation = isManagedReschedule ? managedLocation : form.location;

  const resolvedManagedSeriesId = managedSeriesId ?? myBookings.find((booking) => booking.manageToken === managedToken)?.seriesId ?? null;
  const activeManagedSeries = resolvedManagedSeriesId
    ? lessonSeries.find((entry) => entry.id === resolvedManagedSeriesId) ?? null
    : null;
  /*
   * One Change and one Cancel on every lesson (11 November 2026, Dan); a
   * confirmed lesson of a running weekly repeat adds `This lesson | Every
   * week` to each. A lesson that can't be changed itself (past, or locked
   * inside the notice) still reaches its run's choices, with This lesson closed.
   * So does one whose payment or refund is still going through, which the
   * booking system leaves alone until it has.
   */
  const weeklyRun = Boolean(activeManagedSeries && managed?.booking.status === "confirmed");
  const paymentMoving = managed?.booking.status === "confirmed" && managed.booking.paymentStatus === "processing";
  const lessonChangeable = Boolean(managed && managed.booking.status === "confirmed" && Date.parse(managed.booking.endAt) > clock && !managed.changeLocked && !paymentMoving);
  const changingEveryWeek = manageMode === "reschedule-sequence";
  const runLessons = weeklyRun
    ? myBookings
        .filter((booking) => booking.seriesId === resolvedManagedSeriesId && booking.status === "confirmed" && Date.parse(booking.startAt) > clock)
        .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt))
    : [];
  // The two series endpoints use the current notice, even on free and
  // directly paid lessons. The individual fee flags use each lesson’s cap.
  const runKept = new Set(runLessons.filter(lesson =>
    changingEveryWeek && lesson.seriesChangeLate !== undefined ? lesson.seriesChangeLate :
    lesson.sameDayFeeApplies || lesson.changeLocked || Date.parse(lesson.startAt) - clock < noticeHours * 3_600_000 ||
    (manageMode === "confirm-cancel" && lesson.paymentStatus === "processing")
  ));
  // Some older consents only start notice on the lesson's Porto day.
  // For older replies and cancellations the individual fee flag alone
  // cannot settle an overnight decision (see isLateChange).
  const uncertain = new Set([...runKept].filter(lesson =>
    !(changingEveryWeek && lesson.seriesChangeLate !== undefined) &&
    !lesson.sameDayFeeApplies && !lesson.changeLocked && !lesson.paidByHand &&
    lesson.paymentStatus !== "processing" && portoDateKey(new Date(lesson.startAt)) !== todayKey
  ));
  const movingLessons = runLessons.filter(lesson => !runKept.has(lesson));
  const runFirst = movingLessons[0];
  const processing = changingEveryWeek && myBookings.some(lesson =>
    lesson.seriesId === resolvedManagedSeriesId && lesson.status === "confirmed" && lesson.paymentStatus === "processing"
  );
  const proposal = changingEveryWeek ? proposedStarts(movingLessons, selectedSlot) : null;
  const managedChangeIsEmpty = changingEveryWeek
    ? !runFirst || !proposal || !selectedManagedType || processing || movingLessons.every(lesson =>
        Date.parse(proposal.get(lesson) ?? "") === Date.parse(lesson.startAt) && managedLessonTypeId === lesson.lessonType.id && managedLocation === lesson.location)
    : Boolean(managed && selectedSlot === managed.booking.startAt &&
        (managedLessonTypeId || managed.booking.lessonType.id) === managed.booking.lessonType.id && managedLocation === managed.booking.location);
  // Only a new length is repriced. The student may have kept several rates
  // at one length, so don't quote the opened lesson's price for all of them.
  const managedPriceOf = (type: LessonType) => changingEveryWeek && movingLessons.some(lesson => lesson.lessonType.id !== type.id)
    ? managed?.durationPrices?.[type.duration_minutes] ?? type.price_cents
    : priceForLesson(type);
  const managedPrice = selectedManagedType ? managedPriceOf(selectedManagedType) : undefined;
  // A length change cannot rewrite a settled lesson, a payment in
  // progress or a free lesson that would become chargeable.
  const lengthConflict = changingEveryWeek && movingLessons.find(lesson => {
    if (lesson.lessonType.id === managedLessonTypeId) return false;
    if (lesson.paidByHand) return true;
    if (lesson.paymentStatus === "free") return managedPrice !== 0;
    return !["not_required", "scheduled"].includes(lesson.paymentStatus ?? "not_required");
  });
  function durationPriceLabel(type: LessonType) {
    const price = managedPriceOf(type);
    const mixed = changingEveryWeek && movingLessons.some(lesson =>
      lesson.lessonType.id === type.id && lesson.lessonType.priceCents !== price);
    return mixed ? "" : ` · ${formatPriceCents(price)}`;
  }

  // The lesson as it stands for this change: its time stays chosen until another is picked.
  const currentManaged = managed
    ? changingEveryWeek && runFirst
      ? { startAt: runFirst.startAt, endAt: runFirst.endAt, lessonTypeId: runFirst.lessonType.id }
      : { startAt: managed.booking.startAt, endAt: managed.booking.endAt, lessonTypeId: managed.booking.lessonType.id }
    : null;

  // The lesson being moved, so availability does not count it against itself.
  // The authenticated series lookup already ignores the whole run. Keep
  // the individual manage link out of that URL and its cache key.
  const movingToken = manageMode === "reschedule" ? managedToken : "";
  const movingSeriesId = changingEveryWeek ? resolvedManagedSeriesId ?? "" : "";

  const loadAvailability = useCallback(
    (signal?: AbortSignal) => {
      const request = ++availabilityVersion.current;
      const session = readSession();
      if (!availabilityLessonTypeId || !todayKey) {
        setSlotsByDate({});
        setLoadingSlots(false);
        return;
      }

      // The Worker clamps the requested range to the configured booking window.
      const accept = (slots: Record<string, Slot[]>) => {
        if (restoredStarts.current.length) {
          slotRecheck.current = restoredStarts.current;
          restoredStarts.current = [];
        }
        setSlotsByDate(slots);
      };
      const until = addDaysToKey(todayKey, MAX_BOOKING_HORIZON_DAYS);
      const moving = { manageToken: movingToken, seriesId: movingSeriesId, session: movingSeriesId ? readSession() : "", location: availabilityLocation };
      // Times fetched a moment ago (or ahead of time, while the page was idle)
      // show at once, with no "Checking what's free…" in between.
      const ready = peekAvailability(availabilityLessonTypeId, todayKey, until, moving);
      if (ready) {
        accept(ready.slotsByDate);
        setCurrentSlotOnlineOnly(ready.currentSlotOnlineOnly ?? false);
        setHorizonDays(ready.horizonDays || BOOKING_HORIZON_DAYS_FALLBACK);
        setLessonGapMinutes(Math.max(0, Number(ready.bufferMinutes) || 0));
        setAvailabilityError("");
        setLoadingSlots(false);
        setSlotsLoadedOnce(true);
        return;
      }

      setLoadingSlots(true);
      setAvailabilityError("");

      fetchAvailability(availabilityLessonTypeId, todayKey, until, signal, moving)
        .then((data) => {
          if (request !== availabilityVersion.current || signal?.aborted || readSession() !== session) return;
          accept(data.slotsByDate);
          setCurrentSlotOnlineOnly(data.currentSlotOnlineOnly ?? false);
          setHorizonDays(data.horizonDays || BOOKING_HORIZON_DAYS_FALLBACK);
          applyBookingTerms(data);
          setLessonGapMinutes(Math.max(0, Number(data.bufferMinutes) || 0));
        })
        .catch((error: Error) => {
          if (request !== availabilityVersion.current || signal?.aborted || readSession() !== session) return;
          setSlotsByDate({});
          setAvailabilityError(error.message);
        })
        .finally(() => {
          if (request === availabilityVersion.current && !signal?.aborted && readSession() === session) {
            setLoadingSlots(false);
            setSlotsLoadedOnce(true);
          }
        });
    },
    // availabilityRequest is a deliberate trigger: see where it is declared.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [availabilityLessonTypeId, todayKey, availabilityRequest, movingToken, movingSeriesId, availabilityLocation]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadAvailability(controller.signal);
    return () => {
      availabilityVersion.current += 1;
      controller.abort();
    };
  }, [loadAvailability]);

  /*
   * In Porto the free times leave out those Inês teaches only online. Read
   * beside them (the very request Online makes, so from its cache when it is
   * fresh), they mark the days that could still be had online. It is only a
   * read: nothing booked, moved or previewed changes, and if it fails or is
   * slow the calendar is simply as it would be without it.
   */
  const marksOnlineOnly = availabilityLocation === "porto" && ((intent === "book" && !managed) || isManagedReschedule);
  const onlineOnlyRequest = marksOnlineOnly && availabilityLessonTypeId && todayKey
    ? [availabilityLessonTypeId, todayKey, movingToken, movingSeriesId, availabilityRequest].join(" ")
    : "";
  const [onlineSlots, setOnlineSlots] = useState<{ request: string; slotsByDate: Record<string, Slot[]> } | null>(null);
  useEffect(() => {
    if (!onlineOnlyRequest) return;
    let live = true;
    const moving = { manageToken: movingToken, seriesId: movingSeriesId, session: movingSeriesId ? readSession() : "" };
    fetchAvailability(availabilityLessonTypeId, todayKey, addDaysToKey(todayKey, MAX_BOOKING_HORIZON_DAYS), undefined, moving)
      .then((data) => { if (live) setOnlineSlots({ request: onlineOnlyRequest, slotsByDate: data.slotsByDate }); })
      .catch(() => {});
    return () => { live = false; };
    // The request names everything this read depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onlineOnlyRequest]);
  const onlineSlotsByDate = useMemo(
    () => onlineSlots && onlineSlots.request === onlineOnlyRequest ? slotsByDateIn(onlineSlots.slotsByDate, viewZone) : null,
    [onlineSlots, onlineOnlyRequest, viewZone]
  );
  const portoStarts = useMemo(() => new Set(Object.values(slotsByDate).flat().map((slot) => slot.startAt)), [slotsByDate]);

  /*
   * While the page is idle, fetch what the next likely step needs, so it shows
   * at once rather than after a round trip: the other lessons on offer while
   * booking, the lesson a signed-in student would book next from their
   * lessons, and an open lesson's own free times for Change. Signed out, the
   * account form's code comes too, ready for the confirmation.
   */
  useEffect(() => {
    if (!todayKey || checkingSession || loadingSlots) return;
    const until = addDaysToKey(todayKey, MAX_BOOKING_HORIZON_DAYS);
    const wanted: { typeId: string; manageToken?: string }[] = [];
    if (managed) {
      if (!isManagedReschedule && lessonChangeable && managedToken) {
        wanted.push({ typeId: managed.booking.lessonType.id, manageToken: managedToken });
      }
    } else if (intent === "book") {
      for (const type of lessonTypes) {
        if (type.id !== lessonTypeId && (type.id !== "trial" || (offerTrial && !hasPriorBooking))) wanted.push({ typeId: type.id });
      }
    } else if (intent === "lessons" && student) {
      wanted.push({ typeId: defaultLessonChoice(false).typeId });
    }
    const signedOut = !student && intent === "book";
    if (!wanted.length && !signedOut) return;
    const run = () => {
      for (const { typeId, manageToken } of wanted) {
        if (typeId) void fetchAvailability(typeId, todayKey, until, undefined, { manageToken, location: availabilityLocation }).catch(() => {});
      }
      // A chunk that fails here is asked for again, with its own Try again,
      // when the sign-in shows.
      if (signedOut) loadAuthPanel().catch(() => {});
      if (student && !student.residence) loadResidenceSelect().catch(() => {});
    };
    const idle = window.requestIdleCallback ? window.requestIdleCallback(run, { timeout: 2000 }) : window.setTimeout(run, 400);
    return () => {
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
    };
  // defaultLessonChoice reads the lesson types and preferences listed here.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayKey, checkingSession, loadingSlots, managed, lessonChangeable, isManagedReschedule, managedToken, intent, lessonTypes, lessonTypeId, offerTrial, hasPriorBooking, student, preferredLessonTypeId, availabilityLocation]);

  const calendarBookings = myBookings
    .filter((booking) => booking.status === "confirmed" && Date.parse(booking.endAt) > clock)
    .sort((a, b) => a.startAt.localeCompare(b.startAt));
  if (
    managed &&
    Date.parse(managed.booking.endAt) > clock &&
    managed.booking.status === "confirmed" &&
    !calendarBookings.some((booking) => booking.reference === managed.booking.reference)
  ) {
    calendarBookings.push({
      reference: managed.booking.reference,
      status: managed.booking.status,
      startAt: managed.booking.startAt,
      endAt: managed.booking.endAt,
      location: managed.booking.location,
      notes: managed.booking.notes,
      lessonType: managed.booking.lessonType,
      isPast: managed.isPast,
      sameDayFeeApplies: managed.sameDayFeeApplies,
      sameDayFeeCents: managed.booking.sameDayFeeCents,
      minimumNoticeHours: managed.booking.minimumNoticeHours,
      sameDayFeeAutomatic: managed.sameDayFeeAutomatic,
      changeLocked: managed.changeLocked,
      paymentStatus: managed.booking.paymentStatus,
      paidByHand: managed.booking.paidByHand,
      seriesId: null,
      manageToken: managedToken
    });
  }
  const activeLessonSeriesIds = new Set(lessonSeries.map((entry) => entry.id));
  const isWeeklyLesson = (booking: MyBooking) => Boolean(booking.seriesId && activeLessonSeriesIds.has(booking.seriesId));
  const nextLesson = calendarBookings[0] ?? null;
  // A returning student books where their latest lesson was.
  const lastLocation: "online" | "porto" = [...myBookings]
    .filter((booking) => booking.status === "confirmed")
    .sort((a, b) => b.startAt.localeCompare(a.startAt))[0]?.location === "porto" ? "porto" : "online";

  const isLessonsCalendarOverview = intent === "lessons" && !isManagedReschedule;
  // Your lessons keeps each lesson on its own clock's day. While a time is
  // being chosen, the lessons already booked are on the one clock the
  // calendar names, beside the free times they have to fit between.
  const calendarZoneOf = (booking: MyBooking) => (isLessonsCalendarOverview ? zoneOf(booking) : viewZone);
  const lessonDateKey = (booking: MyBooking) => dateKeyIn(new Date(booking.startAt), calendarZoneOf(booking));
  const allBookingsByDate = calendarBookings.reduce<Record<string, MyBooking[]>>((dates, booking) => {
    const key = lessonDateKey(booking);
    (dates[key] ??= []).push(booking);
    return dates;
  }, {});
  const weekHasFreeTime = (week: BookingWeek) => week.cells.some(cell => viewSlotsByDate[cell.key]?.length);
  // A slot near midnight in Porto can fall beyond the nominal final date on
  // the student's clock. Keep a boundary week there only if it contains a slot.
  const endKey = viewTodayKey && addDaysToKey(viewTodayKey, horizonDays);
  const allCalendarWeeks = viewTodayKey
    ? buildBookingWeeks(viewTodayKey, horizonDays + 2).filter(week => week.key <= endKey || weekHasFreeTime(week))
    : [];
  const firstRelevantWeek = allCalendarWeeks.findIndex((week) =>
    week.cells.some((cell) => Boolean(viewSlotsByDate[cell.key]?.length || allBookingsByDate[cell.key]?.length))
  );
  const currentWeekHasBooking = Boolean(
    allCalendarWeeks[0]?.cells.some((cell) => Boolean(allBookingsByDate[cell.key]?.length))
  );
  const todayWeekday = viewTodayKey ? new Date(`${viewTodayKey}T12:00:00Z`).getUTCDay() : -1;
  const startsOnClosedWeekend = (todayWeekday === 0 || todayWeekday === 6) && !currentWeekHasBooking;
  const uncappedCalendarWeeks =
    availabilityLessonTypeId && firstRelevantWeek > 0
      ? allCalendarWeeks.slice(firstRelevantWeek)
      : !availabilityLessonTypeId && startsOnClosedWeekend
        ? allCalendarWeeks.slice(1)
        : allCalendarWeeks;
  // Keep the usual page count unless a free date needs the final partial week.
  const horizonWeekCount = Math.ceil(horizonDays / 7);
  const bookingRangeWeeks = uncappedCalendarWeeks.filter((week, index) => index < horizonWeekCount || weekHasFreeTime(week));
  // Your lessons pages the same way, from this week through the horizon or to
  // the last booked lesson if that is later (an ongoing run is kept twelve
  // weeks ahead), so every lesson can be reached from the calendar.
  // A lesson can still be ahead in Porto after the student's week has turned,
  // or be happening now across midnight. Keep its own date reachable.
  const bookedDates = Object.keys(allBookingsByDate).sort();
  const lastLessonKey = bookedDates.at(-1) ?? "";
  const lastHorizonWeek = allCalendarWeeks[horizonWeekCount - 1]?.key ?? "";
  const lessonsRangeWeeks = viewTodayKey
    ? buildBookingWeeks(viewTodayKey, Math.max(horizonDays, lastLessonKey ? daysBetween(viewTodayKey, lastLessonKey) : 0), bookedDates[0])
        .filter(week => week.key <= lastHorizonWeek || week.key <= lastLessonKey)
    : [];
  const rangeWeeks = isLessonsCalendarOverview ? lessonsRangeWeeks : bookingRangeWeeks;
  const calendarPages: BookingWeek[][] = [];
  for (let index = 0; index < rangeWeeks.length; index += CALENDAR_PAGE_WEEKS) {
    calendarPages.push(rangeWeeks.slice(index, index + CALENDAR_PAGE_WEEKS));
  }
  const pageAnchor = calendarPageStart || (selectedDate ? weekKeyOf(selectedDate) : "");
  const calendarPageIndex = Math.max(
    0,
    pageAnchor ? calendarPages.findIndex((page) => page.some((week) => week.key === pageAnchor)) : 0
  );
  const pagedCalendarWeeks = calendarPages[calendarPageIndex] ?? [];
  const pageFirstKey = pagedCalendarWeeks[0]?.cells[0]?.key ?? "";
  const pageLastKey = pagedCalendarWeeks.at(-1)?.cells.at(-1)?.key ?? "";
  const laterLessonCount = isLessonsCalendarOverview && pageLastKey
    ? calendarBookings.filter((booking) => lessonDateKey(booking) > pageLastKey).length
    : 0;
  const selectedCalendarWeek = selectedDate
    ? rangeWeeks.find((week) => week.cells.some((cell) => cell.key === selectedDate))
    : undefined;
  const visibleCalendarWeekCount = calendarWeekCount === 1 && !selectedCalendarWeek ? CALENDAR_PAGE_WEEKS : calendarWeekCount;
  // A Porto week can cross two local calendar weeks. Keep both reachable for
  // a second weekly time; selectableSlots still enforces the Porto week.
  const restrictedPortoWeek = !managed && bookingKind === "recurring" && savedChoices.length
    ? portoWeekKey(savedChoices[0].startAt) : "";
  const restrictedWeeks = restrictedPortoWeek ? new Set([
    weekKeyOf(dateKeyIn(new Date(portoTimeToUtc(restrictedPortoWeek, "00:00")), viewZone)),
    weekKeyOf(dateKeyIn(new Date(Date.parse(portoTimeToUtc(addDaysToKey(restrictedPortoWeek, 7), "00:00")) - 1), viewZone))
  ]) : null;
  const displayedCalendarWeeks = restrictedWeeks
    ? rangeWeeks.filter((week) => restrictedWeeks.has(week.key))
    : visibleCalendarWeekCount === 1 && selectedCalendarWeek
      ? [selectedCalendarWeek]
      : pagedCalendarWeeks;
  const returnCalendarWeekCount = visibleCalendarWeekCount === 1 ? CALENDAR_PAGE_WEEKS : null;
  const calendarMonthsLabel = calendarMonths(displayedCalendarWeeks);
  const visibleCalendarDates = new Set(displayedCalendarWeeks.flatMap((week) => week.cells.map((cell) => cell.key)));
  // Where a pointer can hover, the next lesson is read off the calendar: its
  // day stands out and hovering shows the details. The row above the calendar
  // is for narrow cards, and for a next lesson beyond the first four
  // weeks, where the calendar can't show it.
  const nextLessonKey = nextLesson ? lessonDateKey(nextLesson) : "";
  const nextLessonOnFirstPage = Boolean(
    nextLessonKey && calendarPages[0]?.some((week) => week.cells.some((cell) => cell.key === nextLessonKey))
  );
  const calendarWindowBookings = calendarBookings.filter((booking) =>
    visibleCalendarDates.has(lessonDateKey(booking))
  );
  const bookingsByDate = calendarWindowBookings.reduce<Record<string, MyBooking[]>>((dates, booking) => {
    const key = lessonDateKey(booking);
    (dates[key] ??= []).push(booking);
    return dates;
  }, {});
  const selectionWeek = !managed && bookingKind === "recurring" && savedChoices.length
    ? portoWeekKey(savedChoices[0].startAt) : "";
  const lessonGapMs = lessonGapMinutes * 60000;
  const keepSelectable = (slots: Slot[]) => slots.filter((slot) => managed || intent !== "book" || (
    (!selectionWeek || portoWeekKey(slot.startAt) === selectionWeek) &&
    !savedChoices.some((choice) =>
      Date.parse(choice.startAt) < Date.parse(slot.endAt) + lessonGapMs &&
      Date.parse(choice.endAt) + lessonGapMs > Date.parse(slot.startAt))
  ));
  const selectableSlots = (date: string) => keepSelectable(viewSlotsByDate[date] ?? []);
  // Free online but not in Porto, while In Porto is chosen; never choosable here.
  const onlineOnlySlots = (date: string) => !onlineSlotsByDate || loadingSlots || availabilityError
    ? []
    : keepSelectable((onlineSlotsByDate[date] ?? []).filter((slot) => !portoStarts.has(slot.startAt)));
  const dayOnlineOnly = selectedDate ? onlineOnlySlots(selectedDate) : [];
  const onlineOnlyOnScreen = Boolean(onlineSlotsByDate) && displayedCalendarWeeks.some((week) =>
    week.cells.some((cell) => !selectableSlots(cell.key).length && onlineOnlySlots(cell.key).length));
  const rawDaySlots = selectedDate ? selectableSlots(selectedDate) : [];
  // Until a day is chosen the times panel waits out of sight, so a window with
  // nothing free says so on the calendar itself.
  // A failed lookup says nothing about the weeks: its own alert shows instead.
  const nothingFree = !loadingSlots && !availabilityError &&
    !(restrictedWeeks ? displayedCalendarWeeks : rangeWeeks).some((week) => week.cells.some((cell) => selectableSlots(cell.key).length));
  const noFreeTimes = nothingFree && intent === "book" && !managed && !selectedDate && Boolean(lessonType);
  // The lesson's own time still stands on its day, so a change says so here.
  const noOtherTimes = nothingFree && isManagedReschedule && Boolean(selectedManagedType);
  const managedDate = currentManaged ? dateKeyIn(new Date(currentManaged.startAt), viewZone) : "";
  const shouldShowCurrentManagedSlot = Boolean(
    managed &&
    currentManaged &&
    manageMode === "reschedule" &&
    selectedDate === managedDate &&
    (managedLessonTypeId || currentManaged.lessonTypeId) === currentManaged.lessonTypeId &&
    !(managedLocation === "porto" && managed.booking.location === "online" && currentSlotOnlineOnly) &&
    !rawDaySlots.some((slot) => slot.startAt === currentManaged.startAt)
  );
  const daySlots = shouldShowCurrentManagedSlot && currentManaged
    ? [
        ...rawDaySlots,
        { startAt: currentManaged.startAt, endAt: currentManaged.endAt }
      ].sort((a, b) => a.startAt.localeCompare(b.startAt))
    : rawDaySlots;
  const managedStartAt = shouldShowCurrentManagedSlot && currentManaged ? currentManaged.startAt : "";
  const currentStartAt = currentManaged?.startAt ?? "";
  const currentLessonTypeId = currentManaged?.lessonTypeId ?? "";
  useEffect(() => {
    if (!managed || !isManagedReschedule || loadingSlots || availabilityError || !selectedSlot) return;
    const keepingTime = !changingEveryWeek && selectedSlot === currentStartAt &&
      (managedLessonTypeId || currentLessonTypeId) === currentLessonTypeId &&
      !(managedLocation === "porto" && managed.booking.location === "online" && currentSlotOnlineOnly);
    if (!keepingTime && !Object.values(slotsByDate).some(slots => slots.some(slot => slot.startAt === selectedSlot))) setSelectedSlot("");
  }, [managed, isManagedReschedule, changingEveryWeek, loadingSlots, availabilityError, selectedSlot, managedLessonTypeId, managedLocation, currentSlotOnlineOnly, slotsByDate, currentStartAt, currentLessonTypeId]);
  const managedChangeDabs: string[] = [];
  if (managed && manageMode === "reschedule" && selectedSlot && !managedChangeIsEmpty) {
    const previous = managed.booking.lessonType.priceCents;
    const difference = selectedManagedType && managedPrice !== undefined && !managed.booking.paidByHand && managed.booking.paymentStatus !== "free"
      ? managedPrice - previous : 0;
    if (difference && managedPrice !== undefined) {
      managedChangeDabs.push(`Lesson price ${formatPriceCents(previous)} → ${formatPriceCents(managedPrice)} (${formatPriceCents(Math.abs(difference))} ${difference > 0 ? "more" : "less"})`);
    }
    if (managedNoticeHours && lateFeeCents && !managed.booking.paidByHand) {
      const deadline = new Date(Date.parse(selectedSlot) - managedNoticeHours * 3600000);
      if (deadline.getTime() > clock) managedChangeDabs.push(`Free changes to the new time until ${formatShortDay(deadline.toISOString(), viewZone)}, ${lessonTime(deadline.toISOString(), viewZone)}`);
    }
    if (selectedSlot !== managed.booking.startAt) managedChangeDabs.push(`Moves to ${formatShortDay(selectedSlot, viewZone)} at ${lessonTime(selectedSlot, viewZone)}`);
    // A length whose price moves with it is already said by the price's line.
    if (!difference && selectedManagedType && selectedManagedType.id !== managed.booking.lessonType.id) {
      managedChangeDabs.push(`Becomes ${selectedManagedType.duration_minutes} mins`);
    }
    if (managedLocation !== managed.booking.location) managedChangeDabs.push(managedLocation === "online" ? "Moves online" : `Moves to ${LESSON_AREA}`);
  }
  /*
   * Inês's day divides at 14:00 in Porto. On another clock it divides at that
   * same moment, unless her day runs across the student's midnight, when it
   * divides at their noon instead. Named in the shown clock, from the earliest
   * start in the loaded weeks to the latest, in whole hours so a 90-minute
   * lesson's earlier last start does not move them.
   */
  const timeHalves = useMemo(() => {
    const starts = Object.values(slotsByDate).flat().map((slot) => slot.startAt);
    if (managedStartAt) starts.push(managedStartAt);
    if (!starts.length) return null;
    const clocks = starts.map((startAt) => formatSlotTime(startAt, viewZone)).sort();
    let split = DAY_SPLIT;
    if (viewZone !== BOOKING_TIME_ZONE) {
      const portoClocks = starts.map((startAt) => formatSlotTime(startAt)).sort();
      const reference = todayKey || portoDateKey(new Date());
      const shown = (portoClock: string) => {
        try {
          return formatSlotTime(portoTimeToUtc(reference, portoClock), viewZone);
        } catch {
          return "";
        }
      };
      const wraps = shown(portoClocks[0]) > shown(portoClocks[portoClocks.length - 1]);
      split = wraps ? "12:00" : shown(DAY_SPLIT) || "12:00";
    }
    const early = clocks.filter((clock) => clock < split);
    const late = clocks.filter((clock) => clock >= split);
    if (!early.length || !late.length) return null;
    const upToHour = (clock: string) =>
      clock.endsWith(":00") ? clock : `${String(Number(clock.slice(0, 2)) + 1).padStart(2, "0")}:00`;
    return { first: `${early[0].slice(0, 2)}:00`, last: upToHour(late[late.length - 1]), split };
  }, [slotsByDate, managedStartAt, viewZone, todayKey]);
  // Keep the reviewed time through availability and price refreshes. New
  // objects for the same time must not trigger another weekly preview.
  const reviewedMinutes = step === "details" && !managed ? lessonType?.duration_minutes : null;
  const reviewedSlot = useMemo(() => selectedSlot && reviewedMinutes
    ? { startAt: selectedSlot, endAt: new Date(Date.parse(selectedSlot) + reviewedMinutes * 60000).toISOString() }
    : null, [selectedSlot, reviewedMinutes]);
  const chosen = reviewedSlot ?? daySlots.find((slot) => slot.startAt === selectedSlot);
  const bookingChoices = useMemo(() => [...savedChoices, ...(chosen ? [chosen] : [])].sort((a, b) => a.startAt.localeCompare(b.startAt)), [savedChoices, chosen]);
  // Choosing a replacement time, or any reset of the selection, ends a change.
  const activeChange = changingChoice && !selectedSlot ? changingChoice : null;
  const choiceStarts = useMemo(() => bookingChoices.map((choice) => choice.startAt), [bookingChoices]);
  const choiceKey = choiceStarts.join(",");
  const selectedDayBookings = selectedDate ? bookingsByDate[selectedDate] ?? [] : [];
  const isConfirmingBooking = step === "details" && Boolean(lessonType && chosen) && !managed;
  if (choicesOpen && !isConfirmingBooking) setChoicesOpen(false);
  // An expired bearer is only discovered after the account read. An explicit
  // lessons destination still needs sign-in when that read clears the token;
  // an interrupted read with a retained bearer keeps its retry/error state.
  // Signed in from the lessons panel or a link from an email: Your lessons.
  // Storing the session already asked for the account (the session listener).
  const enterLessons = (signedIn: Student) => {
    setSignInLinkError("");
    transitionBooking(() => {
      setStudent(signedIn);
      setShowAccountSignIn(false);
      // The homework they came for, or were in the middle of.
      setAccountView((view) => view === "homework" ? view : "upcoming");
      setUpcomingRequestKey((current) => current + 1);
    });
  };
  // A lesson opened from its emailed link carries its own key: changing it
  // never asks for an account.
  const needsLessonsSignIn = intent === "lessons" && !student && !managedToken && (
    showAccountSignIn || !checkingSession && !readSession()
  );
  // A signed-in student's first visit draws Your lessons straight away, its
  // lessons filling in when the account arrives (LessonsLoading).
  const lessonsLoading = checkingSession && hasStoredSession && !managed && Boolean(todayKey) &&
    (intent === "choose" || intent === "lessons");
  const welcomeEmailReady = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(welcomeEmail.trim());
  const showWorkflowCalendar =
    !pendingSignIn &&
    !lessonsLoading &&
    // A first-visit step has Your lessons to itself until it is done.
    !(intent === "lessons" && accountStep) &&
    !isConfirmingBooking &&
    !needsLessonsSignIn &&
    ((intent === "lessons" && accountView === "upcoming" && loadedAccount) ||
      Boolean(intent === "book" && lessonType) ||
      Boolean(managed));
  useEffect(() => {
    if (intent !== "book" || !lessonTypeId || managed || managedToken || checkingSession || !lessonType) return;
    if (student || readSession() || confirmation || payment) {
      saveDraft(null);
      return;
    }
    saveDraft({
      type: lessonTypeId, date: selectedDate, starts: choiceStarts,
      location: form.location, repeat: form.repeat, reviewing: isConfirmingBooking
    });
  }, [intent, lessonTypeId, lessonType, managed, managedToken, checkingSession, student, confirmation, payment, selectedDate, choiceStarts, form.location, form.repeat, isConfirmingBooking]);

  const firstFree = Object.keys(viewSlotsByDate).sort().find((key) => viewSlotsByDate[key].length);
  useLayoutEffect(() => {
    if (!firstDay.current || intent !== "book" || managed || loadingSlots || !firstFree || checkingSession) return;
    firstDay.current = false;
    setHasAutoPickedDay(true);
    if (!selectedDate && !savedChoices.length && !calendarPageStart && step === "day") {
      setSelectedDate(firstFree);
      setStep("time");
    }
  }, [intent, managed, loadingSlots, firstFree, checkingSession, selectedDate, savedChoices.length, calendarPageStart, step]);

  const bookingDateChosen = intent === "book" && !managed && Boolean(selectedDate && lessonType);
  // On initial arrival, desktop will open the first free day beside the calendar
  // as soon as slots arrive; keep the two-column grid reserved until availability
  // has resolved (including the frame between arrival and auto-selection) so the
  // calendar never shifts sideways once availability lands.
  const initialBookingLoading = intent === "book" && !managed && !selectedDate && !hasAutoPickedDay &&
    !availabilityError && !savedChoices.length && !calendarPageStart && step === "day" &&
    !(showAccountSignIn && !student) && (loadingSlots || Boolean(firstFree) || !slotsLoadedOnce);
  const manageDialogOpen = Boolean(manageLoading || manageError || managed);
  const rebookOffered = Boolean(managed && managed.booking.status === "cancelled" && managed.canRebook && managed.rebookPriceCents !== undefined);
  const offersAccountLink = Boolean(managed && !student && postpay && managed.booking.addedByTeacher &&
    managed.booking.paymentStatus === "not_required" && !managed.booking.paidByHand && managed.booking.studentEmail);
  // The lesson's own read decides; a lesson changed since on this page is asked again by the press.
  const lessonCardOffer = managed?.cardOffer && managed.booking.status === "confirmed" && managed.booking.paymentStatus === "not_required"
    ? managed.cardOffer : null;
  // Not while a card from Stripe is still being confirmed for it.
  const offersLessonCard = Boolean(lessonCardOffer) && lessonCardReturn?.state !== "confirming";
  const lessonPreview = manageLoading && managePreview?.manageToken === managedToken ? managePreview : null;
  const regularLessonTypes = lessonTypes.filter((type) => type.id !== "trial");
  const trialLessonType = lessonTypes.find((type) => type.id === "trial") ?? null;
  const panelMotionKey = showAccountSignIn && !student
    ? "sign-in"
    : managed && isManagedReschedule
      ? `managed-${managed.booking.reference}-reschedule`
      : `calendar-${selectedDate || "none"}-${lessonTypeId || "none"}`;

  /*
   * Which weeks a repeat would actually take, asked for before anything is
   * booked. A student who picks eight weeks and gets seven should learn that
   * while they can still change their mind, not from the confirmation email.
   */
  const previewRequest = useMemo(() => {
    if (form.repeat === "once" || !isConfirmingBooking) return null;
    return { starts: choiceStarts, lessonType: lessonTypeId, weeks: form.repeat, location: form.location,
      studentId: student?.id, attempt: previewAttempt };
  }, [choiceStarts, lessonTypeId, form.repeat, form.location, student?.id, previewAttempt, isConfirmingBooking]);
  const [previewResult, setPreviewResult] = useState<{
    request: NonNullable<typeof previewRequest>;
    dates: { bookable: string[]; skipped: string[] } | null;
    error: string;
  } | null>(null);
  // A previous reply must never enable a new selection, even before its effect runs.
  const currentPreview = previewResult?.request === previewRequest ? previewResult : null;
  const seriesPreview = currentPreview?.dates ?? null;
  const datesReady = form.repeat === "once" || Boolean(seriesPreview);
  useEffect(() => {
    if (!previewRequest) return;
    let cancelled = false;
    const { starts, lessonType, weeks, location } = previewRequest;
    Promise.all(starts.map((startAt) => previewSeries(readSession(), { lessonType, startAt, weeks, location })))
      .then((results) => {
        if (cancelled) return;
        if (results.some((result, index) => !result.bookable.some(start => Date.parse(start) === Date.parse(starts[index])))) {
          setPreviewResult({ request: previewRequest, dates: null, error: "A starting time is no longer free. Please choose another time." });
          return;
        }
        const dates = { bookable: results.flatMap((result) => result.bookable).sort(), skipped: results.flatMap((result) => result.skipped).sort() };
        setPreviewResult({ request: previewRequest, dates, error: "" });
      })
      .catch(() => {
        if (!cancelled) setPreviewResult({ request: previewRequest, dates: null, error: "We couldn’t check the later weeks just now." });
      });

    return () => {
      cancelled = true;
    };
  }, [previewRequest]);

  useEffect(() => { setPaymentConsent(false); }, [
    choiceKey, lessonType?.id, lessonType?.price_cents, form.location, form.repeat, student?.id,
    seriesPreview, noticeHours, lateFeeCents, noShowFeeCents
  ]);

  // A lesson at a price Inês set to €0 asks for no card and no agreement to pay.
  const freeLesson = lessonType?.price_cents === 0;
  const needsPaymentConsent = postpay && !freeLesson;
  // An online lesson is taxed where the student lives, so booking one asks
  // them, each time, prefilled with what they said last (28 November 2026,
  // Dan: "we should make them have to decide"). Only where the Worker can
  // keep the answer: an account that says nothing about it is not asked.
  const asksResidence = form.location === "online" && typeof student?.residence === "string";
  const savedResidence = student?.residence ?? "";
  const residence = residenceDraft && residenceDraft.studentId === student?.id && residenceDraft.over === savedResidence
    ? residenceDraft.code
    : savedResidence;
  const canSubmit =
    Boolean(chosen && lessonType && student) &&
    !submitting &&
    (!asksResidence || Boolean(residence)) &&
    (lessonType?.id === "trial" || ratesReady) &&
    datesReady &&
    !availabilityError && !loadingSlots &&
    // Paused card payments never stand in the way of a free lesson, and
    // neither does not yet knowing how lessons are paid.
    (freeLesson || postpay !== null) &&
    (!needsPaymentConsent || paymentConsent);

  useEffect(() => {
    if (!slotRecheck.current.length || loadingSlots) return;
    // A failed reload says nothing about the times; its own error shows, and
    // booking re-checks every time anyway.
    if (loadError) return;
    slotRecheck.current = [];
    // The student may have opened Add/Change while the lookup failed. Validate
    // today's selection on every step, rather than the starts captured before
    // those edits, and update saved durations before offering another time.
    const kept = [...new Set([...savedChoices.map((choice) => choice.startAt), ...(selectedSlot ? [selectedSlot] : [])])];
    const fresh = (startAt: string) =>
      (slotsByDate[portoDateKey(new Date(startAt))] ?? []).find((slot) => slot.startAt === startAt);
    const taken = kept.filter((startAt) => !fresh(startAt));
    // Check the whole selection too: individually free starts can overlap
    // one another after a longer lesson or a changed gap is applied.
    const accepted: Slot[] = [];
    const overlapping: string[] = [];
    for (const slot of kept.flatMap((startAt) => {
      const found = fresh(startAt);
      return found ? [found] : [];
    }).sort((a, b) => a.startAt.localeCompare(b.startAt))) {
      if (accepted.some((other) =>
        Date.parse(other.startAt) < Date.parse(slot.endAt) + lessonGapMs &&
        Date.parse(other.endAt) + lessonGapMs > Date.parse(slot.startAt)
      )) overlapping.push(slot.startAt);
      else accepted.push(slot);
    }
    const rejected = [...taken, ...overlapping];
    const allowed = new Set(accepted.map((slot) => slot.startAt));
    // Saved lessons take the new length's end times and lose invalid starts.
    setSavedChoices((current) => current.flatMap((choice) => {
      const slot = fresh(choice.startAt);
      return slot && allowed.has(choice.startAt) ? [slot] : [];
    }));
    if (!rejected.length) return;
    setPaymentConsent(false);
    if (rejected.includes(selectedSlot)) {
      setSelectedSlot("");
      goTo("time");
    }
    // A day with nothing at this length says so itself, in the times' place.
    const day = selectedSlot && dateKeyIn(new Date(selectedSlot), viewZone);
    if (rejected.length === 1 && rejected[0] === selectedSlot &&
      !Object.values(slotsByDate).flat().some((slot) => dateKeyIn(new Date(slot.startAt), viewZone) === day)) {
      setSlotNotice("");
      return;
    }
    const describe = (starts: string[], reason: string) => starts.length
      ? `${starts.map((startAt) => `${formatLongDate(startAt, viewZone)}, ${lessonTime(startAt, viewZone)}`).join("; ")} ${starts.length === 1 ? "is" : "are"} ${reason}.`
      : "";
    setSlotNotice([
      describe(taken, "not free for this lesson"),
      describe(overlapping, "too close to another chosen lesson"),
      rejected.includes(selectedSlot) ? "Choose another time." : `${rejected.length === 1 ? "It came" : "They came"} off your selection.`
    ].filter(Boolean).join(" "));
  }, [loadingSlots, slotsByDate, selectedSlot, step, loadError, lessonGapMs, savedChoices, viewZone, lessonTime]);

  useEffect(() => {
    if (!isConfirmingBooking) return;
    const frame = requestAnimationFrame(() => {
      document.getElementById("booking-step-heading")?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [isConfirmingBooking]);

  // The week's idiom is painted under the booking, by a painter that is fetched once a time is chosen.
  useEffect(() => {
    if (expressionOfTheWeek && selectedSlot) loadWeekExpression().catch(() => {});
  }, [expressionOfTheWeek, selectedSlot]);

  /*
   * The confirmation mounts its region and its text in one commit, which is the
   * case a live region is least reliable at announcing. Moving focus to the
   * heading is what the step changes already do, and it works here for the same
   * reason: it says the thing and puts the reader at the top of it.
   */
  useEffect(() => {
    if (!confirmation) return;
    const frame = requestAnimationFrame(() => document.getElementById("booking-success-heading")?.focus({ preventScroll: true }));
    orientTo("booking-success");
    return () => cancelAnimationFrame(frame);
  }, [confirmation]);

  function goTo(next: Step) {
    setStep(next);
    setSubmitError("");
    if (next === "details") {
      // The selected cards are now the review itself, so reveal their top.
      // Focus moves to the confirmation heading separately without dragging
      // the viewport past the choices the student has just made.
      orientTo("booking-confirmation-stage");
    } else if (next === "time") {
      orientTo("booking-next-step", true, true);
    } else if (next === "day") {
      orientTo("lesson-calendar");
    }
  }

  /** The lesson a booking starts from: the trial for a first-time visitor. */
  function defaultLessonChoice(trialOffered: boolean): { kind: Exclude<BookingKind, "">; typeId: string } {
    const trial = lessonTypes.find((type) => type.id === "trial");
    const regular = lessonTypes.filter((type) => type.id !== "trial");
    if (trial && trialOffered && !hasPriorBooking && !preferredLessonTypeId) return { kind: "trial", typeId: trial.id };
    return { kind: "once", typeId: regular.find((type) => type.id === preferredLessonTypeId)?.id ?? regular[0]?.id ?? "" };
  }

  // Quiet waitlist state for the booking calendar when no free times show.
  const [waitlistOpen, setWaitlistOpen] = useState(false);
  const [waitlistEmail, setWaitlistEmail] = useState("");
  const [waitlistName, setWaitlistName] = useState("");
  const [waitlistWindow, setWaitlistWindow] = useState<"any" | "morning" | "afternoon" | "evening">("any");
  const [waitlistBusy, setWaitlistBusy] = useState(false);
  const [waitlistError, setWaitlistError] = useState("");
  // Notify me or Remove me, whichever stands in the waitlist's row.
  const waitlistButton = useRef<HTMLButtonElement>(null);
  const [waitlistJoined, setWaitlistJoined] = useState<{ id: string; token: string; lessonTypeId: string } | null>(null);

  /** One-tap "Book again · usual time" straight into the confirmation step. */
  function startUsualSlotBooking() {
    const usual = loadedAccount?.usualSlot;
    if (!usual || !usual.bookable || !usual.nextStartAt) return;
    const type = lessonTypes.find((entry) => entry.id === usual.lessonTypeId);
    const chosenTypeId = type?.id ?? usual.lessonTypeId;
    const kind: BookingKind = chosenTypeId === "trial" ? "trial" : "once";
    const slotZone = usual.location === "porto" ? BOOKING_TIME_ZONE : studentZone;
    const slotDate = dateKeyIn(new Date(usual.nextStartAt), slotZone);
    transitionBooking(() => {
      setIntent("book");
      setOfferTrial(false);
      setShowAccountSignIn(false);
      setManaged(null);
      setManagedToken("");
      setManagedLessonTypeId("");
      setManageMode("view");
      setBookingKind(kind);
      setLessonTypeId(chosenTypeId);
      setForm({ ...emptyForm, location: usual.location });
      setSelectedDate(slotDate);
      setSelectedSlot(usual.nextStartAt!);
      setSavedChoices([]);
      setChangingChoice(null);
      setSlotNotice("");
      setCalendarWeekCount(CALENDAR_PAGE_WEEKS);
      setCalendarPageStart("");
      setStep("details");
      setSubmitError("");
      setResidenceDraft(null);
    });
    orientTo("booking-confirmation-stage", true);
  }

  async function submitWaitlist(event: FormEvent) {
    event.preventDefault();
    if (waitlistBusy || !lessonType) return;
    const giveFocus = holdFocus();
    const session = readSession();
    if (!session && !waitlistEmail.trim()) {
      setWaitlistError("Enter your email address.");
      return;
    }
    setWaitlistBusy(true);
    setWaitlistError("");
    try {
      const result = await joinWaitlist(
        {
          lessonTypeId: lessonType.id,
          preferredWindow: waitlistWindow,
          mode: form.location,
          timezone: studentZone,
          ...(!session ? { email: waitlistEmail.trim(), name: waitlistName.trim() || undefined } : {}),
        },
        session || undefined,
      );
      setWaitlistJoined({ id: result.entry.id, token: result.unsubscribeToken, lessonTypeId: result.entry.lessonTypeId });
      setWaitlistOpen(false);
    } catch (caught) {
      setWaitlistError(caught instanceof Error ? caught.message : "We couldn’t add you to the waitlist. Please try again.");
    } finally {
      setWaitlistBusy(false);
      giveFocus(() => waitlistButton.current);
    }
  }

  async function removeFromWaitlist() {
    if (waitlistBusy || !waitlistJoined) return;
    const giveFocus = holdFocus();
    setWaitlistBusy(true);
    setWaitlistError("");
    try {
      await leaveWaitlist(waitlistJoined.id, { session: readSession() || undefined, token: waitlistJoined.token });
      setWaitlistJoined(null);
    } catch (caught) {
      setWaitlistError(caught instanceof Error ? caught.message : "We couldn’t remove you from the waitlist. Please try again.");
    } finally {
      setWaitlistBusy(false);
      giveFocus(() => waitlistButton.current);
    }
  }

  function startBookingJourney(date = "") {
    const trialOffered = !student && !isReturningDevice();
    const choice = lessonTypes.length ? defaultLessonChoice(trialOffered) : null;
    transitionBooking(() => {
      setIntent("book");
      setOfferTrial(trialOffered);
      setShowAccountSignIn(false);
      setManaged(null);
      setManagedToken("");
      setManagedLessonTypeId("");
      setManageMode("view");
      setBookingKind(choice?.kind ?? "");
      setLessonTypeId(choice?.typeId ?? "");
      setSelectedDate(date);
      setSelectedSlot("");
      setSavedChoices([]);
      setChangingChoice(null);
      setSlotNotice("");
      setCalendarWeekCount(CALENDAR_PAGE_WEEKS);
      setCalendarPageStart("");
      setStep(date ? "time" : "day");
      setForm({ ...emptyForm, location: lastLocation });
      // A new booking starts from their saved answer, never an abandoned one.
      setResidenceDraft(null);
    });
    orientTo("booking-bar-heading", true);
  }

  /** A booked lesson opens straight into its details, over the calendar. */
  function openBookedLesson(booking: MyBooking, trigger: HTMLElement | null = null) {
    lessonTrigger.current = trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    const seriesId = booking.seriesId && activeLessonSeriesIds.has(booking.seriesId) ? booking.seriesId : null;
    transitionBooking(() => {
      setManagePreview(booking);
      void openManaged(booking.manageToken, seriesId);
    });
  }

  function turnCalendarPage(step: number) {
    const page = calendarPages[calendarPageIndex + step];
    if (!page) return;
    calendarTurn = step;
    transitionBooking(() => setCalendarPageStart(page[0].key), "#booking-calendar-weeks");
  }

  function openLessonsJourney() {
    transitionBooking(() => {
      setIntent("lessons");
      setAccountView("upcoming");
      closeManagedLesson();
      setBookingKind("");
      setLessonTypeId("");
      setSelectedSlot("");
      setSavedChoices([]);
      setCalendarWeekCount(4);
      setCalendarPageStart("");
      setUpcomingRequestKey((current) => current + 1);
      setStep("day");
      setShowAccountSignIn(!student);
      setSelectedDate("");
    });
    if (!student) orientTo("booking-lessons-sign-in", true);
  }

  function openAccountShortcut(section: AccountSection) {
    closeManagedLesson();
    setIntent("lessons");
    setAccountView(section);
    // Leaving booking for Your lessons refreshes the list, as the booking
    // bar's own way back does. From the profile or past lessons nothing has
    // changed, and a reload there could only bring back an older copy of a
    // field just saved.
    if (section === "upcoming" && intent === "book") setUpcomingRequestKey((current) => current + 1);
    setShowAccountSignIn(false);
    setBookingKind("");
    setLessonTypeId("");
    setSelectedSlot("");
    setSavedChoices([]);
    setCalendarWeekCount(4);
    setCalendarPageStart("");
    setStep("day");
    setPayment(null);
    setPaymentError("");
    setSelectedDate("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit || !chosen || !lessonType) return;

    const giveFocusBack = holdFocus();
    setSubmitting(true);
    setSubmitError("");
    const request = ++bookingRequest.current;
    const session = readSession();
    // A page turn changes the address a moment before this page unmounts, and
    // the unmount is what retires the request. A student who has already left
    // for another page is never sent on to payment or shown this page's error.
    const page = window.location.pathname;
    const current = () => request === bookingRequest.current && readSession() === session && window.location.pathname === page;

    try {
      const repeat = repeatPayload(form.repeat);
      const result = await createBooking(session, {
        notes: form.notes.trim(),
        lessonType: lessonType.id,
        startAt: chosen.startAt,
        ...(choiceStarts.length > 1 ? { startAts: choiceStarts } : {}),
        location: form.location,
        timezone: studentZone,
        ...(asksResidence ? { residence } : {}),
        paymentConsent,
        expectedPriceCents: lessonType.price_cents,
        expectedTerms,
        // Omitted entirely for a one-off: `null` means "every week" on the wire.
        ...(repeat === undefined ? {} : { repeat, expectedStartAts: seriesPreview?.bookable })
      });
      if (!current()) return;

      // A first booking is held while Stripe saves and authenticates a card.
      // This setup step does not charge it; the webhook then confirms the slot.
      if (result.checkoutClientSecret) {
        if (STRIPE_PUBLISHABLE_READY) {
          setPaymentError("");
          setPayment({ clientSecret: result.checkoutClientSecret });
          focusOn("booking-step-heading");
          return;
        }
        setSubmitError(`Payment isn’t available just now. Please try again in a few minutes, or message ${TUTOR_NAME}.`);
        return;
      }
      if (result.checkoutUrl) {
        window.location.assign(stripePaymentUrl(result.checkoutUrl));
        return;
      }

      transitionBooking(() =>
        setConfirmation({
          meetingUrl: result.booking.meetingUrl,
          location: result.booking.location,
          reference: result.booking.reference,
          startAt: result.booking.startAt,
          manageToken: result.manageToken ?? "",
          email: result.booking.studentEmail,
          series: result.series,
          selection: result.selection
        })
      );
      refreshStudentInBackground();
    } catch (error) {
      if (!current()) return;
      const message = error instanceof Error ? error.message : "The booking couldn’t be created.";
      if (error instanceof BookingApiError && error.status === 409 && error.review) {
        setPaymentConsent(false);
        if (error.review === "selection" && bookingChoices.length > 1) slotRecheck.current = choiceStarts;
        if (error.review !== "dates") loadLessonTypes();
        if (error.review === "price" || error.review === "selection") setRatesAttempt((current) => current + 1);
        if (form.repeat !== "once") setPreviewAttempt((current) => current + 1);
        loadAvailability();
      } else if (/taken|available/i.test(message) || (error instanceof BookingApiError && error.status === 409)) {
        if (bookingChoices.length > 1) slotRecheck.current = choiceStarts;
        loadAvailability();
        // One lesson goes back to its day's times, which say why. goTo clears
        // a submit error, so the times' own notice carries the message there.
        if (bookingChoices.length === 1) {
          goTo("time");
          setSlotNotice(message);
          return;
        }
      }
      setSubmitError(message);
    } finally {
      if (request === bookingRequest.current) setSubmitting(false);
      // A refusal that asks for the terms again leaves the button greyed.
      giveFocusBack(() => document.querySelector<HTMLElement>(".booking-agreement__button:enabled") ?? document.getElementById("booking-step-heading"));
    }
  }

  /**
   * The dialog can sit open while the 14-hour line passes. Look again before
   * acting, so a fee that has just started to apply is shown, not surprised on.
   */
  async function feeStillAsShown() {
    if (!managedToken || !managed || managed.sameDayFeeApplies) return true;
    const request = managedRequest.current;
    const fresh = await fetchBooking(managedToken);
    if (request !== managedRequest.current) return false;
    if (!fresh.sameDayFeeApplies) return true;
    setManaged(fresh);
    setManageError(
      `This lesson is now less than ${fresh.booking.minimumNoticeHours ?? noticeHours} hours away, so this change costs ${formatMoneyCents(fresh.booking.sameDayFeeCents)}. Check the details and confirm again.`
    );
    return false;
  }

  function lateFeeNote(applied: boolean, cents: number) {
    if (!applied || managed?.booking.paidByHand) return "";
    return managed?.sameDayFeeAutomatic
      ? ` The ${formatMoneyCents(cents)} late change fee will be charged automatically.`
      : ` A ${formatMoneyCents(cents)} late change fee applies.`;
  }

  async function refreshChangedFee(caught: unknown, request: number) {
    if (!(caught instanceof BookingApiError) || caught.status !== 409 || !/change fee has changed/i.test(caught.message)) return;
    try {
      const fresh = await fetchBooking(managedToken);
      if (request === managedRequest.current) setManaged(fresh);
    } catch { /* Keep the refused quote visible until a fresh read succeeds. */ }
  }

  async function moveManagedLesson() {
    if (!managedToken || !selectedSlot || !managed || manageWorking || loadingSlots || managedChangeIsEmpty || lengthConflict || availabilityError) return;
    const request = ++managedRequest.current;
    setManageAction("change");
    setManageError("");
    try {
      const previousLessonTypeId = managed.booking.lessonType.id;
      const movingSequence = manageMode === "reschedule-sequence";
      if (!movingSequence && !(await feeStillAsShown())) return;
      let sameDayFeeApplied = false;
      let keptNote = "";
      let updatedBooking = managed.booking;
      if (movingSequence) {
        if (!resolvedManagedSeriesId) throw new Error("That weekly lesson couldn’t be found.");
        const moved = await rescheduleSeries(
          readSession(),
          resolvedManagedSeriesId,
          selectedSlot,
          managedLessonTypeId || previousLessonTypeId,
          managedLocation,
          managedPrice,
          movingLessons.map((lesson) => lesson.startAt)
        );
        if (moved.kept?.length) {
          const kept = moved.kept.map((start) => {
            const lesson = runLessons.find(row => Date.parse(row.startAt) === Date.parse(start));
            const zone = lesson ? zoneOf(lesson) : BOOKING_TIME_ZONE;
            return `${formatLongDate(start, zone)} at ${formatTimeIn(start, zone)}`;
          });
          keptNote = ` ${kept.join(" and ")} ${kept.length === 1 ? "stays" : "stay"} as booked.`;
        }
        // A lesson inside the notice window may stay put while the rest of
        // its sequence moves. Use its own returned booking when it moved.
        updatedBooking = moved.bookings.find((booking) => booking.reference === managed.booking.reference) ?? managed.booking;
      } else {
        const result = await rescheduleBooking(
          managedToken,
          selectedSlot,
          managedLessonTypeId || previousLessonTypeId,
          managedLocation,
          managedPrice,
          managed.sameDayFeeApplies ? managed.booking.sameDayFeeCents : 0
        );
        sameDayFeeApplied = result.sameDayFeeApplied;
        updatedBooking = result.booking;
      }
      if (request !== managedRequest.current) return;
      // The mutation reply already proves the saved time. A failed reread
      // must not leave an accepted change looking like an unsaved form.
      const wasPaidByHand = Boolean(managed.booking.paidByHand || updatedBooking.paidByHand);
      const movedLatePaidByHand = !movingSequence && wasPaidByHand && Date.parse(managed.booking.startAt) - Date.now() < managedNoticeHours * 3_600_000;
      const saved = { ...managed, booking: { ...updatedBooking, paidByHand: wasPaidByHand } };
      transitionBooking(() => {
        setManaged(saved);
        setManagedLessonTypeId(saved.booking.lessonType.id);
        setManagedLocation(saved.booking.location);
        setSelectedDate(dateKeyIn(new Date(saved.booking.startAt), zoneOf(saved.booking)));
        setSelectedSlot("");
        setManageMode("view");
        setManageOutcome(
          movingSequence
            ? `Your weekly lessons have been updated.${keptNote}`
            : saved.booking.lessonType.id === previousLessonTypeId
            ? `Your lesson has been changed. We’ve emailed you and updated your calendar.${movedLatePaidByHand ? ` Because this lesson is already paid, ${TUTOR_NAME} handles any adjustment directly.` : lateFeeNote(sameDayFeeApplied, saved.booking.sameDayFeeCents)}`
            : `Your lesson is now ${formatBookedLessonLabel(saved.booking.lessonType)}. We’ve emailed you and updated your calendar.${movedLatePaidByHand ? ` Because this lesson is already paid, ${TUTOR_NAME} handles any adjustment directly.` : lateFeeNote(sameDayFeeApplied, saved.booking.sameDayFeeCents)}`
        );
      });
      refreshStudentInBackground();
    } catch (caught) {
      await refreshChangedFee(caught, request);
      if (request !== managedRequest.current) return;
      setManageError(caught instanceof Error ? caught.message : "That lesson couldn’t be changed.");
      if (manageMode === "reschedule-sequence" && caught instanceof BookingApiError && caught.review === "dates") {
        setSelectedSlot("");
        setClock(Date.now());
        refreshStudentInBackground();
      }
      loadAvailability();
    } finally {
      if (request === managedRequest.current) setManageAction(null);
    }
  }

  async function cancelManagedLesson() {
    if (!managedToken || !managed || manageWorking) return;
    const request = ++managedRequest.current;
    setManageAction("cancel");
    setManageError("");
    try {
      if (!(await feeStillAsShown())) {
        setManageMode("view");
        return;
      }
      const result = await cancelBooking(managedToken, managed.sameDayFeeApplies ? managed.booking.sameDayFeeCents : 0);
      if (request !== managedRequest.current) return;
      const wasPaidByHand = Boolean(managed.booking.paidByHand || result.booking.paidByHand);
      transitionBooking(() => {
        setManaged({ ...managed, booking: { ...result.booking, paidByHand: wasPaidByHand }, canRebook: false });
        setManageMode("view");
        setManageOutcome(
          result.booking.paymentStatus === "refunded"
            ? "Your lesson has been cancelled. Your refund is on its way back to your card."
            : wasPaidByHand
              ? `Your lesson has been cancelled. We’ve emailed you and updated your calendar. Because this lesson was already paid directly, ${TUTOR_NAME} handles any refund or adjustment directly.`
              : `Your lesson has been cancelled. We’ve emailed you and updated your calendar.${lateFeeNote(result.sameDayFeeApplied, result.booking.sameDayFeeCents)}`
        );
      });
      // Whether the time can be booked again is the lesson's own read to give.
      const token = managedToken;
      void fetchBooking(token).then((fresh) => {
        if (request === managedRequest.current && fresh.booking.status === "cancelled") setManaged(fresh);
      }).catch(() => { /* Book again waits for the next time the lesson is opened. */ });
      refreshStudentInBackground();
    } catch (caught) {
      await refreshChangedFee(caught, request);
      if (request !== managedRequest.current) return;
      // The cancellation is in and only its refund is still being confirmed:
      // an outcome, never an error over the same question.
      if (caught instanceof BookingApiError && caught.status === 503 && /cancellation request is recorded/i.test(caught.message)) {
        transitionBooking(() => {
          setManaged({ ...managed, booking: { ...managed.booking, paymentStatus: "processing" } });
          setManageMode("view");
          setManageOutcome("We have your cancellation. Your lesson is cancelled once the refund is confirmed, and we’ll email you then.");
        });
        refreshStudentInBackground();
        return;
      }
      setManageError(caught instanceof Error ? caught.message : "That lesson couldn’t be cancelled.");
    } finally {
      if (request === managedRequest.current) setManageAction(null);
    }
  }

  /**
   * Book again the lesson this link cancelled (10 November 2026): a new lesson
   * at the same time and the price shown, whose own link the page then holds.
   */
  async function rebookManagedLesson() {
    if (!managedToken || !managed?.canRebook || managed.rebookPriceCents === undefined || manageWorking) return;
    const request = ++managedRequest.current;
    setManageAction("rebook");
    setManageError("");
    try {
      const result = await rebookBooking(managedToken, managed.rebookPriceCents, expectedTerms);
      if (request !== managedRequest.current) return;
      const booked: ManagedBooking = {
        booking: result.booking, isPast: false, sameDayFeeApplies: false, sameDayFeeAutomatic: result.booking.sameDayFeeAutomatic,
        changeLocked: false, refundOnCancel: false, recurring: managed.recurring, durationPrices: managed.durationPrices, canRebook: false
      };
      transitionBooking(() => {
        setManaged(booked);
        setManagedToken(result.manageToken);
        setManagedLessonTypeId(booked.booking.lessonType.id);
        setManagedLocation(booked.booking.location);
        setManageMode("view");
        setManageOutcome(`Your lesson is booked again.${result.emailed ? " We’ve emailed you and updated your calendar." : ""}`);
      });
      // A reload opens the new lesson, not the cancelled one.
      if (new URLSearchParams(window.location.search).has("manage")) {
        const url = new URL(window.location.href);
        url.searchParams.set("manage", result.manageToken);
        window.history.replaceState({}, "", url);
      }
      refreshStudentInBackground();
    } catch (caught) {
      if (request !== managedRequest.current) return;
      if (caught instanceof BookingApiError && caught.review === "terms") loadLessonTypes();
      setManageError(caught instanceof Error ? caught.message : "That lesson couldn’t be booked again.");
    } finally {
      if (request === managedRequest.current) setManageAction(null);
    }
  }

  /**
   * Pay by card from the lesson's link (10 November 2026): pressing `Agree &
   * add card` is the agreement to what the step shows, and Stripe's page takes
   * the card. Nothing is charged until each lesson ends.
   */
  async function startManagedLessonCard() {
    if (!managedToken || !lessonCardOffer || manageWorking) return;
    const request = ++managedRequest.current;
    // As with a payment link: leaving the page retires the request.
    const page = window.location.pathname;
    const current = () => request === managedRequest.current && window.location.pathname === page;
    setManageAction("payment");
    setManageError("");
    try {
      const result = await startLessonCard(managedToken, lessonCardOffer.everyWeek ? cardScope : "lesson", lessonCardOffer.priceCents);
      if (!current()) return;
      // The browser's own Back can bring this page back exactly as it was left.
      window.addEventListener("pageshow", (event) => { if (event.persisted) setManageAction(null); }, { once: true });
      window.location.assign(result.url);
    } catch (caught) {
      if (!current()) return;
      setManageError(caught instanceof Error ? caught.message : "We couldn’t open the card form just now. Please try again in a moment.");
      setManageAction(null);
    }
  }

  /** One link into the account for a student who came from an email, to the booking's own address. */
  async function emailLessonSignInLink() {
    const email = managed?.booking.studentEmail;
    if (!email || lessonSignInLink.state !== "idle") return;
    const request = managedRequest.current;
    setLessonSignInLink({ state: "sending", error: "" });
    try {
      await requestSignInLink(email);
      if (request === managedRequest.current) {
        setLessonSignInLink({ state: "sent", error: "" });
        // The button pressed gives way to a line of text. Focus stays in the
        // dialog, or the next Tab lands on the page behind it.
        requestAnimationFrame(() => manageDialogRef.current?.focus({ preventScroll: true }));
      }
    } catch (caught) {
      if (request === managedRequest.current) {
        setLessonSignInLink({ state: "idle", error: caught instanceof Error ? caught.message : "That link couldn’t be sent. Please try again." });
      }
    }
  }

  async function stopManagedSequence(cancelRemaining = false) {
    if (!resolvedManagedSeriesId || manageWorking) return;
    const request = ++managedRequest.current;
    setManageAction(cancelRemaining ? "cancel" : "stop");
    setManageError("");
    try {
      const result = await stopSeries(readSession(), resolvedManagedSeriesId, cancelRemaining);
      if (request !== managedRequest.current) return;
      transitionBooking(() => {
        // The reply confirms totals, not which individual refunds cleared.
        // Never show a stale "Booked" or Join link beside this outcome.
        setManageMode("sequence-stopped");
        setLessonSeries((current) => current.filter((entry) => entry.id !== resolvedManagedSeriesId));
        if (!cancelRemaining) {
          setManageOutcome("Your weekly lessons have stopped repeating. The lessons already booked stay in your calendar.");
          return;
        }
        const { cancelled, pendingRefunds = 0 } = result;
        // The Worker includes reservations awaiting refunds in its kept count.
        const kept = result.kept - pendingRefunds;
        setManageOutcome([
          "Your weekly lessons have stopped repeating.",
          cancelled === 1 ? "1 lesson was cancelled." : cancelled ? `${cancelled} lessons were cancelled.` : "No lessons were cancelled.",
          kept === 1 ? "1 lesson stays booked." : kept ? `${kept} lessons stay booked.` : "",
          pendingRefunds === 1 ? "1 lesson is reserved until the refund is confirmed."
            : pendingRefunds ? `${pendingRefunds} lessons are reserved until their refunds are confirmed.` : ""
        ].filter(Boolean).join(" "));
      });
      refreshStudentInBackground();
    } catch (caught) {
      if (request !== managedRequest.current) return;
      setManageError(caught instanceof Error ? caught.message : cancelRemaining ? "Those lessons couldn’t be cancelled." : "Those weekly lessons couldn’t be stopped.");
    } finally {
      if (request === managedRequest.current) setManageAction(null);
    }
  }

  useEffect(() => {
    if (manageDialogOpen) {
      manageWasOpen.current = true;
      return;
    }
    if (!manageWasOpen.current) return;
    manageWasOpen.current = false;
    const trigger = lessonTrigger.current;
    lessonTrigger.current = null;
    requestAnimationFrame(() => {
      // Change redraws the calendar, so the day that opened the lesson may be
      // gone from the page: its day as now drawn, or the lessons' heading,
      // takes focus, which otherwise fell to the page.
      const day = trigger?.getAttribute("data-date-key");
      restoreDialogFocus(trigger?.isConnected ? trigger
        : (day ? document.querySelector<HTMLElement>(`#lesson-calendar button[data-date-key="${CSS.escape(day)}"]`) : null)
          ?? document.getElementById("upcoming-lessons-heading") ?? trigger);
    });
  }, [manageDialogOpen]);

  // After a change too, Your lessons needs no read of its own: the change
  // read the account again, and Your lessons is handed that.
  const dismissManagedDialog = useCallback(() => {
    if (manageWorking) return;
    transitionBooking(closeManagedLesson);
  }, [closeManagedLesson, manageWorking]);

  useEffect(() => {
    if (!manageDialogOpen) return;
    const releaseScroll = lockPageScroll();
    const frame = requestAnimationFrame(() => {
      if (isManagedReschedule) managedRescheduleRef.current?.focus({ preventScroll: true });
      else manageDialogRef.current?.focus({ preventScroll: true });
    });
    const closeOnEscape = (event: KeyboardEvent) => {
      // A native dialog above this overlay owns Escape until it closes.
      if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector("dialog[open]")) dismissManagedDialog();
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      cancelAnimationFrame(frame);
      releaseScroll();
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [dismissManagedDialog, isManagedReschedule, manageDialogOpen, manageStep]);

  // Where the change form sits beside the calendar (the booking column's
  // two-column layout, `@container booking (min-width: 700px)`), there is room
  // for the usual four weeks. Where it stacks beneath, the lesson's own week
  // keeps the overlay short, with Show all for the rest.
  function changeFormBesideCalendar() {
    const column = managedRescheduleRef.current?.closest<HTMLElement>(".booking-provider");
    if (!column) return false;
    const style = getComputedStyle(column);
    return column.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) >= 700;
  }

  /**
   * The one change screen, for this lesson or (a weekly lesson) every week
   * from the run's first lesson that can move. It opens on the lesson as it
   * stands, its time chosen, so another length or place keeps the time.
   */
  function beginManagedReschedule(everyWeek = false) {
    if (!managed || (everyWeek && !weeklyRun)) return;
    const from = everyWeek && runFirst ? runFirst : managed.booking;
    const fromDate = dateKeyIn(new Date(from.startAt), zoneOf(managed.booking));
    const isInCalendar = bookingRangeWeeks.some((week) => week.cells.some((cell) => cell.key === fromDate));
    const calendarHeight = managedRescheduleRef.current?.getBoundingClientRect().height ?? 0;
    transitionBooking(() => {
      setManagedCalendarPlaceholderHeight(calendarHeight);
      setCalendarPageStart(isInCalendar ? weekKeyOf(fromDate) : "");
      setAvailabilityRequest((current) => current + 1);
      setManageMode(everyWeek ? "reschedule-sequence" : "reschedule");
      setManagedLessonTypeId(managed.booking.lessonType.id);
      setManagedLocation(managed.booking.location);
      setSelectedDate(isInCalendar ? fromDate : "");
      setSelectedSlot(isInCalendar ? from.startAt : "");
      setCalendarWeekCount(isInCalendar && !changeFormBesideCalendar() ? 1 : 4);
      setManageError("");
      setLoadingSlots(true);
    });
  }

  /**
   * `This lesson | Every week` on the change screen: the length and place
   * chosen stay, and nothing is sent. A time still the current one follows
   * to the other's current time; one picked stays picked.
   */
  function chooseChangeScope(everyWeek: boolean) {
    if (!managed || !weeklyRun || everyWeek === changingEveryWeek) return;
    const from = everyWeek && runFirst ? runFirst : managed.booking;
    const keptCurrent = !selectedSlot || selectedSlot === currentStartAt;
    const fromDate = dateKeyIn(new Date(from.startAt), viewZone);
    const isInCalendar = bookingRangeWeeks.some((week) => week.cells.some((cell) => cell.key === fromDate));
    transitionBooking(() => {
      setManageMode(everyWeek ? "reschedule-sequence" : "reschedule");
      setLoadingSlots(true);
      setManageError("");
      if (keptCurrent && !isInCalendar) {
        setSelectedDate("");
        setSelectedSlot("");
      } else if (keptCurrent) {
        if (selectedDate !== fromDate) setCalendarPageStart(weekKeyOf(fromDate));
        setSelectedDate(fromDate);
        // At another length it stays only while the times say it is free.
        setSelectedSlot(from.startAt);
      }
      // The times are read again with or without the run (movingSeriesId).
    });
  }

  function returnFromConfirmationToUpcoming() {
    if (!confirmation) return;
    transitionBooking(() => {
      setConfirmation(null);
      setIntent("lessons");
      setAccountView("upcoming");
      setBookingKind("");
      setLessonTypeId("");
      setSelectedSlot("");
      setSavedChoices([]);
      setCalendarWeekCount(4);
      setCalendarPageStart("");
      setSelectedDate("");
      setStep("day");
      setForm(emptyForm);
      setPreviewResult(null);
      setPayment(null);
      setPaymentError("");
      // Your lessons needs no read of its own: booking read the account again.
    });
    orientTo("account-controls");
    focusOn("upcoming-lessons-heading");
  }

  // What shapes a booking changes in place, in the bar, without moving the
  // page. On the confirmation a single chosen time is kept and checked against
  // the new lesson's free times; otherwise the times are chosen again.
  function chooseBookingKind(kind: Exclude<BookingKind, "">) {
    if (kind === bookingKind) return;
    const trialId = lessonTypes.find((type) => type.id === "trial")?.id ?? "";
    const nextTypeId = kind === "trial" ? trialId : lessonTypeId && lessonTypeId !== trialId ? lessonTypeId : defaultLessonChoice(false).typeId;
    changeLesson(nextTypeId, () => {
      setBookingKind(kind);
      setForm((current) => ({ ...current, repeat: kind === "recurring" ? 4 : "once" }));
    }, true);
  }

  // Where, while booking and while changing a lesson. Switch to online on an
  // online-only day comes through here too, so it is exactly pressing Online.
  // A lesson in Porto is read on Porto's clock and one online on the
  // student's own, so the place decides which day a chosen time falls on.
  // The chosen day goes with it: left on the other clock's date, a student in
  // Tokyo saw Tuesday chosen with no time and saved Wednesday at 03:00.
  function keepChosenDay(option: "online" | "porto") {
    if (selectedSlot) setSelectedDate(dateKeyIn(new Date(selectedSlot), option === "porto" ? BOOKING_TIME_ZONE : studentZone));
  }

  function chooseBookingLocation(option: "online" | "porto") {
    slotRecheck.current = [...savedChoices.map(choice => choice.startAt), ...(selectedSlot ? [selectedSlot] : [])];
    setSlotNotice("");
    setLoadingSlots(true);
    setForm((current) => ({ ...current, location: option }));
    keepChosenDay(option);
  }

  function chooseManagedLocation(option: "online" | "porto") {
    setLoadingSlots(true);
    setManagedLocation(option);
    keepChosenDay(option);
  }

  // One quiet line under a Porto day's times: the globe, what it means, and
  // the one way to act on it. The times panel takes focus as the chip goes.
  function onlineOnlyLine(allOnline: boolean) {
    return (
      <p className="online-only-line">
        <span><Globe aria-hidden="true" size={14} strokeWidth={2.4} />{allOnline ? "Online only on this day" : "More times online"}</span>
        <button
          className="teacher-quiet"
          disabled={manageWorking}
          onClick={() => {
            if (isManagedReschedule) chooseManagedLocation("online");
            else chooseBookingLocation("online");
            document.getElementById("booking-next-step")?.focus({ preventScroll: true });
          }}
          type="button"
        >
          Switch to online
        </button>
      </p>
    );
  }

  function onlineOnlyTimes() {
    return (
      <TimePicker
        halves={timeHalves}
        key={`${selectedDate}-online`}
        listLabel="Times online only"
        renderTime={(slot) => (
          <span className="slot-grid__online-only" key={slot.startAt} role="listitem">
            {formatSlotTime(slot.startAt, viewZone)}
          </span>
        )}
        slots={dayOnlineOnly}
        zone={viewZone}
      />
    );
  }

  function chooseLessonLength(typeId: string) {
    if (typeId === lessonTypeId) return;
    changeLesson(typeId);
  }

  // On the confirmation a length change keeps every chosen lesson and checks
  // each against the new length. A different kind books one first time (a
  // trial is one lesson; weekly repeats from one start), so the others come
  // off, and the student is told.
  function changeLesson(typeId: string, alsoUpdate?: () => void, kindChanged = false) {
    const keepTime = step === "details" && Boolean(selectedSlot);
    const dropped = keepTime && kindChanged ? savedChoices : [];
    transitionBooking(() => {
      alsoUpdate?.();
      setChangingChoice(null);
      setSubmitError("");
      setSlotNotice(dropped.length
        ? `${dropped.length === 1 ? "Your other chosen lesson" : `Your other ${dropped.length} chosen lessons`} came off with the change of lesson. Add ${dropped.length === 1 ? "it" : "them"} again if you need to.`
        : "");
      if (typeId !== lessonTypeId) {
        const ready = todayKey ? peekAvailability(typeId, todayKey, addDaysToKey(todayKey, MAX_BOOKING_HORIZON_DAYS), { location: form.location }) : null;
        if (ready) {
          // Usually fetched while the page was idle: the days simply change,
          // with the new lesson's gap in the same commit, so the times kept
          // below are checked against it.
          setSlotsByDate(ready.slotsByDate);
          setHorizonDays(ready.horizonDays || BOOKING_HORIZON_DAYS_FALLBACK);
          setLessonGapMinutes(Math.max(0, Number(ready.bufferMinutes) || 0));
        } else {
          // The four weeks on show stay where they are while the new lesson's
          // times arrive, rather than snapping back to this week and out again.
          if (!calendarPageStart && pagedCalendarWeeks[0]) setCalendarPageStart(pagedCalendarWeeks[0].key);
          setLoadingSlots(true);
          setSlotsByDate({});
        }
        setLessonTypeId(typeId);
      }
      if (keepTime) {
        if (kindChanged) setSavedChoices([]);
        slotRecheck.current = typeId !== lessonTypeId
          ? [selectedSlot, ...(kindChanged ? [] : savedChoices.map((choice) => choice.startAt))]
          : [];
      } else {
        setSavedChoices([]);
        setSelectedSlot("");
        setStep(selectedDate ? "time" : "day");
      }
    });
  }

  function changeTimeChoice() {
    transitionBooking(() => {
      setSelectedSlot("");
      goTo("time");
    }, CONFIRMATION_STAGE);
  }

  /** A time from the chosen day's grid. */
  function chooseSlot(slot: Slot) {
    transitionBooking(() => {
      setSelectedDate(dateKeyIn(new Date(slot.startAt), viewZone));
      setChangingChoice(null);
      setSelectedSlot(slot.startAt);
      setSlotNotice("");
      goTo("details");
    }, BOOKING_CALENDAR);
  }

  function addAnotherLesson() {
    transitionBooking(() => {
      setChangingChoice(null);
      setSavedChoices(bookingChoices);
      setSelectedDate("");
      setSelectedSlot("");
      setCalendarWeekCount(4);
      setSubmitError("");
      setStep("day");
    }, CONFIRMATION_STAGE);
    orientTo("booking-bar-heading", true);
  }

  function reviewSavedLessons() {
    // A length lookup can finish while changing a lesson. Recheck the restored
    // time too, so Back cannot revive an unavailable or overlapping choice.
    const last = activeChange ?? savedChoices[savedChoices.length - 1];
    if (!last) return;
    if (activeChange) slotRecheck.current = [last.startAt];
    transitionBooking(() => {
      if (activeChange) setChangingChoice(null);
      else setSavedChoices(savedChoices.slice(0, -1));
      setSelectedDate(dateKeyIn(new Date(last.startAt), viewZone));
      setSelectedSlot(last.startAt);
      goTo("details");
    }, BOOKING_CALENDAR);
  }

  function selectionBackButton() {
    return (
      <button
        aria-label="Back to your selection"
        className="button button--outline button--small"
        onClick={reviewSavedLessons}
        type="button"
      >
        <ArrowLeft size={16} aria-hidden="true" /> Back
      </button>
    );
  }

  function changeSelectedLesson(index: number) {
    const choice = bookingChoices[index];
    if (!choice) return;
    transitionBooking(() => {
      setChangingChoice(choice);
      setSavedChoices(bookingChoices.filter((_, entry) => entry !== index));
      setSelectedDate("");
      setSelectedSlot("");
      setCalendarWeekCount(4);
      setSubmitError("");
      setStep("day");
    }, CONFIRMATION_STAGE);
    orientTo("booking-bar-heading", true);
  }

  function removeChangingLesson() {
    const last = savedChoices[savedChoices.length - 1];
    transitionBooking(() => {
      setChangingChoice(null);
      setSavedChoices(savedChoices.slice(0, -1));
      setSelectedDate(last ? dateKeyIn(new Date(last.startAt), viewZone) : "");
      setSelectedSlot(last?.startAt ?? "");
      setSubmitError("");
      goTo(last ? "details" : "day");
    }, last ? BOOKING_CALENDAR : undefined);
  }

  /** Each chosen lesson's row; the clock is named once, on the first. */
  function selectedLessonsList(choices: Slot[], editable: boolean) {
    return (
      <ol className="booking-chosen-lessons" aria-label={bookingKind === "recurring" ? "Starting times" : "Selected lessons"}>
        {choices.map((choice, index) => (
          <li key={choice.startAt}>
            <BookingSelectionSummary
              actionLabel={editable && !payment ? `Change lesson ${index + 1}` : undefined}
              ariaLabel={`Lesson ${index + 1}`}
              clockLabel={index === 0 && !seriesPreview ? viewZoneName : undefined}
              disabled={submitting}
              mark={LESSON_MARKS[index % LESSON_MARKS.length]}
              onAction={() => changeSelectedLesson(index)}
              shortTitle={shortWhen(choice.startAt, viewZone)}
              title={`${formatLongDate(choice.startAt, viewZone)}, ${formatSlotTime(choice.startAt, viewZone)}`}
            />
          </li>
        ))}
      </ol>
    );
  }

  /**
   * What is being booked, as one row: its kind, length, place and price. Change
   * opens the same choices the booking bar holds, in the row's own place.
   */
  function lessonFactsRow() {
    if (!lessonType || !bookingKind) return null;
    const several = bookingKind === "recurring" || bookingChoices.length > 1;
    const weeks = RECURRING_OPTIONS.find((option) => option.value === form.repeat)?.label.toLowerCase();
    return (
      <BookingSelectionSummary
        actionLabel={!payment ? "Change lesson, place or length" : undefined}
        ariaLabel="Your lesson"
        detail={<>{lessonType.duration_minutes} mins · {form.location === "porto"
          ? <WhenText long={LESSON_AREA} short={LESSON_NEIGHBOURHOOD} />
          : "Online"} · {formatPriceCents(lessonType.price_cents)}{several && lessonType.price_cents ? " each" : ""}</>}
        disabled={submitting}
        mark="/visuals/v2-splats/lesson-format-splat-v2.svg"
        onAction={() => {
          transitionBooking(() => setChoicesOpen(true));
          orientTo("booking-choices", true);
        }}
        title={bookingKind === "trial" ? "Trial lesson" : bookingKind === "recurring" ? `Weekly, ${weeks}` : several ? "Single lessons" : "Single lesson"}
      />
    );
  }

  /**
   * The lessons being booked, each with its own Change, and a button to add
   * another in the same place a lesson would appear.
   */
  function bookingSelectionSummaries() {
    if (!lessonType || !bookingKind) return null;
    const canAddLesson = !payment && bookingKind !== "trial" && bookingChoices.length < (bookingKind === "recurring" ? 2 : 8);

    return (
      <div className="booking-selection-stack" aria-label="Your booking choices" role="group">
        {bookingChoices.length <= 1 && chosen ? (
          <BookingSelectionSummary
            actionLabel={!payment ? "Change date or time" : undefined}
            ariaLabel="Selected lesson"
            clockLabel={seriesPreview ? undefined : viewZoneName}
            disabled={submitting}
            mark={lessonSplat({
              lessonTypeId: lessonType.id,
              durationMinutes: lessonType.duration_minutes,
              location: form.location,
              recurring: bookingKind === "recurring"
            })}
            onAction={changeTimeChoice}
            shortTitle={shortWhen(chosen.startAt, viewZone)}
            title={`${formatLongDate(chosen.startAt, viewZone)}, ${formatSlotTime(chosen.startAt, viewZone)}`}
          />
        ) : null}
        {bookingChoices.length > 1 ? selectedLessonsList(bookingChoices, true) : null}
        {canAddLesson ? (
          <button className="button button--outline button--small booking-add-lesson" disabled={submitting} onClick={addAnotherLesson} type="button">
            <Plus size={16} strokeWidth={2.4} aria-hidden="true" />
            {bookingKind === "recurring" ? "Add a second weekly time" : "Add another lesson"}
          </button>
        ) : null}
      </div>
    );
  }

  // The weekly schedule follows the tutor's clock. Each online date
  // shows the student's own local time, including weeks when it shifts.
  function weeklyTimeLabel(series: LessonSeries) {
    if (!weekdayNames[series.weekday] || !Number.isInteger(series.minuteOfDay) ||
        series.minuteOfDay < 0 || series.minuteOfDay >= 1440) return "Repeating weekly";
    return `${weekdayNames[series.weekday]} at ${minutesToClock(series.minuteOfDay)} ${HOME_CLOCK}`;
  }

  /*
   * The lesson's dialog as it will look, drawn from what the calendar already
   * holds while the full details load. Its actions are held still (inert, not
   * greyed) for that moment, so nothing can be decided before the details —
   * the fee rules, any payment due — are in. It mirrors the view below.
   */
  function renderLessonPreview(preview: MyBooking) {
    const changeable = preview.status === "confirmed" && Date.parse(preview.endAt) > clock && !preview.changeLocked;
    const feeCents = preview.sameDayFeeCents ?? loadedAccount?.sameDayFeeCents ?? lateFeeCents;
    const previewNoticeHours = preview.minimumNoticeHours ?? noticeHours;
    return (
      <>
        {preview.status === "cancelled" || preview.status === "pending_payment" ? (
          <p className="lesson-calendar__status">
            {preview.status === "cancelled"
              ? <CircleX size={13} aria-hidden="true" />
              : <AlertCircle size={13} aria-hidden="true" />}
            {preview.status === "cancelled" ? "Cancelled" : "Not confirmed"}
          </p>
        ) : null}
        <h2 className="visually-hidden" id="lesson-manage-heading">Manage this lesson</h2>
        <div className="lesson-manage-dialog__lesson lesson-manage-dialog__lesson--title">
          <strong className="lesson-when"><span>{formatLongDate(preview.startAt, zoneOf(preview))}</span><span className="visually-hidden">, </span><span className="lesson-when__time">{lessonTime(preview.startAt, zoneOf(preview))}</span></strong>
          <span>{formatBookedLessonLabel(preview.lessonType)} · {preview.location === "porto" ? LESSON_AREA : "Online"}{bookedPrice(preview)}</span>
          {manageMode === "view" ? <MeetingLink meetingUrl={preview.meetingUrl} location={preview.location} status={preview.status} /> : null}
        </div>
        {preview.changeLocked && preview.status === "confirmed" ? (
          <p className="lesson-calendar__notice">
            This lesson is less than {previewNoticeHours} hours away and can&rsquo;t be changed or cancelled.
          </p>
        ) : !preview.paidByHand && preview.sameDayFeeApplies && preview.status === "confirmed" ? (
          <p className="lesson-calendar__notice">
            Changing or cancelling now costs {formatMoneyCents(feeCents)}{Date.parse(preview.startAt) <= clock ? ", as the lesson has already started." : `, as it’s less than ${previewNoticeHours} hours away.`}
            {preview.sameDayFeeAutomatic ? " Your saved card is charged when you confirm." : ""}
          </p>
        ) : preview.paidByHand && preview.status === "confirmed" && Date.parse(preview.startAt) - clock < previewNoticeHours * 3_600_000 ? (
          <p className="lesson-calendar__notice">
            This lesson is {Date.parse(preview.startAt) <= clock ? "already underway" : `less than ${previewNoticeHours} hours away`} and is already paid. {TUTOR_NAME} handles any adjustment directly.
          </p>
        ) : null}
        {resolvedManagedSeriesId && preview.status === "confirmed" ? (
          <div className="lesson-manage-dialog__series" inert>
            <Repeat aria-hidden="true" size={17} />
            <div>
              <strong>
                {activeManagedSeries
                  ? weeklyTimeLabel(activeManagedSeries)
                  : "No longer repeating"}
              </strong>
              {activeManagedSeries ? null : <span>The lessons already booked stay in your calendar.</span>}
            </div>
          </div>
        ) : null}
        {changeable || (activeManagedSeries && preview.status === "confirmed") ? (
          <div className="lesson-manage-dialog__actions" inert>
            <button className="button button--coral button--compact" type="button">Change lesson</button>
            <button className="button button--outline button--compact" type="button">Cancel lesson</button>
          </div>
        ) : null}
      </>
    );
  }

  function bookingProgressBar() {
    return (
      <div className="booking-bar booking-bar--progress">
        <div className="booking-bar__head">
          <h2 className="eyebrow" id="booking-bar-heading" tabIndex={-1}>
            {activeChange ? "Change a lesson" : bookingKind === "recurring" ? "Add a second weekly time" : "Add another lesson"}
          </h2>
          {selectionBackButton()}
        </div>
        {selectedLessonsList(savedChoices, false)}
        {activeChange ? (
          <div className="booking-bar__note">
            <p>
              Changing{" "}
              <strong>
                <WhenText
                  long={`${formatLongDate(activeChange.startAt, viewZone)}, ${lessonTime(activeChange.startAt, viewZone)}`}
                  short={shortWhen(activeChange.startAt, viewZone)}
                />
              </strong>
            </p>
            <button className="button button--outline button--small" type="button" onClick={removeChangingLesson}>Remove this lesson</button>
          </div>
        ) : null}
      </div>
    );
  }

  /**
   * What shapes a booking, pre-filled and changed in place: the kind of lesson,
   * where it happens, how long, and for weekly lessons how many weeks. It sits
   * at the top of the calendar while booking. The confirmation folds it into
   * one row and opens it in place, so a student can adjust without starting
   * again.
   */
  function bookingChoicesBar(inConfirmation = false) {
    if (!lessonType || !bookingKind) return null;
    const choicesLocked = submitting || Boolean(payment);
    const kinds: { value: Exclude<BookingKind, "">; label: string }[] = [
      ...(offerTrial && !hasPriorBooking && trialLessonType ? [{ value: "trial" as const, label: "Trial" }] : []),
      { value: "once", label: "Single" },
      { value: "recurring", label: "Weekly" }
    ];
    const kindIndex = Math.max(0, kinds.findIndex((kind) => kind.value === bookingKind));
    const lengthIndex = Math.max(0, regularLessonTypes.findIndex((type) => type.id === lessonTypeId));
    const repeatIndex = Math.max(0, RECURRING_OPTIONS.findIndex((option) => form.repeat === option.value));
    return (
      <div className={`booking-bar${inConfirmation ? " booking-bar--review" : ""}`}>
        {!inConfirmation ? (
          <div className={`booking-bar__head${student ? " booking-bar__head--account" : " booking-bar__head--quiet"}`}>
            {/* Signed in, the account heads booking: its name's menu at every
                width, which holds the way back to Your lessons. Booking is not
                one of the account's places, so the places stay folded here
                (11 October 2026, at Dan's request). */}
            {/* The banner above already says Book a Lesson (12 October 2026,
                at Dan's request), so the bar's own title is for screen readers. */}
            <h2 className="visually-hidden" id="booking-bar-heading" tabIndex={-1}>Book a lesson</h2>
            {student ? (
              <AccountMenu
                current={null}
                folded
                mark={student.mark}
                name={student.name}
                onSelect={openAccountView}
                onSignOut={signOut}
              />
            ) : null}
            {/* Signed out, the way in is the site header's `Sign in`, on every
                page (11 November 2026, Dan, of a coral `Already booked? Sign
                in` here: "I don't like this"). */}
          </div>
        ) : null}
        <div
          aria-label="Your lesson"
          className="booking-bar__choices"
          id={inConfirmation ? "booking-choices" : undefined}
          role="group"
          tabIndex={inConfirmation ? -1 : undefined}
        >
          <fieldset className="booking-bar__group booking-bar__group--kind" disabled={choicesLocked}>
            <legend>Lesson</legend>
            <div className={`segmented${kinds.length === 3 ? " segmented--three" : ""} segmented--position-${kindIndex}`}>
              <span aria-hidden="true" className="segmented__thumb" />
              {kinds.map((kind) => (
                <label className={bookingKind === kind.value ? "is-active" : ""} key={kind.value}>
                  <input
                    checked={bookingKind === kind.value}
                    name="booking-kind"
                    onChange={() => chooseBookingKind(kind.value)}
                    type="radio"
                    value={kind.value}
                  />
                  {kind.label}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="booking-bar__group" disabled={choicesLocked}>
            <legend>Where</legend>
            <div className={`segmented segmented--position-${form.location === "porto" ? 1 : 0}`}>
              <span aria-hidden="true" className="segmented__thumb" />
              {(["online", "porto"] as const).map((option) => (
                <label className={form.location === option ? "is-active" : ""} key={option}>
                  <input
                    checked={form.location === option}
                    name="booking-location"
                    onChange={() => chooseBookingLocation(option)}
                    type="radio"
                    value={option}
                  />
                  {/* The calendar's own marks for each place (12 October
                      2026, at Dan's request). */}
                  {option === "online" ? (
                    <Globe size={14} strokeWidth={2.4} aria-hidden="true" />
                  ) : (
                    <UserRound size={14} strokeWidth={2.4} aria-hidden="true" />
                  )}
                  {option === "online" ? "Online" : IN_PERSON}
                </label>
              ))}
            </div>
          </fieldset>
          {bookingKind === "trial" ? (
            <p className="booking-bar__fixed">
              <span className="visually-hidden">Length: </span>
              {lessonType.duration_minutes} mins · {formatPriceCents(lessonType.price_cents)}
            </p>
          ) : (
            <fieldset className="booking-bar__group" disabled={choicesLocked}>
              <legend>Length</legend>
              <div className={`segmented segmented--position-${lengthIndex}`}>
                <span aria-hidden="true" className="segmented__thumb" />
                {regularLessonTypes.map((type) => {
                  // Each choice shows the price the student agrees to: their
                  // own for that length, or the standard one.
                  const price = recurringRates[type.duration_minutes] ?? type.price_cents;
                  return (
                    <label className={lessonTypeId === type.id ? "is-active" : ""} key={type.id}>
                      <input
                        aria-label={`${formatLessonDuration(type.duration_minutes)} lesson · ${formatPriceCents(price)}`}
                        checked={lessonTypeId === type.id}
                        name="booking-duration"
                        onChange={() => chooseLessonLength(type.id)}
                        type="radio"
                        value={type.id}
                      />
                      {type.duration_minutes} mins · {formatPriceCents(price)}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}
          {bookingKind === "recurring" ? (
            <fieldset className="booking-bar__group booking-bar__group--repeat" disabled={choicesLocked}>
              <legend>Repeat</legend>
              <div className={`segmented segmented--four segmented--position-${repeatIndex}`}>
                <span aria-hidden="true" className="segmented__thumb" />
                {RECURRING_OPTIONS.map((option) => (
                  <label className={form.repeat === option.value ? "is-active" : ""} key={option.label}>
                    <input
                      checked={form.repeat === option.value}
                      name="booking-repeat"
                      onChange={() => setForm((current) => ({ ...current, repeat: option.value }))}
                      type="radio"
                      value={option.value ?? "ongoing"}
                    />
                    {option.label}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}
        </div>
      </div>
    );
  }

  if (toSchedule) {
    return <p className="booking-state-note" role="status">Opening your schedule…</p>;
  }

  function retryAccount() {
    setAccountLoadError("");
    setCheckingSession(true);
    refreshStudent()
      .then((data) => {
        // This can be the visit's first account read to succeed, and the page
        // has not yet opened on anything: it used to stay that way, their bar
        // over an empty page. It opens as the first read would have; a view
        // already chosen stays.
        if (data?.student) setIntent((current) => (current === "choose" ? "lessons" : current));
        else if (!readSession()) setIntent((current) => (current === "choose" ? "book" : current));
      })
      .catch(() => {
        if (readSession()) setAccountLoadError("We still couldn’t reach your account. Please try again in a moment.");
        else setIntent((current) => (current === "choose" ? "book" : current));
      })
      .finally(() => setCheckingSession(false));
  }

  // Drawn right over whichever button of a lesson's pop-up was pressed.
  const manageAlert = manageError ? (
    <div className="booking-alert" role="alert">
      <AlertCircle size={18} aria-hidden="true" />
      <p>{manageError}</p>
    </div>
  ) : null;

  const accountRefreshNotice = accountLoadError ? (
    <div className="booking-alert booking-alert--account" role="alert">
      <AlertCircle size={18} aria-hidden="true" />
      <div className="booking-alert__body">
        <p>{accountLoadError}</p>
        <div className="booking-alert__actions">
          <button
            className="button button--outline button--compact"
            onClick={retryAccount}
            type="button"
          >
            Try again
          </button>
        </div>
      </div>
    </div>
  ) : null;

  if (confirmation) {
    // On the clock of the place it happens: the student's own online, Porto's in Porto.
    const zone = zoneOf(confirmation);
    const zoneName = timeZoneName(zone);
    // The booked instants are authoritative, including across clock changes.
    const bookedStarts = confirmation.selection?.booked ?? confirmation.series?.booked ?? [confirmation.startAt];
    const skippedStarts = confirmation.selection?.skipped ?? confirmation.series?.skipped ?? [];
    const weekly = Boolean(confirmation.series || confirmation.selection?.recurring);
    const several = bookedStarts.length > 1;
    const openEnded = confirmation.series ? confirmation.series.openEnded : confirmation.selection?.weeks === null;
    return (
      // The same section as every other step, so the workspace eases between
      // this card and the next view instead of being swapped for it.
      <section className="booking-steps" aria-label={`Book a ${LANGUAGE} lesson`}>
        <section className="booking-success" aria-live="polite" id="booking-success">
          {/* Good news gets one small celebration: the lesson's own mark, the
              one it wears on the calendar from now on, lands in the card's top
              corner, as each Lessons card carries its own. It is also the card's
              only seal: the heading says the rest. Decorative; it lands once. */}
          {lessonType ? (
            <LessonMark
              className="booking-success__mark"
              durationMinutes={lessonType.duration_minutes}
              lands
              lessonTypeId={lessonType.id}
              location={confirmation.location}
              recurring={Boolean(confirmation.series || confirmation.selection?.recurring)}
            />
          ) : null}
          {/* One good-news card, read top to bottom: what happened, when,
              where the details went, what next, then the small print. */}
          <div className="booking-success__head">
            <h2 id="booking-success-heading" tabIndex={-1}>
              You&rsquo;re booked in.
            </h2>
          </div>
          {weekly ? (
            <WeeklyDates starts={bookedStarts} skipped={skippedStarts} zone={zone} booked ongoing={openEnded} />
          ) : (
            <div className="booking-success__when">
              {several ? (
                <>
                  <ul>
                    {bookedStarts.map((startAt) => (
                      <li key={startAt}>
                        <strong>{formatShortDay(startAt, zone)}, {formatSlotTime(startAt, zone)}</strong>
                      </li>
                    ))}
                  </ul>
                  <span>{zoneName}</span>
                </>
              ) : (
                <>
                  <strong>{formatLongDate(confirmation.startAt, zone)}</strong>{" "}
                  <span>{formatSlotTime(confirmation.startAt, zone)}</span>
                  <span>{zoneName}</span>
                </>
              )}
            </div>
          )}
          {weekly && openEnded ? <p className="booking-success__count">Lessons repeat until you stop them.</p> : null}
          {confirmation.email ? (
            <p className="booking-success__sent">
              {several ? "A confirmation with calendar invitations is on its" : "A confirmation and calendar invitation are on their"}{" "}
              way to <strong>{confirmation.email}</strong>.
            </p>
          ) : null}

          <MeetingLink meetingUrl={confirmation.meetingUrl} location={confirmation.location} status="confirmed" />

          <div className="booking-success__actions">
            <button
              className="button button--blue button--compact"
              onClick={returnFromConfirmationToUpcoming}
              type="button"
            >
              Back to your lessons
            </button>
            {/* One lesson can be changed straight from here. Several are each
                on the calendar, where every one opens on its own. */}
            {several || !confirmation.manageToken ? null : (
              <button
                className="button button--outline button--compact"
                onClick={() => {
                  transitionBooking(() => {
                    setConfirmation(null);
                    void openManaged(confirmation.manageToken, confirmation.series?.id ?? null);
                  });
                }}
                type="button"
              >
                Change or cancel this one
              </button>
            )}
          </div>
          {accountRefreshNotice}
          <div className="booking-success__foot">
            <dl className="booking-success__reference">
              <dt>Your reference</dt>
              <dd>{confirmation.reference}</dd>
            </dl>
            {/* The fee rule as the confirm step's dabs, said once. With no
                fee at all, that covers a missed lesson too. */}
            <ul className="booking-payment-facts booking-success__note">
              {lessonType?.price_cents === 0 ? (
                <li>Please give {TUTOR_NAME} {noticeHours} hours&rsquo; notice to move or cancel</li>
              ) : (
                <FeeFacts feeCents={lateFeeCents} noShowFeeCents={noShowFeeCents} noticeHours={noticeHours} noShow={postpay || (!lateFeeCents && !noShowFeeCents)} />
              )}
            </ul>
          </div>
        </section>
        {expressionsOpenToStudents && expressionOfTheWeek ? (
          <aside className="booking-success__expression" aria-label="Expression of the week">
            <p className="booking-success__expression-label">Expression of the week</p>
            <WeekExpression expression={expressionOfTheWeek} />
          </aside>
        ) : null}
      </section>
    );
  }

  // Signed in, the workspace is the student's account: one section holding the
  // lessons calendar card, or Past lessons or Your details in its place.
  const StageElement = student ? "section" : "div";

  /** The account's places, from the name's menu or a card's way back. */
  function openAccountView(section: AccountSection) {
    // Choosing the card already open keeps it open.
    if (!(intent === "lessons" && accountView === section)) transitionBooking(() => openAccountShortcut(section));
    orientTo("account-controls");
    focusOn(section === "homework" ? "account-homework" : section === "profile" ? "account-details-heading" : "upcoming-lessons-heading");
  }

  function signOut() {
    transitionBooking(() => {
      clearSession();
      document.documentElement.removeAttribute("data-booking-account");
      managedRequest.current += 1;
      setManageLoading(false);
      setStudent(null);
      setMyBookings([]);
      setLessonSeries([]);
      setLoadedAccount(null);
      setManaged(null);
      setManagedToken("");
      setManagedSeriesId(null);
      setManagedLessonTypeId("");
      setManagedLocation("online");
      setManageMode("view");
      setHasPriorBooking(false);
      // Signed out, the page is what any visitor sees: ready to book, its
      // times beside the calendar rather than a sign-in left from earlier.
      setShowAccountSignIn(false);
      setIntent("book");
      setAccountView("upcoming");
      setBookingKind("");
      setLessonTypeId("");
      setSavedChoices([]);
      setChangingChoice(null);
      setSelectedDate("");
      setSelectedSlot("");
      setCalendarWeekCount(4);
      setCalendarPageStart("");
      setStep("day");
      setForm(emptyForm);
    });
  }

  const showLoadAlertInForm = isConfirmingBooking && student && !checkingSession && !payment && !freeLesson && Boolean(loadError);
  const loadAlert = loadError ? (
    <div className="booking-alert" role="status">
      <AlertCircle size={18} aria-hidden="true" />
      {/* Every alert alike: what happened, then its ways on as small
          outline buttons side by side. */}
      <div className="booking-alert__body">
        {availabilityError && !lessonTypesError && <strong>We couldn’t check the calendar.</strong>}
        <p>{loadError}</p>
        <div className="booking-alert__actions">
          <button
            className="button button--outline button--compact"
            disabled={loadingSlots}
            onClick={() => {
              if (lessonTypesError) loadLessonTypes();
              if (availabilityError) loadAvailability();
              if (accountLoadError) retryAccount();
            }}
            type="button"
          >
            Try again
          </button>
          <a className="button button--outline button--compact" href={CONTACT_WHATSAPP_URL} target="_blank" rel="noreferrer">
            Message {TUTOR_NAME}<span className="visually-hidden"> (opens in a new tab)</span>
          </a>
        </div>
      </div>
    </div>
  ) : null;

  return (
    <section className="booking-steps" aria-label={`Book a ${LANGUAGE} lesson`}>
      {/* A teacher who is also a student keeps a way back to the schedule. */}
      {intent === "lessons" && student?.role === "teacher" && student.alsoStudent ? (
        <div className="booking-schedule-return">
          <a className="button button--outline button--compact" href={`${SITE_BASE_PATH}/schedule/`}>Your schedule</a>
        </div>
      ) : null}
      {bookingPromptDate ? (
        <CalendarBookingPrompt
          date={bookingPromptDate}
          lessons={(bookingsByDate[bookingPromptDate] ?? []).map((booking) => ({
            key: booking.reference,
            title: lessonTime(booking.startAt, zoneOf(booking)),
            detail: `${formatBookedLessonLabel(booking.lessonType)} · ${booking.location === "porto" ? LESSON_AREA : "Online"}${isWeeklyLesson(booking) ? " · Weekly" : ""}${bookedPrice(booking)}`,
            mark: (
              <LessonMark
                className="lesson-calendar__mark"
                durationMinutes={booking.lessonType.durationMinutes}
                lessonTypeId={booking.lessonType.id}
                location={booking.location}
                recurring={isWeeklyLesson(booking)}
              />
            ),
            onOpen: () => {
              const trigger = promptTrigger.current;
              setBookingPromptDate("");
              openBookedLesson(booking, trigger);
            }
          }))}
          onClose={() => setBookingPromptDate("")}
          onBook={() => {
            setBookingPromptDate("");
            startBookingJourney(bookingPromptDate);
          }}
        />
      ) : null}
      {showLoadAlertInForm || isManagedReschedule ? null : loadAlert}

      <StageElement
        aria-label={student ? "Account, upcoming and past lessons" : undefined}
        className={`booking-stage${intent === "lessons" && student && accountView === "upcoming" ? " booking-stage--lessons" : ""}`}
        id={student ? "account-controls" : undefined}
      >
        {student ? (
          <div className="unified-account-area">
            <AccountControls
              key={student.id}
              clock={clock}
              cardBookingId={pendingSignIn ? "" : cardBookingId}
              initialEmailPending={welcomeEmailSent?.studentId === student.id ? welcomeEmailSent.email : ""}
              initialAccount={loadedAccount?.student.id === student.id ? loadedAccount : null}
              onRatesChange={(rates) => {
                // A code saved under Edit details prices the next weekly booking.
                // An unchanged answer keeps the same object, so nothing re-prices.
                recurringRatesVersion.current += 1;
                setRecurringRates((current) => (sameRates(current, rates) ? current : rates));
                setRatesReady(true);
                setRatesError("");
              }}
              onStudentChange={(fields) => {
                accountRequest.current += 1;
                setStudent((current) => current ? { ...current, ...fields } : current);
              }}
              onSelectSection={openAccountView}
              onSignOut={signOut}
              onStepChange={setAccountStep}
              openUpcomingRequest={upcomingRequestKey}
              homeworkId={homeworkId}
              residenceAsked={isConfirmingBooking && asksResidence}
              section={intent === "lessons" && !pendingSignIn ? accountView : "upcoming"}
            />
          </div>
        ) : null}

        {manageDialogOpen ? (
          <OverPage>
          <div
            className={`lesson-manage-overlay${isManagedReschedule ? " lesson-manage-overlay--reschedule" : ""}`}
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) dismissManagedDialog();
            }}
            role="presentation"
          >
            {!isManagedReschedule ? (
            <div
              aria-labelledby="lesson-manage-heading"
              aria-modal="true"
              className="lesson-manage-dialog"
              onKeyDown={keepDialogFocus}
              ref={manageDialogRef}
              role="dialog"
              tabIndex={-1}
            >
              <button
                aria-label="Close lesson management"
                className="lesson-manage-dialog__close"
                disabled={manageWorking}
                onClick={dismissManagedDialog}
                type="button"
              >
                <X aria-hidden="true" size={22} strokeWidth={2} />
              </button>

              <div
                className="lesson-manage-dialog__content"
                key={manageLoading && !lessonPreview ? "loading" : !managed && !lessonPreview ? "error" : manageOutcome ? "outcome" : manageMode}
              >
              {manageLoading && lessonPreview ? (
                renderLessonPreview(lessonPreview)
              ) : manageLoading ? (
                <div className="lesson-manage-dialog__loading">
                  <p className="eyebrow">One moment</p>
                  <h2 id="lesson-manage-heading">Opening your lesson…</h2>
                </div>
              ) : manageMode === "sequence-stopped" ? (
                <>
                  <h2 id="lesson-manage-heading">Weekly update</h2>
                  <div className="booking-outcome" role="status">
                    <CheckCircle2 size={20} aria-hidden="true" />
                    <p>{manageOutcome}</p>
                  </div>
                  {accountRefreshNotice}
                  <button className="button button--outline button--compact lesson-manage-dialog__done" onClick={dismissManagedDialog} type="button">
                    Done
                  </button>
                </>
              ) : managed ? (
                <>
                  {/* A booked lesson needs no badge: only a cancelled or an
                      unfinished one says so, with the past lessons' own mark. */}
                  {managed.booking.status === "cancelled" || managed.booking.status === "pending_payment" ? (
                    <p className="lesson-calendar__status">
                      {managed.booking.status === "cancelled"
                        ? <CircleX size={13} aria-hidden="true" />
                        : <AlertCircle size={13} aria-hidden="true" />}
                      {managed.booking.status === "cancelled" ? "Cancelled" : "Not confirmed"}
                    </p>
                  ) : null}
                  {/* A lesson's own date is the title of its pop-up; the words
                      stand only for a decision about it, or its outcome. */}
                  <h2 className={manageMode === "view" && !manageOutcome ? "visually-hidden" : undefined} id="lesson-manage-heading">
                    {manageMode === "confirm-cancel"
                      ? manageAction === "stop" ? "Stopping weekly repeats" : cancelEveryWeek ? "Cancel weekly lessons?" : "Cancel this lesson?"
                      : manageMode === "pay-by-card"
                        ? "Pay by card"
                        : manageOutcome
                          ? paymentMoving ? "Nearly there" : "All sorted"
                          : "Manage this lesson"}
                  </h2>

                  {manageOutcome ? (
                    <div className="booking-outcome" role="status">
                      <CheckCircle2 size={20} aria-hidden="true" />
                      <p>{manageOutcome}</p>
                    </div>
                  ) : null}
                  {lessonCardReturn && manageMode === "view" ? (
                    <div className="booking-outcome" role={lessonCardReturn.state === "slow" ? "alert" : "status"}>
                      {lessonCardReturn.state === "slow" ? <AlertCircle size={20} aria-hidden="true" /> : <Clock3 size={20} aria-hidden="true" />}
                      <p>{lessonCardReturn.state === "confirming" ? "Confirming your card…" : "Your card hasn’t been confirmed yet. You can try again."}</p>
                    </div>
                  ) : null}

                  {manageMode === "confirm-cancel" && cancelEveryWeek && weeklyRun ? null : (
                    <div className={`lesson-manage-dialog__lesson${manageMode === "view" && !manageOutcome ? " lesson-manage-dialog__lesson--title" : ""}`}>
                      <strong className="lesson-when"><span>{formatLongDate(managed.booking.startAt, zoneOf(managed.booking))}</span><span className="visually-hidden">, </span><span className="lesson-when__time">{lessonTime(managed.booking.startAt, zoneOf(managed.booking))}</span></strong>
                      <span>{formatBookedLessonLabel(managed.booking.lessonType)} · {managed.booking.location === "porto" ? LESSON_AREA : "Online"}{bookedPrice(managed.booking)}</span>
                      {/* Joining belongs to the lesson itself, not to a decision
                          about it, and not to one that is over. */}
                      {manageMode === "view" && Date.parse(managed.booking.endAt) > clock ? (
                        <MeetingLink meetingUrl={managed.booking.meetingUrl} location={managed.booking.location} status={managed.booking.status} />
                      ) : null}
                    </div>
                  )}

                  {accountRefreshNotice}

                  {/* Their own cancellation, while its time is still free
                      (10 November 2026): one press puts it back. What it
                      costs and how it is paid are dabs, said once. On a
                      card, pressing is the agreement, so the change and
                      no-show rule it agrees to is here in the site's words. */}
                  {rebookOffered && managed.rebookPriceCents !== undefined && manageMode === "view" ? (
                    <>
                      <ul className="booking-payment-facts">
                        <li>Same time, {managed.rebookPriceCents === 0 ? "free" : formatMoneyCents(managed.rebookPriceCents)}</li>
                        {managed.rebookPayment === "direct" ? <li>Paid to {TUTOR_NAME} directly</li>
                          : managed.rebookPayment === "card" ? <>
                            <li>Charged to your card at the end of the lesson</li>
                            <FeeFacts feeCents={lateFeeCents} noShowFeeCents={noShowFeeCents} noticeHours={noticeHours} />
                          </> : null}
                      </ul>
                      {manageAlert}
                      <div className="lesson-manage-dialog__actions">
                        <button className="button button--coral button--compact" disabled={manageWorking} onClick={rebookManagedLesson} type="button">
                          {manageWorking ? "Booking…" : "Book again"}
                        </button>
                        <button className="button button--outline button--compact" disabled={manageWorking} onClick={dismissManagedDialog} type="button">
                          Done
                        </button>
                      </div>
                    </>
                  ) : null}
                  {!manageOutcome && manageMode === "view" ? (
                    <>
                      {managed.booking.status === "pending_payment" ? (
                        <div className="lesson-calendar__notice">
                          <p>This lesson isn’t booked yet, as your card wasn’t saved. Book it again to finish.</p>
                          <button className="button button--coral button--compact" onClick={() => {
                            closeManagedLesson();
                            startBookingJourney();
                          }} type="button">Book a lesson</button>
                        </div>
                      ) : null}
                      {([ ["lesson", managed.paymentsDue?.lesson, "lesson payment"], ["same-day-fee", managed.paymentsDue?.sameDayFee, "late change fee"] ] as const).map(([purpose, amount, label]) => amount != null ? (
                        <div className="lesson-calendar__notice" key={purpose}>
                          <p>Your {label} of {formatMoneyCents(amount)} is still to pay.</p>
                          {duePayment?.purpose === purpose && duePayment.error ? (
                            <div className="booking-alert" role="alert">
                              <AlertCircle size={18} aria-hidden="true" />
                              <p>{duePayment.error}</p>
                            </div>
                          ) : null}
                          <button className="button button--coral button--compact" disabled={manageWorking} type="button" onClick={async () => {
                            if (!managedToken) return;
                            const request = managedRequest.current;
                            // As with a new booking: leaving the page retires the payment.
                            const page = window.location.pathname;
                            const current = () => request === managedRequest.current && window.location.pathname === page;
                            setManageAction("payment"); setManageError(""); setDuePayment({ purpose, error: "" });
                            try {
                              const result = await recoverBookingPayment(managedToken, purpose);
                              if (!current()) return;
                              // The browser's own Back can bring this page back exactly as it was
                              // left, still "Opening secure payment…" with nothing to press.
                              window.addEventListener("pageshow", (event) => { if (event.persisted) setManageAction(null); }, { once: true });
                              window.location.assign(stripePaymentUrl(result.url));
                            } catch (error) {
                              if (!current()) return;
                              setDuePayment({ purpose, error: error instanceof Error ? error.message : "Please try again shortly." });
                              setManageAction(null);
                            }
                          }}>{manageAction === "payment" && duePayment?.purpose === purpose ? "Opening secure payment…" : `Pay ${formatMoneyCents(amount)} securely`}</button>
                        </div>
                      ) : null)}
                      {managed.changeLocked && managed.booking.status === "confirmed" ? (
                        <p className="lesson-calendar__notice">
                          This lesson is less than {managedNoticeHours} hours away and can&rsquo;t be changed or cancelled.
                        </p>
                      ) : paymentMoving && Date.parse(managed.booking.endAt) > clock ? (
                        <p className="lesson-calendar__notice">
                          A payment or refund is still going through, so this lesson can&rsquo;t be changed or cancelled just now.
                        </p>
                      ) : !managed.booking.paidByHand && managed.sameDayFeeApplies && managed.booking.status === "confirmed" ? (
                        <p className="lesson-calendar__notice">
                          Changing or cancelling now costs {formatMoneyCents(managed.booking.sameDayFeeCents)}{Date.parse(managed.booking.startAt) <= clock ? ", as the lesson has already started." : `, as it’s less than ${managedNoticeHours} hours away.`}
                          {managed.sameDayFeeAutomatic ? " Your saved card is charged when you confirm." : ""}
                        </p>
                      ) : managed.booking.paidByHand && managed.booking.status === "confirmed" && Date.parse(managed.booking.startAt) - clock < managedNoticeHours * 3_600_000 ? (
                        <p className="lesson-calendar__notice">
                          This lesson is {Date.parse(managed.booking.startAt) <= clock ? "already underway" : `less than ${managedNoticeHours} hours away`} and is already paid. {TUTOR_NAME} handles any adjustment directly.
                        </p>
                      ) : null}

                      {/* The weekly time is a quiet fact; a stopped repeat says so. */}
                      {resolvedManagedSeriesId && managed.booking.status === "confirmed" ? (
                        <div className="lesson-manage-dialog__series">
                          <Repeat aria-hidden="true" size={17} />
                          <div>
                            <strong>
                              {activeManagedSeries
                                ? weeklyTimeLabel(activeManagedSeries)
                                : "No longer repeating"}
                            </strong>
                            {activeManagedSeries ? null : <span>The lessons already booked stay in your calendar.</span>}
                          </div>
                        </div>
                      ) : null}

                      {rebookOffered ? null : manageAlert}
                      {/* One Change and one Cancel; a weekly lesson chooses
                          this lesson or every week inside each. */}
                      {lessonChangeable || weeklyRun ? (
                        <div className="lesson-manage-dialog__actions">
                          <button
                            className={`button button--compact ${managed.paymentsDue?.lesson != null || managed.paymentsDue?.sameDayFee != null ? "button--blue" : "button--coral"}`}
                            onClick={() => beginManagedReschedule(!lessonChangeable)}
                            type="button"
                          >
                            Change lesson
                          </button>
                          <button
                            className="button button--outline button--compact"
                            onClick={() => transitionBooking(() => {
                              setManageError("");
                              setCancelEveryWeek(!lessonChangeable);
                              setManageMode("confirm-cancel");
                            })}
                            type="button"
                          >
                            Cancel lesson
                          </button>
                        </div>
                      ) : null}
                    </>
                  ) : null}

                  {/* Cancel, where it stands: a weekly lesson chooses this
                      lesson or every week first (11 November 2026). The step
                      is the question, so each press here is the answer. */}
                  {manageMode === "confirm-cancel" ? (
                    <div className="lesson-manage-dialog__decision">
                      {weeklyRun ? (
                        <WeekChoice
                          disabled={manageWorking}
                          lessonClosed={!lessonChangeable}
                          name="lesson-cancel-scope"
                          onChange={(everyWeek) => transitionBooking(() => { setManageError(""); setCancelEveryWeek(everyWeek); })}
                          verb="Cancel"
                          everyWeek={cancelEveryWeek}
                        />
                      ) : null}
                      {cancelEveryWeek && weeklyRun ? (
                        <>
                          {runLessons.length ? (
                            <WeeklyChanges lessons={runLessons} kept={runKept} uncertain={uncertain} studentZone={studentZone}
                              noticeHours={noticeHours} stopping={manageAction === "stop"} />
                          ) : <p>No new weeks will be added.</p>}
                          {manageAlert}
                          <div className="lesson-manage-dialog__actions" aria-live="polite">
                            {movingLessons.length || uncertain.size ? (
                              <button className="button button--coral button--compact" disabled={manageWorking} onClick={() => stopManagedSequence(true)} type="button">
                                {manageAction === "cancel" ? "Cancelling…" : uncertain.size ? "Cancel eligible lessons"
                                  : `Cancel ${movingLessons.length} ${movingLessons.length === 1 ? "lesson" : "lessons"}`}
                              </button>
                            ) : (
                              <button className="button button--coral button--compact" disabled={manageWorking} onClick={() => stopManagedSequence(false)} type="button">
                                {manageAction === "stop" ? "Stopping…" : "Stop repeating"}
                              </button>
                            )}
                            <button
                              className="button button--outline button--compact"
                              disabled={manageWorking}
                              onClick={() => transitionBooking(() => setManageMode("view"))}
                              type="button"
                            >
                              Back
                            </button>
                          </div>
                          {movingLessons.length || uncertain.size ? (
                            <div className="lesson-manage-dialog__way-in" aria-live="polite">
                              <p>Or keep {runLessons.length === 1 ? "the booked lesson" : `all ${runLessons.length} lessons`}</p>
                              <button className="teacher-quiet" disabled={manageWorking} onClick={() => stopManagedSequence(false)} type="button">
                                {manageAction === "stop" ? "Stopping…" : "Stop repeating"}
                              </button>
                            </div>
                          ) : null}
                        </>
                      ) : lessonChangeable ? (
                        <>
                          {/* "Only this date" matters where other weeks stay booked;
                              a one-off lesson needs no such reassurance. */}
                          {resolvedManagedSeriesId || (managed.refundOnCancel && managed.booking.amountCents) || managed.booking.paidByHand || managed.sameDayFeeApplies ? (
                            <ul className="booking-payment-facts">
                              {resolvedManagedSeriesId ? <li>This only cancels the lesson on this date</li> : null}
                              {managed.refundOnCancel && managed.booking.amountCents
                                ? <li>Your {formatMoneyCents(managed.booking.amountCents)} comes back to your card</li>
                                : null}
                              {managed.booking.paidByHand
                                ? <li>This lesson is already paid, so {TUTOR_NAME} handles any refund or adjustment directly</li>
                                : null}
                              {!managed.booking.paidByHand && managed.sameDayFeeApplies
                                ? managed.sameDayFeeAutomatic
                                  ? <li>Your saved card is charged the {formatMoneyCents(managed.booking.sameDayFeeCents)} late change fee, and nothing for the lesson</li>
                                  : <li>The {formatMoneyCents(managed.booking.sameDayFeeCents)} late change fee applies once per lesson</li>
                                : null}
                            </ul>
                          ) : null}
                          {manageAlert}
                          <div className="lesson-manage-dialog__actions">
                            <button className="button button--coral button--compact" disabled={manageWorking} onClick={cancelManagedLesson} type="button">
                              {manageWorking ? "Cancelling…" : "Yes, cancel it"}
                            </button>
                            <button
                              className="button button--outline button--compact"
                              disabled={manageWorking}
                              onClick={() => transitionBooking(() => setManageMode("view"))}
                              type="button"
                            >
                              Keep lesson
                            </button>
                          </div>
                        </>
                      ) : null}
                    </div>
                  ) : null}

                  {/* Pay by card (10 November 2026): what is agreed as the
                      dialog's dabs, in the site's words, then one press that
                      is the agreement and opens Stripe's page. */}
                  {manageMode === "pay-by-card" && lessonCardOffer ? (
                    <div className="lesson-manage-dialog__decision">
                      {lessonCardOffer.everyWeek ? (
                        <div aria-label="Pay for" className={`segmented segmented--position-${cardScope === "run" ? 1 : 0}`} role="radiogroup">
                          <span aria-hidden="true" className="segmented__thumb" />
                          {(["lesson", "run"] as const).map((option) => (
                            <label className={cardScope === option ? "is-active" : ""} key={option}>
                              <input
                                checked={cardScope === option}
                                disabled={manageWorking}
                                name="lesson-card-scope"
                                onChange={() => setCardScope(option)}
                                type="radio"
                                value={option}
                              />
                              {option === "lesson" ? "This lesson" : "Every week"}
                            </label>
                          ))}
                        </div>
                      ) : null}
                      <ul className="booking-payment-facts" id="lesson-card-terms">
                        {lessonCardOffer.everyWeek && cardScope === "run"
                          ? <li>{formatMoneyCents(lessonCardOffer.priceCents)} a lesson, charged {CHARGED_EACH}</li>
                          : <li>{formatMoneyCents(lessonCardOffer.priceCents)}, charged to your card at the end of the lesson</li>}
                        <FeeFacts feeCents={lateFeeCents} noShowFeeCents={noShowFeeCents} noticeHours={noticeHours} />
                        {lessonCardOffer.everyWeek && cardScope === "run" ? <li>Weekly lessons carry on until you stop them</li> : null}
                        {/* One card a student: lessons already on a card are then charged to this one. */}
                        {lessonCardOffer.replacesCard ? <li>This card replaces the one saved before</li> : null}
                        <li>
                          The full rules are in{" "}
                          <a aria-haspopup="dialog" data-terms-privacy href="#terms-privacy">terms &amp; privacy</a>
                        </li>
                      </ul>
                      {manageAlert}
                      <div className="lesson-manage-dialog__actions">
                        <button aria-describedby="lesson-card-terms" className="button button--coral button--compact" disabled={manageWorking} onClick={startManagedLessonCard} type="button">
                          {manageWorking ? "Opening…" : "Agree & add card"}
                        </button>
                        <button
                          className="button button--outline button--compact"
                          disabled={manageWorking}
                          onClick={() => transitionBooking(() => { setManageError(""); setManageMode("view"); })}
                          type="button"
                        >
                          Back
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {manageOutcome && !rebookOffered && manageMode === "view" ? manageAlert : null}
                  {(manageOutcome || ((managed.booking.status === "cancelled" || Date.parse(managed.booking.endAt) <= clock || managed.changeLocked || paymentMoving) && !weeklyRun)) && !(rebookOffered && manageMode === "view") ? (
                    <button className="button button--outline button--compact lesson-manage-dialog__done" onClick={dismissManagedDialog} type="button">
                      Done
                    </button>
                  ) : null}

                  {/* A lesson Inês added that is paid to her directly says so,
                      with the one press that starts paying for it by card
                      from here (10 November 2026). */}
                  {offersLessonCard && manageMode === "view" ? (
                    <div className="lesson-manage-dialog__way-in">
                      <p>Paid to {TUTOR_NAME} directly</p>
                      <button
                        className="teacher-quiet"
                        onClick={() => transitionBooking(() => {
                          setCardScope("lesson");
                          setManageError("");
                          setLessonCardReturn(null);
                          setManageMode("pay-by-card");
                        })}
                        type="button"
                      >
                        Pay by card
                      </button>
                    </div>
                  ) : null}

                  {/* From an email link, a lesson Inês added and is paid for
                      directly: one way into the account (10 November 2026).
                      It signs nobody in itself. Where a card can pay for the
                      lesson from here, the account is only for seeing every
                      lesson; otherwise it is also where a card is added. */}
                  {offersAccountLink && manageMode === "view" ? (
                    lessonSignInLink.state === "sent" ? (
                      <p className="lesson-manage-dialog__way-in" role="status">{SIGN_IN_LINK_SENT}</p>
                    ) : (
                      <div className="lesson-manage-dialog__way-in">
                        <p>{lessonSignInLink.error || (lessonCardOffer ? "See all your lessons" : "See all your lessons and pay by card")}</p>
                        <button className="teacher-quiet" disabled={lessonSignInLink.state === "sending"} onClick={emailLessonSignInLink} type="button">
                          {lessonSignInLink.state === "sending" ? "Sending…" : "Email me a sign-in link"}
                        </button>
                      </div>
                    )
                  ) : null}
                </>
              ) : (
                <>
                  <p className="eyebrow">Your lesson</p>
                  <h2 id="lesson-manage-heading">That lesson couldn&rsquo;t be opened</h2>
                  <div className="booking-alert" role="alert">
                    <AlertCircle size={18} aria-hidden="true" />
                    <div className="booking-alert__body">
                      <p>{manageError || "Please try again."}</p>
                      <div className="booking-alert__actions">
                        <button className="button button--outline button--compact" onClick={() => void openManaged(managedToken, managedSeriesId)} type="button">
                          Try again
                        </button>
                      </div>
                    </div>
                  </div>
                  {/* An old or forwarded email link: signing in shows every lesson. */}
                  {!student ? (
                    <button className="button button--blue booking-confirm-button" onClick={openLessonsJourney} type="button">
                      Sign in to see your lessons
                    </button>
                  ) : null}
                  <button className="button button--outline button--compact lesson-manage-dialog__done" onClick={dismissManagedDialog} type="button">
                    Close
                  </button>
                </>
              )}
              </div>
            </div>
            ) : null}
          </div>
          </OverPage>
        ) : null}

        {cardReturn ? (
          <div
            className={`booking-card-return booking-card-return--${cardReturn.state}`}
            role={cardReturn.state === "slow" ? "alert" : "status"}
          >
            {cardReturn.state === "confirmed" ? (
              <CheckCircle2 size={20} aria-hidden="true" />
            ) : cardReturn.state === "confirming" ? (
              <Clock3 size={20} aria-hidden="true" />
            ) : (
              <AlertCircle size={20} aria-hidden="true" />
            )}
            <p>
              {cardReturn.state === "confirming"
                ? "Confirming your booking…"
                : cardReturn.state === "confirmed"
                  ? "You’re booked in. Your confirmation email is on its way."
                  : `We couldn’t confirm your booking yet. Please check your lessons, or message ${TUTOR_NAME}.`}
            </p>
            {cardReturn.state === "slow" ? (
              <a className="button button--outline-light button--compact" href={CONTACT_WHATSAPP_URL} target="_blank" rel="noreferrer">
                Message {TUTOR_NAME}<span className="visually-hidden"> (opens in a new tab)</span>
              </a>
            ) : null}
            {cardReturn.state !== "confirming" ? (
              <button aria-label="Dismiss" className="booking-card-return__close" onClick={() => {
                const giveFocus = holdFocus();
                setCardReturn(null);
                giveFocus(() => Array.from(document.querySelectorAll<HTMLElement>(".unified-calendar-shell :is(button, a[href]):not([disabled])")).find((control) => control.getClientRects().length));
              }} type="button">
                <X size={18} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        ) : null}

        {manageDialogOpen || loadError ? null : accountRefreshNotice}

        {lessonsLoading && !pendingSignIn ? <LessonsLoading todayKey={viewTodayKey || todayKey} /> : null}

        {pendingSignIn ? (
          <section className="booking-workflow-sign-in" id="booking-lessons-sign-in" tabIndex={-1}>
            <div className="auth-panel sign-in-link">
              <AssetMark asset="/visuals/v2-splats/built-around-you-splat-v2.svg" className="auth-panel__mark" />
              <h2>Welcome</h2>
              {/* What the page is for, said once. The rules and what they pay
                  for come on the next page, not here as well (2 November 2026,
                  Dan: "rather than repeated"). */}
              <p className="auth-panel__intro">
                {/* A payment approval link says what it is for (2 November 2026). */}
                {cardBookingId ? "Sign in to pay for your lessons." : `Your lessons with ${TUTOR_NAME}, all in one place.`}
                {/* Someone else's account open on this device: say what the press does. */}
                {student ? ` You’re signed in as ${student.name}; this switches to the account the link was sent for.` : null}
              </p>
              {signInLinkError ? (
                <div className="booking-alert booking-alert--error" role="alert">
                  <AlertCircle size={18} aria-hidden="true" />
                  <p>{signInLinkError}</p>
                </div>
              ) : null}
              {signInLinkError ? (
                <button
                  className="button button--blue booking-confirm-button"
                  onClick={() => {
                    setPendingSignIn("");
                    // Signed out, the panel opens on asking for a new link.
                    if (student) setSignInLinkError("");
                    else setShowAccountSignIn(true);
                  }}
                  type="button"
                >
                  {student ? "Back to your lessons" : "Email me a new link"}
                </button>
              ) : (
                <form
                  className="sign-in-link__form"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    if (usingSignInLink || (signInAddEmail && !welcomeEmailReady)) return;
                    const request = ++signInLinkRequest.current;
                    const session = readSession();
                    const page = window.location.pathname;
                    const current = () => request === signInLinkRequest.current && readSession() === session && window.location.pathname === page;
                    setUsingSignInLink(true);
                    try {
                      const result = await confirmSignInLink(pendingSignIn);
                      if (!current()) return;
                      // Signed in either way; an address that can't be taken
                      // is asked for again on Your lessons, with the reason.
                      // The address goes before the session is stored, so Your
                      // lessons first renders already knowing it was sent and
                      // never asks for it a second time.
                      let sent: { studentId: string; email: string } | null = null;
                      if (signInAddEmail && !result.student.email) {
                        try {
                          const reply = await requestEmailChange(result.session, welcomeEmail.trim());
                          sent = { studentId: result.student.id, email: reply.pending };
                        } catch {
                          sent = null;
                        }
                      }
                      storeSession(result.session);
                      setWelcomeEmailSent(sent);
                      if (request !== signInLinkRequest.current) return;
                      setPendingSignIn("");
                      enterLessons(result.student);
                    } catch (caught) {
                      if (!current()) return;
                      setSignInLinkError(caught instanceof SessionStorageError
                        ? "Your browser couldn’t save your sign-in, and this link has now been used. Allow site storage, then ask for a new link below."
                        : caught instanceof Error ? caught.message : "That sign-in link couldn’t be used. Enter your email for a new one.");
                    } finally {
                      if (request === signInLinkRequest.current) setUsingSignInLink(false);
                    }
                  }}
                >
                  {signInAddEmail ? (
                    <label>
                      <span>Your email</span>
                      <input
                        aria-describedby="sign-in-link-email-why"
                        autoCapitalize="none"
                        autoComplete="email"
                        autoCorrect="off"
                        onChange={(event) => setWelcomeEmail(event.target.value)}
                        placeholder="you@example.com"
                        required
                        spellCheck={false}
                        type="email"
                        value={welcomeEmail}
                      />
                      <small id="sign-in-link-email-why">So you can sign in on any phone or computer.</small>
                    </label>
                  ) : null}
                  <button
                    className={`button ${cardBookingId ? "button--coral" : "button--blue"} booking-confirm-button`}
                    disabled={usingSignInLink || (signInAddEmail && !welcomeEmailReady)}
                    type="submit"
                  >
                    {usingSignInLink ? "Signing in…" : "See my lessons"}
                  </button>
                </form>
              )}
            </div>
          </section>
        ) : needsLessonsSignIn ? (
          <section className="booking-workflow-sign-in" id="booking-lessons-sign-in" tabIndex={-1}>
            {/* No Back above it: the header's Booking already starts a
                booking afresh (27 October 2026, Dan: "is there even a purpose
                in the back button?"). */}
            <AuthPanel
              heading="Your account"
              headingLevel={2}
              initialError={signInLinkError}
              initialMode={signInLinkError ? "link" : "signin"}
              onSignedIn={enterLessons}
            />
          </section>
        ) : null}

        {intent === "book" && !managed && !lessonType && !isConfirmingBooking && !loadError ? (
          <p className="booking-state-note booking-state-note--initial">Loading lessons…</p>
        ) : null}

        {showWorkflowCalendar ? (
          <div
            className="unified-calendar-shell"
            style={managed && isManagedReschedule && managedCalendarPlaceholderHeight
              ? { height: `${managedCalendarPlaceholderHeight}px` }
              : undefined}
          >
          <OverPage when={Boolean(managed && isManagedReschedule)}>
          <div
            aria-labelledby={managed && isManagedReschedule ? "managed-reschedule-heading" : undefined}
            aria-modal={managed && isManagedReschedule ? true : undefined}
            className={`unified-calendar${isLessonsCalendarOverview ? " unified-calendar--overview" : ""}${
              managed && isManagedReschedule ? " unified-calendar--managed-overlay" : ""
            }${intent === "book" && !managed ? " unified-calendar--booking" : ""}`}
            id="lesson-calendar"
            // Your lessons, booking and changing a lesson are different views of
            // the calendar: moving between them brings a new one, which dissolves
            // in, rather than one card's edges jumping to the next one's.
            key={isLessonsCalendarOverview ? "lessons" : managed && isManagedReschedule ? "change" : "booking"}
            onKeyDown={managed && isManagedReschedule ? keepDialogFocus : undefined}
            ref={managedRescheduleRef}
            role={managed && isManagedReschedule ? "dialog" : undefined}
            tabIndex={managed && isManagedReschedule ? -1 : undefined}
          >
          {managed && isManagedReschedule ? (
            <button
              aria-label="Close lesson management"
              className="lesson-manage-workspace__close"
              disabled={manageWorking}
              onClick={dismissManagedDialog}
              type="button"
            >
              <X aria-hidden="true" size={22} strokeWidth={2} />
            </button>
          ) : null}
          {managed && isManagedReschedule ? (
            // The task and the lesson as it stands come first: above the
            // calendar on a phone, across the top on a wide screen.
            <div className="managed-lesson__head">
              {/* One screen for its time, length and place (11 November
                  2026); a weekly lesson chooses this lesson or every week. */}
              <h2 id="managed-reschedule-heading">Change your lesson</h2>
              {weeklyRun ? (
                <WeekChoice
                  disabled={manageWorking}
                  everyWeek={changingEveryWeek}
                  lessonClosed={!lessonChangeable}
                  name="managed-change-scope"
                  onChange={chooseChangeScope}
                  verb="Change"
                />
              ) : null}
              <p className="managed-lesson__current-time">
                Currently{" "}
                {changingEveryWeek && activeManagedSeries
                  ? weeklyTimeLabel(activeManagedSeries)
                  : `${formatShortDay(managed.booking.startAt, zoneOf(managed.booking))}, ${lessonTime(managed.booking.startAt, zoneOf(managed.booking))}`}
                {!changingEveryWeek ? ` · ${formatBookedLessonLabel(managed.booking.lessonType)}` : null}
              </p>
            </div>
          ) : null}
          {intent === "book" && !managed ? (savedChoices.length || activeChange ? bookingProgressBar() : bookingChoicesBar()) : null}
          <div
            className="calendar-panel unified-calendar__grid"
          >
            {isLessonsCalendarOverview ? <AccountSignature mark={student?.mark} /> : null}
            {isLessonsCalendarOverview ? (
              <div className="lesson-overview">
                <div className="lesson-overview__header">
                  <div className="lesson-overview__heading">
                    <div className="upcoming-lessons__title-line">
                      <h2 className="eyebrow" id="upcoming-lessons-heading" tabIndex={-1}>Your lessons</h2>
                    </div>
                    {student ? (
                      <AccountMenu
                        current="upcoming"
                        mark={student.mark}
                        name={student.name}
                        onSelect={openAccountView}
                        onSignOut={signOut}
                      />
                    ) : null}
                  </div>
                  <button
                    className="button button--coral button--compact lesson-overview__book"
                    onClick={() => startBookingJourney()}
                    type="button"
                  >
                    <span>Book<span className="lesson-overview__book-more"> a lesson</span></span>
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                </div>
                {nextLesson ? (
                  <div className={`lesson-overview__next${nextLessonOnFirstPage ? " lesson-overview__next--on-calendar" : ""}`}>
                    <LessonMark
                      className="lesson-overview__next-mark"
                      durationMinutes={nextLesson.lessonType.durationMinutes}
                      lessonTypeId={nextLesson.lessonType.id}
                      location={nextLesson.location}
                      recurring={isWeeklyLesson(nextLesson)}
                    />
                    <button className="lesson-overview__next-open" onClick={(event) => openBookedLesson(nextLesson, event.currentTarget)} type="button">
                      <span className="eyebrow">{Date.parse(nextLesson.startAt) <= clock ? "Happening now" : "Next lesson"}</span>
                      {/* One plain line: the calendar's header says which
                          clock the times are on. */}
                      <strong>
                        <WhenText
                          long={`${formatLongDate(nextLesson.startAt, zoneOf(nextLesson))}, ${formatSlotTime(nextLesson.startAt, zoneOf(nextLesson))}`}
                          short={`${formatShortDay(nextLesson.startAt, zoneOf(nextLesson))}, ${formatSlotTime(nextLesson.startAt, zoneOf(nextLesson))}`}
                        />
                      </strong>
                      <span>
                        {formatBookedLessonLabel(nextLesson.lessonType)} · {nextLesson.location === "porto" ? LESSON_AREA : "Online"}
                        {isWeeklyLesson(nextLesson) ? " · Weekly" : ""}{bookedPrice(nextLesson)}
                      </span>
                      <span className="lesson-manage-link">Manage lesson <ChevronRight size={15} aria-hidden /></span>
                    </button>
                    <MeetingLink meetingUrl={nextLesson.meetingUrl} location={nextLesson.location} status={nextLesson.status} />
                  </div>
                ) : (
                  <div className="lesson-overview__empty-row">
                    <p className="lesson-overview__empty">Nothing booked yet.</p>
                    {loadedAccount?.usualSlot?.bookable && loadedAccount.usualSlot.nextStartAt ? (
                      <button
                        className="teacher-quiet lesson-overview__usual"
                        onClick={startUsualSlotBooking}
                        type="button"
                      >
                        Book again · {formatShortDay(loadedAccount.usualSlot.nextStartAt, zoneOf(loadedAccount.usualSlot))}, {formatSlotTime(loadedAccount.usualSlot.nextStartAt, zoneOf(loadedAccount.usualSlot))}
                      </button>
                    ) : null}
                  </div>
                )}
              </div>
            ) : null}
            {/* The calendar's own header, as any calendar has one: its month,
                which clock its times are on and the arrows. The key sits under
                the grid, with the days it explains. */}
            <div className="unified-calendar__toolbar">
              <div className="unified-calendar__heading">
                <div className="unified-calendar__title">
                  <p aria-live="polite" className="unified-calendar__month">
                    <WhenText long={calendarMonthsLabel.long} short={calendarMonthsLabel.short} />
                  </p>
                </div>
                {/* A student whose clock differs from Porto's is told which clock
                    the times are on, one at a time: their own, or Porto's for
                    a lesson there. Booking follows the place chosen. Your
                    lessons, holding both, names the next lesson's clock and
                    switches while another lesson is hovered or focused. A
                    touch screen has no hover, so there it names both, each
                    after the mark its lessons carry. */}
                {studentClockDiffers && !(managed && isManagedReschedule) ? (
                  isLessonsCalendarOverview && calendarBookings.some((booking) => booking.location === "porto") ? (
                    <p className={`calendar-zone calendar-zone--switching${nextLesson?.location === "porto" ? " calendar-zone--porto" : ""}`}>
                      <Clock3 size={15} aria-hidden="true" />
                      <span className="visually-hidden">Times are in {viewZoneName}; lessons in {TUTOR_CITY} are in {HOME_CLOCK}</span>
                      <strong aria-hidden="true">
                        <span className="calendar-zone__own"><Globe size={13} strokeWidth={2.4} />{viewZoneName}</span>
                        <span className="calendar-zone__porto"><UserRound size={13} strokeWidth={2.4} />{HOME_CLOCK}</span>
                      </strong>
                    </p>
                  ) : (
                    <p className="calendar-zone">
                      <Clock3 size={15} aria-hidden="true" />
                      <span>
                        <span className="visually-hidden">Times are in </span>
                        <strong>{viewZone === BOOKING_TIME_ZONE ? HOME_CLOCK : viewZoneName}</strong>
                      </span>
                    </p>
                  )
                ) : null}
              </div>
              <div className="unified-calendar__range-actions">
                {!restrictedWeeks && visibleCalendarWeekCount !== 1 && calendarPages.length > 1 ? (
                  <div className="calendar-pager">
                    {calendarPageIndex > 0 ? (
                      <button
                        aria-controls="booking-calendar-weeks"
                        aria-label="Earlier weeks"
                        className="calendar-pager__step"
                        disabled={manageWorking}
                        onClick={() => turnCalendarPage(-1)}
                        type="button"
                      >
                        <ChevronLeft size={18} aria-hidden="true" />
                      </button>
                    ) : null}
                    {calendarPageIndex < calendarPages.length - 1 ? (
                      <button
                        aria-controls="booking-calendar-weeks"
                        aria-label={laterLessonCount ? `Later weeks, ${laterLessonCount} more ${laterLessonCount === 1 ? "lesson" : "lessons"}` : "Later weeks"}
                        className="calendar-pager__step"
                        disabled={manageWorking}
                        onClick={() => turnCalendarPage(1)}
                        type="button"
                      >
                        <ChevronRight size={18} aria-hidden="true" />
                        {laterLessonCount ? <span className="calendar-pager__count" aria-hidden="true">{laterLessonCount}</span> : null}
                      </button>
                    ) : null}
                  </div>
                ) : null}
                {returnCalendarWeekCount && !restrictedWeeks ? (
                  <button
                    aria-controls="booking-calendar-weeks"
                    className="teacher-quiet"
                    disabled={manageWorking}
                    onClick={() => transitionBooking(() => setCalendarWeekCount(returnCalendarWeekCount))}
                    type="button"
                  >
                    Show all
                  </button>
                ) : null}
              </div>
            </div>
            <div className="calendar-weekdays" aria-hidden="true">
              {weekdayLabels.map((label) => (
                <span key={label}>{label}</span>
              ))}
            </div>

            <div
              aria-busy={loadingSlots}
              className="calendar-weeks"
              id="booking-calendar-weeks"
              // A new page, a different lesson or another view is a new set of
              // weeks, and so dissolves in (see transitionBooking).
              key={`${isLessonsCalendarOverview ? "lessons" : managed ? "managed" : "book"}-${availabilityLessonTypeId}-${
                visibleCalendarWeekCount === 1 && selectedCalendarWeek ? `compact-${selectedCalendarWeek.key}` : `page-${pageFirstKey}`
              }`}
            >
              {displayedCalendarWeeks.map((week, row) => (
                <div className="calendar-week" key={week.key}>
                  {/* The heading names the months and every 1st names its own, so
                      the seven days take the card's width at every size. The
                      days' own labels carry the full date. */}
                  {week.cells.map((cell, column) => {
                    const slots = selectableSlots(cell.key);
                    const onlineOnly = slots.length ? [] : onlineOnlySlots(cell.key);
                    const lessons = bookingsByDate[cell.key] ?? [];
                    const lessonLabel = lessons.length === 1 ? "1 lesson" : `${lessons.length} lessons`;
                    const dateLabel = formatLongDate(`${cell.key}T12:00:00Z`);
                    const canStartBooking = isLessonsCalendarOverview && cell.key >= viewTodayKey;
                    const weeklyDay = isLessonsCalendarOverview && lessons.length > 0 && lessons.every(isWeeklyLesson);
                    // Your lessons spells each booked day out: when it starts and
                    // ends, online or in person, and in full on hover or focus.
                    const lessonTip = isLessonsCalendarOverview && lessons.length ? `lesson-tip-${cell.key}` : undefined;
                    const nextDay = Boolean(lessonTip && lessons.some((booking) => booking.reference === nextLesson?.reference));
                    const dayClock = !lessonTip
                      ? ""
                      : lessons.every((booking) => booking.location === "porto")
                        ? " is-porto-day"
                        : lessons.every((booking) => booking.location !== "porto") ? " is-own-day" : "";
                    return (
                      <button
                        aria-current={cell.isToday ? "date" : undefined}
                        aria-describedby={lessonTip}
                        aria-label={`${dateLabel}${
                          lessons.length ? `, ${lessonLabel}` : ""
                        }${
                          slots.length
                            ? `, ${slots.length} ${slots.length === 1 ? "time" : "times"} free`
                            : onlineOnly.length
                              ? `, online only, ${onlineOnly.length} ${onlineOnly.length === 1 ? "time" : "times"}`
                            : lessons.length
                              ? isLessonsCalendarOverview ? (lessons.length === 1 ? ", open lesson" : ", choose a lesson to open") : ""
                              : canStartBooking ? ", book a lesson" : ", unavailable"
                        }`}
                        aria-haspopup={isLessonsCalendarOverview && lessons.length ? "dialog" : undefined}
                        aria-pressed={!isLessonsCalendarOverview && selectedDate === cell.key}
                        className={`${slots.length ? "has-availability" : onlineOnly.length ? "is-online-only" : ""}${canStartBooking ? " can-start-booking" : ""}${
                          lessons.length ? " has-booking" : ""
                        }${weeklyDay ? " has-weekly-booking" : ""}${!isLessonsCalendarOverview && selectedDate === cell.key ? " is-selected" : ""}${cell.isToday ? " is-today" : ""}${
                          nextDay ? " is-next" : ""
                        }${dayClock}${lessonTip && (row === 0 || (row === 1 && lessons.length > 2)) ? " has-tip-below" : ""}`}
                        data-date-key={cell.key}
                        disabled={manageWorking || (!canStartBooking && !slots.length && !onlineOnly.length && !lessons.length)}
                        key={cell.key}
                        onClick={(event) => {
                          if (isLessonsCalendarOverview && lessons.length === 1) {
                            openBookedLesson(lessons[0], event.currentTarget);
                            return;
                          }
                          if (isLessonsCalendarOverview && lessons.length) {
                            promptTrigger.current = event.currentTarget;
                            setBookingPromptDate(cell.key);
                            return;
                          }
                          if (isLessonsCalendarOverview && canStartBooking) {
                            startBookingJourney(cell.key);
                            return;
                          }
                          transitionBooking(() => {
                            setSelectedDate(cell.key);
                            setCalendarWeekCount(managed && !changeFormBesideCalendar() ? 1 : CALENDAR_PAGE_WEEKS);
                            setSlotNotice("");
                            setSelectedSlot(
                              currentManaged &&
                              isManagedReschedule &&
                              cell.key === managedDate &&
                              (managedLessonTypeId || currentManaged.lessonTypeId) === currentManaged.lessonTypeId
                                ? currentManaged.startAt
                                : ""
                            );
                            if (lessonType && !managed) {
                              setStep("time");
                              setSubmitError("");
                            }
                          });
                          orientTo("booking-next-step", false, true);
                        }}
                        type="button"
                      >
                        <span>
                          {/* Today's date sits in the site's one blob, which needs no key. */}
                          {cell.isToday ? <b className="today-pill">{cell.day}</b> : cell.day}
                          {cell.day === 1 ? <em>{shortMonth(cell.month, cell.key)}</em> : null}
                          {lessons.length ? (
                            <small className="calendar-booking-times">
                              {(lessons.length <= 2 ? lessons : lessons.slice(0, 1)).map((booking) => (
                                <span className={lessonTip && isWeeklyLesson(booking) ? "is-weekly" : undefined} key={booking.reference}>
                                  {lessonTip ? (
                                    booking.location === "porto"
                                      ? <UserRound aria-hidden="true" className="calendar-booking-times__place" size={12} strokeWidth={2.4} />
                                      : <Globe aria-hidden="true" className="calendar-booking-times__place" size={12} strokeWidth={2.4} />
                                  ) : null}
                                  <span className="calendar-booking-times__when">
                                    <time dateTime={booking.startAt}>{formatSlotTime(booking.startAt, calendarZoneOf(booking))}</time>
                                    {lessonTip ? <span className="calendar-booking-times__until">–{formatSlotTime(booking.endAt, calendarZoneOf(booking))}</span> : null}
                                  </span>
                                </span>
                              ))}
                              {lessons.length > 2 ? <span>+{lessons.length - 1} more</span> : null}
                            </small>
                          ) : null}
                        </span>
                        {lessonTip ? (
                          // Hovering a booked day, or reaching it by keyboard, shows its
                          // lessons in full: when, with the clock named as a time on its
                          // own names it, how long, where and whether weekly.
                          <span
                            className={`calendar-lesson-tip${column === 0 ? " calendar-lesson-tip--start" : column === 6 ? " calendar-lesson-tip--end" : ""}`}
                            id={lessonTip}
                            role="tooltip"
                          >
                            {/* A day of several lessons names its date once, above them. */}
                            {lessons.length > 1 ? <strong className="calendar-lesson-tip__day">{formatLongDate(lessons[0].startAt, zoneOf(lessons[0]))}</strong> : null}
                            {lessons.map((booking) => (
                              <span className="calendar-lesson-tip__lesson" key={booking.reference}>
                                {booking.reference === nextLesson?.reference ? (
                                  <span className="calendar-lesson-tip__next">
                                    {Date.parse(booking.startAt) <= clock ? "Happening now" : "Next lesson"}
                                  </span>
                                ) : null}
                                <strong>{lessons.length > 1 ? null : `${formatLongDate(booking.startAt, zoneOf(booking))}, `}{lessonTime(booking.startAt, zoneOf(booking))}</strong>
                                <span>
                                  {formatBookedLessonLabel(booking.lessonType)} · {booking.location === "porto" ? LESSON_AREA : "Online"}
                                  {isWeeklyLesson(booking) ? " · Weekly" : ""}{bookedPrice(booking)}
                                </span>
                              </span>
                            ))}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
            {(() => {
              const legendItems: ReactNode[] = [];
              // A swatch copies the days on screen: pale, or filled when the only one is the next lesson.
              const onlyNext = (weekly: boolean) => {
                const kind = calendarWindowBookings.filter((booking) => isWeeklyLesson(booking) === weekly);
                return isLessonsCalendarOverview && kind.length === 1 && kind[0] === nextLesson;
              };
              if (calendarBookings.some((booking) => !isLessonsCalendarOverview || !isWeeklyLesson(booking))) {
                legendItems.push(
                  <span key="booked">
                    <i className={onlyNext(false) ? "is-booked is-next" : "is-booked"} aria-hidden="true" />{" "}
                    {isLessonsCalendarOverview && calendarBookings.some(isWeeklyLesson) ? "One-off lesson" : "Booked lesson"}
                  </span>
                );
              }
              if (isLessonsCalendarOverview && calendarBookings.some(isWeeklyLesson)) {
                legendItems.push(<span key="weekly"><i className={onlyNext(true) ? "is-weekly is-next" : "is-weekly"} aria-hidden="true" /> Weekly lesson</span>);
              }
              if (isLessonsCalendarOverview && calendarBookings.some((booking) => booking.location !== "porto")) {
                legendItems.push(<span key="online"><Globe aria-hidden="true" size={12} strokeWidth={2.4} /> Online</span>);
              }
              if (isLessonsCalendarOverview && calendarBookings.some((booking) => booking.location === "porto")) {
                legendItems.push(<span key="porto"><UserRound aria-hidden="true" size={12} strokeWidth={2.4} /> {IN_PERSON}</span>);
              }
              if ((intent === "book" || isManagedReschedule) && !noFreeTimes && !noOtherTimes && !availabilityError && !loadingSlots) {
                legendItems.push(<span key="free"><i className="is-free" aria-hidden="true" /> Free to book</span>);
              }
              if (onlineOnlyOnScreen) {
                legendItems.push(<span key="online-only"><i className="is-online-only" aria-hidden="true" /> Online only</span>);
              }
              // Drop a redundant one-item legend (e.g. "Free to book" alone): a key earns its space when contrasting two or more states.
              if (legendItems.length < 2) return null;
              return (
                <div className="unified-calendar__legend" role="group" aria-label="Calendar key">
                  {legendItems}
                </div>
              );
            })()}
            {/* Once a day is chosen its times say so, in their own place. */}
            {loadingSlots && !selectedDate ? <p className="booking-state-note unified-calendar__checking">Checking what&rsquo;s free…</p> : null}
            {noOtherTimes ? <p className="booking-state-note">No other free times in these weeks.</p> : null}
            {noFreeTimes ? (
              <div className="booking-waitlist">
                <div className="booking-waitlist__row">
                  <p className="booking-state-note">No free times in these weeks.</p>
                  {waitlistJoined && waitlistJoined.lessonTypeId === lessonType?.id ? (
                    <span className="booking-waitlist__joined" role="status">
                      <CheckCircle2 size={15} aria-hidden="true" />
                      I&rsquo;ll email you if a time opens.
                      <button
                        className="teacher-quiet"
                        disabled={waitlistBusy}
                        onClick={() => void removeFromWaitlist()}
                        ref={waitlistButton}
                        type="button"
                      >
                        {waitlistBusy ? "Removing…" : "Remove me"}
                      </button>
                    </span>
                  ) : !waitlistOpen ? (
                    <button
                      className="teacher-quiet"
                      onClick={() => {
                        setWaitlistError("");
                        setWaitlistOpen(true);
                      }}
                      ref={waitlistButton}
                      type="button"
                    >
                      <Bell size={14} aria-hidden="true" />
                      Notify me when a time opens
                    </button>
                  ) : null}
                </div>
                {waitlistOpen && !(waitlistJoined && waitlistJoined.lessonTypeId === lessonType?.id) ? (
                  <form className="booking-waitlist__form" onSubmit={(event) => void submitWaitlist(event)}>
                    <div className="booking-waitlist__fields">
                      {!student ? (
                        <>
                          <label>
                            <span>Email</span>
                            <input
                              autoComplete="email"
                              autoFocus
                              disabled={waitlistBusy}
                              onChange={(event) => setWaitlistEmail(event.target.value)}
                              placeholder="you@example.com"
                              required
                              type="email"
                              value={waitlistEmail}
                            />
                          </label>
                          <label>
                            <span>Your name <em>(optional)</em></span>
                            <input
                              autoComplete="name"
                              disabled={waitlistBusy}
                              maxLength={120}
                              onChange={(event) => setWaitlistName(event.target.value)}
                              type="text"
                              value={waitlistName}
                            />
                          </label>
                        </>
                      ) : null}
                      <label>
                        <span>Preferred time</span>
                        <Choice
                          autoFocus={Boolean(student)}
                          disabled={waitlistBusy}
                          label="Preferred time"
                          onChange={setWaitlistWindow}
                          options={[["any", "Any time of day"], ["morning", "Mornings"], ["afternoon", "Afternoons"], ["evening", "Evenings"]]}
                          value={waitlistWindow}
                        />
                      </label>
                    </div>
                    {waitlistError ? <p className="booking-waitlist__error" role="alert">{waitlistError}</p> : null}
                    <div className="booking-waitlist__controls">
                      <button className="button button--blue button--small" disabled={waitlistBusy} type="submit">
                        {waitlistBusy ? "Saving…" : "Notify me"}
                      </button>
                      <button
                        className="button button--outline button--small"
                        disabled={waitlistBusy}
                        onClick={() => {
                          const giveFocus = holdFocus();
                          setWaitlistOpen(false);
                          setWaitlistError("");
                          giveFocus(() => waitlistButton.current);
                        }}
                        type="button"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : null}
                {waitlistError && !waitlistOpen ? <p className="booking-waitlist__error" role="alert">{waitlistError}</p> : null}
              </div>
            ) : null}
            {/* One schedule: what is to come on the calendar, what has been
                beneath it, each with its homework at the end of its row. */}
            {isLessonsCalendarOverview && student ? (
              <PastLessons
                bookings={myBookings}
                clock={clock}
                onOpenHomework={(id) => {
                  setHomeworkId(id);
                  openAccountView("homework");
                }}
                onOpenLesson={openBookedLesson}
                zone={studentZone}
              />
            ) : null}
          </div>

          {!isLessonsCalendarOverview ? (
          <aside
            aria-live="polite"
            className={`unified-calendar__panel${
              intent === "book" && !managed && !selectedDate && !(showAccountSignIn && !student)
                ? initialBookingLoading ? " unified-calendar__panel--loading" : " unified-calendar__panel--waiting"
                : ""
            }`}
            id="booking-next-step"
            tabIndex={-1}
          >
            <div className="unified-calendar__panel-content" key={panelMotionKey}>
            {showAccountSignIn && !student ? (
              <AuthPanel
                heading="Sign in"
                headingLevel={3}
                initialMode="signin"
                intro="Your booked lessons will appear on this calendar."
                onSignedIn={(signedIn) => {
                  transitionBooking(() => {
                    setStudent(signedIn);
                    setShowAccountSignIn(false);
                  });
                }}
              />
            ) : managed && isManagedReschedule ? (
              <div className={`unified-calendar__move${changingEveryWeek ? " unified-calendar__move--weekly" : ""}`}>
                {(changingEveryWeek ? managedDurationChoices.length > 1 : canChangeManagedDuration) ? (
                  <fieldset className="managed-lesson__duration">
                    <legend>Length</legend>
                    <div
                      className={`segmented${managedDurationChoices.findIndex((type) => type.id === managedLessonTypeId) === 1 ? " segmented--second" : ""}`}
                    >
                      <span aria-hidden="true" className="segmented__thumb" />
                      {managedDurationChoices.map((type) => (
                        <label
                          className={managedLessonTypeId === type.id ? "is-active" : ""}
                          key={type.id}
                        >
                          <input
                            aria-label={`${formatLessonDuration(type.duration_minutes)} lesson${durationPriceLabel(type)}`}
                            checked={managedLessonTypeId === type.id}
                            disabled={manageWorking}
                            name="managed-lesson-duration"
                            onChange={() => {
                              if (type.id === managedLessonTypeId) return;
                              setLoadingSlots(true);
                              setSlotsByDate({});
                              setManagedLessonTypeId(type.id);
                              // The time chosen stays while it is free at the new
                              // length (the times are read again, and one no
                              // longer free is let go), so another length can
                              // keep the same day and time.
                              setSelectedSlot(
                                selectedSlot ||
                                (currentManaged && type.id === currentManaged.lessonTypeId && selectedDate === managedDate
                                  ? currentManaged.startAt
                                  : "")
                              );
                            }}
                            type="radio"
                            value={type.id}
                          />
                          {/* The price rides in the choice rather than on a
                              line of its own (13 October 2026, Dan). */}
                          {type.duration_minutes} mins{durationPriceLabel(type)}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ) : managed.booking.lessonType.id !== "trial" && managedPaymentStatus === "paid" ? (
                  <p className="booking-state-note managed-lesson__duration-note">
                    Lesson length: {formatBookedLessonLabel(managed.booking.lessonType)}. As this lesson is already paid,
                    cancel and rebook to change its length.
                  </p>
                ) : null}
                <fieldset className="managed-lesson__duration">
                  <legend>Where</legend>
                  <div className={`segmented segmented--${managedLocation}`}>
                    <span aria-hidden="true" className="segmented__thumb" />
                    {(["online", "porto"] as const).map((option) => (
                      <label className={managedLocation === option ? "is-active" : ""} key={option}>
                        <input
                          checked={managedLocation === option}
                          disabled={manageWorking}
                          name="managed-lesson-location"
                          onChange={() => chooseManagedLocation(option)}
                          type="radio"
                          value={option}
                        />
                        {option === "online" ? (
                          <Globe size={14} strokeWidth={2.4} aria-hidden="true" />
                        ) : (
                          <UserRound size={14} strokeWidth={2.4} aria-hidden="true" />
                        )}
                        {option === "online" ? "Online" : IN_PERSON}
                      </label>
                    ))}
                  </div>
                </fieldset>
                {loadAlert}
                {/* The calendar already shows the chosen day; only the clock
                    the times are on needs saying, and only when it isn't theirs. */}
                {!selectedDate ? (
                  <p className="booking-state-note">Choose a free day on the calendar.</p>
                ) : changingEveryWeek || studentClockDiffers ? (
                  <p className="booking-state-note">{viewZoneName}</p>
                ) : null}
                {loadError ? null : accountRefreshNotice}
                {loadingSlots ? (
                  selectedDate ? <p className="booking-state-note">Checking what&rsquo;s free…</p> : null
                ) : availabilityError ? null : daySlots.length ? (
                  <>
                  <TimePicker
                    disabled={manageWorking}
                    halves={timeHalves}
                    key={selectedDate}
                    zone={viewZone}
                    renderTime={(slot) => (
                      <button
                        aria-pressed={selectedSlot === slot.startAt}
                        className={selectedSlot === slot.startAt ? "is-selected" : ""}
                        disabled={manageWorking}
                        key={slot.startAt}
                        onClick={() => setSelectedSlot(slot.startAt)}
                        type="button"
                      >
                        {formatSlotTime(slot.startAt, viewZone)}
                      </button>
                    )}
                    selected={selectedSlot}
                    slots={daySlots}
                  />
                  {dayOnlineOnly.length ? onlineOnlyLine(false) : null}
                  </>
                ) : dayOnlineOnly.length ? (
                  <>
                    {onlineOnlyLine(true)}
                    {onlineOnlyTimes()}
                  </>
                ) : selectedDate ? (
                  <p className="booking-state-note">No free times on this day.</p>
                ) : null}
                {changingEveryWeek && !loadingSlots && !availabilityError ? (
                  processing ? <p className="booking-state-note">A payment is still going through. Try again once it’s finished.</p>
                  : !runFirst ? <p className="booking-state-note">There are no later lessons outside the notice period to move.</p>
                  : !selectedManagedType ? <p className="booking-state-note">Choose an available lesson length to see the new dates.</p>
                  : lengthConflict ? (
                    <p className="lesson-calendar__notice" role="alert">
                      {formatShortDay(lengthConflict.startAt, zoneOf(lengthConflict))} can’t change length in this group.
                      Choose {lengthConflict.lessonType.durationMinutes} mins or change lessons individually.
                    </p>
                  )
                  : !proposal ? <p className="lesson-calendar__notice" role="alert">That time doesn’t exist in {TUTOR_CITY} when the clocks change. Choose another time.</p>
                  : selectedSlot && selectedManagedType && managedPrice !== undefined ? (
                    <WeeklyChanges lessons={runLessons} kept={runKept} uncertain={uncertain} studentZone={studentZone} noticeHours={noticeHours}
                      move={{ dates: proposal, location: managedLocation, typeId: selectedManagedType.id, minutes: selectedManagedType.duration_minutes, price: managedPrice }} />
                  ) : null
                ) : null}
                {managedChangeDabs.length ? (
                  <ul className="booking-payment-facts managed-lesson__facts">
                    {managedChangeDabs.map((dab) => <li key={dab}>{dab}</li>)}
                  </ul>
                ) : null}
                {manageMode === "reschedule" && !managed.booking.paidByHand && managed.sameDayFeeApplies ? (
                  <p className="lesson-calendar__notice" id="managed-change-fee">
                    Changing now costs {formatMoneyCents(managed.booking.sameDayFeeCents)}
                    {managed.sameDayFeeAutomatic ? ", charged to your saved card when you confirm" : ""}. It applies once per lesson
                    {managed.sameDayFeeAutomatic ? "; the lesson itself is charged after it" : ""}.
                  </p>
                ) : manageMode === "reschedule" && managed.booking.paidByHand && Date.parse(managed.booking.startAt) - clock < managedNoticeHours * 3_600_000 ? (
                  <p className="lesson-calendar__notice" id="managed-change-fee">
                    This lesson is {Date.parse(managed.booking.startAt) <= clock ? "already underway" : `less than ${managedNoticeHours} hours away`} and is already paid. {TUTOR_NAME} handles any adjustment directly.
                  </p>
                ) : null}
                {manageAlert}
                <div className="manage-booking__actions" aria-live="polite">
                  <button
                    aria-describedby={manageMode === "reschedule" && ((!managed.booking.paidByHand && managed.sameDayFeeApplies) || (managed.booking.paidByHand && Date.parse(managed.booking.startAt) - clock < managedNoticeHours * 3_600_000)) ? "managed-change-fee" : undefined}
                    className="button button--coral button--compact"
                    disabled={!selectedSlot || manageWorking || loadingSlots || managedChangeIsEmpty || Boolean(lengthConflict || availabilityError)}
                    onClick={moveManagedLesson}
                    type="button"
                  >
                    {manageWorking
                      ? "Changing…"
                      : manageMode === "reschedule-sequence"
                        ? "Change every week"
                        : selectedSlot
                        ? selectedSlot === managed.booking.startAt
                          ? "Save changes"
                          : `Change to ${formatSlotTime(selectedSlot, viewZone)}`
                        : "Choose a time"}
                  </button>
                  <button
                    className="button button--outline button--compact"
                    disabled={manageWorking}
                    onClick={() => transitionBooking(() => { setManageError(""); setManageMode("view"); })}
                    type="button"
                  >
                    Back
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* With no day chosen while booking, the heading already names
                    what the panel holds; an eyebrow above it would only stutter. */}
                {intent === "lessons" || (selectedDate && !bookingDateChosen) ? (
                  <p className="eyebrow">{selectedDate ? "Selected day" : "Your lessons"}</p>
                ) : null}
                <div className="unified-calendar__panel-head">
                  <h3 id="unified-calendar-panel-heading">
                    {selectedDate && bookingDateChosen ? (
                      <>
                        <span className="unified-calendar__date-long">{formatLongDate(`${selectedDate}T12:00:00Z`)}</span>
                        {/* On a phone, repeat the calendar’s
                            clock label, so a student on another clock reads it
                            here, in the year's place. */}
                        <span aria-hidden="true" className="unified-calendar__date-short">
                          {formatShortDay(`${selectedDate}T12:00:00Z`)}{" "}
                          {studentClockDiffers
                            ? <><br /><small>{viewZoneName}</small></>
                            : selectedDate.slice(0, 4)}
                        </span>
                      </>
                    ) : selectedDate
                      ? formatLongDate(`${selectedDate}T12:00:00Z`)
                      : intent === "lessons" && !calendarWindowBookings.length
                        ? "Nothing booked yet"
                        : initialBookingLoading
                          ? "Free times"
                          : "Choose a day"}
                  </h3>
                </div>
                {slotNotice ? <p className={slotNoteClass}>{slotNotice}</p> : null}

                {selectedDayBookings.length ? (
                  <div className="unified-calendar__bookings">
                    {selectedDayBookings.map((booking) => (
                      <button
                        className="lesson-calendar__lesson lesson-calendar__lesson--booked"
                        key={booking.reference}
                        onClick={() =>
                          transitionBooking(() => {
                            void openManaged(booking.manageToken, booking.seriesId);
                          })
                        }
                        type="button"
                      >
                        <LessonMark
                          className="lesson-calendar__mark"
                          durationMinutes={booking.lessonType.durationMinutes}
                          lessonTypeId={booking.lessonType.id}
                          location={booking.location}
                        />
                        <span className="lesson-calendar__lesson-copy">
                          <span className="lesson-calendar__status">
                            <CheckCircle2 size={13} aria-hidden="true" /> Booked
                          </span>
                          <strong>{formatTimeIn(booking.startAt, calendarZoneOf(booking))}</strong>
                          <span>
                            {formatBookedLessonLabel(booking.lessonType)} · {booking.location === "porto" ? LESSON_AREA : "Online"}{bookedPrice(booking)}
                          </span>
                        </span>
                        <ChevronRight aria-hidden="true" size={20} />
                      </button>
                    ))}
                  </div>
                ) : null}

                {lessonType ? (
                  <div className="unified-calendar__availability">
                    {availabilityError ? null : loadingSlots && (selectedDate || initialBookingLoading) ? (
                      <p className="booking-state-note">Checking what&rsquo;s free…</p>
                    ) : !selectedDate ? null : daySlots.length ? (
                      <>
                      <TimePicker
                        halves={timeHalves}
                        key={selectedDate}
                        renderTime={(slot) => (
                          <button
                            key={slot.startAt}
                            onClick={() => chooseSlot(slot)}
                            type="button"
                          >
                            {formatSlotTime(slot.startAt, viewZone)}
                          </button>
                        )}
                        zone={viewZone}
                        selected={selectedSlot}
                        slots={daySlots}
                      />
                      {dayOnlineOnly.length ? onlineOnlyLine(false) : null}
                      </>
                    ) : dayOnlineOnly.length ? (
                      <>
                        {onlineOnlyLine(true)}
                        {onlineOnlyTimes()}
                      </>
                    ) : (
                      <p className="booking-state-note">No free times on this day.</p>
                    )}
                  </div>
                ) : intent === "book" ? (
                  <p className="unified-calendar__prompt">Choose a lesson type above to add free times to this calendar.</p>
                ) : null}
              </>
            )}
            </div>
          </aside>
          ) : null}
          </div>
          </OverPage>
          </div>
        ) : null}

        {isConfirmingBooking ? (
          <div className="booking-confirmation-stage" id="booking-confirmation-stage">
            <div className="booking-confirmation-summary">
              {choicesOpen && !payment ? bookingChoicesBar(true) : lessonFactsRow()}
              {bookingSelectionSummaries()}
              {slotNotice ? <p className={slotNoteClass} role="status">{slotNotice}</p> : null}
              {/* Beside the repeat and length that cause them, so a clash shows
                  as soon as either changes, signed in or not. */}
              {form.repeat !== "once" ? (
                <RepeatAvailability
                  error={currentPreview?.error ?? ""}
                  preview={seriesPreview}
                  price={lessonType?.price_cents ?? 0}
                  ongoing={form.repeat === null}
                  onRetry={() => setPreviewAttempt((current) => current + 1)}
                  zone={viewZone}
                />
              ) : null}
            </div>
            <div className="booking-confirmation-main">
              {/* Signed out, the sign-in card's "Almost there" is the visible heading.
                  This one stays for screen readers and as the step's focus target.
                  Weekly lessons are simply "lessons" here: the row above already
                  says they repeat (9 October 2026, at Dan's request). */}
              <h2 className={student ? "booking-step-heading" : "booking-step-heading visually-hidden"} id="booking-step-heading" tabIndex={-1}>
                {student
                  ? form.repeat === "once" && bookingChoices.length < 2 ? "Confirm your lesson" : "Confirm your lessons"
                  : "Almost there"}
              </h2>

              <div className="booking-final">
                {payment ? (
                  <div className="booking-payment">
                    {/* The length and price stay in the row above; here only
                        what saving a card does, as the confirm step's dabs. */}
                    <ul className="booking-payment-facts">
                      <li>{bookingChoices.length > 1 ? "Your times are" : "Your time is"} held while you save a card</li>
                      <li>Nothing is charged now</li>
                    </ul>
                    {paymentError ? (
                      <div className="booking-alert" role="alert">
                        <AlertCircle size={18} aria-hidden="true" />
                        <div className="booking-alert__body">
                          <p>{paymentError}</p>
                          <div className="booking-alert__actions">
                            <button className="button button--outline button--compact" type="button" onClick={() => {
                              setPaymentError("");
                              setPaymentAttempt((attempt) => attempt + 1);
                            }}>
                              Try again
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : null}
                    <div className="booking-payment__mount" ref={paymentMountRef} />
                    <button className="button button--outline button--small booking-payment__back" onClick={() => { setPayment(null); focusOn("booking-step-heading"); }} type="button">
                      <ArrowLeft size={16} aria-hidden="true" /> Back to make a change
                    </button>
                  </div>
                ) : checkingSession ? (
                  <p className="booking-state-note" role="status">One moment…</p>
                ) : !student ? (
                  <AuthPanel
                    heading="Almost there"
                    initialMode="register"
                    keepCopy
                    onSignedIn={setStudent}
                  />
                ) : (
                  <form className="student-details-form" onSubmit={submit}>
                    {/* The price is in the lesson's row above ("60 mins · Online · €25"). */}
                    {ratesError ? (
                      <div className="booking-alert" role="alert">
                        <AlertCircle size={18} aria-hidden="true" />
                        <div className="booking-alert__body">
                          <p>{ratesError}</p>
                          <div className="booking-alert__actions">
                            <button className="button button--outline button--compact" onClick={() => setRatesAttempt((current) => current + 1)} type="button">
                              Try again
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : null}

                    <div className="booking-confirmation-columns">
                      {asksResidence ? (
                        <label className="booking-confirmation-residence">
                          <span>Where you live <em id="booking-residence-hint">(for your receipt)</em></span>
                          <ResidenceSelect
                            ariaDescribedBy="booking-residence-hint"
                            disabled={submitting}
                            onChange={(code) => setResidenceDraft(student ? { studentId: student.id, over: savedResidence, code } : null)}
                            suggested={loadedAccount?.connectionCountry}
                            value={residence}
                          />
                        </label>
                      ) : null}
                      <label className="booking-confirmation-notes">
                        <span>Add a note <em>(optional)</em></span>
                        <textarea
                          disabled={submitting}
                          maxLength={1000}
                          name="notes"
                          onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))}
                          rows={1}
                          value={form.notes}
                        />
                      </label>

                      <div className="booking-confirmation-payment">
                        {showLoadAlertInForm ? loadAlert : null}
                        {paymentConfigurationError && !freeLesson ? (
                          <div className="booking-alert" role="alert">
                            <AlertCircle size={18} aria-hidden="true" />
                            <div className="booking-alert__body">
                              <p>{paymentConfigurationError}</p>
                              <div className="booking-alert__actions">
                                <a className="button button--outline button--compact" href={CONTACT_WHATSAPP_URL} target="_blank" rel="noreferrer">
                                  Message {TUTOR_NAME}<span className="visually-hidden"> (opens in a new tab)</span>
                                </a>
                              </div>
                            </div>
                          </div>
                        ) : null}

                        {/* The payment facts as a short list, each after a little
                            splat, so each fee reads at a glance. It also describes
                            the agreement control. */}
                        <ul className="booking-payment-facts" id="booking-payment-summary">
                          {freeLesson ? (
                            <>
                              <li>Free, with nothing to pay and no card needed</li>
                              <li>Please give {TUTOR_NAME} {noticeHours} hours&rsquo; notice to move or cancel</li>
                            </>
                          ) : postpay === null ? (
                            !paymentConfigurationError && !lessonTypesError && <li role="status">Checking lesson prices and payment terms…</li>
                          ) : postpay ? (
                            <>
                              <li>No payment is taken now</li>
                              <li>Your card is charged {CHARGED_EACH}</li>
                              {/* The rules in Dan's words, the same on every page
                                  (2 November 2026); when a fee is charged, and that a
                                  no-show costs it instead of the lesson, are in the
                                  terms the agreement links. */}
                              <FeeFacts feeCents={lateFeeCents} noShowFeeCents={noShowFeeCents} noticeHours={noticeHours} />
                            </>
                          ) : (
                            <>
                              <li>Pay {TUTOR_NAME} on the lesson day</li>
                              {/* Paid in person, a missed lesson is the lesson itself, so
                                  only the late change has a fee here. */}
                              {lateFeeCents ? <FeeFacts feeCents={lateFeeCents} noticeHours={noticeHours} noShow={false} /> : null}
                            </>
                          )}
                          {form.repeat === null ? <li>Ongoing lessons repeat until you stop them</li> : null}
                          {needsPaymentConsent ? null : (
                            <li>
                              The full rules are in{" "}
                              <a aria-haspopup="dialog" data-terms-privacy href="#terms-privacy">terms &amp; privacy</a>
                            </li>
                          )}
                        </ul>

                        {needsPaymentConsent ? (
                          <div className="booking-agreement">
                            <div className={`booking-agreement__control${paymentConsent ? " is-agreed" : ""}`}>
                              <button
                                className="booking-agreement__button"
                                disabled={submitting || !datesReady}
                                type="button"
                                aria-label="Agree to terms & privacy"
                                aria-pressed={paymentConsent}
                                aria-describedby="booking-payment-summary"
                                onClick={() => setPaymentConsent((current) => !current)}
                              >
                                {paymentConsent ? <CheckCircle2 size={20} aria-hidden="true" /> : <Circle size={20} aria-hidden="true" />}
                                Agree to
                              </button>
                              <a aria-haspopup="dialog" data-terms-privacy href="#terms-privacy">terms &amp; privacy</a>
                            </div>
                          </div>
                        ) : null}

                        {submitError ? (
                          <div className="booking-alert" role="alert">
                            <AlertCircle size={18} aria-hidden="true" />
                            <div className="booking-alert__body">
                              <p>{submitError}</p>
                              <div className="booking-alert__actions">
                                <a className="button button--outline button--compact" href={CONTACT_WHATSAPP_URL} target="_blank" rel="noreferrer">
                                  Message {TUTOR_NAME}<span className="visually-hidden"> (opens in a new tab)</span>
                                </a>
                              </div>
                            </div>
                          </div>
                        ) : null}

                        {/* The final action names both the selection and the obligation
                            to pay, even though payment happens after the lesson. */}
                        <button
                          aria-describedby={needsPaymentConsent && !paymentConsent ? "booking-payment-summary" : undefined}
                          className="button button--coral booking-confirm-button"
                          disabled={!canSubmit}
                          type="submit"
                        >
                          {submitting
                            ? "Booking…"
                            : `${form.repeat === "once"
                              ? bookingChoices.length > 1 ? `Book ${bookingChoices.length} lessons` : "Book lesson"
                              : seriesPreview
                                ? `Book ${seriesPreview.bookable.length === 1 ? "lesson" : `${seriesPreview.bookable.length} lessons`}`
                                : "Book lessons"}${freeLesson ? "" : " & agree to pay"}`}
                        </button>
                      </div>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </div>
        ) : null}
      </StageElement>

      {isLessonsCalendarOverview && student && hasStudentSide(student) ? (
        <StudentExpressions key={`${student.id}:${readSession()}`} studentId={student.id} token={readSession()} />
      ) : null}

    </section>
  );
}
