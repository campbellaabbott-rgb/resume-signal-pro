// THE SHARE CARD EACH PAGE FAMILY CARRIES (get-found round 29, 2026-12-31).
//
// Every page shared on a chat app, LinkedIn, X or Facebook showed the same
// picture: /og-image.png, a dark card reading "Land More Interviews", with
// the homepage's alt text ("live job board and free resume scan") on a
// posting, a company page or a data study. A link to "Live Healthcare &
// Clinical jobs" looked like a link to a resume tool.
//
// This module names, for an address, the 1200x630 card its head carries.
// Both runtimes read it: the bake (scripts/prerender-seo.mjs composeHtml,
// which is what a link preview reads, since none of them run scripts) and
// React's head (src/components/seo/SEO.tsx), so the two never disagree.
//
// WHAT A CARD MAY SAY. Only what the page it stands for says of itself, and
// nothing that changes between bakes: the images are files committed to
// public/og/ and drawn by hand (scripts/share-cards-render.py), so a count
// printed on one would be wrong by the next bake. No card states a number.
// A family with thousands of pages (postings, company pages) gets ONE honest
// card for the family, never a per-page one, so dist grows by a fixed amount.
// The words follow each page's own heading and its own sentences; the card
// for the second-chance page says the commitment is the company's and never
// promises a job; no card names an AI product or a source the board does not
// read today.
//
// Plain JavaScript with no imports: scripts/prerender-seo.mjs runs under bare
// node. The field slugs and names repeat src/lib/job-board-categories.ts and
// src/lib/board-category-labels.ts; a test holds them equal.

export const SITE = "https://resumebooster.work";
export const SHARE_CARD_WIDTH = 1200;
export const SHARE_CARD_HEIGHT = 630;
export const SHARE_CARD_TYPE = "image/png";
/** Where the cards are served from; the files live in public/og/. */
export const SHARE_CARD_DIR = "/og";
/** Each card file's ceiling, and the whole set's (the round's dist budget). */
export const SHARE_CARD_MAX_BYTES = 40 * 1024;
export const SHARE_CARDS_MAX_TOTAL_BYTES = 800 * 1024;

/** The card every other page keeps: the file index.html names. */
export const DEFAULT_SHARE_CARD = Object.freeze({
  image: "/og-image.png",
  alt: "Resume Booster — live job board and free resume scan",
});

export const SHARE_CARD_FIELDS = Object.freeze([
  ["engineering", "Engineering & IT"],
  ["data_ai", "Data & AI"],
  ["design", "Design"],
  ["product", "Product"],
  ["marketing", "Marketing & Comms"],
  ["sales", "Sales & Partnerships"],
  ["customer", "Customer Service & Support"],
  ["finance", "Finance & Accounting"],
  ["legal", "Legal & Compliance"],
  ["people_hr", "HR & Recruiting"],
  ["operations", "Operations & Logistics"],
  ["healthcare", "Healthcare & Clinical"],
  ["science", "Science & Research"],
  ["education", "Education"],
  ["hospitality_retail", "Hospitality & Retail"],
  ["security", "Security & Cybersecurity"],
  ["admin", "Administrative"],
]);

const READ_FROM = "Each opening is read from the hiring system that published it, and you apply on the employer's own site.";

/**
 * Every card: its file (under SHARE_CARD_DIR), the small line above the title
 * (`kicker`), the title, the sentence under it (`sub`), the address printed at
 * the foot (`shown`), and the alt text the head gives it.
 */
export const SHARE_CARDS = Object.freeze([
  {
    id: "home", kicker: "Free job board",
    title: "Live jobs, straight from employers' own hiring systems",
    sub: "Apply on the employer's own site. Searching needs no account.",
    shown: "resumebooster.work",
    alt: "Resume Booster: live jobs, straight from employers' own hiring systems",
  },
  {
    id: "jobs", kicker: "Job board",
    title: "Live jobs from employers' own hiring systems",
    sub: "Filter by keyword, location, remote and company. Apply on the employer's own site.",
    shown: "resumebooster.work/jobs",
    alt: "Resume Booster job board: live jobs from employers' own hiring systems",
  },
  ...SHARE_CARD_FIELDS.map(([slug, label]) => ({
    id: `field-${slug.replace(/_/g, "-")}`, kicker: "Job board · by field",
    title: `Live ${label} jobs`,
    sub: READ_FROM,
    shown: `resumebooster.work/jobs/field/${slug}`,
    alt: `Live ${label} jobs on Resume Booster`,
  })),
  {
    id: "hub-remote", kicker: "Job board · United States",
    title: "Remote jobs in the US",
    sub: "Each one a posting that says it is remote, read from the hiring system that published it.",
    shown: "resumebooster.work/jobs/remote",
    alt: "Remote jobs in the US on Resume Booster",
  },
  {
    id: "hub-entry-level", kicker: "Job board · United States",
    title: "Entry-level jobs in the US",
    sub: "Postings that ask for two years' experience or less, or are titled junior, graduate or intern.",
    shown: "resumebooster.work/jobs/entry-level",
    alt: "Entry-level jobs in the US on Resume Booster",
  },
  {
    id: "hub-part-time", kicker: "Job board · United States",
    title: "Part-time jobs in the US",
    sub: "Each one listed as part-time by the employer's own hiring system.",
    shown: "resumebooster.work/jobs/part-time",
    alt: "Part-time jobs in the US on Resume Booster",
  },
  {
    id: "hub-second-chance", kicker: "Job board · United States",
    title: "Jobs at Second Chance Business Coalition members",
    sub: "A commitment by the company, not a promise about any one job.",
    shown: "resumebooster.work/jobs/second-chance",
    alt: "Jobs at Second Chance Business Coalition members, on Resume Booster",
  },
  {
    id: "posting", kicker: "Job posting",
    title: "One opening, read from the hiring system that published it",
    sub: "You apply on the employer's own site.",
    shown: "resumebooster.work/jobs",
    alt: "A job posting on Resume Booster, read from the hiring system that published it",
  },
  {
    id: "company", kicker: "Company jobs",
    title: "One company's open roles, from the hiring system that lists them",
    sub: "You apply on the company's own site.",
    shown: "resumebooster.work/companies",
    alt: "A company's open roles on Resume Booster",
  },
  {
    id: "companies", kicker: "Companies index",
    title: "Companies hiring now, each read from its own hiring system",
    sub: "Every company with a page of its own, listed A to Z.",
    shown: "resumebooster.work/companies",
    alt: "Resume Booster's index of companies hiring now",
  },
  {
    id: "study-pay", kicker: "Data study",
    title: "The Pay Transparency Index",
    sub: "The share of postings that state pay, by field, hiring system and large job board. Nothing modelled.",
    shown: "resumebooster.work/pay-transparency",
    alt: "The Pay Transparency Index: who actually states salaries",
  },
  {
    id: "study-ghost", kicker: "Data study",
    title: "Resume Booster Ghost Job Index",
    sub: "How many roles are open, how long postings stay up, and how often they come down.",
    shown: "resumebooster.work/ghost-job-index",
    alt: "Resume Booster Ghost Job Index: how long postings stay up",
  },
  {
    id: "study-entry", kicker: "Data study",
    title: "The Entry-Level Index",
    sub: "Job boards ranked by the share of their open roles that are early-career.",
    shown: "resumebooster.work/entry-level-index",
    alt: "The Entry-Level Index: who's hiring entry-level right now",
  },
  {
    id: "study-trends", kicker: "Data study",
    title: "Weekly Hiring Trends",
    sub: "Roles employers dated each week, the fields they are in, and the closures logged each week.",
    shown: "resumebooster.work/hiring-trends",
    alt: "Weekly Hiring Trends: jobs really posted this week",
  },
  {
    id: "study-ats", kicker: "Data study",
    title: "What's a good ATS score?",
    sub: "Live benchmarks from real scans: the median, the quartiles, by industry and experience level.",
    shown: "resumebooster.work/research/ats-score-benchmarks",
    alt: "What's a good ATS score? Live benchmarks from real scans",
  },
  {
    id: "widget", kicker: "For your website",
    title: "Put a live job board on your site",
    sub: "Free, no account: every field, or one board per specialty, from employers' own career pages.",
    shown: "resumebooster.work/job-board-widget",
    alt: "Resume Booster's free job board widget for your website",
  },
]);

const BY_ID = new Map(SHARE_CARDS.map((c) => [c.id, c]));

const FIELD_SLUGS = new Set(SHARE_CARD_FIELDS.map(([s]) => s));
const HUB_IDS = { remote: "hub-remote", "entry-level": "hub-entry-level", "part-time": "hub-part-time", "second-chance": "hub-second-chance" };
const EXACT = {
  "/": "home",
  "/jobs": "jobs",
  "/companies": "companies",
  "/pay-transparency": "study-pay",
  "/ghost-job-index": "study-ghost",
  "/entry-level-index": "study-entry",
  "/hiring-trends": "study-trends",
  "/research/ats-score-benchmarks": "study-ats",
  "/job-board-widget": "widget",
};

/** The card file's served path. */
export const shareCardPath = (id) => `${SHARE_CARD_DIR}/${id}.png`;

/** A path as the lookup reads it: no origin, query or fragment, decoded, no trailing slash, lower case. */
export function shareCardKey(path) {
  let p = String(path ?? "/");
  if (p.startsWith(SITE)) p = p.slice(SITE.length);
  p = p.split(/[?#]/)[0] || "/";
  try { p = decodeURI(p); } catch { /* keep it as written */ }
  if (p.length > 1) p = p.replace(/\/+$/, "");
  return (p || "/").toLowerCase();
}

/** The id of the card an address carries, or null for the default card. */
export function shareCardIdFor(path) {
  const p = shareCardKey(path);
  if (EXACT[p]) return EXACT[p];
  const seg = p.split("/").filter(Boolean);
  if (seg[0] !== "jobs" || seg.length < 2) return null;
  // /jobs/field/<field> and its city pages /jobs/field/<field>/<city>: the
  // field's card (the city page is that field's jobs, in one place).
  if (seg[1] === "field" && (seg.length === 3 || seg.length === 4) && FIELD_SLUGS.has(seg[2])) return `field-${seg[2].replace(/_/g, "-")}`;
  if (seg.length === 2 && HUB_IDS[seg[1]]) return HUB_IDS[seg[1]];
  if (seg[1] === "posting" && seg.length >= 3) return "posting";
  if (seg[1] === "company" && seg.length === 3) return "company";
  return null;
}

/**
 * The share image an address carries: an absolute URL, its alt text, size and
 * type. Every address gets one; an address no family claims keeps the default.
 */
export function shareCardFor(path) {
  const id = shareCardIdFor(path);
  const card = id ? BY_ID.get(id) : null;
  return {
    id,
    image: `${SITE}${card ? shareCardPath(card.id) : DEFAULT_SHARE_CARD.image}`,
    alt: card ? card.alt : DEFAULT_SHARE_CARD.alt,
    width: SHARE_CARD_WIDTH,
    height: SHARE_CARD_HEIGHT,
    type: SHARE_CARD_TYPE,
  };
}
