"use client";

import { LANGUAGE_CODE, TUTOR_NAME } from "@/lib/tutor";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type Ref } from "react";
import Link from "next/link";
import { ExpressionImage, ExpressionMeanings, ExpressionUsage } from "@/components/expressions/ExpressionCard";
import { ExpressionPainting, type ExpressionPaintingHandle, type PaintingStart } from "@/components/expressions/ExpressionPainting";
import type { TranslationsViewer } from "@/components/expressions/ExpressionTranslations";
import { ExpressionTurn, turnedAt } from "@/components/expressions/ExpressionTurn";
import { IdiomSheet, PaintingWall } from "@/components/expressions/IdiomSheet";
import { OPEN_EASE, openDuration } from "@/components/expressions/painter";
import { AuthApiError, readSession } from "@/lib/auth-api";
import { chooseDecoy, nextPaint, paintFor, rememberPaint, type PaintKey } from "@/lib/expression-paint";
import { workerExpressions, type ExpressionSource, type StudentExpressions as Collection } from "@/lib/student-expressions-api";
import { prefetchTranslations } from "@/lib/expression-translations-api";
import type { Expression } from "@/lib/expressions";
import { MOST, type IdiomPainting, type KeptPainting } from "@/lib/idiom-painting";

/** The colour the shown expression was painted in, and the one waiting for the next. */
type Paints = { shown: PaintKey | null; next: PaintKey };

const TITLE = "Uma expressão para ti";
const EXHAUSTED = `You’ve explored every expression. Come back when ${TUTOR_NAME} adds more.`;

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The opening reading comes into view in the same motion as it opens: the
 * page scrolls only as far as its foot needs, and never past the card's top.
 */
function reveal(element: HTMLElement, height: number, still: boolean) {
  const top = element.getBoundingClientRect().top;
  const by = Math.min(top + height + 16 - window.innerHeight, top - 16);
  if (by > 0) window.scrollBy({ top: by, behavior: still ? "instant" : "smooth" });
}

/**
 * The opened reading, which takes the focus and writes itself out once. Then,
 * or as soon as the keyboard is in it, nothing in it waits for its turn.
 */
function Reading({ item, paint, painting, viewer, onKeep, ref }: { item: Expression; paint: PaintKey; /** Their own, if they have kept one. */ painting: IdiomPainting | null; viewer: TranslationsViewer; onKeep: (painting: IdiomPainting | null) => Promise<void>; ref: Ref<HTMLElement> }) {
  const [settled, setSettled] = useState(false);
  const factsAt = turnedAt(item);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(true), factsAt + 2500);
    return () => window.clearTimeout(timer);
  }, [factsAt]);
  return (
    <article className="expression-card expression-reading__text" data-settled={settled ? "" : undefined} lang={LANGUAGE_CODE} onFocus={(event) => { if (event.target !== event.currentTarget) setSettled(true); }} ref={ref} style={{ "--facts-at": `${factsAt}ms` } as CSSProperties} tabIndex={-1}>
      <h3 className="expression-reading__title">{item.expression}</h3>
      <ExpressionTurn item={item} paint={paint} />
      <div className="expression-reading__facts">
        <ExpressionMeanings item={item} painted />
        {item.imageUrl ? <ExpressionImage item={item} /> : null}
      </div>
      <IdiomSheet expression={item.expression} kept={painting} onKeep={onKeep} seen={viewer.viewer === "student"} />
      <ExpressionUsage item={item} translations={viewer} />
    </article>
  );
}

/**
 * "Uma expressão para ti": the first press repaints a saved expression, or
 * asks the Worker to pick one, and the painting is all the card shows. The
 * same button then reads "Show meaning", and its second press opens the
 * reading. "Paint another" in the reading picks another. A failed reply
 * keeps its request, so trying again cannot spend a second pick.
 *
 * `source` replaces the Worker: Inês's try-out paints from her own collection
 * in her browser, and `studentId` is then her account, for her colours.
 */
export function StudentExpressions({ studentId, token, source, fullPage = false }: { studentId: string; token: string; source?: ExpressionSource; fullPage?: boolean }) {
  const [collection, setCollection] = useState<Collection | null>(null);
  const [loadError, setLoadError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [paints, setPaints] = useState<Paints | null>(null);
  /**
   * The paint being painted, from the press until the reading opens (or the
   * reply fails); `still` when motion is reduced, and nothing is painted until
   * the reading is replaced at once.
   */
  const [busy, setBusy] = useState<{ paint: PaintKey; still: boolean } | null>(null);
  /** They are painting it themselves: the button offers to finish it. */
  const [byHand, setByHand] = useState(false);
  const [error, setError] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [revealed, setRevealed] = useState(0);
  /** The painted expression's reading is open: its second press. */
  const [open, setOpen] = useState(false);
  /** The sheet is blank, waiting to be painted: on arrival, and again on Paint another. */
  const [blank, setBlank] = useState(true);
  /** Counts the changes the card's height follows smoothly. */
  const [resized, setResized] = useState(0);
  /** Their own paintings, which hang under the card on the full page. */
  const [paintings, setPaintings] = useState<KeptPainting[]>([]);
  /** The sheet could not be painted: the reading shows the expression as its title. */
  const [unpainted, setUnpainted] = useState(false);
  const active = useRef(false);
  const pending = useRef(false);
  /** The draw in flight, and the paint it is painted in, kept for a retry. */
  const request = useRef<{ id: string; paint: PaintKey } | null>(null);
  const painting = useRef<ExpressionPaintingHandle>(null);
  const section = useRef<HTMLElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const result = useRef<HTMLElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  /** The card's height just before its reading was replaced, or its painting put back. */
  const before = useRef<number | null>(null);
  /** A new painting has landed: the sheet closes round it as its reading opens. */
  const settling = useRef(false);
  /** The button had the focus as it went to rest: it takes it back once it can be pressed again. */
  const refocus = useRef(false);
  const canUpdate = () => active.current && readSession() === token;

  useEffect(() => {
    active.current = true;
    let current = true;
    setCollection(null);
    setPaints(null);
    setRevealed(0);
    setOpen(false);
    setBlank(true);
    setLoadError("");
    setPaintings([]);
    // Expressions are a gift beside the lessons, never in their way: if they
    // cannot be read, the section stays away rather than raising an alarm.
    const from = source ?? workerExpressions(token);
    from.load().then((value) => {
      if (!current || readSession() !== token) return;
      const shown = value.expression ? paintFor(studentId, value.expression.id) : null;
      setPaints({ shown, next: nextPaint([shown]) });
      setCollection(value);
      // Without the list, there is simply no wall. One kept meanwhile stays first.
      if (fullPage && value.hasPublished) from.paintings().then((all) => {
        if (current && readSession() === token) setPaintings((kept) => [...kept, ...all.filter(({ id }) => !kept.some((each) => each.id === id))]);
      }).catch(() => {});
    }).catch((caught) => {
      if (current && readSession() === token && fullPage) setLoadError(caught instanceof Error ? caught.message : "Expressions couldn’t be loaded.");
    });
    return () => {
      current = false;
      active.current = false;
    };
  }, [studentId, token, source, fullPage, loadAttempt]);

  // The card grows or shrinks from its last height, never jumping: a new
  // reading opening as the painted sheet closes round its phrase in the same
  // motion, or the last painting put back after a failed reply.
  useLayoutEffect(() => {
    const from = before.current;
    before.current = null;
    const element = card.current;
    // Only the second press settles the sheet: the reading is opening.
    const opening = settling.current;
    const closeSheet = opening ? painting.current?.settle() : undefined;
    settling.current = false;
    if (from === null || !element || reducedMotion()) {
      closeSheet?.();
      if (opening && element) reveal(element, element.getBoundingClientRect().height, true);
      return;
    }
    const to = element.getBoundingClientRect().height;
    const duration = openDuration(Math.abs(to - from));
    closeSheet?.(duration);
    if (Math.abs(to - from) >= 1) element.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration, easing: OPEN_EASE });
    if (opening) reveal(element, to, false);
  }, [resized]);

  // The opened reading takes the focus as its facts follow one another in.
  useLayoutEffect(() => {
    if (open) result.current?.focus({ preventScroll: true });
  }, [open]);

  // Once painted, the button waits for its second press; after a failed press,
  // for another try. If it lost the focus while it rested, it takes it back.
  useEffect(() => {
    if (busy || !refocus.current) return;
    refocus.current = false;
    const focused = document.activeElement;
    if (!focused || focused === document.body || focused === section.current) button.current?.focus({ preventScroll: true });
  }, [busy]);

  /** `hand` is the colour they have started to paint in themselves; without it the brush paints it for them. */
  async function pick(hand?: PaintKey) {
    if (pending.current || !collection || !paints) return;
    pending.current = true;
    // A return visit starts blank too. Its first press repaints the saved
    // expression without asking the Worker to spend another pick.
    const saved = !revealed ? collection.expression : null;
    request.current ??= { id: crypto.randomUUID(), paint: saved ? paints.shown ?? paintFor(studentId, saved.id) : paints.next };
    if (hand) request.current.paint = hand;
    const { id: requestId, paint } = request.current;
    const still = reducedMotion();
    refocus.current = !hand && document.activeElement === button.current;
    setBusy({ paint, still });
    setByHand(Boolean(hand));
    setError("");
    setAnnouncement("Painting your expression…");
    const measure = () => { before.current = card.current?.getBoundingClientRect().height ?? null; };
    if (!still && !hand) {
      // It starts from the press; the pick is saved while the paint pools.
      painting.current?.begin(paint, chooseDecoy(collection.shuffleLabels));
      card.current?.querySelector(".paint-sheet")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
    // A failed reply puts back the blank waiting sheet.
    const putBack = () => {
      if (still) return;
      measure();
      setResized((count) => count + 1);
      painting.current?.rest(paints.next, true);
    };
    try {
      const next = saved ? collection : await (source ?? workerExpressions(token)).pick(requestId);
      if (!canUpdate()) return;
      const picked = next.expression;
      if (picked) {
        // A return visit can repaint the saved expression in this same colour.
        rememberPaint(studentId, picked.id, paint);
        // Its other languages load while it paints, so the reading opens whole.
        prefetchTranslations(picked.id);
        if (still) painting.current?.show(picked.expression, picked.id, paint);
        else await painting.current?.land(picked.expression, picked.id);
        if (!canUpdate()) return;
        request.current = null;
        // Only the painting shows, the button beneath it; the sheet settles once its reading opens.
        measure();
        setResized((count) => count + 1);
        setPaints({ shown: paint, next: nextPaint([paint]) });
        setCollection(next);
        setRevealed((count) => count + 1);
        setBlank(false);
        setOpen(false);
        setAnnouncement(`Your expression: ${picked.expression}`);
      } else {
        await painting.current?.stop();
        if (!canUpdate()) return;
        request.current = null;
        putBack();
        setCollection({ ...next, expression: null });
        setAnnouncement("");
        if (next.canPick) setError("That expression is no longer available. Please try again.");
      }
    } catch (caught) {
      await painting.current?.stop();
      if (!canUpdate()) return;
      putBack();
      // Only a refusal ends the draw; a lost or failed reply is retried as the same draw.
      if (caught instanceof AuthApiError && caught.status < 500 && caught.status !== 429) request.current = null;
      setError(caught instanceof Error ? caught.message : "We couldn’t paint an expression. Please try again.");
      setAnnouncement("");
    } finally {
      pending.current = false;
      if (canUpdate()) {
        setBusy(null);
        setByHand(false);
      }
    }
  }

  /** Their own painting of an expression, kept and hung first among the rest, or taken down. */
  async function keep({ id, expression }: Expression, painting: IdiomPainting | null) {
    await (source ?? workerExpressions(token)).keep(id, painting);
    if (!canUpdate()) return;
    setCollection((now) => now?.expression?.id === id ? { ...now, painting } : now);
    setPaintings((all) => [...(painting ? [{ id, expression, painting, paintedAt: new Date().toISOString() }] : []), ...all.filter((each) => each.id !== id)].slice(0, MOST.paintings));
  }

  /** The brush has taken over from their hand. */
  function brushTakesOver() {
    refocus.current = document.activeElement === button.current;
    setByHand(false);
  }

  /** A clean sheet in the next colour, for their hand or the brush. */
  function another() {
    if (pending.current || busy || !paints) return;
    before.current = card.current?.getBoundingClientRect().height ?? null;
    painting.current?.rest(paints.next, true);
    setResized((count) => count + 1);
    setBlank(true);
    setOpen(false);
    setAnnouncement("Ready to paint another.");
  }

  // The second press: the painted sheet closes round its phrase as the reading opens.
  function showMeaning() {
    if (pending.current || busy) return;
    before.current = card.current?.getBoundingClientRect().height ?? null;
    settling.current = true;
    setResized((count) => count + 1);
    setOpen(true);
    setAnnouncement("");
  }

  // Nothing published yet, or nothing to read: leave the lesson workspace clear.
  if (!collection || !paints) return fullPage ? loadError ? (
    <div className="idioms-state" role="alert">
      <p>{loadError}</p>
      <button className="button button--outline button--compact" type="button" onClick={() => setLoadAttempt((value) => value + 1)}>Try again</button>
    </div>
  ) : <p className="idioms-state" role="status">Loading expressions…</p> : null;
  if (!collection.hasPublished) return fullPage ? <p className="idioms-state" role="status">Expressions aren’t available yet.</p> : null;
  const expression = blank ? null : collection.expression;
  const reading = expression && open ? expression : null;
  const canPaint = collection.canPick || (!revealed && Boolean(collection.expression));
  const start: PaintingStart = expression
    ? { kind: "show", phrase: expression.expression, id: expression.id, paint: paints.shown ?? paints.next }
    : { kind: "rest", paint: paints.shown ?? paints.next };
  // One button, at the card's foot in every state, so it never moves under the student.
  const painted = Boolean(expression && !reading);
  const actions = (
    <div className="expression-reading__actions" lang="en">
      {/* Inês's tab already has View page beside Add an expression: the same
          way to the same page is said once (9 November 2026). */}
      {!fullPage && !source ? <Link className="teacher-quiet expression-reading__page" href="/idioms/">Open full page</Link> : null}
      {canPaint || painted ? (
        <button className="button button--blue button--compact expression-reading__go" disabled={Boolean(busy) && !byHand} ref={button} type="button" onClick={byHand ? () => painting.current?.finishHand() : painted ? showMeaning : reading ? another : () => void pick()}>
          <span>{byHand ? "Paint the rest" : busy ? "Painting…" : error ? "Try again" : painted ? "Show meaning" : reading ? "Paint another" : "Paint it"}</span>
          {/* The button keeps the width of its longest labels, so nothing reflows as it changes. */}
          <span aria-hidden="true" className="expression-reading__go-sizer">Show meaning</span>
          <span aria-hidden="true" className="expression-reading__go-sizer">Paint another</span>
          <span aria-hidden="true" className="expression-reading__go-sizer">Paint the rest</span>
        </button>
      ) : <p className="expression-reading__note">{EXHAUSTED}</p>}
      {error ? <p className="booking-alert" role="alert">{error}</p> : null}
    </div>
  );
  return (
    <section className={`student-expressions${fullPage ? " student-expressions--page" : ""}`} aria-labelledby="student-expressions-title" ref={section} tabIndex={-1}>
      <h2 className="visually-hidden" id="student-expressions-title" lang={LANGUAGE_CODE}>{TITLE}</h2>
      <p className="visually-hidden" role="status" aria-live="polite">{announcement}</p>
      {canPaint || expression ? (
        <div
          className="expression-reading"
          data-busy={busy && !busy.still ? "" : undefined}
          /* The card takes the new paint as it lands: its labels and dabs while it paints, then the reading. With reduced motion it keeps the paint it shows until the new reading replaces it. */
          data-hand={byHand ? "" : undefined}
          data-paint={busy && !busy.still ? busy.paint : expression ? (paints.shown ?? paints.next) : paints.next}
          data-state={reading ? "read" : expression ? "painted" : "waiting"}
          data-unpainted={unpainted ? "" : undefined}
          ref={card}
        >
          <ExpressionPainting ref={painting} start={start} onFound={brushTakesOver} onHand={(paint) => void pick(paint)} onUnavailable={() => setUnpainted(true)} />
          {/* Painted, the phrase is named in words for assistive technology, or in the hand where the sheet cannot be painted. */}
          {painted && expression ? <h3 className="expression-reading__title" lang={LANGUAGE_CODE}>{expression.expression}</h3> : null}
          {reading ? (
            <Reading item={reading} key={reading.id} onKeep={(painting) => keep(reading, painting)} paint={paints.shown ?? paints.next} painting={collection.painting} ref={result} viewer={{ token, viewer: source ? "teacher" : "student" }} />
          ) : null}
          {actions}
        </div>
      ) : <p className="expression-reading__note">{EXHAUSTED}</p>}
      {fullPage && paintings.length ? (
        <>
          <h3 className="painting-wall__title">Your paintings</h3>
          <PaintingWall paintings={paintings} />
        </>
      ) : null}
    </section>
  );
}
