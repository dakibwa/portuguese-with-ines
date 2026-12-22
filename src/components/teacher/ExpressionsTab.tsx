"use client";

import { LANGUAGE_CODE } from "@/lib/tutor";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import { Choice } from "@/components/Choice";
import { ExpressionCard } from "@/components/expressions/ExpressionCard";
import { TeacherExpressionTryOut } from "@/components/expressions/TeacherExpressionTryOut";
import { ExpressionEditor } from "@/components/teacher/ExpressionEditor";
import { TranslationsReview } from "@/components/teacher/TranslationsReview";
import { deleteExpression, fetchExpressions, publishExpression, reorderExpressions, saveExpression } from "@/lib/admin-api";
import { readSession } from "@/lib/auth-api";
import { forgetTranslations } from "@/lib/expression-translations-api";
import { searchExpression, type Expression, type ExpressionInput } from "@/lib/expressions";

export function ExpressionsTab({ token, accountId, onEditingChange, onNotice, onReveal }: { token: string; accountId: string; onEditingChange?: (editing: boolean) => void; onNotice: (text: string) => void; onReveal?: () => void }) {
  const [expressions, setExpressions] = useState<Expression[] | null>(null);
  /** Whether students can see expressions yet (the Worker's switch); unknown until the collection loads. */
  const [openToStudents, setOpenToStudents] = useState<boolean | null>(null);
  /** Students' translations waiting for her, from the collection's own reply. */
  const [pendingTranslations, setPendingTranslations] = useState<number | null>(null);
  const [error, setError] = useState("");
  /** What was turned down, said in the card it was pressed in. */
  const [refused, setRefused] = useState<{ id: string; text: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const active = useRef(true);
  const [search, setSearch] = useState("");
  const [theme, setTheme] = useState("");
  /** The one card open for editing where it stands: an expression's id, or "new" at the head of the list. */
  const [editing, setEditing] = useState<string | null>(null);
  /** Where focus goes once the card closes: its Edit button, or Add an expression. */
  const [refocus, setRefocus] = useState<string | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);

  // Keep the editor alive if she briefly visits another schedule tab.
  useEffect(() => {
    onEditingChange?.(editing !== null);
    return () => onEditingChange?.(false);
  }, [editing, onEditingChange]);

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  useEffect(() => {
    let current = true;
    setExpressions(null); setError(""); setRefused(null);
    fetchExpressions(token).then((collection) => {
      if (current && readSession() === token) { setExpressions(collection.expressions); setOpenToStudents(collection.openToStudents); setPendingTranslations(collection.pendingTranslations); }
    }).catch((caught) => {
      if (current && readSession() === token) setError(caught instanceof Error ? caught.message : "Expressions couldn’t be loaded.");
    });
    return () => { current = false; };
  }, [token, attempt]);

  useLayoutEffect(() => {
    if (!refocus || editing) return;
    const editButton = list.current?.querySelector<HTMLElement>(`[data-expression-id="${CSS.escape(refocus)}"] [data-edit="expression"]`);
    (editButton ?? addButton.current)?.focus();
    setRefocus(null);
  }, [refocus, editing, expressions]);

  const canUpdate = () => active.current && readSession() === token;
  const open = (id: string) => { onNotice(""); setRefused(null); setEditing(id); };
  const close = (id: string) => { setEditing(null); setRefocus((saved) => saved ?? id); };
  const replace = (saved: Expression) => {
    if (!canUpdate()) return;
    setExpressions((rows) => [...(rows ?? []).filter((row) => row.id !== saved.id), saved]
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id)));
  };
  async function save(input: ExpressionInput, previous: Expression | null) {
    const saved = await saveExpression(token, input, previous ?? undefined);
    if (canUpdate()) { replace(saved); setRefocus(saved.id); onNotice(saved.published ? "Expression saved." : "Draft saved."); }
  }
  async function remove(expression: Expression) {
    await deleteExpression(token, expression);
    if (canUpdate()) { setExpressions((rows) => rows?.filter((row) => row.id !== expression.id) ?? null); onNotice("Expression deleted."); }
  }
  async function change(id: string, action: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true; setBusy(true); setRefused(null); onNotice("");
    try { await action(); }
    catch (caught) { if (canUpdate()) setRefused({ id, text: caught instanceof Error ? caught.message : "The change couldn’t be saved. Please try again." }); }
    finally { pending.current = false; if (canUpdate()) setBusy(false); }
  }
  async function publish(item: Expression) {
    const saved = await publishExpression(token, item, item.published ? 0 : 1);
    if (canUpdate()) {
      forgetTranslations(item.id);
      replace(saved);
      onNotice(!saved.published ? "Moved back to draft." : openToStudents
        ? "Published. Your students can now pick this expression."
        : "Published. Your students will see it once expressions open to them.");
    }
  }
  async function move(index: number, direction: -1 | 1) {
    if (!expressions) return;
    const expected = expressions.map((row) => row.id);
    const ids = [...expected];
    [ids[index], ids[index + direction]] = [ids[index + direction], ids[index]];
    const rows = await reorderExpressions(token, ids, expected);
    if (canUpdate()) { setExpressions(rows); onNotice("Order saved."); }
  }
  const query = searchExpression(search.trim());
  const rows = expressions ?? [];
  const themes = [...new Set(rows.flatMap((row) => row.tags))].sort((a, b) => a.localeCompare(b, "pt"));
  // A filter may hide a reading card, but never unmount a card she is writing.
  const visible = rows.filter((row) => row.id === editing || ((!theme || (theme === "__unthemed" ? !row.tags.length : row.tags.includes(theme))) &&
    (!query || searchExpression([row.expression, row.meaningPt, row.meaningEn, row.literalEn, ...row.examples, row.notes, ...row.tags].join(" ")).includes(query))));
  const filtered = Boolean(query || theme);
  // Translations lead while any wait for her; with none, they follow her collection.
  const review = pendingTranslations === null ? null : <TranslationsReview initialPending={pendingTranslations} onNotice={onNotice} token={token} />;
  const problem = (text: string) => (
    <div className="teacher-inline-error" role="alert"><p>{text}</p><button className="button button--outline button--small" disabled={busy} onClick={() => setAttempt((value) => value + 1)} type="button">Reload collection</button></div>
  );

  return (
    <section className="teacher-expressions" aria-label="Expressions collection">
      <h2 className="visually-hidden">Expressions</h2>
      <div className="teacher-expressions__intro">
        <dl lang={LANGUAGE_CODE}>
          <dt>expressão idiomática <span>nome feminino</span></dt>
          <dd>Conjunto de palavras com um significado próprio, diferente do seu sentido literal.</dd>
        </dl>
        <div className="teacher-expressions__intro-actions">
          <button className="button button--blue button--small" ref={addButton} type="button" disabled={!expressions || busy || editing !== null}
            onClick={() => open("new")}>
            <Plus size={17} aria-hidden="true" />
            Add an expression
          </button>
          <Link className="button button--outline button--small" href="/idioms/">View page</Link>
        </div>
        {openToStudents === false ? <ul className="booking-payment-facts teacher-expressions__help"><li>Only you can see expressions for now.</li></ul> : null}
      </div>
      {pendingTranslations ? review : null}
      <div className="teacher-form teacher-expressions__filters">
        <label><span>Search</span><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="A phrase" /></label>
        <label><span>Theme</span><Choice
          label="Theme"
          onChange={setTheme}
          options={[["", "All themes"], ["__unthemed", "Without a theme"], ...themes.map((item) => [item, item] as const)]}
          value={theme}
        /></label>
        {filtered ? <button className="teacher-quiet" type="button" onClick={() => { setSearch(""); setTheme(""); }}>Clear filters</button> : null}
      </div>
      {error ? problem(error) : null}
      {!expressions && !error ? <p className="teacher-expressions__hint" role="status">Loading expressions…</p> : null}
      {expressions && !rows.length ? <p className="teacher-expressions__hint">Your collection is empty. Add your first expression.</p> : null}
      {rows.length > 0 && !visible.length ? <p className="teacher-expressions__hint" role="status">No expressions match those filters.</p> : null}
      <div className="teacher-expressions__list" ref={list}>
        {editing === "new" ? (
          <div className="teacher-expression is-editing" data-expression-id="new">
            <ExpressionEditor expression={null} onReveal={onReveal} onSave={(input) => save(input, null)} onDelete={async () => {}} onClose={() => close("new")} />
          </div>
        ) : null}
        {visible.map((item) => {
          const index = rows.findIndex((row) => row.id === item.id);
          if (editing === item.id) return (
            <div className="teacher-expression is-editing" data-expression-id={item.id} key={item.id}>
              <ExpressionEditor expression={item} onReveal={onReveal} onSave={(input) => save(input, item)} onDelete={() => remove(item)} onClose={() => close(item.id)} />
            </div>
          );
          return (
            <div className="teacher-expression" data-expression-id={item.id} key={item.id}>
              {item.published ? null : <span className="teacher-receipts__state teacher-expression__draft">Draft</span>}
              <ExpressionCard expression={item} actions={<>
                {/* Its place in the whole collection, so not while only some of it shows. */}
                {filtered ? null : <span className="teacher-expression__order">
                  <button className="teacher-icon-button" type="button" disabled={busy} hidden={index === 0} aria-label={`Move ${item.expression} up`} onClick={() => void change(item.id, () => move(index, -1))}><ArrowUp size={17} aria-hidden="true" /></button>
                  <button className="teacher-icon-button" type="button" disabled={busy} hidden={index === rows.length - 1} aria-label={`Move ${item.expression} down`} onClick={() => void change(item.id, () => move(index, 1))}><ArrowDown size={17} aria-hidden="true" /></button>
                </span>}
                <button className="teacher-quiet" type="button" disabled={busy} onClick={() => void change(item.id, () => publish(item))}>{item.published ? "Unpublish" : "Publish"}<span className="visually-hidden"> {item.expression}</span></button>
                <button className="teacher-quiet" data-edit="expression" type="button" disabled={busy || editing !== null} onClick={() => open(item.id)}>Edit</button>
              </>} />
              {refused?.id === item.id ? problem(refused.text) : null}
            </div>
          );
        })}
      </div>
      {pendingTranslations === 0 ? review : null}
      {rows.length ? <TeacherExpressionTryOut accountId={accountId} rows={rows} token={token} /> : null}
    </section>
  );
}
