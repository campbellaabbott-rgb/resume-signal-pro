/**
 * PARTNER CREDIT CLICKS AND PAGES SHOWING A BOARD (get-found round 28; owner
 * 2026-12-31: "Carry a campaign tag").
 *
 * Two boxes for the "Where visitors come from and what they do" panel, read
 * from the get_found view's partner_credit and embeds keys (migration
 * 20261231070000):
 *
 *   Credit line clicks   visits that landed from a partner's "Jobs from Resume
 *                        Booster" line (utm_medium=widget, utm_campaign=credit):
 *                        a part of the Partner sites row, never added to it;
 *                        every stage; by the link's source (widget, partner-sc,
 *                        a board's own tag, never a host) and referring host.
 *                        The builder page's own preview clicks are apart.
 *   Pages showing a board  a board's frame on a partner's page records its own
 *                        session_start: a page view, not a visit, so it is in no
 *                        visit count. Frame loads, and the partner sites (by
 *                        referring host) that showed a general board; a quiet
 *                        board (a list or its own tag) sends no referrer.
 *
 * Without the migration both boxes say so; every other number in the panel is
 * unchanged.
 */
import { fmt, obj, pct, rows } from "./api";

export const PARTNER_CREDIT_MIGRATION = "20261231070000";

export function PartnerCredit({ d }: { d: Record<string, unknown> }) {
  if (!("partner_credit" in d) || !("embeds" in d)) {
    return (
      <p className="text-xs text-muted-foreground" data-gf-credit-off>
        Credit line clicks and pages showing a board are not counted apart yet: the database does not list them (migration {PARTNER_CREDIT_MIGRATION} not applied). Until it is, credit clicks are inside Partner sites, and a board's frame loads read as visits from other sites.
      </p>
    );
  }
  const pc = obj(d.partner_credit);
  const em = obj(d.embeds);
  const sources = rows(pc.by_source);
  const refHosts = rows(pc.by_referring_host);
  const frameHosts = rows(em.by_host);
  const n = (k: string, o: Record<string, unknown> = pc) => <span className="tabular-nums text-foreground" data-gf-credit-n={k}>{fmt(o[k])}</span>;
  return (
    <div className="grid md:grid-cols-2 gap-3">
      <section aria-label="Credit line clicks" className="rounded-lg border border-border p-2 text-xs" data-gf-credit>
        <h4 className="font-semibold text-foreground mb-1">Credit line clicks</h4>
        <p className="text-muted-foreground mb-1">Visits that landed from the “Jobs from Resume Booster” line partners paste under a board (its link carries utm_campaign=credit). A part of the Partner sites row above, never added to it; the same visits, filters and steps. Clicks on the builder page's own preview are apart.</p>
        <p data-gf-credit-totals>
          Visits {n("visits")} ({pct(pc.visits, pc.partner_visits)} of Partner sites' {fmt(pc.partner_visits)}), people {n("people")}; searched {n("searched")}, alert sign-ups {n("alert_signups")}, confirmed {n("alert_confirmed")}, shared {n("shared")}, apply clicks {n("applied")}, account sign-ups {n("signed_up")}.
        </p>
        <p className="text-muted-foreground" data-gf-credit-rest>From the boards' own links: {n("board_link_visits")}; builder preview clicks: {n("builder_preview_clicks")}.</p>
        {sources.length ? (
          <p className="mt-1" data-gf-credit-sources>By the link's source: {sources.map((r) => `${String(r.source)} ${fmt(r.visits)}`).join(" · ")}</p>
        ) : null}
        {refHosts.length ? (
          <p className="mt-0.5 text-muted-foreground" data-gf-credit-hosts>By the page it was on (a second-chance or tagged board sends none: (none)): {refHosts.map((r) => `${String(r.host)} ${fmt(r.visits)}`).join(" · ")}</p>
        ) : null}
      </section>
      <section aria-label="Pages showing a board" className="rounded-lg border border-border p-2 text-xs" data-gf-embeds>
        <h4 className="font-semibold text-foreground mb-1">Pages showing a board</h4>
        <p className="text-muted-foreground mb-1">Times a board's frame drew itself on someone's page, once per tab visit (reloads and further pages in the same tab are one). A page view on their site, not a visit to ours, so it is in no count above. Partner sites are the referring hosts of general boards; a second-chance or tagged board sends none; a preview link opened from an assistant, a search or a social page is no partner page. A floor: a frame loads only near the screen, and records only where analytics runs.</p>
        <p data-gf-embeds-totals>Frame loads {n("frame_loads", em)}, browsers {n("browsers", em)}, partner sites {n("partner_hosts", em)}, loads with no referrer {n("no_referrer_loads", em)}, preview links opened elsewhere {n("not_partner_loads", em)}, searches in a frame {n("searches_in_frames", em)}.</p>
        {frameHosts.length ? (
          <ul className="mt-1 space-y-0.5" data-gf-embeds-hosts>
            {frameHosts.map((r) => <li key={String(r.host)}>{String(r.host)}: {fmt(r.frame_loads)}</li>)}
          </ul>
        ) : null}
      </section>
    </div>
  );
}
