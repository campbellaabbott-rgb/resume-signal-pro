// /docs/mcp — THE MCP SERVER'S DOCUMENTATION (owner, 2026-12-27: "We need
// to create a docs section for our mcp").
//
// One page with anchored sections, so one prerendered file carries all of it
// to a crawler: overview, quick start, access and limits, the tool
// reference, errors, worked examples, privacy and versions.
//
// WHERE EACH FACT COMES FROM. Nothing about the server is typed here:
//   - the tools, prompts, resources, examples, errors and build are the
//     shipped handler's own answers (src/data/mcp-docs/*.json, written and
//     guarded by src/test/mcp-docs-1227/the-mcp-docs-are-the-servers-own-answers.test.ts);
//   - the figures are the server's constants (MCP_DOCS_LIMITS);
//   - the per-app steps are MCP_PAGE_HOSTS' builders, the same list /agents,
//     the bake and the install repository render; ChatGPT's plan rule is the
//     /agents sentence with its dated source (agentConnect.chatgptPlanRule);
//   - the privacy rows are the Privacy page's own table (MCP_PRIVACY_ROWS).
// Seeker-facing copy names only Claude, ChatGPT and Claude Code.
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BookOpen, KeyRound, Plug, ShieldCheck } from "lucide-react";
import { SEO } from "@/components/seo/SEO";
import { PageJsonLd } from "@/components/seo/PageJsonLd";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { TaggedText } from "@/components/home/TaggedText";
import { DocsCode, DocsCrumbs, DocsSection, DocsToc, DocsTocMobile, MarkedText, useHashScroll } from "@/components/docs/DocsParts";
import { McpToolReference } from "@/components/docs/McpToolReference";
import { McpErrorTable } from "@/components/docs/McpErrorTable";
import { MCP_PAGE_HOSTS, MCP_ADD_TO_CLAUDE_LIVE, MCP_EXAMPLE_QUESTION, type McpHost } from "@/config/mcp-tools";
import { MCP_PRIVACY_ROWS } from "@/config/mcp-privacy";
import { MCP_URL } from "@/lib/mcp-test";
import { MCP_PROTOCOL_VERSIONS } from "../../../supabase/functions/agent-mcp/protocol";
import { count as fmtCount, date as fmtDate } from "@/lib/format";
import { MCP_DOCS_FN_BUILD, MCP_DOCS_KEYLESS_TOOLS, MCP_DOCS_LIMITS, MCP_DOCS_MODIFIED, MCP_DOCS_TOOLS, MCP_DOCS_VERSIONS } from "@/data/mcp-docs";
import { docsCrumbs, docsHead, docsHeadText, docsJsonLd } from "@/data/mcp-docs/seo";
import { MCP_DOCS_SECTIONS } from "./sections";

/** A date the vendor's page was read, as the reader's language writes it. */
const readOn = (day: string, lng: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString(lng || "en", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

function HostQuickStart({ host }: { host: McpHost }) {
  const { t, i18n } = useTranslation();
  const lng = i18n.language || "en";
  const ctx = { url: MCP_URL, addToClaude: MCP_ADD_TO_CLAUDE_LIVE };
  const links = host.deeplinks?.(ctx) ?? [];
  const steps = host.steps(ctx);
  const fallback = MCP_ADD_TO_CLAUDE_LIVE && host.fallbackSteps ? host.fallbackSteps(ctx) : null;
  return (
    <section id={`start-${host.id}`} aria-labelledby={`start-${host.id}-h`} className="p-5 rounded-2xl bg-card border border-border scroll-mt-24">
      <h3 id={`start-${host.id}-h`} className="text-lg font-semibold mb-2">{host.name}{host.small && <span className="text-sm font-normal text-muted-foreground"> — {host.small}</span>}</h3>
      {host.planRule && (
        <p className="text-sm text-muted-foreground mb-3" data-plan-rule={host.id}>
          <TaggedText
            text={t("agentConnect.chatgptPlanRule", "<rule>OpenAI's pricing page</rule>, read {{date}}, says “{{quote}}”: adding this server creates a plugin, which ChatGPT Free cannot do. <claude>On ChatGPT Free? Use Claude's free plan</claude>, which can add one custom connector.", { date: readOn(host.planRule.read, lng), quote: host.planRule.quote })}
            tags={{
              rule: (inner, k) => <a key={k} href={host.planRule!.url} className="text-primary hover:underline">{inner}</a>,
              claude: (inner, k) => <a key={k} href="#start-claude" className="text-primary font-medium hover:underline">{inner}</a>,
            }}
          />
        </p>
      )}
      {links.filter((l) => !l.secondary).length > 0 && (
        <p className="flex flex-wrap gap-2 mb-3">
          {links.filter((l) => !l.secondary).map((l) => (
            <a key={l.label} href={l.href} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90">
              <Plug className="w-4 h-4" /> {l.label}
            </a>
          ))}
        </p>
      )}
      <ol className="list-decimal pl-5 space-y-3 text-sm text-muted-foreground" lang="en">
        {steps.map((s, i) => (
          <li key={i} className="pl-1">
            <MarkedText text={s.text} />
            {s.copy !== undefined && <div className="mt-2"><DocsCode code={s.copy} label={s.copyLabel ?? host.name} /></div>}
            {s.note && <p className="text-xs mt-1.5"><MarkedText text={s.note} /></p>}
          </li>
        ))}
      </ol>
      {fallback && (
        <details className="mt-4">
          <summary className="text-sm cursor-pointer text-foreground">{t("agentConnect.manualSteps", "Or add it by hand")}</summary>
          <ol className="list-decimal pl-5 mt-3 space-y-3 text-sm text-muted-foreground" lang="en">
            {fallback.map((s, i) => (
              <li key={i} className="pl-1">
                <MarkedText text={s.text} />
                {s.copy !== undefined && <div className="mt-2"><DocsCode code={s.copy} label={s.copyLabel ?? host.name} /></div>}
              </li>
            ))}
          </ol>
        </details>
      )}
      <p className="text-sm mt-3"><span className="font-medium text-foreground">{t("mcpDocs.quick.verify", "How you know it worked:")}</span> <MarkedText text={host.verify} className="text-muted-foreground" /></p>
      {host.docs[0] && (
        <p className="text-xs text-muted-foreground mt-2" data-steps-checked={host.checked ?? "agents"}>
          {host.checked
            ? t("mcpDocs.quick.checked", "Steps checked against the vendor's own page on {{date}}:", { date: readOn(host.checked, lng) })
            : t("mcpDocs.quick.noChecked", "These are the /agents page's steps, with no checked date of their own; the vendor's own page:")}{" "}
          <a href={host.docs[0]} className="text-primary hover:underline">{new URL(host.docs[0]).hostname}</a>
        </p>
      )}
      <p className="text-xs mt-2"><Link to={`/agents#${host.id}`} className="text-primary hover:underline">{t("mcpDocs.quick.moreSteps", "The same steps, with a button that tests the server: /agents")}</Link></p>
    </section>
  );
}

function LimitsTable() {
  const { t, i18n } = useTranslation();
  const n = (x: number) => fmtCount(x, { lng: i18n.language });
  const L = MCP_DOCS_LIMITS;
  const rows: Array<[string, number, number | null]> = [
    [t("mcpDocs.access.fromClaude"), L.claude, L.claudePerMinute],
    [t("mcpDocs.access.fromChatgpt"), L.chatgpt, L.chatgptPerMinute],
    [t("mcpDocs.access.fromChatgptPerson"), L.chatgptPerPerson, null],
    [t("mcpDocs.access.fromChatgptNobody"), L.chatgptNoSubject, null],
    [t("mcpDocs.access.fromOther"), L.other, L.otherPerMinute],
    [t("mcpDocs.access.fromOtherConnection"), L.otherPerConnection, null],
  ];
  return (
    <div className="overflow-x-auto my-4">
      <table className="w-full text-sm border-collapse" data-limits>
        <thead>
          <tr className="text-left border-b border-border">
            <th scope="col" className="py-2 pr-3 font-medium">{t("mcpDocs.access.rowWho", "Where the call comes from")}</th>
            <th scope="col" className="py-2 pr-3 font-medium text-right">{t("mcpDocs.access.rowDay", "A day")}</th>
            <th scope="col" className="py-2 font-medium text-right">{t("mcpDocs.access.rowMinute", "A minute")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([who, day, minute]) => (
            <tr key={who} className="border-b border-border/60">
              <td className="py-2 pr-3 text-muted-foreground">{who}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{n(day)}</td>
              <td className="py-2 text-right tabular-nums">{minute === null ? "—" : n(minute)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Example({ id, h, ask, steps }: { id: string; h: string; ask: string; steps: string[] }) {
  const { t } = useTranslation();
  return (
    <article id={id} className="p-5 rounded-2xl bg-card border border-border scroll-mt-24">
      <h3 className="text-lg font-semibold mb-3">{h}</h3>
      <p className="text-sm mb-1 font-medium">{t("mcpDocs.examples.ask", "You ask")}</p>
      <DocsCode code={ask} label={h} />
      <p className="text-sm mt-4 mb-1 font-medium">{t("mcpDocs.examples.does", "Your AI calls")}</p>
      <ol className="list-decimal pl-5 space-y-2 text-sm text-muted-foreground">
        {steps.map((s, i) => <li key={i}><ToolNames text={s} /></li>)}
      </ol>
    </article>
  );
}

/** A sentence whose tool names link to their reference card. */
function ToolNames({ text }: { text: string }) {
  const names = MCP_DOCS_TOOLS.map((x) => x.name).sort((a, b) => b.length - a.length);
  const re = new RegExp(`\\b(${names.join("|")})\\b`, "g");
  const parts = text.split(re);
  return <>{parts.map((p, i) => (names.includes(p) ? <a key={i} href={`#tool-${p}`} className="text-primary hover:underline"><code className="text-xs">{p}</code></a> : <span key={i}>{p}</span>))}</>;
}

export default function McpDocs() {
  const { t, i18n } = useTranslation();
  const lng = i18n.language || "en";
  const n = (x: number) => fmtCount(x, { lng });
  const L = MCP_DOCS_LIMITS;
  const T = docsHeadText((k) => t(`mcpDocs.${k}`));
  const head = docsHead("mcp", T);
  const crumbs = docsCrumbs("mcp", T);
  useHashScroll();
  const toc = MCP_DOCS_SECTIONS.map((s) => ({ id: s, label: t(`mcpDocs.nav.${s === "quick-start" ? "quickStart" : s}`) }));
  const versions = MCP_DOCS_VERSIONS.slice(0, 12);
  return (
    <>
      <SEO title={head.title} description={head.description} path={head.path} />
      <PageJsonLd blocks={docsJsonLd("mcp", T, { modified: MCP_DOCS_MODIFIED, version: MCP_DOCS_FN_BUILD })} />
      <Header />
      <main className="min-h-screen pt-24 pb-20">
        <div className="container max-w-6xl">
          <DocsCrumbs items={crumbs} />
          <DocsTocMobile items={toc} />
          <div className="grid lg:grid-cols-[13rem_minmax(0,1fr)] gap-10">
            <aside className="hidden lg:block"><div className="sticky top-24"><DocsToc items={toc} /></div></aside>
            <div className="min-w-0">
              {/* ── overview ── */}
              <section id="overview" aria-labelledby="overview-h" className="scroll-mt-24 pb-8">
                <h1 id="overview-h" className="text-3xl md:text-4xl font-bold mb-3">{T.mcpH1}</h1>
                <p className="text-lg text-muted-foreground mb-5">{t("mcpDocs.overview.lead")}</p>
                <p className="text-sm font-medium mb-1">{t("mcpDocs.overview.addressLabel", "The server address")}</p>
                <DocsCode code={MCP_URL} label={t("mcpDocs.overview.addressLabel", "The server address")} />
                <p className="text-sm text-muted-foreground mt-2 mb-6">{t("mcpDocs.overview.addressNote")}</p>
                <div className="grid md:grid-cols-2 gap-6">
                  <div className="p-5 rounded-2xl bg-card border border-border">
                    <h2 className="font-semibold mb-3 flex items-center gap-2"><BookOpen className="w-4 h-4 text-primary" /> {t("mcpDocs.overview.doesH", "What it does")}</h2>
                    <ul className="list-disc pl-5 space-y-2 text-sm text-muted-foreground">
                      {[1, 2, 3, 4, 5].map((i) => <li key={i}>{t(`mcpDocs.overview.does${i}`, { max: n(L.getJobsMax) })}</li>)}
                      <li>{t("mcpDocs.overview.does6", { free: n(L.fitFree) })}</li>
                    </ul>
                  </div>
                  <div className="p-5 rounded-2xl bg-card border border-border">
                    <h2 className="font-semibold mb-3 flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-primary" /> {t("mcpDocs.overview.doesNotH", "What it does not do")}</h2>
                    <ul className="list-disc pl-5 space-y-2 text-sm text-muted-foreground">
                      {[1, 2, 3, 4].map((i) => <li key={i}>{t(`mcpDocs.overview.doesNot${i}`)}</li>)}
                    </ul>
                  </div>
                </div>
                <p className="text-sm text-muted-foreground mt-4" data-tool-count>
                  {t("mcpDocs.overview.countLine", { tools: MCP_DOCS_TOOLS.length, build: MCP_DOCS_FN_BUILD, keyless: MCP_DOCS_KEYLESS_TOOLS.length })}
                </p>
              </section>

              <DocsSection id="quick-start" title={t("mcpDocs.quick.h", "Quick start")}>
                <p className="text-muted-foreground mb-4">{t("mcpDocs.quick.lead")}</p>
                <div className="space-y-5">{MCP_PAGE_HOSTS.map((h) => <HostQuickStart key={h.id} host={h} />)}</div>
                <p className="text-sm mt-4 mb-1 font-medium">{t("mcpDocs.quick.firstAsk", "Then ask something like:")}</p>
                <DocsCode code={MCP_EXAMPLE_QUESTION} label={t("mcpDocs.quick.firstAsk", "Then ask something like:")} />
              </DocsSection>

              <DocsSection id="access" title={t("mcpDocs.access.h", "Access and limits")}>
                <p className="text-muted-foreground mb-4">{t("mcpDocs.access.lead")}</p>
                <h3 className="text-lg font-semibold mb-2">{t("mcpDocs.access.keylessH")}</h3>
                <p className="text-sm text-muted-foreground">{t("mcpDocs.access.keylessBody", { keyless: MCP_DOCS_KEYLESS_TOOLS.length, overall: n(L.overall) })}</p>
                <LimitsTable />
                <p className="text-sm text-muted-foreground mb-2">{t("mcpDocs.access.formsBody", { forms: n(L.forms), claude: n(L.formsClaude), chatgpt: n(L.formsChatgpt), other: n(L.formsOther), perBucket: n(L.formsPerBucket) })}</p>
                <p className="text-sm text-muted-foreground mb-6">{t("mcpDocs.access.pageBody", { rows: n(L.rows), offset: n(L.offset), ids: n(L.ids) })}</p>
                <h3 className="text-lg font-semibold mb-2 flex items-center gap-2"><KeyRound className="w-4 h-4 text-primary" /> {t("mcpDocs.access.keyH")}</h3>
                <p className="text-sm text-muted-foreground mb-2">{t("mcpDocs.access.keyBody", { quota: n(L.quota), rate: n(L.rate), keyedRows: n(L.keyedRows), keyedOffset: n(L.keyedOffset), keyedIds: n(L.keyedIds) })}</p>
                <p className="text-sm text-muted-foreground mb-2">{t("mcpDocs.access.keyHow")}</p>
                <p className="text-sm mb-6"><Link to="/data-api" className="text-primary hover:underline">{t("mcpDocs.access.getKey", "Get a free key")}</Link></p>
                <h3 className="text-lg font-semibold mb-2">{t("mcpDocs.access.signInH")}</h3>
                <p className="text-sm text-muted-foreground mb-6">{t("mcpDocs.access.signInBody")}</p>
                <h3 className="text-lg font-semibold mb-2">{t("mcpDocs.access.fitH")}</h3>
                <p className="text-sm text-muted-foreground mb-6">{t("mcpDocs.access.fitBody", { free: n(L.fitFree), full: n(L.fitFull) })}</p>
                <h3 className="text-lg font-semibold mb-2">{t("mcpDocs.access.limitH")}</h3>
                <p className="text-sm text-muted-foreground">{t("mcpDocs.access.limitBody")} <a href="#errors" className="text-primary hover:underline">{t("mcpDocs.nav.errors")}</a></p>
              </DocsSection>

              <DocsSection id="tools" title={t("mcpDocs.tools.h", "Tools")}>
                <p className="text-muted-foreground mb-4">{t("mcpDocs.tools.lead", { build: MCP_DOCS_FN_BUILD })}</p>
                <McpToolReference />
              </DocsSection>

              <DocsSection id="errors" title={t("mcpDocs.errors.h", "Errors")}>
                <p className="text-muted-foreground mb-6">{t("mcpDocs.errors.lead")}</p>
                <McpErrorTable />
              </DocsSection>

              <DocsSection id="examples" title={t("mcpDocs.examples.h", "Worked examples")}>
                <p className="text-muted-foreground mb-4">{t("mcpDocs.examples.lead")}</p>
                <div className="space-y-5">
                  <Example id="example-remote-ml" h={t("mcpDocs.examples.remoteMlH")} ask={t("mcpDocs.examples.remoteMlAsk")} steps={[t("mcpDocs.examples.remoteMlStep1"), t("mcpDocs.examples.remoteMlStep2")]} />
                  <Example id="example-fit" h={t("mcpDocs.examples.fitH")} ask={t("mcpDocs.examples.fitAsk")} steps={[t("mcpDocs.examples.fitStep1"), t("mcpDocs.examples.fitStep2"), t("mcpDocs.examples.fitStep3")]} />
                  <Example id="example-track" h={t("mcpDocs.examples.trackH")} ask={t("mcpDocs.examples.trackAsk")} steps={[t("mcpDocs.examples.trackStep1"), t("mcpDocs.examples.trackStep2"), t("mcpDocs.examples.trackStep3"), t("mcpDocs.examples.trackStep4")]} />
                </div>
              </DocsSection>

              <DocsSection id="privacy" title={t("mcpDocs.privacy.h", "Privacy and data use")}>
                <p className="text-muted-foreground mb-4">{t("mcpDocs.privacy.lead")}</p>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm border-collapse" lang="en">
                    <thead>
                      <tr className="text-left border-b border-border">
                        <th scope="col" className="py-2 pr-3 font-medium w-1/4">{t("mcpDocs.privacy.colWhat", "What")}</th>
                        <th scope="col" className="py-2 font-medium">{t("mcpDocs.privacy.colKept", "What we keep")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {MCP_PRIVACY_ROWS.map((r) => (
                        <tr key={r.id} data-privacy-row={r.id} className="border-b border-border/60 align-top">
                          <td className="py-2 pr-3 text-foreground">{r.what}</td>
                          <td className="py-2 text-muted-foreground">{r.kept}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-sm mt-4"><Link to="/privacy" className="text-primary hover:underline">{t("mcpDocs.privacy.link", "Read the Privacy page")}</Link></p>
              </DocsSection>

              <DocsSection id="versions" title={t("mcpDocs.versions.h", "Versions")}>
                <p className="text-sm text-muted-foreground mb-2">{t("mcpDocs.versions.current", { build: MCP_DOCS_FN_BUILD })}</p>
                <p className="text-sm text-muted-foreground mb-4">{t("mcpDocs.versions.protocol", { versions: MCP_PROTOCOL_VERSIONS.join(", "), latest: MCP_PROTOCOL_VERSIONS[0] })}</p>
                <table className="text-sm border-collapse" data-versions>
                  <thead>
                    <tr className="text-left border-b border-border">
                      <th scope="col" className="py-2 pr-6 font-medium">{t("mcpDocs.versions.colBuild", "Build")}</th>
                      <th scope="col" className="py-2 font-medium">{t("mcpDocs.versions.colDate", "Reached main")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {versions.map((v) => (
                      <tr key={v.build} className="border-b border-border/60">
                        <td className="py-1.5 pr-6"><code className="text-xs">{v.build}</code></td>
                        <td className="py-1.5 text-muted-foreground"><time dateTime={v.date}>{fmtDate(v.date, { lng })}</time></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="text-xs text-muted-foreground mt-2">{t("mcpDocs.versions.historyNote")}</p>
              </DocsSection>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
