import { useLayoutEffect, type RefObject } from "react";

/**
 * Keeps an open list beside its field, or above it where there is no room
 * below: the field may be in a scrolling sheet, or close to a phone's keyboard.
 */
export function usePinnedList(
  open: boolean,
  field: RefObject<HTMLElement | null>,
  list: RefObject<HTMLElement | null>,
  /** The narrowest the list may be; without it, as wide as its words. */
  narrowest?: number,
) {
  useLayoutEffect(() => {
    const panel = list.current;
    const input = field.current;
    if (!open || !panel || !input) return;
    const viewport = window.visualViewport;
    panel.showPopover?.();
    Object.assign(panel.style, { width: "max-content" });
    const least = narrowest ?? Math.ceil(panel.getBoundingClientRect().width);
    const position = () => {
      const rect = input.getBoundingClientRect();
      const top = viewport?.offsetTop ?? 0;
      const bottom = top + (viewport?.height ?? window.innerHeight);
      const above = rect.top - top - 14;
      const below = bottom - rect.bottom - 14;
      const flip = below < 215 && above > below;
      const width = Math.min(innerWidth - 24, Math.max(least, rect.width));
      const left = Math.max(12, Math.min(rect.left, innerWidth - width - 12));
      Object.assign(panel.style, {
        width: `${width}px`,
        left: `${left}px`,
        top: flip ? "auto" : `${rect.bottom + 6}px`,
        bottom: flip ? `${innerHeight - rect.top + 6}px` : "auto",
        maxHeight: `${Math.max(56, Math.min(292, flip ? above : below))}px`,
        translate: "none"
      });
      if ("popover" in HTMLElement.prototype) return;
      // iOS 16 has no popovers, and there the container round the field is what holds the list.
      const at = panel.getBoundingClientRect();
      Object.assign(panel.style, { translate: `${left - at.left}px ${flip ? rect.top - 6 - at.bottom : rect.bottom + 6 - at.top}px` });
    };
    position();
    window.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    viewport?.addEventListener("resize", position);
    viewport?.addEventListener("scroll", position);
    return () => {
      window.removeEventListener("scroll", position, true);
      window.removeEventListener("resize", position);
      viewport?.removeEventListener("resize", position);
      viewport?.removeEventListener("scroll", position);
    };
  }, [open, field, list, narrowest]);
}
