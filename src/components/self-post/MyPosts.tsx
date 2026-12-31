/**
 * THE POSTER'S OWN POSTS (design §2.4, §4.1; round R5): what is live, what
 * waits, what ended, and the three things a poster does to a post.
 *
 *   Edit    makes a new revision; the rules run again. A flagged edit of a
 *           live post waits while the live one stays up (bait-and-switch stop).
 *   Renew   from 3 days before it ends until 7 days after, at most twice
 *           (owner answer Q2), each for up to 30 more days. The window and
 *           the count are R3's state-machine constants, so the button and the
 *           server cannot disagree about when it is offered.
 *   Close   filled / no longer hiring / posted by mistake; it leaves the board
 *           at once.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Building2, ExternalLink, FilePlus2, Loader2, PencilLine, RefreshCw, UserRound, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StatusChip } from "@/components/self-post/ui";
import { CLOSE_LABELS, REASON_LABELS } from "@/components/self-post/labels";
import { useRefusalText } from "@/components/self-post/refusal-text";
import { date as fmtDate } from "@/lib/format";
import { selfPost, type CloseReason, type PostSummary } from "@/lib/self-post/api";
import { MAX_RENEWALS, RENEW_AFTER_DAYS, RENEW_BEFORE_DAYS } from "../../../supabase/functions/self-post/checks/state.ts";
import { SELF_POST_PATHS } from "@/config/self-post";

const DAY = 86_400_000;

/**
 * Where a live post is shown, only if it is one of this site's own post
 * pages. The path comes from the server; anything else (another host, a
 * script: URL) is never put in an href.
 */
export function safePublicPath(p: string | null | undefined): string | null {
  if (typeof p !== "string") return null;
  return /^\/(?:jobs\/posting\/rb\/rb~[a-z0-9-]+|projects\/rb~[a-z0-9-]+)\/[A-Za-z0-9]{6,16}$/.test(p) ? p : null;
}

/** Can this post be renewed now? The same window and count R3's state machine enforces. */
export function renewState(p: Pick<PostSummary, "status" | "expiresAt" | "renewals" | "pendingKind">, now = Date.now()): { can: boolean; opensAt?: number; reason?: "max" | "early" | "late" | "status" } {
  if (!(p.status === "live" || p.status === "expired") || !p.expiresAt || p.pendingKind === "renewal") return { can: false, reason: "status" };
  if (p.renewals >= MAX_RENEWALS) return { can: false, reason: "max" };
  const exp = Date.parse(p.expiresAt);
  if (now < exp - RENEW_BEFORE_DAYS * DAY) return { can: false, reason: "early", opensAt: exp - RENEW_BEFORE_DAYS * DAY };
  if (now > exp + RENEW_AFTER_DAYS * DAY) return { can: false, reason: "late" };
  return { can: true };
}

const ACTIVE: ReadonlyArray<PostSummary["status"]> = ["live", "waiting_review", "draft", "suspended"];

export function MyPosts({ posts, onChanged, canPostProjects }: { posts: PostSummary[]; onChanged: (p: PostSummary) => void; canPostProjects: boolean }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<"active" | "ended">("active");
  const active = posts.filter((p) => ACTIVE.includes(p.status));
  const ended = posts.filter((p) => !ACTIVE.includes(p.status));
  const shown = tab === "active" ? active : ended;

  if (posts.length === 0) {
    return (
      <EmptyState
        icon={<FilePlus2 />}
        title={t("selfPost.dash.emptyTitle", "No posts yet")}
        body={t("selfPost.dash.emptyBody", "Your first post takes about five minutes. It goes live once our checks pass, or after a quick review.")}
        actions={<>
          <Button asChild><Link to={`${SELF_POST_PATHS.editor}?kind=role`}>{t("selfPost.dash.newRole", "Post a role")}</Link></Button>
          {canPostProjects ? <Button asChild variant="secondary"><Link to={`${SELF_POST_PATHS.editor}?kind=project`}>{t("selfPost.dash.newProject", "Post a project")}</Link></Button> : null}
        </>}
      />
    );
  }

  return (
    <div data-my-posts="">
      <div role="tablist" aria-label={t("selfPost.dash.postsLabel", "Your posts")} className="mb-4 inline-flex rounded-md border border-border-strong p-0.5">
        {(["active", "ended"] as const).map((k) => (
          <button key={k} type="button" role="tab" id={`sp-tab-${k}`} aria-selected={tab === k} aria-controls="sp-posts-panel"
            onClick={() => setTab(k)}
            onKeyDown={(e) => { if (e.key === "ArrowRight" || e.key === "ArrowLeft") { const n = k === "active" ? "ended" : "active"; setTab(n); document.getElementById(`sp-tab-${n}`)?.focus(); } }}
            tabIndex={tab === k ? 0 : -1}
            className={`inline-flex h-8 items-center gap-1.5 rounded-sm px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring coarse:min-h-11 ${tab === k ? "bg-primary-tint text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
            {k === "active" ? t("selfPost.dash.tabActive", "Active ({{n}})", { n: active.length }) : t("selfPost.dash.tabEnded", "Ended ({{n}})", { n: ended.length })}
          </button>
        ))}
      </div>
      <div id="sp-posts-panel" role="tabpanel" aria-labelledby={`sp-tab-${tab}`}>
        {shown.length === 0 ? (
          <p className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
            {tab === "active" ? t("selfPost.dash.noneActive", "Nothing live or waiting right now.") : t("selfPost.dash.noneEnded", "No ended posts.")}
          </p>
        ) : (
          <ul className="space-y-3">
            {shown.map((p) => <PostRow key={p.id} post={p} onChanged={onChanged} />)}
          </ul>
        )}
      </div>
    </div>
  );
}

function PostRow({ post, onChanged }: { post: PostSummary; onChanged: (p: PostSummary) => void }) {
  const { t, i18n } = useTranslation();
  const lng = i18n.language || "en";
  const refusalText = useRefusalText();
  const [busy, setBusy] = useState<"renew" | "close" | "withdraw" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const [reason, setReason] = useState<CloseReason | "">("");
  const renew = renewState(post);
  const viewHref = safePublicPath(post.publicPath);
  const editHref = `${SELF_POST_PATHS.editor}?edit=${encodeURIComponent(post.id)}`;

  const doRenew = async () => {
    setBusy("renew"); setProblem(null); setNote(null);
    const r = await selfPost("renew", { postId: post.id });
    setBusy(null);
    if (!r.ok) { setProblem(refusalText(r)); return; }
    onChanged(r.data.post);
    setNote(r.data.outcome === "live" ? t("selfPost.dash.renewed", "Renewed. It now ends {{date}}.", { date: fmtDate(r.data.post.expiresAt, { lng }) })
      : r.data.outcome === "waiting_review" ? t("selfPost.dash.renewWaiting", "Your renewal is waiting for a quick review. The post stays as it is meanwhile.")
      : t("selfPost.dash.renewRefused", "The renewal didn't pass our checks. Edit the post and try again."));
  };
  const doWithdraw = async () => {
    setBusy("withdraw"); setProblem(null);
    const r = await selfPost("withdraw", { postId: post.id });
    setBusy(null);
    if (r.ok) onChanged(r.data.post); else setProblem(refusalText(r));
  };
  const doClose = async () => {
    if (!reason) return;
    setBusy("close"); setProblem(null);
    const r = await selfPost("close", { postId: post.id, reason });
    setBusy(null);
    if (r.ok) { setClosing(false); onChanged(r.data.post); } else setProblem(refusalText(r));
  };

  const dates: string[] = [];
  if (post.postedAt) dates.push(t("selfPost.dash.posted", "Posted {{date}}", { date: fmtDate(post.firstPostedAt ?? post.postedAt, { lng }) }));
  if (post.renewals > 0 && post.postedAt) dates.push(t("selfPost.dash.renewedOn", "renewed {{date}}", { date: fmtDate(post.postedAt, { lng }) }));
  if (post.expiresAt && (post.status === "live" || post.status === "suspended")) dates.push(t("selfPost.dash.ends", "ends {{date}}", { date: fmtDate(post.expiresAt, { lng }) }));
  if (post.expiresAt && post.status === "expired") dates.push(t("selfPost.dash.ended", "ended {{date}}", { date: fmtDate(post.expiresAt, { lng }) }));
  if (post.closedAt && post.status === "closed") dates.push(t("selfPost.dash.closedOn", "closed {{date}}", { date: fmtDate(post.closedAt, { lng }) }));
  if (post.status === "draft") dates.push(t("selfPost.dash.saved", "saved {{date}}", { date: fmtDate(post.updatedAt, { lng }) }));

  return (
    <li className="rounded-2xl border border-border bg-card p-4 shadow-surface md:p-5" data-post-row={post.status}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip status={post.status} pending={post.status === "live" && !!post.pendingKind} />
            <Chip variant="outline">{post.kind === "role" ? t("selfPost.kind.role", "Role") : t("selfPost.kind.project", "Project")}</Chip>
          </div>
          <h3 className="mt-2 break-words text-base font-semibold text-foreground">{post.title || t("selfPost.dash.untitled", "Untitled draft")}</h3>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
            {post.posterKind === "individual" ? <UserRound aria-hidden="true" className="h-3.5 w-3.5" /> : <Building2 aria-hidden="true" className="h-3.5 w-3.5" />}
            <span>{post.displayName}{post.domain ? ` · ${post.domain}` : ""}</span>
            {!post.byMe ? <span>· {t("selfPost.dash.colleague", "posted by a colleague")}</span> : null}
          </p>
          {dates.length ? <p className="mt-1 text-xs text-muted-foreground">{dates.join(" · ")}</p> : null}
          {post.status === "live" || post.status === "expired" ? (
            <p className="mt-1 text-xs text-muted-foreground">{t("selfPost.dash.renewals", "Renewals used: {{n}} of {{max}}", { n: post.renewals, max: MAX_RENEWALS })}</p>
          ) : null}
          {post.status === "rejected" || post.status === "removed" ? (
            <p className="mt-2 text-sm text-foreground" data-post-reason="">
              {t("selfPost.dash.reason", "Reason: {{reason}}", { reason: post.decisionReason && REASON_LABELS[post.decisionReason] ? t(`selfPost.reasons.${post.decisionReason}`, REASON_LABELS[post.decisionReason]) : t("selfPost.reasons.other", REASON_LABELS.other) })}
              {" "}{t("selfPost.dash.contest", "If you think we got it wrong, reply to that email.")}
            </p>
          ) : null}
          {post.status === "waiting_review" ? <p className="mt-2 text-sm text-muted-foreground">{t("selfPost.dash.waitingNote", "A person checks it, usually within a day. We email you the result.")}</p> : null}
          {post.status === "suspended" ? <p className="mt-2 text-sm text-muted-foreground">{t("selfPost.dash.suspendedNote", "Off the board while we look at a report. We email you the outcome.")}</p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {post.status === "live" && viewHref ? (
            <Button asChild size="sm" variant="ghost"><a href={viewHref} target="_blank" rel="noopener noreferrer">{t("selfPost.dash.view", "View")}<ExternalLink aria-hidden="true" /><span className="sr-only">{t("selfPost.newTab", "(opens in a new tab)")}</span></a></Button>
          ) : null}
          {(post.status === "draft" || post.status === "live" || post.status === "waiting_review" || post.status === "rejected") && post.pendingKind !== "renewal" ? (
            <Button asChild size="sm" variant="secondary"><Link to={editHref}><PencilLine aria-hidden="true" />{post.status === "draft" ? t("selfPost.dash.continue", "Continue") : t("selfPost.dash.edit", "Edit")}</Link></Button>
          ) : null}
          {renew.can ? (
            <Button size="sm" onClick={() => void doRenew()} disabled={busy !== null}>
              {busy === "renew" ? <Loader2 className="animate-spin" aria-hidden="true" /> : <RefreshCw aria-hidden="true" />}
              {t("selfPost.dash.renew", "Renew for 30 days")}
            </Button>
          ) : null}
          {post.status === "waiting_review" || (post.status === "live" && post.pendingKind) ? (
            <Button size="sm" variant="ghost" onClick={() => void doWithdraw()} disabled={busy !== null}>
              {busy === "withdraw" ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
              {post.status === "live" ? t("selfPost.dash.dropEdit", "Drop the waiting change") : post.pendingKind === "renewal" ? t("selfPost.dash.dropRenewal", "Cancel the renewal") : t("selfPost.dash.withdraw", "Back to draft")}
            </Button>
          ) : null}
          {post.status === "live" || post.status === "waiting_review" ? (
            <Button size="sm" variant="ghost" onClick={() => { setReason(""); setClosing(true); }} disabled={busy !== null}>
              <XCircle aria-hidden="true" />{t("selfPost.dash.close", "Close")}
            </Button>
          ) : null}
        </div>
      </div>
      {renew.reason === "early" && renew.opensAt && post.status === "live" ? (
        <p className="mt-2 text-xs text-muted-foreground">{t("selfPost.dash.renewOpens", "Renewal opens {{date}}.", { date: fmtDate(renew.opensAt, { lng }) })}</p>
      ) : null}
      {renew.reason === "max" ? <p className="mt-2 text-xs text-muted-foreground">{t("selfPost.dash.renewMax", "Renewed twice already. To keep hiring, post it again.")}</p> : null}
      {note ? <p role="status" className="mt-3 text-sm text-foreground">{note}</p> : null}
      {problem ? <p role="alert" className="mt-3 text-sm text-destructive">{problem}</p> : null}

      <Dialog open={closing} onOpenChange={setClosing}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("selfPost.dash.closeTitle", "Close this post?")}</DialogTitle>
            <DialogDescription>{t("selfPost.dash.closeBody", "It leaves the board right away. This can't be undone; you can post it again later.")}</DialogDescription>
          </DialogHeader>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-foreground">{t("selfPost.dash.closeWhy", "Why are you closing it?")}</legend>
            {(["filled", "no_longer", "mistake"] as const).map((r) => (
              <label key={r} className="flex cursor-pointer items-center gap-2 rounded-lg border border-border-strong px-3 py-2 text-sm text-foreground has-[:checked]:border-primary has-[:checked]:bg-primary-tint coarse:min-h-11">
                <input type="radio" name={`sp-close-${post.id}`} value={r} checked={reason === r} onChange={() => setReason(r)} className="h-4 w-4 accent-primary" />
                {t(`selfPost.close.${r}`, CLOSE_LABELS[r])}
              </label>
            ))}
          </fieldset>
          {problem ? <p role="alert" className="text-sm text-destructive">{problem}</p> : null}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setClosing(false)}>{t("selfPost.cancel", "Cancel")}</Button>
            <Button variant="destructive" disabled={!reason || busy === "close"} onClick={() => void doClose()}>
              {busy === "close" ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
              {t("selfPost.dash.closeConfirm", "Close post")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </li>
  );
}
