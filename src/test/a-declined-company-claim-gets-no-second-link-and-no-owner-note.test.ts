// @vitest-environment node
/**
 * A DECLINED COMPANY CLAIM GETS NO SECOND LINK AND NO OWNER NOTE (CRITIC-01,
 * the bug sweep of 2026-11-18).
 *
 * WHAT WAS WRONG. company-claim's request path short-circuited a 'verified'
 * row and nothing else. A claim the owner had declined keeps its row and its
 * verify token, so asking again (ten minutes after the last send) took the
 * inbox's and the day's counts, re-mailed the claimant the same link, whose
 * click answers "This claim was declined", and sent the owner another
 * "Company claim request" note, every time.
 *
 * WHAT HOLDS NOW, running the shipped handler with the mail provider and the
 * database faked:
 *   - a request for a declined (company, address) answers 410 with code
 *     claim_declined, mails nobody (claimant or owner), takes no count past
 *     the network's and writes nothing;
 *   - the declined link answers the same code, so the card can say so;
 *   - a claim still pending is mailed its link as before, and a verified one
 *     is still answered verified: the short-circuit is the declined row only;
 *   - the function answers at 2026-11-21.1 or later.
 */
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { FakeDb, loadEdgeHandler, type EdgeHandler } from "./helpers/edge-harness";
import { buildIsAtLeast } from "./helpers/fn-build";

const db = new FakeDb();
let handler: EdgeHandler;
const sent: Array<{ to: string[]; subject: string; html: string }> = [];
let takes: Array<Record<string, unknown>> = [];
const TOKEN = "7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const OWNER = "resumeboostersupp@gmail.com";

beforeAll(async () => {
  const g = globalThis as Record<string, unknown>;
  const env: Record<string, string> = { SUPABASE_URL: "https://harness.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "service_harness_0123456789abcdef", RESEND_API_KEY: "re_harness" };
  g.__declDb = db;
  g.__declSend = async (m: { to: string[]; subject: string; html: string }) => { sent.push(m); return { data: { id: "em" }, error: null }; };
  g.Deno = { env: { get: (k: string) => env[k] }, serve: (h: unknown) => { g.__edgeHandler = h; } };
  handler = await loadEdgeHandler("company-claim", {
    "https://esm.sh/@supabase/supabase-js@2.39.3": "export const createClient = () => globalThis.__declDb;",
    "https://esm.sh/resend@2.0.0": "export class Resend { constructor() { this.emails = { send: (m) => globalThis.__declSend(m) }; } }",
  });
}, 60_000);

const install = (status: string | null) => {
  takes = [];
  db.rpcs.mail_door_take = (a) => { takes.push(a); return { data: true, error: null }; };
  db.rpcs.mail_door_give = () => ({ data: true, error: null });
  db.rows("job_board_postings").push({ id: "p-savills", company_token: "savills", company: "Savills", apply_url: "https://careers.savills.co.uk/jobs/42" });
  if (status !== null) {
    db.rows("company_claims").push({
      id: "0b6f8f3e-1c2d-4e5f-8a9b-0c1d2e3f4a5b", company_token: "savills", company_name: "Savills",
      work_email: "hr@savills.co.uk", status, verify_token: TOKEN, domain_match: true,
      created_at: "2026-11-01T09:00:00Z", last_sent_at: "2026-11-01T09:00:00Z", verified_at: status === "verified" ? "2026-11-01T09:05:00Z" : null,
    });
  }
  db.writes = [];
};
afterEach(() => { sent.length = 0; db.tables = {}; db.writes = []; db.rpcs = {}; db.faults = []; });

const call = async (body: Record<string, unknown>) => {
  const res = await handler(new Request("https://harness.supabase.co/functions/v1/company-claim", {
    method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.61" }, body: JSON.stringify(body),
  }));
  return { status: res.status, build: res.headers.get("x-fn-build"), body: await res.json() as Record<string, unknown> };
};
const ask = () => call({ action: "request", companyToken: "savills", workEmail: "hr@savills.co.uk", language: "fr" });

describe("a request for a claim the owner declined", () => {
  it("answers 410 claim_declined, mails neither the claimant nor the owner, and counts and writes nothing", async () => {
    install("rejected");
    const r = await ask();
    expect(buildIsAtLeast(r.build, "company-claim", "2026-11-21"), String(r.build)).toBe(true);
    expect(r.status, "a declined claim was answered as if a link went out").toBe(410);
    expect(r.body).toMatchObject({ code: "claim_declined" });
    expect(sent.filter((m) => m.to[0] === "hr@savills.co.uk"), "the claimant was re-mailed a link that can only answer declined").toEqual([]);
    expect(sent.filter((m) => m.to[0] === OWNER), "the owner was noted again for a claim already declined").toEqual([]);
    expect(takes.map((a) => a.p_door), "a declined request spent the inbox's or the day's count").toEqual(["company-claim"]);
    expect(db.writes, "a declined request rewrote the claim").toEqual([]);
  });

  it("asked three times, still mails nobody", async () => {
    install("rejected");
    for (let i = 0; i < 3; i++) expect((await ask()).status).toBe(410);
    expect(sent).toEqual([]);
  });

  it("its link answers the same code", async () => {
    install("rejected");
    const r = await call({ action: "verify", token: TOKEN });
    expect(r.status).toBe(410);
    expect(r.body).toMatchObject({ code: "claim_declined" });
    expect(db.writes).toEqual([]);
  });
});

describe("the claims beside it", () => {
  it("a claim still pending is mailed its link, and the owner noted, as before", async () => {
    install("pending");
    const r = await ask();
    expect(r).toMatchObject({ status: 200, body: { status: "sent" } });
    const link = sent.find((m) => m.to[0] === "hr@savills.co.uk");
    expect(link?.html ?? "").toContain(`claim_verify=${TOKEN}`);
    expect(sent.some((m) => m.to[0] === OWNER)).toBe(true);
  });

  it("a first request is mailed its link", async () => {
    install(null);
    expect((await ask())).toMatchObject({ status: 200, body: { status: "sent" } });
    expect(sent.some((m) => m.to[0] === "hr@savills.co.uk")).toBe(true);
  });

  it("a verified claim is still answered verified, with no mail", async () => {
    install("verified");
    expect(await ask()).toMatchObject({ status: 200, body: { status: "verified" } });
    expect(sent).toEqual([]);
  });
});
