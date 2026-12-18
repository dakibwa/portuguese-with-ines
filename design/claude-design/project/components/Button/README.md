# Button

Use a solid fill for every action. Use coral or blue for a primary action, lilac on paper and cream on coloured surfaces for secondary choices.

**Markup:** `<a class="button button--coral" href="/book/">Book a lesson</a>`, or a `<button>` with the same classes. Add `button--compact` for the pair beside a main action.

- `button` is 60px tall, `squiggle-button`, 0.9rem × 2.7rem padding, set in `button-label` (0.78rem, 600, 0.19em, uppercase). `button--compact` is 50px, 0.7rem at 0.14em.
- `button--coral`: `coral-action` with `paper-light` text (5.4:1). Booking and anything that books, pays or sends. One per view.
- `button--blue`: `blue-deep` with `paper-light`. A main action that is not booking (Save hours), or the selected agreement beside a coral action, so two coral fills never sit side by side.
- `button--lilac`: `lavender-soft` with `ink` (9:1). Something to do rather than a way out: Take some hours off, Add a new student, Send again.
- `button--outline` and `button--quiet` keep the alternate silhouette and use a lilac fill. On blue, `button--outline-light` uses cream with blue lettering.
- Keep the button and its label fixed during hover, focus and press. Change the fill and morph the corners using `squiggle-button-shift` or its mirror over 520ms. Respect reduced motion and retain a visible focus ring.
- A disabled action uses a muted fill and stays still.
- Labels say what happens in a few words: Book a lesson, Change, Move lesson, Send on WhatsApp. Every booking action says `Book a lesson`; every retry says `Try again`. No underlined word stands in for a button.

## Write

```tsx
<Link className="button button--coral" href="/book/?lesson=trial">Book a trial lesson</Link>
<button className="button button--outline button--compact" onClick={signInInstead} type="button">Sign in</button>
```

A link that goes somewhere is `Link`; an action is a `<button type="button">`. The colour is a modifier: `button--coral`, `--blue`, `--lilac`, `--outline`, `--outline-light`; `button--compact` for the pair beside a main action.

## Source

- `src/app/approach/page.tsx`, find `className="button button--coral"`
- `src/components/AuthPanel.tsx`, find `className="button button--outline button--compact"`
- `src/app/globals.css`, find `.button--coral`
