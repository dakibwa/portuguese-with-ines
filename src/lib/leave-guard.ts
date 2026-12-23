"use client";

import { useEffect, useEffectEvent, type RefObject } from "react";

const OPENING = "student-opening";

/**
 * Opening a student from a list, a notice, a lesson or another tab takes away
 * whoever's page is open. False if something there comes first: a note on its
 * way, or words she would rather not lose. Their own page (`page`) stays if it
 * is the one already open; anything else of theirs, such as Add a lesson,
 * takes its place.
 */
export const mayOpenStudent = (studentId: string, page: boolean) =>
  document.dispatchEvent(new CustomEvent(OPENING, { cancelable: true, detail: page ? studentId : "" }));

/**
 * Something here isn't saved yet. Rows, tabs, a dialog's backdrop and the
 * site's own links can all take this part of the page away without the page
 * unloading, so each of those ways out asks first, before its own handler
 * runs: `data-homework-exit` outside `inside`, or `data-homework-exit="page"`
 * even within it. While it is saving they wait.
 */
export function useLeaveGuard(inside: RefObject<HTMLElement | null>, { unsaved, busy, question, onLeave }: {
  unsaved: boolean;
  busy: boolean;
  question: string;
  /** She chose to leave: what wasn't saved goes. */
  onLeave: () => void;
}) {
  const leave = useEffectEvent((event: Event) => {
    const root = inside.current, target = event.target;
    if (event.type === OPENING) {
      if (root?.closest<HTMLElement>("[data-student-id]")?.dataset.studentId === (event as CustomEvent<string>).detail) return;
    } else {
      if (!(target instanceof Element) || (root?.contains(target) && !target.closest('[data-homework-exit="page"]'))) return;
      // Closing a dialog that opened over it, such as a receipt, leaves it as it was.
      const dialog = target instanceof HTMLDialogElement && target.contains(root) ? target : null;
      if (event.type === "cancel" && !dialog) return;
      if (event.type === "click") {
        const click = event as MouseEvent;
        if (click.button !== 0 || click.metaKey || click.ctrlKey || click.shiftKey || click.altKey) return;
        const link = target.closest<HTMLAnchorElement>("a[href]");
        const button = target.closest("button");
        const bounds = dialog?.getBoundingClientRect();
        const backdrop = bounds && (click.clientX < bounds.left || click.clientX > bounds.right || click.clientY < bounds.top || click.clientY > bounds.bottom);
        // A student's page stays as it is behind another tab, and goes on sending there.
        const tab = root?.closest<HTMLElement>(".teacher-tab-view");
        if (link) {
          if (link.hasAttribute("download") || link.hasAttribute("data-terms-privacy") || (link.target && link.target !== "_self")) return;
          const url = new URL(link.href);
          if (!/^https?:$/.test(url.protocol) || (url.pathname === location.pathname && url.search === location.search && url.hash)) return;
        } else if (tab?.hidden || button?.getAttribute("aria-selected") === "true" || (tab && busy && button?.getAttribute("role") === "tab") || (!button?.closest("[data-homework-exit]") && !backdrop)) return;
      }
    }
    if (busy || !window.confirm(question)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    } else onLeave();
  });
  useEffect(() => {
    if (!unsaved && !busy) return;
    const warn = (event: BeforeUnloadEvent) => { if (unsaved) event.preventDefault(); };
    const exit = (event: Event) => leave(event);
    const ways = ["click", "cancel", OPENING];
    window.addEventListener("beforeunload", warn);
    for (const way of ways) document.addEventListener(way, exit, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      for (const way of ways) document.removeEventListener(way, exit, true);
    };
  }, [unsaved, busy]);
}
