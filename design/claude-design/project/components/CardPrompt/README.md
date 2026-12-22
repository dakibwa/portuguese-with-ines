# CardPrompt

Confirm your card payments: the lessons Inês added with their prices, what agreeing means, the authorisation, and Agree & add card.

**Markup:** `<section class="card-prompt card-prompt--open card-prompt--review"><span class="card-prompt__icon">…</span><div class="card-prompt__body"><h3>Confirm your card payments</h3><div class="card-terms card-terms--approval"><div class="card-terms__summary">…Porto time, the lessons…</div><div class="card-terms__consent">…the facts, the authorisation, the final action…</div></div></div></section>`

- A flat `sheet` card. `Porto time` is said once, then the lessons, three rows at most, each with a dashed `rule` edge and no fill: a card icon on `weekly`, `Fri 11 Dec, 09:30`, its price at the right. A weekly run is one row, with the repeat icon (`Every Tuesday, 17:00`).
- Three facts as dabs: `Future lessons are charged at the end of each lesson`, then the fee. The fee is stated once, the free part first, then the €5, as two dabs (Dan, 2 Nov 2026).
- `I authorise card payments for my future lessons` is the Agreement’s control with its Terms & privacy link. The final action beneath it, coral and as wide, keeps the disabled look until it is ticked.
- The lessons stand beside the facts from 720px of column, and above them when it is narrower.
- Lessons already had and still owed come first, as `raised` tiles under `Outstanding lessons`. The student presses one to leave it out, and `Charged now` totals the rest.
- The card shows on its own, with the student’s lessons held back until it is agreed (2 November 2026, Dan: “card first”). There is no `Not now`.

## Write

Drawn by `MyLessons` (`src/components/MyLessons.tsx`) through `CardPrompt` in `src/components/CardOnFile.tsx`: change it there.

## Source

- `src/components/CardOnFile.tsx#CardPrompt`
- `src/components/MyLessons.tsx`, find `<CardPrompt`
