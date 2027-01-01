/**
 * CHECK FIT ROUND 7: THE JOB PANE SAYS THE SAME FIT AS THE CARD.
 *
 * Walked 2026-12-23 on a phone: the card said "Possible match", Check fit's
 * panel said "Possible match", and the job pane for the same posting said
 * "Your keyword fit: 14%" (a number round 4 took out of the panel because
 * a low one reads as a fail). The pane now prints the card's tier, with the
 * number in its tooltip; a-posting-opened-by-link-gets-a-score-or-says-why-not
 * renders it ("Strong match" for 73).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { fitTierOf } from "@/components/jobs/fit/fit-check";

const jobs = readFileSync(resolve(__dirname, "../../pages/Jobs.tsx"), "utf8");

it("no percentage headline in the pane", () => {
  expect(jobs).not.toContain('t("jobsPage.detailFit"');
});

it("the pane's tier comes from the same thresholds as the card and the panel", () => {
  const pane = jobs.slice(jobs.indexOf("data-detail-fit-tier"), jobs.indexOf("data-detail-fit-tier") + 1200);
  expect(jobs).toMatch(/const tier = fitTierOf\(pct\);\s*return \(\s*<p className="font-semibold mb-1" data-detail-fit-tier=\{tier\}>/);
  expect(pane).toContain('t("jobsPage.matchPossible", "Possible match")');
  expect(pane).toContain('t("boardUi.fitScoreTip"');
  expect([fitTierOf(14), fitTierOf(73), fitTierOf(0)]).toEqual(["possible", "strong", "stretch"]);
});
