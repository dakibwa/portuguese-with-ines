# Português com a Inês

The production website for Inês Dias Baía’s one-to-one Portuguese
lessons, online or in Porto.

The site includes these public pages and account workspaces.

- `/` — Home
- `/approach` — teaching approach and confirmed credentials
- `/lessons` — lesson formats and prices
- `/faq` — booking, lesson, location, payment, rescheduling, and level answers
- `/book` — one workspace for booking, seeing every upcoming lesson on a
  calendar, and moving or cancelling without leaving the page (noindex and
  out of the sitemap: a calendar with no sentences reads to Google as a Soft
  404, so the four pages above carry search and send people here)
- `/booking` — backwards-compatible entry for older emailed management links;
  it resolves into the `/book` workspace (noindex)
- `/my-lessons` — backwards-compatible account entry; it resolves into the
  `/book` workspace (noindex)
- `/reset-password` — reached from a reset email (noindex)
- `/idioms` — Pinta e descobre, the Portuguese expressions activity (noindex)
- `/schedule` — Inês's own view: weekly hours, days off, and what is booked
  (noindex, teacher account or emergency access key required)

Each public reading page puts a booking action near its closing content.
The FAQ ends with a route to booking alongside the WhatsApp option.

`Booking` is deliberately the only learner-calendar destination in the site
navigation. Once signed in, the same page shows the student's account, booked
lessons, later repeating lessons and past lessons without introducing a second
`My lessons` tab.

The website's canonical visual and interaction contract is
[design/README.md](./design/README.md). It records the current visual rules,
responsive states, retained business-card references, production-asset
boundary, and location of superseded work. The production interface is
code-native and the published site is where that contract is accepted.

## Asset weight

`public/visuals/` assets are sized to the slot they render into, not to their
source resolution. Two worth knowing about:

- The wordmark is only ever a CSS `mask-image` over `currentColor`, so the
  browser discards its RGB channels. It ships as an alpha-only WebP at 760px
  (the header renders 380px) rather than a 900px RGBA PNG — 45KB to 22KB.
- The same open-centre lavender splat appears on the Lessons page, in the
  phone menu and in both corners of the share image.

## Delivery

The mobile menu mounts when it is first opened, then stays mounted for its
closing transition. Keeping it out of the initial page load avoids downloading
hidden artwork and prefetching destinations the visitor has not asked to see.
The booking calendar reuses its time and date display formatters per time zone,
so loading a window of available slots does not construct one for every label.
The booking page asks the Worker for its lesson types, the first lesson's free
times and a stored session's account from an inline script in its HTML, so the
answers are on their way before the bundle has loaded; the calendar takes each
once, and only for the exact request it would have made. Free times are reused
for a minute. The sign-in form's code is left out of the first load and
fetched while the page is idle, with the next likely step's free times, and
the account's own code comes with the page whenever a session is stored.
Expressions' code comes only with a student's lessons, and homework's code only
when a lesson's homework opens, so an add-on that is closed to students, or a
feature that is hidden, adds nothing to a visitor's first load. Homework's
styles come with it for a student; her schedule loads them ahead of its own,
as it always has, because a few of their rules tie with hers.

The reading pages load one stylesheet, `src/app/globals.css`. The booking
page, accounts, the reset page, her schedule and Pinta e descobre also load
`src/app/workspace.css`, after it, which holds every rule only they render.
A rule goes in `workspace.css` only when no reading page shows what it
styles; anything the header, footer, menu, buttons, marks or the terms dialog
need stays in `globals.css`.

Two settings look incidental and are not. Both were wrong at some point and
cost real bytes:

- `public/_headers` marks `/_next/static/*` immutable for a year. Without the
  file Cloudflare Pages falls back to `max-age=14400, must-revalidate`, so the
  fonts, stylesheet and JS chunks revalidate on any visit more than four hours
  after the last one — round trips that can only return 304, since every one of
  those filenames already carries a content hash.
- The wordmark preload in `src/app/layout.tsx` must keep its `crossOrigin`.
  Because the wordmark arrives as a CSS `mask-image`, and CSS fetches images in
  CORS mode, a preload without it is discarded rather than reused and the file
  downloads twice. Chrome reports this as "a preload ... is not used because the
  request credentials mode does not match". Verify with a single `wordmark-cream`
  entry in `performance.getEntriesByType('resource')`, initiated by `link`
  rather than `css`.

The paper grain is deliberately not preloaded: it is 480 bytes, so an early
request only competes with the fonts for no gain.

## Sources of truth

- Git owns the website, route behaviour, release history, and production assets.
- **Her print and business material is not in this repository.** Branding,
  business cards, Square booking tiles, visual concepts and the superseded-work
  archive live in Google Drive, in `My Drive/Oh Life! Studios/Clients/Português com a Inês`,
  which has a `README.md` pointing back here. That folder is outside Git;
  this repository is backed up by GitHub. The split exists because Git
  repositories never live inside `Documents`, not because the work is
  separate.
- [The design system](./design/system/project/README.md) defines the visual
  and interaction rules. Update it alongside changes to the site and verify
  the published result. [Design notes](./design/README.md) give the background.
- **Who the tutor is lives in one record**, [tutors/ines/tutor.json](./tutors/ines/tutor.json):
  name, pronouns, brand, the language taught and its phrases, city, clock,
  currency, domain, sender address, booking reference prefix and calendar UID
  domain, and the default rules. The Worker reads it through
  `workers/booking/tutor.mjs` and the site through `src/lib/tutor.ts`, so
  shared pages, tools and emails never spell Inês, Porto or Portuguese out.
  This is the first step of serving several tutors from this code (9 November
  2026, Dan). Her own pages' words (home, approach, lessons, FAQ, terms,
  privacy) are still written in their pages until each tutor's content has a
  file of its own. Day-to-day rules (notice, prices, buffer, horizon, fee)
  stay in the Worker's settings and lesson types, which win over the record's
  defaults. The Worker already serves any tutor listed in
  `workers/booking/directory.mjs` from their own D1 database, picked by the
  site that calls it; Inês's calls run exactly as before (see "More than one
  tutor" in [docs-booking-system.md](./docs-booking-system.md)). Expressions is
  her own add-on, not part of the platform, which now has its own repository.
- **Booking is owned by this repository**, not by a third-party scheduler. The
  `ines-booking` Worker in `workers/booking/` and its D1 database are the source
  of truth for availability, bookings, reschedules and cancellations. See
  [docs-booking-system.md](./docs-booking-system.md).
- Square was removed in August 2026. Square does not onboard sellers in
  Portugal, so the account this site pointed at — Dan's UK account, set up as a
  test — could never have been hers.
- The saved-card, after-lesson flow passed sandbox acceptance and was activated
  in production on 11 September 2026 with a live restricted key and webhook
  secret. A new booking saves a card without charging it; the lesson price is
  charged when the scheduled lesson ends (2 November 2026; an hour after
  until then), once a no-show can no longer be recorded. Existing direct-payment bookings
  keep their original terms. The first genuine live card setup and payment
  remain to be observed. Production
  expects live keys and fails closed if test or incomplete credentials are
  present. `docs-booking-system.md` records the activation boundary.
- The approved product display is trial lesson €20 / 60 minutes, single lessons
  at €25 / 60 minutes or €35 / 1 hour 30 minutes. Bundles are not part of the
  public launch offer. Authenticated students can save private, reusable
  recurring-rate codes supplied by Inês, one for 60-minute and one for
  90-minute lessons, only under Edit details. Booking and lesson changes
  use the saved rates automatically; sign-up never asks for a code. Grants persist
  for future lessons and lower eligible uncharged bookings under the documented
  repricing rules; they never change the €5 fees.
  The Worker's `lesson_types` table decides what is actually bookable; the
  lessons page is the copy a visitor reads. Keep the two in step.
- The booking flow can confirm up to eight selected single-lesson dates at
  once, or two weekly times starting within the same Porto Monday–Sunday week.
  The selection shares duration, location and (when recurring) repeat period.
  One card setup and one combined calendar email cover the whole selection;
  each lesson retains its individual payment and management rules.
- One 14-hour rule covers booking, moving and cancelling. Moving or
  cancelling is free while the lesson is at least 14 elapsed hours away;
  inside that window it costs €5, charged automatically to the saved card.
  Students can change or cancel throughout the lesson, until its scheduled end;
  the same €5 fee applies. A moved lesson charges its price at its new end,
  and a cancelled lesson has no full lesson charge.
  Bookings made under the earlier "free until the lesson day" wording pay only
  when both rules would charge. From the lesson's start until it ends Inês
  can mark a no-show; that replaces the full lesson charge with €5, charged
  when the lesson ends.
  One booking can incur the late change fee only once.
- Booking rechecks the price, notice period, both fees and exact weekly dates
  shown at confirmation. If they change, the student keeps their choices and
  reviews the new offer before agreeing again. Changes to existing lessons
  recheck payment state and the displayed late fee.
  Email retries preserve the exact provider request and idempotency key for
  at most 23 hours; migration 0034 adds the delivery recovery fields. See
  [docs-booking-system.md](./docs-booking-system.md) for deployment and manual
  reconciliation rules.

## Run and verify

```bash
npm ci
npm run dev
```

Open `http://localhost:3000`.

Smallest relevant checks:

```bash
npm run test:booking   # Worker logic: money, bookings, tokens, calendar
npm run check:fast     # typecheck, lint, Worker and calendar unit tests
npm run check:release  # live booking health probe and production build
QA_BASE_URL=http://localhost:3000 node scripts/qa-teacher-calendar.mjs  # one journey
```

For quick feedback, run the focused check first. `check:fast` includes
`test:booking`. Lint reuses unchanged files by content in `.next/cache/eslint/`
locally. The release checks job starts with an empty lint cache.

`test:booking` runs offline with Node 22 or newer. It proves real SQLite booking and
payment state (charges, refunds, webhooks, clashes, clock changes, NIF, rates,
permissions), with Stripe and email isolated. `test:teacher-calendar` proves
Porto times across the clock changes and how hours and time off are stored.
`test:reply-validation` proves the site refuses a reply from the Worker that
it cannot read (a bad lesson, date, weekly run or saved hours) rather than
showing it or reporting a change as done.

On a fresh build the release runs thirteen customer journeys against the export it
publishes, at desktop and phone widths, shared between four machines so they
take about two minutes: `qa-flow`
(public pages, the booking page against the live Worker, and a student's
account: moving, cancelling and weekly lessons), `qa-workspace-navigation`
(the account's places and old links), `qa-booking-selection` (choosing lessons,
agreeing and booking them), `qa-payment-recovery`, `qa-teacher-calendar` (Inês's
schedule), `qa-transition-kit` (sign-in links and saving a card),
`qa-meet-links`, `qa-student-nif`, `qa-profile-rates`, `qa-request-recovery`
(paying lands on Stripe; a checkout return stays pending until confirmed),
`qa-auth-recovery` (password reset), `qa-selection-calendar-recovery` (the
price posted and the card form after booking) and `qa-expression-translations`
(translation review and preserving unfinished expression edits). Each expects a static or
development server at `QA_BASE_URL` (default `http://localhost:3000`); all but
`qa-flow`'s booking page use isolated API replies. A new check earns its place
only by protecting a student, Inês or money in a way these don't already.

When the same site and fixture inputs have already passed on main that UTC day,
the release reuses the exact exported files and reruns the live `qa-flow` journey.
The booking tests and live Worker health check still run. A change to the site,
fixtures, dependencies, public settings or runner starts a fresh proof. A manual
release always builds afresh and runs every journey.
Run `python3 scripts/serve-qa.py` after a build to serve the export locally on port 3000 with the same settings as CI.

A fourteenth, `qa-homework`, waits off the release while homework is hidden
(11 November 2026, Dan: "Hide homework for now"; `features.homework` in
`tutors/ines/tutor.json`). A build with it false has no way in for the journey
to follow. Before homework comes back, set it true, build, run `qa-homework`,
and put it back on a `journeys` line.

The journeys were trimmed on 11 November 2026 (Dan: "can we check to see if
all the tests associated with this site are still required or they've become
cumbersome accidentaly"). Each path through the UI is now walked once, at one
desktop and one phone width; what the site does with a malformed reply is
proven in `test:reply-validation` with a few cases kept in the browser; and
checks of pure looks (a colour, an alignment, a screenshot nobody compared)
went, while anything about fitting on a phone, opening in view or being
reachable stayed.

## Security maintenance

Next and its ESLint configuration are pinned to 16.4.6, `wrangler` is on
`^4.171.0` (bringing `ws` 8.23.1 for
[GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr)), and
the lockfile keeps `cross-spawn` at 7.1.2 for
[GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) and
`minimatch` at 11.0.10 for
[GHSA-3924-r96c-gp9w](https://github.com/advisories/GHSA-3924-r96c-gp9w). Both
`npm audit --omit=dev` and the full `npm audit` report zero known
vulnerabilities, with no transitive major-version overrides applied.

The Next update includes fixes for
[image optimization](https://github.com/vercel/next.js/security/advisories/GHSA-2464-fhr4-w9xw),
[Server Actions](https://github.com/vercel/next.js/security/advisories/GHSA-p3m5-59mp-jv5r)
and [`use cache` typed arrays](https://github.com/vercel/next.js/security/advisories/GHSA-673q-mjm6-r5xr).
Production serves a static export with unoptimized images, no Server Actions
and no `use cache` functions; those affected Next server paths are not deployed.

The install script also retains a source-checked local mitigation for
[GHSA-vfj7-8cjw-p6xm](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm):
Braces rejects nesting beyond 128 levels in its parser and recursive walkers,
including directly supplied syntax trees. Ordinary patterns retain their
semantics. `check:site` verifies the installed patch before linting, so an
installation using `--ignore-scripts` fails the check until `npm run postinstall`
applies it. Changed upstream versions or source files require explicit review
of the temporary patch; the package version and npm audit report remain honest.
Braces is not shipped in the static Cloudflare export.

## Accessibility

Every route renders the site header and footer outside `<main>`, so `banner`,
`main`, and `contentinfo` are real landmarks, and each header opens with a
`Skip to content` link targeting `#main-content`.

The focus ring is a cream, deep-blue, and coral stack rather than a single
coral outline. A coral-only ring measures 2.2:1 on the blue hero and 1.5:1 on
the lavender panels; the layered ring keeps at least one band above 3:1 on
every surface colour the site uses.

Text colours are held to WCAG AA at 390, 768, and 1440 px. `--ink` is a shade
deeper than the `--blue-deep` fill because the fill colour measured 4.42:1 as
body text on lavender.

## Motion and loading

Pages turn into one another with view transitions. Next.js remounts
`src/app/template.tsx` on every navigation, and its React `<ViewTransition>`
gives the page being left an exit and the arriving page an enter, which
`globals.css` animates: the old page recedes out of focus in about 220 ms while
the new one focuses in over about 420 ms, drifting into place over 620 ms on
desktop and 520 ms on phones. The header, the portfolio banner and an open phone
menu carry their own `view-transition-name`s, so the header holds still and the
menu recedes with its page. `PageTurn` sets `data-page-turn`
(`forward`, `back` or `settle`) on the root while the new page commits, from the
pages' order along the nav. React commits a back or forward navigation
synchronously, so it has no view transition, and `PageTurn` gives those pages
the arrival half through the Web Animations API instead. Full page loads, such
as the nav's Booking link, recede and focus the same way through
`@view-transition { navigation: auto; types: document; }`, declared only for
`prefers-reduced-motion: no-preference`: with reduced motion such a turn would
animate nothing, and a slow CI browser once stopped drawing the arriving page
while it waited on one. Navigation itself
starts immediately and `::view-transition { pointer-events: none; }` keeps the
arriving page clickable; only the named header skips clicks for the moment of
the turn. Browsers without view transitions keep the 190–240 ms dissolve. The
journey test counts the turns, and checks that reduced motion animates none.
A turn changes the address a moment before the page being left unmounts, and
the unmount is what retires the booking flow's requests, so a new booking and a
payment recovery also check that the page's path is unchanged before they send
a student on to Stripe or show an error: someone who has already left is never
pulled back to pay.

The motion tokens are deliberately few. `--motion-spring` and
`--motion-spring-firm` are damped-spring curves sampled into CSS `linear()`,
with `cubic-bezier` fallbacks: the soft one gives about 4% for what lands or
travels, the firm one barely 0.5% for controls. `--motion-ease-out` is a long
deceleration for everything else, and `--motion-pen`, a sine ease-out, paces
whatever is written or drawn. Buttons lift on hover, shift their cut to
`--squiggle-button-shift` (`--squiggle-button-alt-shift` for outlined ones) on
the soft spring, and sink to 97% while pressed, except when disabled; the
booking journey's control grammar keeps its own radius.

The wordmark is three CSS masks over one artwork, so its colour is whatever is
painted behind it. `BrandWordmark` renders the lettering with two small windows
subtracted (`mask-composite: subtract`) and each circumflex over ê in its own
window (`intersect`); at rest the three print as one. The header wordmark has
no hover state (its coral writing was removed on 9 October 2026), and its box
is sized to the artwork's 760 × 236 ratio so the windows sit where they were
measured. The hats tip now and then on their own, the site's one ambient
motion: paused CSS animations on a registered `--wordmark-idle` number, nine
seconds for Português and thirteen for Inês, whose `sin()` lifts and turns each
hat in one arc on the soft spring. `PageTurn` starts them on every page at
`Date.now() % period`, so the rhythm is the wall clock's and carries on
unbroken across page turns and full page loads; without JavaScript, without
`@property` and with reduced motion, the hats stay still.

The rules under the display headings (`.editorial-rule`, the Home principles'
`.short-rule`, and the FAQ section header's `::after`, which replaced its
border at the same height) are drawn once with a `scaleX` animation from the
left on `--motion-pen`, starting when they are inserted. A page turn or a newly
chosen FAQ section therefore draws its rules again, and the principles' short
rules borrow their splats' `--land-order` so each draws as its mark settles.

Booking decisions use a 220–260 ms same-document surface transition
where supported. The account, lesson choice, calendar, detail, and confirmation
surfaces each keep their place while their own geometry and content change, so
the page no longer dissolves as one oversized snapshot. Older browsers keep the
working flow and use a small content fade instead. Orientation scrolling waits
for the surface change to settle and runs only when less than 160 px of the next
decision is visible; an already visible desktop choice does not move the page.
Delayed focus yields to a control the student has already reached, so an account
menu opened during the handover stays open.
Interrupted transitions from a quick second choice are treated as normal input,
not as browser errors.

The little splats are the one decorative motion: each lands once, like a dab
of paint, in under a second, blooming out from its middle as a widening radial
mask while a blur sharpens and the soft spring settles its scale and turn.
`AssetMark`'s `lands` prop opts a mark in. Marks
in the first screen land from CSS alone as the page arrives; `SplatArrivals`,
in the route template, holds those further down until the reader reaches them,
and a first-screen mark only until its picture has downloaded. The landing
moves the `<picture>` inside the mark, never the mark's own box, so measured
sizes (the booking banner check) and positioning transforms are untouched. A
hold is only ever placed before a mark has been seen, and anything that fails
leaves the mark showing. A Lessons card turns its mark's box, not the picture,
a few degrees on hover or focus, so the two motions never meet. A confirmed
booking's `.booking-success` lands the lesson's own `LessonMark` in its top
corner, larger and slower than the small marks, cropped by the card's own
hand-cut edge as the Lessons cards crop theirs. The card clips its overflow, so
the mark never widens a narrow phone (an earlier `clip-path` on a box reaching
past the card hid it but still widened the page), and it sits beneath the
card's text inside an isolated stacking context.

`prefers-reduced-motion: reduce` removes page turns, booking transitions,
smooth scrolling, the splat landings, the phone menu's entrance, the button
and navigation hover and press transforms, the buttons' shifting cut, the
cards' turning marks, the drawn rules, and the wordmark's tipping hats,
keeping colour changes so states stay distinguishable. Splats are also
shown at rest in print and without JavaScript, and the rules in print.

Approach and Lessons hero artwork is served as AVIF with a WebP fallback — the
painterly splats cost less than half as much in AVIF as they did in WebP — and
fetched eagerly, with dedicated 800 px sources for screens up to 720 px;
non-critical marks load lazily. The display font is
preloaded because every page's largest text is a Beth Ellen headline. The
booking calendar renders from this site's own JavaScript against the booking
Worker, so there is no third-party iframe to wait on.

## Booking configuration

Copy `.env.example` to `.env.local` and point the site at the deployed Worker:

```bash
NEXT_PUBLIC_BOOKING_API_BASE_URL=https://ines-booking.<subdomain>.workers.dev
NEXT_PUBLIC_GOOGLE_CLIENT_ID=          # optional; absent hides the Google button
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=    # optional; needed for the embedded card form once postpay is on
NEXT_PUBLIC_STRIPE_EXPECTED_MODE=live  # use test only with the isolated staging Worker
NEXT_PUBLIC_SAME_DAY_RESCHEDULE_FEE_CENTS=500
```

With no API URL the booking page degrades to its setup placeholder and sends
students to WhatsApp, rather than rendering a calendar that cannot work.

`npm run check:booking` is the release gate. It fails the build when the API is
unreachable, has no lesson types, or is still in dry-run email mode — because a
site that confirms bookings while silently sending no confirmations is worse
than one that is visibly down. No secret belongs in this static site or in any
`NEXT_PUBLIC_` variable: the Worker holds them all.

Full architecture, automatic lesson-calendar sync and Google Meet setup, and
the deployment steps are in [docs-booking-system.md](./docs-booking-system.md).

## Publication

The canonical production site is deployed to Cloudflare Pages at
`https://portuguesewithines.com/`. A minimal Custom Domain Worker redirects
`www.portuguesewithines.com` to that apex while preserving the path and query;
Cloudflare owns the generated DNS record and certificate. The
Portuguese-spelling domain `https://portuguescomaines.com/` redirects to the
canonical domain while preserving the requested path and query string.

The redirect Worker also owns `www.portuguescomaines.com`, added on
11 September 2026. Both www addresses preserve the path and query when sending
visitors to the canonical domain. DNS and certificates are managed by the
Worker's Custom Domains configuration, separately from the main website build.

**Merging to `main` publishes the site.** `.github/workflows/deploy-pages.yml`
builds once and deploys that build to Cloudflare Pages, which is what the live
domains serve. There is no GitHub Pages preview any more: it needed the root of
`dakibwa.github.io`, which went when the repository was renamed from
`dakibwa/dakibwa.github.io` to `dakibwa/portuguese-with-ines` on
17 September 2026.

A release takes about three minutes (11 November 2026, Dan: "I like fast
relsases"; it had grown to ten). Three things start together: the booking
Worker's tests and its deploy, the build, and the types, lint and unit tests.
Once the Worker is live, its health and the live booking journey are checked.
Fresh exports also run all the fixture journeys across four machines. The site
publishes once these checks pass. Each run's summary page lists how long each journey
took, which is where to look when a release slows down. Installed
dependencies and the test browser are kept between releases while the
lockfile is unchanged, because installing afresh took anything from nine
seconds to a minute.

**Pull requests get a static website preview.** `.github/workflows/preview.yml`
builds pull requests to `main` from branches in this repository and publishes
them to a separate Cloudflare Pages preview branch. One PR comment carries the
preview URL and is updated after each successful preview. Forks do not deploy.
Previews never deploy the booking Worker or run D1 commands or migrations.
Previews are for public page layout and copy review only. The existing live
booking service rejects preview origins, so booking, sign-in and payment
journeys are unavailable in these previews. Do not use them to test students,
bookings or payments: check changes in those areas with `npm run test:booking`
and the release's live booking probe (`AGENTS.md`).
Look at the preview before merging; merging still publishes production.

This needs two repository secrets, under Settings → Secrets and variables →
Actions. Without them the publish job fails loudly rather than skipping, because
a silent skip is indistinguishable from a completed release:

- `CLOUDFLARE_API_TOKEN` — a token with the **Cloudflare Pages: Edit**
  permission on this account.
- `CLOUDFLARE_ACCOUNT_ID` — from the Cloudflare dashboard URL, or
  `npx wrangler whoami`.

**The booking Worker can deploy first, in the same release.** With the
repository variable `DEPLOY_WORKER` set to `true` (Settings → Secrets and
variables → Actions → Variables), the workflow's `worker` job runs
`npm run test:booking` and `wrangler deploy` for `ines-booking` before the site
is built, so the site never goes live ahead of the Worker it calls. The same
`CLOUDFLARE_API_TOKEN` then also needs **Workers Scripts: Edit**. Unset, the
job only notes that the Worker was not deployed, and `npm run worker:deploy`
stays a manual step done first. D1 migrations are always applied by hand (see
`docs-booking-system.md`).

To publish by hand — a local check, or CI being unavailable:

```bash
npm run deploy:cloudflare
```

Until August 2026 that manual command was the *only* way to publish, and it is
worth knowing the failure it caused. Pushing to `main` updated only the preview,
so a release could look complete from every angle that is normally checked —
commit on `main`, Actions green, the old `dakibwa.github.io` preview showing the
change — while visitors were still served the previous build. If you are ever
verifying a release here, check `https://portuguesewithines.com/` itself, not
the workflow result.

The alias is a separate Pages redirect project so it cannot accidentally serve
a duplicate copy of the site. It is not part of the workflow, since its
configuration changes only rarely; deploy it with
`npm run deploy:cloudflare:redirect`.

The `www` redirect is similarly small and changes only when the canonical host
changes. Its source and Custom Domain configuration live in
`workers/www-redirect`; validate it with `npm run worker:www:dry-run` and deploy
it with `npm run worker:www:deploy`.

The Akibwa website does not contain a copy of this build. Its Portuguese with
Inês project card and former `/portugal/` route point to the canonical site.
