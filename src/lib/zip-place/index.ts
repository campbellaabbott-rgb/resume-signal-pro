/**
 * A U.S. ZIP CODE TYPED AS THE BOARD'S LOCATION IS SEARCHED AS ITS TOWN (free jobs R2, 2026-12-29).
 *
 * The board reads places by name, so "77002" in the location box matched nothing (0 results) while the MCP
 * already read a ZIP as its state (supabase/functions/agent-mcp/zip-state.ts). Here the website does better: a
 * 5-digit ZIP (or ZIP+4) is looked up in a Census ZIP-to-place table (./us-zip-places.ts, loaded on demand, never
 * in the entry chunk) and the search is sent for "City, ST". The typed text stays what the URL carries.
 *
 * Order of reads, each said to the reader as what it is:
 *   1. the ZIP's own place ("near 77002 · Houston, TX");
 *   2. its 3-digit prefix's city, where one place holds at least half the prefix's ZIPs (a P.O.-box ZIP);
 *   3. its state, by the USPS prefix allocation the MCP uses ("in Texas");
 *   4. nothing: the ZIP is unknown and the page says so (the raw text is still searched, as before).
 * A ZIP typed with a town ("Houston, TX 77002") searches the town and leaves the ZIP out.
 * Only when no country, or only the U.S., is chosen: a 5-digit code elsewhere (DE, FR, ES, IT) is that country's own.
 */
import { readsAsUsZip, zipState } from "../../../supabase/functions/agent-mcp/zip-state";

export type ZipRead =
  | { kind: "place"; zip: string; place: string; search: string }
  | { kind: "prefix"; zip: string; place: string; search: string }
  | { kind: "state"; zip: string; place: string; search: string }
  | { kind: "withTown"; zip: string; place: string; search: string }
  | { kind: "unknown"; zip: string; search: string };

const ZIP_ONLY = /^\s*(\d{5})(?:[-\s]?\d{4})?\s*$/;
/** A town (with or without a state) followed by a ZIP: "Houston, TX 77002", "Houston TX 77002-1234". */
const TOWN_THEN_ZIP = /^\s*(.*?[A-Za-z].*?)[\s,]+(\d{5})(?:-\d{4})?\s*$/;

/** What the typed location is, before any table: a bare ZIP, a town with a ZIP, or neither (null). */
export function zipInLocation(text: unknown, country?: unknown): { zip: string; town?: string } | null {
  if (typeof text !== "string" || !readsAsUsZip(country === "" ? undefined : country)) return null;
  const only = ZIP_ONLY.exec(text);
  if (only) return { zip: only[1] };
  const withTown = TOWN_THEN_ZIP.exec(text);
  if (withTown) {
    const town = withTown[1].replace(/[\s,]+$/, "").trim();
    if (town) return { zip: withTown[2], town };
  }
  return null;
}

type Table = { places: string[]; zips: Map<string, number>; prefixes: Map<string, number> };
let table: Table | null = null;
let loading: Promise<Table | null> | null = null;

const b36 = (s: string) => parseInt(s, 36);

/** Parse the generated strings once. Exported for the tests. */
export function parseZipTable(PLACES: string, ZIPS: string): Table {
  const places = PLACES.split("|").map((p) => `${p.slice(0, -2)}, ${p.slice(-2)}`);
  const zips = new Map<string, number>();
  const prefixes = new Map<string, number>();
  let next = 0;
  for (const seg of ZIPS.split(";")) {
    const colon = seg.indexOf(":");
    const head = seg.slice(0, colon);
    const z3 = head.slice(0, 3);
    if (head.length > 3) prefixes.set(z3, b36(head.slice(4)));
    const body = seg.slice(colon + 1);
    let i = 0;
    while (i < body.length) {
      const tail = body.slice(i, i + 2);
      if (body[i + 2] === ".") { zips.set(z3 + tail, next++); i += 3; }
      else { zips.set(z3 + tail, b36(body.slice(i + 2, i + 5))); i += 5; }
    }
  }
  return { places, zips, prefixes };
}

/** Load the table (one dynamic import, cached). Resolves null if the chunk fails: the page then searches as typed. */
export function loadZipTable(): Promise<Table | null> {
  if (table) return Promise.resolve(table);
  if (!loading) {
    loading = import("./us-zip-places")
      .then((m) => (table = parseZipTable(m.PLACES, m.ZIPS)))
      .catch(() => { loading = null; return null; });
  }
  return loading;
}

/** True once the table is in memory, so readZip answers synchronously. */
export const zipTableReady = (): boolean => table !== null;

/** Install a table directly (tests). */
export function setZipTableForTests(t: Table | null): void { table = t; loading = null; }

/**
 * How the board should search the typed location. null when it holds no U.S. ZIP (or a country other than the
 * U.S. is chosen): search it as typed. Needs the table loaded (loadZipTable) for a place read; without it a bare
 * ZIP reads only as its state.
 */
export function readZip(text: unknown, country?: unknown): ZipRead | null {
  const found = zipInLocation(text, country);
  if (!found) return null;
  const { zip, town } = found;
  if (town) return { kind: "withTown", zip, place: town, search: town };
  const own = table?.zips.get(zip);
  if (table && own !== undefined) return { kind: "place", zip, place: table.places[own], search: table.places[own] };
  const pre = table?.prefixes.get(zip.slice(0, 3));
  if (table && pre !== undefined) return { kind: "prefix", zip, place: table.places[pre], search: table.places[pre] };
  const st = zipState(zip);
  if (st) return { kind: "state", zip, place: st.state, search: st.state };
  return { kind: "unknown", zip, search: String(text).trim() };
}

/** The location the request should carry: the read place, or the text as typed. */
export function locationToSearch(text: string, country?: unknown): string {
  return readZip(text, country)?.search ?? text.trim();
}
