// Similar employers on a company page: other boards hiring in the same
// dominant field, ranked by open roles, excluded boards filtered server-side.
// Turns a company page from a leaf into a hub.
//
// WHAT A ROW MAY SAY (design spec 5.5g, audit CP25). get_similar_companies
// ranks by field alone: its rows carry no country and no as-of. So the
// heading says "(any country)" rather than implying a local peer, a row's
// open-role count prints only when the reader returns the day it was counted
// (open_roles_as_of; today's reader returns none, so no count prints), and a
// headcount prints only with the date it was true (D11, datedHeadcount).
// Counts that do print are grouped in the reader's language.
//
// WHERE IT GOES. In the rail on a desktop, after the first page of results on
// a phone, and inside the empty state of a board with no open roles. One
// view, three placements; the data is read once per token while in flight.
// ONCE PER PAGE (companies round 17): the company page also drew the same six
// employers again, full width under the older roles, so a desktop reader met
// them in the rail and again at the foot, and a phone reader after page one
// and again at the foot. Jobs.tsx now draws that "page" placement only where
// the lander places none of its own (similarFootPlacement).
//
// WHAT A ROW SHOWS (companies round 17): the employer's own logo where the
// directory carries one (public/logos/, read in the directory's lazy chunk,
// so this module does not carry the well-known list), else its tinted
// initials in the same box, then its name. Under the list, one link to the
// field's own page (/jobs/field/<slug>), where every employer hiring in the
// field is; the bake prints the same heading and link on the company page a
// crawler reads (scripts/prerender-company-peers.mjs).
//
// SECTOR PEERS (companies round 18): the field list is the employers with the
// most open roles in the page's largest field, so a broad field gave every
// page the same few big employers (Anthropic's page: Accenture, AECOM,
// Leidos). A page whose board is on the directory's well-known list now lists
// the other well-known employers in its sector instead, ranked by how closely
// the field mix of their newest roles matches its own (sector-peers.ts, read
// lazily with the well-known list), each row naming its largest field
// ("Mostly" only over half, else "Most often", the directory tiles' rule);
// the list links the sector on /companies. Any other page, a sector with too
// few employers hiring, or a failed read keeps the field list. Either list
// says in one line what "similar" means.

import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useCompanyProfileLink } from "@/lib/seo/lander-manifest";
import { ArrowRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { supabase } from "@/integrations/supabase/client";
import { datedHeadcount } from "@/lib/headcount";
import { inflight } from "@/lib/company/inflight";
import { count as fmtCount, date as fmtDate } from "@/lib/format";
import { tPlural } from "@/lib/company/plural";
import { cn } from "@/lib/utils";
import { isCollidedToken } from "@/lib/board-collisions";
import { isUsajobsBoard, type LanderModel } from "@/lib/company/lander-model";
import { isBoardCategory } from "@/lib/job-board-categories";
import { CompanyMark } from "@/components/companies/CompanyMark";
// Types only (erased): the module itself is loaded with import() below.
import type { KnownCategory } from "@/components/companies/sector-peers";
import type { TFunction } from "i18next";

// A chunk that fails to load (a stale chunk after a deploy, a dropped line)
// leaves the initials, never an error thrown into the page (review L2).
const CompanyLogo = lazy(() => import("@/components/companies/CompanyLogo")
  .then((m) => ({ default: m.CompanyLogo }))
  .catch(() => ({ default: ({ name, className }: { name: string; tokens: readonly string[]; size?: "sm" | "md" | "lg"; className?: string }) => <CompanyMark name={name} size="sm" className={className} /> })));

/** One 32 px box for the logo and for the initials that stand in while it loads, or for good. */
const ROW_LOGO_BOX = "h-8 w-8 text-[11px]";

function RowLogo({ name, token }: { name: string; token: string }) {
  const mark = <CompanyMark name={name} size="sm" className={ROW_LOGO_BOX} />;
  return (
    <Suspense fallback={mark}>
      <CompanyLogo name={name} tokens={[token]} size="sm" className={ROW_LOGO_BOX} />
    </Suspense>
  );
}

/**
 * WHERE THE FULL-WIDTH SECTION AT THE COMPANY PAGE'S FOOT GOES (round 17):
 * only where the lander does not already show the same employers.
 *   - No similar section in the model (uncarried: a token we do not carry,
 *     whose reader the lander skips too): nowhere (review L1).
 *   - A board with no open roles (zero): nowhere; its empty state lists them.
 *   - A results list on screen: the desktop rail and the phone list after
 *     page one carry them; but on a desktop an opened posting takes the
 *     rail's place, and its list with it, so then the foot carries them on a
 *     desktop only ("desktop").
 *   - No results list (a filter that matched nothing, an error, a refused
 *     read): the desktop rail still carries them, the phone list after page
 *     one is not drawn, so the foot carries them on a phone only ("phone",
 *     review M1), the way out when a filter found nothing.
 *   - Still loading: nowhere yet.
 */
export type SimilarResults = "loading" | "list" | "none";
export function similarFootPlacement(
  model: Pick<LanderModel, "sections" | "variant"> | null | undefined,
  { postingOpen, results }: { postingOpen: boolean; results: SimilarResults },
): "desktop" | "phone" | null {
  if (!model?.sections.similar || model.variant === "zero") return null;
  if (results === "none") return "phone";
  if (results === "list" && postingOpen) return "desktop";
  return null;
}

export interface SimilarRow {
  company: string;
  company_token: string;
  open_roles: number;
  /** The day open_roles was counted. Not returned today, so no count prints. */
  open_roles_as_of?: string | null;
  employees: number | null;
  /** The day the count was true; today's reader returns none, so no count prints (D11). */
  employees_as_of?: string | null;
  employee_basis: string | null;
  category: string;
  /** Round 18: "sector" when the row is a well-known employer in the page's own sector (sector-peers.ts). */
  basis?: "sector";
  sector?: KnownCategory;
  /** Sector rows: the fields (board slugs) its newest roles share with the page's board, in its order. */
  shared?: string[];
  /** Sector rows: its largest field. */
  top?: string | null;
  /** Sector rows: what the row prints, its own largest field(s) (SECTOR_ROW_FIELDS), in its order. */
  tops?: string[];
  /** Sector rows: roles read in tops[0], and roles read, for "Mostly" (over half) or "Most often" (review H1). */
  top_n?: number | null;
  read_n?: number | null;
  /** Sector rows: when its newest roles were read (the basis of `shared`). */
  read_at?: string | null;
}

const PLAIN_DATE = /^\d{4}-\d{2}-\d{2}/;
/** The directory's "Mostly" cut (directory-model.ts MOSTLY_SHARE), copied here so this module does not load the directory model; a test holds them equal. */
const MOSTLY_SHARE = 0.5;

/**
 * A ROW THE LIST MAY SHOW UNDER "companies … from their own career systems"
 * (S13-120). The live reader returned the federal listing site as one
 * employer, named after one agency ('Veterans Health Administration',
 * /jobs/company/usajobs), and a board name two hiring systems share is not
 * one employer either. Migration 20261012136000 drops both server-side; until
 * it is live everywhere, the page drops them too.
 */
export const similarRowShown = (r: SimilarRow): boolean =>
  !!r && typeof r.company === "string" && typeof r.company_token === "string" && !isUsajobsBoard(r.company_token, null) && !isCollidedToken(r.company_token);

/** get_similar_companies for one token, asked once while in flight. Empty until it answers, and on failure. */
const NO_ROWS: SimilarRow[] = [];
function useFieldSimilar(companyToken: string | null | undefined, enabled: boolean, limit: number): SimilarRow[] {
  const [answer, setAnswer] = useState<{ token: string; rows: SimilarRow[] }>({ token: "", rows: [] });
  // Rows answered for another token are never shown (review L4).
  const rows = answer.token === companyToken ? answer.rows : NO_ROWS;
  const setRows = (r: SimilarRow[]) => setAnswer({ token: companyToken ?? "", rows: r });
  useEffect(() => {
    let cancelled = false;
    setRows([]);
    if (!companyToken || !enabled) return;
    inflight(`get_similar_companies:${companyToken}:${limit}`, async () => {
      const { data } = await (supabase as unknown as {
        rpc: (f: string, a?: Record<string, unknown>) => Promise<{ data: unknown }>;
      }).rpc("get_similar_companies", { p_token: companyToken, p_limit: limit });
      return data;
    }).then((data) => {
      if (!cancelled && Array.isArray(data)) {
        setRows((data as SimilarRow[]).filter(similarRowShown));
      }
    }).catch(() => { /* additive module */ });
    return () => { cancelled = true; };
  }, [companyToken, enabled, limit]);
  return rows;
}

/**
 * How long the page waits for the sector read before it shows the field list
 * (a hung read must not leave the page with no list). Past it, a late answer
 * is ignored, so the list never swaps under the reader.
 */
export const SECTOR_WAIT_MS = 6000;

type SectorRead = { token: string; rows: SimilarRow[] | null };

/**
 * A token's settled sector answer, kept for the page's lifetime (review L1):
 * the foot list mounts only when a posting opens, long after the rail's read
 * settled, and must show the same list, not ask again and maybe time out into
 * the field list. Timeouts are kept too, for the same reason.
 */
const sectorSettled = new Map<string, SimilarRow[] | null>();
/** Test hook: forget every settled answer. */
export function resetSectorPeers(): void { sectorSettled.clear(); }

/**
 * The sector peers for one token (sector-peers.ts, loaded lazily with the
 * well-known list): undefined while asked, null for "use the field list" (not
 * a well-known board, too few hiring, a failed or late read), else the rows.
 */
function useSectorSimilar(companyToken: string | null | undefined, enabled: boolean): SimilarRow[] | null | undefined {
  const [read, setRead] = useState<SectorRead | null>(null);
  useEffect(() => {
    let settled = false;
    if (!companyToken || !enabled) { setRead(null); return; }
    const token = companyToken;
    if (sectorSettled.has(token)) { setRead({ token, rows: sectorSettled.get(token)! }); return; }
    setRead(null);
    const land = (rows: SimilarRow[] | null) => {
      if (settled) return;
      settled = true;
      if (!sectorSettled.has(token)) sectorSettled.set(token, rows);
      setRead({ token, rows: sectorSettled.get(token)! });
    };
    const timer = setTimeout(() => land(null), SECTOR_WAIT_MS);
    inflight(`sector_peers:${token}`, async () => {
      const m = await import("@/components/companies/sector-peers");
      return m.readSectorPeers(token, (f, a) => (supabase as unknown as {
        rpc: (f: string, a?: Record<string, unknown>) => PromiseLike<{ data?: unknown; error?: unknown }>;
      }).rpc(f, a), undefined, (tok) => similarRowShown({ company: "x", company_token: tok } as SimilarRow));
    }).then((peers) => {
      // open_roles is left at 0 with no as-of, so it never prints: `read` is a sample size, not the open-role count (review L3).
      const rows = (peers ?? []).map((p): SimilarRow => ({
        company: p.name, company_token: p.token, open_roles: 0, employees: null, employee_basis: null,
        category: p.shared[0] ?? p.top ?? "", basis: "sector", sector: p.sector, shared: p.shared, top: p.top, tops: p.tops,
        top_n: p.topN, read_n: p.read, read_at: p.readAt,
      })).filter(similarRowShown);
      land(rows.length >= 3 ? rows : null);
    }).catch(() => land(null));
    return () => { settled = true; clearTimeout(timer); };
  }, [companyToken, enabled]);
  if (!companyToken || !enabled) return null;
  if (!read || read.token !== companyToken) return undefined;
  return read.rows;
}

/**
 * The similar employers one company page shows: its sector peers when its
 * board is a well-known employer with at least three peers hiring (round 18),
 * else the employers hiring most in its largest field. Empty while either is
 * still being asked, so the list never swaps from one to the other on screen.
 */
export function useSimilarCompanies(companyToken: string | null | undefined, enabled = true, limit = 6): SimilarRow[] {
  const field = useFieldSimilar(companyToken, enabled, limit);
  const sector = useSectorSimilar(companyToken, enabled);
  return useMemo(() => {
    if (sector === undefined) return NO_ROWS;
    if (sector && sector.length) return sector.slice(0, limit);
    return field;
  }, [sector, field, limit]);
}

/** A sector's name, each a literal key (the shard test sees every one called); the same words as the /companies rails. */
function sectorName(t: TFunction, c: KnownCategory): string {
  switch (c) {
    case "ai": return t("companyProfile.directory.catAi", "AI");
    case "tech": return t("companyProfile.directory.catTech", "Tech");
    case "finance": return t("companyProfile.directory.catFinance", "Finance");
    case "health": return t("companyProfile.directory.catHealth", "Health");
    case "retail": return t("companyProfile.directory.catRetail", "Retail and consumer goods");
    case "consumer": return t("companyProfile.directory.catConsumer", "Travel and media");
    case "industry": return t("companyProfile.directory.catIndustry", "Industry and logistics");
    case "government": return t("companyProfile.directory.catGovernment", "Defense and government");
  }
}

export function SimilarCompaniesView({ rows, variant = "page", limit, headingLevel = 2 }: {
  rows: SimilarRow[];
  /** "page": full-width section; "rail": the desktop rail; "inline": inside an empty state or after page one. */
  variant?: "page" | "rail" | "inline";
  limit?: number;
  headingLevel?: 2 | 3;
}) {
  const { t, i18n } = useTranslation();
  // SEO-010: an employer link goes to its written company page, or to the
  // live board filtered to the board when the bake wrote none.
  // A similar employer opens its profile: the written page, or the profile
  // address with rel="nofollow" when the bake wrote none (SEO-010).
  const profileLink = useCompanyProfileLink();
  const shown = typeof limit === "number" ? rows.slice(0, limit) : rows;
  if (shown.length === 0) return null;
  const lang = i18n.language || "en";
  const field = t(`jobsPage.categories.${shown[0].category}`, shown[0].category);
  // Round 18: a well-known employer's own sector, when the rows are its sector peers.
  const sector = shown[0].basis === "sector" && shown[0].sector ? shown[0].sector : null;
  const sectorLabel = sector ? sectorName(t, sector) : "";
  // The field's own page, when the category is one the board has a page for.
  const fieldSlug = !sector && isBoardCategory(shown[0].category) ? shown[0].category : null;
  // The day the sector rows' fields were read: the newest of their read stamps.
  const readOn = sector ? shown.map((r) => r.read_at).filter((d): d is string => typeof d === "string" && PLAIN_DATE.test(d)).sort().pop() ?? null : null;
  const H = (headingLevel === 3 ? "h3" : "h2") as "h2" | "h3";

  return (
    <section
      data-similar-employers={variant}
      className={cn(
        variant === "page" && "container py-8",
        variant === "rail" && "rounded-lg border border-border bg-card p-4",
        variant === "inline" && "pt-2",
      )}
    >
      <H className="text-base font-semibold text-foreground">
        {sector
          ? t("companyProfile.similar.sectorTitle", "Similar employers in {{sector}}", { sector: sectorLabel })
          : t("companyProfile.similar.title", "Also hiring in {{field}} (any country)", { field })}
      </H>
      {/* WHAT "SIMILAR" MEANS, in one plain line (round 18). */}
      <p className="text-meta text-muted-foreground mt-0.5 mb-2" data-similar-basis={sector ? "sector" : "field"}>
        {sector
          ? readOn
            ? t("companyProfile.similar.sectorBasisOn", "Similar here means: well-known employers we file under {{sector}}, as we do this one, ranked by how closely the fields of their newest open roles match this employer's own (read {{date}}).", { sector: sectorLabel, date: fmtDate(readOn, { lng: lang }) })
            : t("companyProfile.similar.sectorBasis", "Similar here means: well-known employers we file under {{sector}}, as we do this one, ranked by how closely the fields of their newest open roles match this employer's own.", { sector: sectorLabel })
          : t("companyProfile.similar.fieldBasis", "Similar here means: the employers with the most open roles in {{field}}, this employer's largest field, each read from its own hiring system.", { field })}
      </p>
      <ul
        className={cn(
          "grid gap-1.5",
          variant === "page" && "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
          // A phone at 420 px and up has room for two names side by side.
          variant === "inline" && "grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-1",
        )}
        data-similar-list=""
      >
        {shown.map((r) => {
          // A headcount prints with the date it was true or not at all (D11).
          const head = datedHeadcount(r);
          const counted = typeof r.open_roles === "number" && typeof r.open_roles_as_of === "string" && PLAIN_DATE.test(r.open_roles_as_of);
          // A sector row says what the employer hires for most, from the same read that ranked it (round 18),
          // so a reader can tell OpenAI's mix from Harvey's at a glance.
          // "Mostly" only when that field is over half the roles read, the directory tiles' own rule
          // (MOSTLY_SHARE, review H1); else "Most often".
          const topLabel = r.basis === "sector" && r.tops && r.tops.length ? t(`jobsPage.categories.${r.tops[0]}`, r.tops[0]) : null;
          const mostly = typeof r.top_n === "number" && typeof r.read_n === "number" && r.read_n > 0 && r.top_n / r.read_n > MOSTLY_SHARE;
          const why = topLabel === null ? null
            : mostly ? t("companyProfile.directory.mostlyField", "Mostly {{field}}", { field: topLabel })
            : t("companyProfile.directory.mostOftenField", "Most often {{field}}", { field: topLabel });
          return (
            <li key={r.company_token}>
              <Link
                to={profileLink(r.company_token).href}
                rel={profileLink(r.company_token).rel}
                className="group flex min-h-11 items-center gap-3 rounded-md border border-border bg-card px-2.5 py-2 transition-colors hover:border-border-strong hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none"
              >
                <RowLogo name={r.company} token={r.company_token} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-foreground truncate">{r.company}</span>
                  {why && <span className="block text-xs text-muted-foreground truncate" data-similar-why="">{why}</span>}
                  {(counted || head) && (
                    <span className="block text-xs text-muted-foreground">
                      {counted && tPlural(t, "companyProfile.similar.openRolesAsOf", r.open_roles, { n: fmtCount(r.open_roles, { lng: lang }), date: fmtDate(r.open_roles_as_of!, { lng: lang }) }, "{{n}} open role · as of {{date}}", "{{n}} open roles · as of {{date}}")}
                      {counted && head && " · "}
                      {head && (
                        // Basis label rides along (same keys the intel panel uses) —
                        // an unattributed headcount reads as our claim; it isn't.
                        <>
                          {t("jobsPage.similar.employees", "≈{{n}} employees", { n: fmtCount(head.n, { lng: lang }) })}
                          {" ("}{r.employee_basis === "yc_self_reported"
                            ? t("jobsPage.intel.basisYc", "YC profile")
                            : t("jobsPage.intel.basisPr", "public records")}{", "}{t("jobsPage.intel.asOf", "as of {{date}}", { date: head.asOf })}{")"}
                        </>
                      )}
                    </span>
                  )}
                </span>
                <ArrowRight className="w-4 h-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary shrink-0 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0" aria-hidden="true" />
              </Link>
            </li>
          );
        })}
      </ul>
      {sector ? (
        <p className="mt-2.5 text-sm">
          <Link
            to={`/companies?sector=${sector}#known-employers`}
            className="inline-flex min-h-11 items-center gap-1 rounded-sm font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0"
            data-similar-sector-link=""
          >
            {t("companyProfile.similar.sectorLink", "See every well-known employer in {{sector}}", { sector: sectorLabel })}
          </Link>
        </p>
      ) : fieldSlug ? (
        <p className="mt-2.5 text-sm">
          <Link
            to={`/jobs/field/${fieldSlug}`}
            className="inline-flex min-h-11 items-center gap-1 rounded-sm font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0"
            data-similar-field-link=""
          >
            {t("companyProfile.similar.fieldLink", "See all {{field}} jobs", { field })}
          </Link>
        </p>
      ) : null}
    </section>
  );
}

export function SimilarCompanies({ companyToken }: { companyToken: string }) {
  const rows = useSimilarCompanies(companyToken);
  return <SimilarCompaniesView rows={rows} variant="page" />;
}
