/**
 * THE LINK A SHARE PASSES ON (get found, round 30).
 *
 * The page's canonical URL on the site's own origin: no query, no campaign
 * tag, no fragment but the one the page names (a study's dated edition,
 * #study-2026-12, so the link lands on the edition the reader was citing).
 * Never a preview host's or a local address: the copied link is what the
 * head's canonical says.
 *
 * NO TRACKING TAGS (round 30 brief, 2026-12-31: the owner has not chosen
 * tagging yet). SHARE_TAGS is the one place a tag would be added
 * (get found rounds 38-40, UTM tagging); until the owner chooses, it is empty
 * and a shared link is the canonical as it is. The posting page's earlier
 * utm_source=share&utm_medium=posting_link tag is dropped with it: a copied
 * link with a tag is a second address for the same page.
 */
import { publicPath } from "@/lib/public-href";

export const SHARE_SITE = "https://resumebooster.work";

/** Query tags a shared link carries: none until the owner chooses tagging. */
export const SHARE_TAGS: Readonly<Record<string, string>> = Object.freeze({});

/** A fragment a page may name: an element id, letters, digits, - and _. */
const FRAGMENT = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;

/**
 * The shared link for a canonical URL (or path): the site's origin, the
 * canonical's path in the bake's spelling, SHARE_TAGS, and `hash` when it is
 * a plain element id.
 */
export function shareUrlFor(canonical: string, hash?: string | null): string {
  let path = "/";
  try {
    path = new URL(canonical, SHARE_SITE).pathname || "/";
  } catch {
    path = "/";
  }
  const u = new URL(publicPath(path), SHARE_SITE);
  for (const [k, v] of Object.entries(SHARE_TAGS)) u.searchParams.set(k, v);
  const h = String(hash ?? "").replace(/^#/, "");
  u.hash = FRAGMENT.test(h) ? h : "";
  return u.toString();
}

/**
 * Copies text: the Clipboard API, and where it is missing or refuses (an
 * older browser, a page not in focus, a permission), a selected off-screen
 * textarea and execCommand("copy"). True when either reported success.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the textarea */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "0";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    const ok = typeof document.execCommand === "function" && document.execCommand("copy");
    ta.remove();
    return !!ok;
  } catch {
    return false;
  }
}
