# PhoneConfirm

The confirm step on a phone: what is being booked, then the card that confirms it, in one column.

**Markup:** as ConfirmBooking, its two cards stacked in the narrow `booking` container.

- The same order as on a wide screen: the lesson’s row, the times, `Add another lesson`, then the form with `Where you live` above the note.
- Tap anywhere on a row to change it. Its date is the short one (`Wed 16 Dec, 09:00`), the long one kept for screen readers.
- Every control is at least 44px under a finger; the agreement and the final action run full width.

## Write

Drawn once, by `BookingCalendar` in `src/components/BookingCalendar.tsx`: change it there, and never write a second copy. The phone layout is the same markup in the narrow `booking` container.

## Source

- `src/components/BookingCalendar.tsx`, find `booking-confirmation-columns`
