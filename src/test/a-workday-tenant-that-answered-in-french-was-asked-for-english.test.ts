// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import ts from "typescript";
import * as requestHeaders from "../../supabase/functions/job-board/request-headers";
import { ChallengeLog, isChallenge } from "../../supabase/functions/job-board/vendor-outage";

/**
 * A WORKDAY TENANT THAT ANSWERED IN FRENCH WAS ASKED FOR ENGLISH.
 *
 * Review of S8-003 (2026-10-10). The first fix sent `Accept-Language: en-US`
 * to every *.myworkdayjobs.com tenant, not only to the ones that refuse the
 * runtime's `*` with HTTP 500. Read from their public CXS lists that day,
 * first 20 postings, `*` against en-US: desjardins~wd10~desjardins changed
 * 20/20 titles ('Conseiller ou conseillère, Gouvernance de l'IA' -> 'Senior
 * Advisor, Data governance'), cbcrc~wd3~CBC_Radio-Canada_Jobs 10/20,
 * cdpq~wd10~CDPQ every externalPath (apply_url is built from it). What the
 * board stores was read under `*`, so the first visit would have rewritten
 * those rows and logged each rewrite as an employer edit.
 *
 * This runs the SHIPPED fetchWithTimeout (lifted from index.ts, with whatever
 * request-headers.ts exports) against stand-in tenants. Only the network
 * address is redirected; the host the language is decided from is the
 * tenant's own.
 *
 * THE STAND-INS ARE THE MEASURED TENANTS (S8-003, n1433). Read 2026-11-01:
 * 52 of the 53 Workday boards the 2026-10-25 corpus logged as HTTP 500
 * (Truist, Geico, WVU Medicine UHA and WVUH, 7-Eleven, Wawa, Nordstrom,
 * Signet, Red Robin...) answer the runtime's `*` with 500 ONLY on the list's
 * first page, the one that carries the facets, and with 200 at offset 20,
 * byte-identical to their en-US answer; 7-Eleven also refuses `*` past its
 * last page (where Workday serves the first page again). The old stand-in
 * refused every page, so the shipped rule passed it while every real one
 * failed: a chunk-mate's 200 under `*` vetoed the first page's English retry
 * on every visit. Desjardins, CBC/Radio-Canada and CDPQ answer the first page
 * under `*` (200), so the rule never reaches them.
 */
const FN = readFileSync(resolve(__dirname, "../../supabase/functions/job-board/index.ts"), "utf8");

function lifted(name: string): string {
  const at = FN.search(new RegExp(`\\n(?:async )?function ${name}\\(`));
  expect(at, `${name} not found in job-board/index.ts`).toBeGreaterThan(-1);
  const src = FN.slice(at + 1, FN.indexOf("\n}\n", at) + 2);
  return ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
}
const constOf = (name: string): number => Number(new RegExp(`\\nconst ${name} = ([0-9_]+);`).exec(FN)![1].replace(/_/g, ""));

type Tenant = (lang: string, nth: number, offset: number) => { status: number; title?: string; delayMs?: number };
const FRENCH = "Conseiller ou conseillère, Gouvernance de l’IA";
const ENGLISH = "Senior Advisor, Data governance";
const bilingual: Tenant = (lang) => ({ status: 200, title: lang.startsWith("en") ? ENGLISH : FRENCH });
// Refuses `*` on the list's first page (the facets) and nowhere else (Truist, Geico, WVU Medicine).
const facetRefuser: Tenant = (lang, _nth, offset) => (!lang.startsWith("en") && offset === 0 ? { status: 500 } : { status: 200, title: "Teller" });
// 7-Eleven: the first page, and offset 40 past its 21 postings, refuse `*`.
const sevenEleven: Tenant = (lang, _nth, offset) => (!lang.startsWith("en") && (offset === 0 || offset === 40) ? { status: 500 } : { status: 200, title: "Team Member" });
// Answers its default, then one passing 500, then its default again.
const flaky: Tenant = (lang, nth, offset) => (nth === 2 ? { status: 500 } : bilingual(lang, nth, offset));
// Its very first answer, in a fresh isolate, is a passing 500 (review 2026-10-10).
const coldBlip: Tenant = (lang, nth, offset) => (nth === 1 ? { status: 500 } : bilingual(lang, nth, offset));
// Refuses its default for the second page of a chunk, and answers that refusal
// after the first page's 200 has landed; answers every page in English.
const oneBadPage: Tenant = (lang, nth, offset) =>
  (!lang.startsWith("en") && offset === 20 ? { status: 500, delayMs: 80 } : bilingual(lang, nth, offset));
const TENANTS: Record<string, Tenant> = {
  "desjardins.wd10.myworkdayjobs.com": bilingual,
  "cbcrc.wd3.myworkdayjobs.com": bilingual,
  "truist.wd1.myworkdayjobs.com": facetRefuser,
  "geico.wd1.myworkdayjobs.com": facetRefuser,
  "wvumedicine.wd1.myworkdayjobs.com": facetRefuser,
  "7eleven.wd3.myworkdayjobs.com": sevenEleven,
  "cdpq.wd10.myworkdayjobs.com": flaky,
  "bbva.wd3.myworkdayjobs.com": coldBlip,
  "hydroquebec.wd3.myworkdayjobs.com": oneBadPage,
  "bnc.wd3.myworkdayjobs.com": flaky,
};

let server: Server;
let origin = "";
const seen = new Map<string, string[]>();
const asked = (host: string) => seen.get(host) ?? [];

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      const [, host] = /^\/([^/]+)/.exec(req.url ?? "/") ?? [];
      const lang = String(req.headers["accept-language"] ?? "*");
      const log = seen.get(host) ?? [];
      log.push(lang);
      seen.set(host, log);
      let offset = 0;
      try { offset = Number((JSON.parse(body) as { offset?: number }).offset ?? 0); } catch { /* a GET has no body */ }
      const answer = (TENANTS[host] ?? bilingual)(lang, log.length, offset);
      setTimeout(() => {
        res.writeHead(answer.status, { "content-type": "application/json" });
        res.end(JSON.stringify(answer.status === 200 ? { total: 1, jobPostings: [{ title: answer.title, externalPath: "/job/x_R1" }] } : { errorCode: "HTTP_500" }));
      }, answer.delayMs ?? 0);
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

/** The shipped fetchWithTimeout, sending every request to the stand-in with the tenant's host in the path. */
function shippedFetch(): (url: string, init?: RequestInit) => Promise<Response> {
  const names: Record<string, unknown> = {
    ...requestHeaders,
    fetch: (url: string, init?: RequestInit) => globalThis.fetch(url.replace(/^https:\/\/([^/]+)/, `${origin}/$1`), init),
    FETCH_TIMEOUT_MS: constOf("FETCH_TIMEOUT_MS"),
    MAX_RESPONSE_BYTES: constOf("MAX_RESPONSE_BYTES"),
    OVERSIZE_MARKER: "OVERSIZE_BODY",
    BODY_LATE_MARKER: /\nconst BODY_LATE_MARKER = "([^"]+)";/.exec(FN)?.[1] ?? "",
    hostSlot: async () => true, // item 18's host gate: Workday hosts are not paced
    CHALLENGES: new ChallengeLog(), isChallenge, // breaker-1219: noteChallenge's log
  };
  const src = ["discardBody", "boundBody", "bodyDeadline", "fetchWithTimeout", "peekText", "noteChallenge"]
    .filter((n) => new RegExp(`\\n(?:async )?function ${n}\\(`).test(FN))
    .map(lifted)
    .join("\n");
  const keys = Object.keys(names);
  return new Function(...keys, `${src}\nreturn fetchWithTimeout;`)(...keys.map((k) => names[k]));
}

const LIST_INIT = {
  method: "POST",
  headers: { "Content-Type": "application/json", Accept: "application/json" },
  body: JSON.stringify({ limit: 20, offset: 0, searchText: "", appliedFacets: {} }),
};
const list = (tenant: string, site: string) => `https://${tenant}/wday/cxs/${tenant.split(".")[0]}/${site}/jobs`;
const title = async (res: Response) => ((await res.json()) as { jobPostings: Array<{ title: string }> }).jobPostings[0].title;

describe("a Workday tenant is read in the language it answers by default", () => {
  it("Desjardins' list comes back in the French the board stored, asked once, never in English", async () => {
    const res = await shippedFetch()(list("desjardins.wd10.myworkdayjobs.com", "desjardins"), LIST_INIT);
    expect(res.status).toBe(200);
    expect(await title(res), `the tenant was asked ${JSON.stringify(asked("desjardins.wd10.myworkdayjobs.com"))}`).toBe(FRENCH);
    expect(asked("desjardins.wd10.myworkdayjobs.com")).toEqual(["*"]);
  });

  it("a bilingual tenant's posting detail is not switched to English either", async () => {
    const res = await shippedFetch()("https://cbcrc.wd3.myworkdayjobs.com/wday/cxs/cbcrc/CBC_Radio-Canada_Jobs/job/Montreal/Mediathecaire_R1");
    expect(await title(res)).toBe(FRENCH);
    expect(asked("cbcrc.wd3.myworkdayjobs.com")).toEqual(["*"]);
  });

  it("an English-only tenant that refuses the default is asked in English, and the rest of its site goes straight there", async () => {
    const fetch = shippedFetch();
    const first = await fetch(list("truist.wd1.myworkdayjobs.com", "careers"), LIST_INIT);
    expect(first.status, "the 500 the runtime's '*' drew was not retried").toBe(200);
    expect(await title(first)).toBe("Teller");
    expect(asked("truist.wd1.myworkdayjobs.com")).toEqual(["*", "*", requestHeaders.WORKDAY_ACCEPT_LANGUAGE]);
    const detail = await fetch("https://truist.wd1.myworkdayjobs.com/wday/cxs/truist/careers/job/Charlotte/Teller_R1");
    expect(detail.status).toBe(200);
    await detail.body?.cancel();
    expect(asked("truist.wd1.myworkdayjobs.com").slice(3), "the site's refusal was paid again").toEqual([requestHeaders.WORKDAY_ACCEPT_LANGUAGE]);
  });

  it("a tenant seen answering the default is not re-read in English after one passing 500", async () => {
    const fetch = shippedFetch();
    const page2 = { ...LIST_INIT, body: JSON.stringify({ limit: 20, offset: 20, searchText: "", appliedFacets: {} }) };
    const ok = await fetch(list("cdpq.wd10.myworkdayjobs.com", "CDPQ"), LIST_INIT);
    expect(await title(ok)).toBe(FRENCH);
    const blip = await fetch(list("cdpq.wd10.myworkdayjobs.com", "CDPQ"), page2);
    expect(blip.status).toBe(500);
    await blip.body?.cancel();
    expect(asked("cdpq.wd10.myworkdayjobs.com")).toEqual(["*", "*"]);
  });

  it("a passing 500 on the facet page of a tenant seen answering the default is asked again in that language, never in English", async () => {
    const host = "bnc.wd3.myworkdayjobs.com";
    const fetch = shippedFetch();
    expect(await title(await fetch(list(host, "BNC"), LIST_INIT))).toBe(FRENCH);
    const again = await fetch(list(host, "BNC"), LIST_INIT);
    expect(again.status, "one passing 500 failed the read").toBe(200);
    expect(await title(again)).toBe(FRENCH);
    expect(asked(host)).toEqual(["*", "*", "*"]);
  });

  it("a bilingual tenant whose first answer in a fresh isolate is a passing 500 is asked in its own language again, never in English", async () => {
    const host = "bbva.wd3.myworkdayjobs.com";
    const fetch = shippedFetch();
    const res = await fetch(list(host, "BBVA"), LIST_INIT);
    expect(res.status).toBe(200);
    expect(await title(res), `one 500 switched the site to English: asked ${JSON.stringify(asked(host))}`).toBe(FRENCH);
    const detail = await fetch("https://bbva.wd3.myworkdayjobs.com/wday/cxs/bbva/BBVA/job/Madrid/Gestor_R1");
    expect(await title(detail)).toBe(FRENCH);
    expect(asked(host)).toEqual(["*", "*", "*"]);
  });

  it("a page refused while its chunk-mate was answered in the tenant's own language stays a failed read, and the site stays in that language", async () => {
    const host = "hydroquebec.wd3.myworkdayjobs.com";
    const fetch = shippedFetch();
    const page = (n: number) => ({ ...LIST_INIT, body: JSON.stringify({ limit: 20, offset: n * 20, searchText: "", appliedFacets: {} }) });
    // fetchWorkday sends a chunk's pages together (WORKDAY_CHUNK).
    const [p0, p1] = await Promise.all([fetch(list(host, "Emplois"), page(0)), fetch(list(host, "Emplois"), page(1))]);
    expect(await title(p0)).toBe(FRENCH);
    expect(p1.status, "the refused page came back in English beside a French one").toBe(500);
    await p1.body?.cancel();
    const detail = await fetch("https://hydroquebec.wd3.myworkdayjobs.com/wday/cxs/hydroquebec/Emplois/job/Montreal/Monteur_R1");
    expect(await title(detail), "the rest of the site was read in English after one page's refusal").toBe(FRENCH);
    expect(asked(host)).not.toContain(requestHeaders.WORKDAY_ACCEPT_LANGUAGE);
  });

  it("a tenant whose facet page refuses the default is read on that page in English while its chunk-mates answer in the default (as fetchWorkday sends a chunk)", async () => {
    const host = "wvumedicine.wd1.myworkdayjobs.com";
    const fetch = shippedFetch();
    const page = (n: number) => ({ ...LIST_INIT, body: JSON.stringify({ limit: 20, offset: n * 20, searchText: "", appliedFacets: {} }) });
    const chunk = await Promise.all([0, 1, 2, 3].map((n) => fetch(list(host, "UHA"), page(n))));
    expect(chunk.map((r) => r.status), "the first page failed and failed the whole visit").toEqual([200, 200, 200, 200]);
    for (const r of chunk) expect(await title(r)).toBe("Teller");
    expect(asked(host).filter((l) => l === requestHeaders.WORKDAY_ACCEPT_LANGUAGE), "only the refused facet page is asked in English").toHaveLength(1);
  });

  it("7-Eleven's first two pages (its 21 postings) are read in a fresh isolate, its first page in English", async () => {
    const host = "7eleven.wd3.myworkdayjobs.com";
    const fetch = shippedFetch();
    const page = (n: number) => ({ ...LIST_INIT, body: JSON.stringify({ limit: 20, offset: n * 20, searchText: "", appliedFacets: {} }) });
    const [p0, p1] = await Promise.all([0, 1].map((n) => fetch(list(host, "7eleven"), page(n))));
    expect([p0.status, p1.status]).toEqual([200, 200]);
    expect(await title(p0)).toBe("Team Member");
    await p1.body?.cancel();
    expect(asked(host)).toEqual(expect.arrayContaining(["*", requestHeaders.WORKDAY_ACCEPT_LANGUAGE]));
  });

  it("a caller that names its own language keeps it, and another vendor is left to the runtime", async () => {
    const fetch = shippedFetch();
    const own = await fetch(list("geico.wd1.myworkdayjobs.com", "External"), {
      ...LIST_INIT, headers: { ...LIST_INIT.headers, "Accept-Language": "fr-FR" },
    });
    await own.body?.cancel();
    expect(asked("geico.wd1.myworkdayjobs.com")).toEqual(["fr-FR"]);
    const other = await fetch("https://boards-api.greenhouse.io/v1/boards/acme/jobs");
    await other.body?.cancel();
    expect(asked("boards-api.greenhouse.io")).toEqual(["*"]);
  });
});
