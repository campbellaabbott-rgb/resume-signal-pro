/**
 * Structural, trust and duplicate rules: Q1, Q2, L1, L2, G1 (EU/EEA later), I1 (individuals post projects only),
 * T1-T6, N1, D1-D3. Every fact is an input; an input R2 did not gather flags (fail closed).
 */
import { hostIn, normHost } from "./hosts.ts";
import { nameKey } from "./normalize.ts";
import { EU_EEA, ISO_COUNTRIES } from "./regions.ts";
import { brandInName, domainLabel, hamming, lookalikeOf, skeleton } from "./similar.ts";
import type { CheckFacts, Evidence, PostFields, RuleResult } from "./types.ts";

const ok = (rule: string, evidence: Evidence[] = []): RuleResult => ({ rule, outcome: "pass", evidence });
const res = (rule: string, refuse: Evidence[], flag: Evidence[] = []): RuleResult =>
  refuse.length ? { rule, outcome: "refuse", evidence: [...refuse, ...flag] } : flag.length ? { rule, outcome: "flag", evidence: flag } : ok(rule);

export const LIMITS = {
  title: { min: 3, max: 120 },
  description: { role: { min: 300, max: 10_000 }, project: { min: 150, max: 6_000 } },
  maxLinks: 5,
  expiryDays: [7, 14, 30] as readonly number[],
  employmentTypes: ["full_time", "part_time", "contract", "temporary", "internship"] as readonly string[],
  workModes: ["onsite", "hybrid", "remote"] as readonly string[],
} as const;

const URLISH = /\bhttps?:\/\/|\bwww\.|\b[a-z0-9-]+\.(?:com|net|org|io|co|me|ly|gg|app|xyz|info|biz|work|jobs)\b/i;
const EMAILISH = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
const PHONEISH = /(?:\+?\d[\s().-]?){7,}/;
const EMOJI = /\p{Extended_Pictographic}/u;

export function structureRules(f: PostFields, linkCount: number, posterKind: string): RuleResult[] {
  const out: RuleResult[] = [];
  // I1: individuals post projects only (owner answer Q6).
  out.push(posterKind === "individual" && f.kind !== "project" ? res("I1", [{ detail: "individuals may post projects only, not roles" }]) : ok("I1"));

  // Q1 junk.
  const q1: Evidence[] = [];
  const title = String(f.title ?? "").trim();
  if (title.length < LIMITS.title.min || title.length > LIMITS.title.max) q1.push({ detail: `title must be ${LIMITS.title.min}-${LIMITS.title.max} characters` });
  if (URLISH.test(title)) q1.push({ detail: "title holds a link" });
  if (EMAILISH.test(title)) q1.push({ detail: "title holds an email address" });
  if (PHONEISH.test(title)) q1.push({ detail: "title holds a phone number" });
  if (EMOJI.test(title)) q1.push({ detail: "title holds an emoji" });
  if (/[$€£₹₱]/.test(title)) q1.push({ detail: "title holds a money sign" });
  if (/!!/.test(title)) q1.push({ detail: "title holds !!" });
  const lim = f.kind === "project" ? LIMITS.description.project : LIMITS.description.role;
  const dlen = String(f.description ?? "").trim().length;
  if (dlen < lim.min || dlen > lim.max) q1.push({ detail: `description must be ${lim.min}-${lim.max.toLocaleString("en-US")} characters (now ${dlen})` });
  if (linkCount > LIMITS.maxLinks) q1.push({ detail: `at most ${LIMITS.maxLinks} links (found ${linkCount})` });
  if (!LIMITS.expiryDays.includes(f.expiryDays)) q1.push({ detail: "expiry must be 7, 14 or 30 days" });
  // Hours a week drive the project total (PJ11); an absurd figure would shrink it under the review line.
  if (f.kind === "project" && f.hoursPerWeek !== undefined && !(typeof f.hoursPerWeek === "number" && f.hoursPerWeek >= 1 && f.hoursPerWeek <= 80)) q1.push({ detail: "hours a week must be 1-80" });
  if (f.kind === "project" && f.budget?.type === "rate" && f.hoursPerWeek === undefined) q1.push({ detail: "a rate budget needs hours a week" });
  if (f.kind === "role" && !LIMITS.employmentTypes.includes(String(f.employmentType))) q1.push({ detail: "employment type missing or unknown" });
  const hasUrl = typeof f.apply?.url === "string" && f.apply.url.trim() !== "";
  const hasEmail = typeof f.apply?.email === "string" && f.apply.email.trim() !== "";
  if (hasUrl === hasEmail) q1.push({ detail: "give exactly one of an apply link or an apply email" });
  out.push(res("Q1", q1));

  // Q2 spam shape.
  const d = String(f.description ?? "");
  const upper = (d.match(/\p{Lu}/gu) ?? []).length;
  const lower = (d.match(/\p{Ll}/gu) ?? []).length;
  const nonSpace = d.replace(/\s/g, "");
  const symbols = (nonSpace.match(/[^\p{L}\p{M}\p{N}.,;:'"()\-/&%]/gu) ?? []).length;
  const q2: Evidence[] = [];
  if (upper + lower >= 40 && upper / (upper + lower) > 0.4) q2.push({ detail: `${Math.round((100 * upper) / (upper + lower))}% of letters are capitals` });
  if (nonSpace.length >= 40 && symbols / nonSpace.length > 0.2) q2.push({ detail: `${Math.round((100 * symbols) / nonSpace.length)}% symbols` });
  out.push(res("Q2", q2));

  // L1 / L2 place.
  const l1: Evidence[] = [], l2: Evidence[] = [];
  if (!LIMITS.workModes.includes(String(f.workMode))) l1.push({ detail: "work mode must be onsite, hybrid or remote" });
  const country = String(f.country ?? "").toUpperCase();
  if (f.workMode === "onsite" || f.workMode === "hybrid") {
    if (!country) l1.push({ detail: "onsite/hybrid needs a country" });
    if (!String(f.city ?? "").trim()) l1.push({ detail: "onsite/hybrid needs a city or region" });
    if (country && !ISO_COUNTRIES.has(country)) l2.push({ detail: `unknown country ${country}` });
  }
  const applicants = (f.applicantCountries ?? []).map((c) => String(c).toUpperCase());
  if (f.workMode === "remote" && f.kind === "role" && applicants.length === 0) l1.push({ detail: "remote roles name the countries they hire in" });
  for (const c of applicants) if (!ISO_COUNTRIES.has(c)) l2.push({ detail: `unknown applicant country ${c}` });
  const city = String(f.city ?? "");
  if (URLISH.test(city) || EMAILISH.test(city) || PHONEISH.test(city)) l2.push({ detail: "the city holds a link, email or phone number" });
  out.push(res("L1", l1));
  out.push(res("L2", l2));

  // G1: work located in the EU/EEA waits for the DSA representative (owner answer Q5).
  const g1: Evidence[] = [];
  if ((f.workMode === "onsite" || f.workMode === "hybrid") && EU_EEA.has(country)) g1.push({ detail: `work in ${country} (EU/EEA) cannot be posted yet` });
  const euApplicants = applicants.filter((c) => EU_EEA.has(c));
  if (f.workMode === "remote" && euApplicants.length) g1.push({ detail: `remote hiring in ${euApplicants.join(", ")} (EU/EEA) cannot be posted yet` });
  out.push(res("G1", g1));
  return out;
}

export interface TrustInput {
  fields: PostFields;
  facts: CheckFacts;
  /** Hosts of the apply URL, its final hop and description links (for owner host rules). */
  hosts: string[];
  applyEmail?: string;
}

export function trustRules({ facts, hosts, applyEmail }: TrustInput): RuleResult[] {
  const out: RuleResult[] = [];
  const p = facts.poster;
  const org = p.kind !== "individual";
  const e = facts.employer;
  const now = Date.parse(facts.now);

  // T4: suspended/banned → R; held → F; owner domain/host/email rules.
  const t4r: Evidence[] = [], t4f: Evidence[] = [];
  if (p.status === "suspended") t4r.push({ detail: "the posting account is suspended" });
  if (org && !e) t4f.push({ detail: "employer facts missing (fail closed)" });
  if (e?.status === "banned") t4r.push({ detail: "the employer domain is banned" });
  if (e?.status === "held") t4f.push({ detail: "the employer domain is held by the owner" });
  if (!Array.isArray(facts.ownerRules)) t4f.push({ detail: "owner rules not provided (fail closed)" });
  if (org && e && !["active", "held", "banned"].includes(String(e.status))) t4f.push({ detail: `employer status ${String(e.status)} unknown (fail closed)` });
  for (const r of facts.ownerRules ?? []) {
    const v = r.value.trim().toLowerCase();
    if (!v) continue;
    let hit: string | null = null;
    if (r.kind === "domain" && p.domain && (p.domain === v || p.domain.endsWith(`.${v}`))) hit = p.domain;
    if (r.kind === "host") hit = hosts.find((h) => hostIn(h, [v])) ?? null;
    if (r.kind === "email" && applyEmail && (applyEmail.toLowerCase() === v || applyEmail.toLowerCase().endsWith(`@${v}`))) hit = applyEmail;
    if (hit) (r.effect === "refuse" ? t4r : t4f).push({ detail: `owner ${r.kind} rule`, match: hit });
  }
  out.push(res("T4", t4r, t4f));

  if (!org) {
    // Individuals have no domain: T1/T2/T3/T6/N1 do not apply (N1i lives in PJ11).
    out.push(ok("T5", p.firstPostByAccount ? [{ detail: "first post by this account" }] : []));
    return out;
  }
  const domain = String(p.domain ?? "").toLowerCase();

  // T1: young domain, or unknown age on the domain's first post.
  if (!e) out.push(res("T1", [], [{ detail: "no employer facts" }]));
  else if (typeof e.rdapCreated === "string" && Number.isFinite(Date.parse(e.rdapCreated))) {
    const days = (now - Date.parse(e.rdapCreated)) / 86_400_000;
    out.push(days < 180 ? res("T1", [], [{ detail: `domain registered ${Math.max(0, Math.floor(days))} days ago`, match: e.rdapCreated }]) : ok("T1"));
  } else if (e.rdapCreated === undefined) out.push(res("T1", [], [{ detail: "domain age not looked up (fail closed)" }]));
  else out.push(e.priorPosts === 0 ? res("T1", [], [{ detail: "domain age unknown on its first post" }]) : ok("T1"));

  // T2: lookalike of a carried employer's domain; punycode.
  const t2: Evidence[] = [];
  if (domain.split(".").some((l) => l.startsWith("xn--")) || /[^\x00-\x7f]/.test(domain)) t2.push({ detail: "internationalised (punycode) domain", match: domain });
  if (!facts.carriedDomains) t2.push({ detail: "carried-domain index not provided (fail closed)" });
  else {
    const lk = lookalikeOf(domain, facts.carriedDomains, e?.ownCarriedDomains ?? []);
    if (lk) t2.push({ detail: `looks like ${lk.of}: ${lk.why}`, match: domain });
  }
  out.push(res("T2", [], t2));

  // T3: the display name is a carried employer's, from another domain.
  const t3: Evidence[] = [];
  if (!facts.carriedNameMatches) t3.push({ detail: "carried-name matches not provided (fail closed)" });
  for (const m of facts.carriedNameMatches ?? []) {
    if (nameKey(m.name) !== nameKey(p.displayName)) continue;
    if (!m.domains.map((x) => x.toLowerCase()).includes(domain)) t3.push({ detail: `"${m.name}" is carried (${m.token}) at ${m.domains.join(", ") || "no known domain"}`, match: domain });
  }
  // T3b: name vs domain (first post) and the famous-brand screen (always).
  const label = domainLabel(domain);
  const nk = nameKey(p.displayName);
  const lk2 = nameKey(label);
  if ((e?.approvedPosts ?? 0) === 0 && lk2 && !nk.includes(lk2) && !lk2.includes(nk)) t3.push({ detail: `display name "${p.displayName}" does not carry the domain name "${label}"` });
  const brand = brandInName(p.displayName);
  if (brand && !skeleton(label).includes(skeleton(brand.replace(/[^a-z0-9]/g, "")))) t3.push({ detail: `display name names "${brand}" but the domain is ${domain}` });
  out.push(res("T3", [], t3));

  // T5: recorded only (the design's T5 changes no outcome).
  out.push(ok("T5", p.firstPostByAccount ? [{ detail: "first post by this account" }] : []));

  // T6: shared-mailbox domain.
  out.push(e?.sharedMailbox === true ? res("T6", [], [{ detail: "a shared-mailbox domain (school, ISP, alumni): every post is reviewed" }])
    : typeof e?.sharedMailbox !== "boolean" ? res("T6", [], [{ detail: "shared-mailbox check not run (fail closed)" }]) : ok("T6"));

  // N1: a new employer (no carried board, no approved post) is reviewed until the owner approves one.
  const n1: Evidence[] = [];
  // Missing counts read as none (a new employer), never as established.
  if (e && (e.carriedTokens ?? []).length === 0 && (e.approvedPosts ?? 0) === 0) {
    n1.push({ detail: `new employer: post ${e.priorPosts + 1} with no carried board and no approved post` });
    if (!e.homepage) n1.push({ detail: "homepage not fetched" });
    else if (!e.homepage.resolved) n1.push({ detail: "homepage does not resolve" });
    else if (!e.homepage.mentionsName) n1.push({ detail: "homepage does not mention the display name" });
  } else if (e?.homepage && (!e.homepage.resolved || !e.homepage.mentionsName)) {
    n1.push({ detail: e.homepage.resolved ? "homepage does not mention the display name" : "homepage does not resolve" });
  }
  out.push(res("N1", [], n1));
  return out;
}

/** D2's key: what "the same job" means at one domain. R2 uses it to find candidates. */
export function titleLocationKey(f: Pick<PostFields, "title" | "workMode" | "city" | "country" | "applicantCountries">): string {
  const place = f.workMode === "remote" ? `remote:${[...(f.applicantCountries ?? [])].map((c) => c.toUpperCase()).sort().join(",")}` : `${String(f.country ?? "").toUpperCase()}:${nameKey(f.city ?? "")}`;
  return `${nameKey(f.title)}|${place}`;
}

export function duplicateRules(f: PostFields, facts: CheckFacts, simhash: string): RuleResult[] {
  const out: RuleResult[] = [];
  const now = Date.parse(facts.now);
  const org = facts.poster.kind !== "individual";
  // D1: a carried posting of the same job (roles from carried employers only).
  if (f.kind === "role" && org) {
    if (facts.carriedDuplicate === undefined) out.push(res("D1", [], [{ detail: "carried-duplicate check not run (fail closed)" }]));
    else if (facts.carriedDuplicate) out.push(res("D1", [{ detail: "this job is already on the board from your careers site", match: facts.carriedDuplicate.url ?? facts.carriedDuplicate.postingId }]));
    else out.push(ok("D1"));
  } else out.push(ok("D1"));

  // D2: the same domain already has it.
  if (facts.sameDomainDuplicates === undefined) out.push(res("D2", [], [{ detail: "same-domain duplicate check not run (fail closed)" }]));
  else {
    const d2: Evidence[] = [];
    for (const c of facts.sameDomainDuplicates) {
      if (facts.postId && c.postId === facts.postId) continue;
      if (c.status === "live" || c.status === "waiting_review" || c.status === "suspended") d2.push({ detail: `the same job is ${c.status.replace("_", " ")} — edit or renew that one`, match: c.postId });
      else if (c.status === "closed" || c.status === "expired") {
        const ended = c.endedAt ? Date.parse(c.endedAt) : NaN;
        const recent = !Number.isFinite(ended) || now - ended < 7 * 86_400_000;
        const exempt = c.status === "expired" && c.sameAuthor && c.renewals >= 2;
        if (recent && !exempt) d2.push({ detail: `the same job ${c.status} within 7 days — renew it instead`, match: c.postId });
      }
    }
    out.push(res("D2", d2));
  }

  // D3: template text from a different domain.
  if (facts.recentSimhashes === undefined) out.push(res("D3", [], [{ detail: "near-duplicate check not run (fail closed)" }]));
  else {
    const mine = String(facts.poster.domain ?? "").toLowerCase();
    const near = facts.recentSimhashes.filter((r) => r.postId !== facts.postId && (org ? r.domain.toLowerCase() !== mine : true) && hamming(r.hash, simhash) <= 3);
    out.push(near.length ? res("D3", [], near.slice(0, 5).map((n) => ({ detail: `near-identical text from ${n.domain}`, match: n.postId }))) : ok("D3"));
  }
  return out;
}

/** Hosts a post touches (apply, its hops, description links) for owner host rules. */
export function touchedHosts(urls: string[]): string[] {
  const out = new Set<string>();
  for (const u of urls) {
    try { out.add(normHost(new URL(/^www\./i.test(u) ? `https://${u}` : u).hostname)); } catch { /* not a URL */ }
  }
  return [...out];
}
