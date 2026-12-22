# Wordmark

Inês's hand-lettered name, the site's only logo: blue on cream in the header, cream on blue in the footer and the account bar.

**Markup:** `<span class="brand-wordmark brand-wordmark--green" role="img" aria-label="Português com a Inês" style="--wordmark-image:url(…/wordmark-cream.webp)"><span class="brand-wordmark__letters"></span><span class="brand-wordmark__hat brand-wordmark__hat--portugues"></span><span class="brand-wordmark__hat brand-wordmark__hat--ines"></span></span>`. The container sets its width; the mark keeps 760 × 236.

- One raster, `wordmark-cream.webp`, used as a mask and painted with `currentColor`: `brand-wordmark--green` paints it `blue` (the class keeps its old name), `brand-wordmark--cream` paints it `paper`. Never another colour, never the raster as an `<img>`.
- The two circumflexes are their own layers so they can dance: every four seconds they hop in turn, Português, Inês, on the soft spring, to the wall clock's beat so the dance carries across pages. It is the one ambient motion on the site; reduced motion keeps them still.
- The header's wordmark is the way home. Pointing at it changes nothing (a coral hover was removed, Dan, 9 Oct 2026).
- Never set the brand's name in Beth Ellen: page headings name the page, not the brand. Where one says her own name (Home, Meet Inês), `TutorSignature` gives its ê the same dancing hat.

## Write

```tsx
<BrandWordmark tone="cream" className="footer-wordmark" />
```

`tone` is the colour it is painted: `cream`, or `green`, the default, which is the blue. It is always this component, never the name typed in Beth Ellen (Rules: the-wordmark).

## Source

- `src/components/BrandWordmark.tsx#BrandWordmark`
- `src/components/BrandWordmark.tsx#TutorSignature`
