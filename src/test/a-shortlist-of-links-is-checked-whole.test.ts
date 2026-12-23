// @vitest-environment node
/**
 * A SHORTLIST OF LINKS IS CHECKED WHOLE (debug round 2026-12-20).
 *
 * check_jobs_open takes 50 ids or links a call (200 with a key). An employer's
 * own apply link on Workday, Paylocity, iCIMS and most systems is looked up
 * through job-board's resolve, ten a call, and only the first ten were sent:
 * every link from the eleventh on came back as "not a job link from this
 * board", so a person was told open jobs on their shortlist were not here.
 */
import { beforeAll, expect, it, vi } from "vitest";
import { bootKeylessMcp, type KeylessMcp } from "./helpers/keyless-mcp";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

const N = 23;
const link = (i: number) => `https://recruiting.paylocity.com/Recruiting/Jobs/Details/${4691500 + i}`;
const idOf = (ref: string) => `paylocity:99e4c963-d3dd-4512-b3c9-829f9812e6bd:${ref.split("/").pop()}`;
let m: KeylessMcp;
beforeAll(async () => {
  m = await bootKeylessMcp();
  m.board = (body) => {
    // As job-board answers it: at most ten refs a call are read.
    if (body.action === "resolve") {
      const refs = (body.refs as string[]).slice(0, 10);
      return new Response(JSON.stringify({ resolved: Object.fromEntries(refs.map((r) => [r, { id: idOf(r) }])) }), { status: 200 });
    }
    if (body.action === "exists") return new Response(JSON.stringify({ open: Object.fromEntries((body.ids as string[]).map((i) => [i, true])), rowTest: "served", unknown: [] }), { status: 200 });
    return new Response(JSON.stringify({ jobs: [], total: 0, hasMore: false }), { status: 200 });
  };
});

it("every link sent is looked up and checked, not only the first ten", async () => {
  const links = Array.from({ length: N }, (_, i) => link(i));
  const r = await m.call({ ids: links }, { name: "check_jobs_open" });
  expect(r.isError).toBe(false);
  const o = JSON.parse(r.text) as { checked: number; openCount: number; open: Record<string, boolean>; unknown?: string[] };
  expect(o.unknown ?? []).toEqual([]);
  expect(o.checked).toBe(N);
  expect(Object.keys(o.open).sort()).toEqual([...links].sort());
});
