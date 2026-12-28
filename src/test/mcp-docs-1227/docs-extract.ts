/**
 * WHAT THE /docs/mcp PAGES SHOW, READ OFF THE SHIPPED SERVER (feat/1227-mcp-docs).
 *
 * Three files, each the server's own answer and never typed:
 *   tools.json     tools/list (keyless and with a key, per edition), prompts/list,
 *                  resources/list and initialize's serverInfo, protocol and build;
 *   examples.json  one tools/call per tool on a small fixture board, and its answer;
 *   errors.json    the answer to each kind of call the server refuses.
 * The fixture board is plainly an example (Example Labs, example.com), so no
 * reader mistakes an example answer for a live posting.
 */
import type { DocsServer } from "./docs-server";
import { FREE_KEY_RATE_PER_MIN } from "@/config/free-key-limits";
import { MCP_FREE_KEY_DAILY_QUOTA } from "@/config/mcp-tools";

/** A key-shaped credential (agent-mcp/oauth.ts API_KEY_PREFIX) that the faked check answers for. */
export const EXAMPLE_KEY = "rb_live_docs_example_key";
const KEYED = { authorization: `Bearer ${EXAMPLE_KEY}` };

/** The clock every answer is read at. */
export const DOCS_NOW = "2026-12-27T12:00:00.000Z";

// ── the fixture board ───────────────────────────────────────────────────────
export const J1 = "greenhouse:examplelabs:7012345";
export const J2 = "lever:examplehealth:3f0c2a91-7d1e-4b5a-9c31-0a2b4c6d8e10";
export const J_CLOSED = "ashby:exampleworks:5b9e1c02-0000-4000-8000-000000000001";

const DESCRIPTION =
  "Example Labs is hiring a Machine Learning Engineer to build and run ranking models.\n\n" +
  "What you will do: train and evaluate models in Python and PyTorch, ship them behind an API, and monitor them in production.\n\n" +
  "What we look for: 3+ years of machine learning engineering, Python, PyTorch, SQL, experience with AWS or GCP, and clear writing.\n\n" +
  "How to apply: apply on our careers page with your CV; there is no cover letter.";

const row = (id: string, o: Record<string, unknown>) => ({
  id,
  source: id.split(":")[0],
  companyToken: id.split(":")[1],
  postedAt: "2026-12-22T09:00:00Z",
  firstSeenAt: "2026-12-22T10:00:00Z",
  recheckedAt: "2026-12-27T11:30:00Z",
  ...o,
});
const JOBS = [
  row(J1, {
    title: "Machine Learning Engineer", company: "Example Labs", location: "Remote (US)", country: "US", workMode: "remote",
    employmentType: "full_time", department: "Applied ML", salary: "$150,000 - $185,000 per year", salaryMinAnnual: 150000, salaryMaxAnnual: 185000,
    salaryPeriod: "year", salaryCurrency: "USD", experienceBand: "mid", minYears: 3, applyUrl: "https://job-boards.greenhouse.io/examplelabs/jobs/7012345",
  }),
  row(J2, {
    title: "Senior Machine Learning Engineer, Clinical NLP", company: "Example Health", location: "Remote (US or Canada)", country: "US", workMode: "remote",
    employmentType: "full_time", department: "Data Science", experienceBand: "senior", minYears: 5, postedAt: "2026-12-24T15:00:00Z",
    applyUrl: "https://jobs.lever.co/examplehealth/3f0c2a91-7d1e-4b5a-9c31-0a2b4c6d8e10",
  }),
];

/** job-board's answers, by action, for the fixture board. */
export function fixtureBoard(body: Record<string, unknown>): Response {
  const ok = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
  const action = String(body.action ?? "search");
  if (action === "detail") {
    const job = JOBS.find((j) => j.id === body.id);
    return job ? ok({ job, description: DESCRIPTION }) : ok({ error: "Posting not found (it may have closed)" }, 404);
  }
  if (action === "exists") {
    const ids = (body.ids as string[]) ?? [];
    return ok({ open: Object.fromEntries(ids.map((i) => [i, JOBS.some((j) => j.id === i)])), rowTest: "served", unknown: [] });
  }
  if (action === "resolve") {
    const refs = (body.refs as string[]) ?? [];
    return ok({ resolved: Object.fromEntries(refs.map((r) => [r, { id: JOBS.some((j) => j.id === r) ? r : null }])) });
  }
  if (action === "list") {
    return ok({ jobs: JOBS.slice(0, 1), totalAllCompanies: 1000, trackedTotal: 1200, companiesOpenCount: 40, categories: { engineering: 1, data: 1, healthcare: 1 }, refreshedAt: "2026-12-27T11:55:00Z" });
  }
  return ok({ jobs: JOBS, total: JOBS.length, hasMore: false });
}

/** job-fit's answer for the fixture board. */
export function fixtureFit(body: Record<string, unknown>): Response {
  const ids = (body.ids as string[]) ?? [];
  const fits = Object.fromEntries(ids.map((i) => [i, i === J1 ? 78 : 61]));
  const matched = Object.fromEntries(ids.map((i) => [i, ["machine learning", "python", "pytorch", "sql"]]));
  const missing = Object.fromEntries(ids.map((i) => [i, i === J1 ? ["gcp"] : ["clinical nlp", "spark"]]));
  return new Response(JSON.stringify({ fits, matched, missing }), { status: 200 });
}

/**
 * A key the check allows: a confirmed free key, mid-day. The DB holds a key's
 * caps, so they come from the constants the server and the pages share
 * (FREE_KEY_RATE_PER_MIN, MCP_FREE_KEY_DAILY_QUOTA); a cap that moves moves
 * here, and the committed docs fail until regenerated.
 */
export const ALLOWED_KEY = { is_allowed: true, deny_reason: null, api_key_id: "key-docs-example", key_tier: "free", rate_limit: FREE_KEY_RATE_PER_MIN, rate_used: 3, quota_limit: MCP_FREE_KEY_DAILY_QUOTA, quota_used: 41 };
const DENIED = (deny_reason: string) => ({ ...ALLOWED_KEY, is_allowed: false, deny_reason, rate_used: deny_reason === "rate_limited" ? FREE_KEY_RATE_PER_MIN : 3, quota_used: deny_reason === "quota_exceeded" ? MCP_FREE_KEY_DAILY_QUOTA : 41 });

/** The caps the handler sent mcp_anon_check_v2 on its last call, for the guard test. */
export const lastMeterArgs: { value: Record<string, unknown> | null } = { value: null };
/**
 * The keyless meter (mcp_anon_check_v2) answers with the caps the HANDLER SENT
 * (p_bucket_cap, p_global_cap, p_overall_cap, p_minute_cap), never typed ones:
 * a cap changed in allowance.ts changes the answer, and so the refusal text.
 * `refused_by` spends the named bucket to its cap.
 */
const meter = (refused_by: string | null) => (args: Record<string, unknown>) => {
  lastMeterArgs.value = args;
  const bucket = Number(args.p_bucket_cap), share = Number(args.p_global_cap), overall = Number(args.p_overall_cap), minute = Number(args.p_minute_cap);
  return {
    data: {
      allowed: !refused_by, refused_by,
      bucket_used: refused_by === "bucket" ? bucket : Math.min(12, bucket), bucket_cap: bucket,
      share_used: refused_by === "share" ? share : Math.floor(share * 0.21), share_cap: share,
      overall_used: Math.floor(overall * 0.256), overall_cap: overall,
      minute_used: refused_by === "minute" ? minute : Math.min(2, minute), minute_cap: minute,
    },
    error: null,
  };
};
const METER_OK = meter(null);
const METER = (refused_by: string) => meter(refused_by);

// ── one call per tool ───────────────────────────────────────────────────────

const CV_TEXT =
  "Machine learning engineer with four years of experience training and deploying ranking and recommendation models in Python and PyTorch. " +
  "Built feature pipelines in SQL and Spark on AWS, served models behind REST APIs, and ran A/B tests. BSc in Computer Science.";

/** The example call for each tool: its arguments, and whether it is sent with a key. */
export const EXAMPLE_CALLS: Record<string, { arguments: Record<string, unknown>; withKey?: boolean }> = {
  search_jobs: { arguments: { query: "machine learning engineer", remote: true, maxAgeDays: 7 } },
  get_job: { arguments: { id: J1 } },
  get_jobs: { arguments: { ids: [J1, J2] } },
  check_jobs_open: { arguments: { ids: [J1, J2, J_CLOSED] } },
  apply_myself: { arguments: { id: J1 } },
  fit_resume: { arguments: { resumeText: CV_TEXT, query: "machine learning engineer", remote: true, limit: 2 }, withKey: true },
  board_stats: { arguments: {} },
  employer_hiring_record: { arguments: { companyTokens: ["examplelabs"] } },
  employer_growth: { arguments: { companyTokens: ["examplelabs"] } },
  create_job_alert: { arguments: { email: "you@example.com", query: "machine learning engineer", remote: true } },
  make_job_board_widget: { arguments: { query: "nurse", location: "Texas", limit: 5 } },
  key_status: { arguments: {}, withKey: true },
  search: { arguments: { query: "machine learning engineer remote" } },
  fetch: { arguments: { id: J1 } },
};

type Tool = { name: string; title?: string; description: string; inputSchema: unknown; outputSchema?: unknown; annotations?: unknown };
const toolsOf = (b: Record<string, unknown>): Tool[] => ((b.result as { tools?: Tool[] } | undefined)?.tools ?? []);

/** The answer of a tools/call as the page shows it: the structured result, or the error and its fix. */
function answerOf(body: Record<string, unknown>): { isError: boolean; answer: unknown } {
  const result = body.result as { isError?: boolean; content?: Array<{ type: string; text?: string }>; structuredContent?: unknown } | undefined;
  if (!result) return { isError: true, answer: body.error ?? body };
  const text = result.content?.find((c) => c.type === "text")?.text ?? "";
  let parsed: unknown = text;
  try { parsed = JSON.parse(text); } catch { /* a text answer stays text */ }
  return { isError: result.isError === true, answer: result.structuredContent ?? parsed };
}

export interface DocsData {
  tools: Record<string, unknown>;
  examples: Record<string, unknown>;
  errors: Array<Record<string, unknown>>;
}

export async function extractDocsData(s: DocsServer): Promise<DocsData> {
  s.board = fixtureBoard;
  s.fit = fixtureFit;
  s.answers.mcp_anon_check_v2 = METER_OK;
  s.answers.api_key_check = { data: ALLOWED_KEY, error: null };
  // A confirmed free key with 3 scorings spent today (_shared/fit-gate.ts reads these columns).
  s.answers.api_key_fit_allowance = { data: [{ fa_user_id: null, fa_confirmed: true, fa_proven: false, fa_used: 3 }], error: null };
  // One employer board: open roles and no takedowns yet, so no fill curve is read; no layoff filing.
  s.answers.get_company_hiring_health = { data: [{ company_token: "examplelabs", open_roles: 14, tracking_days: 120, feed_total: 14, closed_90d: 0, superseded_90d: 0 }], error: null };
  s.answers.get_employer_layoff_filings = { data: [], error: null };
  s.answers.get_company_growth = {
    data: [{ company_token: "examplelabs", verdict: "no-growth", unknown_reason: null, window_days: 7, baseline_day: "2026-12-20", baseline_served: 14, latest_day: "2026-12-27", latest_served: 14, net: 0, rate: 0, days_observed: 8, days_expected: 8 }],
    error: null,
  };
  s.alerts = () => new Response(JSON.stringify({ ok: true, check: "inbox" }), { status: 200 });

  // ── the listings ──
  const init = await s.rpc("initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "resumebooster-docs", version: "1" } });
  const initResult = init.body.result as { protocolVersion: string; serverInfo: Record<string, unknown> };
  const older = await s.rpc("initialize", { protocolVersion: "2024-11-05", capabilities: {} });
  const unknownRev = await s.rpc("initialize", { protocolVersion: "1999-01-01", capabilities: {} });
  const listed: Record<string, Tool[]> = {};
  for (const edition of ["claude", "chatgpt", "other"] as const) {
    listed[`${edition}:none`] = toolsOf((await s.rpc("tools/list", {}, { edition })).body);
    listed[`${edition}:key`] = toolsOf((await s.rpc("tools/list", {}, { edition, headers: KEYED })).body);
  }
  const all = listed["other:key"];
  const names = (k: string) => listed[k].map((t) => t.name);
  const tools = all.map((t) => {
    const byEdition: Record<string, string> = {};
    for (const edition of ["claude", "chatgpt"] as const) {
      const other = listed[`${edition}:key`].find((x) => x.name === t.name);
      if (other && other.description !== t.description) byEdition[edition] = other.description;
    }
    return {
      name: t.name,
      title: t.title ?? null,
      description: t.description,
      ...(Object.keys(byEdition).length ? { descriptionByEdition: byEdition } : {}),
      keyless: names("other:none").includes(t.name),
      listedOn: {
        claude: names("claude:key").includes(t.name),
        chatgpt: names("chatgpt:key").includes(t.name),
        other: true,
      },
      annotations: t.annotations ?? null,
      inputSchema: t.inputSchema,
      outputSchema: t.outputSchema ?? null,
    };
  });
  const prompts = (await s.rpc("prompts/list", {}, { headers: KEYED })).body.result as { prompts: unknown[] };
  const promptsKeyless = (await s.rpc("prompts/list", {})).body.result as { prompts: Array<{ name: string }> };
  const resources = (await s.rpc("resources/list", {}, { headers: KEYED })).body.result as { resources: unknown[] };
  const resourcesKeyless = (await s.rpc("resources/list", {})).body.result as { resources: Array<{ uri: string }> };
  const toolsJson = {
    source: "The shipped supabase/functions/agent-mcp handler's own answers (src/test/mcp-docs-1227/docs-extract.ts). Do not edit by hand: run MCP_DOCS_WRITE=1 npx vitest run src/test/mcp-docs-1227/the-mcp-docs-are-the-servers-own-answers.test.ts",
    fnBuild: init.headers.get("x-fn-build"),
    serverInfo: initResult.serverInfo,
    protocol: {
      latest: initResult.protocolVersion,
      askedOlder: { asked: "2024-11-05", answered: (older.body.result as { protocolVersion: string }).protocolVersion },
      askedUnknown: { asked: "1999-01-01", answered: (unknownRev.body.result as { protocolVersion: string }).protocolVersion },
    },
    tools,
    prompts: prompts.prompts,
    keylessPrompts: promptsKeyless.prompts.map((p) => p.name),
    resources: resources.resources,
    keylessResources: resourcesKeyless.resources.map((r) => r.uri),
  };

  // ── one example per tool ──
  const examples: Record<string, unknown> = {};
  for (const t of tools) {
    const ex = EXAMPLE_CALLS[t.name];
    if (!ex) continue;
    const r = await s.rpc("tools/call", { name: t.name, arguments: ex.arguments }, ex.withKey ? { headers: KEYED } : {});
    examples[t.name] = { arguments: ex.arguments, withKey: !!ex.withKey, ...answerOf(r.body) };
  }

  // ── the refusals ──
  const errors: Array<Record<string, unknown>> = [];
  const rawCase = async (id: string, request: string, init: Parameters<DocsServer["raw"]>[0]) => {
    const r = await s.raw(init);
    let body: unknown = r.text;
    try { body = JSON.parse(r.text); } catch { /* not JSON */ }
    errors.push({ id, request, status: r.status, ...bodyParts(body) });
  };
  const rpcCase = async (id: string, request: string, method: string, params: Record<string, unknown>, o: Parameters<DocsServer["rpc"]>[2] = {}) => {
    const r = await s.rpc(method, params, o);
    errors.push({ id, request, status: r.status, ...bodyParts(r.body) });
  };
  const JSON_HEADERS = { "content-type": "application/json", accept: "application/json, text/event-stream" };
  const msg = (method: string, params: Record<string, unknown> = {}, id = 1) => ({ jsonrpc: "2.0", id, method, params });

  await rawCase("opened-in-a-browser", "GET, as a browser opens it", { method: "GET", headers: { accept: "text/html" } });
  await rawCase("sse-transport", "GET with Accept: text/event-stream (a client set to the old sse transport)", { method: "GET", headers: { accept: "text/event-stream" } });
  await rawCase("listen-stream", "GET with Accept: text/event-stream and MCP-Protocol-Version (a listening stream)", { method: "GET", headers: { accept: "text/event-stream", "mcp-protocol-version": "2025-11-25" } });
  await rawCase("wrong-method", "PUT", { method: "PUT", headers: JSON_HEADERS, body: "{}" });
  await rawCase("wrong-content-type", "POST with Content-Type: text/plain", { headers: { "content-type": "text/plain" }, body: JSON.stringify(msg("ping")) });
  await rawCase("from-a-web-page", "POST from a web page (an Origin header)", { headers: { ...JSON_HEADERS, origin: "https://example.com" }, body: JSON.stringify(msg("ping")) });
  await rawCase("not-json", "POST whose body is not JSON", { headers: JSON_HEADERS, body: "jsonrpc=2.0" });
  await rawCase("not-a-message", "POST whose body is not a JSON-RPC object", { headers: JSON_HEADERS, body: "5" });
  await rawCase("batch-not-allowed", "a JSON array with MCP-Protocol-Version: 2025-06-18", { headers: { ...JSON_HEADERS, "mcp-protocol-version": "2025-06-18" }, body: JSON.stringify([msg("ping")]) });
  await rawCase("batch-too-big", "a JSON array of 11 messages", { headers: JSON_HEADERS, body: JSON.stringify(Array.from({ length: 11 }, (_, i) => msg("ping", {}, i + 1))) });
  await rawCase("batch-with-initialize", "initialize inside a JSON array", { headers: JSON_HEADERS, body: JSON.stringify([msg("initialize", { protocolVersion: "2025-03-26" })]) });
  await rpcCase("modern-revision", "server/discover (the stateless 2026-07-28 revision)", "server/discover", {});
  await rpcCase("unknown-method", "a method the server does not answer", "tools/execute", {});
  await rpcCase("unknown-tool", "tools/call with a name that means no tool", "tools/call", { name: "make_coffee", arguments: {} });
  await rpcCase("retired-tool", "tools/call request_application (the retired apply agent)", "tools/call", { name: "request_application", arguments: {} });
  await rpcCase("missing-argument", "get_job with no id", "tools/call", { name: "get_job", arguments: {} });
  await rpcCase("alert-address", "create_job_alert with an address that is not one", "tools/call", { name: "create_job_alert", arguments: { email: "not-an-address", query: "nurse" } });
  await rpcCase("needs-a-key", "fit_resume with no key or sign-in", "tools/call", { name: "fit_resume", arguments: { resumeText: CV_TEXT } });

  for (const [id, reason] of [["key-unknown", null], ["key-revoked", "revoked"], ["key-rate-limited", "rate_limited"], ["key-quota", "quota_exceeded"]] as const) {
    s.answers.api_key_check = { data: reason ? DENIED(reason) : null, error: null };
    await rpcCase(id, `fit_resume with a key the check ${reason ? `refuses (${reason})` : "does not recognise"}`, "tools/call", { name: "fit_resume", arguments: { resumeText: CV_TEXT } }, { headers: KEYED });
  }
  s.answers.api_key_check = { data: null, error: { message: "connection reset" } };
  await rpcCase("key-check-unavailable", "any keyed call while the key check cannot be read", "tools/call", { name: "fit_resume", arguments: { resumeText: CV_TEXT } }, { headers: KEYED });
  s.answers.api_key_check = { data: ALLOWED_KEY, error: null };

  for (const [id, refused] of [["keyless-day-spent", "bucket"], ["keyless-share-spent", "share"], ["keyless-minute", "minute"]] as const) {
    s.answers.mcp_anon_check_v2 = METER(refused);
    await rpcCase(id, `search_jobs with no key when the keyless meter refuses (${refused})`, "tools/call", { name: "search_jobs", arguments: { query: "nurse" } });
  }
  s.answers.mcp_anon_check_v2 = METER_OK;

  s.board = () => new Response("upstream unavailable", { status: 503 });
  await rpcCase("board-unreachable", "any job tool while job-board answers 503", "tools/call", { name: "get_job", arguments: { id: J1 } }, { headers: KEYED });
  s.board = fixtureBoard;

  return { tools: toolsJson, examples, errors };
}

/** A response body as the error table shows it: the JSON-RPC code, the message and the server's own fix. */
function bodyParts(body: unknown): Record<string, unknown> {
  if (Array.isArray(body)) return { batch: body.map((b) => bodyParts(b)) };
  if (!body || typeof body !== "object") return { text: String(body ?? "") };
  const b = body as Record<string, unknown>;
  if (b.error && typeof b.error === "object") {
    const e = b.error as { code?: number; message?: string; data?: unknown };
    return { rpcCode: e.code ?? null, message: e.message ?? "", ...(e.data !== undefined ? { data: e.data } : {}) };
  }
  if (typeof b.error === "string") return { message: b.error, ...(b.docs ? { docs: b.docs } : {}) };
  const result = b.result as { isError?: boolean; content?: Array<{ text?: string }>; _meta?: unknown } | undefined;
  if (result) {
    const text = result.content?.[0]?.text ?? "";
    let parsed: Record<string, unknown> = {};
    try { parsed = JSON.parse(text) as Record<string, unknown>; } catch { parsed = { error: text }; }
    return { isError: result.isError === true, message: String(parsed.error ?? text), ...(parsed.fix ? { fix: String(parsed.fix) } : {}) };
  }
  return { text: JSON.stringify(b).slice(0, 400) };
}
