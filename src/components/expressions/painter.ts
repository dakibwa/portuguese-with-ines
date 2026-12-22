import { LANGUAGE_CODE } from "@/lib/tutor";
import { PAINTS, hash, type PaintKey } from "@/lib/expression-paint";
import { HandBrush } from "./hand-brush";
import { byLetter, partsFor, perform, type Part, type Player, type Stage } from "./word-acts";
import { PAPER, blob, layoutPhrase, makeCanvas, paintBead, paintLetters, paintStroke, rng, type PhraseLine, type Rand, type Solid } from "./paint-art";

const EASE_OUT = "cubic-bezier(0.16, 1, 0.3, 1)";
const STROKE_EASE = "cubic-bezier(0.42, 0.04, 0.24, 1)";
const SPRING_FALLBACK = "cubic-bezier(0.3, 1.25, 0.5, 1)";
/**
 * The reading opening: the painted sheet settles round its phrase in the same
 * time. It starts gently, so a card that shortens by a long phrase's height
 * never drops in a single frame, then eases out.
 */
export const OPEN_EASE = "cubic-bezier(0.38, 0.12, 0.2, 1)";

/**
 * Press to facts open, when the reply arrives within about 1.5 seconds; after
 * a slower reply the strokes follow it at their quickest pace, so the reveal
 * runs that much longer.
 */
const BUDGET = 3200;
/** The reading card opening beneath (or beside) the painting, after the last stroke. */
export const FACTS_OPEN = 480;
/**
 * How long the card takes to change height by `distance` px: a long phrase
 * giving way to a short one takes a little longer, so the page below never
 * moves faster than it can be followed.
 */
export const openDuration = (distance: number) => Math.round(clamp(FACTS_OPEN * (0.8 + distance / 400), FACTS_OPEN, 820));
/** The brush lifting off the last line and its drops landing. */
const FLICK = 230;
/** The decoy: its dry stroke starts, then is crossed out, before anything real is painted. */
const DECOY_AT = 240;
const DECOY_STROKE = 420;
/** Long enough after the dry stroke for its words to be read, before they are crossed out. */
const STRIKE_AT = DECOY_AT + DECOY_STROKE + 260;
const STRIKE = 180;
/** The crossed-out start is left to be read, then dries away as the brush paints the real phrase in its place. */
const MISS_BEAT = 380;
const MISS_FADE = 360;

/*
 * The room the paint leaves round the words (13 October 2026, Dan: "give it
 * space so the words fit comfortably inside so it's not ambiguous"). In ems of
 * the painted type, unless marked: every letter sits in solid paint, clear of
 * the band's edges, its blunt start and its dry-brush end.
 */
/** Above the first line's tallest letter and below the last line's deepest. */
const PAD_V = 0.42;
/** Round a line's letters where the stroke above or below takes over. */
const PAD_IN = 0.12;
/** How far one line's stroke overlaps the next, so no paper shows between them. */
const OVERLAP = 0.34;
/** The least distance from one baseline to the next. */
const LEAD = 1.28;
/** Solid paint before the first letter, after the blunt start. */
const PAD_H = 0.36;
/** Solid paint after the longest line, before the dry brush begins. */
const MARGIN_R = 0.8;
/** The share of a stroke's width that is kept solid; the rest is its wobbling edge. */
const SOLID = 0.84;
/** The blunt start, its touchdown and rounded cap, as a share of the stroke's width. */
const BLUNT = 0.34;
/** The dry-brush end at its shortest, as a share of the stroke's width. */
const TAIL = 0.34;
/** A stroke's width is about this many ems, for sizing the type before it is known. */
const BAND = 2.5;
/** A body runs this far past where its dry brush starts, and ends rounded, under the brush's bead. */
const BODY_RUN = 6;

type Metrics = {
  w: number;
  wide: boolean;
  padL: number;
  padR: number;
  /** Around the painted block, above and below. */
  marginV: number;
  /** Kept clear at the top of the resting sheet for the label over it. */
  labelRoom: number;
  poolX: number;
  poolSize: number;
  tempo: number;
  decoyFs: number;
  sizes: [number, number][];
  /** Where the words start: the reading's text column, or further in for large type. */
  textX: (fs: number) => number;
  room: (fs: number) => number;
};

/** The phrase itself, large enough to fill its sheet; or, a size down, what it means. */
export type PaintSize = "phrase" | "words";

function metricsFor(w: number, textX: number, labelRoom: number, size: PaintSize): Metrics {
  const wide = w >= 500;
  const tight = w < 290;
  const words = size === "words";
  const padL = words ? 0 : textX || (wide ? 64 : tight ? 40 : 44);
  const padR = wide ? 10 : 4;
  // The words start where the reading's text does, unless large type needs more room for the blunt start.
  const start = (fs: number) => Math.max(padL, 3 + fs * (BLUNT * BAND + PAD_H));
  const room = (fs: number) => w - start(fs) - padR - fs * (MARGIN_R + (wide ? 0.3 : 0.1) + TAIL * BAND);
  const shared = { w, wide, padL, padR, labelRoom, textX: start, room };
  const sizes: [number, number][] = words
    ? w >= 700 ? [[50, 1], [44, 2], [38, 3], [32, 4]] : wide ? [[40, 1], [36, 2], [31, 3], [27, 4]] : tight ? [[25, 2], [22, 3], [19, 5]] : [[31, 2], [28, 3], [25, 4], [22, 5]]
    : w >= 900 ? [[92, 1], [78, 1], [74, 2], [64, 2], [54, 3], [44, 4]] : w >= 700 ? [[74, 1], [62, 2], [52, 3], [42, 4]] : wide ? [[56, 1], [48, 2], [42, 3], [36, 4]]
      : tight ? [[30, 3], [27, 4], [23, 4], [19, 5]] : [[42, 2], [39, 3], [35, 4], [31, 4], [27, 5]];
  // The pool sits far enough in that its dab, swollen and lobed, never reaches the sheet's edge.
  if (wide) return { ...shared, marginV: words ? 10 : 22, poolX: 45, poolSize: 70, sizes, tempo: 1.12, decoyFs: 28 };
  return { ...shared, marginV: words ? 8 : tight ? 14 : 16, poolX: tight ? 32 : 36, poolSize: tight ? 50 : 56, sizes, tempo: 1, decoyFs: tight ? 20 : 22 };
}

/** One line of the phrase and its stroke: `top` is the line's place on the sheet, `base` its baseline on the line. */
type Spec = PhraseLine & { i: number; textX: number; tl: number; x0: number; x1: number; rot: number; at: number; top: number; base: number; solid: Solid };
/** The phrase laid out, its block `blockH` tall with its lines at `at` from the block's top; `hug` is the sheet round it. */
type Plan = { fs: number; n: number; B: number; T: number; specs: Spec[]; blockH: number; hug: number; lastFlick: number };

type Art = {
  el: HTMLDivElement;
  pool: HTMLDivElement;
  group: HTMLDivElement;
  decoy: HTMLDivElement;
  hand: HTMLDivElement;
  strokes: HTMLDivElement;
  spatter: HTMLDivElement;
  letters: HTMLDivElement;
  dab: HTMLCanvasElement | null;
  swell: Animation | null;
  poolX: number;
  poolY: number;
};

/** Paint put on by the student: its canvas, the wax over it, and how much of the phrase it has reached. */
type Hand = {
  canvas: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
  brush: HandBrush;
  width: number;
  pointer: number | null;
  /** Points across the phrase's letters, each marked as the brush passes over it. */
  marks: { x: number; y: number; hit: boolean }[];
  /** Ink letters show only where there is paint: redrawn through the hand's paint as it goes on. */
  veil: { letters: HTMLCanvasElement; view: CanvasRenderingContext2D; frame: number } | null;
  enough: Promise<void>;
  finish: () => void;
};

type Shown =
  | { kind: "none" }
  | { kind: "rest"; paint: PaintKey }
  | { kind: "show"; phrase: string; id: string; paint: PaintKey };

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
const normal = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase(LANGUAGE_CODE).replace(/[^\p{L}\p{N} ]/gu, "").trim();
const DURATIONS: Record<number, number[]> = { 1: [700], 2: [560, 470], 3: [480, 420, 390], 4: [370, 330, 320, 310] };
/** Each line's stroke; a phrase of many lines shares about the time four take. */
const durationsFor = (n: number) => DURATIONS[n] ?? Array.from({ length: n }, () => Math.max(150, Math.round(1330 / n)));
const gapFor = (n: number) => (n > 4 ? 50 : n > 3 ? 70 : 90);

/**
 * The leading edge of a wipe's window, `depth` deep at the right of a window
 * `width` + `depth` wide and `T` tall: a rounded front across the band (`ry`
 * either side of its middle), or with `R`, a dry brush's ragged bristles.
 * The paint it uncovers never shows a straight cut, in any frame. With `lag`,
 * the front runs that far behind the window's (the letters, under the bead).
 * `path` is for CSS (null where clip-path paths are unsupported), `shape`
 * for a canvas.
 */
type Edge = { depth: number; path: string | null; shape: string; base: number };

function edge(width: number, T: number, depth: number, ry: number, shaped: boolean, R: Rand | null = null, lag = 0): Edge {
  const base = width - lag;
  const reachTop = Math.max(0, T / 2 - ry);
  const rows = Math.max(10, Math.round((2 * ry) / (R ? 2.4 : 4)));
  const points = ["M0 0", `L${base} 0`, `L${base} ${reachTop.toFixed(1)}`];
  for (let i = 0; i <= rows; i++) {
    const v = -1 + (2 * i) / rows;
    let reach = Math.pow(1 - Math.pow(Math.abs(v), 2.2), 1 / 2.2);
    // A dry brush: bristle tips of uneven length, and the gaps between them.
    if (R) reach *= i % 2 ? 0.5 + R() * 0.25 : 0.78 + R() * 0.22;
    points.push(`L${(base + depth * reach).toFixed(1)} ${(T / 2 + v * ry).toFixed(1)}`);
  }
  points.push(`L${base} ${Math.min(T, T / 2 + ry).toFixed(1)}`, `L${base} ${T}`, `L0 ${T}`, "Z");
  const shape = points.join(" ");
  return shaped ? { depth, path: `path("${shape}")`, shape, base } : { depth: 0, path: null, shape, base };
}

function div(className: string) {
  const element = document.createElement("div");
  element.className = className;
  return element;
}

/**
 * "Pinta e descobre" (13 October 2026): Inês has written the expression in
 * wax on a cream sheet, and a gouache brush sweeps across it line by line so
 * the phrase shows through the paint in her hand. The painter owns the sheet's
 * layers. Everything is painted once onto canvases sized to the device's
 * pixels; the reveal only moves and fades them with the Web Animations API,
 * so nothing renders per frame.
 *
 * The pick is the Worker's. `begin` starts at the press, before the reply;
 * `land` paints only the phrase that came back, so nothing a student does
 * while it paints can change or lose a pick.
 *
 * The sheet grows downwards whenever a phrase needs more room, and only
 * settles round a smaller one as the reading opens beneath it (`settle`), so
 * the page never shortens under the student mid-painting.
 */
export class Painter {
  private readonly root: HTMLElement;
  private art: Art | null = null;
  private readonly anims = new Set<Animation>();
  private readonly waiters = new Set<() => void>();
  private readonly family: string;
  private readonly dpr: number;
  private readonly spring: string;
  /** Whether a wipe's window can take a shaped leading edge (else the bead alone covers its cut). */
  private readonly shaped: boolean;
  private m: Metrics;
  private h = 0;
  private shown: Shown = { kind: "none" };
  private busy = false;
  private paint: PaintKey = "deep";
  private spinAt = 0;
  private decoy: { fragment: string; until: number; el: HTMLElement } | null = null;
  /** The painting just landed, still in the sheet it was painted in: the height that hugs it. */
  private unsettled: { hug: number; up: number } | null = null;
  private dead = false;
  private fontsReady = false;
  private readonly ready: Promise<void>;
  private readonly observer: ResizeObserver | null;
  private resizeTimer = 0;
  private hand: Hand | null = null;
  private idle = 0;
  /** The painted lines, so their words can act; and whether they are at it. */
  private lines: { s: Spec; holder: HTMLElement; canvas: HTMLCanvasElement; offset: number }[] = [];
  private acting = false;
  private fs = 0;
  /** A finger that may yet be scrolling the page, before it has begun to paint. */
  private maybe: { id: number; x: number; y: number; t: number } | null = null;
  /** Told when the student starts to paint, so the phrase can be picked. Without it the sheet is not theirs to paint. */
  onHand: ((paint: PaintKey) => void) | null = null;
  /** Told when the brush takes over: their paint has found enough of the phrase, or they asked for the rest. */
  onFound: (() => void) | null = null;

  constructor(root: HTMLElement, private readonly size: PaintSize = "phrase") {
    // Without a 2D canvas nothing can be painted: the reading names the expression instead.
    if (!document.createElement("canvas").getContext("2d")) throw new Error("No 2D canvas");
    this.root = root;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.family = getComputedStyle(root).fontFamily || "cursive";
    const spring = getComputedStyle(document.documentElement).getPropertyValue("--motion-spring").trim();
    this.spring = spring && this.easingWorks(spring) ? spring : SPRING_FALLBACK;
    this.shaped = typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports("clip-path", 'path("M0 0L1 0L1 1Z")');
    this.m = this.measure();
    // The lettering is on the page already, so a second painting can be laid out at once.
    this.fontsReady = "fonts" in document && document.fonts.check(`30px ${this.family}`);
    const fonts = "fonts" in document ? document.fonts.load(`30px ${this.family}`) : Promise.resolve([]);
    this.ready = fonts.then(() => { this.fontsReady = true; }, () => { this.fontsReady = true; });
    this.observer = typeof ResizeObserver === "function" ? new ResizeObserver(() => this.resized()) : null;
    this.observer?.observe(root);
    if (size === "phrase") {
      root.addEventListener("pointerdown", this.touch);
      root.addEventListener("pointermove", this.drag);
      root.addEventListener("pointerup", this.lift);
      root.addEventListener("pointercancel", this.lift);
    }
  }

  private easingWorks(easing: string) {
    try {
      document.createElement("div").animate([{ opacity: 1 }, { opacity: 1 }], { duration: 1, easing }).cancel();
      return true;
    } catch {
      return false;
    }
  }

  private measure() {
    const style = getComputedStyle(this.root);
    const number = (name: string) => {
      const value = parseFloat(style.getPropertyValue(name));
      return Number.isFinite(value) ? value : 0;
    };
    this.m = metricsFor(Math.max(200, this.root.clientWidth), number("--paint-text-x"), number("--paint-label-room"), this.size);
    return this.m;
  }

  private setHeight(h: number, animate = false) {
    const from = this.h;
    this.h = h;
    this.root.style.minHeight = "";
    this.root.style.height = `${h}px`;
    // A taller phrase lets the sheet grow downwards; nothing above it moves.
    const options: KeyframeAnimationOptions = { duration: 360, easing: EASE_OUT };
    if (animate && from && from !== h) this.run(this.root.animate([{ height: `${from}px` }, { height: `${h}px` }], options));
  }

  private run(animation: Animation) {
    this.anims.add(animation);
    const forget = () => this.anims.delete(animation);
    animation.finished.then(forget, forget);
    return animation;
  }

  /** A pause that the unmount, or a fresh start, ends at once. */
  private wait(ms: number) {
    return new Promise<void>((resolve) => {
      const done = () => {
        window.clearTimeout(timer);
        this.waiters.delete(done);
        resolve();
      };
      const timer = window.setTimeout(done, Math.max(0, ms));
      this.waiters.add(done);
    });
  }

  /** Stops everything in hand; whoever was waiting carries on. */
  private halt() {
    for (const animation of [...this.anims]) animation.cancel();
    this.anims.clear();
    for (const done of [...this.waiters]) done();
    this.dropHand();
    this.busy = false;
    this.decoy = null;
    this.unsettled = null;
  }

  destroy() {
    this.dead = true;
    window.clearTimeout(this.resizeTimer);
    this.observer?.disconnect();
    this.root.removeEventListener("pointerdown", this.touch);
    this.root.removeEventListener("pointermove", this.drag);
    this.root.removeEventListener("pointerup", this.lift);
    this.root.removeEventListener("pointercancel", this.lift);
    this.halt();
    this.art?.el.remove();
    this.art = null;
  }

  /**
   * The blank waiting sheet fills the height its place in the card gives it.
   */
  private stretch(least: number) {
    this.root.style.height = "auto";
    this.root.style.minHeight = `${least}px`;
    this.h = Math.max(least, Math.round(this.root.getBoundingClientRect().height));
    return this.h;
  }

  private resized() {
    window.clearTimeout(this.resizeTimer);
    this.resizeTimer = window.setTimeout(() => {
      if (this.dead) return;
      const by = Math.abs(this.root.clientWidth - this.m.w);
      // A turned phone, not a scrollbar that came or went.
      const turned = by > 40;
      if (this.busy) {
        // Their sheet is another shape now: the brush takes over, and the phrase is laid out again once it is down.
        if (turned) this.finishHand();
        return;
      }
      if (this.unsettled && !turned) return;
      this.unsettled = null;
      const deeper = this.shown.kind === "rest" && Math.abs(this.root.getBoundingClientRect().height - this.h) >= 2;
      if (by >= 2 || deeper) this.render(false);
    }, 140);
  }

  private newArt(): Art {
    const el = div("paint-sheet__art");
    const pool = div("paint-sheet__pool");
    const group = div("paint-sheet__group");
    pool.append(group);
    const layers = ["decoy", "hand", "strokes", "spatter", "letters"].map((name) => div(`paint-sheet__layer paint-sheet__layer--${name}`));
    el.append(pool, ...layers);
    this.root.append(el);
    const [decoy, hand, strokes, spatter, letters] = layers;
    return { el, pool, group, decoy, hand, strokes, spatter, letters, dab: null, swell: null, poolX: this.m.poolX, poolY: 0 };
  }

  /** The last painting dries away behind the new one. */
  private retire(art: Art | null, duration = 240) {
    if (!art) return;
    const gone = () => art.el.remove();
    try {
      const fade = art.el.animate([{ opacity: 1 }, { opacity: 0 }], { duration, easing: EASE_OUT, fill: "forwards" });
      fade.finished.then(gone, gone);
    } catch {
      gone();
    }
  }

  private placePool(art: Art, x: number, y: number) {
    art.poolX = x;
    art.poolY = y;
    art.pool.style.transform = `translate(${x}px, ${y}px)`;
  }

  /**
   * The pool follows the sheet as it grows, so the strokes still start from
   * it; a beat behind the sheet's foot, so the sheet's edge never cuts it.
   */
  private movePool(art: Art, y: number, delay = 0) {
    if (Math.abs(art.poolY - y) < 1) return;
    const from = art.pool.style.transform;
    this.placePool(art, art.poolX, y);
    this.run(art.pool.animate([{ transform: from }, { transform: art.pool.style.transform }], { duration: 360, delay, easing: EASE_OUT, fill: "backwards" }));
  }

  /** The flat pool of paint waiting by the margin. */
  private restPool(art: Art, paint: PaintKey, seed: number) {
    const S = this.m.poolSize;
    const colour = PAINTS[paint].paint;
    const [canvas, g] = makeCanvas(S * 1.6, S * 1.6, this.dpr);
    blob(g, S * 0.8, S * 0.8, S * 0.36, rng(seed), colour, { lobes: 0.12 });
    blob(g, S * 1.24, S * 1.14, S * 0.06, rng(seed + 1), colour, { rim: false });
    canvas.style.left = `${-S * 0.8}px`;
    canvas.style.top = `${-S * 0.8}px`;
    art.group.append(canvas);
  }

  private dabCanvas(art: Art, paint: PaintKey, R: Rand) {
    const S = this.m.poolSize;
    const [canvas, g] = makeCanvas(S * 1.8, S * 1.8, this.dpr);
    blob(g, S * 0.9, S * 0.9, S * 0.42, R, PAINTS[paint].paint, { lobes: 0.17 });
    canvas.style.left = `${-S * 0.9}px`;
    canvas.style.top = `${-S * 0.9}px`;
    art.group.append(canvas);
    art.dab = canvas;
    return canvas;
  }

  /** Room for the first strokes, without drawing phrases or hints at rest. */
  private restHeight() {
    return this.m.wide ? 280 : 236;
  }

  /**
   * Where the pool waits: by the margin, level with the middle of a one-line
   * phrase painted at the sheet's top, so the paint lands where it stays, and
   * clear of the label over the resting sheet.
   */
  private poolRest() {
    const { marginV, sizes, labelRoom, poolSize } = this.m;
    return Math.round(Math.max(marginV + 1.35 * sizes[0][0], labelRoom + poolSize * 0.42));
  }

  /** The sheet stays blank until the learner chooses to paint. */
  rest(paint: PaintKey, fade = false) {
    if (this.dead) return;
    this.halt();
    this.shown = { kind: "rest", paint };
    this.paint = paint;
    this.brushCursor(paint);
    this.render(fade);
  }

  /** A mouse over the waiting sheet is a loaded brush. */
  private brushCursor(paint: PaintKey) {
    const [canvas, g] = makeCanvas(40, 40, 1);
    blob(g, 20, 20, 15, rng(11), PAINTS[paint].paint, { lobes: 0.12 });
    this.root.style.setProperty("--brush", `url(${canvas.toDataURL()}) 20 20, crosshair`);
  }

  /** The finished painting, at once: for a returning student or reduced motion. */
  show(phrase: string, id: string, paint: PaintKey, fade = false) {
    if (this.dead) return;
    this.halt();
    this.shown = { kind: "show", phrase, id, paint };
    this.paint = paint;
    this.render(fade);
  }

  private render(fade: boolean) {
    if (!this.fontsReady) {
      this.ready.then(() => {
        if (this.dead || this.busy) return;
        try {
          this.render(fade);
        } catch {
          // A painting that cannot be drawn leaves the cream sheet.
        }
      });
      return;
    }
    const shown = this.shown;
    if (shown.kind === "none") return;
    this.measure();
    const old = this.art;
    const art = this.newArt();
    this.art = art;
    if (fade) this.retire(old);
    else old?.el.remove();
    if (shown.kind === "rest") {
      this.stretch(this.restHeight());
      this.placePool(art, this.m.poolX, this.poolRest());
    } else {
      const R = rng(hash(shown.id));
      const plan = this.build(shown.phrase, R);
      this.setHeight(plan.hug);
      const top = this.m.marginV;
      this.placePool(art, this.m.poolX, top + plan.blockH / 2);
      this.restPool(art, shown.paint, hash(shown.paint) % 97);
      this.dabCanvas(art, shown.paint, rng(hash(`dab${shown.id}`)));
      this.paintPlan(art, plan, top, R, shown.paint, { instant: true });
    }
    if (fade) this.run(art.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: EASE_OUT, fill: "backwards" }));
  }

  /**
   * The press. A dab of the chosen paint lands in the pool and spreads while
   * the reply is on its way; any last painting dries away. With a
   * `decoy`, a thin dry brush starts an unseen phrase near the top and a quick
   * strike crosses it out: a near-miss before the real phrase.
   */
  begin(paint: PaintKey, decoy: string | null) {
    if (this.dead || this.busy) return;
    const waiting = this.shown.kind === "rest" && this.shown.paint === paint ? this.art : null;
    this.halt();
    this.busy = true;
    this.paint = paint;
    this.spinAt = performance.now();
    // From here the sheet keeps the height it has, unless a phrase needs more.
    this.setHeight(this.h || this.restHeight());
    let art = waiting;
    if (!art) {
      this.retire(this.art);
      art = this.newArt();
      this.art = art;
      this.placePool(art, this.m.poolX, this.poolRest());
    }
    this.shown = { kind: "none" };
    const S = this.m.poolSize;
    const R = rng(hash(`dab${paint}${Math.round(this.spinAt)}`));
    const dab = this.dabCanvas(art, paint, R);
    // The site's landing: soft at first, then sharp, blooming from the middle.
    this.run(dab.animate([{ opacity: 0, filter: "blur(5px)" }, { opacity: 1, filter: "blur(0px)" }], { duration: 240, easing: EASE_OUT, fill: "both" }));
    this.run(dab.animate([{ transform: "scale(0.34) rotate(-14deg)" }, { transform: "scale(1) rotate(0deg)" }], { duration: 360, easing: this.spring, fill: "both" }));
    // Satellite drops creep out as it pools.
    for (let i = 0; i < 2; i++) {
      const r = S * (i ? 0.055 : 0.08);
      const [canvas, g] = makeCanvas(r * 3, r * 3, this.dpr);
      blob(g, r * 1.5, r * 1.5, r, R, PAINTS[paint].paint, { rim: false, lobes: 0.1 });
      // One creeps up and out, one down: never back towards the sheet's edge.
      const angle = (i ? -0.9 : 1.95) + (R() - 0.5) * 0.6;
      const near = S * 0.42;
      const far = S * (0.54 + R() * 0.08);
      canvas.style.left = `${-r * 1.5}px`;
      canvas.style.top = `${-r * 1.5}px`;
      art.group.append(canvas);
      const at = (d: number, scale: number) => `translate(${Math.cos(angle) * d}px, ${Math.sin(angle) * d}px) scale(${scale})`;
      this.run(canvas.animate([
        { transform: at(near, 0.2), opacity: 0 },
        { transform: at(near, 1), opacity: 1, offset: 0.35 },
        { transform: at(far, 1), opacity: 1 },
      ], { duration: 760, delay: 200, easing: "cubic-bezier(.3,.6,.3,1)", fill: "both" }));
    }
    // It swells as wet paint spreads, then holds, however long the reply takes.
    art.swell = this.run(art.group.animate([{ transform: "scale(1)" }, { transform: "scale(1.12)" }], { duration: 500, delay: 360, easing: EASE_OUT, fill: "both" }));
    if (decoy && this.fontsReady) {
      try {
        this.nearMiss(art, decoy, paint);
      } catch {
        this.decoy = null;
      }
    }
  }

  /** Where a pointer is on the sheet. */
  private place(event: PointerEvent): [number, number, number] {
    const box = this.root.getBoundingClientRect();
    return [event.clientX - box.left, event.clientY - box.top, event.timeStamp];
  }

  private readonly touch = (event: PointerEvent) => {
    // A second finger is zooming the page: the first was never going to paint.
    if (!event.isPrimary) this.maybe = null;
    if (this.dead || !event.isPrimary || event.button !== 0) return;
    const [x, y, t] = this.place(event);
    // A painted phrase acts again when it is touched.
    if (this.shown.kind === "show" && this.onHand) this.act();
    if (this.hand) {
      this.take(event, x, y, t);
      return;
    }
    if (this.busy || this.shown.kind !== "rest" || !this.onHand || !this.fontsReady) return;
    // A finger may be about to scroll the page: it paints once it moves across, or taps.
    if (event.pointerType === "mouse") this.start(event, x, y, t);
    else this.maybe = { id: event.pointerId, x, y, t };
  };

  private readonly drag = (event: PointerEvent) => {
    const { maybe, hand } = this;
    if (maybe && event.pointerId === maybe.id) {
      const [x, y] = this.place(event);
      const across = Math.abs(x - maybe.x);
      if (across < 6 || across < Math.abs(y - maybe.y)) return;
      this.start(event, maybe.x, maybe.y, maybe.t);
    } else if (!hand || hand.pointer !== event.pointerId) return;
    const events = event.getCoalescedEvents?.() ?? [];
    for (const each of events.length ? events : [event]) this.hand?.brush.move(...this.place(each));
    this.unveil();
    this.found(false);
  };

  private readonly lift = (event: PointerEvent) => {
    const { maybe } = this;
    this.maybe = null;
    if (maybe && event.pointerId === maybe.id && event.type === "pointerup") {
      const [x, y] = this.place(event);
      if (Math.hypot(x - maybe.x, y - maybe.y) < 10) this.start(event, maybe.x, maybe.y, maybe.t);
    }
    const { hand } = this;
    if (!hand || hand.pointer !== event.pointerId) return;
    hand.pointer = null;
    const tapped = hand.brush.travelled < 6;
    hand.brush.up();
    this.unveil();
    this.found(true);
    // A tap asks for the whole thing; a hand that stops part way is finished for them after a moment.
    window.clearTimeout(this.idle);
    if (tapped) this.finishHand();
    else this.idle = window.setTimeout(() => this.finishHand(), 2600);
  };

  /** The first touch: a fresh sheet of paint in this student's colour, and the phrase is asked for. */
  private start(event: PointerEvent, x: number, y: number, t: number) {
    this.maybe = null;
    this.halt();
    this.busy = true;
    this.spinAt = performance.now();
    this.setHeight(this.h || this.restHeight());
    this.shown = { kind: "none" };
    this.art?.el.remove();
    const art = this.newArt();
    this.art = art;
    const { paint: colour, shade, streaks } = PAINTS[this.paint];
    const width = clamp(this.m.w * 0.2, 58, 128);
    const [canvas, g] = makeCanvas(this.m.w, this.h, this.dpr);
    art.hand.append(canvas);
    let finish = () => {};
    const enough = new Promise<void>((resolve) => { finish = resolve; });
    const brush = new HandBrush(g, width, colour, shade, streaks, rng(hash(`hand${Math.round(this.spinAt)}`)), (px, py) => this.passed(px, py), this.dpr);
    art.hand.append(brush.tip);
    this.hand = { canvas, g, brush, width, pointer: null, marks: [], veil: null, enough, finish };
    this.take(event, x, y, t);
    this.onHand?.(this.paint);
  }

  private take(event: PointerEvent, x: number, y: number, t: number) {
    const { hand } = this;
    if (!hand) return;
    window.clearTimeout(this.idle);
    hand.pointer = event.pointerId;
    try {
      this.root.setPointerCapture(event.pointerId);
    } catch {
      // A pointer already lifted cannot be held; its dab stays.
    }
    hand.brush.down(x, y, t);
    this.unveil();
  }

  private passed(x: number, y: number) {
    const { hand } = this;
    if (!hand) return;
    const reach = (hand.width * 0.46) ** 2;
    for (const mark of hand.marks) if (!mark.hit && (mark.x - x) ** 2 + (mark.y - y) ** 2 < reach) mark.hit = true;
  }

  /** Enough of the phrase is out: most of it, or half once the brush is lifted. The brush does the rest. */
  private found(lifted: boolean) {
    const { hand } = this;
    if (!hand || !hand.marks.length) return;
    const share = hand.marks.filter((mark) => mark.hit).length / hand.marks.length;
    if (share >= (lifted ? 0.5 : 0.82)) this.finishHand();
  }

  private dropHand() {
    window.clearTimeout(this.idle);
    // A stroke still under their hand is lifted off, never cut.
    if (this.hand && this.hand.pointer !== null) this.hand.brush.up();
    this.hand?.finish();
    this.hand = null;
    this.maybe = null;
  }

  /** The brush takes over from the student's hand, as soon as the phrase is known. */
  finishHand() {
    if (!this.hand) return;
    this.hand.finish();
    this.onFound?.();
  }

  /**
   * The phrase in wax, laid over the student's paint exactly where the brush
   * will paint it. In the paper's own cream it cannot be seen until there is
   * paint round it; ink letters are drawn only through the paint.
   */
  private wax(hand: Hand, art: Art, plan: Plan, y: number) {
    const ink = PAINTS[this.paint].letters;
    const [sheet, g] = makeCanvas(this.m.w, this.h, this.dpr);
    const R = rng(hash(`wax${plan.fs}`));
    for (const s of plan.specs) {
      const line = paintLetters(s.text, this.family, plan.fs, plan.T, ink, R, this.dpr, ink, s.base);
      g.save();
      const cx = (s.x0 + s.x1) / 2;
      const cy = y + s.at;
      g.translate(cx, cy);
      g.rotate((s.rot * Math.PI) / 180);
      g.drawImage(line.canvas, s.textX + line.offset - cx, -plan.T / 2, line.w, plan.T);
      g.restore();
      // A mark every half letter or so, along the middle of the letters.
      const count = Math.max(2, Math.round(s.w / (plan.fs * 0.5)));
      for (let i = 0; i <= count; i++) hand.marks.push({ x: s.textX + (s.w * i) / count, y: cy + s.base - plan.T / 2 - plan.fs * 0.3, hit: false });
    }
    if (ink === PAPER) art.hand.append(sheet);
    else {
      const [view, gv] = makeCanvas(this.m.w, this.h, this.dpr);
      gv.setTransform(1, 0, 0, 1, 0, 0);
      art.hand.append(view);
      hand.veil = { letters: sheet, view: gv, frame: 0 };
      this.unveil();
    }
    // What was painted while the phrase was on its way counts too.
    const { data, width } = hand.g.getImageData(0, 0, hand.canvas.width, hand.canvas.height);
    for (const mark of hand.marks) if ((data[(Math.round(mark.y * this.dpr) * width + Math.round(mark.x * this.dpr)) * 4 + 3] ?? 0) > 120) mark.hit = true;
  }

  private unveil() {
    const veil = this.hand?.veil;
    const canvas = this.hand?.canvas;
    if (!veil || !canvas || veil.frame) return;
    veil.frame = requestAnimationFrame(() => {
      veil.frame = 0;
      const { view, letters } = veil;
      view.globalCompositeOperation = "source-over";
      view.clearRect(0, 0, letters.width, letters.height);
      view.drawImage(letters, 0, 0);
      view.globalCompositeOperation = "destination-in";
      view.drawImage(canvas, 0, 0);
    });
  }

  /** The sheet has grown for a long phrase: the student's paint keeps its place on it. */
  private stretchHand(hand: Hand) {
    const { canvas, g } = hand;
    const height = Math.ceil(this.h * this.dpr);
    if (canvas.height >= height) return;
    const [copy, gc] = makeCanvas(this.m.w, this.h, this.dpr);
    gc.setTransform(1, 0, 0, 1, 0, 0);
    gc.drawImage(canvas, 0, 0);
    canvas.height = height;
    canvas.style.height = `${this.h}px`;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(copy, 0, 0);
    g.scale(this.dpr, this.dpr);
  }

  private nearMiss(art: Art, fragment: string, paint: PaintKey) {
    const m = this.m;
    const R = rng(hash(`${fragment}${Math.round(this.spinAt)}`));
    const fs = m.decoyFs;
    const B = Math.round(fs * 1.5);
    const T = Math.round(B * 1.3);
    // A thin wash in a colour the real paint stands out against, so its strike reads.
    const { decoy: wash, strike: strikeColour, shade, strikeWeight } = PAINTS[paint];
    const letters = paintLetters(fragment, this.family, fs, T, wash, R, this.dpr);
    const textX = m.padL + 2;
    const textW = letters.w + letters.offset;
    const x0 = textX - 12;
    const Lb = Math.round(textX + textW + 10 - x0);
    const tl = Math.round(B * 1.7);
    const top = 9;
    const stroke = paintStroke(Lb + tl, T, B, Lb, wash, R, this.dpr, { dry: true });
    const line = div("paint-sheet__line");
    Object.assign(line.style, { top: `${top}px`, height: `${T}px`, transform: `rotate(${(R() - 0.5) * 1.6}deg)`, transformOrigin: `${x0 + Lb / 2}px 50%` });
    art.decoy.append(line);
    const end = edge(Lb + BODY_RUN - B * 0.4, T, B * 0.4, B * 0.62, true, R);
    const body = this.slice(stroke, 0, Lb + BODY_RUN, T, end);
    const tail = this.tail(stroke, Lb + tl, T, end);
    tail.style.left = `${x0 + Number(tail.dataset.from)}px`;
    letters.canvas.style.left = `${textX + letters.offset - x0}px`;
    // A dry brush's ragged front leads the wash and the wax letters it uncovers.
    const front = edge(Lb + BODY_RUN, T, B * 0.5, B * 0.62, this.shaped, R);
    const [w1, i1, travel] = this.wipe(line, x0, Lb + BODY_RUN, T, [body], front);
    const [w2, i2] = this.wipe(line, x0, Lb + BODY_RUN, T, [letters.canvas], front);
    line.prepend(tail);
    this.sweep([[w1, i1], [w2, i2]], travel, front, { duration: DECOY_STROKE, delay: DECOY_AT, easing: STROKE_EASE, fill: "both" });
    this.run(tail.animate([{ transform: "scaleX(0.12)", opacity: 0 }, { transform: "scaleX(1)", opacity: 1 }], { duration: 220, delay: DECOY_AT + DECOY_STROKE - 60, easing: "cubic-bezier(.2,.75,.3,1)", fill: "both" }));

    // The quick strike through the middle of the letters: not this one.
    const Bs = Math.max(4, Math.round(B * strikeWeight));
    const Ts = Math.round(Bs * 3.4);
    const sx0 = textX - 10;
    const Lbs = Math.round(textW + 18);
    const tls = Math.round(Bs * 4);
    const strike = paintStroke(Lbs + tls, Ts, Bs, Lbs, strikeColour, R, this.dpr, { flick: -0.5, shade });
    const strikeLine = div("paint-sheet__line");
    Object.assign(strikeLine.style, { top: `${top + T / 2 - Ts / 2 + fs * 0.1}px`, height: `${Ts}px`, transform: `rotate(${-2 - R() * 2}deg)`, transformOrigin: `${sx0 + Lbs / 2}px 50%` });
    art.decoy.append(strikeLine);
    const strikeFront = edge(Lbs + tls, Ts, Bs * 1.1, Bs * 0.85, this.shaped);
    const [ws, is, struck] = this.wipe(strikeLine, sx0, Lbs + tls, Ts, [strike], strikeFront);
    this.sweep([[ws, is]], struck, strikeFront, { duration: STRIKE, delay: STRIKE_AT, easing: "cubic-bezier(.3,.1,.2,1)", fill: "both" }, 40);
    this.decoy = { fragment, until: this.spinAt + STRIKE_AT + STRIKE, el: art.decoy };
  }

  /** The crossed-out start dries away, once (after `delay`), and never comes back. */
  private fadeDecoy(duration: number, delay = 0) {
    const decoy = this.decoy;
    if (!decoy || this.dead) return;
    this.decoy = null;
    try {
      decoy.el.animate([{ opacity: 1 }, { opacity: 0 }], { duration, delay, easing: EASE_OUT, fill: "forwards" });
    } catch {
      decoy.el.style.opacity = "0";
    }
  }

  /**
   * A part of a painted stroke, copied onto its own canvas. With `end`, the
   * part ends in that rounded (or ragged) shape rather than a straight cut, so
   * it never shows one while the dry brush that covers it is still to come.
   */
  private slice(source: HTMLCanvasElement, from: number, width: number, T: number, end?: Edge) {
    const [canvas, g] = makeCanvas(width, T, this.dpr);
    g.drawImage(source, from * this.dpr, 0, width * this.dpr, T * this.dpr, 0, 0, width, T);
    if (end) {
      g.globalCompositeOperation = "destination-in";
      g.fill(new Path2D(end.shape));
      g.globalCompositeOperation = "source-over";
    }
    return canvas;
  }

  /**
   * The dry brush dragging out of a body that ends in `end`: the stroke (`L`
   * long) from under that end onwards. Its own start follows the end's curve
   * just inside it, and it lies beneath the body, so no cut of its own ever
   * shows and nothing of the stroke is missing where the two meet. Where it
   * starts, in the stroke, is in `dataset.from`.
   */
  private tail(source: HTMLCanvasElement, L: number, T: number, end: Edge) {
    // Far enough inside that the two soft edges never meet, which would leave a faint line of paper.
    const inside = 3;
    const from = Math.max(0, Math.floor(end.base - inside - 2));
    const [canvas, g] = makeCanvas(L - from, T, this.dpr);
    g.drawImage(source, from * this.dpr, 0, (L - from) * this.dpr, T * this.dpr, 0, 0, L - from, T);
    g.globalCompositeOperation = "destination-out";
    g.translate(-from - inside, 0);
    g.fill(new Path2D(end.shape));
    canvas.className = "paint-sheet__tail";
    canvas.dataset.from = String(from);
    return canvas;
  }

  /**
   * A window that slides open with its content held still: the stroke being
   * laid down. The wipe moves and carries the window, whose leading edge is
   * shaped (`front`) and runs past the content's end; anything riding that
   * edge (the wet bead) goes in the wipe beside the window, unclipped.
   * Returns the wipe, its content and how far it travels.
   */
  private wipe(line: HTMLElement, left: number, width: number, T: number, content: HTMLElement[], front: Edge): [HTMLDivElement, HTMLDivElement, number] {
    const span = width + front.depth;
    const wipe = div("paint-sheet__wipe");
    Object.assign(wipe.style, { left: `${left}px`, width: `${span}px`, height: `${T}px` });
    const view = div("paint-sheet__window");
    if (front.path) view.style.clipPath = front.path;
    const inner = div("paint-sheet__wipe-inner");
    inner.append(...content);
    view.append(inner);
    wipe.append(view);
    line.append(wipe);
    return [wipe, inner, span + 3];
  }

  /**
   * Lays a stroke down. The brush touches down: its blunt start and rounded
   * (or ragged) front show at once, fading in as it meets the paper, never a
   * sliver with a straight side; then each wipe slides open to the stroke's
   * end, the front leading.
   */
  private sweep(wipes: [HTMLElement, HTMLElement][], travel: number, front: Edge, options: KeyframeAnimationOptions, touch = 70) {
    const from = travel - front.depth - 3;
    for (const [wipe, inner] of wipes) {
      // Its own layer only while it moves: a finished painting holds none.
      wipe.style.willChange = "transform, opacity";
      inner.style.willChange = "transform";
      const slide = this.run(wipe.animate([{ transform: `translateX(${-from}px)` }, { transform: "translateX(0px)" }], options));
      this.run(inner.animate([{ transform: `translateX(${from}px)` }, { transform: "translateX(0px)" }], options));
      if (front.depth) this.run(wipe.animate([{ opacity: 0 }, { opacity: 1 }], { duration: touch, delay: options.delay, easing: EASE_OUT, fill: "backwards" }));
      const settled = () => {
        wipe.style.willChange = "";
        inner.style.willChange = "";
      };
      slide.finished.then(settled, settled);
    }
  }

  /**
   * The phrase, laid out round its own letters: each line's stroke is wide
   * enough to hold its letters with room to spare, the first and last with
   * generous room above and below, and the strokes overlap so the block is
   * all paint. Every body runs past the longest line before its dry brush
   * begins, and every line starts well clear of the blunt start.
   */
  private build(phrase: string, R: Rand): Plan {
    const m = this.m;
    const { fs, lines } = layoutPhrase(phrase, m, this.family);
    const n = lines.length;
    let lead = LEAD * fs;
    for (let i = 1; i < n; i++) lead = Math.max(lead, lines[i - 1].desc + lines[i].asc - fs * 0.05);
    // What must be solid round each line, measured from the first baseline.
    const need = lines.map((line, i) => ({
      lo: i * lead - line.asc - fs * (i === 0 ? PAD_V : PAD_IN),
      hi: i * lead + line.desc + fs * (i === n - 1 ? PAD_V : PAD_IN),
    }));
    const centres = need.map(({ lo, hi }) => (lo + hi) / 2);
    let S = Math.max(...need.map(({ lo, hi }) => hi - lo));
    for (let i = 1; i < n; i++) S = Math.max(S, centres[i] - centres[i - 1] + OVERLAP * fs);
    S = Math.ceil(S);
    const B = Math.round(S / SOLID);
    const T = Math.ceil(B * 1.34);
    // The painted block, from the top of the first stroke to the foot of the last.
    const reach = B * 0.54;
    const first = centres[0] - reach;
    const blockH = Math.ceil(centres[n - 1] - centres[0] + 2 * reach);
    const textX = m.textX(fs);
    const longest = Math.max(...lines.map((line) => line.w));
    const solidEnd = textX + longest + fs * MARGIN_R * 0.7;
    const specs = lines.map((line, i): Spec => {
      const x = textX + (R() - 0.5) * 3;
      // The blunt start stays on the paper, clear of its edge.
      const x0 = Math.max(4, x - B * BLUNT - fs * PAD_H - R() * B * 0.05);
      // Every body runs past the longest line before it starts to run dry.
      const bodyEnd = textX + longest + fs * (MARGIN_R + R() * 0.3);
      const tl = Math.max(B * 0.28, Math.min(B * (TAIL + 0.08 + R() * 0.26), m.w - m.padR - bodyEnd));
      const rot = (0.3 + R() * 0.7) * (i % 2 ? -1 : 1) * (R() < 0.5 ? 1 : -1);
      const at = centres[i] - first;
      const solid = { from: x - fs * PAD_H - x0, to: solidEnd - x0, top: T / 2 - S / 2, bottom: T / 2 + S / 2 };
      return { ...line, i, textX: x, tl, x0, x1: bodyEnd + tl, rot, at, top: 0, base: T / 2 + i * lead - centres[i], solid };
    });
    return { fs, n, B, T, specs, blockH, hug: blockH + 2 * m.marginV, lastFlick: R() < 0.5 ? -1 : 1 };
  }

  /**
   * The strokes, in reading order, each brushing its line of the phrase
   * through the paint, the block's top at `y`; then the flick off the last
   * one. Returns when, from now, the last stroke is down.
   */
  private paintPlan(art: Art, plan: Plan, y: number, R: Rand, paint: PaintKey, { instant = false, delay = 0, tempo = 1 }) {
    const { B, T } = plan;
    const { paint: colour, letters: ink, shade, streaks } = PAINTS[paint];
    const durations = durationsFor(plan.n);
    const gap = gapFor(plan.n);
    let t = delay;
    const ends: { s: Spec; bodyLeft: number; Lb: number }[] = [];
    this.lines = [];
    for (const s of plan.specs) {
      s.top = y + s.at - T / 2;
      const L = s.x1 - s.x0;
      const Lb = L - s.tl;
      const last = s.i === plan.n - 1;
      const stroke = paintStroke(L, T, B, Lb, colour, R, this.dpr, { flick: last ? plan.lastFlick * 0.6 : 0, shade, streaks, solid: s.solid });
      const bodyLeft = s.x0;
      const end = edge(Lb + BODY_RUN - B * 0.3, T, B * 0.3, B * 0.62, true);
      const body = this.slice(stroke, 0, Lb + BODY_RUN, T, end);
      const tail = this.tail(stroke, L, T, end);
      const letters = paintLetters(s.text, this.family, plan.fs, T, colour, R, this.dpr, ink, s.base);
      const line = (layer: HTMLElement, under = false) => {
        const element = div("paint-sheet__line");
        Object.assign(element.style, { top: `${s.top}px`, height: `${T}px`, transform: `rotate(${s.rot}deg)`, transformOrigin: `${(s.x0 + s.x1) / 2}px 50%` });
        if (under) layer.prepend(element);
        else layer.append(element);
        return element;
      };
      const strokeLine = line(art.strokes);
      // Each line's letters go under the lines above, so its wet bead never covers their letters.
      const letterLine = line(art.letters, true);
      letters.canvas.style.left = `${s.textX + letters.offset - bodyLeft}px`;
      this.lines.push({ s, holder: letterLine, canvas: letters.canvas, offset: letters.offset });
      this.fs = plan.fs;
      // A rounded wet front leads the paint, never a straight cut; the letters
      // come out from under the bead just behind it, never ahead of it.
      const front = edge(Lb + BODY_RUN, T, B * 0.42, B * 0.62, this.shaped);
      const behind = edge(Lb + BODY_RUN, T, B * 0.42, B * 0.62, this.shaped, null, B * 0.12);
      const [w1, i1, travel] = this.wipe(strokeLine, bodyLeft, Lb + BODY_RUN, T, [body], front);
      const [w2, i2] = this.wipe(letterLine, bodyLeft, Lb + BODY_RUN, T, [letters.canvas], behind);
      tail.style.left = `${s.x0 + Number(tail.dataset.from)}px`;
      strokeLine.prepend(tail);
      ends.push({ s, bodyLeft, Lb });
      if (instant) {
        tail.style.opacity = "1";
        continue;
      }
      // The wet bead rides on the letters' wipe, its front at the window's, so
      // the two can never part, whichever thread draws them.
      // Its rim is as strong as the paint's streaks: faint on a light paint, so it never reads as a letter.
      // The bead draws from its own numbers, so the painting watched and the one redrawn later (a return, a resize) match.
      const bead = paintBead(B, colour, rng(hash(`bead${s.text}${s.i}`)), 1, this.dpr, shade, 0.5 * streaks);
      bead.canvas.className = "paint-sheet__bead";
      Object.assign(bead.canvas.style, { left: `${travel - 3 - bead.bw}px`, top: `${(T - bead.bh) / 2}px`, transformOrigin: "100% 50%" });
      w2.append(bead.canvas);
      const duration = (durations[s.i] ?? 320) * tempo * this.m.tempo;
      const start = t;
      // Each stroke draws its paint from the pool, which gives a little as it does.
      if (art.dab) this.run(art.dab.animate([{ transform: "scale(1)" }, { transform: "scale(0.93) translateX(2px)", offset: 0.3 }, { transform: "scale(1)" }], { duration: 420, delay: start, easing: "ease-out" }));
      const options: KeyframeAnimationOptions = { duration, delay: start, easing: STROKE_EASE, fill: "both" };
      this.sweep([[w1, i1], [w2, i2]], travel, front, options);
      // It swells as the brush meets the paper, an oval at the touchdown, and holds over the body's end.
      const at = (p: number, scale: number, opacity: number): Keyframe => ({ offset: p, transform: `scale(${scale})`, opacity });
      this.run(bead.canvas.animate([at(0, 0.88, 0), at(0.05, 0.94, 1), at(0.14, 1, 1), at(1, 1, 1)], options));
      // The brush lifts: the bead soaks back into the body it ends (it never
      // floats off as a pale disc), and the dry bristles drag out beside it.
      const lift = { dx: -bead.bw * 0.3, dy: last ? -4 * plan.lastFlick : 0, scale: 0.55, d: 180 };
      this.run(bead.canvas.animate([
        { transform: "scale(1)", opacity: 1 },
        { transform: `translate(${lift.dx * 0.4}px, ${lift.dy * 0.4}px) scale(${(1 + lift.scale) / 2})`, opacity: 0.5, offset: 0.4 },
        { transform: `translate(${lift.dx}px, ${lift.dy}px) scale(${lift.scale})`, opacity: 0 },
      ], { duration: lift.d, delay: start + duration + 60, easing: "ease-out", fill: "forwards" }));
      this.run(tail.animate([{ transform: "scaleX(0.12)", opacity: 0 }, { transform: "scaleX(1)", opacity: 1 }], { duration: 190, delay: start + duration - 30, easing: "cubic-bezier(.2,.75,.3,1)", fill: "both" }));
      t = start + duration + gap;
    }
    const strokesEnd = instant ? 0 : t - gap;

    // The pool feeds the strokes, and gives back what it swelled by.
    if (!instant && art.swell) {
      const swell = art.swell;
      swell.pause();
      const current = getComputedStyle(art.group).transform;
      swell.cancel();
      art.swell = null;
      this.run(art.group.animate([{ transform: current === "none" ? "scale(1)" : current }, { transform: "scale(1)" }], { duration: Math.max(300, strokesEnd - delay), delay, easing: "ease-in-out", fill: "both" }));
    }

    // The flick off the last stroke throws a few drops across the sheet.
    const lastEnd = ends[ends.length - 1];
    const fx = lastEnd.bodyLeft + lastEnd.Lb + lastEnd.s.tl * 0.6;
    const fy = lastEnd.s.top + T / 2;
    this.drops(plan, y, fx, fy, paint, R).forEach((drop, k) => {
      const [canvas, g] = makeCanvas(drop.r * 3, drop.r * 3, this.dpr);
      blob(g, drop.r * 1.5, drop.r * 1.5, drop.r, R, drop.colour, { rim: drop.r > 4, lobes: 0.12 });
      canvas.className = "paint-sheet__drop";
      const place = `translate(${drop.x - drop.r * 1.5}px, ${drop.y - drop.r * 1.5}px)`;
      canvas.style.transform = place;
      art.spatter.append(canvas);
      if (instant) {
        canvas.style.opacity = "1";
        return;
      }
      const at = strokesEnd + 30 + k * 45;
      this.run(canvas.animate([{ opacity: 0, filter: "blur(3px)" }, { opacity: 1, filter: "blur(0px)" }], { duration: 220, delay: at, easing: EASE_OUT, fill: "both" }));
      this.run(canvas.animate([{ transform: `${place} scale(0.3) rotate(${drop.turn}deg)` }, { transform: `${place} scale(1) rotate(0deg)` }], { duration: 360, delay: at, easing: this.spring, fill: "both" }));
    });
    return strokesEnd;
  }

  /** Drops off the brush, kept within the margin round the block so they stay when the sheet settles. */
  private drops(plan: Plan, y: number, fx: number, fy: number, paint: PaintKey, R: Rand) {
    const m = this.m;
    const out: { x: number; y: number; r: number; colour: string; turn: number }[] = [];
    const big = m.wide ? 1.25 : 1;
    const up = plan.lastFlick < 0;
    const thrown = 3 + (R() < 0.5 ? 1 : 0);
    const colours = PAINTS[paint];
    // Thrown ahead of the flick in a loose fan, then two that landed further off.
    for (let k = 0, tries = 0; k < thrown && tries < 40; tries++) {
      const d = (12 + Math.pow(R(), 0.8) * 58) * big;
      const a = (up ? -0.45 : 0.25) + (R() - 0.5) * 1.6;
      const drop = { x: fx + Math.cos(a) * d, y: fy + Math.sin(a) * d, r: (1.8 + R() * 4.2 * (1 - d / (90 * big))) * big, colour: colours.paint, turn: (R() - 0.5) * 40 };
      if (out.some((o) => Math.hypot(o.x - drop.x, o.y - drop.y) < (o.r + drop.r) * 2.6)) continue;
      out.push(drop);
      k++;
    }
    const top = y + plan.B * 0.1;
    const bottom = y + plan.blockH - plan.B * 0.1;
    out.push({ x: m.w * (0.55 + R() * 0.3), y: top - 10 - R() * 6, r: 3 * big, colour: colours.paint, turn: 20 });
    out.push({ x: m.w * (0.28 + R() * 0.25), y: bottom + 8 + R() * 6, r: 2.4 * big, colour: R() < 0.6 ? colours.accent : colours.companion, turn: -20 });
    for (const drop of out) {
      // Every drop lands whole on the paper, never cut by its edge.
      const reach = drop.r * 1.3 + 3;
      drop.x = clamp(drop.x, reach, m.w - reach);
      drop.y = clamp(drop.y, y - m.marginV + reach, y + plan.blockH + m.marginV - reach);
    }
    return out;
  }

  /**
   * The reply is in: only now, with the phrase known, is anything that shows
   * it laid out and painted. Resolves once the brush has lifted off the last
   * line, so the reading can open (and the sheet `settle` round it).
   */
  async land(phrase: string, id: string) {
    if (this.dead) return;
    await this.ready;
    if (this.dead) return;
    const art = this.art;
    if (!this.busy || !art) {
      this.show(phrase, id, this.paint);
      return;
    }
    // The phone may have been turned while the reply was on its way.
    const m = this.measure();
    const R = rng(hash(id));
    const decoy = this.decoy;
    // A near-miss is left crossed out for a beat, then dries away as the brush
    // comes back to paint the real phrase in its place. One that is the start
    // of the real phrase was no near-miss after all: it dries away at once.
    const missed = decoy && !normal(phrase).startsWith(normal(decoy.fragment)) ? decoy : null;
    const plan = this.build(phrase, R);
    // Grow now if the phrase needs it; a smaller one is painted in the middle and settles later.
    const h = Math.max(this.h, plan.hug);
    const y = Math.max(m.marginV, Math.round((h - plan.blockH) / 2));
    const grows = h > this.h;
    if (h !== this.h) this.setHeight(h, true);
    const hand = this.hand;
    if (hand) {
      this.stretchHand(hand);
      this.wax(hand, art, plan, y);
      this.found(hand.pointer === null);
      await hand.enough;
      if (this.dead || this.art !== art) return;
      // From here the brush paints it whole, over what they have found.
      this.dropHand();
      await this.wait(this.paintPlan(art, plan, y, R, this.paint, { delay: 60, tempo: 0.8 }) + FLICK);
      if (this.dead) return;
      this.landed(phrase, id, plan, y);
      return;
    }
    this.movePool(art, y + plan.blockH / 2, grows ? 140 : 0);
    const now = performance.now();
    const start = Math.max(now + 40, this.spinAt + 420, missed ? missed.until + MISS_BEAT : decoy ? now + 170 : 0);
    if (decoy) this.fadeDecoy(missed ? MISS_FADE : 160, missed ? Math.max(0, start - 120 - now) : 0);
    const gaps = (plan.n - 1) * gapFor(plan.n);
    const spare = this.spinAt + BUDGET - FACTS_OPEN - FLICK - start - gaps;
    const tempo = clamp(spare / (durationsFor(plan.n).reduce((sum, value) => sum + value, 0) * m.tempo), 0.62, 1);
    const strokesEnd = this.paintPlan(art, plan, y, R, this.paint, { delay: start - now, tempo });
    await this.wait(strokesEnd + FLICK);
    if (this.dead) return;
    this.landed(phrase, id, plan, y);
  }

  private landed(phrase: string, id: string, plan: Plan, y: number) {
    this.busy = false;
    this.shown = { kind: "show", phrase, id, paint: this.paint };
    this.unsettled = { hug: plan.hug, up: y - this.m.marginV };
    this.act();
    this.resized();
  }

  /**
   * The words do what they say, once (word-acts.ts): each acting word is
   * lifted off its line as letters of its own, moves, and is laid back where
   * it was. Asked again while they are at it, they carry on.
   */
  act() {
    if (this.dead || this.busy || this.acting || !this.lines.length) return;
    try {
      const probe = document.createElement("canvas").getContext("2d");
      if (!probe) return;
      probe.font = `${this.fs}px ${this.family}`;
      const { letters: ink } = PAINTS[this.paint];
      const R = rng(Math.round(performance.now()));
      const words = this.lines.flatMap((line, at) => {
        let from = 0;
        return line.s.text.split(" ").map((text) => {
          const start = from;
          from += text.length + 1;
          return { line, at, text, x: probe.measureText(line.s.text.slice(0, start)).width };
        });
      });
      const parts = partsFor(words.map((word) => word.text));
      const cast: Part[] = parts.length ? parts : words.map((_, word) => ({ word, move: "ripple" }));
      const undo: (() => void)[] = [];
      /** In pieces that can move alone: letters the hand joins, or tucks together, stay together. */
      const pieces = (text: string) => [...text].reduce<string[]>((all, letter) => {
        const last = all[all.length - 1] ?? "";
        const apart = probe.measureText(last).width + probe.measureText(letter).width;
        const joined = last.endsWith(letter) || Math.abs(probe.measureText(last + letter).width - apart) > this.fs * 0.02;
        if (last && joined) all[all.length - 1] += letter;
        else all.push(letter);
        return all;
      }, []);
      const lift = (index: number, whole: boolean): Player => {
        const { line, text, x } = words[index];
        const { s, canvas, offset } = line;
        const word = div("paint-sheet__word");
        const w = probe.measureText(text).width;
        Object.assign(word.style, { left: `${s.textX + x}px`, width: `${w}px`, height: `${canvas.style.height}` });
        let before = "";
        const letters = (whole ? [text] : pieces(text)).map((piece) => {
          const drawn = paintLetters(piece, this.family, this.fs, parseFloat(canvas.style.height), ink, R, this.dpr, ink, s.base);
          drawn.canvas.style.left = `${probe.measureText(before).width + drawn.offset}px`;
          drawn.canvas.style.transformOrigin = `50% ${s.base}px`;
          before += piece;
          word.append(drawn.canvas);
          return drawn.canvas;
        });
        // Off the line it was on, to the last hair, and back on when it is done.
        const g = canvas.getContext("2d");
        const [kept, gk] = makeCanvas(canvas.width, canvas.height, 1);
        gk.drawImage(canvas, 0, 0);
        if (g) {
          g.globalCompositeOperation = "destination-out";
          g.fillStyle = g.strokeStyle = "#000";
          g.font = probe.font;
          g.lineWidth = 2.5;
          g.strokeText(text, x - offset, s.base);
          g.fillText(text, x - offset, s.base);
          g.globalCompositeOperation = "source-over";
          undo.push(() => {
            g.save();
            g.setTransform(1, 0, 0, 1, 0, 0);
            g.clearRect(0, 0, canvas.width, canvas.height);
            g.drawImage(kept, 0, 0);
            g.restore();
          });
        }
        line.holder.append(word);
        undo.push(() => line.holder.querySelectorAll(".paint-sheet__word, .paint-sheet__fleck").forEach((element) => element.remove()));
        return { word, letters, em: this.fs, w, base: s.base };
      };
      const stage: Stage = {
        R,
        run: (animation) => this.run(animation),
        fleck: (player, x, y, r) => {
          const [canvas, g] = makeCanvas(r * 3, r * 3, this.dpr);
          blob(g, r * 1.5, r * 1.5, r, R, ink, { rim: false, lobes: 0.12 });
          canvas.className = "paint-sheet__fleck";
          Object.assign(canvas.style, { left: `${player.word.offsetLeft + x - r * 1.5}px`, top: `${y - r * 1.5}px` });
          player.word.parentElement?.append(canvas);
          return canvas;
        },
      };
      const { art } = this;
      const played = cast.map((part) => ({ ...part, player: lift(part.word, !byLetter(part.move)), other: part.with === undefined ? undefined : lift(part.with, true) }));
      const over = Math.max(...played.map(({ move, player, other }, k) => perform(stage, move, player, k * (parts.length ? 380 : 90), other)));
      // Not again until they are laid back: a word lifted from a line already missing one would lose it for good.
      this.acting = true;
      void this.wait(over + 40).then(() => {
        this.acting = false;
        if (!this.dead && this.art === art) for (const back of undo.reverse()) back();
      });
    } catch {
      // The painting stands as it is; its words simply keep still.
    }
  }

  /** Paints `phrase` after `delay`, its sheet at its full height from the start so the card round it never moves. */
  play(phrase: string, id: string, paint: PaintKey, delay: number) {
    if (this.dead) return;
    if (!this.fontsReady) {
      this.show(phrase, id, paint);
      return;
    }
    this.halt();
    this.busy = true;
    this.shown = { kind: "show", phrase, id, paint };
    this.paint = paint;
    this.measure();
    const R = rng(hash(id));
    const plan = this.build(phrase, R);
    this.setHeight(plan.hug);
    this.art?.el.remove();
    const art = this.newArt();
    this.art = art;
    // A scrollbar that comes or goes as the card opens never shows them before their turn.
    void this.wait(this.paintPlan(art, plan, this.m.marginV, R, paint, { delay }) + FLICK).then(() => {
      if (this.dead || this.art !== art) return;
      this.busy = false;
      this.resized();
    });
  }

  /**
   * As the reading opens, the painted sheet closes round its phrase: the paint
   * landed where it stays, and only the sheet's foot rises, in step with the
   * reading, so the card never jumps. The final size is set at once, so the
   * card can measure where it is going; the returned function starts the
   * motion. A painting painted at once stays as it is.
   */
  settle(): (duration?: number) => void {
    const unsettled = this.unsettled;
    this.unsettled = null;
    if (this.dead || this.busy || !unsettled || !this.art) return () => {};
    const from = this.h;
    const shrinks = Math.abs(from - unsettled.hug) >= 1;
    if (shrinks) this.setHeight(unsettled.hug);
    const resized = Math.abs(this.root.clientWidth - this.m.w) >= 2;
    const { art } = this;
    // It was painted in the middle of a taller sheet: it rises as the sheet closes round it.
    if (unsettled.up) art.el.style.transform = `translateY(${-unsettled.up}px)`;
    return (duration = FACTS_OPEN) => {
      if (this.dead) return;
      const options: KeyframeAnimationOptions = { duration, easing: OPEN_EASE };
      if (unsettled.up) this.run(art.el.animate([{ transform: "translateY(0px)" }, { transform: `translateY(${-unsettled.up}px)` }], options));
      // The student's own strokes past the phrase dry away, so the sheet's new foot never cuts them.
      if (shrinks && art.hand.firstChild) this.run(art.hand.animate([{ opacity: 1 }, { opacity: 0 }], { duration: Math.min(duration, 320), easing: EASE_OUT, fill: "forwards" }));
      if (shrinks) {
        this.run(this.root.animate([{ height: `${from}px` }, { height: `${unsettled.hug}px` }], options));
      }
      // The sheet changed width while it was painting: lay the finished painting out again.
      if (resized) this.resized();
    };
  }

  /** The reply failed: the new paint dries back to nothing, and no pick is spent. */
  async stop() {
    const art = this.art;
    if (this.dead || !this.busy || !art) {
      this.busy = false;
      return;
    }
    this.dropHand();
    for (const animation of this.anims) animation.pause();
    this.retire(art, 520);
    this.art = null;
    await this.wait(300);
    this.busy = false;
    this.decoy = null;
  }
}
