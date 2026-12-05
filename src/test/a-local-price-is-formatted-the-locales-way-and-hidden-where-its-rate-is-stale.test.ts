/**
 * A LOCAL PRICE IS FORMATTED THE LOCALE'S WAY, AND HIDDEN WHERE ITS RATE IS
 * STALE (SH-09, the 2026-11-18 sweep).
 *
 * Beside every dollar price the scanner page prints an approximation in the
 * visitor's currency ("≈ €5"), from src/hooks/use-currency.ts. Two things were
 * wrong with it:
 *   - it glued the currency symbol in front of the number in every language,
 *     so a German page read "€5" where German writes "5 €" (French and
 *     Spanish too; Dutch writes "€ 5");
 *   - its rates were set in December 2025 and never move. For the currencies
 *     whose economies run near-hyperinflation, which checkout charges in US
 *     dollars anyway, the figure drifted far from the charge within months:
 *     the sweep measured TRY, ARS, NGN, EGP and VES misstating it.
 *
 * WHAT HOLDS NOW:
 *   - the figure is the reader's language's own currency format, in whole
 *     units, in each of the nine interface languages;
 *   - for a currency whose rate is stale the page prints the dollar price
 *     alone (the closing call to action shows no "≈" line), and the
 *     currency the page sends to checkout is unchanged;
 *   - no stale currency is one checkout charges in (create-checkout's own
 *     table), so a hidden figure is never the amount the buyer pays;
 *   - every currency the page still prints is a code Intl knows, so it is
 *     written with that currency's own symbol (Bahrain's was "BHR", which is
 *     no currency; the dinar is BHD).
 *
 * On origin/main the German, French, Spanish, Dutch and Portuguese figures
 * put the symbol first, the stale figures print, and Bahrain's code is not a
 * currency, so each case below fails there.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "react";
import { act, cleanup, render, renderHook, waitFor } from "@testing-library/react";
import i18n from "@/i18n";
import { codeOf } from "./helpers/strip-comments";
import * as currencyModule from "@/hooks/use-currency";
import { useCurrency } from "@/hooks/use-currency";
import { FinalCTA } from "@/components/FinalCTA";
import { PRODUCTS } from "@/config/products";

const read = (p: string) => readFileSync(resolve(__dirname, "../..", p), "utf8");

/** Intl's locale for each interface language, as the money formatter maps it. */
const INTL_LOCALE: Record<string, string> = {
  en: "en-US", "en-GB": "en-GB", de: "de", fr: "fr", es: "es", nl: "nl", pt: "pt", hi: "hi", tl: "fil",
};
const wholeUnits = (locale: string, currency: string, n: number) =>
  new Intl.NumberFormat(locale, { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(n);

let spy: { mockRestore: () => void } | null = null;
function zoneIs(timeZone: string) {
  const real = Intl.DateTimeFormat.prototype.resolvedOptions;
  spy = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockImplementation(function (this: Intl.DateTimeFormat) {
    return { ...real.call(this), timeZone };
  });
}

async function speak(lng: string) {
  await act(async () => { await i18n.changeLanguage(lng); });
}

async function hookIn(timeZone: string, country: string) {
  zoneIs(timeZone);
  const { result } = renderHook(() => useCurrency());
  await waitFor(() => expect(result.current.countryCode).toBe(country));
  return result;
}

afterEach(async () => {
  spy?.mockRestore();
  spy = null;
  cleanup();
  await speak("en");
});

describe("the figure is written the reader's language's way", () => {
  it("in each of the nine languages, a reader in Berlin sees the euro where that language writes it", async () => {
    const wrong: string[] = [];
    for (const lng of Object.keys(INTL_LOCALE)) {
      await speak(lng);
      const hook = await hookIn("Europe/Berlin", "DE");
      expect(hook.current.isLocalCurrency, lng).toBe(true);
      const want = wholeUnits(INTL_LOCALE[lng], "EUR", 5 * 0.92);
      const got = hook.current.formatPrice(5);
      if (got !== want) wrong.push(`${lng}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
      spy?.mockRestore();
      cleanup();
    }
    expect(wrong).toEqual([]);
  });

  it("German puts the euro after the figure, and Dutch before it with a space", async () => {
    await speak("de");
    const de = await hookIn("Europe/Berlin", "DE");
    expect(de.current.formatPrice(5)).toMatch(/^5\s€$/u);
    spy?.mockRestore();
    cleanup();
    await speak("nl");
    const nl = await hookIn("Europe/Amsterdam", "NL");
    expect(nl.current.formatPrice(5)).toMatch(/^€\s5$/u);
  });

  it("a large figure in rupees carries the German grouping and the symbol after it", async () => {
    await speak("de");
    const hook = await hookIn("Asia/Kolkata", "IN");
    expect(hook.current.isLocalCurrency).toBe(true);
    expect(hook.current.formatPrice(45)).toBe(wholeUnits("de", "INR", 45 * 84.5));
    expect(hook.current.formatPrice(45)).toMatch(/^3\.803\s₹$/u);
  });
});

describe("a stale rate prints no figure, and checkout still gets the visitor's currency", () => {
  for (const [zone, country, code] of [
    ["Asia/Istanbul", "TR", "TRY"],
    ["America/Argentina/Buenos_Aires", "AR", "ARS"],
    ["Africa/Lagos", "NG", "NGN"],
    ["Africa/Cairo", "EG", "EGP"],
    ["America/Caracas", "VE", "VES"],
  ] as const) {
    it(`${zone}: ${code} is still the currency, and the price reads in dollars`, async () => {
      const hook = await hookIn(zone, country);
      expect(hook.current.currency.code, "the code the page sends to checkout").toBe(code);
      expect(hook.current.isLocalCurrency, "the page prints a local figure").toBe(false);
      expect(hook.current.formatPrice(5)).toBe("$5");
    });
  }

  it("the closing call to action in Istanbul shows the dollar price and no approximation; in Berlin it shows the German one", async () => {
    // The zone must read as Turkey, or the page shows dollars for a reason
    // that has nothing to do with the rate.
    const there = await hookIn("Asia/Istanbul", "TR");
    expect(there.current.currency.code).toBe("TRY");
    const istanbul = render(createElement(FinalCTA, { onGetStarted: () => {} }));
    await waitFor(() => expect(istanbul.container.textContent).toContain(`$${PRODUCTS.fullAnalysis.priceUsd}`));
    await new Promise((r) => setTimeout(r, 0));
    expect(istanbul.container.textContent).not.toContain("≈");
    expect(istanbul.container.textContent).not.toContain("₺");
    spy?.mockRestore();
    cleanup();

    await speak("de");
    zoneIs("Europe/Berlin");
    const berlin = render(createElement(FinalCTA, { onGetStarted: () => {} }));
    const german = wholeUnits("de", "EUR", PRODUCTS.fullAnalysis.priceUsd * 0.92);
    await waitFor(() => expect(berlin.container.textContent).toContain(`≈ ${german}`));
  });
});

describe("what the stale list may hold, and what the page still prints", () => {
  const stale = (currencyModule as unknown as { STALE_RATE_CURRENCIES?: ReadonlySet<string> }).STALE_RATE_CURRENCIES;
  const mapCodes = [...new Set([...codeOf(read("src/hooks/use-currency.ts")).matchAll(/\bcode: "([A-Z]{3})"/g)].map((m) => m[1]))];

  it("the five the sweep measured are on it, and every entry is a currency the page's map uses", () => {
    expect(stale, "the hook names its stale currencies").toBeDefined();
    for (const code of ["TRY", "ARS", "NGN", "EGP", "VES"]) expect(stale!.has(code), code).toBe(true);
    expect(mapCodes.length).toBeGreaterThan(50);
    for (const code of stale!) expect(mapCodes, code).toContain(code);
  });

  it("none is a currency checkout charges in, so a hidden figure is never the amount paid", () => {
    expect(stale).toBeDefined();
    const checkout = codeOf(read("supabase/functions/create-checkout/index.ts"));
    const table = checkout.match(/const CURRENCY_RATES[^=]*=\s*\{([\s\S]*?)\n\};/);
    expect(table, "create-checkout's CURRENCY_RATES").not.toBeNull();
    const charged = [...table![1].matchAll(/^\s*([a-z]{3}):/gm)].map((m) => m[1].toUpperCase());
    expect(charged).toContain("EUR");
    for (const code of stale!) expect(charged, code).not.toContain(code);
  });

  it("every currency the page still prints is one Intl knows, Bahrain's dinar included", async () => {
    const intl = Intl as unknown as { supportedValuesOf: (kind: "currency") => string[] };
    const known = new Set(intl.supportedValuesOf("currency"));
    expect(known.has("EUR") && known.has("BHD")).toBe(true);
    const printed = mapCodes.filter((c) => !stale?.has(c));
    expect(printed.filter((c) => !known.has(c))).toEqual([]);
    const hook = await hookIn("Asia/Bahrain", "BH");
    expect(hook.current.currency.code).toBe("BHD");
    expect(hook.current.formatPrice(5)).toBe(wholeUnits("en-US", "BHD", 5 * 0.38));
  });
});
