"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { PaintKey } from "@/lib/expression-paint";
import { Painter } from "./painter";

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Words painted a size down from the phrase, in the same gouache. Read out as text beside it. */
export function PaintedWords({ text, id, paint, delay }: { text: string; id: string; paint: PaintKey; delay: number }) {
  const root = useRef<HTMLDivElement>(null);
  const [unpainted, setUnpainted] = useState(false);
  // Before the card measures itself: its sheet has its full height from the start.
  useLayoutEffect(() => {
    if (!root.current) return;
    let painter: Painter | null = null;
    try {
      painter = new Painter(root.current, "words");
      if (still()) painter.show(text, id, paint);
      else painter.play(text, id, paint, delay);
    } catch {
      painter?.destroy();
      painter = null;
      setUnpainted(true);
    }
    return () => painter?.destroy();
  }, [text, id, paint, delay]);
  return (
    <>
      <span className={unpainted ? "expression-turn__plain" : "visually-hidden"}>{text}</span>
      {unpainted ? null : <span aria-hidden="true" className="paint-sheet paint-sheet--words" ref={root} />}
    </>
  );
}
