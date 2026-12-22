# HowITeach

How I teach (`/approach/`): a four-line title over a painted fan, three points on a lilac rail, a coffee to order in Portuguese, Meet Inês, and the closing callout.

**Markup:** the page's `main` from `src/app/approach/page.tsx`: `.approach-composition` of `.approach-intro` (the title, the cream-blue fan `.approach-intro__splat`, the rule, the lead) and `.approach-list` of `.approach-item` (splat, `item-title`, `copy-small`), then `.coffee`, the `.teacher-band` and `.editorial-callout`.

- Title `display-approach`, all of it `ink` on the `lavender` column (cream measured 1.95:1 there).
- The fan (`cream-blue-fan-splat.webp`, the mobile crop at 720px and under) is a painted field: it stays still and nothing lands on it.
- Above 820px the teaching list sits on a soft-lavender rail beside the lavender title column; at 820px and below it stacks on cream. From 1000px up each item's heading stays on one line.
- Inês teaches European Portuguese, and any variety already known is welcome: the first of the three points says both.
- The coffee order (`#coffee`) is one `lavender-soft` card. Each line is Beth Ellen with a small cream `Show English`; a blue `See my reply` brings Inês's line and two cream replies, blue once chosen.
- The callout reads "Beginners welcome." (not "Nervous beginners welcome.") with one coral `Book a trial lesson`.

## Write

Drawn once, by the Approach page in `src/app/approach/page.tsx`: change it there, and never write a second copy. The coffee order is `CoffeeConversation`.

## Source

- `src/app/approach/page.tsx`, find `approach-intro`
- `src/components/CoffeeConversation.tsx#CoffeeConversation`
