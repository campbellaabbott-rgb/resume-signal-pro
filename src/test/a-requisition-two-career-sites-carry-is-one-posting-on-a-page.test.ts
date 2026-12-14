// @vitest-environment node
/**
 * A REQUISITION TWO CAREER SITES CARRY IS ONE POSTING ON A PAGE (result-quality round, 2026-12-08).
 *
 * Read live through the connector on 2026-12-08: "Gesundheits- und Krankenpfleger / Pflege | Freseniusglobal |
 * Bad Homburg" twice on one page, once from the tenant's linkedin site (R-01030509-1) and once from its
 * fk_careers_de site (R-01030509-2); Howden's R0020555 and R0020555-1; MEI's ADP itemID 9201280339116_418 in two
 * career centres of one client (bug L7-03). The connector asks for every posting (groupSimilar false), and that
 * path never folded anything, so the agent was handed the same job twice.
 *
 * The corpus is real: 131 live pages, 6,457 rows (fixtures/result-quality-2026-12-08.json). On it the fold takes
 * 46 rows, every one the same vendor, tenant, requisition, title and place as the row it joins. The 144 groups
 * of one employer, title and place that carry DIFFERENT requisition ids stay apart: the employer's own system
 * calls them separate openings (Terex's six Electrician I requisitions in Ocala, Universal Music's UMG-28237
 * and UMG-28241).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { collapseClusters, requisitionKey } from "../../supabase/functions/job-board/clusters";
import { codeOf } from "./helpers/strip-comments";

type Row = { id: string; source: string; token: string; company: string; title: string; location: string; country: string | null };
const FIXTURE = JSON.parse(readFileSync(resolve(__dirname, "fixtures/result-quality-2026-12-08.json"), "utf8")) as {
  duplicates: { folded: Array<[Row, Row]>; distinctRequisitions: Row[][] };
};
const INDEX = codeOf(readFileSync(resolve(__dirname, "../../supabase/functions/job-board/index.ts"), "utf8"));

describe("the copies the live pages carried fold into one posting", () => {
  it("every pair the corpus folds is one tenant, one requisition, one title and one place", () => {
    expect(FIXTURE.duplicates.folded.length).toBeGreaterThanOrEqual(40);
    for (const [a, b] of FIXTURE.duplicates.folded) {
      expect(requisitionKey(a), `${a.id} / ${b.id}`).not.toBeNull();
      expect(requisitionKey(a), `${a.id} / ${b.id}`).toBe(requisitionKey(b));
      const { jobs, rawConsumed } = collapseClusters([a, b], 60, false);
      expect(jobs.map((j) => j.id)).toEqual([a.id]);
      expect(rawConsumed).toBe(2);
      expect((jobs[0].siblings as Array<{ id: string }>).map((s) => s.id)).toEqual([b.id]);
    }
  });

  it("the report's own pairs: Fresenius in Bad Homburg, Howden in London, MEI's two ADP centres", () => {
    const ids = FIXTURE.duplicates.folded.map(([a, b]) => [a.id, b.id].sort().join(" "));
    expect(ids).toContain(["workday:freseniusglobal~wd3~fk_careers_de:R-01030509-2", "workday:freseniusglobal~wd3~linkedin:R-01030509-1"].sort().join(" "));
    expect(ids).toContain(["workday:hyperiongrp~wd3~broadbean_external:R0020555", "workday:hyperiongrp~wd3~Hyperion_External:R0020555-1"].sort().join(" "));
    expect(ids).toContain(["adp:70410376-3018-4e61-a9e7-d6794946516c~295453191_2068:9201280339116_418", "adp:70410376-3018-4e61-a9e7-d6794946516c:9201280339116_418"].sort().join(" "));
  });
});

describe("separate requisitions stay separate postings", () => {
  it("none of the 144 live groups with different requisition ids folds", () => {
    expect(FIXTURE.duplicates.distinctRequisitions.length).toBe(144);
    for (const group of FIXTURE.duplicates.distinctRequisitions) {
      const { jobs } = collapseClusters(group, 60, false);
      expect(jobs.length, group.map((g) => g.id).join(" ")).toBe(group.length);
    }
  });

  it("a Workday copy suffix needs three digits before it, as the ingest rule does", () => {
    const row = (id: string) => ({ id, title: "Nurse", location: "Leeds" });
    expect(requisitionKey(row("workday:t~wd1~A:R0174425-4"))).not.toBe(requisitionKey(row("workday:t~wd1~B:R0174251-11")));
    expect(requisitionKey(row("workday:t~wd1~A:26-28824"))).not.toBe(requisitionKey(row("workday:t~wd1~A:26-28")));
    expect(requisitionKey(row("workday:t~wd1~A:JR-262027-1"))).toBe(requisitionKey(row("workday:t~wd1~B:JR-262027")));
  });

  it("one requisition posted for two places is two postings", () => {
    const a = { id: "workday:t~wd1~A:R1234567-1", title: "Nurse", location: "Leeds" };
    const b = { id: "workday:t~wd1~B:R1234567-2", title: "Nurse", location: "York" };
    expect(collapseClusters([a, b], 60, false).jobs.length).toBe(2);
  });

  it("only Workday and ADP ids are read as requisitions; every other vendor keys on its own id", () => {
    expect(requisitionKey({ id: "greenhouse:acme:123", title: "x", location: "y" })).toBeNull();
    expect(requisitionKey({ id: "oracle:abcd~us2~CX_1:123", title: "x", location: "y" })).toBeNull();
  });
});

describe("the board asks the fold on every page it serves", () => {
  it("no list path serves an ungrouped page without it", () => {
    expect(INDEX).not.toMatch(/rawConsumed:\s*Math\.min\(\w+\.length,\s*limit\)/);
    expect(INDEX).not.toMatch(/groupSimilar\s*\?\s*collapseClusters\(/);
    expect((INDEX.match(/collapseClusters\(\w+, (?:limit|room), groupSimilar\)/g) ?? []).length).toBe(11);
  });

  it("a grouped page is folded exactly as before", () => {
    const rows = FIXTURE.duplicates.distinctRequisitions.flat();
    expect(collapseClusters(rows, 60, true)).toEqual(collapseClusters(rows, 60));
  });
});
