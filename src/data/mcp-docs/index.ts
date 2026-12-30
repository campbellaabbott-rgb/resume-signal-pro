/**
 * THE /docs/mcp DATA, ONE PLACE (feat/1227-mcp-docs).
 *
 * tools.json, examples.json and errors.json are the shipped agent-mcp
 * handler's own answers, written and guarded by
 * src/test/mcp-docs-1227/the-mcp-docs-are-the-servers-own-answers.test.ts;
 * versions.json is git's history of the server's FN_BUILD line
 * (./versions-from-git.mjs). The figures are the server's constants: the
 * keyless allowance from agent-mcp/allowance.ts itself, the rest from the
 * mirrors in src/config that guards pin to the Deno source. Nothing here is
 * typed by hand.
 */
import toolsJson from "./tools.json";
import examplesJson from "./examples.json";
import errorsJson from "./errors.json";
import versionsJson from "./versions.json";
import { ANON_ALLOWANCE } from "../../../supabase/functions/agent-mcp/allowance";
import { MCP_FIT_FREE_PER_DAY, MCP_FIT_FULL_PER_DAY, MCP_FREE_KEY_DAILY_QUOTA, MCP_KEYED_CAPS, MCP_GET_JOBS_MAX } from "@/config/mcp-tools";
import { FREE_KEY_RATE_PER_MIN } from "@/config/free-key-limits";

export interface JsonSchema {
  type?: string | string[];
  description?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  items?: JsonSchema;
  enum?: unknown[];
  minItems?: number;
  maxItems?: number;
  oneOf?: JsonSchema[];
  additionalProperties?: unknown;
}

export interface DocsTool {
  name: string;
  title: string | null;
  description: string;
  descriptionByEdition?: Record<string, string>;
  keyless: boolean;
  listedOn: { claude: boolean; chatgpt: boolean; other: boolean };
  annotations: { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint?: boolean } | null;
  inputSchema: JsonSchema;
  outputSchema: JsonSchema | null;
}

export interface DocsExample { arguments: Record<string, unknown>; withKey: boolean; isError: boolean; answer: unknown }

export interface DocsError {
  id: string;
  request: string;
  status: number;
  rpcCode?: number | null;
  message?: string;
  fix?: string;
  isError?: boolean;
  text?: string;
  data?: unknown;
  docs?: string;
  batch?: Array<{ rpcCode?: number | null; message?: string }>;
}

const T = toolsJson as unknown as {
  fnBuild: string;
  serverInfo: { name: string; version: string; title: string; websiteUrl: string };
  protocol: { latest: string; askedOlder: { asked: string; answered: string }; askedUnknown: { asked: string; answered: string } };
  tools: DocsTool[];
  prompts: Array<{ name: string; title?: string; description: string; arguments?: Array<{ name: string; description: string; required: boolean }> }>;
  keylessPrompts: string[];
  resources: Array<{ uri: string; name: string; title: string; mimeType: string; description: string }>;
  keylessResources: string[];
};

export const MCP_DOCS_FN_BUILD = T.fnBuild;
export const MCP_DOCS_SERVER_INFO = T.serverInfo;
export const MCP_DOCS_PROTOCOL = T.protocol;
export const MCP_DOCS_TOOLS: readonly DocsTool[] = T.tools;
export const MCP_DOCS_KEYLESS_TOOLS = T.tools.filter((t) => t.keyless);
export const MCP_DOCS_PROMPTS = T.prompts;
export const MCP_DOCS_RESOURCES = T.resources;
export const MCP_DOCS_EXAMPLES = examplesJson as unknown as Record<string, DocsExample>;
export const MCP_DOCS_ERRORS = errorsJson as unknown as DocsError[];
export const MCP_DOCS_VERSIONS = (versionsJson as { builds: Array<{ build: string; date: string; commit: string }> }).builds;
/** The day the documented build reached main: the React page's dateModified (the bake uses the sitemap's lastmod). */
export const MCP_DOCS_MODIFIED = MCP_DOCS_VERSIONS.find((v) => v.build === MCP_DOCS_FN_BUILD)?.date ?? MCP_DOCS_VERSIONS[0]?.date ?? null;

/** The error table's groups, in the page's order, by case id. */
export const MCP_DOCS_ERROR_GROUPS: ReadonlyArray<{ group: "groupHttp" | "groupRpc" | "groupTool" | "groupKey" | "groupLimit" | "groupBoard"; ids: readonly string[] }> = [
  { group: "groupHttp", ids: ["opened-in-a-browser", "sse-transport", "listen-stream", "wrong-method", "wrong-content-type", "from-a-web-page"] },
  { group: "groupRpc", ids: ["not-json", "not-a-message", "batch-not-allowed", "batch-too-big", "batch-with-initialize", "modern-revision", "unknown-method"] },
  { group: "groupTool", ids: ["unknown-tool", "retired-tool", "missing-argument", "alert-address", "needs-a-key"] },
  { group: "groupKey", ids: ["key-unknown", "key-revoked", "key-rate-limited", "key-quota", "key-check-unavailable"] },
  { group: "groupLimit", ids: ["keyless-day-spent", "keyless-share-spent", "keyless-minute"] },
  { group: "groupBoard", ids: ["board-unreachable"] },
];

/** The figures the access section prints, each read from the server's constants. */
export const MCP_DOCS_LIMITS = {
  overall: ANON_ALLOWANCE.overallPerDay,
  claude: ANON_ALLOWANCE.shares.claude,
  claudePerMinute: ANON_ALLOWANCE.perMinute.claude,
  chatgpt: ANON_ALLOWANCE.shares.chatgpt,
  chatgptPerMinute: ANON_ALLOWANCE.perMinute.chatgpt,
  chatgptPerPerson: ANON_ALLOWANCE.chatgptPerPerson,
  chatgptNoSubject: ANON_ALLOWANCE.chatgptNoSubject,
  other: ANON_ALLOWANCE.shares.other,
  otherPerMinute: ANON_ALLOWANCE.perMinute.other,
  otherPerConnection: ANON_ALLOWANCE.otherPerConnection,
  overallPerMinute: ANON_ALLOWANCE.perMinute.overall,
  forms: ANON_ALLOWANCE.forms.overall,
  formsClaude: ANON_ALLOWANCE.forms.shares.claude,
  formsChatgpt: ANON_ALLOWANCE.forms.shares.chatgpt,
  formsOther: ANON_ALLOWANCE.forms.shares.other,
  formsPerBucket: ANON_ALLOWANCE.forms.perBucket,
  rows: ANON_ALLOWANCE.searchRows,
  offset: ANON_ALLOWANCE.maxOffset,
  ids: ANON_ALLOWANCE.checkJobsOpenIds,
  keyedOffset: ANON_ALLOWANCE.keyedMaxOffset,
  keyedRows: MCP_KEYED_CAPS.searchRows,
  keyedIds: MCP_KEYED_CAPS.checkJobsOpenIds,
  quota: MCP_FREE_KEY_DAILY_QUOTA,
  rate: FREE_KEY_RATE_PER_MIN,
  fitFree: MCP_FIT_FREE_PER_DAY,
  fitFull: MCP_FIT_FULL_PER_DAY,
  getJobsMax: MCP_GET_JOBS_MAX,
} as const;

/** The fields of a schema's properties as table rows. */
export function schemaRows(s: JsonSchema | null | undefined): Array<{ name: string; type: string; required: boolean; description: string }> {
  if (!s?.properties) return [];
  const req = new Set(s.required ?? []);
  return Object.entries(s.properties).map(([name, p]) => ({
    name,
    type: typeLabel(p),
    required: req.has(name),
    description: p.description ?? "",
  }));
}

/** "string", "array of string", "integer or null", "json | markdown". */
export function typeLabel(p: JsonSchema): string {
  if (p.enum) return p.enum.filter((v) => v !== null).map(String).join(" | ");
  const ts = Array.isArray(p.type) ? p.type : p.type ? [p.type] : ["any"];
  return ts.map((t) => (t === "array" && p.items ? `array of ${typeLabel(p.items)}` : t)).join(" or ");
}

/** One tools/call request body, as an AI sends it. */
export function exampleRequest(name: string, args: Record<string, unknown>): string {
  return JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, null, 2);
}
