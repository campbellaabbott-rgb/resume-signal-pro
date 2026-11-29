/**
 * A DECLINED CLAIM SAYS SO (CRITIC-01, the card's half).
 *
 * WHAT WAS WRONG. company-claim answers a claim the owner declined with 410.
 * supabase-js hands any non-2xx answer back as an error with the body on
 * error.context, and the claim card never read it: a new request showed
 * "Could not send the verification email, please try again" and the
 * declined link "That verification link didn't work, request a fresh one",
 * so the claimant was sent round a loop that could never succeed.
 *
 * WHAT HOLDS NOW, with the card mounted for real in French and only the
 * backend faked:
 *   - a request answered 410 claim_declined shows the declined sentence in
 *     the card, in the page's language, and no "could not send" toast;
 *   - a declined link, confirmed from the header's menu variant, shows the
 *     same sentence where the confirm box was;
 *   - any other refusal still shows its failure toast and no declined
 *     sentence, so the sentence is the decline's alone.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import i18n from "@/i18n";
import { MOUNT_TEST_BUDGET, SLOW } from "./helpers/mount-budget";

const { invoke, toasts } = vi.hoisted(() => ({ invoke: vi.fn(), toasts: [] as Array<{ title?: unknown; variant?: unknown }> }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
    rpc: async () => ({ data: { verified: false, website: null }, error: null }),
  },
}));
vi.mock("@/hooks/use-toast", () => ({ toast: (t: { title?: unknown; variant?: unknown }) => { toasts.push(t); } }));

import { CompanyClaim } from "@/components/jobs/CompanyClaim";

vi.setConfig(MOUNT_TEST_BUDGET);

const LINK = "5c4b3a29-1807-4f6e-9d5c-4b3a29180716";
const shard = (lng: string) =>
  JSON.parse(readFileSync(resolve(__dirname, `../i18n/shards/company/${lng}.json`), "utf8")) as { companyProfile: { claim: Record<string, string> } };
const sentence = (lng: string) => String(shard(lng).companyProfile.claim.declined).replace("{{company}}", "Savills");

/** A function's non-2xx answer, as supabase-js returns it. */
const refused = (status: number, body: unknown) => ({
  data: null,
  error: Object.assign(new Error(`Edge Function returned a non-2xx status code`), {
    name: "FunctionsHttpError",
    context: new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }),
  }),
});

beforeEach(async () => {
  invoke.mockReset();
  toasts.length = 0;
  await i18n.changeLanguage("fr");
});
afterEach(async () => {
  cleanup();
  window.history.replaceState(null, "", "/");
  await i18n.changeLanguage("en");
});

const ask = async () => {
  const { container } = render(<MemoryRouter><CompanyClaim companyToken="savills" companyName="Savills" open /></MemoryRouter>);
  const box = await waitFor(() => {
    const el = container.querySelector<HTMLInputElement>("input[type=email]");
    expect(el).toBeTruthy();
    return el as HTMLInputElement;
  }, SLOW);
  fireEvent.change(box, { target: { value: "rh@savills.co.uk" } });
  fireEvent.click(box.parentElement!.querySelector("button")!);
  await waitFor(() => expect(invoke).toHaveBeenCalledTimes(1), SLOW);
  return container;
};

describe("the declined sentence", () => {
  it("is French in the French shard, not the English one", () => {
    expect(sentence("fr")).not.toBe(sentence("en"));
    expect(sentence("fr")).toContain("Savills");
  });
});

describe("a declined claim, read in French", () => {
  it("a new request shows the declined sentence in the card, and no could-not-send toast", async () => {
    invoke.mockResolvedValue(refused(410, { error: "This claim was declined.", code: "claim_declined" }));
    const container = await ask();
    expect(await screen.findByText(sentence("fr"), {}, SLOW)).toBeInTheDocument();
    expect(container.querySelector("input[type=email]"), "the form stayed up to invite a retry that cannot succeed").toBeNull();
    expect(toasts, "the decline was also told as a send failure").toEqual([]);
  });

  it("a declined link confirmed from the header's menu shows the same sentence", async () => {
    invoke.mockResolvedValue(refused(410, { error: "This claim was declined.", code: "claim_declined" }));
    window.history.replaceState(null, "", `/jobs/company/savills?claim_verify=${LINK}`);
    render(<MemoryRouter><CompanyClaim companyToken="savills" companyName="Savills" variant="menu" /></MemoryRouter>);
    const confirm = await waitFor(() => {
      const b = document.querySelector<HTMLButtonElement>("button");
      expect(b).toBeTruthy();
      return b as HTMLButtonElement;
    }, SLOW);
    fireEvent.click(confirm);
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("company-claim", { body: { action: "verify", token: LINK } }), SLOW);
    expect(await screen.findByText(sentence("fr"), {}, SLOW)).toBeInTheDocument();
    expect(toasts, "the declined link was told as a stale one").toEqual([]);
  });
});

describe("a refusal that is not a decline", () => {
  it("still shows its failure toast, and no declined sentence", async () => {
    invoke.mockResolvedValue(refused(500, { error: "Unexpected error." }));
    await ask();
    await waitFor(() => expect(toasts).toHaveLength(1), SLOW);
    expect(toasts[0].variant).toBe("destructive");
    expect(screen.queryByText(sentence("fr"))).toBeNull();
  });
});
