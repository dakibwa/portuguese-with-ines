# SignIn

Almost there: the chosen lesson stays on the left while the card on the right creates an account or signs in.

**Markup:** `<div class="auth-panel"><h3>Almost there</h3><div class="auth-tabs auth-tabs--register" role="tablist">…Create account, Sign in…</div><form class="auth-panel__form"><label><span>Your name</span><input></label>…<button class="button button--coral booking-confirm-button" type="submit">Create my account</button></form></div>` in `.booking-confirmation-main`, beside the lesson’s rows.

- A `sheet` card cut `squiggle-card`, its Beth Ellen heading centred. Here it fills its side; standing alone (Your lessons, Inês’s schedule) it is at most 460px wide and opens on a small splat.
- Fields: at least 44px, 1px `rule`, `squiggle-field`, `raised`, two to a row where the card has 500px. Focus shows one clear blue boundary in place of the border, never the button’s rings.
- One `legend-label` name per field in `lavender-ink`, with no icon (`Your name`, `Email`, `Password`); the password hint sits small under its field (`At least 8 characters.`). NIF is optional and its placeholder says what it is for.
- The final action is full width, and coral only as a booking’s last step (`keepCopy`). Everywhere else it is blue.
- Under `Sign in`, the other ways in (`Email a link`, `Forgot password`) are lavender chips side by side (`.teacher-quiet`), never underlined words.
- Google’s own button stands above the toggle in a white frame, no wider than the 400px it can fill, with `or` beneath it, wherever `GOOGLE_CLIENT_ID` is set and it loads. The preview is without it.

## Write

```tsx
<AuthPanel heading="Almost there" initialMode="register" keepCopy onSignedIn={setStudent} />
```

Account creation and sign-in, as `BookingCalendar` places it beside the chosen lesson.

## Source

- `src/components/AuthPanel.tsx#AuthPanel`
- `src/components/GoogleSignInButton.tsx#GoogleSignInButton`
- `src/components/BookingCalendar.tsx`, find `<AuthPanel`
