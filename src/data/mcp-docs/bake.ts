/**
 * THE SERVED HTML OF /docs AND /docs/mcp (feat/1227-mcp-docs).
 *
 * scripts/prerender-seo.mjs writes these two pages from here, so a crawler
 * that runs no JavaScript reads the same sections, tool reference, errors and
 * figures the React pages render, from the same data and the English shard.
 * Each function returns what the bake's write() takes: path, title,
 * description, JSON-LD and the body HTML. `esc` is the bake's own escaper,
 * handed in; `mcpUrl` is the server address it already computes.
 */
import en from "@/i18n/shards/mcp-docs/en.json";
import { MCP_PAGE_HOSTS, MCP_EXAMPLE_QUESTION, stepSegments } from "@/config/mcp-tools";
import { MCP_PRIVACY_ROWS } from "@/config/mcp-privacy";
import { MCP_PROTOCOL_VERSIONS } from "../../../supabase/functions/agent-mcp/protocol";
import { MCP_DOCS_ERRORS, MCP_DOCS_ERROR_GROUPS, MCP_DOCS_EXAMPLES, MCP_DOCS_FN_BUILD, MCP_DOCS_KEYLESS_TOOLS, MCP_DOCS_LIMITS, MCP_DOCS_PROMPTS, MCP_DOCS_RESOURCES, MCP_DOCS_TOOLS, MCP_DOCS_VERSIONS, exampleRequest, schemaRows, type DocsError } from "./index";
import { DOCS_HEAD, DOCS_HUB_CRUMBS, DOCS_MCP_CRUMBS, docsJsonLd } from "./seo";
import { DOCS_HUB_CARDS } from "../../pages/docs/hub-cards";
import { MCP_DOCS_SECTIONS } from "../../pages/docs/sections";

type Esc = (s: string) => string;
const M = en.mcpDocs;
const nf = (x: number) => x.toLocaleString("en-US");

/** i18next's {{name}} interpolation, for the English strings. */
export function fill(s: string, vals: Record<string, string | number> = {}): string {
  return s.replace(/\{\{(\w+)\}\}/g, (_m, k: string) => {
    if (!(k in vals)) throw new Error(`[mcp-docs bake] no value for {{${k}}} in "${s.slice(0, 60)}"`);
    return String(vals[k]);
  });
}

const marked = (esc: Esc, text: string) =>
  stepSegments(text).map((p) => (p.kind === "strong" ? `<strong>${esc(p.value)}</strong>` : p.kind === "code" ? `<code>${esc(p.value)}</code>` : esc(p.value))).join("");

const crumbsNav = (esc: Esc, items: ReadonlyArray<{ name: string; path: string }>) =>
  `<nav aria-label="Breadcrumb" class="text-sm text-muted-foreground mb-6"><ol class="flex flex-wrap gap-1">${items
    .map((it, i) => (i < items.length - 1 ? `<li><a href="${it.path}">${esc(it.name)}</a> ›</li>` : `<li aria-current="page">${esc(it.name)}</li>`))
    .join("")}</ol></nav>`;

export function docsHubBakePage(esc: Esc) {
  const cards = DOCS_HUB_CARDS.map((c) => {
    const title = M.hub[`${c.id}Title` as keyof typeof M.hub];
    const body = M.hub[`${c.id}Body` as keyof typeof M.hub];
    return `<li class="p-6 rounded-2xl border mb-4"><h2 class="text-lg font-semibold mb-2"><a href="${c.path}">${esc(title)}</a></h2><p class="text-sm text-muted-foreground">${esc(body)}</p></li>`;
  }).join("");
  return {
    path: DOCS_HEAD.hub.path,
    title: DOCS_HEAD.hub.title,
    description: DOCS_HEAD.hub.description,
    jsonLd: docsJsonLd("hub"),
    content: `
      ${crumbsNav(esc, DOCS_HUB_CRUMBS)}
      <h1 class="text-3xl font-bold mb-3">${esc(M.hub.h1)}</h1>
      <p class="text-muted-foreground mb-8">${esc(M.hub.lead)}</p>
      <ul>${cards}</ul>`,
  };
}

const errStatus = (e: DocsError) => {
  const code = typeof e.rpcCode === "number" ? e.rpcCode : e.batch?.[0]?.rpcCode;
  return `HTTP ${e.status}${typeof code === "number" ? ` · JSON-RPC ${code}` : e.isError ? " · isError: true" : ""}`;
};
const errText = (e: DocsError) => e.message || e.batch?.[0]?.message || e.text || "";

export function docsMcpBakePage(esc: Esc, mcpUrl: string) {
  const L = MCP_DOCS_LIMITS;
  const nav = (s: string) => M.nav[(s === "quick-start" ? "quickStart" : s) as keyof typeof M.nav];
  const toc = `<nav aria-label="${esc(M.nav.onThisPage)}" class="text-sm mb-8"><p class="font-semibold">${esc(M.nav.onThisPage)}</p><ul>${MCP_DOCS_SECTIONS.map((s) => `<li><a href="#${s}">${esc(nav(s))}</a></li>`).join("")}</ul></nav>`;
  const section = (id: string, title: string, body: string) => `<section id="${id}" class="py-8 border-t"><h2 class="text-2xl font-bold mb-4">${esc(title)}</h2>${body}</section>`;
  const p = (s: string) => `<p class="text-sm text-muted-foreground mb-3">${esc(s)}</p>`;
  const ctx = { url: mcpUrl };

  const hosts = MCP_PAGE_HOSTS.map((h) => `
    <section id="start-${h.id}" class="p-5 rounded-2xl border mb-4"><h3 class="text-lg font-semibold mb-2">${esc(h.name)}</h3>
      <ol class="list-decimal pl-5 text-sm">${h.steps(ctx).map((s) => `<li>${marked(esc, s.text)}${s.copy !== undefined ? `<pre><code>${esc(s.copy)}</code></pre>` : ""}</li>`).join("")}</ol>
      <p class="text-sm"><strong>${esc(M.quick.verify)}</strong> ${marked(esc, h.verify)}</p>
      <p class="text-xs"><a href="/agents#${h.id}">${esc(M.quick.moreSteps)}</a></p>
    </section>`).join("");

  const limitRows: Array<[string, number, number | null]> = [
    [M.access.fromClaude, L.claude, L.claudePerMinute],
    [M.access.fromChatgpt, L.chatgpt, L.chatgptPerMinute],
    [M.access.fromChatgptPerson, L.chatgptPerPerson, null],
    [M.access.fromChatgptNobody, L.chatgptNoSubject, null],
    [M.access.fromOther, L.other, L.otherPerMinute],
    [M.access.fromOtherConnection, L.otherPerConnection, null],
  ];
  const limits = `<table class="text-sm"><thead><tr><th>${esc(M.access.rowWho)}</th><th>${esc(M.access.rowDay)}</th><th>${esc(M.access.rowMinute)}</th></tr></thead><tbody>${limitRows
    .map(([w, d, m]) => `<tr><td>${esc(w)}</td><td>${nf(d)}</td><td>${m === null ? "—" : nf(m)}</td></tr>`).join("")}</tbody></table>`;

  const tools = MCP_DOCS_TOOLS.map((t) => {
    const rows = schemaRows(t.inputSchema);
    const ex = MCP_DOCS_EXAMPLES[t.name];
    return `
    <article id="tool-${t.name}" class="p-5 rounded-2xl border mb-4">
      <h3 class="text-lg font-semibold"><code>${esc(t.name)}</code>${t.title ? ` — ${esc(t.title)}` : ""}</h3>
      <p class="text-xs">${esc(t.keyless ? M.tools.keyless : M.tools.needsKey)}${t.listedOn.chatgpt ? "" : ` · ${esc(M.tools.notOnChatgpt)}`}</p>
      <p class="text-sm text-muted-foreground">${esc(t.description)}</p>
      <h4 class="font-medium text-sm">${esc(M.tools.inputs)}</h4>
      ${rows.length ? `<table class="text-sm"><thead><tr><th>${esc(M.tools.colName)}</th><th>${esc(M.tools.colType)}</th><th>${esc(M.tools.colRequired)}</th><th>${esc(M.tools.colDescription)}</th></tr></thead><tbody>${rows
        .map((r) => `<tr><td><code>${esc(r.name)}</code></td><td>${esc(r.type)}</td><td>${r.required ? M.tools.yes : M.tools.no}</td><td>${esc(r.description)}</td></tr>`).join("")}</tbody></table>` : `<p class="text-sm">${esc(M.tools.noInputs)}</p>`}
      ${ex ? `<h4 class="font-medium text-sm">${esc(M.tools.exampleCall)}</h4><pre><code>${esc(exampleRequest(t.name, ex.arguments))}</code></pre>` : ""}
    </article>`;
  }).join("");

  const byId = new Map(MCP_DOCS_ERRORS.map((e) => [e.id, e]));
  const errors = MCP_DOCS_ERROR_GROUPS.map((g) => `
    <h3 class="text-lg font-semibold">${esc(M.errors[g.group])}</h3>
    <table class="text-sm"><thead><tr><th>${esc(M.errors.colWhen)}</th><th>${esc(M.errors.colAnswer)}</th><th>${esc(M.errors.colFix)}</th></tr></thead><tbody>${g.ids
      .map((id) => {
        const e = byId.get(id);
        if (!e) return "";
        const fix = e.fix ?? (M.errors.fix as Record<string, string>)[id] ?? "";
        return `<tr id="error-${id}"><td>${esc((M.errors.case as Record<string, string>)[id])}</td><td><code>${esc(errStatus(e))}</code> ${esc(errText(e))}</td><td>${esc(fix)}</td></tr>`;
      }).join("")}</tbody></table>`).join("");

  const example = (id: string, h: string, ask: string, steps: string[]) =>
    `<article id="${id}" class="mb-4"><h3 class="text-lg font-semibold">${esc(h)}</h3><p class="text-sm"><strong>${esc(M.examples.ask)}:</strong> ${esc(ask)}</p><ol class="list-decimal pl-5 text-sm">${steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol></article>`;
  const E = M.examples;

  const content = `
      ${crumbsNav(esc, DOCS_MCP_CRUMBS)}
      <h1 class="text-3xl font-bold mb-3">${esc(M.overview.h1)}</h1>
      ${toc}
      <section id="overview">
        <p class="text-muted-foreground mb-4">${esc(M.overview.lead)}</p>
        <p class="text-sm font-medium">${esc(M.overview.addressLabel)}</p>
        <p class="text-sm"><code>${esc(mcpUrl)}</code></p>
        ${p(M.overview.addressNote)}
        <h2 class="font-semibold">${esc(M.overview.doesH)}</h2>
        <ul class="list-disc pl-5 text-sm">${[M.overview.does1, fill(M.overview.does2, { max: L.getJobsMax }), M.overview.does3, M.overview.does4, M.overview.does5, fill(M.overview.does6, { free: L.fitFree })].map((s) => `<li>${esc(s)}</li>`).join("")}</ul>
        <h2 class="font-semibold">${esc(M.overview.doesNotH)}</h2>
        <ul class="list-disc pl-5 text-sm">${[M.overview.doesNot1, M.overview.doesNot2, M.overview.doesNot3, M.overview.doesNot4].map((s) => `<li>${esc(s)}</li>`).join("")}</ul>
        ${p(fill(M.overview.countLine, { tools: MCP_DOCS_TOOLS.length, build: MCP_DOCS_FN_BUILD, keyless: MCP_DOCS_KEYLESS_TOOLS.length }))}
      </section>
      ${section("quick-start", M.quick.h, `${p(M.quick.lead)}${hosts}<p class="text-sm">${esc(M.quick.firstAsk)} <code>${esc(MCP_EXAMPLE_QUESTION)}</code></p>`)}
      ${section("access", M.access.h, `
        ${p(M.access.lead)}
        <h3 class="text-lg font-semibold">${esc(M.access.keylessH)}</h3>
        ${p(fill(M.access.keylessBody, { keyless: MCP_DOCS_KEYLESS_TOOLS.length, overall: nf(L.overall) }))}
        ${limits}
        ${p(fill(M.access.formsBody, { forms: nf(L.forms) }))}
        ${p(fill(M.access.pageBody, { rows: nf(L.rows), offset: nf(L.offset), ids: nf(L.ids) }))}
        <h3 class="text-lg font-semibold">${esc(M.access.keyH)}</h3>
        ${p(fill(M.access.keyBody, { quota: nf(L.quota), rate: nf(L.rate), keyedRows: nf(L.keyedRows), keyedOffset: nf(L.keyedOffset), keyedIds: nf(L.keyedIds) }))}
        ${p(M.access.keyHow)}
        <p class="text-sm"><a href="/data-api">${esc(M.access.getKey)}</a></p>
        <h3 class="text-lg font-semibold">${esc(M.access.signInH)}</h3>${p(M.access.signInBody)}
        <h3 class="text-lg font-semibold">${esc(M.access.fitH)}</h3>${p(fill(M.access.fitBody, { free: nf(L.fitFree), full: nf(L.fitFull) }))}
        <h3 class="text-lg font-semibold">${esc(M.access.limitH)}</h3>${p(M.access.limitBody)}`)}
      ${section("tools", M.tools.h, `${p(fill(M.tools.lead, { build: MCP_DOCS_FN_BUILD }))}${tools}
        <h3 id="prompts" class="text-lg font-semibold">${esc(M.tools.promptsH)}</h3>${p(M.tools.promptsBody)}
        <ul class="text-sm">${MCP_DOCS_PROMPTS.map((x) => `<li><code>${esc(x.name)}</code> — ${esc(x.description)}</li>`).join("")}</ul>
        <h3 id="resources" class="text-lg font-semibold">${esc(M.tools.resourcesH)}</h3>${p(M.tools.resourcesBody)}
        <ul class="text-sm">${MCP_DOCS_RESOURCES.map((x) => `<li><code>${esc(x.uri)}</code> — ${esc(x.description)}</li>`).join("")}</ul>`)}
      ${section("errors", M.errors.h, `${p(M.errors.lead)}${errors}`)}
      ${section("examples", E.h, `${p(E.lead)}
        ${example("example-remote-ml", E.remoteMlH, E.remoteMlAsk, [E.remoteMlStep1, E.remoteMlStep2])}
        ${example("example-fit", E.fitH, E.fitAsk, [E.fitStep1, E.fitStep2, E.fitStep3])}
        ${example("example-track", E.trackH, E.trackAsk, [E.trackStep1, E.trackStep2, E.trackStep3, E.trackStep4])}`)}
      ${section("privacy", M.privacy.h, `${p(M.privacy.lead)}
        <table class="text-sm"><thead><tr><th>${esc(M.privacy.colWhat)}</th><th>${esc(M.privacy.colKept)}</th></tr></thead><tbody>${MCP_PRIVACY_ROWS.map((r) => `<tr><td>${esc(r.what)}</td><td>${esc(r.kept)}</td></tr>`).join("")}</tbody></table>
        <p class="text-sm"><a href="/privacy">${esc(M.privacy.link)}</a></p>`)}
      ${section("versions", M.versions.h, `${p(fill(M.versions.current, { build: MCP_DOCS_FN_BUILD }))}${p(fill(M.versions.protocol, { versions: MCP_PROTOCOL_VERSIONS.join(", "), latest: MCP_PROTOCOL_VERSIONS[0] }))}
        <table class="text-sm"><thead><tr><th>${esc(M.versions.colBuild)}</th><th>${esc(M.versions.colDate)}</th></tr></thead><tbody>${MCP_DOCS_VERSIONS.slice(0, 12).map((v) => `<tr><td><code>${esc(v.build)}</code></td><td>${esc(v.date)}</td></tr>`).join("")}</tbody></table>`)}`;
  return { path: DOCS_HEAD.mcp.path, title: DOCS_HEAD.mcp.title, description: DOCS_HEAD.mcp.description, jsonLd: docsJsonLd("mcp"), content };
}
