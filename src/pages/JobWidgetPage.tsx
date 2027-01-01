/**
 * PUT OUR JOB BOARD ON YOUR SITE (/job-board-widget, src/lib/job-widget.ts).
 *
 * A site owner picks a board (every field, one specialty, or one board for
 * each of several specialties), narrows it by role words, place or remote if
 * they like, sees it live, and copies the code: one div per board and the
 * script line once. No account, no key: the widget reads the public board.
 * A board can also be limited to the Second Chance Business Coalition's
 * members (data-list="scbc", src/lib/second-chance-list.ts), a list we hold.
 * Each of twelve US metros has ready-made boards too (src/lib/job-widget-ready.ts,
 * get-found round 27): the city's general board and its board per demand field
 * where the widget's own count cleared the bar, place and field only.
 *
 * noindex and disallowed in robots.txt until its baked page is written, as
 * /job-alerts is (scripts/prerender-seo.mjs is held by the SEO branches).
 */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Copy, LayoutList } from "lucide-react";
import { SCBC_LIST } from "@/lib/second-chance-list";
import { toast } from "sonner";
import { SEO } from "@/components/seo/SEO";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { BOARD_CATEGORY_LABELS } from "@/lib/board-category-labels";
import type { BoardCategorySlug } from "@/lib/job-board-categories";
import {
  DEFAULT_WIDGET, EMBED_PATH, WIDGET_FIELDS, WIDGET_HEIGHT_MESSAGE, WIDGET_LIMIT_DEFAULT, WIDGET_LIST_ROWS_MAX, WIDGET_MAX_HEIGHT,
  WIDGET_BRAND, WIDGET_CREDIT_CLASS, WIDGET_CREDIT_DEFAULT,
  widgetCredit, widgetCreditPreviewHref, widgetCreditRel, widgetCreditWords, widgetParams, widgetScriptTag, widgetSnippet, type WidgetConfig,
} from "@/lib/job-widget";
import { READY_CITY_COUNTED_ON, READY_CITY_MIN_OPENINGS, READY_METROS, readyCityBoards } from "@/lib/job-widget-ready";

type Mode = "all" | "one" | "each";
const SIZES = [5, 10, 15, 20, 25];

/** The code for every board the owner asked for: one div each, the credit line once, the script once. */
export function snippetFor(mode: Mode, base: WidgetConfig, one: BoardCategorySlug, each: readonly BoardCategorySlug[], linkText: (c: WidgetConfig) => string, creditText = WIDGET_CREDIT_DEFAULT): string {
  const boards: WidgetConfig[] = mode === "all"
    ? [{ ...base, field: null }]
    : mode === "one"
      ? [{ ...base, field: one }]
      : (each.length ? each : [one]).map((f) => ({ ...base, field: f }));
  const divs = boards.map((c) => widgetSnippet(c, linkText(c), false));
  return [...divs, widgetCredit(base, creditText), widgetScriptTag()].join("\n\n");
}

/** Copy text: the clipboard API, else the selected field and the old copy command. */
async function copyText(text: string, field?: HTMLTextAreaElement | null): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    if (!field) return false;
    field.focus();
    field.select();
    try { return document.execCommand("copy"); } catch { return false; }
  }
}

/**
 * ONE READY-MADE BOARD: its name, its finished code in a field (a click
 * selects all of it), and a Copy button. The code carries the script line, so
 * each card's code works pasted alone; a page that pastes two cards' code loads
 * the script once (public/embed.js mounts nothing twice).
 */
function ReadyBoard({ name, code, featured, onPreview }: { name: string; code: string; featured?: boolean; onPreview: () => void }) {
  const { t } = useTranslation();
  const field = useRef<HTMLTextAreaElement>(null);
  const [done, setDone] = useState(false);
  const fieldId = useId();
  const copy = async () => {
    if (await copyText(code, field.current)) {
      setDone(true);
      toast.success(t("jobWidget.page.copied", "Code copied. Paste it into your page where the board should appear."));
      window.setTimeout(() => setDone(false), 2500);
    } else {
      toast.error(t("jobWidget.page.copyFailed", "Could not copy. Select the code and copy it yourself."));
    }
  };
  return (
    <li className={`flex flex-col rounded-lg border p-3 ${featured ? "border-primary bg-primary/5 sm:col-span-2 lg:col-span-3" : "border-border bg-card"}`} data-ready-board={name}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <label htmlFor={fieldId} className="text-sm font-semibold">{name}</label>
        <button type="button" onClick={onPreview} className="text-xs text-primary underline-offset-2 hover:underline">
          {t("jobWidget.page.preview", "Preview")}
        </button>
      </div>
      <textarea
        id={fieldId}
        ref={field}
        readOnly
        rows={featured ? 4 : 5}
        value={code}
        onFocus={(e) => e.currentTarget.select()}
        onClick={(e) => e.currentTarget.select()}
        spellCheck={false}
        className="w-full resize-none rounded-md border border-input bg-muted p-2 font-mono text-[11px] leading-snug"
      />
      <button type="button" onClick={copy} className="mt-2 inline-flex items-center justify-center gap-1.5 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">
        {done ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
        {done ? t("jobWidget.page.copiedShort", "Copied") : t("jobWidget.page.copyBoard", "Copy {{name}} code", { name })}
      </button>
    </li>
  );
}

export default function JobWidgetPage() {
  const { t, i18n } = useTranslation();
  const id = useId();
  const [mode, setMode] = useState<Mode>("all");
  const [one, setOne] = useState<BoardCategorySlug>("healthcare");
  const [each, setEach] = useState<BoardCategorySlug[]>(["engineering", "healthcare", "sales"]);
  const [q, setQ] = useState("");
  const [location, setLocation] = useState("");
  const [remote, setRemote] = useState(false);
  const [limit, setLimit] = useState(WIDGET_LIMIT_DEFAULT);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [list, setList] = useState<string | null>(null);
  const [city, setCity] = useState(READY_METROS[0].slug);
  const [copied, setCopied] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);

  const fieldName = (f: BoardCategorySlug) => t(`jobsPage.categories.${f}`, BOARD_CATEGORY_LABELS[f]);
  const base: WidgetConfig = { ...DEFAULT_WIDGET, q, location, remote, limit, theme, list };
  const previewField = mode === "all" ? null : mode === "one" ? one : (each[0] ?? one);
  const preview: WidgetConfig = { ...base, field: previewField };
  // A list board's no-script link opens the general board, so it is named as the general board.
  const linkText = (c: WidgetConfig) => c.field && !c.list
    ? t("jobWidget.page.linkField", "{{field}} jobs on Resume Booster", { field: fieldName(c.field) })
    : t("jobWidget.page.linkAll", "Jobs on Resume Booster");
  // The credit's words in the reader's language; widgetCredit keeps only the brand as the link.
  const creditText = t("jobWidget.page.credit", "Jobs from {{brand}}", { brand: WIDGET_BRAND });
  const code = snippetFor(mode, base, one, each, linkText, creditText);
  const creditWords = widgetCreditWords(creditText);
  const creditSplit = creditWords.indexOf(WIDGET_BRAND);

  const previewSrc = useMemo(() => {
    const sp = widgetParams(preview);
    sp.set("wid", "preview");
    return `${EMBED_PATH}?${sp.toString()}`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview.field, preview.q, preview.location, preview.remote, preview.limit, preview.theme, preview.list]);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return;
      const d = e.data as { type?: string; id?: string; height?: number } | null;
      if (d?.type === WIDGET_HEIGHT_MESSAGE && d.id === "preview" && typeof d.height === "number" && frame.current) {
        frame.current.style.height = `${Math.max(80, Math.min(WIDGET_MAX_HEIGHT, Math.ceil(d.height)))}px`;
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  const copy = async () => {
    if (await copyText(code)) {
      setCopied(true);
      toast.success(t("jobWidget.page.copied", "Code copied. Paste it into your page where the board should appear."));
      window.setTimeout(() => setCopied(false), 2500);
    } else {
      toast.error(t("jobWidget.page.copyFailed", "Could not copy. Select the code and copy it yourself."));
    }
  };

  const previewRef = useRef<HTMLElement>(null);
  const previewBoard = (field: BoardCategorySlug | null, onList: string | null = null, place = "") => {
    // The preview shows the board the card's code makes: default size and colors.
    setQ(""); setLocation(place); setRemote(false); setList(onList); setLimit(WIDGET_LIMIT_DEFAULT); setTheme("light");
    if (field) { setMode("one"); setOne(field); } else setMode("all");
    previewRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const readyName = (f: BoardCategorySlug | null) => f
    ? t("jobWidget.page.readyField", "{{field}} job board", { field: fieldName(f) })
    : t("jobWidget.page.readyAll", "General job board (every field)");

  const cityMetro = READY_METROS.find((m) => m.slug === city) ?? READY_METROS[0];
  const cityName = (c: WidgetConfig) => c.field
    ? t("jobWidget.page.readyCityField", "{{field}} jobs in {{city}}", { field: fieldName(c.field), city: cityMetro.location })
    : t("jobWidget.page.readyCityAll", "{{city}} job board (every field)", { city: cityMetro.location });
  const countedOn = new Date(`${READY_CITY_COUNTED_ON}T12:00:00Z`).toLocaleDateString(i18n.language || "en", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });

  const toggleEach = (f: BoardCategorySlug) =>
    setEach((cur) => (cur.includes(f) ? cur.filter((x) => x !== f) : [...cur, f]));

  const input = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm";
  const label = "mb-1 block text-sm font-medium";

  return (
    <div className="min-h-screen bg-background">
      <SEO
        title={t("jobWidget.page.metaTitle", "Free job board widget for your website | Resume Booster")}
        description={t("jobWidget.page.metaDescription", "Put a live job board on your site with two lines of code: every field, or one board per specialty. Jobs from employers' own career pages. Free, no account.")}
        path="/job-board-widget"
        noIndex
      />
      <Header />
      <main id="main-content" className="container mx-auto max-w-5xl px-4 py-10">
        <div className="mb-8 max-w-2xl">
          <p className="mb-2 inline-flex items-center gap-2 text-sm font-medium text-primary"><LayoutList className="h-4 w-4" aria-hidden />{t("jobWidget.page.eyebrow", "Job board widget")}</p>
          <h1 className="text-3xl font-bold tracking-tight">{t("jobWidget.page.title", "Put our job board on your website, free")}</h1>
          <p className="mt-3 text-muted-foreground">{t("jobWidget.page.lead", "Paste two lines of code and your visitors see live jobs from employers' own career pages, new every day. Show every field, or a board for each specialty you serve. No account, no cost.")}</p>
        </div>

        <section aria-labelledby={`${id}-ready`} className="mb-12" data-ready-boards="">
          <h2 id={`${id}-ready`} className="text-xl font-semibold">{t("jobWidget.page.readyTitle", "Ready-made boards: copy, paste, done")}</h2>
          <p className="mb-4 mt-1 max-w-2xl text-sm text-muted-foreground">{t("jobWidget.page.readyLead", "Find the board you want, press its Copy button, and paste the code into your site where the board should appear. Nothing else to set up.")}</p>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
            <ReadyBoard featured name={readyName(null)} code={widgetSnippet(DEFAULT_WIDGET, linkText(DEFAULT_WIDGET), true, creditText)} onPreview={() => previewBoard(null)} />
            {(() => {
              const c = { ...DEFAULT_WIDGET, list: SCBC_LIST.id };
              return <ReadyBoard featured name={t("jobWidget.page.readyList", "Second-chance employers ({{list}})", { list: SCBC_LIST.name })} code={widgetSnippet(c, linkText(c), true, creditText)} onPreview={() => previewBoard(null, SCBC_LIST.id)} />;
            })()}
            {WIDGET_FIELDS.map((f) => {
              const c = { ...DEFAULT_WIDGET, field: f };
              return <ReadyBoard key={f} name={readyName(f)} code={widgetSnippet(c, linkText(c), true, creditText)} onPreview={() => previewBoard(f)} />;
            })}
          </ul>
        </section>

        <section id="city-boards" aria-labelledby={`${id}-cities`} className="mb-12 scroll-mt-20" data-ready-city-boards="">
          <h2 id={`${id}-cities`} className="text-xl font-semibold">{t("jobWidget.page.readyCityTitle", "Ready-made boards for your city")}</h2>
          <p className="mb-4 mt-1 max-w-2xl text-sm text-muted-foreground">{t("jobWidget.page.readyCityLead", "Pick your city, then copy its board: every field there, or one field. A field is listed for a city only when the board counted at least {{min}} openings for it there in the last 30 days (counted {{date}}).", { min: READY_CITY_MIN_OPENINGS, date: countedOn })}</p>
          <div role="group" aria-label={t("jobWidget.page.readyCityPick", "City")} className="mb-4 flex flex-wrap gap-2">
            {READY_METROS.map((m) => (
              <button key={m.slug} type="button" aria-pressed={m.slug === city} onClick={() => setCity(m.slug)} data-ready-city={m.slug}
                className={`rounded-full border px-3 py-1 text-sm ${m.slug === city ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted"}`}>
                {m.location}
              </button>
            ))}
          </div>
          <ul aria-live="polite" aria-label={cityMetro.location} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
            {readyCityBoards(cityMetro).map((c) => (
              <ReadyBoard key={`${cityMetro.slug}:${c.field ?? "all"}`} name={cityName(c)} code={widgetSnippet(c, linkText(c), true, creditText)} onPreview={() => previewBoard(c.field, null, c.location)} />
            ))}
          </ul>
        </section>

        <section id="partners" aria-labelledby={`${id}-partners`} className="mb-12 max-w-2xl scroll-mt-20 rounded-lg border border-border bg-card p-4" data-widget-partners="">
          <h2 id={`${id}-partners`} className="text-xl font-semibold">{t("jobWidget.page.partnersTitle", "For job centres, libraries, colleges and re-entry programmes")}</h2>
          <p className="mt-2 text-sm text-muted-foreground">{t("jobWidget.page.partnersLead", "Put a board on your site for the people you serve: every employer, one field, one place, or only the members of the {{list}}. Pick it below, see the preview, copy the code. Free, no account, nothing to sign.", { list: SCBC_LIST.name })}</p>
          <p className="mt-2 text-sm text-muted-foreground" data-widget-partners-basis="">{t("jobWidget.page.partnersBasis", "A second-chance board lists employers that are members of the {{list}}, as its own member page names them. That is the employer's commitment, not a promise of any job: a background check may still apply, and some roles have legal limits.", { list: SCBC_LIST.name })}</p>
          <p className="mt-2 text-sm text-muted-foreground">{t("jobWidget.page.partnersPrivacy", "Every job opens on our site in a new tab, where the person applies on the employer's own page. A second-chance board never tells us the name of the site it sits on.")}</p>
        </section>

        <h2 className="mb-1 text-xl font-semibold">{t("jobWidget.page.customTitle", "Or make your own")}</h2>
        <p className="mb-6 max-w-2xl text-sm text-muted-foreground">{t("jobWidget.page.customLead", "Limit a board to a role or a place, show remote jobs only, change its size or colors, or put a board for each of several specialties on one page.")}</p>
        <div className="grid gap-8 lg:grid-cols-2 [&>*]:min-w-0">
          <section aria-labelledby={`${id}-choose`} className="space-y-5">
            <h2 id={`${id}-choose`} className="text-lg font-semibold">{t("jobWidget.page.step1", "1. Choose your board")}</h2>

            <fieldset className="space-y-2">
              <legend className={label}>{t("jobWidget.page.which", "Which jobs")}</legend>
              {(["all", "one", "each"] as Mode[]).map((m) => (
                <label key={m} className="flex items-start gap-2 text-sm">
                  <input type="radio" name={`${id}-mode`} value={m} checked={mode === m} onChange={() => setMode(m)} className="mt-1" />
                  <span>
                    {m === "all" && t("jobWidget.page.modeAll", "A general board: every field")}
                    {m === "one" && t("jobWidget.page.modeOne", "One specialty")}
                    {m === "each" && t("jobWidget.page.modeEach", "A separate board for each specialty I pick")}
                  </span>
                </label>
              ))}
            </fieldset>

            {mode === "one" && (
              <div>
                <label htmlFor={`${id}-one`} className={label}>{t("jobWidget.page.specialty", "Specialty")}</label>
                <select id={`${id}-one`} className={input} value={one} onChange={(e) => setOne(e.target.value as BoardCategorySlug)}>
                  {WIDGET_FIELDS.map((f) => <option key={f} value={f}>{fieldName(f)}</option>)}
                </select>
              </div>
            )}

            {mode === "each" && (
              <fieldset>
                <legend className={label}>{t("jobWidget.page.specialties", "Specialties (one board each)")}</legend>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {WIDGET_FIELDS.map((f) => (
                    <label key={f} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={each.includes(f)} onChange={() => toggleEach(f)} />
                      {fieldName(f)}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}

            <div>
              <label htmlFor={`${id}-list`} className={label}>{t("jobWidget.page.employers", "Employers")}</label>
              <select id={`${id}-list`} className={input} value={list ?? ""} onChange={(e) => setList(e.target.value === SCBC_LIST.id ? SCBC_LIST.id : null)}>
                <option value="">{t("jobWidget.page.employersAll", "Every employer")}</option>
                <option value={SCBC_LIST.id}>{t("jobWidget.page.readyList", "Second-chance employers ({{list}})", { list: SCBC_LIST.name })}</option>
              </select>
              {list && (
                <p className="mt-1 text-xs text-muted-foreground" data-widget-list-note="">
                  {t("jobWidget.page.employersListNote", "Only employers that are members of the {{list}}, as its own page lists them: we carry {{carried}} of its members. The board always shows what the list is and that a background check may still apply. Its links are tagged with a neutral source, never your site's name.", { list: SCBC_LIST.name, carried: SCBC_LIST.employers.length })}
                </p>
              )}
              {list && (
                <p className="mt-1 text-xs text-muted-foreground" data-widget-list-limits="">
                  {t("jobWidget.page.employersListLimits", "This board is US-only. It pages with “Show more jobs” up to {{max}} jobs and has no email alerts. Add data-source=\"your-tag\" to the div to set your own neutral tag.", { max: WIDGET_LIST_ROWS_MAX })}
                </p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor={`${id}-q`} className={label}>{t("jobWidget.page.role", "Role words (optional)")}</label>
                <input id={`${id}-q`} data-track-value className={input} value={q} maxLength={80} onChange={(e) => setQ(e.target.value)} placeholder={t("jobWidget.page.rolePlaceholder", "e.g. registered nurse")} />
              </div>
              <div>
                <label htmlFor={`${id}-where`} className={label}>{t("jobWidget.page.place", "Place (optional)")}</label>
                <input id={`${id}-where`} data-track-value className={input} value={location} maxLength={80} onChange={(e) => setLocation(e.target.value)} placeholder={t("jobWidget.page.placePlaceholder", "e.g. Austin, TX")} />
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={remote} onChange={(e) => setRemote(e.target.checked)} />
              {t("jobWidget.page.remote", "Remote jobs only")}
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor={`${id}-n`} className={label}>{t("jobWidget.page.size", "Jobs shown")}</label>
                <select id={`${id}-n`} className={input} value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
                  {SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor={`${id}-theme`} className={label}>{t("jobWidget.page.theme", "Colors")}</label>
                <select id={`${id}-theme`} className={input} value={theme} onChange={(e) => setTheme(e.target.value === "dark" ? "dark" : "light")}>
                  <option value="light">{t("jobWidget.page.themeLight", "Light")}</option>
                  <option value="dark">{t("jobWidget.page.themeDark", "Dark")}</option>
                </select>
              </div>
            </div>

            <h2 className="pt-2 text-lg font-semibold">{t("jobWidget.page.step2", "2. Copy the code")}</h2>
            <p className="text-sm text-muted-foreground">
              {mode === "each"
                ? t("jobWidget.page.codeEach", "Each <div> is one board: put each where it belongs on your page. The <script> line goes once, anywhere on the page.")
                : t("jobWidget.page.codeOne", "Paste it where the board should appear. To add more boards to the same page, add more <div> lines; the <script> line is needed once.")}
            </p>
            <div className="relative">
              <pre className="max-h-72 overflow-auto rounded-md border border-border bg-muted p-3 text-xs leading-relaxed" data-widget-code=""><code>{code}</code></pre>
              <button type="button" onClick={copy} className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90">
                {copied ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
                {copied ? t("jobWidget.page.copiedShort", "Copied") : t("jobWidget.page.copy", "Copy code")}
              </button>
            </div>
            <p className="text-xs text-muted-foreground">{t("jobWidget.page.works", "Works on any site that lets you add HTML: WordPress (a Custom HTML block), Squarespace (a Code block), Wix (Embed code), Webflow (Embed), or your own pages.")}</p>
            <p className="text-xs text-muted-foreground" data-widget-credit-note="">{t("jobWidget.page.creditNote", "The code ends with one plain line on your page, “{{credit}}”, linking to our job board. It is marked rel=\"nofollow\": a credit, not a vote we ask your site for. Keep it or delete it; the board works either way.", { credit: creditWords })}</p>
            <p className="text-xs text-muted-foreground" data-widget-credit-tag="">{t("jobWidget.page.creditTag", "The link in that line carries a tag (utm_campaign=credit), so we can count the visits it sends. The tag never holds your site's address.")}</p>
            <p className="text-xs text-muted-foreground" data-widget-csp="">{t("jobWidget.page.csp", "If your site sends a Content-Security-Policy, allow https://resumebooster.work in its script-src and frame-src, or the board will not appear.")}</p>
          </section>

          <section aria-labelledby={`${id}-preview`} ref={previewRef} className="scroll-mt-20">
            <h2 id={`${id}-preview`} className="mb-3 text-lg font-semibold">{t("jobWidget.page.step3", "3. What your visitors see")}</h2>
            {mode === "each" && each.length > 1 && (
              <p className="mb-2 text-xs text-muted-foreground">{t("jobWidget.page.previewFirst", "Showing the first of your {{boards}} boards.", { boards: each.length })}</p>
            )}
            <div className="rounded-lg border border-dashed border-border p-2">
              <iframe ref={frame} key={previewSrc} src={previewSrc} title={t("jobWidget.page.previewTitle", "Widget preview")} className="block w-full border-0" style={{ height: 360 }} scrolling="no" data-widget-preview="" />
              {/* The credit line as it lands on the partner's page: their own text, under the board. */}
              <p className={`${WIDGET_CREDIT_CLASS} mt-2 px-1 text-xs text-muted-foreground`} data-widget-preview-credit="">
                {creditWords.slice(0, creditSplit)}
                <a href={widgetCreditPreviewHref(base)} rel={`${widgetCreditRel(base)} noopener`} target="_blank" className="underline underline-offset-2">{WIDGET_BRAND}</a>
                {creditWords.slice(creditSplit + WIDGET_BRAND.length)}
              </p>
            </div>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
}
