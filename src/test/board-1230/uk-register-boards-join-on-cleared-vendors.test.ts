// @vitest-environment node
/**
 * UK-REGISTER BOARDS JOIN ON CLEARED VENDORS (job-board 2026-09-09.125; src/test/fixtures/board-1230-free-jobs-search-r3.json).
 *
 * Owner, 2026-12-30: add every board readable without permission, "I want jobs added assume you have space". Free jobs
 * search round 2 worked the rest of the UK register of licensed sponsors to 48 uncarried boards on Greenhouse, Ashby,
 * Lever, JazzHR and BambooHR; round 3 re-read each once live and ships all 48:
 *  - appended after .124's last (EAB), Metric Search last with the agency label (a recruitment agency);
 *  - Virgin Active and Nesta live on Greenhouse's EU host, so they are carried as eu~ boards like the catalogue's others;
 *  - every dated board passed round 2's two new checks (no bulk re-publish, real roles); the two bulk re-publishes
 *    round 2 found (Noventiq, Consilio) are held for the owner, not added;
 *  - nothing is repointed, renamed or removed, and RETIRED_TWIN_KEYS is unchanged.
 * The catalogue grows (44,775 -> 44,823), so the high-water never blocks the orphan prune.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { JOB_SOURCES as LIVE_SOURCES } from "../../../supabase/functions/job-board/sources";
import { JOB_SOURCES as LIVE_COPY } from "../../../supabase/functions/layoff-filings/board-sources";
import { APPENDED_125, as124 } from "./as124";
import { as126 } from "./as126";
import { as127 } from "./as127";
import { as128 } from "./as128";
import { as123 } from "./as123";
import { ashbyGate } from "../helpers/ashby-gate";
import { EMPLOYER_ALIASES } from "../../../supabase/functions/job-board/employer-aliases";

type Board = {
  key: string; name: string; total: number; inWindow: number | null; applyHosts: string[]; nameEvidence: string;
  agency?: boolean; sameDayShare?: string;
};
type Fx = {
  build: string; readOn: string;
  base: { catalogSize: number; appendedAfter: string };
  catalogue: { before: number; appended: number; after: number };
  requests: Record<string, number>;
  repointed: unknown[];
  retiredTwinKeysAdded: string[];
  appended: Board[];
  notAdded: Array<{ key: string; why: string }>;
  ownerDecides: string[];
};
const FX = JSON.parse(readFileSync(resolve(__dirname, "../fixtures/board-1230-free-jobs-search-r3.json"), "utf8")) as Fx;
/** The catalogue as .125/.126 left it: .127 (free jobs search R6, board-1230/as126.ts) is undone first. */
const JOB_SOURCES = as126(as127(as128(LIVE_SOURCES)));
const COPY = as126(as127(as128(LIVE_COPY)));
const INDEX = readFileSync(resolve(__dirname, "../../../supabase/functions/job-board/index.ts"), "utf8");
const listOf = (name: string) => [...(new RegExp(`const ${name}: readonly string\\[\\] = \\[([\\s\\S]*?)\\];`).exec(INDEX)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1]);
const key = (s: { source: string; token: string }) => `${s.source}:${s.token}`;
const BY_KEY = new Map(JOB_SOURCES.map((s) => [key(s), s]));
const vendorOf = (k: string) => k.slice(0, k.indexOf(":"));
const tokenOf = (k: string) => k.slice(k.indexOf(":") + 1);
const bare = (t: string) => t.toLowerCase().replace(/^eu~/, "");
const why = (k: string) => FX.notAdded.find((n) => n.key === k)?.why ?? "";
/** The vendors the legal ledger leaves clear for reading without permission (the round's brief). */
const CLEARED = new Set(["greenhouse", "ashby", "lever", "jazzhr", "bamboohr"]);
const VENDOR_HOST: Record<string, RegExp> = { ashby: /^jobs\.ashbyhq\.com$/, lever: /^jobs\.lever\.co$/, jazzhr: /\.applytojob\.com$/, bamboohr: /\.bamboohr\.com$/ };

describe(".125 is .124 with the fixture's appends and nothing else", () => {
  it("undone, it is exactly .124, and .123 under that", () => {
    const at124 = as124(JOB_SOURCES);
    expect(at124.length).toBe(FX.base.catalogSize);
    expect(key(at124.at(-1)!)).toBe(FX.base.appendedAfter);
    expect(() => as123(at124)).not.toThrow();
    // build-version-guard's catalogue fingerprint of .124 (its PINNED.catalogHash before this round): every other row,
    // its place and every field it is read by, is exactly as .124 left it.
    const h = createHash("sha256");
    at124.forEach((e, i) => {
      const x = e as typeof e & { pages?: number; agency?: boolean; host?: string };
      h.update(JSON.stringify([i, x.name, x.source, x.token, x.pages ?? null, x.agency ?? false, ...(x.host ? [x.host] : [])]));
      h.update("\n");
    });
    expect(h.digest("hex").slice(0, 16)).toBe("2ed463a1dcd93e41");
  });

  it("the sizes add up, the catalogue grows, and no key is carried twice", () => {
    expect(FX.build).toBe("2026-09-09.125");
    // .126 (free jobs search R4, room: the same catalogue re-spelled) builds on this one.
    const seq = (b: string) => Number(/\.(\d+)$/.exec(b)?.[1]);
    const built = /const BUILD_VERSION = "([^"]+)"/.exec(INDEX)?.[1] ?? "";
    expect(built.startsWith("2026-09-09.") && seq(built) >= seq(FX.build), built).toBe(true);
    expect(JOB_SOURCES.length).toBe(FX.catalogue.after);
    expect(FX.catalogue.before + FX.catalogue.appended).toBe(FX.catalogue.after);
    expect(FX.appended.length).toBe(FX.catalogue.appended);
    expect(FX.catalogue.after).toBeGreaterThan(FX.catalogue.before);
    expect(new Set(JOB_SOURCES.map(key)).size).toBe(JOB_SOURCES.length);
    expect(FX.repointed).toEqual([]);
    expect(FX.retiredTwinKeysAdded).toEqual([]);
  });

  it("layoff-filings carries the same catalogue", () => {
    expect(COPY.map((s) => [key(s), s.name, (s as { agency?: boolean }).agency ?? false])).toEqual(
      JOB_SOURCES.map((s) => [key(s), s.name, (s as { agency?: boolean }).agency ?? false]),
    );
  });

  it("the re-read met no 429 and no challenge, and read no host the round may not", () => {
    for (const k of Object.keys(FX.requests)) expect(k, k).not.toMatch(/ 429|challenge/);
    for (const k of Object.keys(FX.requests)) expect(k, `${k}: a host round 3 does not read`).not.toMatch(/workday|rippling|workable|smartrecruiters|pinpoint|eightfold|ultipro|ukg|breezy/);
  });
});

describe("the appends", () => {
  it("are the last boards, in the fixture's order, under the fixture's names", () => {
    expect(FX.appended.map((a) => a.key)).toEqual([...APPENDED_125]);
    expect(JOB_SOURCES.slice(-FX.appended.length).map(key)).toEqual([...APPENDED_125]);
    for (const a of FX.appended) {
      const s = BY_KEY.get(a.key)!;
      expect(s.name, a.key).toBe(a.name);
      expect(s.name.trim(), `${a.key}: no stray space`).toBe(s.name);
      expect(Object.keys(s).sort(), `${a.key}: no host or pages; the agency flag only where the fixture says`).toEqual(
        a.agency ? ["agency", "name", "source", "token"] : ["name", "source", "token"],
      );
      expect(a.total, `${a.key} had open roles at the re-read`).toBeGreaterThan(0);
      expect(a.nameEvidence, a.key).toMatch(/https:\/\//);
    }
  });

  it("Metric Search, a recruitment agency, joins last with the agency label; no other append is one", () => {
    expect(FX.appended.at(-1)?.key).toBe("bamboohr:metricsearch");
    expect(BY_KEY.get("bamboohr:metricsearch")).toEqual({ name: "Metric Search", source: "bamboohr", token: "metricsearch", agency: true });
    expect(FX.appended.filter((a) => a.agency).map((a) => a.key)).toEqual(["bamboohr:metricsearch"]);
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

  it("no dated append is a bulk re-publish: no day holds more than half of a board of three or more postings", () => {
    for (const a of FX.appended) {
      if (a.inWindow === null) continue;
      const m = /^(\d+)\/(\d+) on \d{4}-\d{2}-\d{2}$/.exec(a.sameDayShare ?? "");
      expect(m, `${a.key}: the read recorded its largest same-day share`).not.toBeNull();
      const [top, n] = [Number(m![1]), Number(m![2])];
      expect(n, a.key).toBe(a.total);
      if (n >= 3) expect(top * 2, `${a.key}: ${a.sameDayShare}`).toBeLessThanOrEqual(n);
    }
  });

  it("the two bulk re-publishes round 2 found wait for the owner, as EAB did", () => {
    expect(FX.ownerDecides).toEqual(["greenhouse:noventiq", "greenhouse:consilio"]);
    for (const k of FX.ownerDecides) {
      expect(BY_KEY.has(k), k).toBe(false);
      expect(why(k), k).toMatch(/bulk re-publish/);
      expect(why(k), k).toMatch(/owner/);
    }
  });

  it("Virgin Active and Nesta are carried on Greenhouse's EU host, and no append is another board's US/EU twin", () => {
    expect(BY_KEY.get("greenhouse:eu~virginactivelimited")?.name).toBe("Virgin Active");
    expect(BY_KEY.get("greenhouse:eu~nesta")?.name).toBe("Nesta");
    for (const k of ["greenhouse:eu~virginactivelimited", "greenhouse:eu~nesta"]) {
      expect(FX.appended.find((a) => a.key === k)?.applyHosts, k).toEqual(["job-boards.eu.greenhouse.io"]);
    }
    for (const a of FX.appended.filter((x) => vendorOf(x.key) === "greenhouse" || vendorOf(x.key) === "lever")) {
      const t = tokenOf(a.key);
      const twin = `${vendorOf(a.key)}:${t.startsWith("eu~") ? t.slice(3) : `eu~${t}`}`;
      expect(BY_KEY.has(twin), `${a.key}: its ${twin} twin`).toBe(false);
    }
  });

  it("no token another entry carries joins under a second vendor or host: company pages are keyed by token", () => {
    const others = new Map<string, string[]>();
    for (const s of JOB_SOURCES.slice(0, -FX.appended.length)) {
      const t = bare(s.token);
      others.set(t, [...(others.get(t) ?? []), key(s)]);
    }
    for (const a of FX.appended) expect(others.get(bare(tokenOf(a.key))), a.key).toBeUndefined();
    for (const k of ["greenhouse:greenpeace", "bamboohr:applied", "bamboohr:verto"]) {
      expect(BY_KEY.has(k), k).toBe(false);
      expect(why(k), k).toMatch(/round 6/);
    }
  });

  it("no append is a retired twin, and RETIRED_TWIN_KEYS is unchanged", () => {
    const all = new Set(listOf("RETIRED_TWIN_KEYS"));
    expect(all.size).toBe(55);
    for (const a of FX.appended) expect(all.has(a.key), a.key).toBe(false);
  });

  it("nothing in notAdded is carried, here or in an earlier round's fixture", () => {
    for (const n of FX.notAdded) expect(BY_KEY.has(n.key), n.key).toBe(false);
    const earlier = new Set<string>();
    for (const f of ["board-1230-startup-corporate.json", "board-1230-startup-corporate-r3.json"]) {
      const d = JSON.parse(readFileSync(resolve(__dirname, "../fixtures", f), "utf8")) as { notAdded?: Array<{ key: string }> };
      for (const n of d.notAdded ?? []) earlier.add(n.key);
    }
    for (const a of FX.appended) expect(earlier.has(a.key), a.key).toBe(false);
  });

  it("the hand-checked names hold: legal suffixes dropped, namesakes told apart", () => {
    const name = (k: string) => BY_KEY.get(k)?.name;
    expect(name("jazzhr:tait")).toBe("Tait & Associates");
    expect(name("jazzhr:starlims")).toBe("STARLIMS");
    expect(name("bamboohr:columbusglobal")).toBe("Columbus Global");
    expect(name("bamboohr:torrentpharma")).toBe("Torrent Pharma UK");
    expect(name("bamboohr:guarantytrustbank")).toBe("Guaranty Trust Bank (UK)");
    expect(name("bamboohr:panterra")).toBe("Panterra Global");
    expect(name("bamboohr:jeranex")).toBe("JERA Nex");
    expect(name("recruitee:jeranexbp")).toBe("JERA Nex bp");
    expect(name("bamboohr:retailinsight")).toBe("Retail Insight");
    expect(name("greenhouse:retailinsights")).toBe("Retail Insights");
    expect(name("greenhouse:equilend")).toBe("EquiLend");
    expect(name("bamboohr:essensys")).toBe("Essensys");
    for (const a of FX.appended) expect(a.name, a.key).not.toMatch(/\b(Inc|LLC|Ltd|Limited|Corporation|Corp|GmbH|plc)\.?$/i);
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
