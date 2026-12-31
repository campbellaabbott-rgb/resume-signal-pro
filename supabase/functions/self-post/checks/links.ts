/**
 * Apply-link and description-link rules (design §4 A1-A9, review H2/H4/L5/M9). Pure: the fetch
 * (safeFetch, ≤3 redirects, meta-refresh and inline `location=` hops, two user agents) is R2/R8's
 * job; its result arrives as `ApplyFetch`. A link we cannot judge is flagged, never passed.
 */
import { ATS_HOSTS, atsTenant, CHAT_HOSTS, formHost, hostIn, hostIs, normHost, OWN_HOSTS, SHORTENER_HOSTS, USER_CONTENT_HOSTS } from "./hosts.ts";
import { foldText, nameKey } from "./normalize.ts";
import { editDistance } from "./similar.ts";
import type { ApplyFetch, Evidence, Outcome, RuleResult } from "./types.ts";

export interface ParsedLink {
  raw: string;
  url: URL | null;
  host: string;
  path: string;
  /** A1 problems: the shapes phishing links take. */
  shape: string[];
}

/** WHATWG parse (what a browser does with the href), plus the shapes A1 refuses. */
export function parseLink(raw: string): ParsedLink {
  const s = String(raw ?? "").trim();
  const shape: string[] = [];
  if (/[\u0000-\u001f\u007f\s]/.test(s)) shape.push("whitespace-or-control");
  if (/^(?:javascript|data|vbscript|file|blob):/i.test(s)) shape.push("script-scheme");
  if (/^(?:tg|whatsapp|viber|skype|sms|weixin|wechat|line|signal|sgnl|threema|wa|fb-messenger|kakaotalk):/i.test(s)) shape.push("chat-scheme");
  let url: URL | null = null;
  try { url = new URL(s); } catch { shape.push("unparseable"); }
  if (!url) return { raw: s, url, host: "", path: "", shape };
  const host = normHost(url.hostname);
  if (url.protocol !== "https:") shape.push("not-https");
  if (url.username || url.password) shape.push("userinfo");
  // A raw `@` before the path is userinfo even where a parser read it otherwise (`https://a.com\@b.com`).
  const authority = s.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "").split(/[/?#]/)[0];
  if (authority.includes("@") && !shape.includes("userinfo")) shape.push("userinfo");
  if (url.port && url.port !== "443") shape.push("port");
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.startsWith("[") || /^[0-9a-f:]+$/i.test(host) && host.includes(":")) shape.push("ip-literal");
  if (!host.includes(".")) shape.push("no-dot-host");
  if (host.split(".").some((l) => l.startsWith("xn--"))) shape.push("punycode");
  return { raw: s, url, host, path: url.pathname, shape };
}

/** Dot look-alikes written into text to dodge link detection: 。．｡ and "[.]", "(.)", "[dot]", "(dot)". */
const FRAMEWORK_NAMES = new Set(["asp.net", "ado.net", "vb.net", "dot.net", "socket.io", "node.js", "vue.js", "next.js", "three.js", "chart.js", "d3.js", "express.js", "nuxt.js", "nest.js", "ember.js", "backbone.js", "p5.js", "tf.js", "ml5.js", "sails.js", "deno.land"]);
/** Code and documentation hosts a project brief points at: shown as text, never "an off-site page". */
const DOC_HOSTS = ["github.com", "gitlab.com", "bitbucket.org", "readthedocs.io", "readthedocs.org", "npmjs.com", "pypi.org", "developer.mozilla.org", "stackoverflow.com", "huggingface.co", "kaggle.com", "arxiv.org", "wikipedia.org"];
const isDocHost = (h: string) => Boolean(hostIn(h, DOC_HOSTS)) || /^docs?\./.test(h) || /^developers?\./.test(h);
const SPACED_TLDS = "com|net|org|io|ai|app|dev|xyz|site|online|info|biz|ru|cn|ly|gg";
export function unmaskDots(t: string): string {
  return t.replace(/[\u3002\uFF0E\uFF61]/g, ".").replace(/\s?[[(](?:\.|dot)[\])]\s?/gi, ".")
    .replace(/\bhxxp(s?):/gi, "http$1:")
    // "acme-onboarding . io / start": a spaced dot before a common TLD, and a spaced slash after it.
    .replace(new RegExp(String.raw`([a-z0-9-])\s+\.\s+(${SPACED_TLDS})\b(?:\s+/\s+)?`, "gi"), (_m, a, tld) => `${a}.${tld}${/\/\s*$/.test(_m) ? "/" : ""}`);
}
/** TLDs a bare host in text is recognised by (not "node.js"). */
const TLDS = "com|net|org|io|co|ai|app|dev|info|biz|xyz|site|online|top|me|ly|gg|us|uk|in|ph|de|fr|nl|es|pt|br|ca|au|jobs|work|link|click|shop|store|live|pro|tech|cc|tk|ml|ga|cf|ru|cn|vip|club|space|website|page|today";
const BARE_HOST = new RegExp(String.raw`(?<![\w@.:/-])((?:[a-z0-9-]+\.)+(?:${TLDS}))(?![\w-])(\/[^\s<>"')\]]*)?`, "gi");

const A1_REFUSE = new Set(["whitespace-or-control", "script-scheme", "unparseable", "not-https", "userinfo", "port", "ip-literal", "no-dot-host"]);

/** Links written in a description: full URLs, `www.` hosts, and bare hosts of the A2/A3/A6 lists (`wa.me/…`, `bit.ly/…`). */
export function linksInText(text: string): { links: string[]; bareRisky: Array<{ raw: string; host: string }>; bareHosts: Array<{ raw: string; host: string; index: number }> } {
  const t = unmaskDots(String(text ?? "").normalize("NFKC").replace(/[\u200B-\u200F\u2060\uFEFF\u00AD]/g, ""));
  const linkMatches = [...t.matchAll(/\b(?:https?|ftp):\/\/?[^\s<>"')\]]+|\b(?:javascript|data|vbscript):[^\s<>"']+|\b(?:tg|whatsapp|viber|skype|weixin|sgnl|threema):\/{0,2}[a-z0-9][^\s<>"')\]]*|\bwww\.[^\s<>"')\]]+|(?<![:\w/])\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+[^\s<>"')\]]*/gi)];
  const links = linkMatches.map((m) => m[0].replace(/[.,;:!?]+$/, ""));
  const spans = linkMatches.map((m) => [m.index ?? 0, (m.index ?? 0) + m[0].length] as const);
  const inLink = (i: number) => spans.some(([a, b]) => i >= a && i < b);
  const bareRisky: Array<{ raw: string; host: string }> = [];
  const folded = foldText(t).replace(/\s*\.\s*(?=(?:me|ly|gg|co|com|gle|ee|im|to)\b)/g, ".");
  for (const m of folded.matchAll(/(?<![\w@.-])((?:[a-z0-9-]+\.)+[a-z]{2,})(?:\/[^\s<>"')\]]*)?/g)) {
    const host = m[1];
    if (hostIn(host, SHORTENER_HOSTS) || hostIn(host, CHAT_HOSTS) || formHost(host, (m[0].slice(host.length) || "/"))) bareRisky.push({ raw: m[0], host });
  }
  // Every other bare host ("acme-onboarding.io/start"), outside full links and email addresses.
  const bareHosts: Array<{ raw: string; host: string; index: number }> = [];
  for (const m of t.matchAll(BARE_HOST)) {
    const host = m[1].toLowerCase();
    if (inLink(m.index ?? 0)) continue;
    if (bareRisky.some((b) => b.host === host)) continue;
    // Framework names that end like a host ("ASP.NET", "Socket.IO") are not links.
    if (FRAMEWORK_NAMES.has(host) || (!m[2] && /[A-Z]/.test(m[1]) && !/^www\./i.test(m[1]))) continue;
    bareHosts.push({ raw: m[0].replace(/[.,;:!?]+$/, ""), host, index: m.index ?? 0 });
  }
  return { links, bareRisky, bareHosts };
}

function r(rule: string, outcome: Outcome, evidence: Evidence[]): RuleResult {
  return { rule, outcome, evidence };
}

export interface LinkRuleInput {
  applyUrl?: string;
  description: string;
  /** The post's registrable domain (company/agency); undefined for individuals. */
  domain?: string;
  displayName: string;
  fetch?: ApplyFetch;
}

/** Does `host` belong to the poster's registrable domain? */
export function onDomain(host: string, domain: string | undefined): boolean {
  return Boolean(domain) && hostIs(host, domain!);
}

/** A5: does an ATS tenant slug resemble the employer (display name or domain label)? */
export function tenantResembles(tenant: string, displayName: string, domain?: string): boolean {
  const t = nameKey(tenant.replace(/[-_]+/g, " "));
  if (t.length < 2) return false;
  const keys = [nameKey(displayName), domain ? nameKey(domain.split(".")[0]) : ""].filter((k) => k.length >= 2);
  for (const k of keys) {
    if (t === k) return true;
    // Containment counts only for a substantial piece (a 2-letter tenant is inside half the names on earth).
    const [short, long] = t.length <= k.length ? [t, k] : [k, t];
    if (short.length >= 4 && short.length >= 0.6 * long.length && long.includes(short)) return true;
    if (short.length >= 4 && long.startsWith(short)) return true;
    const d = editDistance(t, k);
    if (d <= Math.max(1, Math.floor(Math.min(t.length, k.length) / 5))) return true;
  }
  return false;
}

export function linkRules(input: LinkRuleInput): { results: RuleResult[]; plainTextLinks: string[] } {
  const results: RuleResult[] = [];
  const plainTextLinks: string[] = [];
  const a1: Evidence[] = [], a1f: Evidence[] = [], a2: Evidence[] = [], a3: Evidence[] = [], a4r: Evidence[] = [], a4f: Evidence[] = [], a5: Evidence[] = [], a6: Evidence[] = [], a7: Evidence[] = [], a9: Evidence[] = [];

  const hostChecks = (p: ParsedLink, where: string) => {
    const sh = hostIn(p.host, SHORTENER_HOSTS);
    if (sh) a2.push({ detail: `${where}: shortener ${sh}`, match: p.raw.slice(0, 120) });
    const ch = hostIn(p.host, CHAT_HOSTS);
    if (ch) a3.push({ detail: `${where}: chat app ${ch}`, match: p.raw.slice(0, 120) });
    if (p.shape.includes("chat-scheme")) a3.push({ detail: `${where}: chat-app link scheme`, match: p.raw.slice(0, 120) });
    const fh = formHost(p.host, p.path);
    if (fh) a6.push({ detail: `${where}: form host ${fh}`, match: p.raw.slice(0, 120) });
    return Boolean(sh || ch || p.shape.includes("chat-scheme"));
  };

  // ── the apply URL ──
  if (input.applyUrl !== undefined) {
    const p = parseLink(input.applyUrl);
    for (const s of p.shape) if (A1_REFUSE.has(s)) a1.push({ detail: `apply: ${s}`, match: p.raw.slice(0, 120) });
    hostChecks(p, "apply");
    if (hostIn(p.host, OWN_HOSTS)) a4r.push({ detail: "apply: resumebooster.work is never the apply host", match: p.host });

    const f = input.fetch;
    if (!f) {
      a7.push({ detail: "apply page not fetched (fail closed)" });
    } else {
      // A fetch of some other URL (a stale result, an edit that changed the link) proves nothing about this one.
      if (String(f.requested ?? "").trim() !== p.raw) a7.push({ detail: "the fetch result is for a different URL than the apply link", match: String(f.requested ?? "").slice(0, 120) });
      if (f.ok !== true || (typeof f.httpStatus === "number" && f.httpStatus >= 400)) a7.push({ detail: `apply page fetch failed${f.httpStatus ? ` (HTTP ${f.httpStatus})` : ""}${f.error ? `: ${f.error}` : ""}` });
      // An ok fetch must record its hops, starting at the URL asked for; without them a redirect is unseen.
      if (f.ok && !f.chain?.length) a7.push({ detail: "the fetch recorded no redirect chain (fail closed)" });
      else if (f.chain?.length && String(f.chain[0]).trim() !== String(f.requested ?? "").trim()) a7.push({ detail: "the redirect chain does not start at the requested URL", match: String(f.chain[0]).slice(0, 120) });
      // JSON and database rows give null, not undefined: anything not of its type was not gathered.
      if (f.ok && (typeof f.pageText !== "string" || !Array.isArray(f.formFields) || typeof f.cloaked !== "boolean")) a7.push({ detail: "apply page content (text, form fields, cloaking check) not gathered (fail closed)" });
      else if (f.ok && !String(f.pageText).trim()) a7.push({ detail: "the apply page has no readable text (a script-only page cannot be checked)" });
      if (f.ok && !(typeof f.httpStatus === "number" && f.httpStatus >= 200 && f.httpStatus < 300)) a7.push({ detail: `final status ${String(f.httpStatus)} is not 2xx` });
      const chain = (f.chain?.length ? f.chain : [f.requested]).map(parseLink);
      // Every hop: a redirect through a shortener or into a chat app is the same trick as linking it.
      chain.slice(1).forEach((hop, i) => {
        hostChecks(hop, `redirect hop ${i + 1}`);
        if (hop.shape.includes("userinfo") || hop.shape.includes("ip-literal") || hop.shape.includes("script-scheme") || hop.shape.includes("not-https")) a1f.push({ detail: `redirect hop ${i + 1}: ${hop.shape.join(",")}`, match: hop.raw.slice(0, 120) });
      });
      const fin = chain[chain.length - 1];
      if (fin && fin.host) {
        if (fin.shape.includes("not-https")) a1f.push({ detail: "final page is not https", match: fin.raw.slice(0, 120) });
        if (fin.shape.includes("punycode")) a4f.push({ detail: "final host is an internationalised (punycode) name", match: fin.host });
        if (hostIn(fin.host, OWN_HOSTS)) a4r.push({ detail: "final host is resumebooster.work", match: fin.host });
        else if (onDomain(fin.host, input.domain)) { /* the employer's own site */ }
        else if (hostIn(fin.host, ATS_HOSTS)) {
          const tenant = atsTenant(fin.host, fin.path);
          if (tenant === null) a5.push({ detail: `ATS tenant not readable on ${fin.host}`, match: fin.raw.slice(0, 120) });
          else if (!tenantResembles(tenant, input.displayName, input.domain)) a5.push({ detail: `ATS tenant "${tenant}" does not match the employer`, match: fin.raw.slice(0, 120) });
        } else if (hostIn(fin.host, USER_CONTENT_HOSTS)) a4f.push({ detail: `final host is a user-content host (${hostIn(fin.host, USER_CONTENT_HOSTS)})`, match: fin.host });
        else a4f.push({ detail: `final host ${fin.host} is neither ${input.domain ?? "the poster's domain"} nor a known applicant-tracking system`, match: fin.host });
      } else if (f.ok) a7.push({ detail: "fetch result names no final URL" });
      if (f.cloaked) a9.push({ detail: "the page served to a browser differs from the one served to the checker (cloaking)" });
      // A9 page content: the off-site half of a scam (form fields asking SSN/bank/card/ID upload; M1-M5 phrases).
      // Field names come as ids too: split snake_case, kebab-case and camelCase before reading them.
      const fields = (f.formFields ?? []).map((x) => foldText(String(x).replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2").replace(/([A-Za-z])(\d)/g, "$1 $2").replace(/[_\-.:[\]]+/g, " "))).join(" | ");
      const FIELD_ASK = /\b(?:ssn|social security|acct|bank acc\w*|routing|aba|card num\w*|ccn|cc num\w*|id upload|upload id|national id|tax number|national insurance|ni number|national id|aadhaa?r|pan|sin\b|tax id|bank|routing|iban|sort code|account number|card number|credit card|debit card|cvv|cvc|expiry|expiration|passport|driver'?s? licen[cs]e|id (?:upload|front|back|photo|scan)|selfie|upload (?:your )?id|date of birth|dob|mother'?s maiden|pin\b|otp)\b/;
      const fm = FIELD_ASK.exec(fields) ?? /(?<![a-z])ssn|ssn(?![a-z])|\bsocial sec\b|\bgov(?:t|ernment)? id\b|\bid file\b/.exec(fields);
      if (fm) a9.push({ detail: "the apply form asks for identity or bank data", match: fm[0] });
    }
  }

  // ── description links (review M9): A1-A3 refuse shapes are refused; a link that fails anything is rendered as text ──
  const { links, bareRisky, bareHosts } = linksInText(input.description);
  const linkHosts = new Set(links.map((l) => parseLink(/^www\./i.test(l) ? `https://${l}` : l.startsWith("//") ? `https:${l}` : l).host).filter(Boolean));
  const textForNear = unmaskDots(input.description);
  for (const raw of links) {
    const p = parseLink(/^www\./i.test(raw) ? `https://${raw}` : raw.startsWith("//") ? `https:${raw}` : raw);
    let bad = false;
    const hard = p.shape.filter((s) => ["script-scheme", "userinfo", "ip-literal", "port"].includes(s));
    if (hard.length) { a1.push({ detail: `description link: ${hard.join(",")}`, match: p.raw.slice(0, 120) }); bad = true; }
    if (p.shape.includes("not-https") || p.shape.includes("punycode") || p.shape.includes("unparseable")) bad = true;
    if (hostChecks(p, "description link")) bad = true;
    if (formHost(p.host, p.path)) bad = true;
    if (hostIn(p.host, OWN_HOSTS)) bad = true;
    const known = p.host && (onDomain(p.host, input.domain) || hostIn(p.host, ATS_HOSTS));
    if (p.host && hostIn(p.host, ATS_HOSTS) && !onDomain(p.host, input.domain)) {
      const tenant = atsTenant(p.host, p.path);
      if (tenant !== null && !tenantResembles(tenant, input.displayName, input.domain)) a5.push({ detail: `description link: ATS tenant "${tenant}" does not match the employer`, match: p.raw.slice(0, 120) });
    }
    if (!known) {
      // Not fetched in this round and not the poster's: it shows as text, and an ask beside it goes to the owner.
      bad = true;
      const at = Math.max(0, textForNear.indexOf(raw));
      if (!isDocHost(p.host)) {
      const near = foldText(textForNear.slice(Math.max(0, at - 120), at));
      if (/\b(?:complete|fill\w*|submit|register|sign ?up|log ?in|download|install|onboard\w*|form|portal|apply|verif\w*|pay\w*|enter your|upload|click)\b/.test(near)) {
        a4f.push({ detail: "description sends applicants to a page that is neither the poster's domain nor an applicant-tracking system", match: p.raw.slice(0, 120) });
      }
      }
    }
    if (bad) plainTextLinks.push(raw);
  }
  // Bare hosts not written as links still send a reader off-site: shown as text; an ask right before one flags.
  for (const b of bareHosts) {
    if (onDomain(b.host, input.domain) || hostIn(b.host, ATS_HOSTS)) continue;
    plainTextLinks.push(b.raw);
    if (isDocHost(b.host)) continue;
    const near = foldText(textForNear.slice(Math.max(0, b.index - 120), b.index));
    if (/\b(?:at|on|via|visit|go to|open|here|link|portal|form)\s*:?\s*$/.test(near) && /\b(?:complete|fill\w*|submit|register|sign ?up|log ?in|download|install|onboard\w*|form|portal|apply|verif\w*|pay\w*|enter your|upload|click)\b/.test(near)) {
      a4f.push({ detail: "description sends applicants to a page that is neither the poster's domain nor an applicant-tracking system", match: b.raw.slice(0, 120) });
    }
  }
  for (const b of bareRisky) {
    // Skipped only when it IS one of the written links (same host), never because some link's text contains it.
    if (linkHosts.has(b.host)) continue;
    const p = parseLink(`https://${b.raw}`);
    hostChecks(p, "description text");
    plainTextLinks.push(b.raw);
  }

  results.push(r("A1", a1.length ? "refuse" : a1f.length ? "flag" : "pass", [...a1, ...a1f]));
  results.push(r("A2", a2.length ? "refuse" : "pass", a2));
  results.push(r("A3", a3.length ? "refuse" : "pass", a3));
  results.push(r("A4", a4r.length ? "refuse" : a4f.length ? "flag" : "pass", [...a4r, ...a4f]));
  results.push(r("A5", a5.length ? "flag" : "pass", a5));
  results.push(r("A6", a6.length ? "flag" : "pass", a6));
  results.push(r("A7", a7.length ? "flag" : "pass", a7));
  results.push(r("A9", a9.length ? "flag" : "pass", a9));
  return { results, plainTextLinks: [...new Set(plainTextLinks)] };
}

/** Count of links for Q1 (≤ 5). */
export function linkCount(description: string): number {
  return linksInText(description).links.length;
}

export interface EmailRuleInput {
  email?: string;
  posterKind: "company" | "agency" | "individual";
  domain?: string;
  provenEmail?: string;
  facts?: { registrableDomain: string; freeMail: boolean; disposable: boolean };
}

/** A8: the apply/respond address. */
export function emailRule(input: EmailRuleInput): RuleResult {
  if (input.email === undefined) return r("A8", "pass", []);
  const e = String(input.email).trim().toLowerCase();
  // ^[^?&#\s]+@host$: no header injection through mailto (review M8).
  if (!/^[^?&#\s@"<>,;:\\()[\]]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(e)) return r("A8", "refuse", [{ detail: "the address is not a plain email address", match: e.slice(0, 120) }]);
  const f = input.facts;
  if (!f) return r("A8", "flag", [{ detail: "address facts not gathered (fail closed)", match: e }]);
  if (f.disposable) return r("A8", "refuse", [{ detail: "a disposable mailbox", match: e }]);
  if (input.posterKind === "individual") {
    if (input.provenEmail && e === input.provenEmail.trim().toLowerCase()) return r("A8", "pass", []);
    return r("A8", "flag", [{ detail: "not the individual's proven address", match: e }]);
  }
  if (f.freeMail) return r("A8", "refuse", [{ detail: "free webmail is not the employer's address", match: e }]);
  if (input.domain && f.registrableDomain === input.domain) return r("A8", "pass", []);
  return r("A8", "flag", [{ detail: `address domain ${f.registrableDomain} is not ${input.domain ?? "the post's domain"}`, match: e }]);
}
