"use client";

import { useEffect, useEffectEvent, type RefObject } from "react";

/**
 * Something here isn't saved yet. Rows, tabs, a dialog's backdrop and the
 * site's own links can all take this part of the page away without the page
 * unloading, so each of those ways out (`data-homework-exit`, outside
 * `inside`) asks first, before its own handler runs. While it is saving they
 * wait.
 */
export function useLeaveGuard(inside: RefObject<HTMLElement | null>, { unsaved, busy, question, onLeave }: {
  unsaved: boolean;
  busy: boolean;
  question: string;
  /** She chose to leave: what wasn't saved goes. */
  onLeave: () => void;
}) {
  const leave = useEffectEvent((event: Event) => {
    const target = event.target;
    if (!(target instanceof Element) || inside.current?.contains(target)) return;
    if (event.type === "click") {
      const click = event as MouseEvent;
      if (click.button !== 0 || click.metaKey || click.ctrlKey || click.shiftKey || click.altKey) return;
      const link = target.closest<HTMLAnchorElement>("a[href]");
      const button = target.closest("button");
      const dialog = target instanceof HTMLDialogElement ? target : null;
      const bounds = dialog?.getBoundingClientRect();
      const backdrop = bounds && (click.clientX < bounds.left || click.clientX > bounds.right || click.clientY < bounds.top || click.clientY > bounds.bottom);
      if (link) {
        if (link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
        const url = new URL(link.href);
        if (!/^https?:$/.test(url.protocol) || (url.pathname === location.pathname && url.search === location.search && url.hash)) return;
      } else if (!button?.closest("[data-homework-exit]") && !backdrop) return;
    }
    if (event.type === "beforeinput" && !target.matches("input[data-homework-exit]")) return;
    if (busy || !window.confirm(question)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    } else onLeave();
  });
  useEffect(() => {
    if (!unsaved && !busy) return;
    const warn = (event: BeforeUnloadEvent) => { if (unsaved) event.preventDefault(); };
    const exit = (event: Event) => leave(event);
    window.addEventListener("beforeunload", warn);
    for (const type of ["click", "cancel", "beforeinput"]) document.addEventListener(type, exit, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      for (const type of ["click", "cancel", "beforeinput"]) document.removeEventListener(type, exit, true);
    };
  }, [unsaved, busy]);
}
