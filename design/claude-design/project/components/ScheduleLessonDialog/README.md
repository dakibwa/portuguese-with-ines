# ScheduleLessonDialog

A lesson opened from Inês's timetable: who (clicking their name jumps straight to their card in Students), when, Join Google Meet, 1-tap contact chips (WhatsApp, Call, Email), how it is paid, the marks she can set, private note + snippets, and her actions.

**Markup:** On desktop (`>= 1040px`) in normal Timetable view, renders as a non-modal sticky right-hand inspector panel `<aside class="teacher-lesson-dialog teacher-lesson-dialog--lesson teacher-lesson-dialog--panel">`; on phone or while editing hours, renders as `<dialog class="teacher-lesson-dialog teacher-lesson-dialog--lesson" open>`. Contains the close button, `.teacher-dialog-top` (the student's splat, clickable `.teacher-student-jump` name and status pill), `.teacher-lesson-when` (date, time, blue Meet button), `.teacher-contact-links`, facts as dabs, `Already paid` and `No-show` toggles, private note row, then quiet action chips (`Homework`, `Change`, `Cancel`).

- Desktop panel sits flat in `.teacher-week-rail` on `sheet` with `1px solid var(--rule)` and `squiggle-panel`, zero shadow and no scroll lock.
- Phone dialog is `min(460px, 100vw − 2rem)`, `squiggle-panel`, `--dialog-surface`, `shadow-dialog`.
- The facts give the place, length, price and payment terms. For an upcoming unsettled lesson, pressing the amount or its pencil opens **This lesson only** in the same row. The tick waits for a new price. Enter saves and Escape cancels.

## Write

Drawn by `LessonDetails` (`src/components/teacher/LessonDetails.tsx`) when Inês opens a lesson in `TeacherSchedule`: change it there.

## Source

- `src/components/teacher/LessonDetails.tsx#LessonDetails`
- `src/components/teacher/LessonPrice.tsx#LessonPrice`
- `src/components/TeacherSchedule.tsx`, find `<LessonDetails`
