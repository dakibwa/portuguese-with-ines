# ScheduleExpressions

Inês’s Expressions tab: add an expression, search and order her collection, and check the translations students add.

**Markup:** `<section class="teacher-expressions"><div class="teacher-expressions__intro">…</div><div class="teacher-form teacher-expressions__filters">…</div><div class="teacher-expressions__list"><div class="teacher-expression"><article class="expression-card">…</article></div>…</div><section class="teacher-translations">…</section></section>`

- The head is a dictionary entry (`expressão idiomática` in Beth Ellen, `nome feminino`, its definition). Beside it, at 40px, blue `Add an expression` and the second button `View page`.
- `Search` and `Theme` (a `Choice`) narrow the cards; `Clear filters` appears once either does.
- An expression card is `raised`, `squiggle-field`, as many across as fit at 26rem or more, four at most: its title in Beth Ellen, a `Draft` tag, then the facts as dabs (Tradução à letra, Quer dizer, Em inglês, Exemplo) and its themes. At its foot, the arrows for its place in the collection, then `Publish` or `Unpublish` and `Edit`, as chips.
- It is edited where it stands (10 November 2026, Dan: “the edit button should let you edit it from that interface and not bring up a new one”). `ExpressionEditor` is the same card with a field in each line’s place, ending in the tick and cross. A new one opens at the head of the list. A `Publish`, a move or an `Approve` that is refused says so in that card.
- Students’ own versions (`Noutras línguas`) wait in `Translations to check`, above the search while any do and after the cards when none do; only those she approves are shown, never with the student’s name. Empty: `None just now.` at the hint size.
- Last comes the painted sheet students get, to try with her own collection, drafts included.

## Write

Inês’s Expressions tab: `ExpressionsTab` (`src/components/teacher/ExpressionsTab.tsx`), with `ExpressionEditor` for one expression, in `TeacherSchedule`. Change it there.

## Source

- `src/components/teacher/ExpressionsTab.tsx#ExpressionsTab`
- `src/components/teacher/ExpressionEditor.tsx#ExpressionEditor`
- `src/components/teacher/TranslationsReview.tsx#TranslationsReview`
- `src/components/expressions/TeacherExpressionTryOut.tsx#TeacherExpressionTryOut`
