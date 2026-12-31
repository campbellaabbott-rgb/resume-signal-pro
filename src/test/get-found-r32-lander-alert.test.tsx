/**
 * A LANDER'S READER CAN GET ITS NEW JOBS BY EMAIL (get-found round 32,
 * 2026-12-31: return visits).
 *
 * The field x city pages, the city pages and the hubs carry the board's own
 * no-account alert (JobAlertSignup -> job-alerts), set from the page's own
 * board request. These hold: the alert keeps exactly the page's filters (the
 * function's own normaliser drops none of them), a page whose filter the
 * alert cannot carry gets no prefilled box, the consent words are the
 * existing ones (what, how often, how to stop, no box ticked), and the
 * sign-up is counted with the existing alert words.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ALERT_CATEGORIES, normaliseAlertParams } from "../../supabase/functions/job-alerts/alert";
import { admits } from "../../supabase/functions/track-ab-event/allowlist";
import { FIELD_CITY_PAIRS, fieldCityBoardBody } from "@/data/field-city-landers";
import { DEMAND_HUBS, demandHubBoardBody } from "@/data/demand-hubs";

const invoked: Array<{ fn: string; body: Record<string, unknown> }> = [];
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: async (fn: string, o: { body: Record<string, unknown> }) => { invoked.push({ fn, body: o.body }); return { data: { ok: true }, error: null }; } } },
}));
const posted: Array<Record<string, unknown>> = [];
vi.mock("@/lib/track-transport", () => ({ postTrackEvent: (e: Record<string, unknown>) => { posted.push(e); }, getVisitorId: () => "00000000-0000-4000-8000-000000000000" }));

import LanderAlert, { LANDER_ALERT_CATEGORIES, LANDER_SURFACE, alertFromBoardBody, landerAlertLabel } from "@/components/jobs/LanderAlert";
import { jobAlertVariant, type JobAlertStep } from "@/components/jobs/JobAlertSignup";

afterEach(() => { cleanup(); invoked.length = 0; posted.length = 0; });

const NOT_FILTERS = ["action", "sort", "limit", "offset", "includeFacets", "groupSimilar", "page"];
const filtersOf = (body: Record<string, unknown>) => Object.fromEntries(Object.entries(body).filter(([k]) => !NOT_FILTERS.includes(k)));
const tEn = (_k: string, d: string, v?: Record<string, unknown>) => d.replace(/\{\{(\w+)\}\}/g, (_m, n) => String(v?.[n] ?? ""));

describe("the alert keeps exactly the page's filters", () => {
  it("every field x city pair: category, place and country, all kept by job-alerts unchanged", () => {
    expect(FIELD_CITY_PAIRS.length).toBeGreaterThan(10);
    for (const pair of FIELD_CITY_PAIRS) {
      const body = fieldCityBoardBody(pair);
      const p = alertFromBoardBody(body);
      expect(p, pair.path).not.toBeNull();
      expect(p).toEqual(filtersOf(body));
      expect(normaliseAlertParams(p)).toEqual(p);
    }
  });

  it("a city page's list request (place + country) is carried whole", () => {
    const body = { action: "list", location: "Chicago, IL", country: "US", sort: "newest", limit: 60, includeFacets: false };
    const p = alertFromBoardBody(body);
    expect(p).toEqual({ location: "Chicago, IL", country: "US" });
    expect(normaliseAlertParams(p)).toEqual(p);
  });

  it("hubs: only remote is carried; entry level, part time, no degree and the second-chance list are not", () => {
    const by = Object.fromEntries(DEMAND_HUBS.map((h) => [h.slug, alertFromBoardBody(demandHubBoardBody(h))]));
    expect(by.remote).toEqual({ workMode: "remote", country: "US" });
    expect(normaliseAlertParams(by.remote)).toEqual(by.remote);
    expect(by["entry-level"]).toBeNull();
    expect(by["part-time"]).toBeNull();
    expect(by["no-degree"]).toBeNull();
    // More than the 12 boards an alert keeps: job-alerts would cut the list, so it is not offered.
    expect(by["second-chance"]).toBeNull();
  });

  it("refuses anything the alert would drop or change, rather than cutting it", () => {
    expect(alertFromBoardBody({ category: "healthcare", experience: ["entry"] })).toBeNull();
    expect(alertFromBoardBody({ remote: true })).toBeNull();
    expect(alertFromBoardBody({ location: "60601", country: "US" })).toBeNull();
    expect(alertFromBoardBody({ companies: Array.from({ length: 13 }, (_, i) => `b${i}`) })).toBeNull();
    expect(alertFromBoardBody({ companies: ["ok", "bad token!"] })).toBeNull();
    expect(alertFromBoardBody({ workMode: "anywhere" })).toBeNull();
    expect(alertFromBoardBody({ action: "list", sort: "newest" })).toBeNull();
    expect(alertFromBoardBody(null)).toBeNull();
    // A field job-alerts does not list would be dropped there, widening the alert to every field.
    expect(alertFromBoardBody({ category: "other", location: "Austin, TX" })).toBeNull();
    expect([...LANDER_ALERT_CATEGORIES]).toEqual([...ALERT_CATEGORIES]);
    const ok = alertFromBoardBody({ companies: ["acme", "acme~wd1~Careers"], country: "us" });
    expect(ok).toEqual({ companies: ["acme", "acme~wd1~Careers"], country: "US" });
    expect(normaliseAlertParams(ok)).toEqual(ok);
  });
});

describe("the heading names what the alert watches", () => {
  it("built from the kept filters", () => {
    expect(landerAlertLabel({ category: "healthcare", location: "Austin, TX", country: "US" }, tEn, () => "Healthcare")).toBe("Healthcare jobs in Austin, TX");
    expect(landerAlertLabel({ location: "Chicago, IL", country: "US" }, tEn)).toBe("jobs in Chicago, IL");
    expect(landerAlertLabel({ workMode: "remote", country: "US" }, tEn)).toBe("remote jobs in the US");
    expect(landerAlertLabel({ workMode: "remote" }, tEn)).toBe("remote jobs");
    expect(landerAlertLabel({ category: "engineering" }, tEn, () => "Engineering")).toBe("Engineering jobs");
  });
  it("names nothing it cannot name whole, so no box is drawn for it", () => {
    expect(landerAlertLabel({ workMode: "hybrid", country: "US" }, tEn)).toBeNull();
    expect(landerAlertLabel({ companies: ["acme"] }, tEn)).toBeNull();
    expect(landerAlertLabel({ q: "nurse" }, tEn)).toBeNull();
    expect(landerAlertLabel({ workMode: "remote", location: "Austin, TX" }, tEn)).toBeNull();
    expect(landerAlertLabel({ country: "US" }, tEn)).toBeNull();
    const { container } = render(<MemoryRouter><LanderAlert body={{ companies: ["acme"] }} page="/x" /></MemoryRouter>);
    expect(container.querySelector("form")).toBeNull();
    expect(container.querySelector('a[href="/job-alerts"]')).not.toBeNull();
  });
});

describe("the box on a lander", () => {
  const pair = FIELD_CITY_PAIRS[0];
  it("asks for an address with no box ticked, says how often and how to stop, and signs up the page's filters", async () => {
    const { container } = render(<MemoryRouter><LanderAlert body={fieldCityBoardBody(pair)} page={pair.path} fieldLabel={() => "Healthcare"} /></MemoryRouter>);
    const place = String(fieldCityBoardBody(pair).location);
    expect(screen.getByRole("heading").textContent).toContain(`jobs in ${place}`);
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
    expect(container.textContent).toMatch(/new matches appear/);
    expect(container.textContent).toMatch(/one click to stop/);
    expect(container.querySelector('a[href="/privacy#job-alerts"]')).not.toBeNull();
    expect(posted.map((e) => e.variant)).toEqual(["alert_shown_lander"]);
    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: "reader@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: /email me new jobs/i }));
    await waitFor(() => expect(invoked.length).toBe(1));
    expect(invoked[0].fn).toBe("job-alerts");
    expect(invoked[0].body).toMatchObject({ action: "subscribe", email: "reader@example.com", page: pair.path, params: filtersOf(fieldCityBoardBody(pair)) });
    await screen.findByText(/check your inbox/i);
    expect(posted.map((e) => e.variant)).toEqual(["alert_shown_lander", "alert_submit_lander", "alert_sent_lander"]);
    // One alert per press: the form is gone once the confirmation is sent.
    expect(screen.queryByRole("button", { name: /email me new jobs/i })).toBeNull();
  });

  it("a page whose filter the alert cannot carry links /job-alerts and signs nobody up", () => {
    const entry = DEMAND_HUBS.find((h) => h.slug === "entry-level")!;
    const { container } = render(<MemoryRouter><LanderAlert body={demandHubBoardBody(entry)} page={entry.path} /></MemoryRouter>);
    expect(container.querySelector("form")).toBeNull();
    expect(container.querySelector('a[href="/job-alerts"]')).not.toBeNull();
    expect(posted).toEqual([]);
  });
});

describe("the lander funnel is its own", () => {
  it("every lander variant is a job_board view the event writer already admits", () => {
    const steps: JobAlertStep[] = ["shown", "submit", "sent", "failed"];
    for (const step of steps) expect(admits("job_board", jobAlertVariant(step, LANDER_SURFACE), "view")).toBe(true);
    expect(jobAlertVariant("submit", LANDER_SURFACE)).toBe("alert_submit_lander");
  });
});

describe("strings", () => {
  const LOCALES = ["en", "en-GB", "es", "fr", "de", "nl", "pt", "hi", "tl"];
  const KEYS: Record<string, string[]> = { labelRemoteUs: [], labelRemote: [], labelFieldIn: ["field", "place"], labelIn: ["place"], nameRole: [], poolCut: ["n"] };
  it.each(LOCALES)("%s has every siteShell.alert word with its placeholders, naming no other product", (l) => {
    const a = JSON.parse(readFileSync(`src/i18n/shards/site-shell/${l}.json`, "utf8")).siteShell.alert as Record<string, string>;
    expect(Object.keys(a).sort()).toEqual(Object.keys(KEYS).sort());
    for (const [k, vars] of Object.entries(KEYS)) {
      expect(a[k].trim().length, k).toBeGreaterThan(3);
      expect([...a[k].matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort(), `${l}.${k}`).toEqual([...vars].sort());
      expect(a[k]).not.toMatch(/usajobs|gemini|copilot|perplexity/i);
    }
  });
});
