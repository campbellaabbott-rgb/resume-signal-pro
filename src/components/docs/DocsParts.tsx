// The small pieces every /docs page shares: a code block with a copy button,
// the breadcrumb trail, the "on this page" list and a section frame. Local to
// the docs chunk, so a docs page loads none of /agents' switchboard.
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Check, Copy, ChevronRight } from "lucide-react";
import { stepSegments } from "@/config/mcp-tools";

export function DocsCode({ code, label, lang }: { code: string; label: string; lang?: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  return (
    <div className="relative">
      <pre className="text-xs overflow-x-auto p-3 pr-12 rounded-lg bg-muted whitespace-pre-wrap break-words max-h-[28rem]" data-lang={lang}><code>{code}</code></pre>
      <button
        type="button"
        aria-label={`${t("mcpDocs.copy", "Copy")}: ${label}`}
        onClick={() => { navigator.clipboard?.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
        className="absolute top-2 right-2 p-1.5 rounded-md border border-border bg-card text-muted-foreground hover:text-foreground"
      >
        {copied ? <Check className="w-3.5 h-3.5 text-success" aria-label={t("mcpDocs.copied", "Copied")} /> : <Copy className="w-3.5 h-3.5" />}
      </button>
    </div>
  );
}

export function DocsCrumbs({ items }: { items: ReadonlyArray<{ name: string; path?: string }> }) {
  return (
    <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground mb-6">
      <ol className="flex flex-wrap items-center gap-1">
        {items.map((it, i) => (
          <li key={it.name} className="flex items-center gap-1">
            {i > 0 && <ChevronRight className="w-3.5 h-3.5" aria-hidden />}
            {it.path && i < items.length - 1 ? <Link to={it.path} className="hover:text-foreground hover:underline">{it.name}</Link> : <span aria-current="page" className="text-foreground">{it.name}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function DocsToc({ items }: { items: ReadonlyArray<{ id: string; label: string }> }) {
  const { t } = useTranslation();
  return (
    <nav aria-labelledby="docs-toc-title" className="text-sm">
      <p id="docs-toc-title" className="font-semibold text-foreground mb-2">{t("mcpDocs.nav.onThisPage", "On this page")}</p>
      <ul className="space-y-1.5">
        {items.map((it) => (
          <li key={it.id}><a href={`#${it.id}`} className="text-muted-foreground hover:text-foreground hover:underline">{it.label}</a></li>
        ))}
      </ul>
    </nav>
  );
}

export function DocsSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-24 py-8 border-t border-border first:border-t-0 first:pt-0">
      <h2 id={`${id}-h`} className="text-2xl font-bold mb-4">{title}</h2>
      {children}
    </section>
  );
}

/** A sentence with **label** and `code` marks, as the /agents steps write them. */
export function MarkedText({ text, className }: { text: string; className?: string }) {
  return (
    <span className={className}>
      {stepSegments(text).map((s, i) =>
        s.kind === "strong" ? <strong key={i} className="text-foreground">{s.value}</strong>
          : s.kind === "code" ? <code key={i} className="text-xs">{s.value}</code>
          : <span key={i}>{s.value}</span>)}
    </span>
  );
}
