#!/usr/bin/env node
/* ---- a design system as a page that opens anywhere ---- (19 Nov 2026)

   Dan, of design systems kept as pages on two Claude accounts: "can we
   ensure we have a single design system? having this all spread across
   acounts feels wrong", "bring it in unison and not locked in". A design
   system is a folder of plain files in its repository, and this draws that
   folder as one page any browser opens from disk, with no account, no
   server and nothing of its own: the cover, the brand book and its pages,
   every token on each ground, each component as its real markup under the
   product's own stylesheet, and the pictures.

     node design/system/make/site.mjs
         in a product, find its single design/claude-design/index.html.
         Use the product's own refresh command to update that file.
     node site.mjs --system DIR [--out OUT]
         for standalone systems, draw DIR in a separate output folder.
         Product exports for testing belong outside the design folder.
     node site.mjs --system DIR --brief FILE [--check]
         compiles DIR into one compact, deterministic Markdown design brief at
         FILE (ready for Claude Design or any AI chat); --check (or
         --brief-check FILE) verifies FILE matches DIR and exits 1 on drift.
         Only an earlier generated brief may be replaced.

   Standalone exports are temporary. Keep the product reference in Git.

   THE SAME FILE SERVES EVERY REPOSITORY. Its home is
   dakibwa/design-system-page: change it there first, then copy it into each
   repository again, unchanged. It has no dependencies and reads nothing but
   the system's folder:

     README.md                       the brand book; other *.md are its pages
     tokens.json                     {color:{themes,tokens}, type:{fonts,families,groups},
                                      <family>:{tokens}} with {name,value,usage} entries
     tokens.css                      optional; compiled from tokens.json when absent. A
                                      "format": 2 system is always compiled, and a preview
                                      gets only its "var" tokens and no type-style classes
     components/<Name>/preview.html  line 1 `<!-- @dsCard group="…" height=… width=… subtitle="…" -->`,
                                      then a small document of real markup
     components/<Name>/README.md     its card
     components/bundle.css, bundle.js, lib/*.js    loaded into every preview when present
     assets/<Group>/                 pictures, and a README.md
     fonts/                          the faces tokens.json names
     page.json                       optional: how this page presents the system (below)

   Any of these may be a link to a file kept elsewhere in the same repository, so a
   logo or a stylesheet the product already serves is never kept twice.

   A system is read by agents more than by people (Dan, 20 Nov 2026: "the system is
   for agents remember not me"). check.mjs, beside this file, says whether what an
   agent would copy from it is true of the product's code.

   THE FORMAT, IN SHORT (full text: dakibwa/design-system-page, design/README.md)
     tokens.json   "format": 2 once the system follows this.
                   "source": {"styles": [...]}  the product's own stylesheets:
                   together these must supply CSS (HTML contributes style blocks).
                   a variable or class exists only if one of them defines it.
                   each token, or its family: "write":
                     "var"    type var(--name); the stylesheet defines --name
                     "value"  no variable: type the value ("in": where it is typed)
                     "never"  code or data makes it ("from": path#symbol;
                              "via": the component to use to show it)
                   a token whose value is {other} is written as that token is.
                   a type style is not a class unless "selector" says so.
     README.md     opens with: Signature, How it is written, Where things are,
                   Rules, Who wins, Before you finish. Then the brand book.
     components/<Name>/README.md   Write, Parts, States, Tokens, Rules, Source.
     components/<Name>/preview.html   the product's markup lies between
                   <!-- product --> and <!-- /product -->; ds- classes are the frame.
                   a preview made only of pictures of the product needs no marks.
                   relative images must travel with the exported system.
     a rule        "- **id** sentence."  then, optionally,
                   "  - check: forbid|require `pattern` in `glob`"
     who wins      Dan's latest word; then the code on what exists; then this
                   folder on what is meant; other documents are background. */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, cpSync, rmSync, lstatSync, mkdtempSync, realpathSync, renameSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep, isAbsolute } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = k => { const i = args.indexOf(k); if (i < 0) return false; args.splice(i, 1); return true; };
const named = k => {
  const i = args.indexOf(k);
  if (i < 0) return null;
  const val = args[i + 1];
  if (val == null || val.startsWith('--')) throw new Error(`${k} requires a path`);
  args.splice(i, 2);
  return val;
};
const SYSTEM = named('--system');
const BRIEF_CHECK = named('--brief-check');
const BRIEF = BRIEF_CHECK || named('--brief');
const CHECK = Boolean(BRIEF_CHECK) || flag('--check');
const OUTARG = named('--out') || args[0];
if (CHECK && !BRIEF) throw new Error('--check requires --brief <file>');
if (BRIEF && OUTARG) throw new Error('use either --out (page) or --brief (design brief), not both');
const native = !SYSTEM && !BRIEF && existsSync(join(HERE, 'build.mjs'));
const SOURCE = realpathSync(resolve(SYSTEM || join(HERE, '..', 'project')));
if (!existsSync(join(SOURCE, 'tokens.json')) && !existsSync(join(SOURCE, 'README.md'))) throw new Error(`no design system in ${SOURCE}`);

// Resolve existing parents too, so an alias cannot put the output inside its source.
function canonical(dir) {
  return lstatSync(dir, { throwIfNoEntry: false }) ? realpathSync(dir) : join(canonical(dirname(dir)), basename(dir));
}
function contains(parent, child) {
  const path = relative(parent, child);
  return path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path);
}

/* ---- portable design brief (--brief FILE [--check]) ---- */
const briefMark = 'Compiled by `site.mjs --brief`; do not edit by hand.';
function generatedBrief(text) {
  // Recognise the heading and final source line of briefs already in circulation.
  if (!/^# .+ — Design Brief\r?\n/.test(text)) return false;
  const footer = text.trimEnd().split('\n').at(-1);
  return footer.startsWith('> Canonical source: `') && footer.endsWith(briefMark);
}
function compileBrief(sourceDir) {
  const hasIn = (...p) => existsSync(join(sourceDir, ...p));
  const readIn = (...p) => readFileSync(join(sourceDir, ...p), 'utf8').replace(/\r/g, '');
  const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const section = (text, heading) => {
    const m = new RegExp(`^## ${escRe(heading)}[ \\t]*\\n([\\s\\S]*?)(?=^## )`, 'm').exec(text + '\n## \n');
    return m ? m[1].trim() : '';
  };
  const stripMeta = s => String(s ?? '')
    .replace(/\s*\((?:[^()]*["“”][^()]*|(?:`?(?:Dan\b|AGENTS\.md|README\b|\d+-[a-z0-9-]+\.md)`?|On \d+)[^()]*)\)/g, '')
    .replace(/\s*\(\s*\)/g, '')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  const leadOf = src => {
    const after = src.replace(/^[\s\S]*?^# .*$/m, '').replace(/^\s+/, '');
    const m = /^(?!#)([\s\S]*?)(?:\n\s*\n|\n#|$)/.exec(after);
    return m ? m[1].replace(/\s+/g, ' ').trim() : '';
  };
  function splitSentences(raw) {
    const s = stripMeta(raw);
    const out = [];
    let start = 0, bt = false, dq = false, curDq = 0, par = 0;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === '`') { bt = !bt; continue; }
      if (bt) continue;
      if (ch === '"') { dq = !dq; continue; }
      if (ch === '“') { curDq++; continue; }
      if (ch === '”') { curDq = Math.max(0, curDq - 1); continue; }
      if (ch === '(') { par++; continue; }
      if (ch === ')') { par = Math.max(0, par - 1); continue; }
      if (!dq && !curDq && par === 0 && (ch === '.' || ch === '!' || ch === '?')) {
        const prev = s[i - 1] || '', next = s[i + 1] || '', after = s[i + 2] || '';
        if (ch === '.' && /\d/.test(prev) && /\d/.test(next)) continue;
        if (ch === '!' && /Life$/i.test(s.slice(Math.max(0, i - 4), i)) && /^\s+Studios/i.test(s.slice(i + 1))) continue;
        if (!next || (/\s/.test(next) && (!after || /[A-Z0-9`"“‘]/.test(after)))) {
          out.push(s.slice(start, i + 1).trim());
          start = i + 1;
          while (start < s.length && /\s/.test(s[start])) start++;
          i = start - 1;
        }
      }
    }
    const tail = s.slice(start).trim();
    if (tail) out.push(tail);
    return out;
  }
  function firstSentence(raw, maxSoft = 145) {
    const s = splitSentences(raw)[0] || stripMeta(raw);
    if (s.length <= maxSoft) return s;
    let bt = false, dq = false, par = 0;
    for (let i = 30; i < s.length; i++) {
      const ch = s[i];
      if (ch === '`') bt = !bt;
      else if (!bt && ch === '"') dq = !dq;
      else if (!bt && !dq && ch === '(') par++;
      else if (!bt && !dq && ch === ')') par = Math.max(0, par - 1);
      else if (!bt && !dq && par === 0 && (ch === ';' || ch === '—') && i <= maxSoft) {
        return s.slice(0, i).trim().replace(/[,:]+$/, '') + '.';
      }
    }
    return s;
  }
  function shortLabel(raw, skipName = '', max = 46) {
    if (!raw) return '';
    const sent = firstSentence(raw, 220).replace(/\.$/, '').trim();
    let bt = false, dq = false, par = 0, colon = -1, semi = -1, comma = -1;
    for (let i = 0; i < sent.length; i++) {
      const ch = sent[i];
      if (ch === '`') bt = !bt;
      else if (!bt && ch === '"') dq = !dq;
      else if (!bt && !dq && ch === '(') par++;
      else if (!bt && !dq && ch === ')') par = Math.max(0, par - 1);
      else if (!bt && !dq && par === 0) {
        if (ch === ':' && colon < 0 && i >= 3) colon = i;
        if ((ch === ';' || ch === '—') && semi < 0 && i >= 6) semi = i;
        if (ch === ',' && comma < 0 && i >= 4) comma = i;
      }
    }
    let out = sent;
    if (colon > 0) {
      const before = sent.slice(0, colon).replace(/^(?:The|A|An)\s+/i, '').trim();
      const after = sent.slice(colon + 1).trim();
      const normKey = s => s.toLowerCase().replace(/[\s_-]+/g, '');
      if (skipName && (normKey(before) === normKey(skipName) || (before.length < 8 && !/\s/.test(before) && after))) {
        out = shortLabel(after, '', max);
      } else if (before.length <= max + 6) out = before;
    } else if (semi > 0 && semi <= max + 6) {
      out = sent.slice(0, semi).trim();
    } else if (out.length > max && comma > 0 && comma <= max + 6) {
      const head = sent.slice(0, comma).trim();
      if (!/^(on |in |at |for |with |when |where |if |under |the name$)/i.test(head)) out = head;
    }
    out = out.replace(/^(?:The|A|An)\s+/i, '').trim();
    if (!out || out.length > max) return '';
    if (skipName && out.toLowerCase() === skipName.toLowerCase()) return '';
    return out;
  }
  function componentPurpose(raw, name, max = 64) {
    const lbl = shortLabel(raw, name, max);
    if (lbl) return lbl;
    const sent = firstSentence(raw, max + 30).replace(/\.$/, '').trim();
    let bt = false, dq = false, par = 0;
    for (let i = 10; i < Math.min(sent.length, max + 20); i++) {
      const ch = sent[i];
      if (ch === '`') bt = !bt;
      else if (!bt && ch === '"') dq = !dq;
      else if (!bt && !dq && ch === '(') par++;
      else if (!bt && !dq && ch === ')') par = Math.max(0, par - 1);
      else if (!bt && !dq && par === 0 && (ch === ':' || ch === ';')) {
        const before = sent.slice(0, i).replace(/^(?:The|A|An)\s+/i, '').trim();
        const after = sent.slice(i + 1).trim();
        if (before.toLowerCase() === name.toLowerCase() && after) return componentPurpose(after, '', max);
        return before;
      }
    }
    return sent.replace(/^(?:The|A|An)\s+/i, '').trim();
  }
  function parseBlocks(text) {
    const lines = text.split('\n');
    const items = [];
    let sub = '';
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (!l.trim()) continue;
      if (/^###\s+/.test(l) || /^\*\*[^*]+\*\*\s*$/.test(l.trim())) {
        sub = l.replace(/^###\s+/, '').replace(/^\*\*|\*\*$/g, '').trim();
        items.push({ kind: 'head', text: sub });
      } else if (/^\s+- check:/.test(l)) {
        if (items.length && items[items.length - 1].kind === 'bullet') items[items.length - 1].checked = true;
      } else if (/^- /.test(l)) {
        let t = l.slice(2).trim();
        while (i + 1 < lines.length && lines[i + 1].trim() && !/^(- |### |\*\*[^*]+\*\*\s*$|Never:)/.test(lines[i + 1]) && !/^\s+- check:/.test(lines[i + 1])) {
          t += ' ' + lines[++i].trim();
        }
        items.push({ kind: 'bullet', text: t, sub, checked: false });
      } else if (/^Never:/i.test(l)) {
        let t = l.replace(/^Never:\s*/i, '').trim();
        while (i + 1 < lines.length && lines[i + 1].trim() && !/^(- |### )/.test(lines[i + 1])) {
          t += ' ' + lines[++i].trim();
        }
        items.push({ kind: 'never', text: t });
      }
    }
    return items;
  }

  let gitRoot = '';
  try { gitRoot = realpathSync(execFileSync('git', ['-C', sourceDir, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()); } catch {}
  const relSource = (gitRoot && contains(gitRoot, sourceDir) ? relative(gitRoot, sourceDir).split(sep).join('/') : basename(sourceDir)) + '/';

  const readme = hasIn('README.md') ? readIn('README.md') : '';
  const tokens = hasIn('tokens.json') ? JSON.parse(readIn('tokens.json')) : {};
  const page = hasIn('page.json') ? JSON.parse(readIn('page.json')) : {};
  const name = tokens.name || (/^#\s+(.*)$/m.exec(readme)?.[1] ?? basename(sourceDir)).trim();
  const themeList = tokens.color?.themes?.length ? tokens.color.themes : [{ id: 'light', name: 'light' }];
  const themes = themeList.map(t => t.id), first = themes[0];
  const valueIn = (t, th) => typeof t.value === 'string' ? t.value : (t.value?.[th] ?? t.value?.[first] ?? '');
  const fmtVal = t => {
    if (typeof t.value === 'string') return t.value;
    const vals = themes.map(th => valueIn(t, th));
    return vals.every(v => v === vals[0]) ? vals[0] : vals.join('/');
  };
  const writeOf = (t, fam) => t.write || fam?.write || '';

  const out = [`# ${name} — Design Brief`];
  const leadSents = splitSentences(leadOf(readme));
  if (leadSents.length) {
    let intro = leadSents[0];
    const taste = leadSents.slice(1).find(s => /\b(looks? like|feel|catalogue|taste|bar)\b/i.test(s) && !/\bthis folder\b/i.test(s));
    if (taste && intro.length + taste.length <= 290) intro += ' ' + taste;
    else if (intro.length < 100 && leadSents[1] && !/\bthis folder\b/i.test(leadSents[1]) && intro.length + leadSents[1].length <= 280) intro += ' ' + leadSents[1];
    out.push('', intro);
  }

  // Visual Signature
  const sigItems = parseBlocks(section(readme, 'Signature'));
  const sigBullets = sigItems.filter(x => x.kind === 'bullet' || x.kind === 'head');
  if (sigBullets.length) {
    out.push('', '## Signature');
    for (const it of sigBullets) {
      if (it.kind === 'head') out.push(`**${it.text}**`);
      else out.push(`- ${firstSentence(it.text, 145)}`);
    }
  }

  // Palette (exact hex/var names & roles)
  const allColours = tokens.color?.tokens ?? [];
  const retired = [];
  for (const [famKey, fam] of Object.entries(tokens)) {
    if (!fam || typeof fam !== 'object' || !Array.isArray(fam.tokens)) continue;
    for (const t of fam.tokens) if (t.retired) retired.push({ name: t.name, use: t.retired, write: writeOf(t, fam), fam: famKey });
  }
  const colours = allColours.filter(t => !t.retired);
  if (colours.length) {
    out.push('', `## Palette (${themes.join(' / ')})`);
    const sets = (page.colours?.length ? page.colours : [['', '']]).map(([h, p]) => ({ h, re: p ? new RegExp(p) : null }));
    const taken = t => sets.some(s => s.re?.test(t.name));
    const dense = colours.length > 45;
    const extraGroups = [];
    for (const s of sets) {
      const list = colours.filter(t => s.re ? s.re.test(t.name) : !taken(t));
      if (!list.length) continue;
      const allNonVar = list.every(t => writeOf(t, tokens.color) !== 'var');
      if (dense && allNonVar && list.length > 5) {
        const sample = list.slice(0, 3).map(t => `${t.name.replace(/^[^-]+-/, '')} \`${fmtVal(t)}\``).join(', ');
        const label = (s.h || 'other').replace(/,.*$/, '');
        extraGroups.push({ label, count: list.length, mode: writeOf(list[0], tokens.color) || 'value', via: [...new Set(list.flatMap(t => [].concat(t.via ?? [])))], sample });
        continue;
      }
      const allAlias = list.every(t => /^\{.+\}$/.test(fmtVal(t)));
      const rawRoles = list.map(t => (!allAlias && list.length <= 12) ? shortLabel(t.usage, t.name, 46) : '');
      const baseOf = r => r.replace(/\s*\([^)]*\)$/, '').trim().toLowerCase();
      const freq = new Map();
      for (const r of rawRoles) if (r) freq.set(baseOf(r), (freq.get(baseOf(r)) || 0) + 1);
      const headLow = (s.h || '').toLowerCase();
      const items = list.map((t, idx) => {
        const w = writeOf(t, tokens.color);
        const nm = w === 'var' ? `--${t.name}` : t.name;
        let role = rawRoles[idx];
        if (role && ((freq.get(baseOf(role)) || 0) >= 3 || headLow.includes(baseOf(role)))) role = '';
        const via = w === 'never' ? [].concat(t.via ?? []) : [];
        const note = w === 'never' ? (via.length ? `computed; use ${via.join('/')}` : 'computed; do not hardcode') : role;
        return `\`${nm}\` \`${fmtVal(t)}\`${note ? ` (${note})` : ''}`;
      }).join(', ');
      out.push(`- **${s.h || 'tokens'}**: ${items}`);
    }
    if (extraGroups.length) {
      const total = extraGroups.reduce((n, g) => n + g.count, 0);
      const modes = [...new Set(extraGroups.map(g => g.mode))].join('/');
      const summary = extraGroups.map(g => `${g.label} (${g.count}: ${g.sample}${g.via.length ? `; use ${g.via.join('/')}` : ''})`).join('; ');
      out.push(`- **Additional ${modes} palettes (${total} tokens in \`tokens.json\`)**: ${summary}`);
    }
  }

  // Typography
  const fontFamilies = Object.entries(tokens.type?.families ?? {});
  const typeGroups = tokens.type?.groups ?? [];
  if (fontFamilies.length || typeGroups.length) {
    out.push('', '## Typography');
    if (fontFamilies.length) out.push(`- **Faces**: ${fontFamilies.map(([k, v]) => `\`${k}\` ${v}`).join('; ')}`);
    const anySelector = typeGroups.some(g => (g.styles ?? []).some(s => s.selector));
    if (!anySelector && tokens.format === 2 && typeGroups.length) out.push('- *Type styles are measurements, not CSS classes.*');
    for (const g of typeGroups) {
      const styles = (g.styles ?? []).map(s => {
        const sel = s.selector ? ` (\`${[].concat(s.selector).join(', ')}\`)` : '';
        const ls = s.letterSpacing ? ` ls ${s.letterSpacing}` : '';
        const size = s.fontSize && s.lineHeight ? `${s.fontSize}/${s.lineHeight}` : (s.fontSize || '');
        const weight = s.fontWeight != null ? ` w${s.fontWeight}` : '';
        return `\`${s.name}\`${sel}${size ? ' ' + size : ''}${weight}${ls}`;
      }).join('; ');
      if (styles) out.push(`- **${g.name}**${g.family ? ` (\`${g.family}\`)` : ''}: ${styles}`);
    }
  }

  // Layout, radii, spacing & motion
  const otherFams = Object.entries(tokens).filter(([k, v]) => k !== 'color' && k !== 'type' && v && Array.isArray(v.tokens) && v.tokens.length);
  if (otherFams.length) {
    out.push('', '## Layout, Radii, Spacing & Motion');
    for (const [k, f] of otherFams) {
      const active = f.tokens.filter(t => !t.retired);
      if (!active.length) continue;
      const items = active.map(t => {
        const w = writeOf(t, f);
        const nm = w === 'var' ? `--${t.name}` : t.name;
        const v = fmtVal(t);
        if (v.length > 125) {
          const role = shortLabel(t.usage, t.name, 42);
          return `\`${nm}\` (${role ? role + '; ' : ''}see \`tokens.json\`)`;
        }
        return `\`${nm}\` \`${v}\``;
      }).join(', ');
      out.push(`- **${k}**: ${items}`);
    }
  }

  // Hard bans & non-negotiable rules
  const nevers = sigItems.filter(x => x.kind === 'never').map(x => stripMeta(x.text)).filter(Boolean);
  const ruleItems = parseBlocks(section(readme, 'Rules')).filter(x => x.kind === 'bullet').map(r => {
    const m = /^\*\*([^*]+)\*\*\s*(.*)$/.exec(r.text);
    return m ? { id: m[1], text: m[2], sub: r.sub, checked: r.checked } : { id: '', text: r.text, sub: r.sub, checked: r.checked };
  });
  if (nevers.length || retired.length || ruleItems.length) {
    out.push('', '## Hard Bans & Rules');
    if (nevers.length) out.push(`- **Never**: ${nevers.join('; ')}`);
    if (retired.length) {
      out.push(`- **Retired tokens**: ${retired.map(r => `never use \`${r.write === 'var' ? '--' : ''}${r.name}\` (use \`${r.use}\`)`).join('; ')}`);
    }
    if (ruleItems.length) {
      const subs = [...new Set(ruleItems.map(r => r.sub || ''))];
      const budget = 700;
      let used = 0;
      const picked = new Set();
      const queues = subs.map(sub => {
        const pool = ruleItems.filter(r => (r.sub || '') === sub);
        return [...pool.filter(r => r.checked), ...pool.filter(r => !r.checked)];
      });
      let progress = true;
      while (progress) {
        progress = false;
        for (const q of queues) {
          while (q.length) {
            const r = q.shift();
            const line = r.id ? `- **${r.id}**: ${firstSentence(r.text, 115)}` : `- ${firstSentence(r.text, 115)}`;
            if (picked.size < 4 || used + line.length + 1 <= budget) {
              picked.add(r);
              used += line.length + 1;
              progress = true;
              break;
            }
          }
        }
      }
      for (const r of ruleItems) {
        if (!picked.has(r)) continue;
        out.push(r.id ? `- **${r.id}**: ${firstSentence(r.text, 115)}` : `- ${firstSentence(r.text, 115)}`);
      }
      const rest = ruleItems.length - picked.size;
      if (rest > 0) out.push(`- *+${rest} more rules in \`${relSource}README.md\`.*`);
    }
  }

  // Component inventory
  const comps = hasIn('components')
    ? readdirSync(join(sourceDir, 'components')).filter(n => n !== 'Cover' && hasIn('components', n, 'README.md')).sort()
    : [];
  if (comps.length) {
    out.push('', '## Components');
    if (comps.length <= 6) {
      for (const n of comps) {
        out.push(`- **${n}**: ${componentPurpose(leadOf(readIn('components', n, 'README.md')), n, 76)}`);
      }
    } else {
      const byGroup = new Map();
      for (const n of comps) {
        const prev = hasIn('components', n, 'preview.html') ? readIn('components', n, 'preview.html') : '';
        const g = /group="([^"]*)"/.exec(prev.split('\n')[0] || '')?.[1] || 'Other';
        if (!byGroup.has(g)) byGroup.set(g, []);
        byGroup.get(g).push(`\`${n}\` (${componentPurpose(leadOf(readIn('components', n, 'README.md')), n, 52)})`);
      }
      for (const [g, list] of byGroup) out.push(`- **${g}**: ${list.join('; ')}`);
    }
  }

  const pointerFiles = [
    ...(hasIn('README.md') ? ['`README.md`'] : []),
    ...(hasIn('tokens.json') ? ['`tokens.json`'] : []),
    ...(comps.length ? ['`components/README.md`'] : []),
  ];
  out.push('', `> Canonical source: \`${relSource}\`${pointerFiles.length ? ` (${pointerFiles.join(', ')})` : ''}. ${briefMark}`);
  return { name, text: out.join('\n') + '\n' };
}

if (BRIEF) {
  const briefTarget = resolve(BRIEF);
  const briefStat = lstatSync(briefTarget, { throwIfNoEntry: false });
  const refuse = why => { console.error(`error  brief           ${BRIEF}: ${why}. Choose a new --brief path outside the system folder`); process.exit(1); };
  if (briefStat && !briefStat.isFile()) refuse('expected a regular file');
  if (contains(SOURCE, canonical(briefTarget))) refuse('path overlaps the source');
  const { name: sysName, text } = compileBrief(SOURCE);
  const bytes = Buffer.byteLength(text, 'utf8');
  const current = briefStat ? readFileSync(briefTarget, 'utf8') : null;
  if (CHECK) {
    if (current === text) {
      console.log(`design brief: ${sysName} is up to date (${bytes} bytes) — ${BRIEF}`);
      process.exit(0);
    }
    const why = current == null ? 'is missing' : 'is out of date';
    const scriptRel = relative(process.cwd(), fileURLToPath(import.meta.url));
    const scriptRef = !scriptRel.startsWith('..') && !isAbsolute(scriptRel) ? scriptRel.split(sep).join('/') : 'site.mjs';
    const fix = current != null && !generatedBrief(current) ? 'choose a new --brief path to preserve this file'
      : `run node ${scriptRef} --system ${SYSTEM || relative(process.cwd(), SOURCE)} --brief ${BRIEF}`;
    console.log(`error  brief-fresh     ${BRIEF}: ${why}: ${fix}`);
    process.exit(1);
  }
  if (current !== text) {
    if (current != null && !generatedBrief(current)) refuse('unrecognised file, expected a generated brief');
    const dir = dirname(briefTarget);
    mkdirSync(dir, { recursive: true });
    const scratch = mkdtempSync(join(dir, '.design-brief-'));
    try {
      const next = join(scratch, 'brief.md');
      writeFileSync(next, text, { mode: briefStat?.mode });
      renameSync(next, briefTarget);
    } finally { rmSync(scratch, { recursive: true, force: true }); }
  }
  console.log(`design brief: ${sysName} (${bytes} bytes) -> ${briefTarget}`);
  process.exit(0);
}

// Old commands must never replace a measured page with the generic renderer.
const design = resolve(SOURCE, '../..');
const folder = join(design, 'claude-design');
const product = basename(design) === 'design' && SOURCE === join(design, 'system', 'project') && existsSync(folder);
const target = resolve(OUTARG || join(dirname(SOURCE), basename(SOURCE) === 'project' ? 'page' : basename(SOURCE) + '-page'));
const destination = canonical(target);
if (product && (contains(design, target) || contains(design, destination))) {
  const page = join(folder, 'index.html');
  if (target !== join(design, 'system', 'page') && target !== folder) {
    console.error(`Use ${page} or choose a temporary output outside ${design}`);
    process.exit(1);
  }
  if (!lstatSync(page, { throwIfNoEntry: false })?.isFile()) {
    console.error(`Missing ${page}. Follow the refresh instructions in design/system/README.md`);
    process.exit(1);
  }
  console.log(page);
  process.exit(0);
}
if (contains(SOURCE, destination) || contains(destination, SOURCE)) throw new Error('choose an output folder separate from the source');
if (lstatSync(target, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error('choose a real output directory');

// A receipt covers names, types and contents, including empty folders. An edited page or
// an unrelated file added anywhere in an old output makes the whole rebuild leave it alone.
const receipt = '.design-system-page.sha256';
function fingerprint(dir) {
  const hash = createHash('sha256');
  function visit(folder) {
    for (const name of readdirSync(folder).sort()) {
      if (folder === dir && name === receipt) continue;
      const file = join(folder, name), stat = lstatSync(file);
      const key = relative(dir, file);
      if (stat.isDirectory()) {
        hash.update(JSON.stringify([key, 'dir']));
        visit(file);
      } else if (stat.isFile()) {
        hash.update(JSON.stringify([key, stat.size]));
        hash.update(readFileSync(file));
      } else throw new Error(`unexpected file type in design system: ${file}`);
    }
  }
  visit(dir);
  return hash.digest('hex');
}

mkdirSync(dirname(target), { recursive: true });
const scratch = mkdtempSync(join(dirname(target), '.design-page-'));
const OUT = join(scratch, 'new'), P = join(OUT, 'project');
mkdirSync(OUT);
const previous = join(scratch, 'previous');
// If publishing or recovery fails, retain any previous folder until its owner can recover it.
process.on('exit', () => {
  if (!existsSync(previous)) rmSync(scratch, { recursive: true, force: true });
  else console.error(`previous output kept at ${previous}`);
});
if (native) {
  execFileSync(process.execPath, [join(HERE, 'build.mjs'), OUT], { stdio: 'inherit' });
} else {
  // A link stands in for a file the repository already keeps elsewhere (a logo its site serves,
  // its stylesheet), so the system holds one copy; the page gets the file itself. A link that
  // breaks, leaves the repository (the system, outside one) or loops stops the draw.
  let home = SOURCE;
  try { home = realpathSync(execFileSync('git', ['-C', SOURCE, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()); } catch {}
  cpSync(SOURCE, P, { recursive: true, dereference: true, filter: file => {
    if (!lstatSync(file).isSymbolicLink()) return true;
    let real;
    try { real = realpathSync(file); } catch { throw new Error(`broken link in design system: ${file}`); }
    if (!contains(home, real)) throw new Error(`link in design system leads outside its repository: ${file}`);
    if (contains(real, realpathSync(dirname(file)))) throw new Error(`link in design system leads to a folder that holds it: ${file}`);
    return true;
  } });
}
const has = (...p) => existsSync(join(P, ...p));
const read = (...p) => readFileSync(join(P, ...p), 'utf8');
const tokens = has('tokens.json') ? JSON.parse(read('tokens.json')) : {};
/* page.json, every key optional:
     paint    {ground,surface,ink,soft,rule,shadow}: the tokens this page wears
     rule     [token,…]: the bands of the rule under the name
     colours  [[heading, pattern],…]: colour tokens under headings; "" takes the rest
     samples  {style: words}, sample: words for every other text style
     assets   {Group: "logos"|"tiles"|"screens"|"shots"}, assetNames {Group: name}
     onDark, onLight: patterns for logo files drawn for one ground
     cardWidth: a preview's width where its first line names none
     product  what the system is the look of: "game", "app", "site" */
const page = has('page.json') ? JSON.parse(read('page.json')) : {};

/* ---- words: the little Markdown a system's pages are written in ---- */
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const slug = s => String(s).toLowerCase().replace(/&[a-z]+;/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// code spans are set aside first, so nothing inside one is read as markup
function inline(text) {
  const codes = [];
  const held = String(text).replace(/`([^`]+)`/g, (_, c) => `\u0001${codes.push(c) - 1}\u0001`);
  return esc(held).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" rel="noopener">$1</a>').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\u0001(\d+)\u0001/g, (_, i) => `<code>${esc(codes[+i])}</code>`);
}
const MARK = /^(\s*)([-*]|\d+\.)\s+(.*)$/;
function list(lines, i, indent) {
  const ordered = /^\s*\d+\./.test(lines[i]);
  let html = ordered ? '<ol>' : '<ul>';
  while (i < lines.length) {
    const m = MARK.exec(lines[i]);
    if (!m || m[1].length < indent) break;
    if (m[1].length > indent) { const inner = list(lines, i, m[1].length); html = html.replace(/<\/li>$/, '') + inner.html + '</li>'; i = inner.i; continue; }
    let text = m[3]; i++;
    while (i < lines.length && lines[i].trim() && !MARK.test(lines[i]) && /^\s/.test(lines[i])) text += ' ' + lines[i++].trim();
    html += `<li>${inline(text)}</li>`;
    if (i + 1 < lines.length && !lines[i].trim() && MARK.test(lines[i + 1]) && MARK.exec(lines[i + 1])[1].length >= indent) i++;
  }
  return { html: html + (ordered ? '</ol>' : '</ul>'), i };
}
// a table row's cells: a bar inside a code span is not a cell's edge
function cells(line) {
  const out = []; let cell = '', code = false;
  for (const ch of line.trim().replace(/^\|/, '').replace(/\|$/, '')) {
    if (ch === '`') code = !code;
    if (ch === '|' && !code) { out.push(cell.trim()); cell = ''; } else cell += ch;
  }
  return [...out, cell.trim()];
}
/* a page of Markdown as HTML. `level` is the heading a page's own "# " takes;
   `skipTitle` leaves the first "# " out, where the view already carries it */
function md(src, { level = 2, skipTitle = false, ids = '' } = {}) {
  const lines = src.replace(/\r/g, '').split('\n');
  let i = 0, out = '', titled = !skipTitle;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (/^```/.test(line)) {
      const buf = []; i++;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      i++; out += `<pre><code>${esc(buf.join('\n'))}</code></pre>`; continue;
    }
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      i++;
      if (h[1].length === 1 && !titled) { titled = true; continue; }
      const n = Math.min(6, h[1].length + level - 1);
      out += `<h${n} id="${ids}${slug(h[2])}">${inline(h[2])}</h${n}>`; continue;
    }
    if (/^\|/.test(line) && /^\|[\s:|-]+$/.test((lines[i + 1] || '').trim())) {
      const head = cells(line); i += 2;
      let rows = '';
      while (i < lines.length && /^\|/.test(lines[i])) rows += `<tr>${cells(lines[i++]).map(c => `<td>${inline(c)}</td>`).join('')}</tr>`;
      out += `<div class="table"><table><thead><tr>${head.map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`; continue;
    }
    if (MARK.test(line)) { const l = list(lines, i, MARK.exec(line)[1].length); out += l.html; i = l.i; continue; }
    let text = line.trim(); i++;
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|\|)/.test(lines[i]) && !MARK.test(lines[i])) text += ' ' + lines[i++].trim();
    out += `<p>${inline(text)}</p>`;
  }
  return out;
}
const title = src => (/^#\s+(.*)$/m.exec(src) || [, ''])[1];
// the first paragraph, however many lines it is wrapped over
const lead = src => ((/^(?![#|>`\s-])(\S[\s\S]*?)(?=\n\s*\n|\n[#|>`-]|(?![\s\S]))/m.exec(src.replace(/^#.*$/m, '')) || [, ''])[1]).replace(/\s*\n\s*/g, ' ');

/* ---- tokens ---- */
const colours = tokens.color?.tokens ?? [];
const themeList = tokens.color?.themes?.length ? tokens.color.themes : [{ id: 'light', name: 'light' }];
const themes = themeList.map(t => t.id), first = themes[0];
const themeName = Object.fromEntries(themeList.map(t => [t.id, (t.name || t.id).toLowerCase()]));
const isDark = id => /dark|night|ink/i.test(id + ' ' + themeName[id]);
const byName = Object.fromEntries(colours.map(t => [t.name, t]));
const valueIn = (t, theme) => typeof t.value === 'string' ? t.value : (t.value[theme] ?? t.value[first]);
// a colour as it paints: an alias followed to the token it names
function paint(name, theme, seen = new Set()) {
  if (!Object.hasOwn(byName, name)) return null;
  const v = valueIn(byName[name], theme), alias = /^\{(.+)\}$/.exec(v);
  if (!alias) return v;
  return seen.has(name) ? null : paint(alias[1], theme, seen.add(name));
}
const families = Object.entries(tokens).filter(([k, v]) => k !== 'color' && k !== 'type' && v && Array.isArray(v.tokens) && v.tokens.length);
const asVar = v => /^\{(.+)\}$/.test(v) ? `var(--${v.slice(1, -1)})` : v;
// how a token is typed in the product (format 2): its own "write", else its family's
const format2 = tokens.format === 2;
const familyOf = new Map([...colours.map(t => [t, tokens.color]), ...families.flatMap(([, f]) => f.tokens.map(t => [t, f]))]);
const writeOf = t => t.write || familyOf.get(t)?.write || '';
const how = t => ({ var: 'variable', value: 'typed', never: 'from code' })[writeOf(t)] || '';
const howTag = t => how(t) ? ` <small class="how">${how(t)}</small>` : '';
// tokens.json as the stylesheet a preview expects, where the system keeps none of its own. A format 2
// system gives its previews only what the product has: its "var" tokens and no class for a type style.
function compile(every = false) {
  const real = t => every || !format2 || writeOf(t) === 'var';
  const themed = [...colours, ...families.flatMap(([, f]) => f.tokens.filter(t => typeof t.value !== 'string'))].filter(real);
  const plain = families.flatMap(([, f]) => f.tokens.filter(t => typeof t.value === 'string')).filter(real);
  let css = `/* ${tokens.name || 'design system'} — generated from tokens.json */\n`;
  themes.forEach((id, n) => { css += `${n ? '' : ':root, '}[data-theme="${id}"] {\n${themed.map(t => `  --${t.name}: ${asVar(valueIn(t, id))};`).join('\n')}\n}\n`; });
  css += `:root {\n${plain.map(t => `  --${t.name}: ${asVar(t.value)};`).join('\n')}${Object.entries(tokens.type?.families ?? {}).map(([k, v]) => `\n  --font-${k}: ${v};`).join('')}\n}\n`;
  if (!format2) for (const g of tokens.type?.groups ?? []) for (const s of g.styles ?? [])
    css += `.${s.name} { font-family: ${tokens.type.families?.[s.family ?? g.family] ?? 'inherit'}; font-size: ${s.fontSize}; line-height: ${s.lineHeight}; font-weight: ${s.fontWeight};${s.letterSpacing ? ` letter-spacing: ${s.letterSpacing};` : ''} }\n`;
  for (const f of tokens.type?.fonts ?? []) if (f.file) css += `@font-face { font-family: "${f.family}"; src: url("${f.file}"); font-weight: ${f.weight ?? 400}; font-style: ${f.style ?? 'normal'}; font-display: block; }\n`;
  return css;
}
// the tokens a preview loads, its faces found from the page's own folder
const compiled = format2 ? compile() : existsSync(join(OUT, 'tokens.css')) && !SYSTEM ? readFileSync(join(OUT, 'tokens.css'), 'utf8') : has('tokens.css') ? read('tokens.css') : compile();
writeFileSync(join(OUT, 'page-tokens.css'), compiled.replace(/url\((["']?)fonts\//g, 'url($1project/fonts/'));
// the Cover is this page's own cover, drawn from the tokens, not a piece of the product: it gets them all
if (format2) writeFileSync(join(OUT, 'page-cover-tokens.css'), compile(true).replace(/url\((["']?)fonts\//g, 'url($1project/fonts/'));

/* ---- what the page itself wears: the system's own grounds, ink and face ---- */
const pick = (key, ...guesses) => [page.paint?.[key], ...guesses].find(n => n && byName[n]);
const WEAR = { ground: pick('ground', 'paper', 'canvas', 'background', 'bg', 'page'), surface: pick('surface', 'surface', 'card', 'panel', 'tile'),
  ink: pick('ink', 'ink', 'text', 'foreground', 'fg'), soft: pick('soft', 'ink-soft', 'granite', 'muted', 'text-soft', 'secondary'), rule: pick('rule', 'rule', 'line', 'border', 'hairline') };
const PLAIN = { light: { ground: '#f3f1eb', surface: '#ffffff', ink: '#15191c', soft: '#5f666b', rule: '#d9d5cb' }, dark: { ground: '#0e1214', surface: '#161b1f', ink: '#f2f0ea', soft: '#9aa1a6', rule: '#272f35' } };
const shadowToken = families.flatMap(([, f]) => f.tokens).find(t => t.name === (page.paint?.shadow || 'shadow-panel'));
const wear = id => { const plain = PLAIN[isDark(id) ? 'dark' : 'light']; return Object.keys(plain).map(k => `--pg-${k}:${(WEAR[k] && paint(WEAR[k], id)) || plain[k]}`).join(';')
  + `;--pg-shadow:${shadowToken ? valueIn(shadowToken, id) : '0 1px 2px rgba(0,0,0,.12),0 14px 40px rgba(0,0,0,.16)'}`
  + `;--pg-band:${page.rule?.every(n => paint(n, id)) ? `linear-gradient(90deg,${page.rule.map((n, i) => `${paint(n, id)} ${i * 100 / page.rule.length}% ${(i + 1) * 100 / page.rule.length}%`).join(',')})` : 'var(--pg-ink)'}`
  + `;color-scheme:${isDark(id) ? 'dark' : 'light'}`; };
const face = Object.values(tokens.type?.families ?? {})[0] || 'system-ui, -apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif';
const wearCss = themes.map((id, n) => `${n ? '' : ':root,'}[data-theme="${id}"]{${wear(id)}}`).join('\n')
  + '\n' + (tokens.type?.fonts ?? []).filter(f => f.file).map(f => `@font-face{font-family:"${f.family}";src:url("project/${f.file}");font-weight:${f.weight ?? 400};font-style:${f.style ?? 'normal'};font-display:block}`).join('\n');

/* ---- components: each preview stood where it was written, under the product's stylesheet ---- */
const loads = (has('components', 'lib') ? readdirSync(join(P, 'components', 'lib')).filter(f => /\.js$/.test(f)).sort().map(f => `<script src="../lib/${f}"></script>`).join('') : '')
  + (has('components', 'bundle.js') ? '<script src="../bundle.js"></script>' : '');
const cards = !has('components') ? [] : readdirSync(join(P, 'components')).filter(n => has('components', n, 'preview.html')).sort().map(name => {
  const src = read('components', name, 'preview.html');
  const attr = k => (new RegExp(`${k}=(?:"([^"]*)"|(\\d+))`).exec(src.split('\n')[0]) || []).slice(1).find(Boolean);
  const card = { name, group: attr('group') || '', subtitle: attr('subtitle') || '', height: +(attr('height') || 300), width: +(attr('width') || (name === 'Cover' ? 960 : page.cardWidth || 390)),
    guide: has('components', name, 'README.md') ? read('components', name, 'README.md') : '' };
  /* the card is written beside its preview, so every address the preview holds still leads where it did.
     the ground comes from the card's own address, so one file serves each: card.html#light */
  const doc = src.replace(/^<!--.*?-->\n/, '').replace(/<html\b([^>]*)>/i, (_, a) => `<html${a.replace(/\sdata-theme="[^"]*"/, '')} data-theme="${first}">`)
    .replace(/<\/head>/i, `<script>(function(t){document.documentElement.dataset.theme=${JSON.stringify(themes)}.includes(t)?t:${JSON.stringify(first)}})(location.hash.slice(1));addEventListener('hashchange',function(){location.reload()})</script>`
      + `<link rel="stylesheet" href="../../../${format2 && name === 'Cover' ? 'page-cover-tokens.css' : 'page-tokens.css'}">${has('components', 'bundle.css') ? '<link rel="stylesheet" href="../bundle.css">' : ''}${loads}</head>`);
  writeFileSync(join(P, 'components', name, 'card.html'), doc);
  return card;
});
const frame = (c, theme) => `<figure class="ground"><div class="fit" style="--w:${c.width};--h:${c.height}"><iframe loading="lazy" title="${esc(c.name)}, ${esc(themeName[theme])}" src="project/components/${c.name}/card.html#${theme}" width="${c.width}" height="${c.height}" scrolling="no" tabindex="-1"></iframe></div>${themes.length > 1 ? `<figcaption>${esc(themeName[theme])}</figcaption>` : ''}</figure>`;
const cover = cards.find(c => c.name === 'Cover');
const groups = [...new Set(cards.filter(c => c !== cover).map(c => c.group || 'Other'))];

/* ---- pictures ---- */
const assetGroups = !has('assets') ? [] : readdirSync(join(P, 'assets')).filter(g => !g.startsWith('.') && !/\.[a-z0-9]+$/i.test(g)).map(group => ({
  group,
  about: has('assets', group, 'README.md') ? read('assets', group, 'README.md') : '',
  files: readdirSync(join(P, 'assets', group), { recursive: true }).map(String).filter(f => /\.(svg|png|jpe?g|webp|gif|avif)$/i.test(f)).sort(),
})).filter(a => a.files.length || a.about);
const plain = f => basename(f).replace(/\.[a-z0-9]+$/i, '').replace(new RegExp(`^${slug(tokens.name || '')}-`), '').replace(/[-_]/g, ' ');
const address = (group, f) => `project/assets/${encodeURIComponent(group)}/${f.split('/').map(encodeURIComponent).join('/')}`;
const shot = (group, f, cls = '', name = plain(f)) => `<figure class="${cls}"><a href="${address(group, f)}" target="_blank" rel="noopener"><img loading="lazy" src="${address(group, f)}" alt="${esc(name)}"></a><figcaption>${esc(name)}</figcaption></figure>`;
// a logo drawn for one ground stands on it; the rest stand on the page's own
const logoGround = f => page.onDark && new RegExp(page.onDark).test(f) ? 'on-dark' : page.onLight && new RegExp(page.onLight).test(f) ? 'on-light' : '';
function gallery({ group, files }) {
  const layout = page.assets?.[group] || (/logo|mark|brand/i.test(group) && files.length < 24 ? 'logos' : files.length > 40 && files.every(f => /\.svg$/i.test(f)) ? 'tiles' : 'shots');
  if (layout === 'tiles') return `<div class="tiles">${files.map(f => shot(group, f)).join('')}</div>`;
  if (layout === 'logos') return `<div class="logos">${files.map(f => shot(group, f, logoGround(f))).join('')}</div>`;
  if (layout === 'screens') {
    // screens are named device-ground-what: one row of pictures a device and ground
    const kinds = [...new Set(files.map(f => basename(f).split('-').slice(0, 2).join('-')))];
    return kinds.map(k => `<h3>${esc(k.replace('-', ', '))}</h3><div class="shots ${/^(desk|wide|tablet|tv|lobby)/.test(k) ? 'wide' : 'tall'}">${files.filter(f => basename(f).startsWith(k + '-')).map(f => shot(group, f, '', plain(f).slice(k.length + 1))).join('')}</div>`).join('');
  }
  return `<div class="shots wide">${files.map(f => shot(group, f)).join('')}</div>`;
}

/* ---- the token views ---- */
// Neighbouring chips can have different themes. Keep each one's variables local
// and let CSS evaluate the mixes, fallbacks and cycles. The map visits each
// colour once, including references added while following a chain.
function chipStyle(name, theme) {
  const value = paint(name, theme) || 'transparent';
  if (!/var\(/i.test(value)) return `background:${value}`;
  const vars = new Map([[name, value]]);
  for (const css of vars.values()) for (const [, ref] of css.matchAll(/var\(\s*--([\w-]+)/gi)) {
    if (vars.has(ref)) continue;
    const colour = paint(ref, theme);
    if (colour) vars.set(ref, colour);
  }
  return `background:var(--${name})` + [...vars].map(([key, v]) => `;--${key}:${v}`).join('');
}
const swatch = t => `<article class="swatch"><div class="chips">${themes.map(th => `<i style="${esc(chipStyle(t.name, th))}" title="${esc(themeName[th])}: ${esc(valueIn(t, th))}"></i>`).join('')}</div>
  <h4>${esc(t.name)}${howTag(t)}</h4><p class="values">${themes.map(th => `<span>${themes.length > 1 ? esc(themeName[th]) + ' ' : ''}<code>${esc(valueIn(t, th))}</code></span>`).join('')}</p><p>${inline(t.usage || '')}</p></article>`;
// colours under the headings page.json gives them; a heading with no pattern takes the rest
const sets = (page.colours?.length ? page.colours : [['', '']]).map(([heading, pattern]) => ({ heading, test: pattern ? new RegExp(pattern) : null }));
const taken = t => sets.some(s => s.test?.test(t.name));
const colourView = `${themes.length > 1 ? `<p>every colour on its grounds, in this order: ${themes.map(t => esc(themeName[t])).join(', ')}.</p>` : ''}` + sets.map(s => {
  const set = colours.filter(t => s.test ? s.test.test(t.name) : !taken(t));
  return set.length ? `${s.heading ? `<h3>${esc(s.heading)}</h3>` : ''}<div class="swatches">${set.map(swatch).join('')}</div>` : '';
}).join('');
const typeView = (tokens.type?.groups ?? []).map(g => `<h3>${esc(String(g.name).toLowerCase())}</h3>` + (g.styles ?? []).map(s =>
  `<article class="specimen"><div class="say" style="font-family:${esc(tokens.type.families?.[s.family ?? g.family] ?? 'inherit')};font-size:${esc(s.fontSize)};line-height:${esc(s.lineHeight)};font-weight:${esc(s.fontWeight)}${s.fontStyle ? ';font-style:' + esc(s.fontStyle) : ''};letter-spacing:${esc(s.letterSpacing || 'normal')}">${esc(page.samples?.[s.name] || page.sample || 'The quick brown fox jumps over the lazy dog')}</div>
   <p><b>${esc(s.name)}</b>${s.selector ? ' <code>' + esc([].concat(s.selector).join(', ')) + '</code>' : ''} ${esc(s.fontSize)} / ${esc(s.lineHeight)}, weight ${esc(s.fontWeight)}${s.letterSpacing ? ', ' + esc(s.letterSpacing) : ''}</p></article>`).join('')).join('')
  + (Object.keys(tokens.type?.families ?? {}).length ? `<h3>the faces</h3>${Object.entries(tokens.type.families).map(([k, v]) => `<p><b>${esc(k)}</b> <code>${esc(v)}</code></p>`).join('')}` : '');
// Let the browser measure lengths in its own font and viewport. A variable,
// percentage or container unit needs context that only the product can give it.
function spacingBar(value) {
  const size = String(value).trim();
  const units = /\d+(?:px|rem|em|[sld]?v(?:w|h|min|max)|cm|mm|in|pt|pc)\b/gi;
  const rest = size.replace(units, '').replace(/\b(?:calc|min|max|clamp)\(/gi, '(');
  if (!units.test(size) || /[^\d.,\s()+*/-]/.test(rest)) return '';
  return `<i style="width:calc(4 * ${esc(size)})"></i>`;
}
function milliseconds(value) {
  const m = /^(\d*\.?\d+)(ms|s)$/i.exec(String(value).trim());
  return m ? +m[1] * (m[2].length === 1 ? 1000 : 1) : 0;
}
// a curve drawn on a square a little taller than the motion, so a bounce shows its overshoot
function curve(value) {
  const m = /cubic-bezier\(([^)]+)\)/.exec(value);
  if (!m) return '';
  const [x1, y1, x2, y2] = m[1].split(',').map(Number), X = x => 10 + x * 80, Y = y => 110 - y * 80;
  return `<svg viewBox="0 0 100 130" aria-hidden="true"><path class="box" d="M10 30H90V110H10Z"/><path class="line" d="M${X(0)} ${Y(0)}C${X(x1)} ${Y(y1)} ${X(x2)} ${Y(y2)} ${X(1)} ${Y(1)}"/></svg>`;
}
const row = (t, mark) => `<article class="measure">${mark}<div><h4>${esc(t.name)}${howTag(t)} <code>${esc(typeof t.value === 'string' ? t.value : valueIn(t, first))}</code></h4><p>${inline(t.usage || '')}</p></div></article>`;
// a family of tokens drawn as what it measures, by its name
function family([key, fam]) {
  const head = `<h3>${esc(key.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase())}</h3>${fam.note ? `<p>${inline(fam.note)}</p>` : ''}`;
  if (/shadow|elevation/i.test(key)) return head + `<div class="shadows">${fam.tokens.map(t => themes.map(th => `<figure data-theme="${th}"><div style="box-shadow:${esc(valueIn(t, th))}"></div><figcaption>${esc(t.name)}${themes.length > 1 ? ', ' + esc(themeName[th]) : ''}</figcaption></figure>`).join('')).join('')}</div>${fam.tokens.map(t => `<p><b>${esc(t.name)}</b> ${inline(t.usage || '')}</p>`).join('')}`;
  if (/eas|curve/i.test(key)) return head + `<div class="curves">${fam.tokens.map(t => `<article class="curve" style="--ease:${esc(valueIn(t, first))}">${curve(valueIn(t, first))}<span class="run"><i></i></span><h4>${esc(t.name)}${howTag(t)}</h4><p><code>${esc(valueIn(t, first))}</code></p><p>${inline(t.usage || '')}</p></article>`).join('')}</div><p class="note">point at a curve to run it.</p>`;
  if (/dur|time|delay/i.test(key)) {
    const times = fam.tokens.map(t => milliseconds(valueIn(t, first))), longest = Math.max(1, ...times);
    return head + fam.tokens.map((t, i) => row(t, times[i] ? `<i style="width:calc(min(320px, 100%) * ${(times[i] / longest).toFixed(4)})"></i>` : '')).join('');
  }
  if (/radius|corner/i.test(key)) return head + fam.tokens.map(t => row(t, `<i class="corner" style="border-radius:${esc(valueIn(t, first))}"></i>`)).join('');
  if (/spac|gap|size|inset|pad/i.test(key) && !/font/i.test(key)) return head + fam.tokens.map(t => row(t, spacingBar(valueIn(t, first)))).join('') + '<p class="note">each bar is drawn four times its size.</p>';
  if (/font|text/i.test(key)) return head + fam.tokens.map(t => row(t, `<span class="glyph" style="font-size:${esc(valueIn(t, first))}">Aa</span>`)).join('');
  return head + fam.tokens.map(t => row(t, '')).join('');
}
const moving = families.filter(([k]) => /eas|curve|dur|time|delay|motion/i.test(k)), still = families.filter(f => !moving.includes(f));

/* ---- the views, in the order the menu lists them ---- */
const pages = readdirSync(P).filter(f => /\.md$/i.test(f) && !/^readme\.md$/i.test(f)).sort().map(f => ({ id: slug(f.replace(/^\d+-/, '').replace(/\.md$/i, '')), src: read(f) }));
const book = has('README.md') ? read('README.md') : '';
const name = esc(tokens.name || title(book) || basename(SOURCE));
let root = '', commit = '';
try { root = execFileSync('git', ['-C', SOURCE, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  commit = execFileSync('git', ['-C', SOURCE, 'log', '-1', '--format=%h, %cd', '--date=format:%-d %b %Y'], { encoding: 'utf8' }).trim(); } catch {}
// the repository's own name: its remote's, else the folder that holds its .git, so a worktree's folder never stands in for it
let repo = '';
if (root) {
  const git = (...a) => { try { return execFileSync('git', ['-C', SOURCE, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
  const branch = git('symbolic-ref', '--short', '-q', 'HEAD'), remote = git('remote', 'get-url', (branch && git('config', '--get', `branch.${branch}.remote`)) || 'origin');
  const common = git('rev-parse', '--path-format=absolute', '--git-common-dir');
  repo = remote.replace(/\/+$/, '').replace(/\.git$/, '').split(/[/:]/).pop() || (basename(common) === '.git' ? basename(dirname(common)) : '') || basename(root);
}
const where = root ? relative(root, SOURCE) + '/' : SOURCE + '/', tool = root && !relative(root, HERE).startsWith('..') ? relative(root, fileURLToPath(import.meta.url)) : 'site.mjs';
const thing = esc(page.product || 'product');
const views = [
  { id: 'cover', name: 'cover', part: '', html: `${cover ? `<div class="hero"><div class="fit" style="--w:${cover.width};--h:${cover.height}"><iframe title="cover" src="project/components/Cover/card.html#${first}" width="${cover.width}" height="${cover.height}" scrolling="no" tabindex="-1"></iframe></div></div>` : `<h1>${name}</h1>`}
    ${lead(book) ? `<p class="lede">${inline(lead(book))}</p>` : ''}
    <ul class="facts"><li><b>one design system.</b> it is the files under <code>${esc(where)}</code>${repo ? ` in the ${esc(repo)} repository` : ''}. this page is drawn from them and holds nothing of its own.</li>
    <li><b>open to anyone.</b> a person opens this file in a browser. an assistant reads the files themselves.</li>
    <li><b>the ${thing} wins.</b> where this page and the ${thing} disagree, the ${thing} is right and the page is out of date: draw it again with <code>${esc(tool)}</code>.</li></ul>` },
  ...(book ? [{ id: 'brand-book', name: 'brand book', part: 'the book', html: md(book, { skipTitle: true, ids: 'brand-book-' }) }] : []),
  ...pages.map(p => ({ id: p.id, name: (title(p.src) || p.id.replace(/-/g, ' ')).toLowerCase(), part: 'the book', html: md(p.src, { skipTitle: true, ids: p.id + '-' }) })),
  ...(colours.length ? [{ id: 'colour', name: 'colour', part: 'tokens', html: colourView }] : []),
  ...(typeView ? [{ id: 'type', name: 'type', part: 'tokens', html: typeView }] : []),
  ...(still.length ? [{ id: 'measures', name: still.map(([k]) => k.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()).slice(0, 2).join(' and ') + (still.length > 2 ? ' and more' : ''), part: 'tokens', html: still.map(family).join('') }] : []),
  ...(moving.length ? [{ id: 'motion', name: 'motion', part: 'tokens', html: moving.map(family).join('') }] : []),
  ...groups.map(g => ({ id: 'c-' + slug(g), name: g.toLowerCase(), part: 'components', html: cards.filter(c => c !== cover && (c.group || 'Other') === g).map(c =>
    `<article class="card" id="${slug(c.name)}"><h3>${esc(c.name)}</h3>${c.subtitle ? `<p class="sub">${inline(c.subtitle)}</p>` : ''}<div class="grounds">${themes.map(th => frame(c, th)).join('')}</div>${c.guide ? `<div class="guide">${md(c.guide, { level: 4, skipTitle: true, ids: slug(c.name) + '-' })}</div>` : ''}</article>`).join('') })),
  ...assetGroups.map(a => ({ id: 'a-' + slug(a.group), name: (page.assetNames?.[a.group] || a.group).toLowerCase(), part: 'pictures', html: `${a.about ? md(a.about, { level: 3, skipTitle: true, ids: slug(a.group) + '-' }) : ''}${gallery(a)}` })),
];
const parts = [...new Set(views.map(v => v.part))];
const menu = parts.map(part => `${part ? `<h2>${part}</h2>` : ''}<ul>${views.filter(v => v.part === part).map(v => `<li><a href="#${v.id}">${esc(v.name)}</a></li>`).join('')}</ul>`).join('');

const css = `
${wearCss}
*{box-sizing:border-box}
html{background:var(--pg-ground);color:var(--pg-ink);font:400 15px/1.5 ${face};-webkit-text-size-adjust:100%}
body{margin:0;display:grid;grid-template-columns:232px minmax(0,1fr);min-height:100vh}
a{color:inherit}
code{font:inherit;font-size:.92em;background:color-mix(in srgb,var(--pg-ink) 9%,transparent);padding:1px 4px;overflow-wrap:anywhere}
pre{overflow:auto;padding:12px;background:color-mix(in srgb,var(--pg-ink) 7%,transparent);font-size:13px}pre code{background:none;padding:0}
.side{position:sticky;top:0;height:100vh;overflow:auto;padding:26px 22px 28px;border-right:1px solid var(--pg-rule)}
.mark{display:inline-block;text-decoration:none;font-weight:900;font-size:27px;line-height:1;letter-spacing:-.045em}
.mark i{display:block;height:5px;margin-top:8px;background:var(--pg-band)}
.side>p{margin:9px 0 0;color:var(--pg-soft);font-size:13px}
.side h2{margin:22px 0 4px;font-size:12px;font-weight:400;letter-spacing:.06em;color:var(--pg-soft)}
.side ul{list-style:none;margin:0;padding:0}
.side .mark+p+select+ul{margin-top:22px}
.side li a{display:block;padding:5px 0 5px 10px;margin-left:-10px;text-decoration:none;border-left:3px solid transparent}
.side li a:hover{background:color-mix(in srgb,var(--pg-ink) 6%,transparent)}
.side li a[aria-current]{border-left-color:var(--pg-ink);font-weight:700}
.ground-switch{margin-top:24px;display:flex;border:1px solid var(--pg-ink)}
.ground-switch button{flex:1;height:36px;border:0;background:none;color:inherit;font:inherit;font-size:13px;cursor:pointer}
.ground-switch button[aria-pressed=true]{background:var(--pg-ink);color:var(--pg-ground)}
.built{margin-top:16px;font-size:12px;color:var(--pg-soft)}
main{padding:34px clamp(18px,4vw,56px) 80px;min-width:0}
.view{display:none;max-width:1180px}
.view.on{display:block}
.view>h1{margin:0 0 20px;font-size:38px;line-height:1.05;font-weight:900;letter-spacing:-.05em}
.view>h1.quiet{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.view h2{margin:42px 0 12px;font-size:23px;line-height:1.1;font-weight:900;letter-spacing:-.04em}
.view h3{margin:32px 0 12px;font-size:17px;font-weight:700}
.view h4{margin:0 0 3px;font-size:15px;font-weight:700}.view h4 .how{font-size:12px;font-weight:400;color:var(--pg-soft)}
.view h5,.view h6{margin:18px 0 6px;font-size:14px;font-weight:700}
.view p,.view li{max-width:76ch}
.view p{margin:0 0 12px}.view ul,.view ol{margin:0 0 14px;padding-left:20px}.view li{margin:0 0 7px}
.lede{font-size:18px;line-height:1.45;margin-top:26px!important}
.facts{list-style:none;padding:0!important;margin-top:22px!important}.facts li{padding:11px 0;border-top:1px solid var(--pg-rule);margin:0}
.note{color:var(--pg-soft);font-size:13px}
.table{overflow:auto;margin:0 0 16px}
table{border-collapse:collapse;font-size:14px;line-height:1.42}
th,td{text-align:left;vertical-align:top;padding:9px 16px 9px 0;border-top:1px solid var(--pg-rule)}
th{font-weight:700;border-top:0;white-space:nowrap}td:first-child{white-space:nowrap}td{min-width:9ch}
.hero{width:fit-content;max-width:100%;background:var(--pg-surface);box-shadow:var(--pg-shadow)}
.fit{width:calc(var(--w) * 1px);max-width:100%;height:calc(var(--h) * 1px);overflow:hidden}
.fit iframe{display:block;border:0;transform-origin:0 0;background:var(--pg-ground)}
.swatches{display:grid;grid-template-columns:repeat(auto-fill,minmax(232px,1fr));gap:22px 20px}
.swatch .chips{display:flex;height:76px;border:1px solid var(--pg-rule)}.swatch .chips i{flex:1}
.swatch h4{margin-top:9px}.swatch p{margin:0 0 5px;font-size:13px;line-height:1.42;color:var(--pg-soft)}
.swatch .values{display:flex;flex-wrap:wrap;gap:2px 12px;color:var(--pg-ink)}
.specimen{padding:16px 0 12px;border-top:1px solid var(--pg-rule)}.specimen .say{margin-bottom:10px}.specimen p{margin:0;font-size:13px;color:var(--pg-soft)}
.measure{display:flex;flex-wrap:wrap;gap:10px 18px;align-items:flex-start;padding:12px 0;border-top:1px solid var(--pg-rule)}
.measure>i{flex:none;display:block;height:22px;background:var(--pg-ink);max-width:100%}.measure>div{flex:1 1 16ch;min-width:0;overflow-wrap:anywhere}.measure p{margin:0;font-size:13px;color:var(--pg-soft)}
.measure>i.corner{width:64px;height:44px;background:none;border:2px solid var(--pg-ink)}.measure .glyph{flex:none;width:96px;line-height:1;overflow:hidden}
.shadows{display:flex;flex-wrap:wrap;gap:16px;margin-bottom:14px}
.shadows figure{margin:0;padding:34px 34px 14px;background:var(--pg-ground);color:var(--pg-ink);border:1px solid var(--pg-rule)}
.shadows figure div{width:150px;height:96px;background:var(--pg-surface)}
.shadows figcaption{margin-top:26px;font-size:12px}
.curves{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:26px 20px}
.curve svg{display:block;width:120px}.curve .box{fill:none;stroke:var(--pg-rule)}.curve .line{fill:none;stroke:var(--pg-ink);stroke-width:3}
.curve .run{display:block;width:120px;height:12px;margin:8px 0 10px;background:color-mix(in srgb,var(--pg-ink) 9%,transparent)}
.curve .run i{display:block;width:12px;height:12px;background:var(--pg-ink)}
.curve:hover .run i{transform:translateX(108px);transition:transform 900ms var(--ease)}
.curve p{margin:0 0 4px;font-size:13px;color:var(--pg-soft)}
.card{padding:26px 0 30px;border-top:1px solid var(--pg-rule)}.card:first-of-type{border-top:0;padding-top:0}
.card>h3{margin:0;font-size:23px;font-weight:900;letter-spacing:-.04em}.card .sub{color:var(--pg-soft);margin:4px 0 0}
.grounds{display:flex;flex-wrap:wrap;gap:20px 24px;align-items:flex-start;margin-top:18px}
.ground{margin:0;max-width:100%}.ground .fit{box-shadow:var(--pg-shadow)}
.ground figcaption,.shots figcaption,.logos figcaption,.tiles figcaption{margin-top:7px;font-size:12px;color:var(--pg-soft)}
.guide{margin-top:22px}.guide h4,.guide h5{margin:16px 0 6px}
figure{margin:0}
.shots{display:grid;gap:22px 18px}.shots.tall{grid-template-columns:repeat(auto-fill,minmax(150px,1fr))}.shots.wide{grid-template-columns:repeat(auto-fill,minmax(280px,1fr))}
.shots img{display:block;width:100%;height:auto;border:1px solid var(--pg-rule)}
.logos{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:22px 18px}
.logos a{display:flex;align-items:center;justify-content:center;height:168px;padding:24px;background:var(--pg-surface);border:1px solid var(--pg-rule)}
.logos img{display:block;width:auto;height:auto;max-width:100%;max-height:118px}
.logos .on-dark a{background:${PLAIN.dark.surface};color-scheme:dark}.logos .on-light a{background:#fbfaf6;color-scheme:light}
.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:16px 12px}
.tiles img{display:block;width:100%;aspect-ratio:1}
.tiles figcaption{text-align:center;margin-top:5px}
.pick{display:none}
@media (max-width:820px){
  body{display:block}
  .side{position:static;height:auto;border-right:0;border-bottom:1px solid var(--pg-rule);padding:18px 18px 16px}
  .side h2,.side ul,.built{display:none}
  .pick{display:block;width:100%;height:44px;margin-top:14px;font:inherit;color:inherit;background:var(--pg-surface);border:1px solid var(--pg-ink);border-radius:0;padding:0 10px}
  .ground-switch{margin-top:10px}
  .view>h1{font-size:30px}
}
@media (prefers-reduced-motion:reduce){.curve:hover .run i{transition:none}}`;

const js = `
const views=[...document.querySelectorAll('.view')],links=[...document.querySelectorAll('.side a[href^="#"]')],pick=document.querySelector('.pick');
// frames keep their own size and are scaled down to the room they have
function fit(){for(const f of document.querySelectorAll('.view.on .fit')){const w=+f.style.getPropertyValue('--w'),h=+f.style.getPropertyValue('--h'),k=Math.min(1,f.clientWidth/w);f.firstElementChild.style.transform=k<1?'scale('+k+')':'';f.style.height=h*k+'px'}}
// a view's own id is not its address, so the browser has no target of its own to scroll to and a view opens at its top
function show(){
  let want='';try{want=decodeURIComponent(location.hash.slice(1))}catch{}
  const inner=document.getElementById(want),at=views.find(v=>v.dataset.id===want)||inner?.closest('.view')||views[0];
  for(const v of views)v.classList.toggle('on',v===at);
  for(const a of links)a.getAttribute('href')==='#'+at.dataset.id?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current');
  pick.value=at.dataset.id;document.title=(at===views[0]?'':at.dataset.name+' · ')+document.body.dataset.title;
  fit();inner&&want!==at.dataset.id?inner.scrollIntoView():scrollTo(0,0)}
addEventListener('hashchange',show);addEventListener('resize',fit);pick.addEventListener('change',()=>{location.hash=pick.value});
// the page's ground: the reader's own unless they have chosen one here
const root=document.documentElement,buttons=[...document.querySelectorAll('.ground-switch button')],hero=document.querySelector('.hero iframe');
function ground(t,keep){root.dataset.theme=t;for(const b of buttons)b.setAttribute('aria-pressed',b.value===t);
  if(hero)hero.src=hero.getAttribute('src').replace(/#.*$/,'')+'#'+t; // the cover stands on the page's own ground
  if(keep)try{localStorage.setItem('ds-ground',t)}catch{}}
let chosen=null;try{chosen=localStorage.getItem('ds-ground')}catch{}
const wanted=matchMedia('(prefers-color-scheme: dark)').matches,own=buttons.find(b=>(b.dataset.dark==='1')===wanted);
ground(buttons.some(b=>b.value===chosen)?chosen:(own||buttons[0]||{value:root.dataset.theme}).value);
for(const b of buttons)b.addEventListener('click',()=>ground(b.value,true));
show();`;

const html = `<!doctype html>
<html lang="en" data-theme="${first}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${name} design system</title>
<meta name="robots" content="noindex">
<style>${css}</style>
</head>
<body data-title="${name} design system">
<nav class="side" aria-label="the design system’s pages">
  <a class="mark" href="#${views[0].id}">${name}<i></i></a>
  <p>design system</p>
  <select class="pick" aria-label="page">${views.map(v => `<option value="${v.id}">${v.part ? esc(v.part) + ': ' : ''}${esc(v.name)}</option>`).join('')}</select>
  ${menu}
  ${themes.length > 1 ? `<div class="ground-switch" role="group" aria-label="this page’s ground">${themes.map(t => `<button type="button" value="${t}" data-dark="${isDark(t) ? 1 : 0}" aria-pressed="false">${esc(themeName[t].replace(/\s*\(.*\)$/, ''))}</button>`).join('')}</div>` : ''}
  <p class="built">drawn from the repository${commit ? ` at ${esc(commit)}` : ''}</p>
</nav>
<main>
${views.map(v => `<section class="view" id="view-${v.id}" data-id="${v.id}" data-name="${esc(v.name)}"><h1${v.id === 'cover' ? ' class="quiet"' : ''}>${v.id === 'cover' ? `${name} design system` : esc(v.name)}</h1>${v.html}</section>`).join('\n')}
</main>
<script>${js}</script>
</body>
</html>
`;
writeFileSync(join(OUT, 'index.html'), html);
const digest = fingerprint(OUT);
writeFileSync(join(OUT, receipt), digest + '\n');
function checkOutput(dir) {
  if (!lstatSync(dir).isDirectory()) throw new Error(`choose an empty output directory: ${target}`);
  if (!readdirSync(dir).length) return;
  const marker = join(dir, receipt);
  const stat = lstatSync(marker, { throwIfNoEntry: false });
  // Adopt an older, unmarked page only when every generated byte already matches.
  const expected = !stat ? digest : stat.isFile() ? readFileSync(marker, 'utf8').trim() : null;
  if (fingerprint(dir) !== expected) throw new Error(`output contains other or edited files: choose a fresh --out folder (${target})`);
  return stat && expected === digest;
}
const existing = lstatSync(target, { throwIfNoEntry: false });
if (!existing || !checkOutput(target)) {
  if (existing) renameSync(target, previous);
  try {
    // Check the folder we actually moved, in case another writer changed it since our check.
    if (existing) checkOutput(previous);
    renameSync(OUT, target);
  } catch (error) {
    if (existing && !existsSync(target)) renameSync(previous, target);
    throw error;
  }
  if (existing) rmSync(previous, { recursive: true });
}
console.log(`design system page: ${views.length} views, ${cards.length} components, ${assetGroups.reduce((n, a) => n + a.files.length, 0)} pictures -> ${join(target, 'index.html')}`);
