// THE HEAD OF EVERY INDEXED PAGE, JUDGED AGAINST ITS OWN BODY (get-found
// round 4, 2026-12-30). Pure functions over one served HTML file, so the same
// checks run on the bake's output in CI (src/test/get-found-r4-served-heads
// .test.ts, over dist/), on an offline bake, and on pages read live with a
// Googlebot UA (the round's audit read the 12-29 build's bytes with them).
//
// What a searcher reads first is the <title> and the meta description. Each
// rule below is one way those two lines have been false or useless before:
//   - a number the page does not print (round 1: "26,000+" boards in the /jobs
//     description beside 28,623 on every field page of the same bake);
//   - a "+" claim no figure on the page backs, or one so far under it that it
//     is a different, older number;
//   - a title past what a results page shows, or a description past the
//     snippet (the bake builds both up to their budgets, never cuts);
//   - two indexed pages with one description;
//   - no H1, or two.
// No rule reads the user agent or anything but the file: the bytes a crawler
// gets are the bytes a person gets (no cloaking).

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'", "#x27": "'", mdash: "—", ndash: "–", hellip: "…", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”" };

/** HTML entities decoded (the named ones the bake writes, and any numeric one). */
export function decodeEntities(s) {
  return String(s ?? "").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (all, e) => {
    const k = e.toLowerCase();
    if (k in ENTITIES) return ENTITIES[k];
    if (k.startsWith("#x")) return String.fromCodePoint(parseInt(k.slice(2), 16));
    if (k.startsWith("#")) return String.fromCodePoint(parseInt(k.slice(1), 10));
    return all;
  });
}

/** The served <title>, meta description, robots and the #root body of one page. */
export function headOf(html) {
  const s = String(html ?? "");
  const title = /<title>([\s\S]*?)<\/title>/i.exec(s)?.[1];
  const description = /<meta\s+name="description"\s+content="([^"]*)"/i.exec(s)?.[1];
  const robots = /<meta\s+name="robots"\s+content="([^"]*)"/i.exec(s)?.[1];
  const rootAt = s.indexOf('<div id="root">');
  const body = rootAt >= 0 ? s.slice(rootAt) : s;
  return {
    title: title === undefined ? null : decodeEntities(title).trim(),
    description: description === undefined ? null : decodeEntities(description).trim(),
    robots: robots ?? null,
    body,
  };
}

/** The visible text of a body: scripts, styles and tags out, entities decoded, spaces folded. */
export function textOf(body) {
  return decodeEntities(String(body ?? "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

/** How many <h1> elements the body opens. */
export const h1Count = (body) => (String(body ?? "")
  .replace(/<script[\s\S]*?<\/script>/gi, " ")
  .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
  .match(/<h1[\s>]/gi) ?? []).length;

/**
 * The figures a line states: "801,783", "26,000+", "33.3%", "$45". A date
 * ("2026-12-29"), a year standing alone and a single digit are not figures a
 * page has to restate; every other number is. `plus` marks a "+" claim.
 */
export function figuresIn(line) {
  const s = String(line ?? "").replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ");
  const out = [];
  // A "#" reference ("#cfd7da23", "#670719") is a key, not a figure.
  for (const m of s.matchAll(/(?<![\w.,#])(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?(\+)?/g)) {
    const raw = m[0];
    const value = Number(`${m[1].replace(/,/g, "")}${m[2] ? `.${m[2]}` : ""}`);
    if (!Number.isFinite(value)) continue;
    if (!m[2] && !m[3] && value < 10) continue;
    if (!m[2] && !m[3] && /^(19|20)\d{2}$/.test(m[1])) continue;
    out.push({ raw, value, plus: Boolean(m[3]) });
  }
  return out;
}

/**
 * The figures of a title or description the body does not stand behind. An
 * exact figure must be printed in the body as the same number. A "+" claim
 * must sit under a figure the body prints, and no lower than `plusFloor` of it
 * (the bake's claims are the figure x 0.93 rounded down to a step; a claim
 * under half its figure is another, older number).
 */
export function unbackedFigures(line, bodyText, { plusFloor = 0.5, keys = "" } = {}) {
  const body = figuresIn(bodyText);
  const keyDigits = new Set(String(keys).match(/\d{2,}/g) ?? []);
  const exact = new Set(body.map((f) => f.value));
  const bad = [];
  for (const f of figuresIn(line)) {
    // A requisition key the address itself carries (a posting title names it to stay unique).
    if (!f.plus && keyDigits.has(f.raw.replace(/,/g, ""))) continue;
    if (f.plus) {
      if (!body.some((b) => !b.plus && b.value >= f.value && f.value >= plusFloor * b.value) && !body.some((b) => b.plus && b.value === f.value)) bad.push(f.raw);
    } else if (!exact.has(f.value)) {
      bad.push(f.raw);
    }
  }
  return bad;
}

/** The budgets the bake builds to. A results page shows about 60 characters of a title. */
export const TITLE_MIN = 10;
export const TITLE_MAX = 70;
export const DESCRIPTION_MIN = 50;
export const DESCRIPTION_MAX = 160;
/** The templates round 4 rebuilt hold the display budget itself. */
export const STRICT_TITLE_MAX = 60;
/** /jobs, the field pages, their "<field> jobs in <city>" pages (get-found round 5) and the demand hubs (round 6). */
export const STRICT_TITLE_PATHS = /^\/jobs(?:\/field\/[a-z_]+(?:\/[a-z0-9-]+)?|\/(?:remote|entry-level|part-time|second-chance|no-degree)(?:\/[a-z0-9-]+)?|\/in\/[a-z0-9-]+(?:\/[a-z0-9-]+)?)?$/;
/** A posting title made unique past the budget carries its mark in brackets (postingPageTitleAvoiding). */
export const POSTING_TITLE_MAX = 90;

/**
 * Every problem one indexed page's head has, as readable strings. `path` is
 * the page's address (it picks the stricter budget for the templates that
 * hold it).
 */
export function headProblems(path, html) {
  const { title, description, body } = headOf(html);
  const text = textOf(body);
  const out = [];
  if (!title) out.push("no <title>");
  if (!description) out.push("no meta description");
  if (title) {
    const max = STRICT_TITLE_PATHS.test(path) ? STRICT_TITLE_MAX : path.startsWith("/jobs/posting/") ? POSTING_TITLE_MAX : TITLE_MAX;
    if (title.length < TITLE_MIN || title.length > max) out.push(`title is ${title.length} characters (${TITLE_MIN}-${max}): ${title}`);
    if (/…$|\.\.\.$/.test(title)) out.push(`title is cut: ${title}`);
    const bad = unbackedFigures(title, text, { keys: path });
    if (bad.length) out.push(`title states ${bad.join(", ")}, which the page does not print: ${title}`);
  }
  if (description) {
    if (description.length < DESCRIPTION_MIN || description.length > DESCRIPTION_MAX) out.push(`description is ${description.length} characters (${DESCRIPTION_MIN}-${DESCRIPTION_MAX}): ${description}`);
    // /changelog clips its newest entry's title at a word end on purpose
    // (changelogDescription, held by two-products-are-named-as-two.test.ts).
    if (/…$|\.\.\.$/.test(description) && path !== "/changelog") out.push(`description is cut: ${description}`);
    const bad = unbackedFigures(description, text, { keys: path });
    if (bad.length) out.push(`description states ${bad.join(", ")}, which the page does not print: ${description}`);
  }
  const h1 = h1Count(body);
  if (h1 !== 1) out.push(`${h1} <h1> elements`);
  return out;
}

/** Heads two or more pages share: [line, paths] for each repeated title or description. */
export function sharedHeads(pages, key) {
  const by = new Map();
  for (const [path, html] of pages) {
    const v = headOf(html)[key];
    if (!v) continue;
    by.set(v, [...(by.get(v) ?? []), path]);
  }
  return [...by.entries()].filter(([, paths]) => paths.length > 1);
}
