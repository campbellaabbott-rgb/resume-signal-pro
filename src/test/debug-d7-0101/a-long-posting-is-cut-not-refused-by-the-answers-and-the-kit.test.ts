// @vitest-environment node
/**
 * A LONG POSTING IS CUT, NOT REFUSED, AND A KIT'S SHORT FIELDS ARE SHORT (D7-12).
 *
 * generate-application-answers answered a posting past 20,000 characters with
 * a 400 ("Job description is too long"), so "Draft my answers" failed for the
 * longest board postings; the paid writers cut the posting to the cap instead
 * (D7-04). generate-apply-package put jobTitle and jobCompany into its prompt
 * whole, of any length or type, where every other writer cuts them to a line.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { EdgeHandler } from "../helpers/edge-harness";
import { chatReply, FREE_USER, loadWriter, post, tokenFor, WritingWorld } from "../helpers/writing-harness";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 180_000 });

const RESUME = "Sam Park\nSoftware Engineer, Initech, 2019-2024: built billing services in Go and Postgres; cut invoice errors by 30%; mentored 3 engineers.\nBSc Computer Science, State University, 2019.";
const LONG = "Senior Backend Engineer at Globex. You will own our billing platform in Go and Postgres. ".repeat(350) + "TAIL_PAST_THE_CAP";

let handler: EdgeHandler;
let world: WritingWorld;
beforeAll(async () => {
  new WritingWorld().install();
  handler = await loadWriter("generate-application-answers");
}, 180_000);
beforeEach(() => {
  world = new WritingWorld();
  world.install();
});

describe("generate-application-answers and a posting past 20,000 characters", () => {
  it("drafts the answers from the posting cut to the cap", async () => {
    expect(LONG.length).toBeGreaterThan(30_000);
    world.reply = () => chatReply(JSON.stringify({ answers: [{ question: "Why Globex?", answer: "Built billing services in Go and Postgres at Initech.", supported: true, note: "" }] }));
    const r = await post(handler, "generate-application-answers", { resumeText: RESUME, jobTitle: "Engineer", jobCompany: "Globex", jobDescription: LONG, questions: [{ label: "Why Globex?" }] }, tokenFor(FREE_USER));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(world.ai.length).toBeGreaterThan(0);
    const prompt = JSON.stringify(world.ai[0].body.messages);
    expect(prompt).toContain("You will own our billing platform");
    expect(prompt).not.toContain("TAIL_PAST_THE_CAP");
  });
});

describe("generate-apply-package's short fields", () => {
  it("are cut to a line before the prompt", () => {
    const src = readFileSync(resolve(__dirname, "../../../supabase/functions/generate-apply-package/index.ts"), "utf8");
    expect(src).toMatch(/const jobTitle = clipField\(rawJobTitle, 200\);/);
    expect(src).toMatch(/const jobCompany = clipField\(rawJobCompany, 200\);/);
  });
});
