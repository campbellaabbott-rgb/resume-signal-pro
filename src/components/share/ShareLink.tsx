/**
 * ONE SHARE CONTROL FOR EVERY PAGE PEOPLE PASS ON (get found, round 30).
 *
 * Two buttons, the same on a posting, a company page, a field, field x city
 * or hub lander and a data study:
 *   - Copy link: the Clipboard API, a textarea + execCommand fallback, and when
 *     both refuse, the link in a selected read-only box to copy by hand. The
 *     button reads "Copied" for a moment and a polite live region says so.
 *   - Share…: the device's own share sheet (Web Share API), drawn only where
 *     the browser has one. Closing the sheet says and counts nothing; any other
 *     refusal copies the link instead.
 *
 * THE LINK is the page's canonical (page-address.ts: what its head wrote),
 * clean (share-url.ts: no query, no tag), plus a study's edition anchor when
 * the page names one. A page whose head is noindex draws no control.
 *
 * NO LAYOUT SHIFT: both buttons are drawn on the first render (no baked HTML
 * is hydrated: main.tsx uses createRoot), their height is fixed, and the
 * "Copied" label shares one grid cell with "Copy link", so the wider of the two
 * sets the width whichever shows. Only a refused clipboard adds a row, under
 * the reader's own click.
 *
 * COUNTED as a job_board view, the board's existing share event: a posting as
 * posting_share (method, id, surface page: unchanged), every other page as
 * page_share (method, its share-card family, page). Both are words the
 * writer's job_board rule admits (track-ab-event/allowlist.ts), and the mirror
 * puts them on the owner dashboard's funnel-events and event-name views.
 */
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { Check, Link2, Share2 } from "lucide-react";
import { getVisitorId, postTrackEvent } from "@/lib/track-transport";
import { shareCardIdFor } from "../../../scripts/share-cards.mjs";
import { currentPageAddress, subscribePageAddress } from "./page-address";
import { copyToClipboard, shareUrlFor, SHARE_SITE } from "./share-url";

export type ShareMethod = "native" | "copy" | "manual";

export interface ShareLinkProps {
  /** A study's dated edition anchor (an element id on the page), e.g. "study-2026-12". */
  hash?: string | null;
  /** The title the share sheet shows; the head's own title when omitted. */
  title?: string;
  /** Records one share; the default counts it as job_board page_share. */
  onShared?: (method: ShareMethod) => void;
  className?: string;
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
export function sharedLinkHere(hash?: string | null): string {
  const a = currentPageAddress();
  return shareUrlFor(a ? a.url : `${SHARE_SITE}${here()}`, hash);
}

const BUTTON =
  "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-ring coarse:h-11";

export default function ShareLink({ hash, title, onShared, className }: ShareLinkProps) {
  const { t } = useTranslation();
  const address = useSyncExternalStore(subscribePageAddress, currentPageAddress, () => null);
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const box = useRef<HTMLInputElement | null>(null);
  const boxId = useId();
  const record = onShared ?? recordPageShare;

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  useEffect(() => {
    if (manual && box.current) {
      box.current.focus();
      box.current.select();
    }
  }, [manual]);

  if (address?.noIndex) return null;

  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  const copy = async (url: string) => {
    const ok = await copyToClipboard(url);
    record(ok ? "copy" : "manual");
    if (ok) {
      setManual(null);
      setCopied(true);
      setSaid(t("siteShell.share.copiedSaid", "Link copied"));
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => { setCopied(false); setSaid(""); }, COPIED_FOR_MS);
    } else {
      setCopied(false);
      setManual(url);
      setSaid(t("siteShell.share.failed", "Couldn't copy the link. It is selected in the box below: copy it from there."));
    }
  };

  const onCopy = () => void copy(sharedLinkHere(hash));

  const onShare = async () => {
    const url = sharedLinkHere(hash);
    const shownTitle = title ?? currentPageAddress()?.title ?? (typeof document !== "undefined" ? document.title : "");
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
      className={`flex flex-wrap items-center gap-2 ${className ?? ""}`.trim()}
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
