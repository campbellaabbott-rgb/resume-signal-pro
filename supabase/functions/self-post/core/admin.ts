/**
 * THE OWNER'S QUEUE (self-post R7; design §5, §4 "Seeker reports", §4.1 the
 * binding state machine, §7.3 statements of reasons).
 *
 * Every action here runs only after handler.ts has accepted the owner's key
 * (x-admin-key through _shared/admin-key.ts: the lock-out first, then the
 * constant-time match), exactly as the owner's other dashboards do. Nothing
 * here decides on its own: a post goes live from this file only when the
 * owner presses Approve on the revision they read (admin-decide) or dismisses
 * a suspension (admin-report). Every change writes one or more owner events
 * to the append-only audit trail, signed with the key's fingerprint (the
 * first 8 hex of its SHA-256), never the key.
 *
 * Actions:
 *   admin-list     the tabs: waiting (oldest first, everything the owner
 *                  needs to decide), reported (open reports and suspended
 *                  posts), live (search), people (employers and posters)
 *   admin-decide   approve or reject the pending revision the owner read, in
 *                  one transaction (self_post_owner_decide); then the board or
 *                  rb_projects is told, and the poster is mailed
 *   admin-remove   take a post down, with a reason (mailed)
 *   admin-suspend  put a poster on hold (their live posts leave the board) or
 *                  restore them
 *   admin-ban      ban a domain (a refuse rule, the employer banned, every
 *                  live, waiting or suspended post of it removed) or unban it
 *   admin-employer mark agency, edit the display name, hold or release
 *   admin-report   dismiss or uphold the reports on a post (and lift or end a
 *                  suspension)
 *   admin-rules    list, add or remove the owner's live rules
 *   admin-recheck  run today's rules over live posts, a page at a time: a
 *                  refusal takes the post off the board as suspended (the
 *                  owner then dismisses or upholds it), a flag is listed
 *   admin-audit    the audit trail, filtered
 */
import { runChecks } from "../checks/index.ts";
import { nextState, type PostEvent } from "../checks/state.ts";
import type { PostFields } from "../checks/types.ts";
import { TEST_DOMAIN } from "./config.ts";
import { type Deps, logEvent, mailFooter, nowIso, refuse, Unavailable } from "./ctx.ts";
import { DbError, type Filter, type Row } from "./db.ts";
import { finalHost, gatherFacts, type Who } from "./facts.ts";
import { readFields } from "./fields.ts";
import { mailLocale, statusMail } from "./mail-copy.ts";
import { decisionMail, type DecisionKind, isDecisionReason } from "./admin-mail.ts";
import {
  allowedExpiry, boardSync, firstPostByAccount, namesFor, patchFor, priorProjects, project, publicPath, relistScope, stateOf, stripMeta, unchanged,
} from "./posts.ts";
import { queueMail } from "./ctx.ts";
import { sha256Hex } from "./util.ts";

export const ADMIN_ACTIONS = [
  "admin-list", "admin-decide", "admin-remove", "admin-suspend", "admin-ban", "admin-employer", "admin-report", "admin-rules", "admin-recheck", "admin-audit",
] as const;
export type AdminAction = (typeof ADMIN_ACTIONS)[number];

export interface Owner {
  /** The first 8 hex of the SHA-256 of the key presented (design §5: a rotated key is distinguishable). */
  fp: string;
}

export async function ownerOf(presented: string): Promise<Owner> {
  return { fp: (await sha256Hex(presented)).slice(0, 8) };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DOMAIN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
const signed = (o: Owner) => `owner:${o.fp}`;
const noteOf = (raw: unknown): string | null => (typeof raw === "string" && raw.trim() ? raw.trim().slice(0, 500) : null);
const changed = () => refuse(409, "changed", { reason: "the post changed since it was read: load the queue again" });

async function ownerEvent(deps: Deps, o: Owner, e: Omit<Parameters<typeof logEvent>[1], "actor" | "owner_key_fp">): Promise<void> {
  await logEvent(deps, { ...e, actor: "owner", owner_key_fp: o.fp });
}

async function loadPost(deps: Deps, id: unknown): Promise<Row> {
  if (typeof id !== "string" || !UUID.test(id)) throw refuse(400, "bad_request", { field: "postId" });
  const [post] = await deps.db.select("self_posts", "*", [["id", "eq", id]]);
  // The owner's test posts are judged on the test path only; they never enter the queue.
  if (!post || post.status === "test") throw refuse(404, "not_found");
  return post;
}

async function allRevisions(deps: Deps, postIds: string[]): Promise<Row[]> {
  if (!postIds.length) return [];
  return await deps.db.select("self_post_revisions", "*", [["post_id", "in", postIds]], { order: { col: "rev", asc: false }, limit: 5_000 });
}

const titleOf = (post: Row, revs: Row[]): string => {
  const mine = revs.filter((r) => r.post_id === post.id);
  const r = mine.find((x) => x.rev === post.live_rev) ?? mine.find((x) => x.rev === post.pending_rev) ?? mine[0];
  return String(r?.fields?.title ?? post.draft?.title ?? "").slice(0, 200);
};

// ── who the poster is, and where a decision is mailed ────────────────────────

/** The address a decision about this post is mailed to: the author's work address at the domain, or an individual's account address. */
async function posterAddress(deps: Deps, post: Row): Promise<string | null> {
  const [poster] = await deps.db.select("self_post_posters", "anonymised_at", [["user_id", "eq", post.author_user_id]]);
  if (poster?.anonymised_at) return null;
  if (post.domain) {
    const [claim] = await deps.db.select("self_post_domains", "work_email, anonymised_at", [["user_id", "eq", post.author_user_id], ["domain", "eq", post.domain]]);
    return claim && !claim.anonymised_at && claim.work_email ? String(claim.work_email) : null;
  }
  return deps.userEmail ? await deps.userEmail(String(post.author_user_id)).catch(() => null) : null;
}

async function mailPost(deps: Deps, post: Row, m: { subject: string; html: string; text: string }, label: string, key: string): Promise<boolean> {
  const to = await posterAddress(deps, post);
  if (!to) return false;
  return await queueMail(deps, { to, ...m, label, idempotencyKey: key }).catch(() => false);
}

async function localeOf(deps: Deps, post: Row): Promise<ReturnType<typeof mailLocale>> {
  if (post.locale) return mailLocale(post.locale);
  const [p] = await deps.db.select("self_post_posters", "locale", [["user_id", "eq", post.author_user_id]]);
  return mailLocale(p?.locale);
}

async function mailDecision(deps: Deps, post: Row, kind: DecisionKind, v: { title?: string; domain?: string; reason?: string | null; note?: string | null; flagged?: boolean }, key: string): Promise<boolean> {
  const m = decisionMail(await localeOf(deps, post), kind, v, mailFooter());
  return await mailPost(deps, post, m, `self-post-${kind.replace(/_/g, "-")}`, key);
}

/** The author may not be brought back onto the board once they deleted the account or are on hold. */
async function authorStanding(deps: Deps, post: Row): Promise<void> {
  const [poster] = await deps.db.select("self_post_posters", "status, anonymised_at", [["user_id", "eq", post.author_user_id]]);
  if (!poster || poster.anonymised_at) throw refuse(409, "author_gone");
  if (poster.status === "suspended") throw refuse(409, "poster_suspended");
  if (post.domain) {
    const [e] = await deps.db.select("self_post_employers", "status", [["domain", "eq", post.domain]]);
    if (!e) throw refuse(404, "not_found");
    if (e.status === "banned") throw refuse(409, "domain_banned");
  }
}

/** A trigger's refusal (R1) is the owner's answer, not a crash. */
function triggerRefusal(e: unknown): never {
  if (e instanceof DbError && (e.code === "23514" || e.code === "23503")) throw refuse(409, "refused_by_database", { reason: e.message.slice(0, 200) });
  throw e;
}

/** One state-machine move of one post, written only over the post as it was read. */
async function move(deps: Deps, o: Owner, post: Row, revs: Row[], event: PostEvent, action: string, extra: Row = {}, reason: string | null = null, note: string | null = null): Promise<Row> {
  const t = nextState(stateOf(post, revs, 30), event);
  if (!t.ok) throw refuse(409, "not_allowed", { reason: (t as { reason?: string }).reason });
  const now = nowIso(deps);
  let after: Row | undefined;
  try {
    [after] = await deps.db.update("self_posts", { ...patchFor(post, t.state, now), ...extra }, unchanged(post));
  } catch (e) {
    triggerRefusal(e);
  }
  if (!after) throw changed();
  await ownerEvent(deps, o, { post_id: post.id, domain: post.domain, user_id: post.author_user_id, action, from_status: post.status, to_status: after.status, reason_code: reason, note });
  await project(deps, post, after);
  return after;
}

// ── the queue's items ────────────────────────────────────────────────────────

function revView(r: Row | undefined): Row | null {
  if (!r) return null;
  const f = (r.fields ?? {}) as Row;
  return {
    rev: r.rev,
    outcome: r.outcome,
    fields: stripMeta(f),
    reviewRequest: f.reviewRequest ?? null,
    reviewNote: r.review_note ?? null,
    plainTextLinks: Array.isArray(f._meta?.plainTextLinks) ? f._meta.plainTextLinks : [],
    submission: f._meta?.submission ?? null,
    pay: r.pay_min === null || r.pay_min === undefined ? null : { min: r.pay_min, max: r.pay_max, currency: r.pay_currency, period: r.pay_period },
    checks: Array.isArray(r.checks) ? r.checks : [],
    checksVersion: r.checks_version ?? null,
    applyFinalHost: r.apply_final_host ?? null,
    submittedAs: r.submitted_as ?? null,
    decision: r.decision ?? null,
    decidedBy: r.decided_by ?? null,
    decidedAt: r.decided_at ?? null,
    decisionReason: r.decision_reason ?? null,
    createdAt: r.created_at,
    anonymised: !!r.anonymised_at,
  };
}

/** The top-level fields that differ between what is live and what waits (the owner reads the change, not the whole post twice). */
export function fieldDiff(live: Row | null, pending: Row | null): string[] {
  if (!live || !pending) return [];
  const a = live.fields as Row, b = pending.fields as Row;
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  const out = keys.filter((k) => JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null));
  if (JSON.stringify(live.pay) !== JSON.stringify(pending.pay)) out.push("pay");
  return [...new Set(out)];
}

const tally = (rows: Row[]) => {
  const t: Record<string, number> = { total: rows.length };
  for (const r of rows) t[r.status] = (t[r.status] ?? 0) + 1;
  return t;
};

interface Context {
  revs: Row[];
  names: Awaited<ReturnType<typeof namesFor>>;
  posters: Map<string, Row>;
  claims: Row[];
  byAuthor: Map<string, Row[]>;
  byDomain: Map<string, Row[]>;
  emails: Map<string, string | null>;
  reports: Row[];
}

async function contextFor(deps: Deps, posts: Row[], opts: { accountEmails?: boolean } = {}): Promise<Context> {
  const ids = posts.map((p) => p.id);
  const authors = [...new Set(posts.map((p) => String(p.author_user_id)))];
  const domains = [...new Set(posts.map((p) => p.domain).filter(Boolean))] as string[];
  const [revs, names, posters, claims, authored, domained, reports] = await Promise.all([
    allRevisions(deps, ids),
    namesFor(deps, posts),
    authors.length ? deps.db.select("self_post_posters", "*", [["user_id", "in", authors]]) : Promise.resolve([]),
    domains.length ? deps.db.select("self_post_domains", "user_id, domain, work_email, status, verified_at, verified_by, created_at, anonymised_at", [["domain", "in", domains]], { limit: 2_000 }) : Promise.resolve([]),
    authors.length ? deps.db.select("self_posts", "id, author_user_id, status", [["author_user_id", "in", authors], ["status", "neq", "test"]], { limit: 5_000 }) : Promise.resolve([]),
    domains.length ? deps.db.select("self_posts", "id, domain, status", [["domain", "in", domains]], { limit: 5_000 }) : Promise.resolve([]),
    ids.length ? deps.db.select("self_post_reports", "*", [["post_id", "in", ids]], { order: { col: "created_at", asc: true }, limit: 2_000 }) : Promise.resolve([]),
  ]);
  const group = (rows: Row[], k: string) => {
    const m = new Map<string, Row[]>();
    for (const r of rows) m.set(String(r[k]), [...(m.get(String(r[k])) ?? []), r]);
    return m;
  };
  const emails = new Map<string, string | null>();
  if (opts.accountEmails && deps.userEmail) {
    for (const a of authors.slice(0, 60)) emails.set(a, await deps.userEmail(a).catch(() => null));
  }
  return {
    revs, names, posters: new Map(posters.map((p) => [String(p.user_id), p])), claims,
    byAuthor: group(authored, "author_user_id"), byDomain: group(domained, "domain"), emails, reports,
  };
}

function itemOf(post: Row, c: Context): Row {
  const mine = c.revs.filter((r) => r.post_id === post.id);
  const live = revView(mine.find((r) => r.rev === post.live_rev));
  const pending = revView(mine.find((r) => r.rev === post.pending_rev));
  const e = post.domain ? c.names.employers.get(post.domain) : null;
  const p = c.posters.get(String(post.author_user_id));
  const claim = post.domain ? c.claims.find((x) => x.domain === post.domain && x.user_id === post.author_user_id) : null;
  const token = e?.token ?? p?.individual_token ?? null;
  return {
    post: {
      id: post.id, key: post.key, kind: post.kind, posterKind: post.poster_kind, status: post.status, domain: post.domain ?? null,
      liveRev: post.live_rev ?? null, pendingRev: post.pending_rev ?? null,
      pendingKind: post.pending_rev ? (pending?.submission ?? (post.status === "live" ? "edit" : "submit")) : null,
      postedAt: post.posted_at ?? null, firstPostedAt: post.first_posted_at ?? null, firstSeen: post.first_seen ?? null, expiresAt: post.expires_at ?? null,
      renewals: Number(post.renewals ?? 0), closedAt: post.closed_at ?? null, closeReason: post.close_reason ?? null, removedReason: post.removed_reason ?? null,
      locale: post.locale ?? null, termsVersion: post.terms_version, createdAt: post.created_at, updatedAt: post.updated_at,
      title: titleOf(post, c.revs), publicPath: publicPath(post, token),
    },
    pending,
    live,
    diff: fieldDiff(live, pending),
    employer: e ? {
      domain: e.domain, token: e.token, displayName: e.display_name, proposedDisplayName: e.proposed_display_name ?? null,
      isAgency: e.is_agency, agencyBasis: e.agency_basis, carriedTokens: e.carried_tokens ?? [], rdapCreated: e.rdap_created ?? null,
      rdapCheckedAt: e.rdap_checked_at ?? null, mxOk: e.mx_ok ?? null, status: e.status, bannedReason: e.banned_reason ?? null, createdAt: e.created_at,
      posts: tally(c.byDomain.get(String(e.domain)) ?? []),
      posters: c.claims.filter((x) => x.domain === e.domain && x.status === "verified" && !x.anonymised_at).length,
    } : null,
    poster: {
      userId: post.author_user_id,
      status: p?.status ?? null, suspendedReason: p?.suspended_reason ?? null, anonymised: !!p?.anonymised_at,
      termsVersion: p?.terms_version ?? null, since: p?.created_at ?? null,
      individual: p?.individual_token ? { name: p.individual_name, token: p.individual_token, profileUrl: p.individual_profile_url ?? null, provenAt: p.individual_email_proven_at ?? null } : null,
      workEmail: claim && !claim.anonymised_at ? claim.work_email : null,
      claimStatus: claim?.status ?? null, verifiedAt: claim?.verified_at ?? null, verifiedBy: claim?.verified_by ?? null,
      accountEmail: c.emails.get(String(post.author_user_id)) ?? null,
      posts: tally(c.byAuthor.get(String(post.author_user_id)) ?? []),
    },
    reports: c.reports.filter((r) => r.post_id === post.id).map((r) => ({
      id: r.id, reason: r.reason, details: r.details ?? null, status: r.status, createdAt: r.created_at, handledAt: r.handled_at ?? null,
      signedIn: !!r.reporter_user_id, emailGiven: !!r.reporter_email, emailProven: !!r.reporter_email_proven_at,
    })),
  };
}

// ── admin-list ───────────────────────────────────────────────────────────────

async function counts(deps: Deps): Promise<Row> {
  const [waiting, reports, suspended] = await Promise.all([
    deps.db.select("self_posts", "id", [["pending_rev", "gt", 0]], { limit: 1_000 }),
    deps.db.select("self_post_reports", "id", [["status", "eq", "open"]], { limit: 1_000 }),
    deps.db.select("self_posts", "id", [["status", "eq", "suspended"]], { limit: 1_000 }),
  ]);
  return { waiting: waiting.length, openReports: reports.length, suspended: suspended.length };
}

export async function adminList(deps: Deps, body: Row): Promise<Row> {
  const tab = body.tab ?? "waiting";
  const q = typeof body.q === "string" ? body.q.trim().toLowerCase().slice(0, 120) : "";
  if (tab === "waiting") {
    const posts = await deps.db.select("self_posts", "*", [["pending_rev", "gt", 0], ["status", "in", ["waiting_review", "live"]]], { limit: 200 });
    const c = await contextFor(deps, posts, { accountEmails: true });
    const waitedSince = (p: Row) => String(c.revs.find((r) => r.post_id === p.id && r.rev === p.pending_rev)?.created_at ?? p.updated_at);
    const items = posts.sort((a, b) => (waitedSince(a) < waitedSince(b) ? -1 : 1)).map((p) => ({ ...itemOf(p, c), waitingSince: waitedSince(p) }));
    return { tab, items, counts: await counts(deps) };
  }
  if (tab === "reported") {
    const open = await deps.db.select("self_post_reports", "post_id", [["status", "eq", "open"]], { order: { col: "created_at", asc: true }, limit: 1_000 });
    const suspended = await deps.db.select("self_posts", "id", [["status", "eq", "suspended"]], { limit: 500 });
    const ids = [...new Set([...open.map((r) => String(r.post_id)), ...suspended.map((p) => String(p.id))])].slice(0, 200);
    const posts = ids.length ? await deps.db.select("self_posts", "*", [["id", "in", ids]]) : [];
    const c = await contextFor(deps, posts, { accountEmails: true });
    const order = new Map(ids.map((id, i) => [id, i]));
    return { tab, items: posts.filter((p) => p.status !== "test").sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0)).map((p) => itemOf(p, c)), counts: await counts(deps) };
  }
  if (tab === "live") {
    const posts = await deps.db.select("self_posts", "*", [["status", "eq", "live"]], { order: { col: "updated_at", asc: false }, limit: 500 });
    const c = await contextFor(deps, posts);
    const items = posts.map((p) => itemOf(p, c)).filter((i) => !q || String(i.post.domain ?? "").includes(q) || String(i.post.title).toLowerCase().includes(q)
      || String(i.employer?.displayName ?? i.poster.individual?.name ?? "").toLowerCase().includes(q)).slice(0, 200);
    return { tab, items, counts: await counts(deps) };
  }
  if (tab === "people") {
    const like = q ? `%${q.replace(/[%_\\]/g, (ch) => `\\${ch}`)}%` : null;
    const employers = (await deps.db.select("self_post_employers", "*", like ? [["domain", "ilike", like]] : [], { order: { col: "updated_at", asc: false }, limit: 200 }))
      .filter((e) => e.domain !== TEST_DOMAIN);
    const named = like ? (await deps.db.select("self_post_employers", "*", [["display_name", "ilike", like]], { limit: 200 })).filter((e) => e.domain !== TEST_DOMAIN && !employers.some((x) => x.domain === e.domain)) : [];
    const all = [...employers, ...named];
    const domains = all.map((e) => e.domain);
    const claims = domains.length ? await deps.db.select("self_post_domains", "user_id, domain, work_email, status, verified_at, verified_by, anonymised_at", [["domain", "in", domains]], { limit: 2_000 }) : [];
    const posts = domains.length ? await deps.db.select("self_posts", "domain, status", [["domain", "in", domains]], { limit: 5_000 }) : [];
    const posters = [
      ...(await deps.db.select("self_post_posters", "*", [["status", "eq", "suspended"]], { limit: 200 })),
      ...(await deps.db.select("self_post_posters", "*", [["individual_token", "ilike", "rb~u-%"]], { order: { col: "updated_at", asc: false }, limit: 200 })),
    ];
    const uniq = [...new Map(posters.map((p) => [p.user_id, p])).values()]
      .filter((p) => !q || String(p.individual_name ?? "").toLowerCase().includes(q) || String(p.user_id).startsWith(q));
    return {
      tab,
      employers: all.map((e) => ({
        domain: e.domain, token: e.token, displayName: e.display_name, proposedDisplayName: e.proposed_display_name ?? null, isAgency: e.is_agency,
        agencyBasis: e.agency_basis, status: e.status, bannedReason: e.banned_reason ?? null, rdapCreated: e.rdap_created ?? null, createdAt: e.created_at,
        posts: tally(posts.filter((p) => p.domain === e.domain)),
        posters: claims.filter((x) => x.domain === e.domain && !x.anonymised_at).map((x) => ({ userId: x.user_id, workEmail: x.work_email, status: x.status, verifiedAt: x.verified_at ?? null, verifiedBy: x.verified_by ?? null })),
      })),
      posters: uniq.map((p) => ({
        userId: p.user_id, status: p.status, suspendedReason: p.suspended_reason ?? null, anonymised: !!p.anonymised_at, since: p.created_at,
        individual: p.individual_token ? { name: p.individual_name, token: p.individual_token, profileUrl: p.individual_profile_url ?? null } : null,
      })),
      counts: await counts(deps),
    };
  }
  throw refuse(400, "bad_request", { field: "tab" });
}

// ── admin-decide ─────────────────────────────────────────────────────────────

export async function adminDecide(deps: Deps, o: Owner, body: Row): Promise<Row> {
  const decision = body.decision === "approve" ? "approve" : body.decision === "reject" ? "reject" : null;
  if (!decision) throw refuse(400, "bad_request", { field: "decision" });
  const reason = body.reason ?? null;
  if (decision === "reject" && !isDecisionReason(reason)) throw refuse(400, "bad_request", { field: "reason" });
  if (reason !== null && !isDecisionReason(reason)) throw refuse(400, "bad_request", { field: "reason" });
  const note = noteOf(body.note);
  const then = body.then ?? null;
  if (then !== null && then !== "suspend_poster" && then !== "ban_domain") throw refuse(400, "bad_request", { field: "then" });
  if (then && decision !== "reject") throw refuse(400, "bad_request", { field: "then" });
  if (!Number.isInteger(body.rev)) throw refuse(400, "bad_request", { field: "rev" });

  const post = await loadPost(deps, body.postId);
  if (then === "ban_domain" && !post.domain) throw refuse(400, "bad_request", { field: "then", reason: "an individual has no domain to ban" });
  const revs = await allRevisions(deps, [post.id]);
  const pending = revs.find((r) => r.rev === post.pending_rev);
  // The owner decides the revision they READ: anything newer is a new decision.
  if (!pending || body.rev !== post.pending_rev) throw changed();
  if (decision === "approve") await authorStanding(deps, post);

  const now = nowIso(deps);
  const s = stateOf(post, revs, allowedExpiry(pending.fields?.expiryDays));
  const t = nextState(s, decision === "approve" ? { type: "approve", rev: body.rev, now } : { type: "reject", rev: body.rev });
  if (!t.ok) throw refuse(409, "not_allowed", { reason: (t as { reason?: string }).reason });
  const next = patchFor(post, t.state, now);

  let after: Row | null;
  try {
    after = await deps.db.rpc<Row | null>("self_post_owner_decide", {
      p_post_id: post.id, p_rev: body.rev, p_decision: decision === "approve" ? "approved" : "rejected", p_decided_by: signed(o), p_reason: reason,
      p_expect: { status: post.status, live_rev: post.live_rev ?? null, pending_rev: post.pending_rev ?? null, renewals: Number(post.renewals ?? 0) },
      p_next: { ...next, pending_rev: null, first_seen: next.first_seen ?? null },
    });
  } catch (e) {
    // Lovable deploys functions before migrations: until the helper exists, the queue answers "try again", never half a decision.
    if (e instanceof DbError && (e.code === "PGRST202" || e.code === "42883")) throw new Unavailable("self_post_owner_decide missing");
    triggerRefusal(e);
  }
  if (!after) throw changed();

  const pk = pending.fields?._meta?.submission === "renewal" ? "renewal" : post.status === "live" ? "edit" : "submit";
  await ownerEvent(deps, o, {
    post_id: post.id, domain: post.domain, user_id: post.author_user_id, action: `${decision}${pk === "submit" ? "" : `_${pk}`}`,
    from_status: post.status, to_status: after.status, reason_code: reason, note,
  });
  await project(deps, post, after);

  const title = String(pending.fields?.title ?? titleOf(post, revs));
  let mailed = false;
  if (decision === "approve") {
    const date = after.expires_at ? new Date(after.expires_at).toISOString().slice(0, 10) : undefined;
    const m = statusMail(await localeOf(deps, post), "live", { title, date }, mailFooter());
    mailed = await mailPost(deps, post, m, "self-post-approved", `sp-approved:${post.id}:${body.rev}`);
  } else {
    mailed = await mailDecision(deps, post, pk === "edit" ? "reject_edit" : pk === "renewal" ? "reject_renewal" : "reject", { title, reason, note, flagged: true }, `sp-rejected:${post.id}:${body.rev}`);
  }

  let followUp: Row | null = null;
  if (then === "suspend_poster") followUp = await suspendPoster(deps, o, String(post.author_user_id), reason, note);
  if (then === "ban_domain") followUp = await banDomain(deps, o, String(post.domain), reason as string, note);
  return { postId: post.id, status: after.status, liveRev: after.live_rev ?? null, mailed, ...(followUp ? { followUp } : {}) };
}

// ── admin-remove ─────────────────────────────────────────────────────────────

export async function adminRemove(deps: Deps, o: Owner, body: Row): Promise<Row> {
  if (!isDecisionReason(body.reason)) throw refuse(400, "bad_request", { field: "reason" });
  const note = noteOf(body.note);
  const post = await loadPost(deps, body.postId);
  const revs = await allRevisions(deps, [post.id]);
  const after = await move(deps, o, post, revs, { type: "remove" }, "remove", { removed_reason: body.reason }, body.reason, note);
  const mailed = await mailDecision(deps, post, "removed", { title: titleOf(post, revs), reason: body.reason, note }, `sp-removed:${post.id}`);
  return { postId: post.id, status: after.status, mailed };
}

// ── admin-suspend ────────────────────────────────────────────────────────────

async function suspendPoster(deps: Deps, o: Owner, userId: string, reason: unknown, note: string | null): Promise<Row> {
  const [poster] = await deps.db.select("self_post_posters", "*", [["user_id", "eq", userId]]);
  if (!poster) throw refuse(404, "not_found");
  const why = (isDecisionReason(reason) ? reason : noteOf(reason) ?? "owner").slice(0, 500);
  if (poster.status !== "suspended") {
    await deps.db.update("self_post_posters", { status: "suspended", suspended_reason: why, updated_at: nowIso(deps) }, [["user_id", "eq", userId]]);
    await ownerEvent(deps, o, { user_id: userId, action: "poster_suspend", from_status: "active", to_status: "suspended", reason_code: isDecisionReason(reason) ? reason : null, note: note ?? (isDecisionReason(reason) ? null : why) });
  }
  // Their live posts leave the board as suspended: the owner lifts (dismiss) or ends (uphold) each one.
  const live = await deps.db.select("self_posts", "*", [["author_user_id", "eq", userId], ["status", "eq", "live"]], { limit: 500 });
  const revs = await allRevisions(deps, live.map((p) => p.id));
  const off: string[] = [];
  for (const post of live) {
    try {
      await move(deps, o, post, revs.filter((r) => r.post_id === post.id), { type: "suspend" }, "suspend_with_poster", {}, isDecisionReason(reason) ? reason : null);
      off.push(post.id);
    } catch { /* one post that moved meanwhile never stops the rest */ }
  }
  let mailed = false;
  if (poster.status !== "suspended" && !poster.anonymised_at) {
    const [claim] = await deps.db.select("self_post_domains", "work_email", [["user_id", "eq", userId], ["status", "eq", "verified"]], { limit: 1 });
    const to = claim?.work_email ? String(claim.work_email) : deps.userEmail ? await deps.userEmail(userId).catch(() => null) : null;
    if (to) {
      const m = decisionMail(mailLocale(poster.locale), "suspended", { reason: isDecisionReason(reason) ? reason : null, note }, mailFooter());
      mailed = await queueMail(deps, { to, ...m, label: "self-post-suspended", idempotencyKey: `sp-suspended:${userId}:${nowIso(deps).slice(0, 13)}` }).catch(() => false);
    }
  }
  return { userId, status: "suspended", postsSuspended: off, mailed };
}

export async function adminSuspend(deps: Deps, o: Owner, body: Row): Promise<Row> {
  if (typeof body.userId !== "string" || !UUID.test(body.userId)) throw refuse(400, "bad_request", { field: "userId" });
  const note = noteOf(body.note);
  if (body.restore === true) {
    const [poster] = await deps.db.select("self_post_posters", "*", [["user_id", "eq", body.userId]]);
    if (!poster) throw refuse(404, "not_found");
    if (poster.status !== "suspended") throw refuse(409, "not_allowed", { reason: "the poster is not suspended" });
    await deps.db.update("self_post_posters", { status: "active", suspended_reason: null, updated_at: nowIso(deps) }, [["user_id", "eq", body.userId]]);
    await ownerEvent(deps, o, { user_id: body.userId, action: "poster_restore", from_status: "suspended", to_status: "active", note });
    // Their suspended posts stay off until the owner dismisses each (admin-report); an individual's live projects are listed again.
    await relistScope(deps, { authorId: body.userId }).catch(() => 0);
    return { userId: body.userId, status: "active" };
  }
  if (body.reason !== undefined && body.reason !== null && !isDecisionReason(body.reason)) throw refuse(400, "bad_request", { field: "reason" });
  return await suspendPoster(deps, o, body.userId, body.reason ?? null, note);
}

// ── admin-ban ────────────────────────────────────────────────────────────────

async function banDomain(deps: Deps, o: Owner, domain: string, reason: string, note: string | null): Promise<Row> {
  const [e] = await deps.db.select("self_post_employers", "*", [["domain", "eq", domain]]);
  if (!e) throw refuse(404, "not_found");
  if (e.status !== "banned") {
    await deps.db.update("self_post_employers", { status: "banned", banned_reason: reason, updated_at: nowIso(deps) }, [["domain", "eq", domain]]);
  }
  const [rule] = await deps.db.select("self_post_rules", "id", [["kind", "eq", "domain"], ["value", "eq", domain], ["removed_at", "is", null], ["effect", "eq", "refuse"]], { limit: 1 });
  if (!rule) await deps.db.insert("self_post_rules", { kind: "domain", value: domain, effect: "refuse", note: note ?? `ban: ${reason}`, added_by: signed(o) });
  await ownerEvent(deps, o, { domain, action: "domain_ban", from_status: e.status, to_status: "banned", reason_code: reason, note });

  const posts = await deps.db.select("self_posts", "*", [["domain", "eq", domain], ["status", "in", ["live", "waiting_review", "suspended"]]], { limit: 1_000 });
  const revs = await allRevisions(deps, posts.map((p) => p.id));
  const removed: string[] = [];
  const authors = new Map<string, Row>();
  for (const post of posts) {
    try {
      await move(deps, o, post, revs.filter((r) => r.post_id === post.id), { type: "remove" }, "remove_with_ban", { removed_reason: reason }, reason);
      removed.push(post.id);
      authors.set(String(post.author_user_id), post);
    } catch { /* moved meanwhile: the next ban or reconcile sees it */ }
  }
  let mailed = 0;
  for (const post of authors.values()) {
    if (await mailDecision(deps, post, "banned", { domain, reason, note }, `sp-banned:${domain}:${post.author_user_id}`)) mailed++;
  }
  return { domain, status: "banned", removed, mailed };
}

export async function adminBan(deps: Deps, o: Owner, body: Row): Promise<Row> {
  const domain = typeof body.domain === "string" ? body.domain.trim().toLowerCase() : "";
  if (!DOMAIN.test(domain) || domain.length > 253 || domain === TEST_DOMAIN) throw refuse(400, "bad_request", { field: "domain" });
  const note = noteOf(body.note);
  if (body.unban === true) {
    const [e] = await deps.db.select("self_post_employers", "*", [["domain", "eq", domain]]);
    if (!e) throw refuse(404, "not_found");
    if (e.status !== "banned") throw refuse(409, "not_allowed", { reason: "the domain is not banned" });
    await deps.db.update("self_post_employers", { status: "active", banned_reason: null, updated_at: nowIso(deps) }, [["domain", "eq", domain]]);
    await deps.db.update("self_post_rules", { removed_at: nowIso(deps) }, [["kind", "eq", "domain"], ["value", "eq", domain], ["removed_at", "is", null]]);
    // Removed posts stay removed (terminal): the employer posts afresh, through every rule.
    await ownerEvent(deps, o, { domain, action: "domain_unban", from_status: "banned", to_status: "active", note });
    return { domain, status: "active" };
  }
  if (!isDecisionReason(body.reason)) throw refuse(400, "bad_request", { field: "reason" });
  return await banDomain(deps, o, domain, body.reason, note);
}

// ── admin-employer ───────────────────────────────────────────────────────────

export async function adminEmployer(deps: Deps, o: Owner, body: Row): Promise<Row> {
  const domain = typeof body.domain === "string" ? body.domain.trim().toLowerCase() : "";
  if (!DOMAIN.test(domain) || domain === TEST_DOMAIN) throw refuse(400, "bad_request", { field: "domain" });
  const [e] = await deps.db.select("self_post_employers", "*", [["domain", "eq", domain]]);
  if (!e) throw refuse(404, "not_found");
  if (e.status === "banned") throw refuse(409, "domain_banned", { reason: "unban it first (admin-ban)" });
  const patch: Row = {};
  const said: string[] = [];
  if (body.isAgency !== undefined) {
    if (typeof body.isAgency !== "boolean") throw refuse(400, "bad_request", { field: "isAgency" });
    if (body.isAgency !== e.is_agency) { patch.is_agency = body.isAgency; patch.agency_basis = "owner"; said.push(`agency ${body.isAgency ? "on" : "off"}`); }
  }
  if (body.displayName !== undefined) {
    const name = typeof body.displayName === "string" ? body.displayName.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim() : "";
    if (name.length < 1 || name.length > 120) throw refuse(400, "bad_request", { field: "displayName" });
    if (name !== e.display_name) { patch.display_name = name; said.push(`name "${e.display_name}" -> "${name}"`); }
    if (e.proposed_display_name) patch.proposed_display_name = null;
  }
  if (body.status !== undefined) {
    if (body.status !== "active" && body.status !== "held") throw refuse(400, "bad_request", { field: "status" });
    if (body.status !== e.status) { patch.status = body.status; said.push(`status ${e.status} -> ${body.status}`); }
  }
  if (!Object.keys(patch).length) return { domain, changed: false };
  patch.updated_at = nowIso(deps);
  await deps.db.update("self_post_employers", patch, [["domain", "eq", domain]]);
  await ownerEvent(deps, o, { domain, action: "employer_edit", from_status: e.status, to_status: patch.status ?? e.status, note: said.join("; ").slice(0, 2000) });
  // R1's trigger unlisted the domain's projects on any of these changes; list the live ones again (a held employer stays off).
  const relisted = await relistScope(deps, { domain }).catch(() => 0);
  const roles = await deps.db.select("self_posts", "id", [["domain", "eq", domain], ["status", "eq", "live"], ["kind", "eq", "role"]], { limit: 500 });
  for (let i = 0; i < roles.length; i += 50) await boardSync(deps, roles.slice(i, i + 50).map((r) => r.id));
  return { domain, changed: true, relisted, rolesSynced: roles.length };
}

// ── admin-report ─────────────────────────────────────────────────────────────

export async function adminReport(deps: Deps, o: Owner, body: Row): Promise<Row> {
  const verdict = body.verdict === "dismiss" ? "dismiss" : body.verdict === "uphold" ? "uphold" : null;
  if (!verdict) throw refuse(400, "bad_request", { field: "verdict" });
  if (verdict === "uphold" && !isDecisionReason(body.reason)) throw refuse(400, "bad_request", { field: "reason" });
  const note = noteOf(body.note);
  const post = await loadPost(deps, body.postId);
  const revs = await allRevisions(deps, [post.id]);
  const open = await deps.db.select("self_post_reports", "id", [["post_id", "eq", post.id], ["status", "eq", "open"]], { limit: 500 });
  let after = post;
  if (verdict === "dismiss") {
    if (post.status === "suspended") {
      // Back on the board only for an author who still stands (review R2: never an anonymised author) at a domain not banned.
      await authorStanding(deps, post);
      after = await move(deps, o, post, revs, { type: "dismiss", now: nowIso(deps) }, "dismiss", {}, null, note);
    } else if (!open.length) throw refuse(409, "not_allowed", { reason: "no open report and not suspended" });
  } else {
    const ev: PostEvent = post.status === "suspended" ? { type: "uphold" } : { type: "remove" };
    after = await move(deps, o, post, revs, ev, "uphold", { removed_reason: body.reason }, body.reason, note);
  }
  const handled = open.length
    ? (await deps.db.update("self_post_reports", { status: verdict === "dismiss" ? "dismissed" : "upheld", handled_at: nowIso(deps) }, [["post_id", "eq", post.id], ["status", "eq", "open"]])).length
    : 0;
  if (handled) await ownerEvent(deps, o, { post_id: post.id, domain: post.domain, action: `reports_${verdict === "dismiss" ? "dismissed" : "upheld"}`, note: `${handled} report(s)` });
  let mailed = false;
  if (verdict === "uphold") mailed = await mailDecision(deps, post, "removed", { title: titleOf(post, revs), reason: body.reason, note }, `sp-removed:${post.id}`);
  let followUp: Row | null = null;
  if (verdict === "uphold" && body.suspendPoster === true) followUp = await suspendPoster(deps, o, String(post.author_user_id), body.reason, note);
  return { postId: post.id, status: after.status, reportsHandled: handled, mailed, ...(followUp ? { followUp } : {}) };
}

// ── admin-rules ──────────────────────────────────────────────────────────────

const RULE_KINDS = ["phrase", "host", "domain", "email"] as const;

export async function adminRules(deps: Deps, o: Owner, body: Row): Promise<Row> {
  const op = body.op ?? "list";
  if (op === "list") {
    return { rules: await deps.db.select("self_post_rules", "*", [], { order: { col: "added_at", asc: false }, limit: 1_000 }) };
  }
  if (op === "add") {
    if (!(RULE_KINDS as readonly string[]).includes(body.kind)) throw refuse(400, "bad_request", { field: "kind" });
    if (body.effect !== "refuse" && body.effect !== "flag") throw refuse(400, "bad_request", { field: "effect" });
    const raw = typeof body.value === "string" ? body.value.replace(/[\u0000-\u001f\u007f]+/g, " ").trim() : "";
    const value = body.kind === "phrase" ? raw.replace(/\s+/g, " ") : raw.toLowerCase();
    if (value.length < 1 || value.length > 500) throw refuse(400, "bad_request", { field: "value" });
    if ((body.kind === "host" || body.kind === "domain") && !DOMAIN.test(value)) throw refuse(400, "bad_request", { field: "value" });
    if (body.kind === "email" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) throw refuse(400, "bad_request", { field: "value" });
    const locale = body.locale === undefined || body.locale === null || body.locale === "" ? null : String(body.locale);
    if (locale !== null && !/^[a-z]{2}(-[A-Z]{2})?$/.test(locale)) throw refuse(400, "bad_request", { field: "locale" });
    const row = await deps.db.insert("self_post_rules", { kind: body.kind, value, effect: body.effect, locale, note: noteOf(body.note), added_by: signed(o) });
    if (!row) throw new Unavailable("rule insert");
    await ownerEvent(deps, o, { action: "rule_add", reason_code: `${body.kind}:${body.effect}`, note: value.slice(0, 500) });
    return { rule: row };
  }
  if (op === "remove") {
    if (typeof body.id !== "string" || !UUID.test(body.id)) throw refuse(400, "bad_request", { field: "id" });
    const [row] = await deps.db.update("self_post_rules", { removed_at: nowIso(deps) }, [["id", "eq", body.id], ["removed_at", "is", null]]);
    if (!row) throw refuse(404, "not_found");
    await ownerEvent(deps, o, { action: "rule_remove", reason_code: `${row.kind}:${row.effect}`, note: String(row.value).slice(0, 500) });
    return { rule: row };
  }
  throw refuse(400, "bad_request", { field: "op" });
}

// ── admin-recheck ────────────────────────────────────────────────────────────

/**
 * Today's rules over live posts, a page at a time (the owner's button calls it
 * again with `after` until `next` is null). A post the rules now REFUSE leaves
 * the board as suspended, for the owner to dismiss or uphold; a post they now
 * only FLAG stays live and is listed (design §5 tab 5).
 */
export async function adminRecheck(deps: Deps, o: Owner, body: Row): Promise<Row> {
  const limit = Number.isInteger(body.limit) && body.limit >= 1 && body.limit <= 20 ? body.limit : 10;
  const filters: Filter[] = [["status", "eq", "live"]];
  if (body.after !== undefined && body.after !== null) {
    if (typeof body.after !== "string" || !UUID.test(body.after)) throw refuse(400, "bad_request", { field: "after" });
    filters.push(["id", "gt", body.after]);
  }
  const posts = await deps.db.select("self_posts", "*", filters, { order: { col: "id", asc: true }, limit });
  const revs = await allRevisions(deps, posts.map((p) => p.id));
  const flagged: Row[] = [], suspended: Row[] = [], failed: string[] = [];
  for (const post of posts) {
    try {
      const mine = revs.filter((r) => r.post_id === post.id);
      const live = mine.find((r) => r.rev === post.live_rev);
      if (!live) { failed.push(post.id); continue; }
      const fields = readFields(stripMeta(live.fields), post.kind);
      const [poster] = await deps.db.select("self_post_posters", "*", [["user_id", "eq", post.author_user_id]]);
      let who: Who, employer: Row | null = null;
      if (post.domain) {
        [employer] = await deps.db.select("self_post_employers", "*", [["domain", "eq", post.domain]]);
        const [claim] = await deps.db.select("self_post_domains", "work_email", [["user_id", "eq", post.author_user_id], ["domain", "eq", post.domain]]);
        who = { kind: employer?.is_agency ? "agency" : "company", domain: post.domain, displayName: String(employer?.display_name ?? ""), status: poster?.status === "suspended" ? "suspended" : "active", authorId: post.author_user_id, workEmail: claim?.work_email ?? null };
      } else {
        const provenEmail = deps.userEmail ? await deps.userEmail(String(post.author_user_id)).catch(() => null) : null;
        who = { kind: "individual", displayName: String(poster?.individual_name ?? ""), status: poster?.status === "suspended" ? "suspended" : "active", authorId: post.author_user_id, provenEmail };
      }
      const facts = await gatherFacts(deps, {
        who, employer: employer ?? null, postId: post.id, fields: fields as PostFields,
        firstPostByAccount: await firstPostByAccount(deps, post.author_user_id, post.id),
        ...(who.kind === "individual" ? { priorProjects: await priorProjects(deps, post.author_user_id, post.id) } : {}),
      });
      const out = runChecks(fields as PostFields, facts);
      const rules = out.results.filter((r) => r.outcome !== "pass").map((r) => ({ rule: r.rule, outcome: r.outcome, evidence: r.evidence.slice(0, 3) }));
      if (out.outcome === "refused") {
        await move(deps, o, post, mine, { type: "suspend" }, "recheck_suspend", {}, rules.filter((r) => r.outcome === "refuse").map((r) => r.rule).join(",").slice(0, 60), `final host ${finalHost(facts) ?? "unknown"}`);
        suspended.push({ postId: post.id, title: fields.title, rules });
      } else if (out.outcome === "flagged") {
        flagged.push({ postId: post.id, title: fields.title, rules });
      }
    } catch {
      failed.push(post.id);
    }
  }
  const next = posts.length === limit ? posts[posts.length - 1].id : null;
  await ownerEvent(deps, o, { action: "recheck", note: `checked ${posts.length}; suspended ${suspended.length}; flagged ${flagged.length}; failed ${failed.length}` });
  return { checked: posts.length, suspended, flagged, failed, next };
}

// ── admin-audit ──────────────────────────────────────────────────────────────

export async function adminAudit(deps: Deps, body: Row): Promise<Row> {
  const filters: Filter[] = [];
  if (body.postId !== undefined) {
    if (typeof body.postId !== "string" || !UUID.test(body.postId)) throw refuse(400, "bad_request", { field: "postId" });
    filters.push(["post_id", "eq", body.postId]);
  }
  if (body.domain !== undefined) {
    const d = typeof body.domain === "string" ? body.domain.trim().toLowerCase() : "";
    if (!DOMAIN.test(d)) throw refuse(400, "bad_request", { field: "domain" });
    filters.push(["domain", "eq", d]);
  }
  if (body.userId !== undefined) {
    if (typeof body.userId !== "string" || !UUID.test(body.userId)) throw refuse(400, "bad_request", { field: "userId" });
    filters.push(["user_id", "eq", body.userId]);
  }
  if (body.actor !== undefined) {
    if (!["poster", "colleague", "owner", "system", "reporter"].includes(body.actor)) throw refuse(400, "bad_request", { field: "actor" });
    filters.push(["actor", "eq", body.actor]);
  }
  if (body.before !== undefined) {
    if (!Number.isSafeInteger(body.before) || body.before < 1) throw refuse(400, "bad_request", { field: "before" });
    filters.push(["id", "lt", body.before]);
  }
  const limit = Number.isInteger(body.limit) && body.limit >= 1 && body.limit <= 200 ? body.limit : 100;
  const events = await deps.db.select("self_post_events", "*", filters, { order: { col: "id", asc: false }, limit });
  return { events, next: events.length === limit ? events[events.length - 1].id : null };
}

// ── the router ───────────────────────────────────────────────────────────────

export async function adminAction(deps: Deps, o: Owner, action: AdminAction, body: Row): Promise<Row> {
  switch (action) {
    case "admin-list": return await adminList(deps, body);
    case "admin-decide": return await adminDecide(deps, o, body);
    case "admin-remove": return await adminRemove(deps, o, body);
    case "admin-suspend": return await adminSuspend(deps, o, body);
    case "admin-ban": return await adminBan(deps, o, body);
    case "admin-employer": return await adminEmployer(deps, o, body);
    case "admin-report": return await adminReport(deps, o, body);
    case "admin-rules": return await adminRules(deps, o, body);
    case "admin-recheck": return await adminRecheck(deps, o, body);
    case "admin-audit": return await adminAudit(deps, body);
  }
  throw refuse(400, "bad_request");
}
