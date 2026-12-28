// The small pieces every /docs page shares: a code block with a copy button,
// the breadcrumb trail, the "on this page" list and a section frame. Local to
// the docs chunk, so a docs page loads none of /agents' switchboard.
import { useEffect, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Check, Copy } from "lucide-react";
import { stepSegments } from "@/config/mcp-tools";

export function DocsCode({ code, label, lang }: { code: string; label: string; lang?: string }) {
  const { t } = useTranslation();
  // "Copied" only once the clipboard said yes; a refusal (no permission, an
  // insecure page, no clipboard at all) says so instead of claiming success.
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const copy = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("no clipboard");
      await navigator.clipboard.writeText(code);
      setState("copied");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState("idle"), 2000);
  };
  return (
    <div className="relative">
      <pre className="text-xs overflow-x-auto p-3 pr-12 rounded-lg bg-muted whitespace-pre-wrap break-words max-h-[28rem]" data-lang={lang}><code>{code}</code></pre>
      <button
        type="button"
        aria-label={`${t("mcpDocs.copy", "Copy")}: ${label}`}
        onClick={copy}
        className="absolute top-2 right-2 p-1.5 rounded-md border border-border bg-card text-muted-foreground hover:text-foreground"
      >
        {state === "copied" ? <Check className="w-3.5 h-3.5 text-success" aria-hidden /> : <Copy className="w-3.5 h-3.5" aria-hidden />}
      </button>
      <span className="sr-only" aria-live="polite" data-copy-status={state}>
        {state === "copied" ? t("mcpDocs.copied", "Copied") : state === "failed" ? t("mcpDocs.copyFailed", "Could not copy: select the text and copy it yourself.") : ""}
      </span>
      {state === "failed" && <p className="text-xs text-destructive mt-1" aria-hidden>{t("mcpDocs.copyFailed", "Could not copy: select the text and copy it yourself.")}</p>}
    </div>
  );
}

export { DocsCrumbs } from "./DocsCrumbs";

function TocList({ items }: { items: ReadonlyArray<{ id: string; label: string }> }) {
  return (
    <ul className="space-y-1.5">
      {items.map((it) => (
        <li key={it.id}><a href={`#${it.id}`} className="text-muted-foreground hover:text-foreground hover:underline">{it.label}</a></li>
      ))}
    </ul>
  );
}

/** The wide-screen list, beside the page. */
export function DocsToc({ items }: { items: ReadonlyArray<{ id: string; label: string }> }) {
  const { t } = useTranslation();
  return (
    <nav aria-labelledby="docs-toc-title" className="text-sm">
      <p id="docs-toc-title" className="font-semibold text-foreground mb-2">{t("mcpDocs.nav.onThisPage", "On this page")}</p>
      <TocList items={items} />
    </nav>
  );
}

/** The phone's list: collapsed under the title, opened with one tap. */
export function DocsTocMobile({ items }: { items: ReadonlyArray<{ id: string; label: string }> }) {
  const { t } = useTranslation();
  return (
    <nav aria-label={t("mcpDocs.nav.onThisPage", "On this page")} className="lg:hidden text-sm mb-6" data-toc-mobile>
      <details className="rounded-xl border border-border bg-card p-3">
        <summary className="cursor-pointer font-semibold text-foreground">{t("mcpDocs.nav.onThisPage", "On this page")}</summary>
        <div className="mt-3"><TocList items={items} /></div>
      </details>
    </nav>
  );
}

/**
 * A link to /docs/mcp#errors lands on the section: the browser looks for the
 * id before the lazy route has rendered it, so once the page is on screen the
 * hash is scrolled to here.
 */
export function useHashScroll(ready = true) {
  const { hash } = useLocation();
  useEffect(() => {
    if (!ready || !hash) return;
    let id = hash.slice(1);
    try { id = decodeURIComponent(id); } catch { /* keep as written */ }
    const el = document.getElementById(id);
    if (el) el.scrollIntoView?.({ block: "start" });
  }, [hash, ready]);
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
