// @vitest-environment node
/**
 * STARTUP AND CORPORATE BOARDS JOIN, AND THE DEAD ONES LEAVE (job-board 2026-09-09.123;
 * src/test/fixtures/board-1230-startup-corporate.json).
 *
 * Owner, 2026-12-30: "We need to add more startup and corporate jobs". Round 1 resolved 1,303 listed employers to the
 * board their own careers page links; round 2 re-read each change once and ships it in the catalogue only:
 *  - 17 boards appended after Parkland Health, on Greenhouse, Ashby, Lever, Pinpoint and JazzHR (the two SmartRecruiters
 *    boards round 1 found are held: the vendor is AT RISK in the legal ledger);
 *  - 5 boards repointed in place onto the board the employer posts on now. Where the token stays, the old
 *    vendor:token joins RETIRED_TWIN_KEYS (the token-keyed orphan prune cannot reach it); where it changes, the old
 *    token is in no entry, so the orphan prune takes its rows;
 *  - 11 dead boards (404, or a host that redirects away) leave; no other entry carries their tokens;
 *  - 3 namesakes are relabelled to the employer they really are, with their tokens in RENAMED_TOKENS and a
 *    NAME_SYNC_VERSION bump so stored rows are renamed too.
 * The catalogue grows (44,628 -> 44,634), so the high-water never blocks the orphan prune that closes the old rows.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { JOB_SOURCES as LIVE_SOURCES } from "../../../supabase/functions/job-board/sources";
import { JOB_SOURCES as LIVE_COPY } from "../../../supabase/functions/layoff-filings/board-sources";
import { APPENDED_123, PRUNED_123, RENAMED_123, REPOINTED_123, TWINS_123, as122, twins122 } from "./as122";
import { as121 } from "./as121";
import { as123, twins123 } from "./as123";
import { as124 } from "./as124";
import { as126 } from "./as126";
import { as127 } from "./as127";
import { as128 } from "./as128";
import { ashbyGate } from "../helpers/ashby-gate";
import { EMPLOYER_ALIASES } from "../../../supabase/functions/job-board/employer-aliases";

type Fx = {
  build: string; readOn: string;
  base: { catalogSize: number; appendedAfter: string };
  catalogue: { before: number; pruned: number; appended: number; after: number };
  repointed: Array<{ from: string; to: string; name: string; twinKey: boolean; total: number; inWindow: number; evidence: string }>;
  pruned: Array<{ key: string; name: string; read: string }>;
  renamed: Array<{ key: string; from: string; to: string; evidence: string }>;
  appended: Array<{ key: string; name: string; total: number; inWindow: number | null; nameEvidence: string }>;
  notAdded: Array<{ key: string; why: string }>;
};
const FX = JSON.parse(readFileSync(resolve(__dirname, "../fixtures/board-1230-startup-corporate.json"), "utf8")) as Fx;
/** The catalogue as .123 left it: .124 (startup + corporate R3, board-1230/as123.ts) is undone first. */
const JOB_SOURCES = as123(as124(as126(as127(as128(LIVE_SOURCES)))));
const COPY = as123(as124(as126(as127(as128(LIVE_COPY)))));
const INDEX = readFileSync(resolve(__dirname, "../../../supabase/functions/job-board/index.ts"), "utf8");
const listOf = (name: string) => [...(new RegExp(`const ${name}: readonly string\\[\\] = \\[([\\s\\S]*?)\\];`).exec(INDEX)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1]);
const TWINS = new Set(twins123(listOf("RETIRED_TWIN_KEYS")));
const RENAMED = new Set(listOf("RENAMED_TOKENS"));
const key = (s: { source: string; token: string }) => `${s.source}:${s.token}`;
const BY_KEY = new Map(JOB_SOURCES.map((s) => [key(s), s]));
const tokenCarried = (tk: string) => JOB_SOURCES.some((s) => s.token === tk);

describe(".123 is .122 with the fixture's changes and nothing else", () => {
  it("undone, it is exactly .122, and .121 under that", () => {
    const at122 = as122(JOB_SOURCES);
    expect(at122.length).toBe(FX.base.catalogSize);
    expect(key(at122.at(-1)!)).toBe(FX.base.appendedAfter);
    expect(as121(at122).length).toBe(FX.base.catalogSize - 1);
  });

  it("the sizes add up, the catalogue grows, and no key is carried twice", () => {
    expect(FX.build).toBe("2026-09-09.123");
    // .124 (startup + corporate R3) builds on this one.
    expect(/const BUILD_VERSION = "([^"]+)"/.exec(INDEX)?.[1]! >= FX.build).toBe(true);
    expect(JOB_SOURCES.length).toBe(FX.catalogue.after);
    expect(FX.catalogue.before - FX.catalogue.pruned + FX.catalogue.appended).toBe(FX.catalogue.after);
    expect(FX.pruned.length).toBe(FX.catalogue.pruned);
    expect(FX.appended.length).toBe(FX.catalogue.appended);
    // The orphan prune runs only when the bundle's catalogue is at or over the stored high-water (index.ts pass end).
    expect(FX.catalogue.after).toBeGreaterThan(FX.catalogue.before);
    expect(new Set(JOB_SOURCES.map(key)).size).toBe(JOB_SOURCES.length);
  });

  it("layoff-filings carries the same catalogue", () => {
    expect(COPY.map((s) => [key(s), s.name])).toEqual(JOB_SOURCES.map((s) => [key(s), s.name]));
  });
});

describe("the appends", () => {
  it("are the last boards, in the fixture's order, under the fixture's names", () => {
    expect(FX.appended.map((a) => a.key)).toEqual([...APPENDED_123]);
    expect(JOB_SOURCES.slice(-FX.appended.length).map(key)).toEqual([...APPENDED_123]);
    for (const a of FX.appended) {
      const s = BY_KEY.get(a.key)!;
      expect(s.name, a.key).toBe(a.name);
      expect(Object.keys(s).sort(), `${a.key} is a plain packed row: no host, agency or pages`).toEqual(["name", "source", "token"]);
      expect(a.total, a.key).toBeGreaterThan(0);
      if (a.inWindow !== null) expect(a.inWindow, a.key).toBeGreaterThan(0);
      expect(a.nameEvidence, a.key).toMatch(/https:\/\//);
    }
  });

  it("no SmartRecruiters board joins: the vendor is AT RISK in the legal ledger and needs counsel", () => {
    for (const a of FX.appended) expect(a.key.startsWith("smartrecruiters:"), a.key).toBe(false);
    for (const k of ["smartrecruiters:RentokilInitial1", "smartrecruiters:WynnResorts"]) {
      expect(BY_KEY.has(k), k).toBe(false);
      expect(FX.notAdded.find((n) => n.key === k)?.why, k).toMatch(/AT RISK/);
    }
  });

  it("Personio's own board is held back: its dates are a bulk re-date", () => {
    expect(BY_KEY.has("personio:personio")).toBe(false);
    expect(FX.notAdded.find((n) => n.key === "personio:personio")?.why).toMatch(/bulk re-date/);
  });

  it("the boards new to Ashby ride an open Ashby gate", () => {
    const gate = ashbyGate();
    expect(gate.why).toEqual([]);
    expect(gate.open).toBe(true);
  });
});

describe("the repoints follow their employer in place, and their old rows have a way out", () => {
  it("each sits where the old board sat, on the new vendor, and the old key is gone", () => {
    expect(FX.repointed.map((r) => r.to)).toEqual(REPOINTED_123.map(([k]) => k));
    const at122 = as122(JOB_SOURCES);
    for (const r of FX.repointed) {
      const i = JOB_SOURCES.findIndex((s) => key(s) === r.to);
      expect(i, r.to).toBeGreaterThanOrEqual(0);
      expect(JOB_SOURCES[i].name, r.to).toBe(r.name);
      expect(BY_KEY.has(r.from), r.from).toBe(false);
      expect(key(at122.find((s) => key(s) === r.from)!), `${r.from} was in .122`).toBe(r.from);
      expect(r.total, r.to).toBeGreaterThan(0);
    }
  });

  it("a kept token's old vendor is a retired twin; a changed token is carried by no entry, so the orphan prune takes it", () => {
    for (const r of FX.repointed) {
      const oldToken = r.from.slice(r.from.indexOf(":") + 1);
      const newToken = r.to.slice(r.to.indexOf(":") + 1);
      expect(r.twinKey, r.from).toBe(oldToken === newToken);
      if (r.twinKey) expect(TWINS.has(r.from), `${r.from} in RETIRED_TWIN_KEYS`).toBe(true);
      else expect(tokenCarried(oldToken), `${oldToken} is carried by no entry`).toBe(false);
    }
  });

  it("RETIRED_TWIN_KEYS ends with exactly the fixture's three, carried by no entry", () => {
    const all = [...TWINS];
    expect((FX as unknown as { retiredTwinKeysAdded: string[] }).retiredTwinKeysAdded).toEqual([...TWINS_123]);
    expect(all.slice(-TWINS_123.length)).toEqual([...TWINS_123]);
    expect(twins122(all)).toHaveLength(all.length - TWINS_123.length);
    for (const k of TWINS_123) expect(BY_KEY.has(k), k).toBe(false);
  });
});

describe("the dead boards leave", () => {
  it("each is gone and no other entry carries its token, so the orphan prune closes its rows", () => {
    expect(FX.pruned.map((p) => p.key)).toEqual(PRUNED_123.map(([, , src, tk]) => `${src}:${tk}`));
    for (const p of FX.pruned) {
      const tk = p.key.slice(p.key.indexOf(":") + 1);
      expect(BY_KEY.has(p.key), p.key).toBe(false);
      expect(tokenCarried(tk), `${tk} is carried by another entry: it would need a twin key`).toBe(false);
      expect(p.read, p.key).toMatch(/^(404|redirects to https:\/\/)/);
    }
  });

  it("no employer alias names a token that left (a search would route to a board with no rows)", () => {
    const left = [...FX.pruned.map((p) => p.key), ...FX.repointed.filter((r) => !r.twinKey).map((r) => r.from)].map((k) => k.slice(k.indexOf(":") + 1));
    const aliased = new Set(Object.values(EMPLOYER_ALIASES).flatMap((a) => a.tokens));
    for (const tk of left) expect(aliased.has(tk), `an alias still names ${tk}`).toBe(false);
  });
});

describe("the namesakes take their real employer's name", () => {
  it("in the catalogue, and the name lane renames their stored rows", () => {
    expect(FX.renamed.map((r) => [r.key, r.from, r.to])).toEqual(RENAMED_123.map((r) => [...r]));
    for (const r of FX.renamed) {
      expect(BY_KEY.get(r.key)?.name, r.key).toBe(r.to);
      expect(RENAMED.has(r.key.slice(r.key.indexOf(":") + 1)), `${r.key}'s token in RENAMED_TOKENS`).toBe(true);
    }
    expect(Number(/const NAME_SYNC_VERSION = (\d+);/.exec(INDEX)?.[1])).toBe(9);
    for (const r of FX.renamed) {
      const tk = r.key.slice(r.key.indexOf(":") + 1);
      for (const a of Object.values(EMPLOYER_ALIASES)) if (a.tokens.length === 1 && a.tokens[0] === tk) expect(a.name, `the alias of ${tk}`).toBe(r.to);
    }
  });
});
