// @vitest-environment node
/**
 * H-1B LCA / PERM FILERS' OWN BOARDS JOIN ON CLEARED VENDORS (job-board 2026-09-09.127, layoff-filings 2026-12-30.6;
 * src/test/fixtures/board-1230-free-jobs-search-r6.json).
 *
 * Owner, 2026-12-30: add every board readable without permission, "I want jobs added assume you have space". Free jobs
 * search round 5 worked the US Department of Labor's H-1B LCA and PERM disclosure files (public domain) to 358
 * uncarried boards of the filers' own on Greenhouse, Ashby, Lever, JazzHR and BambooHR; round 6 re-read each once live
 * and ships 356:
 *  - appended after .126's last (Metric Search), in the fixture's order, packed in .126's raw-separator form; the two
 *    staffing firms (E-gineering, Techstra Solutions) last as object rows with the agency label;
 *  - every dated board passed the same-day-share and no-real-roles checks again, and none went dark;
 *  - Warner Music Group (lever:wmg) is the employer of the carried Workday WMG sites, so it is left out for the owner,
 *    as round 5's review left out Level AI, Quadric and Propio; Iron Bow Technologies applies only on a HubSpot sandbox
 *    site, so it waits too; round 5's 25 bulk re-publish boards wait for the owner;
 *  - Sahaj Software and The Behavioural Insights Team apply on Greenhouse's EU host, so they are carried as eu~ boards;
 *  - nothing is repointed, renamed or removed, and RETIRED_TWIN_KEYS is unchanged.
 * The catalogue grows (44,823 -> 45,179), so the high-water never blocks the orphan prune.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { JOB_SOURCES } from "../../../supabase/functions/job-board/sources";
import { JOB_SOURCES as COPY } from "../../../supabase/functions/layoff-filings/board-sources";
import { APPENDED_127, as126 } from "./as126";
import { APPENDED_128, as127 } from "./as127";
import { APPENDED_133, as128 } from "./as128";
import { APPENDED_138 } from "./as137";
import { APPENDED_139 } from "./as138";
import { as124 } from "./as124";
import { CATALOG } from "../helpers/catalog";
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
  bytes: { sourcesBefore: number; sourcesAfter: number; uploadBefore: number; uploadAfter: number; trigger: number };
  requests: Record<string, number>;
  repointed: unknown[];
  retiredTwinKeysAdded: string[];
  appended: Board[];
  notAdded: Array<{ key: string; why: string }>;
  ownerDecides: string[];
};
const ROOT = resolve(__dirname, "../../..");
const FX = JSON.parse(readFileSync(resolve(__dirname, "../fixtures/board-1230-free-jobs-search-r6.json"), "utf8")) as Fx;
const INDEX = readFileSync(resolve(ROOT, "supabase/functions/job-board/index.ts"), "utf8");
const LAYOFF_INDEX = readFileSync(resolve(ROOT, "supabase/functions/layoff-filings/index.ts"), "utf8");
const listOf = (name: string) => [...(new RegExp(`const ${name}: readonly string\\[\\] = \\[([\\s\\S]*?)\\];`).exec(INDEX)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1]);
const key = (s: { source: string; token: string }) => `${s.source}:${s.token}`;
const BY_KEY = new Map(JOB_SOURCES.map((s) => [key(s), s]));
/** .128 (free jobs search R7) appends 16 boards after .127's last: the catalogue as .127 left it is judged here. */
const AT127 = as127(as128(JOB_SOURCES));
const CATALOG_127 = CATALOG.slice(0, CATALOG.length - APPENDED_128.length - APPENDED_133.length - APPENDED_138.length - APPENDED_139.length);
const AT126 = as126(AT127);
const vendorOf = (k: string) => k.slice(0, k.indexOf(":"));
const tokenOf = (k: string) => k.slice(k.indexOf(":") + 1);
const bare = (t: string) => t.toLowerCase().replace(/^eu~/, "");
const why = (k: string) => FX.notAdded.find((n) => n.key === k)?.why ?? "";
const seq = (b: string) => Number(/\.(\d+)$/.exec(b)?.[1]);
/** The vendors the legal ledger leaves clear for reading without permission (the round's brief). */
const CLEARED = new Set(["greenhouse", "ashby", "lever", "jazzhr", "bamboohr"]);
const VENDOR_HOST: Record<string, RegExp> = { ashby: /^jobs\.ashbyhq\.com$/, lever: /^jobs\.lever\.co$/, jazzhr: /\.applytojob\.com$/, bamboohr: /\.bamboohr\.com$/ };
/** sha256 of JSON.stringify(JOB_SOURCES) for .127, taken under Deno (status publishes its first 16 hex as catalogDigest). */
const DUMP_127 = { boards: 45_179, sha256: "924be033da6eb7d33759588ef98f80c3327ae997fb5081e82cd276c22f6b94af" };

describe(".127 is .126 with the fixture's appends and nothing else", () => {
  it("undone, it is exactly .126 (= .125's boards), and .124 under that", () => {
    expect(AT126.length).toBe(FX.base.catalogSize);
    expect(key(AT126.at(-1)!)).toBe(FX.base.appendedAfter);
    expect(() => as124(AT126)).not.toThrow();
    // build-version-guard's catalogue fingerprint of .125/.126 (its PINNED.catalogHash before this round): every
    // other row, its place and every field it is read by, is exactly as .126 left it.
    const h = createHash("sha256");
    AT126.forEach((e, i) => {
      const x = e as typeof e & { pages?: number; agency?: boolean; host?: string };
      h.update(JSON.stringify([i, x.name, x.source, x.token, x.pages ?? null, x.agency ?? false, ...(x.host ? [x.host] : [])]));
      h.update("\n");
    });
    expect(h.digest("hex").slice(0, 16)).toBe("4be904129e963e68");
  });

  it("the whole catalogue decodes to .127's dump, the digest the verify section expects", () => {
    expect(AT127.length).toBe(DUMP_127.boards);
    expect(createHash("sha256").update(JSON.stringify(AT127)).digest("hex")).toBe(DUMP_127.sha256);
    const vd = readFileSync(resolve(ROOT, "scripts/verify-deploy.d/99zzzzzzzzzzzzzzzzzzzzzzzzz-freejobs1230r6.sh"), "utf8");
    expect(vd).toContain(`VDFJ6_DIGEST_127=${DUMP_127.sha256.slice(0, 16)}`);
    expect(vd).toContain("board-1230-free-jobs-search-r6.json");
  });

  it("the sizes add up, the catalogue grows, and no key is carried twice", () => {
    expect(FX.build).toBe("2026-09-09.127");
    const built = /const BUILD_VERSION = "([^"]+)"/.exec(INDEX)?.[1] ?? "";
    expect(built.startsWith("2026-09-09.") && seq(built) >= seq(FX.build), built).toBe(true);
    const layoff = /export const BUILD_VERSION = "([^"]+)"/.exec(LAYOFF_INDEX)?.[1] ?? "";
    expect((layoff.startsWith("2026-12-30.") && seq(layoff) >= 6) || layoff > "2026-12-31", // a later day's copy (2027-01-01.1, board .135) carries it too
       `layoff-filings ships the copy as ${layoff}`).toBe(true);
    expect(AT127.length).toBe(FX.catalogue.after);
    expect(FX.catalogue.before).toBe(FX.base.catalogSize);
    expect(FX.catalogue.before + FX.catalogue.appended).toBe(FX.catalogue.after);
    expect(FX.appended.length).toBe(FX.catalogue.appended);
    expect(FX.catalogue.after).toBeGreaterThan(FX.catalogue.before);
    expect(new Set(JOB_SOURCES.map((s) => `${s.source}:${s.token.toLowerCase()}`)).size).toBe(JOB_SOURCES.length);
    expect(FX.repointed).toEqual([]);
    expect(FX.retiredTwinKeysAdded).toEqual([]);
  });

  it("layoff-filings carries the same catalogue", () => {
    expect(COPY.map((s) => [key(s), s.name, (s as { agency?: boolean }).agency ?? false])).toEqual(
      JOB_SOURCES.map((s) => [key(s), s.name, (s as { agency?: boolean }).agency ?? false]),
    );
  });

  it("the re-read met no 429 and no challenge, and read no host the round may not", () => {
    expect(Object.keys(FX.requests).length).toBeGreaterThan(0);
    for (const k of Object.keys(FX.requests)) expect(k, k).not.toMatch(/ 429|challenge/);
    for (const k of Object.keys(FX.requests)) {
      expect(k, `${k}: a host round 6 does not read`).toMatch(/^(greenhouse\.io|ashbyhq\.com|lever\.co|applytojob\.com|bamboohr\.com) /);
    }
  });

  it("the bytes: about 30 a board, recorded before and after, and the upload stays under the trigger", () => {
    const now = statSync(resolve(ROOT, "supabase/functions/job-board/sources.ts")).size;
    // .128 (free jobs search R7) appends after .127, so sources.ts has grown past the size .127 recorded.
    expect(now, "sources.ts is at least the size the fixture recorded").toBeGreaterThanOrEqual(FX.bytes.sourcesAfter);
    const grew = FX.bytes.sourcesAfter - FX.bytes.sourcesBefore;
    expect(grew).toBeGreaterThan(0);
    expect(grew / FX.appended.length, "a packed board costs name + token + 4 bytes").toBeLessThan(40);
    expect(FX.bytes.uploadAfter - FX.bytes.uploadBefore, "nothing but sources.ts grew in job-board/** + _shared/**").toBe(grew);
    expect(FX.bytes.uploadAfter).toBeLessThan(FX.bytes.trigger);
    expect(FX.bytes.trigger).toBe(4_440_000);
  });
});

describe("the appends", () => {
  it("are the last boards, in the fixture's order, under the fixture's names", () => {
    expect(APPENDED_127.length).toBe(356);
    expect(AT127.slice(-FX.appended.length).map(key)).toEqual(FX.appended.map((a) => a.key));
    for (const a of FX.appended) {
      const s = BY_KEY.get(a.key)!;
      expect(s.name, a.key).toBe(a.name);
      expect(s.name.trim(), `${a.key}: no stray space`).toBe(s.name);
      expect(Object.keys(s).sort(), `${a.key}: no host or pages; the agency flag only where the fixture says`).toEqual(
        a.agency ? ["agency", "name", "source", "token"] : ["name", "source", "token"],
      );
      expect(a.total, `${a.key} had open roles at the re-read`).toBeGreaterThan(0);
      expect(a.nameEvidence, a.key).toMatch(/https:\/\//);
      expect(a.gates, a.key).toEqual({ sameDayShare: a.inWindow === null ? "n/a (undated)" : "pass", noRealRoles: "pass" });
    }
  });

  it("packed in .126's raw form, the two agencies last as labelled object rows; no other append is one", () => {
    const tail = CATALOG_127.slice(-FX.appended.length);
    expect(tail.map((e) => `${e.source}:${e.token}`)).toEqual(FX.appended.map((a) => a.key));
    expect(tail.filter((e) => e.form === "object").map((e) => `${e.source}:${e.token}`)).toEqual(["greenhouse:egineering", "jazzhr:techstrasolutions"]);
    expect(FX.appended.slice(-2).map((a) => a.key)).toEqual(["greenhouse:egineering", "jazzhr:techstrasolutions"]);
    expect(BY_KEY.get("greenhouse:egineering")).toEqual({ name: "E-gineering", source: "greenhouse", token: "egineering", agency: true });
    expect(BY_KEY.get("jazzhr:techstrasolutions")).toEqual({ name: "Techstra Solutions", source: "jazzhr", token: "techstrasolutions", agency: true });
    expect(FX.appended.filter((a) => a.agency).map((a) => a.key)).toEqual(["greenhouse:egineering", "jazzhr:techstrasolutions"]);
  });

  it("are on cleared vendors only; a dated feed states its window, an undated list says so", () => {
    for (const a of FX.appended) {
      const v = vendorOf(a.key);
      expect(CLEARED.has(v), a.key).toBe(true);
      if (v === "jazzhr" || v === "bamboohr") expect(a.inWindow, a.key).toBeNull();
      else expect(a.inWindow, a.key).toBeGreaterThanOrEqual(0);
      expect(a.applyHosts.length, `${a.key}: the read saw where its rows apply`).toBeGreaterThan(0);
      if (VENDOR_HOST[v]) for (const h of a.applyHosts) expect(h, a.key).toMatch(VENDOR_HOST[v]);
      // A staging or sandbox apply host sends seekers to a page that is not the employer's live one (Iron Bow, review).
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

  it("round 5's 25 bulk re-publishes, Warner Music Group and Iron Bow Technologies wait for the owner", () => {
    expect(FX.ownerDecides.length).toBe(27);
    expect(FX.ownerDecides.slice(-2)).toEqual(["lever:wmg", "greenhouse:ironbowtechnologies"]);
    for (const k of FX.ownerDecides) {
      expect(BY_KEY.has(k), k).toBe(false);
      expect(why(k), k).toMatch(k === "lever:wmg" ? /same employer/ : k === "greenhouse:ironbowtechnologies" ? /sandbox/ : /bulk re-publish/);
      expect(why(k), k).toMatch(/owner/i);
    }
  });

  it("the same employer is not carried twice: the twins round 5's review and round 6 found stay out", () => {
    // lever:wmg is Warner Music Group, whose Workday sites the catalogue carries.
    expect(BY_KEY.get("workday:wmg~wd1~WMGUS")?.source).toBe("workday");
    for (const k of ["lever:wmg", "ashby:level-ai", "ashby:quadric", "greenhouse:propiolanguageservices", "ashby:hashgraph"]) {
      expect(BY_KEY.has(k), k).toBe(false);
      expect(why(k), k).toMatch(/same employer/);
    }
    expect(BY_KEY.get("lever:levelai")?.name).toBe("Levelai");
    // Global Fishing Watch's carried RFP board is a second (empty at the read) board; its jobs board joins.
    expect(BY_KEY.get("greenhouse:globalfishingwatchrfp")?.name).toBe("Global Fishing Watch RFP");
    expect(BY_KEY.get("greenhouse:globalfishingwatch")?.name).toBe("Global Fishing Watch");
  });

  it("Sahaj Software and The Behavioural Insights Team are carried on Greenhouse's EU host; no append is another's US/EU twin", () => {
    for (const k of ["greenhouse:eu~sahajsoftware", "greenhouse:eu~thebehaviouralinsightsteam"]) {
      expect(FX.appended.find((a) => a.key === k)?.applyHosts, k).toEqual(["job-boards.eu.greenhouse.io"]);
      expect(BY_KEY.has(k.replace("eu~", "")), k).toBe(false);
    }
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
    for (const s of AT126) {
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

  it("nothing in notAdded is carried, here or in an earlier round's fixture", () => {
    for (const n of FX.notAdded) expect(BY_KEY.has(n.key), n.key).toBe(false);
    const earlier = new Set<string>();
    for (const f of ["board-1230-startup-corporate.json", "board-1230-startup-corporate-r3.json", "board-1230-free-jobs-search-r3.json"]) {
      const d = JSON.parse(readFileSync(resolve(__dirname, "../fixtures", f), "utf8")) as { notAdded?: Array<{ key: string }> };
      for (const n of d.notAdded ?? []) earlier.add(n.key.toLowerCase());
    }
    for (const a of FX.appended) expect(earlier.has(a.key.toLowerCase()), a.key).toBe(false);
  });

  it("names are the feed's or the employer's: no legal suffix, no raw slug, and the hand-checked ones hold", () => {
    for (const a of FX.appended) {
      expect(a.name, a.key).not.toMatch(/\b(Inc|LLC|Ltd|Limited|Corporation|Corp|GmbH|plc)\.?$/i);
      const t = tokenOf(a.key);
      const slug = (a.name === t || a.name === t.split(".")[0]) && a.name === a.name.toLowerCase();
      expect(slug, `${a.key}: a raw slug as a name (the ratchet in source-catalog-invariants)`).toBe(false);
    }
    const name = (k: string) => BY_KEY.get(k)?.name;
    expect(name("jazzhr:actnano")).toBe("Actnano");
    expect(name("ashby:wanbridge")).toBe("Wan Bridge");
    expect(name("greenhouse:spotinc")).toBe("Spot Freight");
    expect(name("ashby:0x")).toBe("0x Labs");
    expect(name("lever:restor3d")).toBe("Restor3D");
    expect(name("greenhouse:rga")).toBe("R/GA");
    expect(name("greenhouse:magnamarketing")).toBe("Magna Tech");
    expect(name("greenhouse:ndhcpa")).toBe("Prosperity Partners");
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
