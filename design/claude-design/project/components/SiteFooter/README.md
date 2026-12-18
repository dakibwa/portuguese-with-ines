# SiteFooter

The blue band that closes every page: the cream wordmark, the four links, Terms & privacy and the menu.

**Markup:** `<footer class="site-footer"><div class="site-footer__brand">…Wordmark cream…</div><div class="site-footer__actions"><nav class="site-footer__nav">…</nav><nav class="site-footer__legal"><a href="/book/#terms-privacy">Terms &amp; privacy</a></nav><div class="site-footer__contact"><button class="site-footer__menu">Menu</button></div></div></footer>`

- `blue-deep` with the grain and a 2px `lavender` top edge; 0.85rem × `page-pad`.
- Show the links in cream. The filled Menu button changes colour and shape in place. Terms & privacy opens the terms dialog.
- On Inês's schedule the footer meets the bottom of the window.

## Write

```tsx
<SiteFooter />
```

The last thing on every public page, after `</main>`.

## Source

- `src/components/SiteFooter.tsx#SiteFooter`
