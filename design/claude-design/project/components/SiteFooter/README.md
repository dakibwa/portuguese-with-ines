# SiteFooter

The blue band that closes every page but Inês's schedule: the cream wordmark, the four links and Terms & privacy; on a phone, a Menu button in place of the links.

**Markup:** `<footer class="site-footer"><div class="site-footer__brand">…Wordmark cream…</div><div class="site-footer__actions"><nav class="site-footer__nav">…</nav><nav class="site-footer__legal"><a href="/book/#terms-privacy">Terms &amp; privacy</a></nav><div class="site-footer__contact"><button class="site-footer__menu">Menu</button></div></div></footer>`

- `blue-deep` with the grain and a 2px `lavender` top edge; 0.85rem × `page-pad`. It meets the bottom of the window on a short page too.
- The links are 0.72rem 700 capitals in `paper`. Terms & privacy, quieter in sentence case and `lavender-soft`, opens the terms dialog.
- Under 600px a 44px cream Menu button replaces the links and opens the header's menu where the reader is. It changes colour and shape in place.

## Write

```tsx
<SiteFooter />
```

The last thing on every page but the schedule, after `</main>`.

## Source

- `src/components/SiteFooter.tsx#SiteFooter`
- `src/components/BackToTop.tsx#BackToTop`
