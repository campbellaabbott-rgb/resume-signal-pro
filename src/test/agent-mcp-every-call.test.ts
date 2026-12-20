// @vitest-environment node
/**
 * EVERY REASONABLE CALL GETS A USEFUL ANSWER (lane mcp/1219-every-call;
 * agent-mcp.2026-12-19.1, job-board .109).
 *
 * The owner's 30-day connector stats: get_job 184 of 189 calls refused as
 * invalid arguments, get_jobs 166 of 535, fetch 32 of 46, check_jobs_open 23
 * of 51, employer_growth 22 of 39, employer_hiring_record 23 of 36, search 24
 * of 76, apply_myself 28 of 82, and 60 calls naming a tool this server does not
 * have. Measured live 2026-12-19 on agent-mcp.2026-12-12.1: get_job refused the
 * applyUrl a search card carries (recruiting.paylocity.com/.../Details/4691542),
 * the bare requisition number and the id without its vendor as "That is not a
 * job id from this board", and every name but id/jobId/url/link for the job
 * ("get_job needs an id"). Each shape below failed before this lane and is read
 * now; a ref no posting answers to is an answer with its next step, never an
 * argument refusal; a refusal carries a fix with a concrete example.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { jobRefText, readJobRef } from "../../supabase/functions/agent-mcp/job-link";
import { employerEntryOf, readToolArgs, splitIds } from "../../supabase/functions/agent-mcp/tool-args";
import { toolNameOf, unknownToolMessage } from "../../supabase/functions/agent-mcp/tool-names";
import { JOB_SOURCES } from "../../supabase/functions/job-board/sources";
import { keysOfUrl, pickResolved, planResolve, vendorOfHost } from "../../supabase/functions/job-board/id-resolve";
import { bootKeylessMcp, type KeylessMcp } from "./helpers/keyless-mcp";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

const ID = "paylocity:99e4c963-d3dd-4512-b3c9-829f9812e6bd:4691542";
const APPLY = "https://recruiting.paylocity.com/recruiting/jobs/Details/4691542";
const GH = "greenhouse:acme:12345";

// ── job-board: the plan names the posting for every hiring system ──────────

/**
 * Each pair is a live card's id and the applyUrl the same card carried
 * (search_jobs with vendor set, agent-mcp.2026-12-12.1, 2026-12-19).
 */
const LIVE_PAIRS: Array<[string, string]> = [
  ["paylocity:78a005f4-9088-4c04-a8b4-0a99dd0166e1:4746388", "https://recruiting.paylocity.com/recruiting/jobs/Details/4746388"],
  ["workday:dentsuaegis~wd3~DAN_GLOBAL:R1135308-1", "https://dentsuaegis.wd3.myworkdayjobs.com/en-US/DAN_GLOBAL/job/Bangalore/Manager_R1135308-1"],
  ["workday:cw~wd1~External:R-AOP-0308", "https://cw.wd1.myworkdayjobs.com/en-US/External/job/Tokyo-Japan/Manager_R-AOP-0308"],
  ["icims:apply.dwfgroup.com:4956", "https://indiacareers-dwfgroup.icims.com/jobs/4956/job"],
  ["icims:jobs.wakemed.org:36020", "https://careers-wakemed.icims.com/jobs/36020/job"],
  ["ukg:recruiting2~INF1006FBSO~b5bdcddd-918a-4a7b-8a4b-cfa390976a24:02c87bb4-6313-4f5d-a332-afad8032a9d2", "https://recruiting2.ultipro.com/INF1006FBSO/JobBoard/b5bdcddd-918a-4a7b-8a4b-cfa390976a24/OpportunityDetail?opportunityId=02c87bb4-6313-4f5d-a332-afad8032a9d2"],
  ["teamtailor:knightecgroup:8788406", "https://career.knightecgroup.com/jobs/8788406-manager"],
  ["teamtailor:ekco:8845013", "https://careers.ek.co/jobs/8845013-manager-projects"],
  ["bamboohr:crowemackay:236", "https://crowemackay.bamboohr.com/careers/236"],
  ["personio:dm-financial:2910104", "https://dm-financial.jobs.personio.de/job/2910104"],
  ["breezy:lexlegis:8c74db48559e-manager-presales", "https://lexlegis.breezy.hr/p/8c74db48559e-manager-presales"],
  ["oracle:eibd~em2~CX_1:63143", "https://eibd.fa.em2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1/job/63143"],
  ["rippling:nwsl:1dc0d5d7-bfbd-470d-a86f-50add9782522", "https://ats.rippling.com/nwsl/jobs/1dc0d5d7-bfbd-470d-a86f-50add9782522"],
  ["jazzhr:academyofmotionpictureartsandsciences:SN885SsVmg", "https://academyofmotionpictureartsandsciences.applytojob.com/apply/SN885SsVmg/Manager-Safety-And-Security"],
  ["greenhouse:hellofresh:8486630", "https://careers.hellofresh.com/global/en/job/8486630?gh_jid=8486630"],
];
/** Links whose key the link does not carry: read by apply_url under the board the link names. */
const APPLY_URL_PAIRS: Array<[string, string]> = [
  ["a6473ed1-cdd4-45f8-bc74-747398481523", "https://workforcenow.adp.com/mascsr/default/mdf/recruitment/recruitment.html?cid=a6473ed1-cdd4-45f8-bc74-747398481523&ccId=19000101_000001&lang=en_US&jobId=575485"],
  ["warande", "https://warande.recruitee.com/o/manager-bovenwegen-1"],
  ["photonic", "https://careers.photonic.com/en/postings/c3fbe143-4503-48a8-b646-b8312bcdb09f"],
];

describe("job-board resolve: a link names its posting by whole ids or by apply_url under named boards", () => {
  it.each(LIVE_PAIRS)("%s is a whole id the plan for its applyUrl looks up", (id, url) => {
    const p = planResolve(url, JOB_SOURCES);
    expect([...p.ids, ...p.wideIds]).toContain(id);
    expect(p.ids.length + p.wideIds.length).toBeLessThanOrEqual(7_000);
    expect(p.tokens.length).toBeLessThanOrEqual(20);
  });
  it.each(APPLY_URL_PAIRS)("a link that carries no key is read by apply_url under %s", (token, url) => {
    const p = planResolve(url, JOB_SOURCES);
    expect(p.tokens).toContain(token);
    expect(p.urls).toContain(url);
  });
  it("a link on a board's own host is tried only under that board, never every board of its system", () => {
    const p = planResolve("https://crowemackay.bamboohr.com/careers/236", JOB_SOURCES);
    expect(p.ids).toEqual(["bamboohr:crowemackay:236"]);
    expect(p.wideIds).toEqual([]);
  });
  it("<token>:<key> and <vendor>:<key> name the id; a bare key and words name nothing to look up", () => {
    expect(planResolve("99e4c963-d3dd-4512-b3c9-829f9812e6bd:4691542", JOB_SOURCES).ids).toEqual([ID]);
    expect(planResolve("paylocity:4691542", JOB_SOURCES).ids).toContain(ID);
    expect(planResolve("4691542", JOB_SOURCES)).toEqual({ ids: [], wideIds: [], tokens: [], urls: [] });
    expect(planResolve("software engineer", JOB_SOURCES).ids).toEqual([]);
  });
  it("keys hold a digit and come lead-number and Workday tail first", () => {
    expect(keysOfUrl(new URL("https://x.teamtailor.com/jobs/8788406-manager"))[0]).toBe("8788406");
    expect(keysOfUrl(new URL("https://a.wd1.myworkdayjobs.com/en-US/S/job/X/Manager_R-1"))[0]).toBe("R-1");
    expect(keysOfUrl(new URL("https://a.wd1.myworkdayjobs.com/en-US/S/job/X/Manager_R-1"))).not.toContain("en-US");
    expect(vendorOfHost("recruiting.paylocity.com")).toBe("paylocity");
    expect(vendorOfHost("careers.acme.com")).toBeNull();
  });
  it("two postings under one requisition number: the one whose apply_url is the link, else none with the candidates", () => {
    const url = "https://careers-wakemed.icims.com/jobs/36020/job";
    const plan = planResolve(url, JOB_SOURCES);
    const rows = [{ id: "icims:other.example.com:36020", apply_url: "https://careers-other.icims.com/jobs/36020/job" }, { id: "icims:jobs.wakemed.org:36020", apply_url: url }];
    expect(pickResolved(url, plan, rows)).toEqual({ id: "icims:jobs.wakemed.org:36020" });
    const two = pickResolved("https://careers-x.icims.com/jobs/36020/job", plan, rows);
    expect(two.id).toBeNull();
    expect(two.candidates).toHaveLength(2);
    expect(pickResolved(url, plan, [])).toEqual({ id: null });
  });
});

// ── agent-mcp, pure: the job, the arguments, the tool name ─────────────────

describe("agent-mcp reads the job however it is sent", () => {
  it.each([
    [{ id: ID, title: "Nurse" }, ID],
    [{ applyUrl: APPLY }, APPLY],
    [[ID], ID],
    [4691542, "4691542"],
    [{ job: ID }, ""],
    [[ID, GH], ""],
  ])("%j is %j", (sent, text) => expect(jobRefText(sent)).toBe(text));
  it.each([
    [ID, "id"],
    [APPLY, "lookup"],
    ["4691542", "lookup"],
    ["99e4c963-d3dd-4512-b3c9-829f9812e6bd:4691542", "lookup"],
    ["careers.acme.com/jobs/1", "lookup"],
    ["software engineer in Dublin", "words"],
    ["", "empty"],
  ])("%j is a %s", (sent, kind) => expect(readJobRef(sent).kind).toBe(kind));
  it("a list of whole cards is the jobs they name", () => {
    expect(splitIds([{ id: ID }, { applyUrl: APPLY }], () => true)).toEqual([ID, APPLY]);
  });
});

describe("agent-mcp reads the names and shapes AIs send", () => {
  const getJob = { tool: "get_job", accepted: { id: { type: "string" } }, strict: false, pages: false, primaryArg: "id" };
  const getJobs = { tool: "get_jobs", accepted: { ids: { type: "array" } }, strict: false, pages: false, primaryArg: "ids" };
  it.each(["applyUrl", "apply_url", "job_url", "posting_id", "postingId", "job", "siteUrl", "uri", "href", "reference"])("get_job reads %s as id", (name) => {
    const r = readToolArgs(getJob, { [name]: ID });
    expect(r.ok && r.args.id).toBe(ID);
  });
  it.each(["jobs", "postings", "postingIds", "applyUrls", "job_ids", "urls", "id", "applyUrl"])("get_jobs reads %s as ids", (name) => {
    const r = readToolArgs(getJobs, { [name]: [ID] });
    expect(r.ok && r.args.ids).toBeTruthy();
  });
  it("arguments sent as a bare value are the tool's one argument, said in argumentsRead", () => {
    const r = readToolArgs(getJob, ID);
    expect(r.ok && r.args).toEqual({ id: ID });
    expect(r.ok && r.notes.argumentsRead).toEqual({ "(arguments)": "id" });
    const list = readToolArgs(getJobs, [ID, GH]);
    expect(list.ok && list.args).toEqual({ ids: [ID, GH] });
    expect(readToolArgs({ ...getJob, primaryArg: undefined }, ID).ok).toBe(false);
    // A list is the arguments only where the one argument is a list: to get_job or search it stays an argument error.
    expect(readToolArgs(getJob, [ID]).ok).toBe(false);
  });
  it("a card's id and its link sent together keep the id and say the link was not applied", () => {
    const r = readToolArgs(getJob, { url: APPLY, id: ID });
    expect(r.ok && r.args.id).toBe(ID);
    expect(r.ok && r.notes.notApplied?.[0]).toMatch(/"url" was not applied/);
  });
  it("the employer tools read every name for the employer, and a job id or link as its employer", () => {
    const spec = { tool: "employer_growth", accepted: { companyTokens: { type: "array" } }, strict: false, pages: false, employerArg: "companyTokens", primaryArg: "companyTokens" };
    for (const name of ["token", "query", "organization", "employer_name", "domain", "id", "company_name"]) {
      const r = readToolArgs(spec, { [name]: "Acme" });
      expect(r.ok && r.args.companyTokens).toBe("Acme");
    }
    expect(employerEntryOf(GH)).toBe("acme");
    expect(employerEntryOf("https://jobs.lever.co/acme/2f0c6c4e-9a8b-4c1d-8e2f-0a1b2c3d4e5f")).toBe("acme");
    expect(employerEntryOf("acme.com")).toBe("acme");
    expect(employerEntryOf("https://careers.acme.co.uk/jobs")).toBe("acme");
    expect(employerEntryOf("https://boards.greenhouse.io/acme")).toBe("acme");
    expect(employerEntryOf({ name: "Acme" })).toBe("Acme");
    expect(employerEntryOf("Stripe")).toBe("Stripe");
  });
});

describe("a tool name is read as the tool it means", () => {
  const tools = ["search_jobs", "get_job", "get_jobs", "check_jobs_open", "employer_growth", "employer_hiring_record", "board_stats", "search", "fetch", "apply_myself"];
  it.each([
    ["get_job_details", "get_job", "alias"], ["job_details", "get_job", "alias"], ["get_posting", "get_job", "alias"],
    ["search_job", "search_jobs", "alias"], ["find_jobs", "search_jobs", "alias"], ["list_jobs", "search_jobs", "alias"],
    ["jobs_search", "search_jobs", "alias"], ["is_job_open", "check_jobs_open", "alias"], ["company_growth", "employer_growth", "alias"],
    ["searchJobs", "search_jobs", "spelling"], ["Get-Job", "get_job", "spelling"],
    ["mcp__resumebooster__search_jobs", "search_jobs", "namespace"], ["resumebooster.get_job", "get_job", "namespace"],
  ])("%s is %s (%s)", (sent, name, how) => expect(toolNameOf(sent, tools)).toEqual({ name, how }));
  it("a real name, a retired name and a name meaning nothing are not read as another", () => {
    expect(toolNameOf("search_jobs", tools)).toBeNull();
    expect(toolNameOf("request_application", tools, ["request_application"])).toBeNull();
    expect(toolNameOf("make_coffee", tools)).toBeNull();
    expect(toolNameOf("fit_resume", tools)).toBeNull();
  });
  it("a name meaning nothing is answered with the tools there are, the nearest and a call that works", () => {
    const msg = unknownToolMessage("serch_jobz", tools);
    expect(msg).toContain(tools.join(", "));
    expect(msg).toContain("Did you mean search_jobs?");
    expect(msg).toContain(`{"name": "search_jobs", "arguments": {"query": "nurse"}}`);
  });
});

// ── the shipped handler, keyless, job-board faked ──────────────────────────

let m: KeylessMcp;
beforeAll(async () => {
  m = await bootKeylessMcp();
  m.board = (body) => {
    if (body.action === "detail") {
      if (body.id === ID || body.id === GH) return new Response(JSON.stringify({ job: { id: body.id, title: "Nurse", company: "Acme", applyUrl: APPLY }, description: "text" }), { status: 200 });
      return new Response(JSON.stringify({ error: "Posting not found (it may have closed)" }), { status: 404 });
    }
    if (body.action === "exists") {
      const ids = body.ids as string[];
      return new Response(JSON.stringify({ open: Object.fromEntries(ids.map((i) => [i, i === ID || i === GH])), rowTest: "served", unknown: [] }), { status: 200 });
    }
    if (body.action === "resolve") {
      const refs = body.refs as string[];
      return new Response(JSON.stringify({ resolved: Object.fromEntries(refs.map((r) => [r, { id: r === APPLY || r.endsWith(":4691542") ? ID : null }])) }), { status: 200 });
    }
    return new Response(JSON.stringify({ jobs: [{ id: GH, title: "Nurse", company: "Acme", companyToken: "acme" }], total: 1, hasMore: false }), { status: 200 });
  };
});

const parsed = (text: string) => JSON.parse(text) as Record<string, unknown>;

describe("each shape that was refused is answered by the shipped handler", () => {
  it.each([
    [{ id: APPLY }], [{ applyUrl: APPLY }], [{ apply_url: APPLY }], [{ job_url: APPLY }], [{ posting_id: ID }], [{ postingId: ID }],
    [{ job: ID }], [{ job: { id: ID, title: "x" } }], [{ id: { id: ID } }], [{ id: "99e4c963-d3dd-4512-b3c9-829f9812e6bd:4691542" }],
    [{ siteUrl: `https://resumebooster.work/jobs?job=${encodeURIComponent(ID)}` }], [ID],
  ])("get_job %j answers the posting", async (args) => {
    const r = await m.call(args as Record<string, unknown>, { name: "get_job" });
    expect(r.isError).toBe(false);
    expect(parsed(r.text).id).toBe(ID);
    expect(parsed(r.text).title).toBe("Nurse");
  });
  it("an applyUrl says the id it was read as", async () => {
    const r = parsed((await m.call({ id: APPLY }, { name: "get_job" })).text);
    expect(r.idRead).toEqual({ sent: APPLY, id: ID });
    expect(m.boardCalls.some((b) => b.action === "resolve" && (b.refs as string[]).includes(APPLY))).toBe(true);
  });
  it.each([[{ id: 4691542 }], [{ id: "4691542" }], [{ id: "https://careers.example.com/jobs/77" }]])("get_job %j that names no posting is a notFound answer with the next step", async (args) => {
    const r = await m.call(args as Record<string, unknown>, { name: "get_job" });
    expect(r.isError).toBe(false);
    const o = parsed(r.text);
    expect(o.notFound).toBe(true);
    expect(String(o.fix)).toMatch(/\{"id": "paylocity:<companyToken>:/);
  });
  it.each([[{ id: APPLY }], [{ url: APPLY }], [{ uri: APPLY }]])("fetch %j answers the posting", async (args) => {
    const r = await m.call(args as Record<string, unknown>, { name: "fetch" });
    expect(r.isError).toBe(false);
    expect(parsed(r.text).id).toBe(ID);
  });
  it.each([
    [{ ids: [{ id: ID }, { id: GH }] }, 2], [{ jobs: [ID] }, 1], [{ ids: [APPLY] }, 1], [{ postings: [{ jobId: ID }] }, 1], [[ID, GH], 2],
  ])("get_jobs %j answers every posting", async (args, n) => {
    const r = await m.call(args as Record<string, unknown>, { name: "get_jobs" });
    expect(r.isError).toBe(false);
    expect(parsed(r.text).returned).toBe(n);
  });
  it("get_jobs says which link each posting was read from", async () => {
    const o = parsed((await m.call({ ids: [APPLY, GH] }, { name: "get_jobs" })).text);
    expect(o.idsRead).toEqual({ [APPLY]: ID });
  });
  it.each([[{ ids: [{ id: ID }] }], [{ jobs: [{ id: ID }] }], [{ urls: [APPLY] }], [{ ids: [APPLY] }]])("check_jobs_open %j checks the posting", async (args) => {
    const r = await m.call(args as Record<string, unknown>, { name: "check_jobs_open" });
    expect(r.isError).toBe(false);
    expect(parsed(r.text).openCount).toBe(1);
  });
  it.each([[{}], ["nurse"], [{ query: ["nurse", "dublin"] }], [{ text: "nurse" }]])("search %j answers results", async (args) => {
    const r = await m.call(args as Record<string, unknown>, { name: "search" });
    expect(r.isError).toBe(false);
    expect(Array.isArray(parsed(r.text).results)).toBe(true);
  });
  it("an empty search says it answered the newest postings", async () => {
    expect(String(parsed((await m.call({}, { name: "search" })).text).queryNote)).toMatch(/newest postings/);
  });
  it("search_jobs sent a bare string searches it", async () => {
    const r = await m.call("nurse" as unknown as Record<string, unknown>, { name: "search_jobs" });
    expect(r.isError).toBe(false);
    expect(m.boardCalls.at(-1)?.q ?? m.boardCalls.at(-1)?.query).toBeDefined();
  });
  it.each([
    [{ token: "acme" }, "acme"], [{ query: "acme" }, "acme"], [{ organization: "acme" }, "acme"], [{ id: GH }, "acme"],
    [{ domain: "acme.com" }, "acme"], [{ companyTokens: [{ name: "acme" }] }, "acme"], [{ employer_name: "acme" }, "acme"],
  ])("employer_growth %j asks for %s", async (args, token) => {
    m.rpcs.length = 0;
    await m.call(args as Record<string, unknown>, { name: "employer_growth" });
    const asked = m.rpcs.find((r) => r.name === "get_company_growth");
    expect(asked?.args.p_tokens).toEqual([token]);
  });
});

describe("a tool name AIs reach for is answered by the tool it means, said first", () => {
  it.each([["find_jobs", "search_jobs"], ["list_jobs", "search_jobs"], ["mcp__resumebooster__search_jobs", "search_jobs"]])("%s answers as %s", async (sent, real) => {
    const r = await m.rpc("tools/call", { name: sent, arguments: { query: "nurse" } }) as { result?: { isError?: boolean; content: Array<{ text: string }>; structuredContent?: Record<string, unknown> } };
    expect(r.result?.isError).not.toBe(true);
    expect(r.result?.content[0].text).toContain(`was read as ${real}`);
    expect(r.result?.structuredContent?.toolNameRead).toEqual({ sent, read: real });
  });
  it("get_job_details with an id answers the posting", async () => {
    const r = await m.rpc("tools/call", { name: "get_job_details", arguments: { job_id: ID } }) as { result?: { content: Array<{ text: string }> } };
    expect(r.result?.content[0].text).toContain("was read as get_job");
    expect(JSON.parse(r.result?.content[1].text ?? "{}").id).toBe(ID);
  });
  it("a name meaning nothing lists the tools there are", async () => {
    const r = await m.rpc("tools/call", { name: "make_coffee", arguments: {} }) as { error?: { message: string } };
    expect(r.error?.message).toMatch(/This server's tools are: .*search_jobs.*get_job/);
  });
});

describe("every refusal left carries a fix with a concrete example", () => {
  it.each([
    ["get_job", {}], ["get_job", { id: "software engineer in Dublin" }], ["get_jobs", { ids: [] }], ["check_jobs_open", {}],
    ["employer_growth", {}], ["employer_hiring_record", {}], ["fetch", {}],
  ])("%s %j", async (name, args) => {
    const r = await m.call(args as Record<string, unknown>, { name });
    expect(r.isError).toBe(true);
    const o = parsed(r.text);
    expect(String(o.fix)).toMatch(/\{"[a-zA-Z]+": /);
  });
});
