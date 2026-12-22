# BookingBar

The lesson’s choices in one bar over the calendar: Lesson (Trial, Single, Weekly), Where (Online, In Porto) and Length with its price.

**Markup:** `<div class="booking-bar"><div class="booking-bar__choices" role="group" aria-label="Your lesson"><fieldset class="booking-bar__group booking-bar__group--kind"><legend>Lesson</legend><div class="segmented segmented--three segmented--position-0">…</div></fieldset>…<p class="booking-bar__fixed">60 mins · €20</p></div></div>` in `.unified-calendar--booking`.

- A `sheet` card (1px `rule`, `squiggle-panel`, `pad-card`); each choice a `legend-label` legend in `lavender-ink` over a Segmented control, its labels in sentence case.
- A trial has one length, so it is plain words (`60 mins · €20`). Otherwise each length carries its price on its own label; a price Inês set to €0 reads `Free`, never €0.
- Trial is there only for a first-time visitor.
- Choosing Weekly opens Repeat (`4 weeks`, `6 weeks`, `8 weeks`, `Ongoing`) among the choices as they ease narrower; choosing Single eases them back.
- Under 700px of column the bar, the calendar and the times share one card, with a `rule-soft` line between them. On a phone each choice takes its own row and its legend is kept for screen readers.
- At the confirm step the bar folds into one row (SelectionBar). Pressing the row opens the choices in its place, as `booking-bar--review` with no card of its own.

## Write

Drawn once, by `BookingCalendar` in `src/components/BookingCalendar.tsx`: change it there, and never write a second copy.

## Source

- `src/components/BookingCalendar.tsx`, find `function bookingChoicesBar`
- `src/app/workspace.css`, find `.booking-bar {`
