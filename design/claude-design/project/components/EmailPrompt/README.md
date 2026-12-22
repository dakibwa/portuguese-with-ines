# EmailPrompt

Add your email: asked first when a student with no email arrives, with their lessons held back until it is sent.

**Markup:** `<section class="card-prompt email-prompt card-prompt--open"><span class="card-prompt__icon">…</span><div class="card-prompt__body"><h3>Add your email</h3><p>So you can sign in on any phone or computer.</p><form class="email-prompt__form">…the field, Add email…</form></div></section>`

- The same card as CardPrompt. The field and blue `Add email` (`button--compact`) share a row where they fit and stack on a phone. The button keeps the disabled look until something is typed.
- After sending: `Check your email` / `Open the link we sent to … on this phone or computer.` Your details then reads `Not confirmed yet` until that link is opened.
- One card at a time stands above their lessons: this one, then CardPrompt, then where they live.
- `Where do you usually live?` is for a student who needs to give a country for online receipts. It pairs a searchable country field (`ResidenceSelect`) with blue `Save`. Portugal and the connection country appear first. Neither is chosen automatically. The same field is used in booking and Edit details.

## Write

Drawn once, by `MyLessons` in `src/components/MyLessons.tsx`: change it there, and never write a second copy.

## Source

- `src/components/MyLessons.tsx`, find `email-prompt-heading`
- `src/components/ResidenceSelect.tsx#ResidenceSelect`
