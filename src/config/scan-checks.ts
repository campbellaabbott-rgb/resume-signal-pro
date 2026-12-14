/**
 * THE CHECKS THE SCANNER PAGE LISTS, AND HOW MANY THERE ARE.
 *
 * The HowItWorks grid draws one cell per entry (its label is
 * howItWorks.points.<id> in every locale), and every surface that states how
 * many checks a scan makes reads SCAN_CHECK_COUNT: the grid's title, the Hero's
 * "Checks per scan" stat, the "why not a chat window" section, the ATS vendor
 * guides and the guides' data. When the grid lost its industry benchmark
 * (ORPH-06) the title counted 23 while the Hero still printed a typed figure of
 * one more on the same page; a count read from this list cannot drift that way.
 *
 * Pure data, no React: src/data/guides.ts imports it, and the build-time
 * prerenderer imports that.
 */
export const SCAN_CHECKS = [
  "atsScore",
  "formatGrade",
  "resumeLength",
  "wordCount",
  "experienceLevel",
  "sectionCheck",
  "contactInfo",
  "topStrength",
  "quantification",
  "actionVerbs",
  "redFlags",
  "keywords",
  "readability",
  "bulletImpact",
  "keywordDensity",
  "improvementPotential",
  "skipReasons",
  "powerWords",
  "weakPhrases",
  "timelineAnalysis",
  "quickWins",
  "sampleRewrite",
  "careerTrajectory",
] as const;

export type ScanCheck = (typeof SCAN_CHECKS)[number];

/** How many checks a scan makes, as every page states it. */
export const SCAN_CHECK_COUNT: number = SCAN_CHECKS.length;
