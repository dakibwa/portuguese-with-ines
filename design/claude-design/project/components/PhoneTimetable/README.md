# PhoneTimetable

Inês’s timetable on a phone: the days as a row of dates, one day’s hours beneath.

**Markup:** as Timetable, at phone width.

- Today’s date is the blue tile and the chosen day is `lavender`. A day with lessons wears the booked hatch, which the key names `Day with lessons`.
- The day scrolls in its own box under the dates, opening at her first teaching hour or lesson.
- A lesson block keeps its name, time and Meet button, here with its word. Only a very long name is cut short.
- The title shortens to `Dec 2026` (`Dec` up to 384px), so it, `Edit hours` and the arrows share one row.

## Write

Drawn by `WeeklyTimetable` (`src/components/teacher/WeeklyTimetable.tsx`) in `TeacherSchedule`: change it there. The phone layout is the same component up to 600px wide.

## Source

- `src/components/teacher/WeeklyTimetable.tsx#WeeklyTimetable`
- `src/components/TeacherSchedule.tsx`, find `<WeeklyTimetable`
