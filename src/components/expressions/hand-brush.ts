import { blob, mix, paintBead, type Rand } from "./paint-art";

/** How far apart the brush's cross-sections are laid, in px. */
const STEP = 2.5;
/** The brush's width is laid in this many bands, each running dry in its own time. */
const BANDS = 16;

type Section = { x: number; y: number; nx: number; ny: number; half: number };
type Hair = { v: number; width: number; colour: string; from: number; until: number };

/**
 * A loaded gouache brush under a finger or a mouse (22 December 2026, Dan:
 * "more beautiful and dynamic"). It lays the same paint as the painted strokes
 * (paint-art.ts): solid while it is wet, bristle streaks along the way it
 * travels, a darker dried rim, and paper showing through in streaks as it runs
 * dry. Lifting it drags its bristles out; touching down again is a new dip.
 * Everything is drawn once, straight onto the sheet's canvas, as it moves.
 */
export class HandBrush {
  private readonly bands: number[] = [];
  private hairs: Hair[] = [];
  private last: Section | null = null;
  private points: { x: number; y: number; t: number }[] = [];
  private angle = 0;
  private run = 0;
  private speed = 0;
  private front: ReturnType<typeof paintBead> | null = null;

  constructor(
    private readonly g: CanvasRenderingContext2D,
    private readonly width: number,
    private readonly colour: string,
    private readonly shade: string,
    private readonly streaks: number,
    private readonly R: Rand,
    /** Told every place the brush passes, so the sheet knows what is painted. */
    private readonly passed: (x: number, y: number) => void,
    private readonly dpr: number,
    /** How much paint it carries: a thin brush drawing a line needs more than its width would hold. */
    private readonly load = 1,
  ) {}

  /**
   * The wet front of the paint, riding with the brush, so it never ends in a
   * straight cut. Made when it is asked for, and by no chance of the brush's
   * own: a stroke painted again without it is the same stroke.
   */
  get tip() {
    if (!this.front) {
      this.front = paintBead(this.width * 0.93, this.colour, () => 0.5, 1, this.dpr, this.shade, 0.5 * this.streaks);
      const { canvas, bw, bh } = this.front;
      canvas.style.transformOrigin = `${bw * 0.6}px ${bh / 2}px`;
      canvas.style.opacity = "0";
    }
    return this.front.canvas;
  }

  /** How far it has gone since it touched down: next to nothing is a tap. */
  get travelled() {
    return this.run;
  }

  private wrap(angle: number) {
    return Math.atan2(Math.sin(angle), Math.cos(angle));
  }

  /** The brush meets the paper: a blunt, wobbling dab, loaded again. */
  down(x: number, y: number, t: number) {
    const { R, width } = this;
    this.bands.length = 0;
    // Its edges run dry before its middle, as a brush's do.
    for (let k = 0; k < BANDS; k++) {
      const v = Math.abs(((k + 0.5) / BANDS) * 2 - 1);
      this.bands.push(width * this.load * (13 - 5 * v * v) * (0.75 + R() * 0.6));
    }
    this.hairs = Array.from({ length: Math.round(width / 2.1) }, () => this.hair(0));
    this.points = [{ x, y, t }];
    this.last = null;
    this.run = 0;
    this.speed = 0;
    blob(this.g, x, y, width * 0.43, R, this.colour, { lobes: 0.1 });
    this.passed(x, y);
  }

  private hair(from: number): Hair {
    const { R } = this;
    const light = R() < 0.35;
    const v = (R() * 2 - 1) * 1.02;
    return {
      v,
      width: light ? 0.4 + R() * 0.6 : 0.5 + R() * 1.4,
      colour: light ? mix(this.colour, "#FBF4E5", 0.2, 0.05 + R() * 0.07) : mix(this.colour, this.shade, 0.3, (0.14 + R() * 0.24) * this.streaks),
      from: from + R() * 30,
      until: from + 30 + R() * 130,
    };
  }

  /** The brush follows the points as a smooth curve, never a row of corners. */
  move(x: number, y: number, t: number) {
    const { points } = this;
    const before = points[points.length - 1];
    if (!before || Math.hypot(x - before.x, y - before.y) < 1.5) return;
    points.push({ x, y, t });
    this.speed = this.speed * 0.7 + 0.3 * (Math.hypot(x - before.x, y - before.y) / Math.max(1, t - before.t));
    if (points.length > 3) points.shift();
    if (points.length === 2) {
      this.angle = Math.atan2(y - before.y, x - before.x);
      this.curve(before, before, { x: (before.x + x) / 2, y: (before.y + y) / 2 });
      return;
    }
    const [a, b, c] = points;
    this.curve({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, b, { x: (b.x + c.x) / 2, y: (b.y + c.y) / 2 });
  }

  private curve(from: { x: number; y: number }, by: { x: number; y: number }, to: { x: number; y: number }) {
    const length = Math.hypot(by.x - from.x, by.y - from.y) + Math.hypot(to.x - by.x, to.y - by.y);
    const steps = Math.max(1, Math.round(length / STEP));
    for (let i = 1; i <= steps; i++) {
      const u = i / steps;
      const w = 1 - u;
      this.lay(w * w * from.x + 2 * w * u * by.x + u * u * to.x, w * w * from.y + 2 * w * u * by.y + u * u * to.y);
    }
  }

  /** One short step: the brush's width swept from the last place to this one. */
  private lay(x: number, y: number) {
    const { g, width, last } = this;
    if (last) {
      const dx = x - last.x;
      const dy = y - last.y;
      const far = Math.hypot(dx, dy);
      if (far < 0.4) return;
      this.run += far;
      // The bristles trail round a turn rather than snapping to it.
      this.angle += this.wrap(Math.atan2(dy, dx) - this.angle) * Math.min(1, far / (width * 0.22));
    }
    // It widens as it presses down, and wavers a little, as a hand does.
    const press = 0.72 + 0.28 * Math.min(1, this.run / (width * 0.5));
    const half = (width / 2) * press * (1 + 0.03 * Math.sin(this.run / 37) + 0.02 * Math.sin(this.run / 11)) * (1 - Math.min(0.1, this.speed * 0.03));
    const now: Section = { x, y, nx: -Math.sin(this.angle), ny: Math.cos(this.angle), half };
    this.last = now;
    this.passed(x, y);
    if (!last) return;
    if (this.front) {
      const { canvas, bw, bh } = this.front;
      canvas.style.opacity = "1";
      canvas.style.transform = `translate(${x - bw * 0.6}px, ${y - bh / 2}px) rotate(${this.angle}rad) scale(${((half * 2) / width).toFixed(3)})`;
    }
    const at = (s: Section, v: number): [number, number] => [s.x + s.nx * s.half * v, s.y + s.ny * s.half * v];
    // The paint itself: every band still wet, and broken stretches of those running dry.
    g.fillStyle = this.colour;
    g.beginPath();
    let open: number | null = null;
    const patch = (from: number, to: number) => {
      const lap = 0.7;
      const back = { ...last, x: last.x - Math.cos(this.angle) * lap, y: last.y - Math.sin(this.angle) * lap };
      const corners = [at(back, from), at(now, from), at(now, to), at(back, to)];
      corners.forEach(([px, py], index) => (index ? g.lineTo(px, py) : g.moveTo(px, py)));
      g.closePath();
    };
    for (let k = 0; k < BANDS; k++) {
      const over = this.run / this.bands[k] - 1;
      const dry = over > 0 && Math.sin(this.run / (9 + (k % 5) * 3) + k * 2.4) * 0.5 + 0.5 < Math.min(0.97, 0.25 + over * 1.3);
      const v = (k / BANDS) * 2 - 1;
      if (!dry && open === null) open = v;
      if (dry && open !== null) {
        patch(open, v);
        open = null;
      }
    }
    if (open !== null) patch(open, 1);
    g.fill();
    // Bristles dragging more or less paint, in uneven runs, and a few stray hairs past the edge.
    g.lineCap = "round";
    for (let i = 0; i < this.hairs.length; i++) {
      const hair = this.hairs[i];
      if (this.run < hair.from) continue;
      if (this.run > hair.until) {
        this.hairs[i] = this.hair(this.run);
        continue;
      }
      g.strokeStyle = hair.colour;
      g.lineWidth = hair.width;
      g.beginPath();
      g.moveTo(...at(last, hair.v));
      g.lineTo(...at(now, hair.v));
      g.stroke();
    }
    // The rim gouache leaves as it dries.
    g.strokeStyle = mix(this.colour, this.shade, 0.3, 0.3);
    g.lineWidth = 1;
    for (const edge of [-0.985, 0.985]) {
      if (this.run > this.bands[edge < 0 ? 0 : BANDS - 1]) continue;
      g.beginPath();
      g.moveTo(...at(last, edge));
      g.lineTo(...at(now, edge));
      g.stroke();
    }
  }

  /** The brush lifts: its bristles drag out the way it was going, and a quick flick throws a few drops. */
  up() {
    const { g, last, R, width } = this;
    const end = this.points[this.points.length - 1];
    this.points = [];
    this.last = null;
    if (this.front) this.front.canvas.style.opacity = "0";
    if (!last || !end) return;
    const cos = Math.cos(this.angle);
    const sin = Math.sin(this.angle);
    const pull = Math.min(1.6, 0.5 + this.speed * 0.7);
    g.strokeStyle = this.colour;
    g.lineCap = "round";
    const bristles = Math.round(width / 1.7);
    for (let j = 0; j < bristles; j++) {
      const v = ((j + 0.5) / bristles) * 2 - 1;
      const reach = width * (0.06 + 0.34 * Math.pow(R(), 1.3)) * pull * (1 - 0.35 * v * v);
      const x = last.x + last.nx * last.half * v;
      const y = last.y + last.ny * last.half * v;
      g.lineWidth = (width / bristles) * (0.8 + R() * 0.8);
      g.beginPath();
      g.moveTo(x - cos * 2, y - sin * 2);
      g.lineTo(x + cos * reach, y + sin * reach);
      g.stroke();
    }
    if (this.speed < 0.9) return;
    for (let k = 0; k < 3; k++) {
      const far = width * (0.75 + R() * 0.9);
      const aside = (R() - 0.5) * width * 0.9;
      blob(g, last.x + cos * far - sin * aside, last.y + sin * far + cos * aside, 1.4 + R() * width * 0.045, R, this.colour, { rim: false, lobes: 0.1 });
    }
  }
}
