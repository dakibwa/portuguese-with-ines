/**
 * Printable monthly statement for a student (JSON and clean printable HTML).
 *
 * Uses the exact same receipt/VAT/refund/dispute rules as `receiptLines` so
 * student statements and teacher receipts never disagree: partial refunds are
 * netted accurately, full refunds net to €0, and disputed charges are excluded.
 */

import { formatEuros } from "./money.mjs";
import { realEmail } from "./no-email.mjs";
import { receiptLines } from "./receipts.mjs";
import { formatInZone, homeZone, zonedToUtc } from "./time.mjs";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function monthLabel(year, month) {
  const date = zonedToUtc(year, month, 15, 720, homeZone());
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: homeZone(),
    month: "long",
    year: "numeric"
  }).format(date);
}

/**
 * Build a monthly statement JSON payload from booking rows for one student.
 * Excludes disputed lines and nets partial/full refunds accurately.
 */
export function buildMonthlyStatement({ year, month, student, rows, tutor, settings, now = new Date() }) {
  const monthKey = `${year}-${String(month).padStart(2, "0")}`;
  const rowById = new Map((rows ?? []).map((row) => [row.id, row]));
  const rawLines = receiptLines(rows ?? [], now, settings.noShowFeeCents);

  const lines = [];
  let grossCentsTotal = 0;
  let refundedCentsTotal = 0;
  let netPaidCents = 0;
  let dueCents = 0;
  let lessonCount = 0;

  for (const line of rawLines) {
    // Disputed payments are excluded from printable statements.
    if (line.state === "disputed") continue;
    // Future/in-flight processing charges haven't settled yet.
    if (line.state === "charging") continue;

    const row = rowById.get(line.bookingId);
    const isFee = line.kind === "late-change-fee";
    const isCard = line.method === "card";

    let grossCents = 0;
    let refundedCents = 0;
    let netCents = 0;

    if (isFee) {
      grossCents = Number(row?.same_day_fee_cents ?? line.amountCents ?? 0) || 0;
      refundedCents = line.state === "refunded"
        ? grossCents
        : Math.min(grossCents, Math.max(0, Number(row?.same_day_fee_refunded_cents ?? 0) || 0));
    } else {
      grossCents = Number(row?.charged_cents ?? row?.amount_cents ?? row?.price_cents ?? line.amountCents ?? 0) || 0;
      if (line.state === "refunded") {
        refundedCents = grossCents;
      } else if (isCard) {
        refundedCents = Math.min(grossCents, Math.max(0, Number(row?.refunded_cents ?? 0) || 0));
      }
    }

    if (line.state === "paid") {
      netCents = Math.max(0, grossCents - refundedCents);
      grossCentsTotal += grossCents;
      refundedCentsTotal += refundedCents;
      netPaidCents += netCents;
      if (!isFee) lessonCount += 1;
    } else if (line.state === "refunded") {
      netCents = 0;
      grossCentsTotal += grossCents;
      refundedCentsTotal += refundedCents;
    } else if (line.state === "due") {
      netCents = grossCents;
      dueCents += grossCents;
    }

    lines.push({
      id: line.id,
      bookingId: line.bookingId,
      reference: line.reference,
      lessonStartsAt: line.lessonStartsAt,
      kind: line.kind,
      label: line.label,
      place: line.place,
      method: line.method,
      state: line.state,
      grossCents,
      refundedCents,
      netCents,
      vatCode: line.vatCode,
      vatReason: line.vatReason,
      vatNote: line.vatNote || ""
    });
  }

  return {
    month: monthKey,
    monthLabel: monthLabel(year, month),
    currency: tutor.place.currency,
    tutor: {
      name: settings.teacherName || tutor.name,
      brand: tutor.brand,
      email: settings.contactEmail || settings.replyToEmail || "",
      whatsapp: settings.contactWhatsapp || tutor.contact?.whatsapp || "",
      address: settings.portoAddress || ""
    },
    student: {
      id: student.id,
      name: student.name,
      email: realEmail(student.email),
      nif: student.nif || "",
      residence: student.residence_country || ""
    },
    lines,
    totals: {
      grossCents: grossCentsTotal,
      refundedCents: refundedCentsTotal,
      netPaidCents,
      dueCents,
      lessonCount
    },
    generatedAt: now.toISOString()
  };
}

/**
 * Render a clean, self-contained, CSP-safe printable HTML monthly statement.
 * Zero inline scripts; every dynamic value is HTML-escaped.
 */
export function renderMonthlyStatementHtml(statement) {
  const title = `Monthly statement — ${statement.monthLabel} — ${statement.tutor.brand}`;
  const rowsHtml = statement.lines.length
    ? statement.lines
        .map((line) => {
          const when = formatInZone(new Date(line.lessonStartsAt), homeZone());
          const statusText =
            line.state === "paid"
              ? line.refundedCents > 0
                ? `Paid (${formatEuros(line.refundedCents)} refunded)`
                : "Paid"
              : line.state === "refunded"
                ? "Refunded"
                : "Due";
          return `<tr>
            <td>${escapeHtml(when)}</td>
            <td>${escapeHtml(line.label)}<div class="meta">${escapeHtml(line.reference)} · ${escapeHtml(line.place === "porto" ? "In person, Porto" : "Online")}</div></td>
            <td>${escapeHtml(line.method === "by hand" ? "Direct" : "Card")}</td>
            <td>${escapeHtml(statusText)}</td>
            <td class="num">${escapeHtml(formatEuros(line.grossCents))}</td>
            <td class="num">${line.refundedCents > 0 ? `-${escapeHtml(formatEuros(line.refundedCents))}` : "—"}</td>
            <td class="num strong">${escapeHtml(formatEuros(line.netCents))}</td>
          </tr>`;
        })
        .join("")
    : `<tr><td colspan="7" class="empty">No settled lessons or payments recorded for ${escapeHtml(statement.monthLabel)}.</td></tr>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; margin: 0; padding: 32px 20px; color: #1a3169; background: #fbf8f1; line-height: 1.5; }
  main { max-width: 820px; margin: 0 auto; background: #ffffff; border: 1px solid #e4dcc8; border-radius: 12px; padding: 32px; }
  header { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; border-bottom: 2px solid #203e82; padding-bottom: 18px; margin-bottom: 24px; flex-wrap: wrap; }
  h1 { margin: 0 0 4px; font-size: 22px; color: #203e82; }
  .subtitle { margin: 0; font-size: 14px; color: #554f91; }
  .party-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-bottom: 24px; }
  .party { background: #fbf4e5; border-radius: 8px; padding: 14px 16px; font-size: 14px; }
  .party h2 { margin: 0 0 6px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #554f91; }
  .party p { margin: 2px 0; }
  table { width: 100%; border-collapse: collapse; font-size: 14px; }
  th { text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #554f91; border-bottom: 1px solid #d5ccb7; padding: 10px 8px; }
  td { padding: 10px 8px; border-bottom: 1px solid #efe9da; vertical-align: top; }
  th.num, td.num { text-align: right; white-space: nowrap; }
  td.strong { font-weight: 600; }
  .meta { font-size: 12px; color: #554f91; margin-top: 2px; }
  .empty { text-align: center; padding: 28px 12px; color: #554f91; }
  .summary { margin-top: 24px; margin-left: auto; max-width: 320px; border-top: 2px solid #203e82; padding-top: 12px; font-size: 14px; }
  .summary-row { display: flex; justify-content: space-between; padding: 4px 0; }
  .summary-row.total { font-weight: 700; font-size: 16px; color: #203e82; border-top: 1px solid #d5ccb7; margin-top: 6px; padding-top: 8px; }
  footer { margin-top: 28px; padding-top: 14px; border-top: 1px solid #efe9da; font-size: 12px; color: #554f91; }
  @media print {
    body { background: #ffffff; padding: 0; }
    main { border: 0; border-radius: 0; padding: 0; max-width: none; }
    .party { background: #f7f5ef; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }
</style>
</head>
<body>
<main>
  <header>
    <div>
      <h1>${escapeHtml(statement.tutor.brand)}</h1>
      <p class="subtitle">Monthly lesson statement · ${escapeHtml(statement.monthLabel)}</p>
    </div>
    <div class="subtitle">Period: ${escapeHtml(statement.month)}</div>
  </header>
  <section class="party-grid">
    <div class="party">
      <h2>Student</h2>
      <p><strong>${escapeHtml(statement.student.name)}</strong></p>
      ${statement.student.email ? `<p>${escapeHtml(statement.student.email)}</p>` : ""}
      ${statement.student.nif ? `<p>NIF: ${escapeHtml(statement.student.nif)}</p>` : ""}
    </div>
    <div class="party">
      <h2>Teacher</h2>
      <p><strong>${escapeHtml(statement.tutor.name)}</strong></p>
      ${statement.tutor.email ? `<p>${escapeHtml(statement.tutor.email)}</p>` : ""}
      ${statement.tutor.address ? `<p>${escapeHtml(statement.tutor.address)}</p>` : ""}
    </div>
  </section>
  <table>
    <thead>
      <tr>
        <th>Date (Porto)</th>
        <th>Description</th>
        <th>Method</th>
        <th>Status</th>
        <th class="num">Gross</th>
        <th class="num">Refunded</th>
        <th class="num">Net</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <section class="summary">
    <div class="summary-row"><span>Gross charges</span><span>${escapeHtml(formatEuros(statement.totals.grossCents))}</span></div>
    ${statement.totals.refundedCents > 0 ? `<div class="summary-row"><span>Refunds</span><span>-${escapeHtml(formatEuros(statement.totals.refundedCents))}</span></div>` : ""}
    <div class="summary-row total"><span>Net paid</span><span>${escapeHtml(formatEuros(statement.totals.netPaidCents))}</span></div>
    ${statement.totals.dueCents > 0 ? `<div class="summary-row"><span>Balance due</span><span>${escapeHtml(formatEuros(statement.totals.dueCents))}</span></div>` : ""}
  </section>
  <footer>
    <p>This statement summarises your settled lessons and payments for ${escapeHtml(statement.monthLabel)}. Official Portuguese fiscal receipts (fatura-recibo) are issued separately through Portal das Finanças.</p>
  </footer>
</main>
</body>
</html>`;
}
