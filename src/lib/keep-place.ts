import { useEffect } from "react";

const CONTROLS = 'a[href], button, input, select, textarea, summary, [tabindex="0"]';

const takesFocus = (control: HTMLElement) =>
  !control.matches(':disabled, [tabindex="-1"], [type="radio"]:not(:checked)') &&
  control.getClientRects().length > 0 && getComputedStyle(control).visibility === "visible";

/**
 * Someone working by keyboard keeps their place. A browser drops them at the
 * top of the page when the control they are on is taken away, or greyed while
 * it waits. This puts them back on it; or, where it has gone, on the first
 * control of what came in its place; or else on the one before it, looking a
 * little further out each time. A step that moves focus itself goes first: this
 * looks only when nothing has it. A mouse or a finger is never followed.
 */
export function useKeptPlace() {
  useEffect(() => {
    let keyboard = false;
    let held: HTMLElement | null = null;
    let around: HTMLElement[] = [];
    let arrived: Node[] = [];
    let before: Node | null = null;
    let gone = false;
    let frame = 0;
    const lost = () => !document.activeElement || document.activeElement === document.body;

    function putBack() {
      if (!keyboard || !held || !lost()) return;
      if (held.isConnected) {
        if (held.matches(":disabled")) return;
        held.focus();
        if (document.activeElement === held) return;
      }
      for (const home of around) {
        const inside = home.isConnected ? [...home.querySelectorAll<HTMLElement>(CONTROLS)].filter(takesFocus) : [];
        const next = inside.find((control) => arrived.some((node) => node.contains(control))) ??
          inside.findLast((control) => before && (before.contains(control) || before.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_PRECEDING)) ??
          inside[0];
        if (next) return next.focus();
      }
    }

    const watcher = new MutationObserver((changes) => {
      if (!keyboard || !held) return;
      // Still there to press once focus has left it, so she left it herself.
      const shut = held.matches(":disabled") || !held.getClientRects().length;
      gone = shut || (gone && lost());
      if (!lost()) return;
      for (const { addedNodes, previousSibling, removedNodes, target } of changes) {
        if ([...removedNodes].some((node) => node.contains(held))) {
          gone = true;
          before = previousSibling ?? target.previousSibling;
        }
        arrived.push(...addedNodes);
      }
      if (!gone) return;
      // Three frames, one more than a step that moves focus itself waits.
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => { frame = requestAnimationFrame(putBack); }); });
    });
    watcher.observe(document.body, { attributeFilter: ["disabled"], childList: true, subtree: true });

    const onFocus = (event: FocusEvent) => {
      if (!(event.target instanceof HTMLElement)) return;
      held = event.target;
      around = [];
      for (let element = held.parentElement; element; element = element.parentElement) around.push(element);
      arrived = [];
      before = null;
      gone = false;
    };
    const onKey = () => { keyboard = true; };
    const onPointer = () => { keyboard = false; };
    document.addEventListener("focusin", onFocus);
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onPointer, true);
    return () => {
      watcher.disconnect();
      cancelAnimationFrame(frame);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onPointer, true);
    };
  }, []);
}
