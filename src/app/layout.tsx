import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Metadata } from "next";
import { Beth_Ellen, Montserrat } from "next/font/google";
import { preload } from "react-dom";
import { BookingInformation } from "@/components/BookingInformation";
import {
  AKIBWA_PROJECT_VIEW_BOOTSTRAP,
  AkibwaProjectBanner
} from "@/components/AkibwaProjectBanner";
import { shareImage, SITE_URL } from "@/lib/page-metadata";
import { BRAND, LANGUAGE, LANGUAGE_VARIETY, TUTOR_CITY, TUTOR_NAME } from "@/lib/tutor";
import { publicAssetPath } from "@/lib/paths";
import "./globals.css";

/*
 * Preloaded, reversing the earlier call to keep it lazy. Every page's largest
 * text is a Beth Ellen headline, and with the fetch starting only after style
 * resolution the headline repainted ~1.5s later on a throttled phone — the
 * dominant term in those pages' LCP. Preloading costs ~100ms of first paint
 * (its 40 kB shares the pipe with the stylesheet) and moves the settled
 * headline more than a second earlier; measured on /lessons/, 2.6s → ~1.7s.
 */
const bethEllen = Beth_Ellen({
  weight: "400",
  subsets: ["latin"],
  display: "swap",
  variable: "--font-beth-ellen"
});

const montserrat = Montserrat({
  weight: ["400", "600", "700"],
  style: "normal",
  subsets: ["latin"],
  display: "swap",
  variable: "--font-montserrat"
});

// Absolute base for share-card URLs. Social scrapers (WhatsApp, Instagram,
// Facebook, iMessage) need an absolute image URL; without this Next resolves
// og:image against localhost and the preview comes back blank. This is the
// canonical production domain — the Portuguese-spelling domain redirects to it.
const homeTitle = `${LANGUAGE_VARIETY} lessons with ${TUTOR_NAME}`;
const shareTitle = `${LANGUAGE} lessons at your pace`;
const shareDescription = `I teach ${LANGUAGE_VARIETY} one to one, here in ${TUTOR_CITY} and online.`;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: homeTitle,
  description: shareDescription,
  openGraph: {
    title: shareTitle,
    description: shareDescription,
    url: "/",
    siteName: BRAND,
    locale: "en_GB",
    type: "website",
    images: [shareImage]
  },
  twitter: {
    card: "summary_large_image",
    title: shareTitle,
    description: shareDescription,
    images: [shareImage]
  }
};

/**
 * The header wordmark is the logo on every route, but it reaches the browser as
 * a mask-image behind a CSS custom property, so the preload scanner cannot see
 * it and nothing requests it until the stylesheet has downloaded and style
 * resolution has run. BrandWordmark already noted that its priority prop cannot
 * help, since a CSS mask does not participate in image loading priority.
 *
 * crossOrigin is required and not incidental: CSS fetches its images in CORS
 * mode, and a preload whose credentials mode does not match is discarded rather
 * than reused — which downloads the file twice instead of once.
 *
 * The 480-byte paper grain is read from public/visuals/paper-grain.svg at build
 * time and inlined as a data URI on --paper-texture. Serving it as an external
 * CSS background-image forced an extra post-CSS round-trip that delayed LCP on
 * every route's grained hero/header/panel by 150–480ms on 4G mobile.
 */
const wordmarkAsset = "/visuals/wordmark-cream.webp";
const paperTexture = `url("data:image/svg+xml,${readFileSync(
  join(process.cwd(), "public/visuals/paper-grain.svg"),
  "utf8"
)
  .replace(/>\s+</g, "><")
  .trim()
  .replace(/"/g, "'")
  .replace(/%/g, "%25")
  .replace(/#/g, "%23")
  .replace(/</g, "%3C")
  .replace(/>/g, "%3E")}")`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  preload(publicAssetPath(wordmarkAsset), { as: "image", crossOrigin: "anonymous" });

  return (
    <html
      className={`${bethEllen.variable} ${montserrat.variable}`}
      lang="en"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: AKIBWA_PROJECT_VIEW_BOOTSTRAP }} />
        <noscript>
          <style>{`
            html:has(.book-page) .policy-information-fallback { display: block; }
            html .site-footer__contact, html .site-header :is(.nav-toggle, .site-header__sign-in) { display: none; }
            @media (max-width: 820px) {
              html .site-header__inner { flex-wrap: wrap; padding-block: 1rem; }
              html .site-nav { display: flex; flex-basis: 100%; flex-wrap: wrap; justify-content: center; gap: .5rem 1rem; }
              html .site-footer__nav { display: flex; }
            }
          `}</style>
        </noscript>
      </head>
      <body
        style={{
          ["--paper-texture" as string]: paperTexture
        }}
      >
        <AkibwaProjectBanner />
        {children}
        <BookingInformation />
      </body>
    </html>
  );
}
