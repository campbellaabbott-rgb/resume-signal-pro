/**
 * AN /ats GUIDE PRINTS ITS SYSTEM'S DATED COUNT, AND SAYS ENOUGH TO ANSWER
 * THE SEARCH THAT BROUGHT THE READER (SEO audit 2026-11-28, upgrade 12).
 *
 * The four guides were 60-180 words each against high-intent searches
 * ("Workday resume format", "does Greenhouse parse PDF"). They now carry:
 *
 *   1. a dated per-system count, drawn from the board's own per-source total
 *      (get_transparency_cache -> coverage.by_source, the row
 *      /pay-transparency's "By hiring system" table prints), dated by the
 *      cache's own computed_at, through ONE formatter both the React page and
 *      the bake call, and no line at all when the row is missing;
 *   2. "What the application form asks" only where the board's form reader
 *      covers the system (Greenhouse and Lever; never Workday or iCIMS);
 *   3. enough answered questions to clear a minimum body length.
 *
 * The bake's main needs the live database, so its wiring is read from the
 * shipped source; the formatter and the React page are run.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const cache: { current: unknown } = { current: null };
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: async () => ({ data: null, error: null }) },
    from: () => stub(),
    rpc: async (fn: string) => (fn === "get_transparency_cache" ? { data: cache.current, error: null } : { data: null, error: null }),
    auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
  },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null }) }));
function stub() {
  const th: Record<string, unknown> = {};
  for (const k of ["select", "order", "eq", "not", "update", "insert", "in", "gte", "lte", "is"]) th[k] = () => th;
  th.limit = async () => ({ data: [] });
  th.maybeSingle = async () => ({ data: null });
  th.then = (ok: (v: unknown) => void) => Promise.resolve({ data: [], error: null }).then(ok);
  return th;
}

import AtsVendorGuide from "@/pages/AtsVendorGuide";
import { VENDORS, FORM_GUIDE_VENDORS, atsGuideCountSentence } from "@/data/ats-vendors";
import { FORM_READER_VENDORS } from "../../supabase/functions/_shared/application-form.ts";

vi.setConfig({ testTimeout: 30_000 });
afterEach(() => {
  cleanup();
  document.head.innerHTML = "";
  cache.current = null;
});

const AT = "2026-12-05T14:37:12.000Z";
// The board's own shape, with no iCIMS row: a system we hold no rows from.
const BY_SOURCE = [
  { source: "workday", total: 412345, pay_pct: 31, mode_pct: 80 },
  { source: "greenhouse", total: 98765, pay_pct: 55, mode_pct: 90 },
  { source: "lever", total: 23456, pay_pct: 44, mode_pct: 88 },
];

const BAKE = readFileSync(resolve(__dirname, "../../scripts/prerender-seo.mjs"), "utf8");
const atsBlock = (() => {
  const a = BAKE.indexOf("// ---- /ats/:vendor (4) ----");
  const b = BAKE.indexOf("// ---- /es/industrias/:slug", a);
  return a > -1 && b > a ? BAKE.slice(a, b) : "";
})();

function renderAt(vendor: string) {
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[`/ats/${vendor}`]}>
        <Routes><Route path="/ats/:vendor" element={<AtsVendorGuide />} /></Routes>
      </MemoryRouter>
    </HelmetProvider>,
  );
}

const words = (s: string) => s.split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w)).length;

describe("the dated count, one formatter for both runtimes", () => {
  it("prints the system's own per-source total with the cache's own UTC stamp", () => {
    expect(atsGuideCountSentence(VENDORS.workday, BY_SOURCE, AT)).toBe(
      "Measured 2026-12-05 14:37 UTC, our jobs board carries 412,345 postings from employers' own Workday job sites — the board's own per-source count, which includes the few postings awaiting removal.",
    );
    expect(atsGuideCountSentence(VENDORS.greenhouse, BY_SOURCE, AT)).toContain(" 98,765 postings from employers' own Greenhouse ");
  });

  it("prints nothing, never a zero or a guess, when the row or the stamp is missing", () => {
    expect(atsGuideCountSentence(VENDORS.icims, BY_SOURCE, AT)).toBeNull();
    expect(atsGuideCountSentence(VENDORS.workday, [{ source: "workday", total: 0 }], AT)).toBeNull();
    expect(atsGuideCountSentence(VENDORS.workday, [{ source: "workday", total: null }], AT)).toBeNull();
    expect(atsGuideCountSentence(VENDORS.workday, BY_SOURCE, null)).toBeNull();
    expect(atsGuideCountSentence(VENDORS.workday, BY_SOURCE, "not a date")).toBeNull();
    expect(atsGuideCountSentence(VENDORS.workday, null, AT)).toBeNull();
  });

  it("every guide names a board source key, so its row can be found", () => {
    for (const [k, v] of Object.entries(VENDORS)) expect(v.source, k).toBe(k);
  });
});

describe("the React page", () => {
  it.each(Object.keys(VENDORS).filter((k) => k !== "icims"))("/ats/%s prints the formatter's sentence", async (k) => {
    cache.current = { coverage: { by_source: BY_SOURCE }, computed_at: AT };
    const { container } = renderAt(k);
    const want = atsGuideCountSentence(VENDORS[k], BY_SOURCE, AT);
    await waitFor(() => expect(container.querySelector(`[data-ats-count="${k}"]`)?.textContent).toBe(want));
  });

  it("prints no count line for a system with no row, or when the read fails", async () => {
    cache.current = { coverage: { by_source: BY_SOURCE }, computed_at: AT };
    const a = renderAt("icims");
    await waitFor(() => expect(a.container.querySelector("h1")).not.toBeNull());
    await new Promise((r) => setTimeout(r, 20));
    expect(a.container.querySelector("[data-ats-count]")).toBeNull();
    expect(a.container.textContent).not.toMatch(/Measured \d/);
    cleanup();
    cache.current = null;
    const b = renderAt("workday");
    await new Promise((r) => setTimeout(r, 20));
    expect(b.container.querySelector("[data-ats-count]")).toBeNull();
  });

  it.each(Object.keys(VENDORS))("/ats/%s shows the form section only for a system the form reader covers", (k) => {
    const { container } = renderAt(k);
    const shown = [...container.querySelectorAll("h2")].some((h) => h.textContent === "What the application form asks");
    expect(shown).toBe(FORM_GUIDE_VENDORS.includes(k));
  });
});

describe("the guides' content", () => {
  it("the form section is Greenhouse's and Lever's only, and the form reader covers both", () => {
    expect(Object.keys(VENDORS).filter((k) => VENDORS[k].form).sort()).toEqual([...FORM_GUIDE_VENDORS].sort());
    expect([...FORM_GUIDE_VENDORS].sort()).toEqual(["greenhouse", "lever"]);
    for (const k of FORM_GUIDE_VENDORS) expect(FORM_READER_VENDORS, k).toContain(k);
    for (const k of ["workday", "icims"]) expect(FORM_READER_VENDORS, k).not.toContain(k);
  });

  it.each(Object.keys(VENDORS))("/ats/%s carries at least 250 words of answers and sections", (k) => {
    const v = VENDORS[k];
    const text = [...v.behaviors.flatMap((b) => [b.q, b.a]), ...(v.form ? [v.form.intro, ...v.form.asks, v.form.note] : [])].join(" ");
    expect(words(text), k).toBeGreaterThanOrEqual(250);
  });

  it("names no AI tool other than Claude, ChatGPT or Claude Code", () => {
    expect(JSON.stringify(VENDORS)).not.toMatch(/\b(?:Gemini|Copilot|Perplexity|Grok|Jasper|Rezi|Kickresume|Teal)\b/i);
  });
});

describe("the bake", () => {
  it("re-exports the formatter and prints its sentence from the cache it read, or no line", () => {
    expect(BAKE).toContain('export { VENDORS, atsGuideCountSentence } from "../src/data/ats-vendors";');
    expect(atsBlock).toContain("transparencyCache.coverage?.by_source");
    expect(atsBlock).toContain("transparencyCache.computed_at");
    expect(atsBlock).toContain("D.atsGuideCountSentence(data, atsBySource, atsCountAt)");
    expect(atsBlock).toContain('${countLine ? `<p class="text-sm text-muted-foreground mb-8" data-ats-count="${esc(data.source)}">${esc(countLine)}</p>` : ""}');
  });

  it("prints the form section only where the guide carries one", () => {
    expect(atsBlock).toContain("${data.form ? `<section class=\"mb-10\" data-ats-form=");
    expect(atsBlock).toContain("What the application form asks");
  });
});
