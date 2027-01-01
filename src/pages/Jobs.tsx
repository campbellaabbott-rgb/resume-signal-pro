// Live job board. Postings come from each company's OFFICIAL public
// job-board feed (Greenhouse / Lever / Ashby) via the job-board edge
// function — never scraped. Two honest actions per posting: scan your
// resume against it (JD handoff → the home scanner), or apply on the
// company's own site. We never fake an in-house "apply".

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
// The same structured salary parser the edge uses (pure TS, no Deno deps) —
// the detail panel parses the posting's stated pay client-side to compare it
// against the field's live benchmark in the SAME currency, never across.
import { parseSalaryStructured } from "../../supabase/functions/_shared/salary-extract";
// THE SAME PREDICATE THE NIGHTLY RUNNER RANKS BY, not a second copy of it.
// `SENDABLE_VENDORS` is already a hand-maintained mirror of the worker's
// adapters (kept honest by sendable-mirror.test.ts); a third copy in the app
// bundle would be a third thing to forget. Pure TS with no Deno imports, the
// same reason the salary parser above is imported straight out of _shared.
import { isSendableVendor } from "../../supabase/functions/_shared/apply-automation";
// THE SAME PLACE VOCABULARY THE SEARCH SIDE EXPANDS WITH, imported read-only.
// displayLocation uses these tables for exactly one decision — whether a short
// all-caps token that opens a location line is a province/metro/country
// abbreviation or an internal org code — so a place the FILTER understands can
// never be tidied off the card as junk. Pure data, no Deno imports, same
// reason the salary parser above comes straight out of _shared.
import { STATE_ALIASES, METRO_ALIASES } from "../../supabase/functions/_shared/location-terms";
// Two statements from one module, deliberately: ats-coverage-counts.test.tsx
// pins the serving-list import line by spelling, and the label map below needs
// the full carried set the same file exports.
//
// TWO QUESTIONS, TWO LISTS, AND THEY ARE NOT THE SAME LIST. The vendor menu
// and the "Sources:" sentence both answer "where do the postings on this page
// come from", so both read the SERVING set: a source the board holds no rows
// for is a menu entry that filters to an empty page, and a sentence naming an
// inventory that is not there. The label map answers a different question —
// "what is this row's source called" — and it keeps every carried entry,
// because an already-shared link carrying a dormant source must still render a
// name rather than a raw column value.
import { ALL_BOARD_SOURCES, SERVING_SOURCES } from "@/config/ats-vendors";
import { SERVING_SOURCE_LIST } from "@/config/ats-vendors";
import { MultiSelectFilter } from "@/components/board/MultiSelectFilter";
import { markDeadForRobots, clearDeadForRobots } from "@/lib/seo-robots";
import { writeWithDigestLocale } from "@/lib/saved-search-locale";
import { alreadyFollowing, watchBoards } from "@/lib/follow-company";
import { BOARD_BUDGET_ERROR, boardBudgetRefusal, httpStatusOf, liftBoardPassRefusal, markBoardBudgetRefused, readBoardBudgetRefusal, useBoardBudgetRefusal } from "@/lib/board-budget";
import { BoardBudgetNotice } from "@/components/jobs/BoardBudgetNotice";
import { Link, useLocation, useNavigate, useNavigationType, useParams } from "react-router-dom";
import { companyLanderPath } from "@/lib/public-href";
import { landerManifestSettled, loadLanderManifest, useCompanyBoardHref, usePooledBoards } from "@/lib/seo/lander-manifest";
import { SESSION_CURVE_MEMO, cachedCurves, curveChunks, rememberCurves, type CurveMemo } from "@/lib/board-curve-memo";
import { bakedCompanyPrimary } from "@/lib/prerendered-head";
import type { BoardJob, FillCurve } from "@/lib/board-job";
import { foldName } from "../../supabase/functions/job-board/search-routing";
import { useTranslation } from "react-i18next";
import { Activity, AlertTriangle, ArrowLeftRight, Bell, Bookmark, BookmarkCheck, Bot, Briefcase, ChevronDown, Clock, Compass, Copy, ExternalLink, FileText, Flag, Link2, Loader2, MapPin, MessageSquare, RefreshCw, Search, ShieldCheck, SlidersHorizontal, Sparkles, Target, Upload, Info} from "lucide-react";
import { SEO } from "@/components/seo/SEO";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { ApplicationAnswers, REAL_QUESTION_PREFIXES } from "@/components/apply/ApplicationAnswers";
import { CompanyClaim } from "@/components/jobs/CompanyClaim";
import { CompanyIntelPanel } from "@/components/jobs/CompanyIntelPanel";
import { CompanyPerks } from "@/components/jobs/CompanyPerks";
import { PublicCompanyCard } from "@/components/jobs/PublicCompanyCard";
import { EmployerContext, fmtMoney } from "@/components/jobs/EmployerContext";
import { cardAgeText } from "@/components/jobs/listing/listing-text";
import { HIRING_RECORD_GATE_COPY, LAP_BUCKET, LAP_MODE_BUCKETS, feedReadStatable, hiringRecordGate, type HiringRecordRefusal } from "@/lib/hiring-record-gate";
import { datedHeadcount } from "@/lib/headcount";
import { SavedSearchPills } from "@/components/jobs/SavedSearchPills";
import { LayoffFilingChip, LayoffFilingLine, layoffHidesForCountry, useEmployerLayoffFilings, useEmployerLayoffFilingsAll } from "@/components/jobs/LayoffFilingLine";
import { CompanyLanderAccordion, CompanyLanderEmpty, CompanyLanderHeader, CompanyLanderRail, CompanyResultsLine, CompanySimilarAfterFirstPage, useCompanyProfile, useRailSettled, useSettledFor } from "@/components/jobs/company/CompanyLander";
import type { HiringRecordInput } from "@/components/jobs/company/HiringRecordCard";
import { buildLanderModel, headerHiringState, isUsajobsBoard, FEDERAL_LISTING_RESULT_CAP, type OpenRolesValue as LanderOpenRoles } from "@/lib/company/lander-model";
import { companyBoardHead, fieldBoardHead, jobsBoardHead, type HeadT } from "@/lib/seo/board-heads";
import { count as fmtCount } from "@/lib/format";
import { readTextFile } from "@/lib/resumeText";
import { VERIFY_ON_VIEW_AFTER_HOURS } from "@/lib/seo/source-copy";
import { keyBelongsToALayer } from "@/lib/board-keys";
import { tPlural } from "@/lib/company/plural";
import { bakedLanderName, cachedLanderName, rememberLanderName } from "@/lib/display-name";
import { zeroPageHead, type HeaderHiringStateLine } from "@/components/jobs/company/CompanyHeader";
import { JobCard, type UnscoredFitReason } from "@/components/jobs/listing/JobCard";
import { PostingDetail } from "@/components/jobs/listing/PostingDetail";
import { PostingSheet } from "@/components/jobs/listing/PostingSheet";
import type { ListingServed } from "@/components/jobs/listing/LiveStatus";
import type { PostingMenuActions } from "@/components/jobs/listing/PostingMenu";
import { FilterBar, type FilterBarValue } from "@/components/jobs/FilterBar";
import { HowApplyingWorks } from "@/components/jobs/HowApplyingWorks";
import { applySystem, cleanApplyUrl } from "@/lib/listing/apply-url";
import { listingEmployer } from "@/lib/listing/employer";
import { listingAge, readerTimeZone } from "@/lib/listing/age";
import { displayLocation as listingDisplayLocation, searchedAsPlaces } from "@/lib/listing/location";
import { outOfReach, resumeSearchPlace, THIN_POOL } from "@/lib/card-place";
import { parseFailureCopy } from "@/lib/parse-failure-copy";
import { postingJsonLd, postingPagePath } from "@/components/jobs/posting-page";
import { useBakedPostingPath } from "@/lib/seo/posting-manifest";
import { LcaFiledWagesLine } from "@/components/jobs/LcaFiledWagesLine";
import { EmployerLcaFiledWagesLine } from "@/components/jobs/LcaFiledWagesLine";
import { OntarioEsaDisclosures } from "@/components/jobs/OntarioEsaDisclosures";
import { employerCtxKey, getEmployerCtx, type EmployerCtx } from "@/lib/employer-context";
import { postingSource } from "@/lib/employer-key";
import { collidedBoards, isCollidedToken } from "@/lib/board-collisions";
import { BoardCollisionNotice } from "@/components/jobs/BoardCollisionNotice";
import { SimilarCompanies, similarFootPlacement } from "@/components/jobs/SimilarCompanies";
import { OlderRolesStillOpen } from "@/components/jobs/OlderRolesStillOpen";
import { BoardLanderLinks } from "@/components/jobs/listing/BoardLanderLinks";
import { JobAlertSignup, ShareSearchLink, type JobAlertParams } from "@/components/jobs/JobAlertSignup";
import { JOB_ALERT_ALL_FILTERS_ON } from "../../supabase/functions/job-alerts/all-filters-switch";
import { useHoldBakedPage } from "@/lib/hold-baked-page";
import type { TailoredResumeContent } from "@/components/TailoredResumeModal";
import { Suspense, lazy } from "react";
// Loaded on the first press that drafts one (PERF-03): a company page, a field
// lander and /jobs no longer download the dialog to paint and hydrate, as the
// scanner (Index.tsx) already does.
const TailoredResumeModal = lazy(() => import("@/components/TailoredResumeModal").then((m) => ({ default: m.TailoredResumeModal })));
import { supabase } from "@/integrations/supabase/client";
import { addDeviceSavedJob, readDeviceSavedJobs, removeDeviceSavedJob, subscribeDeviceSavedJobs } from "@/lib/device-saved-jobs";
import { DeviceSavesPrompt } from "@/components/jobs/DeviceSavesPrompt";
import { isAutomatedAgent, isSearchRenderer } from "@/lib/home/automation";
import { boardStripFreshnessData } from "@/lib/home/use-board-freshness";
import { invokeJobBoard, requestFreshBoardPass } from "@/lib/invoke-job-board";
import { heldBoardPass } from "@/lib/board-pass";
import { readBoardFacets } from "@/lib/board-facets";
import { readCachedFillCurve } from "@/lib/fill-curve-cache";
import { postTrackEvent, getVisitorId } from "@/lib/track-transport";
import { writeJdHandoff } from "@/lib/jd-handoff";
import { FitCheckPanel } from "@/components/jobs/fit/FitCheckPanel";
import { holdCardInView } from "@/components/jobs/fit/hold-card-in-view";
import { fitTierOf, heldBoardResume, keepBoardResume, keptResume, saveMatchingResume, takeFitReturn, type FitOutcome } from "@/components/jobs/fit/fit-check";
import { toast } from "@/hooks/use-toast";
import { writingToolToast } from "@/lib/writing-refusal";
import { useAuth } from "@/contexts/AuthContext";
import { searchName, searchToQuery } from "@/lib/job-search-params";
import { boardName, boardNamesItsHirer, companyDisplayName, cleanJobTitle, decodeNameEntities, possessive } from "@/lib/company-display";
import { employerNameOverride } from "@/lib/employer-names";
import { displaySalary } from "@/lib/salary-display";
import { adjacentRoles } from "@/lib/role-adjacency";
import { accentFor } from "@/lib/category-accent";
import { JobsCommandPalette, ShortcutsOverlay, useGlobalPaletteKeys, type PaletteAction } from "@/components/JobsCommandPalette";
import { isBoardCategory } from "@/lib/job-board-categories";
import { honourPendingSkipLink } from "@/lib/skip-link";
import { agentPrompt, agentDeepLink, toSearchJobsArgs, searchPrompt, copyText, rememberedHostName, rememberedHostChoice, rememberHostName, setupPath, isWithheldSource, withheldVendorLabels, type HandoffJob, type SearchSort } from "@/lib/agent-handoff";
import { systemLabel } from "@/lib/listing/apply-url";
import { widenTitleQuery } from "@/lib/similar-search";
import { chipsWorthShowing } from "../../supabase/functions/job-fit/chip-filter";
import { SaveFromLinkPrompt, saveRequestFrom } from "@/components/jobs/SaveFromLinkPrompt";
import { MCP_CHOOSER_HOSTS } from "@/config/mcp-tools";

// user_applications gained board columns after the last typegen — untyped
// access until Lovable regenerates types.ts.
const appsTable = () => (supabase as unknown as { from: (t: string) => any }).from("user_applications");
/** What puts a tracker row back as it was before an Apply click marked it. */
type AppliedUndo = { created: true; userId: string } | { created: false; userId: string; appliedAt: string };
/** What an Apply click did to the tracker: whether it is marked, and the undo when this click changed a row. */
type AppliedWrite = { ok: boolean; undo: AppliedUndo | null };
const searchesTable = () => (supabase as unknown as { from: (t: string) => any }).from("user_job_searches");

/**
 * WHAT WAS DRAFTED FOR A JOB STAYS DRAFTED WHILE THE PAGE IS OPEN (S12-052, the
 * letter and tailored-résumé half; ApplicationAnswers keeps the answers the
 * same way).
 *
 * The buttons in the Prepare dialog started another paid generator call on
 * every press, and a letter closed without copying could only be reached by
 * drafting it again, on the daily writing allowance. Each draft is now kept in
 * memory per job, and is good only for the same résumé, posting text and
 * language: the same press opens it with no call, and asking for another is its
 * own control. At most 20 jobs, oldest gone first, never in browser storage: a
 * reload or a new tab starts clean.
 */
type KeptWriting<T> = { resumeText: string; language: string; jobDescription: string; draft: T };
const keptLetters = new Map<string, KeptWriting<string>>();
const keptResumes = new Map<string, KeptWriting<TailoredResumeContent>>();
const KEPT_WRITING_MAX = 20;

function keptWritingFor<T>(kept: Map<string, KeptWriting<T>>, jobId: string, asked: Omit<KeptWriting<T>, "draft">): T | null {
  const found = kept.get(jobId);
  return found && found.resumeText === asked.resumeText && found.language === asked.language && found.jobDescription === asked.jobDescription ? found.draft : null;
}

function keepWriting<T>(kept: Map<string, KeptWriting<T>>, jobId: string, entry: KeptWriting<T>): void {
  kept.delete(jobId);
  kept.set(jobId, entry);
  while (kept.size > KEPT_WRITING_MAX) kept.delete(kept.keys().next().value as string);
}

/** Forgets every kept draft (tests start from none). */
export function forgetKeptWriting(): void {
  keptLetters.clear();
  keptResumes.clear();
}

/**
 * A CAP IS NOT A COUNT.
 *
 * `failedSources` is a SAMPLE: the refresh loop keeps `.slice(-120)` of the
 * failures it has seen, so the array length saturates at 120 and stops moving
 * while the real number keeps climbing. Measured 2026-08-25: the board rendered
 * exactly 120 on every poll for 45 minutes, then 112 once a pass landed — the
 * reader could not tell the ceiling from the census. The refresh loop publishes
 * the uncapped total separately as `failedCount` (job-board/index.ts writes it
 * into job_board_meta and the `status` action returns it — live status read 23
 * while the list's sample read 112 on the same minute), so prefer it whenever
 * it is present.
 *
 * When only the capped sample is available — every list exit today omits
 * failedCount — the honest render is "at least N", never a bare N: N is a floor
 * we can defend, and the sentence says so.
 *
 * Returns null when there is nothing to report, so the caller renders nothing
 * rather than "0 company feeds are unreachable".
 */
export function unreachableFeeds(
  failedCount: number | undefined,
  sampleLength: number,
): { count: number; exact: boolean } | null {
  if (typeof failedCount === "number" && Number.isFinite(failedCount) && failedCount >= 0) {
    return failedCount > 0 ? { count: failedCount, exact: true } : null;
  }
  return sampleLength > 0 ? { count: sampleLength, exact: false } : null;
}

/**
 * THE BOARD'S OWN ADDRESS FOR AN OPEN POSTING: /jobs?job=<id>.
 *
 * It reopens the pane on a reload and in a shared link. It is not a page of
 * its own: the sitemap lists no ?job= address (the list was removed; see the
 * robots.txt footnote), and a posting's indexable page is the one the bake
 * wrote under /jobs/posting/... (boardCardLink).
 */
export function jobDetailHref(id: string): string {
  return `/jobs?job=${encodeURIComponent(id)}`;
}

/**
 * A BOARD CARD LINKS THE PAGE THE BAKE WROTE (SEO audit 2026-11-28, upgrade 4;
 * CRAWL-1). When the posting manifest lists the posting's page as live, the
 * card's href is that page, followed. Every other card keeps the board's
 * ?job= address with rel="nofollow", so up to a million pane addresses are not
 * offered to crawlers as pages. A plain click opens the pane either way; only
 * a new-tab click follows the href.
 */
export function boardCardLink(
  id: string,
  baked: (path: string | null | undefined) => string | null,
): { href: string; rel?: "nofollow" } {
  const written = baked(postingPagePath(id));
  return written ? { href: written } : { href: jobDetailHref(id), rel: "nofollow" };
}

/**
 * A modified click on a link is the user asking the BROWSER for it: cmd/ctrl
 * for a new tab, shift for a new window, alt to download, middle button for a
 * background tab. preventDefault-ing those is what makes an <a> feel like a
 * counterfeit link — the href exists for crawlers but "open in new tab" does
 * nothing. The plain left click still belongs to the detail panel.
 */
export function opensInNewContext(e: {
  metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean; altKey?: boolean; button?: number;
}): boolean {
  return !!(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) || (e.button ?? 0) !== 0;
}

/** THE SKIP LINK'S RECOVERY, RE-HOMED TO src/lib/skip-link.ts AND RE-EXPORTED.
 *
 *  /explore needs the same behaviour — it is prerendered and sitemapped daily
 *  and its <main> carried no id at all, so a keyboard user's first keystroke
 *  moved nothing there permanently, not merely for the hydration window. It
 *  could not import this from here: that would pull this entire module into
 *  /explore's chunk to reach nine lines. The behaviour moved to a lib module
 *  and both pages import it; this re-export keeps every existing importer and
 *  guard pointed where they already are.
 *
 *  The full note on WHY the press has to be recovered at all — the served shell
 *  emits a bare <main>, the browser writes the fragment anyway — lives with the
 *  function. */
export { honourPendingSkipLink } from "@/lib/skip-link";


// The "eight or more open roles ⇒ show a hiring-intent count" bar is gone with
// the chip it gated (2026-09-04 card redesign). It was always the weaker of the
// board's two hiring-intent signals: an open-role COUNT says only what an
// employer has posted, while the closure log says what it went on to DO. The
// card now spends that slot on the second one — see the single employer
// track-record slot in the card's evidence line.

// ── THE MEDIAN THIS PAGE PUBLISHED COULD NOT HAVE BEEN TRUE ──────────────────
//
// Until 2026-09-06 every speed claim on this page came from
// get_company_hiring_health's median_days_to_close, and from
// get_category_fill_speed's median_days_open beside it. Both were drawn from a
// window that cannot contain the answer: the board drops a posting at 30 days
// by its own freshness cap, and every fill surface then required a closure to
// have stayed posted at least a week. A midpoint drawn from a support of
// [7, 30] lands near 15 whatever employers actually do — and it did. All
// eighteen categories reported 14.9–16.3 days over ~600k closings; nursing,
// law, retail and ML research agreed to within 1.4 days. We were publishing
// half of our own retention cap and calling it time-to-fill.
//
// The count printed beside it came from a different population again, which is
// how one employer could show 41 closures in 90 days and no median at all.
//
// What replaces it is a curve rather than a midpoint, and it fixes the three
// things that were wrong at once:
//   • roles that aged out of the board, and roles still open right now, are
//     counted as "we do not know yet" instead of being left out. Leaving them
//     out is what turned a partial view into a false one.
//   • a relisting is its own outcome, not a fill and not a shrug: the role did
//     NOT get taken down for good, and pretending otherwise flatters employers
//     who repost.
//   • an origin is the employer's own stated posting date or the role does not
//     contribute a duration at all. Our first sighting is not a posting age —
//     that substitution is the 2.8-day-median incident, recorded once and
//     reintroduced twice.
//
// So the page now says "takes N% of its roles down within 14 days, give or
// take", with the sample and the interval beside it, and says nothing at all
// where the record is too thin to carry a claim.


// Roles taken down for good before we'll call a company "actively hiring" —
// enough that it's a real pattern, not one data point (same bar as Explore's
// list). Below it we show only neutral facts. This is a COUNT gate, deliberately
// not gated on `sufficient`: "has taken down three roles" is arithmetic, and it
// stays true on a record too thin to support a rate.
const ACTIVELY_HIRING_MIN_CLOSED = 3;
// The window those closures are counted over. get_company_fill_curve's
// filled_roles_90d and fills_90d are both `closed_at >= now() - interval
// '90 days'`; every basis sentence
// prints this beside {{min}}, because "at least three roles down" with no
// window reads as an all-time count and it is not one. The guard pins this
// constant to the migration's interval.
const ACTIVELY_HIRING_WINDOW_DAYS = 90;

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * THREE ANSWERS, AND THE THIRD ONE IS NOT A NO.
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * WHAT THIS REPLACES, AND WHAT IT COST. The bar below used to be read as a
 * boolean, right here:
 *
 *     return !!h && h.fills_90d >= ACTIVELY_HIRING_MIN_CLOSED
 *            && h.relists_90d <= h.fills_90d;
 *
 * fills_90d counts closures WE SUCCESSFULLY OBSERVED. A closure is only
 * observable on a board we can read in full: a tenant whose feed exceeds our
 * per-visit cap is windowed, and until the lap fix of 2026-09-09 the truncated
 * branch pruned its vanished postings WITHOUT WRITING A CLOSURE ROW AT ALL. So
 * fills_90d sits at 0 for every large paginated employer, structurally, however
 * much they hire — and the boolean turned that into "not hiring".
 *
 * Measured against the thirty largest employers by live role count on
 * 2026-09-09: 13 passed, 17 were blocked, and the block hid 91,535 of 154,979
 * roles — 59% of the inventory, every blocked employer at fills_90d = 0,
 * including the one with 34,000 open roles. A control a person clicks expecting
 * MORE signal removed most of the board and said nothing.
 *
 * THE DEFECT IS THE CATEGORY, NOT THE THRESHOLD. "We could not observe it" and
 * "they are not hiring" were the same return value, and the surface published
 * the second. So the answer is a union of three, and `unknown` is never folded
 * into the negative anywhere: a fact about our instrument may not be rendered as
 * a fact about an employer.
 *
 * WHAT MAKES A RECORD SPEAK. The RPC is `FROM toks t LEFT JOIN …` and projects
 * COALESCE(...,0), so it answers with a ROW FOR EVERY TOKEN ASKED and an
 * employer we have never logged an event for comes back 0/0. A row is therefore
 * not evidence. Evidence is a CLOSURE LEDGER ENTRY: a fill or a re-list, both of
 * which required watching a posting go away on a board we could read to the end.
 * Age-outs are deliberately NOT evidence here (Explore's closureRecordOf counts
 * them for a different question — "have we logged anything at all about this
 * board"): an age-out is OUR 30-day cap expiring a posting, an event we
 * manufacture without observing the employer do anything, so it cannot license a
 * sentence about their hiring.
 *
 * IT IS A SHRINKING CATEGORY, NOT A PERMANENT BUCKET. The lap-proven-absence
 * fix (absence_basis 'lap') starts writing closures for windowed tenants as each
 * completes its first full pass, and get_closure_population() publishes how many
 * boards are full-read, lap-proven, lap-pending, unprovable and unobserved. Every
 * employer that moves out of lap-pending moves out of `unknown` here.
 *
 * AND NONE OF THE THREE IS A CLAIM THAT ANYONE WAS HIRED. A hire, a withdrawal,
 * a cancelled requisition and a retitle are indistinguishable to us.
 */
export type HiringRecordVerdict = "closes" | "no-pattern" | "unknown";

/**
 * THE ONLY PLACE THE BAR IS READ. Every surface on this page goes through this
 * function or through `isActivelyHiring` (which is `=== "closes"` and nothing
 * else), so a fourth surface cannot quietly re-derive a two-state answer.
 *
 * relisted_roles_90d is a FLOOR — the collector logs one relisted title per company per
 * day and deletes the rest — so requiring it to stay at or under the fills errs
 * towards DISQUALIFYING, the safe direction for a claim that speaks well of an
 * employer. That is a "no-pattern", not an "unknown": we watched the roles come
 * back, which is a reading and not a gap.
 */
export function hiringRecordVerdict(
  h: Pick<FillCurve, "filled_roles_90d" | "relisted_roles_90d"> | null | undefined,
): HiringRecordVerdict {
  // No row: either the batch is still in flight, or this token was never asked
  // (the fetch caps at 200). Both are our side.
  if (!h) return "unknown";
  // ROLES, NOT EVENTS (20261008110000). The bar read fills_90d, a count of
  // closure events: Johnson & Johnson cleared it on 2,499 "roles taken down for
  // good" when at most 1,799 roles came down and stayed down and 403 came back.
  // A row from a deploy without the role columns arrives with them null, and
  // the check below turns that into "unknown" -- our deploy, not the employer.
  const fills = h.filled_roles_90d ?? NaN;
  const relists = h.relisted_roles_90d ?? NaN;
  // A build that stops returning the columns is our instrument failing, and is
  // a statement about the deploy rather than about the employer.
  if (!Number.isFinite(fills) || !Number.isFinite(relists)) return "unknown";
  // THE WINDOWED-TENANT SIGNATURE, AND THE WHOLE POINT OF THIS FUNCTION. Not one
  // closure-ledger row for this employer in ninety days. On a board we can read
  // to the end that would be a finding; on a board bigger than one visit it is
  // the shape of our own cap, and the two are indistinguishable from here.
  if (fills + relists <= 0) return "unknown";
  if (fills >= ACTIVELY_HIRING_MIN_CLOSED && relists <= fills) return "closes";
  return "no-pattern";
}

/**
 * THE VERDICT THROUGH THE SHARED GATE, READ ONCE FOR EVERY SURFACE. The
 * employer page refuses the ninety-day counts where hundreds of roles came
 * down and none came back (our re-list detector failing, not an employer
 * whose roles never return) and below the depth floor (21 days of watching,
 * 28 on a board confirmed only by re-reading it in full). A card, a detail
 * pane, the compare drawer and the "Actively hiring" filter on the same page
 * used to read hiringRecordVerdict raw, so the card under "Closure record
 * withheld" carried a green badge whose tooltip printed the refused count.
 *
 * A record the gate refuses is "unknown", and `withheld` names the gate's
 * reason, so a surface can say "withheld" rather than "no closure record"
 * (we hold one) and never a no. An empty record stays "unknown" with no
 * reason; a reading the gate allows keeps its verdict.
 */
export interface GatedHiringRecord {
  verdict: HiringRecordVerdict;
  withheld: HiringRecordRefusal | null;
}
export function gatedHiringRecord(h: FillCurve | null | undefined): GatedHiringRecord {
  const raw = hiringRecordVerdict(h);
  if (raw === "unknown") return { verdict: "unknown", withheld: null };
  const gate = hiringRecordGate(h);
  if (!gate.counts90.ok) return { verdict: "unknown", withheld: gate.counts90.reason };
  return { verdict: raw, withheld: null };
}
/** The gated verdict alone: what every surface branches on. */
export function gatedVerdict(h: FillCurve | null | undefined): HiringRecordVerdict {
  return gatedHiringRecord(h).verdict;
}
/** Why the gate withholds a record we hold, or null (no record, or a readable one). */
export function withheldReason(h: FillCurve | null | undefined): HiringRecordRefusal | null {
  return gatedHiringRecord(h).withheld;
}

/** The floor the role caution needs before it speaks: ten roles that came back. */
export const RELIST_CAUTION_MIN = 10;

/**
 * THE ROLE CAUTION, READ ONCE. True when the roles that came back
 * (relisted_roles_90d, a FLOOR) outnumber the roles that came down and stayed
 * down (filled_roles_90d) and reach RELIST_CAUTION_MIN. The detail pane, the
 * compare drawer and the card slot all ask this function, so no surface can
 * praise an employer another surface is warning about: when it is true the
 * verdict cannot be "closes" (relists > fills), so the card's praise branch,
 * gated on that verdict, cannot fire beside it.
 *
 * WHY THE CARD NEEDED IT. The card's caution read relists_90d (same-title
 * re-list EVENTS) and its "Fills fast" branch asked only for three filled
 * roles, trusting arithmetic that held while both sides counted events (a
 * caution at three events left fewer than three, so fills >= 3 implied
 * relists <= fills). Once the verdict counted ROLES (20261008110000) a card
 * with 5 roles down, 20 back and one re-list event printed "Fills fast" while
 * its detail pane warned "re-lists roles often (at least 20x)".
 */
export function relistCaution(
  h: Pick<FillCurve, "filled_roles_90d" | "relisted_roles_90d"> & Partial<FillCurve> | null | undefined,
): boolean {
  if (!h) return false;
  // THROUGH THE GATE FIRST (Track 1, A2). The count behind this caution is the
  // re-post test's, and the gate refuses that count wherever the test cannot
  // be trusted: a lap-read board, a board we cannot say we read, and a board
  // whose test reads another location's posting of the same title as a
  // re-post (Centria Autism, Bayada, Carvana: one title live at many sites).
  // A caution built on a count the employer page withholds is not printed.
  if (!hiringRecordGate(h).counts90.ok) return false;
  const back = h.relisted_roles_90d ?? 0;
  return back > (h.filled_roles_90d ?? 0) && back >= RELIST_CAUTION_MIN;
}

/**
 * WHAT A SURFACE IS ALLOWED TO DO WITH A VERDICT.
 *
 * Silence is legal for exactly one verdict. "no-pattern" is a reading we can
 * support — we watched this employer's postings and they did not come down and
 * stay down — so a chip slot may simply not fire. "unknown" may NEVER take that
 * branch: a surface that renders nothing for it is making the negative claim
 * silently, which is the same defect one indirection further out.
 */
export type HiringRecordSlot = "positive" | "unreadable" | "silent";
export function hiringRecordSlot(v: HiringRecordVerdict): HiringRecordSlot {
  return v === "closes" ? "positive" : v === "unknown" ? "unreadable" : "silent";
}

/** What the filter kept, what it set aside, and why — so the page can SAY it. */
export interface HiringRecordPartition<T> {
  /** Verdict "closes". The rows the filter is for. */
  shown: T[];
  /** Verdict "unknown". Held out of the list AND NAMED ON SCREEN — never a
   *  silent gap. This is the 59%. */
  setAside: T[];
  /** Distinct employers behind `setAside`, counted on token. */
  setAsideEmployers: number;
  /** Verdict "no-pattern": read, and the pattern is not there. Excluded with no
   *  apology, because that exclusion is a finding we can support. */
  noPattern: number;
}

/**
 * THE FILTER, AS AN ACCOUNTING RATHER THAN A PREDICATE. A `.filter()` returns
 * one list and throws the reason away; this keeps the three piles apart so the
 * copy beneath the results can quote the exclusion instead of implying it. The
 * counts are of ROWS ALREADY FETCHED — this filter has never had a board
 * predicate — and the sentence that renders them says so.
 */
export function partitionByHiringRecord<T extends { token?: string | null }>(
  rows: readonly T[],
  verdictOf: (tok?: string | null) => HiringRecordVerdict,
): HiringRecordPartition<T> {
  const shown: T[] = [];
  const setAside: T[] = [];
  const setAsideTokens = new Set<string>();
  let noPattern = 0;
  for (const r of rows) {
    const v = verdictOf(r.token);
    if (v === "closes") { shown.push(r); continue; }
    if (v === "unknown") {
      setAside.push(r);
      if (r.token) setAsideTokens.add(r.token);
      continue;
    }
    noPattern += 1;
  }
  return { shown, setAside, setAsideEmployers: setAsideTokens.size, noPattern };
}

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * THE OTHER HALF: A BOARD THAT GREW IS A RATE WITH GATES, NOT A COUNT.
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * Since 2026-09-09 every basis sentence on this page said the new-postings
 * half of "Actively hiring" joins "once we hold enough days of our own
 * counts". migration 20260909227000 (get_company_growth) is that half, and
 * this block is its only reading on the client.
 *
 * WHAT THE RPC MEASURES. Per BOARD (company_token is the vendor tenant, never
 * summed across an employer): the served count on the series' latest day
 * against the served count seven days earlier, from OUR daily 02:30 snapshot.
 * snapshot_date is our observation date and carries no posting age. A rise is
 * roles opened net of roles that came down, on one board; it is never a hire
 * and never a headcount, and every sentence that renders it says BOARD.
 *
 * THE RPC OWNS THE VERDICT. `verdict` is grew / no-growth / unknown and
 * `unknown_reason` names the gate that refused — a windowed or failed read on
 * any day of the window, a gap in the series, a board too new (first snapshot
 * fewer than 21 days before the baseline), too small (fewer than 10 served on
 * the baseline day), not in the read ledger, or set aside by us. The client
 * NEVER re-derives the bar from net and rate: the constants below exist for
 * copy only, and the guard pins them to the migration's k CTE so a bar moved
 * in SQL cannot leave nine languages printing the old one.
 *
 * THREE STATES, AND THE THIRD IS NOT A NO — the same shape as
 * hiringRecordVerdict, for the same reason: "we could not read it" and "it did
 * not grow" were one return value in every naive draft, and the surface
 * published the second. The unknown bucket is counted on screen WITH ITS
 * REASON, exactly as partitionByHiringRecord does for takedowns.
 *
 * AND THE TWO HALVES COMBINE IN EXACTLY ONE PLACE. "Actively hiring" is now
 * closes OR grew. A three-valued OR: positive if either half is positive;
 * unknown if neither is positive and either is unread (the unread half could
 * have flipped it); negative only when both halves were read and both said
 * no. Folding unknown into negative at the combination is the original defect
 * one indirection out, and the guard's teeth test hands this file that fold.
 */
/** One row of get_company_growth. Field names are the RPC's own. */
export interface GrowthRow {
  company_token: string;
  window_days: number;
  /** OUR observation dates (ISO), never posting dates. */
  baseline_day: string | null;
  baseline_served: number | null;
  latest_day: string | null;
  latest_served: number | null;
  net: number | null;
  /** (latest − baseline) / baseline, 0-centred; NULL when the baseline is 0. */
  rate: number | null;
  days_observed: number;
  days_expected: number;
  /** The ledger runs one day earlier than the series (the snapshot dated D is
   *  the product of the read dated D-1), so this is days_expected + 1. */
  ledger_days_expected: number;
  board_days_ok: number;
  board_days_bad: number;
  first_snapshot_day: string | null;
  /** Days from the board's first snapshot to the baseline — a FLOOR when
   *  tenure_censored (the first snapshot is the table's own first day and is
   *  not an onboarding date; no surface may print it as one). */
  tenure_days: number | null;
  tenure_censored: boolean;
  /** Our own removals across the window (the dedupe of 2026-09-10 exited
   *  14,652 rows). NULL when no flow row exists. A fall is never "shrinking". */
  untracked_departures: number | null;
  /** The employer's own removals and our observed arrivals over the window
   *  (job_board_company_flow). Returned for calibration only; the RPC refuses
   *  a pool that turned over entirely (pool_replaced) and no surface reads
   *  either figure. NULL when no flow row exists. */
  removed_departures: number | null;
  observed_arrivals: number | null;
  verdict: string;
  unknown_reason: string | null;
}

// MIRRORS OF THE MIGRATION'S k CTE, FOR COPY ONLY. Every basis sentence prints
// the window and both bars beside the claim (a rate with no window and no bar
// reads as a raw leaderboard, and it is not one). The guard pins each of these
// to migration 20260909227000; none of them is compared against a row here.
export const GROWTH_WINDOW_DAYS = 7;
export const GROWTH_MIN_BASELINE_SERVED = 10;
export const GROWTH_MIN_NET_ADD = 4;
export const GROWTH_MIN_RATE = 0.25;
export const GROWTH_MIN_TENURE_DAYS = 21;

export type GrowthVerdict = "grew" | "no-growth" | "unknown";
/** The RPC's reasons, plus `unread` for "no row reached the client" — the
 *  batch in flight, the token past the cap, the RPC failed, or a vocabulary
 *  this build does not know. All of those are our side. */
export type GrowthUnknownReason =
  | "excluded" | "series_stale" | "no_series" | "too_new" | "series_gap" | "too_small"
  | "pool_replaced" | "not_in_ledger" | "windowed_read" | "failed_read" | "ledger_gap" | "unread";
const GROWTH_REASONS: readonly GrowthUnknownReason[] = [
  "excluded", "series_stale", "no_series", "too_new", "series_gap", "too_small",
  "pool_replaced", "not_in_ledger", "windowed_read", "failed_read", "ledger_gap",
];
/** How the set-aside sentence groups the reasons: the seven families a reader
 *  can act on, each with its own sentence. */
export type GrowthReasonFamily = "read" | "series" | "tooNew" | "tooSmall" | "replaced" | "excluded" | "unread";
export function growthReasonFamily(r: GrowthUnknownReason): GrowthReasonFamily {
  switch (r) {
    case "not_in_ledger": case "windowed_read": case "failed_read": case "ledger_gap": return "read";
    case "no_series": case "series_gap": case "series_stale": return "series";
    case "too_new": return "tooNew";
    case "too_small": return "tooSmall";
    case "pool_replaced": return "replaced";
    case "excluded": return "excluded";
    default: return "unread";
  }
}

/**
 * THE ONLY PLACE THE GROWTH VERDICT IS READ. It reads the RPC's word and
 * nothing else: no row is unknown, a word outside the vocabulary (an older or
 * newer function still deployed) is unknown, and neither is ever no-growth.
 */
export function growthVerdict(g: Pick<GrowthRow, "verdict"> | null | undefined): GrowthVerdict {
  if (!g) return "unknown";
  if (g.verdict === "grew" || g.verdict === "no-growth") return g.verdict;
  return "unknown";
}
export function growthUnknownReason(g: Pick<GrowthRow, "verdict" | "unknown_reason"> | null | undefined): GrowthUnknownReason | null {
  if (growthVerdict(g) !== "unknown") return null;
  const r = g?.unknown_reason;
  return (GROWTH_REASONS as readonly string[]).includes(r ?? "") ? (r as GrowthUnknownReason) : "unread";
}

/** THE COMBINATION, ONCE. See the block comment above for the three-valued OR. */
export type ActivelyHiringVerdict = "positive" | "negative" | "unknown";
export function activelyHiringVerdict(closes: HiringRecordVerdict, growth: GrowthVerdict): ActivelyHiringVerdict {
  if (closes === "closes" || growth === "grew") return "positive";
  if (closes === "unknown" || growth === "unknown") return "unknown";
  return "negative";
}
/** Which half admitted a positive row, so the copy can say so. */
export type AdmittedBy = "closes" | "grew" | "both";
export function admittedBy(closes: HiringRecordVerdict, growth: GrowthVerdict): AdmittedBy | null {
  const c = closes === "closes";
  const g = growth === "grew";
  return c && g ? "both" : c ? "closes" : g ? "grew" : null;
}

/** Why a closure verdict is unknown, where it is not simply "no record": the
 *  gate withheld a record we hold, or the token is a board name two hiring
 *  systems share, for which no employer fact is read. */
export type ClosureUnknownKind = "withheld" | "shared";

/** What the filter kept, what it set aside, and why — BOTH halves counted. */
export interface HiringSignalPartition<T> extends HiringRecordPartition<T> {
  /** Of `shown`: rows admitted by takedowns alone, by growth alone, by both. */
  admitted: { closes: number; grew: number; both: number };
  /** Of `setAside`: distinct employers we hold no closure record for (never
   *  one whose record the gate withholds, and never a shared board name). */
  noClosureEmployers: number;
  /** Of `setAside`: distinct employers whose closure record we hold and the
   *  shared gate will not let us print (relist control or depth floor). */
  withheldEmployers: number;
  /** Of `setAside`: distinct tokens two hiring systems carry. No employer
   *  fact is read for them at all, so neither half is "unread" for them. */
  sharedEmployers: number;
  /** Of `setAside`: distinct employers whose growth reading is unknown. */
  growthUnreadEmployers: number;
  /** Of `setAside`: distinct employers per growth reason family. */
  growthReasons: Record<GrowthReasonFamily, number>;
}

/**
 * THE FILTER, AS AN ACCOUNTING, OVER BOTH HALVES. Verdicts are combined by
 * activelyHiringVerdict and nowhere else; the piles are the same three as
 * partitionByHiringRecord, and the set-aside pile is broken out by which half
 * was unread and, for growth, by why — so the sentence under the results can
 * count each reason rather than gesture at "some employers".
 */
export function partitionByHiringSignal<T extends { token?: string | null }>(
  rows: readonly T[],
  closesOf: (tok?: string | null) => HiringRecordVerdict,
  growthOf: (tok?: string | null) => Pick<GrowthRow, "verdict" | "unknown_reason"> | null | undefined,
  closureUnknownKindOf: (tok?: string | null) => ClosureUnknownKind | null = () => null,
): HiringSignalPartition<T> {
  const shown: T[] = [];
  const setAside: T[] = [];
  const setAsideTokens = new Set<string>();
  const noClosure = new Set<string>();
  const withheld = new Set<string>();
  const shared = new Set<string>();
  const growthUnread = new Set<string>();
  const byFamily: Record<GrowthReasonFamily, Set<string>> = {
    read: new Set(), series: new Set(), tooNew: new Set(), tooSmall: new Set(), replaced: new Set(), excluded: new Set(), unread: new Set(),
  };
  const admitted = { closes: 0, grew: 0, both: 0 };
  let noPattern = 0;
  for (const r of rows) {
    const closes = closesOf(r.token);
    const g = growthOf(r.token);
    const growth = growthVerdict(g);
    const v = activelyHiringVerdict(closes, growth);
    if (v === "positive") {
      shown.push(r);
      const by = admittedBy(closes, growth);
      if (by) admitted[by] += 1;
      continue;
    }
    if (v === "unknown") {
      setAside.push(r);
      if (r.token) {
        setAsideTokens.add(r.token);
        const kind = closes === "unknown" ? closureUnknownKindOf(r.token) : null;
        if (kind === "shared") { shared.add(r.token); continue; }
        if (kind === "withheld") withheld.add(r.token);
        else if (closes === "unknown") noClosure.add(r.token);
        if (growth === "unknown") {
          growthUnread.add(r.token);
          byFamily[growthReasonFamily(growthUnknownReason(g) ?? "unread")].add(r.token);
        }
      }
      continue;
    }
    noPattern += 1;
  }
  const growthReasons = Object.fromEntries(
    (Object.keys(byFamily) as GrowthReasonFamily[]).map((k) => [k, byFamily[k].size]),
  ) as Record<GrowthReasonFamily, number>;
  return {
    shown, setAside, setAsideEmployers: setAsideTokens.size, noPattern,
    admitted, noClosureEmployers: noClosure.size, withheldEmployers: withheld.size, sharedEmployers: shared.size,
    growthUnreadEmployers: growthUnread.size, growthReasons,
  };
}

/** COERCE AT THE BOUNDARY, ONCE — the same rule as normaliseCurve. `numeric`
 *  reaches the client as a string on some PostgREST builds and every render
 *  below multiplies or compares it. A column that arrives absent reads as
 *  null, never as 0: a missing number is not a zero. */
function normaliseGrowth(row: GrowthRow): GrowthRow {
  const n = (v: unknown): number | null => {
    if (v === null || v === undefined) return null;
    const x = typeof v === "number" ? v : Number(v);
    return Number.isFinite(x) ? x : null;
  };
  return {
    ...row,
    baseline_served: n(row.baseline_served),
    latest_served: n(row.latest_served),
    net: n(row.net),
    rate: n(row.rate),
    tenure_days: n(row.tenure_days),
    untracked_departures: n(row.untracked_departures),
    removed_departures: n(row.removed_departures),
    observed_arrivals: n(row.observed_arrivals),
    days_observed: n(row.days_observed) ?? 0,
    days_expected: n(row.days_expected) ?? 0,
    ledger_days_expected: n(row.ledger_days_expected) ?? 0,
    board_days_ok: n(row.board_days_ok) ?? 0,
    board_days_bad: n(row.board_days_bad) ?? 0,
    tenure_censored: row.tenure_censored === true,
  };
}
/** An ISO observation day as a short calendar label in the reader's language.
 *  UTC on both ends: snapshot_date is a date, and shifting it through the
 *  browser's zone would print the day before for every reader west of it. */
export function dayLabel(iso: string | null | undefined, lang: string): string {
  if (!iso) return "";
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  try {
    return d.toLocaleDateString(lang, { month: "short", day: "numeric", timeZone: "UTC" });
  } catch {
    return iso.slice(0, 10);
  }
}
/**
 * A calendar date, WITH ITS YEAR, in the reader's own language.
 *
 * SALARY_FX_PINNED_SINCE and the coverage block's stamp are ISO strings because
 * a machine-readable single source is what the cross-runtime guards parse — but
 * interpolating one straight into prose printed "…die seit 2026-07-16 unverändert
 * sind" in German and "… {{since}} से अपरिवर्तित …" with a bare 2026-07-16 in
 * Hindi: an en-US-shaped machine date inside otherwise fully localised copy, in
 * all nine locales. The constant stays ISO; only what a reader sees is formatted.
 *
 * The YEAR is not optional here, unlike dayLabel's observation days: these dates
 * are vintages ("unchanged since …"), and a month and day with no year cannot be
 * read as one. UTC on both ends for the same reason dayLabel is — a date is a
 * date, and shifting it through the browser's zone prints the day before for
 * every reader west of it.
 */
export function vintageLabel(iso: string, lang: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  try {
    return d.toLocaleDateString(lang, { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
  } catch {
    return iso.slice(0, 10);
  }
}

/** A signed growth rate as whole percent for copy. */
const growthPct = (g: Pick<GrowthRow, "rate">) => Math.round((g.rate ?? 0) * 100);
// The horizon the curve is read at, everywhere. It is not a threshold on a
// midpoint any more — it is the day the fill rate is quoted for, and the day a
// posting has to outlive before this page will say it has been up a long time.
// 14 days sits well inside the 30-day support, so the estimate at that horizon
// is supported by the data rather than by its edge.
export const URGENT_FILL_MAX_DAYS = 14;
// "Fills fast" needs more than a positive rate: at least half of this
// employer's roles gone inside the horizon. Below it, "apply early" is a nudge
// rather than a finding.
const URGENT_FILL_RATE_MIN = 0.5;
// The far edge of what any of this can see: the board's own freshness cap. A
// median that has not been reached by here is reported as "more than 30 days"
// and NEVER as a number — extrapolating past the support is the defect this
// whole change exists to remove.
//
// EXPORTED FOR THE SAME REASON THE THREE CONSTANTS BELOW ARE. /explore prints
// this cap in two places — the "+" on every median lifetime, which is censored
// here, and the age-out answer, which is entirely about roles that reached it —
// and a second literal spelling of 30 on that page is how one surface keeps
// saying "day 30" after the cap moves.
export const FILL_SUPPORT_MAX_DAYS = 30;

// ── HOW DEEP THE LOG MUST BE BEFORE ANY OF THIS MAY BE SAID ──────────────────
//
// THE OBSERVATION WINDOW, WHICH `sufficient` DOES NOT IMPLY. A day-14 claim
// needs a record deeper than day 14, and the RPC's sufficiency flag never looks
// at depth: it counts the roles at risk, the observed fills, the interval width
// and the relist balance — four statements about the SAMPLE and none about how
// long we have been watching. The two come apart because a lifetime is measured
// from the employer's own stated posted_at and not from our first sighting, so
// a role the company dated 30 days ago and we first saw 8 days ago is a live
// censored observation at t=30 and counts in the day-14 risk set. Twenty-five
// at risk with five fills is therefore fully reachable on a log ten days deep,
// and the page would print "…% of its roles are off the board within 14 days …
// across 10 days of tracking": a number from a window that cannot hold it,
// which is the defect this whole change exists to delete, on the other axis.
//
// This is the observation-window half of the FILL_MEDIAN floors the estimator
// change removed, restored as a floor on OBSERVED depth — the company curve's
// tracking_days and the field curve's window_days, both already clamped by the
// RPCs to the real depth of the log rather than to the window requested.
//
// IT IS ALSO THE SAME BAR EXPLORE APPLIES: /explore imports this constant from
// here rather than re-typing 21, because two surfaces reading two literals is
// how one of them starts publishing what the other refuses.
export const FILL_RATE_MIN_TRACKING_DAYS = 21;

// ── HOW MUCH OF AN EMPLOYER'S RECORD CARRIES A DATE FROM THE EMPLOYER ────────
//
// Durations come only from roles where the company stated its own posting date.
// That share (dated_coverage) is not a quality score and it is not folded into
// the sufficiency gate — it decides how the number is SAID:
//   ≥ 60%  say it plainly;
//   30–60% say it with the share named, so the reader knows what it covers;
//   < 30%  say nothing. A rate over a third of a record is not a record.
const FILL_COVERAGE_PLAIN = 0.6;
export const FILL_COVERAGE_MIN = 0.3;
export type CoverageBand = "plain" | "qualified" | "none";
export function coverageBand(dated: number | null | undefined): CoverageBand {
  const v = typeof dated === "number" && Number.isFinite(dated) ? dated : 0;
  if (v >= FILL_COVERAGE_PLAIN) return "plain";
  if (v >= FILL_COVERAGE_MIN) return "qualified";
  return "none";
}
/**
 * May this page state a fill rate for this employer or field at all?
 *
 * ONE PREDICATE, READ EVERYWHERE, so the card chip, the detail verdict and the
 * company panel can never disagree about whether a record can carry a claim.
 * Three conditions, and they are separate on purpose:
 *   • `sufficient` is the RPC's own gate — a risk set of 25+, five or more
 *     observed takedowns, and an interval no wider than ±15 points. The client
 *     used to re-derive this from whatever count it happened to have, which is
 *     how a rate over four dated closures reached the screen.
 *   • coverage is about WHOSE dates the rate is built on, which is a different
 *     question and belongs to the copy rather than to the estimate.
 *   • observed depth is about HOW LONG WE WATCHED, which neither of the other
 *     two answers. `sufficient` is satisfiable on a ten-day-old log because
 *     lifetimes run from the employer's stated date rather than from our first
 *     sighting (see FILL_RATE_MIN_TRACKING_DAYS), so the caller must hand over
 *     the depth its row actually carries — tracking_days for an employer,
 *     window_days for a field — and it is a required argument precisely so no
 *     new surface can quietly leave it out.
 *
 * An unknown depth is a refusal, not a pass: a row that cannot say how long it
 * was watched cannot support a claim about fourteen days.
 */
export function canStateFillRate(
  c: Pick<FillCurve, "sufficient" | "dated_coverage"> | null | undefined,
  observedDays: number | null | undefined,
): boolean {
  if (!c || !c.sufficient) return false;
  if (coverageBand(c.dated_coverage) === "none") return false;
  return typeof observedDays === "number" && Number.isFinite(observedDays)
    && observedDays >= FILL_RATE_MIN_TRACKING_DAYS;
}
/**
 * THE LAP TERM, for the employer-grain fill claims outside the Hiring Health
 * card (the card reads the whole shared gate, src/lib/hiring-record-gate.ts,
 * whose fourteen-day share is exactly canStateFillRate plus this). On a
 * lap_proven board a takedown is certified one to three laps late, so the
 * share within 14 days, the median and every sentence built on them read too
 * low or too slow; the RPC already refuses the thirty-day share there for the
 * same reason. A row that does not carry the bucket is not refused by it.
 */
export const lapCertified = (h: Pick<FillCurve, "observability_bucket"> | null | undefined): boolean =>
  h?.observability_bucket === LAP_BUCKET;
/**
 * THE PACE THROUGH THE SHARED GATE'S WHITELIST (Track 1, A1). Every
 * employer-grain pace claim on this page asked canStateFillRate plus the lap
 * term, so a lap_pending board printed a fourteen-day share it cannot measure.
 * This is the gate's own share14: a full read with a watch floor, then
 * canStateFillRate's terms, then the share inside its own interval.
 */
export const paceStatable = (h: FillCurve | null | undefined): h is FillCurve => !!h && hiringRecordGate(h).share14.ok;
/**
 * A FILL share ("for good", "Fills fast") needs the re-post test to file fills
 * as fills on this board. Where it reads other sites, or the row cannot say,
 * the only ceiling left is every takedown, which these sentences do not state.
 */
export const fillShareStatable = (h: FillCurve | null | undefined): h is FillCurve => {
  if (!h) return false;
  const g = hiringRecordGate(h);
  return g.share14.ok && g.ceilingBasis === "fills";
};
/** A 0..1 share as whole percent, for copy. Never a fraction on screen. */
const asPct = (x: number) => Math.round(Math.max(0, Math.min(1, x)) * 100);

/** COERCE AT THE BOUNDARY, ONCE. Postgres `numeric` reaches the client as a
 *  JSON number here and as a string on other PostgREST builds, and every gate
 *  below is a comparison — `"0.42" >= 0.5` is a silent false. A column that
 *  arrives absent (an older function still deployed while the migration lands)
 *  reads as 0/false, which renders as silence rather than as a claim. */
const num = (v: unknown) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};

/**
 * AN INTERVAL THAT EXCLUDES ITS OWN POINT ESTIMATE IS NOT AN INTERVAL.
 *
 * `fill_rate_14` is the Aalen-Johansen incidence R(14), accumulated day by day.
 * `fill_rate_14_lo/_hi` are Greenwood complementary-log-log bounds on S(14)
 * carried across to R by the OBSERVED FILL SHARE f = fills/(fills+relists) —
 * two different estimators, and the function's own COMMENT ON says the carry
 * across is exact only when that share is constant in t. It is not constant
 * here: relists land early against a large risk set and fills land later
 * against a small one, so the count-weighted f and the survival-weighted
 * R/(R+X) can differ by a lot, and the published point estimate can land
 * outside its own published bounds. Rendering that pair in one sentence — "28%
 * (6–8% either way)" — is a self-refuting claim, and the sufficiency gate does
 * not catch it because the Greenwood half-width stays narrow exactly when the
 * two estimators disagree most.
 *
 * The repair available on this side of the wire is to WIDEN the bound to admit
 * the estimate. Narrowing the estimate to the interval would be worse: it would
 * replace the published incidence with the approximation of it. So the interval
 * is at least as wide as the disagreement between the two, which is the honest
 * direction, and the approximation is named wherever it is rendered.
 * Also orders lo ≤ hi, which the SQL's independent [0,1] clamps do not.
 */
function reconcileInterval(rate: number, lo: number, hi: number): [number, number] {
  const a = Math.min(lo, hi);
  const b = Math.max(lo, hi);
  return [Math.max(0, Math.min(a, rate)), Math.min(1, Math.max(b, rate))];
}

function normaliseCurve(row: FillCurve): FillCurve {
  const m = row.median_days_to_fill;
  const rate = num(row.fill_rate_14);
  const [lo, hi] = reconcileInterval(rate, num(row.fill_rate_14_lo), num(row.fill_rate_14_hi));
  return {
    ...row,
    n_at_risk_14: num(row.n_at_risk_14),
    fills_le_14: num(row.fills_le_14),
    fill_rate_14: rate,
    fill_rate_14_lo: lo,
    fill_rate_14_hi: hi,
    relist_rate_14: num(row.relist_rate_14),
    still_open_14: num(row.still_open_14),
    fill_rate_7: num(row.fill_rate_7),
    fill_rate_30: num(row.fill_rate_30),
    // NULL is the answer, not zero: it means the curve never reached half
    // inside the days we can observe. Coercing it to 0 would print "half its
    // roles came down on day 0", which is the class of defect this file exists
    // to stop.
    median_days_to_fill: m === null || m === undefined ? null : num(m),
    median_censored: row.median_censored !== false,
    dated_coverage: num(row.dated_coverage),
    dated_n: num(row.dated_n),
    undated_n: num(row.undated_n),
    open_roles: num(row.open_roles),
    fills_90d: num(row.fills_90d),
    relists_90d: num(row.relists_90d),
    // Null stays null: an absent column is a deploy gap, and coercing it to 0
    // would read as "we watched and nothing stayed down".
    filled_roles_90d: row.filled_roles_90d === null || row.filled_roles_90d === undefined ? null : num(row.filled_roles_90d),
    relisted_roles_90d: row.relisted_roles_90d === null || row.relisted_roles_90d === undefined ? null : num(row.relisted_roles_90d),
    ageouts_90d: num(row.ageouts_90d),
    fill_through: num(row.fill_through),
    churn: num(row.churn),
    absorption: num(row.absorption),
    tracking_days: num(row.tracking_days),
    sufficient: row.sufficient === true,
  };
}

/** One row of get_category_fill_curve: what actually happened to the roles in a
 *  field, from the lifecycle log. The RPC carries its own honesty floor and
 *  returns NO ROW below it, so an absent field is silence rather than a thin
 *  number — and `sufficient` is false on a row that is present but cannot yet
 *  carry a rate. */
interface FieldCurve {
  category: string;
  /** The day-14 risk set, for the same reason and with the same warning as
   *  FillCurve.n_at_risk_14: a gate input, never a printed sample size. This
   *  contract carries NO cohort column, so a field surface states its window
   *  and no count at all rather than borrowing this one. */
  n_at_risk_14: number;
  fills_le_14: number;
  fill_rate_14: number;
  fill_rate_14_lo: number;
  fill_rate_14_hi: number;
  relist_rate_14: number;
  still_open_14: number;
  /** Same definition and the same copy rule as FillCurve.median_days_to_fill:
   *  min{t <= 30 : R(t) >= 0.5}, the median of the FILL incidence (a
   *  takedown that stayed down, re-listings held out), so its renderers say
   *  "taken down for good by day N" (S11-064: a takedown is not known to be
   *  a hire) and never "off the board by day N". */
  median_days_to_fill: number | null;
  median_censored: boolean;
  dated_coverage: number;
  /** OBSERVED depth of the lifecycle log, never merely the requested window.
   *  It is also the field side's argument to canStateFillRate: a fourteen-day
   *  claim needs a log deeper than fourteen days, and `sufficient` does not
   *  check that. */
  window_days: number;
  sufficient: boolean;
}

/**
 * A shared ?job= link that no longer resolves to a live posting. These are TWO
 * DIFFERENT FACTS and the client rendered them as one shrug:
 *
 *   closed  — the employer's own feed dropped it and we watched that happen.
 *   agedOut — it is past THIS BOARD's freshness cap. The employer may still be
 *             advertising it; the rule that hid it is ours, not theirs.
 *
 * The detail action has answered `agedOut: { title, company, postedAt, capDays }`
 * since it learned the cap. The client discarded the whole payload and printed
 * "no longer live — it was filled or taken down", which for an aged-out posting
 * is not merely vague, it is false.
 *
 * A THIRD FACT, unlisted: a bare 404 (the row is gone and no closure was
 * recorded) or a 200 carrying only a description (the row is hidden while the
 * employer still serves it). Neither is evidence the employer filled or took
 * anything down, so neither may say so — it is "no longer listed HERE".
 */
type DeadLink =
  | { kind: "closed"; title: string | null; company: string | null }
  | { kind: "agedOut"; title: string | null; company: string | null; postedAt: string | null; capDays: number | null }
  | { kind: "unlisted"; description: string | null };

// Experience bands mirror EXPERIENCE_BANDS in the edge function's experience.ts.
// The year range is baked into each localized label (jobsPage.experience.*).
const EXPERIENCE_IDS = ["entry", "mid", "senior", "expert"] as const;

// ── STEPS FOR THE FOUR CONTROLS THAT WERE NARROWER THAN THEIR OWN API ────────
//
// Every list below is a CHOICE OF STEPS, not a limit: the server accepts more
// than the page has ever offered, so a searcher who wanted the value in between
// two chips could only get it by hand-editing the URL.
//
// maxYears asks the JOB-SEEKER'S question — "does not demand more than n years"
// (min_years <= n) — not the employer's. min_years is populated on 162,032 of
// 559,805 servable rows (28.9%), so it is disclosed like every other partly
// populated column. Steps thin out as they climb: the difference between 1 and 2
// years decides whether someone can apply at all; the difference between 15 and
// 16 decides nothing.
const MAX_YEARS_STEPS = [1, 2, 3, 5, 7, 10, 15, 20] as const;
// The pay BAND. The floor steps are the seven this select has always offered;
// the ceiling is their mirror plus a low rung, because a band is most useful at
// the bottom of the market ("nothing above $80k" is how someone screens out
// roles they are overqualified for and will not be called about).
const SALARY_FLOOR_STEPS = [40_000, 60_000, 80_000, 100_000, 120_000, 150_000, 200_000] as const;
const SALARY_CEILING_STEPS = [60_000, 80_000, 100_000, 120_000, 150_000, 200_000, 250_000, 300_000] as const;
/** A set value that is none of a select's steps (0 is "any", which every select holds). */
const offStep = (v: number, steps: readonly number[]) => v > 0 && !steps.includes(v);
/**
 * THE DATE THE PAY BAND'S EXCHANGE RATES STOPPED MOVING.
 *
 * The floor, the ceiling and the pay sort all compare `salary_rank_usd`, a
 * GENERATED ALWAYS ... STORED column whose seventeen FX factors are written into
 * two byte-identical migrations of 2026-07-16 (20260716160824 and
 * 20260716180000 — the second is `ADD COLUMN IF NOT EXISTS`, so it is a no-op
 * duplicate that carries the docblock). A stored generated column only changes
 * when a migration changes it, so those factors are frozen at that date and
 * nothing in the product or the database can tell that they have moved.
 *
 * They have. Measured 2026-09-26 against ECB reference rates dated 2026-09-25
 * (api.frankfurter.dev, USD base, inverted to USD-per-unit): all sixteen
 * non-USD factors are off, by 2.7% (MXN) to 15.0% (INR) — GBP pinned 4.2% low,
 * CAD 3.2% high, EUR 5.3% low, AUD 6.1% low, NOK 10.6% low, NZD 7.6% high.
 * The migration's own defence ("a stale rate reorders neighbors, it never
 * changes a shown number") holds for the SORT and fails for the floor and the
 * ceiling, which decide MEMBERSHIP on the same column. Measured on the live
 * board the same day: a GB $60k floor returns 1,207 rows and 69 more (~61 of
 * them GBP or EUR, from a 60-of-69 read of the band) clear $60k at the
 * 2026-09-25 rate and are hidden; a CA $60k floor returns 2,624 of which 106
 * (85 CAD, a full census of the band) are under US$60k at that rate.
 *
 * Refreshing them is a DROP COLUMN + ADD COLUMN rewrite of ~750k rows plus an
 * index rebuild, so this build discloses the vintage instead of moving it: every
 * pay control that compares the column now says it converts, and says since
 * when. THIS CONSTANT IS THE PAGE'S HALF OF A CROSS-RUNTIME MIRROR — the SQL
 * cannot import it, so src/test/the-pinned-fx-table-cannot-drift-in-silence
 * .test.ts parses the migrations and fails if a newer one re-issues the rates
 * while this date stays put, which is exactly how the copy would go false.
 */
export const SALARY_FX_PINNED_SINCE = "2026-07-16";
// Vendor: `source` on every posting, 100% populated — the one new filter that
// hides nothing, which is why its coverage line reads 100% rather than being
// omitted. ONE LIST, the same one the apply-agent tiers and the "Sources:" note
// read; a second hand-typed vendor list is how a platform we dropped stays
// selectable.
//
// EIGHT, matching VENDOR_LIMIT in filters.ts exactly. That cap REPORTS a
// truncated list rather than slicing quietly, so a control that stopped at five
// would refuse three choices the server would have honoured — and a control
// that allowed nine would hand the visitor a filter the server then names as
// only partly applied.
const VENDOR_LIMIT = 8;
// SERVING, not carried. A vendor the board holds an entry for but serves no
// rows from is a choice that lands the reader on an empty page — measured
// 2026-09-23: the per-source facet and the date-coverage rollup both returned
// nineteen sources and the twentieth was in neither. The entry stays in the
// config with its dormancy marker, and it comes back here the day it has rows,
// with no edit to this line.
const VENDOR_OPTIONS = SERVING_SOURCES.map((v) => ({ value: v.key, label: v.label }));

/**
 * THE INVENTORY BESIDE EACH SOURCE'S NAME (owner's ask, 2026-09-10).
 *
 * `sources` is the board's per-source facet — source -> servable count under
 * both serving predicates, from the same stored row and the same pass as the
 * category counts on /explore. Board-wide, not narrowed by the reader's other
 * filters: a per-query version would cost twenty counted queries per call
 * under a deadline that already truncates the category counts, and the basis
 * line on the control says so.
 *
 * Three rules, each the shape of a defect this board has shipped before:
 *
 *   - NEVER `capped`. jsonb_object_agg counts are exact; the 10,000 cap
 *     belongs to the list `total`, not to a facet. A "+" here would claim a
 *     ceiling the query never hit. The option type still admits the field
 *     because the country picker genuinely needs it; this builder never sets
 *     it, and the guard walks the values to prove that.
 *   - ZERO OR ABSENT IS NO NUMBER. The facet omits a source with nothing in
 *     it rather than sending 0, so a 0 here is a shape we do not understand;
 *     the row keeps its name and prints nothing. The component already omits
 *     an undefined count — the point is that the option carries no `count`
 *     key at all, so a mutant rendering "0" has nothing to render from.
 *   - THE ROW STAYS. Hiding a zero-inventory source would make the option
 *     set depend on inventory, and a shared ?vendor= link for a source that
 *     dipped to zero would land on a control that cannot show the filter it
 *     is applying — the silent-narrowing bug in a new coat.
 *
 * Keys are the source strings themselves (lowercase, as the ingest writes
 * them), so `v.key` indexes the facet directly.
 */
export function vendorOptionsWithCounts(
  sources: Record<string, number> | null | undefined,
): Array<{ value: string; label: string; count?: number }> {
  return VENDOR_OPTIONS.map((v) => {
    const n = sources && Object.prototype.hasOwnProperty.call(sources, v.value) ? sources[v.value] : undefined;
    return typeof n === "number" && Number.isFinite(n) && n > 0
      ? { value: v.value, label: v.label, count: Math.floor(n) }
      : { value: v.value, label: v.label };
  });
}

/**
 * THE ONE PLACE THIS PAGE TURNS ITS FILTER STATE INTO A REQUEST.
 *
 * Five call sites used to build this body by hand — the list fetch, the
 * filtered-category facet, the zero-result rescue probe, the disclosure
 * denominator, and the saved search — and they had already drifted: the rescue
 * probe sent `remote: remoteOnly` where the list sends
 * `(remoteOnly && !workMode)`, so every "remove this filter → N openings"
 * button was counted against a query the page was not showing. The edge
 * function keeps one normalizeFilters for exactly this reason; the client had
 * none.
 *
 * Exported and pure so it can be CALLED in a test rather than grepped for. A
 * guard that greps this file passes while the code is dead, which has caught
 * this repo nine times.
 *
 * Keys are OMITTED, never sent as null: `Object.keys()` of the result is the
 * client's answer to "is this board filtered at all", the same mechanical
 * derivation isUnfiltered() does server-side, so a new filter counts the moment
 * it exists here.
 */
export type BoardFilterState = {
  q: string;
  location: string;
  remoteOnly: boolean;
  /** Comma-joined subset of remote|hybrid|onsite; "" = any. A LIST, so
   *  "remote or hybrid" is askable — see the toggles in the controls row. */
  workMode: string;
  category: string;
  inclUncat: boolean;
  country: string;
  /** Comma-joined bands, exactly as the URL carries them. */
  experience: string;
  companyTokens: string[];
  salaryFloor: number;
  salaryCeiling: number;
  payBasis: "" | "hourly" | "salaried";
  statedPayOnly: boolean;
  includeUnstatedPay: boolean;
  maxYears: number;
  department: string;
  /** Comma-joined `source` values. */
  vendor: string;
  /** Comma-joined subset of full_time|part_time|contract|temporary|internship;
   *  "" = any. Same list contract as workMode. */
  employmentType: string;
  /** "Hide staffing agencies" — the opt-in decline of the charter's disclosed
   *  agency inventory. Off by default: agencies serve unless asked away. */
  hideAgencies: boolean;
  /**
   * The freshness window in DAYS, as a string, "" = any date.
   *
   * A string because that is what the URL carries and what this page's other
   * multi-value filters (category, country, experience, vendor) already are —
   * one shape from the address bar to the request body, converted to a number
   * in exactly one place, the `maxAgeDays` line above.
   */
  freshness: string;
};

export function boardFilterBody(s: BoardFilterState): Record<string, unknown> {
  const {
    q, location, remoteOnly, workMode, category, inclUncat, country,
    experience, companyTokens, salaryFloor, salaryCeiling, payBasis, statedPayOnly, includeUnstatedPay,
    maxYears, department, vendor, freshness, employmentType, hideAgencies,
  } = s;
  const body: Record<string, unknown> = {
    q: q.trim() || undefined,
    location: location.trim() || undefined,
    // ONE definition of Remote, and it now lives in one place instead of four
    // literals. `remote:true` is a strict subset of work_mode='remote', so
    // sending both ANDs them and drops matches the visitor's own filter should
    // include — 7.6% on {workMode:remote,country:GB}. The legacy boolean serves
    // only the standalone toggle, the one case where no work mode was picked.
    remote: (remoteOnly && !workMode) || undefined,
    workMode: workMode || undefined,
    employmentType: employmentType || undefined,
    category: category || undefined,
    includeUncategorised: category && inclUncat ? true : undefined,
    country: country || undefined,
    experience: experience || undefined,
    companies: companyTokens.length ? companyTokens : undefined,
    salaryFloor: salaryFloor || undefined,
    // SENT EVEN WHEN IT CONTRADICTS THE FLOOR. A ceiling below the floor is
    // refused by normalizeFilters and named in ignoredFilters, which is how the
    // visitor finds out; dropping it here instead would leave them looking at a
    // band the board never applied with nothing on screen saying so.
    salaryCeiling: salaryCeiling || undefined,
    payBasis: payBasis || undefined,
    hasStatedPay: statedPayOnly ? true : undefined,
    includeUnstatedPay: includeUnstatedPay ? true : undefined,
    maxYears: maxYears || undefined,
    department: department.trim() || undefined,
    vendor: vendor || undefined,
    // Literal true only, the sendableOnly rule — the server refuses (and
    // names) anything else, and a narrowing must never ride a truthy string.
    excludeAgencies: hideAgencies ? true : undefined,
    // Company-stated dates only, never our discovery time — "Today" must mean
    // the company posted it today.
    maxAgeDays: Number(freshness) || undefined,
  };
  // DELETED, not left undefined. Object.keys() of the result is this page's
  // answer to "is the board filtered at all" — the client-side twin of
  // isUnfiltered() — so an off filter must not leave a key behind.
  for (const k of Object.keys(body)) if (body[k] === undefined) delete body[k];
  return body;
}

/**
 * THE RÉSUMÉ'S OWN PLACE, AS THE BOARD FILTER job-fit's fit-terms ANSWERS
 * (`placeSearch`, read off the résumé header by job-fit/resume-place.ts).
 *
 * Measured live 2026-12-19 (match bench, twelve résumés): with no place, 93.8%
 * of the résumé flow's top-20 rows were in places the person cannot work and
 * P@10 was 5.8%; with the résumé's place, 64.2%. A US city arrives as its
 * state (a wide enough pool), a remote seeker as remote in their country.
 * Validated here because it is a server answer: anything malformed is no
 * place, which is the search every reader had before.
 */
export type ResumePlaceFilter = { location?: string; country?: string; workMode?: "remote" };
export type ResumePlaceSearch = {
  kind: "near" | "remote";
  label: string;
  filter: ResumePlaceFilter;
  wider: { kind: "remote"; label: string; filter: ResumePlaceFilter } | null;
};
const placeFilterOf = (raw: unknown): ResumePlaceFilter | null => {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const f: ResumePlaceFilter = {};
  if (typeof r.location === "string" && r.location.trim()) f.location = r.location.trim().slice(0, 80);
  if (typeof r.country === "string" && /^[A-Z]{2}$/.test(r.country)) f.country = r.country;
  if (r.workMode === "remote") f.workMode = "remote";
  // A remote filter with no country is the whole world's remote jobs, which is
  // the defect this exists to fix; a place always carries its country.
  return f.country ? f : null;
};
export function resumePlaceFrom(raw: unknown): ResumePlaceSearch | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const filter = placeFilterOf(r.filter);
  if (!filter || (r.kind !== "near" && r.kind !== "remote") || typeof r.label !== "string" || !r.label.trim()) return null;
  const w = r.wider as Record<string, unknown> | null | undefined;
  const wf = w ? placeFilterOf(w.filter) : null;
  return {
    kind: r.kind,
    label: r.label.trim().slice(0, 60),
    filter,
    wider: w && wf && typeof w.label === "string" && w.label.trim() ? { kind: "remote", label: w.label.trim().slice(0, 60), filter: wf } : null,
  };
}

/**
 * Has the READER chosen a place? A location, a country or a remote filter of
 * their own wins over the résumé's: they told us, the résumé only implies it.
 * `applied` is the résumé place already on the page, which is not theirs.
 */
export function readerChosePlace(
  s: Pick<BoardFilterState, "location" | "country" | "remoteOnly" | "workMode">,
  applied: ResumePlaceFilter | null = null,
): boolean {
  const loc = s.location.trim();
  if (loc && loc !== (applied?.location ?? "")) return true;
  if (s.country && s.country !== (applied?.country ?? "")) return true;
  if (s.remoteOnly) return true;
  if (s.workMode && !(applied?.workMode === "remote" && s.workMode === "remote")) return true;
  return false;
}

/** Is the résumé place still what the page is filtered by (the reader has not edited it)? */
export function resumePlaceLive(
  s: Pick<BoardFilterState, "location" | "country" | "workMode">,
  applied: ResumePlaceFilter | null,
): boolean {
  if (!applied) return false;
  return s.location.trim() === (applied.location ?? "")
    && s.country === (applied.country ?? "")
    && (applied.workMode === "remote" ? s.workMode === "remote" : true);
}

/**
 * SENIORITY, AS A REORDER (match bench, 2026-12-19). resumeRoleTerms strips a
 * grade so "staff accountant" searches "accountant" (8-22x the pool), which
 * is right for recall and left a new grad and a twelve-year nurse the
 * identical list. In the résumé flow a posting whose TITLE is plainly out of
 * reach for the reader's evidenced years sinks below the ones in reach: an
 * intern / new-grad / entry title for more than three years, a senior, staff,
 * principal, lead, director or manager title for fewer than three. Never a
 * hide — a reader can still scroll to it — and nothing moves when the years
 * are unknown. Twin of `seniorityOff` in src/components/LiveMatches.tsx; a
 * test holds the two equal.
 */
// "Staff" only where it is a tech grade: a Staff Nurse or a Staff Accountant is not senior.
const SENIOR_TITLE = /\b(?:senior|sr\.?|principal|lead|director|manager|head of|vp|vice president|chief|supervisor)\b|\bstaff\s+(?:software|engineer|data|machine|product|design|scientist|research|ml|backend|front|full|site|security|platform|infrastructure)/i;
// "Entry" only as a level: "Data Entry Clerk" names the work, not the grade.
const ENTRY_TITLE = /\b(?:intern|internship|new grad(?:uate)?|graduate (?:program|scheme)|entry[- ]level|apprentice|trainee|student)\b|\(entry\)/i;
const JUNIOR_TITLE = /\b(?:junior|jr\.?)\b/i;
export function seniorityOff(title: string, years: number | null | undefined): boolean {
  if (typeof years !== "number" || !Number.isFinite(years)) return false;
  if (years < 3) return SENIOR_TITLE.test(title);
  if (years > 3 && ENTRY_TITLE.test(title)) return true;
  return years > 5 && JUNIOR_TITLE.test(title);
}
/** What a mismatched posting's fit is multiplied by when the résumé flow orders it. */
export const SENIORITY_DEMOTION = 0.6;

/**
 * THE RÉSUMÉ FLOW'S ORDER: description-only filler out, fit order with the
 * seniority demotion. Rows whose only match is a word in their description
 * (matchScope "description") are the padding a ranked search adds once a
 * place narrows the title matches; for a search the reader did not type they
 * are dropped, unless they are all there is. Unscored rows keep their order
 * behind the scored ones, the in-reach ones first.
 */
export function resumeFlowOrder<T extends { id: string; title: string; matchScope?: string }>(
  list: T[],
  fits: Record<string, number | null | undefined>,
  years: number | null | undefined,
  role = "",
): { list: T[]; droppedDescriptionOnly: number } {
  // The reach rule Jobs for you and the scan card use (lib/card-place), so one
  // résumé's "Engineer II" cannot top this list and sink in that one.
  const off = (j: T) => outOfReach(j.title, years, role);
  const titled = list.filter((j) => j.matchScope !== "description");
  const base = titled.length > 0 ? titled : list;
  const key = (j: T) => (fits[j.id] as number) * (off(j) ? SENIORITY_DEMOTION : 1);
  const scored = base.filter((j) => typeof fits[j.id] === "number").sort((a, b) => key(b) - key(a));
  const unscored = base.filter((j) => typeof fits[j.id] !== "number");
  const unscoredOrdered = [...unscored.filter((j) => !off(j)), ...unscored.filter(off)];
  return { list: [...scored, ...unscoredOrdered], droppedDescriptionOnly: list.length - base.length };
}

/**
 * MAY THE COUNTRY PICKER STILL PRINT ITS NUMBERS?
 *
 * get_country_facet TAKES NO PARAMETERS. It counts job_board_postings where
 * country is not null and missing_since is null, groups by country and returns
 * the top 40 — the whole board, every time, whatever the reader has narrowed
 * to. So a page filtered to category=design, or to Remote, or to a salary
 * floor, still offered "United States 253,609" beside a few thousand rows: a
 * real number answering a question nobody asked. That is the same defect the
 * industry rail carried until it was fixed, and it is the one this file keeps
 * paying for — a board-wide figure printed underneath a narrowed page.
 *
 * FILTERED COUNTS ARE NOT AVAILABLE CHEAPLY, and this is a decision rather
 * than an omission. The filtered-facet branch already spends its whole
 * FACET_DEADLINE (1.5s with a text query) on per-category count_jobs_capped
 * calls, and its own comment records those as the single largest cost of a
 * text search. Forty more country counts would push the category numbers into
 * truncation — and the category numbers are the ones the rail depends on.
 *
 * So the rule the rail follows applies here too: ABSENT IS NOT ZERO, AND
 * BOARD-WIDE IS NOT FILTERED. Under any other filter the picker keeps its
 * OPTIONS — membership is still right, only the numbers are wrong — and drops
 * the counts. MultiSelectFilter already renders nothing for an undefined
 * count, so there is no new shape to introduce.
 *
 * `country` ITSELF IS EXCLUDED FROM THE TEST, and that is not a loophole. The
 * facet is computed with no country predicate at all, so while a country
 * selection is the only thing narrowing the board, each row's number is
 * exactly "how many you would get if you picked this one instead" — which is
 * the question a picker asks. It is the same move the category rail makes when
 * it strips `category` from its own facet request so the facet can answer "how
 * many in each field".
 *
 * DERIVED FROM THE REQUEST BODY, never from a hand-written list of filters.
 * A hand-written list goes stale the first time a twelfth filter is added, and
 * then a board-wide number quietly reappears under a narrowed page.
 */
export function countryCountsStillTrue(body: Record<string, unknown>): boolean {
  return Object.keys(body).every((k) => k === "country");
}

/**
 * MAY AN EMPLOYER OPTION STILL PRINT ITS COUNT? (BOARD-04)
 *
 * The same rule, on the employer typeahead. An option's `open` is that
 * employer's roles on the whole board; under a field, a place or a search
 * the option produces fewer, so "(1,204)" beside a name was a promise the
 * click did not keep. The names stay under every filter; the numbers print
 * only while the employer selection is the only thing narrowing the board.
 */
export function companyCountsStillTrue(body: Record<string, unknown>): boolean {
  return Object.keys(body).every((k) => k === "companies");
}

/**
 * Which filters are narrowing the board right now — derived MECHANICALLY from
 * the body above rather than re-listed by hand.
 *
 * `q` is excluded because it lives in the always-visible search box rather than
 * behind the mobile Filters button, and `includeUncategorised` because it
 * WIDENS. Everything else counts, including any filter added later, which is
 * the whole point: the number on that button was a hand-maintained list and
 * went stale three times.
 */
export function activeBoardFilterKeys(s: BoardFilterState): string[] {
  return Object.keys(boardFilterBody(s)).filter((k) => k !== "q" && k !== "includeUncategorised");
}

/**
 * MAY A COVERAGE PERCENTAGE STILL PRINT ON THIS PAGE?
 *
 * The same defect as the country picker above, one sentence over, and this one
 * was worse because the sentence exists to explain a THIN result. get_filter_
 * coverage() takes no parameters either: it is one scan over every posting the
 * board can serve, and coverageDisclosure() in the edge function uses the
 * applied filters ONLY to pick which keys to emit — never to scope a value. So
 * the fraction is the board's, always, and the page printed it in the results
 * header of a narrowed page as "Employers state … on 23% of postings".
 *
 * MEASURED LIVE 2026-09-26 (anon key, countOnly probes, both halves uncapped):
 *
 *   filterCoverage.hasStatedPay came back 0.235 on every probe, including the
 *   unfiltered board, while the same slice really states an annual figure on
 *     country=SE ................  6 / 3,119 =  0.2%   (printed 24%, 123x)
 *   CA + healthcare ............ 1,300 / 2,243 = 58.0%   (printed 24%)
 *   filterCoverage.workMode came back 0.232 on every probe, while
 *     vendor=pinpoint .......... 3,557 / 3,557 =  100%   (printed 23%, and
 *                                that filter hides not one row of the page)
 *
 * Wrong in both directions, so a reader cannot even treat it as a floor.
 *
 * AND THE FIGURE DOES MOVE — WITH THE REFRESH PASS, NEVER WITH THE SCOPE. Two
 * hours later the same probes returned 0.239 / 0.233 / 0.457 / 0.933, again
 * identical across a one-filter body and a five-filter body. That is the whole
 * shape of the defect in one observation: the number is a property of the board
 * at a moment, and the page was attributing it to a slice.
 *
 * WHY THE FIX IS TO DROP THE FIGURE RATHER THAN SCOPE IT. Scoped shares were
 * priced first, live: a scoped share needs a counted numerator AND a counted
 * denominator per field, and one countOnly probe on this board took 438-1,242ms
 * (ten probes above, median ~800ms). Nine coverage fields is up to eighteen
 * counted queries — 12-16s of counting for one sentence — and four of the
 * fields cannot be scoped at all, because "states a country", "states a
 * department", "states a pay basis" and "states a year count" are not
 * expressible through the list API's filters. On top of that, any slice over
 * COUNT_CAP returns a capped total on both halves, and a share of two capped
 * counts is not a measurement. So: ABSENT IS NOT ZERO, AND BOARD-WIDE IS NOT
 * FILTERED. A clause keeps its percentage only while its own filter family is
 * the only thing narrowing the board; otherwise the percentage goes and the
 * sentence says why. The page's scoped, EXACT figures already exist for the two
 * families that can be counted for free — the `disclosure` probes below — and
 * they are counts, not shares, so they cannot round 0.2% into a comfortable 24%.
 *
 * DERIVED FROM THE REQUEST BODY THAT THE RESPONSE ANSWERED, never from a
 * hand-written list of filters, and it FAILS CLOSED: a body key this map does
 * not know is treated as a narrowing, so a twelfth filter costs the sentence
 * its percentage (silence) rather than leaving a board-wide number under a
 * narrowed page (a false claim). The families below are the filter keys that
 * bind the SAME column as the coverage figure — the whole pay band is one
 * family because dropping one of its controls still leaves the others hiding
 * the postings the figure is about.
 */
export const COVERAGE_FAMILIES = {
  pay: ["salaryFloor", "salaryCeiling", "payBasis", "hasStatedPay", "includeUnstatedPay"],
  workMode: ["workMode", "remote"],
  experience: ["experience"],
  country: ["country"],
  maxYears: ["maxYears"],
  department: ["department"],
  employmentType: ["employmentType"],
  vendor: ["vendor"],
} as const;
export type CoverageFamily = keyof typeof COVERAGE_FAMILIES;
export function coverageStillBoardWide(narrowing: readonly string[], family: CoverageFamily): boolean {
  const own = COVERAGE_FAMILIES[family] as readonly string[];
  return narrowing.every((k) => own.includes(k));
}

/**
 * The keys of a list body that NARROW the board, as opposed to shaping the page.
 *
 * Read off the body the request actually carried, so a filter added later is
 * counted the day it exists. Only paging and response-shape keys are removed;
 * everything else — `q`, `location`, `hasDescription`, a `sort` that excludes
 * unpriced rows — genuinely changes which postings the page is drawn from, and
 * a coverage figure taken over the whole board does not describe any of them.
 */
export function narrowingBodyKeys(body: Record<string, unknown>): string[] {
  const SHAPE = new Set(["action", "limit", "offset", "cursor", "includeFacets", "countOnly", "facetCounts"]);
  return Object.keys(body).filter((k) => {
    if (SHAPE.has(k) || body[k] === undefined) return false;
    // AN ORDER IS NOT A NARROWING — EXCEPT THE ONE ORDER THAT MIGHT BE, AND THIS
    // FAILS CLOSED ON IT.
    //
    // `sort` rides every list body (the default browse asks for newest explicitly
    // so undated rows stop taking our crawl stamp), and reordering rows cannot
    // change which postings a coverage figure describes. `sort: "salary"` is
    // treated as a narrowing anyway, and the reason is that this function runs
    // BEFORE the reply: it cannot know which salary route answered. On a
    // salary-sorted TEXT search the server does drop every posting with no
    // comparable figure and says so (`salaryStatedOnly`, set at exactly one exit),
    // so that page is genuinely narrower than the board; on a salary-sorted BROWSE
    // nothing is dropped — unpriced rows sort last, which is what this file's own
    // order caption says two hundred lines down, and the audit's verifier measured
    // offset 200,000 of that sort returning 10 of 10 rows with no annual figure.
    // Since one of the two is narrower and the request cannot tell them apart, the
    // key counts as a narrowing: the cost is silence on a browse where a
    // board-wide percentage would in fact have been true, and the alternative is a
    // board-wide percentage under a page that dropped 87% of the board. Judged by
    // the VALUE and not the key, because treating the key itself as a narrowing
    // would have silenced the sentence on every page the day the default browse
    // started naming its order.
    if (k === "sort") return body[k] === "salary";
    return true;
  });
}

/**
 * ONE SHAPE FOR THE KEYSET COORDINATE, so the response type and the ref that
 * carries it between requests cannot disagree about it.
 *
 * Exported because the round-trip is the property under test: a guard has to be
 * able to assert that the `k` the server sent comes back in the next request
 * body, which is the cross-runtime check project_claim_drift asks for and which
 * two source regexes over the edge function cannot see.
 */
export type BoardCursor = { ep: string; id: string; k?: "pa" };

interface BoardResponse {
  jobs: BoardJob[];
  // Issued by the server per list response; echoed back on click so relevance
  // can be measured by position instead of guessed at.
  searchId?: string;
  // null when the exact count timed out server-side (broad freshness windows on
  // the 570k table trip the statement limit). Never render a number from this
  // without a typeof check — the server sends null rather than a wrong 0.
  /**
   * The EXACT segment: postings whose TITLE matches. Always the published
   * figure, and monotone — filters are conjuncts, so it can only shrink.
   */
  total: number | null;
  /**
   * The RELATED segment: postings that match only in the description.
   *
   * Optional-ABSENT on purpose. `undefined` means the server did not compute a
   * second segment for this request; `0` means it did and found none. Collapsing
   * those two into one number is how "no related matches" becomes
   * indistinguishable from "this build does not have segments", which is the
   * emitter-with-no-reader shape all over again.
   */
  relatedTotal?: number;
  relatedCapped?: boolean;
  /** The description tier missed its clock (n482): the related segment was not
   *  read, which is not zero. `total` and the rows are title matches only. */
  relatedUnavailable?: boolean;
  countUnavailable?: boolean;
  /** Employer tokens of the request the board does not carry (sweep S11-020):
   *  sent only when every employer the request scopes to is outside the
   *  catalogue, never for an employer whose board is empty today. */
  unknownCompanies?: string[];
  /** A pay-ordered first page with nothing on it, and why: no match states pay,
   *  or the pay read failed. Either way the matches exist, so "nothing matches"
   *  would be false. */
  sortUnavailable?: "no-stated-pay" | "unavailable";
  /** Proven floor when the exact total is unknowable (fuzzy tier at its cap):
   *  "at least this many match". Render as "M+", never as a total. */
  totalAtLeast?: number;
  /** Curated suggestion when the query exactly matches other people's typos
   *  ("manger") or a term the board's stock doesn't use ("krankenschwester").
   *  Results are untouched; this renders as a one-click banner. */
  didYouMean?: string;
  // The count stopped at the server's cap: the true figure is higher, so render
  // it as "10,000+" rather than as an exact total.
  countCapped?: boolean;
  ignoredFilters?: string[];
  droppedTerms?: string[];
  // ── DISCLOSURES THE SERVER HAS ALWAYS SENT AND NOTHING READ ───────────────
  // Ten keys were spread across all seven list exits, guarded by tests that
  // assert the SERVER emits them, and rendered by nothing. The tests passed the
  // whole time. Same shape as the keyset cursor that was null on every response
  // for five days: confirmed present, doing nothing.
  /**
   * Fraction of the board (0-1) each ACTIVE filter can even see. A searcher who
   * sets a pay floor and gets twelve results cannot otherwise tell whether the
   * market is empty or whether they are looking at a fifth of it.
   *
   * ONE BLOCK, NOT TWO. This used to carry an older measurement (pay 13.2%,
   * work mode 29.6%, experience 40.8%) stacked above the current one, so the
   * field documented two different answers to the same question and only the
   * lower block attached as JSDoc. Superseded numbers are replaced here, not
   * appended.
   *
   * Measured on the servable board, 2026-08-25, over 559,805 rows: pay stated
   * 112,524 (20.1%), salary_period 59,505 (10.6%), min_years 162,032 (28.9%),
   * work_mode 157,584 (28.1%), department 226,631 (40.5%), experience_band
   * usable 241,198 (43.1% — 318,607 of the non-null values are "unspecified"
   * and match nothing).
   *
   * THE PAY-STATED LINE ABOVE IS A 2026-08-25 READING OF A COLUMN THIS FIELD NO
   * LONGER DESCRIBES, and it is left dated rather than deleted because that is
   * the only form a superseded measurement may survive in. It counted the
   * ANNUALISED figure. On 2026-09-27 the states-pay filter moved onto the
   * employer's verbatim pay field and the server's `hasStatedPay` here is that
   * column's share: read live from this board at 2026-09-27T03:29:32Z the block
   * is payBasis 0.131, hasStatedPay 0.237, salaryFloor 0.237 against a deployed
   * bundle still binding the old column, and 0.283 is the pay field's share on a
   * board-wide scan the same morning. So this field's pay figure is ~28% (2026-09-27),
   * not the 20.1% above, which was measured 2026-08-25, once the matching bundle is serving — and salaryFloor's ~23.7% is the
   * one that still describes the annualised-and-convertible column.
   *
   * `vendor` IS here and IS rendered, at 100%: `source` is populated on every
   * row, and "all of it" is a real answer to "what can this filter see".
   * Omitting it would make the line's silence about vendor indistinguishable
   * from its silence about a filter nobody switched on.
   */
  filterCoverage?: {
    salaryFloor?: number; workMode?: number; experience?: number; country?: number;
    salaryCeiling?: number; payBasis?: number; hasStatedPay?: number; maxYears?: number;
    department?: number; vendor?: number;
    /** Emitted since the employment-type filter shipped; this type omitted it
     *  and the renderer had no clause, so the one filter over a column
     *  employers leave blank most often published no coverage at all. */
    employmentType?: number;
  };
  /**
   * WHEN THE FIGURES ABOVE WERE COUNTED, and they do not print without it.
   *
   * Every fraction in `filterCoverage` is a snapshot of the board at one moment —
   * MEASURED 2026-09-26, the same five probes read 0.235/0.232/0.452/0.928 and,
   * two hours later, 0.239/0.233/0.457/0.933 — and project_stat_provenance's rule
   * is that a public stat names its date basis. The server stamps the coverage
   * block with the pass that counted it and withholds the stamp on the one path
   * that can still substitute a 2026-08-25 pinned constant, so an absent stamp
   * means "this reply cannot date these numbers" and the renderer prints no
   * percentage at all. An older deployed bundle therefore degrades to silence,
   * never to an undated claim.
   */
  filterCoverageAt?: string;
  /**
   * HOW MANY ROWS ON THIS PAGE THE PAY FLOOR, CEILING AND ORDER CANNOT COMPARE.
   *
   * Counted by the server from the rows it served, so unlike every fraction in
   * filterCoverage it is PAGE-scoped and stays true under any narrowing — which
   * is why it is the one pay figure that may print beside a filtered count.
   * `rows` is a floor, not a total: it counts postings printing a rate with no
   * annualised figure behind it and cannot see one we annualised but could not
   * convert to dollars (42 such rows board-wide, 2026-09-27T02:07:00Z). Absent
   * when zero, and absent from an older deployed bundle, in which case the page
   * prints nothing rather than guessing.
   */
  payTextWithoutAnnual?: { rows?: number; of?: number };
  /** Phrases lifted OUT of the query and applied as filters instead — typing
   *  "work from home nurse" searches "nurse" among remote roles. The rewrite is
   *  good; doing it silently is not. */
  intentFilters?: string[];
  /** Terms the searcher asked NOT to see, via "not X" or "-x". Disclosed so
   *  a filter they cannot see is not one they cannot undo. */
  excludedTerms?: string[];
  /** A pay-sorted page excludes every posting with no stated salary. */
  salaryStatedOnly?: boolean;
  /** The location typed, and the places actually searched on its behalf. */
  locationExpandedFrom?: string;
  locationSearched?: string[];
  /** A pay figure was read out of the query TEXT and applied as a floor. */
  salaryFromQuery?: number;
  /** The freshness window asked for was wider than the board retains. */
  maxAgeClampedTo?: number;
  /** A "new since" window counts the employer's stated date, not our crawl. */
  postedAfterUsesStatedDate?: boolean;
  /** The opt-out hid staffing-agency postings from this page — row-selecting,
   *  so it is echoed like every other narrowing the totals rode through. */
  agenciesExcluded?: boolean;
  /** The query matched an employer name; this is the name that matched. */
  companyMatched?: string;
  /** Exact whole-word tier answered, rather than the ranked scorer. */
  exactWordMatch?: string;
  /**
   * WHICH SET THE REQUESTED ORDER WAS APPLIED TO — the field the order claim on
   * this page is printed FROM, never the sort the page asked for.
   *
   * "matchSet"        the database ordered every row the matcher selected, so
   *                   the order is true of the whole set and a plain offset
   *                   pages it. `sortMatcher` names that set.
   * "relevanceWindow" the order was applied to search_jobs' top `sortScopeRows`
   *                   by relevance and to nothing else. Measured on production
   *                   2026-09-26 before this field existed: q="nurse" with
   *                   sort=newest served 3 cards, hasMore false, under total
   *                   10,000+, while 39 nurse postings with a NEWER stated date
   *                   sat outside the window — and the page said "Sorted by
   *                   newest first" over them.
   *
   * ABSENT means the server made no statement, and an absent field is not a
   * licence to claim the strong one: every branch below treats missing as
   * "window", so an older deployed bundle (this project's ~4.5MB deploy that
   * silently serves the previous version) degrades to the weaker true sentence
   * rather than to the false one.
   */
  sortScope?: "matchSet" | "relevanceWindow";
  /**
   * How many rows the order could see, when it only saw a window.
   *
   * OPTIONAL-ABSENT, AND NEVER DEFAULTED. This was read as
   * `data?.sortScopeRows ?? 200` in two places, so every exit that ordered
   * something and said nothing about it printed "the closest 200 matches" — a
   * bound no response had sent, over a route whose window is 400. A number the
   * server did not measure may not appear on the page (house rule: never state a
   * figure the data cannot support), so the sentence has a bound-free form and
   * the numeric one is reachable only through a `typeof … === "number"` test.
   */
  sortScopeRows?: number;
  /** The set a "matchSet" order covers, because the sentence has to name it: a
   *  title match set is not every posting the relevance page would show (the
   *  description tier is outside it), and an employer set is not a title match at
   *  all — the routed company exit matches on company_token. */
  sortMatcher?: "title" | "company";
  /**
   * The page is TWO ORDERED GROUPS, not one ordering.
   *
   * Set by the includeUncategorised browse, which serves the chosen field's rows
   * and then the fieldless ones, each half ordered by the requested key. The date
   * claim above the list is true inside a group and false across the seam, so the
   * page discloses the grouping rather than quietly making the stronger claim.
   */
  bucketedOrder?: boolean;
  /** The query's tail was read as a place and the search re-run as q+location
   *  ("nurse london" -> nurse IN London). The board changed what was asked, so
   *  it says so — and offers to make the split real. */
  locationSplit?: { q: string; location: string };
  // Server-computed "a full page came back", so pagination survives a missing total.
  hasMore?: boolean;
  // Raw rows the server consumed for this page. Once same-role-different-location
  // clusters are folded, displayed rows no longer equal rows read, so paging by
  // jobs.length would re-show a collapsed result's siblings as new hits.
  nextOffset?: number;
  /**
   * The keyset successor, WITH THE KIND OF COORDINATE IT IS.
   *
   * `k` is declared because the server now REFUSES a cursor whose kind does not
   * match the order being paged (`wantK`, and `if (k !== wantK) return null`):
   * the dated walk's coordinate is a posted_at value (k "pa") and the discovery
   * walk's is an effective_posted value (k absent). It survived here only because
   * JavaScript copies the whole object — the type said `{ep, id}` and so did the
   * ref — and any future normalisation of either would have dropped `k` silently,
   * at which point every cursor on the ordinary browse is refused and the board's
   * most common request falls back to the offset paging this change exists to
   * avoid (measured 2026-08-18: 4 of 8 page-one-to-page-two transitions
   * overlapped, the worst pair repeating 9 of 60 rows and hiding 9 others).
   * Declared as the union the server can send rather than `string`, so a value it
   * does not know cannot be invented here either.
   */
  nextCursor?: BoardCursor | null;
  totalAllCompanies: number;
  /** The corpus INCLUDING closed postings. Optional: absent until the count
   *  has been taken, and never defaulted to totalAllCompanies — equating the
   *  two would assert something false about what is searchable. */
  trackedTotal?: number;
  // Untrimmed company count — the served `companies` array is capped (top-N by
  // count) for payload weight, so stat displays must use this, not .length.
  //
  // IT IS THE UNFILTERED TOKEN GROUPING and must never be paired with a
  // serving-filtered opening count in one sentence: it includes boards whose
  // every posting has been withdrawn or has aged past the 30-day window.
  companiesCount?: number;
  /**
   * Boards with AT LEAST ONE OPEN POSTING — the servable denominator, taken in
   * the same pass and under the same two predicates as `total`. Optional
   * because a cached facet row written before migration 20260909214000 has no
   * such number, and every surface that would print it drops the clause rather
   * than falling back to companiesCount.
   */
  companiesOpenCount?: number;
  /**
   * THE EMPLOYER FACET CARRIES NO `count`, AND THAT IS THE FIX.
   *
   * It used to carry companiesFacet.count — count(*) GROUP BY company_token
   * with NEITHER serving predicate — which the board deliberately leaves
   * unfiltered because an orphan prune DELETES by it (migration
   * 20260825190000). Rendered on this page it contradicted the very filter it
   * set: measured 2026-09-09, the median employer was ~1% over and PwC was
   * 3,254 against a filtered 2,119.
   *
   * `open` is the servable count under both predicates (migration
   * 20260909214000), summed across an employer's merged sub-boards. It is
   * OPTIONAL: during the deploy window the server has no such number and sends
   * none, and every render site below prints the name alone rather than a
   * number it cannot stand behind.
   */
  companies: Array<{ token: string; name: string; open?: number; tokens?: string[] }>;
  categories?: Record<string, number>;
  // OPTIONAL ON PURPOSE, and it is not a style choice. Declared as
  // `string[]` this read `data.failedSources.length` with no guard and
  // TypeScript was satisfied — while the SALARY exit did not send the field at
  // all, so every pay-sorted keyword search threw and the whole page fell into
  // the error boundary (live on production until 2026-08-22). A response field
  // is only non-optional if EVERY server exit emits it, and nothing checks that
  // across the runtime boundary. Optional makes the compiler ask for the guard.
  failedSources?: string[];
  /** The UNCAPPED number of failing feeds, beside the capped sample above.
   *  Optional for the same reason as failedSources and then some: today NO
   *  list exit sends it (only `status` does), so the page must be able to say
   *  "at least N" from the sample alone. See unreachableFeeds(). */
  failedCount?: number;
  refreshedAt: string | null;
  /** Ranked path: role-alias phrases the server also searched (disclosed in the UI). */
  aliases?: string[];
  /** Typo fallback: the original query these are the CLOSEST (not exact) matches for. */
  fuzzy?: string;
  /** Set when results came from the SEMANTIC tier (nearest-by-meaning after
   *  every keyword tier found nothing). The UI must disclose it — these are
   *  related roles, never presented as exact matches. */
  semantic?: string;
  /** Ranked path served the page ordered by relevance. When absent on a typed
   *  search, the recency fallback answered — the sort line must not claim
   *  relevance ordering it didn't do. */
  ranked?: boolean;
  /** Set ONLY when a semantic retrieval FAILED — deadline, or the RPC errored —
   *  rather than looked and declined. "Nothing matched" leaves this absent, so
   *  its presence always means the search was not as complete as it looks and
   *  the page must not claim otherwise. */
  semanticDegraded?: string;
  /** Set when close-match rows were APPENDED to a thin exact page (the rows
   *  themselves carry closeMatch: true). Disclosed above the list. */
  fuzzyExtra?: { q: string; count: number };
  totalBeforeExclusions?: number;
}

// Mirrors JOB_CATEGORIES in the edge function — the filterable fields.
const CATEGORY_IDS = [
  "engineering", "data_ai", "design", "product", "marketing", "sales",
  "customer", "finance", "legal", "people_hr", "operations", "healthcare",
  "science", "education", "hospitality_retail", "security", "admin", "other",
] as const;

const PAGE = 60;

/** The model useCompanyProfile is handed off a company page: its token is null, so no reader is asked. */
const NO_LANDER_MODEL = buildLanderModel({
  token: "", storedName: null, bakedName: null, cachedName: null, listTotal: null, listFloor: false,
  feedTotal: null, feedFloor: false, feedAsOf: null, boardReadAt: null, source: null, agency: false,
  collision: null, isUsajobs: false, loading: true, error: false, budgetRefusal: false,
  gated: { verdict: "unknown", withheld: null }, verdict: "unknown", growth: "unknown", layoffRows: 0, visitorFilters: [],
});

// Fallback company display name from a token, used only until the real name loads
// (e.g. "public-storage" → "Public Storage").
function prettyToken(token: string): string {
  return token.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()).trim();
}

// Localized country display names from the browser's own Intl data — no
// translation keys to maintain, falls back to the raw code if unknown.
function countryLabel(code: string): string {
  try {
    return new Intl.DisplayNames(undefined, { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/**
 * WHAT A SIGNED-OUT CLICK ASKED FOR, KEPT ACROSS THE SIGN-IN (NB-3).
 *
 * "Alert me", Save job, Save search, Watch and Prepare sent a signed-out
 * reader to a bare /auth, which lands on the account page: the board, its
 * filters and the thing they clicked were all gone. The click is kept here
 * with the page it was made on, and the board does it once when it mounts
 * signed in on that page. localStorage, not sessionStorage: a sign-in link
 * opened from the mail lands in a new tab. An hour, then it is dropped.
 */
export const PENDING_BOARD_ACTION_KEY = "rb_board_pending_action";
const PENDING_BOARD_ACTION_TTL_MS = 60 * 60_000;
export type PendingBoardAction =
  | { kind: "saveJob"; job: { id: string; company: string; title: string; applyUrl: string; location: string } }
  | { kind: "saveSearch"; alert: boolean }
  | { kind: "watch"; promise: boolean }
  // tailor: "Tailor my résumé for this" from the fit check: the tailored résumé alone (tailorOnly), not Prepare.
  | { kind: "prepare"; jobId: string; tailor?: boolean };
function stashBoardAction(a: PendingBoardAction, now: number = Date.now()): void {
  try { localStorage.setItem(PENDING_BOARD_ACTION_KEY, JSON.stringify({ ...a, at: now, path: window.location.pathname })); } catch { /* blocked storage: the sign-in still returns here */ }
}
/** The kept click for this page, still inside its hour, or null. Does not remove it. */
function peekBoardAction(now: number = Date.now()): PendingBoardAction | null {
  try {
    const raw = JSON.parse(localStorage.getItem(PENDING_BOARD_ACTION_KEY) ?? "null") as (PendingBoardAction & { at?: unknown; path?: unknown }) | null;
    if (!raw || typeof raw.at !== "number" || now - raw.at > PENDING_BOARD_ACTION_TTL_MS || now < raw.at) return null;
    if (raw.path !== window.location.pathname) return null;
    if (raw.kind === "saveJob" && raw.job && typeof raw.job.id === "string") return { kind: "saveJob", job: raw.job };
    if (raw.kind === "saveSearch") return { kind: "saveSearch", alert: raw.alert === true };
    if (raw.kind === "watch") return { kind: "watch", promise: raw.promise !== false };
    if (raw.kind === "prepare" && typeof raw.jobId === "string") return { kind: "prepare", jobId: raw.jobId, ...(raw.tailor === true ? { tailor: true } : {}) };
    return null;
  } catch { return null; }
}
function clearBoardAction(): void {
  try { localStorage.removeItem(PENDING_BOARD_ACTION_KEY); } catch { /* blocked */ }
}

// Saved on this device, no account (growth round 4): lib/device-saved-jobs.
export { DEVICE_SAVED_JOBS_KEY } from "@/lib/device-saved-jobs";

/**
 * A function's refusal as the page can read it: the HTTP status and the JSON
 * body supabase-js keeps on error.context (a Response). Nulls when the error
 * carries neither (a network failure, a thrown fetch).
 */
async function refusalOf(error: unknown): Promise<{ status: number | null; body: Record<string, unknown> | null }> {
  const ctx = (error as { context?: unknown } | null)?.context as { status?: unknown; clone?: () => unknown; json?: () => Promise<unknown> } | undefined;
  const status = typeof ctx?.status === "number" ? ctx.status : null;
  let body: Record<string, unknown> | null = null;
  try {
    const r = (typeof ctx?.clone === "function" ? ctx.clone() : ctx) as { json?: () => Promise<unknown> } | undefined;
    if (r && typeof r.json === "function") {
      const b = await r.json();
      if (b && typeof b === "object" && !Array.isArray(b)) body = b as Record<string, unknown>;
    }
  } catch { /* not JSON, or already read */ }
  return { status, body };
}

/** The board's refusal of a page too deep to serve by offset: a 400 whose body says offset_too_deep. */
async function isOffsetTooDeep(error: unknown): Promise<boolean> {
  if (!error) return false;
  const { status, body } = await refusalOf(error);
  return status === 400 && body?.error === "offset_too_deep";
}

/**
 * WHY NOT ONE POSTING ON THE PAGE HAS A SCORE (MATCH-09).
 *
 * The header over a fit-ranked page with nothing scored said one thing, that
 * none of the postings has a description we can score, whatever the cause. It
 * said it of a résumé the scorer read no skill in (every posting null, and
 * none of them the reason), of an hourly allowance already spent, of a scorer
 * that did not answer, and of scores still on their way. The cause is read
 * from the same state the cards and the open posting read:
 *   - "resume": job-fit named the résumé (no_resume_terms) for any posting.
 *     One is enough: it is true of every posting that résumé is scored with;
 *   - "scoring": an id is still unanswered and nothing is holding it back;
 *   - "limit" / "failed": an unanswered id is held by the allowance or by a
 *     failed call (the allowance first: it is the one a retry cannot lift);
 *   - "descriptions": every id is answered, and each is a posting we hold no
 *     description for. The one case the old sentence was true of;
 *   - "unreadable": every id is answered and at least one description is held
 *     but could not be read (no_recognised_terms).
 */
export type FitHeaderCause = "resume" | "scoring" | "limit" | "failed" | "descriptions" | "unreadable";
export function fitHeaderCause(
  ids: string[],
  fits: Record<string, number | null>,
  why: Record<string, string | undefined>,
  heldOf: (id: string) => "limit" | "failed" | null,
): FitHeaderCause {
  if (ids.some((id) => why[id] === "no_resume_terms")) return "resume";
  const waiting = ids.filter((id) => !(id in fits));
  if (waiting.length > 0) {
    const held = waiting.map(heldOf);
    if (held.includes("limit")) return "limit";
    if (held.every((h) => h === "failed")) return "failed";
    return "scoring";
  }
  return ids.some((id) => why[id] === "no_recognised_terms") ? "unreadable" : "descriptions";
}

/** The one reason for an undecided live check that is the employer's feed's doing (job-board's verify, `uncheckable[id]`). */
const PAGE_CAPPED = "page-capped";

/** Why a posting has no fit score: job-fit's own reasons, and this page's for an id job-fit did not answer. */
type BoardFitWhy = UnscoredFitReason | "not_found";
/** The reason a card is given: job-fit's own, or none (the card's plain "not scored") for one it does not know. */
const cardFitWhy = (why: BoardFitWhy | undefined): UnscoredFitReason | undefined => (why === "not_found" ? undefined : why);

/**
 * THE PANE'S AGE IS THE CARD'S (NB-22): src/lib/listing/age.ts, the rule the
 * card prints, so the two cannot disagree about one posting. Null for an
 * undated posting and for a system that re-dates a posting when it is
 * edited, whose date is not the day the employer posted it.
 */
function paneAgeDays(job: Pick<BoardJob, "id" | "postedAt"> & { source?: string | null }): number | null {
  // In the reader's own day, as the card counts it: undefined (a runtime that
  // names no zone) is the UTC count.
  const age = listingAge(job as Parameters<typeof listingAge>[0], new Date(), readerTimeZone());
  return age.kind === "dated" ? age.days : null;
}

/**
 * A held employer watch, widened to cover `boards` as well (S10-157), or null
 * when there is nothing to write: the watch already covers them, or the row
 * is not a plain employer watch (it carries any filter besides its boards),
 * which this never rewrites.
 */
export function widenedWatchParams(held: unknown, boards: string[]): { company?: string; companies: string[] } | null {
  if (!held || typeof held !== "object" || Array.isArray(held)) return null;
  const h = held as { company?: unknown; companies?: unknown };
  if (Object.keys(h).some((k) => k !== "company" && k !== "companies")) return null;
  const own = typeof h.company === "string" && h.company ? [h.company] : [];
  const list = Array.isArray(h.companies) ? h.companies.filter((x): x is string => typeof x === "string" && !!x) : [];
  const covered = new Set([...own, ...list]);
  const before = covered.size;
  if (before === 0) return null;
  for (const b of boards) if (b) covered.add(b);
  if (covered.size === before) return null;
  return { ...(own.length ? { company: own[0] } : {}), companies: [...covered] };
}

/** The reader's own calendar day, YYYY-MM-DD: what an Apply click is dated (S10-159). */
function localCalendarDay(now: Date = new Date()): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

function daysAgo(iso: string | null): number | null {
  if (!iso) return null;
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return Number.isFinite(d) && d >= 0 ? d : null;
}

// Human re-verification age for the detail panel ("re-checked 43m ago").
// Coarse buckets — the point is trust, not a stopwatch.
function agoLabel(iso: string, t: (k: string, d: string, o?: Record<string, unknown>) => string): string {
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms) || ms < 0) return t("jobsPage.agoJustNow", "just now");
  const min = Math.floor(ms / 60_000);
  if (min < 2) return t("jobsPage.agoJustNow", "just now");
  if (min < 60) return t("jobsPage.agoMinutes", "{{count}}m ago", { count: min });
  const h = Math.floor(min / 60);
  if (h < 48) return t("jobsPage.agoHours", "{{count}}h ago", { count: h });
  return t("jobsPage.agoDays", "{{count}}d ago", { count: Math.floor(h / 24) });
}

// Stored descriptions occasionally carry residual HTML entities the ingest
// text-extraction missed (&#xa0; was rendering literally in the panel) —
// decode the common ones at display time so every stored row is fixed at
// once, no re-ingest needed.
const decodeEntities = (s: string) =>
  s
    .replace(/&#x?[0-9a-f]+;/gi, (m) => {
      try {
        const hex = m[2]?.toLowerCase() === "x";
        const code = parseInt(m.slice(hex ? 3 : 2, -1), hex ? 16 : 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : " ";
      } catch { return " "; }
    })
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&");

// Rows are normalized ONCE as they land in state, so every render site (cards,
// panel, JSON-LD, kits) inherits the same fixes: residual HTML entities in
// titles/company names, and the duplicated-leading-phrase title artifact some
// ATS exports produce ("Registered Nurse Registered Nurse RN"). Pure display
// hygiene — nothing is invented, only vendor escaping/concatenation undone.
const normalizeRow = <T extends { title: string; company: string | null }>(j: T): T => {
  const title = cleanJobTitle(j.title);
  const company = j.company ? decodeNameEntities(j.company) : j.company;
  return title === j.title && company === j.company ? j : { ...j, title, company };
};

// Company-initial avatar: an honest visual anchor per card. We don't store
// company domains, so real logos aren't possible without guessing — a
// deterministic colored monogram scans just as fast and never shows the
// wrong company's logo.
const AVATAR_HUES = [212, 262, 330, 24, 160, 96, 45, 288] as const;
const avatarHue = (s: string) => AVATAR_HUES[[...s].reduce((n, c) => n + c.charCodeAt(0), 0) % AVATAR_HUES.length];

// The served employer facet is a HEAD (top 150) — the tail arrives from
// action:company-suggest. Local matches render instantly while the request is
// in flight, then merge with the server's, deduped by token. Local first so
// the list never reorders under the reader's cursor mid-type.
function mergeCompanyOptions(
  head: Array<{ token: string; name: string; open?: number; tokens?: string[] }>,
  remote: Array<{ token: string; name: string; open?: number; tokens?: string[] }>,
  query: string,
): Array<{ token: string; name: string; open?: number; tokens?: string[] }> {
  // FOLDED, both sides: "dominos" found nothing although Domino's had 21,531
  // open roles, because "domino's".includes("dominos") is false. foldName is
  // the server's own rule (accents, case and punctuation dropped).
  // The fold keeps only [a-z0-9]: a query in another script (or punctuation
  // alone) folds to "", which every name "includes". Such a query matches on
  // its own lower-cased spelling instead, so it finds names that contain it.
  const q = foldName(query);
  const raw = query.trim().toLowerCase();
  const matches = (name: string) =>
    q ? foldName(name).includes(q) || name.toLowerCase().includes(raw) : name.toLowerCase().includes(raw);
  // `tokens` travels with each option because `open` is the SUM across a
  // merged employer's sub-boards — see scopeTokensOf below.
  const out: Array<{ token: string; name: string; open?: number; tokens?: string[] }> = [];
  const seen = new Set<string>();
  for (const c of head) {
    if (!c?.name || !matches(c.name) || seen.has(c.token)) continue;
    seen.add(c.token); out.push(c);
  }
  for (const c of remote) {
    if (!c?.name || seen.has(c.token)) continue;
    seen.add(c.token); out.push(c);
  }
  return out.slice(0, 12);
}


/**
 * WORK MODE IS A LIST, and these three keep every site agreeing on what that means.
 *
 * It was a single value all the way down — one string here, `.eq("work_mode", …)`
 * in the query builder, `p.work_mode = quote_literal(…)` in all three SQL
 * functions — so "remote or hybrid" could not be asked. Measured 2026-08-27: GB
 * has 1,476 remote and 3,765 hybrid, so the either-question is 5,241 postings
 * against the 1,476 a searcher could reach.
 *
 * Comma-joined rather than an array so the wire shape, the RPC parameter and the
 * saved-search rows all stay `text` — an unchanged p_work_mode signature is what
 * keeps a PGRST203 overload off the table.
 *
 * Canonical order, always, so two selections that mean the same thing produce
 * the same string: saved searches compare equal and the cache key does not
 * split "remote,hybrid" from "hybrid,remote".
 */
export const WORK_MODE_KEYS = ["remote", "hybrid", "onsite"] as const;
export type WorkModeKey = typeof WORK_MODE_KEYS[number];

const splitModes = (v: string): WorkModeKey[] =>
  WORK_MODE_KEYS.filter((k) => v.split(",").map((x) => x.trim()).includes(k));
const normalizeModes = (v: string): string => splitModes(v).join(",");
const hasMode = (v: string, m: WorkModeKey): boolean => splitModes(v).includes(m);
const withoutMode = (v: string, m: WorkModeKey): string =>
  splitModes(v).filter((x) => x !== m).join(",");
const toggleMode = (v: string, m: WorkModeKey): string =>
  hasMode(v, m) ? withoutMode(v, m) : normalizeModes(v ? `${v},${m}` : m);

// Employment type shares workMode's list contract, including the canonical
// order — the order the five toggles render in. One selection must produce ONE
// stored string whatever the click order: searchName joins in stored order, so
// "full_time,contract" vs "contract,full_time" named two saved searches for
// the same query, slipping past the UNIQUE(user_id, name) duplicate-save guard
// and mailing two look-alike daily digests.
const EMPLOYMENT_TYPE_KEYS = ["full_time", "part_time", "contract", "temporary", "internship"] as const;
type EmploymentTypeKey = (typeof EMPLOYMENT_TYPE_KEYS)[number];
// ONE set of English fallbacks for the five keys, read by the filter chips AND
// by the card/detail badges. Both surfaces name the same posting, so a second
// hand-typed label list is a way for them to disagree — the drift this file
// keeps paying for. The localized strings live at jobsPage.employmentType.*;
// these are only what renders if a locale is missing the key.
const EMPLOYMENT_TYPE_FALLBACK: Record<EmploymentTypeKey, string> = {
  full_time: "Full-time", part_time: "Part-time", contract: "Contract",
  temporary: "Temp", internship: "Internship",
};
/**
 * True only for the five values the filter offers.
 *
 * The badge renders nothing for anything else — including null, which is what
 * ~most postings carry. An unstated employment type is NOT "Full-time": this
 * board shows a field only when the employer stated it, so an unrecognised or
 * absent value must produce no badge rather than a raw column value.
 */
/**
 * The annualized equivalent of a posting's stated pay, as a "120k" or
 * "60k-80k" fragment — or null when there is nothing honest to say.
 *
 * ONLY for pay the employer stated in some other period. An hourly card sat
 * beside an annual one with no way to compare the two ("$32.00 per hour" next
 * to "$120,000 per year"), and the detail panel already solved it and kept the
 * solution to itself. Returns null for year-period pay because the verbatim
 * text is already the annual figure and restating it adds noise.
 *
 * IT INVENTS NOTHING. salary_min_annual is parsed from the employer's own pay
 * text and is only ever written alongside it, so a posting that states no pay
 * has no range here either — this cannot manufacture a figure for one.
 */
export function annualizedPayRange(j: {
  salaryMinAnnual?: number | null;
  salaryMaxAnnual?: number | null;
  salaryPeriod?: string | null;
}): string | null {
  const min = j.salaryMinAnnual;
  if (min == null || !j.salaryPeriod || j.salaryPeriod === "year") return null;
  const max = j.salaryMaxAnnual;
  return max != null && max > min
    ? `${Math.round(min / 1000)}k–${Math.round(max / 1000)}k`
    : `${Math.round(min / 1000)}k`;
}

export function isEmploymentType(v: unknown): v is EmploymentTypeKey {
  return typeof v === "string" && (EMPLOYMENT_TYPE_KEYS as readonly string[]).includes(v);
}

// ── THE FIVE FACTS THE BOARD HELD AND NEVER SAID ────────────────────────────
//
// Inventoried 2026-09-04: every posting carries these, every one of them was
// SELECTed, and not one reached a reader as a fact.
//
//   source           100%   the reader was told "Verified direct from X" and
//                           never which hiring system X publishes on
//   category          100%  rendered as an unlabelled 3px colour stripe
//   country          ~72%   reached the JSON-LD and the filter list, nothing else
//   salary_period    10.6%  read only as a GATE (annualizedPayRange), so a card
//                           said "≈66k/year" and the basis had to be guessed
//   salary_currency  ~20%   declared in the client row type, read by nothing
//
// Each helper below is a pure exported function so a guard can CALL it rather
// than grep for it — nine guards in this repo have passed while the code they
// spelled was dead.

/**
 * The vendor's own name for a posting's `source`, or null.
 *
 * NEVER the raw column value. A source we carry no label for renders nothing
 * and the badge falls back to the un-named wording — a hiring system the
 * reader can check by name is the whole point, and "adp_wfn" is not one.
 *
 * hasOwnProperty.call, not a bare index: `sourceLabel("constructor")` off a
 * plain object literal returns the Object constructor FUNCTION, which `??`
 * does not catch because a function is not nullish. That is exactly how
 * accentFor once stringified a constructor into a CSS colour, and `source`
 * reaches this from a server row.
 */
const SOURCE_LABEL_BY_KEY: Record<string, string> = Object.fromEntries(
  // EVERY carried source, dormant ones included — deliberately wider than the
  // menu above. A ?source= link shared before a source went dormant, and a row
  // already in a cached page, must still print the vendor's own name; falling
  // back to the un-named sentence because a list narrowed underneath it would
  // be the same defect in the other direction.
  ALL_BOARD_SOURCES.map((v) => [v.key, v.label]),
);
export function sourceLabel(source?: string | null): string | null {
  if (typeof source !== "string") return null;
  const key = source.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(SOURCE_LABEL_BY_KEY, key)
    ? SOURCE_LABEL_BY_KEY[key]
    : null;
}

/** The pay periods we will name. Anything else is not a basis we can state. */
const PAY_BASIS_KEYS = ["hour", "day", "week", "month", "year"] as const;
export type PayBasisKey = (typeof PAY_BASIS_KEYS)[number];
/**
 * ONE set of English fallbacks for the five periods, read by the card AND by
 * the detail panel — the same contract EMPLOYMENT_TYPE_FALLBACK follows, for
 * the same reason: two surfaces naming one posting's pay basis two different
 * ways is drift waiting to happen. The localized strings live at
 * jobsPage.payBasis.*; these are only what renders if a locale lacks the key.
 */
const PAY_BASIS_FALLBACK: Record<PayBasisKey, string> = {
  hour: "hourly rate", day: "daily rate", week: "weekly rate",
  month: "monthly rate", year: "annual rate",
};
/**
 * The spellings feeds actually ship for each period, plus the ones
 * displaySalary normalizes them into. A missed spelling costs one redundant
 * word, never a wrong one.
 *
 * MODULE SCOPE, not a literal inside the function. Built per call it compiled
 * five regular expressions every time payBasisToName was asked — twice per
 * card, sixty cards to a page, on every render of the list.
 */
const PAY_BASIS_ALREADY_SAID: Record<PayBasisKey, RegExp> = {
  hour: /\bhour|\bhourly\b|\/\s*h(r|our)\b|\bp\/h\b/,
  day: /\bday\b|\bdaily\b|\bper diem\b|\/\s*day\b/,
  week: /\bweek|\bweekly\b|\/\s*w(k|eek)\b/,
  month: /\bmonth|\bmonthly\b|\/\s*mo(nth)?\b/,
  year: /\byear|\byearly\b|\bannual|\bannum\b|\bp\.?a\.?\b|\/\s*(yr|year)\b/,
};

/**
 * Does `text` contain `word` as a whole word, case-insensitively?
 *
 * Both the currency check and the country-code check need this, and both used
 * `new RegExp(...)` — a compile per posting per render. Neither needs a regex:
 * the needle is always two or three ASCII letters, so a scan for the substring
 * with non-letter neighbours is the same test without the compile. This is why
 * "US" inside "Austin" does not swallow a US posting's country.
 */
const isLetter = (c: string) => /[a-z]/.test(c);
function containsWord(text: string, word: string): boolean {
  const hay = text.toLowerCase();
  const needle = word.toLowerCase();
  let i = hay.indexOf(needle);
  while (i !== -1) {
    const before = i === 0 ? "" : hay[i - 1];
    const after = hay[i + needle.length] ?? "";
    if (!isLetter(before) && !isLetter(after)) return true;
    i = hay.indexOf(needle, i + 1);
  }
  return false;
}

/**
 * EVERY PAY FIGURE NAMES ITS BASIS — but only where the posting has not
 * already named it.
 *
 * salary_period was read as a gate and never as a statement: the card printed
 * "≈66k/year as stated" beside a rate whose period appeared nowhere, so the
 * reader had to infer whether 66k came off an hourly, monthly or daily figure.
 * The employer's own pay TEXT usually says ("$32.00 per hour"), and repeating
 * it would be noise on the majority of rows — so this returns the period key
 * only when the verbatim string does not already carry it.
 *
 * Employer-stated or nothing on this page: a period outside the five, or none
 * at all, returns null and no basis is shown. It is never inferred from the amount
 * here. The one inference is the board's: since job-board .114 it stores "hour"
 * for a US dollar figure whose size can only be an hourly rate.
 */
export function payBasisToName(
  salary: string | null | undefined,
  salaryPeriod: string | null | undefined,
): PayBasisKey | null {
  if (typeof salaryPeriod !== "string") return null;
  const key = salaryPeriod.trim().toLowerCase() as PayBasisKey;
  if (!(PAY_BASIS_KEYS as readonly string[]).includes(key)) return null;
  const text = String(salary ?? "").toLowerCase();
  return PAY_BASIS_ALREADY_SAID[key].test(text) ? null : key;
}

/**
 * The ISO currency code the employer stated, when the pay text does not
 * already name it.
 *
 * "$120,000" is four different offers depending on whether the employer meant
 * USD, CAD, AUD or SGD, and the board held the answer in a column nothing
 * read. Suppressed when the verbatim already says so ("USD 105,000"), which is
 * the same rule payBasisToName follows and for the same reason.
 *
 * Three letters or nothing — a junk value is not a currency.
 */
export function statedCurrencyCode(
  salary: string | null | undefined,
  salaryCurrency: string | null | undefined,
): string | null {
  if (typeof salaryCurrency !== "string") return null;
  const code = salaryCurrency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) return null;
  return containsWord(String(salary ?? ""), code) ? null : code;
}

/**
 * The posting's country, named ONLY when its location text does not already
 * name it.
 *
 * `country` is deterministically extracted from the feed or the location
 * string — 72% of rows carry one — and it reached the JSON-LD and the filter
 * picker and no human-readable surface. "Cambridge" is two countries and
 * "London" is three; a card that does not say which is not answering the
 * question a searcher asked.
 *
 * The alias table exists only to SUPPRESS a true statement that is already on
 * screen. A code missing from it costs a redundant "United States" beside
 * "Austin, TX, USA" — it can never produce a country the row does not carry.
 */
const COUNTRY_TEXT_ALIASES: Record<string, readonly string[]> = {
  US: ["usa", "u.s.", "u.s.a", "united states", "america", "remote - us"],
  GB: ["uk", "u.k.", "united kingdom", "england", "scotland", "wales", "britain"],
  CA: ["canada"], AU: ["australia"], NZ: ["new zealand"], IE: ["ireland"],
  IN: ["india"], DE: ["germany", "deutschland"], FR: ["france"],
  NL: ["netherlands", "holland"], ES: ["spain", "españa"], IT: ["italy", "italia"],
  PT: ["portugal"], BR: ["brazil", "brasil"], MX: ["mexico", "méxico"],
  PH: ["philippines"], SG: ["singapore"], ZA: ["south africa"], PL: ["poland"],
  SE: ["sweden"], CH: ["switzerland"], JP: ["japan"], AE: ["uae", "united arab emirates"],
};
/**
 * The country's own name, or null for anything that is not a country code.
 *
 * The detail panel's labelled "Country" row wants the fact unconditionally —
 * a labelled row cannot read as redundant the way a bare word appended to a
 * location line can — so it does NOT go through countryToName's suppression.
 * Junk in the column still produces no row rather than a printed column value.
 */
export function countryLabelOrNull(country: string | null | undefined): string | null {
  if (typeof country !== "string" || !/^[A-Za-z]{2}$/.test(country.trim())) return null;
  return countryLabel(country.trim().toUpperCase());
}

export function countryToName(
  location: string | null | undefined,
  country: string | null | undefined,
): string | null {
  if (typeof country !== "string" || !/^[A-Za-z]{2}$/.test(country.trim())) return null;
  const code = country.trim().toUpperCase();
  const name = countryLabel(code);
  const text = String(location ?? "").toLowerCase();
  if (!text.trim()) return name; // nothing on the line yet — the country IS the location fact
  if (text.includes(name.toLowerCase())) return null;
  if (containsWord(text, code)) return null;
  const aliases = Object.prototype.hasOwnProperty.call(COUNTRY_TEXT_ALIASES, code)
    ? COUNTRY_TEXT_ALIASES[code]
    : [];
  return aliases.some((a) => text.includes(a)) ? null : name;
}

// ── THE PLACE, AS A HUMAN WOULD SAY IT ──────────────────────────────────────
//
// `location` is free text exactly as the employer's own HR system emits it,
// and a meaningful slice of it is not a place at all. Workday tenants in
// particular ship the internal facility designator, so the board printed
//
//     Leidos · 0250 36th CS Andersen Air Force Base Guam - Expat
//
// as a card's second line, and the detail panel repeated it verbatim. "0250"
// is a cost centre and "36th CS" is a squadron; neither is a place, and
// neither means anything to the person reading the card.
//
// THE THREE RULES THIS FUNCTION OBEYS, in the order they bind:
//
// 1. NOTHING IS INVENTED. Every code path here only ever REMOVES tokens from
//    the employer's own string. It does not geocode, does not expand an
//    abbreviation into a city, and never substitutes a place the employer did
//    not write. The country fallback is the row's own `country` column — a
//    stated field — and it is applied by the CALLER through countryToName, so
//    one suppression rule still governs it on every surface.
// 2. MEANING SURVIVES. Remote / hybrid / expat / "multiple locations" are the
//    difference between a job somebody can take and one they cannot. They are
//    ordinary words carrying no digits, so no rule below can reach them, and
//    the segment structure keeps them BESIDE the place instead of blurring
//    the two together.
// 3. THE RAW STRING IS NEVER LOST. `raw` comes back from every call; the card
//    hangs it on a title attribute and the panel prints it in full whenever
//    `reduced` is true. A reader can always see what the employer's system
//    actually said.
//
// WHAT COUNTS AS A CODE, and why each line is drawn where it is:
//
//   * A token mixing letters and digits ("36th", "REQ-1234", "R0000123") is an
//     identifier. No city is spelled with a digit inside it.
//   * A digits-only token is a code when it carries a leading zero ("0250" is
//     never a quantity), when it runs to four digits or more (requisition
//     numbers, ZIP codes), or when it OPENS the string ("1600 Amphitheatre
//     Parkway"). A short digits-only token in the middle is LEFT ALONE,
//     because "5 Locations" is a fact and dropping the 5 would be an edit.
//   * A two-letter all-caps token that OPENS the string and is not a state,
//     province, metro or country abbreviation is an org unit ("CS", "HQ").
//     Opening token only, and only where two or more words survive after it,
//     so "Sao Paulo, SP" keeps its SP and "MIT Campus" keeps its MIT.
//
// Everything else survives verbatim, in the employer's own order.
const LOCATION_SEGMENT_SPLIT = /\s+[–—]\s+|\s+-\s+|\s*[|;]\s*|\s+\/\s+/;

// Used ONLY to decide what NOT to drop, so a false entry here costs nothing
// and a missing one costs at most one preserved acronym. Read straight off the
// tables the search side expands with, so a province the filter understands is
// a province the display line will not mistake for a cost centre.
const KNOWN_PLACE_ABBREVIATIONS: ReadonlySet<string> = new Set<string>([
  ...Object.keys(STATE_ALIASES),
  ...Object.keys(METRO_ALIASES),
  ...Object.keys(COUNTRY_TEXT_ALIASES).map((c) => c.toLowerCase()),
  ...Object.values(COUNTRY_TEXT_ALIASES).flatMap((a) => [...a]),
]);

const stripEdgePunctuation = (s: string) =>
  s.replace(/^[^\p{L}\p{N}]+/u, "").replace(/[^\p{L}\p{N}]+$/u, "");

export function isLocationCodeToken(token: string, opensString: boolean): boolean {
  const t = stripEdgePunctuation(token);
  if (!t) return true; // stray punctuation left over from a dropped neighbour
  if (/^\d+$/.test(t)) return t.length >= 4 || t.startsWith("0") || (opensString && t.length >= 2);
  return /\d/.test(t) && /\p{L}/u.test(t);
}

export function displayLocation(
  location: string | null | undefined,
): { text: string | null; raw: string | null; reduced: boolean } {
  // ONE HELPER FOR EVERY SURFACE (pass B, 2026-10-12). The card and the
  // facts read the listing module's displayLocation; the compare tray and the
  // folded siblings read it through this name, so no two places on the page
  // can disagree about what a location line says. The listing copy splits
  // only outside brackets (audit JL13) and gives the same answer on every
  // string the board guard pins (locations-split-outside-parentheses-only).
  return listingDisplayLocation(location);
}

/**
 * Has THIS posting been up longer than the roles in its field usually last?
 *
 * The one comparison no job board can make, because it is not a fact about
 * postings — it is a fact about what employers DID after posting, and it comes
 * off the lifecycle log. Both the card chip and the detail panel's colour read
 * this one predicate so they can never disagree about a single posting.
 *
 * WHAT IT USED TO READ, AND WHY THAT HAD TO GO. This was `age > field.p75`:
 * the 75th percentile of days-to-close, over a sample that only ever contained
 * roles which lasted between 7 and 30 days. Every posting outside that band —
 * the ones that came down in three days, the ones still up at 45 — was absent
 * from the percentile it was being compared against, so the comparison was
 * against a slice of the field rather than the field. The curve carries no
 * percentile at all now, deliberately.
 *
 * What it reads instead is the share of the field's roles that were already off
 * the board by the horizon (1 - still_open_14). That number is estimated over
 * every role, including the ones that aged out and the ones still open, so it
 * is a statement about the field rather than about the middle of it. The chip
 * fires when most of the field is gone by the horizon and this posting is past
 * it — the honest reading of "this one has been up a while".
 *
 * THE AGE MUST BE THE COMPANY'S OWN DATE. Callers pass daysAgo(postedAt) and
 * nothing else: substituting first_seen — our discovery time — for the
 * employer's date is the 2.8-day-median incident, recorded once and
 * reintroduced twice since. `null` in, `false` out, silently.
 *
 * The field row carries its own honesty floors: `sufficient` is the RPC's
 * answer to whether the estimate can be quoted at all, and dated_coverage says
 * how much of the field stated a posting date. Below either bar this returns
 * false and the surface says nothing.
 */
export function outstaysFieldHorizon(
  age: number | null,
  field: Pick<FieldCurve, "still_open_14" | "sufficient" | "dated_coverage"> | null | undefined,
): boolean {
  if (age === null || !field || !field.sufficient) return false;
  if (coverageBand(field.dated_coverage) === "none") return false;
  if (!Number.isFinite(field.still_open_14)) return false;
  // Most of the field resolved inside the horizon, and this one did not.
  return field.still_open_14 <= 0.5 && age > URGENT_FILL_MAX_DAYS;
}

/**
 * "OPEN IN YOUR AGENT" — the posting handed to the person's own agent.
 *
 * Share copies a URL for humans. This copies the sentence an agent needs:
 * the MCP server's URL, the tool to call first and the job id verbatim
 * (src/lib/agent-handoff.ts builds it; the guard proves it carries the id
 * and the URL and never a key). The full control also asks which agent —
 * remembered in the same storage key the pass receipt page uses — and, for
 * the one vendor whose prefill link is documented, offers to open the
 * conversation there (prefilled, never auto-sent). The compact form on a
 * card copies for the remembered host and asks nothing.
 *
 * Judged by the request body, not the pixels: every click fires a
 * job_board event through trackBoard — agent_handoff_job {host, id,
 * sendable} on a copy, agent_deeplink_job {host, id} on the link — and the
 * behavioural guard reads the JSON that reaches the transport.
 */
/**
 * The hand-off itself, shared by the pane's full control and the card's ⋯
 * menu item ("Open in Claude or ChatGPT", which copies for the remembered
 * host and asks nothing): one tracked event, one copied prompt, one toast.
 */
export function handOffJobToAgent(
  job: HandoffJob,
  host: string,
  track: (variant: string, metadata?: Record<string, unknown>) => void,
  t: (key: string, fallback: string) => string,
): void {
  track("agent_handoff_job", { host, id: job.id, sendable: job.sendable });
  // CJ-05: a person who has not added the connector yet is one link from
  // the tile for the app they use. The toaster mounts outside the router,
  // so the link is a plain anchor, not a router Link.
  void copyText(agentPrompt(job)).then((ok) => toast(ok
    ? {
        title: t("jobsPage.agentPromptCopied", "Prompt copied — paste it to your agent. It names this posting and our MCP server."),
        description: (
          <a href={setupPath(host)} className="underline underline-offset-2">
            {t("jobsPage.agentNotConnected", "Not connected yet? Set it up")}
          </a>
        ),
      }
    : { title: t("jobsPage.agentPromptFailed", "Couldn't copy the prompt") }));
}

function JobAgentHandoff({ job, compact, track }: {
  job: HandoffJob;
  compact?: boolean;
  track: (variant: string, metadata?: Record<string, unknown>) => void;
}) {
  const { t } = useTranslation();
  const [host, setHost] = useState<string>(() => rememberedHostName());
  // THE LINK WAITS FOR A PICK (S14X-174). The select shows a default host,
  // and the claude:// link was built from that default before the reader had
  // said which agent they use; it is built only from a host they chose (in
  // this select, or remembered from an earlier pick), and never on a touch
  // screen, where no desktop app is there to open it.
  const [picked, setPicked] = useState<string | null>(() => rememberedHostChoice());
  const coarse = typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
  const prompt = agentPrompt(job);
  const deep = picked && !coarse ? agentDeepLink(picked, prompt) : null;
  const copy = () => handOffJobToAgent(job, host, track, (k, d) => t(k, d));
  const button = (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); copy(); }}
      className={compact
        ? "inline-flex items-center gap-1 text-muted-foreground hover:text-foreground whitespace-nowrap"
        : "inline-flex items-center gap-1 text-muted-foreground hover:text-foreground transition-colors"}
      title={t("jobsPage.openInAgentTip", "Copy a prompt for your own AI: it names this posting and our MCP server, and asks your AI to read the employer's application form, ask you what only you can answer, show you every draft and stop before Submit. You submit it yourself.")}
    >
      <Bot className={compact ? "w-3 h-3 shrink-0" : "w-3.5 h-3.5"} />
      {t("jobsPage.openInAgent", "Open in your agent")}
    </button>
  );
  if (compact) return button;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      {button}
      {/* WHICH AGENT? Read off the host mirror, never a typed list; the pick
          is remembered in the browser and shared with the pass receipt page. */}
      <select
        value={host}
        onChange={(e) => { setHost(e.target.value); setPicked(e.target.value); rememberHostName(e.target.value); }}
        aria-label={t("jobsPage.whichAgent", "Which agent?")}
        className="text-[11px] px-1.5 py-0.5 rounded-md border border-border bg-background text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
      >
        {MCP_CHOOSER_HOSTS.map((h) => <option key={h.name} value={h.name}>{h.name}</option>)}
      </select>
      {deep && (
        <a
          href={deep}
          onClick={() => track("agent_deeplink_job", { host, id: job.id })}
          className="text-primary hover:underline"
          title={t("jobsPage.agentOpenThereTip", "Opens a new conversation there with the prompt filled in. Nothing is sent until you press send.")}
        >
          {t("jobsPage.agentOpenThere", "Open there (prefilled, not sent)")}
        </a>
      )}
      <Link to={setupPath(host)} className="text-muted-foreground hover:text-foreground underline underline-offset-2">
        {t("jobsPage.agentNotConnected", "Not connected yet? Set it up")}
      </Link>
    </span>
  );
}

/** The saved board scroll offsets, by address (see the restore in JobsBoard).
 *  Anything that is not that shape (an older bare number) reads as none. */
function readBoardScrolls(): Array<{ at: string; y: number }> {
  try {
    const v = JSON.parse(sessionStorage.getItem("rb_board_scroll") ?? "[]") as unknown;
    return Array.isArray(v)
      ? v.filter((e): e is { at: string; y: number } => !!e && typeof e.at === "string" && typeof e.y === "number")
      : [];
  } catch { return []; }
}

/** A fresh id per mounted board, written into every history entry the board
 *  writes, so a Back/Forward can tell its own entries from another page's. */
const newBoardId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

/** The address the mounted board last wrote, so a fragment jump on it (the
 *  skip link) reads as the board's own entry, not another page's. */
let boardAddress: { id: string; at: string } | null = null;
/** Every history entry the board writes: stamped with its id, and recorded. */
function writeBoardEntry(mode: "push" | "replace", boardId: string, url: string, job?: string) {
  const state = job ? { job, rbBoard: boardId } : { rbBoard: boardId };
  if (mode === "push") window.history.pushState(state, "", url);
  else window.history.replaceState(state, "", url);
  boardAddress = { id: boardId, at: `${window.location.pathname}${window.location.search}` };
}

/**
 * ONE ADDRESS, ONE BOARD.
 *
 * /jobs, /jobs/company/:token and /jobs/field/:category all render this page,
 * and React Router reuses the instance across them. Every filter is seeded
 * once, in a useState initialiser, so an in-app link from one to another (a
 * card's employer, the panel's employer, "Also hiring in", the header's Jobs)
 * changed the address and nothing else: no request, no lander panels, and the
 * URL-sync effect then wrote the OLD board's filters back over the new address.
 *
 * So the board remounts on every navigation the app makes (push/replace), and
 * on a Back/Forward that lands on an entry this board did not write. A pop
 * onto its OWN entry (closing the detail panel, the stale-survivor rewrite)
 * keeps the instance: the board stamps each entry it writes with its id. So
 * does a fragment jump on the address the board last wrote (index.html's skip
 * link): a stateless entry that differs only by its hash.
 */
export default function Jobs() {
  const location = useLocation();
  const navType = useNavigationType();
  const mounted = useRef<{ loc: typeof location; n: number; id: string } | null>(null);
  if (mounted.current === null) {
    mounted.current = { loc: location, n: 0, id: newBoardId() };
  } else if (mounted.current.loc !== location) {
    const st = typeof window !== "undefined" ? (window.history.state as { rbBoard?: unknown } | null) : null;
    // A navigation OFF the board (the free scan at /#upload, /auth) is the
    // router's to unmount, not a new board to start.
    const offBoard = !/^\/jobs(?:\/(?:field|company)\/[^/]+)?\/?$/.test(location.pathname);
    const pop = navType === "POP";
    const fragmentJump = pop && st == null && location.hash !== ""
      && boardAddress?.id === mounted.current.id && boardAddress.at === `${location.pathname}${location.search}`;
    const ownEntry = offBoard || fragmentJump || (pop && st?.rbBoard === mounted.current.id);
    mounted.current = ownEntry
      ? { ...mounted.current, loc: location }
      : { loc: location, n: mounted.current.n + 1, id: newBoardId() };
  }
  // The hiring badges' memo outlives each board instance (S12-016), and since
  // the load-time round (2026-12-24) the board itself: it is the tab's.
  return <JobsBoard key={mounted.current.n} boardId={mounted.current.id} curveMemo={SESSION_CURVE_MEMO} />;
}

function JobsBoard({ boardId, curveMemo }: { boardId: string; curveMemo: CurveMemo }) {
  const { t, i18n } = useTranslation();
  // CRAWL-1: the posting manifest, so a card and the open pane can name the page the bake wrote.
  const bakedPath = useBakedPostingPath();
  // A SCRAPER OR A DRIVEN BROWSER IS NOT SHOWN THE DECORATION (cost audit
  // 2026-11-08). The employer badges (fill curve, growth, layoff filings), the
  // country counts, the salary benchmarks and the takedown ticker are reads a
  // person looks at, and a scraper used to spend the same seven RPCs per
  // render. It still gets the list call, every filter, and each fallback a
  // failed read would give a person; the one exception is the "Actively
  // hiring" filter, which partitions on the curves and the growth rows, so a
  // scraper with it on still asks for them. A SEARCH ENGINE IS A PERSON HERE
  // (review 2026-11-15): Googlebot, bingbot and Applebot run this page and
  // index what it draws (the baked HTML is removed once the route commits),
  // so the advertised-pay line, the takedown count and the badges they see
  // are the ones a person sees.
  const [crawlerVisit] = useState(() => isAutomatedAgent() && !isSearchRenderer());
  // SEO-010: an employer link goes to its written company page, or to the
  // live board filtered to the board when the bake wrote none.
  const companyHref = useCompanyBoardHref();
  const navType = useNavigationType();
  // The FX vintage as a reader sees it, once per language rather than five times
  // per render. The constant itself stays ISO — it is the page's half of a mirror
  // the SQL cannot import, and the cross-runtime guard parses it — but a machine
  // date read wrong inside localised prose in eight of nine languages.
  const fxSince = useMemo(() => vintageLabel(SALARY_FX_PINNED_SINCE, i18n.language), [i18n.language]);
  const navigate = useNavigate();
  // Deep-linkable filters: /jobs?q=nurse&category=healthcare&remote=1&company=oscar
  const initial = new URLSearchParams(window.location.search);
  const [q, setQ] = useState(initial.get("q") ?? "");
  // WHAT THE SEARCH BOX HOLDS NOW (S10-067). An await that began under one
  // render reads that render's `q` when it resumes; the reader may have typed
  // since. Written on every render, so a resumed await reads the box as it is.
  const qRef = useRef(q);
  qRef.current = q;
  const [location, setLocation] = useState(initial.get("location") ?? "");
  const [remoteOnly, setRemoteOnly] = useState(initial.get("remote") === "1");
  // Definitive work-mode filter (remote/hybrid/onsite; "" = any). A legacy
  // remote=1 URL param is NOT mapped here — it is the standalone-remote toggle,
  // read into remoteOnly below.
  const [workMode, setWorkMode] = useState<string>(() => {
    // Accepts a list now. Old single-value links ("?mode=remote") resolve to
    // exactly what they always did; normalizeModes dedupes AND stores canonical
    // order, so a shared link's ordering can never differ from what the toggles
    // themselves compose.
    //
    // A legacy "?remote=1" (no mode) is deliberately left to remoteOnly, not
    // mapped to workMode="remote": boardFilterBody sends remote:true only when
    // (remoteOnly && !workMode), and remote:true is a strict SUBSET of
    // work_mode='remote'. Reopening a pre-2026-08-27 saved search as
    // workMode="remote" bound the broader predicate while its saved-search
    // digest still mailed remote:true, so the reopened board showed a different
    // query than the alert (finding). Leaving workMode empty makes reopen bind
    // the same remote:true the digest sends.
    return normalizeModes(initial.get("mode") ?? "");
  });
  const { category: pathCategory, companyToken } = useParams<{ category?: string; companyToken?: string }>();
  const routeCategory = isBoardCategory(pathCategory) ? pathCategory : undefined;
  // /jobs/company/:token — the board scoped to one employer's verified openings.
  const routeCompany = companyToken || undefined;
  const [company, setCompany] = useState(initial.get("company") ?? routeCompany ?? "");
  // `company` may now carry a COMMA-SEPARATED list, so Explore can hand over a
  // whole collection ("the twelve employers that actually fill roles") rather
  // than one employer at a time. The server has always accepted an array —
  // filters.ts slices it to companyTokenLimit and names "companies" in
  // `ignored` if it drops any — but the client only ever sent one, so this was
  // a client-side limit wearing the costume of a server contract.
  //
  // Verified against production before shipping: four tokens returned 5,491
  // rows with ignored=None and results from several employers; one token
  // returned 756.
  //
  // Capped at 12, the size of an Explore collection, so a hand-edited URL
  // cannot turn a cheap query into an expensive one.
  const companyTokens = useMemo(
    () => company.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 12),
    [company],
  );
  /**
   * ADD an employer to the scope, or take one back out.
   *
   * The state shape has carried a list since Explore needed to hand over a
   * collection, and the server has taken an array since long before that — the
   * one thing that still could not express it was the control a person uses.
   * Picking a second employer REPLACED the first, silently, so "show me
   * openings at these three" was reachable from a hand-written URL and from
   * nowhere on the site.
   *
   * Capped at the same 12 as companyTokens, so the typeahead cannot build a
   * scope the parser then truncates behind the visitor's back.
   */
  const toggleCompanyToken = useCallback((token: string) => {
    setCompany((prev) => {
      const tokens = prev.split(",").map((x) => x.trim()).filter(Boolean);
      if (tokens.includes(token)) return tokens.filter((x) => x !== token).join(",");
      if (tokens.length >= 12) return prev;
      return [...tokens, token].join(",");
    });
  }, []);
  /**
   * ONE EMPLOYER, EVERY BOARD IT RUNS.
   *
   * A dropdown row is not a token, it is an EMPLOYER: the server merges an
   * employer's feed tokens into one option (PwC ships five Workday sub-sites;
   * 76 such employers in the top 1,500) and the `open` it shows is the SUM
   * across them. Setting the filter to the row's primary token alone served a
   * fraction of that sum — the same "promised more than the destination has"
   * defect as the unfiltered facet count, one level up and invisible because
   * both numbers came from the same row.
   *
   * So the scope takes the whole group. `tokens` is present only where there
   * is a group; a single-board employer falls through to the one token.
   *
   * AT THE CAP, NOTHING HAPPENS — deliberately. Adding four of an employer's
   * five boards would restore exactly the mismatch this exists to remove, so a
   * group that does not fit inside the 12-token limit is not partially
   * applied, the same no-op the single-token path already performs when full.
   */
  const toggleCompanyGroup = useCallback((group: string[]) => {
    const want = group.filter(Boolean);
    if (!want.length) return;
    // Most employers run ONE board, and that case is exactly the accumulating
    // single-token toggle this delegates to.
    if (want.length === 1) { toggleCompanyToken(want[0]); return; }
    setCompany((prev) => {
      const tokens = prev.split(",").map((x) => x.trim()).filter(Boolean);
      if (want.every((tkn) => tokens.includes(tkn))) return tokens.filter((x) => !want.includes(x)).join(",");
      const add = want.filter((tkn) => !tokens.includes(tkn));
      if (tokens.length + add.length > 12) return prev;
      return [...tokens, ...add].join(",");
    });
  }, [toggleCompanyToken]);
  /** The tokens an option's `open` was summed over — the scope its own number
   *  describes. Never just `token` when the server sent a group. */
  const scopeTokensOf = useCallback(
    (c: { token: string; tokens?: string[] }) => (Array.isArray(c.tokens) && c.tokens.length > 1 ? c.tokens : [c.token]),
    [],
  );
  const [category, setCategory] = useState(initial.get("category") ?? routeCategory ?? "");
  // ALSO SEARCH THE UNCATEGORISED BUCKET. `other` held 162,800 of 590,808
  // postings on 2026-08-05 — where a posting lands when its field could not be
  // read from the title — so choosing a field silently costs a quarter of the
  // board. Off by default, and never set on a /jobs/field/:slug lander: a page
  // titled "Engineering jobs" must not list postings whose field is unknown.
  const [inclUncat, setInclUncat] = useState(initial.get("inclUncat") === "1");
  // THE AGENT FILTER IS RETIRED WITH THE SERVER-SIDE APPLY AGENT (owner,
  // 2026-10-11): applying happens through people's own AIs, so no filter on
  // this board narrows to the forms that agent could drive. An old ?agentOnly=1 link
  // is read as nothing and dropped from the address on the next write.
  // Lander identity tracks the LIVE filter, not the route param. The URL-sync
  // effect rewrites the address with history.replaceState, which React Router
  // does not observe — so useParams keeps returning the lander token forever.
  // Keying the H1, the "Yes — N verified open roles" answer, the count line
  // and the employer intel panels off the raw param meant that clearing the
  // company chip left "Open roles at Foo" rendered over the whole 573k board,
  // with the board-wide total presented as Foo's (bug sweep 2026-07-26).
  const landerCompany = routeCompany && company === routeCompany ? routeCompany : undefined;
  // THE EMPLOYER'S BOARDS (S12-021): on its own page, every board the bake
  // pools into it, so the list, the count and the watch cover what the baked
  // page counts. A secondary board's page stays its own board.
  const pooledBoards = usePooledBoards(routeCompany);
  const landerScope = landerCompany && pooledBoards ? pooledBoards : null;
  // The first read of a company page waits for the pool's manifest (at most
  // 1.5 s), so the page never prints one board's count before the employer's.
  const [manifestWait, setManifestWait] = useState(() => !!routeCompany && !landerManifestSettled());
  useEffect(() => {
    if (!manifestWait) return;
    let done = false;
    const finish = () => { if (!done) { done = true; setManifestWait(false); } };
    void loadLanderManifest().then(finish, finish);
    const h = setTimeout(finish, 1500);
    return () => { done = true; clearTimeout(h); };
  }, [manifestWait]);
  // A LANDER TOKEN TWO HIRING SYSTEMS CARRY (139 in the catalogue, read from
  // the catalogue and not from which boards have live postings). Every
  // per-employer reader keys on the token, so intel, pay, headcount, SEC
  // figures, the hiring record, filings and similar employers would describe
  // both boards as one company: /jobs/company/clear is Clear on BambooHR and
  // CLEAR - Corporate on Greenhouse. Such a page shows the per-vendor split
  // and its open-role counts, and no employer-level block.
  const landerCollision = landerCompany ? collidedBoards(landerCompany) : null;
  const landerCategory = routeCategory && category === routeCategory ? routeCategory : undefined;
  // A secondary board's lander consolidates into the employer's primary board:
  // the bake says so in this address's own canonical, read before React writes
  // over it, so the rendered head names the same page (prerendered-head.ts).
  const [bakedPrimary] = useState(() => (routeCompany ? bakedCompanyPrimary(routeCompany) : null));
  // Arrived from the Explore page? Captured once on mount (the URL-sync effect
  // strips unknown params), so we can offer a "Back to Explore" link instead
  // of leaving the user on a filtered board with no way back.
  const [cameFromExplore] = useState(() => initial.get("from") === "explore");
  /** THE EXACT SLICE THE READER LEFT, IF THEY HANDED US ONE.
   *
   *  `from=explore` says only THAT they came from Explore, so the way back
   *  landed them on a cold grid with the field they had opened closed again and
   *  every count in that panel re-fetched from scratch. Explore now writes the
   *  slice it built into its own address (?i=fields&f=<field>&r=<role>) and
   *  passes that address here as `back`, so one click returns to the panel
   *  rather than to the page it was on.
   *
   *  VALIDATED AS A PATH ON THIS SITE, NEVER FOLLOWED AS GIVEN. This value
   *  arrives in a URL a stranger can compose, and it ends up in an href: a bare
   *  passthrough is an open redirect, and "//evil.example" is a
   *  PROTOCOL-RELATIVE URL that a browser treats as another origin even though
   *  it starts with a slash. So it must begin "/explore" and must not begin
   *  "//" — anything else falls back to the derived address below and no link
   *  we render can leave this site. */
  const [backToExplore] = useState(() => {
    const v = initial.get("back");
    return v && v.startsWith("/explore") && !v.startsWith("//") ? v : null;
  });
  // MULTI-SELECT, comma-joined, exactly like category and country. The server
  // has always taken a list here — filters.ts `asBands` accepts both an array
  // and a comma string, and names any member it could not use — while this
  // page sent one value, so "senior OR expert" was reachable from the API and
  // from nowhere on the site. Explore's ?experience=entry links are a
  // one-element list and keep working unchanged.
  const [experience, setExperience] = useState(initial.get("experience") ?? "");
  // "Does not demand more than n years" — min_years <= n. 0 = off.
  const [maxYears, setMaxYears] = useState<number>(() => {
    const n = Number(initial.get("maxYears"));
    return Number.isFinite(n) && n >= 1 && n <= 20 ? Math.floor(n) : 0;
  });
  // The employer's OWN team label, matched as a substring (ILIKE '%s%').
  // Sampled live 2026-08-25 across three queries: 79 of 120 rows carried one,
  // and they are as written by the employer — "Engineering", "Nursing",
  // "Sales", but also "680 - Engineering - CoreSuite Platform" and "Sycamore
  // Senior Living (SCL) - 6032". A substring box is the only control shape
  // that fits text like that, which is why this is not a dropdown. Today the
  // only way to reach it is to type into `q`, where it silently ORs with the
  // title and the company name.
  const [department, setDepartment] = useState(initial.get("department") ?? "");
  // hourly | salaried, from salary_period. A SCALPEL: 10.6% of the board states
  // a period at all, and rows with none are excluded while it is set, exactly
  // as workMode already excludes them.
  const [payBasis, setPayBasis] = useState<"" | "hourly" | "salaried">(() => {
    const v = initial.get("payBasis");
    return v === "hourly" || v === "salaried" ? v : "";
  });
  // "Only postings that state pay." Anyone who sets a salary floor is ALREADY
  // narrowed to a stated-pay population and is never told; making it a control
  // of its own is the honest half of the same fact. The two populations are NOT
  // the same one, and saying "this 20.1%" claimed they were: since 2026-09-27
  // this checkbox binds the employer's verbatim pay field (~28.3% of the board)
  // while the floor binds the annualised-and-converted figure (~23.7%, read live
  // 2026-09-27T03:29:32Z), so the checkbox is a strict SUPERSET of the floor's
  // reach rather than an alias for it.
  const [statedPayOnly, setStatedPayOnly] = useState(initial.get("statedPay") === "1");
  const [includeUnstatedPay, setIncludeUnstatedPay] = useState(initial.get("inclUnstatedPay") === "1");
  // "Hide staffing agencies" — the opt-in decline of the inventory the
  // 2026-08-31 charter carries disclosed (the badge on tagged cards). Off by
  // default on purpose: hiding disclosed inventory is the reader's choice,
  // never the page's.
  const [hideAgencies, setHideAgencies] = useState(initial.get("noAgencies") === "1");
  const [industriesOpen, setIndustriesOpen] = useState(false);
  // Which ATS the posting came from. `source` is populated on every row, so
  // this is the only new filter that hides nothing. Until now the sole vendor
  // control was the agent-can-apply boolean, which pins the board to 5.4%.
  // Employment type: comma list, closed domain, URL param `etype`. Same list
  // contract as workMode — junk values dropped at init so a shared link never
  // carries a filter the board would refuse.
  const [employmentType, setEmploymentType] = useState<string>(() => {
    // Filtering the DOMAIN by URL membership — splitModes' idiom — dedupes,
    // caps and canonicalizes in one move: repeated values in a hand-edited URL
    // cannot crowd a real second value out of the cap, and a shared link's
    // ordering cannot mint a second saved-search name for the same selection.
    const parts = new Set((initial.get("etype") ?? "").split(",").map((x) => x.trim().toLowerCase()));
    return EMPLOYMENT_TYPE_KEYS.filter((k) => parts.has(k)).join(",");
  });
  const [vendor, setVendor] = useState(() => {
    // EVERY CARRIED VENDOR, not just the ones the menu offers — wider than
    // VENDOR_OPTIONS on purpose. A source the board currently serves nothing
    // from is off the MENU, so nobody new can land on an empty page; but a
    // link already shared with it must still bind the filter it names. Parsing
    // it out here would drop the filter silently and show the whole board
    // under a URL that asks for one vendor, which is the same
    // silent-widening defect this page has fixed three times, just arriving
    // from the address bar instead of the control.
    const known = new Set(ALL_BOARD_SOURCES.map((v) => v.key));
    // Dedupe BEFORE the cap, as workMode and country already do — five copies
    // of one vendor must not push a real second one past VENDOR_LIMIT.
    const parts = (initial.get("vendor") ?? "").split(",").map((v) => v.trim().toLowerCase())
      .filter((v) => known.has(v));
    return [...new Set(parts)].slice(0, VENDOR_LIMIT).join(",");
  });
  // Country: exact match on the deterministically extracted code. Postings
  // whose location can't be placed are excluded while active — disclosed, not
  // guessed. Facet counts come from get_country_facet at mount.
  const [country, setCountry] = useState(() => {
    // A LIST, because the URL already WRITES one. The picker produces
    // "?country=US,GB" and the chip reads "2 countries", but this reader
    // required exactly two letters — so "US,GB" failed the test and reset to ""
    // on every reload and on every shared link. The filter silently disappeared
    // for the one case a person is most likely to share.
    const parts = (initial.get("country") ?? "")
      .toUpperCase().split(",").map((c) => c.trim())
      .filter((c) => /^[A-Z]{2}$/.test(c));
    // FIVE, matching filters.ts's COUNTRY_LIMIT exactly. A UI that accepts more
    // than the server binds would show a filter chip for a country the board
    // silently drops — two spellings of one limit is how the screen and the
    // result set start disagreeing.
    return [...new Set(parts)].slice(0, 5).join(",");
  });
  const [countryFacet, setCountryFacet] = useState<Array<{ country: string; n: number }>>([]);
  // THE PICKER'S PLACE IN THE ROW IS HELD FROM FIRST PAINT. The country picker
  // used to mount only once get_country_facet or the list reply had named a
  // country, ~1.2s after paint at 1280, where it wrapped the controls row
  // onto a third line and pushed every filter row and the first card down by
  // 46px: 0.27 of /jobs's 0.32 layout shift, the same in ten runs on
  // 2026-10-17. Until the facet has answered once the picker is mounted with
  // an empty list; a board with no country anywhere still loses it afterwards.
  const [countryFacetSettled, setCountryFacetSettled] = useState(false);

  // FILTER-AWARE CATEGORY COUNTS.
  //
  // The dropdown renders board-wide counts when nothing is filtered, and the
  // server correctly suppresses them the moment a filter is applied — a
  // board-wide "Design (4,320)" under a United States filter would be a global
  // number wearing a filtered label. The result today is no counts at exactly
  // the moment they matter most: while narrowing.
  //
  // So they are fetched separately, against the same filters, in their own
  // request. Deliberately NOT part of the list call: 18 grouped counts riding
  // every page view is the request-amplification shape that took the board
  // down on 2026-08-17. This runs once per filter change, after the list has
  // already painted, and the page is fully usable whether or not it arrives.
  // A CAP IS NOT A COUNT — in the rail either. The board's counters stop at
  // COUNT_CAP and the list header already says "10,000+"; but the per-field
  // counts beside the chips and inside the "All fields" dropdown printed the
  // same capped value bare. Measured live 2026-09-03 23:30Z with one filter
  // active: "Operations & Logistics 10,000" beside an unfiltered 161,294. The
  // capped counter returns exactly the cap, so equality is the honest test
  // (>= would relabel real unfiltered totals); a guard keeps this mirror equal
  // to the server's constant.
  const BOARD_COUNT_CAP = 10_000;
  const fmtFacet = (n: number) => (n === BOARD_COUNT_CAP ? `${fmtCount(n)}+` : fmtCount(n));
  const [filteredCats, setFilteredCats] = useState<Record<string, number> | null>(null);
  // The server refused to count fields for this text search (facetSource
  // "withheld": its counter is not the list's matcher), so the chips carry no
  // numbers and the rail has to say why rather than look broken.
  const [facetWithheld, setFacetWithheld] = useState(false);
  const catFacetSeq = useRef(0);
  // THE LAST UNFILTERED FACET, KEPT. The list reply carries the whole
  // board-wide categories facet only while nothing is bound; once a field is
  // chosen it carries that field's entry alone (visibleCategories). So the
  // moment a reader clicked an industry chip, the rail and the fields menu
  // lost every other number and — because the click made the body look
  // filtered — asked the counted probe instead, which capped the very chip
  // just clicked: 138,308 became "10,000+" on the click that selected it,
  // with no filter on the board but the chip (controls guard F1, 2026-09-15).
  // A chip is the only filter that can never change these numbers, because
  // the facet is per-field already. Keep the exact facet from the last
  // unfiltered reply (or the mount-time facets read, for a deep link that
  // arrives with a field bound) and read it whenever the field is the only
  // thing bound. A ref, not state: the reply that fills it re-renders anyway.
  const unfilteredCatsRef = useRef<Record<string, number> | null>(null);

  // WHICH FILTERS THE RESPONSE ON SCREEN WAS DRAWN UNDER — not which ones are
  // selected right now.
  //
  // The coverage sentence asks "does this board-wide figure still describe what
  // the reader is looking at", and the honest subject of that question is the
  // body that produced `data`, not the live filter state: a filter change keeps
  // the old list on screen while the replacement loads, and reading the live
  // state during that window would label the OLD page with the NEW scope. Set
  // beside unfilteredCatsRef, immediately before the setData that re-renders,
  // for the same reason: the render that reads it sees the reply it belongs to.
  const coverageScopeRef = useRef<string[]>([]);

  // THE DIRECT FACET IS THE PRIMARY SOURCE OF COUNTRY COUNTS AGAIN.
  //
  // Both measurements, and both dates, because the second one only means
  // something next to the first:
  //
  //   2026-08-08 — get_country_facet returned error 57014 (statement timeout)
  //     on 10 of 10 calls, 3.20-3.32s each, and the delayed retry timed out
  //     too. The picker rendered 0% of the time, so no country was reachable
  //     except by hand-editing the URL, and the result-set fallback below was
  //     added to give the control something to show.
  //
  //   2026-08-25 — re-measured against production: it returns in 0.49s with
  //     US 253,609 / GB 20,625 / CA 19,220 / IN 14,568 / DE 11,413. Not one
  //     timeout. The old note claiming a permanent 57014 was describing a state
  //     the board had already left, and it was steering a real facet — with
  //     real counts on all twenty countries — behind a fallback that can only
  //     ever name the handful of countries on the current page and knows no
  //     counts at all.
  //
  // The FALLBACK STAYS. A filter that disappears when one RPC has a bad minute
  // is the failure this file's own comment records, and 57014 is a timeout, not
  // a fixed bug — it can come back the moment the table grows.
  useEffect(() => {
    // A crawler gets the picker a failed facet read gives a person: the
    // countries on the page, no counts.
    if (crawlerVisit) { setCountryFacetSettled(true); return; }
    let cancelled = false;
    const read = (rows: unknown) =>
      (Array.isArray(rows) ? rows as Array<{ country?: string; n?: number }> : [])
        .filter((r) => typeof r.country === "string" && r.country.length === 2)
        .map((r) => ({ country: String(r.country), n: Number(r.n) || 0 }))
        .slice(0, 20);
    const call = () => (supabase as unknown as {
      rpc: (fn: string) => Promise<{ data: unknown }>;
    }).rpc("get_country_facet");
    (async () => {
      let rows: Array<{ country: string; n: number }> = [];
      try { rows = read((await call()).data); } catch { /* the retry below covers it */ }
      if (cancelled) return;
      setCountryFacetSettled(true);
      // ONE DELAYED RETRY, AND ONLY ON FAILURE. It used to run unconditionally,
      // so every mount paid a second 3s-delayed RPC after a call that had
      // already succeeded. Live-walk finding (rank 3): on deep-link entries the
      // picker was observed missing — a transient facet failure hides a FILTER,
      // which the fence forbids — so the retry is kept for the case it was
      // written for.
      if (rows.length === 0) {
        await new Promise((r) => setTimeout(r, 3000));
        if (cancelled) return;
        try { rows = read((await call()).data); } catch { /* fallback serves this session */ }
        if (cancelled) return;
      }
      setCountryFacet(rows);
    })();
    return () => { cancelled = true; };
  }, [crawlerVisit]);
  // A SKIP-LINK PRESS THAT LANDED DURING HYDRATION IS STILL A PRESS.
  // The served HTML's #main-content target does not exist until React mounts
  // (the prerendered shell emits a bare <main>), so the first key a keyboard
  // user hits on the SEO landing surface moves nothing for 1.0-2.7s. The
  // browser does write the fragment, so the intent survives — honour it the
  // moment the target exists rather than making them press it twice.
  useEffect(() => { honourPendingSkipLink(window.location.hash); }, []);
  // Salary floor filters on the posting's OWN stated pay, annualized (hourly
  // ×2080 etc.) but never currency-converted — postings that don't state pay
  // are excluded while the floor is active.
  const [salaryFloor, setSalaryFloor] = useState<number>(() => {
    const n = Number(initial.get("salaryFloor"));
    return Number.isFinite(n) && n > 0 ? n : 0;
  });
  // THE OTHER END OF THE SAME BAND. `.lte` on salary_rank_usd, symmetric with
  // the floor's `.gte` on that same column, and the API has taken any number
  // for it while the page offered none at all. A ceiling under the floor is a
  // contradiction the SERVER refuses and names in ignoredFilters — the page
  // sends it rather than quietly correcting it, so the visitor is told.
  const [salaryCeiling, setSalaryCeiling] = useState<number>(() => {
    const n = Number(initial.get("salaryCeiling"));
    return Number.isFinite(n) && n > 0 ? n : 0;
  });
  // READ FROM THE URL, not just written to it. This state was set only by the
  // natural-language parser and by the UI control, while `fresh` was WRITTEN to
  // the query string on every change — so the param round-tripped visibly and
  // did nothing on arrival. A shared or bookmarked "posted today" link, and any
  // deep link from another page, silently produced an unfiltered board.
  // Validated rather than cast: an unknown value falls back to no filter.
  //
  // NOW A NUMBER OF DAYS, 0 = any date. The API has always taken 1..30 and the
  // page offered two of those thirty; "posted in the last fortnight" was
  // reachable only by hand-editing the URL. The two LEGACY SPELLINGS are still
  // read, because they are what every link minted before today carries — a
  // shared "?fresh=week" must not quietly become an unfiltered board, which is
  // the exact defect the comment above records for this same param.
  const [freshness, setFreshness] = useState<string>(() => {
    const f = initial.get("fresh");
    const legacy = f === "day" || f === "week" ? f : "";
    if (legacy) return legacy === "day" ? "1" : "7";
    const n = Number(f);
    return Number.isFinite(n) && n >= 1 && n <= 30 ? String(Math.floor(n)) : "";
  });
  // Natural-language search: the user describes what they want, an LLM maps
  // it to the board's REAL filters (never inventing one), and we show exactly
  // how it read the query with anything it couldn't map disclosed plainly.
  const [nlOpen, setNlOpen] = useState(false);
  const [nlQuery, setNlQuery] = useState("");
  const [nlLoading, setNlLoading] = useState(false);
  // `applied` / `dropped`: the filters nl-search kept and the ones its
  // validator REFUSED, by wire name (null from a build that sends neither).
  const [nlResult, setNlResult] = useState<{ interpreted: string[]; notMapped: string[]; applied: string[] | null; dropped: string[] } | null>(null);
  const applyNlSearch = useCallback(async (override?: string) => {
    const raw = (override ?? nlQuery).trim();
    if (raw.length < 3 || nlLoading) return;
    setNlLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("nl-search", { body: { query: raw } });
      const f = (data as { filters?: Record<string, unknown> } | null)?.filters;
      // The words as a plain keyword search: the way out of every refusal
      // below that is not the reader's own sentence's fault.
      const asKeywords = { label: t("boardUi.nlRunAsKeywords", "Search these words instead"), onClick: () => { setQ(raw); setNlOpen(false); } };
      if (error) {
        // A REFUSAL IS NAMED FOR WHAT IT IS (S14X-293). The spend gate's 429
        // carries its own sentence (the hourly allowance, or the busy
        // ceiling); a gateway that is down or out of credit, a limiter that
        // cannot answer, and the eight-second budget are not the reader's
        // sentence, so they are not "couldn't read that".
        const { status, body } = await refusalOf(error);
        const sentence = typeof body?.error === "string" && typeof body?.code === "string" ? body.error : null;
        if (status === 429 && sentence) { toast({ title: sentence }); return; }
        if (status === 429 || status === 402 || status === 502 || status === 503 || status === 504) {
          toast({ title: t("boardUi.nlUnavailable", "Plain-language search is unavailable right now."), action: asKeywords });
          return;
        }
        toast({ title: t("jobsPage.nlFailed", "Couldn't read that — try the filters below instead.") });
        return;
      }
      if (!f) { toast({ title: t("jobsPage.nlFailed", "Couldn't read that — try the filters below instead.") }); return; }
      // AN ANSWER THAT BINDS NOTHING CHANGES NOTHING (NB-23). Read as "every
      // filter off", it cleared the reader's own filters for a sentence the
      // model could not map at all.
      if (Object.keys(f).length === 0) {
        toast({ title: t("boardUi.nlNothingRead", "Nothing in that sentence matched a filter, so your filters are unchanged."), action: asKeywords });
        return;
      }
      // Apply the parsed filters through the existing setters; reset the ones
      // NOT returned so the applied state matches the interpretation exactly.
      setQ(typeof f.q === "string" ? f.q : "");
      setCategory(typeof f.category === "string" ? f.category : "");
      // Company was the one filter this reset missed: an NL search run while a
      // company filter was active stayed silently scoped to that employer
      // while the interpretation chips said nothing about it.
      setCompany(typeof f.company === "string" ? f.company : "");
      setExperience(typeof f.experience === "string" ? f.experience : "");
      setRemoteOnly(false);
      setWorkMode(typeof f.workMode === "string" && f.workMode
        ? normalizeModes(f.workMode)
        : f.remote === true ? "remote" : "");
      setSalaryFloor(typeof f.salaryFloor === "number" ? f.salaryFloor : 0);
      setCountry(typeof f.country === "string" ? f.country : "");
      setLocation(typeof f.location === "string" ? f.location : "");
      // Any window the API takes, not just the two the chips used to offer —
      // the parser can now say "posted in the last fortnight" and be obeyed.
      setFreshness(
        typeof f.maxAgeDays === "number" && f.maxAgeDays >= 1 && f.maxAgeDays <= 30
          ? String(Math.floor(f.maxAgeDays)) : "",
      );
      // RESET THE ONES THE PARSER DOES NOT RETURN. nl-search maps a sentence
      // onto the board's filters and the interpretation chips list exactly what
      // it read; a filter left switched on from before is a constraint the
      // interpretation does not mention and the visitor cannot see the source
      // of. That is the defect the company reset above records, and every
      // filter added since has to join it or repeat it.
      // APPLIED-OR-RESET, not reset-only. As of 2026-09-04 nl-search emits
      // eight more of the board's own filters (its NL_FILTERS table derives the
      // prompt, the schema and the validator from one list, so the parser's
      // vocabulary is the board's). Until this block read them, the sentence
      // was parsed, validated, and thrown away here — and an interpretation
      // chip written by the model could say "Part-time" over a board that was
      // not filtered to part-time, which is this file's founding defect with
      // the newest filters wearing it. The rule is unchanged: a filter the
      // parse does NOT carry is switched off, so the applied state matches the
      // interpretation exactly.
      setSalaryCeiling(typeof f.salaryCeiling === "number" ? f.salaryCeiling : 0);
      setPayBasis(f.payBasis === "hourly" || f.payBasis === "salaried" ? f.payBasis : "");
      setStatedPayOnly(f.hasStatedPay === true);
      setIncludeUnstatedPay(false);
      // The category widener nl-search never emits: a stale "+ unsorted" left on
      // silently reactivated under the interpreted search with nothing in the
      // interpretation chips naming it.
      setInclUncat(false);
      setMaxYears(typeof f.maxYears === "number" ? f.maxYears : 0);
      setDepartment(typeof f.department === "string" ? f.department : "");
      setVendor(typeof f.vendor === "string" ? f.vendor : "");
      // employmentType is READ now (the parser emits it).
      setEmploymentType(typeof f.employmentType === "string" ? f.employmentType : "");
      // The agency opt-out is READ now — "no agencies" is a thing people say,
      // and the parser emits it. Absent from the parse it still switches OFF:
      // a stale "hide staffing agencies" quietly excluding disclosed inventory
      // under an interpretation that never mentions it is this block's
      // founding defect.
      setHideAgencies(f.excludeAgencies === true);
      // Board CONTROLS the parser can now drive too (a query is a command):
      // "companies that actually hire" → the proven-fills filter; "highest
      // paying first" → salary sort. Reset like the other fields.
      setActivelyHiringOnly(f.activelyHiring === true);
      setSortMode(f.sort === "salary" ? "salary" : "newest");
      // "Newest first" with a keyword is served newest first (S14X-292): on a
      // keyword search the board ranks by relevance unless this is on, and a
      // parse that does not say so switches a stale toggle off.
      setSearchNewestFirst(f.sort === "newest" && typeof f.q === "string" && f.q.trim() !== "");
      const d = data as { interpreted?: string[]; notMapped?: string[]; applied?: unknown; dropped?: unknown };
      const names = (v: unknown): string[] | null =>
        Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x !== "") : null;
      setNlResult({
        interpreted: Array.isArray(d.interpreted) ? d.interpreted : [],
        notMapped: Array.isArray(d.notMapped) ? d.notMapped : [],
        applied: names(d.applied),
        dropped: names(d.dropped) ?? [],
      });
      setNlOpen(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch { toast({ title: t("jobsPage.nlFailed", "Couldn't read that — try the filters below instead.") }); }
    finally { setNlLoading(false); }
  }, [nlQuery, nlLoading, t]);
  const [companyQuery, setCompanyQuery] = useState<string | null>(null);
  // THE FACET IS A HEAD, NOT A CENSUS. The list response used to carry all
  // 1,433 employers — 70% of its bytes — so this typeahead could filter them
  // locally. It now carries the top 150 and the rest are reached through
  // action:company-suggest, which reads the same cached facet server-side.
  const [companySuggest, setCompanySuggest] = useState<Array<{ token: string; name: string; open?: number; tokens?: string[] }>>([]);
  // A selected employer outside the head would otherwise render its own
  // filter chip with no label, so every name we ever learn is remembered:
  // from the facet, from the rows on screen (each carries its employer), and
  // from whatever the reader picks out of the suggestions.
  const companyNames = useRef<Record<string, string>>({});
  const [companyIdx, setCompanyIdx] = useState(-1);
  // ⌘K palette + "?" shortcuts overlay + "/" search focus.
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [showTop, setShowTop] = useState(false);
  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 1400);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useGlobalPaletteKeys({
    onPalette: () => setPaletteOpen((v) => !v),
    onHelp: () => setHelpOpen((v) => !v),
    onSlash: () => (document.getElementById("board-search") as HTMLInputElement | null)?.focus(),
  });
  // E3: last few viewed jobs, restored across visits (localStorage snapshot).
  const [recentJobs, setRecentJobs] = useState<Array<{ id: string; title: string; company: string }>>(() => {
    try { return JSON.parse(localStorage.getItem("rb_recent_jobs") ?? "[]"); } catch { return []; }
  });
  // The visitor's history AS IT STOOD ON ARRIVAL. On a desktop the board opens
  // its first posting by itself ~1.4s in, which wrote it into rb_recent_jobs
  // and hid the "Try:" starting points mid-visit: the row vanished under the
  // reader and pulled the orientation box and the list up 38px (CLS 0.06 of
  // /jobs's 0.10 at 1280). The row's question is "is this a first visit?",
  // which a posting the board opened for them does not answer.
  const recentAtArrival = useRef(recentJobs.length).current;
  // U2: honest "posted today" headline count (company-stated dates only).
  const [newToday, setNewToday] = useState<number | null>(null);
  // The board caps counting for speed, so a broad window comes back as exactly
  // the cap. "Posted today" measured 33,328 — far above it — so printing the
  // bare number would understate it as an exact 10,000.
  const [newTodayCapped, setNewTodayCapped] = useState(false);
  useEffect(() => {
    let alive = true;
    invokeBoard<{ total?: number; countCapped?: boolean }>({ action: "list", countOnly: true, includeFacets: false, maxAgeDays: 1 })
      .then(({ data }) => {
        if (alive && typeof data?.total === "number" && data.total > 0) {
          setNewToday(data.total);
          setNewTodayCapped(data.countCapped === true);
        }
      })
      .catch(() => {});
    return () => { alive = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Sort: newest (default) or highest STATED salary (annualized floor, server-
  // side; unsalaried postings sort last). Fit ordering is owned by "For you".
  // Honors ?sort=salary from the URL (e.g. Explore's "Where the pay is" cards),
  // otherwise defaults to newest.
  /**
   * THE THREE ORDERS THIS PAGE CAN ASK FOR, and the third one is why the other
   * two can be honest.
   *
   * "newest" is the employer's own date, newest first, undated last. "salary" is
   * the pay band. "discovered" is the board's own crawl order — newest by when
   * WE first saw a posting — and it exists because ordering by the employer's
   * date puts every undated posting behind ~741,000 dated ones (measured
   * 2026-09-26: the first undated row under sort=newest sits between offset
   * 740,000 and 742,000 of 746,300, about 12,350 "Load more" presses at PAGE 60).
   * Those rows must not lead a page that says "newest", and they must not become
   * unreachable either; this order is where they live, at page one, and the
   * caption says whose date it is.
   */
  const [sortMode, setSortMode] = useState<"newest" | "salary" | "discovered">(() => (
    initial.get("sort") === "salary" ? "salary" : initial.get("sort") === "discovered" ? "discovered" : "newest"
  ));
  // S3: search results default to relevance ranking; this flips them to
  // strict newest-first (server bypasses the ranked path).
  // READ ON MOUNT AS WELL AS WRITTEN. Under a query this toggle is the whole
  // of the order the select shows ("Newest first" vs relevance), and until it
  // was written to the address bar a reload or a shared link silently served
  // relevance under a select that had said Newest. Read only alongside a
  // query, mirroring the write: without a query the body sends no sort and
  // the URL carries none.
  const [searchNewestFirst, setSearchNewestFirst] = useState(() => initial.get("sort") === "newest" && !!initial.get("q"));
  const [fitRanking, setFitRanking] = useState(false);
  // Whether ranking is on NOW, for the awaits that switch it on (see awaitFitPage).
  const fitRankingRef = useRef(fitRanking);
  fitRankingRef.current = fitRanking;
  // Role titles read out of the dropped résumé. Shown, never hidden: the board
  // searched for something the reader did not type, so it has to say what.
  const [fitTerms, setFitTerms] = useState<string[]>([]);
  // The résumé's place, applied as a visible chip when the reader chose none
  // (see resumePlaceFrom). `applied` is the filter on the page now, which the
  // thin-pool widening replaces once with `search.wider`.
  const [resumePlace, setResumePlace] = useState<{ search: ResumePlaceSearch; applied: ResumePlaceFilter; kind: "near" | "remote"; label: string; widened: boolean; stateNext: { label: string; filter: ResumePlaceFilter } | null } | null>(null);
  // The years the résumé's employment dates evidence (fit-terms' `years`), for the seniority reorder.
  const [resumeYearsRead, setResumeYearsRead] = useState<number | null>(null);
  /** Postings whose fit call failed outright, so the UI can say so instead of
   *  presenting an unscored list as a ranked one. */
  const [fitFailedCount, setFitFailedCount] = useState(0);
  // "TRY AGAIN" SENT NOTHING. The only recovery control after a failed fit
  // batch cleared the failure count and WIPED every score that had succeeded,
  // while nothing it changed was a dependency of the scoring effect — so no
  // request fired and the list dropped to unranked order. Dead since it was
  // added (audit 2026-09-03). A retry is a dependency now, and it keeps the
  // scores it already has: the effect only ever scores unscored rows.
  const [fitRetry, setFitRetry] = useState(0);
  const FIT_BATCH = 20;
  const [fits, setFits] = useState<Record<string, number | null>>({});
  // WHY A NULL IS A NULL (S14X-052): job-fit's `unscored` reason beside each
  // null. A job-fit that sends none leaves this empty, and a null reads as
  // it always did.
  // not_found is this page's own (MATCH-01): an id the scorer was asked for
  // and did not answer at all, which is a posting it does not hold.
  const [fitWhy, setFitWhy] = useState<Record<string, BoardFitWhy>>({});
  // THE HOURLY ALLOWANCE IS NOT A BLIP (S14X-294). job-fit's 429 names the
  // allowance and its window; it was counted with every other failure and
  // printed as "usually temporary", with a Try again that asked again inside
  // the same hour. Held here until the window has passed: no batch is asked
  // for, Load more included, and Try again appears only then.
  const [fitLimited, setFitLimited] = useState<{ message: string | null; limit: number | null; window: "1h" | "24h"; until: number } | null>(null);
  // Ids a batch left without an answer, and why, so the open posting says so
  // instead of spinning on a score that is not coming.
  const [fitHeld, setFitHeld] = useState<Record<string, "limit" | "failed">>({});
  const [, setFitClock] = useState(0);
  /** Why this id has no answer and none is coming: the allowance, a failed call, or null (scored, or in flight). */
  const fitHeldOf = (id: string): "limit" | "failed" | null =>
    fitHeld[id] ?? (fitLimited && Date.now() < fitLimited.until ? "limit" : null);
  // One render when the allowance's window ends, so Try again appears then.
  useEffect(() => {
    if (!fitLimited) return;
    const ms = fitLimited.until - Date.now();
    if (ms <= 0) return;
    const id = window.setTimeout(() => setFitClock((n) => n + 1), Math.min(ms + 50, 2_000_000_000));
    return () => window.clearTimeout(id);
  }, [fitLimited]);
  // Top missing keywords per posting id — the "add these to compete" signal
  // rendered inline on each card once fit-ranking is on.
  const [misses, setMisses] = useState<Record<string, string[]>>({});
  const [hits, setHits] = useState<Record<string, string[]>>({});
  const [fitLoading, setFitLoading] = useState(false);
  // IDS ASKED OF THE SCORER AND NOT YET ANSWERED (MATCH-M1). The scoring effect
  // re-runs whenever the list changes, and "unscored" meant "not in fits", so
  // a Load more during a run sent the first run's ids a second time, against
  // an hourly allowance; and the first run to finish switched the spinner off
  // over the second. An id in this set is not asked again, and the spinner
  // stays while the set holds anything. One set per résumé: a replaced résumé
  // starts an empty one (adoptFitResume), so its run asks for every row.
  const fitInFlight = useRef<Set<string>>(new Set());
  // True once we've checked for a resume on mount, so the auto-enable only
  // fires once and never fights a user who deliberately toggled fit off.
  const fitAutoChecked = useRef(false);
  // null = not checked yet; false = definitively no resume (drives the
  // "For you" upsell banner); true = a resume exists somewhere.
  // A RÉSUMÉ DROPPED THIS SESSION IS KNOWN AT FIRST PAINT. The rest of the
  // answer (a signed-in account's pinned résumé) arrives from resolveFitResume
  // below; until it does the desktop drop strip holds its place invisibly, so
  // its arrival never pushes the list down after it has painted (on a company
  // page at 1280 the strip's late arrival was a 0.017 shift of the page's
  // 0.092 on 2026-10-17; the lander now measures 0.061).
  const [resumeAvailable, setResumeAvailable] = useState<boolean | null>(() => {
    try { return (sessionStorage.getItem("rb_board_resume") ?? "").trim().length >= 100 || keptResume() ? true : null; } catch { return null; }
  });
  // The resume available for ranking: this tab's scan first, else the
  // signed-in user's latest saved version (fetched lazily on toggle).
  const fitResume = useRef<string | null>(null);
  /**
   * THE ONLY WAY fitResume IS ASSIGNED — because a SECOND résumé changed
   * nothing on screen.
   *
   * `fits`, `misses` and `hits` are derived from ONE résumé, and nothing ever
   * cleared them. Drop a different file and the toast said it loaded, the
   * header went on saying "ordered by fit to your résumé", and every fit
   * badge, matched keyword and missing keyword still described the previous
   * one: the scoring effect only ever scores rows it considers unscored, and
   * every row on screen already had a score. The board was answering a
   * question the reader had replaced.
   *
   * LATENT, NOT LIVE, TODAY — and written here for that reason. The drop panel
   * is the only route to handleBoardResumeFile and the only file input on the
   * page, and it renders under `resumeAvailable === false && !fitRanking`; a
   * successful drop sets both, so the panel closes behind the first résumé and
   * a second one cannot currently be offered (verified in a mounted board, see
   * a-second-resume-the-board-never-read). That door is exactly the part most
   * likely to change, and there are three fit-enable sites plus
   * resolveFitResume's four sources behind it — a fix at any one of them is a
   * fix at one of them. This function is what assigns the ref, so every route
   * is covered by construction rather than by a list someone has to maintain.
   *
   * A FIRST résumé invalidates nothing (there are no scores yet) and must not
   * bump the generation, or the scoring effect re-enters and pays for a second
   * identical round of batches.
   */
  const [fitResumeGen, setFitResumeGen] = useState(0);
  const adoptFitResume = (text: string) => {
    const prev = fitResume.current;
    fitResume.current = text;
    if (!prev || prev === text) return;
    // Everything below is derived from `prev`. Clearing it makes every loaded
    // row unscored again, which is precisely what the scoring effect needs to
    // see; the generation bump is what re-runs that effect when the new résumé
    // did not also change the query (a second résumé for the same role, or any
    // résumé arriving while the reader has typed a query of their own — in
    // both cases `jobs` never changes, and `jobs` was the only trigger).
    fitInFlight.current = new Set(); // nothing of the new résumé's is in flight
    setFits({});
    setFitWhy({});
    setFitHeld({});
    setMisses({});
    setHits({});
    setFitFailedCount(0);
    setFitResumeGen((n) => n + 1);
  };
  // THE DEBOUNCE GAP. After a drop sets the query, the list fetch runs 400ms
  // later (the q-change effect is debounced) and only THEN flips `refreshing`.
  // In that window ranking is on, `refreshing` is false and `jobs` is still
  // the old page — measured with a request hook: fit-batch fired at 2.7s, the
  // q=founder list started at 3.0s. This ref is set synchronously at the
  // moment the drop sets the query and cleared when that fetch settles, so
  // the fit effect waits for the page the reader asked for.
  const fitAwaitingPage = useRef(false);
  /**
   * RANKING IS ABOUT TO SWITCH ON OVER A BROWSE (no query, no employer) with
   * nothing searched for it: the switch itself refetches the list for rows
   * that can be scored (fitBrowseNeedsDescriptions), so the page on screen is
   * about to be replaced and the scorer waits for its successor. Called by
   * every door that switches ranking on, the résumé drop included (MATCH-12:
   * its filter-kept and no-role branches spent a fit call on the old page).
   * Read from the refs, never a closure: only a switch that is really
   * happening, on the box as it is now, opens the gap, or nothing would
   * ever close it.
   */
  const awaitFitPage = (searched: string) => {
    if (!fitRankingRef.current && !searched && !qRef.current.trim() && !company && !landerCompany) fitAwaitingPage.current = true;
  };
  // Inline résumé drop on the board (Batch 1): parse state + drag highlight.
  const [parsingResume, setParsingResume] = useState(false);
  const [resumeDragOver, setResumeDragOver] = useState(false);
  // Adaptive landing: first visit with zero intent signals gets an orientation
  // block instead of a raw newest-first firehose. Any expressed intent (params,
  // résumé, prior visit, explicit dismiss) suppresses it permanently.
  const [showOrientation, setShowOrientation] = useState<boolean>(() => {
    try {
      if (localStorage.getItem("rb_board_last_visit") || localStorage.getItem("rb_board_oriented")) return false;
      if (sessionStorage.getItem("rb_board_resume")) return false;
    } catch { /* storage blocked — treat as returning visitor */ return false; }
    for (const k of ["q", "category", "location", "remote", "country", "minSalary", "job", "from", "sort"]) {
      if (initial.get(k)) return false;
    }
    return true;
  });
  const dismissOrientation = useCallback(() => {
    setShowOrientation(false);
    try { localStorage.setItem("rb_board_oriented", "1"); } catch { /* session-only */ }
  }, []);
  // Batch 3: compare tray (client-side only — every compared field is already
  // loaded: fit/hits/misses, salary, age, company hiring-health).
  const [compareIds, setCompareIds] = useState<string[]>([]);
  // Employer context per compared company (keyed on the employer: hiring
  // system plus board, the shared promise cache's own key) — fills the
  // compare cards with headcount/public-co facts when they exist.
  const [compareCtx, setCompareCtx] = useState<Record<string, EmployerCtx>>({});
  const [compareOpen, setCompareOpen] = useState(false);
  // The tray's Compare button: the sheet has no Radix trigger, so its close
  // hands focus back here by name (S14X-175).
  const compareButtonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!compareOpen) return;
    for (const id of compareIds) {
      const j = jobs.find((x) => x.id === id);
      if (!j?.token) continue;
      const key = employerCtxKey(j.token, postingSource(j));
      if (compareCtx[key]) continue;
      void getEmployerCtx(j.token, postingSource(j)).then((c) => setCompareCtx((prev) => ({ ...prev, [key]: c })));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compareOpen, compareIds]);
  const toggleCompare = useCallback((id: string) => {
    setCompareIds((prev) => prev.includes(id)
      ? prev.filter((x) => x !== id)
      : prev.length >= 3 ? [...prev.slice(1), id] : [...prev, id]);
  }, []);
  // Batch 3: live activity strip — real measured numbers only.
  const [takedownsToday, setTakedownsToday] = useState<number | null>(null);
  const [recheckP50Min, setRecheckP50Min] = useState<number | null>(null);
  // Batch 4: hover prefetch — descriptions load per-open; warming the cache on
  // hover makes the panel open instantly. Map value: null = in flight.
  const descCache = useRef<Map<string, string | null>>(new Map());
  const prefetchDesc = useCallback((job: BoardJob) => {
    if (descCache.current.has(job.id)) return;
    descCache.current.set(job.id, null);
    // ONLY A REPLY IS CACHED. "" in this cache means "fetched, and the
    // employer wrote none", so a failed or refused prefetch must leave no entry
    // -- after a budget refusal every card under the pointer would otherwise
    // claim its employer wrote nothing.
    invokeBoard<{ description?: string }>({ action: "detail", id: job.id })
      .then(({ data: res, error: preErr }) => {
        if (preErr || !res) descCache.current.delete(job.id);
        else descCache.current.set(job.id, res.description ?? "");
      })
      .catch(() => descCache.current.delete(job.id));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Batch 4: swipe triage on touch — right saves, left dismisses. Only engages
  // when the gesture is clearly horizontal, so scrolling is never hijacked.
  const swipeRef = useRef<{ id: string; x: number; y: number; el: HTMLElement | null } | null>(null);
  const onCardTouchStart = (job: BoardJob) => (e: React.TouchEvent<HTMLLIElement>) => {
    const t0 = e.touches[0];
    swipeRef.current = { id: job.id, x: t0.clientX, y: t0.clientY, el: e.currentTarget };
  };
  const onCardTouchMove = (e: React.TouchEvent<HTMLLIElement>) => {
    const s = swipeRef.current;
    if (!s || !s.el) return;
    const t0 = e.touches[0];
    const dx = t0.clientX - s.x, dy = t0.clientY - s.y;
    if (Math.abs(dx) > 24 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      s.el.style.transform = `translateX(${dx}px)`;
      s.el.style.opacity = String(Math.max(0.5, 1 - Math.abs(dx) / 400));
    }
  };
  const onCardTouchEnd = (job: BoardJob) => (e: React.TouchEvent<HTMLLIElement>) => {
    const s = swipeRef.current;
    swipeRef.current = null;
    if (!s || !s.el) return;
    const t0 = e.changedTouches[0];
    const dx = t0.clientX - s.x, dy = t0.clientY - s.y;
    s.el.style.transform = ""; s.el.style.opacity = "";
    if (Math.abs(dy) > 60 || Math.abs(dx) < 96) return;
    if (dx > 0) void saveJob(job); else dismissJob(job);
  };
  // Batch 4: scroll restore — coming back to the board lands where you left.
  // (The restore effect lives below the `jobs` declaration.)
  //
  // KEYED BY THE ADDRESS IT WAS SAVED ON (S8-091). A bare number was restored
  // on ANY later board mount, so Board -> Explore -> a field tile opened
  // /jobs/field/healthcare 1,703px down, past its heading and count. The
  // offset now carries the board's last address (the one it wrote, else the
  // one it mounted on) and is restored only by a Back/Forward onto that same
  // address.
  const scrollRestored = useRef(false);
  const mountNavType = useRef(navType);
  const mountAddress = useRef(`${window.location.pathname}${window.location.search}`);
  useEffect(() => () => {
    const at = boardAddress?.id === boardId ? boardAddress.at : mountAddress.current;
    try {
      // One offset per address, the ten most recent, so Back through two
      // boards lands each where it was left.
      const prev = readBoardScrolls().filter((e) => e.at !== at);
      sessionStorage.setItem("rb_board_scroll", JSON.stringify([{ at, y: window.scrollY }, ...prev].slice(0, 10)));
    } catch { /* cosmetic */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Activity strip data — lazy, non-blocking, real numbers or nothing.
  useEffect(() => {
    let alive = true;
    const sb = supabase as unknown as { rpc: (f: string) => Promise<{ data: unknown }> };
    if (!crawlerVisit) {
      void sb.rpc("get_takedowns_today").then(({ data }) => {
        if (alive && typeof data === "number" && data > 0) setTakedownsToday(data);
      }).catch(() => { /* strip clause hides */ });
    }
    // The homepage's answer when the visitor came from it a moment ago
    // (src/lib/home/use-board-freshness.ts), else asked now.
    void boardStripFreshnessData().then((data) => {
      const row = Array.isArray(data) ? (data[0] as { p50_min?: number } | undefined) : undefined;
      if (alive && typeof row?.p50_min === "number") setRecheckP50Min(Math.round(row.p50_min));
    }).catch(() => { /* strip clause hides */ });
    return () => { alive = false; };
  }, [crawlerVisit]);
  const [data, setData] = useState<BoardResponse | null>(null);
  // The filter body the on-screen reply was asked for (see landerReplyCurrent:
  // a sentence about a reply must not speak for a question asked since).
  const [dataFilterSig, setDataFilterSig] = useState<string | null>(null);
  const [jobs, setJobs] = useState<BoardJob[]>([]);
  // THE TRAY COUNTS ROWS THAT ARE ON THE PAGE. compareIds index `jobs`, and a
  // refetch, a narrowed filter or Clear all can drop a compared row from the
  // list while its id stayed in the tray — "Comparing 3 of 3" over a sheet
  // that could only find two of them. Pruned whenever the list changes; a
  // functional update returns the same array when nothing left, so this never
  // re-renders the tray for a list that kept every compared row.
  useEffect(() => {
    setCompareIds((prev) => {
      if (prev.length === 0) return prev;
      const kept = prev.filter((id) => jobs.some((j) => j.id === id));
      return kept.length === prev.length ? prev : kept;
    });
  }, [jobs]);
  /** How many of the RENDERED postings actually carry a numeric fit.
   *
   *  The ranking claim is derived from this, never from the `fitRanking`
   *  toggle. The toggle says what the user asked for; this says what we were
   *  able to do — and the board printed "ordered by fit to your résumé" over
   *  lists where those two disagreed completely.
   *
   *  Declared HERE, below `jobs` and `fits`, because the first draft put it up
   *  with the other fit state and referenced both before their declarations.
   *  The pre-commit typecheck caught it (TS2448) where a local `tsc --noEmit`
   *  run had just passed — worth remembering that the hook is the real gate. */
  const scoredCount = useMemo(
    () => jobs.reduce((n, j) => n + (typeof fits[j.id] === "number" ? 1 : 0), 0),
    [jobs, fits],
  );
  // Scroll restore (Batch 4): once the first page of results is in, jump back
  // to where the visitor left — unless they deep-linked straight to a job.
  useEffect(() => {
    if (scrollRestored.current || jobs.length === 0 || initial.get("job")) return;
    scrollRestored.current = true;
    if (mountNavType.current !== "POP") return;
    try {
      const y = readBoardScrolls().find((e) => e.at === mountAddress.current)?.y ?? 0;
      if (y > 200) window.scrollTo({ top: y });
    } catch { /* cosmetic */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobs.length]);
  const [loading, setLoading] = useState(true);
  // The baked board stays on screen until the first list read answers, so the
  // reader never goes from the baked rows to skeletons and back (2026-12-08,
  // src/lib/hold-baked-page.ts).
  const holdBaked = useHoldBakedPage(!loading);
  const [loadingMore, setLoadingMore] = useState(false);
  const [fitFetching, setFitFetching] = useState<string | null>(null);
  const [error, setError] = useState(false);
  // "query" = the CDN WAF rejected the search string; "budget" = the board's
  // daily allowance for this connection is spent (a 429 board_budget, which no
  // retry can fix before the reset); "load" = anything else.
  const [errorKind, setErrorKind] = useState<"load" | "query" | "budget">("load");
  // The standing budget refusal, if any: rendered as a notice, and every
  // counted board call below short-circuits on it rather than asking again.
  const budgetRefusal = useBoardBudgetRefusal();
  // Separate from `error`: a failed "Load more" leaves the list rendered and
  // shows an inline retry under it, rather than replacing a full page of
  // results with an error card.
  const [loadMoreError, setLoadMoreError] = useState(false);
  // The board refused the next page as too deep (400 offset_too_deep): no
  // retry can serve it, so Load more leaves and the page says to narrow
  // (BOARD-02). Cleared by the next first page.
  const [loadMoreTooDeep, setLoadMoreTooDeep] = useState(false);
  const reqSeq = useRef(0);
  // WHICH FILTER SET THE VISIBLE LIST WAS BUILT FROM.
  //
  // reqSeq answers "is this the newest request?" but never "does this response
  // describe the filters currently on screen?", and those come apart in one
  // ordinary sequence: change a filter (seq N), then press Load more before the
  // new page paints (seq N+1). The load-more is NEWER, so it survives the seq
  // check and appends — while the page-0 request for the same filters is
  // discarded for being older. The list is then permanently a mix of two filter
  // sets, and no further interaction repairs it.
  //
  // The server emits appliedSignature for exactly this, but on the facets exit
  // only — zero of the eight list exits carry it, and comparing against it would
  // mean the client rebuilding the server's normalised filter object field for
  // field. That copy would go stale, which is the failure this repo keeps
  // finding. The client already holds the thing it needs: the body it sent.
  const listSig = useRef("");
  // REFUSING A MISMATCHED PAGE IS ONLY HALF OF IT — SOMETHING HAS TO REPLACE
  // WHAT WAS REFUSED. Bumped by the refusal below; a dependency of the fetch
  // effect, so the recovery goes through the ONE path that starts a list
  // rather than a second copy of it (and coalesces with any filter change
  // already pending in the same debounce).
  const [listResync, setListResync] = useState(0);
  const { session } = useAuth();
  const [savedIds, setSavedIds] = useState<Set<string>>(() => (session ? new Set() : new Set(readDeviceSavedJobs().map((j) => j.id))));
  // A save link (/jobs?job=<id>&save=1) asks once, on that posting, and never
  // saves on load: read before the board rewrites its address, held until
  // answered (SaveFromLinkPrompt).
  const [saveAsk, setSaveAsk] = useState<string | null>(() => saveRequestFrom(window.location.search));
  // Postings the user has ALREADY APPLIED to (tracker status beyond saved) —
  // rendered as a quiet check on cards/compare so no one re-reads a job they
  // already acted on without knowing it.
  const [appliedIds, setAppliedIds] = useState<Set<string>>(new Set());
  // Live small-screen check: drives mobile-only ordering and collapsed-by-
  // default JD sections. Must be a LISTENER, not a mount-time snapshot — a
  // hidden/prerendered tab measures 0px wide at mount and a snapshot would
  // lock the mobile layout in permanently (live incident during verification).
  const [isSmallScreen, setIsSmallScreen] = useState<boolean>(() =>
    typeof window !== "undefined" && window.innerWidth > 0
      ? window.matchMedia("(max-width: 640px)").matches
      : false,
  );
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 640px)");
    const onChange = () => setIsSmallScreen(window.innerWidth > 0 ? mq.matches : false);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  // lg and up: an opened posting renders in the split-pane column; below lg,
  // in the full-screen sheet. A listener for the same reason as above.
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== "undefined" && window.innerWidth > 0 && typeof window.matchMedia === "function"
      ? window.matchMedia("(min-width: 1024px)").matches
      : false,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(min-width: 1024px)");
    const onChange = () => setIsDesktop(window.innerWidth > 0 ? mq.matches : false);
    onChange();
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);
  // Anonymous first-visit welcome: three one-tap entries into the board's
  // distinctive muscle. Dissolves permanently once used or dismissed.
  const [showWelcome, setShowWelcome] = useState<boolean>(() => {
    try { return localStorage.getItem("rb_board_welcomed") !== "1"; } catch { return false; }
  });
  const dismissWelcome = () => {
    setShowWelcome(false);
    try { localStorage.setItem("rb_board_welcomed", "1"); } catch { /* ignore */ }
  };
  // Company-page fill curve (lifecycle-derived; only fetched on a company page).
  const [hiringCurve, setHiringCurve] = useState<FillCurve | null>(null);
  // When the curve answered: get_company_fill_curve computes on every call, so
  // its board-level count is "counted" at that moment. Null until it answers.
  const [curveAnsweredAt, setCurveAnsweredAt] = useState<string | null>(null);
  // Whether the record reader has answered (or failed): the company rail waits for it (R9).
  // Named for the company it answered for (useSettledFor): a board instance
  // reused for another company starts unsettled from its first render (r14 L6).
  const [curveSettled, settleCurveFor] = useSettledFor(landerCompany ?? "");
  // When the served list last answered, the date of the list's figure when
  // the board's read stamp is missing (lander-model listAnsweredAt).
  const [listAnsweredAt, setListAnsweredAt] = useState<string | null>(null);
  // The company page's growth row (get_company_growth, one token), beside the
  // curve: the health panel prints the rate with its window and both dates.
  const [landerGrowth, setLanderGrowth] = useState<GrowthRow | null>(null);
  // Whether that growth read has answered (or failed): the header's hiring
  // state waits for it, so an "unread" row in flight never prints as a state.
  const [growthSettled, settleGrowthFor] = useSettledFor(landerCompany ?? "");
  // THE EMPLOYER PAGE'S RECORD, THROUGH THE SHARED GATE (src/lib/hiring-record-
  // gate.ts, the same module the profile bake, MCP and /v1 will print through).
  // It refuses the fourteen-day share and the median on a lap_proven board, the
  // ninety-day counts below their depth floor or where zero re-listings against
  // hundreds of takedowns means our detector is failing, and every refusal is
  // printed with its reason on the card.
  const landerGate = useMemo(() => hiringRecordGate(hiringCurve), [hiringCurve]);
  // WHY A RECORD WE HOLD IS NOT PRINTED, in the gate's own sentence, for every
  // surface that reads a withheld record: the Hiring Health card, a job card's
  // badge, the detail pane and the compare drawer all say the same thing.
  const withheldWhy = (h: FillCurve): string => {
    const g = hiringRecordGate(h);
    if (g.countsCopy === "relist") {
      return t("jobsPage.hhGate.relist", HIRING_RECORD_GATE_COPY.relist, { n: fmtCount(h.filled_roles_90d ?? 0), d: h.tracking_days });
    }
    // The gate names the sentence for every other refusal it can make (the
    // lap-read board, the unproven read, the test that reads other sites, a
    // column the reply lacks); the depth floor keeps its two sentences below.
    if (g.countsCopy === "relistLap") return t("jobsPage.hhGate.relistLap", HIRING_RECORD_GATE_COPY.relistLap);
    if (g.countsCopy === "unprovenReadCounts") return t("jobsPage.hhGate.unprovenReadCounts", HIRING_RECORD_GATE_COPY.unprovenReadCounts);
    if (g.countsCopy === "otherSites") return t("jobsPage.hhGate.otherSites", HIRING_RECORD_GATE_COPY.otherSites);
    if (g.countsCopy === "unread") return t("jobsPage.hhGate.unread", HIRING_RECORD_GATE_COPY.unread);
    return lapCertified(h)
      ? t("jobsPage.hhGate.countsTrackingLap", HIRING_RECORD_GATE_COPY.countsTrackingLap, { d: h.tracking_days, min: g.countsMinTrackingDays })
      : t("jobsPage.hhGate.countsTracking", HIRING_RECORD_GATE_COPY.countsTracking, { d: h.tracking_days, min: g.countsMinTrackingDays });
  };
  // The employer page's own badge for a withheld record, with the gate's
  // reason as its tooltip, for a job card and the detail pane: the card and
  // the Hiring Health card above it say one thing.
  const withheldBadge = (h: FillCurve, extra = "") => (
    <span
      className={`inline-flex items-center gap-1 text-muted-foreground${extra ? ` ${extra}` : ""}`}
      data-hh-withheld={withheldReason(h) ?? undefined}
      title={withheldWhy(h)}
    >
      <Info className="w-3 h-3 shrink-0" />
      {t("jobsPage.hhGate.withheldBadge", HIRING_RECORD_GATE_COPY.withheldBadge)}
    </span>
  );
  // The verdict on the card reads only counts the gate lets it print: a record
  // whose counts are withheld is unknown, never "closes", and never a no. The
  // gated reading still says WHICH unknown it is: no closure record at all, or
  // a record we hold and will not print (landerRecordWithheld).
  const landerRecord: HiringRecordVerdict = gatedVerdict(hiringCurve);
  const landerRecordWithheld = landerRecord === "unknown" && withheldReason(hiringCurve) !== null;
  // What a withheld record prints instead of its counts, in plain words: our
  // re-list detector failing on the board, or a watch too short (28 days on a
  // board confirmed only by re-reading it in full) for a takedown to have had
  // time to come back.
  const landerCountsWhy: string | null = !hiringCurve || !landerRecordWithheld ? null : withheldWhy(hiringCurve);
  // The employer's OWN advertised posting total at our last fetch, which the
  // curve RPC does not carry. When it exceeds our stored rows the fetch was
  // windowed and open_roles is a floor, so the panel prints "N+" rather than a
  // count it cannot stand behind. One extra single-token lookup, on the company
  // page only — the board cards never show this number.
  const [landerFeedTotal, setLanderFeedTotal] = useState<number | null>(null);
  // Board-card fill curves, batched per visible company token → "Actively hiring"
  // badge + filter. Auto-activates as the lifecycle log accrues real data.
  const [curveByToken, setCurveByToken] = useState<Record<string, FillCurve>>({});
  // Also linkable. Same gap as `fresh`: the toggle existed in the UI and the
  // NL parser could set it, but no URL could, so Explore had no way to hand a
  // reader an employers-that-close-roles destination. (That copy used to
  // promise a fill record; the lifecycle log observes a posting disappearing,
  // not a hire, so both surfaces now say what is measured.)
  const [activelyHiringOnly, setActivelyHiringOnly] = useState(initial.get("activelyHiring") === "1");
  // The curves and growth rows: always for a person; for a crawler only while
  // the filter that partitions on them is on (see crawlerVisit).
  const employerSignalsWanted = !crawlerVisit || activelyHiringOnly;
  /**
   * EVERY FILTER, ONCE, IN ONE OBJECT — the argument to boardFilterBody().
   *
   * activelyHiringOnly is deliberately NOT here: it has no board predicate and
   * is applied in the browser against the fill record, so putting it in a
   * request body would send a parameter the server does not know. The saved
   * search names it for the same reason rather than saving it.
   */
  const filterState: BoardFilterState = useMemo(() => ({
    q, location, remoteOnly, workMode, category,
    // Under a salary sort normalizeFilters DROPS includeUncategorised and names
    // it in ignoredFilters, so a stale opt-in here would send a flag the board
    // refuses AND raise a spurious "we ignored + unsorted" disclosure while its
    // box sits disabled. Gate it to the checkbox's checked={inclUncat &&
    // sortMode!=="salary"} so the body agrees with what the visitor can see.
    inclUncat: inclUncat && sortMode !== "salary",
    country,
    experience, companyTokens: landerScope ?? companyTokens, salaryFloor, salaryCeiling, payBasis, statedPayOnly, includeUnstatedPay,
    maxYears, department, vendor, freshness, employmentType, hideAgencies,
  }), [q, location, remoteOnly, workMode, category, inclUncat, sortMode, country,
    experience, companyTokens, landerScope, salaryFloor, salaryCeiling, payBasis, statedPayOnly, includeUnstatedPay,
    maxYears, department, vendor, freshness, employmentType, hideAgencies]);
  /**
   * IS THE FIELD THE ONLY THING BOUND? Derived from the same body the request
   * is, with the field and its unsorted opt-in taken out: an empty body then
   * means nothing else narrows the board, and the board-wide per-field facet
   * still answers exactly — for the chip just clicked and for every other
   * one. True when nothing at all is bound, too, which is the state the
   * facet was read in.
   */
  const categoryOnly = useMemo(
    () => Object.keys(boardFilterBody({ ...filterState, category: "", inclUncat: false })).length === 0,
    [filterState],
  );
  /**
   * THE UNDO FOR A LIFTED PHRASE. The server reads "remote", "part time",
   * "entry level" in the search box as filters and names them in
   * intentFilters; the reader who meant the words as title text says so here,
   * and every request for THAT query is sent with noIntent:true. Keyed to the
   * query it was given for, so a new search starts lifting again on its own.
   * Not a filter (never in boardFilterBody, no chip): it changes how the
   * words are read, and the disclosure line is where it is shown and undone.
   */
  const [intentUndone, setIntentUndone] = useState<{ q: string; phrases: string[] } | null>(null);
  const noIntent = !!q.trim() && intentUndone?.q === q.trim();
  /**
   * THE EXACT PER-FIELD COUNTS THIS PAGE MAY PRINT. Under any other filter
   * the list reply's own facet (one entry, the active field) is all there is
   * and the counted probe fills the rest; in the field-only state the kept
   * unfiltered facet is the answer, and the reply's single entry is only the
   * fallback for a deep link whose facet has not arrived yet.
   *
   * A résumé-ranked browse is NOT a filter here, by decision: fit mode
   * narrows the LIST to scoreable rows (hasDescription, sent outside
   * boardFilterBody), never the board, and the rail's figures are board-wide
   * there as under every other state — the counted probe under a chip in fit
   * mode has always omitted that narrowing too. The server withholds the
   * list reply's facet on a described-only page (visibleCategories), so this
   * kept copy is what lets the rail keep its numbers instead of going blank.
   */
  const exactCats = categoryOnly ? (unfilteredCatsRef.current ?? data?.categories) : data?.categories;
  const healthAttempted = useRef<Set<string>>(new Set());
  const [healthFailed, setHealthFailed] = useState(false);
  // A READ STILL IN FLIGHT IS NOT AN EMPTY RECORD. The curve batch was measured
  // at 7-16s, and every token is `unknown` until its row lands. Without this
  // flag the third state's own copy ("we hold no closure record for this
  // employer") would print for fifteen seconds about employers whose record we
  // are in the middle of reading — trading one false statement for another,
  // quieter one. Surfaces that ASSERT the gap wait for this to clear; surfaces
  // that merely withhold praise do not have to.
  const [healthPending, setHealthPending] = useState(false);
  // THE OTHER HALF'S PLUMBING, ONE-FOR-ONE WITH THE CURVE'S: a per-token row
  // from get_company_growth, the dedupe ref, and the same two flags with the
  // same meaning. A growth read still in flight is not a board that did not
  // grow, and a failed one is our side. See growthVerdict.
  const growthAttempted = useRef<Set<string>>(new Set());
  const [growthByToken, setGrowthByToken] = useState<Record<string, GrowthRow>>({});
  const [growthFailed, setGrowthFailed] = useState(false);
  const [growthPending, setGrowthPending] = useState(false);
  // Apply-agent: the posting whose questions we're drafting (with its fetched JD
  // and whether the user already applied — the dedup guard), and which card is
  // currently loading its description.
  const [prepareJob, setPrepareJob] = useState<{ job: BoardJob; description: string | null; alreadyApplied: boolean } | null>(null);
  const [preparingId, setPreparingId] = useState<string | null>(null);
  // Report-a-posting: which card's reason menu is open, and which postings this
  // tab already reported (prevents repeat submissions, shows the thanks state).
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [reportedIds, setReportedIds] = useState<Set<string>>(new Set());
  // P0 layout state: the trust explainer folds away (the old four-paragraph
  // hero pushed the first job 2.5 screens down on mobile — the measured 76%
  // bounce), and on mobile the secondary filters live behind one button.
  const [aboutOpen, setAboutOpen] = useState(false);
  const [alertDialogOpen, setAlertDialogOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  // Dismissed postings: hidden on this device only (localStorage — works
  // signed-out). Nothing is deleted; a restore control brings them all back.
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("rb_dismissed_jobs") ?? "[]");
      return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : []);
    } catch { return new Set(); }
  });
  // Session continuity: postings you've opened dim on subsequent visits
  // (device-local), and the board remembers when you last looked so it can
  // mark what's new since then. Job searching is a daily ritual — the board
  // should visibly remember yesterday.
  const [viewedIds, setViewedIds] = useState<Set<string>>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("rb_viewed_jobs") ?? "[]");
      return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : []);
    } catch { return new Set(); }
  });
  /**
   * MY-JOBS VIEWS — the three narrowings every big board has (LinkedIn's My
   * Jobs, Indeed's Saved) and this one kept only inside the Account tracker.
   *
   * All three are PURELY LOCAL, and deliberately so: savedIds/appliedIds are
   * already in memory from the tracker read this page does on sign-in, and
   * viewedIds is this device's own rb_viewed_jobs snapshot. No new request, no
   * new stored field, nothing tracked that was not already tracked.
   *
   * That also bounds what they may honestly claim. They filter the rows
   * ALREADY LOADED, not the board — so "Saved" can show fewer postings than
   * the tracker holds, and the empty states below say that in words rather
   * than letting an empty page imply an empty tracker. Same rule the
   * Actively-hiring toggle's tooltip had to be corrected to follow.
   */
  const [savedOnly, setSavedOnly] = useState(false);
  const [hideViewed, setHideViewed] = useState(false);
  const [hideApplied, setHideApplied] = useState(false);
  const lastVisitRef = useRef<number | null>(null);
  useEffect(() => {
    try {
      const prev = Number(localStorage.getItem("rb_board_last_visit"));
      lastVisitRef.current = Number.isFinite(prev) && prev > 0 ? prev : null;
      localStorage.setItem("rb_board_last_visit", String(Date.now()));
    } catch { /* private mode — session-only */ }
  }, []);
  // True while a filter change refetches over an already-loaded list — the list
  // stays visible (locally filtered) instead of blanking behind a spinner.
  const [refreshing, setRefreshing] = useState(false);
  const jobsCount = useRef(0);
  // The q/location the visible list actually came from: while the typed values
  // differ (debounce window + roundtrip), the list filters locally so typing
  // feels instant. Never applied to settled server results — the server also
  // matches department, which a local title/company filter would wrongly hide.
  const servedQuery = useRef({ q: "", location: "" });
  // Per-application resume rewrite (uses the already-deployed generate-tailored-resume).
  const [tailoredOpen, setTailoredOpen] = useState(false);
  const [tailoredLoading, setTailoredLoading] = useState(false);
  const [tailoredContent, setTailoredContent] = useState<TailoredResumeContent | null>(null);
  // Per-application cover letter (uses the already-deployed generate-cover-letter).
  const [coverOpen, setCoverOpen] = useState(false);
  const [coverLoading, setCoverLoading] = useState(false);
  const [coverText, setCoverText] = useState<string | null>(null);
  // Likely interview questions for the role (generate-interview-coach, deployed).
  const [coachOpen, setCoachOpen] = useState(false);
  const [coachLoading, setCoachLoading] = useState(false);
  const [coachQuestions, setCoachQuestions] = useState<Array<{ category?: string; question: string; whyAsked?: string }> | null>(null);

  // Which postings are already in the user's application tracker. Read once
  // per account, not once per session object: the stored session and its
  // refresh are two objects for one person, and each used to read the tracker
  // (load-time round, 2026-12-24).
  const trackerUserId = session?.user?.id ?? null;
  useEffect(() => {
    if (!trackerUserId) return;
    appsTable()
      .select("job_id,status")
      .not("job_id", "is", null)
      .then(({ data }: { data: Array<{ job_id: string; status: string }> | null }) => {
        // Postings kept on this device while signed out are not written
        // here: DeviceSavesPrompt asks first (review M2).
        setSavedIds(new Set((data ?? []).map((r) => r.job_id)));
        setAppliedIds(new Set((data ?? []).filter((r) => r.status && r.status !== "saved").map((r) => r.job_id)));
      }, () => {});
  }, [trackerUserId]);

  // SIGNED OUT, THE BOARD'S SAVED MARKS FOLLOW THIS DEVICE'S LIST, including a
  // save or unsave made in another tab (review L4).
  useEffect(() => {
    if (trackerUserId) return;
    const sync = () => setSavedIds(new Set(readDeviceSavedJobs().map((j) => j.id)));
    sync();
    return subscribeDeviceSavedJobs(sync);
  }, [trackerUserId]);

  // THE SIGN-IN COMES BACK HERE (NB-3): to this page with its filters, and
  // the click that sent the reader away is done once they are signed in.
  const requireAuth = (action?: PendingBoardAction, copy?: { title: string; description: string }) => {
    if (action) stashBoardAction(action);
    toast(copy ?? {
      title: t("jobsPage.signInToSaveTitle", "Sign in to track jobs"),
      description: t("jobsPage.signInToSave", "Saved jobs and searches live in your free account."),
    });
    navigate(`/auth?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
  };

  // Save = a 'saved' row in the SAME application tracker Account already
  // shows. Best effort afterwards: pull the description so the tracker's
  // deterministic fit check is one click instead of a paste.
  const saveJob = async (job: BoardJob) => {
    if (!session) {
      if (savedIds.has(job.id)) return;
      addDeviceSavedJob({ id: job.id, company: job.company, title: job.title, applyUrl: job.applyUrl, location: job.location });
      setSavedIds((prev) => new Set(prev).add(job.id));
      toast({
        title: t("jobsPage.jobSavedDevice", "Saved on this device"),
        description: t("jobsPage.jobSavedDeviceDesc", "Sign in any time to keep it in your application tracker."),
      });
      return;
    }
    if (savedIds.has(job.id)) return;
    setSavedIds((prev) => new Set(prev).add(job.id));
    // Attach the latest scan as the working resume version — keeps "sent
    // version" and outcome analytics coherent when this row gets applied.
    let latestScan: { id: string; ats_score: number | null; resume_text: string | null } | null = null;
    try {
      const { data: scans } = await (supabase as unknown as { from: (t: string) => any })
        .from("user_scans")
        .select("id, ats_score, resume_text")
        .order("created_at", { ascending: false })
        .limit(1);
      latestScan = scans?.[0] ?? null;
    } catch { /* fine without */ }
    const { error: err } = await appsTable().insert({
      user_id: session.user.id,
      company: job.company,
      role: job.title,
      status: "saved",
      job_id: job.id,
      apply_url: job.applyUrl,
      location: job.location,
      scan_id: latestScan?.id ?? null,
      scan_score: latestScan?.ats_score ?? null,
    });
    if (err) {
      if (err.code !== "23505") {
        setSavedIds((prev) => { const n = new Set(prev); n.delete(job.id); return n; });
        toast({ title: t("jobsPage.saveFailed", "Couldn't save — try again.") });
      }
      return;
    }
    // One plain confirmation on every save. The 5th/12th-save toast sold the
    // retired Apply Agent's trial; applying now happens through people's own
    // AIs, so a save says only where the posting went.
    toast({ title: t("jobsPage.jobSaved", "Saved to your application tracker") });
    try {
      const { data: res } = await invokeBoard<{ description?: string }>({ action: "detail", id: job.id });
      const description = (res as { description?: string })?.description;
      if (!description) return;
      await appsTable().update({ job_posting: description.slice(0, 20000) }).eq("user_id", session.user.id).eq("job_id", job.id);
      // Auto fit-check: deterministic keyword coverage of the resume they'd
      // send — the tracker becomes a ranked queue, not just a list.
      //
      // THE RÉSUMÉ THE BOARD RANKED WITH (MATCH-11, the save path). This sent
      // the latest scan whatever the board was scoring against: a résumé
      // dropped on the board, or the one pinned for matching, gave the card
      // one fit and the tracker row another, for a different document. The
      // board's own choice (resolveFitResume: dropped, pinned, this session's
      // scan, then the latest scan) is what is scored; the latest scan is
      // only what it falls back to.
      let fitText: string | null = null;
      try { fitText = await resolveFitResume(); } catch { /* the latest scan below */ }
      fitText = fitText ?? latestScan?.resume_text ?? null;
      if (fitText) {
        const { data: fit } = await supabase.functions.invoke("application-fit", {
          body: { jobPosting: description, resumeText: fitText, jobId: job.id },
        });
        if ((fit as { success?: boolean })?.success) {
          const { pct, missing } = (fit as { data: { pct: number | null; missing: string[] } }).data;
          await appsTable().update({ fit_pct: pct, fit_missing: missing }).eq("user_id", session.user.id).eq("job_id", job.id);
        }
      }
    } catch { /* enrichment is a bonus — the save already landed */ }
  };

  // A SAVED POSTING'S BOOKMARK OPENS THE TRACKER (S14X-173). Its title says
  // "In your application tracker — click to open it"; the click went to
  // saveJob, which returns at once for a saved id, so nothing happened.
  // #pipeline is the section Account renders the tracker in.
  const saveOrOpenTracker = (job: BoardJob) => {
    if (savedIds.has(job.id)) {
      // Signed out, the bookmark is a toggle: the save lives on this device
      // and taking it back is one more click (review L4).
      if (!session) {
        removeDeviceSavedJob(job.id);
        setSavedIds((prev) => { const n = new Set(prev); n.delete(job.id); return n; });
        return;
      }
      navigate("/account#pipeline");
      return;
    }
    void saveJob(job);
  };

  // The tracker fills itself on Apply clicks (below) but did so silently —
  // surface it when the user comes back from the company's site, so they know
  // the row exists and can fix it if they didn't actually submit.
  const appliedNotice = useRef<{ jobId: string; company: string; role: string; ts: number; write: Promise<AppliedWrite> } | null>(null);
  /**
   * "I DIDN'T APPLY": THE ROW GOES BACK TO WHAT IT WAS BEFORE THE CLICK. A row
   * the click created is removed; a saved one is saved again with the date it
   * had. Only a row still marked applied is touched, and an undo that changed
   * no row says so instead of clearing the mark.
   */
  const undoApplied = async (jobId: string, undo: AppliedUndo) => {
    let changed = false;
    try {
      const table = "appliedAt" in undo ? appsTable().update({ status: "saved", applied_at: undo.appliedAt }) : appsTable().delete();
      const { data, error: undoErr } = await table.eq("user_id", undo.userId).eq("job_id", jobId).eq("status", "applied").select("id");
      changed = !undoErr && Array.isArray(data) && data.length > 0;
    } catch { /* said below */ }
    if (!changed) {
      toast({ title: t("boardUi.applyUndoFailed", "Couldn't undo that. Check this job's status in your account."), variant: "destructive" });
      return;
    }
    const without = (prev: Set<string>) => { const n = new Set(prev); n.delete(jobId); return n; };
    setAppliedIds(without);
    if (undo.created) setSavedIds(without);
    toast({ title: t("boardUi.applyUndone", "Undone. Your tracker is as it was before.") });
  };
  useEffect(() => {
    const onVisible = async () => {
      const n = appliedNotice.current;
      if (document.visibilityState !== "visible" || !n) return;
      if (Date.now() - n.ts > 45 * 60_000) { appliedNotice.current = null; return; }
      appliedNotice.current = null;
      // What the click wrote decides what is said: nothing was marked when the
      // write failed, and there is an undo only for a row this click changed.
      const { ok, undo } = await n.write;
      if (!ok) return;
      toast({
        ...(undo ? { duration: 15_000, action: { label: t("boardUi.applyUndo", "I didn't apply"), onClick: () => { void undoApplied(n.jobId, undo); } } } : {}),
        title: t("jobsPage.appliedMarkedTitle", "Marked as applied in your tracker"),
        description: t("jobsPage.appliedMarkedBody", "{{role}} at {{company}} — if you didn't submit, change its status in your account.", { role: n.role, company: n.company }),
      });
    };
    const listen = () => { void onVisible(); };
    document.addEventListener("visibilitychange", listen);
    return () => document.removeEventListener("visibilitychange", listen);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t]);

  // Signed-in Apply clicks promote the row to 'applied' (never downgrading
  // a richer status) — the tracker fills itself.
  const promoteApplied = async (job: BoardJob) => {
    if (!session) return;
    // A second click on the same posting changes nothing, so the undo of the
    // first one is still the one to offer.
    const earlier = appliedNotice.current?.jobId === job.id ? appliedNotice.current.write : null;
    const write = writeApplied(job, session.user.id).then(async (w) => {
      const first = !w.undo && earlier ? await earlier : null;
      return first?.ok ? first : w;
    });
    appliedNotice.current = { jobId: job.id, company: job.company, role: job.title, ts: Date.now(), write };
    await write;
  };
  const writeApplied = async (job: BoardJob, userId: string): Promise<AppliedWrite> => {
    // THE DAY THE READER CLICKED, ON THEIR OWN CALENDAR (S10-159). The update
    // wrote the UTC day and the insert took the database's current_date (UTC
    // too), so an evening click in the Americas was dated tomorrow.
    const appliedOn = localCalendarDay();
    // THE CARD KNOWS AT ONCE (S10-156). appliedIds was filled at mount and
    // never again, so the Applied mark and "Hide applied" ignored the click
    // until the page was reloaded. Only after the write landed.
    const markApplied = () => setAppliedIds((prev) => (prev.has(job.id) ? prev : new Set(prev).add(job.id)));
    // A saved row becomes applied. Null when no saved row was there to change.
    const promoteSaved = async (): Promise<AppliedWrite | null> => {
      // The date the saved row carries, read first: the undo puts it back.
      // A failed read costs the undo, never the marking.
      let before: { applied_at?: string | null } | null = null;
      try {
        const { data } = await appsTable().select("applied_at").eq("user_id", userId).eq("job_id", job.id).eq("status", "saved").maybeSingle();
        before = data;
      } catch { /* no undo */ }
      const { data: changed, error } = await appsTable().update({ status: "applied", applied_at: appliedOn })
        .eq("user_id", userId).eq("job_id", job.id).eq("status", "saved").select("id");
      if (error) return { ok: false, undo: null };
      if (!changed?.length) return null;
      return { ok: true, undo: before?.applied_at ? { created: false, userId, appliedAt: before.applied_at } : null };
    };
    // A new row, already applied. Null when the posting is in the tracker.
    const addApplied = async (): Promise<AppliedWrite | null> => {
      const { error } = await appsTable().insert({
        user_id: userId,
        company: job.company,
        role: job.title,
        status: "applied",
        applied_at: appliedOn,
        job_id: job.id,
        apply_url: job.applyUrl,
        location: job.location,
      });
      if (error) return (error as { code?: string }).code === "23505" ? null : { ok: false, undo: null };
      return { ok: true, undo: { created: true, userId } };
    };
    try {
      // savedIds is what this tab last knew. A posting saved in another tab was
      // refused as a duplicate and stayed "Saved" after the person applied, and
      // one already interviewing, or removed, was announced as marked with
      // nothing written (2026-12-21). So each way tries the other before
      // deciding, and a row that is further along is left as it is.
      const known = savedIds.has(job.id);
      if (!known) setSavedIds((prev) => new Set(prev).add(job.id));
      const wrote = known ? (await promoteSaved()) ?? (await addApplied()) : (await addApplied()) ?? (await promoteSaved());
      if (!wrote || wrote.ok) markApplied();
      return wrote ?? { ok: false, undo: null };
    } catch { /* the tracker is a convenience: a failed write never blocks the click */ }
    return { ok: false, undo: null };
  };

  // `alert` = the caller promised the user an email ("Alert me when this
  // exists"). A plain save stays email-silent — clicking Save is not consent
  // to be mailed; clicking an alert CTA is, and it gets the daily cadence.
  const saveCurrentSearch = async (alert = false) => {
    // NO ACCOUNT NEEDED (growth round 4): a signed-out Save search or
    // "Alert me" opens the email alert for this search, the same no-account
    // JobAlertSignup the foot of the page carries.
    if (!session) { setAlertDialogOpen(true); return; }
    // Every active filter must ride along: a saved search is a promise to mail
    // THIS query. country and the freshness window were dropped, so a US-only
    // zero-result "Alert me when this exists" saved an all-countries search
    // and mailed postings the user's screen excluded (bug sweep 2026-07-26).
    const params = {
      q: q || undefined,
      category: category || undefined,
      includeUncategorised: category && inclUncat ? true : undefined,
      experience: experience || undefined,
      location: location || undefined,
      // ONE definition of Remote — see the note at the other call site. Sending
      // remote:true alongside workMode ANDed a strict subset onto the user's own
      // choice and dropped matches (7.6% on {workMode:remote,country:GB}).
      remote: (remoteOnly && !workMode) || undefined,
      workMode: workMode || undefined,
      employmentType: employmentType || undefined,
      // THE BOARDS ON SCREEN, ALL OF THEM (RC-S12-021). `company` stays one
      // token, never a comma-joined pair the board would read as one
      // employer; `companies` is every board the screen covers: an employer
      // page's pool, or the employers a multi-employer search names.
      // send-search-digest and the board read it first (companiesOf), so the
      // mail covers what the screen showed. Saved as one token only, a
      // pooled page mailed one of its boards.
      company: companyTokens.length === 1 ? companyTokens[0] : undefined,
      companies: landerScope ?? (companyTokens.length > 1 ? companyTokens : undefined),
      country: country || undefined,
      salaryFloor: salaryFloor || undefined,
      maxAgeDays: Number(freshness) || undefined,
      // The seven that were named in the "left out" toast instead of saved.
      // The digest forwards them since the parity change, so a saved search
      // finally mails THIS query — band, basis, years, department, vendor and
      // all. Only multi-employer and Actively hiring remain genuinely
      // un-mailable (no server predicate), and they stay named below.
      salaryCeiling: salaryCeiling || undefined,
      payBasis: payBasis || undefined,
      hasStatedPay: statedPayOnly || undefined,
      includeUnstatedPay: includeUnstatedPay || undefined,
      // || not ??: this control's rest state is 0 ("0 = off"), and filters.ts
      // refuses 0 outright (1..20) — saving it stamped a phantom "≤0 yrs" into
      // every saved search's name and a standing ignoredFilters warning into
      // every digest run (review finding, caught before shipping).
      maxYears: maxYears || undefined,
      department: department || undefined,
      vendor: vendor || undefined,
      // The agency opt-out joins the save the day it exists, or the digest
      // mails agency postings a screen that hid them — the country/freshness
      // drop of 2026-07-26 in new clothes.
      excludeAgencies: hideAgencies || undefined,
    };
    // The bands by name, every one (NB-4): "2 levels" named entry+mid and
    // senior+expert alike, so the second save collided with the first.
    const bands = experience.split(",").filter(Boolean);
    let name = searchName(
      params,
      category ? t(`jobsPage.categories.${category}`, category) : undefined,
      bands.length ? bands.map((b) => t(`jobsPage.experience.${b}`, b)).join("/") : undefined,
    );
    // The page's language is what the digest is written in (S13-102); a
    // database with no such column yet takes the write without it.
    const insertAs = async (as: string) => {
      let { error: e } = await writeWithDigestLocale(i18n.language, (lang) => searchesTable().insert({
        user_id: session.user.id, name: as, params, ...lang,
        ...(alert ? { digest_opt_in: true, digest_cadence: "daily" } : {}),
      }));
      // Deploy-skew guard (same as watchCompany): a missing cadence column must
      // not fail the save — fall back to opt-in without it.
      if (e && alert && /digest_cadence/.test(e.message ?? "")) {
        ({ error: e } = await writeWithDigestLocale(i18n.language, (lang) => searchesTable().insert({
          user_id: session.user.id, name: as, params, digest_opt_in: true, ...lang,
        })));
      }
      return e;
    };
    let err = await insertAs(name);
    // A NAME IS NOT A SEARCH (NB-4). The table is unique on (user, name), and
    // a name can be shared by two searches that differ (a rounded figure, an
    // older bundle's name). On a collision the saved row's own filters are
    // read: the same search is the one on screen; a different one is not, so
    // this search is saved beside it under a numbered name and the other
    // row is left as it was. A row that cannot be read keeps the old answer.
    //
    // AND A NUMBERED ROW IS READ BEFORE IT IS WRITTEN PAST (BOARD-05). The
    // numbered names were tried by inserting: saved once as "name (2)", the
    // same search collided there, went on to "name (3)" and landed, a second
    // row of one search; and when every numbered name was taken the alert
    // below was switched on for the base-name row, which is the OTHER search.
    // Each numbered row's filters are read first: the one that holds this
    // search is this search's row (no insert; an alert goes to it), another
    // search's row is left as it was, and a free name takes the insert. When
    // no row holds this search and none could be added, nothing is alerted.
    if (err && err.code === "23505") {
      const heldAt = async (as: string): Promise<unknown> => {
        try {
          const { data: row } = await searchesTable().select("params").eq("user_id", session.user.id).eq("name", as).maybeSingle();
          return (row as { params?: unknown } | null)?.params;
        } catch { return undefined; /* unreadable: the old answer stands */ }
      };
      const isObject = (v: unknown): v is Parameters<typeof searchToQuery>[0] => !!v && typeof v === "object";
      const thisSearch = searchToQuery(params);
      const held = await heldAt(name);
      if (isObject(held) && searchToQuery(held) !== thisSearch) {
        let placed = false;
        // While the collision stands and no row is this search's: a free
        // name ends it (err cleared), and so does any other failure (break).
        for (let n = 2; n <= 9 && err?.code === "23505" && !placed; n++) {
          const numbered = `${name} (${n})`;
          const row = await heldAt(numbered);
          if (isObject(row)) {
            // This search, saved earlier under this number: its row, no new one.
            if (searchToQuery(row) === thisSearch) { name = numbered; placed = true; }
            continue;
          }
          err = await insertAs(numbered);
          if (!err) { name = numbered; placed = true; }
          else if (err.code !== "23505") break; // a real failure, said as one below
        }
        if (!placed && err?.code === "23505") {
          // Every name is another search's: this one is not saved, and no
          // other row is told it is.
          toast({ title: t("jobsPage.saveFailed", "Couldn't save — try again.") });
          return;
        }
      }
    }
    // AN ALERT ON A SEARCH ALREADY SAVED TURNS THE ALERT ON (sweep S11-037).
    // The name is a pure function of the filters and the table is unique on
    // (user, name), so an alert asked for on a search saved earlier without
    // one collides here. The person just asked to be emailed: the saved row
    // gets the digest, at the cadence an alert promises. A plain Save on the
    // same collision changes nothing.
    if (err && err.code === "23505" && alert) {
      let { error: upErr } = await writeWithDigestLocale(i18n.language, (lang) => searchesTable()
        .update({ digest_opt_in: true, digest_cadence: "daily", ...lang })
        .eq("user_id", session.user.id).eq("name", name));
      if (upErr && /digest_cadence/.test(upErr.message ?? "")) {
        ({ error: upErr } = await writeWithDigestLocale(i18n.language, (lang) => searchesTable()
          .update({ digest_opt_in: true, ...lang })
          .eq("user_id", session.user.id).eq("name", name)));
      }
      toast(upErr
        ? { title: t("jobsPage.saveFailed", "Couldn't save — try again.") }
        : { title: t("jobsPage.searchAlertsOn", "Alerts turned on") });
      return;
    }
    if (err && err.code === "23505") {
      toast({ title: t("jobsPage.searchExists", "You already saved this search.") });
      return;
    }
    if (err) {
      toast({ title: t("jobsPage.saveFailed", "Couldn't save — try again.") });
      return;
    }
    // WAS seven filters longer, then one. salaryCeiling, payBasis,
    // hasStatedPay, includeUnstatedPay, maxYears, department and vendor are
    // SAVED and the digest forwards them, and so are the employers, as
    // `companies` (RC-S12-021) — naming a filter as un-mailable while mailing
    // it would be the same drift this toast exists to prevent, inverted. Only
    // Actively hiring (browser-side, no server predicate) remains, below; the
    // list stays for the next filter the digest cannot read.
    const unsavedFilters = [] as string[];
    // ACTIVELY HIRING CANNOT RIDE ALONG, SO IT IS NAMED INSTEAD OF SAVED.
    // It filters the fetched page in the browser (jobs.filter on the fill
    // record); the board has no such predicate, so the nightly runner cannot
    // reproduce it. Putting it in params would save a parameter nothing
    // honours — the same shape as the country/freshness drop this function's
    // comment already records, just one layer further on. Naming it is the
    // only honest option available without a server-side predicate.
    toast({
      title: t("jobsPage.searchSaved", "Search saved"),
      description: [
        // Only the alert button turns the email on, so only it says so.
        alert ? t("boardUi.savedAlertOn", "The email alert is on: we'll email you when new postings match.") : "",
        t("jobsPage.searchSavedDesc", "Your account shows how many new postings match since your last look."),
        activelyHiringOnly ? t("jobsPage.savedWithoutHiringFilter3", "The “Actively hiring” filter — employers we have watched take roles down and leave them down, or whose board served at least {{minNet}} more roles ({{minRate}}%+) than {{gdays}} days earlier, counted from our own daily observation; not a count of hires and not a headcount — is applied in your browser, not on the board, so this saved search does not include it.", { minNet: GROWTH_MIN_NET_ADD, minRate: Math.round(GROWTH_MIN_RATE * 100), gdays: GROWTH_WINDOW_DAYS }) : "",
        // THE FILTERS THE NIGHTLY RUNNER CANNOT REPRODUCE, NAMED RATHER THAN
        // SAVED. send-search-digest builds its board call from a hand-listed
        // set of params; anything outside that list is stored and ignored, and
        // a saved search that quietly drops half its filters mails postings the
        // screen it was saved from excluded. Measured against the deployed
        // function's own body, which forwards exactly q, category, location,
        // remote, workMode, companies, experience, country, salaryFloor and
        // maxAgeDays.
        unsavedFilters.length
          ? t("jobsPage.savedWithoutFilters", "These are applied on the board but not in the email yet, so the alert leaves them out: {{filters}}.", { filters: unsavedFilters.join(", ") })
          : "",
      ].filter(Boolean).join(" "),
    });
  };

  // Company facet arrives once and is cached — refetches skip it (it can be
  // hundreds of KB at full catalog size) and splice the cache back in.
  const companiesCache = useRef<BoardResponse["companies"]>([]);

  // Ask the server only for what the head cannot answer, and only once the
  // reader has typed enough to mean something. 180ms is below the pause
  // between keystrokes for a name being typed deliberately.
  useEffect(() => {
    const term = (companyQuery ?? "").trim();
    if (term.length < 2) { setCompanySuggest([]); return; }
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const { data } = await invokeBoard<unknown>({ action: "company-suggest", q: term }, { retry: false });
        const rows = ((data as { companies?: Array<{ token: string; name: string; open?: number }> } | null)?.companies) ?? [];
        if (cancelled) return;
        for (const c of rows) if (c.token && c.name) companyNames.current[c.token] = c.name;
        setCompanySuggest(rows);
      } catch { /* the head still answers — a failed suggest must not clear it */ }
    }, 180);
    return () => { cancelled = true; clearTimeout(t); };
  }, [companyQuery]);


  // One quiet retry for board calls: a refresh slice hitting the function's
  // resource ceiling can bounce a single request off the worker pool.
  //
  // EXCEPT A BUDGET REFUSAL, which is never retried and never repeated. The
  // board's per-connection allowance resets at 00:00 UTC; a retry 1.2s later is
  // a second refused request and nothing else. Once one lands, every counted
  // call short-circuits here (no request at all) until the reset, and the page
  // says why instead of looking broken. (A missing board pass is the one
  // refusal a retry can lift; invokeJobBoard does that once, before this sees it.)
  //
  // EVERY CALL THROUGH HERE IS A BACKGROUND ONE to the page-wide store
  // (S10-164): a description, a live check, a count, a suggestion. Its "pass"
  // refusal is that call's own failure and is shown where the call is shown;
  // only the list itself (fetchJobs) may pause the whole board for a pass.
  // An allowance refusal is recorded whoever meets it.
  const invokeBoard = async <T,>(
    body: Record<string, unknown>,
    { retry = true }: { retry?: boolean } = {},
  ): Promise<{ data: T | null; error: { message?: string } | null }> => {
    if (boardBudgetRefusal()) return { data: null, error: { message: BOARD_BUDGET_ERROR } };
    const first = await invokeJobBoard({ body });
    if (!first.error && first.data != null) return first as { data: T; error: null };
    const refusedFirst = await readBoardBudgetRefusal(first.error);
    if (refusedFirst) { markBoardBudgetRefused(refusedFirst, { background: true }); return first as { data: T | null; error: { message?: string } | null }; }
    if (!retry) return first as { data: T | null; error: { message?: string } | null };
    await new Promise((r) => setTimeout(r, 1200));
    if (boardBudgetRefusal()) return { data: null, error: { message: BOARD_BUDGET_ERROR } };
    const second = await invokeJobBoard({ body }) as { data: T | null; error: { message?: string } | null };
    const refusedSecond = await readBoardBudgetRefusal(second.error);
    if (refusedSecond) markBoardBudgetRefused(refusedSecond, { background: true });
    return second;
  };

  // The keyset successor from the last page served. Offset paging over a board
  // inserting ~70k rows/day duplicated and skipped rows on "Load more"
  // (measured 2026-08-18: 4 of 8 transitions overlapped, worst 9/60 duplicated
  // + 9 hidden). Sent only when continuing a list (offset > 0); a fresh load
  // starts from the top and takes a fresh cursor from its own response.
  const nextCursorRef = useRef<BoardCursor | null>(null);

  // Refetch whenever the filter set changes. Debounced so dragging a salary
  // slider does not fire eighteen counts per pixel, and sequence-guarded so a
  // slow response for last filter set cannot paint over the current one.
  useEffect(() => {
    // DERIVED, not re-listed. This was a hand-written disjunction of eleven
    // filters, which is a list that goes stale the first time a twelfth is
    // added — and then the effect asks a board-wide question underneath a
    // narrowed page, which is the exact defect this whole file guards.
    //
    // AND THE FIELD ITSELF DOES NOT COUNT. This read the full body, so a
    // click on an industry chip — the one filter the per-field facet already
    // answers — fired eighteen counted queries under a four-second deadline
    // to replace an exact 138,308 with a capped "10,000+" beside the chip
    // just clicked. With only the field bound, the kept unfiltered facet is
    // the answer and no probe is sent (controls guard F1).
    const activeFilters = !categoryOnly;
    // The bump retires a probe still in flight: clearing "nurse" before its
    // probe answered let that reply pass the seq check and paint the nurse
    // counts over the unfiltered board's chips.
    if (!activeFilters) { ++catFacetSeq.current; setFilteredCats(null); setFacetWithheld(false); return; } // unfiltered: the cached board-wide facet is correct
    const seq = ++catFacetSeq.current;
    const timer = setTimeout(async () => {
      try {
        const { data: res } = await invokeBoard<unknown>({
          action: "list", facetCounts: true,
          ...boardFilterBody(filterState),
          // The facet answers "how many in each field", so it must not be
          // pre-narrowed to one field.
          category: undefined, includeUncategorised: undefined,
          // The same words the list searched: an undone lift counts them as text too.
          noIntent: noIntent || undefined,
        }, { retry: false });
        if (seq !== catFacetSeq.current) return; // a newer filter set superseded this
        const c = (res as { categories?: Record<string, number> } | null)?.categories;
        setFilteredCats(c && Object.keys(c).length ? c : null);
        setFacetWithheld((res as { facetSource?: string } | null)?.facetSource === "withheld");
      } catch { /* counts are an enhancement — the dropdown works without them */ }
    }, 400);
    return () => clearTimeout(timer);
  }, [q, filterState, categoryOnly, noIntent]);

  /**
   * A fit-ranked BROWSE is the one case where the rows on screen were chosen
   * by recency rather than by anything to do with the reader — and the newest
   * rows are precisely the ones whose descriptions the sweep has not reached,
   * so they cannot be scored at all. Ask the server for rows that CAN be.
   *
   * ONLY on the no-query browse. `hasDescription` is bound by no search RPC,
   * so sending it routes the request through buildQuery — on a query that
   * would throw away the relevance ranking, which is a real loss for no gain
   * (a role query already runs 85-95% scoreable).
   *
   * Safe against an older deployed function: an unknown key is not applied and
   * is not even named in ignoredFilters (normalizeFilters only reports keys it
   * knows and rejects), so the request behaves exactly as it does today and
   * the ordering note below still states what is true rather than claiming a
   * ranking that did not happen.
   */
  const fitBrowseNeedsDescriptions = fitRanking && !q.trim() && !company && !landerCompany;

  /**
   * THE DISCOVERY ORDER IS DERIVED, NEVER JUST REQUESTED.
   *
   * DERIVED because the server cannot serve this order beside a text query: with
   * `q` present the ranked path selects rows by relevance and no date order is
   * applied to them at all, so a page asking for "discovered" with a query would
   * print a claim about an order that did not happen. That is the defect class
   * this build is fixing, so the state that produces the claim is computed from
   * the same conditions the request body is, and the two cannot disagree.
   *
   * Fit ranking is excluded for the same reason: it re-sorts the page in the
   * browser, so its own caption is the true one.
   *
   * `q.trim()`, and every other reader of "is there a query" on this ordering
   * path uses the same test — the request body, the select's option, the
   * undated-tail disclosure and the claim chain's relevance arm. A query of
   * nothing but spaces is not sent as a query (boardFilterBody drops it), so a
   * state keyed on the raw string would print one order's claim over another
   * order's rows: one state, two orders, which is the defect class rather than an
   * edge case.
   */
  const discoveredView = sortMode === "discovered" && !q.trim() && !fitRanking;

  const fetchJobs = useCallback(
    async (offset: number) => {
      const seq = ++reqSeq.current;
      // A new result set is a new context: the user's "I closed the pane"
      // intent applied to the list they were looking at, not this one.
      if (offset === 0) userClosed.current = false;
      // A filter change over an already-loaded list refreshes in place (the
      // visible list locally filters meanwhile); only a true first load or
      // recovery-from-error blanks to the spinner.
      offset === 0 ? (jobsCount.current > 0 ? setRefreshing(true) : setLoading(true)) : setLoadingMore(true);
      setError(false);
      setLoadMoreError(false);
      if (offset === 0) setLoadMoreTooDeep(false);
      try {
        const body = {
          action: "list",
          // EVERY filter, from the one derivation. The eighteen hand-written
          // lines this replaces are where the client's filter defects came
          // from: four bodies, four chances for one of them to be missing the
          // filter the visitor can see on screen.
          ...boardFilterBody(filterState),
          // NOT part of boardFilterBody: this is a requirement of the fit MODE,
          // not a filter the visitor chose, and activeBoardFilterKeys derives
          // "is this board filtered" from that body — counting it there would
          // put a chip on screen the reader never set and cannot clear.
          hasDescription: fitBrowseNeedsDescriptions || undefined,
          // The reader undid the board's reading of their words as filters
          // (the Undo beside intentFilters): every word is search text (L8-06).
          noIntent: noIntent || undefined,
          // Searches default to relevance ranking; the toggle bypasses it.
          // THE ORDER ON SCREEN IS THE ORDER IN THE BODY, and for the most
          // common request on this board it was not.
          //
          // This sent a sort ONLY when there was a query. With no query it sent
          // nothing, and the server's no-sort fallback is effective_posted =
          // coalesce(posted_at, first_seen) — so every posting the employer never
          // dated took OUR crawl stamp and led the page, under a control reading
          // "Newest first" and a caption promising dated postings first.
          // MEASURED live on this exact body, {"action":"list","limit":60}:
          // 59 of 60 page-one rows had no employer date (0 of 60 with
          // sort:"newest"), and with a company filter the page served an undated
          // row above four dated ones while printing "company-stated dates
          // before undated" in nine languages.
          //
          // Relevance is the ONLY order that sends no key: it is the server's
          // ranked path, which has no date ordering to name. Every other branch
          // names the order the reader can see.
          //
          // FIT RANKING ASKS FOR NO ORDER, BECAUSE ASKING NARROWS THE POOL IT
          // SCORES. A fit browse re-sorts the page in the browser and its caption
          // (`jobsPage.orderFit`) makes no claim about dates, so it has nothing to
          // gain from a date key — and something to lose: `discoveredView`
          // requires `!fitRanking`, so a fit browse would fall through to
          // "newest", and posted_at NULLS LAST puts the ~5,000 undated postings
          // past offset 740,000. They would leave the candidate pool the scorer
          // ever sees, with nothing on screen saying the pool had narrowed (the
          // undated-tail disclosure is suppressed under fitRanking, precisely
          // because that page's order is not this one). No key means the server's
          // effective_posted order, which is the wider pool and the behaviour the
          // fit page has always had.
          sort: sortMode === "salary" ? "salary"
            : discoveredView ? "discovered"
            : fitRanking ? undefined
            : q.trim() && !searchNewestFirst ? undefined
            : "newest",
          limit: PAGE,
          offset,
          cursor: offset > 0 ? nextCursorRef.current ?? undefined : undefined,
          includeFacets: companiesCache.current.length === 0,
        };
        // Everything in the body EXCEPT where we are in it. Two requests with
        // the same signature describe the same result set, so their rows may be
        // concatenated; two with different signatures may not, at any offset.
        const sig = JSON.stringify({ ...body, offset: 0, cursor: undefined, includeFacets: undefined });
        // A standing budget refusal: no request at all until the reset.
        if (boardBudgetRefusal()) throw new Error(BOARD_BUDGET_ERROR);
        let { data: res, error: err } = await invokeJobBoard({ body });
        if (err || !res?.jobs) {
          // A budget refusal is never retried: it cannot clear before 00:00 UTC.
          const refused = await readBoardBudgetRefusal(err);
          if (refused) { markBoardBudgetRefused(refused); throw new Error(BOARD_BUDGET_ERROR); }
          // PAST THE DEPTH THE BOARD SERVES, NOTHING IS RETRIED (BOARD-02). A
          // list not paged by its cursor (newest first, a search, the pay
          // order) is refused past the offset ceiling with 400
          // offset_too_deep. It was retried here, failed again, and offered
          // "Try again" under the list for ever. The rows stay; the button
          // goes; the page says what does reach the rest.
          if (offset > 0 && await isOffsetTooDeep(err)) {
            if (seq === reqSeq.current) setLoadMoreTooDeep(true);
            return;
          }
          // One quiet retry: a refresh slice hitting the function's resource
          // ceiling can bounce a single request; the next instance serves fine.
          await new Promise((r) => setTimeout(r, 1200));
          if (seq !== reqSeq.current) return;
          ({ data: res, error: err } = await invokeJobBoard({ body }));
          const refusedAgain = await readBoardBudgetRefusal(err);
          if (refusedAgain) { markBoardBudgetRefused(refusedAgain); throw new Error(BOARD_BUDGET_ERROR); }
        }
        if (seq !== reqSeq.current) return; // a newer filter superseded this request — abandon quietly
        if (err || !res?.jobs) throw new Error(err?.message ?? "no jobs field");
        const br = res as BoardResponse;
        // Every page carries its own successor (or null on paths that still
        // page by offset — the fallback body sends offset regardless).
        nextCursorRef.current = br.nextCursor ?? null;
        if (br.companies?.length) companiesCache.current = br.companies;
        else br.companies = companiesCache.current;
        for (const c of br.companies ?? []) if (c.token && c.name) companyNames.current[c.token] = c.name;
        // The rows name their own employers, which covers a selected company
        // that sits outside the served head.
        for (const j of br.jobs ?? []) {
          const tk = (j as { token?: string }).token, nm = (j as { company?: string }).company;
          if (tk && nm) companyNames.current[tk] = nm;
        }
        servedQuery.current = { q, location };
        br.jobs = br.jobs.map((row, i) => ({
          ...normalizeRow(row),
          searchId: br.searchId,
          rank: offset + i + 1,
          listOffset: offset,
        }));
        // A page-0 response DEFINES the current list; a later page may only
        // extend one built from the same filters. Appending a mismatch is what
        // permanently mixed two filter sets — so it is still refused.
        //
        // BUT A SILENT `return` HERE WAS ITS OWN DEAD END. A filter change
        // deliberately keeps the old list AND an enabled "Load more" on screen
        // while the replacement loads. A click inside that window supersedes
        // the page-0 request (reqSeq N+1 beats N, so the page-0 response is
        // dropped as stale) and is then itself dropped here for describing
        // different filters. Net effect: the visible list has no pending
        // request for the filters it is under, no response can ever set
        // listSig again, and every further click lands on this same line. The
        // button is dead until the reader changes a filter — the one repair
        // nobody would think to try, because nothing on screen said anything
        // happened.
        //
        // The refusal now REPLACES what it discarded: ask for page 0 of the
        // filters actually on screen. The finally block below clears
        // loadingMore, and the fetch effect (listResync is one of its deps)
        // flags the list as out of date and re-requests it.
        if (offset > 0 && listSig.current !== sig) {
          setListResync((n) => n + 1);
          return;
        }
        listSig.current = sig;
        // An unfiltered page-0 reply carries the whole board-wide facet; keep
        // it for the field-only state (see unfilteredCatsRef). Judged by the
        // body's own keys, the same test isUnfiltered applies server-side.
        // Written BEFORE the state update that schedules the render, so the
        // render that reads the ref sees the facet this reply carried.
        if (offset === 0 && Object.keys(boardFilterBody(filterState)).length === 0
          && br.categories && Object.keys(br.categories).length > 0) {
          unfilteredCatsRef.current = br.categories;
        }
        // The scope THIS reply's coverage figures have to survive, taken from
        // the body that was sent rather than from the filter state a later
        // render will read. Same write-before-setData rule as the facet above.
        coverageScopeRef.current = narrowingBodyKeys(body);
        setDataFilterSig(JSON.stringify(boardFilterBody(filterState)));
        setData(br);
        setJobs((prev) => (offset === 0 ? br.jobs : [...prev, ...br.jobs]));
      } catch (e) {
        if (seq !== reqSeq.current) return; // superseded request failed — not user-visible, don't log or flag
        // THE ALLOWANCE IS SPENT: say so, offer no retry. A first page shows
        // the notice in place of the list; a later page leaves the rows on
        // screen under the banner rather than an inline retry that cannot work.
        if (boardBudgetRefusal()) {
          if (offset === 0) { setErrorKind("budget"); setError(true); }
          return;
        }
        console.error("[Jobs] list failed:", e);
        // A query carrying SQL-ish metacharacters is bounced by the CDN WAF
        // BEFORE it reaches the function, and the reply is an HTML challenge
        // page the client can't parse (audit 2026-07-26). Blaming "the board"
        // sends the user to retry the same doomed query; naming the real cause
        // lets them fix it in one edit.
        // AN APOSTROPHE IS NOT AN ATTACK. This regex matched a bare ' so
        // "Kohl's", "St. Luke's", "Lowe's" and "Macy's" were classified as
        // hostile queries: the visitor was told their own search was the
        // problem, given no retry, and offered only a button that throws away
        // what they typed. Every one of those is a real employer on this board.
        //
        // The classification now needs a genuine SQL-ish SEQUENCE, not a
        // single punctuation mark that occurs in ordinary English possessives.
        // And even then it is only a HINT: a retry is always offered, because
        // the WAF is not the only reason a request fails and a dead end during
        // an ordinary outage is worse than a slightly wrong explanation.
        setErrorKind(/--|\/\*|\bunion\s+select\b|\bdrop\s+table\b|;\s*\w+\s+(select|insert|update|delete)\b/i.test(q) ? "query" : "load");
        // Scope the failure to the request that failed. A "Load more" that
        // fails must not delete the jobs already on screen — that is several
        // minutes of someone's scrolling destroyed by one flaky request, with
        // no way back. Only a first-page failure replaces the list.
        if (offset === 0) setError(true);
        else setLoadMoreError(true);
      } finally {
        if (seq === reqSeq.current) {
          setLoading(false);
          setLoadingMore(false);
          setRefreshing(false);
          // The page the drop asked for has settled (or failed honestly); the
          // new `jobs` re-runs the fit effect, which now proceeds.
          if (offset === 0) fitAwaitingPage.current = false;
        }
      }
    },
    [filterState, q, sortMode, searchNewestFirst, fitBrowseNeedsDescriptions, discoveredView, noIntent],
  );

  /**
   * THE RETRY A PAUSE FOR THE BROWSER CHECK OFFERS (S10-164). A "pass" refusal
   * stood until the page was reloaded, and reloading was the only advice. It
   * keeps its cause, so this is offered for it and for no other refusal: a
   * new check is asked for now (a person asked, so the cooldown does not
   * apply), then the refusal is lifted and the list is read again, for the
   * filters on screen by then. A check that fails again is refused again,
   * and the notice returns with this beside it.
   */
  const [boardPassRetrying, setBoardPassRetrying] = useState(false);
  const retryBoardPass = async () => {
    if (boardPassRetrying || budgetRefusal?.code !== "pass") return;
    setBoardPassRetrying(true);
    try { await requestFreshBoardPass(); } finally { setBoardPassRetrying(false); }
    if (!liftBoardPassRefusal()) return;
    // The first page itself was refused: the skeleton, not the generic error
    // card, while the read is on its way.
    if (error && errorKind === "budget") { setError(false); setLoading(true); }
    setListResync((n) => n + 1);
  };
  const boardPassRetry = budgetRefusal?.code === "pass" ? (
    <Button variant="outline" size="sm" className="gap-2 mb-4" data-board-pass-retry="" disabled={boardPassRetrying} onClick={() => { void retryBoardPass(); }}>
      {boardPassRetrying && <Loader2 className="w-4 h-4 animate-spin" />}
      {t("jobsPage.retry", "Try again")}
    </Button>
  ) : null;

  // THE SURVIVING HISTORY ENTRY CAN BE STALE. Opening the detail panel pushes
  // a ?job= entry; every filter change made while it is open is written by
  // the effect below with replaceState — onto THAT entry. Closing the panel
  // pops it, and the entry that becomes current still carries the filters as
  // they were before the panel opened, while the state (and the request body)
  // carry the new ones. Bumped by the popstate handler after a pushed panel
  // is popped, so the effect re-runs from state and rewrites the survivor.
  const [urlSyncTick, setUrlSyncTick] = useState(0);
  // Keep the URL shareable — filters in, defaults out. A category lander
  // (/jobs/field/engineering) keeps its crawlable URL while its category is
  // the only active filter; touching any other filter moves to query form.
  useEffect(() => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (location) p.set("location", location);
    // Gated exactly as boardFilterBody gates the body's `remote` key: under a
    // work mode the toggle sends nothing, so the address bar must not claim
    // it either.
    if (remoteOnly && !workMode) p.set("remote", "1");
    if (workMode) p.set("mode", workMode);
    if (company) p.set("company", company);
    if (category) p.set("category", category);
    // Gated on the sort too, matching the checkbox and the request body: the
    // server drops includeUncategorised under a salary sort, so a written
    // ?inclUncat=1 there would reopen a filter the board refuses.
    if (category && inclUncat && sortMode !== "salary") p.set("inclUncat", "1");
    // READ ON MOUNT, NEVER WRITTEN — the same defect the comment below records
    // for freshness and sort, on a third control. Explore links to
    // /jobs?activelyHiring=1 under the words "employers with a proven fill
    // record"; this effect rebuilt the query string without it, so the address
    // bar lost the promise before first paint and a reload or a shared link
    // served the whole board instead. The guarding test asserted only the READ
    // side, which is exactly how it survived.
    if (activelyHiringOnly) p.set("activelyHiring", "1");
    if (experience) p.set("experience", experience);
    if (country) p.set("country", country);
    if (salaryFloor) p.set("salaryFloor", String(salaryFloor));
    // WRITTEN AS WELL AS READ. Every filter added to this page that was read on
    // mount and never written back produced the same bug three times: the
    // control works, the address bar loses it, and a reload or a shared link
    // silently serves an unfiltered board under a chip that still says it is on.
    if (salaryCeiling) p.set("salaryCeiling", String(salaryCeiling));
    if (payBasis) p.set("payBasis", payBasis);
    if (statedPayOnly) p.set("statedPay", "1");
    if (includeUnstatedPay) p.set("inclUnstatedPay", "1");
    if (maxYears) p.set("maxYears", String(maxYears));
    if (department) p.set("department", department);
    if (vendor) p.set("vendor", vendor);
    if (employmentType) p.set("etype", employmentType);
    if (hideAgencies) p.set("noAgencies", "1");
    // The detail panel's ?job= deep link isn't filter state — preserve it, or
    // this rewrite clobbers a shared link on mount before the panel can open.
    const jobParam = new URLSearchParams(window.location.search).get("job");
    if (jobParam) p.set("job", jobParam);
    // Freshness and sort were never written, so "Today"/"This week" and a
    // salary-sorted board both silently reverted on reload and could not be
    // shared. Measured: freshness narrowed 3,940 -> 965 in-session and came back
    // 3,940 after reloading the app's OWN url; ?sort=salary survived 0 of 1
    // mounts, which also broke Explore's "Where the pay is" links.
    if (freshness) p.set("fresh", freshness);
    // ONE PREDICATE, the body's own: the salary sort, or newest-first under a
    // query. Newest-first was never written here — it lived only in
    // searchNewestFirst — so a reload or a shared link reverted to relevance
    // while the select had shown Newest. The same predicate gates both lander
    // forms below, so a lander cannot swallow a sort the way it once
    // swallowed activelyHiring.
    // q.trim(), like every other reader on this path: on the raw string a
    // whitespace-only query wrote ?sort=newest into a URL whose reload sends no
    // query at all, so the link reproduced a state the sender was not in.
    const sortParam = sortMode === "salary" ? "salary" : q.trim() && searchNewestFirst ? "newest" : "";
    if (sortParam) p.set("sort", sortParam);
    // The discovery order is written the same way, from the DERIVED view rather
    // than from the raw sortMode, so a shared link reproduces the order the
    // sender was actually looking at (sortMode alone can say "discovered" while
    // a query is present, and that page is relevance-ordered).
    else if (discoveredView) p.set("sort", "discovered");
    // `from` is only read into state at mount, so this rewrite stripped it and
    // took the Back-to-Explore affordance with it.
    const fromParam = new URLSearchParams(window.location.search).get("from");
    if (fromParam) p.set("from", fromParam);
    // `back` is the same shape of parameter as `from` and dies the same way:
    // read once at mount, never filter state, and deleted by this rewrite
    // unless it is re-added BY NAME — on both the query form here and the
    // lander form below. It carries the slice Explore built, so losing it
    // silently downgrades "back to the panel you left" to "back to a cold
    // grid" on reload and on every shared link.
    const backParam = new URLSearchParams(window.location.search).get("back");
    if (backParam) p.set("back", backParam);
    // A FILTERED COMPANY PAGE STAYS ON ITS PAGE (S14X-014). The query form
    // carried company=<primary>, and a reload or a shared link of it was the
    // board scoped to one board: the page's route, and with it the pool of
    // the employer's other boards (usePooledBoards), was gone. On its own page
    // the company is the route, so it leaves the query, and the write below
    // lands on the page's own address with the filters as its query, which
    // re-enters the page and re-pools.
    const filteredOwnPage = !!landerCompany && company === landerCompany;
    if (filteredOwnPage) p.delete("company");
    const qs = p.toString();
    // THE LANDER FORM IS A REWRITE, NOT A PASSTHROUGH. Both lander branches
    // below build their URL by hand and `return` before `qs` is ever used, so
    // every parameter that is not filter state has to be re-added there BY
    // NAME or this effect deletes it. `job` was. `from` was not — and the two
    // lines above, which exist precisely to keep it, are dead on that path.
    //
    // That is the whole bug, and it lands on the ONLY arrival Explore
    // produces: a tile click goes to /jobs/field/:id?from=explore, which is a
    // lander with no filters set, which is exactly the branch that returns
    // early. So the affordance survived every path except the one it was
    // built for.
    //
    // It was invisible because cameFromExplore reads the param ONCE at mount
    // and holds it in state (see its useState initialiser), so the
    // Back-to-Explore link kept rendering for the rest of the session. Only a
    // reload or a copied link showed the loss — and no server-side
    // attribution could ever survive, which is why the referral is unmeasurable
    // today.
    //
    // Three guards assert Explore EMITS from=explore and all three are green;
    // none asserted the lander KEEPS it. Written as one params object so a
    // parameter added to one branch cannot be forgotten in the other.
    const landerKeep = new URLSearchParams();
    if (jobParam) landerKeep.set("job", jobParam);
    if (fromParam) landerKeep.set("from", fromParam);
    // ONE PLACE, BY NAME. cbb3f18a collapsed the two lander branches onto this
    // single params object precisely so the next non-filter parameter would be
    // one line rather than two hand-built strings — `back` is that parameter.
    if (backParam) landerKeep.set("back", backParam);
    const landerQs = landerKeep.toString();
    // !workMode belongs in both gates: without it, picking Hybrid on a lander
    // kept the bare lander URL and reload/share silently dropped the filter.
    // inclUncat is a filter too, and the lander form carries no
    // query string — dropping into it with either one on silently discards it
    // from a shared or reloaded link while the chip still shows on screen.
    // EVERY filter belongs in both gates. The lander form carries no query
    // string, so dropping into it with one of these on discards it from a
    // shared or reloaded link while the chip on screen still says it applies —
    // measured for workMode and inclUncat before, and true by
    // construction for each filter added since. activelyHiringOnly joined the
    // write side (above) but skipped both gates, so a lander with only
    // "Actively hiring" on rewrote the bare lander URL and a reload or shared
    // link served every employer again under the chip.
    const extraFilters = !!(salaryCeiling || payBasis || statedPayOnly || includeUnstatedPay || maxYears || department || vendor || employmentType || hideAgencies);
    if (landerCompany && company === landerCompany && !q && !location && !remoteOnly && !workMode && !category && !experience && !salaryFloor && !country && !freshness && !activelyHiringOnly && !extraFilters && !discoveredView && !sortParam) {
      writeBoardEntry("replace", boardId, companyLanderPath(landerCompany, landerQs));
      return;
    }
    if (landerCategory && category === landerCategory && !q && !location && !remoteOnly && !workMode && !company && !experience && !salaryFloor && !country && !freshness && !activelyHiringOnly && !inclUncat && !extraFilters && !discoveredView && !sortParam) {
      writeBoardEntry("replace", boardId, `/jobs/field/${landerCategory}${landerQs ? `?${landerQs}` : ""}`);
      return;
    }
    writeBoardEntry("replace", boardId, filteredOwnPage && landerCompany ? companyLanderPath(landerCompany, qs) : qs ? `/jobs?${qs}` : "/jobs");
  }, [q, location, remoteOnly, workMode, company, category, inclUncat, activelyHiringOnly, experience, country, salaryFloor, salaryCeiling, payBasis, statedPayOnly, includeUnstatedPay, maxYears, department, vendor, employmentType, hideAgencies, freshness, sortMode, searchNewestFirst, urlSyncTick, landerCategory, landerCompany, boardId]);

  // THE PER-SOURCE INVENTORY FOR THE VENDOR DROPDOWN, read once on mount from
  // the same stored facet row /explore's tiles come from (src/lib/board-facets).
  //
  // Published only WITH its stamp: `at` is the pass the map was taken in, or
  // — when the pass carried last time's counts through a failed aggregate —
  // the time those were actually counted. A carried map whose row could not
  // say when it was counted is not published at all: twenty exact integers
  // under no date basis is the defect the Explore reader was rebuilt to
  // refuse, and this control holds the same rule. Null is silence: no
  // numbers beside the names, no basis line — never "0".
  const [vendorInventory, setVendorInventory] = useState<{ sources: Record<string, number>; at: string; carried: boolean } | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      const f = await readBoardFacets();
      if (!live || !f) return;
      // A deep link that arrives with a field already bound never sees an
      // unfiltered list reply, so the kept facet would stay empty and the
      // rail would print the one entry the filtered reply carries. The same
      // stored facet row this read already fetches for the vendor menu is
      // the board-wide per-field facet; seed from it when nothing has yet.
      // Set BEFORE setVendorInventory so that state's render reads it.
      if (!unfilteredCatsRef.current && f.categories && Object.values(f.categories).some((n) => n > 0)) {
        unfilteredCatsRef.current = f.categories;
      }
      if (!f.sources) return;
      // AN EMPTY MAP IS NOT AN INVENTORY. refresh_job_board_facets COALESCEs
      // an empty aggregate to '{}' and the reader keeps that distinct from
      // null (an older function), so `{}` DOES reach here — a cold or empty
      // board — and it is truthy. Publishing it would print the basis line
      // under twenty nameless rows, a sentence about nothing. The control
      // has numbers only when at least one source counted something.
      if (!Object.values(f.sources).some((n) => n > 0)) return;
      const at = f.carried ? f.carriedAt : (f.sourcesAt ?? f.refreshedAt);
      if (!at) return;
      setVendorInventory({ sources: f.sources, at, carried: f.carried });
    })();
    return () => { live = false; };
  }, []);
  const vendorOptions = useMemo(() => vendorOptionsWithCounts(vendorInventory?.sources), [vendorInventory]);

  // Category salary benchmarks: median advertised pay floor per field, computed
  // live from postings that state pay (RPC self-gates at n>=30 — a thin sample
  // returns no row and we show nothing). Fetched once, on first category view.
  const [benchmarks, setBenchmarks] = useState<Record<string, { n: number; median: number; currency: string }> | null>(null);
  const benchmarksAttempted = useRef(false);
  useEffect(() => {
    // Once per session, on mount: the category line needs it when a field is
    // selected, and the detail panel's salary context needs it for ANY posting.
    if (benchmarksAttempted.current) return;
    benchmarksAttempted.current = true;
    // A crawler sees what a thin sample shows a person: no benchmark line.
    if (crawlerVisit) return;
    // A page that is gone takes no state (a test's teardown removed window
    // under a pending setBenchmarks: "window is not defined", an unhandled
    // rejection that failed a push). A read cut short re-arms the once-only
    // guard, so a remount (React's dev double effect) still fetches.
    let live = true;
    let done = false;
    (async () => {
      // Promise.resolve assimilates the PostgREST builder (a thenable WITHOUT
      // .catch — calling .catch on it throws) into a real Promise.
      // .catch() only covers a REJECTION. A client that RESOLVES with undefined
      // — a stub, a mocked module, a transport that returns nothing — reaches
      // the destructure and throws "Cannot destructure property 'data'", as an
      // unhandled rejection inside a mounted effect. Coalesce the resolved
      // value too, so call() always hands back a shape.
      const call = async (): Promise<{ data: unknown }> =>
        (await Promise.resolve((supabase as unknown as { rpc: (fn: string) => Promise<{ data: unknown } | undefined> }).rpc("get_salary_benchmarks")).catch(() => null)) ?? { data: null };
      let { data: rows } = await call();
      // Cold-cache RPCs can time out once and succeed warm — one spaced retry.
      if (!Array.isArray(rows) || rows.length === 0) {
        await new Promise((r) => setTimeout(r, 1500));
        if (!live) return;
        ({ data: rows } = await call());
      }
      if (!live) return;
      done = true;
      if (!Array.isArray(rows)) return;
      const map: Record<string, { n: number; median: number; currency: string }> = {};
      for (const r of rows as Array<{ category: string; currency?: string; n: number; median_annual_min: number }>) {
        if (r.category && r.n >= 30 && Number.isFinite(Number(r.median_annual_min))) {
          // Pre-currency RPC rows (no currency column yet) default to USD —
          // the dominant bucket — until the migration lands; post-migration
          // rows carry the real dominant currency per category.
          map[r.category] = { n: r.n, median: Number(r.median_annual_min), currency: r.currency ?? "USD" };
        }
      }
      setBenchmarks(map);
    })();
    return () => {
      live = false;
      if (!done) benchmarksAttempted.current = false;
    };
  }, [crawlerVisit]);

  // Debounced re-query on filter change (immediate on first mount).
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      if (manifestWait) return;
      first.current = false;
      fetchJobs(0);
      return;
    }
    // `refreshing` MEANS "the list on screen no longer matches the filters",
    // so it has to start HERE, not 400ms later when the request goes out.
    // During that debounce the old list sat under new filters with every
    // control reading as settled — which is the window a "Load more" click
    // used to fall into and strand the board (see the signature refusal in
    // fetchJobs). It also keeps the fit scorer off a page that is about to be
    // replaced, the same reason fitAwaitingPage exists for the no-query case.
    setRefreshing(true);
    const h = setTimeout(() => fetchJobs(0), 400);
    return () => clearTimeout(h);
  }, [fetchJobs, listResync, manifestWait]);

  // Feature 1 (verify-on-apply): confirm a posting is still live on the
  // company's own board at the moment of interaction — the refresh window
  // means the board can be up to a slice-cycle behind a takedown. Returns
  // true if live (or unverifiable — never a false close); on a confirmed
  // close, drops the card for everyone here and tells the user.
  // THREE ANSWERS, NOT TWO — `true` means the employer's own feed was read in
  // full and still lists the role; `false` means it was read in full and does
  // not; `null` means we could not decide, because that board pages short of
  // the vendor's own advertised total (or the fetch failed). Collapsing null
  // into true is how a user who correctly reported a posting gone got told
  // "{{company}}'s own board still lists this role as open" — a confident claim
  // about a named employer built on a read that never reached the posting.
  //
  // AND OUR OWN FAILURE IS A FOURTH ANSWER, NOT A THIRD. `null` covered both a
  // feed that pages short of its total AND a verify call that never answered
  // (network, 5xx, budget refusal) — so a failed check printed "{{company}}'s
  // feed lists more roles than it lets us read", blaming a named employer's
  // feed for our outage. verifyJobOutcome keeps them apart; verifyJob keeps
  // its three-valued contract for the apply path.
  const verifyJob = async (job: BoardJob): Promise<boolean | null> => {
    const v = await verifyJobOutcome(job);
    return v === "live" ? true : v === "closed" ? false : null;
  };
  const verifyJobOutcome = async (job: BoardJob): Promise<"live" | "closed" | "uncheckable" | "error"> => {
    try {
      const { data, error: verifyErr } = await invokeBoard<unknown>({ action: "verify", ids: [job.id] }, { retry: false });
      const answer = data as { live?: Record<string, boolean | null>; uncheckable?: Record<string, unknown> } | null;
      const live = answer?.live;
      if (verifyErr || !live || !(job.id in live)) return "error"; // no answer is not a confirmation, and not a fact about their feed
      // A NULL IS NOT A FACT ABOUT THEIR FEED EITHER (L2-15), unless the board
      // says so. The server answers null when its own fetch threw, when the
      // employer's system answered anything but found or not found, when the
      // board read failed and when the posting's board left the catalogue, as
      // well as when a feed pages short of its total. Only the last is the
      // sentence "their feed lists more roles than it lets us read", so only
      // a null the board names as that (uncheckable[id]) is told as that; any
      // other null is our check not going through.
      if (live[job.id] === null) return answer?.uncheckable?.[job.id] === PAGE_CAPPED ? "uncheckable" : "error";
      if (live[job.id] === false) {
        setJobs((prev) => prev.filter((j) => j.id !== job.id));
        toast({
          title: t("jobsPage.postingClosedTitle", "That posting just closed"),
          description: t("jobsPage.postingClosedBody", "{{company}} took this one down. It's off the board now — the openings below are still live.", { company: job.company }),
        });
        return "closed";
      }
    } catch { return "error"; /* unverifiable — never blocks the user, and never claims a confirmation either */ }
    return "live";
  };

  // P1 detail panel: click a card → slide-over with the full stored JD, fit,
  // health and actions — the board becomes the destination instead of a list
  // of exits. ?job=id makes any posting shareable; the detail action returns
  // the posting row itself, so deep links work even when the posting isn't in
  // the currently loaded list.
  const [detailJob, setDetailJob] = useState<BoardJob | null>(null);
  // The page the bake wrote for the open posting, once the manifest names it live.
  const detailBakedPath = detailJob ? bakedPath(postingPagePath(detailJob.id)) : null;
  const [detailDesc, setDetailDesc] = useState<string | null>(null);
  /** The posting the wide-screen auto-select opened, which never takes over the head. */
  const autoSelectedId = useRef<string | null>(null);
  // Google for Jobs: schema.org JobPosting JSON-LD for the OPEN posting.
  // Client-rendered structured data is officially supported (Google indexes
  // after JS execution), and posting deep links are now in a sitemap, so a
  // crawler landing on /jobs?job=<id> renders the panel and finds this tag.
  // HONESTY FENCE: only fields we actually hold go into the markup —
  // datePosted only when the COMPANY stated a date, description only when
  // the real JD text is loaded (Google requires it, so no-desc postings emit
  // nothing), no invented salary. The tag is removed when the panel closes so
  // stale markup never lingers on other views.
  //
  // THE MARKUP IS THE BAKE'S (postingJsonLd, src/components/jobs/posting-page.ts),
  // so its fence is the posting page's: no pay, an employment type only when
  // the employer stated one, telework only on the hiring system's own remote
  // field. validThrough clears the fence because it is not the company's
  // application deadline (which we do not know and must not invent): it is the
  // end of THIS BOARD's own serving window, counted from the date the employer
  // stated (BOARD_FRESH_WINDOW_DAYS, the mirror of the board's FRESH_WINDOW_DAYS),
  // or the employer's own end date when its system states an earlier one. The
  // board hard-drops a dated posting at the end of that window, so the URL in
  // this markup genuinely stops serving the posting then. That is exactly what
  // validThrough means for the page it is on, it is one of Google's three
  // sanctioned expiry signals, and it is the only one that works IN ADVANCE:
  // Google learns the expiry on a routine recrawl of the LIVE page, before the
  // URL dies — instead of soft-404-classifying the corpse later (GSC flagged
  // exactly that on 2026-08-07, with ~16k URLs/day aging out).
  useEffect(() => {
    const TAG_ID = "job-posting-ld";
    document.getElementById(TAG_ID)?.remove();
    // AN AUTO-SELECTED POSTING IS NOT THE PAGE (SEO). On a wide screen the
    // first card opens by itself; it rewrote /jobs's and a field page's
    // canonical to that posting's ?job= link and gave the board a JobPosting
    // block, so a crawler rendering at desktop width read /jobs as a duplicate
    // of one job (the company page stopped auto-selecting for the same reason).
    // Only a posting the reader or the address chose takes over the head.
    if (detailJob && autoSelectedId.current === detailJob.id) return;

    // CANONICAL (CRAWL-1, SEO audit 2026-11-28 upgrade 4): a ?job= address is
    // the board with a pane open, not a page, so it keeps the canonical the
    // server sent (/jobs, the field's or the lander's own). Only a posting the
    // bake wrote a page for names that page while its pane is open; on close
    // the served canonical comes back.
    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    const originalCanonical = canonical?.getAttribute("href") ?? null;
    const paneUrl = detailBakedPath ? `https://resumebooster.work${detailBakedPath}` : null;
    if (canonical && paneUrl) canonical.setAttribute("href", paneUrl);
    const restoreCanonical = () => {
      if (canonical && originalCanonical) canonical.setAttribute("href", originalCanonical);
    };

    // JSON-LD gate: Google REQUIRES title, description, datePosted,
    // hiringOrganization, and a location (physical or TELECOMMUTE). A posting
    // missing any of them emits NOTHING — invalid markup is worse than none,
    // and inventing a date or place to satisfy the schema is off the table.
    const hasDate = !!detailJob?.postedAt;
    const hasPlace = detailJob?.workMode === "remote"
      ? !!(detailJob?.country || detailJob?.location)
      : !!detailJob?.location;
    // A site named by its publisher states no hirer for its postings, and the
    // markup would name the publisher as one: it emits nothing.
    if (!paneUrl || !detailJob || !detailDesc || detailDesc.length < 100 || !hasDate || !hasPlace || !boardNamesItsHirer(detailJob.token)) {
      return restoreCanonical;
    }
    // THE BAKE'S OWN MARKUP, AT THE PANE'S ADDRESS (the trusted-pages round,
    // 2026-10-25). postingJsonLd runs the bake's rules first (the name gate,
    // rule 1, the country rule, the window), so a posting whose employer name
    // is logo text, a staffing agency's row or a place in another country gets
    // no JobPosting from this pane either. And what it writes is what the bake
    // writes for the row: this pane used to build a block of its own, with the
    // stored company as the hiring organisation (a repaired name or a tenant
    // code's override never reached it: "Chubb External", "Ms"), TELECOMMUTE on
    // any remote label and the location string as the locality. Its url is
    // the canonical: the written page, and an unwritten posting gets none.
    const baked = postingJsonLd(detailJob, detailDesc, { site: "https://resumebooster.work" });
    if (!baked) return restoreCanonical;
    const ld: Record<string, unknown> = { ...baked, url: paneUrl };
    const tag = document.createElement("script");
    tag.type = "application/ld+json";
    tag.id = TAG_ID;
    tag.textContent = JSON.stringify(ld);
    document.head.appendChild(tag);
    return () => { document.getElementById(TAG_ID)?.remove(); restoreCanonical(); };
  }, [detailJob, detailDesc, detailBakedPath]);
  const [detailLoading, setDetailLoading] = useState(false);
  // The description could not be FETCHED — distinct from "this employer wrote
  // none", which renders as ordinary empty. Conflating the two told visitors a
  // falsehood about a named company and cached it.
  const [detailFailed, setDetailFailed] = useState(false);
  // URL mode per selection: an explicit card click PUSHES history (back button
  // closes the panel); keyboard/auto-selection REPLACES (arrowing through 30
  // postings must not create 30 history entries). Close undoes whichever the
  // current selection used.
  const detailPushed = useRef(false);
  // Per-open sequence for the detail fetch, and a flag recording that the user
  // deliberately closed the pane — desktop auto-select must not re-summon a
  // panel the user just dismissed (bug sweep 2026-07-26).
  const detailSeq = useRef(0);
  const userClosed = useRef(false);
  const swipeStartY = useRef<number | null>(null); // mobile sheet swipe-down-to-close
  // A11y focus contract for the overlay: focus moves INTO the dialog when it
  // opens and returns to wherever the user was when it closes.
  const overlayRef = useRef<HTMLElement | null>(null);
  const lastFocusRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (detailJob) {
      lastFocusRef.current = (document.activeElement as HTMLElement) ?? null;
      overlayRef.current?.focus();
    } else {
      lastFocusRef.current?.focus?.();
    }
  }, [detailJob]);
  const openDetail = useCallback(async (job: BoardJob, urlMode: "push" | "replace" | "none" | "auto" = "push") => {
    // Race guard (same contract as similarSeq): arrowing down the list fires
    // openDetail per keystroke, and invokeBoard retries after 1.2s — so a slow
    // response for job A could land after the user moved to job B and paint
    // A's description under B's title (and into B's JSON-LD).
    const seq = ++detailSeq.current;
    userClosed.current = false; // an explicit open clears the "don't re-open" flag
    // "auto" is the wide-screen open nobody chose (S12-012, S12-033): it writes
    // no address, no viewed mark and no Jump-back-in entry, and Enter does not
    // apply to it. Any other open makes the posting the reader's.
    const chosen = urlMode !== "auto";
    autoSelectedId.current = chosen ? null : job.id;
    setDetailJob(job);
    // OPENS ARE LOGGED ONLY WHEN DELIBERATE. openDetail fires once per keystroke
    // while arrowing down the list, and again when a deep link restores a
    // posting on load — logging those raw would bury the real signal and inflate
    // click-through with rows nobody chose. The urlMode already separates them:
    // arrow navigation passes "replace", deep-link restore passes "none", and
    // every genuine click takes the "push" default.
    if (urlMode === "push") trackClick(job, "open");
    setDetailDesc(null);
    setDetailLoading(true);
    setDetailFailed(false);
    if (chosen) setViewedIds((prev) => {
      if (prev.has(job.id)) return prev;
      const next = new Set(prev).add(job.id);
      try { localStorage.setItem("rb_viewed_jobs", JSON.stringify([...next].slice(-1000))); } catch { /* session-only */ }
      return next;
    });
    // Jump-back-in strip: keep a tiny snapshot of the last few viewed jobs.
    if (chosen) try {
      const prevRecent: Array<{ id: string; title: string; company: string }> =
        JSON.parse(localStorage.getItem("rb_recent_jobs") ?? "[]");
      const nextRecent = [{ id: job.id, title: job.title, company: job.company },
        ...prevRecent.filter((r) => r.id !== job.id)].slice(0, 4);
      localStorage.setItem("rb_recent_jobs", JSON.stringify(nextRecent));
      setRecentJobs(nextRecent);
    } catch { /* cosmetic */ }
    if (urlMode === "push" || urlMode === "replace") {
      const p = new URLSearchParams(window.location.search);
      p.set("job", job.id);
      const url = `${window.location.pathname}?${p.toString()}`;
      if (urlMode === "push" && !detailPushed.current) {
        writeBoardEntry("push", boardId, url, job.id);
        detailPushed.current = true;
      } else {
        writeBoardEntry("replace", boardId, url, job.id);
      }
    }
    // Verify-on-view: a posting not re-checked in 24h+ gets a background live
    // re-verify the moment someone actually looks at it — the postings people
    // SEE are the freshest, regardless of rotation position. Fire-and-forget.
    // Re-specified against recheckedAt (real feed-fetch time) with a 6h
    // threshold — the true feed p50 is ~1.5h, so 24h against a genuine value
    // would essentially never fire. NOTE: `!recheckedAt` must NOT trigger a
    // verify; the field is absent whenever the lookup failed or the posting is
    // already flagged missing, and firing there would hit the vendor on every
    // panel open for every visitor.
    if (job.recheckedAt && Date.now() - Date.parse(job.recheckedAt) > VERIFY_ON_VIEW_AFTER_HOURS * 3600_000) {
      invokeBoard({ action: "verify", ids: [job.id] }).catch(() => {});
    }
    // Hover-prefetch cache first: a warmed description opens the panel with
    // zero wait. Empty string = fetched-and-none; null = fetch in flight.
    const cached = descCache.current.get(job.id);
    if (typeof cached === "string") {
      if (seq !== detailSeq.current) return;
      setDetailDesc(cached || null);
      setDetailLoading(false);
      return;
    }
    try {
      // invokeBoard RETURNS errors, it does not throw — so the catch below
      // never fired on a failed fetch. `res` came back undefined, and
      // `res?.description ?? ""` wrote EMPTY STRING to the cache, which this
      // cache defines as "fetched, and this employer wrote no description".
      // A transient failure therefore became a permanent, confident, false
      // statement about a named company, and the cache meant it never
      // self-corrected for the rest of the session.
      const { data: res, error: detErr } = await invokeBoard<{ description?: string }>({ action: "detail", id: job.id });
      if (seq !== detailSeq.current) return; // superseded — never paint a stale JD
      if (detErr || !res) {
        // Do NOT cache. The next open retries, which is the behaviour a
        // visitor expects from something that failed.
        descCache.current.delete(job.id);
        setDetailFailed(true);
      } else {
        descCache.current.set(job.id, res.description ?? "");
        setDetailDesc(res.description ?? null);
      }
    } catch {
      if (seq !== detailSeq.current) return;
      descCache.current.delete(job.id);
      setDetailFailed(true);
    }
    if (seq !== detailSeq.current) return;
    setDetailLoading(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const openRecent = useCallback(async (id: string) => {
    const inList = jobs.find((j) => j.id === id);
    if (inList) { void openDetail(inList); return; }
    try {
      const { data: res } = await invokeBoard<{ job?: BoardJob | null }>({ action: "detail", id });
      if (res?.job) void openDetail(normalizeRow(res.job)); // last entry point that skipped hygiene
    } catch { /* posting may have closed — honest no-op */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobs]);
  const closeDetail = useCallback((viaHistory = false) => {
    userClosed.current = true; // suppress desktop auto-select until the list changes
    setDetailJob(null);
    if (!viaHistory && new URLSearchParams(window.location.search).has("job")) {
      if (detailPushed.current) {
        // The flag stays up until the popstate lands: the pop handler reads
        // it to know the entry it just landed on sat under a pushed panel and
        // may carry stale filters, and resets it via closeDetail(true).
        window.history.back(); // pops the ?job entry we pushed
      } else {
        const p = new URLSearchParams(window.location.search);
        p.delete("job");
        const qs = p.toString();
        writeBoardEntry("replace", boardId, `${window.location.pathname}${qs ? `?${qs}` : ""}`);
      }
    }
    if (viaHistory) detailPushed.current = false;
  }, []);
  /**
   * Leave the board from inside the panel. closeDetail() closes a pushed panel
   * with history.back(), which runs AFTER a link's push: the Back then landed
   * on the old board's ?job= entry instead of the link's page. So the link
   * takes the panel's own entry over (replace) when the panel pushed one, and
   * a modified click (new tab) leaves the panel alone.
   */
  const leavePanelFor = (e: React.MouseEvent<HTMLAnchorElement>, to: string) => {
    if (e.button !== 0 || e.metaKey || e.altKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    const overPushed = detailPushed.current && new URLSearchParams(window.location.search).has("job");
    if (overPushed) {
      detailPushed.current = false;
      userClosed.current = true;
      setDetailJob(null);
    } else {
      closeDetail(); // no pushed entry: it only rewrites this one, no traversal
    }
    navigate(to, { replace: overPushed });
  };
  // S3 in-panel discovery: real similar-roles via the ranked search (title
  // stripped of seniority/location noise), not just same-category rows from
  // the currently loaded page. Same-company rows are excluded — the
  // more-at-company drill-down owns those. Race-guarded per panel open.
  const [similarJobs, setSimilarJobs] = useState<BoardJob[]>([]);
  const similarSeq = useRef(0);
  // The scoping keys of the reader's own filters: where, and how they work.
  const similarScope = useMemo(() => {
    const body = boardFilterBody(filterState);
    const scope: Record<string, unknown> = {};
    for (const k of ["country", "location", "remote", "workMode"] as const) if (body[k] !== undefined) scope[k] = body[k];
    return scope;
  }, [filterState]);
  const similarScopeKey = JSON.stringify(similarScope);
  useEffect(() => {
    setSimilarJobs([]);
    if (!detailJob) return;
    const seq = ++similarSeq.current;
    const NOISE = new Set(["senior", "sr", "junior", "jr", "staff", "lead", "principal", "associate", "assistant", "head", "director", "vp", "intern", "i", "ii", "iii", "iv", "v", "remote", "hybrid", "onsite", "contract", "temporary", "the", "of", "and", "for", "a", "an"]);
    // Letters and digits in ANY script (S11-094): an a-z class left a
    // Japanese, Greek or Hindi title with no term at all, so no similar
    // openings were ever asked for.
    const terms = detailJob.title
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter((w) => w.length > 1 && !NOISE.has(w))
      .slice(0, 4)
      .join(" ");
    if (!terms) return;
    // THE READER'S PLACE RIDES ALONG (S11-094). Asked with the title alone,
    // a reader filtered to one country and on-site was sent roles in eight
    // countries and every work mode.
    invokeBoard<{ jobs?: BoardJob[] }>({ action: "list", q: terms, limit: 12, includeFacets: false, ...similarScope })
      .then(({ data }) => {
        if (seq !== similarSeq.current || !Array.isArray(data?.jobs)) return;
        setSimilarJobs(
          data.jobs
            .filter((j) => j.id !== detailJob.id && j.token !== detailJob.token)
            .slice(0, 5)
            .map(normalizeRow),
        );
      })
      .catch(() => { /* the same-category fallback still renders */ });
  }, [detailJob?.id, similarScopeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // Back button closes the panel; Escape too. Deep link opens it on load.
  useEffect(() => {
    const onPop = () => {
      // A fragment jump on the address this board last wrote (index.html's
      // skip link) pops nothing off the panel: the wrapper's own rule.
      const here = `${window.location.pathname}${window.location.search}`;
      if (window.history.state == null && window.location.hash !== "" && boardAddress?.id === boardId && boardAddress.at === here) return;
      // Read BEFORE closeDetail resets it: only a pop that landed on the entry
      // under a pushed panel can have left that entry stale. It is read before
      // the ?job= test (S12-012): the entry under a pushed panel can carry an
      // arrowed ?job=, and returning on it left the flag up and the address
      // stale, so the next close took a Back off the board.
      const poppedPushedPanel = detailPushed.current;
      const landed = new URLSearchParams(window.location.search);
      if (!poppedPushedPanel && landed.has("job")) return;
      if (poppedPushedPanel && landed.has("job")) {
        landed.delete("job");
        const rest = landed.toString();
        writeBoardEntry("replace", boardId, `${window.location.pathname}${rest ? `?${rest}` : ""}`);
      }
      closeDetail(true);
      if (poppedPushedPanel) setUrlSyncTick((n) => n + 1);
    };
    // The compare sheet sits above the panel (z-50 over z-40), so Escape
    // closes what is on top first, and only then the panel beneath it.
    // ONE OWNER PER ESCAPE: a Radix layer (the phone's posting sheet, a ⋯
    // menu, the filter sheet) dismisses itself on Escape and marks the event
    // handled; acting on it here too closed the phone sheet twice (two
    // history.back calls left the board) and closed the posting under a menu
    // (src/lib/board-keys.ts).
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (keyBelongsToALayer(e)) return;
      // The shortcuts card and the palette own the keyboard while open
      // (NB-26): Escape closes them, not the posting behind them.
      if (helpOpen || paletteOpen) return;
      if (compareOpen) { setCompareOpen(false); return; }
      closeDetail();
    };
    window.addEventListener("popstate", onPop);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("popstate", onPop); window.removeEventListener("keydown", onKey); };
  }, [closeDetail, compareOpen, helpOpen, paletteOpen]);
  const deepLinkTried = useRef(false);
  // A shared ?job= link that no longer resolves. null = no dead link; `kind`
  // separates a watched closure from a posting that merely aged past OUR cap
  // (see the DeadLink type). Title present when we know the posting, so we can
  // offer a search for live siblings instead of a shrug.
  const [deadLink, setDeadLink] = useState<DeadLink | null>(null);
  // The ?job= id whose read FAILED (not the server's answer about the posting):
  // a retry is offered and nothing is claimed about the posting.
  const [deepLinkFailed, setDeepLinkFailed] = useState<string | null>(null);
  // That failed read was a "pass" refusal (the browser check), so its Try
  // again asks for a new check before it reads the posting again.
  const deepLinkPassRefused = useRef(false);
  /** Take ?job= off the address once its banner is dismissed, so the dead or
   *  failed link stops holding back desktop auto-select. */
  const dropJobParam = useCallback(() => {
    const p = new URLSearchParams(window.location.search);
    if (!p.has("job")) return;
    p.delete("job");
    const qs = p.toString();
    writeBoardEntry("replace", boardId, `${window.location.pathname}${qs ? `?${qs}` : ""}`);
  }, [boardId]);

  // GSC "Soft 404" (2026-08-07): a dead ?job= deep link renders this banner
  // under a head that says index,follow — the textbook soft-404 shape, and with
  // ~16k postings/day aging out of the 30-day window the dead-URL stream is
  // permanent, not a one-off from the 27k purge. noindex is the only expiry
  // signal a static SPA can send per-URL (no status-code lever on Lovable
  // hosting; Googlebot gets byte-identical HTML — verified). Google picks it up
  // when it re-renders each orphaned URL. Symmetric on purpose: cleared the
  // moment the state clears, so a crawler-visible flag can never linger over a
  // live board view reached from the same tab.
  useEffect(() => {
    if (!deadLink) return;
    const prevTitle = document.title;
    markDeadForRobots(t("jobsPage.deadLinkDocTitle", "Posting no longer available — Resume Booster"));
    return () => { clearDeadForRobots(); document.title = prevTitle; };
  }, [deadLink, t]);
  // Resolves a ?job= id the loaded list does not contain. A callback, so the
  // failed-read banner's Try again runs the same path the mount did.
  const resolveDeepLink = useCallback(async (id: string) => {
        setDeepLinkFailed(null);
        deepLinkPassRefused.current = false;
        // Owns the panel from here — stamp the sequence so no concurrent
        // openDetail can paint its description under this posting.
        const seq = ++detailSeq.current;
        try {
          const { data: res, error: linkErr } = await invokeBoard<{
            job?: BoardJob | null;
            description?: string;
            closed?: { title: string; company: string | null; closedAt: string };
            agedOut?: { title: string | null; company: string | null; postedAt: string | null; capDays: number };
          }>({ action: "detail", id });
          if (seq !== detailSeq.current) return;
          // ONLY THE SERVER'S ANSWER CAN SAY A POSTING IS GONE. A refusal (the
          // daily allowance), a timeout or a 5xx says nothing about the posting,
          // and "no longer available" plus noindex on a LIVE posting is a false
          // claim to the reader and to every crawler that renders the URL. A
          // 404 is the answer "no such posting HERE" — no closure was recorded,
          // so it is unlisted, never "filled or taken down". A refusal that
          // stands page-wide leaves the board as it is (the budget notice
          // speaks for it); any other failure offers a retry rather than
          // silence.
          //
          // A "pass" REFUSAL OF THIS READ STANDS NOWHERE: invokeBoard keeps
          // every call's pass refusal out of the page-wide store (S10-164), so
          // no notice speaks for it. The reader opened this link and is
          // waiting on this read (a fit-alert mail's View link lands here), so
          // it gets the link's own retry, which asks for a new check first.
          if (linkErr || !res) {
            const refused = await readBoardBudgetRefusal(linkErr);
            if (refused) {
              if (seq === detailSeq.current && refused.code === "pass" && !boardBudgetRefusal()) {
                deepLinkPassRefused.current = true;
                setDeepLinkFailed(id);
              }
              return;
            }
            if (httpStatusOf(linkErr) === 404) setDeadLink({ kind: "unlisted", description: null });
            else setDeepLinkFailed(id);
            return;
          }
          if (res?.job) {
            setDetailJob(normalizeRow(res.job));
            setDetailDesc(res.description ?? null);
          } else if (res?.agedOut) {
            // PAST OUR CAP IS NOT "FILLED OR TAKEN DOWN". The server hands back
            // the role, the employer, the company-stated date and the cap that
            // hid it; every one of those was being discarded in favour of a
            // generic dead end. A deep link from Google or a two-month-old
            // bookmark deserves to know which posting it was and whose rule
            // ended it — ours.
            setDeadLink({
              kind: "agedOut",
              title: res.agedOut.title ? cleanJobTitle(res.agedOut.title) : null,
              company: res.agedOut.company ? decodeNameEntities(res.agedOut.company) : null,
              postedAt: res.agedOut.postedAt ?? null,
              capDays: typeof res.agedOut.capDays === "number" ? res.agedOut.capDays : null,
            });
          } else if (res?.closed) {
            // The link's posting closed and we watched it happen — say so,
            // with what it was, and offer the search for live siblings. Closure
            // rows are stored verbatim from the feed, so they need the same
            // display hygiene every live row gets.
            setDeadLink({
              kind: "closed",
              title: res.closed.title ? cleanJobTitle(res.closed.title) : res.closed.title,
              company: res.closed.company ? decodeNameEntities(res.closed.company) : res.closed.company,
            });
          } else {
            // {job:null, description}: the row is hidden or gone while the
            // employer still serves the text. Unlisted here, and the text is
            // offered rather than thrown away.
            const desc = typeof res.description === "string" && res.description.trim() ? res.description : null;
            setDeadLink({ kind: "unlisted", description: desc });
          }
        } catch {
          // A thrown failure is not the server's answer about the posting:
          // no dead link, no noindex on what may be a live posting — a retry.
          if (seq === detailSeq.current) setDeepLinkFailed(id);
        }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The failed link's Try again. After a "pass" refusal a new browser check
  // is asked for first (a person asked, so board-pass.ts's cooldown does not
  // hold it back), then the posting is read again either way, as the board's
  // own pass Retry does for the list.
  const [deepLinkRetrying, setDeepLinkRetrying] = useState(false);
  const retryDeepLink = async (id: string) => {
    if (deepLinkRetrying) return;
    if (deepLinkPassRefused.current) {
      setDeepLinkRetrying(true);
      try { await requestFreshBoardPass(); } catch { /* the read below is refused again and says so */ } finally { setDeepLinkRetrying(false); }
    }
    await resolveDeepLink(id);
  };
  useEffect(() => {
    if (deepLinkTried.current) return;
    const id = new URLSearchParams(window.location.search).get("job");
    if (!id) { deepLinkTried.current = true; return; }
    const inList = jobs.find((j) => j.id === id);
    if (inList) {
      deepLinkTried.current = true;
      void openDetail(inList, "none");
    } else if (!loading) {
      // Loaded list doesn't contain it — the detail action resolves the row.
      // Gated on the FIRST LOAD SETTLING, not on jobs.length: a shared link
      // whose other filters happen to match nothing left the visitor with a
      // generic zero-state and no answer about the posting they clicked.
      deepLinkTried.current = true;
      void resolveDeepLink(id);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobs, loading]);

  // Report-a-posting: log the report, then honor it honestly — a "gone" report
  // triggers the same live re-check applying does, so a confirmed-dead posting
  // is pruned for everyone on the spot instead of sitting in a review queue.
  const reportJob = async (job: BoardJob, reason: "gone" | "misleading" | "other") => {
    setReportingId(null);
    setReportedIds((prev) => new Set(prev).add(job.id));
    // "LOGGED" ONLY WHEN IT WAS. invoke resolves {error} on an HTTP failure
    // rather than throwing, so the awaited call's error was discarded and the
    // page said "Your report is logged" for a report that never landed.
    let reportLogged = false;
    try {
      const { error: reportErr } = await invokeJobBoard({ body: { action: "report", id: job.id, reason } });
      reportLogged = !reportErr;
    } catch { /* the report is best-effort — never block the user on telemetry */ }
    // An unsent report leaves the card reportable again, so "try again" can.
    if (!reportLogged) setReportedIds((prev) => { const next = new Set(prev); next.delete(job.id); return next; });
    if (reason === "gone") {
      const outcome = await verifyJobOutcome(job); // prunes + toasts if confirmed gone
      if (outcome === "live") {
        toast({
          title: t("jobsPage.reportCheckedTitle", "We just re-checked it"),
          description: reportLogged
            ? t("jobsPage.reportCheckedBody", "{{company}}'s own board still lists this role as open. Thanks for flagging — we log every report.", { company: job.company })
            : t("jobsPage.reportCheckedBodyUnsent", "{{company}}'s own board still lists this role as open. Your report did not reach us, so nothing was logged — please try again later.", { company: job.company }),
        });
      } else if (outcome === "error") {
        // OUR CHECK FAILED: a neutral sentence, and no claim about their feed.
        toast({
          title: t("jobsPage.reportCheckFailedTitle", "We couldn't check it just now"),
          description: reportLogged
            ? t("jobsPage.reportCheckFailedBody", "Our check of this posting didn't go through, so we can't say yet whether it is gone. Your report is logged.")
            : t("jobsPage.reportCheckFailedBodyUnsent", "Our check of this posting didn't go through, and your report did not reach us either — please try again later."),
        });
      } else if (outcome === "uncheckable" && !reportLogged) {
        toast({
          title: t("jobsPage.reportUncheckableTitle", "We couldn't confirm either way"),
          description: t("jobsPage.reportUncheckableBodyUnsent", "{{company}}'s feed lists more roles than it lets us read in one pass, so we can't confirm this one is gone — or that it isn't. Your report did not reach us, so nothing was logged — please try again later.", { company: job.company }),
        });
      } else if (outcome === "uncheckable") {
        // THE USER IS PROBABLY RIGHT AND WE CANNOT PROVE IT EITHER WAY. This is
        // the one path where the reader has independent evidence — they went and
        // looked. Answering a correct report with "their board still lists it as
        // open" was the same unearned claim about a named employer that .64
        // deleted from the other direction, so the copy now says what actually
        // happened: their feed is bigger than one read of ours.
        toast({
          title: t("jobsPage.reportUncheckableTitle", "We couldn't confirm either way"),
          description: t("jobsPage.reportUncheckableBody", "{{company}}'s feed lists more roles than it lets us read in one pass, so we can't confirm this one is gone — or that it isn't. Your report is logged and the posting goes back in the queue for a deeper check.", { company: job.company }),
        });
      }
    } else if (reportLogged) {
      toast({
        title: t("jobsPage.reportThanksTitle", "Report received"),
        description: t("jobsPage.reportThanksBody", "Thanks — every report is logged and factors into which company boards we keep listing."),
      });
    } else {
      toast({
        title: t("jobsPage.reportUnsentTitle", "Your report didn't reach us"),
        description: t("jobsPage.reportUnsentBody", "Nothing was logged. Please try again in a little while."),
      });
    }
  };

  const dismissJob = (job: BoardJob) => {
    setDismissedIds((prev) => {
      const next = new Set(prev).add(job.id);
      try { localStorage.setItem("rb_dismissed_jobs", JSON.stringify([...next].slice(-500))); } catch { /* storage full/blocked — session-only */ }
      return next;
    });
  };
  const restoreDismissed = () => {
    setDismissedIds(new Set());
    try { localStorage.removeItem("rb_dismissed_jobs"); } catch { /* ignore */ }
  };

  // Watch-company: a saved search scoped to this employer — new postings show
  // up in the account's "new since last look" counts and the weekly digest.
  // Pure reuse of the saved-search machinery; nothing new to go stale.
  // `promise` is the lander model's watchPromise: on a zero page whose board
  // states roles this token never lists (a sub-site whose requisitions a
  // sibling site holds), the watch can count nothing, so the toast says only
  // that it is watching (round 3 review, 2026-10-25); on any page of a site
  // a dedupe can empty it would miss what a sibling holds, so it says the
  // same there (the SEO round's merge review).
  const watchCompany = async (promise = true) => {
    if (!landerCompany) return;
    if (!session) { setAlertDialogOpen(true); return; }
    // A BOARD NAME TWO HIRING SYSTEMS SHARE IS NO EMPLOYER (S13-117): its
    // watch is named for the boards, as its page and its button are.
    const boardsNamed = landerModel?.variant === "collision";
    const watchName = boardsNamed
      ? t("jobsPage.watchNameBoards", "New roles on boards named “{{token}}”", { token: landerCompany })
      : t("jobsPage.watchName", "New roles at {{company}}", { company: landerCompanyName });
    // The employer's boards (S12-021) ride as `companies`; `company` stays the
    // page's own board, which is all a digest older than the list reads.
    const params = landerScope ? { company: landerCompany, companies: landerScope } : { company: landerCompany };
    // ONE WATCH PER EMPLOYER, WHATEVER IT IS NAMED (companies round 11 review M2):
    // /companies names its watch for the tile's name ("NVIDIA"), this page for
    // the lander's ("NVIDIA Corporation"), so the (user_id, name) key alone let
    // both exist and mail twice. A held plain watch over these boards that
    // already mails answers "already watching" here too.
    const watchBoardsHere = landerScope ?? [landerCompany];
    const sayExists = () => toast({ title: boardsNamed
      ? t("jobsPage.watchExistsBoards", "You're already watching boards named “{{token}}”.", { token: landerCompany })
      : t("jobsPage.watchExists", "You're already watching {{company}}.", { company: landerCompanyName }) });
    const sayWatching = () => toast({
      title: boardsNamed
        ? t("jobsPage.watchSavedBoards", "Watching boards named “{{token}}”", { token: landerCompany })
        : t("jobsPage.watchSaved", "Watching {{company}}", { company: landerCompanyName }),
      ...(promise ? { description: t("jobsPage.watchSavedDescAlert", "We'll email you when they post new roles (daily at most — unsubscribe any time), and your account shows the new-since-last-look count.") } : {}),
    });
    // A HELD WATCH THAT MAILS NOTHING IS SWITCHED ON, NOT CLAIMED (companies
    // round 15, as /companies' Follow does: follow-company.ts). A watch saved
    // before the digest flag existed covers the boards but sends no email; the
    // click is the ask, so it is opted into the daily mail (with `extra`, the
    // widened boards, in the same write) and the toast says it is watching.
    const switchOn = async (rowName: string, extra: Record<string, unknown> = {}): Promise<boolean> => {
      const on = (cadence: boolean) => searchesTable()
        .update({ ...extra, digest_opt_in: true, ...(cadence ? { digest_cadence: "daily" } : {}) })
        .eq("user_id", session.user.id).eq("name", rowName);
      let { error: onErr } = (await on(true)) as { error?: { message?: string } | null };
      if (onErr && /digest_cadence/.test(onErr.message ?? "")) ({ error: onErr } = (await on(false)) as { error?: { message?: string } | null });
      return !onErr;
    };
    try {
      const { data: held, error: heldErr } = await searchesTable().select("name, params, digest_opt_in").eq("user_id", session.user.id).limit(500);
      // An unread list proves nothing either way: the insert below still runs.
      const rows = (heldErr || !Array.isArray(held) ? [] : held) as Array<{ name?: unknown; params?: unknown; digest_opt_in?: unknown }>;
      if (alreadyFollowing(rows.filter((r) => r.digest_opt_in === true), watchBoardsHere)) { sayExists(); return; }
      // A silent watch over these boards, under any name: switched on, no second row.
      const silent = rows.find((r) => typeof r.name === "string" && alreadyFollowing([r], watchBoardsHere));
      if (silent) {
        // A throw here must not fall through to the insert below: that is the
        // second row this path exists to prevent (review L5).
        let ok = false;
        try { ok = await switchOn(silent.name as string); } catch { ok = false; }
        if (ok) sayWatching();
        else toast({ title: t("jobsPage.saveFailed", "Couldn't save — try again.") });
        return;
      }
    } catch { /* an unread list never blocks the watch; the unique name still holds */ }
    // digest_opt_in was never set here, so "watching" fed the account counts
    // but produced NO email, ever — the watch list had no outbound consumer.
    // A watch click is an explicit ask to hear about new roles: opt the
    // search into the DAILY alert loop (per-search unsubscribe in every
    // email), and the toast below says exactly that.
    let { error: err } = await writeWithDigestLocale(i18n.language, (lang) => searchesTable().insert({
      user_id: session.user.id,
      name: watchName,
      params,
      digest_opt_in: true,
      digest_cadence: "daily",
      ...lang,
    }));
    // Deploy-skew guard: if the cadence migration hasn't applied yet the
    // column doesn't exist — save the watch WITHOUT it rather than failing
    // the user's click on our own rollout gap (weekly emails until it lands).
    if (err && /digest_cadence/.test(err.message ?? "")) {
      ({ error: err } = await writeWithDigestLocale(i18n.language, (lang) => searchesTable().insert({
        user_id: session.user.id,
        name: watchName,
        params,
        digest_opt_in: true,
        ...lang,
      })));
    }
    if (err && err.code === "23505") {
      // THE WATCH ALREADY HELD MAY COVER FEWER BOARDS THAN THIS PAGE (S10-157).
      // A secondary board's page saves {company: its token} under the same
      // name the employer's page uses; watched first, it made this click
      // answer "already watching" and return, and the alerts went on
      // covering one board. The held watch is read and widened to the union
      // of its boards and this page's. Only a watch that is nothing but an
      // employer scope is touched; a row that cannot be read is left as it was.
      //
      // AND A HELD WATCH OF THIS NAME THAT MAILS NOTHING IS SWITCHED ON in the
      // same write (companies round 15): "already watching" over a silent row
      // promised mail that never came. Only a plain employer watch read as
      // mailing nothing (digest_opt_in false) is switched; a row read without
      // the flag is left as it was.
      try {
        const { data: row } = await searchesTable().select("params, digest_opt_in").eq("user_id", session.user.id).eq("name", watchName).maybeSingle();
        const held = (row as { params?: unknown; digest_opt_in?: unknown } | null);
        const widened = widenedWatchParams(held?.params, watchBoardsHere);
        if (held && held.digest_opt_in === false && watchBoards(held.params)) {
          if (await switchOn(watchName, widened ? { params: widened } : {})) sayWatching();
          else toast({ title: t("jobsPage.saveFailed", "Couldn't save — try again.") });
          return;
        }
        if (widened) await searchesTable().update({ params: widened }).eq("user_id", session.user.id).eq("name", watchName);
      } catch { /* the watch that exists still stands */ }
      sayExists();
      return;
    }
    if (err) {
      toast({ title: t("jobsPage.saveFailed", "Couldn't save — try again.") });
      return;
    }
    sayWatching();
  };

  // CHECK FIT SCORES IN PLACE (owner, 2026-12-22). It used to verify the
  // posting, fetch its description, hand it to the scanner and navigate there,
  // where the résumé was asked for again; four of those steps ended in the
  // toast "Couldn't load that posting". It now opens the fit panel
  // (src/components/jobs/fit/FitCheckPanel.tsx), which scores this one posting
  // with the board's own scorer against the résumé the board already finds,
  // or asks for one once. The old hand-off is the panel's "Full report".
  const [fitCheckJob, setFitCheckJob] = useState<BoardJob | null>(null);
  // Postings checked one at a time while ranking is off: their cards show the answer too.
  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => new Set());
  // The answer a Google sign-in brought back for the posting it left from (fit-check FIT_RETURN_KEY).
  const [fitCheckReturned, setFitCheckReturned] = useState<FitOutcome | null>(null);
  const checkFit = (job: BoardJob) => { setFitCheckReturned(null); setFitCheckJob(job); };
  // A RÉSUMÉ ADDED IN THE PANEL CHANGES NOTHING BEHIND IT UNTIL IT CLOSES (round
  // 2). retrieveForResume swaps the résumé's role and city in on a plain
  // browse, so the card the reader clicked left the page under the open panel.
  // The switch to "For you" now waits here for the close; and when it does
  // change the search, the posting they checked stays first in the list
  // (fitPinned) until they search for something else.
  const fitAddedPending = useRef<string | null>(null);
  const [fitPinned, setFitPinned] = useState<{ job: BoardJob; q: string } | null>(null);
  const closeFitCheck = () => {
    const job = fitCheckJob;
    setFitCheckJob(null);
    setFitCheckReturned(null);
    const text = fitAddedPending.current;
    fitAddedPending.current = null;
    if (text && job && text === fitResume.current) {
      // The list behind is about to change: the clicked job stays where it was on screen (round 3).
      holdCardInView(job.id);
      void rankForAddedResume(text, job);
    }
  };
  // The pane's description, or the one already fetched for this posting (the
  // hover prefetch's cache: "" is fetched and none), or the board's detail.
  // `fresh` (round 7): the panel asking again past an empty read, which the
  // employer's site sometimes gives and then answers seconds later.
  const fitCheckDescription = async (job: BoardJob, fresh = false): Promise<string | null> => {
    if (detailJob?.id === job.id && detailDesc) return detailDesc;
    const cached = descCache.current.get(job.id);
    if (typeof cached === "string" && (cached || !fresh)) return cached || null;
    try {
      const { data, error } = await invokeBoard<{ description?: string }>({ action: "detail", id: job.id });
      if (!error && data) descCache.current.set(job.id, data.description ?? "");
      return data?.description ?? null;
    } catch { return null; }
  };
  // NO DESCRIPTION, KNOWN BEFORE THE CLICK (round 3): the board fetched this
  // posting's description and got none, or an earlier check said so. The
  // panel then opens on "Open the posting" and the paste box, with no scoring
  // call that can only say there is nothing to score.
  const [noDescIds, setNoDescIds] = useState<Set<string>>(() => new Set());
  const fitCheckNoDescription = (job: BoardJob): boolean =>
    noDescIds.has(job.id) || descCache.current.get(job.id) === "" || (detailJob?.id === job.id && !detailLoading && !detailFailed && !detailDesc);
  const fitCheckScored = (jobId: string, o: FitOutcome, resume: string) => {
    if (o.kind === "unscored" && o.reason === "no_description") setNoDescIds((prev) => (prev.has(jobId) ? prev : new Set(prev).add(jobId)));
    // Scored after all (its description came back, or was pasted): no longer "none".
    if (o.kind === "score") setNoDescIds((prev) => { if (!prev.has(jobId)) return prev; const n = new Set(prev); n.delete(jobId); return n; });
    // An answer for a résumé the board has since replaced describes nothing on screen.
    if (fitResume.current !== resume) return;
    if (o.kind === "score") {
      setFits((prev) => ({ ...prev, [jobId]: o.pct }));
      setHits((prev) => ({ ...prev, [jobId]: o.matched }));
      setMisses((prev) => ({ ...prev, [jobId]: o.missing }));
      setFitWhy((prev) => { if (!(jobId in prev)) return prev; const n = { ...prev }; delete n[jobId]; return n; });
    } else if (o.kind === "unscored") {
      setFits((prev) => ({ ...prev, [jobId]: null }));
      setFitWhy((prev) => ({ ...prev, [jobId]: o.reason }));
    } else {
      // A REFUSED CHECK FIT NO LONGER STOPS THE BOARD (round 6): job-fit counts
      // the reader's own click on its own row, so a spent click says nothing
      // about the ranking's allowance; the panel remembers it (clickLimitHeld).
      return;
    }
    setCheckedIds((prev) => (prev.has(jobId) ? prev : new Set(prev).add(jobId)));
  };
  // A résumé added in the fit panel is the board's résumé from now on: kept in
  // this tab where resolveFitResume looks first, and "For you" switched on the
  // way the drop switches it on (the shared retrieval first: ranking is not
  // finding), so every card is scored and every later Check fit is one click.
  // A query, filter or employer the reader chose is kept (retrieveForResume).
  const fitCheckResumeAdded = (text: string) => {
    resumeDroppedRef.current = true;
    adoptFitResume(text);
    keepBoardResume(text);
    fitAutoChecked.current = true;
    setResumeAvailable(true);
    setShowOrientation(false);
    fitAddedPending.current = text;
  };
  const fitReturn = useRef(takeFitReturn());
  useEffect(() => {
    const back = fitReturn.current;
    if (!back || !session) return;
    const job = detailJob?.id === back.jobId ? detailJob : jobs.find((j) => j.id === back.jobId) ?? null;
    if (!job && (loading || refreshing)) return;
    fitReturn.current = null;
    if (!job) return;
    const text = fitResume.current ?? heldBoardResume();
    void (async () => {
      if (text) {
        const saved = await saveMatchingResume(session.user.id, text);
        if (!saved) toast({ title: t("fitCheck.keepFailedTitle", "Your résumé didn't save to your account"), description: t("fitCheck.keepFailed", "That didn't save. Your résumé is still here for this tab; try again.") });
      }
      setFitCheckReturned(back.outcome);
      setFitCheckJob(job);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the posting and the session are both here
  }, [session, detailJob, jobs, loading, refreshing]);
  const rankForAddedResume = async (text: string, job: BoardJob) => {
    const searched = await retrieveForResume(text);
    setFitPinned({ job, q: searched || qRef.current.trim() });
    awaitFitPage(searched);
    setFitRanking(true);
    if (searched) toast({ title: t("jobsPage.fitSearchedRole", "Finding {{role}} roles — what your résumé is for — and ranking them by fit.", { role: searched }) });
    else fitKeptFiltersToast();
  };
  // "Full report": the scanner hand-off Check fit used to be, now carrying the
  // résumé too, so the scanner does not ask for it again. false says the
  // posting could not be handed over, and the panel says so where the click was.
  const fitCheckFullReport = async (job: BoardJob, resume: string | null, pasted?: string): Promise<boolean> => {
    setFitFetching(job.id);
    try {
      const description = pasted || await fitCheckDescription(job);
      if (!description) return false;
      if (!writeJdHandoff({ jd: description, title: job.title, company: job.company, applyUrl: job.applyUrl, ...(resume ? { resumeText: resume } : {}) })) return false;
      navigate("/resume-checker#upload");
      return true;
    } finally {
      setFitFetching(null);
    }
  };
  // "Tailor my résumé for this": the tailored résumé alone (round 2). It used to
  // open Prepare, whose answers panel starts its own draft on open: a second AI
  // call nobody asked for. Prepare's sign-in rule and generate-tailored-resume's
  // own allowance apply unchanged; signed out, the click is kept across the
  // sign-in (NB-3) and the tailoring starts when the reader is back.
  const tailorOnly = async (job: BoardJob, pasted?: string) => {
    if (!session) {
      return requireAuth({ kind: "prepare", jobId: job.id, tailor: true }, {
        title: t("fitCheck.signInTitle", "Sign in to tailor your résumé"),
        description: t("fitCheck.signInBody", "It's free. You'll come straight back to this posting and the tailoring starts."),
      });
    }
    if (tailoredLoading) return;
    const resume = await resolveFitResume();
    if (!resume) {
      toast({
        title: t("jobsPage.prepNeedsResumeTitle", "Scan your resume first"),
        description: t("jobsPage.prepNeedsResume", "Run the free scan (or save a resume version in your account) so the agent can ground every answer in your real experience."),
      });
      return;
    }
    const target = { job, description: pasted || await fitCheckDescription(job) };
    const asked = writingAsked(target);
    const kept = asked ? keptWritingFor(keptResumes, job.id, asked) : null;
    if (kept) { setTailoredContent(kept); setTailoredOpen(true); return; }
    await tailorForRole(target);
  };
  const tailorFromFit = (job: BoardJob, pasted?: string) => {
    closeFitCheck();
    void tailorOnly(job, pasted);
  };

  // Apply-agent entry point from a board card. Needs the user's resume (their
  // latest scan) and the posting's JD; then opens the drafting modal, which pulls
  // the REAL Greenhouse questions and grounds every answer in that resume.
  const prepareApplication = async (job: BoardJob) => {
    if (!session) return requireAuth({ kind: "prepare", jobId: job.id });
    setPreparingId(job.id);
    try {
      const resume = await resolveFitResume();
      if (!resume) {
        toast({
          title: t("jobsPage.prepNeedsResumeTitle", "Scan your resume first"),
          description: t("jobsPage.prepNeedsResume", "Run the free scan (or save a resume version in your account) so the agent can ground every answer in your real experience."),
        });
        navigate("/resume-checker#upload");
        return;
      }
      // Dedup guard: if this posting is already marked applied, warn before we
      // draft — re-applying to the same role is a known self-inflicted red flag.
      let alreadyApplied = false;
      try {
        const { data: existing } = await appsTable()
          .select("status")
          .eq("user_id", session.user.id)
          .eq("job_id", job.id)
          .limit(1);
        // BY ITS STATUS, NEVER ITS DATE (S10-155). applied_at is NOT NULL with
        // a default of today on every tracker row, a saved one included, so
        // reading it told a reader who had only bookmarked the posting that
        // they had already applied. Any status past "saved" is an application.
        alreadyApplied = Array.isArray(existing) && existing.some((r: { status?: string }) => !!r.status && r.status !== "saved");
      } catch { /* dedup is advisory — never block on it */ }
      // The JD gives grounding context (and, for non-Greenhouse, the inferred
      // questions). Best-effort — drafting still works from the resume alone.
      let description: string | null = null;
      try {
        const { data: res } = await invokeBoard<{ description?: string }>({ action: "detail", id: job.id });
        description = res?.description ?? null;
      } catch { /* JD is optional */ }
      setPrepareJob({ job, description, alreadyApplied });
    } finally {
      setPreparingId(null);
    }
  };

  /** What a draft for the open job is written from: the same answer may be reopened (S12-052). */
  const writingAsked = (target: { description: string | null } | null = prepareJob): Omit<KeptWriting<never>, "draft"> | null =>
    target && fitResume.current ? { resumeText: fitResume.current, language: i18n.language, jobDescription: target.description ?? "" } : null;
  const keptWritingOfOpenJob = <T,>(kept: Map<string, KeptWriting<T>>): T | null => {
    const asked = writingAsked();
    return prepareJob && asked ? keptWritingFor(kept, prepareJob.job.id, asked) : null;
  };

  // Rewrite the résumé for the posting currently open in the prepare modal,
  // or for the posting a fit check named (tailorOnly, below).
  // Grounded by generate-tailored-resume (deployed): it rewrites summary/bullets
  // toward the JD's real keywords and flags gaps — never invents experience.
  const tailorForRole = async (target: { job: BoardJob; description: string | null } | null = prepareJob) => {
    const asked = writingAsked(target);
    if (tailoredLoading || !target || !fitResume.current || !asked) return;
    const jobId = target.job.id;
    setTailoredOpen(true);
    setTailoredLoading(true);
    setTailoredContent(null);
    try {
      const { data, error } = await supabase.functions.invoke("generate-tailored-resume", {
        body: {
          resumeText: fitResume.current,
          jobTitle: target.job.title,
          jobCompany: target.job.company,
          jobDescription: target.description || `${target.job.title} at ${target.job.company}.`,
          // The tips are written for the reader, in the page's language; the
          // résumé text follows the posting's (tailoredLanguageNote).
          language: i18n.language,
          // A board pass this tab already holds (never fetched here): the
          // server counts a proven browser apart from the anonymous pool.
          boardPass: heldBoardPass() ?? undefined,
        },
      });
      const d = data as (TailoredResumeContent & { success?: boolean }) | null;
      if (error || !d?.success) {
        // The account's daily allowance (wave 4) is said as a day with its
        // reset time, never "within the hour" (src/lib/writing-refusal.ts).
        toast(await writingToolToast("tailor", error, (k, f, v) => t(k, f, v), i18n.language));
        setTailoredOpen(false);
        return;
      }
      keepWriting(keptResumes, jobId, { ...asked, draft: d });
      setTailoredContent(d);
    } catch {
      toast({ title: t("jobsPage.tailorErrorTitle", "Couldn't tailor your résumé"), description: t("jobsPage.tailorError", "Something went wrong tailoring your résumé. Please try again.") });
      setTailoredOpen(false);
    } finally {
      setTailoredLoading(false);
    }
  };

  // Draft a cover letter for the posting open in the prepare modal, grounded in
  // the user's résumé by the already-deployed generate-cover-letter.
  const draftCoverLetter = async () => {
    const asked = writingAsked();
    if (coverLoading || !prepareJob || !fitResume.current || !asked) return;
    const jobId = prepareJob.job.id;
    setCoverOpen(true);
    setCoverLoading(true);
    setCoverText(null);
    try {
      const { data, error } = await supabase.functions.invoke("generate-cover-letter", {
        body: {
          resumeText: fitResume.current,
          jobTitle: prepareJob.job.title,
          jobCompany: prepareJob.job.company,
          jobDescription: prepareJob.description || `${prepareJob.job.title} at ${prepareJob.job.company}.`,
          boardPass: heldBoardPass() ?? undefined,
        },
      });
      const d = data as { success?: boolean; data?: { coverLetter?: string } } | null;
      const letter = d?.data?.coverLetter;
      if (error || !d?.success || !letter) {
        toast(await writingToolToast("cover", error, (k, f, v) => t(k, f, v), i18n.language));
        setCoverOpen(false);
        return;
      }
      keepWriting(keptLetters, jobId, { ...asked, draft: letter });
      setCoverText(letter);
    } catch {
      toast({ title: t("jobsPage.coverErrorTitle", "Couldn't draft a cover letter"), description: t("jobsPage.coverError", "Something went wrong drafting your cover letter. Please try again.") });
      setCoverOpen(false);
    } finally {
      setCoverLoading(false);
    }
  };

  // The Prepare dialog's two buttons: a draft this job already has opens with no
  // call. Asking for another goes to the writer directly (S12-052).
  const openTailoredOrDraft = () => {
    const kept = keptWritingOfOpenJob(keptResumes);
    if (!kept) return void tailorForRole();
    setTailoredContent(kept);
    setTailoredOpen(true);
  };
  const openCoverOrDraft = () => {
    const kept = keptWritingOfOpenJob(keptLetters);
    if (!kept) return void draftCoverLetter();
    setCoverText(kept);
    setCoverOpen(true);
  };

  // Likely interview questions for the posting open in the prepare modal, grounded
  // in the résumé + target role by the already-deployed generate-interview-coach.
  const prepInterview = async () => {
    if (coachLoading || !prepareJob || !fitResume.current) return;
    setCoachOpen(true);
    setCoachLoading(true);
    setCoachQuestions(null);
    try {
      const { data, error } = await supabase.functions.invoke("generate-interview-coach", {
        // The open posting and the page's language go with the title: the coach
        // prepares from both (S10-060), and without them the questions were
        // for the job title alone, and in English for every reader.
        body: {
          resumeText: fitResume.current,
          targetRole: prepareJob.job.title,
          jobCompany: prepareJob.job.company,
          jobDescription: prepareJob.description || undefined,
          language: i18n.language,
          mode: "generate",
          boardPass: heldBoardPass() ?? undefined,
        },
      });
      const d = data as { success?: boolean; data?: { questions?: Array<{ category?: string; question?: string; whyAsked?: string }> } } | null;
      const qs = d?.data?.questions;
      if (error || !d?.success || !Array.isArray(qs) || qs.length === 0) {
        toast(await writingToolToast("coach", error, (k, f, v) => t(k, f, v), i18n.language));
        setCoachOpen(false);
        return;
      }
      setCoachQuestions(qs.filter((x): x is { category?: string; question: string; whyAsked?: string } => typeof x?.question === "string" && !!x.question.trim()));
    } catch {
      toast({ title: t("jobsPage.coachErrorTitle", "Couldn't prep interview questions"), description: t("jobsPage.coachError", "Something went wrong preparing questions. Please try again.") });
      setCoachOpen(false);
    } finally {
      setCoachLoading(false);
    }
  };

  // Funnel events on the new decision surfaces — so the NEXT UX round is
  // picked by evidence, not judgment. Fire-and-forget, production-only
  // (postTrackEvent no-ops on localhost).
  const trackBoard = (variant: string, metadata?: Record<string, unknown>) => {
    const visitorId = getVisitorId();
    postTrackEvent({ testName: "job_board", variant, eventType: "view", visitorId, metadata });
  };
  // HOW FAR A VISIT GOT ON THE BOARD (owner, 2026-12-08: "understand our users
  // better"; behaviour plan step 1). One milestone here: fit_on, the board
  // ranking by the reader's résumé, saying whether a résumé was dropped on the
  // board in this tab first. A search, its result count and the posting a
  // search led to are already recorded by the server (job_board_search_events
  // and the click beacon), so they are not sent twice; board_view and the rest
  // of the plan's milestones wait for step 2, which raises the per-visitor
  // budget they would otherwise crowd (a-budget-that-charged-the-office...).
  const resumeDroppedRef = useRef(false);
  useEffect(() => {
    if (fitRanking) trackBoard("fit_on", { fromDrop: resumeDroppedRef.current });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitRanking]);
  // THE ORDER THE SORT CONTROL SHOWS, computed once: the select's value and
  // the search handed to an agent read the same expression, so the two
  // cannot disagree about which order the person was looking at.
  const shownSort: SearchSort = sortMode === "salary" ? "salary" : (q.trim() && !searchNewestFirst ? "relevance" : "newest");
  /**
   * WHAT THE SORT CONTROL DISPLAYS, which is not always a search_jobs order.
   *
   * The discovery order is the board's own crawl order; search_jobs has no such
   * argument (SearchSort is relevance | newest | salary), so it cannot be handed
   * to an agent and must not be silently re-labelled as one of the three that
   * can. The select shows it, the handoff below omits the order and SAYS it
   * omitted it — the same rule the client-side "Actively hiring" filter follows.
   */
  const shownSortControl: SearchSort | "discovered" = discoveredView ? "discovered" : shownSort;
  const sendSearchToAgent = () => {
    const body = boardFilterBody(filterState);
    const args = toSearchJobsArgs(body, discoveredView ? undefined : shownSort);
    // A hiring system the connector does not hand on leaves the arguments
    // and is named in the prompt and the toast (S14X-054).
    const withheld = withheldVendorLabels(body);
    const prompt = searchPrompt(args, { activelyHiring: activelyHiringOnly, withheld })
      + (discoveredView
        ? " The board is showing them by each employer's stated date, or for an undated posting by when we first saw it, which search_jobs has no argument for, so the order is not included here."
        : "");
    trackBoard("agent_handoff_search", { keys: Object.keys(args), host: rememberedHostName() });
    void copyText(prompt).then((ok) => toast({
      title: ok
        ? t("jobsPage.searchPromptCopied", "Search copied as a prompt — paste it to your agent.")
        : t("jobsPage.agentPromptFailed", "Couldn't copy the prompt"),
      description: [
        activelyHiringOnly
          ? t("jobsPage.savedWithoutHiringFilter3", "The “Actively hiring” filter — employers we have watched take roles down and leave them down, or whose board served at least {{minNet}} more roles ({{minRate}}%+) than {{gdays}} days earlier, counted from our own daily observation; not a count of hires and not a headcount — is applied in your browser, not on the board, so this saved search does not include it.", { minNet: GROWTH_MIN_NET_ADD, minRate: Math.round(GROWTH_MIN_RATE * 100), gdays: GROWTH_WINDOW_DAYS })
          : "",
        withheld.length > 0
          ? t("boardUi.handoffWithheldSearch", "The AI connector does not hand on {{systems}} postings, so the prompt leaves them out; they stay here on the board.", { systems: withheld.join(", ") })
          : "",
      ].filter(Boolean).join(" ") || undefined,
    }));
  };
  /**
   * The click half of the relevance loop.
   *
   * Separate from trackApply on purpose. trackApply writes into the generic A/B
   * events table as {testName:"job_board", variant:"apply_click"} with company
   * and title — no query, no position, no search id — so it can say a click
   * happened but never which search earned it, which is the only thing that
   * makes relevance measurable. It also rides the analytics path that recorded
   * NOTHING for weeks when bad visitorId 400s were swallowed.
   *
   * Fire-and-forget by design: this runs as the visitor navigates to an
   * employer's site, so it must never block or throw into that path. The
   * failure is logged rather than silently dropped.
   */
  const trackClick = (job: BoardJob, kind: "open" | "apply") => {
    void invokeJobBoard({
        body: {
          action: "click",
          postingId: job.id,
          searchId: job.searchId,
          position: job.rank,
          q: servedQuery.current?.q ?? "",
          kind,
        },
      })
      .catch((e) => console.warn("[Jobs] click beacon failed:", e));
  };

  const trackApply = (job: BoardJob) => {
    trackClick(job, "apply");
    const visitorId = getVisitorId();
    postTrackEvent({
      testName: "job_board",
      variant: "apply_click",
      eventType: "view",
      visitorId,
      metadata: { company: job.company, title: job.title.slice(0, 120) },
    });
  };

  // Résumé dropped straight onto the board: parse (same server parsers the
  // scanner uses), stash for this tab, and flip the board into fit-ranked mode
  // immediately — browsing becomes personal in one gesture.
  /**
   * RANKING IS NOT RETRIEVAL. Ask the résumé what it does for a living and put
   * that in the search box, so the fit scores rank a candidate set worth
   * ranking. Returns the term it searched for, or "" when there was nothing to
   * run — a caller has to know the difference, because "" is the case where
   * the rows on screen are still whatever recency put there.
   *
   * ONE COPY, called by the résumé drop AND by the "For you" button. It lived
   * inline in the drop handler, so the button — the control actually NAMED
   * after personalisation — went on ranking the default browse: the newest
   * rows of an 800k board, chosen by recency and related to nobody's résumé.
   * Measured 2026-09-04 on a real visitor's screen: "For you" on, no query,
   * and the board's own notice reading that nothing could be scored, because
   * the newest rows are exactly the ones whose descriptions the sweep has not
   * reached yet (newest 20: ~5% scoreable; a role query: 85-95%).
   */
  // Set by retrieveForResume when the résumé had a role to search but the
  // reader's filters were kept instead; its caller reads it once.
  const fitKeptFilters = useRef(false);
  const fitKeptFiltersToast = () => {
    if (!fitKeptFilters.current) return false;
    fitKeptFilters.current = false;
    toast({ title: t("boardUi.fitRankedFilters", "Résumé loaded — your filters are kept, and the openings they match are ranked by fit.") });
    return true;
  };
  const retrieveForResume = async (text: string): Promise<string> => {
    try {
      // job-fit, not job-board: the scorer has its own isolate since
      // 2026-09-03, because sharing job-board's worker pool with the ingest
      // answered 546 to readers who had done everything right.
      const { data: td } = await supabase.functions.invoke("job-fit", {
        body: { action: "fit-terms", resumeText: text },
      });
      const terms = ((td as { terms?: string[] } | null)?.terms ?? [])
        .filter((x): x is string => typeof x === "string" && x.length > 0);
      setFitTerms(terms);
      const yearsRead = (td as { years?: unknown } | null)?.years;
      setResumeYearsRead(typeof yearsRead === "number" && Number.isFinite(yearsRead) ? yearsRead : null);
      // THE RÉSUMÉ'S PLACE (match bench 2026-12-19: P@10 5.8% without it,
      // 64.2% with it). Applied only where the reader has chosen no place of
      // their own and is not on one employer's jobs; shown as its own chip,
      // "Near Ohio (from your résumé)", one click to clear. The résumé place
      // already on the page is not the reader's choice, so a second résumé
      // replaces it.
      const placeSearch = resumePlaceFrom((td as { placeSearch?: unknown } | null)?.placeSearch);
      const ownedPlace = resumePlace && resumePlaceLive({ location, country, workMode }, resumePlace.applied) ? resumePlace.applied : null;
      // THE READER'S OWN SEARCH WINS (Check fit round 5): a typed query is a
      // stated intent, and the résumé's city added under it narrowed
      // "Softwareentwickler" to Seattle and showed nothing. The place goes
      // only with the résumé's own search, onto a box the reader left empty
      // (or where an earlier résumé's place is already on the page).
      if (placeSearch && (!qRef.current.trim() || ownedPlace) && !company && !landerCompany && !readerChosePlace({ location, country, remoteOnly, workMode }, ownedPlace)) {
        // THE RÉSUMÉ'S CITY BEFORE ITS STATE (2026-12-20), as Jobs for you and
        // the scan card search it: a Columbus nurse was shown all of Ohio.
        const { first, stateNext } = resumeSearchPlace(placeSearch, (td as { place?: unknown } | null)?.place) ?? { first: placeSearch, stateNext: null };
        setLocation(first.filter.location ?? "");
        setCountry(first.filter.country ?? "");
        if (first.filter.workMode === "remote") setWorkMode("remote");
        else if (ownedPlace?.workMode === "remote") setWorkMode((prev) => withoutMode(prev, "remote"));
        setResumePlace({ search: placeSearch, applied: first.filter, kind: first.kind, label: first.label, widened: false, stateNext });
      }
      // Never overwrite an intent the reader has already stated. A typed query
      // or an employer lander is a narrower ask than "my résumé", and fit
      // ranking still applies on top of whichever they chose. A FILTER IS AN
      // INTENT TOO (S14X-053): a field, a band or a country from a link was
      // typed over by the résumé's title. Kept, the filtered page is read with
      // descriptions (fitBrowseNeedsDescriptions) and ranked by fit, and the
      // caller says so.
      // THE BOX AS IT IS NOW, not as it was when this call began (S10-067):
      // a query typed while the terms loaded was typed over by the résumé's
      // title, because the closure still held the empty box.
      // The résumé place on the page is not a filter the reader set.
      const filtered = Object.keys(boardFilterBody(ownedPlace
        ? { ...filterState, location: ownedPlace.location ? "" : filterState.location, country: ownedPlace.country ? "" : filterState.country, workMode: ownedPlace.workMode ? withoutMode(filterState.workMode, "remote") : filterState.workMode }
        : filterState)).length > 0;
      if (terms.length > 0 && !qRef.current.trim() && !company && !landerCompany) {
        if (filtered) {
          fitKeptFilters.current = true;
          return "";
        }
        fitAwaitingPage.current = true; // before setQ: the gap opens the instant the query changes
        setQ(terms[0]);
        return terms[0];
      }
    } catch {
      // Retrieval is the upgrade, not the feature. A failure here leaves the
      // reader where the old code left everyone, and the caller's own copy
      // still describes what actually happened.
    }
    return "";
  };

  const handleBoardResumeFile = async (file: File) => {
    if (parsingResume) return;
    resumeDroppedRef.current = true;
    if (file.size > 10 * 1024 * 1024) {
      toast({ title: t("jobsPage.dropTooLarge", "That file is over 10 MB — export a lighter copy and try again."), variant: "destructive" });
      return;
    }
    setParsingResume(true);
    try {
      const name = file.name.toLowerCase();
      let text = "";
      if (file.type === "text/plain" || name.endsWith(".txt")) {
        // In the encoding it was saved in (S14X-283): a UTF-16 file read as
        // UTF-8 came back with a NUL beside every letter. Text that is still
        // not readable reads as nothing, and the too-short refusal below says so.
        const read = await readTextFile(file);
        text = read.garbled ? "" : read.text;
      } else {
        const fn = file.type === "application/pdf" || name.endsWith(".pdf") ? "parse-pdf" : "parse-docx";
        const fd = new FormData();
        fd.append("file", file);
        const { data: parsed, error } = await supabase.functions.invoke(fn, { body: fd });
        const p = parsed as { success?: boolean; text?: string } | null;
        if (error || !p?.text) {
          // A 429 is the network's daily parse budget, a 422 is a PDF with no
          // text layer; both were reported as "couldn't parse that file" and
          // routed to the same parser (audit 2026-09-03).
          const status = (error as { context?: { status?: number } } | null)?.context?.status;
          // A 422 NAMES THE FILE'S OWN PROBLEM (2026-12-20). A locked PDF, an
          // old .doc and a damaged file were all told "not enough text, try the
          // full scanner", which refuses the same file. Said as the scanner says it.
          if (status === 422) {
            const refused = await (error as { context?: Response }).context?.json?.().catch(() => null) as Record<string, unknown> | null | undefined;
            const copy = parseFailureCopy(t, refused);
            if (copy) { toast({ ...copy, variant: "destructive" }); return; }
          }
          throw new Error(status === 429 ? "rate_limited" : status === 422 ? "no_text" : "parse failed");
        }
        text = p.text;
      }
      text = text.trim();
      if (text.length < 100) {
        toast({ title: t("jobsPage.dropTooShort", "We couldn't read enough text from that file — try the full scanner instead."), variant: "destructive" });
        return;
      }
      adoptFitResume(text);
      try { sessionStorage.setItem("rb_board_resume", text); } catch { /* tab-only */ }
      fitAutoChecked.current = true;
      setResumeAvailable(true);
      setShowOrientation(false);
      // Ranking is switched on AFTER the retrieval below sets the query.
      // Measured with a request hook 2026-09-03: switched on here, the fit
      // effect fired immediately on the page already loaded — the newest 60
      // of the default browse — scored 60 nulls (no descriptions yet), and
      // only THEN did the résumé's query load and score again. A wasted call
      // against a function that fails under load half the time.

      // RANKING IS NOT FINDING, AND THIS GESTURE PROMISED FINDING — the one
      // copy of that step now lives in retrieveForResume above, because the
      // "For you" button needed the identical thing and had a second, weaker
      // implementation of it (namely: none).
      // Measured across four careers: mean fit 1.4-4.5 -> 11.6-17.1, and rows
      // scoring zero 7-14 of 20 -> 0-1.
      const searched = await retrieveForResume(text);

      awaitFitPage(searched);
      setFitRanking(true);
      if (!searched && fitKeptFiltersToast()) return;
      toast({
        title: searched
          ? t("jobsPage.dropParsedSearched", "Résumé loaded — finding {{role}} roles and ranking them by fit.", { role: searched })
          : t("jobsPage.dropParsedNoRole", "Résumé loaded — ranking what you're browsing by fit. Search a job title to widen it."),
      });
    } catch (e) {
      const reason = e instanceof Error ? e.message : "";
      toast({
        title: reason === "rate_limited"
          ? t("jobsPage.dropRateLimited", "Too many scans from this network for now — try again in an hour.")
          : reason === "no_text"
            ? t("jobsPage.dropTooShort", "We couldn't read enough text from that file — try the full scanner instead.")
            : t("jobsPage.dropFailed", "Couldn't parse that file. The full free scan handles trickier formats."),
        variant: "destructive",
      });
    } finally {
      setParsingResume(false);
    }
  };

  // ONE LOOKUP AT A TIME PER ACCOUNT (load-time round, 2026-12-24). The
  // auto-rank effect re-runs when the session object is replaced (the stored
  // session, then the refreshed one), and a second run started while the first
  // was still reading asked user_profiles and user_scans again for the same
  // answer. A call made while one for the same account is still on its way now
  // waits for it; once it answers the next call asks afresh as before.
  const fitResumeFlight = useRef<{ key: string; p: Promise<string | null> } | null>(null);
  const resolveFitResume = async (): Promise<string | null> => {
    if (fitResume.current) return fitResume.current;
    const key = session?.user?.id ?? "";
    const flying = fitResumeFlight.current;
    if (flying && flying.key === key) return flying.p;
    const p = resolveFitResumeNow().finally(() => {
      if (fitResumeFlight.current?.p === p) fitResumeFlight.current = null;
    });
    fitResumeFlight.current = { key, p };
    return p;
  };

  const resolveFitResumeNow = async (): Promise<string | null> => {
    if (fitResume.current) return fitResume.current;
    // 0) A résumé dropped directly on the board this session (the inline
    //    strip) — most immediate signal, survives reloads within the tab.
    try {
      const dropped = (sessionStorage.getItem("rb_board_resume") ?? "").trim();
      if (dropped.length >= 100) {
        adoptFitResume(dropped);
        return dropped;
      }
    } catch { /* storage blocked — fall through */ }
    // 0b) The résumé the reader chose to keep on this device ("Keep it for next time", 7 days).
    const kept = keptResume();
    if (kept) {
      adoptFitResume(kept);
      return kept;
    }
    // 1) The account's PINNED matching résumé — an explicit choice beats every
    //    implicit source (matching_* columns postdate typegen → untyped access).
    if (session) {
      try {
        const { data: prof } = await (supabase as unknown as { from: (t: string) => any })
          .from("user_profiles")
          .select("matching_scan_id, matching_resume_text")
          .eq("user_id", session.user.id)
          .maybeSingle();
        const pinnedText = ((prof?.matching_resume_text as string | null) ?? "").trim();
        if (pinnedText.length >= 100) {
          adoptFitResume(pinnedText);
          return pinnedText;
        }
        if (prof?.matching_scan_id) {
          const { data: pinned } = await (supabase as unknown as { from: (t: string) => any })
            .from("user_scans").select("resume_text").eq("id", prof.matching_scan_id).maybeSingle();
          const t = ((pinned?.resume_text as string | null) ?? "").trim();
          if (t.length >= 100) {
            adoptFitResume(t);
            return t;
          }
        }
      } catch { /* fall through to implicit sources */ }
    }
    // 2) This session's fresh scan stash.
    try {
      const stashed = sessionStorage.getItem("rb_resume_for_fit");
      if (stashed && stashed.length >= 100) {
        adoptFitResume(stashed);
        return stashed;
      }
    } catch { /* ignore */ }
    // 3) Latest scan (the long-standing default).
    if (session) {
      const { data } = await (supabase as unknown as { from: (t: string) => any })
        .from("user_scans")
        .select("resume_text")
        .not("resume_text", "is", null)
        .order("created_at", { ascending: false })
        .limit(1);
      const text = data?.[0]?.resume_text;
      if (typeof text === "string" && text.length >= 100) {
        adoptFitResume(text);
        return text;
      }
    }
    return null;
  };

  const toggleFitRanking = async () => {
    // Any manual interaction hands control to the user for the rest of the
    // session — auto-enable must never fight a deliberate choice.
    fitAutoChecked.current = true;
    if (fitRanking) {
      setFitRanking(false);
      return;
    }
    const resume = await resolveFitResume();
    if (!resume) {
      toast({
        title: t("jobsPage.fitNeedsResumeTitle", "Scan your resume first"),
        description: t("jobsPage.fitNeedsResume", "Run the free scan (or save a resume version in your account) and the board can rank every posting against it."),
      });
      navigate("/resume-checker#upload");
      return;
    }
    // THE SAME RETRIEVAL THE RÉSUMÉ DROP DOES. Without it this button only
    // re-ordered the recency page, which is the one page that cannot be
    // scored — "For you" was the mode guaranteed to show nothing personal.
    const searched = await retrieveForResume(resume);
    // Nothing to search: the refetch this toggle triggers asks for scoreable
    // rows instead (hasDescription, below), and the fit effect must wait for
    // THAT page rather than spending a scoring call on the recency page still
    // on screen — the same wasted call the drop measured and fixed.
    awaitFitPage(searched);
    setFitRanking(true);
    // The search box visibly changes under the reader's hands, so say why.
    if (searched) {
      toast({ title: t("jobsPage.fitSearchedRole", "Finding {{role}} roles — what your résumé is for — and ranking them by fit.", { role: searched }) });
    } else fitKeptFiltersToast();
  };

  // Score whatever's loaded whenever ranking is on.
  useEffect(() => {
    // NOT WHILE A NEW PAGE IS IN FLIGHT. Moving setFitRanking(true) after
    // setQ (.31) did not stop the first batch scoring the OLD page — this
    // effect keys on `jobs`, which is still the previous list when ranking
    // flips on, and only the résumé's page arriving changes it. Measured with
    // a request hook after .31 deployed: fit-batch fired once on the stale
    // page (3 of 20 scored) before the founder list loaded. `refreshing` is
    // true from the moment the offset-0 fetch starts until it lands, so this
    // waits for the page the reader actually asked for; the arrival of that
    // page changes `jobs`, which re-runs the effect.
    //
    // THE OPEN POSTING IS SCORED WITH THE LIST (MATCH-01). A posting opened by
    // its link (a fit-alert mail's View, a shared ?job=) is the detail job and
    // is in no loaded page, so it was in no batch: its panel said "Scoring
    // this posting against your resume…" for as long as it stayed open. Its
    // id leads the batch, and the effect re-runs when the open posting changes.
    const linked = detailJob && !jobs.some((j) => j.id === detailJob.id) ? detailJob.id : null;
    if (!fitRanking || (jobs.length === 0 && !linked) || refreshing || fitAwaitingPage.current) return;
    // Inside the allowance's window nothing is asked (S14X-294).
    if (fitLimited && Date.now() < fitLimited.until) return;
    // Not scored, and not already asked for (MATCH-M1, at fitInFlight).
    const flight = fitInFlight.current;
    const answeredOrAsked = (id: string) => id in fits || flight.has(id);
    const unscored = jobs.filter((j) => !answeredOrAsked(j.id)).map((j) => j.id);
    // The open posting leads the first batch: it is the one being read.
    if (linked && !answeredOrAsked(linked)) unscored.unshift(linked);
    if (unscored.length === 0) return;
    // Claimed before the first await, so a re-run in the same tick sees them.
    for (const id of unscored) flight.add(id);
    (async () => {
      setFitLoading(true);
      try {
        const resume = await resolveFitResume();
        if (!resume) return;
        // A FAILED SCORING RUN USED TO LOOK EXACTLY LIKE A SUCCESSFUL ONE.
        //
        // This destructured only `{ data }`, so when the edge function returned
        // `{"code":"WORKER_RESOURCE_LIMIT","message":"Function failed due to not
        // having enough compute resources"}` the payload simply had no `fits`
        // key, every score stayed undefined, and nothing anywhere said so. The
        // board went on rendering "ordered by fit to your résumé" over an
        // unchanged list. Measured live: one landing page scored 5 of 60, and a
        // 60-id batch that returned WORKER_RESOURCE_LIMIT scored 60/60 on retry
        // — so this is a transient the user should be told about, not a
        // permanent limit, and silently swallowing it turns a retryable blip
        // into "the fit feature does nothing".
        let failed = 0;
        // TWENTY, NOT SIXTY. Measured 2026-09-03 against production: a 60-id
        // batch failed 2 of 4 calls with WORKER_RESOURCE_LIMIT (the scorer runs
        // inside the job-board function, co-tenant with the ingest that has
        // been exhausting that worker pool), and the page showed "60 postings
        // could not be scored just now" to a reader who had done everything
        // right. Twenty succeeded 2 of 2 at ~1.7s. Three small calls beat one
        // that dies half the time.
        for (let i = 0; i < unscored.length; i += FIT_BATCH) {
          // A RÉSUMÉ CAN BE REPLACED MID-RUN. Three small calls take seconds,
          // and a drop landing inside them clears the scores this loop is
          // about to merge back in — repopulating the board with the OLD
          // résumé's numbers a moment after they were correctly thrown away.
          // Compared against the résumé itself rather than a second counter,
          // so there is nothing to keep in step.
          if (fitResume.current !== resume) return;
          const ids = unscored.slice(i, i + FIT_BATCH);
          // Asked again (a Try again, or the allowance's window ended): no
          // longer held. A batch none of whose ids is held changes nothing.
          setFitHeld((prev) => {
            if (!ids.some((id) => id in prev)) return prev;
            const n = { ...prev };
            for (const id of ids) delete n[id];
            return n;
          });
          const { data, error } = await supabase.functions.invoke("job-fit", {
            // `rank`: the board's own ranking, which job-fit never lets spend the row a reader's Check fit uses.
            body: { action: "fit-batch", resumeText: resume, ids: unscored.slice(i, i + FIT_BATCH), rank: true },
          });
          const payload = data as { fits?: Record<string, number | null>; unscored?: Record<string, unknown>; missing?: Record<string, string[]>; matched?: Record<string, string[]>; code?: string } | null;
          // No `fits` key is a failure, whether or not the transport errored —
          // the function can return 200 with an error body.
          if (error || !payload?.fits) {
            const { status, body } = error ? await refusalOf(error) : { status: null, body: null };
            if (status === 429) {
              // The allowance, not a blip: this batch and every later one
              // wait for the window, and the loop stops asking.
              const rest = unscored.slice(i);
              const day = body?.window === "24h";
              setFitLimited({
                message: typeof body?.message === "string" ? body.message : null,
                limit: typeof body?.limit === "number" ? body.limit : null,
                window: day ? "24h" : "1h",
                until: Date.now() + (day ? 24 : 1) * 3_600_000,
              });
              setFitHeld((prev) => { const n = { ...prev }; for (const id of rest) n[id] = "limit"; return n; });
              break;
            }
            failed += Math.min(FIT_BATCH, unscored.length - i);
            setFitHeld((prev) => { const n = { ...prev }; for (const id of ids) n[id] = "failed"; return n; });
            continue;
          }
          // AN ID THE SCORER LEFT OUT IS ANSWERED TOO (MATCH-01). job-fit
          // answers only for the rows it finds; an id it holds no row for was
          // in neither map, stayed undefined, and was asked for again on
          // every later run while its panel went on spinning. It is a null
          // with its own reason: no score, and none coming.
          const answered: Record<string, number | null> = { ...payload.fits };
          const why: Record<string, BoardFitWhy> = {};
          if (payload.unscored && typeof payload.unscored === "object") {
            for (const [id, r] of Object.entries(payload.unscored)) if (r === "no_description" || r === "no_recognised_terms" || r === "no_resume_terms") why[id] = r;
          }
          for (const id of ids) if (!(id in answered)) { answered[id] = null; why[id] = "not_found"; }
          setFits((prev) => ({ ...prev, ...answered }));
          if (Object.keys(why).length > 0) setFitWhy((prev) => ({ ...prev, ...why }));
          setFitHeld((prev) => {
            const n = { ...prev };
            for (const id of Object.keys(answered)) delete n[id];
            return n;
          });
          if (payload?.missing) setMisses((prev) => ({ ...prev, ...payload.missing }));
          if (payload?.matched) setHits((prev) => ({ ...prev, ...payload.matched }));
        }
        if (fitResume.current !== resume) return;
        setFitFailedCount(failed);
      } finally {
        // Answered, refused or abandoned: no longer in flight. The spinner
        // stays for any other run's ids (the set is the current résumé's).
        for (const id of unscored) flight.delete(id);
        setFitLoading(fitInFlight.current.size > 0);
      }
    })();
    // fitResumeGen is what makes a SECOND résumé re-score. `jobs` used to be
    // the only trigger, and a second résumé changes it only when it also
    // changes the query — so dropping another file for the same role, or any
    // file while the reader has typed a query of their own, left the whole
    // board scored against the file they had replaced.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitRanking, jobs, refreshing, fitRetry, fitResumeGen, fitLimited, detailJob?.id]);

  // Fit-first by default: the moment we can tell there's a resume to score
  // against (a fresh scan stashed this session, or the signed-in user's latest
  // scan), turn ranking on automatically so the board opens personalized — no
  // extra click. We only *lock* auto-management once a resume is actually found
  // (or the user manually toggles), so a null->signed-in session transition
  // still gets a shot at the DB lookup rather than being pre-empted by the
  // first, session-less run.
  useEffect(() => {
    if (fitAutoChecked.current || fitRanking) return;
    let cancelled = false;
    (async () => {
      const resume = await resolveFitResume();
      if (cancelled) return;
      setResumeAvailable(!!resume); // drives the "For you" upsell banner
      if (!resume) return; // no resume yet — stay unlocked, retry when session lands
      fitAutoChecked.current = true;
      // THE THIRD DOOR, and the one the screenshot came through. A visitor who
      // already has a résumé — the free-scan handoff, a returning tab, a
      // signed-in account — never touches the drop panel or the "For you"
      // button: this effect turns ranking on for them as they arrive. It used
      // to do that and nothing else, so the board ranked the recency page,
      // which is the one page that cannot be scored, and told them "not ranked
      // — no posting on this page could be scored yet". They are also the only
      // visitors for whom the drop panel is hidden (it renders under
      // `resumeAvailable === false`), so the one path that retrieved was
      // unreachable to exactly the people this effect serves.
      const searched = await retrieveForResume(resume);
      if (cancelled) return;
      awaitFitPage(searched);
      setFitRanking(true);
      // The search box fills itself as they land, so say why.
      if (searched) {
        toast({ title: t("jobsPage.fitSearchedRole", "Finding {{role}} roles — what your résumé is for — and ranking them by fit.", { role: searched }) });
      } else fitKeptFiltersToast();
    })();
    return () => { cancelled = true; };
    // session gates the DB lookup inside resolveFitResume; re-run when it lands.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  // Batch-fetch the fill curve for the visible company tokens (one lookup each,
  // deduped via a ref so a missing RPC or repeat tokens never loop).
  //
  // NEVER FOR A BOARD NAME TWO HIRING SYSTEMS SHARE. The curve is keyed by
  // token, so on such a token it pools both boards' closures into one record,
  // and the page that says it "shows no employer facts here" printed a badge
  // and a count built from two employers. With no row the card's slot and the
  // detail pane's line render nothing, and the filter names the token as shared.
  //
  // IN SCREEN ORDER, AND KEPT WHILE THE BOARD IS OPEN (S12-016). The RPC's
  // cost grows with the employers asked, so one call for the whole page made
  // the first card's badge wait for the last employer's record. The first call
  // carries the first screen's employers and the rest follow one call at a
  // time; an employer answered inside the TTL is drawn from the route
  // wrapper's memo, so a board page remounted for (an employer page, then
  // Back) does not ask again (src/lib/board-curve-memo.ts).
  useEffect(() => {
    // A crawler's cards carry no employer badge (the slot a curve not yet
    // answered leaves empty), unless the "Actively hiring" filter needs them.
    if (!employerSignalsWanted) { setHealthPending(false); return; }
    const unasked = Array.from(new Set(jobs.map((j) => j.token).filter((x): x is string => !!x && !isCollidedToken(x))))
      .filter((tok) => !healthAttempted.current.has(tok))
      .slice(0, 200);
    const kept = cachedCurves(curveMemo, unasked);
    if (kept.size > 0) {
      kept.forEach((_, tok) => healthAttempted.current.add(tok));
      setCurveByToken((prev) => {
        const next = { ...prev };
        kept.forEach((row, tok) => { if (row) next[tok] = normaliseCurve(row as unknown as FillCurve); });
        return next;
      });
    }
    const batch = unasked.filter((tok) => !kept.has(tok));
    // Nothing left to ask for: every visible token has been attempted, so the
    // pending flag must clear here as well as on the response. A run whose
    // fetch was cancelled by a `jobs` change leaves its tokens marked attempted,
    // and without this the next run would take this branch and strand
    // healthPending at true — the disclosure that names the gap would then never
    // render, which is the exact silence this change exists to end.
    if (batch.length === 0) { setHealthPending(false); return; }
    batch.forEach((t) => healthAttempted.current.add(t));
    // A failure here used to vanish: badges simply did not render and the
    // "Actively hiring" filter quietly matched nothing, with the page giving no
    // sign anything was missing. Measured non-deterministic at the batch size
    // this very effect sends (26 tokens: 500 at 15.8s, then 200 at 7.1s on
    // retry). Absent data must read as absent, not as "no employer is hiring".
    setHealthFailed(false);
    setHealthPending(true);
    let cancelled = false;
    // A CANCELLED BATCH MUST NOT LEAVE ITS TOKENS MARKED ASKED. The tokens went
    // into healthAttempted above so a re-render cannot re-ask for them; they
    // came back out only inside giveUp(), which early-returns when cancelled.
    // So a `jobs` change during the measured 7-16s read — one "Load more", one
    // dismissal, one new search — threw the response away AND kept its 60
    // tokens marked attempted for the rest of the session. Those employers then
    // had no curve row that could ever arrive, and with the third state shipped
    // that silence became a stated sentence: the filter would set them aside and
    // tell the reader we hold no closure record for them, when in fact we
    // fetched it and discarded it. `settled` is the difference between a read
    // that answered and a read that was abandoned.
    let settled = false;
    // A FAILED RPC IS NOT AN EMPTY MARKET, AND supabase-js DOES NOT THROW ONE.
    // PostgREST answers a missing function with PGRST202/404 and the client
    // RESOLVES with { data: null, error } — it does not reject — so the catch
    // below never ran and `healthFailed` stayed false. That hole was inert
    // while this called a function that existed; the frontend here deploys
    // ahead of its migrations, so there is now a real window in which
    // get_company_fill_curve is absent. In that window every badge and chip
    // vanished, "Actively hiring" matched nothing, and the board captioned the
    // emptiness "No proven-active companies" — a claim about employers, made
    // out of our own outage. `error` is read explicitly, and the batch's tokens
    // are released from the dedupe ref so the next render retries instead of
    // caching the failure for the session.
    const giveUp = () => {
      if (cancelled) return;
      setHealthFailed(true);
      setHealthPending(false);
      settled = true;
      batch.forEach((tok) => healthAttempted.current.delete(tok));
    };
    (async () => {
      try {
        for (const chunk of curveChunks(batch)) {
          const { data, error } = await (supabase as unknown as {
            rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;
          }).rpc("get_company_fill_curve", { p_tokens: chunk });
          if (cancelled) return;
          if (error || !Array.isArray(data)) { giveUp(); return; }
          rememberCurves(curveMemo, chunk, data);
          setCurveByToken((prev) => {
            const next = { ...prev };
            for (const row of data as FillCurve[]) {
              if (row?.company_token) next[row.company_token] = normaliseCurve(row);
            }
            return next;
          });
        }
        settled = true;
        setHealthPending(false);
      } catch { giveUp(); }
    })();
    return () => {
      cancelled = true;
      // Only an ANSWERED read keeps its tokens. An abandoned one hands them
      // back so the next run asks again — see `settled` above.
      if (!settled) batch.forEach((tok) => healthAttempted.current.delete(tok));
    };
  }, [jobs, curveMemo, employerSignalsWanted]);

  // THE OTHER HALF, FETCHED THE SAME WAY: get_company_growth for the visible
  // tokens, batched, deduped, cancel-safe. Same cap, same `settled` rule (only
  // an ANSWERED read keeps its tokens), same explicit read of `error`, because
  // every reason the curve effect gives for each of those applies here
  // unchanged. A row per token asked comes back, so a missing row means we
  // did not ask — never that the board did not grow.
  useEffect(() => {
    // Not for a crawler either, unless the filter needs it (see the curve).
    if (!employerSignalsWanted) { setGrowthPending(false); return; }
    // Not for a shared board name either, for the same reason as the curve.
    const batch = Array.from(new Set(jobs.map((j) => j.token).filter((x): x is string => !!x && !isCollidedToken(x))))
      .filter((tok) => !growthAttempted.current.has(tok))
      .slice(0, 200);
    if (batch.length === 0) { setGrowthPending(false); return; }
    batch.forEach((t) => growthAttempted.current.add(t));
    setGrowthFailed(false);
    setGrowthPending(true);
    let cancelled = false;
    let settled = false;
    const giveUp = () => {
      if (cancelled) return;
      setGrowthFailed(true);
      setGrowthPending(false);
      settled = true;
      batch.forEach((tok) => growthAttempted.current.delete(tok));
    };
    (async () => {
      try {
        const { data, error } = await (supabase as unknown as {
          rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;
        }).rpc("get_company_growth", { p_tokens: batch });
        if (cancelled) return;
        if (error || !Array.isArray(data)) { giveUp(); return; }
        setGrowthByToken((prev) => {
          const next = { ...prev };
          for (const row of data as GrowthRow[]) {
            if (row?.company_token) next[row.company_token] = normaliseGrowth(row);
          }
          return next;
        });
        settled = true;
        setGrowthPending(false);
      } catch { giveUp(); }
    })();
    return () => {
      cancelled = true;
      if (!settled) batch.forEach((tok) => growthAttempted.current.delete(tok));
    };
  }, [jobs, employerSignalsWanted]);

  // A FOURTH OBSERVED FACT, KEPT APART FROM THE THREE VERDICTS ABOVE. The
  // newest qualifying layoff filing per visible employer, one row per token
  // asked, fetched by the same batching rules as the curve and the growth
  // row and read by nothing that decides the badge: it is printed beside
  // "Actively hiring" as a filing -- filer, date, count, link -- and never
  // folded into it. The employer page reads every qualifying filing for its
  // one token. Both readers, their hide rules and the copy live in
  // LayoffFilingLine.tsx.
  //
  // Neither is asked about a token two hiring systems carry: a filing matched
  // to that token cannot be told apart between the two employers behind it,
  // and an absent filing is never read as "none" (every surface already says so).
  // A crawler is asked about no filing: the chip is decoration to it.
  const layoffFilingOf = useEmployerLayoffFilings(crawlerVisit ? [] : jobs.map((j) => (isCollidedToken(j.token) ? null : j.token)));
  const landerLayoffFilings = useEmployerLayoffFilingsAll(landerCollision ? null : landerCompany);

  /** THE PAGE'S ONE READING OF THE CLOSURE RECORD. Three answers, and every
   *  surface below branches on all three — see hiringRecordVerdict for why the
   *  third one exists and what it cost to not have it. */
  const hiringRecordOf = useCallback(
    (tok?: string | null): HiringRecordVerdict =>
      gatedVerdict(tok ? curveByToken[tok] : undefined),
    [curveByToken],
  );
  /** Which unknown a closure verdict is, where it is not "no record": a record
   *  the shared gate withholds, or a board name two hiring systems share (no
   *  employer fact is read for those at all). */
  const closureUnknownKindOf = useCallback(
    (tok?: string | null): ClosureUnknownKind | null => {
      if (!tok) return null;
      if (isCollidedToken(tok)) return "shared";
      return gatedVerdict(curveByToken[tok]) === "unknown" && withheldReason(curveByToken[tok]) !== null ? "withheld" : null;
    },
    [curveByToken],
  );
  /** THE PAGE'S ONE READING OF THE GROWTH ROW: the row itself, so a surface can
   *  print the dates and counts, and growthVerdict / growthUnknownReason read
   *  the verdict out of it. No surface reads `verdict` bare. */
  const growthOf = useCallback(
    (tok?: string | null): GrowthRow | undefined => (tok ? growthByToken[tok] : undefined),
    [growthByToken],
  );
  /** The combined answer for one employer, through activelyHiringVerdict and
   *  nothing else. */
  const hiringSignalOf = useCallback(
    (tok?: string | null): ActivelyHiringVerdict =>
      activelyHiringVerdict(hiringRecordOf(tok), growthVerdict(growthOf(tok))),
    [hiringRecordOf, growthOf],
  );

  /** Kept, and kept to ONE meaning: the positive combined verdict and nothing
   *  else. It is a convenience over hiringSignalOf, never a second definition
   *  of the bar — and because it is a boolean it may only ever gate a POSITIVE
   *  render. Any site that needs to know what the false side meant must call
   *  hiringSignalOf (or the two halves), which is why the guard enumerates all
   *  of these names. */
  const isActivelyHiring = useCallback(
    (tok?: string) => hiringSignalOf(tok) === "positive",
    [hiringSignalOf],
  );

  /** The filter's three piles, computed once over BOTH halves. `setAside` is
   *  the exclusion the copy under the results states out loud, and it now
   *  carries which half was unread and, for growth, why. */
  const hiringPartition = useMemo(
    () => partitionByHiringSignal(jobs, hiringRecordOf, growthOf, closureUnknownKindOf),
    [jobs, hiringRecordOf, growthOf, closureUnknownKindOf],
  );
  /** Both reads in flight or one: the finding half of the disclosure waits for
   *  BOTH, because a sentence about employers may only be said about a read
   *  that finished, and there are two reads now. */
  const signalPending = healthPending || growthPending;

  /** WHY A GROWTH READING IS UNKNOWN, as one sentence, for every tooltip and
   *  clause on the page. Every branch names OUR gap; no branch says or implies
   *  the employer is not hiring, and the cause is only ever the RPC's own
   *  reason — never a guess about the board. */
  const growthWhy = useCallback((reason: GrowthUnknownReason | null): string => {
    switch (growthReasonFamily(reason ?? "unread")) {
      case "read": return t("jobsPage.growthWhyRead", "we could only read part of this board, or the read failed, on at least one day of the window");
      case "series": return t("jobsPage.growthWhySeries", "our own daily series has a gap inside the window");
      case "tooNew": return t("jobsPage.growthWhyTooNew", "we have tracked this board for fewer than {{minTenure}} days", { minTenure: GROWTH_MIN_TENURE_DAYS });
      case "tooSmall": return t("jobsPage.growthWhyTooSmall", "this board served fewer than {{minBaseline}} roles at the start of the window — too few for a rate", { minBaseline: GROWTH_MIN_BASELINE_SERVED });
      case "replaced": return t("jobsPage.growthWhyReplaced", "more roles left this board during the window than it served at the start — its listings changed under us, so the two counts are not the same pool");
      case "excluded": return t("jobsPage.growthWhyExcluded", "we set this board aside ourselves");
      default: return t("jobsPage.growthWhyUnread", "the read has not finished, or did not answer");
    }
  }, [t]);
  /** The figures a growth sentence prints: OUR two observation dates in the
   *  reader's language, the two served counts, and the rate as whole percent. */
  const growthFigures = useCallback((g: GrowthRow) => ({
    latest: fmtCount(g.latest_served ?? 0),
    baseline: fmtCount(g.baseline_served ?? 0),
    latestDay: dayLabel(g.latest_day, i18n.language),
    baselineDay: dayLabel(g.baseline_day, i18n.language),
    pct: growthPct(g),
  }), [i18n.language]);
  /** THE BADGE'S TOOLTIP, BUILT IN ONE PLACE: which half admitted THIS employer
   *  (the figures behind it), then the shared basis sentence that states both
   *  halves, the window and the bars, and what neither is. Every "Actively
   *  hiring" badge on the page renders through this, so the label never
   *  stands on a surface without its basis. */
  const hiringBadgeTip = useCallback((closes: HiringRecordVerdict, growth: GrowthVerdict, curve: FillCurve | null | undefined, g: GrowthRow | null | undefined): string => {
    const by = admittedBy(closes, growth);
    const basis = t("jobsPage.hiringBadgeTip3", "“Actively hiring” here means either of two things observed on an employer's own board: we watched at least {{min}} of their roles come off the board in the last {{days}} days and stay off, or the board served at least {{minNet}} more roles — at least {{minRate}}% more — than {{gdays}} days earlier, counted from our own daily observation on days we read it in full. A takedown is not a hire — a filled role, a cancelled one and a withdrawn one look identical from here — and more roles served is roles opened net of roles that came down, on one board, never a headcount.", { min: ACTIVELY_HIRING_MIN_CLOSED, days: ACTIVELY_HIRING_WINDOW_DAYS, minNet: GROWTH_MIN_NET_ADD, minRate: Math.round(GROWTH_MIN_RATE * 100), gdays: GROWTH_WINDOW_DAYS });
    const n = curve?.filled_roles_90d ?? 0;
    const lead = by === "both" && g
      ? t("jobsPage.hiringAdmittedBoth", "This one clears both halves: we watched {{n}} of its roles come off the board in the last {{days}} days and stay off, and its board served {{latest}} roles on {{latestDay}} against {{baseline}} on {{baselineDay}} — {{pct}}% more, counted from our own daily observation.", { n, days: ACTIVELY_HIRING_WINDOW_DAYS, ...growthFigures(g) })
      : by === "grew" && g
        ? t("jobsPage.hiringAdmittedGrew", "This one: its board served {{latest}} roles on {{latestDay}} against {{baseline}} on {{baselineDay}} — {{pct}}% more, counted from our own daily observation.", growthFigures(g))
        : t("jobsPage.hiringAdmittedCloses", "This one: we watched {{n}} of its roles come off the board in the last {{days}} days and stay off.", { n, days: ACTIVELY_HIRING_WINDOW_DAYS });
    return `${lead} ${basis}`;
  }, [t, growthFigures]);

  useEffect(() => { jobsCount.current = jobs.length; }, [jobs]);

  const displayJobs = useMemo(() => {
    // THE FILTER KEEPS THE POSITIVE VERDICT ONLY — that is what it is for — but
    // the rows it drops are no longer thrown away unlabelled: hiringPartition
    // holds the unknown pile, and the disclosure beside the results counts it.
    // A `.filter()` here is what made a 59% exclusion invisible.
    let list = activelyHiringOnly ? hiringPartition.shown : jobs;
    if (dismissedIds.size > 0) list = list.filter((j) => !dismissedIds.has(j.id));
    // The my-jobs views, applied with the dismissals because they are the same
    // kind of thing: a local narrowing of rows the server already sent.
    if (savedOnly) list = list.filter((j) => savedIds.has(j.id));
    // THE OPEN POSTING IS EXEMPT. openDetail writes the id into viewedIds (and
    // localStorage) the instant a card is clicked, so without this the row the
    // reader just opened disappears from the list behind the panel they are
    // reading — and closing the panel leaves them somewhere else entirely.
    if (hideViewed) list = list.filter((j) => !viewedIds.has(j.id) || j.id === detailJob?.id);
    if (hideApplied) list = list.filter((j) => !appliedIds.has(j.id));
    // Instant search: from the first keystroke until the server result for the
    // typed q/location lands, the visible list filters locally on the same
    // substring semantics — typing feels immediate, the server result (which
    // also matches department) replaces it moments later.
    if (q !== servedQuery.current.q || location !== servedQuery.current.location) {
      const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
      const locTerm = location.trim().toLowerCase();
      if (terms.length > 0 || locTerm) {
        const filtered = list.filter((j) => {
          const hay = `${j.title} ${j.company}`.toLowerCase();
          return terms.every((t) => hay.includes(t)) && (!locTerm || (j.location ?? "").toLowerCase().includes(locTerm));
        });
        // Only narrow when the loaded page actually contains matches — flashing
        // "no results" while the real query is still in flight would be a lie.
        if (filtered.length > 0) list = filtered;
      }
    }
    // A MISSING SCORE IS A DATA GAP, NOT A BAD MATCH.
    //
    // This was `(fits[b.id] ?? -1) - (fits[a.id] ?? -1)`, which sorts every
    // UNSCORED posting below every scored one — including below a posting that
    // scored 0. A posting is unscored when the employer publishes no description
    // we store, which says nothing whatever about the candidate's fit. Result:
    // an unscored Senior Software Engineer ranked beneath a 0%-fit warehouse
    // role, under a header claiming the list was ordered by fit.
    //
    // Now a stable partition: scored rows rise in descending score, unscored
    // rows keep their existing relevance/recency order behind them. Array.sort
    // is stable in every engine we target, so the second group is untouched.
    if (fitRanking) {
      // THE RÉSUMÉ FLOW (match bench 2026-12-19): on the search the résumé
      // ran, description-only filler is left out (resumeDescriptionDropped
      // says how many), and the seniority reorder applies whenever ranking is
      // against a résumé whose years we read. Same stable scored-then-unscored
      // partition as before.
      const resumeSearch = fitTerms.length > 0 && fitTerms[0] === q.trim();
      const ordered = resumeFlowOrder(resumeSearch ? list : list.map((j) => ({ ...j, matchScope: undefined }) as BoardJob), fits, resumeYearsRead, fitTerms[0] ?? "");
      if (resumeSearch) list = ordered.list;
      else {
        const byId = new Map(list.map((j) => [j.id, j]));
        list = ordered.list.map((j) => byId.get(j.id) as BoardJob);
      }
    }
    // The posting a fit check was opened on stays first while the search its
    // résumé ran is on screen (closeFitCheck): adding a résumé never loses it.
    if (fitPinned && q.trim() === fitPinned.q && !dismissedIds.has(fitPinned.job.id)) {
      list = [fitPinned.job, ...list.filter((j) => j.id !== fitPinned.job.id)];
    }
    return list;
  }, [jobs, fitRanking, fits, activelyHiringOnly, hiringPartition, dismissedIds, refreshing, q, location,
    savedOnly, hideViewed, hideApplied, savedIds, appliedIds, viewedIds, detailJob?.id, fitTerms, resumeYearsRead, fitPinned]);

  // How many rows the résumé flow left out as description-only matches, for the line that says so.
  const resumeDescriptionDropped = useMemo(() => {
    if (!fitRanking || !(fitTerms.length > 0 && fitTerms[0] === q.trim())) return 0;
    return resumeFlowOrder(jobs, {}, null).droppedDescriptionOnly;
  }, [fitRanking, fitTerms, q, jobs]);

  // WHAT THE THREE MY-JOBS VIEWS TOOK OFF THE PAGE, counted so the results
  // line can say so. Saved / Hide viewed / Hide applied narrow rows the server
  // already sent — the same kind of thing as a dismissal, which has printed
  // "{{count}} hidden" beside the results since it shipped — but they said
  // nothing, so a page of forty rows read "Showing 3 matching openings" with
  // no trace of the 37 the reader's own toggles removed. Same base as
  // displayJobs (after the hiring filter and the dismissals, whose exclusions
  // are already disclosed on their own), same three predicates, in the same
  // order; a row several toggles would each drop is counted once.
  const hiddenByViews = useMemo(() => {
    if (!savedOnly && !hideViewed && !hideApplied) return { n: 0, views: [] as Array<"saved" | "viewed" | "applied"> };
    let base = activelyHiringOnly ? hiringPartition.shown : jobs;
    if (dismissedIds.size > 0) base = base.filter((j) => !dismissedIds.has(j.id));
    const kept = base.filter((j) =>
      (!savedOnly || savedIds.has(j.id))
      && (!hideViewed || !viewedIds.has(j.id) || j.id === detailJob?.id)
      && (!hideApplied || !appliedIds.has(j.id)));
    const views: Array<"saved" | "viewed" | "applied"> = [];
    if (savedOnly) views.push("saved");
    if (hideViewed) views.push("viewed");
    if (hideApplied) views.push("applied");
    return { n: base.length - kept.length, views };
  }, [jobs, activelyHiringOnly, hiringPartition, dismissedIds, savedOnly, hideViewed, hideApplied, savedIds, appliedIds, viewedIds, detailJob?.id]);

  // De-dupe near-identical postings: the same role cross-posted across locations
  // (same company + same title) collapses into ONE card with a "+N more locations"
  // expander. Nothing is deleted — every posting is a real, distinct opening and
  // stays applyable inside the group; this only stops it flooding the list.
  // Countries visible in the rows we already hold. Used only when the facet RPC
  // fails; no counts are shown for these, because we genuinely do not know them.
  const fallbackCountries = useMemo(
    () => Array.from(new Set(jobs.map((j) => j.country).filter((c): c is string => !!c))).sort(),
    [jobs],
  );
  // May the country picker still print get_country_facet's numbers? See
  // countryCountsStillTrue for why the answer is "only while nothing but the
  // country selection is narrowing the board".
  //
  // ONE evaluation per render, not one per option: boardFilterBody allocates
  // and walks an object, and asking it inside the options map meant forty of
  // those on every render of the controls row, plus two more for the tooltip.
  const countryCountsShown = useMemo(
    () => countryCountsStillTrue(boardFilterBody(filterState)),
    [filterState],
  );
  // The employer typeahead's twin of it (companyCountsStillTrue).
  const companyCountsShown = useMemo(
    () => companyCountsStillTrue(boardFilterBody(filterState)),
    [filterState],
  );

  /**
   * Weave employers together on the DEFAULT browse only.
   *
   * Off whenever the reader has expressed an intent the weave would fight:
   *  - a company filter or a /jobs/company lander — they asked for one employer
   *  - salary sort or fit ranking — an explicit ordering, and reordering it
   *    would make the sort label false
   *  - a search query — relevance order is the answer to what they typed
   * Freshness/recency browsing stays woven, which is the case that was broken.
   *
   * `q.trim()`, THE SAME TEST AS EVERY OTHER READER OF "IS THERE A QUERY" on this
   * ordering path — the request body, the sort select's option, discoveredView,
   * the undated-tail disclosure and the claim chain's relevance arm. On the raw
   * string this state disagreed with the page it describes: boardFilterBody drops
   * a whitespace-only `q`, so `?q=%20%20` is served by the SQL path, where the
   * weave is unconditional for every non-salary page (`if (!sortSalary)
   * grouped.jobs = interleaveByCompany(grouped.jobs)`) — and this const said
   * false, so the page printed the NON-woven claim over a woven page. One state,
   * two answers, which is the defect class rather than an edge case.
   */
  const interleaveEmployers =
    !company && !landerCompany && !q.trim() && sortMode !== "salary" && !fitRanking;

  const groupedJobs = useMemo(() => {
    const map = new Map<string, { primary: BoardJob; siblings: BoardJob[]; postings: number }>();
    const order: Array<{ primary: BoardJob; siblings: BoardJob[]; postings: number }> = [];
    // Drop repeated ids BEFORE grouping. Pages are appended, and the corpus
    // shifts under a paginating reader (the cap deletes, ingest inserts), so the
    // same posting can legitimately arrive twice — measured up to 14 repeats per
    // 240 appended rows. Grouping keys on company+title, so a duplicate id
    // became a phantom "+1 more locations" sibling AND inflated both the
    // "Showing N" line and the load-more gate. One posting, one card.
    const seenIds = new Set<string>();
    for (const j of displayJobs) {
      if (seenIds.has(j.id)) continue;
      seenIds.add(j.id);
      // The country rides the key (S11-005): a card never holds two countries' postings.
      const key = `${(j.token ?? j.company).toLowerCase()}|${j.title.trim().toLowerCase()}|${(j.country ?? "").toUpperCase()}`;
      let g = map.get(key);
      if (g) {
        g.siblings.push(j);
      } else {
        g = { primary: j, siblings: [] as BoardJob[], postings: 0 };
        map.set(key, g);
        order.push(g);
      }
      // POSTINGS, NOT CARDS (S11-005): a card the server folded stands for
      // postingCount requisitions, and "Showing N of M" compares N with a total
      // of postings. Counted as cards it printed "Showing 21 of 234" over a
      // page that held all 234.
      g.postings += Math.max(1, j.postingCount ?? 1);
      // The server's folded postings, each openable under this card. One the
      // reader already holds as its own row is not listed twice, nor counted.
      for (const s of j.siblings ?? []) {
        if (!s?.id || seenIds.has(s.id)) { if (s?.id) g.postings = Math.max(1, g.postings - 1); continue; }
        seenIds.add(s.id);
        g.siblings.push({
          ...j,
          id: s.id,
          location: s.location ?? "",
          applyUrl: s.applyUrl ?? j.applyUrl,
          postedAt: s.postedAt ?? null,
          siblings: undefined,
          postingCount: undefined,
          locationCount: undefined,
          otherLocations: undefined,
        });
      }
    }

    // PAGE 1 OF A 598,066-JOB BOARD WAS ELEVEN EMPLOYERS.
    //
    // The server sorts `effective_posted DESC, id ASC`, and `id` is
    // `vendor:token:jobid` — so every date tie collapses into a per-company
    // block. Measured live on the default view: 60 rows, 11 distinct companies,
    // including one unbroken run of 24 Republic postings and 13 PNC. On
    // /jobs/field/engineering, 20 companies with a 12-run of Parsons.
    //
    // A first-time visitor scrolls past two dozen near-identical rows from one
    // employer and concludes this is a scrape — the precise opposite of the
    // "verified, straight from the employer" claim in the hero above it. It
    // also hides the agent: 59 of the 60 default rows are Workday (walled), so
    // the "Agent can apply" chip never fires on the one screen everyone sees.
    //
    // ROUND-ROBIN, NOT A CAP. Nothing is dropped and nothing is hidden — the
    // same rows in a different order — so "Showing N" stays true and no
    // employer's postings become unreachable. Order WITHIN each employer is
    // preserved, so the newest role at any company still outranks its older
    // ones.
    //
    // ONE PAGE AT A TIME (S10-008). Woven across every appended page, each
    // employer new on a Load more took an early-round slot near the top: 53 of
    // 60 new cards landed above the reader and card #60 moved to #113. Each
    // page (a card's first row's listOffset) is woven on its own and appended
    // after the pages before it, so a card keeps its place once it is drawn.
    //
    // Strict date order is genuinely relaxed, so the sort label says so rather
    // than claiming "newest first" and quietly meaning something else.
    if (!interleaveEmployers) return order;
    const pages = new Map<number, Array<(typeof order)[number]>>();
    for (const g of order) {
      const at = g.primary.listOffset ?? 0;
      const pg = pages.get(at);
      if (pg) pg.push(g); else pages.set(at, [g]);
    }
    const woven: typeof order = [];
    for (const pageGroups of pages.values()) {
      const byCompany = new Map<string, Array<(typeof order)[number]>>();
      for (const g of pageGroups) {
        const k = (g.primary.token ?? g.primary.company ?? "").toLowerCase();
        const bucket = byCompany.get(k);
        if (bucket) bucket.push(g); else byCompany.set(k, [g]);
      }
      // Buckets keep first-appearance order, so the employer holding the single
      // newest posting still leads the page.
      const buckets = [...byCompany.values()];
      const start = woven.length;
      for (let round = 0; woven.length - start < pageGroups.length; round++) {
        let placed = false;
        for (const b of buckets) {
          if (round < b.length) { woven.push(b[round]); placed = true; }
        }
        if (!placed) break; // exhausted — cannot loop forever
      }
    }
    return woven;
  }, [displayJobs, interleaveEmployers]);

  // What the summary may honestly call "shown". `jobs.length` was the FETCHED
  // page, but the rendered list is narrowed further by the Actively-hiring
  // toggle and by dismissals — turning that toggle on left 6 cards on screen
  // under a line reading "Showing 60". It counts POSTINGS on screen since
  // S11-005: a card stands for every requisition folded into it, each now
  // openable under it, and the totals it is printed against count postings.
  const shownCount = groupedJobs.reduce((n, g) => n + g.postings, 0);
  /**
   * How many postings this search reaches, across BOTH segments.
   *
   * `data.total` is the exact segment — titles that match — and a page can hold
   * rows from the related segment too, so anything reading `total` alone as
   * "how many results" prints 0 over a full page. Falls back to the rows on
   * screen when the server sent no total at all, which is what the branches
   * below did individually before they shared one definition.
   */
  const pageTotalCount = (data?.total ?? 0) + (data?.relatedTotal ?? 0) || (data?.total ?? jobs.length);
  /**
   * THE LIST HAS NO NEXT PAGE — the exact complement of the load-more gate.
   *
   * Spelled out as `!( … )` around a character-identical copy of that gate
   * rather than factored into one shared const, because a-headline-counts-what-
   * the-board-can-serve pins the gate's LITERAL spelling in the JSX. Two copies
   * that must stay identical is the lesser evil against a guard that would go
   * quiet the moment they were unified; the end-of-results guard asserts they
   * are the same characters, so a change to one that misses the other fails.
   *
   * Everything downstream of this hangs off it: the terminal card renders when
   * and only when the load-more button does not, so the list can never again
   * simply stop with nothing under it.
   */
  const listExhausted = !!data && !(data.hasMore !== false && (data.hasMore === true || typeof data.total !== "number" || jobs.length < pageTotalCount));
  /**
   * The server did not produce a count for this search — `total: null` with
   * countUnavailable, or no total at all.
   *
   * WHY, IS NOT KNOWABLE HERE, and nothing downstream may name a reason. The
   * server sets countUnavailable on at least five different paths: the count
   * RPC erroring, the count exceeding its deadline, a bounded rescue tier whose
   * only publishable figure would be its own window size, an augmented page
   * where close matches were appended so no count describes what is on screen,
   * and a page that disproves the count it was given. Two of those also ship
   * `totalAtLeast`, a PROVEN FLOOR the results summary renders as "of 60+" —
   * so this state is not even always "we have no number", and a card that says
   * so contradicts the header above it.
   *
   * The terminal card prints no figure of its own in this state and runs no
   * relaxation probes: the counter that did not answer is the same one every
   * "drop this filter — N openings" button would have to ask.
   */
  const endCountUnknown = !data || data.countUnavailable === true || typeof data.total !== "number";
  /**
   * THE ORDER RAN OUT, NOT THE FILTERS.
   *
   * `sortScope: "relevanceWindow"` is the server saying it could only apply the
   * requested order to search_jobs' closest `sortScopeRows` rows. Paging then
   * stops at that window's edge while `total` still names a much larger match
   * set, and the page must not read that ending as a filter problem. Measured on
   * production 2026-09-26: q="nurse" with sort=newest returned 3 cards and
   * hasMore false under total 10,000+, `activeFilters` held exactly one entry —
   * the query itself — and the terminal card therefore offered "Remove “nurse” —
   * 748,074 openings", blaming a term that matches over ten thousand postings
   * while the remedy that works (Relevance, which pages far past this point) was
   * never named, because a sort is not a filter and never reaches activeFilters.
   *
   * DECLARED HERE, ABOVE endTarget, and reading data.hasMore directly rather
   * than the later endServerConfirmed: endTarget gates a two-call countOnly
   * burst against a rate budget ordinary browsing has already exhausted once,
   * and it must not fire for wideners this card will not render. A const read
   * above its own declaration is this repo's own live outage (the hoisted
   * function that read a const from the TDZ and took ranked search down
   * silently), so the definition moves rather than the reader.
   */
  const endOrderWindowed = !!data && data.sortScope === "relevanceWindow"
    && searchNewestFirst && data.hasMore === false;
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());

  // New-since-last-visit: where the divider goes — the first posting dated
  // before your previous visit. A divider placed by position is a claim that
  // everything below it is older, so it is drawn only where the rendered order
  // IS the stated date, newest first (S8-028): not under the employer weave,
  // not on a relevance-ranked search, not across a two-group page, never on
  // fit ranking. Undated postings neither place it nor count as old (they
  // were read as epoch 0, which put the divider two cards in on the default
  // browse above 57 newer ones). -1 disables the divider.
  const dateOrdered = sortMode === "newest" && !fitRanking && !interleaveEmployers
    && (!q.trim() || searchNewestFirst) && !data?.bucketedOrder;
  const newSinceIndex = useMemo(() => {
    const last = lastVisitRef.current;
    if (!last || !dateOrdered) return -1;
    const at = (g: { primary: BoardJob }) => {
      const p = g.primary.postedAt ? new Date(g.primary.postedAt).getTime() : NaN;
      return Number.isFinite(p) ? p : null;
    };
    const idx = groupedJobs.findIndex((g) => { const p = at(g); return p !== null && p <= last; });
    if (idx <= 0) return -1; // 0 = nothing new; -1 = everything new / unknown
    // Every dated posting below the line must be older: a list that is not
    // really date-descending gets no divider rather than a wrong one.
    if (groupedJobs.slice(idx).some((g) => { const p = at(g); return p !== null && p > last; })) return -1;
    return idx;
  }, [groupedJobs, dateOrdered]);

  // Split-pane auto-select: on wide screens the right column should never sit
  // empty — select the top result once the list settles. replace-mode URL so
  // browsing never piles up history entries.
  useEffect(() => {
    // The board's own pick follows the list's top when the list changes
    // (S12-033); a posting the reader chose stays open.
    const boardsPick = !!detailJob && autoSelectedId.current === detailJob.id;
    // A list that settled EMPTY takes the board's own pick with it: the old
    // top posting stayed open beside "no openings match" (S12-033). Not
    // userClosed, so the next search with rows opens its top again; the pick
    // wrote no address, so there is none to take back.
    if (boardsPick && !loading && !refreshing && groupedJobs.length === 0) {
      autoSelectedId.current = null;
      setDetailJob(null);
      return;
    }
    if (loading || refreshing || (detailJob && !boardsPick) || groupedJobs.length === 0) return;
    if (boardsPick && groupedJobs[0].primary.id === detailJob!.id) return;
    if (!window.matchMedia("(min-width: 1024px)").matches) return;
    // A COMPANY PAGE KEEPS ITS RAIL. There only an explicit open or a ?job=
    // deep link opens a posting: the auto-selected one rewrote the address,
    // the canonical and the page's structured data to the first posting (24
    // of 24 landers at 1280, 2026-10-11) and hid the employer's profile.
    if (landerCompany) return;
    // Never steal a pending deep link. Gating on deepLinkTried was NOT enough
    // (measured in production after the first fix): effects run in declaration
    // order, so the deep-link effect above flips that flag synchronously before
    // its async fetch resolves, and auto-select still replaceState'd the top
    // card's id over the shared URL. The live check is "does the URL name a
    // posting we haven't opened yet" — true from load until the deep link
    // resolves, dead-ends, or the user opens something themselves.
    const pendingJob = new URLSearchParams(window.location.search).get("job");
    if (pendingJob && pendingJob !== detailJob?.id) return;
    // Never re-summon a panel the user closed — the ✕/Escape/Back used to be
    // instantly undone here, so the pane could not be closed at all on desktop.
    if (userClosed.current) return;
    void openDetail(groupedJobs[0].primary, "auto");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, refreshing, detailJob, groupedJobs]);

  // Keyboard browsing: ↑/↓ (or j/k) move the selection through the list,
  // Enter opens Apply for the selected posting (desktop split-pane only).
  // Never intercepts keys while the user is typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // An open shortcuts card or palette owns the keyboard (NB-26): Enter
      // there opened the selected posting's apply page and marked it Applied.
      if (helpOpen || paletteOpen) return;
      // A CHORD IS SOMEBODY ELSE'S KEY (S10-154). Cmd+K opens the palette,
      // and this handler, still holding the render in which it was closed,
      // also moved the selected posting up; Ctrl+J was swallowed whole. A key
      // pressed with Cmd, Ctrl or Alt, or while an input method is composing,
      // is never j, k, an arrow or Enter here.
      if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
      const el = e.target as HTMLElement;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || el.isContentEditable) return;
      // Enter on a focused CONTROL belongs to that control. Without this the
      // window handler also fired for every button/link keypress — activating
      // "Save" or a card title by keyboard opened the selected job's apply tab
      // AND wrote a tracker row marked applied for a job the user never
      // applied to (bug sweep 2026-07-26).
      if (typeof el?.closest === "function" && el.closest("button, a, [role='button'], summary, label")) return;
      // A key inside a ⋯ menu, a dialog or a listbox is that layer's: Enter on
      // a menu item opened the pane's posting and marked it applied, and j/k
      // typed in an open menu moved the list (src/lib/board-keys.ts).
      if (keyBelongsToALayer(e)) return;
      const list = groupedJobs.map((g) => g.primary);
      if (list.length === 0) return;
      // ARROWS SCROLL A PAGE. THAT IS NOT NEGOTIABLE, AND WE TOOK IT AWAY.
      //
      // This handler is on `window` and the guards above only exempt form
      // fields and controls — so on a cold load, where nothing is focused and
      // e.target is <body>, ArrowDown reached here and was preventDefault'd.
      // The results page is 16,038px tall on desktop and 21,971px on mobile,
      // and neither arrow key moved it. Every keyboard user, every session,
      // on the two keys most likely to be pressed first.
      //
      // So the arrows only steer the list when the reader is actually IN the
      // list; anywhere else the browser scrolls as it always should. j/k stay
      // global because they scroll nothing natively — nothing is taken away
      // by claiming them.
      const inList = typeof el?.closest === "function" && !!el.closest("[data-job-id]");
      const isVim = e.key === "j" || e.key === "k";
      const isDown = (e.key === "ArrowDown" && inList) || e.key === "j";
      const isUp = (e.key === "ArrowUp" && inList) || e.key === "k";
      if (!isVim && (e.key === "ArrowDown" || e.key === "ArrowUp") && !inList) return;
      if (isDown || isUp) {
        e.preventDefault();
        const idx = detailJob ? list.findIndex((j) => j.id === detailJob.id) : -1;
        const next = isDown ? Math.min(idx + 1, list.length - 1) : Math.max(idx - 1, 0);
        const job = list[next];
        if (job && job.id !== detailJob?.id) {
          void openDetail(job, "replace");
          document.querySelector(`[data-job-id="${CSS.escape(job.id)}"]`)?.scrollIntoView({ block: "nearest" });
        }
      } else if (e.key === "Enter" && detailJob && autoSelectedId.current !== detailJob.id && window.matchMedia("(min-width: 1024px)").matches) {
        window.open(detailJob.applyUrl, "_blank", "noopener,noreferrer");
        trackApply(detailJob);
        void promoteApplied(detailJob);
        void verifyJob(detailJob);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupedJobs, detailJob, helpOpen, paletteOpen]);

  // Aggregate the per-card tiers into one motivating headline for the personalized
  // view — the reason a returning seeker stays. Counts only SCORED postings among
  // the ones loaded (same thresholds as the card tiers), so "these openings" is
  // honest: it's what's on the board here, not a claim about all 164k.
  const fitSummary = useMemo(() => {
    if (!fitRanking) return null;
    let strong = 0, possible = 0, scored = 0;
    for (const j of jobs) {
      const f = fits[j.id];
      if (typeof f !== "number") continue;
      scored++;
      if (f >= 20) strong++;
      else if (f >= 10) possible++;
    }
    return { strong, possible, scored };
  }, [fitRanking, jobs, fits]);

  // Skill-unlock: the single missing keyword that appears across the most of
  // the user's scored postings, weighted toward near-misses (Possible band —
  // the ones closest to becoming Strong). Honest framing only: we report where
  // the keyword is missing, never a promised tier jump (the client can't
  // recompute exact coverage). Floor of 3 occurrences — no advice off noise.
  // JD boilerplate is excluded: "add requirements to your résumé" is not advice.
  const JD_NOISE = useMemo(() => new Set([
    "requirements", "requirement", "responsibilities", "responsibility", "qualifications",
    "qualification", "benefits", "description", "opportunity", "opportunities", "candidate",
    "candidates", "applicant", "applicants", "employment", "position", "positions", "duties",
    "role", "roles", "job", "jobs", "salary", "compensation", "company", "employer",
  ]), []);
  const skillUnlock = useMemo(() => {
    if (!fitRanking) return null;
    const counts = new Map<string, { n: number; possible: number }>();
    for (const j of jobs) {
      const f = fits[j.id];
      const miss = misses[j.id];
      if (typeof f !== "number" || !miss) continue;
      for (const k of miss) {
        if (JD_NOISE.has(k.toLowerCase().trim())) continue;
        const e = counts.get(k) ?? { n: 0, possible: 0 };
        e.n++;
        if (f >= 10 && f < 20) e.possible++;
        counts.set(k, e);
      }
    }
    let best: { k: string; n: number; possible: number } | null = null;
    for (const [k, e] of counts) {
      if (!best || e.possible > best.possible || (e.possible === best.possible && e.n > best.n)) best = { k, ...e };
    }
    return best && best.n >= 3 ? best : null;
  }, [fitRanking, jobs, fits, misses, JD_NOISE]);

  // The per-company open-role map that fed the card's "N open roles" chip is
  // GONE with the chip (2026-09-04 redesign). It was the highest-frequency
  // element on the board — every card of any employer with eight or more
  // openings carried it, so a page of one company's roles repeated the same
  // company-level number twenty times, in the row where a reader is trying to
  // tell those twenty postings APART. The fact itself survives where it is
  // actually usable: the detail panel's "N more open roles at X — see them
  // all", which is the same number attached to the control that acts on it.

  // Display name for a company landing page: the real name from a loaded posting
  // (or the facet), falling back to the prettified token until data arrives.
  // The board's own name (boardName: the override table's name for a tenant
  // code, USAJOBS for the federal feed), the same name the baked page prints;
  // a stored row name alone told Google "Is Ms hiring?" once React loaded.
  const landerCompanyName = useMemo(() => {
    if (!landerCompany) return undefined;
    return boardName(landerCompany, jobs.find((j) => j.token === landerCompany)?.company
      ?? data?.companies?.find((c) => c.token === landerCompany)?.name
      ?? prettyToken(landerCompany));
  }, [landerCompany, jobs, data]);

  // ── THE COMPANY PAGE, DECIDED ONCE ─────────────────────────────────────────
  // buildLanderModel (src/lib/company/lander-model.ts) picks the variant
  // (standard, a board name two hiring systems share, the USAJOBS hub, a
  // staffing agency's board, a board with nothing dated in our window), the
  // ONE open-roles figure every surface prints with the basis of its date,
  // the name from data (never from the token) and the blocks each variant may
  // show. The regions under src/components/jobs/company/ render from it, so the
  // header's answer line, the results line, the rail and the pane's "see all"
  // link cannot print three different counts.
  const landerStoredName = useMemo(() => {
    if (!landerCompany) return null;
    const raw = jobs.find((j) => j.token === landerCompany)?.company
      ?? data?.companies?.find((c) => c.token === landerCompany)?.name;
    // A ZERO PAGE STILL HAS A NAME WHEN THE OVERRIDE MAP HOLDS ONE (RC-OI-42).
    // With no row and no facet the override was never reached, and the page
    // headed itself with the board's system token.
    return raw ? boardName(landerCompany, raw) : employerNameOverride(landerCompany);
  }, [landerCompany, jobs, data]);
  // This board's own last read (the newest feed-read stamp on its rows), never
  // the board-wide median, and ONLY ON A BOARD WE READ IN FULL: the same gate
  // the cards' stamp passes (feedReadStatable, GD6/A3). A lap-read board's
  // rows carry a stamp that moves on every partial visit, so its header and
  // results line said "read 6 hr ago" above cards saying the board was only
  // partly read (Eurofins, intel, 2026-10-18). Without it the list's figure
  // is dated by when the list answered ("counted"), and the results line and
  // the zero page say no "this board read".
  const landerBoardReadAt = useMemo(() => {
    if (!landerCompany || !feedReadStatable(hiringCurve)) return null;
    let best: string | null = null;
    for (const j of jobs) {
      if (j.token !== landerCompany || !j.recheckedAt) continue;
      if (!best || Date.parse(j.recheckedAt) > Date.parse(best)) best = j.recheckedAt;
    }
    return best;
  }, [jobs, landerCompany, hiringCurve]);
  // The read stamp waits for the hiring record, but never longer than the
  // rail does (RAIL_SETTLE_MAX_MS): a record that never answers leaves the
  // list's figure dated by its answer, not blank (round 14 review M2).
  const boardReadWaitOver = useRailSettled(curveSettled, landerCompany ?? "");
  // The hiring system of the board's rows, when they all share one.
  const landerSource = useMemo(() => {
    if (!landerCompany) return null;
    const seen = new Set(jobs.filter((j) => j.token === landerCompany).map((j) => j.source ?? "").filter(Boolean));
    return seen.size === 1 ? [...seen][0] : null;
  }, [jobs, landerCompany]);
  // The filters the VISITOR set: everything narrowing the list but the page's
  // own company scope, plus the browser-side hiring filter.
  const landerVisitorFilters = useMemo(() => !landerCompany ? [] : [
    ...activeBoardFilterKeys(filterState).filter((k) => k !== "companies"),
    // The keyword is the visitor's question too (activeBoardFilterKeys leaves
    // it out for the chips row): a search typed on a lander is never the
    // employer's zero and never the employer's figure (is-x-hiring guard).
    ...(String(filterState.q ?? "").trim() ? ["q"] : []),
    ...(activelyHiringOnly ? ["activelyHiring"] : []),
  ], [landerCompany, filterState, activelyHiringOnly]);
  useEffect(() => { if (data) setListAnsweredAt(new Date().toISOString()); }, [data]);
  /** "IS {COMPANY} HIRING?" IS ANSWERED ONLY FROM THE LANDER'S OWN QUESTION.
   *
   *  The figure under the company H1 is the indexed answer to the query this
   *  page ranks for, so it may speak only from a SUCCESSFUL reply to the
   *  request now on screen. It used to read whatever list was on screen: a
   *  failed or refused first read left `data` null and printed "no open roles"
   *  beside the error panel, and a search typed on a 412-role lander printed
   *  the search's count as the employer's. The model (lander-model.ts) holds
   *  the last unfiltered figure while anything narrows the list, and a reply
   *  that answers an older request than the one on screen is treated as still
   *  loading, so the header never prints a search's count or a stale zero. */
  const currentFilterSig = useMemo(() => JSON.stringify(boardFilterBody(filterState)), [filterState]);
  const landerReplyCurrent = !!data && !refreshing && dataFilterSig === currentFilterSig;
  /** WE DO NOT CARRY THIS EMPLOYER (sweep S11-020). The board names a token
   *  outside its catalogue (unknownCompanies) instead of answering an empty
   *  list, and the page says so: noindex, no "no roles" sentence and no claim
   *  offer. A zero for a token we never read is no answer about the employer,
   *  and it used to be printed as one on an indexable page. The model's
   *  "uncarried" variant renders it; an older board build that sends no list
   *  leaves it unknown, which is never "uncarried". */
  const landerUncarried = !!landerCompany && !error && landerReplyCurrent
    && Array.isArray(data?.unknownCompanies) && data!.unknownCompanies!.includes(landerCompany);
  // THE PAGE'S ONE READING OF ITS GROWTH ROW, with the unread case named
  // beside it: an unknown is our gap and travels with its reason.
  const landerGrowthVerdict = growthVerdict(landerGrowth);
  const landerGrowthWhy = landerGrowthVerdict === "unknown" ? growthWhy(growthUnknownReason(landerGrowth)) : null;
  const lastUnfilteredRoles = useRef<{ token: string; value: LanderOpenRoles } | null>(null);
  const landerModel = useMemo(() => {
    if (!landerCompany) return null;
    const growthV = landerGrowthVerdict;
    const undated = hiringCurve?.undated_open;
    return buildLanderModel({
      token: landerCompany,
      storedName: landerStoredName,
      bakedName: bakedLanderName(landerCompany),
      cachedName: cachedLanderName(landerCompany),
      listTotal: data && typeof data.total === "number" ? data.total : null,
      listFloor: !!data?.countCapped,
      feedTotal: hiringCurve ? hiringCurve.open_roles : null,
      feedFloor: !!hiringCurve && (landerFeedTotal ?? 0) > hiringCurve.open_roles,
      feedAsOf: curveAnsweredAt,
      boardReadAt: landerBoardReadAt,
      source: landerSource,
      agency: jobs.some((j) => j.token === landerCompany && j.agency === true),
      collision: landerCollision,
      isUsajobs: isUsajobsBoard(landerCompany, landerSource),
      loading: loading || !landerReplyCurrent,
      error: !!error,
      budgetRefusal: !!budgetRefusal,
      carried: landerUncarried ? false : landerReplyCurrent && Array.isArray(data?.unknownCompanies) ? true : null,
      gated: gatedHiringRecord(hiringCurve),
      verdict: activelyHiringVerdict(landerRecord, growthV),
      growth: growthV,
      layoffRows: landerLayoffFilings.length,
      visitorFilters: landerVisitorFilters,
      lastUnfiltered: lastUnfilteredRoles.current?.token === landerCompany ? lastUnfilteredRoles.current.value : null,
      relatedTotal: typeof data?.relatedTotal === "number" ? data.relatedTotal : null,
      listAnsweredAt,
      // This board's read stamp comes only with the hiring record (feedReadStatable):
      // until it settles, the list's figure waits rather than flip its basis.
      boardReadSettled: boardReadWaitOver,
      boardTotal: curveAnsweredAt === null ? undefined : hiringCurve
        ? { total: hiringCurve.feed_total, readAt: hiringCurve.feed_read_at, state: hiringCurve.feed_state, capped: hiringCurve.feed_capped, bucket: hiringCurve.observability_bucket, trackingDays: hiringCurve.tracking_days }
        : null,
      undatedOpen: undated === null || undated === undefined || undated === "" ? null : Number(undated),
      pooledBoards: landerScope ? landerScope.length : null,
      // One board's own figures never stand for the employer's pooled count.
      ...(landerScope ? { feedTotal: null, boardTotal: null, undatedOpen: null } : {}),
    });
  }, [landerCompany, landerStoredName, data, hiringCurve, landerFeedTotal, curveAnsweredAt, landerBoardReadAt, landerSource, jobs,
    landerCollision, loading, error, budgetRefusal, landerRecord, landerGrowthVerdict, landerLayoffFilings, landerVisitorFilters, listAnsweredAt,
    landerReplyCurrent, landerUncarried, landerScope, boardReadWaitOver]);
  const onCompanyPage = !!landerCompany && !!landerModel;
  // THE HEADER'S HIRING STATE, THE OTHER TWO OF THREE (companies round 14).
  // The yes is the chip; a read board that did not clear the bar and a board
  // we could not read are each said as a fact with its reason, never "not
  // hiring". Held until both readers settled (headerHiringState).
  const landerHiringState = useMemo((): HeaderHiringStateLine | null => {
    const st = headerHiringState({
      settled: curveSettled && growthSettled,
      actively: activelyHiringVerdict(landerRecord, landerGrowthVerdict),
      growth: landerGrowthVerdict,
    });
    if (!st) return null;
    if (st.kind === "negative") {
      return { kind: st.kind, bars: { minNet: GROWTH_MIN_NET_ADD, minRatePct: Math.round(GROWTH_MIN_RATE * 100), days: GROWTH_WINDOW_DAYS } };
    }
    // The growth half's reason in the reader's language; the takedown half's
    // is the header's own sentence (null).
    return { kind: st.kind, reason: st.half === "growth" ? growthWhy(growthUnknownReason(landerGrowth)) : null };
  }, [curveSettled, growthSettled, landerRecord, landerGrowthVerdict, landerGrowth, growthWhy]);
  // THE CLICK A SIGN-IN INTERRUPTED, DONE ONCE (NB-3). A watch waits for the
  // page's model (its name and variant), a Prepare for its posting to be on
  // the page; a kept click for another page, or past its hour, is dropped.
  const boardActionReplayed = useRef(false);
  useEffect(() => {
    if (!session || boardActionReplayed.current) return;
    const kept = peekBoardAction();
    if (!kept) { boardActionReplayed.current = true; return; }
    // On a company page the save and the watch carry the employer's pool,
    // which the page has once its model and first read are in.
    if ((kept.kind === "watch" || kept.kind === "saveSearch") && landerCompany && (!landerModel || loading)) return;
    let preparing: BoardJob | null = null;
    if (kept.kind === "prepare") {
      preparing = detailJob?.id === kept.jobId ? detailJob : jobs.find((j) => j.id === kept.jobId) ?? null;
      if (!preparing && (loading || refreshing)) return;
    }
    boardActionReplayed.current = true;
    clearBoardAction();
    if (kept.kind === "saveJob") void saveJob(kept.job as BoardJob);
    else if (kept.kind === "saveSearch") void saveCurrentSearch(kept.alert);
    else if (kept.kind === "watch") void watchCompany(kept.promise);
    else if (preparing && kept.kind === "prepare" && kept.tailor === true) void tailorOnly(preparing);
    else if (preparing) void prepareApplication(preparing);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the actions read the render they run in; this runs once
  }, [session, landerCompany, landerModel, jobs, detailJob, loading, refreshing]);
  // The polite region's empty line (below): a zero company page has no filter
  // to blame, so it says the page's own line (round 3 review, 2026-10-25),
  // and so does a page for a board we do not read: its heading (the SEO
  // round's merge review).
  const a11yEmpty = landerModel?.variant === "zero"
    ? t("companyProfile.zero.answer", "No roles are listed on this page right now.")
    : landerModel?.variant === "uncarried"
    ? t("companyProfile.uncarried.title", "We don't read a board called “{{token}}” yet", { token: landerCompany })
    : t("jobsPage.a11yNoResults", "No openings match these filters.");
  // A PAGE THAT IS ONE EMPLOYER'S. A board name two hiring systems share and
  // the USAJOBS hub are not: their rows belong to different employers (or
  // federal agencies), so each card and the pane name the row's own employer,
  // and nothing on the pane credits a posting, or the pooled count, to the
  // board's stored name (2026-10-18 review: /jobs/company/clear's pane read
  // "See all 45 open roles at CLEAR - Corporate" on the other employer's
  // posting; the USAJOBS hub's cards named no agency).
  const landerOneEmployer = onCompanyPage && landerModel!.variant !== "collision" && landerModel!.variant !== "usajobs";
  // The last unfiltered figure stands in while a visitor filter narrows the
  // list, so a filter never blanks the header; the resolved name is
  // remembered for the next visit's first paint.
  useEffect(() => {
    if (!landerCompany || !landerModel) return;
    if (!landerModel.visitorFiltered && landerModel.openRoles) lastUnfilteredRoles.current = { token: landerCompany, value: landerModel.openRoles };
    if (landerModel.name.from === "stored" && landerModel.name.name) rememberLanderName(landerCompany, landerModel.name.name);
  }, [landerCompany, landerModel]);
  // The employer readers, once per token, none on a board name two hiring
  // systems share (useCompanyProfile gates each on the model's sections).
  const landerProfile = useCompanyProfile(landerCompany ?? null, landerModel ?? NO_LANDER_MODEL, landerScope);
  const landerRailShown = useRailSettled(!landerProfile.intel.loading && curveSettled, landerCompany ?? "");
  // The hiring record, assembled from the gated reading the page already
  // holds; the card re-derives no bar.
  const landerRecordInput: HiringRecordInput | null = landerCompany && !landerCollision && hiringCurve ? {
    curve: hiringCurve,
    gated: gatedHiringRecord(hiringCurve),
    actively: activelyHiringVerdict(landerRecord, landerGrowthVerdict),
    admitted: admittedBy(landerRecord, landerGrowthVerdict),
    relistCaution: relistCaution(hiringCurve),
    growth: {
      verdict: landerGrowthVerdict,
      // The row as get_company_growth answered it; the card prints its two
      // dates and two counts and re-derives no bar.
      row: landerGrowth,
      why: landerGrowthWhy,
    },
    bars: {
      growthMinRatePct: Math.round(GROWTH_MIN_RATE * 100),
      growthWindowDays: GROWTH_WINDOW_DAYS,
      closedWindowDays: ACTIVELY_HIRING_WINDOW_DAYS,
      shareDays: URGENT_FILL_MAX_DAYS,
      supportDays: FILL_SUPPORT_MAX_DAYS,
    },
    computedAt: curveAnsweredAt,
    // The record reads the page's own board; on a pooled page it says so.
    oneBoardOf: landerModel?.recordBoard && landerModel.pooledBoards ? { n: landerModel.pooledBoards, board: landerModel.recordBoard } : null,
    // "Is {X} hiring?" (SEO audit 2026-11-28, upgrade 7): the page's one figure and its name, on an employer's own board only.
    answer: landerModel?.variant === "standard" && !landerModel.name.generic && landerModel.openRoles
      ? { name: landerModel.name.name, value: landerModel.openRoles.value, floor: landerModel.openRoles.floor, asOf: landerModel.openRoles.asOf, boards: landerModel.pooledBoards }
      : null,
  } : null;

  // Company-page fill curve: one lifecycle-derived lookup per company page.
  //
  // TWO CALLS, ON PURPOSE, AND ONLY HERE. The curve carries everything the
  // panel says about this employer's record. It does not carry feed_total — the
  // company's own advertised posting total, which is how we know a Workday
  // fetch was windowed and our open-roles count is a floor. Dropping it would
  // silently turn a floor into an exact number, so the older health RPC is
  // still asked for that one field, for one token, on the company page alone.
  useEffect(() => {
    // A token two hiring systems carry has no one employer's record to read.
    setCurveAnsweredAt(null);
    // The settled flags are this company's: a new company is unsettled from its
    // first render, and an answer below settles only the company it was asked for.
    const settledKey = landerCompany ?? "";
    // Forget an answer for a company left behind: back to it before the next
    // one answered starts unsettled too (round 15 review L4).
    settleCurveFor(null);
    settleGrowthFor(null);
    const setCurveSettled = () => settleCurveFor(settledKey);
    const setGrowthSettled = () => settleGrowthFor(settledKey);
    if (!landerCompany || landerCollision) { setHiringCurve(null); setLanderFeedTotal(null); setLanderGrowth(null); setCurveSettled(); setGrowthSettled(); return; }
    let cancelled = false;
    (async () => {
      try {
        // `error`, not the catch: supabase-js resolves a PostgREST failure. A
        // failure and an employer with no record both render the same way here
        // — the panel hides — so this needs no separate state, but reading the
        // error keeps a 404 from looking like a successful empty answer.
        const { data: rows, error } = await (supabase as unknown as {
          rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;
        }).rpc("get_company_fill_curve", { p_tokens: [landerCompany] });
        const row = error || !Array.isArray(rows) ? undefined : (rows[0] as FillCurve | undefined);
        if (!cancelled) { setHiringCurve(row ? normaliseCurve(row) : null); if (!error) setCurveAnsweredAt(new Date().toISOString()); setCurveSettled(); }
      } catch {
        if (!cancelled) { setHiringCurve(null); setCurveSettled(); } // non-fatal — the panel just hides
      }
    })();
    (async () => {
      try {
        const { data: rows } = await (supabase as unknown as {
          rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown }>;
        }).rpc("get_company_hiring_health", { p_tokens: [landerCompany] });
        const row = Array.isArray(rows) ? (rows[0] as { feed_total?: number | null } | undefined) : undefined;
        const ft = row?.feed_total;
        if (!cancelled) setLanderFeedTotal(typeof ft === "number" ? ft : null);
      } catch {
        // Absent feed_total means "no evidence the fetch was windowed", which
        // is exactly how the panel already renders a missing value.
        if (!cancelled) setLanderFeedTotal(null);
      }
    })();
    (async () => {
      try {
        // The growth row for this one board. `error` read explicitly for the
        // same reason as the curve above; a failure renders as "no growth
        // reading" (our side), never as no-growth.
        const { data: rows, error } = await (supabase as unknown as {
          rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;
        }).rpc("get_company_growth", { p_tokens: [landerCompany] });
        const row = error || !Array.isArray(rows) ? undefined : (rows[0] as GrowthRow | undefined);
        if (!cancelled) { setLanderGrowth(row ? normaliseGrowth(row) : null); setGrowthSettled(); }
      } catch {
        if (!cancelled) { setLanderGrowth(null); setGrowthSettled(); }
      }
    })();
    return () => { cancelled = true; };
    // settleCurveFor / settleGrowthFor are state setters: stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landerCompany, landerCollision]);

  // What actually happens to roles in a FIELD, from the lifecycle log. The
  // function that computes it carries its own honesty floor and returns no
  // row below it, and marks a row `sufficient: false` when it is present but
  // too thin to quote — so a thin field is silence, not a guess.
  //
  // OFF THE HOURLY CACHE, NEVER LIVE. This page called the function on every
  // mount that showed a card: 34s on 2026-09-25, 47s at 14:xx on 2026-09-27,
  // and a 60-second statement timeout with NO rows at 18:xx and 23:xx the
  // same day — and because a failure released the ask-once ref, the next
  // render paid for the timeout again. The hourly stats refresh now writes
  // the whole table as a part of the row the Ghost Job Index reads its
  // statistics from; this page reads that part through the one shared reader
  // and prints the part's OWN stamp beside every clause drawn from it.
  //
  // THE WHOLE TABLE, NOT ONE ROW. This kept exactly one category's row — the
  // lander's — and threw the rest of the response away, so the board's one
  // genuinely uncopyable answer ("what happens to roles in this field?")
  // existed on eighteen landing pages and nowhere near a posting a reader was
  // deciding about. The cached part carries every qualifying category, so
  // keeping the map costs nothing and lets any posting be measured against
  // its own field.
  const [fillCurveByCategory, setFillCurveByCategory] = useState<Record<string, FieldCurve> | null>(null);
  /** When the cached table was computed — the part's OWN stamp, never the
   *  row's. Null until a usable part has been read; there is no live read. */
  const [fillCurveComputedAt, setFillCurveComputedAt] = useState<string | null>(null);
  /** The refresh named the part in stale_parts: the map is a carry-forward
   *  from an earlier run, and every clause drawn from it says so. */
  const [fillCurveCarried, setFillCurveCarried] = useState(false);
  const fillCurveWhen = useMemo(
    () => (fillCurveComputedAt
      ? new Date(fillCurveComputedAt).toLocaleString(i18n.language, { dateStyle: "medium", timeStyle: "short" })
      : ""),
    [fillCurveComputedAt, i18n.language],
  );
  // Asked at most once per mount. `detailJob` is in the deps so a reader who
  // opens a posting gets the data, and the ref is what stops that from being a
  // request per open.
  const fillCurveAsked = useRef(false);
  // Whether the field table's read has finished, either way: a field page holds
  // the field line's place until it has (SEO-022).
  const [fillCurveRead, setFillCurveRead] = useState(false);
  useEffect(() => {
    // Lazy on purpose: a board with no rows on screen never pays for the call.
    //
    // The trigger WIDENED with the card redesign. It used to be
    // `!landerCategory && !detailJob`, i.e. the field's curve was fetched only
    // for a field lander or once a posting was opened — so the one comparison
    // no competitor can make ("this has been up longer than the roles in its
    // field usually last") was unavailable on exactly the surface where people
    // triage. One call per mount, ≤18 aggregate rows, now read by every card
    // instead of one panel.
    if (fillCurveAsked.current || (!landerCategory && !detailJob && jobs.length === 0)) return;
    fillCurveAsked.current = true;
    void (async () => {
      try {
        // The hourly stats cache row, read through its anon accessor (the
        // table itself is not anon-readable). ~18KB, 0.48s measured
        // 2026-09-27T23:47Z against the 60.63s timeout it replaces.
        const { data: cacheRow, error } = await (supabase as unknown as {
          rpc: (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;
        }).rpc("get_stats_cache");
        const cached = readCachedFillCurve<FieldCurve>(cacheRow);
        // A RESOLVED ERROR IS STILL AN ERROR. supabase-js hands PostgREST
        // failures back through `error`, never by throwing, so the catch below
        // cannot see a failed read. On a failed read — an error, or a row that
        // came back as nothing — the ask-once ref is RELEASED, so a later
        // render (a lander, an opened posting) tries again rather than the
        // whole session inheriting one outage as "the log is too thin to speak".
        if (error || cached.state === "unreadable") { fillCurveAsked.current = false; return; }
        // AN ABSENT PART IS THIS HOUR'S ANSWER. The row was read and carries no
        // usable copy of the table (the refresh has not published one since
        // this reading was added, or an older row is being served). Asking
        // again on the next render would read the same row; the ref stays
        // set, and every surface that reads the map stands without it.
        if (cached.state === "absent") return;
        const map: Record<string, FieldCurve> = {};
        for (const r of cached.rows) {
          if (!r?.category) continue;
          const m = r.median_days_to_fill;
          // Same two-estimator reconciliation the company curve gets — see
          // reconcileInterval. The category function computes lo/hi the same
          // way, so it inherits the same way of disagreeing with its own point.
          const [flo, fhi] = reconcileInterval(
            num(r.fill_rate_14), num(r.fill_rate_14_lo), num(r.fill_rate_14_hi),
          );
          map[r.category] = {
            category: r.category,
            n_at_risk_14: num(r.n_at_risk_14),
            fills_le_14: num(r.fills_le_14),
            fill_rate_14: num(r.fill_rate_14),
            fill_rate_14_lo: flo,
            fill_rate_14_hi: fhi,
            relist_rate_14: num(r.relist_rate_14),
            still_open_14: num(r.still_open_14),
            median_days_to_fill: m === null || m === undefined ? null : num(m),
            median_censored: r.median_censored !== false,
            dated_coverage: num(r.dated_coverage),
            window_days: num(r.window_days),
            sufficient: r.sufficient === true,
          };
        }
        // AN EMPTY MAP IS THE SAME ANSWER AS `null` — every reader here treats
        // a missing category as "the log is too thin to speak" — so storing it
        // buys nothing and costs a render of the whole board. The function
        // returns no row below its own floor, so an empty table is its normal
        // shape on a young log, not an error.
        if (Object.keys(map).length === 0) return;
        setFillCurveComputedAt(cached.computedAt);
        setFillCurveCarried(cached.carried);
        setFillCurveByCategory(map);
      } catch {
        // Additive — every surface that reads this stands without it. Released
        // for the same reason as above: a transient failure must not become the
        // session's answer.
        fillCurveAsked.current = false;
      } finally {
        setFillCurveRead(true);
      }
    })();
  }, [landerCategory, detailJob, jobs.length]);
  // The lander's own row, derived from the same map rather than fetched twice.
  const fieldCurve = useMemo(
    () => (landerCategory ? fillCurveByCategory?.[landerCategory] ?? null : null),
    [landerCategory, fillCurveByCategory],
  );
  // The field line's place is held until the table has been read, or a ceiling has passed.
  const fieldLineSettled = useRailSettled(fillCurveRead, landerCategory ?? "");

  const companies = useMemo(
    // The zero filter now asks the SERVABLE question — an employer with 4,000
    // withdrawn postings and nothing open does not belong in a control that
    // filters the live board. When the server sent no open count (deploy
    // window) nothing can be told apart, so nothing is hidden.
    () => (data?.companies ?? [])
      .filter((c) => (typeof c.open === "number" ? c.open > 0 : true) || c.token === company)
      .sort((a, b) => a.name.localeCompare(b.name)),
    [data, company],
  );

  // Badge on the mobile Filters button: how many secondary filters are active
  // (q lives in the always-visible search bar, so it doesn't count).
  const activeFilterCount = useMemo(
    // DERIVED, not re-listed. This was a hand-written array and it is the badge
    // that tells a phone user how much is hiding behind the Filters button — a
    // filter missing from it is a filter narrowing the board invisibly.
    // activelyHiringOnly is added on because it is a browser-side filter with no
    // request key, so the mechanical derivation cannot see it.
    () => activeBoardFilterKeys(filterState).length + (activelyHiringOnly ? 1 : 0),
    [filterState, activelyHiringOnly],
  );
  // Save this search, in one place at a time: the end of the filter panel where
  // that panel is always open, beside the chips on a phone where it is folded.
  const canSaveSearch = !!q || activeBoardFilterKeys(filterState).length > 0;
  // WHERE "SAVE THIS SEARCH" SITS. It used to be the end of the filter panel
  // from 768px up, where the panel was always open. Since round 5 the panel's
  // advanced controls fold behind "Filters" at every width, so the button sits
  // in the panel only while it is open, and in the active-filter row otherwise.
  const filterPanelAlwaysOpen = filtersOpen;

  // Keep the last facet we were handed, and use it to replace a vague capped
  // total with the exact one when the ONLY thing narrowing the board is a single
  // category. The facet is computed over the same serving rule as the results, so
  // for `category=X and nothing else` the facet count IS that filter's true
  // total — we were rendering "10,000+" beside a facet reading 67,929.
  //
  // Conditions are deliberately narrow. The facet knows counts per category and
  // nothing else, so the moment a second filter is active (a country, a query, a
  // work mode) the facet describes a DIFFERENT question than the results, and
  // substituting it would print a confidently wrong number in place of an
  // honestly vague one. That trade only goes one way.
  // exactCategoryTotal REMOVED (added earlier today, reverted the same day).
  //
  // The idea was sound — a lone category filter makes the facet count the same
  // question, so show 67,929 instead of a vague "10,000+". The facet is not that
  // number. get_job_board_facets counts the whole table with NO serving-rule
  // predicate, while every page the board actually serves is filtered by
  // `missing_since IS NULL` and the 30-day window. So the figure includes
  // postings the board itself refuses to show, and I published it as an EXACT
  // total, in place of a caveated one.
  //
  // Trading an honestly vague number for a confidently wrong one is the wrong
  // direction, and it is exactly what the fence forbids: we show nothing rather
  // than a guess. "10,000+" is true. Restoring it.
  //
  // A correct version needs a serving-rule-filtered per-category count, which is
  // a DB change, not a frontend one — worth doing, not worth faking meanwhile.

  /** THE CATEGORY THE COUNT LINE MAY SPEAK FOR, whether or not a route param
   *  produced it.
   *
   *  Keying the exact count on `landerCategory` alone left one destination
   *  printing the board-wide total over a filtered list — the very defect the
   *  field landers were built to remove, surviving in the one bucket that has
   *  no lander. /explore's uncategorised tile links to /jobs?category=other
   *  (deliberately: `other` is not in BOARD_CATEGORY_SLUGS, so /jobs/field/other
   *  would fall through to the generic board). That URL has no route param, so
   *  landerCategory stayed undefined, the category arm was skipped, and the
   *  hero read "815,909 live openings from 24,931 company feeds" above a list
   *  containing only the 174,535 uncategorised roles — 21% of the board, the
   *  largest single bucket, and the one page where the number was most wrong.
   *
   *  THE CONDITIONS ARE THE ONES THAT MAKE THE FACET THE SAME QUESTION AS THE
   *  RESULTS, and they are narrower than "a category is set". `data.categories`
   *  is the serving-rule facet the response already carries (visibleCategories
   *  hands back the single active entry on a filtered request), and it counts a
   *  category across the whole board — so the moment a SECOND filter narrows the
   *  page, that count describes more roles than the list does. Hence: exactly
   *  one applied filter, exactly one category slug in it, and no free-text or
   *  location term (both excluded from activeFilterCount by design).
   *
   *  This is NOT the exactCategoryTotal that was added and reverted on
   *  2026-08-xx above. That one read get_job_board_facets, which counts the
   *  whole table with no serving-rule predicate and therefore included postings
   *  the board refuses to show. This reads the facet the LIST RESPONSE carries,
   *  computed over the serving population — the same integer the field landers
   *  have been printing since, and the same one /explore's tiles print. */
  //  THE LANDER GETS NO EXEMPTION FROM THOSE CONDITIONS. It returned
  //  landerCategory unconditionally, so /jobs/field/healthcare with "night
  //  shift" typed (568 matches) printed "96,826 live Healthcare openings" —
  //  the facet the server still sends board-wide on a filtered request —
  //  above "Showing 60 of 568 matching openings". The lander's category is the
  //  same single filter as anyone's, and the same rule decides.
  const countCategory = useMemo(() => {
    const cats = category.split(",").filter(Boolean);
    if (cats.length !== 1) return undefined;
    if (activeFilterCount !== 1) return undefined;
    if (q.trim() || location.trim()) return undefined;
    return cats[0];
  }, [category, activeFilterCount, q, location]);

  // Whether the reply on screen answers the request now on screen — the
  // search order claim reads `data` and may speak only for that reply.
  const orderClaimCurrent = !loading && !refreshing && !!data && dataFilterSig === currentFilterSig;

  // Whether the résumé's place is still what the page is filtered by.
  const resumePlaceOnPage = !!resumePlace && resumePlaceLive({ location, country, workMode }, resumePlace.applied);
  const widenAsked = useRef<ResumePlaceFilter | null>(null);
  const resumePlaceRef = useRef(resumePlace);
  resumePlaceRef.current = resumePlace;
  /**
   * A THIN POOL WIDENS THE PLACE, NEVER THE OCCUPATION. Fewer than ten title
   * matches near the résumé's state is a real answer about that state, and the
   * reader's own occupation in a wider place they can work (remote, same
   * country) is a better next page than somebody else's occupation nearby.
   * Once per place searched, on the reply that answers the request on screen:
   * the résumé's city to its state, then the state to remote.
   */
  useEffect(() => {
    if (!resumePlace || resumePlace.widened || !(resumePlace.stateNext || resumePlace.search.wider) || !resumePlaceOnPage) return;
    if (!orderClaimCurrent || !data) return;
    const total = typeof data.total === "number" ? data.total : (data.jobs?.length ?? 0);
    if (total >= THIN_POOL) return;
    const here = resumePlace;
    // Asked once per résumé place, whatever re-renders while the count is out.
    if (widenAsked.current === here.applied) return;
    widenAsked.current = here.applied;
    const steps = [
      ...(here.stateNext ? [{ kind: "near" as const, ...here.stateNext }] : []),
      ...(here.search.wider ? [here.search.wider] : []),
    ];
    void (async () => {
      for (const w of steps) {
        // A COUNT FIRST: a wider place with fewer title matches than this one
        // (a Warehouse Lead has three in Tennessee and none remote) is no widening.
        const { data: probe } = await invokeBoard<{ total?: number | null }>({
          ...boardFilterBody({ ...filterState, location: w.filter.location ?? "", country: w.filter.country ?? "", workMode: w.filter.workMode ?? "" }),
          action: "list", countOnly: true, includeFacets: false,
        }, { retry: false });
        // Still the résumé place on the page, and the wider one really is wider.
        if (resumePlaceRef.current?.applied !== here.applied) return;
        if (typeof probe?.total !== "number" || probe.total <= total) continue;
        setLocation(w.filter.location ?? "");
        setCountry(w.filter.country ?? "");
        if (w.filter.workMode === "remote") setWorkMode("remote");
        // The state may be thin too, so only the remote step ends the widening.
        setResumePlace({ ...here, applied: w.filter, kind: w.kind, label: w.label, widened: w.kind === "remote", stateNext: null });
        toast({ title: w.kind === "near"
          ? t("boardUi.resumePlaceWidenedCity", "Few openings in {{from}} right now, so we widened to all of {{to}}.", { from: here.label, to: w.label })
          : t("boardUi.resumePlaceWidened", "Few openings near {{from}} right now, so we widened to remote roles in {{to}}.", { from: here.label, to: w.label }) });
        return;
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumePlace, resumePlaceOnPage, orderClaimCurrent, data]);

  // Removable chips for every active filter — what's narrowing your results
  // should be visible and one click to undo, not buried in the controls.
  const activeFilters = useMemo(() => {
    const f: Array<{ key: string; label: string; clear: () => void }> = [];
    if (q) f.push({ key: "q", label: `“${q}”`, clear: () => setQ("") });
    // THE RÉSUMÉ'S PLACE IS ONE CHIP, named as coming from the résumé, and
    // clearing it clears every filter it set — never a bare "Ohio" the reader
    // does not remember choosing, nor a "Remote" and a "US" that clear apart.
    const rp = resumePlace && resumePlaceLive({ location, country, workMode }, resumePlace.applied) ? resumePlace : null;
    if (rp) {
      f.push({
        key: "resumePlace",
        label: rp.kind === "remote"
          ? t("boardUi.resumePlaceRemote", "Remote in {{place}} (from your résumé)", { place: rp.label })
          : t("boardUi.resumePlaceNear", "Near {{place}} (from your résumé)", { place: rp.label }),
        clear: () => {
          if (rp.applied.location) setLocation("");
          if (rp.applied.country) setCountry("");
          if (rp.applied.workMode === "remote") setWorkMode((prev) => withoutMode(prev, "remote"));
          setResumePlace(null);
        },
      });
    }
    if (location && !rp?.applied.location) f.push({ key: "location", label: location, clear: () => setLocation("") });
    // A comma-joined selection cannot be a translation key — asking for
    // `categories.design,legal` resolves to nothing and the chip renders the raw
    // slug list. One field names itself; several get a count, the same way the
    // employer chip already does rather than printing a wall of tokens.
    if (category) {
      const cats = category.split(",").filter(Boolean);
      f.push({
        key: "category",
        label: cats.length === 1
          ? t(`jobsPage.categories.${cats[0]}`, cats[0])
          : t("jobsPage.nFields", "{{n}} fields", { n: cats.length }),
        clear: () => setCategory(""),
      });
    }
    // A comma-joined selection cannot be a translation key, the same trap the
    // category chip above records: `experience.senior,expert` resolves to
    // nothing and the chip prints the raw slug list.
    if (experience) {
      const bands = experience.split(",").filter(Boolean);
      f.push({
        key: "experience",
        label: bands.length === 1
          ? t(`jobsPage.experience.${bands[0]}`, bands[0])
          : t("jobsPage.nExperience", "{{n}} levels", { n: bands.length }),
        clear: () => setExperience(""),
      });
    }
    if (maxYears) f.push({ key: "maxYears", label: maxYears === 1 ? t("boardUi.maxYearsOne", "Asks 1 yr or less") : t("jobsPage.maxYearsOption", "Asks {{n}} yrs or fewer", { n: maxYears }), clear: () => setMaxYears(0) });
    // A multi-employer filter gets a count, not a 400-character wall of raw
    // tokens. One employer still shows its name — the resolved display name
    // where the facet knows it, the token only as a last resort.
    if (companyTokens.length > 1) {
      f.push({ key: "company", label: t("jobsPage.companiesChip", "{{n}} companies", { n: companyTokens.length }), clear: () => setCompany("") });
    } else if (company) {
      // The head facet is the top 150 boards, so on nearly every lander the
      // token itself ("Deloitte6", "emqk~ca3~CX_1") was the chip. The rows
      // name their employer; the lander has its name; the token is last.
      f.push({
        key: "company",
        label: companies.find((c) => c.token === company)?.name
          ?? companyNames.current[company]
          ?? (company === landerCompany ? landerCompanyName : undefined)
          ?? company,
        clear: () => setCompany(""),
      });
    }
    if (country && !rp?.applied.country) {
      const cs = country.split(",").filter(Boolean);
      f.push({
        key: "country",
        label: cs.length === 1 ? cs[0] : t("jobsPage.nCountries", "{{n}} countries", { n: cs.length }),
        clear: () => setCountry(""),
      });
    }
    if (salaryFloor > 0) f.push({ key: "salaryFloor", label: `$${salaryFloor / 1000}k+`, clear: () => setSalaryFloor(0) });
    if (salaryCeiling > 0) f.push({ key: "salaryCeiling", label: `≤$${salaryCeiling / 1000}k`, clear: () => setSalaryCeiling(0) });
    if (payBasis) f.push({ key: "payBasis", label: payBasis === "hourly" ? t("jobsPage.payBasisHourly", "Paid hourly") : t("jobsPage.payBasisSalaried", "Salaried"), clear: () => setPayBasis("") });
    if (statedPayOnly) f.push({ key: "statedPay", label: t("jobsPage.statedPay", "States pay"), clear: () => setStatedPayOnly(false) });
    if (includeUnstatedPay) f.push({ key: "inclUnstatedPay", label: t("jobsPage.inclUnstatedPay", "Incl. unstated pay"), clear: () => setIncludeUnstatedPay(false) });
    if (hideAgencies) f.push({ key: "noAgencies", label: t("jobsPage.chipNoAgencies", "No staffing agencies"), clear: () => setHideAgencies(false) });
    // DEPARTMENT IS API-ONLY BY OWNER DECISION, 2026-09-09. The input box is
    // gone from the page (it matched free-text team names on two postings in
    // five and, by its own tooltip, narrowed rather than proved). The server
    // filter, /v1's `department` parameter and the nl-search mapping all stay,
    // so a shared /jobs?department=x link and a parsed sentence can still
    // narrow this board — and an active filter with no chip is the silent-
    // narrowing bug this page has fixed three times. So the chip stays, now
    // prefixed with what it is (the raw value alone made sense only beside a
    // box labelled Department), and clearing it is the only control offered.
    if (department) f.push({ key: "department", label: t("jobsPage.departmentChip2", "Department: {{value}}", { value: department }), clear: () => setDepartment("") });
    if (vendor) {
      const vs = vendor.split(",").filter(Boolean);
      f.push({
        key: "vendor",
        label: vs.length === 1
          // sourceLabel, not the menu: the chip has to name a vendor the URL
          // bound even when the menu no longer offers it, or a reader looking
          // at an empty board is shown a raw column value as the reason.
          ? (sourceLabel(vs[0]) ?? vs[0])
          : t("jobsPage.nVendors", "{{n}} sources", { n: vs.length }),
        clear: () => setVendor(""),
      });
    }
    if (remoteOnly && !workMode) f.push({ key: "remote", label: t("jobsPage.remoteBadge", "Remote"), clear: () => setRemoteOnly(false) });
    // One chip per employment type, same rules as the mode chips below: a
    // per-value chip (a comma list is not a translation key) and a FUNCTIONAL
    // update ("Clear all" runs every clear() in one pass — closures over the
    // same snapshot make last-write win).
    for (const et of employmentType.split(",").filter(Boolean)) {
      f.push({
        key: `etype:${et}`,
        label: t(`jobsPage.employmentType.${et}`, EMPLOYMENT_TYPE_FALLBACK[et as EmploymentTypeKey] ?? et),
        clear: () => setEmploymentType((prev) => prev.split(",").filter((x) => x && x !== et).join(",")),
      });
    }
    // ONE CHIP PER MODE, each independently removable. Interpolating the whole
    // value into `jobsPage.workMode.${workMode}` would ask for a key like
    // "workMode.remote,hybrid", which does not exist — the fallback would print
    // the raw comma-joined string at a visitor.
    for (const m of splitModes(workMode)) {
      if (m === "remote" && rp?.applied.workMode === "remote") continue;
      f.push({
        key: `mode:${m}`,
        label: t(`jobsPage.workMode.${m}`, m),
        // FUNCTIONAL UPDATE, because "Clear all" invokes every chip's clear() in
        // one pass. Each closure captured the SAME `workMode`, so removing
        // "remote" queued "hybrid" and removing "hybrid" queued "remote" — last
        // write won and the board stayed filtered by one mode after the visitor
        // asked for no filters at all. Reading `prev` makes the removals compose
        // instead of overwrite, and fixes rapid successive chip clicks too.
        clear: () => { setWorkMode((prev) => withoutMode(prev, m)); setRemoteOnly(false); },
      });
    }
    // A LABEL PER STEP, not a two-way guess. With only "day" and "week" in the
    // state a ternary covered it; over 1..30 the same ternary would print "This
    // week" on a fourteen-day window.
    if (freshness) {
      f.push({
        key: "freshness",
        label: freshness === "1"
          ? t("jobsPage.freshDay", "Today")
          : freshness === "7"
          ? t("jobsPage.freshWeek", "This week")
          : t("jobsPage.freshDays", "Last {{n}} days", { n: Number(freshness) }),
        clear: () => setFreshness(""),
      });
    }
    // THREE FILTERS USED TO NARROW THE BOARD WITH NO CHIP AND NO WAY OUT.
    //
    // "Clear all" is literally `activeFilters.forEach((f) => f.clear())`, so
    // this array IS the definition of what a filter is. inclUncat and
    // activelyHiringOnly were never in it: they survived Clear all, they were
    // missing from activeFilterCount (the number on the mobile Filters button),
    // and nothing on screen said they were on.
    if (activelyHiringOnly) f.push({ key: "activelyHiring", label: t("jobsPage.chipHiring2", "Actively hiring"), clear: () => setActivelyHiringOnly(false) });
    // A WIDENING toggle, so it gets a chip for visibility and for Clear all, but
    // it only means anything alongside a category. Gated on the sort, matching
    // the checkbox: under a salary sort the server drops the opt-in, so a chip
    // claiming it is active would name a filter the board is not applying.
    if (category && inclUncat && sortMode !== "salary") f.push({ key: "inclUncat", label: t("jobsPage.chipInclUncat", "+ unsorted"), clear: () => setInclUncat(false) });
    return f;
  }, [q, location, category, experience, maxYears, company, companyTokens, country, salaryFloor, salaryCeiling, payBasis, statedPayOnly, includeUnstatedPay, hideAgencies, department, vendor, remoteOnly, workMode, employmentType, freshness, companies, activelyHiringOnly, inclUncat, sortMode, landerCompany, landerCompanyName, resumePlace, t]);
  // WHAT AN EMAIL ALERT CANNOT CARRY (review H1, 2026-12-28). The no-account
  // alert (job-alerts) takes the search words, fields, employers, ONE country,
  // ONE work mode and the place; every other active filter is named to the
  // reader before they subscribe, so a broader alert is never a surprise.
  // CARRYING EVERY FILTER (accounts-tools round 4): with
  // JOB_ALERT_ALL_FILTERS_ON the alert keeps every filter the board can send
  // (job-alerts/alert.ts), so only Actively hiring, which no server
  // predicate reads, is still named. Off, the six as before.
  const alertUncarried = useMemo(() => {
    if (JOB_ALERT_ALL_FILTERS_ON) return activeFilters.filter((f) => f.key === "activelyHiring").map((f) => f.label);
    const oneCountry = /^[A-Za-z]{2}$/.test(country);
    const oneMode = /^(remote|hybrid|onsite)$/.test(workMode);
    return activeFilters
      .filter((f) => {
        if (f.key === "q" || f.key === "location" || f.key === "category" || f.key === "company") return false;
        if (f.key === "country") return !oneCountry;
        if (f.key.startsWith("mode:")) return !oneMode;
        return true;
      })
      .map((f) => f.label);
  }, [activeFilters, country, workMode]);
  // S1: search suggestions — recent searches (local), matching companies
  // (served facet), matching category pages, and a curated common-role list.
  // Everything suggested is real and clickable; nothing invented.
  // D2: list density — compact triples postings per screen for power scanning.
  const [density, setDensity] = useState<"comfortable" | "compact">(() => {
    // GUARDED, like every other storage read in this file except this one was.
    // localStorage ACCESS THROWS — not returns null — when site data is blocked
    // (Chrome "Block all cookies", some in-app and embedded browsers, a
    // sandboxed iframe). This runs in a useState initializer, so the throw
    // happened during render and took the entire board down before first paint:
    // a blank page, not a lost preference.
    try {
      return localStorage.getItem("rb_density") === "compact" ? "compact" : "comfortable";
    } catch {
      return "comfortable";
    }
  });
  const toggleDensity = () => setDensity((d) => {
    const next = d === "comfortable" ? "compact" : "comfortable";
    try { localStorage.setItem("rb_density", next); } catch { /* session-only */ }
    return next;
  });
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [suggestIdx, setSuggestIdx] = useState(-1);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem("rb_recent_searches") ?? "[]"); } catch { return []; }
  });
  useEffect(() => {
    const term = q.trim();
    if (term.length < 3) return;
    const id = setTimeout(() => {
      setRecentSearches((prev) => {
        const next = [term, ...prev.filter((x) => x.toLowerCase() !== term.toLowerCase())].slice(0, 6);
        try { localStorage.setItem("rb_recent_searches", JSON.stringify(next)); } catch { /* cosmetic */ }
        return next;
      });
    }, 2500); // only remember searches the user actually dwelt on
    return () => clearTimeout(id);
  }, [q]);
  const COMMON_ROLES = ["software engineer", "product manager", "data analyst", "registered nurse", "project manager", "account executive", "customer success", "marketing manager", "designer", "accountant", "devops", "recruiter"];
  const suggestions = useMemo(() => {
    const term = q.trim().toLowerCase();
    const recents = (term ? recentSearches.filter((r) => r.toLowerCase().includes(term) && r.toLowerCase() !== term) : recentSearches).slice(0, 4);
    const comps = term.length >= 2 ? companies.filter((c) => c.name.toLowerCase().includes(term)).slice(0, 4) : [];
    const cats = term.length >= 2
      ? CATEGORY_IDS.filter((c) => t(`jobsPage.categories.${c}`, c).toLowerCase().includes(term)).slice(0, 3)
      : [];
    const roles = term.length >= 2 ? COMMON_ROLES.filter((r) => r.includes(term) && r !== term).slice(0, 4) : COMMON_ROLES.slice(0, 6);
    return { recents, comps, cats, roles, count: recents.length + comps.length + cats.length + roles.length };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, recentSearches, companies, t]);
  const flatSuggestions = useMemo(() => [
    ...suggestions.recents.map((v) => ({ kind: "recent" as const, value: v, label: v })),
    ...suggestions.roles.map((v) => ({ kind: "role" as const, value: v, label: v })),
    ...suggestions.comps.map((c) => ({ kind: "company" as const, value: c.token, label: c.name })),
    ...suggestions.cats.map((c) => ({ kind: "category" as const, value: c, label: t(`jobsPage.categories.${c}`, c) })),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [suggestions, t]);
  const applySuggestion = useCallback((sug: { kind: string; value: string }) => {
    if (sug.kind === "company") { setCompany(sug.value); setQ(""); }
    else if (sug.kind === "category") { setCategory(sug.value); setQ(""); }
    else setQ(sug.value);
    setSuggestOpen(false); setSuggestIdx(-1);
  }, []);

  const paletteActions: PaletteAction[] = useMemo(() => [
    { id: "search", label: t("jobsPage.paFocusSearch", "Search postings"), hint: "/", run: () => (document.getElementById("board-search") as HTMLInputElement | null)?.focus() },
    { id: "remote", label: hasMode(workMode, "remote") ? t("jobsPage.paRemoteOff", "Show all locations") : t("jobsPage.paRemoteOn", "Remote only"), run: () => { setWorkMode(toggleMode(workMode, "remote")); setRemoteOnly(false); } },
    { id: "week", label: t("jobsPage.paWeek", "Posted this week"), run: () => setFreshness("7") },
    { id: "today", label: t("jobsPage.paToday", "Posted today"), run: () => setFreshness("1") },
    { id: "entry", label: t("jobsPage.paEntry", "Entry-level roles"), run: () => setExperience("entry") },
    { id: "salary100", label: t("jobsPage.paSalary", "Stated pay $100k+"), run: () => setSalaryFloor(100000) },
    { id: "clear", label: t("jobsPage.paClear", "Clear all filters"), run: () => activeFilters.forEach((f) => f.clear()) },
    { id: "saved", label: t("jobsPage.paSaved", "My saved jobs & tracker"), run: () => navigate("/account#pipeline") },
    { id: "ghost", label: t("jobsPage.paGhost", "Ghost Job Index"), run: () => { window.location.href = "/ghost-job-index"; } },
    // The uploader's anchor is #upload (ResumeUploader, and Index's hash
    // handler reads only that). The old "scan" anchor named no element and
    // landed at the top of the homepage; navigate() also skips the reload.
    { id: "scan", label: t("jobsPage.paScan", "Scan my resume (free)"), run: () => navigate("/resume-checker#upload") },
    { id: "help", label: t("jobsPage.paHelp", "Keyboard shortcuts"), hint: "?", run: () => setHelpOpen(true) },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [remoteOnly, workMode, activeFilters, navigate, t]);


  // Smart zero-result help: when the server really has nothing for this
  // combination, measure which single relaxation helps most (a few cheap
  // countOnly calls, cached per filter signature) and offer it as a button —
  // an actionable exit instead of a dead end. Feeds the same honest instinct
  // as the zero-result telemetry: never pad results, just say what would work.
  const [widenHelp, setWidenHelp] = useState<Array<{ key: string; label: string; count: number; capped: boolean; clear: () => void; similar?: boolean }> | null>(null);
  /**
   * DID THE PROBE ACTUALLY MEASURE EVERY FILTER IT IS ABOUT TO SPEAK FOR?
   *
   * `widenHelp = []` used to be read downstream as "we measured, and nothing
   * helps" — a definite claim about the corpus. It is not: it is also what a
   * BURST OF FAILURES looks like. invokeBoard resolves `{data: null, error}`
   * rather than throwing, so a 429 off the rate budget (the same budget that
   * once took upload and checkout down with it) landed as `count: 0`, fell
   * under the floor, and left an empty array indistinguishable from a real
   * refutation. And the end path probes only the first TWO active chips, so
   * with five filters on, three were never asked about at all.
   *
   * This flag is true only when every candidate came back AND the candidates
   * covered every active filter. The refuting sentence is gated on it; the
   * neutral wording renders otherwise. Same instinct as healthFailed, which
   * exists so "no proven-active companies" is never printed over an RPC error.
   */
  const [widenComplete, setWidenComplete] = useState(false);
  const widenSigRef = useRef("");
  /**
   * TWO DEAD ENDS, ONE MEASUREMENT. A visitor who scrolled to the bottom of
   * eleven results wants the same fact as one who got none: which single filter
   * is costing the most, and how much. The probe below was written for the zero
   * case and is correct for both — it derives its body from the page's own
   * filter state, so it can never advertise a looser query than the one on
   * screen.
   *
   * NARROW ONLY, AND BOUNDED. A browse that ran for six pages has no filter to
   * blame, so relaxations are not the answer there and the burst never fires.
   * The end case also takes TWO candidates where zero takes four: ending narrow
   * is far commoner than ending empty, and every one of these is a board call
   * against a rate budget that has already been exhausted once by ordinary
   * browsing (upload and checkout went down with it).
   *
   * NEVER WHILE "ACTIVELY HIRING" IS ON. That chip has no board predicate — it
   * filters the rows already served, in the browser — so every count a probe
   * could return was measured WITHOUT it. The results summary already withdraws
   * its server totals for exactly this reason (measured by the audit at 7 rows
   * under a 10,000 headline); a "Remove Salary floor — 4,180 openings" button
   * is that same defect wearing a control instead of a headline, and clicking
   * it lands on a page still filtered down to a fraction of the number offered.
   *
   * Hoisted out of the effect so the card can tell "a probe is running" from
   * "no probe was ever asked for" — those two states must not print the same
   * sentence, and rendering the promise over a permanent spinner is what
   * happens when they do.
   */
  // THE PAGE'S OWN COMPANY IS ITS SCOPE, NOT A FILTER TO DROP. On a company
  // page the company chip is in activeFilters (it is the page), so the end of
  // Allegis's 30 roles offered "Remove Allegis Global Solutions — 1,042,809
  // openings", the whole board's count on a 394px button that scrolled a
  // 375px phone sideways (measured 2026-10-17). The relaxations, the end
  // card's "narrow" reading and the burst all read this list instead.
  const relaxableFilters = useMemo(
    () => (onCompanyPage ? activeFilters.filter((c) => c.key !== "company") : activeFilters),
    [onCompanyPage, activeFilters],
  );
  const endTarget = listExhausted && jobs.length > 0 && jobs.length <= PAGE
    && !endCountUnknown && !activelyHiringOnly && relaxableFilters.length > 0
    // NEVER WHEN THE ORDER IS WHAT ENDED THE LIST. endOrderWindowed pages get
    // the sortWindow card, which names the order and offers the order — so a
    // widener burst here would spend two board calls to build buttons nothing
    // renders, against the budget browsing has already exhausted once.
    && !endOrderWindowed;
  useEffect(() => {
    // ROWS ON SCREEN MEAN THIS IS NOT A ZERO RESULT. `data.total` is the EXACT
    // segment, so a query matching only in descriptions has total 0 and a full
    // page — and without the second term every such search burned a four-probe
    // countOnly burst to offer "remove a filter" help underneath results the
    // visitor is already reading.
    // THE CACHE KEY IS CLEARED ON EVERY EARLY RETURN, and that is the whole
    // point of these two assignments. The signature is derived from the filter
    // BODY, which does not carry sortMode, searchNewestFirst or the fit-browse
    // flag — all of which refetch the list. Changing the sort therefore nulled
    // widenHelp on the way in and then hit the identical signature on the way
    // out, early-returned, and left a colon-ended promise of counts sitting
    // over a spinner that never resolved. The signature exists to stop a burst
    // per render, not to survive a refetch.
    if (loading || refreshing || error || !data) { widenSigRef.current = ""; setWidenHelp(null); setWidenComplete(false); return; }
    const zeroTarget = data.total === 0 && jobs.length === 0;
    // TWO DEAD ENDS, ONE MEASUREMENT — see endTarget above, which is hoisted so
    // the terminal card can read the same condition this burst fires on.
    if (!zeroTarget && !endTarget) { widenSigRef.current = ""; setWidenHelp(null); setWidenComplete(false); return; }
    const sig = JSON.stringify([boardFilterBody(filterState), zeroTarget]);
    if (widenSigRef.current === sig) return;
    widenSigRef.current = sig;
    // The probe must carry EVERY active filter. It used to build its own body
    // and had already drifted twice: it omitted workMode and country (each
    // "remove X → N results" button was counted against a looser query than the
    // one on screen), and it sent `remote: remoteOnly` where the list sends
    // `(remoteOnly && !workMode)`. A rescue count that overstates is a broken
    // promise at the exact moment the visitor is most likely to give up, so
    // this now asks the SAME derivation the page was served from.
    // A RELAXATION IS A CHANGE OF STATE, NOT A PATCH TO THE BODY. Each entry
    // switches one control off and the body is DERIVED again, so a relaxation
    // can never disagree with the request the page was served from — the way
    // the body patches it replaced already had: they patched `companies` while
    // the list sends it from companyTokens, and `remote` while the list sends
    // `(remoteOnly && !workMode)`.
    //
    // One entry per chip key. A chip with no entry relaxes nothing, so its
    // button would re-count the identical query and hand a stuck visitor a way
    // out that leads back to the same zero.
    const RELAX: Record<string, Partial<BoardFilterState>> = {
      q: { q: "" }, location: { location: "" }, category: { category: "" },
      experience: { experience: "" }, company: { companyTokens: [] },
      salaryFloor: { salaryFloor: 0 }, remote: { remoteOnly: false }, freshness: { freshness: "" },
      mode: { workMode: "", remoteOnly: false }, country: { country: "" },
      etype: { employmentType: "" },
      salaryCeiling: { salaryCeiling: 0 }, payBasis: { payBasis: "" },
      statedPay: { statedPayOnly: false }, maxYears: { maxYears: 0 },
      department: { department: "" }, vendor: { vendor: "" },
      inclUncat: { inclUncat: false },
      inclUnstatedPay: { includeUnstatedPay: false },
      noAgencies: { hideAgencies: false },
      // activelyHiring has NO board predicate — the chip filters the rows
      // already served, in the browser, against the fill record, which is why
      // its state sits outside BoardFilterState. Its clear() changes nothing
      // the server sees, so the patch that matches it exactly is EMPTY: the
      // probe re-counts the page's own query, a server-side zero counts 0,
      // and the count>0 filter below drops the button — correctly, because
      // switching a browser-side filter off cannot surface rows the server
      // did not send. When THIS toggle is what emptied a served page, the
      // rescue never runs (jobs.length > 0) and the hiringSetAside3 /
      // takedownEmpty disclosure offers the way out instead — it now states the
      // exclusion whenever the filter is on, not only when the page empties. The entry exists so the chip key is
      // accounted for here rather than silently reaching the same {} through
      // the fallback lookup.
      activelyHiring: {},
    };
    // Per-value chips carry compound keys ("mode:remote", "etype:full_time")
    // and their clear() removes ONE value from the family's comma list. The
    // family-prefix fallback alone probed those with the WHOLE family cleared,
    // so with two types selected and zero results the button advertised the
    // family-cleared count while clicking left the other value on — a strict
    // subset of the same zero, another dead end behind a number that promised
    // openings. Each active value gets an EXACT entry whose patch is precisely
    // what its chip's clear() does; the family fallback then only serves a
    // compound key nothing here specializes.
    for (const et of filterState.employmentType.split(",").filter(Boolean)) {
      RELAX[`etype:${et}`] = { employmentType: filterState.employmentType.split(",").filter((x) => x && x !== et).join(",") };
    }
    for (const m of splitModes(filterState.workMode)) {
      // remoteOnly resets alongside, exactly as the mode chip's clear() does.
      RELAX[`mode:${m}`] = { workMode: withoutMode(filterState.workMode, m), remoteOnly: false };
    }
    const candidates = relaxableFilters.slice(0, zeroTarget ? 4 : 2);
    // TRY A SIMILAR SEARCH (round 11). "staff accountant" in Chicago ended at
    // 2 results with only "Remove 'staff accountant' — 7,957 openings", which
    // drops the job itself. The job alert mail's rule (src/lib/similar-search,
    // the digest's widenTitleQuery verbatim) takes the level off instead:
    // "accountant" there reaches 23. One more probe, counted exactly as the
    // removals are, and offered only when it beats this page like them. It is
    // not a filter, so it stays out of widenComplete's "we checked each one".
    const similarQ = filterState.q ? widenTitleQuery(filterState.q) : null;
    let cancelled = false;
    (async () => {
      // Asked alongside the removals, the same countOnly read with q swapped;
      // a failed read is no measurement and leaves the button out.
      const similarProbe = similarQ && similarQ !== filterState.q.trim().toLowerCase()
        ? invokeBoard<{ total?: number; relatedTotal?: number; countCapped?: boolean; relatedCapped?: boolean }>({
            action: "list", countOnly: true, includeFacets: false,
            ...boardFilterBody({ ...filterState, q: similarQ }),
            noIntent: noIntent || undefined,
          }).then(({ data: r, error: e }) => (e || r == null ? null : {
            key: "q:similar", label: similarQ, clear: () => setQ(similarQ), similar: true,
            count: (r.total ?? 0) + (r.relatedTotal ?? 0), capped: r.countCapped === true || r.relatedCapped === true,
          }), () => null)
        : Promise.resolve(null);
      const probed = await Promise.all(candidates.map(async (c) => {
        try {
          // countCapped was dropped by the type parameter, so a relaxation
          // whose count hit the server ceiling advertised the cap as an exact
          // figure: "Remove country — 10,000 openings" when the truth is more.
          // This is the same defect just fixed server-side, surviving on the
          // client because the flag was never asked for.
          const { data: r, error: probeError } = await invokeBoard<{ total?: number; relatedTotal?: number; countCapped?: boolean; relatedCapped?: boolean }>({
            action: "list", countOnly: true, includeFacets: false,
            // Compound keys hit their exact per-value entry above; the family
            // prefix stays as the fallback for any key left unspecialized.
            ...boardFilterBody({ ...filterState, ...(RELAX[c.key] ?? RELAX[c.key.split(":")[0]] ?? {}) }),
            noIntent: noIntent || undefined,
          });
          // A FAILED PROBE IS NOT A MEASUREMENT OF ZERO — it is the absence of
          // a measurement, and it must leave the sample rather than join it as
          // a nought. invokeBoard RESOLVES `{data: null, error}` instead of
          // throwing, so the catch below never saw a 429, a WAF bounce or a
          // 500: they arrived here as `(r?.total ?? 0) + … = 0`, were dropped
          // by the floor, and turned into "we checked, and nothing helps" — a
          // definite statement about the corpus manufactured out of our own
          // rate limit. Null keeps them out of the sample entirely.
          if (probeError || r == null) return null;
          // BOTH SEGMENTS, and before the `> 0` filter below. Counting only the
          // exact segment would advertise "1 opening" for a relaxation that
          // surfaces 94 rows, or drop the button entirely when the relaxation
          // surfaces nothing but description matches — which is the case a
          // stuck visitor most needs offered.
          return { ...c, count: (r.total ?? 0) + (r.relatedTotal ?? 0), capped: r.countCapped === true || r.relatedCapped === true };
        } catch { return null; }
      }));
      const results = probed.filter((r): r is NonNullable<typeof r> => r !== null);
      const similarResult = await similarProbe;
      // A RELAXATION MUST BEAT THE PAGE IT IS OFFERED ON. `count > 0` is the
      // right floor for a zero result and far too low for a terminal one: at
      // the foot of eleven results, "drop the pay floor — 11 openings" widens
      // nothing and reads as a promise. On the end path a candidate has to
      // surface strictly more than this search already reached.
      const floor = zeroTarget ? 0 : pageTotalCount;
      if (!cancelled) {
        // The similar search leads: it keeps the job the visitor asked for.
        setWidenHelp([
          ...(similarResult && similarResult.count > floor ? [similarResult] : []),
          ...results.filter((r) => r.count > floor).sort((a, b) => b.count - a.count),
        ]);
        // WHAT THE EMPTY ARRAY IS ALLOWED TO MEAN. Only when every candidate
        // answered AND the candidates were the whole active filter set may the
        // card say the relaxations were checked and refuted. Two of five chips
        // probed is not "we checked your filters", and two probes that both
        // failed is not a measurement at all.
        setWidenComplete(results.length === candidates.length && candidates.length === activeFilters.length);
      }
    })();
    return () => { cancelled = true; };
    // The disable this once carried is gone: the terminal path reads four more
    // values than the zero path did, and a suppressed dep list that no longer
    // covers what the effect reads is how a probe goes on describing the
    // previous filter set.
  }, [loading, refreshing, error, data, activeFilters, filterState, endTarget, jobs.length, pageTotalCount, noIntent]);

  /**
   * DID THE SERVER ITSELF SAY THE PAGING IS OVER?
   *
   * `listExhausted` is the complement of the load-more GATE, and that gate ends
   * paging on a count comparison when the server is SILENT on hasMore — one
   * wasted click was the whole cost of being wrong, so a heuristic was fine
   * there. It is not fine under a sentence. A response carrying rows the counts
   * do not cover (a related segment served without relatedTotal, ring rows past
   * the FTS count, or an OLD deployed function that predates hasMore — this
   * project's documented deploy failure, where a bundle over ~4.5MB reports
   * success and serves the previous version) satisfies `jobs.length >=
   * pageTotalCount` on page 1 and would have printed "You've reached the end"
   * over a search the board never said was finished.
   */
  const endServerConfirmed = data?.hasMore === false;
  /**
   * ARE THESE ROWS EVEN MATCHES FOR THE FILTERS AS TYPED?
   *
   * The close-match rescue and the semantic tier serve rows the query did not
   * match — each card wears a "close match" chip and a disclosure sits above
   * the list — and on the fuzzy path `total` counts only what the rescue
   * reached. A completeness claim about "these filters" over a page of
   * approximations is a claim about a search that returned nothing.
   */
  const endApproximate = !!data?.fuzzy || !!data?.fuzzyExtra || !!data?.exactWordMatch
    || jobs.some((j) => j.closeMatch === true);
  /**
   * MAY THE CARD SAY "THAT'S EVERYTHING THAT MATCHES"?
   *
   * Only when the server named a count, did not cap it, served rows covering
   * it, and confirmed the end itself. hasMore:false is NOT exhaustion on every
   * route: `deepPageable` excludes the company and simple retrievers and the
   * SYMBOL route precisely so they never promise a page that would come back
   * empty, which means those routes report hasMore:false AT THEIR WINDOW EDGE
   * while `total` still names a far larger match set. Measured server-side:
   * q="c++" publishes total 1682 and stops serving at SQL rank 200. The old
   * card printed "You've seen everything this search reaches" three inches
   * below a header reading "Showing 178 of 1,682" — the page contradicting
   * itself on one screen, with the new sentence the one that was wrong.
   *
   * The benign case (grouping shortfall: `total` counts ungrouped rows) cannot
   * be told from the harmful one on the client, so the completeness claim is
   * withheld in BOTH rather than thresholded. What is left is a paging
   * statement, which is true either way.
   */
  const endComplete = endServerConfirmed && !endCountUnknown && !endApproximate
    && data?.countCapped !== true && data?.relatedCapped !== true && data?.relatedUnavailable !== true
    && jobs.length >= pageTotalCount;
  /**
   * WHICH OF THE THREE ENDINGS THE TERMINAL CARD IS RENDERING.
   *
   * They are not the same visitor and one card for all three would be the lazy
   * answer:
   *
   *  "unknown" — the server produced no count. It can still say the paging is
   *    over, because hasMore:false is the server's own word, but it must not
   *    put a figure on the search or offer a measured relaxation, since the
   *    counter that would measure it is the one that did not answer. This
   *    branch says the least of the three.
   *
   *  "narrow" — filters are active and the whole search fitted inside one page.
   *    The filters are what ended it, so the wideners the zero-result rescue
   *    already measures are exactly what this visitor wants.
   *
   *  "broad" — pages of results and nothing to blame. Relaxing a filter is not
   *    the move; an alert is, and that is the one thing this moment never
   *    offered.
   *
   * Two states sit in front of those three because neither can honestly wear
   * any of them:
   *
   *  "unconfirmed" — the server never said hasMore, so the end is our
   *    inference, not its word. It gets a sentence that says exactly that.
   *
   *  "hidden" — the page has rows but the visitor's own browser-side filters
   *    (dismissals, hide-viewed, Actively hiring) leave none on screen. The
   *    counted headlines read off `shownCount`, so this used to render "End of
   *    results — 0 openings shown for these filters" over an empty list, and
   *    offer wideners measured against a page nobody can see.
   */
  /**
   * WHICH ENDING THE TERMINAL CARD IS RENDERING — six now, not five.
   *
   * "sortWindow" is the ending endOrderWindowed describes (declared above
   * endTarget, with the measurement). It sits AFTER "unknown" deliberately: its
   * body quotes the match count, so it may only fire where the server published
   * one it stands behind. A newest page the database ordered over the WHOLE
   * match set publishes no count at all (total null) and ends as "unknown",
   * which is the honest card for it.
   */
  const endKind: "unknown" | "narrow" | "broad" | "unconfirmed" | "hidden" | "sortWindow" =
    !endServerConfirmed ? "unconfirmed"
    : shownCount === 0 ? "hidden"
    : endCountUnknown ? "unknown"
    : endOrderWindowed ? "sortWindow"
    : relaxableFilters.length > 0 && jobs.length <= PAGE ? "narrow"
    : "broad";

  // Disclosure-aware filtering: some filters can only match postings whose
  // employer DISCLOSED the field, so switching one on silently drops every
  // posting that simply didn't say. Measured on the live board: a $80k floor
  // takes 572,348 postings to 10,374 — a 98% collapse that is mostly silence,
  // not low pay (only ~4% of postings state salary at all; work mode ~8%).
  // Without this the user reads a small number as "this board is empty" instead
  // of "this many employers were willing to tell me". One extra countOnly with
  // the disclosure filter dropped gives the honest denominator; it only fires
  // while such a filter is active, so the common path costs nothing.
  const [disclosure, setDisclosure] = useState<{ kind: "salary" | "workMode"; shown: number; hidden: number } | null>(null);
  /**
   * HOW MANY ROWS THIS PAGE'S OWN FILTER FAMILY ACTUALLY HIDES — kept even when it
   * is not worth a sentence, because ZERO is the answer that changes other copy.
   *
   * `disclosure` above is set only when the count is worth printing, so it
   * collapses "we measured nothing hidden" and "we could not measure" into the
   * same `null`. The withheld-coverage sentence needs to tell those apart: it
   * asserts "roles that don't say are hidden by it, not absent", and on a page
   * where the filter hides nothing that clause describes behaviour the page does
   * not have. MEASURED live 2026-09-26: {"action":"list","vendor":"pinpoint"} and
   * the same body with workMode "remote,hybrid,onsite" both return total 3,554 —
   * every pinpoint posting states a mode, so the mode filter hides exactly zero
   * rows, and the sentence still said some were hidden.
   *
   * null means "no exact measurement" (no family on this page, a capped
   * denominator, a cancelled probe) and the sentence keeps its general wording.
   */
  const [hiddenMeasured, setHiddenMeasured] = useState<number | null>(null);
  const discSigRef = useRef("");
  useEffect(() => {
    // Category is the same defect in a different coat: 35% of the board was
    // unclassifiable at the last audit, and picking a field silently drops all
    // of it. The honest denominator here is NOT "everything without the filter"
    // (the user doesn't want other fields) — it's specifically the postings we
    // couldn't classify, so we count category='other' against the same filters.
    // EVERY pay control counts as the pay disclosure, not just the floor. The
    // ceiling, the hourly/salaried basis and the stated-pay flag all read the
    // same published figure and hide the same silent majority; only the floor
    // used to trigger this line, so the three new ways to ask the question
    // would each have hidden 80% of the board without the sentence that says so.
    const kind: "salary" | "workMode" | null =
      (salaryFloor || salaryCeiling || payBasis || statedPayOnly) ? "salary"
        : (workMode || remoteOnly) ? "workMode" : null;
    if (!kind || loading || refreshing || error || !data || typeof data.total !== "number" || data.total === 0) {
      setDisclosure(null);
      setHiddenMeasured(null);
      discSigRef.current = "";
      return;
    }
    const sig = JSON.stringify([kind, boardFilterBody(filterState), data.total]);
    if (discSigRef.current === sig) return;
    discSigRef.current = sig;
    let cancelled = false;
    (async () => {
      try {
        const probe = (patch: Partial<BoardFilterState>) => invokeBoard<{ total?: number; countCapped?: boolean }>({
          action: "list", countOnly: true, includeFacets: false,
          // Drop ONLY the disclosure-dependent controls and re-derive; every
          // other constraint stays. The whole pay BAND goes together — floor,
          // ceiling, basis and the stated-pay flag all narrow to the same
          // published figure, so dropping one and keeping the others would
          // count a denominator that is still hiding the postings this line
          // exists to count.
          ...boardFilterBody({ ...filterState, ...patch }),
          noIntent: noIntent || undefined,
        });
        // THE WORK-MODE SENTENCE COUNTS WHAT IT SAYS IT COUNTS.
        //
        // It says "don't say remote, hybrid, or on-site". The old figure was
        // (count with the whole mode filter dropped) − (this page's total),
        // which INCLUDES every posting stated hybrid or on-site — rows the
        // reader excluded on purpose, counted as rows that never said.
        // Measured live under Remote: "Another 787,292 openings … don't say",
        // most of them stated. So the mode kind issues a SECOND count, with
        // the mode filter set to every stated value at once, and the unstated
        // denominator is the difference between the two: dropped − any-stated.
        // One extra countOnly, only while a mode filter is on — the sentence
        // keeps its wording and the number becomes the one it describes.
        // The pay kind is unchanged: "don't state a salary" was already the
        // exact complement of the band, so one probe still suffices.
        const [dropped, anyStatedRes] = kind === "salary"
          ? [await probe({ salaryFloor: 0, salaryCeiling: 0, payBasis: "" as const, statedPayOnly: false }), null]
          : await Promise.all([
              probe({ workMode: "" as const, remoteOnly: false }),
              probe({ workMode: "remote,hybrid,onsite", remoteOnly: false }),
            ]);
        const r = dropped?.data;
        const stated = anyStatedRes?.data;
        const without = r?.total;
        if (cancelled || typeof without !== "number") return;
        // The server caps this count at 10,000 and flags it. Subtracting the
        // filtered total from a CAPPED total and presenting the difference as
        // exact understates it without bound: measured hidden 9,863 against a
        // true 19,361 — 49.1% short. If the denominator is capped we cannot
        // state the gap, so we say nothing rather than a comfortable number.
        if (r?.countCapped) { setDisclosure(null); setHiddenMeasured(null); return; }
        let hidden: number;
        if (kind === "salary") {
          hidden = without - data.total;
        } else {
          // Both halves of a difference must be exact, or the difference is
          // not a number this page can publish.
          const anyStated = stated?.total;
          if (typeof anyStated !== "number" || stated?.countCapped) { setDisclosure(null); setHiddenMeasured(null); return; }
          hidden = without - anyStated;
        }
        // WHEN "MOSTLY" STOPPED BEING THE BAR.
        //
        // This printed only while the hidden rows OUTNUMBERED the shown ones,
        // on the reasoning that a silent majority is the only thing worth
        // saying. But the board-wide coverage percentage in the results header
        // is now withheld on any narrowed page (coverageStillBoardWide), so on
        // a slice that states pay on more than half its rows this exact,
        // in-scope sentence was the ONLY figure left — and it was the one being
        // suppressed. MEASURED live 2026-09-26: country=CA + healthcare states
        // an annual figure on 1,300 of 2,243 (58.0%), so 943 openings were
        // hidden by the filter and nothing on the page said so, while the
        // header said 24%. Any number of hidden rows is worth a sentence; zero
        // is not, and zero is the case where the old bar was doing real work
        // (vendor=pinpoint + all three work modes hides not one row).
        //
        // The bar drops to "anything at all" ONLY where `hidden` is exactly the
        // postings that DIDN'T SAY, which is what the sentence claims it is:
        //   • the work-mode kind, by construction — dropped − any-stated;
        //   • the pay kind only when "States pay" is the whole band, so
        //     dropped − total is exactly the rows with no annual figure.
        // With a floor, a ceiling or a pay basis in the band, `hidden` also
        // contains rows that DID state pay and fell outside the band, and that
        // difference is not the sentence's subject — so those keep the old
        // majority bar rather than printing more often under a wording that
        // does not describe them.
        const unstatedExactly = kind === "workMode" || (statedPayOnly && !salaryFloor && !salaryCeiling && !payBasis);
        const worthSaying = unstatedExactly ? hidden > 0 : hidden > data.total;
        setDisclosure(worthSaying ? { kind, shown: data.total, hidden } : null);
        // RECORDED WHETHER OR NOT IT IS PRINTED. This is the exact, in-scope
        // number, and the withheld-coverage sentence below reads it to decide
        // whether it may claim that rows are hidden at all.
        setHiddenMeasured(hidden);
      } catch { /* advisory only — never block the board */ }
    })();
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, refreshing, error, data, salaryFloor, salaryCeiling, payBasis, statedPayOnly, workMode, remoteOnly, filterState, noIntent]);

  // Inline keyword highlighting: the posting's own text with the fit
  // keywords marked in place — green for terms the resume covers, amber for
  // gaps. Only possible because we hold both sides; no other board can.
  // JD headings that mark a section start. Conservative: a short standalone
  // line matching a known heading — anything else renders as before. EN plus
  // the highest-frequency DE/FR/ES equivalents on the board.
  const JD_HEADING = /^\s*(what you(?:'|’)ll (?:do|be doing)|responsibilities|your (?:role|mission|profile|tasks)|the role|role overview|requirements|qualifications|what (?:you(?:'|’)ll|we(?:'|’)re looking for|you bring|we offer|we expect)|about (?:you|us|the role|the team|the job)|who you are|nice to have(?:s)?|bonus points|benefits|perks|compensation|why (?:join|you(?:'|’)ll love it)|skills(?: (?:&|and) experience)?|duties|deine aufgaben|dein profil|wir bieten|vos missions|votre profil|tus funciones|requisitos|beneficios|ofrecemos)\s*:?\s*$/i;

  const descContent = useMemo(() => {
    if (!detailDesc || !detailJob) return null;
    const clean = decodeEntities(detailDesc);
    const hitList = (hits[detailJob.id] ?? []).filter((k) => k.length > 1);
    const missList = (misses[detailJob.id] ?? []).filter((k) => k.length > 1);
    const hitSet = new Set(hitList.map((k) => k.toLowerCase()));
    const missSet = new Set(missList.map((k) => k.toLowerCase()));
    const esc = (k: string) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = hitList.length + missList.length > 0
      ? new RegExp(`(${[...hitList, ...missList].map(esc).join("|")})`, "gi")
      : null;
    const renderText = (text: string, keyBase: string) => {
      if (!re) return <>{text}</>;
      return (
        <>
          {text.split(re).map((part, i) => {
            const lower = part.toLowerCase();
            if (hitSet.has(lower)) return <mark key={`${keyBase}-${i}`} className="bg-success/20 text-success rounded px-0.5">{part}</mark>;
            if (missSet.has(lower)) return <mark key={`${keyBase}-${i}`} className="bg-warning/20 text-warning rounded px-0.5">{part}</mark>;
            return part;
          })}
        </>
      );
    };
    // Sectionize: split on heading lines; needs >=2 real headings to engage.
    const lines = clean.split("\n");
    const sections: Array<{ title: string | null; body: string[] }> = [{ title: null, body: [] }];
    for (const line of lines) {
      if (line.trim().length <= 60 && JD_HEADING.test(line)) {
        sections.push({ title: line.trim().replace(/:\s*$/, ""), body: [] });
      } else {
        sections[sections.length - 1].body.push(line);
      }
    }
    const titled = sections.filter((sec) => sec.title);
    if (titled.length < 2) {
      return { sections: null, plain: renderText(clean, "p") };
    }
    return {
      plain: null,
      sections: sections
        .map((sec) => ({ title: sec.title, text: sec.body.join("\n").trim() }))
        .filter((sec) => sec.title !== null ? true : sec.text.length > 0)
        .map((sec, si) => ({ title: sec.title, node: renderText(sec.text, `s${si}`) })),
    };
  }, [detailDesc, detailJob, hits, misses]);
  const descHasHighlights = !!detailJob && ((hits[detailJob.id]?.length ?? 0) + (misses[detailJob.id]?.length ?? 0)) > 0;

  // Salary context: the posting's own stated pay vs the field's live median —
  // shown only when the currencies MATCH (never converted, never mixed) and a
  // real benchmark exists (n>=30 gate lives in the RPC).
  const detailSalaryContext = useMemo(() => {
    if (!detailJob?.salary || !detailJob.category || !benchmarks) return null;
    const b = benchmarks[detailJob.category];
    if (!b) return null;
    // THE SAME CONTEXT THE EDGE PASSES, or this comparison annualises the very
    // wage the board refused to annualise — and the caveat rendered one fold down
    // promises it does not ("part-time and casual rates are left un-annualized").
    // Called bare, parseSalaryStructured("USD 22.00 per hour") returns 45,760 and
    // the panel printed a percentage against the median floor from it, while the
    // row's own salary_min_annual is NULL: Robinson Oil's "Part-time Cashier" is a
    // live row and a fixture in this bundle. With the posting's own title and body
    // the parse returns annualMin null, and the existing guard below then shows no
    // comparison at all, which is the honest answer.
    // NOT detailJob.employmentType: that is the stored enum, and while the shared
    // guard now reads its underscore spelling, the vendor's third state is
    // normalised to full_time — so passing it could only ever weaken this, never
    // strengthen it. The title and the description are the posting's own words.
    const p = parseSalaryStructured(detailJob.salary, detailJob.country ?? null, {
      title: detailJob.title ?? null,
      description: detailDesc ?? null,
    });
    if (!p?.annualMin || !p.currency || p.currency !== b.currency) return null;
    const pct = Math.round(((p.annualMin - b.median) / b.median) * 100);
    return { median: b.median, currency: b.currency, n: b.n, pct };
  }, [detailJob, detailDesc, benchmarks]);

  // ── ONE POSTING, READ: THE LISTING VOCABULARY'S PostingDetail ────────────
  // The lg+ pane, the phone sheet's body and a company page's opened job are
  // one component (src/components/jobs/listing/PostingDetail.tsx). What the
  // board computes from its own state reaches it as slots: the gated closure
  // record and the decision summary, the inline fit, the employer's filings,
  // the Ontario panel, the hand-off to the reader's own AI, how applying works
  // here, the field's pay benchmark and similar openings. The blocks below are
  // the old pane's own, moved, so each keeps the gate it was built on.
  const curveOf = useCallback((token: string | null | undefined): FillCurve | undefined =>
    !token ? undefined : curveByToken[token] ?? (token === landerCompany ? hiringCurve ?? undefined : undefined),
  [curveByToken, landerCompany, hiringCurve]);
  // A LAP-READ BOARD'S POSTING IS RE-CHECKED WHEN IT IS OPENED (S14X-244).
  // openDetail's rule waits for a re-check stamp six hours old, and a board
  // read in laps restamps its rows on every partial visit, so the rule almost
  // never opened on exactly the boards whose closures we cannot prove. Here
  // the posting is verified once per page, whatever the stamp says, inside
  // job-board's own per-address verify allowance. A stamp past six hours is
  // openDetail's (it already fired); no stamp, or a posting already marked
  // missing, is never verified (the lookup failed, or the answer is in).
  const lapVerified = useRef<Set<string>>(new Set());
  useEffect(() => {
    const job = detailJob;
    if (!job || !job.recheckedAt || job.missingSince || lapVerified.current.has(job.id)) return;
    const curve = curveOf(job.token);
    if (!curve || !LAP_MODE_BUCKETS.includes(String(curve.observability_bucket ?? ""))) return;
    if (Date.now() - Date.parse(job.recheckedAt) > VERIFY_ON_VIEW_AFTER_HOURS * 3600_000) return;
    lapVerified.current.add(job.id);
    invokeBoard({ action: "verify", ids: [job.id] }).catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps -- invokeBoard is a plain closure over stable refs
  }, [detailJob, curveOf]);
  // THE STAMP DATES THE BOARD'S FEED READ, AND PRINTS ONLY ON A BOARD WE READ
  // IN FULL (Track 1, A3). A board read in laps says so instead of a stamp
  // that would claim the read covered every posting on it.
  const servedOf = useCallback((job: BoardJob): ListingServed => {
    const curve = curveOf(job.token);
    return {
      missingSince: job.missingSince ?? null,
      recheckedAt: feedReadStatable(curve) ? job.recheckedAt ?? null : null,
      partialRead: !!curve && LAP_MODE_BUCKETS.includes(String(curve.observability_bucket ?? "")),
    };
  }, [curveOf]);
  // The posting's link, copied for a person (the old pane's Share control).
  const copyPostingLink = useCallback((job: BoardJob) => {
    const url = `${window.location.origin}/jobs?job=${encodeURIComponent(job.id)}`;
    void copyText(url).then((ok) => toast({ title: ok
      ? t("jobsPage.shareCopied", "Link copied — anyone can open this posting")
      : t("jobsPage.shareFailed", "Couldn't copy the link") }));
  }, [t]);
  // What a hand-off carries besides the id: the employer's own link, title and
  // name, so a prompt pasted where the connector is not added still helps.
  const handoffJobOf = (job: BoardJob): HandoffJob => ({
    id: job.id,
    sendable: isSendableVendor(job.id),
    applyUrl: cleanApplyUrl(job.applyUrl),
    title: job.title,
    company: listingEmployer(job),
  });
  // Everything about a posting that is housekeeping, in its ⋯ menu.
  const postingMenu = (job: BoardJob): PostingMenuActions => ({
    onReport: (_j, reason) => { void reportJob(job, reason); },
    reported: reportedIds.has(job.id),
    onHide: () => dismissJob(job),
    onCompare: () => toggleCompare(job.id),
    compared: compareIds.includes(job.id),
    onCopyLink: () => copyPostingLink(job),
    // No hand-off for a posting the connector refuses (S14X-054).
    aiHandoff: isWithheldSource(postingSource(job)) ? undefined : () => handOffJobToAgent(handoffJobOf(job), rememberedHostName(), trackBoard, t),
  });
  // The board's Apply re-checks the posting (verifyJob) on the click, so the
  // pane, the sheet and the card's siblings may say so; the posting page's
  // Apply runs no check and never passes it.
  const applyFrom = (job: BoardJob) => { trackApply(job); void promoteApplied(job); void verifyJob(job); };
  const howApplyingFor = (job: Pick<BoardJob, "applyUrl">) => {
    const sys = applySystem(cleanApplyUrl(job.applyUrl));
    return sys?.named ? <HowApplyingWorks systemKey={sys.source} systemLabel={sys.label} rechecksOnApply headingLevel={3} /> : null;
  };

  const renderDetail = (inSheet: boolean) => detailJob ? (() => {
    const onLander = !!landerCompany && detailJob.token === landerCompany;
    const surface = inSheet ? "sheet" as const : onLander && landerOneEmployer ? "company" as const : "board" as const;
    // "See all N open roles at X": on a company page the page's ONE figure,
    // printed the way the header prints it; on the board the servable count
    // of the employer's group (the company facet's `open`, never the
    // unfiltered count), from 2 roles up, scoped to the same group it counts.
    const entry = detailJob.token
      ? companies.find((c) => c.token === detailJob.token || (Array.isArray(c.tokens) && c.tokens.includes(detailJob.token!)))
      : undefined;
    const cnt = entry?.open;
    const scope = entry ? scopeTokensOf(entry) : (detailJob.token ? [detailJob.token] : []);
    const openRolesLink = onLander
      ? (landerOneEmployer && landerModel?.openRoles && landerModel.name.name
        ? { count: landerModel.openRoles, href: companyLanderPath(landerCompany!), name: landerModel.name.name, onClick: (e: React.MouseEvent<HTMLAnchorElement>) => { e.preventDefault(); closeDetail(); } }
        : null)
      : typeof cnt === "number" && cnt >= 2 && detailJob.token && listingEmployer(detailJob)
        ? {
            count: { value: cnt, floor: false, asOf: null },
            href: companyHref(detailJob.token),
            name: listingEmployer(detailJob),
            onClick: (e: React.MouseEvent<HTMLAnchorElement>) => { e.preventDefault(); setCompany(scope.join(",")); closeDetail(); window.scrollTo({ top: 0, behavior: "smooth" }); },
          }
        : null;
    return (
      <PostingDetail
        job={detailJob}
        surface={surface}
        description={{
          text: detailDesc,
          state: detailLoading ? "loading" : detailDesc ? "loaded" : "unavailable",
          onRetry: detailFailed ? () => { void openDetail(detailJob); } : undefined,
        }}
        served={servedOf(detailJob)}
        slots={{
          layoffLine: <LayoffFilingLine row={layoffFilingOf(detailJob.token)} country={detailJob.country} />,
          // NEVER ON A BOARD NAME TWO HIRING SYSTEMS SHARE: the filings are
          // matched to the token, and the token is two employers.
          lcaLine: !isCollidedToken(detailJob.token) && (
            <LcaFiledWagesLine companyToken={detailJob.token ?? ""} companyName={companyDisplayName(detailJob.company)} socCode={null} worksiteState={null} />
          ),
          // Ontario postings only: the reader returns no row for anything
          // outside CA-ON, so the page holds no opinion about which are in scope.
          ontario: (
            <OntarioEsaDisclosures postingId={detailJob.id} postingUrl={detailJob.applyUrl} />
          ),
          applicationAnswers: REAL_QUESTION_PREFIXES.some((p) => detailJob.id.startsWith(p)) ? (
            <Button size="sm" variant="outline" className="gap-1.5" disabled={preparingId === detailJob.id} onClick={() => prepareApplication(detailJob)}>
              {preparingId === detailJob.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MessageSquare className="w-3.5 h-3.5" />}
              {t("jobsPage.prepAnswers", "Prep answers")}
            </Button>
          ) : undefined,
          agentHandoff: (
            <>
              {saveAsk === detailJob.id && !savedIds.has(detailJob.id) && (
                <SaveFromLinkPrompt
                  jobId={detailJob.id}
                  signedIn={!!session}
                  onSave={() => { setSaveAsk(null); void saveJob(detailJob); }}
                  onDismiss={() => setSaveAsk(null)}
                />
              )}
              {/* A POSTING THE CONNECTOR REFUSES IS NOT HANDED TO IT (S14X-054):
                  agent-mcp withholds every row of these systems, so the prompt
                  asked the agent for an id it would be refused. */}
              {isWithheldSource(postingSource(detailJob)) ? (
                <p className="text-xs text-muted-foreground" data-handoff-withheld="">
                  {t("boardUi.handoffWithheld", "The AI connector does not hand on {{system}} postings: open this one here instead.", { system: systemLabel(postingSource(detailJob)) ?? postingSource(detailJob) })}
                </p>
              ) : (
                <JobAgentHandoff job={handoffJobOf(detailJob)} track={trackBoard} />
              )}
            </>
          ),
          howApplying: howApplyingFor(detailJob),
          fit: (
            <>
              {typeof fits[detailJob.id] !== "number" && resumeAvailable && !fitRanking && (
                <button
                  type="button"
                  onClick={toggleFitRanking}
                  className="w-full rounded-xl border border-primary/40 bg-primary/5 hover:bg-primary/10 transition-colors p-3 text-sm text-left flex items-center gap-2"
                >
                  <Target className="w-4 h-4 text-primary shrink-0" />
                  <span className="text-foreground font-medium">
                    {t("jobsPage.detailFitCta", "Show my fit score for this role — uses your saved resume")}
                  </span>
                </button>
              )}
              {fitRanking && fits[detailJob.id] === undefined && !fitHeldOf(detailJob.id) && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {t("jobsPage.detailFitLoading", "Scoring this posting against your resume…")}
                </div>
              )}
              {/* A SCORE THAT IS NOT COMING IS SAID, NOT SPUN (S14X-294): an id
                  in a refused or failed batch stayed undefined forever, under
                  a spinner. */}
              {fitRanking && fits[detailJob.id] === undefined && fitHeldOf(detailJob.id) && (
                fitHeldOf(detailJob.id) === "limit" ? (
                  // NOT A DEAD END (Check fit round 6): the list's allowance is
                  // spent, but a reader's own Check fit (the pane's own button,
                  // just above) has its own allowance in job-fit, so the note
                  // says that instead of only "not scored".
                  <p className="rounded-xl border border-dashed border-border bg-muted/20 p-3 text-sm text-muted-foreground" data-fit-held="limit">
                    {t("fitCheck.paneLimit", "The list's free scoring is used up for now. Check fit still scores this one.")}
                  </p>
                ) : (
                  <p className="rounded-xl border border-dashed border-border bg-muted/20 p-3 text-sm text-muted-foreground" data-fit-held="failed">
                    {t("boardUi.fitNotScoredFailed", "Not scored: the scorer did not answer for this posting. Try again from the note above the list.")}
                  </p>
                )
              )}
              {/* AN HONEST NULL IS NOT A LOW SCORE, and it used to render as
                  nothing at all. job-fit answers `fits[id] = null` for a
                  posting it holds no stored description for; that panel was
                  indistinguishable from one whose posting genuinely scored 4%,
                  and the reader had no way to tell "we could not measure this"
                  from "your résumé is a poor match". Only one of those is about
                  them. */}
              {fitRanking && fits[detailJob.id] === null && (
                <div className="rounded-xl border border-dashed border-border bg-muted/20 p-3 text-sm" data-unscored={fitWhy[detailJob.id] ?? "no_description"}>
                  {/* WE HOLD THIS ONE'S DESCRIPTION (S14X-052): a posting the
                      scorer could not read is not one we hold nothing for. */}
                  {fitWhy[detailJob.id] === "no_resume_terms" ? (
                    <>
                      <p className="font-semibold mb-1">
                        {t("boardUi.unscoredResumeTerms", "Not scored — we recognised no skill or tool in your résumé")}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {t("boardUi.unscoredResumeTermsBody", "The scorer reads English keywords only, and found none in your résumé, so there was nothing to compare against this posting. There is no percentage here; that is the absence of a measurement, not a weak one.")}
                      </p>
                    </>
                  ) : fitWhy[detailJob.id] === "no_recognised_terms" ? (
                    <>
                      <p className="font-semibold mb-1">
                        {t("boardUi.unscoredTerms", "Not scored — we can't read this posting's terms yet")}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {t("boardUi.unscoredTermsBody", "We hold its description, but the scorer recognised no skill or tool in it: it reads English keywords only. There is no percentage here; that is the absence of a measurement, not a weak one.")}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="font-semibold mb-1">
                        {t("jobsPage.detailNotScored", "Not scored — we hold no description for this posting")}
                      </p>
                      <p className="text-[12px] text-muted-foreground">
                        {t("jobsPage.detailNotScoredBody", "The scorer had nothing to compare your resume against, so there is no percentage here. That is the absence of a measurement, not a weak one.")}
                      </p>
                    </>
                  )}
                </div>
              )}
              {typeof fits[detailJob.id] === "number" && (
                <div className="rounded-xl border border-border bg-card p-3 text-sm">
                  {/* THE CARD'S WORDS, NOT A PERCENTAGE (round 7). The pane said
                      "Your keyword fit: 14%" beside a card and a Check fit
                      panel that both said "Possible match" for the same
                      posting: two verdicts, and 14% reads as a fail. The tier,
                      with the number in its tooltip, as on the card. */}
                  {(() => {
                    const pct = fits[detailJob.id] as number;
                    const tier = fitTierOf(pct);
                    return (
                      <p className="font-semibold mb-1" data-detail-fit-tier={tier}>
                        <span className={tier === "strong" ? "text-success" : tier === "possible" ? "text-warning" : "text-muted-foreground"}
                          title={t("boardUi.fitScoreTip", { defaultValue: "Keyword fit score {{pct}} out of 100: how far this posting's recognised keywords and your résumé overlap, lowered when the posting asks for more years than your résumé shows. It is not the share of the posting's keywords you already have.", pct })}>
                          {tier === "strong" ? t("jobsPage.matchStrong", "Strong match") : tier === "possible" ? t("jobsPage.matchPossible", "Possible match") : t("jobsPage.matchStretch", "Stretch")}
                        </span>
                      </p>
                    );
                  })()}
                  {(hits[detailJob.id]?.length ?? 0) > 0 && (
                    <p className="text-[12px] text-muted-foreground">
                      {t("jobsPage.matchedKeywords", "You already have:")} {hits[detailJob.id]!.slice(0, 6).join(", ")}
                    </p>
                  )}
                  {(misses[detailJob.id]?.length ?? 0) > 0 && (
                    <p className="text-[12px] text-muted-foreground">
                      {t("jobsPage.missingKeywords", "Missing from your resume:")} {misses[detailJob.id]!.slice(0, 6).join(", ")}
                    </p>
                  )}
                </div>
              )}
            </>
          ),
          decision: (
            <>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs empty:hidden" data-detail-record="">
                {(() => {
                  // NO ROW IS NOT A VERDICT — the same rule the card slot has
                  // always had, now applied here too. get_company_fill_curve
                  // answers for every token it is handed, so a missing row means
                  // the batch is still in flight, this token fell past the
                  // 200-token cap, or the posting carries no token at all. In
                  // none of those did we ask about THIS employer, and rendering
                  // "we hold no closure record for this employer" over an
                  // unasked question is the same fabrication as the original
                  // defect. A row that came back 0/0 IS an answer, and it still
                  // takes the unreadable branch below.
                  const detailCurve = detailJob.token ? curveByToken[detailJob.token] : undefined;
                  if (!detailCurve) return null;
                  // BOTH HALVES, COMBINED ONCE. The closure verdict and the
                  // growth verdict meet in activelyHiringVerdict; the badge
                  // says which half admitted this employer, and the unread
                  // branches say which half we could not read.
                  const detailGrowth = growthOf(detailJob.token);
                  const detailReading = gatedHiringRecord(detailCurve);
                  const closes = detailReading.verdict;
                  const growth = growthVerdict(detailGrowth);
                  const combined = activelyHiringVerdict(closes, growth);
                  if (combined === "positive") {
                    return (
                      <span
                        className="inline-flex items-center gap-1 text-success"
                        title={hiringBadgeTip(closes, growth, detailCurve, detailGrowth)}
                      >
                        <Activity className="w-3 h-3" />
                        {t("jobsPage.hiringBadge2", "Actively hiring")}
                      </span>
                    );
                  }
                  // Held, and withheld by the gate: never "no closure record".
                  if (combined === "unknown" && detailReading.withheld !== null) return withheldBadge(detailCurve);
                  if (combined === "unknown" && hiringRecordSlot(closes) === "unreadable") {
                    return (
                      <span
                        className="inline-flex items-center gap-1 text-muted-foreground"
                        title={t("jobsPage.noRecordBadgeTip", "We hold no record of a posting from this employer coming off the board. That happens two ways we cannot tell apart from here: on a board bigger than one visit can read, no closure is observable to us at all until we complete a provable full pass and then watch a role go after it; on a board we do read in full, it simply means nothing came down while we watched. Either way it is a gap in our record and says nothing about whether they are hiring.")}
                      >
                        <Info className="w-3 h-3" />
                        {t("jobsPage.noRecordBadge", "No closure record")}
                      </span>
                    );
                  }
                  if (combined === "unknown" && growth === "unknown") {
                    // The closure half was read and found no pattern; the
                    // growth half could not be read. That is still not a no.
                    return (
                      <span
                        className="inline-flex items-center gap-1 text-muted-foreground"
                        title={t("jobsPage.growthUnreadBadgeTip", "We could not read this board's posting rate: {{reason}}. That is a gap in our record, not a sign they are not hiring.", { reason: growthWhy(growthUnknownReason(detailGrowth)) })}
                      >
                        <Info className="w-3 h-3" />
                        {t("jobsPage.growthUnreadBadge", "Posting rate unread")}
                      </span>
                    );
                  }
                  return null;
                })()}
              </div>
              {(() => {
                const hh = detailJob.token ? curveByToken[detailJob.token] : undefined;
                const f = fits[detailJob.id];
                const age = paneAgeDays(detailJob);
                // ROLES on both sides (20261008110000): the roles that stayed
                // down against the roles that came back, never an event count.
                const fills = hh?.filled_roles_90d ?? 0;
                const churn = hh?.relisted_roles_90d ?? 0;
                const clauses: string[] = [];
                if (typeof f === "number") {
                  clauses.push(f >= 20
                    ? t("jobsPage.verdictFitStrong", "strong keyword fit for your résumé")
                    : f >= 10
                      ? t("jobsPage.verdictFitPossible", "possible fit — check the gaps below")
                      : t("jobsPage.verdictFitStretch", "a stretch for your current résumé"));
                }
                if (typeof age === "number" && age <= 3) clauses.push(t("jobsPage.verdictFresh", "posted {{d}}d ago, by the employer's own date", { d: age }));
                // WHAT THE COUNT NOW MEANS, IN THE WORDS THE COUNT SUPPORTS.
                // This read "genuinely fills roles" while closed_90d carried a
                // seven-day tenure floor — a board cycling roles every three
                // days (BoxLunch: 2512 closures, median tenure 3.0 days, none
                // at seven) failed that floor and got no clause at all. The
                // floor is deleted on purpose, so fills_90d now counts those
                // too, and "genuinely fills" became a claim its own number no
                // longer supports. What is left is exactly what we watched:
                // roles came off this board and did not come back.
                //
                // AND THE BAR IS READ ONCE, NOT TYPED AGAIN. This line was
                // `fills >= 3 && churn <= fills` — the same arithmetic as the
                // chip, with the threshold spelled as a literal, so the two
                // surfaces could drift and neither could grow a third state.
                // It goes through the gated verdict like everything else: a
                // count the employer page withholds is not printed here either.
                const reading = gatedHiringRecord(hh);
                const verdict = reading.verdict;
                if (verdict === "closes") clauses.push(t("jobsPage.verdictTakedownsObserved", "we watched {{n}} of its roles come off the board and stay off", { n: fills }));
                if (hh && reading.withheld !== null) clauses.push(t("jobsPage.verdictRecordWithheld", "we hold a closure record for this employer: {{why}}", { why: withheldWhy(hh) }));
                // THE THIRD STATE, SAID OUT LOUD IN THE PLACE PEOPLE DECIDE.
                // This block answers "should I apply?", and on a windowed
                // employer it used to answer it while silently omitting that we
                // hold no closure record at all — the reader could not tell a
                // employer we had watched and found nothing from one we had
                // never been able to watch.
                //
                // AND IT NEEDS A ROW TO SAY IT. `hh` is undefined while the
                // batch is in flight, past the 200-token cap, and on a posting
                // with no token — none of which is a fact about this employer's
                // record, so the sentence would be asserting the state of a
                // question we never asked. The cause is not asserted either:
                // windowing and a quiet fully-read board are indistinguishable
                // from here.
                if (hh && verdict === "unknown" && reading.withheld === null) clauses.push(t("jobsPage.verdictNoRecord", "we hold no closure record for this employer, so we cannot say either way — that can be a board bigger than one visit can read, where no closure of theirs is observable to us, or an employer who took nothing down while we watched"));
                // THE GROWTH CLAUSE, on the same three-state rule. "grew"
                // prints both of OUR observation dates and both counts beside
                // the rate, and says board, not employer; "unknown" names the
                // gate that refused (and needs a row, for the same reason the
                // closure clause does); "no-growth" is the one reading a clause
                // may keep silent about — and if it were said, it would never
                // be said as "shrinking".
                const dg = growthOf(detailJob.token);
                const dgv = growthVerdict(dg);
                if (dg && dgv === "grew") clauses.push(t("jobsPage.verdictGrew", "its board served {{latest}} roles on {{latestDay}} against {{baseline}} on {{baselineDay}} — {{pct}}% more, counted from our own daily observation", growthFigures(dg)));
                if (dg && dgv === "unknown") clauses.push(t("jobsPage.verdictGrowthUnread", "we could not read its posting rate — {{reason}}", { reason: growthWhy(growthUnknownReason(dg)) }));
                // The neutral re-post sentence (Track 1, A2): what the test saw,
                // with no reading of the employer's intent, and only where the
                // gate lets the count print at all (relistCaution asks it).
                if (relistCaution(hh)) clauses.push(t("jobsPage.verdictChurnFloor", "{{n}} roles we watched come down came back under the same posting or had another posting with the same title live when they came down", { n: churn }));
                const paceGate = paceStatable(hh) ? hiringRecordGate(hh) : null;
                if (paceGate && paceGate.ceiling14 !== null && paceGate.ceiling14 >= URGENT_FILL_RATE_MIN) {
                  // "up to", and the coverage share named when it is thin.
                  // The fill share is a CEILING for the same reason the relist
                  // counts are floors: the collector logs one superseded
                  // closure per title per 24h, so the relists it drops never
                  // enter the risk set at all and the fills that remain take a
                  // larger share of a smaller cohort. And this clause used to
                  // state the rate flat while the panel two blocks below stated
                  // the same number with its coverage qualifier attached — one
                  // page, one number, two standards of honesty. Where the
                  // re-post test files fills as re-posts (or cannot say), the
                  // gate's ceiling is every takedown, and the clause says so.
                  clauses.push((paceGate.ceilingBasis === "fills"
                    ? t("jobsPage.verdictFillRateCeiling", "takes up to {{pct}}% of its roles down for good within {{d}} days", { pct: asPct(paceGate.ceiling14), d: URGENT_FILL_MAX_DAYS })
                    : t("jobsPage.verdictTakedownCeiling", "takes up to {{pct}}% of its roles down within {{d}} days, counting every takedown", { pct: asPct(paceGate.ceiling14), d: URGENT_FILL_MAX_DAYS }))
                    + (coverageBand(hh!.dated_coverage) === "qualified"
                    ? " " + t("jobsPage.fillCoverageQualifierClause", "(across the {{pct}}% of its roles that carry the company's own posting date)", { pct: asPct(hh!.dated_coverage) })
                    : ""));
                } else if (paceGate && paceGate.neverHalf.ok) {
                  // The honest opposite of "fills fast": a bound, never a
                  // number, and read from S (every takedown) through the gate,
                  // not from a censored fill median alone.
                  clauses.push(t("jobsPage.verdictSlowFill", "we never see half its roles come down and stay down inside {{d}} days", { d: FILL_SUPPORT_MAX_DAYS }));
                }
                if (clauses.length === 0) return null;
                const caution = relistCaution(hh);
                // `fills >= 3` was typed here too — a third spelling of the bar,
                // in the condition that decides whether this panel's headline
                // reads "Worth applying now". It reads the shared verdict now,
                // which also makes the headline refuse an employer whose
                // re-lists outnumber its take-downs without reaching the
                // caution's own floor of ten. Withholding the headline is the
                // one thing an unknown verdict may do here: "What the data says"
                // asserts nothing about the employer, and the clause list above
                // has already said, in words, that we hold no record for them.
                const go = !caution && typeof f === "number" && f >= 20 && verdict === "closes" && typeof age === "number" && age <= 7;
                return (
                  <div className={`rounded-xl border p-3 text-sm ${go ? "border-success/40 bg-success/5" : caution ? "border-warning/40 bg-warning/5" : "border-border bg-muted/30"}`}>
                    <p className={`font-semibold mb-0.5 ${go ? "text-success" : caution ? "text-warning" : "text-foreground"}`}>
                      {go
                        ? t("jobsPage.verdictGo", "Worth applying now")
                        : caution
                          ? t("jobsPage.verdictCaution", "Apply with expectations")
                          : t("jobsPage.verdictNeutral", "What the data says")}
                    </p>
                    <p className="text-[13px] text-muted-foreground">{clauses.join(" · ")}</p>
                  </div>
                );
              })()}
              {(() => {
                const age = paneAgeDays(detailJob);
                if (age === null) return null;
                const rawField = detailJob.category ? fillCurveByCategory?.[detailJob.category] ?? null : null;
                // A field row that cannot carry a rate is not a weaker fact, it
                // is no fact: below the RPC's own bar, or built on too few
                // employer-stated dates, it renders as nothing at all.
                const field = canStateFillRate(rawField, rawField?.window_days) ? rawField : null;
                const fieldQualified = !!field && coverageBand(field.dated_coverage) === "qualified";
                const hh = detailJob.token ? curveByToken[detailJob.token] : undefined;
                const employer = paceStatable(hh) ? hh : null;
                // Only when this posting has actually been up longer than the
                // horizon the employer usually resolves roles inside, and only
                // when that employer's record can carry the claim at all.
                const outlived = !!employer && age > URGENT_FILL_MAX_DAYS
                  && employer.still_open_14 <= 0.5;
                const employerQualified = !!employer && coverageBand(employer.dated_coverage) === "qualified";
                if (!field && !outlived) return null;
                return (
                  <div className="rounded-xl border border-border bg-muted/30 p-3 text-[13px] space-y-1">
                    <p className="text-foreground font-semibold">
                      {t("jobsPage.postingAgeLead", "Posted {{days}} days ago, by the date the company states on its own feed.", { days: age })}
                    </p>
                    {field && (
                      <p
                        className={outstaysFieldHorizon(age, field) ? "text-warning" : "text-muted-foreground"}
                        title={t("jobsPage.fieldCurveBasis", "From our lifecycle log: every role we watched, measured from the employer's own stated posting date and from no other date. Roles that are still up, and roles that passed our 30-day cap, are counted as unfinished rather than left out — leaving them out is what made the old figure the same in every field. A field with too thin a record gets no figure at all.")}
                      >
                        {/* NO SAMPLE COUNT HERE, AND THE SHARES ARE BOUNDS.
                            This printed n_at_risk_14 under the words "measured
                            over": that is the count still UNDER OBSERVATION at
                            day 14, so it excludes every role that already
                            filled, relisted or was censored before the horizon
                            — precisely the roles the rate is about. It shrinks
                            as the rate rises, and it can be smaller than the
                            fill count it claims to cover. The category contract
                            carries no cohort column, so the count is dropped
                            rather than relabelled; the window is the honest
                            basis and it stays. The split is bounded because the
                            collector drops duplicate relists, which makes every
                            relist figure a floor and the fill share a ceiling.
                            The RPC's COMMENT ON mandates that qualifier; it was
                            being applied to the counts and not to the shares
                            built from the same deduped rows. */}
                        {t("jobsPage.fieldCurveCompareBounded", "{{gone}}% of {{field}} roles are off the board within {{d}} days — up to {{fillPct}}% taken down for good, at least {{relistPct}}% re-listed. Measured over every role in this field that we watched in the last {{window}} days.", {
                          gone: asPct(1 - field.still_open_14),
                          field: t(`jobsPage.categories.${detailJob.category}`, detailJob.category ?? ""),
                          d: URGENT_FILL_MAX_DAYS,
                          fillPct: asPct(field.fill_rate_14),
                          relistPct: asPct(field.relist_rate_14),
                          window: field.window_days,
                        })}
                        {fieldQualified && (
                          <> {t("jobsPage.fillCoverageQualifier", "Across the {{pct}}% of these roles that carry a posting date from the company itself.", { pct: asPct(field.dated_coverage) })}</>
                        )}
                        {field.median_censored ? (
                          <> {t("jobsPage.fieldMedianCensored", "We did not see half of them come down inside {{d}} days, so there is no typical figure to give.", { d: FILL_SUPPORT_MAX_DAYS })}</>
                        ) : (
                          <> {t("jobsPage.fieldMedian", "Half of these roles were taken down for good by day {{d}}.", { d: Math.round(field.median_days_to_fill ?? 0) })}</>
                        )}
                        {/* THE TABLE'S OWN DATE, on every clause drawn from it:
                            the stamp of the run that computed the map, and
                            "carried" when the refresh named it stale. */}
                        {fillCurveComputedAt && (
                          <> {fillCurveCarried
                            ? t("jobsPage.fieldCurveAsOfCarried", "Field figures as of {{when}}, carried forward: the latest hourly recomputation did not finish, so this is the previous run's figure.", { when: fillCurveWhen })
                            : t("jobsPage.fieldCurveAsOf", "Field figures as of {{when}}.", { when: fillCurveWhen })}</>
                        )}
                      </p>
                    )}
                    {outlived && (
                      <p className="text-muted-foreground">
                        {/* THE SHARE AND ITS INTERVAL, NOT A MIDPOINT — AND THE
                            SAMPLE IS THE COHORT, NOT THE SURVIVORS. The rate is
                            estimated over this employer's whole dated cohort
                            from day 0. The count printed beside it used to be
                            n_at_risk_14, which is the number still under
                            observation AT day 14 — the roles that had not yet
                            done anything. Sixty fills at day three and forty
                            roles still open at day twenty gave "60%, measured
                            over 40 roles", and 60% of 40 is 24 when 60 came
                            down. That is the closed_90d-beside-a-null-median
                            defect this whole change exists to delete, rewritten
                            as a sentence. dated_n is the cohort the durations
                            were actually computed from, and it is never smaller
                            than the fills it covers. */}
                        {/* A FILL SHARE ONLY WHERE THE RE-POST TEST FILES FILLS AS
                            FILLS (the gate's ceilingBasis "fills", the rule
                            fillShareStatable reads; paceStatable already held). Where it reads other sites, the only
                            figure left is every takedown, with no re-listed
                            share: the clause list above already says so. */}
                        {hiringRecordGate(employer!).ceilingBasis === "fills"
                          ? t("jobsPage.employerOutlivedCurveBounded", "That is longer than this employer usually leaves a role up: {{gone}}% of its roles are off the board within {{d}} days — up to {{fillPct}}% taken down for good ({{lo}}–{{hi}}%), at least {{relistPct}}% re-listed.", {
                            gone: asPct(1 - employer!.still_open_14),
                            d: URGENT_FILL_MAX_DAYS,
                            fillPct: asPct(employer!.fill_rate_14),
                            lo: asPct(employer!.fill_rate_14_lo),
                            hi: asPct(employer!.fill_rate_14_hi),
                            relistPct: asPct(employer!.relist_rate_14),
                          })
                          : t("jobsPage.employerOutlivedEveryTakedown", "That is longer than this employer usually leaves a role up: {{gone}}% of its roles are off the board within {{d}} days, counting every takedown.", {
                            gone: asPct(1 - employer!.still_open_14),
                            d: URGENT_FILL_MAX_DAYS,
                          })}{" "}
                        {t("jobsPage.employerOutlivedCurveBasisDated", "Measured over the {{n}} of its roles that carry the company's own posting date, across {{tracking}} days of tracking.", { n: fmtCount(employer!.dated_n), tracking: employer!.tracking_days })}
                        {employerQualified && (
                          <> {t("jobsPage.fillCoverageQualifier", "Across the {{pct}}% of these roles that carry a posting date from the company itself.", { pct: asPct(employer!.dated_coverage) })}</>
                        )}
                      </p>
                    )}
                  </div>
                );
              })()}
            </>
          ),
          // THE FINDING FIRST, THE METHOD UNDERNEATH: the comparison with the
          // field's advertised pay floor leads, the benchmark and its sample sit
          // under it, and the annualization caveat is one click down in a real
          // disclosure. NOT ONE CAVEAT WAS DROPPED: the sample size, the
          // currency, "postings that state pay", the x2080/x260 arithmetic and
          // the part-time exception are all here, under the same keys; the
          // n>=30 floor and the same-currency gate stay in detailSalaryContext.
          payContext: detailSalaryContext ? (
            <>
              {detailSalaryContext && (
                <div className="mt-1">
                  <p className={`text-[12px] font-semibold ${detailSalaryContext.pct > 0 ? "text-success" : detailSalaryContext.pct < 0 ? "text-warning" : "text-foreground"}`}>
                    {detailSalaryContext.pct > 0
                      ? t("jobsPage.salaryAbove", "{{pct}}% above the median floor", { pct: detailSalaryContext.pct })
                      : detailSalaryContext.pct < 0
                        ? t("jobsPage.salaryBelow", "{{pct}}% below the median floor", { pct: Math.abs(detailSalaryContext.pct) })
                        : t("jobsPage.salaryLevel", "About level with the median floor")}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {t("jobsPage.salaryContext", "Field median floor: {{sym}}{{median}} ({{currency}}, from {{n}} postings that state pay)", {
                      sym: { USD: "$", EUR: "€", GBP: "£" }[detailSalaryContext.currency] ?? "",
                      median: fmtCount(Math.round(detailSalaryContext.median)),
                      currency: detailSalaryContext.currency,
                      // GROUPED. This was the only figure in the block
                      // printed raw, so the sentence read "from 17668
                      // postings" beside a median written "$114,000".
                      n: fmtCount(detailSalaryContext.n),
                    })}
                  </p>
                  {/* The median blends hourly/daily/monthly rates
                      annualized — without saying so the number reads as
                      a pure annual-salary median. Same key, same words,
                      one fold down. */}
                  <details className="text-[11px] text-muted-foreground">
                    <summary className="cursor-pointer hover:text-foreground focus-visible:outline-none focus-visible:underline">
                      {t("jobsPage.salaryContextBasisSummary", "How this median is measured")}
                    </summary>
                    <p className="mt-0.5">
                      {t("jobsPage.salaryContextBasis", "hourly, daily and monthly rates annualized (hourly ×2080, daily ×260); part-time and casual rates are left un-annualized")}
                    </p>
                  </details>
                </div>
              )}
            </>
          ) : undefined,
          employerContext: <EmployerContext companyToken={detailJob.token} source={postingSource(detailJob)} companyName={detailJob.company} postingTitle={detailJob.title} />,
          similar: (
            <>
              {(() => {
                const fallback = jobs.filter((j) => j.category === detailJob.category && j.id !== detailJob.id).slice(0, 4);
                const list = similarJobs.length > 0 ? similarJobs : fallback;
                return list.length > 0 ? (
                  <div className="pt-2 border-t border-border">
                    <p className="text-[12px] font-semibold text-muted-foreground mb-2">{t("jobsPage.detailSimilar", "Similar openings on the board")}</p>
                    <ul className="space-y-1.5">
                      {list.map((j) => (
                        <li key={j.id}>
                          <button type="button" className="text-left text-sm text-primary hover:underline" onClick={() => void openDetail(j)}>
                            {j.title}
                          </button>
                          <span className="text-[11px] text-muted-foreground"> · {j.company}{displayLocation(j.location).text ? ` · ${displayLocation(j.location).text}` : ""}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null;
              })()}
            </>
          ),
        }}
        openRolesLink={openRolesLink}
        back={!onLander || !landerModel ? undefined
          : landerModel.variant === "collision"
            ? { label: t("listing.detail.backBoards", "Back to boards named “{{token}}”", { token: landerCompany }), onBack: () => closeDetail() }
            // The hub's name is the board's own (boardName gives the listing
            // site's name), never an agency's.
            : landerModel.name.name ? { label: t("listing.detail.back", "Back to {{name}}", { name: landerModel.name.name }), onBack: () => closeDetail() } : undefined}
        onApply={() => applyFrom(detailJob)}
        onCheckFit={() => checkFit(detailJob)}
        checkFitBusy={fitFetching === detailJob.id}
        onClose={() => closeDetail()}
        // Hiding the posting from its own pane closes the pane: the card left
        // the list, and the pane kept showing the posting just hidden.
        menu={{ ...postingMenu(detailJob), onHide: () => { dismissJob(detailJob); closeDetail(); } }}
        saved={savedIds.has(detailJob.id)}
        onToggleSave={() => saveOrOpenTracker(detailJob)}
        highlight={{ have: hits[detailJob.id] ?? [], missing: misses[detailJob.id] ?? [] }}
        sectionsOpen={isSmallScreen ? 0 : 3}
        onSectionOpen={(title) => trackBoard("jd_section_open", { title: title.slice(0, 40) })}
        onCategory={(c) => { setCategory(String(c)); closeDetail(); window.scrollTo({ top: 0, behavior: "smooth" }); }}
        onEmployerClick={(e, href) => leavePanelFor(e, href)}
      />
    );
  })() : null;
  const detailInner = renderDetail(false);
  // What the company page's rail and phone accordion print.
  const landerAbout = onCompanyPage && landerModel ? {
    model: landerModel,
    token: landerCompany!,
    profile: landerProfile,
    record: landerRecordInput,
    layoffRows: landerLayoffFilings,
    payStated: null,
    howApplying: howApplyingFor({ applyUrl: jobs.find((j) => j.token === landerCompany)?.applyUrl ?? "" }),
  } : null;
  // The filter row's patches, applied to the page's own state.
  const applyFilterPatch = (p: Partial<FilterBarValue>) => {
    if ("q" in p) setQ(p.q ?? "");
    if ("location" in p) setLocation(p.location ?? "");
    if ("workMode" in p) setWorkMode(p.workMode ?? "");
    if ("employmentType" in p) setEmploymentType(p.employmentType ?? "");
    if ("freshness" in p) setFreshness(p.freshness ?? "");
    if ("category" in p) setCategory(p.category ?? "");
    if ("experience" in p) setExperience(p.experience ?? "");
    if ("statedPayOnly" in p) setStatedPayOnly(!!p.statedPayOnly);
    if ("vendor" in p) setVendor(p.vendor ?? "");
    if ("country" in p) setCountry(p.country ?? "");
    if ("hideAgencies" in p) setHideAgencies(!!p.hideAgencies);
  };
  const filterBarOptions = {
    fields: CATEGORY_IDS.map((c) => ({ value: c, label: t(`jobsPage.categories.${c}`, c) })),
    seniority: EXPERIENCE_IDS.map((e) => ({ value: e, label: t(`jobsPage.experience.${e}`, e) })),
    systems: VENDOR_OPTIONS,
    countries: (countryFacet.length ? countryFacet.map((c) => c.country) : fallbackCountries).map((c) => ({ value: c, label: countryLabel(c) })),
  };
  const sortOptions = [
    ...(q.trim() ? [{ value: "relevance", label: t("jobsPage.sortRelevance", "Relevance") }] : []),
    { value: "newest", label: t("jobsPage.sortNewest", "Newest first") },
    { value: "salary", label: t("jobsPage.sortSalary", "Highest stated salary") },
    ...(!q.trim() ? [{ value: "discovered", label: t("jobsPage.sortDiscovered2", "Newest, undated by our date") }] : []),
  ];
  const applySort = (v: string) => {
    if (v === "salary") { setSortMode("salary"); return; }
    if (v === "discovered") { setSortMode("discovered"); setSearchNewestFirst(false); return; }
    setSortMode("newest");
    if (q.trim()) setSearchNewestFirst(v === "newest");
  };

  // THE RESUME DROP, RENDERED IN TWO PLACES FROM ONE DEFINITION.
  //
  // On a phone this panel sat above the results: 91px of a paid-conversion
  // surface between the reader and the first job, on a page where the first
  // card already began 1,054px down. It now appears after the third card on
  // mobile — still early, but behind evidence that the board has jobs worth
  // ranking — and stays where it was on desktop, where it costs nothing.
  //
  // One definition, two call sites: duplicating forty lines of drag handlers
  // is how the two copies drift.
  const resumeDropPanel = (display: string) => (
              <div
                data-resume-drop={resumeAvailable === null ? "pending" : "offered"}
                aria-hidden={resumeAvailable === null ? true : undefined}
                onDragOver={(e) => { e.preventDefault(); setResumeDragOver(true); }}
                onDragLeave={() => setResumeDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setResumeDragOver(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) void handleBoardResumeFile(f);
                }}
                className={`rounded-lg border px-3 py-2 ${display} flex-wrap items-center gap-x-3 gap-y-1.5 transition-colors ${
                  resumeDragOver ? "border-primary bg-primary/10 border-dashed shadow-glow" : "border-primary/30 bg-primary-tint shadow-highlight"
                }`}
              >
                {parsingResume ? <Loader2 className="w-4 h-4 text-primary shrink-0 animate-spin" /> : <Upload className="w-4 h-4 text-primary shrink-0" />}
                <p className="text-[13px] text-foreground flex-1 min-w-[200px]">
                  {parsingResume
                    ? t("jobsPage.dropParsing", "Reading your résumé…")
                    : t("jobsPage.dropTitleScoped", "Drop your résumé here — we'll find the roles it matches and rank them by fit in seconds.")}
                </p>
                <label className="inline-flex">
                  <input
                    type="file"
                    accept=".pdf,.docx,.txt"
                    className="hidden"
                    disabled={parsingResume}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleBoardResumeFile(f);
                      e.target.value = "";
                    }}
                  />
                  <span className="cursor-pointer inline-flex items-center rounded-lg bg-primary text-primary-foreground text-[13px] font-semibold px-3 py-1 hover:bg-primary/90">
                    {t("jobsPage.dropBrowse", "Choose file")}
                  </span>
                </label>
                {/* Secondary link folds away below sm — it wrapped the banner to
                    a third row on 375px screens; the primary path stays. */}
                <button onClick={() => navigate("/resume-checker#upload")} className="hidden sm:block text-[12px] text-muted-foreground hover:text-foreground hover:underline">
                  {t("jobsPage.dropScannerLink", "or run the full free scan")}
                </button>
              </div>
  );

  // THE COMPANY PAGE'S TITLE AND DESCRIPTION, BY VARIANT, FROM THE MODEL'S
  // NAME. They said "{company} jobs: open roles from their own hiring
  // system" on every token: of USAJOBS (a listing site, not an employer), of
  // a board name two employers share (naming the first row's employer on a
  // page that names none), and of a nameless zero page from the raw token
  // (2026-10-18 review). Each now matches the page's own heading.
  //
  // ONE BUILDER WITH THE BAKE (SEO-007, R3): the employer, agency and federal
  // listing heads come from src/lib/seo/board-heads.ts, whose English is the
  // bake's own, and an agency's board says "roles listed by a staffing
  // agency" as its baked page does. On a load of the baked file the baked
  // title and description are kept (SEO preferBakedHead below).
  const headT: HeadT = (key, defaultValue, vars) => t(key, { defaultValue, ...(vars ?? {}) });
  // One role reads as the count-free sentence ("1 open roles" is not English).
  const headCount = landerModel?.openRoles && landerModel.openRoles.value > 1
    ? fmtCount(landerModel.openRoles.value, { lng: i18n.language || "en", floor: landerModel.openRoles.floor })
    : null;
  const landerSeo: { title: string; description: string } | null = !landerCompany || !landerModel ? null
    : landerModel.variant === "usajobs"
      ? companyBoardHead({
          kind: "usajobs",
          // The hub's own strings (the company shard, whose English rides in
          // the bundle), with no English typed here: this file may not spell
          // a dormant source's label (a-vendor-list-typed-by-hand guard).
          name: t("companyProfile.usajobs.h1"),
          possessive: "",
          n: headCount,
          t: headT,
          usajobsH1: t("companyProfile.usajobs.h1"),
          capLine: t("companyProfile.usajobs.cap", { cap: FEDERAL_LISTING_RESULT_CAP.toLocaleString(i18n.language || "en") }),
        })
      : landerModel.variant === "collision"
        ? {
            title: t("companyProfile.collision.h1", "Open roles on boards named “{{token}}”", { token: landerCompany }),
            description: tPlural(t, "companyProfile.collision.lead", landerModel.boards.length, { n: landerModel.boards.length },
              "{{n}} hiring system carries a board with this name. Nothing we hold says whether they are one employer, so this page shows no employer facts.",
              "{{n}} hiring systems carry a board with this name. Nothing we hold says whether they are one employer, so this page shows no employer facts."),
          }
        // A zero page lists no roles: its head names none either (round 3
        // review, 2026-10-25: every zero page's title and description said
        // the employer had open roles).
        : landerModel.variant === "zero"
        ? zeroPageHead(t, landerModel, landerCompany)
        : !landerModel.name.name || landerModel.name.generic
          ? {
              title: t("companyProfile.h1Generic", "Roles on the “{{label}}” board", { label: landerModel.name.name ?? landerCompany }),
              description: t("companyProfile.subtitleGeneric", "Live jobs straight from this board's own hiring system."),
            }
          : companyBoardHead({
              kind: landerModel.variant === "agency" ? "agency" : "employer",
              name: landerModel.name.name,
              possessive: possessive(landerModel.name.name),
              n: headCount,
              t: headT,
            });
  const fieldHead = landerCategory ? fieldBoardHead({ label: t(`jobsPage.categories.${landerCategory}`, landerCategory), t: headT }) : null;
  const boardHead = jobsBoardHead({ t: headT });

  // THE NO-ACCOUNT ALERT FOR THIS VIEW: its own filters and its name, for the
  // box at the foot of the page and the dialog a signed-out Save search,
  // "Alert me" or Watch opens (growth round 4).
  const boardAlert = (): { params: JobAlertParams; label: string } => {
    const qText = q.trim();
    const one = (v: string, re: RegExp) => (re.test(v) ? v : undefined);
    // A company lander alerts on the employer's whole scope, the same boards
    // /companies' Follow sends, so both keys match (companies round 11 review M3).
    const companies = landerCompany && landerScope?.length ? landerScope : company ? company.split(",").map((c) => c.trim()).filter(Boolean) : [];
    const params: JobAlertParams = {
      q: qText || undefined,
      category: category || undefined,
      companies: companies.length ? companies : undefined,
      country: one(country, /^[A-Za-z]{2}$/),
      workMode: one(workMode, /^(remote|hybrid|onsite)$/),
      location: location.trim() || undefined,
      // EVERY FILTER ON SCREEN (round 4), the same values saveCurrentSearch
      // saves for a member; kept by job-alerts only while
      // JOB_ALERT_ALL_FILTERS_ON (otherwise dropped there, as before).
      ...(JOB_ALERT_ALL_FILTERS_ON ? {
        country: country || undefined,
        workMode: workMode || ((remoteOnly && !workMode) ? "remote" : undefined),
        companies: landerScope ?? (companies.length ? companies : undefined),
        includeUncategorised: category && inclUncat ? true : undefined,
        experience: experience || undefined,
        employmentType: employmentType || undefined,
        salaryFloor: salaryFloor || undefined,
        maxAgeDays: Number(freshness) || undefined,
        salaryCeiling: salaryCeiling || undefined,
        payBasis: payBasis || undefined,
        hasStatedPay: statedPayOnly || undefined,
        includeUnstatedPay: includeUnstatedPay || undefined,
        maxYears: maxYears || undefined,
        department: department || undefined,
        vendor: vendor || undefined,
        excludeAgencies: hideAgencies || undefined,
      } : {}),
    };
    const label = landerCompany && landerCompanyName
      ? t("jobAlerts.labelCompany", "jobs at {{company}}", { company: landerCompanyName })
      : category
        ? t("jobAlerts.labelField", "{{field}} jobs", { field: t(`jobsPage.categories.${category}`, category) })
        : qText
          ? t("jobAlerts.labelSearch", "“{{q}}” jobs", { q: qText.slice(0, 60) })
          : t("jobAlerts.labelAll", "jobs");
    return { params, label };
  };

  return (
    <div className="min-h-screen bg-background" {...holdBaked}>
      <SEO
        title={fieldHead
          ? fieldHead.title
          : landerUncarried
          ? t("companyProfile.uncarried.title", "We don't read a board called “{{token}}” yet", { token: landerCompany })
          : landerCompany && landerSeo
          ? landerSeo.title
          : boardHead.title}
        description={landerUncarried
          ? t("companyProfile.uncarried.body", "Search the live board for this employer, or browse the companies we read.")
          : fieldHead
          ? fieldHead.description
          : landerCompany && landerSeo
          ? landerSeo.description
          : boardHead.description}
        path={landerCompany ? companyLanderPath(landerCompany) : landerCategory ? `/jobs/field/${landerCategory}` : "/jobs"}
        canonicalPath={landerCompany && bakedPrimary ? companyLanderPath(bakedPrimary) : undefined}
        noIndex={landerUncarried}
        // A zero page never keeps the baked head: the bake wrote it while the
        // board had roles and counted them, and this page lists none (round 3
        // review, 2026-10-25, merged with SEO-007).
        preferBakedHead={!landerUncarried && landerModel?.variant !== "zero"}
      />
      <Header />
      {/* The site-wide skip link is the first focusable element in the
          document and targets #main-content — an id only the home page
          rendered, so on the board (the SEO landing surface) the very first
          thing a keyboard user pressed did nothing. tabIndex={-1} makes it a
          real focus destination rather than just an anchor. */}
      <main id="main-content" tabIndex={-1} className="pt-20 pb-20 focus:outline-none">
        {/* ONE REGION THAT ALWAYS SPEAKS. The existing live region sits inside
            the `!loading && !error` arm of a four-way branch, so the three
            transitions a screen-reader user most needs — the results arriving,
            a filter emptying the list, and an outright error — were all
            silent. A sighted user watches 60 rows swap; everyone else got
            nothing. This one lives OUTSIDE the branch, carries no layout, and
            says only what changed. role="status" is polite by definition, so
            it never interrupts. */}
        <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {loading
            ? t("jobsPage.a11yLoading", "Loading openings…")
            : error
            ? t("jobsPage.a11yError", "Could not load openings. Try again.")
            : shownCount === 0 && data?.sortUnavailable === "no-stated-pay"
            ? t("jobsPage.sortNoStatedPayTitle", "None of these matches states its pay, so there is nothing to sort by pay")
            : shownCount === 0 && data?.sortUnavailable
            ? t("jobsPage.sortPayFailedTitle", "We couldn't read pay for this search just now")
            : shownCount === 0
            ? a11yEmpty
            : t("jobsPage.a11yResults", "{{count}} openings shown.", { count: shownCount })}
        </p>
        <div className="container max-w-4xl lg:max-w-[1400px]">
          {/* Back to Explore: when the user arrived from a discovery collection,
              give them a clear way back so the board isn't a one-way dead end.

              AND BACK TO WHAT THEY LEFT, NOT TO THE PAGE IT WAS ON. A bare
              /explore reopened the grid with the field closed, which threw away
              the panel the reader had assembled and made Explore re-fire ~22
              probes when they rebuilt it. `back` carries the exact slice when
              Explore sent one (validated at mount — see backToExplore); on a
              field lander with no `back`, the field IS the slice, so it is
              derived here rather than guessed. */}
          {cameFromExplore && (
            <Link
              to={backToExplore ?? (landerCategory ? `/explore?i=fields&f=${encodeURIComponent(landerCategory)}` : "/explore")}
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-primary mb-2 -mt-2">
              <ChevronDown className="w-3.5 h-3.5 rotate-90" />
              {t("jobsPage.backToExplore", "Back to Explore")}
            </Link>
          )}
          {/* P0 compressed hero: one headline, one live-count line, three tiny
              trust badges, everything else folded — the first posting must be
              visible without scrolling (the old four-paragraph hero measured a
              76% bounce; mobile showed zero jobs for 2.5 screens). */}
          {onCompanyPage && landerModel ? (
            <CompanyLanderHeader
              model={landerModel}
              token={landerCompany!}
              labelOf={sourceLabel}
              source={landerSource}
              profile={landerProfile}
              employerChipTip={hiringCurve ? hiringBadgeTip(landerRecord, landerGrowthVerdict, hiringCurve, landerGrowth) : undefined}
              hiringState={landerHiringState}
              boardReadAt={landerBoardReadAt}
              onWatch={() => { void watchCompany(landerModel.watchPromise); }}
              onShowOnly={(s) => setVendor(s)}
              boardsInPanel
            />
          ) : (
          <>
          {/* ONE QUIET HEADER ROW (round 5 of the enterprise pass). The trust
              chips, the activity strip's details and the plain-language
              search used to stack four rows above the search bar; the chips
              now live inside "How this board works", and both toggles sit at
              the end of the heading's row. */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-1">
            <Briefcase className="w-5 h-5 text-primary" />
            <h1 className="text-2xl md:text-3xl font-semibold tracking-[-0.02em]">{landerCategory
              ? t("jobsPage.landerH1", "Live {{category}} jobs", { category: t(`jobsPage.categories.${landerCategory}`, landerCategory) })
              : t("jobsPage.h1", "Live job board")}</h1>
            {!onCompanyPage && (
              <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" data-board-trust="">
                <button
                  type="button"
                  onClick={() => setAboutOpen((v) => !v)}
                  aria-expanded={aboutOpen}
                  className="inline-flex min-h-6 items-center gap-0.5 text-primary hover:underline"
                >
                  {t("jobsPage.aboutToggle", "How this board works")}
                  <ChevronDown className={`w-3 h-3 transition-transform ${aboutOpen ? "rotate-180" : ""}`} />
                </button>
                {!nlOpen && (
                  <button
                    type="button"
                    onClick={() => setNlOpen(true)}
                    className="inline-flex min-h-6 items-center gap-1.5 text-primary hover:underline"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {t("jobsPage.nlOpen", "Search in plain language")}
                  </button>
                )}
              </div>
            )}
          </div>
          {/* THE COUNT LINE KEEPS ITS SPACE WHILE THE COUNTS LOAD (SEO-022).
              It painted one line (the count-free sentence), then the activity
              strip arrived as a second line and "posted today" wrapped to a
              third, moving everything below twice (lab CLS on /jobs). The
              paragraph now reserves the lines its final text takes — three
              on a phone (no strip there), two from sm up, where "posted
              today" sits on the first line — and the text swaps in place.
              No count is shown before the board answers. */}
          <p className="text-sm text-muted-foreground mb-2 min-h-[3lh] sm:min-h-[2lh]" data-board-count-line="">
            {
              // A category lander's headline count must be THAT category's —
              // the board-wide 574k under an "Engineering jobs" H1 claimed
              // 574k engineering openings (scope-integrity finding).
              // THE COUNT THAT WON THE CLICK MUST SURVIVE THE CLICK.
              //
              // This required `data.categories[landerCategory]` — a FACET, and
              // facets only arrive on the first uncached fetch, so on a lander
              // it is usually absent and the whole line fell through to the
              // generic subtitle with NO number at all. Google's snippet for
              // /jobs/field/engineering promises "68,370+ Live Openings" and
              // the page then said nothing about how many jobs it had; the only
              // figure in the hero was a CLOSURE count, so the first fact a
              // visitor read on a jobs page was about jobs going away.
              //
              // data.total is the correct fallback and NOT the bug the original
              // comment warns about. That bug was rendering `totalAllCompanies`
              // — board-wide — under an "Engineering jobs" H1. On a lander the
              // category filter IS applied, so data.total is already scoped to
              // this category. Board-wide totals stay barred from this line.
              //
              // Capped counts render "10,000+", never as an exact figure —
              // same honesty rule the company lander above already follows.
              // countCategory, NOT landerCategory. The facet arm is what makes
              // the destination print the same integer the tile that sent the
              // reader here printed; keying it on the route param alone left
              // /jobs?category=other (the uncategorised tile's destination,
              // which HAS no lander route) falling through to the board-wide
              // total below. The `data.total` fallback is still gated on
              // landerCategory: on a lander the category IS the whole filter so
              // `total` is category-scoped, whereas countCategory's other case
              // reaches here only via the facet, which is exact.
              // THE UNCATEGORISED BUCKET GETS ITS OWN SENTENCE, because "N live
              // Other openings" names a field that does not exist. It is not a
              // field, and /explore's rows, its method panel and the
              // prerendered document all already say exactly that. The number
              // is the same facet integer the branch below prints.
              //
              // AND THE MECHANISM CLAUSE IS FIXED HERE TOO. It said "whose
              // field we could not read from the title", which describes a
              // failure to READ the employer's data. categorize() returns
              // "other" when no regex in OUR OWN rule set matched the
              // department or the title — a coverage gap in a vocabulary
              // frozen at v9 by design, not a defect in what the employer
              // published. The reader was being told the employers' data was
              // bad when it was ours, and never learned that ordinary
              // healthcare and engineering roles sit in the bucket their field
              // filter just excluded. inclUncatTip forty lines down has said
              // "can't be sorted into a field" the whole time; this line now
              // agrees with it. NEW KEY, because the meaning changed and a
              // locale VALUE beats an inline default.
              countCategory === "other" && (data?.categories?.other ?? 0) > 0
              ? t("jobsPage.uncatCountLine2", "{{total}} live openings we could not sort into a field — ordinary roles our own field rules do not recognise, every one straight from the company's own hiring system.", {
                  total: fmtCount(data?.categories?.other ?? 0),
                })
              : countCategory && ((data?.categories?.[countCategory] ?? 0) > 0 || (landerCategory && (data?.total ?? 0) > 0))
              ? t("jobsPage.landerCountLine", "{{total}} live {{category}} openings — every one straight from the company's own hiring system.", {
                  total: (() => {
                    const facet = data?.categories?.[countCategory] ?? 0;
                    if (facet > 0) return fmtCount(facet);
                    const tot = data?.total ?? 0;
                    return data?.countCapped ? `${fmtCount(tot)}+` : fmtCount(tot);
                  })(),
                  category: t(`jobsPage.categories.${countCategory}`, countCategory),
                })
              // A NARROWED FIELD LANDER PRINTS NO NUMBER: its H1 names a field,
              // so the board-wide line below would read as that field's, and
              // the results line already states the narrowed count.
              : !countCategory && !landerCategory && data?.totalAllCompanies
              // A SERVING-FILTERED NUMERATOR NEEDS A SERVING-FILTERED
              // DENOMINATOR. companiesCount is the length of the UNFILTERED
              // token grouping — it counts boards whose every posting has been
              // withdrawn or aged past the 30-day window — and it was standing
              // next to a live-openings count in one sentence.
              // companiesOpenCount is boards with at least one open posting,
              // taken in the same pass under the same two predicates. When the
              // pass did not compute it the clause is DROPPED, not backfilled
              // from the old number: the count-free variant is a different key
              // so eight locales cannot keep rendering the paired claim.
              ? (typeof data.companiesOpenCount === "number"
                ? t("jobsPage.countLine", "{{total}} live openings from {{companyFeeds}} company feeds — every one straight from the company's own hiring system.", {
                    total: fmtCount(data.totalAllCompanies),
                    companyFeeds: fmtCount(data.companiesOpenCount),
                  })
                : t("jobsPage.countLineNoFeeds", "{{total}} live openings — every one straight from the company's own hiring system.", {
                    total: fmtCount(data.totalAllCompanies),
                  }))
              : t("jobsPage.subtitleShort", "Every job straight from the employer's own hiring system, dated in the last 30 days.")}
            {/* "Posted today" rides the count line (it wrapped to a line of
                its own under the strip), and the strip below it is its own line.
                IT IS THE WHOLE BOARD'S NUMBER (S14X-015): one count read with
                no filter, so it is printed only where nothing narrows the
                board. Beside a field's or a filter's own count it read as
                theirs (4,179 "posted today" on a field of 4,595, of which 14
                were). */}
            {!landerCompany && !countCategory && !landerCategory && !activelyHiringOnly
              && Object.keys(boardFilterBody(filterState)).length === 0 && newToday !== null && (
              <span className="inline-flex items-center gap-1.5 ml-2 text-success whitespace-nowrap" data-board-new-today="board">
                <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-success animate-pulse motion-reduce:animate-none" />
                {t("jobsPage.newTodayLine", "{{n}} posted today.", { n: `${fmtCount(newToday)}${newTodayCapped ? "+" : ""}` })}
              </span>
            )}
            {/* Live activity strip: the board IS alive — say so with measured
                numbers only (each clause renders only when its data exists). */}
            {/* sm+ only: at 375px this line is three rows (60px) of the fold,
                and the first job sat at 1,006px on an 812px screen. */}
            {!landerCompany && (takedownsToday !== null || recheckP50Min !== null || !!data?.trackedTotal) && (
              <span className="hidden sm:block text-[12px] text-muted-foreground mt-0.5">
                {/* THE TRACKED CORPUS, and it is deliberately not the headline.
                    The line above counts what a visitor can page to; this one
                    counts every posting the board holds INCLUDING the ~91k that
                    have since closed. Publishing the bigger number as "live
                    openings" would overstate the searchable board by 17% and
                    break the claim the whole page rests on — but stated as what
                    it is, it is the asset a live feed cannot match: a record of
                    what closed, not just what is open. */}
                {!!data?.trackedTotal && t("jobsPage.trackedCorpus", "{{n}} postings tracked including closed roles", { n: fmtCount(data.trackedTotal) })}
                {!!data?.trackedTotal && (takedownsToday !== null || recheckP50Min !== null) && " · "}
                {takedownsToday !== null && t("jobsPage.takedownsLast24h", "{{n}} postings taken down by their employers in the last 24 hours, cleared to keep the board fresh", { n: fmtCount(takedownsToday) })}
                {takedownsToday !== null && recheckP50Min !== null && " · "}
                {recheckP50Min !== null && t("jobsPage.recheckLine", "median feed re-checked {{m}} min ago", { m: recheckP50Min })}
              </span>
            )}
          </p>
          </>
          )}
          {/* Lander intel: sourced headcount/band, weekly net-new, salary
              median, top fields — each clause renders only when its data
              exists. Then claim-your-profile (identity, never data editing). */}
          {/* What actually happens to roles in this field: a share at a fixed
              horizon, with its sample, its window and its interval. Renders
              only when the RPC says the record can carry the claim and enough
              of it carries employer-stated posting dates. */}
          {/* THE FIELD LINE'S PLACE IS HELD, AND NEVER GIVEN UP (SEO-022): it
              arrived as a 128px block on a phone (56px at 1280) above the
              filters and moved the page (field page lab CLS 0.13 at 375). The
              round's reserve then came off once the table was read, and on a
              field whose curve cannot state a rate everything below moved up
              128px (education, CLS 0.112). The slot keeps its height on every
              field page, whatever the read returns. */}
          {landerCategory && (
          <div data-field-line-slot="" className="mb-2 min-h-[128px] sm:min-h-[92px] lg:min-h-[56px]">
          {!fieldLineSettled && (
            <p aria-hidden="true" data-field-line-reserve="" />
          )}
          {fieldLineSettled && canStateFillRate(fieldCurve, fieldCurve?.window_days) && (
            <p className="inline-flex flex-wrap items-center gap-1.5 text-[12px] text-muted-foreground">
              <Clock className="w-3.5 h-3.5 text-primary shrink-0" />
              <span>
                {/* The count is gone for the reason given at fieldCurveCompare:
                    n_at_risk_14 is the day-14 survivor count and printing it as
                    the sample restates the count-and-rate-from-different-
                    populations defect. The window is the honest basis. The
                    shares are bounds because deduped relists never enter the
                    risk set. */}
                {t("jobsPage.fillCurveLineBounded", "{{gone}}% of roles in this field are off the board within {{d}} days — up to {{fillPct}}% taken down for good ({{lo}}–{{hi}}%), at least {{relistPct}}% re-listed. Measured over every role in this field that we watched in the last {{window}} days.", {
                  gone: asPct(1 - fieldCurve!.still_open_14),
                  d: URGENT_FILL_MAX_DAYS,
                  fillPct: asPct(fieldCurve!.fill_rate_14),
                  lo: asPct(fieldCurve!.fill_rate_14_lo),
                  hi: asPct(fieldCurve!.fill_rate_14_hi),
                  relistPct: asPct(fieldCurve!.relist_rate_14),
                  window: fieldCurve!.window_days,
                })}
                {fieldCurve!.median_censored ? (
                  <> {t("jobsPage.fieldMedianCensored", "We did not see half of them come down inside {{d}} days, so there is no typical figure to give.", { d: FILL_SUPPORT_MAX_DAYS })}</>
                ) : (
                  <> {t("jobsPage.fieldMedian", "Half of these roles were taken down for good by day {{d}}.", { d: Math.round(fieldCurve!.median_days_to_fill ?? 0) })}</>
                )}
                {coverageBand(fieldCurve!.dated_coverage) === "qualified" && (
                  <> {t("jobsPage.fillCoverageQualifier", "Across the {{pct}}% of these roles that carry a posting date from the company itself.", { pct: asPct(fieldCurve!.dated_coverage) })}</>
                )}
                {/* The same stamp the card clause prints: one map, one run. */}
                {fillCurveComputedAt && (
                  <> {fillCurveCarried
                    ? t("jobsPage.fieldCurveAsOfCarried", "Field figures as of {{when}}, carried forward: the latest hourly recomputation did not finish, so this is the previous run's figure.", { when: fillCurveWhen })
                    : t("jobsPage.fieldCurveAsOf", "Field figures as of {{when}}.", { when: fillCurveWhen })}</>
                )}
              </span>
            </p>
          )}
          </div>
          )}
          {/* THE TRUST CHIPS FOLD INTO "HOW THIS BOARD WORKS" ON A PHONE. One
              nowrap row of them pushed the document past 320px in French,
              Portuguese and Tagalog (the design build's reflow check), and
              wrapped it cost 24px of the 812px fold. From sm up they sit in
              one wrapping row; on a phone the toggle alone opens the same
              facts. A company page says where its roles come from in its own
              header. */}
          {!onCompanyPage && (
          <>
          {aboutOpen && (
            <div className="rounded-xl border border-border bg-card p-4 mb-4 text-[13px] text-muted-foreground space-y-2">
              {/* The trust chips, moved here from their own row above the search. */}
              <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" data-board-trust-chips="">
                <span className="inline-flex items-center gap-1 min-w-0">
                  <ShieldCheck className="w-3.5 h-3.5 text-success shrink-0" />
                  {t("jobsPage.badgeOfficial", "Official feeds only")}
                </span>
                <span className="inline-flex items-center gap-1 min-w-0" title={t("jobsPage.guaranteeFreshTip", "Any role whose posting date passes 30 days is automatically dropped from the board — the ghost/pipeline postings other boards leave up for months never appear here.")}>
                  <Clock className="w-3.5 h-3.5 text-success shrink-0" />
                  {t("jobsPage.badgeFresh", "30-day freshness cap")}
                </span>
                <span className="inline-flex items-center gap-1 min-w-0">
                  <RefreshCw className="w-3.5 h-3.5 text-success shrink-0" />
                  {t("jobsPage.badgeLive", "Re-checked when you apply, where the system allows it")}
                </span>
              </p>
              <p>
                {t("jobsPage.subtitle", "Every job here is read from the hiring system that published it — an employer's own, a staffing agency's (labeled as one) or the federal government's listing site — never copied from another job board, and nothing is re-listed by us. When an employer itself re-lists a role, the posting says so. Where the employer's system allows it, we re-check a posting when you apply.")}
              </p>
              <p>{t("jobsPage.guaranteeFresh", "Posted in the last 30 days — stale postings auto-dropped")}. {t("jobsPage.guaranteeFreshTip", "Any role whose posting date passes 30 days is automatically dropped from the board — the ghost/pipeline postings other boards leave up for months never appear here.")}</p>
              <p>
                {t("jobsPage.honestyNote", "Then we do the part other boards skip: check your resume against any posting free and see exactly what to add — so you apply prepared, not hoping.")}
              </p>
              <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1">
                <Link to="/ghost-job-index" className="text-primary hover:underline">
                  {t("jobsPage.dataPagesGhost", "Ghost Job Index")}
                </Link>
                <Link to="/hiring-trends" className="text-primary hover:underline">
                  {t("jobsPage.dataPagesTrends", "Weekly hiring trends")}
                </Link>
                <Link to="/entry-level-index" className="text-primary hover:underline">
                  {t("jobsPage.dataPagesEntry", "Entry-Level Index")}
                </Link>
              </div>
            </div>
          )}

          </>
          )}

          {/* THE BOARD'S OWN FILTER AREA. A company page has the company variant
              of the filter row in its list column instead. */}
          {!onCompanyPage && (
          <>
          {/* Natural-language search: describe the search in plain words; an
              LLM maps it to the board's real filters and shows how it read it. */}
          {nlOpen && (
          <div className="mb-2">
              <div className="rounded-xl border border-primary/40 bg-primary/5 p-2.5">
                <div className="flex gap-2">
                  <input
                    type="text"
                    data-track-value
                    value={nlQuery}
                    autoFocus
                    onChange={(e) => setNlQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") { e.preventDefault(); void applyNlSearch(); }
                      else if (e.key === "Escape") setNlOpen(false);
                    }}
                    placeholder={t("jobsPage.nlPlaceholder", "e.g. remote product roles over $150k posted this week")}
                    // NB-45: a placeholder is not a name; it vanishes as you type.
                    aria-label={t("boardUi.nlLabel", "Describe the job you want in plain language")}
                    className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-card border border-border-strong text-sm shadow-highlight transition-[border-color,box-shadow] hover:border-input focus:border-primary focus:shadow-focus-glow focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                  <Button size="sm" disabled={nlLoading || nlQuery.trim().length < 3} onClick={() => void applyNlSearch()}>
                    {nlLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : t("jobsPage.nlGo", "Search")}
                  </Button>
                  <Button size="sm" variant="ghost" className="px-2" aria-label={t("jobsPage.nlClose", "Close")} onClick={() => setNlOpen(false)}>✕</Button>
                </div>
                <p className="text-[11px] text-muted-foreground mt-1.5">
                  {t("jobsPage.nlHintLong", "We map it to real filters and show exactly how we read it — adjust anything below.")}
                </p>
              </div>
          </div>
          )}

          {/* P0 filter bar: the primary search row stays put (sticky) while the
              list scrolls; on mobile the secondary controls collapse behind one
              "Filters" button with an active-count badge, so the first posting
              is on-screen instead of a wall of seven controls. */}
          {/* top-14 lg:top-16: the header's own heights (h-14, lg:h-16). At
              top-16 under lg a 7px strip showed cards scrolling between the
              header and this row. */}
          <div className="glass sticky top-14 lg:top-16 z-20 -mx-4 px-4 py-2 mb-2">
            <div className="flex gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  value={q}
                  onChange={(e) => { setQ(e.target.value); setSuggestOpen(true); setSuggestIdx(-1); setNlResult(null); }}
                  onFocus={() => setSuggestOpen(true)}
                  onBlur={() => setTimeout(() => { setSuggestOpen(false); setSuggestIdx(-1); }, 150)}
                  onKeyDown={(e) => {
                    if (!suggestOpen || flatSuggestions.length === 0) return;
                    if (e.key === "ArrowDown") { e.preventDefault(); setSuggestIdx((i) => Math.min(i + 1, flatSuggestions.length - 1)); }
                    else if (e.key === "ArrowUp") { e.preventDefault(); setSuggestIdx((i) => Math.max(i - 1, -1)); }
                    else if (e.key === "Enter" && suggestIdx >= 0 && flatSuggestions[suggestIdx]) { e.preventDefault(); applySuggestion(flatSuggestions[suggestIdx]); }
                    else if (e.key === "Escape") { setSuggestOpen(false); setSuggestIdx(-1); }
                  }}
                  role="combobox"
                  aria-expanded={suggestOpen && flatSuggestions.length > 0}
                  aria-controls="search-suggest-list"
                  aria-activedescendant={suggestIdx >= 0 ? `search-sug-${suggestIdx}` : undefined}
                  id="board-search"
                  aria-label={t("filterBar.keywordLabel", "Search jobs by title or keyword")}
                  placeholder={t("jobsPage.searchPlaceholder", "Title or keyword — e.g. product designer")}
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-card border border-border-strong text-sm placeholder:text-subtle-foreground shadow-highlight transition-[border-color,box-shadow] hover:border-input focus:border-primary focus:shadow-focus-glow focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
                {/* Long queries read like sentences — offer the AI parse right
                    where they typed it (salary, remote, dates, sort, proven
                    hirers all become real filters, visibly). */}
                {q.trim().split(/\s+/).length >= 4 && !nlLoading && (
                  <button
                    type="button"
                    onClick={() => { setNlQuery(q); void applyNlSearch(q); }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 text-[11px] font-semibold text-primary bg-primary/10 rounded-full px-2 py-0.5 hover:bg-primary/20"
                    title={t("jobsPage.nlHintTip", "Understands pay, remote, dates, fields, and 'companies that actually hire' — turns your sentence into real filters.")}
                  >
                    <Sparkles className="w-3 h-3" /> {t("jobsPage.nlHint", "AI parse")}
                  </button>
                )}
                {suggestOpen && flatSuggestions.length > 0 && (
                  <div id="search-suggest-list" role="listbox" className="absolute z-30 mt-1 left-0 right-0 max-h-80 overflow-auto rounded-lg border border-border-strong bg-popover text-popover-foreground shadow-overlay text-sm py-1">
                    {flatSuggestions.map((sug, si) => (
                      <button
                        key={`${sug.kind}:${sug.value}`}
                        id={`search-sug-${si}`}
                        role="option"
                        aria-selected={si === suggestIdx}
                        type="button"
                        className={`w-full flex items-center justify-between text-left px-3 py-2 ${si === suggestIdx ? "bg-muted" : "hover:bg-muted/60"}`}
                        onMouseDown={() => applySuggestion(sug)}
                      >
                        <span className="truncate">{sug.label}</span>
                        <span className="text-[10px] text-muted-foreground ml-3 shrink-0">
                          {sug.kind === "recent" ? t("jobsPage.sugRecent", "recent")
                            : sug.kind === "company" ? t("jobsPage.sugCompany", "company")
                            : sug.kind === "category" ? t("jobsPage.sugCategory", "category")
                            : t("jobsPage.sugRole", "role")}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="relative hidden md:block w-[180px]">
                <MapPin className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  data-track-value
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder={t("jobsPage.locationPlaceholder", "Location")}
                  aria-label={t("filterBar.locationLabel", "Location")}
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-card border border-border-strong text-sm placeholder:text-subtle-foreground shadow-highlight transition-[border-color,box-shadow] hover:border-input focus:border-primary focus:shadow-focus-glow focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
              <button
                type="button"
                onClick={() => setFiltersOpen((v) => !v)}
                // EVERY WIDTH (round 5): the advanced filters fold behind this
                // button on a desktop too; the quick row stays out.
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-sm shrink-0 shadow-highlight transition-colors ${filtersOpen ? "border-primary bg-primary-tint text-primary" : "border-border-strong bg-card text-foreground hover:border-input"}`}
                aria-expanded={filtersOpen}
                aria-controls="board-advanced-filters"
              >
                <SlidersHorizontal className="w-4 h-4" />
                {t("jobsPage.filtersBtn", "Filters")}
                {activeFilterCount > 0 && (
                  <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-bold inline-flex items-center justify-center">
                    {activeFilterCount}
                  </span>
                )}
              </button>
            </div>
          </div>
          <div id="board-filter-panel" data-filter-panel="" data-filters-open={filtersOpen ? "true" : "false"} className={`${filtersOpen ? "flex" : "hidden md:flex"} flex-wrap items-center gap-2 mb-2`}>
            {/* THREE FIELDS AT ONCE. The board has unioned comma-joined fields
                since the unsorted bucket shipped, so this control is catching up
                with the API rather than extending it. The cap is measured, not
                chosen: one field costs 0.26-0.35s, three ~0.45s, six 0.75-0.79s
                — the same cost class as the two-value cliff the two-subset pager
                exists to avoid. */}
            <MultiSelectFilter
              value={category}
              onChange={setCategory}
              max={3}
              options={CATEGORY_IDS.map((c) => ({
                value: c,
                label: t(`jobsPage.categories.${c}`, c),
                count: filteredCats?.[c] ?? exactCats?.[c],
                capped: (filteredCats?.[c] ?? exactCats?.[c]) === BOARD_COUNT_CAP,
              }))}
              allLabel={t("jobsPage.allFields", "All fields")}
              ariaLabel={t("jobsPage.allFields", "All fields")}
              selectedLabel={(n) => t("jobsPage.nFields", "{{n}} fields", { n })}
              atMaxNote={t("jobsPage.fieldsAtMax", "Three fields at a time — more than that is slow enough to be worse than a second search.")}
              clearLabel={t("jobsPage.clearFields", "Clear fields")}
            />
            {/* THE PAY FLOOR, in the quick row (round 5); the rest of the Pay group opens with the other filters. */}
            {/* WHAT THE FLOOR ACTUALLY COMPARES, both halves of it. The old
                sentence named the annualization and not the CURRENCY
                CONVERSION, then blamed every disappearance on "postings that
                don't publish pay" — so a £14.80/hour posting the board is
                displaying, and a CAD posting that clears the floor only
                because the pinned rate is 3.2% stale, were both filed under
                employer silence. The comparison is: annualize if we can,
                convert to approximate USD at rates frozen since
                SALARY_FX_PINNED_SINCE, then compare. Both limits are ours and
                both are named here. */}
            <select
              value={salaryFloor || ""}
              onChange={(e) => setSalaryFloor(Number(e.target.value) || 0)}
              className="px-3 py-2 rounded-lg bg-card border border-border-strong text-sm shadow-highlight transition-[border-color,box-shadow] hover:border-input focus:border-primary focus:shadow-focus-glow focus:outline-none focus:ring-2 focus:ring-primary/40"
              aria-label={t("jobsPage.salaryFieldLabel", "Minimum stated pay")}
              title={t("jobsPage.salaryFloorTip", "Filters on pay the posting itself states, annualized where we can and compared in approximate US dollars at fixed rates unchanged since {{since}}. Hidden while this is on: postings that publish no figure — most of the board — and figures we cannot turn into a comparable yearly dollar amount, like an hourly rate on a part-time role or a currency we don't convert.", { since: fxSince })}
            >
              <option value="">{t("jobsPage.anySalary", "Any salary")}</option>
              {offStep(salaryFloor, SALARY_FLOOR_STEPS) && (
                <option value={salaryFloor}>{t("boardUi.salaryFromSearch", "{{amount}}k+ stated (from your search)", { amount: salaryFloor / 1000 })}</option>
              )}
              {SALARY_FLOOR_STEPS.map((f) => (
                <option key={f} value={f}>
                  {t("jobsPage.salaryFloorOption", "{{amount}}k+ stated", { amount: f / 1000 })}
                </option>
              ))}
            </select>
            {/* Definitive work-mode filter: only employer-stated tags match;
                postings that don't say are excluded by the filter, honestly. */}
            {/* TOGGLES, NOT A SELECT. A <select> can hold one value, which is
                why "remote or hybrid" was unaskable — and hybrid is the larger
                bucket almost everywhere, so "either" is the ordinary question.
                Nothing selected means any mode, exactly as the empty option did. */}
            <div
              role="group"
              aria-label={t("jobsPage.workMode.label", "Work mode")}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-background p-1"
            >
              {(WORK_MODE_KEYS).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={hasMode(workMode, m)}
                  onClick={() => { setWorkMode(toggleMode(workMode, m)); setRemoteOnly(false); }}
                  className={`px-2.5 py-1 rounded-md text-sm transition-colors ${
                    hasMode(workMode, m)
                      ? "bg-primary text-primary-foreground font-medium"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t(`jobsPage.workMode.${m}`, m === "onsite" ? "On-site" : m === "remote" ? "Remote" : "Hybrid")}
                </button>
              ))}
            </div>
            {/* FIVE WINDOWS OUT OF THE THIRTY THE API TAKES, not two. The step
                list is deliberately short — a chip row is not a slider — but it
                now spans the whole serving window instead of stopping at a
                week, which was the only reason "posted in the last fortnight"
                required hand-editing the URL. */}
            {/* IN THE QUICK ROW (round 5). From md up the six date chips sit
                beside the field, pay and work-mode controls, the row a desktop
                always shows. On a phone the panel folds behind "Filters" as it
                always has, and the one-tap chips below the controls carry
                "Posted this week", Remote, Hybrid and $100k+. */}
            <div className="contents" data-board-date-chips="">
            {([
              ["", t("jobsPage.freshAll", "Any date")],
              ["1", t("jobsPage.freshDay", "Today")],
              ["3", t("jobsPage.fresh3", "Last 3 days")],
              ["7", t("jobsPage.freshWeek", "This week")],
              ["14", t("jobsPage.fresh14", "Last 2 weeks")],
              ["30", t("jobsPage.fresh30", "Last 30 days")],
            ] as const).map(([v, label]) => (
              <button
                key={v}
                type="button"
                onClick={() => setFreshness(v)}
                // The selected chip was distinguished by colour and weight
                // only, so a screen reader read three identical buttons and
                // could not tell which date window was applied.
                aria-pressed={freshness === v}
                title={v ? t("jobsPage.freshHint", "Counts company-stated posting dates only") : undefined}
                className={`shrink-0 whitespace-nowrap text-xs px-3 py-1.5 rounded-full border transition-colors ${
                  freshness === v ? "border-primary bg-primary-tint text-primary font-semibold shadow-highlight" : "border-border bg-card text-muted-foreground hover:border-border-strong hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
            </div>
            {freshness && (
              <span className="text-[11px] text-muted-foreground">
                {t("jobsPage.freshHint", "Counts company-stated posting dates only")}
              </span>
            )}
            {/* THE ADVANCED FILTERS, ONE WRAPPER (review L3): what "Filters" opens
                and what its aria-controls names. The quick row above stays out. */}
            <div id="board-advanced-filters" className={`${filtersOpen ? "flex" : "hidden"} basis-full flex-wrap items-center gap-2`}>
              <div className="relative w-full md:hidden">
                <MapPin className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  data-track-value
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder={t("jobsPage.locationPlaceholder", "Location")}
                  aria-label={t("filterBar.locationLabel", "Location")}
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-card border border-border-strong text-sm placeholder:text-subtle-foreground shadow-highlight transition-[border-color,box-shadow] hover:border-input focus:border-primary focus:shadow-focus-glow focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
              {/* THE QUARTER OF THE BOARD A FIELD CHOICE HIDES.
                  `other` is where a posting lands when its field could not be
                  read from the title — 162,800 of 590,808 on 2026-08-05 — not a
                  junk drawer, and plenty of them are ordinary engineering,
                  operations and healthcare roles. Shown only once a field is
                  chosen, because with "All fields" they are already included.
                  The live count comes from the same facets that fill the select,
                  so the number is measured rather than asserted. */}
              {/* `category` is comma-joined once a selection is multi-value, so
                  the old `!== "other"` test passes for "design,other" — the
                  control would render, be tickable, and be silently discarded by
                  the server, which drops the opt-in when the bucket is already in
                  the selection. Ask the question the server asks. */}
              {category && !category.split(",").includes("other") && (
                <label
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border bg-background text-sm whitespace-nowrap ${
                    sortMode === "salary" ? "opacity-50 cursor-not-allowed text-muted-foreground/60" : "text-muted-foreground cursor-pointer"
                  }`}
                  title={sortMode === "salary"
                    ? t("jobsPage.inclUncatSalaryTip", "Not available while sorting by salary — that combination is too slow to serve, so we don't pretend to apply it.")
                    : t("jobsPage.inclUncatTip", "Some postings can't be sorted into a field from their job title. They're excluded when you pick one — this puts them back.")}
                >
                  {/* DISABLED UNDER A SALARY SORT, matching what the server does.
                      normalizeFilters drops the flag there and reports it in
                      `ignored`, because ordering the unsorted bucket by salary
                      returns a 500 after ~17s. A box that stays ticked while the
                      server ignores it is the silent-filter failure this codebase
                      has a whole contract against. */}
                  <input
                    type="checkbox"
                    checked={inclUncat && sortMode !== "salary"}
                    disabled={sortMode === "salary"}
                    onChange={(e) => setInclUncat(e.target.checked)}
                    className="accent-[hsl(var(--primary))]"
                  />
                  {t("jobsPage.inclUncat", "+ unsorted")}
                  {/* THE NUMBER THAT NEVER PRINTED. This read the list reply's
                      facet, which carries only the active field once one is
                      bound — the only time this control renders — so the
                      promised count was withheld exactly when the control that
                      names it was on screen (controls guard F2). The bucket is
                      a category like any other: under another filter the
                      counted probe answers for it, capped like the rest; in the
                      field-only state the kept board-wide facet is exact.
                      Nothing when neither has it (the probe's deadline drops
                      the bucket first — it is last in the loop), never "0". */}
                  {(() => {
                    const otherN = filteredCats?.other ?? exactCats?.other;
                    return typeof otherN === "number" && otherN > 0 ? (
                      <span className="text-muted-foreground/70">({fmtFacet(otherN)})</span>
                    ) : null;
                  })()}
                </label>
              )}
              {/* THE TWO WAYS A POSTING STATES WHAT IT WANTS FROM YOU, named as
                  one group so a screen reader hears "Experience level" once and
                  then the two distinct controls inside it. They are separate
                  columns with separate coverage (experience_band usable on 43.1%,
                  min_years on 28.9%) and they AND together, so they cannot be one
                  control. */}
              <div role="group" aria-label={t("jobsPage.experienceFieldLabel", "Experience level")} className="flex flex-wrap gap-2">
                {/* FOUR BANDS AT ONCE. The cap IS the list, so nothing is ever
                    disabled — but the at-max note still fires at 4 of 4, and it
                    has to. Picking every band is NOT the same as picking none:
                    318,607 rows read "unspecified" and match no band at all, so
                    a full selection still hides them. `asBands` in filters.ts has
                    accepted a comma list since the day it was written; only this
                    control refused to send one. */}
                <MultiSelectFilter
                  value={experience}
                  onChange={setExperience}
                  max={EXPERIENCE_IDS.length}
                  options={EXPERIENCE_IDS.map((x) => ({ value: x, label: t(`jobsPage.experience.${x}`, x) }))}
                  allLabel={t("jobsPage.allExperience", "Any experience")}
                  ariaLabel={t("jobsPage.experienceBandsLabel", "Seniority bands")}
                  selectedLabel={(n) => t("jobsPage.nExperience", "{{n}} levels", { n })}
                  atMaxNote={t("jobsPage.experienceAtMax", "That is every band the board records.")}
                  clearLabel={t("jobsPage.clearExperience", "Clear experience")}
                  title={t("jobsPage.experienceTip", "The band read from the posting's own wording. Postings that don't say are excluded while this is on — that is most of the board.")}
                />
                {/* THE JOB-SEEKER'S QUESTION, not the employer's: "does not demand
                    more than n years". min_years <= n. */}
                <select
                  value={maxYears || ""}
                  onChange={(e) => setMaxYears(Number(e.target.value) || 0)}
                  className="px-3 py-2 rounded-lg bg-card border border-border-strong text-sm shadow-highlight transition-[border-color,box-shadow] hover:border-input focus:border-primary focus:shadow-focus-glow focus:outline-none focus:ring-2 focus:ring-primary/40"
                  aria-label={t("jobsPage.maxYearsFieldLabel", "Maximum years of experience required")}
                  title={t("jobsPage.maxYearsTip", "Hides postings that ask for more than this many years. Only postings that state a number can be matched, so the rest are hidden while this is on.")}
                >
                  <option value="">{t("jobsPage.anyMaxYears", "Any years required")}</option>
                  {/* A value the steps do not hold (a parsed sentence, a shared
                      link) is shown as what it is, so the control never reads
                      "Any" while a filter applies (S14X-295). */}
                  {offStep(maxYears, MAX_YEARS_STEPS) && (
                    <option value={maxYears}>{t("boardUi.yearsFromSearch", "Asks {{n}} yrs or fewer (from your search)", { n: maxYears })}</option>
                  )}
                  {MAX_YEARS_STEPS.map((y) => (
                    <option key={y} value={y}>
                      {y === 1 ? t("boardUi.maxYearsOne", "Asks 1 yr or less") : t("jobsPage.maxYearsOption", "Asks {{n}} yrs or fewer", { n: y })}
                    </option>
                  ))}
                </select>
              </div>
              {/* THE DIRECT FACET FIRST, THE RESULT SET ONLY IF IT FAILS.
                  get_country_facet DID return 57014 on 10 of 10 calls (3.20-3.32s,
                  2026-08-08), which is why the fallback exists and why this
                  control is not gated on the facet arriving. Re-measured against
                  production on 2026-08-25 it answers in 0.49s with US 253,609 /
                  GB 20,625 / CA 19,220 / IN 14,568 / DE 11,413 — twenty countries
                  with real counts, which the fallback can never produce: it can
                  only name the handful of countries on the page in front of you,
                  with no counts at all. So the facet is the source and the result
                  set is the safety net, not the other way round. Counts are an
                  enrichment; their absence must never remove the filter itself.

                  AND THE ENRICHMENT IS BOARD-WIDE. get_country_facet takes no
                  parameters, so those 253,609 US postings are the whole board's
                  — printed, until now, beside a page the reader had narrowed to
                  a few thousand. See countryCountsStillTrue: the OPTIONS survive
                  every filter, because membership is still right; the NUMBERS
                  are dropped the moment anything other than the country
                  selection is narrowing the board. */}
              {(countryFacet.length > 0 || fallbackCountries.length > 0 || !countryFacetSettled) && (
                <MultiSelectFilter
                  value={country}
                  onChange={setCountry}
                  max={5}
                  options={(countryFacet.length ? countryFacet : fallbackCountries.map((c) => ({ country: c, n: 0 }))).map((c) => ({
                    value: c.country,
                    label: countryLabel(c.country),
                    count: countryCountsShown ? c.n : undefined,
                  }))}
                  allLabel={t("jobsPage.allCountries", "All countries")}
                  ariaLabel={t("jobsPage.allCountries", "All countries")}
                  selectedLabel={(n) => t("jobsPage.nCountries", "{{n}} countries", { n })}
                  atMaxNote={t("jobsPage.countriesAtMax", "Five countries at a time.")}
                  clearLabel={t("jobsPage.clearCountries", "Clear countries")}
                  /* The tooltip says which of the two states the picker is in.
                     Dropping the numbers is the honest minimum; saying WHY they
                     are gone is better than silently offering a shorter list —
                     and it is the only visible place for the sentence that does
                     not mean adding a prop to a shared control outside this
                     page. */
                  title={countryCountsShown
                    ? t("jobsPage.countryTipCounts", "Country read from each posting's own location text — postings we can't place are excluded while this is on, never guessed. The counts are the whole board's totals.")
                    : t("jobsPage.countryTipNoCounts", "Country read from each posting's own location text — postings we can't place are excluded while this is on, never guessed. Counts are hidden because the only figures we hold are the whole board's, and you have narrowed the board.")}
                />
              )}
              {/* U4: at ~25k companies a dropdown is unusable — type-ahead over the
                  served facet (top slice by count; the full set stays searchable
                  through the q box, which matches company names server-side). */}
              <div className="relative">
                <input
                  type="text"
                  role="combobox"
                  aria-expanded={companyQuery !== null}
                  aria-controls="company-typeahead-list"
                  aria-activedescendant={companyQuery !== null && companyIdx >= 0 ? `company-opt-${companyIdx}` : undefined}
                  // Several employers cannot be spelled into one text box, so the
                  // box says how many and the chip row names them — the same
                  // choice the multi-select trigger and the company chip already
                  // make rather than printing a wall of tokens.
                  value={companyQuery !== null
                    ? companyQuery
                    : companyTokens.length > 1
                    ? t("jobsPage.companiesChip", "{{n}} companies", { n: companyTokens.length })
                    : (companies.find((c) => c.token === company)?.name ?? companyNames.current[company] ?? "")}
                  onChange={(e) => { setCompanyQuery(e.target.value); setCompanyIdx(-1); }}
                  onFocus={() => setCompanyQuery(companyQuery ?? "")}
                  onBlur={() => setTimeout(() => { setCompanyQuery(null); setCompanyIdx(-1); }, 150)}
                  onKeyDown={(e) => {
                    if (companyQuery === null) return;
                    const opts = mergeCompanyOptions(companies, companySuggest, companyQuery);
                    if (e.key === "ArrowDown") { e.preventDefault(); setCompanyIdx((i) => Math.min(i + 1, opts.length - 1)); }
                    else if (e.key === "ArrowUp") { e.preventDefault(); setCompanyIdx((i) => Math.max(i - 1, -1)); }
                    else if (e.key === "Enter" && companyIdx >= 0 && opts[companyIdx]) {
                      e.preventDefault(); toggleCompanyGroup(scopeTokensOf(opts[companyIdx])); setCompanyQuery(""); setCompanyIdx(-1);
                    } else if (e.key === "Escape") { setCompanyQuery(null); setCompanyIdx(-1); }
                  }}
                  placeholder={t("jobsPage.companySearch", "Company…")}
                  className="px-3 py-2 rounded-lg bg-card border border-border-strong text-sm placeholder:text-subtle-foreground shadow-highlight transition-[border-color,box-shadow] hover:border-input focus:border-primary focus:shadow-focus-glow w-36 focus:outline-none focus:ring-2 focus:ring-primary/40"
                  aria-label={t("jobsPage.companyFieldLabel", "Employer")}
                />
                {companyQuery !== null && (
                  <div id="company-typeahead-list" role="listbox" className="absolute z-30 mt-1 w-64 max-h-72 overflow-auto rounded-lg border border-border-strong bg-popover text-popover-foreground shadow-overlay text-sm">
                    {company && (
                      <button type="button" className="block w-full text-left px-3 py-2 hover:bg-muted text-muted-foreground" onMouseDown={(e) => { e.preventDefault(); setCompany(""); setCompanyQuery(null); }}>
                        {t("jobsPage.allCompanies", "All companies")}
                      </button>
                    )}
                    {mergeCompanyOptions(companies, companySuggest, companyQuery)
                      .map((c, ci) => (
                        <button
                          key={c.token}
                          id={`company-opt-${ci}`}
                          role="option"
                          // TWO STATES, TWO ATTRIBUTES. aria-selected on a listbox
                          // option means "chosen", and it was carrying the
                          // keyboard cursor instead — with one token that was
                          // nearly the same thing, but a list that accumulates has
                          // a highlighted row and several chosen ones at once.
                          aria-selected={companyTokens.includes(c.token)}
                          aria-current={ci === companyIdx ? "true" : undefined}
                          type="button"
                          className={`block w-full text-left px-3 py-2 hover:bg-muted ${ci === companyIdx ? "bg-muted" : ""}`}
                          onMouseDown={(e) => { e.preventDefault(); toggleCompanyGroup(scopeTokensOf(c)); setCompanyIdx(-1); }}
                        >
                          <span className={`mr-1.5 ${companyTokens.includes(c.token) ? "text-primary" : "text-transparent"}`} aria-hidden="true">✓</span>
                          {/* THE NUMBER IS THE ONE THIS OPTION WILL PRODUCE, or
                              there is no number: `open` is counted under the same
                              two predicates the filter applies, and an option
                              whose count the server could not state renders as a
                              bare name rather than as a promise. Under any other
                              filter it is the whole board's figure, so it is not
                              printed (BOARD-04, companyCountsStillTrue). */}
                          {c.name}{companyCountsShown && typeof c.open === "number" ? <span className="text-muted-foreground"> ({c.open})</span> : null}
                        </button>
                      ))}
                  </div>
                )}
              </div>
              {/* PAY, AS A BAND AND AS A BASIS — three controls over the same
                  published figure, grouped so they read as one question.
                  The floor was the only one of them the page had, and it silently
                  implied the third: setting it already restricts you to postings
                  that state pay, which is what "States pay" now says out loud on
                  its own. It never restricted you to the same SET, and the figure
                  that used to stand here (20.1%) was the annualised column's
                  2026-08-25 reading, which is neither control's population today:
                  the floor compares the annualised figure converted to approximate
                  dollars (~23.7% of the board) and the checkbox asks only whether
                  the employer wrote a figure at all (~28.3%), both read live
                  2026-09-27. */}
              <div role="group" aria-label={t("jobsPage.payFieldLabel", "Pay")} className="flex flex-wrap gap-2">
                {/* THE CEILING, beside the floor because together they are one
                    band. Not clamped to the floor here: a ceiling under the floor
                    is refused by the server and named in ignoredFilters, and the
                    visitor learning that is better than the page quietly picking
                    a number for them. */}
                <select
                  value={salaryCeiling || ""}
                  onChange={(e) => setSalaryCeiling(Number(e.target.value) || 0)}
                  className="px-3 py-2 rounded-lg bg-card border border-border-strong text-sm shadow-highlight transition-[border-color,box-shadow] hover:border-input focus:border-primary focus:shadow-focus-glow focus:outline-none focus:ring-2 focus:ring-primary/40"
                  aria-label={t("jobsPage.salaryCeilingFieldLabel", "Maximum stated pay")}
                  title={t("jobsPage.salaryCeilingTip", "The other end of the band, on the same annualized and approximately converted figure as the floor (fixed rates unchanged since {{since}}). Useful for screening out roles you're overqualified for — and, like the floor, it can only see postings whose figure we could convert.", { since: fxSince })}
                >
                  <option value="">{t("jobsPage.anyCeiling", "No maximum")}</option>
                  {offStep(salaryCeiling, SALARY_CEILING_STEPS) && (
                    <option value={salaryCeiling}>{t("boardUi.salaryCeilingFromSearch", "up to {{amount}}k stated (from your search)", { amount: salaryCeiling / 1000 })}</option>
                  )}
                  {SALARY_CEILING_STEPS.map((c) => (
                    <option key={c} value={c}>
                      {t("jobsPage.salaryCeilingOption", "up to {{amount}}k stated", { amount: c / 1000 })}
                    </option>
                  ))}
                </select>
                {/* HOURLY vs SALARIED, from salary_period. The thinnest filter on
                    the board — 59,505 of 559,805 rows say which — and the
                    coverage line beneath the results says so whenever it is on. */}
                <select
                  value={payBasis}
                  onChange={(e) => setPayBasis(e.target.value as "" | "hourly" | "salaried")}
                  className="px-3 py-2 rounded-lg bg-card border border-border-strong text-sm shadow-highlight transition-[border-color,box-shadow] hover:border-input focus:border-primary focus:shadow-focus-glow focus:outline-none focus:ring-2 focus:ring-primary/40"
                  aria-label={t("jobsPage.payBasisFieldLabel", "Pay basis")}
                  title={t("jobsPage.payBasisTip", "Whether the posting quotes an hourly rate or a salary. Only one posting in ten says which, and the rest are hidden while this is on — this is a scalpel, not a broad filter.")}
                >
                  <option value="">{t("jobsPage.anyPayBasis", "Any pay basis")}</option>
                  <option value="hourly">{t("jobsPage.payBasisHourly", "Paid hourly")}</option>
                  <option value="salaried">{t("jobsPage.payBasisSalaried", "Salaried")}</option>
                </select>
                {/* THE HALF OF THE PAY FLOOR NOBODY WAS TOLD ABOUT, on its own.
                    Someone who only wants postings that name a figure, at any
                    figure, had no way to ask for that except by setting a floor
                    they did not mean.
                    "WHATEVER IT IS" WAS NOT TRUE, AND THE PAGE DISPROVED IT ITSELF.
                    The control bound the ANNUALISED figure — a figure OUR parser
                    could turn into a comparable year — while the card prints the
                    employer's verbatim pay text. A posting stating "£14.80 per
                    hour" had a figure, had it printed in bold on its own card two
                    hundred lines below this, and was excluded here. Measured
                    2026-09-26 on a systematic 20-page walk of the live board (925
                    rows, offsets spread over the uncapped 746,871): 201 rows print
                    a figure, 181 carry an annual, so 20 of the 201 (10.0%,
                    +/-4.1pp) were invisible to this control while showing their
                    rate; an independent 981-row walk the same day put it at 39 of
                    338 (11.5%).

                    FIXED ON 2026-09-27 BY MOVING THE PREDICATE, which is the
                    opposite of what this block used to prescribe. It called for a
                    stored indexed boolean written by all four salary writers and
                    forbade reading the pay column directly, on the grounds that
                    doing so would re-admit prose like "Competitive" and put an
                    unindexed arm in the hot query. BOTH HALVES WERE MEASURED AND
                    NEITHER HELD. Prose: 0 of 5,472 stored pay texts carry no digit
                    (2026-09-26/27 walks), 0 of 5,350 in a 12,000-row walk of the
                    two vendors with structured pay fields (2026-09-27T03:30Z), and
                    0 carrying "competitive", "DOE" or "negotiable" — the column
                    holds figures, not prose, and get_filter_coverage publishes a
                    nesting check over the three pay columns on every hourly pass so
                    a change in that would surface as data. Cost: the pay column
                    carries no index, and timed from outside against the indexed
                    annualised column on a stratum whose count does not cap, the
                    unindexed column was not slower. Re-measured from outside at
                    2026-09-27T03:57:58Z, three runs each on a GB stratum whose
                    count does not cap: the UNINDEXED period column answered
                    677/414/753ms (1,870 rows) against the INDEXED annualised
                    column's 693/823/571ms (4,825 rows) — the ranges overlap
                    completely and the unindexed one is if anything faster. It is a
                    single NULL test on a DENSER column (28.3% against 13.1% for the
                    period column an existing filter already tests without an
                    index), not an added OR arm.

                    WHAT IS STILL TRUE OF THE ROWS: the parser's refusal to invent a
                    schedule for a load-dependent part-time rate stands
                    (_shared/salary-extract.ts v7, after
                    {"q":"teacher","salaryFloor":90000} served fourteen hourly
                    part-timers out of fifteen — a $44/hr read as 91,520), so those
                    rows still carry no yearly amount and the pay floor, the pay
                    ceiling and the pay order still cannot compare them. What
                    changed is that a control labelled for the EMPLOYER'S act no
                    longer answers with OUR arithmetic. The remaining divergence is
                    disclosed per page rather than left for the reader to discover.

                    ACCEPTED WITH IT: about 0.7% of the newly-admitted rows carry a
                    figure of zero — 11 of 1,674 in the walk above, every one of
                    them a vendor default of the "EUR 0 - 0" or "$0" shape — and the
                    card prints that text, so the checkbox and the card agree about
                    them, which is the property this change is about. Excluding them
                    needs a nonzero-VALUE test in four runtimes; that decision has
                    not been made. */}
                <label
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border bg-background text-sm whitespace-nowrap text-muted-foreground cursor-pointer"
                  /* THE PROMISE THE CHECKBOX NOW KEEPS. Until 2026-09-27 this
                     control bound the ANNUALISED figure, so a posting printing
                     "£14.80 per hour" was served with its wage in bold and
                     classified as stating nothing — the tooltip had to apologise
                     for it and point at the hourly control as a workaround. The
                     predicate moved to the employer's own pay field (33,240
                     postings board-wide, 2026-09-27T02:07:00Z), so the apology is
                     retired and the {{hourly}} placeholder with it. What the
                     sentence must still carry is the NEW divergence: the floor,
                     the ceiling and the order compare a yearly amount, so this
                     checkbox is a superset of what they can rank.

                     AND THE PROMISE IS QUALIFIED, BECAUSE THE PAGE CANNOT ALWAYS
                     KEEP IT. The gap count is taken over the rows the server
                     SERVED, and the three comparing controls exclude the very rows
                     it would count — the ranking column is generated from the
                     annualised figure, so a floor, a ceiling or the pay order
                     leaves every served row carrying one and the count is
                     structurally zero. An unqualified "the page says how many" was
                     therefore false in exactly the state where the exclusion bites,
                     so the sentence now says WHEN the page says it. Counting the
                     EXCLUDED rows instead would take a second count query with the
                     rank arm dropped; that is a larger change than this one and is
                     not pretended to exist here. */
                  title={t("jobsPage.statedPayTip", "Show only postings whose pay field carries a figure the employer published — an hourly or per-shift rate counts, part-time and casual roles included, and the card shows it. The pay floor, the pay ceiling and “{{order}}” compare a yearly amount instead, so some postings this admits cannot be compared by those three; the page says how many, but only while no pay floor, no pay ceiling and no “{{order}}” is narrowing the page.", { order: t("jobsPage.sortSalary", "Highest stated salary") })}
                >
                  <input
                    type="checkbox"
                    checked={statedPayOnly}
                    onChange={(e) => setStatedPayOnly(e.target.checked)}
                    className="accent-[hsl(var(--primary))]"
                  />
                  {t("jobsPage.statedPay", "States pay")}
                </label>
                {/* ONLY WHERE IT MEANS SOMETHING. This relaxes an ACTIVE floor to
                    admit postings with no stated pay; with no floor set there is
                    nothing to relax and every unpriced row is already included.
                    Rendering it always would offer a control that does nothing,
                    which reads as a broken filter rather than an inapplicable one.

                    It exists because a floor silently discarded about four fifths
                    of the board: salary_rank_usd is NULL for every posting whose
                    employer states no pay, and NULL fails every comparison. The
                    cut was disclosed by the coverage line; what there was no way
                    to do was decline it. */}
                {(salaryFloor > 0 || salaryCeiling > 0) && (
                  <label
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border bg-background text-sm whitespace-nowrap text-muted-foreground cursor-pointer"
                    title={t("jobsPage.inclUnstatedPayTip", "Keep postings that don't publish a salary. Many employers don't state pay, so a pay floor hides their postings — this puts them back.")}
                  >
                    <input
                      type="checkbox"
                      checked={includeUnstatedPay}
                      onChange={(e) => setIncludeUnstatedPay(e.target.checked)}
                      className="accent-[hsl(var(--primary))]"
                    />
                    {t("jobsPage.inclUnstatedPay", "Incl. unstated pay")}
                  </label>
                )}
              </div>
              {/* THE DEPARTMENT BOX USED TO STAND HERE and was removed by owner
                  decision on 2026-09-09: it matched the employer's free-text team
                  label as a substring, on the two postings in five that carry one,
                  and its own tooltip conceded it narrowed rather than proved. The
                  filter itself is not gone — the server predicate, /v1's
                  `department` parameter and the nl-search mapping are promises to
                  other people's code — so a link or a parsed sentence can still
                  apply it, and when one does the active-filter chip above names
                  it and clears it. What this page no longer offers is a way to
                  ADD one. */}
              {/* WHICH ATS THE POSTING CAME FROM. Every row has a source, so this
                  is the one new filter that hides nothing at all — and the only
                  vendor control before it was the agent-can-apply toggle, which
                  pins the board to the 5.4% the agent can drive. */}
              <MultiSelectFilter
                value={vendor}
                onChange={setVendor}
                max={VENDOR_LIMIT}
                options={vendorOptions}
                allLabel={t("jobsPage.allVendors", "Any source")}
                ariaLabel={t("jobsPage.vendorFieldLabel", "Job board source")}
                selectedLabel={(n) => t("jobsPage.nVendors", "{{n}} sources", { n })}
                atMaxNote={t("jobsPage.vendorsAtMax", "Eight sources at a time — the same cap the board applies.")}
                clearLabel={t("jobsPage.clearVendors", "Clear sources")}
                // vendorTip2, not vendorTip: the tooltip now also says what the
                // number beside each name is, so its MEANING changed and the
                // old key is retired from every locale rather than edited.
                title={t("jobsPage.vendorTip2", "The platform the employer publishes on. Every posting has one, so this filter hides nothing that isn't from another source. The number beside each name is that source's open roles on the whole board.")}
                // THE BASIS, STATED ONCE, ON THE CONTROL, WITH THE FACET'S OWN
                // STAMP — and only when there are numbers for it to describe.
                // No inventory (an older function during the deploy window, a
                // failed read, a carried map with no counted-at) means no
                // numbers AND no basis line: silence, never a sentence about
                // counts that are not there.
                note={vendorInventory
                  ? t("jobsPage.vendorCountsBasis", "Counts are open roles on the whole board from each source, in the board's own scan{{when}} — not narrowed by your other filters.", {
                      when: ` ${new Date(vendorInventory.at).toLocaleString(i18n.language, { dateStyle: "medium", timeStyle: "short" })}`,
                    })
                  : undefined}
              />
              {/* HIDE STAFFING AGENCIES — the opt-in decline of the disclosed
                  agency inventory (2026-08-31 charter: agencies are carried and
                  badged, never quietly dropped). Same checkbox idiom as "States
                  pay": a strict boolean the board takes literally, so the box
                  and the request cannot disagree. Every row has a verdict (the
                  flag rides the catalog with a false default), so unlike the
                  pay and mode scalpels this hides nothing it cannot see. */}
              <label
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border bg-background text-sm whitespace-nowrap text-muted-foreground cursor-pointer"
                title={t("jobsPage.hideAgenciesTip", "Hide postings from staffing and recruiting agencies. Their cards carry a “Staffing agency” badge; this takes them off the page entirely. Off by default — agency openings are real openings.")}
              >
                <input
                  type="checkbox"
                  checked={hideAgencies}
                  onChange={(e) => setHideAgencies(e.target.checked)}
                  className="accent-[hsl(var(--primary))]"
                />
                {t("jobsPage.hideAgencies", "Hide staffing agencies")}
              </label>
              {/* Employment type: same toggle-list contract as work mode — a
                  select can hold one value, and "full-time or contract" is an
                  ordinary question. Employer-stated only (nine vendors carry a
                  structured field); unstated postings are excluded while active,
                  with the coverage disclosure saying how many that hides. */}
              <div
                role="group"
                aria-label={t("jobsPage.employmentType.label", "Employment type")}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-background p-1"
              >
                {EMPLOYMENT_TYPE_KEYS.map((et) => {
                  const on = employmentType.split(",").includes(et);
                  return (
                    <button
                      key={et}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setEmploymentType((prev) => {
                        // Canonical order at composition time, normalizeModes'
                        // rule — appending made click order name the saved
                        // search (see EMPLOYMENT_TYPE_KEYS).
                        const parts = prev.split(",").filter(Boolean);
                        const next = parts.includes(et) ? parts.filter((x) => x !== et) : [...parts, et];
                        return EMPLOYMENT_TYPE_KEYS.filter((k) => next.includes(k)).join(",");
                      })}
                      className={`px-2.5 py-1 rounded-md text-sm transition-colors ${
                        on
                          ? "bg-primary text-primary-foreground font-medium"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {t(`jobsPage.employmentType.${et}`, EMPLOYMENT_TYPE_FALLBACK[et])}
                    </button>
                  );
                })}
              </div>
              {canSaveSearch && filterPanelAlwaysOpen && (
                <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => saveCurrentSearch()}>
                  <BookmarkCheck className="w-3.5 h-3.5" />
                  {t("jobsPage.saveSearch", "Save this search")}
                </Button>
              )}
            </div>
          </div>

          {/* Active-filter chips: everything narrowing the results, one click
              to undo each. Hidden while nothing is active. */}
          {(activeFilters.length > 0 || (canSaveSearch && !filterPanelAlwaysOpen)) && (
            <div className="flex flex-wrap items-center gap-1.5 mb-3">
              {activeFilters.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={f.clear}
                  className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-full bg-primary/10 text-primary border border-primary/30 hover:bg-primary/20 transition-colors"
                >
                  {f.label}
                  <span aria-hidden="true">×</span>
                </button>
              ))}
              {activeFilters.length > 1 && (
                <button
                  type="button"
                  onClick={() => activeFilters.forEach((f) => f.clear())}
                  className="text-[11px] text-muted-foreground hover:text-foreground underline-offset-2 hover:underline ml-1"
                >
                  {t("jobsPage.clearAll", "Clear all")}
                </button>
              )}
              {/* On a phone the filter panel is folded away, and Save was its
                  last item: saving a search took opening Filters first. */}
              {canSaveSearch && !filterPanelAlwaysOpen && (
                <button
                  type="button"
                  onClick={() => saveCurrentSearch()}
                  className="inline-flex items-center gap-1 min-h-6 text-xs px-2.5 py-1 rounded-full border border-border text-foreground hover:bg-muted transition-colors"
                >
                  <BookmarkCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  {t("jobsPage.saveSearch", "Save this search")}
                </button>
              )}
            </div>
          )}

          {/* Freshness + fit-ranking row */}
          <div className="flex flex-wrap items-center gap-2 mb-1.5 lg:mb-3 -mt-2">
            {/* S2: the board's breadth, visible — live per-category counts as
                one-tap pills (facet data the dropdown was hiding). */}
            {/* COLLAPSED TO ONE ROW, NOT SCROLLED SIDEWAYS.
                The fold constraint here is real and stays honoured: wrapping
                this to a two-row cloud by default pushed the first job card
                below a 720px fold (measured y=820, 2026-07-26), so the
                collapsed state is still exactly one row tall.
                What changed is how the overflow is REACHED. It used to be a
                horizontal scroll behind an edge mask — a gesture with no
                affordance on a trackpad or mouse, so the industries past the
                right edge were effectively invisible. Now the row clips and an
                explicit control opens the rest, wrapped, all at once. Same
                collapsed height, no sideways scrolling, and the overflow is
                something you can see and click instead of something you have
                to discover.
                The cap also goes: it was .slice(0, 10) of 18, so eight
                industries could not be reached at all, scroll or no scroll.
                Hidden on company pages: the counts are BOARD-wide, and under
                "Open roles at {company}" they read as that company's
                (scope-integrity finding). */}
            {!landerCompany && (() => {
              // THE RAIL VANISHED UNDER ANY OTHER FILTER. The list withholds
              // its categories facet once a filter is bound, so this read
              // `data.categories` as empty and rendered no pills at all — and
              // one pill after its own click (audit 2026-09-03). The filtered
              // facet the dropdown already uses answers the same question.
              // And in the field-only state the kept unfiltered facet — the
              // same exact numbers the reader clicked on (see exactCats).
              const railCounts = filteredCats ?? exactCats ?? null;
              // ABSENT IS NOT ZERO — AND THE SERVER RETURNS ABSENT ON PURPOSE.
              //
              // The facet handler counts the eighteen categories in chunks
              // against a wall-clock budget and BREAKS OUT of the loop when it
              // is spent (1.5s under a text query). Its own comment says what
              // that is supposed to look like: "Categories past it keep their
              // chip and lose their number". This rail did the opposite — it
              // read a missing count through `?? 0` and DELETED the category.
              //
              // So typing anything into the search box dropped most of the
              // rail, including fields holding thousands of matching roles,
              // and WHICH fields vanished changed between two identical
              // searches, because a server-side clock decided it. The
              // dropdown beside this rail has always had it right
              // (`typeof o.count === "number" && o.count > 0` — an option is
              // never removed, only its number is), and now so does this.
              //
              // A chip is dropped only when a count actually CAME BACK as 0.
              const railCount = (c: string): number | undefined => {
                const n = railCounts?.[c];
                return typeof n === "number" ? n : undefined;
              };
              const cats = CATEGORY_IDS
                .filter((c) => (railCounts ? railCount(c) !== 0 : c !== "other"))
                .sort((a, b) => {
                  // "Other" is the biggest bucket but the least useful pill —
                  // always last regardless of count.
                  if (a === "other") return 1;
                  if (b === "other") return -1;
                  // An UNCOUNTED chip sorts below every counted one (-1, which
                  // no real count can be) rather than tying with a zero: we do
                  // not know its size, so it cannot claim a place among the
                  // ones we do know.
                  return (railCount(b) ?? -1) - (railCount(a) ?? -1);
                });
              // Below this there is no overflow to reveal on any width worth
              // designing for, and a toggle that expands nothing is noise.
              const worthToggling = cats.length > 6;
              return (
            <>
            {/* The counted field rail opens with the other filters (round 5): the
                quick row's Field control answers the same question in one box. */}
            <div className={`${filtersOpen ? "flex" : "hidden"} basis-full min-w-0 w-full items-start gap-2`} data-board-field-rail="">
              {/* SWIPE ON TOUCH, EXPANDER ON DESKTOP — the same split this
                  file already uses for the disclosure row above.
                  A sideways swipe is a real, discoverable gesture on a phone,
                  and vertical space is scarcest there, so mobile keeps the
                  scrolling row and its edge mask exactly as before. On desktop
                  that same row is the problem: there is no swipe, the mask is
                  the only hint, and the industries past the right edge simply
                  go unseen. sm+ therefore clips to one row and reveals the rest
                  through a control you can see.
                  THE CLIP IS THE PILL'S HEIGHT, SET ON THE PILL. The pills are
                  h-[30px] under a mouse and 44px under a finger (the coarse
                  pointer's button floor), and the clip follows each:
                  sm:max-h-[30px], coarse:sm:max-h-11. It used to be a bare 44px
                  measured when every button had a 44px floor; once that floor
                  became coarse-only the pills were 30px and the 44px window
                  showed a 6px sliver of the hidden second row. */}
              {/* min-w-0 IS LOAD-BEARING. A flex item defaults to
                  min-width:auto, so this row refused to shrink below its
                  content and grew to 3,255px inside a 375px viewport — the
                  overflow-x-auto never engaged and THE PAGE scrolled sideways
                  instead of the row. Measured, not reviewed. */}
              <div className={`min-w-0 flex-1 flex items-center gap-2 flex-nowrap overflow-x-auto pb-1 -mb-1 [mask-image:linear-gradient(to_right,black_92%,transparent)] sm:pb-0 sm:mb-0 sm:flex-wrap sm:[mask-image:none] ${industriesOpen || !worthToggling ? "sm:overflow-visible" : "sm:max-h-[30px] coarse:sm:max-h-11 sm:overflow-hidden"}`}>
                {cats
                  .map((c) => {
                    const n = railCount(c);
                    return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCategory(category === c ? "" : c)}
                      className={`inline-flex h-[30px] items-center gap-1.5 text-xs px-3 rounded-full border whitespace-nowrap transition-colors ${
                        category === c ? "border-primary bg-primary-tint text-primary font-semibold shadow-highlight" : "border-border bg-card text-muted-foreground hover:border-border-strong hover:text-foreground"
                      }`}
                    >
                      <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: accentFor(c) }} />
                      {t(`jobsPage.categories.${c}`, c)}
                      {/* No number rather than a WRONG number. A category the
                          budget did not reach has no count, and printing "0"
                          beside a field with thousands of matching roles is
                          the same lie that used to delete the chip. */}
                      {typeof n === "number" && <span className="text-subtle-foreground">{fmtFacet(n)}</span>}
                    </button>
                    );
                  })}
              </div>
              {worthToggling && (
                <button
                  type="button"
                  onClick={() => setIndustriesOpen((v) => !v)}
                  aria-expanded={industriesOpen}
                  className="shrink-0 hidden sm:inline-flex items-center gap-1 text-xs px-3 py-1.5 rounded-full border border-border text-muted-foreground hover:text-foreground whitespace-nowrap transition-colors"
                >
                  {industriesOpen
                    ? t("jobsPage.industriesLess", "Fewer")
                    : t("jobsPage.industriesAll", "All industries")}
                  <ChevronDown className={`w-3 h-3 transition-transform motion-reduce:transition-none ${industriesOpen ? "rotate-180" : ""}`} />
                </button>
              )}
            </div>
            {/* facetSource "withheld": the server would count these fields with
                a different matcher than the list it serves, so it sends no
                numbers for a text search, and the rail says so (L13-24). */}
            {facetWithheld && q.trim() && (
              <p className={`${filtersOpen ? "" : "hidden"} basis-full text-[11px] text-muted-foreground`} data-facet-withheld="">
                {t("jobsPage.facetWithheld", "No counts beside the fields for a text search: we would count them a different way from the list, so they would not match it.")}
              </p>
            )}
            </>
              );
            })()}
            {/* For you | All jobs — the board's differentiator as a first-class
                mode, not a pill to discover. "For you" without a resume routes
                to the free scan (toggleFitRanking owns that flow). */}
            <div className="inline-flex rounded-full border border-border overflow-hidden text-xs">
              <button
                type="button"
                onClick={() => { if (!fitRanking) toggleFitRanking(); }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 transition-colors ${
                  fitRanking ? "bg-success/15 text-success font-semibold" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {fitLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Target className="w-3 h-3" />}
                {t("jobsPage.forYou", "For you")}
              </button>
              <button
                type="button"
                onClick={() => { if (fitRanking) toggleFitRanking(); }}
                className={`px-3 py-1.5 transition-colors border-l border-border ${
                  !fitRanking ? "bg-muted/60 text-foreground font-semibold" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t("jobsPage.allJobs", "All jobs")}
              </button>
            </div>
            {/* Below lg the quick-chip row already carries this exact toggle —
                rendering it twice cost a wrapped row of the mobile fold. */}
            <button
              type="button"
              onClick={() => setActivelyHiringOnly((v) => !v)}
              aria-pressed={activelyHiringOnly}
              className={`hidden lg:inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full border transition-colors ${
                activelyHiringOnly ? "border-success bg-success/10 text-success font-semibold" : "border-border bg-card text-muted-foreground hover:border-border-strong hover:text-foreground"
              }`}
              // THE LABEL IS "ACTIVELY HIRING" AND, SINCE MIGRATION
              // 20260909227000, BOTH HALVES OF THE CLAIM ARE MEASURED. The
              // predicate is closes OR grew: filled_roles_90d >= ACTIVELY_HIRING_
              // MIN_CLOSED over roles WE watched, or a served count on the
              // board's own series that rose by the migration's bars over its
              // window with every read in the window whole. Three verdicts on
              // each half, combined once in activelyHiringVerdict, and the
              // set-aside pile is still counted — now by which half was
              // unread. The two older corrections still stand — it filters the
              // rows already fetched, not the board, and a closure is not a
              // hire — and a rise in roles served is not a headcount.
              title={t("jobsPage.hiringFilterTip3", "Keeps the openings already loaded on this page (not the whole board) whose employer clears either half of what “Actively hiring” measures: we watched at least {{min}} of their roles come off the board in the last {{days}} days and stay off, or their board served at least {{minNet}} more roles — and at least {{minRate}}% more — than {{gdays}} days earlier, counted from our own daily observation of that board on days we read it in full. A takedown is not a hire — a filled role, a cancelled one and a withdrawn one look identical from here — and a rise in roles served is roles opened net of roles that came down, on one board, not a headcount. Employers we could not read for are set aside and counted underneath with the reason, never treated as not hiring — that can be a feed bigger than one visit can read, a board too new or too small for a rate, a gap in our own daily series, or simply nothing coming down while we watched.", { min: ACTIVELY_HIRING_MIN_CLOSED, days: ACTIVELY_HIRING_WINDOW_DAYS, minNet: GROWTH_MIN_NET_ADD, minRate: Math.round(GROWTH_MIN_RATE * 100), gdays: GROWTH_WINDOW_DAYS })}
            >
              <Activity className="w-3 h-3" />
              {t("jobsPage.hiringFilter2", "Actively hiring")}
            </button>
            {/* MY JOBS. Each control renders only when it has something to
                act on — a signed-out visitor has no tracker, and a first
                arrival has opened nothing — so the default board is unchanged
                and a toggle that could never alter the list never appears.
                No lg: gate: these are exactly the controls a phone needs, and
                because they are conditional they cost a new visitor no fold. */}
            {session && (
              <button
                type="button"
                onClick={() => setSavedOnly((v) => !v)}
                aria-pressed={savedOnly}
                className={`inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full border transition-colors ${
                  savedOnly ? "border-primary bg-primary-tint text-primary font-semibold shadow-highlight" : "border-border bg-card text-muted-foreground hover:border-border-strong hover:text-foreground"
                }`}
                title={t("jobsPage.savedViewTip", "Show only the postings you've saved to your application tracker. Like the hiring toggle beside it, it narrows the results already loaded on this page rather than re-searching the whole board.")}
              >
                <BookmarkCheck className="w-3 h-3" />
                {t("jobsPage.savedView", "Saved")}
              </button>
            )}
            {viewedIds.size > 0 && (
              <button
                type="button"
                onClick={() => setHideViewed((v) => !v)}
                aria-pressed={hideViewed}
                className={`inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full border transition-colors ${
                  hideViewed ? "border-primary bg-primary-tint text-primary font-semibold shadow-highlight" : "border-border bg-card text-muted-foreground hover:border-border-strong hover:text-foreground"
                }`}
                title={t("jobsPage.hideViewedTip", "Hide postings you have already opened. Which ones those are is remembered in this browser only — it is the same record that dims a visited posting's title — so clearing site data resets it. The posting you are reading now stays put.")}
              >
                {t("jobsPage.hideViewed", "Hide viewed")}
              </button>
            )}
            {session && appliedIds.size > 0 && (
              <button
                type="button"
                onClick={() => setHideApplied((v) => !v)}
                aria-pressed={hideApplied}
                className={`inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full border transition-colors ${
                  hideApplied ? "border-primary bg-primary-tint text-primary font-semibold shadow-highlight" : "border-border bg-card text-muted-foreground hover:border-border-strong hover:text-foreground"
                }`}
                title={t("jobsPage.hideAppliedTip", "Hide postings your application tracker already records an application for — the same rows that wear the “Applied” check.")}
              >
                {t("jobsPage.hideApplied", "Hide applied")}
              </button>
            )}
            <button
              type="button"
              onClick={toggleDensity}
              aria-pressed={density === "compact"}
              className="hidden lg:block px-3 py-2 rounded-lg border border-border text-xs text-muted-foreground hover:text-foreground transition-colors"
              title={t("jobsPage.densityTip", "Switch list density")}
            >
              {density === "compact" ? t("jobsPage.densityComfortable", "Comfortable view") : t("jobsPage.densityCompact", "Compact view")}
            </button>
            {/* The select must SHOW the order actually applied. With a query
                active the board ranks by relevance, but this control kept
                displaying "Newest first" — a wrong displayed fact (live-walk
                finding, rank 4). A Relevance option now appears and is
                selected whenever it is what's happening; choosing Newest
                routes through the existing searchNewestFirst toggle. */}
            <select
              value={shownSortControl}
              onChange={(e) => {
                const v = e.target.value;
                if (v === "salary") { setSortMode("salary"); return; }
                // The discovery order is only ever served without a query (see
                // discoveredView), so choosing it clears the query's own newest
                // toggle rather than leaving a second order claim behind it.
                if (v === "discovered") { setSortMode("discovered"); setSearchNewestFirst(false); return; }
                setSortMode("newest");
                if (q.trim()) setSearchNewestFirst(v === "newest");
              }}
              className="text-xs px-2.5 py-1.5 rounded-full border border-border bg-background text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
              aria-label={t("jobsPage.sortLabel", "Sort")}
            >
              {q.trim() && <option value="relevance">{t("jobsPage.sortRelevance", "Relevance")}</option>}
              <option value="newest">{t("jobsPage.sortNewest", "Newest first")}</option>
              <option value="salary">{t("jobsPage.sortSalary", "Highest stated salary")}</option>
              {/* OFFERED ONLY WHERE IT CAN BE SERVED. With a query the ranked
                  path orders by relevance and no date order is applied, so an
                  option that cannot happen is not shown — and the caption for it
                  says whose date it is, because ours is not the employer's. */}
              {!q.trim() && <option value="discovered">{t("jobsPage.sortDiscovered2", "Newest, undated by our date")}</option>}
            </select>
            {/* "SEND THIS SEARCH TO MY AGENT" — the board's own request body,
                renamed into search_jobs arguments (src/lib/agent-handoff.ts;
                the guard proves the emitted keys are ones the server's
                SEARCH_PROPERTIES declares) with the order on screen beside
                them, copied as a one-line prompt. The client-side "Actively
                hiring" filter is named as not included, as the saved-search
                toast already does. Beside the sort because the sort is part
                of what is being handed over. */}
            <button
              type="button"
              onClick={sendSearchToAgent}
              className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full border border-border text-muted-foreground hover:text-foreground transition-colors"
              title={t("jobsPage.sendSearchTip", "Copy a one-line prompt for your own AI agent: the filters and order you are looking at, as the arguments our MCP server's search takes.")}
            >
              <Bot className="w-3.5 h-3.5" aria-hidden="true" />
              {/* Icon-only on a phone (the title and the accessible name keep
                  the words): with its label it took a row of the fold alone. */}
              <span className="sr-only sm:not-sr-only">{t("jobsPage.sendSearchToAgent", "Send this search to my agent")}</span>
            </button>
            {/* Why this order: the board explains its data everywhere else —
                the ranking shouldn't be the one unexplained thing. */}
            <span className="hidden sm:inline text-[11px] text-muted-foreground">

              {/* THE ORDER CLAIM HAS TO SURVIVE A SCORING FAILURE.
                  `fitRanking` is only a toggle, so this said "ordered by fit to
                  your résumé" over a list where nothing had been scored — the
                  sort at :1952 is a no-op when every fit is null, and the
                  fit-batch call can fail silently. Measured live: 5 of 60
                  scored on one landing page. Now it states the coverage, and
                  when nothing scored it does not claim an ordering at all. */}
              {fitRanking
                ? (scoredCount === 0
                    // "no posting could be scored yet" reads as "this product
                    // is broken". The true sentence names the cause and the
                    // way out: these rows have no stored description, and a
                    // role query returns rows that do. The old key is DELETED
                    // from all nine locale files rather than edited — a locale
                    // value overrides an inline default, so nine translated
                    // copies of the old wording would have gone on rendering
                    // (the agentPitchScope lesson).
                    //
                    // AND ONLY WHEN THAT IS THE CAUSE (MATCH-09, fitHeaderCause):
                    // the résumé, the allowance, a failed call and scores still
                    // on their way each have their own sentence.
                    ? (() => {
                        const cause = fitHeaderCause(jobs.map((j) => j.id), fits, fitWhy, fitHeldOf);
                        return (
                          <span data-fit-header={cause}>
                            {cause === "resume"
                              ? t("boardUi.orderFitNoResumeTerms", "not ranked — we recognised no skill or tool in your résumé, so there was nothing to score these postings against. The scorer reads English keywords only.")
                              : cause === "scoring"
                                ? t("boardUi.orderFitScoring", "scoring these postings against your résumé…")
                                : cause === "limit"
                                  ? t("boardUi.orderFitLimited", "not ranked yet — the fit-scoring allowance is used up for now, so these postings have not been scored.")
                                  : cause === "failed"
                                    ? t("boardUi.orderFitFailed", "not ranked — the scorer did not answer for these postings just now.")
                                    : cause === "unreadable"
                                      ? t("boardUi.orderFitUnreadable", "not ranked — the scorer could not read these postings: it reads English keywords only, and found no skill or tool it knows in the descriptions we hold.")
                                      : t("jobsPage.orderFitNoDescriptions", "not ranked — none of these postings has a description we can score yet. Search a job title and the roles it finds can be ranked by fit.")}
                          </span>
                        );
                      })()
                    : scoredCount < jobs.length
                      ? t("jobsPage.orderFitPartial", "ordered by fit — {{n}} of {{m}} scored", { n: scoredCount, m: jobs.length })
                      : t("jobsPage.orderFit", "ordered by fit to your résumé"))
                : sortMode === "salary"
                  /* ONE CAPTION WAS DESCRIBING TWO DIFFERENT ORDERINGS, and on
                     one of them it was flatly false. It said "ordered by stated
                     salary floor — postings without stated pay sort last":
                       (a) the key is salary_rank_usd, the posting's figure times
                           a frozen FX factor, while the card prints the figure in
                           its OWN currency — so 720,000 AUD legitimately sits
                           between 477,300 and 475,000 USD and the page reads out
                           of order to anyone who does not know it converts.
                           Measured 2026-09-26 walking 600 browse rows: 15 of 590
                           adjacent pairs descend out of order (2.54%), every one
                           a currency crossing; page 1 looks clean only because
                           it is 60 of 60 USD.
                       (b) "sort last" is TRUE on browse (offset 200000 of the
                           salary sort returns 10 of 10 rows with no annual) and
                           FALSE on a salary-sorted TEXT search, which takes the
                           SALARY route and excludes salary_rank_usd IS NULL
                           outright (salaryStatedOnly, total null — live on 3 of 3
                           queries here, 8 of 8 in the audit). That page was
                           printing "postings without stated pay sort last" a few
                           hundred pixels above the server's own disclosure that
                           they do not appear at all.
                     So the branch splits on the flag the server already sends,
                     and both halves name the actual key. */
                  ? (data?.salaryStatedOnly
                      ? t("jobsPage.orderSalaryStated", "ordered by stated pay in approximate US dollars (fixed rates unchanged since {{since}}) — only postings whose figure we can compare appear here", { since: fxSince })
                      : t("jobsPage.orderSalaryUsd", "ordered by stated pay in approximate US dollars (fixed rates unchanged since {{since}}) — postings we cannot compare sort last", { since: fxSince }))
                  /* TRIMMED, because a query of nothing but spaces is not sent
                     as a query: boardFilterBody drops it, so the server ranks
                     nothing and serves a plain date-ordered browse. Branching
                     this arm on the raw string printed "ordered by relevance to
                     your search" over exactly that page — one state, a claim and
                     a body describing different orders, which is the defect this
                     build exists to remove rather than an edge case. The request
                     body, the sort select's options and the undated-tail
                     disclosure all use the same trimmed test. */
                  : q.trim()
                    /* THE HINT HAD NO ARM FOR THE SORT SITTING NEXT TO IT.
                       With Newest chosen the select read "Newest first" and this
                       line read "ordered by relevance to your search" — two
                       contradictory claims an inch apart, and on that page the
                       true one was neither. Both newest branches are printed
                       from `sortScope`, the server's word for which set it
                       ordered, so this line cannot drift from the list again. */
                    /* AND EVERY DATE ARM NOW REQUIRES THE SERVER TO HAVE MADE A
                       STATEMENT, not merely for the reader to have asked. Four
                       exits can serve a text search under sort=newest and only
                       two of them date-order anything; the two that do not were
                       reaching the windowed arm through `sortScope` being ABSENT.
                       MEASURED live 2026-09-26: q="accenture"+sort=newest took
                       the routed EMPLOYER exit with no sortScope on the wire, and
                       this line printed "newest of the closest matches only" over
                       rows the exit had ordered by effective_posted and never
                       re-sorted. So: a claim about a date order only under
                       `sortScope`, and the exact-word tier — which concatenates
                       two effective_posted reads and scores nothing, whatever
                       sort was requested — names its own order first, because it
                       is the one thing on this page that is true of it. */
                    /* NO CLAIM UNTIL THE REPLY FOR THIS SEARCH IS ON SCREEN.
                       Every arm below reads `data`, which is null before the
                       first reply and is the PREVIOUS request's reply while a
                       new one loads, so a fresh search fell through to the
                       date-order arm and printed it over results about to be
                       ranked by relevance (root of the newest-first flake). */
                    ? !orderClaimCurrent
                      ? ""
                      : data?.exactWordMatch
                      ? t("jobsPage.orderExactWord2", "exact whole-word matches: title matches first, then employer-name matches — within each group, by the employer's stated date, or by when we first saw a posting with no date")
                      : data?.sortScope === "matchSet"
                        ? data?.sortMatcher === "company"
                          ? t("jobsPage.orderNewestWholeSetCompany", "newest first across every posting from this employer")
                          : t("jobsPage.orderNewestWholeSet", "newest first across every posting whose title matches")
                        : data?.sortScope === "relevanceWindow"
                          ? t("jobsPage.orderNewestWindow", "newest of the closest matches only — not the newest on the board")
                          : data?.ranked
                            ? t("jobsPage.orderRelevance", "ordered by relevance to your search")
                            /* NO sortScope, NO `ranked`: the recency fall-through
                               answered, and WHICH date it ordered by depends on
                               the body. With sort=newest the server orders
                               posted_at nulls-last; without it, effective_posted
                               = coalesce(posted_at, first_seen), our own crawl
                               stamp. One arm for each, because one sentence over
                               both is false half the time. */
                            : searchNewestFirst
                              ? t("jobsPage.orderNewest", "newest first, company-stated dates before undated")
                              : t("jobsPage.orderDiscovered2", "ordered by each employer's stated date — or, for a posting with no date, by when we first saw it")
                    /* WHOSE DATE, NAMED, IN EVERY ARM — and until this build the
                       two arms below were printed over rows ordered by OUR crawl
                       stamp. The no-query browse sent no `sort`, so the server
                       ordered by effective_posted = coalesce(posted_at,
                       first_seen): measured live 2026-09-26, 59 of 60 page-one
                       rows had no employer date at all, and the company-filtered
                       state served an undated row above four dated ones under
                       "company-stated dates before undated" — the exact inverse
                       of what it served, in nine languages. The body now asks for
                       the order these sentences describe (see `sort` in
                       fetchJobs), and src/test/newest-first-must-order-by-date
                       .test.tsx fails if any arm here is reachable from a body
                       that does not produce its order.

                       `orderNewestWoven` was RETIRED rather than edited: it said
                       "newest first" without saying whose date that is, which is
                       the whole distinction this defect turned on. A locale value
                       overrides an inline default, so the old key is deleted from
                       all nine locale files — otherwise nine translated copies of
                       the unqualified claim would go on rendering (the
                       agentPitchScope lesson). */
                    : discoveredView
                      ? (interleaveEmployers
                        ? t("jobsPage.orderDiscoveredWoven2", "ordered by each employer's stated date — or, for a posting with no date, by when we first saw it — spread across employers so one company can't fill the page")
                        : t("jobsPage.orderDiscovered2", "ordered by each employer's stated date — or, for a posting with no date, by when we first saw it"))
                      : interleaveEmployers
                        ? t("jobsPage.orderNewestWovenDated", "newest by the date each employer states, spread across employers so one company can't fill the page")
                        : t("jobsPage.orderNewest", "newest first, company-stated dates before undated")}
            </span>
            {/* TWO GROUPS, NOT ONE ORDERING — said out loud for the same reason
                the weave and the undated tail are.
                The includeUncategorised page is served as the chosen field's rows
                followed by the fieldless ones (pageWithInner's twoSubset branch
                returns `[...bucketA, ...bucketB]`, and splitPage walks A to its
                end before entering B), each half ordered by the requested key. So
                the claim above — "newest by the date each employer states" — holds
                inside a group and not across the seam, and the reader who scrolls
                past the boundary sees the dates start again. Printed from the
                server's own flag rather than from the checkbox, because the flag
                is what the page that answered actually did: the widening is
                DROPPED on a salary sort and named in ignoredFilters, and this
                sentence must not appear there. */}
            {data?.bucketedOrder && (
              <span className="text-[11px] text-muted-foreground">
                {t("jobsPage.orderBucketed", "Postings in the field you chose come first, then those whose employer named no field — the date order runs inside each group, not across both.")}
              </span>
            )}
            {/* WHERE THE UNDATED POSTINGS WENT, AND HOW TO GET TO THEM.
                Ordering by the employer's date with nulls last is the honest
                order, and on this board it puts ~5,000 undated postings behind
                ~741,000 dated ones: MEASURED 2026-09-26, the first undated row
                under sort=newest sits between offset 740,000 and 742,000 of
                746,300 — about 12,350 "Load more" presses at PAGE 60, which is
                exile, not ordering. So the placement is disclosed and the order
                that reaches those rows at page ONE is offered beside it (the
                same rows, the same board, a different key — measured the same
                day: page one of the discovery order was 59 of 60 undated).
                Printed only where it is true: the salary sort has its own
                caption, fit re-sorts in the browser, a text search takes the
                server's own newest path (which says "undated last" itself), and
                inside the discovery order undated rows are at the front. */}
            {!q.trim() && sortMode !== "salary" && !fitRanking && !discoveredView && (
              <span className="hidden sm:inline text-[11px] text-muted-foreground">
                {t("jobsPage.orderUndatedTail", "Postings whose employer states no date sort after every dated one.")}{" "}
                <button
                  type="button"
                  onClick={() => { setSortMode("discovered"); setSearchNewestFirst(false); }}
                  className="underline underline-offset-2 hover:text-foreground transition-colors"
                >
                  {t("jobsPage.orderUndatedShow2", "Mix them in by when we first saw them")}
                </button>
              </span>
            )}
            {salaryFloor > 0 && (
              <span className="text-[11px] text-muted-foreground">
                {t("jobsPage.salaryFloorNote", "Only postings whose stated pay converts to about ${{amount}}k+ a year (approximate US dollars, fixed rates unchanged since {{since}}) — most companies publish no figure we can compare, so this hides them.", { amount: salaryFloor / 1000, since: fxSince })}
              </span>
            )}
            {!q && !company && (
              <span className="basis-full"><SavedSearchPills /></span>
            )}
            {recentJobs.length > 0 && !detailJob && (
              <span className="flex items-center gap-2 basis-full mt-1 overflow-x-auto md:overflow-visible md:flex-wrap [mask-image:linear-gradient(to_right,black_92%,transparent)] md:[mask-image:none]">
                <span className="text-[11px] text-muted-foreground shrink-0">{t("jobsPage.jumpBackIn", "Jump back in:")}</span>
                {recentJobs.slice(0, 3).map((r) => (
                  <button key={r.id} type="button" onClick={() => void openRecent(r.id)}
                    className="text-xs px-3 py-1.5 rounded-full border border-border text-muted-foreground hover:text-foreground hover:border-primary/50 transition-colors max-w-[220px] truncate shrink-0">
                    {r.title} · {r.company}
                  </button>
                ))}
              </span>
            )}
            {/* U5: guided starting points — one-tap honest filter combos for the
                blank-page moment. Hidden once any filter is active. */}
            {/* A ZERO-INTENT ARRIVAL, derived rather than re-listed: any filter
                at all — including the six added since this line was written —
                means the visitor has expressed an intent and does not need the
                orientation panel. */}
            {recentAtArrival === 0 && !q && activeBoardFilterKeys(filterState).length === 0 && (
              <span className="hidden sm:inline-flex flex-wrap items-center gap-2 ml-1">
                <span className="text-[11px] text-muted-foreground">{t("jobsPage.tryLabel", "Try:")}</span>
                <button type="button" onClick={() => { setWorkMode("remote"); setRemoteOnly(false); setExperience("entry"); setCountry("US"); }}
                  className="text-xs px-3 py-1.5 rounded-full border border-dashed border-border text-muted-foreground hover:text-foreground hover:border-primary/50 transition-colors">
                  {t("jobsPage.presetRemoteEntry", "Remote · Entry-level · US")}
                </button>
                <button type="button" onClick={() => { setCategory("engineering"); setFreshness("7"); }}
                  className="text-xs px-3 py-1.5 rounded-full border border-dashed border-border text-muted-foreground hover:text-foreground hover:border-primary/50 transition-colors">
                  {t("jobsPage.presetEngWeek", "Engineering · This week")}
                </button>
                <button type="button" onClick={() => { setSalaryFloor(100000); setFreshness("7"); }}
                  className="text-xs px-3 py-1.5 rounded-full border border-dashed border-border text-muted-foreground hover:text-foreground hover:border-primary/50 transition-colors">
                  {t("jobsPage.presetSalary", "$100k+ · This week")}
                </button>
                <button type="button" onClick={() => { setCategory("healthcare"); setCountry("US"); }}
                  className="text-xs px-3 py-1.5 rounded-full border border-dashed border-border text-muted-foreground hover:text-foreground hover:border-primary/50 transition-colors">
                  {t("jobsPage.presetHealth", "Healthcare · US")}
                </button>
              </span>
            )}

            {/* AN EMPTY SAVED VIEW IS TWO DIFFERENT FACTS, and printing the
                wrong one is a lie about the user's own tracker. Nothing saved
                at all is a "here is how" moment; postings saved but none of
                them on this page is a page-scope limit, and it has to name the
                real number and offer the place that holds them all — otherwise
                a client-side filter silently reads as "your saved jobs are
                gone". */}
            {savedOnly && displayJobs.length === 0 && (
              <span className="text-[11px] text-muted-foreground">
                {savedIds.size === 0
                  ? t("jobsPage.savedViewEmptyNone", "You haven't saved any postings yet. Use the bookmark on a card — saved jobs show up here and in your application tracker.")
                  : (
                    <>
                      {t("jobsPage.savedViewEmptyPage", "None of your {{n}} saved postings are among the results loaded here — this narrows the page, not the whole board.", { n: savedIds.size })}{" "}
                      <Link to="/account#pipeline" className="link">
                        {t("jobsPage.savedViewOpenTracker", "Open your tracker")}
                      </Link>
                    </>
                  )}
              </span>
            )}
            {!savedOnly && (hideViewed || hideApplied) && displayJobs.length === 0 && (
              <span className="text-[11px] text-muted-foreground">
                {t("jobsPage.hideEmpty", "Every posting loaded here is one you have already opened or applied to. Load more results, or turn these off.")}
              </span>
            )}
            {/* ── WHAT THIS FILTER SET ASIDE, STATED, ALWAYS ────────────────
                A REFUSAL IS SAID, NEVER LEFT AS A GAP — the rule the zero-result
                and gate-refusal paths on this page already follow, applied to
                the control that was breaking it hardest.

                THE MEASUREMENT THAT PUT THIS HERE. Against the thirty largest
                employers by live role count (2026-09-09) the chip passed 13 and
                blocked 17, hiding 91,535 of 154,979 roles — 59% — and every
                blocked employer sat at fills_90d = 0 because their feed is
                bigger than one visit can read, not because they had stopped
                hiring. The list simply got shorter and said nothing. Now the
                count of what was held out, the reason, and the way back are on
                screen whenever the filter is on, not only when it empties the
                page.

                FOUR CAUSES, FOUR SENTENCES, and they are not interchangeable:
                the RPC failed (ours, and retryable); the read has not finished
                (ours, and about to resolve); we hold no reading for these
                employers (ours); nothing in the page's own rows clears the bar
                (a finding we can support).

                healthPending SUPPRESSES THE WHOLE FINDING HALF, not just the
                set-aside line. It used to gate only the middle sentence, so for
                the 7–16s the curve batch takes — measured, and every row is
                `unknown` for all of it — a shared /jobs?activelyHiring=1 URL
                rendered an empty board captioned "no employer here has a
                closure record that clears the bar", with the set-aside count
                and its way back suppressed at the same moment. That is "we have
                not read yet" published as "there are none": the defect this
                whole change exists to close, one indirection out from the
                predicate. An unfinished read is not an empty record, and the
                pending state now has a sentence of its own rather than
                borrowing the negative one. */}
            {/* THE BASIS, ON SCREEN WHENEVER THE LABEL IS ON. The desktop
                button's tooltip is hover-only and the mobile chip has none, so
                a reader who taps "Actively hiring" would otherwise see a
                narrowed list under a claim with nothing beside it saying what
                the claim is made of. This line is gated on the toggle alone —
                not on the read state, not on the set-aside pile — because the
                label is on screen under every one of those conditions. */}
            {activelyHiringOnly && (
              <span className="text-[11px] text-muted-foreground">
                {t("jobsPage.hiringBasis3", "“Actively hiring” here means either half: employers we have watched take at least {{min}} roles down in the last {{days}} days and leave them down, or a board that served at least {{minNet}} more roles — at least {{minRate}}% more — than {{gdays}} days earlier, counted from our own daily observation on days we read it in full. A takedown is not a hire, and a rise in roles served is roles opened net of roles that came down — one board, not a headcount.", { min: ACTIVELY_HIRING_MIN_CLOSED, days: ACTIVELY_HIRING_WINDOW_DAYS, minNet: GROWTH_MIN_NET_ADD, minRate: Math.round(GROWTH_MIN_RATE * 100), gdays: GROWTH_WINDOW_DAYS })}
              </span>
            )}
            {activelyHiringOnly && (healthFailed
              || (signalPending && jobs.length > 0)
              || (!signalPending && (growthFailed || hiringPartition.setAside.length > 0 || (jobs.length > 0 && hiringPartition.shown.length === 0)))) && (
              <span className="text-[11px] text-muted-foreground">
                {healthFailed ? (
                  t("jobsPage.activelyHiringUnavailable", "We could not read hiring-pace data just now, so this filter has nothing to match on — that is our side, not the market's. Turn it off to see all roles.")
                ) : signalPending ? (
                  /* Both reads are waited for here (signalPending is the
                     union), so the sentence names both: once the closure
                     batch has settled and only get_company_growth is in
                     flight, "still reading our closure record" would name
                     the wrong read. New key, retired the old one in nine. */
                  t("jobsPage.signalReading", "Still reading our closure record and posting rates for these employers. An unfinished read is not an empty one, so nothing on screen yet is a finding about anybody.")
                ) : (
                  <>
                    {/* A FAILED GROWTH READ IS OURS AND IS SAID FIRST. The
                        closure half still matches, so the page is not empty
                        by our doing; but every employer the growth half would
                        have admitted is in the set-aside pile below under
                        "not read yet", and this sentence says why. */}
                    {growthFailed && (
                      <>{t("jobsPage.growthUnavailable", "We could not read posting rates just now — that is our side, not the market's — so only the takedown half of this filter can match until it comes back.")}{" "}</>
                    )}
                    {hiringPartition.setAside.length > 0 && (
                      <>
                        {/* "AT LEAST {{c}}": setAsideEmployers is a DEDUPE on
                            token, and rows carrying no token are held out of the
                            list but cannot be attributed to an employer at all,
                            so the employer count is a floor and never an
                            equality — the same rule the relist counts follow.
                            THE CAUSE IS NOT ASSERTED for the closure half:
                            nothing the client holds can tell a windowed board
                            from a fully-read one that simply took nothing
                            down. FOR THE GROWTH HALF THE CAUSE IS THE RPC'S OWN
                            REASON, counted per family — the read, the series,
                            too new, too small, set aside by us, not yet read —
                            never a guess. Both buckets are counted here. */}
                        {t("jobsPage.hiringSetAside3", "Set aside: {{n}} openings at at least {{c}} employers we cannot answer for — at least one of the two halves is unread for each, and nothing we did read cleared the bar. {{noClosure}} we hold no closure record for: we have never watched a posting of theirs come off the board, which can be a board bigger than one visit can read, where no closure of theirs is observable to us at all, or an employer who simply took nothing down while we watched; we cannot tell those apart from here. {{growthUnread}} we could not read a posting rate for: {{reasons}}. All of it is a gap in our record, not evidence about their hiring. What “Actively hiring” measures is employers we have watched take at least {{min}} roles down in the last {{days}} days and leave them down, or a board that served at least {{minNet}} more roles — at least {{minRate}}% more — than {{gdays}} days earlier, counted from our own daily observation on days we read it in full. A takedown is not a hire, and more roles served is not a headcount.", {
                          n: fmtCount(hiringPartition.setAside.length),
                          c: fmtCount(hiringPartition.setAsideEmployers),
                          noClosure: fmtCount(hiringPartition.noClosureEmployers),
                          growthUnread: fmtCount(hiringPartition.growthUnreadEmployers),
                          min: ACTIVELY_HIRING_MIN_CLOSED,
                          days: ACTIVELY_HIRING_WINDOW_DAYS,
                          minNet: GROWTH_MIN_NET_ADD,
                          minRate: Math.round(GROWTH_MIN_RATE * 100),
                          gdays: GROWTH_WINDOW_DAYS,
                          reasons: ([
                            ["read", t("jobsPage.growthReasonRead", "{{c}} on boards we could only read part of, or failed to read, on some day of the window", { c: fmtCount(hiringPartition.growthReasons.read) })],
                            ["series", t("jobsPage.growthReasonSeries", "{{c}} with a gap in our own daily series", { c: fmtCount(hiringPartition.growthReasons.series) })],
                            ["tooNew", t("jobsPage.growthReasonTooNew", "{{c}} on boards we have tracked for fewer than {{minTenure}} days", { c: fmtCount(hiringPartition.growthReasons.tooNew), minTenure: GROWTH_MIN_TENURE_DAYS })],
                            ["tooSmall", t("jobsPage.growthReasonTooSmall", "{{c}} on boards serving fewer than {{minBaseline}} roles at the window's start", { c: fmtCount(hiringPartition.growthReasons.tooSmall), minBaseline: GROWTH_MIN_BASELINE_SERVED })],
                            ["replaced", t("jobsPage.growthReasonReplaced", "{{c}} on boards whose listings turned over entirely inside the window", { c: fmtCount(hiringPartition.growthReasons.replaced) })],
                            ["excluded", t("jobsPage.growthReasonExcluded", "{{c}} set aside by us", { c: fmtCount(hiringPartition.growthReasons.excluded) })],
                            ["unread", t("jobsPage.growthReasonUnread", "{{c}} not read yet", { c: fmtCount(hiringPartition.growthReasons.unread) })],
                          ] as const)
                            .filter(([fam]) => hiringPartition.growthReasons[fam] > 0)
                            .map(([, s]) => s)
                            .join("; ") || t("jobsPage.growthReasonNone", "none"),
                        })}{" "}
                        {/* THE TWO UNKNOWNS THAT ARE NOT "NO RECORD", counted
                            apart so the sentence above stays true: a record we
                            hold and the shared gate withholds, and a board name
                            two hiring systems share, for which no employer fact
                            is read at all. */}
                        {hiringPartition.withheldEmployers > 0 && (
                          <>{t("jobsPage.hiringSetAsideWithheld", "{{w}} we hold a closure record for and do not print: on their board our re-list detection is not working, or we have not watched it long enough for a takedown to have stayed down. That is a gap in our record, not a fact about the employer.", { w: fmtCount(hiringPartition.withheldEmployers) })}{" "}</>
                        )}
                        {hiringPartition.sharedEmployers > 0 && (
                          <>{t("jobsPage.hiringSetAsideShared", "{{s}} are board names two hiring systems carry: we read no employer fact for those, so neither half is read for them.", { s: fmtCount(hiringPartition.sharedEmployers) })}{" "}</>
                        )}
                        <button
                          type="button"
                          onClick={() => setActivelyHiringOnly(false)}
                          className="underline hover:text-foreground"
                        >
                          {t("jobsPage.takedownSetAsideShow", "Show them")}
                        </button>
                        {hiringPartition.shown.length === 0 ? " " : null}
                      </>
                    )}
                    {/* THE CLAIM IS ABOUT THIS FILTER, SO IT IS MEASURED ON
                        THIS FILTER. Read off hiringPartition.shown rather than
                        displayJobs, which is also narrowed by saved-only, hide-
                        viewed, hide-applied and the instant-search pass: an
                        empty page those emptied would have been captioned "no
                        employer here clears the bar", a sentence about
                        employers manufactured out of an unrelated toggle.

                        AND IT IS INSIDE THE !healthPending BRANCH, which is the
                        other half of the same rule: this sentence may only be
                        said about a read that finished. */}
                    {jobs.length > 0 && hiringPartition.shown.length === 0 && t("jobsPage.takedownEmpty", "No employer among the openings loaded here has a closure record that clears the bar. Turn this off to see all roles.")}
                  </>
                )}
              </span>
            )}
            {fitRanking && (
              <span className="text-[11px] text-muted-foreground">
                {t("jobsPage.fitRankingNote", "Ordered by keyword fit score against your scanned résumé — postings without stored descriptions show no score.")}
              </span>
            )}
            {/* A SCORING FAILURE IS RETRYABLE, AND SAYING SO IS THE DIFFERENCE
                BETWEEN A BLIP AND "THIS FEATURE DOES NOTHING". The fit call
                returns WORKER_RESOURCE_LIMIT under load; measured live, a batch
                that failed scored 60/60 on retry. Silence made a transient look
                permanent, so the person concluded the product was broken rather
                than pressing again. */}
            {fitRanking && fitLimited && (
              <span className="text-xs text-warning" data-fit-limited="">
                {fitLimited.limit !== null
                  ? (fitLimited.window === "24h"
                    ? t("boardUi.fitLimitedDay", "Daily fit-scoring allowance of {{limit}} reached; it resets 24 hours after the first scored call. Postings without a score here have not been scored yet.", { limit: fitLimited.limit })
                    : t("boardUi.fitLimitedHour", "Hourly fit-scoring allowance of {{limit}} reached; it resets an hour after the first scored call. Postings without a score here have not been scored yet.", { limit: fitLimited.limit }))
                  : (fitLimited.message ?? t("boardUi.fitLimitedPlain", "The fit-scoring allowance is used up for now. Postings without a score here have not been scored yet."))}
                {Date.now() >= fitLimited.until && (
                  <>
                    {" "}
                    <button
                      type="button"
                      onClick={() => { setFitLimited(null); setFitHeld({}); setFitFailedCount(0); setFitRetry((n) => n + 1); }}
                      className="underline hover:text-foreground"
                    >
                      {t("jobsPage.fitRetry", "Try again")}
                    </button>
                  </>
                )}
              </span>
            )}
            {fitRanking && fitFailedCount > 0 && !fitLimited && (
              <span className="text-[11px] text-warning">
                {t("jobsPage.fitFailedNote", "{{n}} postings could not be scored just now — this is usually temporary.", { n: fitFailedCount })}{" "}
                <button
                  type="button"
                  onClick={() => { setFitFailedCount(0); setFitRetry((n) => n + 1); }}
                  className="underline hover:text-foreground"
                >
                  {t("jobsPage.fitRetry", "Try again")}
                </button>
              </span>
            )}
          </div>

          {/* Mobile quick filters: the board's best weapons as one-tap chips —
              on desktop the sidebar owns these, so lg:hidden. Single scrollable
              row: wrapped, this block alone cost 96px of a 812px mobile fold. */}
          <div className="flex lg:hidden flex-nowrap gap-2 mb-1.5 overflow-x-auto pb-1 [mask-image:linear-gradient(to_right,black_92%,transparent)]">
            {([
              { key: "week", active: freshness === "7", label: t("jobsPage.chipWeek", "Posted this week"), toggle: () => setFreshness(freshness === "7" ? "" : "7") },
              { key: "remote", active: hasMode(workMode, "remote"), label: t("jobsPage.workMode.remote", "Remote"), toggle: () => { setWorkMode(toggleMode(workMode, "remote")); setRemoteOnly(false); } },
              { key: "hybrid", active: hasMode(workMode, "hybrid"), label: t("jobsPage.workMode.hybrid", "Hybrid"), toggle: () => { setWorkMode(toggleMode(workMode, "hybrid")); setRemoteOnly(false); } },
              { key: "pay", active: salaryFloor >= 100000, label: t("jobsPage.chip100k", "$100k+"), toggle: () => setSalaryFloor(salaryFloor >= 100000 ? 0 : 100000) },
              { key: "hiring", active: activelyHiringOnly, label: t("jobsPage.chipHiring2", "Actively hiring"), toggle: () => setActivelyHiringOnly(!activelyHiringOnly) },
              // Density lives here below lg (its standalone button is desktop-
              // only) so the controls row above stops wrapping on phones.
              { key: "density", active: density === "compact", label: density === "compact" ? t("jobsPage.densityComfortable", "Comfortable view") : t("jobsPage.densityCompact", "Compact view"), toggle: toggleDensity },
            ] as const).map((c) => (
              <button
                key={c.key}
                onClick={c.toggle}
                className={`shrink-0 whitespace-nowrap px-3 py-1.5 rounded-full border text-[13px] font-medium transition-colors ${
                  c.active ? "bg-primary text-primary-foreground border-primary" : "bg-background text-muted-foreground border-border hover:border-primary/50"
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          </>
          )}

          {/* Adaptive landing: a zero-intent first visit gets orientation, not a
              560k-row newest-first firehose. Every path out of this block IS an
              intent signal, so it never shows twice. */}
          {showOrientation && !landerCompany && !q && !category && !fitRanking && (
            <div className="hidden sm:block rounded-2xl border border-border bg-card p-5 mb-4">
              <div className="flex items-center gap-2 mb-1">
                <Compass className="w-5 h-5 text-primary shrink-0" />
                <h2 className="text-base font-bold text-foreground">
                  {/* NO COUNT RATHER THAN A STALE ONE. The fallback was a
                      hardcoded "500,000+", which is a claim frozen at the
                      moment it was typed and drifts silently in whichever
                      direction the board moves. When the read fails the
                      question still works without a number in front of it. */}
                  {data?.totalAllCompanies
                    ? t("jobsPage.orientTitle", "{{total}} live openings — where do you want to start?", {
                        total: fmtCount(data.totalAllCompanies),
                      })
                    : t("jobsPage.orientTitlePlain", "Live openings — where do you want to start?")}
                </h2>
              </div>
              <p className="text-[13px] text-muted-foreground mb-3">
                {t("jobsPage.orientSub", "Pick a field, drop your résumé below for personal ranking, or just browse the newest.")}
              </p>
              {/* min-h holds one row of field pills (34px) open before the
                  counts arrive, so the box does not grow under the reader at
                  ~2.3s (it pushed the list down: CLS 0.06 of /jobs's 0.106). */}
              <div className="flex flex-wrap gap-2 mb-3 min-h-[34px]">
                {Object.entries(exactCats ?? {})
                  .filter(([c]) => c !== "other")
                  .sort(([, a], [, b]) => (b as number) - (a as number))
                  .slice(0, 8)
                  .map(([c, n]) => (
                    <button
                      key={c}
                      onClick={() => { setCategory(c); dismissOrientation(); }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-border bg-background text-sm text-foreground hover:border-primary/50 transition-colors"
                    >
                      {t(`jobsPage.categories.${c}`, c)}
                      <span className="text-[11px] text-muted-foreground">{fmtFacet(n as number)}</span>
                    </button>
                  ))}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button onClick={dismissOrientation} className="text-sm font-semibold text-primary hover:underline">
                  {t("jobsPage.orientBrowse", "Browse newest openings →")}
                </button>
                <Link to="/explore" className="text-sm text-muted-foreground hover:text-foreground hover:underline">
                  {/* orientExplore2: the old key's nine locale VALUES all advertised "how
                      long its roles last", which /explore no longer publishes, and the
                      locale value is what rendered -- the inline default here had already
                      drifted away from it. New key, new sentence, and the default below
                      says the same thing as the values so the two cannot drift again. */}
                  {t("jobsPage.orientExplore2", "Or start from a field — every field on the board, with an exact live count and the roles inside it")}
                </Link>
              </div>
            </div>
          )}

          {/* The one thing no other board offers on arrival: match scores on
              every opening — now one gesture away. Drop a résumé HERE (parsed by
              the same server parsers as the scanner) and the board re-ranks
              itself instantly; the full scan stays one link away. Shown only to
              visitors we KNOW have no résumé yet. */}
          {/* (Round 5: the strip moved into the results, after the first three
              postings, at every width; see mobileDropAt below.) */}
          {/* Postings saved here while signed out: asked, never imported silently (review M2). */}
          {session && (
            <DeviceSavesPrompt
              className="mb-3"
              onMoved={(ids) => setSavedIds((prev) => { const n = new Set(prev); ids.forEach((id) => n.add(id)); return n; })}
            />
          )}

          {/* Split-pane on lg+: list column left, detail column right. */}
          <div className={`lg:grid ${onCompanyPage && !detailJob ? "lg:grid-cols-[minmax(0,1fr)_380px]" : "lg:grid-cols-[minmax(0,46%)_minmax(0,54%)]"} lg:gap-6 lg:items-start`}>
          <div className="min-w-0">
          {/* THE COMPANY VARIANT OF THE FILTER ROW (src/components/jobs/FilterBar.tsx):
              the page's own company is its scope, never a removable filter. */}
          {onCompanyPage && landerModel && landerModel.variant !== "zero" && (
            <FilterBar
              variant="company"
              className="mb-3"
              value={{ q, location, workMode, employmentType, freshness, category, experience, statedPayOnly, vendor, country, hideAgencies, companyTokens }}
              onChange={applyFilterPatch}
              options={filterBarOptions}
              company={landerModel.variant === "collision" || landerModel.variant === "usajobs" || landerModel.name.name
                ? { name: landerModel.name.name, generic: landerModel.name.generic, openRoles: landerModel.openRoles, kind: landerModel.variant === "collision" ? "collision" : landerModel.variant === "usajobs" ? "usajobs" : "employer", token: landerCompany ?? undefined }
                : undefined}
              /* At every width (S13-119): a phone had no order control while a
                 shared ?sort=salary link still applied the pay order. */
              sort={{ value: shownSortControl, options: sortOptions, onChange: applySort }}
            />
          )}
          {/* WHY THIS SITS ABOVE THE RESULTS/EMPTY SPLIT, NOT INSIDE IT.

              Every one of these used to live in the results branch of
              `jobs.length === 0 ? (zero state) : (results)`, so a search that
              returned NOTHING explained nothing — which is precisely the moment
              a searcher needs them. Verified: q + salaryFloor=300000 with zero
              rows rendered no coverage line at all. "Pay is stated on 13% of
              postings" is advice on an empty page and trivia on a full one, and
              it was showing only on the full one. */}
          {/* ONE PERSISTENT LIVE REGION, MOUNTED WHETHER OR NOT IT HAS ANYTHING TO SAY.

              Each of these lines used to carry its own role="status", which is a
              live region that only exists while the message does. A region
              mounted at the same moment as its content is generally not
              announced at all — assistive tech watches regions that were
              already present for CHANGES. So the honesty work was, to a screen
              reader, silent: the coverage line, the rewritten query, the
              dropped filter, none of them spoke.

              The wrapper is always in the tree and the messages appear inside
              it, which is the shape that actually announces. Nested regions are
              removed with the same change — a region inside a region announces
              twice. */}
          <div aria-live="polite" aria-atomic="false">
            {!loading && !error && (
              <>
                  {/* The server names any filter it could not honour. Until now nothing
                      read the field: the fence was satisfied in the payload and broken
                      on screen — an active filter chip, results that ignore it, and no
                      word to the user. A filter that did nothing has to SAY so where
                      the results are, not only in the JSON. */}
                  {data?.relatedUnavailable === true && (
                    <p className="text-xs text-muted-foreground mt-1" data-related-unavailable>
                      {t("jobsPage.relatedUnavailable", "Postings that mention your search only in their description could not be searched just now, so they are not counted or listed here. Try again in a moment.")}
                    </p>
                  )}
                  {Array.isArray(data?.droppedTerms) && data.droppedTerms.length > 0 && (
                    <p className="text-xs text-muted-foreground mt-1">
                      {t("jobsPage.droppedTerms", "Searched titles for the rest — ignored {{words}}, which don't appear in job titles.", {
                        words: data.droppedTerms.map((w) => `"${w}"`).join(", "),
                      })}
                    </p>
                  )}
                  {/* TWO KINDS OF DROP, AND ONE SENTENCE CANNOT COVER BOTH.
                      Most ignored filters NARROW: "those results are unfiltered
                      by it" is then true and useful. But includeUncategorised
                      WIDENS — it asks to ADD unsorted postings — and it is dropped
                      when sorting by pay. Measured live: {includeUncategorised:
                      true, category:"design", sort:"salary"} returns
                      ignoredFilters:["includeUncategorised"], and the old copy
                      rendered "We couldn't apply includeUncategorised — those
                      results are unfiltered by it": a raw camelCase identifier,
                      and the precise opposite of what happened. That page is MORE
                      filtered than asked, not less. */}
                  {(() => {
                    const ig = Array.isArray(data?.ignoredFilters) ? data.ignoredFilters : [];
                    if (!ig.length) return null;
                    // Mirrors WIDENING_FILTERS in job-board/filters.ts (not
                    // imported: that module would pull the catalogue into
                    // this bundle). includeUnstatedPay is dropped and named
                    // when "States pay" is also sent — the unstated postings
                    // it asked to ADD are exactly what that box excludes.
                    const WIDENING = new Set(["includeUncategorised", "includeUnstatedPay"]);
                    const narrowed = ig.filter((f) => !WIDENING.has(f));
                    const widened = ig.filter((f) => WIDENING.has(f));
                    const name = (f: string) => t(`jobsPage.filterName.${f}`, f);
                    return (
                      <>
                        {narrowed.length > 0 && (
                          <p className="text-xs text-warning mb-2">
                            {t("jobsPage.ignoredFilters", "We couldn't apply {{filters}} — those results are unfiltered by it. Everything else you selected did apply.", { filters: narrowed.map(name).join(", ") })}
                          </p>
                        )}
                        {widened.length > 0 && (
                          <p className="text-xs text-warning mb-2">
                            {t("jobsPage.ignoredWidening", "We couldn't add {{filters}} to this page, so those postings are left out here.", { filters: widened.map(name).join(", ") })}
                          </p>
                        )}
                      </>
                    );
                  })()}
                  {/* WHAT A FILTER CAN EVEN SEE.
                      The single most useful thing on this page and it shipped mute.
                      A pay filter searches the 13% of postings that state pay; the
                      other 87% are not "jobs that pay less", they are jobs that did
                      not say. Without this line a thin result set reads as a verdict
                      on the market instead of on the data. */}
                  {(() => {
                    const fc = data?.filterCoverage;
                    if (!fc) return null;
                    // NO BASIS DATE, NO PERCENTAGE — project_stat_provenance's
                    // rule, applied to the one surface that was breaking it.
                    // These fractions are a snapshot of the board at one moment
                    // (MEASURED 2026-09-26: the same five probes read 0.235 /
                    // 0.232 / 0.452 / 0.928 and, two hours later, 0.239 / 0.233 /
                    // 0.457 / 0.933 — identical across a one-filter and a
                    // five-filter body both times, which is the whole shape of the
                    // defect in one observation). The server stamps the block with
                    // the pass that counted it and WITHHOLDS the stamp on the one
                    // path that can still substitute a 2026-08-25 pinned constant,
                    // so an absent stamp means "this reply cannot date these
                    // numbers" — and the honest answer to that is the same one a
                    // cold cache already gets: silence. An older deployed bundle
                    // degrades here too, to no figure rather than an undated one.
                    const covAt = data?.filterCoverageAt;
                    if (!covAt) return null;
                    // The stamp names a refresh PASS, not a day: the two probes
                    // above were two hours apart and disagreed, so the time is part
                    // of the basis. Formatted in the reader's language for the same
                    // reason the FX vintage is — an ISO string is a machine's date.
                    const coverageAsOf = (() => {
                      const d = new Date(covAt);
                      if (Number.isNaN(d.getTime())) return covAt;
                      try { return d.toLocaleString(i18n.language, { dateStyle: "medium", timeStyle: "short" }); }
                      catch { return covAt; }
                    })();
                    // EVERY FIGURE HERE IS THE WHOLE BOARD'S, so a clause may
                    // only print while the whole board is what the reader is
                    // looking at through that filter — see coverageStillBoardWide
                    // above for the live measurements that forced this and for
                    // why a scoped share is not computed instead. The scope is
                    // the body THIS reply answered, not the live filter state.
                    const narrowing = coverageScopeRef.current;
                    const parts: string[] = [];
                    // Set by any clause whose figure had to be withheld, so the
                    // reader is told the percentage is missing rather than left
                    // with a sentence that quietly lost a field.
                    let withheld = false;
                    const cov = (family: CoverageFamily, clause: string) => {
                      if (coverageStillBoardWide(narrowing, family)) parts.push(clause);
                      else withheld = true;
                    };
                    if (typeof fc.salaryFloor === "number") cov("pay", t("jobsPage.coveragePay", "pay on {{pct}}%", { pct: Math.round(fc.salaryFloor * 100) }));
                    if (typeof fc.workMode === "number") cov("workMode", t("jobsPage.coverageWorkMode", "work mode on {{pct}}%", { pct: Math.round(fc.workMode * 100) }));
                    if (typeof fc.experience === "number") cov("experience", t("jobsPage.coverageExperience", "experience level on {{pct}}%", { pct: Math.round(fc.experience * 100) }));
                    // Country was the only one of the four filters with no
                    // caveat, while being the thinnest on some vendors.
                    if (typeof fc.country === "number") cov("country", t("jobsPage.coverageCountry", "a country on {{pct}}%", { pct: Math.round(fc.country * 100) }));
                    // THE FIVE NEW PARTLY-POPULATED FILTERS, on the same line
                    // and by the same rule: a filter over a column employers
                    // often leave blank must publish what it can even see, or a
                    // thin page reads as a verdict on the market instead of on
                    // the data. `vendor` follows them, and the note beside it
                    // says why a 100% figure is still worth printing.
                    if (typeof fc.salaryCeiling === "number") cov("pay", t("jobsPage.coverageCeiling", "a pay figure to cap on {{pct}}%", { pct: Math.round(fc.salaryCeiling * 100) }));
                    // THE CLAUSE FOLLOWS THE PREDICATE, AND THE PREDICATE MOVED.
                    // This fraction used to be our annualisation coverage under a
                    // line framed "Employers state …", which charged employers
                    // for postings whose printed rate WE declined to annualise —
                    // so the clause was reworded to name whose limit it was. On
                    // 2026-09-27 the filter itself moved to the employer's
                    // verbatim pay field and the server now sends that column's
                    // share here (28.3% against the annualised 23.7%, both read
                    // live), which makes the fraction genuinely a statement about
                    // what employers published — so the clause says that, plainly,
                    // and no longer describes a narrower population than the count
                    // printed above it.
                    if (typeof fc.hasStatedPay === "number") cov("pay", t("jobsPage.coverageStatedPay", "a pay figure of some kind on {{pct}}%", { pct: Math.round(fc.hasStatedPay * 100) }));
                    if (typeof fc.payBasis === "number") cov("pay", t("jobsPage.coveragePayBasis", "hourly or salaried on {{pct}}%", { pct: Math.round(fc.payBasis * 100) }));
                    if (typeof fc.maxYears === "number") cov("maxYears", t("jobsPage.coverageMaxYears", "years of experience on {{pct}}%", { pct: Math.round(fc.maxYears * 100) }));
                    if (typeof fc.department === "number") cov("department", t("jobsPage.coverageDepartment", "a department on {{pct}}%", { pct: Math.round(fc.department * 100) }));
                    // Emitted by the server since the employment-type filter
                    // shipped, read by nothing until now — the disclosure-
                    // nobody-renders defect, one key later.
                    if (typeof fc.employmentType === "number") cov("employmentType", t("jobsPage.coverageEmploymentType", "employment type on {{pct}}%", { pct: Math.round(fc.employmentType * 100) }));
                    // 100%, and rendered anyway. The server emits it, and the
                    // honest answer to "how much of the board can this filter
                    // see" is sometimes "all of it" — leaving it out would make
                    // the line's silence about vendor indistinguishable from the
                    // silence about a filter nobody switched on.
                    //
                    // AND IT IS GATED LIKE EVERY OTHER CLAUSE, although 100% is
                    // the one figure that survives any narrowing (a subset of a
                    // population where every row states a value has every row
                    // stating it). Exempting it would put a rule in this block
                    // that reads the VALUE rather than the scope, and the next
                    // field to touch 100% for a pass would inherit the
                    // exemption silently. A clause nobody can act on is not
                    // worth that.
                    if (typeof fc.vendor === "number") cov("vendor", t("jobsPage.coverageVendor", "which system they post on for {{pct}}%", { pct: Math.round(fc.vendor * 100) }));
                    if (!parts.length && !withheld) return null;
                    return (
                      <>
                        {parts.length > 0 && (
                          <p className="text-xs text-muted-foreground mb-2" data-coverage-scope="board">
                            {/* THE SCOPE AND THE DATE ARE BOTH PLACEHOLDERS, and
                                `jobsPage.filterCoverage` is RETIRED rather than
                                edited: a sentence that gains a basis date is a
                                different claim, and a locale VALUE overrides an
                                inline default, so editing the English string alone
                                would have left eight translated copies of the
                                undated sentence rendering. The same build that
                                interpolated SALARY_FX_PINNED_SINCE into five pay
                                strings — for exactly this reason — left these
                                percentages with no vintage at all, while the
                                docblock above recorded them moving with the
                                refresh pass. */}
                            {t("jobsPage.filterCoverageDated", "Across {{scope}}, as counted on {{asOf}}, employers state {{fields}}. A filter can only find what an employer published: roles that don't say are hidden by it, not absent.", {
                              asOf: coverageAsOf,
                              // THE SCOPE IS A PLACEHOLDER, NOT PROSE A
                              // TRANSLATOR TYPES. A locale value beats this
                              // inline default, so the qualifier has to be
                              // something a translation cannot drop without
                              // dropping a placeholder — the same move
                              // {{since}} makes on the salary notes. Nine
                              // sentences that each forgot to say "board-wide"
                              // is exactly how this defect would come back in
                              // eight languages while English reads correctly.
                              scope: t("jobsPage.coverageScopeBoard", "the whole board, not just this filtered page"),
                              fields: parts.join(", "),
                            })}
                          </p>
                        )}
                        {withheld && (
                          <p className="text-xs text-muted-foreground mb-2" data-coverage-scope="withheld">
                            {/* THE "HIDDEN BY IT" CLAUSE IS A CLAIM ABOUT THIS
                                PAGE, so it goes where this page's own probe
                                measured nothing hidden. MEASURED live
                                2026-09-26: vendor=pinpoint returns 3,554 rows
                                and the same body with every work mode set
                                returns 3,554 — the filter hides zero rows, and
                                the sentence went on saying some were hidden.
                                Vacuously true is still copy describing
                                behaviour the code does not have. `null` (no
                                exact measurement) keeps the general wording;
                                only a measured zero drops the clause. */}
                            {hiddenMeasured === 0
                              ? t("jobsPage.coverageNarrowedNoneHidden", "The percentages we publish are counted across the whole board, and this page is narrower than that, so none is shown here. On this page the filter is hiding nothing: every posting it could reach says.")
                              : t("jobsPage.coverageNarrowed", "A filter can only find what an employer published: roles that don't say are hidden by it, not absent. The percentages we publish are counted across the whole board, and this page is narrower than that, so none is shown here.")}
                          </p>
                        )}
                      </>
                    );
                  })()}
                  {/* THE GAP BETWEEN THE CHECKBOX AND THE THREE CONTROLS THAT
                      RANK, COUNTED ON THIS PAGE.

                      "States pay" admits every posting whose employer wrote a
                      figure in the pay field. The pay floor, the pay ceiling and
                      the pay order compare a yearly amount in approximate
                      dollars, which only exists where we were willing to
                      annualise — so the checkbox is now a strict superset of the
                      three, and 33,240 postings board-wide sit in the gap
                      (207,108 with pay text against 173,868 with an annual
                      figure, one scan, 2026-09-27T02:07:00Z).

                      NOT GATED BY coverageStillBoardWide, and that is the point.
                      Every percentage above it is board-wide and therefore
                      withheld the moment the reader narrows the page — the
                      blocker that sentence exists under. This number is counted
                      from the rows the server actually served, so it is true of
                      the page in front of the reader no matter how narrow it is,
                      and it is the one figure that can be printed there.

                      "AT LEAST" IS IN THE COPY BECAUSE THE COUNT CANNOT SEE ALL
                      OF ITS OWN POPULATION: a figure we annualised but could not
                      convert to dollars is also uncomparable and carries no
                      marker the served row exposes. Board-wide that miss is 42
                      rows (173,868 annualised against 173,826 convertible, same
                      scan), so the floor is a tight one — but a count that
                      cannot see part of what it describes is published as a
                      floor, never as a total. */}
                  {(() => {
                    const g = data?.payTextWithoutAnnual;
                    if (!g || typeof g.rows !== "number" || g.rows <= 0) return null;
                    // THE SENTENCE IS ABOUT THREE CONTROLS, SO IT PRINTS ONLY
                    // WHERE ONE OF THEM IS IN USE. Gated here as well as on the
                    // server, and not because the server cannot be trusted: a
                    // deployed bundle older than 2026-09-27 emits this field
                    // whenever any served row printed a rate we had not
                    // annualised, which on an ordinary browse is most pages
                    // (measured live 2026-09-27T03:29:49Z-03:30:23Z: 10 of 20
                    // default-shape pages from offset 0 to 494,000 carried at
                    // least one such row, 24 rows of 1,176 served). Reading that
                    // field's presence as permission to print would tell a reader
                    // who has touched no pay control that three controls they
                    // never used cannot compare part of the page — the same
                    // objection this file raises against printing a zero, and
                    // against a board-wide percentage under a narrowed count.
                    if (!(statedPayOnly || salaryFloor > 0 || salaryCeiling > 0 || sortMode === "salary")) return null;
                    return (
                      <p className="text-xs text-muted-foreground mb-2" data-pay-gap="page">
                        {t("jobsPage.payNotComparable", "{{rows}} of the {{of}} listings shown here print a rate we have not turned into a yearly figure — at least that many cannot be compared by the pay floor, the pay ceiling or the pay order.", { rows: g.rows, of: g.of })}
                      </p>
                    );
                  })()}
                  {/* We rewrote their query. Say so. */}
                  {!noIntent && Array.isArray(data?.intentFilters) && data.intentFilters.length > 0 && (
                    <p className="text-xs text-muted-foreground mb-2">
                      {t("jobsPage.intentFilters", "Read {{phrases}} as a filter and applied it, rather than searching for those words.", {
                        phrases: data.intentFilters.map((p) => `“${p}”`).join(", "),
                      })}{" "}
                      {/* The undo the disclosure promised: the same query again,
                          every word searched as text (noIntent). */}
                      <button
                        type="button"
                        className="underline underline-offset-2 hover:text-foreground"
                        onClick={() => setIntentUndone({ q: q.trim(), phrases: data.intentFilters! })}
                      >
                        {t("jobsPage.intentUndo", "Search those words as text instead")}
                      </button>
                    </p>
                  )}
                  {noIntent && intentUndone && (
                    <p className="text-xs text-muted-foreground mb-2">
                      {t("jobsPage.intentUndone", "Searched for {{phrases}} as words, not as a filter.", {
                        phrases: intentUndone.phrases.map((p) => `“${p}”`).join(", "),
                      })}{" "}
                      <button
                        type="button"
                        className="underline underline-offset-2 hover:text-foreground"
                        onClick={() => setIntentUndone(null)}
                      >
                        {t("jobsPage.intentRedo", "Apply them as filters again")}
                      </button>
                    </p>
                  )}
                  {/* And when we removed results on their behalf. "engineer not
                      manager" used to return managers — the words were dropped
                      and the rest re-read as a conjunction, giving the opposite
                      of what was asked. */}
                  {Array.isArray(data?.excludedTerms) && data.excludedTerms.length > 0 && (
                    <p className="text-xs text-muted-foreground mb-2">
                      {t("jobsPage.excludedTerms", "Hiding results that mention {{terms}}. Remove the “not” or the “-” to see them.", {
                        terms: data.excludedTerms.map((p) => `“${p}”`).join(", "),
                      })}
                    </p>
                  )}
                  {/* A pay-sorted page is a filtered page. It never said so. */}
                  {data?.salaryStatedOnly && (
                    <p className="text-xs text-muted-foreground mb-2">
                      {t("jobsPage.salaryStatedOnly", "Sorted by pay, so only roles that state a salary appear here.")}
                    </p>
                  )}
                  {data?.locationExpandedFrom && Array.isArray(data?.locationSearched) && searchedAsPlaces(data.locationExpandedFrom, data.locationSearched).length > 0 && (
                    <p className="text-xs text-muted-foreground mb-2">
                      {t("jobsPage.locationExpanded", "Searched {{from}} as {{places}}.", {
                        from: `“${data.locationExpandedFrom}”`,
                        // A name with its own comma ("Columbus, Ohio") needs another mark between names.
                        places: ((names) => names.join(names.some((n) => n.includes(",")) ? "; " : ", "))(searchedAsPlaces(data.locationExpandedFrom, data.locationSearched)),
                      })}
                    </p>
                  )}
                  {typeof data?.salaryFromQuery === "number" && (
                    <p className="text-xs text-muted-foreground mb-2">
                      {t("jobsPage.salaryFromQuery", "Read {{amount}} in your search as a minimum pay filter.", {
                        amount: fmtCount(data.salaryFromQuery),
                      })}
                    </p>
                  )}
                  {typeof data?.maxAgeClampedTo === "number" && (
                    <p className="text-xs text-muted-foreground mb-2">
                      {t("jobsPage.maxAgeClamped", "The board keeps {{days}} days of postings, so that is the window searched.", {
                        days: data.maxAgeClampedTo,
                      })}
                    </p>
                  )}
                  {data?.postedAfterUsesStatedDate && (
                    <p className="text-xs text-muted-foreground mb-2">
                      {t("jobsPage.postedAfterStatedDate", "Counted from the date each employer stated, not from when we found the posting.")}
                    </p>
                  )}
                  {data?.agenciesExcluded && (
                    <p className="text-xs text-muted-foreground mb-2">
                      {t("jobsPage.agenciesExcluded", "Staffing-agency postings are hidden by your filter — the totals count only direct employers.")}
                    </p>
                  )}
                  {data?.companyMatched && (
                    <p className="text-xs text-muted-foreground mb-2">
                      {t("jobsPage.companyMatched", "Matched an employer name — showing roles at {{company}}.", { company: data.companyMatched })}
                    </p>
                  )}
                  {data?.exactWordMatch && (
                    <p className="text-xs text-muted-foreground mb-2">
                      {t("jobsPage.exactWordMatch", "Showing exact whole-word matches for “{{q}}”.", { q: data.exactWordMatch })}
                    </p>
                  )}
                  {data?.locationSplit && (
                    <p className="text-xs text-muted-foreground mb-2">
                      {t("jobsPage.locationSplit", "Read “{{place}}” as a location — showing “{{q}}” jobs in {{place}}.", {
                        q: data.locationSplit.q, place: data.locationSplit.location,
                      })}{" "}
                      {/* Make the guess undoable AND committable. Clicking moves
                          the place into the real location filter, so paging,
                          counts and every later refinement run on the honest
                          query instead of re-deriving the split each time. */}
                      <button
                        type="button"
                        className="underline underline-offset-2 hover:text-foreground"
                        onClick={() => { setQ(data.locationSplit!.q); setLocation(data.locationSplit!.location); }}
                      >
                        {t("jobsPage.locationSplitApply", "Set it as the location filter")}
                      </button>
                    </p>
                  )}
                  {data?.didYouMean && (
                    <p className="text-xs text-muted-foreground mb-2">
                      <button
                        type="button"
                        className="underline underline-offset-2 hover:text-foreground"
                        onClick={() => setQ(data.didYouMean!)}
                      >
                        {t("jobsPage.didYouMean", "Did you mean “{{q}}”?", { q: data.didYouMean })}
                      </button>
                    </p>
                  )}
              </>
            )}
          </div>
          {/* Results */}
          {/* A refusal that lands while rows are on screen (a later page, a
              panel, a probe): the rows stay, and this says why nothing new
              will load until the reset. The error branch below carries its
              own notice when the first page itself was refused. */}
          {budgetRefusal && !(error && errorKind === "budget") && (
            <>
              <BoardBudgetNotice refusal={budgetRefusal} variant="banner" />
              {boardPassRetry}
            </>
          )}
          {/* Dead deep link. Say what it was (when we know) and offer live
              siblings — a visible answer where there used to be silence.
              ABOVE the loading/error/zero/list switch: inside the list branch
              a dead link under filters that match nothing set noindex and the
              title while the visitor saw only the generic zero-state.
              Three kinds, three claims: closed (we watched it go), agedOut
              (OUR cap, not the employer's) and unlisted (gone from THIS board
              with no closure recorded). "Filled or taken down" is a claim
              about the employer; for the other two it
              is a claim we have no evidence for. */}
          {deadLink && (
            <div className="flex items-start gap-2.5 rounded-xl border border-warning/40 bg-warning/5 px-3.5 py-2.5 mb-4" data-dead-link={deadLink.kind}>
              <Info className="w-4 h-4 text-warning shrink-0 mt-0.5" />
              <div className="text-[13px] min-w-0">
                {deadLink.kind === "agedOut" ? (
                  <>
                    <p className="text-foreground">
                      {deadLink.title
                        ? t("jobsPage.agedLinkKnown", "“{{title}}”{{at}} is no longer listed here — it aged out of this board's freshness window.", { title: deadLink.title, at: deadLink.company ? ` ${t("jobsPage.deadLinkAt", "at")} ${deadLink.company}` : "" })
                        : t("jobsPage.agedLinkUnknown", "The posting in that link aged out of this board's freshness window, so it is no longer listed here.")}
                    </p>
                    {/* Each fact on its own gate, because each has its own
                        basis. The cap comes from the server; the age is the
                        COMPANY'S stated date and is absent when it stated none. */}
                    <p className="text-muted-foreground mt-0.5">
                      {daysAgo(deadLink.postedAt) !== null
                        ? t("jobsPage.agedLinkPosted", "The company dated it {{days}} days ago on its own feed.", { days: daysAgo(deadLink.postedAt) })
                        : t("jobsPage.agedLinkUndated", "This employer states no posting date, so the window ran from when we first saw it — our discovery date, not theirs.")}
                      {typeof deadLink.capDays === "number" && (
                        <> {t("jobsPage.agedLinkCap", "We only carry postings for {{cap}} days.", { cap: deadLink.capDays })}</>
                      )}{" "}
                      {t("jobsPage.agedLinkStillOpen", "Aging out is our rule, not the employer's — it may still be open on their own site.")}
                    </p>
                  </>
                ) : deadLink.kind === "unlisted" ? (
                  <>
                    <p className="text-foreground">
                      {t("jobsPage.unlistedLink", "The posting in that link is no longer listed on this board. That says nothing about the employer — it may still be open on their own site.")}
                    </p>
                    {deadLink.description && (
                      <details className="mt-1">
                        <summary className="cursor-pointer text-[13px] font-semibold text-primary">
                          {t("jobsPage.unlistedLinkDesc", "Read the last description we held")}
                        </summary>
                        <div className="mt-1 text-muted-foreground whitespace-pre-line leading-6 max-w-[72ch]">
                          {decodeEntities(deadLink.description).slice(0, 4000)}
                        </div>
                      </details>
                    )}
                  </>
                ) : (
                  <p className="text-foreground">
                    {deadLink.title
                      ? t("jobsPage.deadLinkKnown", "“{{title}}”{{at}} is no longer listed — the employer took it down or it closed.", { title: deadLink.title, at: deadLink.company ? ` ${t("jobsPage.deadLinkAt", "at")} ${deadLink.company}` : "" })
                      : t("jobsPage.deadLinkUnknown", "The posting in that link is no longer listed — the employer took it down or it closed.")}
                  </p>
                )}
                <div className="mt-1 flex flex-wrap gap-3">
                  {deadLink.kind !== "unlisted" && deadLink.title && (
                    <button
                      type="button"
                      className="text-[13px] font-semibold text-primary hover:underline"
                      onClick={() => { setQ(deadLink.title ?? ""); setDeadLink(null); dropJobParam(); }}
                    >
                      {t("jobsPage.deadLinkSearch", "Find similar live roles")}
                    </button>
                  )}
                  <button type="button" className="text-[13px] text-muted-foreground hover:underline" onClick={() => { setDeadLink(null); dropJobParam(); }}>
                    {t("jobsPage.deadLinkDismiss", "Dismiss")}
                  </button>
                </div>
              </div>
            </div>
          )}
          {/* A ?job= link whose READ failed: no claim about the posting, no
              noindex — a retry, where there used to be nothing at all. */}
          {deepLinkFailed && !deadLink && (
            <div className="flex items-start gap-2.5 rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 mb-4" data-deep-link-failed="">
              <Info className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
              <div className="text-[13px] min-w-0">
                <p className="text-foreground">{t("jobsPage.deepLinkFailed", "We couldn't load the posting in that link just now.")}</p>
                <div className="mt-1 flex flex-wrap gap-3">
                  <button type="button" className="text-[13px] font-semibold text-primary hover:underline" disabled={deepLinkRetrying} onClick={() => void retryDeepLink(deepLinkFailed)}>
                    {t("jobsPage.retry", "Try again")}
                  </button>
                  <button type="button" className="text-[13px] text-muted-foreground hover:underline" onClick={() => { setDeepLinkFailed(null); dropJobParam(); }}>
                    {t("jobsPage.deadLinkDismiss", "Dismiss")}
                  </button>
                </div>
              </div>
            </div>
          )}
          {/* An empty result has no fourth posting to carry the résumé strip
              (round 5 put it in the results), so it stands above the empty
              state (or a failed list) instead: a visitor with no matches can still drop a résumé. */}
          {!loading && jobs.length === 0 && resumeAvailable !== true && !fitRanking && (
            <div className="mb-3">{resumeDropPanel(resumeAvailable === null ? "flex invisible" : "flex")}</div>
          )}
          {loading ? (
            // Skeleton cards: the page keeps its shape while the first load
            // lands — no spinner void, no layout jump when cards arrive.
            <ul className="space-y-3" aria-hidden="true">
              {Array.from({ length: 5 }, (_, i) => (
                <li key={i} className="rounded-2xl border border-border bg-card p-4 animate-pulse">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-lg bg-muted/60 shrink-0 hidden sm:block" />
                    <div className="flex-1 space-y-2">
                      <div className="h-4 bg-muted/60 rounded w-2/3" />
                      <div className="h-3 bg-muted/40 rounded w-1/2" />
                      <div className="h-3 bg-muted/30 rounded w-1/3" />
                      <div className="flex gap-2 pt-1">
                        <div className="h-8 bg-muted/40 rounded w-36" />
                        <div className="h-8 bg-muted/50 rounded w-20" />
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          ) : error && errorKind === "budget" && budgetRefusal ? (
            // NO RETRY OF AN ALLOWANCE: it resets at 00:00 UTC and a retry
            // before then is a second refused request. A browser check that
            // did not finish is the one refusal with a retry (boardPassRetry).
            <>
              <BoardBudgetNotice refusal={budgetRefusal} />
              {boardPassRetry && <div className="text-center">{boardPassRetry}</div>}
            </>
          ) : error ? (
            <div className="py-16 text-center">
              <p className="text-sm text-muted-foreground mb-3">
                {errorKind === "query"
                  ? t("jobsPage.errorQuery", "That search contains characters our security filter blocks (quotes, semicolons, slashes). Try the words on their own.")
                  : t("jobsPage.error", "The board couldn't load right now.")}
              </p>
              {/* A RETRY IS ALWAYS OFFERED. The query branch used to show only
                  "Clear the search", so a visitor whose search was misjudged
                  as hostile — every possessive company name qualified — had no
                  way to try again and one button that discarded their typing. */}
              <Button variant="outline" size="sm" onClick={() => fetchJobs(0)}>
                {t("jobsPage.retry", "Try again")}
              </Button>
              {errorKind === "query" && (
                <Button variant="ghost" size="sm" onClick={() => setQ("")}>
                  {t("jobsPage.clearSearch", "Clear the search")}
                </Button>
              )}
            </div>
          ) : jobs.length === 0 && data?.sortUnavailable ? (
            /* THE PAY ORDER HAD NOTHING TO ORDER, WHICH IS NOT "NOTHING MATCHES".
               The salary branch serves only postings with a comparable figure,
               so an empty first page there means none of the matches states
               pay (or the pay read failed): the matches exist, and the remedy
               is the order, not a filter. */
            <div className="rounded-2xl border border-border bg-card p-6 text-center my-4" data-sort-unavailable={data.sortUnavailable}>
              <p className="font-semibold text-foreground mb-1">
                {data.sortUnavailable === "no-stated-pay"
                  ? t("jobsPage.sortNoStatedPayTitle", "None of these matches states its pay, so there is nothing to sort by pay")
                  : t("jobsPage.sortPayFailedTitle", "We couldn't read pay for this search just now")}
              </p>
              <p className="text-sm text-muted-foreground mb-3">
                {data.sortUnavailable === "no-stated-pay"
                  ? t("jobsPage.sortNoStatedPayBody", "Sorting by pay shows only postings with a figure we can compare. The matches are still there under another order.")
                  : t("jobsPage.sortPayFailedBody", "The pay order did not answer this time. The matches are still there under another order, or try again in a moment.")}
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                <Button size="sm" variant="default" onClick={() => { setSortMode("newest"); if (q.trim()) setSearchNewestFirst(true); }}>
                  {t("jobsPage.sortShowNewest", "Show them newest first")}
                </Button>
                {data.sortUnavailable === "unavailable" && (
                  <Button size="sm" variant="outline" onClick={() => fetchJobs(0)}>
                    {t("jobsPage.retry", "Try again")}
                  </Button>
                )}
              </div>
            </div>
          ) : jobs.length === 0 && onCompanyPage && (landerModel?.variant === "zero" || landerModel?.variant === "uncarried") ? (
            // An address we do not read gets the company page's own way out
            // (search, the directory, and the carried boards it probably
            // meant, S12-129), never the filter copy of the board's zero.
            <CompanyLanderEmpty model={landerModel} token={landerCompany!} profile={landerProfile} boardReadAt={landerBoardReadAt} />
          ) : jobs.length === 0 ? (
            /* Server-zero: an actionable exit, never a dead end. Each button is
               a measured single relaxation with its real result count. */
            <div className="rounded-2xl border border-border bg-card p-6 text-center my-4">
              {/* "No openings match" is a claim about the CORPUS. It is only
                  honest if every tier actually ran — and when the meaning-match
                  tier fails (deadline or RPC error) it returns nothing, which is
                  indistinguishable from finding nothing. Say which happened
                  rather than asserting an answer the search did not produce. */}
              <p className="font-semibold text-foreground mb-1">
                {data?.semanticDegraded
                  ? t("jobsPage.zeroTitleDegraded", "No exact matches — and our meaning-match search didn't finish")
                  : t("jobsPage.zeroTitle", "No openings match all of that")}
              </p>
              <p className="text-sm text-muted-foreground mb-3">
                {data?.semanticDegraded
                  ? t("jobsPage.zeroBodyDegraded", "That second pass looks for jobs that mean the same thing as what you typed, and it timed out this time. Try again in a moment, or loosen a filter:")
                  : t("jobsPage.zeroBody", "We only list postings read from employers' own hiring systems — nothing gets padded in. Loosening one filter helps:")}
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                {(widenHelp ?? []).map((s) => !s.similar ? (
                  <Button key={s.key} size="sm" variant="outline" className="h-auto max-w-full whitespace-normal" onClick={s.clear}>
                    {t("jobsPage.zeroRemove", "Remove {{label}} — {{n}} openings", { label: s.label, n: `${fmtCount(s.count)}${s.capped ? "+" : ""}` })}
                  </Button>
                ) : (
                  <Button key={s.key} size="sm" variant="outline" onClick={s.clear} className="h-auto max-w-full whitespace-normal" data-similar-search="">
                    {t("boardUi.trySimilarSearch", "Try a similar search: “{{q}}” — {{n}} openings", { q: s.label, n: `${fmtCount(s.count)}${s.capped ? "+" : ""}` })}
                  </Button>
                ))}
                {widenHelp === null && <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />}
              </div>
              {/* The catalog turns over daily — "nothing today" is not
                  "nothing ever". Saving the search wires it into the existing
                  alert loop, so the dead end becomes the reason to come back. */}
              {/* Never for an employer we do not carry: no posting of theirs
                  will ever arrive to be mailed (S11-020). */}
              {(q || location || category || company) && !landerUncarried && (
                <div className="mt-4 pt-3 border-t border-border">
                  <p className="text-xs text-muted-foreground mb-2">
                    {t("jobsPage.zeroAlertHint", "New postings land here every day. Get an email when roles matching this search appear:")}
                  </p>
                  <Button size="sm" variant="default" className="gap-1.5" onClick={() => saveCurrentSearch(true)}>
                    <Bell className="w-3.5 h-3.5" />
                    {t("jobsPage.zeroAlertCta", "Alert me when this exists")}
                  </Button>
                  {/* Review H1: a signed-out alert is the no-account email,
                      which cannot carry every filter; when one of those is on,
                      the empty page may be its doing, and the alert may not. */}
                  {!session && alertUncarried.length > 0 && (
                    <p className="mt-2 text-xs text-muted-foreground" data-zero-alert-uncarried="">
                      {t("jobsPage.zeroAlertUncarried", "This search may be empty because of {{filters}}, which an email alert can't include, so the alert may send roles this page leaves out.", { filters: alertUncarried.join(", ") })}
                    </p>
                  )}
                </div>
              )}
            </div>
          ) : (
            <>
              {disclosure && (
                <div className="flex items-start gap-2.5 rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 mb-4">
                  <Info className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
                  <div className="text-[13px] min-w-0">
                    <p className="text-foreground">
                      {disclosure.kind === "salary"
                        ? t("jobsPage.discSalary", "{{shown}} of these employers publish pay. Another {{hidden}} openings match everything else you asked for, but don't state a salary — so this filter hides them.", { shown: fmtCount(disclosure.shown), hidden: fmtCount(disclosure.hidden) })
                        // discWorkMode2, not discWorkMode: the wording is the
                        // same and the NUMBER under it changed meaning — it
                        // is now the postings that state no mode at all,
                        // which is what the sentence always claimed. The old
                        // key is retired from every locale so no translation
                        // can be read against the old arithmetic.
                        : t("jobsPage.discWorkMode2", "{{shown}} of these employers state where the work happens. Another {{hidden}} openings match everything else but carry no stated mode — their employer said nothing, or said two different things and we refused to choose — so this filter hides them.", { shown: fmtCount(disclosure.shown), hidden: fmtCount(disclosure.hidden) })}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        if (disclosure.kind === "salary") {
                          // Whatever is hiding the unpriced rows. A ceiling, a
                          // basis or "States pay" alone hid ~80% of the board
                          // and this button cleared a floor that was not set
                          // (audit 2026-09-03).
                          if (salaryFloor > 0 || salaryCeiling > 0) setIncludeUnstatedPay(true);
                          if (payBasis) setPayBasis("");
                          if (statedPayOnly) setStatedPayOnly(false);
                        }
                        else { setWorkMode(""); setRemoteOnly(false); }
                      }}
                      className="mt-1 text-[13px] font-semibold text-primary hover:underline"
                    >
                      {t("jobsPage.discShowAll", "Show those too")}
                    </button>
                  </div>
                </div>
              )}
              {fitSummary && (fitSummary.strong > 0 || fitSummary.possible > 0) && (
                <div className="flex items-start gap-2.5 rounded-xl border border-success/30 bg-success/5 px-3.5 py-2.5 mb-4">
                  <Target className="w-4 h-4 text-success shrink-0 mt-0.5" />
                  <div className="text-sm min-w-0">
                    <p className="font-semibold text-foreground">
                      {fitSummary.strong > 0
                        ? t("jobsPage.fitSummaryStrong", "You're a strong fit for {{count}} of these openings", { count: fitSummary.strong })
                        : t("jobsPage.fitSummaryPossible", "You're a possible fit for {{count}} of these openings", { count: fitSummary.possible })}
                      {fitSummary.strong > 0 && fitSummary.possible > 0 && (
                        <span className="font-normal text-muted-foreground">
                          {" · "}{t("jobsPage.fitSummaryAndPossible", "and a possible fit for {{count}} more", { count: fitSummary.possible })}
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {t("jobsPage.fitSummaryHow", "Ranked to the top by how well your resume covers each posting's keywords — open any card to see what to add.")}
                    </p>
                    {/* Skill-unlock: the highest-leverage missing keyword across
                        the user's scored postings. Honest counts, no promised
                        tier jumps; links into the scanner/builder loop. */}
                    {skillUnlock && (
                      <p className="text-xs mt-1.5">
                        <span className="font-semibold text-primary">{t("jobsPage.skillUnlockLead", "Skill unlock:")}</span>{" "}
                        <span className="text-foreground font-medium">{skillUnlock.k}</span>{" "}
                        <span className="text-muted-foreground">
                          {skillUnlock.possible > 0
                            ? t("jobsPage.skillUnlockPossible", "is missing from {{n}} of these postings — including {{p}} where you're already a possible match.", { n: skillUnlock.n, p: skillUnlock.possible })
                            : t("jobsPage.skillUnlockPlain", "is missing from {{n}} of these postings.", { n: skillUnlock.n })}
                        </span>{" "}
                        <Link to="/resume-checker#upload" className="link">
                          {t("jobsPage.skillUnlockCta", "Have it? Add it to your resume honestly →")}
                        </Link>
                      </p>
                    )}
                  </div>
                </div>
              )}
              {/* ONE DEFINITION OF "HOW MANY", SHARED BY EVERY BRANCH.
                  `total` is the EXACT segment now — titles that match. A page
                  can hold rows from both segments, so a headline built from
                  `total` alone reads "Showing 60 of 0" on any query that matches
                  only in descriptions. Every branch of the summary below sums
                  them; the split is disclosed on its own line rather than
                  crammed into four separate strings. */}
              {onCompanyPage && landerModel ? (
                <div className="mb-3 space-y-1">
                  <CompanyResultsLine
                    model={landerModel}
                    shown={shownCount}
                    matching={activelyHiringOnly || data?.countUnavailable ? null : { value: pageTotalCount, floor: !!(data?.countCapped || data?.relatedCapped) }}
                    boardReadAt={landerBoardReadAt}
                  />
                  {(refreshing || dismissedIds.size > 0 || hiddenByViews.n > 0) && (
                    <p className="text-xs text-muted-foreground">
                      {refreshing && <span className="text-primary">{t("jobsPage.updating", "updating…")}</span>}
                      {dismissedIds.size > 0 && (
                        <span>
                          {refreshing ? " · " : ""}
                          {t("jobsPage.hiddenCount", "{{count}} hidden", { count: dismissedIds.size })}{" "}
                          <button type="button" className="text-primary hover:underline" onClick={restoreDismissed}>
                            {t("jobsPage.restoreHidden", "restore")}
                          </button>
                        </span>
                      )}
                    </p>
                  )}
                </div>
              ) : (
              <p className="text-xs text-muted-foreground mb-3" aria-live="polite">
                {/* WHEN THERE ARE TWO SEGMENTS, THE SEGMENTED LINE IS THE
                    HEADLINE — it does not sit beside one.
                    Rendering both let the page print a single summed figure,
                    and that figure is not comparable across searches: the
                    related segment is only COMPUTED when the exact one is thin,
                    so a fat search reports exact-only while a narrower one
                    reports exact+related. Measured after deploy: PT+manager read
                    "of 223" and PT+manager+hybrid — a strict subset — read
                    "of 254". Smaller than the 234/266 it replaced, and still the
                    same lie. One number that changes meaning between two
                    searches cannot be compared, so this stops offering one. */}
                {/* A CLIENT-SIDE FILTER MAKES EVERY SERVER COUNT WRONG.
                    "Actively hiring" filters the rows already fetched, while
                    every total on this line came from the unfiltered query —
                    measured by the audit at 7 rows under a 10,000 headline.
                    The server counts cannot describe this page, so the page
                    stops quoting them and states only what it is showing,
                    the same withdrawal the server performs when its own count
                    is disproved. */}
                {activelyHiringOnly
                  ? t("jobsPage.resultsSummaryNoTotal", "Showing {{shown}} matching openings", { shown: shownCount })
                  // TITLE MATCHES ONLY (S12-034): the description tier was not
                  // read, so its total is no count of every match.
                  : data?.relatedUnavailable === true && typeof data?.total === "number"
                  ? t("jobsPage.resultsSummaryTitleOnly", "Showing {{shown}} of {{total}} openings with your search in the title", {
                      shown: shownCount,
                      total: `${fmtCount(data.total)}${data.countCapped ? "+" : ""}`,
                    })
                  : typeof data?.relatedTotal === "number" && data.relatedTotal > 0
                  ? t("jobsPage.resultsSummarySegmented", "Showing {{shown}} — {{exact}} exact and {{related}} where the term appears in the description", {
                      shown: shownCount,
                      exact: fmtCount(data?.total ?? 0),
                      related: `${fmtCount(data.relatedTotal)}${data.relatedCapped ? "+" : ""}`,
                    })
                  : data?.countUnavailable
                  // The server couldn't compute an exact total for this filter.
                  // Say what we actually know instead of printing jobs.length as
                  // if it were the total — that would claim 20 matches when the
                  // filter really matches six figures.
                  ? (typeof data?.totalAtLeast === "number" && data.totalAtLeast > shownCount
                      ? t("jobsPage.resultsSummaryFloor", "Showing {{shown}} of {{floor}}+ matching openings", {
                          shown: shownCount, floor: fmtCount(data.totalAtLeast),
                        })
                      // An exclusion withdraws the exact total (no count ever saw
                      // the exclusion predicate), but the pre-exclusion count is a
                      // true CEILING — say that, labelled as what it is, instead
                      // of a bare number with no figure at all.
                      : typeof data?.totalBeforeExclusions === "number" && data.totalBeforeExclusions >= shownCount
                      ? t("jobsPage.resultsSummaryCeiling", "Showing {{shown}} of up to {{ceiling}} openings before your exclusions", {
                          shown: shownCount, ceiling: fmtCount(data.totalBeforeExclusions),
                        })
                      : t("jobsPage.resultsSummaryNoTotal", "Showing {{shown}} matching openings", { shown: shownCount }))
                  // "across N companies" only when nothing narrows the list:
                  // companiesCount is BOARD-WIDE (measured: a category filter
                  // matching 1,429 companies still reported 22,944), and the
                  // client's company facet is cached from the first load — so
                  // under any filter the honest move is to drop the clause,
                  // not to print a wrong number.
                  : (q.trim() || country || activeFilterCount > 0)
                  ? t("jobsPage.resultsSummaryFiltered", "Showing {{shown}} of {{total}} matching openings", {
                  shown: shownCount,
                  total: data?.countCapped || data?.relatedCapped
                    ? `${fmtCount(pageTotalCount)}+`
                    : fmtCount(pageTotalCount),
                })
                  // Same pairing rule as the headline above: the feeds clause
                  // needs the SERVABLE board count (boards with at least one
                  // open posting), never companiesCount's unfiltered token
                  // grouping. Without it the sentence falls back to the
                  // existing feed-free wording rather than to a wrong number.
                  : typeof data?.companiesOpenCount === "number"
                  ? t("jobsPage.resultsSummary", "Showing {{shown}} of {{total}} matching openings across {{companyFeeds}} company feeds", {
                  shown: shownCount,
                  // The server caps counting for speed; above the cap it says so,
                  // and we render "10,000+" rather than passing the cap off as exact.
                  total: data?.countCapped || data?.relatedCapped
                    ? `${fmtCount(pageTotalCount)}+`
                    : fmtCount(pageTotalCount),
                  companyFeeds: fmtCount(data.companiesOpenCount),
                })
                  : t("jobsPage.resultsSummaryFiltered", "Showing {{shown}} of {{total}} matching openings", {
                  shown: shownCount,
                  total: data?.countCapped || data?.relatedCapped
                    ? `${fmtCount(pageTotalCount)}+`
                    : fmtCount(pageTotalCount),
                })}
                {/* THE BOARD SEARCHED FOR SOMETHING NOBODY TYPED.
                    Dropping a résumé now puts a role in the search box, because
                    ranking the window without retrieving anything was the bug
                    that made this feature useless. A query the reader did not
                    write has to be visible and reversible, so it says where the
                    word came from and the ordinary "q" filter chip clears it.
                    The runners-up are offered rather than merged: a career with
                    two honest readings is common, and picking one silently
                    would hide the other. */}
                {fitRanking && resumeDescriptionDropped > 0 && (
                  <span className="block text-xs text-muted-foreground mt-1">
                    {t("boardUi.resumeDescriptionOnlyHidden", "{{n}} postings that name “{{role}}” only in their description are left out — search it yourself to see them.", { n: resumeDescriptionDropped, role: q })}
                  </span>
                )}
                {fitRanking && fitTerms.length > 0 && (
                  <span className="block text-xs text-muted-foreground mt-1">
                    {fitTerms[0] === q
                      ? t("jobsPage.fitTermsSearched", "“{{role}}” came from your résumé — clear it to browse everything.", { role: q })
                      : t("jobsPage.fitTermsAvailable", "From your résumé:")}{" "}
                    {fitTerms.filter((term) => term !== q).map((term) => (
                      <button
                        key={term}
                        type="button"
                        onClick={() => { setQ(term); window.scrollTo({ top: 0, behavior: "smooth" }); }}
                        className="text-primary underline underline-offset-2 mr-2"
                      >
                        {term}
                      </button>
                    ))}
                  </span>
                )}
                {/* refreshedAt is the last FULL-ROTATION stamp, not "when this
                    board was updated" — measured 2026-07-28 it read 931 min
                    while the site's own measured re-check median was 112 min
                    and the footer below promised 10-15 minutes. Three different
                    freshness numbers across two pages of one product, and the
                    biggest one carried the vaguest label. Publish the MEASURED
                    stat (the same p50 the Ghost Job Index publishes) so the two
                    pages cannot disagree, and say plainly what it measures. */}
                {recheckP50Min !== null && (
                  <span> · {t("jobsPage.recheckedAgo", "median feed re-checked {{min}} min ago", { min: recheckP50Min })}</span>
                )}
                {/* Board-wide feed-health note — on a single-company page it
                    reads as a claim about THAT company, so it stays off there. */}
                {healthFailed && !landerCompany && (
              <span className="text-muted-foreground">
                {" · "}{t("jobsPage.healthUnavailable", "hiring-pace data unavailable right now")}
              </span>
            )}
            {/* A CAP RENDERED AS A COUNT. failedSources is the last 120
                failures, so this line read exactly 120 for 45 minutes straight
                (2026-08-25) and then 112 — a ceiling and a census, printed in
                the same sentence with no way to tell them apart. unreachableFeeds
                prefers the uncapped failedCount and, when only the sample is
                available, says "at least" — which is the true claim. */}
            {!landerCompany && data && (() => {
                  const feeds = unreachableFeeds(data.failedCount, data.failedSources?.length ?? 0);
                  if (!feeds) return null;
                  return (
                    <span> · {feeds.exact
                      ? t("jobsPage.sourcesDown", {
                          count: feeds.count,
                          defaultValue_one: "{{count}} company feed is unreachable right now",
                          defaultValue_other: "{{count}} company feeds are unreachable right now",
                        })
                      : t("jobsPage.sourcesDownAtLeast", {
                          count: feeds.count,
                          defaultValue_one: "at least {{count}} company feed is unreachable right now",
                          defaultValue_other: "at least {{count}} company feeds are unreachable right now",
                        })}</span>
                  );
                })()}
                {refreshing && <span className="text-primary"> · {t("jobsPage.updating", "updating…")}</span>}
                {dismissedIds.size > 0 && (
                  <span>
                    {" · "}
                    {t("jobsPage.hiddenCount", "{{count}} hidden", { count: dismissedIds.size })}{" "}
                    <button type="button" className="text-primary hover:underline" onClick={restoreDismissed}>
                      {t("jobsPage.restoreHidden", "restore")}
                    </button>
                  </span>
                )}
                {/* The three my-jobs views publish what they hid, in the same
                    slot as the dismissals — and name which toggle did it, in
                    the toggle's own label, so the reader knows which one to
                    switch off. Rendered only while the toggles remove
                    something: zero is not a disclosure. */}
                {hiddenByViews.n > 0 && (
                  <span data-testid="hidden-by-views">
                    {" · "}
                    {t("jobsPage.hiddenByViews", "{{count}} hidden by {{views}}", {
                      count: hiddenByViews.n,
                      views: hiddenByViews.views.map((v) =>
                        v === "saved" ? t("jobsPage.savedView", "Saved")
                        : v === "viewed" ? t("jobsPage.hideViewed", "Hide viewed")
                        : t("jobsPage.hideApplied", "Hide applied")).join(" / "),
                    })}
                  </span>
                )}
              </p>
              )}
              {/* NL-search interpretation: show exactly how the plain-language
                  query was read (chips = applied filters) and disclose anything
                  we couldn't map — never silently drop a concept. */}
              {/* A REFUSED FILTER IS NAMED AS REFUSED. nl-search's validator
                  leaves an out-of-list or out-of-range filter out of `filters`
                  and names it in `dropped`, but the model's own chip for it
                  stayed in `interpreted` — so "Read as:" stated a filter the
                  board never applied. When anything was dropped the chips are
                  built from `applied` (the filters that survived) instead, and
                  the refused ones get their own line. */}
              {nlResult && (() => {
                const nlLabel = (k: string) => t(`jobsPage.filterName.${k}`, k);
                const chips = nlResult.dropped.length > 0 && nlResult.applied
                  ? nlResult.applied.map(nlLabel)
                  : nlResult.interpreted;
                if (chips.length === 0 && nlResult.notMapped.length === 0 && nlResult.dropped.length === 0) return null;
                return (
                <div className="mb-2 -mt-1 text-xs">
                  {chips.length > 0 && (
                    <p className="text-muted-foreground flex flex-wrap items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-primary shrink-0" />
                      <span>{t("jobsPage.nlInterpreted", "Read as:")}</span>
                      {chips.map((c) => (
                        <span key={c} className="inline-flex items-center rounded-full bg-primary/10 text-primary px-2 py-0.5">{c}</span>
                      ))}
                      <button type="button" className="text-muted-foreground hover:text-foreground underline ml-1" onClick={() => setNlResult(null)}>
                        {t("jobsPage.nlDismiss", "dismiss")}
                      </button>
                    </p>
                  )}
                  {nlResult.notMapped.length > 0 && (
                    <p className="text-warning/90 mt-1">
                      {t("jobsPage.nlNotMapped", "Couldn't filter by: {{terms}} — no filter for that yet, so it wasn't applied.", { terms: nlResult.notMapped.join(", ") })}
                    </p>
                  )}
                  {nlResult.dropped.length > 0 && (
                    <p className="text-warning/90 mt-1">
                      {t("jobsPage.nlDropped", "Couldn't apply: {{filters}} — what was asked for isn't a value that filter takes, so it wasn't applied.", { filters: nlResult.dropped.map(nlLabel).join(", ") })}
                    </p>
                  )}
                </div>
                );
              })()}
              {/* Typo fallback disclosure: never pass fuzzy matches off as
                  exact — say plainly these are the closest titles we found. */}
              {data?.fuzzy && (
                <p className="text-xs text-warning/90 mb-2 -mt-1">
                  {t("jobsPage.fuzzyLine", "No exact matches for “{{q}}” — showing the closest job titles instead.", { q: data.fuzzy })}
                </p>
              )}
              {/* Semantic-tier disclosure: same honesty rule as the fuzzy line —
                  nearest-by-meaning results are labeled, never passed off as
                  keyword matches. */}
              {data?.semantic && (
                <p className="text-xs text-warning/90 mb-2 -mt-1">
                  {t("jobsPage.semanticLine", "No title matches for “{{q}}” — showing the closest roles by meaning.", { q: data.semantic })}
                </p>
              )}
              {/* +N close matches appended to a thin exact-match page: same
                  honesty rule — the appended rows carry their own chip, and
                  this line says why they're there. */}
              {data?.fuzzyExtra && (
                <p className="text-xs text-warning/90 mb-2 -mt-1">
                  {t("jobsPage.fuzzyExtraLine", "Only a few exact matches for “{{q}}” — {{count}} close-match titles are included below, labeled.", { q: data.fuzzyExtra.q, count: data.fuzzyExtra.count })}
                </p>
              )}
              {/* `data-sort-claim` IS A TEST HOOK AND IT EARNS ITS PLACE.
                  Three guards used to find this sentence by matching the prose
                  prefix "Sorted by" — which was fine while every arm began that
                  way, and broke the moment two arms correctly stopped claiming a
                  sort they do not perform ("Ordered by when we first saw each
                  posting…", "Exact whole-word matches…"). A guard that locates
                  copy by its first two words fails whenever the copy is CORRECTED,
                  which is the opposite of what a guard should do. The attribute
                  names the slot; the assertions stay on the words. */}
              {q.trim() && sortMode !== "salary" && !data?.fuzzy && !data?.semantic && (
                <p className="text-[11px] text-muted-foreground mb-2 -mt-1" data-sort-claim="1">
                  {/* The relevance claim is only made when the ranked path
                      actually served this page. If it errored, the recency
                      fallback answered — saying "sorted by relevance" over
                      recency-ordered rows would be a lie about the one thing
                      this line exists to disclose.

                      A DELIBERATE FALLBACK AND AN OUTAGE MUST NEVER READ THE
                      SAME. The exact whole-word tier concatenates two
                      `ORDER BY effective_posted DESC` reads and scores nothing,
                      so it stopped claiming `ranked` — and this line promptly
                      told every reader it reached that "relevance ranking is
                      briefly unavailable", when nothing was unavailable and a
                      tier the page already names a few lines up had answered
                      correctly. That sentence is the ONLY surface where a real
                      ranked-path outage becomes visible (the failure that once
                      left ranked search down and silent for weeks), so it has
                      to keep meaning exactly that.

                      exactWordMatch is checked BEFORE `ranked` on purpose: it
                      names a specific tier, `ranked` is a generic flag, and if
                      that tier ever re-acquires the flag it would go back to
                      claiming a relevance order it does not produce. */}
                  {/* THE DATE CLAIM IS PRINTED FROM WHAT THE SERVER ORDERED,
                      NOT FROM WHAT THE READER ASKED FOR.

                      This said "Sorted by newest first" unconditionally. On a
                      text search that was false: the sort=newest path read
                      search_jobs at p_offset 0 / p_limit 200 and date-sorted
                      THOSE 200 rows, which are the 200 most RELEVANT — and the
                      newest postings are the least likely to rank. Measured on
                      production 2026-09-26: q="nurse" served 3 cards under a
                      headline of 10,000+ while 39 nurse postings with a newer
                      stated date could not be reached at any offset; q=
                      "engineer" 224. Three statements sat on that screen (this
                      line, the select reading "Newest first", and the hint
                      beside it reading "ordered by relevance to your search")
                      and no two agreed.

                      `sortScope` is the server's own word for which set it
                      ordered, so the strong sentence is reachable ONLY when the
                      database ordered the whole match set. Absent or
                      "relevanceWindow" prints the true, weaker one — an old
                      bundle degrades to the honest sentence, never to the
                      false one. The old `jobsPage.sortedNewest` key is DELETED
                      from all nine locale files rather than edited: a locale
                      value overrides an inline default, so nine translated
                      copies of the unqualified claim would have gone on
                      rendering (the agentPitchScope lesson). */}
                  {/* READ TOP TO BOTTOM, THIS IS "WHAT DID THE SERVER SAY IT
                      DID", and the ORDER of the arms is the fix rather than a
                      style. `searchNewestFirst` used to be tested FIRST, so
                      picking Newest made every other arm unreachable — and two of
                      the four exits that can serve a newest-sorted text search
                      apply no date order at all. MEASURED live 2026-09-26:
                      q="accenture" + sort=newest took the routed EMPLOYER exit
                      (searchRoute EMPLOYER, no sortScope, no ranked) and this line
                      printed "Newest first within the closest 200 matches" — a
                      bound no reply had sent, over rows ordered by our crawl
                      stamp, on a route whose window is 400.

                      So the tier that names itself is asked first, the date claims
                      require the server's own sortScope, and the bound is printed
                      only where a number arrived. The exact-word tier concatenates
                      two `ORDER BY effective_posted DESC` reads whatever sort was
                      requested (title read first, then the employer-name read),
                      which is why its sentence names both groups and whose date
                      orders each — `jobsPage.sortedExactWord` said "Sorted by
                      newest first" over exactly those rows and is RETIRED, not
                      edited, along with `jobsPage.sortedNewestFallback`, which
                      said it over the effective_posted fall-through. Both are
                      deleted from all nine locale files: a locale value overrides
                      an inline default, so an edited English string would have
                      left eight translated copies of the old claim rendering. */}
                  {data?.exactWordMatch
                    ? t("jobsPage.sortedExactWordDiscovery2", "Exact whole-word matches, not relevance-ranked: title matches first, then employer-name matches — within each group, by the employer's stated date, or by when we first saw a posting with no date")
                    : data?.sortScope === "matchSet"
                      ? data?.sortMatcher === "company"
                        ? t("jobsPage.sortedNewestWholeSetCompany", "Sorted by newest first — every posting from this employer, by the employer's own date, undated last")
                        : t("jobsPage.sortedNewestWholeSet", "Sorted by newest first — every posting whose title matches, by the employer's own date, undated last")
                      : data?.sortScope === "relevanceWindow"
                        /* THE BOUND COMES FROM THE SERVER OR THE SENTENCE GOES
                           WITHOUT ONE. `?? 200` put a figure on screen that no
                           response had measured, in nine languages — the defect
                           class this build exists to remove. */
                        ? typeof data?.sortScopeRows === "number"
                          ? t("jobsPage.sortedNewestWindow", "Newest first within the closest {{n}} matches this order can reach — not the newest of every match", { n: fmtCount(data.sortScopeRows) })
                          : t("jobsPage.sortedNewestWindowUnbounded", "Newest first among the closest matches this order could reach — not the newest of every match")
                        : data?.ranked
                          ? t("jobsPage.sortedRelevance", "Sorted by relevance — title matches first")
                          /* An employer page is UNSCORED ON PURPOSE (every row
                             matches the name typed, so scoring by title
                             similarity would demote roles for not repeating it),
                             and the old arm told those readers that relevance
                             ranking was "briefly unavailable" — a false apology,
                             and it blinded the one sentence that makes a real
                             ranked-path outage visible. */
                          : data?.companyMatched
                            ? t("jobsPage.sortedEmployerDiscovery2", "Ordered by each employer's stated date — or, for a posting with no date, by when we first saw it. These aren't relevance-ranked: every one of them is {{company}}.", { company: data.companyMatched })
                            : searchNewestFirst
                              ? t("jobsPage.sortedNewestDatedFallback", "Sorted by newest first, by the date each employer states, undated last (relevance ranking briefly unavailable)")
                              : t("jobsPage.sortedDiscoveryFallback2", "Ordered by each employer's stated date — or, for a posting with no date, by when we first saw it (relevance ranking briefly unavailable)")}
                  {" · "}
                  <button type="button" className="text-primary hover:underline" onClick={() => setSearchNewestFirst((v) => !v)}>
                    {searchNewestFirst
                      ? t("jobsPage.switchRelevance", "switch to relevance")
                      : t("jobsPage.switchNewest", "switch to newest")}
                  </button>
                  {" · "}
                  <span title={t("jobsPage.phraseTipLong", "Search also looks inside job descriptions. Wrap words in quotes to match an exact phrase.")}>
                    {t("jobsPage.phraseTip", 'tip: "quotes" match exact phrases')}
                  </span>
                  {/* THE GATE CAME OFF THE DATE SORT BECAUSE THE EXPANSION DID
                      NOT. `!searchNewestFirst` was correct while a newest-sorted
                      search ran no alias expansion; both paths that serve one
                      now do (newestTextSort binds the SIMPLE route's expansion,
                      and the ranked window always did), so hiding the line left
                      a reader looking at "Registered Nurse" rows under a search
                      for "rn" with nothing on the page saying why. The line is
                      emitted per response, so it appears only where the server
                      actually expanded. */}
                  {data?.aliases && data.aliases.length > 0 && (
                    <span className="text-foreground/80">
                      {" · "}
                      {t("jobsPage.aliasLine", "also matching: {{terms}}", { terms: data.aliases.join(", ") })}
                    </span>
                  )}
                </p>
              )}
              {/* Adjacent-role discovery: the roles next to the one searched are
                  often a wider real market than people realize. Curated, honest,
                  one-tap — never a silent rewrite. Shown whenever a query maps to
                  a seed role (most valuable exactly when results are thin). */}
              {q.trim() && (() => {
                const adj = adjacentRoles(q);
                return adj.length > 0 ? (
                  <p className="text-xs text-muted-foreground mb-2 -mt-1 flex flex-wrap items-center gap-1.5">
                    <span>{t("jobsPage.relatedRoles", "Related roles:")}</span>
                    {adj.map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => { setQ(r); window.scrollTo({ top: 0, behavior: "smooth" }); }}
                        className="inline-flex items-center rounded-full border border-border bg-card/60 px-2.5 py-0.5 text-[11px] text-foreground hover:border-primary/50 hover:text-primary transition-colors"
                      >
                        {r}
                      </button>
                    ))}
                  </p>
                ) : null;
              })()}
              {/* THE FIELD'S FIGURE, ONLY OVER THE FIELD'S PAGE (BOARD-01). The
                  benchmark is one median per field across the whole board;
                  under a place, a band, an employer or a search it went on
                  printing that board-wide figure over a page it does not
                  describe. Shown while the field is the only thing bound. */}
              {category && categoryOnly && benchmarks?.[category] && (
                <p
                  data-field-pay-line=""
                  className="text-xs text-muted-foreground mb-3 -mt-2"
                  title={t("jobsPage.benchmarkTip", "Median of the annualized lower bounds companies publish themselves (hourly and monthly rates annualized), computed over this field's dominant stated currency only — never converted, never mixed. Live from this board — not a survey or an estimate.")}
                >
                  {t("jobsPage.benchmarkLine", "Advertised pay in this field: median floor {{symbol}}{{median}} ({{currency}}) — from {{n}} postings here that state pay", {
                    symbol: { USD: "$", EUR: "€", GBP: "£" }[benchmarks[category].currency] ?? "",
                    median: fmtCount(Math.round(benchmarks[category].median)),
                    currency: benchmarks[category].currency,
                    n: benchmarks[category].n,
                  })}
                </p>
              )}
              {showWelcome && !session && !q && !category && !company && !workMode && (
                // DESKTOP ONLY. Measured on a 375x812 phone: this panel is
                // 189px — the single largest block between the top of the
                // page and the first job card, which sat 1,054px down (1.3
                // screens) behind 40 interactive controls. Its three starter
                // chips are also already duplicated on mobile by the
                // lg:hidden quick-filter row above ("Posted this week" /
                // "Actively hiring" / "$100k+"), so on a phone it cost a
                // screen of scrolling to repeat affordances the reader had
                // just passed. The trust sentence it carries is likewise
                // already on screen above, in the hero and the badge row.
                <div className="hidden lg:flex rounded-xl border border-primary/25 bg-primary/5 px-4 py-3 mb-3 flex-wrap items-center gap-2">
                  <p className="text-[13px] text-foreground basis-full sm:basis-auto sm:flex-1">
                    {t("jobsPage.welcomeLine", "Every posting here is read from the employer's own hiring system. Start where this board is strongest:")}
                  </p>
                  <button type="button" onClick={() => { trackBoard("welcome_posted_today"); dismissWelcome(); setFreshness("1"); }}
                    className="text-xs px-3 py-1.5 rounded-full border border-border text-muted-foreground hover:text-foreground hover:border-primary/50 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary">
                    {t("jobsPage.welcomePostedToday", "Posted today")}
                  </button>
                  {/* Named after the filter it sets, in the filter's own key,
                      so the panel cannot drift from the toggle it stands in
                      for (the toggle was renamed by owner decision 2026-09-09
                      and this button kept the old words). */}
                  <button type="button" onClick={() => { trackBoard("welcome_actively_hiring"); dismissWelcome(); setActivelyHiringOnly(true); }}
                    className="text-xs px-3 py-1.5 rounded-full border border-border text-muted-foreground hover:text-foreground hover:border-primary/50 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary">
                    {t("jobsPage.hiringFilter2", "Actively hiring")}
                  </button>
                  {/* THE STATES-PAY FILTER, not a one-dollar floor. A floor of
                      1 sent salaryFloor:1, printed a "$0.001k+" chip, and left
                      the "States pay" box unticked while the body narrowed to
                      the same rows that box narrows to. */}
                  <button type="button" onClick={() => { trackBoard("welcome_stated_pay"); dismissWelcome(); setStatedPayOnly(true); }}
                    className="text-xs px-3 py-1.5 rounded-full border border-border text-muted-foreground hover:text-foreground hover:border-primary/50 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary">
                    {t("jobsPage.welcomeStatedPay", "Stated pay only")}
                  </button>
                  {/* THE FOURTH WAY IN: a person who already runs an agent.
                      Measured 2026-09-16: no link to /agents anywhere on
                      /jobs, for a crawler or a visitor. A Link, not a filter
                      — it leaves the board, so the welcome is not dismissed. */}
                  <Link to="/agents" onClick={() => trackBoard("welcome_agent")}
                    className="inline-flex items-center gap-1 text-xs px-3 py-1.5 rounded-full border border-border text-muted-foreground hover:text-foreground hover:border-primary/50 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary">
                    <Bot className="w-3 h-3" />
                    {t("jobsPage.welcomeAgent", "Bring your own agent")}
                  </Link>
                  <button type="button" onClick={dismissWelcome} aria-label={t("jobsPage.welcomeDismiss", "Dismiss")}
                    className="text-muted-foreground/60 hover:text-foreground text-sm px-1 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary rounded">
                    ×
                  </button>
                </div>
              )}
              <ul className="space-y-3">
                {/* On mobile the resume drop sits after the third card rather
                    than above the list — far enough in that the reader has
                    seen real openings first, early enough to still be found.
                    On a page with fewer than four results it falls back to the
                    last card so it never disappears entirely. */}
                {groupedJobs.map(({ primary: job, siblings, postings }, gi) => {
                  const mobileDropAt = Math.min(3, Math.max(groupedJobs.length - 1, 0));
                  // THE SEAM, MADE STRUCTURAL. Per-card "matched in
                  // description" badges tell the truth row by row; this names
                  // the boundary once, where the exact segment ends — so a
                  // reader knows everything below matched only in posting
                  // text, instead of inferring it badge by badge. Rendered
                  // only at a genuine transition on a searched list.
                  const prevJob = gi > 0 ? groupedJobs[gi - 1].primary : null;
                  const crossesSeam = !!q && gi > 0 &&
                    (job as { matchScope?: string }).matchScope === "description" &&
                    (prevJob as { matchScope?: string } | null)?.matchScope === "title";
                  const d = daysAgo(job.postedAt);
                  // THE FACTS THE CARD STATES (place, country, hiring system,
                  // pay basis and currency) are read inside JobCard from the
                  // listing modules (src/lib/listing/location.ts, apply-url.ts,
                  // pay.ts), once per card: a null there renders NOTHING,
                  // never a dash, a zero or a guessed default.
                  // The field's lifecycle curve, and whether THIS posting has
                  // been up longer than the roles in its field usually last.
                  // Gated on the employer's own posted date inside
                  // outstaysFieldHorizon — an undated posting gets silence, not
                  // a comparison built on our discovery time — and on the RPC's
                  // own sufficiency flag, so a thin field says nothing.
                  const cardField = job.category ? fillCurveByCategory?.[job.category] ?? null : null;
                  const cardOutstays = outstaysFieldHorizon(d, cardField);
                  // A posting checked on its own shows its answer with ranking off too.
                  const shownFit = fitRanking || checkedIds.has(job.id);
                  const fit = shownFit ? fits[job.id] : undefined;
                  // Generic words and job names are no chip (round 11; job-fit 2026-12-26.1 does it too).
                  const gaps = shownFit ? chipsWorthShowing(misses[job.id] ?? [], job.title) : [];
                  const strengths = shownFit ? chipsWorthShowing(hits[job.id] ?? [], job.title) : [];
                  // Calibrated on live data: full JDs are keyword-dense, so a
                  // strong same-field resume covers ~20-24% of recognized terms
                  // and a cross-field one ~3%. Show a qualitative tier (precise
                  // coverage in the tooltip) so a genuinely strong 22% doesn't
                  // read as a bad match to a layperson.
                  const tier = typeof fit === "number" ? (fit >= 20 ? "strong" : fit >= 10 ? "possible" : "stretch") : null;
                  // A CARD THAT COULD NOT BE SCORED MUST SAY SO. `null` is the
                  // scorer's honest answer for a posting with no stored
                  // description; `undefined` is a batch still in flight. Both
                  // fall out of `tier`, so an unscorable card rendered exactly
                  // like a 4% one — no chip, no difference, nothing to read.
                  const unscorable = fitRanking && fits[job.id] === null;
                  const layoffRow = layoffFilingOf(job.token);
                  return (
                    <Fragment key={job.id}>
                    {crossesSeam && (
                      <li aria-hidden="true" className="flex items-center gap-3 py-1">
                        <span className="flex-1 h-px bg-border" />
                        <span className="min-w-0 text-center text-[11px] text-muted-foreground">
                          {t("jobsPage.relatedSeam", "Exact matches end here — below matched in posting text only")}
                        </span>
                        <span className="flex-1 h-px bg-border" />
                      </li>
                    )}
                    {onCompanyPage && landerAbout && gi === 3 && (
                      <li className="lg:hidden"><CompanyLanderAccordion {...landerAbout} /></li>
                    )}
                    {/* THE RÉSUMÉ STRIP IS ONE SLIM CARD IN THE RESULTS (round 5), at
                        every width: above the list it pushed the first posting
                        about 60px further down the first screen. While the
                        board does not yet know whether a résumé exists, the
                        slot is held invisibly, so the rows under it never move
                        when the answer is "no résumé". */}
                    {gi === mobileDropAt && resumeAvailable !== true && !fitRanking && (
                      <li>{resumeDropPanel(resumeAvailable === null ? "flex invisible" : "flex")}</li>
                    )}
                    {gi === newSinceIndex && (
                      <li aria-hidden="true" className="flex items-center gap-3 py-1">
                        <span className="flex-1 h-px bg-border" />
                        <span className="min-w-0 text-center text-[11px] text-muted-foreground">
                          {t("jobsPage.seenLastVisit", "posted before your last visit")}
                        </span>
                        <span className="flex-1 h-px bg-border" />
                      </li>
                    )}
                    {/* THE LISTING VOCABULARY'S CARD (src/components/jobs/listing/JobCard.tsx):
                        four rows, at most two chips, "Check fit" a quiet link,
                        Apply in the pane, and the housekeeping (report, hide,
                        compare, open in Claude or ChatGPT, copy link) in one ⋯
                        menu. The board fills the employer slot, the layoff chip,
                        the field note and the siblings expander; a company page
                        passes none of the employer's chips (it prints the record
                        once, in its header). */}
                    <JobCard
                      job={{ ...job, recheckedAt: servedOf(job).recheckedAt }}
                      ctx={{
                        surface: onCompanyPage ? "company" : "board",
                        density,
                        hideEmployer: landerOneEmployer && !!job.token && (landerScope ?? [landerCompany]).includes(job.token),
                        selected: detailJob?.id === job.id,
                      }}
                      href={boardCardLink(job.id, bakedPath).href}
                      hrefRel={boardCardLink(job.id, bakedPath).rel}
                      fit={fit === null ? { kind: "unscored", reason: cardFitWhy(fitWhy[job.id]) } : typeof fit === "number" ? { kind: "score", pct: fit } : null}
                      fitKeywords={shownFit ? { have: strengths, missing: gaps } : undefined}
                      saved={savedIds.has(job.id)}
                      applied={appliedIds.has(job.id)}
                      viewed={viewedIds.has(job.id)}
                      slots={{
                        // ONE SLOT FOR WHAT THIS EMPLOYER ACTUALLY DOES, and the
                        // caution takes it: a card that prints praise while a
                        // warning about the same employer is also true is
                        // editing, not compressing. Only in its absence does
                        // the slot speak well of the employer, and an
                        // unreadable record takes the slot as the third state.
                        employerChip: (job.token && (() => {
                              const hh = curveByToken[job.token];
                              // NO ROW YET IS NOT A VERDICT. The batch is in
                              // flight (measured 7-16s) or this token fell past
                              // the 200-token cap; the slot renders nothing at
                              // all rather than a state. The moment a row lands,
                              // the unreadable branch at the bottom of this
                              // chain speaks for the employers whose record is
                              // empty — it is the absence of THAT branch that
                              // let a windowed tenant render as a blank slot
                              // beside a green one.
                              if (!hh) return null;
                              // ONE CHURN RULE (S8-092). The card used to caution on
                              // three same-title re-list EVENTS while the drawer and the
                              // pane asked relistCaution (roles back > roles down, at
                              // least ten), so an employer with 44 re-lists and 448 roles
                              // down was cautioned here and praised in the drawer. The
                              // card now asks the same function; a caution and a
                              // "closes" verdict can never both show.
                              if (relistCaution(hh)) {
                                const back = hh.relisted_roles_90d ?? 0;
                                return (
                                  <span
                                    className="inline-flex items-center gap-1 whitespace-nowrap"
                                    title={t("jobsPage.repostTipRoles", "In the last {{days}} days, {{n}} roles we watched come down here came back under the same posting or had another posting with the same title live when they came down; {{f}} came down and have not come back.", { days: ACTIVELY_HIRING_WINDOW_DAYS, n: back, f: hh.filled_roles_90d ?? 0 })}
                                  >
                                    <RefreshCw className="w-3 h-3 shrink-0" />
                                    {t("jobsPage.repostChipFloor", "Back or same title live ({{n}}×+)", { n: back })}
                                  </span>
                                );
                              }
                              // Urgency: a proven, FAST record from the lifecycle log —
                              // honest data-backed "apply early", not a fake scarcity badge.
                              //
                              // WHAT THIS USED TO READ. A median of days-to-close under 14,
                              // from a statistic that could only ever land near 15 for any
                              // employer on the board — so the chip was closer to a coin
                              // toss on a meaningless number than to a finding. It now
                              // needs the RPC's own sufficiency flag, enough
                              // employer-stated dates to build on, and at least half the
                              // employer's roles gone inside the horizon.
                              //
                              // THE RECORD GATE IS THE VERDICT ITSELF (see relistCaution for
                              // why a count gate stopped implying it). POSITIVE-ONLY: any
                              // other verdict falls through to the branches below, where the
                              // third state is named.
                              if (gatedVerdict(hh) === "closes" && canStateFillRate(hh, hh.tracking_days) && fillShareStatable(hh)
                                && hh.fill_rate_14 >= URGENT_FILL_RATE_MIN) {
                                return (
                                  <span
                                    className="inline-flex items-center gap-1 font-medium text-warning whitespace-nowrap"
                                    /* dated_n (the cohort), an "up to" on a
                                       share built from deduped relists, and the
                                       coverage qualifier this tooltip had room
                                       for and omitted while the panel two
                                       screens away printed it. */
                                    title={t("jobsPage.urgencyTipRateDated", "Measured over the {{n}} of this company's roles that carry its own posting date: up to {{pct}}% came down for good within {{d}} days of being posted ({{lo}}–{{hi}}% either way). Roles still up, and roles that passed our 30-day cap, are counted as unfinished rather than left out. Worth applying early.", { n: fmtCount(hh.dated_n), pct: asPct(hh.fill_rate_14), d: URGENT_FILL_MAX_DAYS, lo: asPct(hh.fill_rate_14_lo), hi: asPct(hh.fill_rate_14_hi) })
                                      + (coverageBand(hh.dated_coverage) === "qualified"
                                        ? " " + t("jobsPage.fillCoverageQualifier", "Across the {{pct}}% of these roles that carry a posting date from the company itself.", { pct: asPct(hh.dated_coverage) })
                                        : "")}
                                  >
                                    <Clock className="w-3 h-3 shrink-0" />
                                    {t("jobsPage.urgencyChipRate", "Fills fast — {{pct}}% within {{d}}d", { pct: asPct(hh.fill_rate_14), d: URGENT_FILL_MAX_DAYS })}
                                  </span>
                                );
                              }
                              // Hiring-Health: proven-active companies (from the lifecycle
                              // log) — the signal aggregators can't build. Self-activates
                              // as closures accrue; silent until a real pattern exists. A
                              // COUNT, so it needs no rate gate: "has taken down three
                              // roles" stays true on a record too thin to carry a rate.
                              if (isActivelyHiring(job.token)) {
                                return (
                                  <span
                                    className="inline-flex items-center gap-1 font-medium text-success whitespace-nowrap"
                                    /* No tenure floor on the closure half: a
                                       feed cycling roles every three days
                                       clears that count. The tooltip is built
                                       once, in hiringBadgeTip: which half
                                       admitted THIS employer, with its figures,
                                       then the shared basis sentence. */
                                    title={hiringBadgeTip(hiringRecordOf(job.token), growthVerdict(growthOf(job.token)), hh, growthOf(job.token))}
                                  >
                                    <Activity className="w-3 h-3 shrink-0" />
                                    {t("jobsPage.hiringBadge2", "Actively hiring")}
                                  </span>
                                );
                              }
                              // THE THIRD STATE TAKES THE SLOT IT USED TO LEAVE
                              // EMPTY. A card whose employer we have never been
                              // able to observe rendered exactly what a card
                              // whose employer we watched and found nothing
                              // rendered: nothing. Side by side with a green
                              // badge on the next card, that blank is a claim.
                              // It is now a muted, explicitly non-committal
                              // chip, and it is deliberately the LAST branch —
                              // a caution or a measured pace still outranks it.
                              // Two unread shapes, and the closure one wins the
                              // slot when both are unread: it is the older gap
                              // and the one a reader has learnt to expect.
                              // Held and withheld by the gate: never "no closure record".
                              if (withheldReason(hh) !== null) return withheldBadge(hh, "whitespace-nowrap");
                              if (hiringRecordSlot(hiringRecordOf(job.token)) === "unreadable") {
                                return (
                                  <span
                                    className="inline-flex items-center gap-1 text-muted-foreground whitespace-nowrap"
                                    title={t("jobsPage.noRecordBadgeTip", "We hold no record of a posting from this employer coming off the board. That happens two ways we cannot tell apart from here: on a board bigger than one visit can read, no closure is observable to us at all until we complete a provable full pass and then watch a role go after it; on a board we do read in full, it simply means nothing came down while we watched. Either way it is a gap in our record and says nothing about whether they are hiring.")}
                                  >
                                    <Info className="w-3 h-3 shrink-0" />
                                    {t("jobsPage.noRecordBadge", "No closure record")}
                                  </span>
                                );
                              }
                              if (hiringSignalOf(job.token) === "unknown" && growthVerdict(growthOf(job.token)) === "unknown") {
                                return (
                                  <span
                                    className="inline-flex items-center gap-1 text-muted-foreground whitespace-nowrap"
                                    title={t("jobsPage.growthUnreadBadgeTip", "We could not read this board's posting rate: {{reason}}. That is a gap in our record, not a sign they are not hiring.", { reason: growthWhy(growthUnknownReason(growthOf(job.token))) })}
                                  >
                                    <Info className="w-3 h-3 shrink-0" />
                                    {t("jobsPage.growthUnreadBadge", "Posting rate unread")}
                                  </span>
                                );
                              }
                              return null;
                            })()) || undefined,
                        layoffChip: layoffRow && !layoffHidesForCountry(layoffRow, job.country)
                          ? <LayoffFilingChip row={layoffRow} country={job.country} />
                          : undefined,
                        fieldChip: (cardOutstays && cardField && (
                              <span
                                className="inline-flex items-center gap-1 text-warning"
                                /* The count is dropped, not relabelled: it was
                                   n_at_risk_14, the day-14 survivors, printed
                                   as "the N roles we watched" when we watched
                                   every role in the cohort. The category
                                   contract carries no cohort column to put in
                                   its place, and the window says what the claim
                                   rests on. */
                                title={t("jobsPage.pastFieldHorizonTipNoCount", "Measured from our own lifecycle log: of the {{field}} roles we watched over the last {{window}} days, {{gone}}% were off the board within {{d}} days. This one is on day {{age}} by the company's own posted date. A long-open role is not a dead one — but it is worth knowing before you spend an application.", { field: t(`jobsPage.categories.${job.category}`, job.category ?? ""), window: cardField.window_days, gone: asPct(1 - cardField.still_open_14), d: URGENT_FILL_MAX_DAYS, age: d })}
                              >
                                <Clock className="w-3 h-3 shrink-0" />
                                {t("jobsPage.pastFieldHorizon", "Up longer than most {{field}} roles last", { field: t(`jobsPage.categories.${job.category}`, job.category ?? "") })}
                              </span>
                            )) || undefined,
                        siblings: (siblings.length > 0 && (
                        <div className="mt-2">
                          <button
                            type="button"
                            aria-expanded={expandedGroups.has(job.id)}
                            aria-controls={`fold-${encodeURIComponent(job.id)}`}
                            onClick={() => setExpandedGroups((prev) => {
                              const next = new Set(prev);
                              if (next.has(job.id)) next.delete(job.id); else next.add(job.id);
                              return next;
                            })}
                            className="text-[11px] text-primary font-medium hover:underline"
                          >
                            {(() => {
                              // EVERY POSTING THE CARD STANDS FOR (S12-048), not
                              // the siblings listed: the server lists at most 50,
                              // and a 98-posting card read "50 more". "Locations"
                              // only when every one is a different place: all
                              // listed and pairwise distinct, or the server's own
                              // distinct-place count equal to its posting count.
                              // Otherwise they are openings (one store's repeats,
                              // S11-005).
                              const more = Math.max(siblings.length, postings - 1);
                              const places = siblings.map((sib) => (sib.location ?? "").trim().toLowerCase());
                              const allPlaces = more === siblings.length
                                ? places.every((p) => p && p !== (job.location ?? "").trim().toLowerCase()) && new Set(places).size === places.length
                                : postings === (job.postingCount ?? 1) && job.locationCount === job.postingCount;
                              if (expandedGroups.has(job.id)) {
                                return allPlaces
                                  ? t("jobsPage.hideLocations", "Hide other locations")
                                  : t("jobsPage.hideOpenings", "Hide the other openings");
                              }
                              return allPlaces
                                ? t("jobsPage.moreLocations", "Same role in {{count}} more locations", { count: more })
                                : t("jobsPage.moreOpenings", "{{count}} more openings of this role", { count: more });
                            })()}
                          </button>
                          {expandedGroups.has(job.id) && (
                            <ul id={`fold-${encodeURIComponent(job.id)}`} className="mt-1.5 space-y-1 border-l-2 border-border/60 pl-3">
                              {siblings.map((sib) => (
                                <li key={sib.id} className="flex items-center gap-2 text-[12px] text-muted-foreground">
                                  <MapPin className="w-3 h-3 shrink-0" />
                                  <span
                                    className="flex-1 min-w-0 truncate"
                                    title={displayLocation(sib.location).raw ?? undefined}
                                  >
                                    {displayLocation(sib.location).text || t("jobsPage.locationUnlisted", "Location unlisted")}
                                  </span>
                                  <a
                                    href={sib.applyUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={() => { trackApply(sib); void promoteApplied(sib); void verifyJob(sib); }}
                                    className="shrink-0 text-primary font-medium hover:underline"
                                  >
                                    {t("jobsPage.applyArrow", "Apply →")}
                                  </a>
                                </li>
                              ))}
                              {/* The server lists up to GROUP_SIBLINGS_MAX folded
                                  postings per card; past that, the employer's own
                                  board, searched for this title, holds them all. */}
                              {job.token && (job.postingCount ?? 1) - 1 > (job.siblings ?? []).length && (
                                <li className="text-xs">
                                  <a
                                    href={companyHref(job.token, `q=${encodeURIComponent(job.title)}`)}
                                    className="text-primary font-medium hover:underline"
                                  >
                                    {t("jobsPage.seeAllOpenings", "See all {{count}} openings of this role", { count: job.postingCount })}
                                  </a>
                                </li>
                              )}
                            </ul>
                          )}
                        </div>
                      )) || undefined,
                      }}
                      onOpen={() => { void openDetail(job); }}
                      onToggleSave={() => saveOrOpenTracker(job)}
                      onCheckFit={() => checkFit(job)}
                      checkFitBusy={fitFetching === job.id}
                      menu={postingMenu(job)}
                      liProps={{
                        onMouseEnter: () => prefetchDesc(job),
                        onTouchStart: onCardTouchStart(job),
                        onTouchMove: onCardTouchMove,
                        onTouchEnd: onCardTouchEnd(job),
                      }}
                    />
                    </Fragment>
                  );
                })}
                {onCompanyPage && landerAbout && groupedJobs.length > 0 && groupedJobs.length <= 3 && (
                  <li className="lg:hidden"><CompanyLanderAccordion {...landerAbout} /></li>
                )}
              </ul>
              {onCompanyPage && landerModel && (
                <div className="lg:hidden mt-4"><CompanySimilarAfterFirstPage model={landerModel} profile={landerProfile} /></div>
              )}
              {/* THE SERVER'S hasMore IS AUTHORITATIVE IN BOTH DIRECTIONS. This
                  gate used hasMore only as a fallback when total was missing,
                  and trusted the count comparison otherwise — but a terminal
                  page's total counts UNGROUPED rows while the page serves grouped
                  cards, so on 36 of 82 measured terminal browse pages (43.9%,
                  median shortfall 7.3%) the button survived its own last page.
                  Clicking it refetched the same terminal page forever. No
                  postings were missing — the same jobs were folded into fewer
                  cards — but a control that promises more and delivers nothing is
                  a small lie on almost half of all terminal pages. hasMore:false
                  now ends paging regardless of what the counts suggest — and
                  hasMore:true KEEPS it going regardless of them, so the
                  ranked/ring path's rows beyond the exact `total` (ring rows the
                  FTS count never includes) stay reachable instead of being fenced
                  off once jobs.length catches the count. The count comparison
                  decides only when the server is silent on hasMore. */}
              {data && data.hasMore !== false && (data.hasMore === true || typeof data.total !== "number" || jobs.length < pageTotalCount) && (
                <div className="text-center mt-6">
                  {/* TOO DEEP IS NOT A FAILURE TO RETRY (BOARD-02): the board
                      does not serve this list any further down, so the button
                      is gone and the sentence says what reaches the rest. */}
                  {loadMoreTooDeep && (
                    <p className="text-sm text-muted-foreground" data-load-more-too-deep="">
                      {t("boardUi.loadMoreTooDeep", "The board does not page any further down this list. Narrow it with a job title, a place or a field to reach the roles below.")}
                    </p>
                  )}
                  {/* A failed "Load more" keeps every job already on screen and
                      retries in place. It used to replace the whole list with
                      an error card — one flaky request on a phone wiping out
                      several minutes of scrolling, with no way back to it. */}
                  {!loadMoreTooDeep && loadMoreError && (
                    <p className="text-sm text-muted-foreground mb-2">
                      {t("jobsPage.loadMoreFailed", "Couldn't load more just now — your results are still here.")}
                    </p>
                  )}
                  {/* YOU CANNOT EXTEND A LIST THAT IS BEING REPLACED. While a
                      filter change is settling, the rows on screen belong to
                      the PREVIOUS filter set: a page 2 fetched now describes
                      the NEW one and cannot be appended to them, so fetchJobs
                      refuses it on arrival. The button stayed enabled through
                      that whole window, and a click in it killed both requests
                      and left the board with no pending one — the control was
                      then dead for good. `refreshing` now covers the debounce
                      as well as the request in flight, so this disables for
                      exactly as long as the offer would be false. */}
                  {!loadMoreTooDeep && (
                  <Button variant="outline" disabled={loadingMore || refreshing} onClick={() => fetchJobs(data?.nextOffset ?? jobs.length)} className="gap-2">
                    {(loadingMore || refreshing) && <Loader2 className="w-4 h-4 animate-spin" />}
                    {loadMoreError ? t("jobsPage.loadMoreRetry", "Try again") : t("jobsPage.loadMore", "Load more")}
                  </Button>
                  )}
                </div>
              )}
              {/* THE END OF A LIST IS A STATE, NOT AN ABSENCE. Under the gate
                  above there was nothing at all: when the server said
                  hasMore:false the results simply stopped mid-scroll, with no
                  sentence, no count and nowhere to go. Every visitor who
                  exhausts a search met it — which is every visitor who searches
                  something specific.

                  `listExhausted` is the character-exact complement of that
                  gate, so exactly one of the two blocks renders on every page
                  that has rows; the list can never end in nothing again.

                  WHAT IT MAY CLAIM. "That's all of them" is a statement about
                  completeness and this board is in no position to make a loose
                  one, so the scope line below says what is actually true —
                  everything matching THESE filters, in the feeds we track, as
                  of our last read of each — in the same terms as the sourceNote
                  at the foot of the page, not a second story about freshness.
                  The only figure any branch prints is `shownCount`, the rows on
                  this page, labelled as shown; no branch prints `total`, whose
                  ungrouped basis disagrees with the cards on screen on 43.9% of
                  terminal pages, and the branch where the server produced no
                  count at all prints no number and offers no measured
                  relaxation.

                  THREE ENDINGS, THREE DIFFERENT USERS. A narrow search that ran
                  out is a filter problem and gets the measured wideners. A
                  browse that ran for pages has no filter to blame and gets the
                  alert instead — it is the highest-intent moment on the site
                  and it used to render nothing. A search that ended without a
                  count gets the fewest words of the three. */}
              {listExhausted && (
                <div className="rounded-2xl border border-border bg-card/60 p-5 mt-6 text-center">
                  {refreshing ? (
                    /* THE CLAIM STANDS DOWN FOR THE WINDOW IN WHICH IT IS NOT
                       TRUE. Between a filter change and the response landing,
                       the rows on screen belong to the PREVIOUS search while
                       the chips above already read the new one — and this card
                       went on announcing the end of a search the board has not
                       run yet, with an alert button that would have saved the
                       NEW filter state under results the visitor never saw.
                       The load-more block directly above disables itself for
                       exactly this window ("as long as the offer would be
                       false") and the results summary marks itself "updating…";
                       this is the same withdrawal. The card still RENDERS, so
                       the list never goes back to ending in nothing. */
                    <p className="text-sm text-muted-foreground flex items-center justify-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      {t("jobsPage.endRefreshing", "Re-running this search for your new filters…")}
                    </p>
                  ) : (
                  <>
                  <p className="font-semibold text-foreground mb-1 flex items-center justify-center gap-2">
                    {endKind === "narrow" || endKind === "broad"
                      ? <Flag className="w-4 h-4 text-muted-foreground shrink-0" />
                      : <Info className="w-4 h-4 text-muted-foreground shrink-0" />}
                    {/* THE ONLY NUMBER ON THIS CARD, and it is a fact about the
                        page rather than a claim about the corpus: shownCount is
                        the cards rendered, the same basis the results summary
                        and the screen-reader line already print. The server's
                        `total` counts UNGROUPED rows and disagrees with what is
                        on screen on most terminal pages, so it never appears
                        here — and the branches where the server produced no
                        count, never confirmed the end, or where the visitor's
                        own filters have hidden every row, print no figure at
                        all. A counted headline over an empty list read "End of
                        results — 0 openings shown for these filters". */}
                    {endKind === "unconfirmed"
                      ? t("jobsPage.endUnconfirmedTitle", "That's everything this search returned")
                      : endKind === "narrow"
                      ? t("jobsPage.endNarrowTitle", "End of results — {{n}} openings shown for these filters", { n: fmtCount(shownCount) })
                      : endKind === "broad"
                      ? t("jobsPage.endBroadTitle", "You've reached the end — {{n}} openings shown", { n: fmtCount(shownCount) })
                      /* The figure is the cards shown, like every other branch;
                         what changes is the noun it is attached to. This page
                         reached the end of what its ORDER can reach, which is
                         not the end of what matches — and saying "for these
                         filters" here was the misattribution. */
                      : endKind === "sortWindow"
                      ? t("jobsPage.endSortWindowTitle", "End of what “newest first” can reach — {{n}} openings shown", { n: fmtCount(shownCount) })
                      : t("jobsPage.endUnknownTitle", "That's the last page for this search")}
                  </p>
                  {endKind === "unconfirmed" ? (
                    /* The server never sent hasMore, so "this is the end" is
                       OUR inference off a count comparison, not its word. Say
                       which of the two this is instead of borrowing the
                       authority of the other. */
                    <p className="text-sm text-muted-foreground mb-2">
                      {t("jobsPage.endUnconfirmedBody", "The board didn't say whether another page exists, so we've stopped here rather than call it the end.")}
                    </p>
                  ) : endKind === "hidden" ? (
                    <p className="text-sm text-muted-foreground mb-2">
                      {t("jobsPage.endHiddenBody", "There's no further page to load, and every posting this one returned is hidden by a filter you set in your browser — the lines above bring them back.")}
                    </p>
                  ) : endKind === "sortWindow" ? (
                    /* THE CAUSE, NAMED, AND THE REMEDY THAT ACTUALLY WORKS.
                       The board could only date-order the closest matches for
                       this search, so the list ends at that window's edge and
                       not at the end of the match set — the count in the header
                       is still true, which is exactly why it has to be said out
                       loud that the two describe different things. The button is
                       the order, not a filter: measured on production
                       2026-09-26, q="nurse" ended after 3 cards under sort=
                       newest and 60 cards with a live "load more" under
                       relevance, and the old card offered only to delete the
                       search term. */
                    <>
                      {/* NO SERVER COUNT IN THIS CARD, and the omission is a
                          rule rather than brevity: every figure here is on the
                          `shownCount` basis (cards rendered), while `total`
                          counts UNGROUPED rows and disagrees with the page on
                          most terminal cards — the card quoted "1,682" three
                          inches under a header reading "Showing 178". The count
                          the reader needs is already in the results summary
                          above, on its own basis and labelled; this sentence
                          only has to say that the ORDER, not the match set, is
                          what ran out. Pinned by a-list-that-ended-in-nothing's
                          SERVER_COUNTS rule. */}
                      <p className="text-sm text-muted-foreground mb-3">
                        {/* SAME RULE AS THE ORDER LINE: the window's size is the
                            server's figure or it is absent. `?? 200` made this
                            card quote a bound no reply had sent. */}
                        {typeof data?.sortScopeRows === "number"
                          ? t("jobsPage.endSortWindowBody", "The board could only put the closest {{n}} matches in date order for this search, so the list stops here rather than at the end of everything that matches. Relevance order pages through more of them.", {
                            n: fmtCount(data.sortScopeRows),
                          })
                          : t("jobsPage.endSortWindowBodyUnbounded", "The board could only put the closest matches it could reach in date order for this search, so the list stops here rather than at the end of everything that matches. Relevance order pages through more of them.")}
                      </p>
                      <div className="flex flex-wrap justify-center gap-2">
                        <Button size="sm" variant="outline" onClick={() => setSearchNewestFirst(false)}>
                          {t("jobsPage.endSortWindowCta", "Sort by relevance instead")}
                        </Button>
                      </div>
                    </>
                  ) : endKind === "unknown" ? (
                    /* NO CAUSE IS NAMED, because the client cannot observe one.
                       This used to assert a deadline — "couldn't finish counting
                       inside its time limit" — and a deadline is only ONE of the
                       reasons the server withholds a count: it also does so when
                       the count RPC errors, when a bounded rescue tier could
                       only publish its own window size, when close matches were
                       appended so no figure describes the page, and when the
                       page itself disproves the count. On the typo-rescue exit
                       nothing times out at all: the tier never counts, and the
                       server publishes a PROVEN FLOOR which the header three
                       inches above renders as "of 60+". So this no longer
                       denies having a count either — that sentence contradicted
                       a number already on the visitor's screen. It states the
                       one thing that is true on every one of those paths. */
                    <p className="text-sm text-muted-foreground mb-2">
                      {t("jobsPage.endUnknownBody", "There's no further page to load for this search. The board didn't publish a count we can stand behind for it, so this card puts no figure on it.")}
                    </p>
                  ) : endKind === "narrow" && endTarget && widenHelp === null ? (
                    <>
                      <p className="text-sm text-muted-foreground mb-3">
                        {t("jobsPage.endNarrowBody", "That's a narrow set of filters. Dropping one widens it — each count below was just measured against your current search:")}
                      </p>
                      {/* The colon above promises counts, so the spinner may
                          only appear while a probe is genuinely in flight —
                          endTarget is the probe's own firing condition, hoisted
                          so this branch reads it rather than guessing from a
                          null. It used to strand permanently: the probe's cache
                          key is built from the filter BODY, which sortMode is
                          not in, so changing the sort nulled widenHelp and then
                          early-returned on an unchanged signature. */}
                      <div className="flex flex-wrap justify-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                      </div>
                    </>
                  ) : endKind === "narrow" && (widenHelp?.length ?? 0) > 0 ? (
                    <>
                      <p className="text-sm text-muted-foreground mb-3">
                        {t("jobsPage.endNarrowBody", "That's a narrow set of filters. Dropping one widens it — each count below was just measured against your current search:")}
                      </p>
                      {/* Same buttons, same key, same measurement as the
                          zero-result rescue: one relaxation each, with the
                          count it really reaches and a "+" when that count hit
                          the server's cap. Only relaxations that beat this
                          page's own total survive the filter that builds them,
                          so a button here always offers more than the visitor
                          already has. */}
                      <div className="flex flex-wrap justify-center gap-2">
                        {(widenHelp ?? []).map((s) => !s.similar ? (
                          <Button key={s.key} size="sm" variant="outline" className="h-auto max-w-full whitespace-normal" onClick={s.clear}>
                            {t("jobsPage.zeroRemove", "Remove {{label}} — {{n}} openings", { label: s.label, n: `${fmtCount(s.count)}${s.capped ? "+" : ""}` })}
                          </Button>
                        ) : (
                          <Button key={s.key} size="sm" variant="outline" onClick={s.clear} className="h-auto max-w-full whitespace-normal" data-similar-search="">
                            {t("boardUi.trySimilarSearch", "Try a similar search: “{{q}}” — {{n}} openings", { q: s.label, n: `${fmtCount(s.count)}${s.capped ? "+" : ""}` })}
                          </Button>
                        ))}
                      </div>
                    </>
                  ) : endKind === "narrow" && widenComplete ? (
                    /* MEASURED, AND NOTHING HELPED — and `widenComplete` is what
                       earns the verb. An empty widenHelp on its own is also what
                       a burst of FAILED probes looks like (invokeBoard resolves
                       {data:null}, so a 429 off the rate budget used to arrive
                       as a count of zero), and what a 2-of-5 sample looks like.
                       Only when every active filter was asked and every probe
                       answered may this say we checked. */
                    <p className="text-sm text-muted-foreground mb-2">
                      {t("jobsPage.endNarrowNoWidener", "We checked each of your filters, and dropping any one of them doesn't reach more postings. A different search term will do more here than a looser filter.")}
                    </p>
                  ) : endKind === "narrow" ? (
                    /* Narrow, but nothing was measured — the probes failed, only
                       some of the filters were asked about, or the Actively
                       hiring chip is on, which no server count can describe.
                       Advice, with no measurement claimed. */
                    <p className="text-sm text-muted-foreground mb-2">
                      {t("jobsPage.endNarrowUnmeasured", "That's a narrow set of filters. Loosening one, or trying a different search term, is where more postings would come from.")}
                    </p>
                  ) : endComplete ? (
                    <p className="text-sm text-muted-foreground mb-2">
                      {t("jobsPage.endBroadBody", "You've seen everything this search reaches. New postings appear here as we re-read each company's feed.")}
                    </p>
                  ) : (
                    /* hasMore:false IS NOT ALWAYS EXHAUSTION. On the company and
                       simple retrievers and the SYMBOL route the server reports
                       it at the edge of a window it will not page past, while
                       its own `total` still names a much larger match set —
                       q="c++" counts 1,682 and stops serving at rank 200. The
                       completeness sentence there contradicted the header on the
                       same screen. This one claims only the paging. */
                    <p className="text-sm text-muted-foreground mb-2">
                      {t("jobsPage.endPagingOnlyBody", "There's no further page to load for this search — which isn't the same as having reached every posting that matches: some searches stop at the edge of what the board can page through.")}
                    </p>
                  )}
                  {/* The scope of the claim, on every branch, and it is
                      deliberately the sourceNote's position rather than a
                      second, cheerier account of how current the catalog is —
                      INCLUDING sourceNote's third clause. Keeping "the rotation
                      runs continuously" while dropping the pointer to the
                      measurement left the reader with an impression of cadence
                      and no way to check it, at a moment when the live p50 is
                      ~62 hours against a 6.7-hour baseline. The clause that
                      makes the rotation sentence honest is the one that hands
                      over the number, so it travels with it.

                      Which scope: only a response that named a count, did not
                      cap it, served rows covering it, confirmed the end itself
                      and was not a close-match rescue may say "everything
                      matching these filters". */}
                  <p className="text-[11px] text-muted-foreground mt-3">
                    {endComplete
                      ? t("jobsPage.endScope", "That's everything matching these filters in the company feeds we track, as of our last read of each one — the rotation runs continuously, and how far behind it is right now is a measurement rather than a promise:")
                      : t("jobsPage.endScopeServed", "That's what we served for this search from the company feeds we track, as of our last read of each one — not necessarily every posting that matches. The rotation runs continuously, and how far behind it is right now is a measurement rather than a promise:")}
                    {" "}
                    <Link to="/ghost-job-index" className="link">
                      {t("jobsPage.endScopeFreshness", "see the live re-check ages")}
                    </Link>
                  </p>
                  {/* Someone who just exhausted a search is the best-qualified
                      person on the site to be offered an alert, and this moment
                      offered nothing at all. One CTA, not two: "Save this
                      search" already sits above the results, and a card with a
                      second, quieter version of it is clutter. Gated on the
                      same condition that gates the save button, because a
                      search with nothing in it is not one the digest can run. */}
                  {(q || activeBoardFilterKeys(filterState).length > 0) && (
                    <div className="mt-4 pt-3 border-t border-border">
                      <p className="text-xs text-muted-foreground mb-2">
                        {t("jobsPage.endAlertHint", "Rather than checking back — we'll email you when new postings match this search.")}
                      </p>
                      <Button size="sm" variant="default" className="gap-1.5" onClick={() => saveCurrentSearch(true)}>
                        <Bell className="w-3.5 h-3.5" />
                        {t("jobsPage.endAlertCta", "Email me new matches")}
                      </Button>
                    </div>
                  )}
                  {/* AND WHEN THE ALERT CANNOT RENDER. The broad ending suppresses
                      wideners on the grounds that the alert is the move here —
                      but an unfiltered browse has no query and no filter keys,
                      so the digest has nothing to watch and that block returns
                      null, leaving a title, a sentence and no control at all:
                      the "dead stop with a sentence on it" this whole card
                      exists to replace. A search box the visitor has not used is
                      the honest next step, and it is one keystroke away. */}
                  {!q && activeBoardFilterKeys(filterState).length === 0 && (
                    <div className="mt-4 pt-3 border-t border-border">
                      <p className="text-xs text-muted-foreground mb-2">
                        {t("jobsPage.endBrowseHint", "Nothing is narrowing this list. A role title or a location reaches parts of the board this page never asked for.")}
                      </p>
                      <Button
                        size="sm"
                        variant="default"
                        className="gap-1.5"
                        onClick={() => {
                          const box = document.getElementById("board-search") as HTMLInputElement | null;
                          box?.scrollIntoView({ behavior: "smooth", block: "center" });
                          box?.focus();
                        }}
                      >
                        <Search className="w-3.5 h-3.5" />
                        {t("jobsPage.endBrowseCta", "Search for a role")}
                      </Button>
                    </div>
                  )}
                  </>
                  )}
                </div>
              )}
            </>
          )}

          </div>
          {/* Pinned below the fixed site header (64px) PLUS the sticky search
              row (~58px) — top-24 sat underneath the search bar and clipped
              the panel's title once the page scrolled. */}
          {onCompanyPage && landerAbout && !detailJob ? (
            // A COMPANY PAGE'S RAIL: about this employer (or, on a board name two
            // hiring systems share, the boards). Not sticky: it is taller than
            // the screen. An opened posting takes its place.
            <div className={`hidden lg:block min-w-0 space-y-3${landerRailShown ? "" : " invisible"}`} data-company-rail={landerRailShown ? "shown" : "settling"}>
              <CompanyLanderRail
                {...landerAbout}
                profile={landerModel!.variant === "zero" ? { ...landerProfile, similar: [] } : landerProfile}
                labelOf={sourceLabel}
                onShowOnly={(s) => setVendor(s)}
              />
            </div>
          ) : (
          <div className="hidden lg:block sticky top-[132px] max-h-[calc(100vh-9rem)] overflow-y-auto rounded-xl border border-border bg-card shadow-lift min-w-0">
            {detailJob ? detailInner : (
              <div className="p-10 text-center text-sm text-muted-foreground">
                {t("jobsPage.paneEmpty", "Select a posting — or use the ↑ ↓ keys to move through the list.")}
              </div>
            )}
          </div>
          )}
          </div>

          <p className="text-[11px] text-muted-foreground mt-10">
            {/* The platform list is INTERPOLATED from ats-vendors.ts, never
                typed out here. It used to be spelled out in this default and
                again in all nine locales — ten copies of one fact, each of
                which goes stale silently the moment a vendor is added. This
                default had already drifted: it named ten platforms and omitted
                Workday, our single largest source. Nobody saw it, because the
                en.json key overrides the default — so the stale copy was
                invisible right up until a missing translation would have
                rendered it. Now there is one list, and it is the one the code
                obeys. */}
            {t("jobsPage.sourceNote", "Sources: companies' own hiring systems, on {{vendors}}. The largest boards are re-checked most often and the rotation runs continuously \u2014 how far behind it is right now is a measurement rather than a promise: the live median and 95th-percentile re-check ages are published on the Ghost Job Index \u2014 and a posting a company takes down leaves the board when the rotation next re-reads that company's feed. A feed that stops responding drops off the board rather than breaking it.", { vendors: SERVING_SOURCE_LIST })}
          </p>
        </div>
      </main>

      {/* THE POSTING ON A PHONE: the listing vocabulary's PostingSheet, a
          Radix dialog (focus moves in and is trapped, Escape and Close both
          close it, the page behind is inert and its scroll locked, focus goes
          back to the card) at z-50 above the site header, with Apply always in
          reach in its footer. On lg+ the same posting renders in the
          split-pane column instead, so the sheet opens only below lg. */}
      <PostingSheet
        job={detailJob}
        open={!!detailJob && !isDesktop}
        onClose={() => closeDetail()}
        onApply={detailJob ? () => applyFrom(detailJob) : undefined}
        onCheckFit={detailJob ? () => checkFit(detailJob) : undefined}
        checkFitBusy={!!detailJob && fitFetching === detailJob.id}
        onToggleSave={detailJob ? () => saveOrOpenTracker(detailJob) : undefined}
        saved={!!detailJob && savedIds.has(detailJob.id)}
        returnFocusTo={lastFocusRef.current}
      >
        {!isDesktop ? renderDetail(true) : null}
      </PostingSheet>

      {/* CHECK FIT, IN PLACE: one click with a résumé the board holds, two
          without (FitCheckPanel). A sheet on a phone, a dialog on a wide screen. */}
      <FitCheckPanel
        job={fitCheckJob ? { id: fitCheckJob.id, title: fitCheckJob.title, company: listingEmployer(fitCheckJob) } : null}
        onClose={closeFitCheck}
        phone={!isDesktop}
        findResume={resolveFitResume}
        onResumeAdded={fitCheckResumeAdded}
        description={fitCheckJob ? (fresh?: boolean) => fitCheckDescription(fitCheckJob, fresh === true) : undefined}
        onScored={fitCheckScored}
        onTailor={(_j, pasted) => { if (fitCheckJob) tailorFromFit(fitCheckJob, pasted); }}
        signedIn={!!session}
        userId={session?.user.id ?? null}
        onFullReport={(_j, resume, pasted) => (fitCheckJob ? fitCheckFullReport(fitCheckJob, resume, pasted) : false)}
        noDescription={!!fitCheckJob && fitCheckNoDescription(fitCheckJob)}
        postingUrl={fitCheckJob ? cleanApplyUrl(fitCheckJob.applyUrl) : null}
        known={fitCheckReturned ?? (fitCheckJob && typeof fits[fitCheckJob.id] === "number"
          ? { kind: "score", pct: fits[fitCheckJob.id] as number, matched: (hits[fitCheckJob.id] ?? []).slice(0, 6), missing: (misses[fitCheckJob.id] ?? []).slice(0, 4) }
          : null)}
        addedNote={t("fitCheck.addedBoardLater", "Close this: every job now shows your fit.")}
      />

      {/* Apply-agent: draft grounded answers to a Greenhouse posting's real
          questions. Human reviews/edits, then applies on the company's own site. */}
      <Dialog open={!!prepareJob} onOpenChange={(o) => { if (!o) setPrepareJob(null); }}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          {prepareJob && (
            <>
              <DialogHeader>
                <DialogTitle>{t("jobsPage.prepTitle", "Prepare your application")}</DialogTitle>
                <DialogDescription>
                  {t("jobsPage.prepSubtitle", "Grounded answers to {{company}}'s real application questions, drawn from your scanned resume. Review and edit each one, then apply on {{company}}'s own site — we never submit for you.", { company: prepareJob.job.company })}
                </DialogDescription>
              </DialogHeader>
              {(() => {
                // Reuse the board's fit tier (same 20/10 thresholds + labels) so
                // the user sees how strong a match this posting is before drafting.
                const fit = fits[prepareJob.job.id];
                if (typeof fit !== "number") return null;
                const tier = fit >= 20 ? "strong" : fit >= 10 ? "possible" : "stretch";
                return (
                  <span
                    className={`inline-flex w-fit text-[11px] px-2 py-0.5 rounded-full font-bold ${tier === "strong" ? "bg-success/10 text-success" : tier === "possible" ? "bg-warning/10 text-warning" : "bg-muted text-muted-foreground"}`}
                    title={t("boardUi.fitScoreTip", "Keyword fit score {{pct}} out of 100: how far this posting's recognised keywords and your résumé overlap, lowered when the posting asks for more years than your résumé shows. It is not the share of the posting's keywords you already have.", { pct: fit })}
                  >
                    {tier === "strong"
                      ? t("jobsPage.matchStrong", "Strong match")
                      : tier === "possible"
                      ? t("jobsPage.matchPossible", "Possible match")
                      : t("jobsPage.matchStretch", "Stretch")}
                  </span>
                );
              })()}
              {prepareJob.alreadyApplied && (
                <div className="rounded-lg border border-warning/40 bg-warning/10 p-2.5 text-[12px] text-warning flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                  {t("jobsPage.prepAlreadyApplied", "You've already marked this posting as applied. Re-applying to the same role can count against you — double-check before you submit again.")}
                </div>
              )}
              <ApplicationAnswers
                resumeText={fitResume.current}
                jobTitle={prepareJob.job.title}
                jobCompany={prepareJob.job.company}
                jobDescription={prepareJob.description}
                jobId={prepareJob.job.id}
                jobCategory={prepareJob.job.category}
                experienceBand={prepareJob.job.experienceBand}
                autoStart
              />
              <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border/60 pt-4">
                <Button size="sm" variant="outline" className="gap-1.5" disabled={tailoredLoading} onClick={openTailoredOrDraft}>
                  {tailoredLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  {keptWritingOfOpenJob(keptResumes)
                    ? t("jobsPage.tailorResumeOpen", "Open your tailored résumé")
                    : t("jobsPage.tailorResume", "Tailor my résumé for this role")}
                </Button>
                {keptWritingOfOpenJob(keptResumes) && (
                  <Button size="sm" variant="ghost" className="gap-1.5" disabled={tailoredLoading} onClick={() => void tailorForRole()}>
                    <RefreshCw className="w-3.5 h-3.5" /> {t("jobsPage.tailorResumeAgain", "Tailor it again")}
                  </Button>
                )}
                <Button size="sm" variant="outline" className="gap-1.5" disabled={coverLoading} onClick={openCoverOrDraft}>
                  {coverLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
                  {keptWritingOfOpenJob(keptLetters)
                    ? t("jobsPage.coverLetterOpen", "Open your cover letter")
                    : t("jobsPage.coverLetter", "Draft a cover letter")}
                </Button>
                <Button size="sm" variant="outline" className="gap-1.5" disabled={coachLoading} onClick={prepInterview}>
                  {coachLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Target className="w-3.5 h-3.5" />}
                  {t("jobsPage.prepInterview", "Prep interview questions")}
                </Button>
                <a
                  href={prepareJob.job.applyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => { trackApply(prepareJob.job); void promoteApplied(prepareJob.job); void verifyJob(prepareJob.job); }}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                >
                  {t("jobsPage.apply", "Apply on {{company}}'s site", { company: prepareJob.job.company })}
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {(tailoredOpen || tailoredContent) && (
        <Suspense fallback={null}>
          <TailoredResumeModal
            isOpen={tailoredOpen}
            onClose={() => setTailoredOpen(false)}
            content={tailoredContent}
            isLoading={tailoredLoading}
          />
        </Suspense>
      )}

      <Dialog open={coverOpen} onOpenChange={(o) => { if (!o) setCoverOpen(false); }}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("jobsPage.coverTitle", "Your cover letter")}</DialogTitle>
            <DialogDescription>{t("jobsPage.coverSubtitle", "Grounded in your résumé for this role — review and edit before you send. We never invent experience you don't have.")}</DialogDescription>
          </DialogHeader>
          {coverLoading && (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" /> {t("jobsPage.coverLoading", "Writing your cover letter…")}
            </div>
          )}
          {!coverLoading && coverText && (
            <div className="space-y-3">
              <p className="text-[13px] text-foreground whitespace-pre-wrap leading-relaxed">{coverText}</p>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5 w-fit"
                  onClick={() => navigator.clipboard?.writeText(coverText).then(() => toast({ title: t("jobsPage.copied", "Copied") }))}
                >
                  <Copy className="w-3.5 h-3.5" /> {t("jobsPage.copyCoverLetter", "Copy cover letter")}
                </Button>
                {prepareJob && (
                  <Button size="sm" variant="ghost" className="gap-1.5 w-fit" onClick={() => void draftCoverLetter()}>
                    <RefreshCw className="w-3.5 h-3.5" /> {t("applyAnswers.draftAgain", "Draft again")}
                  </Button>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={coachOpen} onOpenChange={(o) => { if (!o) setCoachOpen(false); }}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("jobsPage.coachTitle", "Likely interview questions")}</DialogTitle>
            <DialogDescription>{t("jobsPage.coachSubtitle", "Grounded in your résumé for this role — practice these before you apply, so the interview isn't the first time you answer them.")}</DialogDescription>
          </DialogHeader>
          {coachLoading && (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" /> {t("jobsPage.coachLoading", "Preparing your questions…")}
            </div>
          )}
          {!coachLoading && coachQuestions && (
            <div className="space-y-2.5">
              {coachQuestions.map((qq, i) => (
                <div key={i} className="rounded-lg border border-border/60 bg-background p-2.5">
                  {qq.category && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-primary/10 text-primary">{qq.category}</span>
                  )}
                  <p className="text-[13px] font-medium text-foreground mt-1">{qq.question}</p>
                  {qq.whyAsked && (
                    <p className="text-[11px] text-muted-foreground mt-1">
                      <span className="font-medium">{t("jobsPage.coachWhy", "Why they ask:")}</span> {qq.whyAsked}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {showTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          className="fixed bottom-20 lg:bottom-6 right-4 z-40 rounded-full border border-border bg-card/95 backdrop-blur px-3 py-2 text-xs shadow-lg hover:border-primary/50 transition-colors"
          aria-label={t("jobsPage.backToTop", "Back to top")}
        >
          ↑ {t("jobsPage.backToTop", "Back to top")}
        </button>
      )}
      <JobsCommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} actions={paletteActions} />
      <ShortcutsOverlay open={helpOpen} onClose={() => setHelpOpen(false)} />
      {/* Compare tray: fixed bar while picking; side-by-side sheet on open.
          Every compared field is data already on the client — nothing fetched. */}
      {/* The tray stays mounted under the open sheet, so the sheet's focus
          return has its Compare button to land on (S14X-175). */}
      {compareIds.length > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 rounded-full border border-border bg-card shadow-lg px-4 py-2">
          <span className="text-sm text-foreground font-medium">
            {t("jobsPage.compareCount", "Comparing {{n}} of 3", { n: compareIds.length })}
          </span>
          <button
            ref={compareButtonRef}
            onClick={() => { trackBoard("compare_open", { n: compareIds.length }); setCompareOpen(true); }}
            disabled={compareIds.length < 2}
            className="rounded-full bg-primary text-primary-foreground text-sm font-semibold px-3 py-1 disabled:opacity-50"
          >
            {t("jobsPage.compareOpen", "Compare")}
          </button>
          <button onClick={() => setCompareIds([])} className="text-sm text-muted-foreground hover:text-foreground">
            {t("jobsPage.compareClear", "Clear")}
          </button>
        </div>
      )}
      {/* THE SHEET IS A DIALOG (S14X-175): a plain div had no role, no name,
          no focus move and a close mark with no accessible name. Radix
          supplies the role, aria-modal, the focus trap, Escape and the focus
          return; its own close button is named "Close". */}
      <Dialog open={compareOpen} onOpenChange={(o) => { if (!o) setCompareOpen(false); }}>
        <DialogContent
          data-compare-dialog=""
          className="max-w-4xl w-[calc(100vw-2rem)] max-h-[85vh] overflow-auto p-5"
          onCloseAutoFocus={(e) => { e.preventDefault(); compareButtonRef.current?.focus(); }}
        >
          {compareOpen && (
            <>
            <DialogHeader className="mb-2 pr-8">
              <DialogTitle className="text-base font-bold text-foreground">{t("jobsPage.compareTitle", "Side by side")}</DialogTitle>
              <DialogDescription className="sr-only">{t("boardUi.compareDescription", "The postings you picked, compared on what the board already holds for each.")}</DialogDescription>
            </DialogHeader>
            <div
              className="grid gap-3 grid-cols-1 sm:[grid-template-columns:var(--cmp-cols)]"
              style={{ "--cmp-cols": `repeat(${Math.min(compareIds.length, 3)}, minmax(220px, 1fr))` } as React.CSSProperties}
            >
              {compareIds.map((id) => {
                const j = jobs.find((x) => x.id === id);
                if (!j) return null;
                const f = fits[id];
                const hh = j.token ? curveByToken[j.token] : undefined;
                // The card's own age rule (S14X-252): none for a system that
                // re-dates on edit, none for an undated posting.
                const age = cardAgeText(t, j);
                return (
                  <div key={id} className="rounded-xl border border-border p-3 min-w-0">
                    <p className="text-sm font-semibold text-foreground leading-tight">{j.title}</p>
                    <p className="text-[12px] text-muted-foreground mb-2" title={displayLocation(j.location).raw ?? undefined}>
                      {j.company}{displayLocation(j.location).text ? ` · ${displayLocation(j.location).text}` : ""}
                    </p>
                    <ul className="space-y-1.5 text-[12px] text-muted-foreground">
                      {typeof f === "number" && (
                        <li><span className="text-foreground font-semibold">{f}%</span> {t("jobsPage.compareFit", "keyword fit")}</li>
                      )}
                      {(hits[id]?.length ?? 0) > 0 && (
                        <li>{t("jobsPage.matchedKeywords", "You already have:")} {hits[id]!.slice(0, 4).join(", ")}</li>
                      )}
                      {(misses[id]?.length ?? 0) > 0 && (
                        <li>{t("jobsPage.missingKeywords", "Missing from your resume:")} {misses[id]!.slice(0, 4).join(", ")}</li>
                      )}
                      {j.salary && <li>{j.salary}</li>}
                      {/* THE THIRD SURFACE THAT PRINTS A POSTING'S OWN WORK
                          MODE, and it had no provenance line: a count-based
                          guard asserting "both surfaces" was green while this
                          one printed the mode bare. Same sentence, same key. */}
                      {j.workMode && (
                        <li title={t("jobsPage.workModeProvenance", "Work mode as the employer states it — the option they chose in their own hiring system, or their own words on the posting: its title, its location or its department. Where those disagree, or where none of them states a mode, the posting shows none: silence is never read as on-site.")}>
                          {t(`jobsPage.workMode.${j.workMode}`, j.workMode)}
                        </li>
                      )}
                      {isEmploymentType(j.employmentType) && (
                        <li>{t(`jobsPage.employmentType.${j.employmentType}`, EMPLOYMENT_TYPE_FALLBACK[j.employmentType])}</li>
                      )}
                      {j.agency === true && (
                        <li>{t("jobsPage.agencyBadge", "Staffing agency")}</li>
                      )}
                      {appliedIds.has(id) && (
                        <li className="text-success">✓ {t("jobsPage.appliedBadge", "Applied")}</li>
                      )}
                      {(() => {
                        const ctx = j.token ? compareCtx[employerCtxKey(j.token, postingSource(j))] : undefined;
                        if (!ctx) return null;
                        return (
                          <>
                            {/* A headcount prints with the date it was true or not at all (D11). */}
                            {datedHeadcount(ctx) && (
                              <li>{t("jobsPage.employerCtx.employees", "≈{{n}} employees ({{basis}})", {
                                n: fmtCount(datedHeadcount(ctx)!.n),
                                basis: ctx.employeeBasis === "yc_self_reported"
                                  ? t("jobsPage.intel.basisYc", "YC profile")
                                  : t("jobsPage.intel.basisPr", "public records"),
                              })}{" · "}{t("jobsPage.intel.asOf", "as of {{date}}", { date: datedHeadcount(ctx)!.asOf })}</li>
                            )}
                            {ctx.ticker && ctx.revenue != null && (
                              <li>
                                {/* The card's own sentence (S14X-196): the
                                    filing's currency and fiscal year, never a
                                    dollar sign on a euro figure. */}
                                {t("jobsPage.employerCtx.publicCo", "Public company ({{ex}}: {{tk}}) — {{rev}} revenue FY{{y}}", {
                                  ex: ctx.exchange, tk: ctx.ticker, rev: fmtMoney(ctx.revenue, ctx.currency, i18n.language), y: ctx.fyYear,
                                })}
                                {ctx.netIncome != null && (
                                  <span className={ctx.netIncome > 0 ? " text-success" : " text-destructive"}>
                                    {" "}· {ctx.netIncome > 0 ? t("jobsPage.employerCtx.profitable", "profitable") : t("jobsPage.employerCtx.unprofitable", "operating at a loss")}
                                  </span>
                                )}
                              </li>
                            )}
                          </>
                        );
                      })()}
                      {age !== null && <li data-compare-age="">{age}</li>}
                      {/* THE COMPARISON IS WHERE A SILENT THIRD STATE DOES THE
                          MOST DAMAGE: two employers side by side, one carrying
                          the green line and the other carrying nothing, with no
                          way for the reader to tell "we watched and found
                          nothing" from "we have never been able to watch". Both
                          are stated here, and the unknown line is deliberately
                          neutral-toned rather than a warning — it is a fact
                          about our record. */}
                      {gatedVerdict(hh) === "closes" && (
                        <li className="text-success">{t("jobsPage.verdictTakedownsObserved", "we watched {{n}} of its roles come off the board and stay off", { n: hh!.filled_roles_90d ?? 0 })}</li>
                      )}
                      {/* A record the gate withholds: held, not printed, and
                          said with the gate's reason rather than as "no record". */}
                      {hh && withheldReason(hh) !== null && (
                        <li className="text-muted-foreground" data-hh-withheld={withheldReason(hh) ?? undefined}>{t("jobsPage.verdictRecordWithheld", "we hold a closure record for this employer: {{why}}", { why: withheldWhy(hh) })}</li>
                      )}
                      {/* `hh &&`, not `!healthPending`: a row is the evidence
                          that we asked about this employer and got an answer.
                          Without one — batch in flight, token past the cap, or
                          a posting with no token — there is no employer to
                          speak about, and the compare drawer stays silent for
                          the same reason the card slot does. */}
                      {hh && gatedVerdict(hh) === "unknown" && withheldReason(hh) === null && (
                        <li className="text-muted-foreground">{t("jobsPage.verdictNoRecord", "we hold no closure record for this employer, so we cannot say either way — that can be a board bigger than one visit can read, where no closure of theirs is observable to us, or an employer who took nothing down while we watched")}</li>
                      )}
                      {/* THE GROWTH ROW, side by side. Both of OUR dates and
                          both counts travel with the rate, so two employers'
                          rises are compared on the same window; an unread
                          reading is a neutral line naming our gap, and needs
                          a row for the same reason the closure line does. */}
                      {(() => {
                        const cg = growthOf(j.token);
                        const cgv = growthVerdict(cg);
                        if (cg && cgv === "grew") return <li className="text-success">{t("jobsPage.verdictGrew", "its board served {{latest}} roles on {{latestDay}} against {{baseline}} on {{baselineDay}} — {{pct}}% more, counted from our own daily observation", growthFigures(cg))}</li>;
                        if (cg && cgv === "unknown") return <li className="text-muted-foreground">{t("jobsPage.verdictGrowthUnread", "we could not read its posting rate — {{reason}}", { reason: growthWhy(growthUnknownReason(cg)) })}</li>;
                        return null;
                      })()}
                      {hh && relistCaution(hh) && (
                        <li className="text-warning">{t("jobsPage.verdictChurnFloor", "{{n}} roles we watched come down came back under the same posting or had another posting with the same title live when they came down", { n: hh.relisted_roles_90d ?? 0 })}</li>
                      )}
                      {/* The pace, where the record can carry it. A share at a
                          fixed horizon, never a midpoint drawn from a window
                          that cannot contain one.

                          THE INTERVAL TRAVELS WITH THE NUMBER. This drawer is
                          the most decision-adjacent surface on the page — two
                          employers side by side — and it was the one printing a
                          bare percentage whose interval can be fifteen points
                          wide, with no coverage qualifier, while the detail
                          panel printed the same number with both. A comparison
                          made on the point estimates of two overlapping
                          intervals is a comparison of noise. */}
                      {fillShareStatable(hh) && (
                        <li>
                          {t("jobsPage.compareFillRateBounded", "up to {{pct}}% of its roles come down for good within {{d}}d ({{lo}}–{{hi}}%)", { pct: asPct(hh!.fill_rate_14), d: URGENT_FILL_MAX_DAYS, lo: asPct(hh!.fill_rate_14_lo), hi: asPct(hh!.fill_rate_14_hi) })}
                          {coverageBand(hh!.dated_coverage) === "qualified" && (
                            <> {t("jobsPage.fillCoverageQualifierClause", "(across the {{pct}}% of its roles that carry the company's own posting date)", { pct: asPct(hh!.dated_coverage) })}</>
                          )}
                        </li>
                      )}
                    </ul>
                    <button
                      onClick={() => { setCompareOpen(false); void openDetail(j); }}
                      className="mt-3 w-full rounded-lg bg-primary text-primary-foreground text-[12px] font-semibold py-1.5 hover:bg-primary/90"
                    >
                      {t("jobsPage.compareView", "View & apply")}
                    </button>
                  </div>
                );
              })}
            </div>
            </>
          )}
        </DialogContent>
      </Dialog>
      {/* NEW JOBS BY EMAIL, NO ACCOUNT (2026-12-06, JobAlertSignup.tsx): the
          view's own filters, for a reader with no saved searches to keep. */}
      {/* SHARE THIS SEARCH (2026-12-08): any reader, once a search or filter is set. */}
      {(q.trim() || category || company || country || workMode || location.trim()) && (
        <div className="container mt-10">
          <ShareSearchLink />
        </div>
      )}
      {!session && (() => {
        const { params, label } = boardAlert();
        return (
          <div className="container mt-10">
            <JobAlertSignup params={params} label={label} page={typeof window === "undefined" ? "/jobs" : window.location.pathname} />
          </div>
        );
      })()}
      {/* THE SAME ALERT, IN PLACE (growth round 4): what a signed-out Save
          search, "Alert me" or Watch opens instead of the sign-in page. */}
      {!session && (
        <Dialog open={alertDialogOpen} onOpenChange={setAlertDialogOpen}>
          {/* Named and described by the alert's own heading and lede, rendered
              as the dialog's Title and Description (review L1); counted as
              its own surface, "shown" when it opens (review L2). */}
          <DialogContent className="max-w-lg p-0 overflow-hidden">
            {(() => {
              const { params, label } = boardAlert();
              return (
                <JobAlertSignup
                  params={params}
                  label={label}
                  surface="dialog"
                  inDialog={{ Heading: DialogTitle, Description: DialogDescription }}
                  note={alertUncarried.length > 0
                    ? t("jobsPage.alertCannotCarry", "This alert can't include: {{filters}}. It may email you roles this page leaves out.", { filters: alertUncarried.join(", ") })
                    : undefined}
                  page={typeof window === "undefined" ? "/jobs" : window.location.pathname}
                />
              );
            })()}
          </DialogContent>
        </Dialog>
      )}
      {/* CRAWL18B-4: the bake's posting-page and field links, drawn again for the rendered page. */}
      <BoardLanderLinks field={landerCategory ?? null} token={landerCompany && !landerCollision ? landerCompany : null} />
      {/* Older roles still open (31-90 days, its own list; never in the search above): job-board .112. */}
      {landerCompany && !landerCollision && <OlderRolesStillOpen companyToken={landerCompany} />}
      {/* Lander hub: other companies hiring in this company's dominant field, only
          where the lander does not show them already (rail, phone list, empty
          state): companies round 17, the same six were drawn twice. */}
      {landerCompany && !landerCollision ? (() => {
        // The results column's state, as the list's own chain decides it above.
        const similarFoot = similarFootPlacement(landerModel, { postingOpen: !!detailJob, results: loading ? "loading" : error || jobs.length === 0 ? "none" : "list" });
        return similarFoot ? <div className={similarFoot === "desktop" ? "hidden lg:block" : "lg:hidden"}><SimilarCompanies companyToken={landerCompany} /></div> : null;
      })() : null}
      <Footer />
    </div>
  );
}
