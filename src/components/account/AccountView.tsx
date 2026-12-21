import { useCallback, useEffect, useRef, type MouseEvent, type ReactNode } from "react";
import { useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { accountViewOf, type AccountViewName } from "@/lib/account-views";

/**
 * One view of the account page. It mounts the first time it is opened and is
 * then only hidden: switching back is instant, keeps what was typed, and
 * reads nothing twice.
 */
export function AccountView({ name, current, children }: { name: AccountViewName; current: AccountViewName; children: () => ReactNode }) {
  const opened = useRef(false);
  if (name === current) opened.current = true;
  if (!opened.current) return null;
  return <div data-account-view={name} hidden={name !== current}>{children()}</div>;
}

const SCROLL_INTENT = ["wheel", "touchmove", "keydown", "pointerdown"] as const;

/**
 * The view the address names, and the move to the section it names: scrolled
 * to and focused, so a keyboard or screen reader starts there. `settled` turns
 * true once the page's first read lands; the cards above a section have grown
 * by then, so the scroll is done once more unless the reader has moved.
 */
export function useAccountView(ready: boolean, settled: boolean) {
  const location = useLocation();
  const navigate = useNavigate();
  const how = useNavigationType();
  const view = accountViewOf(location.search, location.hash);
  const moved = useRef(false);
  const focused = useRef<string | null>(null);
  const last = useRef<{ key: string; view: AccountViewName } | null>(null);

  useEffect(() => {
    const on = () => { moved.current = true; };
    for (const e of SCROLL_INTENT) window.addEventListener(e, on, { passive: true });
    return () => { for (const e of SCROLL_INTENT) window.removeEventListener(e, on); };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const before = last.current;
    const arrived = before?.key !== location.key;
    last.current = { key: location.key, view };
    if (arrived) moved.current = false;
    else if (moved.current) return;
    // Back from Stripe lands on the plan card.
    const q = new URLSearchParams(location.search);
    const id = location.hash.slice(1) || (q.has("pro") || q.has("portal") ? "plan" : "");
    if (!id) {
      // A view opened from the tabs starts at its top; Back keeps the browser's own place.
      if (arrived && before && before.view !== view && how !== "POP") window.scrollTo(0, 0);
      return;
    }
    const frame = requestAnimationFrame(() => {
      const el = document.getElementById(id);
      if (!el) return;
      el.scrollIntoView?.({ block: "start" });
      // Once per visit, and as soon as the section exists: some wait for the first read.
      if (focused.current === location.key) return;
      focused.current = location.key;
      if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
      el.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [ready, settled, location.key, location.hash, location.search, view, how]);

  /** An in-page #link goes through the router, which opens the view that holds it. */
  const onLinkClick = useCallback((e: MouseEvent<HTMLElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const href = (e.target as Element | null)?.closest?.("a[href^='#']")?.getAttribute("href");
    if (!href || href.length < 2) return;
    e.preventDefault();
    navigate({ search: location.search, hash: href });
  }, [navigate, location.search]);

  return { view, onLinkClick };
}
