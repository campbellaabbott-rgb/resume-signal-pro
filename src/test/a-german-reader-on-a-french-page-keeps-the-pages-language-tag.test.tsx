/**
 * A GERMAN READER ON A FRENCH PAGE KEEPS THE PAGE'S LANGUAGE TAG (L4-15).
 *
 * WHAT WAS WRONG. /fr/normes-cv/* (and the other translated CV pages, and
 * /es/industrias/*) are written in one language whatever the reader's.
 * useDocumentLang wrote that language on <html> once, when the page mounted.
 * A reader whose own language is another of the eight lazy ones (a German
 * browser, say) mounts the small page chunk first, while de.json and its
 * shards are still loading; when they land, loadLocale calls changeLanguage,
 * languageChanged fires, and src/i18n/index.ts wrote "de" over the page's
 * "fr" for good: French text announced to screen readers as German, and a
 * DOM that contradicted the page's own hreflang.
 *
 * WHAT HOLDS NOW, with the site's real i18n instance and listener:
 *   - the page's language holds through a later languageChanged;
 *   - leaving the page hands <html lang> back to the reader's language;
 *   - a page that mounted after another keeps its own pin when the first
 *     one's release runs late;
 *   - with no page pin, a language change still writes the reader's language.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, renderHook } from "@testing-library/react";
import i18n, { pinDocumentLang } from "@/i18n";
import { useDocumentLang } from "@/hooks/use-document-lang";

/** The reader's locale arriving: a bundle in place, then changeLanguage, as loadLocale does it. */
async function readerLocaleLands(lng: string): Promise<void> {
  if (!i18n.hasResourceBundle(lng, "translation")) i18n.addResourceBundle(lng, "translation", { l415: "x" }, true, true);
  await i18n.changeLanguage(lng);
}

beforeEach(async () => {
  await i18n.changeLanguage("en");
  document.documentElement.lang = "en";
});
afterEach(async () => {
  cleanup();
  await i18n.changeLanguage("en");
  try { localStorage.removeItem("i18nextLng"); } catch { /* nothing kept */ }
});

describe("a page written in French, read by a German reader", () => {
  it("keeps lang=fr when the reader's German lands after the page mounted", async () => {
    renderHook(() => useDocumentLang("fr"));
    expect(document.documentElement.lang).toBe("fr");
    await readerLocaleLands("de");
    expect(i18n.language).toBe("de");
    expect(document.documentElement.lang, "the reader's late languageChanged wrote over the page's language").toBe("fr");
  });

  it("hands <html lang> back to the reader's language when the page goes", async () => {
    const { unmount } = renderHook(() => useDocumentLang("fr"));
    await readerLocaleLands("de");
    unmount();
    expect(document.documentElement.lang).toBe("de");
  });

  it("a page that mounted later keeps its own pin when the first page's release runs after it", () => {
    const releaseFirst = pinDocumentLang("fr");
    const releaseSecond = pinDocumentLang("es");
    releaseFirst();
    expect(document.documentElement.lang).toBe("es");
    releaseSecond();
    expect(document.documentElement.lang).toBe("en");
  });

  it("with no page pinned, a language change still writes the reader's language", async () => {
    await readerLocaleLands("de");
    expect(document.documentElement.lang).toBe("de");
  });
});
