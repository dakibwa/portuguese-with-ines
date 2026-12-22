# Choice

One from a longer list: a field that opens its list under itself, or over itself where there is no room below.

**Markup:** `<span class="choice"><button type="button" role="combobox" aria-haspopup="listbox" aria-expanded="true"><span>All themes</span><svg>…</svg></button><span class="option-list" role="listbox" popover="manual"><span role="option" aria-selected="true">All themes</span>…</span></span>`

- The field is `raised`, 44px, `squiggle-field`, 600 at 0.88rem, with a chevron that turns over as it opens. Open, its border is `blue-deep`.
- The list is `raised` with `rule` and `shadow-menu`, its options 46px and `squiggle-chip`; the one chosen is 700 with a tick, the one reached is `lavender-soft`, the one under the pointer `blue-deep`. It scrolls after six or so.
- Arrows, Home, End and the first letters of a word move through it; Enter takes one, Escape leaves it as it was.
- Up to four short options are the sliding toggle instead (`Segmented`), and countries are typed for (`ResidenceSelect`, the same list under a field that filters it; one typed in full is chosen when the field is left).
- Never the browser’s own dropdown (21 December 2026, Dan: “drop down beautiful selecter”).

## Write

```tsx
<Choice label="Theme" options={themes} value={theme} onChange={setTheme} />
```

## Source

- `src/components/Choice.tsx#Choice`
- `src/components/ResidenceSelect.tsx#ResidenceSelect`
- `src/lib/pinned-list.ts#usePinnedList`
