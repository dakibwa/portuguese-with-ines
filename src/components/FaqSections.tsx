"use client";

import { useEffect, useMemo, useState, type MouseEvent, type ReactNode } from "react";
import { LESSON_CHANGE_DEADLINE } from "@/lib/config";
import { formatPriceCents } from "@/lib/booking-api";
import { noticeCutoffExample, useLiveSiteConfig, whatsappUrlFor } from "@/lib/live-config";

type FaqItem = { id?: string; question: string; answer: string | string[] };
export type FaqSection = { id: string; title: string; questions: FaqItem[] };

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function LiveWhatsAppAction({ className, children }: { className: string; children: ReactNode }) {
  const { contactWhatsapp } = useLiveSiteConfig();
  return (
    <a className={className} href={whatsappUrlFor(contactWhatsapp)} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

/**
 * The index shows one section at a time, in place: choosing another fades it
 * in where the last one was instead of scrolling the page to it. The address
 * keeps `#faq-<id>`, so links such as the Lessons page's payment questions
 * still open the right section.
 */
export function FaqSections({ sections, indexMark }: { sections: FaqSection[]; indexMark: ReactNode }) {
  const live = useLiveSiteConfig();
  const hydratedSections = useMemo(() => {
    const noticeHours = live.minimumNoticeHours;
    const notice = `${noticeHours} ${noticeHours === 1 ? "hour" : "hours"}`;
    const lateFee = formatPriceCents(live.sameDayFeeCents);
    const noShowFee = formatPriceCents(live.noShowFeeCents);
    const cutoff = noticeCutoffExample(noticeHours);
    return sections.map((section) => {
      if (section.id !== "booking" && section.id !== "rescheduling") return section;
      return {
        ...section,
        questions: section.questions.map((item) => {
          if (item.id === "booking-notice") {
            return {
              ...item,
              answer: noticeHours === 0
                ? "You can book right up until a lesson starts, whenever a time is free."
                : `At least ${notice} before the lesson starts. For a lesson at 10:00 on Tuesday, book ${cutoff}.`,
            };
          }
          if (item.id === "notice-rule") {
            return {
              ...item,
              question: `What is the ${noticeHours}-hour rule?`,
              answer: live.sameDayFeeCents === 0
                ? `Book at least ${notice} ahead. Changing or cancelling is free.`
                : `Book at least ${notice} ahead. Changing or cancelling is free with that much notice. For a lesson at 10:00 on Tuesday, that means ${cutoff}. After that, changing or cancelling costs ${lateFee}.`,
            };
          }
          if (item.id === "how-change") {
            return {
              ...item,
              answer: `Sign in on the booking page and open the lesson in Your lessons, or use the link in your confirmation email. Change or cancel it at least ${notice} before it starts and there’s no charge.`,
            };
          }
          if (item.id === "late-change") {
            return {
              ...item,
              question: `What if my lesson is less than ${notice} away?`,
              answer: [
                `If you cancel with less than ${notice}’ notice, you’re charged ${lateFee} instead of the lesson price.`,
                `If you change your lesson with less than ${notice}’ notice, you’re charged ${lateFee} when you confirm the change. You pay for the lesson after it takes place.`,
                `${LESSON_CHANGE_DEADLINE} The late change fee applies once per lesson.`,
              ],
            };
          }
          if (item.id === "no-show") {
            return {
              ...item,
              answer: `If I record your lesson as a no-show, you’ll be charged ${noShowFee} instead of the lesson price. Any earlier late change fee still applies.`,
            };
          }
          if (item.id === "stop-weekly") {
            return {
              ...item,
              answer: `You can stop your weekly lessons from your calendar and choose which future lessons to keep or cancel. A lesson less than ${notice} away stays booked unless you cancel it separately. You’re welcome to book again whenever you’re ready.`,
            };
          }
          return item;
        }),
      };
    });
  }, [sections, live.minimumNoticeHours, live.sameDayFeeCents, live.noShowFeeCents]);
  const [active, setActive] = useState(hydratedSections[0]?.id ?? "");
  // Until this is set the index links are ordinary anchors; tests wait for it.
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const fromAddress = (bringIntoView: boolean) => {
      // Back to the original, unfragmented address restores its first section
      // just as opening that address directly does.
      const id = window.location.hash ? window.location.hash.replace(/^#faq-/, "") : sections[0]?.id ?? "";
      if (!sections.some((section) => section.id === id)) return;
      setActive(id);
      // Arriving from a link, a phone shows the index first, so bring the
      // chosen section up once it is visible.
      if (bringIntoView) {
        requestAnimationFrame(() => {
          const heading = document.getElementById(`faq-${id}-title`);
          if (heading && heading.getBoundingClientRect().top > window.innerHeight * 0.7) {
            heading.scrollIntoView({ block: "start" });
          }
        });
      }
    };
    fromAddress(Boolean(window.location.hash));
    setReady(true);
    const onHashChange = () => fromAddress(false);
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [sections]);

  function choose(id: string, event: MouseEvent<HTMLAnchorElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const index = event.currentTarget.closest(".faq-index");
    setActive(id);
    window.history.replaceState(window.history.state, "", `#faq-${id}`);
    requestAnimationFrame(() => {
      const heading = document.getElementById(`faq-${id}-title`);
      if (!heading) return;
      heading.focus({ preventScroll: true });
      // Beside the index (desktop) the page never moves: the section replaces
      // the last one where it stood. Stacked beneath the index (phones), the
      // section starts below it, so bring its heading up.
      const stacked = index ? index.getBoundingClientRect().bottom <= heading.getBoundingClientRect().top : false;
      if (stacked) {
        heading.scrollIntoView({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });
      }
    });
  }

  return (
    <>
      <nav className="faq-index" aria-label="FAQ categories" data-ready={ready ? "true" : undefined}>
        <div className="faq-index__sticky">
          <p className="eyebrow">Index</p>
          <ol>
            {hydratedSections.map((section, index) => (
              <li key={section.id}>
                <a
                  aria-current={ready && active === section.id ? "true" : undefined}
                  aria-controls={`faq-${section.id}`}
                  href={`#faq-${section.id}`}
                  onClick={(event) => choose(section.id, event)}
                >
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  {section.title}
                </a>
              </li>
            ))}
          </ol>
          {indexMark}
        </div>
      </nav>

      <div className="faq-groups">
        {hydratedSections.map((section, sectionIndex) => (
          <section
            aria-labelledby={`faq-${section.id}-title`}
            className="faq-group"
            hidden={ready && active !== section.id}
            id={`faq-${section.id}`}
            key={section.id}
          >
            <header className="faq-group__header">
              <h2 id={`faq-${section.id}-title`} tabIndex={-1}>{section.title}</h2>
            </header>
            {section.questions.map((item, questionIndex) => (
              <details className="faq-row" key={item.question} open={sectionIndex === 0 && questionIndex === 0}>
                <summary>
                  <span>{item.question}</span>
                  <span className="faq-row__symbol" aria-hidden="true" />
                </summary>
                <div className="faq-row__answer">
                  {(Array.isArray(item.answer) ? item.answer : [item.answer]).map((paragraph) => (
                    <p key={paragraph}>{paragraph}</p>
                  ))}
                </div>
              </details>
            ))}
          </section>
        ))}
      </div>
    </>
  );
}
