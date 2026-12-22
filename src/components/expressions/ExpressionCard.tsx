import { LANGUAGE_CODE } from "@/lib/tutor";
import type { TranslationsViewer } from "@/components/expressions/ExpressionTranslations";
import { deferred } from "@/lib/deferred";

const { Component: ExpressionTranslations } = deferred(
  () => import("@/components/expressions/ExpressionTranslations").then((module) => module.ExpressionTranslations),
);
import type { CSSProperties, ReactNode } from "react";
import type { ExpressionInput } from "@/lib/expressions";
import { publicAssetPath } from "@/lib/paths";

const WORD = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;

/** Two forms of one word, as "partimos" is of "partir". */
function sameStem(a: string, b: string) {
  let shared = 0;
  while (shared < a.length && shared < b.length && a[shared] === b[shared]) shared++;
  return shared >= Math.max(3, Math.min(a.length, b.length) - 3);
}

/**
 * Where the expression's own words recur in an example, so they can be
 * marked: the longest run of its words, taking in a verb the example has
 * conjugated. Nothing is marked for a match of a lone short word.
 */
export function findPhrase(example: string, phrase: string): [number, number] | null {
  const said = [...example.matchAll(WORD)].map((match) => ({ word: match[0].toLocaleLowerCase(LANGUAGE_CODE), start: match.index ?? 0, end: (match.index ?? 0) + match[0].length }));
  const words = [...phrase.matchAll(WORD)].map((match) => match[0].toLocaleLowerCase(LANGUAGE_CODE));
  let best = { i: 0, j: 0, k: 0 };
  for (let i = 0; i < said.length; i++) {
    for (let j = 0; j < words.length; j++) {
      let k = 0;
      while (i + k < said.length && j + k < words.length && said[i + k].word === words[j + k]) k++;
      if (k > best.k) best = { i, j, k };
    }
  }
  let { i, j, k } = best;
  if (!k) return null;
  while (i > 0 && j > 0 && sameStem(said[i - 1].word, words[j - 1])) { i--; j--; k++; }
  while (i + k < said.length && j + k < words.length && sameStem(said[i + k].word, words[j + k])) k++;
  const run = said.slice(i, i + k);
  if (k < Math.min(2, words.length) || !run.some((item) => item.word.length >= 4)) return null;
  return [run[0].start, run[run.length - 1].end];
}

/** A line of the reading in words of its own, so it can be written out rather than appear (22 December 2026, Dan: "the way the text comes out too"). */
export function Words({ text, from = 0 }: { text: string; from?: number }) {
  return text.split(/(\s+)/).map((part, index) => part.trim() ? <span className="expression-card__word" key={index} style={{ "--word": Math.min(26, from + index / 2) } as CSSProperties}>{part}</span> : part);
}

const count = (text: string) => text.trim() ? text.trim().split(/\s+/).length : 0;

function Example({ text, phrase }: { text: string; phrase: string }) {
  const found = findPhrase(text, phrase);
  if (!found) return <>{text}</>;
  const [start, end] = found;
  const before = text.slice(0, start);
  return <><Words text={before} /><mark className="expression-card__phrase"><Words from={count(before)} text={text.slice(start, end)} /></mark><Words from={count(text.slice(0, end))} text={text.slice(end)} /></>;
}

/**
 * What the words say, what they mean, the English for it, and Inês's notes on
 * it or its origin, all in one type style. Each value is a span, which a
 * student's card turns to wax while it paints another.
 */
export function ExpressionMeanings({ item, painted = false }: { item: ExpressionInput; /** Its literal and English versions are painted beside these. */ painted?: boolean }) {
  const facts = [
    item.literalEn && !painted ? { key: "literal", label: "Tradução à letra", text: item.literalEn, lang: "en" } : null,
    item.meaningPt ? { key: "meaning", label: "Quer dizer", text: item.meaningPt } : null,
    item.meaningEn && !painted ? { key: "english", label: "Em inglês", text: item.meaningEn, lang: "en" } : null,
    item.notes ? { key: "notes", label: "Origem e notas", text: item.notes } : null,
  ].filter((fact) => fact !== null);
  if (!facts.length) return null;
  return (
    <dl className="expression-card__meanings">
      {facts.map((fact) => (
        <div className="expression-card__fact" data-fact={fact.key} key={fact.key}>
          <dt className="expression-card__label">{fact.label}</dt>
          <dd lang={"lang" in fact ? fact.lang : undefined}><span className="expression-card__value"><Words text={fact.text} /></span></dd>
        </div>
      ))}
    </dl>
  );
}

/** The expression in use, its own words marked in the paint. */
export function ExpressionExamples({ item }: { item: ExpressionInput }) {
  if (!item.examples.length) return null;
  return (
    <div className="expression-card__examples">
      <h4 className="expression-card__label">{item.examples.length === 1 ? "Exemplo" : "Exemplos"}</h4>
      <ul>{item.examples.map((example, index) => <li key={index}><span className="expression-card__value"><Example phrase={item.expression} text={example} /></span></li>)}</ul>
    </div>
  );
}

/**
 * A student's reading beside the painting: the expression in use, then its
 * versions in other languages, where a student can add their own.
 */
export function ExpressionUsage({ item, translations }: { item: ExpressionInput & { id?: string }; translations?: TranslationsViewer }) {
  return (
    <div className="expression-reading__usage">
      <ExpressionExamples item={item} />
      {translations && item.id ? <ExpressionTranslations expressionId={item.id} viewer={translations} /> : null}
    </div>
  );
}

function ExpressionTags({ item }: { item: ExpressionInput }) {
  return item.tags.length ? <ul className="expression-card__tags" aria-label="Temas">{item.tags.map((tag) => <li key={tag}>{tag}</li>)}</ul> : null;
}

/** Its themes, in her collection and preview only: a student's card shows none (7 November 2026, Dan). */
function ExpressionExtras({ item, actions }: { item: ExpressionInput; actions?: ReactNode }) {
  if (!item.tags.length && !actions) return null;
  return <div className="expression-card__extras"><ExpressionTags item={item} />{actions ? <div className="expression-card__actions" lang="en">{actions}</div> : null}</div>;
}

export function ExpressionImage({ item }: { item: ExpressionInput }) {
  // Optional local WebP images are authored outside the editor.
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="expression-card__image" src={publicAssetPath(item.imageUrl)} alt={item.imageAlt} loading="lazy" />;
}

/**
 * The reading card in her collection and its preview. The student's own card
 * paints the title instead and lays the same parts out round the painting.
 * No teacher controls or publication state belong in the student content.
 */
export function ExpressionCard({ expression: item, actions }: { expression: ExpressionInput; /** What she can do with it, at the card's foot. */ actions?: ReactNode }) {
  return (
    <article className="expression-card" lang={LANGUAGE_CODE}>
      <h3 className="expression-card__title">{item.expression}</h3>
      {item.imageUrl ? <ExpressionImage item={item} /> : null}
      <ExpressionMeanings item={item} />
      <ExpressionExamples item={item} />
      <ExpressionExtras actions={actions} item={item} />
    </article>
  );
}
