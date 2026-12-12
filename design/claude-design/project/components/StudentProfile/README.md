# StudentProfile

A student's card opened on their profile: their name, taught glance line, three checks and actions on the top row, then their details (with 1-tap WhatsApp/Call/Email links), price, every-lesson summary and click-straight-in autosaving plan as raised rows, beside their lessons (with inline `Change` and `Pause`/`Resume` on weekly runs).

**Markup:** the open `li.teacher-student` (the `student-card` container): the identity (with `.teacher-student__taught`), checks, actions and close button on its top row, then `.teacher-facts` holding a `.teacher-fact` each for Details (clickable email/phone + `.teacher-contact-links` + NIF/residence + inline pencil), Price (each length's price + inline pencil), Every lesson (what all their lessons share) and Plan (click-straight-in `.teacher-plan__field` textarea with autosave feedback), beside `.teacher-history`, their lessons (`No lessons recorded yet.` until there are some).

- Each fact is a raised row like a lesson beside it: `raised`, `squiggle-field`, a 1px `rule-soft` edge, `gap-row` apart. Details and Price keep a 13px inline pencil at the row's end; Plan opens straight into an autosaving textarea inside its raised row with no nested box. Never loose words on the sheet (rule `details-are-rows`).
- Pressed, Details or Price lies flat on the sheet and its fields are what is raised, with a tick and a cross.
- From 58rem of the card's own width the rows are a column beside the lessons, and `Upcoming` stands level with the first row's name; from 34rem they pair up above the lessons, an odd one out taking the whole line as the Plan does; narrower they stack. Under 30rem the actions wrap.
- Use the space: the card is as tall as what is in it, the actions on one row where they fit, the contact and the heading on one row (Dan's complaint of 9 Nov 2026 was wasted space on this profile).
- A lesson row is `raised`, `squiggle-field`: date and time, a status pill (`Happening now` in blue), the dabs (Online, 60 mins, Payment scheduled) and a lilac `Homework`. Collapsed weekly runs offer inline `Change`, `Pause`/`Resume`, `Cancel` and `Show weeks`, and paused runs with zero upcoming lessons remain visible with `Resume`.
- Only what needs her eye is a dab: their own price, lessons paid by hand, a come-back email sent.

## Write

Drawn by `StudentDashboard` (`src/components/teacher/StudentDashboard.tsx`), opened from a student’s row (`StudentSetupRow`): change it there.

## Source

- `src/components/teacher/StudentDashboard.tsx#StudentDashboard`
- `src/components/teacher/StudentSetupRow.tsx`, find `<StudentDashboard`
