"use client";

import { BRAND } from "@/lib/tutor";
import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { readSession } from "@/lib/auth-api";
import {
  connectGoogleMeet,
  fetchGoogleMeetConnection,
  type GoogleMeetConnection,
} from "@/lib/admin-api";
import { GoogleMeetLogo } from "@/components/GoogleMeetLogo";

/** Connection controls live beside her sign-in details, under Settings. */
export function TeacherMeetConnection({
  token,
  initialConnection,
  onConnectionChange,
}: {
  token: string;
  initialConnection?: GoogleMeetConnection | null;
  onConnectionChange: (connection: GoogleMeetConnection | null) => void;
}) {
  const [connection, setConnection] = useState<GoogleMeetConnection | null>(() => initialConnection ?? null);
  const [error, setError] = useState("");
  const [unread, setUnread] = useState(false);
  const [callbackResult, setCallbackResult] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const connectRequest = useRef(0);
  useEffect(() => () => { connectRequest.current += 1; }, [token]);

  useEffect(() => {
    const url = new URL(window.location.href);
    const result = url.searchParams.get("meet");
    if (result && ["connected", "cancelled", "error"].includes(result)) {
      setCallbackResult(result);
      url.searchParams.delete("meet");
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    }
  }, []);

  useEffect(() => {
    if (attempt === 0 && initialConnection && !callbackResult) return;
    let active = true;
    setError("");
    setUnread(false);
    fetchGoogleMeetConnection(token)
      .then(result => { if (active) setConnection(result); })
      .catch(caught => {
        if (!active) return;
        setUnread(true);
        setError(caught instanceof Error ? caught.message : "Google Meet status couldn’t be loaded.");
      });
    return () => { active = false; };
  }, [token, attempt, initialConnection, callbackResult]);

  async function connect() {
    if (busy) return;
    const request = ++connectRequest.current;
    setBusy(true);
    setError("");
    setCallbackResult("");
    try {
      const result = await connectGoogleMeet(token);
      if (request !== connectRequest.current || readSession() !== token) return;
      const url = new URL(result.url);
      if (url.origin !== "https://accounts.google.com" || url.pathname !== "/o/oauth2/v2/auth" || url.username || url.password) {
        throw new Error("The Google connection couldn’t be opened. Please try again.");
      }
      window.location.assign(url.href);
    } catch (caught) {
      if (request !== connectRequest.current || readSession() !== token) return;
      setError(caught instanceof Error ? caught.message : "The Google connection couldn’t be opened. Please try again.");
      setBusy(false);
    }
  }

  const healthy = Boolean(connection?.connected && !connection.needsReconnect);
  const attention = !connection
    ? ""
    : !connection.configured
      ? "Not set up yet"
      : connection.needsReconnect
        ? "Needs reconnecting"
        : !connection.connected
          ? "Not connected"
          : "";
  const feedback = callbackResult === "connected"
    ? !connection
      ? "Checking the connection…"
      : healthy
        ? "Google Meet connected."
        : "Google Meet is not connected yet. Please try again."
    : callbackResult === "cancelled"
      ? "Connection cancelled. You can try again when you’re ready."
      : callbackResult === "error"
        ? "Google Meet couldn’t be connected. Please try again."
        : "";

  // Needs you, on her timetable, says so when the connection needs her.
  useEffect(() => { onConnectionChange(connection); }, [connection, onConnectionChange]);

  return (
    <section className="teacher-meet" aria-labelledby="teacher-meet-title">
      <div className="teacher-meet-head">
        <GoogleMeetLogo />
        <div>
          <h2 id="teacher-meet-title">Google Meet</h2>
          {attention ? (
            <p className={connection?.configured ? "teacher-meet-attention" : "teacher-meet-setup"}>{attention}</p>
          ) : healthy ? (
            <p className="teacher-meet-connected"><Check size={15} strokeWidth={2.6} aria-hidden="true" />Connected{connection?.email ? ` as ${connection.email}` : ""}</p>
          ) : null}
        </div>
      </div>
      {!connection && !error ? <p role="status">Checking Google Meet…</p> : null}
      {feedback ? <p role="status">{feedback}</p> : null}
      {error && unread ? <div className="teacher-inline-error" role="alert"><p>{error}</p><button className="button button--outline button--small" onClick={() => setAttempt(value => value + 1)} type="button">Try again</button></div> : null}
      {connection?.configured ? (
        <>
          <ul className="booking-payment-facts">
            {healthy ? (
              <>
                <li>Every lesson goes to your Google Calendar with its Meet link</li>
                <li>Move or cancel lessons here, not in Google</li>
              </>
            ) : (
              <li>{connection.needsReconnect ? "Reconnect" : "Connect once"} so every lesson goes to your Google Calendar with a Meet link</li>
            )}
            {connection.pending > 0 ? (
              <li>{connection.pending} {connection.pending === 1 ? "lesson is" : "lessons are"} waiting to sync</li>
            ) : null}
          </ul>
          {error && !unread ? <p className="teacher-inline-error" role="alert">{error}</p> : null}
          <div className="teacher-meet-actions">
            {healthy ? (
              <>
                <a className="teacher-quiet" href="https://calendar.google.com/" target="_blank" rel="noopener noreferrer">Open Google Calendar</a>
                <button aria-label={busy ? undefined : "Reconnect Google Meet"} className="teacher-quiet" disabled={busy} onClick={() => void connect()} type="button">
                  {busy ? "Opening Google…" : "Reconnect"}
                </button>
              </>
            ) : (
              <button className="button button--blue button--compact" disabled={busy} onClick={() => void connect()} type="button">
                {busy ? "Opening Google…" : connection.connected || connection.needsReconnect ? "Reconnect Google Meet" : "Connect Google Meet"}
              </button>
            )}
            {connection.connected ? (
              <details className="teacher-meet-note"><summary className="teacher-quiet"><ChevronDown size={15} aria-hidden="true" />Share your calendar</summary><p>In Google Calendar, open “{BRAND} — lessons” → Settings and sharing → Add people.</p></details>
            ) : null}
          </div>
        </>
      ) : null}
    </section>
  );
}
