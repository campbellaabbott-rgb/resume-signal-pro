// Recruitee's career site, the read for after its keyless offers API ends (free jobs search R9-A).
// Rationale: docs/job-board-index-notes.md#n2070
//
// No fetch and no database of its own: index.ts hands in its bounded fetch and
// its client. Every page shape this does not know THROWS: a page read short, or
// with ids it cannot map, would feed the id-diff prune and the closure log, so a
// doubtful page fails the board for the visit and its rows stay as they are.
import type { MetaDb } from "./abuse-guards.ts";
import { safeIso } from "./normalize.ts";

/** The API's own deadline (docs.recruitee.com, read 2026-12-31): calls without a token answer 401 from this day. */
export const RECRUITEE_API_ENDS_AT = Date.parse("2027-02-10T00:00:00Z");
/** Every board reads its career page from this day, a week before the API's end. */
export const RECRUITEE_PAGE_FROM = Date.parse("2027-02-03T00:00:00Z");
/** The API's answers that mean the keyless read is gone (not a failed board): the career page is read instead, that visit. */
export const API_GONE_STATUS: ReadonlySet<number> = new Set([401, 410]);
/** The app's state sits in one attribute near the top of the page. */
export const PROPS_MARK = 'data-component="PublicApp" data-props="';
/** The mark must appear inside this many bytes; past it the page is not the one we know. */
export const PROPS_HEAD_BYTES = 1_000_000;
/** An offer page's JobPosting JSON-LD sits in its head (63 KB into a 929 KB page). */
export const DATE_HEAD_BYTES = 1_000_000;
/** New offers dated per board per visit, one offer page each; the rest wait for a later visit, never dated today. */
export const DATE_READS_PER_BOARD = 10;
export const DATE_READ_WIDTH = 3;
/** An aged offer's date is read again this long after it was recorded, in case the employer re-published it. */
export const DATE_RECHECK_MS = 14 * 86_400_000;
/** Until this day a career-page reading of a stored row's place is patched but not logged as the employer's edit:
 *  the API wrote a free-text place on some offers ("Homeoffice", 4 of 726 read 2026-12-31) the page does not carry. */
export const PAGE_READING_SETTLES_AT = Date.parse("2027-03-01T00:00:00Z");
/** The shadow check's meta row (job_board_meta.k): API ids against the career page's, one board at a time. */
export const PARITY_KEY = "recruitee_page_parity";
export const PARITY_EVERY_MS = 15 * 60_000;

const OVERSIZE = "OVERSIZE_BODY";
const enc = new TextEncoder();
const MARK_BYTES = enc.encode(PROPS_MARK);

function findBytes(hay: Uint8Array, needle: Uint8Array, from = 0): number {
  const first = needle[0];
  for (let i = hay.indexOf(first, from); i >= 0 && i + needle.length <= hay.length; i = hay.indexOf(first, i + 1)) {
    let k = 1;
    while (k < needle.length && hay[i + k] === needle[k]) k++;
    if (k === needle.length) return i;
  }
  return -1;
}

/**
 * The PublicApp data-props attribute, read off the stream and the rest of the page never read: the
 * body is cancelled the moment the attribute closes (an unread body left open held the isolate's
 * transport, project_slice_death_dossier). Past `maxBytes` read in all, the page is a deferral (OVERSIZE).
 */
export async function readPropsAttr(body: ReadableStream<Uint8Array>, maxBytes: number): Promise<string> {
  const reader = body.getReader();
  let seen = 0;
  let carry = new Uint8Array(0); // the head's last bytes, so a mark split across chunks is found
  const parts: Uint8Array[] = [];
  let inAttr = false;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value || value.length === 0) continue;
      seen += value.length;
      if (seen > maxBytes) throw new Error(`${OVERSIZE} page ${seen} > ${maxBytes}`); // index.ts names it "(career page)": no streamed form
      let chunk = value;
      if (!inAttr) {
        const hay = new Uint8Array(carry.length + chunk.length);
        hay.set(carry);
        hay.set(chunk, carry.length);
        const at = findBytes(hay, MARK_BYTES);
        if (at < 0) {
          if (seen > PROPS_HEAD_BYTES) throw new Error("recruitee page: no PublicApp data-props in the page head");
          carry = hay.slice(Math.max(0, hay.length - MARK_BYTES.length + 1));
          continue;
        }
        inAttr = true;
        chunk = hay.subarray(at + MARK_BYTES.length);
      }
      const q = chunk.indexOf(34); // the attribute's closing quote: inside it every quote is &quot;
      if (q < 0) { parts.push(chunk.slice()); continue; }
      parts.push(chunk.slice(0, q));
      let n = 0;
      for (const p of parts) n += p.length;
      const all = new Uint8Array(n);
      let o = 0;
      for (const p of parts) { all.set(p, o); o += p.length; }
      return new TextDecoder().decode(all);
    }
    throw new Error(inAttr ? "recruitee page: the page ended inside data-props (truncated)" : "recruitee page: no PublicApp data-props");
  } finally {
    reader.cancel().catch(() => {});
  }
}

/** An HTML attribute's text: the named and numeric references a page writes, &amp; last. */
export function decodeAttr(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

type J = Record<string, unknown>;
const obj = (v: unknown): J | null => (v && typeof v === "object" && !Array.isArray(v) ? v as J : null);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);
const num = (v: unknown): string | null => (typeof v === "number" && Number.isFinite(v) ? String(v) : str(v));

/** The API offer's fields normalizeRecruitee and the description harvest read, as the career page states them. */
export interface PageOffer {
  id: number | string;
  slug: string;
  title: string | null;
  department: string | null;
  city: string | null;
  country: string | null;
  location: string;
  remote: boolean | null;
  hybrid: boolean | null;
  on_site: boolean | null;
  employment_type_code: string | null;
  salary: { min: string | null; max: string | null; period: string | null; currency: string | null } | null;
  published_at: string | null;
  description: string | null;
  requirements: string | null;
}

/**
 * The published offers of a page's data-props, in the API's shape. The posting id is the offer's
 * `externalId`, which equals the API offer id (round 8: 212/212); the page's own `id` never does and is
 * never used. An offer with no usable externalId or slug fails the whole page.
 */
export function offersFromProps(propsJson: string): PageOffer[] {
  const props = obj(JSON.parse(propsJson));
  const app = obj(props?.appConfig);
  if (!app) throw new Error("recruitee page: data-props has no appConfig");
  const raw = app.offers;
  if (!Array.isArray(raw)) throw new Error("recruitee page: appConfig has no offers list");
  const depts = new Map<string, J>();
  for (const d of Array.isArray(app.departments) ? app.departments : []) {
    const dj = obj(d);
    if (dj && dj.id != null) depts.set(String(dj.id), dj);
  }
  // The API names a department and a country in the company's own language (the site's), not the offer's.
  const siteLang = str(obj(app.site)?.primaryLangCode);
  const places = new Map<string, J>();
  for (const l of Array.isArray(app.locations) ? app.locations : []) {
    const lj = obj(l);
    if (lj && lj.id != null) places.set(String(lj.id), lj);
  }
  const out: PageOffer[] = [];
  for (const r of raw) {
    const o = obj(r);
    if (!o) throw new Error("recruitee page: an offer is not an object");
    if (o.status !== "published") continue;
    const ext = o.externalId;
    if (!((typeof ext === "number" && Number.isInteger(ext) && ext > 0) || (typeof ext === "string" && /^\d+$/.test(ext)))) {
      throw new Error("recruitee page: a published offer carries no externalId");
    }
    const slug = str(o.slug);
    if (!slug) throw new Error("recruitee page: a published offer carries no slug");
    const trs = obj(o.translations) ?? {};
    const lang = str(o.primaryLangCode);
    const tr = obj(lang ? trs[lang] : null) ?? obj(Object.values(trs)[0]) ?? {};
    const dj = o.departmentId != null ? depts.get(String(o.departmentId)) : undefined;
    const dtrs = obj(dj?.translations) ?? {};
    const dtr = obj(siteLang ? dtrs[siteLang] : null) ?? obj(lang ? dtrs[lang] : null) ?? obj(Object.values(dtrs)[0]);
    const city = str(o.city);
    // The offer's own place among its locations (the one whose city is the offer's), in the site's language.
    const at = (Array.isArray(o.locationIds) ? o.locationIds : []).map((id) => places.get(String(id)))
      .find((l) => l && str(l.countryCode) === str(o.countryCode) && Object.values(obj(l.translations) ?? {}).some((t) => str(obj(t)?.city) === city));
    const sitePlace = obj(obj(at?.translations)?.[siteLang ?? ""]);
    const country = str(sitePlace?.country) ?? str(tr.country);
    const state = sitePlace ? str(sitePlace.state) : str(tr.state);
    const sal = obj(o.salary);
    out.push({
      id: String(Number(ext)),
      slug,
      title: str(tr.title),
      department: str(dtr?.name),
      city,
      country,
      // The API's location: city, state, country, each when stated.
      location: [city, state, country].filter(Boolean).join(", "),
      remote: typeof o.remote === "boolean" ? o.remote : null,
      hybrid: typeof o.hybrid === "boolean" ? o.hybrid : null,
      on_site: typeof o.onSite === "boolean" ? o.onSite : null,
      employment_type_code: str(o.employmentType),
      salary: sal ? { min: num(sal.min), max: num(sal.max), period: str(sal.period), currency: str(sal.currency) } : null,
      published_at: null,
      description: str(tr.descriptionHtml),
      requirements: str(tr.requirementsHtml),
    });
  }
  return out;
}

/** An offer page's JobPosting datePosted, or null when the page states none. */
export function jobPostingDate(html: string): string | null {
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let d: unknown;
    try { d = JSON.parse(m[1]); } catch { continue; }
    for (const x of Array.isArray(d) ? d : [d]) {
      const j = obj(x);
      if (j && j["@type"] === "JobPosting") return str(j.datePosted);
    }
  }
  return null;
}

/** The head of an offer page, up to the end of its JSON-LD, the rest never read. */
export async function readOfferHead(body: ReadableStream<Uint8Array>, maxBytes = DATE_HEAD_BYTES): Promise<string> {
  const reader = body.getReader();
  const dec = new TextDecoder();
  let text = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return text;
      text += dec.decode(value, { stream: true });
      // To the end of the JSON-LD block that is a JobPosting (a page may put a WebSite node first).
      if (jobPostingDate(text) !== null || /"@type"\s*:\s*"JobPosting"[\s\S]*?<\/script>/.test(text)) return text;
      if (text.length > maxBytes) return text;
    }
  } finally {
    reader.cancel().catch(() => {});
  }
}

export interface StoredDate { posted_at: string | null }
export interface TombDate { posted_at: string | null; aged_at?: string | null }

/**
 * Where each offer's date comes from. A stored row keeps the date it was stored with (never
 * re-stamped). An offer the ingest aged out has its tombstone's date. Everything else is `need`:
 * an offer page read for it, newest offers first (highest id), then aged offers due a recheck.
 */
export function planDates(
  ids: readonly string[],
  stored: ReadonlyMap<string, StoredDate>,
  tombs: ReadonlyMap<string, TombDate>,
  memo: ReadonlyMap<string, string>,
  now: number,
): { dated: Map<string, string | null>; need: string[]; recheck: string[] } {
  const dated = new Map<string, string | null>();
  const fresh: string[] = [];
  const recheck: string[] = [];
  for (const id of ids) {
    const s = stored.get(id);
    if (s) { dated.set(id, s.posted_at); continue; }
    const t = tombs.get(id);
    if (t && typeof t.posted_at === "string") {
      dated.set(id, t.posted_at);
      const at = Date.parse(String(t.aged_at ?? ""));
      if (!(now - at < DATE_RECHECK_MS)) recheck.push(id);
      continue;
    }
    const m = memo.get(id);
    if (m) { dated.set(id, m); continue; }
    fresh.push(id);
  }
  const tail = (id: string) => Number(id.slice(id.lastIndexOf(":") + 1)) || 0;
  fresh.sort((a, b) => tail(b) - tail(a));
  recheck.sort((a, b) => tail(b) - tail(a));
  return { dated, need: fresh, recheck };
}

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
const discard = (r: Response | null | undefined) => {
  try { void r?.body?.cancel().catch(() => {}); } catch { /* consumed or no body */ }
};

/** A board's career page, its published offers in the API's shape. `get` (index.ts's gated fetch) bounds the transfer; maxBytes bounds the read. */
export async function readCareerPage(token: string, get: Fetch, maxBytes: number): Promise<PageOffer[]> {
  const res = await get(`https://${token}.recruitee.com/`, { headers: { accept: "text/html" } });
  if (!res.ok || !res.body) { discard(res); throw new Error(`HTTP ${res.status}`); }
  return offersFromProps(decodeAttr(await readPropsAttr(res.body, maxBytes)));
}

/** One offer page's date; stop = the host refused (a 429, 403 or 503 ends this board's date reads for the visit). */
export async function readOfferDate(token: string, slug: string, get: Fetch): Promise<{ date: string | null; stop: boolean }> {
  const res = await get(`https://${token}.recruitee.com/o/${slug}`, { headers: { accept: "text/html" } });
  if (res.status === 429 || res.status === 403 || res.status === 503) { discard(res); return { date: null, stop: true }; }
  if (!res.ok || !res.body) { discard(res); return { date: null, stop: false }; }
  return { date: safeIso(jobPostingDate(await readOfferHead(res.body))), stop: false };
}

/** Dates read off offer pages in this isolate, so a failed write never costs a second read. */
const MEMO = new Map<string, string>();
/** Offer pages that gave no date, and when: tried again only after NO_DATE_MS, and after every untried offer. */
const NO_DATE = new Map<string, number>();
export const NO_DATE_MS = 6 * 3_600_000;
const MEMO_CAP = 5_000;
const remember = (m: Map<string, unknown>, k: string, v: unknown, cap: number) => {
  if (m.size >= cap) m.delete(m.keys().next().value as string);
  m.set(k, v);
};

/**
 * Each listed offer's date, or no entry when it has none yet (that offer is left out of the visit,
 * never dated today). Reads the board's stored rows and the tombstones of its unstored ids; any read
 * error throws, so the visit fails rather than guessing.
 */
export async function datesFor(token: string, offers: readonly PageOffer[], db: MetaDb, get: Fetch, cutoffMs: number, now = Date.now()): Promise<Map<string, string | null>> {
  const idOf = (o: PageOffer) => `recruitee:${token}:${o.id}`;
  const ids = offers.map(idOf);
  const stored = new Map<string, StoredDate>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("job_board_postings").select("id,posted_at").eq("company_token", token).eq("source", "recruitee").order("id").range(from, from + 999);
    if (error) throw new Error(`recruitee dates: stored rows unread (${String(error.message ?? error).slice(0, 80)})`);
    for (const r of (data ?? []) as Array<{ id: string; posted_at: string | null }>) stored.set(String(r.id), { posted_at: r.posted_at ?? null });
    if (!data || data.length < 1000) break;
  }
  // A page listing no offer while rows are stored is not trusted as an emptied board: the visit fails, the rows stay (they age out).
  if (offers.length === 0 && stored.size > 0) throw new Error(`recruitee page: no offer listed while ${stored.size} row(s) are stored`);
  const unstored = ids.filter((id) => !stored.has(id));
  const tombs = new Map<string, TombDate>();
  for (let i = 0; i < unstored.length; i += 200) {
    const { data, error } = await db.from("job_board_aged_out").select("id,posted_at,aged_at").in("id", unstored.slice(i, i + 200));
    if (error) throw new Error(`recruitee dates: tombstones unread (${String(error.message ?? error).slice(0, 80)})`);
    for (const t of (data ?? []) as Array<{ id: string } & TombDate>) tombs.set(String(t.id), t);
  }
  const plan = planDates(ids, stored, tombs, MEMO, now);
  const rechecking = new Set(plan.recheck);
  const failedLately = (id: string) => now - (NO_DATE.get(id) ?? -Infinity) < NO_DATE_MS;
  const untried = plan.need.filter((id) => !NO_DATE.has(id));
  const retry = plan.need.filter((id) => NO_DATE.has(id) && !failedLately(id));
  const todo = [...untried, ...plan.recheck, ...retry].slice(0, DATE_READS_PER_BOARD);
  const slug = new Map(offers.map((o) => [idOf(o), o.slug]));
  const stillOld: string[] = [];
  let stop = false;
  for (let i = 0; i < todo.length && !stop; i += DATE_READ_WIDTH) {
    const batch = todo.slice(i, i + DATE_READ_WIDTH);
    const got = await Promise.all(batch.map((id) => readOfferDate(token, slug.get(id) ?? "", get).catch(() => ({ date: null, stop: false }))));
    batch.forEach((id, k) => {
      const g = got[k];
      if (g.stop) stop = true;
      if (!g.date) { if (!g.stop) remember(NO_DATE, id, now, MEMO_CAP); return; }
      NO_DATE.delete(id);
      plan.dated.set(id, g.date);
      remember(MEMO, id, g.date, MEMO_CAP);
      if (rechecking.has(id) && Date.parse(g.date) < cutoffMs) stillOld.push(id);
    });
  }
  // A recheck that found the same aged date: its tombstone's stamp moves, so it is not read again for a fortnight.
  if (stillOld.length) {
    const { error } = await db.from("job_board_aged_out").update({ aged_at: new Date(now).toISOString() }).in("id", stillOld);
    if (error) console.warn(`[JOB-BOARD] recruitee:${token}: recheck stamp not written (reads again next visit):`, String(error.message ?? error).slice(0, 80));
  }
  return plan.dated;
}

/** Unstored ids this isolate knows carry a tombstone. */
const TOMBED = new Map<string, true>();
const TOMBED_CAP = 20_000;

/**
 * An offer the feed dates before the window that we never stored gets a tombstone with that date, so the
 * career page never spends an offer-page read on it. Never a stored row: its exit is the ingest's to log.
 */
export async function tombUnstoredAged(db: MetaDb, token: string, aged: ReadonlyArray<readonly [string, string]>): Promise<number> {
  const todo = aged.filter(([id]) => !TOMBED.has(id)).slice(0, 1000);
  if (!todo.length) return 0;
  const have = new Set<string>();
  for (let i = 0; i < todo.length; i += 200) {
    const { data, error } = await db.from("job_board_aged_out").select("id").in("id", todo.slice(i, i + 200).map(([id]) => id));
    if (error) throw new Error(String(error.message ?? error).slice(0, 80));
    for (const r of (data ?? []) as Array<{ id: string }>) have.add(String(r.id));
  }
  const rows = todo.filter(([id]) => !have.has(id)).map(([id, posted_at]) => ({ id, source: "recruitee", company_token: token, posted_at }));
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await db.from("job_board_aged_out").upsert(rows.slice(i, i + 500), { onConflict: "id", ignoreDuplicates: true });
    if (error) throw new Error(String(error.message ?? error).slice(0, 80));
  }
  for (const [id] of todo) remember(TOMBED, id, true, TOMBED_CAP);
  return rows.length;
}

export interface ParityRow { token: string; at: string; api?: number; page?: number; apiOnly?: string[]; pageOnly?: string[]; unread?: string }
export interface Parity { checked: number; same: number; differ: number; unread: number; since: string; last: ParityRow[] }

/** One board's API offer ids against its career page's (first three of each side's extras kept). */
export function parityRow(token: string, apiOffers: ReadonlyArray<{ id?: unknown }>, page: readonly PageOffer[], at: string): ParityRow {
  const a = new Set(apiOffers.map((o) => String(o.id)));
  const p = new Set(page.map((o) => String(o.id)));
  return { token, at, api: a.size, page: p.size, apiOnly: [...a].filter((x) => !p.has(x)).slice(0, 3), pageOnly: [...p].filter((x) => !a.has(x)).slice(0, 3) };
}

export function foldParity(prev: unknown, row: ParityRow): Parity {
  const o = obj(prev);
  const n = (k: string) => (typeof o?.[k] === "number" ? o[k] as number : 0);
  const differs = !row.unread && ((row.apiOnly?.length ?? 0) > 0 || (row.pageOnly?.length ?? 0) > 0);
  return {
    checked: n("checked") + 1,
    same: n("same") + (row.unread || differs ? 0 : 1),
    differ: n("differ") + (differs ? 1 : 0),
    unread: n("unread") + (row.unread ? 1 : 0),
    since: str(o?.since) ?? row.at,
    last: [row, ...(Array.isArray(o?.last) ? o.last as ParityRow[] : [])].slice(0, 20),
  };
}
