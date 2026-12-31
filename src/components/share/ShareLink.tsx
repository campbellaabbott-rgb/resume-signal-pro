/**
 * ONE SHARE CONTROL FOR EVERY PAGE PEOPLE PASS ON (get found, round 30).
 *
 * Three controls, the same on a posting, a company page, a field, field x city
 * or hub lander and a data study:
 *   - Copy link: the Clipboard API, a textarea + execCommand fallback, and when
 *     both refuse, the link in a selected read-only box to copy by hand. The
 *     button reads "Copied" for a moment and a polite live region says so.
 *   - Share…: the device's own share sheet (Web Share API), drawn only where
 *     the browser has one. Closing the sheet says and counts nothing; any other
 *     refusal copies the link instead.
 *   - Email it (round 31): a plain mailto: link, no recipient, the reader's own
 *     mail app; subject = the page's title, body = one line in the reader's
 *     language and the same link Copy link copies (share-url.ts mailtoFor:
 *     encoded, length-safe). Nothing is sent from our servers.
 *
 * THE LINK is the page's canonical (page-address.ts: what its head wrote),
 * with no query but its family's tag (share-url.ts SHARE_TAGS: the posting
 * page's existing one, nothing elsewhere), plus a study's edition anchor when
 * the page names one. A page whose head is noindex, or not its own page
 * (a stub or duplicate the bake wrote, SEO.tsx), or that its page marks
 * `hidden` (a lander whose read has not landed, a company with no written
 * page) offers no control: an empty row of the same height stands in, so the
 * page never moves when that is learned.
 *
 * NO LAYOUT SHIFT: both buttons are drawn on the first render (no baked HTML
 * is hydrated: main.tsx uses createRoot), their height is fixed, and the
 * "Copied" label shares one grid cell with "Copy link", so the wider of the two
 * sets the width whichever shows. Only a refused clipboard adds a row, under
 * the reader's own click.
 *
 * COUNTED as a job_board view, the board's existing share event: a posting as
 * posting_share (method, id, surface page: unchanged), every other page as
 * page_share (method, its share-card family, page). Email it counts as
 * method "email" in the same event. Both are words the
 * writer's job_board rule admits (track-ab-event/allowlist.ts), and the mirror
 * puts them on the owner dashboard's funnel-events and event-name views.
 */
import { useEffect, useId, useRef, useState, useSyncExternalStore, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { Check, Link2, Mail, Share2 } from "lucide-react";
import { getVisitorId, postTrackEvent } from "@/lib/track-transport";
import { shareCardIdFor } from "../../../scripts/share-cards.mjs";
import { currentPageAddress, subscribePageAddress } from "./page-address";
import { copyToClipboard, mailtoFor, shareUrlFor, SHARE_SITE, type ShareFamily } from "./share-url";

export type ShareMethod = "native" | "copy" | "manual" | "email";

export interface ShareLinkProps {
  /** A study's dated edition anchor (an element id on the page), e.g. "study-2026-12". */
  hash?: string | null;
  /**
   * The page's canonical when the page knows it better than its head can (a
   * secondary board's company page after an in-app navigation: the landers
   * manifest names the primary's page, the head only its own path). Cleaned
   * like any other.
   */
  url?: string | null;
  /** The family whose SHARE_TAGS the link carries (share-url.ts); none: the clean canonical. */
  family?: ShareFamily;
  /** The title the share sheet shows and the email's subject; the head's own title when omitted. */
  title?: string;
  /** Records one share; the default counts it as job_board page_share. */
  onShared?: (method: ShareMethod) => void;
  className?: string;
  /**
   * Draw no buttons, only the row's space: the page does not know yet, or knows
   * not, that its address is one to pass on (a lander still reading, or below
   * its bar; a company page the bake did not write).
   */
  hidden?: boolean;
}

/** How long the button reads "Copied". */
export const COPIED_FOR_MS = 2500;

const here = () => {
  try { return window.location.pathname; } catch { return "/"; }
};

function recordPageShare(method: ShareMethod): void {
  const page = here();
  postTrackEvent({
    testName: "job_board",
    variant: "page_share",
    eventType: "view",
    visitorId: getVisitorId(),
    metadata: { method, family: shareCardIdFor(page) ?? "other", page },
  });
}

/** The link this page shares now: its head's canonical, else this address's path. */
export function sharedLinkHere(hash?: string | null, url?: string | null, family?: ShareFamily | null): string {
  if (url) return shareUrlFor(url, hash, family);
  const a = currentPageAddress();
  return shareUrlFor(a ? a.url : `${SHARE_SITE}${here()}`, hash, family);
}

const BUTTON =
  "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-ring coarse:h-11";

const ROW = "flex flex-wrap items-center gap-2";

export default function ShareLink({ hash, url: pageUrl, family, title, onShared, className, hidden }: ShareLinkProps) {
  const { t } = useTranslation();
  const address = useSyncExternalStore(subscribePageAddress, currentPageAddress, () => null);
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const box = useRef<HTMLInputElement | null>(null);
  const boxId = useId();
  const alive = useRef(true);
  const record = onShared ?? recordPageShare;
  // A repeated message must still change the live region's text to be read again.
  const say = (m: string) => setSaid((prev) => (m && prev === m ? `${m}\u200b` : m));

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; if (timer.current) clearTimeout(timer.current); };
  }, []);
  // A new address (one page instance across two field pages): nothing of the last one stays.
  const linkNow = pageUrl ?? address?.url ?? "";
  useEffect(() => {
    setCopied(false);
    setManual(null);
    setSaid("");
  }, [linkNow]);
  useEffect(() => {
    if (manual && box.current) {
      box.current.focus();
      box.current.select();
    }
  }, [manual]);

  if (hidden || address?.noIndex) {
    return <div aria-hidden="true" data-share-control-placeholder="" className={`${ROW} h-9 coarse:h-11 ${className ?? ""}`.trim()} />;
  }

  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const pageTitle = () => title ?? currentPageAddress()?.title ?? (typeof document !== "undefined" ? document.title : "");
  const emailHref = () => mailtoFor(
    pageTitle(),
    family === "posting"
      ? t("siteShell.share.emailBodyPosting", "I found this job on Resume Booster and thought of you:")
      : t("siteShell.share.emailBody", "I found this on Resume Booster and thought of you:"),
    sharedLinkHere(hash, pageUrl, family),
  );
  // The href is read again on the click itself, so it is the link as it is now.
  const onEmail = (e: MouseEvent<HTMLAnchorElement>) => {
    e.currentTarget.href = emailHref();
    record("email");
  };

  const copy = async (url: string) => {
    const ok = await copyToClipboard(url);
    record(ok ? "copy" : "manual");
    if (!alive.current) return;
    if (ok) {
      setManual(null);
      setCopied(true);
      say(t("siteShell.share.copiedSaid", "Link copied"));
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => { setCopied(false); setSaid(""); }, COPIED_FOR_MS);
    } else {
      setCopied(false);
      setManual(url);
      say(t("siteShell.share.failed", "Couldn't copy the link. It is selected in the box below: copy it from there."));
    }
  };

  const onCopy = () => void copy(sharedLinkHere(hash, pageUrl, family));

  const onShare = async () => {
    const url = sharedLinkHere(hash, pageUrl, family);
    const shownTitle = pageTitle();
    try {
      await navigator.share({ title: shownTitle, url });
      record("native");
      return;
    } catch (e) {
      // The reader closed the sheet: nothing to say. Any other refusal copies instead.
      if ((e as { name?: string })?.name === "AbortError") return;
    }
    await copy(url);
  };

  return (
    <div
      role="group"
      aria-label={t("siteShell.share.group", "Share this page")}
      data-share-control=""
      className={`${ROW} ${className ?? ""}`.trim()}
    >
      <button type="button" onClick={onCopy} className={BUTTON} data-share-copy="">
        {copied
          ? <Check className="h-4 w-4" aria-hidden="true" />
          : <Link2 className="h-4 w-4" aria-hidden="true" />}
        <span className="grid">
          <span aria-hidden={copied || undefined} className={`col-start-1 row-start-1 ${copied ? "invisible" : ""}`.trim()}>{t("siteShell.share.copy", "Copy link")}</span>
          <span aria-hidden={!copied || undefined} className={`col-start-1 row-start-1 ${copied ? "" : "invisible"}`.trim()}>{t("siteShell.share.copied", "Copied")}</span>
        </span>
      </button>
      {canShare && (
        <button type="button" onClick={() => void onShare()} className={BUTTON} data-share-native="">
          <Share2 className="h-4 w-4" aria-hidden="true" />
          {t("siteShell.share.native", "Share…")}
        </button>
      )}
      <a href={emailHref()} onClick={onEmail} className={BUTTON} data-share-email="">
        <Mail className="h-4 w-4" aria-hidden="true" />
        {t("siteShell.share.email", "Email it")}
        <span className="sr-only"> {t("siteShell.share.emailHint", "(opens your email app)")}</span>
      </a>
      <span role="status" aria-live="polite" className="sr-only">{said}</span>
      {manual && (
        <div className="basis-full">
          <label htmlFor={boxId} className="sr-only">{t("siteShell.share.manualLabel", "Link to this page")}</label>
          <input
            id={boxId}
            ref={box}
            type="text"
            readOnly
            value={manual}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full rounded-md border border-border bg-background px-2 py-1.5 font-mono text-xs text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
      )}
    </div>
  );
}
