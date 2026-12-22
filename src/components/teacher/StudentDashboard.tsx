"use client";

import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from "react";
import { BookOpen, Check, ChevronRight, CreditCard, Pencil, UserRound } from "lucide-react";
import { LessonDetails } from "@/components/teacher/LessonDetails";
import { StudentLessons, sharedFacts, settles } from "@/components/teacher/StudentLessons";
import {
  fetchAdminSeries,
  fetchBookings,
  fetchStudentNotes,
  isStudentsBooking,
  onBookingsReloaded,
  paidByHand,
  pauseAdminSeries,
  resumeAdminSeries,
  saveStudentPlan,
  type AdminBooking,
  type AdminSeries,
  type AdminStudent,
  type StudentNotes,
} from "@/lib/admin-api";
import { LESSON_AREA } from "@/lib/tutor";
import { dateKey, dateLabel } from "@/lib/teacher-calendar";
import { formatMoneyCents, formatSlotTime } from "@/lib/booking-api";
import { readSession } from "@/lib/auth-api";

/** The section name is a real button. Its hit area covers the values too, and
    a small pencil ends its line. */
export function FactRow({ label, labelId, edit, extra, action, children, wide }: {
  label: string;
  /** For a control that names itself by the row. */
  labelId?: string;
  edit?: { field: string; label: string; disabled: boolean; onClick: () => void } | null;
  /** After the name, such as their level beside Plan. */
  extra?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  /** Takes the column's whole width where rows pair up, as a plan does. */
  wide?: boolean;
}) {
  return <div className={`teacher-fact${wide ? " teacher-fact--wide" : ""}`}>
    <div className="teacher-fact__head">
      {edit ? <button type="button" id={labelId} className="teacher-fact__label" data-edit={edit.field}
        aria-label={edit.label} disabled={edit.disabled} onClick={edit.onClick}>{label}</button>
        : <span className="teacher-fact__label" id={labelId}>{label}</span>}
      {extra}
      {edit ? <Pencil size={13} strokeWidth={2.2} aria-hidden="true" /> : null}
    </div>
    <div className="teacher-fact__value">{children}</div>
    {action ? <div className="teacher-fact__action">{action}</div> : null}
  </div>;
}

type History = { token: string; studentId: string; email: string; bookings: AdminBooking[] | null; error: string };
type Notes = { token: string; studentId: string; notes: StudentNotes | null; error: string };

/**
 * Everything about one student in one place (9 November 2026, Dan: "a simple
 * dashboard for all things for that student, a lesson plan, area, home work
 * … payments"): who they are, what they pay, what every lesson of theirs
 * shares and her plan for them in one column; their lessons beside it, each
 * a row she marks paid, opens in place, or writes notes and homework on. Each
 * thing is said once. What she does with the student (add a lesson, a sign-in
 * link) is in their card's top row, not here.
 */
export function StudentDashboard({ student, token, facts, compact, addLesson, paymentActions, receipt, more, lessonToOpen, contact, homeworkId, homeworkRequestKey, onBusy, onPaidChanged, onBookingCount, onTaughtStats }: {
  student: AdminStudent;
  token: string;
  /** Their details and price, as rows. */
  facts: ReactNode;
  compact: boolean;
  addLesson: ReactNode;
  paymentActions: ReactNode;
  contact: ReactNode;
  receipt: ReactNode;
  /** On a phone, what the card's top row holds elsewhere: their sign-in link and the rarer actions. */
  more: ReactNode;
  lessonToOpen?: { id: string };
  /** Homework to review opens that lesson's notes. */
  homeworkId?: string;
  homeworkRequestKey?: number;
  onBusy?: (busy: boolean) => void;
  /** A lesson ticked paid, unticked, or changed, so their card's checks follow. */
  onPaidChanged?: () => void;
  /** Reports loaded booking count (including cancelled) so Delete student only shows when truly empty. */
  onBookingCount?: (count: number) => void;
  /** Fallback taught-lessons stats computed from loaded bookings when student summary omits them. */
  onTaughtStats?: (stats: { lessons: number; minutes: number }) => void;
}) {
  const [history, setHistory] = useState<History | null>(null);
  const [series, setSeries] = useState<AdminSeries[]>([]);
  const [notes, setNotes] = useState<Notes | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Bumped each time her lessons are read afresh, after every change she
  // makes to one and on her return to the page.
  const [lessonsRead, setLessonsRead] = useState(0);
  const [notesAttempt, setNotesAttempt] = useState(0);
  const onBookingCountRef = useRef(onBookingCount);
  const onTaughtStatsRef = useRef(onTaughtStats);
  useEffect(() => {
    onBookingCountRef.current = onBookingCount;
    onTaughtStatsRef.current = onTaughtStats;
  }, [onBookingCount, onTaughtStats]);
  // The lesson open in place, one at a time. Only its id is kept, so what is
  // shown follows the lessons as they reload.
  const [selected, setSelected] = useState<{ id: string; action: "view" | "change" | "refund" | "cancel"; following?: boolean } | null>(null);
  const [notice, setNotice] = useState("");
  const [openNotes, setOpenNotes] = useState<string | null>(homeworkId ?? null);
  // Click-straight-in Plan textarea with debounced autosave + blur flush.
  const [planDraft, setPlanDraft] = useState("");
  const [planState, setPlanState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [planError, setPlanError] = useState("");
  const planSavedRef = useRef("");
  const planUpdatedAtRef = useRef<string | null>(null);
  const planTimerRef = useRef<number | null>(null);
  const planSavedClearRef = useRef<number | null>(null);
  const planSavingRef = useRef(false);
  const planQueuedRef = useRef<string | null>(null);
  const [busy, setBusyState] = useState(false);
  const setBusy = (value: boolean) => { setBusyState(value); onBusy?.(value); };
  const root = useRef<HTMLDivElement>(null);
  const historyRef = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(() => Date.now());
  const studentId = student.id;
  const email = student.email?.trim().toLowerCase() ?? "";

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  // A lesson's notes and its details are never open at once, so each lesson's
  // homework is on the page a single time.
  useEffect(() => {
    if (!homeworkId) return;
    setOpenNotes(homeworkId);
    setSelected(current => current?.id === homeworkId ? null : current);
  }, [homeworkId, homeworkRequestKey]);

  useEffect(() => onBookingsReloaded(() => setLessonsRead(value => value + 1)), []);
  useEffect(() => {
    let active = true;
    void fetchBookings(token, "1970-01-01T00:00:00.000Z", studentId).then(result => {
      if (!active || readSession() !== token) return;
      // A linked account survives an email change; see isStudentsBooking.
      const bookings = result.bookings.filter(booking =>
        (booking.status === "confirmed" || booking.status === "cancelled") &&
        isStudentsBooking(booking, { id: studentId, email }));
      setHistory({ token, studentId, email, bookings, error: "" });
      onBookingCountRef.current?.(bookings.length);
      const completed = bookings.filter(
        (b) => b.status === "confirmed" && b.attendance_status === "expected" && Date.parse(b.ends_at) <= Date.now(),
      );
      const taughtMinutes = completed.reduce(
        (sum, b) => sum + Math.max(0, Math.round((Date.parse(b.ends_at) - Date.parse(b.starts_at)) / 60_000)),
        0,
      );
      onTaughtStatsRef.current?.({ lessons: completed.length, minutes: taughtMinutes });
    }).catch(caught => {
      if (!active || readSession() !== token) return;
      setHistory({ token, studentId, email, bookings: null, error: caught instanceof Error ? caught.message : "Lesson history couldn’t be loaded." });
    });
    void fetchAdminSeries(token, studentId)
      .then((list) => { if (active && readSession() === token) setSeries(list); })
      .catch(() => { if (active && readSession() === token) setSeries([]); });
    return () => { active = false; };
    // Read again whenever her lessons are: the card stays open behind the
    // Timetable, and went on listing a lesson she had just cancelled or moved
    // there. Not on every new `student`, which a change of their details or a
    // welcome sent gives it too.
  }, [token, studentId, email, attempt, lessonsRead]);

  useEffect(() => {
    let active = true;
    void fetchStudentNotes(token, studentId).then(result => {
      if (active && readSession() === token) {
        setNotes({ token, studentId, notes: result, error: "" });
        planSavedRef.current = result.plan;
        planUpdatedAtRef.current = result.planUpdatedAt;
        if (!planSavingRef.current && planQueuedRef.current === null) {
          setPlanDraft(result.plan);
        }
      }
    }).catch(caught => {
      if (active && readSession() === token) setNotes({ token, studentId, notes: null, error: caught instanceof Error ? caught.message : "Their notes couldn’t be loaded." });
    });
    return () => { active = false; };
  }, [token, studentId, notesAttempt]);

  useEffect(() => () => {
    if (planTimerRef.current != null) window.clearTimeout(planTimerRef.current);
    if (planSavedClearRef.current != null) window.clearTimeout(planSavedClearRef.current);
  }, []);

  // Hide an old student's result during the render before the next effect.
  const current = history?.token === token && history.studentId === studentId && history.email === email ? history : null;
  const currentNotes = notes?.token === token && notes.studentId === studentId ? notes : null;
  const bookings = current?.bookings ?? null;
  const selectedBooking = selected ? bookings?.find(booking => booking.id === selected.id) : undefined;
  const shared = bookings ? sharedFacts(bookings, now) : [];
  const written = currentNotes?.notes?.lessons ?? [];
  // Their level now: the latest lesson that has one.
  const level = written.find(lesson => lesson.level)?.level ?? null;
  const reload = () => { setAttempt(value => value + 1); setNotesAttempt(value => value + 1); };

  async function drainPlanSaves() {
    if (planSavingRef.current) return;
    planSavingRef.current = true;
    setPlanState("saving");
    setPlanError("");
    try {
      while (planQueuedRef.current !== null) {
        const nextText = planQueuedRef.current;
        planQueuedRef.current = null;
        if (nextText.trim() === planSavedRef.current.trim()) continue;
        const updated = await saveStudentPlan(token, studentId, nextText.trim(), planUpdatedAtRef.current);
        if (readSession() !== token) return;
        planSavedRef.current = updated.plan;
        planUpdatedAtRef.current = updated.planUpdatedAt;
        setNotes({ token, studentId, notes: updated, error: "" });
      }
      setPlanState("saved");
      if (planSavedClearRef.current != null) window.clearTimeout(planSavedClearRef.current);
      planSavedClearRef.current = window.setTimeout(() => {
        setPlanState((cur) => (cur === "saved" ? "idle" : cur));
      }, 3_000);
    } catch (caught) {
      planQueuedRef.current = null;
      setPlanState("error");
      setPlanError(caught instanceof Error ? caught.message : "The plan couldn’t be saved.");
    } finally {
      planSavingRef.current = false;
    }
  }

  function queuePlanSave(value: string) {
    if (!currentNotes?.notes) return;
    if (value.trim() === planSavedRef.current.trim()) {
      setPlanState((cur) => (cur === "error" ? "idle" : cur));
      setPlanError("");
      return;
    }
    planQueuedRef.current = value;
    void drainPlanSaves();
  }

  function handlePlanChange(value: string) {
    setPlanDraft(value);
    setPlanError("");
    if (planState === "saved" || planState === "error") setPlanState("idle");
    if (planTimerRef.current != null) window.clearTimeout(planTimerRef.current);
    planTimerRef.current = window.setTimeout(() => {
      planTimerRef.current = null;
      queuePlanSave(value);
    }, 800);
  }

  function flushPlanSave() {
    if (planTimerRef.current != null) {
      window.clearTimeout(planTimerRef.current);
      planTimerRef.current = null;
    }
    queuePlanSave(planDraft);
  }

  const planStatusNode = planState === "saving" ? (
    <span className="teacher-plan__status" role="status">Saving…</span>
  ) : planState === "saved" ? (
    <span className="teacher-plan__status is-saved" role="status"><Check size={12} aria-hidden="true" />Saved</span>
  ) : planState === "error" ? (
    <button className="teacher-quiet" onClick={() => queuePlanSave(planDraft)} type="button">Try again</button>
  ) : null;

  const planRow = currentNotes?.notes ? <FactRow label="Plan" wide
    action={planStatusNode}
    extra={level ? <span className="teacher-notes__level">{level}</span> : null}>
    <textarea
      aria-label={`${student.name}’s plan`}
      className="teacher-plan__field"
      disabled={busy}
      maxLength={4000}
      onBlur={flushPlanSave}
      onChange={(event) => handlePlanChange(event.target.value)}
      onKeyDown={(event) => {
        if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
          event.preventDefault();
          flushPlanSave();
        }
      }}
      placeholder="What they’re working towards, what you’ve covered, what comes next"
      rows={3}
      value={planDraft}
    />
    {planError ? <p className="teacher-inline-error" role="alert">{planError}</p> : null}
  </FactRow> : currentNotes?.error ? <FactRow label="Plan" wide action={<button className="button button--outline button--small" type="button" onClick={() => setNotesAttempt(value => value + 1)}>Try again</button>}>
    <span className="teacher-fact__empty" role="alert">{currentNotes.error}</span>
  </FactRow> : null;

  // Keep newly revealed controls above the fixed phone navigation.
  function revealSection({ currentTarget }: SyntheticEvent<HTMLDetailsElement>) {
    if (!compact || !currentTarget.open) return;
    currentTarget.scrollIntoView({
      block: "nearest",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }

  const jump = useRef("");
  function inspect(id: string) {
    jump.current = id;
    setSelected({ id, action: "view" });
  }
  useEffect(() => {
    if (lessonToOpen) inspect(lessonToOpen.id);
  }, [lessonToOpen]);
  useEffect(() => {
    if (!selectedBooking || jump.current !== selectedBooking.id) return;
    const row = historyRef.current?.querySelector<HTMLButtonElement>(`[data-lesson-id="${CSS.escape(selectedBooking.id)}"]`);
    if (!row) return;
    jump.current = "";
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: "center" });
  }, [selectedBooking, selected]);

  const next = bookings?.filter((lesson) => lesson.status === "confirmed" && Date.parse(lesson.ends_at) > now)
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))[0];
  const day = next && dateKey(new Date(next.starts_at));
  const short = (at: string) => dateLabel(dateKey(new Date(at)), { day: "numeric", month: "short" });
  const direct = bookings?.filter((lesson) => settles(lesson, now) && !paidByHand(lesson)) ?? [];
  const count = bookings ? direct.length : student.unpaidPast ?? 0;
  const total = bookings
    ? direct.every((item) => item.amount_cents != null) ? direct.reduce((sum, item) => sum + (item.amount_cents ?? 0), 0) : null
    : student.unpaidPastCents ?? null;
  const dates = direct.map((item) => item.starts_at).sort();
  return <div className="teacher-dashboard" ref={root}>
    {count > 0 && <section className="profile-balance" aria-label="Outstanding payments">
      <div><strong>{total === null ? `${count} ${count === 1 ? "payment" : "payments"}` : formatMoneyCents(total)}</strong> to check
        <p>{dates.length > 0 && dates.length <= 3 && `${dates.map(short).join(" & ")} · `}
          {count} direct payment{count === 1 ? "" : "s"}</p>
      </div>
      <details>
        <summary className="button button--blue button--compact">Review payments <ChevronRight aria-hidden="true" size={17} /></summary>
        {direct.map((lesson) => <button className="profile-line" key={lesson.id} disabled={busy} type="button" onClick={() => inspect(lesson.id)}>
          {short(lesson.starts_at)} · {formatSlotTime(lesson.starts_at)} · Direct payment {lesson.amount_cents != null && formatMoneyCents(lesson.amount_cents)}
          <ChevronRight size={16} />
        </button>)}
        {paymentActions}
      </details>
    </section>}
    <div className="teacher-dashboard__about">
      {compact && <>
        <div className="profile-tools"><span className="teacher-history__legend">Next lesson</span>{addLesson}</div>
        {next && day ? <button type="button" className="profile-line profile-next" disabled={busy} onClick={() => inspect(next.id)}>
          <span>{dateLabel(day, { month: "short" })}<b>{Number(day.slice(-2))}</b></span>
          <span><b>{day === dateKey(new Date(now)) ? "Today" : dateLabel(day, { weekday: "long" })} · {formatSlotTime(next.starts_at)}</b>
          {next.location === "porto" ? LESSON_AREA : "Online"} · {Math.round((Date.parse(next.ends_at) - Date.parse(next.starts_at)) / 60000)} mins</span>
          <ChevronRight size={16} />
        </button> : <p>{bookings ? "No upcoming lessons" : current?.error || "Checking lessons…"}</p>}
        <details className="profile-section" onToggle={revealSection}>
          <summary className="profile-line"><BookOpen size={17} />Teaching plan &amp; notes<ChevronRight size={16} /></summary>
          {planRow}
          {written.filter((lesson) => lesson.notes).slice(0, 3).map((lesson) => <p key={lesson.bookingId}><b>{short(lesson.lessonAt)}</b> · {lesson.notes}</p>)}
        </details>
        {receipt}
      </>}
      <details className="profile-section" onToggle={revealSection} open={!compact}>
        <summary className="profile-line"><CreditCard size={17} />Prices &amp; payment<ChevronRight size={16} /></summary>
      <div className="teacher-facts">
        {facts}
        {shared.length ? <FactRow label="Every lesson">
          <ul className="booking-payment-facts teacher-fact__dabs">{shared.map(fact => <li key={fact}>{fact}</li>)}</ul>
        </FactRow> : null}
        {!compact && planRow}
      </div>
      </details>
      {compact && contact && <details className="profile-section" onToggle={revealSection}>
        <summary className="profile-line"><UserRound size={17} />Contact details<ChevronRight size={16} /></summary>
        {contact}
      </details>}
      {compact && more}
    </div>
    <div className="teacher-history" ref={historyRef} tabIndex={-1}>
      {/* The live region is always in place, so a saved change is announced when it is said. */}
      <div aria-live="polite">{notice ? <p className="teacher-inline-success">{notice}</p> : null}</div>
      <StudentLessons
        token={token}
        bookings={bookings}
        series={series}
        notes={currentNotes?.notes?.lessons ?? null}
        level={level}
        error={current?.error ?? ""}
        now={now}
        busy={busy}
        selectedId={selectedBooking ? selected!.id : null}
        details={selectedBooking ? heading => <LessonDetails
          key={selectedBooking.id}
          inlineHeading={heading}
          booking={selectedBooking}
          weekly={selectedBooking.series_id ? (bookings ?? []).filter(lesson => lesson.series_id === selectedBooking.series_id) : undefined}
          student={student}
          token={token}
          now={new Date(now)}
          initialAction={selected!.action}
          initialFollowing={selected!.following}
          presentation="inline"
          afterChangeFocusRef={historyRef}
          onBusy={setBusy}
          onClose={() => setSelected(null)}
          onNoteSaved={(bookingId, text) => {
            setHistory((state) => state && state.bookings
              ? { ...state, bookings: state.bookings.map((entry) => entry.id === bookingId ? { ...entry, teacher_note: text } : entry) }
              : state);
          }}
          onChanged={message => {
            if (readSession() !== token) return;
            setSelected(null);
            setNotice(message);
            reload();
            onPaidChanged?.();
          }}
        /> : null}
        openNotes={openNotes}
        onChangeRun={booking => { setNotice(""); setOpenNotes(current => current === booking.id ? null : current); setSelected({ id: booking.id, action: "change", following: true }); }}
        onPauseRun={async (seriesId, input) => {
          const result = await pauseAdminSeries(token, seriesId, input);
          if (readSession() !== token) return;
          setSeries((cur) => cur.map((entry) => (entry.id === seriesId ? result.series : entry)));
          setNotice(
            [
              `Weekly run paused${result.cancelled.length ? ` · ${result.cancelled.length} upcoming ${result.cancelled.length === 1 ? "lesson" : "lessons"} cancelled` : ""}.`,
              result.kept.length ? `${result.kept.length} booked ${result.kept.length === 1 ? "lesson stays" : "lessons stay"} in place.` : "",
            ].filter(Boolean).join(" "),
          );
          reload();
          onPaidChanged?.();
        }}
        onResumeRun={async (seriesId) => {
          const result = await resumeAdminSeries(token, seriesId, { fill_now: true });
          if (readSession() !== token) return;
          setSeries((cur) => cur.map((entry) => (entry.id === seriesId ? result.series : entry)));
          setNotice(
            `Weekly run resumed${result.filled.length ? ` · ${result.filled.length} ${result.filled.length === 1 ? "lesson" : "lessons"} added` : ""}.`,
          );
          reload();
          onPaidChanged?.();
        }}
        onCancelRun={booking => { setNotice(""); setOpenNotes(current => current === booking.id ? null : current); setSelected({ id: booking.id, action: "cancel", following: true }); }}
        onCloseNotes={() => { setOpenNotes(null); setNotesAttempt(value => value + 1); }}
        onBusy={setBusy}
        onRetry={() => { setHistory(null); setAttempt(value => value + 1); }}
        onOpenLesson={booking => { setNotice(""); setOpenNotes(current => current === booking.id ? null : current); setSelected({ id: booking.id, action: "view" }); }}
        onCloseLesson={() => setSelected(null)}
        onRecordRefund={booking => { setNotice(""); setOpenNotes(current => current === booking.id ? null : current); setSelected({ id: booking.id, action: "refund" }); }}
        onPutBack={message => { if (readSession() !== token) return; setNotice(message); reload(); onPaidChanged?.(); }}
        onPaid={updated => {
          setHistory(state => state && state.bookings ? { ...state, bookings: state.bookings.map(booking => booking.id === updated.id ? { ...booking, ...updated } : booking) } : state);
          onPaidChanged?.();
        }}
      />
    </div>
  </div>;
}
