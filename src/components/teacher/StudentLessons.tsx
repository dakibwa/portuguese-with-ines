"use client";

import { Fragment, useState, type ReactNode } from "react";
import { ChevronDown, Pause, Play, Repeat, X } from "lucide-react";
import { TeacherHomework } from "@/components/homework/lazy";
import { Slider } from "@/components/Slider";
import { Tick } from "@/components/Tick";
import { PutBackButton } from "@/components/teacher/PutBack";
import { addedByTeacher, canPutBack, paidByHand, setLessonPaid, type AdminBooking, type AdminSeries, type NoteHomework, type StudentNoteLesson } from "@/lib/admin-api";
import { formatBookedLessonLabel, formatMoneyCents, formatSlotTime } from "@/lib/booking-api";
import { WEEKDAYS, dateKey, dateLabel, minuteLabel, mondayOf, shiftDate, shortDateLabel, shownAsAdded } from "@/lib/teacher-calendar";
import { useLiveSiteConfig } from "@/lib/live-config";
import { IN_PERSON } from "@/lib/tutor";

/** A pause slides up to twelve weeks, or has no end date. Either way only Resume starts the run again. */
const OPEN_PAUSE = 13;
const PAUSES = Array.from({ length: OPEN_PAUSE }, (_, index) => index + 1);

function paymentLabel(booking: AdminBooking) {
  if (booking.payment_status === "refunded") return "Refunded";
  if (booking.payment_status === "waived") return "Waived";
  if (paidByHand(booking)) return "Paid by hand";
  switch (booking.payment_status) {
    case "paid": return (booking.refunded_cents ?? 0) > 0 ? `Paid (${formatMoneyCents(booking.refunded_cents!)} refunded)` : "Paid";
    case "disputed": return "Disputed";
    case "dispute_lost": return "Dispute lost";
    case "payment_due": return "Payment due";
    case "processing": return "Payment processing";
    case "scheduled": return "Payment scheduled";
    case "pending": return "Payment pending";
    case "free": return "Free";
    // A lesson she added after it happened reads as any other she added
    // (11 November 2026, Dan: "why are they different").
    case "recorded":
    case "not_required": return addedByTeacher(booking) && booking.status !== "cancelled" ? "Payment arranged directly" : "No lesson charge";
    default: return "";
  }
}

/** Lessons still to come, soonest first. */
export function upcomingLessons(bookings: AdminBooking[], now: number) {
  return bookings.filter(booking => booking.status === "confirmed" && Date.parse(booking.ends_at) > now)
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
}

/** A weekly run's weeks still to come, soonest first. */
type WeeklyRun = { id: string; lessons: AdminBooking[] };

/**
 * Upcoming lessons with each weekly run's weeks gathered into one entry, at
 * its first week (9 November 2026, Dan: "just have them all as one card and
 * you can expand out"). A run with a single week left, and a lesson on now,
 * stay lessons of their own.
 */
type UpcomingEntry = { booking: AdminBooking } | { run: WeeklyRun };

export function upcomingEntries(upcoming: AdminBooking[], now: number): UpcomingEntry[] {
  const inRun = (booking: AdminBooking) => booking.series_id && Date.parse(booking.starts_at) > now ? booking.series_id : "";
  const runs = new Map<string, AdminBooking[]>();
  for (const booking of upcoming) {
    const id = inRun(booking);
    if (id) runs.set(id, [...(runs.get(id) ?? []), booking]);
  }
  const placed = new Set<string>();
  return upcoming.flatMap((booking): UpcomingEntry[] => {
    const id = inRun(booking);
    const lessons = id ? runs.get(id) ?? [] : [];
    if (lessons.length < 2) return [{ booking }];
    if (placed.has(id)) return [];
    placed.add(id);
    return [{ run: { id, lessons } }];
  });
}

/**
 * A weekly run's usual week: the slot most of its weeks keep, and how many
 * weeks sit at another time (which show as themselves once the run is open).
 */
export function usualWeek(lessons: AdminBooking[]) {
  const slot = (booking: AdminBooking) => `${dateLabel(dateKey(new Date(booking.starts_at)), { weekday: "long" })} ${formatSlotTime(booking.starts_at)}–${formatSlotTime(booking.ends_at)} ${booking.location}`;
  const tally = new Map<string, number>();
  for (const lesson of lessons) tally.set(slot(lesson), (tally.get(slot(lesson)) ?? 0) + 1);
  const usual = [...tally].sort((a, b) => b[1] - a[1])[0][0];
  return { pattern: lessons.find(lesson => slot(lesson) === usual)!, moved: lessons.length - (tally.get(usual) ?? 0) };
}

const place = (booking: AdminBooking) => booking.location === "porto" ? IN_PERSON : "Online";
const lessonLength = (booking: AdminBooking) => formatBookedLessonLabel({ id: booking.lesson_type_id ?? "", name: booking.lesson_name, durationMinutes: Math.round((Date.parse(booking.ends_at) - Date.parse(booking.starts_at)) / 60000) });

/*
 * A lesson she added that has been and is still open: paid in cash, she
 * ticks it here, so what they still owe reads true (2 November 2026,
 * Dan: everyone pays what is open). Ticked, it can be unticked again. One
 * she added after it happened is open too (11 November 2026); at €0 none is.
 */
export function settles(booking: AdminBooking, now: number) {
  return booking.status !== "cancelled" && Date.parse(booking.starts_at) <= now && addedByTeacher(booking) &&
    booking.attendance_status === "expected" && (paidByHand(booking) ||
      ((booking.payment_status === "not_required" || booking.payment_status === "recorded") && !booking.charge_started_at && booking.amount_cents !== 0));
}

/** A lesson's quiet facts: where, how long, payment, who added it, moves. */
function lessonFacts(booking: AdminBooking, now: number) {
  const cancelled = booking.status === "cancelled";
  const changeFee = booking.same_day_fee_status === "paid" ? "Change fee paid"
    : booking.same_day_fee_status === "refunded" ? "Change fee refunded"
      : booking.same_day_fee_status === "waived" ? "Change fee waived"
      : booking.same_day_fee_status === "disputed" ? "Change fee disputed"
        : booking.same_day_fee_status === "dispute_lost" ? "Change fee dispute lost"
          : booking.same_day_fee_status === "payment_due" ? "Change fee due"
            : booking.same_day_fee_status === "scheduled" ? "Change fee scheduled"
              : booking.same_day_fee_status === "processing" ? "Change fee processing" : "";
  // A cancelled lesson's money only matters if some moved.
  // Where the tick shows, it says how it was paid.
  const payment = settles(booking, now) || (cancelled && !paidByHand(booking) && !["paid", "refunded", "waived", "disputed", "dispute_lost"].includes(booking.payment_status)) ? "" : paymentLabel(booking);
  return [
    place(booking),
    lessonLength(booking),
    payment,
    shownAsAdded(booking) ? "Added by you" : "",
    booking.reschedule_count > 0 ? `Moved ${booking.reschedule_count === 1 ? "once" : `${booking.reschedule_count} times`}` : "",
    changeFee,
  ].filter(Boolean);
}

/*
 * What every one of their lessons shares, such as `In Porto · Added by you`,
 * is said once beside their details, and each lesson keeps only what is its
 * own (9 November 2026, Dan: "we don't need all the information repeating").
 * With a single lesson, its row says it all. How long a lesson is never
 * leaves its row (11 November 2026, Dan, of rows with no length: "why
 * doesn't it show her time of lesson here? 60 or 90"): one lesson can be 60
 * and the next 90, and she can now correct either.
 */
export function sharedFacts(bookings: AdminBooking[], now: number) {
  if (bookings.length < 2) return [];
  const lists = bookings.map(booking => lessonFacts(booking, now));
  const lengths = new Set(bookings.map(lessonLength));
  return lists[0].filter(fact => !lengths.has(fact) && lists.every(facts => facts.includes(fact)));
}

const homeworkState: Record<NoteHomework, string> = { none: "", draft: "Draft", published: "With them", review: "To review", done: "Done" };
/** Past lessons shown before the rest fold away. */
const PAST_SHOWN = 8;

/**
 * A student's lessons on their profile, each one row (9 November 2026, Dan:
 * "the already paid could be at the side of it to save lots of space"): its
 * day and time open the lesson in place, its details spanning the row of
 * lessons until she closes them, and what she does with it
 * sits at the row's end: the Already paid tick, its notes and homework, a
 * refund to record. Those to come first, each weekly run as one row; then the
 * past and cancelled, newest first, with her notes beneath (Dan: "a homework
 * page for each student … it can build up over time").
 */
export function StudentLessons({ bookings, series = [], notes, level, error, now, token, busy, selectedId, details, openNotes, homeworkAsked, onChangeRun, onPauseRun, onResumeRun, onCancelRun, onCloseNotes, onBusy, onRetry, onOpenLesson, onCloseLesson, onRecordRefund, onPaid, onPutBack }: {
  token: string;
  /** The lesson whose details are open in place, and those details. */
  selectedId: string | null;
  details: ((heading: ReactNode) => ReactNode) | null;
  /** Null until they have been read. */
  bookings: AdminBooking[] | null;
  /** Recurring series metadata for this student (active & paused runs). */
  series?: AdminSeries[];
  /** Her notes and their homework per lesson had; null while they load or if they couldn't. */
  notes: StudentNoteLesson[] | null;
  /** Their level now, so a lesson shows its own only where it differs. */
  level: string | null;
  error: string;
  now: number;
  busy: boolean;
  /** The lesson whose notes and homework are open in its row, from Homework to review. */
  openNotes: string | null;
  /** Counts the times it was asked for, so each brings her to it. */
  homeworkAsked?: number;
  /** A weekly run's Change: open its first upcoming lesson straight on changing every week. */
  onChangeRun?: (firstLesson: AdminBooking) => void;
  /** Pause an active weekly run (Pass 1A /admin/series/:id/pause). */
  onPauseRun?: (seriesId: string, input: { until?: string; cancel_upcoming?: boolean; message?: string }) => Promise<void>;
  /** Resume a paused weekly run (Pass 1A /admin/series/:id/resume). */
  onResumeRun?: (seriesId: string) => Promise<void>;
  /** A weekly run's Cancel: open its first upcoming lesson straight on cancelling the run. */
  onCancelRun: (firstLesson: AdminBooking) => void;
  onCloseNotes: () => void;
  onBusy: (busy: boolean) => void;
  onRetry: () => void;
  onOpenLesson: (booking: AdminBooking) => void;
  onCloseLesson: () => void;
  onRecordRefund: (booking: AdminBooking) => void;
  /** A past lesson ticked or unticked Already paid. */
  onPaid?: (booking: AdminBooking) => void;
  /** A lesson she cancelled, put back, and what to say of it. */
  onPutBack?: (message: string) => void;
}) {
  const [paying, setPaying] = useState("");
  const [paidError, setPaidError] = useState<{ id: string; message: string } | null>(null);
  const [openRuns, setOpenRuns] = useState<string[]>([]);
  const [pausingRunId, setPausingRunId] = useState<string | null>(null);
  const [pauseWeeks, setPauseWeeks] = useState(OPEN_PAUSE);
  const [pauseCancelUpcoming, setPauseCancelUpcoming] = useState(false);
  const [pauseMessage, setPauseMessage] = useState("");
  const [runBusyId, setRunBusyId] = useState("");
  const [runError, setRunError] = useState<{ id: string; message: string } | null>(null);
  const [showEarlier, setShowEarlier] = useState(false);
  const { homeworkOn } = useLiveSiteConfig();
  const listed = bookings ?? [];
  const upcoming = upcomingLessons(listed, now);
  const entries = upcomingEntries(upcoming, now);
  const seriesById = new Map(series.map((item) => [item.id, item]));
  const renderedRunIds = new Set(entries.flatMap((entry) => ("run" in entry ? [entry.run.id] : [])));
  // Active paused series with fewer than 2 upcoming lessons still appear here so Inês can resume them.
  const standalonePausedRuns = series.filter(
    (item) => item.status === "active" && item.paused && !renderedRunIds.has(item.id),
  );
  const past = listed.filter(booking => booking.status === "cancelled" || Date.parse(booking.ends_at) <= now)
    .sort((a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at));
  const shared = sharedFacts(listed, now);
  const noteFor = new Map((notes ?? []).map(note => [note.bookingId, note]));
  // An open lesson stays in view even when it is one of the earlier ones.
  const openIndex = Math.max(
    openNotes ? past.findIndex(booking => booking.id === openNotes) : -1,
    selectedId ? past.findIndex(booking => booking.id === selectedId) : -1,
  );
  const shownPast = showEarlier || openIndex >= PAST_SHOWN ? past : past.slice(0, PAST_SHOWN);
  // Within half a year either way the year is plain from the month; further
  // off, say it.
  const nearby = (date: Date) => Math.abs(date.getTime() - now) < 183 * 86_400_000;
  const day = (booking: AdminBooking) => {
    const starts = new Date(booking.starts_at);
    return dateLabel(dateKey(starts), { weekday: "short", day: "numeric", month: "short", ...(nearby(starts) ? {} : { year: "numeric" }) }).replace(",", "");
  };
  // A week of an open run says only what its run does not.
  const factList = (facts: string[], inherited: string[] = []) => {
    const own = facts.filter(fact => !shared.includes(fact) && !inherited.includes(fact));
    return own.length ? <ul className="booking-payment-facts teacher-history-lesson__facts">{own.map(fact => <li key={fact}>{fact}</li>)}</ul> : null;
  };

  async function markPaid(booking: AdminBooking, paid: boolean) {
    setPaying(booking.id);
    setPaidError(null);
    try {
      const { booking: updated } = await setLessonPaid(token, booking, paid);
      onPaid?.(updated);
    } catch (caught) {
      setPaidError({ id: booking.id, message: caught instanceof Error ? caught.message : "This lesson couldn’t be updated." });
    } finally {
      setPaying("");
    }
  }

  function lessonRow(booking: AdminBooking, inherited: string[] = []) {
    const cancelled = booking.status === "cancelled";
    const noShow = booking.attendance_status === "no_show";
    const live = !cancelled && Date.parse(booking.starts_at) <= now && Date.parse(booking.ends_at) > now;
    const pill = cancelled
      ? booking.cancelled_by === "teacher" ? "Cancelled by you" : booking.cancelled_by === "student" ? "Cancelled by student" : "Cancelled"
      : noShow ? "No-show" : live ? "Happening now" : "";
    // Open, its details carry Already paid and the refund themselves.
    const settle = settles(booking, now) && selectedId !== booking.id;
    const note = noteFor.get(booking.id);
    const opened = Boolean(note) && openNotes === booking.id;
    const selected = selectedId === booking.id;
    const detailsId = `teacher-lesson-details-${booking.id}`;
    const state = homeworkOn && note ? homeworkState[note.homework] : "";
    const refund = cancelled && paidByHand(booking) && booking.payment_status !== "refunded" && selectedId !== booking.id;
    // Her own cancellation of a lesson still to come goes back from the row's end too, as a refund is recorded there.
    const putBack = cancelled && canPutBack(booking, now) && selectedId !== booking.id;
    const label = day(booking);
    const facts = factList(lessonFacts(booking, now), inherited);
    // Pressing anywhere on the row opens the lesson in place with Change and
    // Cancel side by side (10 December 2026: a shortcut pencil straight to
    // Change hid Cancel behind Back to lesson). While homework is open in its
    // row (from Homework to review), this corner holds its close button.
    const rowButton = opened ? <button className="teacher-pencil" type="button" aria-expanded aria-label="Close homework" data-homework-exit disabled={busy}
      title="Close" onClick={onCloseNotes}>
      <X size={14} aria-hidden="true" />
    </button> : null;
    // The day, status and level summary. Open in place, the row's own copy is
    // hidden (it stays here so the opener is still connected and returns after
    // Close) and the same summary leads the details' header.
    const status = pill ? <span className={`teacher-history-status${live ? "" : " is-muted"}`}>{pill}</span> : null;
    const summary = (hiddenCopy: boolean, withStatus = true) => (
      <div className="teacher-lesson-row__what" hidden={hiddenCopy}>
        {/* "Tue 5 Jan" reads the same with a year or without. The time
            shares its line on a wide row and has its own, without the
            dot, on a narrow one, so "· 18:00" never starts a line. */}
        <button className="teacher-lesson-row__when" data-lesson-id={booking.id} aria-controls={selected ? detailsId : undefined} aria-expanded={selected} data-homework-exit disabled={busy} onClick={() => selected ? onCloseLesson() : onOpenLesson(booking)} type="button">
          <strong>{label}</strong>
          {" "}<span className="teacher-history-lesson__time"><i aria-hidden="true">· </i><span className="visually-hidden">, </span>{formatSlotTime(booking.starts_at)}–{formatSlotTime(booking.ends_at)}</span>
          <span className="visually-hidden">, open lesson</span>
        </button>
        {withStatus ? status : null}
        {note?.level && note.level !== level ? <span className="teacher-notes__level">{note.level}</span> : null}
      </div>
    );
    const openDetails = selected && details ? details(summary(false)) : null;
    // Every lesson is one row of a ledger, laid out alike (10 November 2026,
    // Dan: "not unified"): its day and time, its facts, then at the row's end
    // its homework chip, its pencil and Already paid or Record refund, so
    // dates read down the left and what she does lines up down the right. A
    // narrow row folds in two: day and pencil, then facts and money. The day
    // and time button stretches over the whole row; the controls sit above it.
    // What was said about it, as one quiet quoted line each, with who said it.
    const cancelSaid = booking.cancellation_message ? <p className="teacher-history-lesson__note" key="you"><span>You:</span> “{booking.cancellation_message}”</p> : null;
    const said = [
      cancelSaid,
      booking.notes ? <p className="teacher-history-lesson__note" key="them"><span>{booking.student_name.split(" ")[0]}:</span> “{booking.notes}”</p> : null,
    ].filter(Boolean);
    const money = settle ? <Tick plain checked={paidByHand(booking)} disabled={Boolean(paying) || busy} onChange={paid => void markPaid(booking, paid)}>Already paid<span className="visually-hidden"> · {label}</span></Tick>
      : null;
    const refundButton = refund ? <button className="teacher-quiet" data-homework-exit disabled={busy} onClick={() => onRecordRefund(booking)} type="button">Record refund</button> : null;
    const putBackButton = putBack ? <PutBackButton token={token} bookingId={booking.id} firstName={booking.student_name.split(" ")[0]} disabled={busy}
      onDone={message => { setPaidError(null); onPutBack?.(message); }} onError={message => setPaidError({ id: booking.id, message })} /> : null;
    const actions = money ?? (putBackButton && refundButton
      ? <span className="teacher-lesson-row__actions">{putBackButton}{refundButton}</span>
      : putBackButton ?? refundButton);
    return (
      <li className={`teacher-history-lesson teacher-lesson-row${cancelled || noShow ? " is-cancelled" : ""}${opened ? " is-open" : ""}${selected ? " is-selected" : ""}`} key={booking.id}>
        <div className="teacher-lesson-row__line">
          {/* In the row its status ends the line, where what she does sits. */}
          {summary(selected && Boolean(openDetails), false)}
          {!openDetails && (status || rowButton || (note && state)) ? <div className="teacher-lesson-row__side">
            {status}
            {note && state ? <span className={`teacher-notes__state is-${note.homework}`}>{state}</span> : null}
            {rowButton}
          </div> : null}
        </div>
        {openDetails ? <div className="teacher-lesson-row__details" id={detailsId}>{openDetails}</div> : null}
        {/* Open details say these facts themselves. */}
        {!openDetails && (facts || actions || said.length) ? <div className="teacher-lesson-row__foot">
          {/* What was said about it follows its facts on the row's own line
              where there is room (10 November 2026, Dan), and wraps beneath
              them where there is not. */}
          {facts || said.length ? <div className="teacher-lesson-row__facts">{facts}{said}</div> : null}
          {actions}
        </div> : null}
        {paidError?.id === booking.id ? <p className="teacher-inline-error" role="alert">{paidError.message}</p> : null}
        {(booking.teacher_note?.trim() || note?.notes.trim()) && !opened && !openDetails ? (
          <p className="teacher-notes__text">{booking.teacher_note?.trim() || note?.notes.trim()}</p>
        ) : null}
        {/* Open, its details say the student's note; her own message stays. */}
        {openDetails && booking.cancellation_message ? cancelSaid : null}
        {opened ? <TeacherHomework key={`${booking.id}-${token}`} bookingId={booking.id} token={token} asked={homeworkAsked} onBusy={onBusy} /> : null}
      </li>
    );
  }

  async function confirmPauseRun(seriesId: string, until: string) {
    if (!onPauseRun || runBusyId) return;
    setRunBusyId(seriesId);
    setRunError(null);
    try {
      await onPauseRun(seriesId, {
        ...(until ? { until } : {}),
        ...(pauseCancelUpcoming ? { cancel_upcoming: true } : {}),
        ...(pauseCancelUpcoming && pauseMessage.trim() ? { message: pauseMessage.trim() } : {}),
      });
      setPausingRunId(null);
      setPauseCancelUpcoming(false);
      setPauseMessage("");
    } catch (caught) {
      setRunError({ id: seriesId, message: caught instanceof Error ? caught.message : "That weekly run couldn’t be paused." });
    } finally {
      setRunBusyId("");
    }
  }

  async function triggerResumeRun(seriesId: string) {
    if (!onResumeRun || runBusyId) return;
    setRunBusyId(seriesId);
    setRunError(null);
    try {
      await onResumeRun(seriesId);
    } catch (caught) {
      setRunError({ id: seriesId, message: caught instanceof Error ? caught.message : "That weekly run couldn’t be resumed." });
    } finally {
      setRunBusyId("");
    }
  }

  function pausedSeriesRow(item: AdminSeries) {
    const weekday = WEEKDAYS.find((entry) => entry.value === item.weekday)?.name ?? "Week";
    const timeText = minuteLabel(item.minuteOfDay);
    const placeText = item.location === "porto" ? IN_PERSON : "Online";
    const untilText = item.pausedUntil ? `Paused until ${dateLabel(item.pausedUntil, { day: "numeric", month: "short" })}` : "Paused";
    const isWorking = runBusyId === item.id;
    return (
      <li className="teacher-history-lesson teacher-history-run teacher-history-run--paused teacher-lesson-row" key={`paused-${item.id}`}>
        <div className="teacher-lesson-row__line">
          <strong className="teacher-lesson-row__what teacher-history-run__when">
            <Repeat className="teacher-history-run__mark" size={14} strokeWidth={2.4} aria-hidden="true" />
            Every {weekday}
            {" "}<span className="teacher-history-lesson__time"><i aria-hidden="true">· </i><span className="visually-hidden">, </span>{timeText}</span>
            {" "}<span className="teacher-history-status is-muted">{untilText}</span>
          </strong>
          <div className="teacher-lesson-row__side">
            {onResumeRun ? (
              <button
                aria-label={`Resume weekly lessons · Every ${weekday}`}
                className="teacher-quiet"
                disabled={busy || Boolean(runBusyId)}
                onClick={() => void triggerResumeRun(item.id)}
                type="button"
              >
                <Play size={13} aria-hidden="true" />
                {isWorking ? "Resuming…" : "Resume"}
              </button>
            ) : null}
          </div>
        </div>
        <div className="teacher-lesson-row__foot">
          <div className="teacher-lesson-row__facts">
            <ul className="booking-payment-facts teacher-history-lesson__facts">
              <li>{placeText}</li>
              <li>No new weeks added while paused</li>
            </ul>
          </div>
        </div>
        {runError?.id === item.id ? <p className="teacher-inline-error" role="alert">{runError.message}</p> : null}
      </li>
    );
  }

  /**
   * A weekly run as one row: the usual day and time, how many weeks and until
   * when, the facts its weeks share, inline Change + Pause/Resume + Cancel,
   * and Show weeks at its end. Opening it lists each week beneath as a tile.
   */
  function runRow(run: WeeklyRun) {
    const open = openRuns.includes(run.id) || run.lessons.some((lesson) => lesson.id === selectedId);
    const { pattern, moved } = usualWeek(run.lessons);
    const first = run.lessons[0];
    const last = run.lessons[run.lessons.length - 1];
    const payments = new Set(run.lessons.map(paymentLabel));
    const seriesMeta = seriesById.get(run.id);
    const isPaused = Boolean(seriesMeta?.paused);
    const facts = [
      place(pattern),
      lessonLength(pattern),
      payments.size === 1 ? [...payments][0] : "",
      run.lessons.every(shownAsAdded) ? "Added by you" : "",
      moved ? `${moved === 1 ? "One week" : `${moved} weeks`} at another time` : "",
    ].filter(Boolean);
    const weeksId = `teacher-history-run-${run.id}`;
    const weekday = dateLabel(dateKey(new Date(pattern.starts_at)), { weekday: "long" });
    const runSelected = run.lessons.some(lesson => lesson.id === selectedId);
    const runLocked = first.payment_status === "processing" || first.same_day_fee_status === "processing";
    const pausingHere = pausingRunId === run.id;
    const isWorking = runBusyId === run.id;
    const problem = runError?.id === run.id ? <p className="teacher-inline-error" role="alert">{runError.message}</p> : null;
    /** The Sunday that ends a pause that long, so every lesson of its weeks is in it, a moved one too; nothing while it is open. */
    const pausedTo = (weeks: number) => weeks === OPEN_PAUSE ? "" : shiftDate(mondayOf(dateKey(new Date(first.starts_at))), weeks * 7 - 1);
    const pauseUntilLabel = seriesMeta?.pausedUntil
      ? `Paused until ${dateLabel(seriesMeta.pausedUntil, { day: "numeric", month: "short" })}`
      : "Paused";
    return (
      <li className={`teacher-history-lesson teacher-history-run teacher-lesson-row${open ? " is-open" : ""}${isPaused ? " teacher-history-run--paused" : ""}`} key={`run-${run.id}`}>
        <div className="teacher-lesson-row__line">
          <strong className="teacher-lesson-row__what teacher-history-run__when">
            <Repeat className="teacher-history-run__mark" size={14} strokeWidth={2.4} aria-hidden="true" />
            Every {weekday}
            {" "}<span className="teacher-history-lesson__time"><i aria-hidden="true">· </i><span className="visually-hidden">, </span>{formatSlotTime(pattern.starts_at)}–{formatSlotTime(pattern.ends_at)}</span>
            {isPaused ? <>{" "}<span className="teacher-history-status is-muted">{pauseUntilLabel}</span></> : null}
          </strong>
          <div className="teacher-lesson-row__side">
            {!runSelected && onChangeRun ? <button type="button" className="teacher-quiet" data-homework-exit disabled={busy || runLocked || Boolean(runBusyId)}
              aria-label={`Change weekly lessons · Every ${weekday}`}
              onClick={() => {
                setPausingRunId(null);
                if (!open) setOpenRuns(current => [...current, run.id]);
                onChangeRun(first);
              }}>
              Change
            </button> : null}
            {!runSelected && isPaused && onResumeRun ? (
              <button type="button" className="teacher-quiet" data-homework-exit disabled={busy || Boolean(runBusyId)}
                aria-label={`Resume weekly lessons · Every ${weekday}`}
                onClick={() => void triggerResumeRun(run.id)}>
                <Play size={13} aria-hidden="true" />
                {isWorking ? "Resuming…" : "Resume"}
              </button>
            ) : !runSelected && !isPaused && onPauseRun ? (
              <button type="button" className="teacher-quiet" data-homework-exit disabled={busy || runLocked || Boolean(runBusyId)}
                aria-expanded={pausingHere}
                aria-label={`Pause weekly lessons · Every ${weekday}`}
                onClick={() => {
                  setRunError(null);
                  setPauseWeeks(OPEN_PAUSE);
                  setPauseCancelUpcoming(false);
                  setPauseMessage("");
                  setPausingRunId(pausingHere ? null : run.id);
                }}>
                <Pause size={13} aria-hidden="true" />
                Pause
              </button>
            ) : null}
            {!runSelected ? <button type="button" className="teacher-quiet" data-homework-exit disabled={busy || runLocked || Boolean(runBusyId)}
              aria-label={`Cancel weekly lessons · Every ${weekday}`}
              onClick={() => {
                setPausingRunId(null);
                if (!open) setOpenRuns(current => [...current, run.id]);
                onCancelRun(first);
              }}>
              Cancel
            </button> : null}
            <button type="button" className="teacher-quiet teacher-history-run__toggle" data-homework-exit aria-expanded={open} aria-controls={open ? weeksId : undefined}
              onClick={() => {
                // Hiding its weeks hides the week whose details are open in one.
                if (open && runSelected) onCloseLesson();
                setOpenRuns(current => open ? current.filter(id => id !== run.id) : [...current, run.id]);
              }}>
              <ChevronDown size={15} aria-hidden="true" /><span>{open ? "Hide weeks" : "Show weeks"}</span>
            </button>
          </div>
        </div>
        <div className="teacher-lesson-row__foot"><div className="teacher-lesson-row__facts">
          <span className="teacher-history-run__span">{run.lessons.length} weeks, <span>{day(first)} to {day(last)}</span></span>
          {factList(facts)}
        </div></div>
        {pausingHere ? (
          <form
            className="teacher-form teacher-run-pause"
            onKeyDown={(event) => {
              if (event.key === "Escape" && !isWorking) {
                event.stopPropagation();
                setPausingRunId(null);
              }
            }}
            onSubmit={(event) => {
              event.preventDefault();
              void confirmPauseRun(run.id, pausedTo(pauseWeeks));
            }}
          >
            <div className="teacher-run-pause__fields">
              <div className="teacher-run-pause__until">
                <span className="teacher-fact__label">Pause until</span>
                <Slider
                  disabled={isWorking}
                  label="Pause until"
                  onChange={setPauseWeeks}
                  say={(weeks) => weeks === OPEN_PAUSE ? "No end date" : `${shortDateLabel(pausedTo(weeks))} · ${weeks} ${weeks === 1 ? "week" : "weeks"}`}
                  stops={PAUSES}
                  value={pauseWeeks}
                />
              </div>
              <Tick checked={pauseCancelUpcoming} disabled={isWorking} onChange={setPauseCancelUpcoming}>Cancel its unpaid lessons too</Tick>
              {pauseCancelUpcoming ? (
                <label>
                  <span>Message for student <span className="teacher-field-optional">(optional)</span></span>
                  <input
                    disabled={isWorking}
                    maxLength={400}
                    onChange={(event) => setPauseMessage(event.target.value)}
                    placeholder="Taking a short break, we’ll pick back up soon."
                    type="text"
                    value={pauseMessage}
                  />
                </label>
              ) : null}
            </div>
            {problem}
            <div className="teacher-dialog-actions">
              <button className="button button--blue button--small" disabled={isWorking} type="submit">
                {isWorking ? "Pausing…" : "Pause weekly run"}
              </button>
              <button className="button button--outline button--small" disabled={isWorking} onClick={() => setPausingRunId(null)} type="button">
                Keep active
              </button>
            </div>
          </form>
        ) : problem}
        {open ? <ul className="teacher-history-list teacher-history-run__weeks" id={weeksId}>{run.lessons.map(lesson => <Fragment key={lesson.id}>{lessonRow(lesson, facts)}</Fragment>)}</ul> : null}
      </li>
    );
  }

  // Add a lesson is in their card's top row, so a heading stands alone here.
  const head = (id: string, title: ReactNode) => <div className="teacher-history__head">
    <h3 className="teacher-history__legend" id={id}>{title}</h3>
  </div>;
  if (error) {
    return <div className="teacher-inline-error" role="alert"><p>{error}</p><button className="teacher-quiet" onClick={onRetry} type="button">Try again</button></div>;
  }
  if (bookings === null) return <p role="status">Loading lesson history…</p>;
  if (bookings.length === 0 && standalonePausedRuns.length === 0) return <p className="teacher-history-empty">No lessons recorded yet.</p>;
  const hidden = past.length - shownPast.length;
  return (
    <>
      {upcoming.length || standalonePausedRuns.length ? <section aria-labelledby="teacher-history-upcoming">
        {head("teacher-history-upcoming", <>Upcoming{upcoming.length ? <span> · {upcoming.length}</span> : null}</>)}
        <ul className="teacher-history-list">
          {entries.map(entry => "run" in entry ? runRow(entry.run) : lessonRow(entry.booking))}
          {standalonePausedRuns.map(pausedSeriesRow)}
        </ul>
      </section> : null}
      {past.length ? <section aria-labelledby="teacher-history-past">
        {head("teacher-history-past", <>Past &amp; cancelled <span>· {past.length}</span></>)}
        <ul className="teacher-history-list">{shownPast.map(booking => lessonRow(booking))}</ul>
        {hidden ? <button className="teacher-quiet teacher-history-earlier" type="button" onClick={() => setShowEarlier(true)}>
          <ChevronDown size={15} aria-hidden="true" />{hidden} earlier {hidden === 1 ? "lesson" : "lessons"}
        </button> : null}
      </section> : null}
    </>
  );
}
