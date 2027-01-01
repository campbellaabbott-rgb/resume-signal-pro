// @vitest-environment node
/**
 * A TEAMTAILOR BOARD ON ITS OWN HOST IS READ THERE (board .104: Lyzr, and the register's Opplane and Sharegain).
 *
 * Teamtailor serves an employer's feed on the employer's own domain and rewrites every link to it, so a
 * board whose tenant name nothing reveals is read at that domain: JobSource.host, which listUrl's Teamtailor
 * arm already prefers (custom-host-board.test.ts). Board .104 carries the first catalogue entries that use it.
 * Lyzr's careers.lyzr.ai answered robots and its feed on 2026-11-19 (32 listed, 5 in the window). The test
 * catalogue reader learns the field, so a guard reading the catalogue sees where a board is fetched from.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { JOB_SOURCES } from "../../supabase/functions/job-board/sources";
import { CATALOG } from "./helpers/catalog";
import { codeOf } from "./helpers/strip-comments";
import { M104 } from "./helpers/board-104-manifest";
import { M115 } from "./helpers/board-115-more";

/** .138 (free jobs search R13) appends 55 Teamtailor boards on their own or a North America host. */
const R13 = JSON.parse(readFileSync(resolve(__dirname, "fixtures/board-1230-free-jobs-search-r13.json"), "utf8")) as { appended: Array<{ key: string; host?: string }> };

const CODE = codeOf(readFileSync(resolve(__dirname, "../../supabase/functions/job-board/index.ts"), "utf8"));

/** listUrl's Teamtailor arm, as the function builds it, evaluated on a board. */
const teamtailorListUrl = (() => {
  const m = /s\.source === "teamtailor"\s*\?\s*(`https:\/\/\$\{s\.host \?\? `\$\{s\.token\}\.teamtailor\.com`\}\/jobs\.rss`)/.exec(CODE);
  if (!m) throw new Error("listUrl's Teamtailor arm moved; re-point this test");
  return new Function("s", `return ${m[1]};`) as (s: { token: string; host?: string }) => string;
})();

const HOSTED = [["teamtailor:opplane", "careers.opplane.com"], ["teamtailor:sharegain", "careers.sharegain.com"], ["teamtailor:lyzr", "careers.lyzr.ai"]];

describe("the boards on their own hosts", () => {
  it("Lyzr, Opplane and Sharegain are catalogued on Teamtailor with the host their feed is served on", () => {
    for (const [key, host] of HOSTED) {
      const s = JOB_SOURCES.find((x) => `${x.source}:${x.token}` === key);
      expect(s?.host, key).toBe(host);
    }
  });

  it("each is read at its own host, and a board without one at its Teamtailor tenant", () => {
    for (const [key, host] of HOSTED) {
      const s = JOB_SOURCES.find((x) => `${x.source}:${x.token}` === key)!;
      expect(teamtailorListUrl(s), key).toBe(`https://${host}/jobs.rss`);
    }
    const plain = JOB_SOURCES.find((x) => x.source === "teamtailor" && !x.host)!;
    expect(teamtailorListUrl(plain)).toBe(`https://${plain.token}.teamtailor.com/jobs.rss`);
  });

  it("only Teamtailor boards carry a host, each a bare hostname, and the manifest names every one", () => {
    const hosted = JOB_SOURCES.filter((s) => s.host);
    expect(hosted.map((s) => s.source).filter((v) => v !== "teamtailor")).toEqual([]);
    for (const s of hosted) expect(s.host, s.token).toMatch(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/);
    // .115 appends the first boards on Teamtailor's North America hosts (board-1221-more-jobs.json) after .104's three.
    const manifest = [...M104.appended, ...M115.appended, ...R13.appended].filter((a) => a.host).map((a) => [a.key, a.host]);
    expect(hosted.map((s) => [`${s.source}:${s.token}`, s.host])).toEqual(manifest);
  });

  it("Lyzr's feed was read at its host after its robots, both answered, and it lists postings inside the window", () => {
    const lyzr = M104.appended.find((a) => a.key === "teamtailor:lyzr")!;
    expect(new URL(lyzr.reads!.read.url).host).toBe("careers.lyzr.ai");
    expect(lyzr.reads!.robots.map((r) => [new URL(r.url).host, r.status])).toEqual([["careers.lyzr.ai", 200]]);
    expect(lyzr.reads!.robots[0].at < lyzr.reads!.read.at).toBe(true);
    expect(lyzr.reads!.read.status).toBe(200);
    expect(lyzr.reads!.inWindow).toBeGreaterThanOrEqual(3);
  });
});

describe("the test catalogue reader sees the host", () => {
  it("reads host from an object entry, as the runtime's catalogue does", () => {
    const fromReader = CATALOG.filter((e) => e.host).map((e) => [`${e.source}:${e.token}`, e.host]);
    expect(fromReader).toEqual(JOB_SOURCES.filter((s) => s.host).map((s) => [`${s.source}:${s.token}`, s.host]));
    expect(fromReader.length).toBe(75); // .104's three, .115's seventeen .na boards and .138's 55
  });
});
