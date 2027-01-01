/**
 * DEMAND HUBS (get-found round 6, 2026-12-30): /jobs/remote,
 * /jobs/entry-level, /jobs/part-time, /jobs/second-chance and /jobs/no-degree.
 *
 * The same page the bake writes (scripts/prerender-seo.mjs, the demand hub
 * block): the same hub (src/data/demand-hubs.ts), the same board request, the
 * same proof that the board applied the filter, the same bar, the same
 * jobsPage.hubs.* sentences and the same rows and links. So a person and a
 * crawler get one page (no cloaking).
 *
 * ON A LOAD OF THE BAKED FILE it prints the bake's own read (the head script
 * DEMAND_HUB_DATA_ID) and writes no robots tag, so the baked head and robots
 * stand. Only on an SPA navigation does it ask the board; then a definite
 * count under the bar, or an answer that did not apply the filter, marks the
 * page noindex, and an unanswered ask marks nothing.
 */
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { SEO } from "@/components/seo/SEO";
import ShareLink from "@/components/share/ShareLink";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import NotFound from "@/pages/NotFound";
import { invokeJobBoard } from "@/lib/invoke-job-board";
import { demandHubBoardHead, type HeadT } from "@/lib/seo/board-heads";
import {
  DEMAND_HUB_COMMON_EN, DEMAND_HUB_DATA_ID, DEMAND_HUB_EN, SECOND_CHANCE_EMPLOYER_NAMES, SECOND_CHANCE_LIST,
  demandHubAnswerUnfiltered, demandHubBoardBody, demandHubCommonKey, demandHubCountText, demandHubKey, demandHubOf, demandHubReadFrom, demandHubSiblings, demandHubState,
  parseDemandHubBaked,
  type DemandHub, type DemandHubRead, type DemandHubRow, type DemandHubState, type DemandHubWords,
} from "@/data/demand-hubs";
import { postingEmployer, postingPagePath, postingPathParts, postingText } from "@/components/jobs/posting-page";
import { isUnreviewedTenantName } from "@/lib/company-display";
import { count as fmtCount } from "@/lib/format";
import LanderAlert from "@/components/jobs/LanderAlert";
import { CITY_PAGES, CITY_PAGE_EN, cityPageKey } from "@/data/city-pages";
import { CITY_HUB_EN, cityHubKey, cityHubPagesOfHub } from "@/data/city-hub-pages";

type Loaded =
  | { state: "loading" }
  | { state: "read"; read: DemandHubRead; on: string }
  | { state: "unfiltered" }
  | { state: "failed" }
  | { state: "baked"; page: DemandHubState; read: DemandHubRead | null; on: string | null; cities?: string[]; cityHubs?: string[] };

const todayUtc = () => new Date().toISOString().slice(0, 10);

/** The head script's text, read once per document load (the bake's head outlives every render). */
let bakedText: string | null | undefined;
const bakedScriptText = () => {
  if (bakedText === undefined) bakedText = typeof document === "undefined" ? null : document.getElementById(DEMAND_HUB_DATA_ID)?.textContent ?? null;
  return bakedText;
};
/** Tests only: read the head script again. */
export const resetDemandHubBakedForTests = () => { bakedText = undefined; };

const bakedFor = (hub: DemandHub | null): Loaded | null => {
  const b = hub ? parseDemandHubBaked(bakedScriptText(), hub.path) : null;
  return b ? { state: "baked", page: b.state, read: b.read, on: b.at, ...(b.cities ? { cities: b.cities } : {}), ...(b.cityHubs ? { cityHubs: b.cityHubs } : {}) } : null;
};

function useDemandHubRead(hub: DemandHub | null): Loaded {
  const [loaded, setLoaded] = useState<Loaded>(() => bakedFor(hub) ?? { state: "loading" });
  useEffect(() => {
    if (!hub) return;
    const baked = bakedFor(hub);
    if (baked) { setLoaded(baked); return; }
    let live = true;
    setLoaded({ state: "loading" });
    invokeJobBoard<unknown>({ body: demandHubBoardBody(hub) })
      .then((res) => {
        if (!live) return;
        if (res.error) { setLoaded({ state: "failed" }); return; }
        if (demandHubAnswerUnfiltered(hub, 200, res.data)) { setLoaded({ state: "unfiltered" }); return; }
        const read = demandHubReadFrom(hub, 200, res.data);
        setLoaded(read ? { state: "read", read, on: todayUtc() } : { state: "failed" });
      })
      .catch(() => { if (live) setLoaded({ state: "failed" }); });
    return () => { live = false; };
  }, [hub]);
  return loaded;
}

function RowItem({ row, posted }: { row: DemandHubRow; posted: (day: string) => string }) {
  const name = postingEmployer({ id: row.id, token: row.token, company: row.company });
  const token = row.token ?? postingPathParts(row.id)?.token ?? null;
  const employer = name && !isUnreviewedTenantName(token, name) ? name : "";
  const tail = [employer, row.place ? postingText(row.place) : ""].filter(Boolean).join(", ");
  return (
    <li className="py-2 border-b border-border last:border-0">
      <a href={postingPagePath(row.id)} rel="nofollow" className="font-medium text-foreground hover:text-primary">{postingText(row.title)}</a>
      {tail ? <span className="text-muted-foreground"> — {tail}</span> : null}
      {row.postedOn ? <span className="text-xs text-muted-foreground"> · {posted(row.postedOn)}</span> : null}
    </li>
  );
}

export default function DemandHubJobs({ slug }: { slug: string }) {
  const { t, i18n } = useTranslation();
  const hub = useMemo(() => demandHubOf(slug), [slug]);
  const loaded = useDemandHubRead(hub);
  if (!hub) return <NotFound />;

  const tx: HeadT = (key, defaultValue, vars) => String(t(key, { defaultValue, ...(vars ?? {}) }));
  const en = DEMAND_HUB_EN[hub.key];
  const w = (leaf: keyof DemandHubWords, vars?: Record<string, unknown>) => tx(demandHubKey(hub, leaf), en[leaf], vars);
  const c = (leaf: keyof typeof DEMAND_HUB_COMMON_EN, vars?: Record<string, unknown>) => tx(demandHubCommonKey(leaf), DEMAND_HUB_COMMON_EN[leaf], vars);
  const lng = { lng: i18n?.language };
  const read = loaded.state === "read" || loaded.state === "baked" ? loaded.read : null;
  const on = loaded.state === "read" || loaded.state === "baked" ? loaded.on : null;
  const state: DemandHubState | null = loaded.state === "loading" || loaded.state === "failed"
    ? null
    : loaded.state === "unfiltered"
      ? "unfiltered"
      : loaded.state === "baked"
        ? loaded.page
        : demandHubState({ at: on ?? undefined, ...read }, todayUtc());
  // Robots: the baked file's own on a baked load; live, a definite count under the bar or an unapplied filter.
  const noIndex = (loaded.state === "read" && state === "thin") || loaded.state === "unfiltered";
  const indexed = state === "indexed";
  const printable = state === "indexed" || state === "thin";
  const rows = printable && read ? read.rows : [];
  const exact = printable && read ? demandHubCountText(read, (n) => fmtCount(n, lng)) : null;
  const titleN = indexed && read ? (read.atLeast ? exact : null) : null;
  const head = demandHubBoardHead({
    key: hub.key,
    t: tx,
    defaults: en,
    n: titleN,
    exact: indexed ? exact : null,
    countsDay: indexed && on ? tx("jobsPage.cityLanderCounted", "counted {{day}}", { day: on }) : null,
  });
  const share = printable && read && read.coverage !== null
    ? new Intl.NumberFormat(i18n?.language || "en", { style: "percent", maximumFractionDigits: 1 }).format(read.coverage)
    : null;
  const sib = demandHubSiblings(hub);
  // The city pages (get-found round 16): on a load of the baked file, the ones
  // the bake linked (each cleared its bar there); a file baked before round 16
  // carries no list and links none; in the app, every one.
  const cityKeep = loaded.state === "baked" ? new Set(loaded.cities ?? []) : null;
  const cities = CITY_PAGES.filter((cp) => !cityKeep || cityKeep.has(cp.path));
  // This hub's "<hub> jobs in <city>" pages (get-found round 20), by the same rule.
  const pairKeep = loaded.state === "baked" ? new Set(loaded.cityHubs ?? []) : null;
  const pairs = cityHubPagesOfHub(hub).filter((p) => !pairKeep || pairKeep.has(p.path));
  const pairWords = CITY_HUB_EN[hub.key];
  const checked = SECOND_CHANCE_LIST.checked;

  return (
    <>
      <SEO title={head.title} description={head.description} path={hub.path} noIndex={noIndex} preferBakedHead />
      <Header />
      <main className="min-h-screen pt-20">
        <section className="container mx-auto max-w-3xl px-4 py-10 space-y-5">
          <nav className="text-xs text-muted-foreground">
            <Link to="/jobs" className="hover:text-foreground">{tx("jobsPage.cityLanderCrumbBoard", "Job board")}</Link>
            {" / "}
            <span className="text-foreground">{w("h1")}</span>
          </nav>
          <h1 className="text-3xl font-bold">{w("h1")}</h1>
          {/* The site's share control (get found round 30): this hub's canonical, clean; only its space until the page is known indexed. */}
          <ShareLink hidden={!indexed} />
          {loaded.state === "loading" ? (
            <p className="text-muted-foreground">{tx("jobsPage.cityLanderLoading", "Reading the openings…")}</p>
          ) : state === "unfiltered" ? (
            <p>{c("unfiltered")}</p>
          ) : indexed ? (
            <p>{w("countLine", { exact, day: on })}</p>
          ) : state === "thin" ? (
            <p>{c("thin", { exact, day: on })}</p>
          ) : (
            <p>{c("uncounted")}</p>
          )}
          {printable && read?.atLeast ? <p className="text-sm text-muted-foreground">{c("floor", { cap: fmtCount(read.total, lng), exact })}</p> : null}
          <p className="text-sm">{w("means", { checked })}</p>
          {share && read?.coverageOn ? <p className="text-sm text-muted-foreground">{c("coverage", { share, day: read.coverageOn })}</p> : null}
          {hub.slug === "second-chance" ? <p className="text-sm text-muted-foreground">{c("employers", { names: SECOND_CHANCE_EMPLOYER_NAMES.join(", ") })}</p> : null}
          {rows.length ? (
            <>
              <h2 className="text-xl font-semibold">
                {indexed ? c("newest", { shown: fmtCount(rows.length, lng) }) : tx("jobsPage.cityLanderMatched", "Openings that matched")}
              </h2>
              <ul>{rows.map((r) => <RowItem key={r.id} row={r} posted={(day) => tx("jobsPage.cityLanderPosted", "posted {{day}}", { day })} />)}</ul>
            </>
          ) : null}
          {hub.searchHref && state !== "unfiltered" ? (
            <p>
              <Link to={hub.searchHref} className="text-primary font-medium hover:underline">
                {indexed ? tx("jobsPage.cityLanderSeeAll", "See all {{exact}} on the live board, with every filter", { exact }) : c("search")}
              </Link>
            </p>
          ) : null}
          {/* NEW JOBS FROM THIS HUB, BY EMAIL (get-found round 32): only a hub whose filter the alert keeps
              (remote) gets the prefilled box; the others link /job-alerts. */}
          {state && state !== "unfiltered" ? <LanderAlert body={demandHubBoardBody(hub)} page={hub.path} className="my-6" /> : null}
          {hub.slug === "entry-level" ? <p><Link to="/entry-level-index" className="text-primary hover:underline">{c("entryIndex")}</Link></p> : null}
          {hub.slug === "second-chance" ? <p><Link to="/job-board-widget" rel="nofollow" className="text-primary hover:underline">{c("widget")}</Link></p> : null}
          <h2 className="text-xl font-semibold">{c("other")}</h2>
          <p className="text-sm">
            {sib.flatMap((h, i) => {
              const link = <Link key={h.path} to={h.path} className="text-primary hover:underline">{tx(demandHubKey(h, "h1"), DEMAND_HUB_EN[h.key].h1)}</Link>;
              return i ? [<span key={`s${h.path}`}> · </span>, link] : [link];
            })}
          </p>
          {pairs.length && pairWords ? (
            <>
              <h2 className="text-xl font-semibold">{tx(cityHubKey(hub, "byCity"), pairWords.byCity)}</h2>
              <p className="text-sm">
                {pairs.flatMap((p, i) => {
                  const link = <Link key={p.path} to={p.path} className="text-primary hover:underline">{tx(cityHubKey(hub, "h1"), pairWords.h1, { place: `${p.metro.city}, ${p.metro.state}` })}</Link>;
                  return i ? [<span key={`s${p.path}`}> · </span>, link] : [link];
                })}
              </p>
            </>
          ) : null}
          {cities.length ? (
            <>
              <h2 className="text-xl font-semibold">{tx(cityPageKey("byCity"), CITY_PAGE_EN.byCity)}</h2>
              <p className="text-sm">
                {cities.flatMap((cp, i) => {
                  const link = <Link key={cp.path} to={cp.path} className="text-primary hover:underline">{tx(cityPageKey("h1"), CITY_PAGE_EN.h1, { place: `${cp.metro.city}, ${cp.metro.state}` })}</Link>;
                  return i ? [<span key={`s${cp.path}`}> · </span>, link] : [link];
                })}
              </p>
            </>
          ) : null}
        </section>
      </main>
      <Footer />
    </>
  );
}
