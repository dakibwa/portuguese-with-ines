import type { RepeatChoice } from "@/lib/booking-api";

// One short-lived choice in this tab. Never copy the form, prices, credentials,
// personal notes, payment agreement or the URL (which can contain a private link).
const key = "ines-booking-choice";
const types = ["single", "long", "trial"];

type Draft = {
  type: string;
  location: "online" | "porto";
  repeat: "once" | RepeatChoice;
  date: string;
  starts: string[];
  reviewing: boolean;
};

export function saveDraft(draft: Draft | null) {
  try {
    if (!draft) return sessionStorage.removeItem(key);
    // They may have changed the length since arriving from a price card.
    const lesson = new URLSearchParams(window.location.search).get("lesson") ?? "";
    const entry = types.includes(lesson) ? lesson : "";
    sessionStorage.setItem(key, JSON.stringify({ ...draft, entry, until: Date.now() + 30 * 60_000 }));
  } catch { /* Booking also works with storage disabled. */ }
}

export function readDraft(params: URLSearchParams): Draft | null {
  try {
    const draft = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (!draft || (params.has("lesson") && params.get("lesson") !== draft.entry) ||
        !(draft.until > Date.now()) || !types.includes(draft.type) || typeof draft.reviewing !== "boolean" ||
        !["porto", "online"].includes(draft.location) || !["once", 4, 6, 8, null].includes(draft.repeat) ||
        !Array.isArray(draft.starts) || draft.starts.length > (draft.type === "trial" ? 1 : draft.repeat === "once" ? 8 : 2) ||
        (draft.type === "trial" && draft.repeat !== "once") ||
        !draft.starts.every((at: unknown) => typeof at === "string" && Number.isFinite(Date.parse(at))) ||
        typeof draft.date !== "string" || (draft.date && !/^\d{4}-\d\d-\d\d$/.test(draft.date))) return null;
    return draft;
  } catch { return null; }
}
