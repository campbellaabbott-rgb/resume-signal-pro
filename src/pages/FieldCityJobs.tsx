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
 * An address that names no pair is the not-found page. A pair whose live
 * count is under the bar (or that the board could not count) is noindex
 * here, as the bake marks it.
 */
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { SEO } from "@/components/seo/SEO";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import NotFound from "@/pages/NotFound";
import { invokeJobBoard } from "@/lib/invoke-job-board";
import { fieldCityBoardHead, type HeadT } from "@/lib/seo/board-heads";
import { fieldHeadRoles } from "@/data/field-search-roles";
import { FIELD_ROLES } from "@/data/field-roles";
import {
  fieldCityBoardBody, fieldCityPairOf, fieldCityPlace, fieldCityReadFrom, fieldCitySearchHref, fieldCitySiblings, fieldCityState,
  type FieldCityPair, type FieldCityRead, type FieldCityRow,
} from "@/data/field-city-landers";
import { postingEmployer, postingPagePath, postingPathParts, postingText } from "@/components/jobs/posting-page";
import { isUnreviewedTenantName } from "@/lib/company-display";
import { count as fmtCount } from "@/lib/format";

type Loaded = { state: "loading" } | { state: "read"; read: FieldCityRead; on: string } | { state: "failed" };

const todayUtc = () => new Date().toISOString().slice(0, 10);

function useFieldCityRead(pair: FieldCityPair | null): Loaded {
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  useEffect(() => {
    if (!pair) return;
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
  const read = loaded.state === "read" ? loaded.read : null;
  const on = loaded.state === "read" ? loaded.on : null;
  const state = loaded.state === "loading" ? null : fieldCityState(read, on, todayUtc());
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
  const sib = fieldCitySiblings(pair);
  const pairLink = (p: FieldCityPair) => (
    <Link key={p.path} to={p.path} className="text-primary hover:underline">
      {tx("jobsPage.cityLanderH1", "{{category}} jobs in {{place}}", { category: labelOf(p.field), place: fieldCityPlace(p.metro) })}
    </Link>
  );
  const joined = (items: FieldCityPair[]) => items.flatMap((p, i) => (i ? [<span key={`s${p.path}`}> · </span>, pairLink(p)] : [pairLink(p)]));

  return (
    <>
      <SEO title={head.title} description={head.description} path={pair.path} noIndex={state !== null && !indexed} preferBakedHead />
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
          </p>
          <h2 className="text-xl font-semibold">{tx("jobsPage.cityLanderOtherFields", "Other fields in {{place}}", v)}</h2>
          <p className="text-sm">{joined(sib.sameCity)}</p>
          <h2 className="text-xl font-semibold">{tx("jobsPage.cityLanderOtherCities", "{{category}} jobs in other cities", v)}</h2>
          <p className="text-sm">{joined(sib.sameField)}</p>
        </section>
      </main>
      <Footer />
    </>
  );
}
