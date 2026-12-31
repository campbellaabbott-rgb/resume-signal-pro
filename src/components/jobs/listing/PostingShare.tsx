/**
 * SHARE THIS JOB, FROM THE POSTING'S OWN PAGE (owner, 2026-12-12: "continue
 * with our plg motion").
 *
 * The board's cards carry Copy link in their ⋯ menu; the standalone posting
 * page, where search engines send people, had no way to pass a job on. A job
 * sent to a friend is the cheapest new visitor the site can get.
 *
 * Since get found round 30 this is the site's one share control
 * (src/components/share/ShareLink.tsx), the same on every page people pass
 * on: Copy link everywhere, the device's share sheet where the browser has
 * one, the link in a selected box when the clipboard refuses.
 *
 * The link is the posting's canonical as its head wrote it (a duplicate the
 * bake pointed at its twin shares the twin), with no query or hash of its own
 * and the tag this page has always added, utm_source=share&utm_medium=
 * posting_link (share-url.ts SHARE_TAGS.posting), so a visit it brings is
 * counted apart from search.
 *
 * Counted as before: job_board views posting_share (method native, copy or
 * manual; the posting's id; surface page).
 */
import ShareLink, { type ShareMethod } from "@/components/share/ShareLink";
import { shareUrlFor } from "@/components/share/share-url";
import { getVisitorId, postTrackEvent } from "@/lib/track-transport";

/** A posting's shared link: its canonical path on the site, with the posting share tag. */
export function sharedPostingUrl(origin: string, pathname: string): string {
  return shareUrlFor(new URL(pathname, origin).toString(), null, "posting");
}

const track = (method: ShareMethod, id: string) =>
  postTrackEvent({ testName: "job_board", variant: "posting_share", eventType: "view", visitorId: getVisitorId(), metadata: { method, id, surface: "page" } });

export default function PostingShare({ id, title }: { id: string; title: string }) {
  return <ShareLink family="posting" title={title} onShared={(m) => track(m, id)} />;
}
