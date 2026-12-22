"use client";

import { HOME_CLOCK, TUTOR_CITY } from "@/lib/tutor";
import { useEffect, useRef, useState } from "react";
import { TimeSlider } from "@/components/Slider";
import { MonthDays, monthStart, shiftMonth } from "@/components/teacher/MonthDays";
import { fetchAvailability, forgetAvailability, formatSlotTime, portoDateKey, type AvailabilityResponse } from "@/lib/booking-api";
import { dateLabel, minuteLabel, parseMinute, shiftDate, shortDateLabel } from "@/lib/teacher-calendar";

/** What she picked. A day alone leaves the form its own time. */
type When = { date: string; time?: string; startAt?: string };

/** How far back she can record a lesson she has already had. */
const MONTHS_BACK = 12;
/** Where a day's track begins: before it, today has nothing behind it yet. */
const FIRST_TIME = 6 * 60;

/**
 * A date and its times: the advertised free ones from today, and any time of
 * a day already had, back a year (15 October 2026, Dan: she records lessons
 * that have happened), on a slider. A lesson being moved keeps its time from
 * day to day, and can take any other.
 */
export function LessonDatePicker({ token, lessonType, location, date, time, startAt = "", idPrefix, disabled, refresh = 0, moving = false, onChange }: {
  token: string;
  lessonType: string;
  /** Where it is, when only some of her hours are for that. */
  location?: "online" | "porto";
  date: string;
  time: string;
  startAt?: string;
  idPrefix: string;
  disabled: boolean;
  refresh?: number;
  /** An existing lesson, on its own date and time until she picks another. */
  moving?: boolean;
  onChange: (when: When) => void;
}) {
  const [now] = useState(() => new Date());
  const today = portoDateKey(now);
  const currentMonth = monthStart(today);
  const [month, setMonth] = useState(() => monthStart(date || today));
  const [retry, setRetry] = useState(0);
  const [reply, setReply] = useState<{ key: string; slots: AvailabilityResponse["slotsByDate"]; error: boolean } | null>(null);
  // The slider stays once she has used it, even as it passes a free time.
  const [sliding, setSliding] = useState(false);
  const firstRead = useRef(true);
  const requestKey = `${token}|${lessonType}|${location}|${month}|${refresh}|${retry}`;
  // A month wholly past has no free times to ask for.
  const pastMonth = month < currentMonth;
  const current = pastMonth ? { slots: {}, error: false } : reply?.key === requestKey ? reply : null;
  const slots: AvailabilityResponse["slotsByDate"] = current?.slots ?? {};
  const dayInView = Boolean(date && date.startsWith(month.slice(0, 7)));
  // Once the month's times are known, the days that have some are cream.
  const timesKnown = Boolean(current && !current.error && !pastMonth);
  const free = dayInView ? slots[date] ?? [] : [];
  const isChosen = (slot: { startAt: string }) => startAt ? slot.startAt === startAt : time === formatSlotTime(slot.startAt);
  const gone = dayInView && date < today;
  const soFar = dayInView && date === today ? Math.floor(parseMinute(formatSlotTime(now.toISOString())) / 15) * 15 : 0;
  const slider = dayInView && Boolean(time) && (gone || Boolean(current) && (sliding || !free.some(isChosen)));

  useEffect(() => {
    if (pastMonth) return;
    const controller = new AbortController();
    if (firstRead.current) { forgetAvailability(); firstRead.current = false; }
    fetchAvailability(lessonType, month, shiftDate(shiftMonth(month, 1), -1), controller.signal, { session: token, teacher: true, location })
      .then(data => {
        if (!controller.signal.aborted) setReply({ key: requestKey, slots: data.slotsByDate, error: false });
      })
      .catch(() => {
        if (!controller.signal.aborted) setReply({ key: requestKey, slots: {}, error: true });
      });
    return () => controller.abort();
  }, [token, lessonType, location, month, requestKey, pastMonth]);

  return <fieldset className="teacher-manual-choice teacher-lesson-picker">
    <legend>Choose a date and time</legend>
    <div className="teacher-lesson-picker__layout">
      <div>
        <MonthDays
          dayClass={day => slots[day]?.length ? "has-times" : ""}
          disabled={disabled}
          earliestMonth={[shiftMonth(currentMonth, -MONTHS_BACK), monthStart(date || today)].sort()[0]}
          from={date}
          gridClass={timesKnown ? "knows-times" : ""}
          id={`${idPrefix}-month`}
          month={month}
          onMonth={setMonth}
          onPick={day => {
            setSliding(false);
            onChange(moving || day < today ? { date: day } : { date: day, time: "" });
          }}
          today={today}
          until={date}
        />
        {/* Every mark on the month is in its key: a cream day has times free. */}
        <div className="teacher-month-key">
          {timesKnown ? <span><i className="is-free" aria-hidden="true" /> Times available ({HOME_CLOCK})</span> : null}
        </div>
      </div>
      <div className="teacher-lesson-picker__times" aria-live="polite">
        {/* The legend already asks for a day: until one is chosen this
            column is empty, and once it is, the day names its times. */}
        {dayInView ? <h4>{shortDateLabel(date)}</h4> : null}
        {gone ? null : !current ? <p role="status">Checking available times…</p> : current.error ? <div className="teacher-inline-error" role="alert">
          <p>Available times couldn’t be checked.</p>
          <button className="button button--outline button--small" disabled={disabled} onClick={() => { forgetAvailability(); setRetry(value => value + 1); }} type="button">Try again</button>
        </div> : free.length ? <div className="teacher-lesson-picker__slots" aria-label={`Available times in ${TUTOR_CITY}`}>
          {free.map(slot => <button
            aria-label={`${formatSlotTime(slot.startAt)} ${HOME_CLOCK}`}
            aria-pressed={isChosen(slot)}
            className="teacher-lesson-picker__slot"
            disabled={disabled}
            key={slot.startAt}
            onClick={() => {
              setSliding(false);
              onChange({ date: portoDateKey(new Date(slot.startAt)), time: formatSlotTime(slot.startAt), startAt: slot.startAt });
            }}
            type="button"
          >{formatSlotTime(slot.startAt)}</button>)}
        </div> : dayInView && !slider ? <p>No available times. Choose another day.</p> : null}
        {slider ? <TimeSlider
          disabled={disabled}
          labels={[`Time in ${TUTOR_CITY}`]}
          latest={!moving && parseMinute(time) <= soFar ? soFar : undefined}
          onChange={([next]) => {
            setSliding(true);
            onChange({ date, time: next });
          }}
          times={[time]}
        /> : dayInView && current && (moving || soFar > FIRST_TIME) ? <button
          className="teacher-quiet"
          disabled={disabled}
          onClick={() => {
            setSliding(true);
            onChange({ date, time: time || minuteLabel(soFar) });
          }}
          type="button"
        >{moving ? "Another time" : "Earlier today"}</button> : null}
        {/* Said only while the month shown is another: in view, the day and
            its pressed time already say it. */}
        {date && time && !dayInView ? <p className="teacher-lesson-picker__chosen">Chosen: <strong>{dateLabel(date, { day: "numeric", month: "short" })}, {time}</strong><br />{HOME_CLOCK}</p> : null}
      </div>
    </div>
  </fieldset>;
}
