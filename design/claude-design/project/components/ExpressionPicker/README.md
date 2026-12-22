# ExpressionPicker

Uma expressão para ti: a cream sheet waits to be painted; Paint it reveals an expression, a second press its meaning, with an example and other languages beside it.

**Markup:** `<section class="student-expressions"><div class="expression-reading" data-state="read" data-paint="coral"><div class="paint-sheet">…</div><article class="expression-card expression-reading__text">…</article><div class="expression-reading__actions"><button class="button button--blue button--compact expression-reading__go">…</button></div></div></section>`. The preview is the Idioms page signed out, before any of it: SignIn’s card headed `Pinta e descobre`.

- The sheet is `raised` in a `sheet` card, `squiggle-panel`; on the Idioms page there is no card, and the sheet itself is cut that way. The paint is drawn live on canvases in one of the palette’s paints (blue, coral or lavender), a new expression never in the last one’s family; the expression is set in Beth Ellen in the paint.
- One blue button stays at the card’s foot and only its words change: `Paint it`, `Painting…`, `Show meaning`, `Paint another`, or `Try again`. `data-state` goes `waiting`, `painted`, `read`.
- Show meaning comes on the second press (7 Nov 2026). The facts (Tradução à letra, Quer dizer, Em inglês, Origem e notas), the example (Exemplo) and Noutras línguas, with each language named small, are each led by a dab, in two columns where they fit.
- Students add their own version from `Add yours`, a short form that opens in place; it is shown only once Inês approves it.
- In Your lessons an `Open full page` chip leads to the Idioms page.

## Write

The student’s expression, drawn by `StudentExpressions` (`src/components/expressions/StudentExpressions.tsx`) in Your lessons, on the Idioms page and in Inês’s try-out. Change it there; its painting is `ExpressionPainting` and `painter.ts`.

## Source

- `src/components/expressions/StudentExpressions.tsx#StudentExpressions`
- `src/components/expressions/IdiomsExperience.tsx#IdiomsExperience`
- `src/components/expressions/ExpressionCard.tsx#ExpressionMeanings`
- `src/components/expressions/painter.ts`, find `paint-sheet__layer`
