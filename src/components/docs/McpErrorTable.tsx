// The error table: each refusal the server makes, as it answered it
// (src/data/mcp-docs/errors.json), with the server's own fix where it gives
// one and the page's otherwise.
import { useTranslation } from "react-i18next";
import { MCP_DOCS_ERRORS, MCP_DOCS_ERROR_GROUPS, type DocsError } from "@/data/mcp-docs";

/** The status line of an answer: HTTP status, then the JSON-RPC code or isError. */
export function errorStatus(e: DocsError): string {
  const code = typeof e.rpcCode === "number" ? `JSON-RPC ${e.rpcCode}` : e.batch?.[0] && typeof e.batch[0].rpcCode === "number" ? `JSON-RPC ${e.batch[0].rpcCode} (in the batch)` : e.isError ? "isError: true" : "";
  return [`HTTP ${e.status}`, code].filter(Boolean).join(" · ");
}
/** The server's words, whichever field carried them. */
export const errorMessage = (e: DocsError): string => e.message || e.batch?.[0]?.message || e.text || "";

export function McpErrorTable() {
  const { t } = useTranslation();
  const byId = new Map(MCP_DOCS_ERRORS.map((e) => [e.id, e]));
  return (
    <div className="space-y-8">
      {MCP_DOCS_ERROR_GROUPS.map((g) => (
        <div key={g.group}>
          <h3 className="text-lg font-semibold mb-3">{t(`mcpDocs.errors.${g.group}`)}</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="text-left border-b border-border">
                  <th scope="col" className="py-2 pr-3 font-medium w-1/4">{t("mcpDocs.errors.colWhen", "When")}</th>
                  <th scope="col" className="py-2 pr-3 font-medium">{t("mcpDocs.errors.colAnswer", "What the server answers")}</th>
                  <th scope="col" className="py-2 font-medium w-1/4">{t("mcpDocs.errors.colFix", "What to do")}</th>
                </tr>
              </thead>
              <tbody>
                {g.ids.map((id) => {
                  const e = byId.get(id);
                  if (!e) return null;
                  return (
                    <tr key={id} id={`error-${id}`} className="border-b border-border/60 align-top scroll-mt-24" data-error={id}>
                      <td className="py-2 pr-3">{t(`mcpDocs.errors.case.${id}`)}</td>
                      <td className="py-2 pr-3">
                        <p className="text-xs text-muted-foreground mb-1"><code>{errorStatus(e)}</code></p>
                        <p className="text-muted-foreground" lang="en">{errorMessage(e)}</p>
                      </td>
                      <td className="py-2 text-muted-foreground" {...(e.fix ? { lang: "en" } : {})}>{e.fix ?? t(`mcpDocs.errors.fix.${id}`)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}
