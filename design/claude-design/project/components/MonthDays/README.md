# MonthDays

One month to press, or to paint across from the first day to the last: time off, online-only days and a lesson’s date.

**Markup:** `<div class="teacher-month"><div class="teacher-month-heading">…</div><div class="teacher-month-grid teacher-month-grid--run" role="group"><button class="teacher-month-day is-from" data-day="2026-12-21"><span class="teacher-month-date">21</span></button>…</div></div>`; `is-from`, `is-until` and `aria-pressed` paint the run.

- Each day is a `raised` tile, 44px or taller, on the card’s `sheet`; the days of the months either side lie flat, and the ones that can’t be chosen rest at 60%. Today keeps its small blob, `blue-deep`, or cream on a chosen day.
- Where a run is painted its first and last day fill with `blue-deep`, and the days between take the timetable’s own mark: `lavender-soft` with the drawn hatch for time off, `online-only` for online only.
- One press takes one day and a second press the last. Dragging paints as it goes, and either end already painted can be dragged on its own. With the keyboard, arrows walk the days and Shift carries the run along.
- The pager is the one every page of Inês’s uses, at the heading’s right edge.
- Never a date field, and never two of them for a from and an until (21 December 2026, Dan: “rather than date selecter”).

## Write

```tsx
<MonthDays id="time-off-month" month={month} today={today} earliestMonth={thisMonth} from={from} until={until} onMonth={setMonth} onPaint={setRun} />
```

`onPick` for one day, `onPaint` for a run; `dayClass` adds a caller’s own marks, such as the days with free times.

## Source

- `src/components/teacher/MonthDays.tsx#MonthDays`
- `src/app/schedule/teacher-schedule.css`, find `.teacher-month-grid--run`
