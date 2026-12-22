/* Captures the built site (out/) in headless Chromium: each page's rendered
   markup, the values it is drawn with (getComputedStyle), the faces Chromium
   paints with, a few states, and optionally screenshots and the live site's
   values for comparison. make.mjs builds index.html from what this returns.

   Booking and Inês's schedule need the booking Worker; here they read fixed
   test fixtures (the made-up students of scripts/qa-teacher-calendar.mjs and
   the live lesson types), so nothing is written anywhere. */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../../package.json', import.meta.url));
const { chromium } = require('@playwright/test');

export const SIZES = { desktop: { width: 1280, height: 800 }, phone: { width: 390, height: 844 } };
export const NOW = '2026-12-10T10:15:00Z';

/* Every page, and what it needs before it is drawn. */
export const PAGES = [
  { id: 'home', path: '/', title: 'Home' },
  { id: 'approach', path: '/approach/', title: 'Approach' },
  { id: 'lessons', path: '/lessons/', title: 'Lessons' },
  { id: 'faq', path: '/faq/', title: 'FAQ' },
  { id: 'book', path: '/book/?view=book', title: 'Booking', fixture: 'book', ready: '#booking-calendar-weeks' },
  { id: 'schedule', path: '/schedule/', title: 'Schedule', fixture: 'schedule', ready: '.teacher-tools-panel' },
  { id: 'notfound', path: '/404.html', livePath: '/this-page-is-not-here/', title: 'Not found' },
];

/* The values the design system states, measured on each page where they show. */
export const MEASURE = {
  home: {
    body: 'body', header: '.site-header', wordmark: '.site-header .header-wordmark', 'nav-link': '.site-nav__link',
    'nav-book': '.site-nav__book', hero: '.home-hero', 'title-word': '#home-title > span:first-child',
    'title-script': '.home-title__script', 'editorial-rule': '.home-hero .editorial-rule', lead: '.home-hero__copy > p',
    'button-coral': '.home-hero .button--coral', 'button-outline-light': '.home-hero .button--outline-light',
    'principle-mark': '.principle .asset-mark', 'principle-title': '.principle h2',
    'principle-text': '.principle p', footer: '.site-footer', 'footer-wordmark': '.footer-wordmark',
    'footer-link': '.site-footer__nav a', 'footer-legal': '.site-footer__legal a', 'nav-toggle': '.nav-toggle',
  },
  approach: {
    title: '.approach-intro h1', 'title-em': '.approach-intro h1 em', intro: '.approach-intro > p',
    'item-mark': '.approach-item .asset-mark', 'item-title': '.approach-item h2', 'item-text': '.approach-item p',
    'teacher-band': '.teacher-band', 'teacher-title': '.teacher-band h2', 'callout-title': '.editorial-callout h2', eyebrow: '.eyebrow',
    'approach-splat': '.approach-intro__splat',
  },
  lessons: {
    title: '.lessons-hero h1', card: '.lesson-product', 'card-trial': '.lesson-product--trial', price: '.lesson-product__price',
    duration: '.lesson-product__duration', description: '.lesson-product__description', 'card-label': '.lesson-product .eyebrow',
    'card-mark': '.lesson-product__mark', 'card-button': '.lesson-product__link', 'closing-title': '.lessons-closing__title',
  },
  faq: {
    title: '.faq-hero h1', mark: '.faq-hero__mark', 'index-link': '.faq-index a', 'index-current': '.faq-index a[aria-current="true"]',
    'group-title': '.faq-group__header h2', question: '.faq-row summary', symbol: '.faq-row__symbol', answer: '.faq-row__answer p',
    'contact-title': '.faq-contact h2', 'button-small': '.faq-row .button--small',
  },
  notfound: { title: '.not-found-page h1' },
  book: {
    bar: '.site-header.is-bar', 'bar-title': '.site-header__title', 'bar-mark': '.site-header__mark', 'booking-title': '.booking-title--book',
    card: '.booking-card, .unified-calendar', day: '.unified-calendar__day, [class*="calendar__day"]', chosen: '[aria-pressed="true"], [aria-checked="true"]',
    'lesson-choice': '[role="radio"]', time: '.booking-time, [class*="time-slot"]', 'month-title': '.unified-calendar__month', legend: '.booking-bar legend',
  },
  schedule: {
    bar: '.site-header.is-bar', 'bar-title': '.site-header__title', tabs: '[role="tablist"]', tab: '[role="tab"]',
    'tab-current': '[role="tab"][aria-selected="true"]', panel: '.teacher-tools-panel', 'week-heading': '.teacher-week-heading',
  },
};

/* The site's own pieces: each a whole band of a page, cut out with the
   wrappers it sits in so every rule that draws it still applies. Pieces of
   one group stand together, so each group is headed once. `show` names what
   the piece is framed by where its own boxes would be cut too close: the
   wordmark is measured as its two letterings and shown on its two grounds.
   `view` is a shorter window for a piece that would grow to fill a page
   standing without its header and footer. */
export const PIECES = [
  { id: 'Wordmark', page: 'home/desktop', selector: ['.site-header__brand', '.site-footer__brand'], show: ['.site-header', '.site-footer'], group: 'Brand', subtitle: 'Her lettering: blue on the paper in the header, cream on blue in the footer' },
  { id: 'SiteHeader', page: 'home/desktop', selector: '.site-header', group: 'Frame', subtitle: 'The header on every public page: the wordmark home, the nav and its one Booking pill' },
  { id: 'AccountBar', page: 'book/desktop', selector: '.site-header.is-bar', group: 'Frame', subtitle: 'The one blue bar of booking, Your lessons and the schedule' },
  { id: 'SiteFooter', page: 'home/desktop', selector: '.site-footer', group: 'Frame', subtitle: 'The footer on blue, under every page' },
  { id: 'PhoneMenu', page: 'menu/phone', selector: '.nav-mobile', group: 'Frame', subtitle: 'The menu on a phone, open' },
  { id: 'HomeHero', page: 'home/desktop', selector: '.home-hero', view: 740, group: 'Home', subtitle: 'The home: her title, Book a lesson, and three principles on lilac' },
  { id: 'ApproachIntro', page: 'approach/desktop', selector: '.approach-composition', group: 'Approach', subtitle: 'How I teach: the title, the fan of paint and three points' },
  { id: 'TeacherBand', page: 'approach/desktop', selector: '.teacher-band', group: 'Approach', subtitle: 'Who teaches, on blue' },
  { id: 'EditorialCallout', page: 'approach/desktop', selector: '.editorial-callout', group: 'Approach', subtitle: 'A closing line and its action' },
  { id: 'LessonsHero', page: 'lessons/desktop', selector: '.lessons-hero', group: 'Lessons', subtitle: 'The lessons title beside its painted field' },
  { id: 'LessonProducts', page: 'lessons/desktop', selector: '.lesson-programme', group: 'Lessons', subtitle: 'The three lessons and their prices' },
  { id: 'LessonsClosing', page: 'lessons/desktop', selector: '.lessons-closing', group: 'Lessons', subtitle: 'The closing band on blue' },
  { id: 'FaqHero', page: 'faq/desktop', selector: '.faq-hero', group: 'FAQ', subtitle: 'The questions title and its splat' },
  { id: 'FaqReference', page: 'faq/desktop', selector: '.faq-reference', group: 'FAQ', subtitle: 'The index and one group of questions, one open' },
  { id: 'FaqContact', page: 'faq/desktop', selector: '.faq-contact', group: 'FAQ', subtitle: 'Still a question: WhatsApp and Book a lesson' },
  { id: 'BookingStep', page: 'book/desktop', selector: '.booking-composition', group: 'Booking', subtitle: 'Booking: the lesson, where, and the calendar of free days' },
  { id: 'PolicyDialog', page: 'terms/desktop', selector: 'dialog[open]', group: 'Booking', subtitle: 'Terms & privacy, the one dialog every page opens', dialog: true },
  { id: 'ScheduleWeek', page: 'schedule/desktop', selector: '.teacher-workspace', group: 'Schedule', subtitle: 'Inês’s schedule: her tabs, the lesson happening now and her week' },
  { id: 'NotFound', page: 'notfound/desktop', selector: '.not-found-page', group: 'Pages', subtitle: 'The missing page at 1280' },
];

const PROPS = ['font-family', 'font-size', 'line-height', 'font-weight', 'font-style', 'letter-spacing', 'text-transform', 'color',
  'background-color', 'background-image', 'border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius',
  'border-bottom-left-radius', 'border-top-width', 'border-top-style', 'border-top-color', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'box-shadow', 'outline-style', 'outline-width', 'outline-color', 'outline-offset', 'opacity', 'transform', 'mask-image', '-webkit-mask-image'];

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.txt': 'text/plain',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };

/* A small static server for out/, as Cloudflare Pages serves it. */
export async function serve(dir) {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '');
    let file = join(dir, path);
    try {
      if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' });
      res.end(await readFile(join(dir, '404.html')).catch(() => 'Not found'));
    }
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return { base: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

/* ---------- fixtures: the booking Worker's answers, read-only and made up ---------- */
const LESSON_TYPES = { lessonTypes: [
  { id: 'trial', slug: 'trial-lesson', name: 'Trial lesson', description: 'A full hour, not a sales call. We find out where your Portuguese is and what you want to do with it.', duration_minutes: 60, price_cents: 2000 },
  { id: 'single', slug: 'single-lesson', name: 'Single lesson', description: 'One to one, in Porto or online.', duration_minutes: 60, price_cents: 2500 },
  { id: 'long', slug: 'long-lesson', name: 'Longer lesson', description: 'An hour and a half, if you want more time to talk.', duration_minutes: 90, price_cents: 3500 },
], paymentMode: 'postpay', postpay: true, paymentReady: true, minimumNoticeHours: 14, sameDayFeeCents: 500, noShowFeeCents: 500 };

function slots() {
  const out = {};
  const day = new Date('2026-12-11T00:00:00Z');
  for (let i = 0; i < 40; i++) {
    const d = new Date(day.getTime() + i * 86400000);
    const wd = d.getUTCDay();
    if (wd === 0 || wd === 6 || i % 7 === 3) continue;
    const key = d.toISOString().slice(0, 10);
    out[key] = [9, 10, 14, 15.5, 17].filter((_, j) => (i + j) % 3 !== 0).map((h) => {
      const start = new Date(`${key}T00:00:00Z`).getTime() + h * 3600000;
      return { startAt: new Date(start).toISOString(), endAt: new Date(start + 3600000).toISOString() };
    });
  }
  return out;
}

const lesson = (id, name, start, location = 'online', minutes = 60, extra = {}) => ({
  id, reference: `TEST-${id}`, lesson_type_id: minutes === 90 ? 'long' : 'single', lesson_name: `${minutes} minutes`,
  student_name: name, student_email: `${id}@example.invalid`, student_phone: '', starts_at: start,
  ends_at: new Date(Date.parse(start) + minutes * 60000).toISOString(), status: 'confirmed', location,
  meeting_url: 'https://meet.google.com/abc-defg-hij', notes: '', same_day_change: 0, same_day_fee_status: 'not_required',
  reschedule_count: 0, payment_status: 'scheduled', attendance_status: 'expected', ...extra,
});

async function fixtures(page, kind) {
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  await page.clock.setFixedTime(new Date(NOW));
  await page.route('**/lesson-types', (r) => json(r, LESSON_TYPES));
  await page.route('**/me/recurring-rates', (r) => json(r, { rates: {} }));
  await page.route('**/availability?**', (r) => json(r, { slotsByDate: slots(), timeZone: 'Europe/Lisbon', minimumNoticeHours: 14, horizonDays: 84 }));
  if (kind !== 'schedule') return;
  await page.addInitScript(() => localStorage.setItem('ines-student-session', 'isolated-teacher-fixture'));
  const teacher = { id: 'teacher', name: 'Inês', email: 'teacher@example.invalid', phone: '', timezone: 'Europe/Lisbon', role: 'teacher' };
  const bookings = [
    lesson('now', 'Alex Moreau', '2026-12-10T10:00:00Z'),
    lesson('next', 'Sam Known', '2026-12-10T15:00:00Z', 'porto', 90),
    lesson('fri', 'Ana Martins', '2026-12-11T09:00:00Z'),
    lesson('mon', 'Sam Known', '2026-12-14T16:00:00Z', 'porto'),
    lesson('wed', 'Alex Moreau', '2026-12-16T10:00:00Z', 'online', 60, { series_id: 'weekly-alex' }),
  ];
  const students = [
    { id: 'sam', name: 'Sam Known', email: 'sam@example.invalid', phone: '+351 912 345 678', nif: '123456789', signedIn: false, hasCard: false, cardForAllLessons: false, nextLessonAt: '2026-12-10T15:00:00.000Z', upcoming: 2, unpaidUpcoming: 1, weekly: 0, hasLessons: true, lessonsTaught: 4, minutesTaught: 270, unpaidPast: 2, unpaidPastCents: 5000 },
    { id: 'alex', name: 'Alex Moreau', email: 'alex@example.invalid', phone: '', signedIn: true, hasCard: true, cardForAllLessons: true, nextLessonAt: '2026-12-16T10:00:00.000Z', upcoming: 1, unpaidUpcoming: 0, weekly: 1, hasLessons: true, lessonsTaught: 12, minutesTaught: 720 },
    { id: 'ana', name: 'Ana Martins', email: 'ana@example.invalid', phone: '', signedIn: true, hasCard: true, cardForAllLessons: true, nextLessonAt: '2026-12-11T09:00:00.000Z', upcoming: 1, unpaidUpcoming: 0, weekly: 0, hasLessons: true, lessonsTaught: 3, minutesTaught: 180 },
    { id: 'nora', name: 'Nora Lima', email: '', phone: '', nif: '', signedIn: false, awaitingWelcome: true, hasCard: false, cardForAllLessons: false, nextLessonAt: null, upcoming: 0, unpaidUpcoming: 0, weekly: 0, hasLessons: false, lessonsTaught: 0, minutesTaught: 0, prices: { 60: 2200, 90: 3300 }, ownPrices: { 60: 2200 } },
  ];
  await page.route('**/me/expressions', (r) => json(r, { expression: null, canPick: false, hasPublished: false, shuffleLabels: [] }));
  await page.route('**/me/homework', (r) => json(r, { homework: [] }));
  await page.route('**/me', (r) => json(r, { student: teacher, bookings: [], series: [] }));
  await page.route('**/admin/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (route.request().method() !== 'GET') return json(route, { ok: true });
    if (path === '/admin/availability') return json(route, { rules: [
      { id: 1, weekday: 1, start_minute: 540, last_start_minute: 1080 }, { id: 2, weekday: 2, start_minute: 540, last_start_minute: 1020 },
      { id: 3, weekday: 3, start_minute: 600, last_start_minute: 1080 }, { id: 4, weekday: 4, start_minute: 540, last_start_minute: 1020 },
      { id: 5, weekday: 5, start_minute: 540, last_start_minute: 900 },
    ], exceptions: [{ id: 1, date: '2026-12-24', kind: 'blocked', note: 'Christmas Eve' }], settings: { slotIntervalMinutes: 30, onlineOnlyPeriods: [], onlineOnlyRevision: '0' } });
    if (path === '/admin/bookings') return json(route, { bookings });
    if (path === '/admin/students') return json(route, { cardsAccepted: true, students, dismissed: [] });
    if (path === '/admin/google-calendar') return json(route, { configured: true, connected: true, email: 'teacher@example.invalid', needsReconnect: false, pending: 0 });
    if (path === '/admin/expressions') return json(route, { expressions: [], openToStudents: false });
    if (path === '/admin/expression-translations') return json(route, { translations: [], pendingCount: 0 });
    if (path === '/admin/receipts') return json(route, { month: '2026-12', receipts: [] });
    if (path === '/admin/exceptions/stretch') return json(route, { stretches: [] });
    if (path === '/admin/waitlist') return json(route, { entries: [] });
    if (path === '/admin/settings') return json(route, { settings: {} });
    if (path === '/admin/lesson-types') return json(route, { lessonTypes: [] });
    if (path === '/admin/snippets') return json(route, { snippets: [], limit: 30 });
    if (path === '/admin/series') return json(route, { series: [] });
    return json(route, {});
  });
}

/* ---------- in the page ---------- */
function settle(page) {
  return page.evaluate(async () => {
    await document.fonts.ready;
    const finite = () => document.getAnimations().filter((a) => {
      const t = a.effect?.getComputedTiming?.();
      return t && Number.isFinite(t.endTime) && a.playState === 'running';
    });
    const until = Date.now() + 6000;
    while (finite().length && Date.now() < until) await Promise.race([Promise.all(finite().map((a) => a.finished.catch(() => {}))), new Promise((r) => setTimeout(r, 500))]);
    /* The wordmark's hats hop for ever, on the wall clock: measure them at rest, as they stand without JavaScript. */
    for (const a of document.getAnimations()) if (!Number.isFinite(a.effect?.getComputedTiming?.().endTime)) a.cancel();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
}

function measure(page, selectors) {
  return page.evaluate(({ selectors, props }) => {
    const out = {};
    for (const [key, selector] of Object.entries(selectors)) {
      const el = [...document.querySelectorAll(selector)].find((e) => e.getClientRects().length) ?? document.querySelector(selector);
      if (!el) continue;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const styles = {};
      for (const p of props) {
        let v = cs.getPropertyValue(p);
        if (/image$/.test(p) && v.length > 160) v = v.slice(0, 157) + '…';
        styles[p] = v;
      }
      out[key] = { selector, rect: { x: +(r.x + scrollX).toFixed(2), y: +(r.y + scrollY).toFixed(2), w: +r.width.toFixed(2), h: +r.height.toFixed(2) }, styles };
    }
    return out;
  }, { selectors, props: PROPS });
}

/* The site's own custom properties, as the page resolves them on :root. */
function rootTokens(page) {
  return page.evaluate(() => {
    const names = new Set();
    for (const sheet of document.styleSheets) {
      let rules; try { rules = sheet.cssRules; } catch { continue; }
      const walk = (list) => { for (const rule of list) { if (rule.cssRules) walk(rule.cssRules); if (rule.selectorText === ':root' && rule.style) for (const n of rule.style) if (n.startsWith('--')) names.add(n); } };
      walk(rules);
    }
    const cs = getComputedStyle(document.documentElement);
    const raw = {};
    for (const sheet of document.styleSheets) {
      let rules; try { rules = sheet.cssRules; } catch { continue; }
      for (const rule of rules) if (rule.selectorText === ':root' && rule.style) for (const n of rule.style) if (n.startsWith('--') && !(n in raw)) raw[n] = rule.style.getPropertyValue(n).trim();
    }
    return Object.fromEntries([...names].sort().map((n) => [n, { declared: raw[n] ?? '', resolved: cs.getPropertyValue(n).trim() }]));
  });
}

/* One piece cut out with its wrappers, and the fingerprint of how it is
   drawn: every element's box, font and colours, relative to the piece. */
function isolate(page, piece) {
  return page.evaluate(({ selector }) => {
    const pick = (s) => [...document.querySelectorAll(s)].find((e) => e.getClientRects().length) ?? document.querySelector(s);
    const targets = [].concat(selector).map(pick).filter(Boolean);
    if (!targets.length) return null;
    const target = targets[0];
    /* The header and footer stay too: a page fills the window between them, so without them a piece grows. */
    const frame = [...document.querySelectorAll('.site-header, .site-footer')].filter((f) => !targets.some((t) => t.contains(f) || f.contains(t)));
    const keep = [...targets, ...frame];
    const chain = new Set();
    for (const t of keep) for (let n = t; n && n !== document.body; n = n.parentElement) chain.add(n);
    const copy = (node) => {
      if (keep.includes(node)) return node.cloneNode(true);
      const c = node.cloneNode(false);
      for (const child of node.childNodes) if (chain.has(child)) c.appendChild(copy(child));
      return c;
    };
    const body = copy(document.body);
    body.querySelectorAll('script, noscript, link, template').forEach((n) => n.remove());
    body.querySelectorAll('*').forEach((n) => { for (const a of [...n.attributes]) if (/^(data-nimg|data-precedence|data-next-|nonce$)/.test(a.name)) n.removeAttribute(a.name); });
    const r = target.getBoundingClientRect();
    return { html: body.outerHTML, htmlClass: document.documentElement.className, width: innerWidth, docHeight: document.documentElement.scrollHeight,
      rect: { w: +r.width.toFixed(2), h: +r.height.toFixed(2) }, prints: targets.map((t) => window.__dsPrint(t)) };
  }, piece);
}

/* Added to every page: the fingerprint make.mjs checks the copies against. */
export const PRINT = `window.__dsPrint = (root) => {
  const o = root.getBoundingClientRect();
  const out = [];
  for (const el of [root, ...root.querySelectorAll('*')]) {
    if (out.length >= 900) break;
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden') continue;
    out.push([el.tagName.toLowerCase() + (el.classList[0] ? '.' + el.classList[0] : ''), Math.round(r.x - o.x), Math.round(r.y - o.y), Math.round(r.width), Math.round(r.height),
      cs.fontFamily.split(',')[0].replace(/"/g, ''), cs.fontSize, cs.fontWeight, cs.color, cs.backgroundColor, cs.borderTopLeftRadius + ' ' + cs.borderBottomRightRadius]);
  }
  return out;
};`;

/* The page's markup as it stands, without its scripts: the artboards' source. */
function snapshot(page) {
  return page.evaluate(() => {
    const doc = document.documentElement.cloneNode(true);
    doc.querySelectorAll('script, noscript, link, template, next-route-announcer, [hidden][id^="S:"], meta[name="next-size-adjust"]').forEach((n) => n.remove());
    doc.querySelectorAll('*').forEach((n) => { for (const a of [...n.attributes]) if (/^(data-nimg|data-precedence|data-next-|nonce$)/.test(a.name)) n.removeAttribute(a.name); });
    return '<!doctype html>\n' + doc.outerHTML;
  });
}

async function platformFonts(page, selectors) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
  const out = {};
  for (const [key, selector] of Object.entries(selectors)) {
    try {
      const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector });
      if (!nodeId) continue;
      const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
      out[key] = fonts.map((f) => `${f.familyName}${f.isCustomFont ? ' (web font)' : ''} ×${f.glyphCount}`);
    } catch {}
  }
  await cdp.detach();
  return out;
}

export async function capture({ dir, live = false, shots = null, log = console.log } = {}) {
  const local = await serve(dir);
  const browser = await chromium.launch({ headless: true });
  const result = { version: browser.version(), measuredAt: new Date().toISOString(), now: NOW, pages: {}, heights: {}, pieces: {}, metrics: {}, tokens: null, fonts: {}, states: {}, live: {}, errors: [] };
  try {
    for (const def of PAGES) {
      for (const [sizeId, size] of Object.entries(SIZES)) {
        const context = await browser.newContext({ viewport: size, deviceScaleFactor: sizeId === 'phone' ? 3 : 2, hasTouch: sizeId === 'phone', isMobile: false, locale: 'en-GB', timezoneId: 'Europe/Lisbon' });
        const page = await context.newPage();
        page.on('pageerror', (e) => result.errors.push(`${def.id}/${sizeId}: ${e.message}`));
        await page.addInitScript(PRINT);
        if (def.fixture) await fixtures(page, def.fixture);
        await page.goto(local.base + def.path, { waitUntil: 'networkidle' });
        if (def.ready) await page.waitForSelector(def.ready, { timeout: 15000 });
        await settle(page);
        result.metrics[`${def.id}/${sizeId}`] = await measure(page, MEASURE[def.id] ?? {});
        result.pages[`${def.id}/${sizeId}`] = await snapshot(page);
        result.heights[`${def.id}/${sizeId}`] = await page.evaluate(() => document.documentElement.scrollHeight);
        for (const piece of PIECES.filter((p) => p.page === `${def.id}/${sizeId}`)) result.pieces[piece.id] = { ...piece, ...(await isolate(page, piece)) };
        if (def.id === 'home' && sizeId === 'desktop') {
          result.tokens = await rootTokens(page);
          result.fonts = await platformFonts(page, { title: '#home-title > span:first-child', script: '.home-title__script', lead: '.home-hero__copy > p', button: '.home-hero .button--coral', nav: '.site-nav__link', principle: '.principle h2', 'principle-text': '.principle p' });
        }
        if (shots) await page.screenshot({ path: `${shots}/${def.id}-${sizeId}.jpg`, type: 'jpeg', quality: 82 });
        if (shots && sizeId === 'desktop' && !def.fixture) await page.screenshot({ path: `${shots}/${def.id}-${sizeId}-full.jpg`, type: 'jpeg', quality: 76, fullPage: true });
        if (def.id === 'home' && sizeId === 'desktop') await states(page, result, shots);
        if (def.id === 'home' && sizeId === 'phone') {
          await page.click('.nav-toggle');
          await page.waitForSelector('.nav-mobile.is-open');
          await settle(page);
          result.metrics['menu/phone'] = await measure(page, { menu: '.nav-mobile.is-open', link: '.nav-mobile__link', cta: '.nav-mobile__cta', close: '.nav-mobile__close', splat: '.nav-mobile__splat' });
          result.pages['menu/phone'] = await snapshot(page);
          for (const piece of PIECES.filter((p) => p.page === 'menu/phone')) result.pieces[piece.id] = { ...piece, ...(await isolate(page, piece)) };
          if (shots) await page.screenshot({ path: `${shots}/menu-phone.jpg`, type: 'jpeg', quality: 82 });
        }
        if (def.id === 'lessons' && sizeId === 'desktop') {
          await page.click('a[data-terms-privacy]');
          await page.waitForSelector('dialog[open]');
          await settle(page);
          result.metrics['terms/desktop'] = await measure(page, { dialog: 'dialog[open]', heading: 'dialog[open] h2', close: '.policy-dialog__heading button', text: 'dialog[open] p' });
          result.pages['terms/desktop'] = await snapshot(page);
          for (const piece of PIECES.filter((p) => p.page === 'terms/desktop')) result.pieces[piece.id] = { ...piece, ...(await isolate(page, piece)) };
          if (shots) await page.screenshot({ path: `${shots}/terms-desktop.jpg`, type: 'jpeg', quality: 82 });
        }
        if (def.fixture) result.metrics[`${def.id}/${sizeId}`].classes = await page.evaluate(() => [...new Set([...document.querySelectorAll('main [class]')].flatMap((e) => [...e.classList]))].sort());
        log(`captured ${def.id} at ${size.width}`);
        await context.close();
      }
    }
    if (live) result.live = await measureLive(browser, live, log);
  } finally {
    await browser.close();
    local.close();
  }
  return result;
}

/* Hover and keyboard focus on the home, as a person meets them, each read once its transitions end:
   a button's corners take 640ms to settle, so a fixed wait caught them on the way. */
async function states(page, result, shots) {
  const pick = { 'button-coral': '.home-hero .button--coral', 'button-outline-light': '.home-hero .button--outline-light', 'nav-link': '.site-nav__link', 'nav-book': '.site-nav__book' };
  result.states.rest = await measure(page, pick);
  await page.hover('.home-hero .button--coral');
  await settle(page);
  result.states['hover-coral'] = await measure(page, { 'button-coral': pick['button-coral'] });
  if (shots) await page.locator('.home-hero__actions').screenshot({ path: `${shots}/state-hover-coral.png` });
  await page.hover('.site-nav__link >> nth=1');
  await settle(page);
  result.states['hover-nav'] = await measure(page, { 'nav-link': '.site-nav__link:hover' });
  await page.mouse.move(5, 790);
  await page.focus('.home-hero .button--coral');
  await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
  await settle(page);
  result.states['focus-coral'] = await measure(page, { focused: ':focus-visible' });
  if (shots) await page.locator('.home-hero__actions').screenshot({ path: `${shots}/state-focus-coral.png` });
}

/* The same values on portuguesewithines.com, for the public pages. */
async function measureLive(browser, origin, log) {
  const out = {};
  for (const def of PAGES.filter((p) => !p.fixture || p.id === 'book')) {
    for (const [sizeId, size] of Object.entries(SIZES)) {
      const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1, locale: 'en-GB', timezoneId: 'Europe/Lisbon' });
      const page = await context.newPage();
      const response = await page.goto(origin + (def.livePath ?? def.path), { waitUntil: 'networkidle' });
      if (def.ready) await page.waitForSelector(def.ready, { timeout: 20000 }).catch(() => {});
      await settle(page);
      const selectors = def.id === 'book' ? { bar: MEASURE.book.bar, 'bar-title': MEASURE.book['bar-title'], 'booking-title': MEASURE.book['booking-title'], 'month-title': MEASURE.book['month-title'] } : MEASURE[def.id];
      out[`${def.id}/${sizeId}`] = { status: response?.status(), metrics: await measure(page, selectors), stylesheets: await page.evaluate(() => [...document.querySelectorAll('link[rel=stylesheet]')].map((l) => new URL(l.href).pathname)) };
      log(`measured live ${def.id} at ${size.width}`);
      await context.close();
    }
  }
  return out;
}
