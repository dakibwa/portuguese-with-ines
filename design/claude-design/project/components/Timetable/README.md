# Timetable

Inês’s week in hours: a calm column per day with lessons as blue blocks, her weekly hours washed lilac, lunch and time off hatched, beside a column with the lesson she opened, what needs her and what is coming up.

**Markup:** `.teacher-week-layout` pairs `.teacher-week-main`, which holds `.teacher-week`, with `.teacher-week-side`: `.teacher-week-rail` (non-modal `.teacher-lesson-dialog--panel`, `NextLesson` and `NeedsYou`), then `.teacher-ahead` (`Clashes`, `Coming up` with `Add time off`, `Waitlist`). The week is `.teacher-week-toolbar` (`.teacher-week-title`, `Edit hours`, the pager), then `.teacher-timetable`: a row of `.teacher-day-cell` dates over `.teacher-time-day` columns, which hold `.teacher-time-slot` buttons and `.teacher-calendar-lesson` blocks. Under it stands the key.

- From 1040px the side column stays in view beside the week. Narrower, and while hours are edited, the next lesson and what needs her come first and `.teacher-ahead` follows the week.
- The grid sits on `raised` with `rule-soft` hours and day lines, in a 1px `rule` edge, `squiggle-field`. Her weekly hours are washed lilac and the rest stays cream; online-only time is `online-only`. Today’s date is a `blue-deep` tile; the hours of past days fade, their lessons don’t.
- The title is the month in `week-title` (`December 2026`). `This week` joins the arrows only when she is on another week.
- Normal view keeps day headers clean (no per-day switches). Clicking an open slot opens the in-place `QuickAddLesson` dialog right on Timetable; clicking a lesson opens it in the non-modal right rail from 1040px without shifting the grid (a dialog when narrower); desktop mouse drag-to-move previews the drop target and preserves Undo.
- `Edit hours` opens a unified mode (`One week` | `Every week`) with auto-save and 5-second Undo, and becomes `Done`. `One week` has `Day off` and `Online only` switches on each day from today, and pressing a time offers `Time off`, `Online only` or `Extra hours`; `Every week` has weekly painting + `Set exact hours`.
- A lesson is a `blue-deep` block with a cut of its own: its time range and the student’s name in `paper`, a globe or a little person for where, and its call as a cream pill, the camera alone. A lesson she added herself (`teacher-calendar-lesson--added`) is `lavender-soft` with a dashed `lavender-ink` edge and an `Added` tag (`tag-label`); a no-show is `lavender-ink` with a `coral-action` `No-show` tag.
- Lunch and breaks are hatched in `lavender-ink` with their name, as a whole day off is; time off on one date is hatched more closely. A day off’s note stands clear of a lesson that starts the day.
- A Saturday or Sunday with nothing on it folds to a 44px strip that opens when pressed.
- On a phone the days run as a row of tabs over one day’s column (`PhoneTimetable`), with `NextLesson` and `NeedsYou` above.

## Write

Drawn by `WeeklyTimetable` (`src/components/teacher/WeeklyTimetable.tsx`), `QuickAddLesson` (`src/components/teacher/QuickAddLesson.tsx`) and `TimeAhead` (`src/components/teacher/TimeAhead.tsx`) in `TeacherSchedule`, which draws the toolbar itself: change it there.

## Source

- `src/components/teacher/WeeklyTimetable.tsx#WeeklyTimetable`
- `src/components/teacher/QuickAddLesson.tsx#QuickAddLesson`
- `src/components/teacher/TimeAhead.tsx#TimeAhead`
- `src/components/TeacherSchedule.tsx`, find `<WeeklyTimetable`
