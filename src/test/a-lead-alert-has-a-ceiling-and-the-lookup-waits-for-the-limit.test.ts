// @vitest-environment node
/**
 * A LEAD ALERT HAS A CEILING, AND THE LOOKUP WAITS FOR THE LIMIT (audit
 * 2026-10-31, S13-067).
 *
 * WHAT WAS WRONG. save-lead answers anyone and mailed the owner for every lead.
 * Its one bound was ten an hour per raw address, and the lead table's upsert
 * meant repeating one address never reached its row cap, so a proxy pool
 * POSTing one fabricated address sent 10 x N mails an hour through the Resend
 * key that purchase and receipt mail share. Before any of that, every request,
 * even a malformed one, cost a lookup on the ipinfo quota the scanner shares.
 * S13-067 put two doors on the mail (one a day per address, twenty an hour in
 * all) and moved the lookup behind validation and the limit.
 *
 * WHAT HOLDS NOW (the sweep's REG-03, 2026-11-21): save-lead is retired, so the
 * ceiling is none at all. No page has called it since the weekly-tips box went
 * (S14X-101), and nothing it received was stored, so its alerts told the owner
 * of leads kept nowhere. Running the shipped handler with the network and the
 * database faked, every flood S13-067 bounded is answered 410 with no mail, no
 * lookup, no count and no door taken.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FakeDb, loadEdgeHandler, type EdgeHandler } from "./helpers/edge-harness";

const db = new FakeDb();
const mails: unknown[] = [];
const lookups: string[] = [];
const pending: Promise<unknown>[] = [];
const called: string[] = [];
let handler: EdgeHandler;

beforeAll(async () => {
  const g = globalThis as Record<string, unknown>;
  const env: Record<string, string> = { SUPABASE_URL: "https://harness.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "svc", RESEND_API_KEY: "re_x", IPINFO_API_KEY: "ipinfo_x" };
  g.Deno = { env: { get: (k: string) => env[k] } };
  g.EdgeRuntime = { waitUntil: (p: Promise<unknown>) => { pending.push(p); } };
  g.__slDb = db;
  g.fetch = async (url: string, init?: { body?: string }) => {
    const u = String(url);
    if (u.includes("api.resend.com")) { mails.push(JSON.parse(String(init?.body))); return new Response("{}", { status: 200 }); }
    if (u.includes("ipinfo.io")) { lookups.push(u); return new Response(JSON.stringify({ country: "US" }), { status: 200 }); }
    return new Response("{}", { status: 200 });
  };
  handler = await loadEdgeHandler("save-lead", {
    "https://deno.land/std@0.168.0/http/server.ts": "export function serve(h) { globalThis.__edgeHandler = h; }",
    "https://esm.sh/@supabase/supabase-js@2": "export const createClient = () => globalThis.__slDb;",
  });
}, 60_000);

beforeEach(() => {
  mails.length = 0; lookups.length = 0; pending.length = 0; called.length = 0;
  db.tables = {}; db.writes = [];
  const counted = (name: string, data: unknown) => () => { called.push(name); return { data, error: null }; };
  db.rpcs = {
    check_rate_limit: counted("check_rate_limit", true),
    save_free_scan_lead: counted("save_free_scan_lead", null),
    mail_door_take: counted("mail_door_take", true),
  };
});

const post = async (body: unknown, ip = "203.0.113.9", raw = false) => {
  const res = await handler(new Request("https://harness.supabase.co/functions/v1/save-lead", {
    method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": ip }, body: raw ? String(body) : JSON.stringify(body),
  }));
  while (pending.length) await pending.shift();
  return res;
};
const nothingSpent = () => {
  expect(mails, "a mail went out").toEqual([]);
  expect(lookups, "a country lookup was spent").toEqual([]);
  expect(called, "the database counted, took a door or kept an address").toEqual([]);
};

describe("the retired lead address has no alert to bound", () => {
  it("one address repeated from thirty networks is answered 410 each time and mails no one", async () => {
    for (let i = 0; i < 30; i++) expect((await post({ email: "a@corp.example.com" }, `198.51.${i}.7`)).status).toBe(410);
    nothingSpent();
  });

  it("thirty addresses are answered 410, with no alert and no ceiling notice", async () => {
    for (let i = 0; i < 30; i++) expect((await post({ email: `lead${i}@corp.example.com` }, `198.51.${i}.7`)).status).toBe(410);
    nothingSpent();
  });

  it("a malformed body, a body that is not an object and a bad address cost no lookup", async () => {
    expect((await post("{not json", "192.0.2.80", true)).status).toBe(410);
    for (const body of ["[1,2]", "null", "7", '"a@b.co"']) expect((await post(body, "192.0.2.81", true)).status, body).toBe(410);
    expect((await post({ email: "nope" }, "192.0.2.79")).status).toBe(410);
    nothingSpent();
  });
});
