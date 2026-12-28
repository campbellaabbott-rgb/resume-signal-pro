// /docs — THE DOCS HUB: the MCP server's docs first, then the pages that
// already document a way in (/agents, its apply-yourself section, /data-api). Every card links a
// page that exists; nothing here describes the server itself.
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BookOpen, Bot, Database, FileText } from "lucide-react";
import { SEO } from "@/components/seo/SEO";
import { PageJsonLd } from "@/components/seo/PageJsonLd";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { DocsCrumbs } from "@/components/docs/DocsParts";
import { DOCS_HEAD, DOCS_HUB_CRUMBS, docsJsonLd } from "@/data/mcp-docs/seo";
import { DOCS_HUB_CARDS } from "./hub-cards";

const ICONS = { mcp: BookOpen, agents: Bot, apply: FileText, dataApi: Database } as const;

export default function DocsHub() {
  const { t } = useTranslation();
  const crumbs = DOCS_HUB_CRUMBS.map((c, i) => ({ name: t(`mcpDocs.crumbs.${["home", "docs"][i]}`, c.name), path: c.path }));
  return (
    <>
      <SEO title={DOCS_HEAD.hub.title} description={DOCS_HEAD.hub.description} path={DOCS_HEAD.hub.path} />
      <PageJsonLd blocks={docsJsonLd("hub")} />
      <Header />
      <main className="min-h-screen pt-24 pb-20">
        <div className="container max-w-4xl">
          <DocsCrumbs items={crumbs} />
          <h1 className="text-3xl md:text-4xl font-bold mb-3">{t("mcpDocs.hub.h1", "Docs")}</h1>
          <p className="text-lg text-muted-foreground mb-8">{t("mcpDocs.hub.lead")}</p>
          <ul className="grid md:grid-cols-2 gap-5">
            {DOCS_HUB_CARDS.map((c) => {
              const Icon = ICONS[c.id];
              return (
                <li key={c.id} className={c.id === "mcp" ? "md:col-span-2" : undefined}>
                  <Link to={c.path} className="block h-full p-6 rounded-2xl bg-card border border-border hover:border-primary/40 transition-colors" data-docs-card={c.id}>
                    <h2 className="text-lg font-semibold mb-2 flex items-center gap-2"><Icon className="w-5 h-5 text-primary" /> {t(`mcpDocs.hub.${c.id}Title`)}</h2>
                    <p className="text-sm text-muted-foreground mb-3">{t(`mcpDocs.hub.${c.id}Body`)}</p>
                    <span className="text-sm text-primary">{t("mcpDocs.hub.open", "Open")} {c.path} →</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </main>
      <Footer />
    </>
  );
}
