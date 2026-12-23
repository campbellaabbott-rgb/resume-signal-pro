// @vitest-environment node
/**
 * AN AGENT CAN SIGN A PERSON UP FOR JOB ALERTS (lane plg/1212-mcp-alerts,
 * agent-mcp.2026-12-12.1). Someone chatting in Claude or ChatGPT says "email
 * me new nurse jobs in Austin": create_job_alert asks the job-alerts
 * function's agent channel for the site's free alert. Held here: the label
 * and params the site would build, an address judged before any call out,
 * the request's exact shape with a hashed caller bucket, what each answer
 * means, and that the tool is listed and answers with no key.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  JOB_ALERT_DESCRIPTION, isAgentBucket, isEmailShape, jobAlertLabel, jobAlertOutcome, jobAlertPageLink, jobAlertParams, jobAlertRequest, readJobAlertArgs,
} from "../../supabase/functions/agent-mcp/job-alert-tool";
import { readFileSync } from "node:fs";
import { bootKeylessMcp, type KeylessMcp } from "./helpers/keyless-mcp";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

describe("the label and the saved search are built the way the site builds them", () => {
  it("names a place, remote, or the role alone", () => {
    expect(jobAlertLabel({ q: "nurse", location: "Austin, TX" })).toBe("“nurse” jobs in Austin, TX");
    expect(jobAlertLabel({ q: "nurse", remote: true })).toBe("remote “nurse” jobs");
    expect(jobAlertLabel({ q: "nurse" })).toBe("“nurse” jobs");
  });
  it("sends location and workMode only when asked", () => {
    expect(jobAlertParams({ q: "nurse" })).toEqual({ q: "nurse" });
    expect(jobAlertParams({ q: "nurse", location: "Austin" })).toEqual({ q: "nurse", location: "Austin" });
    expect(jobAlertParams({ q: "nurse", remote: true })).toEqual({ q: "nurse", workMode: "remote" });
  });
});

describe("the arguments are judged before anything calls out", () => {
  it("trims, and reads remote as a boolean", () => {
    const r = readJobAlertArgs({ email: "  a.person@example.com ", query: "  registered   nurse ", location: " Austin, TX ", remote: "yes" });
    expect(r).toEqual({ ok: true, value: { email: "a.person@example.com", q: "registered nurse", location: "Austin, TX", remote: true } });
    const plain = readJobAlertArgs({ email: "a@b.io", query: "nurse" });
    expect(plain).toEqual({ ok: true, value: { email: "a@b.io", q: "nurse", remote: false } });
  });
  it("refuses a missing or misshapen address, a missing role and over-long text", () => {
    for (const bad of ["", "nobody", "a@b", "a b@c.com", "a@@b.com", "a@b.c", "<a@b.com>", "a..b@c.com", "a@-b.com"]) {
      expect(isEmailShape(bad), bad).toBe(false);
      expect(readJobAlertArgs({ email: bad, query: "nurse" }).ok, bad).toBe(false);
    }
    for (const good of ["a@b.co", "first.last+jobs@mail.example.org", "x_y@sub.domain.travel"]) expect(isEmailShape(good), good).toBe(true);
    expect(readJobAlertArgs({ email: "a@b.co" }).ok).toBe(false);
    expect(readJobAlertArgs({ email: "a@b.co", query: "x".repeat(61) }).ok).toBe(false);
    expect(readJobAlertArgs({ email: "a@b.co", query: "x".repeat(60) }).ok).toBe(true);
    expect(readJobAlertArgs({ email: "a@b.co", query: "nurse", location: "y".repeat(81) }).ok).toBe(false);
    const r = readJobAlertArgs({ email: "nobody", query: "nurse" });
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.message).toMatch(/email address/);
    expect(r.ok === false && r.fix).toBeTruthy();
  });
});

describe("the person can always finish it themselves from a filled-in page (owner, 2026-12-14)", () => {
  it("the link carries the search the site's page reads, and nothing else", () => {
    expect(jobAlertPageLink({ q: " registered  nurse ", location: "Austin, TX", remote: true }))
      .toBe("https://resumebooster.work/job-alerts?q=registered+nurse&location=Austin%2C+TX&remote=1");
    expect(jobAlertPageLink({})).toBe("https://resumebooster.work/job-alerts");
    const page = readFileSync("src/pages/JobAlertsPage.tsx", "utf8");
    for (const k of ['text("q")', 'text("location")', 'sp.get("remote")']) expect(page).toContain(k);
  });
  it("with no address, the refusal offers that link for the role asked; with no role, it offers none", () => {
    const r = readJobAlertArgs({ query: "welder", location: "Ohio" });
    expect(r.ok === false && r.fix).toContain("https://resumebooster.work/job-alerts?q=welder&location=Ohio");
    const none = readJobAlertArgs({});
    expect(none.ok === false && none.fix).not.toContain("job-alerts?");
  });
  it("every answer after a call names the filled-in page, never the bare one", () => {
    const a = { email: "a@b.co", q: "nurse", location: "Austin", remote: false };
    const ok = jobAlertOutcome(200, a);
    expect(ok.ok && ok.data.manage).toBe("https://resumebooster.work/job-alerts?q=nurse&location=Austin");
    for (const s of [429, 503]) {
      const o = jobAlertOutcome(s, a);
      expect(o.ok === false && o.fix, String(s)).toContain("job-alerts?q=nurse&location=Austin");
    }
  });
});

describe("the request is the contract with the job-alerts function", () => {
  it("posts subscribe on the agent channel with the service key and a hex bucket", () => {
    const { url, init } = jobAlertRequest("https://x.supabase.co/", "svc", "0123456789abcdef", { email: "a@b.co", q: "nurse", location: "Austin", remote: false });
    expect(url).toBe("https://x.supabase.co/functions/v1/job-alerts");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ Authorization: "Bearer svc", apikey: "svc", "Content-Type": "application/json" });
    expect(JSON.parse(init.body)).toEqual({
      action: "subscribe", channel: "agent", agentBucket: "0123456789abcdef", email: "a@b.co",
      params: { q: "nurse", location: "Austin" }, label: "“nurse” jobs in Austin", page: "/mcp", locale: "en",
    });
  });
  it("never sends a bucket that is not lowercase hex of 16 to 64", () => {
    for (const b of ["host:claude", "ABCDEF0123456789", "abc", "g".repeat(16), "a".repeat(65)]) expect(isAgentBucket(b), b).toBe(false);
    expect(() => jobAlertRequest("https://x", "s", "host:claude", { email: "a@b.co", q: "n", remote: false })).toThrow();
  });
});

describe("each answer means one thing to the agent", () => {
  const a = { email: "a@b.co", q: "nurse", location: "Austin", remote: false };
  it("200: check the inbox and spam for the confirmation link, the same words whatever the address's state", () => {
    const o = jobAlertOutcome(200, a);
    if (!o.ok) throw new Error("refused");
    expect(o.data.check).toBe("inbox");
    expect(String(o.data.tellThePerson)).toMatch(/inbox/);
    expect(String(o.data.tellThePerson)).toMatch(/spam/);
    expect(String(o.data.tellThePerson)).toMatch(/confirmation link/);
    expect(JSON.stringify(o.data)).not.toContain("a@b.co");
  });
  it("400 is the address, 429 is later or the page, anything else is the service not reached", () => {
    const bad = jobAlertOutcome(400, a);
    expect(bad.ok === false && bad.reason).toBe("bad_email");
    const lim = jobAlertOutcome(429, a, "120");
    expect(lim.ok === false && lim.reason).toBe("limited");
    expect(lim.ok === false && lim.fix).toMatch(/later/);
    expect(lim.ok === false && lim.fix).toContain("https://resumebooster.work/job-alerts");
    expect(lim.ok === false && lim.retryAfter).toBe("120");
    for (const s of [503, 500, 404]) {
      const o = jobAlertOutcome(s, a);
      expect(o.ok === false && o.reason, String(s)).toBe("unreachable");
    }
  });
  it("the description says free, the confirmation link, the daily rhythm, the stop link, and whose address", () => {
    expect(JOB_ALERT_DESCRIPTION).toMatch(/^Free/);
    expect(JOB_ALERT_DESCRIPTION).toMatch(/confirmation link/);
    expect(JOB_ALERT_DESCRIPTION).toMatch(/nothing is sent until the person clicks it/);
    expect(JOB_ALERT_DESCRIPTION).toMatch(/none on days with none/);
    expect(JOB_ALERT_DESCRIPTION).toMatch(/one-click stop link/);
    expect(JOB_ALERT_DESCRIPTION).toMatch(/gave you in this conversation for this purpose, never one found elsewhere/);
    expect(JOB_ALERT_DESCRIPTION).toMatch(/inbox \(and spam\)/);
    expect(JOB_ALERT_DESCRIPTION).not.toMatch(/Gemini|Copilot|Perplexity|Cursor|Windsurf|GPT-|Llama|Mistral/i);
  });
});

describe("the shipped connector, keyless", () => {
  let m: KeylessMcp;
  let posts: Array<{ url: string; headers: Record<string, string>; body: Record<string, unknown> }>;
  let alertStatus = 200;
  beforeAll(async () => {
    m = await bootKeylessMcp();
    const g = globalThis as Record<string, unknown>;
    const inner = g.fetch as (url: string, init?: Record<string, unknown>) => Promise<Response>;
    g.fetch = async (url: string, init: Record<string, unknown> = {}) => {
      if (String(url).endsWith("/functions/v1/job-alerts")) {
        posts.push({ url: String(url), headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
        return new Response(JSON.stringify(alertStatus === 200 ? { ok: true, check: "inbox" } : { error: "x" }), { status: alertStatus });
      }
      return inner(url, init);
    };
  }, 120_000);
  afterEach(() => { alertStatus = 200; });
  const reset = () => { posts = []; m.rpcs.length = 0; };

  it("tools/list lists create_job_alert with no key, as a no-auth tool", async () => {
    const r = await m.rpc("tools/list", {});
    const tools = (r.result as { tools: Array<{ name: string; inputSchema: { required: string[] }; securitySchemes?: Array<{ type: string }> }> }).tools;
    const t = tools.find((x) => x.name === "create_job_alert");
    expect(t).toBeTruthy();
    expect(t!.inputSchema.required).toEqual(["email", "query"]);
    if (t!.securitySchemes) expect(t!.securitySchemes.map((s) => s.type)).toContain("noauth");
  });

  it("answers with no key: one keyless lookup, one post on the agent channel, a hashed bucket", async () => {
    reset();
    const r = await m.call({ email: "person@example.com", query: "nurse", location: "Austin, TX" }, { name: "create_job_alert" });
    expect(r.isError, r.text).toBe(false);
    expect(r.text).toMatch(/inbox/);
    expect(m.rpcs.filter((x) => x.name === "mcp_anon_check_v2")).toHaveLength(1);
    expect(posts).toHaveLength(1);
    const p = posts[0];
    expect(p.url).toBe("https://harness.supabase.co/functions/v1/job-alerts");
    expect(p.headers.Authorization).toBe("Bearer service_harness");
    expect(p.headers.apikey).toBe("service_harness");
    expect(p.body).toMatchObject({
      action: "subscribe", channel: "agent", email: "person@example.com",
      params: { q: "nurse", location: "Austin, TX" }, label: "“nurse” jobs in Austin, TX", page: "/mcp", locale: "en",
    });
    expect(String(p.body.agentBucket)).toMatch(/^[0-9a-f]{16,64}$/);
    expect(String(p.body.agentBucket)).not.toContain("203.0.113");
  });

  it("the same caller sends the same bucket; another connection another", async () => {
    reset();
    await m.call({ email: "a@example.com", query: "nurse" }, { name: "create_job_alert" });
    await m.call({ email: "b@example.com", query: "chef", remote: true }, { name: "create_job_alert" });
    await m.call({ email: "c@example.com", query: "chef" }, { name: "create_job_alert", address: "192.0.2.44" });
    expect(posts[0].body.agentBucket).toBe(posts[1].body.agentBucket);
    expect(posts[2].body.agentBucket).not.toBe(posts[0].body.agentBucket);
    expect(posts[1].body).toMatchObject({ params: { q: "chef", workMode: "remote" }, label: "remote “chef” jobs" });
  });

  it("a misshapen address is answered without a count or a call out", async () => {
    reset();
    const r = await m.call({ email: "not-an-address", query: "nurse" }, { name: "create_job_alert" });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/email address/);
    expect(posts).toHaveLength(0);
    expect(m.rpcs.filter((x) => x.name === "mcp_anon_check_v2")).toHaveLength(0);
  });

  it("429 says try later or the page; 503 says the service was not reached and gives the lookup back", async () => {
    reset();
    alertStatus = 429;
    const lim = await m.call({ email: "a@example.com", query: "nurse" }, { name: "create_job_alert" });
    expect(lim.isError).toBe(true);
    expect(lim.text).toContain("https://resumebooster.work/job-alerts");
    alertStatus = 400;
    const bad = await m.call({ email: "a@example.com", query: "nurse" }, { name: "create_job_alert" });
    expect(bad.isError).toBe(true);
    expect(bad.text).toMatch(/did not accept that email address/);
    expect(m.rpcs.filter((x) => x.name === "mcp_anon_refund")).toHaveLength(0);
    alertStatus = 503;
    const down = await m.call({ email: "a@example.com", query: "nurse" }, { name: "create_job_alert" });
    expect(down.isError).toBe(true);
    expect(down.text).toMatch(/could not be reached/);
    await new Promise((r) => setTimeout(r, 20));
    expect(m.rpcs.filter((x) => x.name === "mcp_anon_refund")).toHaveLength(1);
  });
});

describe("a platform-wide bucket", () => {
  it("is sent as agentShared, so one Claude user cannot spend every Claude user's sign-ups", async () => {
    const { jobAlertRequest } = await import("../../supabase/functions/agent-mcp/job-alert-tool");
    const a = { email: "me@example.com", q: "Nurse", remote: false };
    expect(JSON.parse(jobAlertRequest("https://x.supabase.co", "k", "a".repeat(16), a, true).init.body).agentShared).toBe(true);
    expect(JSON.parse(jobAlertRequest("https://x.supabase.co", "k", "a".repeat(16), a).init.body)).not.toHaveProperty("agentShared");
    const { readFileSync } = await import("node:fs");
    expect(readFileSync("supabase/functions/agent-mcp/index.ts", "utf8")).toContain('r.value, bucketSeed.startsWith("host:"));');
  });
});
