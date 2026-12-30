import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

// Only English ships in the initial bundle — it's both the fallback language and
// almost always the detected one. Every other locale (~24-44KB raw JSON each) is
// fetched on demand below once the actual language is known, instead of forcing
// every visitor to download all 9 locale files regardless of which one they use.
import en from './locales/en.json';
import { mergeShards, shardsFor, type Bundle } from './merge-shards';
import { embedLang } from './embed-langs';

// STRING SHARDS (see merge-shards.ts). English shards ride in the bundle with
// en.json; every other language's shards load in the same Promise.all as that
// language's main file, so a shard key never flashes its English fallback.
// The homepage's and the pricing page's English shards are the exception:
// they arrive with those pages' code (./home-strings.ts, ./pricing-strings.ts),
// not in the entry every page loads (review round 2026-10-26).
const enShardModules = import.meta.glob(['./shards/*/en.json', '!./shards/home/en.json', '!./shards/pricing/en.json'], { eager: true, import: 'default' }) as Record<string, Bundle>;
const lazyShardModules = import.meta.glob(['./shards/*/*.json', '!./shards/*/en.json'], { import: 'default' }) as Record<string, () => Promise<Bundle>>;

/** English, with its shards merged in: what the bundle serves and what tests read. */
export const enTranslation: Bundle = mergeShards(en as Bundle, shardsFor(enShardModules, 'en'));

async function loadShards(lng: string): Promise<ReturnType<typeof shardsFor>> {
  const want = lng === 'fr-CA' ? 'fr' : lng;
  const entries = Object.entries(lazyShardModules).filter(([path]) => path.endsWith(`/${want}.json`));
  const loaded = await Promise.all(entries.map(async ([path, load]) => [path, await load()] as const));
  return shardsFor(Object.fromEntries(loaded), lng);
}

// The list and its count live in ./languages, which imports nothing, so the
// data modules the bake bundles can read the same count.
import { languages, LANGUAGE_COUNT } from './languages';
export { languages, LANGUAGE_COUNT };

// Get supported language codes
const supportedLanguages = languages.map(l => l.code);

// Normalize language code to supported variant
// e.g., fr-CA uses fr translations, es-MX uses es, etc.
export function normalizeLanguageCode(code: string): string {
  // If exact match, use it
  if (supportedLanguages.includes(code)) {
    return code;
  }
  
  // Try base language (e.g., fr-CA → fr)
  const baseCode = code.split('-')[0];
  if (supportedLanguages.includes(baseCode)) {
    return baseCode;
  }
  
  // Fallback to English
  return 'en';
}

// Custom language detector that normalizes codes
const customLanguageDetector = {
  name: 'customLocalStorage',
  lookup() {
    const stored = localStorage.getItem('i18nextLng');
    if (stored) {
      return normalizeLanguageCode(stored);
    }
    return undefined;
  },
  cacheUserLanguage(lng: string) {
    localStorage.setItem('i18nextLng', lng);
  }
};

// A JOB BOARD WIDGET'S FRAME (/embed/) NEVER READS OR WRITES THE STORED
// LANGUAGE (review round 4 on the second-chance widget, 2026-12-29). The frame
// sits on a partner's page but shares this site's storage, so a board asked
// for Spanish (data-lang="es") that remembered it turned the visitor's other
// boards, and this site, Spanish on the next visit; and a language the
// visitor once picked here overrode the one the partner's board asked for.
// In the frame the language is the address's lang, else the browser's, and
// nothing is cached. Checked at call time (the path is the page's own, and
// tests move it), case-insensitively like main.tsx (/Embed/jobs).
export function isEmbedFrame(): boolean {
  return typeof window !== 'undefined' && /^\/embed\//i.test(window.location?.pathname ?? '');
}


/** The interface language a frame's address asks for, or undefined (the browser's then). */
export function embedFrameLanguage(search: string): string | undefined {
  let lang = '';
  try { lang = (new URLSearchParams(search).get('lang') ?? '').trim().toLowerCase(); } catch { /* none */ }
  return embedLang(lang);
}

const embedFrameAtInit = isEmbedFrame();

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: enTranslation },
    },
    // In a widget's frame: the address's language if it names one (detection is skipped then).
    ...(embedFrameAtInit && embedFrameLanguage(window.location.search) ? { lng: embedFrameLanguage(window.location.search) } : {}),
    fallbackLng: 'en',
    supportedLngs: supportedLanguages,
    load: 'currentOnly', // Don't load region variants automatically
    interpolation: {
      escapeValue: false,
    },
    detection: embedFrameAtInit
      ? { order: ['navigator'], caches: [] }
      : {
        order: ['localStorage', 'navigator'],
        caches: ['localStorage'],
        lookupLocalStorage: 'i18nextLng',
      },
  });

// Lazy loaders for every locale besides English. fr-CA reuses the fr translations
// (same as the old static resources map did), so it loads the same file.
const lazyLocaleLoaders: Record<string, () => Promise<{ default: Record<string, unknown> }>> = {
  'en-GB': () => import('./locales/en-GB.json'),
  es: () => import('./locales/es.json'),
  hi: () => import('./locales/hi.json'),
  tl: () => import('./locales/tl.json'),
  de: () => import('./locales/de.json'),
  fr: () => import('./locales/fr.json'),
  'fr-CA': () => import('./locales/fr.json'),
  nl: () => import('./locales/nl.json'),
  pt: () => import('./locales/pt.json'),
};

// Changelog entries are ~80KB per locale — 30% of the whole file — and only
// /changelog ever renders them. They load on demand instead of riding in the
// bundle every visitor downloads before the board can paint (measured
// 2026-07-26: 270KB en.json, 81KB of it release notes).
const changelogLoaders: Record<string, () => Promise<{ default: Record<string, unknown> }>> = {
  en: () => import('../i18n/changelog/en.json'),
  'en-GB': () => import('../i18n/changelog/en-GB.json'),
  es: () => import('../i18n/changelog/es.json'),
  hi: () => import('../i18n/changelog/hi.json'),
  tl: () => import('../i18n/changelog/tl.json'),
  de: () => import('../i18n/changelog/de.json'),
  fr: () => import('../i18n/changelog/fr.json'),
  'fr-CA': () => import('../i18n/changelog/fr.json'),
  nl: () => import('../i18n/changelog/nl.json'),
  pt: () => import('../i18n/changelog/pt.json'),
};
const changelogLoaded = new Set<string>();

/** Pull in the changelog strings for a language. Called by the /changelog
 *  route; safe to call repeatedly and safe to fail (the page falls back to
 *  English, and English itself is one small fetch). */
export async function loadChangelogStrings(lng?: string): Promise<void> {
  const target = lng ?? i18n.language ?? 'en';
  for (const code of [target, 'en']) {
    if (!code || changelogLoaded.has(code)) continue;
    const loader = changelogLoaders[code];
    if (!loader) continue;
    try {
      const mod = await loader();
      // deep merge: the bundle already holds this locale's other namespaces
      i18n.addResourceBundle(code, 'translation', mod.default, true, true);
      changelogLoaded.add(code);
    } catch (e) {
      console.warn(`[i18n] changelog strings failed for "${code}":`, e);
    }
  }
  if (i18n.language === target) i18n.emit('languageChanged', target);
}

// Exported for the header and footer of a translated page (SEO audit
// 2026-11-18, CONTENT-N4, src/lib/locale-from-path.ts): they speak the page's
// language, which may not be the reader's, so they load its strings the one
// way every language loads, main bundle and shards together.
export async function loadLocale(lng: string): Promise<void> {
  if (lng === 'en' || i18n.hasResourceBundle(lng, 'translation')) return;

  const loader = lazyLocaleLoaders[lng];
  if (!loader) return;

  try {
    const [module, shards] = await Promise.all([loader(), loadShards(lng)]);
    i18n.addResourceBundle(lng, 'translation', mergeShards(module.default as Bundle, shards));
    // If this is still the active language, trigger a re-render with the
    // now-available translations (changeLanguage emits 'languageChanged').
    if (i18n.language === lng) {
      await i18n.changeLanguage(lng);
    }
  } catch (e) {
    console.warn(`[i18n] Failed to load locale "${lng}":`, e);
  }
}

// Load whatever language was detected on init (no-op if it's English).
loadLocale(i18n.language);

// Debug: Log current language on init
if (import.meta.env.DEV) {
  console.log('[i18n] Initialized with language:', i18n.language);
}

// Listen for language changes and persist + lazy-load the bundle if needed
// (covers the user explicitly switching languages via the language picker).
i18n.on('languageChanged', (lng) => {
  // Never from a widget's frame: the partner's board must not choose this site's language.
  if (!isEmbedFrame()) localStorage.setItem('i18nextLng', lng);
  loadLocale(lng);
  syncDocumentLang(lng);
  if (import.meta.env.DEV) {
    console.log('[i18n] Language changed to:', lng);
  }
});

// EIGHT LANGUAGES WERE RENDERING INSIDE <html lang="en">.
//
// Detection order is ['localStorage', 'navigator'], so a visitor with a German
// browser is switched into German with no action on their part — but nothing on
// that path ever touched document.documentElement.lang. It was set in exactly
// two places, LanguageSwitcher (the manual picker) and
// ResumeLanguageSuggestion, so it stayed "en" for everyone who never opened the
// picker, which is everyone auto-detected.
//
// The consequences are the ones a sighted English-speaking developer never
// sees: screen readers apply English pronunciation rules to German and Hindi
// text, and the browser's own translation prompt does not offer to translate a
// page it believes is already in the reader's language.
//
// Applied here rather than in the picker so it holds for EVERY path into a
// language — detection, picker, and any future deep link.
//
// A PAGE WRITTEN IN ONE LANGUAGE KEEPS IT (L4-15). /fr/normes-cv/* and the
// other translated CV pages, and /es/industrias/*, are written in one
// language whatever the reader's. useDocumentLang put that language on
// <html> when the page mounted, but a German reader's locale (de.json and its
// shards, some 580 KB) usually finished loading after the small page chunk,
// and the languageChanged it fired wrote "de" over the page's "fr" for good.
// The page now pins its language here, and every write reads the pin first:
// whatever language event comes later, the page's language stays on <html>
// until the page goes.
let pageLangPin: { lang: string } | null = null;

function syncDocumentLang(readerLng: string) {
  if (typeof document === 'undefined') return;
  const lng = pageLangPin?.lang ?? readerLng;
  document.documentElement.lang = lng;
}

/**
 * Pin <html lang> to the language a page is written in, until the returned
 * release is called. The release clears only its own pin (a page that
 * mounted meanwhile keeps its own) and hands the attribute back to the
 * reader's language.
 */
export function pinDocumentLang(lang: string): () => void {
  const pin = { lang };
  pageLangPin = pin;
  syncDocumentLang(i18n.language || 'en');
  return () => {
    if (pageLangPin !== pin) return;
    pageLangPin = null;
    syncDocumentLang(i18n.language || 'en');
  };
}

// The initial detection happens during init(), before this listener is
// attached, so the first render needs it applied directly.
syncDocumentLang(i18n.language);

export default i18n;
