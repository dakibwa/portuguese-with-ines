# Timetable

Inês's week in hours: a calm column per day with lessons as blue blocks, lunch hatched, and hours off shaded, beside a sticky desktop right-hand inspector and overview rail.

**Markup:** `.teacher-week-layout` pairs `.teacher-week` (with `.teacher-week-title`, `Edit hours`, the pager, and `.teacher-timetable` of `.teacher-day-cell` columns holding `.teacher-calendar-lesson` blocks) with `.teacher-week-rail` (non-modal `.teacher-lesson-dialog--panel`, `NextLesson`, and `NeedsYou`).

- The grid sits on `raised` with `rule-soft` hours and day lines, inside a `squiggle-panel` edge. Today's date is a `blue-deep` tile; a day with lessons carries a coral dot.
- Normal view keeps day headers clean (no per-day switches). Clicking an open slot opens the in-place `QuickAddLesson` dialog right on Timetable; clicking a lesson opens it in the non-modal right rail on desktop without shifting the grid (or a dialog sheet on phone); desktop mouse drag-to-move previews the drop target and preserves Undo.
- `Edit hours` opens a unified mode (`This week` | `Every week`) with auto-save and 5-second Undo, revealing per-day `Day off` and `Online only` switches in `This week` and weekly painting + `Set exact hours` in `Every week`.
- A lesson is a `blue-deep` block (`squiggle-field`) with its time range and the student's name in `paper-light`, a globe or a little person for where, and a Meet button. A lesson she added herself (`teacher-calendar-lesson--added`) is `lavender-soft` with a dashed edge and an `Added` tag (`tag-label`); a lesson in Porto (`--porto`) carries a 3px `coral` left edge; a no-show is marked as such.
- Lunch and breaks are hatched in `lavender` with their name; hours outside her weekly hours are shaded.
- The week title is `week-title` (`7 – 13 September`; a date range keeps its spaces, a time range closes up).
- On a phone the days run as a row of tabs over one day's column, with `NextLesson` and `NeedsYou` above.

## Write

Drawn by `WeeklyTimetable` (`src/components/teacher/WeeklyTimetable.tsx`) and `QuickAddLesson` (`src/components/teacher/QuickAddLesson.tsx`) in `TeacherSchedule`: change it there.

## Source

- `src/components/teacher/WeeklyTimetable.tsx#WeeklyTimetable`
- `src/components/teacher/QuickAddLesson.tsx#QuickAddLesson`
- `src/components/TeacherSchedule.tsx`, find `<WeeklyTimetable`
