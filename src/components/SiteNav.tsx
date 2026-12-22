"use client";

import { BRAND } from "@/lib/tutor";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { X } from "lucide-react";
import { usePathname } from "next/navigation";
import { BrandWordmark } from "@/components/BrandWordmark";
import { AssetMark } from "@/components/BrandMarks";
import { CONTACT_WHATSAPP_URL } from "@/lib/config";
import type { SitePage } from "@/components/SiteHeader";
import { BarTitle } from "@/components/BarTitle";
import { lockPageScroll } from "@/lib/scroll-lock";
import { publicAssetPath } from "@/lib/paths";
import { readSession, subscribeToSession } from "@/lib/session-store";

type NavItem = { href: string; id: SitePage; label: string; note: string; mark: string };

// The menu says what each page is for, beside its own mark.
const navigation: NavItem[] = [
  { href: "/approach", id: "approach", label: "Approach", note: "How the lessons work", mark: "/visuals/v2-splats/conversation-splat-generated-v2.webp" },
  { href: "/lessons", id: "lessons", label: "Lessons", note: "Prices and lesson lengths", mark: "/visuals/v2-splats/lesson-format-splat-v2.svg" },
  { href: "/faq", id: "faq", label: "FAQ", note: "Questions before booking", mark: "/visuals/v2-splats/faq-answers-splat-v2.svg" },
  { href: "/book/", id: "book", label: "Booking", note: "Choose a lesson and a time", mark: "/visuals/v2-splats/booking-availability-splat-v2.svg" }
];

/**
 * `bar` is an account's bar (SiteHeader): there the pages are behind the menu
 * button at every width, always or only once the page is a student's, and the
 * menu's heading repeats the bar, name, splat and all, so nothing in it
 * moves: the menu button turns into the close where it stands.
 */
export function SiteNav({ currentPage, bar }: { currentPage: SitePage; bar?: { title: string; bookTitle?: string; mark: string; when: "always" | "account" } }) {
  const [open, setOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const [menuHost, setMenuHost] = useState<Element | null>(null);
  const [menuTop, setMenuTop] = useState(0);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const pathname = usePathname();
  const previousPathname = useRef(pathname);
  const signedIn = useSyncExternalStore(subscribeToSession, () => Boolean(readSession()), () => false);
  const signInHere = bar?.when === "account" && !signedIn;

  // The menu is outside the inert header but travels with the page.
  // Capturing it separately would expose the previous page as it closes.
  useEffect(() => {
    setMenuHost(toggleRef.current?.closest(".route-fade") ?? document.body);
  }, []);

  const positionMenu = useCallback(() => {
    const header = toggleRef.current?.closest(".site-header")?.getBoundingClientRect();
    // Keep a visible header aligned, but never put the menu's close button
    // above the viewport when the header has been partly scrolled away.
    setMenuTop(header && header.bottom > 0 ? Math.max(0, header.top) : 0);
  }, []);

  // Navigating away must close the panel, or it stays open over the new page.
  useEffect(() => {
    if (previousPathname.current !== pathname) {
      setOpen(false);
      previousPathname.current = pathname;
    }
  }, [pathname]);

  // The footer's Menu button asks for this menu without either component
  // needing to know about the other.
  useEffect(() => {
    function onRequest() {
      openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      positionMenu();
      setHasOpened(true);
      setOpen(true);
    }

    window.addEventListener("ines:open-menu", onRequest);
    return () => window.removeEventListener("ines:open-menu", onRequest);
  }, [positionMenu]);

  useEffect(() => {
    if (!open) return;

    // Keep the menu visible until navigation commits. A full page load
    // can put this open menu in the back/forward cache.
    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted) setOpen(false);
    }
    window.addEventListener("pageshow", onPageShow);

    const root = document.documentElement;
    const previousRootOverflow = root.style.overflow;
    const releaseScroll = lockPageScroll();
    root.style.overflow = "hidden";
    const background = [...document.querySelectorAll<HTMLElement>("main, .site-footer, .site-header")]
      .filter((element) => !element.inert);
    background.forEach((element) => { element.inert = true; });
    const focusFrame = requestAnimationFrame(() => closeRef.current?.focus({ preventScroll: true }));

    const desktop = window.matchMedia("(min-width: 600px)");
    // A wide screen shows the links themselves, except on an account's bar,
    // which keeps its menu button.
    const closeOnDesktop = () => {
      if (desktop.matches && toggleRef.current && getComputedStyle(toggleRef.current).display === "none") setOpen(false);
    };
    desktop.addEventListener("change", closeOnDesktop);
    window.addEventListener("resize", positionMenu);

    function onKeyDown(event: KeyboardEvent) {
      if (document.querySelector("dialog[open]")) return;
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        requestAnimationFrame(() => openerRef.current?.focus({ preventScroll: true }));
      } else if (event.key === "Tab") {
        const controls = [...menuRef.current?.querySelectorAll<HTMLButtonElement | HTMLAnchorElement>("button:not([disabled]), a[href]") ?? []]
          .filter((element) => element.getClientRects().length > 0);
        const current = controls.indexOf(document.activeElement as HTMLButtonElement | HTMLAnchorElement);
        const next = event.shiftKey ? (current <= 0 ? controls.length - 1 : current - 1) : (current + 1) % controls.length;
        event.preventDefault();
        controls[next]?.focus();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("keydown", onKeyDown);
      root.style.overflow = previousRootOverflow;
      releaseScroll();
      background.forEach((element) => { element.inert = false; });
      cancelAnimationFrame(focusFrame);
      desktop.removeEventListener("change", closeOnDesktop);
      window.removeEventListener("resize", positionMenu);
    };
  }, [open, positionMenu]);

  function close() {
    setOpen(false);
    requestAnimationFrame(() => {
      // Unless the page has moved them on since, to why a link was stopped.
      const at = document.activeElement;
      if (!at || at === document.body || menuRef.current?.contains(at)) openerRef.current?.focus({ preventScroll: true });
    });
  }

  return (
    <>
      {bar ? null : <nav className="site-nav" aria-label="Main navigation">
        {navigation.map((item) => {
          const Destination = item.id === "book" ? "a" : Link;
          return <Destination
            aria-current={currentPage === item.id ? "page" : undefined}
            className={`site-nav__link${item.id === "book" ? " site-nav__link--book" : ""}`}
            href={item.id === "book" ? publicAssetPath(item.href) : item.href}
            key={item.id}
            {...(item.id === "book" ? {} : { prefetch: false })}
          >
            {/* Booking is what the site is for, so it is a dark blue button among
                the plain links (11 October 2026, at Dan's request). */}
            {item.id === "book" ? <span className="site-nav__book">{item.label}</span> : item.label}
          </Destination>;
        })}
      </nav>}

      {/* The way into an account, in the booking page's bar (11 November
          2026, Dan: "can they just sign in immediately too?"): beside the
          menu button where there is room. It is also the last row of every
          menu, below. A student's page has their own menu instead. */}
      {signInHere ? <a className="site-header__sign-in" href={publicAssetPath("/book/?view=lessons")}>Sign in</a> : null}

      <button
        aria-controls={hasOpened ? "site-nav-mobile" : undefined}
        aria-expanded={open}
        aria-label={open ? "Close menu" : "Open menu"}
        className={`nav-toggle${open ? " is-open" : ""}`}
        disabled={!menuHost}
        onClick={() => {
          if (!open) {
            openerRef.current = toggleRef.current;
            positionMenu();
            setHasOpened(true);
          } else requestAnimationFrame(() => openerRef.current?.focus({ preventScroll: true }));
          setOpen((value) => !value);
        }}
        ref={toggleRef}
        type="button"
      >
        <span aria-hidden="true">
          <span className="nav-toggle__line" />
          <span className="nav-toggle__line" />
          <span className="nav-toggle__line" />
        </span>
      </button>

      {/* inert, not just hidden: a closed panel must be unreachable by tab and
          invisible to a screen reader, and hiding it visually does neither.
          The portal also keeps the dialog above the optional portfolio banner. */}
      {/* Mount on first opening so an invisible menu does not download its art
          or prefetch its destinations during the initial page load. Retain it
          afterwards so closing transitions and focus restoration still work. */}
      {/* On a wide screen an account's menu is a sheet at the right, and a
          press on the page beside it closes it. */}
      {menuHost && hasOpened ? createPortal(<div
        className={`nav-mobile${open ? " is-open" : ""}${bar ? " is-bar" : ""}`}
        onClick={(event) => { if (event.target === event.currentTarget) close(); }}
        style={{ top: menuTop }}
        id="site-nav-mobile"
        ref={menuRef}
        inert={!open || undefined}
        role={open ? "dialog" : undefined}
        aria-modal={open ? true : undefined}
        aria-label="Site navigation"
      >
        <div className="nav-mobile__inner">
          <div className="site-header__inner nav-mobile__heading">
            <Link
              aria-current={currentPage === "home" ? "page" : undefined}
              aria-label={`${BRAND}, home`}
              className="site-header__brand"
              href="/"
              onClick={currentPage === "home" ? close : undefined}
              prefetch={false}
            >
              <BrandWordmark className="header-wordmark" />
            </Link>
            {bar ? <p aria-hidden="true" className="site-header__title"><BarTitle bar={bar} /></p> : null}
            {/* The same way in, where the bar has it, so nothing moves as the menu opens. */}
            {signInHere ? <a className="site-header__sign-in" href={publicAssetPath("/book/?view=lessons")}>Sign in</a> : null}
            <button
              aria-label="Close menu"
              className="nav-mobile__close"
              ref={closeRef}
              onClick={close}
              type="button"
            >
              <X aria-hidden="true" size={26} strokeWidth={1.8} />
            </button>
            {bar ? <AssetMark asset={bar.mark} className="site-header__mark" /> : null}
          </div>
          <div className="nav-mobile__links">
            {navigation.map((item) => {
              const Destination = item.id === "book" ? "a" : Link;
              return <Destination
                aria-current={currentPage === item.id ? "page" : undefined}
                aria-describedby={`nav-mobile-note-${item.id}`}
                aria-label={item.label}
                className="nav-mobile__link"
                href={item.id === "book" ? publicAssetPath(item.href) : item.href}
                key={item.id}
                // Also when something on the page stopped the link, such as
                // homework that could not be saved: what it says is behind this.
                onClick={(event) => { if (currentPage === item.id || event.defaultPrevented) close(); }}
                {...(item.id === "book" ? {} : { prefetch: false })}
              >
                <AssetMark asset={item.mark} className="nav-mobile__mark" lands />
                <span className="nav-mobile__text">
                  <span className="nav-mobile__label">{item.label}</span>
                  <span className="nav-mobile__note" id={`nav-mobile-note-${item.id}`}>{item.id === "book" && signedIn ? "See or change your lessons" : item.note}</span>
                </span>
              </Destination>;
            })}
            {/* Sign in closes the list on every page, at every width, for
                anyone not signed in (11 November 2026, Dan: "can we add sign
                in to the list permanently too please?"). Signed in, Booking
                is already their lessons, so the list keeps its four places. */}
            {signedIn ? null : <a
              aria-describedby="nav-mobile-note-account"
              aria-label="Sign in"
              className="nav-mobile__link"
              href={publicAssetPath("/book/?view=lessons")}
            >
              <AssetMark asset="/visuals/v2-splats/built-around-you-splat-v2.svg" className="nav-mobile__mark" lands />
              <span className="nav-mobile__text">
                <span className="nav-mobile__label">Sign in</span>
                <span className="nav-mobile__note" id="nav-mobile-note-account">See or change your lessons</span>
              </span>
            </a>}
          </div>
          <div className="nav-mobile__cta">
            <div className="nav-mobile__cta-actions">
              {signedIn && <a className="button button--coral button--compact" href={publicAssetPath("/book/?view=book")}>
                Book a lesson
              </a>}
              <a className="button button--outline button--compact" href={CONTACT_WHATSAPP_URL} rel="noreferrer" target="_blank">
                Message on WhatsApp<span className="visually-hidden"> (opens in a new tab)</span>
              </a>
            </div>
          </div>
          <AssetMark
            asset="/visuals/generated-splats/open-centre-lavender-splat.webp"
            avifAsset="/visuals/generated-splats/open-centre-lavender-splat.avif"
            className="nav-mobile__splat"
            lands
            mobileAsset="/visuals/generated-splats/open-centre-lavender-splat-mobile.webp"
            mobileAvifAsset="/visuals/generated-splats/open-centre-lavender-splat-mobile.avif"
          />
        </div>
      </div>, menuHost) : null}
    </>
  );
}
