# YourDetails

Edit details: the student's splat, name, email, card, NIF and where they live, each with a Change, and the code disclosure.

**Markup:** `.account-card.my-lessons__details` with `.my-lessons__fact` rows (`__fact-label`, `__fact-value`, `button.my-lessons__change`).

- One `sheet` card; labels in `legend-label` `lavender-ink`, values in `ink`; rows part with a 1px `rule-soft`.
- Every `Change`, `Add NIF` and `Sign out` is the same 14px small outline button, so the card speaks at one size. A long email breaks after its `@`.
- `Have a code from Inês?` is the small button that folds the code field away; it looks pressed while open. Only some students have a code, so nothing suggests most should.
- A row eases open and shut to its new height; a splat chosen lands in its row and in the card's corner.
- `Where you live` opens as the country list in the value's place, with the tick and cross; it is what the VAT on receipts for online lessons follows (28 November 2026).

## Write

Drawn once, by `MyLessons` in `src/components/MyLessons.tsx`: change it there, and never write a second copy.

## Source

- `src/components/MyLessons.tsx`, find `my-lessons__fact`
