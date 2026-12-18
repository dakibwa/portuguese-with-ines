"use client";

import Link from "next/link";
import { saveDraft } from "@/lib/booking-draft";
import { LessonMark } from "@/components/LessonMarks";
import { formatPriceCents } from "@/lib/config";
import { lessonProducts } from "@/lib/lesson-products";
import { useLiveSiteConfig } from "@/lib/live-config";

/**
 * Renders the three lesson cards with static defaults on first paint, then
 * hydrates live prices and durations from `GET /lesson-types`
 * without flash or layout shift.
 */
export function LessonsProgramme() {
  const { lessonTypes } = useLiveSiteConfig();
  const byId = new Map(lessonTypes.map((item) => [item.id, item]));

  return (
    <div className="lesson-programme__grid">
      {lessonProducts.map((product) => {
        const live = byId.get(product.id);
        const title = product.title;
        const durationMinutes = live?.duration_minutes ?? product.durationMinutes;
        const price = live ? formatPriceCents(live.price_cents) : product.price;
        const duration = `${durationMinutes} mins`;
        const description = product.description;
        const bookingLabel = product.id === "trial"
          ? product.bookingLabel
          : `Choose ${durationMinutes} mins`;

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
              <p className="lesson-product__duration">{duration}</p>
            </div>
            <p className="lesson-product__description">{description}</p>
            <div className="lesson-product__action">
              {/* The link stretches over the whole card, so the card itself is the target. */}
              <Link
                className={`button button--compact lesson-product__link ${product.id === "trial" ? "button--coral" : "button--outline"}`}
                aria-label={bookingLabel}
                href={`/book/?lesson=${product.id}`}
                onNavigate={() => saveDraft(null)}
                prefetch={false}
              >
                <span className="lesson-product__full">{bookingLabel}</span>
                <span className="lesson-product__short">{product.id === "trial" ? "Book" : "Choose"}</span>
              </Link>
            </div>
          </article>
        );
      })}
    </div>
  );
}

export function TrialLink() {
  const { lessonTypes } = useLiveSiteConfig();
  const trial = lessonTypes.find((type) => type.id === "trial");
  if (!trial) return <Link className="button button--coral" href="/book/?view=book" prefetch={false}>Book a lesson</Link>;
  return (
    <Link className="button button--coral" href="/book/?lesson=trial" onNavigate={() => saveDraft(null)} prefetch={false}>
      {trial.duration_minutes === 60 ? "Try an hour" : `Try ${trial.duration_minutes} mins`} · {formatPriceCents(trial.price_cents)}
    </Link>
  );
}
