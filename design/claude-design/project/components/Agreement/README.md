# Agreement

Agree to terms & privacy: one raised control that turns blue once pressed, with the terms link kept as its own action.

**Markup:** `<div class="booking-agreement"><div class="booking-agreement__control is-agreed"><button class="booking-agreement__button" type="button" aria-pressed="true">…circle-check…Agree to</button><a data-terms-privacy href="#terms-privacy">terms &amp; privacy</a></div></div>`

- Unpressed: `raised` with a 1px `rule`, `ink` words and an empty circle. Pressed: `blue-deep` with `paper` words and a ticked circle.
- It stands straight above the coral final action and as wide, its text centred: 600 at 0.82rem, the link 700, `squiggle-field`.
- Pressing anywhere on it agrees; only the link opens Terms & privacy.
- `aria-pressed` carries the state; colour is never the only sign of it.
- For a saved card its words are the authorisation (`I authorise card payments for my future lessons`), with `Terms & privacy` at its right end.

## Write

Written in two places with the same classes: `BookingCalendar` for the confirm step and `CardOnFile` for a saved card. Change both together, and never write a third.

## Source

- `src/components/BookingCalendar.tsx`, find `booking-agreement`
- `src/components/CardOnFile.tsx`, find `booking-agreement`
