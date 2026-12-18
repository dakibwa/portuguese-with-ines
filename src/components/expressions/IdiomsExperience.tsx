"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { ArrowLeft } from "lucide-react";
import { AccountAvatar } from "@/components/AccountAvatar";
import { StudentExpressions } from "@/components/expressions/StudentExpressions";
import { deferred } from "@/lib/deferred";
import { fetchMe, readSession, subscribeToSession, type Student } from "@/lib/auth-api";
import { BOOKING_CONFIGURED } from "@/lib/config";
import { publicAssetPath } from "@/lib/paths";

const { Component: AuthPanel, load: loadAuthPanel } = deferred(
  () => import("@/components/AuthPanel").then((module) => module.AuthPanel),
  { waiting: "Loading…" },
);
const { Component: TeacherPainting } = deferred(
  () => import("@/components/expressions/TeacherPainting").then((module) => module.TeacherPainting),
  { waiting: "Loading expressions…" },
);

/** The same painting, with the same account and Worker access rules, at its own address. */
export function IdiomsExperience() {
  const token = useSyncExternalStore(subscribeToSession, readSession, () => "");
  const [ready, setReady] = useState(false);
  const [account, setAccount] = useState<{ token: string; student: Student } | null>(null);
  const [checked, setChecked] = useState("");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => { setReady(true); }, []);
  useEffect(() => {
    if (ready && !token) void loadAuthPanel().catch(() => {});
  }, [ready, token]);
  useEffect(() => {
    // A native return or reload can follow the painting page's React turn.
    // As with the teacher account handoff, chaining those turns can hold
    // Chromium's destination frame. The destination stays free to render.
    const leave = (event: PageSwapEvent) => event.viewTransition?.skipTransition();
    window.addEventListener("pageswap", leave);
    return () => window.removeEventListener("pageswap", leave);
  }, []);
  useEffect(() => {
    let current = true;
    setAccount(null);
    setChecked("");
    setError("");
    if (!token) return;
    fetchMe(token).then((data) => {
      if (current && readSession() === token && data) setAccount({ token, student: data.student });
    }).catch(() => {
      if (current && readSession() === token) setError("We couldn’t check your account. Please try again.");
    }).finally(() => {
      if (current && readSession() === token) setChecked(token);
    });
    return () => { current = false; };
  }, [token, attempt]);

  if (!BOOKING_CONFIGURED) return <p className="idioms-state">The booking service is not connected yet.</p>;
  if (!ready) return <p className="idioms-state" role="status">Opening expressions…</p>;
  if (!token) return <AuthPanel heading="Sign in" headingLevel={2} intro="Sign in to paint and discover expressions, and to add how you say them in your language." signInOnly onSignedIn={() => {}} />;
  if (error && checked === token) return <div className="idioms-state" role="alert"><p>{error}</p><button className="button button--outline button--compact" onClick={() => setAttempt((value) => value + 1)} type="button">Try again</button></div>;
  // A different account or a late response can never retain this account's draft collection.
  if (!account || account.token !== token) return <p className="idioms-state" role="status">Opening expressions…</p>;
  const me = account.student;
  const teacher = me.role === "teacher";
  return (
    <div className="idioms-workspace" key={`${token}:${me.id}`}>
      <div className="idioms-toolbar">
        <a className="button button--outline button--small" href={publicAssetPath(teacher ? "/schedule/?tab=expressions" : "/book/?view=lessons")}><ArrowLeft aria-hidden="true" size={16} />{teacher ? "Expressions collection" : "Your lessons"}</a>
        <span className="idioms-account"><AccountAvatar mark={me.mark} name={me.name} /><span>{me.name}</span></span>
      </div>
      {teacher ? <TeacherPainting account={me} token={token} /> : <StudentExpressions fullPage studentId={me.id} token={token} />}
    </div>
  );
}
