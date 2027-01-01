/**
 * THE ADDRESS THE PAGE ON SCREEN STANDS UNDER (get found, round 30).
 *
 * The share control copies a page's canonical URL, never the address bar: the
 * bar can carry a search (?q=), a campaign tag, an open posting (?job=) or a
 * fragment, and a duplicate posting's canonical is its twin's. The one place
 * that knows the canonical is the page's head (src/components/seo/SEO.tsx),
 * so the head publishes it here and the control reads it. With it rides
 * whether the head is noindex: a noindex page offers no link to pass on.
 *
 * One entry: the head of the page on screen. A page's head withdraws its entry
 * when it unmounts, and an entry names the address-bar path it was published
 * under, so a control never reads the page it replaced.
 */

export interface PageAddress {
  /** The canonical URL the head wrote (absolute, on the site's own origin). */
  url: string;
  /** True when the head carries noindex. */
  noIndex: boolean;
  /** The title the head shows. */
  title: string;
  /** window.location.pathname when the head published it. */
  pathname: string;
}

let current: PageAddress | null = null;
const listeners = new Set<() => void>();
const emit = () => { for (const l of listeners) l(); };

/** The head's own entry; returns the withdrawal, which clears only that entry. */
export function publishPageAddress(a: PageAddress): () => void {
  current = a;
  emit();
  return () => {
    if (current === a) {
      current = null;
      emit();
    }
  };
}

/** The entry for the page on screen, or null when its head has not published one. */
export function currentPageAddress(): PageAddress | null {
  if (!current) return null;
  let here = "";
  try { here = window.location.pathname; } catch { /* no window */ }
  return current.pathname === here ? current : null;
}

export function subscribePageAddress(l: () => void): () => void {
  listeners.add(l);
  return () => { listeners.delete(l); };
}

/** Tests only. */
export function __resetPageAddressForTests(): void {
  current = null;
  emit();
}
