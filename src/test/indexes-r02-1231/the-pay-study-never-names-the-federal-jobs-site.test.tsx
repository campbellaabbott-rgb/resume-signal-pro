// THE PAY TRANSPARENCY STUDY NEVER NAMES THE FEDERAL JOBS SITE (indexes round 2).
//
// Round 1 applied the programme's rule ("never that site's name in public
// copy") to the Ghost Job Index and its listing-age study, and left
// /pay-transparency: its study printed the name as a system label (table,
// chart, finding, CSV label column) and in three strings in all nine
// languages (findingSystemCaveat, m4, l2), and the live coverage table printed
// it through systemLabel. The CSV's machine KEY column stays `usajobs`: that is
// a published schema, and the owner's question.
import { describe, it, expect, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { FEDERAL_FEED_LABEL } from "@/lib/public-source-label";
import { PAY_STUDY_EDITIONS, payStudyCsv, payStudyCsvPath, payStudyHtml, payStudySystems } from "@/lib/studies/pay-transparency-study";

const ROOT = resolve(__dirname, "../../..");
const FEDERAL = /usajobs/i;
const LOCALES = ["en", "en-GB", "de", "es", "fr", "nl", "pt", "hi", "tl"] as const;
const shard = (l: string) =>
  JSON.parse(readFileSync(resolve(ROOT, `src/i18n/shards/data-study/${l}.json`), "utf8")).dataStudy as Record<string, string>;
const visible = (h: string) => h.replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ");

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (...a: unknown[]) => rpc(...a),
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
    functions: { invoke: async () => ({ data: {} }) },
    auth: { getSession: async () => ({ data: { session: null } }) },
  },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null }) }));

import PayTransparencyIndex from "@/pages/PayTransparencyIndex";

describe("the pay study", () => {
  it("never names the site in any language's strings", () => {
    for (const l of LOCALES) {
      const S = shard(l);
      for (const k of ["findingSystemCaveat", "m4", "l2"]) {
        expect(S[k], `${l} ${k}`).toBeTruthy();
        expect(S[k], `${l} ${k}`).not.toMatch(FEDERAL);
      }
    }
  });

  it("labels the federal rows by description in the HTML, in every language, and in the CSV label column", () => {
    for (const e of PAY_STUDY_EDITIONS) {
      for (const l of LOCALES) expect(visible(payStudyHtml(e, shard(l))), `${e.edition} ${l}`).not.toMatch(FEDERAL);
      const fed = payStudySystems(e).find((r) => r.key === "usajobs");
      if (!fed) continue;
      expect(fed.label).toBe(FEDERAL_FEED_LABEL);
      const row = payStudyCsv(e).split("\n").find((x) => x.includes(",hiring_system,usajobs,"))!;
      // key column unchanged (owner question), label column described
      expect(row.split(",")[3]).toBe("usajobs");
      expect(row.split(",")[4]).toBe(FEDERAL_FEED_LABEL);
      expect(readFileSync(resolve(ROOT, "public", payStudyCsvPath(e).slice(1)), "utf8")).toBe(payStudyCsv(e));
    }
  });
});

describe("/pay-transparency's live coverage table", () => {
  it("prints the federal feed by description", async () => {
    rpc.mockImplementation((fn: string) => Promise.resolve({
      data: fn === "get_transparency_cache"
        ? {
            computed_at: "2026-12-31T23:00:00Z", stale_parts: [],
            coverage: {
              overall: { total: 100, pay_pct: 50, mode_n: 40, mode_pct: 40 },
              by_source: [
                { source: "workday", total: 90, pay_pct: 50, mode_pct: 40 },
                { source: "usajobs", total: 10, pay_pct: 100, mode_pct: 100 },
              ],
            },
          }
        : null,
    }));
    const { container } = render(<HelmetProvider><MemoryRouter><PayTransparencyIndex /></MemoryRouter></HelmetProvider>);
    await waitFor(() => expect(container.textContent).toContain(FEDERAL_FEED_LABEL), { timeout: 4000 });
    const table = [...container.querySelectorAll("table")].find((t) => t.textContent?.includes("State work mode"))!;
    expect(table.textContent).not.toMatch(FEDERAL);
  }, 10_000);
});
