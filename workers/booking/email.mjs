/**
 * Transactional email.
 *
 * Resend is the provider; DRY_RUN records the message in email_log without
 * sending, so the whole flow is testable before her domain is verified.
 *
 * Sending is deliberately never allowed to fail a booking. A student who has
 * just picked a time must get a confirmed booking even if the mail provider is
 * having a bad afternoon — the failure is recorded in email_log for the
 * reconciliation sweep instead of being thrown back at them.
 */

import { isPlaceholderEmail, realEmail } from "./no-email.mjs";
import { currentTutor, tutorOf } from "./tutor.mjs";

const BRAND = {
  ink: "#1a3169",
  paper: "#f5ecd9",
  paperLight: "#fbf4e5",
  lavender: "#aaa4e6",
  lavenderInk: "#554f91",
  lavenderWash: "#dcd8f5",
  coralAction: "#b43a26",
  rule: "#ded8f0"
};

/**
 * Absolute, and on her own domain: an email is read long after it was sent and
 * far from the site, so nothing here can be a relative path. Rebuild it with
 * `npm run build:email-banner`.
 */
const bannerUrl = (tutor) => `https://${tutor.site.domain}/email/banner.png`;

/**
 * The confirm step's splat dabs, one per fact, and Google Meet's mark beside a
 * lesson's call (10 October 2026, at Dan's request). Rebuild them with
 * `npm run build:email-icons`. Decorative, so blocked images leave nothing
 * behind but the facts themselves.
 */
/** The email's images, served from the running tutor's own site like their banner. */
const emailAsset = (name) => `https://${currentTutor().site.domain}/email/${name}.png`;
const DABS = ["dab-blue", "dab-lavender", "dab-coral", "dab-ink"];
const SANS = "Montserrat,Arial,Helvetica,sans-serif";
/** One small label above a fact or a message, as the site labels its fields. */
const LABEL = `font:700 11px/1.4 ${SANS};letter-spacing:.1em;text-transform:uppercase;color:${BRAND.lavenderInk}`;
// Keep the site's shapes inline for email readers without CSS variables.
// A client without elliptical corners still gets a solid, labelled control.
const shape = {
  card: "57px 23px 52px 29px / 26px 55px 25px 49px",
  panel: "48px 20px 44px 24px / 22px 46px 21px 42px",
  button: "44px 18px 40px 22px / 20px 42px 19px 38px",
  alternate: "20px 42px 19px 38px / 44px 18px 40px 22px",
  small: "27px 11px 25px 14px / 12px 26px 12px 24px"
};
const PANEL = `border-collapse:separate;background:${BRAND.lavenderWash};border-radius:${shape.panel}`;

/** Split a formatted lesson into a date and a time, keeping its zone for grouping. */
export function splitWhen(value) {
  const match = /^(.+?) at (\d{1,2}:\d{2})(?:, (.+))?$/.exec(String(value ?? ""));
  if (!match) return { date: String(value ?? ""), time: "" };
  return {
    date: match[1].replace(/^([A-Za-z]+),/, "$1"),
    time: match[3] ? `${match[2]} · ${match[3]}` : match[2]
  };
}

// Keep the internal separator for grouping bookings on the same clock.
// Put the clock on its own line when displaying a lesson or list heading.
const clockLines = text => String(text ?? "").replace(/ · ([^·\n]+ time|UTC|GMT[+-]\d{1,2}(?::\d{2})?)$/, "\n$1");

export function lessonDateLines(when) {
  const { date, time } = splitWhen(when);
  return time ? `${date}\n${clockLines(time)}` : date;
}

function meetMark(onCoral = false) {
  return `<img src="${emailAsset("google-meet")}" width="18" height="14" alt="" style="display:inline-block;border:0;vertical-align:middle;margin-right:8px;${onCoral ? "background:#fff;border-radius:6px;padding:3px 4px" : ""}">`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Escaped, then newlines turned into line breaks.
 *
 * Four fields used to be interpolated raw so that callers could pass `<br>` —
 * which meant a student's own name, email or lesson notes went into Inês's
 * inbox as markup. She is the one person who reads every one of these, so she
 * was the one person exposed. Callers now send "\n" and get a line break;
 * anything else they send arrives as text, which is what it is.
 */
function escapeRich(value) {
  return escapeHtml(value).replace(/\r?\n/g, "<br>");
}

/*
 * Nothing left alone on a line (14 October 2026, Dan: the site's bullets and
 * calm). A date, a time and its clock, and a number and its word never break
 * inside, and a short line keeps its last two words together. HTML only: the
 * text part is exactly what the caller passed.
 *
 *   "text"  every rule: headings, intros, notes, steps, footers.
 *   "date"  all but the last two words: the date panel, where a line is a date.
 *   "row"   dates and clocks only. A row can hold a phone number, an email or a
 *           student's own notes, which the general number rule must never touch.
 */
const NBSP = "\u00a0";
function keepTogether(value, mode = "text") {
  return String(value ?? "").split(/\r?\n/).map((line) => {
    let tied = line.replace(/ · ([^·]+ time)$/, (_, clock) => `${NBSP}·${NBSP}${clock.replace(/ /g, NBSP)}`);
    if (mode !== "row") tied = tied.replace(/(\b\d{1,2}|€\d+(?:[.,]\d{2})?) (?=\S)/g, `$1${NBSP}`);
    tied = tied
      // A day keeps its month even in a row, where other numbers are left alone.
      .replace(/\b(\d{1,2}) (?=(?:January|February|March|April|May|June|July|August|September|October|November|December)\b)/g, `$1${NBSP}`)
      .replace(/\b([A-Z][a-z]+) (?=\d{4}\b)/g, `$1${NBSP}`)
      .replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun) (?=\d)/g, `$1${NBSP}`)
      // A lesson's length keeps its word, even in a row ("60 minutes").
      .replace(/\b(\d{1,3}) (?=minutes\b)/g, `$1${NBSP}`)
      .replace(/\bat (?=\d{1,2}:\d{2})/g, `at${NBSP}`);
    const last = tied.lastIndexOf(" ");
    if (mode === "text" && last > 0 && tied.length - tied.lastIndexOf(" ", last - 1) - 1 <= 30) {
      tied = `${tied.slice(0, last)}${NBSP}${tied.slice(last + 1)}`;
    }
    return tied;
  }).join("\n");
}

/** Escaped, with line breaks, kept together. */
function richTogether(value, mode = "text") {
  return escapeRich(keepTogether(value, mode)).replace(/\u00a0/g, "&nbsp;");
}

/** A fee in a footer fact reads in coral, as the site's payment facts do. */
function coralAmounts(html) {
  return html.replace(/€\d+(?:[.,]\d{2})?/g, (amount) => `<span class="pwi-amount" style="font-weight:700;color:${BRAND.coralAction};white-space:nowrap">${amount}</span>`);
}

/*
 * Dark mode (16 October 2026). The emails declare both schemes, so a client
 * that honours `prefers-color-scheme` (Apple Mail, iOS Mail, Outlook for Mac,
 * Thunderbird, Samsung) draws them on the site's dark blue with cream text
 * rather than inverting them by guesswork; Outlook.com's own dark mode is
 * steered through its `data-ogsc`/`data-ogsb` attributes. Gmail, which
 * ignores both, inverts on its own, so every coloured cell also carries a
 * `bgcolor` and every text an explicit colour: nothing inherits a background
 * that a client might change without changing the text on it.
 *
 * Phones (16 October 2026): under 480px the side margins and heading shrink
 * and the button fills the width. Clients without media queries keep the
 * fluid 560px card, which already fits a 390px screen.
 */
const DARK = {
  page: "#0f1a38",
  card: "#16264f",
  panel: "#223a73",
  text: "#f3ead7",
  heading: "#fbf4e5",
  label: "#c7c2f2",
  rule: "#34477d",
  amount: "#ff9d86"
};
const darkRules = `.pwi-page{background:${DARK.page}!important}
.pwi-card{background:${DARK.card}!important}
.pwi-panel{background:${DARK.panel}!important}
.pwi-join,.pwi-main{background:${BRAND.paperLight}!important;color:${BRAND.ink}!important}
.pwi-text{color:${DARK.text}!important}
.pwi-h1,.pwi-date{color:${DARK.heading}!important}
.pwi-label,.pwi-quiet{color:${DARK.label}!important}
.pwi-link,.pwi-secondary{background:${DARK.panel}!important;color:${DARK.heading}!important}
.pwi-rule{border-color:${DARK.rule}!important}
.pwi-amount{color:${DARK.amount}!important}
.pwi-step{background:${BRAND.lavender}!important;color:${DARK.card}!important}
.pwi-dab{filter:brightness(1.3) saturate(1.1)}`;
const STYLE = `<style>
:root{color-scheme:light dark;supported-color-schemes:light dark}
@media (prefers-color-scheme:dark){
${darkRules}
}
${darkRules.split("\n").filter((rule) => !rule.startsWith(".pwi-dab")).map((rule) => `[data-ogsc] ${rule.replace(/,/g, ",[data-ogsc] ")}`).join("\n")}
@media only screen and (max-width:480px){
.pwi-outer{padding:12px 8px 18px!important}
.pwi-pad{padding-left:18px!important;padding-right:18px!important}
.pwi-h1{font-size:22px!important}
.pwi-panel-pad{padding:16px 18px!important}
.pwi-idiom{padding:22px 74px 24px 28px!important}
.pwi-steps-head{padding:16px 18px 0!important}
.pwi-steps-item{padding-left:18px!important;padding-right:18px!important}
.pwi-btn-wrap{width:100%!important}
.pwi-btn{padding:15px 18px!important}
}
@media only screen and (max-width:360px){
.pwi-date{font-size:17px!important}
.pwi-panel-pad{padding:14px!important}
.pwi-join{padding:12px 10px!important}
}
</style>`;

/*
 * The idiom at a reminder's foot, painted (22 December 2026, Dan: "more
 * beautiful and dynamic"). The brushstroke behind it paints itself once and
 * rests (`npm run build:email-idiom`); the words are live text in the paper's
 * cream, so they come through as the paint arrives. Its cell is blue, so where
 * images are blocked it is simply cream words on blue. The hand is the site's
 * where an email app loads fonts (Apple's do), and the device's own elsewhere;
 * `@media screen` keeps Outlook for Windows from tripping over it. Gmail's dark
 * mode on an iPhone darkens the words but not the picture under them: only
 * Gmail matches `u + .pwi-page`, and the two blends turn them light again. In
 * a style of their own, as Gmail drops a whole block over one rule it dislikes.
 */
const IDIOM_BLUE = "#203e82";
const idiomStyles = () => `<style>@media screen{@font-face{font-family:'Beth Ellen';src:url(https://${currentTutor().site.domain}/email/beth-ellen.woff2) format('woff2')}}</style>
<style>u + .pwi-page .pwi-screen{background:#000;mix-blend-mode:screen}u + .pwi-page .pwi-difference{background:#000;mix-blend-mode:difference}</style>`;
const paintedIdiom = ({ phrase, gloss }, top) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;margin-top:${top}px"><tr>
              <td class="pwi-idiom" bgcolor="${IDIOM_BLUE}" background="https://${currentTutor().site.domain}/email/idiom.gif" valign="middle" height="96" style="background-color:${IDIOM_BLUE};background-image:url(https://${currentTutor().site.domain}/email/idiom.gif);background-position:center;background-repeat:no-repeat;background-size:100% 100%;border-radius:14px;padding:24px 112px 26px 38px">
                <div class="pwi-screen"><div class="pwi-difference">
                <p style="margin:0;font:400 25px/1.5 'Beth Ellen','Bradley Hand','Segoe Print',cursive;color:${BRAND.paperLight};text-wrap:balance;overflow-wrap:anywhere" lang="pt-PT">${escapeRich(phrase)}</p>
                <p style="margin:7px 0 0;font:600 14px/1.5 ${SANS};color:${BRAND.paperLight};overflow-wrap:anywhere">${richTogether(gloss)}</p>
                </div></div>
              </td>
            </tr></table>`;

const dab = (index) => `<img class="pwi-dab" src="${emailAsset(DABS[index % DABS.length])}" width="14" height="14" alt="" style="display:block;border:0">`;

/**
 * Short facts, one per row beside a dab and without a label, as the confirm
 * step's payment facts are. A table row each (never a padded div) so Outlook's
 * Word engine keeps the spacing; `dabTop` centres the 14px dab on the first line.
 */
function dabLines(lines, { font, colourClass = "pwi-text", dabTop, gap, first = 0 }) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${lines
    .map((html, index) => `
          <tr>
            <td width="28" valign="top" style="width:28px;padding:${(index ? gap : 0) + dabTop}px 0 0;line-height:0">${dab(first + index)}</td>
            <td class="${colourClass}" valign="top" style="padding:${index ? gap : 0}px 0 0;font:${font};overflow-wrap:anywhere">${html}</td>
          </tr>`)
    .join("")}</table>`;
}

export function safeMeetingLink(url) {
  return /^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(url ?? "") ? url : null;
}

function base64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** One section of the card: the same side margins everywhere, 18px between. */
const section = (html, { top = 18, align = "" } = {}) =>
  `<tr><td class="pwi-pad"${align ? ` align="${align}"` : ""} style="padding:${top}px 32px 0">${html}</td></tr>`;

/**
 * One email layout for every template, built to the constraints that bite:
 *
 * - Tables and inline styles carry the light design on their own. The one
 *   <style> block only adds dark mode and phone widths, so a client that
 *   strips it loses nothing it needs.
 * - Images are blocked by default in most clients, so the banner sits on a
 *   `bgcolor` that carries the brand on its own and has real alt text.
 * - A preheader controls the grey preview line in the inbox list. Without one,
 *   clients scrape the first visible text, which is usually the greeting.
 *
 * Sections, in order: heading and introduction, a message, the date panel, one
 * note, the facts, numbered steps, one button, one quiet link, the footer.
 */
function layout({ heading, preheader, intro, hero, heroNote, rows = [], callout, message, steps, action, link, footer, signOff = null, unsubscribeUrl = "" }, tutor) {
  // Each fact is a line beside one of the confirm step's dabs, its label small
  // above it: a list to glance down rather than a ruled table.
  //   lesson  the label is the lesson's own short date, bold and sentence case
  //           ("Tue 3 Nov, 08:00"), as the booking confirmation names a run.
  //   quiet   a value that is only a promise ("Online link will appear ...").
  //   dates   one date per line, each its own paragraph so a wrapped date still
  //           reads as one item.
  //   title   a small label over the rows beneath it, with no dab: what they
  //           are and, said once, the clock their times are on (11 November
  //           2026, Dan: "porto time can just be said once").
  //   fact    one short line beside a dab, with no label; `quiet` for a promise.
  //   link    with a Meet `url`, the call to join as its own words on any row:
  //           after a fact on its line ("Thursday 3 September, 17:30 · Join
  //           Google Meet"), or a line of its own under a lesson's facts. A fact
  //           with a `url` and no `link` is the link itself (11 November 2026).
  // Put format, length and price beside the time. Keep the original
  // rows for the text alternative and leave the receipt fields alone.
  const detail = hero && rows[0]?.withDate ? rows[0].fact : null;
  if (detail) rows = rows.slice(1);
  const reference = hero && rows.at(-1)?.label === "Reference" ? rows.at(-1).value : null;
  if (reference) rows = rows.slice(0, -1);
  // Only a single lesson can share its date panel with a call. Weekly calls
  // stay on their own dated rows. The plain text keeps the complete URLs.
  const callRow = hero && !safeMeetingLink(action?.url) && rows.find(row => row.fact && !row.link && safeMeetingLink(row.url));
  const call = hero ? safeMeetingLink(action?.url) || callRow?.url : null;
  if (callRow) rows = rows.filter(row => row !== callRow);
  const meetLink = (url, text, panel = false) =>
    `<a class="${panel ? "pwi-join" : "pwi-link"}" href="${escapeHtml(url)}" aria-label="${escapeHtml(text)}" title="${escapeHtml(text)}" style="display:inline-block;white-space:nowrap;background:${panel ? BRAND.ink : BRAND.lavenderWash};border-radius:${shape.small};padding:12px 14px;font:700 14px/20px ${SANS};color:${panel ? BRAND.paperLight : BRAND.ink};text-decoration:none">${meetMark(panel)}Join</a>`;
  function withCall(content, url, text, panel = false) {
    if (!url) return content;
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      <td valign="middle" style="font:inherit;color:inherit;overflow-wrap:anywhere">${content}</td>
      <td align="right" valign="middle" width="1" style="white-space:nowrap;padding-left:10px">${meetLink(url, text, panel)}</td>
    </tr></table>`;
  }
  let dabs = 0;
  const rowsHtml = rows.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${rows
        .map(({ label, value, url, link, lesson, quiet, dates, title, fact }, index) => {
          if (title) {
            return `
        <tr><td colspan="2" style="padding:${index ? 22 : 0}px 0 0"><p class="pwi-label" style="margin:0;${LABEL}">${escapeRich(clockLines(title))}</p></td></tr>`;
          }
          const meeting = safeMeetingLink(url);
          const valueFont = lesson || dates ? "400 14px/1.5" : "400 15px/1.5";
          const valueColour = quiet ? BRAND.lavenderInk : BRAND.ink;
          const valueClass = quiet ? "pwi-quiet" : "pwi-text";
          // Closer under its title, and one short fact closer to the last.
          // A labelled row after a titled list of facts starts a group of its own, as a title would.
          const titled = rows.slice(0, index).findLastIndex((row) => row.title);
          const endsList = !fact && titled >= 0 && rows.slice(titled + 1, index).every((row) => row.fact);
          const above = index ? (rows[index - 1].title ? 10 : endsList ? 22 : fact && rows[index - 1].fact ? 8 : 14) : 0;
          const mark = dab(dabs++);
          if (fact) {
            // Beside a call's button the line stands at its middle, and so does its dab.
            const beside = link && meeting;
            const text = link
              ? withCall(richTogether(fact, "row") + (meeting ? "" : ` · ${escapeHtml(link)}`), meeting, link)
              : meeting ? meetLink(url, fact) : richTogether(fact, "row");
            return `
        <tr>
          <td width="28" valign="${beside ? "middle" : "top"}" style="width:28px;padding:${above + (beside ? 0 : 4)}px 0 0;line-height:0">${mark}</td>
          <td class="${valueClass}" valign="top" style="padding:${above}px 0 0;font:400 15px/1.5 ${SANS};color:${valueColour};overflow-wrap:anywhere">${text}</td>
        </tr>`;
          }
          const content = dates
            ? String(value ?? "")
                .split(/\r?\n/)
                .map((line, i) => `<p class="${valueClass}" style="margin:${i ? 4 : 2}px 0 0;font:${valueFont} ${SANS};color:${valueColour};overflow-wrap:anywhere">${richTogether(line, "row")}</p>`)
                .join("")
            : `<p class="${valueClass}" style="margin:2px 0 0;font:${valueFont} ${SANS};color:${valueColour};overflow-wrap:anywhere">${
                meeting && !link ? meetLink(url, value) : richTogether(value, "row")
              }</p>${
                link && !meeting
                  ? `<p class="pwi-text" style="margin:4px 0 0;font:${valueFont} ${SANS};color:${BRAND.ink}">${escapeHtml(link)}</p>`
                  : ""
              }`;
          return `
        <tr>
          <td width="28" valign="top" style="width:28px;padding:${above + (lesson ? 3 : 1)}px 0 0;line-height:0">${mark}</td>
          <td valign="top" style="padding:${above}px 0 0">
            ${withCall(`<p class="${lesson ? "pwi-text" : "pwi-label"}" style="margin:0;${lesson ? `font:600 15px/20px ${SANS};color:${BRAND.ink}` : LABEL}">${lesson ? escapeRich(clockLines(label)) : escapeHtml(label)}</p>
            ${content}`, link && meeting, link)}
          </td>
        </tr>`;
        })
        .join("")}</table>`
    : "";
  const when = hero ? splitWhen(hero) : null;
  const [hour, zone] = clockLines(when?.time).split("\n");
  const timeBlock = hour ? `<p class="pwi-text" style="margin:5px 0 0;font:700 18px/1.25 ${SANS};color:${BRAND.ink}">${escapeHtml(hour)}</p>${
    zone ? `<p class="pwi-text" style="margin:1px 0 0;font:400 14px/1.4 ${SANS};color:${BRAND.ink}">${escapeHtml(zone)}</p>` : ""
  }` : "";
  // Coral only books or pays, as on the site; any other main button is blue.
  function button(item, secondary = false) {
    const quiet = secondary || item.secondary;
    const colour = quiet ? BRAND.lavenderWash : item.coral ? BRAND.coralAction : BRAND.ink;
    const radius = quiet ? shape.alternate : shape.button;
    const ink = quiet ? BRAND.ink : BRAND.paperLight;
    const icon = safeMeetingLink(item.url) ? meetMark(!quiet) : "";
    return section(`<table class="pwi-btn-wrap" role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:separate">
          <tr><td bgcolor="${colour}" style="background:${colour};border-radius:${radius}" align="center">
            <a class="pwi-btn${quiet ? " pwi-secondary" : item.coral ? "" : " pwi-main"}" href="${escapeHtml(item.url)}" style="display:block;padding:15px 30px;font:700 15px/1.2 ${SANS};color:${ink};text-decoration:none;border-radius:${radius}">${icon}${escapeHtml(item.label)}</a>
          </td></tr>
        </table>`, { top: secondary ? 10 : 20, align: "center" });
  }
  const footerLink = `display:inline-block;margin-top:4px;background:${BRAND.lavenderWash};color:${BRAND.ink};padding:12px 15px;font-weight:600;border-radius:${shape.small};text-decoration:none`;
  const footerFont = `400 13px/1.6 ${SANS};color:${BRAND.lavenderInk}`;

  return `<!doctype html>
<html lang="en" dir="ltr" xmlns="http://www.w3.org/1999/xhtml"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="format-detection" content="telephone=no,date=no,address=no,email=no">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escapeHtml(heading)}</title>
${STYLE}${signOff?.phrase && signOff?.gloss ? idiomStyles() : ""}
</head>
<body class="pwi-page" style="margin:0;padding:0;background:${BRAND.paper};-webkit-text-size-adjust:100%;text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;font-size:1px;line-height:1px;mso-hide:all">${escapeHtml(
    preheader ?? ""
  )}</div>
<table class="pwi-page" role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${BRAND.paper}" style="background:${BRAND.paper};border-collapse:collapse">
  <tr><td class="pwi-outer" align="center" style="padding:28px 14px 40px">
    <table class="pwi-card" role="article" aria-label="${escapeHtml(heading)}" width="560" cellpadding="0" cellspacing="0" bgcolor="${BRAND.paperLight}" style="width:100%;max-width:560px;border-collapse:separate;background:${BRAND.paperLight};border-radius:${shape.card};overflow:hidden">

      <tr><td bgcolor="${BRAND.ink}" style="background:${BRAND.ink};line-height:0">
        <img src="${bannerUrl(tutor)}" width="560" alt="${escapeHtml(tutor.brand)}" style="display:block;width:100%;max-width:560px;height:auto;min-height:52px;border:0;text-align:center;color:${BRAND.paperLight};font:600 17px/52px ${SANS}">
      </td></tr>

      ${section(`<h1 class="pwi-h1" style="margin:0;font:600 24px/1.25 ${SANS};letter-spacing:-.01em;color:${BRAND.ink};overflow-wrap:anywhere">${richTogether(heading)}</h1>
        <p class="pwi-text" style="margin:8px 0 0;font:400 15px/1.5 ${SANS};color:${BRAND.ink};overflow-wrap:anywhere">${richTogether(intro)}</p>`, { top: 22 })}

      ${message?.body?.trim()
        ? section(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">
          <tr><td width="28" valign="top" style="width:28px;padding:1px 0 0;line-height:0">${dab(1)}</td>
          <td valign="top" style="overflow-wrap:anywhere;word-break:break-word">
            <p class="pwi-label" style="margin:0;${LABEL}">${escapeHtml(message.label)}</p>
            <p class="pwi-text" style="margin:8px 0 0;font:400 15px/1.65 ${SANS};color:${BRAND.ink}">${escapeRich(message.body)}</p>
          </td></tr>
        </table>`) : ""}

      ${
        when
          ? section(`<table class="pwi-panel" role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${BRAND.lavenderWash}" style="${PANEL}">
          <tr><td class="pwi-panel-pad" style="padding:18px 22px;overflow-wrap:anywhere">
            <p class="pwi-date" style="margin:0;font:600 19px/1.35 ${SANS};color:${BRAND.ink}">${richTogether(when.date, "date")}</p>
            ${withCall(timeBlock, call, callRow?.fact || action?.label, true)}
            ${detail ? `<p class="pwi-text" style="margin:8px 0 0;font:400 15px/1.4 ${SANS};color:${BRAND.ink}">${richTogether(detail, "row").replace(/ · (?=€)/, "&nbsp;·&nbsp;")}</p>` : ""}
            ${
              // The student's own time, a labelled fact inside the panel (Inês's copies).
              heroNote
                ? `<p class="pwi-label" style="margin:14px 0 0;${LABEL}">${escapeHtml(heroNote.label)}</p>
            <p class="pwi-text" style="margin:2px 0 0;font:400 14px/1.5 ${SANS};color:${BRAND.ink}">${richTogether(clockLines(heroNote.value), "date")}</p>`
                : ""
            }
          </td></tr>
        </table>`)
          : ""
      }

      ${
        // One note is one coral dab, not a second panel: the lesson's date is the panel.
        callout ? section(dabLines([richTogether(callout)], { font: `400 15px/1.6 ${SANS};color:${BRAND.ink}`, dabTop: 5, gap: 0, first: 2 })) : ""
      }

      ${rowsHtml ? section(rowsHtml) : ""}

      ${
        // What to do next, numbered, right above the one button that does it
        // (12 October 2026, Dan: the first email a student Inês brings gets
        // should be beautiful and simple to understand).
        steps?.items?.length
          ? section(`<table class="pwi-panel" role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${BRAND.lavenderWash}" style="${PANEL}">
          <tr><td class="pwi-steps-head" style="padding:18px 22px 0">
            <p class="pwi-date" style="margin:0;font:600 16px/1.4 ${SANS};color:${BRAND.ink}">${escapeHtml(steps.title)}</p>
          </td></tr>
          ${steps.items
            .map(
              (item, index) => `<tr><td class="pwi-steps-item" style="padding:10px 22px ${index === steps.items.length - 1 ? 18 : 0}px">
            <table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr>
              <td width="26" valign="top" style="width:26px;padding-top:1px">
                <table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:separate"><tr>
                  <td class="pwi-step" width="22" height="22" align="center" bgcolor="${BRAND.ink}" style="width:22px;height:22px;background:${
                    BRAND.ink
                  };border-radius:11px;font:700 12px/22px ${SANS};color:#ffffff">${index + 1}</td>
                </tr></table>
              </td>
              <td class="pwi-text" valign="top" style="padding-left:10px;font:400 15px/1.55 ${SANS};color:${BRAND.ink};overflow-wrap:anywhere">${richTogether(item)}</td>
            </tr></table>
          </td></tr>`
            )
            .join("")}
        </table>`)
          : ""
      }

      ${action && action.url !== call ? button(action) : ""}
      ${link ? button(link, true) : ""}
      ${reference ? section(`<p class="pwi-quiet" style="margin:0;font:400 13px/1.5 ${SANS};color:${BRAND.lavenderInk};overflow-wrap:anywhere">Reference <strong>${escapeHtml(reference)}</strong></p>`, { top: 14 }) : ""}

      <tr><td class="pwi-pad" style="padding:20px 32px 22px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">
          <tr><td class="pwi-rule" style="border-top:1px solid ${BRAND.rule};padding-top:14px">
            ${
              // Short facts are the confirm step's dabs; a sign-off stays a sentence.
              Array.isArray(footer)
                ? dabLines(footer.filter(Boolean).map((fact) => coralAmounts(richTogether(fact))), { font: footerFont, colourClass: "pwi-quiet", dabTop: 3, gap: 8 })
                : footer
                  ? `<p class="pwi-quiet" style="margin:0;font:${footerFont};overflow-wrap:anywhere">${richTogether(footer)}</p>`
                  : ""
            }
            ${
              signOff?.phrase && signOff?.gloss
                ? paintedIdiom(signOff, footer && footer.length ? 18 : 0)
                : ""
            }
            <p class="pwi-quiet" style="margin:${(footer && footer.length) || (signOff?.phrase && signOff?.gloss) ? 12 : 0}px 0 0;font:${footerFont}">
              <a class="pwi-link" href="https://${tutor.site.domain}" style="${footerLink}">${tutor.site.domain}</a>${
                unsubscribeUrl
                  ? ` <a class="pwi-link" href="${escapeHtml(unsubscribeUrl)}" style="${footerLink}">Unsubscribe</a>`
                  : ""
              }
            </p>
          </td></tr>
        </table>
      </td></tr>

    </table>
  </td></tr>
</table>
</body></html>`;
}

/*
 * The text alternative. These values are what the caller passed — plain text
 * with newlines — not markup, so nothing here strips tags: doing so quietly
 * deleted anything a student had written between angle brackets, including part
 * of an address, from the text part while the HTML part showed it correctly.
 */
function plainText({ heading, intro, hero, heroNote, rows = [], callout, message, steps, action, link, footer, signOff = null, unsubscribeUrl = "" }, tutor) {
  const clean = (value) => String(value ?? "").trim();
  const lines = [heading, "", clean(intro)];
  if (message?.body?.trim()) lines.push("", clean(message.label), clean(message.body));
  // heroNote already names its clock ("Jessica’s time: …"), so it stands on its own line.
  if (hero) {
    lines.push("", lessonDateLines(hero), ...(heroNote ? [`${heroNote.label}: ${clockLines(heroNote.value)}`] : []));
  }
  if (callout) lines.push("", clean(callout));
  if (rows.length) {
    lines.push("");
    for (const { label, value, url, link, title, fact, lesson } of rows) {
      const meeting = `${link ? ` · ${link}` : ""}${safeMeetingLink(url) ? `: ${url}` : ""}`;
      if (title) lines.push(...(lines[lines.length - 1] === "" ? [] : [""]), clockLines(title));
      else if (fact) lines.push(`${clean(fact)}${meeting}`);
      else lines.push(`${lesson ? clockLines(label) : label}: ${clean(value)}${meeting}`);
    }
  }
  if (steps?.items?.length) lines.push("", steps.title, ...steps.items.map((item, index) => `${index + 1}. ${clean(item)}`));
  if (action) lines.push("", `${action.label}: ${action.url}`);
  if (link) lines.push("", `${link.label}: ${link.url}`);
  lines.push("", clean([].concat(footer ?? "").filter(Boolean).join(" ")));
  if (signOff?.phrase && signOff?.gloss) lines.push("", clean(signOff.phrase), clean(signOff.gloss));
  lines.push(tutor.site.domain);
  if (unsubscribeUrl) lines.push(`Unsubscribe: ${unsubscribeUrl}`);
  return lines.join("\n");
}

export function renderEmail(content, tutor = currentTutor()) {
  return { html: layout(content, tutor), text: plainText(content, tutor) };
}

/**
 * Sends, or records the attempt. Never throws: callers treat email as
 * best-effort and the log is the audit trail.
 */
// Resend retains idempotency keys for 24 hours. Leave a full hour of margin,
// never extend the first attempt, and use the exact saved bytes on every retry.
const EMAIL_RETRY_MS = 23 * 3600000;
const EMAIL_LEASE_MS = 120000;
export const EMAIL_MAX_ATTEMPTS = 8;
const EMAIL_BASE_RETRY_MINUTES = 5;
const EMAIL_MAX_RETRY_MINUTES = 360;

/** Exponential retry delay: 5m -> 10m -> 20m -> 40m -> 80m -> 160m -> 320m -> 6h cap. */
export function emailBackoffMs(attempts) {
  const count = Math.max(1, Number(attempts) || 1);
  return Math.min(EMAIL_BASE_RETRY_MINUTES * (2 ** (count - 1)), EMAIL_MAX_RETRY_MINUTES) * 60000;
}

export const LIFECYCLE_EMAIL_KINDS = [
  "student_booked", "student_rescheduled", "student_cancelled", "teacher_booked", "teacher_rescheduled", "teacher_cancelled",
  "student_series_booked", "student_series_moved", "student_series_cancelled",
  "teacher_series_booked", "teacher_series_moved", "teacher_series_cancelled", "teacher_series_extended",
];
// Not `same_day_fee_status`: no lesson email says where a late fee's payment
// has got to (that it applies comes from `same_day_change`), and the fee is
// charged beside the late cancellation's or move's own email. The charge
// moving it on left that email's snapshot stale before it was claimed, so it
// was never sent or retried, to the student or to Inês.
const lifecycleFields = [
  "id", "reference", "sequence", "status", "lesson_type_id", "student_id", "student_name", "student_email",
  "student_phone", "student_timezone", "location", "notes", "starts_at", "ends_at", "amount_cents", "payment_status",
  "payment_consent_version", "same_day_change", "same_day_fee_cents", "attendance_status", "cancellation_message",
];
export const emailLifecycle = rows => rows.map(row => Object.fromEntries(lifecycleFields.map(field => [field, row[field] ?? null])));

/** Every lesson and financial fact conveyed by this exact saved body must still match. */
export function emailLifecycleMatchesSql(alias = "email_log") {
  const validArray = `CASE WHEN json_valid(${alias}.lifecycle_json) THEN
    CASE WHEN json_type(${alias}.lifecycle_json) = 'array' THEN ${alias}.lifecycle_json ELSE '[]' END ELSE '[]' END`;
  const memberObject = "CASE WHEN member.type = 'object' THEN member.value ELSE '{}' END";
  return `(json_array_length(${validArray}) > 0
    AND json_extract(${validArray}, '$[0].id') = ${alias}.booking_id
    AND NOT EXISTS (SELECT 1 FROM json_each(${validArray}) member
      LEFT JOIN bookings current_lesson ON current_lesson.id = json_extract(${memberObject}, '$.id')
      WHERE current_lesson.id IS NULL OR NOT (${lifecycleFields.map(field => `current_lesson.${field} IS json_extract(${memberObject}, '$.${field}')`).join(" AND ")})))`;
}

async function unconfirmedEmail(env, dedupeKey, reason) {
  await env.DB.prepare(`UPDATE email_log SET status = 'unconfirmed', error = ?, request_json = NULL, lifecycle_json = NULL,
    send_claim_id = NULL, send_claim_until = NULL, next_retry_at = NULL WHERE dedupe_key = ? AND status IN ('pending', 'failed')`)
    .bind(reason, dedupeKey).run();
  console.warn("email-manual-reconciliation-required", dedupeKey);
  return { ok: false, manualReview: true, error: reason };
}

/** Purge sensitive bodies even when a superseded message is no longer eligible to retry. */
export async function purgeExpiredEmailPayloads(env) {
  const now = new Date().toISOString();
  const cutoff = new Date(Date.now() - EMAIL_RETRY_MS).toISOString();
  const legacyLifecycle = `lifecycle_json IS NULL AND kind IN (${LIFECYCLE_EMAIL_KINDS.map(kind => `'${kind}'`).join(", ")})`;
  const exhausted = `(attempts >= ${EMAIL_MAX_ATTEMPTS} AND (send_claim_until IS NULL OR send_claim_until <= ?2))`;
  await env.DB.prepare(`UPDATE email_log SET status = CASE WHEN status IN ('pending', 'failed') THEN 'unconfirmed' ELSE status END,
    error = CASE WHEN status IN ('pending', 'failed') THEN
      CASE WHEN request_json IS NULL THEN 'Legacy email delivery requires manual reconciliation.'
      WHEN ${legacyLifecycle} THEN 'Legacy lesson email requires manual reconciliation.'
      WHEN ${exhausted} THEN 'Email retry limit reached; reconcile delivery manually.'
      ELSE 'Email retry window elapsed; reconcile delivery manually.' END ELSE error END,
    request_json = NULL, lifecycle_json = NULL, send_claim_id = NULL, send_claim_until = NULL, next_retry_at = NULL
    WHERE (request_json IS NOT NULL AND (created_at <= ?1 OR status IN ('sent', 'dry-run', 'unconfirmed')))
      OR ((request_json IS NULL OR (${legacyLifecycle}) OR ${exhausted}) AND status IN ('pending', 'failed'))`)
    .bind(cutoff, now).run();
}

/** Retry one saved message only after its lifecycle owner has revalidated it. */
export async function retryEmail(env, dedupeKey, authorization = null, { respectBackoff = true, backoffNow = null } = {}) {
  await authorization?.assert();
  const row = await env.DB.prepare("SELECT * FROM email_log WHERE dedupe_key = ?").bind(dedupeKey).first();
  if (!row) return { ok: false, error: "Email delivery record not found." };
  if (row.status === "sent" || row.status === "dry-run") return { ok: true, skipped: "already-sent" };
  if (row.status === "unconfirmed") return { ok: false, manualReview: true, error: row.error };
  if (!row.request_json) return unconfirmedEmail(env, dedupeKey, "Legacy email delivery requires manual reconciliation.");
  if (LIFECYCLE_EMAIL_KINDS.includes(row.kind) && !row.lifecycle_json) {
    return unconfirmedEmail(env, dedupeKey, "Legacy lesson email requires manual reconciliation.");
  }
  const now = new Date().toISOString();
  const retryClock = backoffNow instanceof Date ? backoffNow.toISOString() : (typeof backoffNow === "string" && backoffNow ? backoffNow : now);
  const cutoff = new Date(Date.now() - EMAIL_RETRY_MS).toISOString();
  if (row.created_at <= cutoff || (row.first_attempt_at && row.first_attempt_at <= cutoff)) {
    return unconfirmedEmail(env, dedupeKey, "Email retry window elapsed; reconcile delivery manually.");
  }
  const priorAttempts = Number(row.attempts ?? 0);
  if (priorAttempts >= EMAIL_MAX_ATTEMPTS) {
    if (!row.send_claim_until || row.send_claim_until <= now) {
      return unconfirmedEmail(env, dedupeKey, "Email retry limit reached; reconcile delivery manually.");
    }
    return { ok: false, pending: true, error: "Email delivery is in progress." };
  }
  if (respectBackoff && row.status === "failed" && row.next_retry_at && row.next_retry_at > retryClock) {
    return { ok: false, pending: true, error: "Email retry is waiting for backoff." };
  }
  let request;
  try {
    request = JSON.parse(row.request_json);
    if (typeof request?.text !== "string") throw new Error("Missing email text.");
  } catch {
    return unconfirmedEmail(env, dedupeKey, "Saved email payload is invalid; reconcile delivery manually.");
  }
  // Lifecycle owners may only mark the room URL this exact saved body conveys.
  const meetingUrls = [...new Set(Array.from(request.text.matchAll(
    /(?:^|[\s<(])(https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3})(?=$|[\s>)\],;!])/g
  ), match => match[1]))];
  const dryRun = !env.RESEND_API_KEY || env.EMAIL_DRY_RUN === "1";
  if (dryRun && row.first_attempt_at) return { ok: false, pending: true, error: "Live email retries are paused." };
  const claimId = crypto.randomUUID();
  const claimed = await env.DB.prepare(`UPDATE email_log SET status = 'pending', error = NULL,
    first_attempt_at = COALESCE(first_attempt_at, ?), send_claim_id = ?, send_claim_until = ?,
    attempts = attempts + 1, next_retry_at = NULL
    WHERE dedupe_key = ? AND status IN ('pending', 'failed') AND request_json IS NOT NULL
      AND created_at > ? AND (first_attempt_at IS NULL OR first_attempt_at > ?)
      AND (send_claim_until IS NULL OR send_claim_until <= ?)
      AND attempts < ?
      AND (? = 1 OR status = 'pending' OR next_retry_at IS NULL OR next_retry_at <= ?)
      AND (lifecycle_json IS NULL OR ${emailLifecycleMatchesSql()}) AND (${authorization?.sql ?? "1"})`)
    .bind(now, claimId, new Date(Date.now() + EMAIL_LEASE_MS).toISOString(), dedupeKey, cutoff, cutoff, now, EMAIL_MAX_ATTEMPTS, respectBackoff ? 0 : 1, retryClock, ...(authorization?.values ?? [])).run();
  await authorization?.assert();
  if (!(claimed?.meta?.changes > 0)) return { ok: false, pending: true, error: "Email delivery is in progress." };

  const attemptNumber = priorAttempts + 1;

  if (dryRun) {
    await env.DB.prepare(`UPDATE email_log SET status = 'dry-run', request_json = NULL, lifecycle_json = NULL, send_claim_id = NULL, send_claim_until = NULL, next_retry_at = NULL
      WHERE dedupe_key = ? AND send_claim_id = ?`).bind(dedupeKey, claimId).run();
    console.log(JSON.stringify({ dryRun: true, to: row.recipient, subject: request.subject, kind: row.kind,
      calendar: request.attachments?.[0]?.content_type?.match(/method=([^;]+)/)?.[1] ?? null }));
    return { ok: true, dryRun: true, meetingUrls };
  }

  try {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(dedupeKey));
    const idempotencyKey = `ines-email:${Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("")}`;
    await authorization?.assert();
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST", redirect: "manual", signal: AbortSignal.timeout(30000),
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
      body: row.request_json,
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(String(payload.message ?? `HTTP ${response.status}`));
    if (typeof payload.id !== "string" || !payload.id) throw new Error("The email service returned no delivery id.");
    await env.DB.prepare(`UPDATE email_log SET status = 'sent', provider_id = ?, request_json = NULL, lifecycle_json = NULL,
      send_claim_id = NULL, send_claim_until = NULL, next_retry_at = NULL WHERE dedupe_key = ? AND send_claim_id = ?`)
      .bind(payload.id, dedupeKey, claimId).run();
    return { ok: true, id: payload.id, meetingUrls };
  } catch (error) {
    const message = String(error?.message ?? error).slice(0, 400);
    if (attemptNumber >= EMAIL_MAX_ATTEMPTS) {
      const reason = `Email retry limit reached (${EMAIL_MAX_ATTEMPTS} attempts); reconcile delivery manually: ${message}`.slice(0, 400);
      await env.DB.prepare(`UPDATE email_log SET status = 'unconfirmed', error = ?1, request_json = NULL, lifecycle_json = NULL,
        send_claim_id = NULL, send_claim_until = NULL, next_retry_at = NULL WHERE dedupe_key = ?2 AND send_claim_id = ?3`)
        .bind(reason, dedupeKey, claimId).run().catch(() => {});
      console.warn("email-manual-reconciliation-required", dedupeKey);
      return { ok: false, manualReview: true, error: message };
    }
    const nextRetryAt = new Date(Date.now() + emailBackoffMs(attemptNumber)).toISOString();
    // If this write also fails, the pending lease expires and the same exact
    // provider request is recovered. A pending row is never reported as sent.
    await env.DB.prepare(`UPDATE email_log SET status = 'failed', error = ?1, send_claim_id = NULL, send_claim_until = NULL, next_retry_at = ?4
      WHERE dedupe_key = ?2 AND send_claim_id = ?3`).bind(message, dedupeKey, claimId, nextRetryAt).run().catch(() => {});
    return { ok: false, error: message };
  }
}

export async function deliver(env, { to, subject, content, calendar, dedupeKey, bookingId, kind, replyTo, lifecycle = null, authorization = null, headers = null, respectBackoff = false, backoffNow = null }) {
  if (isPlaceholderEmail(to)) return { ok: true, skipped: "no-email-yet" };
  try {
    await authorization?.assert();
    replyTo = realEmail(replyTo);
    const tutor = tutorOf(env);
    const { html, text } = renderEmail(content, tutor);
    const extraHeaders = headers && typeof headers === "object" && Object.keys(headers).length ? headers : null;
    const request = JSON.stringify({
      from: tutor.site.mailFrom, to: [to], subject, html, text,
      ...(replyTo ? { reply_to: [replyTo] } : {}),
      ...(extraHeaders ? { headers: extraHeaders } : {}),
      ...(calendar ? { attachments: [{ filename: "lesson.ics", content: base64(calendar.body), content_type: `text/calendar; charset=utf-8; method=${calendar.method}` }] } : {}),
    });
    await env.DB.prepare(`INSERT INTO email_log (booking_id, kind, recipient, dedupe_key, status, created_at, request_json, lifecycle_json)
      SELECT ?, ?, ?, ?, 'pending', ?, ?, ? WHERE (${authorization?.sql ?? "1"}) ON CONFLICT(dedupe_key) DO NOTHING`)
      .bind(bookingId ?? null, kind, to, dedupeKey, new Date().toISOString(), request, lifecycle ? JSON.stringify(lifecycle) : null, ...(authorization?.values ?? [])).run();
    const row = await env.DB.prepare("SELECT recipient, status FROM email_log WHERE dedupe_key = ?").bind(dedupeKey).first();
    if (row?.recipient !== to && ["pending", "failed"].includes(row?.status)) {
      return unconfirmedEmail(env, dedupeKey, "Email recipient changed; reconcile the earlier attempt manually.");
    }
    return await retryEmail(env, dedupeKey, authorization, { respectBackoff, backoffNow });
  } catch (error) {
    const message = String(error?.message ?? error);
    console.error("email-log-write", kind, message);
    return { ok: false, error: message };
  }
}
