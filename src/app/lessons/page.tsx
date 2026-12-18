import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import { LESSON_AREA } from "@/lib/tutor";
import Link from "next/link";
import { AssetMark } from "@/components/BrandMarks";
import { LessonsProgramme } from "@/components/LessonsProgramme";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata: Metadata = pageMetadata({
  title: "Lessons and prices",
  description: "We can start with a trial lesson and see how we get on.",
  path: "/lessons/"
});

export default function LessonsPage() {
  return (
    <>
      <SiteHeader currentPage="lessons" />

      <main className="lessons-page" id="main-content">
        <section className="lessons-hero" aria-labelledby="lessons-title">
          <div className="lessons-hero__title">
            <h1 id="lessons-title">
              Lessons and prices
            </h1>
          </div>
          <div className="lessons-hero__art">
            <AssetMark
              asset="/visuals/generated-splats/open-centre-lavender-splat.webp"
              avifAsset="/visuals/generated-splats/open-centre-lavender-splat.avif"
              className="lessons-hero__field"
              height={1254}
              mobileAsset="/visuals/generated-splats/open-centre-lavender-splat-mobile.webp"
              mobileAvifAsset="/visuals/generated-splats/open-centre-lavender-splat-mobile.avif"
              priority
              width={1254}
            />
          </div>
        </section>

        <section className="lesson-programme" aria-label="Lessons and prices">
          <LessonsProgramme />
        </section>

        <section className="lessons-closing" aria-label="Where lessons happen and paying">
          <AssetMark asset="/visuals/v2-splats/in-porto-or-online-splat-v2.svg" className="lessons-closing__mark" lands />
          <div className="lessons-closing__copy">
            <p className="lessons-closing__title">Online or in {LESSON_AREA}</p>
            <p>Book one lesson or keep a weekly time. You pay after each lesson.</p>
          </div>
          <div className="lessons-closing__actions">
            <Link className="button button--coral button--compact" href="/book/?view=book" prefetch={false}>Book a lesson</Link>
            <Link className="button button--outline-light button--compact" href="/faq#faq-payment" prefetch={false}>
              Payment questions
            </Link>
          </div>
        </section>
      </main>

      <SiteFooter />
    </>
  );
}
