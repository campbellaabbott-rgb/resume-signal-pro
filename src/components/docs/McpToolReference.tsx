// The tool reference: one card per tool the server lists, each rendered from
// src/data/mcp-docs/tools.json and examples.json (the server's own answers).
// Nothing about a tool is written here: the name, title, description,
// arguments and answer fields are the server's, in its English.
import { useTranslation } from "react-i18next";
import { MCP_DOCS_EXAMPLES, MCP_DOCS_PROMPTS, MCP_DOCS_RESOURCES, MCP_DOCS_TOOLS, exampleRequest, schemaRows, type DocsTool } from "@/data/mcp-docs";
import { DocsCode } from "./DocsParts";

function Badge({ children, tone = "muted" }: { children: string; tone?: "muted" | "primary" | "warn" }) {
  const cls = tone === "primary" ? "bg-primary/10 text-primary border-primary/20" : tone === "warn" ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30" : "bg-muted text-muted-foreground border-border";
  return <span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-xs font-medium ${cls}`}>{children}</span>;
}

function FieldTable({ rows, caption }: { rows: ReturnType<typeof schemaRows>; caption: string }) {
  const { t } = useTranslation();
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm border-collapse">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="text-left border-b border-border">
            <th scope="col" className="py-2 pr-3 font-medium">{t("mcpDocs.tools.colName", "Name")}</th>
            <th scope="col" className="py-2 pr-3 font-medium">{t("mcpDocs.tools.colType", "Type")}</th>
            <th scope="col" className="py-2 pr-3 font-medium">{t("mcpDocs.tools.colRequired", "Required")}</th>
            <th scope="col" className="py-2 font-medium">{t("mcpDocs.tools.colDescription", "Description")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} className="border-b border-border/60 align-top">
              <td className="py-2 pr-3"><code className="text-xs">{r.name}</code></td>
              <td className="py-2 pr-3 text-muted-foreground"><code className="text-xs">{r.type}</code></td>
              <td className="py-2 pr-3 text-muted-foreground">{r.required ? t("mcpDocs.tools.yes", "yes") : t("mcpDocs.tools.no", "no")}</td>
              <td className="py-2 text-muted-foreground" lang="en">{r.description}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ToolCard({ tool }: { tool: DocsTool }) {
  const { t } = useTranslation();
  const ex = MCP_DOCS_EXAMPLES[tool.name];
  const inputs = schemaRows(tool.inputSchema);
  const outputs = schemaRows(tool.outputSchema);
  const readOnly = tool.annotations?.readOnlyHint !== false;
  return (
    <article id={`tool-${tool.name}`} className="scroll-mt-24 p-5 rounded-2xl bg-card border border-border" data-tool={tool.name}>
      <h3 className="text-lg font-semibold"><code>{tool.name}</code>{tool.title && <span className="text-sm font-normal text-muted-foreground" lang="en"> — {tool.title}</span>}</h3>
      <p className="flex flex-wrap gap-2 my-2">
        {tool.keyless ? <Badge tone="primary">{t("mcpDocs.tools.keyless", "No key needed")}</Badge> : <Badge tone="warn">{t("mcpDocs.tools.needsKey", "Needs a key or a sign-in")}</Badge>}
        {!tool.listedOn.chatgpt && <Badge>{t("mcpDocs.tools.notOnChatgpt", "Not offered in ChatGPT")}</Badge>}
        <Badge>{readOnly ? t("mcpDocs.tools.readOnly", "Read-only") : t("mcpDocs.tools.writes", "Sends an email only after you confirm")}</Badge>
      </p>
      <p className="text-sm text-muted-foreground mb-4" lang="en">{tool.description}</p>
      <h4 className="font-medium text-sm mb-2">{t("mcpDocs.tools.inputs", "Arguments")}</h4>
      {inputs.length ? <FieldTable rows={inputs} caption={`${tool.name}: ${t("mcpDocs.tools.inputs", "Arguments")}`} /> : <p className="text-sm text-muted-foreground">{t("mcpDocs.tools.noInputs", "No arguments.")}</p>}
      {outputs.length > 0 && (
        <details className="mt-4">
          <summary className="text-sm font-medium cursor-pointer">{t("mcpDocs.tools.output", "Answer fields")} ({outputs.length})</summary>
          <ul className="mt-2 flex flex-wrap gap-1.5 text-xs">
            {outputs.map((o) => (
              <li key={o.name} className="px-2 py-0.5 rounded bg-muted"><code>{o.name}</code> <span className="text-muted-foreground">{o.type}{o.required ? ` · ${t("mcpDocs.tools.outputRequired", "always present")}` : ""}</span></li>
            ))}
          </ul>
        </details>
      )}
      {ex && (
        <div className="grid lg:grid-cols-2 gap-4 mt-4">
          <div>
            <h4 className="font-medium text-sm mb-2">{t("mcpDocs.tools.exampleCall", "Example call")}{ex.withKey ? ` (${t("mcpDocs.tools.withKey", "sent with a key")})` : ""}</h4>
            <DocsCode code={exampleRequest(tool.name, ex.arguments)} label={`${tool.name} ${t("mcpDocs.tools.exampleCall", "Example call")}`} lang="json" />
          </div>
          <div>
            <h4 className="font-medium text-sm mb-2">{t("mcpDocs.tools.exampleAnswer", "Example answer")}</h4>
            <DocsCode code={JSON.stringify(ex.answer, null, 2)} label={`${tool.name} ${t("mcpDocs.tools.exampleAnswer", "Example answer")}`} lang="json" />
          </div>
        </div>
      )}
    </article>
  );
}

export function McpToolReference() {
  const { t } = useTranslation();
  return (
    <>
      <ul className="flex flex-wrap gap-2 mb-6 text-sm">
        {MCP_DOCS_TOOLS.map((tool) => (
          <li key={tool.name}><a href={`#tool-${tool.name}`} className="px-2 py-1 rounded-md border border-border hover:bg-muted"><code className="text-xs">{tool.name}</code></a></li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground mb-4">{t("mcpDocs.tools.exampleNote", "Answered by the server's own code on a small example board.")}</p>
      <div className="space-y-5">
        {MCP_DOCS_TOOLS.map((tool) => <ToolCard key={tool.name} tool={tool} />)}
      </div>
      <h3 id="prompts" className="text-lg font-semibold mt-8 mb-2 scroll-mt-24">{t("mcpDocs.tools.promptsH", "Prompts")}</h3>
      <p className="text-sm text-muted-foreground mb-3">{t("mcpDocs.tools.promptsBody", "Ready-made requests your app may list under the server's name.")}</p>
      <ul className="space-y-2 text-sm">
        {MCP_DOCS_PROMPTS.map((p) => (
          <li key={p.name}><code className="text-xs">{p.name}</code> <span className="text-muted-foreground" lang="en">— {p.description}</span></li>
        ))}
      </ul>
      <h3 id="resources" className="text-lg font-semibold mt-8 mb-2 scroll-mt-24">{t("mcpDocs.tools.resourcesH", "Resources")}</h3>
      <p className="text-sm text-muted-foreground mb-3">{t("mcpDocs.tools.resourcesBody", "Documents your AI can read.")}</p>
      <ul className="space-y-2 text-sm">
        {MCP_DOCS_RESOURCES.map((r) => (
          <li key={r.uri}><code className="text-xs">{r.uri}</code> <span className="text-muted-foreground" lang="en">— {r.description}</span></li>
        ))}
      </ul>
    </>
  );
}
