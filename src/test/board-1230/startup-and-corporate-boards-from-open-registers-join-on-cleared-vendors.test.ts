// @vitest-environment node
/**
 * STARTUP AND CORPORATE BOARDS FROM OPEN REGISTERS JOIN ON CLEARED VENDORS (job-board 2026-09-09.124;
 * src/test/fixtures/board-1230-startup-corporate-r3.json).
 *
 * Owner, 2026-12-30: "We need to add more startup and corporate jobs", and only jobs that don't need permission.
 * Round 2b resolved the YC directory, the DOL LCA disclosure and the UK sponsor register to boards the catalogue did
 * not carry; round 3 re-read each once and ships only those on Greenhouse, Ashby, Lever, JazzHR and BambooHR:
 *  - 141 boards appended after .123's last (Instinct Science), EAB last, with a note that its dates look re-published;
 *  - 1 board repointed in place (Squire Technologies, lever:getsquire -> ashby:getsquire); the token stays, so the
 *    old vendor:token joins RETIRED_TWIN_KEYS (the token-keyed orphan prune cannot reach it);
 *  - left out, each with its reason in the fixture: UKG and Breezy (AT RISK in the legal ledger), Ashby tokens with a
 *    space (the reader cannot fetch them yet), tokens another employer already carries (company pages are keyed by
 *    token), and the Weave repoint (its Greenhouse board is still live).
 * The catalogue grows (44,634 -> 44,775), so the high-water never blocks the orphan prune.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { JOB_SOURCES as LIVE_SOURCES } from "../../../supabase/functions/job-board/sources";
import { JOB_SOURCES as LIVE_COPY } from "../../../supabase/functions/layoff-filings/board-sources";
import { APPENDED_124, REPOINTED_124, TWINS_124, as123, twins123 } from "./as123";
import { as124 } from "./as124";
import { as126 } from "./as126";
import { as127 } from "./as127";
import { as128 } from "./as128";
import { as122 } from "./as122";
import { ashbyGate } from "../helpers/ashby-gate";
import { EMPLOYER_ALIASES } from "../../../supabase/functions/job-board/employer-aliases";

type Board = { key: string; name: string; total: number; inWindow: number | null; applyHosts: string[]; nameEvidence: string };
type Fx = {
  build: string; readOn: string;
  base: { catalogSize: number; appendedAfter: string };
  catalogue: { before: number; appended: number; after: number };
  requests: Record<string, number>;
  repointed: Array<{ from: string; to: string; name: string; twinKey: boolean; total: number; inWindow: number; applyHosts: string[]; evidence: string }>;
  retiredTwinKeysAdded: string[];
  appended: Board[];
  notAdded: Array<{ key: string; why: string }>;
};
const FX = JSON.parse(readFileSync(resolve(__dirname, "../fixtures/board-1230-startup-corporate-r3.json"), "utf8")) as Fx;
/** The catalogue as .124 left it: .125 (free jobs search R3, board-1230/as124.ts) is undone first. */
const JOB_SOURCES = as124(as126(as127(as128(LIVE_SOURCES))));
const COPY = as124(as126(as127(as128(LIVE_COPY))));
const INDEX = readFileSync(resolve(__dirname, "../../../supabase/functions/job-board/index.ts"), "utf8");
const listOf = (name: string) => [...(new RegExp(`const ${name}: readonly string\\[\\] = \\[([\\s\\S]*?)\\];`).exec(INDEX)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1]);
const key = (s: { source: string; token: string }) => `${s.source}:${s.token}`;
const BY_KEY = new Map(JOB_SOURCES.map((s) => [key(s), s]));
const vendorOf = (k: string) => k.slice(0, k.indexOf(":"));
const tokenOf = (k: string) => k.slice(k.indexOf(":") + 1);
const why = (k: string) => FX.notAdded.find((n) => n.key === k)?.why ?? "";
/** The vendors the legal ledger leaves clear for reading without permission (round 3's brief). */
const CLEARED = new Set(["greenhouse", "ashby", "lever", "jazzhr", "bamboohr"]);
const VENDOR_HOST: Record<string, RegExp> = { ashby: /^jobs\.ashbyhq\.com$/, lever: /^jobs\.lever\.co$/, jazzhr: /\.applytojob\.com$/, bamboohr: /\.bamboohr\.com$/ };

describe(".124 is .123 with the fixture's changes and nothing else", () => {
  it("undone, it is exactly .123, and .122 under that", () => {
    const at123 = as123(JOB_SOURCES);
    expect(at123.length).toBe(FX.base.catalogSize);
    expect(key(at123.at(-1)!)).toBe(FX.base.appendedAfter);
    expect(() => as122(at123)).not.toThrow();
    // build-version-guard's catalogue fingerprint of .123 (its PINNED.catalogHash before this round): every other row,
    // its place and every field it is read by, is exactly as .123 left it.
    const h = createHash("sha256");
    at123.forEach((e, i) => {
      const x = e as typeof e & { pages?: number; agency?: boolean; host?: string };
      h.update(JSON.stringify([i, x.name, x.source, x.token, x.pages ?? null, x.agency ?? false, ...(x.host ? [x.host] : [])]));
      h.update("\n");
    });
    expect(h.digest("hex").slice(0, 16)).toBe("42933a9370326e97");
  });

  it("the sizes add up, the catalogue grows, and no key is carried twice", () => {
    expect(FX.build).toBe("2026-09-09.124");
    // .125 (free jobs search R3) builds on this one.
    expect(/const BUILD_VERSION = "([^"]+)"/.exec(INDEX)?.[1]! >= FX.build).toBe(true);
    expect(JOB_SOURCES.length).toBe(FX.catalogue.after);
    expect(FX.catalogue.before + FX.catalogue.appended).toBe(FX.catalogue.after);
    expect(FX.appended.length).toBe(FX.catalogue.appended);
    expect(FX.catalogue.after).toBeGreaterThan(FX.catalogue.before);
    expect(new Set(JOB_SOURCES.map(key)).size).toBe(JOB_SOURCES.length);
  });

  it("layoff-filings carries the same catalogue", () => {
    expect(COPY.map((s) => [key(s), s.name])).toEqual(JOB_SOURCES.map((s) => [key(s), s.name]));
  });

  it("the re-read met no 429 and no challenge", () => {
    for (const k of Object.keys(FX.requests)) expect(k, k).not.toMatch(/ 429|challenge/);
    for (const k of Object.keys(FX.requests)) expect(k, `${k}: a host round 3 does not read`).not.toMatch(/workday|rippling|workable|smartrecruiters|pinpoint|eightfold|ultipro|breezy/);
  });
});

describe("the appends", () => {
  it("are the last boards, in the fixture's order, under the fixture's names, as plain packed rows", () => {
    expect(FX.appended.map((a) => a.key)).toEqual([...APPENDED_124]);
    expect(JOB_SOURCES.slice(-FX.appended.length).map(key)).toEqual([...APPENDED_124]);
    for (const a of FX.appended) {
      const s = BY_KEY.get(a.key)!;
      expect(s.name, a.key).toBe(a.name);
      expect(s.name.trim(), `${a.key}: no stray space`).toBe(s.name);
      expect(Object.keys(s).sort(), `${a.key} is a plain packed row: no host, agency or pages`).toEqual(["name", "source", "token"]);
      expect(a.total, `${a.key} had open roles at the re-read`).toBeGreaterThan(0);
      expect(a.nameEvidence, a.key).toMatch(/https:\/\//);
    }
  });

  it("are on cleared vendors only; a dated feed states its window, an undated list says so", () => {
    for (const a of FX.appended) {
      const v = vendorOf(a.key);
      expect(CLEARED.has(v), a.key).toBe(true);
      if (v === "jazzhr" || v === "bamboohr") expect(a.inWindow, a.key).toBeNull();
      else expect(a.inWindow, a.key).toBeGreaterThanOrEqual(0);
      expect(a.applyHosts.length, `${a.key}: the read saw where its rows apply`).toBeGreaterThan(0);
      if (VENDOR_HOST[v]) for (const h of a.applyHosts) expect(h, a.key).toMatch(VENDOR_HOST[v]);
    }
  });

  it("no UKG or Breezy board joins: both are AT RISK in the legal ledger and need counsel", () => {
    const held = FX.notAdded.filter((n) => /^(ukg|breezy):/.test(n.key));
    expect(held.length).toBe(18);
    for (const n of held) {
      expect(BY_KEY.has(n.key), n.key).toBe(false);
      expect(n.why, n.key).toMatch(/AT RISK/);
    }
  });

  it("no token another entry carries joins under a second vendor: company pages are keyed by token", () => {
    const others = new Map<string, string[]>();
    for (const s of JOB_SOURCES.slice(0, -FX.appended.length)) {
      const t = s.token.toLowerCase();
      others.set(t, [...(others.get(t) ?? []), key(s)]);
    }
    for (const a of FX.appended) expect(others.get(tokenOf(a.key).toLowerCase()), a.key).toBeUndefined();
    for (const k of ["greenhouse:forvismazars", "ashby:momentic"]) {
      expect(BY_KEY.has(k), k).toBe(false);
      expect(why(k), k).toMatch(/round 6/);
    }
  });

  it("an Ashby token with a space waits for the reader fix", () => {
    for (const a of FX.appended) expect(/\s/.test(tokenOf(a.key)), a.key).toBe(false);
    const spaced = FX.notAdded.filter((n) => n.key.startsWith("ashby:") && /\s/.test(tokenOf(n.key)));
    expect(spaced.map((n) => n.key).sort()).toEqual(["ashby:Kobalt Labs", "ashby:Protex AI", "ashby:Ricursive Intelligence", "ashby:Trexo Robotics"]);
    for (const n of spaced) expect(BY_KEY.has(n.key), n.key).toBe(false);
  });

  it("EAB joins last, and its entry carries the note that its dates look re-published (owner 2026-12-30)", () => {
    expect(FX.appended.at(-1)?.key).toBe("greenhouse:eab");
    expect(BY_KEY.get("greenhouse:eab")?.name).toBe("EAB");
    expect((FX.appended.at(-1) as Board & { datesNote?: string }).datesNote).toMatch(/29 of its 35 postings carried one first_published day/);
    expect(why("greenhouse:eab")).toBe("");
  });

  it("nothing in notAdded is carried", () => {
    for (const n of FX.notAdded) if (!n.key.startsWith("repoint ")) expect(BY_KEY.has(n.key), n.key).toBe(false);
  });

  it("Luminate joins as the music-data company its board is, not the Luminate Medical the register named", () => {
    const a = FX.appended.find((x) => x.key === "greenhouse:luminate")!;
    expect(a.name).toBe("Luminate");
    expect(a.applyHosts).toEqual(["luminatedata.com"]);
    expect(a.nameEvidence).toMatch(/NOT Luminate Medical/);
  });

  it("Forge Critical's evidence names the register employer that only embeds its board as a different one", () => {
    const a = FX.appended.find((x) => x.key === "ashby:forge")!;
    expect(a.name).toBe("Forge Critical");
    expect(a.nameEvidence).toMatch(/DIFFERENT employer/);
  });

  it("Vega Claims is not the catalogue's other Vega", () => {
    expect(BY_KEY.get("ashby:vegatech")?.name).toBe("Vega Claims");
    expect(BY_KEY.get("ashby:vega")?.name).toBe("Vega");
  });

  it("the boards new to Ashby ride an open Ashby gate", () => {
    const gate = ashbyGate();
    expect(gate.why).toEqual([]);
    expect(gate.open).toBe(true);
  });

  it("no employer alias names an appended token", () => {
    const aliased = new Set(Object.values(EMPLOYER_ALIASES).flatMap((a) => a.tokens));
    for (const a of FX.appended) expect(aliased.has(tokenOf(a.key)), a.key).toBe(false);
  });
});

describe("the repoint follows its employer in place, and its old rows have a way out", () => {
  it("sits where the old board sat, on Ashby, under the employer's name; the old key is gone", () => {
    expect(FX.repointed.map((r) => r.to)).toEqual(REPOINTED_124.map(([k]) => k));
    const at123 = as123(JOB_SOURCES);
    for (const r of FX.repointed) {
      const i = JOB_SOURCES.findIndex((s) => key(s) === r.to);
      expect(i, r.to).toBe(at123.findIndex((s) => key(s) === r.from));
      expect(JOB_SOURCES[i].name, r.to).toBe(r.name);
      expect(BY_KEY.has(r.from), r.from).toBe(false);
      expect(r.total, r.to).toBeGreaterThan(0);
      for (const h of r.applyHosts) expect(h, r.to).toMatch(/^jobs\.ashbyhq\.com$/);
    }
  });

  it("the kept token's old vendor is a retired twin, the last key of RETIRED_TWIN_KEYS", () => {
    const all = listOf("RETIRED_TWIN_KEYS");
    expect(FX.retiredTwinKeysAdded).toEqual([...TWINS_124]);
    expect(all.slice(-TWINS_124.length)).toEqual([...TWINS_124]);
    expect(twins123(all)).toHaveLength(all.length - TWINS_124.length);
    for (const r of FX.repointed) expect(r.twinKey && tokenOf(r.from) === tokenOf(r.to), r.from).toBe(true);
    for (const k of TWINS_124) expect(BY_KEY.has(k), k).toBe(false);
  });

  it("Weave is not repointed: its Greenhouse board is still live, so ashby:weave would share its token", () => {
    expect(BY_KEY.get("greenhouse:weave")?.name).toBe("Weave");
    expect(BY_KEY.has("ashby:weave")).toBe(false);
    expect(why("repoint greenhouse:weave -> ashby:weave")).toMatch(/not dead/);
  });
});
