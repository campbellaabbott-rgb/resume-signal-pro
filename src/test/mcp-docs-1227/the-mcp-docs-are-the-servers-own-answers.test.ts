// @vitest-environment node
/**
 * THE MCP DOCS ARE THE SERVER'S OWN ANSWERS (feat/1227-mcp-docs).
 *
 * /docs/mcp renders its tool reference, its example answers and its error
 * table from src/data/mcp-docs/{tools,examples,errors}.json. Those files are
 * what the shipped agent-mcp handler answers (./docs-extract.ts boots it with
 * only its neighbours faked). This test boots it again and fails when the
 * server's answer and the committed file part: a tool renamed, a description
 * reworded, an argument added or a refusal reworded without the docs moving
 * with it (the claim-drift rule). The fix is one command:
 *
 *   MCP_DOCS_WRITE=1 npx vitest run src/test/mcp-docs-1227/the-mcp-docs-are-the-servers-own-answers.test.ts
 *
 * which writes the three files from the server. Review the diff: it is what
 * the page will now say.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { bootDocsServer } from "./docs-server";
import { DOCS_NOW, EXAMPLE_CALLS, extractDocsData, type DocsData } from "./docs-extract";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 180_000 });

const DATA = resolve(__dirname, "../../data/mcp-docs");
const FILES = { tools: "tools.json", examples: "examples.json", errors: "errors.json" } as const;
const WRITE = process.env.MCP_DOCS_WRITE === "1";
const REGENERATE = "run MCP_DOCS_WRITE=1 npx vitest run src/test/mcp-docs-1227/the-mcp-docs-are-the-servers-own-answers.test.ts and commit src/data/mcp-docs/";

let live: DocsData;
beforeAll(async () => {
  vi.useFakeTimers({ now: new Date(DOCS_NOW), toFake: ["Date"] });
  try {
    live = await extractDocsData(await bootDocsServer());
  } finally {
    vi.useRealTimers();
  }
  // Round-trip, so undefined fields compare as the file stores them.
  live = JSON.parse(JSON.stringify(live)) as DocsData;
  if (WRITE) for (const [k, f] of Object.entries(FILES)) writeFileSync(resolve(DATA, f), `${JSON.stringify(live[k as keyof DocsData], null, 2)}\n`);
});

const committed = (k: keyof typeof FILES): unknown => JSON.parse(readFileSync(resolve(DATA, FILES[k]), "utf8"));

describe("the committed docs data is what the server answers", () => {
  it("tools.json: every tool's name, title, description and schemas, the prompts, resources, build and protocol", () => {
    const want = live.tools as { tools: Array<{ name: string }> };
    const have = committed("tools") as { tools: Array<{ name: string }> };
    expect(have.tools.map((t) => t.name), `the tool list moved: ${REGENERATE}`).toEqual(want.tools.map((t) => t.name));
    for (const t of want.tools) {
      expect(have.tools.find((x) => x.name === t.name), `${t.name} moved: ${REGENERATE}`).toEqual(t);
    }
    expect(have, REGENERATE).toEqual(want);
  });
  it("examples.json: each example call's answer", () => {
    expect(committed("examples"), REGENERATE).toEqual(live.examples);
  });
  it("errors.json: each refusal's status, code, message and fix", () => {
    expect(committed("errors"), REGENERATE).toEqual(live.errors);
  });
});

describe("the examples are calls a reader can copy", () => {
  type Schema = { type?: string | string[]; properties?: Record<string, Schema>; required?: string[]; items?: Schema; enum?: unknown[]; maxItems?: number };
  const typeOk = (v: unknown, t: string | string[] | undefined): boolean => {
    if (!t) return true;
    const ts = Array.isArray(t) ? t : [t];
    return ts.some((x) =>
      x === "null" ? v === null
        : x === "array" ? Array.isArray(v)
        : x === "integer" ? Number.isInteger(v)
        : x === "object" ? !!v && typeof v === "object" && !Array.isArray(v)
        : typeof v === x);
  };
  const tools = () => (live.tools as { tools: Array<{ name: string; inputSchema: Schema; outputSchema: Schema | null }> }).tools;

  it("every listed tool has an example, and every example names a listed tool", () => {
    expect(Object.keys(EXAMPLE_CALLS).sort()).toEqual(tools().map((t) => t.name).sort());
  });
  it("each example's arguments are declared by its tool, of the declared type, with every required one", () => {
    for (const t of tools()) {
      const args = EXAMPLE_CALLS[t.name].arguments;
      const props = t.inputSchema.properties ?? {};
      for (const r of t.inputSchema.required ?? []) expect(args, `${t.name} needs ${r}`).toHaveProperty(r);
      for (const [k, v] of Object.entries(args)) {
        expect(props, `${t.name} declares no ${k}`).toHaveProperty(k);
        expect(typeOk(v, props[k].type), `${t.name}.${k} is not ${String(props[k].type)}`).toBe(true);
        if (props[k].enum) expect(props[k].enum).toContain(v);
        if (props[k].maxItems && Array.isArray(v)) expect(v.length).toBeLessThanOrEqual(props[k].maxItems!);
      }
    }
  });
  it("each example is answered, not refused, and the answer carries its tool's required output fields", () => {
    for (const t of tools()) {
      const ex = (live.examples as Record<string, { isError: boolean; answer: Record<string, unknown> }>)[t.name];
      expect(ex.isError, `${t.name} refused its example: ${JSON.stringify(ex.answer).slice(0, 300)}`).toBe(false);
      for (const r of t.outputSchema?.required ?? []) expect(ex.answer, `${t.name}'s answer lacks ${r}`).toHaveProperty(r);
    }
  });
  it("every refusal case is answered as a refusal", () => {
    for (const e of live.errors as Array<{ id: string; status: number; rpcCode?: number; isError?: boolean; batch?: unknown[] }>) {
      const refused = e.status >= 400 || typeof e.rpcCode === "number" || e.isError === true || Array.isArray(e.batch);
      expect(refused, `${e.id} was answered as a success`).toBe(true);
    }
  });
});

describe("the fixture's caps are the constants, so a cap change fails the docs", () => {
  it("the keyless meter answers with the caps the handler sent, and those are allowance.ts' figures", async () => {
    const { ANON_ALLOWANCE } = await import("../../../supabase/functions/agent-mcp/allowance");
    const { lastMeterArgs } = await import("./docs-extract");
    // The last meter call of the extraction is a keyless call from outside both platforms (the edition the error cases use).
    const a = lastMeterArgs.value as Record<string, unknown>;
    expect(a, "the extraction never reached mcp_anon_check_v2").toBeTruthy();
    expect(a.p_overall_cap).toBe(ANON_ALLOWANCE.overallPerDay);
    expect(a.p_global_cap).toBe(ANON_ALLOWANCE.shares.other);
    expect(a.p_minute_cap).toBe(ANON_ALLOWANCE.perMinute.other);
    expect(a.p_bucket_cap).toBe(ANON_ALLOWANCE.otherPerConnection);
    // And the refusal text the docs print carries them.
    const byId = Object.fromEntries((live.errors as Array<{ id: string; text?: string; message?: string }>).map((e) => [e.id, e.text ?? e.message ?? ""]));
    expect(byId["keyless-day-spent"]).toContain(`${ANON_ALLOWANCE.otherPerConnection} lookups a day`);
    expect(byId["keyless-share-spent"]).toContain(`${ANON_ALLOWANCE.shares.other.toLocaleString("en-US")} lookups a day`);
    expect(byId["keyless-minute"]).toContain(`(${ANON_ALLOWANCE.perMinute.other} of ${ANON_ALLOWANCE.perMinute.other})`);
  });
  it("the key fixture's rate and quota are the constants the server and the pages share", async () => {
    const { ALLOWED_KEY } = await import("./docs-extract");
    const { FREE_KEY_RATE_PER_MIN } = await import("@/config/free-key-limits");
    const { MCP_FREE_KEY_DAILY_QUOTA } = await import("@/config/mcp-tools");
    const src = readFileSync(resolve(__dirname, "../../../supabase/functions/agent-mcp/index.ts"), "utf8");
    expect(src).toContain(`const FREE_KEY_DAILY_QUOTA = ${MCP_FREE_KEY_DAILY_QUOTA};`);
    expect(src).toContain(`const FREE_KEY_RATE_PER_MIN = ${FREE_KEY_RATE_PER_MIN};`);
    expect(ALLOWED_KEY.rate_limit).toBe(FREE_KEY_RATE_PER_MIN);
    expect(ALLOWED_KEY.quota_limit).toBe(MCP_FREE_KEY_DAILY_QUOTA);
    const byId = Object.fromEntries((live.errors as Array<{ id: string; text?: string; message?: string }>).map((e) => [e.id, e.text ?? e.message ?? ""]));
    expect(byId["key-rate-limited"]).toContain(`${FREE_KEY_RATE_PER_MIN} requests/minute`);
    expect(byId["key-quota"]).toContain(`${MCP_FREE_KEY_DAILY_QUOTA} requests`);
  });
});
