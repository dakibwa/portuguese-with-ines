# SelectionBar

One thing already decided at the confirm step, as a row that opens to change it: the lesson, as here, or a chosen time.

**Markup:** `<div class="booking-selection-summary" aria-label="Your lesson"><span class="asset-mark booking-selection-summary__mark">…</span><span class="booking-choice-summary__copy"><strong>Single lesson</strong><small>60 mins · Online · €25</small></span><button class="teacher-pencil booking-choice-summary__change" aria-label="Change lesson, place or length">…chevron-right…</button></div>` in `.booking-confirmation-summary`.

- `raised` on the card’s `sheet`, `squiggle-field`, with no outline: a splat, what was decided in `ink` at 700, its details beneath in `lavender-ink` at 0.75rem.
- The whole row is pressed, not only its chevron. Under the pointer it takes an `ink` edge and `hover-wash`, and the focus ring goes round the row.
- A time reads `Wednesday, 16 December 2026, 09:00` (`.when-long`) where it fits and `Wed 16 Dec, 09:00` (`.when-short`) where the rows have 480px or less: on a phone, or beside the form on a small laptop.
- The clock is named once, under the first time: the place chosen’s (`Porto time` in Porto, the student’s own online). A weekly booking names it over its dates instead.
- Several times are rows in `<ol class="booking-chosen-lessons">`. `Add another lesson` follows, the second button at 40px.

## Write

Drawn by `BookingSelectionSummary` in `src/components/BookingCalendar.tsx`: change it there. `CardOnFile` sets the lessons to pay in the same classes, so look there too when their styles change, and never write another copy.

## Source

- `src/components/BookingCalendar.tsx#BookingSelectionSummary`
- `src/components/CardOnFile.tsx`, find `booking-selection-summary`
- `src/app/workspace.css`, find `.booking-selection-summary {`
