import { useEffect } from "react";
import { pinDocumentLang } from "@/i18n";

/**
 * Keep <html lang> on the language a page is WRITTEN in (register L4-15).
 *
 * The bake writes lang="de" on /de/lebenslauf-standards/* (and the fr, pt, nl,
 * es CV pages and /es/industrias/*), but src/i18n/index.ts sets
 * documentElement.lang to the visitor's UI language at load, so once the app
 * ran, German text was announced to screen readers as English and the DOM
 * contradicted the page's own hreflang. A page with fixed-language content
 * calls this; leaving it hands the attribute back to the UI language.
 *
 * It PINS the language (src/i18n/index.ts, pinDocumentLang) rather than
 * writing it once: a reader's own locale that finishes loading after the
 * page mounted fires languageChanged, and that write used to replace the
 * page's language with the reader's (L4-15).
 */
export function useDocumentLang(lang: string | null | undefined): void {
  useEffect(() => {
    if (!lang || typeof document === "undefined") return;
    return pinDocumentLang(lang);
  }, [lang]);
}
