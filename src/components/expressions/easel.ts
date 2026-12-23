import { hash } from "@/lib/expression-paint";
import { MOST, SHEET, type BrushSize, type IdiomPainting, type IdiomStroke, type PaintName } from "@/lib/idiom-painting";
import { HandBrush } from "./hand-brush";
import { rng } from "./paint-art";

/**
 * The six paints. Cream has the strongest dried edge, so it is seen on the
 * paper as well as over the others. Only the strokes are kept, so changing a
 * paint, a brush or how the brush lays it changes every painting kept so far.
 */
export const GOUACHE: Record<PaintName, { paint: string; shade: string; streaks: number }> = {
  navy: { paint: "#203E82", shade: "#000000", streaks: 1 },
  coral: { paint: "#EF5D3C", shade: "#7A1D0E", streaks: 0.9 },
  brick: { paint: "#B43A26", shade: "#000000", streaks: 1 },
  lilac: { paint: "#AAA4E6", shade: "#554F91", streaks: 0.55 },
  grape: { paint: "#554F91", shade: "#000000", streaks: 1 },
  cream: { paint: "#FBF4E5", shade: "#4A2A18", streaks: 1.5 },
};

/** The bristles are drawn for a brush about 40 px wide, so the brush paints at half the sheet's units. */
export const HALF = 2;
export const BRUSHES: Record<BrushSize, { width: number; load: number }> = { 1: { width: 10, load: 5 }, 2: { width: 38, load: 2 } };

/** Points are kept no closer than this, in sheet units, nor more often than the clock ticks, in milliseconds. */
const APART = 6;
const TICK = 16;
/** A finger trembles as it taps: until it has gone this far, its press is a dot. */
const TAP = 12;
/** The sheet is copied every so many strokes and the last few copies kept, so Undo has little to paint again. */
const COPY = { every: 10, most: 6 };

/**
 * One stroke going down, point by point: from under a finger, or from the
 * record of a painting. Both come through here and the brush is told only what
 * is recorded, never the real time, so a painting drawn again is the same paint.
 */
class Laying {
  readonly brush: HandBrush;
  private ticks = 0;

  constructor(g: CanvasRenderingContext2D, private readonly stroke: IdiomStroke, index: number) {
    const { colour, size, points: [x, y] } = stroke;
    const { paint, shade, streaks } = GOUACHE[colour];
    const { width, load } = BRUSHES[size];
    this.brush = new HandBrush(g, width, paint, shade, streaks, rng(hash(`${index} ${colour} ${size} ${x} ${y}`)), () => {}, HALF, load);
    this.brush.down(x / HALF, y / HALF, 0);
  }

  to(x: number, y: number) {
    this.brush.move(x / HALF, y / HALF, ++this.ticks * TICK);
  }

  /** The brush follows through past the last point, then lifts. */
  lift() {
    const [ax, ay, bx, by] = this.stroke.points.slice(-4);
    if (by !== undefined) this.to(2 * bx - ax, 2 * by - ay);
    this.brush.up();
  }
}

export function layStroke(g: CanvasRenderingContext2D, stroke: IdiomStroke, index: number) {
  const laying = new Laying(g, stroke, index);
  for (let i = 2; i < stroke.points.length; i += 2) laying.to(stroke.points[i], stroke.points[i + 1]);
  laying.lift();
}

/** A clean sheet: always this many pixels, so a painting is the same on every screen. */
export function cleanSheet(canvas: HTMLCanvasElement) {
  canvas.width = SHEET.width;
  canvas.height = SHEET.height;
  canvas.style.visibility = "";
  const g = canvas.getContext("2d");
  g?.scale(HALF, HALF);
  return g;
}

export const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Paints a kept painting, a few strokes a frame, so it never holds up the
 * page. Where motion is reduced, it is seen once it is finished.
 */
export async function hang(canvas: HTMLCanvasElement, { strokes }: IdiomPainting, signal: AbortSignal) {
  const g = cleanSheet(canvas);
  if (!g) return;
  if (still()) canvas.style.visibility = "hidden";
  try {
    let since = performance.now();
    for (const [index, stroke] of strokes.entries()) {
      layStroke(g, stroke, index);
      if (performance.now() - since < 12) continue;
      await new Promise(requestAnimationFrame);
      if (signal.aborted) return;
      since = performance.now();
    }
  } catch {
    // One that can't be painted is left as far as it got.
  }
  canvas.style.visibility = "";
}

let drying: Promise<void> = Promise.resolve();

/** A wall of them is hung one after another. */
export function hangInTurn(canvas: HTMLCanvasElement, painting: IdiomPainting, signal: AbortSignal) {
  drying = drying.then(() => signal.aborted ? undefined : hang(canvas, painting, signal));
}

const onSheet = (x: number, y: number) => x >= 0 && y >= 0 && x <= SHEET.width && y <= SHEET.height;

/** Where the way from a place on the sheet to one beyond it crosses its edge. */
function edge([x, y]: [number, number], [ox, oy]: [number, number]): [number, number] {
  const reach = (at: number, to: number, most: number) => to < 0 ? at / (at - to) : to > most ? (most - at) / (to - at) : 1;
  const u = Math.min(reach(x, ox, SHEET.width), reach(y, oy, SHEET.height));
  return [x + (ox - x) * u, y + (oy - y) * u];
}

/**
 * A sheet they are painting. What goes on it is painted from what goes in its
 * record, so the record is all there is to keep. The brush lifts at the
 * paper's edge and comes back down where it returns, and a stroke that is full
 * carries on as a new one.
 */
export class Easel {
  readonly strokes: IdiomStroke[] = [];
  /** How many strokes there were at each press, so Undo takes back all that one press painted. */
  private readonly presses: number[] = [];
  /** The sheet as it was with so many strokes on it. */
  private readonly copies: { strokes: number; sheet: HTMLCanvasElement }[] = [];
  private numbers = 0;
  private laying: Laying | null = null;
  private loaded: Pick<IdiomStroke, "colour" | "size"> | null = null;
  private at: [number, number] = [0, 0];
  private ticked = 0;

  constructor(private readonly g: CanvasRenderingContext2D, /** Where the wet front of the brush is shown, over the sheet. */ private readonly front: HTMLElement) {}

  /** It has no room for another stroke, which takes two places at the least. */
  get full() {
    return this.strokes.length >= MOST.strokes || this.numbers > MOST.numbers - 4;
  }

  down(x: number, y: number, t: number, loaded: Pick<IdiomStroke, "colour" | "size">) {
    this.up();
    this.presses.push(this.strokes.length);
    this.loaded = loaded;
    this.at = [x, y];
    if (onSheet(x, y)) this.dip(x, y, t);
  }

  move(x: number, y: number, t: number) {
    if (!this.loaded) return;
    const from = this.at;
    this.at = [x, y];
    if (onSheet(x, y)) {
      if (!this.laying && !onSheet(...from)) this.dip(...edge([x, y], from), t);
      this.lay(x, y, t);
    } else if (this.laying) {
      this.lay(...edge(from, [x, y]), t, true);
      this.lift();
    }
  }

  up() {
    this.lay(...this.at, this.ticked, true);
    this.lift();
    this.loaded = null;
    // A press that left no paint is nothing to undo.
    if (this.presses[this.presses.length - 1] === this.strokes.length) this.presses.pop();
  }

  /** Puts down strokes made before, each of which can be undone. */
  resume(strokes: IdiomStroke[]) {
    for (const stroke of strokes) {
      const index = this.strokes.length;
      this.presses.push(index);
      this.copy(index);
      this.strokes.push(stroke);
      this.numbers += stroke.points.length;
      layStroke(this.g, stroke, index);
    }
  }

  undo() {
    this.up();
    const before = this.presses.pop();
    if (before === undefined) return;
    this.strokes.length = before;
    this.numbers = this.strokes.reduce((sum, { points }) => sum + points.length, 0);
    while (this.copies.length && this.copies[this.copies.length - 1].strokes > before) this.copies.pop();
    const copy = this.copies[this.copies.length - 1];
    this.g.save();
    this.g.resetTransform();
    this.g.clearRect(0, 0, SHEET.width, SHEET.height);
    if (copy) this.g.drawImage(copy.sheet, 0, 0);
    this.g.restore();
    for (let index = copy?.strokes ?? 0; index < before; index++) {
      this.copy(index);
      layStroke(this.g, this.strokes[index], index);
    }
  }

  /** Copies the sheet as it is with this many strokes on it, before the next goes down. */
  private copy(strokes: number) {
    if (!strokes || strokes % COPY.every || this.copies[this.copies.length - 1]?.strokes === strokes) return;
    const sheet = (this.copies.length < COPY.most ? null : this.copies.shift())?.sheet ?? document.createElement("canvas");
    sheet.width = SHEET.width;
    sheet.height = SHEET.height;
    sheet.getContext("2d")?.drawImage(this.g.canvas, 0, 0);
    this.copies.push({ strokes, sheet });
  }

  private dip(x: number, y: number, t: number) {
    if (this.full || !this.loaded) return;
    this.copy(this.strokes.length);
    const stroke = { ...this.loaded, points: [Math.round(x), Math.round(y)] };
    this.strokes.push(stroke);
    this.numbers += 2;
    this.ticked = t;
    this.laying = new Laying(this.g, stroke, this.strokes.length - 1);
    this.front.replaceChildren(this.laying.brush.tip);
  }

  /** The next point of the stroke, if it is far enough on to keep. `last` keeps where it ends. */
  private lay(x: number, y: number, t: number, last = false) {
    if (!this.laying) return;
    const { points } = this.strokes[this.strokes.length - 1];
    const far = Math.hypot(x - points[points.length - 2], y - points[points.length - 1]);
    if (far < (points.length === 2 ? TAP : last ? 3 : APART) || (!last && far < 4 * APART && t - this.ticked < TICK)) return;
    this.ticked = t;
    points.push(Math.round(x), Math.round(y));
    this.numbers += 2;
    this.laying.to(points[points.length - 2], points[points.length - 1]);
    if (this.numbers < MOST.numbers && points.length < MOST.strokeNumbers) return;
    this.lift();
    this.dip(x, y, t);
  }

  private lift() {
    this.laying?.lift();
    this.laying = null;
  }
}

/** How long the brush takes over its part, in milliseconds, and how many places it could reach as it goes back to the pot. */
const BEGINS = 4200;
const POT = 9;

/** The brush begins a painting by itself, at the pace of a hand, until it has done its part or somebody takes it. */
export async function begin(easel: Easel, strokes: IdiomStroke[], taken: AbortSignal) {
  const places = strokes.reduce((sum, { points }) => sum + points.length / 2 + POT, 0);
  let since = performance.now();
  let clock = 0;
  let reach = 0;
  for (const { points, ...loaded } of strokes) {
    reach -= POT;
    for (let i = 0; i < points.length; i += 2) {
      while (reach < 1) {
        const now = await new Promise<number>(requestAnimationFrame);
        if (taken.aborted) return;
        // A tab left and come back to carries on where it was.
        reach += (Math.min(Math.max(now - since, 0), 50) * places) / BEGINS;
        since = now;
      }
      reach--;
      clock += TICK;
      if (i) easel.move(points[i], points[i + 1], clock);
      else easel.down(points[0], points[1], clock, loaded);
    }
    easel.up();
  }
}
