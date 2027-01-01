// @vitest-environment node
/**
 * THE REST OF THE H-1B LCA / PERM FILERS' OWN BOARDS JOIN ON CLEARED VENDORS (job-board 2026-09-09.137, layoff-filings
 * 2027-01-01.2; src/test/fixtures/board-1230-free-jobs-search-r12.json). First built as .133 / 2026-12-30.8 on r11's
 * first tip; re-stamped on top of .135 (the size fix) and .136 (r11), in .135's \v form.
 *
 * Owner, 2026-12-30: add every board readable without permission, "I want jobs added assume you have space"; 12-31:
 * seekers' searches must return plenty of listings. Round 5 scanned 27,700 of the Department of Labor's H-1B LCA and
 * PERM filers (public domain) and left two tranches: 16,732 single-filing employers and 9,403 staffing-signal filers.
 * Free jobs search round 12 scanned both (each filer's own site, at its filing's contact-email domain), read every
 * cleared-vendor board they named once on its vendor's public list, and ships 204:
 *  - appended after .128's last (Verto Education), in the fixture's order, packed in .135's \v form (first written raw, respelled by scripts/catalogue-respell.mjs); the
 *    seven firms that place staff with clients last as object rows with the agency label;
 *  - the staffing-signal list is a signal, not a label: consultancies and engineering firms that hire their own staff
 *    carry no agency label;
 *  - NcodiN applies on Greenhouse's EU host, so it is carried as an eu~ board, as Sahaj Software is;
 *  - 20 bulk re-publishes, 5 token collisions and 2 more boards of carried employers (Formation Bio, C3 AI's internships)
 *    wait for the owner, and so does mthree's second board (the catalogue carries greenhouse:mthreerecruitingportal);
 *  - nothing is repointed, renamed or removed, and RETIRED_TWIN_KEYS is unchanged.
 * The catalogue grows (45,195 -> 45,399), so the high-water never blocks the orphan prune.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { JOB_SOURCES as LIVE } from "../../../supabase/functions/job-board/sources";
import { JOB_SOURCES as COPY_LIVE } from "../../../supabase/functions/layoff-filings/board-sources";
import { APPENDED_133, as128 } from "./as128";
import { as127 } from "./as127";
import { CATALOG as CATALOG_LIVE } from "../helpers/catalog";
import { as137 } from "./as137";
import { ashbyGate } from "../helpers/ashby-gate";
import { EMPLOYER_ALIASES } from "../../../supabase/functions/job-board/employer-aliases";

type Board = {
  key: string; name: string; total: number; inWindow: number | null; applyHosts: string[]; domains: string[];
  nameEvidence: string; agency?: boolean; sameDayShare?: string; gates: { sameDayShare: string; noRealRoles: string };
};
type Fx = {
  build: string; readOn: string;
  base: { catalogSize: number; appendedAfter: string };
  catalogue: { before: number; appended: number; after: number };
  bytes: {
    sourcesBefore: number; sourcesAfter: number; uploadBefore: number; uploadAfter: number; trigger: number;
    escapedUploadBefore?: number; escapedUploadAfter?: number; escapedTrigger?: number; note?: string;
  };
  requests: Record<string, number>;
  discovery: { employersScanned: number; employerSiteRequests: number };
  repointed: unknown[];
  retiredTwinKeysAdded: string[];
  appended: Board[];
  notAdded: Array<{ key: string; why: string }>;
  ownerDecides: string[];
};
/** .137's catalogue: .138 (free jobs search R13) appends 69 boards after it and .139 (R14) more after those, both undone here (as137.ts). */
const JOB_SOURCES = as137(LIVE);
const COPY = as137(COPY_LIVE);
const CATALOG = as137(CATALOG_LIVE);
const ROOT = resolve(__dirname, "../../..");
const FX = JSON.parse(readFileSync(resolve(__dirname, "../fixtures/board-1230-free-jobs-search-r12.json"), "utf8")) as Fx;
const INDEX = readFileSync(resolve(ROOT, "supabase/functions/job-board/index.ts"), "utf8");
const LAYOFF_INDEX = readFileSync(resolve(ROOT, "supabase/functions/layoff-filings/index.ts"), "utf8");
const listOf = (name: string) => [...(new RegExp(`const ${name}: readonly string\\[\\] = \\[([\\s\\S]*?)\\];`).exec(INDEX)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1]);
const key = (s: { source: string; token: string }) => `${s.source}:${s.token}`;
const BY_KEY = new Map(JOB_SOURCES.map((s) => [key(s), s]));
const AT128 = as128(LIVE);
const vendorOf = (k: string) => k.slice(0, k.indexOf(":"));
const tokenOf = (k: string) => k.slice(k.indexOf(":") + 1);
const bare = (t: string) => t.toLowerCase().replace(/^eu~/, "");
const why = (k: string) => FX.notAdded.find((n) => n.key === k)?.why ?? "";
const seq = (b: string) => Number(/\.(\d+)$/.exec(b)?.[1]);
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
/** The vendors the legal ledger leaves clear for reading without permission (the round's brief). */
const CLEARED = new Set(["greenhouse", "ashby", "lever", "jazzhr", "bamboohr"]);
const VENDOR_HOST: Record<string, RegExp> = { ashby: /^jobs\.ashbyhq\.com$/, lever: /^jobs\.lever\.co$/, jazzhr: /\.applytojob\.com$/, bamboohr: /\.bamboohr\.com$/ };
/** sha256 of JSON.stringify(JOB_SOURCES) under Deno: .128 (round 7's dump; .129-.132 moved no board) and .133. */
const DUMP_128 = { boards: 45_195, sha256: "7519a1e69c38323c18c1814d863fc16dfdae5b8935b34878b4bc284415ab0c38" };
const DUMP_133 = { boards: 45_399, sha256: "fe531881af3a053ae1bf937f2240f622f5d5a42b94172f6a7a8d2c1339f98f97" };
const AGENCIES = [
  "greenhouse:vailexa", "jazzhr:fsttechnicalservices", "jazzhr:zealogicsllc", "jazzhr:omegahires",
  "jazzhr:crackajackdigitalsolutionsllc", "bamboohr:utg", "bamboohr:cloudywing",
];

describe(".133 is .128 with the fixture's appends and nothing else", () => {
  it("undone, it is exactly .128's catalogue, and .127 under that", () => {
    expect(AT128.length).toBe(FX.base.catalogSize);
    expect(key(AT128.at(-1)!)).toBe(FX.base.appendedAfter);
    expect(sha(JSON.stringify(AT128))).toBe(DUMP_128.sha256);
    expect(() => as127(AT128)).not.toThrow();
  });

  it("the whole catalogue decodes to .133's dump, the digest the verify section expects", () => {
    expect(JOB_SOURCES.length).toBe(DUMP_133.boards);
    expect(sha(JSON.stringify(JOB_SOURCES))).toBe(DUMP_133.sha256);
    const vd = readFileSync(resolve(ROOT, "scripts/verify-deploy.d/99zzzzzzzzzzzzzzzzzzzzzzzzzzzzz-freejobs1231r12.sh"), "utf8");
    expect(vd).toContain(`VDFJ12_DIGEST=${DUMP_133.sha256.slice(0, 16)}`);
    expect(vd).toContain("board-1230-free-jobs-search-r12.json");
  });

  it("the sizes add up, the catalogue grows, and no key is carried twice", () => {
    expect(FX.build).toBe("2026-09-09.137");
    const built = /const BUILD_VERSION = "([^"]+)"/.exec(INDEX)?.[1] ?? "";
    expect(built.startsWith("2026-09-09.") && seq(built) >= seq(FX.build), built).toBe(true);
    const layoff = /export const BUILD_VERSION = "([^"]+)"/.exec(LAYOFF_INDEX)?.[1] ?? "";
    expect(layoff.startsWith("2027-01-01.") && seq(layoff) >= 2, `layoff-filings ships the copy as ${layoff}`).toBe(true);
    expect(JOB_SOURCES.length).toBe(FX.catalogue.after);
    expect(FX.catalogue.before).toBe(FX.base.catalogSize);
    expect(FX.catalogue.before + FX.catalogue.appended).toBe(FX.catalogue.after);
    expect(FX.appended.length).toBe(FX.catalogue.appended);
    expect(new Set(JOB_SOURCES.map((s) => `${s.source}:${s.token.toLowerCase()}`)).size).toBe(JOB_SOURCES.length);
    expect(FX.repointed).toEqual([]);
    expect(FX.retiredTwinKeysAdded).toEqual([]);
  });

  it("layoff-filings carries the same catalogue", () => {
    expect(sha(JSON.stringify(COPY))).toBe(DUMP_133.sha256);
  });

  it("the live reads met no 429 and no challenge, and read no host the round may not", () => {
    expect(Object.keys(FX.requests).length).toBeGreaterThan(0);
    for (const k of Object.keys(FX.requests)) expect(k, k).not.toMatch(/ 429|challenge/);
    for (const k of Object.keys(FX.requests)) {
      expect(k, `${k}: a host round 12 does not read`).toMatch(/^(greenhouse\.io|ashbyhq\.com|lever\.co|applytojob\.com|bamboohr\.com) /);
    }
    expect(FX.discovery.employersScanned).toBe(26_135);
  });

  it("the bytes: about 35 a board, recorded before and after, and the upload stays under both triggers", () => {
    const now = statSync(resolve(ROOT, "supabase/functions/job-board/sources.ts")).size;
    expect(now, "sources.ts is at least the size the fixture recorded").toBeGreaterThanOrEqual(FX.bytes.sourcesAfter);
    const grew = FX.bytes.sourcesAfter - FX.bytes.sourcesBefore;
    expect(grew).toBeGreaterThan(0);
    expect(grew / FX.appended.length, "a packed board costs name + token + 4 bytes").toBeLessThan(40);
    expect(FX.bytes.uploadAfter - FX.bytes.uploadBefore, "nothing but sources.ts grew in job-board/** + _shared/**").toBe(grew);
    expect(FX.bytes.uploadAfter).toBeLessThan(FX.bytes.trigger);
    // .135's guard (scripts/job-board-upload-size.mjs): the raw trigger, and the escaped one Lovable's refusal of .130 set.
    expect(FX.bytes.trigger).toBe(4_342_339);
    expect(FX.bytes.escapedUploadAfter!).toBeLessThan(FX.bytes.escapedTrigger!);
    expect(FX.bytes.escapedTrigger).toBe(4_699_143);
  });
});

describe("the appends", () => {
  it("are the last boards, in the fixture's order, under the fixture's names", () => {
    expect(APPENDED_133.length).toBe(204);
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

  it("packed in .126's raw form, the seven agencies last as labelled object rows; no other append is one", () => {
    const tail = CATALOG.slice(-FX.appended.length);
    expect(tail.map((e) => `${e.source}:${e.token}`)).toEqual(FX.appended.map((a) => a.key));
    expect(tail.filter((e) => e.form === "object").map((e) => `${e.source}:${e.token}`)).toEqual(AGENCIES);
    expect(FX.appended.slice(-AGENCIES.length).map((a) => a.key)).toEqual(AGENCIES);
    expect(FX.appended.filter((a) => a.agency).map((a) => a.key)).toEqual(AGENCIES);
    for (const k of AGENCIES) expect((BY_KEY.get(k) as { agency?: boolean }).agency, k).toBe(true);
  });

  it("a consultancy or engineering firm from the staffing-signal list that hires its own staff is not labelled", () => {
    for (const k of ["jazzhr:jbb", "jazzhr:wbengineering", "lever:msconsultants", "jazzhr:simeio", "jazzhr:oralhealthindustries", "bamboohr:dcrc", "jazzhr:emergentmethod"]) {
      expect(BY_KEY.has(k), k).toBe(true);
      expect((BY_KEY.get(k) as { agency?: boolean }).agency, k).toBeUndefined();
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

  it("the bulk re-publishes, token collisions and boards of carried employers wait for the owner", () => {
    expect(FX.ownerDecides.length).toBe(28);
    for (const k of FX.ownerDecides) {
      expect(BY_KEY.has(k), k).toBe(false);
      expect(why(k), k).toMatch(/bulk re-publish|token collision|same employer carried/);
    }
    expect(BY_KEY.get("greenhouse:formationbio")?.name).toBe("Formation Bio");
    expect(BY_KEY.get("greenhouse:c3iot")?.name).toBe("C3 AI");
    expect(BY_KEY.get("greenhouse:mthreerecruitingportal")?.name).toBe("mthree Recruiting Portal");
    for (const k of ["ashby:formationbio", "greenhouse:c3ascend", "greenhouse:mthree"]) expect(why(k), k).toMatch(/same employer carried/);
  });

  it("NcodiN is carried on Greenhouse's EU host; no append is another's US/EU twin", () => {
    expect(FX.appended.find((a) => a.key === "greenhouse:eu~ncodin")?.applyHosts).toEqual(["job-boards.eu.greenhouse.io"]);
    for (const a of FX.appended) {
      if (a.applyHosts.includes("job-boards.eu.greenhouse.io")) expect(tokenOf(a.key), a.key).toMatch(/^eu~/);
    }
    for (const a of FX.appended.filter((x) => vendorOf(x.key) === "greenhouse" || vendorOf(x.key) === "lever")) {
      const t = tokenOf(a.key);
      const twin = `${vendorOf(a.key)}:${t.startsWith("eu~") ? t.slice(3) : `eu~${t}`}`;
      expect(BY_KEY.has(twin), `${a.key}: its ${twin} twin`).toBe(false);
    }
  });

  it("no token another entry carries joins under a second vendor or host: company pages are keyed by token", () => {
    const others = new Map<string, string[]>();
    for (const s of AT128) {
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
    for (const f of ["board-1230-startup-corporate.json", "board-1230-startup-corporate-r3.json", "board-1230-free-jobs-search-r3.json", "board-1230-free-jobs-search-r6.json", "board-1230-free-jobs-search-r7.json"]) {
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
    expect(name("bamboohr:wilneroreilly")).toBe("Wilner & O'Reilly Immigration Law");
    expect(name("ashby:vessl-ai")).toBe("VESSL AI");
    expect(name("greenhouse:azragamesoa")).toBe("Azra Games");
    expect(name("bamboohr:mediadesign")).toBe("NewDealDesign");
    expect(name("jazzhr:gpkleg")).toBe("GPKLEG");
    expect(name("jazzhr:zealogicsllc")).toBe("Zealogics");
    expect(name("greenhouse:lazarusenterprises")).toBe("Lazarus AI");
    expect(name("ashby:vinci")).toBe("Vinci4D");
    expect(name("jazzhr:christiansonpllp")).toBe("Christianson");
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
