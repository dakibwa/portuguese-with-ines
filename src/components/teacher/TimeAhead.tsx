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
import { formatShortDay, formatSlotTime } from "@/lib/booking-api";
import { dateLabel, shiftDate, timeAhead, timeOffClashes } from "@/lib/teacher-calendar";
import { BookedLessonCard } from "@/components/teacher/BookedLessonCard";
import { IN_PERSON } from "@/lib/tutor";

/** Stretches shown, beyond which `And 3 more later on` stands for the rest. */
const SHOWN = 4;

const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function formatStretchDates(fromDate: string, untilDate: string) {
  const from = dateLabel(fromDate, { day: "numeric", month: "short" });
  if (fromDate === untilDate) return from;
  const until = dateLabel(untilDate, { day: "numeric", month: "short" });
  return `${from} – ${until}`;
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
 * - `Coming up`: upcoming time off, multi-day stretches (holidays / online-only)
 *   with inline add/remove and clash preview (`Keep them` / `Cancel them`),
 *   and quiet waitlist entries when anyone is waiting for an opening.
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
  const [fromDate, setFromDate] = useState(today);
  const [untilDate, setUntilDate] = useState(shiftDate(today, 3));
  const [note, setNote] = useState("");
  const [cancelMessage, setCancelMessage] = useState("");
  const [previewClashes, setPreviewClashes] = useState<StretchClash[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [removingId, setRemovingId] = useState("");
  const [removingWaitlistId, setRemovingWaitlistId] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  const clashes = useMemo(
    () => timeOffClashes(bookings, exceptions, onlineOnly, now),
    [bookings, exceptions, onlineOnly, now],
  );
  const ahead = useMemo(() => {
    const nextWeek = shiftDate(weekStart, 7);
    const before = today < weekStart
      ? timeAhead(exceptions, onlineOnly, today, interval, shiftDate(weekStart, -1))
      : [];
    return [...before, ...timeAhead(exceptions, onlineOnly, nextWeek > today ? nextWeek : today, interval)];
  }, [exceptions, onlineOnly, today, interval, weekStart]);

  function resetForm() {
    setFormOpen(false);
    setPreviewClashes(null);
    setCancelMessage("");
    setNote("");
    setError("");
  }

  async function checkOrSaveStretch() {
    if (busy) return;
    setError("");
    setStatus("");
    if (!fromDate || !untilDate || untilDate < fromDate) {
      setError("Choose an end date on or after the start date.");
      return;
    }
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
      const rangeText = formatStretchDates(result.from_date, result.until_date);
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
      setError(caught instanceof Error ? caught.message : "That date stretch couldn’t be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteStretch(stretch: AdminStretch) {
    if (removingId) return;
    setRemovingId(stretch.id);
    setError("");
    setStatus("");
    try {
      await deleteStretch(token, stretch.id);
      setStatus(`${formatStretchDates(stretch.from_date, stretch.until_date)} removed.`);
      onStretchesChanged(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "That date stretch couldn’t be removed.");
    } finally {
      setRemovingId("");
    }
  }

  async function handleRemoveWaitlist(entry: AdminWaitlistEntry) {
    if (removingWaitlistId) return;
    setRemovingWaitlistId(entry.id);
    setError("");
    try {
      await deleteWaitlistEntry(token, entry.id);
      onWaitlistRemoved(entry.id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "That waitlist request couldn’t be removed.");
    } finally {
      setRemovingWaitlistId("");
    }
  }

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

      <section className="teacher-ahead__stretches" aria-labelledby="teacher-stretches-title">
        <div className="teacher-ahead__bar">
          <h3 className="teacher-eyebrow" id="teacher-stretches-title">Holidays &amp; online-only</h3>
          {!formOpen ? (
            <button
              className="teacher-quiet"
              onClick={() => {
                setFromDate(today);
                setUntilDate(shiftDate(today, 3));
                setPreviewClashes(null);
                setError("");
                setStatus("");
                setFormOpen(true);
              }}
              type="button"
            >
              <CalendarRange size={14} aria-hidden="true" />
              Add date stretch
            </button>
          ) : null}
        </div>

        {status ? (
          <p className="teacher-inline-success teacher-stretch-status" role="status">
            <CheckCircle2 size={16} aria-hidden="true" />
            {status}
          </p>
        ) : null}
        {error ? (
          <p className="teacher-inline-error" role="alert">{error}</p>
        ) : null}

        {formOpen ? (
          <form
            className="teacher-form teacher-stretch-form"
            onSubmit={(event) => {
              event.preventDefault();
              void checkOrSaveStretch();
            }}
          >
            <fieldset className="teacher-manual-choice">
              <legend>Type</legend>
              <div className={`segmented${kind === "online_only" ? " segmented--second" : ""}`}>
                <span aria-hidden="true" className="segmented__thumb" />
                {([["closed", "Time off"], ["online_only", "Online only"]] as const).map(([value, label]) => (
                  <label className={kind === value ? "is-active" : ""} key={value}>
                    <input
                      checked={kind === value}
                      disabled={busy}
                      name="teacher-stretch-kind"
                      onChange={() => {
                        setKind(value);
                        setPreviewClashes(null);
                      }}
                      type="radio"
                      value={value}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="teacher-stretch-form__dates">
              <label>
                <span>From</span>
                <input
                  disabled={busy}
                  min={today}
                  onChange={(event) => {
                    const next = event.target.value;
                    setFromDate(next);
                    if (untilDate < next) setUntilDate(next);
                    setPreviewClashes(null);
                  }}
                  required
                  type="date"
                  value={fromDate}
                />
              </label>
              <label>
                <span>Until</span>
                <input
                  disabled={busy}
                  min={fromDate || today}
                  onChange={(event) => {
                    setUntilDate(event.target.value);
                    setPreviewClashes(null);
                  }}
                  required
                  type="date"
                  value={untilDate}
                />
              </label>
              <label className="teacher-stretch-form__note">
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
            </div>

            {previewClashes ? (
              <div className="teacher-stretch-clashes" role="region" aria-label="Lessons during these dates">
                <p className="teacher-hours-warning__lead">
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
                <label className="teacher-stretch-form__cancel-msg">
                  <span>Cancellation message <span className="teacher-field-optional">(if cancelling, optional)</span></span>
                  <textarea
                    disabled={busy}
                    maxLength={1000}
                    onChange={(event) => setCancelMessage(event.target.value)}
                    placeholder="I’ll be away on these dates. Shall we find another time?"
                    rows={2}
                    value={cancelMessage}
                  />
                </label>
                <div className="teacher-dialog-actions">
                  <button
                    className="button button--blue button--compact"
                    disabled={busy}
                    onClick={() => void commitStretch("keep")}
                    type="button"
                  >
                    {busy ? "Saving…" : "Keep them"}
                  </button>
                  <button
                    className="button button--coral button--compact"
                    disabled={busy}
                    onClick={() => void commitStretch("cancel")}
                    type="button"
                  >
                    {busy ? "Cancelling…" : "Cancel them"}
                  </button>
                  <button
                    className="button button--outline button--compact"
                    disabled={busy}
                    onClick={resetForm}
                    type="button"
                  >
                    Back
                  </button>
                </div>
              </div>
            ) : (
              <div className="teacher-dialog-actions">
                <button className="button button--coral button--compact" disabled={busy} type="submit">
                  {busy ? "Checking…" : kind === "closed" ? "Add time off" : "Add online-only dates"}
                </button>
                <button className="button button--outline button--compact" disabled={busy} onClick={resetForm} type="button">
                  Cancel
                </button>
              </div>
            )}
          </form>
        ) : null}

        {stretches.length ? (
          <ul className="teacher-stretch-list">
            {stretches.map((stretch) => (
              <li className="teacher-stretch-row" key={stretch.id}>
                <button
                  className="teacher-stretch-row__go"
                  onClick={() => onGoTo(stretch.from_date)}
                  type="button"
                >
                  <strong>{formatStretchDates(stretch.from_date, stretch.until_date)}</strong>
                  <span>
                    {stretch.kind === "closed" ? "Time off" : "Online only"}
                    {stretch.note ? ` · ${stretch.note}` : ""}
                  </span>
                </button>
                <button
                  aria-label={`Remove ${formatStretchDates(stretch.from_date, stretch.until_date)}`}
                  className="teacher-icon-button"
                  disabled={removingId === stretch.id}
                  onClick={() => void handleDeleteStretch(stretch)}
                  title="Remove"
                  type="button"
                >
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      {ahead.length ? (
        <section className="teacher-ahead__upcoming" aria-labelledby="teacher-upcoming-title">
          <h3 className="teacher-eyebrow" id="teacher-upcoming-title">Coming up</h3>
          <ul>
            {ahead.slice(0, SHOWN).map((row) => (
              <li key={`${row.dates[0]} ${row.detail}`}>
                <button aria-label={`${row.label}, ${row.detail}`} onClick={() => onGoTo(row.dates[0])} type="button">
                  <strong>{row.label}</strong>
                  <span>{row.detail}</span>
                </button>
              </li>
            ))}
          </ul>
          {ahead.length > SHOWN ? <p className="teacher-ahead__more">And {ahead.length - SHOWN} more later on</p> : null}
        </section>
      ) : null}

      {waitlist.length ? (
        <section className="teacher-ahead__waitlist" aria-labelledby="teacher-waitlist-title">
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
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
