// Vendor-behavior pages: answers to the questions job seekers actually search
// ("does Workday read two-column resumes?"), sourced from the same documented
// parser behaviors the scanner's vendor checks run on every resume.

import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { SEO } from "@/components/seo/SEO";
import { PageJsonLd } from "@/components/seo/PageJsonLd";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import NotFound from "./NotFound";

import { supabase } from "@/integrations/supabase/client";
import { VENDORS, atsGuideCountSentence } from "@/data/ats-vendors";
import { SCAN_CHECK_COUNT } from "@/config/scan-checks";
import { VENDOR_CHECK_SYSTEMS } from "@/config/score-method";
import { REPORT_CACHE_DAYS } from "@/lib/resume-retention";
import { andList } from "@/lib/home/stamps";

const rpc = (fn: string) =>
  (supabase as unknown as { rpc: (f: string) => Promise<{ data: unknown }> }).rpc(fn);

export default function AtsVendorGuide() {
  const { vendor } = useParams();
  const data = vendor ? VENDORS[vendor] : undefined;
  // THE SYSTEM'S DATED COUNT (SEO audit 2026-11-28, upgrade 12): the same
  // hourly cache row /pay-transparency reads (get_transparency_cache, a PK
  // lookup), its coverage.by_source total for this system and its own
  // computed_at, put into words by the formatter the bake also calls. A read
  // that fails, or a system with no row, prints no count line at all.
  const [countLine, setCountLine] = useState<string | null>(null);
  useEffect(() => {
    if (!data) return;
    let cancelled = false;
    setCountLine(null);
    Promise.resolve(rpc("get_transparency_cache"))
      .then((r) => {
        if (cancelled) return;
        const c = r?.data as { coverage?: { by_source?: unknown }; computed_at?: unknown } | null;
        setCountLine(atsGuideCountSentence(data, c?.coverage?.by_source, c?.computed_at));
      })
      .catch(() => { /* no figure, no line */ });
    return () => { cancelled = true; };
  }, [data]);
  // An address with no vendor guide behind it is a not-found page, marked noindex
  // there (SH-05). It used to be sent to the homepage: a "not found" that answers
  // as a normal page, which Search Console reports as a soft 404.
  if (!vendor || !data) return <NotFound />;

  const faqLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: data.behaviors.map((b) => ({
      "@type": "Question",
      name: b.q,
      acceptedAnswer: { "@type": "Answer", text: b.a },
    })),
  });

  return (
    <div className="min-h-screen bg-background">
      <SEO
        title={`${data.headline} | Resume Booster`}
        description={data.behaviors[0].a.slice(0, 155)}
        path={`/ats/${vendor}`}
      />
      <PageJsonLd blocks={[faqLd]} />
      <Header />
      <main className="pt-20 pb-20">
        <div className="container max-w-3xl">
          <nav className="text-xs text-muted-foreground mb-4">
            <Link to="/" className="hover:text-foreground">Home</Link> / <span className="text-foreground">ATS guides</span> / <span className="text-foreground">{data.name}</span>
          </nav>
          <h1 className="text-3xl md:text-4xl font-bold mb-3">{data.headline}</h1>
          <p className="text-muted-foreground mb-8">
            These are documented parsing behaviors of {data.name}, so you know what to check. Our free scan checks
            your own file for the layout problems a parser trips on: multiple columns and tables (on a PDF upload),
            tab-aligned text, symbol bullets, very long lines and non-standard section headings.
          </p>
          {countLine && (
            <p className="text-sm text-muted-foreground mb-8" data-ats-count={data.source}>{countLine}</p>
          )}
          <div className="space-y-5 mb-10">
            {data.behaviors.map((b) => (
              <section key={b.q} className="rounded-2xl border border-border bg-card p-5">
                <h2 className="font-semibold text-foreground mb-2">{b.q}</h2>
                <p className="text-sm text-muted-foreground leading-relaxed">{b.a}</p>
              </section>
            ))}
          </div>
          {data.form && (
            <section className="mb-10" data-ats-form={data.source}>
              <h2 className="text-xl font-bold mb-3">What the application form asks</h2>
              <p className="text-sm text-muted-foreground mb-3">{data.form.intro}</p>
              <ul className="list-disc pl-5 space-y-1.5 text-sm text-muted-foreground mb-3">
                {data.form.asks.map((a) => <li key={a}>{a}</li>)}
              </ul>
              <p className="text-sm text-muted-foreground">{data.form.note}</p>
            </section>
          )}
          <section className="rounded-2xl border-2 border-primary bg-card p-6 text-center">
            <h2 className="text-xl font-bold mb-2">Test your resume against {data.name} — free</h2>
            <p className="text-sm text-muted-foreground mb-4 max-w-md mx-auto">
              Our free scan checks your actual file as part of its {SCAN_CHECK_COUNT}-point scan, including formatting
              checks for {andList(VENDOR_CHECK_SYSTEMS, "en")}. No signup; your resume is deleted within {REPORT_CACHE_DAYS} days.
            </p>
            <Link to="/resume-checker" className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-primary text-primary-foreground font-semibold hover:bg-primary/90 transition-colors">
              Run the free check <ArrowRight className="w-4 h-4" />
            </Link>
          </section>
          <div className="mt-6 flex flex-wrap gap-2 text-xs">
            {Object.keys(VENDORS).filter((v) => v !== vendor).map((v) => (
              <Link key={v} to={`/ats/${v}`} className="px-3 py-1.5 rounded-full border border-border text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors">
                {VENDORS[v].name} guide →
              </Link>
            ))}
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
