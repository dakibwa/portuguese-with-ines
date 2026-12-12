# LessonDialog

A booked lesson opens from the calendar with its details, Join Google Meet, Change and Cancel. A weekly lesson offers This lesson or Every week inside each action.

**Markup:** `<div class="lesson-manage-overlay" role="presentation"><div class="lesson-manage-dialog" role="dialog" aria-modal="true">…close…<div class="lesson-manage-dialog__content">…</div></div></div>`

- At most 440px (1040px with the calendar when changing a lesson), `squiggle-panel`, `--dialog-surface`, `shadow-dialog`, over a dimmed page; it fades in briefly and nothing moves.
- A status pill heads it (`Weekly lesson` in `lavender-ink`), then `Manage this lesson`, the date and time in `ink` 700 and `60 mins · Online`.
- Pair `Change` (coral) and `Cancel` (outline). The weekly time below them belongs to Porto. Show each online date on the student’s clock.
- For `Every week`, list affected dates in order with their times and individual prices. Use the same ruled rows as ConfirmBooking. Show a move with an arrow and mark dates that stay. Name the clock on both sides when it changes.
- In cancellation, the coral action counts the lessons to cancel. When only the original terms can settle an overnight date, say `May stay` and `Cancel eligible lessons`. The quiet `Stop repeating` keeps the dates already booked. When every lesson stays, stopping is the only action. Only the chosen action changes its label while saving.
- The close button is the site's 44px hand-cut button. Name any applicable fee before the student confirms a change to one lesson.

## Write

Drawn once, by `BookingCalendar` in `src/components/BookingCalendar.tsx`: change it there, and never write a second copy.

## Source

- `src/components/BookingCalendar.tsx`, find `lesson-manage-dialog`
