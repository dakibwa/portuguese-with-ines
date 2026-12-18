"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AlertCircle, ChevronLeft, ChevronRight, Printer, X } from "lucide-react";
import type { MonthlyStatement } from "@/lib/admin-api";
import {
  fetchStudentStatement,
  fetchStudentStatementHtml,
  readSession,
} from "@/lib/auth-api";
import { formatMoneyCents, formatShortDay, formatSlotTime, portoDateKey } from "@/lib/booking-api";
import { useDialogBackdrop } from "@/lib/dialog-backdrop";
import { restoreDialogFocus } from "@/lib/dialog-focus";
import { lockPageScroll } from "@/lib/scroll-lock";

function shiftMonth(month: string, delta: number) {
  const date = new Date(`${month}-01T12:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + delta);
  return date.toISOString().slice(0, 7);
}

/**
 * Clean printable monthly receipt / statement dialog shared by Student Past
 * Lessons (`mode="student"`) and Inês's Student card (`mode="admin"`).
 * Prints the Worker's exact CSP-safe printable HTML via a hidden iframe so no
 * auth bearer ever touches a URL and printing works cleanly in one tap.
 */
export function MonthlyReceiptModal({
  mode,
  token,
  studentId,
  studentName,
  initialMonth,
  onClose,
}: {
  mode: "student" | "admin";
  token: string;
  studentId?: string;
  studentName?: string;
  initialMonth?: string;
  onClose: () => void;
}) {
  const thisMonth = portoDateKey(new Date()).slice(0, 7);
  const [month, setMonth] = useState(() => initialMonth && /^\d{4}-\d{2}$/.test(initialMonth) ? initialMonth : thisMonth);
  const [statement, setStatement] = useState<MonthlyStatement | null>(null);
  const [loading, setLoading] = useState(true);
  const [printing, setPrinting] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const backdropHandlers = useDialogBackdrop(() => {
    if (!printing) onClose();
  });

  useLayoutEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const releaseScroll = lockPageScroll();
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
      releaseScroll();
      restoreDialogFocus(previous);
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    const load = mode === "admin" && studentId
      ? import("@/lib/admin-api").then(({ fetchAdminStudentStatement }) => fetchAdminStudentStatement(token, studentId, month))
      : fetchStudentStatement(token, month);
    load
      .then((data) => {
        if (!active || readSession() !== token) return;
        setStatement(data);
      })
      .catch((caught) => {
        if (!active || readSession() !== token) return;
        setStatement(null);
        setError(caught instanceof Error ? caught.message : "The monthly receipt couldn’t be loaded.");
      })
      .finally(() => {
        if (active && readSession() === token) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [mode, token, studentId, month, attempt]);

  async function printStatement() {
    if (printing) return;
    setPrinting(true);
    setError("");
    try {
      const html = mode === "admin" && studentId
        ? await import("@/lib/admin-api").then(({ fetchAdminStudentStatementHtml }) => fetchAdminStudentStatementHtml(token, studentId, month))
        : await fetchStudentStatementHtml(token, month);
      if (readSession() !== token) return;

      const iframe = document.createElement("iframe");
      iframe.style.position = "fixed";
      iframe.style.right = "0";
      iframe.style.bottom = "0";
      iframe.style.width = "0";
      iframe.style.height = "0";
      iframe.style.border = "0";
      iframe.setAttribute("aria-hidden", "true");
      document.body.appendChild(iframe);
      iframe.onload = () => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } finally {
          window.setTimeout(() => iframe.remove(), 1500);
        }
      };
      iframe.srcdoc = html;
    } catch (caught) {
      if (readSession() === token) {
        setError(caught instanceof Error ? caught.message : "The printable statement couldn’t be opened.");
      }
    } finally {
      if (readSession() === token) setPrinting(false);
    }
  }

  const canGoNext = month < thisMonth;

  return (
    <dialog
      aria-labelledby="monthly-receipt-title"
      className="teacher-lesson-dialog monthly-receipt-dialog"
      onCancel={(event) => {
        event.preventDefault();
        if (!printing) onClose();
      }}
      ref={dialogRef}
      {...backdropHandlers}
    >
      <button
        aria-label="Close monthly receipt"
        className="teacher-dialog-close"
        disabled={printing}
        onClick={onClose}
        type="button"
      >
        <X size={20} aria-hidden="true" />
      </button>

      <div className="monthly-receipt__head">
        <div>
          <h2 id="monthly-receipt-title">Monthly receipt</h2>
          {studentName ? <p className="monthly-receipt__who">{studentName}</p> : null}
        </div>
        <div className="monthly-receipt__pager">
          <button
            aria-label="Previous month"
            className="teacher-icon-button"
            disabled={loading || printing}
            onClick={() => setMonth((cur) => shiftMonth(cur, -1))}
            type="button"
          >
            <ChevronLeft size={19} aria-hidden="true" />
          </button>
          <span aria-live="polite" className="monthly-receipt__month">
            {statement?.monthLabel ?? month}
          </span>
          {canGoNext ? (
            <button
              aria-label="Next month"
              className="teacher-icon-button"
              disabled={loading || printing}
              onClick={() => setMonth((cur) => shiftMonth(cur, 1))}
              type="button"
            >
              <ChevronRight size={19} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>

      {error ? (
        <div className="booking-alert booking-alert--account" role="alert">
          <AlertCircle size={18} aria-hidden="true" />
          <div className="booking-alert__body">
            <p>{error}</p>
            <div className="booking-alert__actions">
              <button
                className="button button--outline button--small"
                onClick={() => setAttempt((value) => value + 1)}
                type="button"
              >
                Try again
              </button>
            </div>
          </div>
        </div>
      ) : loading ? (
        <p className="monthly-receipt__state" role="status">Loading statement…</p>
      ) : statement ? (
        <>
          {statement.lines.length ? (
            <>
              <ul className="monthly-receipt__lines">
                {statement.lines.map((line) => (
                  <li className="monthly-receipt__line" key={line.id}>
                    <div className="monthly-receipt__line-main">
                      <strong>{formatShortDay(line.lessonStartsAt)} · {formatSlotTime(line.lessonStartsAt)}</strong>
                      <span className="monthly-receipt__amount">{formatMoneyCents(line.netCents)}</span>
                    </div>
                    <p className="monthly-receipt__line-meta">
                      {line.label} · {line.place === "porto" ? "In Porto" : "Online"} · {line.method === "by hand" ? "Direct" : "Card"}
                      {line.state === "refunded"
                        ? " · Refunded"
                        : line.refundedCents > 0
                          ? ` · ${formatMoneyCents(line.refundedCents)} refunded`
                          : line.state === "due"
                            ? " · Payment due"
                            : " · Paid"}
                    </p>
                  </li>
                ))}
              </ul>

              <div className="monthly-receipt__totals">
                {statement.totals.refundedCents > 0 ? (
                  <div className="monthly-receipt__total-row">
                    <span>Refunds</span>
                    <span>-{formatMoneyCents(statement.totals.refundedCents)}</span>
                  </div>
                ) : null}
                <div className="monthly-receipt__total-row is-net">
                  <span>Net paid</span>
                  <strong>{formatMoneyCents(statement.totals.netPaidCents)}</strong>
                </div>
                {statement.totals.dueCents > 0 ? (
                  <div className="monthly-receipt__total-row">
                    <span>Still due</span>
                    <span>{formatMoneyCents(statement.totals.dueCents)}</span>
                  </div>
                ) : null}
              </div>
            </>
          ) : (
            <p className="monthly-receipt__state">No settled lessons or payments for {statement.monthLabel}.</p>
          )}

          <p className="monthly-receipt__footnote">
            Summary of settled lessons for {statement.monthLabel}. Official Portuguese fiscal receipts (fatura-recibo) are issued separately through Portal das Finanças.
          </p>

          <div className="teacher-dialog-actions">
            <button
              className="button button--coral button--compact"
              disabled={printing || !statement.lines.length}
              onClick={() => void printStatement()}
              type="button"
            >
              <Printer size={15} aria-hidden="true" />
              {printing ? "Preparing…" : "Print / Save PDF"}
            </button>
            <button
              className="button button--outline button--compact"
              disabled={printing}
              onClick={onClose}
              type="button"
            >
              Close
            </button>
          </div>
        </>
      ) : null}
    </dialog>
  );
}
