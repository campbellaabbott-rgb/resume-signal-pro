/**
 * A VISITOR CAN GET NEW JOBS BY EMAIL WITHOUT AN ACCOUNT (owner, 2026-12-06:
 * "we need to have a really good plg motion").
 *
 * The weekly saved-search digest reached only signed-in users. A visitor on
 * /jobs, a field page or a company page can now leave an address for that
 * view (JobAlertSignup), confirm it from one email (JobAlertConfirm, a button,
 * never the page load), and get the new openings weekly from the job-alerts
 * function. These hold the parts that keep it honest: only the view's own
 * filters, double opt-in, no answer that tells a caller who is subscribed,
 * the scheduler alone sends, nothing a browser can read or write directly.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { alertBoardUrl, alertKey, normaliseAlertParams, normaliseEmail } from "../../supabase/functions/job-alerts/alert";
import { CONFIRM_COPY } from "../../supabase/functions/job-alerts/copy";
import { unsubscribeFromHash } from "@/lib/unsubscribe-link";

const invoke = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } } }));

import { JobAlertSignup } from "@/components/jobs/JobAlertSignup";
import JobAlertConfirm, { jobAlertFromHash } from "@/pages/JobAlertConfirm";

afterEach(() => { cleanup(); invoke.mockReset(); window.history.replaceState(null, "", "/"); });

const FN = readFileSync("supabase/functions/job-alerts/index.ts", "utf8");
const SQL = readFileSync("supabase/migrations/20261208100000_a_visitor_can_get_new_jobs_by_email_without_an_account.sql", "utf8");
// The send's schedule reads the scheduler's key, which Lovable's agent refuses, so it is its own file the owner runs by hand.
const SCHEDULE = readFileSync("supabase/migrations/20261208100100_job_alerts_are_sent_daily_on_the_scheduler_key.sql", "utf8");
const LEDGER = JSON.parse(readFileSync("docs/deploy-ledger.json", "utf8")) as { neverApply: string[] };

describe("an alert watches only the view's own filters", () => {
  it("keeps the six it can ask the board for, in the board's shapes, and drops the rest", () => {
    expect(normaliseAlertParams({
      q: "  nurse\u0000 practitioner ", category: "healthcare", company: "acme,bad token!,acme", country: "us",
      workMode: "remote", location: "Austin, TX", salaryFloor: 999999, vendor: "workday", extra: { x: 1 },
    })).toEqual({ q: "nurse practitioner", category: "healthcare", companies: ["acme"], country: "US", workMode: "remote", location: "Austin, TX" });
    expect(normaliseAlertParams({ category: "not-a-field", workMode: "space", country: "USA" })).toEqual({});
    expect(normaliseAlertParams(null)).toEqual({});
  });

  it("one key per search, whatever the order of its boards or the case of its words", () => {
    expect(alertKey({ q: "Nurse", companies: ["b", "a"] })).toBe(alertKey({ q: "nurse", companies: ["a", "b"] }));
    expect(alertKey({})).toBe("all");
  });

  it("a field alone opens its field page, one board alone its company page, anything else the filtered board", () => {
    expect(alertBoardUrl({ category: "healthcare" })).toBe("https://resumebooster.work/jobs/field/healthcare");
    expect(alertBoardUrl({ companies: ["jci~wd5~JCI"] })).toBe("https://resumebooster.work/jobs/company/jci~wd5~JCI");
    expect(alertBoardUrl({ q: "nurse", category: "healthcare", country: "US" })).toBe("https://resumebooster.work/jobs?q=nurse&country=US&category=healthcare");
    expect(alertBoardUrl({})).toBe("https://resumebooster.work/jobs");
  });

  it("an address is one mailbox, with nothing a header could be split on", () => {
    expect(normaliseEmail(" Ana@Example.COM ")).toBe("ana@example.com");
    for (const bad of ["ana@example", "a b@example.com", "ana@example.com,b@x.com", "<a@x.com>", "", null]) expect(normaliseEmail(bad), String(bad)).toBeNull();
  });
});

describe("the function", () => {
  it("answers a sign-up the same way whether the address is new, confirmed, suppressed or over its daily limit", () => {
    const accepted = FN.match(/return accepted;/g) ?? [];
    expect(accepted.length).toBeGreaterThanOrEqual(4);
    expect(FN).toMatch(/if \(live\?\.status === "confirmed"\) return accepted;/);
    expect(FN).toMatch(/if \(stop\) return accepted;/);
  });

  it("confirms only on a POST with the token whose hash it stored, and never on a GET", () => {
    expect(FN).toMatch(/if \(body\.action === "confirm"\)/);
    expect(FN).not.toMatch(/searchParams\.get\("action"\) === "confirm"/);
    // Round 4 (M8): the newest token's hash, or the one mailed before it.
    expect(FN).toMatch(/const presented = await sha256Hex\(token\);[\s\S]{0,400}sameSecret\(presented, row\.confirm_token_hash\)/);
    expect(FN).toMatch(/confirmUrl = `\$\{SITE_URL\}\/alerts\/confirm#/);
  });

  it("the batch send answers the scheduler alone, and limits sign-ups per network and per address", () => {
    expect(FN).toMatch(/if \(!\(await isScheduledCaller\(req\.headers, db, serviceKey\)\)\) return json\(\{ error: "The batch send is for the scheduler only\." \}, 401\);/);
    expect(FN).toMatch(/const PER_NETWORK_HOUR = 8;/);
    expect(FN).toMatch(/const PER_ADDRESS_DAY = 5;/);
    expect(FN).toMatch(/networkBucket\(req\.headers, serviceKey, "job-alerts"\)/);
  });

  it("every alert mail carries a one-click unsubscribe, and a suppressed address is never mailed", () => {
    expect(FN).toMatch(/headers: oneClickHeaders\(oneClickUrl\(Deno\.env\.get\("SUPABASE_URL"\) \?\? "", "job-alerts", unsubParams\)\)/);
    expect(FN).toMatch(/if \(stop\) \{ suppressed\+\+; skipped\+\+; continue; \}/);
  });

  it("the confirmation mail is written in all nine languages", () => {
    expect(Object.keys(CONFIRM_COPY).sort()).toEqual(["de", "en", "en-GB", "es", "fr", "hi", "nl", "pt", "tl"]);
    for (const c of Object.values(CONFIRM_COPY)) expect(c.body("<b>x</b>")).toContain("<b>x</b>");
  });

  it("is reachable without a sign-in token, as the other mailers are", () => {
    expect(readFileSync("supabase/config.toml", "utf8")).toMatch(/\[functions\.job-alerts\]\n\s+verify_jwt = false/);
  });
});

describe("the tables", () => {
  it("no browser can read or write them, and only confirmed alerts are ever claimed for a send", () => {
    for (const tbl of ["job_alerts", "job_alert_sent"]) {
      expect(SQL).toContain(`ALTER TABLE public.${tbl} ENABLE ROW LEVEL SECURITY;`);
      expect(SQL).toContain(`REVOKE ALL ON TABLE public.${tbl} FROM PUBLIC, anon, authenticated;`);
    }
    for (const fn of ["job_alert_claim_batch(integer)", "job_alert_prune_sent()"]) {
      expect(SQL).toContain(`REVOKE ALL ON FUNCTION public.${fn} FROM PUBLIC, anon, authenticated;`);
    }
    expect(SQL).toMatch(/WHERE a\.status = 'confirmed'/);
    expect(SQL).toMatch(/FOR UPDATE SKIP LOCKED/);
    expect(SQL).not.toMatch(/vault|secret|decrypt/i);
    expect(LEDGER.neverApply).toContain("20261208100100");
    expect(SCHEDULE).toMatch(/cron\.schedule\('job-alerts'/);
    expect(SCHEDULE).toMatch(/'x-email-cron', \(SELECT decrypted_secret FROM vault\.decrypted_secrets WHERE name = 'email_cron_key' LIMIT 1\)/);
  });
});

describe("the sign-up box", () => {
  const params = { category: "healthcare" };
  const mount = () => render(<MemoryRouter><JobAlertSignup params={params} label="Healthcare jobs" page="/jobs/field/healthcare" /></MemoryRouter>);

  it("refuses a bad address without calling anything", () => {
    mount();
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "nope" } });
    fireEvent.click(screen.getByRole("button", { name: "Email me new jobs" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a valid email address.");
    expect(invoke).not.toHaveBeenCalled();
  });

  it("sends the view's filters and label, and tells the person to check their inbox", async () => {
    invoke.mockResolvedValue({ data: { ok: true, check: "inbox" }, error: null });
    mount();
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "ana@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Email me new jobs" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Check your inbox"));
    expect(invoke).toHaveBeenCalledWith("job-alerts", { body: expect.objectContaining({ action: "subscribe", email: "ana@example.com", params, label: "Healthcare jobs", page: "/jobs/field/healthcare" }) });
  });

  it("the board shows it to a signed-out reader only, after the list", () => {
    const jobs = readFileSync("src/pages/Jobs.tsx", "utf8");
    expect(jobs).toMatch(/\{!session && \(\(\) => \{/);
    expect(jobs).toMatch(/<JobAlertSignup params=\{params\} label=\{label\}/);
  });
});

describe("the confirm page", () => {
  const id = "0b5c3b1e-8d3c-4a54-9a0e-2f5f9d0f1c2a";
  const token = "a".repeat(48);

  it("reads the alert from the fragment, and nothing else", () => {
    expect(jobAlertFromHash(`#id=${id}&token=${token}`)).toEqual({ id, token });
    expect(jobAlertFromHash(`#id=${id}&token=short`)).toBeNull();
    expect(jobAlertFromHash("")).toBeNull();
  });

  it("confirms on the button, never on load, and then links the board it watches", async () => {
    window.history.replaceState(null, "", `/alerts/confirm#id=${id}&token=${token}`);
    invoke.mockResolvedValue({ data: { confirmed: true, label: "Healthcare jobs", url: "https://resumebooster.work/jobs/field/healthcare" }, error: null });
    render(<MemoryRouter><JobAlertConfirm /></MemoryRouter>);
    expect(invoke).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Turn on my alert" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Healthcare jobs"));
    expect(invoke).toHaveBeenCalledWith("job-alerts", { body: { action: "confirm", id, token } });
    expect(screen.getByRole("link", { name: "See the jobs now" })).toHaveAttribute("href", "/jobs/field/healthcare");
  });

  it("the first script moves its fragment out of the address before analytics can read it", () => {
    expect(readFileSync("index.html", "utf8")).toMatch(/\|alerts\\\/confirm\)\$\/\.test\(P\)/);
  });
});

describe("unsubscribing", () => {
  it("an alert's link opens the confirm page, which posts to job-alerts", () => {
    const id = "0b5c3b1e-8d3c-4a54-9a0e-2f5f9d0f1c2a";
    const token = "b".repeat(32);
    expect(unsubscribeFromHash(`#list=job-alert&id=${id}&token=${token}`)).toEqual({ list: "job-alert", fn: "job-alerts", params: { id, token } });
  });

  it("the privacy page says what an alert keeps, and the box links it", () => {
    const privacy = readFileSync("src/pages/Privacy.tsx", "utf8");
    expect(privacy).toMatch(/<section id="job-alerts"/);
    expect(privacy).toContain("a keyed hash of your network address");
    expect(readFileSync("src/components/jobs/JobAlertSignup.tsx", "utf8")).toContain('to="/privacy#job-alerts"');
  });
});
