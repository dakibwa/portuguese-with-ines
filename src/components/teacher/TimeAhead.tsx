"use client";

import { useMemo, useState } from "react";
import { AlertCircle, CalendarRange, CheckCircle2, Trash2, X } from "lucide-react";
import {
  createStretch,
  deleteStretch,
  deleteWaitlistEntry,
  previewStretch,
  type AdminBooking,
  type AdminStretch,
  type AdminWaitlistEntry,
  type AvailabilityException,
  type OnlineOnlyPeriod,
  type StretchClash,
} from "@/lib/admin-api";
import { formatShortDay, formatSlotTime, portoDateKey } from "@/lib/booking-api";
import { onlineOnlyLabel, shiftDate, shortDateLabel, timeAhead, timeOffClashes } from "@/lib/teacher-calendar";
import { BookedLessonCard } from "@/components/teacher/BookedLessonCard";
import { CancelEdit } from "@/components/teacher/EditControls";
import { MonthDays, monthStart } from "@/components/teacher/MonthDays";
import { Segmented } from "@/components/Segmented";
import { IN_PERSON } from "@/lib/tutor";

/** Single dates shown, beyond which `And 3 more later on` stands for the rest.
    A run she added always shows, since its bin is here and nowhere else. */
const SHOWN = 4;

const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** A run's dates, as a single date beside it is said. */
function stretchDates(fromDate: string, untilDate: string) {
  return fromDate === untilDate ? shortDateLabel(fromDate) : `${shortDateLabel(fromDate)} – ${shortDateLabel(untilDate)}`;
}

function stretchDetail(stretch: AdminStretch) {
  const hours = stretch.kind === "online_only" && stretch.startMinute != null && stretch.endMinute != null
    ? onlineOnlyLabel([{ start: stretch.startMinute, end: stretch.endMinute }])
    : "All day";
  const what = stretch.kind === "closed"
    ? stretch.days > 1 ? `${stretch.days} days off` : "Day off"
    : `${stretch.days > 1 ? `${stretch.days} days online only` : "Online only"}${hours === "All day" ? "" : `, ${hours}`}`;
  return stretch.note ? `${what} · ${stretch.note}` : what;
}

function formatWaitlistPreference(entry: AdminWaitlistEntry) {
  const parts: string[] = [entry.lessonName];
  if (entry.mode === "online") parts.push("Online");
  else if (entry.mode === "porto") parts.push(IN_PERSON);
  if (entry.preferredWindow !== "any") {
    parts.push(entry.preferredWindow.charAt(0).toUpperCase() + entry.preferredWindow.slice(1));
  }
  if (entry.preferredDays.length) {
    parts.push(entry.preferredDays.map((day) => SHORT_DAYS[day]).filter(Boolean).join(", "));
  }
  return parts.join(" · ");
}

/**
 * Under the Timetable week:
 * - `Clashes`: booked lessons that clash with time off or online-only hours.
 * - `Coming up`: every date she has set ahead, once and in date order. A run
 *   she added here (holidays, online-only dates) also carries the bin that
 *   takes it away; `Add time off` opens a month in place, where she paints
 *   the days (21 December 2026, Dan: something cleverer than two date boxes),
 *   and any lessons already booked then ask `Keep them` or `Cancel them`.
 * - `Waitlist`, while anyone is waiting for an opening.
 */
export function TimeAhead({
  token,
  bookings,
  exceptions,
  onlineOnly,
  stretches,
  waitlist,
  interval,
  now,
  today,
  weekStart,
  onOpenBooking,
  onOpenStudent,
  onGoTo,
  onStretchesChanged,
  onWaitlistRemoved,
}: {
  token: string;
  bookings: AdminBooking[];
  exceptions: AvailabilityException[];
  onlineOnly: OnlineOnlyPeriod[];
  stretches: AdminStretch[];
  waitlist: AdminWaitlistEntry[];
  /** Her booking interval, which says what times a date's extra hours cover. */
  interval: number;
  now: Date;
  today: string;
  weekStart: string;
  onOpenBooking: (booking: AdminBooking) => void;
  onOpenStudent?: (studentId: string) => void;
  onGoTo: (date: string) => void;
  onStretchesChanged: (cancelledAny: boolean) => void;
  onWaitlistRemoved: (id: string) => void;
}) {
  const [formOpen, setFormOpen] = useState(false);
  const [kind, setKind] = useState<"closed" | "online_only">("closed");
  const [month, setMonth] = useState(monthStart(today));
  const [fromDate, setFromDate] = useState("");
  const [untilDate, setUntilDate] = useState("");
  const [note, setNote] = useState("");
  const [cancelMessage, setCancelMessage] = useState("");
  const [previewClashes, setPreviewClashes] = useState<StretchClash[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [removingId, setRemovingId] = useState("");
  const [removingWaitlistId, setRemovingWaitlistId] = useState("");
  const [error, setError] = useState("");
  /** A row that couldn’t be taken away, and why. */
  const [refused, setRefused] = useState<{ id: string; text: string } | null>(null);
  const [status, setStatus] = useState("");

  const clashes = useMemo(
    () => timeOffClashes(bookings, exceptions, onlineOnly, now),
    [bookings, exceptions, onlineOnly, now],
  );
  const { rows, later } = useMemo(() => {
    // The Worker keeps a run's days among her other days off, so the whole days
    // a run already says are left out of the single dates.
    const inRun = (date: string) => stretches.some((run) => run.kind === "closed" && run.from_date <= date && date <= run.until_date);
    const others = exceptions.filter((exception) => !(exception.kind === "blocked" && exception.start_minute == null && exception.date && inRun(exception.date)));
    const periods = onlineOnly.filter((period) => !stretches.some((run) => run.id === period.id));
    const nextWeek = shiftDate(weekStart, 7);
    const before = today < weekStart
      ? timeAhead(others, periods, today, interval, shiftDate(weekStart, -1))
      : [];
    const single = [...before, ...timeAhead(others, periods, nextWeek > today ? nextWeek : today, interval)];
    return {
      rows: [
        ...stretches.map((stretch) => ({ from: stretch.from_date, label: stretchDates(stretch.from_date, stretch.until_date), detail: stretchDetail(stretch), stretch })),
        ...single.slice(0, SHOWN).map((row) => ({ from: row.dates[0], label: row.label, detail: row.detail, stretch: null })),
      ].sort((a, b) => a.from.localeCompare(b.from)),
      later: Math.max(0, single.length - SHOWN),
    };
  }, [exceptions, onlineOnly, stretches, today, interval, weekStart]);

  const days = fromDate ? Math.round((Date.parse(untilDate) - Date.parse(fromDate)) / 86_400_000) + 1 : 0;
  // Said as she paints; the Worker's own list is what she then answers.
  const booked = fromDate ? bookings.filter((booking) => {
    const date = portoDateKey(new Date(booking.starts_at));
    return booking.status === "confirmed" && Date.parse(booking.starts_at) > now.getTime()
      && fromDate <= date && date <= untilDate && (kind === "closed" || booking.location === "porto");
  }).length : 0;

  function resetForm() {
    setFormOpen(false);
    setPreviewClashes(null);
    setCancelMessage("");
    setNote("");
    setError("");
  }

  async function checkOrSaveStretch() {
    if (busy || !fromDate) return;
    setError("");
    setStatus("");
    setBusy(true);
    try {
      const preview = await previewStretch(token, {
        from_date: fromDate,
        until_date: untilDate,
        kind,
        note: note.trim() || undefined,
      });
      if (preview.clashes.length > 0) {
        setPreviewClashes(preview.clashes);
        return;
      }
      await commitStretch("keep");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Those dates couldn’t be checked.");
    } finally {
      setBusy(false);
    }
  }

  async function commitStretch(clashAction: "keep" | "cancel") {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const result = await createStretch(token, {
        from_date: fromDate,
        until_date: untilDate,
        kind,
        note: note.trim() || undefined,
        clash_action: clashAction,
        ...(clashAction === "cancel" && cancelMessage.trim() ? { message: cancelMessage.trim() } : {}),
      });
      const rangeText = stretchDates(result.from_date, result.until_date);
      const kindText = result.kind === "closed" ? "off" : "online only";
      const cancelSummary = result.cancelled.length
        ? ` ${result.cancelled.length} ${result.cancelled.length === 1 ? "lesson" : "lessons"} cancelled.`
        : result.kept.length
          ? ` ${result.kept.length} booked ${result.kept.length === 1 ? "lesson stays" : "lessons stay"} in place.`
          : "";
      setStatus(`${rangeText} set as ${kindText}.${cancelSummary}`);
      resetForm();
      onStretchesChanged(result.cancelled.length > 0);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Those dates couldn’t be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteStretch(stretch: AdminStretch) {
    if (removingId) return;
    setRemovingId(stretch.id);
    setRefused(null);
    setStatus("");
    try {
      await deleteStretch(token, stretch.id);
      setStatus(`${stretchDates(stretch.from_date, stretch.until_date)} removed.`);
      onStretchesChanged(false);
    } catch (caught) {
      setRefused({ id: stretch.id, text: caught instanceof Error ? caught.message : "Those dates couldn’t be removed." });
    } finally {
      setRemovingId("");
    }
  }

  async function handleRemoveWaitlist(entry: AdminWaitlistEntry) {
    if (removingWaitlistId) return;
    setRemovingWaitlistId(entry.id);
    setRefused(null);
    try {
      await deleteWaitlistEntry(token, entry.id);
      onWaitlistRemoved(entry.id);
    } catch (caught) {
      setRefused({ id: entry.id, text: caught instanceof Error ? caught.message : "That waitlist request couldn’t be removed." });
    } finally {
      setRemovingWaitlistId("");
    }
  }

  const those = previewClashes?.length === 1 ? "it" : "them";
  // Said right over the form's button, or in the row it is about.
  const problem = error ? <p className="teacher-inline-error" role="alert">{error}</p> : null;
  const refusal = (id?: string) => refused && refused.id === id ? <p className="teacher-inline-error" role="alert">{refused.text}</p> : null;
  return (
    <div className="teacher-ahead">
      {clashes.length ? (
        <section className="teacher-ahead__clashes" aria-labelledby="teacher-clashes-title">
          <h3 className="teacher-eyebrow" id="teacher-clashes-title">Clashes</h3>
          <ul className="teacher-lesson-cards">
            {clashes.map(({ booking, reason }) => (
              <BookedLessonCard booking={booking} disabled={false} key={booking.id} note={reason} onOpen={onOpenBooking} onOpenStudent={onOpenStudent} />
            ))}
          </ul>
        </section>
      ) : null}

      <section className="teacher-ahead__upcoming" aria-labelledby="teacher-upcoming-title">
        <div className="teacher-ahead__bar">
          <h3 className="teacher-eyebrow" id="teacher-upcoming-title">Coming up</h3>
          {!formOpen ? (
            <button
              className="teacher-quiet"
              onClick={() => {
                setMonth(monthStart(today));
                setFromDate("");
                setUntilDate("");
                setPreviewClashes(null);
                setError("");
                setRefused(null);
                setStatus("");
                setFormOpen(true);
              }}
              type="button"
            >
              <CalendarRange size={14} aria-hidden="true" />
              Add time off
            </button>
          ) : null}
        </div>

        {status ? (
          <p className="teacher-inline-success teacher-stretch-status" role="status">
            <CheckCircle2 size={16} aria-hidden="true" />
            {status}
          </p>
        ) : null}
        {formOpen ? (
          <form
            className="teacher-form teacher-stretch-form"
            onSubmit={(event) => {
              event.preventDefault();
              void checkOrSaveStretch();
            }}
          >
            <div className="teacher-stretch-form__layout">
              <MonthDays
                disabled={busy}
                earliestMonth={monthStart(today)}
                from={fromDate}
                gridClass={kind === "closed" ? "is-off" : "is-online"}
                id="teacher-stretch-month"
                min={today}
                month={month}
                onMonth={setMonth}
                onPaint={(from, until) => {
                  setFromDate(from);
                  setUntilDate(until);
                  setPreviewClashes(null);
                }}
                today={today}
                until={untilDate}
              />
              <div className="teacher-stretch-form__side">
                <p aria-live="polite" className="teacher-stretch-form__when">
                  {fromDate ? <>
                    <strong>{stretchDates(fromDate, untilDate)}</strong>
                    <span>{[days > 1 ? `${days} days` : "", booked && !previewClashes ? `${booked} ${kind === "closed" ? "" : "in-Porto "}${booked === 1 ? "lesson" : "lessons"} booked` : ""].filter(Boolean).join(" · ")}</span>
                  </> : "Press or drag across the days"}
                </p>
                <Segmented
                  disabled={busy}
                  hideLegend
                  legend="Type"
                  onChange={(value) => {
                    setKind(value);
                    setPreviewClashes(null);
                  }}
                  options={[["closed", "Time off"], ["online_only", "Online only"]]}
                  value={kind}
                />
                <label>
                  <span>Note <span className="teacher-field-optional">(optional)</span></span>
                  <input
                    disabled={busy}
                    maxLength={140}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder={kind === "closed" ? "Holiday" : "Away from Porto"}
                    type="text"
                    value={note}
                  />
                </label>

                {previewClashes ? (
                  <div className="teacher-stretch-clashes" role="region" aria-label="Lessons during these dates">
                    <p className="teacher-hours-warning__lead" role="alert">
                      <AlertCircle size={16} aria-hidden="true" />
                      {previewClashes.length === 1
                        ? `1 ${kind === "online_only" ? "in-Porto " : ""}lesson is already booked during these dates.`
                        : `${previewClashes.length} ${kind === "online_only" ? "in-Porto " : ""}lessons are already booked during these dates.`}
                    </p>
                    <ul className="booking-payment-facts">
                      {previewClashes.map((clash) => (
                        <li key={clash.id}>
                          <strong>{clash.studentName}</strong> · {formatShortDay(clash.startsAt)}, {formatSlotTime(clash.startsAt)}–{formatSlotTime(clash.endsAt)}
                        </li>
                      ))}
                    </ul>
                    <label>
                      <span>Cancellation message <span className="teacher-field-optional">(optional)</span></span>
                      <textarea
                        disabled={busy}
                        maxLength={1000}
                        onChange={(event) => setCancelMessage(event.target.value)}
                        placeholder="I’ll be away on these dates. Shall we find another time?"
                        rows={2}
                        value={cancelMessage}
                      />
                    </label>
                    {problem}
                    <div className="teacher-dialog-actions">
                      <button
                        className="button button--blue button--compact"
                        disabled={busy}
                        onClick={() => void commitStretch("keep")}
                        type="button"
                      >
                        {busy ? "Saving…" : `Keep ${those}`}
                      </button>
                      <button
                        className="button button--coral button--compact"
                        disabled={busy}
                        onClick={() => void commitStretch("cancel")}
                        type="button"
                      >
                        {busy ? "Cancelling…" : `Cancel ${those}`}
                      </button>
                      <CancelEdit disabled={busy} label="Close" onCancel={() => {
                        setPreviewClashes(null);
                        setError("");
                      }} />
                    </div>
                  </div>
                ) : <>
                  {problem}
                  <div className="teacher-dialog-actions">
                    <button className="button button--blue button--compact" disabled={busy || !fromDate} type="submit">
                      {busy ? "Checking…" : kind === "closed" ? "Add time off" : "Add online-only days"}
                    </button>
                    <button className="button button--outline button--compact" disabled={busy} onClick={resetForm} type="button">
                      Cancel
                    </button>
                  </div>
                </>}
              </div>
            </div>
          </form>
        ) : null}

        {rows.length ? (
          <ul className="teacher-stretch-list">
            {rows.map(({ from, label, detail, stretch }) => (
              <li className="teacher-stretch-row" key={stretch?.id ?? `${from} ${detail}`}>
                <button aria-label={`${label}, ${detail}`} className="teacher-stretch-row__go" onClick={() => onGoTo(from)} type="button">
                  <strong>{label}</strong>
                  <span>{detail}</span>
                </button>
                {stretch ? (
                  <button
                    aria-label={`Remove ${label}`}
                    className="teacher-icon-button"
                    disabled={removingId === stretch.id}
                    onClick={() => void handleDeleteStretch(stretch)}
                    title="Remove"
                    type="button"
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                ) : null}
                {refusal(stretch?.id)}
              </li>
            ))}
          </ul>
        ) : null}
        {later ? <p className="teacher-ahead__more">And {later} more later on</p> : null}
      </section>

      {waitlist.length ? (
        <section aria-labelledby="teacher-waitlist-title">
          <h3 className="teacher-eyebrow" id="teacher-waitlist-title">Waitlist · {waitlist.length}</h3>
          <ul className="teacher-stretch-list">
            {waitlist.map((entry) => (
              <li className="teacher-stretch-row" key={entry.id}>
                <div className="teacher-waitlist-row__info">
                  <strong>{entry.name || entry.email}</strong>
                  <span>{formatWaitlistPreference(entry)}</span>
                </div>
                <button
                  aria-label={`Clear waitlist request for ${entry.name || entry.email}`}
                  className="teacher-icon-button"
                  disabled={removingWaitlistId === entry.id}
                  onClick={() => void handleRemoveWaitlist(entry)}
                  title="Clear"
                  type="button"
                >
                  <X size={15} aria-hidden="true" />
                </button>
                {refusal(entry.id)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
