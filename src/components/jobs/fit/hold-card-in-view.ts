/**
 * THE CLICKED JOB STAYS WHERE THE READER LEFT IT (Check fit round 3).
 *
 * A résumé added in the fit panel changes the board behind it once the panel
 * closes: the posting they checked moves to the top of the list, the résumé's
 * search swaps in, and "For you" reorders the cards as their fits land. On a
 * phone the page shrank under the swap, the browser clamped the scroll to the
 * footer, and when the new list arrived the clicked job was a screen away.
 *
 * holdCardInView keeps that card at the height it had on screen, after every
 * change to the page (a MutationObserver: it runs before the browser paints,
 * so the jump is never drawn) until the list settles (`ms`) or the reader
 * scrolls, taps or types themselves; while it holds, the page keeps at least the height it had, so
 * there is no footer to clamp to. Never throws; returns a release.
 */
export function holdCardInView(jobId: string, opts: { ms?: number; doc?: Document; win?: Window } = {}): () => void {
  const doc = opts.doc ?? (typeof document !== "undefined" ? document : null);
  const win = opts.win ?? (typeof window !== "undefined" ? window : null);
  if (!doc || !win) return () => {};
  const find = () => doc.querySelector<HTMLElement>(`[data-job-id="${cssEscape(jobId)}"]`);
  const card = find();
  if (!card) return () => {};
  // Where it is now, kept inside the screen (below a sticky header, above the fold).
  const anchor = Math.min(Math.max(card.getBoundingClientRect().top, 96), Math.max(96, win.innerHeight - 220));
  const body = doc.body;
  const heldMin = body.style.minHeight;
  body.style.minHeight = `${doc.documentElement.scrollHeight}px`;
  let done = false;
  const release = () => {
    if (done) return;
    done = true;
    observer?.disconnect();
    win.clearInterval(tick);
    body.style.minHeight = heldMin;
    for (const ev of STOP_EVENTS) win.removeEventListener(ev, release, true);
    win.clearTimeout(timer);
  };
  const step = () => {
    if (done) return;
    const c = find();
    if (c) {
      const delta = c.getBoundingClientRect().top - anchor;
      if (Math.abs(delta) > 2) win.scrollTo({ top: win.scrollY + delta, behavior: "instant" as ScrollBehavior });
    }
  };
  const MO = (win as unknown as { MutationObserver?: typeof MutationObserver }).MutationObserver;
  const observer = MO ? new MO(step) : null;
  observer?.observe(body, { childList: true, subtree: true });
  // A change no mutation reports (an image or font settling): checked every 100ms too.
  const tick = win.setInterval(step, 100);
  // The close that started this (an Escape, a tap on ×) is still being handled: listen after it.
  win.setTimeout(() => { if (!done) for (const ev of STOP_EVENTS) win.addEventListener(ev, release, { capture: true, passive: true }); }, 0);
  const timer = win.setTimeout(release, opts.ms ?? 8000);
  step();
  return release;
}

const STOP_EVENTS = ["wheel", "touchstart", "keydown", "mousedown"] as const;

function cssEscape(s: string): string {
  return typeof CSS !== "undefined" && typeof CSS.escape === "function" ? CSS.escape(s) : s.replace(/["\\]/g, "\\$&");
}
