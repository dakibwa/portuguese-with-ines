import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import Link from "next/link";
import { AssetMark } from "@/components/BrandMarks";
import { FaqSections, LiveWhatsAppAction } from "@/components/FaqSections";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata: Metadata = pageMetadata({
  title: "Questions before booking?",
  description: "If you’re nervous about speaking, here’s what to expect in a lesson.",
  path: "/faq/"
});

export default function FAQPage() {
  return (
    <>
      <SiteHeader currentPage="faq" />

      <main className="faq-page" id="main-content">
        <section className="faq-hero" aria-labelledby="faq-title">
          <h1 id="faq-title">Questions<span> before booking?</span></h1>
          <AssetMark asset="/visuals/v2-splats/faq-answers-splat-v2.svg" className="faq-hero__mark" lands priority />
        </section>

        <section className="faq-reference" aria-label="Frequently asked questions">
          <FaqSections />
        </section>

        <section className="faq-contact">
          <p className="eyebrow">Not sure yet?</p>
          <h2>Ask me before you book.</h2>
          <div className="faq-contact__actions">
            <LiveWhatsAppAction className="button button--coral button--compact">
              Message on WhatsApp<span className="visually-hidden"> (opens in a new tab)</span>
            </LiveWhatsAppAction>
            <Link className="button button--outline button--compact" href="/book/?view=book" prefetch={false}>
              Book a lesson
            </Link>
          </div>
        </section>
      </main>

      <SiteFooter />
    </>
  );
}
