// Per-country CV/resume standards pages — EN for every country in the
// scanner's COUNTRY_STANDARDS engine, localized variants per CV_LOCALES.
// The prerender (scripts/prerender-seo.mjs) emits the crawler-facing static
// HTML for these same routes; this component serves SPA navigation.
import { useParams, Link, Navigate } from "react-router-dom";
import { ArrowRight, Camera, FileText, Ruler, User, Landmark } from "lucide-react";
import { SEO } from "@/components/seo/SEO";
import { HreflangLinks } from "@/components/seo/HreflangLinks";
import { useDocumentLang } from "@/hooks/use-document-lang";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { COUNTRY_STANDARDS } from "../../supabase/functions/free-keyword-scan/country-standards";
import {
  COUNTRY_SLUGS,
  CV_LOCALES,
  EN_TEMPLATE,
  isoFromSlug,
  hreflangCluster,
} from "@/data/cv-standards-content";
import { cvFill, cvStandardsFaqs } from "@/lib/cv-country-phrase";

const SITE = "https://resumebooster.work";

/**
 * A COUNTRY WHOSE RULES ARE ANOTHER'S (SEO audit 2026-11-18, CONTENT-3): the
 * scanner's data gives Kuwait, Qatar, Bahrain and Oman the Saudi entry field
 * for field, so each page names the first country with the same rules as its
 * canonical, as its baked file does (scripts/prerender-seo.mjs reads the data
 * the same way), and that country's title names the group.
 */
const rulesKey = (std: (typeof COUNTRY_STANDARDS)[string]) => {
  const { iso: _iso, name: _name, ...rules } = std;
  return JSON.stringify(rules);
};
const FOLLOWS: Record<string, string> = (() => {
  const out: Record<string, string> = {};
  const first = new Map<string, string>();
  for (const iso of Object.keys(COUNTRY_STANDARDS)) {
    const k = rulesKey(COUNTRY_STANDARDS[iso]);
    const seen = first.get(k);
    if (seen) out[iso] = seen;
    else first.set(k, iso);
  }
  return out;
})();
const followedBy = (iso: string) => Object.keys(COUNTRY_SLUGS).some((f) => COUNTRY_STANDARDS[f] && FOLLOWS[f] === iso);

interface CvStandardsProps {
  locale?: string; // undefined = English
}

export default function CvStandards({ locale }: CvStandardsProps) {
  const { country } = useParams<{ country: string }>();

  const cfg = locale ? CV_LOCALES[locale] : null;
  // L4-15: the page's own language, not the visitor's UI language.
  useDocumentLang(cfg?.htmlLang ?? "en");
  const iso = locale
    ? Object.entries(cfg?.slugs ?? {}).find(([, s]) => s === country)?.[0] ?? null
    : isoFromSlug(country ?? "");
  const std = iso ? COUNTRY_STANDARDS[iso] : null;

  if (!iso || !std) return <Navigate to="/cv-standards" replace />;

  const t = cfg ? cfg.t : EN_TEMPLATE;
  const localized = cfg?.content[iso];
  const name = localized?.countryName ?? std.name;
  const vars = { name, docTerm: std.docTerm };

  const lengthNote = localized?.lengthNote ?? std.lengthNote;
  const photoNote = localized?.photoNote ?? std.photoNote;
  const personalNote = localized?.personalDataNote ?? std.personalDataNote;
  const conventions = localized?.conventions ?? std.conventions;

  const faqs = cvStandardsFaqs(locale, t, { name, docTerm: std.docTerm, photo: std.photo, photoNote, lengthNote });

  const cluster = hreflangCluster(iso);
  const path = locale ? `/${cfg!.pathBase}/${country}` : `/cv-standards/${country}`;
  // English only: no translated page exists for the states that follow another's rules.
  const follows = !locale ? FOLLOWS[iso] : undefined;
  const canonicalPath = follows ? `/cv-standards/${COUNTRY_SLUGS[follows]}` : undefined;
  const titleName = !locale && followedBy(iso) && /\s*\(GCC\)$/.test(name) ? name.replace(/\s*\(GCC\)$/, " & the GCC") : name;

  return (
    <div className="min-h-screen bg-background">
      <SEO title={cvFill(t.title, { ...vars, name: titleName }, locale)} description={cvFill(t.metaDescription, vars, locale)} path={path} canonicalPath={canonicalPath} />
      {/* One cluster rule with the bake (get-found round 35): a page that
          follows another's rules, or one with no translated twin, prints no
          alternates; a single-language "cluster" declared a set it does not have. */}
      <HreflangLinks cluster={follows ? null : cluster} />
      <Header />
      <main className="pt-20 pb-20">
        <div className="container max-w-3xl">
          {/* In the page's language, as the bake shows and marks it up (SEO-F18). */}
          <nav className="text-xs text-muted-foreground mb-4">
            <Link to="/" className="hover:text-foreground">{t.breadcrumbHome}</Link> /{" "}
            <Link to="/cv-standards" className="hover:text-foreground">{t.breadcrumbIndex}</Link> /{" "}
            <span className="text-foreground">{name}</span>
          </nav>
          <h1 className="text-3xl md:text-4xl font-bold mb-3">{cvFill(t.h1, vars, locale)}</h1>
          <p className="text-muted-foreground mb-8">{cvFill(t.intro, vars, locale)}</p>
          {/* Visible language links — hreflang alone isn't crawlable navigation */}
          {Object.keys(cluster).length > 1 && (
            <p className="text-xs text-muted-foreground -mt-4 mb-6">
              {Object.entries(cluster)
                .filter(([lang, href]) => href !== `${SITE}${path}`.replace(SITE, "") && `${href}` !== path)
                .map(([lang, href]) => (
                  <Link key={lang} to={href} className="text-primary mr-3">
                    {{ en: "English", es: "Español", fr: "Français", de: "Deutsch", pt: "Português", nl: "Nederlands" }[lang] ?? lang} →
                  </Link>
                ))}
            </p>
          )}

          <div className="grid sm:grid-cols-2 gap-3 mb-8">
            <div className="rounded-xl border border-border bg-card p-4">
              <div className="flex items-center gap-2 mb-1">
                <FileText className="w-4 h-4 text-primary" />
                <h2 className="text-sm font-semibold">{t.docTermLabel}</h2>
              </div>
              <p className="text-foreground font-medium">{std.docTerm}</p>
              <p className="text-xs text-muted-foreground mt-1">{t.paperLabel}: {std.paper}</p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <div className="flex items-center gap-2 mb-1">
                <Ruler className="w-4 h-4 text-primary" />
                <h2 className="text-sm font-semibold">{t.lengthLabel}</h2>
              </div>
              <p className="text-foreground font-medium">{lengthNote}</p>
            </div>
          </div>

          <section className="rounded-2xl border border-primary/25 bg-primary/5 p-5 mb-8">
            <div className="flex items-center gap-2 mb-2">
              <Camera className="w-4 h-4 text-primary" />
              <h2 className="text-lg font-bold">{t.photoLabel}</h2>
              <span className="ml-auto px-2.5 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold">
                {t.photoNorms[std.photo]}
              </span>
            </div>
            <p className="text-sm text-muted-foreground">{photoNote}</p>
          </section>

          <section className="mb-8">
            <div className="flex items-center gap-2 mb-2">
              <User className="w-4 h-4 text-primary" />
              <h2 className="text-lg font-bold">{t.personalLabel}</h2>
            </div>
            <p className="text-sm text-muted-foreground">{personalNote}</p>
          </section>

          {conventions.length > 0 && (
            <section className="mb-10">
              <div className="flex items-center gap-2 mb-2">
                <Landmark className="w-4 h-4 text-primary" />
                <h2 className="text-lg font-bold">{t.conventionsLabel}</h2>
              </div>
              <ul className="space-y-2">
                {conventions.map((c, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-muted-foreground">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                    {c}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* THE QUESTIONS THE MARKUP ASKS, ON THE PAGE (SEO-032): the bake's
              FAQPage block is built from the same cvStandardsFaqs array. */}
          <section className="mb-10" data-cv-faq="">
            <h2 className="text-lg font-bold mb-3">{t.faqHeading}</h2>
            <div className="space-y-3">
              {faqs.map((f) => (
                <div key={f.q} className="rounded-2xl border border-border bg-card p-4">
                  <h3 className="font-semibold text-foreground text-sm mb-1.5">{f.q}</h3>
                  <p className="text-sm text-muted-foreground">{f.a}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border-2 border-primary bg-card p-6 text-center">
            <h2 className="text-xl font-bold mb-2">{t.ctaTitle}</h2>
            <p className="text-sm text-muted-foreground mb-4 max-w-md mx-auto">{cvFill(t.ctaText, vars, locale)}</p>
            <Button asChild className="gap-2">
              {/* The scan opens on this page's market (S14X-032). */}
              <Link to={`${locale === "es" ? "/es/revisar-curriculum" : "/resume-checker"}?market=${iso}`}>
                {t.ctaButton}
                <ArrowRight className="w-4 h-4" />
              </Link>
            </Button>
          </section>

          <p className="text-[11px] text-muted-foreground mt-6">{t.sourceNote}</p>
        </div>
      </main>
      <Footer />
    </div>
  );
}

export function CvStandardsIndex() {
  const entries = Object.entries(COUNTRY_SLUGS)
    .filter(([iso]) => COUNTRY_STANDARDS[iso])
    .map(([iso, slug]) => ({ iso, slug, name: COUNTRY_STANDARDS[iso].name }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="min-h-screen bg-background">
      <SEO
        title="CV & Resume Standards by Country: Photo, Length, Format"
        description={`What a resume or CV actually looks like in ${entries.length} countries: photo norms, expected length, personal-data rules, and formatting conventions — the live data our resume scanner applies per market.`}
        path="/cv-standards"
      />
      <Header />
      <main className="pt-20 pb-20">
        <div className="container max-w-3xl">
          <h1 className="text-3xl md:text-4xl font-bold mb-3">CV &amp; resume standards by country</h1>
          <p className="text-muted-foreground mb-8">
            Resume rules change at every border — a photo is expected in Germany and gets you discarded in the US.
            These pages are the live per-country data our scanner applies when your resume targets a market: {entries.length} countries, updated whenever the engine improves.
          </p>
          <div className="grid sm:grid-cols-2 gap-2.5">
            {entries.map(({ iso, slug, name }) => (
              <Link
                key={iso}
                to={`/cv-standards/${slug}`}
                className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3 text-sm text-foreground hover:border-primary/50 transition-colors"
              >
                <span>{name}</span>
                <ArrowRight className="w-4 h-4 text-muted-foreground" />
              </Link>
            ))}
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
