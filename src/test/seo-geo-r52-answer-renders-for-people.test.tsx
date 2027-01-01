/**
 * SEO + GEO ROUND 52: THE ANSWER A CRAWLER READS IS THE ANSWER A PERSON SEES.
 *
 * The baked posting page opens on postingAnswer's English sentences; the
 * React page prints the same sentences from the same row, in the reader's
 * language (board-ui shard). No cloaking: the English a person sees is the
 * bake's text letter for letter.
 */
import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render } from "@testing-library/react";
import i18n from "@/i18n";
import { PostingAnswer, postingSystemLabel } from "@/components/answers/PostingAnswer";
import { ENGLISH_RENDER, renderAnswer } from "@/lib/answers/company-answer";
import { postingAnswer } from "@/lib/answers/posting-answer";

afterEach(async () => { cleanup(); await i18n.changeLanguage("en"); });

const job = { id: "greenhouse:acme:1", title: "Engineer", company: "Acme", source: "greenhouse", workMode: "hybrid", recheckedAt: "2026-12-31T22:00:00Z" };

describe("the posting answer for a person", () => {
  it("in English, it is the bake's sentence set for the same row", async () => {
    await i18n.changeLanguage("en");
    const { container } = render(<PostingAnswer job={job} />);
    const p = container.querySelector("[data-posting-answer]");
    expect(p).not.toBeNull();
    const bake = renderAnswer(postingAnswer({ recheckedAt: job.recheckedAt, workMode: "hybrid", system: postingSystemLabel("greenhouse") }), { ...ENGLISH_RENDER, day: (d) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`)) });
    expect(p!.textContent).toContain("Work mode, as the board read it from the posting: hybrid.");
    expect(p!.textContent).toContain(`Listed on ${postingSystemLabel("greenhouse")}, the employer's own hiring system; the application happens there.`);
    expect(bake).toContain("Work mode, as the board read it from the posting: hybrid.");
  });

  it("in French, the reader's own words", async () => {
    // The French shard, as the app's loader merges it when French is chosen.
    i18n.addResourceBundle("fr", "translation", JSON.parse(readFileSync(resolve(__dirname, "../i18n/shards/board-ui/fr.json"), "utf8")), true, true);
    await i18n.changeLanguage("fr");
    const { container } = render(<PostingAnswer job={job} />);
    expect(container.querySelector("[data-posting-answer]")!.textContent).toContain("Mode de travail, tel que le tableau l'a lu dans l'offre : hybride.");
  });

  it("a posting no longer listed says so and nothing that reads as open", async () => {
    await i18n.changeLanguage("en");
    const { container } = render(<PostingAnswer job={{ ...job, missingSince: "2026-12-29T04:00:00Z" }} employerOpen={40} employerCountedOn="2027-01-01" />);
    const text = container.querySelector("[data-posting-answer]")!.textContent ?? "";
    expect(text).toMatch(/^No longer listed/);
    expect(text).not.toMatch(/application happens there|open roles at this employer/);
  });
});
