/**
 * SECTOR PEERS: WHO A WELL-KNOWN EMPLOYER'S PAGE CALLS SIMILAR (companies round 18).
 *
 * Until round 18 every company page's "Also hiring in <field>" list was the
 * employers with the most open roles in the page's largest field
 * (get_similar_companies). For a field as broad as Engineering that is the
 * same few big engineering employers on every page: Anthropic's page listed
 * Accenture, AECOM and Leidos, where a seeker looking at Anthropic expects
 * OpenAI, Harvey and Glean.
 *
 * THE SIGNAL, FROM WHAT WE ALREADY HOLD. No peer list is typed by hand. The
 * directory already files each well-known employer under one sector
 * (well-known.ts `category`, the sector rails on /companies: AI, Tech,
 * Finance, ...), and the directory's facts reader already says which fields
 * each board's newest dated open roles fall in (get_company_directory_facts,
 * `fields`: its three largest, with counts). So, for a page whose board is on
 * the well-known list:
 *   1. the candidates are the other well-known employers in the same sector
 *      (a different printed name: one employer's several boards are one);
 *   2. each is read by its largest board (its first token), in one facts read
 *      with the page's own board;
 *   3. a candidate with no dated open role read, or no answer, is left out:
 *      the list names employers hiring now;
 *   4. the rest are ranked by how much their field mix overlaps the page's:
 *      the sum, over the fields both name, of the smaller share
 *      (min(n/read)); ties, and employers sharing no field, keep the list's
 *      order, which is the directory's own (best known first). A mix read
 *      from fewer than TILE_MIN_READ roles (the tiles' own floor) is not
 *      trusted: that employer is still listed, after the ranked ones, with
 *      no fields printed; and a page whose own board has fewer has no
 *      sector list;
 *   5. fewer than SECTOR_PEERS_MIN is no sector list: the page keeps the
 *      field list.
 *
 * WHAT WAS WEIGHED AND LEFT (companies-1231/r18.md): a shared hiring-system
 * vendor says how a company hires, not what it does (one vendor carries
 * banks, retailers and AI labs alike); the stage mark ("Tech companies hiring") covers 19
 * employers; filings' SIC codes exist only for listed companies, so the AI
 * labs have none; shared role titles need a new server reader over every
 * posting, which no migration defines today.
 *
 * Loaded lazily (SimilarCompanies.tsx imports it with import()), because it
 * carries the well-known list, which the company page's chunk does not.
 */
import { WELL_KNOWN, type KnownCategory, type WellKnownEntry } from "./well-known";
import { TILE_MIN_READ, readFactsRow, type BoardFacts } from "./directory-model";

export type { KnownCategory };

export const SECTOR_PEERS_MAX = 6;
export const SECTOR_PEERS_MIN = 3;
/** get_company_directory_facts reads p_tokens[1:60]: the page's own board and at most 59 candidates. */
export const SECTOR_ASK = 59;
/** A row names this many of the peer's largest fields (one: a phone row stays one line, as the directory's "Mostly <field>"). */
export const SECTOR_ROW_FIELDS = 1;

/** One employer under its printed name (the bake's peerNameKey, prerender-company-peers.mjs). */
export function nameKey(name: string): string {
  return String(name ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** The well-known entry a board belongs to (exact token), or null. */
export function wellKnownOf(token: string, entries: readonly WellKnownEntry[] = WELL_KNOWN): WellKnownEntry | null {
  if (!token) return null;
  return entries.find((e) => e.tokens.includes(token)) ?? null;
}

/** The other well-known employers in `own`'s sector, in the list's order, at most SECTOR_ASK. */
export function sectorCandidates(own: WellKnownEntry, entries: readonly WellKnownEntry[] = WELL_KNOWN): WellKnownEntry[] {
  const mine = nameKey(own.name);
  const seen = new Set<string>([mine]);
  const out: WellKnownEntry[] = [];
  for (const e of entries) {
    if (e.category !== own.category || e.tokens.length === 0) continue;
    const k = nameKey(e.name);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(e);
    if (out.length >= SECTOR_ASK) break;
  }
  return out;
}

export interface SectorPeer {
  name: string;
  /** The board the row links and the logo looks up: the entry's largest. */
  token: string;
  sector: KnownCategory;
  /** The peer's own largest fields (up to three) that the page's board also names, in the peer's order. */
  shared: string[];
  /** The peer's largest field, or null when its mix is not trusted. */
  top: string | null;
  /** What the row prints: the peer's own largest fields, at most SECTOR_ROW_FIELDS, in its order ([] when not trusted). */
  tops: string[];
  /** Roles read in `top`, so the row can say "Mostly" only over half (MOSTLY_SHARE), else "Most often". */
  topN: number | null;
  /** Roles read (its newest dated open roles) and when: the basis of `shared`. */
  read: number;
  readAt: string | null;
  overlap: number;
}

type Mix = Map<string, number>;
function mixOf(f: Pick<BoardFacts, "fields" | "read"> | null | undefined): Mix {
  const m: Mix = new Map();
  if (!f || !(f.read >= TILE_MIN_READ)) return m;
  for (const x of f.fields) if (x && x.n > 0) m.set(x.field, Math.min(1, x.n / f.read));
  return m;
}

/**
 * Rank `candidates` against the page's own facts. `factsOf` answers a token's
 * facts, or null / undefined when the reader gave none. Returns [] when the
 * page's own board has no field read (there is nothing to be similar to), or
 * when fewer than SECTOR_PEERS_MIN candidates are hiring.
 */
export function rankSectorPeers(
  own: Pick<BoardFacts, "fields" | "read"> | null | undefined,
  candidates: readonly WellKnownEntry[],
  factsOf: (token: string) => Pick<BoardFacts, "fields" | "read" | "readAt"> | null | undefined,
  max = SECTOR_PEERS_MAX,
): SectorPeer[] {
  const mine = mixOf(own);
  if (mine.size === 0) return [];
  const rows: Array<SectorPeer & { at: number }> = [];
  candidates.forEach((e, at) => {
    const token = e.tokens[0];
    const f = factsOf(token);
    if (!f || !(f.read > 0)) return;
    const theirs = mixOf(f as BoardFacts);
    let overlap = 0;
    const shared: string[] = [];
    for (const [field, share] of theirs) {
      const s = mine.get(field);
      if (s === undefined) continue;
      overlap += Math.min(s, share);
      shared.push(field);
    }
    const trusted = f.read >= TILE_MIN_READ;
    rows.push({ name: e.name, token, sector: e.category, shared, top: trusted ? f.fields[0]?.field ?? null : null, tops: trusted ? f.fields.slice(0, SECTOR_ROW_FIELDS).map((x) => x.field) : [], topN: trusted ? f.fields[0]?.n ?? null : null, read: f.read, readAt: f.readAt ?? null, overlap, at: trusted ? at : candidates.length + at });
  });
  // Untrusted mixes have overlap 0 and sort after every trusted one with 0 (their `at` is pushed past the list).
  rows.sort((a, b) => b.overlap - a.overlap || a.at - b.at);
  const out = rows.slice(0, max).map(({ at: _at, ...r }) => r);
  return out.length >= SECTOR_PEERS_MIN ? out : [];
}

type Rpc = (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data?: unknown; error?: unknown } | undefined>;

/**
 * The whole read for one page: null when the board is not on the well-known
 * list (the page keeps its field list) or when the read failed; [] when the
 * sector has too few employers hiring; else the ranked peers.
 */
export async function readSectorPeers(
  token: string,
  rpc: Rpc,
  entries: readonly WellKnownEntry[] = WELL_KNOWN,
  /** A board the list may show at all (the page's own rule: no federal listing site, no shared name); asked before ranking, so a dropped board is replaced, not lost (review L2). */
  shown: (token: string) => boolean = () => true,
): Promise<SectorPeer[] | null> {
  const own = wellKnownOf(token, entries);
  if (!own) return null;
  const candidates = sectorCandidates(own, entries).filter((e) => shown(e.tokens[0]));
  if (candidates.length < SECTOR_PEERS_MIN) return [];
  const res = await rpc("get_company_directory_facts", { p_tokens: [token, ...candidates.map((e) => e.tokens[0])], p_category: null, p_open_for: null });
  if (!res || res.error || !Array.isArray(res.data)) return null;
  const facts = new Map<string, BoardFacts>();
  for (const raw of res.data as unknown[]) {
    const f = readFactsRow(raw);
    if (f) facts.set(f.token, f);
  }
  return rankSectorPeers(facts.get(token), candidates, (t) => facts.get(t));
}
