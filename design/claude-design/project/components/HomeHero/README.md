# HomeHero

The home page's first screen: a blue panel with her greeting, one line and two ways in, beside three principles on a lilac rail.

**Markup:** `<section class="home-hero"><div class="home-hero__copy"><h1 lang="pt-PT"><span>Olá, sou</span><span class="home-title__script">a Inês.</span></h1><div class="editorial-rule"></div><p>…</p><div class="home-hero__actions"><a class="button button--coral">Try an hour · €20</a><a class="button button--outline-light button--compact">All prices</a></div></div><section class="principles-strip">…three article.principle…</section></section><section class="try-speaking">…</section>`

- Copy panel `blue` with the grain; title `display-hero` in `paper`, sized to its panel, its second line `lavender`, italic; line in `hero-lead`.
- `Try an hour · €20` books the trial, at its live length and price; `All prices` goes to Lessons. They share a row, and wrap where they don't fit.
- Above 900px the principles (Talk first, Slow is fine, Just you) stand one over another on `lavender-soft`, parted by `rule-soft`: each a splat, a `display-principle` heading in `ink` and its words at 1.05rem. From 600 to 900px they are three columns under the blue panel; on a phone, three rows.
- `What would we talk about?` closes the page. Its blue `Try a minute in Portuguese` opens the coffee order on Approach.
- Never the business-card artwork here (the "business-card transplant").

## Write

Drawn once, by the home page in `src/app/page.tsx`: change it there, and never write a second copy. Its coral button is `TrialLink`.

## Source

- `src/app/page.tsx`, find `home-hero`
- `src/components/LessonsProgramme.tsx#TrialLink`
