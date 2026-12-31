// One Recruitee offer's form, from its own offer page, the API as fallback (free jobs search R11). docs/shared-notes.md#s1123

/** The keyless API's last day (calls without a token answer 401 from this day). */
export const RECRUITEE_API_ENDS_AT = Date.parse("2027-02-10T00:00:00Z");
/** The API answers that mean the keyless read is gone. */
export const RECRUITEE_API_GONE: ReadonlySet<number> = new Set([401, 410]);
/** A Recruitee tenant is a plain subdomain label. */
export const RECRUITEE_TENANT = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
/** The PublicApp mark and the offer key inside its entity-encoded props. */
const PROPS_MARK = 'data-component="PublicApp" data-props="';
const OFFER_KEY = "&quot;offer&quot;:{";
/** The most of an offer page read: the offer closed by 393 KB on every page measured (the page itself is up to 2.3 MB). */
export const OFFER_PAGE_MAX_BYTES = 1_500_000;
const SLUG = /^[A-Za-z0-9._~-]{1,200}$/;

/** The offer in the API's own field names: what both form readers already map. */
export interface RecruiteeOffer {
  id: string;
  slug: string;
  title: string | null;
  description: string | null;
  requirements: string | null;
  open_questions: Array<{ body: string; kind: string; required: boolean; position: number; open_question_options: Array<{ body: string }> }>;
  options_cv: string;
  options_cover_letter: string;
  options_photo: string;
}

export type OfferFetch = (url: string, init?: RequestInit) => Promise<Response>;

/** The offer's slug, when the posting link is this tenant's own /o/{slug} page. */
export function offerSlugOf(token: string, applyUrl: string | null | undefined): string | null {
  if (!RECRUITEE_TENANT.test(token)) return null;
  let u: URL;
  try { u = new URL(String(applyUrl ?? "")); } catch { return null; }
  if (u.protocol !== "https:" || u.hostname.toLowerCase() !== `${token.toLowerCase()}.recruitee.com` || u.port || u.username || u.password) return null;
  const seg = u.pathname.split("/").filter(Boolean);
  return seg[0] === "o" && seg[1] && SLUG.test(seg[1]) ? seg[1] : null;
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

/** Where a scan of entity-encoded JSON stands: kept between chunks, so each chunk is scanned once. */
export type ScanState = { i: number; depth: number; inStr: boolean };

/**
 * Where the object opened at state.i (its "{") closes in entity-encoded JSON, or -1 while it has not; the state then
 * stands where the scan stopped, before any reference the text cuts off. Inside a string every quote is &quot; and an
 * escaped one is \&quot;; braces are never encoded.
 */
export function scanObject(raw: string, st: ScanState): number {
  for (let i = st.i; i < raw.length;) {
    const c = raw[i];
    if (st.inStr && c === "\\") {
      // An escape takes the next character, or the whole reference that spells it.
      const n = raw[i + 1];
      if (n === undefined) { st.i = i; return -1; }
      if (n === "&") {
        const semi = raw.indexOf(";", i + 2);
        if (semi < 0) { st.i = i; return -1; }
        i = semi + 1;
      } else i += 2;
      continue;
    }
    if (c === "&") {
      if (raw.length - i < 6 && "&quot;".startsWith(raw.slice(i))) { st.i = i; return -1; }
      if (raw.startsWith("&quot;", i)) { st.inStr = !st.inStr; i += 6; continue; }
    }
    if (!st.inStr) {
      if (c === "{") st.depth++;
      else if (c === "}" && --st.depth === 0) { st.i = i + 1; return i + 1; }
    }
    i++;
  }
  st.i = raw.length;
  return -1;
}

/** scanObject from a fresh state: where the object opened at `open` closes, or -1. */
export function objectEnd(raw: string, open: number): number {
  return scanObject(raw, { i: open, depth: 0, inStr: false });
}

/** appConfig.offer's entity-encoded text, read off the stream; null on a page this does not know. */
export async function readOfferProps(body: ReadableStream<Uint8Array>, maxBytes = OFFER_PAGE_MAX_BYTES): Promise<string | null> {
  const reader = body.getReader();
  const dec = new TextDecoder();
  let text = "";
  let seen = 0;
  let from = -1; // where the props start, once seen
  let open = -1;
  let st: ScanState | null = null;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return null;
      if (!value?.length) continue;
      seen += value.length;
      text += dec.decode(value, { stream: true });
      if (from < 0) {
        const at = text.indexOf(PROPS_MARK);
        if (at >= 0) { from = at + PROPS_MARK.length; text = text.slice(from); from = 0; }
        else text = text.slice(-PROPS_MARK.length);
      }
      if (from >= 0) {
        const close = text.indexOf('"'); // the attribute's own closing quote: the props ended
        if (!st) {
          const k = text.indexOf(OFFER_KEY);
          if (k >= 0 && (close < 0 || k < close)) { open = k + OFFER_KEY.length - 1; st = { i: open, depth: 0, inStr: false }; }
        }
        if (st) {
          const end = scanObject(close < 0 ? text : text.slice(0, close), st);
          if (end > 0) return text.slice(open, end);
        }
        if (close >= 0) return null;
      }
      if (seen > maxBytes) return null;
    }
  } finally {
    reader.cancel().catch(() => {});
  }
}

type J = Record<string, unknown>;
const obj = (v: unknown): J | null => (v && typeof v === "object" && !Array.isArray(v) ? v as J : null);
const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const setting = (v: unknown): string => (v === "required" || v === "optional" ? v : "off");

/** The page's offer in the API's field names; null when it is not the one asked for or has a shape this does not know. */
export function offerFromProps(offerJson: string, want: { id?: string | null }): RecruiteeOffer | null {
  let o: J | null;
  try { o = obj(JSON.parse(decodeAttr(offerJson))); } catch { return null; }
  if (!o) return null;
  const id = typeof o.externalId === "number" || typeof o.externalId === "string" ? String(Number(o.externalId)) : "";
  const slug = str(o.slug) ?? "";
  if (!id || id === "NaN" || !slug) return null;
  if (want.id && want.id !== id) return null;
  const lang = str(o.primaryLangCode) ?? (Array.isArray(o.langCodes) ? str(o.langCodes[0]) : null);
  const trOf = (x: J | null): J => obj(obj(x?.translations)?.[lang ?? ""]) ?? {};
  const t = trOf(o);
  const qs = Array.isArray(o.openQuestions) ? o.openQuestions : null;
  const fields = obj(o.fields);
  if (!qs || !fields) return null;
  const open_questions: RecruiteeOffer["open_questions"] = [];
  for (const raw of qs) {
    const q = obj(raw);
    if (!q) return null;
    const tq = trOf(q);
    const options = Array.isArray(tq.options) ? tq.options.filter((x): x is string => typeof x === "string") : [];
    open_questions.push({
      body: typeof tq.body === "string" ? tq.body : "",
      kind: String(q.kind ?? ""),
      required: q.required === true,
      position: typeof q.position === "number" ? q.position : 0,
      open_question_options: options.map((body) => ({ body })),
    });
  }
  // The page lists them as the employer stored them; the API, and the form, in `position` order (3 of 25 differ).
  open_questions.sort((a, b) => a.position - b.position);
  return {
    id, slug,
    title: str(t.title), description: str(t.description), requirements: str(t.requirements),
    open_questions,
    options_cv: setting(fields.cv), options_cover_letter: setting(fields.coverLetter), options_photo: setting(fields.photo),
  };
}

const discard = (r: Response | null | undefined) => {
  try { void r?.body?.cancel().catch(() => {}); } catch { /* consumed or no body */ }
};

/** A host a redirect may reach: a public DNS name, never a number, a local name or a trailing dot. */
function publicHost(h: string): boolean {
  if (!h.includes(".") || h.endsWith(".") || h.startsWith("[") || h.includes(":") || /^[\d.]+$/.test(h)) return false;
  return !/(?:^|\.)(?:localhost|local|internal|test|invalid|example|home\.arpa|lan|intranet|corp)$/i.test(h) && !/\.nip\.io$|\.sslip\.io$/i.test(h);
}

/**
 * A redirect the reader follows, once: https, the default port, no credentials, a public name, and a path `path`
 * accepts: an offer page /o/{any slug} (a tenant on its own domain, or a renamed slug: the offer is matched by its id),
 * or the same API path on a recruitee.com host.
 */
function redirectTo(location: string | null, base: string, path: (to: URL) => boolean): string | null {
  let to: URL;
  try { to = new URL(location ?? "", base); } catch { return null; }
  if (to.protocol !== "https:" || to.username || to.password || (to.port !== "" && to.port !== "443")) return null;
  return publicHost(to.hostname.toLowerCase()) && path(to) ? to.toString() : null;
}
const offerPath = (to: URL) => { const seg = to.pathname.split("/").filter(Boolean); return seg.length >= 2 && seg[0] === "o" && SLUG.test(seg[1]); };

export type OfferRead =
  | { kind: "offer"; from: "page" | "api"; offer: RecruiteeOffer }
  | { kind: "none" }
  /** The host answered 429 or 5xx, or did not answer: a later try may differ. */
  | { kind: "busy" };

/** Tenants whose keyless API answered 401 or 410 in this isolate: not asked again (job-board keeps the same per-board set). */
const API_GONE = new Set<string>();
export function recruiteeApiGone(token: string, now = Date.now()): boolean {
  return now >= RECRUITEE_API_ENDS_AT || API_GONE.has(token.toLowerCase());
}
/** Tests only. */
export function resetRecruiteeApiGone(): void { API_GONE.clear(); }

/**
 * The offer behind a posting: its own page first; the keyless API only when the page gave nothing and the API is not
 * gone. `get` must not follow redirects on its own (redirect: "manual" is sent); a fetch that throws is "busy".
 */
export async function readRecruiteeOffer(
  token: string, id: string, applyUrl: string | null | undefined, get: OfferFetch, now = Date.now(),
): Promise<OfferRead> {
  if (!RECRUITEE_TENANT.test(token) || !/^\d{1,12}$/.test(id)) return { kind: "none" };
  let busy = false;
  const slug = offerSlugOf(token, applyUrl);
  if (slug) {
    try {
      const url = `https://${token.toLowerCase()}.recruitee.com/o/${slug}`;
      let res = await get(url, { redirect: "manual", headers: { accept: "text/html" } });
      if (res.status >= 300 && res.status < 400) {
        const next = redirectTo(res.headers.get("location"), url, offerPath);
        discard(res);
        res = next ? await get(next, { redirect: "manual", headers: { accept: "text/html" } }) : res;
      }
      if (res.status === 429 || res.status >= 500) { busy = true; discard(res); }
      else if (res.status === 200 && res.body) {
        const props = await readOfferProps(res.body);
        const offer = props ? offerFromProps(props, { id }) : null;
        if (offer) return { kind: "offer", from: "page", offer };
      } else discard(res);
    } catch {
      busy = true;
    }
  }
  if (recruiteeApiGone(token, now)) return busy ? { kind: "busy" } : { kind: "none" };
  try {
    const apiUrl = `https://${token.toLowerCase()}.recruitee.com/api/offers/${id}`;
    let res = await get(apiUrl, { redirect: "manual" });
    if (res.status >= 300 && res.status < 400) {
      // The old read followed redirects (a renamed tenant): one, to the same API path on a recruitee.com host.
      const next = redirectTo(res.headers.get("location"), apiUrl, (to) => to.hostname.toLowerCase().endsWith(".recruitee.com") && to.pathname === `/api/offers/${id}`);
      discard(res);
      if (!next) return busy ? { kind: "busy" } : { kind: "none" };
      res = await get(next, { redirect: "manual" });
    }
    if (RECRUITEE_API_GONE.has(res.status)) { API_GONE.add(token.toLowerCase()); discard(res); return busy ? { kind: "busy" } : { kind: "none" }; }
    if (res.status === 429 || res.status >= 500) { discard(res); return { kind: "busy" }; }
    if (res.status !== 200) { discard(res); return busy ? { kind: "busy" } : { kind: "none" }; }
    let j: J | null;
    try { j = obj(await res.json()); } catch { return { kind: "busy" }; }
    const o = obj(j?.offer) ?? j;
    if (!o) return { kind: "none" };
    const qs = (Array.isArray(o.open_questions) ? o.open_questions : []).map(obj).filter((q): q is J => !!q);
    return {
      kind: "offer", from: "api",
      offer: {
        id, slug: str(o.slug) ?? slug ?? "",
        title: str(o.title), description: str(o.description), requirements: str(o.requirements),
        open_questions: qs.map((q) => ({
          body: typeof q.body === "string" ? q.body : "",
          kind: String(q.kind ?? ""),
          required: q.required === true,
          position: typeof q.position === "number" ? q.position : 0,
          open_question_options: (Array.isArray(q.open_question_options) ? q.open_question_options : [])
            .map(obj).filter((x): x is J => !!x).map((x) => ({ body: String(x.body ?? "") })),
        })),
        options_cv: setting(o.options_cv), options_cover_letter: setting(o.options_cover_letter), options_photo: setting(o.options_photo),
      },
    };
  } catch {
    return { kind: "busy" };
  }
}
