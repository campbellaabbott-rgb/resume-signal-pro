/** Similarity helpers: edit distance (A5, T2), domain skeletons (T2), 64-bit simhash (D3). Pure. */
import { foldText } from "./normalize.ts";

export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/**
 * The look of a domain label: homoglyphs folded, then rn→m, vv→w, cl→d, digits read as letters,
 * hyphens and dots gone. `rnicrosoft` and `micr0soft` share `microsoft`'s skeleton.
 */
export function skeleton(label: string): string {
  return foldText(label).replace(/rn/g, "m").replace(/vv/g, "w").replace(/cl/g, "d").replace(/0/g, "o").replace(/[1l|!]/g, "i")
    .replace(/3/g, "e").replace(/4/g, "a").replace(/5/g, "s").replace(/7/g, "t").replace(/8/g, "b").replace(/[-_.\s]/g, "");
}

/** The label before the public suffix (approximation: the registrable domain's first label). */
export function domainLabel(registrable: string): string {
  return String(registrable ?? "").toLowerCase().split(".")[0] ?? "";
}

/** Words a lookalike adds to a real employer's label: `acme-careers.com`, `stripe-jobs.io`, `hr-acme.com`. */
const JOBBY = /^(?:careers?|jobs?|hiring|hire|hr|recruit(?:ing|ment|er|ers)?|talent|work|team|apply|official|group|global|inc|corp|usa|us|uk|in|ph|online|portal|staffing|employment|vacanc(?:y|ies)|opportunit(?:y|ies)|onboarding|people|hq)$/;

export interface Lookalike { of: string; why: string }

/** T2: does `domain` imitate one of `carried` (registrable domains)? Its own domains never count. */
export function lookalikeOf(domain: string, carried: readonly string[], own: readonly string[] = []): Lookalike | null {
  const d = String(domain ?? "").toLowerCase();
  const ownSet = new Set([d, ...own.map((x) => x.toLowerCase())]);
  const label = domainLabel(d);
  const sk = skeleton(label);
  const parts = label.split(/[-_]/).filter(Boolean);
  for (const c of carried) {
    const cd = c.toLowerCase();
    if (ownSet.has(cd)) continue;
    const cl = domainLabel(cd);
    if (cl.length < 3) continue;
    const csk = skeleton(cl);
    if (label === cl) return { of: cd, why: "same name under another suffix" };
    if (sk === csk) return { of: cd, why: "same look (homoglyph/digit/hyphen folding)" };
    const extra = parts.filter((p) => skeleton(p) !== csk);
    if (parts.length > 1 && extra.length < parts.length && extra.every((p) => JOBBY.test(p))) return { of: cd, why: `the employer's name plus "${extra.join("-")}"` };
    if (cl.length >= 5 && sk.length >= 5) {
      const dist = editDistance(sk, csk);
      const limit = Math.min(sk.length, csk.length) >= 8 ? 2 : 1;
      if (dist <= limit) return { of: cd, why: `${dist} letter(s) from ${cd}` };
    }
  }
  return null;
}

/** A small famous-brand screen for display names (T3b, review L9): a name carrying one must sit on that brand's own label. */
export const FAMOUS_BRANDS: readonly string[] = [
  "google", "alphabet", "microsoft", "apple", "amazon", "meta", "facebook", "instagram", "whatsapp", "netflix", "tesla",
  "openai", "anthropic", "nvidia", "ibm", "oracle", "salesforce", "adobe", "intel", "samsung", "sony", "walmart",
  "costco", "jpmorgan", "goldman", "morgan stanley", "citi", "hsbc", "barclays", "deloitte", "pwc", "kpmg", "accenture",
  "mckinsey", "unilever", "nestle", "pfizer", "johnson & johnson", "coca-cola", "pepsico", "nike", "adidas", "ikea",
  "fedex", "dhl", "uber", "airbnb", "spotify", "paypal", "mastercard", "stanford", "harvard", "oxford",
  "cambridge", "united nations", "unicef", "nhs", "fbi", "cia", "irs", "nasa", "tcs", "infosys", "wipro", "reliance",
];

export function brandInName(displayName: string): string | null {
  const n = ` ${foldText(displayName).replace(/[^a-z0-9& -]/g, " ").replace(/\s+/g, " ")} `;
  for (const b of FAMOUS_BRANDS) if (n.includes(` ${b} `)) return b;
  return null;
}

// ── simhash ──
function fnv1a64(s: string): bigint {
  let h = 0xcbf29ce484222325n;
  for (let i = 0; i < s.length; i++) {
    h ^= BigInt(s.charCodeAt(i));
    h = (h * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return h;
}

/** 64-bit simhash over word 3-shingles of the folded text. 16 hex characters. */
export function simhash64(text: string): string {
  const words = foldText(text).replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
  const v = new Array<number>(64).fill(0);
  const grams = words.length >= 3 ? words.slice(0, -2).map((_, i) => words.slice(i, i + 3).join(" ")) : [words.join(" ")];
  for (const g of grams) {
    const h = fnv1a64(g);
    for (let b = 0; b < 64; b++) v[b] += (h >> BigInt(b)) & 1n ? 1 : -1;
  }
  let out = 0n;
  for (let b = 0; b < 64; b++) if (v[b] > 0) out |= 1n << BigInt(b);
  return out.toString(16).padStart(16, "0");
}

export function hamming(a: string, b: string): number {
  if (!/^[0-9a-f]{16}$/i.test(a) || !/^[0-9a-f]{16}$/i.test(b)) return 64;
  let x = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let n = 0;
  while (x) { n += Number(x & 1n); x >>= 1n; }
  return n;
}
