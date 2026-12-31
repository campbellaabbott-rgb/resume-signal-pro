/**
 * A READER CAN ASK FOR ALERTS FOR THE ROLES THEY WANT (owner, 2026-12-12: "a
 * free job alerts feature where people can sign up for free job alerts for the
 * roles they want and we send them email notifications once we add roles like
 * they identified").
 *
 * Held here:
 *   - /job-alerts takes a role, an optional place, remote-only and an address,
 *     and posts the same job-alerts subscribe as the board's box, with the
 *     role as the search words and the label naming them;
 *   - it asks for the role before anything is sent, and refuses a bad address;
 *   - after a sign-up the reader can add another role at once, and see today's
 *     matches on the board;
 *   - an alert is due 20 hours after its last mail, not six and a half days,
 *     and the send still mails nothing on a day nothing new matched;
 *   - the copy says "any day", not "once a week", in all nine languages;
 *   - the header's More menu links the page, and the router serves it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";

const invoked: Array<{ fn: string; body: Record<string, unknown> }> = [];
let reply: { data: unknown; error: unknown } = { data: { ok: true, check: "inbox" }, error: null };
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: async (fn: string, o: { body: Record<string, unknown> }) => { invoked.push({ fn, body: o.body }); return reply; } } },
}));
const posted: Array<Record<string, unknown>> = [];
vi.mock("@/lib/track-transport", () => ({ postTrackEvent: (e: Record<string, unknown>) => { posted.push(e); }, getVisitorId: () => "00000000-0000-4000-8000-000000000000" }));
vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));

import JobAlertsPage, { rolesAlertParams, rolesBoardPath } from "@/pages/JobAlertsPage";

const mount = () => render(<HelmetProvider><MemoryRouter><JobAlertsPage /></MemoryRouter></HelmetProvider>);
const fill = (role: string, place: string, email: string) => {
  fireEvent.change(screen.getByLabelText("Role you want"), { target: { value: role } });
  fireEvent.change(screen.getByLabelText("Place (optional)"), { target: { value: place } });
  fireEvent.change(screen.getByLabelText("Email address"), { target: { value: email } });
};

beforeEach(() => { reply = { data: { ok: true, check: "inbox" }, error: null }; });
afterEach(() => { cleanup(); invoked.length = 0; posted.length = 0; });

describe("what an alert from this page watches", () => {
  it("is the role's words, the place as typed and remote as the board's work mode", () => {
    expect(rolesAlertParams("  registered   nurse ", " Austin, TX ", false)).toEqual({ q: "registered nurse", location: "Austin, TX" });
    expect(rolesAlertParams("data analyst", "", true)).toEqual({ q: "data analyst", workMode: "remote" });
    expect(rolesBoardPath({ q: "data analyst", workMode: "remote" })).toBe("/jobs?q=data+analyst&mode=remote");
  });
});

describe("the page", () => {
  it("subscribes the role, place and address through job-alerts, labelled by the role", async () => {
    mount();
    fill("registered nurse", "Austin, TX", "me@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Email me new jobs" }));
    await waitFor(() => expect(invoked).toHaveLength(1));
    expect(invoked[0].fn).toBe("job-alerts");
    expect(invoked[0].body).toEqual(expect.objectContaining({
      action: "subscribe", email: "me@example.com", page: "/job-alerts",
      params: { q: "registered nurse", location: "Austin, TX" },
      label: "“registered nurse” jobs in Austin, TX",
    }));
    await screen.findByText(/Check your inbox/);
    expect(posted.map((e) => e.variant)).toEqual(["alert_shown_page", "alert_submit_page", "alert_sent_page"]);
    expect(JSON.stringify(posted)).not.toContain("me@example.com");
  });

  it("asks for the role first and sends nothing", () => {
    mount();
    fill("", "Austin", "me@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Email me new jobs" }));
    expect(screen.getByRole("alert").textContent).toMatch(/Enter the role you want/);
    expect(invoked).toHaveLength(0);
  });

  it("refuses a bad address and sends nothing", () => {
    mount();
    fill("nurse", "", "nope");
    fireEvent.click(screen.getByRole("button", { name: "Email me new jobs" }));
    expect(screen.getByRole("alert").textContent).toMatch(/valid email/);
    expect(invoked).toHaveLength(0);
  });

  it("lets the reader add another role at once, keeping the address, and links today's matches", async () => {
    mount();
    fill("data analyst", "", "me@example.com");
    fireEvent.click(screen.getByLabelText("Remote jobs only"));
    fireEvent.click(screen.getByRole("button", { name: "Email me new jobs" }));
    await screen.findByText(/Check your inbox/);
    expect(screen.getByText("remote “data analyst” jobs")).toBeTruthy();
    expect(screen.getByRole("link", { name: "See matching jobs now" }).getAttribute("href")).toBe("/jobs?q=data+analyst&mode=remote");
    fireEvent.click(screen.getByRole("button", { name: "Add another role" }));
    expect((screen.getByLabelText("Role you want") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Email address") as HTMLInputElement).value).toBe("me@example.com");
  });

  it("says when the network has signed up too often", async () => {
    reply = { data: null, error: { context: { status: 429 } } };
    mount();
    fill("nurse", "", "me@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Email me new jobs" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Too many sign-ups/);
  });
});

describe("the cadence", () => {
  const sql = readFileSync("supabase/migrations/20261212100000_job_alerts_come_on_any_day_new_roles_match.sql", "utf8");
  it("an alert is due 20 hours after its last mail, confirmed only, and the claim stays closed to browsers", () => {
    expect(sql).toMatch(/a\.last_sent_at < now\(\) - interval '20 hours'/);
    expect(sql).not.toMatch(/6 days/);
    expect(sql).toMatch(/WHERE a\.status = 'confirmed'/);
    expect(sql).toMatch(/FOR UPDATE SKIP LOCKED/);
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.job_alert_claim_batch(integer) FROM PUBLIC, anon, authenticated;");
    expect(sql).not.toMatch(/vault|secret|decrypt/i);
  });
  it("the send still mails nothing on a day nothing new matched", () => {
    const fn = readFileSync("supabase/functions/job-alerts/index.ts", "utf8");
    expect(fn).toMatch(/if \(total === 0\) \{ skipped\+\+; continue; \}/);
    expect(fn).toMatch(/if \(!fresh\.length\) \{ skipped\+\+; continue; \}/);
    expect(fn).toMatch(/const FN_BUILD = "job-alerts\.2026-12-(?:19|2\d|3[01])\.\d+";/);
  });
});

describe("the words", () => {
  it("no alert copy says once a week, in any of the nine languages", () => {
    const copy = readFileSync("supabase/functions/job-alerts/copy.ts", "utf8");
    expect(copy).not.toMatch(/once a week|einmal pro Woche|cada semana|chaque semaine|हर हफ़्ते|elke week|uma vez por semana|bawat linggo/);
    const dir = "src/i18n/shards/job-alerts";
    const langs = readdirSync(dir).filter((f) => f.endsWith(".json"));
    expect(langs.sort()).toEqual(["de.json", "en-GB.json", "en.json", "es.json", "fr.json", "hi.json", "nl.json", "pt.json", "tl.json"]);
    for (const f of langs) {
      const j = JSON.parse(readFileSync(`${dir}/${f}`, "utf8")).jobAlerts;
      expect(JSON.stringify(j)).not.toMatch(/once a week|weekly|einmal pro Woche|cada semana|chaque semaine|हर हफ़्ते|elke week|uma vez por semana|bawat linggo/);
      for (const k of ["title", "lede", "roleLabel", "placeLabel", "remote", "needRole", "another", "seeNow", "how", "metaTitle", "metaDescription"]) expect(j.page[k], `${f} page.${k}`).toBeTruthy();
      for (const k of ["nav", "labelSearchIn", "labelRemote"]) expect(j[k], `${f} ${k}`).toBeTruthy();
    }
    expect(readFileSync("src/pages/Privacy.tsx", "utf8")).toContain("at most once a day, and only on a day there are some");
  });
});

describe("the way in", () => {
  it("the router serves /job-alerts and the header's More menu links it", () => {
    const app = readFileSync("src/App.tsx", "utf8");
    expect(app).toMatch(/const JobAlertsPage = lazy\(\(\) => import\("\.\/pages\/JobAlertsPage"\)\);/);
    expect(app).toContain('<Route path="/job-alerts" element={<JobAlertsPage />} />');
    expect(readFileSync("src/components/Header.tsx", "utf8")).toContain('{ to: "/job-alerts", label: t("header.jobAlerts", "Job alerts"), icon: BellRing }');
  });
});
