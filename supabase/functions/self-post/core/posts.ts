/**
 * POSTS: DRAFT, SUBMIT, EDIT, RENEW, CLOSE, WITHDRAW (self-post R2; design
 * §2.3-§2.4, §4.1 the binding state machine, §12; r1.md "what R2 must do").
 *
 * The state machine is R3's pure `nextState`; this file only reads a post into
 * its PostState, runs the checks with the facts gathered for it, stores the
 * submission as a revision, and writes the state nextState returned. R1's
 * triggers refuse any write that breaks the shape (a live revision that was not
 * clean or approved, a post at a domain the author holds no verified claim on,
 * dates that move the wrong way), so a bug here fails loudly, never quietly.
 *
 * ORDER OF EVERY WRITE: the revision first (live_rev / pending_rev are foreign
 * keys to it), then ONE update of the post (status, revisions and dates move
 * together), then the projection: a live project's rb_projects row is written
 * again (R1's triggers drop it on every change that could make it stale), and
 * a role's board row is asked for through job-board's self-post-sync (R4),
 * whose pass-end reconcile heals a missed call.
 *
 * WHO MAY ACT. The author always; for a company or agency post, also any
 * account holding a CURRENT (≤ 180 days) verified claim at the domain (review
 * L3: colleagues may edit, renew and close; logged as `colleague`). An
 * individual's post: the author only. Creating, editing or renewing needs a
 * current proof; nobody else's post is ever visible.
 */
import { runChecks, REVIEWABLE_RULES } from "../checks/index.ts";
import { nextState, type PostEvent, type PostState, type Transition } from "../checks/state.ts";
import type { CheckOutput, PostFields, PostKind } from "../checks/types.ts";
import {
  DURATION_TO_DB, INDIVIDUAL_LIVE_CAP, INDIVIDUAL_MONTH_CAP, LIMITS, LIVE_CAP_AGENCY, LIVE_CAP_DIRECT, MAX_DRAFT_BYTES,
  SELF_POST_TERMS_VERSION, SITE, AI_WORK_TYPES, TEST_AUTHOR, TEST_DOMAIN, TEST_TOKEN,
} from "./config.ts";
import { type Caller, type Deps, Refusal, Unavailable, logEvent, mailFooter, nowIso, queueMail, refuse, secretOf, take } from "./ctx.ts";
import type { Filter, Row } from "./db.ts";
import { finalHost, gatherFacts, type Who } from "./facts.ts";
import { payColumns, projectExtrasProblem, readFields, type ServerFields } from "./fields.ts";
import { mailLocale, statusMail } from "./mail-copy.ts";
import { DAY_MS, postKey, sha256Hex } from "./util.ts";
import { claimView, individualProvenEmail, individualView, proofCurrent } from "./verify.ts";
import { flaggedRules, noteOwner } from "./owner-note.ts";

// ── reading ──────────────────────────────────────────────────────────────────

export async function posterOf(deps: Deps, userId: string): Promise<Row | null> {
  const [p] = await deps.db.select("self_post_posters", "*", [["user_id", "eq", userId]]);
  return p ?? null;
}

/** A poster who ticked the CURRENT terms and is not suspended, or the refusal that says which. */
export async function activePoster(deps: Deps, userId: string): Promise<Row> {
  const p = await posterOf(deps, userId);
  if (!p || p.anonymised_at) throw refuse(403, "terms_required");
  if (p.status === "suspended") throw refuse(403, "poster_suspended");
  if (p.terms_version !== SELF_POST_TERMS_VERSION) throw refuse(403, "terms_required");
  return p;
}

async function claimsOf(deps: Deps, userId: string): Promise<Row[]> {
  return await deps.db.select("self_post_domains", "*", [["user_id", "eq", userId]], { limit: 100 });
}

interface Access {
  post: Row;
  role: "author" | "colleague";
  /** The caller's own claim at the post's domain (company/agency posts). */
  claim: Row | null;
}

async function access(deps: Deps, caller: Caller, postId: unknown): Promise<Access> {
  if (typeof postId !== "string" || !/^[0-9a-f-]{36}$/i.test(postId)) throw refuse(404, "not_found");
  const [post] = await deps.db.select("self_posts", "*", [["id", "eq", postId]]);
  if (!post || post.status === "test") throw refuse(404, "not_found");
  let claim: Row | null = null;
  if (post.domain) {
    [claim] = await deps.db.select("self_post_domains", "*", [["user_id", "eq", caller.user.id], ["domain", "eq", post.domain]]);
    claim ??= null;
  }
  if (post.author_user_id === caller.user.id) return { post, role: "author", claim };
  // A colleague: a current verified claim at the domain; never someone else's draft.
  if (post.domain && proofCurrent(claim, deps.now().getTime()) && post.status !== "draft") return { post, role: "colleague", claim };
  throw refuse(404, "not_found");
}

export async function revisions(deps: Deps, postIds: string[]): Promise<Row[]> {
  if (!postIds.length) return [];
  return await deps.db.select("self_post_revisions", "post_id, rev, fields, outcome, decision, decision_reason, checks, created_at", [["post_id", "in", postIds]], { order: { col: "rev", asc: false }, limit: 5_000 });
}

export const stripMeta = (f: Row | null | undefined): Row => {
  if (!f || typeof f !== "object") return {};
  const { _meta: _m, reviewRequest: _r, ...rest } = f as Row;
  return rest;
};

export function publicPath(post: Row, token: string | null): string | null {
  if (post.status !== "live" || !token) return null;
  return post.kind === "project" ? `/projects/${token}/${post.key}` : `/jobs/posting/rb/${token}/${post.key}`;
}

interface Names { employers: Map<string, Row>; individuals: Map<string, Row> }

export async function namesFor(deps: Deps, posts: Row[]): Promise<Names> {
  const domains = [...new Set(posts.map((p) => p.domain).filter(Boolean))] as string[];
  const authors = [...new Set(posts.filter((p) => !p.domain).map((p) => p.author_user_id))] as string[];
  const employers = domains.length ? await deps.db.select("self_post_employers", "*", [["domain", "in", domains]]) : [];
  const individuals = authors.length ? await deps.db.select("self_post_posters", "user_id, individual_token, individual_name, status", [["user_id", "in", authors]]) : [];
  return { employers: new Map(employers.map((e) => [e.domain, e])), individuals: new Map(individuals.map((i) => [i.user_id, i])) };
}

export function summary(post: Row, revs: Row[], names: Names, me: string): Row {
  const mine = revs.filter((r) => r.post_id === post.id);
  const live = mine.find((r) => r.rev === post.live_rev);
  const pending = mine.find((r) => r.rev === post.pending_rev);
  const newest = mine[0];
  const draftTitle = typeof post.draft?.title === "string" ? post.draft.title : "";
  const title = String((post.status === "draft" && draftTitle) || live?.fields?.title || pending?.fields?.title || newest?.fields?.title || draftTitle || "").slice(0, 200);
  const e = post.domain ? names.employers.get(post.domain) : null;
  const ind = !post.domain ? names.individuals.get(post.author_user_id) : null;
  const token = e?.token ?? ind?.individual_token ?? null;
  const decided = mine.find((r) => r.decision === "rejected");
  const pk = pending?.fields?._meta?.submission;
  return {
    id: post.id,
    key: post.key,
    kind: post.kind,
    posterKind: post.poster_kind,
    domain: post.domain ?? null,
    displayName: e?.display_name ?? ind?.individual_name ?? "",
    title,
    status: post.status,
    pendingKind: post.pending_rev ? (pk === "edit" || pk === "renewal" || pk === "submit" ? pk : post.status === "live" ? "edit" : "submit") : null,
    postedAt: post.posted_at ?? null,
    firstPostedAt: post.first_posted_at ?? null,
    expiresAt: post.expires_at ?? null,
    renewals: Number(post.renewals ?? 0),
    closedAt: post.closed_at ?? null,
    closeReason: post.close_reason ?? null,
    decisionReason: post.status === "removed" ? (post.removed_reason ?? null) : post.status === "rejected" ? (decided?.decision_reason ?? null) : null,
    publicPath: publicPath(post, token),
    byMe: post.author_user_id === me,
    updatedAt: post.updated_at,
  };
}

async function summaryOf(deps: Deps, post: Row, me: string): Promise<Row> {
  return summary(post, await revisions(deps, [post.id]), await namesFor(deps, [post]), me);
}

/** The refusals the poster sees (refuse outcomes only; flags stay with the owner). Same mapping as api.ts posterRefusals. */
export function posterRefusals(out: Pick<CheckOutput, "results">): Row[] {
  return out.results.filter((r) => r.outcome === "refuse").map((r) => ({
    rule: r.rule, reviewable: REVIEWABLE_RULES.includes(r.rule),
    evidence: r.evidence.map((e) => ({ detail: e.detail, ...(e.match ? { match: e.match } : {}) })),
  }));
}

// ── me, terms ────────────────────────────────────────────────────────────────

function profile(p: Row | null): Row | null {
  if (!p) return null;
  return {
    termsAccepted: !p.anonymised_at && !!p.terms_accepted_at,
    termsVersion: p.terms_version ?? null,
    currentTermsVersion: SELF_POST_TERMS_VERSION,
    status: p.status,
    suspendedReason: p.suspended_reason ?? null,
  };
}

export async function me(deps: Deps, caller: Caller): Promise<Row> {
  const p = await posterOf(deps, caller.user.id);
  if (p?.status === "suspended") throw refuse(403, "poster_suspended");
  const claims = (await claimsOf(deps, caller.user.id)).filter((c) => !c.anonymised_at && c.work_email);
  const domains: Row[] = [];
  for (const c of claims) domains.push(await claimView(deps, c));
  return {
    poster: p && !p.anonymised_at ? profile(p) : null,
    domains,
    individual: p?.individual_token && !p.anonymised_at ? await individualView(deps, caller, p) : null,
  };
}

export async function acceptTerms(deps: Deps, caller: Caller, body: Row): Promise<Row> {
  if (body.termsVersion !== SELF_POST_TERMS_VERSION) throw refuse(400, "terms_required", { currentTermsVersion: SELF_POST_TERMS_VERSION });
  const p = await posterOf(deps, caller.user.id);
  if (p?.status === "suspended") throw refuse(403, "poster_suspended");
  const now = nowIso(deps);
  const row = p
    ? (await deps.db.update("self_post_posters", { terms_version: SELF_POST_TERMS_VERSION, terms_accepted_at: now, updated_at: now }, [["user_id", "eq", caller.user.id]]))[0]
    : await deps.db.insert("self_post_posters", { user_id: caller.user.id, terms_version: SELF_POST_TERMS_VERSION, terms_accepted_at: now, locale: localeCol(body.locale) }, { ignoreConflictOn: "user_id" })
      ?? (await posterOf(deps, caller.user.id));
  if (!row) throw new Unavailable("poster insert");
  await logEvent(deps, { user_id: caller.user.id, actor: "poster", action: "terms_accepted", reason_code: SELF_POST_TERMS_VERSION });
  return { poster: profile(row) };
}

const localeCol = (raw: unknown): string | null => {
  const m = typeof raw === "string" ? /^([a-z]{2})(?:-([A-Za-z]{2}))?$/.exec(raw.trim()) : null;
  return m ? (m[2] ? `${m[1]}-${m[2].toUpperCase()}` : m[1]) : null;
};

// ── drafts ───────────────────────────────────────────────────────────────────

/** What the form holds, stored as the post's draft: the read fields, never a review request. */
function draftOf(f: ServerFields): Row {
  const { reviewRequest: _r, ...rest } = f as Row;
  return rest;
}

export async function draftSave(deps: Deps, caller: Caller, body: Row, flags: { projectsOpen: boolean }): Promise<Row> {
  await activePoster(deps, caller.user.id);
  await take(deps, LIMITS.draftPerAccount, caller.user.id);
  if (JSON.stringify(body.fields ?? {}).length > MAX_DRAFT_BYTES) throw refuse(400, "bad_request", { field: "fields" });
  if (body.postId !== undefined && body.postId !== null) {
    const { post, role } = await access(deps, caller, body.postId);
    // The form copy is the author's own (review 8): a colleague edits by submitting.
    if (role !== "author") throw refuse(403, "bad_request", { reason: "author_only" });
    const fields = readFields(body.fields, post.kind);
    const patch: Row = { draft: draftOf(fields) };
    // A draft may still move to another domain the author holds a current proof at.
    if (post.status === "draft" && typeof body.domain === "string" && post.domain && body.domain !== post.domain) {
      const claim = await currentClaim(deps, caller.user.id, body.domain);
      const [e] = await deps.db.select("self_post_employers", "status", [["domain", "eq", claim.domain]]);
      if (!e) throw refuse(404, "not_found");
      if (e.status === "banned") throw refuse(403, "domain_banned");
      patch.domain = claim.domain;
    }
    const [row] = await deps.db.update("self_posts", patch, unchanged(post));
    if (!row) throw changedMeanwhile();
    return { postId: post.id, savedAt: row?.updated_at ?? nowIso(deps) };
  }
  const kind: PostKind = body.kind === "project" ? "project" : body.kind === "role" ? "role" : (() => { throw refuse(400, "bad_request", { field: "kind" }); })();
  if (kind === "project" && !flags.projectsOpen) throw refuse(403, "projects_closed");
  const fields = readFields(body.fields, kind);
  let domain: string | null = null;
  let posterKind: "company" | "agency" | "individual";
  if (typeof body.domain === "string" && body.domain) {
    const claim = await currentClaim(deps, caller.user.id, body.domain);
    const [e] = await deps.db.select("self_post_employers", "is_agency, status", [["domain", "eq", claim.domain]]);
    if (!e) throw refuse(404, "not_found");
    if (e.status === "banned") throw refuse(403, "domain_banned");
    domain = claim.domain;
    posterKind = e.is_agency ? "agency" : "company";
  } else {
    if (kind === "role") throw refuse(400, "individual_role");
    const p = await posterOf(deps, caller.user.id);
    if (!p?.individual_token) throw refuse(400, "bad_request", { field: "individual" });
    posterKind = "individual";
  }
  for (let i = 0; i < 4; i++) {
    try {
      const row = await deps.db.insert("self_posts", {
        key: postKey(), kind, poster_kind: posterKind, domain, author_user_id: caller.user.id, status: "draft",
        draft: draftOf(fields), terms_version: SELF_POST_TERMS_VERSION, locale: localeCol(body.locale), created_network: caller.network,
      });
      if (!row) throw new Unavailable("post insert");
      await logEvent(deps, { post_id: row.id, domain, user_id: caller.user.id, actor: "poster", action: "draft_created", to_status: "draft" });
      return { postId: row.id, savedAt: row.updated_at };
    } catch (e) {
      if ((e as { code?: string }).code === "23505" && /key/.test(String((e as Error).message))) continue; // a key collision: draw again
      throw e;
    }
  }
  throw new Unavailable("post key");
}

async function currentClaim(deps: Deps, userId: string, domainRaw: string): Promise<Row> {
  const domain = domainRaw.trim().toLowerCase();
  const [claim] = await deps.db.select("self_post_domains", "*", [["user_id", "eq", userId], ["domain", "eq", domain]]);
  if (!claim || claim.status !== "verified") throw refuse(404, "not_found");
  if (!proofCurrent(claim, deps.now().getTime())) throw refuse(403, "proof_lapsed");
  return claim;
}

// ── who is posting ───────────────────────────────────────────────────────────

interface Standing { who: Who; employer: Row | null; poster: Row; posterAuthor: Row | null }

/** The identity a post is judged under, refusing a lapsed proof, a banned domain or a suspended poster. */
async function standing(deps: Deps, caller: Caller, a: Access): Promise<Standing> {
  const poster = await activePoster(deps, caller.user.id);
  const post = a.post;
  if (post.domain) {
    if (!proofCurrent(a.claim, deps.now().getTime())) throw refuse(403, "proof_lapsed");
    const [employer] = await deps.db.select("self_post_employers", "*", [["domain", "eq", post.domain]]);
    if (!employer) throw refuse(404, "not_found");
    if (employer.status === "banned") throw refuse(403, "domain_banned");
    return {
      who: { kind: employer.is_agency ? "agency" : "company", domain: post.domain, displayName: employer.display_name, status: "active", authorId: post.author_user_id, workEmail: a.claim?.work_email ?? null },
      employer, poster, posterAuthor: null,
    };
  }
  // An individual's post: the author only (access() already enforced it).
  if (!poster.individual_token) throw refuse(403, "proof_lapsed");
  return {
    who: { kind: "individual", displayName: poster.individual_name, status: poster.status, authorId: post.author_user_id, provenEmail: await individualProvenEmail(deps, caller) },
    employer: null, poster, posterAuthor: poster,
  };
}

/** A refused transition's reason (read through `in`: the pages' typecheck runs without strict narrowing). */
const whyNot = (t: Transition): string => ("reason" in t ? t.reason : "");

// ── the state machine, against the rows ──────────────────────────────────────

export function stateOf(post: Row, revs: Row[], expiryDays: number): PostState {
  const pending = revs.find((r) => r.post_id === post.id && r.rev === post.pending_rev);
  const pk = pending?.fields?._meta?.submission;
  return {
    status: post.status,
    liveRev: post.live_rev ?? null,
    pendingRev: post.pending_rev ?? null,
    pendingKind: post.pending_rev ? (pk === "edit" || pk === "renewal" || pk === "submit" ? pk : post.status === "live" ? "edit" : "submit") : null,
    expiryDays,
    expiresAt: post.expires_at ? new Date(post.expires_at).toISOString() : null,
    postedAt: post.posted_at ? new Date(post.posted_at).toISOString() : null,
    firstPostedAt: post.first_posted_at ? new Date(post.first_posted_at).toISOString() : null,
    renewals: Number(post.renewals ?? 0),
    closeReason: post.close_reason ?? null,
  };
}

/**
 * The post exactly as it was read (review 3): a move written while the owner removed or suspended the post,
 * or while another submission moved it, matches no row and is answered 409, never written over it.
 */
export function unchanged(post: Row): Filter[] {
  const same = (c: string): Filter => (post[c] === null || post[c] === undefined ? [c, "is", null] : [c, "eq", post[c]]);
  return [["id", "eq", post.id], ["status", "eq", post.status], same("live_rev"), same("pending_rev"), ["renewals", "eq", post.renewals ?? 0]];
}
const changedMeanwhile = () => refuse(409, "bad_request", { reason: "the post changed while this was sent: load it again" });

/** The one update that moves a post: status, revisions and dates together. */
export function patchFor(post: Row, s: PostState, nowIsoStr: string): Row {
  const patch: Row = {
    status: s.status, live_rev: s.liveRev, pending_rev: s.pendingRev, posted_at: s.postedAt, first_posted_at: s.firstPostedAt,
    expires_at: s.expiresAt, renewals: s.renewals,
  };
  if (s.status === "live" && !post.first_seen) patch.first_seen = nowIsoStr;
  if (s.status === "closed" && post.status !== "closed") { patch.closed_at = nowIsoStr; patch.close_reason = s.closeReason ?? null; }
  return patch;
}

export const allowedExpiry = (n: unknown) => (n === 7 || n === 14 || n === 30 ? n : 30);

async function nextRev(deps: Deps, postId: string): Promise<number> {
  const [last] = await deps.db.select("self_post_revisions", "rev", [["post_id", "eq", postId]], { order: { col: "rev", asc: false }, limit: 1 });
  return Number(last?.rev ?? 0) + 1;
}

/** Store one submission. A refused revision keeps its raw pay in fields; R1 refuses pay columns that are not sane. */
async function storeRevision(deps: Deps, caller: Caller, a: Access, fields: ServerFields, out: CheckOutput, facts: { finalHost: string | null }, submission: "submit" | "edit" | "renewal"): Promise<{ rev: number; outcome: CheckOutput["outcome"] }> {
  const pay = payColumns(fields);
  let outcome = out.outcome;
  // A clean or flagged revision must carry sane pay (R1); P1/PB1 refuse one that does not, so this only ever agrees.
  if (!pay && outcome !== "refused") outcome = "refused";
  const row = {
    post_id: a.post.id, kind: a.post.kind,
    fields: { ...fields, _meta: { simhash: out.simhash, plainTextLinks: out.plainTextLinks, submission, checksVersion: out.version } },
    ...(pay ?? { pay_min: null, pay_max: null, pay_currency: null, pay_period: null }),
    apply_final_host: facts.finalHost,
    checks: out.results,
    checks_version: out.version,
    outcome,
    // The note stays in fields.reviewRequest only, which delete-account can redact; R1 freezes review_note (review 4).
    review_note: null,
    submitted_by: caller.user.id,
    submitted_as: a.role === "author" ? "poster" : "colleague",
  };
  for (let i = 0; i < 3; i++) {
    const rev = await nextRev(deps, a.post.id);
    try {
      await deps.db.insert("self_post_revisions", { ...row, rev });
      return { rev, outcome };
    } catch (e) {
      if ((e as { code?: string }).code === "23505") continue; // two submissions raced for the number
      throw e;
    }
  }
  throw new Unavailable("revision number");
}

// ── projections ──────────────────────────────────────────────────────────────

/** rb_projects for one live project, exactly as R1's trigger wants it (the live revision, the poster's name and token). */
export async function relistProject(deps: Deps, postId: string): Promise<boolean> {
  const [post] = await deps.db.select("self_posts", "*", [["id", "eq", postId]]);
  if (!post || post.kind !== "project" || post.status !== "live" || !post.live_rev) return false;
  const [rev] = await deps.db.select("self_post_revisions", "*", [["post_id", "eq", postId], ["rev", "eq", post.live_rev]]);
  if (!rev) return false;
  let token: string | null = null, name: string | null = null, profileUrl: string | null = null;
  if (post.domain) {
    const [e] = await deps.db.select("self_post_employers", "token, display_name, status", [["domain", "eq", post.domain]]);
    if (!e || e.status !== "active") return false; // a held or banned employer stays off until the owner decides
    token = e.token; name = e.display_name;
  } else {
    const [p] = await deps.db.select("self_post_posters", "individual_token, individual_name, individual_profile_url, status, anonymised_at", [["user_id", "eq", post.author_user_id]]);
    if (!p || p.status !== "active" || p.anonymised_at || !p.individual_token) return false;
    token = p.individual_token; name = p.individual_name; profileUrl = p.individual_profile_url ?? null;
  }
  const f = rev.fields as Row;
  const workType = String(f.project?.workType ?? "");
  const skills = [...(f.project?.skills ?? []), ...(f.project?.freeTags ?? [])].map(String).slice(0, 11);
  const remote = f.workMode === "remote";
  const row = {
    id: post.id, key: post.key, token, poster_kind: post.poster_kind, display_name: name, domain: post.domain ?? null, profile_url: profileUrl,
    title: f.title, description: f.description,
    work_kind: (AI_WORK_TYPES as readonly string[]).includes(workType) ? "ai" : "other", work_type: workType, skills,
    budget_min: rev.pay_min, budget_max: rev.pay_max, budget_currency: rev.pay_currency, budget_period: rev.pay_period,
    budget_bonus: f.budget?.deliveryBonus === true, budget_note: typeof f.budget?.note === "string" && f.budget.note.trim() ? String(f.budget.note).slice(0, 200) : null,
    duration: DURATION_TO_DB[String(f.duration)] ?? null,
    start_date: f.project?.startDate ?? null,
    hours_per_week: typeof f.hoursPerWeek === "number" && Number.isInteger(f.hoursPerWeek) && f.hoursPerWeek >= 1 && f.hoursPerWeek <= 80 ? f.hoursPerWeek : null,
    work_mode: f.workMode, country: remote ? null : (f.country ?? null), city: remote ? null : (typeof f.city === "string" ? f.city.trim().slice(0, 120) || null : null),
    timezone_overlap: typeof f.project?.timezone === "string" && f.project.timezone.trim() ? String(f.project.timezone).trim().slice(0, 60) : null,
    respond_by: f.apply?.url ? "url" : "email",
    respond_url: f.apply?.url ? String(f.apply.url).trim() : null,
    posted_at: post.posted_at, first_posted_at: post.first_posted_at, expires_at: post.expires_at, renewals: post.renewals,
    updated_at: nowIso(deps),
  };
  await deps.db.upsert("rb_projects", row, "id");
  return true;
}

/** Every live project of a domain or an individual, listed again (after a change R1's triggers unlisted them for). */
export async function relistScope(deps: Deps, scope: { domain?: string; authorId?: string }): Promise<number> {
  const filters: Array<[string, "eq", unknown]> = scope.domain ? [["domain", "eq", scope.domain]] : [["author_user_id", "eq", scope.authorId], ["poster_kind", "eq", "individual"]];
  const live = await deps.db.select("self_posts", "id", [...filters, ["kind", "eq", "project"], ["status", "eq", "live"]], { limit: 500 });
  let n = 0;
  for (const p of live) if (await relistProject(deps, p.id).catch(() => false)) n++;
  return n;
}

/** job-board's chain key (job-board/index.ts chainKey): the same derivation, so only our own servers hold it. */
async function boardChainKey(deps: Deps): Promise<string> {
  return (await sha256Hex(`${deps.env("SUPABASE_SERVICE_ROLE_KEY") ?? ""}:board-chain`)).slice(0, 32);
}

/** Ask job-board to project (or remove) these roles now (R4's self-post-sync). Best effort: its pass-end reconcile heals a miss. */
export async function boardSync(deps: Deps, ids: string[]): Promise<boolean> {
  const url = (deps.env("SUPABASE_URL") ?? "").replace(/\/+$/, "");
  const key = deps.env("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!url || !key || !ids.length) return false;
  try {
    const r = await deps.fetch(`${url}/functions/v1/job-board`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}`, apikey: key },
      body: JSON.stringify({ action: "self-post-sync", ids: ids.slice(0, 50), chainKey: await boardChainKey(deps) }),
      signal: AbortSignal.timeout(5_000),
    });
    await r.body?.cancel().catch(() => {});
    return r.ok;
  } catch {
    return false;
  }
}

export async function project(deps: Deps, before: Row, after: Row): Promise<void> {
  if (after.kind === "project") {
    // The post's own move is already stored; a listing that could not be written is logged, never a failed answer.
    if (after.status === "live") {
      const ok = await relistProject(deps, after.id).catch(() => false);
      if (!ok) await logEvent(deps, { post_id: after.id, domain: after.domain, actor: "system", action: "project_listing_failed", to_status: after.status }).catch(() => null);
    }
    return;
  }
  const moved = before.status !== after.status || before.live_rev !== after.live_rev || String(before.posted_at) !== String(after.posted_at) || String(before.expires_at) !== String(after.expires_at);
  if (moved && (before.status === "live" || after.status === "live")) {
    const ok = await boardSync(deps, [after.id]);
    if (!ok) await logEvent(deps, { post_id: after.id, domain: after.domain, actor: "system", action: "board_sync_deferred", to_status: after.status }).catch(() => null);
  }
}

// ── submit / edit / renew ────────────────────────────────────────────────────

async function mailPoster(deps: Deps, caller: Caller, st: Standing, post: Row, kind: "live" | "waiting", title: string): Promise<void> {
  const to = st.who.kind === "individual" ? st.who.provenEmail : st.who.workEmail;
  if (!to) return;
  const loc = mailLocale(post.locale ?? st.poster.locale);
  const date = post.expires_at ? new Date(post.expires_at).toISOString().slice(0, 10) : undefined;
  const m = statusMail(loc, kind, { title, date }, mailFooter());
  await queueMail(deps, { to, ...m, label: kind === "live" ? "self-post-live" : "self-post-waiting", idempotencyKey: `sp-${kind}:${post.id}:${post.updated_at}` }).catch(() => false);
  void caller;
}

async function limitsForSubmission(deps: Deps, caller: Caller, st: Standing, a: Access): Promise<void> {
  await take(deps, LIMITS.submitPerAccount, caller.user.id);
  await take(deps, LIMITS.submitPerNetwork, caller.network);
  const post = a.post;
  const neverShown = !post.first_posted_at && post.status !== "live";
  if (st.who.kind === "individual") {
    const mine = await deps.db.select("self_posts", "id, status, first_posted_at", [["author_user_id", "eq", post.author_user_id], ["poster_kind", "eq", "individual"]], { limit: 500 });
    const monthAgo = new Date(deps.now().getTime() - 30 * DAY_MS).toISOString();
    if (post.status !== "live" && mine.filter((r) => r.status === "live" && r.id !== post.id).length >= INDIVIDUAL_LIVE_CAP) throw refuse(409, "individual_limit", { live: INDIVIDUAL_LIVE_CAP });
    if (neverShown && mine.filter((r) => r.first_posted_at && String(r.first_posted_at) >= monthAgo).length >= INDIVIDUAL_MONTH_CAP) throw refuse(409, "individual_limit", { month: INDIVIDUAL_MONTH_CAP });
  } else if (post.status !== "live") {
    const live = await deps.db.select("self_posts", "id", [["domain", "eq", post.domain], ["status", "eq", "live"]], { limit: LIVE_CAP_AGENCY + 1 });
    if (live.length >= (st.who.kind === "agency" ? LIVE_CAP_AGENCY : LIVE_CAP_DIRECT)) throw refuse(409, "live_cap");
  }
  if (neverShown && post.status === "draft") {
    const prior = await deps.db.select("self_post_revisions", "rev", [["post_id", "eq", post.id]], { limit: 1 });
    if (!prior.length) {
      await take(deps, LIMITS.newPerAccountDay, caller.user.id);
      if (post.domain) await take(deps, st.who.kind === "agency" ? LIMITS.newPerDomainDayAgency : LIMITS.newPerDomainDayDirect, (await sha256Hex(`dom:${post.domain}`)).slice(0, 40));
    }
  }
}

export async function firstPostByAccount(deps: Deps, authorId: string, postId: string): Promise<boolean> {
  const rows = await deps.db.select("self_posts", "id", [["author_user_id", "eq", authorId], ["status", "neq", "draft"]], { limit: 2 });
  return rows.filter((r) => r.id !== postId).length === 0;
}

export async function priorProjects(deps: Deps, authorId: string, postId: string): Promise<number> {
  const rows = await deps.db.select("self_posts", "id, first_posted_at, status", [["author_user_id", "eq", authorId], ["kind", "eq", "project"]], { limit: 500 });
  return rows.filter((r) => r.id !== postId && (r.first_posted_at || r.status === "waiting_review" || r.status === "rejected")).length;
}

async function judge(deps: Deps, st: Standing, a: Access, fields: ServerFields): Promise<{ out: CheckOutput; finalHost: string | null }> {
  const facts = await gatherFacts(deps, {
    who: st.who, employer: st.employer, postId: a.post.id, fields: fields as PostFields,
    firstPostByAccount: await firstPostByAccount(deps, a.post.author_user_id, a.post.id),
    ...(st.who.kind === "individual" ? { priorProjects: await priorProjects(deps, a.post.author_user_id, a.post.id) } : {}),
  });
  return { out: runChecks(fields as PostFields, facts), finalHost: finalHost(facts) };
}

const VERDICT: Record<CheckOutput["outcome"], "clean" | "flagged" | "refused"> = { clean: "clean", flagged: "flagged", refused: "refused" };

export async function submit(deps: Deps, caller: Caller, body: Row, flags: { projectsOpen: boolean }): Promise<Row> {
  const a = await access(deps, caller, body.postId);
  if (a.post.kind === "project" && !flags.projectsOpen) throw refuse(403, "projects_closed");
  const st = await standing(deps, caller, a);
  const fields = readFields(body.fields, a.post.kind, { keepReviewRequest: true });
  const extra = projectExtrasProblem(fields);
  if (extra) throw refuse(400, "bad_request", { field: extra });
  const startStatus = a.post.status;
  if (!["draft", "rejected", "waiting_review", "live"].includes(startStatus)) throw refuse(409, startStatus === "expired" ? "not_in_window" : "bad_request", { status: startStatus });
  await limitsForSubmission(deps, caller, st, a);

  const { out, finalHost } = await judge(deps, st, a, fields);
  const submission = startStatus === "live" ? "edit" : "submit";
  const { rev, outcome } = await storeRevision(deps, caller, a, fields, out, { finalHost }, submission);
  const revs = await revisions(deps, [a.post.id]);
  const now = nowIso(deps);
  let s = stateOf(a.post, revs, allowedExpiry(fields.expiryDays));
  let event: PostEvent;
  if (startStatus === "rejected") {
    const back = nextState(s, { type: "edit", rev, verdict: VERDICT[outcome], now });
    if (back.ok) s = back.state;
    event = { type: "submit", rev, verdict: VERDICT[outcome], now };
  } else event = startStatus === "draft" ? { type: "submit", rev, verdict: VERDICT[outcome], now } : { type: "edit", rev, verdict: VERDICT[outcome], now };
  const t = nextState(s, event);

  let after = a.post;
  if (t.ok) {
    const patch = { ...patchFor(a.post, t.state, now), draft: {} };
    [after] = await deps.db.update("self_posts", patch, unchanged(a.post));
    if (!after) throw changedMeanwhile();
    await logEvent(deps, { post_id: a.post.id, domain: a.post.domain, user_id: caller.user.id, actor: a.role === "author" ? "poster" : "colleague", action: submission, from_status: startStatus, to_status: t.state.status, reason_code: outcome });
    await project(deps, a.post, after);
  } else {
    // Refused (or not allowed now): the post is unchanged; the form keeps what was sent.
    if (a.role === "author" && (startStatus === "draft" || startStatus === "rejected")) {
      const [kept] = await deps.db.update("self_posts", { draft: draftOf(fields) }, unchanged(a.post));
      if (kept) after = kept;
    }
    await logEvent(deps, { post_id: a.post.id, domain: a.post.domain, user_id: caller.user.id, actor: a.role === "author" ? "poster" : "colleague", action: `${submission}_refused`, from_status: startStatus, to_status: startStatus, reason_code: outcome, note: whyNot(t) });
    if (outcome !== "refused") throw refuse(409, "bad_request", { reason: whyNot(t) });
  }
  const answer = outcomeOf(t.ok, outcome, after);
  if (answer === "live" && startStatus !== "live") await mailPoster(deps, caller, st, after, "live", fields.title);
  if (answer === "waiting_review") {
    await mailPoster(deps, caller, st, after, "waiting", fields.title);
    await noteOwner(deps, { kind: a.post.kind, pending: submission, rules: flaggedRules(out) });
  }
  return { post: await summaryOf(deps, after, caller.user.id), outcome: answer, refusals: posterRefusals({ results: out.results }) };
}

function outcomeOf(moved: boolean, outcome: CheckOutput["outcome"], after: Row): "live" | "waiting_review" | "refused" {
  if (!moved || outcome === "refused") return "refused";
  if (outcome === "flagged") return "waiting_review";
  return after.status === "live" ? "live" : "waiting_review";
}

export async function renew(deps: Deps, caller: Caller, body: Row, flags: { projectsOpen: boolean }): Promise<Row> {
  const a = await access(deps, caller, body.postId);
  if (a.post.kind === "project" && !flags.projectsOpen) throw refuse(403, "projects_closed");
  const st = await standing(deps, caller, a);
  const revs = await revisions(deps, [a.post.id]);
  const now = nowIso(deps);
  const s = stateOf(a.post, revs, 30);
  // The window, the count and the proof, asked before any work is done.
  const probe = nextState(s, { type: "renew", rev: (a.post.live_rev ?? 0) + 1000, verdict: "clean", now, proofCurrent: true });
  if (!probe.ok) {
    const r = whyNot(probe);
    throw refuse(409, /already renewed/.test(r) ? "max_renewals" : /renewal (opens|closed)/.test(r) ? "not_in_window" : "bad_request", { reason: r });
  }
  const live = revs.find((r) => r.rev === a.post.live_rev);
  if (!live) throw refuse(409, "bad_request", { reason: "no live revision" });
  await limitsForSubmission(deps, caller, st, a);
  const fields = readFields(stripMeta(live.fields), a.post.kind);
  const { out, finalHost } = await judge(deps, st, a, fields);
  const { rev, outcome } = await storeRevision(deps, caller, a, fields, out, { finalHost }, "renewal");
  const t = nextState(stateOf(a.post, await revisions(deps, [a.post.id]), 30), { type: "renew", rev, verdict: VERDICT[outcome], now, proofCurrent: true });
  let after = a.post;
  if (t.ok) {
    [after] = await deps.db.update("self_posts", patchFor(a.post, t.state, now), unchanged(a.post));
    if (!after) throw changedMeanwhile();
    await logEvent(deps, { post_id: a.post.id, domain: a.post.domain, user_id: caller.user.id, actor: a.role === "author" ? "poster" : "colleague", action: "renewal", from_status: a.post.status, to_status: t.state.status, reason_code: outcome });
    await project(deps, a.post, after);
  } else {
    await logEvent(deps, { post_id: a.post.id, domain: a.post.domain, user_id: caller.user.id, actor: a.role === "author" ? "poster" : "colleague", action: "renewal_refused", from_status: a.post.status, to_status: a.post.status, reason_code: outcome, note: whyNot(t) });
  }
  const answer = outcomeOf(t.ok, outcome, after);
  if (answer === "live") await mailPoster(deps, caller, st, after, "live", fields.title);
  if (answer === "waiting_review") {
    await mailPoster(deps, caller, st, after, "waiting", fields.title);
    await noteOwner(deps, { kind: a.post.kind, pending: "renewal", rules: flaggedRules(out) });
  }
  return { post: await summaryOf(deps, after, caller.user.id), outcome: answer, refusals: posterRefusals({ results: out.results }) };
}

// ── close / withdraw ─────────────────────────────────────────────────────────

async function simpleMove(deps: Deps, caller: Caller, a: Access, event: PostEvent, action: string): Promise<Row> {
  const revs = await revisions(deps, [a.post.id]);
  const t = nextState(stateOf(a.post, revs, 30), event);
  if (!t.ok) throw refuse(409, "bad_request", { reason: whyNot(t) });
  const now = nowIso(deps);
  const [after] = await deps.db.update("self_posts", patchFor(a.post, t.state, now), unchanged(a.post));
  if (!after) throw changedMeanwhile();
  await logEvent(deps, { post_id: a.post.id, domain: a.post.domain, user_id: caller.user.id, actor: a.role === "author" ? "poster" : "colleague", action, from_status: a.post.status, to_status: t.state.status, reason_code: event.type === "close" ? event.reason : null });
  await project(deps, a.post, after);
  return { post: await summaryOf(deps, after, caller.user.id) };
}

export async function close(deps: Deps, caller: Caller, body: Row): Promise<Row> {
  const reason = body.reason;
  if (reason !== "filled" && reason !== "no_longer" && reason !== "mistake") throw refuse(400, "bad_request", { field: "reason" });
  const a = await access(deps, caller, body.postId);
  // A colleague's standing must be current (access() checked it); the author may always close their own post.
  const p = await posterOf(deps, caller.user.id);
  if (!p) throw refuse(403, "terms_required");
  return await simpleMove(deps, caller, a, { type: "close", reason }, "close");
}

export async function withdraw(deps: Deps, caller: Caller, body: Row): Promise<Row> {
  const a = await access(deps, caller, body.postId);
  await activePoster(deps, caller.user.id);
  // Colleagues may edit, renew and close (design L3); withdrawing is the author's (review 8).
  if (a.role !== "author") throw refuse(403, "bad_request", { reason: "author_only" });
  return await simpleMove(deps, caller, a, { type: "withdraw" }, "withdraw");
}

// ── lists ────────────────────────────────────────────────────────────────────

export async function myPosts(deps: Deps, caller: Caller): Promise<Row> {
  const mine = await deps.db.select("self_posts", "*", [["author_user_id", "eq", caller.user.id]], { order: { col: "updated_at", asc: false }, limit: 500 });
  const nowMs = deps.now().getTime();
  const domains = (await claimsOf(deps, caller.user.id)).filter((c) => proofCurrent(c, nowMs)).map((c) => c.domain);
  const theirs = domains.length
    ? (await deps.db.select("self_posts", "*", [["domain", "in", domains]], { order: { col: "updated_at", asc: false }, limit: 500 }))
      .filter((p) => p.author_user_id !== caller.user.id && p.status !== "draft" && p.status !== "test")
    : [];
  const all = [...mine.filter((p) => p.status !== "test"), ...theirs];
  const revs = await revisions(deps, all.map((p) => p.id));
  const names = await namesFor(deps, all);
  return { posts: all.map((p) => summary(p, revs, names, caller.user.id)) };
}

export async function getPost(deps: Deps, caller: Caller, body: Row): Promise<Row> {
  const a = await access(deps, caller, body.postId);
  const revs = await revisions(deps, [a.post.id]);
  const names = await namesFor(deps, [a.post]);
  const draft = a.role === "author" && a.post.draft && typeof a.post.draft === "object" && Object.keys(a.post.draft).length ? a.post.draft : null;
  const newest = revs[0];
  const pending = revs.find((r) => r.rev === a.post.pending_rev);
  const shown = draft ?? stripMeta((pending ?? newest)?.fields);
  const fields = { ...readFields(shown, a.post.kind), kind: a.post.kind };
  const last = newest && newest.outcome === "refused" ? posterRefusals({ results: Array.isArray(newest.checks) ? newest.checks : [] }) : undefined;
  return { post: summary(a.post, revs, names, caller.user.id), fields, ...(last ? { refusals: last } : {}) };
}

// ── the expiry sweep (R3: run daily; R8's cron calls it) ─────────────────────

export async function sweepExpire(deps: Deps): Promise<Row> {
  const now = nowIso(deps);
  const due = await deps.db.select("self_posts", "*", [["status", "eq", "live"], ["expires_at", "lte", now]], { limit: 500 });
  const staleWaiting = await deps.db.select("self_posts", "*", [["status", "eq", "waiting_review"], ["expires_at", "lt", new Date(deps.now().getTime() - 21 * DAY_MS).toISOString()]], { limit: 500 });
  let expired = 0;
  const roles: string[] = [];
  for (const post of [...due, ...staleWaiting]) {
    const revs = await revisions(deps, [post.id]);
    const t = nextState(stateOf(post, revs, 30), { type: "expire", now });
    if (!t.ok) continue;
    try {
      const [after] = await deps.db.update("self_posts", patchFor(post, t.state, now), [["id", "eq", post.id], ["status", "eq", post.status]]);
      if (!after) continue;
      expired++;
      await logEvent(deps, { post_id: post.id, domain: post.domain, actor: "system", action: "expire", from_status: post.status, to_status: after.status });
      if (after.kind === "role" && post.status === "live") roles.push(post.id);
    } catch { /* one bad row never stops the sweep */ }
  }
  for (let i = 0; i < roles.length; i += 50) await boardSync(deps, roles.slice(i, i + 50));
  return { expired, at: now };
}

// ── the owner's test path (design §9 step 6, review M6/M7) ───────────────────

/**
 * The owner has no employer mailbox (gmail is free mail, resumebooster.work is
 * refused), so the smoke test runs every rule on a post under the hidden test
 * employer rb~test. Its posts are status 'test' for ever: never live (R1's
 * trigger refuses it), never projected, never in a list. The answer shows every
 * rule's result, flags included, because the owner is the reviewer.
 */
export async function adminTestSubmit(deps: Deps, body: Row, network: string): Promise<Row> {
  await take(deps, LIMITS.adminTest, network);
  const kind: PostKind = body.kind === "project" ? "project" : "role";
  const displayName = typeof body.displayName === "string" && body.displayName.trim() ? body.displayName.trim().slice(0, 120) : "Resume Booster test employer";
  await deps.db.insert("self_post_employers", { domain: TEST_DOMAIN, token: TEST_TOKEN, display_name: "Resume Booster test employer", is_agency: false, agency_basis: "owner", mx_ok: true }, { ignoreConflictOn: "domain" });
  const [employer] = await deps.db.select("self_post_employers", "*", [["domain", "eq", TEST_DOMAIN]]);
  const fields = readFields(body.fields, kind, { keepReviewRequest: true });
  const post = await deps.db.insert("self_posts", {
    key: postKey(), kind, poster_kind: "company", domain: TEST_DOMAIN, author_user_id: TEST_AUTHOR, status: "test",
    draft: {}, terms_version: SELF_POST_TERMS_VERSION, created_network: network,
  });
  if (!post) throw new Unavailable("test post");
  const who: Who = { kind: "company", domain: TEST_DOMAIN, displayName, status: "active", authorId: TEST_AUTHOR };
  const facts = await gatherFacts(deps, { who, employer, postId: post.id, fields: fields as PostFields, firstPostByAccount: false, fetchApply: body.fetchApply !== false });
  const out = runChecks(fields as PostFields, facts);
  const caller = { user: { id: TEST_AUTHOR, email: null }, jwt: "", network, headers: new Headers() } as Caller;
  const { rev, outcome } = await storeRevision(deps, caller, { post, role: "author", claim: null }, fields, out, { finalHost: finalHost(facts) }, "submit");
  await logEvent(deps, { post_id: post.id, domain: TEST_DOMAIN, actor: "owner", action: "test_submit", to_status: "test", reason_code: outcome });
  void secretOf;
  return { postId: post.id, key: post.key, rev, outcome, results: out.results, plainTextLinks: out.plainTextLinks, applyFetch: facts.applyFetch ?? null, wouldBe: outcome === "clean" ? "live" : outcome === "flagged" ? "waiting_review" : "refused" };
}

export { Refusal };
void SITE;
