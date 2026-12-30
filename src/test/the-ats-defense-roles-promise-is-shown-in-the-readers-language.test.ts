/**
 * THE ATS DEFENSE ROLES PROMISE IS SHOWN IN THE READER'S LANGUAGE (review of
 * S11-074).
 *
 * The S11 round reworded ATS Defense's roles bullet ("Targets up to 3 roles
 * you name before checkout"), a raw string in PRODUCTS.atsDefense.features.
 * /pricing, the preview card and the success page printed it in English in
 * every locale. The bullets now go through productFeatures(), which reads
 * productFeatures.<productId> from the locale files.
 */
import { afterAll, describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import i18n from "@/i18n";
import { PRODUCTS } from "@/config/products";
import { productFeatures } from "@/lib/product-features";

const LOCALES = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"] as const;
const bundle = (l: string) => JSON.parse(readFileSync(resolve(__dirname, `../i18n/locales/${l}.json`), "utf8"));
const ATS = PRODUCTS.atsDefense.features;

afterAll(async () => { await i18n.changeLanguage("en"); });

// S12-008 (wave 4 round 2): ATS Defense's seventh bullet promised a guarantee
// with no terms and no mechanism, and it is gone from the configured list
// (src/config/products.ts). The copy audit (2026-12-27) dropped it from every
// locale too, so a later "fix" of the length check cannot bring it back: each
// locale now carries the six bullets, and a past buyer reads them in their
// language. ATS Defense itself is no longer sold (2026-10-12).
describe("ATS Defense's bullets in nine locales", () => {
  it("the configured list is the locale's first six bullets, without the removed seventh", () => {
    const en = bundle("en").productFeatures.atsDefense as string[];
    expect(ATS).toHaveLength(6);
    expect(en.slice(0, 6)).toEqual([...ATS]);
  });

  it.each(LOCALES)("%s carries the six bullets and no guarantee, and shows them in its language", async (l) => {
    const own = bundle(l).productFeatures.atsDefense as string[];
    expect(own).toHaveLength(ATS.length);
    for (const line of own) expect(line).not.toMatch(/30/);
    i18n.addResourceBundle(l, "translation", bundle(l), true, true);
    await i18n.changeLanguage(l);
    const shown = productFeatures(i18n.t, "atsDefense", ATS);
    expect(shown).toEqual(own);
    // The roles bullet still names its limit.
    expect(shown[3]).toMatch(/3/);
  });

  it("a product the locale files do not carry keeps its configured bullets", async () => {
    await i18n.changeLanguage("de");
    expect(productFeatures(i18n.t, "premiumPackage", PRODUCTS.premiumPackage.features)).toEqual([...PRODUCTS.premiumPackage.features]);
  });

  it("a locale list whose length no longer matches is ignored, never shown beside a stale bullet", async () => {
    i18n.addResourceBundle("de", "translation", { productFeatures: { careerSnapshot: ["nur eins"] } }, true, true);
    await i18n.changeLanguage("de");
    expect(productFeatures(i18n.t, "careerSnapshot", PRODUCTS.careerSnapshot.features)).toEqual([...PRODUCTS.careerSnapshot.features]);
  });

  it("every surface that lists a product's bullets reads them through productFeatures", () => {
    // /pricing lists no product's bullets since the cut (its catalogue grid is
    // gone), and the rebuilt page reads no product's features at all.
    for (const f of ["pages/pricing/PricingPage.tsx", ...readdirSync(resolve(__dirname, "..", "components/pricing")).filter((x) => x.endsWith(".tsx")).map((x) => `components/pricing/${x}`)]) {
      expect(readFileSync(resolve(__dirname, "..", f), "utf8"), f).not.toMatch(/\.features\.(map|slice)\(/);
    }
    // TieredPricingSection.tsx was on this list until it was deleted (dead code
    // round 2, 2026-12-30: nothing imported it, so it listed bullets on no page).
    for (const f of ["pages/ProductSuccess.tsx", "components/ProductSelectionModal.tsx"]) {
      const src = readFileSync(resolve(__dirname, "..", f), "utf8");
      expect(src, f).toMatch(/productFeatures\(t, /);
      expect(src, f).not.toMatch(/product\.features\.(map|slice)\(/);
    }
  });
});
