"use client";

import { CancelEdit, EditActions, EditValue } from "@/components/teacher/EditControls";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Clock3, Mail, MapPin } from "lucide-react";
import { AccountAvatar, AccountMenu, type AccountSection } from "@/components/AccountMenu";
import { CardPrompt, CardTerms, type CardUpcoming } from "@/components/CardOnFile";
import {
  confirmEmailChange,
  fetchMe,
  readSession,
  removeStudentCard,
  requestEmailChange,
  revokeCalendarFeed,
  rotateCalendarFeed,
  updateProfile,
  type LessonSeries,
  type MyBooking,
  type Student
} from "@/lib/auth-api";
import {
  fetchRecurringRates,
  formatMoneyCents,
  formatPriceCents,
  formatShortDay,
  formatSlotTime,
  redeemRecurringRate
} from "@/lib/booking-api";
import { STUDENT_MARKS } from "@/lib/student-marks";
import { ResidenceSelect } from "@/components/ResidenceSelect";
import { countryName } from "@/lib/countries";
import { TUTOR_NAME, TUTOR_OBJECT } from "@/lib/tutor";
import { hasStudentSide } from "@/lib/account-workspace";
import { deferred } from "@/lib/deferred";
import { holdFocus } from "@/lib/dialog-focus";

/* Homework comes with its own code and stylesheet, fetched only when a
   lesson's homework opens. Nothing opens it while features.homework is false. */
const { Component: StudentHomework } = deferred(() => import("@/components/homework/StudentHomework").then((m) => m.StudentHomework), { waiting: "Loading…" });

/** The two lengths a code from Inês can set a weekly price for. */
const RATE_LENGTHS = [60, 90] as const;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function accountDetails(student?: Student | null) {
  return { name: student?.name ?? "", email: student?.email ?? "", nif: student?.nif ?? "", residence: student?.residence ?? "" };
}

/** How long after an online lesson its receipt may still be issued, so where they live is still asked. */
const RESIDENCE_ASK_DAYS = 45;

/*
 * The outstanding lessons a student left out of the card step (11 November
 * 2026: some were paid to Inês in cash), remembered for the browser tab's
 * session only, so coming back from Stripe or reloading does not ask about
 * them again and a new visit does.
 */
const LEFT_OUT_KEY = "ines-card-left-out:";

function readLeftOut(studentId: string): string[] {
  if (!studentId || typeof window === "undefined") return [];
  try {
    const saved: unknown = JSON.parse(window.sessionStorage.getItem(LEFT_OUT_KEY + studentId) ?? "[]");
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function rememberLeftOut(studentId: string, ids: string[]) {
  if (!studentId || !ids.length) return;
  try {
    window.sessionStorage.setItem(LEFT_OUT_KEY + studentId, JSON.stringify([...new Set([...readLeftOut(studentId), ...ids])]));
  } catch {
    // Storage blocked: this visit still leaves them out, a reload asks again.
  }
}

/**
 * Where do you live, above their lessons until they answer (28 November
 * 2026): the email prompt's card, a country in the address's place.
 */
function ResidencePrompt({ suggested, saving, alert, onSave }: { suggested: string; saving: boolean; alert: React.ReactNode; onSave: (code: string) => void }) {
  const [code, setCode] = useState("");
  return (
    <section aria-labelledby="residence-prompt-heading" className="card-prompt card-prompt--open residence-prompt">
      <span aria-hidden="true" className="card-prompt__icon">
        <MapPin size={20} />
      </span>
      <div className="card-prompt__body">
        <h3 id="residence-prompt-heading">Where do you usually live?</h3>
        <p id="residence-help">I’ll use this for your online lesson receipts.</p>
        <form
          className="email-prompt__form"
          onSubmit={(event) => {
            event.preventDefault();
            if (!saving && code) onSave(code);
          }}
        >
          {alert}
          <ResidenceSelect ariaDescribedBy="residence-help" disabled={saving} onChange={setCode} suggested={suggested} value={code} />
          <button className="button button--blue button--compact" disabled={saving || !code} type="submit">
            {saving ? "Saving…" : "Save"}
          </button>
        </form>
      </div>
    </section>
  );
}

/**
 * The account's own cards, a lesson's homework and Your details, each headed
 * like the Your lessons calendar card with the name's menu beneath its
 * heading. Which one shows is the booking page's choice (`section`); on Your
 * lessons itself, where their past lessons sit beneath the calendar
 * (PastLessons), this draws nothing but a failure to read the account.
 */
export function MyLessons({
  initialAccount = null,
  clock,
  onRatesChange,
  onStudentChange,
  onSelectSection,
  onSignOut,
  onStepChange,
  openUpcomingRequest = 0,
  cardBookingId = "",
  initialEmailPending = "",
  homeworkId = "",
  residenceAsked = false,
  section = "upcoming"
}: {
  /** The account the booking page has just loaded, so arriving doesn't ask for it twice. */
  initialAccount?: { student: Student; bookings: MyBooking[]; series?: LessonSeries[]; calendarFeedUrl?: string | null; cardsAccepted?: boolean; sameDayFeeCents?: number; noShowFeeCents?: number; minimumNoticeHours?: number; outstandingLessons?: string[]; savedCardKey?: string; connectionCountry?: string } | null;
  /** The calendar's minute clock keeps history current without another account read. */
  clock: number;
  /** The account's own prices, as last read or changed here, so booking prices with them. */
  onRatesChange?: (rates: Record<number, number>) => void;
  /** Saved fields update the account name and splat on the surrounding calendar too. */
  onStudentChange?: (fields: Partial<Student>) => void;
  onSelectSection?: (section: AccountSection) => void;
  onSignOut?: () => void;
  /** True while a first-visit step (their email) has the page to itself, so
   * the booking page holds their lessons back until it is done. */
  onStepChange?: (step: boolean) => void;
  openUpcomingRequest?: number;
  cardBookingId?: string;
  /** An address they gave on the welcome, waiting for its link. */
  initialEmailPending?: string;
  /** The lesson whose homework is open, chosen from its row on Your lessons. */
  homeworkId?: string;
  /** The booking being confirmed asks where they live itself, so nothing here asks too. */
  residenceAsked?: boolean;
  section?: AccountSection;
}) {
  const [student, setStudent] = useState<Student | null>(initialAccount?.student ?? null);
  const homeworkLeave = useRef<(() => Promise<boolean>) | null>(null);
  const [bookings, setBookings] = useState<MyBooking[]>(initialAccount?.bookings ?? []);
  const [series, setSeries] = useState<LessonSeries[]>(initialAccount?.series ?? []);
  const [cardsAccepted, setCardsAccepted] = useState(Boolean(initialAccount?.cardsAccepted));
  // Lessons they have had that a card can still pay for, asked for on arrival.
  const [outstanding, setOutstanding] = useState<string[]>(initialAccount?.outstandingLessons ?? []);
  // The card they saved, which agreeing then uses with no card details again.
  const [savedCardKey, setSavedCardKey] = useState(initialAccount?.savedCardKey ?? "");
  // Those they left out this visit, for the browser tab's session.
  const [leftOut, setLeftOut] = useState(() => {
    const studentId = initialAccount?.student.id ?? "";
    return { studentId, ids: readLeftOut(studentId) };
  });
  // The live fee and notice the card is agreed under.
  const [cardRules, setCardRules] = useState({ feeCents: initialAccount?.sameDayFeeCents, noShowFeeCents: initialAccount?.noShowFeeCents, noticeHours: initialAccount?.minimumNoticeHours });
  // Back from Stripe with a card saved; the account may take a moment to say so.
  const [cardAdded, setCardAdded] = useState(false);
  const [cardAuthorised, setCardAuthorised] = useState(false);
  const [cardChecking, setCardChecking] = useState(false);
  const returningCard = useRef(false);
  const [removingCard, setRemovingCard] = useState(false);
  const editing = section === "profile";
  const [details, setDetails] = useState(() => accountDetails(initialAccount?.student));
  // What each open row holds now, read when a save returns: a row closes only
  // if nothing newer was typed into it while it saved.
  const latestDetails = useRef(details);
  useEffect(() => { latestDetails.current = details; }, [details]);
  const [savingName, setSavingName] = useState(false);
  const [savingNif, setSavingNif] = useState(false);
  const [savingResidence, setSavingResidence] = useState(false);
  // Said from the prompt above their lessons, which then makes way for this.
  const [residenceSaved, setResidenceSaved] = useState(false);
  // Set by the emailed link, which opens on Your lessons rather than here.
  const [emailConfirmed, setEmailConfirmed] = useState(false);
  // The country their connection is in, offered first when they choose.
  const [connectionCountry, setConnectionCountry] = useState(initialAccount?.connectionCountry ?? "");
  // Your details shows each value with its own Change; one opens at a time.
  const [openField, setOpenField] = useState<"name" | "email" | "nif" | "residence" | "mark" | "card" | "calendar" | "code" | null>(null);
  // Subscribable rotatable calendar feed URL (undefined when older/mock Worker has no feed field).
  const [calendarFeedUrl, setCalendarFeedUrl] = useState<string | null | undefined>(initialAccount?.calendarFeedUrl);
  const [calendarBusy, setCalendarBusy] = useState(false);
  const [calendarCopied, setCalendarCopied] = useState(false);
  const [calendarByHand, setCalendarByHand] = useState(false);
  const [savingMark, setSavingMark] = useState<string | null>(null);
  // Just chosen: the new splat lands in its row (11 October 2026, at Dan's
  // request: choosing one felt abrupt).
  const [markLanding, setMarkLanding] = useState(false);
  const [emailPending, setEmailPending] = useState(initialEmailPending);
  const [emailBusy, setEmailBusy] = useState(false);
  const [detailsNote, setDetailsNote] = useState("");
  // The prices saved on the account, read each time the details open.
  // `null` until they arrive, so a slow answer never reads as "none saved".
  const [rates, setRates] = useState<Record<number, number> | null>(null);
  const [ratesFailed, setRatesFailed] = useState(false);
  const [rateCode, setRateCode] = useState("");
  const [savingRate, setSavingRate] = useState(false);
  const [loading, setLoading] = useState(!initialAccount);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const rateCodeRef = useRef<HTMLInputElement>(null);
  const latestRateCode = useRef(rateCode);
  useEffect(() => { latestRateCode.current = rateCode; }, [rateCode]);
  const onRatesChangeRef = useRef(onRatesChange);
  const ratesVersion = useRef(0);
  const profileVersion = useRef(0);
  const accountRequest = useRef(0);
  const emailDraftVersion = useRef(0);
  const emailConfirmation = useRef<ReturnType<typeof confirmEmailChange> | null>(null);
  const confirmationDraftVersion = useRef(0);
  const receivedAccount = useRef(initialAccount);
  useEffect(() => () => { accountRequest.current += 1; }, []);
  useEffect(() => { onRatesChangeRef.current = onRatesChange; }, [onRatesChange]);

  // Booking also reloads the account after changes and meeting-link polling.
  // Keep lesson counts/history in step with that verified snapshot, without
  // replacing profile drafts or values saved independently in this editor.
  useEffect(() => {
    if (!initialAccount || initialAccount === receivedAccount.current || initialAccount.student.id !== student?.id) return;
    receivedAccount.current = initialAccount;
    accountRequest.current += 1;
    setBookings(initialAccount.bookings);
    setSeries(initialAccount.series ?? []);
    setCardsAccepted(Boolean(initialAccount.cardsAccepted));
    setOutstanding(initialAccount.outstandingLessons ?? []);
    setSavedCardKey(initialAccount.savedCardKey ?? "");
    setConnectionCountry(initialAccount.connectionCountry ?? "");
    if (initialAccount.calendarFeedUrl !== undefined) setCalendarFeedUrl(initialAccount.calendarFeedUrl);
    setCardRules({ feeCents: initialAccount.sameDayFeeCents, noShowFeeCents: initialAccount.noShowFeeCents, noticeHours: initialAccount.minimumNoticeHours });
    setStudent((current) => current && {
      ...current,
      hasCard: initialAccount.student.hasCard,
      cardForAllLessons: initialAccount.student.cardForAllLessons
    });
    setLoading(false);
    setLoadError("");
  }, [initialAccount, student?.id]);

  // One step to a screen on a first visit, their lessons last (2 November
  // 2026, Dan: "surely they should type in email then go to the next page
  // where they pay … then see the next lesson bit"). Told before paint, so the
  // lessons never flash up under the step. The card is a step too, and can't
  // be skipped (Dan, 2 Nov: card first); CardPrompt says while it is open.
  const emailStep = Boolean(student && !student.email && hasStudentSide(student) && !emailPending);
  const [cardOpen, setCardOpen] = useState(false);
  useLayoutEffect(() => {
    onStepChange?.(emailStep || cardOpen);
  }, [emailStep, cardOpen, onStepChange]);
  useLayoutEffect(() => () => onStepChange?.(false), [onStepChange]);

  // A reload that lands while the details form is open must not replace what
  // the student is typing with the values it had before.
  const editingRef = useRef(false);
  const detailsRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    editingRef.current = editing;
    // Leaving Your details closes whatever was open in it.
    if (!editing) setOpenField(null);
  }, [editing]);

  useEffect(() => {
    if (!markLanding) return;
    const timer = window.setTimeout(() => setMarkLanding(false), 1200);
    return () => window.clearTimeout(timer);
  }, [markLanding]);

  // A detail opening or closing eases its row to the new height, carrying the
  // rows below with it, instead of the card jumping (11 October 2026, at Dan's
  // request). Heights are read after every commit so the next change starts
  // from what is on screen.
  const factHeights = useRef<{ field: typeof openField; width: number; heights: Map<string, number> } | null>(null);
  useLayoutEffect(() => {
    const facts = detailsRef.current?.querySelector<HTMLElement>(".my-lessons__facts");
    if (!facts) {
      factHeights.current = null;
      return;
    }
    const rows = [...facts.querySelectorAll<HTMLElement>(":scope > .my-lessons__fact")];
    const heights = new Map(rows.map((row) => [row.dataset.field ?? "", row.getBoundingClientRect().height]));
    const before = factHeights.current;
    factHeights.current = { field: openField, width: facts.clientWidth, heights };
    if (!before || before.field === openField || before.width !== facts.clientWidth ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const row of rows) {
      const from = before.heights.get(row.dataset.field ?? "");
      const to = heights.get(row.dataset.field ?? "");
      if (from === undefined || to === undefined || Math.abs(from - to) < 2) continue;
      row.animate([{ height: `${from}px`, overflow: "clip" }, { height: `${to}px`, overflow: "clip" }], {
        duration: Math.round(Math.min(440, 260 + Math.abs(to - from) * 0.5)),
        easing: "cubic-bezier(0.22, 1, 0.36, 1)"
      });
    }
  });

  // Focus a field as it opens, before a student can select anything else: a
  // queued frame could otherwise steal their focus or subsequent typing.
  // Closed again, saved or not, focus goes back to the value that opened it
  // (10 November 2026), unless they have already moved on to something else.
  const lastOpenField = useRef<typeof openField>(null);
  useLayoutEffect(() => {
    const closed = lastOpenField.current;
    lastOpenField.current = openField;
    if (openField) {
      const row = detailsRef.current?.querySelector(`[data-field="${openField}"]`);
      // A row with nothing to type starts on what is chosen, or its first button.
      const first = openField === "mark" || openField === "card" || openField === "calendar"
        ? row?.querySelector<HTMLElement>('[aria-pressed="true"]') ?? row?.querySelector<HTMLElement>("button:enabled")
        : row?.querySelector<HTMLElement>("input, select");
      first?.focus({ preventScroll: true });
    } else if (!openField && closed && (document.activeElement === document.body || !document.activeElement)) {
      // The code's row goes with the last price it can set.
      (detailsRef.current?.querySelector<HTMLElement>(`[data-field="${closed}"] [data-edit]`) ??
        document.getElementById("account-details-heading"))?.focus({ preventScroll: true });
    }
  }, [openField]);
  // Escape puts an open detail back as it was; the card's own form sees to its own.
  const cancelOnEscape = (event: React.KeyboardEvent) => {
    if (event.key !== "Escape" || !openField || openField === "card") return;
    event.preventDefault();
    event.stopPropagation();
    setError("");
    setOpenField(null);
  };

  // Read when the details open, so a rate Inês set by hand shows without a
  // reload, and tell booking what came back: it prices weekly lessons from it.
  useEffect(() => {
    if (!editing) return;
    let active = true;
    const version = ratesVersion.current;
    setRatesFailed(false);
    fetchRecurringRates(readSession())
      .then((data) => {
        if (!active || version !== ratesVersion.current) return;
        setRates(data.rates);
        onRatesChangeRef.current?.(data.rates);
      })
      .catch(() => {
        if (active && version === ratesVersion.current) setRatesFailed(true);
      });
    return () => {
      active = false;
    };
  }, [editing]);

  const detailsLoaded = useRef(Boolean(initialAccount));
  const load = useCallback(async () => {
    const request = ++accountRequest.current;
    const version = profileVersion.current;
    const session = readSession();
    if (!session) {
      setStudent(null);
      setLoading(false);
      return;
    }

    try {
      const data = await fetchMe(session);
      if (request !== accountRequest.current || readSession() !== session) return;
      if (!data) {
        setStudent(null);
        return;
      }
      setLoadError("");
      if (version === profileVersion.current) {
        setStudent(data.student);
        if (!editingRef.current || !detailsLoaded.current) {
          setDetails(accountDetails(data.student));
          detailsLoaded.current = true;
        }
      }
      setBookings(data.bookings);
      setSeries(data.series ?? []);
      setCardsAccepted(Boolean(data.cardsAccepted));
      setOutstanding(data.outstandingLessons ?? []);
      setSavedCardKey(data.savedCardKey ?? "");
      setConnectionCountry(data.connectionCountry ?? "");
      if (data.calendarFeedUrl !== undefined) setCalendarFeedUrl(data.calendarFeedUrl);
      setCardRules({ feeCents: data.sameDayFeeCents, noShowFeeCents: data.noShowFeeCents, noticeHours: data.minimumNoticeHours });
    } catch (caught) {
      if (request !== accountRequest.current || readSession() !== session) return;
      setLoadError(caught instanceof Error ? caught.message : "We couldn’t load your lessons.");
    } finally {
      if (request === accountRequest.current && readSession() === session) setLoading(false);
    }
  }, []);

  // Arriving with the account the page has just loaded needs no second
  // request; every later reload still asks.
  const arrivedWithAccount = useRef(Boolean(initialAccount));
  useEffect(() => {
    if (!arrivedWithAccount.current) load();
  }, [load]);

  // Coming back to the lessons view (after a booking, a move or a
  // cancellation) refreshes the history.
  // Only a later request reloads: arriving already loads once, above.
  const seenUpcomingRequest = useRef(openUpcomingRequest);
  useEffect(() => {
    if (!openUpcomingRequest || openUpcomingRequest === seenUpcomingRequest.current) return;
    seenUpcomingRequest.current = openUpcomingRequest;
    void load();
  }, [load, openUpcomingRequest]);

  /*
   * The link mailed to the new address lands back here. It is applied only for
   * a signed-in student, so possession of the link alone is not enough — the
   * person confirming has to be the person who asked.
   */
  useEffect(() => {
    if (!emailConfirmation.current) {
      const url = new URL(window.location.href);
      const changeToken = url.searchParams.get("emailToken");
      const session = readSession();
      if (!changeToken || !session) return;

      // Consume the address-bar token before waiting. A late reply cannot
      // rewrite another page, and renewing the session cannot spend it twice.
      url.searchParams.delete("emailToken");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      confirmationDraftVersion.current = emailDraftVersion.current;
      emailConfirmation.current = confirmEmailChange(session, changeToken);
    }
    let active = true;
    emailConfirmation.current
      .then((result) => {
        if (!active) return;
        profileVersion.current += 1;
        setStudent((current) => current ? { ...current, email: result.student.email } : result.student);
        if (emailDraftVersion.current === confirmationDraftVersion.current) {
          setDetails((current) => ({ ...current, email: result.student.email }));
        }
        setDetailsNote("That’s your email address updated.");
        setEmailConfirmed(true);
        setEmailPending("");
      })
      .catch((caught) => {
        if (active) setError(caught instanceof Error ? caught.message : "That link couldn’t be used.");
      });
    return () => { active = false; };
  }, []);

  /*
   * Back from Stripe with a card saved from the account. Stripe tells the
   * booking system a moment later, so the account is read again shortly
   * rather than at once.
   */
  useEffect(() => {
    const url = new URL(window.location.href);
    if (["added", "authorised"].includes(url.searchParams.get("card") ?? "")) {
      setCardAuthorised(url.searchParams.get("card") === "authorised");
      returningCard.current = true;
      url.searchParams.delete("card");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }
    if (!returningCard.current) return;
    setCardAdded(true);
    setCardChecking(true);
    const timers = [2500, 8000].map((delay) => window.setTimeout(() => {
      void load().finally(() => { if (delay === 8000) setCardChecking(false); });
    }, delay));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [load]);

  async function saveName() {
    const session = readSession();
    const submittedName = details.name;
    setSavingName(true);
    setError("");
    setDetailsNote("");
    try {
      const result = await updateProfile(session, { name: submittedName.trim() });
      if (readSession() !== session) return;
      profileVersion.current += 1;
      // Other fields may have been saved since this response was prepared.
      setStudent((current) => current && { ...current, name: result.student.name });
      onStudentChange?.({ name: result.student.name });
      if (latestDetails.current.name === submittedName) setOpenField((field) => field === "name" ? null : field);
      setDetailsNote("Saved.");
    } catch (caught) {
      if (readSession() !== session) return;
      setError(caught instanceof Error ? caught.message : "That couldn’t be saved.");
    } finally {
      setSavingName(false);
    }
  }

  async function saveNif() {
    const session = readSession();
    const submittedNif = details.nif;
    setSavingNif(true);
    setError("");
    setDetailsNote("");
    try {
      // Only the NIF is sent; the endpoint keeps every field it is not sent.
      const result = await updateProfile(session, { nif: submittedNif.trim() });
      if (readSession() !== session) return;
      profileVersion.current += 1;
      const savedNif = result.student.nif ?? "";
      setStudent((current) => current && { ...current, nif: savedNif });
      onStudentChange?.({ nif: savedNif });
      setDetails((current) => current.nif === submittedNif ? { ...current, nif: savedNif } : current);
      if (latestDetails.current.nif === submittedNif) setOpenField((field) => field === "nif" ? null : field);
      setDetailsNote(result.student.nif ? "Saved. Your receipts will show this NIF." : "Saved. Your receipts won’t show a NIF.");
    } catch (caught) {
      if (readSession() !== session) return;
      setError(caught instanceof Error ? caught.message : "That couldn’t be saved.");
    } finally {
      setSavingNif(false);
    }
  }

  /**
   * Where they live, from Your details or the prompt above their lessons (28
   * November 2026). Only it is sent; the endpoint keeps every other field.
   */
  async function saveResidence(code: string, fromPrompt = false) {
    const giveFocus = holdFocus();
    const session = readSession();
    setSavingResidence(true);
    setError("");
    setDetailsNote("");
    try {
      const result = await updateProfile(session, { residence: code });
      if (readSession() !== session) return;
      profileVersion.current += 1;
      const saved = result.student.residence ?? "";
      setStudent((current) => current && { ...current, residence: saved });
      onStudentChange?.({ residence: saved });
      setDetails((current) => current.residence === code ? { ...current, residence: saved } : current);
      if (latestDetails.current.residence === code) setOpenField((field) => field === "residence" ? null : field);
      if (fromPrompt) setResidenceSaved(true);
      else setDetailsNote("Saved. Receipts for your online lessons follow where you live.");
    } catch (caught) {
      if (readSession() !== session) return;
      setError(caught instanceof Error ? caught.message : "That couldn’t be saved.");
    } finally {
      setSavingResidence(false);
      if (fromPrompt) giveFocus(() => document.getElementById("residence-saved"));
    }
  }

  async function saveMark(mark: string) {
    if (savingMark !== null) return;
    const session = readSession();
    setSavingMark(mark);
    setError("");
    setDetailsNote("");
    try {
      const result = await updateProfile(session, { mark });
      if (readSession() !== session) return;
      profileVersion.current += 1;
      setStudent((current) => current && { ...current, mark: result.student.mark ?? "" });
      onStudentChange?.({ mark: result.student.mark ?? "" });
      setMarkLanding(true);
      setOpenField((field) => field === "mark" ? null : field);
    } catch (caught) {
      if (readSession() !== session) return;
      setError(caught instanceof Error ? caught.message : "That couldn’t be saved.");
    } finally {
      setSavingMark(null);
    }
  }

  async function addRateCode() {
    if (savingRate || !rateCode.trim()) return;
    const session = readSession();
    const submittedCode = rateCode;
    setSavingRate(true);
    setError("");
    setDetailsNote("");
    try {
      // No length is sent: the code says which one it is for. Each length keeps
      // its own rate, so a 60 and a 90 minute code sit side by side.
      const result = await redeemRecurringRate(session, submittedCode.trim());
      if (readSession() !== session) return;
      ratesVersion.current += 1;
      setRates(result.rates);
      setRatesFailed(false);
      onRatesChangeRef.current?.(result.rates);
      setRateCode((current) => current === submittedCode ? "" : current);
      // Saved, its row closes as every detail's does, the price it set now a
      // row above; a newer code typed while waiting stays open, ready to add.
      if (latestRateCode.current === submittedCode) setOpenField((field) => field === "code" ? null : field);
      setDetailsNote(
        result.saved
          ? `Saved. Your ${result.saved.durationMinutes}-minute lessons are now ${formatMoneyCents(result.saved.cents)} each.`
          : "Saved."
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "That code couldn’t be saved.");
      // A refused code stays in its field, with focus, so a slip can be fixed.
      rateCodeRef.current?.focus();
    } finally {
      setSavingRate(false);
    }
  }

  // One way to type an address, from Your details or the prompt beside the card.
  function draftEmail(value: string) {
    emailDraftVersion.current += 1;
    setDetails((current) => ({ ...current, email: value }));
  }

  async function changeEmail() {
    // Each request sends two emails, so a double-click must not send four.
    if (emailBusy) return;
    const session = readSession();
    const submittedEmail = details.email;
    setEmailBusy(true);
    setError("");
    setDetailsNote("");
    try {
      const result = await requestEmailChange(session, submittedEmail.trim());
      if (readSession() !== session) return;
      setEmailPending(result.pending);
      if (latestDetails.current.email === submittedEmail) setOpenField((field) => field === "email" ? null : field);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "That couldn’t be sent.");
    } finally {
      setEmailBusy(false);
    }
  }

  const unpaidAdded = bookings.some((booking) =>
    Date.parse(booking.endAt) > clock && booking.status === "confirmed" && booking.addedByTeacher && booking.paymentStatus === "not_required" && !booking.paidByHand
  );
  if (loading) return section === "upcoming" ? null : <p className="booking-state-note" role="status">Loading your lessons…</p>;

  /*
   * An unreachable API leaves `student` null, which used to fall straight
   * through to the sign-in panel — telling someone who is signed in that they
   * are not, and burying the real message. The session is still in hand, so
   * say what actually happened and offer the way back.
   */
  if (!student && (loadError || error) && readSession()) {
    return (
      <div className="my-lessons">
        <div className="booking-alert" role="alert">
          <AlertCircle size={18} aria-hidden="true" />
          <div className="booking-alert__body">
            <p>{loadError || error}</p>
            <div className="booking-alert__actions">
              <button
                className="button button--outline button--compact"
                onClick={() => {
                  setError("");
                  setLoadError("");
                  setLoading(true);
                  load();
                }}
                type="button"
              >
                Try again
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Signed out: the booking page drops this panel in the same update as it
  // forgets the session, and offers sign-in itself. Only a read racing a
  // sign-out in another tab gets here first, for a moment.
  if (!student) return null;

  async function handleRotateCalendarFeed() {
    if (calendarBusy) return;
    const session = readSession();
    if (!session) return;
    const hadLink = Boolean(calendarFeedUrl);
    const giveFocusBack = holdFocus();
    setCalendarBusy(true);
    setError("");
    setDetailsNote("");
    setCalendarCopied(false);
    try {
      const result = await rotateCalendarFeed(session);
      if (readSession() !== session) return;
      setCalendarFeedUrl(result.url);
      setDetailsNote(hadLink ? "New calendar link created. Your old link no longer updates." : "Calendar link ready.");
    } catch (caught) {
      if (readSession() === session) {
        setError(caught instanceof Error ? caught.message : "Your calendar link couldn’t be updated.");
      }
    } finally {
      if (readSession() === session) setCalendarBusy(false);
      giveFocusBack();
    }
  }

  async function handleRevokeCalendarFeed() {
    if (calendarBusy) return;
    const session = readSession();
    if (!session) return;
    const giveFocusBack = holdFocus();
    setCalendarBusy(true);
    setError("");
    setDetailsNote("");
    setCalendarCopied(false);
    try {
      await revokeCalendarFeed(session);
      if (readSession() !== session) return;
      setCalendarFeedUrl(null);
      setOpenField((field) => field === "calendar" ? null : field);
      setDetailsNote("Calendar link turned off.");
    } catch (caught) {
      if (readSession() === session) {
        setError(caught instanceof Error ? caught.message : "Your calendar link couldn’t be turned off.");
      }
    } finally {
      if (readSession() === session) setCalendarBusy(false);
      giveFocusBack();
    }
  }

  async function copyCalendarFeedLink() {
    if (!calendarFeedUrl) return;
    try {
      await navigator.clipboard.writeText(calendarFeedUrl);
      setCalendarCopied(true);
      window.setTimeout(() => setCalendarCopied(false), 2500);
    } catch {
      setCalendarByHand(true);
    }
  }

  // Opening a detail starts from what is saved, so a draft abandoned with
  // Cancel never comes back.
  // What went wrong with a row goes when the row closes.
  const closeDetail = () => {
    setError("");
    setOpenField(null);
  };
  const closeCalendar = <CancelEdit disabled={calendarBusy} onCancel={closeDetail} />;
  const openDetail = (field: "name" | "email" | "nif" | "residence" | "mark" | "card" | "calendar" | "code") => {
    setError("");
    setCalendarByHand(false);
    setDetailsNote("");
    setCalendarCopied(false);
    if (field === "name") setDetails((current) => ({ ...current, name: student.name }));
    if (field === "email") {
      emailDraftVersion.current += 1;
      setDetails((current) => ({ ...current, email: student.email }));
    }
    if (field === "nif") setDetails((current) => ({ ...current, nif: student.nif ?? "" }));
    if (field === "residence") setDetails((current) => ({ ...current, residence: student.residence ?? "" }));
    if (field === "code") setRateCode("");
    setOpenField(field);
  };

  const menu = (current: AccountSection) => (
    <AccountMenu
      current={current}
      mark={student.mark}
      name={student.name}
      onSelect={async (next) => { if (!homeworkLeave.current || await homeworkLeave.current()) onSelectSection?.(next); }}
      onSignOut={async () => { if (!homeworkLeave.current || await homeworkLeave.current()) onSignOut?.(); }}
    />
  );
  const heading = (id: string, title: string, current: AccountSection, aside?: React.ReactNode) => (
    <div className="account-card__head">
      <div className="account-card__title">
        <h2 className="eyebrow" id={id} tabIndex={-1}>{title}</h2>
        {menu(current)}
      </div>
      {aside}
    </div>
  );
  const alertSaying = (message: string) => message ? (
    <div className="booking-alert booking-alert--account" role="alert">
      <AlertCircle size={18} aria-hidden="true" />
      <p>{message}</p>
    </div>
  ) : null;
  const alert = alertSaying(error || loadError);
  // In Edit details an open row says what went wrong under its own field.
  const rowAlert = (field: typeof openField) => openField === field ? alertSaying(error) : null;

  if (section === "homework" && homeworkId) {
    return <section className="account-card my-lessons__homework" id="account-homework" aria-labelledby="homework-heading" tabIndex={-1}>
      {heading("homework-heading", "Homework", "homework")}
      {alert}
      <StudentHomework
        bookingId={homeworkId}
        key={`${student.id}-${homeworkId}-${readSession()}`}
        leaveGuard={homeworkLeave}
        onBack={() => onSelectSection?.("upcoming")}
      />
    </section>;
  }

  if (section === "profile") {
    return (
      <section className="account-card my-lessons__details" aria-labelledby="account-details-heading" ref={detailsRef}>
        {heading(
          "account-details-heading",
          "Your details",
          "profile",
          // Signing out ends the visit, so it waits at the top right, small,
          // where Book stands on Your lessons (10 October 2026, at Dan's request).
          <button className="teacher-quiet my-lessons__sign-out" onClick={() => onSignOut?.()} type="button">
            Sign out
          </button>
        )}
        {/* Each editable row opens in place and keeps its field name visible. */}
        <div className="my-lessons__facts" onKeyDown={cancelOnEscape}>
          {student.mark !== undefined ? (
            <div className="my-lessons__fact" data-field="mark">
              <span className="my-lessons__fact-label">Your splat</span>
              {openField === "mark" ? (
                <div aria-label="Choose your splat" className="my-lessons__marks" role="group">
                  {[{ id: "", label: "Your initial" }, ...STUDENT_MARKS].map((choice, order) => (
                    <button
                      aria-label={choice.label}
                      aria-busy={savingMark === choice.id || undefined}
                      aria-pressed={(student.mark ?? "") === choice.id}
                      className="my-lessons__mark"
                      disabled={savingMark !== null}
                      key={choice.id || "initial"}
                      onClick={() => void saveMark(choice.id)}
                      style={{ "--mark-order": order } as React.CSSProperties}
                      type="button"
                    >
                      <AccountAvatar mark={choice.id} name={student.name} />
                    </button>
                  ))}
                </div>
              ) : (
                <span className="my-lessons__fact-value">
                  <EditValue field="mark" label="Change splat" onEdit={() => openDetail("mark")}>
                    <AccountAvatar className={`my-lessons__avatar${markLanding ? " is-landing" : ""}`} mark={student.mark} name={student.name} />
                  </EditValue>
                </span>
              )}
              {openField === "mark" ? <CancelEdit onCancel={closeDetail} /> : null}
              {rowAlert("mark")}
            </div>
          ) : null}

          <div className="my-lessons__fact" data-field="name">
            <span className="my-lessons__fact-label">Your name</span>
            {openField === "name" ? (
              <form
                className="my-lessons__edit"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!savingName && details.name.trim() && details.name.trim() !== student.name) void saveName();
                }}
              >
                <input
                  aria-label="Your name"
                  autoComplete="name"
                  maxLength={120}
                  onChange={(event) => setDetails((current) => ({ ...current, name: event.target.value }))}
                  spellCheck={false}
                  value={details.name}
                />
                <EditActions
                  busy={savingName}
                  onCancel={closeDetail}
                  saveDisabled={!details.name.trim() || details.name.trim() === student.name}
                  saveLabel="Save name"
                />
              </form>
            ) : (
              <span className="my-lessons__fact-value">
                <EditValue field="name" label="Change name" onEdit={() => openDetail("name")}>{student.name}</EditValue>
              </span>
            )}
            {rowAlert("name")}
          </div>

          <div className="my-lessons__fact" data-field="email">
            <span className="my-lessons__fact-label">Email</span>
            {openField === "email" ? (
              <form
                className="my-lessons__edit"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!emailBusy && details.email.trim() && details.email.trim() !== student.email) void changeEmail();
                }}
              >
                <input
                  aria-label="Email"
                  autoCapitalize="none"
                  autoComplete="email"
                  autoCorrect="off"
                  onChange={(event) => draftEmail(event.target.value)}
                  spellCheck={false}
                  type="email"
                  value={details.email}
                />
                {/* Changing the address you sign in with is deliberately the slower
                    of the two: nothing moves until the new address answers. A
                    tick could not say that, so this one keeps its words. */}
                <span className="teacher-edit-actions">
                  <button
                    className="button button--blue button--small"
                    disabled={emailBusy || !details.email.trim() || details.email.trim() === student.email}
                    type="submit"
                  >
                    {emailBusy ? "Sending…" : "Send confirmation link"}
                  </button>
                  <CancelEdit onCancel={closeDetail} />
                </span>
                <p className="my-lessons__details-note">{student.email ? "It changes once you open the link we send to the new address." : "It’s added once you open the link we send to it, on this phone or computer."}</p>
              </form>
            ) : (
              <span className={`my-lessons__fact-value${student.email || emailPending ? "" : " my-lessons__fact-value--empty"}`}>
                {/* A long address breaks after its @, never mid-word. A
                    student Inês invited on WhatsApp may have none yet. */}
                <EditValue empty={!student.email} field="email" label={student.email ? "Change email" : "Add email"} onEdit={() => openDetail("email")}>
                  {student.email ? <span>{student.email.split("@")[0]}{student.email.includes("@") ? <>@<wbr />{student.email.slice(student.email.indexOf("@") + 1)}</> : null}</span> : emailPending ? "Not confirmed yet" : "Not added"}
                </EditValue>
                {emailPending ? (
                  <small className="my-lessons__details-note">
                    Waiting for you to confirm <strong>{emailPending}</strong> from the link we sent.
                  </small>
                ) : null}
              </span>
            )}
            {rowAlert("email")}
          </div>

          {/* Only where the booking system can take a card, and only once it
              says which kind is saved (12 October 2026, Dan). A student Inês
              made free at every length has nothing to add one for, unless one
              is already saved (16 October 2026). */}
          {cardsAccepted && hasStudentSide(student) && !(rates?.[60] === 0 && rates?.[90] === 0 && !student.hasCard && !unpaidAdded) ? (
            <div className="my-lessons__fact" data-field="card">
              <span className="my-lessons__fact-label">Card</span>
              {openField === "card" ? (
                <>
                  <div className="card-row-open">
                    <CardTerms change={student.cardForAllLessons} onCancel={closeDetail} {...cardRules} />
                  </div>
                  {student.cardForAllLessons ? (
                    <button
                      className="teacher-quiet"
                      disabled={removingCard}
                      onClick={async () => {
                        const session = readSession();
                        setRemovingCard(true);
                        setError("");
                        try {
                          const result = await removeStudentCard(session);
                          if (readSession() !== session) return;
                          profileVersion.current += 1;
                          setStudent((current) => current && { ...current, hasCard: result.student.hasCard, cardForAllLessons: result.student.cardForAllLessons });
                          onStudentChange?.({ hasCard: result.student.hasCard, cardForAllLessons: result.student.cardForAllLessons });
                          setCardAdded(false);
                          setCardChecking(false);
                          returningCard.current = false;
                          setOpenField((field) => field === "card" ? null : field);
                          setDetailsNote(`Card removed. Lessons ${TUTOR_NAME} adds are paid to ${TUTOR_OBJECT} by hand again.`);
                          void load();
                        } catch (caught) {
                          if (readSession() !== session) return;
                          setError(caught instanceof Error ? caught.message : "Your card couldn’t be removed.");
                        } finally {
                          setRemovingCard(false);
                        }
                      }}
                      type="button"
                    >
                      Remove card
                    </button>
                  ) : null}
                </>
              ) : (
                <span className="my-lessons__fact-value">
                  <EditValue empty={!student.cardForAllLessons} field="card" label={student.cardForAllLessons ? "Change card" : "Add card"} onEdit={() => openDetail("card")}>
                    {student.cardForAllLessons ? "Saved" : student.hasCard ? "Saved for lessons you book" : "Not added"}
                  </EditValue>
                </span>
              )}
              {rowAlert("card")}
            </div>
          ) : null}

          <div className="my-lessons__fact" data-field="nif">
            <span className="my-lessons__fact-label">NIF</span>
            {openField === "nif" ? (
              <form
                className="my-lessons__edit"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!savingNif && details.nif.trim() !== (student.nif ?? "")) void saveNif();
                }}
              >
                <input
                  aria-label="NIF (optional, for your receipts)"
                  autoComplete="off"
                  inputMode="numeric"
                  maxLength={20}
                  onChange={(event) => setDetails((current) => ({ ...current, nif: event.target.value }))}
                  placeholder="Optional"
                  value={details.nif}
                />
                <EditActions
                  busy={savingNif}
                  onCancel={closeDetail}
                  saveDisabled={details.nif.trim() === (student.nif ?? "")}
                  saveLabel="Save NIF"
                />
              </form>
            ) : (
              <span className="my-lessons__fact-value">
                <EditValue empty={!student.nif} field="nif" label={student.nif ? "Change NIF" : "Add NIF"} onEdit={() => openDetail("nif")}>
                  {student.nif || "Not added"}
                </EditValue>
              </span>
            )}
            {rowAlert("nif")}
          </div>

          {/* Where they live, which the VAT on receipts for online lessons
              follows (28 November 2026). Only where the Worker keeps it. */}
          {student.residence !== undefined ? (
            <div className="my-lessons__fact" data-field="residence">
              <span className="my-lessons__fact-label">Where you live</span>
              {openField === "residence" ? (
                <form
                  className="my-lessons__edit"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!savingResidence && details.residence && details.residence !== student.residence) void saveResidence(details.residence);
                  }}
                >
                  <ResidenceSelect
                    ariaLabel="Where you live"
                    disabled={savingResidence}
                    onChange={(code) => setDetails((current) => ({ ...current, residence: code }))}
                    suggested={connectionCountry}
                    value={details.residence}
                  />
                  <EditActions
                    busy={savingResidence}
                    onCancel={closeDetail}
                    saveDisabled={!details.residence || details.residence === student.residence}
                    saveLabel="Save where you live"
                  />
                </form>
              ) : (
                <span className="my-lessons__fact-value">
                  <EditValue empty={!student.residence} field="residence" label={student.residence ? "Change where you live" : "Add where you live"} onEdit={() => openDetail("residence")}>
                    {student.residence ? countryName(student.residence) : "Not added"}
                  </EditValue>
                </span>
              )}
              {rowAlert("residence")}
            </div>
          ) : null}

          {/* Subscribable rotatable calendar feed row (details-are-rows). */}
          {calendarFeedUrl !== undefined && hasStudentSide(student) ? (
            <div className="my-lessons__fact" data-field="calendar">
              <span className="my-lessons__fact-label">Calendar link</span>
              {openField === "calendar" ? (
                // The address itself is noise: copied with one press, and
                // written out only where the browser won't copy it.
                <div className="my-lessons__calendar">
                  {calendarFeedUrl ? (
                    <>
                      <button
                        aria-label={calendarCopied ? "Copied" : "Copy calendar link"}
                        className="button button--blue button--small"
                        disabled={calendarBusy}
                        onClick={() => void copyCalendarFeedLink()}
                        type="button"
                      >
                        {calendarCopied ? "Copied" : "Copy"}
                      </button>
                      <button className="button button--outline button--small" disabled={calendarBusy} onClick={() => void handleRotateCalendarFeed()} type="button">
                        {calendarBusy ? "Updating…" : "New link"}
                      </button>
                      <button className="button button--outline button--small" disabled={calendarBusy} onClick={() => void handleRevokeCalendarFeed()} type="button">
                        Turn off
                      </button>
                      {closeCalendar}
                      {calendarByHand ? (
                        <input
                          aria-label="Calendar link"
                          autoFocus
                          onFocus={(event) => event.currentTarget.select()}
                          readOnly
                          type="url"
                          value={calendarFeedUrl}
                        />
                      ) : null}
                      <p className="my-lessons__details-note">
                        Add it to Apple Calendar, Google Calendar or Outlook. A new link stops the old one.
                      </p>
                    </>
                  ) : (
                    <>
                      <button className="button button--blue button--small" disabled={calendarBusy} onClick={() => void handleRotateCalendarFeed()} type="button">
                        {calendarBusy ? "Creating…" : "Create calendar link"}
                      </button>
                      {closeCalendar}
                      <p className="my-lessons__details-note">
                        Keeps your lessons in Apple Calendar, Google Calendar or Outlook.
                      </p>
                    </>
                  )}
                </div>
              ) : (
                <span className="my-lessons__fact-value">
                  <EditValue
                    empty={!calendarFeedUrl}
                    field="calendar"
                    label={calendarFeedUrl ? "Manage your calendar link" : "Set up your calendar link"}
                    onEdit={() => openDetail("calendar")}
                  >
                    {calendarFeedUrl ? "Active" : "Not turned on"}
                  </EditValue>
                </span>
              )}
              {rowAlert("calendar")}
            </div>
          ) : null}

          {/* A saved price is a row like the rest, there only once there is
              one. Only some students have a code, so nothing here suggests
              they should; where to add one is a detail like every other, the
              last, its field opening in place (10 December 2026, Dan: "the
              code sat as a separate card is weird too why don't we have full
              consistency?"). Once both 60 and 90 already have a custom price,
              the code row hides cleanly. */}
          {rates && RATE_LENGTHS.some((minutes) => rates[minutes] !== undefined) ? (
            <ul aria-label="Your prices" className="my-lessons__rates-list">
              {RATE_LENGTHS.filter((minutes) => rates[minutes] !== undefined).map((minutes) => (
                <li key={minutes}>
                  <span>{minutes}-minute lessons</span>
                  <strong>{rates[minutes] === 0 ? formatPriceCents(0) : `${formatMoneyCents(rates[minutes])} each`}</strong>
                </li>
              ))}
            </ul>
          ) : null}
          {ratesFailed ? (
            <p className="my-lessons__details-note my-lessons__rates-note">We couldn&rsquo;t check your prices just now.</p>
          ) : null}
          {!(rates && RATE_LENGTHS.every((minutes) => rates[minutes] !== undefined)) || openField === "code" ? (
          <div className="my-lessons__fact" data-field="code">
            <span className="my-lessons__fact-label">Code from {TUTOR_NAME}</span>
            {openField === "code" ? (
              <form
                className="my-lessons__edit"
                onSubmit={(event) => {
                  event.preventDefault();
                  void addRateCode();
                }}
              >
                <input
                  aria-label="Your code"
                  autoCapitalize="characters"
                  autoComplete="off"
                  autoCorrect="off"
                  maxLength={40}
                  onChange={(event) => setRateCode(event.target.value)}
                  ref={rateCodeRef}
                  spellCheck={false}
                  value={rateCode}
                />
                <EditActions
                  busy={savingRate}
                  onCancel={closeDetail}
                  saveDisabled={!rateCode.trim()}
                  saveLabel="Add code"
                />
                <p className="my-lessons__details-note">
                  Your code sets your price for lessons of that length, including ones already booked.
                </p>
              </form>
            ) : (
              <span className="my-lessons__fact-value">
                <EditValue empty field="code" label={`Add a code from ${TUTOR_NAME}`} onEdit={() => openDetail("code")}>
                  Add a code
                </EditValue>
              </span>
            )}
            {rowAlert("code")}
          </div>
          ) : null}
        </div>

        {detailsNote ? (
          <div className="booking-outcome my-lessons__details-outcome" role="status">
            <CheckCircle2 size={20} aria-hidden="true" />
            <p>{detailsNote}</p>
          </div>
        ) : null}
        {openField ? alertSaying(loadError) : alert}
      </section>
    );
  }

  // On Your lessons the calendar card carries the account; only a failure to
  // read it, or lessons Inês added that no card covers yet, need saying here.
  const cardSaved = cardAdded && student.hasCard === true && student.cardForAllLessons === true;
  const cardNote = cardAdded ? (
    <div className="booking-outcome card-added" role="status">
      {cardSaved ? <CheckCircle2 size={20} aria-hidden="true" /> : cardChecking ? <Clock3 size={20} aria-hidden="true" /> : <AlertCircle size={20} aria-hidden="true" />}
      <p>{cardSaved ? <>{cardAuthorised ? "Payments authorised." : "Card saved."} You&rsquo;re all set. Book, move or cancel your lessons below.</> : cardChecking ? "We’re confirming your saved card…" : "Your card hasn’t been confirmed yet. You can try adding it again."}</p>
    </div>
  ) : null;
  const askForCard = !cardSaved && !cardChecking && cardsAccepted && hasStudentSide(student) &&
    student.cardForAllLessons === false && unpaidAdded;
  // Lessons they have had that are still owed, asked of every student while
  // cards are taken, a saved card or not (11 November 2026, Dan: "even if they
  // are already a user too"), except those they left out this visit. Back
  // from the card this visit, the account may not yet say they are paid, so
  // they are not asked for again until it is read afresh.
  // Read once per account, never again while the step is pressed, so a press
  // that remembers what was left out cannot re-key the step under it.
  if (leftOut.studentId !== student.id) setLeftOut({ studentId: student.id, ids: readLeftOut(student.id) });
  const studentLeftOut = leftOut.studentId === student.id ? leftOut.ids : readLeftOut(student.id);
  const owed = cardsAccepted && hasStudentSide(student) && !cardAdded ? outstanding.filter((id) => !studentLeftOut.includes(id)) : [];
  const leaveOut = (ids: string[], done: boolean) => {
    rememberLeftOut(student.id, ids);
    // Kept here too, so a browser that refuses storage still closes the step.
    if (done) setLeftOut({ studentId: student.id, ids: [...new Set([...studentLeftOut, ...ids])] });
  };
  // Someone Inês let in from a WhatsApp link may have no email yet. It is
  // their only way back in on another phone, so it is the first thing asked,
  // before the card, with no skip (2 November 2026, Dan: "they need to add an
  // email then yeah that's fine"). Never a second card beside another.
  const needsEmail = !student.email && hasStudentSide(student);
  const emailPrompt = needsEmail ? (
    <section aria-labelledby="email-prompt-heading" className={`card-prompt email-prompt${emailPending ? "" : " card-prompt--open"}`}>
      <span aria-hidden="true" className="card-prompt__icon">
        <Mail size={20} />
      </span>
      <div className="card-prompt__body">
        <h3 id="email-prompt-heading">{emailPending ? "Check your email" : "Add your email"}</h3>
        {emailPending ? (
          <p>Open the link we sent to <strong>{emailPending}</strong> on this phone or computer.</p>
        ) : (
          <>
            <p>So you can sign in on any phone or computer.</p>
            <form
              className="email-prompt__form"
              onSubmit={(event) => {
                event.preventDefault();
                if (!emailBusy && details.email.trim()) void changeEmail();
              }}
            >
              {alertSaying(error)}
              <label>
                <span className="visually-hidden">Your email</span>
                <input
                  autoCapitalize="none"
                  autoComplete="email"
                  autoCorrect="off"
                  onChange={(event) => draftEmail(event.target.value)}
                  placeholder="you@example.com"
                  spellCheck={false}
                  type="email"
                  value={details.email}
                />
              </label>
              <button className="button button--blue button--compact" disabled={emailBusy || !details.email.trim()} type="submit">
                {emailBusy ? "Sending…" : "Add email"}
              </button>
            </form>
          </>
        )}
      </div>
    </section>
  ) : null;
  // Where they live, asked once of anyone with an online lesson to come or
  // just had and nothing said yet (28 November 2026). Most online lessons are
  // ones Inês adds, which no booking step asks about, so it waits here, after
  // their email and card, until they answer.
  const askResidence = !residenceAsked && student.residence === "" && hasStudentSide(student) && bookings.some((booking) =>
    booking.location === "online" && booking.status === "confirmed" && Date.parse(booking.endAt) > clock - RESIDENCE_ASK_DAYS * 86_400_000);
  const residencePrompt = askResidence ? (
    <ResidencePrompt alert={alertSaying(error)} onSave={(code) => void saveResidence(code, true)} saving={savingResidence} suggested={connectionCountry} />
  ) : residenceSaved && student.residence ? (
    <div className="booking-outcome residence-saved" id="residence-saved" role="status" tabIndex={-1}>
      <CheckCircle2 size={20} aria-hidden="true" />
      <p>{countryName(student.residence)} saved for your receipts. You can change it in Edit details.</p>
    </div>
  ) : null;
  // What agreeing goes on to pay for (2 November 2026, Dan: make it obvious
  // it covers their weekly lessons too): each weekly run once, as its day and
  // Porto time, and any single lesson Inês added still to come.
  const upcomingAdded: CardUpcoming[] = [];
  if (cardBookingId || owed.length || askForCard) {
    for (const booking of bookings
      .filter((entry) => Date.parse(entry.startAt) > clock && entry.status === "confirmed" && entry.addedByTeacher && entry.paymentStatus === "not_required" && !entry.paidByHand)
      .sort((a, b) => a.startAt.localeCompare(b.startAt))) {
      const run = booking.seriesId ? series.find((entry) => entry.id === booking.seriesId) : undefined;
      const key = run ? `series:${run.id}` : `booking:${booking.reference}`;
      const known = upcomingAdded.find((entry) => entry.key === key);
      const lesson = { startAt: booking.startAt, amountCents: booking.lessonType.priceCents };
      if (known) { known.lessons.push(lesson); continue; }
      upcomingAdded.push({
        key, weekly: Boolean(run), lessons: [lesson],
        when: run ? `Every ${WEEKDAYS[run.weekday]}, ${formatSlotTime(booking.startAt)}` : `${formatShortDay(booking.startAt)}, ${formatSlotTime(booking.startAt)}`
      });
    }
  }
  const cardPrompt = cardBookingId || owed.length || askForCard ? (
    <CardPrompt
      key={cardBookingId}
      bookingId={cardBookingId || owed.join(",")}
      choosable={!cardBookingId && owed.length > 0}
      needsCard={askForCard}
      onLeaveOut={leaveOut}
      onOpenChange={setCardOpen}
      savedCardKey={savedCardKey}
      upcoming={upcomingAdded}
      {...cardRules}
    />
  ) : null;
  return (
    <>
      {cardNote}
      {emailConfirmed ? (
        <div className="booking-outcome" role="status">
          <CheckCircle2 size={20} aria-hidden="true" />
          <p>That’s your email address updated.</p>
        </div>
      ) : null}
      {/* One card at a time above their lessons (2 November 2026, Dan: "super
          smooth"): their email first, then the card to confirm, then a
          reminder to open the email's link if it is still waiting, then where
          they live (28 November 2026). */}
      {emailStep ? emailPrompt : cardPrompt ?? emailPrompt ?? residencePrompt}
      {/* A question on show says what went wrong with it itself. */}
      {emailStep || (askResidence && !cardPrompt && !emailPrompt) ? alertSaying(loadError) : alert}
    </>
  );
}
