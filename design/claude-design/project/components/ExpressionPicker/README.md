# ExpressionPicker

Uma expressão para ti: a cream sheet waits to be painted; Paint it reveals an expression, a second press its meaning, with an example and other languages beside it.

**Markup:** `<section class="student-expressions"><div class="expression-reading" data-state="read" data-paint="coral"><div class="paint-sheet">…</div><article class="expression-card expression-reading__text">…</article><div class="expression-reading__actions"><button class="button button--blue button--compact expression-reading__go">…</button></div></div></section>`. The preview is the Idioms page signed out, before any of it: SignIn’s card headed `Pinta e descobre`.

- The sheet is `raised` in a `sheet` card, `squiggle-panel`; on the Idioms page there is no card, and the sheet itself is cut that way. The paint is drawn live on canvases in one of the palette’s paints (blue, coral or lavender), a new expression never in the last one’s family; the expression is set in Beth Ellen in the paint.
- The waiting sheet can be painted by hand (22 Dec 2026): a finger drawn across it, or a mouse, which is the brush. The paint runs dry as it goes and the phrase shows through where it lands. Once most of it is out, or they stop, the brush finishes the rest. A finger moving down the page scrolls it, and two fingers zoom: neither paints. `Paint it` does the whole thing for them, and is the way for keyboards and screen readers.
- One blue button stays at the card’s foot and only its words change: `Paint it`, `Paint the rest`, `Painting…`, `Show meaning`, `Paint another`, or `Try again`. `data-state` goes `waiting`, `painted`, `read`. Paint another clears to a blank sheet for the next colour.
- Once painted, the words that can act do so, once: a coconut cracks, a cat pounces, rain falls. Pressing the painted words plays it again. Which word does what is the table in `word-acts.ts`; a phrase with none of them ripples.
- Show meaning comes on the second press (7 Nov 2026). First the turn: `Tradução à letra` is written out in Beth Ellen a line at a time, held for a beat, and brushed through in coral; then `Em inglês` is painted a size down, in a paint that answers the phrase’s. An idiom that means exactly what it says is only painted. Then Quer dizer, Origem e notas, the example (Exemplo), its idiom marked with a swash, and Noutras línguas, with each language named small, are written out the same way, each led by a dab, in two columns where they fit. The writing is a soft edge drawn along each line (`expression-written`): the words are whole text from the start.
- After what it means lies a sheet of their own (22 Dec 2026): they paint what the idiom says to them, which is how they will remember it. Once the sheet is in view the brush begins by itself, the hard part and never the point: the cake, not the cherry (`src/lib/idiom-starts.ts`, 23 Dec 2026). `Agora continua tu` and `Take the brush` wait under it. Whoever takes the brush, there or by pressing the sheet, paints on from where it was, and `Undo` takes back its strokes too. An expression with no beginning has a blank sheet, `Agora pinta tu`. It is asleep until pressed, so a thumb scrolling past never paints. Then six paints, two brushes and `Undo` come out under it, all in view together on a phone, with `Not now` and `Keep it`. The one in hand is ringed. The paper is a little deeper than the card, so cream paint shows. Kept, it stays there, `Painted by you`, with a quiet `Paint it again`, and on the Idioms page it hangs small with the rest under the card, `Your paintings`.
- With reduced motion everything is simply there. If a browser cannot paint, the same words are set in Beth Ellen.
- Students add their own version from `Add yours`, a short form that opens in place; it is shown only once Inês approves it.
- In Your lessons an `Open full page` chip leads to the Idioms page.

## Write

The student’s expression, drawn by `StudentExpressions` (`src/components/expressions/StudentExpressions.tsx`) in Your lessons, on the Idioms page and in Inês’s try-out. Change it there; its painting is `ExpressionPainting` and `painter.ts`, the hand’s brush `hand-brush.ts`, the turn `ExpressionTurn`, and their own sheet `IdiomSheet` with `easel.ts`.

## Source

- `src/components/expressions/StudentExpressions.tsx#StudentExpressions`
- `src/components/expressions/IdiomsExperience.tsx#IdiomsExperience`
- `src/components/expressions/ExpressionTurn.tsx#ExpressionTurn`
- `src/components/expressions/IdiomSheet.tsx#IdiomSheet`
- `src/components/expressions/ExpressionCard.tsx#ExpressionMeanings`
- `src/components/expressions/painter.ts`, find `paint-sheet__layer`
