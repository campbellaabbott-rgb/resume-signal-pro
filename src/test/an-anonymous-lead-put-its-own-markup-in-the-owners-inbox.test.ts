// @vitest-environment node
/**
 * AN ANONYMOUS LEAD PUT ITS OWN MARKUP IN THE OWNER'S INBOX (S8-100).
 *
 * WHAT WAS WRONG. save-lead answers anyone (verify_jwt off) and mailed the
 * owner a lead alert. The posted industry (up to 100 characters), the first
 * X-Forwarded-For hop and a country header -- all written by the caller --
 * went raw into the alert's HTML and subject, so a POST could render
 * "<a href=...>Re-verify Resend</a>" in the owner's own alert channel. S8-100
 * escaped what was printed and printed only known labels; S14X-101 took the
 * address, the IP and the country out of the alert.
 *
 * WHAT HOLDS NOW (the sweep's REG-03, 2026-11-21): save-lead is retired. No
 * page has called it since the weekly-tips box went, so it sends no alert at
 * all, and the strongest form of S8-100 holds: running the shipped handler
 * with its network faked, the same hostile POST is answered 410 and nothing
 * reaches the owner's inbox, escaped or not.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FakeDb, loadEdgeHandler, type EdgeHandler } from "./helpers/edge-harness";

const db = new FakeDb();
const mails: Array<{ subject: string; html: string; to: string[] }> = [];
const pending: Promise<unknown>[] = [];
let handler: EdgeHandler;

beforeAll(async () => {
  const g = globalThis as Record<string, unknown>;
  const env: Record<string, string> = { SUPABASE_URL: "https://harness.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "svc", RESEND_API_KEY: "re_x" };
  g.Deno = { env: { get: (k: string) => env[k] } };
  g.EdgeRuntime = { waitUntil: (p: Promise<unknown>) => { pending.push(p); } };
  g.__leadDb = db;
  g.fetch = async (url: string, init?: { body?: string }) => {
    if (String(url).includes("api.resend.com")) mails.push(JSON.parse(String(init?.body)));
    return new Response("{}", { status: 200 });
  };
  handler = await loadEdgeHandler("save-lead", {
    "https://deno.land/std@0.168.0/http/server.ts": "export function serve(h) { globalThis.__edgeHandler = h; }",
    "https://esm.sh/@supabase/supabase-js@2": "export const createClient = () => globalThis.__leadDb;",
  });
}, 60_000);

beforeEach(() => {
  mails.length = 0; pending.length = 0;
  db.tables = {}; db.writes = [];
  db.rpcs = {
    check_rate_limit: () => ({ data: true, error: null }),
    save_free_scan_lead: () => ({ data: null, error: null }),
    mail_door_take: () => ({ data: true, error: null }),
  };
});

const post = async (body: Record<string, unknown>, headers: Record<string, string> = {}) => {
  const res = await handler(new Request("https://harness.supabase.co/functions/v1/save-lead", {
    method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body),
  }));
  while (pending.length) await pending.shift();
  return res;
};

describe("nothing a caller wrote reaches the owner's inbox", () => {
  it("a link posted as the industry, a forged first hop and a country header are answered 410 and mail no one", async () => {
    const res = await post(
      { email: "lead@example.com", industry: '<a href="https://evil.example/login">Re-verify Resend</a>', atsScore: 55 },
      { "x-forwarded-for": "6.6.6.6, 203.0.113.9", "cf-ipcountry": "<b>US</b>" },
    );
    expect(res.status).toBe(410);
    expect(mails, "the retired function mailed the owner").toEqual([]);
    const said = await res.text();
    expect(said, "the answer echoed what the caller wrote").not.toContain("evil.example");
    expect(said).not.toContain("lead@example.com");
  });

  it("an industry the detector makes mails no one either", async () => {
    expect((await post({ email: "lead@example.com", industry: "technology", atsScore: 70 }, { "cf-connecting-ip": "198.51.100.4" })).status).toBe(410);
    expect(mails).toEqual([]);
  });
});
