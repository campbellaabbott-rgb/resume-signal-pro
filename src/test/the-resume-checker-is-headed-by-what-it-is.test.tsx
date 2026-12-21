/**
 * /resume-checker, found in Google as "Free Resume Checker", was headed "The job
 * board with live jobs straight from employers' own hiring systems" (live,
 * 2026-12-21): the hero was the homepage's and stayed when the homepage moved.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import i18n from "@/i18n";
import { Hero } from "@/components/Hero";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: async () => ({ data: null, error: null }) }, rpc: async () => ({ data: null, error: null }), from: () => ({ insert: async () => ({}) }) } }));

/** The layout is drawn at random per visitor, and each has its own heading. */
let layout = "original";
vi.mock("@/hooks/use-ab-test", async (real) => ({
  ...(await real<typeof import("@/hooks/use-ab-test")>()),
  useABTest: (name: string) => ({ variant: name === "hero_layout" ? layout : "below_cta", trackClick: () => {}, trackConversion: () => {} }),
}));

const h1 = () => screen.getByRole("heading", { level: 1 }).textContent;
const show = (heading?: { text: string; lang: string }) => render(<MemoryRouter><Hero heading={heading} /></MemoryRouter>);
afterEach(async () => { cleanup(); await i18n.changeLanguage("en"); });

describe("a checker page's main heading", () => {
  it.each(["original", "compact", "ultra_compact", "social_first", "benefit_led"])("is its landing's own in the %s layout", (l) => {
    layout = l;
    show({ text: "A resume checker that shows its work", lang: "en" });
    expect(h1()).toBe("A resume checker that shows its work");
  });

  it("is the translated line for a reader in another language", async () => {
    show({ text: "Un revisor de currículum que muestra su trabajo", lang: "es" });
    expect(h1()).toBe("A free resume checker that shows its work");
  });

  it("the page passes its landing's heading and prints it once", () => {
    const page = readFileSync(resolve(__dirname, "../pages/Index.tsx"), "utf8");
    expect(page).toMatch(/<Hero [^>]*heading=\{landing \?/);
    expect(page.match(/landing\.heading/g)).toHaveLength(1);
  });

  it("every language has the line", () => {
    const dir = resolve(__dirname, "../i18n/locales");
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".json"))) {
      expect(JSON.parse(readFileSync(resolve(dir, f), "utf8")).hero.checkerHeadline, f).toBeTruthy();
    }
  });
});
