/**
 * SAVED JOBS → MANDATE, ONE CLICK.
 *
 * A saved row is a job somebody chose and has not applied to — the clearest
 * statement of intent this product records. The link on the saved list hands
 * the distinct saved role titles to /agent as ?seedTitles=a|b|c, where they
 * PREFILL the mandate form and do nothing else.
 *
 * THE CONTRACT UNDER TEST is the same one the CV proposal established: seeded
 * text loses to everything. An existing mandate wins (the seed branch never
 * runs), anything already typed wins, and the person still presses Activate.
 * An agent that starts hunting for roles nobody confirmed is the one thing
 * this product cannot afford.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { toMandateField } from "../lib/mandateProposal";

const account = readFileSync(resolve(__dirname, "../pages/Account.tsx"), "utf8");
const panel = readFileSync(resolve(__dirname, "../components/account/MorningQueuePanel.tsx"), "utf8");

describe("the link on the saved list", () => {
  // Acct round 8 (U9): the link only ever rendered while the agent was on, and
  // it left /account with the rest of the retired agent. The panel's side of
  // the handshake (below) still guards a ?seedTitles link anyone follows.
  it("is gone from the account", () => {
    expect(account).not.toContain("seedTitles");
  });
});

describe("the panel's side of the handshake", () => {
  it("only reads the seed when there is NO existing mandate", () => {
    // The seed lives in the else-branch of the mandate load. An existing
    // mandate's form must never be overwritten by a link somebody followed.
    const load = panel.slice(panel.indexOf("if (m) {"), panel.indexOf("if (Array.isArray(qRows))"));
    expect(load).toMatch(/\} else \{[\s\S]*seedTitles/);
  });

  it("re-sanitises every title — a URL param is caller-controlled input", () => {
    expect(panel).toMatch(/seed\.split\("\|"\)\.map\(\(x\) => toMandateField\(\[x\]\)\)/);
  });

  it("never overwrites typed text", () => {
    expect(panel).toMatch(/f\.q\.trim\(\) \? f : \{ \.\.\.f, q: toMandateField\(titles\) \}/);
  });

  it("caps and dedupes the titles", () => {
    expect(panel).toMatch(/new Set\(seed\.split/);
    expect(panel).toMatch(/\.slice\(0, 4\)/);
  });

  it("fills the form and nothing else — no save, no activate", () => {
    // The seed block must not touch persistence. Saving happens when the
    // person presses the button, through the same path it always did.
    const i = panel.indexOf('new URLSearchParams(window.location.search).get("seedTitles")');
    const block = panel.slice(i, i + 700);
    expect(block).not.toMatch(/\.from\(|\.rpc\(|\.upsert\(|\.insert\(/);
  });
});

describe("the sanitiser both sides share", () => {
  it("strips the PostgREST separators from a hostile title", () => {
    const cleaned = toMandateField(["Sales, Engineer (Senior)*"]);
    expect(cleaned).not.toMatch(/[,()*]/);
    expect(cleaned.toLowerCase()).toContain("sales");
  });

  it("drops an empty title outright", () => {
    expect(toMandateField([""])).toBe("");
  });
});
