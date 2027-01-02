// @vitest-environment node
/**
 * A BOARD ANOTHER HIRING SYSTEM ALREADY NAMES JOINS UNDER ITS OWN COMPANY KEY (job-board 2026-09-09.128,
 * layoff-filings 2026-12-30.7; free jobs search R7, plan row 6; src/test/fixtures/board-1230-free-jobs-search-r7.json).
 *
 * A company page lives at /jobs/company/<token>, every per-employer reader keys on the token, and the token was always
 * the board's own name on its hiring system. So a second employer whose board has the same name on another system
 * (Apollo.io on Ashby "apollo" beside pinpoint:apollo; Weave Communications on Ashby "weave" beside Weave, the drug
 * development company, on Greenhouse "weave") could only join by turning the carried employer's page into a two-board
 * collision page with no employer facts (src/lib/board-collisions.ts). Five rounds held 16 such boards for this.
 *
 * Board .128 gives a JobSource `board`: the name its hiring system knows it by. A board whose name another entry already
 * carries as a token is catalogued under the source-scoped company key `${board}-${source}` (posting ids, company page,
 * dedupe), and every reader asks the vendor for `board`. Nothing else moves:
 *  - every carried board keeps its token at its place, so no company page URL moves (.127 undone is .127 byte for
 *    byte), the collision list is the same 137 tokens, and no carried row gains `board`;
 *  - a scoped key is only for a real collision (another entry carries the name, case folded), never a second read of
 *    the same vendor board, and is itself carried by nothing else, case folded;
 *  - no new pair of tokens equal once case is folded (the 14 the catalogue already holds are listed and may only shrink).
 * The four Ashby boards whose names hold a space join as ordinary packed boards: the list request has sent the name
 * URL-encoded since .104 (a-spaced-ashby-token-stays-scoped.test.ts) and the key `ashby:<name with a space>` splits
 * at its first colon.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { JOB_SOURCES as LIVE_SOURCES } from "../../../supabase/functions/job-board/sources";
import { JOB_SOURCES as LIVE_COPY } from "../../../supabase/functions/layoff-filings/board-sources";
import { greenhouseApi, normalizeBambooHR, normalizeGreenhouse, vendorBoard } from "../../../supabase/functions/job-board/normalize";
import { jazzhrHost, jazzhrListUrl, normalizeJazzhr } from "../../../supabase/functions/job-board/vendors/jazzhr";
import { planResolve } from "../../../supabase/functions/job-board/id-resolve";
import { COMPANY_TOKEN_SHAPE } from "../../../supabase/functions/job-board/filters";
import { EMPLOYER_ALIASES } from "../../../supabase/functions/job-board/employer-aliases";
import { BOARD_COLLISION_ROWS } from "../../lib/board-collisions";
import { collisionRows } from "../../../scripts/board-collisions";
import { APPENDED_128, as127 } from "./as127";
import { APPENDED_133, as128 } from "./as128";
import { APPENDED_138 } from "./as137";
import { APPENDED_139 } from "./as138";
import { as126 } from "./as126";
import { CATALOG } from "../helpers/catalog";
import { codeOf } from "../helpers/strip-comments";
import { ashbyGate } from "../helpers/ashby-gate";

type Board = {
  key: string; name: string; readAs: string; total: number; inWindow: number | null; applyHosts: string[];
  board?: string; sharesBoardNameWith?: string[]; sameDayShare?: string; newest?: string; nameEvidence: string;
  gates: Record<string, string>;
};
type Fx = {
  build: string; readOn: string; scopedKey: string;
  base: { catalogSize: number; appendedAfter: string };
  catalogue: { before: number; appended: number; after: number };
  bytes: { sourcesBefore: number; sourcesAfter: number; uploadBefore: number; uploadAfter: number; trigger: number };
  requests: Record<string, number>;
  urlProof: { carriedBoards: number; tokensUnchanged: boolean; anyCarriedFieldChanged: boolean; collisionRowsBefore: number; collisionRowsAfter: number };
  repointed: unknown[]; retiredTwinKeysAdded: string[];
  appended: Board[];
  notAdded: Array<{ key: string; why: string }>;
  ownerDecides: string[];
};
const ROOT = resolve(__dirname, "../../..");
/** .133 (free jobs search R12) appends after .128's last: the catalogue as .128 left it is judged here (board-1230/as128.ts). */
const JOB_SOURCES = as128(LIVE_SOURCES);
const COPY = as128(LIVE_COPY);
const CATALOG_128 = CATALOG.slice(0, CATALOG.length - APPENDED_139.length - APPENDED_138.length - APPENDED_133.length);
const FX = JSON.parse(readFileSync(resolve(__dirname, "../fixtures/board-1230-free-jobs-search-r7.json"), "utf8")) as Fx;
const INDEX = readFileSync(resolve(ROOT, "supabase/functions/job-board/index.ts"), "utf8");
const CODE = codeOf(INDEX);
const LAYOFF_INDEX = readFileSync(resolve(ROOT, "supabase/functions/layoff-filings/index.ts"), "utf8");
const key = (s: { source: string; token: string }) => `${s.source}:${s.token}`;
const BY_KEY = new Map(JOB_SOURCES.map((s) => [key(s), s]));
const AT127 = as127(JOB_SOURCES);
const seq = (b: string) => Number(/\.(\d+)$/.exec(b)?.[1]);
type Src = (typeof JOB_SOURCES)[number];
const SCOPED = JOB_SOURCES.filter((s) => s.board !== undefined);
/** The vendors whose readers ask for `board` (listUrl, the detail, live and backfill reads, jazzhrHost). */
const BOARD_READERS = new Set(["greenhouse", "lever", "ashby", "bamboohr", "jazzhr"]);
const CLEARED = new Set(["greenhouse", "ashby", "lever", "jazzhr", "bamboohr"]);
/** sha256 of JSON.stringify(JOB_SOURCES) under Deno: .127 (round 6's dump) and .128 (round 7's). */
const DUMP_127 = { boards: 45_179, sha256: "924be033da6eb7d33759588ef98f80c3327ae997fb5081e82cd276c22f6b94af" };
const DUMP_128 = { boards: 45_195, sha256: "7519a1e69c38323c18c1814d863fc16dfdae5b8935b34878b4bc284415ab0c38" };
/** Tokens equal once case is folded, carried before .128 (each pair is two vendors' boards). May only shrink. */
const CASE_FOLDED_PAIRS_127 = [
  "accenturefederalservices", "thales", "aerovect", "baton", "firstprinciples", "genea", "securitas", "everience",
  "loxam", "wetaworkshop", "grid", "lawdepot", "inpost", "wiser",
];

describe(".128 is .127 with the fixture's appends: no carried board's company page moves", () => {
  it("undone, it is .127 byte for byte (every token, name and field at its place), and .126 under that", () => {
    expect(AT127.length).toBe(FX.base.catalogSize);
    expect(AT127.length).toBe(DUMP_127.boards);
    expect(createHash("sha256").update(JSON.stringify(AT127)).digest("hex")).toBe(DUMP_127.sha256);
    expect(key(AT127.at(-1)!)).toBe(FX.base.appendedAfter);
    expect(() => as126(AT127)).not.toThrow();
  });

  it("every carried board keeps its token, so its /jobs/company/<token> page, and none gains a vendor name", () => {
    const moved = AT127.filter((s, i) => JOB_SOURCES[i].token !== s.token || JOB_SOURCES[i].source !== s.source);
    expect(moved).toEqual([]);
    expect(AT127.filter((s) => (s as Src).board !== undefined)).toEqual([]);
    expect(FX.urlProof).toEqual({ carriedBoards: AT127.length, tokensUnchanged: true, anyCarriedFieldChanged: false, collisionRowsBefore: 137, collisionRowsAfter: 137 });
  });

  it("the whole catalogue decodes to .128's dump, the digest the verify section expects", () => {
    expect(JOB_SOURCES.length).toBe(DUMP_128.boards);
    expect(createHash("sha256").update(JSON.stringify(JOB_SOURCES)).digest("hex")).toBe(DUMP_128.sha256);
    const vd = readFileSync(resolve(ROOT, "scripts/verify-deploy.d/99zzzzzzzzzzzzzzzzzzzzzzzzzz-freejobs1230r7.sh"), "utf8");
    expect(vd).toContain(`VDFJ7_DIGEST_128=${DUMP_128.sha256.slice(0, 16)}`);
    expect(vd).toContain("board-1230-free-jobs-search-r7.json");
  });

  it("the sizes add up, the builds are bumped, and no key is carried twice", () => {
    expect(FX.build).toBe("2026-09-09.128");
    const built = /const BUILD_VERSION = "([^"]+)"/.exec(INDEX)?.[1] ?? "";
    expect(built.startsWith("2026-09-09.") && seq(built) >= seq(FX.build), built).toBe(true);
    const layoff = /export const BUILD_VERSION = "([^"]+)"/.exec(LAYOFF_INDEX)?.[1] ?? "";
    expect((layoff.startsWith("2026-12-30.") && seq(layoff) >= 7) || layoff > "2026-12-31", // a later day's copy (2027-01-01.1, board .135) carries it too
       `layoff-filings ships the copy as ${layoff}`).toBe(true);
    expect(JOB_SOURCES.length).toBe(FX.catalogue.after);
    expect(FX.catalogue.before + FX.catalogue.appended).toBe(FX.catalogue.after);
    expect(FX.appended.length).toBe(FX.catalogue.appended);
    expect(APPENDED_128).toEqual(FX.appended.map((a) => a.key));
    expect(new Set(JOB_SOURCES.map((s) => `${s.source}:${s.token.toLowerCase()}`)).size).toBe(JOB_SOURCES.length);
    expect(FX.repointed).toEqual([]);
    expect(FX.retiredTwinKeysAdded).toEqual([]);
  });

  it("layoff-filings carries the same catalogue, vendor names included", () => {
    const row = (s: Src) => [key(s), s.name, s.agency ?? false, s.board ?? null];
    expect(COPY.map(row)).toEqual(JOB_SOURCES.map(row));
  });

  it("the bytes: recorded before and after, and the upload stays under the trigger", () => {
    // .135 respelled the field separators as \v (89,260 bytes more raw source, the same boards): at least the fixture's size.
    // .137 (free jobs search R12) appends after .128 as well, so sources.ts has grown past it again.
    expect(statSync(resolve(ROOT, "supabase/functions/job-board/sources.ts")).size).toBeGreaterThanOrEqual(FX.bytes.sourcesAfter);
    expect(FX.bytes.sourcesAfter).toBeGreaterThan(FX.bytes.sourcesBefore);
    expect(FX.bytes.uploadAfter).toBeGreaterThan(FX.bytes.uploadBefore);
    expect(FX.bytes.uploadAfter).toBeLessThan(FX.bytes.trigger);
    expect(FX.bytes.trigger).toBe(4_440_000);
  });
});

describe("the collision rule, by source and token", () => {
  it("a scoped key is `${board}-${source}`, on a vendor whose readers ask for board, and passes the token shape", () => {
    expect(SCOPED.length).toBe(12);
    for (const s of SCOPED) {
      expect(BOARD_READERS.has(s.source), key(s)).toBe(true);
      expect(s.token, key(s)).toBe(`${s.board}-${s.source}`);
      expect(s.board, key(s)).not.toBe(s.token);
      expect(COMPANY_TOKEN_SHAPE.test(s.token), key(s)).toBe(true);
      expect(COMPANY_TOKEN_SHAPE.test(s.board!), key(s)).toBe(true);
      expect(Object.keys(s).sort(), key(s)).toEqual(["board", "name", "source", "token"]);
    }
  });

  it("only for a real collision: another entry carries the name, and never a second read of the same vendor board", () => {
    for (const s of SCOPED) {
      const b = s.board!.toLowerCase();
      const holders = JOB_SOURCES.filter((o) => o !== s && o.token.toLowerCase() === b);
      expect(holders.length, `${key(s)}: nothing else carries ${s.board}, so it needs no scoped key`).toBeGreaterThan(0);
      for (const o of JOB_SOURCES) {
        if (o === s || o.source !== s.source) continue;
        expect(vendorBoard(o).toLowerCase(), `${key(s)} and ${key(o)} would read the same ${s.source} board`).not.toBe(b);
      }
      const fx = FX.appended.find((a) => a.key === key(s))!;
      expect(fx.board).toBe(s.board);
      expect(fx.sharesBoardNameWith).toEqual(holders.map(key).sort());
      // Never the same employer: the carried holder is under another name (the review: one employer is never split).
      for (const o of holders) expect(o.name.toLowerCase(), `${key(s)} vs ${key(o)}`).not.toBe(s.name.toLowerCase());
    }
  });

  it("no token equals another once case is folded, beyond the 14 pairs .127 already carried", () => {
    const by = new Map<string, Set<string>>();
    for (const s of JOB_SOURCES) by.set(s.token.toLowerCase(), (by.get(s.token.toLowerCase()) ?? new Set()).add(s.token));
    const folded = [...by].filter(([, m]) => m.size > 1).map(([k]) => k);
    for (const k of folded) expect(CASE_FOLDED_PAIRS_127, `${k}: a new case-folded token pair`).toContain(k);
    for (const s of JOB_SOURCES.slice(-FX.appended.length)) expect(by.get(s.token.toLowerCase())?.size, key(s)).toBe(1);
  });

  it("the collision list is unchanged: the same 137 tokens, none of them a new board's, and the module is current", () => {
    expect(BOARD_COLLISION_ROWS.length).toBe(137);
    expect(collisionRows(JOB_SOURCES)).toEqual(BOARD_COLLISION_ROWS.map(([t, b]) => [t, b.map(([s, n]) => [s, n])]));
    expect(collisionRows(AT127)).toEqual(collisionRows(JOB_SOURCES));
    const collided = new Set(BOARD_COLLISION_ROWS.map(([t]) => t.toLowerCase()));
    for (const a of FX.appended) expect(collided.has(a.key.slice(a.key.indexOf(":") + 1).toLowerCase()), a.key).toBe(false);
    // The carried employer each scoped board shares a name with keeps its own page: not a collision row unless it was one.
    expect(collided.has("apollo")).toBe(false);
    expect(collided.has("weave")).toBe(false);
    expect(collided.has("forvismazars")).toBe(true);
  });
});

describe("every reader asks the vendor for board and keeps the token for identity", () => {
  const apollo = BY_KEY.get("ashby:apollo-ashby")!;
  const forvis = BY_KEY.get("greenhouse:forvismazars-greenhouse")!;
  const modus = BY_KEY.get("bamboohr:modus-bamboohr")!;
  const rpm = BY_KEY.get("jazzhr:rpm-jazzhr")!;

  it("vendorBoard is board for a scoped board, the token for every other", () => {
    expect(vendorBoard(apollo)).toBe("apollo");
    for (const s of AT127) expect(vendorBoard(s)).toBe(s.token);
    expect(greenhouseApi(vendorBoard(forvis))).toEqual({ host: "boards-api.greenhouse.io", token: "forvismazars" });
  });

  it("listUrl's arms ask for vendorBoard(s); no reader of these vendors builds a host or path from the bare token", () => {
    for (const arm of [
      "(greenhouseApi(vendorBoard(s)))",
      "(leverApi(vendorBoard(s)))",
      "job-board/${encodeURIComponent(vendorBoard(s))}?includeCompensation=true`",
      "`https://${vendorBoard(s)}.bamboohr.com/careers/list`",
      "normalizeGreenhouse(raw, s.name, s.token, vendorBoard(s))",
      "normalizeGreenhouse(raw as never, s.name, s.token, vendorBoard(s))",
      "normalizeBambooHR(raw, s.name, s.token, vendorBoard(s))",
    ]) expect(CODE, arm).toContain(arm);
    for (const bad of [/greenhouseApi\((?:s|src)\.token\)/, /leverApi\((?:s|src)\.token\)/, /\$\{(?:s|src|tk)\.token\}\.bamboohr\.com/, /\$\{tk\}\.bamboohr\.com/, /greenhouseApi\(tk\)/, /greenhouseApi\(token\)/]) {
      expect(bad.test(CODE), String(bad)).toBe(false);
    }
  });

  it("the Ashby list request names the vendor board, URL-encoded, and is unchanged for every other board", () => {
    const m = /s\.source === "ashby"\s*\?\s*(`https:\/\/api\.ashbyhq\.com\/posting-api\/job-board\/[^`]*`)/.exec(CODE);
    expect(m).not.toBeNull();
    const url = new Function("s", "vendorBoard", `return ${m![1]};`) as (s: Src, f: typeof vendorBoard) => string;
    expect(url(apollo, vendorBoard)).toBe("https://api.ashbyhq.com/posting-api/job-board/apollo?includeCompensation=true");
    expect(url(BY_KEY.get("ashby:Protex AI")!, vendorBoard)).toBe("https://api.ashbyhq.com/posting-api/job-board/Protex%20AI?includeCompensation=true");
    for (const s of AT127.filter((x) => x.source === "ashby")) {
      expect(url(s, vendorBoard)).toBe(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(s.token)}?includeCompensation=true`);
    }
  });

  it("a scoped board's postings carry its key in id and token, and apply on the vendor board", () => {
    const gh = normalizeGreenhouse({ jobs: [{ id: 7, title: "Consultant Tax (all genders)", absolute_url: "https://karriere-de.forvismazars.com/x?gh_jid=7", location: { name: "Berlin" } }] } as never, forvis.name, forvis.token, vendorBoard(forvis));
    expect(gh[0].id).toBe("greenhouse:forvismazars-greenhouse:7");
    expect(gh[0].token).toBe("forvismazars-greenhouse");
    const bh = normalizeBambooHR({ result: [{ id: "12", jobOpeningName: "Junior Digital Designer" }] } as never, modus.name, modus.token, vendorBoard(modus));
    expect(bh[0].id).toBe("bamboohr:modus-bamboohr:12");
    expect(bh[0].applyUrl).toBe("https://modus.bamboohr.com/careers/12");
    // An unscoped board's apply link is as it was.
    expect(normalizeBambooHR({ result: [{ id: "3", jobOpeningName: "Nurse" }] } as never, "Acme", "acme")[0].applyUrl).toBe("https://acme.bamboohr.com/careers/3");
    expect(jazzhrHost(rpm)).toBe("rpm.applytojob.com");
    expect(jazzhrListUrl(rpm)).toBe("https://rpm.applytojob.com/apply/");
    expect(jazzhrHost({ token: "acme" })).toBe("acme.applytojob.com");
    expect(normalizeJazzhr([{ id: "AbCdEf1234", url: "https://rpm.applytojob.com/apply/AbCdEf1234/x", title: "Logistics Specialist", location: "Houston, TX", department: "" }], rpm.name, rpm.token)[0].id)
      .toBe("jazzhr:rpm-jazzhr:AbCdEf1234");
  });

  it("a pasted vendor link finds the scoped board, never the other system's board of that name", () => {
    const uuid = "3cf8816c-a13f-4d84-a1f6-d38af87b6758";
    const p = planResolve(`https://jobs.ashbyhq.com/apollo/${uuid}`, JOB_SOURCES);
    expect(p.ids).toContain(`ashby:apollo-ashby:${uuid}`);
    expect(p.ids.some((id) => id.startsWith("pinpoint:"))).toBe(false);
    const sp = planResolve(`https://jobs.ashbyhq.com/Protex%20AI/${uuid}`, JOB_SOURCES);
    expect(sp.ids).toContain(`ashby:Protex AI:${uuid}`);
  });
});

describe("the four spaced Ashby boards", () => {
  const SPACED = ["ashby:Protex AI", "ashby:Trexo Robotics", "ashby:Kobalt Labs", "ashby:Ricursive Intelligence"];
  it("are packed boards the shared reader reads with their space, and their keys split at the first colon", () => {
    for (const k of SPACED) {
      const s = BY_KEY.get(k)!;
      expect(s, k).toBeDefined();
      expect(Object.keys(s).sort()).toEqual(["name", "source", "token"]);
      expect(COMPANY_TOKEN_SHAPE.test(s.token), k).toBe(true);
      expect([k.slice(0, k.indexOf(":")), k.slice(k.indexOf(":") + 1)]).toEqual(["ashby", s.token]);
      const e = CATALOG.find((x) => `${x.source}:${x.token}` === k);
      expect(e?.form, k).toBe("packed");
    }
    expect(CATALOG_128.slice(-FX.appended.length).filter((e) => e.form === "packed").map((e) => `${e.source}:${e.token}`)).toEqual(SPACED);
  });
});

describe("the appends", () => {
  it("are the last boards, in the fixture's order, under the fixture's names, and read as the fixture read them", () => {
    expect(JOB_SOURCES.slice(-FX.appended.length).map(key)).toEqual(FX.appended.map((a) => a.key));
    for (const a of FX.appended) {
      const s = BY_KEY.get(a.key)!;
      expect(s.name, a.key).toBe(a.name);
      expect(a.readAs, a.key).toBe(`${s.source}:${vendorBoard(s)}`);
      expect(a.total, `${a.key} had open roles at the re-read`).toBeGreaterThan(0);
      expect(a.nameEvidence, a.key).toMatch(/https:\/\//);
      expect(s.agency, a.key).toBeUndefined();
    }
  });

  it("are on cleared vendors only, apply on no sandbox host, and the dated ones are no bulk re-publish", () => {
    for (const a of FX.appended) {
      const v = a.key.slice(0, a.key.indexOf(":"));
      expect(CLEARED.has(v), a.key).toBe(true);
      if (v === "jazzhr" || v === "bamboohr") expect(a.inWindow, a.key).toBeNull();
      else expect(a.inWindow, a.key).toBeGreaterThanOrEqual(0);
      expect(a.applyHosts.length, a.key).toBeGreaterThan(0);
      for (const h of a.applyHosts) expect(h, `${a.key}: apply host ${h}`).not.toMatch(/sandbox|staging|hs-sites\.com|\.test$|localhost/);
      for (const g of Object.values(a.gates)) expect(g, a.key).toMatch(/^(pass|n\/a \(undated\))$/);
      if (a.inWindow === null) continue;
      const m = /^(\d+)\/(\d+) on \d{4}-\d{2}-\d{2}$/.exec(a.sameDayShare ?? "");
      expect(m, a.key).not.toBeNull();
      if (Number(m![2]) >= 3) expect(Number(m![1]) * 2, `${a.key}: ${a.sameDayShare}`).toBeLessThanOrEqual(Number(m![2]));
      expect((a.newest ?? "") >= "2025-12-31", `${a.key}: newest ${a.newest}`).toBe(true);
    }
  });

  it("the re-read met no 429 and no challenge, and read no host the round may not", () => {
    for (const k of Object.keys(FX.requests)) {
      expect(k, k).not.toMatch(/ 429|challenge/);
      expect(k).toMatch(/^(greenhouse\.io|ashbyhq\.com|lever\.co|applytojob\.com|bamboohr\.com) \d{3}$/);
    }
  });

  it("names are the feed's or the employer's: no legal suffix, no raw slug", () => {
    for (const a of FX.appended) {
      expect(a.name, a.key).not.toMatch(/\b(Inc|LLC|Ltd|Limited|Corporation|Corp|GmbH|plc)\.?$/i);
      expect(a.name === a.name.toLowerCase(), a.key).toBe(false);
      expect(a.name.trim()).toBe(a.name);
    }
  });

  it("Nectar waits: its Ashby board is the carried Nectar Social's, whose old board name answered 404", () => {
    expect(FX.ownerDecides).toEqual(["ashby:nectar"]);
    expect(BY_KEY.has("ashby:nectar")).toBe(false);
    expect(BY_KEY.has("ashby:nectar-ashby")).toBe(false);
    expect(BY_KEY.get("ashby:nectar-social")?.name).toBe("Nectar Social");
    expect(FX.notAdded.find((n) => n.key === "ashby:nectar")?.why).toMatch(/same employer.*owner/s);
  });

  it("no employer alias names an appended token or vendor board, and the boards new to Ashby ride an open gate", () => {
    const aliased = new Set(Object.values(EMPLOYER_ALIASES).flatMap((a) => a.tokens.map((t) => t.toLowerCase())));
    for (const s of JOB_SOURCES.slice(-FX.appended.length)) expect(aliased.has(s.token.toLowerCase()), key(s)).toBe(false);
    const gate = ashbyGate();
    expect(gate.why).toEqual([]);
    expect(gate.open).toBe(true);
  });
});
