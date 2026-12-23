# StudentProfile

A student’s card opened on their profile: who they are, how far they have got and what she can do at the top, then their details, price and plan as raised rows beside their lessons.

**Markup:** `li.teacher-setup.teacher-student.is-open`: `.teacher-setup__header` (splat and name in `button.teacher-setup__profile`, `.teacher-student__checks`, `.teacher-student__actions`, the close cross), then `.teacher-dashboard` in `.teacher-setup__body`: `.profile-balance` when a payment needs checking, `.teacher-facts` of `.teacher-fact` rows (`Details`, `Price`, `Every lesson`, `Plan`), and `.teacher-history` (`Upcoming`, `Past & cancelled`).

- The name is Beth Ellen, the lessons and hours taught beneath it; the checks (`Signed in`, `Card saved`, `Paid up`) and the cross end its line. The actions share the row beneath: the one next step first, the rest `--outline`; with nothing waiting, `Add a lesson` is the blue one. A single payment notice takes the full width.
- Each row is `raised`, `squiggle-field`, `gap-row` apart. In Details and Price the label button reaches across the values and a pencil ends the line; the `WhatsApp`, `Call` and `Email` chips stay pressable on their own. The plan is typed straight into its row and saves itself. With `Homework & notes` on in Settings it is their `Profile`, first in the column, a pencil at its end and her notes beneath: `StudentNotes`.
- `Paintings` ends the column once they have kept one: the idioms as they painted them, small, each over its phrase, newest first (`PaintingWall`).
- Pressed, Details or Price lies flat and its fields are what is raised, with a tick and a cross.
- From 42rem of the card’s own width the rows are a column beside the lessons; from 30rem they pair up above them, an odd one out taking the whole line as the Plan does. In a window under 960px it is `PhoneStudentCard`.
- Use the space: the card is as tall as what is in it, the actions on one row where they fit (Dan’s complaint of 9 Nov 2026 was wasted space on this profile).
- A lesson is a line under a fine rule, not a card: day and time, its facts as dabs, `Already paid` at its end. Its state is plain words, `Happening now` in `blue-deep` and the rest in `lavender-ink`. Pressed, it opens in place as a `raised` tile. What every lesson shares is said once, in `Every lesson`.
- A weekly run is one line with `Change`, `Pause` or `Resume`, `Cancel` and `Show weeks`; a paused run with no lessons to come stays, with `Resume`. `Pause` slides from one week to twelve, each ending on a Sunday (`11 Oct · 2 weeks`), then `No end date`; the line then ends `Paused until 11 Oct`. The run starts again only when `Resume` is pressed, whatever the date.
- `Delete student` is there only for someone with no lessons, payments or saved card. It asks where it stands (`AskFirst`): the question and what goes at the left, `Yes, delete student` and `Cancel` at the right; `Escape` puts the button back with the focus on it.

## Write

Drawn by `StudentDashboard` (`src/components/teacher/StudentDashboard.tsx`), opened from a student’s row (`StudentSetupRow`): change it there.

## Source

- `src/components/teacher/StudentDashboard.tsx#StudentDashboard`
- `src/components/teacher/StudentSetupRow.tsx`, find `<StudentDashboard`
