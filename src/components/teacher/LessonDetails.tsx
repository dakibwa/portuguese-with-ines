"use client";

import { readSession } from "@/lib/auth-api";
import { LESSON_AREA, IN_PERSON, TUTOR_CITY } from "@/lib/tutor";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { X, ArrowLeft, ArrowUpRight, Check, CheckCircle2, CircleX, Globe, Mail, MessageCircle, Phone, Plus, Trash2, UserRound, UserX } from "lucide-react";
import {
  addedByTeacher,
  canPutBack,
  cancelBookingAs,
  cancelFollowingAs,
  changeLesson,
  createSnippet,
  deleteSnippet,
  fetchBookingNote,
  fetchStudentNotes,
  type StudentNotes,
  fetchSnippets,
  rescheduleBookingAs,
  paidByHand,
  recordRefundByHand,
  refundBooking,
  restoreBookingAs,
  saveBookingNote,
  setLessonPaid,
  setNoShow,
  undoNoShow,
  waiveBooking,
  type AdminBooking,
  type AdminStudent,
  type KeptLesson,
  type TeacherSnippet,
} from "@/lib/admin-api";
import { formatBookedLessonLabel, formatMoneyCents, formatPriceCents, formatShortDay, formatSlotTime, portoTimeToUtc } from "@/lib/booking-api";
import { NO_SHOW_FEE_CENTS, NO_SHOW_WINDOW_HOURS_AFTER } from "@/lib/config";
import { useLiveSiteConfig } from "@/lib/live-config";

// When a card is charged, in the words the student reads (CardOnFile): at the
// lesson's end while the no-show window is nothing, after it once there is one.
const CHARGED = NO_SHOW_WINDOW_HOURS_AFTER ? "after the lesson" : "at the end of the lesson";
import { dateKey, dateLabel, shownAsAdded, studentEmailHref, studentTelHref, studentWhatsAppHref } from "@/lib/teacher-calendar";
import { AssetMark } from "@/components/BrandMarks";
import { defaultStudentMark, studentMark } from "@/lib/student-marks";
import { MeetingLink } from "@/components/MeetingLink";
import { restoreDialogFocus } from "@/lib/dialog-focus";
import { lockPageScroll } from "@/lib/scroll-lock";
import { useDialogBackdrop } from "@/lib/dialog-backdrop";
import { TeacherHomework } from "@/components/homework/lazy";
import { EditActions, EditValue } from "@/components/teacher/EditControls";
import { ProfileText } from "@/components/teacher/ProfileText";
import { LessonDatePicker } from "@/components/teacher/LessonDatePicker";
import { Tick } from "@/components/Tick";
import { CardApprovalLink } from "@/components/teacher/CardApprovalLink";
import { priceFor, standardTrialPrice } from "@/components/teacher/StudentPrice";
import { LessonPrice } from "@/components/teacher/LessonPrice";
import { putBackMessage } from "@/components/teacher/PutBack";

type Props = {
  booking: AdminBooking;
  /** The lessons of its weekly run, for changing or cancelling every week from this one. */
  weekly?: AdminBooking[];
  /** Whose lesson it is, for their price at each length. */
  student?: AdminStudent;
  token: string;
  now: Date;
  afterChangeFocusRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  /** `putBack`: the lesson she has just cancelled, which can still go back as it was. */
  onChanged: (message: string, putBack?: string) => void;
  /** What it opens on: the lesson, its change form, its refund, or (from a weekly run's Cancel) its cancel step. */
  initialAction?: "view" | "change" | "refund" | "cancel";
  /** Start Change or Cancel on the whole weekly run (when opened from the run's own button). */
  initialFollowing?: boolean;
  /**
   * A modal dialog over the page (phone / editing clashes), a non-modal sticky
   * inspector panel beside the desktop timetable, or inline within a student's
   * dashboard: no scrim, no page scroll lock, and nothing else closed.
   */
  presentation?: "dialog" | "inline" | "panel";
  /** Jump directly to this student's card in Students. */
  onOpenStudent?: (student: AdminStudent) => void;
  /** Inline, whether a change is being saved, so the page around it waits. */
  onBusy?: (busy: boolean) => void;
  /** Inline, the lesson's own date, status and level summary, shown first in the header so the date and controls flow together. */
  inlineHeading?: ReactNode;
  /** Called when the private lesson note is saved so surrounding rows stay synced without closing. */
  onNoteSaved?: (bookingId: string, note: string) => void;
};

/** "Tue 8 Dec", as her timetable names a day. */
function shortDay(startsAt: string) {
  return formatShortDay(startsAt);
}

/** "8 Dec", for compact weekly-scope labels like "From 8 Dec". */
function shortMonthDay(startsAt: string) {
  return dateLabel(dateKey(new Date(startsAt)), { day: "numeric", month: "short" });
}

/** "Tue 8 Dec to Tue 5 Jan" for several lessons, or the one day. */
function daySpan(lessons: Pick<AdminBooking, "starts_at">[]) {
  const first = shortDay(lessons[0].starts_at);
  return lessons.length > 1 ? `${first} to ${shortDay(lessons[lessons.length - 1].starts_at)}` : first;
}

/** Earlier upcoming weeks in the same run that a mid-run change or cancel leaves alone. */
function earlierStaysLine(earlier: Pick<AdminBooking, "starts_at">[]) {
  if (earlier.length === 1) return `${shortDay(earlier[0].starts_at)} stays as it is`;
  if (earlier.length <= 3) return `${earlier.map(lesson => shortDay(lesson.starts_at)).join(", ")} stay as they are`;
  return `${earlier.length} earlier lessons stay as they are (${daySpan(earlier)})`;
}

/** Lessons that stayed as they were, grouped by why: "Tue 15 Dec stays as it is: it's already paid." */
function keptLine(kept: KeptLesson[]) {
  const reasons = [...new Set(kept.map(lesson => lesson.reason))];
  return reasons.map(reason => {
    const days = kept.filter(lesson => lesson.reason === reason);
    return ` ${days.map(lesson => shortDay(lesson.startsAt)).join(", ")} ${days.length === 1 ? "stays as it is" : "stay as they are"}: ${reason}.`;
  }).join("");
}

/**
 * Why a lesson can't take another length, as the Worker decides it, or "".
 * One a card has paid, or with a payment due or going through, keeps its
 * length; a free one keeps it unless the new length is free too. Ticked
 * "Already paid" never holds her back (11 November 2026, Dan: "even if it's
 * already marked as paid Ines should be able to change it").
 */
function lengthHeld(lesson: AdminBooking, cents: number) {
  if (lesson.payment_status === "paid") return "it’s already paid";
  if (lesson.payment_status === "disputed" || lesson.payment_status === "dispute_lost") return "its payment is disputed";
  if (lesson.payment_status === "payment_due") return "it has a payment due";
  if (lesson.payment_status === "processing" || lesson.charge_started_at) return "its payment is going through";
  if (lesson.payment_status === "free" && cents > 0) return "it’s free";
  return "";
}

/** Why a lesson can't take her change, as the Worker decides it, or "". Only the Worker can see another lesson in the way. */
function changeHeld(lesson: AdminBooking, length: "single" | "long" | null, cents: number) {
  if (lesson.payment_status === "processing" || lesson.charge_started_at || lesson.same_day_fee_status === "processing") return "its payment is going through";
  if (!length || lesson.lesson_type_id === length) return "";
  return lesson.lesson_type_id === "trial" ? "it’s a trial lesson" : lengthHeld(lesson, cents);
}

/**
 * Why a lesson already had can't take a new length or place, as the Worker
 * decides it, or "": only one with nothing on a card can (11 November 2026).
 */
function pastHeld(lesson: AdminBooking) {
  if (lesson.payment_status === "paid") return "it’s already paid";
  if (lesson.payment_status === "disputed" || lesson.payment_status === "dispute_lost") return "its payment is disputed";
  if (lesson.payment_status === "payment_due") return "it has a payment due";
  if (lesson.payment_status === "processing" || lesson.charge_started_at) return "its payment is going through";
  if (lesson.payment_status === "free") return "it’s free";
  if (lesson.payment_status === "scheduled") return "it’s on their card";
  if (lesson.payment_status === "not_required" || lesson.payment_status === "recorded") return "";
  return "its payment is going through";
}

type ScopeOption<T extends string> = { value: T; label: string };
type CancelScope = "one" | "following" | "all";

/**
 * Which lessons of a weekly run a change or cancellation reaches (9 November
 * 2026, Dan: "change recurring ones from 60 to 90 and they all change and she
 * can cancel them all too"). When earlier upcoming weeks exist, "Every week"
 * would hide that those earlier weeks stay behind (10 December 2026, Inês), so
 * mid-run scopes name their start date ("From 29 Dec") and Cancel offers "All
 * upcoming" beside it.
 */
function WeekChoice<T extends string>({
  verb,
  name,
  value,
  options,
  disabled,
  onChange,
}: {
  verb: string;
  name: string;
  value: T;
  options: readonly ScopeOption<T>[];
  disabled: boolean;
  onChange: (value: T) => void;
}) {
  const index = Math.max(0, options.findIndex(option => option.value === value));
  const segmentedClass = options.length === 3
    ? `segmented segmented--three${index > 0 ? ` segmented--position-${index}` : ""}`
    : `segmented${index === 1 ? " segmented--second" : ""}`;
  return (
    <fieldset className="teacher-manual-choice teacher-week-choice">
      <legend>{verb}</legend>
      <div className={segmentedClass}>
        <span aria-hidden="true" className="segmented__thumb" />
        {options.map(option => (
          <label className={value === option.value ? "is-active" : ""} key={option.value}>
            <input
              checked={value === option.value}
              disabled={disabled}
              name={name}
              onChange={() => onChange(option.value)}
              type="radio"
              value={option.value}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function LessonDetails({
  booking,
  weekly,
  student,
  token,
  now,
  afterChangeFocusRef,
  onClose,
  onChanged,
  initialAction = "view",
  initialFollowing = false,
  presentation: wanted = "dialog",
  onOpenStudent,
  onBusy,
  inlineHeading,
  onNoteSaved,
}: Props) {
  const liveConfig = useLiveSiteConfig();
  const trialPrice = standardTrialPrice();
  const [presentation, setPresentation] = useState(wanted);
  const inline = presentation === "inline";
  const panel = presentation === "panel";
  const nonModal = inline || panel;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const ids = useId();
  // Inline, ids carry the instance; the timetable's dialog/panel keeps the ones
  // it has always had.
  const noShowHintId = inline ? `teacher-no-show-hint-${ids}` : "teacher-no-show-hint";
  const cancelMessageId = inline ? `teacher-cancel-message-${ids}` : "teacher-cancel-message";
  const changed = useRef(false);
  const [action, setAction] = useState<
    "view" | "change" | "cancel" | "no-show" | "undo-no-show" | "homework" | "refund" | "stripe-refund" | "waive"
  >(initialAction);
  // Homework being written stays in the frame it was opened in, as a tablet is turned.
  if (wanted !== presentation && action !== "homework") setPresentation(wanted);
  // Stripe refund form state
  const [refundPart, setRefundPart] = useState<"lesson" | "fee">("lesson");
  const [refundAmount, setRefundAmount] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [refundKey, setRefundKey] = useState("");
  // Private per-lesson teacher note (prep for upcoming, recap for past), decoupled from Homework.
  const [privateNote, setPrivateNote] = useState(booking.teacher_note ?? "");
  const [noteDraft, setNoteDraft] = useState(booking.teacher_note ?? "");
  const [editingNote, setEditingNote] = useState(false);
  const [priceDraft, setPriceDraft] = useState<string | null>(null);
  const [savingNote, setSavingNote] = useState(false);
  const [noteSavedTick, setNoteSavedTick] = useState(false);
  const [snippets, setSnippets] = useState<TeacherSnippet[] | null>(null);
  const [snippetLimit, setSnippetLimit] = useState(30);
  const [addingSnippet, setAddingSnippet] = useState(false);
  const [newSnippetTitle, setNewSnippetTitle] = useState("");
  const [newSnippetBody, setNewSnippetBody] = useState("");
  const [snippetBusy, setSnippetBusy] = useState(false);
  const noteFieldRef = useRef<HTMLTextAreaElement>(null);
  // Her one Change form starts on the lesson as it stands: when, how long,
  // where. Nothing is saved until one of them differs.
  const ownLength = booking.lesson_type_id === "long" ? "long" : "single";
  const [length, setLength] = useState<"single" | "long">(ownLength);
  const [place, setPlace] = useState<"online" | "porto">(booking.location);
  const [following, setFollowing] = useState(initialFollowing);
  const [cancelScope, setCancelScope] = useState<CancelScope>(initialFollowing ? "all" : "one");
  const [date, setDate] = useState(dateKey(new Date(booking.starts_at)));
  const [time, setTime] = useState(formatSlotTime(booking.starts_at));
  const timeMoves = Boolean(date && time) && (date !== dateKey(new Date(booking.starts_at)) || time !== formatSlotTime(booking.starts_at));
  const [cancelMessage, setCancelMessage] = useState("");
  const firstName = booking.student_name.split(" ")[0];
  // Set up by her and not welcomed yet: their emails are held.
  const held = Boolean(booking.student_awaiting_welcome);
  // Added by name alone: there is no address to welcome until she gives one.
  const noEmail = !booking.student_email;
  // Either way the site emails them nothing. One who signed in from her
  // invite is no longer held and still has no address, so nothing here may
  // promise them an email.
  const awaiting = held || noEmail;
  const emailedOnce = noEmail ? (held ? "you add their email and send their welcome" : "you add their email") : "you send their welcome";
  const notEmailed = held ? "they haven’t had their welcome yet" : "they have no email yet";
  const recorded = booking.payment_status === "recorded";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const noShowCloses = new Date(new Date(booking.ends_at).getTime() + NO_SHOW_WINDOW_HOURS_AFTER * 3_600_000);
  const canMarkAttendance =
    booking.payment_status === "scheduled" &&
    now >= new Date(booking.starts_at) &&
    now < noShowCloses;
  const noShow = booking.attendance_status === "no_show";
  // Before the lesson the no-show control is shown but closed, so she knows
  // where it will be; after it ends the lesson has been charged as normal.
  const noShowLater =
    booking.payment_status === "scheduled" &&
    booking.status === "confirmed" &&
    now < new Date(booking.starts_at);
  const locked =
    booking.payment_status === "processing" ||
    booking.same_day_fee_status === "processing";
  const minutes = Math.round((Date.parse(booking.ends_at) - Date.parse(booking.starts_at)) / 60_000);
  // Upcoming confirmed lessons in this weekly run, split around this lesson so
  // mid-run edits/cancellations never pretend to reach earlier weeks.
  const toCome = booking.status === "confirmed" && now < new Date(booking.starts_at);
  const upcomingRun = booking.series_id ? (weekly ?? [])
    .filter(lesson => lesson.series_id === booking.series_id && lesson.status === "confirmed" && Date.parse(lesson.starts_at) > now.getTime())
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at)) : [];
  const [prep, setPrep] = useState<StudentNotes | null>(null);
  const type = booking.lesson_type_id === "trial" ? "trial" : length;
  useEffect(() => {
    const id = booking.student_id;
    if (!toCome || !id || action !== "view") return;
    let active = true;
    void fetchStudentNotes(token, id).then((result) => {
      if (active && readSession() === token) setPrep(result);
    }).catch(() => { if (active) setPrep(null); });
    return () => { active = false; };
  }, [booking.student_id, action, toCome, token]);
  // On their own page the profile is already in view.
  const plan = inline && prep?.notes ? "" : prep?.plan;
  const previousNote = prep?.lessons.filter((lesson) => lesson.notes && lesson.lessonAt < booking.starts_at)
    .sort((a, b) => b.lessonAt.localeCompare(a.lessonAt))[0];
  const earlier = toCome ? upcomingRun.filter(lesson => lesson.starts_at < booking.starts_at) : [];
  const later = booking.series_id ? (weekly ?? [])
    .filter(lesson => lesson.series_id === booking.series_id && lesson.status === "confirmed" && lesson.starts_at >= booking.starts_at)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at)) : [];
  const repeats = toCome && later.length > 1;
  const everyWeek = following && repeats;
  const changeScopeOptions: ScopeOption<"one" | "following">[] = earlier.length
    ? [{ value: "one", label: "This lesson" }, { value: "following", label: `From ${shortMonthDay(booking.starts_at)}` }]
    : [{ value: "one", label: "This lesson" }, { value: "following", label: "Every week" }];
  const cancelHasSeries = toCome && upcomingRun.length > 1;
  const cancelScopeOptions: ScopeOption<CancelScope>[] = !earlier.length
    ? [{ value: "one", label: "This lesson" }, { value: "all", label: "Every week" }]
    : later.length > 1
      ? [{ value: "one", label: "This lesson" }, { value: "following", label: `From ${shortMonthDay(booking.starts_at)}` }, { value: "all", label: "All upcoming" }]
      : [{ value: "one", label: "This lesson" }, { value: "all", label: "All upcoming" }];
  const validCancelScope: CancelScope = !cancelHasSeries
    ? "one"
    : cancelScope === "following" && !(earlier.length > 0 && later.length > 1)
      ? "all"
      : cancelScope;
  const cancelTargets = validCancelScope === "all"
    ? upcomingRun
    : validCancelScope === "following"
      ? later
      : [booking];
  const cancellingMany = validCancelScope !== "one";
  const lengthMinutes = length === "long" ? 90 : 60;
  const lengthCents = priceFor(student, lengthMinutes);
  // One already had, a record included, is corrected as one to come is
  // changed, length and place too, while nothing is on a card (11 November
  // 2026, Dan); otherwise only its time, as before.
  const past = booking.status === "confirmed" && !toCome;
  const pastReason = past ? pastHeld(booking) : "";
  const editable = toCome || (past && !pastReason);
  const lengthOffered = editable && booking.lesson_type_id !== "trial";
  const lengthChanges = lengthOffered && length !== ownLength;
  const placeChanges = editable && place !== booking.location;
  const differs = (lesson: AdminBooking) => timeMoves || (lengthChanges && lesson.lesson_type_id !== length) || (placeChanges && lesson.location !== place);
  const changeScope = (everyWeek ? later : [booking]).filter(differs);
  const changing = changeScope.filter(lesson => !changeHeld(lesson, lengthChanges ? length : null, lengthCents));
  const changeKept = changeScope.filter(lesson => changeHeld(lesson, lengthChanges ? length : null, lengthCents))
    .map(lesson => ({ startsAt: lesson.starts_at, reason: changeHeld(lesson, lengthChanges ? length : null, lengthCents) }));
  // What will happen, a dab each: the first names how many, the rest say "They".
  const changeDabs = (() => {
    if (!editable || !changing.length) return [];
    const many = everyWeek ? changing.length : 0;
    const dabs: string[] = [];
    // "3 lessons move", then "They become"; for one lesson "Moves", "Becomes".
    const lead = (verb: string, verbs: string) => many > 1
      ? dabs.length ? `They ${verb}` : `${many} lessons ${verb}`
      : many && !dabs.length ? `1 lesson ${verbs}` : verbs.charAt(0).toUpperCase() + verbs.slice(1);
    if (timeMoves) {
      dabs.push(everyWeek
        ? `${lead("move", "moves")} to ${dateLabel(date, { weekday: "long" })}s at ${time}`
        : `Moves to ${dateLabel(date, { weekday: "short", day: "numeric", month: "short" })} at ${time}`);
    }
    if (lengthChanges) dabs.push(`${lead("become", "becomes")} ${lengthMinutes} minutes, ${formatPriceCents(lengthCents)}${many > 1 ? " each" : ""}`);
    if (placeChanges) dabs.push(`${lead("move", "moves")} ${place === "online" ? "online" : `to ${TUTOR_CITY}`}`);
    // The tick is hers and a change never takes it off (11 November 2026).
    if (lengthChanges && changing.some(paidByHand)) dabs.push(changing.length > 1 ? "Any marked as paid stay marked as paid" : "Stays marked as paid");
    return dabs;
  })();
  const changeDirty = timeMoves || lengthChanges || placeChanges;
  // Its price and how it is paid, one dab: "€25 · paid by card". A
  // cancelled lesson's money matters only if some moved. A record reads as
  // any lesson she added; one kept before records carried a price is at the
  // student's price for its length now, as the Worker asks for it.
  const cents = booking.amount_cents ?? (!recorded ? null
    : booking.lesson_type_id === "trial" ? trialPrice : priceFor(student, minutes >= 90 ? 90 : 60));
  const ticked = paidByHand(booking);
  const canEditPrice = toCome && !ticked && !noShow && !locked &&
    cents != null && cents > 0 &&
    ["scheduled", "not_required"].includes(booking.payment_status) &&
    booking.charge_started_at == null && booking.charge_request == null && booking.stripe_payment_intent == null &&
    booking.charged_cents == null && !booking.refunded_cents;
  const editingPrice = canEditPrice && priceDraft !== null;
  const priceAtLength = (minutes: 60 | 90) =>
    minutes === (ownLength === "long" ? 90 : 60) && cents != null ? cents : priceFor(student, minutes);
  const canRecordRefund = booking.status === "cancelled" && ticked && booking.payment_status !== "refunded";
  const puttable = canPutBack(booking, now.getTime());
  const paid = ticked && booking.payment_status !== "refunded" ? "paid to you by hand" : {
    paid: (booking.refunded_cents ?? 0) > 0
      ? `paid by card (${formatMoneyCents(booking.refunded_cents!)} refunded)`
      : "paid by card",
    refunded: "refunded",
    waived: "waived",
    disputed: "disputed",
    dispute_lost: "disputed (lost)",
    payment_due: "payment due",
    processing: "payment processing",
    scheduled: `charged to their card ${CHARGED}`,
    pending: "waiting for their card",
    not_required: "to pay you directly",
    recorded: "to pay you directly",
    // Its price is €0, so "Free" alone says it.
    free: "free",
  }[booking.payment_status];
  // Card refund availability (full or partial, lesson and/or late-change fee).
  const lessonGrossCents = booking.charged_cents ?? booking.amount_cents ?? 0;
  const lessonAlreadyRefunded = Math.max(0, booking.refunded_cents ?? 0);
  const lessonRefundableCents =
    booking.payment_status === "paid" && Boolean(booking.stripe_payment_intent)
      ? Math.max(0, lessonGrossCents - lessonAlreadyRefunded)
      : 0;
  const feeGrossCents = booking.same_day_fee_cents ?? liveConfig.sameDayFeeCents;
  const sameDayFeeLabel = formatPriceCents(feeGrossCents);
  const noShowFeeCents = noShow && booking.charged_cents != null
    ? booking.charged_cents
    : Math.min(liveConfig.noShowFeeCents, booking.agreed_no_show_fee_cents ?? NO_SHOW_FEE_CENTS);
  const noShowFeeLabel = formatPriceCents(noShowFeeCents);
  const feeAlreadyRefunded = Math.max(0, booking.same_day_fee_refunded_cents ?? 0);
  const feeRefundableCents =
    booking.same_day_fee_status === "paid" && Boolean(booking.same_day_fee_payment_intent)
      ? Math.max(0, feeGrossCents - feeAlreadyRefunded)
      : 0;
  const canStripeRefund = !locked && (lessonRefundableCents > 0 || feeRefundableCents > 0);
  // Undo no-show works even after lesson end (refunds no-show fee and restores normal billing).
  const canUndoNoShow =
    booking.status === "confirmed" &&
    noShow &&
    !locked &&
    booking.payment_status !== "disputed" &&
    booking.payment_status !== "dispute_lost";
  // Waive declined/unpaid postpay charges or late-change fees cleanly.
  const lessonWaivable =
    !ticked &&
    (booking.payment_status === "payment_due" ||
      (past && addedByTeacher(booking) && ["not_required", "recorded"].includes(booking.payment_status) && !booking.charge_started_at && Boolean(cents && cents > 0)));
  const feeWaivable = booking.same_day_fee_status === "payment_due" || booking.same_day_fee_status === "scheduled";
  const canWaive = !locked && (lessonWaivable || feeWaivable);
  // "Already paid" is offered wherever nothing has been charged or settled by
  // card: a lesson to come not yet charging, or one she recorded. Not on a free
  // lesson, which has nothing to pay, nor on one paid, due or charging by card.
  const tickable = booking.status === "confirmed" && (ticked || (booking.payment_status === "recorded" && cents !== 0) ||
    (["scheduled", "not_required"].includes(booking.payment_status) && !booking.charge_started_at));
  // What a card is or was charged: a no-show's fee instead of its price.
  const charge = noShow ? noShowFeeCents : booking.charged_cents ?? cents;
  const money = booking.status === "cancelled" && !ticked && !["paid", "refunded", "waived", "disputed", "dispute_lost"].includes(booking.payment_status)
    ? ""
    : charge ? `${formatMoneyCents(charge)}${noShow ? " no-show fee" : ""} · ${paid}` : paid.charAt(0).toUpperCase() + paid.slice(1);
  const backdropHandlers = useDialogBackdrop(() => { if (!busy && !savingNote) onClose(); });

  // Keep private note fresh when the note editor opens if the booking list did not include it.
  useEffect(() => {
    if (!editingNote || booking.teacher_note !== undefined) return;
    let active = true;
    void fetchBookingNote(token, booking.id)
      .then((data) => {
        if (!active) return;
        setPrivateNote(data.note);
        setNoteDraft(data.note);
      })
      .catch(() => { /* Older/mock Worker without /note stays quiet until saved. */ });
    return () => { active = false; };
  }, [editingNote, token, booking.id, booking.teacher_note]);

  // Load reusable snippets once the private note editor opens.
  useEffect(() => {
    if (!editingNote || snippets !== null) return;
    let active = true;
    void fetchSnippets(token)
      .then((data) => {
        if (!active) return;
        setSnippets(data.snippets);
        setSnippetLimit(data.limit);
      })
      .catch(() => {
        if (active) setSnippets([]);
      });
    return () => { active = false; };
  }, [editingNote, snippets, token]);

  function openStripeRefund() {
    const initialPart: "lesson" | "fee" = lessonRefundableCents > 0 ? "lesson" : "fee";
    const maxCents = initialPart === "lesson" ? lessonRefundableCents : feeRefundableCents;
    setRefundPart(initialPart);
    setRefundAmount((maxCents / 100).toFixed(maxCents % 100 ? 2 : 0));
    setRefundReason("");
    setRefundKey(crypto.randomUUID().replace(/-/g, "").slice(0, 24));
    setError("");
    setAction("stripe-refund");
  }

  async function savePrivateNote() {
    if (savingNote) return;
    setSavingNote(true);
    setError("");
    try {
      const result = await saveBookingNote(token, booking.id, noteDraft);
      setPrivateNote(result.note);
      setNoteDraft(result.note);
      setEditingNote(false);
      setAddingSnippet(false);
      setNoteSavedTick(true);
      onNoteSaved?.(booking.id, result.note);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The private note couldn’t be saved.");
    } finally {
      setSavingNote(false);
    }
  }

  function insertSnippet(body: string) {
    setNoteDraft((cur) => {
      const trimmed = cur.trimEnd();
      return trimmed ? `${trimmed}\n${body}` : body;
    });
    noteFieldRef.current?.focus();
  }

  async function saveNewSnippet() {
    if (snippetBusy || !newSnippetTitle.trim() || !newSnippetBody.trim()) return;
    setSnippetBusy(true);
    setError("");
    try {
      const created = await createSnippet(token, { title: newSnippetTitle.trim(), body: newSnippetBody.trim() });
      setSnippets((cur) => [...(cur ?? []), created]);
      setNewSnippetTitle("");
      setNewSnippetBody("");
      setAddingSnippet(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "That snippet couldn’t be saved.");
    } finally {
      setSnippetBusy(false);
    }
  }

  async function removeSnippetInline(snippet: TeacherSnippet) {
    if (snippetBusy) return;
    setSnippetBusy(true);
    setError("");
    try {
      await deleteSnippet(token, snippet.id);
      setSnippets((cur) => (cur ?? []).filter((item) => item.id !== snippet.id));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "That snippet couldn’t be removed.");
    } finally {
      setSnippetBusy(false);
    }
  }

  useLayoutEffect(() => {
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const returnContainer = afterChangeFocusRef.current;
    if (panel) {
      // Beside the week it never locks the page or moves it. Closed from its own
      // buttons, it hands the keyboard back to the lesson it was opened from.
      return () => queueMicrotask(() => {
        const active = document.activeElement;
        if ((active && active !== document.body) || document.querySelector("dialog:modal")) return;
        (!changed.current && previous?.isConnected && previous !== document.body ? previous : returnContainer)?.focus({ preventScroll: true });
      });
    }
    if (inline) {
      // In place: focus moves to the named details, and back to the lesson
      // that opened them (or, once something changed and the lessons
      // reloaded, to their stable container) when they close. If focus has
      // already gone elsewhere on the page, such as to another lesson that was
      // pressed to replace these, it stays there. The opener is hidden while
      // these are open, so focus returns once React has shown it again.
      const host = panelRef.current;
      host?.focus();
      return () => {
        queueMicrotask(() => {
          const active = document.activeElement;
          if (active && active !== document.body && !host?.contains(active)) return;
          // Hiding the original opener can blur it before this effect mounts.
          // Find that same lesson after React reveals its compact row again.
          const opener = changed.current ? null : Array.from(returnContainer?.querySelectorAll<HTMLElement>("[data-lesson-id]") ?? [])
            .find(element => element.dataset.lessonId === booking.id);
          const target = changed.current ? returnContainer : opener ?? (previous?.isConnected && previous !== document.body ? previous : returnContainer);
          target?.focus({ preventScroll: true });
        });
      };
    }
    const releaseScroll = lockPageScroll();
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
      releaseScroll();
      // Successful actions reload the timetable, removing its opener. Keep
      // keyboard position at the stable week heading throughout that reload.
      restoreDialogFocus(changed.current ? returnContainer : previous);
    };
  }, [afterChangeFocusRef, booking.id, inline, panel]);

  useEffect(() => { if (wanted !== presentation) panelRef.current?.scrollIntoView({ block: "start" }); }, [wanted, presentation]);
  // Escape closes the desktop right-hand inspector panel when idle on view.
  useEffect(() => {
    if (!panel) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && action === "view" && !busy && !savingNote && !editingNote) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [panel, action, busy, savingNote, editingNote, onClose]);

  // Inline, the dashboard waits while a change is being saved, and is released
  // if these details leave mid-way (a saved change closes them at once).
  const reportedBusy = useRef(false);
  useEffect(() => {
    if (!inline) return;
    reportedBusy.current = busy;
    onBusy?.(busy);
    // Only a change in busy is reported, not each new callback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, inline]);
  useEffect(() => () => { if (reportedBusy.current) onBusy?.(false); },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []);
  // A step replaces the button that opened it, so focus follows to the details.
  const firstAction = useRef(true);
  useEffect(() => {
    if (firstAction.current) { firstAction.current = false; return; }
    if (inline) panelRef.current?.focus({ preventScroll: true });
  }, [action, inline]);

  // Said beside what she pressed: a question's or a cancelled lesson's buttons, the note's tick, or Already paid.
  const problem = error ? <p className="teacher-inline-error" role="alert">{error}</p> : null;
  const paidProblem = editingNote || booking.status === "cancelled" ? null : problem;
  const backToLesson = (
    <button
      data-homework-exit
      className="button button--outline button--compact"
      type="button"
      disabled={busy}
      onClick={() => {
        setAction("view");
        setError("");
      }}
    >
      <ArrowLeft size={15} aria-hidden="true" />
      Back to lesson
    </button>
  );

  async function putBack() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await restoreBookingAs(token, booking.id);
      changed.current = true;
      onChanged(putBackMessage(result.emailed, firstName));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "That lesson couldn’t be put back.");
    } finally {
      setBusy(false);
    }
  }

  async function perform() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (action === "change" && !editable) {
        // A lesson had with something on a card is corrected to another time, as before.
        const moved = await rescheduleBookingAs(
          token,
          booking.id,
          portoTimeToUtc(date, time, booking.starts_at),
        );
        changed.current = true;
        onChanged(moved.emailed === false ? "Lesson moved." : "Lesson moved. The student has been emailed the new time.");
      } else if (action === "change") {
        const result = await changeLesson(token, booking.id, {
          startAt: timeMoves ? portoTimeToUtc(date, time, booking.starts_at) : undefined,
          lessonType: lengthChanges ? length : undefined,
          expectedPriceCents: lengthChanges ? lengthCents : undefined,
          location: placeChanges ? place : undefined,
          following: everyWeek,
        });
        changed.current = true;
        onChanged(`${result.changed.length === 1 ? "Lesson changed." : `${result.changed.length} lessons changed.`}${keptLine(result.kept)}${result.emailed === false ? "" : " The student has been emailed."}`);
      } else if (action === "cancel" && cancellingMany) {
        const startBooking = validCancelScope === "all" ? upcomingRun[0] : booking;
        const result = await cancelFollowingAs(token, startBooking.id, awaiting ? "" : cancelMessage);
        changed.current = true;
        onChanged(`${result.cancelled.length === 1 ? "Lesson" : `${result.cancelled.length} lessons`} cancelled.${keptLine(result.kept)}${result.emailed === false ? "" : " The student has been emailed."}`);
      } else if (action === "cancel") {
        const cancelled = await cancelBookingAs(token, booking.id, awaiting ? "" : cancelMessage);
        changed.current = true;
        // A lesson with no money moved by its cancellation can go back as it was.
        const backable = canPutBack({ ...booking, status: "cancelled", cancelled_by: "teacher" }, now.getTime());
        onChanged(cancelled.emailed === false ? "Lesson cancelled." : "Lesson cancelled. The student has been emailed.", backable ? booking.id : undefined);
      } else if (action === "no-show") {
        await setNoShow(token, booking.id, !noShow);
        changed.current = true;
        onChanged(
          noShow
            ? "No-show removed. The lesson price will be charged as normal."
            : `Marked as a no-show. Only ${noShowFeeLabel} will be charged, instead of the lesson price.`,
        );
      } else if (action === "undo-no-show") {
        const result = await undoNoShow(token, booking.id);
        changed.current = true;
        const parts = ["No-show undone."];
        if (result.refundedNoShowCents > 0) parts.push(`${formatMoneyCents(result.refundedNoShowCents)} no-show fee refunded.`);
        if (result.chargeOutcome === "paid") parts.push("The normal lesson price has been charged.");
        else if (result.chargeOutcome === "payment_due") parts.push("A payment link for the lesson has been emailed.");
        else if (result.chargeOutcome === "scheduled_at_end") parts.push("The normal lesson price will be charged at the end of the lesson.");
        onChanged(parts.join(" "));
      } else if (action === "stripe-refund") {
        const maxCents = refundPart === "lesson" ? lessonRefundableCents : feeRefundableCents;
        const cleaned = refundAmount.trim().replace(",", ".").replace(/^€\s*/, "");
        if (!/^\d{1,4}(\.\d{1,2})?$/.test(cleaned)) {
          setError(`Enter a refund amount up to ${formatMoneyCents(maxCents)}.`);
          return;
        }
        const amountCents = Math.round(Number(cleaned) * 100);
        if (amountCents < 1 || amountCents > maxCents) {
          setError(`Enter a refund amount between €0.01 and ${formatMoneyCents(maxCents)}.`);
          return;
        }
        const result = await refundBooking(token, booking.id, {
          part: refundPart,
          amountCents,
          reason: refundReason.trim() || undefined,
          idempotencyKey: refundKey || undefined,
        });
        changed.current = true;
        onChanged(
          result.fullyRefunded
            ? `Refunded ${formatMoneyCents(result.amountCents)} in full.`
            : `Partial refund of ${formatMoneyCents(result.amountCents)} issued.`,
        );
      } else if (action === "waive") {
        const waivePart: "auto" | "lesson" | "fee" | "both" =
          lessonWaivable && feeWaivable ? "both" : lessonWaivable ? "lesson" : feeWaivable ? "fee" : "auto";
        await waiveBooking(token, booking.id, waivePart);
        changed.current = true;
        onChanged(
          waivePart === "fee"
            ? "Late change fee waived."
            : waivePart === "both"
              ? "Unpaid balance and late change fee waived."
              : "Unpaid balance waived.",
        );
      } else if (action === "refund") {
        await recordRefundByHand(token, booking.id);
        changed.current = true;
        onChanged("Refund recorded. No payment or email was sent.");
      }
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "This lesson couldn’t be updated.",
      );
    } finally {
      setBusy(false);
    }
  }

  const status = (
    <p className={`lesson-calendar__status${booking.status === "cancelled" || noShow ? " lesson-calendar__status--cancelled" : shownAsAdded(booking) ? " lesson-calendar__status--added" : ""}`}>
      {booking.status === "cancelled" ? <CircleX size={13} aria-hidden="true" /> : noShow ? <UserX size={13} aria-hidden="true" /> : <CheckCircle2 size={13} aria-hidden="true" />}
      {booking.status === "cancelled" ? "Cancelled" : noShow ? "No-show" : shownAsAdded(booking) ? "Added by you" : "Booked"}
    </p>
  );
  const closeButton = (
    // Inline it is the quiet cross that closes anything open in place, at the
    // row's end where the notes pencil was (10 November 2026).
    <button
      className={inline ? "teacher-pencil teacher-lesson-inline__close" : "teacher-dialog-close"}
      data-homework-exit
      type="button"
      aria-label="Close lesson details"
      title={inline ? "Close" : undefined}
      disabled={busy}
      onClick={onClose}
    >
      {inline ? <X size={15} strokeWidth={2.4} aria-hidden="true" /> : <X size={20} aria-hidden="true" />}
    </button>
  );
  const contactEmail = studentEmailHref(student?.email || booking.student_email);
  const contactTel = studentTelHref(student?.phone || booking.student_phone);
  const contactWhatsApp = studentWhatsAppHref(student?.phone || booking.student_phone);
  const hasContactLinks = Boolean(contactEmail || contactTel || contactWhatsApp);

  // Set as a student's own lesson is (10 October 2026, at Dan's request): the
  // status, who, then when in bold with its length and place beneath, and the
  // actions side by side. Inline, the lesson's own row above already says who,
  // when and any exceptional status, so only its close and call link remain.
  const dialogHead = (
    <>
      {closeButton}
      <div className="teacher-dialog-top">
        {/* The student's own splat when they have chosen one, so Inês knows
            them at a glance (10 October 2026, at Dan's request). */}
        <AssetMark
          asset={studentMark(booking.student_mark || defaultStudentMark(booking.student_id ?? ""))?.src ?? "/visuals/v2-splats/one-to-one-splat-v2.svg"}
          className="teacher-lesson-mark"
        />
        <h2 id="teacher-lesson-title">
          {student && onOpenStudent ? (
            <button
              aria-label={`Open ${booking.student_name}’s profile`}
              className="teacher-student-jump"
              onClick={() => onOpenStudent(student)}
              title={`Open ${booking.student_name} in Students`}
              type="button"
            >
              <span>{booking.student_name}</span>
              <ArrowUpRight size={16} aria-hidden="true" />
            </button>
          ) : (
            booking.student_name
          )}
        </h2>
        {/* Its status beside the name rather than a row of its own
            (27 October 2026, Dan: it felt disjointed). */}
        {status}
      </div>
      <div className="teacher-lesson-when">
        {/* The date, then the time on a line of its own, rather than the
            time breaking across two (13 October 2026, Dan). */}
        <strong className="lesson-when">
          <span>{dateLabel(dateKey(new Date(booking.starts_at)), { weekday: "long", day: "numeric", month: "long" })}</span>
          <span className="visually-hidden">, </span>
          <span className="lesson-when__time">{formatSlotTime(booking.starts_at)}–{formatSlotTime(booking.ends_at)}</span>
        </strong>
        {action === "view" ? (
          <MeetingLink meetingUrl={booking.meeting_url} location={booking.location} status={booking.status} />
        ) : null}
      </div>
      {action === "view" && hasContactLinks ? (
        <div className="teacher-contact-links" aria-label={`Contact ${firstName}`}>
          {contactWhatsApp ? (
            <a className="teacher-quiet" href={contactWhatsApp} rel="noopener noreferrer" target="_blank">
              <MessageCircle size={13} aria-hidden="true" />
              WhatsApp
            </a>
          ) : null}
          {contactTel ? (
            <a className="teacher-quiet" href={contactTel}>
              <Phone size={13} aria-hidden="true" />
              Call
            </a>
          ) : null}
          {contactEmail ? (
            <a className="teacher-quiet" href={contactEmail}>
              <Mail size={13} aria-hidden="true" />
              Email
            </a>
          ) : null}
        </div>
      ) : null}
    </>
  );
  // What happened, recorded side by side: paid by hand, and a no-show
  // (27 October 2026, Dan). Each of these and the payment link renders in one
  // place: below the facts in the timetable modal, in the top toolbar inline.
  const recordBlock = tickable || (booking.status !== "cancelled" && (canMarkAttendance || noShowLater)) ? (
    <div className="teacher-lesson-record">
      {tickable ? (
        <Tick
          plain={inline}
          checked={ticked}
          disabled={busy || locked || editingPrice}
          onChange={async (next) => {
            setBusy(true);
            setError("");
            try {
              const { booking: updated } = await setLessonPaid(token, booking, next);
              changed.current = true;
              onChanged(next
                ? "Marked as already paid. It won’t be charged, and it’s in Receipts as paid by hand."
                : updated.payment_status === "scheduled"
                  ? `No longer marked paid. It’s charged to their card ${CHARGED}.`
                  : updated.payment_status === "free"
                      ? "No longer marked paid. It’s free."
                      : "No longer marked paid. It’s to be paid to you directly.");
            } catch (caught) {
              setError(caught instanceof Error ? caught.message : "This lesson couldn’t be updated.");
            } finally {
              setBusy(false);
            }
          }}
        >Already paid</Tick>
      ) : null}
      {booking.status !== "cancelled" && (canMarkAttendance || noShowLater) ? (
        <div className="teacher-no-show">
          {/* Short enough to sit beside Already paid on a phone; marked,
              it reads as ticked, as that does. */}
          <button
            aria-describedby={noShowLater ? noShowHintId : undefined}
            aria-label={noShow ? "Undo no-show" : "Mark no-show"}
            className={`tick ${inline ? "tick--plain" : "tick--action"}${noShow ? " is-checked" : ""}`}
            type="button"
            disabled={busy || !canMarkAttendance || locked}
            onClick={() => setAction("no-show")}
          >
            <span aria-hidden="true" className="tick__dab">
              {inline ? noShow ? <Check size={13} strokeWidth={3.4} /> : null : <UserX size={13} strokeWidth={2.6} />}
            </span>
            No-show
          </button>
          {noShowLater ? (
            <p className="teacher-no-show__hint" id={noShowHintId}>
              Available {formatSlotTime(booking.starts_at)}–{formatSlotTime(noShowCloses.toISOString())}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  ) : null;
  const approvalBlock = !ticked && addedByTeacher(booking) && booking.status === "confirmed" &&
    (booking.payment_status === "not_required" || recorded) && !noShow && !locked && !booking.charge_started_at && Boolean(cents && cents > 0) ? (
    <CardApprovalLink booking={booking} token={token} busy={busy || editingPrice} onBusy={setBusy} quiet={inline} />
  ) : null;
  // The default actions, rendered once: in the inline header beside the date,
  // and in the timetable modal beneath what happened. Both are the quiet chip
  // at their own width (10 November 2026, Dan: one way for each thing); the
  // modal's one filled button is its call.
  const homeworkTrigger = liveConfig.homeworkOn && booking.student_id ? <button className="teacher-quiet teacher-lesson-homework" type="button" disabled={busy || editingPrice} onClick={() => setAction("homework")}>Homework</button> : null;
  const extraBillingActions = (
    <>
      {canUndoNoShow ? (
        <button className="teacher-quiet" type="button" disabled={busy} onClick={() => { setError(""); setAction("undo-no-show"); }}>
          Undo no-show
        </button>
      ) : null}
      {canStripeRefund ? (
        <button className="teacher-quiet" type="button" disabled={busy} onClick={openStripeRefund}>
          Issue refund
        </button>
      ) : null}
      {canWaive ? (
        <button className="teacher-quiet" type="button" disabled={busy} onClick={() => { setError(""); setAction("waive"); }}>
          Waive
        </button>
      ) : null}
    </>
  );

  // One way to change a lesson, as a student has, and one to cancel it
  // (10 November 2026, Dan). Each starts on This lesson.
  const defaultActions = (
    <>
      <button
        aria-label="Change lesson"
        className="teacher-quiet"
        type="button"
        disabled={busy || locked || editingPrice}
        onClick={() => {
          setFollowing(false);
          setDate(dateKey(new Date(booking.starts_at)));
          setTime(formatSlotTime(booking.starts_at));
          setLength(ownLength);
          setPlace(booking.location);
          setAction("change");
        }}
      >
        Change
      </button>
      <button
        aria-label="Cancel lesson"
        className="teacher-quiet"
        type="button"
        disabled={busy || locked || editingPrice}
        onClick={() => {
          setCancelScope("one");
          setAction("cancel");
        }}
      >
        Cancel
      </button>
      {extraBillingActions}
    </>
  );
  // Inline, the row's own line: the lesson's date, then what she does with it
  // as small buttons at their own width (beside the date where there is room,
  // beneath it on a phone), its call first, and the cross that closes it at
  // the row's end.
  const inlineHead = (
    <>
      <div className="teacher-lesson-inline__head">
        {inlineHeading}
        {action === "view" && booking.status !== "cancelled" ? (
          <div className="teacher-dialog-actions">
            {/* The call leads her actions as a pill their size, never a
                block on a row of its own (10 November 2026, Dan). */}
            <MeetingLink compact meetingUrl={booking.meeting_url} location={booking.location} status={booking.status} />
            {homeworkTrigger}
            {defaultActions}
            {recordBlock}
            {approvalBlock}
          </div>
        ) : null}
        {closeButton}
      </div>
    </>
  );
  const main = (
    <>
      {/* The lesson, not the student (13 October 2026, Dan: "this page is
          more about the lesson"): its place, length, price and how it is
          paid as dabs, as her history shows a lesson. Who they are lives in
          Students. While she confirms a change these step aside. */}
      {action === "view" ? (
        <>
          {inline ? paidProblem : null}
          <ul className="booking-payment-facts teacher-lesson-facts">
            <li>{booking.location === "porto" ? IN_PERSON : "Online"}</li>
            <li>{formatBookedLessonLabel({ id: booking.lesson_type_id ?? "", name: booking.lesson_name, durationMinutes: minutes })}</li>
            {canEditPrice ? (
              <li>
                <LessonPrice
                  booking={booking}
                  busy={busy}
                  cents={cents}
                  disabled={editingNote || savingNote}
                  draft={priceDraft}
                  onDraft={setPriceDraft}
                  onBusy={setBusy}
                  onSaved={(amount) => {
                    changed.current = true;
                    onChanged(amount === 0 ? "This lesson is now free." : `This lesson now costs ${formatPriceCents(amount)}.`);
                  }}
                  payment={paid}
                  token={token}
                />
              </li>
            ) : money ? <li>{money}</li> : null}
            {booking.reschedule_count > 0 ? <li>Moved {booking.reschedule_count === 1 ? "once" : `${booking.reschedule_count} times`}</li> : null}
            {inline && booking.same_day_fee_status === "scheduled" ? <li>Change fee scheduled</li>
              : inline && booking.same_day_fee_status === "processing" ? <li>Change fee processing</li> : null}
            {awaiting ? <li>{noEmail ? `No email yet: add it from their details on Students${held ? ", then send their welcome" : ""}` : "Not emailed yet: send their welcome from Students"}</li> : null}
          </ul>
          {inline ? null : <>{paidProblem}{recordBlock}</>}
        </>
      ) : null}
      {action === "view" && toCome && (plan || previousNote) && (
        <div className="teacher-prep">
          {plan && (prep?.notes ? <div><b>Profile</b><ProfileText text={plan} /></div> : <p><b>Teaching plan</b>{plan}</p>)}
          {previousNote && <p><b>Last note · {dateLabel(dateKey(new Date(previousNote.lessonAt)), { day: "numeric", month: "short" })}</b>{previousNote.notes}</p>}
        </div>
      )}
      {action === "view" && booking.notes ? (
        <p className="teacher-history-lesson__note teacher-lesson-note"><span>Their note</span> {booking.notes}</p>
      ) : null}
      {action === "view" && booking.status === "confirmed" ? (
        <div className="teacher-private-note my-lessons__facts">
          <div className="my-lessons__fact" data-field="private-note">
            <span className="my-lessons__fact-label">
              Private note
            </span>
            {editingNote ? (
              <form
                className="my-lessons__edit teacher-private-note__form"
                onKeyDown={(event) => {
                  if (event.key === "Escape" && !savingNote) {
                    event.preventDefault();
                    event.stopPropagation();
                    setEditingNote(false);
                    setAddingSnippet(false);
                    setNoteDraft(privateNote);
                  }
                }}
                onSubmit={(event) => {
                  event.preventDefault();
                  void savePrivateNote();
                }}
              >
                <textarea
                  aria-label="Private lesson note"
                  autoFocus
                  className="teacher-settings__textarea"
                  disabled={savingNote}
                  maxLength={4000}
                  onChange={(event) => setNoteDraft(event.target.value)}
                  placeholder={toCome ? "Prep for this lesson (only you see this)" : "Notes from this lesson (only you see this)"}
                  ref={noteFieldRef}
                  rows={3}
                  value={noteDraft}
                />
                {problem}
                <EditActions
                  busy={savingNote}
                  onCancel={() => {
                    setEditingNote(false);
                    setAddingSnippet(false);
                    setNoteDraft(privateNote);
                  }}
                  saveLabel="Save private note"
                />
                {snippets !== null ? (
                  <div className="teacher-snippets-picker">
                    <div className="teacher-snippets-picker__chips">
                      {snippets.map((snippet) => (
                        <span className="teacher-snippet-chip" key={snippet.id}>
                          <button
                            className="teacher-quiet"
                            disabled={savingNote || snippetBusy}
                            onClick={() => insertSnippet(snippet.body)}
                            title={snippet.body}
                            type="button"
                          >
                            {snippet.title}
                          </button>
                          <button
                            aria-label={`Delete snippet ${snippet.title}`}
                            className="teacher-snippet-chip__del"
                            disabled={savingNote || snippetBusy}
                            onClick={() => void removeSnippetInline(snippet)}
                            type="button"
                          >
                            <Trash2 size={12} aria-hidden="true" />
                          </button>
                        </span>
                      ))}
                      {snippets.length < snippetLimit && !addingSnippet ? (
                        <button
                          className="teacher-quiet"
                          disabled={savingNote || snippetBusy}
                          onClick={() => {
                            setNewSnippetTitle("");
                            setNewSnippetBody(noteDraft.trim());
                            setAddingSnippet(true);
                          }}
                          type="button"
                        >
                          <Plus size={13} aria-hidden="true" />
                          New snippet
                        </button>
                      ) : null}
                    </div>
                    {addingSnippet ? (
                      <div
                        className="teacher-form teacher-snippets-picker__add"
                        onKeyDown={(event) => {
                          if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
                            event.preventDefault();
                            void saveNewSnippet();
                          } else if (event.key === "Escape" && !snippetBusy) {
                            event.preventDefault();
                            event.stopPropagation();
                            setAddingSnippet(false);
                          }
                        }}
                      >
                        <input
                          aria-label="Snippet title"
                          autoFocus
                          disabled={snippetBusy}
                          maxLength={120}
                          onChange={(event) => setNewSnippetTitle(event.target.value)}
                          placeholder="Snippet title"
                          type="text"
                          value={newSnippetTitle}
                        />
                        <input
                          aria-label="Snippet text"
                          disabled={snippetBusy}
                          maxLength={2000}
                          onChange={(event) => setNewSnippetBody(event.target.value)}
                          placeholder="Snippet text"
                          type="text"
                          value={newSnippetBody}
                        />
                        <span className="teacher-snippets-picker__chips">
                          <button
                            className="teacher-quiet"
                            disabled={snippetBusy || !newSnippetTitle.trim() || !newSnippetBody.trim()}
                            onClick={() => void saveNewSnippet()}
                            type="button"
                          >
                            {snippetBusy ? "Saving…" : "Save snippet"}
                          </button>
                          <button
                            className="teacher-quiet"
                            disabled={snippetBusy}
                            onClick={() => setAddingSnippet(false)}
                            type="button"
                          >
                            Cancel
                          </button>
                        </span>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </form>
            ) : (
              <span className="my-lessons__fact-value">
                <EditValue
                  disabled={busy || editingPrice}
                  empty={!privateNote}
                  field="private-note"
                  label={privateNote ? "Edit private note" : "Add private note"}
                  onEdit={() => {
                    setNoteDraft(privateNote);
                    setNoteSavedTick(false);
                    setError("");
                    setEditingNote(true);
                  }}
                >
                  <span className="teacher-private-note__preview">
                    {privateNote || (toCome ? "Add prep note" : "Add lesson note")}
                  </span>
                </EditValue>
                {noteSavedTick ? <small className="my-lessons__details-note" role="status">Saved.</small> : null}
              </span>
            )}
          </div>
        </div>
      ) : null}
      {booking.same_day_fee_status === "paid" ? (
        <p className="teacher-inline-notice">
          {sameDayFeeLabel} late change fee paid
          {feeAlreadyRefunded > 0 ? ` (${formatMoneyCents(feeAlreadyRefunded)} refunded)` : ""}
        </p>
      ) : booking.same_day_fee_status === "waived" ? (
        <p className="teacher-inline-notice">Late change fee waived</p>
      ) : booking.same_day_fee_status === "refunded" ? (
        <p className="teacher-inline-notice">Late change fee refunded</p>
      ) : booking.same_day_change ? (
        <p className="teacher-inline-notice">{sameDayFeeLabel} late change fee due</p>
      ) : null}
      {booking.payment_status === "payment_due" ? (
        <p className="teacher-inline-notice">
          The lesson payment is still due.
        </p>
      ) : null}
      {locked ? (
        <p className="teacher-inline-notice">
          A payment is being processed. Try making changes once it finishes.
        </p>
      ) : null}
      {/* A cancelled lesson's actions, if any: put back while it can go back
          as it was, a card refund, a refund made by hand, or waive a fee; its close is the cross. */}
      {booking.status === "cancelled" && action === "view" ? (canRecordRefund || puttable || canStripeRefund || canWaive) ? <div className="teacher-dialog-actions">
        {problem}
        {puttable ? <button className="teacher-quiet" type="button" disabled={busy} onClick={() => void putBack()}>Put it back</button> : null}
        {canRecordRefund ? <button className="teacher-quiet" type="button" disabled={busy} onClick={() => setAction("refund")}>Record refund</button> : null}
        {extraBillingActions}
      </div> : null : action === "view" ? (
        inline ? null : <div className="teacher-dialog-actions">
          {homeworkTrigger}
          {defaultActions}
          {approvalBlock}
        </div>
      ) : action === "homework" ? <div className="teacher-dialog-homework">
        {backToLesson}
        <TeacherHomework bookingId={booking.id} token={token} onBusy={setBusy} />
      </div> : (
        <div className="teacher-dialog-confirmation">
          {action === "change" ? (
            <form
              className="teacher-form teacher-change-form"
              onSubmit={(event) => {
                event.preventDefault();
                void perform();
              }}
            >
              {/* The pressed Change names the step; what will happen is a dab. */}
              {repeats ? (
                <WeekChoice
                  verb="Change"
                  name={`teacher-week-choice-change-${ids}`}
                  value={following ? "following" : "one"}
                  options={changeScopeOptions}
                  disabled={busy}
                  onChange={(scope) => setFollowing(scope === "following")}
                />
              ) : null}
              <LessonDatePicker
                date={date}
                disabled={busy}
                idPrefix={`teacher-change-${ids}`}
                lessonType={type}
                location={place}
                moving
                onChange={(when) => {
                  setDate(when.date);
                  if (when.time) setTime(when.time);
                }}
                time={time}
                token={token}
              />
              {lengthOffered ? (
                // Each length with what this student pays for it, as her lesson form shows them.
                <fieldset className="teacher-manual-choice">
                  <legend>Length</legend>
                  <div className={`segmented${length === "long" ? " segmented--second" : ""}`}>
                    <span aria-hidden="true" className="segmented__thumb" />
                    {([["single", 60], ["long", 90]] as const).map(([value, mins]) => (
                      <label className={length === value ? "is-active" : ""} key={value}>
                        <input
                          aria-label={`${mins} mins, ${formatPriceCents(priceAtLength(mins))}`}
                          checked={length === value}
                          disabled={busy}
                          name={`teacher-lesson-length-${ids}`}
                          onChange={() => setLength(value)}
                          type="radio"
                          value={value}
                        />
                        <span>{mins} mins</span>
                        <span className="teacher-manual-price">{formatPriceCents(priceAtLength(mins))}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              ) : null}
              {editable ? (
                <fieldset className="teacher-manual-choice">
                  <legend>Where</legend>
                  <div className={`segmented${place === "porto" ? " segmented--second" : ""}`}>
                    <span aria-hidden="true" className="segmented__thumb" />
                    {([["online", "Online"], ["porto", IN_PERSON]] as const).map(([value, label]) => (
                      <label className={place === value ? "is-active" : ""} key={value}>
                        <input
                          checked={place === value}
                          disabled={busy}
                          name={`teacher-lesson-place-${ids}`}
                          onChange={() => setPlace(value)}
                          type="radio"
                          value={value}
                        />
                        {value === "porto" ? <UserRound size={14} strokeWidth={2.4} aria-hidden="true" /> : <Globe size={14} strokeWidth={2.4} aria-hidden="true" />}
                        {label}
                      </label>
                    ))}
                  </div>
                </fieldset>
              ) : null}
              <ul className="booking-payment-facts teacher-confirm-facts">
                {toCome && date && time && changing.length > 0 && <li>
                  {dateLabel(date, { weekday: "short", day: "numeric", month: "short" })} · {time} · {place === "online" ? "Online" : LESSON_AREA} · {lengthOffered ? lengthMinutes : Math.round((Date.parse(booking.ends_at) - Date.parse(booking.starts_at)) / 60000)} mins
                  {!everyWeek && (lengthChanges || cents != null) && ` · ${formatPriceCents(lengthChanges ? lengthCents : cents!)}`}
                </li>}
                {past && pastReason ? <>
                  <li>Length and place stay: {pastReason}</li>
                  <li>{recorded ? "No email is sent" : awaiting ? `${firstName} isn’t emailed until ${emailedOnce}` : `${firstName} gets an email with the new time`}</li>
                </> : past ? <>
                  {changeDabs.map(dab => <li key={dab}>{dab}</li>)}
                  {changeDirty && !changing.length ? <li>Nothing to change</li> : null}
                  {changeKept.length ? <li>{keptLine(changeKept).trim().replace(/\.$/, "")}</li> : null}
                  <li>No email is sent</li>
                </> : changeDirty ? <>
                  {changeDabs.map(dab => <li key={dab}>{dab}</li>)}
                  {!changing.length ? <li>Nothing to change</li> : null}
                  {changeKept.length ? <li>{keptLine(changeKept).trim().replace(/\.$/, "")}</li> : null}
                  {everyWeek && earlier.length && changing.length ? <li>{earlierStaysLine(earlier)}</li> : null}
                  {changing.length ? (
                    <li>{awaiting ? `${firstName} isn’t emailed until ${emailedOnce}` : `${firstName} gets one email with the change`}</li>
                  ) : null}
                </> : null}
              </ul>
              <div className="teacher-dialog-actions">
                {problem}
                <button className="button button--blue button--compact" type="submit" disabled={busy || !changeDirty || (editable && !changing.length)}>
                  {busy ? "Saving…" : "Save changes"}
                </button>
                {backToLesson}
              </div>
            </form>
          ) : action === "stripe-refund" ? (
            <form
              className="teacher-form teacher-change-form"
              onSubmit={(event) => {
                event.preventDefault();
                void perform();
              }}
            >
              <h3>Issue a card refund</h3>
              {lessonRefundableCents > 0 && feeRefundableCents > 0 ? (
                <fieldset className="teacher-manual-choice">
                  <legend>Refund</legend>
                  <div className={`segmented${refundPart === "fee" ? " segmented--second" : ""}`}>
                    <span aria-hidden="true" className="segmented__thumb" />
                    {([
                      ["lesson", `Lesson (${formatMoneyCents(lessonRefundableCents)})`],
                      ["fee", `Change fee (${formatMoneyCents(feeRefundableCents)})`],
                    ] as const).map(([value, label]) => (
                      <label className={refundPart === value ? "is-active" : ""} key={value}>
                        <input
                          checked={refundPart === value}
                          disabled={busy}
                          name={`teacher-refund-part-${ids}`}
                          onChange={() => {
                            setRefundPart(value);
                            const max = value === "lesson" ? lessonRefundableCents : feeRefundableCents;
                            setRefundAmount((max / 100).toFixed(max % 100 ? 2 : 0));
                          }}
                          type="radio"
                          value={value}
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                </fieldset>
              ) : null}
              <label>
                <span>
                  Amount (€, up to {formatMoneyCents(refundPart === "lesson" ? lessonRefundableCents : feeRefundableCents)})
                </span>
                <input
                  disabled={busy}
                  inputMode="decimal"
                  onChange={(event) => setRefundAmount(event.target.value)}
                  required
                  type="text"
                  value={refundAmount}
                />
              </label>
              <label>
                <span>Note for {firstName} <span className="teacher-field-optional">(optional)</span></span>
                <input
                  disabled={busy}
                  maxLength={300}
                  onChange={(event) => setRefundReason(event.target.value)}
                  placeholder="Shown in their refund email"
                  type="text"
                  value={refundReason}
                />
              </label>
              <ul className="booking-payment-facts teacher-confirm-facts">
                <li>Refunds to {firstName}’s card through Stripe</li>
                <li>Receipts and monthly statements adjust automatically</li>
              </ul>
              <div className="teacher-dialog-actions">
                {problem}
                <button className="button button--coral button--compact" disabled={busy} type="submit">
                  {busy ? "Refunding…" : `Issue €${refundAmount.trim() || "0"} refund`}
                </button>
                {backToLesson}
              </div>
            </form>
          ) : (
            <>
              <h3>
                {action === "refund"
                  ? "Record a refund made by hand?"
                  : action === "undo-no-show"
                    ? "Undo this no-show?"
                    : action === "waive"
                      ? "Waive this unpaid charge?"
                      : action === "cancel"
                        ? cancellingMany ? "Cancel these lessons?" : "Cancel this lesson?"
                        : noShow
                          ? "Remove the no-show?"
                          : "Mark as a no-show?"}
              </h3>
              {action === "cancel" && cancelHasSeries ? (
                <WeekChoice
                  verb="Cancel"
                  name={`teacher-week-choice-cancel-${ids}`}
                  value={validCancelScope}
                  options={cancelScopeOptions}
                  disabled={busy}
                  onChange={setCancelScope}
                />
              ) : null}
              <ul className="booking-payment-facts teacher-confirm-facts">
                {action === "undo-no-show" ? <>
                  {booking.payment_status === "paid" ? (
                    <li>Any paid no-show fee is refunded to {firstName}’s card</li>
                  ) : null}
                  <li>
                    {Date.parse(booking.ends_at) <= now.getTime()
                      ? `Attendance is restored and ${firstName} is charged the normal lesson price${cents ? ` (${formatPriceCents(cents)})` : ""}`
                      : `Attendance is restored and ${firstName} is charged the lesson price as normal`}
                  </li>
                </> : action === "waive" ? <>
                  <li>
                    {lessonWaivable && feeWaivable
                      ? "Waives both the unpaid lesson balance and the late change fee"
                      : feeWaivable
                        ? "Waives the late change fee"
                        : "Waives the unpaid lesson balance"}
                  </li>
                  <li>Nothing is charged to {firstName}’s card, and it leaves Needs you and Receipts</li>
                </> : action === "cancel" && cancellingMany ? <>
                  <li>{cancelTargets.length} lessons, {daySpan(cancelTargets)}</li>
                  {validCancelScope === "following" && earlier.length ? <li>{earlierStaysLine(earlier)}</li> : null}
                  <li>{awaiting
                    ? `${firstName} isn’t emailed: ${notEmailed}`
                    : `${firstName} gets one email listing them, with an update for their calendar`}</li>
                  {cancelTargets.some(paidByHand) ? <li>Refund {firstName} directly for any paid to you by hand</li> : null}
                  {cancelTargets.some(lesson => lesson.payment_status === "paid") ? <li>{firstName} is refunded in full, automatically</li> : null}
                  {cancelTargets.some(lesson => lesson.payment_status === "scheduled") ? <li>Nothing is charged to {firstName}’s card</li> : null}
                  <li>They come off your calendar, and no more weeks are added</li>
                </> : action === "refund" ? <>
                  <li>You have already refunded {firstName} directly</li>
                  <li>Recording it sends no payment or email</li>
                </> : action === "cancel" ? (
                  <>
                    <li>
                      {recorded
                        ? "No email is sent"
                        : awaiting
                        ? `${firstName} isn’t emailed: ${notEmailed}`
                        : `${firstName} gets an email saying you’ve cancelled, with an update for their calendar`}
                    </li>
                    {ticked ? (
                      <li>Refund {firstName} directly for the payment made by hand</li>
                    ) : booking.payment_status === "paid" ? (
                      <li>{firstName} is refunded in full, automatically</li>
                    ) : booking.payment_status === "scheduled" ? (
                      <li>Nothing is charged to {firstName}’s card</li>
                    ) : null}
                    <li>The lesson comes off your calendar</li>
                  </>
                ) : noShow ? (
                  <li>{firstName} is charged the lesson price as normal</li>
                ) : (
                  <li>{firstName} is charged only {noShowFeeLabel}, instead of the lesson price</li>
                )}
              </ul>
              {action === "cancel" && !awaiting && !recorded ? (
                <div className="teacher-form teacher-cancel-message">
                  <label htmlFor={cancelMessageId}>
                    <span>Add a message to the email <span className="teacher-field-optional">(optional)</span></span>
                    <textarea
                      id={cancelMessageId}
                      rows={3}
                      maxLength={1000}
                      placeholder="Sorry, I can’t make it. Shall we find another time?"
                      disabled={busy}
                      value={cancelMessage}
                      onChange={(event) => setCancelMessage(event.target.value)}
                    />
                  </label>
                  {/* The limit shows only as she nears it. */}
                  {cancelMessage.length > 850 ? (
                    <p className="teacher-cancel-message__hint">{cancelMessage.length}/1,000</p>
                  ) : null}
                </div>
              ) : null}
              <div className="teacher-dialog-actions">
                {problem}
                <button
                  className={`button ${(action === "no-show" && noShow) || action === "undo-no-show" ? "button--blue" : "button--coral"} button--compact`}
                  type="button"
                  disabled={busy}
                  onClick={() => void perform()}
                >
                  {busy
                    ? "Saving…"
                    : action === "refund"
                      ? "Yes, record refund"
                      : action === "undo-no-show"
                        ? "Yes, undo no-show"
                        : action === "waive"
                          ? "Yes, waive"
                          : action === "cancel"
                            ? cancellingMany ? `Yes, cancel ${cancelTargets.length} lessons` : "Yes, cancel lesson"
                            : noShow
                              ? "Undo no-show"
                              : "Confirm no-show"}
                </button>
                {backToLesson}
              </div>
            </>
          )}
        </div>
      )}
    </>
  );

  if (panel) {
    return (
      <aside
        aria-labelledby="teacher-lesson-title"
        className={`teacher-lesson-dialog teacher-lesson-dialog--lesson teacher-lesson-dialog--panel${action === "homework" ? " teacher-lesson-dialog--homework" : ""}`}
        ref={panelRef}
        tabIndex={-1}
      >
        {dialogHead}
        {main}
      </aside>
    );
  }
  if (nonModal) {
    return (
      <section
        aria-label={`${booking.student_name}’s lesson, ${shortDay(booking.starts_at)}, ${formatSlotTime(booking.starts_at)}–${formatSlotTime(booking.ends_at)}`}
        className="teacher-lesson-dialog teacher-lesson-dialog--inline"
        onKeyDown={event => { if (event.key === "Escape" && action === "view" && !busy) onClose(); }}
        ref={panelRef}
        tabIndex={-1}
      >
        {inlineHead}
        {main}
      </section>
    );
  }
  return (
    <dialog
      className={`teacher-lesson-dialog teacher-lesson-dialog--lesson${action === "homework" ? " teacher-lesson-dialog--homework" : ""}`}
      ref={dialogRef}
      {...backdropHandlers}
      aria-labelledby="teacher-lesson-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClose={(event) => { const dialog = event.currentTarget; if (dialog.isConnected && !dialog.open) dialog.showModal(); }}
    >
      {dialogHead}
      {main}
    </dialog>
  );
}
