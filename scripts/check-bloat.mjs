#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const DEFAULT_LIMITS = {
  maxTestFiles: 26,
  maxTestLoc: 26000,
};

const IGNORED_DIRS = new Set([".git", "node_modules", "out", ".next", "dist", ".wrangler"]);
const CODE_EXTS = new Set([".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx"]);
const TEST_FILE_RE = /(?:(?:^|[-.])test\.(?:[cm]?[jt]sx?)$|\.(?:test|spec)\.[cm]?[jt]sx?$|^test-.*\.(?:[cm]?[jt]sx?)$|^qa-.*\.mjs$)/;
const REGEX_PREV_KEYWORDS = new Set([
  "return", "case", "throw", "in", "of", "typeof", "void", "delete", "new", "yield", "await", "else", "do",
]);
const STMT_HEADER_KEYWORDS = new Set(["if", "while", "for", "with"]);

function walk(root, relDir, out = []) {
  const fullDir = relDir ? join(root, relDir) : root;
  if (!existsSync(fullDir)) return out;
  for (const entry of readdirSync(fullDir, { withFileTypes: true })) {
    const rel = relDir ? `${relDir}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      walk(root, rel, out);
    } else if (entry.isFile()) {
      out.push(rel);
    }
  }
  return out;
}

/**
 * Strip JS/TS/JSX comments, string literals, and regex literals while preserving line numbers
 * and template `${...}` expressions so prose/regexes/JSX never desync or false-positive.
 */
export function stripJsNonCode(src, { isJsx = false } = {}) {
  let out = "";
  let i = 0;
  let prevKind = "punct";
  const tplBraces = [];
  const parenStack = [];

  const isIdStart = (c) => /[A-Za-z_$]/.test(c);
  const isIdPart = (c) => /[A-Za-z0-9_$]/.test(c);

  while (i < src.length) {
    const ch = src[i];
    const next = src[i + 1];

    if (ch === "/" && next === "/") {
      i += 2;
      while (i < src.length && src[i] !== "\n") i++;
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) {
        if (src[i] === "\n") out += "\n";
        i++;
      }
      i += 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const q = ch;
      out += " ";
      i++;
      while (i < src.length) {
        const c = src[i++];
        if (c === "\\" && i < src.length) {
          if (src[i] === "\n") out += "\n";
          i++;
        } else if (c === "\n") {
          out += "\n";
          break;
        } else if (c === q) {
          break;
        }
      }
      prevKind = "expr-end";
      continue;
    }
    if (ch === "`") {
      out += " ";
      i++;
      while (i < src.length) {
        const c = src[i++];
        if (c === "\\" && i < src.length) {
          if (src[i] === "\n") out += "\n";
          i++;
        } else if (c === "\n") {
          out += "\n";
        } else if (c === "`") {
          prevKind = "expr-end";
          break;
        } else if (c === "$" && src[i] === "{") {
          i++;
          out += " ";
          tplBraces.push(0);
          prevKind = "punct";
          break;
        }
      }
      continue;
    }
    if (ch === "{" && tplBraces.length > 0) {
      tplBraces[tplBraces.length - 1]++;
      out += ch;
      i++;
      prevKind = "punct";
      continue;
    }
    if (ch === "}" && tplBraces.length > 0) {
      if (tplBraces[tplBraces.length - 1] === 0) {
        tplBraces.pop();
        out += " ";
        i++;
        while (i < src.length) {
          const c = src[i++];
          if (c === "\\" && i < src.length) {
            if (src[i] === "\n") out += "\n";
            i++;
          } else if (c === "\n") {
            out += "\n";
          } else if (c === "`") {
            prevKind = "expr-end";
            break;
          } else if (c === "$" && src[i] === "{") {
            i++;
            out += " ";
            tplBraces.push(0);
            prevKind = "punct";
            break;
          }
        }
        continue;
      }
      tplBraces[tplBraces.length - 1]--;
      out += ch;
      i++;
      prevKind = "punct";
      continue;
    }
    if ((ch === "+" && next === "+") || (ch === "-" && next === "-")) {
      out += ch + next;
      i += 2;
      prevKind = prevKind === "expr-end" ? "expr-end" : "punct";
      continue;
    }
    if (ch === "/" && prevKind !== "expr-end") {
      const jsxSlash = isJsx && (src[i - 1] === "<" || (next === ">" && src[i + 2] !== "/"));
      if (!jsxSlash) {
        let j = i + 1;
        let inClass = false;
        let closed = false;
        while (j < src.length) {
          const c = src[j++];
          if (c === "\\" && j < src.length && src[j] !== "\n") {
            j++;
          } else if (c === "\n") {
            break;
          } else if (c === "[") {
            inClass = true;
          } else if (c === "]") {
            inClass = false;
          } else if (c === "/" && !inClass) {
            closed = true;
            break;
          }
        }
        if (closed) {
          while (j < src.length && /[a-z]/i.test(src[j])) j++;
          out += " ";
          i = j;
          prevKind = "expr-end";
          continue;
        }
      }
    }
    if (isIdStart(ch)) {
      let j = i + 1;
      while (j < src.length && isIdPart(src[j])) j++;
      const word = src.slice(i, j);
      out += word;
      i = j;
      if (STMT_HEADER_KEYWORDS.has(word)) prevKind = "stmt-kw";
      else if (REGEX_PREV_KEYWORDS.has(word)) prevKind = "punct";
      else prevKind = "expr-end";
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let j = i + 1;
      while (j < src.length && /[0-9a-fA-FxXoObBn._]/.test(src[j])) j++;
      out += src.slice(i, j);
      i = j;
      prevKind = "expr-end";
      continue;
    }
    if (/\s/.test(ch)) {
      out += ch;
      i++;
      continue;
    }
    if (ch === "(") {
      parenStack.push(prevKind === "stmt-kw" ? "stmt-header" : "expr");
      out += ch;
      i++;
      prevKind = "punct";
      continue;
    }
    if (ch === ")") {
      const kind = parenStack.pop();
      out += ch;
      i++;
      prevKind = kind === "stmt-header" ? "punct" : "expr-end";
      continue;
    }
    out += ch;
    i++;
    prevKind = ch === "]" ? "expr-end" : "punct";
  }
  return out;
}

/** Parse JSONC safely: strips comments and trailing commas strictly outside JSON strings. */
export function parseJsonc(raw) {
  let noComments = "";
  let i = 0;
  while (i < raw.length) {
    const ch = raw[i];
    const next = raw[i + 1];
    if (ch === '"') {
      noComments += ch;
      i++;
      while (i < raw.length) {
        const c = raw[i++];
        noComments += c;
        if (c === "\\" && i < raw.length) noComments += raw[i++];
        else if (c === '"') break;
      }
      continue;
    }
    if (ch === "/" && next === "/") {
      i += 2;
      while (i < raw.length && raw[i] !== "\n") i++;
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < raw.length && !(raw[i] === "*" && raw[i + 1] === "/")) i++;
      i += 2;
      continue;
    }
    noComments += ch;
    i++;
  }
  let clean = "";
  let inStr = false;
  for (let k = 0; k < noComments.length; k++) {
    const ch = noComments[k];
    if (inStr) {
      clean += ch;
      if (ch === "\\" && k + 1 < noComments.length) clean += noComments[++k];
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      clean += ch;
      continue;
    }
    if (ch === ",") {
      let m = k + 1;
      while (m < noComments.length && /\s/.test(noComments[m])) m++;
      if (noComments[m] === "}" || noComments[m] === "]") continue;
    }
    clean += ch;
  }
  return JSON.parse(clean);
}

function countLines(text) {
  if (!text) return 0;
  let count = 0;
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) count++;
  return text.endsWith("\n") ? count : count + 1;
}

function stripYamlComment(line) {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (ch === "#" && !inSingle && !inDouble && (i === 0 || /\s/.test(line[i - 1]))) {
      return line.slice(0, i);
    }
  }
  return line;
}

function parseWorkflowJobs(yaml) {
  const lines = yaml.split(/\r?\n/);
  const jobs = [];
  let inJobs = false;
  let jobIndent = null;
  let current = null;

  for (const rawLine of lines) {
    const line = stripYamlComment(rawLine);
    if (!line.trim()) continue;
    const indent = line.match(/^\s*/)[0].length;
    if (indent === 0) {
      inJobs = /^jobs:\s*$/.test(line);
      current = null;
      jobIndent = null;
      continue;
    }
    if (!inJobs) continue;
    if (jobIndent === null) jobIndent = indent;
    if (indent === jobIndent) {
      const m = line.trim().match(/^([A-Za-z0-9_-]+):\s*$/);
      if (m) {
        current = { name: m[1], header: [], stepLines: [], inSteps: false, stepsIndent: null };
        jobs.push(current);
      } else {
        current = null;
      }
      continue;
    }
    if (!current) continue;
    if (!current.inSteps && /^steps:\s*$/.test(line.trim())) {
      current.inSteps = true;
      current.stepsIndent = indent;
      continue;
    }
    if (current.inSteps && indent <= current.stepsIndent && !line.trim().startsWith("-")) {
      current.inSteps = false;
    }
    if (current.inSteps) current.stepLines.push(rawLine);
    else current.header.push(line);
  }

  return jobs.map((job) => ({
    name: job.name,
    headerText: job.header.join("\n"),
    steps: splitSteps(job.stepLines),
  }));
}

/** Split `steps:` lines using the actual indentation of its first `- ` item (handles 4- or 6-space YAML). */
function splitSteps(stepLines) {
  const steps = [];
  let itemIndent = null;
  let current = null;
  for (const rawLine of stepLines) {
    const trimmed = stripYamlComment(rawLine).trim();
    if (!trimmed) {
      if (current) current.push(rawLine);
      continue;
    }
    const indent = rawLine.match(/^\s*/)[0].length;
    if (itemIndent === null && /^-\s/.test(trimmed)) itemIndent = indent;
    if (itemIndent !== null && indent === itemIndent && /^-\s/.test(trimmed)) {
      current = [rawLine];
      steps.push(current);
    } else if (current) {
      current.push(rawLine);
    }
  }
  return steps.map((lines) => lines.join("\n"));
}

function hasPullRequestTrigger(activeYaml) {
  return (
    /^\s+pull_request:/m.test(activeYaml) ||
    /^on:\s*pull_request\b/m.test(activeYaml) ||
    /^on:\s*\[[^\]]*\bpull_request\b[^\]]*\]/m.test(activeYaml)
  );
}

/** Expand a strict numeric cron field into a sorted array of matching integers (null if invalid). */
function expandCronField(field, min, max) {
  const trimmed = String(field).trim();
  if (!trimmed) return null;
  const values = new Set();
  for (const rawPart of trimmed.split(",")) {
    const part = rawPart.trim();
    if (!part) return null;
    const pieces = part.split("/");
    if (pieces.length > 2) return null;
    const [rangePart, stepPart] = pieces;
    if (!rangePart) return null;
    const step = stepPart !== undefined ? (/^\d+$/.test(stepPart) ? Number(stepPart) : NaN) : 1;
    if (!Number.isInteger(step) || step <= 0) return null;
    let start = min;
    let end = max;
    if (rangePart !== "*") {
      if (rangePart.includes("-")) {
        const bounds = rangePart.split("-");
        if (bounds.length !== 2 || !/^\d+$/.test(bounds[0]) || !/^\d+$/.test(bounds[1])) return null;
        start = Number(bounds[0]);
        end = Number(bounds[1]);
        if (start > end || start < min || end > max) return null;
      } else {
        if (!/^\d+$/.test(rangePart)) return null;
        const single = Number(rangePart);
        if (single < min || single > max) return null;
        start = single;
        end = stepPart !== undefined ? max : single;
      }
    }
    for (let v = start; v <= end; v += step) values.add(v);
  }
  return [...values].sort((a, b) => a - b);
}

export function minCronMinuteGap(cronExpr) {
  const parts = String(cronExpr).trim().split(/\s+/);
  if (parts.length !== 5) return null;
  const mins = expandCronField(parts[0], 0, 59);
  if (!mins || mins.length === 0) return null;
  if (mins.length === 1) return 60;
  let minGap = 60;
  for (let i = 1; i < mins.length; i++) minGap = Math.min(minGap, mins[i] - mins[i - 1]);
  minGap = Math.min(minGap, 60 - mins[mins.length - 1] + mins[0]);
  return minGap;
}

/** True only if the cron runs EVERY day (dom=*, month=*, dow=*) at the given UTC hour:minute. */
export function cronMatchesDailyUtc(cronExpr, hour, minute) {
  const parts = String(cronExpr).trim().split(/\s+/);
  if (parts.length !== 5) return false;
  if (parts[2] !== "*" || parts[3] !== "*" || parts[4] !== "*") return false;
  const mins = expandCronField(parts[0], 0, 59);
  const hours = expandCronField(parts[1], 0, 23);
  return Boolean(mins?.includes(minute) && hours?.includes(hour));
}

export function checkBloat(rootDir, limits = DEFAULT_LIMITS) {
  const errors = [];
  const files = [...walk(rootDir, "src"), ...walk(rootDir, "workers"), ...walk(rootDir, "scripts")].sort();

  const testFiles = [];
  let testLoc = 0;
  const waitForTimeoutHits = [];

  for (const rel of files) {
    const base = rel.slice(rel.lastIndexOf("/") + 1);
    const ext = extname(rel);
    const isTest = TEST_FILE_RE.test(base);
    const shouldScanWait = rel !== "scripts/check-bloat.mjs" && CODE_EXTS.has(ext);
    if (!isTest && !shouldScanWait) continue;

    const text = readFileSync(join(rootDir, rel), "utf8");
    if (isTest) {
      testFiles.push(rel);
      testLoc += countLines(text);
    }

    if (shouldScanWait && text.includes("waitForTimeout")) {
      const clean = stripJsNonCode(text, { isJsx: ext === ".tsx" || ext === ".jsx" });
      const lines = clean.split(/\r?\n/);
      for (let idx = 0; idx < lines.length; idx++) {
        if (/\bwaitForTimeout\s*\(/.test(lines[idx])) {
          waitForTimeoutHits.push(`${rel}:${idx + 1}`);
        }
      }
    }
  }

  if (testFiles.length > limits.maxTestFiles) {
    errors.push(
      `Test/QA file budget exceeded: ${testFiles.length} > ${limits.maxTestFiles}. Extend an existing test or prune redundant checks before adding files.`,
    );
  }
  if (testLoc > limits.maxTestLoc) {
    errors.push(
      `Test/QA LOC budget exceeded: ${testLoc} > ${limits.maxTestLoc}. Keep tests lean and prove logic once at the lowest layer.`,
    );
  }
  if (waitForTimeoutHits.length > 0) {
    errors.push(
      `Banned waitForTimeout( found in ${waitForTimeoutHits.join(", ")}. Wait on explicit UI, network, or DOM state instead.`,
    );
  }

  // CI workflow hygiene
  const workflowDir = join(rootDir, ".github/workflows");
  if (existsSync(workflowDir)) {
    const workflows = readdirSync(workflowDir)
      .filter((name) => /\.(?:yml|yaml)$/.test(name))
      .sort();
    for (const name of workflows) {
      const rel = `.github/workflows/${name}`;
      const raw = readFileSync(join(workflowDir, name), "utf8");
      const active = raw
        .split(/\r?\n/)
        .map(stripYamlComment)
        .filter((l) => l.trim())
        .join("\n");
      const isPrWorkflow = hasPullRequestTrigger(active);

      if (!/^concurrency:/m.test(active)) {
        errors.push(`${rel}: missing top-level concurrency group.`);
      } else if (isPrWorkflow && /^\s+cancel-in-progress:\s*false\b/m.test(active)) {
        errors.push(`${rel}: PR workflow sets cancel-in-progress: false instead of cancelling superseded PR runs.`);
      }
      if (name === "preview.yml") {
        if (!/^\s+paths-ignore:/m.test(active)) {
          errors.push(`${rel}: missing paths-ignore so docs/non-site PRs skip preview builds.`);
        }
        if (!/^\s+cancel-in-progress:\s*true\b/m.test(active)) {
          errors.push(`${rel}: PR preview workflow must set cancel-in-progress: true.`);
        }
      }

      for (const job of parseWorkflowJobs(raw)) {
        if (!/^\s+timeout-minutes:\s*\d+/m.test(job.headerText)) {
          errors.push(`${rel}: job "${job.name}" is missing job-level timeout-minutes.`);
        }
        for (let stepIdx = 0; stepIdx < job.steps.length; stepIdx++) {
          const stepActive = job.steps[stepIdx].split(/\r?\n/).map(stripYamlComment).join("\n");
          if (/playwright\s+install\b/.test(stepActive)) {
            const match = stepActive.match(
              /^\s*(?:-\s+)?if:\s*[^\n]*steps\.([A-Za-z0-9_-]+)\.outputs\.cache-hit\s*!=\s*['"]true['"]/m,
            );
            if (!match) {
              errors.push(`${rel}: job "${job.name}" runs playwright install without gating on cache-hit != 'true'.`);
            } else {
              const cacheId = match[1];
              const exactIdRe = new RegExp(`^\\s*(?:-\\s+)?id:\\s*['"]?${cacheId}['"]?(?:\\s|$)`, "m");
              const hasPriorMatchingCache = job.steps.slice(0, stepIdx).some((s) => {
                const prior = s.split(/\r?\n/).map(stripYamlComment).join("\n");
                return exactIdRe.test(prior) && /uses:\s*actions\/cache(?:\/restore)?@/.test(prior);
              });
              if (!hasPriorMatchingCache) {
                errors.push(`${rel}: job "${job.name}" checks steps.${cacheId}.outputs.cache-hit without a preceding actions/cache step with exact id "${cacheId}".`);
              }
            }
          }
        }
      }
    }
  }

  // Worker cron hygiene across all workers/*/wrangler*.jsonc configs & env.* blocks
  const wranglerFiles = walk(rootDir, "workers").filter((rel) => /(?:^|\/)wrangler(?:\.[^.]+)?\.jsonc?$/.test(rel));
  for (const rel of wranglerFiles) {
    const cfg = parseJsonc(readFileSync(join(rootDir, rel), "utf8"));
    const prodCrons = cfg?.triggers?.crons ?? [];
    for (const expr of prodCrons) {
      const gap = minCronMinuteGap(expr);
      if (gap === null) {
        errors.push(`${rel} (production): unparseable cron expression "${expr}".`);
      } else if (gap < 5) {
        errors.push(`${rel} (production): cron "${expr}" fires faster than every 5 minutes (min gap ${gap}m).`);
      }
    }
    for (const [envName, envCfg] of Object.entries(cfg?.env ?? {})) {
      const envCrons = envCfg?.triggers?.crons;
      if (envName === "staging") {
        if (!Array.isArray(envCrons) || envCrons.length > 0) {
          errors.push(`${rel}: env.staging must explicitly set "triggers": { "crons": [] } to prevent idle staging cron burn.`);
        }
        continue;
      }
      for (const expr of envCrons ?? []) {
        const gap = minCronMinuteGap(expr);
        if (gap === null) {
          errors.push(`${rel} (env.${envName}): unparseable cron expression "${expr}".`);
        } else if (gap < 5) {
          errors.push(`${rel} (env.${envName}): cron "${expr}" fires faster than every 5 minutes (min gap ${gap}m).`);
        }
      }
    }
    if (rel === "workers/booking/wrangler.jsonc") {
      if (!prodCrons.some((expr) => cronMatchesDailyUtc(expr, 3, 10))) {
        errors.push(`${rel}: production triggers.crons must hit 03:10 UTC daily so nightly series top-up and row pruning run.`);
      }
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    stats: {
      testFiles: testFiles.length,
      maxTestFiles: limits.maxTestFiles,
      testLoc,
      maxTestLoc: limits.maxTestLoc,
      waitForTimeoutHits: waitForTimeoutHits.length,
    },
  };
}

const entryPath = process.argv[1]
  ? (() => {
      try {
        return realpathSync(resolve(process.argv[1]));
      } catch {
        return resolve(process.argv[1]);
      }
    })()
  : "";
const isCli = Boolean(entryPath) && import.meta.url === pathToFileURL(entryPath).href;
if (isCli) {
  const start = performance.now();
  const rootDir = resolve(fileURLToPath(new URL("..", import.meta.url)));
  const result = checkBloat(rootDir);
  const elapsedMs = Math.round(performance.now() - start);
  if (!result.ok) {
    console.error(`check-bloat: FAILED (${elapsedMs}ms)`);
    for (const err of result.errors) console.error(`  - ${err}`);
    process.exit(1);
  }
  const { testFiles, maxTestFiles, testLoc, maxTestLoc } = result.stats;
  console.log(
    `check-bloat: OK (${testFiles}/${maxTestFiles} test/QA files, ${testLoc}/${maxTestLoc} LOC, 0 waitForTimeout, CI & crons clean) in ${elapsedMs}ms`,
  );
}
