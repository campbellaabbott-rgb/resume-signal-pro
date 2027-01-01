/**
 * WHAT THE BOARD ALREADY CARRIES FOR A NAME OR A DOMAIN (self-post R2; design
 * §2.2 "A direct employer that is also carried", §4 T2, T3, D1).
 *
 * The board has no domain index (the design's "domain index the self-post
 * function builds from board apply hosts" would be a scan of ~1M rows). What
 * it has is an index on to_tsvector('simple', company)
 * (job_board_postings_company_simple_fts_idx). So the candidates are the
 * carried boards whose company name shares a word with the poster's display
 * name, the domain's label or that label's lookalike skeleton (rnicrosoft →
 * microsoft); their registrable apply-host domains are the T2 index and the T3
 * name matches, and the ones whose apply hosts ARE the domain are the
 * employer's own carried tokens. Bounded: at most a few hundred rows per word.
 *
 * This is an approximation of the design's full index, stated as such: a
 * lookalike that shares no word with any carried company name is not found
 * here, and the post is judged on every other rule (and the owner sees every
 * new employer's first posts anyway, N1).
 */
import type { Deps } from "./ctx.ts";
import { employerDomains } from "./domain-proof.ts";
import { domainLabel, skeleton } from "../checks/similar.ts";
import { nameKey } from "../checks/normalize.ts";

export interface Carried {
  /** Registrable domains of the candidate carried employers (T2). */
  domains: string[];
  /** Candidates whose normalised name is the display name's (T3), with their own domains. */
  nameMatches: Array<{ name: string; token: string; domains: string[] }>;
  /** Tokens whose apply hosts are this very domain (the employer's own carried boards). */
  own: string[];
  /** Any of those boards is flagged as an agency in the catalogue. */
  ownAgency: boolean;
}

const WORD = /^[\p{L}\p{N}]{3,40}$/u;

function words(displayName: string, domain: string): string[] {
  const label = domainLabel(domain);
  const out = new Set<string>();
  for (const w of displayName.toLowerCase().split(/[^\p{L}\p{N}]+/u)) if (WORD.test(w)) out.add(w);
  for (const w of label.split("-")) if (WORD.test(w)) out.add(w);
  const sk = skeleton(label);
  if (WORD.test(sk)) out.add(sk);
  return [...out].filter((w) => !["the", "and", "inc", "llc", "ltd", "group", "careers", "jobs", "company"].includes(w)).slice(0, 4);
}

export async function carriedCandidates(deps: Deps, q: { domain: string; displayName: string }, perWord = 300): Promise<Carried> {
  const rows: Array<{ company: string; company_token: string; apply_url: string | null; agency: boolean | null }> = [];
  for (const w of words(q.displayName, q.domain)) {
    const got = await deps.db.select<{ company: string; company_token: string; apply_url: string | null; agency: boolean | null }>(
      "job_board_postings", "company, company_token, apply_url, agency", [["company", "fts", w], ["source", "neq", "rb"]], { limit: perWord });
    rows.push(...got);
  }
  const byToken = new Map<string, { name: string; urls: string[]; agency: boolean }>();
  for (const r of rows) {
    if (!r.company_token || String(r.company_token).startsWith("rb~")) continue;
    const t = byToken.get(r.company_token) ?? { name: r.company, urls: [], agency: false };
    if (r.apply_url) t.urls.push(r.apply_url);
    if (r.agency) t.agency = true;
    byToken.set(r.company_token, t);
  }
  const domains = new Set<string>();
  const nameMatches: Carried["nameMatches"] = [];
  const own: string[] = [];
  let ownAgency = false;
  const want = nameKey(q.displayName);
  for (const [token, t] of byToken) {
    const ds = [...employerDomains(t.urls)];
    for (const d of ds) domains.add(d);
    if (want && nameKey(t.name) === want) nameMatches.push({ name: t.name, token, domains: ds });
    if (ds.includes(q.domain)) {
      own.push(token);
      if (t.agency) ownAgency = true;
    }
  }
  return { domains: [...domains], nameMatches, own: own.slice(0, 50), ownAgency };
}
