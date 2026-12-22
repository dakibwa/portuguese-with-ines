"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronRight, Download } from "lucide-react";
import { fetchReceipts, type AdminStudent, type ReceiptLine, type ReceiptYear } from "@/lib/admin-api";
import { MonthLabel, TeacherPager } from "@/components/teacher/TeacherPager";
import { readSession } from "@/lib/auth-api";
import { formatMoneyCents, formatSlotTime } from "@/lib/booking-api";
import { dateKey, dateLabel } from "@/lib/teacher-calendar";
import { csvCell } from "@/lib/csv";
import { IN_PERSON } from "@/lib/tutor";

function shiftMonth(month: string, amount: number) {
  const date = new Date(`${month}-01T12:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + amount);
  return date.toISOString().slice(0, 7);
}

const STATE_LABEL: Record<ReceiptLine["state"], string> = {
  paid: "Paid",
  refunded: "Refunded",
  disputed: "Disputed",
  due: "Payment due",
  charging: "Being charged",
};

function paidLabel(line: ReceiptLine) {
  if (line.state !== "paid") return STATE_LABEL[line.state];
  return line.method === "by hand" ? "Paid by hand" : "Paid by card";
}

/** Where the student lives, for a lesson whose VAT depends on it: online. */
function livesIn(line: ReceiptLine) {
  if (line.place !== "online") return "";
  return line.livesInName || "Not given (treated as Portugal)";
}

/** One row per amount, in the order her automation can issue them. */
function csv(lines: ReceiptLine[]) {
  const rows = [
    ["id", "lesson_date", "lesson_time", "student", "email", "nif", "item", "amount_eur", "paid", "ready", "stripe_payment",
      "place", "lives_in", "vat_code", "vat_reason", "vat_note", "check_first"],
    ...lines.map((line) => [
      line.id,
      dateKey(new Date(line.lessonStartsAt)),
      formatSlotTime(line.lessonStartsAt),
      line.studentName,
      line.studentEmail,
      line.nif || "consumidor final",
      line.label,
      line.amountCents === null ? "" : (line.amountCents / 100).toFixed(2),
      paidLabel(line),
      line.ready ? "yes" : "no",
      line.stripePaymentIntent,
      line.place === "porto" ? IN_PERSON : line.place === "online" ? "Online" : "",
      livesIn(line),
      line.vatCode ?? "",
      line.vatReason ?? "",
      line.vatNote ?? "",
      line.vatCheck ?? "",
    ]),
  ];
  return rows.map((row) => row.map(csvCell).join(",")).join("\n");
}

/**
 * Her receipts, a month at a time (13 October 2026, Dan: "create something
 * that makes her automation as easy as possible"): every amount paid or still
 * to be paid for that month's lessons, with the NIF to issue to. Her
 * automation can read the same lines from the Worker, or this table, or the
 * CSV; each line carries a stable id. Each also carries the VAT its receipt
 * takes, from where the lesson was and where the student says they live, and
 * the year so far is set against the limit of her exemption (28 November 2026).
 */
export function ReceiptsTab({ token, today, students = [], onOpenStudent }: {
  token: string;
  today: string;
  students?: AdminStudent[];
  onOpenStudent?: (student: AdminStudent, target: "profile" | "details" | "lesson", bookingId?: string) => void;
}) {
  const thisMonth = today.slice(0, 7);
  const [filter, setFilter] = useState<"all" | "ready" | "waiting">("all");
  const [month, setMonth] = useState(thisMonth);
  const [data, setData] = useState<{ month: string; receipts: ReceiptLine[]; year?: ReceiptYear } | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const monthTitleRef = useRef<HTMLHeadingElement>(null);

  // Receipts are issued once a month is over: early in a month with nothing
  // to issue yet, the tab opens on the month just ended when that one has
  // receipts waiting (2 November 2026). Only on opening, never as she pages.
  const opened = useRef(false);
  const lastMonth = useRef<{ month: string; receipts: ReceiptLine[]; year?: ReceiptYear } | null>(null);
  useEffect(() => {
    let active = true;
    setData(null);
    setFilter("all");
    setError("");
    (async () => {
      const cached = lastMonth.current;
      lastMonth.current = null;
      if (cached?.month === month) return cached;
      const result = await fetchReceipts(token, month);
      if (opened.current || month !== thisMonth || Number(today.slice(8, 10)) > 10 || result.receipts.some((line) => line.ready)) return result;
      const previous = await fetchReceipts(token, shiftMonth(month, -1)).catch(() => null);
      return previous?.receipts.some((line) => line.ready) ? previous : result;
    })()
      .then((result) => {
        if (!active || readSession() !== token) return;
        opened.current = true;
        if (result.month === month) { setData(result); return; }
        lastMonth.current = result;
        setMonth(result.month);
      })
      .catch((caught) => {
        if (active && readSession() === token) setError(caught instanceof Error ? caught.message : "Receipts couldn’t be loaded.");
      });
    return () => { active = false; };
  }, [token, month, attempt, thisMonth, today]);

  const lines = data?.month === month ? data.receipts : [];
  const ready = lines.filter((line) => line.ready);
  const waiting = lines.filter((line) => !line.ready && line.state !== "refunded" && line.state !== "disputed");
  const shown = filter === "ready" ? ready : filter === "waiting" ? waiting : lines;
  const due = waiting.every((line) => line.amountCents !== null)
    ? formatMoneyCents(waiting.reduce((sum, line) => sum + (line.amountCents ?? 0), 0)) : "Amount pending";
  const total = ready.reduce((sum, line) => sum + (line.amountCents ?? 0), 0);
  const year = data?.month === month ? data.year : undefined;
  const toCheck = lines.filter((line) => line.vatCheck).length;
  const monthName = dateLabel(`${month}-01`, { month: "long", year: "numeric" });

  function studentForLine(line: ReceiptLine) {
    // A receipt keeps the name and email from the lesson. Either can now
    // belong to someone else. Older replies only support an exact email match.
    if (line.studentId !== undefined) return students.find(entry => entry.id === line.studentId);
    const email = line.studentEmail.trim().toLowerCase();
    return email ? students.find(entry => entry.email.trim().toLowerCase() === email) : undefined;
  }

  function download() {
    // The byte-order mark tells Excel it is UTF-8, so "João" doesn't come out garbled.
    const blob = new Blob(["\uFEFF", csv(lines)], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `receipts-${month}.csv`;
    const href = link.href;
    link.click();
    // Revoking in the same tick can cancel the download in Safari and Firefox.
    window.setTimeout(() => URL.revokeObjectURL(href), 1000);
  }

  return (
    <section className="teacher-receipts" aria-labelledby="teacher-receipts-month">
      <h2 className="visually-hidden">Receipts</h2>
      <div className="teacher-receipts__toolbar">
        <div className="teacher-month-heading">
          <h3 id="teacher-receipts-month" aria-live="polite" ref={monthTitleRef} tabIndex={-1}><MonthLabel month={`${month}-01`} /></h3>
          <TeacherPager
            unit="month"
            away={month !== thisMonth}
            headingRef={monthTitleRef}
            onCurrent={() => setMonth(thisMonth)}
            onNext={() => setMonth(shiftMonth(month, 1))}
            onPrevious={() => setMonth(shiftMonth(month, -1))}
            hideNext={month >= thisMonth}
          />
        </div>
        {!error && lines.length > 0 && <>
          <div className="receipt-filters" role="group" aria-label="Filter receipts">
            <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>All · {lines.length}</button>
            <button type="button" aria-pressed={filter === "ready"} onClick={() => setFilter("ready")}>
              {ready.length} ready <strong>{formatMoneyCents(total)}</strong>
            </button>
            <button type="button" aria-pressed={filter === "waiting"} onClick={() => setFilter("waiting")}>
              {waiting.length} to check <strong>{due}</strong>
            </button>
          </div>
          <button className="teacher-quiet" aria-label="Download CSV · full month" title="Download CSV · full month" onClick={(event) => { if (event.detail <= 1) download(); }} type="button">
            <Download size={15} aria-hidden="true" />
            <span className="teacher-receipts__csv">Download CSV{filter === "all" ? "" : " · full month"}</span>
          </button>
        </>}
      </div>

      {error ? (
        <div className="teacher-inline-error" role="alert">
          <p>{error}</p>
          <button className="button button--outline button--small" onClick={() => setAttempt((value) => value + 1)} type="button">Try again</button>
        </div>
      ) : !data ? (
        <p className="teacher-receipts__lead" role="status">Loading receipts…</p>
      ) : !lines.length ? (
        <p className="teacher-receipts__lead">Nothing paid or due {month === thisMonth ? "this month yet" : `in ${monthName}`}.</p>
      ) : (
        <>
          {toCheck || year?.limitCents ? (
            <ul className="booking-payment-facts teacher-receipts__summary">
              {toCheck ? <li>{toCheck === 1 ? "1 to check with your accountant first" : `${toCheck} to check with your accountant first`}: a student living elsewhere in the EU</li> : null}
              {year?.limitCents ? (
                <li>
                  {year.year} so far: {formatMoneyCents(year.portugalCents)} taxed in Portugal, of your {formatMoneyCents(year.limitCents)} limit
                  {year.abroadCents ? <> · {formatMoneyCents(year.abroadCents)} from students abroad, which doesn&rsquo;t count</> : null}
                </li>
              ) : null}
            </ul>
          ) : null}
          {/* A plain table, one row per amount, so her automation can read
              it as well as she can; every row carries its id and figures. */}
          {shown.length ? <table className="teacher-receipts__table">
            <caption className="visually-hidden">Receipts for {monthName}</caption>
            <thead>
              <tr>
                <th scope="col">Lesson</th>
                <th scope="col">Student</th>
                <th scope="col">NIF</th>
                <th scope="col">VAT</th>
                <th scope="col">For</th>
                <th scope="col">Amount</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((line) => {
                const matched = onOpenStudent && studentForLine(line);
                const declined = matched?.cardDeclined?.some((entry) => entry.bookingId === line.bookingId &&
                  (entry.part === "fee") === (line.kind === "late-change-fee"));
                const status = line.state !== "due" ? paidLabel(line) : declined ? "Card declined" : line.method === "by hand" ? "Check direct payment" : paidLabel(line);
                const when = `${dateLabel(dateKey(new Date(line.lessonStartsAt)), { weekday: "short", day: "numeric", month: "short" })}, ${formatSlotTime(line.lessonStartsAt)}`;
                return (
                <tr
                  data-amount-cents={line.amountCents ?? ""}
                  data-nif={line.nif}
                  data-ready={line.ready ? "true" : "false"}
                  data-receipt-id={line.id}
                  data-vat-code={line.vatCode ?? ""}
                  key={line.id}
                >
                  <td data-label="Lesson">
                    {matched && line.bookingId ? <button className="teacher-receipts__student-link" type="button"
                      onClick={() => onOpenStudent?.(matched, "lesson", line.bookingId)}>{when}</button> : when}
                  </td>
                  <td data-label="Student">
                    {matched ? <button className="teacher-receipts__student-link" type="button"
                      onClick={() => onOpenStudent?.(matched, "profile")}>{line.studentName}<ChevronRight size={14} aria-hidden /></button> : line.studentName}
                  </td>
                  <td data-label="NIF">{matched ? <button className="teacher-receipts__student-link" type="button"
                    aria-label={`Edit details for ${matched.name}, ${line.nif || "Consumidor final"}`}
                    onClick={() => onOpenStudent?.(matched, "details")}>{line.nif || "Consumidor final"}</button> : line.nif || "Consumidor final"}</td>
                  <td data-label="VAT">
                    {line.vatCode ?? ""}
                    {livesIn(line) ? <span className="teacher-receipts__where">Online · {livesIn(line)}</span> : null}
                    {line.vatCheck ? <span className="teacher-receipts__check">Check first</span> : null}
                  </td>
                  <td data-label="For">{line.label}</td>
                  <td data-label="Amount">{line.amountCents === null ? "Not set yet" : formatMoneyCents(line.amountCents)}</td>
                  <td data-label="Status"><span className={`teacher-receipts__state is-${line.ready ? "ready" : line.state === "disputed" ? "due" : line.state}`}>{status}</span></td>
                </tr>
                );
              })}
            </tbody>
          </table> : <p className="teacher-receipts__lead">{filter === "ready" ? "Nothing ready" : "Nothing to check"} in {monthName}.</p>}
        </>
      )}
    </section>
  );
}
