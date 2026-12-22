import type { Rand } from "./paint-art";

/*
 * The words of a painted idiom do what they say, once, as the brush lifts
 * (22 December 2026, Dan: "more beautiful and dynamic"): coco cracks, rir
 * laughs, chover rains. A word is matched by its start, so an expression Inês
 * adds with one of these words acts too; any other ripples through once.
 */

/** A pose in ems of the painted type: across, down, turn in degrees, width, height, opacity. */
type Pose = [at: number, x?: number, y?: number, turn?: number, wide?: number, tall?: number, seen?: number];
type Move = { ms: number; from?: string; gap?: number; poses: Pose[] | ((i: number, n: number, R: Rand) => Pose[]); flecks?: Flecks };
type Flecks = "chips" | "steam" | "rain" | "tears" | "puff" | "splash";

/** One word on the stage. `base` is its baseline, in px from its top. */
export type Player = { word: HTMLElement; letters: HTMLElement[]; em: number; w: number; base: number };
export type Stage = {
  R: Rand;
  /** A fleck of the lettering's own wax, `r` px round, centred at a place on the word. */
  fleck: (player: Player, x: number, y: number, r: number) => HTMLElement;
  run: (animation: Animation) => void;
};

/** Moves a whole word, turning about its baseline unless it says otherwise. */
const WHOLE: Record<string, Move> = {
  hop: { ms: 1500, poses: [[0], [0.08, 0, 0, 0, 1.08, 0.86], [0.24, 0.26, -0.4, -6, 0.95, 1.08], [0.38, 0.46, 0, 0, 1.09, 0.86], [0.54, 0.22, -0.34, 5, 0.96, 1.06], [0.68, 0, 0, 0, 1.07, 0.89], [0.8, 0, -0.12], [0.9, 0, 0, 0, 1.03, 0.97], [1]] },
  pounce: { ms: 1600, poses: [[0], [0.2, -0.12, 0.02, 0, 1.12, 0.8], [0.28, -0.12, 0.02, 0, 1.12, 0.78], [0.42, 0.3, -0.42, -9, 0.94, 1.12], [0.54, 0.44, 0, 4, 1.1, 0.86], [0.64, 0.4], [0.76, 0.4], [1]] },
  float: { ms: 2400, poses: [[0], [0.3, -0.06, -0.32, -3.5], [0.55, 0.08, -0.42, 3], [0.8, -0.03, -0.16, -1.5], [1]] },
  shake: { ms: 1000, from: "50% 50%", poses: [[0], [0.1, -0.09, 0, -5], [0.22, 0.09, 0, 5], [0.34, -0.08, 0, -4], [0.46, 0.07, 0, 3.5], [0.6, -0.04, 0, -2], [0.76, 0.02, 0, 1], [1]] },
  cough: { ms: 1300, from: "0% 60%", flecks: "puff", poses: [[0], [0.1, 0, 0, 0, 0.86, 1.05], [0.18, 0.04, -0.03, -4, 1.14, 0.97], [0.36], [0.5, 0, 0, 0, 0.84, 1.07], [0.58, 0.05, -0.04, -5, 1.17, 0.96], [0.8], [1]] },
  grow: { ms: 1500, from: "50% 62%", poses: [[0], [0.1, 0, 0, 0, 0.94, 0.94], [0.34, 0, 0, 0, 1.3, 1.3], [0.46, 0, 0, 0, 1.22, 1.22], [0.7, 0, 0, 0, 1.25, 1.25], [1]] },
  tilt: { ms: 1700, from: "0% 70%", poses: [[0], [0.12, 0, 0, 2], [0.34, 0, 0, -11], [0.74, 0, 0, -10], [0.9, 0, 0, 1], [1]] },
  fall: { ms: 1500, poses: [[0], [0.08, 0, -0.3, 0, 1, 1, 0], [0.09, 0, -1.6, -8, 1, 1, 0], [0.16, 0, -1.4, -8, 1, 1, 1], [0.42, 0, 0, 3, 1.1, 0.84], [0.56, 0, -0.34, -3], [0.68, 0, 0, 0, 1.05, 0.92], [0.78, 0, -0.09], [0.88], [1]] },
  squeeze: { ms: 1600, from: "50% 60%", poses: [[0], [0.2, 0, 0, 0, 0.52, 1.08], [0.3, 0, 0, -3, 0.58, 1.05], [0.4, 0, 0, 3, 0.5, 1.08], [0.5, 0, 0, -3, 0.56, 1.05], [0.62, 0, 0, 0, 0.5, 1.1], [0.78, 0, 0, 0, 1.1, 0.95], [1]] },
  sway: { ms: 2200, from: "50% 100%", poses: [[0], [0.2, 0, 0, -6], [0.42, 0, 0, 5], [0.62, 0, 0, -3.5], [0.82, 0, 0, 2], [1]] },
  swing: { ms: 1900, from: "50% 0%", poses: [[0], [0.18, 0, 0, 13], [0.38, 0, 0, -11], [0.56, 0, 0, 8], [0.74, 0, 0, -4.5], [0.88, 0, 0, 2], [1]] },
  topple: { ms: 1900, from: "0% 74%", poses: [[0], [0.12, 0, 0, -4], [0.32, 0, 0, 13], [0.4, 0, 0, 10], [0.48, 0, 0, 12], [0.74, 0, 0, 12], [1]] },
  kick: { ms: 1500, from: "0% 40%", poses: [[0], [0.12, 0, 0, 5], [0.28, 0, 0, -16], [0.44, 0, 0, 3], [0.6, 0, 0, -11], [0.78, 0, 0, 1], [1]] },
  graze: { ms: 1500, poses: [[0], [0.18, 0.3, 0, 4], [0.36, -0.1, 0, -5], [0.62, -0.1, 0, -5], [1]] },
  jelly: { ms: 1100, poses: [[0], [0.16, 0, 0, 0, 1.12, 0.82], [0.34, 0, 0, 0, 0.94, 1.09], [0.52, 0, 0, 0, 1.05, 0.95], [0.72, 0, 0, 0, 0.98, 1.02], [1]] },
};

/** Moves a word letter by letter, each `gap` ms after the last. */
const EACH: Record<string, Move> = {
  laugh: { ms: 1300, gap: 42, poses: [[0], [0.14, 0, -0.22, -8], [0.28], [0.42, 0, -0.17, 7], [0.56], [0.7, 0, -0.09, -4], [0.84], [1]] },
  swim: { ms: 1800, gap: 70, poses: [[0], [0.2, 0, -0.13, -7], [0.4, 0, 0.09, 7], [0.6, 0, -0.08, -5], [0.8, 0, 0.04, 3], [1]] },
  slither: { ms: 1700, gap: 95, poses: [[0], [0.2, 0.05, -0.19, -12], [0.42, -0.04, 0.13, 12], [0.64, 0.03, -0.1, -7], [0.84, 0, 0.04, 3], [1]] },
  rain: { ms: 1500, gap: 70, flecks: "rain", poses: [[0], [0.12, 0, -0.3, 0, 1, 1, 0], [0.13, 0, -1.5, 0, 0.92, 1.15, 0], [0.2, 0, -1.2, 0, 0.92, 1.15, 1], [0.46, 0, 0, 0, 1.12, 0.84], [0.6, 0, -0.14], [0.72], [1]] },
  drip: { ms: 1500, gap: 60, flecks: "tears", poses: [[0], [0.4, 0, 0.07, 0, 0.97, 1.07], [0.7, 0, 0.02], [1]] },
  drift: { ms: 2300, gap: 60, poses: [[0], [0.45, 0.08, -0.24, -6, 1, 1, 0.42], [0.6, 0.08, -0.24, -4, 1, 1, 0.42], [1]] },
  strut: { ms: 1300, gap: 80, poses: [[0], [0.34, 0, 0, 0, 1.03, 1.32], [0.6, 0, 0, 0, 0.99, 0.95], [1]] },
  patter: { ms: 900, gap: 130, poses: [[0], [0.3, 0, -0.3], [0.56, 0, 0, 0, 1.08, 0.86], [0.74, 0, -0.07], [1]] },
  fly: { ms: 2000, gap: 55, poses: [[0], [0.16, 0, -0.2, -10, 1, 0.8], [0.3, 0.05, -0.36, 9, 1, 1.12], [0.44, 0.08, -0.42, -9, 1, 0.82], [0.58, 0.06, -0.38, 7, 1, 1.08], [0.78, 0.02, -0.12, -3], [1]] },
  dizzy: { ms: 2000, gap: 65, poses: [[0], [0.16, 0.09, -0.07, 12], [0.32, 0, -0.13, -10], [0.48, -0.09, -0.05, 10], [0.64, 0, 0.04, -8], [0.8, 0.05, -0.03, 4], [1]] },
  boil: { ms: 1700, flecks: "steam", poses: (_, __, R) => [[0], ...Array.from({ length: 9 }, (_unused, k): Pose => [0.08 + k * 0.095, (R() - 0.5) * 0.05, -R() * 0.17 * Math.sin(((k + 1) / 10) * Math.PI), (R() - 0.5) * 13]), [1]] },
  burst: { ms: 2000, flecks: "chips", poses: (_, __, R) => { const x = (R() - 0.5) * 0.8, y = (R() - 0.55) * 0.75, turn = (R() - 0.5) * 95; return [[0], [0.05, 0, 0, 0, 1.05, 0.93], [0.17, x, y, turn], [0.5, x * 1.08, y + 0.07, turn * 1.1], [0.82, 0, 0, 0, 1.03, 1.03], [1]]; } },
  droop: { ms: 1900, poses: (i, n) => { const fall = ((i + 1) / n) ** 2; return [[0], [0.3, 0, 0.34 * fall, 20 * fall], [0.38, 0, 0.3 * fall, 16 * fall], [0.72, 0, 0.32 * fall, 18 * fall], [1]]; } },
  bend: { ms: 1900, poses: (i, n) => { const past = Math.max(0, i - (n - 1) / 2); return [[0], [0.3, -past * 0.1, -past * 0.2, past ? -26 : 0], [0.72, -past * 0.09, -past * 0.18, past ? -24 : 0], [1]]; } },
  ripple: { ms: 1100, gap: 34, poses: [[0], [0.4, 0, -0.13, -3], [0.75, 0, 0.02], [1]] },
};

/** What each word does. Two that belong together, one after the other, are in PAIRS. */
const DOES: [start: string, move: string][] = [
  ["coco", "crack"], ["rir", "laugh"], ["riso", "laugh"], ["loica", "burst"], ["bananeira", "sway"], ["sombra", "drift"], ["navio", "swim"], ["porco", "hop"], ["lata", "shake"],
  ["virado", "spin"], ["lua", "float"], ["cabeca", "float"], ["cereja", "fall"], ["bolo", "jelly"], ["chatear", "shake"], ["tuss", "cough"], ["cavalinho", "hop"], ["chuva", "rain"], ["chover", "rain"],
  ["olhos", "grow"], ["elefante", "grow"], ["papo", "grow"], ["lagrima", "drip"], ["nariz", "tilt"], ["quente", "boil"], ["ferver", "boil"], ["canja", "boil"], ["bife", "boil"],
  ["vai", "hop"], ["agua", "swim"], ["bacalhau", "swim"], ["peixe", "swim"], ["nadar", "swim"], ["cotovelo", "bend"], ["ficha", "sway"], ["tromba", "droop"], ["pes", "kick"], ["perna", "kick"],
  ["ladra", "cough"], ["frango", "spin"], ["pulga", "hop"], ["franga", "fly"], ["voar", "fly"], ["agulha", "squeeze"], ["rossio", "squeeze"], ["cobra", "slither"], ["lagarto", "slither"],
  ["morreu", "topple"], ["burro", "shake"], ["tonta", "dizzy"], ["barata", "dizzy"], ["pensar", "drift"], ["macaco", "swing"], ["gato", "pounce"], ["grande", "strut"], ["francesa", "strut"],
  ["lingua", "shake"], ["grao", "patter"], ["capacete", "shake"], ["res-ves", "graze"], ["pata", "fall"], ["poca", "splash"],
];
const PAIRS: [string, string, string][] = [["engolir", "sapo", "gulp"], ["lingua", "dente", "bump"]];

const plain = (word: string) => word.normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt").replace(/[^\p{L}\p{N}-]/gu, "");

export type Part = { word: number; move: string; with?: number };

/** Whether a move takes the word letter by letter; any other lifts it whole. */
export const byLetter = (move: string) => move in EACH;

/** Which words of the phrase act, in the order they are read; none if it has nothing to act out. */
export function partsFor(words: string[]): Part[] {
  const said = words.map(plain);
  for (const [a, b, move] of PAIRS) {
    const first = said.findIndex((word) => word.startsWith(a));
    const second = said.findIndex((word, index) => index > first && word.startsWith(b));
    if (first >= 0 && second >= 0) return [{ word: first, move, with: second }];
  }
  return said.flatMap((word, index) => {
    // "poca" is a puddle; "pouca" and "pocas" never start with it, but "agua" is only acted where it is the water.
    const does = DOES.find(([start]) => word.startsWith(start));
    return does ? [{ word: index, move: does[1] }] : [];
  }).slice(0, 3);
}

const EASE = "cubic-bezier(0.45, 0.05, 0.4, 1)";

/** Plays one part after `delay`; returns when it is over, in ms from now. */
export function perform(stage: Stage, move: string, player: Player, delay: number, other?: Player): number {
  const { R } = stage;
  const { em } = player;
  let over = delay;
  const go = (element: HTMLElement, frames: Keyframe[], ms: number, wait = delay, easing = EASE) => {
    stage.run(element.animate(frames.map((frame) => ({ easing, ...frame })), { duration: ms, delay: wait, fill: "backwards" }));
    over = Math.max(over, wait + ms);
  };
  const pose = ([at, x = 0, y = 0, turn = 0, wide = 1, tall = 1, seen = 1]: Pose): Keyframe => ({ offset: at, transform: `translate(${(x * em).toFixed(1)}px, ${(y * em).toFixed(1)}px) rotate(${turn}deg) scale(${wide}, ${tall})`, opacity: seen });
  const flecks = (kind: Flecks, on: Player, wait: number) => {
    const count = kind === "rain" ? 14 : kind === "tears" ? 3 : kind === "steam" ? 7 : 6;
    for (let i = 0; i < count; i++) {
      const across = kind === "tears" ? on.w * (0.2 + 0.3 * i) : kind === "puff" ? on.w : on.w * (kind === "rain" ? -0.15 + 1.3 * R() : R());
      const size = em * (kind === "rain" ? 0.026 : kind === "steam" ? 0.035 + R() * 0.04 : 0.03 + R() * 0.045);
      const drop = stage.fleck(on, across, on.base, size);
      const start = wait + (kind === "rain" ? R() * 900 : kind === "steam" ? 150 + R() * 900 : kind === "tears" ? 180 + i * 260 : kind === "puff" ? 170 + (i > 2 ? 520 : 0) : 60);
      const at = (x: number, y: number, scale: string, seen: number, offset?: number): Keyframe => ({ transform: `translate(${(x * em).toFixed(1)}px, ${(y * em).toFixed(1)}px) scale(${scale})`, opacity: seen, ...(offset === undefined ? {} : { offset }) });
      const out = (R() - 0.5) * 2;
      const frames = {
        rain: [at(0.12, -1.5, "1, 5", 0), at(0.09, -1.1, "1, 5", 0.75, 0.25), at(0, 0.1, "1, 5", 0.75, 0.9), at(0, 0.12, "2.4, 0.8", 0)],
        tears: [at(0, 0, "0.2, 0.2", 0), at(0, 0.08, "1.2, 1.7", 1, 0.35), at(0, 0.78, "1, 1.9", 1, 0.9), at(0, 0.84, "2, 0.6", 0)],
        steam: [at(0, 0, "0.3", 0), at(out * 0.06, -0.35, "1", 0.8, 0.35), at(out * 0.12, -1, "1.5", 0)],
        puff: [at(0, -0.3, "0.4", 0), at(0.1, -0.32, "1", 1, 0.2), at(0.35 + R() * 0.4, -0.3 + out * 0.3, "0.6", 0)],
        chips: [at(0, -0.3, "0.4", 0), at(out * 0.3, -0.62, "1", 1, 0.3), at(out * 0.62, 0.22, "0.8", 0)],
        splash: [at(0, 0, "0.4", 0), at(out * 0.35, -0.55 - R() * 0.3, "1", 1, 0.4), at(out * 0.6, 0.05, "0.8", 0)],
      }[kind];
      stage.run(drop.animate(frames, { duration: kind === "rain" ? 420 : kind === "tears" ? 850 : kind === "steam" ? 900 : 620, delay: start, easing: "ease-in", fill: "both" }));
    }
  };

  const whole = WHOLE[move];
  const each = EACH[move];
  if (whole && Array.isArray(whole.poses)) {
    player.word.style.transformOrigin = whole.from ?? `50% ${player.base}px`;
    go(player.word, whole.poses.map(pose), whole.ms);
    if (whole.flecks) flecks(whole.flecks, player, delay);
  } else if (each) {
    const { poses } = each;
    player.letters.forEach((letter, i) => go(letter, (Array.isArray(poses) ? poses : poses(i, player.letters.length, R)).map(pose), each.ms, delay + i * (each.gap ?? 0)));
    if (each.flecks) flecks(each.flecks, player, delay);
  } else if (move === "spin") {
    // On the spit: two slow turns about its own length.
    player.word.style.transformOrigin = `50% ${player.base - em * 0.3}px`;
    go(player.word, [{ transform: "perspective(500px) rotateX(0deg)" }, { transform: "perspective(500px) rotateX(720deg)" }], 1900);
  } else if (move === "crack") {
    // It splits down a jagged line, gapes, and is pushed back together.
    const jag = [50, 45, 54, 46, 55, 48, 52];
    const line = jag.map((x, i) => `${x}% ${((i / (jag.length - 1)) * 100).toFixed(0)}%`);
    const half = player.word.cloneNode(true) as HTMLElement;
    const drawn = player.word.querySelectorAll("canvas");
    half.querySelectorAll("canvas").forEach((copy, i) => copy.getContext("2d")?.drawImage(drawn[i], 0, 0));
    player.word.after(half);
    for (const [side, element] of [[-1, player.word], [1, half]] as const) {
      const edge = side < 0 ? "-30% -30%" : "130% -30%";
      const foot = side < 0 ? "-30% 130%" : "130% 130%";
      element.style.clipPath = `polygon(${edge}, ${line.join(", ")}, ${foot})`;
      element.style.transformOrigin = `50% ${player.base}px`;
      const open = (at: number, by: number): Pose => [at, side * 0.13 * by, 0.03 * by, side * 9 * by];
      go(element, ([[0], [0.06, 0.03], [0.1, -0.03], [0.14, 0.02], open(0.22, 1.15), open(0.32, 0.95), open(0.62, 1.02), open(0.8, -0.05), [0.88], [1]] as Pose[]).map(pose), 1700);
    }
    flecks("chips", { ...player, w: player.w }, delay + 230);
  } else if (move === "splash") {
    go(player.word, (WHOLE.jelly.poses as Pose[]).map(pose), WHOLE.jelly.ms);
    flecks("splash", player, delay + 60);
  } else if (move === "gulp" && other) {
    // The second word is swallowed by the first, and comes back up.
    const gap = other.word.offsetLeft - player.word.offsetLeft;
    const away = other.word.parentElement === player.word.parentElement ? (player.w * 0.55 - gap - other.w / 2) / em : -0.6;
    const above = other.word.parentElement === player.word.parentElement ? 0 : -1;
    other.word.style.transformOrigin = `50% ${other.base - em * 0.3}px`;
    player.word.style.transformOrigin = `50% ${player.base - em * 0.3}px`;
    go(other.word, ([[0], [0.1, 0, -0.22], [0.18], [0.36, away, above, -14, 0.14, 0.14], [0.37, away, above, -14, 0.14, 0.14, 0], [0.68, away, above, -14, 0.14, 0.14, 0], [0.69, away, above, -14, 0.14, 0.14], [0.84, 0, -0.1, 0, 1.08, 1.08], [0.92, 0, 0, 0, 1.04, 0.94], [1]] as Pose[]).map(pose), 2400);
    go(player.word, ([[0], [0.35], [0.42, 0, 0, 0, 1.13, 1.2], [0.5, 0, 0, 0, 1.06, 1.08], [0.58, 0, 0, -2, 1.1, 1.12], [0.64, 0, 0, 2, 1.07, 1.1], [0.7, 0, 0, 0, 1.16, 1.12], [0.78], [1]] as Pose[]).map(pose), 2400);
  } else if (move === "bump" && other) {
    go(player.word, ([[0], [0.16, -0.12, 0, -4], [0.3, 0.2, 0, 5], [0.4, 0.04], [0.56, 0.17, 0, 4], [0.7], [1]] as Pose[]).map(pose), 1500);
    other.word.style.transformOrigin = "50% 50%";
    go(other.word, (WHOLE.shake.poses as Pose[]).map(pose), WHOLE.shake.ms, delay + 420);
  }
  return over;
}
