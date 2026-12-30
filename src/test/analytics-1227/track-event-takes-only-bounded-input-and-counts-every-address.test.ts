/**
 * TRACK-EVENT: BOUNDED INPUT, A RATE LIMIT PER ADDRESS, ROBOTS MARKED, THE
 * REGION ANSWER, AND NOTHING SENSITIVE KEPT.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { FN_BUILD, makeHandler, MinuteLimiter, ADDRESS_MINUTE_CAP, addressOf, type RpcResult } from "../../../supabase/functions/track-event/handler";
import { MAX_BODY_CHARS, MAX_EVENTS, parseBatch, cleanProps } from "../../../supabase/functions/track-event/validate";
import { addressRegion, regionAnswer } from "../../../supabase/functions/track-event/region";
import { botVerdict } from "../../../supabase/functions/track-event/ua";

const NOW = Date.parse("2026-12-27T12:00:00Z");
const VID = "8b2f1c2e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
const SID = "1b2f1c2e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
let n = 0;
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const ev = (name = "page_view", extra: Record<string, unknown> = {}) => ({ id: id(), name, at: NOW - 1000, route: "/jobs", ...extra });
const body = (events: unknown[], ctx: Record<string, unknown> = {}) =>
  JSON.stringify({ v: 1, ctx: { visitorId: VID, sessionId: SID, consent: "automatic", sentAt: NOW, tz: "America/Chicago", lang: "en-US", screen: "1440x900", ...ctx }, events });

function harness(opts: { fail?: boolean; limited?: boolean } = {}) {
  const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const rpc = async (fn: string, args: Record<string, unknown>): Promise<RpcResult> => {
    calls.push({ fn, args });
    if (opts.fail) return { data: null, error: { message: "db down" } };
    if (fn === "analytics_ingest_refused") return { data: null, error: null };
    const rows = args.p_events as unknown[];
    return { data: { recorded: rows.length, duplicate: 0, limited: opts.limited ? rows.length : 0 }, error: null };
  };
  const handle = makeHandler({ rpc, userOf: async () => null, bucketOf: async (a) => `h:${a}`, now: () => NOW }, new MinuteLimiter());
  const post = (text: string, headers: Record<string, string> = {}) =>
    handle(new Request("https://x.test/functions/v1/track-event", { method: "POST", body: text, headers: { "cf-connecting-ip": "64.1.2.3", "user-agent": "Mozilla/5.0 (Macintosh) Chrome/131.0", ...headers } }));
  return { calls, post, handle };
}

describe("input bounds", () => {
  it("refuses garbage, an oversize body and too many events, and records nothing", async () => {
    const h = harness();
    for (const bad of ["", "not json", "[]", "{}", JSON.stringify({ ctx: { consent: "automatic" }, events: [] }), JSON.stringify({ ctx: { consent: "sold" }, events: [ev()] })]) {
      expect((await h.post(bad)).status, bad).toBe(400);
    }
    expect((await h.post("x".repeat(MAX_BODY_CHARS + 1))).status).toBe(413);
    expect((await h.post(body(Array.from({ length: MAX_EVENTS + 1 }, () => ev())))).status).toBe(413);
    // Nothing is written as an event; the refusals are tallied (analytics round 2), at most one write per reason per 10 s.
    expect(h.calls.filter((c) => c.fn !== "analytics_ingest_refused")).toHaveLength(0);
  });

  it("drops a bad event, keeps the good ones, and drops a repeated id inside a batch", async () => {
    const good = ev();
    const p = parseBatch(body([good, { ...good }, { id: "nope", name: "page_view" }, { id: id(), name: "Bad Name" }, ev("click")]), NOW);
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.events.map((e) => e.name)).toEqual(["page_view", "click"]);
    expect(p.dropped).toBe(3);
  });

  it("never keeps a sensitive key, masks emails and long numbers, and bounds props", () => {
    const props = cleanProps({ password: "x", card_number: "4242", ssn: "1", work_authorization: "yes", visa: "h1b", note: "me@x.com 1234567890", company_token: "acme" }) as Record<string, unknown>;
    expect(Object.keys(props).sort()).toEqual(["company_token", "note"]);
    expect(props.note).toBe("[email] [number]");
    const p = parseBatch(body([ev("x", { props: { big: "y".repeat(5000) } })]), NOW);
    expect(p.ok && JSON.stringify(p.events[0].props).length).toBeLessThanOrEqual(4000);
  });

  it("keeps the unclaimed mark on an event past the 40-key and size cuts, and never invents it", () => {
    const many: Record<string, unknown> = {};
    for (let i = 0; i < 45; i++) many[`k${i}`] = i;
    const p = parseBatch(body([
      ev("a", { props: { ...many, unclaimed: true } }),
      ev("b", { props: { big: "y".repeat(5000), unclaimed: true } }),
      ev("c", { props: { ...many } }),
    ]), NOW);
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    const u = p.events.map((e) => (e.props as Record<string, unknown>).unclaimed);
    expect(u).toEqual([true, true, undefined]);
  });
  it("puts a skewed or ancient client clock back on the server's", () => {
    const p = parseBatch(JSON.stringify({ ctx: { consent: "automatic", sentAt: NOW + 3_600_000 }, events: [{ id: id(), name: "a", at: NOW + 3_600_000 }, { id: id(), name: "b", at: NOW - 30 * 86_400_000 }] }), NOW);
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(Date.parse(p.events[0].at)).toBe(NOW);
    expect(Date.parse(p.events[1].at)).toBe(NOW);
  });
});

describe("recording", () => {
  it("answers 200 with the count, under its build stamp, and sends the shaped rows to analytics_ingest", async () => {
    const h = harness();
    const r = await h.post(body([ev(), ev("click", { el: "button:Save" })]));
    expect(r.status).toBe(200);
    expect(r.headers.get("x-fn-build")).toBe(FN_BUILD);
    expect(await r.json()).toMatchObject({ recorded: 2, duplicate: 0, dropped: 0, build: FN_BUILD });
    const rows = h.calls[0].args.p_events as Array<Record<string, unknown>>;
    expect(h.calls[0].fn).toBe("analytics_ingest");
    expect(rows[0]).toMatchObject({ visitor_id: VID, session_id: SID, consent: "automatic", device: "desktop", browser: "Chrome", is_bot: false, timezone: "America/Chicago", screen: "1440x900" });
  });

  it("a cookieless batch keeps no language, time zone or screen", async () => {
    const h = harness();
    await h.post(body([ev()], { consent: "cookieless" }));
    const row = (h.calls[0].args.p_events as Array<Record<string, unknown>>)[0];
    expect(row).toMatchObject({ consent: "cookieless", language: null, timezone: null, screen: null });
  });

  it("a robot is recorded and marked, not refused", async () => {
    const h = harness();
    expect((await h.post(body([ev()]), { "user-agent": "Googlebot/2.1 (+http://www.google.com/bot.html)" })).status).toBe(200);
    expect((h.calls[0].args.p_events as Array<Record<string, unknown>>)[0]).toMatchObject({ is_bot: true, device: "bot" });
    expect(botVerdict("Mozilla/5.0 Chrome/131", { webdriver: true }).isBot).toBe(true);
  });

  it("a failed write is a 500, so the page keeps its batch and tries again", async () => {
    expect((await harness({ fail: true }).post(body([ev()]))).status).toBe(500);
  });
});

describe("the rate limit", () => {
  it("one address past its minute cap is told to slow down; another address is not", async () => {
    const h = harness();
    let last = 200;
    for (let i = 0; i * 50 <= ADDRESS_MINUTE_CAP + 50; i++) last = (await h.post(body(Array.from({ length: 50 }, () => ev())))).status;
    expect(last).toBe(429);
    expect((await h.post(body([ev()]), { "cf-connecting-ip": "8.8.8.8" })).status).toBe(200);
  });

  it("the hourly cap in the database is a 429 too", async () => {
    expect((await harness({ limited: true }).post(body([ev()]))).status).toBe(429);
  });

  it("the address is the platform's, never the caller's first forwarded hop", () => {
    expect(addressOf(new Headers({ "x-forwarded-for": "1.1.1.1, 64.9.9.9" }))).toBe("64.9.9.9");
    expect(addressOf(new Headers({ "cf-connecting-ip": "64.1.1.1", "x-forwarded-for": "1.1.1.1" }))).toBe("64.1.1.1");
  });
});

describe("the region answer", () => {
  it("a US address in a US zone needs no yes; Europe, an unknown address or a European zone does", () => {
    expect(regionAnswer("64.1.2.3", "America/New_York").consentRequired).toBe(false);
    expect(regionAnswer("2600:1700::1", "America/Los_Angeles").consentRequired).toBe(false);
    expect(regionAnswer("81.2.69.142", "Europe/London").consentRequired).toBe(true);
    expect(regionAnswer("64.1.2.3", "Europe/Berlin").consentRequired).toBe(true); // a VPN or a moved block
    expect(regionAnswer("2a00:1450::1", "America/New_York").consentRequired).toBe(true);
    expect(regionAnswer("", "America/New_York").consentRequired).toBe(true);
    expect(regionAnswer("64.1.2.3", null).consentRequired).toBe(true);
    expect(addressRegion("100.64.0.1")).toBe("europe_or_unknown");
  });

  it("GET ?region answers from the request and stores nothing", async () => {
    const h = harness();
    const r = await h.handle(new Request("https://x.test/functions/v1/track-event?region=1&tz=America%2FChicago", { method: "GET", headers: { "cf-connecting-ip": "64.1.2.3" } }));
    expect(await r.json()).toMatchObject({ consentRequired: false });
    const eu = await h.handle(new Request("https://x.test/functions/v1/track-event?region=1&tz=Europe%2FParis", { method: "GET", headers: { "cf-connecting-ip": "64.1.2.3" } }));
    expect(await eu.json()).toMatchObject({ consentRequired: true });
    expect(h.calls).toHaveLength(0);
  });
});

describe("a connected app's token never names a visitor", () => {
  it("index.ts refuses a token that is not a website session's before it asks the auth server, and keeps a user only when the auth server names the token's own subject", () => {
    const src = readFileSync(resolve(__dirname, "../../../supabase/functions/track-event/index.ts"), "utf8").replace(/^\s*\/\/.*$/gm, "");
    const refusal = src.indexOf("websiteClaimsRefusal(");
    const ask = src.search(/\bgetUser\s*\(/);
    expect(refusal).toBeGreaterThan(-1);
    expect(refusal).toBeLessThan(ask);
    expect(src).toMatch(/data\.user\?\.id !== claims\?\.sub/);
  });
});
