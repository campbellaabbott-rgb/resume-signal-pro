// @vitest-environment node
/**
 * A RECRUITEE POSTING'S APPLICATION FORM IS READ FROM ITS OWN OFFER PAGE (free jobs search R11; job-board
 * 2026-09-09.136 (was .132), public-api 2026-12-31.1, agent-mcp 2026-12-31.3; src/test/fixtures/board-1231-free-jobs-search-r11.json).
 *
 * Recruitee's keyless /api/offers/{id} answers 401 from 2027-02-10. Both detail readers (job-board's
 * application-questions action and _shared/application-form.ts, which public-api /v1 and agent-mcp apply_myself use)
 * read it today. They now read _shared/recruitee-offer.ts: the offer's own page /o/{slug}, whose PublicApp data-props
 * carry appConfig.offer, and the API only when the page gives nothing and the API is not gone.
 *
 * Parity: 25 offers of 10 boards, each read on both paths on 2026-12-31 (one reader, >= 3.2 s apart, all 200): the form
 * the shared reader builds from the page equals the form it builds from the API on 25 of 25 (94 questions, the CV /
 * cover letter / photo settings), once the page's questions are put in `position` order (3 of 25 list them otherwise).
 * The fixture keeps every field the form reads; one real page head (cut where the board's offer list starts) proves the
 * stream reader on the page as served, escaped quotes and entities included.
 */
import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  decodeAttr,
  objectEnd,
  offerFromProps,
  offerSlugOf,
  readOfferProps,
  readRecruiteeOffer,
  recruiteeApiGone,
  resetRecruiteeApiGone,
  RECRUITEE_API_ENDS_AT,
} from "../../../supabase/functions/_shared/recruitee-offer";
import { readApplicationForm, type VendorForm } from "../../../supabase/functions/_shared/application-form";

type Fx = { token: string; id: string; slug: string; site: string; page: Record<string, unknown>; api: Record<string, unknown> };
const FX = JSON.parse(readFileSync(resolve(__dirname, "../fixtures/board-1231-free-jobs-search-r11.json"), "utf8")) as { offers: Fx[] };
const HEAD = readFileSync(resolve(__dirname, "../fixtures/board-1231-r11-recruitee-offer-page-head.html"), "utf8");
const TODAY = Date.parse("2026-12-31T12:00:00Z");

/** An attribute's text the way the page writes it. */
const encodeAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/'/g, "&#39;");
/** A page as Recruitee serves one: a head, then the props with the offer before a long offer list. */
function pageOf(fx: Fx, opts: { listBytes?: number } = {}): string {
  const filler = "x".repeat(opts.listBytes ?? 50_000);
  const props = { appConfig: { agreements: [], analyticsBaseUrl: "https://a.example", offer: fx.page, offerLetter: null, offers: [{ slug: "other", description: filler }], site: { name: fx.site } } };
  return `<!DOCTYPE html><html><head><title>${fx.slug}</title></head><body><div data-component="PublicApp" data-props="${encodeAttr(JSON.stringify(props))}"></div></body></html>`;
}
/** A body served in small chunks, which records whether the reader cancelled it. */
function chunked(text: string, size = 4_096): { body: ReadableStream<Uint8Array>; state: { pulled: number; cancelled: boolean } } {
  const bytes = new TextEncoder().encode(text);
  const state = { pulled: 0, cancelled: false };
  let at = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      if (at >= bytes.length) { c.close(); return; }
      const end = Math.min(bytes.length, at + size);
      c.enqueue(bytes.slice(at, end));
      state.pulled += end - at;
      at = end;
    },
    cancel() { state.cancelled = true; },
  }, { highWaterMark: 0 });
  return { body, state };
}
type Call = { url: string; init?: RequestInit };
/** A fetch over a page map and an API map, recording every call. */
function fakeFetch(pages: Record<string, () => Response>, apis: Record<string, () => Response>) {
  const calls: Call[] = [];
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    const hit = pages[url] ?? apis[url];
    return hit ? hit() : new Response("not found", { status: 404 });
  }) as typeof fetch;
  return { f, calls };
}
const html = (s: string) => () => new Response(chunked(s).body, { status: 200, headers: { "content-type": "text/html" } });
const jsonRes = (o: unknown, status = 200) => () => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
const applyUrl = (fx: Fx) => `https://${fx.token}.recruitee.com/o/${fx.slug}`;
const pageUrl = applyUrl;
const apiUrl = (fx: Fx) => `https://${fx.token}.recruitee.com/api/offers/${fx.id}`;
const ref = (fx: Fx) => ({ id: `recruitee:${fx.token}:${fx.id}`, source: "recruitee", token: fx.token, applyUrl: applyUrl(fx) });

afterEach(() => resetRecruiteeApiGone());

describe("the fixture", () => {
  it("holds the 25 offers of 10 boards read on both paths, 94 questions", () => {
    expect(FX.offers.length).toBe(25);
    expect(new Set(FX.offers.map((o) => o.token)).size).toBe(10);
    expect(FX.offers.reduce((n, o) => n + (o.api.open_questions as unknown[]).length, 0)).toBe(94);
    // Not vacuous: some page lists its questions out of position order.
    const outOfOrder = FX.offers.filter((o) => {
      const p = (o.page.openQuestions as Array<{ position: number }>).map((q) => q.position);
      return p.some((x, i) => i > 0 && x < p[i - 1]);
    });
    expect(outOfOrder.length).toBe(3);
  });
});

describe("parity: the form from the offer page equals the form from the keyless API", () => {
  for (const fx of FX.offers) {
    it(`${fx.token} ${fx.id}`, async () => {
      const fromPage = fakeFetch({ [pageUrl(fx)]: html(pageOf(fx)) }, {});
      const a = await readApplicationForm(ref(fx), { fetch: fromPage.f, now: () => TODAY });
      expect(fromPage.calls.map((c) => c.url)).toEqual([pageUrl(fx)]);
      const fromApi = fakeFetch({}, { [apiUrl(fx)]: jsonRes({ offer: fx.api }) });
      const b = await readApplicationForm(ref(fx), { fetch: fromApi.f, now: () => TODAY });
      expect(fromApi.calls.map((c) => c.url)).toEqual([pageUrl(fx), apiUrl(fx)]);
      expect(a.kind).toBe("read");
      expect(b.kind).toBe("read");
      const fa = (a as { form: VendorForm }).form;
      const fb = (b as { form: VendorForm }).form;
      expect(fa).toEqual(fb);
      expect(fa.questions.length).toBe((fx.api.open_questions as unknown[]).filter((q) => (q as { body: string }).body.trim()).length);
    });
  }
});

describe("the stream reader", () => {
  it("reads the real page head as served and stops at the offer's closing brace", async () => {
    const { body, state } = chunked(`${HEAD}${"&quot;offers&quot;:[".padEnd(400_000, "y")}"`);
    const props = await readOfferProps(body);
    expect(props).not.toBeNull();
    const fx = FX.offers.find((x) => x.id === "2842059")!;
    const o = offerFromProps(props!, { id: fx.id });
    expect(o?.id).toBe("2842059");
    expect(o?.open_questions.length).toBe(2);
    expect(state.cancelled).toBe(true);
    expect(state.pulled).toBeLessThan(HEAD.length + 10_000);
  });

  it("keeps an escaped quote and a brace inside a string in the string", () => {
    const raw = encodeAttr(JSON.stringify({ a: 'say "}{" and \\ more', b: { c: 1 } }));
    expect(objectEnd(raw, 0)).toBe(raw.length);
    expect(JSON.parse(decodeAttr(raw.slice(0, objectEnd(raw, 0))))).toEqual({ a: 'say "}{" and \\ more', b: { c: 1 } });
    expect(objectEnd(raw.slice(0, -1), 0)).toBe(-1);
  });

  it("answers null when the props end before an offer, when there is no PublicApp, and past the byte bound", async () => {
    const fx = FX.offers[0];
    const noOffer = `<div data-component="PublicApp" data-props="${encodeAttr(JSON.stringify({ appConfig: { offers: [] } }))}"></div>`;
    expect(await readOfferProps(chunked(noOffer).body)).toBeNull();
    expect(await readOfferProps(chunked("<html><body>marketing page</body></html>").body)).toBeNull();
    const late = pageOf(fx).replace('data-component="PublicApp"', `data-pad="${"z".repeat(2_000_000)}" data-component="PublicApp"`);
    expect(await readOfferProps(chunked(late, 65_536).body)).toBeNull();
  });

  it("takes only the offer the posting names: another offer's id is no form (a renamed slug still is)", () => {
    const fx = FX.offers[1];
    const raw = encodeAttr(JSON.stringify(fx.page));
    expect(offerFromProps(raw, { id: fx.id })?.id).toBe(fx.id);
    expect(offerFromProps(raw, { id: "1" })).toBeNull();
    expect(offerFromProps(encodeAttr(JSON.stringify({ ...fx.page, openQuestions: undefined })), { id: fx.id })).toBeNull();
  });
});

describe("the order and the fallback", () => {
  const fx = FX.offers.find((o) => (o.api.open_questions as unknown[]).length > 3)!;

  it("the slug comes only from the tenant's own /o/{slug} link", () => {
    expect(offerSlugOf(fx.token, applyUrl(fx))).toBe(fx.slug);
    expect(offerSlugOf(fx.token, `https://${fx.token}.recruitee.com/o/${fx.slug}/c/new`)).toBe(fx.slug);
    expect(offerSlugOf(fx.token, `https://other.recruitee.com/o/${fx.slug}`)).toBeNull();
    expect(offerSlugOf(fx.token, `http://${fx.token}.recruitee.com/o/${fx.slug}`)).toBeNull();
    expect(offerSlugOf(fx.token, `https://${fx.token}.recruitee.com/v/${fx.slug}`)).toBeNull();
    expect(offerSlugOf(fx.token, null)).toBeNull();
  });

  it("asks the API only when the page gave nothing, and never once it answered 401 or after 2027-02-10", async () => {
    const pageDown = fakeFetch({}, { [apiUrl(fx)]: jsonRes({ error: "Unauthorized" }, 401) });
    expect((await readRecruiteeOffer(fx.token, fx.id, applyUrl(fx), pageDown.f, TODAY)).kind).toBe("none");
    expect(recruiteeApiGone(fx.token, TODAY)).toBe(true);
    // Only that tenant: another tenant's API is still asked.
    expect(recruiteeApiGone("another-tenant", TODAY)).toBe(false);
    const again = fakeFetch({}, { [apiUrl(fx)]: jsonRes({ offer: fx.api }) });
    expect((await readRecruiteeOffer(fx.token, fx.id, applyUrl(fx), again.f, TODAY)).kind).toBe("none");
    expect(again.calls.map((c) => c.url)).toEqual([pageUrl(fx)]);
    resetRecruiteeApiGone();
    const late = fakeFetch({}, { [apiUrl(fx)]: jsonRes({ offer: fx.api }) });
    expect((await readRecruiteeOffer(fx.token, fx.id, applyUrl(fx), late.f, RECRUITEE_API_ENDS_AT)).kind).toBe("none");
    expect(late.calls.map((c) => c.url)).toEqual([pageUrl(fx)]);
    // The page still answers after the API's end.
    const page = fakeFetch({ [pageUrl(fx)]: html(pageOf(fx)) }, {});
    const read = await readRecruiteeOffer(fx.token, fx.id, applyUrl(fx), page.f, RECRUITEE_API_ENDS_AT);
    expect(read.kind === "offer" && read.from).toBe("page");
  });

  it("the API read follows one redirect to the same offer on a recruitee.com host, as the old read did, and no other", async () => {
    const moved = `https://${fx.token}-new.recruitee.com/api/offers/${fx.id}`;
    const api = fakeFetch({}, { [apiUrl(fx)]: () => new Response(null, { status: 301, headers: { location: moved } }), [moved]: jsonRes({ offer: fx.api }) });
    expect((await readRecruiteeOffer(fx.token, fx.id, null, api.f, TODAY)).kind).toBe("offer");
    const off = fakeFetch({}, { [apiUrl(fx)]: () => new Response(null, { status: 301, headers: { location: `https://evil.example.org/api/offers/${fx.id}` } }) });
    expect((await readRecruiteeOffer(fx.token, fx.id, null, off.f, TODAY)).kind).toBe("none");
    expect(off.calls.length).toBe(1);
  });

  it("a posting with no stored link reads the API only, as before", async () => {
    const api = fakeFetch({}, { [apiUrl(fx)]: jsonRes({ offer: fx.api }) });
    const read = await readRecruiteeOffer(fx.token, fx.id, null, api.f, TODAY);
    expect(read.kind === "offer" && read.from).toBe("api");
    expect(api.calls.map((c) => c.url)).toEqual([apiUrl(fx)]);
  });

  it("a 429 or 5xx is busy (the form reader says unreachable), a page that throws too", async () => {
    const busy = fakeFetch({ [pageUrl(fx)]: () => new Response("", { status: 503 }) }, { [apiUrl(fx)]: () => new Response("", { status: 429 }) });
    expect((await readRecruiteeOffer(fx.token, fx.id, applyUrl(fx), busy.f, TODAY)).kind).toBe("busy");
    const form = await readApplicationForm(ref(fx), { fetch: busy.f, now: () => TODAY });
    expect(form.kind).toBe("unreachable");
    const throwing = (async () => { throw new Error("reset"); }) as typeof fetch;
    expect((await readRecruiteeOffer(fx.token, fx.id, applyUrl(fx), throwing, RECRUITEE_API_ENDS_AT)).kind).toBe("busy");
  });

  it("follows one redirect to an offer page on the tenant's own domain or a renamed slug, and no other", async () => {
    const own = `https://careers.example-employer.nl/o/${fx.slug}`;
    const moved = fakeFetch({
      [pageUrl(fx)]: () => new Response(null, { status: 301, headers: { location: own } }),
      [own]: html(pageOf(fx)),
    }, {});
    const read = await readRecruiteeOffer(fx.token, fx.id, applyUrl(fx), moved.f, RECRUITEE_API_ENDS_AT);
    expect(read.kind === "offer" && read.from).toBe("page");
    expect(moved.calls.every((c) => c.init?.redirect === "manual")).toBe(true);
    const renamed = `https://${fx.token}.recruitee.com/o/${fx.slug}-renamed`;
    const slugMoved = fakeFetch({
      [pageUrl(fx)]: () => new Response(null, { status: 301, headers: { location: renamed } }),
      [renamed]: html(pageOf(fx)),
    }, {});
    expect((await readRecruiteeOffer(fx.token, fx.id, applyUrl(fx), slugMoved.f, RECRUITEE_API_ENDS_AT)).kind).toBe("offer");
    for (const location of [
      `https://10.0.0.1/o/${fx.slug}`, `https://careers.example-employer.nl/v/${fx.slug}`, `http://careers.example-employer.nl/o/${fx.slug}`,
      `https://careers.example-employer.nl:8443/o/${fx.slug}`, `https://u:p@careers.example-employer.nl/o/${fx.slug}`,
      `https://localhost./o/${fx.slug}`, `https://jobs.internal/o/${fx.slug}`, `https://box.local/o/${fx.slug}`, `https://10.0.0.1.nip.io/o/${fx.slug}`,
    ]) {
      const off = fakeFetch({ [pageUrl(fx)]: () => new Response(null, { status: 302, headers: { location } }) }, {});
      expect((await readRecruiteeOffer(fx.token, fx.id, applyUrl(fx), off.f, RECRUITEE_API_ENDS_AT)).kind, location).toBe("none");
      expect(off.calls.length, location).toBe(1);
    }
  });

  it("refuses a tenant or id that is not a plain label or number before any request", async () => {
    const none = fakeFetch({}, {});
    expect((await readRecruiteeOffer("evil.com/x", fx.id, applyUrl(fx), none.f, TODAY)).kind).toBe("none");
    expect((await readRecruiteeOffer(fx.token, "12;x", applyUrl(fx), none.f, TODAY)).kind).toBe("none");
    expect(none.calls).toEqual([]);
  });
});

describe("job-board's application-questions action reads the same shared offer", () => {
  it("asks readRecruiteeOffer with the stored apply_url, and no longer asks /api/offers itself", () => {
    const src = readFileSync(resolve(__dirname, "../../../supabase/functions/job-board/index.ts"), "utf8");
    const at = src.indexOf('if (source === "recruitee") {\n        // Rationale: docs/job-board-index-notes.md#n2072');
    expect(at).toBeGreaterThan(0);
    const branch = src.slice(at, src.indexOf("return json({ vendor: source, supported: true, questions, requirements, from: read.from });", at));
    expect(branch).toContain('.from("job_board_postings").select("apply_url").eq("id", id).maybeSingle()');
    expect(branch).toContain("readRecruiteeOffer(token, externalId,");
    expect(branch).not.toMatch(/api\/offers/);
    expect(src).toContain('import { readRecruiteeOffer } from "../_shared/recruitee-offer.ts";');
  });
});

describe("fetch-job-posting already outlives the API", () => {
  it("a pasted offer link whose API answers 401 falls to the page's JobPosting (title, employer, description: 25/25 on 2026-12-31)", async () => {
    const { jobPostingFromHtml } = await import("../../../supabase/functions/fetch-job-posting/extract");
    const ld = /<script type="application\/ld\+json">[\s\S]*?<\/script>/.exec(HEAD)?.[0] ?? "";
    expect(ld.length).toBeGreaterThan(100);
    const p = jobPostingFromHtml(ld);
    expect(p?.company).toBe("Cornelissen Transport B.V.");
    expect(p?.text.length).toBeGreaterThan(200);
    // A failed API read returns early only for a fence refusal; any other answer (a 401) goes on to the page.
    const handler = readFileSync(resolve(__dirname, "../../../supabase/functions/fetch-job-posting/handler.ts"), "utf8");
    expect(handler).toMatch(/r\.ok === false && \(r\.reason === "blocked_address" \|\| r\.reason === "unsupported_host" \|\| r\.reason === "not_https"\)/);
    expect(handler).toContain("const fromLd = jobPostingFromHtml(html);");
  });
});
