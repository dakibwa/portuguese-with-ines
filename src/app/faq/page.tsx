import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import { AssetMark } from "@/components/BrandMarks";
import { FaqSections } from "@/components/FaqSections";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata: Metadata = pageMetadata({
  title: "Questions before booking?",
  description: "If you’re nervous about speaking, here’s what to expect in a lesson.",
  path: "/faq/"
});

const markFaqReady = `(() => {
  const ids = ["quick","nerves","lessons","levels","location","booking","payment","rescheduling"];
  const id = location.hash.replace(/^#faq-/, "");
  const root = document.documentElement;
  root.dataset.faqReady = "true";
  root.dataset.faqActive = ids.includes(id) ? id : "quick";
})();`;

export default function FAQPage() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: markFaqReady }} />
      <SiteHeader currentPage="faq" />

      <main className="faq-page" id="main-content">
        <section className="faq-hero" aria-labelledby="faq-title">
          <h1 id="faq-title">Questions<span> before booking?</span></h1>
          <AssetMark asset="/visuals/v2-splats/faq-answers-splat-v2.svg" className="faq-hero__mark" lands priority />
        </section>

        <section className="faq-reference" aria-label="Frequently asked questions">
          <FaqSections />
        </section>
      </main>

      <SiteFooter />
    </>
  );
}
