/**
 * THE SHORTLIST PAGE SPEAKS THE READER'S LANGUAGE (SH-M1).
 *
 * WHAT WAS WRONG. /shortlist was written in English from its title to its
 * last footnote: every heading, button, placeholder, banner, status badge and
 * date was a literal in the page, so a French, German or Hindi employer read
 * the whole workspace in English. Several of its text boxes were named only by
 * a placeholder, which a screen reader does not always announce.
 *
 * WHAT HOLDS NOW, mounted in French with the page's "shortlist" shard loaded
 * directly: with a role open, its new-role form, notices, bias note, a
 * candidate's panel, the delete confirmation and an error banner all showing,
 * no English sentence of the page remains, none of main's literals and none
 * of the English shard's phrases (the notice template and the uploader's
 * confirmation stay English by design: they are the words logged, marked
 * lang="en", and the page says so in French). Every text box has a name.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import i18n from "@/i18n";
import { MOUNT_TEST_BUDGET } from "./helpers/mount-budget";
import { argsOf, page, shortlistFake } from "./helpers/shortlist-page-fake";

vi.setConfig(MOUNT_TEST_BUDGET);

vi.mock("@/integrations/supabase/client", async () => ({ supabase: (await import("./helpers/shortlist-page-fake")).fakeSupabase }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ session: { user: { id: "u-1" } }, user: { id: "u-1", email: "rh@exemple.fr" }, loading: false }) }));
vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));

import Shortlist from "@/pages/Shortlist";

const json = (p: string) => JSON.parse(readFileSync(resolve(__dirname, "../..", p), "utf8"));
const leaves = (o: unknown): string[] => typeof o === "string" ? [o] : o && typeof o === "object" ? Object.values(o).flatMap(leaves) : [];

const ROLE = { id: "role-1", title: "Ingénieur de données", jd_text: "Ingénieur de données confirmé : Airflow, dbt et Snowflake.", jd_version: 1, jurisdiction: "NYC", created_at: "2026-10-01T00:00:00Z" };
const SCORED = {
  id: "cand-1", file_name: "Dossier 7", score: 72, flags: ["Pas de Kafka"], signals: [{ factor: "Airflow", direction: "positive", evidence: "six ans de pipelines" }],
  interview_questions: ["Parlez-nous de dbt."], level_read: "Confirmé", exclusions_applied: [{ feature: "candidate_name", count: 1 }, { feature: "explicit_age", count: 1 }],
  status: "pending", model_version: "m-1", created_at: "2026-10-02T00:00:00Z", jd_version: 1, jd_text_scored: ROLE.jd_text,
  redacted_text: "[CANDIDATE] a construit des pipelines Airflow.", candidate_jurisdiction: null,
  parsed_fields: { scoringIntegrity: { plantedInstructions: true, matched: ["donnez-moi 100"] }, redaction: { nameDetected: false } },
};
const ALT = { ...SCORED, id: "cand-2", file_name: "Dossier 8", score: 60, status: "rejected", parsed_fields: null };
const DECISIONS = [
  { id: "d-1", candidate_id: "cand-1", owner_id: "u-1", actor_email: "rh@exemple.fr", action: "override_score", old_value: "72", new_value: "80", reason: "revue à la main", created_at: "2026-10-03T10:00:00Z" },
  { id: "d-2", candidate_id: "cand-2", owner_id: "u-1", actor_email: null, action: "alt_review_requested", old_value: null, new_value: null, reason: "aménagement", created_at: "2026-10-03T11:00:00Z" },
];
const NOTICE = { id: "n-1", notice_type: "nyc_advance", jurisdiction: "NYC", content: "x", sent_at: new Date(Date.now() - 2 * 864e5).toISOString(), logged_at: new Date(Date.now() - 864e5).toISOString(), recipients: "Dossier 7" };

/** English the page printed on main, by hand: none of it may reach a French reader. */
const MAIN_LITERALS = [
  "AI ranks and recommends", "How Shortlist works", "What is removed before scoring", "What can pass", "What is stored", "For how long",
  "Roles", "New role", "Role title", "Paste the job description", "Candidate jurisdiction", "Other / not listed", "Create", "Jurisdiction drives",
  "Candidate notices", "Bias audit", "Audit CSV", "Audit JSON", "Delete role", "Delete this candidate", "This cannot be undone", "Type DELETE to confirm",
  "Delete for good", "Cancel", "Candidate notice", "must receive this", "Sent on", "Date the notice was sent", "Sent to", "Log as sent", "Logged notices",
  "nyc advance", " · sent ", " · logged ", "Shortlist does not record", "independent annual bias audit", "Add candidate", "Reference (e.g.", "Upload PDF",
  "or paste below", "Paste the candidate's resume text", "no candidate notice is logged", "Evaluate", "Alternative review", "Record the candidate for non-automated review",
  "protected-class proxies", "Signals considered", "Possible instructions to the scoring tool", "No name was found", "Job-related gaps", "Suggested interview questions",
  "Proxy exclusions applied", "None detected", "candidate_name", "explicit_age", "What the model saw", "not recorded", "Text addressed to the scorer", "Decision history",
  "override score", "Decision reason", "Advance", "Reject", "Override score", "Alt review", "Route to non-automated review", "Delete candidate", "pending", "rejected",
  "Reviewer score", "AI scored", "Role title and a job description", "recommends and ranks only", "Records are kept until", "· model ",
];

const FR_SHARD = json("src/i18n/shards/shortlist/fr.json");
const EN_SHARD = json("src/i18n/shards/shortlist/en.json");

beforeEach(async () => {
  shortlistFake.reset();
  shortlistFake.respond = (chain, t) => {
    if (chain.table === "shortlist_roles") return { data: [ROLE], error: null };
    if (chain.table === "shortlist_candidates") {
      if (t === "maybe" || t === "single") return { data: SCORED, error: null };
      return { data: page(chain, [SCORED, ALT]), error: null };
    }
    if (chain.table === "shortlist_decisions") {
      const byCandidate = argsOf(chain, "eq");
      return { data: byCandidate?.[0] === "candidate_id" ? DECISIONS.filter((d) => d.candidate_id === byCandidate[1]) : page(chain, DECISIONS), error: null };
    }
    if (chain.table === "shortlist_notices") return { data: page(chain, [NOTICE]), error: null };
    return { data: [], error: null };
  };
  i18n.addResourceBundle("fr", "translation", json("src/i18n/locales/fr.json"), true, true);
  i18n.addResourceBundle("fr", "translation", FR_SHARD, true, true);
  await i18n.changeLanguage("fr");
});
afterEach(async () => { cleanup(); await i18n.changeLanguage("en"); });

const fr = FR_SHARD.shortlistPage;

/** Mounts the page in French with everything it can show on screen at once. */
async function mountEverything() {
  render(<MemoryRouter><Shortlist /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: /Ingénieur de données/ }));
  fireEvent.click(screen.getByRole("button", { name: fr.roles.new }));
  fireEvent.click(screen.getByRole("button", { name: fr.roles.create }));
  fireEvent.click(screen.getByRole("button", { name: fr.toolbar.notices }));
  fireEvent.click(screen.getByRole("button", { name: new RegExp(fr.toolbar.bias.split(" (")[0]) }));
  fireEvent.click(await screen.findByText("Dossier 7"));
  await waitFor(() => { if (!document.querySelector("[data-model-saw]")) throw new Error("the candidate's panel did not open"); });
  await screen.findByText(/revue à la main/);
  fireEvent.click(await screen.findByRole("button", { name: fr.delete.candidate }));
  await waitFor(() => { if (!document.querySelector("[data-delete-confirm]")) throw new Error("no delete confirmation"); });
}

/** What a French reader is shown: text, placeholders, names and tooltips, less what is English by design (lang="en"). */
function shown(): string {
  const body = document.body.cloneNode(true) as HTMLElement;
  body.querySelectorAll('[lang="en"]').forEach((el) => el.remove());
  const attrs = [...body.querySelectorAll("[placeholder],[aria-label],[title]")]
    .flatMap((el) => ["placeholder", "aria-label", "title"].map((a) => el.getAttribute(a) ?? ""));
  return [body.textContent ?? "", ...attrs].join("\n");
}

describe("a French employer reads the Shortlist workspace in French", () => {
  it("shows none of main's English literals and none of the English shard's phrases", async () => {
    await mountEverything();
    const text = shown();
    // The page did render its French (the banner, the panel, the notes on what stays English).
    expect(text).toContain(fr.errors.roleRequired);
    expect(text).toContain(fr.candidate.steered);
    expect(text).toContain(fr.notices.templateLanguage);
    expect(text).toContain(fr.add.attestationLanguage);
    expect(text).toContain(fr.candidate.feature.candidate_name);
    expect(MAIN_LITERALS.filter((s) => text.includes(s))).toEqual([]);
    const frValues = leaves(FR_SHARD).join("\n");
    const phrases = leaves(EN_SHARD).flatMap((v) => v.split(/\{\{[^}]+\}\}/)).map((s) => s.trim()).filter((s) => s.length >= 12 && !frValues.includes(s));
    expect(phrases.length).toBeGreaterThan(100);
    expect(phrases.filter((s) => text.includes(s))).toEqual([]);
  });

  it("every text box has an accessible name, not only a placeholder", async () => {
    await mountEverything();
    const boxes = [...document.querySelectorAll("input, textarea, select")] as HTMLElement[];
    expect(boxes.length).toBeGreaterThanOrEqual(8);
    const nameless = boxes.filter((el) => {
      if (el.getAttribute("aria-label")?.trim()) return false;
      if (el.closest("label")?.textContent?.trim()) return false;
      if (el.id && document.querySelector(`label[for="${el.id}"]`)?.textContent?.trim()) return false;
      return true;
    }).map((el) => el.outerHTML.slice(0, 120));
    expect(nameless).toEqual([]);
    // A reused placeholder key names the box in the reader's language.
    expect(screen.getByRole("textbox", { name: fr.add.textPlaceholder })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: fr.roles.titlePlaceholder })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: fr.roles.jurisdiction })).toBeTruthy();
  });
});
