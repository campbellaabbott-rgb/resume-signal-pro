// The Entry-Level Index — a public page ranking who's actually hiring people
// early in their careers, counted from the board's own postings (the
// experience band each posting's title/description states, from companies'
// official ATS feeds). Every number is real; when a figure can't be computed
// yet the section explains itself instead of showing a fake.
//
// IT SAYS WHEN IT COUNTED. The page told readers its counts were "computed
// live from the board" and "from the live posting table at page load" while it
// served the hourly stats cache and never read the cache's computed_at or
// stale_parts (register L2-11). It now prints the hour the figures were
// counted, names any part the last refresh could not recompute, and says
// "counted when this page loaded" only on the path where that is true.

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Trans, useTranslation } from "react-i18next";
import { GraduationCap, ShieldCheck, Briefcase, MapPin } from "lucide-react";
import { SEO } from "@/components/seo/SEO";
import ShareLink from "@/components/share/ShareLink";
import { ENTRY_SHARE_LATEST, entryShareAnchor } from "@/lib/studies/entry-share-study";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { supabase } from "@/integrations/supabase/client";
import { useCompanyBoardHref } from "@/lib/seo/lander-manifest";
// The name the board's pages print for each board, as the baked table prints it (B02).
import { employerName } from "@/lib/company-display";
import { isBoardCategory } from "@/lib/job-board-categories";
import { HBarList } from "@/components/DataViz";
import { HowWeMeasure } from "@/components/HowWeMeasure";
// The dated entry-level-share-by-field study (get found round 24): the same builder the bake prints.
import { EntryShareStudy } from "@/components/studies/EntryShareStudy";
// The sources line below named nineteen platforms plus one that serves no
// rows, all typed by hand — the second time this line drifted. It reads the
// one array now. See src/config/ats-vendors.ts.
import { SERVING_SOURCE_LIST } from "@/config/ats-vendors";
import { VERIFY_ON_VIEW_AFTER_HOURS } from "@/lib/seo/source-copy";
import { FRESH_FENCE_DAYS } from "@/lib/hiring-trends-trust";
// The reader's language for every number and date (indexes round 5), as /hiring-trends prints them.
import { trendsIntlLocale, trendsNumber, trendsPercent } from "@/lib/trends-copy";
import { utcMinute } from "@/lib/ghost-answer";
import { trendsFieldLabel } from "@/pages/HiringTrends";

/** A tile that has not been answered yet, drawn INSTEAD of "—" while the read
 *  is in flight, so loading cannot be mistaken for a missing figure (the
 *  Ghost Job Index's rule, indexes round 1). */
const Skel = () => <span aria-hidden="true" className="inline-block h-7 w-20 rounded bg-muted animate-pulse align-middle" />;

interface Stats {
  total_entry: number;
  total_open: number;
  companies_with_entry: number;
  remote_entry: number;
  by_category: Record<string, number> | null;
}
interface Leader {
  company: string;
  company_token: string;
  entry_roles: number;
  open_roles: number;
}

const rpc = (fn: string, args?: Record<string, unknown>) =>
  (supabase as unknown as { rpc: (f: string, a?: Record<string, unknown>) => Promise<{ data: unknown }> }).rpc(fn, args);

// THE PAGE READS IN THE READER'S LANGUAGE (indexes round 5, 2027-01-01; owner
// 01-01, "Yes translate now"). Every sentence is an entryLevelIndex.* key in
// all nine locales, numbers and percentages follow the reader's locale, and
// the stamp is the UTC minute the bake prints. Field names are the board's own
// jobsPage.categories (the hand-typed English map is gone). The bake's
// /entry-level-index builder prints the same keys in the same order;
// src/test/indexes-r05-0101 holds the two to one text in every locale.

/** The cache parts this page reads, and how a stale one is named to a reader. */
export const ENTRY_PARTS: Record<string, string> = {
  entry_stats: "entryLevelIndex.partStats",
  entry_companies: "entryLevelIndex.partCompanies",
};

/** Where the figures on the page came from: the hourly cache (with its stamp
 *  and any part the last run could not recompute), or a live count made when
 *  the page loaded. Null until something has been read. */
type Basis = { kind: "cache"; at: string | null; stale: string[] } | { kind: "live" };

export default function EntryLevelIndex() {
  const { t, i18n } = useTranslation();
  const loc = trendsIntlLocale(i18n.language);
  const fmt = (n: number | null | undefined) => trendsNumber(n, loc);
  // SEO-010: an employer link goes to its written company page, or to the
  // live board filtered to the board when the bake wrote none.
  const companyHref = useCompanyBoardHref();
  const [stats, setStats] = useState<Stats | null>(null);
  const [leaders, setLeaders] = useState<Leader[]>([]);
  const [basis, setBasis] = useState<Basis | null>(null);
  /** "loading" until the reads settle; "unavailable" when none answered. */
  const [status, setStatus] = useState<"loading" | "ready" | "unavailable">("loading");

  useEffect(() => {
    (async () => {
      try {
        // Fast path: the hourly stats cache (the live aggregates are ~12s and
        // ~11s). Falls through to the live RPCs if the cache row isn't there.
        const { data: cacheRaw } = await Promise.resolve(rpc("get_stats_cache")).catch(() => ({ data: null }));
        const cache = (cacheRaw && typeof cacheRaw === "object" && !Array.isArray(cacheRaw)) ? (cacheRaw as Record<string, unknown>) : null;
        if (cache && cache.entry_stats && Array.isArray(cache.entry_companies)) {
          setStats(cache.entry_stats as Stats);
          setLeaders(cache.entry_companies as Leader[]);
          const stale = Array.isArray(cache.stale_parts)
            ? (cache.stale_parts as unknown[]).filter((x): x is string => typeof x === "string" && x in ENTRY_PARTS)
            : [];
          setBasis({ kind: "cache", at: typeof cache.computed_at === "string" ? cache.computed_at : null, stale });
          setStatus("ready");
          return;
        }
        const [s, l] = await Promise.all([
          rpc("get_entry_level_stats"),
          rpc("get_entry_level_companies", { p_limit: 25 }),
        ]);
        let srow = Array.isArray(s.data) ? (s.data[0] as Stats) : null;
        // Cold-cache RPCs can time out once and succeed warm — one spaced retry.
        if (!srow) {
          await new Promise((r) => setTimeout(r, 1500));
          const s2 = await rpc("get_entry_level_stats");
          srow = Array.isArray(s2.data) ? (s2.data[0] as Stats) : null;
        }
        if (srow) setStats(srow);
        if (Array.isArray(l.data)) setLeaders(l.data as Leader[]);
        if (srow) setBasis({ kind: "live" });
        setStatus(srow ? "ready" : "unavailable");
      } catch {
        /* RPCs not deployed yet — page still renders its explainer */
        setStatus("unavailable");
      }
    })();
  }, []);

  const topCategories = stats?.by_category
    ? Object.entries(stats.by_category).sort((a, b) => b[1] - a[1]).slice(0, 8)
    : [];
  const when = basis?.kind === "cache" ? utcMinute(basis.at) : null;
  const staleWords = basis?.kind === "cache" ? basis.stale.map((k) => t(ENTRY_PARTS[k])) : [];

  return (
    <div className="min-h-screen bg-background">
      <SEO
        title={t("entryLevelIndex.seoTitle")}
        description={t("entryLevelIndex.seoDescription", { tail: t("boardSource.tailNoOld") })}
        path="/entry-level-index"
        preferBakedHead
      />
      <Header />
      {/* pt-24, NOT py-10: the header is a fixed bar (h-14, lg:h-16) that emits
          no spacer, so py-10 put the H1 under it. id + tabIndex: the skip link
          in index.html targets #main-content (indexes round 1). */}
      <main id="main-content" tabIndex={-1} className="max-w-4xl mx-auto px-4 pt-24 pb-10 focus:outline-none">
        <div className="flex items-center gap-2 mb-2">
          <GraduationCap className="w-6 h-6 text-primary" />
          <h1 className="text-3xl md:text-4xl font-bold">{t("entryLevelIndex.h1")}</h1>
        </div>
        {/* The site's share control (get found round 30): the page's canonical with the study edition's anchor. */}
        <ShareLink className="mb-3" hash={entryShareAnchor(ENTRY_SHARE_LATEST)} />
        <p data-entry-intro="" className="text-muted-foreground mb-1">{t("entryLevelIndex.intro")}</p>
        <p data-entry-counted="" className="text-xs text-muted-foreground mb-8">
          {/* THIS LINE HAS NOW DRIFTED TWICE, IN BOTH DIRECTIONS. It first named
              10 systems while the board served 15 — omitting Workday, which
              alone was 52.1% of postings (303,098 of 581,576 on 2026-07-27), so
              a sources line that leaves out the majority source is false by
              omission however true each named item is. It was then filled in by
              hand and gained the opposite fault: it named the federal system as
              a source while the board served nothing from it. Both faults are
              the same defect, which is that this sentence held its own copy of
              a list. It interpolates now, and what it interpolates is the
              serving set, so neither direction can come back. */}
          <Trans i18nKey="entryLevelIndex.counted" values={{ sources: SERVING_SOURCE_LIST, tail: t("boardSource.tailNoOld") }} components={{ b: <b /> }} />
        </p>
        {basis?.kind === "cache" && when && (
          <p className="text-xs text-muted-foreground -mt-6 mb-8" data-basis="cache" data-entry-basis="">
            {staleWords.length === 0
              ? t("entryLevelIndex.countedAt", { when })
              : t(staleWords.length > 1 ? "entryLevelIndex.countedAtStaleMany" : "entryLevelIndex.countedAtStaleOne", {
                  when,
                  parts: staleWords.length > 1 ? t("entryLevelIndex.partsOr", { a: staleWords[0], b: staleWords[1] }) : staleWords[0],
                })}
          </p>
        )}
        {basis?.kind === "live" && (
          <p className="text-xs text-muted-foreground -mt-6 mb-8" data-basis="live">{t("entryLevelIndex.countedLive")}</p>
        )}

        {/* Headline stats: a skeleton while the read is in flight, a sentence
            when it failed, the figures when they arrived (indexes round 1). */}
        {status === "unavailable" && (
          <p data-entry-unavailable className="rounded-xl border border-border bg-muted/20 p-4 mb-8 text-sm text-muted-foreground">
            <Trans i18nKey="entryLevelIndex.unavailable" components={{ browse: <Link to="/jobs?experience=entry" className="text-primary hover:underline" /> }} />
          </p>
        )}
        {status !== "unavailable" && (
        <div data-entry-tiles="" aria-busy={status === "loading"} className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-8">
          <div className="rounded-xl border border-border bg-card p-4">
            <div data-v="" className="text-2xl font-bold text-foreground">{status === "loading" ? <Skel /> : fmt(stats?.total_entry)}</div>
            <div data-l="" className="text-[11px] text-muted-foreground mt-0.5">{t("entryLevelIndex.totalCaption")}</div>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <div data-v="" className="text-2xl font-bold text-foreground">{status === "loading" ? <Skel /> : fmt(stats?.companies_with_entry)}</div>
            {/* FEEDS, NOT COMPANIES. get_entry_level_stats returns
                count(DISTINCT company_token) — one per feed token — and one
                employer runs several (PwC ships five Workday sub-sites). The
                Ghost Job Index published the same shape of figure under the
                same wrong noun until a guard caught it there; the caption says
                what the number is. */}
            <div data-l="" className="text-[11px] text-muted-foreground mt-0.5">{t("entryLevelIndex.tileBoards")}</div>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <div data-v="" className="text-2xl font-bold text-foreground">{status === "loading" ? <Skel /> : fmt(stats?.remote_entry)}</div>
            <div data-l="" className="text-[11px] text-muted-foreground mt-0.5">{t("entryLevelIndex.tileRemote")}</div>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <div data-v="" className="text-2xl font-bold text-foreground">
              {status === "loading" ? <Skel /> : stats && stats.total_open > 0 ? trendsPercent(Math.round((100 * stats.total_entry) / stats.total_open), loc) : "—"}
            </div>
            <div data-l="" className="text-[11px] text-muted-foreground mt-0.5">{t("entryLevelIndex.tileShare")}</div>
          </div>
        </div>
        )}

        {/* Leaderboard */}
        {leaders.length > 0 && (
          <div className="mb-8" data-entry-leaders="">
            <h2 className="text-lg font-semibold flex items-center gap-2 mb-3">
              {/* The list is ranked by SHARE (S13-090), so the heading names
                  the share it is ranked on, and promises no one their odds
                  (FACTS-06, the owner's decision of 2026-11-19). */}
              <Briefcase className="w-4 h-4 text-primary" /> {t("entryLevelIndex.leadersHeading", "Boards with the largest early-career share right now")}
            </h2>
            <div className="rounded-2xl border border-border bg-card overflow-hidden">
              {leaders.map((c, i) => (
                <Link
                  key={c.company_token}
                  to={companyHref(c.company_token, "experience=entry")}
                  data-entry-row=""
                  className={`flex items-center gap-3 px-4 py-2.5 hover:bg-muted/40 transition-colors ${i > 0 ? "border-t border-border/60" : ""}`}
                >
                  <span className="text-xs text-muted-foreground w-5 shrink-0">{i + 1}</span>
                  <span data-c="" className="flex-1 text-sm font-medium text-foreground truncate">{employerName(c.company_token, c.company)}</span>
                  <span data-c="" className="text-[11px] text-success font-semibold shrink-0">
                    {c.open_roles > 0 ? t("entryLevelIndex.rowShare", { pct: trendsPercent(Math.round((100 * c.entry_roles) / c.open_roles), loc) }) : "—"}
                  </span>
                  <span data-c="" className="text-[11px] text-muted-foreground shrink-0 w-28 text-right">{t("entryLevelIndex.rowCount", { entry: fmt(c.entry_roles), open: fmt(c.open_roles) })}</span>
                </Link>
              ))}
            </div>
            {/* THE CAPTION DESCRIBED A RANKING THE RPC STOPPED DOING.
                get_entry_level_companies was changed on 20260908134000 to
                order by the SHARE of a board's served roles we classify
                early-career (raw count as the tie-break), because ranking on
                the count only ever answers "who posts the most" and returns a
                list of the largest boards. The floors moved with it —
                entry_roles >= 10 AND open_roles >= 50, not "minimum 5". This
                caption kept the old rule and the old floor, so a reader saw
                219 above 106 above 139 under a sentence promising descending
                counts. The share is now printed in the row as well: ranking on
                one number while showing another is the defect, not the wording. */}
            <p data-entry-leaders-caption="" className="text-[11px] text-muted-foreground mt-2">{t("entryLevelIndex.leadersCaption", { minEntry: 10, minOpen: 50 })}</p>
          </div>
        )}

        {/* Where the entry-level jobs are */}
        {topCategories.length > 0 && (
          <div className="mb-8" data-entry-fields="">
            <h2 className="text-lg font-semibold flex items-center gap-2 mb-3">
              <MapPin className="w-4 h-4 text-primary" /> {t("entryLevelIndex.fieldsTitle")}
            </h2>
            <div className="rounded-2xl border border-border bg-card p-4">
              <HBarList
                items={topCategories.map(([cat, n]) => ({ key: cat, label: trendsFieldLabel(t, cat), value: n }))}
                locale={loc}
                renderLabel={(it) => (
                  <Link
                    to={isBoardCategory(it.key) ? `/jobs?category=${it.key}&experience=entry` : `/jobs?experience=entry`}
                    className="hover:text-primary hover:underline"
                  >
                    {it.label}
                  </Link>
                )}
              />
            </div>
          </div>
        )}

        {/* Methodology */}
        <div className="rounded-2xl border border-border bg-muted/30 p-5">
          <h2 data-entry-method-title="" className="text-sm font-semibold mb-2 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-success" /> {t("entryLevelIndex.methodTitle")}
          </h2>
          <ul data-entry-method="" className="text-[13px] text-muted-foreground space-y-1.5">
            <li>· {t("entryLevelIndex.method1")}</li>
            {/* WAS "is dropped after 30 days, and is re-checked live when you
                click Apply": the rule drops a DATED posting past 30 days, and
                the board re-asks the employer when a posting is OPENED and our
                last read is older than VERIFY_ON_VIEW_AFTER_HOURS, where the
                system allows it -- the Ghost Job Index's own sentence. */}
            <li>· {t("entryLevelIndex.method2", { days: FRESH_FENCE_DAYS })}</li>
            {/* The Ghost Job Index's own sentence, in the reader's language now (indexes round 5). */}
            <li>· {t("ghostIndex.methodRecheck", { hours: VERIFY_ON_VIEW_AFTER_HOURS })}</li>
            <li>· {t("entryLevelIndex.method4")}</li>
          </ul>
          <div data-entry-links="" className="mt-4 flex flex-wrap gap-4">
            <Link to="/jobs?experience=entry" className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
              {t("entryLevelIndex.linkBoard")}
            </Link>
            <Link to="/hiring-trends" className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
              {t("entryLevelIndex.linkTrends")}
            </Link>
            <Link to="/ghost-job-index" className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
              {t("entryLevelIndex.linkGhost")}
            </Link>
          </div>
        </div>
        <HowWeMeasure
          summary={t("entryLevelIndex.howSummary")}
          items={ENTRY_HOW_KEYS.map(([term, method]) => ({ term: t(term), method: t(method) }))}
        />
        <EntryShareStudy />
      </main>
      <Footer />
    </div>
  );
}

/** "How we measure", as term and method keys, in the order the bake prints them. */
export const ENTRY_HOW_KEYS = [
  ["entryLevelIndex.howClassTerm", "entryLevelIndex.howClassMethod"],
  ["entryLevelIndex.howAuditTerm", "entryLevelIndex.howAuditMethod"],
  ["entryLevelIndex.howCountsTerm", "entryLevelIndex.howCountsMethod"],
] as const;
