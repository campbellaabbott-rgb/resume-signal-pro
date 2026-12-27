/**
 * THE DIRECTORY'S READS, each one batched, deduped and cancel-safe on the
 * rules the board's own employer reads follow (Jobs.tsx): only an ANSWERED
 * read keeps its tokens, a failed one hands them back so the next run asks
 * again, and `error` is read explicitly because supabase-js RESOLVES a
 * PostgREST failure (a reader missing in the window before its migration
 * lands answers 404, and that must read as "not known", never as "none").
 *
 *   useDirectoryFacts   get_company_directory_facts, mode 1, for the boards
 *                       on screen, DIRECTORY_PAGE at a time.
 *   useFieldBoards      the same reader, mode 2: the boards with the most
 *                       open roles in one field.
 *   useBoardGrowth      get_company_growth for the same boards.
 */
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { DIRECTORY_PAGE, readFactsRow, readGrowthRow, type BoardFacts, type BoardGrowth, type DirectoryField } from "./directory-model";

type Rpc = (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data?: unknown; error?: unknown } | undefined>;
const rpc: Rpc = (fn, args) => (supabase as unknown as { rpc: Rpc }).rpc(fn, args);

/** What a batched read holds: per token, the answer, or null for "asked, no row". */
export interface BatchState<T> {
  byToken: Record<string, T | null>;
  /** Some batch failed; the tokens it carried are asked again on the next change. */
  failed: boolean;
  /** A batch is in flight. */
  pending: boolean;
}

function useBatched<T>(
  tokens: readonly string[],
  read: (batch: string[]) => Promise<Array<{ token: string; value: T }> | null>,
  enabled: boolean,
  retryKey = 0,
): BatchState<T> {
  const attempted = useRef<Set<string>>(new Set());
  // A batch in flight lands even when the token list moved on (the tiles'
  // answers reshape the list below them); only an unmount drops it.
  const alive = useRef(true);
  const inFlight = useRef(0);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const [byToken, setByToken] = useState<Record<string, T | null>>({});
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState(false);
  const key = Array.from(new Set(tokens)).join("\n");
  useEffect(() => {
    if (!enabled) { setPending(false); return; }
    const seen = attempted.current;
    const todo = key.split("\n").filter((tok) => tok && !seen.has(tok));
    if (todo.length === 0) { setPending(false); return; }
    const batches: string[][] = [];
    for (let i = 0; i < todo.length; i += DIRECTORY_PAGE) batches.push(todo.slice(i, i + DIRECTORY_PAGE));
    todo.forEach((tok) => seen.add(tok));
    setFailed(false);
    setPending(true);
    inFlight.current += batches.length;
    for (const batch of batches) void (async () => {
      let rows: Array<{ token: string; value: T }> | null = null;
      try { rows = await read(batch); } catch { rows = null; }
      inFlight.current -= 1;
      if (!alive.current) return;
      if (inFlight.current === 0) setPending(false);
      if (rows === null) {
        // Asked again on the next change or retry.
        batch.forEach((tok) => seen.delete(tok));
        setFailed(true);
        return;
      }
      setByToken((prev) => {
        const next = { ...prev };
        for (const tok of batch) if (!(tok in next)) next[tok] = null;
        for (const r of rows!) next[r.token] = r.value;
        return next;
      });
    })();
    // `read` is stable per hook below; `key` is the deduped token list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled, retryKey]);
  return { byToken, failed, pending };
}

async function readFacts(batch: string[]): Promise<Array<{ token: string; value: BoardFacts }> | null> {
  const res = await rpc("get_company_directory_facts", { p_tokens: batch, p_category: null });
  if (!res || res.error || !Array.isArray(res.data)) return null;
  return (res.data as unknown[]).map(readFactsRow).filter((x): x is BoardFacts => !!x).map((f) => ({ token: f.token, value: f }));
}

async function readGrowth(batch: string[]): Promise<Array<{ token: string; value: BoardGrowth }> | null> {
  const res = await rpc("get_company_growth", { p_tokens: batch });
  if (!res || res.error || !Array.isArray(res.data)) return null;
  return (res.data as unknown[]).map(readGrowthRow).filter((x): x is BoardGrowth & { token: string } => !!x)
    .map(({ token, ...value }) => ({ token, value }));
}

export function useDirectoryFacts(tokens: readonly string[], enabled = true, retryKey = 0): BatchState<BoardFacts> {
  return useBatched(tokens, readFacts, enabled, retryKey);
}

export function useBoardGrowth(tokens: readonly string[], enabled = true, retryKey = 0): BatchState<BoardGrowth> {
  return useBatched(tokens, readGrowth, enabled, retryKey);
}

/** Mode 2: the boards with the most open roles in `field`, with their facts. undefined = not asked or in flight. */
export interface FieldBoards { rows: BoardFacts[] | undefined; failed: boolean }
export function useFieldBoards(field: DirectoryField | "", retryKey = 0): FieldBoards {
  const [state, setState] = useState<{ field: string; rows: BoardFacts[] | undefined; failed: boolean }>({ field: "", rows: undefined, failed: false });
  useEffect(() => {
    if (!field) return;
    let cancelled = false;
    setState({ field, rows: undefined, failed: false });
    (async () => {
      try {
        const res = await rpc("get_company_directory_facts", { p_tokens: null, p_category: field });
        if (cancelled) return;
        if (!res || res.error || !Array.isArray(res.data)) { setState({ field, rows: undefined, failed: true }); return; }
        setState({ field, rows: (res.data as unknown[]).map(readFactsRow).filter((x): x is BoardFacts => !!x && x.fieldOpen !== null), failed: false });
      } catch {
        if (!cancelled) setState({ field, rows: undefined, failed: true });
      }
    })();
    return () => { cancelled = true; };
  }, [field, retryKey]);
  if (!field || state.field !== field) return { rows: undefined, failed: false };
  return { rows: state.rows, failed: state.failed };
}
