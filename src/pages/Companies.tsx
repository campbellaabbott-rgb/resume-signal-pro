// /companies — the human half of the directory. The crawler half is a
// prerendered A–Z page (prerender-seo.mjs) linking every company page, built
// because 387 of them sat in the sitemap linked from no page at all. This
// React page takes over after hydration: the board's live top employers plus
// the full count, each linking into the board filtered to that employer.
//
// THE DIRECTORY'S OWN WORDS (design spec 5.7, 2026-10-12): every figure is
// formatted in the reader's language and every string reads from the company
// shard in all nine languages. "Verified" is gone from the title: a board is
// read from the employer's own hiring system, which is the claim this page can
// stand behind.
//
// NOT "NO AGGREGATORS". The list includes USAJOBS, which the company page
// itself calls a federal listing site, not an employer
// (usajobs-is-a-listing-site-not-an-employer.test.tsx), and staffing-agency
// boards, so the intro says whose systems these are instead of a blanket
// "no aggregators, no reposts".
//
// THE DIRECTORY A SEEKER LEARNS FROM (feat/1227-companies-insights). Under
// the dated list sit what each board's newest dated open roles say -- field,
// countries, work mode, stated pay, the staffing flag
// (get_company_directory_facts, 20261227150000) -- whether its board grew
// (get_company_growth: only "grew" is ever said), its newest layoff filing
// (get_employer_layoff_filings, in the board's own chip), and, on request,
// the per-employer reads the company page makes (CompanyDetails). Filters,
// sort, a field mode that asks the server for the boards hiring most in one
// field, and an at-a-glance strip over the boards read so far. Every figure
// says its basis; a fact a reader did not answer prints nothing.
//
// EVERY COUNT IS DATED. The heading's board count and each row's open roles
// come from the board's last count pass (the reply's refreshedAt), and the
// page says when that was. A reply that carries no such time prints no
// counts at all: names only.
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { SEO } from "@/components/seo/SEO";
import { ago as fmtAgo, count as fmtCount } from "@/lib/format";
import { tPlural } from "@/lib/company/plural";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { invokeJobBoard } from "@/lib/invoke-job-board";
import { boardBudgetRefusal, markBoardBudgetRefused, readBoardBudgetRefusal, useBoardBudgetRefusal } from "@/lib/board-budget";
import { BoardBudgetNotice } from "@/components/jobs/BoardBudgetNotice";
import { COMPANY_SCOPE_MAX } from "@/lib/company-scope";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Info, LayoutGrid, SearchX, Table2 } from "lucide-react";
import { isCollidedToken } from "@/lib/board-collisions";
import { useEmployerLayoffFilings } from "@/components/jobs/LayoffFilingLine";
import { CompanyCard } from "@/components/companies/CompanyCard";
import { ActiveFilterChips, CompanySearch, DirectoryControls, NoMatchSuggestions, focusAfterEmpty } from "@/components/companies/DirectoryControls";
import { DirectoryInsights } from "@/components/companies/DirectoryInsights";
import { KnownEmployers } from "@/components/companies/KnownEmployers";
import { CategoryRails } from "@/components/companies/CategoryRails";
import { buildRails, railCandidates } from "@/components/companies/category-rails";
import { KNOWN_CATEGORIES, WELL_KNOWN, type KnownCategory } from "@/components/companies/well-known";
import { DirectoryGlance } from "@/components/companies/DirectoryGlance";
import { DirectoryTable } from "@/components/companies/DirectoryTable";
import { CompanyLetterNav } from "@/components/companies/CompanyLetterNav";
import { CompareTray } from "@/components/companies/CompareTray";
import { CompareContext, type CompareApi } from "@/components/companies/TileActions";
import { COMPARE_MAX, COMPARE_NAME_PARAM, COMPARE_PARAM, compareKey, compareSubjectPending, planArrival, readStoredCompare, readStoredKept, toggleCompare, writeStoredCompare, writeStoredKept } from "@/components/companies/compare-model";
import { useBoardCounts, useBoardGrowth, useDirectoryFacts, useFieldBoards } from "@/components/companies/use-directory-facts";
import { getVisitorId, postTrackEvent } from "@/lib/track-transport";
import {
  DIRECTORY_PAGE, GROWTH_WINDOW_DAYS, NO_FILTERS, OPEN_WINDOW_DAYS, activeFilters, countryOptions, matchesWithout, factFiltersActive, filtersActive, fold, glanceOf, distinctViews, openCountTokens, resolveKnown, rowMatches, sortRows, sumCounts, sumFacts, type TileCount,
  type DirectoryField, type DirectoryFilters, type DirectoryRow, type DirectorySort, type RowView,
} from "@/components/companies/directory-model";

// `open` — the SERVABLE per-employer count, under BOTH serving predicates
// (not withdrawn, dated inside the last 30 days: migration 20260909214000).
//
// THIS SHAPE IS NOT A STYLE CHOICE AND IT IS NOT BoardResponse's. It is
// hand-written here, and that is exactly why this page kept rendering
// `count.toLocaleString()` after the board stopped sending `count` at all —
// tsc had nothing to compare it against. `count` is deliberately absent below
// so that re-adding a read of it is a compile error on this page too.
//
// OPTIONAL: a facet pass written before that migration carries no servable
// number, and then this row prints the employer's name alone rather than a
// figure the page it links to would contradict.
// `tokens` — present only where the row IS a group: mergeCompanyFacet folds an
// employer's sub-boards into one row and SUMS `open` across them, and the
// board's `company` filter takes the comma-joined group (same contract as
// scopeTokensOf on /jobs). Linking the primary token alone printed a sum the
// destination could not serve.
interface CompanyChip { token: string; name: string; open?: number; tokens?: string[] }

/** The scope a row's `open` was summed over — the whole group when the server
 *  sent one, the single token otherwise — and whether the link can CARRY it.
 *
 *  The /jobs lander keeps at most COMPANY_SCOPE_MAX tokens of a `?company=`
 *  list, so a group past that is cut at the destination, silently: the row
 *  would print a sum over N boards above a link that serves the first 12.
 *  The link is cut HERE instead, where it can be said, and `complete` tells
 *  the row whether its figure still describes what the link serves. It does
 *  not when the group was cut — and a number that describes a different
 *  scope than the one under it is withheld, not printed. Exported so the
 *  guard can walk it. */
export function companyRowScope(c: { token: string; tokens?: string[] }): { tokens: string[]; complete: boolean } {
  const group = Array.isArray(c.tokens) && c.tokens.length > 1
    ? c.tokens.filter((t): t is string => typeof t === "string" && t !== "")
    : [c.token];
  const tokens = group.slice(0, COMPANY_SCOPE_MAX);
  return { tokens, complete: tokens.length === group.length };
}
/** The tokens the row links — the group, cut to what the lander keeps. */
export function companyLinkScope(c: { token: string; tokens?: string[] }): string[] {
  return companyRowScope(c).tokens;
}

/** Well-known tiles shown first, and how many more each "show more" adds. */
const KNOWN_FIRST = 12;
/** The sector a link may open the well-known rail on (companies round 18: the company page's sector peers link here). */
const SECTOR_PARAM = "sector";
const KNOWN_STEP = 24;
/** How long after a twice-failed read the page asks once more by itself. */
const QUIET_RETRY_MS = 15_000;
/** Entries read past the shown tiles, so one skipped for having no open role leaves no hole. */
const KNOWN_SPARE = 4;

/** The heading's one accent: the formatted figure inside a translated sentence, in the gradient. */
function accentFigure(sentence: string, figure: string) {
  const at = sentence.indexOf(figure);
  if (at < 0) return sentence;
  return (
    <>
      {sentence.slice(0, at)}
      <span className="text-gradient tabular-nums">{figure}</span>
      {sentence.slice(at + figure.length)}
    </>
  );
}

/**
 * Where the other category rails will stand: tells the page when that place
 * nears the screen (600 px ahead), so their reads wait until then. Without
 * IntersectionObserver it says so at once.
 */
function RailsSentinel({ onNear }: { onNear: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const near = useRef(onNear);
  near.current = onNear;
  useEffect(() => {
    if (typeof IntersectionObserver !== "function" || !ref.current) { near.current(); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); near.current(); } }, { rootMargin: "600px 0px" });
    io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  return <div ref={ref} aria-hidden="true" data-rails-sentinel="" />;
}

export default function Companies() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || "en";
  const [companies, setCompanies] = useState<CompanyChip[]>([]);
  const [openBoards, setOpenBoards] = useState<number | null>(null);
  const [openRoles, setOpenRoles] = useState<number | null>(null);
  const [countedAt, setCountedAt] = useState<string | null>(null);
  // A board-budget refusal rendered as an empty list read as "no companies";
  // it is the board pausing this connection, and the notice says so.
  const budgetRefusal = useBoardBudgetRefusal();
  // A FAILED READ SAYS SO (2026-12-21). It was swallowed, and the intro's "The
  // largest boards are below." stood over nothing, with no way to ask again.
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [filters, setFilters] = useState<DirectoryFilters>(NO_FILTERS);
  const [field, setField] = useState<DirectoryField | "">("");
  const [sort, setSort] = useState<DirectorySort>("open");
  const [limit, setLimit] = useState(DIRECTORY_PAGE);
  const [factsAttempt, setFactsAttempt] = useState(0);
  const [knownLimit, setKnownLimit] = useState(KNOWN_FIRST);
  // The sector rail over the tiles; "" shows every sector.
  const [knownCategory, setKnownCategory] = useState<KnownCategory | "">("");
  // The directory below as cards (default) or as a table for comparing.
  const [view, setView] = useState<"cards" | "table">("cards");
  // COMPARE (round 11): up to COMPARE_MAX rows, in the order chosen; their facts are read at render.
  const [compare, setCompare] = useState<DirectoryRow[]>([]);
  // What the comparison just did, said once in a status region present from
  // the first render (round 13, r12 review L5: it mounted with the list, so an
  // arrival said in the same render could be missed). `n` gives each saying
  // its own node, so the same sentence twice is heard twice.
  const [said, setSaid] = useState<{ text: string; n: number }>({ text: "", n: 0 });
  const setCompareSaid = (text: string) => setSaid((x) => ({ text, n: x.n + 1 }));
  // A company that arrived from its own page while the comparison was full,
  // kept for when a place frees (round 13, r12 review L4).
  const keptEffectRan = useRef(false);
  const [compareKept, setCompareKept] = useState<{ row: DirectoryRow; fromFacts: boolean } | null>(null);
  // Round 12: companies brought in from their own page or this tab's last
  // comparison that the list does not carry; their open figure is the facts
  // reader's own count (compare-model seedCompare).
  const [compareFromFacts, setCompareFromFacts] = useState<ReadonlySet<string>>(new Set());
  const [searchParams, setSearchParams] = useSearchParams();
  // ?sector=<sector> (companies round 18): a company page's "See every
  // well-known employer in <sector>" link opens the sector rail on that
  // sector and brings the well-known employers into view. Anything else in
  // the parameter is ignored.
  // The parameter is dropped once applied (review L8), so choosing another
  // sector or reloading does not bring it back; the scroll waits for the
  // section, which mounts only once the list has loaded (review M1).
  const sectorAsked = searchParams.get(SECTOR_PARAM);
  const sectorScrollPending = useRef(false);
  useEffect(() => {
    if (!sectorAsked) return;
    if ((KNOWN_CATEGORIES as readonly string[]).includes(sectorAsked)) {
      setKnownCategory(sectorAsked as KnownCategory);
      setKnownLimit(KNOWN_FIRST);
      sectorScrollPending.current = true;
    }
    const next = new URLSearchParams(searchParams);
    next.delete(SECTOR_PARAM);
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sectorAsked]);
  // The comparison is written back to this tab's storage only once it has
  // been seeded from it: an empty first render must not erase it.
  const compareSeeded = useRef(false);
  const compareApi: CompareApi = useMemo(() => ({
    has: (token) => compare.some((r) => compareKey(r) === token),
    toggle: (row) => {
      // From the list as it is now, so two quick presses in one render both count.
      let next = toggleCompare(compare, row);
      setCompare((list) => (next = toggleCompare(list, row)).list);
      setCompareSaid(next.refused
        ? t("companyProfile.directory.compareFull", "You can compare up to {{max}} companies. Remove one first.", { max: fmtCount(COMPARE_MAX, { lng: lang }) })
        : next.added
          ? t("companyProfile.directory.compareAdded", "{{company}} added to the comparison", { company: row.name })
          : t("companyProfile.directory.compareRemoved", "{{company}} removed from the comparison", { company: row.name }));
    },
    full: compare.length >= COMPARE_MAX,
  }), [compare, t, lang]);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    if (boardBudgetRefusal()) return;
    invokeJobBoard({ body: { action: "list", limit: 1, includeFacets: true } })
      .then(async ({ data, error }) => {
        if (cancelled) return;
        if (error) {
          const refused = await readBoardBudgetRefusal(error);
          if (refused) markBoardBudgetRefused(refused);
          else if (!cancelled) setFailed(true);
          return;
        }
        // NEVER companiesCount. That is the length of the UNFILTERED
        // company_token grouping — the array the orphan prune DELETES by, which
        // is why it is left unfiltered — so it counts boards whose every
        // posting has been withdrawn or has aged out of the 30-day window. This
        // page's H1 says "hiring now" over it. companiesOpenCount is boards
        // with at least one OPEN posting, taken in the same pass under the same
        // two rules as the openings count every other surface publishes.
        //
        // Absent (an older cached pass) means NOT MEASURED, so the heading
        // drops its number rather than falling back to the larger one.
        const d = data as { companies?: CompanyChip[]; companiesOpenCount?: number; totalAllCompanies?: number; refreshedAt?: string | null } | null;
        if (!Array.isArray(d?.companies)) setFailed(true);
        else setCompanies(d.companies.filter((c) => c?.token && c?.name));
        if (typeof d?.companiesOpenCount === "number" && d.companiesOpenCount > 0) setOpenBoards(d.companiesOpenCount);
        // The board's live openings, the same figure /jobs prints beside companiesOpenCount.
        if (typeof d?.totalAllCompanies === "number" && d.totalAllCompanies > 0) setOpenRoles(d.totalAllCompanies);
        if (typeof d?.refreshedAt === "string" && Number.isFinite(Date.parse(d.refreshedAt))) setCountedAt(d.refreshedAt);
      })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [attempt]);

  // The date the counts are true as of; without one no count is printed.
  const counted = countedAt ? fmtAgo(countedAt, { lng: lang }) : "";

  // The list's rows. A row's figure is printed ONLY WHEN THE LINK SERVES THE
  // WHOLE GROUP `open` was summed over, and only under the count's date; a cut
  // group prints the name alone.
  const listRows: DirectoryRow[] = useMemo(() => companies.map((c) => {
    const scope = companyRowScope(c);
    return {
      token: c.token,
      name: c.name,
      scope: scope.tokens,
      // The link carries the scope the figure was summed over (companyLinkScope).
      href: `/jobs?company=${encodeURIComponent(companyLinkScope(c).join(","))}`,
      open: counted && typeof c.open === "number" && companyRowScope(c).complete ? c.open : null,
      group: scope.tokens.length > 1,
      collided: scope.tokens.some((tok) => isCollidedToken(tok)),
    };
  }), [companies, counted]);
  const nameOf = useMemo(() => new Map(companies.map((c) => [c.token, c.name] as const)), [companies]);

  // COMPARE ARRIVES WITH THE READER (round 12): this tab's last comparison,
  // then the company whose page sent them here (?compare=<token>&name=),
  // seeded once the list has answered so each is matched to its own row.
  // The address loses the parameter at once, so a reload or Back does not
  // add the company again after the reader removed it.
  useEffect(() => {
    if (compareSeeded.current || companies.length === 0) return;
    compareSeeded.current = true;
    const stored = readStoredCompare(typeof window !== "undefined" ? window.sessionStorage : null);
    const asked = (searchParams.get(COMPARE_PARAM) ?? "").trim();
    const askedName = (searchParams.get(COMPARE_NAME_PARAM) ?? "").trim();
    // A board anywhere in a group belongs to the group's row, even past the cut scope (review M1).
    const groupTokens = new Map<string, string>();
    for (const c of companies) for (const tok of c.tokens ?? []) if (tok && !groupTokens.has(tok)) groupTokens.set(tok, c.token);
    const storedKept = readStoredKept(typeof window !== "undefined" ? window.sessionStorage : null);
    const plan = planArrival({ stored, asked, askedName, listRows, collided: isCollidedToken, groupOf: (tok) => groupTokens.get(tok) ?? null, storedKept });
    if (asked) {
      const next = new URLSearchParams(searchParams);
      next.delete(COMPARE_PARAM);
      next.delete(COMPARE_NAME_PARAM);
      setSearchParams(next, { replace: true });
    }
    if (plan.rows.length > 0) {
      setCompare(plan.rows);
      setCompareFromFacts(plan.fromFacts);
    }
    setCompareKept(plan.kept);
    // A kept company already compared, or no longer listed, waits no more.
    writeStoredKept(typeof window !== "undefined" ? window.sessionStorage : null, plan.kept?.row ?? null);
    if (plan.said === "kept") setCompareSaid(t("companyProfile.directory.compareKept", "You can compare up to {{max}} companies. {{company}} is kept: add it once you remove one.", { max: fmtCount(COMPARE_MAX, { lng: lang }), company: plan.name }));
    else if (plan.said === "already") setCompareSaid(t("companyProfile.directory.compareAlready", "{{company}} is already in the comparison", { company: plan.name }));
    else if (plan.said === "added") setCompareSaid(t("companyProfile.directory.compareAdded", "{{company}} added to the comparison", { company: plan.name }));
    // Seeded once, when the list first answers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companies.length]);
  useEffect(() => {
    if (!compareSeeded.current) return;
    writeStoredCompare(typeof window !== "undefined" ? window.sessionStorage : null, compare);
    // A company taken out stops being counted by the facts reader: added back
    // from a tile, it is the list's row with the list's own figure.
    setCompareFromFacts((prev) => {
      const keep = new Set(compare.map(compareKey));
      return [...prev].every((k) => keep.has(k)) ? prev : new Set([...prev].filter((k) => keep.has(k)));
    });
    // The kept company was added some other way (its tile): nothing waits any more.
    setCompareKept((k) => (k && compare.some((r) => compareKey(r) === compareKey(k.row)) ? null : k));
  }, [compare]);
  // The kept company is this tab's too (round 14, r13 review L3): a visit to a
  // company page and back offers it again.
  useEffect(() => {
    // The first run holds the first render's null: the seeding effect wrote
    // the plan's kept company itself, and this would erase it (review L5).
    if (!keptEffectRan.current) { keptEffectRan.current = true; return; }
    if (!compareSeeded.current) return;
    writeStoredKept(typeof window !== "undefined" ? window.sessionStorage : null, compareKept?.row ?? null);
  }, [compareKept]);
  const addKept = () => {
    const k = compareKept;
    if (!k || compare.length >= COMPARE_MAX) return;
    setCompare((list) => (list.some((r) => compareKey(r) === compareKey(k.row)) || list.length >= COMPARE_MAX ? list : [...list, k.row]));
    if (k.fromFacts) setCompareFromFacts((prev) => new Set([...prev, compareKey(k.row)]));
    setCompareKept(null);
    setCompareSaid(t("companyProfile.directory.compareAdded", "{{company}} added to the comparison", { company: k.row.name }));
  };

  // Field mode: the server's boards with the most open roles in one field.
  const fieldBoards = useFieldBoards(field, factsAttempt);
  const fieldRows: DirectoryRow[] = useMemo(() => (fieldBoards.rows ?? []).map((f) => ({
    token: f.token,
    name: nameOf.get(f.token) ?? f.company ?? f.token,
    scope: [f.token],
    open: null,
    group: false,
    collided: isCollidedToken(f.token),
  })), [fieldBoards.rows, nameOf]);

  const query = filters.query.trim();
  const searching = query !== "";
  // The well-known tiles lead the page (well-known.ts, editorial). Facts are
  // asked for the tiles on screen and a few spare, so an entry skipped for
  // having no open role does not leave a hole.
  const showKnown = !field && !searching;
  const knownMounted = showKnown && companies.length > 0;
  useEffect(() => {
    if (!sectorScrollPending.current || !knownMounted) return;
    const el = document.getElementById("known-employers");
    if (!el) return;
    sectorScrollPending.current = false;
    el.scrollIntoView?.({ block: "start" });
  }, [knownMounted, knownCategory]);
  const knownPool = knownCategory ? WELL_KNOWN.filter((e) => e.category === knownCategory) : WELL_KNOWN;
  const knownCandidates = searching
    ? WELL_KNOWN.filter((e) => fold(e.name).includes(fold(query)))
    : knownPool.slice(0, knownLimit + KNOWN_SPARE);
  // THE CATEGORY RAILS (round 10, category-rails.ts) ask about each editorial
  // rail's first entries too, only while the rails are shown.
  // READ COST: the featured rails' entries are asked at once; the other
  // rails' only once their place nears the screen (railsNear, below). The
  // rails stand aside while any directory filter is on: they follow their
  // own rules, not the filters.
  const railsShown = showKnown && !filtersActive(filters);
  const [railsNear, setRailsNear] = useState(false);
  const railFeatured = useMemo(() => railCandidates(WELL_KNOWN, true), []);
  const railMore = useMemo(() => railCandidates(WELL_KNOWN, false), []);
  const railAsk = companies.length > 0 && railsShown ? (railsNear ? [...railFeatured, ...railMore.filter((e) => !railFeatured.includes(e))] : railFeatured) : [];
  const knownTokens = companies.length > 0 && !field ? knownCandidates.flatMap((e) => e.tokens.slice(0, COMPANY_SCOPE_MAX)) : [];
  const railTokens = railAsk.flatMap((e) => e.tokens.slice(0, COMPANY_SCOPE_MAX));

  // Only a name search looks past the boards read so far: it needs no fact.
  const nameOnly = searching && !factFiltersActive(filters) && !filters.growing;

  // The reads: facts for every board of a whole group (summed below), growth
  // per board for single boards, the newest layoff filing per row's own
  // board. Nothing employer-level for a board name two systems share. The
  // tiles' boards go first, so the top of the page answers first.
  // Rows the tiles stand for leave the directory below them (unless a filter
  // asks for every company); fixed by the editorial list, not by any answer.
  const anyFilter = filtersActive(filters);
  // The facts are asked for the tiles' boards and for enough of the list to
  // fill the window whichever tiles end up shown (the window can only move
  // down the list by as many rows as there are tiles).
  const askRows = field ? [] : nameOnly ? listRows : listRows.slice(0, limit + knownLimit);
  // A compared company the list does not carry is counted by the facts reader (round 12).
  const compareFactsTokens = compare.filter((r) => compareFromFacts.has(compareKey(r)) && !r.collided).flatMap((r) => r.scope);
  const openTokens = companies.length > 0 && !field ? [...openCountTokens([...knownCandidates, ...railAsk], listRows, COMPANY_SCOPE_MAX), ...compareFactsTokens] : [];
  const facts = useDirectoryFacts(
    // The tiles first, then the list, then the rails: the top of the page answers first.
    // The compared companies too (round 12): one restored or brought from its
    // own page may be on no tile and in no window, and its cells would wait forever.
    [...knownTokens, ...askRows.filter((r) => !r.collided).flatMap((r) => r.scope), ...railTokens, ...compare.filter((r) => !r.collided).flatMap((r) => r.scope)],
    !field,
    factsAttempt,
    openTokens,
  );
  const factsFor = (tokens: string[]) => {
    const parts = tokens.map((tok) => facts.byToken[tok]);
    if (parts.some((p) => p === undefined)) return undefined;
    return sumFacts(parts.map((p) => p ?? undefined)) ?? null;
  };
  // A TILE IS NEVER EMPTY FOR WANT OF AN ENHANCEMENT. Its count comes from the
  // facts reader's open_n where that answered; for any board it could not
  // count (not deployed, its read failed, or no row) the lifecycle reader's
  // open_roles counts it on the same serving predicate.
  const factsCannotCount = (tok: string) => {
    if (facts.unavailable || facts.failedTokens.has(tok)) return true;
    const f = facts.byToken[tok];
    return f === null || (f !== undefined && f.openN === null);
  };
  const counts = useBoardCounts(openTokens.filter(factsCannotCount), !field, factsAttempt);
  const countFor = (tokens: string[]): TileCount | null | undefined => {
    const f = facts.unavailable ? null : factsFor(tokens);
    if (f && f.openN !== null) return { open: f.openN, at: f.openAt };
    if (f === undefined && !tokens.some(factsCannotCount)) return undefined;
    return sumCounts(tokens.map((tok) => {
      const c = counts.byToken[tok];
      if (c !== undefined) return c;
      return counts.unavailable || counts.failedTokens.has(tok) ? null : undefined;
    }));
  };
  const knownAll = resolveKnown(knownCandidates, listRows, countFor, { scopeMax: COMPANY_SCOPE_MAX, collided: isCollidedToken });
  // The rails' tiles: the same resolution (an entry counted 0, or that no
  // reader counts, is skipped), over the rails' entries.
  const railTiles = new Map(resolveKnown(railAsk, listRows, countFor, { scopeMax: COMPANY_SCOPE_MAX, collided: isCollidedToken }).map((k) => [k.name, k] as const));
  for (const k of knownAll) if (!railTiles.has(k.name)) railTiles.set(k.name, k);
  const rails = railsShown && companies.length > 0
    ? buildRails({ entries: WELL_KNOWN, tileFor: (e) => railTiles.get(e.name), listRows, factsFor, factsPending: facts.pending })
    : [];
  // WHAT IS SHOWN decides everything below it: the tiles on screen (a spare
  // promoted into a slot included, a placeholder included) leave the list,
  // and only they feed the insight lists and the glance.
  const knownTiles = showKnown ? knownAll.slice(0, knownLimit) : [];
  const knownRows = knownTiles.flatMap((k) => (k.row ? [k.row] : []));
  const knownSet = new Set(knownTiles.flatMap((k) => k.tokens));
  const knownMore = knownAll.length > knownLimit || knownPool.length > knownCandidates.length;
  const rows = field ? fieldRows : anyFilter ? listRows : listRows.filter((r) => !r.scope.some((tok) => knownSet.has(tok)));
  const windowRows = nameOnly ? rows : rows.slice(0, limit);

  // A search also finds the tiles the 200-row list does not carry.
  const searchKnown = searching ? knownAll.flatMap((k) => (k.row ? [k.row] : [])) : [];
  const extraKnown = searchKnown.filter((r) => !listRows.some((l) => r.scope.some((tok) => l.scope.includes(tok))));
  const searchViews: RowView[] = extraKnown.map((r) => ({ row: r, facts: factsFor(r.scope) ?? null, growth: null }));
  const growthRows = [...knownRows, ...windowRows];
  const growthTokens = Array.from(new Set(growthRows.filter((r) => !r.collided && !r.group).map((r) => r.token)));
  const growth = useBoardGrowth(growthTokens, true, factsAttempt);
  const layoffOf = useEmployerLayoffFilings(windowRows.map((r) => (r.collided ? null : r.token)));
  const fieldFacts = useMemo(() => new Map((fieldBoards.rows ?? []).map((f) => [f.token, f] as const)), [fieldBoards.rows]);

  const factsOf = (r: DirectoryRow) => (field ? fieldFacts.get(r.token) : factsFor(r.scope));
  const views: RowView[] = windowRows.map((r) => ({ row: r, facts: factsOf(r) ?? null, growth: growth.byToken[r.token] ?? null }));
  const knownViews: RowView[] = knownRows.map((r) => ({ row: r, facts: factsFor(r.scope) ?? null, growth: growth.byToken[r.token] ?? null }));
  const shown = sortRows(distinctViews([...searchViews, ...views]).filter((v) => rowMatches(v, filters)), sort);
  // The filters on, one by one (round 13): chips under the toolbar, and for an
  // empty list how many of the same rows each removal would bring back.
  const filtersOn = activeFilters(filters);
  const clearAll = () => { setFilters(NO_FILTERS); setField(""); setLimit(DIRECTORY_PAGE); };
  // Not the name search: without it the list reads another window of rows, so
  // a count over this one would not be what the reader then sees.
  // A removal that leaves a name search alone reads every row by name, as the list then does.
  const viewOf = (r: DirectoryRow): RowView => ({ row: r, facts: factsFor(r.scope) ?? null, growth: growth.byToken[r.token] ?? null });
  const nameOnlyViews = (): RowView[] => [...searchViews, ...listRows.map(viewOf)];
  // A removal that leaves no filter at all shows the list without the tiles' rows (review L5).
  const unfilteredViews = (): RowView[] => listRows.filter((r) => !r.scope.some((tok) => knownSet.has(tok))).slice(0, limit).map(viewOf);
  const withoutOne = shown.length === 0 && !field
    ? filtersOn.filter((a) => a.key !== "query").map((a) => {
        const leavesNameOnly = a.without.query.trim() !== "" && !factFiltersActive(a.without) && !a.without.growing;
        const leavesNone = !filtersActive(a.without);
        return { filter: a, n: matchesWithout(leavesNone ? unfilteredViews() : leavesNameOnly ? nameOnlyViews() : [...searchViews, ...views], a) };
      })
    : [];
  const insightViews = field ? [] : distinctViews([...knownViews, ...views]);
  const glance = glanceOf(field ? views : insightViews);
  const countries = countryOptions(views);
  const factsReady = Object.values(facts.byToken).some((f) => f !== null) || (fieldBoards.rows?.length ?? 0) > 0;
  const growthReady = Object.values(growth.byToken).some((g) => g !== null && g.verdict !== "unknown");
  // The early-career count arrived with the reader (round 8): its filter and
  // sort are offered only once some board answered it, so a reader without
  // the column never offers a control that would empty the list.
  const entryReady = Object.values(facts.byToken).some((f) => !!f && f.entry !== null) || (fieldBoards.rows ?? []).some((f) => f.entry !== null);
  // A MISSING ENHANCEMENT DEGRADES SILENTLY: the page shows what the list
  // counted and says nothing to the visitor; the owner's analytics hear it.
  const factsDown = !field && (facts.failed || facts.unavailable);
  useEffect(() => {
    if (!factsDown) return;
    postTrackEvent({ testName: "job_board", variant: facts.unavailable ? "directory_facts_missing" : "directory_facts_failed", eventType: "view", visitorId: getVisitorId() });
  }, [factsDown, facts.unavailable]);
  // ONE QUIET RETRY PER VISIT. A read that failed twice (each batch asks once
  // more by itself) is asked again once, QUIET_RETRY_MS later, by moving
  // factsAttempt: the facts, the fallback counts and growth re-ask exactly
  // their failed tokens, so a tile dropped for want of a count can return.
  const quietRetried = useRef(false);
  const readFailed = (facts.failed && !facts.unavailable) || (counts.failed && !counts.unavailable);
  useEffect(() => {
    if (!readFailed || quietRetried.current) return;
    const id = setTimeout(() => { quietRetried.current = true; setFactsAttempt((n) => n + 1); }, QUIET_RETRY_MS);
    return () => clearTimeout(id);
  }, [readFailed]);
  const fieldFailed = !!field && fieldBoards.failed;
  const fieldName = field ? t(`jobsPage.categories.${field}`, field) : "";
  const fieldLoading = !!field && fieldBoards.rows === undefined && !fieldBoards.failed;
  // A sort whose option the controls no longer offer falls back to open roles.
  const sortOffered = sort === "open" || sort === "name" || ((sort === "remote" || sort === "pay") && (factsReady || !!field)) || (sort === "entry" && entryReady) || (sort === "growth" && growthReady);
  useEffect(() => { if (!sortOffered) setSort("open"); }, [sortOffered]);
  // After "show more", focus moves to the first new item, so a keyboard
  // reader lands where the list grew instead of back at the button.
  const focusFrom = useRef<{ list: "all" | "known"; index: number } | null>(null);
  useEffect(() => {
    const f = focusFrom.current;
    if (!f) return;
    const sel = f.list === "all" ? "[data-directory-list] > li" : "[data-directory-known] li[data-known-tile]";
    const item = document.querySelectorAll<HTMLElement>(sel)[f.index];
    const link = item?.querySelector<HTMLElement>("a[href]");
    if (link) { link.focus(); focusFrom.current = null; return; }
    // NOTHING NEW TO LAND ON: "show more" added no linkable item (every new
    // entry was skipped) and no tile is still loading, so the request is
    // dropped rather than left to steal focus on some later render.
    const stillLoading = f.list === "known" && document.querySelector("[data-known-loading]") !== null;
    if (!stillLoading) focusFrom.current = null;
  });
  const fieldReadAt = field ? (fieldBoards.rows ?? []).map((f) => f.readAt).find((x): x is string => !!x) ?? null : null;

  return (
    <>
      <SEO
        title={t("companyProfile.directory.seoTitle", "Companies Hiring Now — Jobs Read From Each Hiring System")}
        description={t("companyProfile.directory.seoDescription", "Each board read from the hiring system that published it: mostly employers' own, with staffing agencies and the federal listing site labeled.")}
        path="/companies"
        preferBakedHead
      />
      <Header />
      <main className="min-h-screen pt-20 pb-24">
        <div className="relative border-b border-border bg-card edge-glow" data-directory-hero="">
          <div className="container max-w-6xl py-12 md:py-16">
            <p className="type-eyebrow">{t("companyProfile.directory.eyebrow", "Company directory")}</p>
            <h1 className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight text-foreground md:text-5xl md:leading-[1.08]">
              {/* BOARDS, NOT EMPLOYERS. One employer can run several feed tokens
                  (PwC ships five Workday sub-sites; 76 such employers in the top
                  1,500 alone), and the display-name merge happens after this
                  count — so "N companies" over it would overstate employers.
                  The figure is the heading's one accent (text-gradient): the
                  translated sentence is split around the formatted figure, so
                  every language keeps its own word order. */}
              {openBoards && counted
                ? accentFigure(
                    tPlural(t, "companyProfile.directory.h1Count", openBoards, { n: fmtCount(openBoards, { lng: lang }) }, "{{n}} company job board hiring now", "{{n}} company job boards hiring now"),
                    fmtCount(openBoards, { lng: lang }),
                  )
                : t("companyProfile.directory.h1", "Companies hiring now")}
            </h1>
            <p className="mt-4 max-w-2xl text-base text-muted-foreground md:text-lg">
              {t("companyProfile.directory.heroLead", "Find an employer, see what its open roles say, and search them on our board. Every role is read from the employer's own hiring system.")}
            </p>
            {/* The letter pages the bake wrote (get-found round 14). */}
            <CompanyLetterNav />
            {companies.length > 0 ? (
              <div className="surface-featured mt-8 max-w-3xl rounded-2xl border border-primary/40 bg-card p-4 shadow-glow md:p-5" data-directory-search-card="">
                <CompanySearch query={filters.query} onQuery={(q) => setFilters((x) => ({ ...x, query: q }))} />
                {counted && (openBoards || openRoles) ? (
                  <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
                  <dl className="flex flex-wrap items-center gap-2" data-directory-hero-stats="">
                    {openRoles ? (
                      <div className="stat-chip px-3 py-1">
                        <dt className="order-2 text-muted-foreground">{t("companyProfile.directory.heroRolesLabel", "Open roles on the board")}</dt>
                        <dd className="order-1 font-semibold tabular-nums">{fmtCount(openRoles, { lng: lang })}</dd>
                      </div>
                    ) : null}
                    {openBoards ? (
                      <div className="stat-chip px-3 py-1">
                        <dt className="order-2 text-muted-foreground">{t("companyProfile.directory.heroBoardsLabel", "Company boards hiring")}</dt>
                        <dd className="order-1 font-semibold tabular-nums">{fmtCount(openBoards, { lng: lang })}</dd>
                      </div>
                    ) : null}
                  </dl>
                    <p className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
                      <span className="live-dot" aria-hidden="true" />
                      <span data-directory-counted="">
                        {t("companyProfile.directory.countedAgo", "Counts from the board's last count, {{ago}}.", { ago: counted })}
                      </span>
                    </p>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
        <div className="container max-w-6xl pt-10">
          {budgetRefusal && <BoardBudgetNotice refusal={budgetRefusal} variant="banner" />}
          {failed && !budgetRefusal && (
            <div role="alert" className="mb-6 flex flex-wrap items-center gap-3 text-sm text-foreground">
              <span>{t("jobsPage.error", "The board couldn't load right now.")}</span>
              <Button size="sm" variant="outline" onClick={() => setAttempt((n) => n + 1)}>{t("jobsPage.retry", "Try again")}</Button>
            </div>
          )}
          {companies.length === 0 && !failed && !budgetRefusal ? (
            <ul className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4" aria-hidden="true" data-directory-page-loading="">
              {Array.from({ length: 8 }, (_, i) => (
                <li key={i} className="rounded-xl border border-border bg-card p-4">
                  <div className="flex items-center gap-3">
                    <Skeleton className="h-11 w-11 rounded-lg" />
                    <div className="flex-1 space-y-2"><Skeleton className="h-4 w-2/3" /><Skeleton className="h-3 w-1/2" /></div>
                  </div>
                  <Skeleton className="mt-5 h-9 w-full rounded-md" />
                </li>
              ))}
            </ul>
          ) : null}
          {companies.length > 0 && (
            <CompareContext.Provider value={compareApi}>
              {railsShown ? <CategoryRails rails={rails} featured /> : null}
              {showKnown ? (
                <KnownEmployers
                  tiles={knownTiles}
                  factsOf={(tile) => (tile.row ? factsFor(tile.row.scope) ?? null : null)}
                  countedAt={countedAt}
                  more={knownMore}
                  category={knownCategory}
                  onCategory={(c) => { setKnownCategory(c); setKnownLimit(KNOWN_FIRST); }}
                  onMore={() => { focusFrom.current = { list: "known", index: knownTiles.length }; setKnownLimit((n) => n + KNOWN_STEP); }}
                />
              ) : null}
              {railsShown ? (railsNear ? <CategoryRails rails={rails} featured={false} /> : <RailsSentinel onNear={() => setRailsNear(true)} />) : null}
              {showKnown ? <DirectoryInsights views={insightViews} growthDays={GROWTH_WINDOW_DAYS} /> : null}
              {showKnown ? <DirectoryGlance glance={glance} growthDays={GROWTH_WINDOW_DAYS} /> : null}

              <section aria-labelledby="directory-all" data-directory-all="">
                <h2 id="directory-all" className="text-2xl font-semibold tracking-tight text-foreground">
                  {searching
                    ? t("companyProfile.directory.searchHeading", "Companies matching “{{q}}”", { q: query })
                    : field
                      ? t("companyProfile.directory.fieldHeading", "Boards hiring most in {{field}}", { field: fieldName })
                      : t("companyProfile.directory.listHeading", "The largest company job boards")}
                </h2>
                {/* ONE LINE, AND THE FULL ACCOUNT ONE TAP AWAY: whose systems the boards
                    are read from (employers', staffing agencies', USAJOBS) and what the
                    cards compare sit in the "How we count" popover. */}
                <div className="mt-1 mb-4 flex max-w-3xl flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground" data-directory-list-line="">
                  <span>{t("companyProfile.directory.listLine", "The largest boards we carry, each read from its own hiring system: mostly employers', with staffing agencies and USAJOBS labelled.")}</span>
                  <Popover>
                    <PopoverTrigger asChild>
                      <button type="button" className="inline-flex items-center gap-1 rounded-sm text-foreground underline decoration-dotted underline-offset-4 hover:decoration-solid focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring coarse:min-h-11" data-directory-how="">
                        <Info className="h-3.5 w-3.5" aria-hidden="true" />
                        {t("companyProfile.directory.howWeCount", "How we count")}
                      </button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="w-80 space-y-2 text-sm" data-directory-how-content="">
                      <p>{t("companyProfile.directory.intro2", "Each board is read from its own hiring system: most are employers' own, staffing-agency boards are labelled on their pages, and USAJOBS is the federal government's listing site, where agencies post their roles. The largest boards are below.")}</p>
                      <p className="text-muted-foreground">{t("companyProfile.directory.howTo", "Compare employers by what their newest open roles say: the field, where the roles are, remote or on-site, and whether pay is stated. Open a company to see how fast its roles come down, public filings and more.")}</p>
                      <p>
                        <Link to="/jobs" className="text-primary underline decoration-primary/50 underline-offset-2 hover:decoration-primary">
                          {t("companyProfile.directory.searchLink", "Search the live board")}
                        </Link>{" "}
                        {t("companyProfile.directory.searchTail", "to filter any employer by role, pay, or location.")}
                      </p>
                    </PopoverContent>
                  </Popover>
                </div>
                <DirectoryControls
                  filters={filters}
                  onFilters={setFilters}
                  field={field}
                  onField={(f) => { setField(f); setLimit(DIRECTORY_PAGE); setFilters((x) => ({ ...x, country: "" })); }}
                  sort={sort}
                  onSort={setSort}
                  countries={countries}
                  factsReady={factsReady || !!field}
                  growthReady={growthReady}
                  entryReady={entryReady}
                  trailing={field ? null : (
                    <div role="group" aria-label={t("companyProfile.directory.viewLabel", "View")} className="inline-flex rounded-md border border-border-strong p-0.5" data-directory-view="">
                      {(["cards", "table"] as const).map((v) => (
                        <button
                          key={v}
                          type="button"
                          aria-pressed={view === v}
                          onClick={() => setView(v)}
                          className={`inline-flex h-8 items-center gap-1.5 rounded-sm px-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring coarse:min-h-11 ${view === v ? "bg-primary-tint text-foreground" : "text-muted-foreground hover:text-foreground"}`}
                          data-directory-view-option={v}
                        >
                          {v === "cards" ? <LayoutGrid className="h-4 w-4" aria-hidden="true" /> : <Table2 className="h-4 w-4" aria-hidden="true" />}
                          {v === "cards" ? t("companyProfile.directory.viewCards", "Cards") : t("companyProfile.directory.viewTable", "Table")}
                        </button>
                      ))}
                    </div>
                  )}
                />
                <ActiveFilterChips
                  filters={filters}
                  active={filtersOn}
                  field={field}
                  fieldName={fieldName}
                  onFilters={setFilters}
                  onField={(f) => { setField(f); setLimit(DIRECTORY_PAGE); setFilters((x) => ({ ...x, country: "" })); }}
                  onClear={clearAll}
                />
                {fieldFailed ? (
                  <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 text-sm text-foreground" data-directory-field-failed="">
                    <span>{t("companyProfile.directory.fieldFailed", "The boards hiring most in this field couldn't load.")}</span>
                    <Button size="sm" variant="outline" onClick={() => setFactsAttempt((n) => n + 1)}>{t("jobsPage.retry", "Try again")}</Button>
                  </div>
                ) : null}
                <p className="mt-1 mb-4 text-sm text-muted-foreground" aria-live="polite" data-directory-status="">
                  {field && fieldReadAt
                    ? t("companyProfile.directory.fieldBasis", "Ranked by open roles in this field dated in the last {{days}} days, counted {{ago}}.", { days: fmtCount(OPEN_WINDOW_DAYS, { lng: lang }), ago: fmtAgo(fieldReadAt, { lng: lang }) })
                    : null}
                  {field && fieldReadAt && anyFilter ? " " : null}
                  {anyFilter && !fieldLoading
                    ? tPlural(t, "companyProfile.directory.matchOf", windowRows.length + searchViews.length, { shown: fmtCount(shown.length, { lng: lang }), n: fmtCount(windowRows.length + searchViews.length, { lng: lang }) }, "{{shown}} of {{n}} company read so far match.", "{{shown}} of the {{n}} companies read so far match.")
                    : null}
                </p>
                {fieldFailed ? null : fieldLoading ? (
                  <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-hidden="true">
                    {Array.from({ length: 6 }, (_, i) => <li key={i} className="h-44 animate-pulse rounded-xl border border-border bg-muted" />)}
                  </ul>
                ) : shown.length > 0 && view === "table" && !field ? (
                  <DirectoryTable rows={shown.map((v) => ({ row: v.row, facts: factsOf(v.row) }))} pageSort={sort} factsReady={factsReady} entryReady={entryReady} />
                ) : shown.length > 0 ? (
                  <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" data-directory-list="">
                    {shown.map((v) => (
                      <CompanyCard
                        key={v.row.token}
                        row={v.row}
                        facts={field ? v.facts : factsOf(v.row)}
                        growth={growth.byToken[v.row.token]}
                        layoff={layoffOf(v.row.token)}
                        field={field || null}
                        factsUnavailable={!field && (facts.unavailable || v.row.scope.some((tok) => facts.failedTokens.has(tok)))}
                        section="all"
                      />
                    ))}
                  </ul>
                ) : (
                  // NOTHING MATCHES (round 13): a card that says so, which filter is in
                  // the way and how many each removal brings back, then the ways out.
                  <div className="rounded-xl border border-dashed border-border-strong bg-card px-5 py-6 text-sm text-foreground" data-directory-empty="">
                    <SearchX className="mb-2 h-6 w-6 text-muted-foreground" aria-hidden="true" />
                    <p className="font-medium">{t("companyProfile.directory.noMatch", "No company read so far matches these filters.")}</p>
                    <NoMatchSuggestions filters={filters} suggestions={withoutOne} onFilters={setFilters} />
                    <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1">
                      <button type="button" className="text-primary underline underline-offset-2 coarse:min-h-11" onClick={() => { clearAll(); focusAfterEmpty(); }} data-directory-clear="">
                        {t("companyProfile.directory.clearFilters", "Clear filters")}
                      </button>
                      {searching ? (
                        <Link to={`/jobs?q=${encodeURIComponent(query)}`} className="text-primary underline underline-offset-2" data-directory-search-all="">
                          {t("companyProfile.directory.searchAllJobs", "Search all jobs for “{{q}}”", { q: query })}
                        </Link>
                      ) : null}
                    </p>
                  </div>
                )}
                {!nameOnly && rows.length > limit ? (
                  <div className="mt-6 flex justify-center">
                    <Button variant="outline" onClick={() => { focusFrom.current = { list: "all", index: shown.length }; setLimit((n) => n + DIRECTORY_PAGE); }} data-directory-show-more="">
                      {anyFilter
                        ? t("companyProfile.directory.readMore", "Read more companies")
                        : t("companyProfile.directory.showMore", "Show more companies")}
                    </Button>
                  </div>
                ) : null}
              </section>
              <CompareTray
                // A field-mode answer is one board's: only a single-board row may take it (review M7).
                subjects={compare.map((row) => {
                  const f = field && row.scope.length === 1 ? fieldFacts.get(row.token) ?? factsFor(row.scope) : factsFor(row.scope);
                  // In flight: being asked now (a retry included: r12 review L6), or unanswered and neither failed nor missing.
                  const pending = compareSubjectPending(row, f, facts, !!field);
                  return { row, facts: f, countedAt, pending, openFromFacts: compareFromFacts.has(compareKey(row)) };
                })}
                onRemove={(token) => {
                  const gone = compare.find((r) => compareKey(r) === token);
                  setCompare((list) => list.filter((r) => compareKey(r) !== token));
                  if (gone) setCompareSaid(t("companyProfile.directory.compareRemoved", "{{company}} removed from the comparison", { company: gone.name }));
                }}
                // Clear means the whole comparison, a company kept for later included (review L2).
                onClear={() => { setCompare([]); setCompareKept(null); }}
                kept={compareKept && compare.length < COMPARE_MAX ? compareKept.row : null}
                onAddKept={addKept}
                onDropKept={() => setCompareKept(null)}
              />
            </CompareContext.Provider>
          )}
          {/* Present from the first render, before the list answers (r12 review L5). */}
          <p role="status" className="sr-only" data-compare-said="">{said.text ? <span key={said.n}>{said.text}</span> : null}</p>
        </div>
      </main>
      <Footer />
    </>
  );
}
