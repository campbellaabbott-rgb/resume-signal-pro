// @vitest-environment node
/**
 * A DIGEST LISTS UP TO TEN JOBS AND SAYS WHICH ARE NEW (owner, 2026-12-25:
 * "We need to have more jobs in each email for the job alerts feature").
 *
 * The mail the owner showed: "staff accountant · Chicago, IL", one job, "1 new
 * opening since we last checked". The board held two open staff accountant
 * roles in Chicago and 23 accountant ones. The mail now lists the new ones
 * (the headline counts only these), then the same search's postings that are
 * still open and were never mailed to it, then similar roles (the query with
 * its level taken off), up to ten, each recorded as sent. Nothing new, no mail.
 */
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { FakeDb, loadEdgeHandler, type EdgeHandler } from "../helpers/edge-harness";
import { SELLER_SET_STUB } from "../helpers/seller-set";
import { DIGEST_COPY } from "../../../supabase/functions/send-search-digest/copy";

const SERVICE = "service_role_key_for_the_harness_0123456789abcdef";
type Sent = { to: string; subject: string; html: string; text?: string };
const sent: Sent[] = [];
const db = new FakeDb();
const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
const boardBodies: Array<Record<string, unknown>> = [];
let board: (b: Record<string, unknown>) => { status: number; body: unknown } = () => ({ status: 200, body: {} });
let digest: EdgeHandler;
let alerts: EdgeHandler;

const PREV = "2026-12-18T14:23:00.000Z";
const SID = "5e7a0c1d-1225-4225-8225-122512251225";
const DAY = 86_400_000;
const daysAgo = (d: number) => new Date(Date.now() - d * DAY).toISOString();
const job = (id: string, title: string, postedAt: string | null = daysAgo(3)) =>
  ({ id, company: `Co ${id}`, title, location: "Chicago, IL", applyUrl: `https://co.example/${id}`, postedAt });

/** The board as it read on 2026-12-25 for this search, in shape. */
const NEW = [job("new1", "Staff Accountant", daysAgo(1))];
const SAME_SEARCH = [...NEW, job("open1", "Senior Staff Accountant", daysAgo(14))];
const WIDENED = [
  ...SAME_SEARCH,
  job("a1", "Senior Accountant"), job("a2", "Accountant - Property Accounting"), job("a3", "General Accountant I"),
  job("a4", "Sr. Accountant"), job("mailed", "Project Accountant"), job("a5", "Project Accountant"),
  job("ap", "Accounts Payable Clerk"), job("old", "Tax Accountant", daysAgo(45)), job("a6", "Senior Accountant"),
  job("a7", "Accountant"), job("a8", "Cost Accountant III"), job("a9", "Portfolio Accountant"), job("a10", "Corporate Accountant"),
];
/** A board that applied what it was asked: the window echoed, the widened query answered. */
const live = (b: Record<string, unknown>) => {
  if (b.countOnly) return { status: 200, body: { total: NEW.length, newSince: b.newSince } };
  if (b.newSince) return { status: 200, body: { jobs: NEW, newSince: b.newSince } };
  return { status: 200, body: { jobs: b.q === "accountant" ? WIDENED : SAME_SEARCH } };
};

beforeAll(async () => {
  const g = globalThis as Record<string, unknown>;
  const env: Record<string, string> = { SUPABASE_URL: "https://harness.supabase.co", SUPABASE_SERVICE_ROLE_KEY: SERVICE, SUPABASE_ANON_KEY: "anon", RESEND_API_KEY: "re_harness" };
  g.__d1225Sent = sent;
  g.__fakeSupabase = db;
  (db as unknown as { auth: unknown }).auth = {
    admin: { getUserById: async () => ({ data: { user: { email: "seeker@example.com" } }, error: null }) },
  };
  g.Deno = { env: { get: (k: string) => env[k] }, serve: (h: unknown) => { g.__edgeHandler = h; } };
  g.fetch = async (url: string, init: { body: string }) => {
    if (String(url).endsWith("/functions/v1/job-board")) {
      const b = JSON.parse(init.body);
      boardBodies.push(b);
      const a = board(b);
      return new Response(JSON.stringify(a.body), { status: a.status });
    }
    throw new Error(`unexpected fetch ${url}`);
  };
  const stubs = {
    ...SELLER_SET_STUB,
    "https://esm.sh/@supabase/supabase-js@2": "export const createClient = () => globalThis.__fakeSupabase;",
    "https://esm.sh/resend@2.0.0": "export class Resend { constructor() { this.emails = { send: async (m) => { globalThis.__d1225Sent.push(m); return { data: { id: 'em' }, error: null }; } }; } }",
  };
  digest = await loadEdgeHandler("send-search-digest", stubs);
  alerts = await loadEdgeHandler("job-alerts", stubs);
}, 90_000);

afterEach(() => {
  sent.length = 0; calls.length = 0; boardBodies.length = 0;
  db.tables = {}; db.writes = []; db.rpcs = {};
  board = () => ({ status: 200, body: {} });
});

function installDigest(params: Record<string, unknown> = { q: "staff accountant", location: "Chicago, IL" }, locale = "en") {
  let fresh = false;
  db.rpcs.search_digest_claim_batch = (args) => {
    calls.push({ name: "search_digest_claim_batch", args });
    fresh = !fresh;
    return { data: fresh ? [{ sd_id: SID, sd_user_id: "u-1225", sd_name: "staff accountant · Chicago, IL", sd_params: params, sd_prev_sent_at: PREV, sd_fit_threshold: 0, sd_cadence: "weekly" }] : [], error: null };
  };
  db.rpcs.search_digest_record_sent = (args) => { calls.push({ name: "search_digest_record_sent", args }); return { data: 1, error: null }; };
  db.rows("user_job_searches").push({ id: SID, digest_last_sent_at: "2026-12-25T14:23:00.000Z", digest_opt_in: true, created_at: "2026-11-01T00:00:00.000Z", locale });
  db.rows("search_digest_sent").push({ search_id: SID, posting_id: "mailed" });
}
const runDigest = () => digest(new Request("https://harness.supabase.co/functions/v1/send-search-digest", {
  method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${SERVICE}` }, body: JSON.stringify({ action: "send" }),
}));
const recorded = () => calls.filter((c) => c.name === "search_digest_record_sent").map((c) => c.args.p_posting_ids);
/** The posting ids a mail links, in order. */
const linked = (html: string) => [...html.matchAll(/\/jobs\?job=([^&"]+)&amp;utm_source=email&amp;utm_medium=(?:search_digest|job_alert)"[^>]*style="color:#0f172a/g)].map((m) => decodeURIComponent(m[1]));

describe("send-search-digest: staff accountant · Chicago, IL", () => {
  it("one new job, then the one still open, then similar accountant roles: ten in all, the headline still one", async () => {
    installDigest();
    board = live;
    expect(await (await runDigest()).json()).toMatchObject({ sent: 1 });
    const m = sent[0];
    expect(m.subject).toBe("1 new staff accountant match — staff accountant · Chicago, IL");
    expect(m.html).toContain("<b>1</b> new opening since we last checked");
    expect(m.html).toContain("See all 1 on the board");
    expect(linked(m.html)).toEqual(["new1", "open1", "a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8"]);
    // The new one first, the still-open one under its heading, then the similar ones under theirs.
    const iOpen = m.html.indexOf("Still open and matching your search");
    const iSimilar = m.html.indexOf("Similar roles near you");
    expect(iOpen).toBeGreaterThan(m.html.indexOf("job=new1"));
    expect(m.html.indexOf("job=open1")).toBeGreaterThan(iOpen);
    expect(iSimilar).toBeGreaterThan(m.html.indexOf("job=open1"));
    expect(m.html.indexOf("job=a1")).toBeGreaterThan(iSimilar);
    expect(m.html).toContain("Postings with “accountant” in the title");
    // Never a title without the phrase, never one mailed before, never one past the window.
    for (const id of ["ap", "mailed", "old"]) expect(m.html).not.toContain(`job=${id}&`);
    // Every one listed is recorded, so none is mailed again.
    expect(recorded()).toEqual([["new1", "open1", "a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8"]]);
  });

  it("the main button opens the saved search as today; the similar link opens the widened search", async () => {
    installDigest();
    board = live;
    await runDigest();
    const hrefs = [...sent[0].html.matchAll(/href="([^"]+)"/g)].map((x) => x[1].replace(/&amp;/g, "&"));
    expect(hrefs).toContain("https://resumebooster.work/jobs?q=staff+accountant&location=Chicago%2C+IL&utm_source=email&utm_medium=search_digest");
    expect(hrefs).toContain("https://resumebooster.work/jobs?q=accountant&location=Chicago%2C+IL&utm_source=email&utm_medium=search_digest&utm_content=similar");
    expect(sent[0].html).toContain("See all “accountant” jobs on the board");
  });

  it("the extra sections ask the same filters, newest first, inside 30 days, never the discovery window", async () => {
    installDigest({ q: "staff accountant", location: "Chicago, IL", country: "US", workMode: "onsite", maxAgeDays: 60 });
    board = live;
    await runDigest();
    const extra = boardBodies.filter((b) => b.sort === "newest");
    expect(extra.map((b) => b.q)).toEqual(["staff accountant", "accountant"]);
    for (const b of extra) {
      expect(b).toMatchObject({ location: "Chicago, IL", country: "US", workMode: "onsite", maxAgeDays: 30, groupSimilar: false });
      expect(b).not.toHaveProperty("newSince");
    }
  });

  it("a search's own shorter window is kept", async () => {
    installDigest({ q: "staff accountant", location: "Chicago, IL", maxAgeDays: 7 });
    board = live;
    await runDigest();
    for (const b of boardBodies.filter((x) => x.sort === "newest")) expect(b.maxAgeDays).toBe(7);
  });

  it("the plain-text part carries every section and link", async () => {
    installDigest();
    board = live;
    await runDigest();
    const t = sent[0].text ?? "";
    expect(t).toMatch(/^1 new opening since we last checked\n/);
    expect(t).toContain("Still open and matching your search");
    expect(t).toContain("Similar roles near you");
    expect(t).toContain("- Staff Accountant\n  Co new1 · Chicago, IL · posted yesterday\n  https://resumebooster.work/jobs?job=new1&utm_source=email&utm_medium=search_digest");
    expect(t).toContain("See all 1 on the board: https://resumebooster.work/jobs?q=staff+accountant&location=Chicago%2C+IL&utm_source=email&utm_medium=search_digest");
    expect(t).toContain("See all “accountant” jobs on the board: https://resumebooster.work/jobs?q=accountant&");
    expect(t).not.toMatch(/<[a-z]/);
  });

  it("nothing new, no mail: the extra sections never start a mail of their own", async () => {
    installDigest();
    board = (b) => (b.countOnly ? { status: 200, body: { total: 0, newSince: b.newSince } } : live(b));
    await runDigest();
    expect(sent).toEqual([]);
    expect(boardBodies.filter((b) => b.sort === "newest")).toEqual([]);
  });

  it("an extra section the board could not answer is left out; the new ones still go", async () => {
    installDigest();
    board = (b) => (b.sort === "newest" ? { status: 500, body: {} } : live(b));
    expect(await (await runDigest()).json()).toMatchObject({ sent: 1 });
    expect(linked(sent[0].html)).toEqual(["new1"]);
    expect(sent[0].html).not.toContain("Still open and matching");
    expect(sent[0].html).not.toContain("Similar roles");
    expect(recorded()).toEqual([["new1"]]);
  });

  it("a one-word search is never widened", async () => {
    installDigest({ q: "accountant", location: "Chicago, IL" });
    board = live;
    await runDigest();
    expect(boardBodies.filter((b) => b.sort === "newest").map((b) => b.q)).toEqual(["accountant"]);
    expect(sent[0].html).not.toContain("Similar roles");
  });

  it("ten new ones fill the mail: no extra section is asked for", async () => {
    installDigest();
    const ten = Array.from({ length: 12 }, (_, i) => job(`n${i}`, "Staff Accountant", daysAgo(1)));
    board = (b) => (b.countOnly ? { status: 200, body: { total: 12, newSince: b.newSince } } : b.newSince ? { status: 200, body: { jobs: ten, newSince: b.newSince } } : live(b));
    await runDigest();
    expect(linked(sent[0].html)).toHaveLength(10);
    expect(sent[0].subject).toMatch(/^12 new /);
    expect(boardBodies.filter((b) => b.sort === "newest")).toEqual([]);
    // All twelve new ones are recorded, as before: the count said twelve.
    expect((recorded()[0] as string[]).length).toBe(12);
  });

  it("German reads Sie", async () => {
    installDigest(undefined, "de");
    board = live;
    await runDigest();
    expect(sent[0].html).toContain("Weiterhin offen und passend zu Ihrer Suche");
    expect(sent[0].html).toContain("Ähnliche Stellen in Ihrer Nähe");
  });
});

describe("job-alerts: the connector's and the board's alert mail, the same three sections", () => {
  const AID = "5e7a0c1d-1225-4225-8225-aaaaaaaaaaaa";
  const installAlert = () => {
    db.rpcs.job_alert_prune_sent = () => ({ data: 0, error: null });
    let fresh = false;
    db.rpcs.job_alert_claim_batch = () => {
      fresh = !fresh;
      return { data: fresh ? [{ ja_id: AID, ja_email: "p@example.com", ja_params: { q: "staff accountant", location: "Chicago, IL" }, ja_label: "staff accountant jobs in Chicago, IL", ja_locale: "en", ja_prev_sent_at: PREV, ja_confirmed_at: PREV }] : [], error: null };
    };
    db.rows("job_alerts").push({ id: AID, status: "confirmed", last_sent_at: PREV });
    db.rows("job_alert_sent").push({ alert_id: AID, posting_id: "mailed" });
  };
  const runAlerts = () => alerts(new Request("https://harness.supabase.co/functions/v1/job-alerts", {
    method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${SERVICE}` }, body: JSON.stringify({ action: "send" }),
  }));

  it("ten postings, the count still one, every one recorded in job_alert_sent", async () => {
    installAlert();
    board = live;
    expect(await (await runAlerts()).json()).toMatchObject({ sent: 1 });
    const m = sent[0];
    expect(m.subject).toMatch(/^1 new job match — /);
    expect(linked(m.html)).toEqual(["new1", "open1", "a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8"]);
    expect(m.html).toContain("Still open and matching your search");
    expect(m.html).toContain("Similar roles near you");
    expect(m.text).toContain("Similar roles near you");
    const rec = db.rows("job_alert_sent").filter((r) => r.alert_id === AID).map((r) => r.posting_id);
    expect(rec.sort()).toEqual(["a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8", "mailed", "new1", "open1"]);
  });

  it("nothing new, no mail", async () => {
    installAlert();
    board = (b) => (b.countOnly ? { status: 200, body: { total: 0, newSince: b.newSince } } : live(b));
    await runAlerts();
    expect(sent).toEqual([]);
  });
});

describe("the new headings in every language", () => {
  it("every language has the five lines, filled", () => {
    for (const [lang, c] of Object.entries(DIGEST_COPY)) {
      for (const s of [c.stillOpenHeading, c.stillOpenNote, c.similarHeading(true), c.similarHeading(false), c.similarNote("x"), c.seeSimilar("x")]) {
        expect(s.trim().length, lang).toBeGreaterThan(5);
      }
      expect(c.similarNote("ROLE"), lang).toContain("ROLE");
      expect(c.seeSimilar("ROLE"), lang).toContain("ROLE");
    }
    // Nine languages, each its own words (en-GB shares English: no résumé in these lines).
    expect(Object.keys(DIGEST_COPY).sort()).toEqual(["de", "en", "en-GB", "es", "fr", "hi", "nl", "pt", "tl"]);
    const others = ["de", "es", "fr", "hi", "nl", "pt", "tl"].map((l) => DIGEST_COPY[l as keyof typeof DIGEST_COPY].stillOpenHeading);
    expect(new Set([DIGEST_COPY.en.stillOpenHeading, ...others]).size).toBe(8);
  });

  it("German says Sie, never du", () => {
    const de = DIGEST_COPY.de;
    const all = [de.stillOpenHeading, de.stillOpenNote, de.similarHeading(true), de.similarNote("x"), de.seeSimilar("x")].join(" ");
    expect(all).toMatch(/\b(?:Sie|Ihre[rn]?)\b/);
    expect(all).not.toMatch(/\b(?:du|dich|dir|dein\w*)\b/i);
  });
});
