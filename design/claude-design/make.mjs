/* Builds the measured design system of Português com a Inês from the site
   itself, then checks it in Chromium.

   node design/claude-design/make.mjs                    measure out/ and write index.html
     --capture <file>     build from a capture saved earlier instead of measuring again
     --no-live            skip comparing against the deployed live site (for pre-deploy PR builds)
     --save <file>        keep the capture
     --shots <dir>        the capture's screenshots, shown at 1x under Screens
     --artifact <dir>     also write the Claude Design project folder (--blobs <file>: the uploads' ids)
     --index <file>       the artifact's project/design-system.json, read just before: its marker and
                          other keys are kept, and its uploads are the ids (--blobs adds or replaces some)
     --look <dir>         keep screenshots of what the check saw

   Build the site first with the live Worker so booking and the schedule draw:
   NEXT_PUBLIC_BOOKING_API_BASE_URL=https://ines-booking.dakibwa.workers.dev npm run build */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { capture, PAGES, PIECES, PRINT, SIZES } from './capture.mjs';
import * as spec from './spec.mjs';

const require = createRequire(new URL('../../package.json', import.meta.url));
const { chromium } = require('@playwright/test');

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const out = join(root, 'out');
const argv = process.argv.slice(2);
const arg = (name) => { const i = argv.indexOf(name); return i < 0 ? null : argv[i + 1]; };
const problems = [];
const problem = (message) => { problems.push(message); console.error(`✗ ${message}`); };

const cap = arg('--capture') ? JSON.parse(readFileSync(arg('--capture'), 'utf8'))
  : await capture({ dir: out, live: argv.includes('--no-live') ? false : 'https://portuguesewithines.com', shots: arg('--shots') });
if (arg('--save')) writeFileSync(arg('--save'), JSON.stringify(cap));
for (const e of cap.errors) problem(`the site threw while measured: ${e}`);
/* What was measured, said honestly: main itself only when the build is main's own commit with nothing changed
   on top. A change is measured before it merges, and a squash gives it a new name, so it is "the change after". */
const git = (cmd) => { try { return execSync(`git ${cmd}`, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } };
const commit = git('rev-parse --short HEAD') || 'unknown';
const mainBase = git('merge-base HEAD origin/main').slice(0, commit.length) || commit;
const ahead = mainBase !== commit || git('status --porcelain -- src public') !== '';
const source = ahead ? `the change after main@${mainBase}` : `main@${commit}`;
const VIEW = { desktop: SIZES.desktop.height, phone: SIZES.phone.height };

/* ---------- the site's stylesheets, as each page loads them ---------- */
const pageFile = (path) => join(out, path.split('?')[0].replace(/\/$/, '/index.html'));
const sheetsOf = Object.fromEntries(PAGES.map((p) => [p.id, [...readFileSync(pageFile(p.path), 'utf8')
  .matchAll(/<link rel="stylesheet" href="\/_next\/static\/chunks\/([^"]+)\.css"/g)].map((m) => m[1])]));
sheetsOf.menu = sheetsOf.home;
sheetsOf.terms = sheetsOf.lessons;
const fonts = {}; // our file name -> the build's file
const dropped = []; // the unicode ranges of the subsets left out
const css = {};
for (const name of new Set(Object.values(sheetsOf).flat())) {
  css[name] = readFileSync(join(out, '_next/static/chunks', `${name}.css`), 'utf8').replace(/@font-face\{[^}]*\}/g, (rule) => {
    const src = /url\(\.\.\/media\/([^)]+)\)/.exec(rule);
    if (!src) return rule; // the metric-matched fallbacks
    if (!rule.includes('unicode-range:U+??,')) { dropped.push(/unicode-range:([^;}]+)/.exec(rule)[1]); return ''; } // only the Latin subset: every word on the site is in it (checked below)
    const family = /font-family:([^;]+);/.exec(rule)[1].replace(/["']/g, '');
    const file = `${family.toLowerCase().replace(/\s+/g, '-')}-latin.woff2`;
    fonts[file] = src[1];
    return rule.replace(src[0], `url(ds-file:${file})`);
  });
}
/* next/font sets these on <html>; a piece cut out of its page has none. */
const prelude = ':root{--font-beth-ellen:"Beth Ellen", "Beth Ellen Fallback";--font-montserrat:"Montserrat", "Montserrat Fallback"}\n';

/* ---------- images: the site's own files, once each ---------- */
const assets = []; // {group, file, path, key}
const groundOf = (file) => Object.keys(spec.ASSET_GROUNDS).find((g) => spec.ASSET_GROUNDS[g].includes(file)) ?? 'paper';
for (const [group, paths] of Object.entries(spec.ASSETS)) for (const path of paths) assets.push({ group, file: path.split('/').pop(), path, key: `${group}/${path.split('/').pop()}`, ground: groundOf(path.split('/').pop()) });
for (const file of Object.values(spec.ASSET_GROUNDS).flat()) if (!assets.some((a) => a.file === file)) problem(`ASSET_GROUNDS names ${file}, which the system does not carry`);
const byPath = new Map(assets.map((a) => [a.path, a]));
const withAssets = (html, url) => {
  const head = html.indexOf('</head>');
  const cut = head < 0 ? 0 : head + 7; // a page's head keeps its own links and metadata
  const body = html.slice(cut).replace(/<source\b[^>]*image\/avif[^>]*>/g, '') // AVIF twins of the WebP: same picture, one copy kept
    .replace(/\/(?:visuals|email)\/[A-Za-z0-9._/-]+\.(?:svg|webp|png)|\/(?:icon|og)\.png/g, (path) => (byPath.has(path) ? url(byPath.get(path)) : path));
  for (const m of body.matchAll(/(?:src|srcset)="(\/(?!_blob\/)[^"]+)"|url\((?:&quot;|")?(\/(?!_blob\/)[^)&"]+)/g)) problem(`an image the system does not carry: ${m[1] ?? m[2]}`);
  return html.slice(0, cut) + body;
};

/* No character on the site may need a subset left out: those faces would draw it, these could not. */
const ranges = dropped.join(',').split(',').map((r) => r.trim().replace(/^U\+/i, '').split('-').map((h) => parseInt(h, 16))).map(([a, b = a]) => [a, b]);
const outside = new Set();
for (const html of Object.values(cap.pages)) {
  const text = html.replace(/<head>[\s\S]*?<\/head>/, '').replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;|&#\d+;/g, ' ');
  for (const ch of text) { const c = ch.codePointAt(0); if (c > 0xff && ranges.some(([a, b]) => c >= a && c <= b)) outside.add(ch); }
}
if (outside.size) problem(`characters only a left-out font subset draws: ${[...outside].join(' ')}`);

/* ---------- tokens, every value from the site ---------- */
const site = cap.tokens;
const declared = (name) => {
  const t = site[`--${name}`];
  if (!t) { problem(`--${name} is not on the site's :root`); return ''; }
  return t.declared;
};
const hex8 = (v) => v.replace(/#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})\b/gi, (_, r, g, b, a) =>
  `rgba(${parseInt(r, 16)}, ${parseInt(g, 16)}, ${parseInt(b, 16)}, ${+(parseInt(a, 16) / 255).toFixed(2)})`);
const zero = (v) => v.replace(/(^|[\s(,])\.(\d)/g, '$10.$2');
const colorValue = (name) => { const v = declared(name); const alias = /^var\(--([\w-]+)\)$/.exec(v); return alias ? `{${alias[1]}}` : hex8(v); };
/* What Chromium resolves: the springs are linear() where it is supported, the cubic-bezier in front of it being the fallback. */
const list = (rows) => rows.map(([name, usage]) => {
  const t = site[`--${name}`];
  if (!t) { problem(`--${name} is not on the site's :root`); return { name, value: '', usage }; }
  const value = zero(hex8(t.resolved));
  return { name, value, usage: value === zero(hex8(t.declared)) ? usage : `${usage} Where linear() is not supported the site falls back to ${zero(t.declared)}.` };
});

const measured = (key) => {
  const [page, k] = key.split(':');
  const m = cap.metrics[page]?.[k];
  if (!m) { problem(`nothing measured at ${key}`); return null; }
  const s = m.styles, size = parseFloat(s['font-size']);
  return { fontSize: `${+size.toFixed(2)}px`, lineHeight: s['line-height'] === 'normal' ? 'normal' : +(parseFloat(s['line-height']) / size).toFixed(3),
    fontWeight: +s['font-weight'], letterSpacing: s['letter-spacing'] === 'normal' ? '0em' : `${+(parseFloat(s['letter-spacing']) / size).toFixed(3)}em`,
    fontStyle: s['font-style'] === 'italic' ? 'italic' : 'normal', textTransform: s['text-transform'], color: s.color, face: s['font-family'].split(',')[0].replace(/"/g, '') };
};
const FACE = { display: 'Beth Ellen', body: 'Montserrat', ui: 'Montserrat' };
const typeGroups = spec.TYPE.map((g) => ({ ...g, styles: g.styles.map((s) => {
  const at = measured(s.at), phone = s.phone ? measured(s.phone) : null;
  if (at && at.face !== FACE[g.family]) problem(`${s.name} is drawn in ${at.face}, not ${FACE[g.family]}`);
  const differs = phone && ['fontSize', 'lineHeight', 'letterSpacing'].some((k) => phone[k] !== at[k]);
  const phoneNote = differs ? ` On a phone: ${phone.fontSize}${phone.lineHeight !== at.lineHeight ? `, line height ${phone.lineHeight}` : ''}${phone.letterSpacing !== at.letterSpacing ? `, tracking ${phone.letterSpacing}` : ''}.` : '';
  return { ...s, ...at, phone: differs ? phone : null, usage: `${s.usage}${at.textTransform === 'uppercase' ? ' Capitals.' : ''}${phoneNote} Measured: ${s.at.replace(':', ' ')}.` };
}) }));

const families = { display: '"Beth Ellen", "Beth Ellen Fallback", cursive', body: '"Montserrat", "Montserrat Fallback", Arial, sans-serif', ui: '"Montserrat", "Montserrat Fallback", Arial, sans-serif' };
const LATIN_RANGE = 'U+0-FF, U+131, U+152-153, U+2BB-2BC, U+2C6, U+2DA, U+2DC, U+304, U+308, U+329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';
const tokens = {
  color: { themes: [{ id: 'paper', name: 'Paper' }], tokens: spec.COLORS.map(([name, usage]) => ({ name, value: colorValue(name), usage })) },
  type: {
    fonts: [
      { family: 'Beth Ellen', file: 'beth-ellen-latin.woff2', weight: '400', style: 'normal', unicodeRange: LATIN_RANGE },
      ...['400', '600', '700'].map((weight) => ({ family: 'Montserrat', file: 'montserrat-latin.woff2', weight, style: 'normal', unicodeRange: LATIN_RANGE })),
    ],
    families,
    groups: typeGroups.map((g) => ({ name: g.name, family: g.family, styles: g.styles.map((s) => ({ name: s.name, fontSize: s.fontSize, lineHeight: s.lineHeight,
      fontWeight: s.fontWeight, letterSpacing: s.letterSpacing, fontStyle: s.fontStyle, sample: s.sample, usage: s.usage })) })),
  },
  spacing: { note: 'Gaps between things, from the site’s :root. Card and page padding are under Layout.', tokens: list(spec.SPACING) },
  shadow: { note: 'Only these. Paper and colour do the rest; nothing else casts a shadow.', tokens: list(spec.SHADOW) },
  squiggle: { note: 'Her “thumbprint”: one hand scaled to each thing it lands on. Every corner differs from its neighbours; the alt and shift pairs mirror each other.', tokens: list(spec.SQUIGGLE) },
  layout: { note: 'The page’s margins and padding, fluid with the width.', tokens: list(spec.LAYOUT) },
  easing: { tokens: list(spec.EASING) },
  duration: { tokens: list(spec.DURATION) },
};

/* The token values must draw exactly what the site's own do (checked in Chromium below). */
const probes = [
  ...tokens.color.tokens.map((t) => [t.name, 'color']), ...tokens.shadow.tokens.map((t) => [t.name, 'box-shadow']),
  ...tokens.spacing.tokens.map((t) => [t.name, 'padding-left']), ...tokens.layout.tokens.map((t) => [t.name, 'padding-left']),
  ...tokens.squiggle.tokens.map((t) => [t.name, 'border-radius']), ...tokens.easing.tokens.map((t) => [t.name, 'transition-timing-function']),
  ...tokens.duration.tokens.map((t) => [t.name, 'transition-duration']),
];

/* tokens.css, compiled the way Claude Design compiles tokens.json. */
const cssValue = (v) => (typeof v === 'string' && /^\{[\w-]+\}$/.test(v) ? `var(--${v.slice(1, -1)})` : v);
const tokensCss = [
  `/* ${spec.NAME} — generated from tokens.json */`,
  ':root, [data-theme="paper"] {', ...tokens.color.tokens.map((t) => `  --${t.name}: ${cssValue(t.value)};`), ...tokens.shadow.tokens.map((t) => `  --${t.name}: ${t.value};`), '}',
  ':root {', ...[...tokens.spacing.tokens, ...tokens.squiggle.tokens, ...tokens.layout.tokens, ...tokens.easing.tokens, ...tokens.duration.tokens].map((t) => `  --${t.name}: ${t.value};`),
  ...Object.entries(families).map(([k, v]) => `  --font-${k}: ${v};`), '}',
  ...tokens.type.groups.flatMap((g) => g.styles.map((s) => `.${s.name} { font-family: var(--font-${g.family}); font-size: ${s.fontSize}; line-height: ${s.lineHeight}; font-weight: ${s.fontWeight}; letter-spacing: ${s.letterSpacing}; font-style: ${s.fontStyle}; }`)),
  ...tokens.type.fonts.map((f) => `@font-face { font-family: "${f.family}"; src: url("fonts/${f.file}") format("woff2"); font-weight: ${f.weight}; font-style: ${f.style}; font-display: swap; unicode-range: ${f.unicodeRange}; }`),
  '',
].join('\n');

/* A type style's class must not land on anything of the site's. */
const classes = new Set();
for (const html of Object.values(cap.pages)) for (const m of html.matchAll(/class="([^"]*)"/g)) for (const c of m[1].split(/\s+/)) classes.add(c);
for (const g of tokens.type.groups) for (const s of g.styles) if (classes.has(s.name)) problem(`type style ${s.name} is also a class on the site`);

/* ---------- the live site against this build ---------- */
const liveCheck = { equal: 0, total: 0, diffs: [] };
for (const [key, live] of Object.entries(cap.live ?? {})) {
  if (live.status && live.status >= 400 && !key.startsWith('notfound')) problem(`live ${key} answered ${live.status}`);
  for (const [k, m] of Object.entries(live.metrics)) {
    const local = cap.metrics[key]?.[k];
    if (!local) continue;
    for (const [p, v] of Object.entries(m.styles)) {
      if (/image$/.test(p)) continue; // the same files at another address
      liveCheck.total++;
      if (local.styles[p] === v) liveCheck.equal++; else liveCheck.diffs.push(`${key} ${k} ${p}: live ${v}, build ${local.styles[p]}`);
    }
  }
}
if (liveCheck.diffs.length) for (const d of liveCheck.diffs.slice(0, 12)) problem(`live differs: ${d}`);

/* ---------- words ---------- */
const readme = readFileSync(join(here, 'system/README.md'), 'utf8');
const notes = Object.fromEntries(readFileSync(join(here, 'system/components.md'), 'utf8').split(/^## /m).slice(1)
  .map((block) => { const [head, ...rest] = block.split('\n'); return [head.trim(), rest.join('\n').trim()]; }));
for (const p of PIECES) if (!notes[p.id]) problem(`system/components.md has no ## ${p.id}`);
const cover = readFileSync(join(here, 'system/cover.html'), 'utf8');

/* ---------- index.html: one file, everything in it ---------- */
const dataUri = (file, type) => `data:${type};base64,${readFileSync(file).toString('base64')}`;
const TYPES = { '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
const files = {};
for (const [file, media] of Object.entries(fonts)) files[file] = dataUri(join(out, '_next/static/media', media), 'font/woff2');
for (const a of assets) files[a.key] = dataUri(join(out, a.path), TYPES[extname(a.path)]);
const exportUrl = (a) => `ds-file:${a.key}`;

const shotsDir = arg('--shots');
const shots = [];
if (shotsDir && existsSync(shotsDir)) {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const name of readdirSync(shotsDir).filter((f) => /\.(jpg|png)$/.test(f)).sort()) {
    const scale = /phone/.test(name) ? 1 / 3 : name.startsWith('state-') ? 1 : 1 / 2;
    files[`Screens/${name}`] = await page.evaluate(async ({ src, scale }) => {
      const img = new Image(); img.src = src; await img.decode();
      const c = document.createElement('canvas'); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.82);
    }, { src: dataUri(join(shotsDir, name), TYPES[extname(name)]), scale });
    shots.push(name);
  }
  await browser.close();
}

const pieceOf = (p, url) => {
  const c = cap.pieces[p.id];
  if (!c?.html) { problem(`piece ${p.id} was not captured`); return null; }
  const [pageId, size] = p.page.split('/');
  return { id: p.id, group: p.group, subtitle: p.subtitle, page: p.page, selector: p.selector, show: p.show ?? null, dialog: !!p.dialog, size, width: c.width, view: p.view ?? VIEW[size],
    height: c.rect.h, htmlClass: c.htmlClass, sheets: sheetsOf[pageId], html: withAssets(c.html, url), prints: c.prints };
};
const views = [...PAGES.map((p) => ({ id: p.id, title: p.title })), { id: 'menu', title: 'Phone menu', only: 'phone' }, { id: 'terms', title: 'Terms dialog', only: 'desktop' }];
const data = {
  name: spec.NAME, tagline: spec.TAGLINE, measuredAt: cap.measuredAt, now: cap.now, chromium: cap.version, commit, source, sizes: SIZES,
  prelude, css, files, print: PRINT, fonts: cap.fonts,
  pages: views.map((v) => ({ ...v, sizes: Object.fromEntries(Object.keys(SIZES).filter((s) => cap.pages[`${v.id}/${s}`]).map((s) => [s, {
    html: withAssets(cap.pages[`${v.id}/${s}`], exportUrl), sheets: sheetsOf[v.id], height: cap.heights[`${v.id}/${s}`] ?? VIEW[s],
  }])) })),
  pieces: PIECES.map((p) => ({ ...pieceOf(p, exportUrl), note: notes[p.id] ?? '' })).filter((p) => p.html),
  tokens, groups: typeGroups, drift: spec.DRIFT, live: { ...liveCheck, diffs: liveCheck.diffs.slice(0, 40) },
  assets: assets.map(({ group, file, key, ground }) => ({ group, file, key, ground, note: spec.ASSET_NOTES[group] })), shots, states: cap.states,
  readme, cover, probes,
};
const doc = readFileSync(join(here, 'page.html.in'), 'utf8');
const json = JSON.stringify(data).replace(/</g, '\\u003c');
writeFileSync(join(here, 'index.html'), doc.replace('<!-- @data -->', () => `<script type="application/json" id="data">${json}</script>`));
console.log(`wrote index.html (${(Buffer.byteLength(json) / 1048576).toFixed(2)} MB of data)`);

/* ---------- the Claude Design project folder ---------- */
const artifact = arg('--artifact');
let blobs = null;
if (artifact) {
  /* The live index, read just before publishing: Claude Design keeps its marker and keys as they were. */
  const index = arg('--index') ? JSON.parse(readFileSync(arg('--index'), 'utf8')) : null;
  const uploaded = Object.fromEntries(Object.entries(index?.assetGroups ?? {}).flatMap(([group, g]) => Object.entries(g.files ?? {}).map(([name, f]) => [`${group}/${name}`, [f.blob, f.size, f.type]])));
  blobs = { ...uploaded, ...(arg('--blobs') ? JSON.parse(readFileSync(arg('--blobs'), 'utf8')) : {}) };
  const blobUrl = (a) => (blobs[a.key] ? `/_blob/${blobs[a.key][0]}` : (problem(`no upload for ${a.key}`), a.path));
  const dir = join(artifact, 'project');
  const put = (path, body) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), body); };
  const fileUrl = (prefix) => (text) => text.replace(/ds-file:([\w.-]+\.woff2)/g, `${prefix}fonts/$1`);
  const [sheetBase, ...rest] = sheetsOf.schedule; // every page loads the first; booking and the schedule add the rest
  const extra = { book: sheetsOf.book.filter((s) => s !== sheetBase), schedule: sheetsOf.schedule.filter((s) => !sheetsOf.book.includes(s)) };
  put('tokens.json', `${JSON.stringify(tokens, null, 2)}\n`);
  put('tokens.css', tokensCss);
  put('README.md', readme);
  put('components/bundle.css', `/* The site's own stylesheet, as built from ${source}. Booking and the schedule add styles/. */\n${prelude}${fileUrl('../')(css[sheetBase])}\n`);
  for (const [name, list] of Object.entries(extra)) put(`styles/${name}.css`, fileUrl('../')(list.map((s) => css[s]).join('\n')));
  if (rest.some((s) => ![...extra.book, ...extra.schedule].includes(s))) problem('a stylesheet is in no file');
  for (const [file, media] of Object.entries(fonts)) { mkdirSync(join(dir, 'fonts'), { recursive: true }); copyFileSync(join(out, '_next/static/media', media), join(dir, 'fonts', file)); }
  for (const p of PIECES) {
    const piece = pieceOf(p, blobUrl);
    if (!piece) continue;
    const pageId = p.page.split('/')[0];
    const links = [...(['book', 'schedule'].includes(pageId) ? ['book'] : []), ...(pageId === 'schedule' ? ['schedule'] : [])]
      .map((n) => `<link rel="stylesheet" href="../../styles/${n}.css">`).join('\n');
    const script = `<script>(() => {
  const pick = (s) => [...document.querySelectorAll(s)].find((e) => e.getClientRects().length) ?? document.querySelector(s);
  const targets = ${JSON.stringify([].concat(p.show ?? p.selector))}.map(pick).filter(Boolean);
  ${p.dialog ? "targets[0].removeAttribute('open'); targets[0].showModal(); document.activeElement?.blur();" : ''}
  const lift = () => { const top = Math.min(...targets.map((t) => t.getBoundingClientRect().top + scrollY)); if (top > 0.5) document.body.style.marginTop = (parseFloat(getComputedStyle(document.body).marginTop) - top) + 'px'; };
  ${p.dialog ? '' : 'lift(); document.fonts.ready.then(lift);'}
})();</script>`;
    const body = piece.html.replace(/<\/body>$/, `${script}</body>`);
    put(`components/${p.id}/preview.html`, `<!-- @dsCard group="${p.group}" height=${Math.ceil(p.dialog ? piece.view : piece.height)} width=${piece.width} subtitle="${p.subtitle.replace(/"/g, '&quot;')}" -->
<!doctype html>
<html lang="en" class="${piece.htmlClass}">
<head>
<meta charset="utf-8">
<title>${p.id}</title>
${links}
</head>
${body}
</html>
`);
    put(`components/${p.id}/README.md`, `# ${p.id}\n\n${notes[p.id] ?? ''}\n`);
  }
  /* The cover wears her lettering: the same artwork the site masks, at the address its upload has here. */
  put('components/Cover/preview.html', cover.replace(/ds-file:([\w./-]+?\.(?:svg|webp|png))/g, (m, key) => { const a = assets.find((x) => x.key === key); return a ? blobUrl(a) : (problem(`the cover names ${key}, which the system does not carry`), m); }));
  for (const [group, note] of Object.entries(spec.ASSET_NOTES)) put(`assets/${group}/README.md`, `# ${group}\n\n${note}\n`);
  const groups = [...Object.keys(spec.ASSETS), 'Screens'];
  const assetGroups = {};
  for (const group of groups) {
    const entries = Object.entries(blobs).filter(([k]) => k.startsWith(`${group}/`));
    assetGroups[group] = { name: group, tile: group === 'Screens' ? 'l' : 'm', order: entries.map(([k]) => k.slice(group.length + 1)),
      files: Object.fromEntries(entries.map(([k, [blob, size, type]]) => { const name = k.slice(group.length + 1); return [name, { name, blob, size, type }]; })) };
  }
  const at = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const fresh = { v: 3, layout: 'files', createdOnFiles: { v: 1, at }, title: spec.NAME, namespace: 'PortuguesComAInes', libraries: [], sections: {},
    groups, assetGroups, blobs: {}, docs: { readme: 'project/README.md', sections: [] } };
  /* The live index's values win, in this key order; what was measured just now always replaces its own. */
  put('design-system.json', `${JSON.stringify({ ...fresh, ...index, groups, assetGroups,
    lastChange: { by: 'Dan', at, via: 'Claude Code', note: `Measured from ${source} in Chromium at 1280 x 800 and 390 x 844` } }, null, 2)}\n`);
  console.log(`wrote ${dir}`);
}

/* ---------- check: the file from disk, and the previews as Claude Design frames them ---------- */
const browser = await chromium.launch();
const look = arg('--look');
if (look) mkdirSync(look, { recursive: true });
try {
  for (const [sizeId, size] of Object.entries({ desktop: { width: 1280, height: 900 }, phone: SIZES.phone })) {
    const page = await browser.newPage({ viewport: size });
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(pathToFileURL(join(here, 'index.html')).href);
    await page.waitForFunction(() => document.documentElement.dataset.verdict, null, { timeout: 180000 });
    const r = await page.evaluate(() => ({ verdict: document.documentElement.dataset.verdict, report: window.dsReport,
      overflow: document.documentElement.scrollWidth - innerWidth, wide: [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('[data-clip]')).slice(0, 5).map((e) => e.tagName + '.' + e.className) }));
    console.log(`index.html at ${size.width}: ${r.verdict}; ${errors.length} console errors; overflow ${r.overflow}px`);
    if (errors.length) problem(`index.html at ${size.width}: ${errors.slice(0, 5).join(' | ')}`);
    if (r.overflow > 0) problem(`index.html at ${size.width} scrolls sideways by ${r.overflow}px (${r.wide.join(', ')})`);
    if (r.report?.failed?.length) problem(`index.html at ${size.width}: ${r.report.failed.join('; ')}`);
    if (look) await page.screenshot({ path: join(look, `index-${sizeId}.png`), fullPage: true });
    await page.close();
  }
  if (artifact) await checkPreviews(browser, join(artifact, 'project'), blobs);
} finally {
  await browser.close();
}
if (problems.length) { console.error(`\n${problems.length} problem(s)`); process.exitCode = 1; } else console.log('\nall checks pass');

/* Each preview inside tokens.css and bundle.css, as the Claude Design frame loads it, against the site's own fingerprint. */
async function checkPreviews(browser, dir, blobs) {
  const byBlob = Object.fromEntries(assets.filter((a) => blobs[a.key]).map((a) => [blobs[a.key][0], join(out, a.path)]));
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const blob = /^\/_blob\/(\w+)$/.exec(path);
    const file = blob ? byBlob[blob[1]] : join(dir, path);
    try {
      let body = readFileSync(file);
      if (path.endsWith('/preview.html')) body = body.toString().replace('<head>', '<head><link rel="stylesheet" href="/tokens.css"><link rel="stylesheet" href="/components/bundle.css">');
      res.writeHead(200, { 'content-type': { '.html': 'text/html', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png' }[extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${server.address().port}`;
  let matched = 0;
  for (const p of PIECES) {
    const piece = cap.pieces[p.id];
    const size = p.page.split('/')[1];
    const page = await browser.newPage({ viewport: { width: piece.width, height: p.view ?? VIEW[size] } });
    const failed = [];
    page.on('requestfailed', (r) => failed.push(r.url()));
    page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });
    page.on('pageerror', (e) => failed.push(e.message));
    await page.addInitScript(PRINT);
    await page.goto(`${base}/components/${p.id}/preview.html`, { waitUntil: 'networkidle' });
    const prints = await page.evaluate(async ({ selector }) => {
      await document.fonts.ready;
      const until = Date.now() + 6000;
      const running = () => document.getAnimations().filter((a) => Number.isFinite(a.effect?.getComputedTiming?.().endTime) && a.playState === 'running');
      while (running().length && Date.now() < until) await new Promise((r) => setTimeout(r, 200));
      for (const a of document.getAnimations()) if (!Number.isFinite(a.effect?.getComputedTiming?.().endTime)) a.cancel();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const pick = (s) => [...document.querySelectorAll(s)].find((e) => e.getClientRects().length) ?? document.querySelector(s);
      return [].concat(selector).map(pick).map((t) => window.__dsPrint(t));
    }, { selector: p.selector });
    const diff = compare(piece.prints, prints);
    if (diff.length || failed.length) problem(`preview ${p.id}: ${[...failed, ...diff].slice(0, 3).join(' | ')}`); else matched++;
    if (p.show) {
      /* Framed by more than its own boxes, the card is as tall as what it shows: measured here, where it is drawn. */
      const tall = await page.evaluate((show) => {
        const pick = (s) => [...document.querySelectorAll(s)].find((e) => e.getClientRects().length) ?? document.querySelector(s);
        const boxes = [].concat(show).map(pick).filter(Boolean).map((e) => e.getBoundingClientRect());
        return Math.ceil(Math.max(...boxes.map((b) => b.bottom)) - Math.min(...boxes.map((b) => b.top)));
      }, p.show);
      const file = join(dir, 'components', p.id, 'preview.html');
      writeFileSync(file, readFileSync(file, 'utf8').replace(/(@dsCard [^>]*?height=)\d+/, `$1${tall}`));
    }
    if (look) await page.screenshot({ path: join(look, `preview-${p.id}.png`), fullPage: true });
    await page.close();
  }
  server.close();
  console.log(`previews: ${matched}/${PIECES.length} draw exactly as the site`);

  /* tokens.css alone against the site's stylesheet: every token draws the same value. */
  const page = await browser.newPage();
  await page.setContent(`<style>${readFileSync(join(dir, 'components/bundle.css'), 'utf8').replace(/url\(\.\.\/fonts\/[^)]+\)/g, 'none')}</style><div id="site"></div><div id="ds"></div>`);
  const tokenDiffs = await page.evaluate(({ probes, tokensCss }) => {
    const scoped = tokensCss.replace(/@font-face[^}]*\}|^\.[\w-]+ \{[^}]*\}$/gm, '').replace(/:root, \[data-theme="paper"\]|:root/g, '#ds');
    document.head.insertAdjacentHTML('beforeend', `<style>${scoped}</style>`);
    const diffs = [];
    for (const [name, prop] of probes) {
      const a = document.createElement('i'), b = document.createElement('i');
      a.style.setProperty(prop, `var(--${name})`); b.style.setProperty(prop, `var(--${name})`);
      document.getElementById('site').append(a); document.getElementById('ds').append(b);
      const x = getComputedStyle(a).getPropertyValue(prop), y = getComputedStyle(b).getPropertyValue(prop);
      if (x !== y) diffs.push(`${name}: site ${x}, tokens ${y}`);
    }
    return diffs;
  }, { probes, tokensCss });
  for (const d of tokenDiffs) problem(`token ${d}`);
  console.log(`tokens: ${probes.length - tokenDiffs.length}/${probes.length} draw the site's own value`);
  await page.close();
}

function compare(want, got) {
  const diffs = [];
  if (!got || got.length !== want.length) return [`${got?.length ?? 0} targets, want ${want.length}`];
  want.forEach((rows, i) => {
    if (rows.length !== got[i].length) diffs.push(`${got[i].length} elements, want ${rows.length}`);
    rows.forEach((row, j) => {
      const g = got[i][j];
      if (!g) return;
      const off = row.findIndex((v, k) => (k >= 1 && k <= 4 ? Math.abs(v - g[k]) > 1 : v !== g[k]));
      if (off >= 0 && diffs.length < 3) diffs.push(`${row[0]} #${j} field ${off}: ${g[off]}, want ${row[off]}`);
    });
  });
  return diffs;
}
