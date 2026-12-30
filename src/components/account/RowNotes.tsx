/**
 * PRIVATE NOTES ON A TRACKER ROW (account round 9, U10).
 *
 * Who the recruiter was, what was said, the next step: one box per row,
 * kept in user_applications.notes (migration 20261225100000, at most 2,000
 * characters, readable only by the row's owner). It saves itself a moment
 * after the typing stops and when the box loses focus, and says "Saving…",
 * "Saved" or "Couldn't save" beside it.
 *
 * BEFORE THE MIGRATION IS APPLIED. The tracker reads rows with select("*"),
 * so a row without a notes key means the column is not there: the box is not
 * shown and nothing is written (`available`). A write the server refuses for a
 * missing column hides the box too, quietly; any other refusal says so.
 *
 * NOTES WHOSE SAVE FAILED ARE NOT LOST (accounts-tools round 3, M6). The tab
 * flush ran only while a save was waiting; after a refused save nothing was
 * waiting, so a closed tab or a reload dropped the text. Now:
 *   - leaving (unmount, pagehide, the page hidden) saves whenever the box
 *     holds text the server has not got, not only while a save is waiting;
 *   - the unsaved text is kept in this tab's session storage under the row,
 *     and put back (and saved) when the box comes back after a reload;
 *     session storage goes with the tab, so a shared computer keeps no
 *     private notes once it is closed; a saved box keeps no copy at all;
 *   - while text is unsaved, closing the tab asks first (beforeunload).
 *
 * REVIEW OF ROUND 3.
 *   - A save sent as the tab closes or is put away goes as a keepalive fetch
 *     (lib/leave-write), started inside the event: through supabase-js it
 *     waited for the session and a desktop tab close cancelled it.
 *   - The tab's copy remembers the saved text it was typed over. When the
 *     row's saved notes are no longer that text (changed on another device
 *     since), the newer saved notes are kept on screen and nothing is saved
 *     over them: the box says so and offers to put this tab's text back.
 *   - Once the column is found missing the box is gone, and so is the leave
 *     prompt and the tab's copy (nothing could ever be saved).
 */
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { supabase } from "@/integrations/supabase/client";
import { count as fmtCount } from "@/lib/format";
import { writeOnLeave } from "@/lib/leave-write";

/** The column's own CHECK bound (20261225100000). */
export const NOTES_MAX = 2000;
/** How long the box waits after the last keystroke before it saves. */
export const NOTES_DEBOUNCE_MS = 900;

/** The tab's copy of a row's unsaved notes (session storage: gone with the tab). */
// The prefix is in AuthContext's PERSONAL_SESSION_PREFIXES: a sign-out removes these (a shared computer's next person).
export const notesDraftKey = (appId: string) => `rb:row-notes-draft:${appId}`;
/** The tab's copy: the unsaved text and the saved text it was typed over (`base`; null in an older copy). */
type Draft = { text: string; base: string | null };
const readDraft = (appId: string): Draft | null => {
  let raw: string | null = null;
  try { raw = sessionStorage.getItem(notesDraftKey(appId)); } catch { return null; }
  if (raw === null) return null;
  try {
    const o = JSON.parse(raw) as { t?: unknown; b?: unknown };
    if (o && typeof o === "object" && typeof o.t === "string") return { text: o.t, base: typeof o.b === "string" ? o.b : null };
  } catch { /* an older copy: the text alone */ }
  return { text: raw, base: null };
};
const writeDraft = (appId: string, text: string | null, base = "") => {
  try {
    if (text === null) sessionStorage.removeItem(notesDraftKey(appId));
    else sessionStorage.setItem(notesDraftKey(appId), JSON.stringify({ t: text.slice(0, NOTES_MAX), b: base }));
  } catch { /* storage blocked: the beforeunload ask still holds */ }
};

/** True when a tracker row read with select("*") carries the notes column. */
export const hasNotesColumn = (row: object): boolean => Object.prototype.hasOwnProperty.call(row, "notes");

/** PostgREST's "no such column" answers: 42703 from Postgres, PGRST204 from the schema cache. */
const isMissingColumn = (e: unknown) => {
  const o = (e ?? {}) as { code?: string; message?: string };
  return o.code === "42703" || o.code === "PGRST204" || /column .*notes/i.test(o.message ?? "");
};

type State = "idle" | "saving" | "saved" | "failed";

export function RowNotes({ appId, company, initial, onSaved }: {
  appId: string;
  company: string;
  initial: string | null;
  /** The page keeps the saved text on its own copy of the row, so a re-render never puts the old text back. */
  onSaved?: (id: string, notes: string | null) => void;
}) {
  const { t, i18n } = useTranslation();
  // A draft this tab kept after a failed save, put back over what the server
  // holds, unless the saved notes changed since it was typed (then `newer`).
  const [mount] = useState(() => {
    const draft = readDraft(appId);
    const server = initial ?? "";
    if (draft === null || draft.text === server) return { text: server, newer: null as string | null };
    if (draft.base === null || draft.base === server) return { text: draft.text, newer: null };
    return { text: server, newer: draft.text };
  });
  const [text, setText] = useState(mount.text);
  // This tab's unsaved text, held back because the saved notes are newer.
  const [heldDraft, setHeldDraft] = useState<string | null>(mount.newer);
  const [state, setState] = useState<State>("idle");
  const [gone, setGone] = useState(false);
  const goneRef = useRef(false);
  const saved = useRef(initial ?? "");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(text);
  latest.current = text;

  const save = async (leaving = false) => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (goneRef.current) return;
    const value = latest.current.slice(0, NOTES_MAX);
    if (value === saved.current) return;
    setState("saving");
    const v = value.trim() ? value : null;
    try {
      // Leaving: on the wire before the event returns (keepalive), else through the client.
      const onLeave = leaving ? writeOnLeave("user_applications", appId, "PATCH", { notes: v }) : null;
      const res = onLeave ? await onLeave : await (supabase as unknown as { from: (t: string) => any }).from("user_applications")
        .update({ notes: v }).eq("id", appId).select("id");
      if (res?.error && isMissingColumn(res.error)) { goneRef.current = true; writeDraft(appId, null); setGone(true); return; }
      if (res?.error || (Array.isArray(res?.data) && res.data.length === 0)) { setState("failed"); return; }
      saved.current = value;
      if (latest.current.slice(0, NOTES_MAX) === value) writeDraft(appId, null);
      onSaved?.(appId, v);
      // Typed again while this save ran: the next save is already waiting.
      setState(latest.current === value ? "saved" : "saving");
    } catch {
      setState("failed");
    }
  };

  /** The box holds text the server has not got (a save waiting, running or refused). */
  const unsaved = () => !goneRef.current && latest.current.slice(0, NOTES_MAX) !== saved.current;
  // A pending or failed save still goes out when the row unmounts (a reload or another view).
  useEffect(() => () => { if (timer.current || unsaved()) { if (timer.current) clearTimeout(timer.current); void save(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // A draft put back after a reload is saved at once.
  useEffect(() => { if (unsaved()) void save(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // ...and when the tab is closed or put away within the wait (r9 #15): a phone
  // that switches app fires visibilitychange, a closing tab pagehide.
  const saveRef = useRef(save);
  saveRef.current = save;
  const unsavedRef = useRef(unsaved);
  unsavedRef.current = unsaved;
  useEffect(() => {
    const flush = () => { if (timer.current || unsavedRef.current()) void saveRef.current(true); };
    const onVis = () => { if (document.visibilityState === "hidden") flush(); };
    // Closing the tab with notes the server has not got asks first.
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!unsavedRef.current()) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  if (gone) return null;
  const id = `row-notes-${appId}`;
  const near = text.length >= NOTES_MAX - 200;
  return (
    <div className="pt-1" data-testid="row-notes">
      <label htmlFor={id} className="block text-[11px] font-medium text-muted-foreground">
        {t("accountView.notesLabel", "Your notes (only you see these)")}
      </label>
      <textarea
        id={id}
        value={text}
        maxLength={NOTES_MAX}
        rows={text ? 3 : 2}
        placeholder={t("accountView.notesPlaceholder", "Recruiter's name, what was said, the next step…")}
        aria-describedby={`${id}-state`}
        onChange={(e) => {
          setText(e.target.value);
          writeDraft(appId, e.target.value, saved.current);
          setState("idle");
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => { timer.current = null; void save(); }, NOTES_DEBOUNCE_MS);
        }}
        onBlur={() => void save()}
        className="mt-0.5 w-full rounded-md border border-border bg-background p-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 coarse:text-base"
        data-notes-for={company}
      />
      {heldDraft !== null && (
        <p className="flex flex-wrap items-center gap-x-2 text-[11px] text-muted-foreground" role="status" data-notes-newer>
          {t("accountView.notesNewerSaved", "These notes changed since this tab kept your unsaved text. The saved notes are shown.")}{" "}
          <button type="button" className="font-semibold underline" data-notes-put-back
            onClick={() => { const d = heldDraft; setHeldDraft(null); setText(d); latest.current = d; writeDraft(appId, d, saved.current); void save(); }}>
            {t("accountView.notesPutBack", "Use this tab's text")}
          </button>
          <button type="button" className="underline" data-notes-keep-saved
            onClick={() => { setHeldDraft(null); writeDraft(appId, null); }}>
            {t("accountView.notesKeepSaved", "Keep the saved notes")}
          </button>
        </p>
      )}
      <p id={`${id}-state`} className="flex flex-wrap items-center gap-x-2 text-[11px] text-muted-foreground" aria-live="polite">
        {state === "saving" && <span data-notes-state="saving">{t("accountView.notesSaving", "Saving…")}</span>}
        {state === "saved" && <span className="text-success" data-notes-state="saved">{t("accountView.notesSaved", "Saved")}</span>}
        {state === "failed" && (
          <span className="text-destructive" data-notes-state="failed">
            {t("accountView.notesFailed", "Couldn't save your notes.")}{" "}
            <button type="button" onClick={() => void save()} className="font-semibold underline">{t("accountView.notesRetry", "Try again")}</button>
          </span>
        )}
        {near && <span>{t("accountView.notesCount", "{{n}} of {{max}} characters", { n: fmtCount(text.length, { lng: i18n.language }), max: fmtCount(NOTES_MAX, { lng: i18n.language }) })}</span>}
      </p>
    </div>
  );
}
