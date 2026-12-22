# BookingPage

Book a Lesson: the site header becomes a blue bar that names the page, and the booking card beneath it opens on the lesson’s choices and the calendar.

**Markup:** `<header class="site-header is-bar">` (the wordmark, `Book a Lesson` in Beth Ellen, `Sign in`, the menu button, a splat), then `<main class="book-page">` with `.unified-calendar--booking` (the choices bar over the month’s calendar and the chosen day’s times), then the footer.

- The bar is `blue-deep` with the grain and a splat cut off at its right edge. Its title is `display-bar`: `Book a Lesson` to a visitor, `Your Lessons` to a student, and it does not change under a booking being finished.
- A visitor’s `Sign in` is a 44px `paper-light` pill in the bar. On a phone it and the splat go, and `Sign in` is the last row of the menu.
- The card carries no second Book a lesson title (it is kept for screen readers).
- `.booking-provider` is the `booking` container: its cards are laid out by the column’s width, not the window’s. From 700px the choices, the calendar and the times are a card each, the times beside the calendar once a day is chosen; narrower, all three share one.
- One decision at a time: what is decided folds into a row that opens to change it (no “booking pile-up”). Decisions never turn the page; what they bring dissolves in from a few pixels below while the rest stays still.

## Write

```tsx
<BookingFlow />
```

The whole of `/book/` (`src/app/book/page.tsx`): it draws its own `SiteHeader`, the card (`BookingCalendar`) and `SiteFooter`.

## Source

- `src/components/BookingFlow.tsx#BookingFlow`
- `src/components/BookingCalendar.tsx#BookingCalendar`
- `src/app/book/page.tsx`, find `<BookingFlow`
