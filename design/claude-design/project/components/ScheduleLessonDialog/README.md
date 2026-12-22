# ScheduleLessonDialog

A lesson opened from Inês’s timetable: who, when, its call, how to reach them, how it is paid, the marks she can set, her notes and her actions.

**Markup:** from 1040px, in the normal Timetable view, a non-modal right-hand inspector panel `<aside class="teacher-lesson-dialog teacher-lesson-dialog--lesson teacher-lesson-dialog--panel">`; narrower, or while editing hours, `<dialog class="teacher-lesson-dialog teacher-lesson-dialog--lesson" open>`. In it: the close button, `.teacher-dialog-top` (the student’s splat, their name in `button.teacher-student-jump`, the `.lesson-calendar__status` tag), `.teacher-lesson-when` (date, time and, online, the blue `Join Google Meet`), `.teacher-contact-links` (`WhatsApp`, `Call`, `Email`), facts as dabs, `.teacher-lesson-record` (`Already paid` and `No-show`), `.teacher-prep` (`Teaching plan`, `Last note`), their note, the `.teacher-private-note` row, then quiet action chips (`Change`, `Cancel`).

- Clicking their name jumps straight to their card in Students.
- The panel sits flat at the head of the sticky `.teacher-week-side`, on `sheet`, with a 1px `rule` edge, `squiggle-panel`, zero shadow and no scroll lock.
- The dialog is 460px at most, 20px from each edge on a phone, `squiggle-panel`, `--dialog-surface`, `shadow-dialog`.
- The facts give the place, length, price and payment terms. For an upcoming unsettled lesson, pressing the amount opens **This lesson only** in the same row. The tick waits for a new price. Enter saves and Escape cancels.
- `No-show` is open only while the lesson runs; before it, the hint says when (`Available 09:30–10:30`). The private note opens in its own row, with her snippets as chips. A no-show is tagged `No-show` and gives what it cost, `€5 no-show fee · paid`, never the lesson’s price.
- What is refused is said over the buttons it was pressed from, and what she typed stays.

## Write

Drawn by `LessonDetails` (`src/components/teacher/LessonDetails.tsx`) when Inês opens a lesson in `TeacherSchedule`: change it there.

## Source

- `src/components/teacher/LessonDetails.tsx#LessonDetails`
- `src/components/teacher/LessonPrice.tsx#LessonPrice`
- `src/components/TeacherSchedule.tsx`, find `<LessonDetails`
