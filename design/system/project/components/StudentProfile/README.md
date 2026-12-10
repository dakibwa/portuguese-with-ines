# StudentProfile

A student's card opened on their profile: their three checks and what she can do on the top row, then their details, price and plan, each a raised row with a pencil to edit, beside their lessons.

**Markup:** the open `li.teacher-student` (the `student-card` container): the checks and actions on its top row and a close button, then `.teacher-facts` holding a `.teacher-fact` each for Details (email, phone, NIF, where they live), Price (each length's price), Every lesson (what all their lessons share) and Plan, beside `.teacher-history`, their lessons (`No lessons recorded yet.` until there are some).

- Each fact is a row like a lesson beside it: `raised`, `squiggle-field`, a 1px `rule-soft` edge, `gap-row` apart. Its name is in `eyebrow-label` with a 13px pencil at the row's end, and what it is stands beneath as plain lines. Never loose words on the sheet (rule `details-are-rows`).
- Pressed, a row lies flat on the sheet and its fields are what is raised, with a tick and a cross.
- From 58rem of the card's own width the rows are a column beside the lessons, and `Upcoming` stands level with the first row's name; from 34rem they pair up above the lessons, an odd one out taking the whole line as the Plan does; narrower they stack. Under 30rem the actions wrap.
- Use the space: the card is as tall as what is in it, the actions on one row where they fit, the contact and the heading on one row (Dan's complaint of 9 Nov 2026 was wasted space on this profile).
- A lesson row is `raised`, `squiggle-field`: date and time, a status pill (`Happening now` in blue), the dabs (Online, 60 mins, Payment scheduled) and a lilac `Homework`. What every lesson shares moves out of the rows into `Every lesson`.
- Only what needs her eye is a dab: their own price, lessons paid by hand, a come-back email sent.

## Write

Drawn by `StudentDashboard` (`src/components/teacher/StudentDashboard.tsx`), opened from a student’s row (`StudentSetupRow`): change it there.

## Source

- `src/components/teacher/StudentDashboard.tsx#StudentDashboard`
- `src/components/teacher/StudentSetupRow.tsx`, find `<StudentDashboard`
