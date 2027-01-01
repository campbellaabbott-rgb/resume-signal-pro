/**
 * THE ENTRY-LEVEL LEADERBOARD'S HEADING SAYS HOW IT IS RANKED (S13-090), AND
 * PROMISES NO ONE THEIR CHANCES (FACTS-06).
 *
 * get_entry_level_companies ranks by the SHARE of a board's roles that are
 * early-career, so 63-of-63 boards sit above CHS at 1,222 of 1,394. The H2
 * once read "Hiring the most entry-level right now", a claim about counts.
 * S13-090 gave it the bake's words about where a beginner's odds were best,
 * and the owner's decision of 2026-11-19 (the homepage promises we never tell
 * people their chances) reversed that: the heading names the share it is
 * ranked on, in all nine languages and in the page's English fallback, and
 * no locale tells a reader where their chance is best.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { LOCALE_FILES, readMainLocale } from "./helpers/locale-strings";

const LEADERS = [
  { company: "Cngholdingsinc", company_token: "cng", entry_roles: 63, open_roles: 63 },
  { company: "CHS", company_token: "chs", entry_roles: 1222, open_roles: 1394 },
];
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: async (fn: string) =>
      fn === "get_stats_cache"
        ? { data: { entry_stats: { total_entry: 5000, companies_with_entry: 300, remote_entry: 200, total_open: 90000, by_category: {} }, entry_companies: LEADERS, computed_at: "2026-10-18T00:00:00Z", stale_parts: [] } }
        : { data: null },
  },
}));

import EntryLevelIndex from "@/pages/EntryLevelIndex";
afterEach(cleanup);

const HEADING = "Boards with the largest early-career share right now";

/** How each language says "the best chance" / "the most chances" for a beginner.
 *  "Second-chance" (and "fair-chance") is the name of a kind of hiring, not anyone's
 *  odds: the footer links the /jobs/second-chance hub on every page. */
const ODDS: Record<string, RegExp> = {
  "en.json": /\bbest chance|(?<!second-|fair-)\bchance\b/i,
  "en-GB.json": /\bbest chance|(?<!second-|fair-)\bchance\b/i,
  "de.json": /\bChancen?\b/i,
  "es.json": /posibilidad/i,
  "fr.json": /\bchances?\b/i,
  "hi.json": /मौका|संभावना/,
  "nl.json": /\bkans(en)?\b/i,
  "pt.json": /\bchances?\b/i,
  "tl.json": /tsansa|pagkakataon/i,
};

const SOURCE = readFileSync(resolve(__dirname, "../pages/EntryLevelIndex.tsx"), "utf8")
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, " ")
  .replace(/\/\*[\s\S]*?\*\//g, " ")
  .replace(/^\s*\/\/[^\n]*/gm, " ");

describe("the Entry-Level Index leaderboard", () => {
  it("is headed by the share it is ranked on, not by a beginner's odds or by 'hiring the most'", async () => {
    render(<HelmetProvider><MemoryRouter><EntryLevelIndex /></MemoryRouter></HelmetProvider>);
    const h2 = await screen.findByRole("heading", { level: 2, name: /largest early-career share/ });
    expect(h2.textContent).toContain(HEADING);
    expect(document.body.textContent).not.toMatch(ODDS["en.json"]);
    expect(document.body.textContent).not.toMatch(/Hiring the most entry-level/);
    expect(document.body.textContent).not.toMatch(/verified entry-level openings|verified roles/);
  });

  it("the page's own English fallback says the same", () => {
    expect(SOURCE).toContain(`t("entryLevelIndex.leadersHeading", "${HEADING}")`);
    expect(SOURCE).not.toMatch(ODDS["en.json"]);
  });

  it("every language's word for a chance is listed, so no locale goes unchecked", () => {
    expect(Object.keys(ODDS).sort()).toEqual([...LOCALE_FILES].sort());
  });

  it.each(LOCALE_FILES)("%s carries the heading and tells no beginner their chances", (file) => {
    const eli = readMainLocale(file).entryLevelIndex as Record<string, string> | undefined;
    expect(typeof eli?.leadersHeading).toBe("string");
    expect(typeof eli?.totalCaption).toBe("string");
    expect(eli!.leadersHeading, `${file} entryLevelIndex.leadersHeading`).not.toMatch(ODDS[file]);
    if (file === "en.json" || file === "en-GB.json") expect(eli!.leadersHeading).toBe(HEADING);
  });

  it("teeth: the heading S13-090 wrote fails in every language it was written in", () => {
    const before: Record<string, string> = {
      "en.json": "Where a beginner has the best chance right now — ranked by share",
      "de.json": "Wo Einsteiger gerade die besten Chancen haben — nach Anteil sortiert",
      "es.json": "Dónde tiene más posibilidades un principiante ahora mismo — ordenado por proporción",
      "fr.json": "Où un débutant a le plus de chances en ce moment — classé par part",
      "hi.json": "शुरुआती लोगों के लिए अभी सबसे अच्छा मौका कहाँ है — हिस्सेदारी के क्रम में",
      "nl.json": "Waar een starter nu de beste kans heeft — gerangschikt op aandeel",
      "pt.json": "Onde um iniciante tem mais chances agora — ordenado por proporção",
      "tl.json": "Kung saan pinakamalaki ang tsansa ng baguhan ngayon — nakaayos ayon sa bahagi",
    };
    for (const [file, text] of Object.entries(before)) expect(text, file).toMatch(ODDS[file]);
    expect("Second-chance jobs", "the hiring term is not a reader's odds").not.toMatch(ODDS["en.json"]);
    expect("your chance of an interview", "a bare chance still fails").toMatch(ODDS["en.json"]);
  });
});
