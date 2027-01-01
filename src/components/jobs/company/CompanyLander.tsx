// THE COMPANY PAGE, COMPOSED.
//
// /jobs/company/:token is rendered by src/pages/Jobs.tsx, which this group
// does not edit. The design system group's wiring pass swaps the page's
// lander regions for the exports below one at a time (header, rail and
// accordion, empty states), so each export is a region with its own props,
// and CompanyLander composes them the way the page will: the header full
// width; then, on a desktop, the list beside the About rail; on a phone, the
// list with the About accordion after its third card and similar employers
// after its first page (design spec 5.3).
//
// THE PAGE DECIDES ONCE. buildLanderModel (src/lib/company/lander-model.ts)
// picks the variant, the one open-roles figure, the name and the sections;
// every region here renders from that model, so the answer line, the results
// line and the rail cannot disagree. useCompanyProfile reads the employer
// readers once per token (each asked once while in flight, so the rail and
// the accordion mounted together make one request each) and asks none of
// them on a board name two hiring systems share.
//
// WHOSE ROLES THE INTEL COUNTS IS DECIDED ONCE TOO (S14X-195): intelScope
// (pooled-scope.ts) judges the reader's counts against the page's figure, and
// the header's countries and the About sections' pay line both read that one
// answer, the header by a prop and the rail and accordion through
// IntelScopeContext.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { datedHeadcount } from "@/lib/headcount";
import { useTranslation } from "react-i18next";
import { useCompanyIntel } from "@/components/jobs/CompanyIntelPanel";
import { useEmployerPerks } from "@/components/jobs/CompanyPerks";
import { useCompanyFinancials } from "@/components/jobs/PublicCompanyCard";
import { useLcaFiledWages } from "@/components/jobs/LcaFiledWagesLine";
import { SimilarCompaniesView, useSimilarCompanies } from "@/components/jobs/SimilarCompanies";
import type { LayoffFiling } from "@/components/jobs/LayoffFilingLine";
import { SERVED_WINDOW_DAYS, type LanderModel, type OpenRolesValue } from "@/lib/company/lander-model";
import { ago as fmtAgo, count as fmtCount } from "@/lib/format";
import { tPlural } from "@/lib/company/plural";
import { CompanyHeader, openRolesBasis, openRolesSplit, type HeaderHiringStateLine, type WorkModeSplit } from "./CompanyHeader";
import { CollisionBoardsPanel, CollisionHeader } from "./CollisionHeader";
import { UsajobsHubHeader } from "./UsajobsHubHeader";
import ShareLink, { sharedLinkHere } from "@/components/share/ShareLink";
import { copyToClipboard } from "@/components/share/share-url";
import { toast } from "@/hooks/use-toast";
import { landerManifestSettled, useCompanyBoardHref } from "@/lib/seo/lander-manifest";
import { CompanyEmptyState } from "./CompanyEmptyState";
import { AboutEmployerAccordion, AboutEmployerRail, type AboutEmployerProps, type CompanyProfileData } from "./AboutEmployer";
import type { HiringRecordInput } from "./HiringRecordCard";
import { payStatedFromFacts, type PayStated } from "./PaySummary";
import { sumFacts } from "@/components/companies/directory-model";
import { useDirectoryFacts } from "@/components/companies/use-directory-facts";
import { IntelScopeContext, intelScope } from "./pooled-scope";

export type { CompanyProfileData } from "./AboutEmployer";

/** The employer readers for one token, gated by the model's sections. */
export function useCompanyProfile(token: string | null | undefined, model: LanderModel, scope?: readonly string[] | null): CompanyProfileData {
  const s = model.sections;
  const employer = model.variant !== "collision" && model.variant !== "uncarried";
  const intel = useCompanyIntel(token, employer);
  const perks = useEmployerPerks(token, employer && s.perks);
  const financials = useCompanyFinancials(token, employer && s.sec);
  const lca = useLcaFiledWages(token, null, null, employer && s.publicRecords && !s.hiringRecordFloorOnly);
  const similar = useSimilarCompanies(token, employer && s.similar, 6);
  const pay = useBoardPayRead(token, scope, employer && s.pay);
  return { intel, perks, financials, lca, similar, payRead: pay.read, payPending: pay.pending, boards: pay.boards };
}

/**
 * PAY ON THE COMPANY PAGE, FROM THE NEWEST ROLES (round 15): the directory's
 * facts reader for the boards the page counts (its scope, else its own
 * board), summed as the directory sums a group. Nothing until every board
 * answered; a failed or missing reader leaves the section to the intel
 * reader's line, never a guess.
 */
function useBoardPayRead(token: string | null | undefined, scope: readonly string[] | null | undefined, enabled: boolean): { read: PayStated | null; pending: boolean; boards: readonly string[] } {
  // The page's own board first (the header's logo reads them in order).
  const boards = useMemo(() => {
    if (!token) return [];
    if (!scope || scope.length === 0) return [token];
    const uniq = [...new Set(scope.filter(Boolean))];
    return uniq.includes(token) ? [token, ...uniq.filter((x) => x !== token)] : uniq;
  }, [token, scope]);
  // A group page's scope comes with the landers manifest: until it settles the
  // page knows only its route board, and one board's figure must not stand for
  // the employer's (round 15 review L6).
  const on = enabled && boards.length > 0 && landerManifestSettled();
  const facts = useDirectoryFacts(on ? boards : NO_BOARDS, on);
  const read = useMemo(() => {
    if (!on) return null;
    const r = payStatedFromFacts(sumFacts(boards.map((b) => facts.byToken[b] ?? undefined)));
    return r && boards.length > 1 ? { ...r, boards: boards.length } : r;
  }, [on, boards, facts.byToken]);
  // Still being read: the manifest has not settled, or a board is being asked
  // (round 16 review M1: the header holds the fact's place meanwhile).
  const pending = enabled && boards.length > 0 && !read && (!on || facts.pending || boards.some((b) => facts.asking.has(b)));
  return { read, pending, boards };
}
const NO_BOARDS: readonly string[] = [];

export interface CompanyLanderHeaderProps {
  model: LanderModel;
  token: string;
  /** The page's sourceLabel: the vendor's own name for a source key, or null. */
  labelOf: (source: string) => string | null;
  /** The board's hiring system, when its rows share one. */
  source: string | null;
  profile?: CompanyProfileData | null;
  workMode?: WorkModeSplit | null;
  /** When the work-mode split was counted; the board's read when absent. */
  workModeAsOf?: string | null;
  payStated?: PayStated | null;
  employerChipTip?: string;
  /** The header's hiring state when it is not a yes (round 14): a fact and its reason. */
  hiringState?: HeaderHiringStateLine | null;
  boardReadAt: string | null;
  onWatch: () => void;
  /** Collision pages: set the vendor filter to one board. */
  onShowOnly: (source: string) => void;
  onCopyLink?: () => void;
  /** Collision pages: the rail region shows the boards at lg and up, so the header lists them for phones only. */
  boardsInPanel?: boolean;
}

/**
 * The header region: the variant's own header, then the site's share control
 * (get found round 30), the same as on every page people pass on. An uncarried
 * name draws no control; a board the bake wrote no page for keeps only its space.
 *
 * THE ⋯ MENU'S "Copy link" COPIES THE SAME LINK. Its fallback copied
 * window.location.href: the address bar, with a search (?q=), an open posting
 * or a campaign tag in it. Unless the page hands its own, the menu now copies
 * the canonical the head wrote, clean (share-url.ts), and says when the
 * clipboard refused, with the link to copy by hand.
 */
export function CompanyLanderHeader(p: CompanyLanderHeaderProps) {
  const { t } = useTranslation();
  // Only a company page the bake wrote is passed on: an unbaked board's address
  // serves crawlers and link previews the homepage. Until the landers manifest
  // answers, the row's space stands in (no shift either way). The page passed
  // on is the one the manifest names: a secondary board's is its primary's,
  // the canonical the bake wrote, also after an in-app navigation.
  const boardHref = useCompanyBoardHref();
  const writtenPage = landerManifestSettled() ? boardHref(p.token) : "";
  const written = writtenPage.startsWith("/jobs/company/");
  const pageUrl = written ? writtenPage : null;
  const copyCanonical = () => {
    const url = sharedLinkHere(null, pageUrl);
    void copyToClipboard(url).then((ok) => toast(ok
      ? { title: t("companyProfile.actions.copied", "Link copied") }
      : { title: t("siteShell.share.failedShort", "Couldn't copy the link"), description: <span className="select-all break-all font-mono text-xs">{url}</span> }));
  };
  const header = <CompanyLanderHeaderOf {...p} onCopyLink={p.onCopyLink ?? copyCanonical} />;
  if (p.model.variant === "uncarried") return header;
  return (
    <>
      {header}
      <ShareLink className="mb-4" hidden={!written} url={pageUrl} />
    </>
  );
}

function CompanyLanderHeaderOf(p: CompanyLanderHeaderProps) {
  if (p.model.variant === "collision") {
    return <CollisionHeader token={p.token} boards={p.model.boards} labelOf={p.labelOf} onShowOnly={p.onShowOnly} onWatch={p.onWatch} onCopyLink={p.onCopyLink} boardsInPanel={p.boardsInPanel} />;
  }
  if (p.model.variant === "usajobs") {
    return <UsajobsHubHeader model={p.model} onWatch={p.onWatch} onCopyLink={p.onCopyLink} />;
  }
  if (p.model.variant === "uncarried") return <UncarriedHeader token={p.token} />;
  return (
    <CompanyHeader
      model={p.model}
      token={p.token}
      system={p.source ? p.labelOf(p.source) : null}
      countries={(p.profile?.intel.intel?.countries ?? []).map((c) => c.country)}
      countriesScope={intelScope(p.profile?.intel.intel, p.model)}
      workMode={p.workMode}
      workModeAsOf={p.workModeAsOf}
      // The page's own reading when it hands one, else the one the profile
      // read from the directory's facts reader (round 15); Jobs hands none.
      payStated={p.payStated ?? p.profile?.payRead ?? null}
      payPending={!p.payStated && !!p.profile?.payPending}
      logoTokens={p.profile?.boards}
      employerChipTip={p.employerChipTip}
      hiringState={p.hiringState}
      boardReadAt={p.boardReadAt}
      headcount={(() => {
        const intel = p.profile?.intel.intel;
        const head = datedHeadcount(intel);
        return head ? { ...head, basis: intel?.employee_basis ?? null } : null;
      })()}
      onWatch={p.onWatch}
      onCopyLink={p.onCopyLink}
    />
  );
}

function UncarriedHeader({ token }: { token: string }) {
  const { t } = useTranslation();
  return (
    <header data-company-header="uncarried" className="mb-4">
      <h1 className="text-2xl font-semibold tracking-tight text-foreground break-words sm:text-3xl">
        {t("companyProfile.uncarried.title", "We don't read a board called “{{token}}” yet", { token })}
      </h1>
    </header>
  );
}

/**
 * The results line: "Showing 65 of 1,653 open roles · this board read 46 min
 * ago". The total is the page's one open-roles figure; with a visitor filter
 * on, it is the filtered count and the line says "matching roles". The read
 * time is this board's own, never the board-wide median (CP24), and nothing
 * else is spliced into the line.
 */
export function CompanyResultsLine({ model, shown, matching, boardReadAt }: {
  model: LanderModel;
  shown: number;
  /** The filtered list's own total, when a visitor filter is on. */
  matching?: { value: number; floor: boolean } | null;
  boardReadAt: string | null;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || "en";
  const total: { value: number; floor: boolean } | null = model.visitorFiltered ? (matching ?? null) : (model.openRoles as OpenRolesValue | null);
  // While the list loads the line keeps its place (R9): it used to appear
  // above the first card and push the list down when the reply landed.
  // So does a list that answered while its figure waits for the board's read
  // stamp (round 14, lander-model boardReadSettled): the figure is coming.
  const figureWaiting = !total && model.answerable && !model.visitorFiltered && model.variant !== "zero";
  if (((!total || shown <= 0) && !model.nameSettled) || figureWaiting) {
    return <p aria-hidden="true" className="text-meta min-h-[2lh] sm:min-h-[1lh]" data-company-results-reserve="" />;
  }
  if (!total || shown <= 0) return null;
  const vars = { shown: fmtCount(shown, { lng: lang }), total: fmtCount(total.value, { floor: total.floor, lng: lang }), days: SERVED_WINDOW_DAYS };
  // The header's split, read from the same helper: a page whose reply counts
  // undated roles names them here too instead of calling them dated.
  const split = model.visitorFiltered ? { dated: total.value, undated: 0 } : openRolesSplit(total, model.undatedOpen);
  const head = model.visitorFiltered
    ? tPlural(t, "companyProfile.results.showingMatching", total.value, vars, "Showing {{shown}} of {{total}} matching role", "Showing {{shown}} of {{total}} matching roles")
    : split.undated > 0
      ? tPlural(t, "companyProfile.results.showingSplit", total.value,
        { ...vars, dated: fmtCount(split.dated, { lng: lang }), u: fmtCount(split.undated, { lng: lang }) },
        "Showing {{shown}} of {{total}} role: {{dated}} dated in the last {{days}} days, {{u}} with no date",
        "Showing {{shown}} of {{total}} roles: {{dated}} dated in the last {{days}} days, {{u}} with no date")
      : tPlural(t, "companyProfile.results.showing", total.value, vars, "Showing {{shown}} of {{total}} role dated in the last {{days}} days", "Showing {{shown}} of {{total}} roles dated in the last {{days}} days");
  // The figure's own date: a board-level count says when it was counted, so
  // the header and this line never print two different "read" times.
  const read = boardReadAt ? fmtAgo(boardReadAt, { lng: lang }) : "";
  const counted = !model.visitorFiltered && model.openRoles?.basis === "counted" ? openRolesBasis(t, model.openRoles, lang) : "";
  const dated = counted || (read ? t("companyProfile.results.boardRead", "this board read {{ago}}", { ago: read }) : "");
  if (!dated) return null;
  return (
    <p className="text-meta text-muted-foreground" data-company-results="" aria-live="off">
      <span className="text-foreground">{head}</span> · {dated}
    </p>
  );
}

/**
 * The desktop rail: the employer profile, or on a board name two hiring
 * systems share (which has no employer profile) the boards themselves.
 */
export function CompanyLanderRail(p: AboutEmployerProps & { labelOf?: (source: string) => string | null; onShowOnly?: (source: string) => void }) {
  if (p.model.variant === "collision") {
    return p.labelOf && p.onShowOnly
      ? <CollisionBoardsPanel token={p.token} boards={p.model.boards} labelOf={p.labelOf} onShowOnly={p.onShowOnly} />
      : null;
  }
  return (
    <IntelScopeContext.Provider value={intelScope(p.profile.intel.intel, p.model)}>
      <div className="relative">
        <RailSkeleton />
        <AboutEmployerRail {...p} />
      </div>
    </IntelScopeContext.Provider>
  );
}

/**
 * THE RAIL'S PLACE IS NEVER A BLANK (round 12). While its readers answer, the
 * rail is laid out but hidden (useRailSettled, R9: visibility hidden, which a
 * layout shift does not count), and a desktop reader saw an empty column for
 * up to RAIL_SETTLE_MAX_MS. This stand-in shows only inside a rail container
 * marked data-company-rail="settling" (Jobs.tsx and CompanyLander both mark
 * it), over the hidden rail and out of its flow, so it moves nothing when
 * the rail appears; anywhere else it is display:none. Its bars are hidden
 * from a screen reader, which hears one line instead.
 */
export function RailSkeleton() {
  const { t } = useTranslation();
  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-0 z-10 hidden space-y-3 [[data-company-rail=settling]_&]:visible [[data-company-rail=settling]_&]:block"
      data-company-rail-skeleton=""
    >
      <span className="sr-only">{t("companyProfile.railLoading", "Loading what we know about this employer")}</span>
      {[0, 1].map((i) => (
        <div key={i} aria-hidden="true" className="rounded-xl border border-border bg-card p-5">
          <span className="block h-5 w-36 rounded bg-muted animate-pulse motion-reduce:animate-none" />
          <span className="mt-4 block h-4 w-full rounded bg-muted animate-pulse motion-reduce:animate-none" />
          <span className="mt-2 block h-4 w-11/12 rounded bg-muted animate-pulse motion-reduce:animate-none" />
          <span className="mt-2 block h-4 w-2/3 rounded bg-muted animate-pulse motion-reduce:animate-none" />
          {i === 0 ? <span className="mt-4 block h-8 w-48 rounded-md bg-muted animate-pulse motion-reduce:animate-none" /> : null}
        </div>
      ))}
    </div>
  );
}

/** The phone accordion after the third card. */
export function CompanyLanderAccordion(p: AboutEmployerProps) {
  return (
    <IntelScopeContext.Provider value={intelScope(p.profile.intel.intel, p.model)}>
      <AboutEmployerAccordion {...p} />
    </IntelScopeContext.Provider>
  );
}

/** Similar employers after the first page of results, on a phone. */
export function CompanySimilarAfterFirstPage({ model, profile }: { model: LanderModel; profile: CompanyProfileData }) {
  if (!model.sections.similar || model.variant === "zero") return null;
  return <SimilarCompaniesView rows={profile.similar} variant="inline" limit={6} />;
}

/**
 * The empty list column of a zero or uncarried page, under the company
 * header: the header already answers "No open roles right now · board read …"
 * and carries Watch, so the column adds the way out (similar employers, the
 * whole board) without repeating either.
 */
export function CompanyLanderEmpty({ model, token, profile, boardReadAt }: {
  model: LanderModel;
  token: string;
  profile: CompanyProfileData;
  boardReadAt: string | null;
}) {
  return <CompanyEmptyState model={model} token={token} boardReadAt={boardReadAt} similar={profile.similar} underHeader />;
}

export interface CompanyLanderProps extends Omit<CompanyLanderHeaderProps, "profile"> {
  record: HiringRecordInput | null;
  layoffRows: LayoffFiling[];
  howApplying?: ReactNode;
  /** The company variant of the filter bar (the design system's FilterBar). */
  filterBar?: ReactNode;
  /** The rendered job cards, in order. */
  cards: ReactNode[];
  /** "Load more" and anything after the list. */
  loadMore?: ReactNode;
  /** The filtered list's total, when a visitor filter is on. */
  matching?: { value: number; floor: boolean } | null;
  /** A job opened on a desktop: it takes the rail's place, with its own "Back to {name}". */
  detail?: ReactNode;
  /** The hiring record's reader has not answered yet (the rail waits for it, R9). */
  recordPending?: boolean;
}

/** The longest the rail stays unshown while its readers answer. */
export const RAIL_SETTLE_MAX_MS = 3500;

/**
 * THE RAIL APPEARS ONCE, WHOLE (R9). Its sections arrive from different
 * readers at different moments, and each one that landed above another moved
 * it: on Domino's the hiring record arrived over the pay card (0.166) and the
 * page then moved again (0.193), lab CLS 0.354 at 1280. The rail is laid out
 * but not shown (visibility: hidden, which a layout shift does not count)
 * until the employer reader and the record reader have both answered, or
 * RAIL_SETTLE_MAX_MS has passed, and then shown in one paint.
 */
export function useRailSettled(settled: boolean, token: string): boolean {
  // The wait that ran out is named for its company (round 15, r14 review L6):
  // a flag reset in an effect lasts one paint past a change of company, and
  // that paint showed the last company's rail as settled.
  const [timedOutFor, setTimedOutFor] = useState<string | null>(null);
  useEffect(() => {
    // A wait that ran out for a company left behind is forgotten: coming back
    // to it starts a new wait (round 15 review L4).
    setTimedOutFor(null);
    const h = setTimeout(() => setTimedOutFor(token), RAIL_SETTLE_MAX_MS);
    return () => clearTimeout(h);
  }, [token]);
  return settled || timedOutFor === token;
}

/**
 * A reader's "answered" flag, named for the company it answered for (round
 * 15, r14 review L6). A boolean set false in an effect stays true for the
 * first render of the next company, so a board instance reused for another
 * company drew the last one's settled state for a frame. This is settled only
 * while `key` is the key it was settled for: a new company starts unsettled
 * from its first render, and a late answer for the company left behind
 * settles nothing.
 */
export function useSettledFor(key: string): [boolean, (forKey: string | null) => void] {
  const [settledFor, setSettledFor] = useState<string | null>(null);
  return [settledFor === key, setSettledFor];
}

/**
 * The whole page body, in the order the spec gives:
 *   phone   header · filters · results line · cards 1-3 · About accordion ·
 *           cards 4+ · similar employers · load more
 *   desktop header · [ filters · results line · list | About rail or the
 *           opened job ]
 */
export function CompanyLander(p: CompanyLanderProps) {
  const profile = useCompanyProfile(p.token, p.model);
  const railShown = useRailSettled(!profile.intel.loading && !p.recordPending, p.token);
  const empty = p.model.variant === "zero" || p.model.variant === "uncarried";
  const about: AboutEmployerProps = {
    model: p.model, token: p.token, profile, record: p.record, layoffRows: p.layoffRows,
    payStated: p.payStated, howApplying: p.howApplying,
  };
  return (
    <div data-company-lander={p.model.variant}>
      <CompanyLanderHeader {...p} profile={profile} boardsInPanel />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-3">
          {!empty && p.filterBar}
          {empty ? (
            <CompanyLanderEmpty model={p.model} token={p.token} profile={profile} boardReadAt={p.boardReadAt} />
          ) : (
            <>
              <CompanyResultsLine model={p.model} shown={p.cards.length} matching={p.matching} boardReadAt={p.boardReadAt} />
              <div className="space-y-3" data-company-list="">
                {p.cards.slice(0, 3)}
                <div className="lg:hidden"><CompanyLanderAccordion {...about} /></div>
                {p.cards.slice(3)}
              </div>
              <div className="lg:hidden"><CompanySimilarAfterFirstPage model={p.model} profile={profile} /></div>
              {p.loadMore}
            </>
          )}
        </div>
        {p.model.variant !== "uncarried" && (
          <div className="hidden lg:block">
            {/* Only an opened job sticks: the profile rail is taller than the
                screen, and a sticky element taller than the viewport hides its
                own lower sections until the list ends. */}
            <div
              className={cn(p.detail ? "sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto space-y-3" : "space-y-3", !p.detail && !railShown && "invisible")}
              data-company-rail={p.detail || railShown ? "shown" : "settling"}
            >
              {p.detail ?? (
                <CompanyLanderRail
                  {...about}
                  profile={p.model.variant === "zero" ? { ...profile, similar: [] } : profile}
                  labelOf={p.labelOf}
                  onShowOnly={p.onShowOnly}
                />
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
