# Segmented

A few choices on one raised track, a blue thumb sliding to the one chosen.

**Markup:** `<div class="segmented segmented--three segmented--position-0"><span class="segmented__thumb" aria-hidden="true"></span><label class="is-active"><input type="radio" checked>Trial</label><label><input type="radio">Single</label><label><input type="radio">Weekly</label></div>`

- The track is 52px tall, `raised`, cut `squiggle-tabs`, with no outline of its own; the thumb is `blue`, 44px, cut `squiggle-thumb`, and slides in 260ms.
- Labels are 700 0.88rem in sentence case, `ink`, the chosen one `paper-light`; 0.82rem at 430px and under. Online and In Porto carry a 14px line icon.
- Its legend is a field name (600 0.72rem, 0.06em, capitals, `lavender-ink`). In the booking bar on a phone it is only read out, not drawn.
- Use it for a small closed choice (Trial, Single, Weekly; Online, In Porto; a length with its price; the seven days). Never a dropdown for three options, and never two segmented controls with the same options on one screen.

## Write

```tsx
<Segmented
  disabled={busy}
  hideLegend
  legend="Type"
  onChange={(value) => {
    setKind(value);
    setPreviewClashes(null);
  }}
  options={[["closed", "Time off"], ["online_only", "Online only"]]}
  value={kind}
/>
```

`Segmented` places its thumb for any number of options. `BookingCalendar` and the lesson forms write the markup by hand and move the thumb with a modifier (`segmented--three`, `--four`, `--position-N`, `--second`, `--porto`), never a style.

## Source

- `src/components/Segmented.tsx#Segmented`
- `src/components/teacher/TimeAhead.tsx`, find `<Segmented`
- `src/components/BookingCalendar.tsx`, find `segmented__thumb`
