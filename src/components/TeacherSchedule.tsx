"use client";

import { IN_PERSON, TUTOR_NAME } from "@/lib/tutor";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, Check, CheckCircle2, ChevronDown, X } from "lucide-react";
import { WeeklyTimetable, type HoursMode } from "@/components/teacher/WeeklyTimetable";
import { PutBackButton } from "@/components/teacher/PutBack";
import type { StudentOpenRequest } from "@/components/teacher/StudentList";
import { NextLesson } from "@/components/teacher/NextLesson";
import { NeedsYou } from "@/components/teacher/NeedsYou";
import { MonthLabel, TeacherPager } from "@/components/teacher/TeacherPager";
import { BookedLessonCard } from "@/components/teacher/BookedLessonCard";
import { TeacherTabs, type TeacherTab } from "@/components/teacher/TeacherTabs";
import { ScheduleLoading, WeekLoading } from "@/components/teacher/ScheduleLoading";
import { deferred } from "@/lib/deferred";
import {
  AdminApiError,
  changeLesson,
  dismissNeedsYou,
  fetchBookings,
  fetchGoogleMeetConnection,
  fetchSchedule,
  fetchStretches,
  fetchStudents,
  fetchWaitlist,
  rescheduleBookingAs,
  saveDayOff,
  saveRules,
  saveOnlineOnlyPeriods,
  sendStudentWelcome,
  waiveBooking,
  type AdminBooking,
  type AdminStretch,
  type AdminStudent,
  type AdminWaitlistEntry,
  type AvailabilityException,
  type OnlineOnlyPeriod,
  type GoogleMeetConnection,
  type PaymentReview,
  type WeeklyRule,
} from "@/lib/admin-api";
import { clearSession, fetchMe, readSession, subscribeToSession, type Student } from "@/lib/auth-api";
import { forgetAvailability, formatSlotTime, portoTimeToUtc } from "@/lib/booking-api";
import { BOOKING_CONFIGURED } from "@/lib/config";
import { useKeptPlace } from "@/lib/keep-place";
import { mayOpenStudent } from "@/lib/leave-guard";
import { useLiveSiteConfig } from "@/lib/live-config";
import { SITE_BASE_PATH } from "@/lib/paths";
import {
  ALL_DAY,
  bookingSegments,
  bookingsAffectedByHours,
  dateBlocks,
  dateExtras,
  dateKey,
  daysOff,
  hoursFromRules,
  chooseHours,
  hoursProblem,
  minuteLabel,
  mondayOf,
  needsYou,
  onlineOnlyHours,
  studentWorkspace,
  serialiseHours,
  setOnlineOnlyHours,
  shiftDate,
  spanLabel,
  withDayChanges,
  type HoursBlock,
  type HoursChoice,
  type Span,
  type TeachingWindow,
  type WeekHours,
  shortDateLabel,
} from "@/lib/teacher-calendar";

// The timetable opens first. Fetch non-initial tabs, dialogs and sign-in only when needed.
const { Component: AuthPanel } = deferred(() => import("@/components/AuthPanel").then((module) => module.AuthPanel), { waiting: "Loading…" });
const { Component: LessonDetails, load: loadLessonDetails } = deferred(() => import("@/components/teacher/LessonDetails").then((module) => module.LessonDetails));
const { Component: QuickAddLesson, load: loadQuickAddLesson } = deferred(() => import("@/components/teacher/QuickAddLesson").then((module) => module.QuickAddLesson));
const { Component: AddStudentDialog, load: loadAddStudentDialog } = deferred(() => import("@/components/teacher/AddStudentDialog").then((module) => module.AddStudentDialog));
const { Component: TimeAhead, load: loadTimeAhead } = deferred(() => import("@/components/teacher/TimeAhead").then((module) => module.TimeAhead));
const { Component: StudentList, load: loadStudentList } = deferred(() => import("@/components/teacher/StudentList").then((module) => module.StudentList), { waiting: "Loading…" });
const { Component: TeacherSettings, load: loadTeacherSettings } = deferred(() => import("@/components/teacher/TeacherSettings").then((module) => module.TeacherSettings), { waiting: "Loading…" });
const { Component: TeacherAccountProfile, load: loadTeacherAccountProfile } = deferred(() => import("@/components/teacher/TeacherAccountProfile").then((module) => module.TeacherAccountProfile), { waiting: "Loading…" });
const { Component: TeacherMeetConnection, load: loadTeacherMeetConnection } = deferred(() => import("@/components/teacher/TeacherMeetConnection").then((module) => module.TeacherMeetConnection), { waiting: "Loading…" });
const { Component: ReceiptsTab, load: loadReceiptsTab } = deferred(() => import("@/components/teacher/ReceiptsTab").then((module) => module.ReceiptsTab), { waiting: "Loading…" });
const { Component: ExpressionsTab, load: loadExpressionsTab } = deferred(() => import("@/components/teacher/ExpressionsTab").then((module) => module.ExpressionsTab), { waiting: "Loading…" });

const emptyWeek = hoursFromRules([]);

/** A date's time off and extra hours as last chosen, until the Worker confirms them. */
type DayChange = { dayOff?: boolean; blocks?: Span[]; extra?: Span[]; version: number };

/** 5-second undo entry after an auto-saved Edit hours change (This week or Every week). */
type HoursUndo = { id: number; label: string; undo: () => void };

/** Inline undo entry after dragging a lesson on Timetable to a new slot. */
type MoveUndo = { bookingId: string; studentName: string; previousStartAt: string; useReschedule: boolean; status: string; refused?: string };


function settingsRequested() {
  const params = new URL(window.location.href).searchParams;
  const tab = params.get("tab");
  return params.has("emailToken") || tab === "profile" || tab === "settings" || ["connected", "cancelled", "error"].includes(params.get("meet") ?? "");
}

export function TeacherSchedule() {
  useKeptPlace();
  // Read once as her page opens, so what is switched on is known before a student is.
  useLiveSiteConfig();
  const [token, setToken] = useState("");
  const [me, setMe] = useState<Student | null>(null);
  const [checking, setChecking] = useState(true);
  const [authError, setAuthError] = useState("");
  const [authAttempt, setAuthAttempt] = useState(0);
  const [now, setNow] = useState(() => new Date());
  const today = dateKey(now);
  const [weekStart, setWeekStart] = useState(() => mondayOf(today));
  const [mobileDay, setMobileDay] = useState(
    () => (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7,
  );
  const [dayControlHost, setDayControlHost] = useState<HTMLDivElement | null>(null);
  const [exactHost, setExactHost] = useState<HTMLDivElement | null>(null);
  const [activeTab, setActiveTab] = useState<TeacherTab>("week");
  const [moreTabs, setMoreTabs] = useState(false);
  const [studentsMounted, setStudentsMounted] = useState(false);
  const [settingsMounted, setSettingsMounted] = useState(false);
  useEffect(() => {
    if (activeTab === "students") setStudentsMounted(true);
    else if (activeTab === "settings") setSettingsMounted(true);
  }, [activeTab]);
  const warmDialogs = useCallback(() => {
    void loadLessonDetails().catch(() => {});
    void loadQuickAddLesson().catch(() => {});
    void loadAddStudentDialog().catch(() => {});
  }, []);
  const [expressionEditing, setExpressionEditing] = useState(false);
  const revealExpressionDraft = useCallback(() => setActiveTab("expressions"), []);
  const [hoursMode, setHoursMode] = useState<HoursMode>(null);
  const activeHoursMode: HoursMode = activeTab === "week" ? hoursMode : null;
  const editingWeekly = activeHoursMode === "weekly";
  const editingHours = activeHoursMode !== null;
  // Non-modal desktop right-hand inspector panel (>= 1040px) coordinates with
  // NextLesson & NeedsYou so opening a lesson never shifts the Timetable grid.
  const [isDesktopRail, setIsDesktopRail] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1040px)");
    const sync = () => setIsDesktopRail(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  const warmTab = useCallback((tab: TeacherTab) => {
    if (tab === "students") void loadStudentList().catch(() => {});
    else if (tab === "receipts") void loadReceiptsTab().catch(() => {});
    else if (tab === "expressions") void loadExpressionsTab().catch(() => {});
    else if (tab === "settings") {
      void loadTeacherSettings().catch(() => {});
      void loadTeacherAccountProfile().catch(() => {});
      void loadTeacherMeetConnection().catch(() => {});
    }
  }, []);
  // Her Google Meet connection, read in Profile and listed in Needs you when it needs her.
  const [meet, setMeet] = useState<GoogleMeetConnection | null>(null);
  const [savedHours, setSavedHours] = useState<WeekHours>(emptyWeek);
  const [draftHours, setDraftHours] = useState<WeekHours>(emptyWeek);
  const [weeklySessionBaseline, setWeeklySessionBaseline] = useState<WeekHours | null>(null);
  const savedHoursRef = useRef<WeekHours>(emptyWeek);
  const draftHoursRef = useRef<WeekHours>(emptyWeek);
  const wantedHours = useRef<{ hours: WeekHours; undoTo?: WeekHours; note?: string } | null>(null);
  const sendingHours = useRef(false);
  const hoursSaveTimer = useRef<number | null>(null);
  const undoHoursBeforeBatch = useRef<WeekHours | null>(null);
  const [hoursUndo, setHoursUndo] = useState<HoursUndo | null>(null);
  const hoursUndoTimer = useRef<number | null>(null);
  const hoursUndoSeq = useRef(0);
  const [movingLesson, setMovingLesson] = useState(false);
  const [moveUndo, setMoveUndo] = useState<MoveUndo | null>(null);
  const [quickAdd, setQuickAdd] = useState<{ date: string; minute: number; key: number } | null>(null);
  const [exceptions, setExceptions] = useState<AvailabilityException[]>([]);
  const [stretches, setStretches] = useState<AdminStretch[]>([]);
  const [waitlist, setWaitlist] = useState<AdminWaitlistEntry[]>([]);
  const [waivingId, setWaivingId] = useState("");
  // Online only as last chosen; the refs hold what the Worker has confirmed
  // and the latest choice still to send (see sendOnlineOnly).
  const [onlineOnlyPeriods, setOnlineOnlyPeriods] = useState<OnlineOnlyPeriod[]>([]);
  const savedPeriods = useRef<OnlineOnlyPeriod[]>([]);
  const wantedPeriods = useRef<OnlineOnlyPeriod[] | null>(null);
  const onlineRevision = useRef("0");
  const onlineSubject = useRef("");
  const sendingOnline = useRef(false);
  const [savingOnline, setSavingOnline] = useState(false);
  const [dayChanges, setDayChanges] = useState<Map<string, DayChange>>(
    () => new Map(),
  );
  const [savingDays, setSavingDays] = useState(false);
  const [dayNote, setDayNote] = useState<{ error: boolean; text: string }>();
  const [interval, setIntervalMinutes] = useState(30);
  const [bookings, setBookings] = useState<AdminBooking[]>([]);
  // Lessons students cancelled: the timetable drops them, Needs you says so for three days.
  const [studentCancellations, setStudentCancellations] = useState<AdminBooking[]>([]);
  const [selectedBooking, setSelectedBooking] = useState<AdminBooking | null>(
    null,
  );
  const [addingStudent, setAddingStudent] = useState(false);
  const [studentRequest, setStudentRequest] = useState<StudentOpenRequest | null>(null);
  const openStudent = (student: AdminStudent, panel: StudentOpenRequest["panel"], lessonId?: string, openDetails = false) => {
    const free = mayOpenStudent(student.id, panel === "history");
    if (free) setStudentRequest({ studentId: student.id, panel, lessonToOpen: lessonId ? { id: lessonId } : undefined, openDetails, key: Date.now() });
    // Kept from going, she stays with the lesson whose homework she is writing, or is taken to what is still to be sent or saved on a student's page.
    if (free || activeTab !== "week" || !selectedBooking) setActiveTab("students");
    return free;
  };
  // Her students, read once with the page and again after each lesson she
  // adds: the form suggests them and Your students lists them.
  const [students, setStudents] = useState<{ list: AdminStudent[]; cardsAccepted: boolean } | null>(null);
  const openStudentById = (studentId: string, panel: StudentOpenRequest["panel"] = "history") => {
    const found = students?.list.find((entry) => entry.id === studentId);
    if (found && openStudent(found, panel)) setSelectedBooking(null);
  };
  const [studentsError, setStudentsError] = useState("");
  // Notices she has dismissed, kept by the Worker for all her devices; one
  // still being saved is gone already, and comes back if the save fails.
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [dismissing, setDismissing] = useState<string[]>([]);
  const hiddenNotices = useMemo(() => new Set([...dismissed, ...dismissing]), [dismissed, dismissing]);
  // A student chosen from her list, put straight into the add-a-lesson form.
  const [paymentReview, setPaymentReview] = useState<PaymentReview[]>([]);
  // The student whose welcome she has just pressed, while it is sending.
  const [welcoming, setWelcoming] = useState("");
  const [initialised, setInitialised] = useState(false);
  const [scheduleError, setScheduleError] = useState("");
  const [scheduleAttempt, setScheduleAttempt] = useState(0);
  const [bookingsLoading, setBookingsLoading] = useState(true);
  // Once a week has shown, turning to another keeps the timetable in place
  // while that week's lessons arrive, rather than blanking it to a loading
  // note between weeks (12 October 2026: the arrows' slide had nothing to
  // slide).
  const [bookingsShown, setBookingsShown] = useState(false);
  const [bookingsError, setBookingsError] = useState("");
  const [savingHours, setSavingHours] = useState(false);
  const [accountBusy, setAccountBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  // The lesson she has just cancelled, offered back beside the line that says
  // so, and only while that line is the one shown.
  const [putBack, setPutBack] = useState<{ id: string; firstName: string; status: string; refused?: string } | null>(null);
  const bookingRequest = useRef(0);
  const studentRequestGeneration = useRef(0);
  const calendarTitleRef = useRef<HTMLHeadingElement>(null);
  const accountGeneration = useRef(0);
  // Verified email changes renew this same account without discarding its drafts.
  const renewedSession = useRef("");
  const dayChangesRef = useRef(dayChanges);
  const dayVersion = useRef(0);
  const sendingDays = useRef(false);
  useEffect(() => () => {
    accountGeneration.current += 1;
    bookingRequest.current += 1;
    studentRequestGeneration.current += 1;
    if (hoursSaveTimer.current != null) window.clearTimeout(hoursSaveTimer.current);
    if (hoursUndoTimer.current != null) window.clearTimeout(hoursUndoTimer.current);
  }, []);
  const shownExceptions = useMemo(
    () => withDayChanges(exceptions, dayChanges),
    [exceptions, dayChanges],
  );
  const hoursDirty = serialiseHours(savedHours) !== serialiseHours(draftHours);
  const invalidHours = hoursProblem(draftHours);
  // Show clash warning whenever newly edited weekly hours drop a booked future
  // lesson (comparing against baseline captured when entering Every week mode,
  // so warnings remain visible right after auto-save too).
  const clashBaseline = weeklySessionBaseline ?? savedHours;
  const affectedLessons = useMemo(
    () =>
      editingWeekly && serialiseHours(clashBaseline) !== serialiseHours(draftHours)
        ? bookingsAffectedByHours(bookings, clashBaseline, draftHours, now)
        : [],
    [editingWeekly, clashBaseline, bookings, draftHours, now],
  );
  const needs = useMemo(
    () => needsYou({ now, meet, payments: paymentReview, students: students?.list ?? [], lessons: bookings, cancellations: studentCancellations, dismissed: hiddenNotices }),
    [now, meet, paymentReview, students, bookings, studentCancellations, hiddenNotices],
  );

  const studentWork = useMemo(
    () => studentWorkspace(students?.list ?? [], needs, Boolean(students?.cardsAccepted), [...bookings, ...studentCancellations]),
    [students, needs, bookings, studentCancellations],
  );

  const resetAccount = useCallback(() => {
    accountGeneration.current += 1;
    bookingRequest.current += 1;
    studentRequestGeneration.current += 1;
    setToken("");
    setMe(null);
    setInitialised(false);
    setActiveTab("week");
    setStudentsMounted(false);
    setSettingsMounted(false);
    setExpressionEditing(false);
    setHoursMode(null);
    setQuickAdd(null);
    setMoveUndo(null);
    setMovingLesson(false);
    setHoursUndo(null);
    if (hoursSaveTimer.current != null) { window.clearTimeout(hoursSaveTimer.current); hoursSaveTimer.current = null; }
    if (hoursUndoTimer.current != null) { window.clearTimeout(hoursUndoTimer.current); hoursUndoTimer.current = null; }
    wantedHours.current = null;
    sendingHours.current = false;
    setWeeklySessionBaseline(null);
    undoHoursBeforeBatch.current = null;
    setMeet(null);
    setSelectedBooking(null);
    setAddingStudent(false);
    setStudentRequest(null);
    setStudents(null);
    setStudentsError("");
    setDismissed([]);
    setDismissing([]);
    setBookings([]);
    setStudentCancellations([]);
    setWelcoming("");
    setPaymentReview([]);
    setSavedHours(emptyWeek);
    setDraftHours(emptyWeek);
    savedHoursRef.current = emptyWeek;
    draftHoursRef.current = emptyWeek;
    setExceptions([]);
    setStretches([]);
    setWaitlist([]);
    setWaivingId("");
    setOnlineOnlyPeriods([]);
    savedPeriods.current = [];
    wantedPeriods.current = null;
    onlineRevision.current = "0";
    sendingOnline.current = false;
    setSavingOnline(false);
    dayChangesRef.current = new Map();
    setDayChanges(new Map());
    sendingDays.current = false;
    setSavingDays(false);
    setSavingHours(false);
    setAccountBusy(false);
    renewedSession.current = "";
    setDayNote(undefined);
    setAuthError("");
    setStatus("");
    setError("");
  }, []);

  useEffect(() => {
    let session = readSession();
    return subscribeToSession((event) => {
      const current = readSession();
      if (current === session) return;
      const previous = session;
      session = current;
      if (current && event instanceof CustomEvent && event.detail?.previousSession === previous && event.detail?.studentId === me?.id) {
        renewedSession.current = current;
        setToken(current);
        return;
      }
      resetAccount();
      setAuthAttempt(value => value + 1);
    });
  }, [resetAccount, me?.id]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (settingsRequested()) setActiveTab("settings");
    else if (new URL(window.location.href).searchParams.get("tab") === "expressions") setActiveTab("expressions");
  }, []);

  // Her "Homework to review" email links to /schedule/?student=…&homework=…:
  // once she is signed in, open that student's lesson at its homework.
  useEffect(() => {
    if (!token) return;
    const url = new URL(window.location.href);
    const studentId = url.searchParams.get("student");
    const homeworkId = url.searchParams.get("homework");
    if (!studentId || !homeworkId) return;
    setStudentRequest({ studentId, panel: "history", homeworkId, homeworkRequestKey: 1, key: Date.now() });
    setActiveTab("students");
    url.searchParams.delete("student");
    url.searchParams.delete("homework");
    window.history.replaceState({}, "", `${url.pathname}${url.search}`);
  }, [token]);

  useEffect(() => {
    let active = true;
    const session = readSession();
    if (!session) {
      setChecking(false);
      return;
    }
    setChecking(true);
    setAuthError("");
    fetchMe(session)
      .then((data) => {
        if (!active || readSession() !== session) return;
        setMe(data?.student ?? null);
        if (data?.student.role === "teacher") {
          setToken(session);
          if (settingsRequested()) setActiveTab("settings");
        }
      })
      .catch(() => {
        if (active)
          setAuthError("We couldn’t check your account. Please try again.");
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [authAttempt]);

  // Her week and each date's rows exactly as last read, or as last saved from
  // here. Every save names them, so the Worker can refuse one made over a
  // change from another device that this page has not seen.
  const rulesRead = useRef<WeeklyRule[]>([]);
  const exceptionsRead = useRef<AvailabilityException[]>([]);
  const showSchedule = useCallback((schedule: Awaited<ReturnType<typeof fetchSchedule>>) => {
    const hours = hoursFromRules(schedule.rules);
    rulesRead.current = schedule.rules.map((rule) => ({ weekday: rule.weekday, startMinute: rule.start_minute, lastStartMinute: rule.last_start_minute }));
    exceptionsRead.current = schedule.exceptions;
    savedHoursRef.current = hours;
    draftHoursRef.current = hours;
    setSavedHours(hours);
    setDraftHours(hours);
    setExceptions(schedule.exceptions);
    savedPeriods.current = schedule.settings?.onlineOnlyPeriods ?? [];
    wantedPeriods.current = null;
    onlineRevision.current = schedule.settings?.onlineOnlyRevision ?? "0";
    setOnlineOnlyPeriods(savedPeriods.current);
    setIntervalMinutes(schedule.settings?.slotIntervalMinutes ?? 30);
  }, []);

  useEffect(() => {
    if (!token || renewedSession.current === token) return;
    let active = true;
    setScheduleError("");
    fetchSchedule(token)
      .then((schedule) => {
        if (!active || readSession() !== token) return;
        showSchedule(schedule);
        setInitialised(true);
      })
      .catch((caught) => {
        if (active)
          setScheduleError(
            caught instanceof Error
              ? caught.message
              : "Your weekly hours couldn’t be loaded.",
          );
      });
    return () => {
      active = false;
    };
  }, [token, scheduleAttempt, showSchedule]);

  // Her hours and time off as another device may have left them. A save sends
  // the whole week, or a date's whole set, as this page holds it, so a page
  // that read them this morning would put back hours she has since closed on
  // her phone. Never over anything she has not saved, or is saving, here; a
  // read that fails is left for the next return.
  const scheduleUnsaved = useRef(false);
  useEffect(() => {
    scheduleUnsaved.current = hoursDirty || dayChanges.size > 0 || savingOnline || savingHours || savingDays;
  }, [hoursDirty, dayChanges.size, savingOnline, savingHours, savingDays]);
  const refreshSchedule = useCallback(async () => {
    if (!token || readSession() !== token || scheduleUnsaved.current) return;
    try {
      const schedule = await fetchSchedule(token);
      if (readSession() === token && !scheduleUnsaved.current) showSchedule(schedule);
    } catch {
      // Nothing to say: what she sees is what she had.
    }
  }, [token, showSchedule]);

  const reloadStudents = useCallback(async () => {
    if (!token || readSession() !== token) return;
    const request = ++studentRequestGeneration.current;
    try {
      const data = await fetchStudents(token);
      if (readSession() !== token || request !== studentRequestGeneration.current) return;
      setStudents({ list: data.students, cardsAccepted: Boolean(data.cardsAccepted) });
      // Never undone, so a read that left before a dismissal landed cannot bring it back.
      setDismissed(current => [...new Set([...current, ...(data.dismissed ?? [])])]);
      setStudentsError("");
    } catch (caught) {
      if (readSession() === token && request === studentRequestGeneration.current) setStudentsError(caught instanceof Error ? caught.message : "Your students couldn’t be loaded.");
    }
  }, [token]);
  useEffect(() => {
    void reloadStudents();
    const returned = () => { void reloadStudents(); };
    window.addEventListener("homework-returned", returned);
    return () => window.removeEventListener("homework-returned", returned);
  }, [reloadStudents]);

  // Read Meet connection status quietly for NeedsYou without eagerly mounting Settings.
  useEffect(() => {
    if (!token || readSession() !== token) return;
    let active = true;
    fetchGoogleMeetConnection(token)
      .then((connection) => {
        if (active && readSession() === token) setMeet(connection);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [token]);

  // A quiet read is a background refresh: if it fails, the lessons already on
  // screen stay, rather than giving way to an error she did not ask for.
  // From the day before the shown week, or yesterday, whichever is earlier, to
  // include an overnight lesson that began before it. Everything after it comes
  // too, so paging between weeks ahead asks again only when this date moves.
  const bookingsFrom = [shiftDate(weekStart, -1), shiftDate(today, -1)].sort()[0];
  const reloadBookings = useCallback(async (quiet = false) => {
    if (!token || readSession() !== token) return;
    const request = ++bookingRequest.current;
    if (!quiet) {
      setBookingsLoading(true);
      setBookingsError("");
    }
    try {
      const result = await fetchBookings(token, portoTimeToUtc(bookingsFrom, "00:00"));
      if (request !== bookingRequest.current) return;
      setBookings(
        result.bookings.filter((booking) => booking.status === "confirmed"),
      );
      setStudentCancellations(
        result.bookings.filter((booking) => booking.status === "cancelled" && booking.cancelled_by === "student"),
      );
      setBookingsShown(true);
      void loadTimeAhead().catch(() => {});
      setBookingsError("");
      setPaymentReview(result.manualPaymentReconciliation ?? []);
    } catch (caught) {
      if (request === bookingRequest.current && !quiet)
        setBookingsError(
          caught instanceof Error
            ? caught.message
            : "The lessons for this week couldn’t be loaded.",
        );
    } finally {
      if (request === bookingRequest.current) setBookingsLoading(false);
    }
  }, [token, bookingsFrom]);

  useEffect(() => {
    void reloadBookings();
  }, [reloadBookings]);

  // Nothing polls, so a laptop left open all afternoon would never hear of a
  // change or cancellation. Coming back after five minutes or more reads again.
  const hiddenAt = useRef(0);
  useEffect(() => {
    const returned = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt.current = Date.now();
        return;
      }
      const away = hiddenAt.current ? Date.now() - hiddenAt.current : 0;
      hiddenAt.current = 0;
      if (away < 5 * 60_000) return;
      setNow(new Date());
      void reloadBookings(true);
      void reloadStudents();
      void refreshSchedule();
    };
    document.addEventListener("visibilitychange", returned);
    return () => document.removeEventListener("visibilitychange", returned);
  }, [reloadBookings, reloadStudents, refreshSchedule]);

  const reloadStretchesAndWaitlist = useCallback(async () => {
    if (!token || readSession() !== token) return;
    void fetchStretches(token)
      .then((list) => { if (readSession() === token) setStretches(list); })
      .catch(() => { /* Older/mock Worker stays empty cleanly. */ });
    void fetchWaitlist(token)
      .then((entries) => { if (readSession() === token) setWaitlist(entries); })
      .catch(() => { /* Older/mock Worker stays empty cleanly. */ });
  }, [token]);

  useEffect(() => {
    void reloadStretchesAndWaitlist();
  }, [reloadStretchesAndWaitlist]);

  /** NeedsYou asks for confirmation with the student and charge in view. */
  async function waiveDeclinedCharge(bookingId: string, part: "lesson" | "fee") {
    if (waivingId || !token) return;
    const key = `${bookingId}:${part}`;
    setWaivingId(key);
    setError("");
    setStatus("");
    try {
      await waiveBooking(token, bookingId, part);
      if (readSession() !== token) return;
      setStatus(part === "fee" ? "Late change fee waived." : "Unpaid lesson balance waived.");
      void reloadBookings(true);
      void reloadStudents();
    } catch (caught) {
      if (readSession() === token) {
        setError(caught instanceof Error ? caught.message : "That charge couldn’t be waived.");
      }
    } finally {
      if (readSession() === token) setWaivingId("");
    }
  }

  /** A notice that only tells her something, gone at once; a failed save puts it back and says so. */
  async function dismissNotice(key: string) {
    const account = accountGeneration.current;
    setDismissing(keys => [...keys, key]);
    setError("");
    setStatus("");
    try {
      const data = await dismissNeedsYou(token, key);
      if (account === accountGeneration.current) setDismissed(current => [...new Set([...current, ...data.dismissed])]);
    } catch {
      if (account === accountGeneration.current) setError("That notice couldn’t be dismissed, so it’s back. Please try again.");
    } finally {
      if (account === accountGeneration.current) setDismissing(keys => keys.filter(entry => entry !== key));
    }
  }

  /** Initial welcomes are guarded; a requested reminder sends a fresh link. */
  async function sendWelcome(student: AdminStudent, again = false) {
    if (welcoming || !student.email || student.email.startsWith("no-email:")) return false;
    let sent = false;
    const account = accountGeneration.current;
    setWelcoming(student.id);
    setError("");
    setStatus("");
    try {
      await sendStudentWelcome(token, student.id, again ? undefined : { onlyIfWaiting: true });
      if (account !== accountGeneration.current) return false;
      sent = true;
      setStatus(`${again ? "Link" : "Welcome"} sent to ${student.name.trim().split(/\s+/)[0]}.`);
    } catch (caught) {
      if (account !== accountGeneration.current) return false;
      setError(caught instanceof Error ? caught.message : "The welcome couldn’t be sent.");
    } finally {
      if (account === accountGeneration.current) setWelcoming("");
    }
    // Either way the list reads afresh, so a welcome another device sent leaves too.
    void reloadStudents();
    if (activeTab === "week") calendarTitleRef.current?.focus({ preventScroll: true });
    return sent;
  }

  useEffect(() => {
    const dirty = hoursDirty || dayChanges.size > 0 || savingOnline;
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hoursDirty, dayChanges, savingOnline]);

  function clearHoursUndo() {
    if (hoursUndoTimer.current != null) {
      window.clearTimeout(hoursUndoTimer.current);
      hoursUndoTimer.current = null;
    }
    setHoursUndo(null);
  }

  function registerHoursUndo(label: string, undo: () => void) {
    if (hoursUndoTimer.current != null) window.clearTimeout(hoursUndoTimer.current);
    const id = ++hoursUndoSeq.current;
    setHoursUndo({ id, label, undo });
    hoursUndoTimer.current = window.setTimeout(() => {
      setHoursUndo((current) => (current?.id === id ? null : current));
      hoursUndoTimer.current = null;
    }, 5_000);
  }

  /** Coalescing auto-save queue for Every week hours so quick drags never race. */
  async function sendWeeklyHours() {
    if (sendingHours.current) return;
    const account = accountGeneration.current;
    sendingHours.current = true;
    setSavingHours(true);
    try {
      while (wantedHours.current) {
        if (account !== accountGeneration.current) return;
        const job = wantedHours.current;
        wantedHours.current = null;
        const rules = Object.entries(job.hours).flatMap(([day, windows]) =>
          windows.map((window) => ({
            weekday: Number(day),
            startMinute: window.start,
            lastStartMinute: window.end,
          })),
        );
        try {
          await saveRules(token, rules, rulesRead.current);
          if (account !== accountGeneration.current || readSession() !== token) return;
          rulesRead.current = rules;
          const previousSaved = savedHoursRef.current;
          savedHoursRef.current = job.hours;
          setSavedHours(job.hours);
          forgetAvailability();
          const clashes = bookingsAffectedByHours(bookings, job.undoTo ?? previousSaved, job.hours, now).length;
          const noteText = job.note ?? `Weekly hours saved.${stayBooked(clashes)}`;
          setDayNote({ error: false, text: noteText });
          if (job.undoTo && serialiseHours(job.undoTo) !== serialiseHours(job.hours)) {
            const restoreTarget = job.undoTo;
            registerHoursUndo(noteText, () => {
              clearHoursUndo();
              draftHoursRef.current = restoreTarget;
              setDraftHours(restoreTarget);
              queueWeeklyHoursSave(restoreTarget, undefined, "Weekly hours put back.");
            });
          }
        } catch (caught) {
          if (account !== accountGeneration.current) return;
          wantedHours.current = null;
          setDayNote({
            error: true,
            text: caught instanceof Error ? caught.message : "Your hours couldn’t be saved. Your changes are still here.",
          });
          if (caught instanceof AdminApiError && caught.status === 409) {
            try {
              const schedule = await fetchSchedule(token);
              if (account !== accountGeneration.current) return;
              showSchedule(schedule);
            } catch {
              // Next edit retries against latest server revision.
            }
          }
        }
      }
    } finally {
      if (account === accountGeneration.current) {
        sendingHours.current = false;
        setSavingHours(false);
      }
    }
  }

  function queueWeeklyHoursSave(hours: WeekHours, undoTo?: WeekHours, note?: string) {
    if (hoursProblem(hours)) return;
    wantedHours.current = { hours, undoTo, note };
    void sendWeeklyHours();
  }

  function flushWeeklyHoursSave() {
    if (hoursSaveTimer.current != null) {
      window.clearTimeout(hoursSaveTimer.current);
      hoursSaveTimer.current = null;
    }
    const latest = draftHoursRef.current;
    if (hoursProblem(latest)) return;
    if (serialiseHours(latest) !== serialiseHours(savedHoursRef.current)) {
      const prev = undoHoursBeforeBatch.current ?? savedHoursRef.current;
      undoHoursBeforeBatch.current = null;
      queueWeeklyHoursSave(latest, prev);
    }
  }

  function handleDraftHoursChange(day: number, windows: TeachingWindow[]) {
    const prevSaved = undoHoursBeforeBatch.current ?? savedHoursRef.current;
    if (!undoHoursBeforeBatch.current) undoHoursBeforeBatch.current = prevSaved;
    const next = { ...draftHoursRef.current, [day]: windows };
    draftHoursRef.current = next;
    setDraftHours(next);
    setStatus("");
    if (hoursSaveTimer.current != null) window.clearTimeout(hoursSaveTimer.current);
    if (hoursProblem(next)) return;
    hoursSaveTimer.current = window.setTimeout(() => {
      hoursSaveTimer.current = null;
      const snapshot = draftHoursRef.current;
      const undoFrom = undoHoursBeforeBatch.current ?? savedHoursRef.current;
      undoHoursBeforeBatch.current = null;
      if (!hoursProblem(snapshot) && serialiseHours(snapshot) !== serialiseHours(savedHoursRef.current)) {
        queueWeeklyHoursSave(snapshot, undoFrom);
      }
    }, 450);
  }

  function switchHoursMode(next: HoursMode) {
    if (hoursMode === "weekly" && next !== "weekly") {
      flushWeeklyHoursSave();
      setWeeklySessionBaseline(null);
    }
    if (next === "weekly" && hoursMode !== "weekly") {
      setWeeklySessionBaseline(savedHoursRef.current);
    }
    if (next !== null) setSelectedBooking(null);
    setHoursMode(next);
  }

  /** Drag-to-move a lesson on Timetable, preserving Change-lesson flow & Undo. */
  async function handleMoveBooking(booking: AdminBooking, targetDate: string, targetMinute: number) {
    if (movingLesson || !token) return;
    const time = minuteLabel(targetMinute);
    let newStartAt = "";
    try {
      newStartAt = portoTimeToUtc(targetDate, time, booking.starts_at);
    } catch {
      setError("That time isn’t available in Porto.");
      return;
    }
    const previousStartAt = booking.starts_at;
    const pastCard =
      Date.parse(booking.starts_at) <= now.getTime() &&
      (["paid", "disputed", "dispute_lost", "payment_due", "processing", "free", "scheduled"].includes(booking.payment_status) ||
        Boolean(booking.charge_started_at));
    setMovingLesson(true);
    setError("");
    setStatus("");
    setPutBack(null);
    setMoveUndo(null);
    try {
      const moved = pastCard
        ? await rescheduleBookingAs(token, booking.id, newStartAt)
        : await changeLesson(token, booking.id, { startAt: newStartAt, following: false });
      if (readSession() !== token) return;
      const when = `${shortDateLabel(targetDate)}, ${time}`;
      const message = moved.emailed === false
        ? `Moved ${booking.student_name} to ${when}.`
        : `Moved ${booking.student_name} to ${when}. They’ve been emailed.`;
      setStatus(message);
      setMoveUndo({
        bookingId: booking.id,
        studentName: booking.student_name,
        previousStartAt,
        useReschedule: pastCard,
        status: message,
      });
      // Keep desktop inspector synced to moved times if this lesson was open.
      const durationMs = Date.parse(booking.ends_at) - Date.parse(booking.starts_at);
      const nextEndAt = new Date(Date.parse(newStartAt) + durationMs).toISOString();
      setSelectedBooking((current) =>
        current && current.id === booking.id ? { ...current, starts_at: newStartAt, ends_at: nextEndAt } : current,
      );
      void reloadBookings(true);
      void reloadStudents();
    } catch (caught) {
      if (readSession() === token) {
        setError(caught instanceof Error ? caught.message : "That lesson couldn’t be moved.");
      }
    } finally {
      if (readSession() === token) setMovingLesson(false);
    }
  }

  async function undoLessonMove(entry: MoveUndo) {
    if (movingLesson || !token) return;
    setMovingLesson(true);
    setError("");
    try {
      const result = entry.useReschedule
        ? await rescheduleBookingAs(token, entry.bookingId, entry.previousStartAt)
        : await changeLesson(token, entry.bookingId, { startAt: entry.previousStartAt, following: false });
      if (readSession() !== token) return;
      setMoveUndo(null);
      const prevDate = dateKey(new Date(entry.previousStartAt));
      const prevTime = formatSlotTime(entry.previousStartAt);
      setStatus(
        result.emailed === false
          ? `Moved ${entry.studentName} back to ${shortDateLabel(prevDate)}, ${prevTime}.`
          : `Moved ${entry.studentName} back to ${shortDateLabel(prevDate)}, ${prevTime}. They’ve been emailed.`,
      );
      setSelectedBooking((current) => {
        if (!current || current.id !== entry.bookingId) return current;
        const durationMs = Date.parse(current.ends_at) - Date.parse(current.starts_at);
        return {
          ...current,
          starts_at: entry.previousStartAt,
          ends_at: new Date(Date.parse(entry.previousStartAt) + durationMs).toISOString(),
        };
      });
      void reloadBookings(true);
      void reloadStudents();
    } catch (caught) {
      if (readSession() === token) {
        setMoveUndo({ ...entry, refused: caught instanceof Error ? caught.message : "That move couldn’t be undone." });
      }
    } finally {
      if (readSession() === token) setMovingLesson(false);
    }
  }

  function updateDayChanges(update: (changes: Map<string, DayChange>) => void) {
    const next = new Map(dayChangesRef.current);
    update(next);
    dayChangesRef.current = next;
    setDayChanges(next);
  }

  /**
   * Time off saves as she clicks. Changes go one at a time and each sends the
   * date's latest choice, so quick clicks coalesce and never race each other.
   * A failure puts that date back as saved rather than leaving it looking done.
   */
  async function sendDayChanges() {
    if (sendingDays.current) return;
    const account = accountGeneration.current;
    sendingDays.current = true;
    setSavingDays(true);
    let changedElsewhere = false;
    try {
      while (dayChangesRef.current.size) {
        if (account !== accountGeneration.current) return;
        const [date, change] = dayChangesRef.current.entries().next().value!;
        try {
          const result = await saveDayOff(token, date, change,
            exceptionsRead.current.filter((row) => row.date === date && (row.weekday === null || row.weekday === undefined)).map((row) => row.id));
          if (account !== accountGeneration.current) return;
          exceptionsRead.current = [...exceptionsRead.current.filter((row) => row.date !== date), ...result.exceptions];
          setExceptions((current) => [
            ...current.filter((row) => row.date !== date),
            ...result.exceptions,
          ]);
          updateDayChanges((changes) => {
            if (changes.get(date)?.version === change.version)
              changes.delete(date);
          });
        } catch (caught) {
          if (account !== accountGeneration.current) return;
          // A failed earlier save does not own a newer choice for this date.
          // Keep that choice queued so the next request can save it in full.
          if (caught instanceof AdminApiError && caught.status === 409) changedElsewhere = true;
          if (dayChangesRef.current.get(date)?.version === change.version) {
            updateDayChanges((changes) => changes.delete(date));
            setDayNote({
              error: true,
              text: `${shortDateLabel(date)} was not changed. ${caught instanceof Error ? caught.message : "Please try again."}`,
            });
          }
        }
      }
      // A date changed on another device: show her days as they now are, so
      // her next press starts from them. Nothing of hers is waiting by now.
      if (changedElsewhere) {
        try {
          const schedule = await fetchSchedule(token);
          if (account !== accountGeneration.current || dayChangesRef.current.size) return;
          exceptionsRead.current = schedule.exceptions;
          setExceptions(schedule.exceptions);
        } catch {
          // Her next save is refused the same way, and reads again.
        }
      }
      if (stretches.length) void reloadStretchesAndWaitlist();
    } finally {
      if (account === accountGeneration.current) {
        sendingDays.current = false;
        setSavingDays(false);
      }
    }
  }

  function changeDay(
    date: string,
    change: Omit<DayChange, "version">,
    text: string,
  ) {
    updateDayChanges((changes) =>
      changes.set(date, {
        ...changes.get(date),
        ...change,
        version: ++dayVersion.current,
      }),
    );
    setDayNote({ error: false, text });
    void sendDayChanges();
  }

  function lessonsDuring(date: string, span: Span = { start: 0, end: 1440 }) {
    return bookingSegments(bookings, mondayOf(date)).filter(
      (segment) =>
        segment.date === date &&
        segment.start < span.end &&
        span.start < segment.end,
    ).length;
  }

  function stayBooked(count: number) {
    if (!count) return "";
    return count === 1
      ? " The lesson already booked stays in place."
      : ` The ${count} lessons already booked stay in place.`;
  }

  /** Online only as she last chose it, saved or still on its way. */
  const latestPeriods = () => wantedPeriods.current ?? savedPeriods.current;

  /**
   * Online only saves as she chooses it, as time off does: the Worker's whole
   * list is replaced against the revision it was read at, one save at a time,
   * and quick changes coalesce into the latest list. A failure puts the list
   * back as saved and says so beneath the week, never as a band across it.
   */
  function changeOnlineOnly(change: () => OnlineOnlyPeriod[], subject: string) {
    let next: OnlineOnlyPeriod[];
    try { next = change(); } catch (caught) {
      setDayNote({ error: true, text: `${subject} was not changed. ${caught instanceof Error ? caught.message : "Please try again."}` });
      return false;
    }
    wantedPeriods.current = next;
    onlineSubject.current = subject;
    setOnlineOnlyPeriods(next);
    void sendOnlineOnly();
    return true;
  }

  async function sendOnlineOnly() {
    if (sendingOnline.current) return;
    const account = accountGeneration.current;
    sendingOnline.current = true;
    setSavingOnline(true);
    try {
      while (wantedPeriods.current) {
        const list = wantedPeriods.current;
        try {
          const saved = await saveOnlineOnlyPeriods(token, list, onlineRevision.current);
          if (account !== accountGeneration.current || readSession() !== token) return;
          savedPeriods.current = saved.periods;
          onlineRevision.current = saved.revision;
          forgetAvailability();
          if (wantedPeriods.current === list) {
            wantedPeriods.current = null;
            setOnlineOnlyPeriods(saved.periods);
          }
        } catch (caught) {
          if (account !== accountGeneration.current) return;
          // A newer choice was made on top of this one, so it goes too.
          wantedPeriods.current = null;
          setOnlineOnlyPeriods(savedPeriods.current);
          setDayNote({ error: true, text: `${onlineSubject.current} was not changed. ${caught instanceof Error ? caught.message : "Please try again."}` });
          // Changed on another device: read what is saved now, or every later
          // choice is refused for the same stale revision.
          if (caught instanceof AdminApiError && caught.status === 409) {
            try {
              const schedule = await fetchSchedule(token);
              if (account !== accountGeneration.current) return;
              savedPeriods.current = schedule.settings?.onlineOnlyPeriods ?? [];
              onlineRevision.current = schedule.settings?.onlineOnlyRevision ?? "0";
              if (!wantedPeriods.current) setOnlineOnlyPeriods(savedPeriods.current);
            } catch {
              // Her next choice is refused the same way, and reads again.
            }
          }
        }
      }
      if (stretches.length) void reloadStretchesAndWaitlist();
    } finally {
      if (account === accountGeneration.current) {
        sendingOnline.current = false;
        setSavingOnline(false);
      }
    }
  }

  /**
   * A day is open, off or online only, never two (11 November 2026): taking
   * it off takes its online-only hours away too. Auto-saves with 5-second Undo.
   */
  function takeDayOff(date: string, off: boolean) {
    const prevOff = daysOff(shownExceptions).has(date);
    const prevOnline = onlineOnlyHours(latestPeriods(), date);
    const online = off && prevOnline.length > 0;
    if (online) changeOnlineOnly(() => setOnlineOnlyHours(latestPeriods(), date, [], today), shortDateLabel(date));
    const text = off
      ? `${shortDateLabel(date)} is a day off.${stayBooked(lessonsDuring(date))}`
      : `${shortDateLabel(date)} is open again.`;
    changeDay(date, { dayOff: off }, text);
    registerHoursUndo(text, () => {
      clearHoursUndo();
      if (online) changeOnlineOnly(() => setOnlineOnlyHours(latestPeriods(), date, prevOnline, today), shortDateLabel(date));
      changeDay(date, { dayOff: prevOff }, `${shortDateLabel(date)} restored.`);
    });
  }

  /** Online only all day; a day off opens again first. Hours off stay. Auto-saves with 5-second Undo. */
  function makeDayOnline(date: string, on: boolean) {
    const prevOff = daysOff(shownExceptions).has(date);
    const prevOnline = onlineOnlyHours(latestPeriods(), date);
    if (!changeOnlineOnly(() => setOnlineOnlyHours(latestPeriods(), date, on ? [ALL_DAY] : [], today), shortDateLabel(date))) return;
    if (on && prevOff) changeDay(date, { dayOff: false }, "");
    const text = on
      ? `${shortDateLabel(date)} is online only.`
      : `${shortDateLabel(date)} can be booked ${IN_PERSON.replace(/^In /, "in ")} again.`;
    setDayNote({ error: false, text });
    registerHoursUndo(text, () => {
      clearHoursUndo();
      changeOnlineOnly(() => setOnlineOnlyHours(latestPeriods(), date, prevOnline, today), shortDateLabel(date));
      if (on && prevOff) changeDay(date, { dayOff: true }, `${shortDateLabel(date)} restored.`);
      else setDayNote({ error: false, text: `${shortDateLabel(date)} restored.` });
    });
  }

  /**
   * What she chose for some hours of one date, at the times themselves:
   * time off, online only, extra hours, open again (`kind` null) or not
   * working. `original` is the block she pressed, which these hours replace.
   * Time off and extra hours change together, in one save of the date, with 5-second Undo.
   */
  function chooseTimes(date: string, original: HoursBlock | null, kind: HoursChoice, span: Span) {
    const current = { off: dateBlocks(shownExceptions, date), online: onlineOnlyHours(latestPeriods(), date), extra: dateExtras(shownExceptions, date, interval) };
    const next = chooseHours(current, original, kind, span);
    const same = (a: Span[], b: Span[]) => JSON.stringify(a) === JSON.stringify(b);
    const when = `${spanLabel(span)} on ${shortDateLabel(date)}`;
    const text = kind === "off" ? `${when} is off.${stayBooked(lessonsDuring(date, span))}`
      : kind === "online" ? `${when} is online only.`
      : kind === "extra" ? `Working hours ${when}.`
      : kind === "not working" ? `Not working ${when}.` : `${when} is open again.`;
    const onlineChanged = !same(next.online, current.online);
    if (onlineChanged &&
      !changeOnlineOnly(() => setOnlineOnlyHours(latestPeriods(), date, next.online, today), shortDateLabel(date))) return;
    const blocks = same(next.off, current.off) ? undefined : next.off;
    const extra = same(next.extra, current.extra) ? undefined : next.extra;
    if (blocks || extra) changeDay(date, { ...(blocks ? { blocks } : {}), ...(extra ? { extra } : {}) }, text);
    setDayNote({ error: false, text });
    if (onlineChanged || blocks || extra) {
      registerHoursUndo(text, () => {
        clearHoursUndo();
        if (onlineChanged) changeOnlineOnly(() => setOnlineOnlyHours(latestPeriods(), date, current.online, today), shortDateLabel(date));
        if (blocks || extra) {
          changeDay(
            date,
            { ...(blocks ? { blocks: current.off } : {}), ...(extra ? { extra: current.extra } : {}) },
            `${shortDateLabel(date)} restored.`,
          );
        } else {
          setDayNote({ error: false, text: `${shortDateLabel(date)} restored.` });
        }
      });
    }
  }

  const weekEnd = shiftDate(weekStart, 6);
  const weekCount = bookings.filter(
    (booking) =>
      dateKey(new Date(booking.starts_at)) <= weekEnd &&
      dateKey(new Date(Date.parse(booking.ends_at) - 1)) >= weekStart,
  ).length;

  if (!BOOKING_CONFIGURED)
    return (
      <p className="booking-state-note">
        The booking service is not connected yet.
      </p>
    );
  // From the first paint until her week is ready, one held schedule stands
  // in its place, rather than a line of words for each step (ScheduleLoading).
  if (checking)
    return <ScheduleLoading current={activeTab} more={moreTabs} onMoreChange={setMoreTabs} onSelect={setActiveTab} weekStart={weekStart} />;
  if (authError)
    return (
      <div className="teacher-inline-error" role="alert">
        <p>{authError}</p>
        <button
          className="button button--outline button--small"
          type="button"
          onClick={() => setAuthAttempt((value) => value + 1)}
        >
          Try again
        </button>
      </div>
    );
  if (!token) {
    if (me)
      return (
        <div className="booking-alert" role="status">
          <AlertCircle size={18} aria-hidden="true" />
          <div className="booking-alert__body">
            <p>
              This page is for {TUTOR_NAME}, and you&rsquo;re signed in as {me.name}. Sign out from your lessons to switch.
            </p>
            <div className="booking-alert__actions">
              <a className="button button--outline button--small" href={`${SITE_BASE_PATH}/book/?view=lessons`}>Your lessons</a>
            </div>
          </div>
        </div>
      );
    return (
      <AuthPanel
        heading="Sign in"
        headingLevel={2}
        signInOnly
        onSignedIn={(student) => {
          setMe(student);
          if (student.role === "teacher") {
            setToken(readSession());
            if (settingsRequested()) setActiveTab("settings");
          }
        }}
      />
    );
  }
  if (scheduleError)
    return (
      <div className="teacher-inline-error" role="alert">
        <p>{scheduleError}</p>
        <button
          className="button button--outline button--small"
          type="button"
          onClick={() => setScheduleAttempt((value) => value + 1)}
        >
          Try again
        </button>
      </div>
    );
  if (!initialised)
    return <ScheduleLoading current={activeTab} more={moreTabs} onMoreChange={setMoreTabs} onSelect={setActiveTab} weekStart={weekStart} />;

  function signOut() {
    if (savingDays || savingOnline || savingHours || accountBusy || !mayOpenStudent("", false)) return;
    clearSession();
    resetAccount();
  }

  const showDesktopRail = isDesktopRail && !editingHours;
  const selectedStudent = selectedBooking
    ? students?.list.find((entry) => entry.id === selectedBooking.student_id)
    : undefined;
  const lessonInspector = selectedBooking ? (
    <LessonDetails
      key={selectedBooking.id}
      booking={selectedBooking}
      weekly={selectedBooking.series_id ? bookings.filter((lesson) => lesson.series_id === selectedBooking.series_id) : undefined}
      student={selectedStudent}
      token={token}
      now={now}
      presentation={showDesktopRail ? "panel" : "dialog"}
      afterChangeFocusRef={calendarTitleRef}
      onOpenStudent={(student) => { if (openStudent(student, "history")) setSelectedBooking(null); }}
      onClose={() => setSelectedBooking(null)}
      onNoteSaved={(bookingId, text) => {
        setBookings((current) => current.map((entry) => entry.id === bookingId ? { ...entry, teacher_note: text } : entry));
        setSelectedBooking((current) => current && current.id === bookingId ? { ...current, teacher_note: text } : current);
      }}
      onChanged={(message, cancelled) => {
        if (readSession() !== token) return;
        setMoveUndo(null);
        setPutBack(cancelled ? { id: cancelled, firstName: selectedBooking.student_name.split(" ")[0], status: message } : null);
        setSelectedBooking(null);
        setStatus(message);
        void reloadBookings();
        // A lesson's change shows in their row too: next lesson, paid by hand, Needs you.
        void reloadStudents();
      }}
    />
  ) : null;

  const saveNoteNode = (
    <div className="teacher-save-strip">
      <p
        className={`teacher-save-state ${dayNote?.error ? "is-error" : ""}`}
        role={dayNote?.error ? "alert" : "status"}
      >
        {savingDays || savingOnline || savingHours ? (
          "Saving…"
        ) : dayNote ? (
          <>
            {dayNote.error ? null : <Check size={15} aria-hidden="true" />}
            {dayNote.text}
          </>
        ) : null}
      </p>
      {editingWeekly && dayNote?.error && hoursDirty && !invalidHours ? (
        <button
          className="teacher-quiet teacher-hours-undo"
          disabled={savingHours}
          onClick={() => flushWeeklyHoursSave()}
          type="button"
        >
          Try again
        </button>
      ) : hoursUndo && !dayNote?.error ? (
        <button
          className="teacher-quiet teacher-hours-undo"
          disabled={savingDays || savingOnline || savingHours}
          onClick={hoursUndo.undo}
          type="button"
        >
          Undo
        </button>
      ) : null}
    </div>
  );

  const weekSection = (
    <section className={`teacher-week${editingHours ? " teacher-week--editing" : ""}`} aria-labelledby="teacher-week-title">
      <div className="teacher-week-toolbar">
        <div className="teacher-week-title">
          <div className="teacher-week-heading">
            <h2 id="teacher-week-title" ref={calendarTitleRef} tabIndex={-1}>
              {editingWeekly ? "Your weekly hours" : <MonthLabel month={weekStart} />}
            </h2>
          </div>
        </div>
        <button className="teacher-quiet teacher-week-mode" data-homework-exit type="button" onClick={() => switchHoursMode(editingHours ? null : "week")}>
          {editingHours ? "Done" : "Edit hours"}
        </button>
        {editingHours ? (
          <div className="teacher-hours-switcher" role="group" aria-label="Hours mode">
            <div className={`segmented${editingWeekly ? " segmented--second" : ""}`}>
              <span aria-hidden="true" className="segmented__thumb" />
              <label className={activeHoursMode === "week" ? "is-active" : ""}>
                <input
                  checked={activeHoursMode === "week"}
                  name="teacher-hours-scope"
                  onChange={() => switchHoursMode("week")}
                  type="radio"
                  value="week"
                />
                One week
              </label>
              <label className={editingWeekly ? "is-active" : ""}>
                <input
                  checked={editingWeekly}
                  name="teacher-hours-scope"
                  onChange={() => switchHoursMode("weekly")}
                  type="radio"
                  value="weekly"
                />
                Every week
              </label>
            </div>
          </div>
        ) : null}
        {editingHours ? (
          <ul className="booking-payment-facts teacher-week-hint">
            <li>{editingWeekly ? "Press or drag over the times you teach" : "Press a time, or switch a whole day off"}</li>
          </ul>
        ) : null}
        {editingWeekly ? (
          <div className="teacher-week-actions">
            <div ref={setExactHost} />
          </div>
        ) : null}
        {activeHoursMode === "week" ? <div className="teacher-week-day-control" ref={setDayControlHost} /> : null}
        {!editingWeekly ? (
          <TeacherPager
            unit="week"
            away={weekStart !== mondayOf(today)}
            headingRef={calendarTitleRef}
            onCurrent={() => setWeekStart(mondayOf(today))}
            onNext={() => setWeekStart(shiftDate(weekStart, 7))}
            onPrevious={() => setWeekStart(shiftDate(weekStart, -7))}
          />
        ) : null}
      </div>
      {editingWeekly && bookingsError ? (
        <div className="teacher-inline-error" role="alert">
          <p>Booked lessons couldn’t be checked against your hours.</p>
          <button className="button button--outline button--small" onClick={() => void reloadBookings()} type="button">Try again</button>
        </div>
      ) : null}
      {!editingWeekly && bookingsError ? (
        <div className="teacher-calendar-loading" role="alert">
          <p>{bookingsError}</p>
          <button
            className="button button--outline button--small"
            type="button"
            onClick={() => {
              calendarTitleRef.current?.focus({ preventScroll: true });
              void reloadBookings();
            }}
          >
            Try again
          </button>
        </div>
      ) : (
        <WeeklyTimetable
          weekStart={weekStart}
          hours={editingWeekly ? draftHours : savedHours}
          bookings={bookings}
          exceptions={shownExceptions}
          onlineOnly={onlineOnlyPeriods}
          hoursMode={activeHoursMode}
          selectedBookingId={selectedBooking?.id ?? null}
          now={now}
          interval={interval}
          disabled={movingLesson}
          mobileDay={mobileDay}
          dayControlHost={dayControlHost}
          exactHost={exactHost}
          problem={editingWeekly ? invalidHours : null}
          status={saveNoteNode}
          onSelectDay={setMobileDay}
          onChange={handleDraftHoursChange}
          onDayOff={takeDayOff}
          onOnlineDay={makeDayOnline}
          onChooseHours={chooseTimes}
          onAddLesson={(date, minute) => setQuickAdd({ date, minute, key: Date.now() })}
          onSelectBooking={setSelectedBooking}
          onMoveBooking={(booking, targetDate, targetMinute) => void handleMoveBooking(booking, targetDate, targetMinute)}
          onMoveBlocked={(reason) => setError(reason)}
        />
      )}
      {editingWeekly && !bookingsError && affectedLessons.length ? (
        <div className="teacher-hours-warning" aria-live="polite">
          {bookingsLoading ? <p>Checking booked lessons…</p> : <>
            <p className="teacher-hours-warning__lead">
              <AlertCircle size={16} aria-hidden="true" />
              {affectedLessons.length === 1 ? "This lesson is" : `These ${affectedLessons.length} lessons are`} outside your new hours. {affectedLessons.length === 1 ? "It stays" : "They stay"} booked.
            </p>
            <ul className="teacher-lesson-cards" aria-label="Lessons that clash with your hours">
              {affectedLessons.slice(0, 4).map(booking => (
                <BookedLessonCard
                  key={booking.id}
                  booking={booking}
                  onOpen={setSelectedBooking}
                  onOpenStudent={(studentId) => openStudentById(studentId)}
                />
              ))}
            </ul>
            {affectedLessons.length > 4 ? (
              <details className="teacher-hours-clashes-more">
                <summary className="teacher-quiet"><ChevronDown size={15} aria-hidden="true" />{affectedLessons.length - 4} more {affectedLessons.length === 5 ? "lesson" : "lessons"}</summary>
                <ul className="teacher-lesson-cards" aria-label="More lessons that clash with your hours">
                  {affectedLessons.slice(4).map(booking => (
                    <BookedLessonCard
                      key={booking.id}
                      booking={booking}
                      onOpen={setSelectedBooking}
                      onOpenStudent={(studentId) => openStudentById(studentId)}
                    />
                  ))}
                </ul>
              </details>
            ) : null}
          </>}
        </div>
      ) : null}
      {!editingWeekly && !bookingsLoading && !bookingsError && !weekCount ? (
        <p className="teacher-empty-week">
          {weekEnd < today ? "No lessons that week." : "No lessons booked this week."}
        </p>
      ) : null}
    </section>
  );

  // Under the week, and in the side column where there is one.
  const ahead = !editingWeekly && bookingsShown && !bookingsError ? (
    <TimeAhead
      token={token}
      bookings={bookings}
      exceptions={shownExceptions}
      onlineOnly={onlineOnlyPeriods}
      stretches={stretches}
      waitlist={waitlist}
      interval={interval}
      now={now}
      today={today}
      weekStart={weekStart}
      onOpenBooking={setSelectedBooking}
      onOpenStudent={(studentId) => openStudentById(studentId)}
      onGoTo={date => {
        setWeekStart(mondayOf(date));
        setMobileDay((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7);
        calendarTitleRef.current?.focus({ preventScroll: true });
        calendarTitleRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }}
      onStretchesChanged={(cancelledAny) => {
        forgetAvailability();
        void refreshSchedule();
        void reloadStretchesAndWaitlist();
        if (cancelledAny) {
          void reloadBookings(true);
          void reloadStudents();
        }
      }}
      onWaitlistRemoved={(id) => {
        setWaitlist((current) => current.filter((entry) => entry.id !== id));
      }}
    />
  ) : null;

  // Putting it back or undoing it was refused: said in the same line, the button still beside it.
  const problem = error || [putBack, moveUndo].find((offer) => offer?.status === status)?.refused;

  return (
    <div className="teacher-workspace">
      <TeacherTabs alsoStudent={me?.alsoStudent} current={activeTab} hoursDirty={hoursDirty} more={moreTabs} needsCount={studentWork.attentionCount} onIntent={warmTab} onMoreChange={setMoreTabs} onSelect={tab => {
        if (activeTab === "week" && tab !== "week" && hoursMode === "weekly") flushWeeklyHoursSave();
        // A note about the days she had chosen means nothing on another tab; one that says a save failed stays.
        if (tab !== activeTab) { setStatus(""); setError(""); setDayNote(note => note?.error ? note : undefined); }
        setActiveTab(tab);
        if (window.matchMedia("(max-width: 820px)").matches) window.scrollTo({ top: 0, behavior: "instant" });
      }} />
      {error || status ? (
        <div className={`teacher-said ${problem ? "teacher-inline-error" : "teacher-inline-success"}`}>
          {problem ? null : <CheckCircle2 size={20} aria-hidden="true" />}
          <span className="teacher-said__text" key={problem ? "problem" : "status"} role={problem ? "alert" : "status"}>
            {problem || status}
          </span>
          {error ? null : putBack?.status === status ? <PutBackButton
            token={token}
            bookingId={putBack.id}
            firstName={putBack.firstName}
            onDone={(message) => {
              if (readSession() !== token) return;
              setPutBack(null);
              setStatus(message);
              void reloadBookings();
              void reloadStudents();
            }}
            onError={(refused) => setPutBack({ ...putBack, refused })}
          /> : moveUndo?.status === status ? (
            <button
              className="teacher-quiet teacher-put-back"
              disabled={movingLesson}
              onClick={() => void undoLessonMove(moveUndo)}
              type="button"
            >
              {movingLesson ? "Undoing…" : "Undo"}
            </button>
          ) : null}
          <button aria-label="Dismiss" className="teacher-icon-button teacher-said__close" onClick={() => (error ? setError : setStatus)("")} title="Dismiss" type="button">
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <div className="teacher-tools-panel" id="teacher-tools-panel" role="tabpanel" aria-labelledby={`teacher-tab-${activeTab}`} tabIndex={0}>
      {/* The first week's lessons are still on their way: the held week stays,
          so her next lesson and the week arrive together, nothing pushed down. */}
      {activeTab === "week" && !editingWeekly && !bookingsShown && !bookingsError ? <WeekLoading weekStart={weekStart} /> : null}
      {activeTab === "week" && (editingWeekly || bookingsShown || bookingsError) ? (
        editingHours ? (
          <>
            {weekSection}
            {ahead}
            {lessonInspector}
          </>
        ) : (
          <div className="teacher-week-layout" onFocus={warmDialogs} onPointerEnter={warmDialogs}>
            <div className="teacher-week-main">{weekSection}</div>
            <div className="teacher-week-side">
              <aside className="teacher-week-rail" aria-label="Lesson details and overview">
                {/* Drawn in one place at every width, so turning a tablet carries a
                    half-written note from the panel to the pop-up and back. */}
                {lessonInspector}
                {bookingsShown ? (
                  <NextLesson
                    bookings={bookings}
                    now={now}
                    onOpen={setSelectedBooking}
                    onOpenStudent={(studentId) => openStudentById(studentId)}
                  />
                ) : null}
                {bookingsShown ? (
                  <NeedsYou
                    items={needs}
                    onMeet={() => {
                      document.getElementById("teacher-tab-settings")?.focus({ preventScroll: true });
                      setActiveTab("settings");
                    }}
                    onStudent={(student, panel = "lessons", lessonId) => openStudent(student, panel, lessonId)}
                    onDismiss={key => void dismissNotice(key)}
                    onWaive={(bookingId, part) => void waiveDeclinedCharge(bookingId, part)}
                    waivingId={waivingId}
                    onSeeAll={() => { setActiveTab("students"); document.getElementById("teacher-tab-students")?.focus({ preventScroll: true }); }}
                  />
                ) : null}
              </aside>
              {ahead}
            </div>
          </div>
        )
      ) : null}
      <div className="teacher-tab-view" hidden={activeTab !== "students"}>
      {studentsMounted || activeTab === "students" ? (
      <StudentList
        active={activeTab === "students"}
        token={token}
        students={students?.list ?? null}
        workspace={studentWork}
        error={studentsError || bookingsError}
        sending={welcoming}
        onMeet={() => { setActiveTab("settings"); document.getElementById("teacher-tab-settings")?.focus({ preventScroll: true }); }}
        onDismiss={key => void dismissNotice(key)}
        onWaive={(bookingId, part) => void waiveDeclinedCharge(bookingId, part)}
        waivingId={waivingId}
        onRetry={() => { void reloadStudents(); void reloadBookings(); }}
        onWelcome={(student, again) => sendWelcome(student, again)}
        request={studentRequest}
        onAddStudent={() => setAddingStudent(true)}
        onStudentDeleted={(studentId, studentName) => {
          setStudents((current) => current ? { ...current, list: current.list.filter((entry) => entry.id !== studentId) } : current);
          setStatus(`${studentName} deleted.`);
          void reloadStudents();
        }}
        onStudentsChanged={student => {
          if (readSession() !== token) return;
          if (student) setStudents(current => current ? { ...current, list: current.list.map(entry => entry.id === student.id ? student : entry) } : current);
          void reloadStudents();
          void reloadBookings(true);
        }}
      />
      ) : null}
      </div>
      <div className="teacher-tab-view" hidden={activeTab !== "receipts"}>
        {activeTab === "receipts" ? (
          <ReceiptsTab
            token={token}
            today={today}
            students={students?.list ?? []}
            onOpenStudent={(student, target, lessonId) => openStudent(student, "history", lessonId, target === "details")}
          />
        ) : null}
      </div>
      <div className="teacher-tab-view" hidden={activeTab !== "settings"}>
        {settingsMounted || activeTab === "settings" ? (
        <div className="teacher-settings-page">
          <div className="teacher-account-layout">
            {me ? <TeacherAccountProfile token={token} student={me} disabled={savingDays || savingOnline || savingHours} unsavedHours={hoursDirty} onBusyChange={setAccountBusy} onStudentChange={setMe} onSignOut={signOut} /> : null}
            <TeacherMeetConnection token={token} initialConnection={meet} onConnectionChange={setMeet} />
          </div>
          {activeTab === "settings" ? (
            <TeacherSettings
              token={token}
              disabled={savingDays || savingOnline || savingHours}
              onBusyChange={setAccountBusy}
              onSettingsSynced={(updated) => {
                if (updated.slot_interval_minutes) setIntervalMinutes(updated.slot_interval_minutes);
                // Homework to review comes and goes with its switch.
                void reloadStudents();
              }}
            />
          ) : null}
        </div>
        ) : null}
      </div>
      <div className="teacher-tab-view" hidden={activeTab !== "expressions"}>
        {activeTab === "expressions" || expressionEditing ? <ExpressionsTab accountId={me?.id ?? "teacher"} key={token} onEditingChange={setExpressionEditing} onNotice={setStatus} onReveal={revealExpressionDraft} token={token} /> : null}
      </div>
      </div>
      {quickAdd ? (
        <QuickAddLesson
          date={quickAdd.date}
          key={quickAdd.key}
          known={students?.list ?? []}
          minute={quickAdd.minute}
          onClose={() => setQuickAdd(null)}
          onCreated={(student, line) => {
            if (readSession() !== token) return;
            setQuickAdd(null);
            setPutBack(null);
            setMoveUndo(null);
            setError("");
            setStatus(`Lesson added for ${student.name}: ${line}.`);
            void reloadBookings();
            void reloadStudents();
          }}
          onRefreshStudents={() => void reloadStudents()}
          onStudentAdded={(student) => {
            if (readSession() !== token) return;
            setStudents((current) =>
              current
                ? { ...current, list: [...current.list.filter((entry) => entry.id !== student.id), student] }
                : { list: [student], cardsAccepted: false },
            );
          }}
          token={token}
        />
      ) : null}
      {addingStudent ? <AddStudentDialog
        token={token}
        onAdded={(student, next) => {
          setStudents(current => current ? { ...current, list: [...current.list.filter(entry => entry.id !== student.id), student] } : { list: [student], cardsAccepted: false });
          setAddingStudent(false);
          // With no lessons yet she goes to their way in: their invite, on
          // WhatsApp or, with an address, by email (2 November 2026, Dan).
          openStudent(student, next === "welcome" ? "invite" : "lessons");
          void reloadStudents();
        }}
        onClose={() => setAddingStudent(false)}
      /> : null}
    </div>
  );
}
