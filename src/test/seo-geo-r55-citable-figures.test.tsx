// SEO + GEO round 55: citable figures. Every headline statistic on the index
// pages has a stable id from its KEY (src/lib/citable-figures.ts), the same in
// all nine languages, and a visible link whose text is that id. This file
// holds the module, the React link and the two pages this branch carries
// (/hiring-trends, /pay-transparency); the bake and the other two pages are
// held by seo-geo-0101/r55's patches and their own test.
import { describe, expect, it, afterEach } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "react";
import { render, cleanup } from "@testing-library/react";
import i18n from "@/i18n";
import { FigureLink } from "@/components/FigureLink";
import {
  FIGURE_ID_RE, FIGURE_LINK_LABEL, INDEX_FIGURES, STUDY_FIGURES, figureId, figureIdsIn, figureLinkHtml, figureLinkLabel, studyFigureId,
} from "@/lib/citable-figures";

const ROOT = resolve(__dirname, "../..");
const LOCALES = readdirSync(resolve(ROOT, "src/i18n/locales")).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, "")).sort();

afterEach(async () => {
  cleanup();
  await i18n.changeLanguage("en");
});

describe("the figure registry", () => {
  it("every key is an id-shaped key, unique on its page", () => {
    for (const [path, keys] of Object.entries(INDEX_FIGURES)) {
      expect(new Set(keys).size, path).toBe(keys.length);
      for (const k of keys) expect(FIGURE_ID_RE.test(k), `${path} ${k}`).toBe(true);
    }
    for (const keys of Object.values(STUDY_FIGURES)) for (const k of keys) expect(FIGURE_ID_RE.test(k)).toBe(true);
    expect(INDEX_FIGURES["/ghost-job-index"]).toContain("median-age");
  });

  it("a printed label can never become an id", () => {
    for (const bad of ["Median age", "médiane", "median_age", "-median", "median--age", "", "Median-Age", "#median-age"]) {
      expect(() => figureId(bad), bad).toThrow();
    }
    expect(figureId("median-age")).toBe("median-age");
    expect(studyFigureId("study-2026-12", "listing-age", "dated")).toBe("study-2026-12-dated");
  });

  it("the link's words exist in each language the site ships, and only English says it in English", () => {
    expect(Object.keys(FIGURE_LINK_LABEL).sort()).toEqual(LOCALES);
    for (const l of LOCALES) {
      expect(FIGURE_LINK_LABEL[l].trim().length, l).toBeGreaterThan(3);
      if (!l.startsWith("en")) expect(FIGURE_LINK_LABEL[l], l).not.toBe(FIGURE_LINK_LABEL.en);
    }
    expect(figureLinkLabel("pt-BR")).toBe(FIGURE_LINK_LABEL.pt);
    expect(figureLinkLabel("en-US")).toBe(FIGURE_LINK_LABEL.en);
    expect(figureLinkLabel("ja")).toBe(FIGURE_LINK_LABEL.en);
    expect(figureLinkLabel(undefined)).toBe(FIGURE_LINK_LABEL.en);
  });

  it("the HTML link's target, marker and visible text are the id; the words are its name and title", () => {
    const h = figureLinkHtml("median-age", "de");
    const a = new DOMParser().parseFromString(h, "text/html").querySelector("a")!;
    expect(a.getAttribute("href")).toBe("#median-age");
    expect(a.getAttribute("data-figure-link")).toBe("median-age");
    expect(a.textContent).toBe("#median-age");
    expect(a.getAttribute("aria-label")).toBe(`${FIGURE_LINK_LABEL.de}: #median-age`);
    expect(a.getAttribute("title")).toBe(FIGURE_LINK_LABEL.de);
    expect(figureIdsIn('<div id="median-age" data-figure=""><p id="x"></p></div><span data-figure="" id="states-pay">')).toEqual(["median-age", "states-pay"]);
  });
});

describe("the React link is the HTML link", () => {
  const attrs = (el: Element) => Object.fromEntries(Array.from(el.attributes, (x) => [x.name, x.value]));
  it("draws the same element figureLinkHtml prints, in the reader's language", async () => {
    for (const lang of ["en", "de", "hi"]) {
      await i18n.changeLanguage(lang);
      const { container, unmount } = render(createElement(FigureLink, { id: "week-change" }));
      const a = container.querySelector("a")!;
      const want = new DOMParser().parseFromString(figureLinkHtml("week-change", lang), "text/html").querySelector("a")!;
      expect(attrs(a), lang).toEqual(attrs(want));
      expect(a.textContent).toBe(want.textContent);
      unmount();
    }
  });
  it("refuses a label for an id", () => {
    expect(() => render(createElement(FigureLink, { id: "Week change" }))).toThrow();
  });
});

describe("the pages this branch carries give each registry figure its id and link", () => {
  const FILES = { "/hiring-trends": "HiringTrends.tsx", "/pay-transparency": "PayTransparencyIndex.tsx" } as const;
  for (const [path, file] of Object.entries(FILES) as [keyof typeof FILES, string][]) {
    it(`${file}`, () => {
      const src = readFileSync(resolve(ROOT, "src/pages", file), "utf8");
      const printed = Array.from(src.matchAll(/id="([a-z0-9-]+)" data-figure=""/g), (m) => m[1]);
      expect(printed).toEqual([...INDEX_FIGURES[path]]);
      for (const id of INDEX_FIGURES[path]) expect(src, id).toContain(`<FigureLink id="${id}" />`);
    });
  }
  it("the pay page prints the work-mode figure its baked page prints, in the same words", () => {
    const src = readFileSync(resolve(ROOT, "src/pages/PayTransparencyIndex.tsx"), "utf8");
    const bake = readFileSync(resolve(ROOT, "scripts/prerender-seo.mjs"), "utf8");
    const words = "state a definitive work mode — remote, hybrid or on-site — and a posting that states nothing carries no tag rather than a guess";
    expect(src).toContain(words);
    expect(bake).toContain(words);
  });
});
