/**
 * /companies/:letter — every indexed company page filed under one letter
 * (get-found round 14, 2026-12-31).
 *
 * The same page the bake writes (scripts/prerender-seo.mjs, after
 * /companies): the same letters, rows and sentences
 * (src/lib/company/letters.ts, the company shard's letterPage.* keys), so
 * a person and a crawler get one page (no cloaking).
 *
 * ON A LOAD OF THE BAKED FILE it prints the bake's own rows (the head script
 * COMPANIES_LETTER_DATA_ID) and keeps the baked head (preferBakedHead). On an
 * SPA navigation it reads /companies-letters.json, which the same bake wrote.
 * A letter too small for a page of its own (COMPANY_LETTER_PAGE_MIN) prints
 * its rows marked noindex and points to /companies, which lists them; an
 * address that names no letter is the not-found page.
 */
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { SEO } from "@/components/seo/SEO";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import NotFound from "@/pages/NotFound";
import { count as fmtCount } from "@/lib/format";
import type { HeadT } from "@/lib/seo/board-heads";
import {
  COMPANIES_LETTER_DATA_ID, companyLetterCopy, companyLetterLabel, companyLetterPath, isCompanyLetterSlug, loadCompanyLetters,
  parseCompanyLetterBaked, type CompanyLetterEntry, type CompanyLetterRow,
} from "@/lib/company/letters";

type Loaded =
  | { state: "loading" }
  | { state: "failed" }
  | { state: "read"; at: string | null; rows: CompanyLetterRow[]; letters: CompanyLetterEntry[] };

let bakedText: string | null | undefined;
const bakedScriptText = () => {
  if (bakedText === undefined) bakedText = typeof document === "undefined" ? null : document.getElementById(COMPANIES_LETTER_DATA_ID)?.textContent ?? null;
  return bakedText;
};
/** Tests only: forget the head script read at first render. */
export const resetCompaniesLetterBakedForTests = () => { bakedText = undefined; };

const bakedFor = (slug: string): Loaded | null => {
  const b = parseCompanyLetterBaked(bakedScriptText(), slug);
  return b ? { state: "read", at: b.at, rows: b.rows, letters: b.letters } : null;
};

function useLetterRows(slug: string | null): Loaded {
  const [loaded, setLoaded] = useState<Loaded>(() => (slug ? bakedFor(slug) : null) ?? { state: "loading" });
  useEffect(() => {
    if (!slug) return;
    const baked = bakedFor(slug);
    if (baked) { setLoaded(baked); return; }
    let live = true;
    setLoaded({ state: "loading" });
    loadCompanyLetters()
      .then((f) => {
        if (!live) return;
        setLoaded(f ? { state: "read", at: f.at, rows: f.rows[slug] ?? [], letters: f.letters } : { state: "failed" });
      })
      .catch(() => { if (live) setLoaded({ state: "failed" }); });
    return () => { live = false; };
  }, [slug]);
  return loaded;
}

export default function CompaniesLetter() {
  const { letter } = useParams<{ letter?: string }>();
  const { t, i18n } = useTranslation();
  const raw = String(letter ?? "").toLowerCase();
  const slug = isCompanyLetterSlug(raw) ? raw : null;
  const loaded = useLetterRows(slug);
  if (!slug) return <NotFound />;

  const tx: HeadT = (key, defaultValue, vars) => String(t(key, { defaultValue, ...(vars ?? {}) }));
  const lng = { lng: i18n?.language };
  const rows = loaded.state === "read" ? loaded.rows : [];
  const letters = loaded.state === "read" ? loaded.letters : [];
  const entry = letters.find((l) => l.slug === slug) ?? null;
  // Only a letter the bake gave a page is indexable; anything else (too few
  // companies, an unread file) is marked noindex for the reader's renderer.
  const isPage = loaded.state === "read" && entry?.page === true && rows.length > 0;
  const words = companyLetterCopy({ slug, n: fmtCount(rows.length, lng), day: loaded.state === "read" ? loaded.at : null, t: tx, lang: i18n?.language || "en" });
  const path = companyLetterPath(slug);
  const kindLabel = (r: CompanyLetterRow) => (r.kind === "agency" ? words.kindAgency : r.kind === "usajobs" ? words.kindFederal : null);
  const others = letters.filter((l) => l.page && l.slug !== slug);

  return (
    <>
      <SEO title={words.title} description={words.description} path={path} noIndex={loaded.state !== "loading" && !isPage} preferBakedHead />
      <Header />
      <main className="min-h-screen pt-20">
        <section className="container mx-auto max-w-4xl px-4 py-10">
          <nav className="text-xs text-muted-foreground mb-4" aria-label={words.crumbCompanies}>
            <Link to="/" className="hover:text-foreground">{words.crumbHome}</Link>
            {" / "}
            <Link to="/companies" className="hover:text-foreground">{words.crumbCompanies}</Link>
            {" / "}
            <span className="text-foreground">{companyLetterLabel(slug, tx)}</span>
          </nav>
          <h1 className="text-2xl font-bold mb-3">{words.h1}</h1>
          {loaded.state === "loading" ? (
            <p className="text-muted-foreground">{words.loading}</p>
          ) : loaded.state === "failed" ? (
            <p className="text-muted-foreground mb-6">{words.readFailed}</p>
          ) : isPage ? (
            <p className="text-muted-foreground mb-6">{words.intro}</p>
          ) : (
            <p className="text-muted-foreground mb-6">{words.noPage}</p>
          )}
          {rows.length ? (
            <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2 text-sm" data-companies-letter-rows="">
              {rows.map((r) => {
                const kind = kindLabel(r);
                return (
                  <li key={r.href}>
                    <Link to={r.href} className="text-primary hover:underline">{r.name}</Link>
                    {kind ? <span className="text-muted-foreground"> ({kind})</span> : null}
                    {typeof r.open === "number" ? <span className="text-muted-foreground"> — {words.openRoles(fmtCount(r.open, lng), r.open)}</span> : null}
                  </li>
                );
              })}
            </ul>
          ) : null}
          {others.length ? (
            <>
              <h2 className="text-lg font-semibold mt-8 mb-3">{words.otherLetters}</h2>
              <p className="text-sm" data-companies-letter-nav="">
                {others.flatMap((o, i) => {
                  const link = <Link key={o.slug} to={companyLetterPath(o.slug)} className="text-primary hover:underline">{companyLetterLabel(o.slug, tx)}</Link>;
                  return i ? [<span key={`s${o.slug}`}> · </span>, link] : [link];
                })}
              </p>
            </>
          ) : null}
          <p className="text-sm mt-6"><Link to="/companies" className="text-primary hover:underline">{words.back}</Link></p>
        </section>
      </main>
      <Footer />
    </>
  );
}
