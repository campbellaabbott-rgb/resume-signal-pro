/**
 * YOUR EMAIL ALERTS, IN THE ACCOUNT (accounts-tools round 4; audit M10, F5).
 *
 * An email-only job alert (job_alerts: made on /jobs, a field or company page,
 * /job-alerts, a posting or from Claude or ChatGPT, with only an address) was
 * invisible to the account that holds that address: the email card said "not
 * listed here", and the only way to stop one was the link in one of its mails.
 * The alerts under the account's PROVEN address are now listed here, each with
 * the filters it carries, and can be renamed, stopped (with Undo), and, once
 * 20261230130000 is applied, paused for a while and set to daily or weekly.
 *
 * Read by account-settings with the rest of the card (one call; never the
 * address, a token or a hash). Every change goes through account-settings
 * `job_alert`, which writes only an alert under the proven address. A refused
 * change puts the row back and says why; a failed read is said, never an
 * empty list. No change sends mail.
 *
 * A STOP WAITS FOR ITS UNDO (as a saved search's delete does): the row leaves
 * at once, the stop is sent after ALERT_UNDO_MS, or as the tab closes through
 * a keepalive POST (lib/leave-write).
 */
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Mail, Pencil, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { date as fmtDate, count as fmtCount } from "@/lib/format";
import { failureOf, failureText, withTimeout } from "@/lib/settings-call";
import { searchFilterChips } from "@/lib/saved-search-filters";
import { hiddenMeansLeaving, invokeOnLeave } from "@/lib/leave-write";
import { PauseChooser } from "./PauseChooser";

export type JobAlertRow = {
  id: string;
  label: string;
  params: Record<string, unknown>;
  state: "pending" | "confirmed";
  createdAt: string;
  confirmedAt: string | null;
  lastSentAt: string | null;
  pausedUntil: string | null;
  cadence: "daily" | "weekly";
};

/** account-settings lists at most this many (JOB_ALERTS_LISTED). */
export const ALERTS_LISTED = 50;
export const ALERT_UNDO_MS = 6000;
export const ALERT_LABEL_MAX = 120;

type Op =
  | { op: "pause"; days: number }
  | { op: "resume" }
  | { op: "cadence"; cadence: "daily" | "weekly" }
  | { op: "rename"; label: string }
  | { op: "stop" };

type Failure = { ok: false; status: number | null; code: string | null; error: unknown };
type Answer = { ok: true; alert: JobAlertRow | null } | Failure;

async function codeOf(error: unknown): Promise<{ status: number | null; code: string | null }> {
  const ctx = (error as { context?: Response } | null)?.context;
  const status = typeof ctx?.status === "number" ? ctx.status : null;
  try {
    const body = (await ctx?.clone().json()) as { code?: unknown } | undefined;
    return { status, code: typeof body?.code === "string" ? body.code : null };
  } catch {
    return { status, code: null };
  }
}

async function change(id: string, op: Op): Promise<Answer> {
  try {
    const { data, error } = await withTimeout(supabase.functions.invoke("account-settings", { body: { action: "job_alert", id, ...op } }));
    if (error || !data) return { ok: false, ...(await codeOf(error)), error };
    const alert = (data as { alert?: JobAlertRow }).alert ?? null;
    return { ok: true, alert };
  } catch (e) {
    return { ok: false, status: null, code: null, error: e };
  }
}

const isPaused = (a: JobAlertRow, now = Date.now()) => !!a.pausedUntil && Date.parse(a.pausedUntil) > now;

export function EmailAlertsList({ alerts, controls, failed, onRetry }: {
  alerts: JobAlertRow[] | null | undefined;
  controls: boolean;
  failed: boolean;
  onRetry?: () => void;
}) {
  const { t } = useTranslation();
  const [rows, setRows] = useState<JobAlertRow[]>(alerts ?? []);
  const [canControl, setCanControl] = useState(controls);
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [renameError, setRenameError] = useState<string | null>(null);
  const mounted = useRef(true);
  // Stops waiting out their Undo, each with the send that writes it now.
  const pendingStops = useRef(new Map<string, (leaving?: boolean) => void>());
  // Stops already sent: a read that started before one landed must not bring the row back.
  const stoppedIds = useRef(new Set<string>());

  // A new read of the card (Try again, a change elsewhere) is the truth, less what waits for its Undo.
  useEffect(() => { setRows((alerts ?? []).filter((a) => !pendingStops.current.has(a.id) && !stoppedIds.current.has(a.id))); }, [alerts]);
  useEffect(() => { setCanControl(controls); }, [controls]);
  useEffect(() => {
    mounted.current = true;
    const flush = () => { for (const send of [...pendingStops.current.values()]) send(true); };
    const onVis = () => { if (document.visibilityState === "hidden" && hiddenMeansLeaving()) flush(); };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      mounted.current = false;
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVis);
      // Leaving the page sends what is waiting.
      for (const send of [...pendingStops.current.values()]) send();
    };
  }, []);

  /** Puts focus on a row's control after the one that had it went away (rename closed, pause became Resume). */
  const focusIn = (id: string, selector: string) => requestAnimationFrame(() => {
    (document.querySelector(`[data-alert-row="${id}"] ${selector}`) as HTMLElement | null)?.focus();
  });
  const hold = (id: string, on: boolean) => setPending((prev) => { const n = new Set(prev); if (on) n.add(id); else n.delete(id); return n; });
  const patch = (id: string, v: Partial<JobAlertRow>) => setRows((prev) => prev.map((a) => (a.id === id ? { ...a, ...v } : a)));

  /** What a refused change says, and the row it leaves behind. */
  const refused = (a: JobAlertRow, r: Failure) => {
    if (r.status === 404) {
      setRows((prev) => prev.filter((x) => x.id !== a.id));
      toast.error(t("accountView.alertGone", "That alert is no longer on your address, so it is gone from this list."));
      return;
    }
    if (r.status === 409 && r.code === "not_ready") {
      setCanControl(false);
      toast.error(t("accountView.alertNotReady", "Pausing and the weekly rhythm aren't switched on yet. Nothing was changed."));
      return;
    }
    if (r.code === "address_unproven") {
      toast.error(t("accountView.alertUnproven", "This page can't check that the address is yours just now, so nothing was changed. Each alert's email has a one-click stop link."));
      return;
    }
    const kind = failureOf(r.error);
    toast.error(kind === "refused"
      ? t("accountView.alertChangeFailed", "Couldn't change that alert, so it is back as it was. Try again.")
      : failureText(t, kind, ""));
  };

  const apply = async (a: JobAlertRow, op: Op, optimistic: Partial<JobAlertRow>) => {
    if (pending.has(a.id)) return;
    hold(a.id, true);
    patch(a.id, optimistic);
    const r = await change(a.id, op);
    if (!mounted.current) return;
    hold(a.id, false);
    if (r.ok === true) { const row = (r as { alert: JobAlertRow | null }).alert; if (row) patch(a.id, row); return; }
    patch(a.id, a);
    refused(a, r as Failure);
  };

  const pause = (a: JobAlertRow, days: number) => {
    const done = apply(a, { op: "pause", days }, { pausedUntil: new Date(Date.now() + days * 86_400_000).toISOString() });
    focusIn(a.id, "[data-alert-resume]");
    return done;
  };
  const resume = (a: JobAlertRow) => apply(a, { op: "resume" }, { pausedUntil: null });
  const setCadence = (a: JobAlertRow, cadence: "daily" | "weekly") => apply(a, { op: "cadence", cadence }, { cadence });

  const startRename = (a: JobAlertRow) => { setRenaming(a.id); setDraft(a.label); setRenameError(null); };
  const cancelRename = () => {
    if (renaming) focusIn(renaming, "[data-alert-rename-open]");
    setRenaming(null); setRenameError(null);
  };
  const rename = async (a: JobAlertRow) => {
    const label = draft.replace(/\s+/g, " ").trim().slice(0, ALERT_LABEL_MAX);
    if (!label) { setRenameError(t("accountView.alertRenameEmpty", "Give the alert a name.")); return; }
    if (pending.has(a.id)) return; // Save waits (it is marked busy) until the row's last change answers
    cancelRename();
    if (label === a.label) return;
    await apply(a, { op: "rename", label }, { label });
  };

  const stop = (a: JobAlertRow) => {
    const at = rows.findIndex((x) => x.id === a.id);
    if (at < 0 || pendingStops.current.has(a.id)) return;
    setRows((prev) => prev.filter((x) => x.id !== a.id));
    const putBack = () => {
      if (!mounted.current) return;
      setRows((prev) => (prev.some((x) => x.id === a.id) ? prev : [...prev.slice(0, at), a, ...prev.slice(at)]));
    };
    let settled = false;
    let toastId: string | number | undefined;
    const settle = () => { settled = true; clearTimeout(timer); pendingStops.current.delete(a.id); };
    const send = async (leaving = false, early = true) => {
      if (settled) return;
      settle();
      stoppedIds.current.add(a.id);
      // Sent before its timer (leaving, unmounting): its Undo can do nothing now.
      if (early && toastId !== undefined) toast.dismiss(toastId);
      const onLeave = leaving ? invokeOnLeave("account-settings", { action: "job_alert", id: a.id, op: "stop" }) : null;
      if (onLeave) { if (!(await onLeave)) { stoppedIds.current.delete(a.id); putBack(); } return; }
      const r = await change(a.id, { op: "stop" });
      if (r.ok === true || (r as Failure).status === 404) return; // gone already is stopped
      stoppedIds.current.delete(a.id);
      putBack();
      toast.error(t("accountView.alertStopFailed", "Couldn't stop that alert. It is still on, and its email's own link also stops it."));
    };
    const timer = setTimeout(() => { void send(false, false); }, ALERT_UNDO_MS);
    pendingStops.current.set(a.id, (leaving) => { void send(leaving); });
    toastId = toast(t("accountView.alertStopped", "Stopped the email alert {{name}}.", { name: a.label }), {
      duration: ALERT_UNDO_MS,
      action: { label: t("accountView.undo", "Undo"), onClick: () => { if (settled) return; settle(); putBack(); } },
    });
  };

  const heading = (
    <h3 className="flex items-center gap-1.5 text-xs font-medium text-foreground mb-1.5">
      <Mail className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
      {t("accountView.alertsTitle", "Email alerts made with your address")}
    </h3>
  );

  if (failed) {
    return (
      <div className="mb-3 text-xs text-muted-foreground" role="alert" data-alerts-failed>
        {heading}
        <p>
          {t("accountView.alertsReadFailed", "We couldn't read your email alerts just now, so none is shown. Nothing was changed, and each alert's email has a one-click stop link.")}{" "}
          {onRetry && <button type="button" onClick={onRetry} className="text-primary hover:underline">{t("accountConnected.retry", "Try again")}</button>}
        </p>
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="mb-3 text-xs text-muted-foreground" data-alerts-empty>
        {heading}
        <p>{t("accountView.alertsNone", "No email alerts are on for your address. An alert you make on the job board while signed out, or from Claude or ChatGPT, shows here.")}</p>
      </div>
    );
  }

  return (
    <div className="mb-3" data-alerts-list>
      {heading}
      <ul className="space-y-1.5">
        {rows.map((a) => {
          const paused = isPaused(a);
          const busy = pending.has(a.id);
          return (
            <li key={a.id} className="border border-border/50 rounded-lg px-3 py-2" data-alert-row={a.id} data-alert-state={a.state}>
              <div className="flex flex-wrap items-center gap-2">
                {renaming === a.id ? (
                  <form className="flex-1 min-w-[10rem] flex flex-wrap items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); void rename(a); }} data-alert-rename={a.id}>
                    <input
                      autoFocus
                      value={draft}
                      maxLength={ALERT_LABEL_MAX}
                      onChange={(e) => { setDraft(e.target.value); setRenameError(null); }}
                      onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); cancelRename(); } }}
                      aria-label={t("accountView.alertRenameAria", "New name for the alert {{name}}", { name: a.label })}
                      aria-invalid={renameError ? true : undefined}
                      aria-describedby={renameError ? `alert-rename-error-${a.id}` : undefined}
                      className="flex-1 min-w-[8rem] text-sm rounded-md border border-border bg-background px-2 py-1 text-foreground coarse:text-base"
                    />
                    <button type="submit" aria-disabled={busy || undefined} className="min-h-8 px-2.5 rounded-md border border-primary/40 text-xs font-semibold text-primary hover:bg-primary/10 aria-disabled:opacity-60">
                      {t("accountView.ssRenameSave", "Save name")}
                    </button>
                    <button type="button" onClick={cancelRename} className="min-h-8 px-2.5 rounded-md border border-border text-xs text-muted-foreground hover:text-foreground">
                      {t("accountView.ssRenameCancel", "Cancel")}
                    </button>
                    {renameError && <p id={`alert-rename-error-${a.id}`} role="alert" className="basis-full text-[11px] text-destructive">{renameError}</p>}
                  </form>
                ) : (
                  <span className="flex-1 min-w-[10rem] text-sm font-medium text-foreground truncate" data-alert-label>{a.label}</span>
                )}
                {a.state === "pending" ? (
                  <span className="shrink-0 text-[11px] text-muted-foreground" data-alert-pending>
                    {t("accountView.alertPending", "Waiting for you to confirm it from the email we sent")}
                  </span>
                ) : canControl ? (
                  <select
                    value={a.cadence}
                    aria-disabled={busy || undefined}
                    onChange={(e) => { if (!busy) void setCadence(a, e.target.value === "weekly" ? "weekly" : "daily"); }}
                    aria-label={t("accountView.alertCadenceAria", "How often the alert {{name}} emails you", { name: a.label })}
                    className="shrink-0 min-h-8 text-[11px] rounded-md border border-border bg-background px-1.5 py-1 text-muted-foreground coarse:text-base"
                    data-alert-cadence
                  >
                    <option value="daily">{t("accountView.alertDaily", "daily, when new roles match")}</option>
                    <option value="weekly">{t("accountView.alertWeekly", "weekly, when new roles match")}</option>
                  </select>
                ) : null}
                {renaming !== a.id && (
                  <button type="button" onClick={() => startRename(a)} disabled={busy} aria-label={t("accountView.alertRenameOpen", "Rename the alert {{name}}", { name: a.label })} className="shrink-0 inline-flex min-h-8 min-w-8 items-center justify-center text-muted-foreground/60 hover:text-foreground" data-alert-rename-open>
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
                <button type="button" onClick={() => stop(a)} disabled={busy} aria-label={t("accountView.alertStopAria", "Stop the alert {{name}}", { name: a.label })} className="shrink-0 inline-flex min-h-8 min-w-8 items-center justify-center text-muted-foreground/50 hover:text-destructive" data-alert-stop>
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
              <ul className="mt-1.5 flex flex-wrap gap-1" aria-label={t("accountView.ssFiltersAria", "Filters of {{name}}", { name: a.label })} data-alert-filters>
                {searchFilterChips(a.params, t).map((c) => (
                  <li key={c.key} className="text-[11px] rounded-full border border-border/60 bg-secondary/30 px-2 py-0.5 text-muted-foreground" data-alert-filter={c.key}>{c.text}</li>
                ))}
              </ul>
              {a.state === "confirmed" && (
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                  <span data-alert-last>
                    {a.lastSentAt
                      ? t("accountView.alertLastSent", "Last emailed {{date}}", { date: fmtDate(a.lastSentAt) })
                      : t("accountView.alertNotSentYet", "Not emailed yet: it writes on a day new roles match")}
                  </span>
                  {canControl && (paused ? (
                    <>
                      <span className="text-warning" data-alert-paused>{t("accountView.ssPausedUntil", "Email paused until {{date}}", { date: fmtDate(a.pausedUntil!) })}</span>
                      <button type="button" disabled={busy} onClick={() => void resume(a)} aria-label={t("accountView.alertResumeAria", "Resume the alert {{name}}", { name: a.label })} className="min-h-8 px-2.5 rounded-md border border-border font-semibold text-foreground hover:bg-secondary/40" data-alert-resume>
                        {t("accountView.ssResume", "Resume now")}
                      </button>
                    </>
                  ) : (
                    <PauseChooser
                      name={a.label}
                      busy={busy}
                      onPause={(d) => void pause(a, d)}
                      buttonAria={t("accountView.alertPauseAria", "Pause email for the alert {{name}}", { name: a.label })}
                      data="alert"
                    />
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {rows.length >= ALERTS_LISTED && (
        <p className="text-[11px] text-muted-foreground mt-1.5" role="status" data-alerts-capped>
          {t("accountView.alertsCapped", "These are your {{n}} newest alerts. Each older one's email has its own stop link.", { n: fmtCount(ALERTS_LISTED) })}
        </p>
      )}
    </div>
  );
}
