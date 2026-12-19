// A LINK OR A PIECE OF AN ID, READ AS THE BOARD ID IT NAMES (job-board .109,
// lane mcp/1219-every-call; the owner's 30-day connector stats: get_job 184 of
// 189 calls refused as invalid arguments).
//
// A search card hands an AI two things it may paste back: the id
// (paylocity:<token>:<key>) and the employer's applyUrl
// (https://recruiting.paylocity.com/recruiting/jobs/Details/4691542). Measured
// live 2026-12-19, get_job refused the applyUrl, the bare key and the id
// without its vendor as "not a job id from this board", although the board held
// the posting. agent-mcp reads the Greenhouse, Lever, Ashby and Workable links
// itself; everything else is planned here and looked up by the `resolve`
// action, read-only.
//
// THE PLAN, NEVER A SCAN. Every candidate is a whole primary key
// (<source>:<token>:<key>) built from the catalogue in memory, or an apply_url
// read under at most twenty company_token values (job_board_postings_company_token_idx).
// No LIKE, no unindexed column: an id the plan cannot name is not looked up.
//
// Pure: no I/O. The action in index.ts runs the plan.

import type { JobSource } from "./sources.ts";

/** What the action looks up for one ref: whole ids in order of preference, and apply_url values under a few tokens. */
export type ResolvePlan = {
  ids: string[];
  /** Tried only when ids and the apply_url read find nothing: every board of the link's hiring system under its first key. */
  wideIds: string[];
  /** company_token values the apply_url read is held to (never more than APPLY_URL_TOKENS). */
  tokens: string[];
  /** The URL as sent and its trivial variants (trailing slash, http/https). */
  urls: string[];
};

/** The most whole ids one ref may look up: the largest vendor (Paylocity, 6,234 boards) with one key. */
export const RESOLVE_IDS_MAX = 7_000;
/** The most company_token values one apply_url read names. */
export const APPLY_URL_TOKENS = 20;
/** The most keys read off one link. */
const KEYS_MAX = 6;
/** The most boards a link narrows to before its keys are tried under each. */
const NARROWED_MAX = 40;

/** A hiring system's own hosts (the suffix of the hostname), so a link on one is tried only under that system's boards. */
const VENDOR_HOSTS: ReadonlyArray<[string, JobSource["source"]]> = [
  ["paylocity.com", "paylocity"], ["myworkdayjobs.com", "workday"], ["myworkdaysite.com", "workday"],
  ["icims.com", "icims"], ["ultipro.com", "ukg"], ["adp.com", "adp"], ["teamtailor.com", "teamtailor"],
  ["recruitee.com", "recruitee"], ["bamboohr.com", "bamboohr"], ["personio.de", "personio"], ["personio.com", "personio"],
  ["breezy.hr", "breezy"], ["oraclecloud.com", "oracle"], ["rippling.com", "rippling"], ["pinpointhq.com", "pinpoint"],
  ["applytojob.com", "jazzhr"], ["workable.com", "workable"], ["greenhouse.io", "greenhouse"], ["lever.co", "lever"],
  ["ashbyhq.com", "ashby"], ["smartrecruiters.com", "smartrecruiters"], ["usajobs.gov", "usajobs"],
];

/** The hiring system a hostname belongs to, or null for an employer's own domain. */
export function vendorOfHost(host: string): JobSource["source"] | null {
  const h = host.toLowerCase();
  for (const [suffix, source] of VENDOR_HOSTS) if (h === suffix || h.endsWith(`.${suffix}`)) return source;
  return null;
}

type CatalogIndex = {
  byToken: Map<string, JobSource[]>;
  byFirstPart: Map<string, JobSource[]>;
  bySource: Map<string, JobSource[]>;
  byHost: Map<string, JobSource[]>;
};
const indexes = new WeakMap<readonly JobSource[], CatalogIndex>();
const push = (m: Map<string, JobSource[]>, k: string, s: JobSource) => {
  const a = m.get(k);
  if (a) a.push(s);
  else m.set(k, [s]);
};
function indexOf(catalog: readonly JobSource[]): CatalogIndex {
  const hit = indexes.get(catalog);
  if (hit) return hit;
  const ix: CatalogIndex = { byToken: new Map(), byFirstPart: new Map(), bySource: new Map(), byHost: new Map() };
  for (const s of catalog) {
    const t = s.token.toLowerCase();
    push(ix.byToken, t, s);
    if (t.includes("~")) push(ix.byFirstPart, t.split("~")[0], s);
    push(ix.bySource, s.source, s);
    if (s.host) push(ix.byHost, s.host.toLowerCase(), s);
  }
  indexes.set(catalog, ix);
  return ix;
}

const decode = (s: string): string => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};
const uniq = <T>(xs: Iterable<T>): T[] => [...new Set(xs)];
const idOf = (s: JobSource, key: string) => `${s.source}:${s.token}:${key}`;

/** The URL as sent and its trivial variants, for the apply_url read. */
export function urlVariants(raw: string): string[] {
  const s = raw.trim();
  const out = [s];
  const flip = s.endsWith("/") ? s.slice(0, -1) : `${s}/`;
  if (!s.includes("?") && !s.includes("#")) out.push(flip);
  if (/^http:\/\//i.test(s)) out.push(s.replace(/^http:/i, "https:"));
  else if (/^https:\/\//i.test(s)) out.push(s.replace(/^https:/i, "http:"));
  return uniq(out);
}

/** A link as two links are compared: host lower case without www., no protocol, no fragment, no trailing slash. */
export function comparableUrl(raw: string): string {
  try {
    const u = new URL(raw.trim());
    return `${u.hostname.toLowerCase().replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}${u.search}`;
  } catch {
    return raw.trim();
  }
}

/**
 * The keys a link may carry, the most likely first: from the last path segment
 * back, each segment's leading number ("8788406-manager", Teamtailor), its
 * part after the last "_" ("Manager_R1135308-1", Workday), the segment whole
 * (a Breezy key keeps its slug), then each query
 * value (opportunityId, gh_jid). A key holds a digit: "jobs", "en-US" and
 * "careers" are never tried.
 */
export function keysOfUrl(u: URL): string[] {
  const out: string[] = [];
  const seg = u.pathname.split("/").filter(Boolean).map(decode);
  for (let i = seg.length - 1; i >= 0; i--) {
    const s = seg[i];
    const lead = /^(\d+)-/.exec(s);
    const tail = s.includes("_") ? s.slice(s.lastIndexOf("_") + 1) : "";
    if (lead) out.push(lead[1]);
    if (tail) out.push(tail);
    out.push(s);
  }
  for (const v of u.searchParams.values()) out.push(v.trim());
  return uniq(out.filter((k) => k.length > 0 && k.length <= 120 && /\d/.test(k) && !/[\s/]/.test(k))).slice(0, KEYS_MAX);
}

/** The words a link is matched to boards by: host labels and their joins, hyphen pieces, path segments and query values, lower case. */
function probesOfUrl(u: URL): Set<string> {
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const labels = host.split(".").filter(Boolean);
  const p = new Set<string>([host]);
  for (let i = 0; i < labels.length; i++) {
    p.add(labels[i]);
    for (const piece of labels[i].split("-")) if (piece) p.add(piece);
    for (let n = 2; n <= 3 && i + n <= labels.length; n++) {
      const run = labels.slice(i, i + n);
      p.add(run.join("."));
      p.add(run.join(""));
      p.add(run.join("-"));
    }
  }
  for (const s of u.pathname.split("/").filter(Boolean)) p.add(decode(s).toLowerCase());
  for (const v of u.searchParams.values()) if (v.trim()) p.add(v.trim().toLowerCase());
  return p;
}

/** The boards a link names: its host's own entry, a token it spells, or a multi-part token (tenant~dc~site) whose parts it spells. */
function boardsOfUrl(u: URL, ix: CatalogIndex, vendor: JobSource["source"] | null): JobSource[] {
  const probes = probesOfUrl(u);
  const host = u.hostname.toLowerCase();
  const found: JobSource[] = [...(ix.byHost.get(host) ?? []), ...(ix.byHost.get(host.replace(/^www\./, "")) ?? [])];
  for (const p of probes) for (const s of ix.byToken.get(p) ?? []) found.push(s);
  const partial: JobSource[] = [];
  for (const p of probes) {
    for (const s of ix.byFirstPart.get(p) ?? []) {
      const parts = s.token.toLowerCase().split("~").filter(Boolean);
      if (parts.every((x) => probes.has(x))) found.push(s);
      else partial.push(s);
    }
  }
  let boards = uniq(found);
  if (vendor) boards = boards.filter((s) => s.source === vendor);
  if (!boards.length) {
    const p = uniq(partial).filter((s) => !vendor || s.source === vendor);
    if (p.length <= APPLY_URL_TOKENS) boards = p;
  }
  return boards;
}

/** Whole ids for these boards and keys, the first key under every board before the next. */
function idsFor(boards: readonly JobSource[], keys: readonly string[], cap: number): string[] {
  const out: string[] = [];
  for (const k of keys) {
    for (const b of boards) {
      out.push(idOf(b, k));
      if (out.length >= cap) return out;
    }
  }
  return out;
}

/**
 * THE PLAN FOR ONE REF. A link: the boards it names (its host's catalogue
 * entry, a token it spells, a tenant~dc~site whose parts it spells) under its
 * keys; its apply_url under the boards it names; and, only when it names no
 * board (a Paylocity or iCIMS link names none), every board of the hiring
 * system its host belongs to under its first key (wideIds). "<token>:<key>" and "<vendor>:<key>": every board holding that token,
 * or every board of that vendor. A bare key, or text: nothing (no vendor and
 * no employer to try it under).
 */
export function planResolve(ref: string, catalog: readonly JobSource[]): ResolvePlan {
  const empty: ResolvePlan = { ids: [], wideIds: [], tokens: [], urls: [] };
  let s = String(ref ?? "").trim();
  if (!s || s.length > 2_000) return empty;
  const ix = indexOf(catalog);
  if (!/^https?:\/\//i.test(s) && /^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+\//i.test(s)) s = `https://${s}`;
  if (/^https?:\/\//i.test(s)) {
    let u: URL;
    try {
      u = new URL(s);
    } catch {
      return empty;
    }
    const vendor = vendorOfHost(u.hostname);
    const keys = keysOfUrl(u);
    const boards = boardsOfUrl(u, ix, vendor).slice(0, NARROWED_MAX);
    const ids = uniq(idsFor(boards, keys, RESOLVE_IDS_MAX));
    const seen = new Set(ids);
    const wideIds = vendor && keys.length && !boards.length ? idsFor(ix.bySource.get(vendor) ?? [], keys.slice(0, 1), RESOLVE_IDS_MAX).filter((id) => !seen.has(id)) : [];
    const tokens = uniq(boards.map((b) => b.token)).slice(0, APPLY_URL_TOKENS);
    return { ids, wideIds, tokens, urls: tokens.length ? urlVariants(s) : [] };
  }
  if (/\s/.test(s)) return empty;
  const parts = s.split(":");
  if (parts.length >= 3) return { ...empty, ids: [s] };
  if (parts.length === 2 && parts[0] && parts[1]) {
    const [a, key] = parts;
    const byVendor = ix.bySource.get(a.toLowerCase());
    const boards = byVendor ?? ix.byToken.get(a.toLowerCase()) ?? [];
    return { ...empty, ids: idsFor(boards, [key], RESOLVE_IDS_MAX) };
  }
  return empty;
}

/**
 * The one id the rows found name: the row whose apply_url is the link sent,
 * else the only row, else none (ambiguous: an iCIMS requisition number is
 * per employer, so "4956" can be two postings).
 */
export function pickResolved(ref: string, plan: ResolvePlan, rows: ReadonlyArray<{ id: string; apply_url?: string | null }>): { id: string | null; candidates?: string[] } {
  const ids = uniq(rows.map((r) => r.id));
  if (!ids.length) return { id: null };
  if (ids.length === 1) return { id: ids[0] };
  if (/^https?:\/\//i.test(ref.trim())) {
    const want = comparableUrl(ref);
    const same = uniq(rows.filter((r) => r.apply_url && comparableUrl(r.apply_url) === want).map((r) => r.id));
    if (same.length === 1) return { id: same[0] };
  }
  const order = new Map([...plan.ids, ...plan.wideIds].map((id, i) => [id, i]));
  const sorted = ids.sort((x, y) => (order.get(x) ?? 1e9) - (order.get(y) ?? 1e9));
  return { id: null, candidates: sorted.slice(0, 10) };
}
