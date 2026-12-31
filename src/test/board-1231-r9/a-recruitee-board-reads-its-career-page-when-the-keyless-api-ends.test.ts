// @vitest-environment node
/**
 * A RECRUITEE BOARD READS ITS CAREER PAGE WHEN THE KEYLESS API ENDS (job-board 2026-09-09.130, free jobs search R9-A).
 *
 * Recruitee's keyless /api/offers answers 401 from 2027-02-10. The career page states the same offers in
 * its PublicApp data-props (round 8: counts equal on 23/23 boards; round 9: 726/726 ids on 11 boards). What
 * must hold, because each one going wrong reaches the closure log or the dates people filter by:
 *   - no id churn: the posting id is the offer's externalId, equal to the API id; the page's own id never;
 *   - the same row: every field normalizeRecruitee writes reads the same off the page (the date apart),
 *     the department and country in the SITE's language as the API states them;
 *   - no date re-stamp: a stored row keeps its stored date, a new offer takes its own page's datePosted or
 *     waits (left out, never dated today), at most DATE_READS_PER_BOARD offer pages a visit;
 *   - no huge-page blowup: the page is read as a stream to the attribute's close and the rest is cancelled
 *     unread; past the bound it is an oversize deferral;
 *   - a page it does not know fails the board, so its rows stay rather than close.
 * Fixtures: src/test/fixtures/recruitee-page (trimmed live reads of 2026-12-31), read under a fixture token.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { htmlToText, normalizeRecruitee } from "../../../supabase/functions/job-board/normalize";
import {
  API_GONE_STATUS, DATE_READS_PER_BOARD, datesFor, decodeAttr, foldParity, jobPostingDate, offersFromProps, PAGE_READING_SETTLES_AT,
  parityRow, planDates, PROPS_HEAD_BYTES, readOfferHead, readPropsAttr, RECRUITEE_API_ENDS_AT, RECRUITEE_PAGE_FROM, tombUnstoredAged,
} from "../../../supabase/functions/job-board/recruitee-page";
import { codeOf } from "../helpers/strip-comments";

const ROOT = resolve(__dirname, "../../..");
const FX = (f: string) => readFileSync(resolve(ROOT, "src/test/fixtures/recruitee-page", f), "utf8");
const T = "acme";
const SETS = ["site-language", "free-text-place", "one-language"] as const;
const INDEX = codeOf(readFileSync(resolve(ROOT, "supabase/functions/job-board/index.ts"), "utf8"));

/** A body in chunks of `size` bytes that records whether it was cancelled and how many chunks were pulled. */
function body(text: string, size: number) {
  const bytes = new TextEncoder().encode(text);
  const seen = { pulled: 0, cancelled: false, chunks: Math.ceil(bytes.length / size) };
  const stream = new ReadableStream<Uint8Array>({
    pull(c) {
      if (seen.pulled * size >= bytes.length) { c.close(); return; }
      c.enqueue(bytes.slice(seen.pulled * size, (seen.pulled + 1) * size));
      seen.pulled++;
    },
    cancel() { seen.cancelled = true; },
  }, { highWaterMark: 0 });
  return { stream, seen };
}
const offersOf = async (html: string) => offersFromProps(decodeAttr(await readPropsAttr(body(html, 4096).stream, 4_000_000)));

describe("the page states the API's offers", () => {
  for (const set of SETS) {
    it(`${set}: every id and every field but the date match the API's, through the real normaliser`, async () => {
      const page = await offersOf(FX(`${set}.html`));
      const api = JSON.parse(FX(`${set}.api.json`));
      const A = normalizeRecruitee(api, "Acme", T);
      const P = normalizeRecruitee({ offers: page }, "Acme", T);
      expect(P.map((j) => j.id).sort()).toEqual(A.map((j) => j.id).sort());
      expect(A.length).toBeGreaterThan(0);
      const strip = (j: Record<string, unknown>, freeText: boolean) => ({ ...j, postedAt: undefined, ...(freeText ? { location: undefined, country: undefined } : {}) });
      const byId = new Map(P.map((j) => [j.id, j]));
      for (const a of A) {
        // The one known difference: a free-text place the API carries and the page does not (n2070).
        const freeText = set === "free-text-place";
        expect(strip(byId.get(a.id) as never, freeText)).toEqual(strip(a as never, freeText));
      }
      // The description harvest reads description + requirements: the same text.
      const txt = (o: { description?: string | null; requirements?: string | null }) => htmlToText([o.description, o.requirements].filter(Boolean).join("\n")).trim();
      const apiText = new Map(api.offers.map((o: { id: number }) => [String(o.id), txt(o as never)]));
      for (const o of page) expect(txt(o)).toBe(apiText.get(String(o.id)));
    });
  }

  it("the id is externalId, never the page's own id", async () => {
    const html = FX("one-language.html");
    const raw = JSON.parse(decodeAttr(await readPropsAttr(body(html, 4096).stream, 4e6)));
    const ownIds = new Set(raw.appConfig.offers.map((o: { id: number }) => String(o.id)));
    const page = offersFromProps(JSON.stringify(raw));
    expect(page.map((o) => String(o.id))).toEqual(raw.appConfig.offers.map((o: { externalId: number }) => String(o.externalId)));
    for (const o of page) expect(ownIds.has(String(o.id))).toBe(false);
  });

  it("department and country come in the site's language, as the API names them", async () => {
    const [o] = (await offersOf(FX("site-language.html"))).filter((x) => String(x.id) === "2014217");
    expect(o.department).toBe("Transportorganisatie - Chauffeurs NL");
    expect(o.location).toBe("Oosterhout, Noord-Brabant, Nederland");
    expect(o.title).toBe("Retail Distribution Driver");
  });
});

describe("a page it does not know fails the board", () => {
  const props = (appConfig: unknown) => JSON.stringify({ appConfig });
  const offer = { status: "published", externalId: 7, slug: "a-role", translations: { en: { title: "Role" } }, primaryLangCode: "en" };
  it("a published offer with no externalId, or no slug, throws; an unpublished one is skipped", () => {
    expect(() => offersFromProps(props({ offers: [{ ...offer, externalId: undefined }] }))).toThrow(/externalId/);
    expect(() => offersFromProps(props({ offers: [{ ...offer, externalId: "x7" }] }))).toThrow(/externalId/);
    expect(() => offersFromProps(props({ offers: [{ ...offer, slug: "" }] }))).toThrow(/slug/);
    expect(offersFromProps(props({ offers: [{ ...offer, status: "internal" }, offer] })).map((o) => o.id)).toEqual(["7"]);
  });
  it("no appConfig, or no offers list, throws; an empty list is an empty board", () => {
    expect(() => offersFromProps(JSON.stringify({}))).toThrow(/appConfig/);
    expect(() => offersFromProps(props({ departments: [] }))).toThrow(/offers/);
    expect(offersFromProps(props({ offers: [] }))).toEqual([]);
  });
  it("a page with no PublicApp props (a switched-off site serves Recruitee's own page) throws", async () => {
    await expect(readPropsAttr(body("<html><title>Tellent Recruitee</title><body>hello</body></html>", 7).stream, 4e6)).rejects.toThrow(/no PublicApp/);
    await expect(readPropsAttr(body('<div data-component="PublicApp" data-props="{&quot;appConfig', 9).stream, 4e6)).rejects.toThrow(/truncated/);
    const head = "x".repeat(PROPS_HEAD_BYTES + 100_000);
    await expect(readPropsAttr(body(head + '<div data-component="PublicApp" data-props="{}">', 65_536).stream, 4e6)).rejects.toThrow(/page head/);
  });
});

describe("the page is read to the attribute's close and no further", () => {
  it("finds the mark across any chunk boundary and decodes the same props at every chunk size", async () => {
    const html = FX("site-language.html");
    const want = await readPropsAttr(body(html, 1 << 20).stream, 4e6);
    for (const size of [1, 7, 38, 39, 40, 1000]) expect(await readPropsAttr(body(html, size).stream, 4e6)).toBe(want);
    expect(JSON.parse(decodeAttr(want)).appConfig.offers.length).toBe(2);
  });
  it("cancels the body once the attribute closes: the page's tail is never pulled", async () => {
    const html = FX("one-language.html") + "<p>" + "tail ".repeat(200_000) + "</p>";
    const b = body(html, 4096);
    await readPropsAttr(b.stream, 4e6);
    expect(b.seen.cancelled).toBe(true);
    expect(b.seen.pulled).toBeLessThan(b.seen.chunks / 10);
  });
  it("past the bound it is an oversize deferral, and the body is cancelled", async () => {
    const big = '<div data-component="PublicApp" data-props="' + "a".repeat(300_000) + '">';
    const b = body(big, 8192);
    await expect(readPropsAttr(b.stream, 100_000)).rejects.toThrow(/^OVERSIZE_BODY page \d+ > 100000$/);
    expect(b.seen.cancelled).toBe(true);
    // index.ts reads the page under the same bound as every list body, and has no streamed form for it.
    expect(INDEX).toMatch(/readCareerPage\(s\.token, pageFetch, MAX_RESPONSE_BYTES\)/);
    expect(INDEX).toMatch(/s\.source === "recruitee" && recruiteePageMode\(s\.token\)\) return null/);
  });
  it("decodes the references a page writes, &amp; last", () => {
    expect(decodeAttr("&quot;R&amp;amp;D&quot; &lt;b&gt; it&#39;s &#x27;x&#x27; &#233;")).toBe('"R&amp;D" <b> it\'s \'x\' é');
  });
});

describe("dates: a stored row keeps its date, a new offer takes its own page's or waits", () => {
  const now = Date.parse("2027-02-05T12:00:00Z");
  const cutoff = now - 30 * 86_400_000;
  it("planDates: stored (even undated) first, then a tombstone's date, then the memo; the rest newest id first", () => {
    const ids = ["recruitee:acme:5", "recruitee:acme:9", "recruitee:acme:3", "recruitee:acme:7", "recruitee:acme:8", "recruitee:acme:11"];
    const stored = new Map([["recruitee:acme:5", { posted_at: "2027-01-20T09:00:00+00:00" }], ["recruitee:acme:9", { posted_at: null }]]);
    const tombs = new Map([
      ["recruitee:acme:3", { posted_at: "2026-10-01T00:00:00Z", aged_at: new Date(now - 86_400_000).toISOString() }],
      ["recruitee:acme:7", { posted_at: "2026-09-01T00:00:00Z", aged_at: new Date(now - 20 * 86_400_000).toISOString() }],
    ]);
    const p = planDates(ids, stored, tombs, new Map([["recruitee:acme:8", "2027-02-01"]]), now);
    expect(p.dated.get("recruitee:acme:5")).toBe("2027-01-20T09:00:00+00:00");
    expect(p.dated.has("recruitee:acme:9")).toBe(true);
    expect(p.dated.get("recruitee:acme:9")).toBeNull();
    expect(p.dated.get("recruitee:acme:3")).toBe("2026-10-01T00:00:00Z");
    expect(p.dated.get("recruitee:acme:8")).toBe("2027-02-01");
    expect(p.need).toEqual(["recruitee:acme:11"]);
    expect(p.recheck).toEqual(["recruitee:acme:7"]); // tombstoned 20 days ago: read again
  });

  /** A db the module's reads and writes run against: rows, tombstones, and every call made. */
  function fakeDb(rows: Array<{ id: string; posted_at: string | null }>, tombs: Array<{ id: string; posted_at: string | null; aged_at?: string }>, fail = "") {
    const calls: string[] = [];
    const q = (table: string) => {
      const st: { op: string; ids?: string[]; patch?: unknown; rows?: unknown[] } = { op: "select" };
      const run = () => {
        calls.push(`${st.op} ${table}${st.ids ? ` ${st.ids.length}` : ""}`);
        if (fail === table) return { data: null, error: { message: "down" } };
        if (st.op === "upsert") { for (const r of st.rows as typeof tombs) tombs.push(r); return { data: null, error: null }; }
        if (st.op === "update") return { data: null, error: null };
        if (table === "job_board_postings") return { data: rows, error: null };
        return { data: tombs.filter((t) => st.ids?.includes(t.id)), error: null };
      };
      const b: Record<string, unknown> = {
        select: () => b, eq: () => b, order: () => b, range: () => Promise.resolve(run()),
        in: (_c: string, ids: string[]) => { st.ids = ids; return Object.assign(Promise.resolve().then(run), b); },
        update: (patch: unknown) => { st.op = "update"; st.patch = patch; return b; },
        upsert: (r: unknown[]) => { st.op = "upsert"; st.rows = r; return Promise.resolve(run()); },
      };
      return b;
    };
    return { db: { from: q }, calls, tombs };
  }
  // Each test its own ids: the module remembers dates it read for the isolate's life.
  const page = (n: number, base = 100) => Array.from({ length: n }, (_, i) => ({ id: base + i, slug: `role-${base + i}` })) as never[];
  const ld = (d: string) => `<html><head><script type="application/ld+json">{"@type":"JobPosting","datePosted":"${d}"}</script></head><body>${"x".repeat(5000)}</body></html>`;

  it("datesFor: stored rows read no offer page; new ones are dated off theirs, at most the cap, the rest left out", async () => {
    const { db } = fakeDb([{ id: "recruitee:acme:100", posted_at: "2027-01-10T00:00:00+00:00" }], []);
    const asked: string[] = [];
    const fetch = async (u: string) => { asked.push(u); return new Response(ld("2027-02-04"), { status: 200 }); };
    const d = await datesFor("acme", page(15), db, fetch, cutoff, now);
    expect(asked.some((u) => u.endsWith("/o/role-100"))).toBe(false);
    expect(asked.length).toBe(DATE_READS_PER_BOARD);
    expect(asked[0]).toBe("https://acme.recruitee.com/o/role-114"); // newest first
    expect(d.get("recruitee:acme:100")).toBe("2027-01-10T00:00:00+00:00"); // never re-stamped
    expect(d.get("recruitee:acme:114")).toMatch(/^2027-02-04/);
    expect(d.size).toBe(1 + DATE_READS_PER_BOARD); // four new offers wait: no entry, so the read leaves them out
    expect([...d.values()].every((v) => v === null || !v.startsWith("2027-02-05"))).toBe(true); // nothing dated today
  });
  it("an offer page that states no date, or fails, leaves its offer out; a 429 ends the board's date reads", async () => {
    const { db } = fakeDb([], []);
    let n = 0;
    const fetch = async () => { n++; return n === 1 ? new Response("<html>no ld</html>") : new Response("", { status: 429 }); };
    const d = await datesFor("acme", page(15, 200), db, fetch, cutoff, now);
    expect(d.size).toBe(0);
    expect(n).toBe(3); // the first batch of three, then stop
  });
  it("an offer page that gave no date waits 6 h and goes after every untried offer: it cannot starve the board", async () => {
    const { db } = fakeDb([], []);
    const asked: string[] = [];
    const dateless = new Set(Array.from({ length: 10 }, (_, i) => `/o/role-${520 + i}`));
    const fetch = async (u: string) => { asked.push(u); return new Response(dateless.has(u.slice(u.indexOf("/o/"))) ? "<html>none</html>" : ld("2027-02-04")); };
    await datesFor("acme", page(30, 500), db, fetch, cutoff, now); // the ten newest state no date
    asked.length = 0;
    const d = await datesFor("acme", page(30, 500), db, fetch, cutoff, now + 60_000);
    expect(asked.some((u) => dateless.has(u.slice(u.indexOf("/o/"))))).toBe(false);
    expect(d.get("recruitee:acme:519")).toMatch(/^2027-02-04/); // the next untried offers get their turn
  });
  it("a page listing no offer while rows are stored fails the visit; an offer id is the API's number", async () => {
    const { db } = fakeDb([{ id: "recruitee:acme:1", posted_at: null }], []);
    await expect(datesFor("acme", [], db, async () => new Response(""), cutoff, now)).rejects.toThrow(/no offer listed/);
    const one = { status: "published", externalId: "0123", slug: "a", translations: {} };
    expect(offersFromProps(JSON.stringify({ appConfig: { offers: [one] } }))[0].id).toBe("123");
  });
  it("a db read that fails throws: the visit fails, nothing is guessed", async () => {
    const fetch = async () => new Response(ld("2027-02-04"));
    await expect(datesFor("acme", page(2, 300), fakeDb([], [], "job_board_postings").db, fetch, cutoff, now)).rejects.toThrow(/stored rows unread/);
    await expect(datesFor("acme", page(2, 300), fakeDb([], [], "job_board_aged_out").db, fetch, cutoff, now)).rejects.toThrow(/tombstones unread/);
  });
  it("a tombstoned offer reads no page until its recheck is due, then a still-aged date moves the stamp", async () => {
    const f = fakeDb([], [{ id: "recruitee:acme:400", posted_at: "2026-09-01T00:00:00Z", aged_at: new Date(now - 86_400_000).toISOString() }]);
    let n = 0;
    const fetch = async () => { n++; return new Response(ld("2026-09-01")); };
    const d = await datesFor("acme", page(1, 400), f.db, fetch, cutoff, now);
    expect(n).toBe(0);
    expect(d.get("recruitee:acme:400")).toBe("2026-09-01T00:00:00Z");
    const g = fakeDb([], [{ id: "recruitee:acme:400", posted_at: "2026-09-01T00:00:00Z", aged_at: new Date(now - 15 * 86_400_000).toISOString() }]);
    await datesFor("acme", page(1, 400), g.db, fetch, cutoff, now);
    expect(n).toBe(1);
    expect(g.calls).toContain("update job_board_aged_out 1");
  });
  it("tombUnstoredAged writes a tombstone only where none is, and skips what this isolate already knows", async () => {
    const f = fakeDb([], [{ id: "recruitee:acme:1", posted_at: "2026-08-01T00:00:00Z" }]);
    const wrote = await tombUnstoredAged(f.db, "acme", [["recruitee:acme:1", "2026-08-01T00:00:00Z"], ["recruitee:acme:2", "2026-08-02T00:00:00Z"]]);
    expect(wrote).toBe(1);
    expect(f.tombs.map((t) => t.id).sort()).toEqual(["recruitee:acme:1", "recruitee:acme:2"]);
    expect(await tombUnstoredAged(f.db, "acme", [["recruitee:acme:2", "2026-08-02T00:00:00Z"]])).toBe(0);
  });
  it("the ingest tombstones only aged ids it never stored, and every page read is dated through the service client", () => {
    expect(INDEX).toMatch(/agedPosted\.filter\(\(\[id\]\) => !existing\.has\(id\)\)/);
    expect(INDEX).toMatch(/const dated = await datesFor\(s\.token, offers, rdb\(\),/);
    expect(INDEX).toMatch(/if \(s\.source === "recruitee"\) return await fetchRecruitee\(s\);/);
  });
  it("an oversize career page is named so, and the slice's one stream is neither spent on it nor waited for", () => {
    expect(INDEX).toMatch(/over\[0\]\.startsWith\("OVERSIZE_BODY page"\) \? " \(career page\)" : ""/);
    expect(INDEX).toMatch(/SLIM_SPECS\[s\.source\] && !failReason\.endsWith\("\(career page\)"\)/);
  });
  it("an offer page is read only to the end of its JSON-LD", async () => {
    const b = body(ld("2026-12-29") + "<p>" + "z".repeat(400_000) + "</p>", 4096);
    const head = await readOfferHead(b.stream);
    expect(jobPostingDate(head)).toBe("2026-12-29");
    expect(b.seen.cancelled).toBe(true);
    expect(b.seen.pulled).toBeLessThan(5);
    expect(jobPostingDate('<script type="application/ld+json">{"@type":"Organization"}</script>')).toBeNull();
  });
});

describe("the switch", () => {
  it("every board reads its page a week before the API ends; a 401 or 410 switches that board at once", () => {
    expect(RECRUITEE_PAGE_FROM).toBeLessThan(RECRUITEE_API_ENDS_AT);
    expect(RECRUITEE_API_ENDS_AT - RECRUITEE_PAGE_FROM).toBe(7 * 86_400_000);
    expect([...API_GONE_STATUS].sort()).toEqual([401, 410]);
    expect(PAGE_READING_SETTLES_AT).toBeGreaterThan(RECRUITEE_API_ENDS_AT);
    expect(INDEX).toMatch(/Date\.now\(\) >= RECRUITEE_PAGE_FROM \|\| RECRUITEE_API_GONE\.has\(token\)/);
    // Any other refusal is a failed board, exactly as before: it never reads as an empty board.
    expect(INDEX).toMatch(/if \(!API_GONE_STATUS\.has\(res\.status\)\) \{\s*if \(!res\.ok\) \{ discardBody\(res\); throw new Error\(`HTTP \$\{res\.status\}`\); \}/);
  });
  it("the shadow check folds each board's id sets, and a difference counts as one", () => {
    const at = "2027-01-01T00:00:00Z";
    const same = parityRow("acme", [{ id: 1 }, { id: 2 }], [{ id: 1 }, { id: 2 }] as never, at);
    const differ = parityRow("acme2", [{ id: 1 }, { id: 3 }], [{ id: 1 }] as never, at);
    let v = foldParity(null, same);
    v = foldParity(v, differ);
    v = foldParity(v, { token: "acme3", at, unread: "HTTP 500" });
    expect({ checked: v.checked, same: v.same, differ: v.differ, unread: v.unread, since: v.since }).toEqual({ checked: 3, same: 1, differ: 1, unread: 1, since: at });
    expect(v.last[1].apiOnly).toEqual(["3"]);
  });
});
