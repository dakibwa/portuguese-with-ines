# LessonDialog

One booked lesson, opened from the calendar: when and where it is, Join Google Meet, and Change or Cancel. A weekly lesson offers This lesson or Every week inside each action.

**Markup:** `<div class="booking-provider booking-layer"><div class="lesson-manage-overlay" role="presentation"><div class="lesson-manage-dialog" role="dialog" aria-modal="true">…close…<div class="lesson-manage-dialog__content"><div class="lesson-manage-dialog__lesson lesson-manage-dialog__lesson--title">…</div><div class="lesson-manage-dialog__actions">…</div></div></div></div></div>`, the last thing in the page (`OverPage`): Safari before 18.4 holds a fixed layer inside the booking column and puts its last buttons out of reach.

- At most 440px (600px on a sideways phone, 1040px with the calendar when changing a lesson), `squiggle-panel`, `--dialog-surface`, `shadow-dialog`, over a dimmed page; it fades in briefly.
- The date is the title with its time beneath, in `ink` 700, then `60 mins · Cedofeita, Porto · €25`. `Manage this lesson` is for screen readers. A tag heads it only when the lesson is not simply booked: `Cancelled` or `Not confirmed`.
- `Change lesson` (coral) and `Cancel lesson` (the second button) are equal halves, 48px. While a payment is due, `Pay €25 securely` is the coral one and `Change lesson` is blue.
- A weekly lesson says when it repeats above them (`Thursdays at 15:00 Porto time`). That time belongs to Porto. Show each online date on the student’s clock.
- For `Every week`, list affected dates in order with their times, ruled with `rule-soft`, under a count (`3 to change · 1 stays`). Four show, then `Show all … dates`. Show a move with an arrow and mark dates that stay. Name the clock on both sides when it changes.
- In cancellation, the coral action counts the lessons to cancel. When only the original terms can settle an overnight date, say `May stay` and `Cancel eligible lessons`. The quiet `Stop repeating` keeps the dates already booked. When every lesson stays, stopping is the only action. Only the chosen action changes its label while saving.
- The close button is the site’s 44px hand-cut button. Name any applicable fee before the student confirms a change to one lesson.

## Write

Drawn once, by `BookingCalendar` in `src/components/BookingCalendar.tsx`, its weekly dates by `WeeklyChanges`: change it there, and never write a second copy.

## Source

- `src/components/BookingCalendar.tsx`, find `lesson-manage-dialog`
- `src/components/WeeklyDates.tsx#WeeklyChanges`
