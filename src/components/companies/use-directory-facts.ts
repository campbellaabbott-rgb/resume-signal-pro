/**
 * THE DIRECTORY'S READS, each one batched and deduped on the rules the
 * board's own employer reads follow (Jobs.tsx): only an ANSWERED read keeps
 * its tokens, and `error` is read explicitly because supabase-js RESOLVES a
 * PostgREST failure (a reader missing in the window before its migration
 * lands answers 404, and that must read as "not known", never as "none").
 *
 * FAILURE IS PER TOKEN, AND RETRIED QUIETLY. A batch that fails is asked once
 * more by itself after RETRY_BACKOFF_MS; only if that fails too are its
 * tokens listed in `failedTokens`. Those are asked again when retryKey moves
 * (the page moves it once on its own a while later, and its field banner's
 * Try again moves it too). Their cards and tiles stay placeholders or fall
 * back to the other count reader, never guesses; a failure is reported to
 * analytics, never shown to the visitor.
 *
 * A READER THAT IS NOT DEPLOYED (404 / PGRST202) is latched as unavailable
 * for the session (module scope, so a remount or a keystroke does not fire
 * it again). Only an explicit Try again clears the latch and asks once more.
 *
 *   useDirectoryFacts   get_company_directory_facts, mode 1, for the boards
 *                       on screen, DIRECTORY_PAGE at a time; open_n is asked
 *                       only for the boards in `openFor`.
 *   useFieldBoards      the same reader, mode 2: the boards with the most
 *                       open roles in one field.
 *   useBoardGrowth      get_company_growth for the same boards.
 */
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { DIRECTORY_PAGE, readFactsRow, readGrowthRow, type BoardFacts, type BoardGrowth, type DirectoryField } from "./directory-model";

type Rpc = (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data?: unknown; error?: unknown; status?: number } | undefined>;
const rpc: Rpc = (fn, args) => (supabase as unknown as { rpc: Rpc }).rpc(fn, args);

/** The readers found missing this session (404 / PGRST202), by RPC name. */
const unavailableReaders = new Set<string>();
/** Test hook: forget the session's latches. */
export function resetDirectoryReaders(): void { unavailableReaders.clear(); }

const UNAVAILABLE = Symbol("unavailable");
/** How long a failed batch waits before its one automatic second ask. */
export const RETRY_BACKOFF_MS = 1000;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
type ReadResult<T> = Array<{ token: string; value: T }> | null | typeof UNAVAILABLE;

/** A PostgREST answer that says the function does not exist. */
function isMissing(res: { error?: unknown; status?: number } | undefined): boolean {
  if (!res) return false;
  const e = res.error as { code?: unknown; status?: unknown } | null | undefined;
  return res.status === 404 || e?.code === "PGRST202" || e?.status === 404;
}

/** What a batched read holds: per token, the answer, or null for "asked, no row". */
export interface BatchState<T> {
  byToken: Record<string, T | null>;
  /** Tokens whose batch failed twice; asked again when retryKey moves. */
  failedTokens: ReadonlySet<string>;
  /** Some batch failed (failedTokens is not empty). */
  failed: boolean;
  /** The reader is not deployed: latched for the session until Try again. */
  unavailable: boolean;
  /** A batch is in flight. */
  pending: boolean;
  /**
   * The tokens being asked right now (round 13, r12 review L6). A token that
   * failed stays in failedTokens until its retry answers, so a reader that
   * needs "still being read" asks this, not failedTokens.
   */
  asking: ReadonlySet<string>;
}

function useBatched<T>(
  name: string,
  tokens: readonly string[],
  read: (batch: string[]) => Promise<ReadResult<T>>,
  enabled: boolean,
  retryKey = 0,
): BatchState<T> {
  const attempted = useRef<Set<string>>(new Set());
  // A batch in flight lands even when the token list moved on (the tiles'
  // answers reshape the list below them); only an unmount drops it.
  const alive = useRef(true);
  const inFlight = useRef(0);
  const lastRetry = useRef(retryKey);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const [byToken, setByToken] = useState<Record<string, T | null>>({});
  const [failedTokens, setFailedTokens] = useState<ReadonlySet<string>>(new Set());
  const [unavailable, setUnavailable] = useState(() => unavailableReaders.has(name));
  const [pending, setPending] = useState(false);
  const [asking, setAsking] = useState<ReadonlySet<string>>(new Set());
  const key = Array.from(new Set(tokens)).join("\n");
  useEffect(() => {
    const retried = retryKey !== lastRetry.current;
    lastRetry.current = retryKey;
    if (retried) {
      // Try again: clear the latch and hand the failed tokens back.
      unavailableReaders.delete(name);
      setUnavailable(false);
      for (const tok of failedTokens) attempted.current.delete(tok);
    }
    if (!enabled || unavailableReaders.has(name)) { setPending(false); return; }
    const seen = attempted.current;
    const todo = key.split("\n").filter((tok) => tok && !seen.has(tok));
    if (todo.length === 0) { setPending(false); return; }
    const batches: string[][] = [];
    for (let i = 0; i < todo.length; i += DIRECTORY_PAGE) batches.push(todo.slice(i, i + DIRECTORY_PAGE));
    todo.forEach((tok) => seen.add(tok));
    setPending(true);
    setAsking((prev) => new Set([...prev, ...todo]));
    inFlight.current += batches.length;
    for (const batch of batches) void (async () => {
      let rows: ReadResult<T> = null;
      try { rows = await read(batch); } catch { rows = null; }
      // ONE QUIET SECOND ASK for a batch that failed (a timeout under load is
      // the usual cause); a reader that is not deployed is not asked again.
      if (rows === null && alive.current) {
        await wait(RETRY_BACKOFF_MS);
        if (alive.current) { try { rows = await read(batch); } catch { rows = null; } }
      }
      inFlight.current -= 1;
      if (!alive.current) return;
      if (inFlight.current === 0) setPending(false);
      setAsking((prev) => (batch.some((tok) => prev.has(tok)) ? new Set([...prev].filter((tok) => !batch.includes(tok))) : prev));
      if (rows === UNAVAILABLE) {
        unavailableReaders.add(name);
        setUnavailable(true);
      }
      if (rows === null || rows === UNAVAILABLE) {
        // Kept in `seen`: not asked again on a keystroke, only when retryKey moves.
        setFailedTokens((prev) => new Set([...prev, ...batch]));
        return;
      }
      const answered = rows;
      setFailedTokens((prev) => (batch.some((tok) => prev.has(tok)) ? new Set([...prev].filter((tok) => !batch.includes(tok))) : prev));
      setByToken((prev) => {
        const next = { ...prev };
        for (const tok of batch) if (!(tok in next)) next[tok] = null;
        for (const r of answered) next[r.token] = r.value;
        return next;
      });
    })();
    // `read` is stable per hook below; `key` is the deduped token list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled, retryKey]);
  return { byToken, failedTokens, failed: failedTokens.size > 0, unavailable, pending, asking };
}

async function readGrowth(batch: string[]): Promise<ReadResult<BoardGrowth>> {
  const res = await rpc("get_company_growth", { p_tokens: batch });
  if (isMissing(res)) return UNAVAILABLE;
  if (!res || res.error || !Array.isArray(res.data)) return null;
  return (res.data as unknown[]).map(readGrowthRow).filter((x): x is BoardGrowth & { token: string } => !!x)
    .map(({ token, ...value }) => ({ token, value }));
}

/**
 * Mode 1. `openFor` names the boards whose open roles the reader should
 * count (the well-known tiles the list does not carry); it is read when a
 * batch is sent, so a board already read is not asked again for it.
 */
export function useDirectoryFacts(tokens: readonly string[], enabled = true, retryKey = 0, openFor: readonly string[] = []): BatchState<BoardFacts> {
  const openRef = useRef<ReadonlySet<string>>(new Set());
  openRef.current = new Set(openFor);
  const readRef = useRef(async (batch: string[]): Promise<ReadResult<BoardFacts>> => {
    const open = batch.filter((tok) => openRef.current.has(tok));
    const res = await rpc("get_company_directory_facts", { p_tokens: batch, p_category: null, p_open_for: open.length ? open : null });
    if (isMissing(res)) return UNAVAILABLE;
    if (!res || res.error || !Array.isArray(res.data)) return null;
    return (res.data as unknown[]).map(readFactsRow).filter((x): x is BoardFacts => !!x).map((f) => ({ token: f.token, value: f }));
  });
  return useBatched("get_company_directory_facts", tokens, readRef.current, enabled, retryKey);
}

/** A board's open roles counted when it was asked, and when. */
export interface BoardCount { open: number; at: string }

async function readCounts(batch: string[]): Promise<ReadResult<BoardCount>> {
  const res = await rpc("get_company_hiring_health", { p_tokens: batch });
  if (isMissing(res)) return UNAVAILABLE;
  if (!res || res.error || !Array.isArray(res.data)) return null;
  const at = new Date().toISOString();
  return (res.data as unknown[]).flatMap((r) => {
    const x = r as { company_token?: unknown; open_roles?: unknown };
    return typeof x?.company_token === "string" && typeof x.open_roles === "number" && Number.isFinite(x.open_roles) && x.open_roles >= 0
      ? [{ token: x.company_token, value: { open: Math.trunc(x.open_roles), at } }]
      : [];
  });
}

/**
 * THE TILES' COUNT WHEN THE FACTS READER CANNOT GIVE ONE (not deployed, or
 * its read for that board failed): get_company_hiring_health's open_roles,
 * which applies both serving predicates (live, dated in the last 30 days),
 * so it matches what /jobs serves for the board. Asked only for the
 * well-known boards the list does not count, 24 at a time.
 */
export function useBoardCounts(tokens: readonly string[], enabled = true, retryKey = 0): BatchState<BoardCount> {
  return useBatched("get_company_hiring_health", tokens, readCounts, enabled, retryKey);
}

export function useBoardGrowth(tokens: readonly string[], enabled = true, retryKey = 0): BatchState<BoardGrowth> {
  return useBatched("get_company_growth", tokens, readGrowth, enabled, retryKey);
}

/** Mode 2: the boards with the most open roles in `field`, with their facts. undefined = not asked or in flight. */
export interface FieldBoards { rows: BoardFacts[] | undefined; failed: boolean; unavailable: boolean }
export function useFieldBoards(field: DirectoryField | "", retryKey = 0): FieldBoards {
  const [state, setState] = useState<{ field: string; key: number; rows: BoardFacts[] | undefined; failed: boolean }>({ field: "", key: 0, rows: undefined, failed: false });
  useEffect(() => {
    if (!field) return;
    let cancelled = false;
    setState({ field, key: retryKey, rows: undefined, failed: false });
    (async () => {
      try {
        const res = await rpc("get_company_directory_facts", { p_tokens: null, p_category: field, p_open_for: null });
        if (cancelled) return;
        if (isMissing(res)) unavailableReaders.add("get_company_directory_facts");
        if (!res || res.error || !Array.isArray(res.data)) { setState({ field, key: retryKey, rows: undefined, failed: true }); return; }
        setState({ field, key: retryKey, rows: (res.data as unknown[]).map(readFactsRow).filter((x): x is BoardFacts => !!x && x.fieldOpen !== null), failed: false });
      } catch {
        if (!cancelled) setState({ field, key: retryKey, rows: undefined, failed: true });
      }
    })();
    return () => { cancelled = true; };
  }, [field, retryKey]);
  if (!field || state.field !== field) return { rows: undefined, failed: false, unavailable: false };
  return { rows: state.rows, failed: state.failed, unavailable: unavailableReaders.has("get_company_directory_facts") };
}
