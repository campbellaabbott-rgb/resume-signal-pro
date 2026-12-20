// BREAKER-1219 (.110): a vendor whose reads mostly fail the same way is OUT; its boards are held, not pruned. Rule and why: docs/job-board-deploy-notes.md#2026-09-09110
export type OutageKind = "timeout" | "challenge" | "http403" | "http429" | "http5xx" | "network";
export type OutageFamily = "timeout" | "blocked" | "unavailable";
export const OUTAGE_FAMILY: Readonly<Record<OutageKind, OutageFamily>> = {
  timeout: "timeout", challenge: "blocked", http403: "blocked", http429: "blocked", http5xx: "unavailable", network: "unavailable",
};
export const OUTAGE_MIN_READS = 12; // decayed reads before a vendor is judged
export const OUTAGE_TRIP = 0.8; // share of them one failure family must reach
export const OUTAGE_MIN_BOARDS = 5; // distinct boards failing that way, so one board alone never trips
export const OUTAGE_BOARD_WINDOW_MS = 6 * 60 * 60_000;
export const OUTAGE_DECAY = 0.8; // per slice, as VENDOR_STATS_DECAY
export const OUTAGE_FORGIVE_MS = 72 * 60 * 60_000; // streaks begun this soon before a trip were the outage's build-up
export const OUTAGE_BOARDS_KEPT = 24;
/** OWNER DECISION PENDING: hide an OUT vendor's postings after this long. null = never (default); nothing serves from it yet. */
export const OUT_VENDOR_HIDE_AFTER_MS: number | null = null;

export const CHALLENGE_BODY = /cf-chl|challenge-platform|cf_chl_opt|just a moment\.\.\.|attention required! \| cloudflare/i;

/** Cloudflare's cf-mitigated header, or a 403/429/503 body that is a challenge page. */
export function isChallenge(status: number, header: (name: string) => string | null, body?: string): boolean {
  if ((header("cf-mitigated") ?? "").toLowerCase().includes("challenge")) return true;
  if (status !== 403 && status !== 503 && status !== 429) return false;
  return typeof body === "string" && CHALLENGE_BODY.test(body);
}

/** A read's failure reason as an outage kind; null when the failure is the board's own (404, login wall, bad shape). */
export function outageKindOf(reason: string): OutageKind | null {
  const r = reason.trim();
  if (/challenge/i.test(r)) return "challenge";
  if (r === "timeout" || r === "network") return r as OutageKind;
  const http = /^HTTP (\d{3})$/.exec(r)?.[1];
  if (http === "403") return "http403";
  if (http === "429") return "http429";
  if (http && http >= "500" && http <= "599") return "http5xx";
  return null;
}

/** Challenges by request URL; fetchBoard names a 403/503 "challenge" when one was seen for its token since its read began. */
export class ChallengeLog {
  private seen = new Map<string, number>();
  constructor(private cap = 200) {}
  note(url: string, at: number): void {
    this.seen.delete(url);
    this.seen.set(url, at);
    while (this.seen.size > this.cap) this.seen.delete(this.seen.keys().next().value as string);
  }
  seenFor(token: string, since: number): boolean {
    const needle = token.split("~")[0].toLowerCase();
    if (!needle) return false;
    for (const [url, at] of this.seen) if (at >= since && url.toLowerCase().includes(needle)) return true;
    return false;
  }
}

/** n: decayed reads; f/k: decayed failures by family/kind; b: board key -> ms of its last outage failure. */
export type VendorWindow = { n: number; f: Partial<Record<OutageFamily, number>>; k: Partial<Record<OutageKind, number>>; b: Record<string, number> };
export type VendorOut = { since: string; kind: OutageKind; family: OutageFamily; probes: number; lastProbeAt?: string; lastProbe?: string; forgiven?: number };
export type OutageState = { windows: Record<string, VendorWindow>; out: Record<string, VendorOut> };
export type OutageRead = { vendor: string; key: string; ok: boolean; kind: OutageKind | null; reason?: string; probe?: boolean };

const num = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) && x > 0 ? x : 0);
const r2 = (x: number): number => Math.round(x * 100) / 100;
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const KINDS = Object.keys(OUTAGE_FAMILY) as OutageKind[];
const FAMILIES: OutageFamily[] = ["timeout", "blocked", "unavailable"];
const counts = <K extends string>(x: unknown, keys: K[]): Partial<Record<K, number>> => {
  const o: Partial<Record<K, number>> = {};
  for (const k of keys) if (isObj(x) && num(x[k])) o[k] = num(x[k]);
  return o;
};

/** The vendor_breaker row's `outage` field, whatever an older build left there. */
export function readOutageState(v: unknown): OutageState {
  const o = isObj(v) && isObj(v.outage) ? v.outage : {};
  const windows: Record<string, VendorWindow> = {};
  for (const [vendor, w] of Object.entries(isObj(o.windows) ? o.windows : {})) {
    if (!isObj(w)) continue;
    const b: Record<string, number> = {};
    for (const [key, at] of Object.entries(isObj(w.b) ? w.b : {})) if (num(at)) b[key] = num(at);
    windows[vendor] = { n: num(w.n), f: counts(w.f, FAMILIES), k: counts(w.k, KINDS), b };
  }
  const out: Record<string, VendorOut> = {};
  for (const [vendor, x] of Object.entries(isObj(o.out) ? o.out : {})) {
    if (!isObj(x) || typeof x.since !== "string" || !KINDS.includes(x.kind as OutageKind)) continue;
    const kind = x.kind as OutageKind;
    out[vendor] = {
      since: x.since, kind, family: OUTAGE_FAMILY[kind], probes: num(x.probes),
      ...(typeof x.lastProbeAt === "string" ? { lastProbeAt: x.lastProbeAt } : {}),
      ...(typeof x.lastProbe === "string" ? { lastProbe: x.lastProbe } : {}),
      ...(num(x.forgiven) ? { forgiven: num(x.forgiven) } : {}),
    };
  }
  return { windows, out };
}

function dominant(w: VendorWindow): { family: OutageFamily; count: number; kind: OutageKind } | null {
  let best: OutageFamily | null = null;
  for (const fam of FAMILIES) if ((w.f[fam] ?? 0) > (best ? w.f[best] ?? 0 : 0)) best = fam;
  if (!best) return null;
  let kind: OutageKind | null = null;
  for (const k of KINDS) if (OUTAGE_FAMILY[k] === best && (w.k[k] ?? 0) > (kind ? w.k[kind] ?? 0 : 0)) kind = k;
  return { family: best, count: w.f[best] ?? 0, kind: kind ?? (best === "blocked" ? "http403" : best === "timeout" ? "timeout" : "http5xx") };
}

/** One slice's reads folded in: who trips, who is back (a read while OUT), who is OUT now. A vendor back restarts from an empty window. */
export function foldOutage(prev: OutageState, reads: readonly OutageRead[], now: number): {
  next: OutageState; tripped: string[]; recovered: string[]; out: Set<string>;
} {
  const windows: Record<string, VendorWindow> = {};
  const out: Record<string, VendorOut> = { ...prev.out };
  const byVendor = new Map<string, OutageRead[]>();
  for (const r of reads) byVendor.set(r.vendor, [...(byVendor.get(r.vendor) ?? []), r]);
  const tripped: string[] = [];
  const recovered: string[] = [];
  const iso = new Date(now).toISOString();
  for (const vendor of new Set([...Object.keys(prev.windows), ...byVendor.keys(), ...Object.keys(prev.out)])) {
    const p = prev.windows[vendor] ?? { n: 0, f: {}, k: {}, b: {} };
    const w: VendorWindow = { n: p.n * OUTAGE_DECAY, f: {}, k: {}, b: {} };
    for (const fam of FAMILIES) if (p.f[fam]) w.f[fam] = p.f[fam]! * OUTAGE_DECAY;
    for (const k of KINDS) if (p.k[k]) w.k[k] = p.k[k]! * OUTAGE_DECAY;
    for (const [key, at] of Object.entries(p.b)) if (now - at < OUTAGE_BOARD_WINDOW_MS) w.b[key] = at;
    const mine = byVendor.get(vendor) ?? [];
    for (const r of mine) {
      w.n += 1;
      if (r.ok || !r.kind) continue;
      const fam = OUTAGE_FAMILY[r.kind];
      w.f[fam] = (w.f[fam] ?? 0) + 1;
      w.k[r.kind] = (w.k[r.kind] ?? 0) + 1;
      w.b[r.key] = now;
    }
    w.b = Object.fromEntries(Object.entries(w.b).sort((a, b) => b[1] - a[1]).slice(0, OUTAGE_BOARDS_KEPT));
    if (out[vendor]) {
      if (mine.some((r) => r.ok)) { delete out[vendor]; recovered.push(vendor); continue; }
      const probes = mine.filter((r) => r.probe);
      const last = probes[probes.length - 1];
      if (last) out[vendor] = { ...out[vendor], probes: out[vendor].probes + probes.length, lastProbeAt: iso, lastProbe: `failed: ${last.reason ?? last.kind ?? "unknown"}`.slice(0, 80) };
    } else {
      const d = dominant(w);
      if (d && w.n >= OUTAGE_MIN_READS && d.count / w.n >= OUTAGE_TRIP && Object.keys(w.b).length >= OUTAGE_MIN_BOARDS) {
        out[vendor] = { since: iso, kind: d.kind, family: d.family, probes: 0 };
        tripped.push(vendor);
      }
    }
    if (w.n >= 0.5 || Object.keys(w.b).length) {
      const round = <K extends string>(x: Partial<Record<K, number>>) => Object.fromEntries(Object.entries(x).filter(([, c]) => (c as number) >= 0.01).map(([k, c]) => [k, r2(c as number)])) as Partial<Record<K, number>>;
      windows[vendor] = { n: r2(w.n), f: round(w.f), k: round(w.k), b: w.b };
    }
  }
  return { next: { windows, out }, tripped, recovered, out: new Set(Object.keys(out)) };
}

/** Per slice: an OUT vendor's first board asked is its sample ("probe"), every later one "hold"; others "read". */
export function outageGate(out: ReadonlySet<string>): { admit(vendor: string): "read" | "probe" | "hold"; peek(vendor: string): "read" | "probe" | "hold" } {
  const sampled = new Set<string>();
  const peek = (vendor: string) => (!out.has(vendor) ? "read" : sampled.has(vendor) ? "hold" : "probe");
  return { peek, admit: (vendor) => { const a = peek(vendor); if (a === "probe") sampled.add(vendor); return a; } };
}

/** On a trip, clears the streak stamps of the vendor's boards whose streak began within OUTAGE_FORGIVE_MS. Mutates; counts per vendor. */
export function forgiveOutageStreaks(
  state: { streaks: Record<string, number>; failedAt?: Record<string, number>; firstFailedAt?: Record<string, number> },
  tripped: ReadonlySet<string>,
  vendorOf: (key: string) => string | null | undefined,
  now: number,
): Record<string, number> {
  const forgiven: Record<string, number> = {};
  if (!tripped.size) return forgiven;
  const first = state.firstFailedAt ?? {};
  for (const key of new Set([...Object.keys(state.streaks), ...Object.keys(state.failedAt ?? {}), ...Object.keys(first)])) {
    const vendor = vendorOf(key);
    if (!vendor || !tripped.has(vendor)) continue;
    const began = Object.prototype.hasOwnProperty.call(first, key) ? first[key] : undefined;
    if (typeof began === "number" && now - began > OUTAGE_FORGIVE_MS) continue;
    delete state.streaks[key];
    if (state.failedAt) delete state.failedAt[key];
    if (state.firstFailedAt) delete state.firstFailedAt[key];
    forgiven[vendor] = (forgiven[vendor] ?? 0) + 1;
  }
  return forgiven;
}

/** The pending hide rule's answer: none while hideAfterMs is null. */
export function outVendorsToHide(out: Record<string, VendorOut>, now: number, hideAfterMs: number | null = OUT_VENDOR_HIDE_AFTER_MS): string[] {
  if (hideAfterMs === null) return [];
  return Object.entries(out).filter(([, o]) => now - Date.parse(o.since) >= hideAfterMs).map(([v]) => v).sort();
}

/** status.vendorOutage: each OUT vendor, since when and how it fails, and the pending hide rule. */
export function outageStatus(state: OutageState, now: number) {
  return {
    out: Object.entries(state.out).sort(([a], [b]) => (a < b ? -1 : 1)).map(([vendor, o]) => ({
      vendor, since: o.since, forMin: Math.max(0, Math.round((now - Date.parse(o.since)) / 60_000)),
      kind: o.kind, family: o.family, probes: o.probes, lastProbeAt: o.lastProbeAt ?? null, lastProbe: o.lastProbe ?? null, forgiven: o.forgiven ?? 0,
    })),
    hideAfterMs: OUT_VENDOR_HIDE_AFTER_MS,
    hidden: outVendorsToHide(state.out, now),
    rule: `OUT at >=${OUTAGE_MIN_READS} decayed reads, >=${Math.round(OUTAGE_TRIP * 100)}% one failure family, >=${OUTAGE_MIN_BOARDS} boards failing in ${OUTAGE_BOARD_WINDOW_MS / 3_600_000}h; one sample board a slice; back on the first sample that reads`,
  };
}
