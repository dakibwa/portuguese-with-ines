# Português com a Inês

Inês teaches one-to-one European Portuguese in Porto and online. Her site, portuguesewithines.com, says how she teaches and what it costs, lets students book, move, cancel and pay for their own lessons, and is where she runs her week. This system is that site as it draws itself on 22 December 2026, measured in Chromium at 1280 × 800 and 390 × 844: every value here was read from the rendered page with `getComputedStyle`, and every preview is the site's own markup drawn with the site's own stylesheet.

## Signature

What makes a screen hers, in the order a person notices it:

1. **Warm cream paper with a grain.** Every page is `paper` (#f5ecd9) under `paper-grain.svg`. Blue grounds are `blue-deep` with the same grain. Never white, never a flat colour across a full width.
2. **Her hand for titles.** Beth Ellen, a handwritten face, in sentence case and tracked tight; Montserrat for everything read.
3. **Paint, not icons.** A splat of her paint sits beside the idea it names, and a dab of paint is the bullet where facts are listed.
4. **Squiggle corners.** No two corners of a surface match. Buttons, panels, tabs, pills and fields take one of twelve hand-drawn radii, and a button changes shape in place.
5. **Blue and lavender, coral to book.** Deep ink (#1a3169) leads on type, the wordmark, large blue areas and every main button that does not book. Use the brighter blue (#203e82) for hover feedback and paint accents. Coral fills what books, charges or confirms a loss, once in a view.

## Words

- Inês speaks, in the first person: “Ask me before you book.” “We talk. I correct you as we go.”
- Short, plain sentences in sentence case, titles included: “Questions before booking?” Two titles are names and take capitals: Book a Lesson, Your Lessons.
- Buttons, toggles and tabs are drawn as they are written: `Book a lesson`. Capitals are for the small words that name something (the menu, a field, a legend, a weekday, a tag); those are written in sentence case too, and the stylesheet sets them.
- Prices in euros without decimals: €20, €25, €35. Durations as `60 mins`.
- Portuguese keeps its accents: Português, Inês.

## Colour

| Role | Tokens | Rule |
| --- | --- | --- |
| Ground | `paper`, `paper-light` | Paper under grain is the page; `paper-light` is raised paper: dialogs, cards, tabs. |
| Identity | `blue-deep`, `lavender`, `lavender-soft` | The blue grounds the footer, the account bar, the Booking pill and the home's title column; lavender is the title bands of How I teach, Lessons and the FAQ, the script word, rules and paint; `lavender-soft` holds the principles, the trial lesson, the second button of a pair and, from 821px wide, the rails of How I teach and the FAQ. |
| Text | `ink`, `lavender-ink`, `lavender-soft` | `ink` for all text on paper (10.60:1); `lavender-ink` for labels, a second line and an example in an empty field (6.14:1); `lavender-soft` for second lines on blue (9.00:1). |
| Action | `blue-deep`, `coral-action`, `coral-pressed`, `coral` | `blue-deep` fills a view's main button (paper-light on it 11.36:1). When it books, charges or confirms a loss it is `coral-action` instead (5.36:1), and only one is. `coral-pressed` is coral under the pointer, and words that warn on `lavender-soft` (5.58:1). `coral` is paint and the focus outline, never text (2.84:1). |
| Booking | `sheet`, `raised`, `booked`, `weekly`, `online-only` | The booking cards are lavender laid thinly over paper; what is pressed or read on them is raised paper; booked, weekly and online-only days have their own wash, never colour alone. |
| Edges | `rule`, `rule-soft`, `outline-edge`, `outline-light-edge`, `lilac-on-blue` | Rules are decoration (2.06:1); a control's edge that must be seen, such as the FAQ's search field, is `outline-edge` (3.14:1 on paper); `outline-light-edge` draws a line on blue (5.06:1); `lilac-on-blue` edges the calendar's blue lesson tips (5.45:1). |
| Warning | `warning-ink` | Words that warn on a pale wash (5.63:1). |

`ink` and `blue` both use `blue-deep` in the stylesheets. There is no green.

## Type

- **Beth Ellen 400** for titles, prices and the account bar; never for body text, labels or capitals. Display tracking is always negative, from -0.02em to -0.045em; big titles sit at line height 1–1.15 (How I teach 1.32, the missing page 1.55), section titles at 1.42.
- **Montserrat**, one variable file declared at 400, 600 and 700, for everything else. Body is 18px at line height 1.42 in `ink`, 17px on a phone.
- **Controls** are Montserrat 700 in sentence case with no tracking: 15.68px on the main button, 14.72px on a compact one, 13.76px on a small one, 14.08px in a toggle or a tab. A place may set a button's width, never its type.
- **What someone types** is Montserrat 400–600, and on a touch screen never under 16px, or an iPhone zooms the page as the field is tapped. A box for more than a line starts small and grows with the words; it has no resize corner.
- **Labels** are Montserrat 600–700 in full capitals, 9.6–13.12px, a few words at most: the menu and an eyebrow tracked 0.14em, the footer 0.11em, the name of a field, a choice or a fact 0.06em, and so is a tag. They are capitals, not small capitals; only the footer's Terms & privacy stays in sentence case.
- Titles scale with the window or their column: How I teach is 69.12px at 1280 and 46.8px at 390; the home title 102.86px and 57.75px. The type styles list each measured size and where it was read.
- The home title's second line, “a Inês.”, is the same face in lavender, italic, at -0.04em.

## Shape

- Twelve squiggle radii, one per kind of thing (`squiggle-card`, `-panel`, `-button`, `-tabs`, `-pill`, `-field`…). Each is eight values: no corner repeats its neighbour.
- Two buttons side by side are never the same drawing: the first takes `squiggle-button`, the second its mirror `squiggle-button-alt`. Under the pointer each moves to its `-shift` twin.
- On wide screens the three lessons sit side by side. On phones, each row puts the price and duration next to the booking button, with a short description below.

## Space and layout

- The page margin is `page-pad`, clamp(1.5rem, 4.4vw, 5rem): 56.32px at 1280; under 560px wide it is 1.25rem, 20px at 390. Content at 1280 is 1167px wide.
- Twelve gap tokens run from 0.3rem to 2rem; the account bar, Inês's tools and the lists of details use six of them, the other six are declared but not yet used. Cards pad with `pad-card`, dialogs with `pad-dialog`.
- The public header is 108px with a hairline of ink at 10% under it (84px on a phone). The account bar of booking and the schedule is 76px (64–65px on a phone).
- Buttons come in three heights: 56px for the main action of a page, 48px beside it and in booking, 40px for a tool among rows. A small action inside one of Inês's rows is a 32px chip. The Booking pill, Sign in, footer links, tabs, toggles, times and a dialog's close are 44px, the phone menu's close 46px. Under a finger nothing is shorter than 44px: the small button and the chip grow to it.
- A main button fills its row on a phone and keeps its own width on anything wider. Two side by side share the row.
- What holds words is sized in `rem` or wraps, so it grows with the browser's own text size. Paint keeps its size, and gives way where there is no room for both.

## Depth

Three shadows: a dialog, what floats over the page (an open list, a menu, a lesson's tip) and the thumb of a timetable toggle. A card has none.

## Motion

- One ease for nearly everything, `motion-ease` (cubic-bezier(.22, 1, .36, 1)): fast out, long settle. Links and surfaces change colour in `motion-surface` (190ms); a dialog fades in over 260ms.
- Keep every action filled and stationary. The fill changes in 200ms and the corners settle in 520ms on `motion-spring`. Keep labels and tap areas fixed. With reduced motion, keep the colour feedback.
- Keep the header steady. Pages slide over the menu on a phone and settle in place on a wider screen. Keep the menu visible until the destination is ready. With `prefers-reduced-motion` there is no page turn and no smooth scrolling.

## States

- Under the pointer coral turns `coral-pressed`, blue `blue-hover`, and lilac and cream `lilac-pressed`, and the button takes its `-shift` cut.
- What cannot be pressed yet is a `hover-wash` with its words in `lavender-ink`: still readable, never a faded copy of itself.
- A loss is asked about where it was pressed: the question, what goes with it and its two buttons take the button's place, and `Escape` or the second button puts it back.
- What went wrong is said over the button that was pressed, never at the top of the page.
- An edit made in its row ends in a small blue tick and a quiet cross. The tick is a Save like any other, so it is never coral.
- The active menu item changes colour. Keep the baseline clear.
- **Keyboard:** a 2px `coral` outline 5px out, around a ring of `paper-light` (2px) and `blue-deep` (5px), so it shows cleanly on paper, lilac and blue alike across public pages, booking and Inês's schedule. Text fields show one clear blue boundary instead. In a box that cuts off its edges (a timetable’s day, a list’s row, a menu) the ring is drawn inside the control.

## Marks

- **The wordmark** is one cream artwork (`wordmark-cream.webp`, 760 × 236) used as a mask and filled with the text colour: `blue-deep` in the paper header, `paper` in the blue footer. Its two circumflexes are separate layers. Never shown as a picture, never another colour.
- **Splats** are her paint, one per idea: the three principles on the home, the three points of How I teach, each phone menu row, each lesson card, the FAQ title, each choice on the way to confirming a lesson. Never an icon set, never recoloured, never cropped.
- **Fields** are the two painted grounds by the page titles: the fan behind How I teach's title and the open-centre splat on the blue column beside the Lessons title, each with a phone cut.
- **Dabs**: `--payment-dab`, a paint dab drawn as a mask, is the bullet where facts are listed; the booking emails use four dab images.
- **Hatches** mark days in the calendar: a day off is hatched one way; a day with a lesson takes `--hatch-booked`, finer and fainter, leaning the other. Never an underline or a dot.

## Choosing

Nothing opens a browser's own picker (Dan, 21 Dec 2026).

- **A day** is pressed on a month: a cream day is free, `blue-deep` is chosen, and every mark on it is in the key below. Inês paints a run of days off by dragging along them, or by pressing its first and last.
- **A time, or a count of hours or weeks**, slides. The value reads above its track in words (`17:30`, `4 weeks`), the arrow keys move it a step, and it only stops where the answer is allowed. A time can still be typed, to the minute.
- **Two to four choices** are a toggle with every choice in view. **A longer list** opens the site's own, on `raised` with `shadow-menu`; typing jumps to a match.
- **Yes or no** is a dab of paint that fills when it is on.
- **Money and a lesson's length are typed**, with the `€` or `mins` beside the number. A slider for them was tried and rejected the same day.

## Pages

- **Home:** the blue column with “Olá, sou a Inês.”, one line about her lessons, the trial and its price in coral, and All prices in cream; beside it the lavender-soft column of three principles, each with a splat; below, “What would we talk about?” and a way into the coffee order.
- **How I teach:** the title in four short lines, a fan of paint, three points with splats, a coffee to order in Portuguese, the blue band “Meet Inês”, and the callout “Beginners welcome.” with its action.
- **Lessons and prices:** the title on lavender beside its painted field on blue, three cards (Trial lesson €20, 60 minutes €25, 90 minutes €35) and a closing band on blue.
- **FAQ:** the title with a splat, a search, the groups in `ink` on the `lavender-soft` rail from 821px wide with the current one raised in cream, questions that open in place, and “Ask me before you book.” with WhatsApp me and Book a lesson.
- **Booking** and **Your lessons:** the blue account bar with its cut splat, the choices, the calendar of free days on the sheet, and the times of the chosen day beside it (under it on a phone).
- **Inês's schedule:** the same bar, five tabs on raised paper (Students, Timetable, Receipts, Expressions, Settings; along the bottom edge on a phone), the lesson happening now and her week.
- **A missing page** says so in her hand and has one button home.
- **Dialogs** share one scrim, one inset and one close. Terms & privacy is the one every page opens: paper under the `sheet`, `squiggle-panel`, a `rule` edge, `shadow-dialog`.

## Rules

- **paper-grain** Every ground is paper or blue-deep with the grain over it.
- **two-faces** Beth Ellen for titles, Montserrat for the rest; nothing else.
- **sentence-case** Titles, copy, buttons and choices in sentence case, but for the names Book a Lesson and Your Lessons; capitals come only from the label styles, and outside the menu nothing in capitals is pressed.
- **coral-books** Coral fills what books, charges or confirms a loss, once in a view, and nothing decorative; every other main action is `blue-deep`. Coral text sits on paper as `coral-action`, or on `lavender-soft` as `coral-pressed`.
- **own-pickers** Days, times, counts and lists are chosen with the site's own controls; money and a lesson's length are typed.
- **squiggle-corners** A drawn surface takes a squiggle radius from the tokens; paired buttons alternate the two drawings.
- **paint-marks** Ideas are marked with her splats, lists with dabs, calendar days with hatches.
- **three-shadows** Depth comes from the three shadow tokens only.
- **focus-ring** Under the keyboard everything takes the site-wide ring: a 2px coral outline 5px out over a paper-light and blue-deep halo, so one ring clears 3:1 on every ground.
- **targets-44** Under a finger, everything pressed is at least 44px tall.
- **contrast-aa** Text colours clear 4.5:1 on the grounds they are used on (each colour lists its ratios); `coral`, `rule` and lavender on blue are never body text.

## Never

- White or grey grounds, or a full-width colour without the grain.
- Coral (`#ef5d3c`) as text; lavender as text on paper.
- A plain, even radius on a card, button or panel. 999px is only for a count, a meter or a toggle's track.
- Icons where her splats belong; splats recoloured, outlined or cropped into circles.
- Beth Ellen for body text, labels or capitals; Montserrat for a title.
- Small capitals, justified text, a label that holds a sentence, or a button in capitals (the menu's Booking pill is the one there is).
- A browser's own date, time, number or list picker.
- A shadow that is not one of the three, a gradient that is not a hatch, a glow.

## About this system

Claude Design records the measured build. The top of this file names the build and reports any live comparison. Drift lists differences between the site and its rules. Run `npm run design-system` to refresh the file.
