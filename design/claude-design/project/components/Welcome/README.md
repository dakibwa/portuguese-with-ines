# Welcome

What a sign-in link opens: the splat, a handwritten Welcome, one line and one blue button. No password, no dabs.

**Markup:** `<div class="auth-panel sign-in-link"><span class="asset-mark auth-panel__mark">…</span><h2>Welcome</h2><p class="auth-panel__intro">Your lessons with Inês, all in one place.</p><form class="sign-in-link__form"><button class="button button--blue booking-confirm-button" type="submit">See my lessons</button></form></div>`

- Keep the splat and the Beth Ellen `Welcome`: a plain card heading here read as a regression (Dan, 2 Nov 2026).
- From a link to pay, the line is `Sign in to pay for your lessons.` and the button is coral.
- For a student with no email the card adds `Your email` and `So you can sign in on any phone or computer.`, and `See my lessons` waits in `hover-wash` until an address is typed.
- A link that cannot be used says why and offers `Email me a new link` instead, or `Back to your lessons` to someone already signed in.
- One step to a screen, nothing said twice: the rules and what they pay for come on the card page that follows.

## Write

Drawn once, by `BookingCalendar` in `src/components/BookingCalendar.tsx`: change it there, and never write a second copy. It is what a sign-in link opens.

## Source

- `src/components/BookingCalendar.tsx`, find `<h2>Welcome</h2>`
