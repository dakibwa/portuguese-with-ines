"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Trash2 } from "lucide-react";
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

type FeeField = "same_day_change_fee_cents" | "no_show_fee_cents";
type CountField = "minimum_notice_hours" | "booking_horizon_days" | "slot_interval_minutes" | "lesson_buffer_minutes";
type TextField = "reply_to_email" | "contact_whatsapp" | "contact_email" | "porto_address";
type SettingField = FeeField | CountField | TextField;

type SettingRow = {
  key: SettingField;
  label: string;
  /** What it is now, in words. */
  display: string;
  empty?: boolean;
  inputType: "text" | "number" | "email" | "tel";
  inputMode?: "decimal" | "numeric" | "email";
  placeholder?: string;
  /** What the number counts, said after its field. */
  unit?: string;
  hint?: string;
};

type ToggleKey =
  | "expressions_for_students"
  | "teacher_notifications_enabled"
  | "morning_briefing_enabled"
  | "monday_digest_enabled";

const TOGGLES: { key: ToggleKey; label: string; detail: string }[] = [
  { key: "expressions_for_students", label: "Expressions", detail: "Shown to students" },
  { key: "teacher_notifications_enabled", label: "Booking emails", detail: "When a lesson is booked, moved or cancelled" },
  { key: "morning_briefing_enabled", label: "Morning briefing", detail: "Your day’s lessons, on days you teach" },
  { key: "monday_digest_enabled", label: "Monday summary", detail: "The week ahead" },
];

/** The least and most a count takes, and what to say outside them. */
const LIMITS: Record<CountField, [number, number, string]> = {
  minimum_notice_hours: [0, 168, "Notice is a whole number from 0 to 168 hours."],
  booking_horizon_days: [1, 365, "Days ahead is a whole number from 1 to 365."],
  slot_interval_minutes: [5, 240, "Start times can be 5 to 240 minutes apart."],
  lesson_buffer_minutes: [0, 120, "A break can be 0 to 120 minutes."],
};

const isFee = (field: SettingField): field is FeeField => field === "same_day_change_fee_cents" || field === "no_show_fee_cents";
const isCount = (field: SettingField): field is CountField => field in LIMITS;

const euroInput = (cents: number) => (cents / 100).toFixed(cents % 100 ? 2 : 0);

function parseEurosToCents(raw: string): number | null {
  const cleaned = raw.trim().replace(",", ".").replace(/^€\s*/, "");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
}

const counted = (value: number, unit: string) => `${value} ${unit}${value === 1 ? "" : "s"}`;
const feeWords = (cents: number) => cents ? formatPriceCents(cents) : "None";

/**
 * What Inês sets for herself: her prices, her booking rules, how students
 * reach her and the lines she keeps for her notes. Every value is a row that
 * opens in its own place, and what goes wrong is said in that row.
 */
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
  const [busyRow, setBusyRow] = useState("");
  const [error, setError] = useState<{ row: string; text: string } | null>(null);
  const [note, setNote] = useState("");

  const [lessonDraft, setLessonDraft] = useState({ name: "", price: "", duration: "", description: "" });
  const [fieldDraft, setFieldDraft] = useState("");

  const [snippets, setSnippets] = useState<TeacherSnippet[] | null>(null);
  const [snippetLimit, setSnippetLimit] = useState(30);
  const [snippetDraft, setSnippetDraft] = useState({ title: "", body: "" });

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
    onBusyChange?.(Boolean(busyRow));
    return () => onBusyChange?.(false);
  }, [busyRow, onBusyChange]);

  useEffect(() => {
    const closed = lastOpenRow.current;
    lastOpenRow.current = openRow;
    if (openRow) {
      containerRef.current?.querySelector<HTMLElement>(`[data-field="${openRow}"] :is(input, textarea, select)`)?.focus({ preventScroll: true });
    } else if (closed && (document.activeElement === document.body || !document.activeElement)) {
      containerRef.current?.querySelector<HTMLElement>(`[data-field="${closed}"] [data-edit]`)?.focus({ preventScroll: true });
    }
  }, [openRow]);

  const locked = disabled || Boolean(busyRow);

  function open(row: string) {
    setError(null);
    setNote("");
    setOpenRow(row);
  }

  function cancelRow() {
    setOpenRow(null);
    setError(null);
  }

  const escapeClose = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || locked) return;
    event.preventDefault();
    event.stopPropagation();
    cancelRow();
  };

  /** One save. Its row waits, closes on the new value or keeps the draft and says what went wrong. */
  async function save<Result>(row: string, request: () => Promise<Result>, apply: (result: Result) => void, fallback: string) {
    if (locked) return;
    setBusyRow(row);
    setError(null);
    setNote("");
    try {
      const result = await request();
      if (readSession() !== token) return;
      apply(result);
      setOpenRow((current) => current === row ? null : current);
      setNote("Saved.");
    } catch (caught) {
      if (readSession() === token) setError({ row, text: caught instanceof Error ? caught.message : fallback });
    } finally {
      if (readSession() === token) setBusyRow("");
    }
  }

  function openLesson(item: AdminLessonType) {
    setLessonDraft({
      name: item.name,
      price: euroInput(item.price_cents),
      duration: String(item.duration_minutes),
      description: item.description,
    });
    open(`lesson:${item.id}`);
  }

  function saveLesson(item: AdminLessonType) {
    const row = `lesson:${item.id}`;
    const name = lessonDraft.name.trim();
    const priceCents = parseEurosToCents(lessonDraft.price);
    const duration = Number(lessonDraft.duration.trim());
    if (!name) return setError({ row, text: "Give the lesson a title." });
    if (priceCents === null || priceCents > 50000 || (priceCents > 0 && priceCents < 50)) {
      return setError({ row, text: "Lesson price must be €0 (free) or between €0.50 and €500." });
    }
    if (!Number.isInteger(duration) || duration < 15 || duration > 240 || duration % 5 !== 0) {
      return setError({ row, text: "Duration must be a multiple of 5 minutes between 15 and 240." });
    }
    void save(row, () => updateAdminLessonType(token, item.id, {
      name,
      description: lessonDraft.description.trim(),
      duration_minutes: duration,
      price_cents: priceCents,
    }), (result) => {
      setLessonTypes(result.lessonTypes);
      forgetAvailability();
      applyAdminToLiveConfig(settings, result.lessonTypes);
      if (settings) onSettingsSynced?.(settings, result.lessonTypes);
    }, "That lesson couldn’t be saved.");
  }

  function applySettings(next: AdminSettings) {
    setSettings(next);
    applyAdminToLiveConfig(next, lessonTypes);
    onSettingsSynced?.(next, lessonTypes);
  }

  function openSetting(field: SettingField) {
    if (!settings) return;
    setFieldDraft(isFee(field) ? euroInput(settings[field]) : String(settings[field] ?? ""));
    open(field);
  }

  function saveSetting(field: SettingField) {
    let value: number | string = fieldDraft.trim();
    if (isFee(field)) {
      const cents = parseEurosToCents(fieldDraft);
      if (cents === null || cents > 10000 || (cents > 0 && cents < 50)) {
        return setError({ row: field, text: "Enter 0 for no fee, or an amount between €0.50 and €100." });
      }
      value = cents;
    } else if (isCount(field)) {
      const [min, max, text] = LIMITS[field];
      const count = Number(value || NaN);
      if (!Number.isInteger(count) || count < min || count > max) return setError({ row: field, text });
      value = count;
    }
    void save(field, () => saveAdminSettings(token, { [field]: value }), (result) => {
      forgetAvailability();
      applySettings(result.settings);
    }, "That setting couldn’t be saved.");
  }

  function openSnippet(item?: TeacherSnippet) {
    setSnippetDraft({ title: item?.title ?? "", body: item?.body ?? "" });
    open(item ? `snippet:${item.id}` : "snippet:new");
  }

  function saveSnippet(item?: TeacherSnippet) {
    const row = item ? `snippet:${item.id}` : "snippet:new";
    const draft = { title: snippetDraft.title.trim(), body: snippetDraft.body.trim() };
    if (!draft.title || !draft.body) return setError({ row, text: "Give the snippet a title and text." });
    void save(row, () => item ? updateSnippet(token, item.id, draft) : createSnippet(token, draft), (saved) => {
      setSnippets((current) => item
        ? (current ?? []).map((entry) => entry.id === saved.id ? saved : entry)
        : [...(current ?? []), saved]);
    }, "That snippet couldn’t be saved.");
  }

  function removeSnippet(item: TeacherSnippet) {
    void save(`snippet:${item.id}`, () => deleteSnippet(token, item.id), () => {
      setSnippets((current) => (current ?? []).filter((entry) => entry.id !== item.id));
    }, "That snippet couldn’t be removed.");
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

  const ruleRows: SettingRow[] = [
    {
      key: "minimum_notice_hours",
      label: "Notice",
      display: settings.minimum_notice_hours ? `${counted(settings.minimum_notice_hours, "hour")} before a lesson` : "None",
      inputType: "number",
      inputMode: "numeric",
      unit: "hours before a lesson",
      hint: "Students book, move or cancel free with at least this much notice.",
    },
    {
      key: "booking_horizon_days",
      label: "Open to book",
      display: `${counted(settings.booking_horizon_days, "day")} ahead`,
      inputType: "number",
      inputMode: "numeric",
      unit: "days ahead",
    },
    {
      key: "slot_interval_minutes",
      label: "Start times",
      display: `Every ${settings.slot_interval_minutes} mins`,
      inputType: "number",
      inputMode: "numeric",
      unit: "mins apart",
    },
    {
      key: "lesson_buffer_minutes",
      label: "Break after",
      display: settings.lesson_buffer_minutes ? `${settings.lesson_buffer_minutes} mins after each lesson` : "None",
      inputType: "number",
      inputMode: "numeric",
      unit: "mins after each lesson",
    },
    {
      key: "same_day_change_fee_cents",
      label: "Late change fee",
      display: feeWords(settings.same_day_change_fee_cents),
      inputType: "text",
      inputMode: "decimal",
      unit: "euros",
      hint: "For new bookings, when a lesson is moved or cancelled with less notice.",
    },
    {
      key: "no_show_fee_cents",
      label: "No-show fee",
      display: feeWords(settings.no_show_fee_cents),
      inputType: "text",
      inputMode: "decimal",
      unit: "euros",
      hint: "For new bookings, when you mark a no-show.",
    },
    {
      key: "reply_to_email",
      label: "Replies go to",
      display: settings.reply_to_email || "Default teacher email",
      empty: !settings.reply_to_email,
      inputType: "email",
      inputMode: "email",
    },
  ];

  const contactRows: SettingRow[] = [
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

  const rowError = (row: string) => error?.row === row
    ? <p className="teacher-inline-error teacher-settings__error" role="alert">{error.text}</p>
    : null;

  const settingRow = (row: SettingRow) => (
    <div className="my-lessons__fact" data-field={row.key} key={row.key}>
      <span className="my-lessons__fact-label">{row.label}</span>
      {openRow === row.key ? (
        <form
          className="my-lessons__edit"
          onKeyDown={escapeClose}
          onSubmit={(event) => {
            event.preventDefault();
            saveSetting(row.key);
          }}
        >
          <input
            aria-invalid={error?.row === row.key || undefined}
            aria-label={row.unit ? `${row.label}, ${row.unit}` : row.label}
            disabled={locked}
            inputMode={row.inputMode}
            onChange={(event) => {
              setFieldDraft(event.target.value);
              setError(null);
            }}
            placeholder={row.placeholder}
            type={row.inputType}
            value={fieldDraft}
          />
          {row.unit ? <span className="teacher-settings__unit">{row.unit}</span> : null}
          <EditActions busy={busyRow === row.key} onCancel={cancelRow} saveLabel={`Save ${row.label}`} />
          {rowError(row.key)}
          {row.hint ? <p className="my-lessons__details-note">{row.hint}</p> : null}
        </form>
      ) : (
        <span className="my-lessons__fact-value">
          <EditValue
            disabled={locked}
            empty={row.empty}
            field={row.key}
            label={`Change ${row.label}`}
            onEdit={() => openSetting(row.key)}
          >
            {row.display}
          </EditValue>
        </span>
      )}
    </div>
  );

  const snippetForm = (item?: TeacherSnippet) => {
    const row = item ? `snippet:${item.id}` : "snippet:new";
    return (
      <form
        className="my-lessons__edit teacher-settings__lesson-form"
        onKeyDown={escapeClose}
        onSubmit={(event) => {
          event.preventDefault();
          saveSnippet(item);
        }}
      >
        <div className="teacher-settings__lesson-fields">
          <input
            aria-label="Snippet title"
            disabled={locked}
            maxLength={120}
            onChange={(event) => setSnippetDraft((current) => ({ ...current, title: event.target.value }))}
            placeholder="Title"
            required
            type="text"
            value={snippetDraft.title}
          />
          <textarea
            aria-label="Snippet text"
            className="teacher-settings__textarea"
            disabled={locked}
            maxLength={2000}
            onChange={(event) => setSnippetDraft((current) => ({ ...current, body: event.target.value }))}
            placeholder="What it adds to a note"
            required
            rows={3}
            value={snippetDraft.body}
          />
        </div>
        {rowError(row)}
        <span className="teacher-settings__snippet-controls">
          <EditActions
            busy={busyRow === row}
            onCancel={cancelRow}
            saveDisabled={!snippetDraft.title.trim() || !snippetDraft.body.trim()}
            saveLabel={item ? "Save snippet" : "Add snippet"}
          />
          {item ? (
            <button
              aria-label={`Delete snippet ${item.title}`}
              className="teacher-icon-button"
              disabled={locked}
              onClick={() => removeSnippet(item)}
              title="Delete snippet"
              type="button"
            >
              <Trash2 size={15} aria-hidden="true" />
            </button>
          ) : null}
        </span>
      </form>
    );
  };

  return (
    <div className="teacher-settings-stack" ref={containerRef}>
      {/* The row itself shows the new value, so only a screen reader is told. */}
      <p className="visually-hidden" role="status">{note}</p>

      <section className="teacher-settings-card my-lessons__details" aria-labelledby="teacher-prices-title">
        <div className="teacher-account__heading">
          <div>
            <h2 id="teacher-prices-title">Lessons &amp; prices</h2>
            <p>For new bookings. Students with their own price keep it.</p>
          </div>
        </div>
        <div className="my-lessons__facts">
          {lessonTypes.map((item) => {
            const row = `lesson:${item.id}`;
            return (
              <div className="my-lessons__fact" data-field={row} key={item.id}>
                <span className="my-lessons__fact-label">{item.name}</span>
                {openRow === row ? (
                  <form
                    className="my-lessons__edit teacher-settings__lesson-form"
                    onKeyDown={escapeClose}
                    onSubmit={(event) => {
                      event.preventDefault();
                      saveLesson(item);
                    }}
                  >
                    <div className="teacher-settings__lesson-fields">
                      <label className="teacher-settings__mini-field">
                        <span>Title</span>
                        <input
                          aria-label={`${item.name} title`}
                          disabled={locked}
                          maxLength={80}
                          onChange={(event) => setLessonDraft((current) => ({ ...current, name: event.target.value }))}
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
                            onChange={(event) => setLessonDraft((current) => ({ ...current, price: event.target.value }))}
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
                            onChange={(event) => setLessonDraft((current) => ({ ...current, duration: event.target.value }))}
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
                          onChange={(event) => setLessonDraft((current) => ({ ...current, description: event.target.value }))}
                          type="text"
                          value={lessonDraft.description}
                        />
                      </label>
                    </div>
                    {rowError(row)}
                    <EditActions busy={busyRow === row} onCancel={cancelRow} saveLabel={`Save ${item.name}`} />
                  </form>
                ) : (
                  <span className="my-lessons__fact-value">
                    <EditValue
                      disabled={locked}
                      field={row}
                      label={`Change ${item.name}`}
                      onEdit={() => openLesson(item)}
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
          <h2 id="teacher-rules-title">Booking rules</h2>
        </div>
        <div className="my-lessons__facts">{ruleRows.map(settingRow)}</div>
      </section>

      <section className="teacher-settings-card my-lessons__details" aria-labelledby="teacher-contact-title">
        <div className="teacher-account__heading">
          <div>
            <h2 id="teacher-contact-title">Contact &amp; notifications</h2>
            <p>Your details show on the site and in emails.</p>
          </div>
        </div>
        <div className="my-lessons__facts">
          {contactRows.map(settingRow)}
          {TOGGLES.map((row) => (
            <div className="my-lessons__fact teacher-settings__toggle" data-field={row.key} key={row.key}>
              <span className="my-lessons__fact-label" id={`setting-label-${row.key}`}>{row.label}</span>
              <span className="teacher-settings__sub" id={`setting-detail-${row.key}`}>{row.detail}</span>
              <button
                aria-checked={settings[row.key]}
                aria-describedby={`setting-detail-${row.key}`}
                aria-labelledby={`setting-label-${row.key}`}
                className="teacher-day-toggle"
                disabled={locked}
                onClick={() => void save(row.key, () => saveAdminSettings(token, { [row.key]: !settings[row.key] }), (result) => applySettings(result.settings), "That setting couldn’t be saved.")}
                role="switch"
                type="button"
              >
                <span className="teacher-day-toggle__track" aria-hidden="true" />
              </button>
              {rowError(row.key)}
            </div>
          ))}
        </div>
      </section>

      {snippets !== null ? (
        <section className="teacher-settings-card my-lessons__details" aria-labelledby="teacher-snippets-title">
          <div className="teacher-account__heading" data-field="snippet:new">
            <div>
              <h2 id="teacher-snippets-title">Note snippets</h2>
              <p>Ready-made lines for your private lesson notes.</p>
            </div>
            {snippets.length < snippetLimit && openRow !== "snippet:new" ? (
              <button className="teacher-quiet" data-edit disabled={locked} onClick={() => openSnippet()} type="button">Add a snippet</button>
            ) : null}
          </div>
          {snippets.length || openRow === "snippet:new" ? (
            <div className="my-lessons__facts">
              {snippets.map((item) => (
                <div className="my-lessons__fact" data-field={`snippet:${item.id}`} key={item.id}>
                  <span className="my-lessons__fact-label">{item.title}</span>
                  {openRow === `snippet:${item.id}` ? snippetForm(item) : (
                    <span className="my-lessons__fact-value">
                      <EditValue
                        disabled={locked}
                        field={`snippet:${item.id}`}
                        label={`Edit snippet ${item.title}`}
                        onEdit={() => openSnippet(item)}
                      >
                        <span className="teacher-settings__sub">{item.body}</span>
                      </EditValue>
                    </span>
                  )}
                </div>
              ))}
              {openRow === "snippet:new" ? (
                <div className="my-lessons__fact" data-field="snippet:new">
                  <span className="my-lessons__fact-label">New snippet</span>
                  {snippetForm()}
                </div>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
