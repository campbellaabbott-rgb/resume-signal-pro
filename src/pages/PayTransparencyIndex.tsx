// The Pay Transparency Index — a public data page ranking fields, hiring
// systems, and large employers by how much of their postings state pay and
// work mode. Every number is computed from postings' own text and ATS fields;
// nothing is estimated and no placement is purchasable (the /trust fence).
// EN-only like the other data pages.
//
// READS THE HOURLY CACHE, NOT THE AGGREGATES. This page used to call
// get_pay_transparency (measured 14.9s) and get_transparency_coverage (4.8s,
// and the first 57014 of the 2026-08-12 incident) on every mount — ~20 seconds
// of full-table scans per visitor. Both now run hourly under cron into
// job_board_meta, and this page reads the row (get_transparency_cache, a PK
// lookup), and nothing else.
//
// NO FALLBACK, AND NO ENDLESS "LOADING". When the cache row was missing or the
// read failed, this page fell back to the two aggregates directly -- which
// 20260812174702 / 20260812201000 revoked from anon, so the fallback could
// never answer -- and both sections then said "Loading…" for ever, a rejected
// cache read swallowed by an empty catch (register L2-10). The fallback is
// gone: a read that fails, or a row without the figure, renders a sentence
// saying the figure could not be read, in the place the figure would be.

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { BadgeDollarSign, Scale, MapPin } from "lucide-react";
import { SEO } from "@/components/seo/SEO";
import ShareLink from "@/components/share/ShareLink";
import { FigureLink } from "@/components/FigureLink";
import { PAY_STUDY_LATEST, payStudyAnchor } from "@/lib/studies/pay-transparency-study";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { supabase } from "@/integrations/supabase/client";
import { useCompanyBoardHref } from "@/lib/seo/lander-manifest";
// Each employer cell prints the name the board's pages print (its override,
// then the stored name), and each system cell the vendor's own name: the
// baked table and this one say the same thing (SEO/GEO audit 2026-11-07, B02).
import { employerName } from "@/lib/company-display";
import { publicSourceLabel } from "@/lib/public-source-label";
import { foldToBoardCategories } from "@/lib/board-category-labels";
// The dated study edition (get found round 21): the same section the bake prints.
import { PayTransparencyStudy } from "@/components/studies/PayTransparencyStudy";

const rpc = (fn: string, args?: Record<string, unknown>) =>
  (supabase as unknown as { rpc: (f: string, a?: Record<string, unknown>) => Promise<{ data: unknown }> }).rpc(fn, args);

interface PayData {
  categories: Array<{ category: string; total: number; pay_pct: number }>;
  top_companies: Array<{ company: string; company_token: string; total: number; pay_pct: number }>;
  overall: { total: number; pay_pct: number };
}
interface Coverage {
  by_source: Array<{ source: string; total: number; pay_pct: number; mode_pct: number }>;
  overall: { total: number; pay_pct: number; mode_n: number; mode_pct: number };
}

// Fields are named the way the board's own filter names them, and a field the
// board does not serve is counted under Other (S12-046: a local list printed
// the raw slugs product, security and other, and names the board never shows).

export default function PayTransparencyIndex() {
  // SEO-010: an employer link goes to its written company page, or to the
  // live board filtered to the board when the bake wrote none.
  const companyHref = useCompanyBoardHref();
  const [pay, setPay] = useState<PayData | null>(null);
  const [cov, setCov] = useState<Coverage | null>(null);
  // The cache ships its own computed_at and the page was throwing it away, then
  // saying "Right now" over numbers up to an hour old. See the headline below.
  const [computedAt, setComputedAt] = useState<string | null>(null);
  /** The parts the hourly refresh carried forward from an earlier run (S14X-160). */
  const [staleParts, setStaleParts] = useState<string[]>([]);
  // Whether the one read this page makes has answered, either way. Until it
  // has, a section without its figure says "Loading…"; after, it says the
  // figure could not be read.
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve(rpc("get_transparency_cache"))
      .then((r) => {
        if (cancelled) return;
        const c = r.data as { pay?: unknown; coverage?: unknown; computed_at?: unknown; stale_parts?: unknown } | null;
        // Object-shape checks, not truthiness: the row is NULL before the first
        // refresh, and `typeof null === "object"` would put null into state.
        const isObj = (v: unknown) => !!v && typeof v === "object" && !Array.isArray(v);
        if (isObj(c?.pay)) setPay(c!.pay as PayData);
        if (isObj(c?.coverage)) setCov(c!.coverage as Coverage);
        if (typeof c?.computed_at === "string") setComputedAt(c.computed_at);
        if (Array.isArray(c?.stale_parts)) setStaleParts(c!.stale_parts.filter((x): x is string => x === "pay" || x === "coverage"));
      })
      .catch(() => { /* rendered below as a figure we could not read */ })
      .finally(() => { if (!cancelled) setSettled(true); });
    return () => { cancelled = true; };
  }, []);

  const unread = (
    <p className="text-sm text-muted-foreground" data-unread="transparency">
      We could not read this figure just now. It is recomputed every hour; try again in a few minutes.
    </p>
  );

  // en-US, as the bake prints it (S14X-255).
  const fmt = (n: number | null | undefined) => (typeof n === "number" ? n.toLocaleString("en-US") : "—");

  return (
    <>
      <SEO
        title="Pay Transparency Index — who actually states salaries?"
        description="A live ranking of fields, hiring systems, and large employers by the share of job postings that state pay — counted from companies' own posting text and ATS fields. No estimates, no modeled ranges."
        path="/pay-transparency"
        preferBakedHead
      />
      <Header />
      <main className="min-h-screen pt-20">
        <section className="py-16 md:py-20 bg-gradient-to-b from-primary/5 via-background to-background">
          <div className="container max-w-4xl">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary/10 border border-primary/20 mb-6">
              <BadgeDollarSign className="w-4 h-4 text-primary" />
              <span className="text-sm font-medium text-primary">Pay Transparency Index</span>
            </div>
            <h1 className="text-4xl md:text-5xl font-bold mb-4">Who actually states salaries?</h1>
            {/* The site's share control (get found round 30): the page's canonical with the study edition's anchor. */}
            <ShareLink className="mb-6" hash={payStudyAnchor(PAY_STUDY_LATEST)} />
            <p className="text-lg text-muted-foreground mb-6 max-w-3xl">
              Counted from job postings' own text and the employers' ATS fields — never estimated, never modeled.
              {pay?.overall && (
                <> <span id="states-pay" data-figure=""><strong className="text-foreground">{pay.overall.pay_pct}%</strong> of the{" "}
                <strong className="text-foreground">{fmt(pay.overall.total)}</strong> postings we have catalogued state pay.</span></>
              )}
              {/* The second headline figure, in the words the baked page prints beside it (SEO + GEO round 55):
                  a permalink to #states-work-mode must land on a figure in the browser too. */}
              {typeof cov?.overall?.mode_pct === "number" && (
                <> <span id="states-work-mode" data-figure=""><strong className="text-foreground">{cov.overall.mode_pct}%</strong> state a definitive work mode — remote, hybrid or on-site — and a posting that states nothing carries no tag rather than a guess.</span></>
              )}
            </p>
            {(pay?.overall || typeof cov?.overall?.mode_pct === "number") && (
              <p data-figure-links="" className="-mt-4 mb-6 flex flex-wrap gap-x-3">
                {pay?.overall && <FigureLink id="states-pay" />}
                {typeof cov?.overall?.mode_pct === "number" && <FigureLink id="states-work-mode" />}
              </p>
            )}
            {/* WAS "Right now". These numbers come from a cron job that runs at
                :37 past the hour, so "right now" was wrong by up to an hour on
                every visit, and by however long a stalled refresh lasted — the
                page had no way to tell the difference and no way to say so.
                Every public number on this site names its date basis; this one
                had the timestamp in hand and discarded it.

                Renders only when a real timestamp arrives. The deploy-window
                fallback below computes live and carries no computed_at, so it
                shows nothing rather than an invented time — no timestamp, no
                claim, the same rule as /explore. */}
            {/* THE DENOMINATOR, NAMED (S13-088). The two aggregates behind this
                page count the whole postings table, with no serving predicate
                and no 30-day window. That table no longer keeps postings that
                came down: the closure pass and the freshness sweep delete them,
                so the population is what the board currently carries plus the
                few rows awaiting removal. The sentence below said the figure
                included roles since taken down, which stopped being true when
                those deletes began; it now names the population the table
                holds, the same sentence the baked page prints. */}
            {computedAt && (
              <p className="text-[13px] text-muted-foreground mb-2">
                Measured {new Date(computedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}, refreshed hourly.
                Counted across the postings the board currently carries, plus the few awaiting removal; the table keeps no postings that have come down.
                {staleParts.length > 0 && (
                  <span data-pay-carried>
                    {" "}Carried forward: the latest hourly recomputation could not finish{" "}
                    {staleParts.map((x) => (x === "pay" ? "the pay shares" : "the coverage figures")).join(" or ")}, so{" "}
                    {staleParts.length === 1 ? "that part is" : "those parts are"} from an earlier run, no newer than this.
                  </span>
                )}
              </p>
            )}
            <p className="text-[13px] text-muted-foreground flex items-center gap-1.5">
              <Scale className="w-4 h-4 text-primary shrink-0" />
              Placement here cannot be bought. The only way onto this page is to state pay in your own postings — see our{" "}
              <Link to="/trust" className="text-primary hover:underline">data-independence policy</Link>.
            </p>
          </div>
        </section>

        <section className="py-12">
          <div className="container max-w-4xl">
            <h2 className="text-2xl font-bold mb-2">By field</h2>
            <p className="text-sm text-muted-foreground mb-5">Share of catalogued postings stating pay, per field (fields with 200+ postings).</p>
            <div className="space-y-2">
              {foldToBoardCategories(pay?.categories ?? []).map((c) => (
                <div key={c.category} className="flex items-center gap-3" data-field={c.category}>
                  <span className="w-44 shrink-0 text-sm truncate">{c.label}</span>
                  <div className="flex-1 h-3 rounded-full bg-muted overflow-hidden">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(c.pay_pct, 100)}%` }} />
                  </div>
                  <span className="w-24 shrink-0 text-sm text-right tabular-nums">{c.pay_pct}% <span className="text-muted-foreground text-[11px]">of {fmt(c.total)}</span></span>
                </div>
              ))}
              {!pay && (settled ? unread : <p className="text-sm text-muted-foreground">Loading…</p>)}
            </div>
          </div>
        </section>

        <section className="py-12 border-t border-border bg-muted/20">
          <div className="container max-w-4xl">
            {/* ONE ROW PER JOB BOARD (S13-049). The aggregate ranks each feed
                token, so an employer running several boards appears once per
                board and its other boards are not pooled into the row: the
                heading names the unit the table counts, as the baked page does. */}
            <h2 className="text-2xl font-bold mb-2">Most transparent large job boards</h2>
            <p className="text-sm text-muted-foreground mb-5">Job boards with 50+ postings, ranked by the share stating pay. One row per job board; an employer running several counts once per board.</p>
            <div className="grid sm:grid-cols-2 gap-2.5">
              {(pay?.top_companies ?? []).map((c) => (
                <Link
                  key={c.company_token}
                  to={companyHref(c.company_token)}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 hover:border-primary/50 transition-colors"
                >
                  <span className="text-sm font-semibold truncate">{employerName(c.company_token, c.company)}</span>
                  <span className="text-sm tabular-nums text-primary shrink-0">{c.pay_pct}% <span className="text-muted-foreground text-[11px]">of {c.total}</span></span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        <section className="py-12">
          <div className="container max-w-4xl">
            <h2 className="text-2xl font-bold mb-2">By hiring system</h2>
            <p className="text-sm text-muted-foreground mb-5">
              How much each applicant-tracking system's postings state pay and a definitive work mode (remote / hybrid / on-site).
              This is also a coverage disclosure: where these numbers are low, our filters honestly show fewer results.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-muted-foreground border-b border-border">
                    <th className="py-2 pr-4 font-medium">System</th>
                    <th className="py-2 pr-4 font-medium text-right">Postings</th>
                    <th className="py-2 pr-4 font-medium text-right">State pay</th>
                    <th className="py-2 font-medium text-right">State work mode</th>
                  </tr>
                </thead>
                <tbody>
                  {(cov?.by_source ?? []).map((r) => (
                    <tr key={r.source} className="border-b border-border/50">
                      <td className="py-2 pr-4">{publicSourceLabel(r.source) ?? r.source}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{fmt(r.total)}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{r.pay_pct}%</td>
                      <td className="py-2 text-right tabular-nums">{r.mode_pct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!cov && <div className="mt-3">{settled ? unread : <p className="text-sm text-muted-foreground">Loading…</p>}</div>}
            </div>
          </div>
        </section>

        <section className="py-12 border-t border-border">
          <div className="container max-w-4xl">
            <h2 className="text-xl font-bold mb-3 flex items-center gap-2"><MapPin className="w-5 h-5 text-primary" /> How this is measured</h2>
            <div className="text-sm text-muted-foreground space-y-2 max-w-3xl">
              <p>A posting "states pay" when its own description text or its ATS's structured compensation field contains a salary figure or range — the company's verbatim words. We never estimate, model, or convert pay.</p>
              <p>A posting has a "work mode" when the employer's own ATS field says remote/hybrid/on-site, or their own words on the posting — its title, its location or its department — state it explicitly. Where those two sources disagree we show nothing rather than choose between them, and where neither says anything the posting carries no tag. We never guess, and silence is never read as on-site.</p>
              <p>
                Browse <Link to="/jobs?mode=remote" className="text-primary hover:underline">remote roles</Link>,{" "}
                <Link to="/jobs?mode=hybrid" className="text-primary hover:underline">hybrid roles</Link>, or see the{" "}
                <Link to="/ghost-job-index" className="text-primary hover:underline">Ghost Job Index</Link> and{" "}
                <Link to="/data-api" className="text-primary hover:underline">Hiring Data &amp; API</Link>.
              </p>
            </div>
          </div>
        </section>

        <PayTransparencyStudy />
      </main>
      <Footer />
    </>
  );
}
