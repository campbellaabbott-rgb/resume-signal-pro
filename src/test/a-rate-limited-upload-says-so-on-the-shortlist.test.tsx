/**
 * A RATE-LIMITED UPLOAD SAYS SO ON THE SHORTLIST (S11-111).
 *
 * WHAT WAS WRONG. Shortlist's upload box asked only whether the parser
 * answered with text. supabase-js answers a non-2xx with data null and the
 * Response on error.context, so a 429 from parse-pdf (the upload limit) told
 * the employer the file held too little text, and so did a scanned PDF and an
 * unreachable parser: they tried another file and met the same limit again.
 *
 * WHAT HOLDS NOW, mounted with the parser faked: the banner reads the answer's
 * status and code through parseFailureCopy, the refusal copy every upload box
 * shares. A 429 says the limit is reached and, from Retry-After, when uploads
 * open again; a scanned PDF says it is scanned; a French reader reads both in
 * French; a parser that cannot be reached says so; only a real answer under
 * 100 characters still says the text was too little.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import i18n from "@/i18n";
import { MOUNT_TEST_BUDGET } from "./helpers/mount-budget";
import { shortlistFake } from "./helpers/shortlist-page-fake";

vi.setConfig(MOUNT_TEST_BUDGET);

vi.mock("@/integrations/supabase/client", async () => ({ supabase: (await import("./helpers/shortlist-page-fake")).fakeSupabase }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ session: { user: { id: "u-1" } }, user: { id: "u-1", email: "hr@example.com" }, loading: false }) }));
vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));

import Shortlist from "@/pages/Shortlist";

const json = (p: string) => JSON.parse(readFileSync(resolve(__dirname, "../..", p), "utf8"));
const PARSE_EN = json("src/i18n/shards/ingest-parsers/en.json").ingestParsers.refusal;
const PARSE_FR = json("src/i18n/shards/ingest-parsers/fr.json").ingestParsers.refusal;
const PAGE_EN = json("src/i18n/shards/shortlist/en.json").shortlistPage.upload;
const PAGE_FR = json("src/i18n/shards/shortlist/fr.json").shortlistPage.upload;

const ROLE = { id: "role-1", title: "Data Engineer", jd_text: "Senior data engineer: Airflow, dbt and Snowflake.", jd_version: 1, jurisdiction: "OTHER", created_at: "2026-10-01T00:00:00Z" };

beforeEach(() => {
  shortlistFake.reset();
  shortlistFake.respond = (chain) => ({ data: chain.table === "shortlist_roles" ? [ROLE] : [], error: null });
});
afterEach(async () => { cleanup(); await i18n.changeLanguage("en"); });

const refuse = (status: number, body: Record<string, unknown>, headers: Record<string, string> = {}) => {
  shortlistFake.invoke = async () => ({ data: null, error: { name: "FunctionsHttpError", message: "Edge Function returned a non-2xx status code", context: new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } }) } });
};

/** Opens the role, drops a PDF on the candidate upload and returns the banner it leaves. */
const upload = async () => {
  render(<MemoryRouter><Shortlist /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: /Data Engineer/ }));
  const box = await waitFor(() => { const el = document.querySelector("textarea[rows='5']"); if (!el) throw new Error("no candidate box"); return el; });
  const input = box.parentElement!.querySelector('input[type="file"]')!;
  fireEvent.change(input, { target: { files: [new File(["%PDF-1.4 a résumé"], "cv.pdf", { type: "application/pdf" })] } });
  return await waitFor(() => { const el = document.querySelector("[data-error]"); if (!el) throw new Error("no banner"); return el; });
};

describe("a refused upload says what refused it", () => {
  it("a 429 says the upload limit is reached and when uploads open again, never that the file had too little text", async () => {
    refuse(429, { error: "Too many requests", code: "rate_limited_function" }, { "Retry-After": "3600" });
    const banner = await upload();
    expect(shortlistFake.invoked.map((c) => c.fn)).toEqual(["parse-pdf"]);
    expect(banner.textContent).toContain(PARSE_EN.rateLimited);
    expect(banner.textContent).toContain(PARSE_EN.rateLimitedDescription);
    expect(banner.textContent).toContain(PAGE_EN.retryIn.replace("{{minutes}}", "60"));
    expect(banner.textContent).not.toContain(PAGE_EN.tooLittleText);
  });

  it("a 429 whose body names no code is still the limit, and says no time it was not told", async () => {
    refuse(429, {});
    const banner = await upload();
    expect(banner.textContent).toContain(PARSE_EN.rateLimited);
    expect(banner.textContent).not.toMatch(/open again/);
    expect(banner.textContent).not.toContain(PAGE_EN.tooLittleText);
  });

  it("a scanned PDF says it is scanned", async () => {
    refuse(422, { error: "This PDF looks scanned", code: "scanned_or_empty" });
    const banner = await upload();
    expect(banner.textContent).toContain(PARSE_EN.scannedOrEmpty);
    expect(banner.textContent).not.toContain(PAGE_EN.tooLittleText);
  });

  it("a parser that cannot be reached says so, and an unknown refusal says the file was not read", async () => {
    shortlistFake.invoke = async () => { throw new TypeError("Failed to fetch"); };
    expect((await upload()).textContent).toBe(PAGE_EN.unreachable);
    cleanup();
    refuse(500, { error: "boom" });
    expect((await upload()).textContent).toBe(PAGE_EN.failed);
  });

  it("an answer with under 100 characters still says the text was too little", async () => {
    shortlistFake.invoke = async () => ({ data: { text: "Jane Okafor, data engineer." }, error: null });
    expect((await upload()).textContent).toBe(PAGE_EN.tooLittleText);
  });

  it("a French reader reads the limit and the wait in French", async () => {
    i18n.addResourceBundle("fr", "translation", json("src/i18n/locales/fr.json"), true, true);
    i18n.addResourceBundle("fr", "translation", json("src/i18n/shards/ingest-parsers/fr.json"), true, true);
    i18n.addResourceBundle("fr", "translation", json("src/i18n/shards/shortlist/fr.json"), true, true);
    await i18n.changeLanguage("fr");
    refuse(429, { error: "Too many requests", code: "rate_limited_budget" }, { "Retry-After": "1800" });
    const banner = await upload();
    expect(banner.textContent).toContain(PARSE_FR.rateLimited);
    expect(banner.textContent).toContain(PAGE_FR.retryIn.replace("{{minutes}}", "30"));
    expect(banner.textContent).not.toContain(PARSE_EN.rateLimited);
    expect(banner.textContent).not.toMatch(/Uploads open again|Couldn't extract/);
  });
});
