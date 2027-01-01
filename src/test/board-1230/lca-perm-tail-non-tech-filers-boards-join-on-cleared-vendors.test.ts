// @vitest-environment node
/**
 * THE NON-TECH TAIL OF THE H-1B LCA / PERM FILERS' OWN BOARDS JOIN ON CLEARED VENDORS (job-board 2026-09-09.139,
 * layoff-filings 2027-01-01.4; src/test/fixtures/board-1230-free-jobs-search-r14.json).
 *
 * Owner, 2026-12-30: add every board readable without permission, "I want jobs added assume you have space"; 12-31:
 * seekers' searches must return plenty of listings. Rounds 5 and 12 scanned 53,835 of the Department of Labor's H-1B
 * LCA (FY2024-FY2025) and PERM (FY2024-FY2026) filers (public domain) and left 16,895 single-filing employers, mostly
 * outside tech (dental and medical practices, wholesalers, builders and trades, nonprofits, manufacturers, restaurants).
 * Free jobs search round 14 scanned them (each filer's own site, at its filing's contact-email domain; robots first,
 * homepage, at most one careers page), read every cleared-vendor board they named once on its vendor's public list, and
 * ships 117:
 *  - appended after .138's last (International Recruiting), in the fixture's order, packed in .135's \v form; Innovative Service Providers, a hospitality staffing firm, last as an object row with the agency label (Finatal, a recruitment firm whose board lists only its own staff, carries none);
 *  - 2 bulk re-publishes, 2 token collisions (bamboohr:napa beside teamtailor:napa, bamboohr:range beside ashby:range) and Specialty Dental Brands' Greenhouse board (the employer is carried on Paylocity; a possible vendor move) wait for the owner;
 *  - nothing is repointed, renamed or removed, and RETIRED_TWIN_KEYS is unchanged.
 * The catalogue grows (45,468 -> 45,585), so the high-water never blocks the orphan prune.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { JOB_SOURCES } from "../../../supabase/functions/job-board/sources";
import { JOB_SOURCES as COPY } from "../../../supabase/functions/layoff-filings/board-sources";
import { APPENDED_139, as138 } from "./as138";
import { as137 } from "./as137";
import { CATALOG } from "../helpers/catalog";
import { ashbyGate } from "../helpers/ashby-gate";
import { EMPLOYER_ALIASES } from "../../../supabase/functions/job-board/employer-aliases";
import { RAW_TRIGGER, ESCAPED_TRIGGER } from "../../../scripts/job-board-upload-size.mjs";

type Board = {
  key: string; name: string; total: number; inWindow: number | null; applyHosts: string[]; domains: string[];
  nameEvidence: string; agency?: boolean; sameDayShare?: string; gates: { sameDayShare: string; noRealRoles: string };
};
type Fx = {
  build: string; readOn: string;
  base: { catalogSize: number; appendedAfter: string };
  catalogue: { before: number; appended: number; after: number };
  bytes: { sourcesBefore: number; sourcesAfter: number; uploadBefore: number; uploadAfter: number; trigger: number; escapedUploadBefore: number; escapedUploadAfter: number; escapedTrigger: number };
  requests: Record<string, number>;
  readAt: { from: string; to: string };
  discovery: { employersScanned: number; employerSiteRequests: number; hostsStopped429: number; hostsStoppedChallenge: number };
  repointed: unknown[];
  retiredTwinKeysAdded: string[];
  appended: Board[];
  notAdded: Array<{ key: string; why: string }>;
  ownerDecides: string[];
};
const ROOT = resolve(__dirname, "../../..");
const FX = JSON.parse(readFileSync(resolve(__dirname, "../fixtures/board-1230-free-jobs-search-r14.json"), "utf8")) as Fx;
const INDEX = readFileSync(resolve(ROOT, "supabase/functions/job-board/index.ts"), "utf8");
const LAYOFF_INDEX = readFileSync(resolve(ROOT, "supabase/functions/layoff-filings/index.ts"), "utf8");
const listOf = (name: string) => [...(new RegExp(`const ${name}: readonly string\\[\\] = \\[([\\s\\S]*?)\\];`).exec(INDEX)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1]);
const key = (s: { source: string; token: string }) => `${s.source}:${s.token}`;
const BY_KEY = new Map(JOB_SOURCES.map((s) => [key(s), s]));
const AT138 = as138(JOB_SOURCES);
const vendorOf = (k: string) => k.slice(0, k.indexOf(":"));
const tokenOf = (k: string) => k.slice(k.indexOf(":") + 1);
const bare = (t: string) => t.toLowerCase().replace(/^eu~/, "");
const why = (k: string) => FX.notAdded.find((n) => n.key === k)?.why ?? "";
const seq = (b: string) => Number(/\.(\d+)$/.exec(b)?.[1]);
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
/** The vendors the legal ledger leaves clear for reading without permission (the round's brief). */
const CLEARED = new Set(["greenhouse", "ashby", "lever", "jazzhr", "bamboohr"]);
const VENDOR_HOST: Record<string, RegExp> = { ashby: /^jobs\.ashbyhq\.com$/, lever: /^jobs(\.eu)?\.lever\.co$/, jazzhr: /\.applytojob\.com$/, bamboohr: /\.bamboohr\.com$/ };
/** sha256 of JSON.stringify(JOB_SOURCES) under Deno: .138 (round 13's dump) and .139. */
const DUMP_138 = { boards: 45_468, sha256: "2e0b325eafecc957d57cf77c34ff81cbde488424a0a2470c9771450616791b32" };
const DUMP_139 = { boards: 45_585, sha256: "bcbc2d5eeb1f451deb524e7c805f2f29f0e27c2bf2255b3f44656dc243b0b000" };
const VD = "scripts/verify-deploy.d/99zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz-freejobs0101r14.sh";
const AGENCIES: string[] = ["bamboohr:staffingisp"];

describe(".139 is .138 with the fixture's appends and nothing else", () => {
  it("undone, it is exactly .138's catalogue, and .137's under that", () => {
    expect(AT138.length).toBe(FX.base.catalogSize);
    expect(key(AT138.at(-1)!)).toBe(FX.base.appendedAfter);
    expect(sha(JSON.stringify(AT138))).toBe(DUMP_138.sha256);
    expect(() => as137(JOB_SOURCES)).not.toThrow();
  });

  it("the whole catalogue decodes to .139's dump, the digest the verify section expects", () => {
    expect(JOB_SOURCES.length).toBe(DUMP_139.boards);
    expect(sha(JSON.stringify(JOB_SOURCES))).toBe(DUMP_139.sha256);
    const vd = readFileSync(resolve(ROOT, VD), "utf8");
    expect(vd).toContain(`VDFJ14_DIGEST=${DUMP_139.sha256.slice(0, 16)}`);
    expect(vd).toContain("board-1230-free-jobs-search-r14.json");
  });

  it("layoff-filings carries the same catalogue", () => {
    expect(sha(JSON.stringify(COPY))).toBe(DUMP_139.sha256);
  });

  it("the builds that ship it, the sizes add up, the catalogue grows, and no key is carried twice", () => {
    expect(FX.build).toBe("2026-09-09.139");
    const built = /const BUILD_VERSION = "([^"]+)"/.exec(INDEX)?.[1] ?? "";
    expect(built.startsWith("2026-09-09.") && seq(built) >= seq(FX.build), built).toBe(true);
    const layoff = /export const BUILD_VERSION = "([^"]+)"/.exec(LAYOFF_INDEX)?.[1] ?? "";
    expect(layoff.startsWith("2027-01-01.") && seq(layoff) >= 4, `layoff-filings ships the copy as ${layoff}`).toBe(true);
    expect(JOB_SOURCES.length).toBe(FX.catalogue.after);
    expect(FX.catalogue.before).toBe(FX.base.catalogSize);
    expect(FX.catalogue.before + FX.catalogue.appended).toBe(FX.catalogue.after);
    expect(FX.appended.length).toBe(FX.catalogue.appended);
    expect(APPENDED_139).toEqual(FX.appended.map((a) => a.key));
    expect(new Set(JOB_SOURCES.map((s) => `${s.source}:${s.token.toLowerCase()}`)).size).toBe(JOB_SOURCES.length);
    expect(FX.repointed).toEqual([]);
    expect(FX.retiredTwinKeysAdded).toEqual([]);
  });

  it("the reads met no 429 and no challenge on a vendor, and read no host the round may not", () => {
    expect(Object.keys(FX.requests).length).toBeGreaterThan(0);
    for (const k of Object.keys(FX.requests)) {
      expect(k, k).not.toMatch(/ 429|challenge/);
      expect(k, `${k}: a host round 14 does not read`).toMatch(/^(greenhouse\.io|ashbyhq\.com|lever\.co|applytojob\.com|bamboohr\.com) /);
    }
    expect(FX.discovery.employersScanned).toBe(16_891);
    expect(FX.readAt.from < FX.readAt.to).toBe(true);
  });

  it("the bytes: about 35 a board, recorded before and after, and the upload stays under both triggers", () => {
    const now = statSync(resolve(ROOT, "supabase/functions/job-board/sources.ts")).size;
    expect(now, "sources.ts is at least the size the fixture recorded").toBeGreaterThanOrEqual(FX.bytes.sourcesAfter);
    const grew = FX.bytes.sourcesAfter - FX.bytes.sourcesBefore;
    expect(grew).toBeGreaterThan(0);
    expect(grew / FX.appended.length, "a packed board costs name + token + a few bytes").toBeLessThan(45);
    expect(FX.bytes.uploadAfter - FX.bytes.uploadBefore, "nothing but sources.ts grew in job-board/** + _shared/**").toBe(grew);
    expect(FX.bytes.uploadAfter).toBeLessThan(FX.bytes.trigger);
    expect(FX.bytes.escapedUploadAfter).toBeLessThan(FX.bytes.escapedTrigger);
    expect(FX.bytes.trigger).toBe(RAW_TRIGGER);
    expect(FX.bytes.escapedTrigger).toBe(ESCAPED_TRIGGER);
  });
});

describe("the appends", () => {
  it("are the last boards, in the fixture's order, under the fixture's names", () => {
    expect(APPENDED_139.length).toBe(117);
    expect(JOB_SOURCES.slice(-FX.appended.length).map(key)).toEqual(FX.appended.map((a) => a.key));
    for (const a of FX.appended) {
      const s = BY_KEY.get(a.key)!;
      expect(s.name, a.key).toBe(a.name);
      expect(s.name.trim(), `${a.key}: no stray space`).toBe(s.name);
      expect(s.name, `${a.key}: no HTML entity in a name`).not.toMatch(/&#|&amp;/);
      expect(Object.keys(s).sort(), `${a.key}: no host, pages or board; the agency flag only where the fixture says`).toEqual(
        a.agency ? ["agency", "name", "source", "token"] : ["name", "source", "token"],
      );
      expect(a.total, `${a.key} had open roles at the read`).toBeGreaterThan(0);
      expect(a.nameEvidence, a.key).toMatch(/https:\/\//);
      expect(a.gates, a.key).toEqual({ sameDayShare: a.inWindow === null ? "n/a (undated)" : "pass", noRealRoles: "pass" });
    }
  });

  it("packed in .135's \\v form; only the agencies are object rows, last, with the label", () => {
    const tail = CATALOG.slice(-FX.appended.length);
    expect(tail.map((e) => `${e.source}:${e.token}`)).toEqual(FX.appended.map((a) => a.key));
    expect(tail.filter((e) => e.form === "object").map((e) => `${e.source}:${e.token}`)).toEqual(AGENCIES);
    expect(FX.appended.filter((a) => a.agency).map((a) => a.key)).toEqual(AGENCIES);
    if (AGENCIES.length) expect(FX.appended.slice(-AGENCIES.length).map((a) => a.key)).toEqual(AGENCIES);
    for (const k of AGENCIES) expect((BY_KEY.get(k) as { agency?: boolean }).agency, k).toBe(true);
  });

  it("are on cleared vendors only; a dated feed states its window, an undated list says so", () => {
    for (const a of FX.appended) {
      const v = vendorOf(a.key);
      expect(CLEARED.has(v), a.key).toBe(true);
      if (v === "jazzhr" || v === "bamboohr") expect(a.inWindow, a.key).toBeNull();
      else {
        expect(a.inWindow, a.key).toBeGreaterThanOrEqual(0);
        expect(a.inWindow!, a.key).toBeLessThanOrEqual(a.total);
      }
      expect(a.applyHosts.length, `${a.key}: the read saw where its rows apply`).toBeGreaterThan(0);
      if (VENDOR_HOST[v]) for (const h of a.applyHosts) expect(h, a.key).toMatch(VENDOR_HOST[v]);
      for (const h of a.applyHosts) expect(h, `${a.key}: apply host ${h}`).not.toMatch(/sandbox|staging|hs-sites\.com|\.test$|localhost/);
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

  it("what waits for the owner is named and not carried", () => {
    expect(FX.ownerDecides.length).toBe(5);
    for (const k of FX.ownerDecides) {
      expect(BY_KEY.has(k), k).toBe(false);
      expect(why(k), k).toMatch(/bulk re-publish|token collision|same employer carried|hand check/);
    }
  });

  it("no append is another's US/EU twin; a board whose rows apply on Greenhouse's EU host was read on the host it is carried under", () => {
    // Cycle Pharmaceuticals' rows apply on job-boards.eu.greenhouse.io, but the US list (boards-api.greenhouse.io) serves
    // the board, so it is carried under its plain token, as the reader asks for it.
    for (const a of FX.appended) {
      if (!a.applyHosts.includes("job-boards.eu.greenhouse.io")) continue;
      const t = tokenOf(a.key);
      if (t.startsWith("eu~")) expect(a.nameEvidence, a.key).toContain(`https://boards-api.eu.greenhouse.io/v1/boards/${t.slice(3)}/jobs`);
      else expect(a.nameEvidence, `${a.key}: read on the US list`).toContain(`https://boards-api.greenhouse.io/v1/boards/${t}/jobs`);
    }
    for (const a of FX.appended.filter((x) => vendorOf(x.key) === "greenhouse" || vendorOf(x.key) === "lever")) {
      const t = tokenOf(a.key);
      const twin = `${vendorOf(a.key)}:${t.startsWith("eu~") ? t.slice(3) : `eu~${t}`}`;
      expect(BY_KEY.has(twin), `${a.key}: its ${twin} twin`).toBe(false);
    }
  });

  it("no token another entry carries joins under a second vendor or host: company pages are keyed by token", () => {
    const others = new Map<string, string[]>();
    for (const s of AT138) {
      const t = bare(s.token);
      others.set(t, [...(others.get(t) ?? []), key(s)]);
    }
    for (const a of FX.appended) expect(others.get(bare(tokenOf(a.key))), a.key).toBeUndefined();
    expect(new Set(FX.appended.map((a) => bare(tokenOf(a.key)))).size).toBe(FX.appended.length);
  });

  it("no append is a retired twin, and RETIRED_TWIN_KEYS is unchanged", () => {
    const all = new Set(listOf("RETIRED_TWIN_KEYS"));
    expect(all.size).toBe(55);
    for (const a of FX.appended) expect(all.has(a.key), a.key).toBe(false);
  });

  it("nothing an earlier round left out joins here", () => {
    for (const n of FX.notAdded) expect(BY_KEY.has(n.key), n.key).toBe(false);
    const earlier = new Set<string>();
    for (const f of ["board-1230-startup-corporate.json", "board-1230-startup-corporate-r3.json", "board-1230-free-jobs-search-r3.json", "board-1230-free-jobs-search-r6.json", "board-1230-free-jobs-search-r7.json", "board-1230-free-jobs-search-r12.json", "board-1230-free-jobs-search-r13.json"]) {
      const d = JSON.parse(readFileSync(resolve(__dirname, "../fixtures", f), "utf8")) as { notAdded?: Array<{ key: string }> };
      for (const n of d.notAdded ?? []) earlier.add(n.key.toLowerCase());
    }
    for (const a of FX.appended) expect(earlier.has(a.key.toLowerCase()), a.key).toBe(false);
  });

  it("names are the feed's or the employer's: no legal suffix, no raw slug, and the hand-named ones hold", () => {
    for (const a of FX.appended) {
      expect(a.name, a.key).not.toMatch(/\b(Inc|LLC|LLP|PLLP|PLLC|Ltd|Limited|Corporation|Corp|GmbH|plc)\.?$/i);
      const t = tokenOf(a.key);
      const slug = (a.name === t || a.name === t.split(".")[0]) && a.name === a.name.toLowerCase();
      expect(slug, `${a.key}: a raw slug as a name (the ratchet in source-catalog-invariants)`).toBe(false);
    }
    const name = (k: string) => BY_KEY.get(k)?.name;
    expect(name("jazzhr:nyckr")).toBe("NYC Kids Rise");
    expect(name("ashby:earth")).toBe("Earth Funeral");
    expect(name("greenhouse:cgc")).toBe("Coalition for Green Capital");
    expect(name("jazzhr:paulmangellfamilyfoundation")).toBe("Paul M. Angell Family Foundation");
    expect(name("greenhouse:electraaero")).toBe("Electra Aero");
    expect(name("bamboohr:traceinternational")).toBe("TRACE International");
    expect(name("greenhouse:stratacritical_logistics")).toBe("Strata Critical");
    expect(name("bamboohr:jjbarney")).toBe("J.J. Barney Construction");
    expect(name("ashby:Karman Industries")).toBe("Karman Industries");
    expect(name("bamboohr:tnasolutions")).toBe("TNA Solutions");
    expect((BY_KEY.get("bamboohr:finatal") as { agency?: boolean }).agency, "Finatal hires its own staff").toBeUndefined();
  });

  it("the boards new to Ashby ride an open Ashby gate", () => {
    const gate = ashbyGate();
    expect(gate.why).toEqual([]);
    expect(gate.open).toBe(true);
  });

  it("no employer alias names an appended token", () => {
    const aliased = new Set(Object.values(EMPLOYER_ALIASES).flatMap((a) => a.tokens.map(bare)));
    for (const a of FX.appended) expect(aliased.has(bare(tokenOf(a.key))), a.key).toBe(false);
  });
});
