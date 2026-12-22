# ConfirmBooking

The last step: what is being booked on the left, each part a row that opens to change it, and one card on the right that confirms it.

**Markup:** `<div class="booking-confirmation-stage"><div class="booking-confirmation-summary">…the lesson’s row, the times, Add another lesson…</div><div class="booking-confirmation-main"><h2 class="booking-step-heading">Confirm your lesson</h2><div class="booking-final"><form class="student-details-form">…where you live, the note, PaymentFacts, Agreement, the final action…</form></div></div></div>`

- Two `sheet` cards, side by side from 900px of column with the left one staying in view. Under that they stack in the same order.
- Headed simply `Confirm your lesson` or `Confirm your lessons`, weekly ones included: the row already says they repeat.
- The left card holds the lesson’s row (kind, length, place, price), a row for each time, then `Add another lesson`, or `Add a second weekly time`. A trial is booked alone.
- Online, `Where you live` comes first (28 November 2026): `ResidenceSelect`, typed to filter, beside the note where both fit. Nothing is chosen until the student chooses or their account already says, with Portugal, then their connection’s country, then every country. `(for your receipt)` beside its name says why. The final action waits for it. In Porto it is not asked.
- The note is one line tall until it needs more; it grows as typed, up to a limit, with a corner to drag only in a browser that can’t grow it.
- Payment facts, then the agreement, then the final action, all one width. The agreement chosen turns blue above the coral action, so two coral fills never meet.
- Weekly bookings show the first four checked dates under the chosen starts. A longer list opens in place with `Show all … dates`. Use a quiet rule above each date, two or four across and never three, the clock named once and the total after them. A skipped date keeps its place in the list, marked `Not free`. Keep a one-off booking to its chosen row.
- Weekly dates must be checked before the student can agree. If the check fails, keep their times and offer `Try again` under the warning. Changed dates, fees or notice clear the agreement.
- The final action names what it does: `Book 2 lessons & agree to pay`, or `Book lesson` when it is free. Until it can act it is `hover-wash` with `lavender-ink` words.

## Write

Drawn once, by `BookingCalendar` in `src/components/BookingCalendar.tsx`: change it there, and never write a second copy.

## Source

- `src/components/BookingCalendar.tsx`, find `booking-confirmation-stage`
- `src/components/ResidenceSelect.tsx#ResidenceSelect`
- `src/components/WeeklyDates.tsx#WeeklyDates`
