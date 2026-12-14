// THE MCP SERVER'S TOOL LIST, MIRRORED FOR EVERY SURFACE THAT DESCRIBES IT.
//
// The server that actually answers tools/list is supabase/functions/agent-mcp
// (Deno); this file is the frontend's copy of what it registers, one entry per
// tool. The /agents page renders its tool section and its "which key opens
// what" copy from this list, and the prerender bakes the crawler-facing copy
// from the same list, so neither can describe a tool the server does not have
// or miss one it does.
//
// A copy of a fact in another runtime is exactly the thing that goes stale
// without anyone noticing: the page said "six tools" for a server registering
// eleven. src/test/the-page-says-six-and-the-server-says-eleven.test.ts reads
// the Deno file and fails when this list differs from it in name, count, or
// tier — the same mirror-constant pattern src/config/products.ts uses for
// prices. Never spell the count anywhere; read MCP_TOOLS.length.
//
// `tier` is what the SERVER enforces, mirrored from its dispatch:
//   read  — answers any key; most read tools also answer with no key at all
//           (MCP_ANON_TOOL_NAMES).
//   paid  — the fit allowance, the same gate as POST /v1/fit: a confirmed
//           free key scores MCP_FIT_FREE_PER_DAY times a day, a paid tier, a
//           pass, the Agent plan or Pro MCP_FIT_FULL_PER_DAY (owner decision
//           2026-10-11; _shared/fit-allowance.ts).
//   apply — refuses a key that is not linked to an account. RETIRED: these
//           drove the server-side apply agent, switched off by the apply
//           pivot (owner decision 2026-10-11). The server lists them to
//           nobody, so the mirror lists none; the type keeps the word so a
//           guard can assert the tier is empty on both sides.

export type McpToolTier = "read" | "paid" | "apply" | "alert";

/**
 * The hiring systems whose application form a connected AI can read: the
 * vendors whose real questions the board harvests, realQuestionVendors() in
 * supabase/functions/_shared/apply-automation.ts, pinned equal (keys, and a
 * label for each) by src/test/the-agents-page-sells-nothing-and-sends-nothing
 * .test.tsx. Everywhere else the AI reads the posting and the person fills in
 * the employer's form. Order: the spec's (Greenhouse first, by volume).
 * Declared above the tool list, whose apply_myself sentence reads it. Nor is
 * a reader the connector stopped named (MCP_FORM_NOT_READ_HERE): Ashby left
 * with OD14-ASHBY-1.
 */
export const MCP_FORM_VENDORS: ReadonlyArray<{ key: string; label: string }> = [
  { key: "greenhouse", label: "Greenhouse" },
  { key: "recruitee", label: "Recruitee" },
  { key: "breezy", label: "Breezy" },
  { key: "pinpoint", label: "Pinpoint" },
  // The five connect W5 added, read live since agent-mcp 2026-11-08.1 (SEO-F15).
  { key: "paylocity", label: "Paylocity" },
  { key: "workable", label: "Workable" },
  { key: "teamtailor", label: "Teamtailor" },
  { key: "lever", label: "Lever" },
  { key: "bamboohr", label: "BambooHR" },
];

/**
 * The form vendors waiting for their reader to deploy: none. Connect W5's
 * five (Paylocity, Workable, Teamtailor, Lever, BambooHR) waited here,
 * rendered nowhere, until agent-mcp 2026-11-08.1 shipped them; live is past
 * that build (agent-mcp.2026-11-09.2, read 2026-11-16), so they moved into
 * MCP_FORM_VENDORS (SEO-F15). Kept, empty, because the guards still hold
 * the two lists together equal to the server's FORM_READER_VENDORS, and
 * the-page-says-six fails while a vendor waits here past its build.
 */
export const MCP_FORM_VENDORS_AFTER_DEPLOY: ReadonlyArray<{ key: string; label: string }> = [];

/**
 * Shared form readers the connector does not use although it hands their
 * postings on: agent-mcp's FORM_NOT_READ_HERE, pinned equal by
 * the-page-says-six. OD14-ASHBY-1 (owner option "stop", 2026-11-16): Ashby
 * publishes its form only under a path its robots file disallows.
 * The website stops the same vendors from this list (OD14-ASHBY, 2026-11-18):
 * the answers kit asks job-board for none of their questions
 * (asksForRealQuestions in ApplicationAnswers), and How applying works says
 * none of their forms is read (src/lib/apply-mechanics.ts).
 */
export const MCP_FORM_NOT_READ_HERE: readonly string[] = ["ashby"];

/**
 * The form vendors read inside ChatGPT: only the two with published public
 * APIs (owner decision R2; the server's PUBLIC_API_FORM_VENDORS, pinned by
 * the first-call guard).
 */
export const MCP_FORM_VENDORS_ON_CHATGPT: readonly string[] = ["greenhouse", "recruitee"];

/** "a, b or c" for the English mirror bodies; the page's locale copy uses formVendorPhrase. */
const orList = (xs: readonly string[]): string => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} or ${xs[xs.length - 1]}`);

/**
 * THE KEYLESS ALLOWANCE, mirrored from the server's ANON_ALLOWANCE
 * (supabase/functions/agent-mcp/allowance.ts; owner decision 2026-10-11,
 * economics 1(b)): 20,000 keyless calls a day split by the platform the call
 * came from, per-minute caps, and a pool of its own for reading application
 * forms. Pinned field by field to the Deno constant by
 * src/test/a-first-call-with-no-key-gets-an-answer-not-a-wall.test.ts.
 * Declared above the tool list because a body below reads it.
 *
 * perAddressPerDay, hostPoolPerDay and globalPerDay are the OLD shape's
 * names, kept only because scripts/prerender-seo.mjs (owned by the
 * company-profiles branch, off-limits to wave 4) still reads them: they carry
 * the nearest true figure of the new allowance (a connection's own 100, the
 * Claude share, the overall day) until that bake moves to the new names, and
 * no wave-4 surface reads them.
 */
export const MCP_ANON_CAPS = {
  overallPerDay: 20_000,
  shares: { claude: 10_000, chatgpt: 6_000, other: 4_000 },
  chatgptPerPerson: 200,
  chatgptNoSubject: 2_000,
  otherPerConnection: 100,
  perMinute: { overall: 60, claude: 30, chatgpt: 20, other: 15, forms: 20 },
  forms: {
    perBucket: 100,
    pool: 2_000,
    overall: 5_000,
    shares: { claude: 2_000, chatgpt: 2_000, other: 1_000 },
    perMinute: { claude: 10, chatgpt: 6, other: 4 },
  },
  searchRows: 10,
  maxOffset: 200,
  checkJobsOpenIds: 50,
  perAddressPerDay: 100,
  hostPoolPerDay: 10_000,
  globalPerDay: 20_000,
} as const;

/**
 * THE FORMS ALLOWANCE BY WHERE THE CALL COMES FROM (APPLY-1107-12). The
 * crawler copy of /agents gave the form reader one per-address figure, which
 * is a connection's figure outside both chat platforms: every Claude user
 * shares one pool, and ChatGPT counts each person it names. Claude Code runs
 * on the person's own machine, so the server counts it per connection (the
 * "other" partition), and the sentence names it there, not with claude.ai
 * and Claude's apps (the fix round of 2026-11-08). Every figure
 * is MCP_ANON_CAPS.forms, which the first-call guard pins to the server's
 * ANON_ALLOWANCE.forms; the page interpolates the same values into its
 * translated sentence (agentConnect.applyAllowance).
 */
export const MCP_FORMS_ALLOWANCE_VALUES = {
  claude: MCP_ANON_CAPS.forms.shares.claude,
  claudePerMinute: MCP_ANON_CAPS.forms.perMinute.claude,
  perPerson: MCP_ANON_CAPS.forms.perBucket,
  chatgpt: MCP_ANON_CAPS.forms.shares.chatgpt,
  perConnection: MCP_ANON_CAPS.forms.perBucket,
} as const;
/** The values written as `locale` writes numbers, for the translated sentence. */
export const formsAllowanceIn = (locale: string): Record<keyof typeof MCP_FORMS_ALLOWANCE_VALUES, string> => {
  const f = (n: number) => n.toLocaleString(locale || "en-US");
  const v = MCP_FORMS_ALLOWANCE_VALUES;
  return { claude: f(v.claude), claudePerMinute: f(v.claudePerMinute), perPerson: f(v.perPerson), chatgpt: f(v.chatgpt), perConnection: f(v.perConnection) };
};
const FA = formsAllowanceIn("en-US");
/** The English sentence: the bake, llms-full and the server-facing copy read this. */
export const MCP_FORMS_ALLOWANCE =
  `Reading an application form draws on a free allowance of its own, apart from searching: claude.ai and Claude's apps share ${FA.claude} form reads a day (${FA.claudePerMinute} a minute); from ChatGPT, ${FA.perPerson} a day for each person ChatGPT's call names, within ${FA.chatgpt} a day for all of ChatGPT; from Claude Code or any other app, ${FA.perConnection} a day per internet connection.`;

/** Fit scorings a day on a confirmed free key, and with a paid plan: _shared/fit-allowance.ts, mirrored and pinned. */
export const MCP_FIT_FREE_PER_DAY = 25;
export const MCP_FIT_FULL_PER_DAY = 1000;
/**
 * The fit allowance as every page, the bake and llms.txt say it (the merge
 * recheck, 2026-10-25): scoring is free on a confirmed key, more on a paid
 * plan, and six surfaces had called it paid. Read, never retyped.
 */
export const MCP_FIT_ALLOWANCE = `${MCP_FIT_FREE_PER_DAY} scorings a day on a confirmed free key, ${MCP_FIT_FULL_PER_DAY.toLocaleString("en-US")} on an account with a paid plan`;

/**
 * The two caps a keyed read carries — rows per search page and ids per
 * check_jobs_open call — mirrored from the server's KEYED_SEARCH_LIMIT and
 * CHECK_JOBS_OPEN_MAX (pinned by the-attach-menu test). Declared above the
 * tool list because a body below reads it (a const cannot be read above its
 * line).
 */
export const MCP_KEYED_CAPS = { searchRows: 60, checkJobsOpenIds: 200 } as const;
/** get_jobs' most ids in one call (agent-mcp GET_JOBS_MAX), named in search_jobs' sentence about descriptions. */
export const MCP_GET_JOBS_MAX = 10;

export interface McpTool {
  /** The `name` the server registers — the string an agent calls. */
  name: string;
  tier: McpToolTier;
  /** One sentence for a human reading the page. */
  body: string;
}

export const MCP_TOOLS: readonly McpTool[] = [
  {
    name: "search_jobs",
    tier: "read",
    body: `Search the live board. Returns compact job cards with the board's own parsed pay and experience fields, plus its honesty disclosures: exact totals when knowable, filters it couldn't honour, words it read as filters, spelling suggestions. Cards carry no description: get_job returns one whole, and get_jobs returns up to ${MCP_GET_JOBS_MAX}.`,
  },
  {
    name: "get_job",
    tier: "read",
    body: "Full detail for one job id, including the complete description text and when the board last read the employer's feed (a large board is read in windows, so that read may not have included this posting). A dead id answers with what the board knows — a watched closure or an aged-out stub — never a stale card.",
  },
  {
    name: "get_jobs",
    tier: "read",
    body: "Up to 10 job ids in one call — the shortlist form of get_job. Ids that closed, aged out or were never here come back in `unavailable` with the reason named, so one dead id never costs the other nine.",
  },
  {
    name: "check_jobs_open",
    tier: "read",
    body: `Are these postings still on the board? Up to ${MCP_KEYED_CAPS.checkJobsOpenIds} ids per call with a key (${MCP_ANON_CAPS.checkJobsOpenIds} with none), answered from the board's index rather than the employer's site at that instant — it names that basis so a shortlist is re-verified honestly.`,
  },
  {
    name: "apply_myself",
    tier: "read",
    body: `Help a person apply to one posting themselves, on the employer's own site. When the employer uses ${orList(MCP_FORM_VENDORS.map((v) => v.label))}, it returns the employer's real application form: every question with its options, and who should answer it — the person for the questions that look like they are about them (facts, demographics, consents), their AI for open questions about work done or motivation. The marks are read from the question's words, so a question about the person, even a plainly worded one, can be marked for their AI and some work questions are marked for the person: the person reads every answer before they send. Otherwise it returns the posting's apply link and the terms the posting uses. Inside ChatGPT it reads the form only for ${orList(MCP_FORM_VENDORS.filter((v) => MCP_FORM_VENDORS_ON_CHATGPT.includes(v.key)).map((v) => v.label))}. Resume Booster never submits anything.`,
  },
  {
    name: "board_stats",
    tier: "read",
    body: "Live board statistics from cache: servable and tracked posting totals, the count of company job boards with open roles (boards, not employers — one employer can run several), the category set, and the freshness stamp.",
  },
  {
    name: "employer_hiring_record",
    tier: "read",
    body: "An employer's record on its own board, asked by companyToken values from job cards, or employer names (five names a call are looked up), from the closure ledger no other board keeps, as the employer's page on this site prints it: roles open now and how long that board has been watched, and, only where our read of that board supports them, roles taken down in the last 90 days and left down, re-lists counted separately, and the day by which half came down, from the employer's own stated dates. A figure our read cannot support is left out with the reason, in the page's words — per board, never summed across an employer's boards, and a takedown is never called a hire; a board name two hiring systems share gets no record, and a board with no closure observed answers unknown with the reason, never a verdict.",
  },
  {
    name: "employer_growth",
    tier: "read",
    body: "Whether an employer's board served more roles than a week earlier, asked by companyToken values from job cards, or employer names (five names a call are looked up), judged by the board itself from our own daily observation and passed through untouched: grew, no-growth, or unknown with the gate that refused named — an unknown is never a no, one board is never summed with another, and nothing here ranks employers.",
  },
  {
    // 2026-12-12 (agent-mcp.2026-12-12.1): the site's free job alert, set up from a chat. Not a read, so its own tier.
    name: "create_job_alert",
    tier: "alert",
    body: "Sign a person up for the site's free job alert, at an email address they gave in the conversation: we email a confirmation link and send nothing until they click it, then one email on any day new roles matching their search are added (none on days with none), each with a one-click stop link.",
  },
  {
    // 2026-12-14 (agent-mcp.2026-12-14.1): the job board widget's code, for a site owner. Reads nothing, stores nothing.
    name: "make_job_board_widget",
    tier: "read",
    body: "The code that puts this live job board on a website (WordPress, Wix, Squarespace or any HTML): a general board, one per field, or a role and place, with a preview link for each board and where to paste it. Free, nothing stored.",
  },
  {
    name: "key_status",
    tier: "read",
    body: "What this key is and may do: tier, requests left this minute, calls left today and which tools answer on it — with any blocker named, so nothing has to be discovered by refusal.",
  },
  {
    name: "debug_search",
    tier: "read",
    body: "Explain why a search returns what it does: the parsed query, which filters were applied or ignored and why, the route and ranking regime chosen, timings and count basis. Takes the same arguments as search_jobs.",
  },
  {
    name: "search",
    tier: "read",
    body: "An alias of search_jobs in the fixed shape ChatGPT's deep-research and company-knowledge connectors call: one query in, a list of {id, title, url} out, the same page size as an unkeyed search. Every other client should call search_jobs, which takes every filter.",
  },
  {
    name: "fetch",
    tier: "read",
    body: "An alias of get_job in the same ChatGPT research shape: one id in, {id, title, text, url, metadata} out — the full description as text and the card's structured fields as metadata. A dead id answers with what the board knows, never a stale card.",
  },
  {
    name: "fit_resume",
    tier: "paid",
    body: `Score a résumé against the board — the site's résumé drop for an agent holding a CV. Reads the occupation out of the text, searches for it, and scores up to 20 results with matched and missing terms. Needs a key: ${MCP_FIT_ALLOWANCE} — the same allowance as POST /v1/fit. Never offered inside ChatGPT, and the CV is never stored.`,
  },
];

export const MCP_TOOL_NAMES = MCP_TOOLS.map((t) => t.name);
export const MCP_READ_TOOLS = MCP_TOOLS.filter((t) => t.tier === "read");
export const MCP_PAID_TOOLS = MCP_TOOLS.filter((t) => t.tier === "paid");
export const MCP_APPLY_TOOLS = MCP_TOOLS.filter((t) => t.tier === "apply");
/**
 * The badge each tier wears in a tool list (the /agents page and its bake): the fit tier is a confirmed free key's daily allowance; the apply tier is dormant.
 * THE READ TIER MAKES NO KEY CLAIM (S13-105). It said "any free key" while
 * ten of its twelve tools answer with no credential at all (MCP_ANON_TOOL_NAMES
 * below, the server's ANON_TOOLS); the bake and the page add "answers with no
 * key" to those, and the page labels the two that need one with
 * MCP_KEYED_READ_BADGE.
 */
export const MCP_TIER_BADGE: Record<McpToolTier, string> = { read: "read-only", paid: `free key, ${MCP_FIT_FREE_PER_DAY} scorings a day`, apply: "dormant", alert: "free, confirmed by email" };
/** A read tool the server answers only with a credential (key_status, debug_search). */
export const MCP_KEYED_READ_BADGE = "read-only, any free key";

/**
 * THE UNKEYED TIER, mirrored from the server's ANON_TOOLS. These tools answer
 * a tools/call that carries no credential at all, which is what makes
 * claude.ai, Claude Desktop and ChatGPT — hosts whose connector dialogs have
 * no field for a key — usable on a first call. Wave 4 (owner decisions
 * 2026-10-11): every read tool, the per-employer hiring aggregates (public on
 * the site already, R8) and applying yourself. They draw on MCP_ANON_CAPS.
 * Pinned to the Deno constant, and the free-key quota to the minting
 * function's own constant, by
 * src/test/a-first-call-with-no-key-gets-an-answer-not-a-wall.test.ts.
 */
export const MCP_ANON_TOOL_NAMES: readonly string[] = [
  "board_stats", "search_jobs", "search", "fetch", "get_job", "get_jobs", "check_jobs_open",
  "employer_hiring_record", "employer_growth", "apply_myself", "create_job_alert", "make_job_board_widget",
];
export const MCP_ANON_TOOLS = MCP_TOOLS.filter((t) => MCP_ANON_TOOL_NAMES.includes(t.name));
/** Calls a day on a free key — api_key_issue's c_quota (migration 20260826214700), mirrored. */
export const MCP_FREE_KEY_DAILY_QUOTA = 1000;


// ───────────────────────── THE SIGN-IN FACT ─────────────────────────────
//
// Whether a chat host (claude.ai, ChatGPT) can sign a person in to this
// server is ONE fact, computed by the server (a cached probe of its
// authorization server's metadata) and carried on the `initialize` result
// under a reverse-DNS `_meta` key. The page reads that key and branches on
// `state` only; nothing on the site derives the fact a second way (no
// client-side probe, no build-time flag — both refuted in the connect3
// spec). The key is spelled once here and once in the Deno probe module;
// src/test/which-agent-do-you-use.test.tsx reads the Deno file and fails
// when the two spellings part.

export const MCP_SIGN_IN_META_KEY = "work.resumebooster/sign-in";

export type SignInState = "on" | "off" | "unknown";

export interface SignInFact {
  state: SignInState;
  checkedAt: string | null;
  authorizationServer: string | null;
  reason: string | null;
}

/** What the page assumes until the server has said otherwise. */
export const SIGN_IN_UNKNOWN: SignInFact = { state: "unknown", checkedAt: null, authorizationServer: null, reason: null };

/**
 * The fact as an initialize result carries it, or `unknown` for a result
 * that carries none (an older server, a malformed field, a network fault).
 * Only `state` decides anything; the other fields are for the developer
 * disclosure.
 */
export function readSignInFact(initializeResult: unknown): SignInFact {
  const r = initializeResult as { _meta?: Record<string, unknown> } | null;
  const raw = r?._meta?.[MCP_SIGN_IN_META_KEY] as Partial<SignInFact> | undefined;
  const state: SignInState = raw?.state === "on" || raw?.state === "off" ? raw.state : "unknown";
  return {
    state,
    checkedAt: typeof raw?.checkedAt === "string" ? raw.checkedAt : null,
    authorizationServer: typeof raw?.authorizationServer === "string" ? raw.authorizationServer : null,
    reason: typeof raw?.reason === "string" ? raw.reason : null,
  };
}

// ───────────────────────── THE WORDS EVERY SURFACE SHARES ─────────────────

/** The protocol revision the site's own clients send as the mcp-protocol-version header. The server speaks four (agent-mcp/protocol.ts MCP_PROTOCOL_VERSIONS) and answers this one as asked. */
export const MCP_PROTOCOL_VERSION = "2025-06-18";
/** The display name a person types into a connector dialog. */
export const MCP_CONNECTOR_NAME = "Resume Booster";
/** The name the server's initialize answer carries as serverInfo.name (the Deno SERVER_INFO.name; pinned equal by a guard). */
export const MCP_SERVER_INFO_NAME = "resumebooster-job-board";
/** The server's key in every host's config file and command. */
export const MCP_SERVER_KEY = "resumebooster";
/** The shell variable the keyed blocks read, so a key never sits in a command or a committed file. */
export const MCP_KEY_ENV = "RESUMEBOOSTER_KEY";
/** Where a free key is minted (the site's own page; the server's MINT_URL names the same route). */
export const MCP_MINT_PATH = "/data-api";
/** The query the "Test the server" button searches for — fixed, so every run is comparable. */
export const MCP_TEST_QUERY = "nurse";
/** The public install repository (mirrors this file's hosts by id). */
export const MCP_INSTALL_REPO_URL = "https://github.com/campbellaabbott-rgb/resumebooster-mcp";
/** The server's name in the official MCP registry. */
export const MCP_REGISTRY_SERVER_NAME = "work.resumebooster/jobs";
/**
 * The registry's own page for this server: its latest version's entry, the
 * name's slash encoded as the registry's API spells it (GEO-1107-07; it
 * answered 200 on 2026-11-07). The software's sameAs names this, never a
 * search over the registry.
 */
export const MCP_REGISTRY_ENTRY_URL = `https://registry.modelcontextprotocol.io/v0/servers/${encodeURIComponent(MCP_REGISTRY_SERVER_NAME)}/versions/latest`;
/**
 * The one sentence printed wherever the address is pasted. The Supabase URL
 * is the canonical and ONLY address: a redirect drops the Authorization
 * header on some hosts and a proxy would fork the resource identity the
 * OAuth server binds tokens to (connect3 spec §4).
 */
export const MCP_SERVER_ADDRESS_NOTE = "This address is on Supabase, the company that hosts our server; it is ours. Paste it exactly as it is.";

/**
 * The gloss of the free allowance, said once per panel. COUNT-FREE ON
 * PURPOSE: the seeker-facing sentence states the shape of the allowance (free,
 * daily, reset at midnight UTC, shared by Claude's users because Claude's
 * servers carry every one of them, counted on every answer) and never a
 * figure. The figures are the server's constants and change with an owner
 * decision (2026-10-11 moved them from one shared pool to a split by host);
 * a number in this sentence would be the claim that goes false the day they
 * move. The developer disclosure on /agents prints the figures from
 * MCP_ANON_CAPS, which the first-call guard pins to the server.
 */
export const MCP_ADDRESS_GLOSS =
  "Free with no key and no account, within a daily allowance that resets at midnight UTC; every answer says how many free calls are left. Claude's servers carry every Claude user, so Claude users share one allowance.";

/**
 * The gloss for an app on the person's own machine (S14X-259): Claude Code,
 * Cursor, VS Code and the rest call from the person's own internet
 * connection, so Claude's shared line was the wrong one under them. The
 * server counts them in its "other" partition: a connection's own day,
 * inside a day and a minute shared by every caller outside Claude's and
 * ChatGPT's servers, the limits that refuse them (allowance.ts). These
 * figures are printed, unlike the chat gloss's, because they are the ones
 * such a caller meets; each is MCP_ANON_CAPS, which the first-call guard
 * pins to the server, so none can drift from it.
 */
export const MCP_OWN_CONNECTION_GLOSS =
  `Free with no key and no account, within a daily allowance that resets at midnight UTC; every answer says how many free calls are left. Your calls come from your own internet connection: ${MCP_ANON_CAPS.otherPerConnection} a day for each connection, within ${MCP_ANON_CAPS.shares.other.toLocaleString("en-US")} a day and ${MCP_ANON_CAPS.perMinute.other} a minute shared by every caller outside Claude's and ChatGPT's servers.`;

/**
 * The hiring systems the connector and /v1 do not hand on: NO_REDISTRIBUTION_SOURCES
 * in agent-mcp and public-api (owner decision 4, 2026-10-08), mirrored and pinned by
 * src/test/the-connector-page-never-said-which-systems-it-withholds.test.tsx.
 * The U.S. federal feed left the list with OD16 (owner, 2026-11-18): its rows are
 * handed on once the agency's who-may-apply statement is stored, with OPM's notice.
 */
export const MCP_WITHHELD_SOURCES: readonly string[] = ["smartrecruiters"];
export const MCP_WITHHELD_NOTE =
  "One hiring system on the job board is not handed on by this server or the data API: SmartRecruiters, withheld until SmartRecruiters (SAP) permits it. Its postings stay on the job board, where you can open them yourself. U.S. federal announcements are handed on once the agency's statement of who may apply is stored, each with OPM's notice that this is not an official copy; until about every one has that statement, the count of postings your AI searches leaves them all out.";

/** "a, b and c" for prose; items carrying their own " and " are joined with semicolons so no list reads "and … and". Declared above every sentence built with it (a const cannot be read above its line). */
export const andList = (xs: readonly string[]): string => {
  if (xs.length < 2) return xs.join("");
  if (xs.some((x) => / and /.test(x))) return `${xs.slice(0, -1).join("; ")}; and ${xs[xs.length - 1]}`;
  return `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
};

/** The tools a free key opens beyond the unkeyed set — every read tool outside it. */
export const MCP_KEY_ONLY_READ_TOOLS = MCP_READ_TOOLS.filter((t) => !MCP_ANON_TOOL_NAMES.includes(t.name));

/**
 * What needs a key, said under every host's steps. GENERATED from the
 * unkeyed set, never typed: the line once named three keyed things by hand
 * (and "applying" among them), so it would have gone false the day the
 * unkeyed set grew. Applying yourself needs no key and no account at all —
 * the person submits on the employer's own site; we send nothing.
 */
export const MCP_NEEDS_ACCOUNT_LINE =
  `With no key and no sign-in, ${andList(MCP_ANON_TOOL_NAMES.map((n) => `\`${n}\``))} answer. The other read tools need a free key, or a sign-in once it is switched on. Applying yourself needs neither: you submit on the employer's own site, and Resume Booster never submits anything for you.`;

// ───────────────────────── APPLYING YOURSELF ──────────────────────────────
//
// The apply pivot (owner decision 2026-10-11): the Agent plan, the Agent Pass
// and the Apply Assistant are retired, the server-side apply agent is switched
// off, and the person's own AI helping them apply is the only apply path. We
// never submit anything. These constants are what every surface that
// describes that path reads.


/**
 * The form vendors as one phrase in the reader's language — "Greenhouse,
 * Ashby, Recruitee, Breezy or Pinpoint" — joined by the platform's own list
 * formatter, so no locale string spells the names or their conjunction (a
 * name list typed into nine files is nine lists that drift).
 */
export function formVendorPhrase(lang: string, only?: readonly string[]): string {
  // `only` narrows the list to some vendor keys: the ChatGPT surface reads
  // just MCP_FORM_VENDORS_ON_CHATGPT (owner decision R2).
  const labels = MCP_FORM_VENDORS.filter((v) => !only || only.includes(v.key)).map((v) => v.label);
  try {
    // Intl.ListFormat is ES2021; the app's lib target predates it, so it is
    // reached through a narrow cast and the fallback covers a runtime without it.
    const ListFormat = (Intl as unknown as { ListFormat?: new (l: string, o: { style: string; type: string }) => { format: (xs: string[]) => string } }).ListFormat;
    if (!ListFormat) throw new Error("no Intl.ListFormat");
    return new ListFormat(lang || "en", { style: "long", type: "disjunction" }).format(labels);
  } catch {
    return `${labels.slice(0, -1).join(", ")} or ${labels[labels.length - 1]}`;
  }
}

/**
 * The first question every page suggests, in the words a person types (CJ-09,
 * 2026-11-07). It named search_jobs and its arguments while the server read a
 * place inside the query as words of the title; agent-mcp now moves a
 * trailing "in <known place>" to the location itself (query-place.ts), so a
 * plain sentence finds what the arguments found. The guard reads the place
 * out of this sentence with the server's own reader and fails if it is not
 * interpreted, and fails on any tool or argument name in it.
 */
export const MCP_EXAMPLE_QUESTION =
  `Find ${MCP_TEST_QUERY} jobs in Texas with ${MCP_CONNECTOR_NAME} and show me ten.`;

/**
 * OPENAI'S OWN PLAN RULE, quoted with its link and the day it was read (owner
 * decision 2026-11-07, connect item 2). chatgpt.com/pricing's plan table says
 * ChatGPT Free cannot create a plugin, which is what adding this server makes;
 * the page quotes the table and sends ChatGPT Free users to Claude's free
 * plan, which can add one custom connector. The same quote, link and day as
 * the install repository's chatgptPlanRule. Plus and Go wording waits for the
 * owner's ChatGPT check (connect owner action 2): nothing here names them.
 */
export const MCP_CHATGPT_PLAN_RULE = {
  url: "https://chatgpt.com/pricing",
  read: "2026-11-08",
  quote: "Plan: Free, Feature: Create & share Plugins, No",
} as const;

/**
 * The day Claude's connector steps were read against Anthropic's help article
 * (support.claude.com 11175166: "+ Add", "Add custom connector", "Continue",
 * the detected authentication settings, "Continue", "Add"). Its own date,
 * because MCP_STEPS_CHECKED stays where it is until the owner's check of the
 * dialog itself (connect owner action 1).
 */
export const MCP_CLAUDE_STEPS_CHECKED = "2026-11-08";
/** The help article the Claude steps' labels are quoted from. */
export const MCP_CLAUDE_HELP_URL = "https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp";

/**
 * THE ONE-CLICK CONNECT. Claude documents an install link that opens its
 * custom-connector dialog with the name and the address already filled in
 * (claude.com/docs/connectors/building/directory-vs-custom); it only
 * prefills — the person still confirms, and a signed-out person signs in
 * first. The admin variant is the same query on the organization settings
 * page, for a Team or Enterprise Owner.
 */
export const MCP_CLAUDE_CONNECTORS_URL = "https://claude.ai/customize/connectors";
export const MCP_CLAUDE_ADMIN_CONNECTORS_URL = "https://claude.ai/admin-settings/connectors";
const claudeInstallQuery = (url: string) =>
  `?modal=add-custom-connector&connectorName=${encodeURIComponent(MCP_CONNECTOR_NAME)}&connectorUrl=${encodeURIComponent(url)}`;
/** The documented install link for this server's address. Carries the name and the address, never a key. */
export const claudeInstallLink = (url: string) => `${MCP_CLAUDE_CONNECTORS_URL}${claudeInstallQuery(url)}`;
/** The same link for a Team or Enterprise Owner, who adds the connector for the organization. */
export const claudeAdminInstallLink = (url: string) => `${MCP_CLAUDE_ADMIN_CONNECTORS_URL}${claudeInstallQuery(url)}`;

/**
 * THE AUTHENTICATION CHOICE THE CLAUDE STEPS NAME (HO-1, owner option: the
 * one-click link on). TO-CONFIRM: the owner's five-minute check of the
 * documented install link (mcp-upgrade spec, section 6 step 2) records which
 * setting in Claude's dialog saves the connector and searches with no key
 * while this server's sign-in is off. The first setting is the recommended
 * one, because a sign-in switched on later then needs no second add; if the
 * check shows it does not save or search, this becomes the second. Claude
 * cannot change a connector's authentication after it is added, so every
 * Claude route, the host line and the deploy check read this one constant.
 * MCP_CLAUDE_STEPS_CHECKED moves to the check's date with it.
 */
export const MCP_CLAUDE_AUTH_CHOICE: "Sign in when needed" | "No sign in" = "Sign in when needed";

/**
 * THE FLAG BEHIND "ADD TO CLAUDE" (HO-1): on. The documented install link
 * opens Claude's dialog prefilled, and it connects and searches with the
 * choice /agents names (MCP_CLAUDE_AUTH_CHOICE). The Claude steps and the
 * button both read it; turning it off puts the manual steps first again and
 * changes nothing else.
 */
export const MCP_ADD_TO_CLAUDE_LIVE = true;

/** The day the Claude and ChatGPT steps were last read against the vendors' own pages. */
export const MCP_STEPS_CHECKED = "2026-10-11";

// ───────────────────────── THE HOSTS AND THEIR STEPS ──────────────────────
//
// /agents opens with one question — "Which agent do you use?" — and the
// tiles flagged `page` below, in the owner's order. Picking one reveals only
// that host's numbered steps. The steps, the "how you know it worked" line
// and the sign-in sentence per state live HERE, as builders over the server
// address, so the page, the pass receipt, the prerender and the install
// repo's README render one list and the switchboard can never say something
// the mirror does not. Every host-UI label is quoted from the vendor's own
// document, named on the host; every command and config block is produced
// by a builder, never typed in JSX.
//
// THE TABLE IS LONGER THAN THE PAGE. The owner's decision (2026-09-18): the
// people this page is for use a chat app — Claude, ChatGPT — and maybe
// Claude Code; nobody is being asked to open an editor. So those three are
// the tiles (`page: true`) and every other host stays in this table with
// `page: false`: the server's reach and the install repo's README still
// carry the whole list, and the page sends the rest to GitHub in one line
// (MCP_OTHER_AGENTS_LINE). Every seeker-facing surface — the tiles, the
// receipt's picker, the board's chooser, the remembered host — reads
// MCP_PAGE_HOSTS; every reach sentence ("keyed tools are reachable from …")
// reads MCP_HOSTS.
//
// KEYLESS IS THE DEFAULT of every block. A keyed block exists only after a
// key is pasted into the page's field (or minted on the receipt page); with
// no key the builders render the shell `export` line with an empty value and
// the "paste your key above" sentence — never a placeholder inside an
// Authorization value. The deep links (cursor://, vscode:) take no key at
// all. which-agent-do-you-use.test.tsx renders every block both ways and
// decodes every link.

export const MCP_HOST_IDS = ["claude", "chatgpt", "claude-code", "cursor", "vscode", "more"] as const;
export type McpHostId = (typeof MCP_HOST_IDS)[number];

/** What every builder is handed: the server address, and the key once there is one. */
export interface McpCtx {
  url: string;
  key?: string;
  /** The sign-in fact's state where a host's steps depend on it (Zed); absent — the prerender, the receipt — reads as not on. */
  signIn?: SignInState;
  /**
   * Whether the one-click "Add to Claude" path is live (MCP_ADD_TO_CLAUDE_LIVE,
   * handed in by the page). Absent — the prerender, the install repo — reads
   * as off, so those surfaces carry the manual steps that work either way.
   */
  addToClaude?: boolean;
}

/** One numbered step: a sentence (with **label** and `code` marks), and, when there is something to paste, the exact text of it. */
export interface McpStep {
  text: string;
  /** The pasteable thing — a command, a block, an address, a prompt. */
  copy?: string;
  /** What the copy button says it copies. */
  copyLabel?: string;
  /** A small line under the step. */
  note?: string;
}

/** The optional "with a free key" part of a header host's panel. */
export interface McpKeyed {
  /** Whether the key's value is written into the block (false when the host prompts for it itself). */
  takesKey: boolean;
  title: string;
  steps: (ctx: McpCtx) => McpStep[];
}

export interface McpDeepLink {
  label: string;
  href: string;
  /** A second-weight link under the primary one (the admin variant of Add to Claude). */
  secondary?: boolean;
}

export interface McpHost {
  id: McpHostId;
  /** The button label, and the option in the board's "Which agent?" chooser. */
  name: string;
  /**
   * Whether the host is a tile on /agents (and a choice on the receipt and
   * the board). The owner's three carry `true`; the rest stay in this table
   * for the server's reach sentences and the install repo's README, behind
   * the page's one GitHub line.
   */
  page: boolean;
  /** Small print under the button. */
  small?: string;
  /** The host can carry the key in an Authorization header and therefore reach every tool its key tier allows. */
  header: boolean;
  /**
   * The host can sign a person in to the server through OAuth — the only
   * way a host with no header field presents a per-user credential. A
   * capability of the host; whether the sign-in WORKS today is the server's
   * runtime fact (SignInFact), and every rendered sentence branches on that
   * fact, never on this flag alone.
   */
  oauth: boolean;
  /** How the key travels, or why it cannot — the developer disclosure's row. */
  how: string;
  /** The documents the labels in `steps` are quoted from. */
  docs: readonly string[];
  /** The day the steps were last read against `docs` (MCP_STEPS_CHECKED), printed beside the steps with the first document. */
  checked?: string;
  steps: (ctx: McpCtx) => McpStep[];
  keyed?: McpKeyed;
  deeplinks?: (ctx: McpCtx) => McpDeepLink[];
  /**
   * The manual route, for a host whose `steps` lead with a one-click route
   * when one is live (Claude, behind MCP_ADD_TO_CLAUDE_LIVE). The page shows it
   * collapsed under the one-click steps; with the one-click route off, `steps`
   * already is the manual route and this is not shown.
   */
  fallbackSteps?: (ctx: McpCtx) => McpStep[];
  /**
   * A plan rule the host's vendor publishes, quoted before the steps with its
   * link and the day it was read (ChatGPT: MCP_CHATGPT_PLAN_RULE). The page
   * and the bake print it from the main locale bundle's
   * agentConnect.chatgptPlanRule, with a link to the Claude tile.
   */
  planRule?: { url: string; read: string; quote: string };
  /**
   * Where a phone user adds the connector: once, in the phone's browser at
   * `site`, never in the app; it then appears in the `app` app
   * (agentConnect.phoneNote). Set only where the vendor says the phone app
   * then has it: Anthropic says Claude's mobile apps use servers "already
   * added via claude.ai". ChatGPT carries none: custom MCP is on ChatGPT
   * web, and whether a plugin then works in the ChatGPT app is unconfirmed
   * (owner action 2 of the connect audit, 2026-11-07).
   */
  phone?: { site: string; app: string };
  /**
   * Claude Code signed in with a claude.ai account already has every
   * connector added in claude.ai (code.claude.com/docs/en/mcp, "Use MCP
   * servers from claude.ai"): the panel says so before the steps
   * (agentConnect.claudeConnectorCarriesOver).
   */
  fromClaude?: boolean;
  /** The allowance sentence under the steps; unset, MCP_ADDRESS_GLOSS (Claude's shared allowance). */
  allowance?: string;
  /** The sign-in sentence for this host, by the server's fact. */
  signIn: (state: SignInState) => string;
  /** How you know it worked — judged by the server's own answer, never a pixel. */
  verify: string;
}

/** A base64 of an ASCII string, in the browser and in Node alike. */
const b64 = (s: string): string => btoa(s);

const json = (o: unknown) => JSON.stringify(o, null, 2);

/** `export RESUMEBOOSTER_KEY=…` — the only line a key is ever written into; empty until one is pasted. */
export const exportLine = (key?: string) => `export ${MCP_KEY_ENV}=${key ?? ""}`;
export const PASTE_KEY_NOTE = "Paste your key above to fill this in.";
/** The shell header the CLI hosts send: the variable, never the value. */
const shellHeader = `--header "Authorization: Bearer $${MCP_KEY_ENV}"`;

const claudeCodeAdd = (url: string) => `claude mcp add --transport http --scope user ${MCP_SERVER_KEY} ${url}`;
const geminiAdd = (url: string) => `gemini mcp add --transport http --scope user ${MCP_SERVER_KEY} ${url}`;
const codexAdd = (url: string) => `codex mcp add ${MCP_SERVER_KEY} --url ${url}`;
const codexToml = (url: string, keyed: boolean) =>
  `[mcp_servers.${MCP_SERVER_KEY}]\nurl = "${url}"${keyed ? `\nbearer_token_env_var = "${MCP_KEY_ENV}"` : ""}`;

/** The Cursor mcp.json block: keyless, or with Cursor's documented ${env:NAME} interpolation so the key never sits in the file. */
export const cursorBlock = (url: string, keyed: boolean) =>
  json({ mcpServers: { [MCP_SERVER_KEY]: { url, ...(keyed ? { headers: { Authorization: `Bearer \${env:${MCP_KEY_ENV}}` } } : {}) } } });

/** The VS Code .vscode/mcp.json block: the key is an input VS Code prompts for (password: true); Enter leaves it empty. */
export const vscodeBlock = (url: string) =>
  json({
    inputs: [{ type: "promptString", id: `${MCP_SERVER_KEY}-key`, description: `${MCP_CONNECTOR_NAME} key (optional — Enter for none)`, password: true }],
    servers: { [MCP_SERVER_KEY]: { type: "http", url, headers: { Authorization: `Bearer \${input:${MCP_SERVER_KEY}-key}` } } },
  });

const clineBlock = (url: string, key?: string) =>
  json({ mcpServers: { [MCP_SERVER_KEY]: { type: "streamableHttp", url, ...(key ? { headers: { Authorization: `Bearer ${key}` } } : {}) } } });
const zedBlock = (url: string, key?: string) =>
  json({ context_servers: { [MCP_SERVER_KEY]: { url, ...(key ? { headers: { Authorization: `Bearer ${key}` } } : {}) } } });
/** The Windsurf block (~/.codeium/windsurf/mcp_config.json): serverUrl, and the documented ${env:NAME} interpolation when keyed. */
const windsurfBlock = (url: string, keyed: boolean) =>
  json({ mcpServers: { [MCP_SERVER_KEY]: { serverUrl: url, ...(keyed ? { headers: { Authorization: `Bearer \${env:${MCP_KEY_ENV}}` } } : {}) } } });

/** The initialize message any client sends first — what the "Test the server" button and the curl line use. */
export const initializeMessage = () =>
  json({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: MCP_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "your-client", version: "1.0" } } });

/** The first of the test's four calls as a curl line: initialize, whose answer carries the sign-in fact under _meta (the button's search, tool and prompt lists are not in it). */
export const curlInitialize = (url: string) =>
  `curl -s -X POST ${url} -H 'content-type: application/json' -H 'mcp-protocol-version: ${MCP_PROTOCOL_VERSION}' -d '${initializeMessage().replace(/\s+/g, " ")}'`;

const ASK_STATS = "call board_stats";
const ASK_KEY = "call key_status";

const anonNames = () => MCP_ANON_TOOL_NAMES.join(", ");

/** The tools the server never lists to anyone (agent-mcp NEVER_LISTED), pinned by the-page-says-six. */
export const MCP_NEVER_LISTED: readonly string[] = ["debug_search"];
/**
 * What a key adds, as a keyed host is shown it (S14X-260): the read tools
 * outside the unkeyed set that the server lists, and the fit tool. Built
 * from the lists, never typed: the title once promised debug_search, which
 * the server lists to nobody, and never named fit_resume.
 */
export const MCP_KEY_ADDS: readonly string[] = [
  ...MCP_KEY_ONLY_READ_TOOLS.map((t) => t.name).filter((n) => !MCP_NEVER_LISTED.includes(n)),
  ...MCP_PAID_TOOLS.map((t) => t.name),
];
const KEYED_TITLE = `With a free key (optional — adds ${andList(MCP_KEY_ADDS)}; ${MCP_FREE_KEY_DAILY_QUOTA.toLocaleString("en-US")} calls a day)`;

/**
 * Where a chat user scores a CV today. The board's own fit check is free on
 * /jobs; inside a chat app fit_resume waits for sign-in (Claude) or is never
 * offered (ChatGPT: the server's NOT_ON_CHATGPT).
 */
const CV_SCORING_CLAUDE = "Scoring a CV against the board comes with sign-in, which is not on yet; the job board at /jobs scores a CV against a posting free today.";
const CV_SCORING_CHATGPT = "Scoring a CV is not offered inside ChatGPT; the job board at /jobs scores a CV against a posting free.";

/**
 * The chat hosts' `off` sentence: what works from that app, said as enough —
 * because it is (CJ-08, 2026-11-07). It once ended "to use every tool today,
 * connect from Claude Code with a free key", pushing a chat seeker to install
 * a terminal app and request an emailed key for three tools (key_status,
 * debug_search, fit_resume) that searching, reading and applying never need.
 * The key and Claude Code lines live on the Claude Code tile only; the guard
 * fails a chat sentence that names either.
 */
const chatOff = (host: string, scoring: string) =>
  `Sign-in from ${host} is not switched on yet, and you do not need it: from ${host}, ${anonNames()} work with no sign-in (search shows ${MCP_ANON_CAPS.searchRows} results), which is everything you need to search, read postings in full and apply yourself. ${scoring}`;
const UNKNOWN_LINE = "We could not check sign-in just now; press **Test the server** below in a minute.";
const cliOff = "Without a key, a tool that needs your account answers in words that sign-in is off; add a free key (below) to use it.";
const cliUnknown = `${UNKNOWN_LINE} The free-key steps below work in every state.`;

const addressStep = (ctx: McpCtx, into: string): McpStep => ({
  text: `Paste this address into ${into}:`,
  copy: ctx.url,
  copyLabel: "the server address",
  note: MCP_SERVER_ADDRESS_NOTE,
});

/**
 * Claude's authentication step, ONE spelling for both routes: after
 * **Continue**, Claude's dialog asks how the connector authenticates, and the
 * step names the one setting the owner's check of the dialog recorded
 * (MCP_CLAUDE_AUTH_CHOICE, HO-1). It used to tell people to accept whatever
 * Claude detected, a setting nobody had checked and that cannot be changed
 * after the connector is added.
 */
const CLAUDE_AUTH_STEP: McpStep = {
  text: `Under authentication, choose **${MCP_CLAUDE_AUTH_CHOICE}** and click **Continue**.`,
  note: MCP_CLAUDE_AUTH_CHOICE === "Sign in when needed"
    ? "Searching, reading postings and applying yourself need no sign-in, so Claude asks for none. Once this server's sign-in is switched on, Claude asks you to sign in the first time you use a tool that needs your account; you do not add the connector again."
    : "Searching, reading postings and applying yourself need no sign-in. Claude cannot change a connector's authentication after it is added, so when this server's sign-in is switched on, you may need to remove the connector and add it again to use the tools that need your account.",
};
const CLAUDE_SWITCH_ON_STEP: McpStep = {
  text: `In a chat, click **+**, open **Connectors**, and switch **${MCP_CONNECTOR_NAME}** on.`,
  note: "Claude asks before each tool's first use; allow the read tools — none of them acts on your account.",
};
const CLAUDE_ASK_STEP: McpStep = {
  text: "Ask Claude:",
  copy: MCP_EXAMPLE_QUESTION,
  copyLabel: "the first question",
  note: `Or click **+**, then **${MCP_CONNECTOR_NAME}**, then **Browse jobs**: the ready-made prompt the server lists asks you what and where.`,
};

/** The manual route: the connector dialog by hand. What every surface without the one-click link carries. */
const claudeManualSteps = (ctx: McpCtx): McpStep[] => [
  { text: "In Claude, open **Customize**, then **Connectors**." },
  { text: "Click **+ Add**, then **Add custom connector**.", note: "On the Free plan you can add one custom connector. On a Team or Enterprise plan there is no such button: an owner adds the connector under **Organization settings > Connectors** (**Add**, then **Custom**; if it asks for the connector type, **Web**), and you then find it under **Customize > Connectors** with the \"Custom\" label and click **Connect**." },
  { text: "Enter the name:", copy: MCP_CONNECTOR_NAME, copyLabel: "the connector name" },
  addressStep(ctx, "the server URL field"),
  { text: "Click **Continue**." },
  CLAUDE_AUTH_STEP,
  { text: "Click **Add**." },
  CLAUDE_SWITCH_ON_STEP,
  CLAUDE_ASK_STEP,
];

/** The one-click route: the documented install link opens the dialog filled in; the person checks and confirms. */
const claudeOneClickSteps = (ctx: McpCtx): McpStep[] => [
  { text: "Click **Add to Claude** above. Claude opens its connector dialog with the name and the address filled in; sign in to Claude first if it asks." },
  { text: `Check that the name is **${MCP_CONNECTOR_NAME}** and the address is this one, then click **Continue**:`, copy: ctx.url, copyLabel: "the server address", note: MCP_SERVER_ADDRESS_NOTE },
  CLAUDE_AUTH_STEP,
  { text: "Click **Add**.", note: "On the Free plan you can add one custom connector. On a Team or Enterprise plan, an Owner adds it for everyone with the organization link under the button." },
  CLAUDE_SWITCH_ON_STEP,
  CLAUDE_ASK_STEP,
];

/** The "with a free key" sub-steps for the CLI hosts: mint, paste, export, remove the keyless entry, add with the variable, verify. */
const cliKeyed = (add: (url: string) => string, remove: string, reconnect: string): McpKeyed => ({
  takesKey: true,
  title: KEYED_TITLE,
  steps: (ctx) => [
    { text: `Get a free key at ${MCP_MINT_PATH} — it emails you a single-use link, and the page that link opens shows the key once.` },
    {
      text: "Paste the key in the field above — the two lines below fill themselves (nothing is sent anywhere; the field only edits the text on this page). Run the first line, then the second:",
      copy: exportLine(ctx.key),
      copyLabel: "the export line",
      note: ctx.key ? undefined : PASTE_KEY_NOTE,
    },
    // S14X-260: the add refuses a name already in user config, so the keyless entry goes first.
    { text: "If you added it without a key, remove that entry first (otherwise the add answers that the server already exists):", copy: remove, copyLabel: "the remove command" },
    { text: "Then add the server with the key's variable in the header:", copy: `${add(ctx.url)} ${shellHeader}`, copyLabel: "the add command with the key header" },
    { text: `${reconnect}, then ask: \`${ASK_KEY}\` — it names your tier and calls left.` },
  ],
});

export const MCP_HOSTS: readonly McpHost[] = [
  {
    id: "claude",
    page: true,
    name: "Claude",
    small: "claude.ai, Claude Desktop, Claude on your phone",
    header: false,
    oauth: true,
    how: `paste the address as a custom connector and choose ${MCP_CLAUDE_AUTH_CHOICE} under authentication; the dialog has no field for a key (a static header is an org-admin beta). The unkeyed tools answer with no sign-in. Claude cannot change a connector's authentication after it is added, so a connector added with another setting may need adding again before you can sign in to the tools that need your account`,
    docs: [MCP_CLAUDE_HELP_URL, "https://claude.com/docs/connectors/custom/remote-mcp", "https://claude.com/docs/connectors/building/directory-vs-custom"],
    checked: MCP_CLAUDE_STEPS_CHECKED,
    phone: { site: "claude.ai", app: "Claude" },
    // One-click when the flag is live and the page says so; the manual route
    // otherwise, and always for a surface that hands no flag in.
    steps: (ctx) => (ctx.addToClaude ? claudeOneClickSteps(ctx) : claudeManualSteps(ctx)),
    fallbackSteps: claudeManualSteps,
    deeplinks: (ctx) => (ctx.addToClaude
      ? [
          { label: "Add to Claude", href: claudeInstallLink(ctx.url) },
          { label: "Team or Enterprise Owner: add it for your organization", href: claudeAdminInstallLink(ctx.url), secondary: true },
        ]
      : []),
    signIn: (s) =>
      s === "on"
        ? `The first time Claude needs your account — to score your CV against postings or to show your key's status — a **Connect** card appears in the chat. Click it, sign in to ${MCP_CONNECTOR_NAME}, press **Allow**, and Claude continues where it stopped.`
        : s === "off" ? chatOff("Claude", CV_SCORING_CLAUDE) : UNKNOWN_LINE,
    verify: `Under **+ → Connectors**, ${MCP_CONNECTOR_NAME} is on. Ask the first question: ${MCP_ANON_CAPS.searchRows} results with ids come back, and the answer's note begins "keyless:" and says how many free lookups are left today.`,
  },
  {
    id: "chatgpt",
    page: true,
    name: "ChatGPT",
    small: "chatgpt.com",
    header: false,
    oauth: true,
    // PLT-1107-09: OpenAI documents linking only through per-tool
    // securitySchemes and says nothing of a plugin created with No
    // authentication signing in later, so nothing here promises it.
    how: "add the address as a custom MCP server under chatgpt.com/plugins with No authentication; there is no field for an API key. The unkeyed tools answer with no sign-in. OpenAI does not document whether a plugin created with No authentication can sign in later, so once the server's sign-in is switched on, ChatGPT may need the plugin added again to reach the tools that need your account",
    docs: ["https://developers.openai.com/apps-sdk/deploy/connect-chatgpt", "https://developers.openai.com/apps-sdk/build/auth"],
    checked: MCP_STEPS_CHECKED,
    planRule: MCP_CHATGPT_PLAN_RULE,
    // No phone note: see `phone` on McpHost.
    // OpenAI's documented flow and nothing more (connect spec D1): no
    // developer-mode step, no tool count to check against. The plan rule
    // above the steps is OpenAI's own table, quoted (MCP_CHATGPT_PLAN_RULE).
    steps: (ctx) => [
      { text: "Go to this page and click **+**:", copy: "https://chatgpt.com/plugins", copyLabel: "the ChatGPT plugins link" },
      { text: "Choose **Add custom MCP server**.", note: "If it is not there, your account or workspace does not allow custom servers yet." },
      { text: "Type the name:", copy: MCP_CONNECTOR_NAME, copyLabel: "the connector name" },
      {
        // CJ-10: the server answers at the address with or without a /mcp
        // path after it, so OpenAI's own steps (which add one) work too.
        text: "Paste this address as the server address; it works with or without `/mcp` at the end:",
        copy: ctx.url,
        copyLabel: "the server address",
        note: MCP_SERVER_ADDRESS_NOTE,
      },
      { text: "For **Authentication**, choose **No authentication**, then click **I understand and want to continue**." },
      { text: "Click **Create as a plugin**, then install it." },
      { text: `Start a new chat, type **@**, pick **${MCP_CONNECTOR_NAME}**, and ask:`, copy: MCP_EXAMPLE_QUESTION, copyLabel: "the first question" },
    ],
    signIn: (s) =>
      s === "on"
        ? `When a tool needs your account, ChatGPT may show its sign-in for ${MCP_CONNECTOR_NAME}; sign in and press **Allow**. If it does not, ChatGPT may need the plugin removed and added again.`
        : s === "off" ? chatOff("ChatGPT", CV_SCORING_CHATGPT) : UNKNOWN_LINE,
    verify: `Ask the first question: ${MCP_ANON_CAPS.searchRows} results with ids come back.`,
  },
  {
    id: "claude-code",
    page: true,
    name: "Claude Code",
    header: true,
    oauth: false,
    how: "the --header flag on claude mcp add, with the key in a shell variable",
    docs: ["https://code.claude.com/docs/en/mcp"],
    // PLT-1107-11: signed in with a claude.ai account, Claude Code already
    // has every connector added in claude.ai; the panel says so first.
    fromClaude: true,
    steps: (ctx) => [
      { text: "Copy this line and run it in your terminal:", copy: claudeCodeAdd(ctx.url), copyLabel: "the add command", note: `\`--scope user\` makes it available in every folder, not just this one. ${MCP_SERVER_ADDRESS_NOTE}` },
      { text: `Start \`claude\` and type \`/mcp\` — \`${MCP_SERVER_KEY}\` is listed as connected.` },
      { text: `Ask: \`${ASK_STATS}\` — the answer names the number of open postings (board_stats is never counted against the free allowance).` },
    ],
    keyed: cliKeyed(claudeCodeAdd, `claude mcp remove ${MCP_SERVER_KEY} -s user`, "Type `/mcp` and reconnect"),
    allowance: MCP_OWN_CONNECTION_GLOSS,
    signIn: (s) =>
      s === "on"
        ? `Without a key, the first tool that needs your account makes \`/mcp\` show \`! Needs authentication\`; type \`/mcp\` and sign in in the browser (Claude Code 2.1.186 or newer can also run \`claude mcp login ${MCP_SERVER_KEY}\`).`
        : s === "off" ? cliOff : cliUnknown,
    verify: `\`/mcp\` lists \`${MCP_SERVER_KEY}\` as connected; "${ASK_STATS}" answers with the count; with a key, "${ASK_KEY}" names your tier and calls left.`,
  },
  {
    id: "cursor",
    allowance: MCP_OWN_CONNECTION_GLOSS,
    page: false,
    name: "Cursor",
    header: true,
    oauth: false,
    how: "the headers block in ~/.cursor/mcp.json, with Cursor's ${env:NAME} interpolation so the key never sits in the file",
    docs: ["https://cursor.com/docs/context/mcp", "https://cursor.com/docs/context/mcp/install-links"],
    steps: (ctx) => [
      { text: "Click **Add to Cursor** below — Cursor opens and asks you to confirm the server. (The link carries only the address, never a key.)" },
      { text: "Or paste this block into `~/.cursor/mcp.json`:", copy: cursorBlock(ctx.url, false), copyLabel: "the Cursor mcp.json block", note: MCP_SERVER_ADDRESS_NOTE },
      { text: `In Cursor's chat, ask: \`${ASK_STATS}\`.` },
    ],
    keyed: {
      takesKey: true,
      title: KEYED_TITLE,
      steps: (ctx) => [
        { text: `Get a free key at ${MCP_MINT_PATH} — it emails you a single-use link, and the page that link opens shows the key once.` },
        { text: "Paste the key in the field above; set it in your shell (nothing is sent anywhere):", copy: exportLine(ctx.key), copyLabel: "the export line", note: ctx.key ? undefined : PASTE_KEY_NOTE },
        { text: "Use this block instead — the header reads the variable, so the key never sits in the file:", copy: cursorBlock(ctx.url, true), copyLabel: "the keyed Cursor mcp.json block" },
        { text: `Restart Cursor, then ask: \`${ASK_KEY}\` — it names your tier and calls left.` },
      ],
    },
    deeplinks: (ctx) => [
      { label: "Add to Cursor", href: `cursor://anysphere.cursor-deeplink/mcp/install?name=${MCP_SERVER_KEY}&config=${b64(JSON.stringify({ url: ctx.url }))}` },
    ],
    signIn: (s) =>
      s === "on"
        ? "Without a key, a tool that needs your account answers a sign-in challenge; what Cursor shows for it is not described in a document we have read, so add a free key (below) to use those tools."
        : s === "off" ? cliOff : cliUnknown,
    verify: `Ask the chat "${ASK_STATS}" — the same count. (Cursor's own status indicator is not described in a document we have read, so this page does not describe it.)`,
  },
  {
    id: "vscode",
    allowance: MCP_OWN_CONNECTION_GLOSS,
    page: false,
    name: "VS Code",
    header: true,
    oauth: false,
    how: "the headers block in .vscode/mcp.json, fed by a promptString input with password: true so the key is typed into VS Code, never into the file",
    docs: ["https://code.visualstudio.com/docs/agents/reference/mcp-configuration", "https://code.visualstudio.com/api/extension-guides/ai/mcp"],
    steps: (ctx) => [
      { text: "Click **Add to VS Code** below (or the **Insiders** twin) — VS Code asks you to confirm. (The link carries only the address, never a key.)" },
      { text: "Or paste this block into `.vscode/mcp.json`. When the server starts, VS Code asks for the key; leave it empty to use the tools that need no key (VS Code's own document does not say what an empty answer does — if the server does not start, use the link above instead):", copy: vscodeBlock(ctx.url), copyLabel: "the VS Code mcp.json block", note: MCP_SERVER_ADDRESS_NOTE },
      { text: `In the chat, ask: \`${ASK_STATS}\`.` },
    ],
    keyed: {
      takesKey: false,
      title: KEYED_TITLE,
      steps: () => [
        { text: `Get a free key at ${MCP_MINT_PATH} — it emails you a single-use link, and the page that link opens shows the key once.` },
        { text: "When VS Code asks for the key at start (the block above declares it as a hidden input), paste it there — it is never written into the file." },
        { text: `Ask: \`${ASK_KEY}\` — it names your tier and calls left.` },
      ],
    },
    deeplinks: (ctx) => {
      const cfg = encodeURIComponent(JSON.stringify({ name: MCP_SERVER_KEY, type: "http", url: ctx.url }));
      return [
        { label: "Add to VS Code", href: `vscode:mcp/install?${cfg}` },
        { label: "Insiders", href: `vscode-insiders:mcp/install?${cfg}` },
      ];
    },
    signIn: (s) =>
      s === "on"
        ? "Without a key, a tool that needs your account answers a sign-in challenge; what VS Code shows for it is not described in a document we have read, so add a free key (below) to use those tools."
        : s === "off" ? cliOff : cliUnknown,
    verify: `If you used the mcp.json block, VS Code asks for the key at start — leave it empty (the link declares no key, so it asks nothing). Either way, ask the chat "${ASK_STATS}" — the same count.`,
  },
  {
    id: "more",
    allowance: MCP_OWN_CONNECTION_GLOSS,
    page: false,
    name: "More…",
    small: "Gemini CLI, Codex CLI, Cline, Zed, Windsurf, anything else",
    header: true,
    oauth: false,
    how: "an Authorization header on each POST — Streamable HTTP, stateless; each app below has its own block",
    docs: [],
    steps: (ctx) => [
      { text: "Pick your app below, or, for any client at all, send this one message as a POST to the address (one JSON-RPC message per request):", copy: initializeMessage(), copyLabel: "the initialize message", note: MCP_SERVER_ADDRESS_NOTE },
      { text: "Then ask your agent to call `board_stats`." },
    ],
    keyed: {
      takesKey: false,
      title: "With a free key (any client)",
      steps: () => [
        { text: `Get a free key at ${MCP_MINT_PATH}, and send it as \`Authorization: Bearer <key>\` on each request.` },
      ],
    },
    signIn: (s) =>
      s === "on"
        ? "Without a key, a tool that needs your account answers a sign-in challenge (HTTP 401); a client that supports sign-in opens it, and a client that does not needs a free key."
        : s === "off" ? cliOff : cliUnknown,
    verify: `The initialize answer's \`serverInfo.name\` is \`${MCP_SERVER_INFO_NAME}\`; the **Test the server** button on this page runs this for you.`,
  },
];

/** The long tail under "More…": one block each, from the same builders. */
export interface McpMoreHost {
  id: string;
  name: string;
  docs: readonly string[];
  /** Labelled where a doc was not re-read in the connect3 pass. */
  caveat?: string;
  steps: (ctx: McpCtx) => McpStep[];
  keyed?: McpKeyed;
  /** Only the `on` state has a host-specific sentence; the others are the shared CLI lines. */
  signInOn?: string;
}

export const MCP_MORE_HOSTS: readonly McpMoreHost[] = [
  {
    id: "gemini-cli",
    name: "Gemini CLI",
    docs: ["https://geminicli.com/docs/tools/mcp-server/"],
    steps: (ctx) => [
      { text: "Run:", copy: geminiAdd(ctx.url), copyLabel: "the Gemini CLI add command", note: MCP_SERVER_ADDRESS_NOTE },
      { text: `Ask: \`${ASK_STATS}\`.` },
    ],
    keyed: cliKeyed(geminiAdd, `gemini mcp remove --scope user ${MCP_SERVER_KEY}`, "Restart the CLI"),
    signInOn: `\`/mcp auth ${MCP_SERVER_KEY}\` starts the sign-in.`,
  },
  {
    id: "codex-cli",
    name: "Codex CLI",
    docs: ["https://learn.chatgpt.com/docs/extend/mcp?surface=cli"],
    steps: (ctx) => [
      { text: "Run:", copy: codexAdd(ctx.url), copyLabel: "the Codex CLI add command", note: MCP_SERVER_ADDRESS_NOTE },
      { text: `Ask: \`${ASK_STATS}\`.` },
    ],
    keyed: {
      takesKey: true,
      title: "With a free key",
      steps: (ctx) => [
        { text: `Get a free key at ${MCP_MINT_PATH}; set it in your shell:`, copy: exportLine(ctx.key), copyLabel: "the export line", note: ctx.key ? undefined : PASTE_KEY_NOTE },
        { text: "Add this to your Codex config so it reads the variable:", copy: codexToml(ctx.url, true), copyLabel: "the Codex TOML block" },
      ],
    },
    signInOn: `\`codex mcp login ${MCP_SERVER_KEY}\` starts the sign-in.`,
  },
  {
    id: "cline",
    name: "Cline",
    docs: ["https://docs.cline.bot/mcp/configuring-mcp-servers"],
    steps: (ctx) => [
      { text: `In the **Remote Servers** tab: Server Name \`${MCP_SERVER_KEY}\`, Server URL (below), Transport **Streamable HTTP**, then **Add Server**.`, copy: ctx.url, copyLabel: "the server address", note: MCP_SERVER_ADDRESS_NOTE },
      { text: "Or the JSON block — in `~/.cline/mcp.json` for the Cline CLI; in the VS Code extension, open the **MCP Servers** panel, the **Configure** tab, then **Configure MCP Servers** and add it there:", copy: clineBlock(ctx.url), copyLabel: "the Cline JSON block" },
      { text: `Ask: \`${ASK_STATS}\`.` },
    ],
    keyed: {
      takesKey: true,
      title: "With a free key",
      steps: (ctx) => [
        { text: `Get a free key at ${MCP_MINT_PATH} and paste it in the field above; the block adds the header (your own config file, never a committed one):`, copy: ctx.key ? clineBlock(ctx.url, ctx.key) : clineBlock(ctx.url), copyLabel: "the keyed Cline JSON block", note: ctx.key ? undefined : PASTE_KEY_NOTE },
      ],
    },
  },
  {
    id: "zed",
    name: "Zed",
    docs: ["https://zed.dev/docs/ai/mcp"],
    // Zed prompts for sign-in whenever no Authorization header is set (its
    // doc); while the fact is on, the keyless block goes first and that
    // prompt completes; otherwise the prompt cannot finish, so the person
    // is sent to the keyed block below (the key is rendered there and
    // nowhere else).
    steps: (ctx) => [
      ctx.signIn === "on"
        ? { text: "Add this to your Zed settings. With no Authorization header set, Zed prompts you to sign in through the server's own flow the first time a tool needs your account:", copy: zedBlock(ctx.url), copyLabel: "the Zed context_servers block", note: MCP_SERVER_ADDRESS_NOTE }
        : { text: "Zed asks to sign in whenever no Authorization header is set; while that sign-in is not switched on (**Test the server** below tells you today's state), use a free key instead: the block under **With a free key** just below is the whole setup." },
      { text: `Ask: \`${ASK_STATS}\`.` },
    ],
    keyed: {
      takesKey: true,
      title: "With a free key",
      steps: (ctx) => [
        { text: `Get a free key at ${MCP_MINT_PATH}, paste it in the field above, then add this to your Zed settings:`, copy: ctx.key ? zedBlock(ctx.url, ctx.key) : zedBlock(ctx.url), copyLabel: "the keyed Zed block", note: ctx.key ? MCP_SERVER_ADDRESS_NOTE : `${PASTE_KEY_NOTE} ${MCP_SERVER_ADDRESS_NOTE}` },
      ],
    },
    signInOn: "With no Authorization header set, Zed prompts you to sign in through the server's own flow.",
  },
  {
    id: "windsurf",
    name: "Windsurf",
    docs: ["https://docs.devin.ai/desktop/cascade/mcp"],
    steps: (ctx) => [
      { text: "Add this block to `~/.codeium/windsurf/mcp_config.json`. (Windsurf's document says this file configures the legacy Cascade agent only; the Devin Local agent, the default for new tabs, reads the Devin CLI config files instead.)", copy: windsurfBlock(ctx.url, false), copyLabel: "the Windsurf block", note: MCP_SERVER_ADDRESS_NOTE },
      { text: `Ask: \`${ASK_STATS}\`.` },
    ],
    keyed: {
      takesKey: true,
      title: "With a free key",
      steps: (ctx) => [
        { text: `Get a free key at ${MCP_MINT_PATH}; set it in your shell (the block reads the variable, so the key never sits in the file):`, copy: exportLine(ctx.key), copyLabel: "the export line", note: ctx.key ? undefined : PASTE_KEY_NOTE },
        { text: "Use this block instead:", copy: windsurfBlock(ctx.url, true), copyLabel: "the keyed Windsurf block" },
      ],
    },
  },
  {
    id: "any-client",
    name: "Any client / curl",
    docs: [],
    steps: (ctx) => [
      { text: "POST one JSON-RPC message per request to the address; this is the first one:", copy: curlInitialize(ctx.url), copyLabel: "the curl line" },
      { text: "With a key, send `Authorization: Bearer <key>` on each request." },
    ],
  },
  {
    id: "copy-the-prompt",
    name: "Copy the prompt",
    docs: [],
    steps: (ctx) => [
      {
        text: "For an agent that can install a server from prose, paste this:",
        copy: `Add the MCP server "${MCP_CONNECTOR_NAME}" at ${ctx.url} (Streamable HTTP, no key needed to start). Then ${ASK_STATS} and tell me how many jobs are open.`,
        copyLabel: "the prompt",
      },
    ],
  },
];

/** The hosts that show a key field: every host whose keyed block writes the key's value. */
export const hostTakesKey = (h: McpHost | McpMoreHost) => !!h.keyed?.takesKey;

/**
 * THE PAGE'S HOSTS: the tiles /agents shows, in the table's order — the
 * hosts flagged `page`. The receipt's picker, the board's chooser and the
 * remembered-host reads use this list and nothing wider, so no seeker
 * surface can name a host the page has no steps for.
 */
export const MCP_PAGE_HOSTS: readonly McpHost[] = MCP_HOSTS.filter((h) => h.page);
export const MCP_PAGE_HOST_IDS: readonly McpHostId[] = MCP_PAGE_HOSTS.map((h) => h.id);
/** The real apps the table carries that are NOT tiles — named on the page's GitHub line, set up from the install repo's README. */
export const MCP_OFF_PAGE_HOSTS: readonly McpHost[] = MCP_HOSTS.filter((h) => !h.page && h.id !== "more");
/**
 * The one line under the tiles for everyone else. The names are the
 * off-page hosts, the link is the install repo constant; the page and the
 * prerender render `lead`, then `link` as the anchor, so the sentence and
 * its target are spelled once.
 */
export const MCP_OTHER_AGENTS_LINE = {
  // R7: the line names no other app. Seeker pages name only Claude, ChatGPT
  // and Claude Code (owner, 2026-09-18); the install repo's README carries
  // every other app's setup, MCP_OFF_PAGE_HOSTS included.
  lead: "Using a different AI app? Setup for other apps is",
  link: "on GitHub →",
  href: MCP_INSTALL_REPO_URL,
} as const;
/** The whole sentence, as a reader sees it. */
export const MCP_OTHER_AGENTS_TEXT = `${MCP_OTHER_AGENTS_LINE.lead} ${MCP_OTHER_AGENTS_LINE.link}`;

/**
 * The prose fallback for any agent at all — the long tail's last entry,
 * rendered on the page under the GitHub line (the only long-tail block the
 * page keeps: an agent that installs from a sentence needs no host tile).
 */
export const MCP_COPY_THE_PROMPT: McpMoreHost | undefined = MCP_MORE_HOSTS.find((m) => m.id === "copy-the-prompt");

/** The hosts a chooser offers by name (the board's "Which agent?"): the page's tiles — a hand-off cannot name a host the page has no steps for. */
export const MCP_CHOOSER_HOSTS: readonly McpHost[] = MCP_PAGE_HOSTS;

/**
 * The inline marks in a step's text: **label** for a host-UI label as the
 * vendor prints it, `code` for something typed. One parser for the page
 * (React) and the prerender (HTML), so the two never disagree.
 */
export type StepSegment = { kind: "text" | "strong" | "code"; value: string };
export function stepSegments(text: string): StepSegment[] {
  const out: StepSegment[] = [];
  const re = /\*\*([^*]+)\*\*|`([^`]+)`/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push({ kind: "text", value: text.slice(last, m.index) });
    out.push(m[1] !== undefined ? { kind: "strong", value: m[1] } : { kind: "code", value: m[2] });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ kind: "text", value: text.slice(last) });
  return out;
}

/** The state-neutral sign-in sentence the prerender carries — true in every state. */
export const MCP_SIGN_IN_NEUTRAL =
  `Claude and ChatGPT have no field for a key. They sign you in instead — but only while the server's sign-in service is switched on. When it is off, a tool that needs your account answers in words (no Connect card), and ${anonNames()} still answer. Press **Test the server** on this page for today's state.`;

// ───────────────────────── IF IT DOES NOT WORK ────────────────────────────
//
// Symptom strings are the SERVER's own words (its error strings, pinned to
// the comment-stripped Deno source by which-agent-do-you-use.test.tsx) or a
// vendor's documented UI string (the doc named on the row). A row marked
// `since` quotes a server string that ships with that server version; the
// guard requires it present once the mirror's server source carries that
// version and absent before, so the row cannot quote a string the server
// does not send. `when` renders the row only in that sign-in state.

export interface TroubleRow {
  id: string;
  /** What the person sees; {{n}} placeholders are filled from the mirrors. */
  see: string;
  why: string;
  /** The fix as a chat tile's reader (Claude, ChatGPT) reads it. */
  fix: string;
  /**
   * The fix in Claude Code, which carries a key, scoped to it ("In Claude
   * Code, …"). A chat tile's reader never sees it (CJ-08); a Claude Code
   * reader, a reader who has picked no app and the crawler copy see it after
   * `fix` (troubleFix). The table is one list for the whole page, so a row
   * every reader sees needs it wherever its chat edition is wrong in Claude
   * Code.
   */
  keyedFix?: string;
  source: { kind: "server"; pin: string; file: "index.ts" | "oauth.ts"; since?: string } | { kind: "vendor"; doc: string } | { kind: "symptom" };
  when?: SignInState;
}

export const MCP_TROUBLESHOOTING: readonly TroubleRow[] = [
  {
    id: "sign-in-off",
    see: "\"Sign-in through this server is not switched on yet, so this tool needs a key.\"",
    why: "The tool needs your account; sign-in from chat apps is off today.",
    // The chat edition (CJ-08): what a chat seeker needs works already. The
    // key opens the tool in Claude Code today, so that edition rides in
    // keyedFix, and the chat one says whose scoring waits for sign-in.
    fix: "Everything you need to search, read postings in full and apply yourself works with no sign-in. In Claude and ChatGPT, scoring a CV comes with sign-in, which is not on yet; the job board at /jobs scores a CV against a posting free today.",
    keyedFix: "In Claude Code, a free key from /data-api opens it today.",
    source: { kind: "server", pin: "Sign-in through this server is not switched on yet, so this tool needs a key.", file: "index.ts", since: "2026-09-04.7" },
    when: "off",
  },
  {
    id: "connect-card",
    see: "Claude: a **Connect** card appears",
    why: "A tool needs your account.",
    fix: `Click it, sign in to ${MCP_CONNECTOR_NAME}, press **Allow**; Claude retries the call itself.`,
    source: { kind: "vendor", doc: "https://claude.com/docs/connectors/custom/remote-mcp" },
    when: "on",
  },
  {
    id: "claude-unreachable",
    see: "Claude: \"Couldn't reach the MCP server\" or \"Authorization with the MCP server failed\"",
    // A /mcp after the address is not a cause (CJ-10): the server answers
    // with or without it.
    why: "The address was mistyped, or (while sign-in is on) the sign-in could not finish.",
    fix: "Check the address ends in `…/functions/v1/agent-mcp` (a `/mcp` after it works too); press **Test the server** on this page; if the test says sign-in is on and the card still fails, remove the connector and add it again, keeping the settings Claude detects.",
    source: { kind: "vendor", doc: "https://claude.com/docs/connectors/building/troubleshooting" },
  },
  {
    id: "claude-code-needs-auth",
    see: "Claude Code: `/mcp` shows `! Needs authentication`",
    why: "A tool that needs your account was called with no key, and the server asked for sign-in.",
    fix: `Type \`/mcp\` and follow the browser steps (2.1.186 or newer: \`claude mcp login ${MCP_SERVER_KEY}\`), or add a free key with \`--header\`.`,
    source: { kind: "vendor", doc: "https://code.claude.com/docs/en/mcp" },
    when: "on",
  },
  {
    id: "allowance-spent",
    see: "\"The unkeyed allowance is spent…\"",
    why: "Today's free calls are used up: yours, or — from Claude, whose servers carry every user — the allowance all Claude users share.",
    // Seen from every app: the chat edition names no key (CJ-08), and the
    // free key the server's own refusal offers is Claude Code's edition.
    fix: "It resets at midnight UTC; meanwhile every posting is on the board at /jobs.",
    keyedFix: "In Claude Code, a free key from /data-api lifts the allowance today.",
    source: { kind: "server", pin: "The unkeyed allowance is spent", file: "index.ts" },
  },
  {
    id: "key-not-recognised",
    see: "\"That key is not recognised.\"",
    why: "The key was cut off, or the header lacks `Bearer ` with the space.",
    fix: "The header must read `Authorization: Bearer rb_live_…`. A key is shown once; get a new one if lost (a new key confirmed for the same mailbox retires the least recently used of its three).",
    source: { kind: "server", pin: "That key is not recognised.", file: "index.ts" },
  },
  {
    id: "key-revoked",
    see: "\"This key has been revoked.\"",
    why: "A fourth key confirmed for the same mailbox retired it as the least recently used of three, it went unused for 30 days, or it was a free key issued before keys needed a confirmed email (4 October 2026).",
    fix: "Use your newest key, or get one at /data-api (we email you a link) and update every app that holds the old one.",
    source: { kind: "server", pin: "This key has been revoked.", file: "index.ts" },
  },
  {
    id: "quota-used",
    see: `"Daily quota of ${MCP_FREE_KEY_DAILY_QUOTA.toLocaleString("en-US")} requests used."`,
    why: "The free key's day is spent.",
    fix: "Remove the key from your app and the unkeyed tools answer again, or wait for midnight UTC.",
    source: { kind: "server", pin: "Daily quota of", file: "index.ts" },
  },
  {
    id: "rate",
    see: "\"Over … requests/minute.\"",
    why: "Too many calls in one minute.",
    fix: "Wait one minute.",
    source: { kind: "server", pin: "requests/minute.", file: "index.ts" },
  },
  {
    id: "fit-free-spent",
    see: "\"fit_resume's free daily allowance is used…\"",
    why: `A confirmed free key scores a CV ${MCP_FIT_FREE_PER_DAY} times a day (${MCP_FIT_FULL_PER_DAY.toLocaleString("en-US")} on an account with a paid plan).`,
    fix: "It resets at midnight UTC. The search tools keep working on the key, and the job board scores a CV against a posting, free.",
    source: { kind: "server", pin: "fit_resume's free daily allowance is used", file: "index.ts" },
  },
  {
    id: "fit-unconfirmed",
    see: "\"fit_resume needs a key whose email address was confirmed…\"",
    why: "The free scorings are for a key that came through the emailed link, or an account that has proven its mailbox — the same rule as POST /v1/fit.",
    fix: `Get a free key at ${MCP_MINT_PATH}: we email you a link, and the key it issues scores ${MCP_FIT_FREE_PER_DAY} times a day.`,
    source: { kind: "server", pin: "fit_resume needs a key whose email address was confirmed", file: "index.ts" },
  },
  {
    id: "job-id",
    see: "\"That is not a job id from this board.\"",
    why: "You passed a link or a title.",
    fix: "Use the id from a search, e.g. `greenhouse:acme:12345`; the id in a `/jobs?job=<id>` link is the same one.",
    source: { kind: "server", pin: "That is not a job id from this board.", file: "index.ts" },
  },
  {
    id: "browser",
    see: "Browser shows \"This is an MCP server for AI agents, not a web page…\"",
    why: "You opened the address like a web page.",
    fix: "Nothing is wrong. Paste it into your agent; the how-to is this page.",
    source: { kind: "server", pin: "This is an MCP server for AI agents, not a web page", file: "index.ts", since: "2026-09-04.7" },
  },
  {
    id: "zero-tools",
    see: "Another app: server listed, zero tools",
    why: "The wrong transport (SSE instead of Streamable HTTP).",
    fix: "The address ends in `/agent-mcp` (a `/mcp` after it works too) and the transport is Streamable HTTP; the install repo on GitHub has each app's own block.",
    source: { kind: "vendor", doc: "https://code.visualstudio.com/docs/agents/reference/mcp-configuration" },
  },
  {
    id: "chatgpt-auth",
    see: "ChatGPT asks which **Authentication** to use",
    why: "Searching and reading postings need no sign-in.",
    fix: "Choose **No authentication**, then **I understand and want to continue**.",
    source: { kind: "vendor", doc: "https://developers.openai.com/apps-sdk/deploy/connect-chatgpt" },
  },
  {
    id: "401-curl",
    see: "\"Sign in to use this tool\" (HTTP 401) from a script or curl",
    why: "A tool that needs a key was called with none.",
    fix: `Send \`Authorization: Bearer <key>\` (free at ${MCP_MINT_PATH}), or call one of ${anonNames()}.`,
    source: { kind: "server", pin: "Sign in to use this tool", file: "oauth.ts" },
    when: "on",
  },
];

/** Who reads the table: a chat tile's reader, or anyone else (a Claude Code reader, a reader who picked no app, the crawler copy). */
export type TroubleAudience = "chat" | "all";
/** A row's fix for its reader: the chat edition alone for a chat tile's reader, and the keyed edition after it for anyone else. */
export const troubleFix = (r: TroubleRow, audience: TroubleAudience): string =>
  audience === "chat" || !r.keyedFix ? r.fix : `${r.fix} ${r.keyedFix}`;

/** The rows to show for a state: unconditional rows plus the ones for that state (unknown shows the off rows — closed toward the in-band answer). */
export const troubleRowsFor = (state: SignInState) =>
  MCP_TROUBLESHOOTING.filter((r) => !r.when || r.when === (state === "unknown" ? "off" : state));

/**
 * THE ATTACH MENU, MIRRORED: the prompts and resources the server registers
 * beside its tools (agent-mcp 2026-09-04.7), one entry each, for every
 * surface that describes them. Pinned to the Deno registries — name, order,
 * count, title, URI, mime type and gate — by
 * src/test/the-attach-menu-lists-what-the-server-registers.test.ts, the
 * same mirror-constant pattern as MCP_TOOLS above. Never spell either count;
 * read `.length`.
 *
 * A prompt is an entry point a host lists (claude.ai's attach menu, Claude
 * Code's slash list, Cursor's panel — ChatGPT has none): its body on the
 * server is a function of the tool registry and names gates, never prices.
 * Listing and reading a prompt is free for every caller, keyed or not — a
 * prompt is never metered and never starts a pass.
 */
export interface McpPrompt {
  /** The `name` the server registers — what a host lists and calls. */
  name: string;
  /** The display title the server sends. */
  title: string;
  /** One sentence for a human reading the page. */
  body: string;
  /** Listed only to a connection holding a key (the server's `keyed`): its body needs one. */
  keyed?: boolean;
}

export const MCP_PROMPTS: readonly McpPrompt[] = [
  {
    name: "browse_jobs",
    title: "Browse jobs",
    body: "Searches the live board for a role and a place with no key, reads postings, re-checks that a shortlist is still open, and hands any posting to apply_myself.",
  },
  {
    name: "find_roles_for_my_cv",
    title: "Find roles that fit my CV",
    body: "Your AI reads the job titles out of the CV you give it in the chat and searches the live board for them with no key. The CV itself is never sent to the server, and the prompt never invents one.",
  },
  {
    name: "apply_myself",
    title: "Help me apply myself",
    body: "Reads the employer's own application form where its hiring system publishes one, asks you the questions that look like they are about you, drafts open answers about your work from your CV, and stops before Submit. It can take a question about you, even a plainly worded one, for a work question, so read every answer before you send. Nothing is ever submitted for you.",
  },
  {
    name: "apply_to_my_shortlist",
    title: "Apply to my shortlist, one at a time",
    body: "Re-checks which saved jobs are still open, then helps you apply to each open one yourself through apply_myself, one at a time. Nothing is ever submitted for you.",
  },
  {
    name: "what_can_my_key_do",
    title: "What can this key do right now",
    body: "One status call, explained in plain words: tier, calls left and fit scorings left today, and what would change a closed answer — the gate, never a price. Listed only to a connection holding a key.",
    keyed: true,
  },
];

export const MCP_PROMPT_NAMES = MCP_PROMPTS.map((p) => p.name);

/**
 * A resource is a document a host can attach or @-mention (listed resources
 * only — no host documents surfacing templates, so the server declares none).
 * `keyed` mirrors the server's gate: false answers with no credential (the
 * statistics through the unkeyed tier, counted exactly as an unkeyed
 * board_stats call; the guide free), true needs a key or a sign-in. Reading
 * a keyed resource is metered like a tool.
 */
export interface McpResource {
  /** The URI the server registers — what a host reads. */
  uri: string;
  /** The short name the server lists it under. */
  name: string;
  title: string;
  mimeType: string;
  keyed: boolean;
  /** One sentence for a human reading the page. */
  body: string;
}

export const MCP_RESOURCES: readonly McpResource[] = [
  {
    uri: "resumebooster://guide",
    name: "guide",
    title: "How this board answers an agent",
    mimeType: "text/markdown",
    keyed: false,
    body: "The tiers, which tools answer unkeyed, how to verify a shortlist cheaply, and what the closure ledger can and cannot say — built from the tool registry at request time, so it cannot describe a tool the server does not have.",
  },
  {
    uri: "resumebooster://board/stats",
    name: "board-stats",
    title: "Board statistics (live cache)",
    mimeType: "application/json",
    keyed: false,
    body: "The same payload as board_stats: servable and tracked totals, open company boards, the category set, the freshness stamp.",
  },
  {
    uri: "resumebooster://me/key",
    name: "my-key",
    title: "This key's limits and powers",
    mimeType: "application/json",
    keyed: true,
    body: "The same payload as key_status: tier, calls left, and which tools would answer.",
  },
];

export const MCP_RESOURCE_URIS = MCP_RESOURCES.map((r) => r.uri);

/**
 * Every job card on search_jobs and get_jobs also carries a resource link
 * under this prefix plus the job id — a URI resources/read resolves to the
 * posting (unkeyed, through the fetch alias's allowance; keyed, metered).
 * No copy may claim a host renders the link: host rendering is undocumented.
 */
export const MCP_JOB_RESOURCE_PREFIX = "resumebooster://job/";
