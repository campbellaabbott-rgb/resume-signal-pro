/**
 * THE LINK A SHARE PASSES ON (get found, round 30).
 *
 * The page's canonical URL on the site's own origin: no query, no campaign
 * tag, no fragment but the one the page names (a study's dated edition,
 * #study-2026-12, so the link lands on the edition the reader was citing).
 * Never a preview host's or a local address: the copied link is what the
 * head's canonical says.
 *
 * TAGS, ONE ENTRY PER PAGE FAMILY (coordinator, 2026-12-31: keep what exists,
 * add nothing the owner has not decided). SHARE_TAGS is the one place a shared
 * link's tag is set (get found rounds 38-40, UTM tagging, are the owner's
 * choice). Today only the posting page carries one, the
 * utm_source=share&utm_medium=posting_link it has added since 2026-12-12;
 * every other family's link is the canonical as it is.
 */
import { publicPath } from "@/lib/public-href";

export const SHARE_SITE = "https://resumebooster.work";

/** A family a share control names (ShareLink's `family`). */
export type ShareFamily = "posting";

/** Query tags a shared link carries, per family: the posting page's existing tag, nothing else. */
export const SHARE_TAGS: Readonly<Record<ShareFamily, Readonly<Record<string, string>>>> = Object.freeze({
  posting: Object.freeze({ utm_source: "share", utm_medium: "posting_link" }),
});

/** A fragment a page may name: an element id, letters, digits, - and _. */
const FRAGMENT = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;

/**
 * The shared link for a canonical URL (or path): the site's origin, the
 * canonical's path in the bake's spelling, the family's SHARE_TAGS (none when
 * no family is named), and `hash` when it is a plain element id.
 */
export function shareUrlFor(canonical: string, hash?: string | null, family?: ShareFamily | null): string {
  let path = "/";
  try {
    path = new URL(canonical, SHARE_SITE).pathname || "/";
  } catch {
    path = "/";
  }
  const u = new URL(publicPath(path), SHARE_SITE);
  const tags: Readonly<Record<string, string>> = (family && SHARE_TAGS[family]) || {};
  for (const [k, v] of Object.entries(tags)) u.searchParams.set(k, v);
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

/**
 * SEND TO A FRIEND (get found, round 31): a mailto: link the reader's own mail
 * app opens. No recipient (the reader types one), the page's title as the
 * subject, and a short line in the reader's language with the same link Copy
 * link copies. Nothing is sent from our servers.
 *
 * Encoded per RFC 6068: every value through encodeURIComponent, so the link's
 * own ?, & and = stay inside the body; line breaks as CRLF (%0D%0A).
 *
 * LENGTH-SAFE: some mail handlers refuse or cut a mailto: past ~2,000
 * characters. The subject is cut first (by whole characters, with an
 * ellipsis), then the line before the link; the link itself is never cut
 * (a canonical path is far shorter; were one ever longer, the href is the
 * link alone and over the limit, never a cut link).
 */
export const MAILTO_MAX = 2000;
/** The longest subject kept, in characters (code points). */
export const MAILTO_SUBJECT_MAX = 150;

const cut = (s: string, max: number): string => {
  const cps = Array.from(s);
  return cps.length <= max ? s : `${cps.slice(0, Math.max(0, max - 1)).join("").trimEnd()}…`;
};

/** The mailto: href for a page: subject = its title, body = `intro`, a blank line, `link`. */
export function mailtoFor(subject: string, intro: string, link: string): string {
  // A lone surrogate (a title cut mid-emoji upstream) would make encodeURIComponent throw.
  const whole = (s: string) => String(s ?? "").replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "\ufffd");
  const clean = (s: string) => whole(s).replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  link = whole(link);
  const href = (subj: string, line: string) => {
    const body = line ? `${line}\r\n\r\n${link}` : link;
    const parts = [] as string[];
    if (subj) parts.push(`subject=${encodeURIComponent(subj)}`);
    parts.push(`body=${encodeURIComponent(body)}`);
    return `mailto:?${parts.join("&")}`;
  };
  let subj = cut(clean(subject), MAILTO_SUBJECT_MAX);
  let line = clean(intro);
  let out = href(subj, line);
  while (out.length > MAILTO_MAX && Array.from(subj).length > 20) {
    subj = cut(subj, Math.floor(Array.from(subj).length * 0.75));
    out = href(subj, line);
  }
  if (out.length > MAILTO_MAX) { line = ""; out = href(subj, line); }
  if (out.length > MAILTO_MAX) { subj = ""; out = href(subj, line); }
  return out;
}
