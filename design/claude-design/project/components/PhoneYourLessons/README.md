# PhoneYourLessons

Your lessons on a phone: the name button and Book on one row, the next lesson, then the month in seven narrow columns.

**Markup:** as YourLessons, in a `booking` container under 520px.

- The top row never wraps: a long name is cut short, and the coral button, 44px here, says only `Book` (`Book a lesson` from 440px of window).
- The next lesson always has its row, with its short date (`Fri 11 Dec, 09:30`) and its mark at the right. An online one has `Join Google Meet` beneath it.
- The month and its arrows share one row. One month stays whole (`December 2026`); two are short (`Sept – Oct 2026`).
- Days are 62px tall and 6px apart. A booked one shows its globe or little person over the time it starts, without its end.
- The key stands in two columns, and past lessons one to a row.

## Write

Drawn once, by `BookingCalendar` in `src/components/BookingCalendar.tsx`: change it there, and never write a second copy. The phone layout is the same markup in the narrow `booking` container.

## Source

- `src/components/BookingCalendar.tsx`, find `unified-calendar--overview`
