/**
 * THE PRIVACY PAGE AND THE BANNER SAY WHAT THE CODE DOES, IN ALL NINE
 * LANGUAGES: every key in every locale, the UK and Ireland say "CV", German
 * says "Sie"; the page names what is recorded, what never is, the stored id
 * outside Europe and the cookieless counting inside it, the right to object,
 * that nothing is sold or shared; and the analytics choice is offered only
 * where it applies.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { SHARD_ROOT_KEYS } from "@/i18n/merge-shards";
import { resetConsentMemory, setConsentRegion } from "@/lib/consent";
import Privacy from "@/pages/Privacy";
import "@/i18n";

const LOCALES = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"];
const dir = resolve(__dirname, "../../i18n/shards/analytics-privacy");
const load = (l: string) => JSON.parse(readFileSync(resolve(dir, `${l}.json`), "utf8")).analyticsPrivacy;
const leaves = (o: Record<string, unknown>, p = ""): Record<string, string> =>
  Object.fromEntries(Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? Object.entries(leaves(v as Record<string, unknown>, `${p}${k}.`)) : [[`${p}${k}`, String(v)]])));

afterEach(() => { cleanup(); resetConsentMemory(); sessionStorage.clear(); });

describe("the shard", () => {
  it("is registered under its root", () => expect(SHARD_ROOT_KEYS["analytics-privacy"]).toBe("analyticsPrivacy"));
  const en = leaves(load("en"));
  for (const l of LOCALES) {
    it(`${l}: every key, none empty, none left in English (but en-GB)`, () => {
      const t = leaves(load(l));
      expect(Object.keys(t).sort()).toEqual(Object.keys(en).sort());
      for (const [k, v] of Object.entries(t)) {
        expect(v.trim(), `${l} ${k}`).not.toBe("");
        if (!l.startsWith("en")) expect(v, `${l} ${k}`).not.toBe(en[k]);
      }
    });
  }
  it("German says Sie, never du; the UK copy says nothing American", () => {
    const de = Object.values(leaves(load("de"))).join(" ");
    expect(de).toMatch(/\bSie\b/);
    expect(de).not.toMatch(/\b(du|dein|deine|dich)\b/);
    const gb = Object.values(leaves(load("en-GB"))).join(" ");
    expect(gb).not.toMatch(/\bresume\b/i);
    expect(gb).toMatch(/authorisation/);
  });
});

describe("the page", () => {
  const section = () => document.querySelector("[data-analytics-privacy]")?.textContent ?? "";
  const page = () => render(<HelmetProvider><MemoryRouter><Privacy /></MemoryRouter></HelmetProvider>);

  it("says what is recorded, what never is, both regions, the right to object, and that nothing is sold or shared", () => {
    page();
    const s = section();
    expect(s).toContain("What we record when you use the site");
    expect(s).toMatch(/what you click or tap/);
    expect(s).toMatch(/never what you typed, except in search and filter boxes/);
    expect(s).toMatch(/We never record passwords, payment details, work authorisation answers/);
    expect(s).toMatch(/Outside the EU\/EEA, the UK and Switzerland, we keep an anonymous visitor id in this browser from your first visit/);
    expect(s).toMatch(/we store nothing in your browser for this unless you choose Allow/);
    expect(s).toMatch(/if we cannot tell, we treat you as being in the EU/);
    expect(s).toMatch(/legitimate interest/);
    expect(s).toMatch(/you can object at any time by writing to us/);
    expect(s).toMatch(/We do not sell or share this data/);
    expect(s).toMatch(/never sent to an analytics company/);
  });

  it("offers the analytics choice in Europe, and not where none is asked", () => {
    setConsentRegion("required");
    const a = page();
    expect((document.querySelector("[data-change-consent]") as HTMLButtonElement).hidden).toBe(false);
    a.unmount();
    resetConsentMemory();
    setConsentRegion("automatic");
    page();
    expect((document.querySelector("[data-change-consent]") as HTMLButtonElement).hidden).toBe(true);
  });

  it("the bake publishes the section to crawlers, in the same words", async () => {
    const { legalBodyFromTsx, legalText } = await import("../../../scripts/prerender-legal.mjs");
    const EN = JSON.parse(readFileSync(resolve(__dirname, "../../i18n/locales/en.json"), "utf8"));
    const { MCP_PRIVACY_ROWS } = await import("@/config/mcp-privacy");
    const esc = (x: string) => String(x).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const html = legalBodyFromTsx(readFileSync(resolve(__dirname, "../../pages/Privacy.tsx"), "utf8"), { locale: EN, vars: { AI_CACHE_MAX_HOURS: 48, SHARED_ANALYSIS_DAYS: 90, MCP_PRIVACY_ROWS }, esc });
    const text = legalText(html).replace(/&#39;|&apos;/g, "'");
    expect(text).toContain("What we record when you use the site");
    expect(text).toContain(esc(leaves(load("en"))["section.sell"]));
  });

  it("the English on the page is the English in the shard", () => {
    page();
    const en = leaves(load("en"));
    for (const k of ["what", "never", "device", "ids", "signin", "why", "sell", "who", "keep"]) {
      expect(document.querySelector(`[data-analytics-privacy-part="${k}"]`)?.textContent).toBe(en[`section.${k}`]);
    }
  });
});
