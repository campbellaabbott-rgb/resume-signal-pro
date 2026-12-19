// THE CLOSURE CHECK JUDGES ONLY WHAT IT CAN ASK, AND SAYS WHAT IT COULD NOT
// (2026-12-19). Every run from 2026-12-02 went unjudged: Workday's edge
// challenges the CI runner, the reader stops asking after three challenges
// (the rule: a challenge means stop, never ask differently), and Workday's
// ~260 pages, over half of the 475 live ones, were all unknown, so the 20%
// ceiling could never be met. Now a vendor that challenged is left out for
// COOL_DOWN_DAYS, then probed with PROBE_PAGES pages, and every record and
// verdict states how many served pages were not measurable from CI.
//
// Also pinned here: the STOP switch is read as off when no live page carries
// markup and the switch withholds it (the 2026-12-15 bake wrote "name" on one
// D7 page, which carries no markup either way), and iCIMS gets a request
// ceiling past its CloudFront edge's 10 s origin timeout.
import { describe, expect, it } from "vitest";
import {
  CLOSURE_READ_TIMEOUT_MS, COOL_DOWN_DAYS, PROBE_PAGES, closureRecord, lastChallengedByVendor, markupOffInLedger,
  notMeasurablePhrase, runClosureCheck, splitForCoolDown, vendorCoolDowns,
} from "../../scripts/posting-closure-check.mjs";
import { EMPLOYER_READ_TIMEOUT_MS, idFromPostingPath } from "../../scripts/employer-reads.mjs";

const challengedRecord = (date: string) => ({
  date, checked: 10, open: 1, closed: 0, unknown: 9, closedShare: 0, unknownShare: 0.9, wilson95: [0, 0],
  byVendor: { workday: { open: 1, closed: 0, unknown: 9, why: { challenge: 3, "vendor challenged": 6 } }, greenhouse: { open: 5, closed: 0, unknown: 0 } },
  unknownBoards: {}, closedPaths: [],
});

describe("the cool-down, from the history", () => {
  it("leaves a vendor out for seven days after its last challenge, then probes it", () => {
    const h = [challengedRecord("2026-12-19")];
    expect(COOL_DOWN_DAYS).toBe(7);
    expect(vendorCoolDowns(h, "2026-12-20")).toEqual({ workday: { mode: "out", since: "2026-12-19", until: "2026-12-26" } });
    expect(vendorCoolDowns(h, "2026-12-25").workday.mode).toBe("out");
    expect(vendorCoolDowns(h, "2026-12-26")).toEqual({ workday: { mode: "probe", since: "2026-12-19", until: "2026-12-26" } });
  });
  it("a clean probe brings the vendor back; a challenged one keeps it probing, and a new challenge restarts the week", () => {
    const h = [challengedRecord("2026-12-19"), { date: "2026-12-26", byVendor: {}, lastChallenged: { workday: "2026-12-19" }, probed: { workday: "clean" } }];
    expect(vendorCoolDowns(h, "2026-12-27")).toEqual({});
    const bad = [challengedRecord("2026-12-19"), { date: "2026-12-26", byVendor: {}, lastChallenged: { workday: "2026-12-19" }, probed: { workday: "unread" } }];
    expect(vendorCoolDowns(bad, "2026-12-27").workday.mode).toBe("probe");
    const again = [challengedRecord("2026-12-19"), challengedRecord("2026-12-26")];
    expect(vendorCoolDowns(again, "2026-12-27")).toEqual({ workday: { mode: "out", since: "2026-12-26", until: "2027-01-02" } });
  });
  it("the challenge date rides forward on records that never asked the vendor, and today's own record does not count", () => {
    const h = [{ date: "2026-12-21", byVendor: {}, lastChallenged: { workday: "2026-12-19" } }];
    expect(lastChallengedByVendor(h)).toEqual({ workday: "2026-12-19" });
    expect(vendorCoolDowns([challengedRecord("2026-12-19")], "2026-12-19")).toEqual({});
  });
});

describe("the split", () => {
  const rows = [
    ...["a", "a", "b", "c", "d"].map((t, i) => ({ path: `/jobs/posting/workday/${t}~wd1~S/R${i}`, id: `workday:${t}~wd1~S:R${i}` })),
    { path: "/jobs/posting/greenhouse/acme/1", id: "greenhouse:acme:1" },
  ];
  it("a vendor out is left out whole, everyone else is asked", () => {
    const { ask, left } = splitForCoolDown(rows, { workday: { mode: "out", since: "2026-12-19", until: "2026-12-26" } });
    expect(ask.map((r) => r.id)).toEqual(["greenhouse:acme:1"]);
    expect(left).toHaveLength(5);
  });
  it("a probe asks at most three pages, from different boards", () => {
    const { ask, left } = splitForCoolDown(rows, { workday: { mode: "probe", since: "2026-12-19", until: "2026-12-26" } });
    const probed = ask.filter((r) => r.id.startsWith("workday:"));
    expect(probed).toHaveLength(PROBE_PAGES);
    expect(new Set(probed.map((r) => r.id.split(":")[1])).size).toBe(3);
    expect(left).toHaveLength(2);
  });
});

describe("the whole check, against a site whose Workday challenged yesterday", () => {
  const SITE = "https://site.test";
  const wd = Array.from({ length: 30 }, (_, i) => `/jobs/posting/workday/acme~wd1~Ext/R${100 + i}`);
  const gh = Array.from({ length: 20 }, (_, i) => `/jobs/posting/greenhouse/acme/${1000 + i}`);
  const live = [...wd, ...gh];
  const sitemap = `<urlset>${live.map((p) => `<url><loc>${SITE}${p}</loc></url>`).join("")}</urlset>`;
  const ledger = {
    postings: Object.fromEntries(live.map((p) => {
      const key = p.split("/").pop();
      const applyUrl = p.includes("/workday/") ? `https://acme.wd1.myworkdayjobs.com/en-US/Ext/job/Town/Role_${key}` : `https://job-boards.greenhouse.io/acme/jobs/${key}`;
      return [p, { state: "live", applyUrl, markupWithheld: "switch" }];
    })),
  };
  const asked: string[] = [];
  const fetchImpl = async (url: string) => {
    const text = async () => (url.endsWith("/sitemap.xml") ? sitemap : url.endsWith("/prerender-ledger.json") ? JSON.stringify(ledger) : "{}");
    if (url.startsWith(SITE)) return { status: 200, url, text, headers: new Headers() };
    asked.push(url);
    const id = url.split("/").pop()?.split("?")[0];
    return { status: id === "1003" ? 404 : 200, url, text, headers: new Headers() };
  };
  it("asks no Workday page, judges the rest, and says what it could not measure", async () => {
    asked.length = 0;
    const out = await runClosureCheck({ site: SITE, date: "2026-12-20", history: [challengedRecord("2026-12-19")], fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(asked.some((u) => u.includes("myworkdayjobs"))).toBe(false);
    const r = out.record!;
    expect(r.served).toBe(50);
    expect(r.checked).toBe(20);
    expect(r.closed).toBe(1);
    expect(r.unknownShare).toBe(0);
    expect(r.notMeasurable).toEqual({ workday: 30 });
    expect(r.notMeasurableShare).toBe(0.6);
    expect(r.lastChallenged).toEqual({ workday: "2026-12-19" });
    expect(out.code).toBe(0);
    expect(notMeasurablePhrase(r)).toBe("Not measurable from CI: 30 of 50 served pages (60.0%): workday 30, challenged on 2026-12-19, left out until 2026-12-26. The closed and unknown shares are of the 20 pages measured.");
    expect(out.verdict.message).toContain("Not measurable from CI: 30 of 50 served pages (60.0%)");
  });
  it("after the week it probes three Workday pages and keeps the probe's outcome", async () => {
    asked.length = 0;
    const out = await runClosureCheck({ site: SITE, date: "2026-12-26", history: [challengedRecord("2026-12-19")], fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(asked.filter((u) => u.includes("myworkdayjobs"))).toHaveLength(PROBE_PAGES);
    expect(out.record!.notMeasurable).toEqual({ workday: 27 });
    expect(out.record!.probed).toEqual({ workday: "clean" });
    expect(vendorCoolDowns([challengedRecord("2026-12-19"), out.record!], "2026-12-27")).toEqual({});
  });
  it("a vendor that never challenged is read in full and nothing is said about coverage", async () => {
    asked.length = 0;
    const out = await runClosureCheck({ site: SITE, date: "2026-12-20", history: [], fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(out.record!.checked).toBe(50);
    expect(out.record!.notMeasurable).toEqual({});
    expect(notMeasurablePhrase(out.record!)).toBe("");
  });
});

describe("the stop switch, seen on pages withheld for their own reason", () => {
  const paths = ["/jobs/posting/a/1", "/jobs/posting/a/2", "/jobs/posting/a/3"];
  const ledger = (w: Array<string | undefined>) => ({ postings: Object.fromEntries(paths.map((p, i) => [p, { state: "live", ...(w[i] ? { markupWithheld: w[i] } : {}) }])) });
  it("a D7 page beside the switched-off ones is off, as the 2026-12-15 bake served (474 switch, 1 name)", () => {
    expect(markupOffInLedger(ledger(["switch", "switch", "name"]), paths)).toBe(true);
    expect(markupOffInLedger(ledger(["switch", "country", "unread"]), paths)).toBe(true);
  });
  it("one page still marked up, or no page withheld by the switch, is on", () => {
    expect(markupOffInLedger(ledger(["switch", "switch", undefined]), paths)).toBe(false);
    expect(markupOffInLedger(ledger(["name", "unread", "country"]), paths)).toBe(false);
  });
});

describe("the request ceiling", () => {
  it("is past iCIMS's 10 s edge timeout, so its 504 is read as the vendor's 5xx and not our timeout", () => {
    expect(CLOSURE_READ_TIMEOUT_MS).toBeGreaterThan(EMPLOYER_READ_TIMEOUT_MS);
    expect(CLOSURE_READ_TIMEOUT_MS).toBeGreaterThanOrEqual(15_000);
  });
  it("counts a record without coverage fields as having measured everything", () => {
    const r = closureRecord("2026-12-20", new Map([[gh0(), { vendor: "greenhouse", state: "open" }]]));
    expect(notMeasurablePhrase(r)).toBe("");
  });
});

function gh0() {
  const p = "/jobs/posting/greenhouse/acme/1";
  expect(idFromPostingPath(p)).toBe("greenhouse:acme:1");
  return p;
}
