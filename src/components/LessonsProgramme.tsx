"use client";

import Link from "next/link";
import { LessonMark } from "@/components/LessonMarks";
import { formatPriceCents } from "@/lib/booking-api";
import { lessonProducts } from "@/lib/lesson-products";
import { useLiveSiteConfig } from "@/lib/live-config";

/**
 * Renders the three lesson cards with static defaults on first paint, then
 * hydrates live prices, durations and descriptions from `GET /lesson-types`
 * without flash or layout shift.
 */
export function LessonsProgramme() {
  const { lessonTypes } = useLiveSiteConfig();
  const byId = new Map(lessonTypes.map((item) => [item.id, item]));

  return (
    <div className="lesson-programme__grid">
      {lessonProducts.map((product) => {
        const live = byId.get(product.id);
        const title = live?.name || product.title;
        const durationMinutes = live?.duration_minutes ?? product.durationMinutes;
        const price = live ? formatPriceCents(live.price_cents) : product.price;
        const duration = `${durationMinutes} mins`;
        const description = live?.description?.trim() ? live.description : product.description;
        const bookingLabel = product.id === "trial"
          ? product.bookingLabel
          : `Book a ${durationMinutes}-minute lesson`;

        return (
          <article className={`lesson-product lesson-product--${product.id}`} key={product.id}>
            <div className="lesson-product__head">
              <p className="eyebrow">{title}</p>
              <LessonMark
                className="lesson-product__mark"
                durationMinutes={durationMinutes}
                lands
                lessonTypeId={product.id}
              />
            </div>
            <div className="lesson-product__pricing">
              <p className="lesson-product__price">{price}</p>
              {product.id === "trial" ? <p className="lesson-product__duration">{duration}</p> : null}
            </div>
            <p className="lesson-product__description">{description}</p>
            <div className="lesson-product__action">
              {/* The link stretches over the whole card, so the card itself is the target. */}
              <Link
                className={`button button--compact lesson-product__link ${product.id === "trial" ? "button--coral" : "button--outline"}`}
                href={`/book/?lesson=${product.id}`}
                prefetch={false}
              >
                {bookingLabel}
              </Link>
            </div>
          </article>
        );
      })}
    </div>
  );
}
