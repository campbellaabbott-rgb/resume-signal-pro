// @vitest-environment node
/**
 * EVERY LANGUAGE CLUSTER IS RECIPROCAL, NAMES A PAGE IN ITS OWN LANGUAGE, AND
 * IS NEVER A CLUSTER OF ONE (get-found round 35).
 *
 * Three page families are translated: /industries/<field> with
 * /es/industrias/<field>, /resume-checker with /es/revisar-curriculum, and the
 * /cv-standards/<country> pages with their fr, de, es, pt and nl twins. Each
 * cluster comes from data (ES_INDUSTRIES, TOOL_LANDINGS alternates,
 * hreflangCluster). This test reads the same data and holds every cluster to
 * the rules a search engine applies: every member names the same set, each
 * language code is the language that member is written in, each member is a
 * route the app serves, no address sits in two clusters, x-default is the
 * English page, and a set of one language prints nothing.
 *
 * Live 2026-12-31 (10 Googlebot GETs, round35.md): every multi-language cluster
 * was clean; /cv-standards/united-states printed hreflang="en" and an
 * x-default naming itself (38 such English pages in the 12-27 build).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { codeOf } from "./helpers/strip-comments";
import { esIndustryCluster, hreflangLinks, HREFLANG_SITE, type HreflangCluster } from "../lib/seo/hreflang";
import { ES_INDUSTRIES } from "../data/es-industries";
import { TOOL_LANDINGS } from "../data/tool-landings";
import { COUNTRY_SLUGS, CV_LOCALES, hreflangCluster } from "../data/cv-standards-content";
import { COUNTRY_STANDARDS } from "../../supabase/functions/free-keyword-scan/country-standards";
import { INDUSTRY_KEYWORDS } from "../../supabase/functions/free-keyword-scan/industry-detection";

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");

/**
 * The English CV pages that follow another country's rules (canonical to it,
 * no alternates), by the rule CvStandards.tsx and the bake both use: the
 * first country with identical rules leads.
 */
function followers(): Set<string> {
  const first = new Map<string, string>();
  const out = new Set<string>();
  for (const iso of Object.keys(COUNTRY_STANDARDS)) {
    const { iso: _i, name: _n, ...rules } = COUNTRY_STANDARDS[iso];
    const k = JSON.stringify(rules);
    if (first.has(k)) out.add(iso);
    else first.set(k, iso);
  }
  return out;
}

type Member = { path: string; lang: string; cluster: HreflangCluster; source: string };

/** Every translated page the app serves, with the language it is written in and the cluster it prints. */
function members(): Member[] {
  const out: Member[] = [];
  for (const slug of Object.keys(INDUSTRY_KEYWORDS)) {
    const cluster = esIndustryCluster(slug);
    if (!cluster) continue;
    out.push({ path: `/industries/${slug}`, lang: "en", cluster, source: "industries" });
    out.push({ path: `/es/industrias/${slug}`, lang: "es", cluster, source: "es-industrias" });
  }
  for (const cfg of Object.values(TOOL_LANDINGS)) {
    if (!cfg.alternates) continue;
    out.push({ path: cfg.path, lang: cfg.lang ?? "en", cluster: { ...cfg.alternates }, source: "tool-landing" });
  }
  const follows = followers();
  for (const iso of Object.keys(COUNTRY_SLUGS)) {
    const cluster = hreflangCluster(iso);
    // A follower prints no alternates; a translated twin naming it is caught below as "prints no cluster".
    if (Object.keys(cluster).length < 2 || follows.has(iso)) continue;
    out.push({ path: `/cv-standards/${COUNTRY_SLUGS[iso]}`, lang: "en", cluster, source: "cv-standards" });
  }
  for (const [locale, cfg] of Object.entries(CV_LOCALES)) {
    for (const [iso, slug] of Object.entries(cfg.slugs)) {
      out.push({ path: `/${cfg.pathBase}/${slug}`, lang: cfg.htmlLang, cluster: hreflangCluster(iso), source: `cv-${locale}` });
    }
  }
  return out;
}

const sameSet = (a: HreflangCluster, b: HreflangCluster) =>
  JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

/** The app's route patterns, as regular expressions over a path. */
function routes(): RegExp[] {
  const app = codeOf(read("src/App.tsx"));
  return [...app.matchAll(/<Route\s+path="(\/[^"]*)"/g)].map(([, p]) =>
    new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/:[A-Za-z_]+/g, "[^/]+")}$`),
  );
}

describe("hreflangLinks", () => {
  it("prints nothing for no cluster or a cluster of one language", () => {
    expect(hreflangLinks(null)).toEqual([]);
    expect(hreflangLinks(undefined)).toEqual([]);
    expect(hreflangLinks({})).toEqual([]);
    expect(hreflangLinks({ en: "/cv-standards/united-states" })).toEqual([]);
    // An x-default is not a language of its own.
    expect(hreflangLinks({ en: "/a", "x-default": "/a" })).toEqual([]);
  });

  it("prints every language and x-default on the English page for two or more", () => {
    expect(hreflangLinks({ en: "/industries/sales", es: "/es/industrias/sales" })).toEqual([
      { hreflang: "en", href: `${HREFLANG_SITE}/industries/sales` },
      { hreflang: "es", href: `${HREFLANG_SITE}/es/industrias/sales` },
      { hreflang: "x-default", href: `${HREFLANG_SITE}/industries/sales` },
    ]);
    const be = hreflangLinks({ en: "/cv-standards/belgium", fr: "/fr/normes-cv/belgique", nl: "/nl/cv-normen/belgie" });
    expect(be.map((l) => l.hreflang)).toEqual(["en", "fr", "nl", "x-default"]);
    expect(be.at(-1)?.href).toBe(`${HREFLANG_SITE}/cv-standards/belgium`);
  });

  it("an input's own x-default and a path that is not a path are dropped", () => {
    const links = hreflangLinks({ en: "/a", es: "/b", "x-default": "/elsewhere", fr: "https://other.example/c" });
    expect(links.map((l) => `${l.hreflang} ${l.href}`)).toEqual([
      `en ${HREFLANG_SITE}/a`,
      `es ${HREFLANG_SITE}/b`,
      `x-default ${HREFLANG_SITE}/a`,
    ]);
    // A dropped English entry is never the x-default.
    expect(hreflangLinks({ en: "not-a-path", es: "/b", fr: "/c" }).at(-1)).toEqual({ hreflang: "x-default", href: `${HREFLANG_SITE}/b` });
  });
});

describe("esIndustryCluster", () => {
  it("pairs a field with its Spanish page only where the Spanish page is built", () => {
    expect(esIndustryCluster("healthcare")).toEqual({ en: "/industries/healthcare", es: "/es/industrias/healthcare" });
    expect(esIndustryCluster("no-such-field")).toBeNull();
    expect(esIndustryCluster(null)).toBeNull();
    for (const slug of Object.keys(ES_INDUSTRIES)) {
      expect(esIndustryCluster(slug) !== null, slug).toBe(Boolean(INDUSTRY_KEYWORDS[slug]));
    }
  });
});

describe("every translated cluster the app prints", () => {
  const all = members();

  it("covers the three translated families", () => {
    const by = (s: string) => all.filter((m) => m.source === s).length;
    expect(by("es-industrias")).toBeGreaterThanOrEqual(15);
    expect(by("industries")).toBe(by("es-industrias"));
    expect(by("tool-landing")).toBe(2);
    expect(all.filter((m) => m.source.startsWith("cv-") && m.source !== "cv-standards").length).toBeGreaterThanOrEqual(16);
  });

  it("is reciprocal: every member names itself and every other member names the same set", () => {
    const byPath = new Map<string, Member>();
    for (const m of all) {
      const seen = byPath.get(m.path);
      if (seen) expect(sameSet(seen.cluster, m.cluster), `${m.path} sits in two different clusters`).toBe(true);
      byPath.set(m.path, m);
    }
    for (const m of all) {
      expect(m.cluster[m.lang], `${m.path} does not list itself under its own language ${m.lang}`).toBe(m.path);
      for (const [lang, path] of Object.entries(m.cluster)) {
        const twin = byPath.get(path);
        expect(twin, `${m.path} names ${path} (${lang}), which prints no cluster`).toBeDefined();
        expect(twin!.lang, `${path} is named as ${lang} but is written in ${twin!.lang}`).toBe(lang);
        expect(sameSet(twin!.cluster, m.cluster), `${path} does not name the set ${m.path} names`).toBe(true);
      }
    }
  });

  it("has an English member for x-default, two languages or more, and each code once", () => {
    for (const m of all) {
      expect(m.cluster.en, `${m.path} has no English page for x-default`).toMatch(/^\//);
      expect(Object.keys(m.cluster).length, m.path).toBeGreaterThanOrEqual(2);
      const links = hreflangLinks(m.cluster);
      expect(links.at(-1), m.path).toEqual({ hreflang: "x-default", href: `${HREFLANG_SITE}${m.cluster.en}` });
      expect(new Set(links.map((l) => l.hreflang)).size, m.path).toBe(links.length);
    }
  });

  it("the followers are found (the GCC states follow Saudi Arabia) and none is in a translated cluster", () => {
    const f = followers();
    expect(f.size).toBeGreaterThan(0);
    for (const iso of f) expect(Object.keys(hreflangCluster(iso)), iso).toEqual(["en"]);
  });

  it("uses only codes a search engine reads as a language", () => {
    for (const m of all) for (const lang of Object.keys(m.cluster)) expect(lang, m.path).toMatch(/^[a-z]{2}(-[A-Z]{2})?$/);
  });

  it("names only addresses the app routes", () => {
    const rs = routes();
    expect(rs.length).toBeGreaterThan(20);
    for (const m of all) for (const path of Object.values(m.cluster)) {
      expect(rs.some((r) => r.test(path)), `${path} (from ${m.path}) matches no route in App.tsx`).toBe(true);
    }
  });

  it("leaves the English CV pages with no translated twin out of every cluster", () => {
    const single = Object.keys(COUNTRY_SLUGS).filter((iso) => Object.keys(hreflangCluster(iso)).length < 2);
    expect(single).toContain("US");
    for (const iso of single) expect(hreflangLinks(hreflangCluster(iso)), iso).toEqual([]);
  });
});

describe("the industry pages print their cluster through the one helper", () => {
  it("the English and the Spanish page both render HreflangLinks from esIndustryCluster, and neither writes its own", () => {
    for (const file of ["src/pages/IndustryKeywords.tsx", "src/pages/IndustryKeywordsEs.tsx"]) {
      const code = codeOf(read(file));
      expect(code, file).toMatch(/<HreflangLinks cluster=\{esIndustryCluster\(slug\)\} \/>/);
      expect(code, file).not.toMatch(/hrefLang=/);
    }
  });
});
