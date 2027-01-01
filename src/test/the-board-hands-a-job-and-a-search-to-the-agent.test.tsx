// THE BOARD HANDS A JOB AND A SEARCH TO THE AGENT — and people find their way.
//
// Measured 2026-09-16 (Googlebot curls, handoff.md §0.2): the live /jobs
// prerender had 42 links and none to /agents; Jobs.tsx had zero occurrences
// of "/agents"; the header nav had no agents item and is hidden under 640px
// with no hamburger; a /jobs?job=<id> link was byte-identical to /jobs for a
// crawler, and nothing anywhere said the id in it is the argument the
// server's detail tools take. A person with a posting or a search on screen
// and an agent of their own had nothing to hand it.
//
// What this file pins, in three layers:
//
//   1. THE BUILDERS (src/lib/agent-handoff.ts), called, never grepped: the
//      posting prompt carries the id verbatim, the MCP URL and never a key;
//      every tool it names is one the mirror registers (and so, by the
//      the-page-says-six guard, one the server answers to); the search
//      mapper emits only keys the server's SEARCH_PROPERTIES declares — read
//      out of the Deno file, the pricing-truth pattern — with the four
//      renames applied and the one widening switch dropped.
//
//   2. THE BEHAVIOUR, judged by the request body (project_live_click_through):
//      the fetch hook is installed BEFORE the mount, DEV is stubbed off and
//      the page runs at the production hostname, so the analytics transport
//      really serialises — the funnel once recorded NOTHING because a bad
//      visitorId 400'd silently (project_analytics_visitor_id), which is why
//      every new event name here is proven to reach the JSON that leaves the
//      browser with the payload the plan names: agent_handoff_job
//      {host, id, sendable}, agent_deeplink_job {host, id},
//      agent_handoff_search {keys, host}, welcome_agent, and nav_agents under
//      testName "nav". Every variant is ≤ 30 characters (track-ab-event's cap;
//      a longer one 400s silently).
//
//   3. THE SOURCE PROPERTIES over comment-stripped code (project_guard_
//      literals): no typed rate or quota remains on the pages this lane
//      touched or in the prerender; the rate mirror equals the migration's
//      c_rate; the pass sentences interpolate in every locale; the private
//      routes are disallowed in every robots.txt block; the prerender's /jobs
//      block links /agents and its /agents block reads the prompt and
//      resource mirrors; the changelog entry is count-free everywhere.
//
// TEETH are proven on mutated copies at the end of each layer.
//
// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://resumebooster.work/jobs" }
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { allowAnalytics } from "./helpers/analytics-consent";
import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { choosePostingMenuItem } from "./helpers/posting-menu";
import type { ReactElement } from "react";

const invoke = vi.fn();
const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
    from: () => stubTable(),
    rpc: (...a: unknown[]) => rpc(...a),
  },
}));
// Signed out unless a case signs in (the save link's prompt differs by it).
const auth = vi.hoisted(() => ({ value: { user: null, session: null } as { user: unknown; session: unknown } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.value }));
// The toast is judged by what the page asked it to say: the <Toaster/> that
// paints it lives in App, not on this page.
const toastSpy = vi.fn();
vi.mock("@/hooks/use-toast", () => ({ toast: (...a: unknown[]) => toastSpy(...a), useToast: () => ({ toast: toastSpy, toasts: [] }) }));

/** Every row the page asked the tracker to insert (the save link must add none on load). */
const inserted: Array<Record<string, unknown>> = [];
function stubTable() {
  const th: Record<string, unknown> = {};
  const self = () => th;
  for (const k of ["select", "order", "eq", "not", "update", "in"]) th[k] = self;
  th.insert = (row: Record<string, unknown>) => { inserted.push(row); return th; };
  th.limit = async () => ({ data: [] });
  th.maybeSingle = async () => ({ data: null });
  th.then = (ok: (v: unknown) => void) => Promise.resolve({ data: [], error: null }).then(ok);
  return th;
}

import Jobs, { boardFilterBody, type BoardFilterState } from "../pages/Jobs";
import { saveRequestFrom } from "../components/jobs/SaveFromLinkPrompt";
import { Header } from "../components/Header";
import { MCP_URL, RATE_COPY } from "../pages/AgentConnect";
import { FREE_KEY_RATE_PER_MIN } from "../config/free-key-limits";
import { MCP_HOSTS, MCP_PAGE_HOSTS, MCP_CHOOSER_HOSTS, MCP_TOOL_NAMES, MCP_FREE_KEY_DAILY_QUOTA, MCP_PROMPTS, MCP_RESOURCES } from "../config/mcp-tools";
import { PASS } from "../config/products";
import { changelog } from "../data/changelog";
import {
  agentPrompt, agentDeepLink, DEEP_LINK_HOST_NAMES, HOST_STORAGE_KEY, SEARCH_ARG_DROPS, SEARCH_ARG_RENAMES,
  searchPrompt, setupPath, toSearchJobsArgs, tool, isWithheldSource, withheldVendorLabels,
} from "../lib/agent-handoff";

/** The hand-off's own fields: every tracked event also carries the visit stamp (sid, seq, human; src/lib/track-transport.ts VISIT_STAMP_KEYS), judged in a-visit-is-one-sitting-and-every-event-says-which-and-where-it-came-from. */
function ownMeta(m: unknown): Record<string, unknown> {
  const { sid: _sid, seq: _seq, human: _human, ...rest } = (m ?? {}) as Record<string, unknown>;
  return rest;
}

vi.setConfig({ testTimeout: 30_000 });

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
// Line comments first — a line comment holding `/*` (a path glob) would
// otherwise open a block that the block strip runs to the next `*/`.
const strip = (s: string) =>
  s.replace(/^\s*\/\/[^\n]*/gm, " ").replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\{\/\*[\s\S]*?\*\/\}/g, " ");
const SLOW = { timeout: 4000 } as const;
const DAY = 86_400_000;
const ago = (d: number) => new Date(Date.now() - d * DAY).toISOString();

// ───────────────────────── 1. the builders, called ─────────────────────────

/** The server's search_jobs argument names, parsed out of the Deno file. */
function serverSearchProperties(): string[] {
  const src = strip(read("supabase/functions/agent-mcp/index.ts"));
  const start = src.indexOf("const SEARCH_PROPERTIES = {");
  expect(start, "SEARCH_PROPERTIES not found in agent-mcp/index.ts").toBeGreaterThan(-1);
  // The object ends at the first line that is exactly `};` after the opener.
  const end = src.indexOf("\n};", start);
  const body = src.slice(start, end);
  const names = [...body.matchAll(/^\s{2}(\w+):\s*\{/gm)].map((m) => m[1]);
  expect(names.length, "no property names parsed").toBeGreaterThan(15);
  return names;
}

/** Every filter the board can carry, all switched on — the widest body it can send. */
const FULL_STATE: BoardFilterState = {
  q: "nurse -travel", location: "austin", remoteOnly: true, workMode: "", category: "healthcare", inclUncat: true,
  country: "US,GB", experience: "mid,senior", companyTokens: ["acme", "beta"], salaryFloor: 90000,
  salaryCeiling: 150000, payBasis: "salaried", statedPayOnly: true, includeUnstatedPay: true, maxYears: 5,
  department: "ICU", vendor: "greenhouse,lever", employmentType: "full_time,contract", hideAgencies: true, freshness: "7",
};

describe("1. the posting prompt", () => {
  const JOB = { id: "greenhouse:acme:1", sendable: false };
  it("calls apply_myself on the posting's id with the MCP URL, keeps the drafting rules, stops before Submit, and never carries a key", () => {
    const p = agentPrompt(JOB);
    expect(p).toContain(`job id "${JOB.id}"`);
    expect(p).toContain(MCP_URL);
    // CJ-05 / APPLY-1107-02: the hand-off walks the employer's real form
    // through apply_myself (unkeyed, its own forms allowance) instead of
    // fetching the posting and guessing what it asks. The rules ride in the
    // sentence: the person answers what is theirs, only CV-draftable
    // questions are drafted, every draft is shown first, nothing is sent.
    expect(p).toMatch(/call apply_myself with job id/);
    expect(p).toMatch(/format "markdown" if you cannot open a browser/);
    expect(p).toMatch(/ask me every question it marks you, your_details or your_documents, and any question about me whatever its mark/);
    // THE LIVE TOOL'S RULE 3 (agent-mcp on main: "only from the CV given in
    // this chat", and /agents step 1: give it in the chat). A CV kept in the
    // project is owner decision (5), and it moves with that server's deploy,
    // in the same frontend publish as the page's rule-3 mirror.
    expect(p).toMatch(/draft only the ones it marks draft_from_your_cv, from the CV I give you in this chat;/);
    expect(p).not.toMatch(/in this project|memory/);
    expect(p).toMatch(/show me every draft before it goes into the form, and stop before Submit\. I press Submit myself\./);
    expect(p).not.toMatch(/check_apply_support|request_application|send it|sent for me|submit it for me/i);
    expect(p).not.toMatch(/rb_live_/);
    expect(p.length).toBeLessThan(14_000); // the claude:// prefill cap
  });
  it("works where the connector is not added: it says where to add it and hands the employer's own link, or the board's page for the posting", () => {
    const withLink = agentPrompt({ ...JOB, applyUrl: "https://boards.greenhouse.io/acme/jobs/1", title: "Staff Engineer", company: "Acme" });
    expect(withLink).toMatch(/If that server is not connected here, tell me I can add it free at https:\/\/resumebooster\.work\/agents/);
    expect(withLink).toContain(`open the employer's apply link for "Staff Engineer" at Acme (https://boards.greenhouse.io/acme/jobs/1)`);
    const noLink = agentPrompt(JOB);
    expect(noLink).toContain(`open this posting on the board (https://resumebooster.work/jobs?job=${encodeURIComponent(JOB.id)})`);
    // The search prompt offers the same walk for any result picked, and the same setup line.
    const sp = searchPrompt({ query: "x" });
    expect(sp).toMatch(/for any I pick, offer apply_myself to walk me through the employer's form, and I submit it myself/);
    expect(sp).toMatch(/add it free at https:\/\/resumebooster\.work\/agents/);
  });
  it("the setup link for a host is that host's tile on /agents, and the page itself for a name with no tile", () => {
    for (const h of MCP_PAGE_HOSTS) expect(setupPath(h.name)).toBe(`/agents#${h.id}`);
    expect(setupPath("Cursor")).toBe("/agents");
  });
  it("a posting the retired apply agent could send gets the same prompt: no apply tool, nothing sent", () => {
    const p = agentPrompt({ ...JOB, sendable: true });
    expect(p).toBe(agentPrompt(JOB));
    expect(p).not.toMatch(/request_application/);
  });
  it("every tool a prompt names is one the mirror registers, and tool() refuses one it does not", () => {
    // apply_myself's own answeredBy values (you, your_details,
    // your_documents, draft_from_your_cv) are words the prompt quotes from
    // its answer, not tools; every other snake_case word must be a tool.
    const ANSWERED_BY = ["your_details", "your_documents", "draft_from_your_cv"];
    for (const p of [agentPrompt(JOB), agentPrompt({ ...JOB, sendable: true }), searchPrompt({ query: "x" }, { activelyHiring: true })]) {
      const named = [...p.matchAll(/\b([a-z]+_[a-z_]+|fetch)\b/g)].map((m) => m[1]).filter((n) => !ANSWERED_BY.includes(n));
      expect(named.length).toBeGreaterThan(0);
      for (const n of named) expect(MCP_TOOL_NAMES, `${n} is not a registered tool`).toContain(n);
    }
    expect(() => tool("who_is_hiring")).toThrow(/does not register/);
    // The source names tools only through tool(): a bare "call get_jobs" in
    // a template would bypass the check.
    const src = strip(read("src/lib/agent-handoff.ts"));
    for (const n of MCP_TOOL_NAMES) {
      const bare = new RegExp(`(?<!tool\\(")\\b${n}\\b(?!")`);
      expect(src.replace(/tool\("[a-z_]+"\)/g, "T"), `${n} is spelled outside tool() in agent-handoff.ts`).not.toMatch(bare);
    }
  });
  it("the deep link exists for the two documented schemes only, keyed by names the host mirror carries, and decodes to the prompt", () => {
    for (const n of DEEP_LINK_HOST_NAMES) expect(MCP_HOSTS.map((h) => h.name), `${n} is not a host in MCP_HOSTS`).toContain(n);
    expect(DEEP_LINK_HOST_NAMES.length).toBe(2);
    const p = agentPrompt(JOB);
    for (const n of DEEP_LINK_HOST_NAMES) {
      const link = agentDeepLink(n, p)!;
      expect(link).toMatch(/^claude:\/\/(claude\.ai|code)\/new\?q=/);
      expect(decodeURIComponent(link.split("?q=")[1])).toBe(p);
      expect(link).not.toMatch(/rb_live_/);
    }
    for (const h of MCP_HOSTS) if (!DEEP_LINK_HOST_NAMES.includes(h.name)) expect(agentDeepLink(h.name, p)).toBeNull();
  });
  it("the remembered host is ONE rule: every page that reads or writes it goes through agent-handoff, and the key is spelled once", () => {
    // The receipt and the switchboard once each kept their own copy of the
    // read (same key, same "only a page host" rule) — two implementations
    // that had to be edited in lockstep. Now the key literal lives in
    // agent-handoff.ts alone and both pages import the functions.
    const src = (p: string) => strip(read(p));
    // /agents/pass became the retirement notice (the apply pivot): it hands
    // nothing to an agent, so it reads and writes no host at all — checked
    // below by the literal walk, which allows the key in agent-handoff only.
    expect(src("src/pages/AgentPass.tsx")).not.toMatch(/rememberedHost|rememberHostName|localStorage/);
    for (const [page, fns] of [
      ["src/pages/AgentConnect.tsx", ["rememberedHostChoice", "rememberHostName"]],
      ["src/pages/Jobs.tsx", ["rememberedHostName", "rememberHostName"]],
    ] as const) {
      const text = src(page);
      expect(text, `${page} spells the storage key itself`).not.toContain(HOST_STORAGE_KEY);
      expect(text, `${page} declares its own HOST_STORAGE_KEY`).not.toMatch(/const HOST_STORAGE_KEY\b/);
      expect(text, `${page} reads localStorage for the host itself`).not.toMatch(/localStorage\.(getItem|setItem)\(HOST_STORAGE_KEY/);
      const imp = /import \{([^}]*)\} from "@\/lib\/agent-handoff"/.exec(text);
      expect(imp, `${page} does not import from agent-handoff`).toBeTruthy();
      for (const fn of fns) expect(imp![1].split(",").map((x) => x.trim()), `${page} does not import ${fn}`).toContain(fn);
    }
    // The literal itself: once, in the module that owns it — not in a page, a component or a lib beside it.
    const spelled: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(resolve(ROOT, dir), { withFileTypes: true })) {
        const rel = `${dir}/${f.name}`;
        if (f.isDirectory()) { if (rel !== "src/test") walk(rel); continue; }
        if (/\.(tsx?|mjs)$/.test(f.name) && read(rel).includes(HOST_STORAGE_KEY)) spelled.push(rel);
      }
    };
    walk("src");
    expect(spelled).toEqual(["src/lib/agent-handoff.ts"]);
  });
});

describe("1. the search mapper", () => {
  it("emits only keys the server's SEARCH_PROPERTIES declares, from the widest board body, with the sort beside them", () => {
    const server = serverSearchProperties();
    const body = boardFilterBody(FULL_STATE);
    // The widest body carries every board filter (a state that drops one is
    // a vacuous subset check). Nineteen since the agent-only filter left the
    // board with the retired apply agent (2026-10-12).
    expect(Object.keys(body).length).toBeGreaterThanOrEqual(19);
    const args = toSearchJobsArgs(body, "salary");
    for (const k of Object.keys(args)) expect(server, `${k} is not a search_jobs argument`).toContain(k);
    // The renames landed under the server's names and nothing under the board's.
    for (const [from, to] of Object.entries(SEARCH_ARG_RENAMES)) {
      // The board's agent-only filter is retired (2026-10-12): the mapper keeps
      // the rename for a saved search that carries it, and the board sends none.
      if (from === "sendableOnly") { expect(body).not.toHaveProperty(from); continue; }
      expect(body, `${from} is not in the board body — the rename is stale`).toHaveProperty(from);
      expect(args).toHaveProperty(to);
      expect(args).not.toHaveProperty(from);
    }
    expect(args.query).toBe("nurse -travel");
    // The retired agent's filter is dropped, never renamed into an argument
    // the server no longer declares (owner decision 2026-10-11).
    expect(args).not.toHaveProperty("agentReadyOnly");
    expect(args).not.toHaveProperty("sendableOnly");
    expect(args.salaryMin).toBe(90000);
    expect(args.salaryMax).toBe(150000);
    // The widening switch has no argument and is dropped, not renamed. The
    // board no longer sends the retired agent-only filter at all (design,
    // 2026-10-12), so for that one the mapper's drop covers saved searches.
    for (const k of SEARCH_ARG_DROPS) {
      if (k === "sendableOnly") expect(body).not.toHaveProperty(k);
      else expect(body).toHaveProperty(k);
      expect(args).not.toHaveProperty(k);
    }
    // The board's array becomes the server's comma list.
    expect(args.companies).toBe("acme,beta");
    expect(args.sort).toBe("salary");
    // Nothing the board did not send appears.
    expect(Object.keys(toSearchJobsArgs({}))).toEqual([]);
  });
  it("the search prompt carries the arguments as JSON, the URL, and names the client-side filter as not included", () => {
    const args = toSearchJobsArgs(boardFilterBody(FULL_STATE), "newest");
    const p = searchPrompt(args, { activelyHiring: true });
    expect(p).toContain(`search_jobs with ${JSON.stringify(args)}`);
    expect(p).toContain(MCP_URL);
    expect(p).toMatch(/"Actively hiring" filter is applied in the browser, not by search_jobs, so it is not included/);
    expect(searchPrompt(args)).not.toMatch(/Actively hiring/);
  });
  it("teeth: a key the server does not declare fails the subset check", () => {
    const server = serverSearchProperties();
    const stray = { ...toSearchJobsArgs(boardFilterBody(FULL_STATE)), includeUncategorised: true, q: "x" };
    const offenders = Object.keys(stray).filter((k) => !server.includes(k));
    expect(offenders).toEqual(["includeUncategorised", "q"]);
  });
});

// ───────────────────────── 2. behaviour, by the request body ───────────────

const ROWS = [
  {
    // breezy: a vendor the apply agent has an adapter for (SENDABLE_VENDORS),
    // so this row wears the chip and its prompt names the apply tool.
    id: "breezy:acme:1", source: "breezy", token: "acme", company: "Acme",
    title: "Staff Engineer", location: "Cambridge", country: "GB",
    salary: "$120,000 – $150,000", salaryMinAnnual: 120000, salaryMaxAnnual: 150000, salaryPeriod: "year", salaryCurrency: "USD",
    workMode: "remote", employmentType: "full_time", experienceBand: "senior", minYears: 6,
    category: "engineering", department: "Platform", agency: false,
    postedAt: ago(3), lastSeen: ago(3), recheckedAt: ago(0), applyUrl: "https://x/1", remote: true,
  },
  {
    id: "workday:beta:2", source: "workday", token: "beta", company: "Beta",
    title: "Warehouse Associate", location: "Austin, TX, USA", country: "US",
    salary: null, salaryMinAnnual: null, salaryMaxAnnual: null, salaryPeriod: null, salaryCurrency: null,
    workMode: "onsite", employmentType: "part_time", experienceBand: null, minYears: null,
    category: "operations", department: null, agency: false,
    postedAt: ago(1), lastSeen: ago(1), recheckedAt: null, applyUrl: "https://x/2", remote: false,
  },
];
type Body = Record<string, unknown>;

/** The analytics bodies that left the browser, in order — this lane's two
 *  test names only (the page also fires the conversion funnel's landing
 *  view on mount, which is not what is being judged here). */
const tracked = (spy: ReturnType<typeof vi.fn>) => spy.mock.calls
  .filter(([u]) => String(u).endsWith("/functions/v1/track-ab-event"))
  .map(([, init]) => JSON.parse(String((init as RequestInit).body)) as Body)
  .filter((b) => b.testName === "job_board" || b.testName === "nav");
const clipboard = () => (navigator.clipboard.writeText as unknown as ReturnType<typeof vi.fn>).mock.calls.map((c) => String(c[0]));

function hookFetch() {
  // BEFORE THE MOUNT, so the mount-time record is the baseline and a later
  // body is a change. DEV off and the production hostname (set per file
  // below) so postTrackEvent really serialises.
  vi.stubEnv("DEV", false);
  const spy = vi.fn(async () => new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", spy);
  Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn(async () => undefined) }, configurable: true });
  return spy;
}

function mount(path = "/jobs") {
  window.history.replaceState({}, "", path);
  rpc.mockImplementation(async () => ({ data: [], error: null }));
  invoke.mockImplementation(async (fn: string, a: { body?: Body } | undefined) => {
    const b = a?.body ?? {};
    if (fn === "job-fit") return { data: { terms: [] }, error: null };
    if (fn === "job-board" && b.action === "detail") return { data: { job: ROWS.find((r) => r.id === b.id) ?? null, description: "A role." } };
    if (fn === "job-board" && b.action === "facets") return { data: { categories: {}, refreshedAt: ago(0), sources: {}, sourcesAt: ago(0) }, error: null };
    if (fn === "job-board" && b.action === "list") {
      if (b.facetCounts) return { data: { categories: {} } };
      if (b.countOnly) return { data: { total: ROWS.length } };
      return { data: { jobs: ROWS, total: ROWS.length, totalAllCompanies: ROWS.length, companies: [], companiesCount: 0, categories: {}, failedSources: [], failedCount: 0, refreshedAt: null, hasMore: false } };
    }
    return { data: {} };
  });
  return render(<MemoryRouter><Jobs /></MemoryRouter>);
}
const text = () => document.body.textContent ?? "";
const settled = async () => waitFor(() => expect(text()).toContain("Staff Engineer"), SLOW);
/** The panel is open once its chooser is in the document (the card has none). */
const panelOpen = async () => waitFor(() => expect(screen.getAllByLabelText("Which agent?").length).toBeGreaterThan(0), SLOW);
const panelClosed = () => expect(screen.queryAllByLabelText("Which agent?").length).toBe(0);
const card = (needle: string) => Array.from(document.querySelectorAll<HTMLElement>("[data-job-id]")).find((c) => (c.textContent ?? "").includes(needle))!;
/** The panel's full control: the one beside Share (the card's copy has no chooser). */
const panelHandoff = () => screen.getAllByRole("button", { name: "Open in your agent" }).find((b) => b.parentElement?.querySelector('select[aria-label="Which agent?"]'))!;

describe("2. the hand-offs on /jobs, judged by the request body", () => {
  // The production hostname: isTrackingDisabled() reads window.location.
  beforeEach(() => {
    try { localStorage.clear(); sessionStorage.clear(); } catch { /* blocked */ }
    allowAnalytics();
    invoke.mockReset(); rpc.mockReset(); toastSpy.mockReset();
    // jsdom lets the URL be replaced within the same origin only; the file
    // runs under the environment option below so the origin IS production.
    expect(window.location.hostname).toBe("resumebooster.work");
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it("'Open in your agent' on the detail panel copies a prompt with the id and the MCP URL and fires agent_handoff_job {host, id, sendable}", async () => {
    const fetchSpy = hookFetch();
    mount(); await settled();
    fireEvent.click(card("Staff Engineer"));
    await panelOpen();
    const before = tracked(fetchSpy).length;
    fireEvent.click(panelHandoff());
    await waitFor(() => expect(clipboard().length).toBe(1), SLOW);
    const copied = clipboard()[0];
    expect(copied).toContain('job id "breezy:acme:1"');
    expect(copied).toContain(`(${MCP_URL})`);
    expect(copied).not.toMatch(/rb_live_/);
    // breezy was a sendable vendor; since the apply pivot the prompt is the
    // same for every posting: no apply tool, and the person applies.
    expect(copied).not.toMatch(/request_application/);
    expect(copied).toMatch(/call apply_myself with job id "breezy:acme:1"/);
    // The row's own employer link travels for an app with no connector.
    expect(copied).toContain(`open the employer's apply link for "Staff Engineer" at Acme (https://x/1)`);
    await waitFor(() => expect(tracked(fetchSpy).length).toBe(before + 1), SLOW);
    const ev = tracked(fetchSpy).at(-1)!;
    expect(ev.testName).toBe("job_board");
    expect(ev.variant).toBe("agent_handoff_job");
    expect(ev.eventType).toBe("view");
    expect(String(ev.visitorId)).toMatch(/^[0-9a-f-]{36}$/);
    expect(ownMeta(ev.metadata)).toEqual({ host: MCP_HOSTS[0].name, id: "breezy:acme:1", sendable: true });
    await waitFor(() => expect(toastSpy).toHaveBeenCalledTimes(1), SLOW);
    const t = toastSpy.mock.calls[0][0] as { title: string; description: ReactElement<{ href: string; children: string }> };
    expect(t.title).toBe("Prompt copied — paste it to your agent. It names this posting and our MCP server.");
    // CJ-05: anyone not connected yet is one link from their app's tile. A
    // plain anchor: the toaster mounts outside the router.
    expect(t.description.type).toBe("a");
    expect(t.description.props.href).toBe(`/agents#${MCP_HOSTS[0].id}`);
    expect(t.description.props.children).toBe("Not connected yet? Set it up");
    // The full control carries the same link, for the host picked in it.
    const setup = screen.getAllByRole("link", { name: "Not connected yet? Set it up" });
    expect(setup.length).toBeGreaterThan(0);
    for (const a of setup) expect(a.getAttribute("href")).toBe(`/agents#${MCP_HOSTS[0].id}`);
  });

  it("the chooser is the host mirror; picking a deep-link host renders a claude:// link that decodes to the prompt and fires agent_deeplink_job {host, id}", async () => {
    const fetchSpy = hookFetch();
    mount(); await settled();
    fireEvent.click(card("Warehouse Associate"));
    await panelOpen();
    // The panel is laid out once per breakpoint, so the chooser exists in
    // each copy; every copy is the host mirror, and each is driven below.
    const selects = screen.getAllByLabelText("Which agent?") as HTMLSelectElement[];
    // The page's tiles and nothing else: never "More…", never a host the
    // page sends to GitHub — a hand-off cannot name a host /agents has no
    // steps for.
    for (const select of selects) expect(Array.from(select.options).map((o) => o.value)).toEqual(MCP_CHOOSER_HOSTS.map((h) => h.name));
    expect(MCP_CHOOSER_HOSTS).toEqual(MCP_PAGE_HOSTS);
    expect(MCP_CHOOSER_HOSTS.map((h) => h.id)).not.toContain("more");
    for (const h of MCP_HOSTS.filter((x) => !x.page)) expect(MCP_CHOOSER_HOSTS.map((x) => x.name), `${h.name} offered though the page has no tile for it`).not.toContain(h.name);
    // A host with no documented prefill link gets no link at all.
    const plain = MCP_CHOOSER_HOSTS.find((h) => !DEEP_LINK_HOST_NAMES.includes(h.name))!.name;
    for (const select of selects) fireEvent.change(select, { target: { value: plain } });
    expect(screen.queryAllByRole("link", { name: /Open there/ })).toEqual([]);
    const host = DEEP_LINK_HOST_NAMES[0];
    for (const select of selects) fireEvent.change(select, { target: { value: host } });
    const link = (await screen.findAllByRole("link", { name: /Open there/ }))[0];
    const href = link.getAttribute("href")!;
    expect(href).toMatch(/^claude:\/\//);
    const prompt = decodeURIComponent(href.split("?q=")[1]);
    expect(prompt).toContain('job id "workday:beta:2"');
    expect(prompt).toContain(MCP_URL);
    expect(prompt).not.toMatch(/request_application/); // workday is not sendable
    // The pick is remembered under the shared key.
    expect(localStorage.getItem(HOST_STORAGE_KEY)).toBe(host);
    const before = tracked(fetchSpy).length;
    // jsdom cannot navigate a claude:// scheme; the click is what is judged.
    document.addEventListener("click", (e) => e.preventDefault(), { once: true, capture: false });
    fireEvent.click(link);
    await waitFor(() => expect(tracked(fetchSpy).length).toBe(before + 1), SLOW);
    const ev = tracked(fetchSpy).at(-1)!;
    expect(ev.variant).toBe("agent_deeplink_job");
    expect(ownMeta(ev.metadata)).toEqual({ host, id: "workday:beta:2" });
  });

  it("the card's copy of the control copies for the remembered host and asks nothing", async () => {
    const fetchSpy = hookFetch();
    localStorage.setItem(HOST_STORAGE_KEY, MCP_HOSTS[1].name);
    mount(); await settled();
    // Since pass B (2026-10-12) the card's copy of the control is the
    // "Open in Claude or ChatGPT" item of its ⋯ menu: one click, the
    // remembered host, no chooser.
    expect(card("Warehouse Associate").querySelector("select")).toBeNull();
    const before = tracked(fetchSpy).length;
    await choosePostingMenuItem(card("Warehouse Associate"), "Open in Claude or ChatGPT");
    await waitFor(() => expect(clipboard().length).toBe(1), SLOW);
    expect(clipboard()[0]).toContain('job id "workday:beta:2"');
    await waitFor(() => expect(tracked(fetchSpy).length).toBe(before + 1), SLOW);
    expect(ownMeta(tracked(fetchSpy).at(-1)!.metadata)).toEqual({ host: MCP_HOSTS[1].name, id: "workday:beta:2", sendable: false });
    // A card click did not also open the panel (stopPropagation).
    panelClosed();
  });

  it("'Send this search to my agent' copies exactly the search_jobs arguments for the filter state on screen, and fires agent_handoff_search {keys, host}", async () => {
    const fetchSpy = hookFetch();
    // A filter state from the address bar — the same one the list request
    // was built from, so the arguments handed over are the request's twin.
    mount("/jobs?q=nurse&location=austin&remote=1&salaryFloor=90000&salaryCeiling=150000&noAgencies=1&fresh=7&country=US,GB&inclUncat=1&category=healthcare&sort=salary&activelyHiring=1");
    // The two rows fall to the browser-side filters under this state; the
    // control is there regardless of what the list shows.
    await waitFor(() => expect(screen.getByRole("button", { name: "Send this search to my agent" })).toBeTruthy(), SLOW);
    const before = tracked(fetchSpy).length;
    fireEvent.click(screen.getByRole("button", { name: "Send this search to my agent" }));
    await waitFor(() => expect(clipboard().length).toBe(1), SLOW);
    const copied = clipboard()[0];
    const json = /search_jobs with (\{.*?\}) and show me/.exec(copied)?.[1] ?? "";
    expect(json, "no JSON argument object in the copied prompt").not.toBe("");
    const args = JSON.parse(json) as Body;
    // EXACTLY the arguments for this state: the renames, the widening switch
    // and the retired agent-ready filter dropped, the on-screen sort, nothing
    // the state did not carry.
    expect(args).toEqual({
      query: "nurse", location: "austin", remote: true, category: "healthcare",
      country: "US,GB", salaryMin: 90000, salaryMax: 150000, excludeAgencies: true, maxAgeDays: 7, sort: "salary",
    });
    expect(copied).toContain(MCP_URL);
    expect(copied).toMatch(/"Actively hiring" filter is applied in the browser/);
    // Every emitted key is one the server declares.
    const server = serverSearchProperties();
    for (const k of Object.keys(args)) expect(server).toContain(k);
    await waitFor(() => expect(tracked(fetchSpy).length).toBe(before + 1), SLOW);
    const ev = tracked(fetchSpy).at(-1)!;
    expect(ev.testName).toBe("job_board");
    expect(ev.variant).toBe("agent_handoff_search");
    expect(ownMeta(ev.metadata)).toEqual({ keys: Object.keys(args), host: MCP_HOSTS[0].name });
    // The toast names the browser-side filter as not included, in the
    // guarded moat wording the saved-search toast already uses.
    await waitFor(() => expect(toastSpy).toHaveBeenCalledTimes(1), SLOW);
    const t = toastSpy.mock.calls[0][0] as { title: string; description?: string };
    expect(t.title).toBe("Search copied as a prompt — paste it to your agent.");
    expect(t.description).toMatch(/“Actively hiring” filter[\s\S]*is applied in your browser, not on the board/);
    expect(t.description).not.toMatch(/\{\{/);
  });

  it("an unfiltered board hands over an empty argument object and the order on screen", async () => {
    hookFetch();
    mount(); await settled();
    fireEvent.click(screen.getByRole("button", { name: "Send this search to my agent" }));
    await waitFor(() => expect(clipboard().length).toBe(1), SLOW);
    const json = /search_jobs with (\{.*?\}) and show me/.exec(clipboard()[0])?.[1] ?? "";
    expect(JSON.parse(json)).toEqual({ sort: "newest" });
    await waitFor(() => expect(toastSpy).toHaveBeenCalledTimes(1), SLOW);
    expect((toastSpy.mock.calls[0][0] as { description?: string }).description).toBeUndefined();
  });

  it("the welcome strip's fourth entry links /agents and fires welcome_agent; no agent-can-apply chip is left on the card or the panel", async () => {
    const fetchSpy = hookFetch();
    mount(); await settled();
    const link = screen.getByRole("link", { name: "Bring your own agent" });
    expect(link.getAttribute("href")).toBe("/agents");
    const before = tracked(fetchSpy).length;
    fireEvent.click(link);
    await waitFor(() => expect(tracked(fetchSpy).length).toBe(before + 1), SLOW);
    expect(tracked(fetchSpy).at(-1)!.variant).toBe("welcome_agent");
    // The panel of a sendable posting carried a chip to the retired Agent
    // plan and the pass beside it; both left with the apply agent (the apply
    // pivot, 2026-10-11). The panel keeps the hand-off to the reader's own AI.
    fireEvent.click(card("Staff Engineer"));
    await panelOpen();
    expect(screen.queryAllByRole("link", { name: "Agent can apply" })).toEqual([]);
    expect(screen.queryAllByRole("link", { name: "or bring your own agent" })).toEqual([]);
    expect(screen.getAllByRole("button", { name: "Open in your agent" }).length).toBeGreaterThan(0);
  });

  it("every variant this lane sends fits track-ab-event's cap", () => {
    const src = strip(read("src/pages/Jobs.tsx")) + strip(read("src/components/Header.tsx"));
    const variants = ["agent_handoff_job", "agent_deeplink_job", "agent_handoff_search", "welcome_agent", "nav_agents"];
    for (const v of variants) {
      expect(src, `${v} is not sent anywhere`).toContain(`"${v}"`);
      expect(v.length).toBeLessThanOrEqual(30);
    }
  });
});

describe("2. the save link asks, and never saves on load (APPLY-1107-03)", () => {
  beforeEach(() => {
    try { localStorage.clear(); sessionStorage.clear(); } catch { /* blocked */ }
    allowAnalytics();
    invoke.mockReset(); rpc.mockReset(); toastSpy.mockReset();
    inserted.length = 0;
  });
  afterEach(() => { auth.value = { user: null, session: null }; vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  const ask = () => screen.queryAllByRole("group", { name: "Save this posting to your tracker?" });

  it("signed out: the posting opens with the question and a sign-in link that returns to the same question; nothing is written", async () => {
    hookFetch();
    mount("/jobs?job=breezy%3Aacme%3A1&save=1"); await settled();
    await waitFor(() => expect(ask().length).toBeGreaterThan(0), SLOW);
    const signIn = within(ask()[0]).getByRole("link", { name: "Sign in to save it" });
    expect(signIn.getAttribute("href")).toBe(`/auth?next=${encodeURIComponent("/jobs?job=breezy%3Aacme%3A1&save=1")}`);
    expect(saveRequestFrom("?job=breezy%3Aacme%3A1&save=1")).toBe("breezy:acme:1");
    expect(inserted).toEqual([]);
    // Not now puts the question away.
    fireEvent.click(within(ask()[0]).getByRole("button", { name: "Not now" }));
    await waitFor(() => expect(ask()).toEqual([]), SLOW);
  });

  it("signed in: nothing is saved on load; Save writes one 'saved' row for that posting and the question goes", async () => {
    hookFetch();
    auth.value = { user: { id: "u1" }, session: { user: { id: "u1" } } };
    mount("/jobs?job=breezy%3Aacme%3A1&save=1"); await settled();
    await waitFor(() => expect(ask().length).toBeGreaterThan(0), SLOW);
    expect(inserted, "a save link wrote to the tracker on load").toEqual([]);
    fireEvent.click(within(ask()[0]).getByRole("button", { name: "Save to my tracker" }));
    await waitFor(() => expect(inserted.length).toBe(1), SLOW);
    expect(inserted[0]).toMatchObject({ job_id: "breezy:acme:1", status: "saved", user_id: "u1" });
    await waitFor(() => expect(ask()).toEqual([]), SLOW);
  });

  it("a posting link without save=1 asks nothing", async () => {
    hookFetch();
    mount("/jobs?job=breezy%3Aacme%3A1"); await settled();
    await panelOpen();
    expect(ask()).toEqual([]);
    expect(saveRequestFrom("?job=breezy%3Aacme%3A1")).toBeNull();
    expect(saveRequestFrom("?save=1")).toBeNull();
  });
});

describe("2. the header", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  it("carries an Agents item right after Jobs, a twin in the phone menu where the nav is hidden, and both fire nav_agents under testName nav", async () => {
    const fetchSpy = hookFetch();
    render(<MemoryRouter><Header /></MemoryRouter>);
    // The wide nav's item; the phone menu is closed.
    expect(screen.getAllByRole("link", { name: "For AI chats" }).length).toBe(1);
    const wide = screen.getByRole("link", { name: "For AI chats" });
    expect(wide.getAttribute("href")).toBe("/agents");
    // Order in the wide nav: Jobs, then Agents.
    const jobs = screen.getByRole("link", { name: "Jobs" });
    expect(jobs.compareDocumentPosition(wide) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The twin is the one that renders under 640px: in the phone menu (which
    // replaced the icon-only link, S8-093).
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    // The menu is a modal sheet: the wide nav behind it is aria-hidden while it is open.
    const links = screen.getAllByRole("link", { name: "For AI chats", hidden: true });
    expect(links.length).toBe(2);
    for (const l of links) expect(l.getAttribute("href")).toBe("/agents");
    const twin = links.find((l) => l !== wide)!;
    expect(twin.closest("#phone-nav"), "the twin lives in the phone menu").toBeTruthy();
    fireEvent.click(wide);
    await waitFor(() => expect(tracked(fetchSpy).length).toBe(1), SLOW);
    expect(tracked(fetchSpy)[0]).toMatchObject({ testName: "nav", variant: "nav_agents", eventType: "view" });
    // The twin fires the SAME (test, variant, type). The transport sends a
    // given identity once per tab session once the server has kept it (the
    // writer would answer "duplicate" and the visitor's budget was charged on
    // the attempt -- 2026-09-27), so a second click sends nothing...
    // A navigation closes the phone menu, so the twin is re-found in a freshly
    // opened one before each click.
    const twinNow = () => {
      if (!document.getElementById("phone-nav")) fireEvent.click(screen.getByRole("button", { name: "Menu" }));
      return screen.getAllByRole("link", { name: "For AI chats", hidden: true }).find((l) => l.closest("#phone-nav"))!;
    };
    await new Promise((r) => setTimeout(r, 0));
    fireEvent.click(twinNow());
    await new Promise((r) => setTimeout(r, 20));
    expect(tracked(fetchSpy).length, "a repeat of an acknowledged identity is not re-sent").toBe(1);
    // ...and with the tab's sent map cleared, the twin proves it is wired to
    // the same event.
    sessionStorage.clear();
    fireEvent.click(twinNow());
    await waitFor(() => expect(tracked(fetchSpy).length).toBe(2), SLOW);
    expect(tracked(fetchSpy)[1]).toMatchObject({ testName: "nav", variant: "nav_agents", eventType: "view" });
  });
});

// ───────────────────────── 3. the source properties ────────────────────────

/** A typed rate or quota: digits, then requests/calls, then a per-minute or per-day unit. */
const TYPED_RATE = /\b\d[\d,]*\s*(?:requests?|calls?)\s*(?:\/|a |per )\s*(?:minute|min\b|day)/i;
/** "60 requests/minute, 1,000/day" — the retired shape, with the bare "/day" tail. */
const TYPED_RATE_TAIL = /\b\d[\d,]*\/day\b/;

describe("3. no typed rate or quota remains on the pages this lane touched", () => {
  const FILES = ["src/pages/AgentConnect.tsx", "src/pages/Agent.tsx", "src/pages/Jobs.tsx", "src/components/Header.tsx", "scripts/prerender-seo.mjs", "src/lib/agent-handoff.ts"];
  for (const f of FILES) {
    it(`${f}`, () => {
      const code = strip(read(f)).replace(/\$\{[^}]*\}/g, "${…}").replace(/\{\{\w+\}\}/g, "{{…}}");
      expect(code, `${f} types a rate or quota`).not.toMatch(TYPED_RATE);
      expect(code, `${f} types a per-day quota`).not.toMatch(TYPED_RATE_TAIL);
    });
  }
  it("the rate mirror equals api_key_issue's c_rate in the newest migration that defines it", () => {
    const dir = resolve(ROOT, "supabase/migrations");
    const newest = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()
      .filter((f) => /FUNCTION public\.api_key_issue\s*\(/.test(read(`supabase/migrations/${f}`))).pop();
    expect(newest, "no migration defines api_key_issue").toBeTruthy();
    const m = /c_rate integer := (\d+);/.exec(read(`supabase/migrations/${newest}`).replace(/--[^\n]*/g, " "));
    expect(m, "api_key_issue no longer declares c_rate — RE-ANCHOR this guard").toBeTruthy();
    expect(FREE_KEY_RATE_PER_MIN).toBe(Number(m![1]));
    expect(RATE_COPY).toEqual({ ratePerMin: FREE_KEY_RATE_PER_MIN, dailyQuota: MCP_FREE_KEY_DAILY_QUOTA });
  });
  it("the rate sentence on /agents and in the prerender is interpolated from the two mirrors, and the page credits no pass with raising it", () => {
    const page = strip(read("src/pages/AgentConnect.tsx"));
    expect(page.match(/agentConnect\.rateLine2/g)?.length).toBe(1);
    expect(page).toMatch(/t\("agentConnect\.rateLine2", "A free key meters at \{\{ratePerMin\}\} requests a minute and \{\{dailyQuota\}\} calls a day\.", RATE_COPY\)/);
    // The Agent Pass is retired (the apply pivot): nothing on the page says a
    // pass raises the limits.
    expect(page).not.toMatch(/pass raises/i);
    expect(page).not.toMatch(/Both (kinds )?meter identically/);
    const bake = strip(read("scripts/prerender-seo.mjs"));
    // L9-11 (wave 3): the bake prints this sentence on /data-api and in the
    // llms-full /v1 line. Its rate and quota are the two mirrors; what it
    // says after them belongs to the bake's owner (its pass clause is listed
    // for removal in the apply pivot's hand-off).
    expect(bake).toMatch(/const FREE_KEY_RATE_SENTENCE = `\$\{D\.FREE_KEY_RATE_PER_MIN\} requests a minute and \$\{D\.MCP_FREE_KEY_DAILY_QUOTA\.toLocaleString\("en-US"\)\} calls a day per key/);
    expect(bake.match(/\$\{FREE_KEY_RATE_SENTENCE\}/g)?.length).toBe(3);
    expect(bake).not.toMatch(/meter identically/);
    // The data entry the bake bundles exports both mirrors.
    expect(bake).toMatch(/MCP_FREE_KEY_DAILY_QUOTA, MCP_PROMPTS, MCP_RESOURCES \} from "\.\.\/src\/config\/mcp-tools"/);
    expect(bake).toMatch(/export \{ FREE_KEY_RATE_PER_MIN \} from "\.\.\/src\/config\/free-key-limits"/);
  });
  it("teeth: the retired spelling fails the rate regex, and an interpolated sentence passes", () => {
    expect(TYPED_RATE.test("Both kinds meter identically: 60 requests/minute, 1,000/day per key.")).toBe(true);
    expect(TYPED_RATE_TAIL.test("60 requests/minute, 1,000/day per key")).toBe(true);
    expect(TYPED_RATE.test("Every key meters at 60 requests a minute and 1,000 calls a day.")).toBe(true);
    const ok = "A free key meters at {{ratePerMin}} requests a minute and {{dailyQuota}} calls a day".replace(/\{\{\w+\}\}/g, "{{…}}");
    expect(TYPED_RATE.test(ok)).toBe(false);
  });
});

describe("3. the pass sentences this lane added interpolate in every locale", () => {
  const LOCALE_DIR = resolve(ROOT, "src/i18n/locales");
  const files = readdirSync(LOCALE_DIR).filter((f) => f.endsWith(".json"));
  type Doc = Record<string, Record<string, unknown>>;
  const doc = (f: string): Doc => JSON.parse(readFileSync(resolve(LOCALE_DIR, f), "utf8"));
  const EN = doc("en.json");
  const get = (d: Doc, path: string) =>
    path.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), d) as string | undefined;
  const KEYS = ["agentPage.connectInstead", "faq.questions.bringYourAgent.answer", "agentConnect.rateLine2"];
  const placeholders = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
  it("finds nine locale files", () => expect(files.length).toBe(9));
  for (const f of files) {
    it(`${f}`, () => {
      const d = doc(f);
      for (const k of KEYS) {
        const v = get(d, k);
        expect(v, `${f} lacks ${k}`).toBeTruthy();
        expect(placeholders(v!), `${f} ${k} placeholders`).toEqual(placeholders(get(EN, k)!));
        expect(v!.replace(/\{\{\w+\}\}/g, ""), `${f} ${k} spells a digit`).not.toMatch(/\d/);
      }
      // The retired key came out of this file, and the re-minted one is in.
      expect(get(d, "jobsPage.agentAppliesTip"), `${f} still carries the retired agentAppliesTip`).toBeUndefined();
      // Its successor went with the Agent plan it sold (pass B, 2026-10-12).
      expect(get(d, "jobsPage.agentAppliesTip2"), `${f} still carries the retired agentAppliesTip2`).toBeUndefined();
    });
  }
  it("en's placeholders are the pass mirror's names where a pass is still named, and the FAQ names none since the apply pivot", () => {
    expect(placeholders(get(EN, "agentPage.connectInstead")!)).toEqual(["passHours", "passPrice"]);
    // The FAQ's own-AI answer sells nothing since the apply pivot: no pass
    // placeholder, no price, and it says we never submit.
    expect(placeholders(get(EN, "faq.questions.bringYourAgent.answer")!)).toEqual([]);
    expect(get(EN, "faq.questions.bringYourAgent.answer")!).toMatch(/never submit an application/);
    const agent = strip(read("src/pages/Agent.tsx"));
    expect(agent).toMatch(/agentPage\.connectInstead[\s\S]{0,300}\{ passHours: PASS\.sessionHours, passPrice: PASS\.priceUsd \}/);
    expect(agent).toMatch(/to="\/agents"/);
    const faq = strip(read("src/components/FAQ.tsx"));
    expect(faq).toMatch(/"bringYourAgent",/);
    expect(faq).not.toMatch(/\bPASS\b/);
    expect([PASS.priceUsd, PASS.sessionHours, PASS.applications].every((n) => Number.isFinite(n))).toBe(true);
  });
});

describe("3. the private routes are disallowed in every robots.txt block", () => {
  const ROBOTS = read("public/robots.txt");
  const parity = read("src/test/sitemap-prerender-parity.test.ts");
  const list = /const PRIVATE_ROUTES = \[([\s\S]*?)\];/.exec(parity)?.[1] ?? "";
  const PRIVATE = [...list.matchAll(/"(\/[^"]+)"/g)].map((m) => m[1]);
  /** robots.txt as blocks: each User-agent line and the directives to the next. */
  const blocks = (txt: string) => {
    const out: Array<{ ua: string; disallow: string[] }> = [];
    for (const line of txt.split("\n")) {
      const l = line.trim();
      if (/^User-agent:/i.test(l)) out.push({ ua: l.replace(/^User-agent:\s*/i, ""), disallow: [] });
      else if (/^Disallow:/i.test(l) && out.length) out[out.length - 1].disallow.push(l.replace(/^Disallow:\s*/i, ""));
    }
    return out;
  };
  const offences = (txt: string) => blocks(txt).flatMap((b) => PRIVATE.filter((r) => !b.disallow.includes(r)).map((r) => `${b.ua} lacks ${r}`));
  it("reads a non-trivial allowlist and a non-trivial robots.txt", () => {
    expect(PRIVATE.length).toBeGreaterThan(8);
    for (const r of ["/agents/pass", "/oauth/consent"]) expect(PRIVATE).toContain(r);
    expect(blocks(ROBOTS).length).toBeGreaterThan(10);
  });
  it("PRIVATE_ROUTES ⊆ Disallow in every named block and in *", () => {
    expect(offences(ROBOTS)).toEqual([]);
    expect(blocks(ROBOTS).some((b) => b.ua === "*")).toBe(true);
  });
  it("teeth: one Disallow line removed from one block is one offence", () => {
    // Since 2026-11-18 no group opens with an allow line (CRAWL-6, below), so
    // the Googlebot group starts at its first Disallow.
    const mutated = ROBOTS.replace("User-agent: Googlebot\nContent-Signal: search=yes, ai-input=yes, ai-train=no\nDisallow: /auth\n", "User-agent: Googlebot\nContent-Signal: search=yes, ai-input=yes, ai-train=no\n");
    expect(mutated).not.toBe(ROBOTS);
    expect(offences(mutated)).toEqual(["Googlebot lacks /auth"]);
    const noConsent = ROBOTS.replace(/Disallow: \/oauth\/consent\n/, "");
    expect(offences(noConsent).length).toBe(1);
  });
});

describe("3. every private route is disallowed whichever matching rule a reader obeys (SEO audit 2026-11-18, CRAWL-6, CRAWL-4)", () => {
  // CRAWL-6: 15 of the 16 groups opened with a line allowing the whole site.
  // Google, Bing and RFC 9309 take the LONGEST matching rule and so read the
  // private routes as disallowed; a reader that takes the FIRST matching rule
  // (Python's urllib.robotparser) stopped at that line and read every private
  // route as allowed. CRAWL-4: the owner-only /admin/claims served the
  // homepage copy, indexable, to a reader that runs no JavaScript, and no
  // group named /admin/. Judged by parsing the file both ways, never by
  // looking for a line.
  const ROBOTS = read("public/robots.txt");
  const parity = read("src/test/sitemap-prerender-parity.test.ts");
  const PRIVATE = [...(/const PRIVATE_ROUTES = \[([\s\S]*?)\];/.exec(parity)?.[1] ?? "").matchAll(/"(\/[^"]+)"/g)].map((m) => m[1]);
  const PREFIXES = [...(/const PRIVATE_PREFIXES = \[([^\]]*)\]/.exec(parity)?.[1] ?? "").matchAll(/"(\/[^"]+)"/g)].map((m) => m[1]);
  // Every route the router declares under /admin/, read from App.tsx with its comments out.
  const ADMIN = [...strip(read("src/App.tsx")).matchAll(/<Route\s+path="(\/admin\/[^"]+)"/g)].map((m) => m[1]);
  // Each private route, a path under it, and each admin route.
  const PROBES = [...PRIVATE.flatMap((r) => [r, `${r}/x`]), ...ADMIN];
  // Pages every group but meta-externalagent must still read (the dev tool
  // stays readable so its noindex can be read: seo-fix-copy-says-one-thing).
  const PUBLIC = ["/", "/jobs", "/jobs/company/dominos", "/agents", "/dev/checkout-test"];

  type Rule = { allow: boolean; path: string };
  /** RFC 9309 groups: consecutive User-agent lines share the rules after them; comments are not rules. */
  const groupsOf = (txt: string) => {
    const out: Array<{ agents: string[]; rules: Rule[] }> = [];
    let agentRun = false;
    for (const raw of txt.split("\n")) {
      const m = /^\s*([A-Za-z-]+)\s*:\s*(.*?)\s*$/.exec(raw.replace(/#.*$/, ""));
      if (!m) continue;
      const key = m[1].toLowerCase();
      if (key === "user-agent") {
        if (!agentRun) out.push({ agents: [], rules: [] });
        out[out.length - 1].agents.push(m[2]);
        agentRun = true;
      } else {
        agentRun = false;
        if ((key === "allow" || key === "disallow") && out.length && m[2]) out[out.length - 1].rules.push({ allow: key === "allow", path: m[2] });
      }
    }
    return out;
  };
  /** A rule's path against a URL path: a prefix, with * for any run and a closing $ for the end. */
  const matches = (rule: string, path: string) => {
    const end = rule.endsWith("$");
    const body = (end ? rule.slice(0, -1) : rule).split("*").map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*");
    return new RegExp(`^${body}${end ? "$" : ""}`).test(path);
  };
  /** Google, Bing, RFC 9309: the longest matching rule wins, an allow on a tie; no match allows. */
  const longest = (rules: Rule[], path: string) => {
    let best: Rule | null = null;
    for (const r of rules) {
      if (matches(r.path, path) && (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow))) best = r;
    }
    return best ? best.allow : true;
  };
  /** urllib.robotparser: the first matching rule in file order wins; no match allows. */
  const first = (rules: Rule[], path: string) => rules.find((r) => matches(r.path, path))?.allow ?? true;
  const READERS = [["longest", longest], ["first", first]] as const;
  const offences = (txt: string) => groupsOf(txt).flatMap((g) => {
    const who = g.agents.join(", ");
    const out: string[] = [];
    if (g.rules.some((r) => r.allow && r.path === "/")) out.push(`${who} opens with the whole site allowed`);
    for (const p of PROBES) for (const [name, allows] of READERS) if (allows(g.rules, p)) out.push(`${who} allows ${p} (${name} match)`);
    return out;
  });

  it("reads the router's /admin/ routes, the /admin/ prefix and a non-trivial robots.txt", () => {
    expect(ADMIN).toContain("/admin/claims");
    expect(PREFIXES).toContain("/admin/");
    expect(PRIVATE.length).toBeGreaterThan(8);
    const groups = groupsOf(ROBOTS);
    expect(groups.length).toBeGreaterThan(10);
    expect(groups.some((g) => g.agents.includes("*"))).toBe(true);
    expect(groups.some((g) => g.agents.includes("Googlebot"))).toBe(true);
  });
  it("every group, named and *, disallows every private and /admin/ route by the longest match and by the first, and none opens with the whole site allowed", () => {
    expect(offences(ROBOTS)).toEqual([]);
  });
  it("the public pages stay readable to every group but meta-externalagent and the AI-training crawlers, which read none", () => {
    for (const g of groupsOf(ROBOTS)) {
      const blocked = g.agents.some((a) => ["meta-externalagent", "GPTBot", "ClaudeBot", "anthropic-ai", "CCBot", "Applebot-Extended"].includes(a));
      for (const p of PUBLIC) for (const [name, allows] of READERS) {
        expect(allows(g.rules, p), `${g.agents.join(", ")} ${p} (${name} match)`).toBe(!blocked);
      }
    }
  });
  it("teeth: an allow-everything line at the top of one group, or one group without /admin/, is caught and named", () => {
    const opened = ROBOTS.replace("User-agent: Googlebot\n", "User-agent: Googlebot\nAllow: /\n");
    expect(opened).not.toBe(ROBOTS);
    const o = offences(opened);
    expect(o).toContain("Googlebot opens with the whole site allowed");
    expect(o).toContain("Googlebot allows /auth (first match)");
    expect(o).not.toContain("Googlebot allows /auth (longest match)");
    expect(o.every((x) => x.startsWith("Googlebot "))).toBe(true);
    const at = ROBOTS.indexOf("User-agent: *\n");
    expect(at).toBeGreaterThan(-1);
    const noAdmin = ROBOTS.slice(0, at) + ROBOTS.slice(at).replace("Disallow: /admin/\n", "");
    expect(noAdmin).not.toBe(ROBOTS);
    // Every /admin/ route the router has (claims, and the owner's analytics since 2026-12-27) is named.
    expect(offences(noAdmin)).toEqual(PROBES.filter((p) => p.startsWith("/admin/")).flatMap((p) => [`* allows ${p} (longest match)`, `* allows ${p} (first match)`]));
    expect(offences(noAdmin)).toContain("* allows /admin/claims (first match)");
    // Two User-agent lines in a row are one group (RFC 9309), so both are judged.
    expect(groupsOf("User-agent: a\nUser-agent: b\nDisallow: /auth\n")).toEqual([{ agents: ["a", "b"], rules: [{ allow: false, path: "/auth" }] }]);
  });
});

describe("3. the prerender links the hand-off and lists the attach menu from the mirrors", () => {
  const BAKE = strip(read("scripts/prerender-seo.mjs"));
  const between = (from: string, to: string) => {
    const i = BAKE.indexOf(from); expect(i, `${from} not found`).toBeGreaterThan(-1);
    const j = BAKE.indexOf(to, i); expect(j, `${to} not found after ${from}`).toBeGreaterThan(i);
    return BAKE.slice(i, j);
  };
  it("the /jobs crawler block links /agents and states the URL→id sentence", () => {
    const jobs = between('path: "/jobs",', 'path: "/ghost-job-index",');
    expect(jobs).toMatch(/<a href="\/agents">connect your agent<\/a>/);
    expect(jobs).toMatch(/\/jobs\?job=&lt;id&gt;<\/code> link's id is the argument/);
  });
  it("the /agents block renders prompts and resources off D.MCP_PROMPTS and D.MCP_RESOURCES, after the tools and before the apply-yourself section", () => {
    const agents = between('path: "/agents",', 'path: "/freelance-boost",');
    const tools = agents.indexOf("keptTools.map(");
    const prompts = agents.indexOf("keptPrompts.map(");
    const resources = agents.indexOf("D.MCP_RESOURCES.filter(");
    const boundary = agents.indexOf("Applying stays yours");
    // Both lists come off the mirrors, less what served the retired agent.
    expect(BAKE).toMatch(/const keptTools = D\.MCP_TOOLS\.filter\(toolKept\)/);
    expect(BAKE).toMatch(/const keptPrompts = D\.MCP_PROMPTS\.filter\(/);
    expect(tools).toBeGreaterThan(-1);
    expect(prompts).toBeGreaterThan(tools);
    expect(resources).toBeGreaterThan(prompts);
    expect(boundary).toBeGreaterThan(resources);
    // The gate word comes off the mirror's flag, never typed per entry.
    expect(agents).toMatch(/r\.keyed \? "needs a key or sign-in" : "reads with no key"/);
    // No count of prompts or resources is spelled.
    expect(agents).not.toMatch(/\b(?:one|two|three|four|five|\d+)\s+(?:prompts|resources)\b/i);
    expect(MCP_PROMPTS.length).toBeGreaterThan(0);
    expect(MCP_RESOURCES.length).toBeGreaterThan(0);
  });
  it("the page renders the same section from the same mirrors", () => {
    const page = strip(read("src/pages/AgentConnect.tsx"));
    expect(page).toMatch(/MCP_PROMPTS\.map\(/);
    expect(page).toMatch(/MCP_RESOURCES\.map\(/);
    expect(page).not.toMatch(/\b(?:one|two|three|four|five|\d+)\s+(?:prompts|resources)\b/i);
    // No copy claims a host renders a job's resource link.
    expect(page).not.toMatch(/resource_link|renders the link/i);
  });
});

describe("3. the changelog entry is one, dated, and count-free in every locale", () => {
  const ID = "aPassAndAHandOff";
  // ONE ENTRY, DATED, AND NOT "THE NEWEST". This asserted changelog[0] until
  // 2026-09-26, which pinned position as a proxy for the properties it is
  // actually about: that the pass ships as a SINGLE entry (not one per
  // control), that it keeps its date, and that no locale states a count that
  // can go stale. Position is none of those, and the next entry to ship --
  // seven of them, that day -- failed it while every property it guards still
  // held. A guard that fails on correct behaviour teaches people to edit
  // guards.
  it("appears exactly once, with its date and tag", () => {
    const rows = changelog.filter((e) => e.id === ID);
    expect(rows, `${ID} must appear exactly once`).toHaveLength(1);
    expect(rows[0]).toEqual({ id: ID, date: "2026-09-16", tags: ["new"] });
  });
  const dir = resolve(ROOT, "src/i18n/changelog");
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    it(`${f} carries it with no digit`, () => {
      const e = JSON.parse(readFileSync(resolve(dir, f), "utf8")).changelogEntries[ID];
      expect(e?.title?.length).toBeGreaterThan(4);
      expect(e?.description?.length).toBeGreaterThan(20);
      expect(`${e.title} ${e.description}`).not.toMatch(/\d/);
      expect(`${e.title} ${e.description}`).not.toMatch(/hired|only way/i);
    });
  }
});

// ───────────────────────── 3. what the connector does not hand on ─────────

describe("3. a system the connector withholds is not handed on (S14X-054)", () => {
  it("the search mapper drops a withheld vendor, and drops the key when nothing is left", () => {
    expect(isWithheldSource("SmartRecruiters")).toBe(true);
    expect(isWithheldSource("greenhouse")).toBe(false);
    expect(toSearchJobsArgs({ vendor: "greenhouse,smartrecruiters" }).vendor).toBe("greenhouse");
    expect("vendor" in toSearchJobsArgs({ vendor: "smartrecruiters,usajobs" }), "a vendor key naming only withheld systems was handed on").toBe(false);
    expect(withheldVendorLabels({ vendor: "greenhouse,smartrecruiters" })).toEqual(["SmartRecruiters"]);
  });

  it("the search prompt says which systems it left out, and says nothing when none were", () => {
    expect(searchPrompt({ q: "nurse" }, { withheld: ["SmartRecruiters"] }))
      .toContain("The board's filter also named SmartRecruiters, whose postings the server does not hand on, so they are not included here; they stay on the job board.");
    expect(searchPrompt({ q: "nurse" })).not.toMatch(/does not hand on/);
  });
});

const SR_ROW = {
  ...ROWS[1], id: "smartrecruiters:gamma:9", source: "smartrecruiters", token: "gamma", company: "Gamma", title: "Retail Supervisor", applyUrl: "https://x/9",
};
function mountWith(rows: typeof ROWS, path = "/jobs") {
  window.history.replaceState({}, "", path);
  rpc.mockImplementation(async () => ({ data: [], error: null }));
  invoke.mockImplementation(async (fn: string, a: { body?: Body } | undefined) => {
    const b = a?.body ?? {};
    if (fn === "job-fit") return { data: { terms: [] }, error: null };
    if (fn === "job-board" && b.action === "detail") return { data: { job: rows.find((r) => r.id === b.id) ?? null, description: "A role." } };
    if (fn === "job-board" && b.action === "facets") return { data: { categories: {}, refreshedAt: ago(0), sources: {}, sourcesAt: ago(0) }, error: null };
    if (fn === "job-board" && b.action === "list") {
      if (b.facetCounts) return { data: { categories: {} } };
      if (b.countOnly) return { data: { total: rows.length } };
      return { data: { jobs: rows, total: rows.length, totalAllCompanies: rows.length, companies: [], companiesCount: 0, categories: {}, failedSources: [], failedCount: 0, refreshedAt: null, hasMore: false } };
    }
    return { data: {} };
  });
  return render(<MemoryRouter><Jobs /></MemoryRouter>);
}

describe("3. on /jobs, a withheld posting offers no hand-off (S14X-054)", () => {
  beforeEach(() => {
    try { localStorage.clear(); sessionStorage.clear(); } catch { /* blocked */ }
    invoke.mockReset(); rpc.mockReset(); toastSpy.mockReset();
  });

  it("positive control and the case: the greenhouse-style row's menu hands on; the SmartRecruiters row's does not, and its panel says why", async () => {
    mountWith([ROWS[1], SR_ROW]);
    await waitFor(() => expect(text()).toContain("Retail Supervisor"), SLOW);
    const { openPostingMenu } = await import("./helpers/posting-menu");
    const okMenu = await openPostingMenu(card("Warehouse Associate"));
    expect(within(okMenu).queryAllByRole("menuitem", { name: "Open in Claude or ChatGPT" }).length).toBe(1);
    fireEvent.keyDown(okMenu, { key: "Escape" });
    const srMenu = await openPostingMenu(card("Retail Supervisor"));
    expect(within(srMenu).queryAllByRole("menuitem", { name: "Open in Claude or ChatGPT" }), "a withheld posting was offered to the connector").toEqual([]);
    fireEvent.keyDown(srMenu, { key: "Escape" });
    fireEvent.click(card("Retail Supervisor"));
    await waitFor(() => expect(document.querySelector("[data-handoff-withheld]")?.textContent)
      .toBe("The AI connector does not hand on SmartRecruiters postings: open this one here instead."), SLOW);
    expect(screen.queryAllByLabelText("Which agent?"), "the withheld posting's panel kept the chooser").toEqual([]);
  });
});

describe("3. the deep link appears only for a host the reader picked (S14X-174)", () => {
  const realMatchMedia = window.matchMedia;
  beforeEach(() => {
    try { localStorage.clear(); sessionStorage.clear(); } catch { /* blocked */ }
    invoke.mockReset(); rpc.mockReset(); toastSpy.mockReset();
  });
  afterEach(() => { window.matchMedia = realMatchMedia; });

  it("with no pick and nothing remembered, the panel offers no claude:// link; a pick brings it", async () => {
    mountWith(ROWS);
    await settled();
    fireEvent.click(card("Warehouse Associate"));
    await panelOpen();
    expect(screen.queryAllByRole("link", { name: /Open there/ }), "a deep link was offered before any host was chosen").toEqual([]);
    const host = DEEP_LINK_HOST_NAMES[0];
    for (const select of screen.getAllByLabelText("Which agent?") as HTMLSelectElement[]) fireEvent.change(select, { target: { value: host } });
    expect((await screen.findAllByRole("link", { name: /Open there/ })).length).toBeGreaterThan(0);
  });

  it("on a touch device a remembered deep-link host gets no link: the desktop app is not there", async () => {
    window.matchMedia = ((q: string) => ({
      matches: q.includes("pointer: coarse"), media: q, onchange: null,
      addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    localStorage.setItem(HOST_STORAGE_KEY, DEEP_LINK_HOST_NAMES[0]);
    mountWith(ROWS);
    await settled();
    fireEvent.click(card("Warehouse Associate"));
    await panelOpen();
    expect(screen.queryAllByRole("link", { name: /Open there/ })).toEqual([]);
  });
});
