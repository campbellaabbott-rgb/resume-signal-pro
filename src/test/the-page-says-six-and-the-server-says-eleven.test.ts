import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { MCP_TOOLS, MCP_HOSTS, MCP_FORM_VENDORS, MCP_FORM_VENDORS_AFTER_DEPLOY, MCP_FORM_NOT_READ_HERE, MCP_WITHHELD_SOURCES } from "../config/mcp-tools";
import { FORM_READER_VENDORS } from "../../supabase/functions/_shared/application-form";
import { SENDABLE_VENDOR_KEYS, SENDABLE_VENDOR_LABELS } from "../config/sendable-vendors";

/**
 * The shared readers the connector uses: none for a system whose postings it
 * withholds (MCP_WITHHELD_SOURCES), and none it stopped (OD14-ASHBY-1; pinned
 * to agent-mcp's below).
 */
const CONNECTOR_READERS = FORM_READER_VENDORS.filter((v) => !MCP_WITHHELD_SOURCES.includes(v) && !MCP_FORM_NOT_READ_HERE.includes(v));

/**
 * THE /agents PAGE DESCRIBED A SERVER THAT DID NOT EXIST.
 *
 * Measured 2026-09-15: the MCP server registered eleven tools and answered
 * tools/list with all eleven; the page that tells a human what to connect to
 * listed six under a heading that said so. Five tools — get_jobs,
 * check_jobs_open, fit_resume, key_status, debug_search — were invisible on the
 * one page a person reads before deciding to mint a key. The same page called
 * board_stats' second figure an employer count where the server's own basis
 * line says it is a count of boards, told claude.ai and ChatGPT users to enter
 * a header their dialogs have no field for, and stated a corpus figure as a
 * literal that the board had already outgrown.
 *
 * None of it was invented. Every sentence was true when it was written and
 * went false when the server moved — the claim-drift shape this repo has now
 * recorded five times. The fix is never a careful re-read; it is one mirror
 * constant that every surface renders from, plus this file, which reads the
 * OTHER runtime's source and fails on drift.
 *
 * Everything asserted here is a PROPERTY read off comment-stripped code: the
 * names the server registers, the gates its dispatch applies, the keys its
 * stats runner returns, the vendor list the apply pipeline obeys. Nothing pins
 * a spelling in prose, so a comment that discusses the defect cannot fail it.
 */
const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
// Line comments first: a line comment containing `/*` (a path glob) would
// otherwise open a block that the block strip runs to the next `*/`.
const strip = (s: string) =>
  s.replace(/^\s*\/\/[^\n]*/gm, " ").replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\{\/\*[\s\S]*?\*\/\}/g, " ");

const MCP = strip(read("supabase/functions/agent-mcp/index.ts"));
const PAGE = strip(read("src/pages/AgentConnect.tsx"));
const APPLY_SECTION = strip(read("src/components/agents/ApplyYourself.tsx"));
const PRERENDER = strip(read("scripts/prerender-seo.mjs"));
const APPLY = strip(read("supabase/functions/_shared/apply-automation.ts"));

const between = (src: string, from: string, to: string) => {
  const a = src.indexOf(from);
  expect(a, `anchor "${from}" present`).toBeGreaterThanOrEqual(0);
  const b = src.indexOf(to, a + 1);
  expect(b, `anchor "${to}" after "${from}"`).toBeGreaterThan(a);
  return src.slice(a, b);
};

/** The names the server registers, in registration order. */
const TOOLS_SRC = between(MCP, "const TOOLS = [", "\n];");
const SERVER_NAMES = [...TOOLS_SRC.matchAll(/\n    name: "([a-z_]+)",/g)].map((m) => m[1]);
const serverBlock = (name: string) => {
  const marks = [...TOOLS_SRC.matchAll(/\n    name: "([a-z_]+)",/g)];
  const i = marks.findIndex((m) => m[1] === name);
  expect(i, `server registers ${name}`).toBeGreaterThanOrEqual(0);
  const start = marks[i].index ?? 0;
  const end = i + 1 < marks.length ? (marks[i + 1].index ?? TOOLS_SRC.length) : TOOLS_SRC.length;
  return TOOLS_SRC.slice(start, end);
};

/**
 * The gates the dispatch applies, read off the switch: a case whose body
 * calls the paid-tier check is paid; a case whose runner refuses a key with
 * no owner is account-linked. Everything else answers any key.
 */
const DISPATCH = between(MCP, "switch (name) {", "\n    default:");
const caseChunk = (name: string): string => {
  const marks = [...DISPATCH.matchAll(/case "([a-z_]+)":/g)];
  const i = marks.findIndex((m) => m[1] === name);
  if (i >= 0) {
    const start = marks[i].index ?? 0;
    const end = i + 1 < marks.length ? (marks[i + 1].index ?? DISPATCH.length) : DISPATCH.length;
    return DISPATCH.slice(start, end);
  }
  // Not every tool is dispatched from the switch: one is answered beside it
  // (it reports the very decision the call was allowed by). Its call site is
  // still the name followed by its runner, so read that instead.
  const site = new RegExp(`"${name}"[\\s\\S]{0,160}?await run[A-Za-z]+\\(`).exec(MCP);
  expect(site, `a call site for ${name}`).toBeTruthy();
  return site![0];
};
const runnerBody = (fnName: string) => {
  const m = new RegExp(`async function ${fnName}\\(`).exec(MCP);
  expect(m, `runner ${fnName} is declared`).toBeTruthy();
  const start = m!.index;
  const next = /\n(?:async )?function /g;
  next.lastIndex = start + 1;
  const n = next.exec(MCP);
  return MCP.slice(start, n ? n.index : MCP.length);
};
const serverTier = (name: string): "read" | "paid" | "apply" | "alert" => {
  const chunk = caseChunk(name);
  // The job alert sign-up (agent-mcp.2026-12-12.1): no gate, like a read, but
  // it asks the job-alerts function for an alert, so the mirror badges it apart.
  if (/\brunCreateJobAlert\(/.test(chunk)) return "alert";
  // The paid gate is the shared fit predicate (key-tier.ts): paid tiers and
  // a live pass — what the mirror's "paid" tier describes.
  if (/\b(?:hasFitAccess|isPaidKeyTier)\(/.test(chunk)) return "paid";
  const runner = /await (run[A-Za-z]+)\(/.exec(chunk)?.[1];
  if (!runner) return "read";
  const body = runnerBody(runner);
  // Refuses a key that is not linked to an account: reads the owner and
  // returns on null. key_status also reads the owner but reports it instead
  // of refusing, and that difference is the whole point of the tier.
  return /keyOwner\(/.test(body) && /if \(!userId\) \{\s*return/.test(body) ? "apply" : "read";
};

describe("the page says six and the server says eleven", () => {
  it("the server registers a non-trivial tool list (an empty match would pass every comparison vacuously)", () => {
    expect(SERVER_NAMES.length).toBeGreaterThan(5);
    expect(new Set(SERVER_NAMES).size, "duplicate registrations").toBe(SERVER_NAMES.length);
  });

  it("the mirror names exactly the tools the server registers", () => {
    const mirror = MCP_TOOLS.map((t) => t.name);
    const missingFromMirror = SERVER_NAMES.filter((n) => !mirror.includes(n));
    const extraOnMirror = mirror.filter((n) => !SERVER_NAMES.includes(n));
    expect(
      { missingFromMirror, extraOnMirror },
      `src/config/mcp-tools.ts lists ${mirror.length} tools; supabase/functions/agent-mcp/index.ts registers ${SERVER_NAMES.length}`,
    ).toEqual({ missingFromMirror: [], extraOnMirror: [] });
    expect(mirror.length).toBe(SERVER_NAMES.length);
  });

  it("the mirror's tier is the gate the server's dispatch actually applies", () => {
    for (const t of MCP_TOOLS) {
      expect(serverTier(t.name), `${t.name}: mirror says ${t.tier}`).toBe(t.tier);
    }
  });

  it("the tier split is non-trivial on both sides, and the retired apply tier is gone from both", () => {
    // A dispatch that lost its paid gate would classify everything as read,
    // and a mirror that said the same would agree with it. Both sides must
    // show the read and the fit-gated tier. The apply tier was retired with
    // the apply agent (owner decision 2026-10-11): neither side may list one.
    for (const tier of ["read", "paid"] as const) {
      expect(MCP_TOOLS.some((t) => t.tier === tier), `mirror has a ${tier} tool`).toBe(true);
      expect(SERVER_NAMES.some((n) => serverTier(n) === tier), `server has a ${tier} tool`).toBe(true);
    }
    expect(MCP_TOOLS.filter((t) => t.tier === "apply").map((t) => t.name), "the mirror still lists the retired apply tools").toEqual([]);
    expect(SERVER_NAMES.filter((n) => serverTier(n) === "apply")).toEqual([]);
  });

  it("the page renders its tool list from the mirror and spells no count", () => {
    expect(PAGE, "AgentConnect.tsx must import the mirror").toMatch(/from "@\/config\/mcp-tools"/);
    expect(PAGE, "the tool section must map over MCP_TOOLS").toMatch(/MCP_TOOLS\.map\(/);
    expect(PAGE, "the count must be read off the constant").toMatch(/MCP_TOOLS\.length/);
    // No local tool table: one list, or the page and the server drift again.
    expect(PAGE).not.toMatch(/const TOOLS\b/);
    // "The six tools", "eleven tools", "11 tools" — a spelled count is the
    // defect. Number words and digits directly before "tools" are refused.
    const spelled = /\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|\d+)\s+tools\b/i.exec(PAGE);
    expect(spelled?.[0], "a spelled tool count on the page").toBeUndefined();
    // Every registered name reaches the page through the mirror, so the page
    // source itself need not spell one — and if it does, it is a second list.
    const inline = SERVER_NAMES.filter((n) => new RegExp(`name: "${n}"`).test(PAGE));
    expect(inline, "tool entries declared inline on the page instead of the mirror").toEqual([]);
  });

  it("the host table names both kinds of host, and the page renders it", () => {
    expect(MCP_HOSTS.some((h) => h.header)).toBe(true);
    expect(MCP_HOSTS.some((h) => !h.header)).toBe(true);
    // The page renders the table of the apps it may name (R7: Claude, ChatGPT,
    // Claude Code); the header flag property below holds over the whole table.
    expect(PAGE).toMatch(/MCP_PAGE_HOSTS\.map\(/);
    // The sentence the refuter caught: both named clients "configure the
    // Authorization header in their own UI". Neither can, and the page must
    // not say either can — the property is the host table's `header` flag.
    for (const h of MCP_HOSTS.filter((x) => !x.header)) {
      expect(h.how, `${h.name} is marked header:false but its note does not say why`).toMatch(/OAuth|beta|no field/i);
    }
  });

  it("board_stats is described as a count of boards on both sides, matching what the runner returns", () => {
    const runner = runnerBody("runBoardStats");
    // The runner's second figure is named as boards, and no returned key
    // claims employers. This is the property the descriptions must follow.
    expect(runner).toMatch(/openCompanyBoards:/);
    expect(runner).not.toMatch(/^\s*employers?:/m);
    const server = serverBlock("board_stats");
    const mirror = MCP_TOOLS.find((t) => t.name === "board_stats")!.body;
    for (const [where, text] of [["server description", server], ["mirror body", mirror]] as const) {
      expect(text, `${where} must say boards`).toMatch(/boards/i);
      expect(text, `${where} calls the board count an employer count`).not.toMatch(/employer count/i);
    }
  });

  it("no corpus count is spelled on the page, in the server's tool descriptions, or in the mirror", () => {
    // "700k+", "700,000+", "790,686" — a number that is true on the day it is
    // typed and false on its own schedule. Derived from the board or absent.
    const literal = /\b\d{3}k\+|\b\d{3},\d{3}\+?/;
    expect(literal.exec(PAGE)?.[0], "AgentConnect.tsx spells a corpus count").toBeUndefined();
    expect(literal.exec(TOOLS_SRC)?.[0], "a tool description spells a corpus count").toBeUndefined();
    for (const t of MCP_TOOLS) expect(literal.exec(t.body)?.[0], `${t.name} mirror body spells a count`).toBeUndefined();
    // The page states the figure the way the homepage does — from the live
    // board, with count-free copy when the read fails. Since CJ-11 that is the
    // homepage's own reach: the postings the AI can search, the withheld
    // systems subtracted (the-agents-count-is-never-above-what-the-ai-can-reach).
    expect(PAGE).toMatch(/useBoardVendorCounts\(\)/);
    expect(PAGE).toMatch(/aiReach\(vendor\.counts, vendor\.openTotal\)/);
  });

  it("the sendable-vendor mirror equals the Deno list the apply pipeline obeys", () => {
    const m = /export const SENDABLE_VENDORS[^=]*=\s*\[([^\]]*)\]/.exec(APPLY);
    expect(m, "SENDABLE_VENDORS is no longer a literal array").toBeTruthy();
    const deno = [...m![1].matchAll(/"([a-z0-9_-]+)"/g)].map((x) => x[1]).sort();
    expect(deno.length, "the extractor matched nothing").toBeGreaterThan(0);
    expect([...SENDABLE_VENDOR_KEYS].sort()).toEqual(deno);
    expect(SENDABLE_VENDOR_LABELS.length).toBe(deno.length);
  });

  // THE APPLY PIVOT (owner decision 2026-10-11): the server-side apply agent
  // is switched off, so the page no longer names the systems "the agent can
  // send on" at all — it names the systems whose application form a person's
  // own AI can read. Those names come from the mirror (MCP_FORM_VENDORS),
  // which must equal the Deno vendors whose real questions are harvested, and
  // the page and its apply section spell neither a name nor a count.
  it("the page names no sendable vendor, and names the form vendors only through the mirror the Deno list pins", () => {
    expect(PAGE, "the page still reads the sendable-vendor mirror").not.toMatch(/from "@\/config\/sendable-vendors"/);
    expect(PAGE).not.toMatch(/SENDABLE_VENDOR_/);
    const realQ = /realQuestions:\s*true/;
    const deno = [...APPLY.matchAll(/\n\s*([a-z0-9_]+):\s*\{[^}]*\}/g)].filter((m) => realQ.test(m[0])).map((m) => m[1]).sort();
    expect(deno.length, "no real-question vendor parsed from apply-automation.ts").toBeGreaterThan(2);
    // Every vendor whose real questions the board harvests is one the page
    // names, unless the connector withholds its postings or stopped its reader.
    for (const k of deno.filter((x) => !MCP_WITHHELD_SOURCES.includes(x) && !MCP_FORM_NOT_READ_HERE.includes(x))) expect(MCP_FORM_VENDORS.map((v) => v.key), k).toContain(k);
    for (const k of MCP_WITHHELD_SOURCES) expect(MCP_FORM_VENDORS.map((v) => v.key), `${k} is withheld, so its form is never read here`).not.toContain(k);
    for (const k of MCP_FORM_NOT_READ_HERE) expect(MCP_FORM_VENDORS.map((v) => v.key), `${k}'s form is not read here`).not.toContain(k);
    // Connect W5: the server reads five more forms than the vendor table
    // flags (realQuestions stays false for them: job-board has no question
    // branch for them). They waited in the unrendered after-deploy list until
    // their build; with it live, the mirror IS the readers (SEO-F15).
    expect([...MCP_FORM_VENDORS, ...MCP_FORM_VENDORS_AFTER_DEPLOY].map((v) => v.key).sort()).toEqual([...CONNECTOR_READERS].sort());
    for (const v of MCP_FORM_VENDORS_AFTER_DEPLOY) expect(PAGE, `${v.label} is rendered before its reader deploys`).not.toMatch(new RegExp(`\\b${v.label}\\b`));
    for (const src of [PAGE, APPLY_SECTION]) {
      const spelledName = [...MCP_FORM_VENDORS.map((v) => v.label), ...SENDABLE_VENDOR_LABELS].filter((label) => new RegExp(`\\b${label}\\b`).test(src));
      expect(spelledName, "vendor names spelled on the page instead of rendered from the mirror").toEqual([]);
      expect(/\b(?:four|five|six|seven|\d+) hiring systems\b/i.exec(src)?.[0], "a spelled vendor count").toBeUndefined();
    }
    expect(APPLY_SECTION).toMatch(/formVendorPhrase\(/);
  });

  it("the crawler-facing copy is baked from the same mirrors", () => {
    // The prerender bundles src modules for Node; the /agents page it writes
    // must render the tool list and the vendor list from the constants, not
    // from a second copy typed into the script.
    expect(PRERENDER).toMatch(/path: "\/agents"/);
    expect(PRERENDER).toMatch(/D\.MCP_TOOLS/);
    // The sendable-vendor mirror described where the retired agent submitted
    // (the apply pivot, 2026-10-11): the crawler copy names none of it now.
    expect(PRERENDER).not.toMatch(/D\.SENDABLE_VENDOR_(?:SENTENCE|LABELS)/);
    expect(PRERENDER).toMatch(/D\.MCP_HOSTS/);
    expect(/\b\d{3}k\+/.exec(PRERENDER)?.[0], "prerender spells a corpus count").toBeUndefined();
    // The 2026-08-27 incident, one page over: /agent's crawler copy said
    // "four hiring systems" while the Deno list held five. Every vendor count
    // in the script is rendered from the mirror or absent.
    expect(/\b(?:four|five|six|seven|\d+) hiring systems\b/i.exec(PRERENDER)?.[0], "prerender spells a vendor count").toBeUndefined();
  });
});

/**
 * SEO-F15 (2026-11-16): the five form readers connect W5 added were held in
 * MCP_FORM_VENDORS_AFTER_DEPLOY, rendered nowhere, until agent-mcp
 * 2026-11-08.1 shipped them. That build went live and the list stayed, so
 * /agents, the guide and llms.txt named five of the ten forms the server
 * reads. The wait list must be empty once the server's own build is past it.
 */
describe("a form vendor waits for its reader's build, and no longer", () => {
  const RAW_MCP = read("supabase/functions/agent-mcp/index.ts");
  it("the readers the page leaves out are the ones agent-mcp does not use (OD14-ASHBY-1)", () => {
    const m = /const FORM_NOT_READ_HERE: readonly string\[\] = \[([^\]]*)\];/.exec(RAW_MCP);
    expect(m, "agent-mcp no longer declares FORM_NOT_READ_HERE as a literal list").toBeTruthy();
    expect([...m![1].matchAll(/"([a-z0-9_-]+)"/g)].map((x) => x[1]).sort()).toEqual([...MCP_FORM_NOT_READ_HERE].sort());
  });
  const stamp = /FN_BUILD\s*=\s*"agent-mcp\.(\d{4}-\d{2}-\d{2})\.(\d+)"/.exec(RAW_MCP);
  it("the server's build is read", () => expect(stamp, "agent-mcp FN_BUILD is no longer a literal agent-mcp.<date>.<n>").toBeTruthy());
  it("past agent-mcp 2026-11-08.1, the after-deploy list is empty and the mirror is every reader", () => {
    const past = `${stamp![1]}.${stamp![2].padStart(3, "0")}` > "2026-11-08.001";
    expect(past, "the build gate: this test speaks only past 2026-11-08.1").toBe(true);
    expect(MCP_FORM_VENDORS_AFTER_DEPLOY.map((v) => v.label)).toEqual([]);
    expect(MCP_FORM_VENDORS.map((v) => v.key).sort()).toEqual([...CONNECTOR_READERS].sort());
  });
});

/**
 * S14X-261 (2026-11-16): the page's get_job sentence said the posting's
 * re-check time is "when the employer's feed last confirmed it open". The
 * server's recheckedAt says it is when the board last read the employer's
 * feed, and a large board is read in windows, so that read may not have
 * included the posting at all.
 */
describe("get_job's re-check time is said the way the server says it", () => {
  it("the server's recheckedAt and the page's get_job body both say the board last read the feed", () => {
    const rechecked = /recheckedAt:\s*\{[^}]*description:\s*"([^"]+)"/.exec(MCP);
    expect(rechecked, "recheckedAt's description was not found in agent-mcp").toBeTruthy();
    expect(rechecked![1]).toMatch(/last read (?:this|the) employer's feed/);
    const body = MCP_TOOLS.find((t) => t.name === "get_job")!.body;
    expect(body).toMatch(/last read the employer's feed/);
    expect(body).toMatch(/read in windows/);
    expect(body).not.toMatch(/confirmed it open/);
  });
});
