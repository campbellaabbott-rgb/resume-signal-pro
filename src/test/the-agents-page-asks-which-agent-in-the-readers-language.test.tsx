/**
 * THE AGENTS PAGE ASKS WHICH AGENT IN THE READER'S LANGUAGE (sweep SH-03).
 *
 * /agents opens on one question and three tiles. The rest of the page was
 * already in agentConnect keys in nine languages, but the question, the line
 * under it, the "how you know it worked" label in each host's panel, the
 * troubleshooting summary with its two help lines, and every sentence the
 * server test prints were English literals, so a German reader was asked in
 * English which agent they use. They read agentConnect keys now; the test's
 * sentences are built from keys too, with the app names joined the way the
 * reader's language joins a list.
 *
 * The steps each host shows (src/config/mcp-tools.ts) belong to the connector
 * lane and are not judged here; the test box's own heading and button are
 * still English and are named in the round's hand-ins.
 *
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import i18n from "@/i18n";
import { LOCALE_FILES, readLocale } from "./helpers/locale-strings";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: async () => ({ data: null, error: null }) },
    from: () => stubTable(),
    rpc: async () => ({ data: null, error: null }),
  },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null, loading: false }), safeNextPath: (s: string) => s }));
function stubTable() {
  const th: Record<string, unknown> = {};
  const self = () => th;
  for (const k of ["select", "eq", "is", "not", "order", "limit", "in"]) th[k] = self;
  th.maybeSingle = async () => ({ data: null });
  th.then = (ok: (v: unknown) => void) => Promise.resolve({ data: null, error: null }).then(ok);
  return th;
}

import { MCP_ANON_CAPS, MCP_SIGN_IN_META_KEY } from "../config/mcp-tools";
import { MCP_URL, describeTest, type McpTestReport } from "../lib/mcp-test";
import AgentConnect from "../pages/AgentConnect";

vi.setConfig({ testTimeout: 30_000 });
const SLOW = { timeout: 4000 } as const;

type AC = Record<string, string>;
const DE_BUNDLE = readLocale("de.json");
const EN = (readLocale("en.json") as Record<string, AC>).agentConnect;
const DE = (DE_BUNDLE as Record<string, AC>).agentConnect;

/** The English lines the page carried as literals, which a German page must not show. */
const ENGLISH_CHROME = [
  "Which agent do you use?",
  "Pick one. You will see only the steps for that app.",
  "How you know it worked:",
  "If it does not work",
  "Each row quotes what the server or your app actually says.",
  "Rows for the other sign-in state are hidden.",
];

/** Pieces of every sentence the server test prints in English. */
const ENGLISH_RESULT = ["The server answered", "version test", "Search works with no key", "free calls left today", "Sign-in for", "switched on", "those apps show a Connect card"];

/** The keys the switchboard and the test's sentences read. */
const KEYS = [
  "pickerHeading", "pickerLead", "verifyLabel", "troubleTitle", "troubleLead", "troubleHidden",
  "signInOn", "signInOff", "signInUnknown", "signInUnknownChecked",
  "testUnreached", "testNoResponse", "testHead", "testUnnamed", "testUnknownVersion",
  "testSearchOk", "testSearchOkLeftUnknown", "testWorld", "testRefused", "testDidNotRun", "testNoAnswer", "testSignIn",
];

function hookFetch() {
  const spy = vi.fn(async (u: string, init?: RequestInit) => {
    if (String(u) === MCP_URL) {
      const { method } = JSON.parse(String(init?.body)) as { method: string };
      const result =
        method === "initialize" ? { serverInfo: { name: "resumebooster-job-board", version: "test" }, _meta: { [MCP_SIGN_IN_META_KEY]: { state: "on" } } }
        : method === "tools/list" ? { tools: [{}, {}] }
        : method === "prompts/list" ? { prompts: [{}] }
        : { content: [{ type: "text", text: JSON.stringify({ jobs: Array.from({ length: MCP_ANON_CAPS.searchRows }, () => ({})), unkeyed: { callsLeftToday: 20, ipCap: MCP_ANON_CAPS.perAddressPerDay } }) }] };
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }), { status: 200, headers: { "X-Unkeyed-Remaining": "20" } });
    }
    return new Response("{}", { status: 200 });
  });
  vi.stubGlobal("fetch", spy);
  Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn(async () => undefined) }, configurable: true });
  return spy;
}
const mount = () => render(<HelmetProvider><MemoryRouter initialEntries={["/agents"]}><AgentConnect /></MemoryRouter></HelmetProvider>);
const fill = (s: string, values: Record<string, string | number>) => s.replace(/\{\{(\w+)\}\}/g, (_m, k: string) => String(values[k] ?? ""));

describe("the agents page in German", () => {
  beforeEach(async () => {
    try { localStorage.clear(); } catch { /* blocked */ }
    window.history.replaceState(null, "", "/agents");
    i18n.addResourceBundle("de", "translation", DE_BUNDLE, true, true);
    await i18n.changeLanguage("de");
  });
  afterEach(async () => {
    cleanup();
    vi.unstubAllGlobals();
    await i18n.changeLanguage("en");
  });

  it("asks which agent, and says how to pick, in German", () => {
    hookFetch();
    mount();
    expect(screen.getByRole("heading", { level: 2, name: DE.pickerHeading })).toBeTruthy();
    expect(screen.getByRole("group", { name: DE.pickerHeading })).toBeTruthy();
    const body = document.body.textContent ?? "";
    expect(body).toContain(DE.pickerLead);
    expect(body).toContain(DE.troubleTitle);
    expect(body).toContain(DE.troubleLead);
    for (const s of ENGLISH_CHROME) expect(body, `the German page still says "${s}"`).not.toContain(s);
  });

  it("a host's panel says how you know it worked in German", async () => {
    hookFetch();
    mount();
    fireEvent.click(document.querySelector('[data-host="claude"]')!);
    await waitFor(() => expect(document.querySelector("section#claude")).not.toBeNull(), SLOW);
    const panel = document.querySelector("section#claude")!.textContent ?? "";
    expect(panel).toContain(DE.verifyLabel);
    for (const s of ENGLISH_CHROME) expect(document.body.textContent, `the German page still says "${s}"`).not.toContain(s);
  });

  it("the server test reports in German, with the app names joined in German", async () => {
    hookFetch();
    mount();
    const box = document.querySelector("[data-test-result]")!.parentElement!;
    fireEvent.click(box.querySelector("button")!);
    await waitFor(() => expect(document.querySelector("[data-test-result]")!.textContent).toContain(fill(DE.testHead, { name: "resumebooster-job-board", version: "test", tools: 2, prompts: 1 })), SLOW);
    const result = document.querySelector("[data-test-result]")!.textContent!;
    expect(result).toContain(fill(DE.testSignIn, { hosts: "Claude und ChatGPT", clause: DE.signInOn }));
    expect(result).toContain(DE.testSearchOk.split("{{asked}}")[0]);
    expect(result).toContain(`${MCP_ANON_CAPS.searchRows}`);
    for (const s of ENGLISH_RESULT) expect(result, `the German result still says "${s}"`).not.toContain(s);
  });
});

describe("the sentences the test prints", () => {
  const report: McpTestReport = {
    reached: true, status: 200, rpcError: null, serverName: "resumebooster-job-board", serverVersion: "test", toolCount: 2, promptCount: 1,
    search: { ok: true, rows: MCP_ANON_CAPS.searchRows, left: 20, ipCap: MCP_ANON_CAPS.perAddressPerDay, globalLeft: 5 },
    signIn: { state: "off", checkedAt: null },
  } as unknown as McpTestReport;

  it("in English, with no translator handed in, read exactly as the English file says", () => {
    const text = describeTest(report);
    expect(text).toContain(fill(EN.testHead, { name: "resumebooster-job-board", version: "test", tools: 2, prompts: 1 }));
    expect(text).toContain(` ${fill(EN.testWorld, { n: 5 })}.`);
    expect(text).toContain(EN.testSignIn.split("{{hosts}}")[0]);
    expect(text).not.toMatch(/\{\{|agentConnect\./);
  });

  it.each(LOCALE_FILES)("%s carries every key, with the same placeholders as English", (file) => {
    const ac = (readLocale(file) as Record<string, AC>).agentConnect;
    const holes = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
    for (const k of KEYS) {
      expect(typeof ac[k], `${file} agentConnect.${k}`).toBe("string");
      expect(holes(ac[k]), `${file} agentConnect.${k} placeholders`).toEqual(holes(EN[k]));
      if (!file.startsWith("en")) expect(ac[k], `${file} agentConnect.${k} is the English`).not.toBe(EN[k]);
    }
  });
});
