# BookingSuccess

You’re booked in: when the lesson is, where the confirmation went, Join Google Meet, the way back to Your lessons, then the reference and the fees.

**Markup:** `<section class="booking-success"><span class="asset-mark asset-mark--lands booking-success__mark">…</span><div class="booking-success__head"><h2>You’re booked in.</h2></div><div class="booking-success__when"><strong>Wednesday, 16 December 2026</strong> <span>09:00</span><span>Porto time</span></div><p class="booking-success__sent">…</p><a class="meeting-link">…</a><div class="booking-success__actions">…</div><div class="booking-success__foot">…</div></section>`

- A `sheet` card at most 46rem wide (1px `rule`, `squiggle-panel`), headed in Beth Ellen.
- One lesson has its day in full, its time beneath and then the clock. Several are short lines (`Wed 16 Dec, 09:00`) with the clock once after them. The line on the email shows only when there is an address.
- A weekly booking shows the dates that came back booked in the same list as confirmation. Ongoing runs label the dates booked so far. A skipped week keeps its place in the list, marked `Not free`, and the count over the list says how many dates were not free.
- The confirmed lesson’s own mark lands once in the card’s corner, cropped at its edge and slower than the small marks: the one celebration on the site. It is 118px, or 260px where the column is 700px or wider and no weekly list is shown.
- `Join Google Meet` is the raised cream pill with Meet’s mark, never an underlined line.
- `Back to your lessons` is blue: the booking is done. One lesson adds `Change or cancel this one` beside it, as the second button.
- The fee facts repeat the confirm step’s words exactly.
- While expressions are open to students and one is published, `<aside class="booking-success__expression">` follows as its own flat card, never nested inside this one (rule `no-box-in-a-box`): `Expression of the week`, then the phrase painted (`lang="pt-PT"`) and turned as on the student’s own card: its literal words brushed through and its English painted. It sits on the card itself, with no sheet of its own.

## Write

Drawn once, by `BookingCalendar` in `src/components/BookingCalendar.tsx`: change it there, and never write a second copy.

## Source

- `src/components/BookingCalendar.tsx`, find `booking-success`
- `src/components/WeeklyDates.tsx#WeeklyDates`
- `src/components/expressions/WeekExpression.tsx#WeekExpression`
