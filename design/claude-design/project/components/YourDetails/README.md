# YourDetails

Show the student’s splat, name, email, card, NIF, residence, prices and code in one list.

**Markup:** `.account-card.my-lessons__details` holding one `.my-lessons__facts` list of `.my-lessons__fact` rows (`__fact-label`, then `__fact-value` with a `button.teacher-edit`, the shared `EditValue`); a price of their own is a row of `ul.my-lessons__rates-list` in the same list.

- Centre the list at up to 46rem wide. Separate rows with a fine rule. Pair the label and value, with the label above its value on narrow screens. A click or keyboard activation opens the field in place.
- The whole row is the button: it fills `hover-wash` under the pointer and takes the focus ring. Pressed, it lies flat on the sheet and its field opens in the value's place with a tick and a cross (`EditActions`); Enter saves, Escape closes, and focus returns to the row.
- One list at every width, in the order it is read: no second column, and no detail with a shape of its own. On a phone the name stands above the value.
- A long email breaks after its `@`. The splat row opens the nine splats, nine in a line where there is room and five and four on a phone; a splat chosen lands in its row and in the card's corner.
- `Calendar feed` lets a student copy, rotate or turn off a private subscribable `.ics` link for their own lessons.
- `Code from Inês` is the last row, for the few who have one: `Add a code` opens one field, and adding closes the row with the price above it. A code that is refused stays in its field. Once both 60-minute and 90-minute lessons already have custom prices, the code row hides.
- A saved price is read-only here. The student can change it with a code.
- `Where you live` opens as the country list in the value's place, with the tick and cross; it is what the VAT on receipts for online lessons follows (28 November 2026).
- The row opens and closes in place. Sign out is a filled secondary action at the top right.

## Write

Drawn once, by `MyLessons` in `src/components/MyLessons.tsx`: change it there, and never write a second copy.

## Source

- `src/components/MyLessons.tsx`, find `my-lessons__fact`
- `src/components/teacher/EditControls.tsx#EditValue`
