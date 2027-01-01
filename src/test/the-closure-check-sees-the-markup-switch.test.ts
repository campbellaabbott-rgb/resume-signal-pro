// THE DAILY CHECK SEES THE STOP SWITCH (2026-11-29). The owner's STOP rule
// fired on 2026-11-28 and 2026-11-29 (9.7% and 9.9% closed), and the remedy
// is JOB_POSTING_MARKUP = false, published. Before this, the daily check could
// not see the remedy: it read neither the switch nor the ledger's
// markupWithheld, so it would have kept failing red and commenting on the
// alarm issue every day after the publish too. Now a ledger whose every live
// posting says markupWithheld "switch" makes the record's markup "off", and a
// firing becomes exit 5, "markup off; measuring for re-enable", which the
// workflow passes with a notice. The rule stays armed everywhere else: one
// page still marked up, or no page withheld by the switch, is markup "on"
// (a D7 or unread page carries no markup either way, 2026-12-19).
import { describe, expect, it } from "vitest";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { parseDocument } from "yaml";
import { closureRecord, markupOffInLedger, runClosureCheck, stopRuleVerdict, withMarkupState } from "../../scripts/posting-closure-check.mjs";

const rec = (date: string, closed: number, definite: number, markup?: "on" | "off") => {
  const answers = new Map<string, { vendor: string; state: string }>();
  for (let i = 0; i < definite; i++) answers.set(`/jobs/posting/workday/t~wd1~S/R${date}${i}`, { vendor: "workday", state: i < closed ? "closed" : "open" });
  const r = closureRecord(date, answers);
  return markup ? { ...r, markup } : r;
};

describe("whether the switch is off is read from the live ledger, page by page", () => {
  const paths = ["/jobs/posting/a/1", "/jobs/posting/a/2"];
  const ledger = (w: Array<string | undefined>) => ({ postings: Object.fromEntries(paths.map((p, i) => [p, { state: "live", ...(w[i] ? { markupWithheld: w[i] } : {}) }])) });
  it("is off only when no live page carries markup and the switch withholds it", () => {
    expect(markupOffInLedger(ledger(["switch", "switch"]), paths)).toBe(true);
    expect(markupOffInLedger(ledger(["switch", undefined]), paths)).toBe(false);
    // A page withheld for its own reason carries no markup either way (2026-12-19).
    expect(markupOffInLedger(ledger(["switch", "unread"]), paths)).toBe(true);
    expect(markupOffInLedger(ledger(["unread", "name"]), paths)).toBe(false);
  });
  it("is on when there is nothing to read", () => {
    expect(markupOffInLedger(ledger(["switch", "switch"]), [])).toBe(false);
    expect(markupOffInLedger(null, paths)).toBe(false);
  });
});

describe("the verdict with the switch seen", () => {
  const history = (markup?: "on" | "off") => [rec("2026-11-28", 47, 483), rec("2026-11-29", 48, 483, markup)];
  it("a firing with the markup off is exit 5, measuring for re-enable, and names the owner's decision", () => {
    const h = history("off");
    const v = withMarkupState(stopRuleVerdict(h, "2026-11-29"), h[1]);
    expect(v.code).toBe(5);
    expect(v.fired).toBe(false);
    expect(v.message).toMatch(/^MARKUP OFF; MEASURING FOR RE-ENABLE/);
    expect(v.message).toMatch(/9\.9% closed on 2026-11-29 and 9\.7% on 2026-11-28/);
    expect(v.message).toMatch(/owner's decision/);
    expect(v.message).not.toMatch(/Set JOB_POSTING_MARKUP to false/);
  });
  it("a firing with the markup on, or unrecorded, still fires", () => {
    for (const m of ["on", undefined] as const) {
      const h = history(m);
      expect(withMarkupState(stopRuleVerdict(h, "2026-11-29"), h[1]).code).toBe(3);
    }
  });
  it("a run under the line keeps 0 and says the markup is off; an unjudged run keeps 4", () => {
    const under = [rec("2026-11-28", 47, 483), rec("2026-11-29", 10, 483, "off")];
    const v = withMarkupState(stopRuleVerdict(under, "2026-11-29"), under[1]);
    expect(v.code).toBe(0);
    expect(v.message).toMatch(/markup is off on every live posting page/);
    const unjudged = { ...closureRecord("2026-11-29", new Map([["/jobs/posting/a/1", { vendor: "adp", state: "unknown" }]])), markup: "off" };
    expect(withMarkupState(stopRuleVerdict([unjudged], "2026-11-29"), unjudged).code).toBe(4);
  });
});

describe("the whole check, against a site whose ledger says switch", () => {
  const SITE = "https://site.test";
  const live = Array.from({ length: 20 }, (_, i) => `/jobs/posting/greenhouse/acme/${1000 + i}`);
  const sitemap = `<urlset>${live.map((p) => `<url><loc>${SITE}${p}</loc></url>`).join("")}</urlset>`;
  const site = (withheld: (i: number) => string | undefined) => {
    const ledger = { postings: Object.fromEntries(live.map((p, i) => [p, { state: "live", applyUrl: `https://job-boards.greenhouse.io/acme/jobs/${p.split("/").pop()}`, ...(withheld(i) ? { markupWithheld: withheld(i) } : {}) }])) };
    return async (url: string) => {
      const text = async () => (url.endsWith("/sitemap.xml") ? sitemap : url.endsWith("/prerender-ledger.json") ? JSON.stringify(ledger) : "{}");
      if (url.startsWith(SITE)) return { status: 200, url, text };
      const id = url.split("/").pop();
      return { status: id === "1003" || id === "1007" ? 404 : 200, url, text };
    };
  };
  it("measures as before, records markup off, and answers 5 on the second day over the line", async () => {
    const f = site(() => "switch") as unknown as typeof fetch;
    const day1 = await runClosureCheck({ site: SITE, date: "2026-11-28", history: [], fetchImpl: f });
    expect(day1.record).toMatchObject({ checked: 20, closed: 2, closedShare: 0.1, markup: "off" });
    expect(day1.code).toBe(0);
    const day2 = await runClosureCheck({ site: SITE, date: "2026-11-29", history: day1.history, fetchImpl: f });
    expect(day2.code).toBe(5);
    expect(day2.history.at(-1)).toMatchObject({ date: "2026-11-29", markup: "off" });
  });
  it("one page still marked up keeps the rule armed: 3", async () => {
    const f = site((i) => (i === 0 ? undefined : "switch")) as unknown as typeof fetch;
    const day1 = await runClosureCheck({ site: SITE, date: "2026-11-28", history: [], fetchImpl: f });
    expect(day1.record).toMatchObject({ markup: "on" });
    expect((await runClosureCheck({ site: SITE, date: "2026-11-29", history: day1.history, fetchImpl: f })).code).toBe(3);
  });
});

describe("the script's exit code on a later slot the same day reads the record's markup", () => {
  const SCRIPT = resolve(__dirname, "../../scripts/posting-closure-check.mjs");
  const run = (markup?: "on" | "off") => {
    const dir = mkdtempSync(join(tmpdir(), "closure-markup-"));
    const file = join(dir, "history.json");
    writeFileSync(file, JSON.stringify([rec("2026-11-28", 47, 483), rec("2026-11-29", 48, 483, markup)]));
    // The date is already measured and judged, so the script re-reads its
    // verdict and fetches nothing.
    return spawnSync(process.execPath, [SCRIPT, "--history", file, "--date", "2026-11-29", "--site", "https://site.invalid"], { encoding: "utf8", timeout: 20_000 });
  };
  it("exits 5 with the markup off and 3 with it on", () => {
    const off = run("off");
    expect(off.status).toBe(5);
    expect(off.stdout).toMatch(/MARKUP OFF; MEASURING FOR RE-ENABLE/);
    expect(run("on").status).toBe(3);
  });
});

describe("the workflow passes exit 5 with a notice, and raises no alarm for it", () => {
  const wf = parseDocument(readFileSync(resolve(__dirname, "../../.github/workflows/posting-closure.yml"), "utf8")).toJS() as { jobs: Record<string, { steps: Array<{ id?: string; run?: string }> }> };
  const check = Object.values(wf.jobs).flatMap((j) => j.steps).find((s) => s.id === "check")!;
  it("maps 5 to an empty failed output and a notice naming the owner's decision", () => {
    const line = check.run!.split("\n").find((l) => /^\s*5\)/.test(l)) ?? "";
    expect(line).toMatch(/echo "failed=" >> "\$GITHUB_OUTPUT"/);
    expect(line).toMatch(/::notice title=Posting closure::markup off; measuring for re-enable/);
    expect(line).toMatch(/owner's decision/);
    expect(line).not.toMatch(/failed=(fired|unjudged|unreadable)/);
  });
});
