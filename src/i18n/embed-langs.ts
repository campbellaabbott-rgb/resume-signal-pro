// The interface languages a job board widget's lang names (lower case, as
// embed.js and the builder send it). Imports nothing and runs nothing, so the
// frame's page (src/pages/EmbedJobs.tsx) and src/i18n/index.ts both read it
// with no load-order between them.
export const EMBED_LANGS: Readonly<Record<string, string>> = Object.freeze({ en: "en", "en-gb": "en-GB", de: "de", es: "es", fr: "fr", hi: "hi", nl: "nl", pt: "pt", tl: "tl" });

/** The interface language a lang value names, or undefined. Own keys only ("__proto__" names nothing). */
export function embedLang(lang: string): string | undefined {
  const k = String(lang ?? "").trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(EMBED_LANGS, k) ? EMBED_LANGS[k] : undefined;
}
