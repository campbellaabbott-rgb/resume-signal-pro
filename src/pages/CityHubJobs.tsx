/**
 * "<HUB> JOBS IN <CITY>" (get-found round 20, 2026-12-31), at
 * /jobs/<hub>/:city (remote, entry-level, part-time, second-chance).
 *
 * The same page the bake writes (scripts/prerender-seo.mjs, the city x hub
 * block): the same pair (src/data/city-hub-pages.ts), the city page's own
 * list request with the hub's filter, the same two proofs (the place was
 * searched, the filter was applied), the same rows, the same words
 * (jobsPage.cityPage.*, the hub's jobsPage.hubs.<key>.means and
 * jobsPage.cityHubPage.<key>.*), read live here instead of from the ledger.
 *
 * ON A LOAD OF THE BAKED FILE it prints the bake's own read (the head script
 * CITY_HUB_DATA_ID) and writes no robots tag, so the baked head and robots
 * stand: the bake alone knows whether the city page and the national hub are
 * indexed and how many rows the pages share. On an SPA navigation it asks the
 * board and is always noindex (round 19's rule for a page whose verdict needs
 * other pages' reads).
 *
 * An address that names no pair is the not-found page.
 */
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { SEO } from "@/components/seo/SEO";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import NotFound from "@/pages/NotFound";
import { invokeJobBoard } from "@/lib/invoke-job-board";
import { cityBoardHead, type HeadT } from "@/lib/seo/board-heads";
import { CITY_PAGE_EN, cityCountText, cityPageKey, type CityEmployerShown, type CityPageWord, type CityRead, type CityRow } from "@/data/city-pages";
import { DEMAND_HUB_COMMON_EN, DEMAND_HUB_EN, SECOND_CHANCE_EMPLOYER_NAMES, SECOND_CHANCE_LIST, demandHubCommonKey, demandHubKey } from "@/data/demand-hubs";
import {
  CITY_HUB_COMMON_EN, CITY_HUB_DATA_ID, CITY_HUB_EN, cityHubAnswerUnfiltered, cityHubCommonKey, cityHubKey, cityHubListBody, cityHubPageOf,
  cityHubPagePrintable, cityHubPageState, cityHubReadFrom, cityHubSameCity, cityHubSameHub, parseCityHubPageBaked,
  type CityHubPage, type CityHubPageState, type CityHubWord,
} from "@/data/city-hub-pages";
import { fieldCityPlace } from "@/data/field-city-landers";
import { postingEmployer, postingPagePath, postingPathParts, postingText } from "@/components/jobs/posting-page";
import { isUnreviewedTenantName } from "@/lib/company-display";
import { count as fmtCount } from "@/lib/format";

type Loaded =
  | { state: "loading" }
  | { state: "read"; read: CityRead; on: string }
  | { state: "unfiltered" }
  | { state: "failed" }
  | { state: "baked"; page: CityHubPageState; read: CityRead | null; on: string | null; city: string | null; hub: string | null; sameCity: string[]; sameHub: string[]; employers: CityEmployerShown[] };

const todayUtc = () => new Date().toISOString().slice(0, 10);

/** The head script's text, read once per document load (the bake's head outlives every render). */
let bakedText: string | null | undefined;
const bakedScriptText = () => {
  if (bakedText === undefined) bakedText = typeof document === "undefined" ? null : document.getElementById(CITY_HUB_DATA_ID)?.textContent ?? null;
  return bakedText;
};
/** Tests only: read the head script again. */
export const resetCityHubPageBakedForTests = () => { bakedText = undefined; };

const bakedFor = (p: CityHubPage | null): Loaded | null => {
  const b = p ? parseCityHubPageBaked(bakedScriptText(), p.path) : null;
  return b ? { state: "baked", page: b.state, read: b.read, on: b.at, city: b.city, hub: b.hub, sameCity: b.sameCity, sameHub: b.sameHub, employers: b.employers } : null;
};

function usePairRead(p: CityHubPage | null): Loaded {
  const [loaded, setLoaded] = useState<Loaded>(() => bakedFor(p) ?? { state: "loading" });
  useEffect(() => {
    if (!p) return;
    const baked = bakedFor(p);
    if (baked) { setLoaded(baked); return; }
    let live = true;
    setLoaded({ state: "loading" });
    const day = todayUtc();
    invokeJobBoard<unknown>({ body: cityHubListBody(p) })
      .then((res) => {
        if (!live) return;
        if (res.error) { setLoaded({ state: "failed" }); return; }
        if (cityHubAnswerUnfiltered(p, 200, res.data)) { setLoaded({ state: "unfiltered" }); return; }
        const read = cityHubReadFrom(p, 200, res.data, postingPagePath, null);
        setLoaded(read ? { state: "read", read, on: day } : { state: "failed" });
      })
      .catch(() => { if (live) setLoaded({ state: "failed" }); });
    return () => { live = false; };
  }, [p]);
  return loaded;
}

function RowItem({ row, posted }: { row: CityRow; posted: (day: string) => string }) {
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

const liveEmployers = (read: CityRead): CityEmployerShown[] =>
  read.employers
    .filter((e): e is typeof e & { token: string } => !!e.token && !!e.name && !isUnreviewedTenantName(e.token, e.name))
    .map((e) => ({ name: e.name, n: e.n, href: `/jobs?company=${encodeURIComponent(e.token)}`, follow: false }));

export default function CityHubJobs({ hub }: { hub: string }) {
  const { city } = useParams<{ city?: string }>();
  const { t, i18n } = useTranslation();
  const page = useMemo(() => cityHubPageOf(hub, city), [hub, city]);
  const loaded = usePairRead(page);
  if (!page) return <NotFound />;

  const tx: HeadT = (key, defaultValue, vars) => String(t(key, { defaultValue, ...(vars ?? {}) }));
  const w = (leaf: CityPageWord, vars?: Record<string, unknown>) => tx(cityPageKey(leaf), CITY_PAGE_EN[leaf], vars);
  const en = CITY_HUB_EN[page.hub.key];
  const pw = (leaf: CityHubWord, vars?: Record<string, unknown>) => tx(cityHubKey(page.hub, leaf), en[leaf], vars);
  const hubH1 = tx(demandHubKey(page.hub, "h1"), DEMAND_HUB_EN[page.hub.key].h1);
  const place = fieldCityPlace(page.metro);
  const v = { place, city: page.metro.city };
  const lng = { lng: i18n?.language };
  const fmt = (n: number) => fmtCount(n, lng);
  const read = loaded.state === "read" || loaded.state === "baked" ? loaded.read : null;
  const on = loaded.state === "read" || loaded.state === "baked" ? loaded.on : null;
  const state: CityHubPageState | null = loaded.state === "loading" ? null
    : loaded.state === "failed" ? "uncounted"
      : loaded.state === "unfiltered" ? "unfiltered"
        : loaded.state === "baked" ? loaded.page
          : cityHubPageState(read ? { at: on ?? undefined, ...read } : null, todayUtc(), { cityIndexed: true, hubIndexed: true });
  // Live (an SPA navigation, no baked file) the app cannot know whether the city page and the
  // national hub are indexed or how many rows the pages share, so only the baked head may index.
  const noIndex = loaded.state !== "baked";
  const indexed = state === "indexed";
  const printable = state !== null && cityHubPagePrintable(state);
  const rows = printable && read ? read.rows : [];
  const exact = printable && read ? cityCountText(read, fmt) : null;
  // On a load of the baked file, the pages the bake linked (each indexed there); in the app, every one.
  const cityLinked = loaded.state === "baked" ? loaded.city === page.city.path : true;
  const hubLinked = loaded.state === "baked" ? loaded.hub === page.hub.path : true;
  const sameCityKeep = new Set(loaded.state === "baked" ? loaded.sameCity : cityHubSameCity(page).map((x) => x.path));
  const sameHubKeep = new Set(loaded.state === "baked" ? loaded.sameHub : cityHubSameHub(page).map((x) => x.path));
  const sameCity = cityHubSameCity(page).filter((x) => sameCityKeep.has(x.path));
  const sameHub = cityHubSameHub(page).filter((x) => sameHubKeep.has(x.path));
  const employers = !printable ? [] : loaded.state === "baked" ? loaded.employers : read ? liveEmployers(read) : [];
  const head = cityBoardHead({
    place,
    t: tx,
    keys: `jobsPage.cityHubPage.${page.hub.key}`,
    defaults: { ...en, seoTitleFields: en.seoTitleCount },
    n: null,
    exact: indexed ? exact : null,
    countsDay: indexed && on ? w("counted", { day: on }) : null,
    fields: null,
  });
  const h1 = pw("h1", v);
  const joined = (items: CityHubPage[], label: (x: CityHubPage) => string) => items.flatMap((x, i) => {
    const link = <Link key={x.path} to={x.path} className="text-primary hover:underline">{label(x)}</Link>;
    return i ? [<span key={`s${x.path}`}> · </span>, link] : [link];
  });

  return (
    <>
      <SEO title={head.title} description={head.description} path={page.path} noIndex={noIndex} preferBakedHead />
      <Header />
      <main className="min-h-screen pt-20">
        <section className="container mx-auto max-w-3xl px-4 py-10 space-y-5">
          <nav className="text-xs text-muted-foreground">
            <Link to="/jobs" className="hover:text-foreground">{tx("jobsPage.cityLanderCrumbBoard", "Job board")}</Link>
            {" / "}
            {cityLinked ? (
              <>
                <Link to={page.city.path} className="hover:text-foreground">{w("crumb", v)}</Link>
                {" / "}
              </>
            ) : null}
            <span className="text-foreground">{h1}</span>
          </nav>
          <h1 className="text-3xl font-bold">{h1}</h1>
          {loaded.state === "loading" ? (
            <p className="text-muted-foreground">{w("loading")}</p>
          ) : state === "unfiltered" ? (
            <p>{tx(demandHubCommonKey("unfiltered"), DEMAND_HUB_COMMON_EN.unfiltered)}</p>
          ) : indexed ? (
            <p>{pw("countLine", { ...v, exact, day: on })}</p>
          ) : printable ? (
            <p>{tx(cityHubCommonKey("thin"), CITY_HUB_COMMON_EN.thin, { ...v, exact, day: on })}</p>
          ) : (
            <p>{w("uncounted", v)}</p>
          )}
          {printable && read && read.atLeast ? <p>{w("floor", { exact })}</p> : null}
          {/* What the hub's filter means: for second chance, the company's commitment, never a promise about one job. */}
          <p className="text-sm">{tx(demandHubKey(page.hub, "means"), DEMAND_HUB_EN[page.hub.key].means, { checked: SECOND_CHANCE_LIST.checked })}</p>
          {page.hub.slug === "second-chance" ? <p className="text-sm text-muted-foreground">{tx(demandHubCommonKey("employers"), DEMAND_HUB_COMMON_EN.employers, { names: SECOND_CHANCE_EMPLOYER_NAMES.join(", ") })}</p> : null}
          {printable && read && read.towns.length ? (
            <p className="text-sm text-muted-foreground">{w("towns", { ...v, towns: read.towns.join(", ") })}</p>
          ) : null}
          {employers.length && read ? (
            <>
              <h2 className="text-xl font-semibold">{w("employers", { sampled: fmt(read.sampled) })}</h2>
              <ul>
                {employers.map((e, i) => (
                  <li key={`${i}:${e.href}`} className="py-1">
                    <a href={e.href} {...(e.follow ? {} : { rel: "nofollow" })} className="text-primary hover:underline">{w("employerItem", { name: e.name, n: fmt(e.n) })}</a>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {rows.length ? (
            <>
              <h2 className="text-xl font-semibold">{indexed ? w("newest", { shown: fmt(rows.length) }) : w("matched")}</h2>
              <ul>{rows.map((r) => <RowItem key={r.id} row={r} posted={(day) => w("posted", { day })} />)}</ul>
            </>
          ) : null}
          {cityLinked || hubLinked ? (
            <p>
              {cityLinked ? <Link to={page.city.path} className="text-primary hover:underline">{w("allInCity", { place })}</Link> : null}
              {cityLinked && hubLinked ? " · " : null}
              {hubLinked ? <Link to={page.hub.path} className="text-primary hover:underline">{tx(cityHubCommonKey("allHub"), CITY_HUB_COMMON_EN.allHub, { hub: hubH1 })}</Link> : null}
            </p>
          ) : null}
          {sameCity.length ? (
            <>
              <h2 className="text-xl font-semibold">{tx(cityHubCommonKey("waysIn"), CITY_HUB_COMMON_EN.waysIn, v)}</h2>
              <p className="text-sm">{joined(sameCity, (x) => tx(cityHubKey(x.hub, "h1"), CITY_HUB_EN[x.hub.key].h1, v))}</p>
            </>
          ) : null}
          {sameHub.length ? (
            <>
              <h2 className="text-xl font-semibold">{pw("byCity")}</h2>
              <p className="text-sm">{joined(sameHub, (x) => pw("h1", { place: fieldCityPlace(x.metro) }))}</p>
            </>
          ) : null}
        </section>
      </main>
      <Footer />
    </>
  );
}
