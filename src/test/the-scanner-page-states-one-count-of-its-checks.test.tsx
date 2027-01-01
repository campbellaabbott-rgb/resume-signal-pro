/**
 * THE SCANNER PAGE STATES ONE COUNT OF ITS CHECKS (ORPH-06, review of lane
 * site-copy).
 *
 * The free-scanner landing (src/pages/Index.tsx) renders the Hero's stats row,
 * the HowItWorks grid and the "Can't I just paste my resume into ChatGPT?"
 * section on one page. When the grid lost its industry benchmark its title
 * began counting the cells it draws, while the stats row and the chat section
 * still carried a typed figure one higher: an English visitor read one count
 * of the scanner's checks at the top of the page and another further down.
 * The ATS vendor guides and the why-resumes-get-rejected guide (which the bake
 * also reads) typed the same old figure.
 *
 * Every one of them now reads SCAN_CHECK_COUNT (src/config/scan-checks.ts),
 * the list the grid draws. This file renders each surface and holds every
 * count of checks it states, and the grid's title in all nine languages, to
 * the number of cells the grid shows. It counts the cells rather than reading
 * the constant, so it judges what a visitor sees.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { createElement as h, type ReactElement } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import i18n from "@/i18n";
import { LOCALE_FILES, readLocale } from "./helpers/locale-strings";

vi.mock("@/hooks/use-scan-totals", () => ({ useScanTotals: () => null }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: async () => ({ data: null, error: null }) },
    from: () => stub(),
    rpc: async () => ({ data: null, error: null }),
    auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
  },
}));
function stub() {
  const th: Record<string, unknown> = {};
  for (const k of ["select", "order", "eq", "not", "update", "insert", "in", "gte", "lte", "is"]) th[k] = () => th;
  th.limit = async () => ({ data: [] });
  th.maybeSingle = async () => ({ data: null });
  th.then = (ok: (v: unknown) => void) => Promise.resolve({ data: [], error: null }).then(ok);
  return th;
}

import { HeroStatsBar } from "@/components/Hero";
import { HowItWorks } from "@/components/HowItWorks";
import { WhyNotChatGPT } from "@/components/WhyNotChatGPT";
import AtsVendorGuide from "@/pages/AtsVendorGuide";
import GuideArticle from "@/pages/GuideArticle";
import { GUIDES } from "@/data/guides";

vi.setConfig({ testTimeout: 30_000 });
afterEach(async () => {
  cleanup();
  document.head.innerHTML = "";
  await i18n.changeLanguage("en");
});

/** Every count of checks an English text states: "23 checks", "23-point scan", "24+ other checks". */
const COUNT = /(\d+\+?)(?:-point\b|\s+(?:(?:other|distinct)\s+)?checks\b)/gi;
const statedCounts = (text: string) => [...text.matchAll(COUNT)].map((m) => m[1]);

/** The figure the stats row prints over a label: the label's previous sibling. */
function statOver(container: HTMLElement, label: string): string | null {
  const p = [...container.querySelectorAll("p")].find((el) => el.textContent?.trim() === label);
  return p?.previousElementSibling?.textContent?.trim() ?? null;
}

/** How many checks the grid draws, as a visitor counts them. */
function gridCells(): number {
  const { container, unmount } = render(h(HowItWorks));
  const n = container.querySelectorAll(".grid-cols-3 > div").length;
  unmount();
  return n;
}

function renderAt(path: string, route: string, el: ReactElement) {
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes><Route path={route} element={el} /></Routes>
      </MemoryRouter>
    </HelmetProvider>,
  );
}

async function inLanguage(file: string) {
  const lng = file.replace(/\.json$/, "");
  i18n.addResourceBundle(lng, "translation", readLocale(file), true, true);
  await i18n.changeLanguage(lng);
  return lng;
}

describe("the helpers read what a visitor reads", () => {
  it("teeth: a typed figure with a plus, an 'other checks' figure and an n-point figure are all read", () => {
    expect(statedCounts("The scan runs 24+ checks in the right order")).toEqual(["24+"]);
    expect(statedCounts("parsing behaviors plus 24+ other checks. No signup")).toEqual(["24+"]);
    expect(statedCounts("Run the free 23-point scan")).toEqual(["23"]);
    expect(statedCounts("Our AI performs 23 distinct checks within 30 seconds.")).toEqual(["23"]);
    expect(statedCounts("Format checks, ATS parse simulation and timeline math")).toEqual([]);
  });

  it("the grid draws more than ten checks", () => {
    expect(gridCells()).toBeGreaterThan(10);
  });
});

describe("one page, one count: the free-scanner landing", () => {
  it("the stats row's 'Checks per scan' figure is the number of checks the grid draws, with no plus", () => {
    const cells = gridCells();
    const { container } = render(h(HeroStatsBar));
    expect(statOver(container, "Checks per scan")).toBe(String(cells));
  });

  it("the grid's title and its analysis step state the number of checks it draws", () => {
    const cells = gridCells();
    const { container } = render(h(HowItWorks));
    const title = container.querySelector("h2")?.textContent ?? "";
    expect(title).toMatch(new RegExp(`^${cells}-Point\\b`));
    const counts = statedCounts(container.textContent ?? "");
    expect(counts.length).toBeGreaterThanOrEqual(2);
    expect(new Set(counts)).toEqual(new Set([String(cells)]));
  });

  it("the chat-window section states the same count", () => {
    const cells = gridCells();
    const { container } = render(h(WhyNotChatGPT));
    expect(statedCounts(container.textContent ?? "")).toEqual([String(cells)]);
  });

  it.each(LOCALE_FILES)("%s: the grid's title and the stats row print the same count, the one the grid draws", async (file) => {
    const cells = gridCells();
    await inLanguage(file);
    const label = String((readLocale(file) as { hero: { stats: { checksPerScan: string } } }).hero.stats.checksPerScan);
    const how = render(h(HowItWorks));
    const title = how.container.querySelector("h2")?.textContent ?? "";
    expect(title.match(/\d+/g), `${file} title "${title}"`).toEqual([String(cells)]);
    expect(how.container.querySelectorAll(".grid-cols-3 > div").length).toBe(cells);
    how.unmount();
    const stats = render(h(HeroStatsBar));
    expect(statOver(stats.container, label), `${file} stats row`).toBe(String(cells));
  });
});

describe("the other pages that state the count", () => {
  it("an ATS vendor guide states the count the scanner page states", () => {
    const cells = gridCells();
    const { container } = renderAt("/ats/workday", "/ats/:vendor", <AtsVendorGuide />);
    const counts = statedCounts(container.textContent ?? "");
    expect(counts.length).toBeGreaterThanOrEqual(1);
    expect(new Set(counts)).toEqual(new Set([String(cells)]));
  });

  it("the guide that names the check, and its link to the scanner, state the same count", () => {
    const cells = gridCells();
    const { container } = renderAt("/guides/why-resumes-get-rejected", "/guides/:slug", <GuideArticle />);
    const counts = statedCounts(container.textContent ?? "");
    expect(counts.length).toBeGreaterThanOrEqual(2);
    expect(new Set(counts)).toEqual(new Set([String(cells)]));
  });

  it("no guide the bake reads states another count of checks", () => {
    const cells = gridCells();
    const counts = statedCounts(JSON.stringify(Object.values(GUIDES)));
    expect(counts.length).toBeGreaterThanOrEqual(2);
    expect(new Set(counts)).toEqual(new Set([String(cells)]));
  });
});
