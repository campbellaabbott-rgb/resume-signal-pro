/**
 * SHARE THIS JOB, FROM THE POSTING'S OWN PAGE (owner, 2026-12-12: "continue
 * with our plg motion").
 *
 * The board's cards carry Copy link in their ⋯ menu; the standalone posting
 * page, where search engines send people, had no way to pass a job on. A job
 * sent to a friend is the cheapest new visitor the site can get, so this is
 * one button:
 *   - on a phone or tablet (coarse pointer) with the Web Share API, the
 *     device's own share sheet (Messages, WhatsApp, mail…);
 *   - everywhere else, the link is copied, in the board's own words
 *     (jobsPage.share / shareCopied / shareFailed, already in 9 languages);
 *     when the browser refuses the clipboard, the toast prints the link to
 *     copy by hand.
 *
 * The link is this page's own address, tagged utm_source=share and
 * utm_medium=posting_link so a visit it brings is counted apart from search.
 * Nothing about the reader is put in it.
 *
 * Counted as job_board views posting_share (method native, copy or manual),
 * a variant the writer's WORD pattern admits today: no deploy.
 */
import { Share2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "@/hooks/use-toast";
import { copyText } from "@/lib/agent-handoff";
import { getVisitorId, postTrackEvent } from "@/lib/track-transport";

export const SHARE_UTM = { utm_source: "share", utm_medium: "posting_link" } as const;

/** The page's own address, without its query or hash, tagged as a shared link. */
export function sharedPostingUrl(origin: string, pathname: string): string {
  const u = new URL(pathname, origin);
  for (const [k, v] of Object.entries(SHARE_UTM)) u.searchParams.set(k, v);
  return u.toString();
}

const track = (method: "native" | "copy" | "manual", id: string) =>
  postTrackEvent({ testName: "job_board", variant: "posting_share", eventType: "view", visitorId: getVisitorId(), metadata: { method, id, surface: "page" } });

export default function PostingShare({ id, title }: { id: string; title: string }) {
  const { t } = useTranslation();
  const share = async () => {
    const url = sharedPostingUrl(window.location.origin, window.location.pathname);
    const coarse = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
    if (coarse && typeof navigator.share === "function") {
      try {
        await navigator.share({ title, url });
        track("native", id);
        return;
      } catch (e) {
        // The reader closed the sheet: nothing to say. Any other refusal falls through to copying.
        if ((e as { name?: string })?.name === "AbortError") return;
      }
    }
    const ok = await copyText(url);
    track(ok ? "copy" : "manual", id);
    toast(ok
      ? { title: t("jobsPage.shareCopied", "Link copied — anyone can open this posting") }
      : {
          title: t("jobsPage.shareFailed", "Couldn't copy the link"),
          description: <span className="select-all break-all font-mono text-xs">{url}</span>,
        });
  };
  return (
    <button
      type="button"
      onClick={() => void share()}
      className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-sm font-medium text-foreground hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Share2 className="h-4 w-4" aria-hidden="true" />
      {t("jobsPage.share", "Share")}
    </button>
  );
}
