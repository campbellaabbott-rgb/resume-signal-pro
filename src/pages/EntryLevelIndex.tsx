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
import { useTranslation } from "react-i18next";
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

// en-US, as the bake prints this English page and as its own as-of line does
// (S14X-255): with no locale a count followed the browser instead.
const fmt = (n: number | null | undefined) => (typeof n === "number" ? n.toLocaleString("en-US") : "—");

// Human labels for category slugs on an English-only SEO page — mirrors
// jobsPage.categories in en.json (this page doesn't load i18n).
const CAT_LABELS: Record<string, string> = {
  engineering: "Engineering & IT", data_ai: "Data & AI", design: "Design", product: "Product",
  marketing: "Marketing & Comms", sales: "Sales & Partnerships", customer: "Customer Service & Support",
  finance: "Finance & Accounting", legal: "Legal & Compliance", people_hr: "HR & Recruiting",
  operations: "Operations & Logistics", healthcare: "Healthcare & Clinical", science: "Science & Research",
  education: "Education", hospitality_retail: "Hospitality & Retail", security: "Security & Cybersecurity",
  admin: "Administrative", other: "Other",
};

/** The cache parts this page reads, and how a stale one is named to a reader. */
const ENTRY_PARTS: Record<string, string> = {
  entry_stats: "the early-career totals",
  entry_companies: "the board ranking",
};

/** Where the figures on the page came from: the hourly cache (with its stamp
 *  and any part the last run could not recompute), or a live count made when
 *  the page loaded. Null until something has been read. */
type Basis = { kind: "cache"; at: string | null; stale: string[] } | { kind: "live" };

export default function EntryLevelIndex() {
  const { t } = useTranslation();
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

  return (
    <div className="min-h-screen bg-background">
      <SEO
        title="The Entry-Level Index: Who's Hiring Entry-Level Right Now"
        description={`A live ranking of companies with real entry-level openings — junior, graduate, and early-career roles counted from companies' official job boards, refreshed all day: ${t("boardSource.tailNoOld")}.`}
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
          <h1 className="text-3xl md:text-4xl font-bold">The Entry-Level Index</h1>
        </div>
        {/* The site's share control (get found round 30): the page's canonical with the study edition's anchor. */}
        <ShareLink className="mb-3" hash={entryShareAnchor(ENTRY_SHARE_LATEST)} />
        <p className="text-muted-foreground mb-1">
          "Entry-level, 5 years' experience required" is a running joke for a reason. This page counts the real thing:
          openings whose own titles and requirements say early-career — internships, junior, graduate, and 0–2 year roles —
          and ranks each job board by the share of its open roles that are early-career, not by who posts the most.
        </p>
        <p className="text-xs text-muted-foreground mb-8">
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
          Counted from employers' <b>official</b> job boards ({SERVING_SOURCE_LIST}) — {t("boardSource.tailNoOld")}.
        </p>
        {basis?.kind === "cache" && basis.at && (
          <p className="text-xs text-muted-foreground -mt-6 mb-8" data-basis="cache">
            Counted {new Date(basis.at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}, refreshed hourly.
            {basis.stale.length > 0 && (
              <> The last refresh could not recompute {basis.stale.map((k) => ENTRY_PARTS[k]).join(" or ")}, so {basis.stale.length > 1 ? "those are" : "that is"} from an earlier hour.</>
            )}
          </p>
        )}
        {basis?.kind === "live" && (
          <p className="text-xs text-muted-foreground -mt-6 mb-8" data-basis="live">Counted when this page loaded.</p>
        )}

        {/* Headline stats: a skeleton while the read is in flight, a sentence
            when it failed, the figures when they arrived (indexes round 1). */}
        {status === "unavailable" && (
          <p data-entry-unavailable className="rounded-xl border border-border bg-muted/20 p-4 mb-8 text-sm text-muted-foreground">
            We could not read the early-career counts just now. We would rather say so than print a figure we have not
            counted. Reload the page to try again, or{" "}
            <Link to="/jobs?experience=entry" className="text-primary hover:underline">browse the entry-level openings</Link> on the live board.
          </p>
        )}
        {status !== "unavailable" && (
        <div data-entry-tiles aria-busy={status === "loading"} className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-8">
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="text-2xl font-bold text-foreground">{status === "loading" ? <Skel /> : fmt(stats?.total_entry)}</div>
            <div className="text-[11px] text-muted-foreground mt-0.5">{t("entryLevelIndex.totalCaption", "live entry-level openings right now")}</div>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="text-2xl font-bold text-foreground">{status === "loading" ? <Skel /> : fmt(stats?.companies_with_entry)}</div>
            {/* FEEDS, NOT COMPANIES. get_entry_level_stats returns
                count(DISTINCT company_token) — one per feed token — and one
                employer runs several (PwC ships five Workday sub-sites). The
                Ghost Job Index published the same shape of figure under the
                same wrong noun until a guard caught it there; the caption says
                what the number is. */}
            <div className="text-[11px] text-muted-foreground mt-0.5">company job boards carrying at least one — feed tokens, so an employer with several sub-boards counts once per board</div>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="text-2xl font-bold text-foreground">{status === "loading" ? <Skel /> : fmt(stats?.remote_entry)}</div>
            <div className="text-[11px] text-muted-foreground mt-0.5">of them are remote</div>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="text-2xl font-bold text-foreground">
              {status === "loading" ? <Skel /> : stats && stats.total_open > 0 ? `${Math.round((100 * stats.total_entry) / stats.total_open)}%` : "—"}
            </div>
            <div className="text-[11px] text-muted-foreground mt-0.5">share of all openings on this board</div>
          </div>
        </div>
        )}

        {/* Leaderboard */}
        {leaders.length > 0 && (
          <div className="mb-8">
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
                  className={`flex items-center gap-3 px-4 py-2.5 hover:bg-muted/40 transition-colors ${i > 0 ? "border-t border-border/60" : ""}`}
                >
                  <span className="text-xs text-muted-foreground w-5 shrink-0">{i + 1}</span>
                  <span className="flex-1 text-sm font-medium text-foreground truncate">{employerName(c.company_token, c.company)}</span>
                  <span className="text-[11px] text-success font-semibold shrink-0">
                    {c.open_roles > 0 ? `${Math.round((100 * c.entry_roles) / c.open_roles)}% early-career` : "—"}
                  </span>
                  <span className="text-[11px] text-muted-foreground shrink-0 w-28 text-right">{fmt(c.entry_roles)} of {fmt(c.open_roles)} open</span>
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
            <p className="text-[11px] text-muted-foreground mt-2">
              Ranked by the share of a board's open roles that are early-career — not by who posts the most, which only ranks the
              largest boards — with the raw count as the tie-break. Listed with at least 10 early-career openings and at least 50
              open roles. One row per job board, so an employer running several counts once per board. Every link goes to that
              board's live roles here.
            </p>
          </div>
        )}

        {/* Where the entry-level jobs are */}
        {topCategories.length > 0 && (
          <div className="mb-8">
            <h2 className="text-lg font-semibold flex items-center gap-2 mb-3">
              <MapPin className="w-4 h-4 text-primary" /> Where the entry-level jobs are
            </h2>
            <div className="rounded-2xl border border-border bg-card p-4">
              <HBarList
                items={topCategories.map(([cat, n]) => ({ key: cat, label: CAT_LABELS[cat] ?? cat, value: n }))}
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
          <h2 className="text-sm font-semibold mb-2 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-success" /> How we count it
          </h2>
          <ul className="text-[13px] text-muted-foreground space-y-1.5">
            <li>· A role counts as entry-level when its own title or stated requirements say so — internship, junior, graduate, or ≤2 years' experience. We classify from the posting's text; we never guess from the salary or the team.</li>
            {/* WAS "is dropped after 30 days, and is re-checked live when you
                click Apply": the rule drops a DATED posting past 30 days, and
                the board re-asks the employer when a posting is OPENED and our
                last read is older than VERIFY_ON_VIEW_AFTER_HOURS, where the
                system allows it -- the Ghost Job Index's own sentence. */}
            <li>· Every posting comes straight from the company's official applicant-tracking feed. A posting whose company-stated date passes {FRESH_FENCE_DAYS} days leaves the board; one with no stated date is kept and shows no age rather than a guessed one.</li>
            {/* English, as every line around it is: this page's body is not translated. */}
            <li>· {t("ghostIndex.methodRecheck", { hours: VERIFY_ON_VIEW_AFTER_HOURS, lng: "en" })}</li>
            <li>· Numbers on this page are counted from the board once an hour — the same postings you can browse and apply to — and the time of the last count is printed at the top.</li>
          </ul>
          <div className="mt-4 flex flex-wrap gap-4">
            <Link to="/jobs?experience=entry" className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
              Browse all entry-level openings →
            </Link>
            <Link to="/hiring-trends" className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
              Weekly hiring trends
            </Link>
            <Link to="/ghost-job-index" className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
              The Ghost Job Index
            </Link>
          </div>
        </div>
        <HowWeMeasure
          items={[
            { term: "Entry-level classification", method: "Detected from each posting's own title and description (explicit level markers and stated year requirements). Postings that can't be placed are labeled 'unspecified' and never counted as entry-level." },
            { term: "Daily label audit", method: "Every day we sample postings and cross-check the entry label against the posting's own text — an 'entry' posting whose description demands 3+ years is a contradiction: it's demoted on the spot and the rate is tracked, so this page's counts can't quietly drift." },
            { term: "Counts", method: "Exact counts from the posting table, recounted every hour — the same rows the job board serves, under the same 30-day freshness cap. The hour of the last count is printed at the top of the page, and a figure the last refresh could not recompute is named there." },
          ]}
        />
        <EntryShareStudy />
      </main>
      <Footer />
    </div>
  );
}
