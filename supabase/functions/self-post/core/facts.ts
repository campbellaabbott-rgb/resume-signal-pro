/**
 * EVERY FACT THE CHECKS ENGINE ASKS FOR, GATHERED BEFORE IT RUNS (self-post
 * R2; r3.md "What R2 must feed the engine").
 *
 * FAIL CLOSED. A fact this file could not gather is left undefined, and R3
 * flags every rule that needed it: a lookup that failed can only send a post
 * to the owner, never wave it through. Nothing here decides an outcome.
 *
 * Network facts (the apply page, the homepage, RDAP) go through
 * fetch-chain.ts's fence; database facts through the service client.
 */
import type { CheckFacts, DuplicateCandidate, OwnerRule, PostFields } from "../checks/types.ts";
import { titleLocationKey } from "../checks/post-rules.ts";
import { type Deps, nowIso } from "./ctx.ts";
import type { Row } from "./db.ts";
import { applyFetch, homepageFacts, rdapCreated } from "./fetch-chain.ts";
import { checkFetchUrl } from "./hosts.ts";
import { registrableDomain, employerDomains } from "./domain-proof.ts";
import { isDisposable, isFreeMail, isSharedMailbox } from "./free-mail.ts";
import { carriedCandidates } from "./carried.ts";
import { DAY_MS } from "./util.ts";

export interface Who {
  kind: "company" | "agency" | "individual";
  domain?: string;
  displayName: string;
  status: "active" | "suspended";
  authorId: string;
  provenEmail?: string | null;
  /** The work address the author proved at the domain (T6 reads its host). */
  workEmail?: string | null;
}

const safe = async <T>(p: Promise<T>): Promise<T | undefined> => {
  try { return await p; } catch { return undefined; }
};

/** The revision a post is judged by for "the same job": live, else pending, else its newest. */
async function revisionsFor(deps: Deps, posts: Row[]): Promise<Map<string, Row>> {
  const out = new Map<string, Row>();
  if (!posts.length) return out;
  const revs = await deps.db.select("self_post_revisions", "post_id, rev, fields, outcome", [["post_id", "in", posts.map((p) => p.id)]], { order: { col: "rev", asc: false }, limit: 2_000 });
  for (const p of posts) {
    const mine = revs.filter((r) => r.post_id === p.id);
    const pick = mine.find((r) => r.rev === p.live_rev) ?? mine.find((r) => r.rev === p.pending_rev) ?? mine[0];
    if (pick) out.set(p.id, pick);
  }
  return out;
}

async function sameDomainDuplicates(deps: Deps, who: Who, postId: string | undefined, fields: PostFields): Promise<DuplicateCandidate[]> {
  const scope: Array<[string, "eq", unknown]> = who.kind === "individual" ? [["author_user_id", "eq", who.authorId]] : [["domain", "eq", who.domain]];
  const posts = await deps.db.select("self_posts", "id, status, author_user_id, renewals, closed_at, expires_at, live_rev, pending_rev, kind",
    [...scope, ["status", "in", ["live", "waiting_review", "suspended", "closed", "expired"]], ["kind", "eq", fields.kind]], { limit: 400 });
  const revs = await revisionsFor(deps, posts.filter((p) => p.id !== postId));
  const want = titleLocationKey(fields);
  const out: DuplicateCandidate[] = [];
  for (const p of posts) {
    if (p.id === postId) continue;
    const r = revs.get(p.id);
    if (!r?.fields || titleLocationKey({ ...(r.fields as PostFields) }) !== want) continue;
    out.push({
      postId: p.id, status: p.status, sameAuthor: p.author_user_id === who.authorId, renewals: Number(p.renewals ?? 0),
      ...(p.status === "closed" && p.closed_at ? { endedAt: String(p.closed_at) } : {}),
      ...(p.status === "expired" && p.expires_at ? { endedAt: String(p.expires_at) } : {}),
    });
  }
  return out;
}

async function recentSimhashes(deps: Deps): Promise<NonNullable<CheckFacts["recentSimhashes"]>> {
  const since = new Date(deps.now().getTime() - 120 * DAY_MS).toISOString();
  const revs = await deps.db.select("self_post_revisions", "post_id, fields, created_at", [["created_at", "gte", since], ["outcome", "in", ["clean", "flagged"]]], { order: { col: "created_at", asc: false }, limit: 1_500 });
  const ids = [...new Set(revs.map((r) => r.post_id))];
  const posts = ids.length ? await deps.db.select("self_posts", "id, domain, author_user_id", [["id", "in", ids]]) : [];
  const where = new Map(posts.map((p) => [p.id, p.domain ? String(p.domain) : `individual:${p.author_user_id}`]));
  return revs
    .map((r) => ({ hash: String((r.fields as Row)?._meta?.simhash ?? ""), domain: where.get(r.post_id) ?? "", postId: String(r.post_id) }))
    .filter((r) => /^[0-9a-f]{16}$/.test(r.hash) && r.domain);
}

async function ownerRules(deps: Deps): Promise<OwnerRule[]> {
  const rows = await deps.db.select("self_post_rules", "kind, value, effect", [["removed_at", "is", null]], { limit: 2_000 });
  return rows.map((r) => ({ kind: r.kind, value: String(r.value), effect: r.effect }));
}

async function carriedDuplicate(deps: Deps, tokens: string[], fields: PostFields): Promise<CheckFacts["carriedDuplicate"]> {
  if (!tokens.length) return null;
  const title = fields.title.trim();
  if (!title) return null;
  const rows = await deps.db.select("job_board_postings", "id, apply_url, country, title", [["company_token", "in", tokens], ["title", "ilike", title.replace(/[%_\\]/g, (c) => `\\${c}`)]], { limit: 20 });
  const placeOk = (r: Row) => fields.workMode === "remote" || !fields.country || !r.country || String(r.country).toUpperCase() === fields.country;
  const hit = rows.find(placeOk);
  return hit ? { postingId: String(hit.id), ...(hit.apply_url ? { url: String(hit.apply_url) } : {}) } : null;
}

async function employerFacts(deps: Deps, who: Who, employer: Row, postId: string | undefined): Promise<NonNullable<CheckFacts["employer"]>> {
  const domain = String(employer.domain);
  const posts = await deps.db.select("self_posts", "id, status", [["domain", "eq", domain]], { limit: 2_000 });
  const others = posts.filter((p) => p.id !== postId && p.status !== "draft");
  const approved = others.length
    ? (await deps.db.select("self_post_revisions", "post_id", [["post_id", "in", others.map((p) => p.id).slice(0, 1_000)], ["decision", "eq", "approved"]], { limit: 2_000 })).length
    : 0;
  // RDAP is read once per 30 days per domain and kept on the employer row.
  let rdap: string | null | undefined;
  const checked = Date.parse(String(employer.rdap_checked_at ?? ""));
  if (Number.isFinite(checked) && deps.now().getTime() - checked < 30 * DAY_MS) rdap = employer.rdap_created ? String(employer.rdap_created).slice(0, 10) : null;
  else {
    rdap = await safe(rdapCreated(domain, { fetch: deps.fetch, resolve: deps.resolve }));
    if (rdap !== undefined) await safe(deps.db.update("self_post_employers", { rdap_created: rdap, rdap_checked_at: nowIso(deps) }, [["domain", "eq", domain]]));
  }
  const carriedTokens: string[] = Array.isArray(employer.carried_tokens) ? employer.carried_tokens : [];
  const ownCarried = carriedTokens.length
    ? await safe(deps.db.select("job_board_postings", "apply_url", [["company_token", "in", carriedTokens]], { limit: 400 }).then((rows) => [...employerDomains(rows.map((r) => r.apply_url))]))
    : [];
  const isNew = carriedTokens.length === 0 && approved === 0;
  const homepage = isNew ? await safe(homepageFacts(domain, who.displayName, { fetch: deps.fetch, resolve: deps.resolve })) : undefined;
  const mailHost = who.workEmail ? String(who.workEmail).split("@")[1] : domain;
  return {
    status: employer.status,
    carriedTokens,
    approvedPosts: approved,
    ...(rdap !== undefined ? { rdapCreated: rdap } : {}),
    priorPosts: others.length,
    sharedMailbox: isSharedMailbox(domain, mailHost),
    ...(homepage ? { homepage } : {}),
    ...(ownCarried ? { ownCarriedDomains: ownCarried } : {}),
  };
}

/**
 * The facts for one submission. `fetchApply` false skips the apply-page fetch
 * (A7 then flags): the owner's test path uses it only when asked.
 */
export async function gatherFacts(deps: Deps, a: {
  who: Who; employer: Row | null; postId?: string; fields: PostFields; firstPostByAccount: boolean; priorProjects?: number; fetchApply?: boolean;
}): Promise<CheckFacts> {
  const { who, fields } = a;
  const org = who.kind !== "individual";
  const applyUrl = typeof fields.apply?.url === "string" && fields.apply.url.trim() ? fields.apply.url.trim() : undefined;
  const applyEmail = typeof fields.apply?.email === "string" && fields.apply.email.trim() ? fields.apply.email.trim().toLowerCase() : undefined;
  let fetchable = false;
  if (applyUrl) { try { fetchable = checkFetchUrl(new URL(applyUrl)).ok; } catch { fetchable = false; } }

  const [fetched, carried, dup, same, sims, rules, employer] = await Promise.all([
    applyUrl && fetchable && a.fetchApply !== false ? safe(applyFetch(applyUrl, { fetch: deps.fetch, resolve: deps.resolve })) : Promise.resolve(undefined),
    org && who.domain ? safe(carriedCandidates(deps, { domain: who.domain, displayName: who.displayName })) : Promise.resolve(undefined),
    org && fields.kind === "role" && a.employer ? safe(carriedDuplicate(deps, Array.isArray(a.employer.carried_tokens) ? a.employer.carried_tokens : [], fields)) : Promise.resolve(undefined),
    safe(sameDomainDuplicates(deps, who, a.postId, fields)),
    safe(recentSimhashes(deps)),
    safe(ownerRules(deps)),
    org && a.employer ? safe(employerFacts(deps, who, a.employer, a.postId)) : Promise.resolve(undefined),
  ]);

  let emailFacts: CheckFacts["applyEmail"];
  if (applyEmail && /^[^\s@]+@[^\s@]+$/.test(applyEmail)) {
    const host = applyEmail.split("@")[1];
    const reg = registrableDomain(host);
    if (reg) emailFacts = { registrableDomain: reg, freeMail: isFreeMail(reg), disposable: isDisposable(reg) || isDisposable(host) };
  }

  return {
    now: nowIso(deps),
    ...(a.postId ? { postId: a.postId } : {}),
    poster: {
      kind: who.kind,
      ...(who.domain ? { domain: who.domain } : {}),
      displayName: who.displayName,
      status: who.status,
      firstPostByAccount: a.firstPostByAccount,
      ...(who.kind === "individual" && who.provenEmail ? { provenEmail: who.provenEmail } : {}),
      ...(who.kind === "individual" && typeof a.priorProjects === "number" ? { priorProjects: a.priorProjects } : {}),
    },
    ...(employer ? { employer } : {}),
    ...(carried ? { carriedDomains: carried.domains, carriedNameMatches: carried.nameMatches } : {}),
    ...(fetched ? { applyFetch: fetched } : {}),
    ...(emailFacts ? { applyEmail: emailFacts } : {}),
    // D1 asks only of a carried employer's roles: a domain with no carried board has nothing to duplicate.
    ...(org && fields.kind === "role" ? (dup !== undefined ? { carriedDuplicate: dup } : {}) : { carriedDuplicate: null }),
    ...(same ? { sameDomainDuplicates: same } : {}),
    ...(sims ? { recentSimhashes: sims } : {}),
    ...(rules ? { ownerRules: rules } : {}),
  };
}

/** The final host of the apply chain, for the revision's apply_final_host. */
export function finalHost(f: CheckFacts): string | null {
  const last = f.applyFetch?.chain?.[f.applyFetch.chain.length - 1];
  try { return last ? new URL(last).hostname.toLowerCase().slice(0, 253) : null; } catch { return null; }
}
