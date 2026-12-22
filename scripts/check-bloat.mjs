#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const DEFAULT_LIMITS = { maxTestFiles: 26, maxTestLoc: 26000 };

const IGNORED_DIRS = new Set([".git", "node_modules", "out", ".next", "dist", ".wrangler"]);
const CODE_EXTS = new Set([".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx"]);
const TEST_FILE_RE = /(?:(?:^|[-.])test\.(?:[cm]?[jt]sx?)$|\.(?:test|spec)\.[cm]?[jt]sx?$|^test-.*\.(?:[cm]?[jt]sx?)$|^qa-.*\.mjs$)/;
const REGEX_PREV_KW = new Set(["return", "case", "throw", "in", "of", "typeof", "void", "delete", "new", "yield", "await", "else", "do"]);
const STMT_KW = new Set(["if", "while", "for", "with"]);

function walk(root, relDir, out = []) {
  const full = relDir ? join(root, relDir) : root;
  if (!existsSync(full)) return out;
  for (const e of readdirSync(full, { withFileTypes: true })) {
    const rel = relDir ? `${relDir}/${e.name}` : e.name;
    if (e.isDirectory()) { if (!IGNORED_DIRS.has(e.name)) walk(root, rel, out); }
    else if (e.isFile()) out.push(rel);
  }
  return out;
}

/** Strip JS/TS/JSX comments, strings, and regexes while preserving line numbers and `${...}` code. */
export function stripJsNonCode(src, { isJsx = false } = {}) {
  let out = "", i = 0, prev = "punct";
  const tplBraces = [], parens = [];
  const scanTpl = () => {
    out += " ";
    while (i < src.length) {
      const c = src[i++];
      if (c === "\\" && i < src.length) { if (src[i++] === "\n") out += "\n"; }
      else if (c === "\n") out += "\n";
      else if (c === "`") { prev = "expr-end"; return; }
      else if (c === "$" && src[i] === "{") { i++; out += " "; tplBraces.push(0); prev = "punct"; return; }
    }
  };
  while (i < src.length) {
    const ch = src[i], nx = src[i + 1];
    if (ch === "/" && nx === "/") { for (i += 2; i < src.length && src[i] !== "\n"; i++); continue; }
    if (ch === "/" && nx === "*") {
      for (i += 2; i < src.length && !(src[i] === "*" && src[i + 1] === "/"); i++) if (src[i] === "\n") out += "\n";
      i += 2; continue;
    }
    if (ch === '"' || ch === "'") {
      out += " "; i++;
      while (i < src.length) {
        const c = src[i++];
        if (c === "\\" && i < src.length) { if (src[i++] === "\n") out += "\n"; }
        else if (c === "\n") { out += "\n"; break; }
        else if (c === ch) break;
      }
      prev = "expr-end"; continue;
    }
    if (ch === "`") { i++; scanTpl(); continue; }
    if (ch === "{" && tplBraces.length) { tplBraces[tplBraces.length - 1]++; out += ch; i++; prev = "punct"; continue; }
    if (ch === "}" && tplBraces.length) {
      i++;
      if (tplBraces[tplBraces.length - 1] === 0) { tplBraces.pop(); scanTpl(); }
      else { tplBraces[tplBraces.length - 1]--; out += ch; prev = "punct"; }
      continue;
    }
    if ((ch === "+" && nx === "+") || (ch === "-" && nx === "-")) {
      out += ch + nx; i += 2; prev = prev === "expr-end" ? "expr-end" : "punct"; continue;
    }
    if (ch === "/" && prev !== "expr-end" && !(isJsx && (src[i - 1] === "<" || (nx === ">" && src[i + 2] !== "/")))) {
      let j = i + 1, cls = false, ok = false;
      while (j < src.length) {
        const c = src[j++];
        if (c === "\\" && j < src.length && src[j] !== "\n") j++;
        else if (c === "\n") break;
        else if (c === "[") cls = true;
        else if (c === "]") cls = false;
        else if (c === "/" && !cls) { ok = true; break; }
      }
      if (ok) { while (j < src.length && /[a-z]/i.test(src[j])) j++; out += " "; i = j; prev = "expr-end"; continue; }
    }
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i + 1; while (j < src.length && /[A-Za-z0-9_$]/.test(src[j])) j++;
      const w = src.slice(i, j); out += w; i = j;
      prev = STMT_KW.has(w) ? "stmt-kw" : REGEX_PREV_KW.has(w) ? "punct" : "expr-end"; continue;
    }
    if (/[0-9]/.test(ch)) {
      let j = i + 1; while (j < src.length && /[0-9a-fA-FxXoObBn._]/.test(src[j])) j++;
      out += src.slice(i, j); i = j; prev = "expr-end"; continue;
    }
    if (/\s/.test(ch)) { out += ch; i++; continue; }
    if (ch === "(") { parens.push(prev === "stmt-kw" ? "stmt" : "expr"); out += ch; i++; prev = "punct"; continue; }
    if (ch === ")") { out += ch; i++; prev = parens.pop() === "stmt" ? "punct" : "expr-end"; continue; }
    out += ch; i++; prev = ch === "]" ? "expr-end" : "punct";
  }
  return out;
}

/** Parse JSONC strictly: strips comments and trailing commas only outside JSON strings. */
export function parseJsonc(raw) {
  let out = "", i = 0;
  while (i < raw.length) {
    const ch = raw[i], nx = raw[i + 1];
    if (ch === '"') {
      out += ch; i++;
      while (i < raw.length) {
        const c = raw[i++]; out += c;
        if (c === "\\" && i < raw.length) out += raw[i++];
        else if (c === '"') break;
      }
    } else if (ch === "/" && nx === "/") { for (i += 2; i < raw.length && raw[i] !== "\n"; i++); }
    else if (ch === "/" && nx === "*") { for (i += 2; i < raw.length && !(raw[i] === "*" && raw[i + 1] === "/"); i++); i += 2; }
    else { out += ch; i++; }
  }
  let clean = "", inStr = false;
  for (let k = 0; k < out.length; k++) {
    const ch = out[k];
    if (inStr) { clean += ch; if (ch === "\\" && k + 1 < out.length) clean += out[++k]; else if (ch === '"') inStr = false; }
    else if (ch === '"') { inStr = true; clean += ch; }
    else if (ch === ",") {
      let m = k + 1; while (m < out.length && /\s/.test(out[m])) m++;
      if (out[m] !== "}" && out[m] !== "]") clean += ch;
    } else clean += ch;
  }
  return JSON.parse(clean);
}

const countLines = (s) => (s ? (s.match(/\n/g)?.length ?? 0) + (s.endsWith("\n") ? 0 : 1) : 0);

function stripYamlComment(line) {
  for (let i = 0, sq = false, dq = false; i < line.length; i++) {
    const c = line[i];
    if (c === "'" && !dq) sq = !sq;
    else if (c === '"' && !sq) dq = !dq;
    else if (c === "#" && !sq && !dq && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i);
  }
  return line;
}

function parseWorkflowJobs(yaml) {
  const jobs = [];
  let inJobs = false, jobIndent = null, cur = null;
  for (const raw of yaml.split(/\r?\n/)) {
    const line = stripYamlComment(raw);
    if (!line.trim()) continue;
    const ind = line.match(/^\s*/)[0].length;
    if (ind === 0) { inJobs = /^jobs:\s*$/.test(line); cur = null; jobIndent = null; continue; }
    if (!inJobs) continue;
    if (jobIndent === null) jobIndent = ind;
    if (ind === jobIndent) {
      const m = line.trim().match(/^([A-Za-z0-9_-]+):\s*$/);
      cur = m ? { name: m[1], header: [], stepLines: [], inSteps: false, stepsInd: null } : null;
      if (cur) jobs.push(cur);
      continue;
    }
    if (!cur) continue;
    if (!cur.inSteps && /^steps:\s*$/.test(line.trim())) { cur.inSteps = true; cur.stepsInd = ind; continue; }
    if (cur.inSteps && ind <= cur.stepsInd && !line.trim().startsWith("-")) cur.inSteps = false;
    if (cur.inSteps) cur.stepLines.push(raw); else cur.header.push(line);
  }
  return jobs.map((j) => {
    const steps = [];
    let itemInd = null, step = null;
    for (const raw of j.stepLines) {
      const t = stripYamlComment(raw).trim();
      if (!t) { if (step) step.push(raw); continue; }
      const ind = raw.match(/^\s*/)[0].length;
      if (itemInd === null && /^-\s/.test(t)) itemInd = ind;
      if (itemInd !== null && ind === itemInd && /^-\s/.test(t)) { step = [raw]; steps.push(step); }
      else if (step) step.push(raw);
    }
    return { name: j.name, headerText: j.header.join("\n"), steps: steps.map((s) => s.join("\n")) };
  });
}

const hasPrTrigger = (y) => /^\s+pull_request:/m.test(y) || /^on:\s*(?:pull_request\b|\[[^\]]*\bpull_request\b[^\]]*\])/m.test(y);

function expandCronField(field, min, max) {
  const vals = new Set();
  for (const raw of String(field).trim().split(",")) {
    const part = raw.trim(), pieces = part.split("/");
    if (!part || pieces.length > 2) return null;
    const [range, stepStr] = pieces;
    if (!range) return null;
    const step = stepStr !== undefined ? (/^\d+$/.test(stepStr) ? Number(stepStr) : NaN) : 1;
    if (!Number.isInteger(step) || step <= 0) return null;
    let lo = min, hi = max;
    if (range !== "*") {
      const b = range.split("-");
      if (b.length > 2 || b.some((x) => !/^\d+$/.test(x))) return null;
      lo = Number(b[0]); hi = b.length === 2 ? Number(b[1]) : (stepStr !== undefined ? max : lo);
      if (lo > hi || lo < min || hi > max) return null;
    }
    for (let v = lo; v <= hi; v += step) vals.add(v);
  }
  return vals.size ? [...vals].sort((a, b) => a - b) : null;
}

export function minCronMinuteGap(expr) {
  const p = String(expr).trim().split(/\s+/);
  if (p.length !== 5) return null;
  const mins = expandCronField(p[0], 0, 59), hours = expandCronField(p[1], 0, 23);
  if (!mins || !hours) return null;
  const times = [];
  for (const h of hours) for (const m of mins) times.push(h * 60 + m);
  if (times.length === 1) return 1440;
  let gap = 1440 - times[times.length - 1] + times[0];
  for (let i = 1; i < times.length; i++) gap = Math.min(gap, times[i] - times[i - 1]);
  return gap;
}

export function cronMatchesDailyUtc(expr, hour, minute) {
  const p = String(expr).trim().split(/\s+/);
  return p.length === 5 && p[2] === "*" && p[3] === "*" && p[4] === "*" &&
    Boolean(expandCronField(p[0], 0, 59)?.includes(minute) && expandCronField(p[1], 0, 23)?.includes(hour));
}

export function checkBloat(rootDir, limits = DEFAULT_LIMITS) {
  const errors = [];
  const testFiles = [], waitHits = [];
  let testLoc = 0;

  for (const rel of [...walk(rootDir, "src"), ...walk(rootDir, "workers"), ...walk(rootDir, "scripts")].sort()) {
    const ext = extname(rel);
    const isTest = TEST_FILE_RE.test(rel.slice(rel.lastIndexOf("/") + 1));
    const scanWait = rel !== "scripts/check-bloat.mjs" && CODE_EXTS.has(ext);
    if (!isTest && !scanWait) continue;
    const text = readFileSync(join(rootDir, rel), "utf8");
    if (isTest) { testFiles.push(rel); testLoc += countLines(text); }
    if (scanWait && text.includes("waitForTimeout")) {
      stripJsNonCode(text, { isJsx: ext === ".tsx" || ext === ".jsx" }).split(/\r?\n/).forEach((l, idx) => {
        if (/\bwaitForTimeout\s*\(/.test(l)) waitHits.push(`${rel}:${idx + 1}`);
      });
    }
  }

  if (testFiles.length > limits.maxTestFiles) errors.push(`Test/QA file budget exceeded: ${testFiles.length} > ${limits.maxTestFiles}.`);
  if (testLoc > limits.maxTestLoc) errors.push(`Test/QA LOC budget exceeded: ${testLoc} > ${limits.maxTestLoc}.`);
  if (waitHits.length) errors.push(`Banned waitForTimeout( found in ${waitHits.join(", ")}.`);

  const wfDir = join(rootDir, ".github/workflows");
  if (existsSync(wfDir)) {
    for (const name of readdirSync(wfDir).filter((n) => /\.(?:yml|yaml)$/.test(n)).sort()) {
      const rel = `.github/workflows/${name}`, raw = readFileSync(join(wfDir, name), "utf8");
      const active = raw.split(/\r?\n/).map(stripYamlComment).filter((l) => l.trim()).join("\n");
      if (!/^concurrency:/m.test(active)) errors.push(`${rel}: missing top-level concurrency group.`);
      else if (hasPrTrigger(active) && /^\s+cancel-in-progress:\s*false\b/m.test(active)) errors.push(`${rel}: PR workflow sets cancel-in-progress: false.`);
      if (name === "preview.yml") {
        if (!/^\s+paths-ignore:/m.test(active)) errors.push(`${rel}: missing paths-ignore.`);
        if (!/^\s+cancel-in-progress:\s*true\b/m.test(active)) errors.push(`${rel}: preview workflow must set cancel-in-progress: true.`);
      }
      // A tag can be moved to different code; these steps are handed the Cloudflare token.
      for (const [, use] of active.matchAll(/\buses:\s*(\S+)/g)) if (!/^\.\/|@[0-9a-f]{40}$/.test(use)) errors.push(`${rel}: pin ${use} to a full commit SHA.`);
      for (const job of parseWorkflowJobs(raw)) {
        if (!/^\s+timeout-minutes:\s*\d+/m.test(job.headerText)) errors.push(`${rel}: job "${job.name}" is missing job-level timeout-minutes.`);
        for (let idx = 0; idx < job.steps.length; idx++) {
          const step = job.steps[idx].split(/\r?\n/).map(stripYamlComment).join("\n");
          if (!/playwright\s+install\b/.test(step)) continue;
          const m = step.match(/^\s*(?:-\s+)?if:\s*[^\n]*steps\.([A-Za-z0-9_-]+)\.outputs\.cache-hit\s*!=\s*['"]true['"]/m);
          if (!m) errors.push(`${rel}: job "${job.name}" runs playwright install without gating on cache-hit != 'true'.`);
          else {
            const idRe = new RegExp(`^\\s*(?:-\\s+)?id:\\s*['"]?${m[1]}['"]?(?:\\s|$)`, "m");
            if (!job.steps.slice(0, idx).some((s) => { const p = s.split(/\r?\n/).map(stripYamlComment).join("\n"); return idRe.test(p) && /uses:\s*actions\/cache(?:\/restore)?@/.test(p); })) {
              errors.push(`${rel}: job "${job.name}" checks steps.${m[1]}.outputs.cache-hit without a preceding actions/cache step with exact id "${m[1]}".`);
            }
          }
        }
      }
    }
  }

  for (const rel of walk(rootDir, "workers").filter((r) => /(?:^|\/)wrangler(?:\.[^.]+)?\.jsonc?$/.test(r))) {
    const cfg = parseJsonc(readFileSync(join(rootDir, rel), "utf8"));
    const prod = cfg?.triggers?.crons ?? [];
    const checkList = (scope, list) => {
      for (const expr of list) {
        const gap = minCronMinuteGap(expr);
        if (gap === null) errors.push(`${rel} (${scope}): unparseable cron "${expr}".`);
        else if (gap < 5) errors.push(`${rel} (${scope}): cron "${expr}" fires faster than every 5 minutes (${gap}m).`);
      }
    };
    checkList("production", prod);
    for (const [envName, envCfg] of Object.entries(cfg?.env ?? {})) {
      const crons = envCfg?.triggers?.crons;
      if (envName === "staging") {
        if (!Array.isArray(crons) || crons.length > 0) errors.push(`${rel}: env.staging must explicitly set "triggers": { "crons": [] }.`);
      } else checkList(`env.${envName}`, crons ?? []);
    }
    if (rel === "workers/booking/wrangler.jsonc" && [cfg, ...Object.values(cfg?.env ?? {})].some((c) => c?.preview_urls !== false)) {
      errors.push(`${rel}: every environment must set "preview_urls": false; a preview runs old code on live bookings and payments.`);
    }
    if (rel === "workers/booking/wrangler.jsonc" && !prod.some((e) => cronMatchesDailyUtc(e, 3, 10))) {
      errors.push(`${rel}: production triggers.crons must hit 03:10 UTC daily.`);
    }
  }

  return { ok: errors.length === 0, errors, stats: { testFiles: testFiles.length, maxTestFiles: limits.maxTestFiles, testLoc, maxTestLoc: limits.maxTestLoc, waitForTimeoutHits: waitHits.length } };
}

const entry = process.argv[1] ? (() => { try { return realpathSync(resolve(process.argv[1])); } catch { return resolve(process.argv[1]); } })() : "";
if (entry && import.meta.url === pathToFileURL(entry).href) {
  const t0 = performance.now();
  const res = checkBloat(resolve(fileURLToPath(new URL("..", import.meta.url))));
  const ms = Math.round(performance.now() - t0);
  if (!res.ok) { console.error(`check-bloat: FAILED (${ms}ms)`); res.errors.forEach((e) => console.error(`  - ${e}`)); process.exit(1); }
  const { testFiles, maxTestFiles, testLoc, maxTestLoc } = res.stats;
  console.log(`check-bloat: OK (${testFiles}/${maxTestFiles} test/QA files, ${testLoc}/${maxTestLoc} LOC, 0 waitForTimeout, CI & crons clean) in ${ms}ms`);
}
