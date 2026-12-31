/**
 * THE OWNER READS CREDIT CLICKS AND PAGES SHOWING A BOARD (get-found round 28).
 *
 * src/pages/admin/analytics/getfound-partner.tsx, the two boxes the "Where
 * visitors come from and what they do" panel shows from the get_found view's
 * partner_credit and embeds keys (migration 20261231070000). The panel mounts
 * it through ~/.config/resumebooster/get-found-1230/r28/getfound-panel-mount.patch
 * (getfound.tsx is round 43's file until it merges).
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { PartnerCredit, PARTNER_CREDIT_MIGRATION } from "@/pages/admin/analytics/getfound-partner";

afterEach(() => cleanup());

const ANSWER = {
  partner_credit: {
    visits: 2, people: 2, searched: 0, alert_signups: 1, alert_confirmed: 0, shared: 0, applied: 1, signed_up: 0,
    partner_visits: 4, board_link_visits: 1, builder_preview_clicks: 1,
    by_source: [{ source: "partner-sc", visits: 1, alert_signups: 0, applied: 1 }, { source: "widget", visits: 1, alert_signups: 1, applied: 0 }],
    by_referring_host: [{ host: "(none)", visits: 1 }, { host: "partner.example", visits: 1 }],
  },
  embeds: {
    frame_loads: 4, browsers: 4, searches_in_frames: 1, partner_hosts: 2, no_referrer_loads: 1, not_partner_loads: 0,
    by_host: [{ host: "a.example", frame_loads: 2 }, { host: "(no referrer)", frame_loads: 1 }, { host: "b.example", frame_loads: 1 }],
  },
};

describe("the credit and embeds boxes", () => {
  it("say what is counted, as a part of the partner row, with every stage and the sources", () => {
    const { container } = render(<PartnerCredit d={ANSWER} />);
    const credit = container.querySelector("[data-gf-credit]")!;
    expect(credit.textContent).toContain("utm_campaign=credit");
    expect(credit.textContent).toContain("never added to it");
    expect(container.querySelector('[data-gf-credit-n="visits"]')!.textContent).toBe("2");
    expect(container.querySelector("[data-gf-credit-totals]")!.textContent).toContain("50.0%");
    expect(container.querySelector("[data-gf-credit-sources]")!.textContent).toBe("By the link's source: partner-sc 1 · widget 1");
    expect(container.querySelector("[data-gf-credit-rest]")!.textContent).toContain("builder preview clicks: 1");
    expect(container.querySelector("[data-gf-credit-hosts]")!.textContent).toContain("partner.example 1");
  });

  it("count pages showing a board as frame loads and partner sites, apart from every visit", () => {
    const { container } = render(<PartnerCredit d={ANSWER} />);
    const em = container.querySelector("[data-gf-embeds]")!;
    expect(em.textContent).toContain("not a visit to ours");
    expect(container.querySelector('[data-gf-embeds-totals] [data-gf-credit-n="partner_hosts"]')!.textContent).toBe("2");
    expect(container.querySelector('[data-gf-embeds-totals] [data-gf-credit-n="frame_loads"]')!.textContent).toBe("4");
    expect([...container.querySelectorAll("[data-gf-embeds-hosts] li")].map((l) => l.textContent)).toEqual(["a.example: 2", "(no referrer): 1", "b.example: 1"]);
  });

  it("say the migration is not applied when the keys are absent, and show no zeros", () => {
    const { container } = render(<PartnerCredit d={{ totals: { visits: 3 } }} />);
    expect(container.querySelector("[data-gf-credit-off]")!.textContent).toContain(`migration ${PARTNER_CREDIT_MIGRATION} not applied`);
    expect(container.querySelector("[data-gf-credit]")).toBeNull();
    expect(PARTNER_CREDIT_MIGRATION).toBe("20261231070000");
  });
});
