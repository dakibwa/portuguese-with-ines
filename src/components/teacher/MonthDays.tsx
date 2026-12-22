"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { flushSync } from "react-dom";
import { MonthLabel, TeacherPager } from "@/components/teacher/TeacherPager";
import { dateLabel, mondayOf, shiftDate, WEEKDAYS } from "@/lib/teacher-calendar";

export const monthStart = (date: string) => `${date.slice(0, 7)}-01`;
export const shiftMonth = (month: string, amount: number) => {
  const date = new Date(`${month}T12:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + amount);
  return date.toISOString().slice(0, 10);
};

/**
 * One month to choose from: a day, or with `onPaint` a run of them, painted
 * across from the first to the last (21 December 2026, Dan: something cleverer
 * than two date boxes). A press takes one day and a second press the last; an
 * end already painted can be dragged on its own.
 */
export function MonthDays({ id, month, today, earliestMonth, min, from, until, disabled, gridClass = "", dayClass, onMonth, onPick, onPaint }: {
  id: string;
  /** The month in view, as its first day. */
  month: string;
  today: string;
  /** As far back as the arrows turn. */
  earliestMonth: string;
  /** Days before it are shown but can't be chosen. */
  min?: string;
  /** What is chosen; the same date twice for one day. */
  from: string;
  until: string;
  disabled?: boolean;
  gridClass?: string;
  dayClass?: (date: string) => string;
  onMonth: (month: string) => void;
  onPick?: (date: string) => void;
  onPaint?: (from: string, until: string) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState(from || today);
  /** The first day of a run, pressed and waiting for its last. */
  const [begun, setBegun] = useState("");
  const brush = useRef<{ anchor: string; start: string; at: string; before: [string, string] } | null>(null);
  const painted = useRef(false);

  const currentMonth = monthStart(today);
  const start = mondayOf(month);
  const end = shiftDate(mondayOf(shiftDate(shiftMonth(month, 1), -1)), 6);
  const earliest = min ?? mondayOf(earliestMonth);
  const dates: string[] = [];
  for (let key = start; key <= end; key = shiftDate(key, 1)) dates.push(key);
  const focusDate = dates.includes(focused) ? focused : dates.find((date) => date >= earliest) ?? dates[0];

  function turn(to: string) {
    if (disabled || to < earliestMonth) return;
    onMonth(to);
    setFocused(to === currentMonth ? today : to);
  }

  const paint = (a: string, b: string) => a < b ? onPaint?.(a, b) : onPaint?.(b, a);

  function press(date: string) {
    setFocused(date);
    if (!onPaint) {
      if (!date.startsWith(month.slice(0, 7))) onMonth(monthStart(date));
      onPick?.(date);
    } else if (begun) {
      paint(begun, date);
      setBegun("");
    } else {
      paint(date, date);
      setBegun(date);
    }
  }

  function walk(event: KeyboardEvent<HTMLButtonElement>, date: string) {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : event.key === "ArrowDown" ? 7 : event.key === "ArrowUp" ? -7 : null;
    if (step === null) return;
    event.preventDefault();
    const candidate = shiftDate(date, step);
    const next = candidate < earliest ? earliest : candidate;
    // The day is drawn and holds the keyboard before the next key lands, so an
    // arrow held down walks on from where it is.
    flushSync(() => {
      // Shift carries the run along, as it does over text.
      if (onPaint && event.shiftKey && from) {
        paint(date === from ? until : from, next);
        setBegun("");
      }
      setFocused(next);
      if (!dates.includes(next)) onMonth(monthStart(next));
    });
    grid.current?.querySelector<HTMLButtonElement>(`[data-day="${next}"]`)?.focus({ preventScroll: true });
  }

  const dayUnder = (event: PointerEvent) =>
    document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-day]")?.dataset.day;

  const brushes = onPaint ? {
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
      painted.current = false;
      const date = dayUnder(event);
      if (disabled || event.button || !date || date < earliest) return;
      const anchor = from === until ? date : date === from ? until : date === until ? from : date;
      brush.current = { anchor, start: date, at: date, before: [from, until] };
    },
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
      // Let go outside the month, before it reached another day: nothing here heard it.
      if (!event.buttons) brush.current = null;
      const held = brush.current;
      const date = held ? dayUnder(event) : undefined;
      if (!held || !date || date < earliest || date === held.at) return;
      if (!painted.current) event.currentTarget.setPointerCapture(event.pointerId);
      painted.current = true;
      held.at = date;
      setBegun("");
      paint(held.anchor, date);
    },
    onPointerUp: () => {
      brush.current = null;
      // The press that ends a run is not a press on the day it ends at.
      setTimeout(() => { painted.current = false; }, 0);
    },
    onPointerCancel: () => {
      if (painted.current && brush.current) onPaint(...brush.current.before);
      brush.current = null;
      painted.current = false;
    },
  } : {};

  return (
    <div className="teacher-month">
      <div className="teacher-month-heading">
        <h3 aria-live="polite" id={id} ref={heading} tabIndex={-1}><MonthLabel month={month} /></h3>
        <TeacherPager
          away={month !== currentMonth}
          disabled={disabled}
          headingRef={heading}
          hidePrevious={month <= earliestMonth}
          onCurrent={() => turn(currentMonth)}
          onNext={() => turn(shiftMonth(month, 1))}
          onPrevious={() => turn(shiftMonth(month, -1))}
          unit="month"
        />
      </div>
      <div aria-labelledby={id} className={`teacher-month-grid${onPaint ? " teacher-month-grid--run" : ""}${gridClass ? ` ${gridClass}` : ""}`} ref={grid} role="group" {...brushes}>
        {WEEKDAYS.map((day) => <span aria-hidden="true" className="teacher-month-weekday" key={day.value}>{day.short}</span>)}
        {dates.map((date) => {
          const chosen = Boolean(from) && from <= date && date <= until;
          const classes = [
            "teacher-month-day",
            date.startsWith(month.slice(0, 7)) ? "" : "is-outside",
            date < today ? "is-past" : "",
            chosen && date === from ? "is-from" : "",
            chosen && date === until ? "is-until" : "",
            dayClass?.(date) ?? "",
          ];
          return (
            <button
              aria-current={date === today ? "date" : undefined}
              aria-label={dateLabel(date)}
              aria-pressed={chosen}
              className={classes.filter(Boolean).join(" ")}
              data-day={date}
              disabled={disabled || date < earliest}
              key={date}
              onClick={() => { if (!painted.current) press(date); }}
              onKeyDown={(event) => walk(event, date)}
              tabIndex={date === focusDate ? 0 : -1}
              type="button"
            >
              <span className={`teacher-month-date${date === today ? " today-pill" : ""}`}>{Number(date.slice(-2))}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
