/**
 * RE-RENDER WHEN A TIME PASSES (acct round 2, T11). "Your allowance resets
 * 14:05" hid Try again until then, but nothing drew the card again at 14:05,
 * so the message stayed with no button until a reload. This draws the caller
 * once more just after `iso`, so a reset that has passed shows Try again.
 */
import { useEffect, useState } from "react";

/** The longest wait one timer takes (setTimeout overflows past ~24.8 days). */
const MAX_WAIT_MS = 2 ** 31 - 1;

export function useRerenderAt(iso: string | null | undefined): void {
  const [, bump] = useState(0);
  useEffect(() => {
    const at = iso ? Date.parse(iso) : NaN;
    if (!Number.isFinite(at)) return;
    const wait = at - Date.now();
    if (wait <= 0) return;
    // A little past the time, so the caller's "is it still in the future?" reads false.
    const timer = setTimeout(() => bump((n) => n + 1), Math.min(wait + 250, MAX_WAIT_MS));
    return () => clearTimeout(timer);
  }, [iso]);
}
