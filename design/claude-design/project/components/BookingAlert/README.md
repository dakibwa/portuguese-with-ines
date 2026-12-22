# BookingAlert

A problem said plainly in one coral panel, with its ways on.

**Markup:** `<div class="booking-alert" role="status"><svg class="lucide lucide-circle-alert"/><div class="booking-alert__body"><strong>We couldn’t check the calendar.</strong><p>The booking system is busy.</p><div class="booking-alert__actions"><button class="button button--outline button--compact">Try again</button>…</div></div></div>`

- 1.5px `coral` edge, `squiggle-field`, a 10% coral wash; an 18px icon in `coral-action`, then the message in `ink`, 600 at 0.9rem.
- The ways on come under the message as 48px outline buttons side by side (Try again, Message Inês, Sign in). An alert over the whole calendar or account has them on the message's own row where the booking column is 700px or wider.
- It stands over the button that was pressed, in the card, row or form it belongs to; one that covers a whole tab stands in that tab’s place.
- One message, no apology paragraph: "We couldn’t check the later weeks just now." Failures say `couldn’t`.
- Inês's schedule mostly uses `teacher-inline-error`: the same panel without the icon, its words 0.8rem and its retry `button--small`. What a press did there is `.teacher-said`, one band that stays at the top of the window until its cross is pressed, with `Undo` or `Put it back` in it where there is one.
- Good news is never this panel: it is `booking-outcome`, lavender with a 20px tick.

## Write

```tsx
<div className="booking-alert booking-alert--error" role="alert">
  <AlertCircle size={18} aria-hidden="true" />
  <div className="booking-alert__body">
    <p>{error}</p>
    <div className="booking-alert__actions">{/* its ways on */}</div>
  </div>
</div>
```

As `AuthPanel` writes it. With no way on, it is the icon and a `<p>`. Give it an `id` when a field points at it with `aria-describedby`.

## Source

- `src/components/AuthPanel.tsx`, find `className="booking-alert booking-alert--error"`
- `src/components/BookingCalendar.tsx`, find `booking-alert`
- `src/app/schedule/teacher-schedule.css`, find `.teacher-inline-error`
