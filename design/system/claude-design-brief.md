# Português com a Inês — Design Brief

Português com a Inês is Inês's site for one-to-one Portuguese lessons in Porto and online: four public pages that say how she teaches and what it costs, a booking journey where students book, move, cancel and pay for their own lessons, and her schedule, where she runs her week and her students.

## Signature
- Warm cream `paper` with its grain under everything.
- Inês's own hand: Beth Ellen for titles, headings, prices and Welcome; Montserrat for everything else; labels and buttons in capitals.
- Splats of paint where another site would put an icon or a picture; Lucide line icons only inside controls and facts.
- A squiggle edge on every drawn surface; only dots are round.
- Blue marks where you are and what you chose; coral is booking and money; lilac is quiet.
- Her voice: first person, warm and plain, with Portuguese where it is hers (`Olá Marta!`).
- Never: a box in a box, urgency, emoji, an exclamation mark in the interface, a gradient fade, green.

## Palette (light)
- **paper, sheet and ink**: `--paper` `#f5ecd9`, `--paper-light` `#fbf4e5` (Raised cream), `--raised` `{paper-light}` (booking and schedule name for `paper-light`), `--sheet` `rgba(170, 164, 230, 0.13)` (Every card and dialog), `--lavender-ink` `#554f91` (Quiet text on cream and on sheets), `--ink` `#1a3169`
- **blue, lilac and coral**: `--lavender` `#aaa4e6` (lilac of the splats), `--lavender-soft` `#dcd8f5` (home's principles column), `--blue-deep` `#203e82` (one brand blue), `--blue` `{blue-deep}` (Alias of `blue-deep`), `--coral` `#ef5d3c` (Booking's colour as paint, not text), `--coral-action` `#b43a26` (coral that carries words and actions), `--coral-pressed` `#95301f` (coral button under the pointer), `--lilac-pressed` `#cdc8f1`, `--warning-ink` `#a73523`, `--lilac-on-blue` `rgba(220, 216, 245, 0.72)`
- **washes, rules and edges**: `--booked` `#f9ddcc` (booked day or lesson on the calendar), `--weekly` `#d2cce6` (weekly lesson on the calendar), `--online-only` `#cfe4f6` (Time that can only be booked online), `--rule` `rgba(139, 130, 211, 0.72)` (hairline of every card), `--rule-soft` `rgba(139, 130, 211, 0.38)` (Fainter hairlines), `--outline-edge` `rgba(26, 49, 105, 0.55)` (outline button's 1.5px edge (3.1:1 on `paper`)), `--outline-light-edge` `rgba(245, 236, 217, 0.62)`, `--hover-wash` `rgba(170, 164, 230, 0.2)` (fill of a quiet control under the pointer)

## Typography
- **Faces**: `montserrat` "Montserrat", Arial, sans-serif; `beth-ellen` "Beth Ellen", cursive
- *Type styles are measurements, not CSS classes.*
- **Display** (`beth-ellen`): `display-hero` 61.44px/1.02 w400 ls -0.035em; `display-approach` 71.68px/1.05 w400 ls -0.045em; `display-missing` 60.8px/1.55 w400 ls -0.03em; `display-page` 58.88px/1.08 w400 ls -0.035em; `display-callout` 58.88px/1.08 w400 ls -0.045em; `display-lessons` 56.32px/1.02 w400 ls -0.035em; `display-price` 55.04px/1 w400 ls -0.035em; `display-contact` 48.64px/1.42 w400 ls -0.04em; `display-band` 38.4px/1.42 w400 ls -0.02em; `display-section` 38.4px/1.42 w400 ls -0.035em; `display-bar` 30.72px/1.1 w400 ls -0.035em; `display-principle` 23.04px/1.4 w400 ls -0.025em
- **Text** (`montserrat`): `hero-lead` 25.6px/1.25 w400; `callout-copy` 20px/1.42 w400; `body-copy` 18px/1.42 w400; `item-title` 18.4px/1.3 w600; `copy-small` 16.8px/1.42 w400; `faq-question` 16.32px/1.42 w400; `month-title` 16.8px/1.3 w700; `week-title` 24.8px/1.45 w600 ls -0.035em; `student-name` 15.2px/1.35 w600; `next-lesson` 14.72px/1.4 w500
- **Labels** (`montserrat`): `button-label` 12.48px/1.15 w600 ls 0.19em; `button-label-compact` 11.2px/1.15 w600 ls 0.14em; `nav-label` 13.12px/1.42 w700 ls 0.14em; `eyebrow-label` 12.48px/1.42 w700 ls 0.14em; `index-label` 12.48px/1.42 w700 ls 0.1em; `closing-label` 19.2px/1.42 w700 ls 0.12em; `footer-label` 11.52px/1.42 w700 ls 0.11em; `tab-label` 11.2px/1.2 w700 ls 0.12em; `legend-label` 10.24px/1.3 w700 ls 0.12em; `tag-label` 9.28px/1.5 w700 ls 0.07em

## Layout, Radii, Spacing & Motion
- **spacing**: `--gap-hair` `0.3rem`, `--gap-label` `0.35rem`, `--gap-chip` `0.4rem`, `--gap-row` `0.5rem`, `--gap-pair` `0.6rem`, `--gap-actions` `0.65rem`, `--gap-list` `0.75rem`, `--gap-card` `0.85rem`, `--gap-block` `1rem`, `--gap-panel` `1.25rem`, `--gap-wide` `1.5rem`, `--gap-section` `2rem`
- **radius**: `radius-round` `50%`, `radius-pill` `999px`
- **shadow**: `--shadow-lift-coral` `0 12px 22px -14px rgba(149, 48, 31, 0.75)`, `--shadow-lift-blue` `0 12px 22px -14px rgba(26, 49, 105, 0.7)`, `--shadow-lift-lilac` `0 12px 22px -14px rgba(85, 79, 145, 0.6)`, `--shadow-dialog` `0 24px 65px rgba(26, 49, 105, 0.26)`, `--shadow-menu` `0 14px 30px rgba(17, 31, 72, 0.3)`, `--shadow-raised` `0 1px 2px rgba(26, 49, 105, 0.25)`
- **squiggle**: `--squiggle-card` `57px 23px 52px 29px / 26px 55px 25px 49px`, `--squiggle-panel` `48px 20px 44px 24px / 22px 46px 21px 42px`, `--squiggle-button` `44px 18px 40px 22px / 20px 42px 19px 38px`, `--squiggle-button-alt` `20px 42px 19px 38px / 44px 18px 40px 22px`, `--squiggle-button-shift` `38px 24px 46px 16px / 24px 36px 23px 44px`, `--squiggle-button-alt-shift` `24px 36px 23px 44px / 38px 24px 46px 16px`, `--squiggle-tile` `37px 15px 34px 19px / 17px 36px 16px 32px`, `--squiggle-tabs` `35px 14px 32px 18px / 16px 34px 15px 30px`, `--squiggle-field` `33px 13px 30px 16px / 15px 31px 14px 28px`, `--squiggle-thumb` `27px 11px 25px 14px / 12px 26px 12px 24px`, `--squiggle-pill` `27px 11px 25px 14px / 12px 26px 12px 24px`, `--squiggle-chip` `26px 10px 23px 13px / 12px 24px 11px 22px`
- **layout**: `--page-pad` `clamp(1.5rem, 4.4vw, 5rem)`, `--pad-card` `clamp(1rem, 2.4vw, 1.5rem)`, `--pad-dialog` `clamp(1.25rem, 4vw, 1.7rem)`, `--header-height` `108px`, `booking-container` `1100px`, `student-card-wide` `56.75rem`, `student-grid-min` `28rem`, `prose-measure` `720px`
- **easing**: `--motion-ease` `cubic-bezier(0.22, 1, 0.36, 1)`, `--motion-ease-out` `cubic-bezier(0.16, 1, 0.3, 1)`, `--motion-ease-in-out` `cubic-bezier(0.45, 0, 0.2, 1)`, `--motion-pen` `cubic-bezier(0.61, 1, 0.88, 1)`, `--motion-spring` `cubic-bezier(0.3, 1.25, 0.5, 1)`, `--motion-spring-firm` `cubic-bezier(0.25, 1.05, 0.5, 1)`
- **duration**: `--motion-surface` `190ms`, `--motion-route` `240ms`, `--motion-dialog` `260ms`, `--motion-page` `620ms`, `--motion-land` `900ms`

## Hard Bans & Rules
- **Retired tokens**: never use `--green` (use `blue`); never use `--green-deep` (use `blue-deep`)
- **paper-first**: Every page is `paper` with its grain; a full-width blue ground is `blue-deep` with the same grain.
- **coral-is-booking**: Coral is booking and money: booking actions, booked lessons and anything that charges.
- **one-coral-fill**: One coral button in a view, and two coral fills never side by side: the neighbour turns blue or outline. (Tried and rejected.)
- **no-fades**: Colours never fade into one another.
- **no-emoji**: No emoji anywhere in the site.
- **reduced-motion**: With reduced motion, every page arrives at once and every splat and hat is still.
- **fonts-from-the-site**: The fonts load with the site through `next/font`, never from Google at run time.
- *+24 more rules in `design/system/project/README.md`.*

## Components
- **Booking**: `Agreement` (Agree to terms & privacy); `BookingBar` (lesson's three choices in one bar); `BookingPage` (Book a Lesson); `BookingSuccess` (You're booked in); `ConfirmBooking` (last step); `PaymentFacts` (What payment means); `SelectionBar` (chosen time waiting to be confirmed); `SignIn` (Almost there); `Welcome` (What a sign-in link opens)
- **Controls**: `BookingAlert` (problem said plainly in one coral panel); `Button` (Every call to action); `Segmented` (choice of two or three options on one raised track)
- **Your lessons**: `CardPrompt` (Confirm your card payments); `EmailPrompt` (Add your email); `LessonDialog` (booked lesson opened from the calendar); `PastLessons` (Lessons already had); `YourDetails` (Edit details); `YourLessons` (student's home on the site)
- **Brand**: `EditorialRule` (drawn rule under a display heading); `Splats` (organic paint marks that stand in for icons and pictures); `Wordmark` (Inês's hand-lettered name, the site's only logo)
- **Expressions**: `ExpressionPicker` (Uma expressão para ti)
- **Site**: `FAQ` (Questions before booking); `HomeHero` (home page's first screen); `HowITeach` (How I teach (`/approach/`)); `LessonsPage` (Lessons and prices); `SiteFooter` (blue band that closes every page); `SiteHeader` (shared header on every page); `Terms` (Terms & privacy)
- **Inês's schedule**: `NextLesson` (blue band over Inês's tabs); `Receipts` (Receipts: the month's payments with what still needs a receipt issued, and Download CSV); `ScheduleExpressions` (Inês's Expressions tab); `ScheduleLessonDialog` (lesson opened from Inês's timetable); `ScheduleProfile` (Inês's Profile tab); `ScheduleTabs` (five tabs of Inês's schedule on one cream track); `StudentInvite` (student's card opened to invite them); `StudentProfile` (student's card opened on their profile); `Students` (Inês's Students tab); `Timetable` (Inês's week in hours)
- **Phone**: `PhoneConfirm` (confirm step on a phone); `PhoneHome` (home hero on a phone); `PhoneMenu` (wordmark and a close button); `PhoneStudentCard` (student's card opened on a phone); `PhoneTimetable` (Inês's timetable on a phone); `PhoneYourLessons` (Your lessons on a phone)

> Canonical source: `design/system/project/` (`README.md`, `tokens.json`, `components/README.md`). Compiled by `site.mjs --brief`; do not edit by hand.
