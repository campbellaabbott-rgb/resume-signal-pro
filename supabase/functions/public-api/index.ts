// The public data API. Keyed, rate-limited, metered, and fenced by the same
// invariants the board itself serves under.
//
// WHY IT IS A SEPARATE FUNCTION AND NOT AN ACTION ON job-board.
// job-board is 10k lines that answer the WEBSITE, and its response shape moves
// whenever the page needs it to. An API's shape is a promise to someone else's
// code. Keeping them apart is what lets the board keep changing while /v1 does
// not — and it means a bad deploy of one cannot take the other down, which the
// 2026-08-03 outage showed is a real failure mode here.
//
// EVERY READ CARRIES BOTH FENCES. `missing_since IS NULL` and the 30-day
// window are not board policy, they are the product's central claim: no ghost
// jobs. An API that served withdrawn postings would be selling the opposite of
// what the page promises, to people who cannot see the difference. Both
// predicates appear in every query below and a guard test pins them.
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { attachLastVerified, neverReadTokens } from "./last-verified.ts";
import { SENDABLE_VENDORS } from "../_shared/apply-automation.ts";
import { locationTerms } from "../_shared/location-terms.ts";
import { ANCHOR, isStateCodeAlias, locationBranch } from "../_shared/location-match.ts";
import { resumeRoleTerms } from "../_shared/fit-score.ts";
// EVERY /v1 SEARCH LANDS IN THE SITE'S DEMAND LOG. This function proxies
// job-board's `list`, which logs a search event unconditionally, so paying
// API traffic has always been recorded as if a candidate typed it into the
// site. The header says which it was. See _shared/search-caller.ts.
import { searchCallerHeader } from "../_shared/search-caller.ts";
// The board counts anonymous reads per address; this proves a customer's read
// is ours, not a browser's, and grants nothing else. See the module.
import { boardReaderHeader } from "../_shared/board-reader-key.ts";
// "Is this key paid" comes from ONE shared module, so this API and the MCP
// server cannot answer it differently. The six-hour pass answers key_tier =
// 'pass' on /mcp/ endpoints and must read as UNPAID to every gate here —
// the pass is sold as "your agent", never "your script" — which the shared
// predicate guarantees and three inline copies could not.
import { isPaidKeyTier } from "../_shared/key-tier.ts";
// A live paid plan opens POST /v1/fit at the scorer's own ceiling, read by the
// key's ACCOUNT through the one rule every other gate uses (import-free).
import { accountProStanding } from "../_shared/pro-standing.ts";
import { FIT_FREE_DAILY, FIT_PAID_DAILY, fitGate, fitStandingFrom, type FitGate } from "./fit-allowance.ts";
import { APPLICATION_ENDPOINT, FIT_ENDPOINT, applicationIdSegment, meteredEndpoint, oneTrailingSlashOff, routeOf } from "./endpoint.ts";
// Lane fix/1121-connector-errors: byte-identical copies of agent-mcp's modules
// (a test holds each pair equal), and the document from pull request #84.
import { COUNTRY_FIX, countryArg } from "./country-names.ts";
import { fillPage, type DroppedCounts, type FillResult } from "./board-page-fill.ts";
import { freshnessCache, freshnessWithin, statsFeedFreshness } from "./feed-freshness.ts";
// Where the board runs when /v1 calls it: beside the database (lane
// fix/1122-connector-r2, b2). A byte-identical copy of agent-mcp's module.
import { boardRegionHeader, pinnedRead } from "./board-region.ts";
import { GET_A_KEY_STEP, KEYLESS_SAMPLE, OPENAPI_PATH, openApiDocument, publicApiServer, type RouterFacts } from "./openapi.ts";
// THE APPLY-MYSELF TWIN: the /v1 shape around the shared form reader and the
// shared default-deny who-answers rule (./application.ts), deciding nothing.
import { ANSWERED_BY_MEANS, APPLICATION_DESCRIPTION, APPLICATION_NOTE, FORM_UNREACHABLE_RETRY_S, V1_FORM_VENDORS, applicationData, formBlock, formCacheFor, postingRefOf } from "./application.ts";
import { readApplicationForm } from "../_shared/application-form.ts";
/**
 * ASHBY'S FORM IS NOT READ BY /v1 (OD14-ASHBY-2, owner option "stop",
 * 2026-11-16). The shared reader POSTs to jobs.ashbyhq.com/api/, a path
 * Ashby's robots file disallows. /v1 reads every other system's form as
 * before; an Ashby posting answers form.source "not-read-on-this-surface"
 * beside its apply_url and Ashby is sent nothing. Every sentence that lists
 * the systems whose forms /v1 reads is said without Ashby, held so by
 * the-data-api-sends-nothing-to-ashbys-form-endpoint.test.ts.
 */
const V1_FORM_READS: readonly string[] = V1_FORM_VENDORS.filter((v) => v !== "ashby");
const withoutAshby = (s: string): string => s.split("Ashby, ").join("");
const V1_APPLICATION_DESCRIPTION = withoutAshby(APPLICATION_DESCRIPTION);
import { fillCurveFromCache } from "./fill-curve-cache.ts";
import { intParam as intQ, isInvalid, isoParam as isoQ, numParam as numQ, type Parsed, secondsToMidnightUtc } from "./params.ts";
import { companyPage } from "./company-walk.ts";
// A refusal states only the limits api_key_check read (S14X-275); the change
// feed reads up to a settled horizon (S14X-065); the employer counts are dated
// by the pass that counted them (S14X-274). Pure modules, run by value in Node.
import { refusalHeaders } from "./refusal-headers.ts";
import { CLOSED_SETTLE_MS, OPENED_SETTLE_MS, resumeCursorOf, settledThrough } from "./changes-window.ts";
import { countedAt, countsCarried } from "./facet-stamp.ts";
// THE CLOSED DOMAINS, IMPORTED RATHER THAN RETYPED. A hand-copied list of
// vendors or categories is a second list, and every filter defect this board
// has shipped was two lists disagreeing. These are the same constants the
// board's own normalizeFilters validates against, so /v1 cannot come to a
// different conclusion about what `source=jazzhr` means — and vendor #21 joins
// both surfaces on the day it joins sources.ts.
//
// SAFE TO IMPORT, AND MEASURED, because filters.ts reaches sources.ts — the
// 2.6MB catalogue — and a bundle over ~4.5MB deploys "successfully" and then
// serves the OLD version. That reference is an `import type`, which is erased
// before bundling, and tree-shaking drops the rest of filters.ts. `deno bundle`
// on this file: 1,633,223 bytes before these three imports, 1,644,580 after —
// +11KB, and no catalogue entry in the output. Re-measure if that import ever
// stops being type-only.
import { BOARD_VENDORS, EMPLOYMENT_TYPES, EXPERIENCE_BANDS, JOB_CATEGORIES, WORK_MODES } from "../_shared/board-domains.ts";
// OD16 (owner, 2026-11-18): U.S. federal rows are handed on with OPM's
// notice, the agency as employer and its who-may-apply statement, once that
// statement is stored. Pure modules: ./federal-rows.ts and the credit every
// body names in meta.attribution (./source-terms.ts).
import { ATTRIBUTION } from "./source-terms.ts";
import {
  FEDERAL_GATE_OR, FEDERAL_NOT_FOUND_NOTE, FEDERAL_SOURCE, FEDERAL_UNLABELLED_NOTE, OPM_NOTICE, earliestRead, federalCredit, federalFacts,
  isFederal, officialUrlOf, passesFederalGate, vendorOfPostingId, whoMayApplyOf,
} from "./federal-rows.ts";
// Every read of job_board_postings goes through this wrapper (db() below): a
// build deployed before 20261119110000 is applied serves every other vendor
// and no federal row, instead of a 500 on every row read.
import { federalColumnTolerant } from "./federal-columns.ts";

// 2026-09-30.1 — BUMPED FOR A NARROWING, the second of that kind. The FREE
// closure window falls from thirty days to seventy-two hours
// (CLOSURES_MAX_DAYS_FREE). opened[] is unchanged on every tier and paid keys
// are unchanged at 180 days. A free caller asking since=30d is not refused: it
// receives thirty days of opened[] and three days of closed[], and the
// response now carries closureHistoryDays, openedHistoryDays, closureSince and
// closureWindowNarrowed so the two bounds can be told apart and reconciled
// against. Anyone diffing this version will see closureHistoryDays fall on a
// free key; that is the change, and it is deliberate.
//
// BUMPED FOR A NARROWING, which is the kind a consumer most needs to be able
// to diff. The federal feed is now structurally absent from every row this API
// returns, and asking for it by name is refused rather than answered with an
// empty page (see NO_REDISTRIBUTION_SOURCES below). A caller who was filtering
// it in themselves is unaffected; a caller who was counting on it needs to
// know the day it stopped, and the version string is the only thing they can
// diff. The previous bump was the additive closedAtIsObservation field on
// /v1/changes closed[] rows -- whether closed_at is an event date or the date
// we could first see the event. scripts/api-contract-probe.mjs pins this
// literal and moves with it.
//
// 2026-09-27.1: /v1/stats data.lifecycle.fillCurve is SERVED for the first
// time, read from the stats cache's fill_curve arm (see fill-curve-cache.ts),
// dated by that part's own stamp rather than the cache root's, and carrying an
// additive carriedForward flag that is true when the last hourly refresh kept
// the previous rows. medianDaysToCloseBasis switches to its "use fillCurve"
// wording on the same request. Nothing a caller had is renamed or removed.
//
// 2026-10-08.1 NARROWS /v1/changes closed[] BY DEFAULT (register 1.70 /
// L13-56, owner decision 2026-10-07): batches the collector stamped `suspect`
// when it wrote them -- a pass that removed so much of a board that it may
// have been our failed read, not the employer's takedown -- were served as
// outcome "closed", so a consumer marked live jobs closed. They are now left
// out unless the caller passes include_suspect=true, which returns them marked
// suspectBatch:true; every closed row carries suspectBatch and the response
// says which it got (suspectBatchesIncluded). suspectBatch is null on a row
// written before the collector assessed its batches (batch_live_before IS
// NULL): never assessed, so the default does not filter it either.
//
// 2026-10-09.1 NARROWS EVERY ROW-RETURNING ENDPOINT (owner decision
// 2026-10-08): SmartRecruiters postings join the federal feed on
// NO_REDISTRIBUTION_SOURCES until SmartRecruiters (SAP) grants permission, and
// /v1/companies stops listing their employers. Also: engine=ranked returns
// sibling postings instead of folding them, states the description-match total
// beside the title one and each row's matchScope, and refuses remote=false and
// non-boolean flags; employment_type, max_years and max_age_days parse the same
// way on both engines; a state-code location binds at a boundary.
//
// 2026-10-11.1 ADDS AN ENDPOINT AND OPENS ONE (owner decisions 2026-10-11):
// GET /v1/jobs/{id}/application returns the employer's application form for a
// live posting, with the same who-answers-what rule the MCP apply_myself flow
// uses; POST /v1/fit scores 25 calls a day on a confirmed free key instead of
// answering 402. Paid-tier refusals now name the planned Builder API card.
//
// 2026-11-19.1 WIDENS (OD16, owner decision 2026-11-18): U.S. federal rows
// (USAJOBS) are handed on, each once the agency's who-may-apply statement is
// stored, and ?source=usajobs and ?company_token=usajobs are answered rather
// than refused. Every row gains closes_at, who_may_apply and hiring_paths
// (null off the federal feed); a federal row also carries a `federal` block
// (the agency, the official announcement link, on_board_since, and the
// open-until-closing-date wording) and first_seen null, because our first
// sighting is never its age; a body carrying one names OPM's notice, the
// official site and the date we retrieved the rows in meta.attribution.
// /v1/companies credits each agency in federalAgencies. SmartRecruiters is
// still withheld everywhere, as before.
//
// 2026-11-21.1 SAYS WHERE A KEY COMES FROM AND SERVES ITS OWN DESCRIPTION (lane
// fix/1121-connector-errors): GET /v1/openapi.json answers the OpenAPI 3.1
// document with no key; a path this API does not have answers 404 before any
// key is read; HEAD is answered as GET; the key may ride in x-api-key; the
// 401s carry getAKey and WWW-Authenticate; country takes a name; a capped
// limit is said; engine=ranked and POST /v1/fit refill a page the withheld
// systems thinned; /v1/jobs says how fresh the data is.
const API_VERSION = "2026-11-21.1";

/** Where every paid-tier refusal points: the planned Builder API card (owner decision 2026-10-11). */
const BUILDER_URL = "https://resumebooster.work/data-api#builder";
/** The limits api_key_issue mints a free key with (20261004100000: c_quota, c_rate). Reported, never enforced here: api_key_check reads the key's own row. */
const FREE_KEY_ISSUED = { perDay: 1000, perMinute: 60 } as const;
/** The Builder card's proposed request limits (MCP economics, tier 3). Proposed: nothing enforces them until a key can be bought. */
const BUILDER_PROPOSED = { perDay: 5000, perMinute: 120 } as const;

/** What POST /v1/fit does, as the /v1 index states it. Written from fit-allowance.ts. */
const FIT_DESCRIPTION =
  `POST /v1/fit — résumé-to-job fit scoring: a résumé in, the board's best matches out with matched and missing terms; nothing is stored. ${FIT_FREE_DAILY} scored calls a UTC day on a free key whose email address was confirmed (or whose account has proven its mailbox); paid keys, and keys on an account with a live paid plan, score up to ${FIT_PAID_DAILY} a day. Past the free allowance it answers 402 with a Retry-After to midnight UTC, naming the planned Builder API (${BUILDER_URL}).`;
const FRESH_WINDOW_DAYS = 30;
const MAX_LIMIT = 100;
/** How far back a PAID key may ask for closure history. The free tier gets the
 *  serving window; depth is the thing this dataset actually has that others do
 *  not, and it is what the tiers sell. */
const CHANGES_MAX_DAYS_PAID = 180;
/**
 * How far back a FREE key may ask for CLOSURE history. Deliberately its own
 * constant rather than FRESH_WINDOW_DAYS, because the two windows answer
 * different questions and were only ever equal by accident.
 *
 * THE LEAK THIS CLOSES. `maxDays` gated opened[] and closed[] together, so a
 * free key could pull THIRTY DAYS of full closure rows — event_id, posting_id,
 * employer, title, dates, the superseded and absence_basis flags — keyset-paged
 * at 100 rows a page against a 1,000-call daily quota, from a signup that
 * verifies no email and caps nothing per person. That is 100,000 closure events
 * a day, for nothing. The closure ledger is the one thing here that cannot be
 * re-fetched from any public page: a posting that closed is on no page, so the
 * record exists only because this system was watching that day. Handing thirty
 * days of it to an unverified caller lets anyone bootstrap a forward ledger of
 * their own and keep it current, permanently, at zero cost — and the depth that
 * is supposed to separate a paid key from a free one is exactly what was being
 * given away. Three days answers the honest free-tier question ("what came down
 * since my last sync") and bootstraps nothing.
 *
 * OPENED IS NOT NARROWED. A posting older than the serving window cannot be
 * reported as newly opened anyway, and opened[] rows are re-fetchable from the
 * employer's own board — there is nothing to protect. So opened[] keeps its
 * thirty days on every tier and the response states both bounds separately.
 */
const CLOSURES_MAX_DAYS_FREE = 3;
const DEFAULT_LIMIT = 25;
// OFFSET IS CAPPED BECAUSE POSTGRES IMPLEMENTS IT BY WALKING AND DISCARDING.
//
// Measured on this endpoint before the cursor existed: offset 0 answered in
// 0.7s, offset 100,000 in 8.7s. It returned 200 the whole way, which is what
// makes it dangerous — nothing fails, the database just does more work per page
// the deeper a caller goes, and walking a corpus is the FIRST thing an API
// consumer does. The board took a real outage from this shape (offset 583,921
// -> HTTP 500 after 9.1s) and answers it with a keyset cursor; so does this.
//
// Offset is kept, and kept working, up to the depth where it is still cheap:
// breaking existing callers to fix a performance cliff they may never have hit
// would be its own regression. Past the cap the error names the cursor.
const MAX_OFFSET = 10_000;

/**
 * THE HIRING SYSTEM THIS API READS AND DOES NOT HAND ON: SMARTRECRUITERS.
 *
 * SO THE EXCLUSION IS STRUCTURAL, NOT A FILTER SOMEONE REMEMBERS TO APPLY.
 * Every path that can emit a posting row applies it: the two /v1/jobs engines,
 * /v1/jobs/{id}, both lists of /v1/changes, and POST /v1/fit. The direct
 * database reads bind it in SQL so the rows never leave Postgres; the three
 * paths that proxy job-board -- which has no vendor-EXCLUSION filter, only a
 * vendor-inclusion one -- drop the rows on the way back out.
 *
 * AND ASKING FOR IT BY NAME IS REFUSED, NOT SILENTLY EMPTIED. `?source=` with
 * this vendor answers HTTP 451 with the reason below. An empty 200 would be
 * this API telling a machine there are no such jobs, which is a false
 * statement about the world rather than a true one about what we hand on --
 * the same failure mode the unknown-vendor 400 above exists to prevent.
 *
 * SMARTRECRUITERS, 2026-10-09 (owner decision 4 of 2026-10-08). About 79,000
 * SmartRecruiters postings are collected in bulk, and SAP's API policy, which
 * governs SmartRecruiters, bars large-scale extraction. They stay on the public
 * board and are withheld from every /v1 row (and the MCP connector) until
 * SmartRecruiters/SAP grants permission. A SmartRecruiters employer has its own
 * company_token, so /v1/companies drops those through withheldCompanyTokens()
 * below.
 *
 * THE U.S. FEDERAL FEED LEFT THIS LIST ON 2026-11-19 (OD16, the owner's yes of
 * 2026-11-18). The board has read USAJOBS since its two secrets were set and
 * holds about 18,500 federal announcements. OPM's API terms
 * (developer.usajobs.gov/guides/terms-of-service, read 2026-11-16 and
 * 2026-11-18) let anyone copy, publish and redistribute that public data
 * without prior approval, so the rows are handed on, under the conditions
 * ./federal-rows.ts states once for both runtimes: OPM's notice, the agency as
 * employer, the official link, the date we retrieved them, the agency's
 * closing date as what "open" means, and no row before the agency's
 * who-may-apply statement is stored (the federal gate, FEDERAL_GATE_OR, bound
 * beside this list on every path). One query of that feed returns at most
 * 10,000 results, so the federal rows are a bounded slice of federal hiring
 * and never a census of it.
 */
const NO_REDISTRIBUTION_SOURCES = ["smartrecruiters"] as const;
/** The `in` list PostgREST takes, built from the array so the two cannot drift. */
const NO_REDISTRIBUTION_IN = `(${NO_REDISTRIBUTION_SOURCES.join(",")})`;
/** Said in the refusal, in /v1's own index, and in /v1/stats. One wording. */
const NO_REDISTRIBUTION_REASON =
  "One hiring system is shown on resumebooster.work but is not available through this API: SmartRecruiters, withheld until SmartRecruiters (SAP) permits it. No /v1 endpoint returns its rows on any tier.";
const isNoRedistributionSource = (v: unknown): boolean =>
  (NO_REDISTRIBUTION_SOURCES as readonly string[]).includes(String(v ?? "").trim().toLowerCase());
/**
 * Drop every row this API may not redistribute. Used ONLY on the paths that
 * proxy job-board and get rows back in memory; a direct read binds
 * NO_REDISTRIBUTION_IN in SQL instead, which is strictly better because the
 * rows never cross the wire.
 */
const withoutNoRedistribution = <T extends Record<string, unknown>>(rows: T[]): T[] =>
  rows.filter((r) => !isNoRedistributionSource(r.source));

// ── THE FEDERAL GATE AND THE FEDERAL ROW (OD16) ─────────────────────────────
//
// A federal row is handed on only once the agency's who-may-apply statement
// is stored (job-board .104, migration 20261119110000). The direct reads bind
// FEDERAL_GATE_OR in SQL beside NO_REDISTRIBUTION_IN, on the row query and the
// count alike, and drop any federal row without the statement in memory too.
// The paths that proxy job-board get rows that do not carry the statement, so
// they read it for their federal ids from the table and keep only the
// labelled ones; a read that fails keeps none of them.

/** What a federal row's statement read returns. */
type FederalLabel = { id: string; who_may_apply: unknown; hiring_paths: unknown; closes_at: unknown; first_seen: unknown };

/** The stored who-may-apply statements of a page's federal ids; null when the read failed (keep no federal row). */
async function federalLabels(client: SupabaseClient, ids: readonly unknown[]): Promise<Map<string, FederalLabel> | null> {
  const fed = [...new Set(ids.map((x) => String(x ?? "")).filter((id) => vendorOfPostingId(id) === FEDERAL_SOURCE))].slice(0, 200);
  if (!fed.length) return new Map();
  const { data, error } = await client
    .from("job_board_postings")
    .select("id,who_may_apply,hiring_paths,closes_at,first_seen")
    .in("id", fed)
    .not("source", "in", NO_REDISTRIBUTION_IN)       // fence: the redistribution boundary
    .is("missing_since", null)                       // fence: withdrawn by the agency
    .gte("effective_posted", freshCutoff())          // fence: past the serving window
    .not("who_may_apply", "is", null);               // fence: the federal gate
  if (error || !Array.isArray(data)) {
    console.warn("[PUBLIC-API] federal labels unavailable:", String(error?.message ?? "not an array").slice(0, 120));
    return null;
  }
  const out = new Map<string, FederalLabel>();
  for (const r of data as FederalLabel[]) if (whoMayApplyOf(r.who_may_apply) !== null) out.set(String(r.id), r);
  return out;
}

/**
 * A proxied page through the federal gate: every row that is not federal, and
 * each federal row whose statement was read, with that statement attached in
 * the table's own column names. `withheldFederal` counts the rest.
 */
async function gateProxiedFederal<T extends Record<string, unknown>>(
  client: SupabaseClient, rows: T[],
): Promise<{ rows: T[]; withheldFederal: number }> {
  if (!rows.some((r) => isFederal(r.source))) return { rows, withheldFederal: 0 };
  const labels = await federalLabels(client, rows.map((r) => r.id));
  const kept: T[] = [];
  for (const r of rows) {
    if (!isFederal(r.source)) { kept.push(r); continue; }
    const l = labels?.get(String(r.id ?? ""));
    if (!l) continue;
    kept.push({ ...r, who_may_apply: l.who_may_apply, hiring_paths: l.hiring_paths, closes_at: l.closes_at, first_seen: l.first_seen });
  }
  return { rows: kept, withheldFederal: rows.length - kept.length };
}

/**
 * A /v1 row with what a federal row carries. Every row has closes_at,
 * who_may_apply and hiring_paths (null off the federal feed). A federal row's
 * employer is its agency, our first sighting moves to federal.on_board_since
 * (first_seen null: never an age), and it names its official announcement and
 * what "open" means for it. Called only on rows the gate passed.
 */
function v1Row(r: Record<string, unknown>): Record<string, unknown> {
  if (!isFederal(r.source)) return { ...r, closes_at: r.closes_at ?? null, who_may_apply: null, hiring_paths: null };
  const f = federalFacts({
    id: r.id, source: r.source, company: r.company, whoMayApply: r.who_may_apply, hiringPaths: r.hiring_paths,
    closesAt: r.closes_at, firstSeen: r.first_seen, applyUrl: r.apply_url,
  });
  if (!f) return { ...r, closes_at: r.closes_at ?? null, who_may_apply: null, hiring_paths: null };
  return {
    ...r,
    first_seen: null,
    closes_at: f.closesAt,
    who_may_apply: f.whoMayApply,
    hiring_paths: f.hiringPaths,
    federal: {
      agency: f.agency,
      official_url: f.officialUrl,
      on_board_since: f.onBoardSince,
      open_until: f.openUntil,
      notice: f.notice,
    },
  };
}

/** Drop any federal row without a stored statement: the in-memory half of the gate the SQL binds. */
const federalGated = <T extends Record<string, unknown>>(rows: T[]): T[] =>
  rows.filter((r) => passesFederalGate(r.source, r.who_may_apply));

/**
 * meta.attribution for a body that carries a federal row: our own credit, and
 * OPM's as its terms ask (USAJOBS named, the official site, the notice, the
 * date we retrieved the rows: the earliest board read among them). Nothing
 * for a body without one.
 */
function federalMeta(rows: ReadonlyArray<Record<string, unknown>>): Record<string, unknown> {
  const fed = rows.filter((r) => isFederal(r.source));
  if (!fed.length) return {};
  return { meta: { attribution: { ...ATTRIBUTION, federal: federalCredit(earliestRead(fed.map((r) => r.last_verified_at))) } } };
}

/**
 * WHAT A /v1/jobs PAGE PROMISES ABOUT "LIVE" (coverage.note), AND THE ONE FEED
 * IT CANNOT PROMISE IT OF (OD16 review, 2026-11-19).
 *
 * The note said every posting was "still live in the employer's own feed",
 * and every page carrying a federal row repeated it. The more-good-jobs
 * report (OD16, fix 3) measured that false for the federal feed: one read of
 * USAJOBS returns at most 10,000 announcements, and a federal row's last
 * sighting had a median age of 4.6 days and a maximum of 26.7. What holds for
 * a federal row is the agency's closing date, so the note says that, on every
 * page, ranked and listed alike.
 */
const COVERAGE_NOTE =
  "Only postings still live in the employer's own feed within the last 30 days, except U.S. federal announcements (source usajobs): one read of that feed returns at most 10,000 of them, so our last read may not have listed a federal row, and each is open until the agency's closing date (closes_at) unless the agency withdraws it sooner.";

/**
 * meta.attribution for a body whose rows carry no read stamp (the change
 * feed): the stamp is read for the federal rows' boards (every federal row
 * shares one, usajobs), so the credit names the date we retrieved them, as
 * OPM's terms ask. Nothing for a body without a federal row.
 */
async function federalMetaRead(client: SupabaseClient, rows: ReadonlyArray<Record<string, unknown>>): Promise<Record<string, unknown>> {
  const fed = rows.filter((r) => isFederal(r.source));
  if (!fed.length) return {};
  const boards = [...new Map(fed.map((r) => [`${String(r.source ?? "")}:${String(r.company_token ?? "")}`, { source: r.source, company_token: r.company_token } as Record<string, unknown>])).values()];
  await attachLastVerified(client, boards);
  return federalMeta(boards);
}

/**
 * A FEDERAL CLOSURE, SHAPED AS A FEDERAL ROW IS (OD16 review, 2026-11-19).
 * A closure carries the announcement's agency, title and dates. The agency is
 * the employer (company), the official announcement is linked, OPM's notice
 * rides on the row, and our first sighting moves to federal.on_board_since
 * with first_seen null, because it is not an age. No who-may-apply statement
 * is needed: a closed announcement is suggested to nobody.
 */
function v1Closure(c: Record<string, unknown>): Record<string, unknown> {
  if (!isFederal(c.source)) return c;
  const company = typeof c.company === "string" ? c.company.trim() : "";
  const seen = typeof c.first_seen === "string" && /^\d{4}-\d{2}-\d{2}/.test(c.first_seen) ? c.first_seen : null;
  return {
    ...c,
    first_seen: null,
    federal: {
      agency: company && !isFederal(company) ? company : null,
      official_url: officialUrlOf(c.posting_id, null),
      on_board_since: seen,
      notice: OPM_NOTICE,
    },
  };
}

/**
 * Said in every /v1/changes body (OD16 review): what the feed shows of U.S.
 * federal announcements, and the opened backlog it cannot show.
 */
const FEDERAL_COVERAGE = {
  opened:
    "A U.S. federal announcement (source usajobs) is in opened[] only once the agency's who-may-apply statement is stored, and opened[] is keyed on first_seen, when it first appeared on our board, not when its statement was stored. So an announcement whose statement was stored after a sync's cursor passed its first_seen never appears in opened[]: that is every federal announcement the board held before it began storing the statement (about 18,500, measured 2026-11-18) and any whose statement arrives on a later read. Read those with /v1/jobs?source=usajobs; closed[] can carry closures of announcements opened[] never showed.",
  closed:
    "closed[] carries every U.S. federal closure, including announcements never handed on for want of a who-may-apply statement, since a closure suggests no job. Each has company = the hiring agency, first_seen null and a federal block (agency, official_url, on_board_since, OPM's notice), and the body names meta.attribution.federal with the date our board last read the USAJOBS feed.",
} as const;

/**
 * The company_tokens whose postings come from a withheld source, read once an
 * hour per isolate through v1_withheld_company_tokens (20261009122000). null
 * when the read failed or the function is not there yet: the caller then
 * filters by the vendor-code tokens alone and says nothing it cannot back.
 */
let withheldTokenCache: { at: number; tokens: Set<string> } | null = null;
async function withheldCompanyTokens(client: SupabaseClient): Promise<Set<string> | null> {
  if (withheldTokenCache && Date.now() - withheldTokenCache.at < 3_600_000) return withheldTokenCache.tokens;
  const { data, error } = await client.rpc("v1_withheld_company_tokens", { p_sources: [...NO_REDISTRIBUTION_SOURCES] });
  if (error || !Array.isArray(data)) {
    console.warn("[PUBLIC-API] withheld company tokens unavailable:", String(error?.message ?? "not an array").slice(0, 120));
    return null;
  }
  withheldTokenCache = { at: Date.now(), tokens: new Set(data.map((t) => String(t))) };
  return withheldTokenCache.tokens;
}

/**
 * The board's last count of the share of live postings a salary floor can
 * see (S14X-276): coverage.salaryFloor from the meta row k = 'refresh', read
 * by JSON path so the row's facets are not shipped, the way job-board reads
 * it. Null when the row or the figure is missing; a failed read is logged.
 */
async function statedPayShareRead(client: SupabaseClient): Promise<{ share: number | null; at: string | null; carried: boolean } | null> {
  try {
    const { data, error } = await client.from("job_board_meta").select("coverage:v->coverage").eq("k", "refresh").maybeSingle();
    if (error) {
      console.warn("[PUBLIC-API] pay-floor share unavailable:", String(error.message ?? "").slice(0, 120));
      return null;
    }
    const c = (data as { coverage?: unknown } | null)?.coverage as Record<string, unknown> | null | undefined;
    if (!c || typeof c !== "object") return null;
    const share = typeof c.salaryFloor === "number" && Number.isFinite(c.salaryFloor) ? c.salaryFloor : null;
    const at = typeof c.at === "string" && c.at !== "" ? c.at : null;
    const carried = Array.isArray(c.staleParts) && c.staleParts.includes("salaryFloor");
    return { share, at, carried };
  } catch (e) {
    console.warn("[PUBLIC-API] pay-floor share read threw:", e instanceof Error ? e.message.slice(0, 120) : String(e));
    return null;
  }
}

// The columns /v1 promises. Listed once, explicitly, because `select("*")`
// would silently publish every column added to the table later — including
// operational ones nobody agreed to expose. The table's last_seen column is
// NOT read (sweep S12-121): job-board writes it once, at insert, so it is the
// discovery time. Every job object carries last_verified_at (when the board
// last read the employer's feed; a large board is read in windows, so that
// read may not have included this posting) and last_seen set to the same
// value, attached after the read by last-verified.ts.
const JOB_FIELDS = [
  "id", "source", "company_token", "company", "title", "location", "country",
  "remote", "work_mode", "department", "category", "posted_at", "first_seen",
  "apply_url", "salary", "salary_min_annual", "salary_max_annual",
  "salary_period", "salary_currency", "experience_band", "min_years",
  // AGENCY DISCLOSURE (2026-08-31 charter): the employer's board is a tagged
  // staffing agency. Disclosed on every job object because an API consumer
  // republishing these rows inherits the disclosure duty with the data.
  "agency",
  // OD16: the closing date an agency states (20261111100000), and the
  // agency's who-may-apply statement and hiring paths (20261119110000, job-board
  // .104). Null off the federal feed. The federal gate reads who_may_apply;
  // until that migration is applied, db()'s wrapper (./federal-columns.ts)
  // sends this select again without the three columns and with no federal row.
  "closes_at", "who_may_apply", "hiring_paths",
].join(",");

// OPT-IN FIELDS ON THE LIST ROUTE, via ?include=. Everything in JOB_FIELDS is
// unconditional; anything here costs enough per row that a caller has to ask.
const INCLUDABLE_FIELDS = ["description"] as const;

/**
 * THE PAGE-SIZE CAP THAT APPLIES WHEN A REQUEST OPTS INTO description.
 *
 * The arithmetic, which is the whole reason description was refused on this
 * route until now: a stored description averages ~5.7KB (the writer caps at
 * 12,000 characters), against roughly 0.6KB for the rest of a row. So
 *
 *   100 rows without it  ~   60KB
 *   100 rows WITH it     ~  570KB   <- ten times the page, on the endpoint
 *                                      whose whole shape is "call me again"
 *    25 rows WITH it     ~  143KB
 *
 * 25 is not a round number picked to look careful — it is DEFAULT_LIMIT, so a
 * caller who opts in without naming a limit sees no change in page size at
 * all, and the largest description page /v1 will build is inside the same
 * order of magnitude as the largest page it already builds. Anyone who wants
 * description at 100 rows a page wants four calls, and four calls is what the
 * cursor is for.
 */
const MAX_LIMIT_WITH_DESCRIPTION = 25;

/**
 * COMMA LISTS ON THE CLOSED-SET FILTERS — the same lists the board takes.
 *
 * `country=US,GB` was a filter for the literal string "US,GB": PostgREST bound
 * `country=eq.US,GB`, no row has ever held that value, and the caller received
 * a 200 with an empty page and a `total` describing an empty set. The board
 * splits every one of these, the MCP has passed comma lists through to it for
 * months, and only /v1 answered the narrower question — the two-doors defect,
 * one layer down from parameter NAMES into parameter VALUES.
 *
 * THE CAPS ARE COPIED, NOT CHOSEN. Each number below already exists on a
 * surface that enforces it, and the reason it is that number lives there:
 *   country          5  COUNTRY_LIMIT      (job-board/filters.ts)
 *   category         3  CATEGORY_LIMIT     (measured: 6 big fields cost 3x one)
 *   source           8  VENDOR_LIMIT       (job-board/filters.ts)
 *   work_mode        3  the whole domain   (WORK_MODES)
 *   experience_band  4  the whole domain   (EXPERIENCE_BANDS)
 *   company_token   12  the Explore-collection cap Jobs.tsx applies, so a
 *                       hand-edited URL cannot turn a cheap query expensive
 *
 * OVER THE CAP IS REFUSED HERE, where the board truncates and reports. The
 * board can truncate because it has an `ignoredFilters` channel to say so in;
 * the default engine's envelope has no such channel, and a silent slice reads
 * as "the board carries nothing in the sixth country" — the maxAgeDays clamp
 * incident. A 400 naming the cap cannot be misread.
 */
const LIST_FILTERS = [
  // { param, column, cap, domain (null = open key space), case }
  { param: "country", col: "country", cap: 5, domain: null, fold: "upper" },
  { param: "category", col: "category", cap: 3, domain: JOB_CATEGORIES, fold: "lower" },
  { param: "company_token", col: "company_token", cap: 12, domain: null, fold: "none" },
  { param: "work_mode", col: "work_mode", cap: WORK_MODES.length, domain: WORK_MODES, fold: "lower" },
  { param: "source", col: "source", cap: 8, domain: BOARD_VENDORS, fold: "lower" },
  { param: "experience_band", col: "experience_band", cap: EXPERIENCE_BANDS.length, domain: EXPERIENCE_BANDS, fold: "lower" },
  // A raw, case-sensitive .eq once: "Full_Time" or "full_time,part_time"
  // answered an empty 200 (S8-078). Now a closed list like the others, the
  // board's own contract (filters.ts: lower-case, comma list, whole domain).
  { param: "employment_type", col: "employment_type", cap: EMPLOYMENT_TYPES.length, domain: EMPLOYMENT_TYPES, fold: "lower" },
] as const satisfies ReadonlyArray<{
  param: string; col: string; cap: number;
  domain: readonly string[] | null; fold: "upper" | "lower" | "none";
}>;

// EXPOSED, OR THEY MIGHT AS WELL NOT BE SENT. A browser can only read a
// non-simple response header if it is named in Access-Control-Expose-Headers —
// so every rate, quota and version header this API documents was invisible to
// exactly the callers most likely to need them, and the documented
// If-None-Match flow failed at preflight because the request header was not
// allowed. That blocks every browser-side integrator: an internal dashboard, a
// spreadsheet connector, a client-side prototype.
// Provable from outside with no key: every response, the preflight included,
// carries it in x-fn-build. 2026-10-05.1: integer limit/offset/max_years/
// max_age_days, 400 on an unparseable salary or date, Retry-After to midnight
// UTC, a /v1/companies cursor that walks the whole directory once.
// 2026-10-08.1: /v1/changes leaves suspect closure batches out unless
// include_suspect=true, and marks them when it serves them. 2026-10-08.2:
// suspectBatch is null, not false, on a closure nobody assessed.
// 2026-10-09.6: a state filter also matches a code that leads the place
// ("TX - Houston", "US-TX-Houston"), _shared/location-match.ts (S11-003).
// 2026-10-11.1: GET /v1/jobs/{id}/application; POST /v1/fit free 25 a day on
// a confirmed key (api_key_fit_allowance, 20261011110000); 402s name the
// Builder card; /v1/fit/ and /v1/fit meter as one endpoint.
// 2026-10-11.2 (the wave-4 integration): the fit decision moved to
// _shared/fit-gate.ts, which fit_resume in agent-mcp now reads too; /v1's
// behaviour is unchanged.
// 2026-10-11.3 (review of 9fe3bc0d): the free fit allowance is 25 a key a day
// across /v1/fit and fit_resume together; the application route says a
// Breezy or Pinpoint page read with no questions was read, and names the CV;
// the drafting rule refuses a second ask inside a work-done question.
// 2026-10-11.27 (S12 sweep, wave 4 round 2): every job object carries
// last_verified_at, when the board last read the employer's feed, and last_seen
// now holds the same value instead of the insert time (S12-121); the ranked
// engine passes on the board's employer-scope notes and rankedFellBack, and
// an empty default-engine page for company_tokens the board has never read
// names them (S12-040); the application route reads the employer's hint with
// each label, refuses a protected status inside a compound work-done
// question and lists no hidden Greenhouse field or unasked GDPR consent
// (S12-081, S12-082, S12-173).
// 2026-10-11.30 (wave 4 round 2 fixes): the application route keeps a factual
// clause inside a work-done or motivation question with the person (when they
// could start, pay, references, gaps, where they live, covenants), as
// ANSWERED_BY_MEANS already says, and a hint asking for pay is not plain.
// 2026-10-11.31 (wave 4 round 2 recheck): the application route carries the classifier that reads every later clause and sentence of a work-done or motivation question against the shared factual topics (notice, earliest, earned, who to contact).
// 2026-10-11.32 (wave 4 fix round 3, corpus-first): the application route carries the classifier that sends a later clause addressed to the person to the person unless it is about work done or motivation.
// 2026-10-11.33 (wave 4 fix round 4): the application route carries the default-deny clause rule for work and motivation questions.
// 2026-10-11.34 (wave 4 descope, 2026-10-25): no rule change. The application route's description and answeredByMeans say the marks are read from the words, can mark an unusually worded question about the person for a draft, and that the person reads every answer.
// 2026-10-11.35 (the recheck of the descope, 2026-10-25): no rule change. The application route's description and answeredByMeans say the marks can miss a question about the person even when it is plainly worded.
// 2026-10-11.36 (the second recheck of the descope, 2026-10-25): the application route marks a cover-letter text box answeredBy "you" with cvMayHelp, as the answers panel and origin/main leave it with the person; it was the one question main leaves to the person that the route sent to a draft.
// 2026-10-11.37 (recheck 3, 2026-10-26): no rule change. The field notes say last_verified_at (and last_seen) is when the board last read the employer's feed, not proof the read listed the posting: a large board is read in windows.
// 2026-11-02.1 (board-stream round, 2026-11-01): a city typed in its own language binds the English name it adds to its country (S13-006; _shared/location-terms.ts and _shared/location-match.ts): the /v1 location or() refuses a US-placed row for "Vienna@Austria" unless it names Austria, and the explain trace shows "Vienna" with outsideUsUnlessNaming.
// 2026-11-03.1 (audit-rest held items, 2026-11-04): no rule change. engine=ranked sends agent_ready_only to the board as its vendor list, because the board reads no such flag since job-board .101 (S13-118).
// 2026-11-08.1 (connect W4 and W5, 2026-11-08): GET /v1/jobs/{id}/application reads ten hiring systems' forms (Paylocity, Workable, Teamtailor, Lever and BambooHR added; _shared/form-readers-extra.ts, host-pinned GETs, a Paylocity answer key never read) and a Pinpoint posting on the employer's own domain from its pinpointhq.com page; a Breezy page's CV and cover-letter settings and a Pinpoint page's equality block and consent are listed; a written question that mentions a CV is not a file, and a consent is marked consent and never cvMayHelp (a 563-label corpus, never worse than main); route carries captcha (visible, invisible or none) with iCIMS and UKG measured as account-first and Paylocity as neither; a form not read says why it was not read; postingTerms leave out equal-opportunity, benefits and legal sentences (a 1,833-posting corpus).
// 2026-11-09.1 (cost wave, the integration; cost audit 2026-11-08 Do first #6): the /v1/stats basis says the rollup behind feedFreshness and bySource is recomputed every 30 minutes, the schedule migration 20261109121000 gives job-board-stats-rollup, which applies after this build.
// 2026-11-12.1 (bug round of 2026-11-08, part A, public-api lane, S14X-132, S14X-275, S14X-065, S14X-037, NB-27, NB-30, NB-32, S14X-274, S14X-276, S14X-160, S14X-277, S14X-192, GP-NOLOG-2, USAJOBS-COPY-2; connector lane, S14X-134, S14X-264, through the shared form modules): a non-POST fit call is refused before it is metered, a fit call that scored nothing gives its allowance back, cursors and pages hold their bounds, every figure is dated by the run that counted it, and a form body cut off mid-read is never cached.
// 2026-11-18.2 (lane SH, OD14-ASHBY shared half, 2026-11-18): the shared form reader answers an Ashby posting "withheld" before its cache or any request whatever vendor list a caller passes, and its Ashby reader is deleted; /v1 answers form.source "not-read-on-this-surface" for Ashby as 2026-11-18.1 did through its own list. A build of its own, because round B's integration branch already carries 2026-11-18.1 without the shared stop, and the verifier tells the two apart only by this stamp.
// 2026-11-19.1 (OD16, lane api4/od16-federal, owner's yes of 2026-11-18): U.S. federal rows leave the withheld list and are served once the agency's who-may-apply statement is stored (FEDERAL_GATE_OR in SQL, and in memory on the proxied paths), with closes_at, who_may_apply, hiring_paths, a federal block (agency, official link, on_board_since, open until the agency's closing date, OPM's notice) and first_seen null on /v1/jobs; meta.attribution names OPM's credit and our retrieval date; /v1/companies credits each agency in federalAgencies; apiVersion 2026-11-19.1. /v1/changes shapes and credits a federal closure as it does an opened row (federal block, first_seen null, meta.attribution.federal with the read date) and names the opened backlog it cannot show in federalCoverage, which the keyless index repeats in federal.changes; coverage.note on /v1/jobs says a federal row is open until the agency's closing date, not that our last read listed it. Before job-board .104's migration 20261119110000 (who_may_apply) is applied, every postings read is sent again without the federal columns and with no federal row (./federal-columns.ts), so this build may deploy first and serves every other vendor as before.
// 2026-11-21.1 (lane fix/1121-connector-errors, items 1, 3, 4, 7, 9 and 14, the /v1 half): GET /v1/openapi.json (and /openapi.json) answers the OpenAPI document from ./openapi.ts with no key and unmetered, built once per isolate from the router's own constants; an unknown path answers 404 no_such_endpoint before the key is read (./endpoint.ts routeOf), one trailing slash is stripped, and HEAD is GET without a body; the key is read from Authorization or x-api-key (an rb_live_ key in either wins), CORS allows x-api-key, and the root, the 401s and the document carry getAKey and keylessSample {offered: false}, the 401s with WWW-Authenticate; ?country= takes a name or alpha-3 through ./country-names.ts and says disclosures.countryRead, and POST /v1/fit refuses a country it cannot read; disclosures.limitCapped and page.maxLimit on every list route; engine=ranked and POST /v1/fit refill a page the withheld systems thinned (./board-page-fill.ts, at most two reads), page.returned and openedReturned count only rows served; coverage.feedFreshness on /v1/jobs (./feed-freshness.ts, which /v1/stats' feedFreshness now comes from too); match_scope passes employer through.
// 2026-11-21.2 (lane fix/1121-connector-errors, the review of 2026-11-22): POST /v1/fit reads a country sent as a list of codes or names, and refuses any other shape that is not a string (it was scored with no country, unsaid); engine=ranked and POST /v1/fit keep refilling a page that withheld rows while it is short, says more and has a refill read left, so engine=ranked names page.pageShortBecause whenever such a page is short; a country typed with punctuation (N/A, n.a.) is a 400, never the code its letters spell (./board-page-fill.ts and ./country-names.ts, the connector's copies).
// 2026-11-22.1 (lane fix/1122-connector-r2, the /v1 half): the ranked engine's and /v1/fit's board reads ask the board to run beside the database (BOARD_REGION, one retry without it when the gateway answers) and ask it to leave out the withheld source (the board ignores the key until it reads it; rows are still dropped after the read), and a fit candidate read never folds an employer's postings; a country name holding a comma takes one of the five places; a /v1/fit answer carries the CORS headers, its build and disclosures of how it read the country; the OpenAPI document takes a country by name, names its terms and declares fit's disclosures; a revoked key is told the three ways a key is retired.
// 2026-12-14.1 (lane plg/1214-alerts-widget-easy): carries _shared/location-terms.ts's region rule, so /v1's location= reads "San Francisco Bay Area" or "Greater Seattle Area" as the board does (job-board .108).
// 2026-12-19.2 (lane longopen-1219): /v1/jobs?include_long_open=true&company_token= adds a separate longOpen block, the employers' roles dated 31-90 days ago that their own Greenhouse, Workable, Ashby, Teamtailor or Personio board still lists (job-board .112's long-open action); data keeps the 30-day window.
// 2026-12-21.1 (bug sweep, 2026-12-21): no change of its own; carries _shared/location-terms.ts, which counts Bastrop in the Austin area, so /v1's location= reads it as the board does.
// 2026-12-22.2 (Check fit round 2, fix/1222-checkfit-r2): carries _shared/fit-score.ts (years from month ranges, overlaps merged); nothing of its own changed.
// 2026-12-31.1 (free jobs search R11): carries _shared/application-form.ts: a Recruitee posting's form is read from its own offer page (the keyless API, retired 2027-02-10, only when the page gives nothing), and a board catalogued under a source-scoped key (Forvis Mazars Germany, Greenpeace USA, four BambooHR boards; job-board .128) is asked for by its own board name, so its form reads instead of "absent".
// 2027-01-01.1 (free jobs search R13, job-board .138): carries _shared/vendor-boards.ts with two more source-scoped boards (Aristotle Capital Management on JazzHR, Polar IT Services on BambooHR), so Polar's BambooHR forms are asked for under its own board name (the JazzHR form reader does not read vendor-boards); nothing of its own changed.
// 2027-01-01.1 (full debug D6, fix/0101-debug-d6-connector): POST /v1/fit refuses a body that is no JSON object (null, a number, a list) with 400 invalid_json, not 500 internal_error; a board read that fails answers 500 query_failed as /v1/jobs does, and a scorer that never answers 502 scorer_unavailable.
const FN_BUILD = "public-api.2027-01-01.1";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-api-key, x-client-info, apikey, content-type, if-none-match",
  // POST because /v1/fit takes one: a browser's preflight for a JSON POST was
  // refused by a list naming only GET, so no page could call the one route
  // a free key now scores on.
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Expose-Headers":
    "ETag, Retry-After, WWW-Authenticate, X-RateLimit-Limit, X-RateLimit-Remaining, X-Quota-Limit, X-Quota-Remaining, X-Api-Version",
  "x-fn-build": FN_BUILD,
};

// Field names mirror the RPC's OUT parameters, which were RENAMED in
// 20260826161200. They are deliberately not `key_id`/`tier`/`daily_quota`: those
// are real columns of the tables the function touches, and a plpgsql OUT
// parameter that shares a column name made every authenticated call fail with
// 42702 "column reference is ambiguous".
type Decision = {
  is_allowed: boolean; deny_reason: string; api_key_id: string | null; key_tier: string | null;
  rate_limit: number; rate_used: number; quota_limit: number; quota_used: number;
  // Appended in 20260917120000 for the MCP server's pass overlay; on a /v1/
  // endpoint both are always null and the tier is the key's own.
  pass_ends_at?: string | null; pass_apps_left?: number | null;
};

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...cors, ...extra },
  });

/** Errors are a contract too: a machine reads `code`, a human reads `message`. */
const fail = (status: number, code: string, message: string, extra: Record<string, string> = {}, more: Record<string, unknown> = {}) =>
  json({ error: { code, message }, apiVersion: API_VERSION, ...more }, status, extra);

// HOW TO GET A KEY, IN ONE STEP (lane fix/1121-connector-errors, item 7c/7d).
// Said on the root, beside both 401s and in the document, so a caller who met
// the refusal has the page, the step and both headers in the same answer.
const DATA_API_URL = "https://resumebooster.work/data-api";
const GET_A_KEY = {
  url: DATA_API_URL,
  step: GET_A_KEY_STEP,
  free: { perDay: FREE_KEY_ISSUED.perDay, perMinute: FREE_KEY_ISSUED.perMinute },
  send: ["Authorization: Bearer <key>", "x-api-key: <key>"],
};
const KEY_HELP = { getAKey: GET_A_KEY, keylessSample: KEYLESS_SAMPLE, openapi: OPENAPI_PATH };
const WWW_AUTHENTICATE = { "WWW-Authenticate": 'Bearer realm="resumebooster data API"' };

/**
 * THE KEY, FROM EITHER SLOT (item 7c): the first of the Authorization bearer
 * and x-api-key that is a key (rb_live_); else the bearer as sent, so a
 * publishable key there is still invalid_key; else x-api-key as sent. A caller
 * following Supabase's recipe (Authorization: Bearer <publishable key>) with
 * its own key in x-api-key is served. The connector reads the same rule.
 */
function keyFrom(authorization: string, xApiKey: string): string {
  const bearer = authorization.toLowerCase().startsWith("bearer ") ? authorization.slice(7).trim() : "";
  const header = xApiKey.trim();
  if (bearer.startsWith("rb_live_")) return bearer;
  if (header.startsWith("rb_live_")) return header;
  return bearer || header;
}

/** HEAD is answered as GET with no body (item 7a): same status and headers, metered like the GET. */
function headAsGet(handler: (req: Request) => Promise<Response>): (req: Request) => Promise<Response> {
  return async (req: Request) => {
    if (req.method !== "HEAD") return handler(req);
    const res = await handler(new Request(req.url, { method: "GET", headers: req.headers }));
    return new Response(null, { status: res.status, headers: res.headers });
  };
}

// Whole numbers, numbers and ISO dates from the query string: parsed, or
// refused with the same invalid_value 400 every other parameter gives, never
// dropped. The parsers and the reasons live in ./params.ts (pure, tested).
const asResponse = <T>(v: Parsed<T>, headers: Record<string, string>): T | null | Response =>
  isInvalid(v) ? fail(400, "invalid_value", v.invalid, headers) : v;
const intParam = (p: URLSearchParams, name: string, headers: Record<string, string>) => asResponse(intQ(p, name), headers);
const numParam = (p: URLSearchParams, name: string, headers: Record<string, string>) => asResponse(numQ(p, name), headers);
const isoParam = (p: URLSearchParams, name: string, headers: Record<string, string>) => asResponse(isoQ(p, name), headers);
/** "true" or "false", or unset; anything else is the 400 every engine gives (S8-078). */
const boolParam = (p: URLSearchParams, name: string, headers: Record<string, string>): boolean | null | Response => {
  const raw = p.get(name);
  if (raw === null) return null;
  if (raw === "true") return true;
  if (raw === "false") return false;
  return fail(400, "invalid_value", `${name} must be "true" or "false", got "${raw}".`, headers);
};

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// THROUGH THE COLUMN WRAPPER (./federal-columns.ts, OD16 review): a read of
// job_board_postings that names closes_at, who_may_apply or hiring_paths
// before the table has them is sent again without them and with no federal
// row, so the deploy order of this build and job-board .104's migration
// cannot take /v1 down.
const db = (): SupabaseClient =>
  federalColumnTolerant(createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""));

/** Freshness fence, applied to every listing query. */
const freshCutoff = () => new Date(Date.now() - FRESH_WINDOW_DAYS * 86_400_000).toISOString();

/**
 * A COUNT IS A NICE-TO-HAVE; THE ROWS ARE THE PRODUCT.
 *
 * Measured on production: q=engineer and q=sales made a caller wait 17-22
 * SECONDS and then answered total:null — two statement timeouts served back to
 * back (the estimated count escalating to an exact one over the FTS predicate,
 * then the planned fallback), while the rows themselves were ready in a few.
 * Nobody is helped by a page that arrives four times slower to say it does not
 * know a number.
 *
 * So every count attempt races a deadline. Like the board's own withDeadline
 * this does NOT cancel the statement — the database finishes it unobserved —
 * but the caller gets their page on time and an honest basis instead of a long
 * silence. The value is a count or it is `null`; it is never a guess.
 */
const COUNT_DEADLINE_MS = 3_000;
function raceCount<T>(p: PromiseLike<T>, ms: number): Promise<T | { count: null; error: { message: string } }> {
  return Promise.race([
    Promise.resolve(p).then((r) => r, (e) => ({ count: null, error: { message: String(e?.message ?? e) } })),
    new Promise<{ count: null; error: { message: string } }>((resolve) =>
      setTimeout(() => resolve({ count: null, error: { message: `count exceeded ${ms}ms` } }), ms)
    ),
  ]);
}

Deno.serve(headAsGet(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const url = new URL(req.url);
  // Supabase serves functions at /functions/v1/<name>/<rest>. Strip both so the
  // documented path is what callers actually type. And one trailing slash
  // (item 7a): /v1/companies/ was a 404 while /v1/fit/ was answered.
  const path = oneTrailingSlashOff(url.pathname.replace(/^\/functions\/v1/, "").replace(/^\/public-api/, "") || "/");
  // Read-only, with one exception: a résumé cannot ride a query string, so
  // /v1/fit takes a POST body. Everything else stays GET. Judged on the SAME
  // stripped path the router uses: the first deploy compared the raw pathname,
  // which carries the function prefix in production, so POST /v1/fit was 405
  // and GET /v1/fit fell through to the paid gate (measured 2026-09-03 23:07Z).
  const isFitPost = req.method === "POST" && path.replace(/\/+$/, "") === "/v1/fit";
  if (req.method !== "GET" && !isFitPost) return fail(405, "method_not_allowed", "This API is read-only; use GET (POST is accepted only on /v1/fit).");
  // AND /v1/fit TAKES ONLY A POST, refused before the key is read (S14X-132).
  // The router used to answer a GET with 405 after api_key_check had metered
  // it, so the mistake spent one of the key's 25 free fit calls a day.
  if (meteredEndpoint(path) === FIT_ENDPOINT && req.method !== "POST") {
    return fail(405, "method_not_allowed", "POST a JSON body to /v1/fit — a résumé cannot ride a query string.", { Allow: "POST, OPTIONS" });
  }
  // ROUTE FIRST (item 7a): a path this API does not have is answered 404 for
  // everyone, before any key is read, and is not metered. A keyed call to
  // /v1/nope used to spend a call of the key's quota to learn the path was wrong.
  const route = routeOf(path);
  if (route === null) return fail(404, "no_such_endpoint", `Unknown path ${path}. See /v1 for the endpoint list, or ${OPENAPI_PATH} for the full description.`);

  if (path === "/" || path === "/v1" || path === "/v1/") {
    return json({
      apiVersion: API_VERSION,
      docs: "https://resumebooster.work/data-api",
      // The machine-readable description, with no key (item 7b). Named here
      // in its own field and not in `endpoints`: that list is held, route by
      // route, to llms.txt, llms-full, the /data-api bake and the DataApi page
      // (every-v1-endpoint-is-listed-where-agents-read.test.ts), which this
      // lane does not own. The docs lane moves it into the list when those
      // pages name it.
      openapi: OPENAPI_PATH,
      endpoints: ["/v1/jobs", "/v1/jobs/{id}", APPLICATION_ENDPOINT, "/v1/changes", "/v1/companies", "/v1/stats", "/v1/usage", "POST /v1/fit"],
      auth: "Authorization: Bearer <your key>, or x-api-key: <your key>",
      getAKey: GET_A_KEY,
      keylessSample: KEYLESS_SAMPLE,
      modes: {
        explain: "/v1/jobs?explain=1 — appends a diagnostics block explaining what the query did.",
        rankedEngine: `/v1/jobs?engine=ranked (paid) — the site's full relevance/rescue engine instead of the default title match. On a free key it answers 402 naming the planned Builder API (${BUILDER_URL}).`,
        include: `/v1/jobs?include=description — adds the posting body to every row, and caps that request at ${MAX_LIMIT_WITH_DESCRIPTION} rows a page.`,
        multiValue: "country, category, company_token, work_mode, source, experience_band and employment_type take comma lists (e.g. country=US,GB). An unknown value in a closed set is a 400, never an empty page.",
        // The two descriptions below are what the routes do, written from
        // the code that answers them (fit-allowance.ts; applicationForm).
        fit: FIT_DESCRIPTION,
        applicationForm: V1_APPLICATION_DESCRIPTION,
      },
      // WHAT A FREE KEY INCLUDES, beside what it does not. The per-minute and
      // daily limits are the key's own (api_keys), so they are reported on
      // every response's headers and by /v1/usage rather than typed here.
      tiers: {
        free: {
          limits: "Your key's per-minute and daily limits are in the X-RateLimit-* and X-Quota-* headers of every response, and in /v1/usage.",
          // What api_key_issue (20261004100000, c_quota and c_rate) gives a
          // key minted from the data-api page; a test holds the two equal.
          issuedWith: { perDay: FREE_KEY_ISSUED.perDay, perMinute: FREE_KEY_ISSUED.perMinute },
          fitPerDay: FIT_FREE_DAILY,
          closureHistoryDays: CLOSURES_MAX_DAYS_FREE,
          openedHistoryDays: FRESH_WINDOW_DAYS,
          rankedEngine: false,
        },
        // PLANNED, NOT SOLD (owner decision 2026-10-11): a demand test. No
        // key can be bought at this tier yet, so these are the proposed
        // terms, and every paid-tier refusal points at the card that says so.
        builder: {
          status: "planned",
          proposed: { perDay: BUILDER_PROPOSED.perDay, perMinute: BUILDER_PROPOSED.perMinute, fitPerDay: FIT_PAID_DAILY, closureHistoryDays: CHANGES_MAX_DAYS_PAID, rankedEngine: true },
          note: "Ranked search, fit scoring at volume and 180 days of closure history, for display inside your own product with attribution. No feeds, bulk export or resale; those are the commercial licence. It is not on sale yet; the card says how to tell us you would use it.",
          url: BUILDER_URL,
        },
      },
      // DOCUMENTED WHERE A CONSUMER LOOKS FIRST. A caller who finds this
      // vendor in the board's own source list and not in this API's rows must
      // be able to learn why without filing a bug: it is a licence boundary,
      // not a gap in coverage and not an outage.
      restrictions: {
        excludedSources: [...NO_REDISTRIBUTION_SOURCES],
        reason: NO_REDISTRIBUTION_REASON,
        note: `Rows from these hiring systems are absent from /v1/jobs, /v1/jobs/{id}, ${APPLICATION_ENDPOINT}, /v1/changes and POST /v1/fit. Naming one in ?source=, or asking for the application form of one of their postings, answers HTTP 451 rather than an empty page.`,
      },
      // OD16: how a U.S. federal row is handed on, said once where a consumer
      // looks first. Each body carrying one repeats the credit in
      // meta.attribution with the date we retrieved its rows.
      federal: (() => {
        const { retrievedAt: _at, retrievedAtBasis: _basis, ...credit } = federalCredit(null);
        return {
          ...credit,
          gate: "A U.S. federal announcement is served only once the agency's who-may-apply statement (who_may_apply) is stored, so no caller is handed a job the person may not be eligible to apply for. Until then it is absent from /v1/jobs, opened[] of /v1/changes and POST /v1/fit, /v1/jobs/{id} answers 404 for it, and a ranked page counts it in disclosures.federalWithheld; it opens on resumebooster.work and on USAJOBS meanwhile. Once it closes, its closure is in closed[] of /v1/changes whether or not it was ever served (changes, below).",
          employers: "The hiring agency is the employer, named in company; every federal row shares company_token usajobs, and /v1/companies credits each agency in federalAgencies.",
          // What /v1/changes shows of the federal feed and the opened backlog
          // it cannot (OD16 review): the sentences every change-feed body
          // carries in federalCoverage, said here too.
          changes: FEDERAL_COVERAGE,
        };
      })(),
    });
  }
  // THE API'S OWN DESCRIPTION, WITH NO KEY (item 7b): unmetered, built once
  // per isolate from the router's own constants (openApiDoc, below).
  if (path === OPENAPI_PATH || path === "/openapi.json") return json(openApiDoc());

  const auth = req.headers.get("authorization") ?? "";
  const raw = keyFrom(auth, req.headers.get("x-api-key") ?? "");
  if (!raw) {
    return fail(401, "missing_key", `Send your key as Authorization: Bearer <key> or x-api-key: <key>. ${GET_A_KEY_STEP} (${DATA_API_URL})`, WWW_AUTHENTICATE, KEY_HELP);
  }

  const client = db();
  // ONE METERED NAME PER ROUTE (./endpoint.ts): the application path is its
  // own endpoint, not a posting lookup, and /v1/fit/ is /v1/fit, because the
  // free fit allowance is read back from this row.
  const endpoint = meteredEndpoint(path);

  const { data: dec, error: decErr } = await client
    .rpc("api_key_check", { p_key_hash: await sha256Hex(raw), p_endpoint: endpoint })
    .maybeSingle();

  if (decErr) {
    console.error("[PUBLIC-API] key check failed:", decErr.message?.slice(0, 160));
    return fail(503, "auth_unavailable", "Key verification is temporarily unavailable. Retry shortly.");
  }
  const d = (dec ?? null) as Decision | null;
  if (!d || !d.is_allowed) {
    const reason = d?.deny_reason ?? "unknown_key";
    // Rate headers ride on the refusal too — that is the response a client most
    // needs them on. ONLY THE ONES THE CHECK READ (S14X-275): the daily pair
    // goes out only on a daily refusal, because api_key_check answers
    // quota_used 0 without reading the day bucket on every other denial, and
    // a revoked key was told it had its whole quota left (./refusal-headers.ts).
    const headers: Record<string, string> = refusalHeaders(d);
    if (reason === "rate_limited") return fail(429, "rate_limited", `Over ${d!.rate_limit} requests/minute.`, { ...headers, "Retry-After": "60" });
    // The quota is a UTC day, so the honest back-off is the time to midnight
    // UTC. "3600" told a compliant client to retry hourly for up to 22 hours,
    // each retry refused and counted (L9-18).
    if (reason === "quota_exceeded") return fail(429, "quota_exceeded", `Daily quota of ${d!.quota_limit} requests used; it resets at midnight UTC.`, { ...headers, "Retry-After": String(secondsToMidnightUtc()) });
    // A free key is revoked when a newer one replaced it, when it went unused
    // for 30 days, or when it was issued before keys needed a confirmed
    // mailbox (2026-10-04); in every case the fix is a new key from the page.
    if (reason === "revoked") return fail(403, "key_revoked", "This key has been revoked. Get a new one at https://resumebooster.work/data-api (we email you a link). A key is revoked when a fourth key confirmed for the same mailbox retires it as the least recently used of three, when it goes unused for 30 days, or when it was issued before keys needed a confirmed mailbox (2026-10-04).", headers);
    return fail(401, "invalid_key", `That key is not recognised. ${GET_A_KEY_STEP} (${DATA_API_URL})`, WWW_AUTHENTICATE, KEY_HELP);
  }

  const rateHeaders = {
    "X-RateLimit-Limit": String(d.rate_limit),
    "X-RateLimit-Remaining": String(Math.max(0, d.rate_limit - d.rate_used)),
    "X-Quota-Limit": String(d.quota_limit),
    "X-Quota-Remaining": String(Math.max(0, d.quota_limit - d.quota_used)),
    "X-Api-Version": API_VERSION,
  };

  // CONDITIONAL REQUESTS. The dominant traffic shape for an API like this is a
  // client polling the same query on a timer, and most of those polls return
  // bytes the caller already has. An ETag lets them say so and get a 304.
  //
  // The quota is still spent on a 304, deliberately: authentication, rate and
  // quota accounting all ran before the route did, and the database work that
  // produced the comparison happened. Free 304s would also be an obvious way to
  // poll a paid endpoint for nothing.
  const conditional = async (res: Response): Promise<Response> => {
    if (res.status !== 200) return res;
    const body = await res.text();
    const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(body));
    const etag = `W/"${[...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32)}"`;
    const headersOut = new Headers(res.headers);
    headersOut.set("ETag", etag);
    if ((req.headers.get("if-none-match") ?? "").split(",").map((x) => x.trim()).includes(etag)) {
      return new Response(null, { status: 304, headers: headersOut });
    }
    return new Response(body, { status: 200, headers: headersOut });
  };

  try {
    if (path === "/v1/jobs") return await conditional(await withLongOpen(url, await listJobs(client, url, rateHeaders, d.key_tier)));
    // BEFORE the /v1/jobs/ prefix, or the form route is a posting lookup for
    // the id "<id>/application" and answers 404.
    const applicationSegment = applicationIdSegment(path);
    if (applicationSegment !== null) {
      let jobId: string;
      try {
        jobId = decodeURIComponent(applicationSegment);
      } catch {
        return fail(400, "bad_id", "The posting id is not valid percent-encoding.", rateHeaders);
      }
      return await conditional(await applicationForm(client, url, jobId, rateHeaders));
    }
    if (path.startsWith("/v1/jobs/")) {
      // decodeURIComponent THROWS on malformed percent-encoding, which reached
      // the outer catch and came back as a 500 — telling a machine client to
      // back off and retry a request that can only ever fail. It is a 400.
      let jobId: string;
      try {
        jobId = decodeURIComponent(path.slice("/v1/jobs/".length));
      } catch {
        return fail(400, "bad_id", "The posting id is not valid percent-encoding.", rateHeaders);
      }
      return await conditional(await oneJob(client, jobId, rateHeaders));
    }
    if (path === "/v1/changes") return await conditional(await changes(client, url, rateHeaders, d.key_tier));
    if (path === "/v1/companies") return await conditional(await companies(client, url, rateHeaders));
    if (path === "/v1/stats") return await conditional(await stats(client, rateHeaders));
    // Any other method was refused above, before the key was metered; the
    // method test here is kept as a second line and is not reached.
    if (path === "/v1/fit" || path === "/v1/fit/") {
    if (req.method !== "POST") return fail(405, "method_not_allowed", "POST a JSON body to /v1/fit — a résumé cannot ride a query string.", rateHeaders);
    return await fitResume(req, rateHeaders, d.key_tier, d.api_key_id);
  }
    if (path === "/v1/usage") return await usage(client, d.api_key_id, rateHeaders, d.key_tier);
    return fail(404, "no_such_endpoint", `Unknown path ${path}. See /v1 for the endpoint list.`, rateHeaders);
  } catch (e) {
    console.error("[PUBLIC-API] handler threw:", e instanceof Error ? `${e.name}: ${e.message}` : String(e));
    // Headers on the failure too: a client that just spent quota on a request
    // that threw still needs to know what it has left, and this is the response
    // it is most likely to be looking at.
    return fail(500, "internal_error", "The request could not be completed.", rateHeaders);
  }
}));

/**
 * The router's own constants, passed by value to ./openapi.ts (its header
 * says why they are not imported). The OpenAPI guard builds the document from
 * these same constants read out of this file, and holds the served document
 * equal to it, so a constant that moves moves both.
 */
function routerFacts(): RouterFacts {
  return {
    apiVersion: API_VERSION,
    docsUrl: DATA_API_URL,
    // The index's list as it answers it (the document's own path is added by
    // servedRoutes, beside GET /v1).
    endpoints: ["/v1/jobs", "/v1/jobs/{id}", APPLICATION_ENDPOINT, "/v1/changes", "/v1/companies", "/v1/stats", "/v1/usage", "POST /v1/fit"],
    jobsParams: JOBS_PARAMS,
    changesParams: CHANGES_PARAMS,
    companiesParams: COMPANIES_PARAMS,
    listFilterCaps: Object.fromEntries(LIST_FILTERS.map((f) => [f.param, f.cap])),
    includableFields: INCLUDABLE_FIELDS,
    jobFields: JOB_FIELDS.split(","),
    changesOpenedFields: CHANGES_OPENED_COLUMNS.split(","),
    changesClosedFields: CHANGES_CLOSED_COLUMNS.split(","),
    defaultLimit: DEFAULT_LIMIT,
    maxLimit: MAX_LIMIT,
    maxLimitWithDescription: MAX_LIMIT_WITH_DESCRIPTION,
    maxOffset: MAX_OFFSET,
    companiesDefaultLimit: COMPANIES_DEFAULT_LIMIT,
    freshWindowDays: FRESH_WINDOW_DAYS,
    closuresMaxDaysFree: CLOSURES_MAX_DAYS_FREE,
    changesMaxDaysPaid: CHANGES_MAX_DAYS_PAID,
    freeKeyIssued: FREE_KEY_ISSUED,
    builderProposed: BUILDER_PROPOSED,
    builderUrl: BUILDER_URL,
    withheldSources: NO_REDISTRIBUTION_SOURCES,
    withheldReason: NO_REDISTRIBUTION_REASON,
    exposedHeaders: cors["Access-Control-Expose-Headers"].split(",").map((x) => x.trim()),
    // fitResumeScored's body and bounds, as it reads them.
    fit: { bodyFields: ["resumeText", "q", "limit", "country", "remote"], resumeTextMinChars: 100, resumeTextMaxChars: 50000, limitMax: 20, limitDefault: 20 },
  };
}

let openApiBuilt: unknown = null;
/** The document, built on its first request in this isolate and kept. */
function openApiDoc(): unknown {
  openApiBuilt ??= openApiDocument(routerFacts(), publicApiServer(Deno.env.get("SUPABASE_URL") ?? ""));
  return openApiBuilt;
}


/** Opaque to the caller by construction: base64url of the sort key it encodes.
 *  Opaque so the ordering can change later without breaking anyone who stored
 *  one, and so nobody hand-crafts a cursor into a scan we did not intend. */
function encodeCursor(ep: string, id: string): string {
  return btoa(JSON.stringify({ ep, id })).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function decodeCursor(raw: string): { ep: string; id: string } | null {
  try {
    const b64 = raw.replace(/-/g, "+").replace(/_/g, "/");
    const o = JSON.parse(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4))) as { ep?: unknown; id?: unknown };
    if (typeof o.ep !== "string" || typeof o.id !== "string") return null;
    // A quote would break out of the quoted PostgREST value below. Vendor ids
    // do not contain one; a cursor that does was not issued by us.
    if (/["\\]/.test(o.ep) || /["\\]/.test(o.id)) return null;
    return { ep: o.ep, id: o.id };
  } catch { return null; }
}

/**
 * A TIME CURSOR CARRIES A TIMESTAMP AND A ROW KEY, AND NOTHING ELSE (NB-30).
 *
 * /v1/changes splices ep and id into a PostgREST or() unquoted, so a hand-made
 * cursor whose id held a comma and a parenthesis added a branch of its own to
 * the logic tree; decodeCursor refused only a quote and a backslash. Every
 * time cursor is now held to what this API issues: ep is the ISO timestamp a
 * timestamptz column serialises to, and the id is an event number (`digits`)
 * or a posting id with none of the characters PostgREST reads as structure.
 */
const CURSOR_INSTANT = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}(:?\d{2})?)$/;
function decodeTimeCursor(raw: string, id: "digits" | "posting"): { ep: string; id: string } | null {
  const c = decodeCursor(raw);
  if (!c || !CURSOR_INSTANT.test(c.ep)) return null;
  // Postgres may spell the offset "+00"; Date.parse wants "+00:00".
  if (!Number.isFinite(Date.parse(c.ep.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00")))) return null;
  if (id === "digits" ? !/^\d{1,19}$/.test(c.id) : !/^[^,()"\\\s]{1,300}$/.test(c.id)) return null;
  return c;
}


/**
 * A MISSPELLED FILTER MUST NOT READ AS A VALID ANSWER.
 *
 * Every parameter was fetched by literal name and the parameter SET was never
 * inspected, so `?county=US`, or `workmode` for `work_mode`, or anything from a
 * future version, vanished silently — and the response was a normal 200 with a
 * normal `total`, describing the whole corpus while the caller believed it was
 * filtered. That is the failure mode that produces a month of confidently wrong
 * downstream numbers before anyone notices, and it is invisible from the
 * response.
 *
 * An API two days old can still afford to be strict, and being strict now is
 * what makes adding parameters later safe.
 */
function rejectUnknownParams(
  url: URL,
  allowed: readonly string[],
  headers: Record<string, string>,
): Response | null {
  for (const k of url.searchParams.keys()) {
    if (!allowed.includes(k)) {
      return fail(400, "unknown_parameter",
        `Unknown parameter "${k}". This endpoint accepts: ${[...allowed].sort().join(", ")}.`,
        headers);
    }
  }
  return null;
}

const JOBS_PARAMS = [
  "limit", "offset", "cursor", "q", "company_token", "source", "category", "country",
  "work_mode", "experience_band", "department", "remote",
  "salary_min", "salary_max", "include_unstated_pay", "posted_after", "posted_before",
  // exclude_agencies=true hides postings whose board is a tagged staffing
  // agency (see the agency field). OPT-IN narrowing; agencies serve by default
  // under the 2026-08-31 charter.
  "exclude_agencies",
  // explain=1 appends a `diagnostics` block describing what this endpoint did —
  // which filters bound, the fences, the count basis, the paging mode — so an
  // integrator can see WHY a query returned what it did without guessing.
  "explain",
  // PARITY WITH THE MCP SERVER, 2026-09-02. agent-mcp's search_jobs had
  // accepted these for months while /v1 rejected them outright, so an AI agent
  // could filter by city and a developer's own code could not — the same board,
  // the same capability, two different doors. Every mapping below is copied
  // from agent-mcp's searchBody rather than re-derived, so the two surfaces
  // cannot answer the same request differently.
  "location", "employment_type", "max_years", "has_stated_pay", "pay_basis",
  "max_age_days", "agent_ready_only", "sort",
  // engine=ranked (paid) routes the query through the site's full ranked engine
  // — relevance ranking, alias/typo rescue, honest disclosures — instead of
  // /v1's default title/company websearch. Opt-in, because it is the heavier
  // path; the default stays cheap and flat-latency for high-volume callers.
  "engine",
  // include_long_open=true (job-board .112): a separate longOpen block of the
  // named employers' roles dated 31-90 days ago; data keeps the 30-day window.
  "include_long_open",
  // include=description adds the posting body to every row on this route and
  // drops the page-size cap to MAX_LIMIT_WITH_DESCRIPTION for that request.
  // A comma list, so a later opt-in field costs no new parameter.
  "include",
] as const;
// include_suspect=true adds the closure batches the collector doubted (see
// changes()); "false" or absent leaves them out.
const CHANGES_PARAMS = ["since", "limit", "opened_cursor", "closed_cursor", "include_suspect"] as const;
const COMPANIES_PARAMS = ["limit", "q", "cursor"] as const;
/** The columns /v1/changes reads for opened[] and closed[]; the OpenAPI document is built from the same two. */
const CHANGES_OPENED_COLUMNS = "id,source,company_token,company,title,location,country,category,posted_at,first_seen,apply_url,closes_at,who_may_apply,hiring_paths";
const CHANGES_CLOSED_COLUMNS = "event_id,posting_id,source,company_token,company,title,category,first_seen,posted_at,closed_at,superseded,absence_basis,suspect,batch_live_before";
/** The page /v1/companies gives when none is asked for. */
const COMPANIES_DEFAULT_LIMIT = 100;

/**
 * Call the job-board function's ranked `list` — the SAME engine the site and
 * the MCP use. The anon key is the right credential: this is the public serving
 * path, and /v1 must hold no more search power than the site does.
 */
async function board(body: Record<string, unknown>, signal?: AbortSignal): Promise<Record<string, unknown>> {
  const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const sent = JSON.stringify(body);
  const send = async (region: Record<string, string>) => fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/job-board`, {
    method: "POST",
    // caller=api on BOTH proxied routes — /v1/jobs?engine=ranked and POST
    // /v1/fit both come through here — so a customer's query is countable as
    // API demand and subtractable from the site's.
    headers: {
      "Content-Type": "application/json", Authorization: `Bearer ${anon}`, apikey: anon, ...searchCallerHeader("api"),
      ...(await boardReaderHeader(Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "")),
      // Beside the database (b2), the connector's rule: one more read without it when the gateway answered.
      ...region,
    },
    body: sent,
    // A refill read (./board-page-fill.ts) is abandoned at its deadline.
    ...(signal ? { signal } : {}),
  });
  const res = await pinnedRead(boardRegionHeader(Deno.env.get("BOARD_REGION")), send, () => !!signal?.aborted);
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(String((out as { error?: string }).error ?? `board ${res.status}`));
  return out as Record<string, unknown>;
}

/**
 * THE GATE A PROXIED PAGE IS FILLED THROUGH (lane fix/1121-connector-errors,
 * item 1): the withheld hiring systems, then the federal gate, counted by
 * reason and never handed on. engine=ranked and POST /v1/fit refill through it.
 */
async function proxiedPageGate(rows: Array<Record<string, unknown>>): Promise<{ kept: Array<Record<string, unknown>>; dropped: DroppedCounts }> {
  const bySource: Record<string, number> = {};
  for (const j of rows) {
    if (!isNoRedistributionSource(j.source)) continue;
    const v = String(j.source ?? "").trim().toLowerCase();
    bySource[v] = (bySource[v] ?? 0) + 1;
  }
  // The rows of one board read, as the board answered them. Every proxied row
  // list in this file is read in this one shape, inside withoutNoRedistribution
  // (a-feed-we-may-only-display-must-not-leave-by-the-api.test.ts holds each
  // such site to it), and this gate is now the only one: engine=ranked and
  // POST /v1/fit serve no row that did not pass it.
  const r: Record<string, unknown> = { jobs: rows };
  const { rows: kept, withheldFederal } = await gateProxiedFederal(db(), withoutNoRedistribution(
    (Array.isArray(r.jobs) ? r.jobs : []) as Array<Record<string, unknown>>,
  ));
  return { kept, dropped: { bySource, federalUnlabelled: withheldFederal } };
}

/** True when the board says it left the withheld source out of its answer (it echoes excludedSources once it reads the key; a2). */
const boardLeftOut = (r: Record<string, unknown>): boolean =>
  Array.isArray(r.excludedSources) && NO_REDISTRIBUTION_SOURCES.every((s) => (r.excludedSources as unknown[]).includes(s));

/** A proxied page filled to its limit when the board has the rows within two more reads (no count read: /v1's total.note already says withheld rows are counted). */
const fillProxiedPage = (body: Record<string, unknown>, first: Record<string, unknown>, startedAt: number, limit: number, offset: number): Promise<FillResult> =>
  fillPage({ read: board, gate: proxiedPageGate, body, first, startedAt, limit, offset, deepestOffset: MAX_OFFSET });

/** A limit above the route's cap, said (item 4): {requested, applied, reason}, or null when the ask was within it. */
const limitCappedOf = (asked: number | null, applied: number, cap: number): Record<string, unknown> | null =>
  asked !== null && asked > cap ? { requested: asked, applied, reason: "max_limit" } : null;

/**
 * HOW FRESH THE DATA IS, ON EVERY SEARCH (item 9): the stats rollup's
 * freshness row (the one /v1/stats reads), one primary-key read per isolate
 * per five minutes, and waited for at most 250 ms past the page.
 */
const feedFreshness = freshnessCache(async () => {
  const { data, error } = await db().from("job_board_stats_rollup").select("v, computed_at").eq("k", "freshness").maybeSingle();
  if (error) throw new Error(String(error.message ?? "freshness unreadable"));
  return (data ?? null) as { v: unknown; computed_at?: unknown } | null;
});

/**
 * engine=ranked: the site's full relevance/rescue engine, translated into the
 * /v1 envelope. Offset-paged (the ranked engine does not keyset), so `cursor`
 * and `posted_before` — which this engine has no equivalent for — are refused
 * rather than silently dropped. Every honesty disclosure the board emits is
 * passed through, so the ranked API is exactly as candid as the site.
 */
async function listJobsRanked(url: URL, headers: Record<string, string>, lists: Record<string, string[]>, countryRead: Record<string, unknown> | null = null) {
  const p = url.searchParams;
  if ((p.get("cursor") ?? "").trim()) {
    return fail(400, "unsupported_param", "engine=ranked pages by offset, not cursor. Use ?offset= and follow page.nextOffset.", headers);
  }
  if (p.get("posted_before")) {
    return fail(400, "unsupported_param", "engine=ranked has no posted_before filter. Use posted_after and/or default-engine keyset paging.", headers);
  }
  // REFUSED, NOT QUIETLY DROPPED. This path proxies job-board's list, whose row
  // shape carries no description at all — toV1 below has no such field — so
  // honouring the parameter would mean returning rows WITHOUT the field the
  // caller accepted a page-size cap to get, under a 200.
  if ((p.get("include") ?? "").toLowerCase().split(",").map((x) => x.trim()).includes("description")) {
    return fail(400, "unsupported_param",
      "include=description needs the default engine — the ranked engine's rows carry no description. Drop engine=ranked, or fetch the posting at /v1/jobs/{id}, which always includes it.",
      headers);
  }
  const limitAsked = intParam(p, "limit", headers);
  if (limitAsked instanceof Response) return limitAsked;
  const offsetAsked = intParam(p, "offset", headers);
  if (offsetAsked instanceof Response) return offsetAsked;
  const limit = Math.min(Math.max(limitAsked || DEFAULT_LIMIT, 1), MAX_LIMIT);
  const offset = Math.max(offsetAsked ?? 0, 0);
  if (offset > MAX_OFFSET) {
    return fail(400, "offset_too_deep", `offset cannot exceed ${MAX_OFFSET}.`, headers);
  }
  const salaryMinP = numParam(p, "salary_min", headers);
  if (salaryMinP instanceof Response) return salaryMinP;
  const salaryMaxP = numParam(p, "salary_max", headers);
  if (salaryMaxP instanceof Response) return salaryMaxP;
  const salaryMin = salaryMinP ?? NaN;
  const salaryMax = salaryMaxP ?? NaN;
  const postedAfterIso = isoParam(p, "posted_after", headers);
  if (postedAfterIso instanceof Response) return postedAfterIso;
  // The board binds both to integer parameters; a fraction was a 500 or a
  // silent fall-back from ranked to recency (2.26).
  const maxYearsInt = intParam(p, "max_years", headers);
  if (maxYearsInt instanceof Response) return maxYearsInt;
  if (maxYearsInt !== null && maxYearsInt < 0) {
    return fail(400, "invalid_value", `max_years must be a whole number of years >= 0, got "${p.get("max_years")}".`, headers);
  }
  const maxAgeInt = intParam(p, "max_age_days", headers);
  if (maxAgeInt instanceof Response) return maxAgeInt;
  if (maxAgeInt !== null && maxAgeInt <= 0) {
    return fail(400, "invalid_value", `max_age_days must be a positive whole number of days, got "${p.get("max_age_days")}".`, headers);
  }
  // STRICT BOOLEANS ON THIS ENGINE TOO (S8-078). Only the literal "true" was
  // mapped, so remote=false and remote=1 returned the unfiltered set under a
  // 200 while the default engine bound or refused them. The board has no
  // "not remote" predicate, so remote=false is refused here and named.
  const remoteP = boolParam(p, "remote", headers);
  if (remoteP instanceof Response) return remoteP;
  if (remoteP === false) {
    return fail(400, "unsupported_param", "engine=ranked cannot bind remote=false (the board filters for remote, not against it). Use the default engine, which binds both values.", headers);
  }
  const statedPayP = boolParam(p, "has_stated_pay", headers);
  if (statedPayP instanceof Response) return statedPayP;
  const agentReadyP = boolParam(p, "agent_ready_only", headers);
  if (agentReadyP instanceof Response) return agentReadyP;
  // agent_ready_only is the vendor list since job-board .101, which reads no
  // such flag (S13-118). Beside source it narrows both ways, as the default
  // engine's two .in() do: a source outside the list leaves no row to ask for.
  const sources = agentReadyP === true
    ? (lists.source.length ? lists.source : [...SENDABLE_VENDORS]).filter((s) => SENDABLE_VENDORS.includes(s))
    : lists.source;
  const noRowCanMatch = agentReadyP === true && sources.length === 0;
  // snake_case /v1 params -> camelCase board body. Names differ where the board
  // and the public API named the same predicate differently (company_token ->
  // companies, source -> vendor, experience_band -> experience).
  const body: Record<string, unknown> = {
    action: "list", limit, offset, includeFacets: false,
    // The withheld source, asked to be left out (lane fix/1122-connector-r2,
    // a2): the board ignores the key until it reads it, and the rows are
    // still dropped after the read either way.
    excludeSources: [...NO_REDISTRIBUTION_SOURCES],
    // EVERY POSTING, NOT ONE CARD PER TITLE (S8-029). The board folds an
    // employer's same-title postings into one card for people and advances
    // nextOffset past the siblings; /v1 rows carry no postingCount or
    // otherLocations, so up to 96% of a multi-site page's postings were never
    // delivered and nothing said they existed.
    groupSimilar: false,
    ...(p.get("q") ? { q: p.get("q") } : {}),
    // The six closed-set filters arrive already split, deduped, case-folded and
    // checked against the board's own domains, so both engines refuse the same
    // junk in the same words. Comma-joined back for the five the board splits
    // itself — its normaliser is the authority on each, and re-joining is how
    // this path keeps holding no opinion of its own.
    ...(lists.country.length ? { country: lists.country.join(",") } : {}),
    ...(lists.category.length ? { category: lists.category.join(",") } : {}),
    // AN ARRAY, AND THIS WAS A SILENT BUG. normalizeFilters reads companies as
    // `Array.isArray(body.companies) ? body.companies : []` and reports nothing
    // when it is not an array — so `?engine=ranked&company_token=acme` sent a
    // STRING, bound no employer predicate, and returned the whole board under
    // an empty ignoredFilters. The one filter shape on this path that the
    // board's own honesty channel could not catch.
    ...(lists.company_token.length ? { companies: lists.company_token } : {}),
    ...(lists.work_mode.length ? { workMode: lists.work_mode.join(",") } : {}),
    ...(lists.experience_band.length ? { experience: lists.experience_band.join(",") } : {}),
    ...(p.get("department") ? { department: p.get("department") } : {}),
    ...(sources.length ? { vendor: sources.join(",") } : {}),
    ...(remoteP === true ? { remote: true } : {}),
    ...(Number.isFinite(salaryMin) && salaryMin > 0 ? { salaryFloor: salaryMin } : {}),
    ...(Number.isFinite(salaryMax) && salaryMax > 0 ? { salaryCeiling: salaryMax } : {}),
    ...(p.get("include_unstated_pay") === "true" ? { includeUnstatedPay: true } : {}),
    ...(postedAfterIso ? { postedAfter: postedAfterIso } : {}),
    // The board treats this as a strict boolean and NAMES a non-boolean in
    // ignoredFilters, so the honest mapping is literal "true" or nothing —
    // any other value stays out of the body and the fence below refuses it.
    ...(p.get("exclude_agencies") === "true" ? { excludeAgencies: true } : {}),
    // The eight parity params. This path PROXIES the board, so it inherits the
    // board's own semantics for each — including location alias expansion
    // ("bay area" -> San Francisco|Oakland|San Jose) which is why location is
    // available here and refused on the default engine below.
    ...(p.get("location") ? { location: p.get("location") } : {}),
    ...(lists.employment_type.length ? { employmentType: lists.employment_type.join(",") } : {}),
    ...(maxYearsInt !== null ? { maxYears: maxYearsInt } : {}),
    ...(statedPayP === true ? { hasStatedPay: true } : {}),
    ...(p.get("pay_basis") ? { payBasis: p.get("pay_basis") } : {}),
    ...(maxAgeInt !== null ? { maxAgeDays: maxAgeInt } : {}),
    ...(p.get("sort") === "newest" || p.get("sort") === "salary" ? { sort: p.get("sort") } : {}),
  };
  const exclRaw = p.get("exclude_agencies");
  if (exclRaw !== null && exclRaw !== "true" && exclRaw !== "false") {
    return fail(400, "invalid_value", `exclude_agencies must be "true" or "false", got "${exclRaw}".`, headers);
  }

  const freshP = feedFreshness.get();
  const startedAt = Date.now();
  let r: Record<string, unknown>;
  try {
    r = noRowCanMatch ? { jobs: [], total: 0, hasMore: false } : await board(body);
  } catch (e) {
    console.error("[PUBLIC-API] ranked engine call failed:", String((e as Error)?.message ?? e).slice(0, 160));
    return fail(502, "ranked_unavailable", "The ranked engine did not respond. Retry, or drop engine=ranked to use the default.", headers);
  }
  // THE BOARD HAS NO VENDOR-EXCLUSION FILTER, ONLY A VENDOR-INCLUSION ONE, so
  // this path cannot push the restriction down into the query the way the
  // default engine does -- it drops the rows on the way back out instead. The
  // `total` beside them is the board's own and still counts what it counted;
  // `returned` is what a caller actually received, and the disclosure below
  // says which sources were withheld, so the two cannot be silently subtracted
  // from each other.
  // AND THE FEDERAL GATE (OD16): the board's rows do not carry the
  // who-may-apply statement, so it is read for the page's federal ids and an
  // unlabelled federal row is dropped like a withheld one, counted in
  // disclosures.federalWithheld.
  // A PAGE THE GATE THINNED IS REFILLED (item 1): at most two more reads at
  // the board's nextOffset, each for exactly the rows still missing, so a
  // limit of 10 answers 10 servable rows whenever the board has them.
  const fill = await fillProxiedPage(body, r, startedAt, limit, offset);
  const jobs = fill.rows;
  const withheldFederal = fill.dropped.federalUnlabelled;
  const last = fill.last;
  const toV1 = (j: Record<string, unknown>) => v1Row({
    id: j.id, source: j.source, company_token: j.token, company: j.company,
    title: j.title, location: j.location, country: j.country, remote: j.remote,
    work_mode: j.workMode ?? null, department: j.department ?? null, category: j.category ?? null,
    posted_at: j.postedAt ?? null,
    // The ranked engine does not carry first_seen; null rather than a guess.
    // When the board last read the employer's feed is the board's
    // recheckedAt, never its lastSeen, which is the insert time (S12-121).
    // A federal row's first_seen is the one the gate read beside the page,
    // and v1Row moves it to federal.on_board_since (never an age).
    first_seen: isFederal(j.source) ? (j.first_seen ?? null) : null,
    last_verified_at: typeof j.recheckedAt === "string" ? j.recheckedAt : null,
    last_seen: typeof j.recheckedAt === "string" ? j.recheckedAt : null,
    apply_url: j.applyUrl, salary: j.salary ?? null,
    salary_min_annual: j.salaryMinAnnual ?? null, salary_max_annual: j.salaryMaxAnnual ?? null,
    salary_period: j.salaryPeriod ?? null, salary_currency: j.salaryCurrency ?? null,
    experience_band: j.experienceBand ?? null, min_years: j.minYears ?? null,
    // The ranked engine omits the flag on rows its RPC shape predates (the
    // board's own honesty rule); null here means "not stated by this path",
    // never "not an agency".
    agency: typeof j.agency === "boolean" ? j.agency : null,
    // "title", "employer" or "description": which tier matched the row
    // (S8-077; employer, the board's third label, passes through, item 14).
    // null when the board's path did not say, which is never a claim that the
    // title did not match.
    match_scope: j.matchScope === "title" || j.matchScope === "employer" || j.matchScope === "description" ? j.matchScope : null,
    // OD16: read beside the page by the federal gate (the board carries no
    // statement); null off the federal feed, and v1Row shapes a federal row.
    closes_at: j.closes_at ?? null, who_may_apply: j.who_may_apply ?? null, hiring_paths: j.hiring_paths ?? null,
  });
  const total = typeof r.total === "number" ? r.total : null;
  // total.value is the TITLE-match count; the description tier's matches are
  // `related` (S8-077). Reporting value alone hid ~95% of a q=kubernetes walk.
  const related = typeof r.relatedTotal === "number" ? r.relatedTotal : null;
  const disc: Record<string, unknown> = {};
  // With what the board did to an employer scope (S12-040): an employer it
  // does not carry, a name it resolved, refused or did not look up. Each was
  // dropped, so an uncarried company_token read as total 0.
  for (const k of [
    "ignoredFilters", "excludedTerms", "intentFilters", "aliases", "didYouMean", "searchRoute", "coverage", "salaryStatedOnly", "agenciesExcluded",
    "unknownCompanies", "companiesResolved", "companiesUnresolved", "companiesNotLookedUp",
  ]) {
    if (r[k] !== undefined && r[k] !== null) disc[k] = r[k];
  }
  // The ranked search failed and the board answered with its fallback: said
  // as a flag, never the board's internal error text.
  if (r.rankedFellBack) disc.rankedFellBack = true;
  // Federal rows the gate held back on this page (no who-may-apply statement
  // stored yet), named beside the withheld systems.
  if (withheldFederal > 0) {
    disc.federalWithheld = { count: withheldFederal, reason: FEDERAL_UNLABELLED_NOTE };
  }
  const capped = limitCappedOf(limitAsked, limit, MAX_LIMIT);
  if (capped) disc.limitCapped = capped;
  if (countryRead) disc.countryRead = countryRead;
  const rows = jobs.map(toV1);
  const fresh = await freshnessWithin(freshP);
  return json({
    apiVersion: API_VERSION,
    engine: "ranked",
    ...federalMeta(rows),
    data: rows,
    page: {
      limit,
      maxLimit: MAX_LIMIT,
      offset,
      returned: rows.length,
      nextCursor: null,
      // A page cut to its limit points past its last kept row (a9).
      nextOffset: fill.cutNextOffset !== undefined
        ? (fill.cutNextOffset <= MAX_OFFSET ? fill.cutNextOffset : null)
        : last.hasMore === true && typeof last.nextOffset === "number" && (last.nextOffset as number) <= MAX_OFFSET ? last.nextOffset : null,
      // How many more board reads filled this page, and why it is short when
      // it is (refill_limit, deepest_offset, time_budget, board_moved, ...).
      refillReads: fill.refillReads,
      ...(fill.pageShortBecause ? { pageShortBecause: fill.pageShortBecause } : {}),
    },
    total: {
      value: r.countUnavailable === true ? null : total,
      related,
      ...(r.relatedCapped === true ? { relatedCapped: true } : {}),
      ...(typeof r.totalAtLeast === "number" ? { atLeast: r.totalAtLeast } : {}),
      basis: r.countUnavailable === true ? "unavailable" : (r.countCapped === true ? "capped" : "ranked"),
      ...(typeof r.titleTotal === "number" ? { titleTotal: r.titleTotal } : {}),
      ...(typeof r.employerTotal === "number" ? { employerTotal: r.employerTotal } : {}),
      note: "value counts postings whose title, employer name or department matched; related counts the further postings matched in the description only (null when the board did not count them). When the board splits value, titleTotal and employerTotal say how many matched in the title and how many in the employer's name or department. A row's match_scope says where it matched, and is null when the board does not say. " +
        (boardLeftOut(r)
          ? "Federal announcements whose who-may-apply statement is not stored yet are counted here and not returned."
          : "Postings from the withheld hiring systems, and federal announcements whose who-may-apply statement is not stored yet, are counted here and not returned."),
    },
    coverage: {
      freshnessWindowDays: FRESH_WINDOW_DAYS,
      note: COVERAGE_NOTE,
      ...(fresh ? { feedFreshness: fresh } : {}),
    },
    // The board's own honesty, verbatim — filters it could not honour, words it
    // read as filters, spelling suggestions, the route it took — plus OUR
    // narrowing, named the same way, because a disclosure block that lists
    // every restriction but ours is the one place a reader would not look.
    disclosures: { ...disc, excludedSources: { sources: [...NO_REDISTRIBUTION_SOURCES], reason: NO_REDISTRIBUTION_REASON } },
  }, 200, headers);
}

/**
 * OLDER ROLES STILL OPEN, ONLY WHEN ASKED (job-board .112, lane longopen-1219).
 * include_long_open=true adds `longOpen` beside a 200 page: the named
 * employers' roles dated 31-90 days ago by the employer, still listed by its
 * own board when last read (job-board's long-open action, their own table).
 * Never mixed into data, which keeps the 30-day window; without a
 * company_token the block is empty and says why.
 */
async function withLongOpen(url: URL, res: Response): Promise<Response> {
  if (res.status !== 200 || (url.searchParams.get("include_long_open") ?? "").toLowerCase() !== "true") return res;
  const tokens = [...new Set((url.searchParams.get("company_token") ?? "").split(",").map((x) => x.trim()).filter(Boolean))].slice(0, 5);
  const page = await res.json() as Record<string, unknown>;
  let longOpen: Record<string, unknown> = {
    window: "dated 31-90 days ago by the employer", rows: [],
    note: "include_long_open reads named employers' older roles: send company_token (1 to 5).",
  };
  if (tokens.length) {
    try {
      const out = await board({ action: "long-open", tokens, limit: 200 });
      const desc = (url.searchParams.get("include") ?? "").toLowerCase().split(",").map((x) => x.trim()).includes("description");
      longOpen = {
        window: "dated 31-90 days ago by the employer", basis: out.basis, checkedAt: out.checkedAt ?? {},
        rows: withoutNoRedistribution((Array.isArray(out.rows) ? out.rows : []) as Array<Record<string, unknown>>).map((r) => ({
          id: r.id, source: r.source, company_token: r.token, company: r.company, title: r.title, location: r.location,
          country: r.country, work_mode: r.workMode, employment_type: r.employmentType, department: r.department,
          posted_at: r.postedAt, age_days: r.ageDays, apply_url: r.applyUrl, salary: r.salary, agency: r.agency,
          ...(desc ? { description: r.description } : {}), last_verified_at: r.checkedAt, older_role: true,
        })),
      };
    } catch (e) {
      longOpen = { window: "dated 31-90 days ago by the employer", rows: [], unavailable: true, note: String((e as Error)?.message ?? e).slice(0, 120) };
    }
  }
  const headers = new Headers([...res.headers].filter(([k]) => k.toLowerCase() !== "content-length"));
  return new Response(JSON.stringify({ ...page, longOpen }), { status: 200, headers });
}

async function listJobs(client: SupabaseClient, url: URL, headers: Record<string, string>, tier: string | null = null) {
  const bad = rejectUnknownParams(url, JOBS_PARAMS, headers);
  if (bad) return bad;
  const p = url.searchParams;

  // ── ?include= ───────────────────────────────────────────────────────────
  // A comma list, validated per member against INCLUDABLE_FIELDS with the same
  // strictness rejectUnknownParams applies to parameter names: a caller who
  // typed `include=descriptions` must not receive a normal 200 whose rows
  // silently lack the field they asked for and then build a pipeline on it.
  const includeFields = [...new Set(
    (p.get("include") ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean),
  )];
  const unknownIncludes = includeFields.filter((f) => !(INCLUDABLE_FIELDS as readonly string[]).includes(f));
  if (unknownIncludes.length) {
    return fail(400, "unsupported_param",
      `include accepts: ${INCLUDABLE_FIELDS.join(", ")}. Unknown: ${unknownIncludes.map((x) => `"${x}"`).join(", ")}.`,
      headers);
  }
  const wantDescription = includeFields.includes("description");

  // ── THE SIX CLOSED-SET FILTERS, parsed ONCE for BOTH engines ────────────
  //
  // Before the engine dispatch on purpose: `source=bogus` has to be refused in
  // the same words whichever engine answers, and the ranked path's employer
  // filter needs the parsed array (see listJobsRanked). Every member is
  // case-folded the way the board folds it — {workMode:"Remote"} once served
  // the entire unfiltered board to API callers, and a capital letter must not
  // be the difference between a filter and no filter here either.
  //
  // AN UNKNOWN MEMBER OF A CLOSED DOMAIN IS REFUSED. `source=greenhosue` bound
  // `source=eq.greenhosue`, matched nothing, and came back 200 with an empty
  // page and a total of zero — a statement about the market in answer to a
  // typo. There are twenty vendors, eighteen categories, three work modes and
  // four bands: a value outside those sets is never a question the board can
  // answer, so it is named back with the set that would have worked.
  //
  // company_token is deliberately NOT domain-checked: there are ~23,400 of
  // them, a caller can legitimately ask about an employer the board does not
  // carry, and an empty page IS the true answer to that. Same split the board
  // makes between `vendor` and `companies`.
  const lists: Record<string, string[]> = {};
  // Each country entry that was not already its code, and the code it bound.
  let countryRead: Record<string, unknown> | null = null;
  for (const f of LIST_FILTERS) {
    const raw = p.get(f.param);
    // An empty value is "not set", exactly as it was when this bound `if (v)`.
    const asked = [...new Set(
      (raw ?? "").split(",")
        .map((x) => x.trim())
        .filter(Boolean)
        .map((x) => (f.fold === "upper" ? x.toUpperCase() : f.fold === "lower" ? x.toLowerCase() : x))
        // UK IS GB (L8-10, the /v1 half). "UK" is two letters, so it passed
        // the shape test below, bound country=UK — a code no posting carries —
        // and came back 200 with an empty page: a statement about the British
        // market in answer to the most common spelling of it.
        .map((x) => (f.param === "country" && x === "UK" ? "GB" : x)),
    )];
    if (asked.length > f.cap) {
      // A country list longer than the cap in comma pieces is judged by the
      // countries it names when its entries read as countries (a7): a name can
      // hold a comma ("Korea, Republic of"), six spellings of one country are
      // one, and countryArg below caps the countries read (the same five as
      // f.cap). Otherwise the cap on pieces stands.
      const c = f.param === "country" ? countryArg(raw ?? "") : null;
      if (!c || (c.errors.length > 0 && c.codes.length <= f.cap)) {
        return fail(400, "invalid_value",
          `${f.param} accepts at most ${f.cap} comma-separated values, got ${asked.length}. This is the same cap the board applies.`,
          headers);
      }
    }
    if (f.domain) {
      const unknown = asked.filter((x) => !(f.domain as readonly string[]).includes(x));
      if (unknown.length) {
        return fail(400, "unsupported_param",
          `${f.param} accepts: ${[...f.domain].join(", ")}. Unknown: ${unknown.map((x) => `"${x}"`).join(", ")}.`,
          headers);
      }
    }
    // ASKED FOR BY NAME, AND REFUSED BY NAME. A vendor the board carries but
    // this API may not republish is a KNOWN member of the domain above, so it
    // passes the unknown-value check and would otherwise bind a filter that
    // can only ever match rows the query below has already excluded -- an
    // empty 200 saying "no such jobs" instead of "we may not sell you these".
    // 451 is the status whose whole meaning is a legal restriction, and the
    // code and message both name the reason.
    // AND THROUGH THE OTHER DOOR, WHICH IS NOT DOMAIN-CHECKED: ?company_token=
    // is deliberately left open because ~23,400 tokens cannot be a closed set,
    // so a withheld vendor's code given as a token, and a withheld employer's
    // own token, are refused here too; every other unknown token still answers
    // an honest empty page. (The federal feed's one token, usajobs, is the
    // vendor code itself; since OD16 it is answered, not refused.)
    if (f.param === "source" || f.param === "company_token") {
      // A SmartRecruiters employer has its own token, so the withheld set is
      // read too: an empty 200 for it would say the employer is not hiring.
      const withheld = f.param === "company_token" && asked.length ? await withheldCompanyTokens(client) : null;
      const barred = asked.filter((x) => isNoRedistributionSource(x) || (withheld?.has(x) ?? false));
      if (barred.length) {
        return fail(451, "source_not_redistributable",
          `${barred.map((x) => `"${x}"`).join(", ")} cannot be served by this API. ${NO_REDISTRIBUTION_REASON} Drop it from ?${f.param}= and the rest of your query is answered normally.`,
          headers);
      }
    }
    // ISO-3166-1 alpha-2 is what the board stores, the same list
    // normalizeFilters validates against, and only a code in it is ever
    // bound: binding a literal the board does not store (the raw "USA") would
    // answer an empty page to a request that was merely spelt another way.
    // NOR IS EU (NB-27): a shape test let any two letters through, so
    // country=EU bound a filter no posting can match and answered an empty 200
    // about a market. A COUNTRY BY NAME, FROM ONE FIXED TABLE (lane
    // fix/1121-connector-errors, item 3; ./country-names.ts, the connector's
    // own copy): Ireland, IRL and Eire bind IE, USA binds US, and each is said
    // back in disclosures.countryRead. A name with two readings (Georgia), a
    // region (EU) or no reading (ZZ) keeps the 400, naming the entry and the
    // readings. The code set is job-board's ISO_ALPHA2, held equal by a test,
    // so the two surfaces take one list.
    if (f.param === "country") {
      const c = countryArg(raw ?? "");
      if (c.errors.length) return fail(400, "invalid_value", `${c.errors.join(" ")} ${COUNTRY_FIX}`, headers);
      lists.country = c.codes;
      if (Object.keys(c.read).length || c.notes.length) countryRead = { read: c.read, ...(c.notes.length ? { notes: c.notes } : {}) };
      continue;
    }
    lists[f.param] = asked;
  }

  // OPT-IN RANKED ENGINE, paid only. The default engine below is untouched.
  const engine = (p.get("engine") ?? "").trim().toLowerCase();
  if (engine && engine !== "simple" && engine !== "ranked") {
    return fail(400, "invalid_value", `engine must be "simple" (default) or "ranked", got "${engine}".`, headers);
  }
  if (engine === "ranked") {
    const paid = isPaidKeyTier(tier);
    if (!paid) {
      return fail(402, "upgrade_required", `engine=ranked is a paid feature — the site's full relevance/rescue engine. The default engine stays available on your key. Ranked search is part of the planned Builder API, which is not on sale yet: ${BUILDER_URL}`, headers);
    }
    return await listJobsRanked(url, headers, lists, countryRead);
  }
  // THE CAP MOVES WITH THE PAYLOAD, and the move is SAID. Clamping silently is
  // what makes a caller who asked for 100 rows conclude the board only had 25.
  const limitAsked = intParam(p, "limit", headers);
  if (limitAsked instanceof Response) return limitAsked;
  const offsetAsked = intParam(p, "offset", headers);
  if (offsetAsked instanceof Response) return offsetAsked;
  const askedLimit = limitAsked || DEFAULT_LIMIT;
  const maxLimit = wantDescription ? MAX_LIMIT_WITH_DESCRIPTION : MAX_LIMIT;
  const limit = Math.min(Math.max(askedLimit, 1), maxLimit);
  const limitCappedByInclude = wantDescription && askedLimit > MAX_LIMIT_WITH_DESCRIPTION;
  const offset = Math.max(offsetAsked ?? 0, 0);
  const cursorRaw = (p.get("cursor") ?? "").trim();
  const cursor = cursorRaw ? decodeTimeCursor(cursorRaw, "posting") : null;
  if (cursorRaw && !cursor) {
    return fail(400, "bad_cursor", "That cursor is not one we issued. Start from the first page and follow page.nextCursor.", headers);
  }
  if (!cursor && offset > MAX_OFFSET) {
    return fail(400, "offset_too_deep",
      `offset is capped at ${MAX_OFFSET.toLocaleString()} because the database walks and discards every skipped row. Page with cursor= instead: each response carries page.nextCursor.`,
      headers);
  }

  // Values derived from the query string once, then applied by baseQuery() below
  // to BOTH the row query and the count query. salaryMin is also read by the
  // coverage block after the fetch, so it lives out here.
  const dept = (p.get("department") ?? "").trim().slice(0, 80).replace(/[%_,()]/g, " ").trim();
  const includeUnstated = p.get("include_unstated_pay") === "true";
  // REFUSED, NEVER DROPPED (L9-12): a value that does not parse is a 400 that
  // names it, and what binds is the parsed value — the same one explain
  // echoes, so boundFilters can no longer list a date that bound nothing.
  const salaryMaxP = numParam(p, "salary_max", headers);
  if (salaryMaxP instanceof Response) return salaryMaxP;
  const salaryMinP = numParam(p, "salary_min", headers);
  if (salaryMinP instanceof Response) return salaryMinP;
  const salaryMax = salaryMaxP ?? NaN;
  const salaryMin = salaryMinP ?? NaN;
  const postedBeforeP = isoParam(p, "posted_before", headers);
  if (postedBeforeP instanceof Response) return postedBeforeP;
  const postedAfterP = isoParam(p, "posted_after", headers);
  if (postedAfterP instanceof Response) return postedAfterP;
  const postedBefore = postedBeforeP;
  const postedAfter = postedAfterP;
  // Title only, and websearch rather than raw ILIKE: the description
  // tier is what makes board search expensive, and an API caller paging a broad
  // term would pay that cost on every page.
  const term = (p.get("q") ?? "").trim().slice(0, 200);
  const safeTerm = term.replace(/[|"%_\\]/g, " ").trim();

  // remote is a BOOLEAN, not a presence flag. A bare `=== "true"` test silently
  // dropped remote=false (and every typo) and returned the WHOLE corpus under a
  // filtered-looking total. Bind both values; reject anything else with the same
  // 400 shape an unknown parameter gets, rather than treating it as "no filter".
  const remoteRaw = p.get("remote");
  let remoteFilter: boolean | undefined;
  if (remoteRaw !== null) {
    if (remoteRaw === "true") remoteFilter = true;
    else if (remoteRaw === "false") remoteFilter = false;
    else return fail(400, "invalid_value", `remote must be "true" or "false", got "${remoteRaw}".`, headers);
  }

  // Same strict-boolean contract as remote, for the same reason: a caller who
  // sent exclude_agencies=1 and got a 200 would read the whole corpus as
  // agency-free. "false" binds nothing — agencies serve by default under the
  // 2026-08-31 charter, so declining the opt-out is the unfiltered board.
  const exclAgenciesRaw = p.get("exclude_agencies");
  let excludeAgencies = false;
  if (exclAgenciesRaw !== null) {
    if (exclAgenciesRaw === "true") excludeAgencies = true;
    else if (exclAgenciesRaw !== "false") {
      return fail(400, "invalid_value", `exclude_agencies must be "true" or "false", got "${exclAgenciesRaw}".`, headers);
    }
  }

  // ── PARITY PARAMS ON THE DEFAULT ENGINE ─────────────────────────────────
  //
  // Six of the eight are a single-column predicate, and each is written to
  // match the board's own builder EXACTLY — same column, same treatment of the
  // rows that never stated the thing being filtered on. A filter that answers a
  // slightly different question under the same name is the defect this whole
  // file is arranged to avoid, so where the default engine cannot ask the
  // board's question it refuses rather than approximates.
  //
  // TWO ARE REFUSED HERE, and neither is an oversight:
  //
  //  * location — the board expands aliases before matching ("bay area" becomes
  //    San Francisco|Oakland|San Jose, a metro, not a string). That expansion
  //    lives inside the board. A literal ILIKE here would silently answer a
  //    NARROWER question under the same parameter name, and the two engines
  //    would disagree about what location= means — measured once already on the
  //    board itself, where the same query returned San Jose 10 on one path and
  //    ZERO on the other.
  //
  //  * sort — this engine's cursor IS its ordering: keyset paging seeks on
  //    (effective_posted DESC, id ASC). Re-sorting the rows without rebuilding
  //    the cursor from the new key produces pages that skip and repeat, which
  //    is the exact failure the cursor block below was written to prevent.
  const strictBool = (name: string): boolean | Response | undefined => {
    const raw = p.get(name);
    if (raw === null) return undefined;
    if (raw === "true") return true;
    if (raw === "false") return false;
    return fail(400, "invalid_value", `${name} must be "true" or "false", got "${raw}".`, headers);
  };
  // location: the SAME expansion the board uses, imported from _shared —
  // "bay area" means San Francisco, Oakland and San Jose on both engines.
  // Refused here until 2026-09-03 precisely because a literal match would have
  // answered a narrower question under the same parameter name.
  const locTerms = locationTerms(p.get("location")).terms;
  if (p.get("sort")) {
    return fail(400, "unsupported_param",
      "sort needs the ranked engine. The default engine pages by keyset cursor on (effective_posted, id), and re-sorting without rebuilding " +
      "that key would return pages that skip and repeat rows. Use engine=ranked, or take the default newest-first order.",
      headers);
  }
  const payBasis = (p.get("pay_basis") ?? "").trim();
  if (payBasis && payBasis !== "hourly" && payBasis !== "salaried") {
    return fail(400, "invalid_value", `pay_basis must be "hourly" or "salaried", got "${payBasis}".`, headers);
  }
  // WHOLE NUMBERS: min_years is a smallint, and 2.5 was a 500 (2.26). Parsed
  // by the shared intParam, as the ranked engine does (S8-078): an empty
  // ?max_years= used to become Number("") = 0 and bind min_years <= 0, and an
  // empty ?max_age_days= was a 400. Empty is unset on both engines now.
  const maxYears = intParam(p, "max_years", headers);
  if (maxYears instanceof Response) return maxYears;
  if (maxYears !== null && maxYears < 0) {
    return fail(400, "invalid_value", `max_years must be a whole number of years >= 0, got "${p.get("max_years")}".`, headers);
  }
  const maxAgeDays = intParam(p, "max_age_days", headers);
  if (maxAgeDays instanceof Response) return maxAgeDays;
  if (maxAgeDays !== null && maxAgeDays <= 0) {
    return fail(400, "invalid_value", `max_age_days must be a positive whole number of days, got "${p.get("max_age_days")}".`, headers);
  }
  const statedPay = strictBool("has_stated_pay");
  if (statedPay instanceof Response) return statedPay;
  const agentReady = strictBool("agent_ready_only");
  if (agentReady instanceof Response) return agentReady;

  // effective_posted is selected but NOT published: it is the column the query
  // sorts by, so the cursor has to be built from it, and building one from
  // posted_at instead would produce a key that does not match the ordering —
  // pages that silently skip and repeat rows. It is stripped from every row
  // before the response so the documented field list stays exactly as documented.
  //
  // Base filters WITHOUT the keyset predicate, as a factory so the row query and
  // the count query are built independently. The COUNT must not carry the keyset
  // `.or` clause below: with it applied, count "estimated" measures only the
  // rows still AHEAD of the cursor, so total.value shrank on every page a caller
  // walked. Built here once and shared by both reads for filter parity.
  //
  // The opt-in columns are appended AFTER the sort key rather than beside
  // JOB_FIELDS: PostgREST does not care about select order, and keeping
  // `${JOB_FIELDS},effective_posted` intact keeps the one thing the cursor
  // depends on visible as a literal to anyone reading — or grepping — this
  // file. `description` then rides in `rest` when the row is stripped below,
  // which is exactly where an opt-in published field belongs.
  const extraSelect = wantDescription ? ",description" : "";
  const baseQuery = (opts: { count?: "estimated" | "planned"; head?: boolean } = {}) => {
    let qb = client
      .from("job_board_postings")
      .select(`${JOB_FIELDS},effective_posted${extraSelect}`, opts)
      .is("missing_since", null)                       // fence: never serve a withdrawn posting
      .gte("effective_posted", freshCutoff())           // fence: never serve past the window
      // fence: never redistribute a feed we are only licensed to display.
      // Bound on BOTH the row query and the count, because a total that counts
      // rows the caller can never reach is the same lie as serving them.
      .not("source", "in", NO_REDISTRIBUTION_IN)
      // fence: the federal gate (OD16), on the row query and the count alike:
      // a federal row only once its who-may-apply statement is stored.
      .or(FEDERAL_GATE_OR);
    // ONE VALUE IS .eq(), SEVERAL ARE .in() — the board's own choice, and it is
    // about the index, not about tidiness: a widened `.in()` on a large bucket
    // loses the date index the ordering rides on, so a single-value request
    // keeps the equality it has always had and is byte-identical to before.
    for (const f of LIST_FILTERS) {
      const v = lists[f.param];
      if (v.length === 1) qb = qb.eq(f.col, v[0]);
      else if (v.length > 1) qb = qb.in(f.col, v);
    }
    // Substring rather than equality: department is the employer's own free text
    // ("EVOLV - CPP"), so an exact match would be unusable.
    if (dept) qb = qb.ilike("department", `%${dept}%`);
    // THE CEILING SHARES include_unstated_pay's WIDENING, or it cancels it.
    // NULL fails `<=`, so a plain .lte() ANDed after the floor's OR-arm throws
    // out every unpriced row that arm just re-admitted — the caller sets a band
    // and include_unstated_pay=true and silently gets the floor-only answer.
    // Same defect and same fix as the board's own query builder.
    if (Number.isFinite(salaryMax) && salaryMax > 0) {
      qb = includeUnstated
        ? qb.or(`salary_rank_usd.lte.${salaryMax},salary_rank_usd.is.null`)
        : qb.lte("salary_rank_usd", salaryMax);
    }
    if (postedBefore) qb = qb.lte("posted_at", postedBefore);
    if (remoteFilter !== undefined) qb = qb.eq("remote", remoteFilter);
    // Opt-in only, and only ever narrowing: agency is NOT NULL DEFAULT false,
    // so this equality sees every row — no unstated population to disclose.
    if (excludeAgencies) qb = qb.eq("agency", false);
    // Each of these mirrors supabase/functions/job-board/index.ts buildQuery,
    // including which rows fall OUT. A posting that never stated a pay period,
    // an employment type or a years requirement cannot be shown to satisfy a
    // filter about one, so it is excluded rather than guessed at — the same
    // reading the board publishes coverage for. (employment_type binds in the
    // LIST_FILTERS loop above.)
    // has_stated_pay ASKS THE EMPLOYER'S QUESTION, NOT OUR PARSER'S, and it
    // moved here on 2026-09-27 in the same change as the board's.
    //
    // It bound the annualised figure, which meant it answered "the employer
    // stated pay AND we were willing to multiply that rate into a year" — so a
    // posting whose hourly wage this very response CARRIES in `salary` was
    // filtered out as stating nothing. Measured on complete country strata read
    // through the board: IE 312 rows with pay text against 282 with an annual,
    // NZ 161 against 143; board-wide 207,108 against 173,868 of 733,190
    // servable rows on one scan stamped 2026-09-27T02:07:00Z, so 33,240
    // postings were excluded by a name that did not describe them.
    //
    // THIS IS A BEHAVIOUR CHANGE ON A PAID SURFACE AND IT IS DELIBERATE. It
    // widens: a caller gets strictly more rows, and some of those rows carry no
    // salary_min_annual. A client that read that field off every has_stated_pay
    // row must now read `salary`, which is the field the employer actually
    // published. The alternative was worse — the MCP tools proxy the board's
    // list action, so their predicate moved whatever this line did, and leaving
    // it here would have made the REST and MCP halves of ONE api answer the same
    // documented filter two different ways with nothing saying so.
    if (statedPay === true) qb = qb.not("salary", "is", null);
    if (payBasis === "hourly") qb = qb.eq("salary_period", "hour");
    else if (payBasis === "salaried") qb = qb.in("salary_period", ["year", "month"]);
    // "Does not demand more than n years": NULL <= n is not true, so an
    // unstated requirement is excluded. 0 IS a stated requirement and passes.
    if (maxYears !== null) qb = qb.lte("min_years", maxYears);
    // Company-STATED date only. first_seen is our discovery time and can never
    // make a posting fresh — the board carries this lesson twice over.
    if (maxAgeDays !== null) qb = qb.gte("posted_at", new Date(Date.now() - maxAgeDays * 86_400_000).toISOString());
    if (agentReady === true) qb = qb.in("source", [...SENDABLE_VENDORS]);
    // Mirrors the board's browse path: one name is an ILIKE, a metro is an OR
    // over every name, each quoted because state aliases contain commas. A
    // state code (", OR") binds at a boundary on a US/CA/unplaced row, or
    // leading ("OR - Eugene") on a row in its own country, the
    // board's rule since .91 (L13-01): a plain ILIKE put "New York" under OR
    // and Berlin under DE. One branch builder for both: _shared/location-match.ts.
    if (locTerms.length === 1 && !isStateCodeAlias(locTerms[0])) qb = qb.ilike("location", `%${locTerms[0]}%`);
    else if (locTerms.length > 0) qb = qb.or(locTerms.map(locationBranch).join(","));
    if (Number.isFinite(salaryMin) && salaryMin > 0) {
      // Same semantics the board uses, and the same disclosure obligation: only
      // about a fifth of postings state pay, so this filter is a narrow slice and
      // the response says so rather than letting a caller mistake it for a census.
      qb = includeUnstated
        ? qb.or(`salary_rank_usd.gte.${salaryMin},salary_rank_usd.is.null`)
        : qb.gte("salary_rank_usd", salaryMin);
    }
    if (postedAfter) qb = qb.gte("posted_at", postedAfter);
    if (safeTerm) qb = qb.textSearch("title", safeTerm, { type: "websearch", config: "simple" });
    return qb;
  };

  // KEYSET: start strictly after the last row of the previous page, in the same
  // (effective_posted DESC, id ASC) order the query is already sorted by. Cost
  // is flat with depth because the index seeks rather than walks. Applied to the
  // ROW query only — never to the count (see baseQuery above).
  let rowQuery = baseQuery();
  if (cursor) {
    // THE LEADING BOUND, BESIDE THE TIE-BREAK (S14X-037). The OR alone is
    // the right set of rows, but the planner cannot turn an OR into an index
    // range, so a page 27 days deep filtered down from the top of the index.
    // `effective_posted <= ep` is implied by the OR, changes no row, and gives
    // the walk an Index Cond. The count query never sees it.
    rowQuery = rowQuery
      .lte("effective_posted", cursor.ep)
      .or(`effective_posted.lt."${cursor.ep}",and(effective_posted.eq."${cursor.ep}",id.gt."${cursor.id}")`);
  }

  // The count is computed ONCE from the filtered-but-not-keyset query, so
  // total.value is stable for a given query across every cursor page. head:true
  // means the count query returns no rows — just the count.
  const salaryFloorAsked = Number.isFinite(salaryMin) && salaryMin > 0;
  // Started beside the page, waited for at most 250 ms past it (item 9).
  const freshP = feedFreshness.get();
  const [rowRes, countRes, payShare] = await Promise.all([
    rowQuery
      .order("effective_posted", { ascending: false, nullsFirst: false })
      .order("id", { ascending: true })
      .range(cursor ? 0 : offset, (cursor ? 0 : offset) + limit - 1),
    raceCount(baseQuery({ count: "estimated", head: true }), COUNT_DEADLINE_MS),
    // Read beside the page, and only under a floor: the share is stated only there.
    salaryFloorAsked ? statedPayShareRead(client) : Promise.resolve(null),
  ]);
  const { data: rawData, error } = rowRes;

  // ESTIMATED CAN ESCALATE TO EXACT, AND EXACT OVER A TEXT PREDICATE TIMES OUT.
  //
  // PostgREST's `estimated` returns the planner figure only while that figure
  // is ABOVE its threshold; below it, it runs a real count. A filter-only query
  // plans in the hundreds of thousands and answers instantly, but a websearch
  // tsquery plans small, so the fallback exact count walked the FTS predicate
  // over ~575k rows and hit the statement timeout. Measured live the hour this
  // shipped: total.value was a number for every filter-only query and NULL for
  // EVERY text query — an API whose headline count vanished the moment anyone
  // searched.
  //
  // `planned` is the planner estimate and nothing else: it cannot escalate, so
  // it cannot time out. It is less precise on narrow result sets, which is why
  // it is the FALLBACK rather than the default — and the basis says which one
  // answered, because a number whose provenance is unstated is the kind of
  // figure this file exists to refuse.
  let count = countRes.count ?? null;
  let countBasis: "estimated" | "planned" | "unavailable" = "estimated";
  if (countRes.error || count === null) {
    if (countRes.error) {
      console.warn("[PUBLIC-API] /v1/jobs estimated count failed, falling back to planned:", countRes.error.message?.slice(0, 160));
    }
    // Shorter still: this is the cheap planner-only figure, so if it cannot
    // answer quickly it is not going to answer at all, and the caller has
    // already spent the first deadline.
    const planned = await raceCount(baseQuery({ count: "planned", head: true }), 1_500);
    if (!planned.error && typeof planned.count === "number") {
      count = planned.count;
      countBasis = "planned";
    } else {
      count = null;
      countBasis = "unavailable";
      console.error("[PUBLIC-API] /v1/jobs planned count also failed:", planned.error?.message?.slice(0, 160));
    }
  }
  // The select string is built at runtime, so supabase-js cannot infer a row
  // type from it. The shape is JOB_FIELDS plus the ordering column, which this
  // function owns end to end.
  const data = rawData as unknown as Array<Record<string, unknown>> | null;

  if (error) {
    console.error("[PUBLIC-API] /v1/jobs query failed:", error.message?.slice(0, 160));
    return fail(500, "query_failed", "The query could not be completed.", headers);
  }

  // Strip the ordering column back off. Done once, here, rather than in the
  // select, because the cursor above needs it and the contract does not.
  const strippedRows = federalGated((data ?? []) as Array<Record<string, unknown>>).map((r) => {
    const { effective_posted: _sortKey, ...rest } = r;
    return rest;
  });
  // When the board last read each employer's feed (S12-121).
  await attachLastVerified(client, strippedRows);
  // A federal row as OD16 hands it on (v1Row); every other row gains the
  // three federal columns as null.
  const publicRows = strippedRows.map(v1Row);
  // An empty page for employers the board has never read is not their hiring
  // (S12-040): named, as the board's own list names them.
  const unknownCompanies = publicRows.length === 0 && offset === 0 && !cursor && lists.company_token.length
    ? await neverReadTokens(client, lists.company_token)
    : null;
  const disclosed: Record<string, unknown> = {
    ...(limitCappedByInclude
      ? {
        limitCapped: {
          requested: askedLimit,
          applied: limit,
          reason: "include=description",
          note: `Descriptions average ~5.7KB per posting, so pages carrying them are capped at ${MAX_LIMIT_WITH_DESCRIPTION} rows. Page with cursor= to walk the same set.`,
        },
      }
      // Above MAX_LIMIT itself, said the same way (item 4).
      : askedLimit > MAX_LIMIT ? { limitCapped: { requested: askedLimit, applied: limit, reason: "max_limit" } } : {}),
    ...(countryRead ? { countryRead } : {}),
    ...(unknownCompanies && unknownCompanies.length
      ? {
        unknownCompanies,
        unknownCompaniesNote: "The board has never read these company_tokens (it does not carry them, or has not managed to read them): this empty page is not their hiring.",
      }
      : {}),
  };

  const fresh = await freshnessWithin(freshP);
  return json({
    apiVersion: API_VERSION,
    ...federalMeta(publicRows),
    data: publicRows,
    page: (() => {
      const rows = (data ?? []) as Array<Record<string, unknown>>;
      const last = rows[rows.length - 1];
      const full = rows.length === limit;
      // effective_posted is not in JOB_FIELDS (it is an internal ordering
      // column), so the cursor is built from the sort key the query used, read
      // back off the row. When it is absent the cursor is null rather than
      // wrong — a cursor that silently restarts a walk is worse than none.
      const ep = last?.effective_posted ?? null;
      return {
        limit,
        // The ceiling this request was actually held to, always — a caller
        // reading `limit: 25` cannot otherwise tell "that is what I asked for"
        // from "that is all you may have".
        maxLimit,
        ...(cursor ? {} : { offset }),
        // THE ROWS SERVED (item 1): the in-memory federal belt can drop a row
        // the SQL gate let through, and returned counted the rows read. The
        // cursor and the full-page test still read the raw rows, where the
        // walk stands.
        returned: publicRows.length,
        nextCursor: full && typeof ep === "string" && typeof last?.id === "string" ? encodeCursor(ep, last.id as string) : null,
        // Kept for callers already paging by offset, and null once they are past
        // the cap so the field cannot walk them off the cliff.
        nextOffset: !cursor && full && offset + limit <= MAX_OFFSET ? offset + limit : null,
      };
    })(),
    // A NARROWING WE PERFORMED, NAMED. The caller asked for more rows than a
    // description page may carry; they got fewer, and the alternative to saying
    // so is their code concluding the board ran out of postings. Beside it, an
    // employer scope the board has never read (built above).
    ...(Object.keys(disclosed).length ? { disclosures: disclosed } : {}),
    // "estimated" is named as estimated. An exact count over this table costs
    // seconds and the board already learned not to pay it per request.
    total: { value: count, basis: countBasis },
    coverage: {
      freshnessWindowDays: FRESH_WINDOW_DAYS,
      note: `${COVERAGE_NOTE} Withdrawn postings are excluded, never re-dated.`,
      // How long ago the employer feeds behind live postings were re-read,
      // measured (item 9); left out when the rollup row is unread or unsound.
      ...(fresh ? { feedFreshness: fresh } : {}),
      // THIS BLOCK IS EMITTED UNDER A SALARY FLOOR, SO IT MUST QUOTE THE
      // FLOOR'S OWN COLUMN: the share of servable postings carrying
      // salary_rank_usd, the converted figure the floor binds, never the wider
      // share whose employer wrote any figure at all (20260909100000).
      //
      // AND IT IS THE BOARD'S LAST COUNT, NOT A CONSTANT (S14X-276). This was
      // a share measured once in September and typed in with that date in its
      // basis; the board recounts it on every pass (coverage.salaryFloor in
      // the meta row, get_filter_coverage over open postings) and on
      // 2026-11-15 read about five points higher. Read beside the page, dated
      // by the pass that counted it, marked when that pass had to carry the
      // previous figure, and null with an "unavailable" basis when the row
      // cannot be read: a remembered number is the failure this replaces.
      ...(salaryFloorAsked
        ? {
          statedPayShare: payShare?.share ?? null,
          statedPayShareAt: payShare?.share != null ? payShare.at : null,
          statedPayShareCarried: payShare?.share != null ? payShare.carried : false,
          statedPayShareBasis: payShare?.share != null
            ? "Share of the board's live postings, inside the 30-day window and including the hiring systems this API does not hand on, whose salary_rank_usd IS NOT NULL: the converted annual figure a salary floor compares. Counted by the board's refresh pass named in statedPayShareAt; when statedPayShareCarried is true that pass could not recount it and kept the previous pass's figure, which is older than statedPayShareAt."
            : "unavailable: the board's last count of postings carrying salary_rank_usd (the converted figure a salary floor compares) could not be read for this response.",
          // No percentage typed into the sentence (S8-079): the dated share
          // above carries its own basis, and a hand-typed figure here had
          // drifted from the live coverage by a third.
          statedPayNote:
            "A salary floor compares an annualised figure converted to approximate US dollars, which only some postings carry (statedPayShare, dated by statedPayShareAt); it cannot see the rest unless include_unstated_pay=true. More postings state some pay figure, including hourly rates we do not annualise, and has_stated_pay=true selects those.",
        }
        : {}),
    },
    // explain=1: the endpoint's own decision trace. Honest about THIS engine —
    // /v1 runs a title/company websearch with exact filter binding, NOT the
    // site's ranked/ring path, so it names what it actually did rather than
    // borrowing a richer engine's reasoning. (For the ranked engine's trace,
    // the site and the MCP debug_search tool expose job-board's `explain`.)
    ...(p.get("explain") === "1" || p.get("explain") === "true"
      ? {
        diagnostics: {
          matcher: safeTerm ? "websearch(title, simple) + exact filter binding" : "exact filter binding only (no text query)",
          boundFilters: {
            ...(safeTerm ? { q: safeTerm } : {}),
            // The PARSED lists, not the raw query string — case-folded, deduped
            // and shown with the operator each one actually became, so a caller
            // debugging `Country=us,US` sees ["US"] and one equality rather
            // than guessing at what the server made of their text.
            ...Object.fromEntries(
              LIST_FILTERS
                .filter((f) => lists[f.param].length > 0)
                .map((f) => [f.param, { values: lists[f.param], operator: lists[f.param].length === 1 ? "eq" : "in", max: f.cap }]),
            ),
            ...(dept ? { department: `ilike %${dept}%` } : {}),
            ...(remoteFilter !== undefined ? { remote: remoteFilter } : {}),
            ...(excludeAgencies ? { exclude_agencies: true } : {}),
            ...(Number.isFinite(salaryMin) && salaryMin > 0 ? { salary_min: salaryMin, statedPayOnly: !includeUnstated } : {}),
            ...(Number.isFinite(salaryMax) && salaryMax > 0 ? { salary_max: salaryMax } : {}),
            ...(postedAfter ? { posted_after: postedAfter } : {}),
            ...(postedBefore ? { posted_before: postedBefore } : {}),
            ...(includeUnstated ? { include_unstated_pay: true } : {}),
            // The seven that bound and were not listed (S8-078).
            // S13-006: a name bound to a country is shown as the name, and the binding said beside it (n1416).
            ...(locTerms.length ? { location: {
              terms: locTerms.map((t) => t.replace(ANCHOR, "")), operator: locTerms.length === 1 && !isStateCodeAlias(locTerms[0]) ? "ilike" : "or",
              ...(locTerms.some((t) => ANCHOR.test(t)) ? { outsideUsUnlessNaming: Object.fromEntries(locTerms.flatMap((t) => { const m = ANCHOR.exec(t); return m ? [[t.slice(0, m.index), m[1]]] : []; })) } : {}),
            } } : {}),
            ...(payBasis ? { pay_basis: payBasis } : {}),
            ...(statedPay === true ? { has_stated_pay: true } : {}),
            ...(maxYears !== null ? { max_years: maxYears } : {}),
            ...(maxAgeDays !== null ? { max_age_days: maxAgeDays } : {}),
            ...(agentReady === true ? { agent_ready_only: true } : {}),
          },
          fields: {
            included: includeFields,
            available: [...INCLUDABLE_FIELDS],
            maxLimit,
            ...(wantDescription
              ? { note: `include=description caps this route at ${MAX_LIMIT_WITH_DESCRIPTION} rows per page (~5.7KB per description).` }
              : {}),
          },
          fences: ["missing_since IS NULL", `effective_posted >= now-${FRESH_WINDOW_DAYS}d`],
          order: "effective_posted DESC, id ASC",
          paging: cursor ? "keyset (cursor)" : "offset",
          countBasis: `${countBasis} (keyset-independent, so it is stable across pages)`,
          note: "This is /v1's own simpler engine — a title text match (the employer name is not searched; filter by company_token instead), no relevance ranking, no rescue tiers. The site's ranked search differs.",
        },
      }
      : {}),
  }, 200, headers);
}

async function oneJob(client: SupabaseClient, id: string, headers: Record<string, string>) {
  if (!id) return fail(400, "missing_id", "Provide a posting id: /v1/jobs/{id}", headers);
  const { data, error } = await client
    .from("job_board_postings")
    // WITH THE DESCRIPTION, and only here. The board serves description text to
    // anonymous visitors while the paying API withheld it, which is backwards:
    // it is the field that turns a job feed into something a customer can build
    // on — matching, skill extraction, classification, salary mining.
    //
    // UNCONDITIONAL HERE, OPT-IN THERE. The list route serves it only for
    // ?include=description and drops that request's page cap to
    // MAX_LIMIT_WITH_DESCRIPTION, because at ~5.7KB per posting a 100-row page
    // would be ~570KB. This lookup fetches exactly one row, so it has no such
    // trade to make and never asks the caller to opt in.
    .select(`${JOB_FIELDS},description`)
    .eq("id", id)
    .is("missing_since", null)                        // fence: withdrawn by the employer
    // FENCE TWO, MISSING UNTIL NOW. This bound `missing_since` and stopped, so
    // /v1/jobs/{id} served postings past the 30-day window that /v1/jobs — and
    // the board itself — both refuse. The listing had both fences from the
    // start; the single-posting lookup was written separately and only got one.
    // That is the fifth query shape in this codebase to miss a fence, which is
    // why the guard now counts BOTH per read path rather than checking that
    // "a fence" is present.
    .gte("effective_posted", freshCutoff())           // fence: past the serving window
    // fence: a licence boundary, not a coverage gap. A caller who already
    // holds a SmartRecruiters id (from the website, say) gets the same 404 a
    // withdrawn posting gets, and the note below names redistribution as one
    // of the reasons an id can be absent so the 404 is not read as "we lost it".
    .not("source", "in", NO_REDISTRIBUTION_IN)
    // fence: the federal gate (OD16). A federal id whose who-may-apply
    // statement is not stored yet answers the same 404, and the note says why.
    .or(FEDERAL_GATE_OR)
    .maybeSingle();
  if (error) {
    console.error("[PUBLIC-API] /v1/jobs/{id} failed:", error.message?.slice(0, 160));
    return fail(500, "query_failed", "The query could not be completed.", headers);
  }
  const row = data ? federalGated([data as unknown as Record<string, unknown>])[0] ?? null : null;
  // A withdrawn posting is 404 and NOT a stale 200. The difference is the whole
  // product: a caller must be able to tell "gone" from "we stopped looking".
  if (!row) {
    const federal = vendorOfPostingId(id) === FEDERAL_SOURCE ? ` ${FEDERAL_NOT_FOUND_NOTE}` : "";
    return fail(404, "not_found", `No live posting with that id. It may have been withdrawn by the employer, aged past the 30-day window, or come from a hiring system this API may not redistribute (${NO_REDISTRIBUTION_SOURCES.join(", ")}; see /v1 restrictions).${federal}`, headers);
  }
  await attachLastVerified(client, [row]);
  const shaped = v1Row(row);
  return json({ apiVersion: API_VERSION, ...federalMeta([shaped]), data: shaped }, 200, headers);
}

/**
 * GET /v1/jobs/{id}/application — THE APPLY-MYSELF TWIN (owner decision
 * 2026-10-11, the apply pivot). The employer's own application form for a
 * live posting, so a developer's tool can help a person apply on the
 * employer's site the way the MCP apply_myself flow does. This API reads the
 * form; it never fills or submits anything, and route.submitter is "you".
 *
 * THE SAME POSTING FENCES AS EVERY OTHER READ HERE: a withdrawn posting, one
 * past the 30-day window, or one from a hiring system this API may not hand
 * on has no form to serve. The withheld systems are refused by name (451)
 * before any read, exactly as ?source= refuses them.
 *
 * WHO ANSWERS EACH QUESTION is the shared default-deny rule, not a rule of
 * this file: only open questions about work done, and a short list of
 * motivation questions, are draft_from_your_cv; every factual question
 * (authorisation, sponsorship, pay, references, gaps, terminations), every
 * demographic question and every consent box is the person's own.
 */
async function applicationForm(client: SupabaseClient, url: URL, id: string, headers: Record<string, string>) {
  const bad = rejectUnknownParams(url, [], headers);
  if (bad) return bad;
  const [vendor, token, ...rest] = id.split(":");
  if (!vendor || !token || !rest.join(":")) {
    return fail(400, "bad_id", "A posting id has the form <source>:<company_token>:<external id>, as /v1/jobs returns it.", headers);
  }
  if (isNoRedistributionSource(vendor)) {
    return fail(451, "source_not_redistributable", `"${vendor.toLowerCase()}" postings cannot be served by this API. ${NO_REDISTRIBUTION_REASON}`, headers);
  }
  const { data: posting, error } = await client
    .from("job_board_postings")
    .select(`${JOB_FIELDS},description`)
    .eq("id", id)
    .is("missing_since", null)                        // fence: withdrawn by the employer
    .gte("effective_posted", freshCutoff())           // fence: past the serving window
    .not("source", "in", NO_REDISTRIBUTION_IN)        // fence: the redistribution boundary
    .or(FEDERAL_GATE_OR)                              // fence: the federal gate (OD16)
    .maybeSingle();
  if (error) {
    console.error("[PUBLIC-API] /v1/jobs/{id}/application failed:", error.message?.slice(0, 160));
    return fail(500, "query_failed", "The query could not be completed.", headers);
  }
  const gated = posting ? federalGated([posting as unknown as Record<string, unknown>])[0] ?? null : null;
  if (!gated) {
    const federal = isFederal(vendor) ? ` ${FEDERAL_NOT_FOUND_NOTE}` : "";
    return fail(404, "not_found", `No live posting with that id. It may have been withdrawn by the employer or aged past the 30-day window, so there is no form to read.${federal}`, headers);
  }
  const row = gated;
  const [, read] = await Promise.all([
    attachLastVerified(client, [row]),
    // Every reader but Ashby's (OD14-ASHBY-2): an Ashby posting reads as
    // "withheld" before the cache or the network is touched.
    readApplicationForm(postingRefOf(row), { fetch, cache: formCacheFor(client), vendors: V1_FORM_READS }),
  ]);
  const block = formBlock(read);
  const form = block && block.note ? { ...block, note: withoutAshby(block.note) } : block;
  // NOT READ IS NOT "ASKS NOTHING". The hiring system did not answer (a
  // timeout, a 429 or a 5xx, none of them cached), so there is no form to
  // serve and no honest empty one: the client retries.
  if (!form) {
    return fail(503, "form_unreachable",
      `The employer's hiring system (${String(row.source ?? "")}) did not answer just now, so the form could not be read. Retry shortly, or apply at the posting's apply_url.`,
      { ...headers, "Retry-After": String(FORM_UNREACHABLE_RETRY_S) });
  }
  // The posting half spreads the row, so a federal one is shaped as /v1/jobs
  // shapes it (v1Row) and the body carries its credit.
  const posted = v1Row(row);
  return json({
    apiVersion: API_VERSION,
    ...federalMeta([posted]),
    data: applicationData(posted, form),
    answeredByMeans: ANSWERED_BY_MEANS,
    note: APPLICATION_NOTE,
  }, 200, headers);
}

/**
 * /v1/changes — what OPENED and what CLOSED since a timestamp.
 *
 * This is the endpoint the rest of the API exists to make credible. Anyone can
 * serve a list of open jobs; almost nobody can tell you what came down last
 * Tuesday, or distinguish a role that was FILLED from one quietly re-listed
 * under a new id. Both are recorded here as a matter of course, because the
 * board has to know them to keep its own promises.
 */
/**
 * /v1/changes — what opened and what closed. THE ENDPOINT NOBODY CAN COPY.
 *
 * A live feed can tell you what is open today; only a corpus that has been
 * watching can tell you what CLOSED. That is the whole reason this API is worth
 * paying for, and it was returning about one percent of a day.
 *
 * It had no pagination of any kind: `opened` and `closed` were each capped at
 * 100 rows, ordered NEWEST FIRST, and the response said nothing about
 * truncation. Against the board's own boardFlow for a 24h window — 143,418
 * opened, 111,770 closed — a client received 100 of each and no way to know, or
 * to ask for the rest. The only way to mirror the board was to poll fast enough
 * that no 100-event window was ever exceeded, and to accept silent loss whenever
 * it was.
 *
 * ASCENDING NOW, AND KEYSET-PAGED. A change feed is walked FORWARD from a
 * watermark — newest-first is the wrong order for the one job this endpoint has,
 * because the page you can reach is the page you already had. Ascending plus a
 * cursor means a consumer can drain the window exactly once, in order, with no
 * gaps and no duplicates.
 *
 * The keys are total: (first_seen ASC, id ASC) for opened, and
 * (closed_at ASC, event_id ASC) for closed — event_id is
 * `bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY`, so it cannot tie.
 *
 * Each list pages INDEPENDENTLY, because they drain at different rates. One
 * cursor over both would stall the faster list behind the slower one.
 */
async function changes(
  client: SupabaseClient,
  url: URL,
  headers: Record<string, string>,
  tier: string | null,
) {
  const bad = rejectUnknownParams(url, CHANGES_PARAMS, headers);
  if (bad) return bad;
  const p = url.searchParams;
  const raw = p.get("since") ?? "";
  const since = Date.parse(raw);
  if (!raw || Number.isNaN(since)) {
    return fail(400, "missing_since", "Pass ?since=<ISO timestamp>, e.g. since=2026-08-26T00:00:00Z", headers);
  }
  // HOW FAR BACK THE CLOSURE HISTORY GOES IS WHAT THE TIERS SELL.
  //
  // key_tier reached this function and was never read, so the only difference
  // between a free key and a paid one was requests per minute — the weakest
  // possible pitch for a dataset whose value is the history. Depth is the thing
  // that is actually scarce here, and it costs nothing to serve to those who
  // have it.
  //
  // Opened postings are still bounded by the serving window whatever the tier:
  // the board does not serve a posting older than that, so it cannot report one
  // as newly opened either.
  const paid = isPaidKeyTier(tier);
  const maxDays = paid ? CHANGES_MAX_DAYS_PAID : FRESH_WINDOW_DAYS;
  const oldest = Date.now() - maxDays * 86_400_000;
  if (since < oldest) {
    return fail(
      400,
      "since_too_old",
      paid
        ? `since must be within the last ${maxDays} days.`
        : `since must be within the last ${maxDays} days on this key. Paid keys reach ${CHANGES_MAX_DAYS_PAID} days of closure history, as the planned Builder API would: ${BUILDER_URL}`,
      headers,
    );
  }
  const sinceIso = new Date(since).toISOString();
  // Closures get their own floor. A free key asking since=30d is NOT refused —
  // it gets thirty days of opened[] and three days of closed[], and the
  // response says so in both closureHistoryDays and closureSince. A narrowing
  // this API applies and does not name is the defect this file spends most of
  // its comments preventing.
  const closureMaxDays = paid ? CHANGES_MAX_DAYS_PAID : CLOSURES_MAX_DAYS_FREE;
  const closureOldest = Date.now() - closureMaxDays * 86_400_000;
  const closureSinceIso = new Date(Math.max(since, closureOldest)).toISOString();
  const closureNarrowed = closureSinceIso !== sinceIso;
  // A whole number, or hasMore lies: `openedRows.length === 1.5` is never
  // true, so a fractional limit reported a window drained that was not.
  const limitAsked = intParam(p, "limit", headers);
  if (limitAsked instanceof Response) return limitAsked;
  const limit = Math.min(Math.max(limitAsked || DEFAULT_LIMIT, 1), MAX_LIMIT);
  const limitCapped = limitCappedOf(limitAsked, limit, MAX_LIMIT);

  // Held to the shapes this API issues (NB-30): the keysets below splice
  // both halves into a PostgREST or() unquoted.
  const openedAfter = decodeTimeCursor(p.get("opened_cursor") ?? "", "posting");
  const closedAfter = decodeTimeCursor(p.get("closed_cursor") ?? "", "digits");
  if (p.get("opened_cursor") && !openedAfter) {
    return fail(400, "bad_cursor", "opened_cursor is not a cursor this API issued.", headers);
  }
  if (p.get("closed_cursor") && !closedAfter) {
    return fail(400, "bad_cursor", "closed_cursor is not a cursor this API issued.", headers);
  }
  // Strict boolean, like remote and exclude_agencies: include_suspect=1 read
  // as "false" would hand a caller who asked for everything the filtered feed.
  const suspectRaw = p.get("include_suspect");
  let includeSuspect = false;
  if (suspectRaw !== null) {
    if (suspectRaw === "true") includeSuspect = true;
    else if (suspectRaw !== "false") {
      return fail(400, "invalid_value", `include_suspect must be "true" or "false", got "${suspectRaw}".`, headers);
    }
  }

  // THE SETTLED HORIZONS (S14X-065, ./changes-window.ts). The board stamps
  // closed_at once per board visit and commits that visit's rows in chunks,
  // seconds to minutes later, and a later visit can commit first; a reader
  // whose cursor passed a stamp before its rows committed never saw them.
  // Each list reads only up to a stamp old enough to have committed, and the
  // response publishes both horizons.
  const nowMs = Date.now();
  const closedSettled = settledThrough(nowMs, CLOSED_SETTLE_MS);
  const openedSettled = settledThrough(nowMs, OPENED_SETTLE_MS);

  let openedQ = client.from("job_board_postings")
    .select(CHANGES_OPENED_COLUMNS)
    .is("missing_since", null)                       // fence: withdrawn by the employer
    // THE THIRD READ PATH TO MISS THIS, caught by the guard rather than by a
    // person. `first_seen` is when WE first saw the posting; effective_posted
    // is the date the board serves on. A posting discovered recently can
    // still be past the window — the cap sweep lags under a day, and 2,613
    // rows were measured sitting between 30 and 31 days old. Without this,
    // /v1/changes reports as "opened" postings /v1/jobs would refuse.
    .gte("effective_posted", freshCutoff())          // fence: past the serving window
    // fence: the redistribution boundary reaches the change feed too. An
    // "opened" event carries the whole row -- title, employer, apply URL --
    // so a feed that excluded these from /v1/jobs and announced them here
    // would be republishing the same data one endpoint over.
    .not("source", "in", NO_REDISTRIBUTION_IN)
    // fence: the federal gate (OD16). A federal announcement opens here once
    // its who-may-apply statement is stored, as on /v1/jobs. Closures below
    // are not gated: a closed announcement is suggested to nobody.
    .or(FEDERAL_GATE_OR)
    .gte("first_seen", sinceIso)
    // SETTLED ONLY (S14X-065): see closedQ below. first_seen is the insert
    // statement's own now(), so a row stamped this long ago has committed.
    .lte("first_seen", openedSettled);
  if (openedAfter) {
    // The leading bound beside the tie-break (S14X-037): implied by the OR,
    // and the half of it the planner can seek on.
    openedQ = openedQ
      .gte("first_seen", openedAfter.ep)
      .or(`first_seen.gt.${openedAfter.ep},and(first_seen.eq.${openedAfter.ep},id.gt.${openedAfter.id})`);
  }

  // absence_basis IS SELECTED, and that is the point of this line.
  //
  // D1 filtered every SQL duration/rate statistic that reads job_board_closures
  // to exclude absence_basis='lap_backfill', because that column's own COMMENT
  // says such a row's closed_at is "KNOWN TO BE LATE, by an unknown amount up
  // to the freshness window". This endpoint is the one closure surface the
  // sweep did not reach: it is a PAID, cursor-paged feed keyed on exactly that
  // timestamp, and it was selecting closed_at without selecting the column that
  // says whether the date means what it looks like.
  //
  // THE ROW IS NAMED, NOT DROPPED -- the same choice `superseded` gets three
  // lines below, and the same doctrine 20260909200000 states as "A BAD BATCH IS
  // CENSORED, NOT DELETED". Filtering these out would mean a customer never
  // learns the posting closed at all: it would simply stop appearing in
  // /v1/jobs with no event to explain it.
  //
  // A SUSPECT BATCH IS THE OTHER CASE, and it is left out by default (register
  // 1.70 / L13-56; the owner's decision of 2026-10-07). `suspect` is stamped by
  // the collector when one pass removed so much of a board that the likelier
  // story is our own failed read; such postings often come back on the next
  // lap. Served as outcome "closed", those rows told a consumer to mark live
  // jobs closed. include_suspect=true returns them, each marked suspectBatch,
  // for a consumer that wants the whole log and will judge it itself.
  //
  // WHAT THE DEFAULT WALK RECONCILES WITH. This paragraph used to promise that
  // dropping the flagged rows gave get_board_flow()'s figure; it did not, and
  // does not: that function counts suspect batches and re-listings in
  // `closed`. get_takedowns_today() is the figure the default walk matches:
  // the same date column and the same three exclusions (re-listed, suspect,
  // lap_backfill) once a consumer drops outcome "relisted" and
  // closedAtIsObservation rows -- except that the ticker also counts the
  // sources this feed may not redistribute, so the feed counts LOWER by those
  // and never higher.
  let closedQ = client.from("job_board_closures")
    .select(CHANGES_CLOSED_COLUMNS)
    // Same fence, same reason: a closure row carries the posting's title,
    // employer and dates. The closure LOG is ours, but the posting it
    // describes is still the vendor's data.
    .not("source", "in", NO_REDISTRIBUTION_IN)
    .gte("closed_at", closureSinceIso)
    .lte("closed_at", closedSettled);
  // suspect is NOT NULL DEFAULT false, so eq(false) misses no row. It also
  // keeps every row written before the collector stamped its batches
  // (20260906090000: suspect false, batch_live_before NULL). Those were never
  // assessed, and are served marked suspectBatch:null, not false.
  if (!includeSuspect) closedQ = closedQ.eq("suspect", false);
  if (closedAfter) {
    closedQ = closedQ
      .gte("closed_at", closedAfter.ep)
      .or(`closed_at.gt.${closedAfter.ep},and(closed_at.eq.${closedAfter.ep},event_id.gt.${closedAfter.id})`);
  }

  const [openedRes, closedRes] = await Promise.all([
    openedQ.order("first_seen", { ascending: true }).order("id", { ascending: true }).limit(limit),
    closedQ.order("closed_at", { ascending: true }).order("event_id", { ascending: true }).limit(limit),
  ]);

  if (openedRes.error || closedRes.error) {
    console.error("[PUBLIC-API] /v1/changes failed:", (openedRes.error ?? closedRes.error)?.message?.slice(0, 160));
    return fail(500, "query_failed", "The query could not be completed.", headers);
  }

  const openedRows = openedRes.data ?? [];
  const closedRows = closedRes.data ?? [];
  // A full page means there is more behind it. Reporting it is the difference
  // between a feed and a sample, and it costs nothing.
  const openedMore = openedRows.length === limit;
  const closedMore = closedRows.length === limit;
  const lastOpened = openedRows[openedRows.length - 1] as { first_seen?: string; id?: string } | undefined;
  const lastClosed = closedRows[closedRows.length - 1] as { closed_at?: string; event_id?: number } | undefined;
  // WHERE TO RESUME, ON EVERY PAGE (S14X-065): the last row's key whether or
  // not the list is drained, or the cursor this call was given when the page
  // was empty. nextCursor keeps its meaning (null once hasMore is false).
  const openedResume = resumeCursorOf(openedRows as Array<{ first_seen?: string; id?: unknown }>,
    (r) => (r.first_seen && r.id != null ? { ep: r.first_seen, id: String(r.id) } : null), openedAfter);
  const closedResume = resumeCursorOf(closedRows as Array<{ closed_at?: string; event_id?: unknown }>,
    (r) => (r.closed_at && r.event_id != null ? { ep: r.closed_at, id: String(r.event_id) } : null), closedAfter);

  // The page and its cursors stay on the rows read; what is served is gated
  // and shaped. An opened federal row keeps first_seen, because here it is
  // the event's own stamp (and the cursor's key), never an age, and carries
  // it again as federal.on_board_since.
  const openedServed = federalGated(openedRows as Array<Record<string, unknown>>).map((r) => {
    const shaped = v1Row(r);
    return isFederal(r.source) ? { ...shaped, first_seen: r.first_seen ?? null } : shaped;
  });
  // A FEDERAL CLOSURE IS SHAPED AND CREDITED TOO (OD16 review). Closures are
  // not gated (a closed announcement is suggested to nobody), so closed[] can
  // carry federal rows on a page whose opened[] has none: each is shaped by
  // v1Closure, and the credit, with the date we read the feed, is built from
  // both lists, so no body carries a federal row without it.
  const closedServed = closedRows.map(({ suspect, batch_live_before, ...c }: Record<string, unknown>) => v1Closure({
    ...c,
    // Named, not left as a bare boolean: `superseded` means the posting was
    // re-listed under a new id rather than genuinely closing, and a consumer
    // counting "roles filled" must not count those.
    outcome: (c as { superseded?: boolean }).superseded ? "relisted" : "closed",
    // TRUE only on an include_suspect=true walk: the row was written in a
    // batch the collector doubted (see the select above). FALSE: the
    // collector sized the batch and did not doubt it. NULL: written before
    // it sized batches at all (batch_live_before IS NULL), so suspect=false
    // there is a column default, not a verdict, and no filter removed it.
    // A repair can mark such a row suspect, hence suspect is read first.
    suspectBatch: suspect === true ? true : batch_live_before == null ? null : false,
    // TRUE means closed_at is the date WE COULD FINALLY SEE the posting was
    // gone, not the date it went. It is set on boards over the page cap whose
    // first complete pass backfilled a window of takedowns at once, so the
    // error is one-directional (always late) and bounded by the freshness
    // window rather than unbounded. A consumer computing time-to-close or a
    // daily-takedown series must exclude these; a consumer asking "is this
    // role still open?" can use them exactly as they are.
    closedAtIsObservation: (c as { absence_basis?: string }).absence_basis === "lap_backfill",
  }));
  const credit = await federalMetaRead(client, [...openedServed, ...closedServed]);
  return json({
    apiVersion: API_VERSION,
    ...credit,
    since: sinceIso,
    opened: openedServed,
    closed: closedServed,
    page: {
      limit,
      maxLimit: MAX_LIMIT,
      // The rows served (item 1), as on /v1/jobs: the cursors read the rows read.
      openedReturned: openedServed.length,
      closedReturned: closedRows.length,
      opened: {
        hasMore: openedMore,
        nextCursor: openedMore && lastOpened?.first_seen && lastOpened?.id
          ? encodeCursor(lastOpened.first_seen, String(lastOpened.id))
          : null,
        resumeCursor: openedResume ? encodeCursor(openedResume.ep, openedResume.id) : null,
        settledThrough: openedSettled,
      },
      closed: {
        hasMore: closedMore,
        nextCursor: closedMore && lastClosed?.closed_at && lastClosed?.event_id != null
          ? encodeCursor(lastClosed.closed_at, String(lastClosed.event_id))
          : null,
        resumeCursor: closedResume ? encodeCursor(closedResume.ep, closedResume.id) : null,
        settledThrough: closedSettled,
      },
    },
    // BOTH BOUNDS, ALWAYS, because they are no longer the same number.
    // closureHistoryDays was `maxDays` when one window served both arms; a
    // reader who kept trusting it would now be told the closure feed reaches
    // thirty days when it reaches three.
    closureHistoryDays: closureMaxDays,
    openedHistoryDays: maxDays,
    // The effective lower bound the closure query actually ran with, and
    // whether it is narrower than what was asked. A consumer walking this feed
    // for completeness reconciles against THIS, not against `since`.
    closureSince: closureSinceIso,
    closureWindowNarrowed: closureNarrowed,
    // Which closed[] this is: false = the doubted batches were left out (the
    // default), true = they are in it, each marked suspectBatch. Stated, so a
    // consumer comparing two walks can see why they differ.
    suspectBatchesIncluded: includeSuspect,
    // A CHANGE FEED IS WALKED FOR COMPLETENESS, so the one population it does
    // not cover has to be stated inside it -- a consumer reconciling this feed
    // against the site would otherwise find SmartRecruiters roles opening and
    // closing on the page and never here, and read that as dropped events.
    excludedSources: { sources: [...NO_REDISTRIBUTION_SOURCES], reason: NO_REDISTRIBUTION_REASON },
    // AND THE ONE FEED IT COVERS IN PART (OD16 review): a federal
    // announcement opens here only once labelled, keyed on when we first saw
    // it, so the backlog labelled later never opens here; said in every body,
    // because a sync that never sees one cannot learn it from a row.
    federalCoverage: FEDERAL_COVERAGE,
    // A limit above the cap, said (item 4).
    ...(limitCapped ? { disclosures: { limitCapped } } : {}),
    note: "opened = first seen in the employer's feed since `since`. closed = gone from it. outcome distinguishes a genuine close from a re-list under a new id. closedAtIsObservation=true means closed_at is when we could first SEE the posting was gone, not when it went (a board over the page cap backfilling its first complete pass) -- the error is always late and bounded by the freshness window; exclude those rows from any time-to-close or per-day takedown series. By default closed[] leaves out batches our collector flagged as a possible failed read of its own (one pass that removed so much of a board that the takedown may be ours, not the employer's); include_suspect=true returns them too, each marked suspectBatch:true, and suspectBatchesIncluded says which you got. suspectBatch:false means the collector assessed the batch and did not doubt it; suspectBatch:null means the closure was written before the collector began assessing its batches, so it was never assessed and neither walk filters it -- a paid walk reaching that far back can still contain a failed read of ours served as outcome closed. A default walk, with outcome relisted and closedAtIsObservation rows dropped, is counted on the same rules as our published daily takedown figure, except that the figure also counts the hiring systems in excludedSources: this feed can count lower than it by those, never higher. Both lists are ordered OLDEST FIRST and page independently: follow page.opened.nextCursor as ?opened_cursor= and page.closed.nextCursor as ?closed_cursor= until hasMore is false. Each list reads only up to its settledThrough (closed[] a quarter of an hour behind now, opened[] two minutes), because a closure is stamped before it is written and a later stamp can be written first. To keep a sync going, store page.opened.resumeCursor and page.closed.resumeCursor, which every page carries, and pass them back with the same since: resume by cursor, never by moving since to the last stamp you saw, which skips rows written late under an earlier stamp. U.S. federal announcements (source usajobs) are covered in part: federalCoverage says which, and why some never appear in opened[].",
  }, 200, headers);
}

/** /v1/usage — a customer can see what they have spent before an invoice does. */
async function usage(client: SupabaseClient, keyId: string | null, headers: Record<string, string>, tier: string | null) {
  if (!keyId) return fail(500, "no_key_context", "Key context unavailable.", headers);
  // What is left of the fit allowance, by the same gate POST /v1/fit applies.
  // This call is metered as /v1/usage, so the count it reads is fit's alone.
  const fit = fitAllowanceBody(await fitAllowance(client, tier, keyId));
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const { data, error } = await client
    .from("api_usage")
    .select("day,endpoint,calls")
    .eq("key_id", keyId)
    .gte("day", since)
    .order("day", { ascending: false });
  if (error) {
    console.error("[PUBLIC-API] /v1/usage failed:", error.message?.slice(0, 160));
    return fail(500, "query_failed", "The query could not be completed.", headers);
  }
  const rows = (data ?? []) as Array<{ day: string; endpoint: string; calls: number }>;
  const byDay: Record<string, number> = {};
  for (const r of rows) byDay[r.day] = (byDay[r.day] ?? 0) + (r.calls ?? 0);
  return json({
    apiVersion: API_VERSION,
    // Only ever this key's own usage: key_id comes from the authenticated
    // decision, never from the query string, so one customer cannot read
    // another's consumption by guessing an id.
    limits: { perMinute: Number(headers["X-RateLimit-Limit"]), perDay: Number(headers["X-Quota-Limit"]) },
    remaining: { thisMinute: Number(headers["X-RateLimit-Remaining"]), today: Number(headers["X-Quota-Remaining"]) },
    fit,
    byDay,
    byEndpoint: rows,
  }, 200, headers);
}

/**
 * THE FEDERAL AGENCIES, EACH CREDITED AS AN EMPLOYER (OD16).
 *
 * Every federal posting carries the one board token "usajobs" and its agency
 * in `company`, so the board's per-token facet cannot credit an agency. This
 * counts the agencies over exactly the rows /v1/jobs serves from the federal
 * feed (not withdrawn, inside the 30-day window, who-may-apply stored), a
 * keyset walk of the `company` column in pages of 1,000, kept an hour per
 * isolate. A walk cut off at FEDERAL_AGENCY_PAGES says complete: false; a
 * read that fails gives null, and the caller says so.
 */
type FederalAgencies = { counts: Array<{ company: string; open_postings: number }>; countedAt: string; complete: boolean };
const FEDERAL_AGENCY_PAGES = 30;
// EVERY FEDERAL ID IS "usajobs:usajobs:<control number>", so the federal rows
// are one contiguous range of the primary key, and the walk reads that range
// by the key instead of ordering the whole table by id from its first row
// (an unbounded first page would scan every vendor that sorts before
// usajobs). Both bounds are spelled with letters, so they hold under a C
// collation and a linguistic one alike: the floor is a prefix of every
// federal id, and the ceiling differs from them at a letter.
const FEDERAL_ID_FLOOR = `${FEDERAL_SOURCE}:${FEDERAL_SOURCE}:`;
const FEDERAL_ID_CEILING = `${FEDERAL_SOURCE}:usajobt`;
let federalAgencyCache: { at: number; value: FederalAgencies } | null = null;
async function federalAgencies(client: SupabaseClient): Promise<FederalAgencies | null> {
  if (federalAgencyCache && Date.now() - federalAgencyCache.at < 3_600_000) return federalAgencyCache.value;
  const counts = new Map<string, number>();
  let last = FEDERAL_ID_FLOOR;
  let complete = false;
  for (let page = 0; page < FEDERAL_AGENCY_PAGES; page++) {
    const { data, error } = await client
      .from("job_board_postings")
      .select("id,company")
      .eq("source", FEDERAL_SOURCE)
      .gt("id", last)                                // the keyset, inside the federal id range
      .lt("id", FEDERAL_ID_CEILING)
      .not("source", "in", NO_REDISTRIBUTION_IN)     // fence: the redistribution boundary
      .is("missing_since", null)                     // fence: withdrawn by the agency
      .gte("effective_posted", freshCutoff())        // fence: past the serving window
      .not("who_may_apply", "is", null)              // fence: the federal gate
      .order("id", { ascending: true })
      .limit(1000);
    if (error || !Array.isArray(data)) {
      console.warn("[PUBLIC-API] federal agencies unavailable:", String(error?.message ?? "not an array").slice(0, 120));
      return null;
    }
    for (const r of data as Array<{ id?: unknown; company?: unknown }>) {
      const name = typeof r.company === "string" ? r.company.trim() : "";
      if (name && !isFederal(name)) counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    if (data.length < 1000) { complete = true; break; }
    last = String((data[data.length - 1] as { id?: unknown }).id ?? "");
    if (!last) break;
  }
  const value: FederalAgencies = {
    counts: [...counts].map(([company, open_postings]) => ({ company, open_postings }))
      .sort((a, b) => b.open_postings - a.open_postings || (a.company < b.company ? -1 : a.company > b.company ? 1 : 0)),
    countedAt: new Date().toISOString(),
    complete,
  };
  federalAgencyCache = { at: Date.now(), value };
  return value;
}

/** The federalAgencies block of /v1/companies, narrowed by the walk's q. */
function federalAgencyBlock(a: FederalAgencies, term: string): Record<string, unknown> {
  // q names an agency, or the feed itself ("usajobs", "federal"), which lists them all.
  const wholeFeed = term.length >= 3 && (FEDERAL_SOURCE.startsWith(term) || "federal".startsWith(term));
  const matched = term && !wholeFeed ? a.counts.filter((c) => c.company.toLowerCase().includes(term)) : a.counts;
  return {
    company_token: FEDERAL_SOURCE,
    source: FEDERAL_SOURCE,
    agencies: matched,
    matched: matched.length,
    asOf: a.countedAt,
    complete: a.complete,
    basis: "open_postings = U.S. federal announcements not withdrawn, dated within the last 30 days and with the agency's who-may-apply statement stored (the federal rows /v1/jobs serves), counted by agency by this API at asOf and kept for up to an hour. complete is false when the count stopped early.",
    note: "Every U.S. federal announcement shares one company_token, usajobs, and names its hiring agency, the employer, in company. Read them with /v1/jobs?company_token=usajobs (add q= for a title). Each is open until the agency's closing date (closes_at).",
  };
}

/**
 * /v1/companies — SEARCHABLE AND PAGEABLE, because company_token is the join key.
 *
 * company_token is what every other endpoint filters by, and it was only
 * discoverable by reading the top 100 employers by posting count. With ~23,400
 * companies on the board that left over 99% of the key space undiscoverable: a
 * customer who wanted one specific employer had no way to find its token, and a
 * customer who wanted all of them had no way to walk the list.
 *
 * Both are answered in memory. The handler already reads the whole facet in one
 * row, so filtering by name and paging it are array operations that cost nothing
 * extra — no new query, no new index, no new collection.
 */
async function companies(client: SupabaseClient, url: URL, headers: Record<string, string>) {
  const bad = rejectUnknownParams(url, COMPANIES_PARAMS, headers);
  if (bad) return bad;
  const limitAsked = intParam(url.searchParams, "limit", headers);
  if (limitAsked instanceof Response) return limitAsked;
  const limit = Math.min(Math.max(limitAsked || COMPANIES_DEFAULT_LIMIT, 1), MAX_LIMIT);
  const limitCapped = limitCappedOf(limitAsked, limit, MAX_LIMIT);
  const term = (url.searchParams.get("q") ?? "").trim().toLowerCase().slice(0, 100);
  const cursorRaw = (url.searchParams.get("cursor") ?? "").trim();
  const cursor = cursorRaw ? decodeCursor(cursorRaw) : null;
  if (cursorRaw && !cursor) {
    return fail(400, "bad_cursor", "That cursor is not one we issued. Start from the first page and follow page.nextCursor.", headers);
  }
  // Served from the board's own cached facet — the same numbers the site shows,
  // rather than a second count that would drift from it.
  const { data, error } = await client.from("job_board_meta").select("v, updated_at").eq("k", "refresh").maybeSingle();
  if (error) {
    console.error("[PUBLIC-API] /v1/companies failed:", error.message?.slice(0, 160));
    return fail(500, "query_failed", "The query could not be completed.", headers);
  }
  const v = (data?.v ?? {}) as {
    companiesFacet?: Array<{ token?: string; name?: string; count?: number }>;
    companiesOpen?: Record<string, number>;
  };
  // THE DIRECTORY HAS TO AGREE WITH THE ROWS, or it is the irreconcilable
  // pair this endpoint already shipped once (open_postings 33,986 beside a
  // /v1/jobs page serving a fraction of it). SmartRecruiters employers carry
  // their own tokens, so those are dropped by the withheld set
  // (20261009122000), and a vendor code given as a token by the vendor code.
  //
  // THE FEDERAL FEED IS NOT AN EMPLOYER (OD16). job-board gives every federal
  // posting one fixed company_token, the vendor code itself, with the hiring
  // agency in each row's `company`. A directory row for that token would
  // credit "USAJOBS" as the employer of 18,000 announcements, and its count
  // would include the announcements the federal gate does not serve yet. So
  // the token's row leaves the directory, and each agency is credited by name
  // in federalAgencies, counted from the rows /v1/jobs serves.
  const withheld = await withheldCompanyTokens(client);
  const facet = (Array.isArray(v.companiesFacet) ? v.companiesFacet : [])
    .filter((c) => !isNoRedistributionSource(c.token) && !isFederal(c.token) && !(withheld?.has(String(c.token ?? "")) ?? false));
  const agencies = cursor ? null : await federalAgencies(client);
  // `open_postings` NOW MEANS OPEN. This is a FIX, not a breaking change: the
  // field kept its name, its type and its position, and the name was always
  // the promise. What it carried was companiesFacet.count — count(*) GROUP BY
  // company_token with NEITHER serving predicate, so it counted postings the
  // employer had withdrawn and postings past the 30-day freshness window that
  // the sweep had not deleted yet. Verified live 2026-09-09:
  // /v1/companies?q=domino returned open_postings 33,986 for a board whose
  // /v1/jobs?company_token= page serves a fraction of that. A customer joining
  // this endpoint to /v1/jobs got two irreconcilable numbers for one employer.
  //
  // companiesOpen is the same instant's count under BOTH serving predicates
  // (migration 20260909214000), which is exactly what every other /v1
  // endpoint's own filters produce — so the join now closes.
  //
  // NULL, NOT THE OLD NUMBER, when the cached row predates that migration:
  // during the deploy window the key is present and the value is null, and
  // `basis` says so. A consumer that reads a null learns we cannot state it;
  // a consumer that reads the old number learns something false. The row shape
  // the contract probe pins is unchanged either way.
  const openMap = v.companiesOpen && typeof v.companiesOpen === "object" ? v.companiesOpen : null;
  const openOf = (tok: unknown) =>
    openMap ? (openMap[String(tok ?? "")] ?? 0) : null;
  // ONE ORDER PER WALK, ONE COMPARATOR FOR SORT AND SEEK (register 1.41):
  // a count-ordered first page now issues a (count, token) cursor and its
  // walk stays in count order; a q-filtered walk is in token order; both
  // compare code units on both sides. See ./company-walk.ts.
  const countOf = (c: { token?: string; count?: number }) =>
    openMap ? (openOf(c.token) ?? 0) : Number(c.count ?? 0);
  const pg = companyPage({ rows: facet, term, cursor, limit, countOf });
  const window = pg.window;
  const more = pg.hasMore;
  const countMode = pg.countMode;
  return json({
    apiVersion: API_VERSION,
    data: window
      .map((c) => ({ company_token: c.token ?? null, company: c.name ?? null, open_postings: openOf(c.token) })),
    page: {
      limit,
      maxLimit: MAX_LIMIT,
      returned: window.length,
      matched: pg.matched,
      hasMore: more,
      // `ep` names the walk's order: "token" for a token-ordered walk, and
      // "count:<n>" for a count-ordered one (n = the last row's open
      // postings). The shape is shared with the other endpoints' cursors on
      // purpose, so one decoder validates all of them.
      nextCursor: pg.next ? encodeCursor(pg.next.ep, pg.next.id) : null,
      order: countMode ? "open_postings DESC, company_token ASC" : "company_token ASC",
    },
    // Named here for the same reason it is named on /v1/jobs: an employer
    // directory that silently omits one is a directory whose completeness a
    // consumer cannot reason about.
    // employersOmitted says whether this response could also drop the
    // employers of a withheld system that have their own tokens; false means
    // the list of them could not be read, so some may still appear.
    excludedSources: { sources: [...NO_REDISTRIBUTION_SOURCES], reason: NO_REDISTRIBUTION_REASON, employersOmitted: withheld !== null },
    // A limit above the cap, said (item 4).
    ...(limitCapped ? { disclosures: { limitCapped } } : {}),
    // OD16: the U.S. federal agencies, each credited as the employer of its
    // announcements, on a walk's first page (null on a later one, and null
    // with federalAgenciesUnavailable when they could not be counted).
    federalAgencies: agencies ? federalAgencyBlock(agencies, term) : null,
    ...(cursor || agencies ? {} : { federalAgenciesUnavailable: true }),
    // The figure's age is published rather than implied. This facet refreshes
    // at the end of a rotation pass, so it is minutes-to-hours old by design.
    // DATED BY THE PASS THAT COUNTED IT (S14X-274, ./facet-stamp.ts), never by
    // the row's updated_at, which the headline recount moves between passes
    // without recounting an employer. A pass whose facet query failed carries
    // the previous counts, and then asOf is when those were counted.
    asOf: countedAt(data?.v as Record<string, unknown> | null | undefined),
    countsCarried: countsCarried(data?.v as Record<string, unknown> | null | undefined),
    // A PUBLISHED NUMBER NAMES ITS DATE BASIS **AND** ITS POPULATION. The old
    // basis named only the refresh cadence, which is why a field called
    // open_postings could carry a count of every posting ever seen for that
    // token without anything on the response contradicting it.
    basis: openMap
      ? "open_postings = postings not withdrawn and dated within the last 30 days (the same rule /v1/jobs serves), counted by the board's refresh pass at asOf and refreshed at the end of each rotation pass; when countsCarried is true that pass could not recount them and kept the counts taken at asOf"
      : "open_postings unavailable: this cached facet pass did not compute the servable per-employer count, and the unfiltered count it does hold is not what this field means",
  }, 200, headers);
}

/**
 * POST /v1/fit — the résumé drop, as an endpoint. Reads the occupation out of
 * resumeText, searches the board for it (or for `q`), scores up to 20 results
 * against the résumé and returns them with fit, matched and missing terms.
 * FREE FAIR USE SINCE 2026-10-11 (owner decision): FIT_FREE_DAILY scored calls
 * a UTC day on a confirmed free key, the scorer's own ceiling (FIT_PAID_DAILY)
 * on a paid key or an account with a live paid plan (./fit-allowance.ts). Scoring
 * goes to job-fit, the scorer's own isolate — never to job-board, which shares
 * a worker pool with the ingest and answered 546 to readers for that reason.
 *
 * THE SCORER'S DAILY BUCKET IS THIS KEY'S, NOT THE RUNTIME'S. job-fit keys its
 * 24h allowance on x-forwarded-for, and an edge-to-edge fetch carries the
 * runtime's egress address — so every paying customer shared one 120/day row
 * and its exhaustion came back here as a 502 "retry shortly" that could not
 * succeed for a day. The call now names its bucket (x-rb-bucket: key:<id>)
 * under the service-role bearer job-fit requires before it trusts the name,
 * and a 429 from the scorer is a 429 to the customer, with the same code and
 * Retry-After shape their key's own limits use.
 */
async function fitResume(req: Request, headers: Record<string, string>, tier: string | null, apiKeyId: string | null) {
  // THE ALLOWANCE COUNTS SCORINGS, NOT CALLS (S14X-132). api_key_check has
  // already metered this call, and the free allowance is read back from that
  // count, so every outcome below that scores nothing gives its call back
  // through api_key_fit_unscored, which the allowance reader subtracts. The
  // give-back cannot fail the call: before its migration is applied the RPC
  // is missing, the error is logged, and the count stays what it was.
  let scored = false;
  try {
    return await fitResumeScored(req, headers, tier, apiKeyId, () => { scored = true; });
  } finally {
    if (!scored && apiKeyId && !isPaidKeyTier(tier)) await giveFitCallBack(apiKeyId);
  }
}

/** One give-back for a fit call that scored nothing. Logged and swallowed. */
async function giveFitCallBack(apiKeyId: string): Promise<void> {
  try {
    const { error } = await db().rpc("api_key_fit_unscored", { p_key_id: apiKeyId, p_endpoint: FIT_ENDPOINT });
    if (error) console.warn("[PUBLIC-API] fit give-back failed:", String(error.message ?? "").slice(0, 120));
  } catch (e) {
    console.warn("[PUBLIC-API] fit give-back threw:", e instanceof Error ? e.message.slice(0, 120) : String(e));
  }
}

async function fitResumeScored(
  req: Request, headers: Record<string, string>, tier: string | null, apiKeyId: string | null, markScored: () => void,
) {
  // Judged before the body is read: a refused key learns why without first
  // sending a résumé this call would not score.
  const gate = await fitAllowance(db(), tier, apiKeyId);
  if (!gate.open) return fitRefusal(gate, headers);
  let body: { resumeText?: unknown; q?: unknown; limit?: unknown; country?: unknown; remote?: unknown };
  try { body = await req.json(); } catch { return fail(400, "invalid_json", "Send a JSON body: { resumeText, q?, limit?, country?, remote? }.", headers); }
  // A body that parses but is no object (null, a number, a string, a list) is
  // the same refusal (debug D6-04): reading resumeText off null threw, and the
  // call answered 500 internal_error for the caller's own mistake.
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return fail(400, "invalid_json", "Send a JSON object: { resumeText, q?, limit?, country?, remote? }.", headers);
  }
  const resumeText = typeof body.resumeText === "string" ? body.resumeText.slice(0, 50000) : "";
  if (resumeText.trim().length < 100) return fail(400, "invalid_value", "resumeText must be at least 100 characters.", headers);
  const terms = resumeRoleTerms(resumeText, 4);
  const typedQ = typeof body.q === "string" && body.q.trim() ? body.q.trim().slice(0, 200) : "";
  const q = typedQ || (terms[0] ?? "");
  if (!q) {
    // Through json(), so a browser page can read it: CORS and the build (N1).
    return json({ apiVersion: API_VERSION, terms, query: null, data: [],
      note: "No occupation the scanner recognises appears in this résumé — pass q with a job title." }, 200, headers);
  }
  const limit = Math.max(1, Math.min(20, Number(body.limit ?? 20) || 20));
  // A COUNTRY IT CANNOT READ IS REFUSED (item 3), never a search scored
  // without it; a name binds its code from the same table as /v1/jobs. A
  // list of names or codes is read as one (["IE", "Germany"]), as the
  // connector reads it; any other shape (a number, an object, a list holding
  // one) is refused naming what it takes. Review 2026-11-22: country ["IE"]
  // was scored with no country at all, and no word said so.
  const sentCountry = body.country;
  if (
    sentCountry !== undefined && sentCountry !== null && typeof sentCountry !== "string" &&
    !(Array.isArray(sentCountry) && sentCountry.every((x) => typeof x === "string"))
  ) {
    return fail(400, "invalid_value", `country takes a code or a name as a string ("IE", "Ireland" or "IE,GB"), or a list of them; got ${JSON.stringify(sentCountry).slice(0, 60)}. ${COUNTRY_FIX}`, headers);
  }
  const fitCountry = sentCountry === undefined || sentCountry === null ? null : countryArg(sentCountry);
  if (fitCountry && fitCountry.errors.length) return fail(400, "invalid_value", `${fitCountry.errors.join(" ")} ${COUNTRY_FIX}`, headers);
  const startedAt = Date.now();
  const fitBody: Record<string, unknown> = { action: "list", limit, includeFacets: false, q,
    // A QUERY READ OUT OF A RÉSUMÉ IS NOT LOGGED (GP-NOLOG-2). The board
    // writes typed searches to its search log; a term taken from someone's CV
    // is not a search they typed, and Privacy says the CV is never stored.
    // job-board honours noLog only from a reader that proves it (x-rb-reader,
    // which board() sends). A query the caller typed keeps today's body.
    ...(typedQ ? {} : { noLog: true }),
    // The withheld source, asked to be left out (a2), and every posting
    // scored as /v1/jobs serves it, never one card per title (N5).
    excludeSources: [...NO_REDISTRIBUTION_SOURCES],
    groupSimilar: false,
    ...(fitCountry && fitCountry.codes.length ? { country: fitCountry.codes.join(",") } : {}),
    ...(body.remote === true ? { remote: true } : {}) };
  // THE BOARD NOT ANSWERING IS query_failed, as on /v1/jobs (debug D6-05),
  // never the catch-all 500 internal_error; nothing was scored, so the fit
  // allowance is given back by the caller's finally.
  let r: Record<string, unknown>;
  let jobs: Array<Record<string, unknown>>;
  try {
    r = await board(fitBody);
    jobs = (await fillProxiedPage(fitBody, r, startedAt, limit, 0)).rows;
  } catch (e) {
    console.error("[PUBLIC-API] fit board read failed:", String((e as Error)?.message ?? e).slice(0, 160));
    return fail(500, "query_failed", "The query could not be completed.", headers);
  }
  // DROPPED BEFORE SCORING, not after. This endpoint returns a job card per
  // row (title, employer, apply URL) exactly as /v1/jobs does, so it is a
  // redistribution path like any other; filtering here also means we never
  // spend the scorer's budget on a row the caller will not receive.
  // The federal gate too (OD16): an unlabelled federal row is neither scored
  // nor returned.
  // AND REFILLED (item 1): a page the gate thinned is read on, so the scorer
  // is handed `limit` servable postings whenever the board has them.
  const ids = jobs.map((j) => String(j.id)).slice(0, 20);
  let fits: Record<string, number | null> = {}, matched: Record<string, string[]> = {}, missing: Record<string, string[]> = {};
  if (ids.length) {
    const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    // A scorer that never answers (the 30 s timeout, a dropped connection) is
    // scorer_unavailable, as a scorer that answered badly is (debug D6-05).
    const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/job-fit`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json", apikey: anon,
        // The service bearer is what lets job-fit believe the bucket name.
        Authorization: `Bearer ${service}`,
        ...(apiKeyId ? { "x-rb-bucket": `key:${apiKeyId}` } : {}),
      },
      body: JSON.stringify({ action: "fit-batch", resumeText, ids }), signal: AbortSignal.timeout(30_000),
    }).catch(() => new Response(null, { status: 504 }));
    const f = await res.json().catch(() => ({}));
    if (res.status === 429) {
      // The scorer's bucket for THIS key is spent — a limit, not an outage.
      const limit = typeof f?.limit === "number" ? f.limit : 1000;
      return fail(429, "rate_limited", `This key's daily fit-scoring allowance (${limit} calls) is used; it resets 24 hours after the first scored call.`, { ...headers, "Retry-After": "3600" });
    }
    if (!res.ok || !f?.fits) return fail(502, "scorer_unavailable", "The fit scorer did not respond. Retry shortly.", headers);
    fits = f.fits; matched = f.matched ?? {}; missing = f.missing ?? {};
    // The scorer answered for these rows: this call is spent.
    markScored();
  }
  // A federal row carries what /v1/jobs gives it (v1Row), and the body names
  // OPM's credit with the date the board last read the feed.
  const fedOf = (j: Record<string, unknown>) => {
    if (!isFederal(j.source)) return {};
    const v = v1Row({ id: j.id, source: j.source, company: j.company, apply_url: j.applyUrl, first_seen: j.first_seen ?? null,
      closes_at: j.closes_at ?? null, who_may_apply: j.who_may_apply ?? null, hiring_paths: j.hiring_paths ?? null });
    return { closes_at: v.closes_at, who_may_apply: v.who_may_apply, hiring_paths: v.hiring_paths, federal: v.federal };
  };
  const credit = federalMeta(jobs.map((j) => ({ source: j.source, last_verified_at: typeof j.recheckedAt === "string" ? j.recheckedAt : null })));
  // HOW THE CALL WAS READ (L2), in /v1/jobs' shapes: the country as read, and
  // the board's own words about filters and terms it did not apply.
  const fitDisclosures: Record<string, unknown> = {
    ...(fitCountry && (Object.keys(fitCountry.read).length || fitCountry.notes.length)
      ? { countryRead: { read: fitCountry.read, ...(fitCountry.notes.length ? { notes: fitCountry.notes } : {}) } }
      : {}),
    ...(r.ignoredFilters !== undefined && r.ignoredFilters !== null ? { ignoredFilters: r.ignoredFilters } : {}),
    ...(r.droppedTerms !== undefined && r.droppedTerms !== null ? { droppedTerms: r.droppedTerms } : {}),
    excludedSources: { sources: [...NO_REDISTRIBUTION_SOURCES], reason: NO_REDISTRIBUTION_REASON },
  };
  // Through json(), so a browser page that passed the preflight can read the
  // answer it was counted for: CORS, the exposed headers and the build (N1).
  return json({
    apiVersion: API_VERSION, terms, query: q,
    ...credit,
    data: jobs.map((j) => ({ id: j.id, title: j.title, company: j.company, company_token: j.token, location: j.location,
      apply_url: j.applyUrl, fit: fits[String(j.id)] ?? null, matched: matched[String(j.id)] ?? [], missing: missing[String(j.id)] ?? [], ...fedOf(j) })),
    // Which allowance scored this call, and what is left of it today. null
    // limits mean the scorer's own per-key ceiling rather than the free one.
    allowance: fitAllowanceBody(gate),
    disclosures: fitDisclosures,
  }, 200, headers);
}

/** The fit gate for this key. The rule is ./fit-allowance.ts; this reads the three facts it needs. */
async function fitAllowance(client: SupabaseClient, tier: string | null, apiKeyId: string | null): Promise<FitGate> {
  const paid = isPaidKeyTier(tier);
  if (paid) return fitGate({ paid, plan: false, standing: null });
  if (!apiKeyId) return fitGate({ paid, plan: false, standing: null });
  let data: unknown = null;
  let failed = false;
  try {
    const r = await client.rpc("api_key_fit_allowance", { p_key_id: apiKeyId, p_endpoint: FIT_ENDPOINT });
    data = r.data;
    if (r.error) {
      failed = true;
      console.error("[PUBLIC-API] fit allowance read failed:", String(r.error.message ?? "").slice(0, 160));
    }
  } catch (e) {
    failed = true;
    console.error("[PUBLIC-API] fit allowance read threw:", e instanceof Error ? e.message.slice(0, 160) : String(e));
  }
  const standing = fitStandingFrom(data, failed);
  // A live paid plan, by the key's ACCOUNT. A read that fails is no plan
  // (accountProStanding answers known:false with nothing unlocked), and the
  // free allowance still applies.
  const plan = standing?.userId ? (await accountProStanding(client, standing.userId)).pro : false;
  return fitGate({ paid, plan, standing });
}

/** A refused fit call, with the reason a machine can branch on. */
function fitRefusal(gate: Extract<FitGate, { open: false }>, headers: Record<string, string>): Response {
  if (gate.reason === "spent") {
    return fail(402, "fit_allowance_used",
      `This key's free fit allowance (${gate.limit} scored calls a UTC day) is used; it resets at midnight UTC. Fit scoring at volume is part of the planned Builder API, which is not on sale yet: ${BUILDER_URL}`,
      { ...headers, "Retry-After": String(secondsToMidnightUtc()) });
  }
  if (gate.reason === "unconfirmed") {
    return fail(403, "confirmed_key_required",
      `POST /v1/fit scores ${gate.limit} calls a UTC day on a free key whose email address was confirmed. This key was not issued through a confirmed link and its account has not proven its mailbox. Get a key at https://resumebooster.work/data-api (we email you a link).`,
      headers);
  }
  return fail(503, "fit_allowance_unavailable", "This key's fit allowance could not be read just now. Retry shortly.", { ...headers, "Retry-After": "30" });
}

/** The allowance block a scored call and /v1/usage both report. */
function fitAllowanceBody(gate: FitGate): Record<string, unknown> {
  if (gate.open && gate.basis !== "free") {
    return { basis: gate.basis, dailyLimit: FIT_PAID_DAILY, usedToday: null, leftToday: null, note: `Scored under the scorer's own per-key ceiling of ${FIT_PAID_DAILY} calls a day, not the free allowance.` };
  }
  if (gate.open) return { basis: "free", dailyLimit: gate.limit, usedToday: gate.used, leftToday: gate.left };
  if (gate.reason === "spent") return { basis: "free", dailyLimit: gate.limit, usedToday: gate.used, leftToday: 0 };
  if (gate.reason === "unconfirmed") {
    return { basis: "none", dailyLimit: 0, usedToday: gate.used, leftToday: 0, note: "Fit scoring needs a key whose email address was confirmed, or a paid key." };
  }
  return { basis: "unknown", dailyLimit: null, usedToday: null, leftToday: null, note: "The fit allowance could not be read just now." };
}

/**
 * "HOW FRESH, AND FROM WHICH SYSTEMS" IS THE FIRST QUESTION A BUYER ASKS.
 *
 * The board's own status action has answered it for months — measured
 * re-verification age, per-source description and stated-date coverage, and
 * which vendors are quarantined — and none of it reached the endpoint people
 * pay for. A customer evaluating this dataset could see how MANY postings there
 * are and nothing about how well any hiring system is actually covered.
 *
 * THREE READS, NOT SEVEN. Each of the three additions is a single indexed row
 * read, and the two meta rows come back in ONE query. The expensive aggregates
 * behind them were moved off the request path in 20260806120000 precisely
 * because they had outgrown their timeouts; this endpoint reads the rollup they
 * write, exactly as job-board's status does, and never recomputes anything.
 *
 * AND EVERY NUMBER SAYS WHAT IT MEASURES, because two of them are easy to
 * misread in a way that flatters us:
 *
 *   * freshness is the age of our LAST RE-CHECK of an employer's feed. It is
 *     not the age of a posting, and this repo has already published a discovery
 *     stamp as a posting age once ("2.8d median") and had a reader catch it.
 *
 *   * the per-source totals stand on `missing_since IS NULL` and NOT on the
 *     30-day window — that is how the rollup computes them. So they sum to
 *     MORE than livePostings and LESS than trackedPostings, and a customer who
 *     divided one by the other without being told would get a coverage figure
 *     whose halves describe different populations. That exact defect (a
 *     numerator and denominator over different populations) shipped on the
 *     board's own coverage block and inflated every fraction by 1.5-3%.
 */
async function stats(client: SupabaseClient, headers: Record<string, string>) {
  // THREE READS, because the figures live in three places and a customer cannot
  // reproduce what the product publishes from only one of them. The lifecycle
  // block below is the closure log — the part of this dataset a scraper-based
  // competitor structurally cannot have — and until now it was on the website
  // and absent from the paid API.
  const [metaRes, cacheRes, rollupRes] = await Promise.all([
    client.from("job_board_meta").select("k, v, updated_at").in("k", ["refresh", "vendor_breaker"]),
    client.rpc("get_stats_cache"),
    // One row per key, world-readable, written by the job-board-stats-rollup
    // cron. Its schedule is not typed here or in the basis (NB-32): each block
    // carries the computed_at of the row it was read from.
    client.from("job_board_stats_rollup").select("k, v, computed_at").in("k", ["freshness", "date_coverage", "desc_coverage"]),
  ]);
  const metaRows = (metaRes.data ?? []) as Array<{ k: string; v: unknown; updated_at?: string }>;
  const meta = (k: string) => metaRows.find((r) => r.k === k) ?? null;
  const rollupRows = (rollupRes.data ?? []) as Array<{ k: string; v: unknown; computed_at?: string }>;
  const rollup = (k: string) => rollupRows.find((r) => r.k === k) ?? null;
  // A FAILED READ IS NOT AN EMPTY BOARD. Every block below is null when its row
  // is missing, and the error is logged rather than served as a zero — a zero
  // here would read as "no system carries descriptions", which is the shape of
  // wrong number this file exists to refuse.
  if (metaRes.error || rollupRes.error) {
    console.warn("[PUBLIC-API] /v1/stats partial read:", (metaRes.error ?? rollupRes.error)?.message?.slice(0, 160));
  }
  const data = meta("refresh");
  const v = (data?.v ?? {}) as {
    total?: number;
    coverage?: { open?: number; tracked?: number; openAt?: string };
    companiesFacet?: unknown[];
    companiesOpenCount?: number;
    refreshedAt?: string;
    facetsCarried?: boolean;
    facetsCarriedAt?: string;
  };
  // `v.total` IS NOT THE LIVE COUNT, and publishing it as one overstated the
  // API by ~150,000 postings (707,247 against 556,306 servable). Its own
  // comment in job-board calls it inflated — "includes just-pruned orphans
  // until the next pass recomputes". The board's page learned this and
  // publishes coverage.open, an exact count of rows a caller can actually
  // reach; the API was still quoting the raw number.
  //
  // Both figures are now published under names that say which is which, the
  // same split the jobs page makes: livePostings is what /v1/jobs can return,
  // trackedPostings is the corpus including postings since withdrawn.
  const cache = (cacheRes.data ?? null) as { ghost_stats?: Record<string, unknown>; fill_curve?: unknown; computed_at?: unknown } | null;
  const ghost = cache?.ghost_stats ?? null;
  // THE CLOSURE INDEX IS DATED BY ITS OWN RUN (S14X-160). refresh_stats_cache
  // copies ghost_stats in as row_to_json(get_ghost_job_index_stats()), and
  // that function's columns include computed_at: when refresh_ghost_stats
  // computed the index, on its own hourly cron (20261109122000), before the
  // cache's run copies it. This endpoint used to date lifecycle with the
  // cache root instead (on 2026-11-15, 03:27 for an index computed at 03:05),
  // and a copy the cache kept from an earlier run when the arm failed (named
  // in stale_parts) was dated as fresh. lifecycle.asOf is the part's own
  // stamp; the root dates it only while the part has no stamp and is not
  // named stale, and carriedForward says when the copy was kept.
  const cacheAsOf = typeof cache?.computed_at === "string" ? cache.computed_at : null;
  const staleParts = Array.isArray((cache as { stale_parts?: unknown } | null)?.stale_parts)
    ? ((cache as { stale_parts: unknown[] }).stale_parts)
    : [];
  const ghostKept = staleParts.includes("ghost_stats")
    || (Array.isArray(ghost?.stale_parts) && (ghost!.stale_parts as unknown[]).length > 0);
  const ghostOwnAt = typeof ghost?.computed_at === "string" && ghost.computed_at !== "" ? ghost.computed_at : null;
  const ghostAsOf = ghostOwnAt ?? (staleParts.includes("ghost_stats") ? null : cacheAsOf);
  // FROM THE CACHE, NOT FROM A LIVE CALL. get_category_fill_curve is a windowed
  // scan over closures, exits and live postings across every category, and on
  // 2026-09-27 it began exhausting its own 60 s statement_timeout on the REST
  // path; running it inside a paid request would put that on the hot path of
  // an endpoint that is otherwise three cheap reads. It rides the hourly
  // refresh_stats_cache run beside ghost_stats, and is absent — not empty —
  // until that run publishes the key.
  //
  // THE ARM THAT WRITES IT IS BUILT TO FAIL ALONE: when the curve times out the
  // other keys still refresh and the previous rows are kept under their own
  // earlier stamp, named in stale_parts. So the part is read by a normaliser
  // that accepts either storage shape (a bare array, or {computed_at, rows})
  // and answers with the rows, the stamp THOSE rows carry, and whether they
  // were carried forward — the earlier one-line read dated the block with the
  // cache root's stamp, which is exactly the silently-old figure the basis
  // strings on this endpoint exist to forbid.
  //
  // A deprecation notice that redirects a paying caller to a field which is
  // not in the payload is strictly worse than no notice, so the basis string
  // below is written twice — once naming the replacement, once not — and which
  // one ships is decided by whether the replacement is actually served.
  const fillCurve = fillCurveFromCache(cache);
  const hasFillCurve = fillCurve !== null;
  const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);
  const open = typeof v.coverage?.open === "number" ? v.coverage.open : null;
  const tracked = typeof v.coverage?.tracked === "number" ? v.coverage.tracked : null;

  // ── PER-SOURCE COVERAGE, from the rollup the board reads ────────────────
  //
  // Both rows are jsonb arrays written by refresh_job_board_stats(), each
  // element {source, total, dated|described}. The percentages are rounded
  // EXACTLY as job-board's status rounds them, so a customer comparing the two
  // surfaces never finds them a point apart over a rounding rule.
  const cov = <T extends Record<string, unknown>>(key: string): { rows: T[]; asOf: string | null } | null => {
    const row = rollup(key);
    if (!row || !Array.isArray(row.v)) return null;
    return { rows: row.v as T[], asOf: row.computed_at ?? null };
  };
  const descRaw = cov<{ source: string; total: number; described: number }>("desc_coverage");
  const dateRaw = cov<{ source: string; total: number; dated: number }>("date_coverage");
  const freshRow = rollup("freshness");
  const quarantined = (((meta("vendor_breaker")?.v ?? {}) as { quarantined?: unknown }).quarantined ?? []) as unknown[];

  return json({
    apiVersion: API_VERSION,
    data: {
      // Null rather than a fallback to v.total: a wrong number with a confident
      // name is worse than an absent one, and this endpoint just proved it.
      livePostings: open,
      trackedPostings: tracked,
      // A SERVING-FILTERED NUMERATOR MUST NOT SIT BESIDE AN UNFILTERED
      // DENOMINATOR. This was companiesFacet.length — the length of the
      // UNFILTERED token grouping, which includes boards whose every posting
      // has been withdrawn or aged past the freshness window — published one
      // line under livePostings, which applies both predicates. It is now the
      // count of boards with at least one open posting, taken in the same pass
      // as livePostings, and null when that pass did not compute it.
      companies: typeof v.companiesOpenCount === "number" ? v.companiesOpenCount : null,
      // Dated by the pass that counted it (S14X-274), the same stamp
      // /v1/companies carries, and marked when that pass carried it.
      companiesAsOf: typeof v.companiesOpenCount === "number" ? countedAt(v as Record<string, unknown>) : null,
      companiesCarried: countsCarried(v as Record<string, unknown>),
      // AND IT NAMES ITS POPULATION, because the noun is not exact and the
      // inexactness is knowable: one employer can run several boards (PwC
      // ships five Workday sub-sites; 76 such employers in the top 1,500), and
      // the display-name fold that merges them happens after this count. So
      // this is a floor on employers and an exact count of boards.
      companiesBasis:
        "Distinct company job boards with at least one open posting, under the same two rules as livePostings (not withdrawn, dated within the last 30 days), counted in the pass named by companiesAsOf (companiesCarried is true when that pass kept an earlier count). A count of BOARDS, not of employers: an employer running several boards is counted once per board, so this is a floor on the number of employers.",
      freshnessWindowDays: FRESH_WINDOW_DAYS,
      // A COUNT A CALLER CANNOT WALK MUST SAY SO. Every figure on this
      // endpoint is the BOARD's — the same numbers the website publishes —
      // and the board serves a hiring system whose rows this API may not
      // redistribute. So livePostings, companies and every per-source row
      // below stand on a population that is WIDER than what /v1/jobs can
      // return, by exactly these sources. Stated rather than silently
      // subtracted: a customer reconciling a row walk against livePostings
      // would otherwise find a gap and have no name for it.
      notRedistributed: {
        sources: [...NO_REDISTRIBUTION_SOURCES],
        reason: NO_REDISTRIBUTION_REASON,
        appliesTo: ["/v1/jobs", "/v1/jobs/{id}", "/v1/changes", "POST /v1/fit"],
        note: "These sources are counted in every figure on this endpoint, because these are the board's own statistics, and are absent from every row the endpoints above return. Naming one in ?source= answers HTTP 451. U.S. federal announcements (usajobs) are counted here too and served by those endpoints once the agency's who-may-apply statement is stored, so a row walk can also fall short by the federal announcements not yet labelled.",
      },
      // THE CLOSURE LOG, PUBLISHED. Every figure here is the one the site shows,
      // read from the same cache, so an API customer and a reader of the page
      // can arrive at the same numbers — which is the whole claim the product
      // makes about its data. Each is null rather than guessed when absent.
      lifecycle: ghost
        ? {
            closuresLogged90d: num(ghost.closed_90d),
            // WHICH CLOSURES, NAMED. This figure carried neither a
            // `superseded` test nor a `suspect` test until 20260906094000 put
            // both into the cache arm that builds it, so it was the one closure
            // count in the system that published a dark feed's several hundred
            // logged removals as takedowns while every other surface dropped
            // them. It now excludes both. It still cannot apply the retroactive
            // proxy the curve RPCs use on unstamped history — that needs a
            // per-employer open-roles denominator and this is one board-wide
            // count — so it remains the loosest of our closure figures by
            // exactly that much, and says so rather than leaving a caller to
            // discover it by subtraction.
            // EVENTS, NOT ROLES (S14X-192): a posting that came down, came
            // back and came down again is two events here.
            closuresLogged90dBasis:
              "Closure events over the window (a posting that came down more than once counts each time): same-title re-listings are excluded, and so are batches the collector flagged as a suspect feed when it wrote them. It is still looser than the per-employer and per-field fill figures, which additionally drop batches identifiable as collection failures only in hindsight (the history written before batch stamping shipped). Where the two disagree, this number is the larger. It is a count, not a rate, and not a time-to-fill.",
            medianDaysOpen: num(ghost.median_days_open),
            // A PUBLISHED FIELD IS NOT SILENTLY DROPPED — IT IS QUALIFIED.
            //
            // medianDaysToClose is a censored median and has never been a
            // time-to-fill. The board drops a posting once its stated date
            // passes 30 days, so a role that stays up longer leaves the corpus
            // instead of being recorded as closed, and the median is taken over
            // whatever survives that cut. Measured 2026-09-06, eighteen
            // categories spanning nursing, law, retail and ML research agreed
            // to within 1.4 days across ~600k closures — the number describes
            // our retention cap, not the labour market.
            //
            // Removing the key outright would break every existing integration
            // reading it, so it stays, with a basis string that says what it
            // is, exactly as feedFreshness does for its own easily-misread
            // number. The replacement is fillCurve below.
            medianDaysToClose: num(ghost.median_days_to_close),
            medianDaysToCloseBasis:
              "DEPRECATED, and censored by construction. Median days from the company's stated post date to the posting leaving the feed, taken over closures only. Postings that outlive the board's 30-day freshness cap leave the corpus rather than being recorded as closed, and postings still open are absent entirely, so the slowest outcomes are dropped from the sample rather than censored within it. The support is bounded above at 30 days, which pins this figure near 15 regardless of how an employer hires. Do not read it as time-to-fill."
              + (hasFillCurve
                ? " Use fillCurve below instead."
                : " Its replacement is the Aalen-Johansen fill curve published on the site's field table; this endpoint does not serve it yet, and fillCurve is null until it does. Do not build on this number in the meantime."),
            // THE HONEST REPLACEMENT — Aalen-Johansen cumulative incidence by
            // category (docs/hiring-health-model.md §4): the share of a field's
            // roles off the board by day 14, with re-listings held out as a
            // competing event and with roles still open, plus roles that passed
            // the cap, counted as censored observations rather than deleted.
            //
            // Served from the same hourly cache the website reads, so an API
            // customer and a reader of the page arrive at the same numbers.
            // Null — never [] and never a zero — until that cache carries the
            // key: an empty array here would read as "no field has a measurable
            // fill rate", which is a different and false claim.
            fillCurve: fillCurve
              ? {
                  horizonDays: 14,
                  windowDays: num((fillCurve.rows[0] ?? {}).window_days),
                  basis:
                    "Aalen-Johansen cumulative incidence of a genuine fill by day 14, measured from the employer's own stated post date and from no other date. WHICH ROLES ARE ADMITTED (since 20261012122000): the 14-day pool holds only roles on job boards read in full that have a watch floor (the date from which takedowns there are observed), posted after that floor, each entering at the later of when we first saw it and the floor, so a role already up when watching began is counted from the floor (delayed entry); nAtRisk14 counts the roles in that pool and admittedBoards14 the boards it pools. admittedBoards30 counts the boards admitted to the field's day-30 figure (shown on the site's field table, not served here): a board read in full with a watch floor that logged at least five takedowns, in any field, in the 90 days before the cohort window. A field's figure therefore speaks for the boards it admits, not for every posting in the field. Postings still open, and postings that passed the 30-day freshness cap, are right-censored rather than excluded; same-title re-listings are a competing event, not a fill. fillRate14Lo/Hi is a 95% interval from Greenwood's formula on the event-free survival, carried across by the observed fill share — an APPROXIMATION, exact only where that share is constant over the window. relistRate14 and any churn figure are FLOORS: the collector logs at most one re-list per role title per company per 24h. sufficient is the render gate (at least 25 roles at risk at day 14, at least 5 observed fills, CI half-width at most 0.15); datedCoverage is reported separately and says what share of that field's roles carry a company-stated date, so a caller can decide what the figure speaks for. medianDaysToFill is min{t <= 30 : R(t) >= 0.5}, read off the FILL cumulative incidence and not off the event-free survival: it is the day half of a field's roles have been genuinely filled, and re-listings do not move it. It is null whenever medianCensored is true, meaning the fill incidence never reached one half inside the 30 days we can observe and no median exists inside our record — a bound, never a number. medianCensored is a finding, not an absence, on every row of this endpoint: the category estimator returns a row only where at least p_min_n observations back it. asOf is when THESE rows were computed by the hourly refresh, which can be earlier than the cache around them: when carriedForward is true the last refresh could not recompute the curve inside its budget and kept the previous rows, and asOf is that earlier run's stamp.",
                  // THE PART'S OWN STAMP, NOT THE CACHE ROOT'S. A curve carried
                  // forward from an earlier run is older than the ghost_stats
                  // beside it, and dating it with the root would publish it as
                  // fresh. The site prints the same stamp on the field table.
                  asOf: fillCurve.asOf,
                  carriedForward: fillCurve.carriedForward,
                  data: fillCurve.rows.map((r) => ({
                    category: String(r.category),
                    nAtRisk14: num(r.n_at_risk_14),
                    fills14: num(r.fills_le_14),
                    fillRate14: num(r.fill_rate_14),
                    fillRate14Lo: num(r.fill_rate_14_lo),
                    fillRate14Hi: num(r.fill_rate_14_hi),
                    relistRate14: num(r.relist_rate_14),
                    stillOpen14: num(r.still_open_14),
                    // medianDaysToFill, AND IT IS NOW WHAT IT MEASURES.
                    //
                    // This shipped as medianDaysOffBoard against the frozen
                    // contract's min{ t <= 30 : S(t) <= 0.5 }: S is the
                    // survival free of BOTH competing events, so the day it
                    // crosses one half is the day half the roles have LEFT the
                    // board — filled or re-listed. A field with R(8) = 0.28 and
                    // X(8) = 0.24 crosses at t = 8 while only 28% has filled,
                    // and calling that a time-to-fill sells churn plus fills as
                    // one number. The renaming was the honest response while
                    // the SQL still computed the S-form.
                    //
                    // BOTH MIGRATIONS THEN CHANGED THE ARITHMETIC, deliberately
                    // departing from that contract so the column's name could
                    // be true: min(tt) FILTER (WHERE tt <= 30 AND r_cif >= 0.5)
                    // — the median of the FILL cumulative incidence
                    // (20260906091000:490, 20260906092000:377). Relists no
                    // longer move it. 20260906091000:138 makes the wording a
                    // rule rather than a preference: every renderer says half
                    // the roles are FILLED by day N, and any API field that
                    // mirrors the column moves with it. This is that field.
                    //
                    // Renaming an API field is normally a breaking change; it
                    // was safe exactly here because fillCurve had never served a
                    // value — stats_cache.fill_curve was unwritten until
                    // 2026-09-27 (docs §11 defect 6), so this object was null on
                    // every request and no integration could have been reading
                    // the old spelling. The rename shipped before the arm did,
                    // so the first rows ever served carry this name only.
                    medianDaysToFill: num(r.median_days_to_fill),
                    // TRUE means "survival had not reached one half inside 30
                    // days". Read straight through, and that is safe HERE and
                    // only here: get_category_fill_curve is an inner join with
                    // `obs_n >= max(p_min_n, 25)`, so every row it returns is
                    // backed by hundreds of observations and `median_censored`
                    // is always a finding rather than an absence. The
                    // per-company RPC is the one where this is unsafe — it
                    // selects from unnest(p_tokens) and LEFT JOINs, so a token
                    // we have never tracked comes back with `(med IS NULL)`
                    // TRUE, publishing "more than half its roles were still up
                    // at 30 days" about an employer we hold zero rows for. No
                    // endpoint here serves that function; any that ever does
                    // must gate on `sufficient` first. See
                    // docs/hiring-health-model.md 11.5.
                    medianCensored: r.median_censored === true,
                    datedCoverage: num(r.dated_coverage),
                    sufficient: r.sufficient === true,
                    // How many boards each figure pools (S14X-277): null on
                    // a row written before the admission rule, never zero.
                    admittedBoards14: num(r.admitted_boards_14),
                    admittedBoards30: num(r.admitted_boards_30),
                  })),
                }
              : null,
            observedDays: num(ghost.observed_days),
            statedPostDateCoveragePct: num(ghost.posted_coverage_pct),
            companiesTracked: num(ghost.total_companies),
            asOf: ghostAsOf,
            carriedForward: ghostKept,
          }
        : null,
      // HOW FRESH — and it is OUR re-check cadence, not a posting's age.
      // Measured across every employer feed behind a live posting: minutes
      // since we last re-read that feed and compared it to what we hold. A
      // posting's own age is posted_at, which the coverage block below reports
      // per source; conflating the two is how "2.8 days" once got published as
      // the median age of an open posting.
      // Built by ./feed-freshness.ts (item 9), which answers byte for byte
      // what this block answered, so the search answers and this one share
      // one reading of the row.
      feedFreshness: statsFeedFreshness(freshRow),
      // FROM WHICH SYSTEMS, and how complete each one is. Null, never an empty
      // array, when the rollup row is missing: [] would read as "no sources".
      bySource: {
        // The population line is not decoration. These totals do NOT carry the
        // 30-day window, so they sum above livePostings and below
        // trackedPostings, and any ratio a customer builds from them has to
        // stand on this denominator rather than on the headline count.
        population: "postings the employer has not withdrawn (missing_since IS NULL), WITHOUT the 30-day serving window — so these totals sum to more than livePostings and less than trackedPostings.",
        descriptionCoverage: descRaw
          ? {
              asOf: descRaw.asOf,
              basis: "described = the posting has a stored description at all. It is the exact complement of what the description sweep selects, so total - described is that source's sweep backlog. It is NOT a claim about description length or quality.",
              data: descRaw.rows.map((r) => ({
                source: r.source,
                total: Number(r.total),
                described: Number(r.described),
                describedPct: Number(r.total) ? Math.round((100 * Number(r.described)) / Number(r.total)) : 0,
              })),
            }
          : null,
        statedDateCoverage: dateRaw
          ? {
              asOf: dateRaw.asOf,
              basis: "dated = the EMPLOYER stated a posting date (posted_at is not null). first_seen — when we discovered the posting — is never counted here, because a discovery stamp is not a posting age.",
              data: dateRaw.rows.map((r) => ({
                source: r.source,
                total: Number(r.total),
                dated: Number(r.dated),
                datedPct: Math.round((100 * Number(r.dated)) / Math.max(Number(r.total), 1)),
              })),
            }
          : null,
        // A SOURCE NOT BEING RE-CHECKED IS THE THING A BUYER MOST NEEDS TOLD.
        // Quarantine trips when a vendor's feeds start returning zero at a high
        // rate: its boards are then SKIPPED rather than pruned, so its postings
        // are neither re-verified nor withdrawn — they simply age out of the
        // window. The rows stay honest; the cadence behind them does not.
        quarantined: {
          sources: quarantined.filter((x): x is string => typeof x === "string"),
          meaning: "The board's circuit breaker has these hiring systems' feeds returning empty too often, so their boards are skipped rather than pruned. Their existing postings are not being re-verified and are not being withdrawn; they age out of the 30-day window instead.",
        },
      },
    },
    asOf: v.coverage?.openAt ?? v.refreshedAt ?? data?.updated_at ?? null,
    basis: "livePostings is an exact count of postings /v1/jobs can return (live, inside the 30-day window), recounted every ~15 minutes. trackedPostings includes postings the employer has since withdrawn. feedFreshness and bySource come from a rollup and each carries its own asOf — the per-source totals stand on a wider population than livePostings, named in bySource.population.",
  }, 200, headers);
}
