/**
 * One of the résumé checker's random hero layouts opened with "The #1 reason
 * qualified candidates get rejected" and promised "instant ATS-proof fixes":
 * nothing on the site backs either claim. The owner retired it (2026-12-22).
 * A visitor who stored that layout is reassigned, because getVariant only
 * honours a stored value still in the list.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { AB_TESTS } from "@/hooks/use-ab-test";
import { Hero } from "@/components/Hero";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: async () => ({ data: null, error: null }) }, rpc: async () => ({ data: null, error: null }), from: () => ({ insert: async () => ({}) }) } }));

let layout = "original";
vi.mock("@/hooks/use-ab-test", async (real) => ({
  ...(await real<typeof import("@/hooks/use-ab-test")>()),
  useABTest: (name: string) => ({ variant: name === "hero_layout" ? layout : "below_cta", trackClick: () => {}, trackConversion: () => {} }),
}));

const retired = ["benefit", "led"].join("_");
afterEach(() => cleanup());

describe("the retired pain-point hero", () => {
  it("is no longer a layout a visitor can be drawn into", () => {
    expect(AB_TESTS.hero_layout.variants as readonly string[]).not.toContain(retired);
    expect(AB_TESTS.hero_layout.variants.length).toBe(4);
  });

  it.each([...AB_TESTS.hero_layout.variants, retired])("says neither claim in the %s layout", (l) => {
    layout = l;
    const { container } = render(<MemoryRouter><Hero heading={{ text: "Free resume checker", lang: "en" }} /></MemoryRouter>);
    const text = container.textContent ?? "";
    expect(text).not.toMatch(/#1 reason/i);
    expect(text).not.toMatch(/ATS-proof/i);
  });

  it("has no copy left in any language", () => {
    const dir = resolve(__dirname, "../i18n/locales");
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
      const d = JSON.parse(readFileSync(resolve(dir, file), "utf8"));
      expect(d.hero?.["benefitLed"], file).toBeUndefined();
    }
  });
});
