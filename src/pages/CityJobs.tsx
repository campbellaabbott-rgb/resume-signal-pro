/**
 * "JOBS IN <CITY>" (get-found round 16, 2026-12-31), at /jobs/in/:city.
 *
 * The same page the bake writes (scripts/prerender-seo.mjs, the city pages
 * block): the same city (src/data/city-pages.ts), the same two board requests,
 * the same proof that the place was searched, the same bar, the same
 * jobsPage.cityPage.* sentences and the same rows and links, read live here
 * instead of from the bake's ledger. So a person and a crawler get one page
 * (no cloaking); the counts can differ only by the time between the bake's
 * read and this one, and each says its day.
 *
 * ON A LOAD OF THE BAKED FILE it prints the bake's own read (the head script
 * CITY_PAGE_DATA_ID): the same count, day, rows, fields, employers and links
 * (only pages that cleared their own bar in that bake), and it writes no
 * robots tag, so the baked head and robots stand. Only on an SPA navigation
 * does it ask the board, and then only a definite count under the bar, or an
 * answer that did not confirm the place, marks the page noindex.
 *
 * Round 17 (2026-12-31): 58 cities, and the first suburb step (where the
 * read's rows are, by the towns the board searched with the city).
 *
 * An address that names no city page is the not-found page.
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
import {
  CITY_PAGE_DATA_ID, CITY_PAGE_EN, CITY_PAGES, cityAnswerUnfiltered, cityCountText, cityFieldPairs, cityFieldSearchHref, cityPageFacetBody, cityPageKey,
  cityPageListBody, cityPageOf, cityPageSearchHref, cityPageState, cityPageSiblings, cityReadFrom, parseCityPageBaked,
  type CityEmployerShown, type CityPage, type CityPageState, type CityPageWord, type CityRead, type CityRow,
} from "@/data/city-pages";
import { fieldCityPlace } from "@/data/field-city-landers";
import { TOWN_PAGE_EN, townPageKey, townPagesOf } from "@/data/town-pages";
import { loadZipTable } from "@/lib/zip-place";
import { postingEmployer, postingPagePath, postingPathParts, postingText } from "@/components/jobs/posting-page";
import { isUnreviewedTenantName } from "@/lib/company-display";
import { count as fmtCount } from "@/lib/format";
import LanderAlert from "@/components/jobs/LanderAlert";
import { CITY_HUB_COMMON_EN, CITY_HUB_EN, cityHubCommonKey, cityHubKey, cityHubPagesOfCity } from "@/data/city-hub-pages";

type Loaded =
  | { state: "loading" }
  | { state: "read"; read: CityRead; on: string }
  | { state: "unfiltered" }
  | { state: "failed" }
  | { state: "baked"; page: CityPageState; read: CityRead | null; on: string | null; pairs: string[]; cities: string[]; employers: CityEmployerShown[]; townPages: string[]; hubPages: string[] };

const todayUtc = () => new Date().toISOString().slice(0, 10);

/** The head script's text, read once per document load (the bake's head outlives every render). */
let bakedText: string | null | undefined;
const bakedScriptText = () => {
  if (bakedText === undefined) bakedText = typeof document === "undefined" ? null : document.getElementById(CITY_PAGE_DATA_ID)?.textContent ?? null;
  return bakedText;
};
/** Tests only: read the head script again. */
export const resetCityPageBakedForTests = () => { bakedText = undefined; };

const bakedFor = (c: CityPage | null): Loaded | null => {
  const b = c ? parseCityPageBaked(bakedScriptText(), c.path) : null;
  return b ? { state: "baked", page: b.state, read: b.read, on: b.at, pairs: b.pairs, cities: b.cities, employers: b.employers, townPages: b.townPages ?? [], hubPages: b.hubPages ?? [] } : null;
};

function useCityRead(c: CityPage | null): Loaded {
  const [loaded, setLoaded] = useState<Loaded>(() => bakedFor(c) ?? { state: "loading" });
  useEffect(() => {
    if (!c) return;
    const baked = bakedFor(c);
    if (baked) { setLoaded(baked); return; }
    let live = true;
    setLoaded({ state: "loading" });
    const day = todayUtc();
    Promise.all([
      invokeJobBoard<unknown>({ body: cityPageListBody(c) }),
      invokeJobBoard<unknown>({ body: cityPageFacetBody(c) }).catch(() => ({ data: null, error: true })),
    ])
      .then(([list, facet]) => {
        if (!live) return;
        if (!list.error && cityAnswerUnfiltered(c, 200, list.data)) { setLoaded({ state: "unfiltered" }); return; }
        const readWith = (zipPlaceOf: ((zip: string) => string | null) | null) => (list.error ? null : cityReadFrom(c, 200, list.data, facet.error ? null : { status: 200, body: facet.data, on: day }, postingPagePath, zipPlaceOf));
        const read = readWith(null);
        setLoaded(read ? { state: "read", read, on: day } : { state: "failed" });
        // Round 19: a row that states only a ZIP is placed by the bake's Census table once its chunk
        // is in (on demand, never in the entry chunk); the page never waits for it (review M3).
        if (read) loadZipTable().then((table) => {
          if (!live || !table) return;
          const again = readWith((zip) => { const i = table.zips.get(zip); return i === undefined ? null : table.places[i] ?? null; });
          if (again && (again.zipNamed || JSON.stringify(again.places) !== JSON.stringify(read.places))) setLoaded({ state: "read", read: again, on: day });
        }).catch(() => undefined);
      })
      .catch(() => { if (live) setLoaded({ state: "failed" }); });
    return () => { live = false; };
  }, [c]);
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

/** A live read's employers as a person sees them: a reviewed name, linked to its board. */
const liveEmployers = (read: CityRead): CityEmployerShown[] =>
  read.employers
    .filter((e): e is typeof e & { token: string } => !!e.token && !!e.name && !isUnreviewedTenantName(e.token, e.name))
    // The app cannot know which company pages are indexed, so the live board's filter, unfollowed, as the bake does for those.
    .map((e) => ({ name: e.name, n: e.n, href: `/jobs?company=${encodeURIComponent(e.token)}`, follow: false }));

export default function CityJobs() {
  const { city } = useParams<{ city?: string }>();
  const { t, i18n } = useTranslation();
  const page = useMemo(() => cityPageOf(city), [city]);
  const loaded = useCityRead(page);
  if (!page) return <NotFound />;

  const tx: HeadT = (key, defaultValue, vars) => String(t(key, { defaultValue, ...(vars ?? {}) }));
  const w = (leaf: CityPageWord, vars?: Record<string, unknown>) => tx(cityPageKey(leaf), CITY_PAGE_EN[leaf], vars);
  const labelOf = (slug: string) => tx(`jobsPage.categories.${slug}`, slug);
  const place = fieldCityPlace(page.metro);
  const v = { place, city: page.metro.city };
  const lng = { lng: i18n?.language };
  const fmt = (n: number) => fmtCount(n, lng);
  const read = loaded.state === "read" || loaded.state === "baked" ? loaded.read : null;
  const on = loaded.state === "read" || loaded.state === "baked" ? loaded.on : null;
  const state: CityPageState | null = loaded.state === "loading" || loaded.state === "failed"
    ? (loaded.state === "failed" ? "uncounted" : null)
    : loaded.state === "unfiltered" ? "unfiltered"
      : loaded.state === "baked" ? loaded.page
        : cityPageState(read ? { at: on ?? undefined, ...read } : null, todayUtc());
  // Robots: the baked file's own on a baked load; live, only a definite count under the bar or an unconfirmed place.
  const noIndex = (loaded.state === "read" && state === "thin") || loaded.state === "unfiltered";
  const indexed = state === "indexed";
  const printable = state === "indexed" || state === "thin";
  const rows = printable && read ? read.rows : [];
  const exact = printable && read ? cityCountText(read, fmt) : null;
  const fields = printable && read && read.fields ? read.fields : [];
  // Round 17: how the rows split between the city and the towns the board searched with it.
  const places = printable && read && Array.isArray(read.places) ? read.places : [];
  // On a load of the baked file, the pages the bake linked (each cleared its own bar there); in the app, every one.
  const pairPaths = new Set(loaded.state === "baked" ? loaded.pairs : cityFieldPairs(page).map((p) => p.path));
  const pairs = cityFieldPairs(page).filter((p) => pairPaths.has(p.path));
  const cityPaths = new Set(loaded.state === "baked" ? loaded.cities : cityPageSiblings(page).map((c) => c.path));
  const cities = CITY_PAGES.filter((c) => c.path !== page.path && cityPaths.has(c.path));
  const employers = !printable ? [] : loaded.state === "baked" ? loaded.employers : read ? liveEmployers(read) : [];
  // Round 19: this metro's town pages (on a baked load, those the bake indexed; in the app, every one).
  const townPaths = new Set(loaded.state === "baked" ? loaded.townPages : townPagesOf(page).map((x) => x.path));
  const towns = townPagesOf(page).filter((x) => townPaths.has(x.path));
  // Round 20: this city's "<hub> jobs in <city>" pages, by the same rule.
  const hubPaths = new Set(loaded.state === "baked" ? loaded.hubPages : cityHubPagesOfCity(page).map((x) => x.path));
  const hubPairs = cityHubPagesOfCity(page).filter((x) => hubPaths.has(x.path));
  const head = cityBoardHead({
    place,
    t: tx,
    defaults: CITY_PAGE_EN,
    n: null,
    exact: indexed ? exact : null,
    countsDay: indexed && on ? w("counted", { day: on }) : null,
    fields: indexed ? fields.slice(0, 2).map((f) => labelOf(f.slug)) : null,
  });
  const pairOf = (slug: string) => pairs.find((p) => p.field === slug) ?? null;
  const joined = (items: CityPage[]) => items.flatMap((c, i) => {
    const link = <Link key={c.path} to={c.path} className="text-primary hover:underline">{w("h1", { place: fieldCityPlace(c.metro) })}</Link>;
    return i ? [<span key={`s${c.path}`}> · </span>, link] : [link];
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
            <span className="text-foreground">{w("crumb", v)}</span>
          </nav>
          <h1 className="text-3xl font-bold">{w("h1", v)}</h1>
          {loaded.state === "loading" ? (
            <p className="text-muted-foreground">{w("loading")}</p>
          ) : state === "unfiltered" ? (
            <p>{w("unfiltered", v)}</p>
          ) : indexed ? (
            <p>{w("countLine", { ...v, exact, day: on })}</p>
          ) : state === "thin" ? (
            <p>{w("thin", { ...v, exact, day: on })}</p>
          ) : (
            <p>{w("uncounted", v)}</p>
          )}
          {printable && read && read.atLeast ? <p>{w("floor", { exact })}</p> : null}
          {printable && read && read.towns.length ? (
            <p className="text-sm text-muted-foreground">{w("towns", { ...v, towns: read.towns.join(", ") })}</p>
          ) : null}
          {places.length >= 2 && read ? (
            <>
              <h2 className="text-xl font-semibold">{w("places", { sampled: fmt(read.sampled) })}</h2>
              <ul>
                {places.map((x) => <li key={x.name} className="py-1">{w("placeItem", { town: x.name, n: fmt(x.n) })}</li>)}
              </ul>
            </>
          ) : null}
          {fields.length ? (
            <>
              <h2 className="text-xl font-semibold">{w("fields", v)}</h2>
              <ul>
                {fields.map((f) => {
                  const pair = pairOf(f.slug);
                  const text = w("fieldItem", { category: labelOf(f.slug), exact: fmt(f.n) });
                  return (
                    <li key={f.slug} className="py-1">
                      <Link to={pair ? pair.path : cityFieldSearchHref(page, f.slug)} className="text-primary hover:underline">{text}</Link>
                    </li>
                  );
                })}
              </ul>
              {read?.fieldsOn ? <p className="text-sm text-muted-foreground">{w("fieldsNote", { ...v, day: read.fieldsOn })}</p> : null}
            </>
          ) : printable && pairs.length ? (
            <>
              <h2 className="text-xl font-semibold">{w("fields", v)}</h2>
              <ul>
                {pairs.map((p) => (
                  <li key={p.path} className="py-1">
                    <Link to={p.path} className="text-primary hover:underline">{w("fieldPage", { ...v, category: labelOf(p.field) })}</Link>
                  </li>
                ))}
              </ul>
            </>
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
          {state !== "unfiltered" ? (
            <p>
              <Link to={cityPageSearchHref(page)} className="text-primary font-medium hover:underline">
                {indexed ? w("seeAll", { exact }) : w("search", v)}
              </Link>
            </p>
          ) : null}
          {/* NEW JOBS HERE, BY EMAIL (get-found round 32): this page's own board request, once it has answered. */}
          {state && state !== "unfiltered" ? <LanderAlert body={cityPageListBody(page)} page={page.path} fieldLabel={labelOf} className="my-6" /> : null}
          {hubPairs.length ? (
            <>
              <h2 className="text-xl font-semibold">{tx(cityHubCommonKey("waysIn"), CITY_HUB_COMMON_EN.waysIn, v)}</h2>
              <p className="text-sm">
                {hubPairs.flatMap((x, i) => {
                  const link = <Link key={x.path} to={x.path} className="text-primary hover:underline">{tx(cityHubKey(x.hub, "h1"), CITY_HUB_EN[x.hub.key].h1, v)}</Link>;
                  return i ? [<span key={`s${x.path}`}> · </span>, link] : [link];
                })}
              </p>
            </>
          ) : null}
          {towns.length ? (
            <>
              <h2 className="text-xl font-semibold">{String(t(townPageKey("nearbyTowns"), { defaultValue: TOWN_PAGE_EN.nearbyTowns, ...v }))}</h2>
              <p className="text-sm">{joined(towns)}</p>
            </>
          ) : null}
          {cities.length ? (
            <>
              <h2 className="text-xl font-semibold">{w("otherCities")}</h2>
              <p className="text-sm">{joined(cities)}</p>
            </>
          ) : null}
        </section>
      </main>
      <Footer />
    </>
  );
}
