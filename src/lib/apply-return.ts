import { useCallback, useEffect, useState } from "react";

/**
 * "DID YOU APPLY?" ON RETURN (acct round 7, audit U3 + T7).
 *
 * An employer's posting opened from the account (Do next "Apply now", the
 * closed-job replacements, Jobs for you, the co-pilot) recorded nothing, or,
 * in the co-pilot, marked the row Applied on the click, before anything was
 * sent. Now the click only remembers which job was opened. When the person
 * comes back to the tab, the page asks once: "Did you apply?" A Yes marks the
 * row Applied with today's date; Not yet and the close leave it as it was.
 *
 * The opened job is kept in sessionStorage, so a phone that dropped the tab
 * while the person was on the employer's site still asks after the reload.
 * The jobs already asked about are kept per account in localStorage, so the
 * same job is never asked about twice, from any of the four places.
 */
export interface ApplyOpen {
  /** The board's id for the posting, when it is on the board. */
  jobId?: string | null;
  /** The tracker row, when the job is already in the tracker. */
  rowId?: string | null;
  company: string;
  title: string;
  applyUrl: string;
  location?: string | null;
}

interface Pending { uid: string; key: string; open: ApplyOpen; at: number; left: boolean }

const PENDING_KEY = "rb:apply-return:pending";
const askedKey = (uid: string) => `rb:apply-return:asked:${uid}`;
const ASKED_CAP = 300;
/** A posting opened longer ago than this is not asked about on return. */
export const APPLY_RETURN_MAX_AGE_MS = 12 * 60 * 60 * 1000;

/** One job, whichever of the four places opened it: the board id first. */
export const applyKey = (o: Pick<ApplyOpen, "jobId" | "rowId" | "applyUrl">): string =>
  o.jobId ? `job:${o.jobId}` : o.rowId ? `row:${o.rowId}` : `url:${o.applyUrl}`;

export function readAsked(uid: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(askedKey(uid)) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch { return []; }
}
export function markAsked(uid: string, key: string): void {
  try {
    const list = readAsked(uid).filter((k) => k !== key);
    list.push(key);
    localStorage.setItem(askedKey(uid), JSON.stringify(list.slice(-ASKED_CAP)));
  } catch { /* storage full or off: asked once more at worst */ }
}
function readPending(): Pending | null {
  try {
    const p = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? "null") as Pending | null;
    return p && typeof p.uid === "string" && typeof p.key === "string" && p.open ? p : null;
  } catch { return null; }
}
function writePending(p: Pending | null): void {
  try {
    if (p) sessionStorage.setItem(PENDING_KEY, JSON.stringify(p));
    else sessionStorage.removeItem(PENDING_KEY);
  } catch { /* storage off: no question on return */ }
}

/**
 * `arm(job)` on the click that opens the employer's page; `asking` is the job
 * to ask about once the person is back; `close()` puts the question away.
 */
export function useApplyReturn(uid: string | null | undefined) {
  const [asking, setAsking] = useState<ApplyOpen | null>(null);

  const arm = useCallback((o: ApplyOpen) => {
    if (!uid) return;
    const key = applyKey(o);
    if (readAsked(uid).includes(key)) return;
    writePending({ uid, key, open: o, at: Date.now(), left: false });
  }, [uid]);

  useEffect(() => {
    if (!uid) return;
    const left = () => {
      const p = readPending();
      if (p && p.uid === uid && !p.left) writePending({ ...p, left: true });
    };
    const back = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") { left(); return; }
      const p = readPending();
      if (!p || p.uid !== uid || !p.left) return;
      writePending(null);
      if (Date.now() - p.at > APPLY_RETURN_MAX_AGE_MS) return;
      if (readAsked(uid).includes(p.key)) return;
      markAsked(uid, p.key);
      setAsking(p.open);
    };
    // Back after a reload (a phone that dropped the tab): asked at once.
    back();
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    window.addEventListener("blur", left);
    window.addEventListener("pagehide", left);
    return () => {
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
      window.removeEventListener("blur", left);
      window.removeEventListener("pagehide", left);
    };
  }, [uid]);

  const close = useCallback(() => setAsking(null), []);
  return { asking, arm, close };
}
