# NextLesson

Inês’s next lesson, or the one in progress, first on Today with Join Meet at hand when it is online.

**Markup:** `<section class="teacher-next">…splat…<div class="teacher-next__text"><h2 class="teacher-eyebrow">Happening now<span class="teacher-next__more"> · 1 more today</span></h2><div class="teacher-next__row"><button class="teacher-next__student"><strong>Alex Moreau</strong></button><button class="teacher-next__lesson"><span>10:00–11:00</span><span class="teacher-next__place">…globe…Online</span></button></div></div><a class="teacher-next__join">…Meet logo…Join Meet</a></section>`

- `blue-deep`, `squiggle-panel`, `paper-light` text; the name 700, the time and place `next-lesson`, the eyebrow and the place `lavender-soft`. The splat is the student’s own, left out up to 560px.
- The eyebrow reads `Happening now` while a lesson runs and `Next lesson` before it, when the time starts with its day (`Today, 15:00–16:30`). A lesson she added herself is tagged `Added by you`.
- The name opens the student in Students. The time opens the lesson, in the rail from 1040px and in a dialog when narrower.
- `Join Meet` is `paper-light`, `squiggle-button`, with Google Meet’s own mark on a white round. An online lesson with no link yet says `Meet link on its way`.
- Below 960px the rest of the day is listed beneath as `Later today`, its times in one column and `See timetable` opposite the heading; wider, the eyebrow only counts it.

## Write

```tsx
<NextLesson
  bookings={bookings}
  now={now}
  onOpen={setSelectedBooking}
  onOpenStudent={(studentId) => openStudentById(studentId)}
/>
```

In the rail of `TeacherSchedule`: beside the week from 1040px, above it when narrower.

## Source

- `src/components/teacher/NextLesson.tsx#NextLesson`
- `src/components/TeacherSchedule.tsx`, find `<NextLesson`
