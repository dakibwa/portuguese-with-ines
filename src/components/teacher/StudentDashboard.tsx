"use client";

import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode, type RefObject, type SyntheticEvent } from "react";
import { flushSync } from "react-dom";
import { BookOpen, Brush, Check, ChevronRight, CreditCard, Pencil, UserRound } from "lucide-react";
import { PaintingWall } from "@/components/expressions/IdiomSheet";
import { LessonDetails } from "@/components/teacher/LessonDetails";
import { ProfileText } from "@/components/teacher/ProfileText";
import { StudentLessons, sharedFacts, settles } from "@/components/teacher/StudentLessons";
import { StudentNotes as NotesAbout } from "@/components/teacher/StudentNotes";
import {
  AdminApiError,
  fetchAdminSeries,
  fetchBookings,
  fetchStudentNotes,
  fetchStudentPaintings,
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
import type { KeptPainting } from "@/lib/idiom-painting";
import { useLiveSiteConfig } from "@/lib/live-config";
import { LESSON_AREA } from "@/lib/tutor";
import { dateKey, dateLabel } from "@/lib/teacher-calendar";
import { formatMoneyCents, formatSlotTime } from "@/lib/booking-api";
import { readSession } from "@/lib/auth-api";

/** The section name is a real button. Its hit area covers the values too, and
    a small pencil ends its line. */
export function FactRow({ label, labelId, edit, extra, action, children, wide, writing }: {
  label: string;
  /** For a control that names itself by the row. */
  labelId?: string;
  edit?: { field: string; label: string; disabled: boolean; onClick: (event: MouseEvent<HTMLButtonElement>) => void } | null;
  /** After the name, such as their level beside Plan. */
  extra?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  /** Takes the column's whole width where rows pair up, as a plan does. */
  wide?: boolean;
  /** Its value is a box she types straight into: the pencil says so. */
  writing?: boolean;
}) {
  return <div className={`teacher-fact${wide ? " teacher-fact--wide" : ""}`}>
    <div className="teacher-fact__head">
      {edit ? <button type="button" id={labelId} className="teacher-fact__label" data-edit={edit.field}
        aria-label={edit.label} disabled={edit.disabled} onClick={edit.onClick}>{label}</button>
        : <span className="teacher-fact__label" id={labelId}>{label}</span>}
      {extra}
      {edit || writing ? <Pencil size={13} strokeWidth={2.2} aria-hidden="true" /> : null}
    </div>
    <div className="teacher-fact__value">{children}</div>
    {action ? <div className="teacher-fact__action">{action}</div> : null}
  </div>;
}

const PLAN_LIMIT = 4000;
const motion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";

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
export function StudentDashboard({ student, token, card, facts, compact, addLesson, paymentActions, receipt, more, lessonToOpen, contact, homeworkId, homeworkRequestKey, onBusy, onPaidChanged, onBookingCount, onTaughtStats }: {
  student: AdminStudent;
  token: string;
  /** The card this is in, with its own ways out in its top row. */
  card: RefObject<HTMLElement | null>;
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
  const [paintings, setPaintings] = useState<KeptPainting[]>([]);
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
  const planDraftRef = useRef("");
  const planSavedRef = useRef("");
  const planUpdatedAtRef = useRef<string | null>(null);
  const planTimerRef = useRef<number | null>(null);
  const planSavedClearRef = useRef<number | null>(null);
  const planSavingRef = useRef(false);
  const planQueuedRef = useRef<string | null>(null);
  const planSaveRef = useRef<Promise<void>>(Promise.resolve());
  // Her words sent since the last save that was answered.
  const planSentRef = useRef<string[]>([]);
  // With homework on, the plan reads as their profile and opens to be typed in.
  const [planOpen, setPlanOpen] = useState(false);
  const [planShown, setPlanShown] = useState(!compact);
  const [planHeld, setPlanHeld] = useState(false);
  const planField = useRef<HTMLTextAreaElement>(null);
  const planCursor = useRef(0);
  const [notesRound, setNotesRound] = useState(0);
  const [busy, setBusyState] = useState(false);
  const setBusy = (value: boolean) => { setBusyState(value); onBusy?.(value); };
  const root = useRef<HTMLDivElement>(null);
  const historyRef = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(() => Date.now());
  const { homeworkOn } = useLiveSiteConfig();
  // The profile leads the page, so what is under it waits a moment for it and
  // comes in where it will stay.
  const [late, setLate] = useState(false);
  const studentId = student.id;
  const email = student.email?.trim().toLowerCase() ?? "";

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    const wait = window.setTimeout(() => setLate(true), 600);
    return () => { window.clearInterval(timer); window.clearTimeout(wait); };
  }, []);
  // A lesson's notes and its details are never open at once, so each lesson's
  // homework is on the page a single time.
  useEffect(() => {
    if (!homeworkId) return;
    setOpenNotes(homeworkId);
    setSelected(current => current?.id === homeworkId ? null : current);
  }, [homeworkId, homeworkRequestKey]);

  useEffect(() => onBookingsReloaded(() => { setLessonsRead(value => value + 1); setNotesAttempt(value => value + 1); }), []);
  const homeworkOpen = useRef(false);
  useEffect(() => { homeworkOpen.current = Boolean(openNotes || selected); });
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
      setHistory(current => homeworkOpen.current && current?.bookings && current.token === token && current.studentId === studentId && current.email === email ? current : { token, studentId, email, bookings: null, error: caught instanceof Error ? caught.message : "Lesson history couldn’t be loaded." });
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

  /** The latest of what is kept. Words of hers still to save stay, and save against what they began from. */
  const takeNotes = useCallback((result: StudentNotes) => {
    setNotes({ token, studentId, notes: result, error: "" });
    const typed = planDraftRef.current.trim();
    if (typed !== planSavedRef.current.trim() || (result.planUpdatedAt ?? "") < (planUpdatedAtRef.current ?? "")) return;
    planSavedRef.current = result.plan;
    planUpdatedAtRef.current = result.planUpdatedAt;
    if (typed === result.plan.trim()) return;
    planDraftRef.current = result.plan;
    setPlanDraft(result.plan);
  }, [token, studentId]);
  useEffect(() => {
    let active = true;
    void fetchStudentNotes(token, studentId).then(result => {
      if (active && readSession() === token) takeNotes(result);
    }).catch(caught => {
      if (!active || readSession() !== token) return;
      const error = caught instanceof Error ? caught.message : "Their notes couldn’t be loaded.";
      // Read already, they stay as they were, with anything of hers still to be kept.
      setNotes(now => now?.notes && now.token === token && now.studentId === studentId ? now : { token, studentId, notes: null, error });
    });
    return () => { active = false; };
    // Again once homework is switched on or off, which adds or takes away what she has told it.
  }, [token, studentId, notesAttempt, homeworkOn, takeNotes]);

  // Their paintings are a pleasure beside the rest: where they can't be read, there is simply no such part.
  useEffect(() => {
    let active = true;
    void fetchStudentPaintings(token, studentId)
      .then((list) => { if (active && readSession() === token) setPaintings(list); })
      .catch(() => {});
    return () => { active = false; };
  }, [token, studentId]);

  useEffect(() => {
    if (planDraft.trim() === planSavedRef.current.trim()) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [planDraft, planState]);
  const leaving = useEffectEvent(() => {
    if (planSavedClearRef.current != null) window.clearTimeout(planSavedClearRef.current);
    flushPlanSave();
  });
  useEffect(() => () => leaving(), []);

  // Hide an old student's result during the render before the next effect.
  const current = history?.token === token && history.studentId === studentId && history.email === email ? history : null;
  const currentNotes = notes?.token === token && notes.studentId === studentId ? notes : null;
  const bookings = current?.bookings ?? null;
  const selectedBooking = selected ? bookings?.find(booking => booking.id === selected.id) : undefined;
  const shared = bookings ? sharedFacts(bookings, now) : [];
  const written = currentNotes?.notes?.lessons ?? [];
  // Their page says whether homework is on; until it has loaded, the site does.
  const notesOn = currentNotes?.notes ? Boolean(currentNotes.notes.notes) : Boolean(homeworkOn);
  // Their level now: the latest lesson that has one.
  const level = written.find(lesson => lesson.level)?.level ?? null;
  const reload = () => { setAttempt(value => value + 1); setNotesAttempt(value => value + 1); };

  /** Her words over the ones they began from. Where only an answer was lost, the ones kept are hers already. */
  async function sendPlan(text: string) {
    planSentRef.current.push(text);
    try { return await saveStudentPlan(token, studentId, text, planUpdatedAtRef.current); }
    catch (caught) {
      const kept = await fetchStudentNotes(token, studentId).catch(() => null);
      if (!kept || kept.planUpdatedAt === planUpdatedAtRef.current) throw caught;
      if (planSentRef.current.includes(kept.plan)) return kept.plan === text ? kept : saveStudentPlan(token, studentId, text, kept.planUpdatedAt);
      const began = planSavedRef.current.split("\n");
      const hers = planDraftRef.current.split("\n").filter((line) => line.trim() && !began.includes(line));
      planSavedRef.current = kept.plan; planUpdatedAtRef.current = kept.planUpdatedAt; planSentRef.current = [];
      planDraftRef.current = [kept.plan, ...hers].join("\n"); setPlanDraft(planDraftRef.current);
      throw new Error("This was changed somewhere else too. Both are here now. Check them, then try again.");
    }
  }

  async function drainPlanSaves() {
    if (planSavingRef.current) return;
    planSavingRef.current = true;
    setPlanState("saving");
    setPlanError("");
    try {
      while (planQueuedRef.current !== null) {
        const nextText = planQueuedRef.current.trim();
        planQueuedRef.current = null;
        if (nextText === planSavedRef.current.trim()) continue;
        const updated = await sendPlan(nextText);
        if (readSession() !== token) return;
        planSentRef.current = [];
        planSavedRef.current = updated.plan;
        planUpdatedAtRef.current = updated.planUpdatedAt;
      }
      setPlanState("saved");
      if (planSavedClearRef.current != null) window.clearTimeout(planSavedClearRef.current);
      planSavedClearRef.current = window.setTimeout(() => {
        setPlanState((cur) => (cur === "saved" ? "idle" : cur));
      }, 3_000);
    } catch (caught) {
      setPlanState("error");
      setPlanError(caught instanceof Error ? caught.message : "This couldn’t be saved.");
      // With their page closed, there is nowhere else to say so.
      const lost = !root.current && readSession() === token && `What you wrote in ${student.name}’s ${notesOn ? "profile" : "plan"} wasn’t saved.`;
      const refused = caught instanceof AdminApiError && caught.status < 500;
      if (lost && refused) window.alert(`${lost} ${caught.message}`);
      planQueuedRef.current = lost && !refused && window.confirm(`${lost} Try again?`) ? planDraftRef.current : null;
    } finally {
      planSavingRef.current = false;
    }
    if (planQueuedRef.current !== null) await drainPlanSaves();
  }

  function queuePlanSave(value: string) {
    if (!currentNotes?.notes) return;
    if (value.trim() === planSavedRef.current.trim()) {
      setPlanState((cur) => (cur === "error" ? "idle" : cur));
      setPlanError("");
      return;
    }
    planQueuedRef.current = value;
    if (!planSavingRef.current) planSaveRef.current = drainPlanSaves();
  }

  function handlePlanChange(value: string) {
    planDraftRef.current = value;
    setPlanDraft(value);
    setPlanError("");
    if (planState === "saved" || planState === "error") setPlanState("idle");
    if (planTimerRef.current != null) window.clearTimeout(planTimerRef.current);
    planTimerRef.current = window.setTimeout(() => {
      planTimerRef.current = null;
      queuePlanSave(planDraftRef.current);
    }, 800);
  }

  function flushPlanSave() {
    if (planTimerRef.current != null) {
      window.clearTimeout(planTimerRef.current);
      planTimerRef.current = null;
    }
    queuePlanSave(planDraftRef.current);
  }

  function openPlan({ clientX, clientY }: MouseEvent) {
    // The cursor lands at the end of the line she pressed; from the keyboard, at the end of it all.
    const line = document.elementsFromPoint(clientX, clientY).find((item): item is HTMLElement => item instanceof HTMLElement && Boolean(item.dataset.end));
    planCursor.current = line ? Number(line.dataset.end) : planDraft.length;
    setPlanOpen(true);
  }
  useLayoutEffect(() => {
    if (!planOpen) return;
    planField.current?.focus({ preventScroll: true });
    planField.current?.setSelectionRange(planCursor.current, planCursor.current);
  }, [planOpen]);
  function closePlan() {
    flushPlanSave();
    // Closing moves what is below, so a press on that lands before it does.
    // (A finger has lifted already by the time the box lets go, so it is the mouse's own lift, which follows both.)
    if (document.querySelector(":active")) window.addEventListener("mouseup", () => window.setTimeout(() => setPlanOpen(false)), { once: true });
    else setPlanOpen(false);
  }
  /** Claude starts from the profile as she has it, so what she has typed is saved first. */
  async function profileReady() {
    flushPlanSave();
    await planSaveRef.current;
    if (planDraftRef.current.trim() !== planSavedRef.current.trim()) throw new Error("Your changes to the profile aren’t saved yet. Try those again first.");
    return planUpdatedAtRef.current;
  }
  function showProfile() {
    flushSync(() => setPlanOpen(false));
    const label = root.current?.querySelector<HTMLElement>('[data-edit="plan"]');
    label?.focus({ preventScroll: true });
    label?.closest(".teacher-fact")?.scrollIntoView({ block: "nearest", behavior: motion() });
  }

  const planStatusNode = planState === "saving" ? (
    <span className="teacher-plan__status" role="status">Saving…</span>
  ) : planState === "saved" ? (
    <span className="teacher-plan__status is-saved" role="status"><Check size={12} aria-hidden="true" />Saved</span>
  ) : planState === "error" ? (
    <button className="teacher-quiet" onClick={() => queuePlanSave(planDraft)} type="button">Try again</button>
  ) : null;

  const planHint = "What they’re working towards, what you’ve covered, what comes next";
  const planRow = currentNotes?.notes ? <FactRow label={notesOn ? "Profile" : "Plan"} wide
    action={planStatusNode}
    edit={notesOn && !planOpen ? { field: "plan", label: `Change ${student.name}’s profile`, disabled: busy || planHeld, onClick: openPlan } : null}
    extra={level ? <span className="teacher-notes__level">{level}</span> : null}
    writing={notesOn && planOpen}>
    {notesOn && !planOpen ? planDraft.trim() ? <ProfileText text={planDraft} /> : <span className="teacher-fact__empty">{planHint}</span> : <textarea
      aria-label={`${student.name}’s ${notesOn ? "profile" : "plan"}`}
      className="teacher-plan__field"
      disabled={busy}
      maxLength={PLAN_LIMIT}
      onBlur={notesOn ? closePlan : flushPlanSave}
      onChange={(event) => handlePlanChange(event.target.value)}
      onKeyDown={(event) => {
        if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
          event.preventDefault();
          flushPlanSave();
        }
        if (notesOn && event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          flushPlanSave();
          showProfile();
        }
      }}
      placeholder={planHint}
      ref={planField}
      rows={3}
      value={planDraft}
    />}
    {planError ? <p className="teacher-inline-error" role="alert">{planError}</p>
      : planDraft.length >= PLAN_LIMIT && (planOpen || !notesOn) ? <p className="teacher-inline-error" role="alert">{notesOn ? "That’s as much as the profile holds. Put the rest in a note." : "That’s as much as the plan holds."}</p> : null}
  </FactRow> : currentNotes?.error ? <FactRow label={notesOn ? "Profile" : "Plan"} wide action={<button className="button button--outline button--small" type="button" onClick={() => setNotesAttempt(value => value + 1)}>Try again</button>}>
    <span className="teacher-fact__empty" role="alert">{currentNotes.error}</span>
  </FactRow> : null;

  const aboutThem = currentNotes?.notes?.notes ? <NotesAbout
    disabled={busy}
    key={notesRound}
    name={student.name.trim().split(/\s+/)[0]}
    onBusy={setBusy}
    onForget={() => setNotesRound(value => value + 1)}
    onHold={setPlanHeld}
    onRecord={takeNotes}
    onRewritten={showProfile}
    page={card}
    profileReady={profileReady}
    record={currentNotes.notes}
    studentId={studentId}
    token={token}
  /> : null;

  // Keep newly revealed controls above the fixed phone navigation.
  function revealSection({ currentTarget }: SyntheticEvent<HTMLDetailsElement>) {
    if (!compact || !currentTarget.open) return;
    currentTarget.scrollIntoView({ block: "nearest", behavior: motion() });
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
  return <div className={`teacher-dashboard${notesOn ? " teacher-dashboard--notes" : ""}`} ref={root}>
    {count > 0 && <section className="profile-balance" aria-label="Outstanding payments">
      <div><strong>{total === null ? `${count} ${count === 1 ? "payment" : "payments"}` : formatMoneyCents(total)}</strong> to check
        <p>{dates.length > 0 && dates.length <= 3 && `${dates.map(short).join(" & ")} · `}
          {count} direct payment{count === 1 ? "" : "s"}</p>
      </div>
      <details>
        <summary className="button button--blue button--compact">Review payments <ChevronRight aria-hidden="true" size={17} /></summary>
        {direct.map((lesson) => <button className="profile-line" data-homework-exit key={lesson.id} disabled={busy} type="button" onClick={() => inspect(lesson.id)}>
          {short(lesson.starts_at)} · {formatSlotTime(lesson.starts_at)} · Direct payment {lesson.amount_cents != null && formatMoneyCents(lesson.amount_cents)}
          <ChevronRight size={16} />
        </button>)}
        {paymentActions}
      </details>
    </section>}
    <div className={`teacher-dashboard__about${!compact && notesOn && !currentNotes && !late ? " is-coming" : ""}`}>
      {compact && <>
        <div className="profile-tools"><span className="teacher-history__legend">Next lesson</span>{addLesson}</div>
        {next && day ? <button type="button" className="profile-line profile-next" data-homework-exit disabled={busy} onClick={() => inspect(next.id)}>
          <span>{dateLabel(day, { month: "short" })}<b>{Number(day.slice(-2))}</b></span>
          <span><b>{day === dateKey(new Date(now)) ? "Today" : dateLabel(day, { weekday: "long" })} · {formatSlotTime(next.starts_at)}</b>
          {next.location === "porto" ? LESSON_AREA : "Online"} · {Math.round((Date.parse(next.ends_at) - Date.parse(next.starts_at)) / 60000)} mins</span>
          <ChevronRight size={16} />
        </button> : <p>{bookings ? "No upcoming lessons" : current?.error || "Checking lessons…"}</p>}
      </>}
      {/* One place in both layouts, so turning a tablet keeps a recording going. */}
      {(compact || notesOn) && <details className="profile-section" open={!compact || planShown}
        onToggle={(event) => { setPlanShown(event.currentTarget.open); revealSection(event); }}>
        <summary className="profile-line"><BookOpen size={17} />{notesOn ? "Profile & notes" : "Teaching plan & notes"}<ChevronRight size={16} /></summary>
        <div className="teacher-facts">{planRow}{aboutThem}</div>
        {compact && written.filter((lesson) => lesson.notes).slice(0, 3).map((lesson) => <p key={lesson.bookingId}><b>{short(lesson.lessonAt)}</b> · {lesson.notes}</p>)}
      </details>}
      {compact && receipt}
      <details className="profile-section" onToggle={revealSection} open={!compact}>
        <summary className="profile-line"><CreditCard size={17} />Prices &amp; payment<ChevronRight size={16} /></summary>
      <div className="teacher-facts">
        {facts}
        {shared.length ? <FactRow label="Every lesson">
          <ul className="booking-payment-facts teacher-fact__dabs">{shared.map(fact => <li key={fact}>{fact}</li>)}</ul>
        </FactRow> : null}
        {!compact && !notesOn && planRow}
      </div>
      </details>
      {compact && contact && <details className="profile-section" onToggle={revealSection}>
        <summary className="profile-line"><UserRound size={17} />Contact details<ChevronRight size={16} /></summary>
        {contact}
      </details>}
      {paintings.length > 0 && (compact ? <details className="profile-section" onToggle={revealSection}>
        <summary className="profile-line"><Brush size={17} />Paintings<ChevronRight size={16} /></summary>
        <PaintingWall paintings={paintings} />
      </details> : <FactRow label="Paintings" wide><PaintingWall paintings={paintings} /></FactRow>)}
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
            // It is something new to organise.
            setNotesAttempt(value => value + 1);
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
        homeworkAsked={homeworkRequestKey}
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
