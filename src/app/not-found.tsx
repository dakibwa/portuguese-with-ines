import type { Metadata } from "next";
import Link from "next/link";
import { AssetMark } from "@/components/BrandMarks";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata: Metadata = {
  title: "This page could not be found · Português com a Inês"
};

/**
 * A missing address keeps the site around it: the shared header and footer,
 * with one splat, one sentence and the way home between them. On a phone the
 * site's links wait behind the menu, so the page carries one of its own.
 */
export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className="not-found-page" id="main-content">
        <AssetMark asset="/visuals/v2-splats/faq-answers-splat-v2.svg" className="not-found-page__mark" lands />
        <h1>This page could not be found.</h1>
        <Link className="button button--blue" href="/" prefetch={false}>Home</Link>
      </main>
      <SiteFooter />
    </>
  );
}
