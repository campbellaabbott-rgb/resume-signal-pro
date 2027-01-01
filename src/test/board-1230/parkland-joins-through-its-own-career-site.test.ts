// @vitest-environment node
/**
 * PARKLAND HEALTH JOINS THROUGH ITS OWN CAREER SITE (job-board 2026-09-09.122, free jobs round 4, 2026-12-30).
 *
 * Round 3 found Parkland Health (Dallas County's public hospital) serving its openings from its own host,
 * jobs.parklandcareers.com, through a keyless "Job Query API" that its robots.txt allows (Allow: /api/mcp/) and its
 * llms.txt documents. It is read there, never through the Workday tenant its Apply links lead to.
 *
 * The date hazard round 3 warned about is real. The list's datePosted is Workday's relative age made into a day, and
 * "30+ Days Ago" comes out as exactly the read day minus 30. On 2026-12-30, 108 of the 212 rows read 2026-11-30, and
 * get_job for one of them (985502) says it was created 2026-10-30. Taken at face value, those 108 rows would be
 * re-dated forward one day every day and never leave the 30-day window. So the reader treats a day 30 or more
 * before the read the way normalizeWorkday treats "30+ Days Ago": 31 days old.
 *
 * Every read here is the fixture (src/test/fixtures/appvault-parkland-2026-12-30.json, recorded by round 3 with the
 * 300-character description snippets dropped). Nothing reads the live host.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { APPVAULT_MAX_PAGES, APPVAULT_PAGE, appvaultPostedAt, fetchAppvault, normalizeAppvault, type AppvaultJob } from "../../../supabase/functions/job-board/vendors/appvault";
import { JOB_SOURCES } from "../../../supabase/functions/job-board/sources";
import { JOB_SOURCES as COPY } from "../../../supabase/functions/layoff-filings/board-sources";
import { BOARD_VENDORS } from "../../../supabase/functions/_shared/board-domains";
import { rawItemCount } from "../../../supabase/functions/job-board/vendor-canary";
import { as122 } from "./as122";
import { as123 } from "./as123";
import { as124 } from "./as124";
import { as126 } from "./as126";
import { as127 } from "./as127";
import { as128 } from "./as128";

type Page = { page: number; pageSize: number; totalCount: number; results: AppvaultJob[] };
const FX = JSON.parse(readFileSync(resolve(__dirname, "../fixtures/appvault-parkland-2026-12-30.json"), "utf8")) as {
  readAt: string; pages: Page[]; getJob: { requisitionId: string; datePosted: string; createdAt: string };
};
const READ_AT = Date.parse(FX.readAt);
const DAY = 86_400_000;
const HOST = "jobs.parklandcareers.com";
const BOARD = JOB_SOURCES.find((s) => s.source === "appvault" && s.token === HOST)!;
const ROWS = FX.pages.flatMap((p) => p.results);

/** A fetch that answers from the fixture pages and records every URL asked for. */
function fakeHost(pages: Page[], status = 200) {
  const asked: string[] = [];
  const get = async (url: string) => {
    asked.push(url);
    const u = new URL(url);
    const p = pages.find((x) => String(x.page) === u.searchParams.get("page"));
    const body = p ?? { tool: "search_jobs", results: [], totalCount: pages[0]?.totalCount ?? 0 };
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  };
  return { asked, get };
}

describe("the catalogue carries Parkland Health once, on its own host", () => {
  it("appends one board after .121's last, in both copies, on a vendor the board's filters know", () => {
    expect(BOARD).toBeDefined();
    expect(BOARD.name).toBe("Parkland Health");
    // .123 and .124 append after it (as122 and as123 undo those rounds), so it is the last board of the catalogue .122 describes.
    expect(as122(as123(as124(as126(as127(as128(JOB_SOURCES)))))).at(-1)).toEqual(BOARD);
    expect(as122(as123(as124(as126(as127(as128(JOB_SOURCES)))))).at(-2)?.token).toBe("townncountryvet");
    expect(JOB_SOURCES.filter((s) => s.source === "appvault")).toHaveLength(1);
    expect(JOB_SOURCES.filter((s) => /^parkland\b/i.test(s.name))).toHaveLength(1);
    expect(COPY.map((s) => `${s.source}:${s.token}`)).toEqual(JOB_SOURCES.map((s) => `${s.source}:${s.token}`));
    expect(BOARD_VENDORS).toContain("appvault");
    expect(BOARD.agency).toBeUndefined();
    expect(BOARD.host).toBeUndefined();
  });
});

describe("a read of the career site", () => {
  it("asks only the employer's host, 100 a page, and stops at the stated total", async () => {
    const { asked, get } = fakeHost(FX.pages);
    const r = await fetchAppvault(BOARD, get);
    expect(asked).toEqual([1, 2, 3].map((n) => `https://${HOST}/api/mcp/jobs?tool=search_jobs&pageSize=${APPVAULT_PAGE}&page=${n}`));
    expect(asked.every((u) => !/workday/i.test(u))).toBe(true);
    expect(r.feedTotal).toBe(212);
    expect(r.windowed).toBe(false);
    expect(r.raw.items).toHaveLength(212);
    expect(r.jobs).toHaveLength(212);
    expect(new Set(r.jobs.map((j) => j.id)).size).toBe(212);
  });

  it("is windowed when the page cap stops it short of the total, so nothing it missed reads as closed", async () => {
    const pages = Array.from({ length: APPVAULT_MAX_PAGES + 1 }, (_, i) => ({
      page: i + 1, pageSize: 100, totalCount: 100 * (APPVAULT_MAX_PAGES + 1),
      results: Array.from({ length: 100 }, (_, k) => ({ ...ROWS[0], requisitionId: String(i * 100 + k) })),
    }));
    const { asked, get } = fakeHost(pages);
    const r = await fetchAppvault(BOARD, get);
    expect(asked).toHaveLength(APPVAULT_MAX_PAGES);
    expect(r.windowed).toBe(true);
    expect(r.feedTotal).toBe(100 * (APPVAULT_MAX_PAGES + 1));
  });

  it("is windowed when a page comes back short of the stated total", async () => {
    const short = [{ ...FX.pages[0], totalCount: 150, results: FX.pages[0].results.slice(0, 40) }];
    const r = await fetchAppvault(BOARD, fakeHost(short).get);
    expect(r.jobs).toHaveLength(40);
    expect(r.windowed).toBe(true);
  });

  it("is windowed when the host repeats a page (it ignores page=) or a requisition repeats across pages, so the read never closes what it skipped", async () => {
    // A host that answers page 1 for every page: 100 distinct rows against a total of 212.
    const ignores = async () => new Response(JSON.stringify(FX.pages[0]), { status: 200 });
    const a = await fetchAppvault(BOARD, ignores);
    expect(a.jobs).toHaveLength(100);
    expect(a.windowed).toBe(true);
    // The list shifted: page 3 repeats a row of page 2 and one requisition is never shown. 212 rows, 211 distinct.
    const shifted = FX.pages.map((p) => (p.page === 3 ? { ...p, results: [FX.pages[1].results[0], ...p.results.slice(1)] } : p));
    const b = await fetchAppvault(BOARD, fakeHost(shifted).get);
    expect(b.raw.items).toHaveLength(212);
    expect(b.jobs).toHaveLength(211);
    expect(b.windowed).toBe(true);
  });

  it("states no total when the site states none, and an empty first page with no total is windowed, not an empty board", async () => {
    const bare = [{ page: 1, pageSize: 100, results: [] }] as unknown as Page[];
    const r = await fetchAppvault(BOARD, async () => new Response(JSON.stringify(bare[0]), { status: 200 }));
    expect(r.jobs).toEqual([]);
    expect(r.windowed).toBe(true);
    expect(r.feedTotal).toBeUndefined();
    const small = { page: 1, pageSize: 100, results: FX.pages[2].results };
    const s2 = await fetchAppvault(BOARD, async () => new Response(JSON.stringify(small), { status: 200 }));
    expect(s2.windowed).toBe(false);
    expect(s2.feedTotal).toBeUndefined();
  });

  it("hands the canary its raw rows, so rows read and none kept is drift, not an empty board", async () => {
    const r = await fetchAppvault(BOARD, fakeHost(FX.pages).get);
    expect(rawItemCount("appvault", r.raw)).toBe(212);
    const drifted = FX.pages.map((p) => ({ ...p, results: p.results.map((x) => ({ ...x, applyUrl: "/apply" })) }));
    const d = await fetchAppvault(BOARD, fakeHost(drifted).get);
    expect(d.jobs).toHaveLength(0);
    expect(rawItemCount("appvault", d.raw)).toBe(212);
  });

  it("fails the visit on an HTTP error or a body that is not the search_jobs shape, rather than reading an empty board", async () => {
    await expect(fetchAppvault(BOARD, fakeHost(FX.pages, 503).get)).rejects.toThrow(/HTTP 503/);
    const odd = async () => new Response(JSON.stringify({ tool: "search_jobs", jobs: [] }), { status: 200 });
    await expect(fetchAppvault(BOARD, odd)).rejects.toThrow(/shape unrecognized/);
  });
});

describe("each row", () => {
  const jobs = normalizeAppvault(ROWS, BOARD.name, BOARD.token, READ_AT);

  it("keeps the posting's own fields: id, title, place, department, type and the Apply link", () => {
    const j = jobs.find((x) => x.id === `appvault:${HOST}:991370`)!;
    expect(j).toMatchObject({
      source: "appvault", token: HOST, company: "Parkland Health", title: "Nurse Home Visitor - eMCAP",
      location: "Dallas, TX, USA", department: "Nursing", country: "US", employmentType: "full_time", salary: null,
    });
    expect(j.applyUrl).toMatch(/^https:\/\/wd12\.myworkdaysite\.com\/recruiting\/parklandhospital\//);
    expect(jobs.filter((x) => x.employmentType === "part_time")).toHaveLength(37);
    expect(jobs.every((x) => x.location === "Dallas, TX, USA")).toBe(true);
  });

  it("drops a row with no id, no title or no https Apply link, and a requisition it has already read", () => {
    const base = ROWS[0];
    const out = normalizeAppvault([base, base, { ...base, requisitionId: "" }, { ...base, requisitionId: "x1", title: " " },
      { ...base, requisitionId: "x2", applyUrl: "http://example.org/a" }, { ...base, requisitionId: "x3", applyUrl: "javascript:alert(1)" }], "P", HOST, READ_AT);
    expect(out.map((j) => j.id)).toEqual([`appvault:${HOST}:${base.requisitionId}`]);
  });
});

describe("a posting date the site moves forward every day is not a posting date", () => {
  const jobs = normalizeAppvault(ROWS, BOARD.name, BOARD.token, READ_AT);
  const clamp = new Date(Math.floor(READ_AT / DAY) * DAY - 30 * DAY).toISOString().slice(0, 10);

  it("the fixture shows the clamp: 108 rows on exactly the read day minus 30, one of them created a month earlier", () => {
    expect(clamp).toBe("2026-11-30");
    expect(ROWS.filter((r) => r.datePosted === clamp)).toHaveLength(108);
    expect(ROWS.every((r) => String(r.datePosted) >= clamp)).toBe(true);
    expect(FX.getJob.datePosted.slice(0, 10)).toBe(clamp);
    expect(Date.parse(FX.getJob.createdAt)).toBeLessThan(Date.parse(FX.getJob.datePosted) - 29 * DAY);
  });

  it("reads those 108 as 31 days old, outside the 30-day window, and every other row on its own day", () => {
    const age = (iso: string | null) => (READ_AT - Date.parse(iso!)) / DAY;
    const old = jobs.filter((j) => age(j.postedAt) > 30);
    expect(old).toHaveLength(108);
    for (const j of old) expect(Math.round(age(j.postedAt))).toBe(31);
    const fresh = jobs.filter((j) => age(j.postedAt) <= 30);
    expect(fresh).toHaveLength(104);
    for (const j of fresh) {
      const row = ROWS.find((r) => `appvault:${HOST}:${r.requisitionId}` === j.id)!;
      expect(j.postedAt).toBe(`${row.datePosted}T00:00:00.000Z`);
    }
  });

  it("a read a day later brings nothing back into the window: a clamped row stays out, a dated row keeps its day or ages out", () => {
    // The next day the site says 2026-12-01 for every "30+ Days Ago" row; the three rows really posted 2026-12-01
    // are then 30 days old, which the site cannot tell apart from the clamp, so they leave the window with it.
    const next = READ_AT + DAY;
    const later = ROWS.map((r) => (r.datePosted === clamp ? { ...r, datePosted: "2026-12-01" } : r));
    const first = new Map(jobs.map((j) => [j.id, j.postedAt]));
    const outside = (iso: string | null, at: number) => (at - Date.parse(iso!)) / DAY > 30;
    let kept = 0;
    for (const j of normalizeAppvault(later, BOARD.name, BOARD.token, next)) {
      if (outside(first.get(j.id)!, READ_AT)) expect(outside(j.postedAt, next), j.id).toBe(true);
      else if (j.postedAt === first.get(j.id)) kept++;
      else expect(outside(j.postedAt, next), j.id).toBe(true);
    }
    expect(kept).toBe(104 - 3);
  });

  it("states no date for a day after the read or one it cannot parse", () => {
    expect(appvaultPostedAt("2026-12-31", READ_AT)).toBeNull();
    expect(appvaultPostedAt("soon", READ_AT)).toBeNull();
    expect(appvaultPostedAt(undefined, READ_AT)).toBeNull();
    expect(appvaultPostedAt("2026-12-30", READ_AT)).toBe("2026-12-30T00:00:00.000Z");
    expect(appvaultPostedAt("2026-12-01", READ_AT)).toBe("2026-12-01T00:00:00.000Z");
    expect(appvaultPostedAt("2026-11-30", READ_AT)).toBe(new Date(READ_AT - 31 * DAY).toISOString());
    expect(appvaultPostedAt("2026-10-01", READ_AT)).toBe(new Date(READ_AT - 31 * DAY).toISOString());
  });
});
