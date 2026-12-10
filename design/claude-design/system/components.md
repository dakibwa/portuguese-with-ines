# Pieces

One section per piece. The first sentence is the summary Claude Design shows; the rest says how the piece is used. Every piece is the site's own markup, cut out of its page with the wrappers it sits in.

## Wordmark

Her lettering, blue in the paper header and cream on the blue footer. One artwork masked and filled with the text colour, 231.86 × 71.98px in the header at 1280 (218px wide on a phone) and 160px wide in the footer. The two circumflexes are their own layers. Never redraw it in a font, never place it as a picture, never give it a third colour.

## SiteHeader

The header on every public page: the wordmark home, three links and the one Booking pill. It is `paper` under the grain, 108px tall with a hairline of ink at 10% under it (84px on a phone, where the links fold into a menu button). Links are `nav-label` in `blue-deep` and turn `coral-action` under the pointer; Booking is the only pill, `blue-deep` with `paper-light` text on `squiggle-pill`, 44px tall.

## AccountBar

The one blue bar of booking, Your lessons and Inês's schedule. 76px of `blue-deep` under the grain (64–65px on a phone) with the wordmark in `paper`, a thin divider, the page's name in Beth Ellen (`bar-title`, 30.72px) and a splat cut off at the right edge. Sign in is a `paper-light` pill on it. The public header never appears on these pages.

## SiteFooter

The footer under every page: `blue-deep` with a 2px `lavender` rule along its top. The wordmark sits left; the four links in `footer-label` capitals and Terms & privacy in `legal-label` sit right, each 44px tall. Padding is 0.85rem by `page-pad`.

## PhoneMenu

The menu on a phone, open over the page. Each place is a row 78px tall with its own splat beside it, and Sign in closes the list for anyone not signed in; under them a `blue-deep` card on `squiggle-panel` holds Book a lesson and Message on WhatsApp. The close button is 46px with a `rule` edge.

## HomeHero

The home: her title, Book a lesson, and three principles on lilac. Left, a `blue-deep` column holds “Portuguese Lessons” (`hero-title`, the second word in `hero-script`), a 360 × 2px `lavender` rule, the lead and the actions: Book a lesson in `coral-action` (60px) and two compact outline buttons in `outline-light-edge`. Right, a `lavender-soft` column holds three principles, each a splat (68 × 80), a `principle-title` in `lavender-ink`, a 30 × 1px `lavender` rule and a line of `principle-text`.

## ApproachIntro

How I teach: the largest title on the site, a fan of paint and three points. The title is `page-title` (71.68px, 46.8px on a phone) in `ink` with its last word in `blue-deep`, on a `lavender` column with the cream and blue fan field behind it. Each point is a splat, an `item-title` and a line or two of `item-text`, on a `lavender-soft` rail from 821px wide.

## TeacherBand

Who teaches, on blue. A full-width `blue-deep` band with “Meet Inês” in `band-title` (38.4px at -0.02em) and her three credentials in `paper`: native speaker from Porto, BA in Languages, Literatures & Cultures, Portuguese and English.

## EditorialCallout

A closing line and its action. One sentence in `callout-title` (58.88px at -0.045em, 38.4px on a phone) in `ink`, a short paragraph, and one coral button: Book a trial lesson. It closes How I teach.

## LessonsHero

The Lessons title beside its painted field. `lessons-title` (56.32px, 31.2px on a phone) in `ink` on a `lavender` column; beside it a `blue-deep` column holds the open-centre lavender field. On a phone the title takes the band and the blue column is a strip at its right edge, with the field's phone cut.

## LessonProducts

The three lessons and their prices. Each card is cut by its own radii (not a token) with a 1.5px edge; the trial card is `lavender-soft`, the others `paper-light`. A card holds an `eyebrow-label` in `lavender-ink`, the `price` in Beth Ellen (55.04px), a `duration-label` tag on a squiggle pill, a line of `card-text` under a `rule-soft` hairline, a splat, and one button: coral for the trial, outline for the others.

## LessonsClosing

The closing band of Lessons, on blue. A splat that lands, “In Porto or online” in `closing-label` capitals (19.2px, 15.2px on a phone) in `paper`, a line about price, and two compact buttons: Book a lesson in coral and Payment questions in outline, on a `blue-deep` band cut by `squiggle-panel` (`squiggle-card` on a phone).

## FaqHero

The questions title and its splat. `questions-title` (58.88px, 37.44px on a phone) in `ink` beside the FAQ splat, 268.8px square at 1280.

## FaqReference

The index and the groups of questions, one open. The index lists each group in `index-label` capitals in `ink`, the current one in `coral-pressed` on the `lavender-soft` rail from 821px wide (`coral-action` on paper), in 56px rows; each group has a `group-title` in Beth Ellen; each question is a disclosure row (`question-text`) with a drawn symbol, and its answer in `answer-text`. Questions open in place; nothing navigates.

## FaqContact

Still a question: WhatsApp and Book a lesson. An eyebrow (“Not sure yet?”), “Ask me before you book.” in `contact-title` (48.64px at -0.04em), and two compact buttons: Message on WhatsApp in coral, since asking is this page’s main action, and Book a lesson in outline.

## BookingStep

Booking: the lesson, where, and the calendar of free days. Two cards on the `sheet`, lavender over paper with a lavender edge: first the choices on `squiggle-panel` corners, as segmented strips on `squiggle-tabs` (Trial, Single, Weekly; Online, In Porto) whose chosen option sits on a `blue-deep` thumb cut by `squiggle-thumb`, with the length and price beside them; then the month (`month-title`) with free days raised in `paper-light`, today marked in `blue-deep` and unavailable days greyed. Made-up availability in this preview.

## PolicyDialog

Terms & privacy, the one dialog every page opens. 760px wide on paper under the `sheet`, `squiggle-panel` corners, a `rule` edge and `shadow-dialog`; the heading is `dialog-title` (23.2px, 600), the copy `dialog-text` (15.2px at 1.65), and the close button a 44px pill on a faint lavender wash. It opens modally, fades in over `motion-dialog`, and closes with Escape.

## ScheduleWeek

Inês's schedule: her tabs, the lesson happening now and her week. The five tabs sit on `paper-light` in a strip with a 1px `blue-deep` edge on `squiggle-tabs`; the current tab is `paper-light` text on a sliding `blue-deep` thumb. Below, the lesson happening now, what is coming up and her week. Made-up students and lessons in this preview.

## NotFound

The missing page. One sentence in `missing-title` (60.8px at line height 1.55, 36.8px on a phone) in `ink`, between the header and the footer.
