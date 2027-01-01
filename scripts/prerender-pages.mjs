// The pure decisions behind which pages the bake (scripts/prerender-seo.mjs)
// writes, what each one says when it has nothing live to say, and the date the
// sitemap gives it. No network, no filesystem, no build output: every function
// here is called by the bake and run against fixtures by the tests in
// src/test, so a rule printed on a page and the code that applies it are one.

import { createHash } from "node:crypto";
import { RECHECK_CLAUSE, websiteRef } from "./prerender-copy.mjs";

// ---- Every posting page the site has published, and what became of it ----
//
// MEASURED 2026-10-08 (SEO report, F2a): 364 of the 371 posting URLs in the
// last committed sitemap served the homepage copy. Each publish rebuilt the
// posting pages from the COMMITTED public/sitemap.xml, and a hosted build
// never commits what it writes, so the carry list was the one some local bake
// left behind weeks earlier; the previous publish's pages were never asked
// about, and the 300-row carry cap dropped the rest unread.
//
// So the carry base is what the LIVE site published: its sitemap and the
// ledger the previous bake served beside it (PRERENDER_LEDGER_PATH), with the
// committed copies only as a fallback. Every carried posting is re-checked
// with no cap, and one that no longer gets a page keeps a small noindex page
// that says why, for POSTING_STUB_KEEP_DAYS, instead of the homepage.
export const PRERENDER_LEDGER_PATH = "/prerender-ledger.json";
export const POSTING_STUB_KEEP_DAYS = 60;

/** Whole UTC days from one ISO date to another, or null when either is unreadable. */
export const dayDiff = (from, to) => {
  const a = Date.parse(`${String(from).slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${String(to).slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(a) && Number.isFinite(b) ? Math.round((b - a) / 86_400_000) : null;
};

/**
 * What one board detail read says about a carried posting: "found" (the board
 * still lists it), "gone" (the board answered that it does not: aged out, a
 * watched close, a description with no listed row, or no such posting), or
 * "unchecked" (no answer we can read: a refusal, an error, a timeout). Only a
 * real answer may retire a page.
 */
export function postingCheckState(status, body) {
  if (status === 200 && body && typeof body === "object") {
    if (body.job && typeof body.job === "object") return "found";
    if (body.job === null) return "gone";
  }
  if (status === 404) return "gone";
  return "unchecked";
}

/**
 * The posting paths a bake must account for. `recheck` maps every posting
 * path the ledger or a sitemap names (other than a kept stub) to the day it
 * was first published; `stubs` holds the ledger's gone postings still inside
 * the keep window, re-written without a re-check. A gone entry past the
 * window is dropped: by then a crawler has read its noindex, and the address
 * falls back to the homepage's canonical. A sitemap path the ledger names in
 * ANY state is the ledger's to decide, never re-added from a sitemap: an
 * expired gone path still named by a stale sitemap was re-read on every bake.
 */
export function postingCarryBase({ ledger, sitemaps = [], idFromPath, today, keepDays = POSTING_STUB_KEEP_DAYS, ceiling = null, reserve = null }) {
  const recheck = new Map();
  const stubs = new Map();
  let held = 0;
  // PAST THE KEEP WINDOW A PAGE BECOMES A TOMBSTONE, NOT THE HOMEPAGE (SEO
  // report 2026-10-12, SEO-002). A gone page past the window used to be
  // dropped, and its address fell back to index.html: an indexable copy of the
  // homepage at a URL a crawler already held. A tombstone is a file of under a
  // kilobyte that says noindex, kept for as long as the ledger names it.
  const tombstones = new Map();
  const postings = ledger && typeof ledger === "object" && ledger.postings && typeof ledger.postings === "object" ? ledger.postings : {};
  const named = new Set();
  // The previous publish's live set, which the ceiling hold reads (CRAWL18B-2).
  let liveCount = 0;
  for (const e of Object.values(postings)) if (e && typeof e === "object" && e.state === "live") liveCount++;
  for (const [path, e] of Object.entries(postings)) {
    if (!idFromPath(path) || !e || typeof e !== "object") continue;
    named.add(path);
    if (e.state === "tombstone") { tombstones.set(path, { ...e }); continue; }
    // A page this site just retired at the ceiling or for its expiry stays
    // retired, without a board read, for its hold (postingRetiredHeld): it
    // was re-read and re-admitted at the next bake, and its index and markup
    // flipped within two days.
    if (ceiling !== null && postingRetiredHeld(e, { today, liveCount, ceiling, reserve: reserve ?? 0 })) { stubs.set(path, { ...e }); held++; continue; }
    // A seeded entry (a URL published before the ledger existed, never re-read)
    // keeps its "no longer has a page of its own" page without a board read,
    // exactly as a gone one does: re-checking 459 of them a bake would spend the
    // whole read budget on URLs that serve no page either way.
    if (e.state === "gone" || e.state === "seeded" || e.seed === true) {
      const age = dayDiff(e.since, today);
      if (age !== null && age >= 0 && age <= keepDays) stubs.set(path, { ...e });
      else tombstones.set(path, { ...e });
      continue;
    }
    if (!recheck.has(path)) recheck.set(path, typeof e.first === "string" ? e.first : today);
  }
  for (const xml of sitemaps) {
    for (const m of String(xml || "").matchAll(/<loc>([^<]+)<\/loc>/g)) {
      const path = m[1].trim().replace(/^https?:\/\/[^/]+/, "");
      if (!idFromPath(path) || named.has(path) || recheck.has(path)) continue;
      recheck.set(path, today);
    }
  }
  return { recheck, stubs, tombstones, held, liveCount };
}

/**
 * HOW LONG A RETIRED PAGE STAYS RETIRED (SEO audit 2026-11-18, CRAWL18B-2).
 * Every retired page used to be re-read and re-admitted at the next bake, so
 * five pages went index, noindex, index within two days at the ceiling and
 * expiry edges (Insulet REQ-2026-18592: retired as expiring on 11-19, re-read,
 * retired again at the ceiling). Now a page retired as expiring stays retired
 * for POSTING_EXPIRY_NEAR_DAYS + 1 days, past the end it was retired for, and
 * one retired at the ceiling for POSTING_CEILING_HOLD_DAYS while the previous
 * publish's live set is at or above ceiling - reserve (below it there is room,
 * and the page competes again). The day is the entry's lastRetired, the day
 * it last went from a served page to a retired one (postingStubEntry).
 */
export const POSTING_CEILING_HOLD_DAYS = 7;
export function postingRetiredHeld(e, { today, liveCount, ceiling, reserve = 0 }) {
  if (!e || typeof e !== "object" || e.state !== "retired" || e.seed === true) return false;
  const age = dayDiff(typeof e.lastRetired === "string" ? e.lastRetired : e.since, today);
  if (age === null || age < 0) return false;
  if (e.basis === "expiring") return age < POSTING_EXPIRY_HOLD_DAYS;
  if (e.basis === "ceiling") return age < POSTING_CEILING_HOLD_DAYS && Number.isFinite(liveCount) && liveCount >= ceiling - reserve;
  return false;
}

/**
 * The retirement a ledger entry remembers (CRAWL18B-2): `lastRetired` is the
 * day the page last went from a served page to a retired one, and
 * `lastRetiredBasis` why. A retired entry keeps the day it was first retired
 * while it stays retired; a live entry carries both forward, so a page that
 * came back is visible as one.
 */
export function withRetiredMark(entry, prior) {
  const p = prior && typeof prior === "object" ? prior : {};
  if (typeof p.lastRetired !== "string") return entry;
  return { ...entry, lastRetired: p.lastRetired, ...(typeof p.lastRetiredBasis === "string" ? { lastRetiredBasis: p.lastRetiredBasis } : {}) };
}

/**
 * The ledger with every seeded posting URL the ledger does not already name
 * added as a "seeded" entry (`seed: true`): its page says it no longer has a
 * page of its own, and nothing about the posting, because it was never re-read;
 * the ledger keeps it apart from a checked removal. The seed
 * is the list of posting URLs this site published before the ledger existed
 * (scripts/seo-seed/), which served the homepage copy. A URL any sitemap still
 * names is left to the carry rule: it may be a live page. Idempotent: a path
 * the ledger names, in any state, is never seeded again.
 */
export function seedPostingLedger({ ledger, seedPaths = [], sitemaps = [], idFromPath, today }) {
  const base = ledger && typeof ledger === "object" ? ledger : {};
  const postings = { ...(base.postings && typeof base.postings === "object" ? base.postings : {}) };
  const inSitemap = new Set();
  for (const xml of sitemaps) {
    for (const m of String(xml || "").matchAll(/<loc>([^<]+)<\/loc>/g)) inSitemap.add(m[1].trim().replace(/^https?:\/\/[^/]+/, ""));
  }
  let added = 0;
  for (const raw of seedPaths) {
    const path = String(raw ?? "").trim().replace(/^https?:\/\/[^/]+/, "").replace(/\/+$/, "");
    if (!path || !idFromPath(path) || postings[path] || inSitemap.has(path)) continue;
    postings[path] = { state: "seeded", seed: true, since: today, first: today, title: null, company: null, token: null };
    added++;
  }
  return { ledger: { ...base, postings }, added };
}

// ---- The ceiling on the live posting set ----
//
// postingFreshBudget (below postingRowEligible) never adds a new page past
// the bake's POSTING_PAGE_CEILING, but carried pages had no bound at all, so
// the live set's bound was max(ceiling, carried). These two close it: when
// the carried pages alone are past the ceiling, the ones whose employer date
// is oldest (the soonest to leave the 30-day window anyway) give up their
// page first, to the honest "retired" page, never to the homepage; and the
// sitemap never names more posting pages than the ceiling, whatever reaches
// it (the design upgrade's README, decision 5, saw 454 advertised against a
// stated 400).

/**
 * The carried live pages that must give up their page so the live set fits
 * under the ceiling: the oldest employer-dated first. Returns NEW lists of the
 * ones to keep and the ones to retire, each in the order given (the caller
 * empties and refills its own array from them).
 */
export function postingCeilingSplit(carried, { ceiling, dateOf }) {
  const list = Array.isArray(carried) ? carried : [];
  if (list.length <= ceiling) return { keep: [...list], retire: [] };
  const ranked = list.map((x, i) => ({ x, i, d: String(dateOf(x) ?? "") })).sort((a, b) => (a.d === b.d ? a.i - b.i : a.d < b.d ? -1 : 1));
  const retire = new Set(ranked.slice(0, list.length - ceiling).map((r) => r.i));
  return { keep: list.filter((_, i) => !retire.has(i)), retire: list.filter((_, i) => retire.has(i)) };
}

// ---- The fresh reserve, made real (SEO-017) ----
//
// postingFreshBudget promised POSTING_FRESH_RESERVE new pages a bake "so the
// set keeps moving", but the ceiling split above retires only ABOVE the
// ceiling: with 500 carried pages live the budget was 0 and the 2026-10-18
// bake added 7 new pages from a pool of 1,200. The set renews itself only as
// carried pages die. Retiring the oldest-dated pages early would churn open,
// indexed postings; what may give way is a carried page whose markup expires
// within a few days anyway, to the honest "retired" page, until the carried
// set leaves room for the reserve. The ceiling is never broken.
export const POSTING_EXPIRY_NEAR_DAYS = 3;
/** A page retired as expiring stays retired this long (postingRetiredHeld). */
export const POSTING_EXPIRY_HOLD_DAYS = POSTING_EXPIRY_NEAR_DAYS + 1;

// THE PUBLISH RUNWAY (SEO audit 2026-12-06, upgrade 3). Static pages cannot
// change between publishes, and the owner publishes about weekly (the
// ledger's "gone" dates fell on 11-15, 11-22, 11-29 and 12-06). Of 50 posting
// pages sampled from the 12-06 bake, 16 were already 28-30 days past their
// employer's date, so from 12-07 they broke their own sentence ("served for at
// most 30 days") and stayed in the sitemap as index, follow until the next
// publish. A page is written live only with POSTING_MIN_DAYS_LEFT days of its
// window still ahead: a carried page with less retires (basis "expiring"),
// and a new pick with less is not taken, so the budget goes to fresher ones.
export const POSTING_MIN_DAYS_LEFT = 7;

/** True when the window closing on `validThrough` is at least `minDays` whole days after `today`; an unreadable date is not judged here. */
export function postingHasRunway(validThrough, today, minDays = POSTING_MIN_DAYS_LEFT) {
  if (typeof validThrough !== "string") return true;
  const d = dayDiff(today, validThrough);
  return d === null || d >= minDays;
}

/** The carried live pages with less than `minDays` of window left. Returns NEW lists to keep and to retire, each in the order given. */
export function postingRunwaySplit(carried, { today, validThroughOf, minDays = POSTING_MIN_DAYS_LEFT }) {
  const list = Array.isArray(carried) ? carried : [];
  const keep = [];
  const retire = [];
  for (const x of list) (postingHasRunway(validThroughOf(x), today, minDays) ? keep : retire).push(x);
  return { keep, retire };
}

/**
 * The carried live pages that give up their page so the fresh reserve fits:
 * only those whose validThrough is POSTING_EXPIRY_NEAR_DAYS away or less, the
 * soonest first, and no more than it takes to bring the carried set down to
 * ceiling - reserve. Returns NEW lists of the ones to keep and to retire, each
 * in the order given.
 */
export function postingReserveSplit(carried, { ceiling, reserve, today, validThroughOf, nearDays = POSTING_EXPIRY_NEAR_DAYS }) {
  const list = Array.isArray(carried) ? carried : [];
  const target = Math.max(0, ceiling - reserve);
  if (list.length <= target) return { keep: [...list], retire: [] };
  const near = list
    .map((x, i) => ({ i, v: validThroughOf(x) }))
    .filter((c) => typeof c.v === "string" && (() => { const d = dayDiff(today, c.v); return d !== null && d <= nearDays; })())
    .sort((a, b) => (a.v === b.v ? a.i - b.i : a.v < b.v ? -1 : 1));
  const retire = new Set(near.slice(0, list.length - target).map((c) => c.i));
  return { keep: list.filter((_, i) => !retire.has(i)), retire: list.filter((_, i) => retire.has(i)) };
}

/** The sitemap's posting entries, never more than the ceiling: the rest are dropped and counted. */
export function capPostingEntries(entries, { isPosting, ceiling }) {
  let n = 0;
  const kept = [];
  const dropped = [];
  for (const e of entries) {
    if (isPosting(e)) {
      if (n >= ceiling) { dropped.push(e); continue; }
      n++;
    }
    kept.push(e);
  }
  return { kept, dropped };
}

// ---- A file of under a kilobyte for an address whose page has done its work ----
/**
 * The tombstone a published address keeps once its noindex page has been
 * read for its keep window: noindex, no canonical, one link to where the
 * reader can go instead. Written as is, never through the app template (19
 * KB), so the ledger can keep every such address for as long as it names it.
 */
export function tombstoneHtml({ token = null, esc }) {
  const href = token ? `/jobs?company=${encodeURIComponent(String(token))}` : "/jobs";
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>No longer a page on this site</title><meta name="robots" content="noindex, follow"></head><body><h1>No longer a page on this site</h1><p>This address had a page here once. It has none now. <a href="${esc(href)}">Search the live job board</a>.</p></body></html>`;
  return html;
}

// ---- Once-published company pages (SEO-002) ----
//
// MEASURED 2026-10-12: /jobs/company/NBCUniversal3 answered 200 with the
// homepage copy, robots "index, follow" and a canonical to "/". It was in the
// sitemap of 2026-10-11 and the bake of 10-12 did not choose it, because the
// company set is the top 500 by open roles and moves every bake. 1,017 more
// company URLs from the committed sitemaps of the last months did the same.
// A company page this bake does not choose now keeps a page of its own,
// marked noindex, decided here; the ledger's `companies` map remembers each.
export const COMPANY_STUB_KEEP_DAYS = 60;

/** The token a company path names, or null. */
export function companyTokenOf(path) {
  const m = /^\/jobs\/company\/([^/?#]+)\/?$/.exec(String(path ?? "").trim());
  if (!m) return null;
  let t;
  try { t = decodeURIComponent(m[1]); } catch { return null; }
  return /^[A-Za-z0-9._~-]+$/.test(t) ? t : null;
}

/**
 * Every company path this site has published or still links: the previous
 * ledger's companies map and pages, the sitemaps it is handed, and the seed
 * (scripts/seo-seed/). Normalised to the path without a trailing slash.
 */
export function onceCompanyPaths({ ledger = null, sitemaps = [], seedPaths = [] }) {
  const out = new Set();
  const add = (p) => {
    const path = String(p ?? "").trim().replace(/^https?:\/\/[^/]+/, "").replace(/\/+$/, "");
    if (companyTokenOf(path)) out.add(path);
  };
  const l = ledger && typeof ledger === "object" ? ledger : {};
  for (const p of Object.keys(l.companies && typeof l.companies === "object" ? l.companies : {})) add(p);
  for (const p of Object.keys(l.pages && typeof l.pages === "object" ? l.pages : {})) add(p);
  for (const xml of sitemaps) for (const m of String(xml || "").matchAll(/<loc>([^<]+)<\/loc>/g)) add(m[1]);
  for (const p of seedPaths) add(p);
  return out;
}

/**
 * What a published company path this bake did not choose becomes:
 * "noindex" (the board still carries the token and a listing read inside its
 * age limit is on hand, so the page is its old page marked noindex, with no new
 * board read), "stub" (a short noindex page saying it no longer has a page of
 * its own, for COMPANY_STUB_KEEP_DAYS) or "tombstone" (under a kilobyte, kept).
 */
export function companyCarryState({ prior, today, onBoard, cachedYoung, keepDays = COMPANY_STUB_KEEP_DAYS }) {
  const p = prior && typeof prior === "object" ? prior : {};
  // AN EMPLOYER STILL ON THE BOARD IS NEVER TOMBSTONED (S13-047). A tombstone
  // is a 400-byte page with no app: a person who opens it gets "No longer a
  // page on this site" and no board. 60 days after its stub, every carried
  // employer was due one, still hiring or not (S13 sampled 14 of 15 still on
  // the board, Novant Health with 774 roles), because a carried token gets no
  // new listing read and so never looked "young" again. While the board
  // carries the token with open roles the page stays a stub, written through
  // the app template, which hydrates into the live board; only a token that
  // left the catalogue or serves nothing becomes a tombstone, and a tombstone
  // whose employer is back on the board is a stub again.
  if (onBoard) return cachedYoung ? "noindex" : "stub";
  if (p.state === "tombstone") return "tombstone";
  if (p.state === "stub") {
    const age = dayDiff(p.since, today);
    if (age !== null && age > keepDays) return "tombstone";
  }
  return "stub";
}

/** The ledger entry for one company path: a state that holds keeps the day it began. */
export function companyLedgerEntry({ prior, state, today, token, name = null, title = null, seed = false }) {
  const p = prior && typeof prior === "object" ? prior : {};
  const since = p.state === state && typeof p.since === "string" ? p.since : today;
  const out = { state, since, first: typeof p.first === "string" ? p.first : today, token };
  const nm = typeof name === "string" && name.trim() ? name.trim().slice(0, 80) : (typeof p.name === "string" ? p.name : null);
  if (nm) out.name = nm;
  if (typeof title === "string" && title) out.titleHash = createHash("sha1").update(title).digest("hex").slice(0, 12);
  if (seed || p.seed === true) out.seed = true;
  return out;
}

/**
 * The short noindex page a published company address keeps once this site no
 * longer gives the employer a page of its own. It says only that, and links
 * the live board filtered to the board: never "this employer stopped hiring",
 * which nothing here checked.
 */
export function companyStubPage({ path, token, name = null, esc }) {
  const nm = typeof name === "string" && name.trim() ? name.trim() : null;
  const board = `/jobs?company=${encodeURIComponent(String(token))}`;
  const head = nm ? `${nm} no longer has a page of its own here` : "This employer no longer has a page of its own here";
  return {
    path,
    robots: "noindex, follow",
    title: head,
    // Built up to the snippet budget (OBS-2): a long employer name drops the second sentence.
    description: [
      `${nm ?? "This employer"} no longer has a page of its own on this site. Its openings, where the board still carries any, are on the live board.`,
      `${nm ?? "This employer"} no longer has a page of its own on this site.`,
      "This employer no longer has a page of its own on this site.",
    ].find((d) => d.length <= 160),
    content: `
            <p><a href="/jobs">All openings</a> · <a href="/companies">Companies with a page of their own</a></p>
            <h1>${esc(head)}</h1>
            <p>This site gives a page of its own to a bounded set of employers, chosen again at every build, and ${nm ? esc(nm) : "this employer"} is not in the current set. This page states nothing about its openings. <a href="${esc(board)}">Its openings on the live board</a>, where the board still carries any, are counted when you open them.</p>
            <p><a href="/jobs">Search the live board</a></p>
          `,
  };
}

// ---- Duplicate company pages: one keeps its index (SEO-036) ----
//
// duplicateSkeletons noindexed EVERY page of a group whose text matched once
// names and numbers were out, so two boards carrying one feed both lost their
// pages (Martin Brower and Reyes Beverage Group, 498 roles each, 2026-10-11).
// Now one member of each group stays indexable: one already indexable on the
// live site (all of them, in this round, if several were: owner decision D7),
// otherwise the one with the most open roles. A member under the SAME name
// canonicalises to it; a member under a DIFFERENT name is noindex, follow with
// no canonical, because a canonical between two employers tells a crawler one
// is the other. A group whose every member fails the name gate keeps none.

/** The groups of keys that share a skeleton: two or more each. */
export function duplicateSkeletonGroups(items) {
  const by = new Map();
  for (const { key, skeleton } of items) by.set(skeleton, [...(by.get(skeleton) ?? []), key]);
  return [...by.values()].filter((ks) => ks.length > 1);
}

/**
 * What each member of each duplicate group does: { role: "keep" } stays
 * indexable, { role: "canonical", to } names the keeper, { role: "noindex" }
 * is marked noindex with no canonical.
 */
export function resolveDuplicateGroups({ groups, wasIndexable = () => false, openOf = () => 0, nameKeyOf, failsGate = () => false }) {
  const out = new Map();
  for (const g of groups) {
    // D7 FIRST: a member indexable on the live site today keeps its index
    // whether or not the name gate would refuse it (the caller lists it on the
    // dry run instead). Filtering by the gate first noindexed such a member,
    // and a group whose every member failed the gate went noindex in full.
    const already = g.filter((k) => wasIndexable(k));
    const eligible = g.filter((k) => !failsGate(k));
    if (!already.length && !eligible.length) { for (const k of g) out.set(k, { role: "noindex" }); continue; }
    const keepers = already.length
      ? already
      : [eligible.reduce((best, k) => ((openOf(k) ?? 0) > (openOf(best) ?? 0) ? k : best), eligible[0])];
    const keepSet = new Set(keepers);
    for (const k of g) {
      if (keepSet.has(k)) { out.set(k, { role: "keep" }); continue; }
      const sameName = keepers.find((x) => nameKeyOf(x) === nameKeyOf(k));
      out.set(k, sameName && !failsGate(k) ? { role: "canonical", to: sameName } : { role: "noindex" });
    }
  }
  return out;
}

/**
 * The sitemaps a bake carries posting URLs from. The committed sitemap is a
 * fallback for a bake that could not read the live ledger: a hosted build
 * never updates it, so once the live ledger is read it names nothing the
 * ledger does not already decide, only stale paths to re-read.
 */
export const carrySitemaps = ({ ledgerSource, liveSitemap, committedSitemap }) =>
  ledgerSource === "live" ? [liveSitemap ?? ""] : [liveSitemap ?? "", committedSitemap ?? ""];

/**
 * The noindex page a posting URL keeps once the posting has no live page
 * here. Three states, each saying only what the bake knows: "gone" (the board
 * answered that it no longer serves it, or, with basis "employer", the
 * employer's own hiring system did: B01), "retired" (still on the board, but
 * no longer carrying everything a page of its own must state, or another
 * page already carries the same requisition) and "unchecked" (the board did
 * not answer when this was built). Never the homepage, never indexed.
 */
export function postingStubPage({ path, id, state, since, title, company, companyLink, windowDays, duplicateOf = null, basis = null, ceiling = null, esc }) {
  // One line, as the posting's own page prints it (postingText): an employer's
  // double space is not part of the job, and the stub's title kept it.
  const t = typeof title === "string" && title.trim() ? title.replace(/\s+/g, " ").trim() : null;
  const c = typeof company === "string" && company.trim() ? company.replace(/\s+/g, " ").trim() : null;
  const what = t ? `${esc(t)}${c ? ` at ${esc(c)}` : ""}` : "This posting";
  const board = `/jobs?job=${encodeURIComponent(id)}`;
  const head = state === "gone"
    ? "This posting is no longer listed"
    : state === "retired" ? "This posting no longer has a page of its own" : "We could not re-check this posting";
  // A RETIRED PAGE SAYS ONLY WHAT THE BAKE KNOWS ABOUT IT. A seeded URL (one
  // published before the ledger existed) was never re-read, so its page may
  // not say it is still on the board; a page retired at the ceiling was, but
  // gave its place to a newer posting, which is all its page says.
  // A board link is the /jobs page with a dialog open, not a page of its own:
  // a crawler that follows it reads /jobs again (SEO-005), so it carries
  // rel="nofollow". A person loses nothing.
  const boardLink = (text) => `<a href="${board}" rel="nofollow">${text}</a>`;
  // A DUPLICATE POINTS AT ITS TWIN (SEO-039). It said "the same requisition as
  // another page on this site" while its own canonical named itself and its
  // robots said noindex, which tells a crawler nothing about where the
  // requisition lives. Now its canonical is the twin, and it carries no
  // noindex (a noindex beside a canonical to another URL is a contradiction).
  const twin = state === "retired" && typeof duplicateOf === "string" && duplicateOf.startsWith("/") ? duplicateOf : null;
  const retiredLead = twin
    ? `${what} is the same requisition as <a href="${esc(twin)}">another page on this site</a>, which now carries it.`
    : basis === "seed"
      ? `${what} had a page on this site once. This site no longer gives it one, and this page states nothing about it: whether it is still open was not checked. ${boardLink("The live board checks it when you open it")}.`
      : basis === "ceiling"
        ? `${what} is still on the live board, but this site keeps at most ${typeof ceiling === "number" ? ceiling : "a fixed number of"} posting pages and gives the places to the most recently posted ones, so this page states nothing more about it. ${boardLink("Open it on the live board")}.`
        : basis === "expiring"
          ? `${what} is still on the live board, but the date its employer put on it leaves it less than a week in the board's window, so this site gave its page to a newer posting and this page states nothing more about it. ${boardLink("Open it on the live board")}.`
          : `${what} is still on the live board, but no longer carries everything a page of its own must state, so this page states nothing more about it. ${boardLink("Open it on the live board")}.`;
  // CLOSED AT THE EMPLOYER (B01): the bake asked the employer's own system
  // and it answered that it no longer serves the posting, so this page says
  // that, and only that.
  // PAST THE EMPLOYER'S OWN END DATE (STRUCTURED-M1): an earlier read of the
  // employer's system stated when the posting closes, and that day passed.
  const lead = state === "gone" && basis === "employer"
    ? `${what} is no longer listed. When this page was built${since ? ` (${esc(since)})` : ""}, the employer's own hiring system answered that it no longer serves this posting, so this page states nothing more about it.`
    : state === "gone" && basis === "employer-stated end"
    ? `${what} is past the closing date its employer stated. When this page was built${since ? ` (${esc(since)})` : ""}, the end date the employer's own hiring system gave this posting had passed, so this page states nothing more about it.`
    : state === "gone"
    ? `${what} is no longer listed on this board${since ? ` (recorded ${esc(since)})` : ""}. That is a statement about this board, not about the employer: the posting may have been taken down, or the date the employer put on it passed the board's ${windowDays}-day window.`
    : state === "retired"
      ? retiredLead
      : `When this page was built the board did not answer for this posting, so this page states nothing about it. ${boardLink("The live board checks it when you open it")}.`;
  return {
    path,
    ...(twin ? { canonical: twin } : {}),
    robots: twin ? null : "noindex, follow",
    // The closure rides in the head (POSTING_CLOSED_META), so the React page
    // that hydrates over this one shows the posting gone, though the board
    // still serves its stored row.
    ...(state === "gone" && basis === "employer" ? { postingClosed: "employer" } : {}),
    title: t ? `${head} — ${t}` : head,
    // Built up to the snippet budget (OBS-2): a long title drops the employer, then itself.
    description: state === "gone" && basis === "employer"
      ? [
        `${t ? `${t}${c ? ` at ${c}` : ""}` : "This posting"} is no longer listed by its employer. Browse the live openings instead.`,
        `${t ?? "This posting"} is no longer listed by its employer.`,
        "This posting is no longer listed by its employer. Browse the live openings instead.",
      ].find((d) => d.length <= 160)
      : state === "gone" && basis === "employer-stated end"
      ? [
        `${t ? `${t}${c ? ` at ${c}` : ""}` : "This posting"} is past the closing date its employer stated. Browse the live openings instead.`,
        `${t ?? "This posting"} is past the closing date its employer stated.`,
        "This posting is past the closing date its employer stated. Browse the live openings instead.",
      ].find((d) => d.length <= 160)
      : state === "gone"
      ? [
        `${t ? `${t}${c ? ` at ${c}` : ""}` : "This posting"} is no longer listed on this board. Browse the live openings instead.`,
        `${t ?? "This posting"} is no longer listed on this board.`,
        "This posting is no longer listed on this board. Browse the live openings instead.",
      ].find((d) => d.length <= 160)
      : `${head}. Browse the live openings on the board.`,
    content: `
            <p><a href="/jobs">All openings</a></p>
            <h1>${head}</h1>
            <p>${lead}</p>
            <p>${companyLink ? `${companyLink} · ` : ""}<a href="/jobs">Search the live board</a></p>
          `,
  };
}

/**
 * The stub a kept ledger entry is rewritten from at a later bake, with no
 * board read: a gone or seeded page inside its window (postingCarryBase's
 * stubs). It carries the entry's basis: a posting the employer's own system
 * closed (basis "employer", B01) was rewritten with none from the second bake
 * on, so its page said the posting was gone from this board and not from the
 * employer, and its ledger entry lost the basis section 98-r2 G3 reads.
 */
export function keptPostingStub(path, e, idFromPath) {
  const out = { id: idFromPath(path), path, state: e.state === "gone" ? "gone" : "retired", seed: e.seed === true, title: e.title ?? null, company: e.company ?? null };
  if (typeof e.basis === "string") out.basis = e.basis;
  return out;
}

/**
 * The basis a stub's page is written with: a seeded URL's page says only that
 * it was never re-read; otherwise this bake's reason, or the reason the
 * ledger entry kept (postingStubEntry), so the page and its entry agree.
 */
export function postingStubPageBasis(stub, entry) {
  return stub.seed || (entry.seed && stub.state === "retired") ? "seed" : (stub.basis ?? entry.basis ?? null);
}

/**
 * The ledger entry for a posting URL that keeps a noindex page, and the
 * names that page prints: this bake's answer over the previous ledger's
 * entry. The employer is named by its own name (F1): a gone payload and an
 * older ledger carry the stored name ("Ms"), which the page and its meta
 * description printed. A state that holds keeps its first date.
 */
export function postingStubEntry({ stub, prior, today, first = null, employerName, tokenOf }) {
  const p = prior && typeof prior === "object" ? prior : {};
  const state = stub.seed === true ? "seeded" : stub.state;
  const since = p.state === state && typeof p.since === "string" ? p.since : today;
  const token = stub.job?.token ?? p.token ?? tokenOf(stub.id) ?? null;
  const company = employerName(token, stub.company ?? p.company ?? null) || null;
  const out = { state, since, first: p.first ?? first ?? today, title: stub.title ?? p.title ?? null, company, token };
  // A seeded URL keeps its own state ("seeded") and mark while it is carried:
  // it was never re-read, so the IndexNow ping never reports it as a removal
  // (scripts/indexnow-ping.mjs pings "gone" and "retired" only, S11-155).
  if (stub.seed === true || (p.seed === true && p.state === state)) out.seed = true;
  if (typeof stub.basis === "string") out.basis = stub.basis;
  // WHO CLOSED A GONE POSTING HOLDS WHILE IT STAYS GONE: a gone page is kept
  // without a board read, so nothing later can know better than the bake
  // that recorded it. A retired page is re-read every bake, and its reason
  // is that bake's alone (a page once retired at the ceiling may be retired
  // for its markup next), so its earlier reason is never carried.
  else if (state === "gone" && p.state === "gone" && typeof p.basis === "string") out.basis = p.basis;
  // The twin a duplicate canonicalises to rides in the ledger (SEO-039): the
  // carry dropped it, and every carried duplicate entry read duplicateOf null.
  if (state === "retired" && typeof stub.duplicateOf === "string" && stub.duplicateOf.startsWith("/")) out.duplicateOf = stub.duplicateOf;
  // The day it last went from a served page to a retired one (CRAWL18B-2):
  // kept while it stays retired, today when it was served at the last publish.
  if (state === "retired" && out.seed !== true) {
    const stays = p.state === "retired";
    out.lastRetired = stays ? (typeof p.lastRetired === "string" ? p.lastRetired : since) : today;
    const basis = stays && typeof p.lastRetiredBasis === "string" ? p.lastRetiredBasis : out.basis;
    if (typeof basis === "string") out.lastRetiredBasis = basis;
  }
  return out;
}

/**
 * WHO IS ONE EMPLOYER, for the bake. The layoff matcher's employer segment
 * (20260918100400, "WHO IS ONE EMPLOYER"): the client segment on a UKG token
 * (recruiting~CLIENT~uuid, recruiting2~CLIENT~uuid), the whole token on an EU
 * pod board (eu~slug), and otherwise the first '~' segment, which is the
 * tenant on Workday and Oracle and the token itself on a plain slug.
 *
 * The site's key is source + segment: employer_key(source, token) in SQL
 * (20261012100000), mirrored by employerKey in src/lib/employer-key.ts. The
 * companies facet the bake reads carries no source, and this module runs
 * under plain node on the hosted builder, where it cannot import that
 * TypeScript file, so the token's own shape stands in for the source: a
 * Workday token (tenant~wdN~site) never shares a key with an Oracle tenant
 * or a plain slug whose text matches its first segment, which is exactly the
 * merge that put Blackstone Inc.'s figures on a "Blackstone Shooting Sports"
 * board. Two facet entries never share a plain token, so a plain token is its
 * own employer here, as it is under the source-qualified key.
 *
 * Over the whole catalogue this key never joins two boards employerKey keeps
 * apart (the guard in
 * src/test/two-employers-sharing-a-name-are-not-one-employers-boards.test.ts
 * runs both over every board one hiring system carries). It may keep apart a
 * few boards employerKey joins: an ADP client's bare id and its id~site
 * boards, because a bare id could equally be a Paylocity board. Keeping apart
 * only costs pooling; joining would print one employer's openings as
 * another's.
 */
export function bakeEmployerKey(token) {
  const t = String(token ?? "").trim();
  const parts = t.split("~");
  const first = parts[0];
  if ((first === "recruiting" || first === "recruiting2") && parts.length >= 2) return `ukg:${first}~${parts[1]}`;
  if (first === "eu" && parts.length >= 2) return `eu:${t}`;
  if (parts.length >= 3 && /^wd\d+$/.test(parts[1])) return `workday:${first}`;
  if (parts.length >= 3) return `tenant3:${first}`;
  if (parts.length === 2) return `tenant2:${first}`;
  return `slug:${t}`;
}

/**
 * The employer boards that get a page this bake, ranked and gated on OPEN
 * roles (the count /jobs/company/{token} serves), each with the token of the
 * indexable page it canonicalises to (`primary`).
 *
 * SIBLINGS ARE ONE EMPLOYER UNDER ONE NAME: the same bakeEmployerKey and the
 * same normalised name. One employer running several boards under its name
 * gets one indexable page, the board with the most open roles; the rest
 * canonicalise to it, and only they pool their openings into it
 * (`employerPrimary` is that board, `sameEmployer` is true).
 *
 * TWO EMPLOYERS UNDER ONE NAME ARE NOT SIBLINGS. Grouping on the name alone
 * told crawlers, and the page's own pooled openings told readers, that every
 * board printing "Accenture" was one employer. They are kept apart now: the
 * smaller employer's page still canonicalises to the larger one, so no two
 * indexable pages share a title, but `sameEmployer` is false, it pools none of
 * the larger employer's openings, and nothing links it as that employer's
 * page. `displayName` gives the name; `unreadable` flags a board whose name is
 * still a system code, which gets a page but never an indexable one.
 */
/**
 * THE D7 COMPANY PAGES (owner decision 2026-10-25, docs/company-profiles/
 * name-gate-dry-run.md table 1 and the TRUSTED PAGES note in
 * docs/job-board-deploy-notes.md): they stay indexed and become trusted, by
 * fixing the name and the country underneath, never by loosening the gate.
 * The fix underneath moved their counts: once each Reyes board read only its
 * own brand, Martin Brower fell from the shared feed's ~498 open roles to 107,
 * under half of the ceiling's cut (299 on 2026-10-31), so the ceiling rotated
 * it out and its page went noindex on the 2026-10-31 publish; LCS's own board
 * holds 13 roles since job-board .96 reads the "All" pool site once. These
 * boards are `pin`ned in selectLanders: the ceiling never rotates them out.
 * Everything else still applies to them: the minimum open roles, the name
 * gate, the duplicate rule and the thin rule. Section 99zz (N4) judges the
 * same four pages live.
 */
export const D7_TRUSTED_COMPANY_TOKENS = Object.freeze([
  "icfcjb~ocs~CX_1", // Honeywell Aerospace
  "eexs~us2~CX_3001", // LCS
  "talent.reyesholdings.com", // Reyes Beverage Group
  "jobportal.martinbrower.com", // Martin Brower
]);

/** A live company page stays while its board holds this many open roles (selectLanders `keepFloor`). */
export const LANDER_KEEP_FLOOR = 50;
/** At most this many such pages above the ceiling, so the set cannot creep without bound. */
export const LANDER_KEEP_FLOOR_CAP = 120;

/**
 * THE D7 CAP (owner decision D7, 2026-10-11: "up to 2,000 indexed via a
 * tightened gate"). The plain ceiling (`max`, 500) chose the boards by open
 * roles alone; past it a board joins only through the growth tier
 * (selectLanders `growthMax` + `admit`), never on its count alone.
 */
export const LANDER_GROWTH_MAX = 2000;
/**
 * THE GROWTH TIER'S SWITCH (owner decision D7: "dry-run first; no page
 * indexable today drops out without owner sign-off"). false = DRY RUN: the
 * bake chooses its pages exactly as before the tier (the 500-board ceiling and
 * its D7 holds), and only logs and reports the growth pages it would choose
 * ("company growth DRY RUN" in the bake log, the JSON at
 * PRERENDER_GROWTH_REPORT, else the system temp folder). To turn the tier on
 * after reading the dry run, the owner changes this one line to `true`.
 */
export const LANDER_GROWTH_LIVE = false;
/**
 * Of each bake's LANDER_OPENINGS_READS listing reads, at most this many go to
 * growth candidates (ranked inside LANDER_GROWTH_MAX, no page yet), and only
 * after every chosen page whose listing is missing or older than
 * LANDER_OPENINGS_MAX_AGE_DAYS (listingReadOrder). No new board call: the same
 * reads, the same budget.
 */
export const LANDER_GROWTH_READS = 60;
/**
 * The most company pages the directory may hold (and so the most the bake
 * indexes). Round 13 held it to 1,100: /companies linked every one, under its
 * link ceiling (scripts/crawl-graph-guard.mjs DIRECTORY_LINK_CEILING, 1,200).
 * Round 14 gave each letter a page of its own (/companies/<letter>,
 * src/lib/company/letters.ts): past COMPANIES_INLINE_MAX /companies links
 * each letter's page and its largest employers, and every indexed company
 * page is one followed link from its letter's page (or, under a letter too
 * small for a page, from /companies itself), which the guard's
 * directoryProblems holds. So the room is D7's own cap, LANDER_GROWTH_MAX
 * (2,000): a letter page holds a letter's share of it, far under the
 * ceiling (src/test/get-found-r14-company-letters.test.ts). Past it a page new
 * to the index waits (companyDirectoryOverflow) rather than become a page no
 * directory links.
 */
export const COMPANIES_DIRECTORY_MAX = 2000;

export function selectLanders(companyFacet, { openOf, displayName = (c) => c.name.trim(), unreadable = () => false, max = 500, min = 8, keep = null, keepRatio = 0.5, keepFloor = LANDER_KEEP_FLOOR, keepFloorCap = LANDER_KEEP_FLOOR_CAP, pin = null, demand = null, demandMin = 50, demandCap = 40, growthMax = 0, admit = null }) {
  const size = (c) => (typeof c.open === "number" ? c.open : (c.count ?? 0));
  const ranked = (Array.isArray(companyFacet) ? companyFacet : [])
    // Tilde is allowed: Oracle/Workday compound tokens (tenant~dc~site) are
    // valid URL path segments, the list API accepts them, and the SPA route
    // serves them 200 (verified on Hilton, efet~us2~CX_1, 2026-07-26).
    .filter((c) => c && typeof c.token === "string" && /^[A-Za-z0-9._~-]+$/.test(c.token)
      && typeof c.name === "string" && c.name.trim()
      && (typeof openOf(c) === "number" ? openOf(c) >= min : (typeof c.count === "number" && c.count >= min)))
    .sort((a, b) => (openOf(b) ?? b.count ?? 0) - (openOf(a) ?? a.count ?? 0));
  let chosen = ranked.slice(0, max);
  // D7 AT THE CEILING (owner decision; the round's review, 2026-10-24): the
  // plain top `max` rotated boards indexable on the live site today out at
  // the cut (24 pages with 198-307 open roles each in the round's bake). A
  // board indexable today (`keep`) keeps its place while its open roles are
  // at least `keepRatio` of the cut's; it displaces the lowest-ranked NEW
  // boards, never another board indexable today and never a board of an
  // employer that has one (a secondary board pools its openings into its
  // employer's page: dropping PwC's campus board cut "across 3 hiring-system
  // boards" to one), so the set never passes the ceiling. Refusing a page new
  // to the index is what D7 allows.
  // A PINNED board (`pin`, D7_TRUSTED_COMPANY_TOKENS) is held whatever its
  // share of the cut, whether or not today's sitemap still lists it, and
  // ahead of the boards held by `keep`; it still needs `min` open roles.
  const inSet = (set, c) => !!(set && typeof set.has === "function" && set.has(c.token));
  const isKept = (c) => inSet(keep, c);
  const isPinned = (c) => inSet(pin, c);
  /** The boards the growth tier added (marked `growth` on the answer). */
  const growthTokens = new Set();
  // THE GROWTH TIER (get-found round 13): past the plain ceiling, up to
  // `growthMax` boards in all, a board ranked inside the first `growthMax`
  // joins when it is pinned, indexable today (`keep`), or `admit` says its own
  // listing already shows openings of its own (the bake: a young listing read
  // with LANDER_MIN_OPENINGS rows or more and a printable name). A count alone
  // never makes a page. With room past the ceiling, nothing indexable today
  // has to displace a new board, so the swap below does not run.
  const growing = growthMax > max;
  // A board indexable today needs the same evidence, or the keep floor's
  // open roles (keepFloor), as it did past the old ceiling (review M2): the
  // tier never holds a small page indexable today that the floor let go.
  const admitted = (c) => typeof admit === "function" && !!admit(c);
  const isGrowthIn = (c) => isPinned(c) || admitted(c) || (isKept(c) && (openOf(c) ?? c.count ?? 0) >= keepFloor);
  if (growing) {
    const have = new Set(chosen.map((c) => c.token));
    const inRank = new Set(ranked.slice(0, growthMax).map((c) => c.token));
    const extra = ranked.filter((c) => !have.has(c.token) && (isPinned(c) || (inRank.has(c.token) && isGrowthIn(c))))
      .sort((a, b) => Number(isPinned(b)) - Number(isPinned(a)));
    const room = Math.max(0, growthMax - chosen.length);
    const pinned = extra.filter(isPinned);
    const rest = extra.filter((c) => !isPinned(c)).slice(0, Math.max(0, room - pinned.length));
    if (pinned.length || rest.length) {
      const grown = new Set([...pinned, ...rest].map((c) => c.token));
      chosen = [...chosen, ...ranked.filter((c) => grown.has(c.token))]
        .sort((a, b) => (openOf(b) ?? b.count ?? 0) - (openOf(a) ?? a.count ?? 0));
      for (const t of grown) growthTokens.add(t);
    }
  }
  if (!growing && ((keep && keep.size) || (pin && pin.size)) && ranked.length > max && chosen.length) {
    const cut = openOf(chosen[chosen.length - 1]) ?? chosen[chosen.length - 1].count ?? 0;
    const held = ranked.slice(max)
      .filter((c) => isPinned(c) || (isKept(c) && (openOf(c) ?? c.count ?? 0) >= cut * keepRatio))
      .sort((a, b) => Number(isPinned(b)) - Number(isPinned(a)));
    const groupOf = (c) => `${bakeEmployerKey(c.token)}\u0000${String(displayName(c) ?? "").toLowerCase().replace(/\s+/g, " ").trim()}`;
    const keptGroups = new Set(ranked.filter((c) => isKept(c) || isPinned(c)).map(groupOf));
    const droppable = chosen.filter((c) => !isKept(c) && !isPinned(c) && !keptGroups.has(groupOf(c))).reverse();
    const n = Math.min(held.length, droppable.length);
    if (n) {
      const drop = new Set(droppable.slice(0, n).map((c) => c.token));
      chosen = [...chosen.filter((c) => !drop.has(c.token)), ...held.slice(0, n)]
        .sort((a, b) => (openOf(b) ?? b.count ?? 0) - (openOf(a) ?? a.count ?? 0));
    }
  }
  // A LIVE PAGE KEEPS ITS PLACE WHILE ITS BOARD HAS ROLES (SEO audit
  // 2026-12-06, upgrade 4). The ratio above is relative: on 2026-12-06 the cut
  // stood at 273, so Cinemark (116), Tory Burch (125) and VITAS (132), each
  // indexable since 2026-10-18, went to a stub while their boards still
  // listed over a hundred roles, and the rank their "[brand] jobs" pages had
  // built went with them. A board indexable today (`keep`) that is still out
  // after the swap stays while it holds at least `keepFloor` open roles, the
  // largest first, at most `keepFloorCap` of them above the ceiling. It adds
  // no page new to the index, and every later rule (the name gate, the
  // duplicate and thin rules) judges it as any other.
  if (keep && keep.size && keepFloor > 0 && keepFloorCap > 0) {
    const have = new Set(chosen.map((c) => c.token));
    const floor = ranked.filter((c) => isKept(c) && !have.has(c.token) && (openOf(c) ?? c.count ?? 0) >= keepFloor).slice(0, keepFloorCap);
    if (floor.length) chosen = [...chosen, ...floor].sort((a, b) => (openOf(b) ?? b.count ?? 0) - (openOf(a) ?? a.count ?? 0));
  }
  // DEMAND BOARDS ABOVE THE CEILING (SEO audit 2026-11-18, OPP-1;
  // src/data/demand-employers.ts): a board in `demand` that the volume cut
  // left out joins with at least `demandMin` open roles, at most `demandCap`
  // of them, the largest first. They are added after the cut and the D7
  // holds, so no board chosen above loses its place; every later rule (the
  // name gate, the duplicate and thin rules) judges them as any other.
  const isDemand = (c) => inSet(demand, c);
  if (demand && demand.size) {
    const have = new Set(chosen.map((c) => c.token));
    const extra = ranked.filter((c) => isDemand(c) && !have.has(c.token) && (openOf(c) ?? c.count ?? 0) >= demandMin).slice(0, Math.max(0, demandCap));
    if (extra.length) chosen = [...chosen, ...extra].sort((a, b) => (openOf(b) ?? b.count ?? 0) - (openOf(a) ?? a.count ?? 0));
  }
  const top = chosen
    .map((c) => {
      const open = openOf(c);
      const name = displayName(c);
      return { token: c.token, name, stored: c.name.trim(), open: typeof open === "number" ? open : null, count: typeof c.count === "number" ? c.count : null, unreadable: !!unreadable(c, name), ...(isDemand(c) ? { demand: true } : {}), ...(growthTokens.has(c.token) ? { growth: true } : {}) };
    });
  const nameKey = (c) => c.name.toLowerCase().replace(/\s+/g, " ").trim();
  const groupKey = (c) => `${bakeEmployerKey(c.token)}\u0000${nameKey(c)}`;
  // THE PAGE INDEXABLE TODAY STAYS THE CANONICAL ONE (D7): when two boards of
  // one employer swap places by open roles, the primary used to move with
  // them, and the URL in the index started pointing its canonical at the
  // other (PwC's crm board, indexable on 2026-10-24, would have canonicalised
  // to its Global board). A board in `keep` wins its group; otherwise the
  // largest does. The pooled count is the same either way. A pinned board
  // (D7) wins its group as one indexable today does.
  const kept = (c) => isKept(c) || isPinned(c);
  const better = (c, prev) => (kept(c) !== kept(prev) ? kept(c) : size(c) > size(prev));
  // One employer under one name: its board indexable today, else its largest.
  const primaryByGroup = new Map();
  for (const c of top) {
    const prev = primaryByGroup.get(groupKey(c));
    if (!prev || better(c, prev)) primaryByGroup.set(groupKey(c), c);
  }
  // Across employers sharing a name: the one indexable today, else the
  // largest of their primaries, carries the one indexable page for that title.
  const largestByName = new Map();
  for (const p of primaryByGroup.values()) {
    const prev = largestByName.get(nameKey(p));
    if (!prev || better(p, prev)) largestByName.set(nameKey(p), p);
  }
  return top.map((c) => {
    const own = primaryByGroup.get(groupKey(c));
    const named = largestByName.get(nameKey(c));
    const employerKey = bakeEmployerKey(c.token);
    return { ...c, employerKey, employerPrimary: own.token, primary: named.token, sameEmployer: bakeEmployerKey(named.token) === employerKey };
  });
}

/**
 * The boards whose openings an employer page pools: its own employer's boards
 * under its name (one bakeEmployerKey, one name), never a different employer
 * that merely shares the name.
 */
export function employerBoardsOf(landers, token) {
  const c = landers.find((x) => x.token === token);
  if (!c) return [];
  const own = c.employerPrimary ?? c.primary;
  return landers.filter((x) => (x.employerPrimary ?? x.primary) === own).map((x) => x.token);
}

/**
 * THE BOARDS AN EMPLOYER RUNS BELOW THE CUT (RC-S12-021). The ceiling chooses
 * boards one by one, so an employer's smaller board that missed the cut was
 * left out of its employer's pooled count, and /landers.json named no page for
 * it: the live PwC page said "across 3 hiring-system boards" while PwC's US
 * Experienced Careers board sat in the companies facet unpooled and unmapped
 * (2026-11-15). A board in the facet that shares a chosen employer's group
 * key (bakeEmployerKey and the printed name, as selectLanders groups them) and
 * was not chosen itself is a pooled member: it gets no page of its own, so the
 * ceiling still counts pages and not members, but its openings are summed on
 * its employer's page and the manifest maps it there. A board whose open count
 * is read as zero has nothing to pool and is left out. Pure.
 */
export function pooledMembersOf(companyFacet, landers, { openOf, displayName = (c) => c.name.trim() }) {
  const chosen = new Map((Array.isArray(landers) ? landers : []).map((c) => [c.token, c]));
  const nameKey = (s) => String(s ?? "").toLowerCase().replace(/\s+/g, " ").trim();
  const ownerOf = new Map();
  for (const c of chosen.values()) {
    const own = c.employerPrimary ?? c.primary;
    if (own === c.token) ownerOf.set(`${bakeEmployerKey(c.token)}\u0000${nameKey(c.name)}`, c);
  }
  const out = [];
  const seen = new Set();
  for (const c of Array.isArray(companyFacet) ? companyFacet : []) {
    if (!c || typeof c.token !== "string" || !/^[A-Za-z0-9._~-]+$/.test(c.token)) continue;
    if (typeof c.name !== "string" || !c.name.trim() || chosen.has(c.token) || seen.has(c.token)) continue;
    const name = displayName(c);
    const owner = ownerOf.get(`${bakeEmployerKey(c.token)}\u0000${nameKey(name)}`);
    if (!owner) continue;
    const open = openOf(c);
    if (typeof open === "number" && open <= 0) continue;
    seen.add(c.token);
    out.push({
      token: c.token, name, stored: c.name.trim(), open: typeof open === "number" ? open : null, count: typeof c.count === "number" ? c.count : null,
      employerKey: owner.employerKey ?? bakeEmployerKey(owner.token), employerPrimary: owner.token, primary: owner.primary, sameEmployer: owner.sameEmployer, member: true,
    });
  }
  return out;
}

/**
 * The employer page a board's postings link as their employer's own: the page
 * it canonicalises to, unless that page belongs to a different employer
 * sharing its name, in which case there is none (null) and the caller links
 * the live board filtered to the board itself.
 */
export function employerPageOf(landers, token) {
  const c = landers.find((x) => x.token === token);
  if (!c || c.sameEmployer === false) return null;
  return c.primary;
}

/**
 * The employer pages a bake writes, named and judged as the bake does: `D` is
 * the bake's bundle of the app's own modules. F1: the name is D.boardName's,
 * and a board whose printed name is still its tenant code gets a page that is
 * never indexable.
 */
export const bakeLanders = (companyFacet, { D, openOf, max, min, nameOf = null, keep = null, pin = null, demand = null, growthMax = 0, admit = null }) => selectLanders(companyFacet, {
  openOf,
  // SEO-006: `nameOf` is the bake's repaired name (scripts/prerender-names.mjs
  // bakeEmployerName: "Chubb External" prints as "Chubb"); the code-shape test
  // reads both the repaired and the app's own name.
  displayName: (c) => (nameOf ? nameOf(c) : D.boardName(c.token, c.name)),
  unreadable: (c, name) => D.isCodeShapedName(c.token, name) || (nameOf ? D.isCodeShapedName(c.token, D.boardName(c.token, c.name)) : false),
  ...(max ? { max } : {}),
  ...(min ? { min } : {}),
  ...(keep ? { keep } : {}),
  ...(pin ? { pin } : {}),
  // OPP-1: the demand boards, with their own floor and cap (src/data/demand-employers.ts).
  ...(demand ? { demand, demandMin: D.DEMAND_EMPLOYER_MIN_OPEN ?? 50, demandCap: D.DEMAND_EMPLOYER_CAP ?? 40 } : {}),
  // Get-found round 13: the growth tier past the plain ceiling.
  ...(growthMax ? { growthMax, admit } : {}),
});

/**
 * THE BOARDS WAITING FOR THE GROWTH TIER (get-found round 13): ranked inside
 * the first `growthMax` by open roles (at least `min`, the order and filter
 * selectLanders uses), with no page this bake. Their listing is what admits
 * them (selectLanders `admit`), so they are the growth reads' candidates,
 * largest first. `skip` drops a board the bake would never index (a tenant
 * code or a name the gate refuses). Pure.
 */
export function growthCandidatesOf(companyFacet, chosenTokens, { openOf, min = 8, growthMax = LANDER_GROWTH_MAX, skip = () => false }) {
  const have = chosenTokens instanceof Set ? chosenTokens : new Set(chosenTokens ?? []);
  return (Array.isArray(companyFacet) ? companyFacet : [])
    .filter((c) => c && typeof c.token === "string" && /^[A-Za-z0-9._~-]+$/.test(c.token)
      && typeof c.name === "string" && c.name.trim()
      && (typeof openOf(c) === "number" ? openOf(c) >= min : (typeof c.count === "number" && c.count >= min)))
    .sort((a, b) => (openOf(b) ?? b.count ?? 0) - (openOf(a) ?? a.count ?? 0))
    .slice(0, Math.max(0, growthMax))
    .filter((c) => !have.has(c.token) && !skip(c))
    .map((c) => c.token);
}

/**
 * WHICH LISTINGS A BAKE READS (get-found round 13). First every chosen page's
 * board with no listing young enough to print (never read, or older than
 * `maxAgeDays`), in the bake's order; then at most `candidateMax` growth
 * candidates with none, largest first; then the chosen pages' young listings,
 * oldest first (openingsToRead's order). `max` reads in all, the same number
 * as before: a candidate's read admits it on the next bake (a new page waits
 * a bake, as round 11's verdict has it). Pure.
 */
export function listingReadOrder({ chosen, candidates = [], cache, today, max = LANDER_OPENINGS_READS, candidateMax = LANDER_GROWTH_READS, maxAgeDays = LANDER_OPENINGS_MAX_AGE_DAYS }) {
  const c = cache && typeof cache === "object" ? cache : {};
  const young = (t) => !!youngEntry(c[t], today, maxAgeDays);
  const chosenList = Array.isArray(chosen) ? chosen : [];
  const stale = chosenList.filter((t) => !young(t));
  const seen = new Set(chosenList);
  const wanting = (Array.isArray(candidates) ? candidates : []).filter((t) => !seen.has(t) && !young(t)).slice(0, Math.max(0, candidateMax));
  const refresh = openingsToRead({ tokens: chosenList.filter(young), cache: c, today, max: chosenList.length, maxAgeDays });
  return [...stale, ...wanting, ...refresh].slice(0, Math.max(0, max));
}

/**
 * THE DIRECTORY'S ROOM (get-found round 13). /companies links every indexable
 * company page, under a link ceiling; a page the directory cannot list would
 * be indexed and linked from nowhere it can be found. When the indexable set
 * is larger than `cap`, the pages NEW to the index (not indexable today: D7)
 * go first, the fewest open roles first, until it fits. Returns the tokens to
 * mark noindex this bake. Pure.
 */
export function companyDirectoryOverflow({ indexable, cap = COMPANIES_DIRECTORY_MAX, wasIndexable = () => false, openOf = () => 0 }) {
  const list = [...(indexable ?? [])];
  const over = list.length - Math.max(0, cap);
  if (over <= 0) return [];
  return list.filter((t) => !wasIndexable(t))
    .sort((a, b) => (openOf(a) ?? 0) - (openOf(b) ?? 0) || String(a).localeCompare(String(b)))
    .slice(0, over);
}

/**
 * Rule 1 of the posting rule (which rows may get a page and job markup) lives
 * in a module of its own with no imports, so the app runs the same function
 * inside postingJsonLd (scripts/prerender-posting-rule.mjs).
 */
export { postingRowEligible } from "./prerender-posting-rule.mjs";
export { postingFreshNameReason } from "./prerender-posting-rule.mjs";

/**
 * WHETHER THE POSTING POOL'S WALK READS ANOTHER PAGE OF THE NEWEST LIST (B02).
 *
 * The walk reads up to `pages` list pages and stops at `rowCap` rows, as it
 * always has. Past that it reads on, to `maxPages` at most, only while the rows
 * a new page may come from (`selectable`: rule 1 and postingFreshNameReason
 * both pass) are fewer than the new pages it may write, and only while the
 * bake's board reads left exceed that number, so the details of the postings
 * it chooses can still be read. A walk with no new pages to write reads none.
 */
export function postingPoolWalksOn({ page, rows, selectable, freshBudget, budgetLeft, pages, maxPages, rowCap }) {
  if (!(freshBudget > 0)) return false;
  if (page < pages && rows < rowCap) return true;
  return page < maxPages && selectable < freshBudget && budgetLeft > freshBudget;
}

/**
 * THE ORDER THE NEW-PAGE BUDGET TAKES ITS CANDIDATES IN (B04: LINK-07, F09).
 *
 * The budget went to the newest rows of the board, and only 71 of 491 live
 * company pages shared a token with a posting page (2026-11-06): a company
 * page listed its own openings as plain text because none of them had a page.
 * Now the employers with a company page this bake writes come first, one
 * candidate per employer per round, up to `perEmployer` each, and an employer
 * with no carried posting page before one that has some. Each employer's
 * candidates are its rows in the newest pool first, then its company page's
 * cached openings (`cached`, ids only: their rows are read and judged after
 * the detail read). Every other pool row follows, in the pool's own order.
 * Nothing is added past the budget and no cap moves: this is only an order.
 * Pure; a row or id appears once.
 */
export function freshPoolOrder({ pool, pageTokens, hasPage, carriedTokens = new Set(), cached = () => [], perEmployer = 3 }) {
  const rows = Array.isArray(pool) ? pool.filter((r) => r && typeof r.id === "string") : [];
  const tokenOf = (r) => (typeof r.token === "string" && r.token ? r.token : null);
  const inPool = new Set(rows.map((r) => r.id));
  const poolByToken = new Map();
  for (const r of rows) {
    const t = tokenOf(r);
    if (!t) continue;
    if (!poolByToken.has(t)) poolByToken.set(t, []);
    poolByToken.get(t).push(r);
  }
  const tokens = [];
  const seenTokens = new Set();
  for (const t of [...(pageTokens ?? []), ...poolByToken.keys()]) {
    if (typeof t !== "string" || !t || seenTokens.has(t) || !hasPage(t)) continue;
    seenTokens.add(t);
    tokens.push(t);
  }
  // No carried posting page first; the order within each half is kept.
  const ordered = [...tokens.filter((t) => !carriedTokens.has(t)), ...tokens.filter((t) => carriedTokens.has(t))];
  const queue = new Map(ordered.map((t) => {
    const own = poolByToken.get(t) ?? [];
    const fromCache = (cached(t) ?? [])
      .filter((c) => c && typeof c.id === "string" && !inPool.has(c.id))
      .map((c) => ({ id: c.id, token: t, cached: true }));
    const ids = new Set();
    return [t, [...own, ...fromCache].filter((c) => (ids.has(c.id) ? false : (ids.add(c.id), true))).slice(0, perEmployer)];
  }));
  const out = [];
  const taken = new Set();
  for (let round = 0; round < perEmployer; round++) {
    for (const t of ordered) {
      const c = queue.get(t)[round];
      if (c && !taken.has(c.id)) { taken.add(c.id); out.push(c); }
    }
  }
  for (const r of rows) if (!taken.has(r.id)) { taken.add(r.id); out.push(r); }
  return out;
}

/**
 * HOW MANY NEW POSTING PAGES ONE BAKE MAY ADD (rule 3 of the bake's posting
 * block). The carried set has no cap: every URL the live site published is
 * re-checked and keeps its page while the posting lives (L13-36). The budget
 * for postings that never had a page is `cap` less the carried live pages,
 * never below `reserve` (so the set keeps moving), and never past `ceiling`
 * live pages in all. So `cap` is the size the set aims at, NOT a bound on it:
 * with 300 or more carried pages the reserve takes the set past `cap`, and the
 * bound on the live set is max(ceiling, carried live).
 *
 * The 2026-10-11 bake carried 454 live pages and added 46: 500, the ceiling,
 * against a `cap` of 400 that a guard still read as the bound.
 */
export function postingFreshBudget({ carriedLive, cap, reserve, ceiling }) {
  return Math.max(0, Math.min(ceiling - carriedLive, Math.max(cap - carriedLive, reserve)));
}

/**
 * A fixed number of board reads for one bake. Every read takes one; once it
 * is spent, take() answers false and the caller treats the read as not made.
 * The build server's address has one day row at the board's build cap, so a
 * bake that could make unbounded reads could exhaust that day for the next.
 */
export function callBudget(limit) {
  let used = 0;
  return {
    take() { if (used >= limit) return false; used++; return true; },
    get used() { return used; },
    get left() { return limit - used; },
  };
}

// ---- The date the sitemap gives a page ----
//
// MEASURED 2026-10-08 (SEO report, S3): all 1,267 sitemap entries carried the
// publish date, so every page claimed to change on every publish and search
// engines learn to ignore a date like that. A page's date now moves only when
// what it says moves: the fingerprint of its served text, with every date
// stamp taken out (a "built on" line changing is not the page changing), is
// kept in the ledger beside the date it last changed. A page with a date of
// its own (a guide's dateModified) carries that date instead.

/**
 * A fingerprint of what a page says, blind to the date stamps in it. With
 * `blindCounts`, blind to every number too: on a page whose figures are
 * counts measured at the build (a company page, a field page, the board),
 * a count moving is not the page changing (SEO-025: every one of the 484
 * company pages and 17 field pages was re-dated, and pinged, on every bake).
 */
export function contentFingerprint(text, { blindCounts = false } = {}) {
  let blind = String(text ?? "")
    .replace(/\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z| UTC)?)?/g, "<date>");
  // Only the text is blinded, never a tag: a listed opening's link carries its
  // id, and a different opening listed is the page changing.
  if (blindCounts) blind = blind.split(/(<[^>]*>)/).map((part) => (part.startsWith("<") ? part : part.replace(/\d[\d,.]*\+?/g, "<n>"))).join("");
  return createHash("sha1").update(blind).digest("hex").slice(0, 16);
}

/** Page families whose numbers are counts measured at the build, not what the page says. */
export const COUNT_BEARING = (path) => path === "/" || path === "/pricing" || path === "/jobs" || path === "/companies" || /^\/companies\/[a-z0-9-]+$/.test(String(path)) || path === "/explore" || path === "/agents"
  // The four data pages print measured counts too (SEO-025's remainder: two
  // bakes 15 minutes apart re-dated all four on counts alone), and so does
  // /pricing since the homepage switch-over (its free card's open postings).
  || path === "/ghost-job-index" || path === "/entry-level-index" || path === "/hiring-trends" || path === "/pay-transparency"
  || String(path).startsWith("/jobs/company/") || String(path).startsWith("/jobs/field/")
  // The city pages (get-found round 16) print their counts too.
  || String(path).startsWith("/jobs/in/");

/** The ledger's fingerprint version: 2 is count-blind on COUNT_BEARING pages. */
export const FINGERPRINT_VERSION = 2;

/**
 * The dates one page carries: `changed`, the day its fingerprint last moved,
 * and `lastmod`, the sitemap's date, which is `changed` or, for a page with a
 * date of its own (a guide's `updated`), the later of the two, so a guide
 * whose text moved without its stated date moving still says it changed.
 * `fp` is this bake's fingerprint (version FINGERPRINT_VERSION); `legacyFp`
 * the old algorithm's, compared only against a ledger entry written before the
 * version existed, so the switch itself re-dates nothing. With `exact`, a
 * stated date is the lastmod itself (a data page's measurement day).
 */
export function pageDates({ fp, legacyFp, prior, today, stated = null, exact = false, floor = null }) {
  const p = prior && typeof prior === "object" ? prior : null;
  const same = !!p && (p.fpv === FINGERPRINT_VERSION ? p.fp === fp : p.fp === legacyFp);
  const priorChanged = p && typeof p.changed === "string" ? p.changed : p && typeof p.lastmod === "string" ? p.lastmod : null;
  const changed = same && priorChanged && priorChanged <= today ? priorChanged : today;
  const st = typeof stated === "string" && /^\d{4}-\d{2}-\d{2}/.test(stated) ? (stated.slice(0, 10) > today ? today : stated.slice(0, 10)) : null;
  // A stated page the ledger has never seen takes its stated date: the build
  // day is not the day a guide changed. An EXACT stated date (B09, DATE-09) is
  // the day the page's figures were measured, the date its Dataset markup
  // states: the sitemap says that day and no other, whatever the count-blind
  // fingerprint did.
  const lastmod = st ? (exact || !p ? st : (st > changed ? st : changed)) : changed;
  // CRAWL-9: `floor` is a day the lastmod may not be earlier than (see
  // withLastmodFloor below).
  return withLastmodFloor({ lastmod, changed: st && !p ? st : changed, fp, fpv: FINGERPRINT_VERSION }, floor, today);
}

/**
 * A PAGE'S DATES WITH A DAY ITS LASTMOD MAY NOT BE EARLIER THAN (SEO audit
 * 2026-11-18, CRAWL-9): a posting page's employer-stated date. The
 * fingerprint is blind to dates, so MGM 281193, re-dated by its employer to
 * 11-12, kept the lastmod 11-08 of its first text, a sitemap date saying the
 * page had not changed since before it was posted. `dates` is pageDates'
 * answer (or null); a floor after `today` counts as today; `changed`, the day
 * the text last moved, is left as it was.
 */
export function withLastmodFloor(dates, floor, today) {
  if (!dates || typeof floor !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(floor)) return dates;
  const f = floor.slice(0, 10) > today ? today : floor.slice(0, 10);
  return f > dates.lastmod ? { ...dates, lastmod: f } : dates;
}

/**
 * The lastmod for one page: its own stated date when it has one, else the
 * date the ledger recorded when its fingerprint last changed, else today.
 */
export function pageLastmod({ fingerprint, prior, today, stated = null }) {
  if (typeof stated === "string" && /^\d{4}-\d{2}-\d{2}/.test(stated)) {
    const d = stated.slice(0, 10);
    return d > today ? today : d;
  }
  if (prior && typeof prior === "object" && prior.fp === fingerprint && typeof prior.lastmod === "string" && prior.lastmod <= today) {
    return prior.lastmod;
  }
  return today;
}

// ---- What a company page says about its own employer (SEO report, S1) ----
//
// 485 of the 487 company pages were one template paragraph with the name and
// the count swapped, linking only to themselves. Each now lists that
// employer's own openings: the posting pages this bake wrote for it, then the
// board's own listing of its newest roles, each linked to the posting on the
// live board. The listing costs one board read per employer, so a bake reads
// LANDER_OPENINGS_READS of them (never-read or oldest first) and keeps every
// answer in the ledger for LANDER_OPENINGS_MAX_AGE_DAYS; the rest of the
// reads stay with the posting pages, inside the build cap. Where its roles
// are and in which fields (get_company_intel) are printed too, but a place
// and a field are shared by hundreds of employers, so they do not make a
// page its own: fewer than LANDER_MIN_OPENINGS openings on an answered
// listing, or a page whose text matches another page's once names and
// numbers are taken out, goes out as noindex.
export const LANDER_OPENINGS_READS = 100;
export const LANDER_OPENINGS_MAX_AGE_DAYS = 14;
// 30 rows a page (get-found round 12; round 1 #5: the pages listed 10 of
// hundreds): one read each, as before, inside the board's anonymous page
// ceiling of 60 rows, so the call count and BAKE_BOARD_CALL_BUDGET are unchanged.
export const LANDER_OPENINGS_SHOWN = 30;
export const LANDER_MIN_OPENINGS = 3;

/**
 * get_company_intel FOR EACH EMPLOYER PAGE, UNDER ONE DEADLINE (2026-10-18).
 *
 * When the RPC was slow, 500 employers at an 8-second timeout each ran past
 * the publish build's time limit and the publish failed, so Lovable put a
 * 90-second deadline on the whole phase and stopped after 18 failures in a
 * row. Past either, the remaining employers get no intel. That never costs a
 * page: a page with no intel states no places or fields (landerFacts of
 * nothing is empty) and is written all the same, so an employer page the
 * bake chose is never dropped because its intel read timed out or was never
 * made. `fetchIntel(token)` answers the parsed body, or null on a refusal;
 * `now` is the clock, injectable for the test.
 */
export async function readCompanyIntel({ tokens, fetchIntel, deadlineMs = 90_000, maxFailRun = 18, batch = 6, now = Date.now }) {
  const intelOf = new Map();
  const deadline = now() + deadlineMs;
  let failRun = 0;
  let skipped = 0;
  for (let i = 0; i < tokens.length; i += batch) {
    if (now() > deadline || failRun >= maxFailRun) { skipped = tokens.length - i; break; }
    await Promise.all(tokens.slice(i, i + batch).map(async (token) => {
      try {
        const j = await fetchIntel(token);
        if (j && typeof j === "object" && !Array.isArray(j)) { intelOf.set(token, j); failRun = 0; }
        else failRun++;
      } catch { failRun++; }
    }));
  }
  return { intelOf, skipped };
}

/**
 * THE NEWEST ROLES' MIX FOR THE COMPANY PAGES' OPENING ANSWER (SEO + GEO round
 * 52): get_company_directory_facts in batches of at most
 * DIRECTORY_FACTS_BATCH boards (the reader's own p_tokens[1:60] cap), one
 * batch at a time, never one call per board. It is a PostgREST read, not a
 * job-board call: it spends nothing from BAKE_BOARD_CALL_BUDGET or the
 * board's build cap. Its cost, from the reader's own limits (2027-01-01): it
 * reads at most 400 index-ordered rows a board (60 boards = at most 24,000
 * rows) under its own 8-second statement timeout, so ~500 pages are 9 calls;
 * the phase stops at `deadlineMs` or after `maxFailRun` failed batches, and
 * every board left unread prints no split (our side, never the employer's).
 * `fetchFacts(tokens)` answers the parsed rows, or null.
 */
export const DIRECTORY_FACTS_BATCH = 60;
export async function readDirectoryFacts({ tokens, fetchFacts, deadlineMs = 45_000, maxFailRun = 2, batch = DIRECTORY_FACTS_BATCH, now = Date.now }) {
  const asked = [...new Set((tokens ?? []).filter((t) => typeof t === "string" && t))];
  const size = Math.max(1, Math.min(DIRECTORY_FACTS_BATCH, batch));
  const rowsOf = new Map();
  const deadline = now() + deadlineMs;
  let failRun = 0;
  let calls = 0;
  let skipped = 0;
  for (let i = 0; i < asked.length; i += size) {
    if (now() > deadline || failRun >= maxFailRun) { skipped += asked.length - i; break; }
    const chunk = asked.slice(i, i + size);
    calls++;
    try {
      const rows = await fetchFacts(chunk);
      if (!Array.isArray(rows)) { failRun++; skipped += chunk.length; continue; }
      failRun = 0;
      const want = new Set(chunk);
      // A row answers only for its own token, and only for one this batch asked.
      for (const r of rows) if (r && typeof r.company_token === "string" && want.has(r.company_token)) rowsOf.set(r.company_token, r);
    } catch { failRun++; skipped += chunk.length; }
  }
  return { rowsOf, calls, skipped, asked: asked.length };
}

/**
 * THE GROWTH READ FOR THE EMPLOYER PAGES' "IS {X} HIRING?" LINE (SEO audit
 * 2026-11-28, upgrade 7): ONE batched get_company_growth call over every
 * lander token, never one per token, taken from the bake's board-call
 * ceiling (`budget`, one read reserved from boardBudget before the posting
 * block can spend it). `fetchGrowth(tokens)` answers the parsed rows, or
 * null on a refusal. Any outcome but an array of rows -- no budget left, a
 * refusal, a throw, a timeout -- is `state` "skipped" or "failed" with no
 * rows, and every page then prints no growth sentence: a read we did not make
 * is our side, never a reading of the employer.
 */
export async function readLanderGrowth({ tokens, budget, fetchGrowth }) {
  const asked = [...new Set((tokens ?? []).filter((t) => typeof t === "string" && t))];
  if (!asked.length) return { rows: null, state: "none", asked: 0 };
  if (!budget || !budget.take()) return { rows: null, state: "skipped", asked: asked.length };
  try {
    const rows = await fetchGrowth(asked);
    return Array.isArray(rows) ? { rows, state: "read", asked: asked.length } : { rows: null, state: "failed", asked: asked.length };
  } catch {
    return { rows: null, state: "failed", asked: asked.length };
  }
}

/** Up to three named places and three named fields from one get_company_intel answer. */
export function landerFacts(intel, { countryName, fieldLabel }) {
  const rows = (v, key) => (Array.isArray(v) ? v : [])
    .filter((r) => r && typeof r[key] === "string" && r[key] && typeof r.n === "number" && r.n > 0)
    .slice(0, 3);
  const countries = rows(intel?.countries, "country")
    .map((r) => ({ code: r.country, name: countryName(r.country) }))
    .filter((r) => r.name);
  const fields = rows(intel?.categories, "category")
    .filter((r) => r.category !== "other")
    .map((r) => ({ slug: r.category, label: fieldLabel(r.category) }))
    .filter((r) => r.label);
  // Whether the read holds roles in any field it does not name ("other"
  // included): a head that names fields says "and more" only then
  // (get-found round 11).
  const answeredRows = (Array.isArray(intel?.categories) ? intel.categories : []).filter((r) => r && typeof r.category === "string" && r.category && typeof r.n === "number" && Number.isFinite(r.n) && r.n > 0);
  // And how many roles the read sorted into fields: a head names a field only
  // when the read counts no more roles than the page does (the read covers the
  // whole hiring system a board sits on; the pay line's `pooled` test).
  return { countries, fields, fieldsMore: answeredRows.length > fields.length, fieldsTotal: answeredRows.reduce((t, r) => t + r.n, 0), pay: landerPayFloor(intel), board: landerBoardFacts(intel, { countryName, fieldLabel }) };
}

/**
 * THE BOARD'S OWN FIELDS AND COUNTRIES, AND ITS OWN TOTAL (get-found round 12,
 * migration 20261231030000): board_open, board_categories and board_countries
 * count only the board's own open rows, where the rest of the answer reads the
 * whole hiring system (every site of a Workday tenant). Null when the answer
 * carries no such keys (a database the migration has not reached): the page
 * then reads as round 11 left it. `fieldsTotal` is the roles the named fields
 * hold; `fieldsMore` is true when the board holds roles outside them ("other",
 * an unnamed field, a fourth field), which only the board's own total can say.
 */
/** Whether one get_company_intel answer carries the board's own keys (migration 20261231030000). */
export const hasBoardKeys = (intel) => !!intel && Number.isInteger(intel.board_open) && intel.board_open >= 0 && Array.isArray(intel.board_categories) && Array.isArray(intel.board_countries);

/** The share of a page's counted roles the board's own read must hold before the head names its fields. */
export const BOARD_READ_COVERS = 0.9;

export function landerBoardFacts(intel, { countryName, fieldLabel }) {
  if (!hasBoardKeys(intel)) return null;
  const open = intel.board_open;
  const ok = (r, key) => r && typeof r[key] === "string" && r[key] && Number.isInteger(r.n) && r.n > 0;
  const named = intel.board_categories.filter((r) => ok(r, "category") && r.category !== "other").slice(0, 3)
    .map((r) => ({ slug: r.category, label: fieldLabel(r.category), n: r.n })).filter((r) => r.label);
  const fieldsTotal = named.reduce((t, r) => t + r.n, 0);
  // A read whose named fields hold more roles than its own total is no read.
  if (fieldsTotal > open) return null;
  const countries = intel.board_countries.filter((r) => ok(r, "country")).slice(0, 3)
    .map((r) => ({ code: r.country, name: countryName(r.country) })).filter((r) => r.name);
  return { open, fields: named.map(({ slug, label }) => ({ slug, label })), fieldsTotal, fieldsMore: fieldsTotal < open, countries };
}

/**
 * THE FIELD PAGES A COMPANY PAGE LINKS (get-found round 13): the board's own
 * fields when the read carries them (round 12), else the read's. The field
 * pages list an employer only under one of these (the bake's fieldEmployers),
 * so every field page that lists a company is linked back from it.
 */
export function landerFieldLinks(facts, { boardShown = true } = {}) {
  // The board's own fields only when the page prints them (data-board-fields,
  // review L8): a link never names a field the page does not.
  const own = boardShown && facts?.board && Array.isArray(facts.board.fields) && facts.board.fields.length ? facts.board.fields : null;
  return (own ?? (Array.isArray(facts?.fields) ? facts.fields : [])).filter((x) => x && typeof x.slug === "string" && x.label);
}

/** A field an employer page's board holds roles in, with its count: the board's own (round 12) when the read has it, else the read's. */
export function landerFieldCounts(intel) {
  return (hasBoardKeys(intel) ? intel.board_categories : Array.isArray(intel?.categories) ? intel.categories : [])
    .filter((r) => r && typeof r.category === "string" && r.category !== "other" && typeof r.n === "number" && r.n > 0)
    .map((r) => ({ category: r.category, n: r.n }));
}

/**
 * THE PAY LINE A COMPANY PAGE PRINTS (SEO audit 2026-11-18, GEO-3), as React's
 * PaySummary decides it (payFacts, intelScope): the median of the bottom of
 * each stated USD pay range, only when at least LANDER_PAY_MIN_POSTINGS
 * postings state one, and `pooled` when the reader's own totals count more
 * roles than the page serves (`openN`, an exact count; none judges nothing).
 * Visible text only: the page's markup carries no baseSalary.
 */
export const LANDER_PAY_MIN_POSTINGS = 5;
export function landerPayFloor(intel) {
  const m = typeof intel?.usd_n === "number" && Number.isFinite(intel.usd_n) ? intel.usd_n : 0;
  const amount = typeof intel?.median_usd_floor === "number" && Number.isFinite(intel.median_usd_floor) ? intel.median_usd_floor : null;
  if (amount === null || amount <= 0 || m < LANDER_PAY_MIN_POSTINGS) return null;
  const sum = (v) => (Array.isArray(v) ? v : []).reduce((t, r) => t + (r && typeof r.n === "number" && Number.isFinite(r.n) && r.n > 0 ? r.n : 0), 0);
  return { amount: Math.round(amount), m, atLeast: Math.max(sum(intel.countries), sum(intel.categories), m) };
}

/** The rows of one company-filtered board list read, or null when the answer cannot be read. */
export function openingsFromList(status, body) {
  if (status !== 200 || !body || typeof body !== "object" || !Array.isArray(body.jobs)) return null;
  return body.jobs
    .filter((r) => r && typeof r.id === "string" && r.id && typeof r.title === "string" && r.title.trim())
    .slice(0, LANDER_OPENINGS_SHOWN)
    .map((r) => ({ id: r.id, title: r.title.trim(), place: typeof r.location === "string" ? r.location.trim() : "", ...(listedCountry(r.country) ? { country: listedCountry(r.country) } : {}) }));
}

/** A row's country as the board states it (a two-letter code), or null: never guessed from the place. */
export const listedCountry = (c) => (typeof c === "string" && /^[A-Za-z]{2}$/.test(c.trim()) ? c.trim().toUpperCase() : null);

/**
 * THE ORDER A COMPANY PAGE LISTS ITS ROWS IN (get-found round 12): United
 * States rows first (the board's own stated country, never a guess from the
 * place), then every other row, each group by place (the place with the most
 * rows first, a tie by which came first) and newest first inside a place, as
 * the read returned them. A row with no stated country is in the second group,
 * and a row with no stated place ends its group.
 */
export function groupListedRows(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const out = [];
  for (const us of [true, false]) {
    const part = list.filter((r) => (r.country === "US") === us);
    const places = new Map();
    part.forEach((r, i) => {
      const k = String(r.place ?? "").trim().toLowerCase();
      if (!places.has(k)) places.set(k, { i, rows: [] });
      places.get(k).rows.push(r);
    });
    // A row with no stated place goes after every named place.
    for (const g of [...places.entries()].sort(([ka, a], [kb, b]) => (ka === "") - (kb === "") || b.rows.length - a.rows.length || a.i - b.i).map(([, g]) => g)) out.push(...g.rows);
  }
  return out;
}

const youngEntry = (e, today, maxAgeDays) => {
  const age = e && typeof e === "object" && Array.isArray(e.rows) ? dayDiff(e.at, today) : null;
  return age !== null && age >= 0 && age <= maxAgeDays ? e : null;
};

/** The employer boards whose listing this bake reads: never read (or too old to print) first, then the oldest, each in rank order. */
export function openingsToRead({ tokens, cache, today, max = LANDER_OPENINGS_READS, maxAgeDays = LANDER_OPENINGS_MAX_AGE_DAYS }) {
  const c = cache && typeof cache === "object" ? cache : {};
  return tokens
    .map((t, i) => ({ t, i, at: youngEntry(c[t], today, maxAgeDays)?.at ?? "" }))
    .sort((a, b) => (a.at === b.at ? a.i - b.i : a.at < b.at ? -1 : 1))
    .slice(0, Math.max(0, max))
    .map((x) => x.t);
}

/** The listing cache the next bake reads: this bake's answers over the young entries it kept, for the boards still chosen. */
export function nextOpeningsCache({ prior, reads, tokens, today, maxAgeDays = LANDER_OPENINGS_MAX_AGE_DAYS }) {
  const out = {};
  for (const t of tokens) {
    if (reads.has(t)) out[t] = { at: today, rows: reads.get(t) };
    else {
      const e = youngEntry(prior?.[t], today, maxAgeDays);
      if (e) out[t] = { at: e.at, rows: e.rows };
    }
  }
  return out;
}

/**
 * THE LISTING CACHE, PACKED FOR THE LEDGER (get-found round 15). Round 13
 * measured the ledger heading for 5-6 MB at 1,100+ company pages, almost all
 * of it these rows, and each row spelled its keys and its board's
 * "<system>:<token>:" id prefix out in full. The ledger now writes an entry
 * as { at, p, rows: [[idTail, title, place, country?], ...] }, `p` the id
 * prefix every row of the entry shares (up to a ":"), and the reader expands
 * it back to the very rows the bake read: nothing a later bake reads is
 * dropped (id, title, place, the stated country), only spelled once. An entry
 * whose rows are not plain {id, title, place, country?} objects is kept as it
 * was, and an entry already in the object form (a ledger written before this
 * round, a test's seed) reads unchanged.
 */
const PACKABLE_ROW_KEYS = new Set(["id", "title", "place", "country"]);
const packableRow = (r) => r && typeof r === "object" && !Array.isArray(r) && typeof r.id === "string" && typeof r.title === "string" && typeof r.place === "string"
  && (r.country === undefined || typeof r.country === "string") && Object.keys(r).every((k) => PACKABLE_ROW_KEYS.has(k));

export function packOpeningsCache(cache) {
  const out = {};
  for (const [t, e] of Object.entries(cache && typeof cache === "object" ? cache : {})) {
    if (!e || typeof e !== "object" || !Array.isArray(e.rows) || !e.rows.every(packableRow) || Object.keys(e).some((k) => k !== "at" && k !== "rows")) { out[t] = e; continue; }
    let p = e.rows.length ? e.rows[0].id : "";
    for (const r of e.rows) while (p && !r.id.startsWith(p)) p = p.slice(0, -1);
    p = p.slice(0, p.lastIndexOf(":") + 1);
    out[t] = { at: e.at, p, rows: e.rows.map((r) => (r.country === undefined ? [r.id.slice(p.length), r.title, r.place] : [r.id.slice(p.length), r.title, r.place, r.country])) };
  }
  return out;
}

export function unpackOpeningsCache(cache) {
  const out = {};
  for (const [t, e] of Object.entries(cache && typeof cache === "object" ? cache : {})) {
    if (!e || typeof e !== "object" || !Array.isArray(e.rows) || typeof e.p !== "string" || !e.rows.every((r) => Array.isArray(r))) { out[t] = e; continue; }
    out[t] = {
      at: e.at,
      rows: e.rows
        .filter((r) => typeof r[0] === "string" && typeof r[1] === "string")
        .map((r) => ({ id: e.p + r[0], title: r[1], place: typeof r[2] === "string" ? r[2] : "", ...(typeof r[3] === "string" ? { country: r[3] } : {}) })),
    };
  }
  return out;
}

/**
 * The openings one company page lists: the posting pages this bake wrote for
 * the employer, then its listing from the cache, grouped by place
 * (groupListedRows; inside a place the posting pages still come first), each linked to the
 * posting on the live board. `answered` is true only when there is a listing
 * young enough to print: a posting page or two with no listing read says
 * nothing about how many roles the employer lists.
 */
export function landerOpenings({ postings = [], cached = null, today, maxAgeDays = LANDER_OPENINGS_MAX_AGE_DAYS, limit = LANDER_OPENINGS_SHOWN, pageFor = () => null, text = (s) => s }) {
  const e = youngEntry(cached, today, maxAgeDays);
  const out = [];
  const ids = new Set();
  for (const p of postings) {
    if (out.length >= limit) break;
    if (p.id) ids.add(p.id);
    out.push({ href: p.path, title: p.title, place: p.place ?? "", country: listedCountry(p.country) });
  }
  // A LISTED ROW LINKS ONLY TO A PAGE THIS BAKE WROTE (SEO-005, S12-131). The
  // rows used to link /jobs?job=<id>: 4,655 such links on 488 indexable company
  // pages, every one answering with the /jobs file under a canonical of /jobs,
  // against 234 links to posting pages that exist. A row with no page of its
  // own is printed as text, and the page carries one link to the live board.
  for (const r of e ? e.rows : []) {
    if (out.length >= limit) break;
    if (ids.has(r.id)) continue;
    ids.add(r.id);
    const page = pageFor(r.id);
    // A listed row's title as the posting's own page prints it (`text` is
    // postingText): a feed that sent "KI &amp; Automatisierung" is printed with
    // one ampersand, not escaped a second time (B07, F08).
    out.push({ href: typeof page === "string" && page.startsWith("/jobs/posting/") ? page : null, title: text(r.title), place: text(r.place ?? ""), country: listedCountry(r.country) });
  }
  return { openings: groupListedRows(out), at: e ? e.at : null, answered: !!e };
}

/**
 * THE BOARD'S OWN HIRING SYSTEM, by name, or null (SEO-005). Every company
 * page said "(one of Workday, SmartRecruiters, Breezy, …, JazzHR)", all
 * nineteen, whatever the employer runs. The source is the first segment of a
 * board id, so a listed opening or a posting page names it; a Workday or UKG
 * token names it by its shape. `labelOf` maps a source key to its printed name.
 */
export function boardVendorOf(token, { ids = [], labelOf }) {
  for (const id of ids) {
    const src = String(id ?? "").split(":")[0];
    const label = src ? labelOf(src) : null;
    if (label) return label;
  }
  const t = String(token ?? "");
  if (/^[^~]+~wd\d+~/.test(t)) return labelOf("workday");
  if (/^recruiting2?~/.test(t)) return labelOf("ukg");
  return null;
}

/** The id of the company page's head-facts script (parsed by src/lib/seo/board-heads.ts parseCompanyHeadFacts). */
export const COMPANY_HEAD_FACTS_ID = "rb-company-head-facts";

/** True when a company page lists enough of its own openings to be a page of its own. */
export const landerHasOwnContent = ({ openings }) => (openings?.length ?? 0) >= LANDER_MIN_OPENINGS;

/** A page's text with its name, numbers and dates taken out: two pages with the same skeleton say the same thing. */
export const landerSkeleton = (html, names = []) => {
  let t = String(html ?? "").replace(/<[^>]*>/g, " ").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&");
  for (const n of names.filter(Boolean).sort((a, b) => b.length - a.length)) t = t.split(n).join("X");
  return t.replace(/\d[\d,.\-]*/g, "N").replace(/\s+/g, " ").trim();
};

/** The keys whose skeleton another page also has: none of them says anything of its own. */
export function duplicateSkeletons(items) {
  const by = new Map();
  for (const { key, skeleton } of items) by.set(skeleton, [...(by.get(skeleton) ?? []), key]);
  return new Set([...by.values()].filter((ks) => ks.length > 1).flat());
}

/**
 * What llms-full.txt says /companies is: the employers this bake gave a page
 * of their own, counted, never "every employer with open roles" (about 470
 * of some 31,000 boards; register L4-11).
 */
export const companiesLlmsLine = ({ site, count, agencies = 0, federal = false }) =>
  `- Companies with a page of their own: ${site}/companies — ${typeof count === "number" ? `the ${count.toLocaleString("en-US")} employers` : "the employers"} this site gives a page${companiesOthersPhrase({ agencies, federal })}, A–Z, each linked with the open-role count measured when the index was built. The board itself carries far more employers, every one searchable at ${site}/jobs.`;

/**
 * WHAT /companies LISTS BESIDE THE EMPLOYERS (SEO audit 2026-11-18, GEO-9):
 * the llms files said "490 employers" where /companies said 487, plus the
 * federal listing site and 2 staffing agencies, labelled. The count is the
 * employers' (landerKindOf), and the others are named apart.
 */
export function companiesOthersPhrase({ agencies = 0, federal = false } = {}) {
  const parts = [];
  if (federal) parts.push("the federal listing site");
  if (agencies > 0) parts.push(`${agencies} staffing ${agencies === 1 ? "agency" : "agencies"}`);
  return parts.length ? `, plus ${parts.join(" and ")}, labelled` : "";
}

/**
 * The /companies line of the hand-written public/llms.txt, which said "each
 * with its live count" over counts measured when the index was built, and
 * named no number of employers at all. The committed file carries the line
 * without a number; each bake restates it with the number of employer pages
 * that same bake made indexable (the A–Z /companies lists exactly those), and
 * a bake that counted none takes the number out rather than leaving the last
 * one standing.
 */
export const LLMS_TXT_COMPANIES = /The (?:[\d,]+ )?employers this site gives a page of their own/;
export const llmsTxtCompaniesCount = (text, count) => String(text).replace(
  LLMS_TXT_COMPANIES,
  typeof count === "number" && Number.isFinite(count)
    ? `The ${count.toLocaleString("en-US")} employers this site gives a page of their own`
    : "The employers this site gives a page of their own",
);

/**
 * One company page. `robots` is decided by the caller (landerRobots); a page
 * that is not its employer's primary board canonicalises to the primary.
 *
 * THE NUMBER IN THE <title> IS THE NUMBER THE DESTINATION SERVES, OR THERE
 * IS NO NUMBER (`openN` is the board's servable count; null prints none). The
 * basis is printed as prose: it was a capitalised code annotation, "THE
 * COUNT'S BASIS: ... so the number below it is the number this page states",
 * in the visible body of ~490 pages (L4-12).
 *
 * `kind` IS WHAT THE BOARD IS, AS THE LIVE PAGE SAYS IT (2026-10-18 review):
 *   - "employer" (the default): one employer's own hiring system;
 *   - "usajobs": the federal listing site, never an employer. The SPA's hub
 *     says "Federal openings listed on USAJOBS ... each role names its
 *     agency" and states the per-query cap; the bake said "Open roles at
 *     USAJOBS", "pulled straight from USAJOBS' own hiring system", "The fields
 *     USAJOBS is hiring in" and named USAJOBS as an Organization;
 *   - "agency": a staffing agency's board. It says so in the SPA's own
 *     sentence (AgencyBanner), its fields are where roles are listed, not
 *     where the agency "is hiring", and no Organization is named the employer.
 * `copy` carries the SPA's own English for the hub and the banner (the
 * company string shard), so the two runtimes say the same words.
 */
/**
 * THE VISIBLE BREADCRUMB TRAIL every baked page prints (prerender-seo.mjs
 * breadcrumbNav calls this): each step a link but the last, " / " between.
 * The opening tag is matched as written by verify-deploy and by
 * scripts/crawl-graph-guard.mjs, which holds each trail equal to the page's
 * BreadcrumbList (get-found round 7).
 */
export const breadcrumbNavHtml = (parts, esc) =>
  `<nav class="text-xs text-muted-foreground mb-4">${parts
    .map((p, i) => (p.href && i < parts.length - 1 ? `<a href="${p.href}" class="hover:text-foreground">${esc(p.name)}</a>` : `<span class="text-foreground">${esc(p.name)}</span>`))
    .join(" / ")}</nav>`;

export const LANDER_KIND_COPY = {
  // The trail React's CompanyBreadcrumb prints (companyProfile.breadcrumbJobs, .breadcrumbCompanies).
  crumbJobs: "Jobs",
  crumbCompanies: "Companies",
  usajobsH1: "Federal openings listed on USAJOBS",
  usajobsSubtitle: "USAJOBS lists openings from many US federal agencies; each role names its agency.",
  usajobsCap: "Up to {{cap}} results per query; not every federal opening.",
  usajobsCapValue: 10000,
  agencyBanner: "This is a staffing agency's board. Roles here are usually for its clients.",
  payTitle: "Pay",
  payFloorOne: "Typical bottom of the stated pay range: {{amount}} · median across {{m}} {{currency}} posting",
  payFloorOther: "Typical bottom of the stated pay range: {{amount}} · median across {{m}} {{currency}} postings",
  payFloorPooledOne: "Typical bottom of the stated pay range: {{amount}} · median across {{m}} {{currency}} posting on this employer's whole hiring system",
  payFloorPooledOther: "Typical bottom of the stated pay range: {{amount}} · median across {{m}} {{currency}} postings on this employer's whole hiring system",
  payRead: "read {{date}}",
  payBasis: "Yearly figures from the pay ranges their open postings state; postings that state no pay are not counted.",
};

const fill = (template, vars) => String(template).replace(/\{\{\s*(\w+)\s*\}\}/g, (all, k) => (k in vars ? String(vars[k]) : all));
const usd = (n) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(n);
const dayEnGb = (day) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

/** The pay section React's PaySummary prints, in the same words, or "" with no pay line to print. */
export function landerPayHtml(pay, { openN = null, readOn = null, esc, copy = LANDER_KIND_COPY }) {
  if (!pay) return "";
  const C = { ...LANDER_KIND_COPY, ...(copy ?? {}) };
  const pooled = typeof openN === "number" && Number.isFinite(openN) && pay.atLeast > openN;
  const line = fill(pooled ? (pay.m === 1 ? C.payFloorPooledOne : C.payFloorPooledOther) : (pay.m === 1 ? C.payFloorOne : C.payFloorOther), {
    amount: usd(pay.amount), m: pay.m.toLocaleString("en-US"), currency: "USD",
  });
  const read = typeof readOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(readOn) ? ` · ${fill(C.payRead, { date: dayEnGb(readOn) })}` : "";
  return `<h2>${esc(C.payTitle)}</h2>
            <p data-company-pay="">${esc(line)}${esc(read)}</p>
            <p>${esc(C.payBasis)}</p>`;
}

export function companyLanderPage({ token, name, primaryToken, robots = null, canonicalTo = null, openN, countedOn = null, intelOn = null, facts, openings = [], openingsAt = null, vendor = null, boards = 1, nameShared = false, collision = null, boardCompanies, site, esc, possessive, fmt, href: hrefOf, kind = "employer", copy = LANDER_KIND_COPY, hiringLine = null, answer = null }) {
  const C = { ...LANDER_KIND_COPY, ...(copy ?? {}) };
  const nm = name;
  const isPrimary = primaryToken === token;
  const hasN = typeof openN === "number";
  const href = hrefOf(token);
  const poss = possessive(nm);
  const pages = openings.filter((p) => typeof p.href === "string" && p.href.startsWith("/jobs/posting/"));
  const counted = countedOn ? `, counted ${esc(countedOn)}` : "";
  const usajobs = kind === "usajobs";
  const agency = kind === "agency";
  // A TOKEN TWO HIRING SYSTEMS CARRY NAMES NO EMPLOYER (S13-117). Nothing held
  // says whether the boards are one employer, so the page says what the SPA's
  // collision page says, prints no "own hiring system" and names no
  // Organization.
  const collided = !!(collision && collision.h1);
  // THE EMPLOYER'S OWN HIRING SYSTEM, BY NAME, OR NONE (SEO-005): never the
  // nineteen-system list.
  const sys = vendor ? ` (${esc(vendor)})` : "";
  // MORE THAN ONE OF THE EMPLOYER'S BOARDS POOLED INTO THE COUNT (S12-021):
  // the PwC page stated 1,525 of the employer's roles while two sibling boards
  // that canonicalise to it carried 1,486 more.
  const pooled = Number.isInteger(boards) && boards > 1;
  const capLine = String(C.usajobsCap).replace(/\{\{\s*cap\s*\}\}/g, fmt(C.usajobsCapValue));
  // Who the roles belong to, in the headings and the links: an employer's
  // own; the listing site's agencies'; an agency's clients'.
  // AN EMPLOYER'S OWN PAGE ASKS WHAT A SEEKER ASKS (get-found round 11): each
  // heading is a question its section answers from this bake's own reads.
  // No FAQPage markup: Google stopped showing FAQ rich results on 7 May 2026,
  // so the questions are for the reader only.
  const where = usajobs ? "Where these federal openings are" : agency ? `Where ${esc(poss)} listed roles are` : `Where are ${esc(poss)} open roles?`;
  const fieldsHead = usajobs ? "The fields these federal openings are in" : agency ? `The fields ${esc(poss)} roles are listed in` : `Which fields is ${esc(nm)} hiring in?`;
  // WHOSE COUNTS THE PLACES AND FIELDS ARE (S13-116). get_company_intel reads
  // the whole hiring system a board sits on (every career site of a Workday
  // tenant), so on a sub-site page "on this board" credited the tenant's
  // countries and fields to one site. The sentence names the scope it read.
  const factsScope = usajobs ? "across USAJOBS" : `across ${esc(poss)} hiring system`;
  // A row with a page of its own is linked; any other row is text, and the
  // page's one link to the live board (below) is how a reader opens it.
  const openingRow = (p) => (typeof p.href === "string" && p.href
    ? `<li><a href="${esc(p.href)}">${esc(p.title)}</a>${p.place ? ` — ${esc(p.place)}` : ""}</li>`
    : `<li>${esc(p.title)}${p.place ? ` — ${esc(p.place)}` : ""}</li>`);
  // "IS {X} HIRING?" (SEO audit 2026-11-28, upgrade 7): the line the bake
  // built with src/lib/company/hiring-line.ts, the same function the React
  // card calls -- the count above restated with its date, and a growth
  // sentence only when this token's own reading grew or stayed under the bar.
  // An employer's own board only: never the federal listing site, an agency's
  // clients' roles, or a name two hiring systems share.
  // THE PAGE'S OPENING ANSWER (SEO + GEO round 52): the paragraph
  // src/lib/answers/company-answer.ts builds from this bake's own dated reads
  // (the field and country counts, the newest roles' work-mode split, how
  // many state pay), the same sentences the React page prints for a person
  // (src/components/answers/CompanyAnswer.tsx). An employer's own board only,
  // as the hiring line: never the federal listing site, an agency's clients'
  // roles, or a name two hiring systems share.
  const openingAnswerHtml = !usajobs && !agency && !collided && typeof answer === "string" && answer.trim()
    ? `<p data-company-answer="">${esc(answer.trim())}</p>`
    : "";
  const answerHtml = !usajobs && !agency && !collided && hasN && typeof hiringLine === "string" && hiringLine.trim()
    ? `<h2>Is ${esc(nm)} hiring?</h2>
            <p data-hiring-line="">${esc(hiringLine.trim())}</p>`
    : "";
  // HOW CURRENT THE PAGE IS, AND WHAT EACH DATE IS (get-found round 11). Every
  // date here is a day this site READ the board: the count, the places and
  // fields, the listing. None is a posting date (a posting's own page names
  // the day its employer dated it), and the board's "checked" stamp is a
  // stamp on the whole board, not a re-check of each role (job quality
  // report 2026-10-10), so the page says which is which.
  const isDay = (d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);
  // The parts of the read this page shows, named as shown.
  const readParts = [facts?.countries?.length ? "places" : "", facts?.fields?.length ? "fields" : "", facts?.pay ? "pay" : ""].filter(Boolean);
  const factsRead = isDay(intelOn) && readParts.length > 0;
  const partsPhrase = readParts.length === 1 ? `the ${readParts[0]} above ${readParts[0] === "pay" ? "was" : "were"}` : `the ${readParts.slice(0, -1).join(", ")} and ${readParts[readParts.length - 1]} above were`;
  const whose = usajobs ? "the federal openings listed on USAJOBS" : collided ? "the open roles on these boards" : agency ? `the roles ${esc(nm)} lists` : `${esc(poss)} open roles`;
  const onWhat = pooled ? ` on its ${boards} boards` : usajobs ? "" : " on the board";
  // A page that states no count says no day it counted.
  const countedClause = hasN && isDay(countedOn);
  const freshnessHtml = countedClause || isDay(openingsAt) || factsRead
    ? `<h2>How current is this page?</h2>
            <p data-company-checked="">${[
      countedClause ? `Counted ${esc(countedOn)}: the day this site counted ${whose}${onWhat}` : "",
      factsRead ? `${partsPhrase} read ${esc(intelOn)}` : "",
      isDay(openingsAt) ? `the rows from ${collided ? "these boards'" : `${esc(poss)}`} listing above were read ${esc(openingsAt)}` : "",
    ].filter(Boolean).join("; ").replace(/^./, (c) => c.toUpperCase())}. Each is a day we read the board, never the day a role was posted: a role's own page names the day its employer dated it. The live board re-reads each hiring system on its own schedule, so it can show more or fewer roles than this page.</p>`
    : "";
  // The ?country= and ?category= links serve this page's bytes with this
  // page's canonical (SEO audit 2026-12-06, upgrade 6): a person still gets the
  // filtered board, a crawler spends nothing on the copies.
  // A SITE OF A WIDER HIRING SYSTEM NAMES ITS OWN FIELDS TOO (get-found round
  // 12): the fields above are the whole system's (every site of the tenant);
  // when the read carries the board's own (migration 20261231030000), a
  // board with "~" says which fields and countries its own roles are in, so a
  // field or country its head names is always one this page prints.
  const boardOwn = facts?.board && typeof facts.board === "object" && Array.isArray(facts.board.fields) ? facts.board : null;
  // On a board with no "~" the board's rows are the system's, but the two
  // reads break a tie at third place apiece, so the board's own lists are
  // printed there too whenever they name anything the system's lists do not.
  const sameNames = (a, b, k) => (a ?? []).map((x) => x[k]).join("\u0000") === (b ?? []).map((x) => x[k]).join("\u0000");
  const boardDiffers = !!boardOwn && (!sameNames(boardOwn.fields, facts?.fields, "slug") || !sameNames(boardOwn.countries, facts?.countries, "code"));
  const boardFieldsHtml = !usajobs && !agency && !collided && (String(token).includes("~") || boardDiffers) && boardOwn?.fields?.length
    ? `
            <p data-board-fields="">On this board alone, the fields holding the most of its roles: ${boardOwn.fields.map((x) => `<a href="${href}?category=${encodeURIComponent(x.slug)}" rel="nofollow">${esc(x.label)}</a>`).join(", ")}${boardOwn.countries?.length ? `; the countries holding the most of them: ${boardOwn.countries.map((x) => `<a href="${href}?country=${encodeURIComponent(x.code)}" rel="nofollow">${esc(x.name)}</a>`).join(", ")}` : ""}.</p>`
    : "";
  // Get-found round 13: the field pages this page links are the ones whose
  // employer lists can name it (landerFieldLinks: the board's own fields on a
  // read that carries them).
  const linkFields = landerFieldLinks(facts, { boardShown: !!boardFieldsHtml });
  const fieldLinksHtml = linkFields.length
    ? `<p>Every employer's openings in ${linkFields.length === 1 ? "that field" : "those fields"}: ${linkFields.map((x) => `<a href="/jobs/field/${encodeURIComponent(x.slug)}">${esc(x.label)} jobs</a>`).join(" · ")}.</p>`
    : "";
  const factsHtml = [
    answerHtml,
    facts?.countries?.length
      ? `<h2>${where}</h2>
            <p>The countries holding the most of its roles ${factsScope}: ${facts.countries.map((x) => `<a href="${href}?country=${encodeURIComponent(x.code)}" rel="nofollow">${esc(x.name)}</a>`).join(", ")}.</p>`
      : "",
    facts?.fields?.length
      ? `<h2>${fieldsHead}</h2>
            <p>The fields holding the most of its roles ${factsScope}: ${facts.fields.map((x) => `<a href="${href}?category=${encodeURIComponent(x.slug)}" rel="nofollow">${esc(x.label)}</a>`).join(", ")}. Fields are our own sorting of each posting's title, never a label the employer applied.</p>${boardFieldsHtml}
            ${fieldLinksHtml}`
      : "",
    // GEO-3: React's pay line, under its gate and in its words, dated the day the bake read it.
    landerPayHtml(facts?.pay ?? null, { openN: hasN ? openN : null, readOn: intelOn, esc, copy: C }),
    openings.length
      ? `<h2>${usajobs ? "Openings listed on USAJOBS" : collided ? "Openings on these boards" : agency ? `Roles listed by ${esc(nm)}` : `Openings at ${esc(nm)}`}</h2>
            <p>${openingsAt ? `From ${collided ? "these boards' listing" : `${esc(poss)} listing`} on this board, read ${esc(openingsAt)}: ${openings.some((o) => o.country === "US") && openings.some((o) => o.country !== "US") ? "roles in the United States first, then the rest, " : ""}grouped by place; within a place, roles with a page of their own on this site first, then the listing's newest first` : `${collided ? "Openings" : `${esc(poss)} openings`} with a page of their own on this site`}; the live board ${RECHECK_CLAUSE}. A role with a page of its own on this site is linked; every role opens on <a href="${href}">the live board</a>.</p>
            <ul>${openings.map(openingRow).join("")}</ul>`
      : "",
    freshnessHtml,
  ].filter(Boolean).join("\n            ");
  // 68-char SERP budget: the name always stays whole; the source phrase gives
  // way first, then the count. NEVER "verified": the board reads each
  // employer's own feed, it does not verify each role (owner, 2026-10-12).
  // The count's basis (what an open role is, and the day it was counted) is
  // the first sentence of the body.
  const fit = (...options) => options.find((o) => o.length <= 68) ?? options[options.length - 1];
  // THE FIELD THE EMPLOYER HIRES MOST IN, IN THE TITLE (get-found round 11):
  // the first of this bake's own get_company_intel read (read `intelOn`,
  // ranked by its count), "and more" only when the read holds other roles.
  // An employer's own single board with a count only: never a pooled sum,
  // a shared name, an agency, the federal listing site or a collision.
  // And only when the read's own total is no more than this page's count: the
  // read covers the whole hiring system the board sits on (S13-116), and a
  // field from a wider read is not a fact about these roles.
  // get_company_intel returns its three largest named fields, never a
  // total, and on a multi-site system (a token with "~": Workday, Oracle,
  // UKG ...) it reads every site of the tenant. So the head names a field
  // only for a board that is its own hiring system (no "~"), this employer's
  // primary page, and a read whose three fields hold no more roles than the
  // page counts; "in <field>" alone only when those fields hold every one.
  // THE BOARD'S OWN FIELDS (get-found round 12): when the read carries the
  // board's own total and fields (migration 20261231030000, `facts.board`),
  // the head names the board's own top field on any board, a Workday or
  // Oracle site included: those counts are this board's rows and no other
  // site's. "in <field>" alone only when that one field holds every role the
  // board counts and the page counts. A read without them is round 11's gate.
  // The board's read must cover at least BOARD_READ_COVERS of the roles the
  // page counts: fields sorted from a much smaller read are not these roles'.
  const ownSystem = !String(token).includes("~") && token === primaryToken;
  const board = facts?.board && typeof facts.board === "object" ? facts.board : null;
  const headFacts = board
    ? (token === primaryToken && hasN && board.open > 0 && board.open >= BOARD_READ_COVERS * openN && board.fieldsTotal > 0 && board.fieldsTotal <= openN ? board : null)
    : (ownSystem && hasN && typeof facts?.fieldsTotal === "number" && facts.fieldsTotal > 0 && facts.fieldsTotal <= openN ? facts : null);
  const topField = !usajobs && !agency && !collided && !nameShared && !pooled && headFacts?.fields?.length ? headFacts.fields[0].label : null;
  const fieldExact = !!topField && headFacts.fields.length === 1 && !headFacts.fieldsMore && headFacts.fieldsTotal === openN && (!board || board.open === openN);
  const fieldTitles = topField
    ? (fieldExact
      ? [`${nm} jobs: ${fmt(openN)} open roles in ${topField}`]
      : [`${nm} jobs: ${fmt(openN)} open roles in ${topField} and more`])
    : [];
  // A BOARD THAT SHARES ITS NAME WITH A DIFFERENT, LARGER EMPLOYER (SEO-037)
  // keeps its own canonical, is never indexed, and says which board it is: the
  // University of Rochester's UR_Staff tenant canonicalised to another
  // tenant's page the bake itself classes as a different employer.
  const siteLabel = String(token).includes("~") ? String(token).split("~").pop() : String(token);
  const sharedTail = vendor ? `on its ${vendor} board “${siteLabel}”` : `on its board “${siteLabel}”`;
  const title = collided
    ? fit(String(collision.h1))
    : usajobs
      ? (hasN ? fit(`${C.usajobsH1}: ${fmt(openN)} roles`, C.usajobsH1) : C.usajobsH1)
      : agency
        ? (hasN ? fit(`${nm} jobs: ${fmt(openN)} roles listed by a staffing agency`, `${nm} jobs: ${fmt(openN)} roles`, `${nm} jobs`) : fit(`${nm} jobs: roles listed by a staffing agency`, `${nm} jobs`))
        : nameShared
          ? (hasN ? fit(`${nm} jobs: ${fmt(openN)} open roles ${sharedTail}`, `${nm} jobs ${sharedTail}`, `${nm} jobs (${siteLabel})`) : fit(`${nm} jobs ${sharedTail}`, `${nm} jobs (${siteLabel})`))
          : pooled && hasN
            ? fit(`${nm} jobs: ${fmt(openN)} open roles across ${boards} hiring-system boards`, `${nm} jobs: ${fmt(openN)} open roles across ${boards} boards`, `${nm} jobs: ${fmt(openN)} open roles`, `${nm} jobs`)
            : (hasN
              ? fit(...fieldTitles, `${nm} jobs: ${fmt(openN)} open roles from their own hiring system`, `${nm} jobs: ${fmt(openN)} open roles`, `${nm} jobs`)
              : fit(`${nm} jobs: open roles from their own hiring system`, `${nm} jobs`));
  // Built up to the snippet budget, never cut (OBS-2): the long form only when
  // it fits, the short one otherwise.
  const snip = (...options) => options.find((o) => o.length <= 160) ?? options[options.length - 1];
  // The count with its day, then the fields and countries the same read
  // ranks first (get-found round 11): every figure and name is this bake's
  // own read, the day is the count's.
  const fieldNames = topField ? headFacts.fields.map((x) => x.label).join(", ") : "";
  const countryNames = topField && headFacts.countries?.length ? headFacts.countries.map((x) => x.name).join(", ") : "";
  // One day for the whole sentence: the count's, and only when the fields and
  // countries were read that same day (a count from the stored snapshot is older).
  const countedDay = typeof countedOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(countedOn) && countedOn === intelOn ? countedOn : null;
  const factDescriptions = topField && countedDay
    ? [
      ...(countryNames ? [`${fmt(openN)} open roles at ${nm}, counted ${countedDay}. Top fields: ${fieldNames}. Top countries: ${countryNames}. Read from ${poss} own hiring system.`] : []),
      `${fmt(openN)} open roles at ${nm}, counted ${countedDay}. Top fields: ${fieldNames}. Read from ${poss} own hiring system.`,
    ]
    : [];
  const description = collided
    ? snip(`${String(collision.h1)}: ${hasN ? `${fmt(openN)} open roles across the boards` : "the open roles on each board"}. Nothing we hold says whether they are one employer.`, `${String(collision.h1)}.`)
    : usajobs
      ? snip(`${hasN ? `${fmt(openN)} federal openings` : "Federal openings"} listed on USAJOBS, each naming its agency. ${capLine} Check your resume's fit free.`, `${hasN ? `${fmt(openN)} federal openings` : "Federal openings"} listed on USAJOBS, each naming its agency.`)
      : agency
        ? snip(`${hasN ? `${fmt(openN)} roles` : "Roles"} listed by ${nm}, a staffing agency: roles are usually for its clients. Check your resume's fit free before you apply.`, `${hasN ? `${fmt(openN)} roles` : "Roles"} listed by ${nm}, a staffing agency: roles are usually for its clients.`, `Roles listed by ${nm}, a staffing agency.`)
        : pooled && hasN
          ? snip(`${fmt(openN)} open roles at ${nm} across ${boards} of its hiring-system boards, read from its own hiring systems. Check your resume's fit free before you apply.`, `${fmt(openN)} open roles at ${nm} across ${boards} of its hiring-system boards, read from its own hiring systems.`, `${fmt(openN)} open roles at ${nm}, read from its own hiring systems.`)
          : snip(
            ...factDescriptions,
            `${hasN ? `${fmt(openN)} open roles` : "Open roles"} at ${nm}, read from ${poss} own hiring system. Check your resume's fit free before you apply.`,
            `${hasN ? `${fmt(openN)} open roles` : "Open roles"} at ${nm}, read from ${poss} own hiring system.`,
            `${hasN ? `${fmt(openN)} open roles` : "Open roles"} at ${nm}, read from its own hiring system.`,
            `${hasN ? `${fmt(openN)} open roles` : "Open roles"} at ${nm}.`,
          );
  const windowRule = (who) => ` An open role here is a posting ${who} whose date falls inside the last 30 days: ${usajobs ? "the agency's own date, or for a posting with no date, the day we last saw it in the feed" : "the employer's own date, or for a posting with no date, the day we last saw it in their feed"}. That is the same rule the live board page applies. The count was measured when this page was built and moves as roles open and close.`;
  const noCount = ` This build could not read a count it can stand behind for ${esc(nm)}, so it states none rather than a figure the live board would contradict.`;
  const lead = collided
    ? `<h1>${esc(String(collision.h1))}</h1>
            <p>${esc(String(collision.lead ?? ""))} ${hasN ? `${fmt(openN)} open roles across the boards${counted}.` : ""}${hasN ? windowRule("its board has not taken down") : ""}</p>`
    : usajobs
      ? `<h1>${esc(C.usajobsH1)}</h1>
            <p>${esc(C.usajobsSubtitle)} ${hasN ? `${fmt(openN)} openings listed${counted}.` : ""} ${esc(capLine)} Applying happens on USAJOBS.${hasN ? windowRule("that is still listed") : noCount}</p>`
      : agency
        ? `<h1>Roles listed by ${esc(nm)}</h1>
            <p>${esc(C.agencyBanner)}</p>
            <p>${hasN ? `${fmt(openN)} roles on ${esc(poss)} board${counted}` : `Roles on ${esc(poss)} board`}, read from its own hiring system${sys}. Applying happens on ${esc(poss)} site.${hasN ? windowRule(`${esc(nm)} has not taken down`) : noCount}</p>`
        : `<h1>Open roles at ${esc(nm)}</h1>
            <p>${hasN ? `${fmt(openN)} open ${esc(nm)} roles${pooled ? ` across ${boards} of ${esc(poss)} hiring-system boards` : ""}${counted}` : `Open ${esc(nm)} roles`}, read from ${esc(poss)} own hiring system${pooled ? "s" : ""}${sys}${nameShared ? `: this is ${esc(poss)} board “${esc(siteLabel)}”, and another board under the same name, which we cannot tie to this one, has a page of its own` : ""}. Applying happens on ${esc(poss)} own site.${hasN ? windowRule(`${esc(nm)} has not taken down`) : noCount}</p>`;
  // ONE TRAIL, ON THE PAGE AND IN ITS MARKUP (get-found round 7): Jobs /
  // Companies / the employer, as React's CompanyBreadcrumb prints it over this
  // page ("USAJOBS" on the federal listing site, the collision heading on a
  // name two hiring systems share). The markup used to say "Job board / X
  // jobs" beside no visible trail at all.
  const trail = [
    { name: C.crumbJobs, href: "/jobs", path: "/jobs" },
    { name: C.crumbCompanies, href: "/companies", path: "/companies" },
    { name: collided ? String(collision.h1) : usajobs ? "USAJOBS" : nm, path: href },
  ];
  const browse = usajobs ? "Browse every federal opening listed on USAJOBS on the live board" : collided ? "Browse the roles on these boards on the live board" : agency ? `Browse every role ${esc(nm)} lists on the live board` : `Browse all ${esc(nm)} openings on the live board`;
  const pageName = collided ? String(collision.h1) : usajobs ? C.usajobsH1 : agency ? `Roles listed by ${nm}` : `Open roles at ${nm}`;
  // THE HEAD'S FACTS, HANDED TO THE REACT PAGE (get-found round 12): only the
  // bake knows which read passed the gate above, so it writes what the title
  // and description named into the page's head; React's companyBoardHead
  // (src/lib/seo/board-heads.ts, parseCompanyHeadFacts) builds the same head
  // from it. None when the head names no field.
  const headFactsData = topField
    ? `<script type="application/json" id="${COMPANY_HEAD_FACTS_ID}">${JSON.stringify({
      path: `/jobs/company/${token}`, n: openN, fields: headFacts.fields.map((x) => x.label), exact: fieldExact,
      countries: countryNames ? headFacts.countries.map((x) => x.name) : [], countedOn: countedDay, readOn: countedDay ? intelOn : null,
    }).replace(/</g, "\\u003c")}</script>`
    : null;
  return {
    path: `/jobs/company/${token}`,
    ...(headFactsData ? { headData: headFactsData } : {}),
    canonical: nameShared ? null : canonicalTo ? `/jobs/company/${canonicalTo}` : isPrimary ? null : `/jobs/company/${primaryToken}`,
    robots: nameShared ? "noindex, follow" : canonicalTo ? null : isPrimary ? robots : null,
    title,
    description,
    content: `
            ${breadcrumbNavHtml(trail, esc)}
            ${lead}${openingAnswerHtml ? `
            ${openingAnswerHtml}` : ""}
            ${factsHtml}
            <p><a href="${href}">${browse}</a> — filter by role, location, experience, and remote, and check any posting against your resume with the <a href="/resume-checker">free resume scan</a> before you spend an application on it.</p>
            <p>See <a href="/jobs">the full job board</a>${boardCompanies ? ` for openings across ${fmt(boardCompanies)} company job boards with roles open${countedOn ? ` (counted ${esc(countedOn)})` : " when this page was built"}` : ""}.</p>
          `,
    jsonLd: [{
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: pageName,
      description: collided
        ? `${String(collision.h1)}. Nothing we hold says whether they are one employer.`
        : usajobs
          ? `Federal openings listed on USAJOBS, each naming its agency.`
          : agency
            ? `Roles listed by ${nm}, a staffing agency: roles are usually for its clients.`
            : `Open ${nm} roles read from ${poss} own hiring system${pooled ? "s" : ""}.`,
      url: `${site}${href}`,
      // An Organization is named only as an employer hiring for itself: not
      // for the federal listing site, not for an agency's clients' roles, and
      // not for a name two employers' boards share.
      ...(usajobs || agency || collided ? {} : { about: { "@type": "Organization", name: nm } }),
      isPartOf: websiteRef(site),
      // Only the openings that are pages of their own: a board link is the board.
      ...(pages.length ? { mainEntity: { "@type": "ItemList", itemListElement: pages.map((p, i) => ({ "@type": "ListItem", position: i + 1, url: `${site}${p.href}`, name: p.title })) } } : {}),
    }, {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: trail.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: `${site}${it.path}` })),
    }],
  };
}

/**
 * Whether a company page may be indexed. Never when its name is still a
 * tenant code; never when the board ANSWERED and it has nothing of its own to
 * say; never when its text is another page's (`duplicate`). A listing not
 * read yet, or a failed read, proves nothing, so the page keeps its index on
 * the count alone rather than a flaky read noindexing hundreds of pages and
 * tripping the sitemap ratchet.
 */
export function landerRobots({ isPrimary, unreadable, answered, ownContent, duplicate = false }) {
  if (!isPrimary) return null;
  return unreadable || duplicate || (answered && !ownContent) ? "noindex, follow" : null;
}

/**
 * True when "nothing of its own" answers are too many to be about the
 * employers: every company page is for an employer with 8+ open roles, so
 * when more than a quarter of the answered pages list too few openings (or
 * match another page), the read is broken and none is noindexed for it (that
 * would also trip the sitemap ratchet and lose the whole sitemap). Measured
 * on a mock bake whose intel answered empty: 460 of 489, and the ratchet
 * refused.
 */
export const landerThinBreaker = ({ answered, thin }) => answered >= 20 && thin > answered * 0.25;

/**
 * The two noindex rules' breakers. The duplicate rule is judged together
 * with the thin pages it would add to, so the two can never noindex more
 * than a quarter of the pages between them: the sitemap ratchet refuses a
 * fifth fewer standing URLs, and a refused sitemap leaves the stale one.
 */
export function landerBreakers({ answered, thin, candidates, dupes }) {
  const thinBreaker = landerThinBreaker({ answered: answered.length, thin: thin.length });
  const dupeBreaker = landerThinBreaker({ answered: candidates.length, thin: new Set([...dupes, ...(thinBreaker ? [] : thin)]).size });
  return { thinBreaker, dupeBreaker };
}
