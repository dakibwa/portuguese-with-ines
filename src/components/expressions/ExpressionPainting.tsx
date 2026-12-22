"use client";

import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import type { PaintKey } from "@/lib/expression-paint";
import { Painter } from "./painter";

export type PaintingStart =
  | { kind: "rest"; paint: PaintKey }
  | { kind: "show"; phrase: string; id: string; paint: PaintKey };

export type ExpressionPaintingHandle = {
  /** The press: the dab lands at once, with a near-miss on `decoy` if given. */
  begin(paint: PaintKey, decoy: string | null): void;
  /** Paints the saved phrase; resolves when the brush has lifted. */
  land(phrase: string, id: string): Promise<void>;
  /** The reply failed: the new paint dries away. */
  stop(): Promise<void>;
  /** The finished painting at once. */
  show(phrase: string, id: string, paint: PaintKey, fade?: boolean): void;
  /** The blank waiting sheet; paint only appears after the press, or under the student's own hand. */
  rest(paint: PaintKey, fade?: boolean): void;
  /** The brush takes over from the student's hand and paints the rest. */
  finishHand(): void;
  /** The words of the painted phrase do what they say, once more. */
  act(): void;
  /**
   * The landed painting closes round its phrase as the reading opens: sets
   * its final size at once, so the card can measure it, and returns what
   * starts the motion there, over the card's own duration.
   */
  settle(): (duration?: number) => void;
};

/**
 * The painted sheet of "Pinta e descobre". Decorative throughout: the section
 * names the expression in words. The painter draws into it imperatively, so
 * React renders it once and never per frame. If it cannot draw at all,
 * `onUnavailable` lets the reading show the expression as its title instead.
 */
export function ExpressionPainting({ start, onHand, onFound, onUnavailable, ref }: {
  start: PaintingStart;
  /** The student has started to paint, in this colour: the phrase is wanted. */
  onHand?: (paint: PaintKey) => void;
  /** They have found enough of it, and the brush is painting the rest. */
  onFound?: () => void;
  onUnavailable?: () => void;
  ref?: Ref<ExpressionPaintingHandle>;
}) {
  const root = useRef<HTMLDivElement>(null);
  const painter = useRef<Painter | null>(null);
  const initial = useRef(start);
  const calls = useRef({ onHand, onFound, onUnavailable });

  useEffect(() => {
    calls.current = { onHand, onFound, onUnavailable };
  });

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    let current: Painter;
    try {
      current = new Painter(element);
    } catch {
      calls.current.onUnavailable?.();
      return;
    }
    painter.current = current;
    // With reduced motion the button shows the painting at once instead.
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      current.onHand = (paint) => calls.current.onHand?.(paint);
      current.onFound = () => calls.current.onFound?.();
    }
    const first = initial.current;
    try {
      if (first.kind === "show") current.show(first.phrase, first.id, first.paint);
      else current.rest(first.paint);
    } catch {
      // The reading carries the expression without its painting.
      current.destroy();
      painter.current = null;
      calls.current.onUnavailable?.();
      return;
    }
    // Unmounting mid-stroke cancels everything and lets anything awaited carry on.
    return () => {
      current.destroy();
      if (painter.current === current) painter.current = null;
    };
  }, []);

  useImperativeHandle(ref, () => {
    const safely = <T,>(run: (current: Painter) => T, otherwise: T) => {
      const current = painter.current;
      if (!current) return otherwise;
      try {
        return run(current);
      } catch {
        return otherwise;
      }
    };
    return {
      begin: (paint, decoy) => safely((current) => current.begin(paint, decoy), undefined),
      land: (phrase, id) => safely((current) => current.land(phrase, id).catch(() => {}), Promise.resolve()),
      stop: () => safely((current) => current.stop().catch(() => {}), Promise.resolve()),
      show: (phrase, id, paint, fade) => safely((current) => current.show(phrase, id, paint, fade), undefined),
      rest: (paint, fade) => safely((current) => current.rest(paint, fade), undefined),
      finishHand: () => safely((current) => current.finishHand(), undefined),
      act: () => safely((current) => current.act(), undefined),
      settle: () => safely((current) => current.settle(), () => {}),
    };
  }, []);

  return <div aria-hidden="true" className="paint-sheet" ref={root} />;
}
