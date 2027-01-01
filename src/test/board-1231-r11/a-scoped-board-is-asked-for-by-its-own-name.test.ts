// @vitest-environment node
/**
 * A BOARD CATALOGUED UNDER A SOURCE-SCOPED KEY IS ASKED FOR BY ITS OWN NAME, OUTSIDE JOB-BOARD TOO (free jobs search
 * R11: round 7's review M1 and L1; public-api 2026-12-31.1, agent-mcp 2026-12-31.3).
 *
 * Board .128 gave a board whose name another entry carries the token `${board}-${source}` and asked its vendor for
 * `board` everywhere inside job-board. Two readers outside job-board kept the token:
 *  - M1, _shared/application-form.ts (public-api /v1 and agent-mcp apply_myself): it asked Greenhouse for
 *    boards/forvismazars-greenhouse and BambooHR for applied-bamboohr.bamboohr.com, so those boards' forms read "absent";
 *  - L1, agent-mcp job-link.ts: a pasted jobs.ashbyhq.com/apollo/<uuid> became ashby:apollo:<uuid>, an id the board does
 *    not hold (Apollo.io is ashby:apollo-ashby; ashby "apollo" names nothing carried).
 * Both now read _shared/vendor-boards.ts, which must be sources.ts's `board` rows, row for row.
 */
import { describe, expect, it } from "vitest";
import { JOB_SOURCES } from "../../../supabase/functions/job-board/sources";
import { SCOPED_BOARDS, scopedTokenFor, vendorBoardOf } from "../../../supabase/functions/_shared/vendor-boards";
import { readApplicationForm } from "../../../supabase/functions/_shared/application-form";
import { parseJobId } from "../../../supabase/functions/agent-mcp/job-link";

const scopedRows = JOB_SOURCES.filter((s) => (s as { board?: string }).board !== undefined) as Array<{ source: string; token: string; board: string }>;

describe("vendor-boards.ts is the catalogue's board rows", () => {
  it("row for row, both ways", () => {
    expect(scopedRows.length).toBeGreaterThan(10);
    expect(Object.fromEntries(scopedRows.map((s) => [`${s.source}:${s.token}`, s.board]))).toEqual(SCOPED_BOARDS);
  });

  it("no scoped board's name, case folded, is also a token its own source carries (a link names one board only)", () => {
    for (const s of scopedRows) {
      const same = JOB_SOURCES.filter((r) => r.source === s.source && r.token.toLowerCase() === s.board.toLowerCase());
      expect(same, `${s.source}:${s.board}`).toEqual([]);
      expect(scopedTokenFor(s.source, s.board)).toBe(s.token);
      expect(scopedTokenFor(s.source, s.board.toUpperCase())).toBe(s.token);
      expect(vendorBoardOf(s.source, s.token)).toBe(s.board);
    }
  });

  it("every other board is asked for by its token, and no other source's name maps", () => {
    expect(vendorBoardOf("greenhouse", "forvismazars")).toBe("forvismazars");
    expect(vendorBoardOf("ashby", "learn-ashby")).toBe("learn-ashby");
    expect(scopedTokenFor("pinpoint", "apollo")).toBeNull();
    expect(scopedTokenFor("greenhouse", "weave")).toBeNull();
  });
});

type Call = string;
const recorder = (answer: (url: string) => Response) => {
  const calls: Call[] = [];
  const f = (async (input: RequestInfo | URL) => { const u = String(input); calls.push(u); return answer(u); }) as typeof fetch;
  return { f, calls };
};

describe("M1: the shared form reader asks the vendor for the board's own name", () => {
  it("Greenhouse: boards/forvismazars, never boards/forvismazars-greenhouse; the form reads", async () => {
    const { f, calls } = recorder(() => new Response(JSON.stringify({ questions: [{ label: "Why us?", required: true, fields: [{ type: "textarea" }] }] }), { status: 200 }));
    const read = await readApplicationForm(
      { id: "greenhouse:forvismazars-greenhouse:4567", source: "greenhouse", token: "forvismazars-greenhouse", applyUrl: "https://job-boards.greenhouse.io/forvismazars/jobs/4567" },
      { fetch: f },
    );
    expect(calls).toEqual(["https://boards-api.greenhouse.io/v1/boards/forvismazars/jobs/4567?questions=true"]);
    expect(read.kind).toBe("read");
  });

  it("BambooHR: applied.bamboohr.com, never applied-bamboohr.bamboohr.com", async () => {
    const { f, calls } = recorder(() => new Response("{}", { status: 404 }));
    await readApplicationForm({ id: "bamboohr:applied-bamboohr:91", source: "bamboohr", token: "applied-bamboohr", applyUrl: "https://applied.bamboohr.com/careers/91" }, { fetch: f });
    expect(calls).toEqual(["https://applied.bamboohr.com/careers/91/detail"]);
  });

  it("a carried board is asked for exactly as before", async () => {
    const { f, calls } = recorder(() => new Response("{}", { status: 404 }));
    await readApplicationForm({ id: "greenhouse:acme:1", source: "greenhouse", token: "acme", applyUrl: null }, { fetch: f });
    await readApplicationForm({ id: "bamboohr:acme:2", source: "bamboohr", token: "acme", applyUrl: null }, { fetch: f });
    await readApplicationForm({ id: "lever:acme:0a1b2c3d-0000-4000-8000-000000000001", source: "lever", token: "acme", applyUrl: null }, { fetch: f });
    expect(calls).toEqual([
      "https://boards-api.greenhouse.io/v1/boards/acme/jobs/1?questions=true",
      "https://acme.bamboohr.com/careers/2/detail",
      "https://jobs.lever.co/acme/0a1b2c3d-0000-4000-8000-000000000001/apply",
    ]);
  });
});

describe("L1: a pasted employer link to a scoped board names the scoped id", () => {
  it("Ashby and Greenhouse links", () => {
    expect(parseJobId("https://jobs.ashbyhq.com/apollo/0a1b2c3d-0000-4000-8000-000000000001")).toBe("ashby:apollo-ashby:0a1b2c3d-0000-4000-8000-000000000001");
    expect(parseJobId("https://jobs.ashbyhq.com/REGENT/0a1b2c3d-0000-4000-8000-000000000002/application")).toBe("ashby:REGENT-ashby:0a1b2c3d-0000-4000-8000-000000000002");
    expect(parseJobId("https://job-boards.greenhouse.io/greenpeace/jobs/7001")).toBe("greenhouse:greenpeace-greenhouse:7001");
    expect(parseJobId("https://boards.greenhouse.io/embed/job_app?for=forvismazars&token=7002")).toBe("greenhouse:forvismazars-greenhouse:7002");
  });

  it("every other link is read as before", () => {
    expect(parseJobId("https://jobs.ashbyhq.com/acme/0a1b2c3d-0000-4000-8000-000000000003")).toBe("ashby:acme:0a1b2c3d-0000-4000-8000-000000000003");
    expect(parseJobId("https://job-boards.eu.greenhouse.io/acme/jobs/9")).toBe("greenhouse:eu~acme:9");
    expect(parseJobId("https://jobs.lever.co/acme/0a1b2c3d-0000-4000-8000-000000000004")).toBe("lever:acme:0a1b2c3d-0000-4000-8000-000000000004");
    // The board's own posting page keeps the id it names, scoped or not.
    expect(parseJobId("https://resumebooster.work/jobs/posting/ashby/apollo-ashby/0a1b2c3d-0000-4000-8000-000000000001")).toBe("ashby:apollo-ashby:0a1b2c3d-0000-4000-8000-000000000001");
  });
});
