/**
 * A READER LEAVING A JOB ALERT CAN PICK ANOTHER ROLE (owner, 2026-12-06: "a
 * really good plg motion"; src/pages/EmailUnsubscribe.tsx).
 *
 * Someone who opens a job alert's unsubscribe link is often getting the wrong
 * jobs, not done looking. The page still stops the alert only when its button
 * is pressed, and it now also offers /job-alerts to ask for a different role,
 * before the button and after it. Other lists (saved-search digests, market
 * pulse, scan reports) get no such line. The page's own fallback says what the
 * shards say: alerts are no longer weekly.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const invoke = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } },
}));

import "@/i18n";
import EmailUnsubscribe from "../pages/EmailUnsubscribe";
import { LOCALE_FILES, readLocale } from "./helpers/locale-strings";

const ID = "5e7a0c1d-2222-4222-8222-222222222222";
const TOKEN = "cd".repeat(16);
const page = () => render(<HelmetProvider><MemoryRouter><EmailUnsubscribe /></MemoryRouter></HelmetProvider>);
const switchLink = () => document.querySelector("[data-alert-switch] a");

beforeEach(() => { invoke.mockReset(); });
afterEach(() => { cleanup(); window.history.replaceState(null, "", "/"); });

describe("a job alert's unsubscribe page", () => {
  it("offers a different role before the button, invoking nothing on load", () => {
    window.history.replaceState(null, "", `/email/unsubscribe#list=job-alert&id=${ID}&token=${TOKEN}`);
    page();
    expect(screen.getByText(/Stop this job alert/)).toBeTruthy();
    expect(screen.getByText(/Getting the wrong jobs\?/)).toBeTruthy();
    expect(switchLink()?.getAttribute("href")).toBe("/job-alerts");
    expect(invoke, "a scanner's page load unsubscribed someone").not.toHaveBeenCalled();
  });

  it("still offers it once the alert is stopped", async () => {
    window.history.replaceState(null, "", `/email/unsubscribe#list=job-alert&id=${ID}&token=${TOKEN}`);
    invoke.mockResolvedValue({ data: { unsubscribed: true }, error: null });
    page();
    fireEvent.click(screen.getByRole("button", { name: /Yes, turn them off/ }));
    await waitFor(() => expect(screen.getByText(/You will not get these emails again/)).toBeTruthy());
    expect(invoke).toHaveBeenCalledWith("job-alerts", { body: { action: "unsubscribe", id: ID, token: TOKEN } });
    expect(screen.getByText(/Still looking\?/)).toBeTruthy();
    expect(switchLink()?.getAttribute("href")).toBe("/job-alerts");
  });

  it("drops it on a link the service refuses", async () => {
    window.history.replaceState(null, "", `/email/unsubscribe#list=job-alert&id=${ID}&token=${TOKEN}`);
    invoke.mockResolvedValue({ data: null, error: Object.assign(new Error("HTTP 400"), { context: new Response("{}", { status: 400 }) }) });
    page();
    fireEvent.click(screen.getByRole("button", { name: /Yes, turn them off/ }));
    await waitFor(() => expect(screen.getByText(/This link is not valid/)).toBeTruthy());
    expect(switchLink()).toBeNull();
  });
});

describe("other lists", () => {
  it("get no role line", () => {
    window.history.replaceState(null, "", `/email/unsubscribe#list=search-digest&id=${ID}&token=${TOKEN}`);
    page();
    expect(screen.getByText(/Stop the digest emails/)).toBeTruthy();
    expect(switchLink()).toBeNull();
  });
});

describe("the copy", () => {
  it("is in every language, and the page's fallback no longer says weekly", () => {
    for (const file of LOCALE_FILES) {
      const ja = (readLocale(file) as { jobAlerts: Record<string, unknown> }).jobAlerts;
      for (const key of ["unsubscribeSwitch", "unsubscribeSwitchDone", "unsubscribeSwitchLink"]) {
        expect(typeof ja[key] === "string" && (ja[key] as string).length > 0, `${file} jobAlerts.${key}`).toBe(true);
      }
    }
    const src = readFileSync(resolve(__dirname, "../pages/EmailUnsubscribe.tsx"), "utf8");
    expect(src).not.toMatch(/weekly job alert/);
  });
});
