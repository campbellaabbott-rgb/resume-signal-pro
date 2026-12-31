/**
 * THE APPLY LINK, FETCHED UNDER THE FENCE, WITH EVERY HOP WRITTEN DOWN
 * (self-post R2; design §4 A4/A7/A9, review H4 and L5).
 *
 * The checks engine (R3) reads an `ApplyFetch`: the chain of URLs the link
 * went through (HTTP redirects, a `<meta http-equiv=refresh>` and an inline
 * `location=` redirect all count as hops), the final status, the visible text
 * and the form fields of the final page, and whether a browser and the board's
 * fetcher were shown materially different pages (cloaking). This file gathers
 * exactly that, and nothing it gathers is trusted to be safe: R3 judges it.
 *
 * THE FENCE (mirrors fetch-job-posting/net-guard.ts, whose address rules are
 * imported from the byte-identical copy beside this file):
 *   - every hop is https on 443, no userinfo, no IP literal, no local-only
 *     name (./hosts.ts checkFetchUrl);
 *   - the name is resolved before the request and again after its headers
 *     arrive, and EVERY address must be public unicast (isPublicAddress); a
 *     name that turns private between the two looks (DNS rebinding) gets
 *     nothing read;
 *   - redirects are never followed by the runtime (redirect: "manual"); each
 *     Location is a new hop held to the same rules, at most MAX_HOPS in all;
 *   - one deadline covers every lookup, header and body byte; bodies are capped.
 * Never throws.
 */
import { isPublicAddress, type Resolver } from "./net-guard.ts";
import { checkFetchUrl } from "./hosts.ts";
import { hamming, simhash64 } from "../checks/similar.ts";
import { nameKey } from "../checks/normalize.ts";
import type { ApplyFetch } from "../checks/types.ts";

export const BOARD_UA = "ResumeBoosterJobFetcher/1.0 (+https://resumebooster.work)";
export const BROWSER_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
/** Redirects plus page redirects, after the first request. */
export const MAX_HOPS = 4;
export const CHAIN_DEADLINE_MS = 8_000;
export const CHAIN_MAX_BYTES = 1_500_000;
export const PAGE_TEXT_MAX = 50_000;
/** Simhash bits two renderings of one page may differ by before they read as two pages. */
export const CLOAK_HAMMING = 18;

export type FetchFn = (url: string, init: RequestInit) => Promise<Response>;
export interface ChainDeps {
  fetch: FetchFn;
  resolve: Resolver;
  deadlineMs?: number;
  maxBytes?: number;
}

export interface ChainResult {
  ok: boolean;
  status?: number;
  chain: string[];
  finalUrl?: string;
  contentType?: string;
  body?: string;
  error?: string;
}

class Stop extends Error {
  constructor(readonly reason: string, readonly status?: number) { super(reason); }
}

async function publicOnly(host: string, deps: ChainDeps, deadline: number, signal: AbortSignal): Promise<void> {
  const left = deadline - Date.now();
  if (left <= 0) throw new Stop("timeout");
  let timer: ReturnType<typeof setTimeout> | undefined;
  let addrs: string[];
  try {
    const asked = deps.resolve(host, signal);
    asked.catch(() => {});
    const late = new Promise<"timeout">((r) => { timer = setTimeout(() => r("timeout"), left); });
    const got = await Promise.race([asked, late]);
    if (got === "timeout") throw new Stop("timeout");
    addrs = got;
  } catch (e) {
    if (e instanceof Stop) throw e;
    throw new Stop("dns_failed");
  } finally {
    clearTimeout(timer);
  }
  if (!addrs.length) throw new Stop("dns_failed");
  if (!addrs.every(isPublicAddress)) throw new Stop("blocked_address");
}

async function readCapped(res: Response, maxBytes: number, deadline: number): Promise<string> {
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await res.body?.cancel().catch(() => {});
    throw new Stop("too_large");
  }
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const left = deadline - Date.now();
      if (left <= 0) throw new Stop("timeout");
      let timer: ReturnType<typeof setTimeout> | undefined;
      const tick = new Promise<"timeout">((r) => { timer = setTimeout(() => r("timeout"), left); });
      const next = await Promise.race([reader.read(), tick]).finally(() => clearTimeout(timer));
      if (next === "timeout") throw new Stop("timeout");
      if (next.done) break;
      total += next.value.byteLength;
      if (total > maxBytes) throw new Stop("too_large");
      chunks.push(next.value);
    }
  } catch (e) {
    await reader.cancel().catch(() => {});
    if (e instanceof Stop) throw e;
    throw new Stop("fetch_failed");
  }
  const all = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { all.set(c, at); at += c.byteLength; }
  return new TextDecoder("utf-8").decode(all);
}

/** A page redirect in the body: `<meta http-equiv="refresh" content="0; url=…">`, or an inline `location = "…"`. */
export function pageRedirect(html: string, base: string): string | null {
  const head = html.slice(0, 200_000);
  const meta = /<meta[^>]+http-equiv\s*=\s*["']?refresh["']?[^>]*>/i.exec(head);
  const candidates: string[] = [];
  if (meta) {
    const c = /content\s*=\s*["']([^"']*)["']/i.exec(meta[0]);
    const u = c && /url\s*=\s*['"]?([^'";\s]+)/i.exec(c[1]);
    if (u) candidates.push(u[1]);
  }
  const js = /(?:window\.|document\.|top\.|self\.)?location(?:\.href)?\s*=\s*["']([^"']+)["']|location\.(?:replace|assign)\(\s*["']([^"']+)["']\s*\)/i.exec(head);
  if (js) candidates.push(js[1] ?? js[2]);
  for (const c of candidates) {
    try {
      const next = new URL(c.replace(/&amp;/g, "&"), base).toString();
      if (next !== base) return next;
    } catch { /* not a URL */ }
  }
  return null;
}

/** GET a URL under the fence, following redirects and page redirects by hand; every hop is in `chain`. */
export async function fetchChain(start: string, deps: ChainDeps, ua: string, accept = "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5"): Promise<ChainResult> {
  const deadline = Date.now() + (deps.deadlineMs ?? CHAIN_DEADLINE_MS);
  const maxBytes = deps.maxBytes ?? CHAIN_MAX_BYTES;
  const ctrl = new AbortController();
  const killer = setTimeout(() => ctrl.abort(), Math.max(0, deadline - Date.now()));
  const chain: string[] = [];
  try {
    let url: URL;
    try { url = new URL(start); } catch { return { ok: false, chain: [start], error: "bad_url" }; }
    for (let hop = 0; ; hop++) {
      chain.push(url.toString());
      const checked = checkFetchUrl(url);
      if (checked.ok === false) throw new Stop(checked.reason);
      await publicOnly(url.hostname, deps, deadline, ctrl.signal);
      let res: Response;
      let headersTimer: ReturnType<typeof setTimeout> | undefined;
      try {
        const late = new Promise<"timeout">((r) => { headersTimer = setTimeout(() => r("timeout"), Math.max(0, deadline - Date.now())); });
        const asked = deps.fetch(url.toString(), { method: "GET", redirect: "manual", signal: ctrl.signal, headers: { accept, "user-agent": ua } });
        asked.then((r) => { if (Date.now() >= deadline) r.body?.cancel().catch(() => {}); }, () => {});
        const got = await Promise.race([asked, late]);
        if (got === "timeout") throw new Stop("timeout");
        res = got;
      } catch (e) {
        if (e instanceof Stop) throw e;
        throw new Stop(Date.now() >= deadline ? "timeout" : "fetch_failed");
      } finally {
        clearTimeout(headersTimer);
      }
      // The rebinding check: asked again now the request has gone.
      try {
        await publicOnly(url.hostname, deps, deadline, ctrl.signal);
      } catch (e) {
        await res.body?.cancel().catch(() => {});
        throw e;
      }
      if ([301, 302, 303, 307, 308].includes(res.status)) {
        await res.body?.cancel().catch(() => {});
        const loc = res.headers.get("location");
        if (!loc) throw new Stop("http_error", res.status);
        if (hop >= MAX_HOPS) throw new Stop("too_many_redirects");
        try { url = new URL(loc, url); } catch { throw new Stop("bad_url"); }
        continue;
      }
      if (res.status < 200 || res.status >= 300) {
        await res.body?.cancel().catch(() => {});
        return { ok: false, status: res.status, chain, finalUrl: url.toString(), error: "http_error" };
      }
      const contentType = res.headers.get("content-type") ?? "";
      const body = await readCapped(res, maxBytes, deadline);
      const next = /html|xml|text\/plain|^$/i.test(contentType) ? pageRedirect(body, url.toString()) : null;
      if (next) {
        if (hop >= MAX_HOPS) throw new Stop("too_many_redirects");
        try { url = new URL(next); } catch { throw new Stop("bad_url"); }
        continue;
      }
      return { ok: true, status: res.status, chain, finalUrl: url.toString(), contentType, body };
    }
  } catch (e) {
    const s = e instanceof Stop ? e : new Stop("fetch_failed");
    return { ok: false, chain, ...(s.status ? { status: s.status } : {}), error: s.reason };
  } finally {
    clearTimeout(killer);
  }
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
  if (e[0] === "#") {
    const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : " ";
  }
  return ENTITIES[e.toLowerCase()] ?? m;
});

/** The visible text of an HTML page (scripts, styles and comments dropped), ≤ PAGE_TEXT_MAX chars. */
export function visibleText(html: string): string {
  const t = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|template|svg)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr|section|article)>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  return decode(t).replace(/[ \t\r\f\v]+/g, " ").replace(/\s*\n\s*/g, "\n").trim().slice(0, PAGE_TEXT_MAX);
}

/** name / id / placeholder / aria-label of every form field, and every label's text (A9 reads these). */
export function formFields(html: string): string[] {
  const out = new Set<string>();
  for (const m of html.matchAll(/<(input|select|textarea)\b([^>]*)>/gi)) {
    for (const a of m[2].matchAll(/\b(name|id|placeholder|aria-label)\s*=\s*["']([^"']{1,120})["']/gi)) out.add(decode(a[2]).trim());
    if (out.size >= 200) break;
  }
  for (const m of html.matchAll(/<label\b[^>]*>([\s\S]{0,400}?)<\/label>/gi)) {
    const t = visibleText(m[1]).slice(0, 120);
    if (t) out.add(t);
    if (out.size >= 200) break;
  }
  return [...out].filter(Boolean).slice(0, 200);
}

const hostOf = (u?: string) => { try { return u ? new URL(u).hostname.toLowerCase() : ""; } catch { return ""; } };

/**
 * The apply page as the checks read it: fetched with the board's user agent
 * and with a browser's, in parallel. `cloaked` when one rendering answered and
 * the other did not, they ended on different hosts, or their visible texts
 * differ by more than CLOAK_HAMMING simhash bits.
 */
export async function applyFetch(applyUrl: string, deps: ChainDeps): Promise<ApplyFetch> {
  const [board, browser] = await Promise.all([fetchChain(applyUrl, deps, BOARD_UA), fetchChain(applyUrl, deps, BROWSER_UA)]);
  const text = board.ok && board.body !== undefined ? visibleText(board.body) : undefined;
  const textB = browser.ok && browser.body !== undefined ? visibleText(browser.body) : undefined;
  let cloaked = false;
  if (board.ok !== browser.ok) cloaked = true;
  else if (board.ok && browser.ok) {
    if (hostOf(board.finalUrl) !== hostOf(browser.finalUrl)) cloaked = true;
    else if (text !== undefined && textB !== undefined && (text.length > 200 || textB.length > 200)) {
      cloaked = hamming(simhash64(text), simhash64(textB)) > CLOAK_HAMMING;
    }
  }
  return {
    requested: applyUrl,
    ok: board.ok,
    ...(board.status !== undefined ? { httpStatus: board.status } : {}),
    chain: board.chain.length ? board.chain : [applyUrl],
    ...(text !== undefined ? { pageText: text } : {}),
    ...(board.ok && board.body !== undefined ? { formFields: formFields(board.body) } : {}),
    cloaked,
    ...(board.error ? { error: board.error } : {}),
  };
}

/** N1: the employer's homepage resolves and names it. Tries the apex, then www. */
export async function homepageFacts(domain: string, displayName: string, deps: ChainDeps): Promise<{ resolved: boolean; mentionsName: boolean }> {
  for (const u of [`https://${domain}/`, `https://www.${domain}/`]) {
    const r = await fetchChain(u, { ...deps, deadlineMs: 6_000, maxBytes: 1_000_000 }, BROWSER_UA);
    if (!r.ok || r.body === undefined) continue;
    const page = nameKey(`${visibleText(r.body)} ${(/<title[^>]*>([\s\S]{0,300}?)<\/title>/i.exec(r.body)?.[1] ?? "")}`);
    const want = nameKey(displayName);
    return { resolved: true, mentionsName: !!want && page.includes(want) };
  }
  return { resolved: false, mentionsName: false };
}

/**
 * The domain's registration date from RDAP (rdap.org, no key; it redirects to
 * the registry's own RDAP server). null when RDAP answered without one or could
 * not be read: the checks treat unknown age as a reason for review (T1).
 */
export async function rdapCreated(domain: string, deps: ChainDeps): Promise<string | null> {
  const r = await fetchChain(`https://rdap.org/domain/${encodeURIComponent(domain)}`, { ...deps, deadlineMs: 6_000, maxBytes: 300_000 }, BOARD_UA, "application/rdap+json, application/json;q=0.9");
  if (!r.ok || !r.body) return null;
  try {
    const j = JSON.parse(r.body) as { events?: Array<{ eventAction?: string; eventDate?: string }> };
    const ev = (j.events ?? []).find((e) => String(e.eventAction ?? "").toLowerCase() === "registration");
    const t = Date.parse(String(ev?.eventDate ?? ""));
    return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : null;
  } catch {
    return null;
  }
}
