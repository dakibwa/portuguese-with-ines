"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { ChevronDown, Search } from "lucide-react";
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
  const [topicsOpen, setTopicsOpen] = useState(false);
  const picker = useRef<HTMLButtonElement>(null);
  const index = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!topicsOpen) return;
    const closeOutside = (event: Event) => {
      if (!index.current?.contains(event.target as Node)) setTopicsOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setTopicsOpen(false);
      picker.current?.focus();
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
      document.removeEventListener("keydown", escape);
    };
  }, [topicsOpen]);
  // Until this is set the index links are ordinary anchors; tests wait for it.
  const [ready, setReady] = useState(false);

  useLayoutEffect(() => {
    const root = document.documentElement;
    const fromAddress = (bringIntoView: boolean) => {
      // Back to the original, unfragmented address restores its first section
      // just as opening that address directly does.
      const id = window.location.hash ? window.location.hash.replace(/^#faq-/, "") : sections[0]?.id ?? "";
      if (!sections.some((section) => section.id === id)) return;
      root.dataset.faqReady = "true";
      root.dataset.faqActive = id;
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
    return () => {
      window.removeEventListener("hashchange", onHashChange);
      delete root.dataset.faqReady;
      delete root.dataset.faqActive;
    };
  }, [sections]);

  function search(value: string) {
    setQuery(value);
    window.history.replaceState({ ...window.history.state, faqQuery: value }, "");
  }

  function choose(id: string, event: MouseEvent<HTMLAnchorElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const area = index.current?.parentElement;
    const compact = Boolean(picker.current?.getClientRects().length);
    if (area && !compact) {
      // At the bottom of the page a shorter topic would clamp scrollY.
      // Reserve only the space needed to keep the reader in place.
      const below = document.documentElement.scrollHeight - window.scrollY - window.innerHeight;
      area.style.setProperty("--topic-height", `${Math.max(0, area.offsetHeight - below)}px`);
    }
    setQuery("");
    setActive(id);
    window.history.replaceState({ ...window.history.state, faqQuery: "" }, "", `#faq-${id}`);
    setTopicsOpen(false);
    requestAnimationFrame(() => {
      if (compact) {
        picker.current?.focus({ preventScroll: true });
        picker.current?.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
      } else {
        document.getElementById(`faq-${id}-title`)?.focus({ preventScroll: true });
      }
    });
  }

  return (
    <>
      <nav ref={index} className="faq-index" aria-label="FAQ categories" data-ready={ready ? "true" : undefined}>
        <div className="faq-index__sticky">
          <label className="faq-search">
            <Search aria-hidden size={19} />
            <input type="search" onFocus={() => setTopicsOpen(false)} aria-label="Search all questions" autoComplete="off" value={query}
              placeholder="Try “price” or “where in Porto”" onChange={(event) => search(event.target.value)} />
          </label>
          <button type="button" className="faq-picker" ref={picker}
            aria-expanded={topicsOpen} aria-controls="faq-topics" onClick={() => setTopicsOpen(!topicsOpen)}>
            <span><span className="visually-hidden">Choose a topic. </span>
              {searching ? "All topics" : sections.find(({ id }) => id === active)?.title}
            </span>
            <ChevronDown aria-hidden size={21} />
          </button>
          <span className="visually-hidden" role="status">{ready && searching ? `${matches.length} answers` : ""}</span>
          <ol id="faq-topics">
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
                Message me on WhatsApp
              </LiveWhatsAppAction>
            </>}
            {section.questions.map((item, questionIndex) => (
              <details className="faq-row" key={item.id} open={questionIndex === 0}>
                <summary>
                  <span>{item.question}</span>
                  <span className="faq-row__symbol" aria-hidden="true" />
                </summary>
                <div className="faq-row__answer">
                  <div>
                    {item.answer.split("|").map((paragraph) => (
                      <p key={paragraph}>{paragraph}</p>
                    ))}
                  </div>
                  {item.link && <Link className="button answer-action" href={item.link.href} prefetch={item.link.href.startsWith("/book") ? false : undefined}>
                    {item.link.label}
                  </Link>}
                </div>
              </details>
            ))}
          </section>
        ))}
        {(!searching || matches.length > 0) && (
          <section className="faq-contact">
            <h2>Ask me before you book.</h2>
            <div className="faq-contact__actions">
              <LiveWhatsAppAction className="button button--coral button--compact">
                WhatsApp me<span className="visually-hidden"> (opens in a new tab)</span>
              </LiveWhatsAppAction>
              <Link className="button button--blue button--compact" href="/book/?view=book" prefetch={false}>
                Book a lesson
              </Link>
            </div>
          </section>
        )}
      </div>
    </>
  );
}
