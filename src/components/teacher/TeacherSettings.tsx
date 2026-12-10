"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Trash2 } from "lucide-react";
import { EditActions, EditValue } from "@/components/teacher/EditControls";
import {
  createSnippet,
  deleteSnippet,
  fetchAdminSettings,
  fetchSnippets,
  saveAdminSettings,
  updateAdminLessonType,
  updateSnippet,
  type AdminLessonType,
  type AdminSettings,
  type TeacherSnippet,
} from "@/lib/admin-api";
import { readSession } from "@/lib/auth-api";
import { forgetAvailability, formatPriceCents } from "@/lib/booking-api";
import { applyAdminToLiveConfig } from "@/lib/live-config";

type RuleField =
  | "minimum_notice_hours"
  | "booking_horizon_days"
  | "slot_interval_minutes"
  | "lesson_buffer_minutes"
  | "same_day_change_fee_cents"
  | "no_show_fee_cents"
  | "reply_to_email";

type ContactField = "contact_whatsapp" | "contact_email" | "porto_address";

type ToggleKey =
  | "expressions_for_students"
  | "teacher_notifications_enabled"
  | "morning_briefing_enabled"
  | "monday_digest_enabled";

const euroInput = (cents: number) => (cents / 100).toFixed(cents % 100 ? 2 : 0);

function parseEurosToCents(raw: string): number | null {
  const cleaned = raw.trim().replace(",", ".").replace(/^€\s*/, "");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
}

function formatRuleSummary(settings: AdminSettings) {
  const notice = settings.minimum_notice_hours === 0
    ? "No notice window"
    : `${settings.minimum_notice_hours} ${settings.minimum_notice_hours === 1 ? "hour" : "hours"} notice`;
  const late = settings.same_day_change_fee_cents === 0
    ? "No late change fee"
    : `${formatPriceCents(settings.same_day_change_fee_cents)} late change`;
  const noShow = settings.no_show_fee_cents === 0
    ? "No no-show fee"
    : `${formatPriceCents(settings.no_show_fee_cents)} no-show`;
  const horizon = `${settings.booking_horizon_days} ${settings.booking_horizon_days === 1 ? "day" : "days"} ahead`;
  return `${notice} · ${late} · ${noShow} · ${horizon}`;
}

export function TeacherSettings({
  token,
  disabled,
  onBusyChange,
  onSettingsSynced,
}: {
  token: string;
  disabled: boolean;
  onBusyChange?: (busy: boolean) => void;
  /** Called after settings/prices change so Timetable interval & live config stay in sync. */
  onSettingsSynced?: (settings: AdminSettings, lessonTypes?: AdminLessonType[]) => void;
}) {
  const [settings, setSettings] = useState<AdminSettings | null>(null);
  const [lessonTypes, setLessonTypes] = useState<AdminLessonType[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);

  const [openRow, setOpenRow] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  // Lesson type inline draft
  const [lessonDraft, setLessonDraft] = useState({ name: "", price: "", duration: "", description: "" });
  // Scalar rule/contact inline draft
  const [fieldDraft, setFieldDraft] = useState("");

  // Snippets state
  const [snippets, setSnippets] = useState<TeacherSnippet[] | null>(null);
  const [snippetLimit, setSnippetLimit] = useState(30);
  const [snippetDraft, setSnippetDraft] = useState({ title: "", body: "" });
  const [snippetsError, setSnippetsError] = useState("");

  const containerRef = useRef<HTMLDivElement>(null);
  const lastOpenRow = useRef<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const data = await fetchAdminSettings(token);
      if (readSession() !== token) return;
      setSettings(data.settings);
      setLessonTypes(data.lessonTypes);
      applyAdminToLiveConfig(data.settings, data.lessonTypes);
    } catch (caught) {
      if (readSession() !== token) return;
      setLoadError(caught instanceof Error ? caught.message : "Settings couldn’t be loaded.");
    } finally {
      if (readSession() === token) setLoading(false);
    }
  }, [token]);

  const loadSnippets = useCallback(async () => {
    try {
      const data = await fetchSnippets(token);
      if (readSession() !== token) return;
      setSnippets(data.snippets);
      setSnippetLimit(data.limit);
      setSnippetsError("");
    } catch {
      if (readSession() !== token) return;
      setSnippets(null);
    }
  }, [token]);

  useEffect(() => {
    void load();
    void loadSnippets();
  }, [load, loadSnippets, attempt]);

  useEffect(() => {
    onBusyChange?.(Boolean(busyKey));
    return () => onBusyChange?.(false);
  }, [busyKey, onBusyChange]);

  useEffect(() => {
    const closed = lastOpenRow.current;
    lastOpenRow.current = openRow;
    if (openRow) {
      containerRef.current?.querySelector<HTMLElement>(`[data-field="${openRow}"] :is(input, textarea, select)`)?.focus({ preventScroll: true });
    } else if (closed && (document.activeElement === document.body || !document.activeElement)) {
      containerRef.current?.querySelector<HTMLElement>(`[data-field="${closed}"] [data-edit]`)?.focus({ preventScroll: true });
    }
  }, [openRow]);

  const locked = disabled || Boolean(busyKey);

  const cancelRow = () => {
    setOpenRow(null);
    setError("");
  };

  const escapeClose = (event: React.KeyboardEvent) => {
    if (event.key !== "Escape" || locked) return;
    event.preventDefault();
    event.stopPropagation();
    cancelRow();
  };

  function openLessonRow(item: AdminLessonType) {
    setError("");
    setNote("");
    setLessonDraft({
      name: item.name,
      price: euroInput(item.price_cents),
      duration: String(item.duration_minutes),
      description: item.description,
    });
    setOpenRow(`lesson:${item.id}`);
  }

  async function saveLessonRow(item: AdminLessonType) {
    if (locked) return;
    const name = lessonDraft.name.trim();
    const description = lessonDraft.description.trim();
    const priceCents = parseEurosToCents(lessonDraft.price);
    const duration = Number(lessonDraft.duration.trim());
    if (!name) {
      setError("Give the lesson a title.");
      return;
    }
    if (priceCents === null || priceCents < 0 || priceCents > 50000 || (priceCents > 0 && priceCents < 50)) {
      setError("Lesson price must be €0 (free) or between €0.50 and €500.");
      return;
    }
    if (!Number.isInteger(duration) || duration < 15 || duration > 240 || duration % 5 !== 0) {
      setError("Duration must be a multiple of 5 minutes between 15 and 240.");
      return;
    }
    setBusyKey(`lesson:${item.id}`);
    setError("");
    setNote("");
    try {
      const result = await updateAdminLessonType(token, item.id, {
        name,
        description,
        duration_minutes: duration,
        price_cents: priceCents,
      });
      if (readSession() !== token) return;
      setLessonTypes(result.lessonTypes);
      forgetAvailability();
      applyAdminToLiveConfig(settings, result.lessonTypes);
      if (settings) onSettingsSynced?.(settings, result.lessonTypes);
      setOpenRow(null);
      setNote(`${name} updated for future bookings.`);
    } catch (caught) {
      if (readSession() === token) {
        setError(caught instanceof Error ? caught.message : "That lesson couldn’t be saved.");
      }
    } finally {
      if (readSession() === token) setBusyKey("");
    }
  }

  function openRuleField(field: RuleField) {
    if (!settings) return;
    setError("");
    setNote("");
    if (field === "same_day_change_fee_cents" || field === "no_show_fee_cents") {
      setFieldDraft(euroInput(settings[field]));
    } else {
      setFieldDraft(String(settings[field] ?? ""));
    }
    setOpenRow(field);
  }

  function openContactField(field: ContactField) {
    if (!settings) return;
    setError("");
    setNote("");
    setFieldDraft(settings[field] ?? "");
    setOpenRow(field);
  }

  async function saveScalarSetting(field: RuleField | ContactField) {
    if (!settings || locked) return;
    let payload: Partial<AdminSettings>;
    if (field === "same_day_change_fee_cents" || field === "no_show_fee_cents") {
      const cents = parseEurosToCents(fieldDraft);
      if (cents === null || cents < 0 || cents > 10000 || (cents > 0 && cents < 50)) {
        setError("Enter €0 (no fee) or an amount between €0.50 and €100.");
        return;
      }
      payload = { [field]: cents };
    } else if (
      field === "minimum_notice_hours" ||
      field === "booking_horizon_days" ||
      field === "slot_interval_minutes" ||
      field === "lesson_buffer_minutes"
    ) {
      const parsed = Number(fieldDraft.trim());
      const bounds: Record<typeof field, [number, number, string]> = {
        minimum_notice_hours: [0, 168, "Notice window must be a whole number from 0 to 168 hours."],
        booking_horizon_days: [1, 365, "Booking horizon must be a whole number from 1 to 365 days."],
        slot_interval_minutes: [5, 240, "Slot interval must be a whole number from 5 to 240 minutes."],
        lesson_buffer_minutes: [0, 120, "Lesson buffer must be a whole number from 0 to 120 minutes."],
      };
      const [min, max, message] = bounds[field];
      if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
        setError(message);
        return;
      }
      payload = { [field]: parsed };
    } else {
      payload = { [field]: fieldDraft.trim() };
    }

    setBusyKey(field);
    setError("");
    setNote("");
    try {
      const result = await saveAdminSettings(token, payload);
      if (readSession() !== token) return;
      setSettings(result.settings);
      forgetAvailability();
      applyAdminToLiveConfig(result.settings, lessonTypes);
      onSettingsSynced?.(result.settings, lessonTypes);
      setOpenRow(null);
      setNote("Setting saved.");
    } catch (caught) {
      if (readSession() === token) {
        setError(caught instanceof Error ? caught.message : "That setting couldn’t be saved.");
      }
    } finally {
      if (readSession() === token) setBusyKey("");
    }
  }

  async function toggleSetting(key: ToggleKey) {
    if (!settings || locked) return;
    const nextValue = !settings[key];
    setBusyKey(key);
    setError("");
    setNote("");
    try {
      const result = await saveAdminSettings(token, { [key]: nextValue });
      if (readSession() !== token) return;
      setSettings(result.settings);
      applyAdminToLiveConfig(result.settings, lessonTypes);
      onSettingsSynced?.(result.settings, lessonTypes);
      setNote("Setting saved.");
    } catch (caught) {
      if (readSession() === token) {
        setError(caught instanceof Error ? caught.message : "That setting couldn’t be saved.");
      }
    } finally {
      if (readSession() === token) setBusyKey("");
    }
  }

  async function saveSnippetForm(existing?: TeacherSnippet) {
    if (locked) return;
    const title = snippetDraft.title.trim();
    const body = snippetDraft.body.trim();
    if (!title || !body) {
      setSnippetsError("Give the snippet a title and text.");
      return;
    }
    const key = existing ? `snippet:${existing.id}` : "snippet:new";
    setBusyKey(key);
    setSnippetsError("");
    try {
      if (existing) {
        const updated = await updateSnippet(token, existing.id, { title, body });
        if (readSession() !== token) return;
        setSnippets((current) => (current ?? []).map((item) => (item.id === updated.id ? updated : item)));
      } else {
        const created = await createSnippet(token, { title, body });
        if (readSession() !== token) return;
        setSnippets((current) => [...(current ?? []), created]);
      }
      setOpenRow(null);
      setSnippetDraft({ title: "", body: "" });
    } catch (caught) {
      if (readSession() === token) {
        setSnippetsError(caught instanceof Error ? caught.message : "That snippet couldn’t be saved.");
      }
    } finally {
      if (readSession() === token) setBusyKey("");
    }
  }

  async function removeSnippet(item: TeacherSnippet) {
    if (locked) return;
    setBusyKey(`snippet:${item.id}`);
    setSnippetsError("");
    try {
      await deleteSnippet(token, item.id);
      if (readSession() !== token) return;
      setSnippets((current) => (current ?? []).filter((entry) => entry.id !== item.id));
      if (openRow === `snippet:${item.id}`) setOpenRow(null);
    } catch (caught) {
      if (readSession() === token) {
        setSnippetsError(caught instanceof Error ? caught.message : "That snippet couldn’t be removed.");
      }
    } finally {
      if (readSession() === token) setBusyKey("");
    }
  }

  if (loading) {
    return (
      <section className="teacher-settings-card my-lessons__details" aria-label="Booking settings">
        <p className="my-lessons__details-note" role="status">Loading settings…</p>
      </section>
    );
  }

  if (loadError || !settings) {
    return (
      <section className="teacher-settings-card my-lessons__details" aria-label="Booking settings">
        <div className="teacher-inline-error" role="alert">
          <p>{loadError || "Settings couldn’t be loaded."}</p>
          <button
            className="button button--outline button--small"
            onClick={() => setAttempt((value) => value + 1)}
            type="button"
          >
            Try again
          </button>
        </div>
      </section>
    );
  }

  const ruleRows: {
    key: RuleField;
    label: string;
    display: string;
    inputType: "text" | "number" | "email";
    inputMode?: "decimal" | "numeric" | "email";
    suffix?: string;
    hint?: string;
  }[] = [
    {
      key: "minimum_notice_hours",
      label: "Notice window",
      display: settings.minimum_notice_hours === 0
        ? "None"
        : `${settings.minimum_notice_hours} ${settings.minimum_notice_hours === 1 ? "hour" : "hours"}`,
      inputType: "number",
      inputMode: "numeric",
      suffix: "hours before a lesson",
      hint: "Students book, move or cancel free with at least this much notice.",
    },
    {
      key: "booking_horizon_days",
      label: "Booking horizon",
      display: `${settings.booking_horizon_days} ${settings.booking_horizon_days === 1 ? "day" : "days"}`,
      inputType: "number",
      inputMode: "numeric",
      suffix: "days ahead",
      hint: "How far ahead the booking calendar opens (1 to 365 days).",
    },
    {
      key: "slot_interval_minutes",
      label: "Slot interval",
      display: `${settings.slot_interval_minutes} mins`,
      inputType: "number",
      inputMode: "numeric",
      suffix: "minutes",
      hint: "How often lesson start times appear (for example 15, 30 or 60).",
    },
    {
      key: "lesson_buffer_minutes",
      label: "Lesson buffer",
      display: settings.lesson_buffer_minutes === 0 ? "None" : `${settings.lesson_buffer_minutes} mins`,
      inputType: "number",
      inputMode: "numeric",
      suffix: "minutes after each lesson",
      hint: "Break kept free after every lesson before the next can start.",
    },
    {
      key: "same_day_change_fee_cents",
      label: "Late change fee",
      display: formatPriceCents(settings.same_day_change_fee_cents),
      inputType: "text",
      inputMode: "decimal",
      suffix: "euros (0 for none)",
      hint: "Applies to future bookings when changed or cancelled inside the notice window.",
    },
    {
      key: "no_show_fee_cents",
      label: "No-show fee",
      display: formatPriceCents(settings.no_show_fee_cents),
      inputType: "text",
      inputMode: "decimal",
      suffix: "euros (0 for none)",
      hint: "Applies to future bookings if you mark a student as a no-show.",
    },
    {
      key: "reply_to_email",
      label: "Reply-to email",
      display: settings.reply_to_email || "Default teacher email",
      inputType: "email",
      inputMode: "email",
      hint: "Where replies go when a student answers a booking email.",
    },
  ];

  const contactRows: {
    key: ContactField;
    label: string;
    display: string;
    empty: boolean;
    inputType: "text" | "email" | "tel";
    placeholder: string;
  }[] = [
    {
      key: "contact_whatsapp",
      label: "WhatsApp",
      display: settings.contact_whatsapp || "Not set",
      empty: !settings.contact_whatsapp,
      inputType: "tel",
      placeholder: "+351 …",
    },
    {
      key: "contact_email",
      label: "Public email",
      display: settings.contact_email || "Not set",
      empty: !settings.contact_email,
      inputType: "email",
      placeholder: "name@example.com",
    },
    {
      key: "porto_address",
      label: "Porto address",
      display: settings.porto_address || "Not set",
      empty: !settings.porto_address,
      inputType: "text",
      placeholder: "Street, Porto, Portugal",
    },
  ];

  const toggleRows: {
    key: ToggleKey;
    label: string;
    detail: string;
  }[] = [
    {
      key: "expressions_for_students",
      label: "Expressions for students",
      detail: settings.expressions_for_students ? "On · students can pick expressions" : "Off · hidden from students",
    },
    {
      key: "teacher_notifications_enabled",
      label: "Email notifications",
      detail: settings.teacher_notifications_enabled ? "On · booking & change emails" : "Off · quiet inbox",
    },
    {
      key: "morning_briefing_enabled",
      label: "Morning briefing",
      detail: settings.morning_briefing_enabled ? "On · daily morning email" : "Off",
    },
    {
      key: "monday_digest_enabled",
      label: "Monday summary",
      detail: settings.monday_digest_enabled ? "On · weekly Monday email" : "Off",
    },
  ];

  // Live preview reflecting unsaved edits as she types.
  const previewSettings: AdminSettings = (() => {
    if (!openRow) return settings;
    if (openRow === "same_day_change_fee_cents" || openRow === "no_show_fee_cents") {
      const cents = parseEurosToCents(fieldDraft);
      if (cents !== null && cents >= 0 && cents <= 10000) return { ...settings, [openRow]: cents };
    } else if (openRow === "minimum_notice_hours" || openRow === "booking_horizon_days") {
      const num = Number(fieldDraft.trim());
      if (Number.isInteger(num) && num >= 0) return { ...settings, [openRow]: num };
    }
    return settings;
  })();

  return (
    <div className="teacher-settings-stack" ref={containerRef}>
      {note ? (
        <div className="booking-outcome teacher-settings__outcome" role="status">
          <CheckCircle2 size={20} aria-hidden="true" />
          <p>{note}</p>
        </div>
      ) : null}
      {error ? (
        <div className="booking-alert booking-alert--account" role="alert">
          <AlertCircle size={18} aria-hidden="true" />
          <p>{error}</p>
        </div>
      ) : null}

      <section className="teacher-settings-card my-lessons__details" aria-labelledby="teacher-prices-title">
        <div className="teacher-account__heading">
          <div>
            <h2 id="teacher-prices-title">Lessons &amp; prices</h2>
            <p>Standard rates for future bookings. Students with custom prices keep theirs.</p>
          </div>
        </div>
        <div className="my-lessons__facts">
          {lessonTypes.map((item) => {
            const rowKey = `lesson:${item.id}`;
            const isOpen = openRow === rowKey;
            return (
              <div className="my-lessons__fact" data-field={rowKey} key={item.id}>
                <span className="my-lessons__fact-label">{item.name}</span>
                {isOpen ? (
                  <form
                    className="my-lessons__edit teacher-settings__lesson-form"
                    onKeyDown={escapeClose}
                    onSubmit={(event) => {
                      event.preventDefault();
                      void saveLessonRow(item);
                    }}
                  >
                    <div className="teacher-settings__lesson-fields">
                      <label className="teacher-settings__mini-field">
                        <span>Title</span>
                        <input
                          aria-label={`${item.name} title`}
                          disabled={locked}
                          maxLength={80}
                          onChange={(event) => setLessonDraft((cur) => ({ ...cur, name: event.target.value }))}
                          required
                          type="text"
                          value={lessonDraft.name}
                        />
                      </label>
                      <div className="teacher-settings__pair">
                        <label className="teacher-settings__mini-field">
                          <span>Price (€)</span>
                          <input
                            aria-label={`${item.name} price in euros`}
                            disabled={locked}
                            inputMode="decimal"
                            onChange={(event) => setLessonDraft((cur) => ({ ...cur, price: event.target.value }))}
                            required
                            type="text"
                            value={lessonDraft.price}
                          />
                        </label>
                        <label className="teacher-settings__mini-field">
                          <span>Minutes</span>
                          <input
                            aria-label={`${item.name} duration in minutes`}
                            disabled={locked}
                            inputMode="numeric"
                            max={240}
                            min={15}
                            onChange={(event) => setLessonDraft((cur) => ({ ...cur, duration: event.target.value }))}
                            required
                            step={5}
                            type="number"
                            value={lessonDraft.duration}
                          />
                        </label>
                      </div>
                      <label className="teacher-settings__mini-field">
                        <span>Description</span>
                        <input
                          aria-label={`${item.name} description`}
                          disabled={locked}
                          maxLength={300}
                          onChange={(event) => setLessonDraft((cur) => ({ ...cur, description: event.target.value }))}
                          type="text"
                          value={lessonDraft.description}
                        />
                      </label>
                    </div>
                    <EditActions
                      busy={busyKey === rowKey}
                      onCancel={cancelRow}
                      saveLabel={`Save ${item.name}`}
                    />
                  </form>
                ) : (
                  <span className="my-lessons__fact-value">
                    <EditValue
                      disabled={locked}
                      field={rowKey}
                      label={`Change ${item.name}`}
                      onEdit={() => openLessonRow(item)}
                    >
                      <span>{formatPriceCents(item.price_cents)} · {item.duration_minutes} mins</span>
                      {item.description ? <small className="teacher-settings__sub">{item.description}</small> : null}
                    </EditValue>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="teacher-settings-card my-lessons__details" aria-labelledby="teacher-rules-title">
        <div className="teacher-account__heading">
          <div>
            <h2 id="teacher-rules-title">Booking rules</h2>
            <p className="teacher-settings__preview" aria-live="polite">{formatRuleSummary(previewSettings)}</p>
          </div>
        </div>
        <div className="my-lessons__facts">
          {ruleRows.map((row) => {
            const isOpen = openRow === row.key;
            return (
              <div className="my-lessons__fact" data-field={row.key} key={row.key}>
                <span className="my-lessons__fact-label">{row.label}</span>
                {isOpen ? (
                  <form
                    className="my-lessons__edit"
                    onKeyDown={escapeClose}
                    onSubmit={(event) => {
                      event.preventDefault();
                      void saveScalarSetting(row.key);
                    }}
                  >
                    <input
                      aria-label={row.label}
                      disabled={locked}
                      inputMode={row.inputMode}
                      onChange={(event) => {
                        setFieldDraft(event.target.value);
                        setError("");
                      }}
                      type={row.inputType}
                      value={fieldDraft}
                    />
                    <EditActions
                      busy={busyKey === row.key}
                      onCancel={cancelRow}
                      saveLabel={`Save ${row.label}`}
                    />
                    {row.hint ? <p className="my-lessons__details-note">{row.hint}</p> : null}
                  </form>
                ) : (
                  <span className="my-lessons__fact-value">
                    <EditValue
                      disabled={locked}
                      empty={row.key === "reply_to_email" && !settings.reply_to_email}
                      field={row.key}
                      label={`Change ${row.label}`}
                      onEdit={() => openRuleField(row.key)}
                    >
                      {row.display}
                    </EditValue>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="teacher-settings-card my-lessons__details" aria-labelledby="teacher-contact-title">
        <div className="teacher-account__heading">
          <div>
            <h2 id="teacher-contact-title">Contact &amp; notifications</h2>
            <p>Shown on the site and in emails. Optional digests are off until you turn them on.</p>
          </div>
        </div>
        <div className="my-lessons__facts">
          {contactRows.map((row) => {
            const isOpen = openRow === row.key;
            return (
              <div className="my-lessons__fact" data-field={row.key} key={row.key}>
                <span className="my-lessons__fact-label">{row.label}</span>
                {isOpen ? (
                  <form
                    className="my-lessons__edit"
                    onKeyDown={escapeClose}
                    onSubmit={(event) => {
                      event.preventDefault();
                      void saveScalarSetting(row.key);
                    }}
                  >
                    <input
                      aria-label={row.label}
                      disabled={locked}
                      onChange={(event) => {
                        setFieldDraft(event.target.value);
                        setError("");
                      }}
                      placeholder={row.placeholder}
                      type={row.inputType}
                      value={fieldDraft}
                    />
                    <EditActions
                      busy={busyKey === row.key}
                      onCancel={cancelRow}
                      saveLabel={`Save ${row.label}`}
                    />
                  </form>
                ) : (
                  <span className="my-lessons__fact-value">
                    <EditValue
                      disabled={locked}
                      empty={row.empty}
                      field={row.key}
                      label={`Change ${row.label}`}
                      onEdit={() => openContactField(row.key)}
                    >
                      {row.display}
                    </EditValue>
                  </span>
                )}
              </div>
            );
          })}

          {toggleRows.map((row) => {
            const checked = settings[row.key];
            return (
              <div className="my-lessons__fact teacher-settings__toggle-row" data-field={row.key} key={row.key}>
                <span className="my-lessons__fact-label" id={`setting-label-${row.key}`}>{row.label}</span>
                <span className="teacher-settings__toggle-value">
                  <span>{row.detail}</span>
                  <button
                    aria-checked={checked}
                    aria-labelledby={`setting-label-${row.key}`}
                    className="teacher-day-toggle"
                    disabled={locked}
                    onClick={() => void toggleSetting(row.key)}
                    role="switch"
                    type="button"
                  >
                    <span className="teacher-day-toggle__track" aria-hidden="true" />
                    <span className="visually-hidden">{checked ? "On" : "Off"}</span>
                  </button>
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {snippets !== null ? (
        <section className="teacher-settings-card my-lessons__details" aria-labelledby="teacher-snippets-title">
          <div className="teacher-account__heading">
            <div>
              <h2 id="teacher-snippets-title">Note snippets</h2>
              <p>Quick lines you can insert into private lesson notes ({snippets.length} of {snippetLimit}).</p>
            </div>
          </div>
          {snippetsError ? <p className="teacher-inline-error" role="alert">{snippetsError}</p> : null}
          <div className="my-lessons__facts">
            {snippets.map((item) => {
              const rowKey = `snippet:${item.id}`;
              const isOpen = openRow === rowKey;
              return (
                <div className="my-lessons__fact" data-field={rowKey} key={item.id}>
                  <span className="my-lessons__fact-label">{item.title}</span>
                  {isOpen ? (
                    <form
                      className="my-lessons__edit teacher-settings__lesson-form"
                      onKeyDown={escapeClose}
                      onSubmit={(event) => {
                        event.preventDefault();
                        void saveSnippetForm(item);
                      }}
                    >
                      <div className="teacher-settings__lesson-fields">
                        <input
                          aria-label="Snippet title"
                          disabled={locked}
                          maxLength={120}
                          onChange={(event) => setSnippetDraft((cur) => ({ ...cur, title: event.target.value }))}
                          placeholder="Short title"
                          required
                          type="text"
                          value={snippetDraft.title}
                        />
                        <textarea
                          aria-label="Snippet text"
                          className="teacher-settings__textarea"
                          disabled={locked}
                          maxLength={2000}
                          onChange={(event) => setSnippetDraft((cur) => ({ ...cur, body: event.target.value }))}
                          placeholder="What this inserts into a lesson note"
                          required
                          rows={3}
                          value={snippetDraft.body}
                        />
                      </div>
                      <span className="teacher-settings__snippet-controls">
                        <EditActions busy={busyKey === rowKey} onCancel={cancelRow} saveLabel="Save snippet" />
                        <button
                          aria-label={`Delete snippet ${item.title}`}
                          className="teacher-icon-button"
                          disabled={locked}
                          onClick={() => void removeSnippet(item)}
                          title="Delete snippet"
                          type="button"
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </span>
                    </form>
                  ) : (
                    <span className="my-lessons__fact-value">
                      <EditValue
                        disabled={locked}
                        field={rowKey}
                        label={`Edit snippet ${item.title}`}
                        onEdit={() => {
                          setSnippetsError("");
                          setSnippetDraft({ title: item.title, body: item.body });
                          setOpenRow(rowKey);
                        }}
                      >
                        <span className="teacher-settings__sub">{item.body}</span>
                      </EditValue>
                    </span>
                  )}
                </div>
              );
            })}

            {snippets.length < snippetLimit ? (
              <div className="my-lessons__fact" data-field="snippet:new">
                <span className="my-lessons__fact-label">New snippet</span>
                {openRow === "snippet:new" ? (
                  <form
                    className="my-lessons__edit teacher-settings__lesson-form"
                    onKeyDown={escapeClose}
                    onSubmit={(event) => {
                      event.preventDefault();
                      void saveSnippetForm();
                    }}
                  >
                    <div className="teacher-settings__lesson-fields">
                      <input
                        aria-label="New snippet title"
                        disabled={locked}
                        maxLength={120}
                        onChange={(event) => setSnippetDraft((cur) => ({ ...cur, title: event.target.value }))}
                        placeholder="Short title (e.g. Verb drill)"
                        required
                        type="text"
                        value={snippetDraft.title}
                      />
                      <textarea
                        aria-label="New snippet text"
                        className="teacher-settings__textarea"
                        disabled={locked}
                        maxLength={2000}
                        onChange={(event) => setSnippetDraft((cur) => ({ ...cur, body: event.target.value }))}
                        placeholder="Line to insert into a lesson note"
                        required
                        rows={3}
                        value={snippetDraft.body}
                      />
                    </div>
                    <EditActions
                      busy={busyKey === "snippet:new"}
                      onCancel={cancelRow}
                      saveDisabled={!snippetDraft.title.trim() || !snippetDraft.body.trim()}
                      saveLabel="Add snippet"
                    />
                  </form>
                ) : (
                  <span className="my-lessons__fact-value">
                    <EditValue
                      disabled={locked}
                      empty
                      field="snippet:new"
                      label="Add a snippet"
                      onEdit={() => {
                        setSnippetsError("");
                        setSnippetDraft({ title: "", body: "" });
                        setOpenRow("snippet:new");
                      }}
                    >
                      Add a snippet
                    </EditValue>
                  </span>
                )}
              </div>
            ) : null}
          </div>
        </section>
      ) : null}
    </div>
  );
}
