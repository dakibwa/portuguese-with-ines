# YourLessons

A student’s home on the site: one card with their next lesson, the month with every lesson on it, and the lessons already had.

**Markup:** `<div class="unified-calendar unified-calendar--overview" id="lesson-calendar"><div class="calendar-panel unified-calendar__grid"><div class="lesson-overview">…the name button, Book a lesson, the next lesson…</div><div class="unified-calendar__toolbar">…the month, the arrows…</div><div class="calendar-weekdays">…</div><div class="calendar-weeks">…</div><div class="unified-calendar__legend">…</div><section class="past-lessons">…</section></div></div>` inside `.booking-provider`, the `booking` container: the layout turns on its width, not the window’s.

- One flat `sheet` card. Its heading, `Your lessons`, is for screen readers only, as the page’s bar already says it (9 October 2026, at Dan’s request). A splat the student has chosen signs its bottom right corner.
- From 1100px of column, `Your lessons` and `Edit details` stand open as the sliding toggle. Under that they fold into the name button (44px, `raised`, `squiggle-pill`: the initial or splat, the name, a chevron), whose menu ends in `Sign out`.
- The next lesson is read off the calendar. Its own row shows only in a column under 700px, or when it is past the first four weeks: `Next lesson`, `Friday, 11 December 2026, 09:30`, `60 mins · Cedofeita, Porto · €25` and `Manage lesson`, all one button. With none: `Nothing booked yet.`
- Four weeks at a time under `month-title` (`September – October 2026` where they span two). The arrows are round and `blue`, 36px with a 44px reach, each drawn only while it leads somewhere. A `coral-action` count on the later one says how many lessons are further on.
- A day is a plain number on the card. Only a booked one is filled, `squiggle-chip`: the next lesson `coral-action` (`lavender-ink` if weekly), any other one-off lesson `booked`, a weekly one `weekly`. It shows a globe (online) or a little person (in Porto) and its time. Past days fade; today’s number stands on a `blue-deep` blob.
- A student on another clock is told whose the times are, beside a small clock under the month: one name at a time, the next lesson’s, changing while another lesson is pointed at (9 October 2026, at Dan’s request). A touch screen has nothing to point with, so there both are named, each after its lessons’ mark.
- Pointing at a booked day, or reaching it by keyboard, shows its lessons in full. Pressing it opens LessonDialog, or a short list where there are several. Any other day from today on starts a booking.
- The key sits under the weeks and names only what is booked: `One-off lesson` (`Booked lesson` when none is weekly), `Weekly lesson`, `Online`, `In Porto`. With one thing to name there is no key.

## Write

Drawn once, by `BookingCalendar` in `src/components/BookingCalendar.tsx`, its menu by `AccountMenu`: change it there, and never write a second copy. It is the lessons view of `BookingFlow`, at `/book/?view=lessons`; `/my-lessons/` is kept for old bookmarks.

## Source

- `src/components/BookingCalendar.tsx`, find `unified-calendar--overview`
- `src/components/AccountMenu.tsx#AccountMenu`
- `src/app/my-lessons/page.tsx`, find `<BookingFlow initialView="lessons" />`
