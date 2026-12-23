"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type HTMLAttributes, type PointerEvent, type ReactNode, type RefObject } from "react";
import { flushSync } from "react-dom";
import { begin, BRUSHES, cleanSheet, Easel, GOUACHE, HALF, hang, hangInTurn, layStroke, still } from "@/components/expressions/easel";
import { blob, makeCanvas, mix, rng } from "@/components/expressions/paint-art";
import { OPEN_EASE } from "@/components/expressions/painter";
import { AskFirst } from "@/components/teacher/EditControls";
import { hash } from "@/lib/expression-paint";
import { PAINT_NAMES, SHEET, type BrushSize, type IdiomPainting, type KeptPainting, type PaintName } from "@/lib/idiom-painting";
import { startOf } from "@/lib/idiom-starts";
import { useLeaveGuard } from "@/lib/leave-guard";
import { LANGUAGE_CODE, TUTOR_NAME } from "@/lib/tutor";

type Loaded = { colour: PaintName; size: BrushSize };

const NAMES: Record<PaintName, string> = { navy: "Navy", coral: "Coral", brick: "Brick", lilac: "Lilac", grape: "Grape", cream: "Cream" };
const PROMPT = "Paint what it makes you think of.";
const CARRY_ON = "Carry on, or undo it and start your own.";
const SEEN = `${TUTOR_NAME} can see it once you keep it.`;
const FULL = "This sheet is full. Keep it, or undo a little.";

/** A dab of one of the paints, as it sits in its pot, or what one of the brushes leaves of it on a phone. */
function Dab({ colour, size, turn }: { colour: PaintName; size?: BrushSize; /** Its place among those that land on the sleeping sheet. */ turn?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [width, height] = size ? [64, 34] : [40, 40];
  useLayoutEffect(() => {
    const element = canvas.current;
    const g = element?.getContext("2d");
    if (!element || !g) return;
    const dpr = Math.max(2, window.devicePixelRatio);
    element.width = width * dpr;
    element.height = height * dpr;
    g.scale(dpr, dpr);
    if (size) {
      g.scale(0.3 * HALF, 0.3 * HALF);
      layStroke(g, { colour, size, points: [54, 64, 78, 52, 104, 52, 130, 58, 154, 46] }, 0);
      return;
    }
    // Twirled off the brush: its edge dries darker, and the bristles' turns show in it.
    const { paint, shade, streaks } = GOUACHE[colour];
    blob(g, 20, 20, 15.2, rng(hash(colour)), mix(paint, shade, 0.32, 0.8), { lobes: 0.1, rim: false });
    blob(g, 20, 19.7, 14.6, rng(hash(colour)), paint, { lobes: 0.1, rim: false });
    g.globalCompositeOperation = "source-atop";
    g.lineCap = "round";
    const R = rng(hash(`${colour} twirl`));
    for (let i = 0; i < 9; i++) {
      const from = R() * Math.PI * 2;
      g.strokeStyle = i % 3 ? mix(paint, shade, 0.3, 0.3 * streaks) : mix(paint, "#FBF4E5", 0.3, 0.3);
      g.lineWidth = 0.6 + R();
      g.beginPath();
      g.ellipse(18.5, 21, 4 + i * 1.2, 3.5 + i * 1.1, -0.4, from, from + 1 + R() * 1.6);
      g.stroke();
    }
  }, [colour, size, width, height]);
  return <canvas aria-hidden="true" ref={canvas} style={{ width, height, "--dab": turn } as CSSProperties} />;
}

/** One paint or brush among its own, chosen as a radio is. */
function Pick({ children, chosen, group, name, onChoose, ref }: { children: ReactNode; chosen: boolean; group: string; name: string; onChoose: () => void; ref?: RefObject<HTMLInputElement | null> }) {
  return (
    <label className="idiom-sheet__pick">
      <input checked={chosen} className="visually-hidden" name={group} onChange={onChoose} ref={ref} type="radio" />
      {children}
      <span className="visually-hidden">{name}</span>
    </label>
  );
}

/**
 * A sheet of their own in the reading (22 December 2026, Dan: "it's more that
 * the students themselves can paint it"): they paint what the idiom says to
 * them, which is how they will remember it. It is asleep until it is pressed,
 * so nobody scrolling past paints by accident; then the paints come out under
 * it, and once kept the painting stays in its place.
 *
 * The brush begins most idioms by itself, as soon as the sheet is in view, and
 * whoever takes it paints on from there (startOf).
 */
export function IdiomSheet({ expression, kept, seen, onKeep }: {
  expression: string;
  kept: IdiomPainting | null;
  /** Inês sees what they keep. In her own try-out it stays in her browser. */
  seen: boolean;
  /** Keeps a painting in place of any before it. Null takes down the one they kept. */
  onKeep: (painting: IdiomPainting | null) => Promise<void>;
}) {
  const [awake, setAwake] = useState(false);
  const [loaded, setLoaded] = useState<Loaded>({ colour: "navy", size: 2 });
  /** How many strokes are on the sheet, and how many of them the brush had made when they took it. */
  const [strokes, setStrokes] = useState(0);
  const [begun, setBegun] = useState(0);
  /** There is paint of theirs on it, to keep. */
  const painted = strokes > begun;
  const [full, setFull] = useState(false);
  /** Whether to lose the painting: the new one, or with none on the sheet the one they kept. */
  const [asking, setAsking] = useState(false);
  const [keeping, setKeeping] = useState(false);
  const [error, setError] = useState("");
  const [said, setSaid] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const front = useRef<HTMLDivElement>(null);
  const easel = useRef<Easel | null>(null);
  /** The finger, pen or mouse with the brush in it. */
  const hand = useRef<number | null>(null);
  const chosenPaint = useRef<HTMLInputElement>(null);
  const way = useRef<HTMLButtonElement>(null);
  /** The kept painting that is on the canvas now: undefined once their brush has been on it. */
  const shown = useRef<IdiomPainting | null | undefined>(undefined);
  /** The height it had before it woke or went back to rest. */
  const before = useRef<number | null>(null);
  /** What the brush begins by itself, whether it has, and the way to stop it. */
  const start = useMemo(() => startOf(expression), [expression]);
  const started = useRef(false);
  const beginning = useRef<AbortController | null>(null);
  const group = useId();
  const saying = asking ? (!painted ? "Take down the one you kept?" : kept ? "Discard the new painting?" : "Discard this painting?") : error || (full ? FULL : painted && seen ? SEEN : begun ? CARRY_ON : PROMPT);
  useLeaveGuard(root, { unsaved: painted && seen, busy: keeping, question: "Leave without keeping your painting?", onLeave: () => flushSync(() => turn(false)) });

  useEffect(() => {
    const element = canvas.current;
    if (awake || !element || shown.current === kept) return;
    shown.current = kept;
    const leaving = new AbortController();
    if (!kept) {
      const g = cleanSheet(element);
      const wet = front.current;
      if (!g || !wet || !start) return;
      const brush = easel.current = new Easel(g, wet);
      if (started.current || still()) return void brush.resume(start);
      const near = new IntersectionObserver((entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        near.disconnect();
        started.current = true;
        wet.style.scale = String((element.clientWidth * HALF) / SHEET.width);
        beginning.current = leaving;
        void begin(brush, start, leaving.signal);
      }, { threshold: 0.6 });
      // The sheet comes in after the facts beside it, and the brush after the sheet.
      void Promise.allSettled((root.current?.getAnimations() ?? []).map((coming) => coming.finished)).then(() => {
        if (!leaving.signal.aborted) near.observe(element);
      });
      return () => {
        near.disconnect();
        leaving.abort();
        shown.current = undefined;
      };
    }
    void hang(element, kept, leaving.signal);
    return () => {
      leaving.abort();
      shown.current = undefined;
    };
  }, [awake, kept, start]);

  function turn(next: boolean) {
    before.current = root.current?.getBoundingClientRect().height ?? null;
    // Whoever takes the brush carries on from what it has painted.
    beginning.current?.abort();
    const brush = next && !kept ? easel.current : null;
    brush?.up();
    setAwake(next);
    setStrokes(brush?.strokes.length ?? 0);
    setBegun(brush?.strokes.length ?? 0);
    setFull(false);
    setAsking(false);
    setError("");
    setSaid("");
    easel.current = brush;
    hand.current = null;
    if (!next) return;
    shown.current = undefined;
    if (brush) return;
    const g = canvas.current && cleanSheet(canvas.current);
    if (g && front.current) easel.current = new Easel(g, front.current);
  }

  // Awake, the whole of it is in view, with what it says and either way up. Asked before the paints begin to open, so it is the opened height that is shown.
  useLayoutEffect(() => {
    if (!awake) return;
    const show = (behavior: ScrollBehavior) => root.current?.scrollIntoView({ block: "nearest", behavior });
    show(still() ? "instant" : "smooth");
    // Where a phone is turned, the paintings above are laid out again, which moves it.
    let laid = false;
    const above = new ResizeObserver(() => {
      if (laid) show("instant");
      laid = true;
    });
    root.current?.closest(".expression-reading")?.querySelectorAll(".paint-sheet").forEach((sheet) => above.observe(sheet));
    return () => above.disconnect();
  }, [awake, saying]);
  // They open under the sheet, or close, in one move.
  useLayoutEffect(() => {
    const from = before.current;
    before.current = null;
    const element = root.current;
    if (from === null || !element) return;
    (awake ? chosenPaint : way).current?.focus({ preventScroll: true });
    if (still()) return;
    const to = element.getBoundingClientRect().height;
    element.animate([{ height: `${from}px`, overflow: "clip" }, { height: `${to}px`, overflow: "clip" }], { duration: 260, easing: OPEN_EASE });
  }, [awake]);

  // A mouse over the sheet is the brush in hand, as it is over the one we paint (painter.ts).
  useLayoutEffect(() => {
    const paper = front.current?.parentElement;
    if (!awake || !paper) return;
    const [dab, g] = makeCanvas(64, 64, 1);
    blob(g, 32, 32, (BRUSHES[loaded.size].width * HALF * paper.clientWidth) / SHEET.width / 2, rng(11), GOUACHE[loaded.colour].paint, { lobes: 0.12 });
    paper.style.setProperty("--brush", `url(${dab.toDataURL()}) 32 32, crosshair`);
  }, [awake, loaded]);

  /** Where a pointer is, in the sheet's own units. */
  function place({ clientX, clientY, timeStamp }: globalThis.PointerEvent, box: DOMRect): [number, number, number] {
    return [((clientX - box.left) / box.width) * SHEET.width, ((clientY - box.top) / box.height) * SHEET.height, timeStamp];
  }

  /** One hand at a time: a palm that joins in paints nothing, nor does a thumb resting beside the sheet stop them. */
  function press(event: PointerEvent<HTMLElement>) {
    if (event.button !== 0 || keeping || (hand.current !== null && !event.isPrimary) || !easel.current || !front.current) return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // It still paints for as long as it stays over the sheet.
    }
    hand.current = event.pointerId;
    setAsking(false);
    const box = event.currentTarget.getBoundingClientRect();
    front.current.style.scale = String((box.width * HALF) / SHEET.width);
    easel.current.down(...place(event.nativeEvent, box), loaded);
    setStrokes(easel.current.strokes.length);
  }

  function drag(event: PointerEvent<HTMLElement>) {
    if (event.pointerId !== hand.current) return;
    // The page isn't always told that it was let go.
    if (!event.buttons) return lift(event);
    const box = event.currentTarget.getBoundingClientRect();
    const every = event.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const each of every.length ? every : [event.nativeEvent]) easel.current?.move(...place(each, box));
  }

  function lift({ pointerId }: PointerEvent<HTMLElement>) {
    if (pointerId !== hand.current) return;
    hand.current = null;
    easel.current?.up();
    setFull(Boolean(easel.current?.full));
  }

  function undo() {
    if (keeping || !easel.current) return;
    easel.current.undo();
    setFull(false);
    const left = easel.current.strokes.length;
    setStrokes(left);
    setBegun((now) => Math.min(now, left));
    if (!easel.current.strokes.length) chosenPaint.current?.focus({ preventScroll: true });
  }

  /** Keeps what is on the sheet, or with nothing on it takes down the one they kept. */
  async function keep() {
    if (keeping || !easel.current) return;
    easel.current.up();
    const on = easel.current.strokes;
    const painting = on.length ? { strokes: on } : null;
    setKeeping(true);
    setError("");
    try {
      await onKeep(painting);
      if (!root.current) return;
      turn(false);
      shown.current = painting ?? undefined;
      setSaid(painting ? "Your painting is kept." : "Your painting is taken down.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Your painting couldn’t be kept.");
      setAsking(false);
    } finally {
      setKeeping(false);
    }
  }

  return (
    <div className="idiom-sheet" data-awake={awake ? "" : undefined} lang="en" ref={root}>
      <div className="idiom-sheet__paper" {...(awake ? { onContextMenu: (event) => event.preventDefault(), onLostPointerCapture: lift, onPointerCancel: lift, onPointerDown: press, onPointerMove: drag, onPointerUp: lift } satisfies HTMLAttributes<HTMLElement> : {})}>
        <canvas aria-hidden={kept && !awake ? undefined : true} aria-label={kept && !awake ? expression : undefined} height={SHEET.height} lang={LANGUAGE_CODE} ref={canvas} role={kept && !awake ? "img" : undefined} width={SHEET.width} />
        <div aria-hidden="true" className="idiom-sheet__front" ref={front} />
        {kept || awake || start ? null : (
          <div className="idiom-sheet__invitation">
            <span lang={LANGUAGE_CODE}>Agora pinta tu</span>
            <button className="teacher-quiet idiom-sheet__wake" onClick={() => turn(true)} ref={way} type="button">Paint your own</button>
            <span aria-hidden="true" className="idiom-sheet__dabs">{PAINT_NAMES.map((colour, turn) => <Dab colour={colour} key={colour} turn={turn} />)}</span>
          </div>
        )}
      </div>
      {awake ? (
        <div className="idiom-sheet__tray">
          <fieldset className="idiom-sheet__paints" disabled={keeping}>
            <legend className="visually-hidden">Paint</legend>
            {PAINT_NAMES.map((colour) => (
              <Pick chosen={loaded.colour === colour} group={`${group}paint`} key={colour} name={NAMES[colour]} onChoose={() => setLoaded((now) => ({ ...now, colour }))} ref={loaded.colour === colour ? chosenPaint : undefined}>
                <Dab colour={colour} />
              </Pick>
            ))}
          </fieldset>
          <fieldset className="idiom-sheet__brushes" disabled={keeping}>
            <legend className="visually-hidden">Brush</legend>
            {([1, 2] as const).map((size) => (
              <Pick chosen={loaded.size === size} group={`${group}brush`} key={size} name={size === 1 ? "Thin" : "Thick"} onChoose={() => setLoaded((now) => ({ ...now, size }))}>
                <Dab colour={loaded.colour} size={size} />
              </Pick>
            ))}
          </fieldset>
          {/* Its place is held, so nothing moves with the first dab. */}
          <button className="teacher-quiet" onClick={undo} style={strokes ? undefined : { visibility: "hidden" }} type="button">Undo</button>
          <p id={`${group}saying`} key={error} role={error && !asking ? "alert" : undefined}>{saying}</p>
          {asking ? <AskFirst busy={keeping ? "Taking it down…" : ""} className="idiom-sheet__actions" id={`${group}saying`} onNo={() => setAsking(false)} onYes={painted ? () => turn(false) : () => void keep()} size="compact" yes={painted ? "Discard" : "Take it down"} /> : null}
          <div className="idiom-sheet__actions" hidden={asking}>
            <button className="button button--outline button--compact" disabled={keeping} onClick={() => painted ? setAsking(true) : turn(false)} type="button">Not now</button>
            {painted ? <button aria-disabled={keeping || undefined} className="button button--blue button--compact" onClick={() => void keep()} type="button">{keeping ? "Keeping it…" : error ? "Try again" : "Keep it"}</button>
              : kept ? <button className="button button--outline button--compact" onClick={() => setAsking(true)} type="button">Take it down</button> : null}
          </div>
        </div>
      ) : kept ? (
        <p className="idiom-sheet__kept">Painted by you<button className="teacher-quiet" onClick={() => turn(true)} ref={way} type="button">Paint it again</button></p>
      ) : start ? (
        <p className="idiom-sheet__kept idiom-sheet__begun"><span lang={LANGUAGE_CODE}>Agora continua tu</span><button className="teacher-quiet idiom-sheet__wake" onClick={() => turn(true)} ref={way} type="button">Take the brush</button></p>
      ) : null}
      <p className="visually-hidden" role="status">{said}</p>
    </div>
  );
}

/** One of their paintings, small, painted as it comes near the screen. */
function Hung({ expression, painting }: Pick<KeptPainting, "expression" | "painting">) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const leaving = new AbortController();
    const near = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      near.disconnect();
      hangInTurn(element, painting, leaving.signal);
    }, { rootMargin: "300px" });
    near.observe(element);
    return () => {
      near.disconnect();
      leaving.abort();
    };
  }, [painting]);
  return <div className="idiom-sheet__paper"><canvas aria-label={expression} height={SHEET.height} ref={canvas} role="img" width={SHEET.width} /></div>;
}

/** Their paintings together, newest first, each over its phrase. */
export function PaintingWall({ paintings }: { paintings: KeptPainting[] }) {
  return (
    <ul className="painting-wall" lang={LANGUAGE_CODE}>
      {paintings.map(({ id, expression, painting }) => (
        <li key={id}>
          <Hung expression={expression} painting={painting} />
          <span aria-hidden="true">{expression}</span>
        </li>
      ))}
    </ul>
  );
}
