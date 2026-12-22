# LessonsPage

Lessons and prices: a lilac hero beside a blue panel with the open-centre splat, three lesson cards with their prices, and one blue closing card.

**Markup:** `.lessons-hero` (title in `display-lessons`, the open-centre lavender field), `.lesson-programme__grid` of `.lesson-product` cards, `.lessons-closing`.

- A `lesson-product` is `paper-light` (the trial `lavender-soft`), 1.5px `rule-soft`, cut in its own card hand, a different cut each (58px 24px 52px 30px / 27px 56px 25px 50px; the trial 30px 60px 26px 54px / 55px 26px 58px 29px with a `lavender-ink` edge at 40%; the 90-minute 46px 30px 60px 22px / 34px 58px 24px 52px).
- In it: an `eyebrow-label` (Trial lesson), its splat whole at the top right, the price in `display-price` with `60 mins` in plain 700 beside it, one sentence, and a full-width 48px `Book`, coral for the trial, blue for the others. The whole card is the target.
- At 900px and under each lesson is one row, cut `squiggle-field` with no edge, its splat on the left and `Book` on the right.
- Prices are €20 trial, €25 for 60 minutes, €35 for 90, until the live ones load. A length is `60 mins` as a label, `60-minute` before `lesson`.
- The closing card is one compact blue card: the open-centre splat, `Online or in Cedofeita, Porto` in `closing-title`, a line on weekly times and when you pay, and a cream `Payment questions`. Booking is only on the lesson cards, so the trial's is the page's one coral button (21 December 2026).

## Write

Drawn once, by the Lessons page in `src/app/lessons/page.tsx`: change it there, and never write a second copy. The cards are `LessonsProgramme`.

## Source

- `src/app/lessons/page.tsx`, find `lessons-hero`
- `src/components/LessonsProgramme.tsx#LessonsProgramme`
- `src/lib/lesson-products.ts#lessonProducts`
