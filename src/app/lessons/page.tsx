import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import Link from "next/link";
import { AssetMark } from "@/components/BrandMarks";
import { LessonsProgramme } from "@/components/LessonsProgramme";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { TUTOR_CITY } from "@/lib/tutor";

export const metadata: Metadata = pageMetadata({
  title: "Lessons and prices",
  description: `Compare the trial lesson and regular sessions, online or in ${TUTOR_CITY}. Book one at a time or keep the same time each week.`,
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
              Lessons, and<br />
              <span className="display-second-line">what they <em>cost.</em></span>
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
            <p className="lessons-closing__title">In Porto or online</p>
            <p>You’ll see the price and how to pay before you confirm your lesson.</p>
          </div>
          <div className="lessons-closing__actions">
            <Link className="button button--coral button--compact" href="/book/?view=book" prefetch={false}>Book a lesson</Link>
            <Link className="button button--outline-light button--compact" href="/faq#faq-payment">
              Payment questions
            </Link>
          </div>
        </section>
      </main>

      <SiteFooter />
    </>
  );
}
