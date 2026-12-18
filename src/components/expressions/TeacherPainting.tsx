"use client";

import { useEffect, useState } from "react";
import { TeacherExpressionTryOut } from "@/components/expressions/TeacherExpressionTryOut";
import { fetchExpressions } from "@/lib/admin-api";
import { readSession, type Student } from "@/lib/auth-api";
import type { Expression } from "@/lib/expressions";

export function TeacherPainting({ account, token }: { account: Student; token: string }) {
  const [rows, setRows] = useState<Expression[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setRows(null);
    setError("");
    fetchExpressions(token).then((collection) => {
      if (current && readSession() === token) setRows(collection.expressions);
    }).catch((caught) => {
      if (current && readSession() === token) setError(caught instanceof Error ? caught.message : "Expressions couldn’t be loaded.");
    });
    return () => { current = false; };
  }, [token, attempt]);
  if (error) return <div className="idioms-state" role="alert"><p>{error}</p><button className="button button--outline button--compact" onClick={() => setAttempt((value) => value + 1)} type="button">Try again</button></div>;
  if (!rows) return <p className="idioms-state" role="status">Loading expressions…</p>;
  if (!rows.length) return <p className="idioms-state" role="status">Add an expression in your collection to start painting.</p>;
  return <TeacherExpressionTryOut accountId={account.id} fullPage rows={rows} token={token} />;
}
