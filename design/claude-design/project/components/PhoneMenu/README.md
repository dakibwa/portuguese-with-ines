# PhoneMenu

The phone menu: the wordmark and a close button, the four places with their marks and a line each, Sign in for anyone not signed in, and a lilac button to message Inês.

**Markup:** `<div class="nav-mobile is-open" role="dialog" aria-modal="true">` with `.nav-mobile__inner`: the header row, `.nav-mobile__links` of `.nav-mobile__link` (a 46px splat, `.nav-mobile__label` `Approach`, `.nav-mobile__note` `How the lessons work`), then `.nav-mobile__cta` (`button--outline button--compact`, `Message on WhatsApp`).

- Full screen on `paper` with the grain; a splat cropped into its foot. The close is 46px, `lavender-soft`, cut `squiggle-thumb`.
- Labels are 1.08rem 700 capitals, the line under each `lavender-ink`. Links part with 1px `rule-soft`; the current page is `coral-action`.
- Signed in, the Sign in row goes, Booking's line reads `See or change your lessons`, and `Book a lesson` joins the message.
- It opens with a short fade, its rows together while their marks land one after another. When a page turns, the new page slides over the open menu.
- The footer's Menu opens it too. The blue bar has it at every width: from 821px, a sheet at the right over the dimmed page. The schedule's bar has no menu.

## Write

Drawn once, by `SiteNav` in `src/components/SiteNav.tsx`: change it there, and never write a second copy. `SiteHeader` places it; never write a second menu.

## Source

- `src/components/SiteNav.tsx#SiteNav`
- `src/components/SiteNav.tsx`, find `nav-mobile`
