import type { KeyboardEvent } from "react";

export function restoreDialogFocus(previous: HTMLElement | null) {
  const modal = document.querySelector<HTMLElement>("dialog:modal") ??
    document.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]');
  if (previous?.isConnected && (!modal || modal.contains(previous))) {
    previous.focus({ preventScroll: true });
  } else if (modal) {
    modal.focus({ preventScroll: true });
    if (!modal.contains(document.activeElement)) {
      modal.querySelector<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), [tabindex="0"]')?.focus({ preventScroll: true });
    }
  }
}

/**
 * A press that greys its own button while it waits, or takes it away, drops the
 * keyboard at the top of the page. Call this before the change, and what it
 * returns after it: focus goes back to where it was, or to `instead` where that
 * has gone or can't be pressed, unless the reader has already moved on.
 */
export function holdFocus() {
  const held = document.activeElement;
  return (instead?: () => HTMLElement | null | undefined) => {
    if (!(held instanceof HTMLElement) || held === document.body) return;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      (held.isConnected && !held.matches(":disabled") ? held : instead?.())?.focus({ preventScroll: true });
    }));
  };
}

export function keepDialogFocus(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== "Tab") return;
  const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )).filter((element) => element.getClientRects().length > 0);
  const first = controls[0];
  const last = controls.at(-1);
  if (document.activeElement === event.currentTarget) {
    event.preventDefault();
    (event.shiftKey ? last : first)?.focus();
  } else if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last?.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first?.focus();
  }
}
