import type { Metadata } from "next";
import Link from "next/link";
import { TutorSignature } from "@/components/BrandWordmark";
import { AssetMark } from "@/components/BrandMarks";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { TrialLink } from "@/components/LessonsProgramme";
import { SITE_URL } from "@/lib/page-metadata";
import { BRAND, LANGUAGE, LANGUAGE_CODE, LANGUAGE_VARIETY, LESSON_AREA, TUTOR_NAME } from "@/lib/tutor";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
  description: `One-to-one ${LANGUAGE_VARIETY} lessons in ${LESSON_AREA} or online. We’ll go at your pace.`
};

const principles = [
  {
    title: "Talk first",
    body: "We’ll start with a bit of everyday life, like ordering a coffee or chatting to a neighbour.",
    asset: "/visuals/v2-splats/real-life-splat-v2.svg"
  },
  {
    title: "Slow is fine",
    body: "Ask me to say it again. We can switch to English whenever you like.",
    asset: "/visuals/v2-splats/build-confidence-splat-generated-v2.webp"
  },
  {
    title: "Just you",
    body: "No class to keep up with. We can spend the whole hour on what you need.",
    asset: "/visuals/v2-splats/one-to-one-splat-v2.svg"
  }
];

export default function Home() {
  return (
    <>
      <SiteHeader currentPage="home" />

      <main className="home-page" id="main-content" itemScope itemType="https://schema.org/WebSite">
        <meta itemProp="name" content={BRAND} />
        <meta itemProp="alternateName" content={`${LANGUAGE} with ${TUTOR_NAME}`} />
        <link itemProp="url" href={SITE_URL + "/"} />
        <section className="home-hero" aria-labelledby="home-title">
          <div className="home-hero__copy">
            <h1 id="home-title" lang={LANGUAGE_CODE}>
              <span>Olá, sou</span>
              <span className="home-title__script">a <TutorSignature />.</span>
            </h1>
            <div className="editorial-rule" aria-hidden="true" />
            <p>I teach {LANGUAGE_VARIETY} one to one, online or in {LESSON_AREA}.</p>
            <div className="home-hero__actions">
              <TrialLink />
              <Link className="button button--outline-light button--compact" href="/lessons" prefetch={false}>All prices</Link>
            </div>
          </div>

          <section className="principles-strip" aria-label="How lessons work">
            {principles.map((principle) => {
              return (
                <article className="principle" key={principle.title}>
                  <AssetMark asset={principle.asset} lands />
                  <div>
                    <h2>{principle.title}</h2>
                    <p>{principle.body}</p>
                  </div>
                </article>
              );
            })}
          </section>
        </section>
        <section className="try-speaking">
          <h2>What would we talk about?</h2>
          <Link className="button button--blue button--compact" href="/approach#coffee" prefetch={false}>Try a minute in {LANGUAGE}</Link>
        </section>
      </main>

      <SiteFooter />
    </>
  );
}
