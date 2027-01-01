// The owner's self-post review queue (/admin/self-posts; self-post R7, design
// ~/.config/resumebooster/self-post-1231/design.md §5). The owner approves or
// rejects what the automatic checks flagged, handles reports, removes posts,
// holds or bans employers, suspends posters, keeps the live rules and reads
// the audit trail.
//
// Same access model as /admin/claims: AdminAuthGate keeps the owner's key for
// this browser session and every call sends it as x-admin-key; the self-post
// function checks it (lock-out, then a constant-time match) before it reads a
// row. Rendered inside OwnerOnly (noindex), disallowed in robots.txt, never in
// the sitemap. EN-only like the other internal dashboards.
//
// Nothing here approves on its own: a post goes live only when the owner
// presses Approve on the revision shown, and the server refuses a decision
// on a revision that changed since it was loaded.
//
// Everything a poster wrote is shown as text (React escapes it) and never as
// a link: an apply URL the checks flagged may be a phishing page.

import { useCallback, useEffect, useMemo, useState } from "react";
import { ClipboardCheck, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { SEO } from "@/components/seo/SEO";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { AdminAuthGate } from "@/components/dashboard/AdminAuthGate";
import { Button } from "@/components/ui/button";
import { REASON_LABELS, RULE_LABELS } from "@/components/self-post/labels";
import { DECISION_REASONS, type DecisionReason, adminFailure, selfPostAdmin } from "@/lib/self-post/admin-api";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

const TABS = [
  { key: "waiting", label: "Waiting" },
  { key: "reported", label: "Reported" },
  { key: "live", label: "Live" },
  { key: "people", label: "Employers & posters" },
  { key: "rules", label: "Rules" },
  { key: "audit", label: "Audit" },
] as const;
type Tab = (typeof TABS)[number]["key"];

// The owner's queue reads one clock and one number format, never the browser's:
// the UTC minute, as every other owner dashboard prints it.
const when = (iso: unknown) => {
  if (typeof iso !== "string" || !iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`;
};
const ageHours = (iso: unknown) => (typeof iso === "string" ? Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 3_600_000)) : null);

/** Text with every evidence match marked, as text nodes only (no HTML from the poster ever reaches the DOM as markup). */
export function Highlighted({ text, marks }: { text: string; marks: string[] }) {
  const parts = useMemo(() => {
    const wanted = [...new Set(marks.map((m) => m.trim()).filter((m) => m.length >= 2))].sort((a, b) => b.length - a.length);
    if (!wanted.length || !text) return [{ t: text, hit: false }];
    const lower = text.toLowerCase();
    const out: Array<{ t: string; hit: boolean }> = [];
    let i = 0;
    while (i < text.length) {
      let best = -1, len = 0;
      for (const w of wanted) {
        const at = lower.indexOf(w.toLowerCase(), i);
        if (at !== -1 && (best === -1 || at < best)) { best = at; len = w.length; }
      }
      if (best === -1) { out.push({ t: text.slice(i), hit: false }); break; }
      if (best > i) out.push({ t: text.slice(i, best), hit: false });
      out.push({ t: text.slice(best, best + len), hit: true });
      i = best + len;
    }
    return out;
  }, [text, marks]);
  return (
    <>
      {parts.map((p, k) => (p.hit ? <mark key={k} className="bg-warning/30 text-foreground rounded-sm px-0.5">{p.t}</mark> : <span key={k}>{p.t}</span>))}
    </>
  );
}

function ReasonSelect({ value, onChange, id }: { value: DecisionReason | ""; onChange: (v: DecisionReason | "") => void; id: string }) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value as DecisionReason | "")} className="rounded-md border border-border bg-background px-2 py-1.5 text-sm">
      <option value="">Reason…</option>
      {DECISION_REASONS.map((r) => <option key={r} value={r}>{REASON_LABELS[r] ?? r}</option>)}
    </select>
  );
}

function payText(p: Row | null | undefined): string {
  if (!p) return "no pay stated";
  const per = p.period === "fixed" ? "fixed" : `per ${p.period}`;
  return `${p.currency} ${Number(p.min).toLocaleString("en-US")}–${Number(p.max).toLocaleString("en-US")} ${per}`;
}

function placeText(f: Row): string {
  if (f.workMode === "remote") return `Remote${Array.isArray(f.remoteCountries) && f.remoteCountries.length ? ` — ${f.remoteCountries.join(", ")}` : ""}`;
  return [f.city, f.regionCode, f.country].filter(Boolean).join(", ") + (f.workMode === "hybrid" ? " (hybrid)" : "");
}

/** The post as a seeker would read it: title, who, where, pay, the description with flagged phrases marked, how to apply (as text). */
function Preview({ rev, item }: { rev: Row; item: Row }) {
  const f = rev.fields ?? {};
  const marks = (rev.checks ?? []).filter((c: Row) => c.outcome !== "pass").flatMap((c: Row) => (c.evidence ?? []).map((e: Row) => String(e.match ?? ""))).filter(Boolean);
  const who = item.employer?.displayName ?? item.poster?.individual?.name ?? "—";
  const label = item.post.posterKind === "agency" ? "recruiting agency" : item.post.posterKind === "individual" ? "Individual" : item.post.domain ? `✓ ${item.post.domain}` : "";
  return (
    <div className="rounded-lg border border-border bg-background p-3 text-sm space-y-1.5">
      <p className="font-semibold text-base"><Highlighted text={String(f.title ?? "")} marks={marks} /></p>
      <p className="text-muted-foreground">Posted on Resume Booster by {who} · {label}</p>
      <p>{placeText(f)} · {String(f.employmentType ?? f.project?.workType ?? "").replace(/_/g, " ")} · {payText(rev.pay)}{f.pay?.note ? ` · ${f.pay.note}` : ""}</p>
      <div className="whitespace-pre-wrap break-words max-h-80 overflow-auto"><Highlighted text={String(f.description ?? "")} marks={marks} /></div>
      <p className="text-muted-foreground break-all">
        Apply: {f.apply?.url ? <>URL <code>{String(f.apply.url)}</code> → final host <code>{rev.applyFinalHost ?? "unknown"}</code></> : f.apply?.email ? <>email <code>{String(f.apply.email)}</code></> : "—"}
      </p>
      {rev.plainTextLinks?.length ? <p className="text-muted-foreground break-all">Links shown as plain text: {rev.plainTextLinks.join(", ")}</p> : null}
    </div>
  );
}

function Flags({ rev }: { rev: Row }) {
  const hits = (rev.checks ?? []).filter((c: Row) => c.outcome !== "pass");
  if (!hits.length) return <p className="text-sm text-muted-foreground">No rule flagged this revision.</p>;
  return (
    <ul className="space-y-1 text-sm">
      {hits.map((c: Row, i: number) => (
        <li key={`${c.rule}-${i}`}>
          <span className={`font-mono font-semibold ${c.outcome === "refuse" ? "text-destructive" : "text-warning"}`}>{c.rule}</span>{" "}
          <span className="text-muted-foreground">{c.outcome}{c.reviewRequested ? " (poster asked for a review)" : ""} · {RULE_LABELS[c.rule] ?? ""}</span>
          <ul className="ml-4 list-disc">
            {(c.evidence ?? []).slice(0, 6).map((e: Row, j: number) => <li key={j} className="break-words">{String(e.detail ?? "")}{e.match ? <> — “{String(e.match)}”</> : null}</li>)}
          </ul>
        </li>
      ))}
    </ul>
  );
}

function Cards({ item }: { item: Row }) {
  const e = item.employer, p = item.poster;
  return (
    <div className="grid gap-3 md:grid-cols-2 text-sm">
      {e ? (
        <div className="rounded-lg border border-border p-3 space-y-0.5">
          <p className="font-semibold">Employer</p>
          <p>{e.displayName} · <code>{e.domain}</code> · {e.status}</p>
          {e.proposedDisplayName ? <p>Proposed name: {e.proposedDisplayName}</p> : null}
          <p>Agency: {e.isAgency ? "yes" : "no"} ({e.agencyBasis})</p>
          <p>Domain registered: {e.rdapCreated ?? "unknown"} · MX: {e.mxOk === null ? "unknown" : e.mxOk ? "yes" : "no"}</p>
          <p>Carried boards: {(e.carriedTokens ?? []).join(", ") || "none"}</p>
          <p>Posts at this domain: {Object.entries(e.posts ?? {}).map(([k, v]) => `${k} ${v}`).join(", ")} · posters {e.posters}</p>
        </div>
      ) : null}
      <div className="rounded-lg border border-border p-3 space-y-0.5">
        <p className="font-semibold">Poster</p>
        <p className="break-all">Account <code>{p.userId}</code> · {p.status ?? "no poster row"}{p.anonymised ? " · account deleted" : ""}</p>
        {p.accountEmail ? <p>Account email: {p.accountEmail}</p> : null}
        {p.workEmail ? <p>Work email: {p.workEmail} · {p.claimStatus} {p.verifiedBy ? `by ${p.verifiedBy}` : ""} {when(p.verifiedAt)}</p> : null}
        {p.individual ? <p>Individual: {p.individual.name} · <code>{p.individual.token}</code>{p.individual.profileUrl ? <> · profile <code>{p.individual.profileUrl}</code></> : null}</p> : null}
        <p>Poster since: {when(p.since)} · terms {p.termsVersion ?? "—"}</p>
        <p>Posts by this account: {Object.entries(p.posts ?? {}).map(([k, v]) => `${k} ${v}`).join(", ")}</p>
        {p.suspendedReason ? <p>Suspended: {p.suspendedReason}</p> : null}
      </div>
    </div>
  );
}

function Diff({ item }: { item: Row }) {
  if (!item.live || !item.pending || !item.diff?.length) return null;
  const show = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v ?? null));
  return (
    <div className="rounded-lg border border-border p-3 text-sm">
      <p className="font-semibold mb-1">What this edit changes</p>
      <ul className="space-y-1">
        {item.diff.map((k: string) => (
          <li key={k} className="break-words">
            <span className="font-mono">{k}</span>: <span className="text-muted-foreground line-through">{show(k === "pay" ? item.live.pay : item.live.fields?.[k]).slice(0, 400)}</span>{" → "}
            <span>{show(k === "pay" ? item.pending.pay : item.pending.fields?.[k]).slice(0, 400)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function useAct(onDone: () => void) {
  const [busy, setBusy] = useState<string | null>(null);
  const act = useCallback(async (key: string, action: Parameters<typeof selfPostAdmin>[0], body: Row, ok: string) => {
    if (busy) return null;
    setBusy(key);
    try {
      const r = await selfPostAdmin(action, body);
      if (!r.ok) { toast.error(adminFailure(r)); return null; }
      toast.success(ok);
      onDone();
      return r.data;
    } finally {
      setBusy(null);
    }
  }, [busy, onDone]);
  return { busy, act };
}

function WaitingItem({ item, onDone }: { item: Row; onDone: () => void }) {
  const [reason, setReason] = useState<DecisionReason | "">("");
  const [note, setNote] = useState("");
  const [then, setThen] = useState<"" | "suspend_poster" | "ban_domain">("");
  const { busy, act } = useAct(onDone);
  const rev = item.pending;
  const id = item.post.id;
  const decide = (decision: "approve" | "reject") => {
    if (decision === "reject" && !reason) { toast.error("Pick a reason first: the poster is told it."); return; }
    if (decision === "approve" && !window.confirm(`Approve "${item.post.title}"? It goes live on the board.`)) return;
    if (then === "ban_domain" && !window.confirm(`Also ban ${item.post.domain}? Every live post of the domain is removed.`)) return;
    void act(`${decision}:${id}`, "admin-decide", { postId: id, rev: rev.rev, decision, ...(reason ? { reason } : {}), ...(note.trim() ? { note: note.trim() } : {}), ...(decision === "reject" && then ? { then } : {}) },
      decision === "approve" ? "Approved: it is live and the poster was mailed." : "Rejected: the poster was mailed the reason.");
  };
  return (
    <article className="rounded-xl border border-border bg-card p-4 space-y-3" data-testid="waiting-item">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">{item.post.title || "(no title)"}</h2>
        <p className="text-xs text-muted-foreground">
          {item.post.kind} · {item.post.posterKind} · {item.post.pendingKind} · rev {rev.rev} · waiting {ageHours(item.waitingSince) ?? "?"} h · status {item.post.status}
        </p>
      </header>
      <Preview rev={rev} item={item} />
      <Diff item={item} />
      <div>
        <p className="font-semibold text-sm mb-1">Why it is here</p>
        <Flags rev={rev} />
        {rev.reviewRequest || rev.reviewNote ? <p className="text-sm mt-1">The poster asked for a review{rev.reviewNote ? <>: “{String(rev.reviewNote)}”</> : "."}</p> : null}
      </div>
      <Cards item={item} />
      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
        <Button size="sm" disabled={!!busy} onClick={() => decide("approve")}>{busy === `approve:${id}` ? <Loader2 className="w-4 h-4 animate-spin" /> : null}Approve</Button>
        <ReasonSelect id={`reason-${id}`} value={reason} onChange={setReason} />
        <input aria-label="Note for the poster (optional)" placeholder="Note for the poster (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500}
          className="min-w-[14rem] flex-1 rounded-md border border-border bg-background px-2 py-1.5 text-sm" />
        <select aria-label="Also" value={then} onChange={(e) => setThen(e.target.value as typeof then)} className="rounded-md border border-border bg-background px-2 py-1.5 text-sm">
          <option value="">Reject only</option>
          <option value="suspend_poster">Reject & suspend poster</option>
          {item.post.domain ? <option value="ban_domain">Reject & ban domain</option> : null}
        </select>
        <Button size="sm" variant="destructive" disabled={!!busy} onClick={() => decide("reject")}>{busy === `reject:${id}` ? <Loader2 className="w-4 h-4 animate-spin" /> : null}Reject</Button>
      </div>
    </article>
  );
}

function ReportedItem({ item, onDone }: { item: Row; onDone: () => void }) {
  const [reason, setReason] = useState<DecisionReason | "">("");
  const [note, setNote] = useState("");
  const [suspendPoster, setSuspendPoster] = useState(false);
  const { busy, act } = useAct(onDone);
  const rev = item.live ?? item.pending;
  const id = item.post.id;
  return (
    <article className="rounded-xl border border-border bg-card p-4 space-y-3" data-testid="reported-item">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">{item.post.title || "(no title)"}</h2>
        <p className="text-xs text-muted-foreground">{item.post.kind} · {item.post.status} · {item.reports.filter((r: Row) => r.status === "open").length} open report(s)</p>
      </header>
      <ul className="text-sm space-y-1">
        {item.reports.map((r: Row) => (
          <li key={r.id}>{r.status} · <b>{r.reason}</b> · {when(r.createdAt)} · {r.signedIn ? "signed in" : "anonymous"}{r.emailProven ? " · email proven" : ""}{r.details ? <> — {String(r.details)}</> : null}</li>
        ))}
        {!item.reports.length ? <li className="text-muted-foreground">No report: suspended by the owner or by a re-check.</li> : null}
      </ul>
      {rev ? <Preview rev={rev} item={item} /> : null}
      <Cards item={item} />
      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
        <Button size="sm" variant="outline" disabled={!!busy} onClick={() => void act(`dismiss:${id}`, "admin-report", { postId: id, verdict: "dismiss", ...(note.trim() ? { note: note.trim() } : {}) }, item.post.status === "suspended" ? "Dismissed: the post is back (or expired)." : "Reports dismissed.")}>Dismiss</Button>
        <ReasonSelect id={`ureason-${id}`} value={reason} onChange={setReason} />
        <input aria-label="Note for the poster (optional)" placeholder="Note for the poster (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500}
          className="min-w-[14rem] flex-1 rounded-md border border-border bg-background px-2 py-1.5 text-sm" />
        <label className="text-sm flex items-center gap-1"><input type="checkbox" checked={suspendPoster} onChange={(e) => setSuspendPoster(e.target.checked)} /> and suspend poster</label>
        <Button size="sm" variant="destructive" disabled={!!busy} onClick={() => {
          if (!reason) { toast.error("Pick a reason first: the poster is told it."); return; }
          void act(`uphold:${id}`, "admin-report", { postId: id, verdict: "uphold", reason, ...(note.trim() ? { note: note.trim() } : {}), suspendPoster }, "Upheld: the post is removed and the poster mailed.");
        }}>Uphold (remove)</Button>
      </div>
    </article>
  );
}

function LiveItem({ item, onDone }: { item: Row; onDone: () => void }) {
  const [reason, setReason] = useState<DecisionReason | "">("");
  const [note, setNote] = useState("");
  const { busy, act } = useAct(onDone);
  const id = item.post.id;
  return (
    <li className="rounded-lg border border-border bg-card p-3 text-sm flex flex-wrap items-center gap-2" data-testid="live-item">
      <span className="font-medium">{item.post.title}</span>
      <span className="text-muted-foreground">{item.employer?.displayName ?? item.poster?.individual?.name} · {item.post.domain ?? "individual"} · {item.post.kind} · until {when(item.post.expiresAt)}</span>
      {item.post.publicPath ? <a className="text-primary underline" href={item.post.publicPath} target="_blank" rel="noopener noreferrer">view</a> : null}
      <span className="flex-1" />
      <ReasonSelect id={`rreason-${id}`} value={reason} onChange={setReason} />
      <input aria-label="Note (optional)" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} className="rounded-md border border-border bg-background px-2 py-1 text-sm" />
      <Button size="sm" variant="destructive" disabled={!!busy} onClick={() => {
        if (!reason) { toast.error("Pick a reason first: the poster is told it."); return; }
        if (!window.confirm(`Remove "${item.post.title}" from the board?`)) return;
        void act(`remove:${id}`, "admin-remove", { postId: id, reason, ...(note.trim() ? { note: note.trim() } : {}) }, "Removed; the poster was mailed the reason.");
      }}>Remove</Button>
    </li>
  );
}

function People({ data, onDone }: { data: Row; onDone: () => void }) {
  const { busy, act } = useAct(onDone);
  const [banReason, setBanReason] = useState<DecisionReason | "">("");
  return (
    <div className="space-y-6">
      <section>
        <h2 className="font-semibold mb-2">Employers</h2>
        <div className="flex items-center gap-2 mb-2 text-sm">Ban reason: <ReasonSelect id="ban-reason" value={banReason} onChange={setBanReason} /></div>
        <ul className="space-y-2">
          {(data.employers ?? []).map((e: Row) => (
            <li key={e.domain} className="rounded-lg border border-border bg-card p-3 text-sm space-y-1">
              <p><b>{e.displayName}</b> · <code>{e.domain}</code> · {e.status}{e.bannedReason ? ` (${e.bannedReason})` : ""} · agency {e.isAgency ? "yes" : "no"} ({e.agencyBasis}) · posts {Object.entries(e.posts ?? {}).map(([k, v]) => `${k} ${v}`).join(", ")}</p>
              <p className="text-muted-foreground">{(e.posters ?? []).map((p: Row) => `${p.workEmail} (${p.status})`).join(" · ") || "no posters"}</p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" disabled={!!busy || e.status === "banned"} onClick={() => void act(`ag:${e.domain}`, "admin-employer", { domain: e.domain, isAgency: !e.isAgency }, "Agency label changed.")}>{e.isAgency ? "Not an agency" : "Mark agency"}</Button>
                <Button size="sm" variant="outline" disabled={!!busy || e.status === "banned"} onClick={() => {
                  const name = window.prompt("Display name", e.proposedDisplayName ?? e.displayName);
                  if (name && name.trim()) void act(`nm:${e.domain}`, "admin-employer", { domain: e.domain, displayName: name.trim() }, "Display name saved.");
                }}>Edit name</Button>
                <Button size="sm" variant="outline" disabled={!!busy || e.status === "banned"} onClick={() => void act(`hold:${e.domain}`, "admin-employer", { domain: e.domain, status: e.status === "held" ? "active" : "held" }, e.status === "held" ? "Released." : "Held: every new post is reviewed.")}>{e.status === "held" ? "Release" : "Hold"}</Button>
                {e.status === "banned"
                  ? <Button size="sm" variant="outline" disabled={!!busy} onClick={() => void act(`unban:${e.domain}`, "admin-ban", { domain: e.domain, unban: true }, "Unbanned.")}>Unban</Button>
                  : <Button size="sm" variant="destructive" disabled={!!busy} onClick={() => {
                    if (!banReason) { toast.error("Pick a ban reason first."); return; }
                    if (!window.confirm(`Ban ${e.domain}? Every live, waiting or suspended post of it is removed.`)) return;
                    void act(`ban:${e.domain}`, "admin-ban", { domain: e.domain, reason: banReason }, "Banned.");
                  }}>Ban</Button>}
              </div>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="font-semibold mb-2">Posters (suspended, and individuals)</h2>
        <ul className="space-y-2">
          {(data.posters ?? []).map((p: Row) => (
            <li key={p.userId} className="rounded-lg border border-border bg-card p-3 text-sm flex flex-wrap items-center gap-2">
              <code className="break-all">{p.userId}</code>
              <span>{p.individual ? `${p.individual.name} (${p.individual.token})` : "company poster"} · {p.status}{p.suspendedReason ? ` (${p.suspendedReason})` : ""}{p.anonymised ? " · deleted" : ""}</span>
              <span className="flex-1" />
              {p.status === "suspended"
                ? <Button size="sm" variant="outline" disabled={!!busy} onClick={() => void act(`rs:${p.userId}`, "admin-suspend", { userId: p.userId, restore: true }, "Restored. Their suspended posts wait for you in Reported.")}>Restore</Button>
                : <Button size="sm" variant="destructive" disabled={!!busy} onClick={() => {
                  if (!window.confirm("Suspend this poster? Their live posts leave the board.")) return;
                  void act(`sp:${p.userId}`, "admin-suspend", { userId: p.userId }, "Suspended.");
                }}>Suspend</Button>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Rules({ onDone }: { onDone: () => void }) {
  const [rules, setRules] = useState<Row[] | null>(null);
  const [form, setForm] = useState({ kind: "phrase", value: "", effect: "flag", locale: "", note: "" });
  const [recheck, setRecheck] = useState<Row | null>(null);
  const [checking, setChecking] = useState(false);
  const load = useCallback(async () => {
    const r = await selfPostAdmin<{ rules: Row[] }>("admin-rules", { op: "list" });
    if (!r.ok) { toast.error(adminFailure(r)); setRules([]); return; }
    setRules(r.data.rules);
  }, []);
  useEffect(() => { void load(); }, [load]);
  const { busy, act } = useAct(() => { void load(); onDone(); });
  const runRecheck = async () => {
    if (checking) return;
    setChecking(true);
    const sum = { checked: 0, suspended: [] as Row[], flagged: [] as Row[], failed: [] as string[] };
    try {
      let after: string | null = null;
      for (let page = 0; page < 100; page++) {
        const r = await selfPostAdmin<Row>("admin-recheck", { limit: 10, ...(after ? { after } : {}) });
        if (!r.ok) { toast.error(adminFailure(r)); break; }
        sum.checked += r.data.checked; sum.suspended.push(...r.data.suspended); sum.flagged.push(...r.data.flagged); sum.failed.push(...r.data.failed);
        setRecheck({ ...sum });
        after = r.data.next;
        if (!after) break;
      }
    } finally {
      setChecking(false);
      onDone();
    }
  };
  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border bg-card p-3 text-sm flex flex-wrap items-center gap-2">
        <select aria-label="Kind" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} className="rounded-md border border-border bg-background px-2 py-1">
          {["phrase", "host", "domain", "email"].map((k) => <option key={k}>{k}</option>)}
        </select>
        <input aria-label="Value" placeholder="value" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} maxLength={500} className="flex-1 min-w-[12rem] rounded-md border border-border bg-background px-2 py-1" />
        <select aria-label="Effect" value={form.effect} onChange={(e) => setForm({ ...form, effect: e.target.value })} className="rounded-md border border-border bg-background px-2 py-1">
          <option value="flag">flag (to the queue)</option><option value="refuse">refuse</option>
        </select>
        <input aria-label="Locale" placeholder="locale (optional)" value={form.locale} onChange={(e) => setForm({ ...form, locale: e.target.value })} className="w-32 rounded-md border border-border bg-background px-2 py-1" />
        <input aria-label="Note" placeholder="note" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} maxLength={500} className="w-48 rounded-md border border-border bg-background px-2 py-1" />
        <Button size="sm" disabled={!!busy || !form.value.trim()} onClick={() => void act("add", "admin-rules", { op: "add", ...form, locale: form.locale || null }, "Rule added: it applies to new checks now.")}>Add rule</Button>
      </div>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" disabled={checking} onClick={() => void runRecheck()}>{checking ? <Loader2 className="w-4 h-4 animate-spin" /> : null}Re-check live posts</Button>
        {recheck ? <span className="text-sm text-muted-foreground">checked {recheck.checked} · off the board (suspended, see Reported) {recheck.suspended.length} · flagged but left live {recheck.flagged.length} · failed {recheck.failed.length}</span> : null}
      </div>
      {recheck?.flagged?.length ? <ul className="text-sm list-disc ml-5">{recheck.flagged.map((f: Row) => <li key={f.postId}>{f.title}: {f.rules.map((r: Row) => r.rule).join(", ")}</li>)}</ul> : null}
      <ul className="space-y-1 text-sm">
        {(rules ?? []).map((r) => (
          <li key={r.id} className={`flex flex-wrap items-center gap-2 ${r.removed_at ? "text-muted-foreground line-through" : ""}`}>
            <span className="font-mono">{r.kind}</span> <b>{r.effect}</b> <code className="break-all">{r.value}</code> {r.locale ? `(${r.locale})` : ""} · {r.note ?? ""} · {when(r.added_at)}
            {!r.removed_at ? <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => void act(`rm:${r.id}`, "admin-rules", { op: "remove", id: r.id }, "Rule removed.")}>Remove</Button> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Audit() {
  const [filter, setFilter] = useState({ postId: "", domain: "", actor: "" });
  const [events, setEvents] = useState<Row[] | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const load = useCallback(async (before?: number) => {
    const body: Row = { limit: 100 };
    if (filter.postId.trim()) body.postId = filter.postId.trim();
    if (filter.domain.trim()) body.domain = filter.domain.trim();
    if (filter.actor) body.actor = filter.actor;
    if (before) body.before = before;
    const r = await selfPostAdmin<{ events: Row[]; next: number | null }>("admin-audit", body);
    if (!r.ok) { toast.error(adminFailure(r)); return; }
    setEvents((prev) => (before ? [...(prev ?? []), ...r.data.events] : r.data.events));
    setNext(r.data.next);
  }, [filter]);
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 text-sm">
        <input aria-label="Post id" placeholder="post id" value={filter.postId} onChange={(e) => setFilter({ ...filter, postId: e.target.value })} className="rounded-md border border-border bg-background px-2 py-1" />
        <input aria-label="Domain" placeholder="domain" value={filter.domain} onChange={(e) => setFilter({ ...filter, domain: e.target.value })} className="rounded-md border border-border bg-background px-2 py-1" />
        <select aria-label="Actor" value={filter.actor} onChange={(e) => setFilter({ ...filter, actor: e.target.value })} className="rounded-md border border-border bg-background px-2 py-1">
          <option value="">any actor</option>{["owner", "poster", "colleague", "system", "reporter"].map((a) => <option key={a}>{a}</option>)}
        </select>
        <Button size="sm" variant="outline" onClick={() => void load()}>Filter</Button>
      </div>
      <table className="w-full text-xs">
        <thead><tr className="text-left text-muted-foreground"><th>#</th><th>when</th><th>actor</th><th>action</th><th>from → to</th><th>reason</th><th>post / domain</th><th>note</th></tr></thead>
        <tbody>
          {(events ?? []).map((e) => (
            <tr key={e.id} className="border-t border-border align-top">
              <td>{e.id}</td><td>{when(e.created_at)}</td><td>{e.actor}{e.owner_key_fp ? ` (${e.owner_key_fp})` : ""}</td><td>{e.action}</td>
              <td>{e.from_status ?? ""}{e.to_status ? ` → ${e.to_status}` : ""}</td><td>{e.reason_code ?? ""}</td>
              <td className="break-all">{e.post_id ?? ""} {e.domain ?? ""}</td><td className="break-words">{e.note ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {next ? <Button size="sm" variant="outline" onClick={() => void load(next)}>Older</Button> : null}
    </div>
  );
}

export function SelfPostQueue() {
  const [tab, setTab] = useState<Tab>("waiting");
  const [q, setQ] = useState("");
  const [data, setData] = useState<Row | null>(null);
  const [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    if (tab === "rules" || tab === "audit") return;
    setLoading(true);
    const r = await selfPostAdmin<Row>("admin-list", { tab, ...(q.trim() ? { q: q.trim() } : {}) });
    setLoading(false);
    if (!r.ok) { toast.error(adminFailure(r)); setData({ items: [], employers: [], posters: [] }); return; }
    setData(r.data);
  }, [tab, q]);
  useEffect(() => { setData(null); void load(); }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps
  const counts = data?.counts ?? {};
  const reload = useCallback(() => { void load(); }, [load]);
  return (
    <div className="container py-8 max-w-5xl">
      <div className="flex items-center justify-between mb-1">
        <h1 className="text-2xl font-bold flex items-center gap-2"><ClipboardCheck className="w-6 h-6 text-primary" /> Self-posted jobs and projects</h1>
        <button type="button" onClick={reload} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><RefreshCw className="w-4 h-4" /> Refresh</button>
      </div>
      <p className="text-sm text-muted-foreground mb-4">
        Posts the automatic checks flagged wait here until you decide. Nothing goes live by itself: approving puts the revision you read on the board; rejecting mails the poster the reason and how to contest it.
        {typeof counts.waiting === "number" ? ` Waiting ${counts.waiting} · open reports ${counts.openReports} · suspended ${counts.suspended}.` : ""}
      </p>
      <nav className="flex flex-wrap gap-1 mb-4" aria-label="Queue tabs">
        {TABS.map((t) => (
          <button key={t.key} type="button" onClick={() => setTab(t.key)} aria-current={tab === t.key ? "page" : undefined}
            className={`rounded-md px-3 py-1.5 text-sm border ${tab === t.key ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:text-foreground"}`}>{t.label}</button>
        ))}
      </nav>
      {tab === "live" || tab === "people" ? (
        <form className="flex gap-2 mb-4" onSubmit={(e) => { e.preventDefault(); reload(); }}>
          <input aria-label="Search" placeholder={tab === "live" ? "domain, title or name" : "domain or name"} value={q} onChange={(e) => setQ(e.target.value)} className="flex-1 rounded-md border border-border bg-background px-2 py-1.5 text-sm" />
          <Button size="sm" type="submit">Search</Button>
        </form>
      ) : null}
      {loading && !data ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
      {tab === "waiting" && data ? (
        data.items?.length ? <div className="space-y-4">{data.items.map((i: Row) => <WaitingItem key={`${i.post.id}:${i.pending?.rev}`} item={i} onDone={reload} />)}</div>
          : <p className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">Nothing is waiting for you.</p>
      ) : null}
      {tab === "reported" && data ? (
        data.items?.length ? <div className="space-y-4">{data.items.map((i: Row) => <ReportedItem key={i.post.id} item={i} onDone={reload} />)}</div>
          : <p className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">No open report and no suspended post.</p>
      ) : null}
      {tab === "live" && data ? <ul className="space-y-2">{(data.items ?? []).map((i: Row) => <LiveItem key={i.post.id} item={i} onDone={reload} />)}</ul> : null}
      {tab === "people" && data ? <People data={data} onDone={reload} /> : null}
      {tab === "rules" ? <Rules onDone={reload} /> : null}
      {tab === "audit" ? <Audit /> : null}
    </div>
  );
}

export default function SelfPosts() {
  return (
    <>
      <SEO title="Self-posts — admin" description="Internal review of self-posted jobs and projects." path="/admin/self-posts" noIndex />
      <Header />
      <main className="min-h-screen pt-20">
        <AdminAuthGate>
          <SelfPostQueue />
        </AdminAuthGate>
      </main>
      <Footer />
    </>
  );
}
