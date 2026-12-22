# Terms

Terms & privacy: the one policy, in a dialog lifted off the page, its sections in capitals.

**Markup:** `<dialog class="policy-dialog" open><div class="policy-dialog__heading"><h2>Terms &amp; privacy</h2><button aria-label="Close terms &amp; privacy">…x…</button></div><div class="policy-dialog__content"><div class="policy-information">…</div></div></dialog>`, opened by any link with `data-terms-privacy`.

- `min(760px, 100% − 2rem)`, `squiggle-panel`, 1px `rule`, the `--dialog-surface` (the sheet over the paper), `shadow-dialog`. The content scrolls inside; the heading stays.
- A pop-up's title is set like this one (600, up to 1.45rem); a booked lesson's is its date (700, up to 1.3rem). The way out is always the same 44px lilac close button, cut `squiggle-pill`.
- Section names (Booking, Payments, Changes, Your rights, Privacy) in `eyebrow-label`; most bullets lead with a bold phrase. Links inside sentences are `coral-action` at 700, not underlined.
- One name for the policy everywhere: `Terms & privacy`. Without JavaScript it is readable in the booking page itself.

## Write

```tsx
<BookingInformation />
```

Placed once, in `src/app/layout.tsx`; the policy opens as its `policy-dialog`. Its words are in `PolicyInformationBody`. Never write the rules anywhere else (Rules: said-once).

## Source

- `src/components/BookingInformation.tsx#BookingInformation`
- `src/components/BookingInformation.tsx`, find `policy-dialog`
- `src/components/PolicyInformationBody.tsx#PolicyInformationBody`
