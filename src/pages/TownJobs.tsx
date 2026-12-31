/**
 * "JOBS IN <TOWN>" UNDER ITS METRO (get-found round 19, 2026-12-31), at
 * /jobs/in/:city/:town.
 *
 * The same page the bake writes (scripts/prerender-seo.mjs, the town pages
 * block): the same town (src/data/town-pages.ts), the city pages' own two
 * board requests, the same proof that the place was searched, the same bar,
 * the same words (jobsPage.cityPage.* and jobsPage.townPage.*), read live here
 * instead of from the bake's ledger. A row that states only a ZIP code is
 * placed by the same Census table (loaded on demand, never in the entry chunk).
 *
 * ON A LOAD OF THE BAKED FILE it prints the bake's own read (the head script
 * TOWN_PAGE_DATA_ID) and writes no robots tag, so the baked head and robots
 * stand: the bake alone knows whether the metro's page is indexed and how
 * many rows the two pages share. On an SPA navigation it asks the board, and
 * only a definite count under the bar, or an answer that did not confirm the
 * place, marks the page noindex.
 *
 * An address that names no town page is the not-found page.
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
  CITY_PAGE_EN, cityAnswerUnfiltered, cityCountText, cityFieldSearchHref, cityPageFacetBody, cityPageKey, cityPageListBody,
  cityPageSearchHref, cityReadFrom,
  type CityEmployerShown, type CityPageWord, type CityRead, type CityRow, type ZipPlaceOf,
} from "@/data/city-pages";
import {
  TOWN_PAGE_DATA_ID, TOWN_PAGE_EN, parseTownPageBaked, townPageKey, townPageOf, townPagePrintable, townPageSiblings, townPageState,
  type TownPage, type TownPageState, type TownPageWord,
} from "@/data/town-pages";
import { fieldCityPlace } from "@/data/field-city-landers";
import { loadZipTable } from "@/lib/zip-place";
import { postingEmployer, postingPagePath, postingPathParts, postingText } from "@/components/jobs/posting-page";
import { isUnreviewedTenantName } from "@/lib/company-display";
import { count as fmtCount } from "@/lib/format";

type Loaded =
  | { state: "loading" }
  | { state: "read"; read: CityRead; on: string }
  | { state: "unfiltered" }
  | { state: "failed" }
  | { state: "baked"; page: TownPageState; read: CityRead | null; on: string | null; metro: string | null; towns: string[]; employers: CityEmployerShown[] };

const todayUtc = () => new Date().toISOString().slice(0, 10);

/** The head script's text, read once per document load (the bake's head outlives every render). */
let bakedText: string | null | undefined;
const bakedScriptText = () => {
  if (bakedText === undefined) bakedText = typeof document === "undefined" ? null : document.getElementById(TOWN_PAGE_DATA_ID)?.textContent ?? null;
  return bakedText;
};
/** Tests only: read the head script again. */
export const resetTownPageBakedForTests = () => { bakedText = undefined; };

const bakedFor = (t: TownPage | null): Loaded | null => {
  const b = t ? parseTownPageBaked(bakedScriptText(), t.path) : null;
  return b ? { state: "baked", page: b.state, read: b.read, on: b.at, metro: b.metro, towns: b.towns, employers: b.employers } : null;
};

/** The Census table's lookup once its chunk is in (null before): the page never waits for it (review M3). */
const lookupOf = (table: Awaited<ReturnType<typeof loadZipTable>>): ZipPlaceOf | null =>
  table ? (zip: string) => { const i = table.zips.get(zip); return i === undefined ? null : table.places[i] ?? null; } : null;

function useTownRead(t: TownPage | null): Loaded {
  const [loaded, setLoaded] = useState<Loaded>(() => bakedFor(t) ?? { state: "loading" });
  useEffect(() => {
    if (!t) return;
    const baked = bakedFor(t);
    if (baked) { setLoaded(baked); return; }
    let live = true;
    setLoaded({ state: "loading" });
    const day = todayUtc();
    Promise.all([
      invokeJobBoard<unknown>({ body: cityPageListBody(t) }),
      invokeJobBoard<unknown>({ body: cityPageFacetBody(t) }).catch(() => ({ data: null, error: true })),
    ])
      .then(([list, facet]) => {
        if (!live) return;
        if (!list.error && cityAnswerUnfiltered(t, 200, list.data)) { setLoaded({ state: "unfiltered" }); return; }
        const readWith = (zipPlaceOf: ZipPlaceOf | null) => (list.error ? null : cityReadFrom(t, 200, list.data, facet.error ? null : { status: 200, body: facet.data, on: day }, postingPagePath, zipPlaceOf, { ownTownOnly: true, neighbours: t.neighbours }));
        const read = readWith(null);
        setLoaded(read ? { state: "read", read, on: day } : { state: "failed" });
        // A row that states only a ZIP is placed once the Census table is in, as the bake places it.
        if (read) loadZipTable().then((table) => { const z = lookupOf(table); const again = z && live ? readWith(z) : null; if (again && (again.zipNamed || again.sampled !== read.sampled)) setLoaded({ state: "read", read: again, on: day }); }).catch(() => undefined);
      })
      .catch(() => { if (live) setLoaded({ state: "failed" }); });
    return () => { live = false; };
  }, [t]);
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

export default function TownJobs() {
  const { city, town } = useParams<{ city?: string; town?: string }>();
  const { t, i18n } = useTranslation();
  const page = useMemo(() => townPageOf(city, town), [city, town]);
  const loaded = useTownRead(page);
  if (!page) return <NotFound />;

  const tx: HeadT = (key, defaultValue, vars) => String(t(key, { defaultValue, ...(vars ?? {}) }));
  const w = (leaf: CityPageWord, vars?: Record<string, unknown>) => tx(cityPageKey(leaf), CITY_PAGE_EN[leaf], vars);
  const tw = (leaf: TownPageWord, vars?: Record<string, unknown>) => tx(townPageKey(leaf), TOWN_PAGE_EN[leaf], vars);
  const labelOf = (slug: string) => tx(`jobsPage.categories.${slug}`, slug);
  const place = fieldCityPlace(page.metro);
  const metroPlace = fieldCityPlace(page.parent.metro);
  const v = { place, city: page.parent.metro.city, metro: metroPlace };
  const lng = { lng: i18n?.language };
  const fmt = (n: number) => fmtCount(n, lng);
  const read = loaded.state === "read" || loaded.state === "baked" ? loaded.read : null;
  const on = loaded.state === "read" || loaded.state === "baked" ? loaded.on : null;
  const state: TownPageState | null = loaded.state === "loading" ? null
    : loaded.state === "failed" ? "uncounted"
      : loaded.state === "unfiltered" ? "unfiltered"
        : loaded.state === "baked" ? loaded.page
          : townPageState(read ? { at: on ?? undefined, ...read } : null, todayUtc(), { indexed: true });
  // Live (an SPA navigation, no baked file) the app cannot know whether the metro page is
  // indexed or how many rows the two share, so only the baked file's head may index (review L).
  const noIndex = loaded.state !== "baked";
  const indexed = state === "indexed";
  const printable = state !== null && townPagePrintable(state);
  const rows = printable && read ? read.rows : [];
  const exact = printable && read ? cityCountText(read, fmt) : null;
  const fields = printable && read && read.fields ? read.fields : [];
  const zipNamed = printable && read && typeof read.zipNamed === "number" ? read.zipNamed : 0;
  // On a load of the baked file, the pages the bake linked (each indexed there); in the app, the metro and every sibling.
  const metroLinked = loaded.state === "baked" ? loaded.metro === page.parent.path : true;
  const siblingPaths = new Set(loaded.state === "baked" ? loaded.towns : townPageSiblings(page).map((x) => x.path));
  const siblings = townPageSiblings(page).filter((x) => siblingPaths.has(x.path));
  const employers = !printable ? [] : loaded.state === "baked" ? loaded.employers : read ? liveEmployers(read) : [];
  const head = cityBoardHead({
    place,
    t: tx,
    keys: "jobsPage.townPage",
    vars: { metro: metroPlace },
    defaults: TOWN_PAGE_EN,
    n: null,
    exact: indexed ? exact : null,
    countsDay: indexed && on ? w("counted", { day: on }) : null,
    fields: indexed ? fields.slice(0, 2).map((f) => labelOf(f.slug)) : null,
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
            {metroLinked ? (
              <>
                <Link to={page.parent.path} className="hover:text-foreground">{w("crumb", { place: metroPlace })}</Link>
                {" / "}
              </>
            ) : null}
            <span className="text-foreground">{w("crumb", v)}</span>
          </nav>
          <h1 className="text-3xl font-bold">{w("h1", v)}</h1>
          {loaded.state === "loading" ? (
            <p className="text-muted-foreground">{w("loading")}</p>
          ) : state === "unfiltered" ? (
            <p>{w("unfiltered", v)}</p>
          ) : indexed ? (
            <p>{w("countLine", { ...v, exact, day: on })}</p>
          ) : printable ? (
            <p>{w("thin", { ...v, exact, day: on })}</p>
          ) : (
            <p>{w("uncounted", v)}</p>
          )}
          {printable && read && read.atLeast ? <p>{w("floor", { exact })}</p> : null}
          {zipNamed ? <p className="text-sm text-muted-foreground">{tw("zipNote", { ...v, n: fmt(zipNamed) })}</p> : null}
          {fields.length ? (
            <>
              <h2 className="text-xl font-semibold">{w("fields", v)}</h2>
              <ul>
                {fields.map((f) => (
                  <li key={f.slug} className="py-1">
                    <Link to={cityFieldSearchHref(page, f.slug)} rel="nofollow" className="text-primary hover:underline">{w("fieldItem", { category: labelOf(f.slug), exact: fmt(f.n) })}</Link>
                  </li>
                ))}
              </ul>
              {read?.fieldsOn ? <p className="text-sm text-muted-foreground">{w("fieldsNote", { ...v, day: read.fieldsOn })}</p> : null}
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
          <p>
            {state !== "unfiltered" ? (
              <Link to={cityPageSearchHref(page)} className="text-primary font-medium hover:underline">
                {indexed ? w("seeAll", { exact }) : w("search", v)}
              </Link>
            ) : null}
            {state !== "unfiltered" && metroLinked ? " · " : null}
            {metroLinked ? <Link to={page.parent.path} className="text-primary hover:underline">{w("allInCity", { place: metroPlace })}</Link> : null}
          </p>
          {siblings.length ? (
            <>
              <h2 className="text-xl font-semibold">{tw("otherTowns", v)}</h2>
              <p className="text-sm">
                {siblings.flatMap((x, i) => {
                  const link = <Link key={x.path} to={x.path} className="text-primary hover:underline">{w("h1", { place: fieldCityPlace(x.metro) })}</Link>;
                  return i ? [<span key={`s${x.path}`}> · </span>, link] : [link];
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
