// @vitest-environment node
/**
 * A SPANISH INDUSTRY PAGE PRINTS THE HEAD THE BAKE WROTE (SEO audit
 * 2026-11-28, upgrade 14).
 *
 * The bake shortened a title past 68 characters ("Palabras Clave para CV de
 * Oficios Especializados — Guía ATS") and fitted the description to 160;
 * React printed the long title on every page and a longer description of its
 * own ("…escáner de currículums busca en el sector de…"). Google indexes the
 * rendered page, so it read a title and a snippet other than the file it
 * fetched. Both now print esIndustryKeywordsHead.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { esIndustryKeywordsHead } from "../lib/seo/keyword-pages";
import { ES_INDUSTRIES, esIndustryTerms } from "../data/es-industries";
import { INDUSTRY_KEYWORDS } from "../../supabase/functions/free-keyword-scan/industry-detection";

const headOf = (slug: string) => esIndustryKeywordsHead(slug, ES_INDUSTRIES[slug], esIndustryTerms(slug, INDUSTRY_KEYWORDS[slug]).esKeywords);

describe("a Spanish industry page prints the head the bake wrote", () => {
  it("every page's title fits 68 and its description 160, opening with a capital", () => {
    for (const slug of Object.keys(ES_INDUSTRIES)) {
      if (!INDUSTRY_KEYWORDS[slug]) continue;
      const h = headOf(slug);
      expect(h.title.length, slug).toBeLessThanOrEqual(68);
      expect(h.description.length, slug).toBeLessThanOrEqual(160);
      expect(h.description[0], slug).toBe(h.description[0].toLocaleUpperCase("es"));
      expect(h.description, slug).toMatch(/Escaneo gratis\.$/);
    }
  });

  it("a long name takes the short title; a short one keeps the long", () => {
    expect(headOf("skilled_trades").title).toBe("Palabras Clave para CV de Oficios Especializados — Guía ATS");
    expect(headOf("sales").title).toBe("Palabras Clave para Currículum de Ventas — Qué Buscan los ATS");
  });

  it("the bake and the React page both print it, and neither writes its own", () => {
    const bake = readFileSync("scripts/prerender-seo.mjs", "utf8");
    expect(bake).toMatch(/title: D\.esIndustryKeywordsHead\(slug, name, esKeywords\)\.title/);
    expect(bake).toMatch(/description: D\.esIndustryKeywordsHead\(slug, name, esKeywords\)\.description/);
    const page = readFileSync("src/pages/IndustryKeywordsEs.tsx", "utf8");
    expect(page).toMatch(/const head = esIndustryKeywordsHead\(slug, name, esKeywords\)/);
    expect(page).toMatch(/title=\{head\.title\}/);
    expect(page).toMatch(/description=\{head\.description\}/);
    expect(page).not.toMatch(/Escaneo gratis incluido/);
  });
});
