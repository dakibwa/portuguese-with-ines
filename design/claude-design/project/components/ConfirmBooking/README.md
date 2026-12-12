# ConfirmBooking

The last step: the choices and chosen lessons on the left, and one card on the right that confirms them.

**Markup:** `.booking-confirmation-stage` holds the booking bar and chosen lessons beside the confirmation (`Confirm your lessons`, where you live for an online lesson, the note, PaymentFacts, Agreement, the final action).

- Headed simply `Confirm your lesson` or `Confirm your lessons`, weekly ones included: the bar already says they repeat.
- Online, `Where you live` comes first (28 November 2026): a native list the note's height, nothing chosen until the student chooses or their account already says, with Portugal, then their connection's country, then every country; one quiet `lavender-ink` line under it says it is for their receipt. The final action waits for it. In Porto it is not asked.
- The note is one line tall, like a field, until a note needs more; it grows as typed up to a limit and can be resized.
- Payment facts sit under the note, then the agreement, then the final action, all one width. The agreement chosen turns blue beside the coral action, so two coral fills never meet.
- Weekly bookings show the first four checked dates under the chosen starts. A longer list opens in place with `Show all … dates`. Use a quiet rule above each date, as many columns as fit and the clock named once. List any skipped dates under `Not included`. Keep a one-off booking to its chosen row.
- Weekly dates must be checked before the student can agree. If the check fails, keep their times and offer `Try again` beside the warning. Changed dates, fees or notice clear the agreement.
- The final action names what it does: `Book 2 lessons & agree to pay`. Until it can act it is the quiet outline.
- On a phone everything stacks in one column in the same order.

## Write

Drawn once, by `BookingCalendar` in `src/components/BookingCalendar.tsx`: change it there, and never write a second copy.

## Source

- `src/components/BookingCalendar.tsx`, find `booking-confirmation-stage`
- `src/components/WeeklyDates.tsx`
