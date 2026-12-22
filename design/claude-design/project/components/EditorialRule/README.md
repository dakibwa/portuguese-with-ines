# EditorialRule

The drawn rule under the opening heading of Home and Approach.

**Markup:** `<div class="editorial-rule" aria-hidden="true"></div>` after the `<h1>`; `editorial-rule--green` for the blue rule.

- 2px of `lavender`, `min(360px, 75%)` wide, 1.4rem above and 1.2rem below. On blue it stays lilac; on lilac panels use `editorial-rule--green` (the brand blue).
- Home's is as long as its title; Approach's is no wider than the words beneath it, 360px at most.
- It is drawn in once, from the left end at a pen's pace (`motion-pen`, 820ms), a moment after its heading shows. With reduced motion it is simply there. Besides it, only the splats land (Rules: no-decorative-motion).
- Rules are the only lines under headings; never underline a heading or bake a line into artwork.

## Write

```tsx
<div className="editorial-rule editorial-rule--green" aria-hidden="true" />
```

Under a heading, as Approach writes it; `editorial-rule--green` is the blue (an old name).

## Source

- `src/app/approach/page.tsx`, find `className="editorial-rule editorial-rule--green"`
- `src/app/globals.css`, find `.editorial-rule`
