# YourDetails

What a student can see and change about themselves, in one list of rows: splat, name, email, card, NIF, where they live, calendar link, prices and code.

**Markup:** `<section class="account-card my-lessons__details"><div class="account-card__head">…the account menu, Sign out…</div><div class="my-lessons__facts"><div class="my-lessons__fact" data-field="name"><span class="my-lessons__fact-label">Your name</span><span class="my-lessons__fact-value"><button class="teacher-edit" data-edit="name"><span class="teacher-edit__value">Ana Martins</span>…pencil…</button></span></div>…</div></section>`. The button is the shared `EditValue`; a price of their own is a row of `ul.my-lessons__rates-list` in the same list.

- Each row is `raised`, `squiggle-field`, 52px and the card’s full width: its name in `legend-label` in a 9rem column, its value in `ink` at 600 (`lavender-ink` at 400 while empty), a pencil at the end. On a phone the name stands above the value.
- The whole row is the button: `hover-wash` under the pointer, the focus ring round it. Pressed, it lies flat on the sheet and its field opens in the value’s place with a tick and a cross (`EditActions`). Where there is a field, Enter saves and Escape puts it back; the splat, card and calendar link close with their own cross or `Cancel`. Focus returns to the row. One is open at a time.
- One list at every width, in the order it is read: no second column, and no detail with a shape of its own (rule `details-are-rows`).
- `Your splat` opens the student’s initial and the eight splats, nine in a line where there is room, else five and four. One press saves. The one chosen lands in its row and signs the Your lessons card.
- `Email` ends in blue `Send confirmation link` instead of the tick: the address changes once the link sent to it is opened. A long one breaks after its `@`.
- `Where you live` opens as the country list (`ResidenceSelect`) with the tick and cross; it is what the VAT on receipts for online lessons follows (28 November 2026).
- `Calendar link` keeps their lessons in their own calendar app: they create it, copy it (the button says `Copied`), swap it for a new one, which stops the old, or turn it off. The address is long and only a computer reads it, so it shows only where the browser will not copy it.
- A price is read only: `coral-action`, no pencil. `Code from Inês` is the last row. A code that works closes the row, with its price above it; one that is refused stays in its field. The row goes once 60 and 90 minute lessons both have a price of their own.
- The head is the sliding toggle from 1100px of column, `Edit details` chosen; narrower, `Your details` stands centred across the card, above the name button at its left. `Sign out` is a chip (`.teacher-quiet`) at the right, where Book stands on Your lessons (both 10 October 2026, at Dan’s request).

## Write

Drawn once, by `MyLessons` in `src/components/MyLessons.tsx`: change it there, and never write a second copy.

## Source

- `src/components/MyLessons.tsx`, find `my-lessons__fact`
- `src/components/teacher/EditControls.tsx#EditValue`
- `src/components/ResidenceSelect.tsx#ResidenceSelect`
