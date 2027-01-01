/**
 * "<FIELD> JOBS IN <CITY>" (get-found round 5, 2026-12-30), at
 * /jobs/field/:category/:city.
 *
 * The same page the bake writes (scripts/prerender-seo.mjs, the field x city
 * block): the same pair (src/data/field-city-landers.ts), the same board
 * request, the same bar, the same jobsPage.cityLander* sentences and the same
 * rows and links, read live here instead of from the bake's ledger. So a
 * person and a crawler get one page (no cloaking); the counts can differ only
 * by the time between the bake's read and this one, and each says its day.
 *
 * ON A LOAD OF THE BAKED FILE it prints the bake's own read (the head
 * script FIELD_CITY_DATA_ID): the same count, day, rows and state, and it
 * writes no robots tag, so the baked head and robots stand and the page a
 * crawler renders states the figures its title and description state. Only on
 * an SPA navigation (no baked file for this address) does it ask the board,
 * and then only a definite count under the bar marks the page noindex; an
 * unanswered ask marks nothing.
 *
 * An address that names no pair is the not-found page.
 */
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { SEO } from "@/components/seo/SEO";
import ShareLink from "@/components/share/ShareLink";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import NotFound from "@/pages/NotFound";
import { invokeJobBoard } from "@/lib/invoke-job-board";
import { fieldCityBoardHead, type HeadT } from "@/lib/seo/board-heads";
import { fieldHeadRoles } from "@/data/field-search-roles";
import { FIELD_ROLES } from "@/data/field-roles";
import {
  FIELD_CITY_DATA_ID, fieldCityBoardBody, fieldCityPairOf, parseFieldCityBaked, fieldCityPlace, fieldCityReadFrom, fieldCitySearchHref, fieldCitySiblings, fieldCityState,
  type FieldCityPair, type FieldCityRead, type FieldCityRow, type FieldCityState,
} from "@/data/field-city-landers";
import { postingEmployer, postingPagePath, postingPathParts, postingText } from "@/components/jobs/posting-page";
import { isUnreviewedTenantName } from "@/lib/company-display";
import { count as fmtCount } from "@/lib/format";
import LanderAlert from "@/components/jobs/LanderAlert";
import { CITY_PAGE_EN, cityPageForMetro, cityPageKey } from "@/data/city-pages";

type Loaded =
  | { state: "loading" }
  | { state: "read"; read: FieldCityRead; on: string }
  | { state: "failed" }
  | { state: "baked"; page: FieldCityState; read: FieldCityRead | null; on: string | null; linked?: string[]; city?: string };

const todayUtc = () => new Date().toISOString().slice(0, 10);

/** The head script's text, read once per document load (the bake's head outlives every render). */
let bakedText: string | null | undefined;
const bakedScriptText = () => {
  if (bakedText === undefined) bakedText = typeof document === "undefined" ? null : document.getElementById(FIELD_CITY_DATA_ID)?.textContent ?? null;
  return bakedText;
};
/** Tests only: read the head script again. */
export const resetFieldCityBakedForTests = () => { bakedText = undefined; };

const bakedFor = (pair: FieldCityPair | null): Loaded | null => {
  const b = pair ? parseFieldCityBaked(bakedScriptText(), pair.path) : null;
  return b ? { state: "baked", page: b.state, read: b.read, on: b.at, ...(b.linked ? { linked: b.linked } : {}), ...(b.city ? { city: b.city } : {}) } : null;
};

function useFieldCityRead(pair: FieldCityPair | null): Loaded {
  const [loaded, setLoaded] = useState<Loaded>(() => bakedFor(pair) ?? { state: "loading" });
  useEffect(() => {
    if (!pair) return;
    const baked = bakedFor(pair);
    if (baked) { setLoaded(baked); return; }
    let live = true;
    setLoaded({ state: "loading" });
    invokeJobBoard<unknown>({ body: fieldCityBoardBody(pair) })
      .then((res) => {
        if (!live) return;
        const read = res.error ? null : fieldCityReadFrom(200, res.data, pair.metro.city);
        setLoaded(read ? { state: "read", read, on: todayUtc() } : { state: "failed" });
      })
      .catch(() => { if (live) setLoaded({ state: "failed" }); });
    return () => { live = false; };
  }, [pair]);
  return loaded;
}

function RowItem({ row, posted }: { row: FieldCityRow; posted: (day: string) => string }) {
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

export default function FieldCityJobs() {
  const { category, city } = useParams<{ category?: string; city?: string }>();
  const { t, i18n } = useTranslation();
  const pair = useMemo(() => fieldCityPairOf(category, city), [category, city]);
  const loaded = useFieldCityRead(pair);
  if (!pair) return <NotFound />;

  // The board's own pattern (Jobs.tsx headT): the default rides in the options.
  const tx: HeadT = (key, defaultValue, vars) => String(t(key, { defaultValue, ...(vars ?? {}) }));
  const headT = tx;
  const label = tx(`jobsPage.categories.${pair.field}`, pair.field);
  const labelOf = (slug: string) => tx(`jobsPage.categories.${slug}`, slug);
  const place = fieldCityPlace(pair.metro);
  const v = { category: label, place, city: pair.metro.city };
  const lng = { lng: i18n?.language };
  const read = loaded.state === "read" || loaded.state === "baked" ? loaded.read : null;
  const on = loaded.state === "read" || loaded.state === "baked" ? loaded.on : null;
  const state: FieldCityState | null = loaded.state === "loading" ? null : loaded.state === "baked" ? loaded.page : fieldCityState(read, on, todayUtc());
  // Robots: the baked file's own on a baked load; live, only a definite count under the bar.
  const noIndex = loaded.state === "read" && state === "thin";
  const indexed = state === "indexed";
  const printable = state === "indexed" || state === "thin";
  const rows = printable && read ? read.rows : [];
  const exact = printable && read ? fmtCount(read.total, lng) : null;
  const named = (FIELD_ROLES[pair.field] ?? []).filter((role) => rows.some((r) => r.title.toLowerCase().includes(role)));
  // The live read's own figures; the baked head is kept on a load of the baked file (preferBakedHead).
  const head = fieldCityBoardHead({
    label,
    place,
    t: headT,
    exact: indexed ? exact : null,
    countsDay: indexed && on ? tx("jobsPage.cityLanderCounted", "counted {{day}}", { day: on }) : null,
    roles: indexed ? fieldHeadRoles(pair.field, named) : null,
  });
  // On a load of the baked file, the siblings the bake linked: only those that
  // cleared the bar (get-found round 7), so the page a crawler renders links
  // no noindex pair. On a navigation inside the app there is no baked list,
  // and every sibling is linked for the person reading.
  const sibAll = fieldCitySiblings(pair);
  const keep = loaded.state === "baked" && loaded.linked ? new Set(loaded.linked) : null;
  const sib = keep ? { sameCity: sibAll.sameCity.filter((p) => keep.has(p.path)), sameField: sibAll.sameField.filter((p) => keep.has(p.path)) } : sibAll;
  const pairLink = (p: FieldCityPair) => (
    <Link key={p.path} to={p.path} className="text-primary hover:underline">
      {tx("jobsPage.cityLanderH1", "{{category}} jobs in {{place}}", { category: labelOf(p.field), place: fieldCityPlace(p.metro) })}
    </Link>
  );
  // Its city's page (get-found round 16): on a load of the baked file only when
  // the bake linked it (it cleared its bar there); in the app, always.
  const cityPage = cityPageForMetro(pair.metro.slug);
  const cityLinked = cityPage && (loaded.state === "baked" ? loaded.city === cityPage.path : true) ? cityPage : null;
  const joined = (items: FieldCityPair[]) => items.flatMap((p, i) => (i ? [<span key={`s${p.path}`}> · </span>, pairLink(p)] : [pairLink(p)]));

  return (
    <>
      <SEO title={head.title} description={head.description} path={pair.path} noIndex={noIndex} preferBakedHead />
      <Header />
      <main className="min-h-screen pt-20">
        <section className="container mx-auto max-w-3xl px-4 py-10 space-y-5">
          <nav className="text-xs text-muted-foreground">
            <Link to="/jobs" className="hover:text-foreground">{tx("jobsPage.cityLanderCrumbBoard", "Job board")}</Link>
            {" / "}
            <Link to={`/jobs/field/${pair.field}`} className="hover:text-foreground">{tx("jobsPage.cityLanderCrumbField", "{{category}} jobs", v)}</Link>
            {" / "}
            <span className="text-foreground">{place}</span>
          </nav>
          <h1 className="text-3xl font-bold">{tx("jobsPage.cityLanderH1", "{{category}} jobs in {{place}}", v)}</h1>
          {/* The site's share control (get found round 30): this page's canonical, clean; only its space until the page is known indexed (never below the bar). */}
          <ShareLink hidden={!indexed} />
          {loaded.state === "loading" ? (
            <p className="text-muted-foreground">{tx("jobsPage.cityLanderLoading", "Reading the openings…")}</p>
          ) : indexed ? (
            <p>{tx("jobsPage.cityLanderCountLine", "{{exact}} live {{category}} openings in {{place}}, counted {{day}}. Each one is read from the hiring system that published it, and you apply on the employer's own site.", { ...v, exact, day: on })}</p>
          ) : state === "thin" ? (
            <p>{tx("jobsPage.cityLanderThin", "{{category}} openings matching {{place}} when this page was counted ({{day}}): {{exact}}. The field page and the live board have every opening.", { ...v, exact, day: on })}</p>
          ) : (
            <p>{tx("jobsPage.cityLanderUncounted", "The openings here have not been counted recently. Search the live board for {{category}} jobs in {{place}}.", v)}</p>
          )}
          {printable && read && read.towns.length ? (
            <p className="text-sm text-muted-foreground">{tx("jobsPage.cityLanderTowns", "Matched on each posting's stated place: {{city}} and the nearby towns the board counts with it ({{towns}}).", { ...v, towns: read.towns.join(", ") })}</p>
          ) : null}
          {rows.length ? (
            <>
              <h2 className="text-xl font-semibold">
                {indexed
                  ? tx("jobsPage.cityLanderNewest", "The newest {{shown}}", { shown: fmtCount(rows.length, lng) })
                  : tx("jobsPage.cityLanderMatched", "Openings that matched")}
              </h2>
              <ul>{rows.map((r) => <RowItem key={r.id} row={r} posted={(day) => tx("jobsPage.cityLanderPosted", "posted {{day}}", { day })} />)}</ul>
            </>
          ) : null}
          <p>
            <Link to={fieldCitySearchHref(pair)} className="text-primary font-medium hover:underline">
              {indexed
                ? tx("jobsPage.cityLanderSeeAll", "See all {{exact}} on the live board, with every filter", { exact })
                : tx("jobsPage.cityLanderSearch", "Search the live board for {{category}} jobs in {{place}}", v)}
            </Link>
            {" · "}
            <Link to={`/jobs/field/${pair.field}`} className="text-primary hover:underline">{tx("jobsPage.cityLanderFieldLink", "All {{category}} jobs, every place", v)}</Link>
            {cityLinked ? (
              <>
                {" · "}
                <Link to={cityLinked.path} className="text-primary hover:underline">{tx(cityPageKey("allInCity"), CITY_PAGE_EN.allInCity, { place })}</Link>
              </>
            ) : null}
          </p>
          {/* NEW JOBS FOR THIS PAIR, BY EMAIL (get-found round 32): the pair's own board request, once it has answered. */}
          {state ? <LanderAlert body={fieldCityBoardBody(pair)} page={pair.path} fieldLabel={labelOf} className="my-6" /> : null}
          {sib.sameCity.length ? (
            <>
              <h2 className="text-xl font-semibold">{tx("jobsPage.cityLanderOtherFields", "Other fields in {{place}}", v)}</h2>
              <p className="text-sm">{joined(sib.sameCity)}</p>
            </>
          ) : null}
          {sib.sameField.length ? (
            <>
              <h2 className="text-xl font-semibold">{tx("jobsPage.cityLanderOtherCities", "{{category}} jobs in other cities", v)}</h2>
              <p className="text-sm">{joined(sib.sameField)}</p>
            </>
          ) : null}
        </section>
      </main>
      <Footer />
    </>
  );
}
