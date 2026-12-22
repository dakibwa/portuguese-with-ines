/**
 * Renders the brushstroke behind the idiom in a reminder: a short GIF that
 * paints itself once and rests (22 December 2026, Dan: "can the way the idioms
 * are expressed be more beautiful and dynamic too").
 *
 * The site's own paint (paint-art.ts) draws it. The idiom itself is live text
 * in the paper's cream laid over it, so it shows only as the paint arrives.
 * Every frame but the first is opaque paper, over a cell that is blue without
 * it: where images are blocked, the words are cream on blue and nothing is
 * lost. The first is see-through, for a reader whose pictures are held still.
 *
 * Re-run with `npm run build:email-idiom` after a change to the paint.
 */

import { writeFileSync } from "node:fs";
import { build } from "esbuild";
import { chromium } from "playwright";
import sharp from "sharp";

const WIDTH = 496;
const HEIGHT = 128;
const SCALE = 1.5;
const FRAMES = 15;
const PAPER = "#fbf4e5";

const { outputFiles } = await build({ entryPoints: ["src/components/expressions/paint-art.ts"], bundle: true, format: "iife", globalName: "art", write: false });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: SCALE });
await page.setContent(`<style>*{margin:0}body{width:${WIDTH}px;height:${HEIGHT}px;background:${PAPER};overflow:hidden}canvas{position:absolute}</style>`);
await page.addScriptTag({ content: outputFiles[0].text });
await page.evaluate(({ WIDTH, HEIGHT, SCALE, FRAMES }) => {
  const { rng, paintStroke, paintBead, blob, makeCanvas } = window.art;
  const colour = "#203E82";
  const B = HEIGHT * 0.86;
  const Lb = WIDTH * 0.84;
  const stroke = paintStroke(WIDTH - 8, HEIGHT, B, Lb, colour, rng(23), SCALE, { flick: -0.4 });
  const bead = paintBead(B, colour, rng(5), 1, SCALE);
  const [sheet, g] = makeCanvas(WIDTH, HEIGHT, SCALE);
  document.body.append(sheet);
  const size = (canvas) => [canvas.width / SCALE, canvas.height / SCALE];
  window.paint = (frame) => {
    g.clearRect(0, 0, WIDTH, HEIGHT);
    const p = Math.min(1, frame / (FRAMES - 4));
    if (!p) return;
    const eased = p < 0.5 ? 2 * p * p : 1 - (2 - 2 * p) ** 2 / 2;
    const front = 26 + (Lb - 26) * eased;
    const done = p === 1;
    g.save();
    if (!done) {
      g.beginPath();
      g.rect(0, 0, front, HEIGHT);
      g.clip();
    }
    // The dry bristles drag out over the last frames, once the brush lifts.
    if (done && frame < FRAMES - 1) {
      const reach = Lb - B * 0.2 + (WIDTH - Lb) * 0.3 * (frame - (FRAMES - 4));
      g.beginPath();
      g.rect(0, 0, reach, HEIGHT);
      g.ellipse(reach, HEIGHT / 2, B * 0.42, HEIGHT * 0.52, 0, -Math.PI / 2, Math.PI / 2);
      g.clip();
    }
    g.drawImage(stroke, 2, 0, ...size(stroke));
    g.restore();
    if (!done) g.drawImage(bead.canvas, front - bead.bw * 0.62, (HEIGHT - bead.bh) / 2, bead.bw, bead.bh);
    if (frame >= FRAMES - 2) for (const [x, y, r] of [[WIDTH - 9, 30, 2.4], [WIDTH - 20, 14, 1.6], [WIDTH - 7, 92, 1.8]]) blob(g, x, y, r, rng(x), colour, { rim: false });
  };
}, { WIDTH, HEIGHT, SCALE, FRAMES });

const frames = [];
for (let frame = 0; frame < FRAMES; frame++) {
  await page.evaluate((n) => window.paint(n), frame);
  frames.push(await sharp(await page.screenshot()).ensureAlpha().raw().toBuffer({ resolveWithObject: true }));
}
await browser.close();
const { width, height, channels } = frames[0].info;
const sheets = [Buffer.alloc(width * height * channels), ...frames.map((frame) => frame.data)];
const delay = [20, 500, ...Array(FRAMES - 2).fill(60), 1000];
const gif = await sharp(Buffer.concat(sheets), { raw: { width, height: height * sheets.length, channels, pageHeight: height } }).gif({ colours: 24, dither: 0, effort: 10, loop: 1, delay }).toBuffer();
writeFileSync("public/email/idiom.gif", gif);
console.log(`public/email/idiom.gif ${width}x${height}, ${FRAMES} frames, ${Math.round(gif.length / 1024)} KB`);
