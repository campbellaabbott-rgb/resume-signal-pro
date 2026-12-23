// WHERE THE BOARD RUNS WHEN THE CONNECTOR OR THE API CALLS IT
// (lane fix/1122-connector-r2, items b1 and b2; round2/report.md change 1).
//
// ONE FILE, TWO COPIES. agent-mcp/board-region.ts and
// public-api/board-region.ts are byte-identical (a test holds them so). Pure:
// imports nothing; the caller hands it the setting and its fetch.
//
// WHY: a function called with no region runs where its caller runs. The
// connector runs in us-east-1 for US callers, so job-board ran there too and
// every database read crossed the Atlantic (about 1.15 s median per board read
// from Virginia against 0.51 s beside the database, round2/report.md). Asking
// for the database's region with the x-region header runs the board beside it.
//
// THE SETTING (BOARD_REGION): unset asks for eu-west-1, the database's region;
// "off" or "auto" sends no header (the routing before this lane, the kill
// switch); a listed region is sent; anything else sends no header and is
// logged once per isolate.
//
// THE RETRY: a pinned read that throws at fetch, or is answered 502 or 503
// with no x-sb-edge-region header (the gateway answered, not the board), is
// read once more with no x-region. A 504 is never read again. At most one
// extra read per call.

/** Supabase's Regional Invocation regions, as its page listed them when read on 2026-11-28. */
export const BOARD_REGIONS: readonly string[] = [
  "ap-northeast-1", "ap-northeast-2", "ap-south-1", "ap-southeast-1", "ap-southeast-2",
  "ca-central-1", "us-east-1", "us-west-1", "us-west-2",
  "eu-central-1", "eu-central-2", "eu-west-1", "eu-west-2", "eu-west-3",
  "sa-east-1",
];

/** The database's region: what an unset setting asks for. */
export const BOARD_DEFAULT_REGION = "eu-west-1";

/** The response header the platform names the region that ran a function in. */
export const EDGE_REGION_HEADER = "x-sb-edge-region";

let warnedSetting: string | null = null;

/** The header a board read carries for this setting: { "x-region": <region> }, or none. */
export function boardRegionHeader(setting: string | null | undefined, warn: (line: string) => void = (l) => console.warn(l)): Record<string, string> {
  const s = (setting ?? "").trim();
  if (!s) return { "x-region": BOARD_DEFAULT_REGION };
  const lower = s.toLowerCase();
  if (lower === "off" || lower === "auto") return {};
  if (BOARD_REGIONS.includes(lower)) return { "x-region": lower };
  if (warnedSetting !== s) {
    warnedSetting = s;
    warn(`BOARD_REGION ${JSON.stringify(s.slice(0, 40))} is not a region the platform lists; board reads carry no x-region.`);
  }
  return {};
}

/** True when a pinned read's answer came from the gateway rather than the board: 502 or 503 with no region header. */
export function gatewayAnswered(res: { status: number; headers: { get(name: string): string | null } }): boolean {
  return (res.status === 502 || res.status === 503) && !res.headers.get(EDGE_REGION_HEADER);
}

/**
 * One board read with the region header, and the one retry without it.
 * `read(headers)` sends the request with these extra headers; `aborted()`
 * says the caller gave up, and then nothing is read again.
 */
export async function pinnedRead(
  region: Record<string, string>,
  read: (headers: Record<string, string>) => Promise<Response>,
  aborted: () => boolean = () => false,
): Promise<Response> {
  if (!region["x-region"]) return read({});
  let res: Response;
  try {
    res = await read(region);
  } catch (e) {
    if (aborted()) throw e;
    return read({});
  }
  if (gatewayAnswered(res) && !aborted()) {
    try { await res.body?.cancel(); } catch { /* the body is dropped either way */ }
    return read({});
  }
  return res;
}
