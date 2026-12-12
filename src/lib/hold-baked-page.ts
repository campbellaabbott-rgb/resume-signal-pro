/**
 * A PAGE THAT IS STILL LOADING ITS FIRST DATA KEEPS THE BAKED PAGE ON SCREEN
 * (owner, 2026-12-08: "content on the site takes a long time to load").
 *
 * Measured live on /jobs (Playwright, 2026-12-08): the baked board was on
 * screen with 467 posting rows by about 3.7 s; React's first commit then took
 * it off and drew five skeleton rows, and the rows came back only when the
 * board's reads landed, a second or more later on a fast machine. The reader
 * saw jobs, then placeholders, then jobs. The posting page already holds its
 * baked page while its one read is in flight (JobPosting.tsx, PERFORMANCE-5),
 * by drawing a hidden, marked <main> in place of the page.
 *
 * A board page cannot return early the same way: it is one large component
 * whose effects attach to the nodes it draws (the load-more sentinel, the
 * scroll restore), and an early return would mount them later than those
 * effects run. So the page draws all of itself, hidden and marked pending
 * (ROUTE_PENDING_ATTRIBUTE), and main.tsx keeps the baked page beside it. The
 * commit that brings the first answer (or its failure) drops both in one DOM
 * write, and keep-prerendered-page.ts removes the baked nodes in the same task,
 * so no frame shows both pages and none shows neither.
 *
 * The hold applies only while a baked page is on screen (the first load of a
 * prerendered address); after a client-side navigation nothing baked is left
 * and the page shows its own loading state as before. It is released for good
 * once released, so a later refresh never hides the page again, and at
 * HOLD_CAP_MS whatever happened, so a read that never answers cannot keep the
 * app off the screen (the baked page is real but not interactive beyond its
 * links and forms).
 */
import { useEffect, useState } from "react";
import { ROUTE_PENDING_ATTRIBUTE, prerenderedPageShowing } from "@/lib/keep-prerendered-page";

export const HOLD_CAP_MS = 10_000;

export type HoldProps = { hidden?: boolean; [ROUTE_PENDING_ATTRIBUTE]?: "" };

/**
 * Props for the page's outermost element: `hidden` and the pending mark while
 * the baked page should stay, nothing once `settled` (the first data read has
 * answered or failed) or the cap has passed.
 */
export function useHoldBakedPage(settled: boolean, capMs: number = HOLD_CAP_MS): HoldProps {
  const [hold, setHold] = useState(() => typeof document !== "undefined" && prerenderedPageShowing());
  // Released for good: the render that sees `settled` already draws the page,
  // and this latch keeps a later reload of the data from hiding it again.
  useEffect(() => { if (hold && settled) setHold(false); }, [hold, settled]);
  useEffect(() => {
    if (!hold) return;
    const id = setTimeout(() => setHold(false), capMs);
    return () => clearTimeout(id);
  }, [hold, capMs]);
  return hold && !settled ? { hidden: true, [ROUTE_PENDING_ATTRIBUTE]: "" } : {};
}
