/**
 * THE SHIPPED agent-mcp HANDLER, BOOTED FOR THE DOCS (feat/1227-mcp-docs).
 *
 * The /docs/mcp pages describe what the server answers. A copy of a fact in
 * another runtime goes stale without anyone noticing (the claim-drift rule),
 * so the docs data in src/data/mcp-docs/*.json is not typed: it is what this
 * handler answers. The handler is the real supabase/functions/agent-mcp
 * bundle (src/test/helpers/edge-harness.ts), with only its neighbours faked:
 * the database answers what each case sets, job-board answers a small
 * fixture board, and the network is otherwise refused. The clock is fixed, so
 * two runs on the same code write the same bytes.
 *
 * Read by src/test/mcp-docs-1227/the-mcp-docs-are-the-servers-own-answers.test.ts,
 * which compares the result with the committed JSON and, run with
 * MCP_DOCS_WRITE=1, writes it.
 */
import { loadEdgeHandler, type EdgeHandler } from "../helpers/edge-harness";

/** The address a call comes from: TEST-NET-3, outside both chat platforms. */
const OTHER_ADDRESS = "203.0.113.7";
/** Inside Anthropic's published range (agent-mcp CLAUDE_EGRESS_V4): the Claude edition. */
const CLAUDE_ADDRESS = "160.79.104.10";
/** The site's own address in the fixture. */
const URL_BASE = "https://harness.supabase.co/functions/v1/agent-mcp";

/** A small Greenhouse form for the example posting: the shapes readGreenhouse (_shared/application-form.ts) reads. */
const GREENHOUSE_FORM = {
  questions: [
    { label: "First Name", required: true, fields: [{ type: "input_text" }] },
    { label: "Last Name", required: true, fields: [{ type: "input_text" }] },
    { label: "Email", required: true, fields: [{ type: "input_text" }] },
    { label: "Resume/CV", required: true, fields: [{ type: "input_file" }] },
    { label: "Are you legally authorized to work in the United States?", required: true, fields: [{ type: "multi_value_single_select", values: [{ label: "Yes", value: 1 }, { label: "No", value: 0 }] }] },
    { label: "Tell us about a model you shipped to production and how you monitored it.", required: false, fields: [{ type: "textarea" }] },
  ],
  compliance: [{ type: "eeoc" }],
};

export type DbAnswer = { data: unknown; error: { message: string } | null };

export interface DocsServer {
  /** What an RPC answers, by name; unset names answer { data: null, error: null }. */
  answers: Record<string, DbAnswer | ((args: Record<string, unknown>) => DbAnswer)>;
  /** What job-board answers a body. */
  board: (body: Record<string, unknown>) => Response | Promise<Response>;
  /** What job-alerts (create_job_alert's service) answers a body. */
  alerts: (body: Record<string, unknown>) => Response | Promise<Response>;
  /** What job-fit (the scorer fit_resume calls) answers a body. */
  fit: (body: Record<string, unknown>) => Response | Promise<Response>;
  /** Any request, answered by the shipped handler. */
  raw: (init: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{ status: number; headers: Headers; text: string }>;
  /** One JSON-RPC message, POSTed. */
  rpc: (method: string, params?: Record<string, unknown>, o?: { headers?: Record<string, string>; edition?: "claude" | "chatgpt" | "other"; id?: number }) => Promise<{ status: number; headers: Headers; body: Record<string, unknown> }>;
}

export async function bootDocsServer(): Promise<DocsServer> {
  const g = globalThis as Record<string, unknown>;
  const env: Record<string, string> = {
    SUPABASE_URL: "https://harness.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service_harness",
    SUPABASE_ANON_KEY: "anon_harness",
    MCP_BUCKET_SECRET: "docs-harness-secret",
  };
  g.Deno = { env: { get: (k: string) => env[k] }, serve: (h: unknown) => { g.__edgeHandler = h; } };
  const s: DocsServer = {
    answers: {},
    board: () => new Response(JSON.stringify({ jobs: [], total: 0, hasMore: false }), { status: 200 }),
    fit: () => new Response(JSON.stringify({ fits: {} }), { status: 200 }),
    alerts: () => new Response(JSON.stringify({ ok: true, check: "inbox" }), { status: 200 }),
    raw: async () => ({ status: 0, headers: new Headers(), text: "" }),
    rpc: async () => ({ status: 0, headers: new Headers(), body: {} }),
  };
  g.fetch = async (url: string, init: { body?: string } = {}) => {
    const u = String(url);
    // OpenAI's egress list: one TEST-NET-2 block, so no real address is read as ChatGPT's.
    if (u === "https://openai.com/chatgpt-connectors.json") return new Response(JSON.stringify({ creationTime: "2026-10-06T23:18:01", prefixes: [{ ipv4Prefix: "198.51.100.0/24" }] }), { status: 200 });
    if (u.endsWith("/functions/v1/job-board")) return await s.board(JSON.parse(String(init.body ?? "{}")) as Record<string, unknown>);
    if (u.endsWith("/functions/v1/job-alerts")) return await s.alerts(JSON.parse(String(init.body ?? "{}")) as Record<string, unknown>);
    if (u.endsWith("/functions/v1/job-fit")) return await s.fit(JSON.parse(String(init.body ?? "{}")) as Record<string, unknown>);
    if (u.endsWith("/functions/v1/notify-owner")) return new Response(JSON.stringify({ success: true }), { status: 200 });
    // The example employer's Greenhouse form (the public job-board API apply_myself reads).
    if (u.startsWith("https://boards-api.greenhouse.io/v1/boards/examplelabs/jobs/")) return new Response(JSON.stringify(GREENHOUSE_FORM), { status: 200 });
    // The sign-in probe and anything else: not reached, as with the network off.
    throw new Error(`docs harness: no network (${u.slice(0, 80)})`);
  };
  const thenable = (result: () => unknown): unknown => {
    const p: unknown = new Proxy({}, {
      get(_t, prop) {
        if (prop === "then") return (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve().then(result).then(ok, no);
        if (prop === "maybeSingle" || prop === "single") {
          return () => Promise.resolve().then(result).then((r) => {
            const a = r as DbAnswer;
            return { data: Array.isArray(a.data) ? (a.data[0] ?? null) : a.data, error: a.error };
          });
        }
        return () => p;
      },
    });
    return p;
  };
  g.__docsMcpDb = {
    rpc: (name: string, args: Record<string, unknown>) => thenable(() => {
      const a = s.answers[name];
      return typeof a === "function" ? a(args) : a ?? { data: null, error: null };
    }),
    from: () => thenable(() => ({ data: null, error: null })),
  };
  const handler: EdgeHandler = await loadEdgeHandler("agent-mcp", {
    "https://esm.sh/@supabase/supabase-js@2.45.0": "export class SupabaseClient {} export function createClient() { return globalThis.__docsMcpDb; }",
  });
  s.raw = async ({ method = "POST", headers = {}, body }) => {
    const res = await handler(new Request(URL_BASE, { method, headers: { "x-forwarded-for": OTHER_ADDRESS, ...headers }, ...(body === undefined ? {} : { body }) }));
    return { status: res.status, headers: res.headers, text: await res.text() };
  };
  s.rpc = async (method, params = {}, o = {}) => {
    const edition = o.edition ?? "other";
    const headers: Record<string, string> = {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "x-forwarded-for": edition === "claude" ? CLAUDE_ADDRESS : OTHER_ADDRESS,
      ...(edition === "chatgpt" ? { "user-agent": "openai-mcp/1.0.0" } : {}),
      ...(o.headers ?? {}),
    };
    const r = await s.raw({ headers, body: JSON.stringify({ jsonrpc: "2.0", id: o.id ?? 1, method, params }) });
    let body: Record<string, unknown> = {};
    try { body = r.text ? JSON.parse(r.text) as Record<string, unknown> : {}; } catch { body = { unreadable: r.text.slice(0, 200) }; }
    return { status: r.status, headers: r.headers, body };
  };
  return s;
}
