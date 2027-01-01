// @vitest-environment node
/**
 * A PAID PATH'S OWNER ALERT CARRIES NO BUYER ADDRESS (full debug D4-01; the
 * S14X-101 rule the parsers already follow: owner alerts say what happened,
 * never who asked).
 *
 * create-checkout and analyze-resume mail the owner when a checkout or a paid
 * analysis fails or runs very slowly (trackPerformance -> sendAlert). Both
 * mails' details carried `ip`, the buyer's raw address, so every failed $5
 * checkout and every paid analysis that broke put a buyer's address in an
 * inbox. The parsers were fixed in the 11-19 bug round; these two were left.
 *
 * Run on the shipped handlers with only their network faked: a checkout
 * whose Stripe call fails and a paid analysis that throws, each from a
 * documentation address (RFC 5737). The alert must still be sent (the
 * control: the mail path ran) and must not hold the address.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { freshWorld, installDeno, loadCheckouts, post, W4B_ENV } from "../helpers/w4b-checkout-harness";
import { analyzeResumeHarness, RESUME, type Harness } from "../helpers/analyze-resume-harness";
import type { EdgeHandler } from "../helpers/edge-harness";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

const ADDRESS = "203.0.113.7";

type Mail = { url: string; body: string };

/** Every fetch to Resend, with its body; everything else answers 404. */
function captureMail(): Mail[] {
  const mails: Mail[] = [];
  (globalThis as Record<string, unknown>).fetch = async (url: string | URL, init?: RequestInit) => {
    const href = String(url);
    if (href.startsWith("https://api.resend.com/")) {
      mails.push({ url: href, body: String(init?.body ?? "") });
      return new Response(JSON.stringify({ id: "re_mail" }), { status: 200 });
    }
    return new Response("{}", { status: 404 });
  };
  return mails;
}

describe("create-checkout: a checkout Stripe refuses mails the owner without the buyer's address", () => {
  let h: Record<string, EdgeHandler>;
  const pending: Promise<unknown>[] = [];
  beforeAll(async () => {
    installDeno({ ...W4B_ENV, RESEND_API_KEY: "re_harness_key", ADMIN_EMAIL: "owner@example.com" });
    (globalThis as Record<string, unknown>).EdgeRuntime = {
      waitUntil: (p: Promise<unknown>) => { pending.push(Promise.resolve(p).catch(() => undefined)); },
    };
    h = await loadCheckouts(["create-checkout"]);
  });

  it(`a failed Stripe call from ${ADDRESS} answers an error, the owner is mailed, and the mail does not hold the address`, async () => {
    const world = freshWorld();
    // Stripe's create throws: the stub pushes every params object here first.
    world.stripe.created = { push: () => { throw new Error("Stripe API unavailable (harness)"); } } as unknown as Array<Record<string, unknown>>;
    const mails = captureMail();
    const r = await post(h["create-checkout"], "create-checkout", { currency: "usd", tempSessionId: "00000000-0000-4000-8000-0000000d4a01" }, { headers: { "cf-connecting-ip": ADDRESS } });
    expect(r.status).toBeGreaterThanOrEqual(500);
    while (pending.length) await pending.shift();
    expect(mails.length, "the checkout alert was sent").toBeGreaterThan(0);
    expect(mails.some((m) => m.body.includes("create-checkout_error")), "the alert names its operation").toBe(true);
    for (const m of mails) expect(m.body).not.toContain(ADDRESS);
  });
});

describe("analyze-resume: a paid analysis that fails mails the owner without the buyer's address", () => {
  let h: Harness;
  beforeAll(async () => { h = await analyzeResumeHarness(); });

  it(`a paid run from ${ADDRESS} that fails answers 500, the owner is mailed, and the mail does not hold the address`, async () => {
    h.reset();
    const g = globalThis as Record<string, unknown>;
    const env = g.Deno as { env: { get: (k: string) => string | undefined } };
    const get = env.env.get;
    g.Deno = { env: { get: (k: string) => (k === "RESEND_API_KEY" ? "re_harness_key" : get(k)) } };
    const mails = captureMail();
    try {
      // A body that is not JSON throws inside the handler's try: the catch-all answer.
      const res = await h.handler(new Request("https://harness.supabase.co/functions/v1/analyze-resume", {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": ADDRESS },
        body: `{"resumeText": ${JSON.stringify(RESUME)}, "sessionId": "cs_live_d4alert01"`,
      }));
      const r = { status: res.status, json: await res.json().catch(() => ({})) as Record<string, unknown> };
      await h.settle();
      expect(r.status, JSON.stringify(r.json).slice(0, 200)).toBe(500);
      expect(mails.length, "the analysis alert was sent").toBeGreaterThan(0);
      expect(mails.some((m) => m.body.includes("analyze-resume_error")), "the alert names its operation").toBe(true);
      for (const m of mails) expect(m.body).not.toContain(ADDRESS);
    } finally {
      g.Deno = env;
    }
  });
});
