/**
 * A JOB BOARD WIDGET'S FRAME NEVER READS OR WRITES THE STORED LANGUAGE, AND
 * ITS CRASH SCREEN OPENS THE HOMEPAGE IN A NEW TAB (review round 4 on the
 * second-chance widget, 2026-12-29).
 *
 * The frame (/embed/jobs) shares this site's storage. It called
 * i18n.changeLanguage(lang), and src/i18n/index.ts cached the language in
 * localStorage (i18nextLng) and read it first, so a partner's board with
 * data-lang="es" turned the visitor's other boards, and this site, Spanish;
 * and a language picked on this site overrode the one a board asked for.
 * In the frame the language is now the address's lang, else the browser's,
 * and nothing is stored. Held by loading src/i18n/index.ts afresh at a
 * frame's address.
 *
 * The crash screen's "Go to the homepage" loaded the whole site inside the
 * partner's frame; in a frame it now opens in a new tab.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: async () => ({ data: { total: 0, jobs: [] }, error: null }) } },
}));
vi.mock("@/lib/analytics/board", () => ({ observeBoardCall: () => undefined }));

const KEY = "i18nextLng";

async function loadI18nAt(path: string) {
  window.history.replaceState(null, "", path);
  // i18next is one shared instance whose init merges into its earlier options: a lng an earlier load set
  // would carry over and skip detection, which a page's single real load never sees.
  const { default: i18next } = await import("i18next");
  if (i18next.options) delete (i18next.options as { lng?: string }).lng;
  vi.resetModules();
  const mod = await import("@/i18n");
  return mod;
}

afterEach(async () => {
  cleanup();
  window.history.replaceState(null, "", "/");
  localStorage.removeItem(KEY);
  // Hand the site's own setup back to the files that follow (detection from storage, then the browser).
  vi.resetModules();
  const { default: i18n } = await import("@/i18n");
  await i18n.changeLanguage("en");
  localStorage.removeItem(KEY);
});

describe("the frame's language", () => {
  it("is the address's lang, and a stored language is neither read nor overwritten", async () => {
    localStorage.setItem(KEY, "de");
    const { default: i18n } = await loadI18nAt("/embed/jobs?list=scbc&lang=es");
    expect(i18n.language).toBe("es");
    expect(localStorage.getItem(KEY)).toBe("de");
    // The board's own effect changes the language: still nothing stored.
    await i18n.changeLanguage("fr");
    await i18n.changeLanguage("es");
    expect(localStorage.getItem(KEY)).toBe("de");
  });

  it("with no lang it is the browser's, never a stored one", async () => {
    localStorage.setItem(KEY, "es");
    const { default: i18n } = await loadI18nAt("/embed/jobs?list=scbc");
    // jsdom's browser language is en-US: English, not the stored Spanish.
    expect(navigator.language.toLowerCase().startsWith("en")).toBe(true);
    expect(i18n.language.startsWith("en")).toBe(true);
    expect(localStorage.getItem(KEY)).toBe("es");
  });

  it("an empty storage stays empty, and the address's case does not matter (/Embed/jobs)", async () => {
    localStorage.removeItem(KEY);
    const { default: i18n } = await loadI18nAt("/Embed/jobs?lang=ES");
    expect(i18n.language).toBe("es");
    await i18n.changeLanguage("de");
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("names only the languages the widget offers", async () => {
    const { embedFrameLanguage, isEmbedFrame } = await loadI18nAt("/embed/jobs");
    expect(isEmbedFrame()).toBe(true);
    expect(embedFrameLanguage("?lang=en-gb")).toBe("en-GB");
    expect(embedFrameLanguage("?lang=es")).toBe("es");
    for (const q of ["", "?lang=", "?lang=xx", "?lang=__proto__", "?lang=constructor"]) expect(embedFrameLanguage(q), q).toBeUndefined();
  });

  it("the site's own pages still store the language, and detect from storage first", async () => {
    const { default: i18n, isEmbedFrame } = await loadI18nAt("/jobs");
    expect(isEmbedFrame()).toBe(false);
    // (Reading it back is held by the browser check: re-initialising the shared i18next instance in one
    // test file does not re-run a fresh page's detection faithfully.)
    expect(i18n.options.detection).toMatchObject({ order: ["localStorage", "navigator"], caches: ["localStorage"] });
    await i18n.changeLanguage("es");
    expect(localStorage.getItem(KEY)).toBe("es");
  });
});

describe("the board itself, under the real language module (no mock)", () => {
  // Round 4's first cut read the language map from src/i18n/index.ts at EmbedJobs' top level and crashed
  // every frame ("EMBED_LANGS is not defined"); the map now lives in src/i18n/embed-langs.ts, which imports nothing.
  it("renders in Spanish for lang=es, with no crash screen and nothing stored", async () => {
    localStorage.setItem(KEY, "de");
    await loadI18nAt("/embed/jobs?list=scbc&lang=es");
    const { default: EmbedJobs } = await import("@/pages/EmbedJobs");
    render(<HelmetProvider><MemoryRouter initialEntries={["/embed/jobs?list=scbc&lang=es"]}><EmbedJobs /></MemoryRouter></HelmetProvider>);
    expect(await screen.findByText("Empleos en empresas miembro de la Second Chance Business Coalition", { exact: false }, { timeout: 4000 })).toBeTruthy();
    expect(screen.queryByText("Something went wrong")).toBeNull();
    expect(document.documentElement.lang).toBe("es");
    expect(localStorage.getItem(KEY)).toBe("de");
  });
});

describe("the crash screen in a frame", () => {
  it("opens the homepage in a new tab; on the site it opens in place", async () => {
    const { CrashScreen } = await import("@/components/ErrorBoundary");
    window.history.replaceState(null, "", "/embed/jobs?list=scbc");
    render(<CrashScreen error={null} />);
    let home = screen.getByText("Go to the homepage").closest("a")!;
    expect(home.getAttribute("href")).toBe("/");
    expect(home.getAttribute("target")).toBe("_blank");
    expect(home.getAttribute("rel")).toBe("noopener");
    cleanup();
    window.history.replaceState(null, "", "/jobs");
    render(<CrashScreen error={null} />);
    home = screen.getByText("Go to the homepage").closest("a")!;
    expect(home.getAttribute("target")).toBeNull();
    expect(home.getAttribute("rel")).toBeNull();
  });
});
