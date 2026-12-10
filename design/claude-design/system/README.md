# Português com a Inês

Inês teaches one-to-one European Portuguese in Porto and online. Her site, portuguesewithines.com, says how she teaches and what it costs, lets students book, move, cancel and pay for their own lessons, and is where she runs her week. This system is that site as it draws itself on 10 December 2026, measured in Chromium at 1280 × 800 and 390 × 844: every value here was read from the rendered page with `getComputedStyle`, and every preview is the site's own markup drawn with the site's own stylesheet.

## Signature

What makes a screen hers, in the order a person notices it:

1. **Warm cream paper with a grain.** Every page is `paper` (#f5ecd9) under `paper-grain.svg`. Blue grounds are `blue-deep` with the same grain. Never white, never a flat colour across a full width.
2. **Her hand for titles.** Beth Ellen, a handwritten face, in sentence case and tracked tight; Montserrat for everything read.
3. **Paint, not icons.** A splat of her paint sits beside the idea it names, and a dab of paint is the bullet where facts are listed.
4. **Squiggle corners.** No two corners of a surface match. Buttons, panels, tabs, pills and fields take one of twelve hand-drawn radii, and a button's corners shift as it lifts.
5. **Blue and lavender, coral to act.** One brand blue (#203e82) and her lavender (#aaa4e6) carry the identity. Coral fills the main action of a view, usually Book a lesson.

## Words

- Inês speaks, in the first person: “Ask me before you book.” “We talk. I correct you as we go.”
- Short, plain sentences in sentence case, titles included: “Questions before booking?” A few titles are names and take capitals: Portuguese Lessons, Book a Lesson, Your Lessons.
- Labels and buttons are written in sentence case and set in capitals by the stylesheet: `Book a lesson` shows as BOOK A LESSON.
- Prices in euros without decimals: €20, €25, €35. Durations as `60 mins`.
- Portuguese keeps its accents: Português, Inês.

## Colour

| Role | Tokens | Rule |
| --- | --- | --- |
| Ground | `paper`, `paper-light` | Paper under grain is the page; `paper-light` is raised paper: dialogs, cards, tabs. |
| Identity | `blue-deep`, `lavender`, `lavender-soft` | The blue grounds the footer, the account bar, the Booking pill and the home's title column; lavender is the title bands of How I teach, Lessons and the FAQ, the script word, rules and paint; `lavender-soft` holds the principles, the trial lesson and, from 821px wide, the rails of How I teach and the FAQ index. |
| Text | `ink`, `lavender-ink`, `lavender-soft` | `ink` for all text on paper (10.60:1); `lavender-ink` for labels and principle titles (6.14:1); `lavender-soft` for second lines on blue (7.33:1). |
| Action | `coral-action`, `coral-pressed`, `coral` | `coral-action` fills Book a lesson (paper-light on it 5.36:1) and colours coral links on paper; `coral-pressed` under the pointer and for active/hovered FAQ index labels on `lavender-soft` (5.58:1); `coral` is paint and the focus outline, never text (2.84:1). |
| Booking | `sheet`, `raised`, `booked`, `weekly`, `online-only` | The booking cards are lavender laid thinly over paper; what is pressed or read on them is raised paper; booked, weekly and online-only days have their own wash, never colour alone. |
| Edges | `rule`, `rule-soft`, `outline-edge`, `outline-light-edge`, `lilac-on-blue` | Rules are decoration (2.06:1); a control's edge that must be seen is `outline-edge` (3.14:1 on paper) or `outline-light-edge` on blue (4.35:1); `lilac-on-blue` edges the calendar's blue lesson tips (4.62:1). |
| Warning | `warning-ink` | Words that warn on a pale wash (5.63:1). |

`blue`, `green` and `green-deep` are older names for `blue-deep`, still used by the stylesheets. There is no green.

## Type

- **Beth Ellen 400** for titles, prices and the account bar; never for body text, labels or capitals. Display tracking is always negative, from -0.02em to -0.045em; big titles sit at line height 1.0–1.1 (the missing page 1.55), section titles at 1.42.
- **Montserrat**, one variable file declared at 400, 600 and 700, for everything else. Body is 18px at line height 1.42 in `ink`, 17px on a phone.
- **Labels** are Montserrat 700 (600 on buttons) in full capitals, tracked 0.1–0.19em, 11.2–13.12px (the Lessons closing band's 19.2px), a few words at most. On a phone, where room is short, the compact buttons (10.24px), the tabs and the FAQ index tighten to 0.06–0.08em. They are capitals, not small capitals; only the footer's Terms & privacy stays in sentence case.
- Titles scale with the window: How I teach is 71.68px at 1280 and 46.8px at 390; the home title 61.44px and 42.9px. The type styles list each measured size and where it was read.
- The home title's second word, “Lessons”, is the same face in lavender, italic, at -0.04em.

## Shape

- Twelve squiggle radii, one per kind of thing (`squiggle-card`, `-panel`, `-button`, `-tabs`, `-pill`, `-field`…). Each is eight values: no corner repeats its neighbour.
- Two buttons side by side are never the same drawing: the first takes `squiggle-button`, the second its mirror `squiggle-button-alt`. Under the pointer each moves to its `-shift` twin.
- The three lesson cards are cut by radii of their own, not tokens, with a 1.5px edge: `rule-soft`, or lavender-ink at 40% on the trial.

## Space and layout

- The page margin is `page-pad`, clamp(1.5rem, 4.4vw, 5rem): 56.32px at 1280; under 560px wide it is 1.25rem, 20px at 390. Content at 1280 is 1167px wide.
- Twelve gap tokens run from 0.3rem to 2rem; the account bar, Inês's tools and the lists of details use six of them, the other six are declared but not yet used. Cards pad with `pad-card`, dialogs with `pad-dialog`.
- The public header is 108px with a hairline of ink at 10% under it (84px on a phone). The account bar of booking and the schedule is 76px (64–65px on a phone).
- Buttons, pills, tabs, nav/footer links and Inês's schedule controls reach at least 44px tall: the Booking pill, Sign in, footer links, tabs, day toggles, free times, View page, Add an expression and dialog close are 44px (compact chips, pencils, pager arrows and the Meet pill reach 44px invisibly), the coral button 60px (56px on a phone), the phone menu's close 46px.

## Depth

Paper and colour do the work. Six shadow tokens only: `shadow-dialog` under dialogs and the printed homework sheet preview, `shadow-menu` under floating menus and calendar lesson tips, the three `shadow-lift-*` under buttons and timetable lessons as they lift, and `shadow-raised` on the day toggle's thumb. Cards lie flat.

## Motion

- One ease for nearly everything, `motion-ease` (cubic-bezier(.22, 1, .36, 1)): fast out, long settle. Links and surfaces change colour in `motion-surface` (190ms); a dialog fades in over 260ms.
- A button changes colour in 200ms, lifts in 420ms on `motion-spring-firm`, and its corners settle in 640ms on `motion-spring`. A splat lands in 900ms on the same spring; editorial rules draw in on `motion-pen`.
- Pages turn with a cross-document view transition while the header stays put, only when motion is welcome: under `prefers-reduced-motion` there is no page turn and no smooth scrolling.

## States

- **Pointer on Book a lesson:** `coral-pressed`, up 2px, `shadow-lift-coral`, corners shifted to `squiggle-button-shift`.
- **Pointer on a nav link:** the label turns `coral-action`.
- **Keyboard:** a 2px `coral` outline 5px out, around a ring of `paper-light` (2px) and `blue-deep` (5px), so it shows cleanly on paper, lilac and blue alike across public pages, booking and Inês's schedule. Text fields show one clear blue boundary instead.

## Marks

- **The wordmark** is one cream artwork (`wordmark-cream.webp`, 760 × 236) used as a mask and filled with the text colour: `blue-deep` in the paper header, `paper` in the blue footer. Its two circumflexes are separate layers. Never shown as a picture, never another colour.
- **Splats** are her paint, one per idea: the three principles on the home, the three points of How I teach, each phone menu row, each lesson card, the FAQ title. Never an icon set, never recoloured, never cropped.
- **Fields** are the two painted grounds by the page titles: the fan behind How I teach's title and the open-centre splat on the blue column beside the Lessons title, each with a phone cut.
- **Dabs**: `--payment-dab`, a paint dab drawn as a mask, is the bullet where facts are listed; the booking emails use four dab images.
- **Hatches** mark days in the calendar: a day off is hatched one way; a day with a lesson takes `--hatch-booked`, finer and fainter, leaning the other. Never an underline or a dot.

## Pages

- **Home:** the blue column with “Portuguese Lessons”, the line “One to one, at your pace. Online or in person.”, Book a lesson and two compact outline buttons; beside it the lavender-soft column of three principles, each with a splat.
- **How I teach:** the largest title, a fan of paint, three points with splats, the blue band “Meet Inês”, and the callout “Beginners welcome.” with its action.
- **Lessons:** the title on lavender beside its painted field on blue, three cards (Trial lesson €20, 60-minute €25, 90-minute €35) and a closing band on blue.
- **FAQ:** the title with a splat, an index of groups in `ink` with the current one in `coral-pressed` on the `lavender-soft` rail from 821px wide (`coral-action` on paper), questions that open in place, and “Ask me before you book.” with WhatsApp and Book a lesson.
- **Booking** and **Your lessons:** the blue account bar with its cut splat, the choices, and the calendar of free days on the sheet.
- **Inês's schedule:** the same bar, five tabs on raised paper (Students, Timetable, Receipts, Expressions, Profile), the lesson happening now and her week.
- **Terms & privacy** is the one dialog every page opens: paper under the `sheet`, `squiggle-panel`, a `rule` edge, `shadow-dialog`.

## Rules

- **paper-grain** Every ground is paper or blue-deep with the grain over it.
- **two-faces** Beth Ellen for titles, Montserrat for the rest; nothing else.
- **sentence-case** Titles and copy in sentence case, but for the names Portuguese Lessons, Book a Lesson and Your Lessons; capitals come only from the label styles.
- **coral-acts** Coral fills a view's main action (Book a lesson; on the FAQ, Message on WhatsApp) and nothing decorative; coral text sits on paper as `coral-action`, or on `lavender-soft` as `coral-pressed`.
- **squiggle-corners** A drawn surface takes a squiggle radius from the tokens; paired buttons alternate the two drawings.
- **paint-marks** Ideas are marked with her splats, lists with dabs, calendar days with hatches.
- **six-shadows** Depth comes from the six shadow tokens only.
- **focus-ring** Under the keyboard everything takes the site-wide ring: a 2px coral outline 5px out over a paper-light and blue-deep halo, so one ring clears 3:1 on every ground.
- **targets-44** Buttons, pills, tabs and nav links are at least 44px tall.
- **contrast-aa** Text colours clear 4.5:1 on the grounds they are used on (each colour lists its ratios); `coral`, `rule` and lavender on blue are never body text.

## Never

- White or grey grounds, or a full-width colour without the grain.
- Coral (`#ef5d3c`) as text; lavender as text on paper.
- A plain, even radius on a card, button or panel. 999px is only for a count, a meter or a toggle's track.
- Icons where her splats belong; splats recoloured, outlined or cropped into circles.
- Beth Ellen for body text, labels or capitals; Montserrat for a title.
- Small capitals, justified text, or a label that holds a sentence.
- A shadow that is not one of the six, a gradient that is not a hatch, a glow.

## About this system

This is a mirror of what the site draws. It is measured from a build of the repository and compared, value by value, with portuguesewithines.com as it stood that day: the top of `design/claude-design/index.html` names the build and says how many values were the same. A change is measured before it is released, so until then the build can be ahead of the live site. The repository's own system, `design/system/project/`, is the one agents edit; where one of its rules and the site disagree, `design/claude-design/index.html` lists it under Drift. Rebuild this mirror with `node design/claude-design/make.mjs`.
