# Tick

Yes or no, as one tick: a capsule with a paint dab for its box.

**Markup:** `<button class="tick is-checked" type="button" role="checkbox" aria-checked="true"><span class="tick__dab" aria-hidden="true"><svg>…</svg></span>Already paid</button>`; `tick--plain` in a list.

- In a form: 44px, `squiggle-field`, 600 at 0.82rem. Not ticked, the dab is pale `lavender`; ticked, the capsule turns `blue` and the dab `coral` with a cream check.
- In a list (`tick--plain`): 32px, 44px on a touch screen, `squiggle-chip`, a small square box, `blue-deep` once ticked.
- For one fact about the thing in hand (`Already paid`). A setting that stays on is a switch (`.teacher-day-toggle`), and one of two is the sliding toggle.

## Write

```tsx
<Tick checked={paid} onChange={setPaid}>Already paid</Tick>
```

## Source

- `src/components/Tick.tsx#Tick`
