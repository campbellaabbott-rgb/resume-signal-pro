/**
 * GET-FOUND ROUND 29: EVERY PAGE FAMILY SHARES WITH A CARD OF ITS OWN.
 *
 * Before: every page's head named /og-image.png ("Land More Interviews") with
 * the homepage's alt text, so a shared posting, field page or data study
 * previewed as the homepage. scripts/share-cards.mjs now names a 1200x630
 * card per family (one per field page, hub and study; ONE for all postings and
 * ONE for all company pages), drawn into public/og/ by
 * scripts/share-cards-render.py. React's head (SEO.tsx) and the bake (lane A's
 * composeHtml, patch r29/bake-og.patch) read the same lookup.
 *
 * Held here:
 * - each card file exists, is a real 1200x630 PNG within its byte budget, the
 *   set stays within the round's dist budget, and no file is orphaned;
 * - each file carries the words the module gives it (a tEXt chunk the
 *   renderer writes), so a card's copy cannot change without a redraw;
 * - a card states no number (the files are committed; a count would go stale
 *   by the next bake), names no AI product but Claude, ChatGPT or Claude Code,
 *   never the dormant federal source, and the second-chance card says the
 *   commitment is the company's, never a promise of a job, and no card
 *   says "the employer's own site" for a page that carries agency postings;
 * - a page that is not live (noindex, a stub, a closed posting) keeps the
 *   default card: "you apply" on a closed posting is a false promise;
 * - the study and field cards say what their pages' own headings say;
 * - the lookup routes each family and leaves every other address the default;
 * - React writes the card, its alt, its size and summary_large_image.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import i18n from "@/i18n";
import { SEO } from "@/components/seo/SEO";
import { resetBakedHeadForTests } from "@/components/seo/baked-head";
import { BOARD_CATEGORY_SLUGS } from "@/lib/job-board-categories";
import { BOARD_CATEGORY_LABELS } from "@/lib/board-category-labels";
import {
  DEFAULT_SHARE_CARD,
  SHARE_CARDS,
  SHARE_CARDS_MAX_TOTAL_BYTES,
  SHARE_CARD_FIELDS,
  SHARE_CARD_HEIGHT,
  SHARE_CARD_MAX_BYTES,
  SHARE_CARD_WIDTH,
  shareCardFor,
  shareCardIdFor,
  shareCardPath,
} from "../../scripts/share-cards.mjs";

const ROOT = resolve(__dirname, "../..");
const PUBLIC = resolve(ROOT, "public");
const OG_DIR = resolve(PUBLIC, "og");
const SITE = "https://resumebooster.work";

type Png = { width: number; height: number; text: Record<string, string> };

/** IHDR size and every tEXt chunk of a PNG, or null when the bytes are not one. */
function readPng(buf: Buffer): Png | null {
  if (buf.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") return null;
  let at = 8;
  let width = 0;
  let height = 0;
  const text: Record<string, string> = {};
  while (at + 8 <= buf.length) {
    const len = buf.readUInt32BE(at);
    const type = buf.subarray(at + 4, at + 8).toString("latin1");
    const data = buf.subarray(at + 8, at + 8 + len);
    if (type === "IHDR") { width = data.readUInt32BE(0); height = data.readUInt32BE(4); }
    if (type === "tEXt") {
      const nul = data.indexOf(0);
      text[data.subarray(0, nul).toString("latin1")] = data.subarray(nul + 1).toString("latin1");
    }
    if (type === "IEND") break;
    at += 12 + len;
  }
  return { width, height, text };
}

const fileOf = (id: string) => resolve(PUBLIC, `.${shareCardPath(id)}`);

describe("the card files", () => {
  it("names at least the families this round covers (a guard over nothing passes anything)", () => {
    const ids = SHARE_CARDS.map((c) => c.id);
    expect(ids.length).toBeGreaterThanOrEqual(30);
    expect(new Set(ids).size, "ids are unique").toBe(ids.length);
    for (const id of ["home", "jobs", "posting", "company", "companies", "hub-second-chance", "study-pay"]) expect(ids).toContain(id);
  });

  it.each(SHARE_CARDS.map((c) => [c.id] as const))("%s is a real 1200x630 PNG within its budget, carrying the words the module gives it", (id) => {
    const card = SHARE_CARDS.find((c) => c.id === id)!;
    const file = fileOf(id);
    expect(existsSync(file), `${file} exists (run python3 scripts/share-cards-render.py)`).toBe(true);
    const bytes = readFileSync(file);
    expect(bytes.length, `${id} is ${bytes.length} B`).toBeLessThanOrEqual(SHARE_CARD_MAX_BYTES);
    const png = readPng(bytes);
    expect(png, `${id} is a PNG`).not.toBeNull();
    expect({ width: png!.width, height: png!.height }).toEqual({ width: SHARE_CARD_WIDTH, height: SHARE_CARD_HEIGHT });
    const stored = JSON.parse(png!.text["rb-share-card"] ?? "null");
    expect(stored, `${id}'s drawn words match the module (redraw with scripts/share-cards-render.py)`).toEqual({
      id: card.id, kicker: card.kicker, title: card.title, sub: card.sub, shown: card.shown,
    });
  });

  it("the whole set stays within the round's dist budget, and public/og holds no card the module does not name", () => {
    const files = readdirSync(OG_DIR);
    expect(files.sort()).toEqual(SHARE_CARDS.map((c) => `${c.id}.png`).sort());
    const total = files.reduce((n, f) => n + readFileSync(resolve(OG_DIR, f)).length, 0);
    expect(total, `public/og is ${total} B`).toBeLessThanOrEqual(SHARE_CARDS_MAX_TOTAL_BYTES);
  });

  it("the default card is the file the static head names", () => {
    const shell = readFileSync(resolve(ROOT, "index.html"), "utf8");
    expect(shell).toContain(`<meta property="og:image" content="${SITE}${DEFAULT_SHARE_CARD.image}" />`);
    expect(shell).toContain(`<meta property="og:image:alt" content="${DEFAULT_SHARE_CARD.alt}" />`);
    expect(shell).toContain('<meta property="og:image:width" content="1200" />');
    expect(shell).toContain('<meta property="og:image:height" content="630" />');
    expect(shell).toContain('<meta name="twitter:card" content="summary_large_image" />');
  });
});

describe("what a card may say", () => {
  const wordsOf = (c: (typeof SHARE_CARDS)[number]) => [c.kicker, c.title, c.sub, c.alt].join(" \n ");

  it.each(SHARE_CARDS.map((c) => [c.id, c] as const))("%s states no number, no other AI product and no dormant source", (_id, c) => {
    const words = wordsOf(c);
    expect(words, "no figure: a committed card cannot follow the bake's counts").not.toMatch(/\d/);
    expect(words).not.toMatch(/\b(gemini|copilot|perplexity|openai|gpt-?\d|grok|llama|mistral|bard|deepseek)\b/i);
    expect(words).not.toMatch(/usajobs|federal/i);
    expect(c.alt.length).toBeLessThanOrEqual(420);
  });

  it("no card for a page that carries agency postings says you apply on the employer's own site", () => {
    for (const c of SHARE_CARDS.filter((x) => x.id !== "company")) expect(`${c.title} ${c.sub}`, c.id).not.toMatch(/employer's own site/i);
  });

  it("the second-chance card says the commitment is the company's and never promises a job", () => {
    const c = SHARE_CARDS.find((x) => x.id === "hub-second-chance")!;
    expect(c.sub).toMatch(/not a promise/i);
    for (const w of [c.title, c.sub, c.alt]) expect(w).not.toMatch(/guarantee|felon|will (?:be )?hire|get (?:a|the) job|hires? you|record-friendly/i);
  });

  it("the field cards are the board's own fields, by the board's own names, titled as the field page's heading", () => {
    expect(SHARE_CARD_FIELDS.map(([s]) => s)).toEqual([...BOARD_CATEGORY_SLUGS]);
    for (const [slug, label] of SHARE_CARD_FIELDS) {
      expect(label, slug).toBe(BOARD_CATEGORY_LABELS[slug as keyof typeof BOARD_CATEGORY_LABELS]);
      const card = SHARE_CARDS.find((c) => c.id === shareCardIdFor(`/jobs/field/${slug}`))!;
      expect(card.title).toBe(`Live ${label} jobs`);
    }
    const en = JSON.parse(readFileSync(resolve(ROOT, "src/i18n/locales/en.json"), "utf8"));
    const flat = JSON.stringify(en);
    expect(flat, "the field page's heading is 'Live {{category}} jobs'").toContain('"landerH1":"Live {{category}} jobs"');
  });

  it("each study card is titled as its page is headed in the bake", () => {
    const bake = readFileSync(resolve(ROOT, "scripts/prerender-seo.mjs"), "utf8");
    // Since indexes rounds 4-5 the index pages print their H1 from en.json by key.
    const enLocale = JSON.parse(readFileSync(resolve(__dirname, "../i18n/locales/en.json"), "utf8")) as Record<string, { h1?: string }>;
    const keyedH1 = (title: string) => Object.entries(enLocale).some(([ns, o]) => o && typeof o === "object" && o.h1 === title && (bake.includes(`<h1>\${esc(D.EN_LOCALE.${ns}.h1)}</h1>`) || (ns === "hiringTrends" && bake.includes("const TRENDS_COPY = D.EN_LOCALE.hiringTrends;") && bake.includes("<h1>${esc(TRENDS_COPY.h1)}</h1>"))));
    const headed = (title: string) => bake.includes(`<h1>${title}</h1>`) || bake.toLowerCase().includes(`title: "${title.toLowerCase()}`) || keyedH1(title);
    for (const id of ["study-pay", "study-ghost", "study-entry", "study-trends", "study-ats"]) {
      const c = SHARE_CARDS.find((x) => x.id === id)!;
      expect(headed(c.title), `${id}: "${c.title}" is the page's own heading or title`).toBe(true);
    }
  });
});

describe("the lookup", () => {
  it.each([
    ["/", "home"],
    ["/jobs", "jobs"],
    ["/jobs/", "jobs"],
    ["https://resumebooster.work/jobs?q=nurse#top", "jobs"],
    ["/jobs/field/healthcare", "field-healthcare"],
    ["/jobs/field/data_ai", "field-data-ai"],
    ["/jobs/field/healthcare/chicago-il", "field-healthcare"],
    ["/jobs/field/not-a-field", null],
    ["/jobs/field/healthcare/chicago-il/extra", null],
    ["/jobs/remote", "hub-remote"],
    ["/jobs/second-chance", "hub-second-chance"],
    ["/jobs/no-degree", null],
    ["/jobs/posting/teamtailor/eworgmbh/8946010", "posting"],
    ["/jobs/posting/abc123", "posting"],
    ["/jobs/company/careers.ulta.com/", "company"],
    ["/jobs/company/iawmqy~ocs~CX_1", "company"],
    ["/jobs/company/a/b", null],
    ["/companies", "companies"],
    ["/pay-transparency", "study-pay"],
    ["/research/ats-score-benchmarks", "study-ats"],
    ["/job-board-widget", null],
    ["/guides/why-resumes-get-rejected", null],
    ["/pricing", null],
    ["/es/industrias/logistics", null],
  ])("%s -> %s", (path, id) => {
    expect(shareCardIdFor(path)).toBe(id);
    const head = shareCardFor(path);
    expect(head.image).toBe(id ? `${SITE}/og/${id}.png` : `${SITE}${DEFAULT_SHARE_CARD.image}`);
    expect({ width: head.width, height: head.height, type: head.type }).toEqual({ width: 1200, height: 630, type: "image/png" });
    if (id) expect(head.alt).toBe(SHARE_CARDS.find((c) => c.id === id)!.alt);
    else expect(head.alt).toBe(DEFAULT_SHARE_CARD.alt);
  });
});

describe("a page that is not live keeps the default card", () => {
  it.each(["/jobs/posting/teamtailor/eworgmbh/8946010", "/jobs/company/iawmqy~ocs~CX_1", "/jobs/field/healthcare"])("%s, not live", (path) => {
    expect(shareCardFor(path).id).not.toBeNull();
    const head = shareCardFor(path, { live: false });
    expect(head.id).toBeNull();
    expect(head.image).toBe(`${SITE}${DEFAULT_SHARE_CARD.image}`);
    expect(head.alt).toBe(DEFAULT_SHARE_CARD.alt);
  });
});

describe("React's head carries the family's card", () => {
  afterEach(() => {
    cleanup();
    document.head.innerHTML = "";
    resetBakedHeadForTests();
  });
  const metaOf = (key: string) => document.head.querySelector(`meta[property="${key}"], meta[name="${key}"]`)?.getAttribute("content");

  it.each([
    ["/jobs/field/healthcare", "field-healthcare"],
    ["/jobs/posting/teamtailor/eworgmbh/8946010", "posting"],
    ["/pricing", null],
  ])("%s", async (path, id) => {
    await i18n.changeLanguage("en");
    render(<HelmetProvider><SEO title="T" description="D." path={path} /></HelmetProvider>);
    const want = shareCardFor(path);
    await waitFor(() => expect(metaOf("og:image")).toBe(want.image));
    expect(want.image).toBe(id ? `${SITE}/og/${id}.png` : `${SITE}/og-image.png`);
    expect(metaOf("twitter:image")).toBe(want.image);
    expect(metaOf("og:image:alt")).toBe(want.alt);
    expect(metaOf("twitter:image:alt")).toBe(want.alt);
    expect(metaOf("og:image:width")).toBe("1200");
    expect(metaOf("og:image:height")).toBe("630");
    expect(metaOf("og:image:type")).toBe("image/png");
    expect(metaOf("twitter:card")).toBe("summary_large_image");
  });

  it("a noindex page's React head keeps the default card", async () => {
    render(<HelmetProvider><SEO title="T" description="D." path="/jobs/company/not-carried" noIndex /></HelmetProvider>);
    await waitFor(() => expect(metaOf("og:image")).toBe(`${SITE}${DEFAULT_SHARE_CARD.image}`));
    expect(metaOf("og:image:alt")).toBe(DEFAULT_SHARE_CARD.alt);
  });

  it("a baked share tag of a kind React writes gives way to React's, so the head carries one of each", async () => {
    window.history.replaceState({}, "", "/jobs/field/healthcare");
    document.head.innerHTML = `<meta name="x-prerendered" content="1"><meta property="og:image" content="${SITE}/og-image.png"><meta property="og:image:alt" content="${DEFAULT_SHARE_CARD.alt}"><meta name="twitter:image:alt" content="${DEFAULT_SHARE_CARD.alt}"><meta name="twitter:card" content="summary_large_image">`;
    resetBakedHeadForTests();
    render(<HelmetProvider><SEO title="T" description="D." path="/jobs/field/healthcare" /></HelmetProvider>);
    await waitFor(() => expect(document.head.querySelectorAll('meta[property="og:image"]').length).toBe(1));
    for (const key of ['meta[property="og:image:alt"]', 'meta[name="twitter:image:alt"]', 'meta[name="twitter:card"]']) {
      await waitFor(() => expect(document.head.querySelectorAll(key).length, key).toBe(1));
    }
    expect(metaOf("og:image")).toBe(`${SITE}/og/field-healthcare.png`);
    expect(metaOf("og:image:alt")).toBe(shareCardFor("/jobs/field/healthcare").alt);
  });
});
