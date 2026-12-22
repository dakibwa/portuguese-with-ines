# Button

Every action is a solid fill with its words in sentence case: coral for booking, money and confirming a loss, blue for every other main action, lilac for the one beside it.

**Markup:** `<a class="button button--coral" href="/book/">Book a lesson</a>`, or a `<button type="button">` with the same classes.

- Three sizes: `button` is 56px tall (700 0.98rem, 0.8rem × 1.9rem padding); `button--compact` 48px (0.92rem), for a pair, a card, a dialog or a form; `button--small` 40px (0.86rem, 44px on touch), beside a line of text. `teacher-quiet` is the 32px chip inside a row (600 0.78rem, `squiggle-chip`, 44px on touch). A place may set a button’s width, never its type.
- `button--coral`: `coral-action` with `paper-light` text (5.4:1). What books, charges, or confirms a loss (Delete, Discard, Cancel them). One per view: a second booking button beside it is blue, as on Lessons.
- `button--blue`: `blue-deep` with `paper-light`. Every other main action: save, send, sign in, add.
- `button--outline`: `lavender-soft` with `ink` (9:1), cut `squiggle-button-alt`. The second button. On a lilac or blue surface it is `button--outline-light`: `paper-light` with `blue-deep`.
- Under the pointer the fill changes (`coral-pressed`, `blue-hover`, `lilac-pressed`; cream turns `lavender-soft`) and the corners morph to `squiggle-button-shift`, or its mirror, over 520ms. The button and its label stay put. Reduced motion keeps only the colour. Focus keeps the visible ring.
- Disabled: `hover-wash` with `lavender-ink` words, no opacity.
- Labels say what happens in a few words: Book a lesson, Change lesson, Send on WhatsApp. Every retry says `Try again`. No underlined word stands in for a button.

## Write

```tsx
<Link className="button button--coral" href="/book/?lesson=trial" prefetch={false}>Book a trial lesson</Link>
<button className="button button--outline button--compact" onClick={signInInstead} type="button">Sign in</button>
```

A link that goes somewhere is `Link`; an action is a `<button type="button">`. The colour is a modifier: `button--coral`, `--blue`, `--outline`, `--outline-light`. So is the size: `button--compact`, `--small`.

## Source

- `src/app/approach/page.tsx`, find `className="button button--coral"`
- `src/components/AuthPanel.tsx`, find `className="button button--outline button--compact"`
- `src/app/globals.css`, find `.button--coral`
