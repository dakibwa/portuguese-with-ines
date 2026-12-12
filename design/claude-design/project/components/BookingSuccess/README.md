# BookingSuccess

You're booked in: the lessons, where the confirmation went, Join Google Meet, the way to Your lessons, the reference, and — when Inês has published expressions open to students — a quiet Expression of the week card beneath.

**Markup:** `.booking-success` card: the heading in Beth Ellen, the lessons (`Wed 16 Sept, 10:00`), the clock, one line on the email when an address is available, the Meet pill, coral `Back to your lessons`, then `Your reference` and the two fee facts. Directly below it as a flat sibling on the cream page, `<aside class="booking-success__expression">` shows the `Expression of the week` eyebrow, the Portuguese phrase in Beth Ellen (`>= 1.35rem`, `lang="pt-PT"`), and its English gloss (omitted when none published or expressions are closed to students).

- A weekly booking shows the dates that came back booked in the same list as confirmation. Ongoing runs label the dates booked so far. A skipped week gets its date alone under `Not booked`.
- The confirmed lesson's own mark lands once in the card's corner, cropped at its edge, a little larger and slower than the small marks: the one celebration on the site.
- `Join Google Meet` is the raised cream pill with Meet's mark, never an underlined line.
- The fee facts repeat the confirm step's words exactly.
- `.booking-success__expression` sits flat on `sheet` with `1px solid var(--rule)` and `squiggle-panel` — never nested inside `.booking-success` (rule `no-box-in-a-box`).

## Write

Drawn once, by `BookingCalendar` in `src/components/BookingCalendar.tsx`: change it there, and never write a second copy.

## Source

- `src/components/BookingCalendar.tsx`, find `booking-success`
