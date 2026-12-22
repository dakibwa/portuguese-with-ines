"use client";

import type { CSSProperties } from "react";
import type { Expression } from "@/lib/expressions";
import type { PaintKey } from "@/lib/expression-paint";
import { PaintedWords } from "./PaintedWords";

/** What the words mean is painted in a colour that answers the phrase's own. */
const ANSWER: Record<PaintKey, PaintKey> = { deep: "coral", blue: "coral", coral: "deep", "lavender-ink": "coral", lavender: "deep" };

/** From Show meaning: when the literal words start, how long the hand takes over each, and the beat to picture them before the brush. */
const WORDS_AT = 180;
const WORD_GAP = 90;
const PICTURE_IT = 750;
const STRIKE = 460;

const plain = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase("en").replace(/^to /, "").replace(/[^\p{L}\p{N} ]/gu, "").trim();

type Said = Pick<Expression, "id" | "literalEn" | "meaningEn">;

function timing(item: Said, after = 0) {
  const says = plain(item.literalEn) === plain(item.meaningEn) ? "" : item.literalEn.trim();
  const writing = says ? 160 + says.split(/\s+/).length * WORD_GAP : 0;
  return { says, writing, first: after + WORDS_AT, struck: after + (says ? WORDS_AT + writing + PICTURE_IT : 0) };
}

/** When what it means has been painted, so nothing else in the reading gives it away before. */
export const turnedAt = (item: Said) => timing(item).struck + STRIKE + 620;

/**
 * The turn every idiom takes (22 December 2026, Dan: "can the way the idioms
 * are expressed be more beautiful and dynamic"). What it says word for word is
 * written out in the hand, left a beat to be pictured, and brushed through;
 * then what it means is painted in its place. A few say exactly what they
 * mean: those are painted, with nothing to cross out.
 */
export function ExpressionTurn({ item, paint, after }: { item: Said; paint: PaintKey; /** Waits this long first, for a phrase still being painted. */ after?: number }) {
  const { says, writing, first, struck } = timing(item, after);
  return (
    <dl className="expression-turn">
      {says ? (
        <div className="expression-turn__says">
          <dt className="expression-card__label" style={{ animationDelay: `${first - WORDS_AT}ms` }}>Tradução à letra</dt>
          <dd lang="en" style={{ "--write-at": `${first}ms`, "--write-for": `${writing}ms`, "--strike-at": `${struck}ms`, "--strike-for": `${STRIKE}ms` } as CSSProperties}>
            <span className="expression-turn__written"><span className="expression-turn__lines"><span className="expression-turn__strike">{says}</span></span></span>
          </dd>
        </div>
      ) : null}
      {item.meaningEn ? (
        <div className="expression-turn__means">
          <dt className="expression-card__label" style={{ animationDelay: `${says ? struck + STRIKE - 200 : first - WORDS_AT}ms` }}>Em inglês</dt>
          <dd lang="en"><PaintedWords delay={says ? struck + STRIKE - 60 : first} id={`${item.id}:means`} paint={ANSWER[paint]} text={item.meaningEn} /></dd>
        </div>
      ) : null}
    </dl>
  );
}
