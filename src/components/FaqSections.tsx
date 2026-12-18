"use client";

import { useEffect, useMemo, useState, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Search } from "lucide-react";
import { searchAnswers, topics } from "@/lib/questions";
import { useLiveSiteConfig, whatsappUrlFor } from "@/lib/live-config";

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function LiveWhatsAppAction({ className, children }: { className: string; children: ReactNode }) {
  const { contactWhatsapp } = useLiveSiteConfig();
  return (
    <a className={className} href={whatsappUrlFor(contactWhatsapp)} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

// Keep the last search in this page’s history entry, out of the URL and server logs.
export function FaqSections() {
  const live = useLiveSiteConfig();
  const [query, setQuery] = useState("");
  const { all, sections } = useMemo(() => {
    const groups = topics(live);
    const all = groups.flatMap((group) => group.questions);
    const quick = ["price", "where", "beginner", "lesson", "pay", "move"];
    const questions = quick.flatMap((id) => all.filter((item) => item.id === id));
    return { all, sections: [{ id: "quick", title: "Quick answers", questions }, ...groups] };
  }, [live]);
  const searching = Boolean(query.trim());
  const matches = searching ? searchAnswers(all, query) : [];
  const displayed = searching
    ? [{ id: "matches", title: matches.length ? "Search results" : "Ask me directly", questions: matches }]
    : sections;
  const [active, setActive] = useState("quick");
  // Until this is set the index links are ordinary anchors; tests wait for it.
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const fromAddress = (bringIntoView: boolean) => {
      // Back to the original, unfragmented address restores its first section
      // just as opening that address directly does.
      const id = window.location.hash ? window.location.hash.replace(/^#faq-/, "") : sections[0]?.id ?? "";
      if (!sections.some((section) => section.id === id)) return;
      setActive(id);
      setQuery(window.history.state?.faqQuery ?? "");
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

  function search(value: string) {
    setQuery(value);
    window.history.replaceState({ ...window.history.state, faqQuery: value }, "");
  }

  function choose(id: string, event?: MouseEvent<HTMLAnchorElement>) {
    if (event && (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) return;
    event?.preventDefault();
    const index = event?.currentTarget.closest(".faq-index");
    const area = index?.parentElement;
    if (area) {
      // At the bottom of the page a shorter topic would clamp scrollY.
      // Reserve only the space needed to keep the reader in place.
      const below = document.documentElement.scrollHeight - window.scrollY - window.innerHeight;
      area.style.setProperty("--topic-height", `${Math.max(0, area.offsetHeight - below)}px`);
    }
    setQuery("");
    setActive(id);
    window.history.replaceState({ ...window.history.state, faqQuery: "" }, "", `#faq-${id}`);
    if (!event) return;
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
          {ready && <>
            <label className="faq-search">
              <Search aria-hidden size={19} />
              <input type="search" aria-label="Search all questions" autoComplete="off" value={query}
                placeholder="Try “price” or “where in Porto”" onChange={(event) => search(event.target.value)} />
            </label>
            <select className="faq-picker" aria-label="Choose a topic" value={searching ? "" : active}
              onChange={(event) => choose(event.target.value)}>
              {searching && <option value="" disabled>All topics</option>}
              {sections.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
            </select>
            <span className="visually-hidden" role="status">{searching ? `${matches.length} answers` : ""}</span>
          </>}
          <ol>
            {sections.map((section, index) => (
              <li key={section.id}>
                <a
                  aria-current={ready && !searching && active === section.id ? "true" : undefined}
                  aria-controls={searching ? undefined : `faq-${section.id}`}
                  href={`#faq-${section.id}`}
                  onClick={(event) => choose(section.id, event)}
                >
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  {section.title}
                </a>
              </li>
            ))}
          </ol>
        </div>
      </nav>

      <div className="faq-groups">
        {displayed.map((section) => (
          <section
            aria-labelledby={`faq-${section.id}-title`}
            className="faq-group"
            hidden={ready && !searching && active !== section.id}
            id={`faq-${section.id}`}
            key={section.id}
          >
            <header className="faq-group__header">
              <h2 id={`faq-${section.id}-title`} tabIndex={-1}>{section.title}</h2>
            </header>
            {!section.questions.length && <>
              <p>Try another word, or send me your question.</p>
              <LiveWhatsAppAction className="button answer-action">
                Message me on WhatsApp<ArrowRight size={17} aria-hidden />
              </LiveWhatsAppAction>
            </>}
            {section.questions.map((item, questionIndex) => (
              <details className="faq-row" key={item.id} open={questionIndex === 0}>
                <summary>
                  <span>{item.question}</span>
                  <span className="faq-row__symbol" aria-hidden="true" />
                </summary>
                <div className="faq-row__answer">
                  {item.answer.split("|").map((paragraph) => (
                    <p key={paragraph}>{paragraph}</p>
                  ))}
                  {item.link && <Link className="button answer-action" href={item.link.href}>
                    {item.link.label}<ArrowRight size={17} aria-hidden />
                  </Link>}
                </div>
              </details>
            ))}
          </section>
        ))}
      </div>
    </>
  );
}
