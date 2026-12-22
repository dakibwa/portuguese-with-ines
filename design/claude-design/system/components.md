# Pieces

One section per piece. The first sentence is the summary Claude Design shows; the rest says how the piece is used. Every piece is the site's own markup, cut out of its page with the wrappers it sits in.

## Wordmark

Her lettering, blue in the paper header and cream on the blue footer. One artwork masked and filled with the text colour, 231.86 × 71.98px in the header at 1280 (218px wide on a phone) and 160px wide in the footer. The two circumflexes are their own layers. Never redraw it in a font, never place it as a picture, never give it a third colour.

## SiteHeader

The header on every public page: the wordmark home, three links and the one Booking pill. It is `paper` under the grain, 108px tall with a hairline of ink at 10% under it (84px on a phone, where the links fold into a menu button). Links are `nav-label` in `blue-deep`, `lavender-ink` under the pointer and `coral-action` on their own page; Booking is the only pill, `blue-deep` with `paper-light` text on `squiggle-pill`, 44px tall.

## AccountBar

The one blue bar of booking, Your lessons and Inês's schedule. 76px of `blue-deep` under the grain (64–65px on a phone) with the wordmark in `paper`, a thin divider, the page's name in Beth Ellen (`bar-title`, 30.72px) and a splat cut off at the right edge. Sign in is a `paper-light` pill on it, just before the menu. The public header never appears on these pages.

## SiteFooter

The footer under every page: `blue-deep` with a 2px `lavender` rule along its top. The wordmark sits left; the four links in `footer-label` capitals and Terms & privacy in `legal-label` sit right, each 44px tall. Padding is 0.85rem by `page-pad`.

## PhoneMenu

The menu on a phone, open over the page. Each place is a row 89px tall on a tall phone (72px at least) with its own splat beside it and a line in `lavender-ink` that says what is there. Sign in closes the list for anyone not signed in, and Message on WhatsApp stands under it as the one lilac button. For someone signed in a coral Book a lesson stands over it. The close button is 46px of `lavender-soft`, exactly where the menu button was.

## HomeHero

The home: her hello, the trial and its price, and three principles on lilac. Left, a `blue-deep` column holds “Olá, sou a Inês.” (`hero-title`, the second line in `hero-script`), both sized to the column, a 2px `lavender` rule as wide as the title, the lead, and two buttons: the trial with its price in `coral-action` (56px) and All prices in cream (48px). Right, a `lavender-soft` column holds three principles, each a splat (77px), a `principle-title` and a line of `principle-text`, with a `rule` between them.

## ApproachIntro

How I teach: the title in four short lines, a fan of paint and three points. The title is `page-title` (69.12px, 46.8px on a phone) in `ink` on a `lavender` column with the cream and blue fan in its corner, clear of the words. Each point is a splat, an `item-title` and a line or two of `item-text`, on a `lavender-soft` rail from 821px wide.

## TeacherBand

Who teaches, on blue. A full-width `blue-deep` band with “Meet Inês” in `band-title` (38.4px at -0.02em) and her three credentials in `paper`: native speaker from Porto, BA in Languages, Literatures & Cultures, Portuguese and English.

## EditorialCallout

A closing line and its action. One sentence in `callout-title` (58.88px at -0.045em, 36.66px on a phone) in `ink`, a short paragraph, and one coral button: Book a trial lesson. It closes How I teach.

## LessonsHero

The Lessons title beside its painted field. “Lessons and prices” in `lessons-title` (56.32px, 27.3px on a phone) in `ink` on a `lavender` column; beside it a `blue-deep` column holds the open-centre lavender field. On a phone the title takes the band and the blue column is a strip at its right edge, with the field's phone cut.

## LessonProducts

The three lessons and their prices. Each card is cut by its own radii (not a token) with a 1.5px edge; the trial card is `lavender-soft`, the others `paper-light`. A card holds an `eyebrow-label` in `lavender-ink`, the `price` in Beth Ellen (52.03px) with its length in plain bold beside it, a line of `card-text` under a `rule-soft` hairline, a splat, and one button that says Book: coral for the trial, blue for the others. The whole card is the button's target.

## LessonsClosing

The closing band of Lessons, on blue. A splat that lands, “Online or in Cedofeita, Porto” in `closing-title` (18.4px, 700) in `paper`, a line about paying in `lavender-soft`, and one cream button, Payment questions, on a `blue-deep` band cut by `squiggle-panel` (`squiggle-card` on a phone).

## FaqHero

The questions title and its splat. `questions-title` (56.32px, 34.32px on a phone, where it reads “Questions”) in `ink` on `lavender` beside the FAQ splat, 141px square at 1280.

## FaqReference

A search, the groups of questions, and one answer open. The rail (`lavender-soft` from 821px wide) holds the search, edged in `outline-edge`, and lists each group in `index-label` in `ink`, 48px a row, the current one raised in `paper-light` on `squiggle-pill`. On a phone the groups fold into the site's own list. Each group has a `group-title` in Beth Ellen; each question is a disclosure row (`question-text`) with a drawn plus or minus, its answer in `answer-text` and, where there is somewhere to go, one small lilac button. Questions open in place; nothing navigates.

## FaqContact

Still a question: WhatsApp and Book a lesson. “Ask me before you book.” in `contact-title` (30.72px at -0.035em, 28px on a phone) with two compact buttons on the same row: WhatsApp me in blue and Book a lesson in coral. On a phone the two share the row below.

## BookingStep

Booking: the lesson, where, and the calendar of free days. Cards on the `sheet`, lavender over paper with a lavender edge: first the choices on `squiggle-panel` corners, as toggles on `squiggle-tabs` (Trial, Single, Weekly; Online, In Porto) whose chosen option sits on a `blue-deep` thumb cut by `squiggle-thumb`, with the length and price at the row's end; then the month (`month-title`) with free days raised in `paper-light`, today marked in `blue-deep` and unavailable days flat on the sheet; and beside it (under it on a phone) the times of the chosen day. Made-up availability in this preview.

## PolicyDialog

Terms & privacy, the one dialog every page opens. 760px wide on paper under the `sheet`, `squiggle-panel` corners, a `rule` edge and `shadow-dialog`; the heading is `dialog-title` (23.2px, 600), the copy `dialog-text` (15.2px at 1.65), and the close button a 44px pill on a faint lavender wash. It opens modally, fades in over `motion-dialog`, and closes with Escape.

## ScheduleWeek

Inês's schedule: her tabs, the lesson happening now and her week. The five tabs sit on `paper-light` in a 52px strip on `squiggle-tabs`, with no outline; the current tab is `paper-light` text on a sliding `blue-deep` thumb. On a phone the tabs are a bar along the bottom edge, each a small mark over its name. Below, the lesson happening now or next, her week, and what is coming up. Made-up students and lessons in this preview.

## NotFound

The missing page. One sentence in `missing-title` (60.8px at line height 1.55, 36.8px on a phone) in `ink` under the FAQ's splat, and one blue button home, between the header and the footer.
