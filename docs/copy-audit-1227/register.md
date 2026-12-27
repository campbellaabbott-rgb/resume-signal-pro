# Copy audit, round 1 — claim register (2026-12-27)

The owner asked for "an audit of all the copy on the site and make sure everything is accurately described to the product capabilities". This is round 1 of 10. It is read-only: no product file changed. The register has one row per factual claim the site makes to a visitor, in English, checked against the code and, where possible, against the live site.

**Scope and order:** homepage, /pricing, /jobs, posting and company templates, /companies, /explore, /industries, the AI-chat connector, the scanner and Check fit, résumé tools, account pages, Privacy (with the consent banner), Terms, Trust/About/Methodology, FAQ, llms.txt and public/*.txt (plus /data-api), SEO titles and descriptions, and email templates. Strings come from src/i18n/locales/en.json and src/i18n/shards/*/en.json, English only. Where another locale says something materially different, the row says so.

**Method:** the worktree is `docs/1227-copy-audit` off origin/main. Each claim was traced to the code that implements or contradicts it. Three auditors worked in parallel and each section names its auditor: the lead (homepage, board, companies, explore, industries, connector, llms, SEO), privacy/account (Privacy, Terms, Trust, account, email), and pricing/scanner (pricing, scanner, tools, FAQ). Reachability of strings for retired products was settled with an import graph from src/main.tsx, and a string counts only if a mounted component renders its key.

**Live checks (read-only, paced ≥2 s, one reader, no 429 or challenge met):**
- One `job-board` `status` read at 2026-12-27 19:22Z. It returned totalPostings 795,783, freshness.boards 28,460, re-check p50 164 min, p95 359 min, 59 dark boards, sendable 34,008 of 783,399, applyAgent mandates 0 with its last cron on 2026-10-31, and questionVendors breezy/greenhouse/pinpoint/recruitee.
- Googlebot-UA GETs of these pages, all 200: /, /jobs, /companies, /explore, /industries, /agents, /about, /ghost-job-index, /data-api, /llms.txt, /llms-full.txt, /privacy, /terms, /trust, /pricing, /resume-checker, /ats-resume-test, /resume-score, /builder, /freelance-boost, /shortlist, /vs/jobscan, /research/ats-score-benchmarks, /ats/workday, /guides and /cv-standards.
- Nothing was signed into and no writing endpoint was called.

**Verdicts:** TRUE / FALSE / STALE (was true, no longer) / VAGUE / UNPROVEN (no evidence either way) / **STALE-on-change** (true today, but becomes false once analytics records from the first visit outside the EU/EEA/UK/CH).
**Priority:** P0 = promises something the product doesn't do, or touches money, privacy or the law. P1 = misleading. P2 = vague. "-" = no change needed.

**Path shorthand:** `P` = src/pages/Privacy.tsx, `T` = src/pages/Terms.tsx, `en` = src/i18n/locales/en.json, `sh/x` = src/i18n/shards/x/en.json.

## Totals

376 claim rows.

| verdict | rows |
|---|---|
| TRUE | 210 |
| VAGUE | 69 |
| FALSE | 34 |
| UNPROVEN | 28 |
| STALE | 26 |
| STALE-on-change | 8 |
| – | 1 |

| priority | rows |
|---|---|
| - | 191 |
| P0 | 12 |
| P1 | 52 |
| P2 | 121 |

("–" verdict = one owner-only row with nothing to judge.)

## What matters most

- **Legal and identity gaps (P0):** no seller or data controller is named on /privacy or /terms, and marketing mails carry no postal address, because src/config/seller.ts is empty and only the owner can fill it. The Terms describe a "$5 per analysis" service and leave out Pro and auto-renewal. The Privacy "Last updated" date is older than the policy's latest wording.
- **The analytics change (P0 on change):** five Privacy and consent-banner lines promise that nothing is stored before a choice. They must be rewritten in the same release that starts recording from the first visit outside Europe.
- **Scanner hype (P1):** "30-second scan", "100% private", "50+ ATS systems", "5-category score", "14 templates", the unsourced statistics on the progress screen, and "watch your interview rate improve" on the paid page. All of these contradict the code and the site's own careful copy elsewhere.
- **O*NET overclaim (P1):** only 41 of 58 industries carry an O*NET entry, yet several pages and llms.txt say the expectations are "sourced from O*NET … cited in your report".
- **Retired products still named (P1):** Agent Pass, Morning Queue and "the apply agent" still appear in account empty states, /trust and llms.txt. "We will honour what you bought" also needs an owner ruling against "All sales are final".
- **The board's own rule broken (P1):** the dead-link banner says a role "was filled" in five languages, and the Ghost Job Index SEO title asks "how many postings are real?", although the site says throughout that a takedown is never called a hire.
- **Prices and caps are right:** every number on /pricing, the homepage strip and llms.txt matches config and the server. Live counts are baked fresh at build time, and the stale figures in the repo copy of public/llms.txt never reach visitors.

## 1. Homepage (/)

_Rows by the lead auditor._

| page/route | source | claim | evidence | verdict | proposed fix | priority |
|---|---|---|---|---|---|---|
| / | sh/home `home.hero.sub` | "Search postings from employers' own job boards and USAJOBS… Free, no account needed." | Board search is anonymous (Jobs.tsx search path, no auth gate); live / 200 | TRUE | – | - |
| / | home bake (scripts/prerender-seo.mjs home section) | "783,734 open postings · counted 27 Dec 2026, 18:45 UTC" | Live job-board status 2026-12-27 19:22Z: totalPostings 795,783 (wider predicate), sendable.ofTotal 783,399; baked count dated | TRUE | – | - |
| / | `home.board.bakedNote` | "Posted in the last 7 days by the employer's own date, each with a page of its own here" | Live list showed only 12-26/12-27 dates, each linked to /jobs/posting | TRUE | – | - |
| / | home "Where the jobs come from" FAQ (bake) | "Workday, Oracle, SmartRecruiters, Greenhouse, Paylocity and 12 more, plus USAJOBS" (17 systems) | Same build's /jobs, /about and llms.txt name 19 systems (src/config/ats-vendors.ts SERVING_SOURCE_LIST, 19 entries serving) — two named systems carry no rows today | VAGUE | Derive one list from systems that carry rows today, use it on every page | P2 |
| / | home source table | "Open postings by hiring system … 11 more systems (119,906)" | Same count as the headline (bake) | TRUE | – | - |
| / | `home.scan.*` | "get a report within 90 seconds" | src/config/scan-timing.ts 90 s bound (pricing/scanner auditor confirmed) | TRUE | – | - |
| / | `home.scan.*` | "No card, no account · 7 scans a day, 15 with a free account" | src/config/scan-allowance.ts | TRUE | – | - |
| / | `home.scan.retention` | "Résumé text is deleted after 24 hours and the free report after 7 days; paid 90 days" | src/lib/resume-retention.ts + purge crons (privacy auditor confirmed) | TRUE | – | - |
| / | `home.ai.lede` | "Free on our side, with no account, within a shared daily allowance. In ChatGPT, your plan must allow custom connectors." | MCP keyless tools (src/config/mcp-tools.ts:295 MCP_ANON_TOOL_NAMES); allowance per memory decisions 2026-10-11 | TRUE | – | - |
| / | `home.ai.never3` | "The tools that need no key never ask for [your résumé]" | Keyless tools take no CV argument (wave-4 CV argument removed) | TRUE | – | - |
| / | home "What we never do" | "Tell you your chances. Nobody can, and we don't guess." | True on the free side; the paid result page says "watch your interview rate improve!" (en `analysisResults.bottomCta`) — see scanner section | TRUE | Fix the paid page, not this line | - |
| / | home bake AI strip | "Your AI searches 707,022 of the 783,734 open postings: USAJOBS and SmartRecruiters (76,712) stay on this website" | Live bake 2026-12-27 18:45 | TRUE | – | - |
| / | home pricing strip | "With a free account, also saved searches and alerts, the tracker…" | Alerts depend on the job-alerts schedule (migration 20261208100100) that is applied by hand — see account/email rows | UNPROVEN | Confirm the cron is live in production | P1 |
| / | home pricing strip | "$5 once … a score breakdown, keyword gaps with a fix for each, bullet-by-bullet rewrites, an action plan and a PDF" | FULL_ANALYSIS_ON_SALE on (src/config/sales-gate.ts); no watched delivery is recorded (memory: commercial readiness 2026-10-08) | UNPROVEN | Keep; record one watched delivery | P1 |
| / | home pricing strip | "$45 a month, Pro: 5 of each a day and 60 of each a month … no daily cap on scans. The Full Analysis is included." | _shared/pro-perks.ts PRO_GRANTS_PER_DAY/MONTH | TRUE | – | - |
| / | home pricing strip | "Full Analysis … charged at about the same value in the currency of your device's time zone" | Checkout currency logic not re-verified this round | UNPROVEN | Verify in round 2 against create-*checkout | P2 |
| / | home FAQ "How current is a posting?" | "largest boards are read in parts … their postings show no feed-read time" | listing `card.feedReadTip`, Jobs.tsx `rechecked` only for full reads | TRUE | – | - |
| / | home FAQ "Will you tell me which jobs I'll get?" | "Fit compares words … does not yet read location, work authorisation or seniority" | Fit is a deterministic keyword scorer (memory: MCP economics) | TRUE | – | - |
| / | Index.tsx hero A/B (`hero.*`, served on scanner landers) | "30-second scan", "100% private", "50+ more" ATS | See scanner section (FALSE rows) | FALSE | See scanner rows | P1 |

## 2. /pricing

_Rows by the pricing/scanner auditor._

| page/route | source | claim | evidence | verdict | proposed fix | priority |
|---|---|---|---|---|---|---|
| /pricing | pricing shard, plan card | "Résumé scan reports, 7 a day" (signed out) | free-keyword-scan/index.ts:674 `FREE_SCANS_PER_DAY = 7`; src/config/scan-allowance.ts | TRUE | – | - |
| /pricing | pricing shard | "15 scans a day" with a free account | free-keyword-scan/index.ts:675 `SIGNED_IN_SCANS_PER_DAY = 15` | TRUE | – | - |
| /pricing | pricing shard | "1 tailored résumé, 1 cover letter and 1 interview prep a day" | _shared/writing-allowance.ts `freePerToolPerDay: 1`; sign-in required (signInRequired 401) | TRUE | – | - |
| /pricing | pro-perks PRO_PERK_ITEMS | "up to 5 packages a day and 60 a month" | writing-allowance.ts proPackagesPerDay 5 / proPackagesPerMonth 60, counted per tool, UTC month | TRUE | – | - |
| /pricing | PRO_SUMMARY "on a stronger model" | Pro writing uses a stronger model | writing-allowance.ts QUALITY_CHAIN (pro tier) vs FLASH_CHAIN (free) | TRUE | – | - |
| /pricing | payments.perks.fullAnalysisCap | "Up to 10 Full Analyses a day and 60 a month" | _shared/pro-perks.ts PRO_GRANTS_PER_DAY 10 / PER_MONTH 60. analyze-resume/redemption-cap.ts:35 counts the 60 over a **rolling 30 days**, not a calendar month | VAGUE | "…and 60 in any 30 days" | P2 |
| /pricing | proPlan.perks.noDailyScanCap | "No daily cap on scans" | free-keyword-scan/index.ts:1796 proBypass via accountProStanding; the wording avoids "unlimited" | TRUE | – | - |
| /pricing | pricing shard | "$45 a month, renewing automatically until you cancel" | products.ts SUBSCRIPTIONS.pro 45; _shared/pro.ts PRO_PRICE_CENTS (pricing-truth test) | TRUE | – | - |
| /pricing | pricing shard | "you agree to the renewal with a separate tick box before checkout" | create-subscription-checkout/index.ts:9-13,158-166: without autoRenewConsent the server answers 400 | TRUE | – | - |
| /pricing | pricing FAQ cancel | "Cancelling stops the next renewal, and Pro stays on to the end of the month you paid for" | create-portal-session exists; stripe-webhook:529 keeps cancel_at_period_end; check-subscription reads current_period_end | TRUE | – | - |
| /pricing | "Before you buy" | "All sales are final. No refunds, except where the law requires one." | Terms.tsx:66, owner rule | TRUE | – | - |
| /pricing | pricing shard finalBody/refundA | "Reply to your receipt and we make it again, free" | Terms.tsx:66 promises a free regeneration. The only mechanism is the admin-only admin-regenerate-delivery. Stripe sends the receipt, and nothing shows that a reply to it reaches a person | UNPROVEN | "Not happy with a paid result? Write to {{support}} and we make it again, free." | P1 |
| /pricing → Terms | Terms.tsx:63 (cross-ref; Terms is another lane) | "The Service costs $5 per analysis" | Pro at $45/month is also sold. The pricing FAQ says "as our Terms say", but Terms never mentions Pro | STALE | Name both: Full Analysis $5 once; Pro $45/month, renews until cancelled | P0 (money/legal) |
| /pricing | pricing shard FA card | "One deeper report on your résumé, against a job you paste." | analyze-resume:1417: the job description is optional (`hasJobDescription`). paidAnalysis.recovery.postingPlaceholder says "(optional)" | VAGUE | "…optionally against a job you paste" | P2 |
| /pricing | FA card | "The posting's terms your résumé lacks, each with a suggested fix" | Only when a posting is supplied; with no JD the "missing" terms come from the model, not a posting | VAGUE | "With a posting: the terms your résumé lacks, each with a fix" | P2 |
| /pricing | FA card | "A PDF, and a private link kept 90 days" | resume-retention.ts SHARED_ANALYSIS_DAYS 90; AnalysisResults PDF export; analysisResults.analysisSaved | TRUE | – | - |
| /pricing | compare table | "The report link is deleted after 7 days" (free) | REPORT_CACHE_DAYS 7 | TRUE | – | - |
| /pricing | "Before you buy" | FA "charged at about the same value in the currency of your device's time zone" | create-checkout/index.ts:309 calculateAmount(currency) and its USD fallback; src/hooks/use-currency.ts | TRUE | – | - |
| /pricing | limits table | "Fit, with a free key: 25 a day … 1,000 a day, with a key on your Pro account" | _shared/fit-allowance.ts FIT_FREE_PER_DAY 25 / FIT_FULL_PER_DAY 1000; plan-facts.ts retypes them | TRUE | Read plan-facts from _shared instead of retyping 7/15/25/1000/5/45 (src/components/pricing/plan-facts.ts duplicates every server constant) | P2 |
| /pricing | limits table footer | "Limits as of 26 Oct 2026" | plan-facts.ts LIMITS_AS_OF "2026-10-26". The limits still hold, but the stamp is two months old and reads stale | STALE | Use the date the table was last checked, or drop the stamp | P2 |
| /pricing | limits table row | Pro writing: "5 of each a day, 60 a month" | Matches writing-allowance.ts. The plan card says "5 packages a day", so one page uses two nouns for the same thing | VAGUE | Use one noun: "5 packages a day (each a résumé, letter and prep), 60 a month" | P2 |
| /pricing | pricing FAQ | "Will paying get me interviews? We can't promise that, and we don't estimate anyone's chances." | Contradicted elsewhere: analysisResults.bottomCta says "watch your interview rate improve!" (see §2). The server also still computes an `interviewLikelihood` band (free-keyword-scan:4378), though nothing renders it | TRUE (here) | Keep; fix the contradicting lines | - |
| /pricing | Builder card | "Builder API (planned) … Not on sale yet: nothing is charged" | builder-plan.ts; no checkout | TRUE | – | - |
| /pricing | free card | "Fit … a word match, not a forecast" | job-fit/index.ts + score-rows.ts make no AI call; deterministic keyword scorer | TRUE | – | - |
| scanner (Index) | faq.questions.subscriptionLineFa.answer | Pro = {{proSummary}}; FA "one-time payment that never renews" | FAQ.tsx:112 reads proSummaryOnSale() | TRUE | – | - |
| scanner (Index) | faq.questions.howLongBound.answer | "Usually a minute or two after payment, and a few minutes at most." | FAQ.tsx:84 says the delivery time prints only once a delivery has been watched (P18). Memory: no delivery was ever observed. Nothing in the repo records a watched delivery time | UNPROVEN | "It opens on the page Stripe returns you to; the emailed private link keeps it 90 days." (drop the timing) | P1 |
| account / pricing | proPlan.trialingNoCap | "Your trial is on … The $5 Full Analysis is included from your first payment" | Pro has no trial; only the retired Agent plan (trialDays 7) can be trialing. Reachable only in that state | STALE | Show proPlan.retiredPlanTrialing instead | P2 |
| account | proPlan.trialing (en.json) | "unlimited scans and batch application prep are unlocked" | ProSubscriptionCard:169 renders trialingNoCap, not this key, so the string is dead | TRUE (dead string) | Delete the key | - |
| dead strings | scanPackPurchase.*, rateLimitUpsell.getMoreScans/credits, tieredPricing.*, miniPricingCards.* | Scan packs, Basic Keyword Fix, Premium Package | ScanPackPurchase, TieredPricingSection, MiniPricingCards: zero importers. The rateLimitUpsell credit strings aren't referenced by RateLimitUpsell.tsx | TRUE (unreachable) | Delete the components and keys | - |
| /product-success (past buyers) | productFeatures.atsDefense.6 | "30-day re-optimize guarantee" | src/lib/product-features.ts:17 uses the locale list only when its length equals the config's. Locale has 7, config has 6, so the guarantee line never renders | TRUE (not shown) | Delete the 7th entry so a later "fix" can't revive it | P2 |
| scanner (Index) | ProductSelectionModal | Lists only purchasable products | ProductSelectionModal.tsx:87-93 filters isProductHidden, so only the Full Analysis is left | TRUE | – | - |
| /success | SmartProductRecommendations | Recommends Keyword Fix / Premium / ATS Defense | :94 returns null for hidden products, so only FA shows | TRUE | – | - |
| scanner (Index) | stickyCta.ctaButton / finalCta.ctaButton | "See All Packages" | One one-off (FA) and one plan are on sale. "Packages" was the old SKU wall, and Pro now uses "package" to mean something else | STALE | "See pricing" | P2 |
| scanner (Index, Hero) | hero.packagesTeaserHighlight / hero.viewAllPackages | "Need more than a scan? Explore Resume Packages" | Same: links to /pricing, which has no resume packages | STALE | "Need more than a scan? See Pro and the Full Analysis" | P2 |
| scanner (Index, Hero) | hero.benefits.oneTime | "One-time payment (never auto-renews)" | True for FA. The same section sits beside a monthly Pro plan | VAGUE | "Full Analysis: one payment, never renews" | P2 |
| scanner (Index) | productSelectionModal.secureCheckout | "One-time payment — this purchase never auto-renews." | Modal sells FA only | TRUE | – | - |
| scanner (Index) | valueComparison.rows.cost.us | "Free scan · Full Analysis $5 one-time" | products.ts | TRUE | – | - |
| scanner (Index) | valueComparison.rows.cost.them / timeToResults.them | Traditional writer "$150 – $500+", "3-7 business days", job tailoring "Extra $50-100" | No source cited anywhere | UNPROVEN | Cite a source or say "typically several days and $100s" | P2 |
| /vs/* | competitors.ts US_PAID_CLAUSE | "paid tools are $5 one-time" | Only one one-off (FA) is sold; "paid tools" plural implies several $5 tools | VAGUE | "the Full Analysis is $5 once, with an optional Pro plan ($45/month) for the writing tools" | P2 |

## 3. /jobs board UI strings

_Rows by the lead auditor._

| page/route | source | claim | evidence | verdict | proposed fix | priority |
|---|---|---|---|---|---|---|
| /jobs | prerender-seo.mjs:4639 (bake) | "700,000+ live openings across 26,000+ company job boards (as of 2026-12-27)" | Live status: 795,783 postings, freshness.boards 28,460 | TRUE | – (floors) | - |
| /jobs | prerender-seo.mjs:4639 | "They come from Workday, SmartRecruiters, Breezy … JazzHR" (19 systems) | Homepage of the same build says 17 + USAJOBS; two listed systems carry no rows today | VAGUE | List only systems with rows, or say "up to 19" | P2 |
| /jobs | prerender-seo.mjs:4639; `jobsPage.guaranteeFresh` | "no dated posting older than 30 days stays on the board" | True for search; company pages render "Older roles still open (posted 30–N days ago)" (src/components/jobs/OlderRolesStillOpen.tsx:67) | VAGUE | "No dated posting older than 30 days in search results" | P2 |
| /jobs | `jobsPage.deadLinkKnown` / `deadLinkUnknown` (Jobs.tsx:12330-12331) | "… is no longer live — it was filled or taken down." | Site rule everywhere else: "a takedown is never called a hire" (ghostIndex.methodRemoval, /about); the board cannot know a role was filled. de/es/fr/pt say "besetzt/se cubrió/pourvu/preenchida" too | FALSE | "… is no longer listed — the employer took it down or it closed." (all locales) | P1 |
| /jobs | Jobs.tsx:10056 fallback of `jobsPage.takedownsLast24h` | fallback "{{n}} roles filled or closed in the last 24 hours" | en value says "postings taken down"; fallback only shows if a locale lacks the key | VAGUE | Change the fallback to the en value | P2 |
| /jobs | `jobsPage.countLine` (Jobs.tsx:10018), `landerCountLine` | "every one straight from the company's own hiring system" | The board also carries USAJOBS and staffing-agency boards (subtitle says so) | VAGUE | "every one read from the hiring system that published it" | P2 |
| /jobs | `jobsPage.subtitle` | "never copied from another job board, and nothing is re-listed by us" | Ingest reads ATS feeds only (job-board fn); agencies labelled | TRUE | – | - |
| /jobs | `jobsPage.badgeLive` (Jobs.tsx:10141), `howApply.recheck` | "Re-checked when you apply, where the system allows it" | Jobs.tsx:5238 invokes `verify` on the posting at Apply | TRUE | – | - |
| /jobs | `jobsPage.recheckLine` / `recheckedAgo` | "median feed re-checked {{m}} min ago" | Live status freshness.p50_min 164.4 (rendered from live value) | TRUE | – | - |
| /jobs | `jobsPage.sourceNote` | "how far behind it is right now is a measurement rather than a promise" | Live p95 358.7 min, max 3,641 min; 59 dark boards (dark_max 33,790 min ≈ 23 days) | TRUE | – (consider showing the dark-board count) | - |
| /jobs | `jobsPage.signInToSave` | "Saved jobs and searches live in your free account." | Account saved jobs/searches (account shards) | TRUE | – | - |
| /jobs | `jobsPage.claim.verifiedChip/Tip` | "Verified employer … confirms identity only" | CompanyClaim.tsx:107 verify action | TRUE | – | - |
| /jobs | prerender-seo.mjs:4639 area | "every posting and every search on this board has a control that copies a prompt … and our MCP server's URL" | src/components/jobs/listing/PostingAgentHandoff.tsx, PostingMenu.tsx | TRUE | – | - |
| /jobs | `jobsPage.loadingFirst` | "Pulling live boards — the first load can take a few seconds." | Search reads the stored catalogue, not the employers' boards | VAGUE | "Loading live postings — the first load can take a few seconds." | P2 |
| /jobs | `jobsPage.endBroadBody` | "New postings appear here as we re-read each company's feed." | Rotation running (lastSliceAgeMin 1) | TRUE | – | - |

## 4. Posting pages and company page templates

_Rows by the lead auditor._

| page/route | source | claim | evidence | verdict | proposed fix | priority |
|---|---|---|---|---|---|---|
| /jobs/posting/* | `jobPostingPage.sourceNote` | "Read from {{company}}'s own hiring system, never copied from another job board" | For an agency or USAJOBS row the possessive names the agency/USAJOBS; agency banner shown | TRUE | – | - |
| /jobs/posting/* | `jobPostingPage.sourceNote` | "opening a posting whose feed we last read more than {{hours}} hours ago asks the employer's system again" | ghostIndex.methodRecheck same claim; `verify` action on open (Jobs.tsx:5443, 9046) | TRUE | – | - |
| /jobs/posting/* | `jobPostingPage.applyNote` | "This board never reposts a job or stands between you and them." | Apply links go to the employer URL | TRUE | – | - |
| /jobs/posting/* | `jobPostingPage.payValue` | "the employer's own words, not converted or estimated" | Annualized figures are labelled separately (`annualizedBasisTip`) | TRUE | – | - |
| /jobs/posting/* | `jobPostingPage.unlistedBody` | "That says nothing about the employer — it may still be open on their own site." | Honest | TRUE | – | - |
| /jobs/posting/* | `jobPostingPage.goneBody` | "Nothing here is kept live after that." | Gone page noindex (bake note on /jobs) | TRUE | – | - |
| /jobs/company/* | sh/company `companyProfile.subtitle` | "Live jobs straight from {{company}}'s own hiring system." | Agency/USAJOBS pages use `subtitleGeneric`/`usajobs.subtitle` | TRUE | – | - |
| /jobs/company/* | `companyProfile.zero.body` | "Watch this board and your account will count its new postings when they appear." | Guarded by src/test/pd-hotfix-the-zero-page-never-says-not-read-of-a-board-read-in-full.test.tsx | TRUE | – | - |
| /jobs/company/* | `companyProfile.perks.lead/basis` | "Not listed doesn't mean not offered… Read from postings written in English" | Perks reader English-only (company shard basis) | TRUE | – | - |
| /jobs/company/* | `companyProfile.records.*` | WARN / SEC 8-K 2.05 rows, "No match in these records is not proof of anything." | Layoff filings live, exact-name match (memory: layoff filings) | TRUE | – | - |
| /jobs/company/* | `companyProfile.olderRoles.lead` | "They are kept out of the job search, which shows only roles dated in the last 30 days." | OlderRolesStillOpen.tsx:70 | TRUE | – (see /jobs 30-day row) | - |

## 5. /companies

_Rows by the lead auditor._

| page/route | source | claim | evidence | verdict | proposed fix | priority |
|---|---|---|---|---|---|---|
| /companies | prerender-seo.mjs:4583 title | "503 Companies Hiring Now, From Their Own Hiring Systems" | Live page: 503 employers, every row carries an open-role count > 0 (508 "open roles" lines incl. agencies/USAJOBS) | TRUE | – | - |
| /companies | bake intro | "the board itself carries far more (28,460 company job boards with roles open now)" | Live status freshness.boards 28,460 | TRUE | – | - |
| /companies | bake intro | "a count … means postings the employer has not taken down whose date falls inside the last 30 days … measured when this index was last built, 2026-12-27" | Dated, same predicate as company pages | TRUE | – | - |
| /companies | sh/company `directory.intro2` | "USAJOBS is the federal government's listing site, where agencies post their roles" | Labelled | TRUE | – | - |

## 6. /explore

_Rows by the lead auditor._

| page/route | source | claim | evidence | verdict | proposed fix | priority |
|---|---|---|---|---|---|---|
| /explore | prerender-seo.mjs:5737; public/llms.txt:63 | narrowings include "one-click apply" | The live chip list has no such chip (src/pages/Explore.tsx:567-573: remote, on-site, states pay, $80,000+, beginners, full-time, this week) | STALE | Drop "one-click apply" from the bake and llms.txt | P2 |
| /explore | public/llms.txt:63 | "Field counts come from the board's own facet sweep, which runs four times an hour" | refresh-board-facets cron 4×/hour, but since 20261109120000 it rebuilds only a row the board pass left old; en `explore.chipsCoverageField` calls it "the board's hourly per-field scan" | VAGUE | Use one word for the cadence; "refreshed up to four times an hour" | P2 |
| /explore | bake | "Seventeen fields plus the roles we could not sort into a field" | Field list on the live page | TRUE | – | - |
| /explore | `explore.methodTileMethod3` | "An exact count, not a ceiling … every posting open and inside our 30-day freshness window" | Facet row predicate | TRUE | – | - |
| /explore | `explore.whereNote` | "Six countries we chose, in a fixed order — not the board's largest and not ranked." | Honest | TRUE | – | - |
| /explore | `explore.closureFinding2`, `closureBasisNote2` | "taken at least N roles down … It is not a claim that anyone was hired" | Consistent with the site rule | TRUE | – | - |
| /explore | public/llms.txt:63 (live) | "per-employer lookup across all 26,000+ company job boards" | 28,460 live — floor holds | TRUE | – | - |

## 7. /industries

_Rows by the lead auditor._

| page/route | source | claim | evidence | verdict | proposed fix | priority |
|---|---|---|---|---|---|---|
| /industries | src/pages/IndustriesIndex.tsx:30; prerender-seo.mjs:2316 | "58 industries, updated whenever the engine improves." | Count derived from slugs; "updated whenever" has no mechanism behind it (pages regenerate at each build) | VAGUE | "58 industries, rebuilt from the scanner's tables at every release." | P2 |
| /industries | IndustriesIndex.tsx:30 | "skills sourced from … O*NET (where available)" | Only 41 of 58 industries carry an O*NET entry (scanner auditor) — "where available" makes it true | TRUE | – | - |
| /industries, /industries/:slug, /roles/:slug | prerender-seo.mjs:2318, 2367, 2412 | "Full diagnostic report in seconds." | Bound is 90 s (src/config/scan-timing.ts) | VAGUE | "A full report within 90 seconds." | P2 |
| /industries | prerender-seo.mjs:2318 | "No signup; your resume is deleted within 7 days." | Text 24 h, report 7 d (src/lib/resume-retention.ts) | TRUE | – | - |

## 8. For AI chats / connector (/agents, apply guide)

_Rows by the lead auditor._

| page/route | source | claim | evidence | verdict | proposed fix | priority |
|---|---|---|---|---|---|---|
| /agents | bake (prerender-seo.mjs:5153-5178) | "Search 707,022 live postings (counted 27 Dec 2026)" | Live bake count | TRUE | – | - |
| /agents | bake | "you check every answer and you press submit" / "Resume Booster never submits anything for you" | Server-side agent retired; status applyAgent.mandates 0, released 0, last cron 2026-10-31 (but `senderOnline: true` still reported) | TRUE | – (ops: confirm the sender is really off) | - |
| /agents | bake | "Free with no key and no account, within a daily allowance that resets at midnight UTC; every answer says how many free calls are left" | Keyless allowance (memory 2026-10-11); answer note "keyless:" | TRUE | – | - |
| /agents | bake (Claude Code tab) | "100 a day for each connection, within 4,000 a day and 15 a minute shared by every caller outside Claude's and ChatGPT's servers" | Owner decision 2026-10-11 caps | TRUE | – | - |
| /agents | bake | "With a free key … 1,000 calls a day" | src/config/mcp-tools.ts:299 MCP_FREE_KEY_DAILY_QUOTA 1000; free-key-limits 60/min | TRUE | – | - |
| /agents | `agentConnect.chatgptPlanRule` | "ChatGPT Free cannot add [a custom connector]" (OpenAI pricing page read 8 Nov 2026) | Third-party fact, 49 days old | UNPROVEN | Re-read OpenAI's page and re-date, each round | P2 |
| /agents | bake (Claude tab) | "On the Free plan you can add one custom connector." | Third-party fact, not re-checked this round | UNPROVEN | Re-check Anthropic's help page and date it | P2 |
| /agents | bake | "allow the read tools — none of them acts on your account" | create_job_alert is in the keyless list (mcp-tools.ts:229) and signs an email up (after a confirm click) | VAGUE | "…none of them changes your account; create_job_alert only emails a confirmation link" | P2 |
| /agents | bake | keyless tools listed by name (board_stats, search_jobs, … make_job_board_widget) | Match MCP_ANON_TOOL_NAMES (mcp-tools.ts:295) | TRUE | – (UX: too technical for seekers) | - |
| /agents | `agentConnect.applyStep3` | AI told to ask you work-authorisation, sponsorship, salary… questions | apply_myself drafting rule (memory: apply agent); llms.txt:43 says the check "can miss a question" | TRUE | – | - |
| /agents | `agentConnect.selfApplyFree` | "when the employer uses {{vendors}}, the application form too" | questionVendors live: breezy, greenhouse, pinpoint, recruitee (status) — llms.txt:43 names 9 vendors (adds Paylocity, Workable, Teamtailor, Lever, BambooHR) | UNPROVEN | Check that the 9-vendor list matches the form readers deployed; status reports 4 | P1 |
| / , /agents | sh/home `homeAgent.passLine` | "Resume Booster never submits an application for you." | Retired agent | TRUE | – | - |
| (none) | en `boardHero.agentLine` | "it writes the cover letter, answers the real questions, preps you — you hit send" | No renderer references the key (dead string) | STALE | Delete the key from every locale | P2 |
| /guides/how-the-apply-agent-works | live llms-full.txt:241 | "Our Apply Agent … is switched off, and nothing is prepared or sent any more … checkouts refuse a purchase" | status applyAgent cron age 57 days, mandates 0 | TRUE | – | - |
| /guides/how-the-apply-agent-works | live llms-full.txt:279 | "Write to … and we will honour what you bought." | Conflicts with "All sales are final" (Terms) unless the owner rules; same row in account section | VAGUE | Owner to state what "honour" means (refund or credit) | P1 |

## 9. Scanner and Check fit (/resume-checker, /ats-resume-test, /resume-score, /es/revisar-curriculum)

_Rows by the pricing/scanner auditor._

| page/route | source | claim | evidence | verdict | proposed fix | priority |
|---|---|---|---|---|---|---|
| landings | tool-landings.ts:79, uploader.scanFooter | "Results within 90 seconds" | scan-timing.ts 90; free-keyword-scan:1210 AI_DEADLINE_MS 85_000, then the rule-based report | TRUE | – | - |
| Index (Hero BenefitChips, compact/original layouts) | hero.chips.scan | "30-second scan" | The site's own bound is 90 s (scan-timing.ts). The comment says the homepage used to show four different times | FALSE | "Results within {{seconds}} seconds" | P1 |
| landings | tool-landings.ts:85, scanProgress.securityNote, hero.benefits.private | "Your resume is deleted within 7 days and never sold" | resume-retention: temp text 24 h, report cache 7 d. Account copies are kept longer only on request (faq dataStorage) | TRUE | – | - |
| Index (WhatYouGetSection) | WhatYouGetSection.tsx | "the résumé text is deleted after 24 hours" | True for temp_resume_storage, but the report quoting it lives 7 days; the same page also says "within 7 days" | VAGUE | "Your résumé text is deleted after 24 h; the report that quotes it after 7 days" | P2 |
| Index (Hero, trust strip) | hero.private / hero.chips.private / howItWorks.footer.private | "100% private" | The text goes to third-party AI providers (QUALITY/FLASH chains via the gateway) and is kept 24 h / 7 d. FAQ.tsx's own comment admits the "never used for training" claim was never checked against the providers' terms | FALSE | "Never sold · deleted within 7 days" | P1 |
| /resume-checker | tool-landings.ts:82 | "Every finding quotes your actual document" | Missing-keyword, O*NET and vendor findings quote nothing. Grounding covers only the quote-bearing fields (free-keyword-scan:3792-3870) | VAGUE | "Every quote in it is checked against your actual document" | P2 |
| landings, /vs/*, WhyNotChatGPT | tool-landings.ts:101, competitors.ts US_HONESTY, hero.measureStrip | "Every rewritten bullet, and the original line it quotes, is checked against your actual document" / "Every quote verified" | grounding.ts groundedIn: quotes ≤45 chars must match exactly; longer ones need 70% of their significant words. Ungrounded items are dropped. Rewrites themselves are new text | TRUE (mostly) | "…every quoted line is checked against your résumé and dropped if it isn't there" | P2 |
| landings | tool-landings.ts:87,105; competitors.ts jobscan row | "expectations are sourced per-occupation from O*NET … and cited in your report" | onet-expectations.ts holds 41 entries for 58 industries, one representative occupation per industry, not per occupation. Otherwise free-keyword-scan:4565 falls back to `{ source: 'model' }` | FALSE | "For most industries, expectations come from one O*NET occupation profile (cited in the report); otherwise from our model, and the report says which" | P1 |
| /ats-resume-test | tool-landings.ts:122 | "Keyword gaps against your target job or your occupation's O*NET profile" | Same 41/58 coverage and model fallback | VAGUE | "…or an O*NET profile for your field where we have one" | P2 |
| landings, Hero stat | tool-landings.ts:88, site-facts DETECTED_INDUSTRY_COUNT | "58 industries detected, including Spanish-language resumes" | scan-industries.ts lists 58 ids plus `general`. The Spanish table (industry-detection.ts:2108) covers only 15 | VAGUE | "58 industries detected (15 also in Spanish)" | P2 |
| /es/revisar-curriculum | tool-landings.ts:52 | "Detección nativa en español en 15 industrias" | SPANISH_INDUSTRY_TERMS has 15 entries | TRUE | – | - |
| /es/revisar-curriculum | tool-landings.ts:47 | "algo que casi ningún otro escáner ATS ofrece" | No evidence | UNPROVEN | Drop the comparative | P2 |
| landings | tool-landings.ts:82,97,149 | "a rescan of the same file against the same posting within 7 days returns the same full report and ID" | scan_report_cache upsert keyed by fingerprint (free-keyword-scan:1696/4819), 7 days | TRUE | – | - |
| landings | tool-landings.ts:93; competitors.ts US_FREE; WhatYouGetSection | Free report includes a "recruiter panel" and "interview questions" | recruiterPanel/resumeTriggeredQuestions come from the AI enrich call only (free-keyword-scan:3271-3272). When the AI misses the deadline, the rule-based report has neither. FreeKeywordResults:3991 renders the panel only if present. (Not the killed paid "Recruiter View" product) | VAGUE | "…recruiter panel and likely interview questions (when the AI analysis completes)" | P2 |
| Index (WhatYouGetSection) | WhatYouGetSection.tsx | "The exact questions a recruiter will ask based on your gaps" | AI-generated likely questions; "exact … will ask" is a prediction | FALSE | "Questions a recruiter is likely to ask about your gaps and claims" | P2 |
| landings | tool-landings.ts:93,114,120; WhatYouGetSection | "per-vendor ATS checks for Workday, Greenhouse, Lever, and iCIMS" | ReportInsightCards.tsx:112-144 computeVendorChecks: four verdicts from ~5 browser-side regex heuristics (columns, tab runs, special bullets, headings, long lines) | TRUE (thin) | "Per-vendor formatting checks (Workday, Greenhouse, Lever, iCIMS)" | P2 |
| Index (Hero) | hero.atsExplainerSystems | "We analyze against Workday, Greenhouse, Lever, Taleo, iCIMS & 50+ more." | score-method.ts SCAN_ATS_SYSTEMS names 6; the vendor card checks 4. score-method.ts's own comment says "50+ ATS platforms" was removed from /methodology as false | FALSE | "We check formatting against Workday, Greenhouse, Lever and iCIMS." | P1 |
| Index (Hero) | hero.benefits.atsCompatible / hero.worksOnAllAts | "Works on all ATS systems (Workday, Greenhouse, Lever & 50+ more)" | Same; the claim also implies a guarantee of compatibility | FALSE | "Checks formatting for Workday, Greenhouse, Lever and iCIMS" | P1 |
| Index (scan progress, rendered during every free scan) | scanProgress.stages.ats.description | "Testing against 50+ ATS systems" | Same as above; ScanProgressStages.tsx:22,157 renders it | FALSE | "Checking how parsers read your file" | P1 |
| Index (scan progress) | scanProgress.stages.scoring.description | "Comparing against top candidates" | The benchmark is get_real_score_distribution over 194 logged scans (live /research page), not "top candidates" | FALSE | "Placing your score against real scans" | P1 |
| Index (scan progress tips) | scanProgress.tips.numbers | "Resumes with numbers get 40% more callbacks" | No source anywhere in the repo | UNPROVEN | Drop, or "Recruiters look for numbers: add them where they're true" | P1 |
| Index (scan progress tips) | scanProgress.tips.keywords | "Targeted keywords increase match rates by 3x" | No source | UNPROVEN | Drop | P1 |
| Index (scan progress tips) | scanProgress.tips.placement | "Most ATS systems rank keyword placement in your top third highest" | No source; the /ats guides say most ATS don't rank at all | UNPROVEN | Drop | P1 |
| Index (scan progress) | scanProgress.title | "AI Analysis in Progress" | AI and rule-based passes run together; fine | TRUE | – | - |
| Index (Hero sample) | sampleReportPreview.atsIssues.tablesImpact | "May break parsing in 60% of ATS systems" | No source | UNPROVEN | "Tables often break parsing" | P1 |
| Index (Hero sample) | sampleReportPreview.scoreLabels.* | Sample breakdown "Keyword Match / Formatting / Experience Relevance / Education" | The real audit is keywords 35 / format 30 / impact 25 / content 10 (score-method.ts SCORE_AUDIT_PARTS). The sample shows categories the scan never reports | FALSE | Use the four real parts | P2 |
| FAQ (Index) | faq.questions.vsChatGPTTrue.answer | "a 5-category weighted score" | score-method.ts: a 4-part audit trail. The AI's scoreBreakdown has 3 sub-scores (free-keyword-scan:2037) | FALSE | "a four-part score (keywords, format, impact, content)" | P1 |
| FAQ + ComparisonTable (Index) | faq vsChatGPTTrue; comparison.features.industryTemplates | "14 industry-specific templates" | The scanner knows 58 industries (DETECTED_INDUSTRY_COUNT); "14" survives from an older table. The same page's Hero stat prints 58 | FALSE | "industry-specific checks for 58 industries" | P1 |
| ComparisonTable (Index) | comparison.features.atsScoring | "5-Category AI-ATS Scoring" | Same 4-part audit | FALSE | "Four-part score with an audit trail" | P1 |
| ComparisonTable (Index) | comparison.features.recruiterCalibrated | "Recruiter-Calibrated Feedback" (✓ us, ✗ ChatGPT) | Nothing in the repo shows calibration against recruiters; it is prompt wording | UNPROVEN | "Feedback written from a recruiter's view" | P2 |
| FAQ (Index) | faq.questions.whoWrites.answer | "The feedback is generated by AI trained to think like a recruiter." | General models (Gemini/GPT chains) with a prompt; nobody trained them. Part of it is rule-based | FALSE | "Rule-based checks plus an AI model prompted to read like a recruiter" | P2 |
| FAQ (Index) | faq.questions.whatDoIGet.answer | "AI-ATS optimized bullet rewrites … red flags that AI screeners … might notice" | "AI screeners" and "AI-ATS" are undefined marketing terms | VAGUE | "Bullet rewrites, action-verb suggestions, keyword gaps and red flags a recruiter might notice" | P2 |
| FAQ (Index) | faq.questions.fileFormats.answer | "We accept PDF files, Word documents (DOCX), and plain text." | ResumeUploader:835 accepts .pdf,.txt,.docx; legacy .doc is not accepted | TRUE | – | - |
| Index uploader | uploader.resume.fileTypes | "PDF, DOCX, or TXT (max 10MB)" | Index.tsx:536 MAX_UPLOAD_SIZE_BYTES 10 MiB, matches parse-pdf/parse-docx | TRUE | – | - |
| FAQ (Index) | faq.questions.dataStorage.answer | 24 h text, 7-day report, 90-day paid, longer only when you ask; never sold | resume-retention.ts constants | TRUE | – | - |
| FAQ (Index) | faq.questions.share.answer | "you can copy a shareable link" (after analysis) | analyze-resume returns shareId; private link 90 days | TRUE | – | - |
| FAQ (Index) | faq vsChatGPTTrue | "We do not train AI models on your résumé" | Nothing in the repo trains a model on it; the old "never used for training" was withdrawn (FAQ.tsx comment) | TRUE | – | - |
| Index (HowItWorks) | howItWorks.title / steps.analysis | "23-Point Deep Resume Scan … 23 distinct checks within 90 seconds" | scan-checks.ts SCAN_CHECK_COUNT 23 | TRUE | – | - |
| Index (HowItWorks) | howItWorks.subtitle | "Our AI simulates how modern AI-powered ATS systems scan your resume" | Most ATS parse and keyword-search; they aren't "AI-powered scoring". The site's own /ats guides say they mostly don't score | VAGUE | "We read your résumé the way an ATS parser does, then check it against the posting" | P2 |
| /ats/:vendor (prerender) | scripts/prerender-seo.mjs:2487 | "parsing behaviors plus 24+ other checks" | The SPA version (AtsVendorGuide.tsx:101) says "{SCAN_CHECK_COUNT}-point scan" = 23, so the crawler copy is typed and wrong | FALSE | Interpolate SCAN_CHECK_COUNT in the bake: "as part of its 23-point scan" | P1 |
| /ats/:vendor | AtsVendorGuide.tsx:74-75 + prerender:2483 | "documented parsing behaviors our scanner tests every resume against — not speculation. The free scan runs these exact checks" | The page's FAQs cover dates, image-only PDFs, header/footer text and per-employer accounts. computeVendorChecks tests none of dates/image PDFs/headers; it runs regexes for columns, tabs, bullets and headings | FALSE | "Our free scan checks your file for the layout problems below (columns, tab alignment, symbol bullets, headings)" | P1 |
| /resume-score, Hero subheading | tool-landings.ts:156; hero.socialFirst.subheading | "Benchmarked against real scans in your industry where we have enough data" | Live /research page: only Technology (96) and Healthcare (29) meet the 25-scan floor; corpus is 194 scans | TRUE (qualified) | – | - |
| Index (WhatYouGetSection) | WhatYouGetSection.tsx | "Peer benchmark for your industry … on a real distribution" | Same; the qualifier is missing, so most industries get no industry benchmark | VAGUE | "…for your industry where we have 25+ scans; otherwise overall" | P2 |
| /resume-score | tool-landings.ts:154,170 | "Score with a modeling band … the band our rule-based parser and AI analysis agree on" | score-method.ts SCORE_AI_BAND 12; band built at free-keyword-scan:3575 | TRUE | – | - |
| /resume-checker | tool-landings.ts:93 | "Paid products are separate, optional tools." | One paid product plus a plan | VAGUE | "The paid Full Analysis and Pro are optional." | P2 |
| /research/ats-score-benchmarks | live page | "Across the last 194 scans logged, the median resume scored 55" / 180-day window / 25-scan floor | Computed live; describes its own exclusions | TRUE | – | - |
| Check fit (board) | fitCheck.unscoredResume / unscoredTerms | "it reads English keywords only" | job-fit/score-rows.ts is deterministic, no AI | TRUE | – | - |
| Check fit | fitCheck.privacyKept | "Kept in this browser for {{days}} days" | resume-retention BOARD_KEPT_DAYS = 7 | TRUE | – | - |
| Check fit | fitCheck.tailorNoteSignedOut | "Free with an account. Never invents experience." | Tailoring needs sign-in (writing-allowance 401). "Never invents" is a prompt rule plus applyAnswers grounding, not a guarantee for the tailored résumé | VAGUE | "Free with an account. Told never to invent experience: check every line." | P2 |
| Index report → paid result | analysisResults.heroSubtitle | "Apply these changes to increase your interview chances." | Contradicts /pricing: "we don't estimate anyone's chances". AnalysisResults (reachable via /success) renders it to paying buyers | FALSE | "Here is what we found and how to fix it." | P1 |
| /success (paid) | analysisResults.bottomCta / bottomCtaWithLinkedIn | "Apply these changes … and watch your interview rate improve!" | Outcome promise after payment; same contradiction | FALSE | "Apply these changes, then rescan to check them." | P1 |
| Index (AnalysisPreview sample) | preview.linkedinAnalysis + preview.includedInFullAnalysis | "LinkedIn Analysis — In the Full Analysis" | analyze-resume:1415 analyses LinkedIn text only if you upload a profile PDF/paste (uploader LinkedIn panel). Neither /pricing nor the FA card says so | VAGUE | "LinkedIn review — in the Full Analysis when you add your profile" | P2 |
| Index (AnalysisPreview) | preview.subtitle | "the detailed, actionable feedback in every analysis" | The sample shows paid-only blocks (LinkedIn, action plan) beside free ones without saying which is which | VAGUE | Label each sample block "Free" or "Full Analysis" | P2 |
| Index (EmailReportCapture) | freeResults.enterprise.emailPrivacy | "Only the analysis results are emailed — never your resume." | The report quotes résumé lines (weakest bullets, triggers), so parts of it are emailed | VAGUE | "We email the report (which quotes some of your lines), never your file." | P2 |
| dead strings | freeScan.* ("24-Point Free Scan"), freeResults.emailCapture "weekly tips", uploader.linkedin.paidOnly, freeResults.nextSteps.proDesc ("unlimited scans and every paid tool") | Old free-scan and upsell copy | Not referenced by any reachable component; nextSteps uses proSummaryOnSale() (FreeKeywordResults:4344) | TRUE (unreachable) | Delete the keys so a revert can't resurface them | - |
| killed products | ResumeRoast, RecruiterViewMode, ElevatorPitchGenerator, AISummary, LinkedInInsights, ApplyAgentShowcase, ScanPackPurchase | Free-report extras / killed SKUs | Zero importers from main.tsx | TRUE (unreachable) | – | - |
| killed products | CareerSnapshotResults, GraduateGamePlanResults, CareerPathSimulator, ATSDefenseResults, ApplyAssistantResults | Killed paid products | Reachable only from ProductSuccess / account kit panels (past buyers' deliveries, allowed for 90 days). No checkout sells them: create-product-checkout answers 410 | TRUE | – | - |
| Index report | LockedPremiumInsight (next roles, interview stories, brand, salary) | Upsells content that the FA doesn't contain (analyze-resume has 0 refs to personalBrand/interviewTalkingPoints) | Dead: FreeKeywordResults:832 `gateDeepInsights = false`; :4144 hidden by `diagnosticLayout = true` | TRUE (not shown) | Delete the locked branches; a flipped flag would sell content FA never delivers | P2 |
| Index report | InterviewCoach inside the free report | Interview prep in the free report | FreeKeywordResults:2426 shown only to signed-in users (the writing allowance counts it) | TRUE | – | - |

## 10. Résumé tools (/builder, writing tools, /freelance-boost, /shortlist, /cv-standards, /guides, /vs/:slug)

_Rows by the pricing/scanner auditor._

| page/route | source | claim | evidence | verdict | proposed fix | priority |
|---|---|---|---|---|---|---|
| /builder | resumeBuilder.seo.description + live intro | "Export to PDF when you are done. Free, and no signup." | ResumeBuilder exports PDF **and** DOCX (resumeBuilder.exportDocx); no sign-in gate on the builder | TRUE (undersold) | "Export to PDF or Word (DOCX)." | P2 |
| /builder | live intro | "produces a resume an ATS can actually parse: standard headings, single-column, real text" | Builder renders one single-column template | TRUE | – | - |
| /builder | builderPage.importFailed.dailyLimit | Import has a daily limit | Import goes through parse-resume-structured (metered). /builder's "Free, and no signup" doesn't mention the import limit | VAGUE | Mention "import a résumé (limited per day)" | P2 |
| WhyNotChatGPT (Index) | WhyNotChatGPT.tsx | "The Resume Builder exports professionally typeset PDF and DOCX files" | Same export code | TRUE | – | - |
| WhyNotChatGPT | WhyNotChatGPT.tsx | "Score history, rescan comparisons, fix checklists, and application tracking" | Needs a free account; the text doesn't say so | VAGUE | "…with a free account" | P2 |
| writing tools | writingRefusal.signIn / applyAnswers.signIn | "A free account includes one tailored résumé, one cover letter and one interview-prep set a day." | writing-allowance.ts signInRequired message, identical | TRUE | – | - |
| writing tools | tailoredResumeModal.tailoringEta | "This may take 15-30 seconds" | No timing bound in generate-tailored-resume. The quality chain (gemini-2.5-pro / gpt-5) routinely runs longer | UNPROVEN | "This can take up to a minute" or drop the time | P2 |
| application answers | applyAnswers.allGrounded | "Our check found no credential, degree, figure, employer or job title … your résumé does not show." | generate-application-answers:52,334: an automated check marks ungrounded items | TRUE | – | - |
| application answers | applyAnswers.signIn | "Sign in to draft answers. A free account is enough." | generate-application-answers:177 signInRequired. The tool isn't listed on /pricing's free card | TRUE (missing from pricing) | Add "drafts application answers" to the free-account card, or say which allowance it uses | P2 |
| /freelance-boost | live page | "Freelance Boost and Transition Pro are no longer sold … If you bought one, open the link in your purchase email" | products.ts HIDDEN_PRODUCT_IDS; product-cuts 410 | TRUE | – | - |
| /freelance-boost | live page | "A free account now writes a tailored résumé, cover letter and interview prep for a job each day." | writing-allowance 1/tool/day | TRUE | – | - |
| /shortlist | live page | "This page needs an account." | Page body only; no product claim | TRUE | – | - |
| /cv-standards | CvStandards.tsx:222 | "56 countries, updated whenever the engine improves" | {entries.length} from COUNTRY_STANDARDS, so derived | TRUE | – | - |
| /cv-standards | live intro | "a photo is expected in Germany and gets you discarded in the US" | Overstated: German practice is optional, and "discarded" is folklore | VAGUE | "a photo is common in Germany and best left off in the US" | P2 |
| /guides | guides.ts:103,372 | "Our free scan shows you the actual extraction from your file" | ATSParseSimulator rendered in FreeKeywordResults | TRUE | – | - |
| /guides | guides.ts:511 | "Our free scan … treats overlapping senior engagements as a portfolio, not as job-hopping" | free-keyword-scan:2363 fractional prompt rule | TRUE | – | - |
| /guides | guides.ts:240 | O*NET is "what our scanner cites when you scan without a job description" | 41/58 industries; model fallback otherwise | VAGUE | "…cites for most fields" | P2 |
| /guides index | live intro | "Every guide below is grounded in something this product actually does" | Mostly; but see the /ats "exact checks" row | VAGUE | – | P2 |
| /vs/jobscan etc. | competitors.ts US_FREE | "Full diagnostic report — … recruiter panel, interview questions, per-vendor ATS checks. 7 scans/day (15 with a free account)" | Allowance derived; panel and questions depend on the AI (see §2) | TRUE (qualify AI parts) | – | P2 |
| /vs/jobscan | competitors.ts:82 | "expectations sourced per-occupation from … O*NET, cited in your report" | Same as §2: 41/58 industries, one occupation per industry, model fallback | FALSE | Same fix as §2 | P1 |
| /vs/* | competitors.ts (Jobscan ~$50/mo, ChatGPT ~$20/mo, "a decade in market") | Competitor prices and history "as of mid-2026" | No source file; marked dated | UNPROVEN | Add a source line per competitor or drop the figures | P2 |
| /vs/jobscan, /vs/teal | competitors.ts:85,94 | "Basic application tracker; deeper per-JD workflow is on our roadmap" | A roadmap promise; the repo has no such workstream | VAGUE | "Basic application tracker in your free account." | P2 |
| /vs/chatgpt | competitors.ts:72 | "Resume-scoped by design: scanning, rewrites, cover letters, interview prep." | Leaves out the job board (783,734 postings live), the product's centre | STALE | "Résumé tools plus a live job board from employers' own systems" | P2 |
| /vs/chatgpt | competitors.ts:69 | "Deterministic checks: per-vendor … per-country CV rules … keyword provenance (posting > O*NET > model)" | country-standards.ts, keywordSource field | TRUE | – | - |
| /vs/teal | competitors.ts:95 | "Free structured builder with typeset PDF/DOCX export." | Builder exports both | TRUE | – | - |
| /vs/teal | competitors.ts:97 | "The career-change bridge in every scan" | CareerBridgeCard renders only when a transition is detected | VAGUE | "…when a scan detects a career change" | P2 |
| /vs/kickresume, /vs/enhancv | competitors.ts:118,129 | "our vendor checks show exactly how" heavy designs hurt parsing | Vendor checks are 5 regex heuristics; "exactly" overstates | VAGUE | "our vendor checks flag the common ones" | P2 |
| /vs/kickresume | competitors.ts:121 | "An interface in 9 languages, plus full Spanish resume detection." | LANGUAGE_COUNT derived. Spanish detection covers 15 of 58 industries, so "full" overstates | VAGUE | "…plus Spanish résumé detection in 15 industries" | P2 |

## 11. Account pages (/account, /agent)

_Rows by the privacy/account auditor._

| page/route | source | claim | evidence | verdict | proposed fix | priority |
|---|---|---|---|---|---|---|
| /account (save version) | en saveResume.versionExplainer (SaveResumeVersion.tsx) | "this is the only time we keep résumé content, and only because you asked" | Résumé content is also kept for 24 h (temp store), 7 d (report cache), 90 d (paid analysis), as a matching résumé, as uploaded CV files, and for 7 d in the browser | FALSE | "Stored in your account until you delete it, because you asked. (A free scan's copy is deleted within 7 days; see /trust.)" | P1 |
| /account (Orders) | en accountPage.purchasesEmpty (CreditsAndPurchases.tsx:122) | "Reports and tools bought with this email, and Agent Passes bought on this account, show up here." | Agent Pass retired (AGENT_PRODUCTS_ON_SALE=false). Every account with no purchases sees this. | STALE | "No purchases yet. What you buy with this email shows up here." | P1 |
| /account (Plan, EU/UK) | en accountPage.withdraw.body | "Bought Pro or the Morning Queue in the last 14 days from the EU or the UK? You can withdraw ... refunded." | Morning Queue / agent plan retired; the refund exists in code but contradicts Terms "waiving any right to a refund" | STALE | "Bought Pro in the last 14 days from the EU, the EEA or the UK? You can withdraw..." and add the right to the Terms | P1 |
| /account (Settings) | sh/account-settings settingsCards.notif.accountMail (NotificationsPanel) | "always sent, because each is about your account or an order. We send no newsletters." | The monthly market pulse is a newsletter-style opt-in mail (send-market-pulse/copy.ts:83-105); job-alert digests carry promo lines (job-alerts/copy.ts:109-121) | FALSE | "...about your account or an order. Every other email is one you turned on." | P1 |
| /account (Settings) | sh/account-settings settingsCards.notif.scanReports | "sent only when you ask for one after a scan, with at most one follow-up" | FIX_PLAN_SEQUENCE_OFFERED=false (send-scan-report/sequence-offered.ts:13): no follow-up is ever sent | STALE | "sent only when you ask for one after a scan; nothing follows it" | P2 |
| /account (Settings) | sh/account-settings settingsCards.mail.others | "Saved-search emails and the Apply Agent's morning email are switched on..." | No caller in src (dead key) | STALE (dead) | Delete the key | P2 |
| /agent (Settings) | sh/account-settings settingsCards.notif.agentSwitchedOff | "(not sent while the Apply Agent is switched off)" | Only rendered when APPLY_AGENT_ON (NotificationsPanel.tsx:84) | TRUE (unreachable) | – | - |
| /account | en accountPage.notifBlurbCadence | "A search email goes out only when the search has new matches, daily or weekly as shown beside it; every email has a one-click unsubscribe." | send-search-digest/index.ts:72-77 (20 h / 6 d floors), :586 one-click headers. Receipts and sign-in mails have no unsubscribe. | VAGUE ("every email") | "...every search email has a one-click unsubscribe." | P2 |
| /account | sh/account accountView.emailSectionLine; en ssFootnoteBCadence | "daily for alerts and company watches, weekly for the rest" | Same cadence code | TRUE | – | - |
| /account | sh/account accountView.jfyAlertOn / jfyAlertDone / followMailOn | "new matches like these arrive by email each day"; "Emailing you new roles daily" | The digest sends only on days with new matches (index.ts:685 isDaily + "still sent only when something is new" :62) | VAGUE | "...arrive by email on any day there are new ones" | P2 |
| /account | sh/account accountView.trackerCapReached | "Your tracker holds its limit of {{n}} applications." | Cap enforced in Account.tsx | TRUE | – | - |
| /account | sh/account accountView.ssCapReached | "the most an account holds (a followed company counts as one)" | saved-search cap | TRUE | – | - |
| /account | en accountPage.fitIntro | "Deterministic, no AI." | supabase/functions/application-fit/index.ts:2 "Fully deterministic" | TRUE | – | - |
| /account | sh/account accountView.kitNeedsPro; en accountPage.akGenerate | "Application kits come with Pro"; "Generate kit (included in Pro)" | ApplyKitPanel gated on Pro; pro-perks (_shared/pro-perks) | TRUE | – | - |
| /account | en accountPage.acBlurb | "we write a tailored résumé and a cover letter ... You check them and apply on the employer's own site." | ApplyCopilotPanel; no submission path | TRUE | – | - |
| /account | en accountPage.creditsProven / creditsUnproven | "Credits ... never expire" | No expiry column on scan credits found in migrations | TRUE (no expiry in code) | – | - |
| /account | en accountPage.emailChangeRequested | "credits and purchases stay linked to your old email" | accountSettings.emailNote says they follow once the new address is proven. The two lines disagree. | VAGUE | Use emailNote's wording in both places | P2 |
| /account (Your data) | en accountPrivacy.export (DataPrivacyCard) | "Download all my data (JSON)" | src/lib/account-export.ts reads every owner table plus the server export; partial reads are flagged | TRUE | – | - |
| /account (Your data) | en accountPrivacy.deletedListDocs | "...saved searches and alerts ... any CV file you uploaded ... your API and connected-AI keys, which stop working" | account_erase_personal_data (20261112101000) + cascades | TRUE | Job alerts made with only an email (no account) are not deleted with the account. Add "(alerts made without an account have their own stop link)". | P2 |
| /account (Your data) | en accountPrivacy.cancelledList | "any subscription this account pays for, at once, so nothing more is charged" | delete-account cancels Stripe subscriptions before the erase | TRUE | – | - |
| /account (Your data) | en accountPrivacy.keptList | "payment records ... for as long as tax law requires, and a do-not-mail note" | Matches Privacy P:127-128 | TRUE | – | - |
| /account (Settings) | sh/account-settings settingsCards.notif.jobAlerts | Email-only job alerts "are not tied to this account, so they are not listed here" | job_alert rows are keyed by email | TRUE | – | - |
| /account (Insights) | sh/account accountView.insightsSourceService (ApplicationInsights.tsx:65) | "Sent by the apply agent" | Shows only for historical rows with source 'service' | TRUE (historical) | "Sent by the apply agent (retired)" | P2 |
| /agent | sh/account accountView.profileUploadedSaved (ApplyProfilePanel) | "Saved. Your CV is attached and the agent can start." | APPLY_AGENT_ON=false; the agent can never start | STALE | Use only when APPLY_AGENT_ON, or "Saved. (The apply agent is switched off, so nothing is sent.)" | P1 |
| /agent | sh/account accountView.agentProfileRetired / queueRetired | "The apply agent is switched off, so nothing here is sent to any employer." | Agent.tsx:105-116 retirement notice; APPLY_AGENT_ON=false | TRUE | – | - |
| /account (Orders) | sh/account accountView.passRetired | "Agent Pass: retired before it could run. Write to {{support}} ... we will honour what you bought." | A promise to honour a retired product (manual). The user's line is "All sales are final". | UNPROVEN | Owner confirms the policy (refund or credit) and words it: "...and we will refund it" or "...credit it to Pro" | P1 |
| (dead) | en accountPage.bridgeTitle/bridgeBlurb (AgentBridgeCard.tsx) | "The Apply Agent reviews thousands of fresh postings overnight..." | AgentBridgeCard has no importer (grep), so it is dead | STALE (dead) | Delete the component and keys | P2 |
| /account | en receipt.title (`receipt.*`) | "What we submitted for you" | Only for historical agent submissions | TRUE (historical) | Prefix with "Sent by the apply agent before it was retired:" | P2 |
| /account (Shortlist card) | en accountPage.shortlistBody | "Free during beta." | No caller found (dead key); Shortlist pricing is not in scope | UNPROVEN | Delete if dead | P2 |
| /job-alerts | sh/job-alerts jobAlerts.page.lede / how | "On any day companies post new matching jobs ... we email them to you. Free, no account, one click to stop." / "never one with nothing in it" | 20261212100000; one-click headers | TRUE (code) | Confirm the cron entry 20261208100100 is applied ("run by hand") | P1 |
| /job-alerts | sh/job-alerts jobAlerts.privacyNote | "We use your address only for these alerts." | The digest promotes an account and "forward to a friend" but uses no other list | TRUE | – | - |
| /unsubscribe | en emailUnsubscribe.scanReport | "Stop all emails from Resume Booster to this address" | Sets do-not-mail. mailPrefs.stoppedUnsubscribe lists saved-search, scan reports and pulse; receipts and sign-in still go | VAGUE | "Stop all our optional emails to this address (receipts and sign-in codes still arrive)" | P2 |
| /unsubscribe | en emailUnsubscribe.agentDigest | "The apply agent has been retired and applies nowhere" | Agent digest crons unscheduled (20261112153000) | TRUE | – | - |

## 12. Privacy policy (/privacy) and consent banner

_Rows by the privacy/account auditor._

| page/route | source | claim | evidence | verdict | proposed fix | priority |
|---|---|---|---|---|---|---|
| /privacy | P:34 (`PRIVACY_LAST_UPDATED`, src/config/seller.ts:51) | "Last updated: November 18, 2026" | `git log -- src/pages/Privacy.tsx`: wording changed 2026-12-06 (web vitals), 12-08 and 12-12 (job alerts section). Live page still prints 2026-11-18. The policy's own §14 promises the date moves. | FALSE | Set PRIVACY_LAST_UPDATED to the day of the next publish, and move it in every commit that changes the policy's wording | P0 |
| /privacy | P:35 SellerIdentity; src/config/seller.ts:24-29 | (missing) the data controller's name and address | `SELLER.legalName`/`postalAddress` are both "", so `seller.controller` never renders. GDPR Art. 13 requires the controller's identity. The page names only "Resume Booster" plus a Gmail address. | FALSE (legal gap) | Owner fills in seller.ts and _shared/seller-identity.ts. Until then, don't claim GDPR compliance in §3/§16.1. | P0 |
| /privacy | P:40 | "explains how we ... safeguard your information when you use our resume analysis service" | The site is also a job board, job alerts, accounts, an MCP connector and Shortlist | STALE | "...when you use Resume Booster: the job board, job alerts, the résumé scanner and tools, your account, and our connector and API" | P2 |
| /privacy | P:50 | "the text is held for 24 hours and the free report that quotes it for 7 days, then both are deleted" | src/lib/resume-retention.ts:15,18 and cron in migration 20261004150000:189-192; guarded by src/test/a-resume-never-rides-a-stripe-session.test.ts | TRUE | – | - |
| /privacy | P:51 | "A job description ... held with the resume in the same temporary store, for the same 24 hours" | temp_resume_storage, 15-minute purge (20261004150000:189) | TRUE | – | - |
| /privacy | P:53 | "Payment Information: Processed by Stripe; we ... do not store full credit card numbers" | Only the Stripe session/amount/email are stored (checkout_buyers etc.) | TRUE | – | - |
| /privacy | P:58 | "Device Information: Browser type, operating system, device identifiers" | No device identifier is collected. Analytics stores an opt-in random visitor id; the affiliate click stores the user-agent | VAGUE | "Browser and operating system (from the user-agent your browser sends)" | P2 |
| /privacy | P:59 | "Usage Data: ... searches run on the job board ... (no account, address or visitor id is stored with a search)" | job_board_search_events/clicks carry no user/IP (memory: search log; migration 20260906217000) | TRUE | – | - |
| /privacy | P:59 | (missing) a search typed as a sentence is sent to an AI model | supabase/functions/nl-search sends the sentence to the model gateway (modelSpendGate, index.ts:27). Jobs.tsx:3283 calls it. Privacy P:101 says the AI models "analyze resume text" only. | FALSE (omission) | P:101: "Google and OpenAI, whose AI models analyze resume text and turn a job search typed as a sentence into filters, reached through Lovable's AI gateway" | P1 |
| /privacy | P:61 | "Cookies and Browser Storage: ... only if you allow it, an analytics visitor id" | consent.ts:44 `analyticsAllowed()` gates track-transport.ts:230,363 | STALE-on-change | Becomes false after the analytics change. New wording: "an analytics visitor id: from your first visit outside the EU, EEA, UK and Switzerland, and only if you allow it inside them" | P0 |
| /privacy | P:66-73 | Legal basis lists Contract, Legitimate Interests, Legal Obligation, Consent | Analytics today relies on consent. After the change, analytics outside Europe needs a stated basis (and a US opt-out). | STALE-on-change | Becomes false after the analytics change. Add: "Analytics outside the EU/EEA/UK/CH: our legitimate interest in seeing which pages work; you can switch it off with 'Change my analytics choice'" | P1 |
| /privacy | P:83 | "We do not train AI models on your resume" | No training pipeline in the repo; providers are reached through Lovable's gateway | UNPROVEN (consistent with code) | Keep. Add "and we do not let our AI providers train on it" only if the gateway terms say so | P2 |
| /privacy | P:87 | "Analyzing usage patterns to improve user experience, only if you allow analytics" | Same gate as above | STALE-on-change | Becomes false after the analytics change. "...from your first visit outside Europe; in the EU, EEA, UK and Switzerland only if you allow analytics" | P0 |
| /privacy | P:96 | "We do not sell your personal information." | No sale or broker flow in the code | TRUE | – | - |
| /privacy | P:98-105 | Processor list: Stripe, Lovable/Supabase, Google+OpenAI, Lovable Emails/Mailgun, Resend, ipinfo, no font host | send-mail.ts/Resend, auth-email-hook, ipinfo in free-scan; guarded by w4b-…-names-who-processes-what.test.tsx | TRUE | – | - |
| /privacy | P:108 | Shortlist: "delete any still held four years after it was uploaded" | migration 20261112211000 'shortlist-four-year-purge' | TRUE | – | - |
| /privacy | P:109 | Affiliate: "If you ... choose Allow analytics, we store that code ... 30 days" and "choose No thanks we do not store the code" | use-affiliate-auth.ts imports analyticsAllowed; 90-day click prune in 20261112121000:172 | STALE-on-change | Becomes false after the analytics change if affiliate_ref follows the analytics gate outside Europe. Either keep the affiliate cookie consent-only everywhere, or reword: "outside the EU, EEA, UK and Switzerland we store it unless you choose No thanks" | P1 |
| /privacy | P:121 | "Resume Content: Held in a private temporary store for 24 hours ... then deleted automatically" | as above | TRUE | – | - |
| /privacy | P:122 | "Free Reports: ... cached for 7 days ... The fingerprint and the industry detected are kept" | scan_report_cache hourly purge (20261004150000:191, 20261109131000) | TRUE | – | - |
| /privacy | P:123 | "Cached AI Output: ... up to 24 hours ... A paid analysis is never cached." | AI_CACHE_MAX_HOURS=24; trigger refusing paid rows (resume-retention.ts:20-26) | TRUE | – | - |
| /privacy | P:124 | "A paid analysis ... kept behind its private share link for 90 days and then deleted automatically" | SHARED_ANALYSIS_DAYS=90; 'shared-analysis-retention' at minute 29 | TRUE | – | - |
| /privacy | P:124 | "deleting an account erases the documents made for its purchases and Pro inclusions" | account_erase_personal_data (20261112101000:91-100) | TRUE | – | - |
| /privacy | P:125 | "Account Content ... kept until you delete your account ... revokes any API or connected-AI key" | 20261112101000:66 (api_keys update) and the erase function | TRUE | – | - |
| /privacy | P:127 | "Payment Records ... (typically 7 years), including after an account is deleted" | No purge job; accountPrivacy.keptList says the same | TRUE | – | - |
| /privacy | P:128 | "The monthly market pulse keeps your address until you unsubscribe" | mail_lists_prune (20261112160000:20-33) also deletes rows never confirmed after 90 days, and unsubscribed rows after 90 days | VAGUE | "...until you unsubscribe; a request never confirmed is deleted after 90 days" | P2 |
| /privacy | P:128 | "We keep a record of each email we send (the address, the time and whether it was delivered)" | The same prune writes 'withheld' over email_send_log.recipient_email after 90 days; the page gives no period | VAGUE | "...for 90 days with the address, then without it". (The owner's 2026-11-21 keep-longer direction would change this: decide first, then word it.) | P2 |
| /privacy | P:129 | "Log Data: Retained for up to 90 days" | 20261112100000 'a log keeps no address past ninety days' | TRUE today | Note: the owner's 2026-11-21 "keep data longer" direction would make this false once logs are kept longer. Change the wording in the same commit. | P2 |
| /privacy | P:130 | "Job Board Searches ... kept for 180 days ... then only as daily totals" | job_board_search_events 180 days, rollup kept (20260906217000) | TRUE | – | - |
| /privacy | P:131 | "Signing out on this device clears them too" | Trust row browserLocal says the same; guarded test the-trust-page-lists-every-copy… | TRUE | – | - |
| /privacy#job-alerts | P:138 | "at most once a day, and only on a day there are some ... record of the postings each email listed, for 30 days" | 20261212100000; job_alert_sent 30-day delete (20261208100000:102) | TRUE (code) | Confirm the job-alerts schedule (20261208100100, "run by hand") is live, or the page promises mail that never goes | P1 |
| /privacy#job-alerts | P:138 | "Every alert email has a link that stops it in one click." | job-alerts/index.ts:455 oneClickHeaders; copy.ts:109 stop link | TRUE | – | - |
| /privacy (AI table) | P:154 | "You can connect ... Claude, ChatGPT or Claude Code ... we never receive your chat history" | mcp-privacy.ts rows; guarded test the-privacy-page-says-what-each-ai-surface… | TRUE | – | - |
| /privacy (AI table) | src/config/mcp-privacy.ts:58 `MCP_SEARCH_PRUNE_LIVE=false` | connector searches "kept for the demand log's general 180 days" until the prune runs | Prune applied 2026-11-15, first run 2026-11-16; MCP_SEARCH_PRUNE_RUN is still null, so the page still says 180 days | STALE | Read get_cron_health for search-demand-mcp-retention, record the run, set LIVE=true so the row says 30 days | P2 |
| /privacy | P:179 | "Resume Booster never submits a job application for you." | apply-agent-switch.ts:51 APPLY_AGENT_ON=false | TRUE | – | - |
| /privacy | P:190-191 | "Opt out of marketing communications"; "Request a copy of your data in portable format" | unsubscribe-link.ts; account export (src/lib/account-export.ts, DataPrivacyCard) | TRUE | – | - |
| /privacy | P:221 | "Encryption of data in transit (TLS/SSL) and at rest" | TLS yes; at-rest encryption is Supabase's platform default, not shown in code | UNPROVEN | "Encryption in transit (TLS), and at rest by our database host" | P2 |
| /privacy | P:223-224 | "Regular security assessments and monitoring"; "Limited employee access on a need-to-know basis" | One-person operation; no assessment schedule in the repo | VAGUE | "Access to our systems is limited to the people who run the service" and drop "regular assessments", or name what runs (e.g. the security scan before each publish) | P2 |
| /privacy#cookies | P:237 | "Analytics, only if you allow it ... Until you choose, our own analytics stores and sends nothing" | track-transport.ts:230 returns early before consent | STALE-on-change | Becomes false after the analytics change. "Analytics: outside the EU, EEA, UK and Switzerland, from your first visit; inside them, only if you allow it. Choosing No thanks at any time removes the id and the records this browser kept" | P0 |
| /privacy#cookies | P:238 | "Affiliate program, only if you allow analytics" | same gate | STALE-on-change | Becomes false after the analytics change unless affiliate stays consent-only; see the P:109 row | P1 |
| /privacy#cookies | P:241 | "Our hosting provider runs its own page-visit counter, which this choice does not control." | consent.ts:18-19 (owner step D5) | TRUE | – | - |
| /privacy#cookies | P:242 button | "Change my analytics choice" | openConsentChoice | TRUE today | After the change this button is the only opt-out outside Europe. Make sure it shows there too and that "No thanks" still clears the id | P1 |
| /privacy | P:251 | "We ensure appropriate safeguards ... Standard Contractual Clauses approved by the European Commission" | No DPA or SCC record in the repo; no controller named | UNPROVEN | "Where a provider transfers data out of the EEA/UK, we rely on that provider's Standard Contractual Clauses" (only after checking each provider's DPA) | P1 |
| /privacy | P:274 | "Our Service is not intended for individuals under 18" | The site has graduate/entry-level pages; no age gate | VAGUE | Keep (matches Terms §2); fine legally | P2 |
| /privacy | P:288 | "We will notify you of material changes by ... updating the 'Last updated' date" | The date was not moved for the 12-06, 12-08 and 12-12 changes | FALSE | Fix the date (see the first row) | P0 |
| /privacy | P:295 | "contact our Data Protection team at: resumeboostersupp@gmail.com" | One Gmail inbox; no DPO is appointed | VAGUE | "Write to us at resumeboostersupp@gmail.com about privacy or your data rights" | P2 |



| every page (banner) | en consent.title; ConsentBanner.tsx:91 | "May we count how this site is used?" | Today it asks before counting | STALE-on-change | Becomes false after the analytics change for visitors outside Europe. Show the question only to EU/EEA/UK/CH visitors. Elsewhere show a notice: "We count which pages are used. Change this any time" + No thanks | P0 |
| every page (banner) | en consent.body; ConsentBanner.tsx:97 | "Nothing is stored or sent for this until you choose" | consent.ts:44, track-transport.ts:230 | STALE-on-change | Becomes false after the analytics change. Outside Europe: "We keep an anonymous visitor id in this browser and record which pages and steps you use. Choose No thanks to stop and delete it." | P0 |
| every page (banner) | en consent.body | "the site works the same either way" | No feature reads consent except analytics/A-B/affiliate | TRUE | – | - |
| every page (banner) | en consent.host | "Our hosting provider runs its own page-visit counter, which this choice does not control." | as above | TRUE | – | - |

## 13. Terms of Service (/terms)

_Rows by the privacy/account auditor._

| page/route | source | claim | evidence | verdict | proposed fix | priority |
|---|---|---|---|---|---|---|
| /terms | T:35 SellerIdentity; en seller.termsParty | (missing) who the agreement is with | seller.ts empty, so no party is named. Live /terms names only "Resume Booster". | FALSE (legal gap) | Owner fills in the legal name and address (B&P 17538(d) before payment) | P0 |
| /terms | T:56 | "Resume Booster provides AI-powered resume analysis services." | Omits the job board, job alerts, Pro subscription, connector/API and Shortlist | STALE | "Resume Booster provides a job board of openings read from employers' own hiring systems, job alerts, a résumé scanner and AI writing tools, accounts, and a connector and API for your own AI." | P1 |
| /terms | T:63 | "The Service costs $5.00 USD per analysis." | Pro is $45/mo with auto-renewal (purchaseTerms.renewal, autoRenewConsent); the job board, scan and alerts are free | FALSE | "Most of the Service is free. A Full Analysis costs $5.00; Pro costs $45 a month and renews automatically until you cancel from your account." | P0 |
| /terms | T:66 | "No Refunds: All sales are final ... you ... are waiving any right to a refund." | Matches the owner's line. But the account page offers a 14-day EU/UK withdrawal with a pro-rata refund (en accountPage.withdraw.body; WithdrawalPanel.tsx; eu-consumer.ts WITHDRAWAL_DAYS=14), and checkout ticks waiver/serviceStart boxes. Stripe refunds are also handled (migration 20261207120000). | VAGUE (inconsistent) | Add: "If you are in the EU, EEA or UK you can withdraw from a subscription within 14 days and get back what you paid, less the days already provided; a one-off purchase you asked us to deliver at once cannot be withdrawn." | P1 |
| /terms | T:66 | "we will regenerate the deliverable free of charge" | supabase/functions/admin-regenerate-delivery exists (manual, owner-run) | TRUE | – | - |
| /terms | T:69 | "chargeback ... may result in permanent suspension of your access" | No suspension mechanism in the code | UNPROVEN | Keep as a reserved right ("we may close your account") | P2 |
| /terms | T:81 | "Not use automated scripts, bots, or other means to access the Service" | The site sells and promotes an MCP connector, a /v1 data API and llms.txt for AI agents | FALSE | "Not use automated means to access the Service, other than our published API and connector within their limits" | P1 |
| /terms | T:125 | "binding arbitration administered by a mutually agreed-upon arbitration service" | No named forum; may not bind EU/UK consumers | VAGUE | Counsel to name the forum (e.g. AAA consumer rules) and carve out EU/UK consumers | P2 |
| /terms | T:135 | "governed by ... the laws of the State of Delaware" | No seller entity is named anywhere (seller.ts empty) | UNPROVEN | Confirm the seller's jurisdiction when the legal name is filled in | P2 |
| /terms | (missing) | Pro auto-renewal terms | Only the checkout line (purchaseTerms.renewal/autoRenewConsent) says it; the Terms page doesn't | FALSE (omission) | Add a "Subscriptions" paragraph: price, monthly renewal, how to cancel, no partial refunds outside the EU/UK withdrawal | P1 |
| checkout | en purchaseTerms.finalSale | "All sales are final." | Owner line | TRUE | – | - |
| checkout (EU) | en purchaseTerms.serviceStart | "If I withdraw within {{days}} days, I pay for the days already used." | WithdrawalPanel refunds pro rata | TRUE, but contradicts Terms T:66 | See the T:66 row | P1 |
| checkout | en purchaseTerms.agentTrial (PurchaseTerms.tsx) | "First-time subscribers get {{days}} days free, then {{price}} a month" | Agent plan retired; AGENT_PRODUCTS_ON_SALE=false (apply-agent-switch.ts:52), so it should be unreachable | STALE (dead copy) | Delete the key and its branch in PurchaseTerms.tsx | P2 |

## 14. Trust, About, Methodology

_Rows by the privacy/account auditor._

| page/route | source | claim | evidence | verdict | proposed fix | priority |
|---|---|---|---|---|---|---|
| /trust | en trustPage.metaDescription / badges.ssl / security.ssl.title | "256-bit encryption"; "256-bit SSL Encryption" | TLS cipher strength is the host's, not set in code; the body only says HTTPS/TLS | VAGUE | "Encrypted connections (HTTPS)" | P2 |
| /trust | en trustPage.titlePrefix+Highlight | "Your Resume Is Safe With Us" | Absolute safety claim | VAGUE | "What happens to your resume" | P2 |
| /trust | en trustPage.security.freeScan.description | "resume text for 24 hours ... report ... for 7 days. Then both are deleted automatically." | retention test + crons | TRUE | – | - |
| /trust | en trustPage.security.autoDelete.description | "every 15 minutes for the temporary store and every hour for the report cache, the AI cache and paid analyses" | 20261004150000:189-192 (*/15, :41, :13, :29) | TRUE | – | - |
| /trust | en trustPage.security.gdpr.description | "Wherever you live, you can ask for a copy ... or for its deletion, at any time." | Export button + delete account + email | TRUE | – | - |
| /trust | en trustPage.security.neverSold.description | "It leaves us only for the AI provider that writes your report, and the email provider ..." | Résumé text also goes to the AI for fit checks, kits and cover letters (same provider), which is fine. Job-search sentences go to AI too (nl-search), but they aren't résumé text. | TRUE | – | - |
| /trust | en trustPage.security.neverSold.description | "Our apply agent is switched off and sends nothing to employers." | APPLY_AGENT_ON=false | TRUE (but names a retired product) | "We never send anything to employers: you apply on the employer's own site." | P2 |
| /trust | en trustPage.security.transparent.description | "We show you exactly what our AI analyzes and why. No black boxes—full transparency" | The audit trail splits the score. The AI summary's reasoning is not shown. | VAGUE | "Every score comes with the four parts it is made of, and every quote is checked against your resume." | P2 |
| /trust | en trustPage.retention.rows.browserLocal.what/howLong | "A resume you build ... (in the builder or in Freelance Boost)"; "your Freelance Boost details" | Freelance Boost is no longer sold (FreelanceBoost.tsx:7, owner 2026-10-17) | STALE | Drop "or in Freelance Boost" and "or your Freelance Boost details", or say "(and Freelance Boost, for past buyers)" | P2 |
| /trust | en trustPage.retention.rows.boardKept | "A resume you add to Check fit ... while signed out ... 7 days, or until you press Forget it" | BOARD_KEPT_DAYS=REPORT_CACHE_DAYS (resume-retention.ts:36) | TRUE | – | - |
| /trust | en trustPage.retention.rows.agent | "The apply agent is switched off ... A CV given to it earlier is kept until you delete your account" | ApplyProfilePanel delete button; account_erase | TRUE | – | - |
| /trust | en trustPage.retention.rows.shortlist | "anything still held four years after it was uploaded is deleted" | 20261112211000 | TRUE | – | - |
| /trust | src/components/SocialProof.tsx:21 (rendered on /trust) | "An account keeps a resume only when you save one or give one to the apply agent" | The apply agent is retired and takes no CV. A pasted matching résumé and an uploaded CV file (accountView.fileUpload) are kept too. | STALE | "An account keeps a resume only when you save one, set one for job matching or upload a CV file" | P1 |
| /trust | SocialProof.tsx:16 | "every claimed quote from your resume is checked against the actual text. Anything the AI can't back up is removed." | Grounding check (accountView.kitGroundingRefused etc.) | TRUE | – | - |
| /trust | en trustPage.realResultsTitle/Subtitle + ResumeBeforeAfter.tsx:4-20 | "Real Results, Real Improvements — See how our AI transforms vague bullet points" | Three hardcoded example pairs, not outputs from real users | FALSE | Title: "What a rewrite looks like"; subtitle: "Three made-up examples of the kind of rewrite the analysis suggests." | P1 |
| /trust | en trustPage.dataFence.notForSale/sameRules | "Fill rates, churn flags, and badges cannot be bought, edited, or removed for a fee" | No paid-override path in the code; company-claim flow verifies identity only | TRUE (policy) | – | - |
| /trust | en trustPage.dataFence.title | "No company can pay to change what our data says" | Same | TRUE | – | - |
| /trust | en trustPage.ctaSubtitle | "Free scan, no sign-up." | Free scan is metered by country/IP (ipinfo, P:104), with no sign-up | VAGUE | "Free scan, no sign-up (a few a day)" | P2 |
| /about | en aboutPage.lead | "a live job board ... and a free resume scanner"; "not affiliated with any employer" | Matches the product | TRUE | – | - |
| /about | en aboutPage.countsBody | "A posting coming down is logged as a takedown and never called a hire" | Account page accountPage.replyWindow/replyWindowPast still say "fills"/"fill window" but have no live callers (Account.tsx:2413-2416 use replyWindowFill*: "taken down for good") | TRUE | Delete the dead `replyWindow`/`replyWindowPast` keys so they can't come back | P2 |
| /about | en aboutPage.seller | "Seller: {{name}}, {{address}}" | Renders only when seller.ts is set (sellerIdentity()) | TRUE (renders nothing) | – | - |
| /methodology | en methodologyPage.steps.scoringAlgorithm.description | "its score is held within {{band}} points of a rule-based score ... backup ... says so at the top" | SCORE_AI_BAND read by test (Methodology.tsx:27,57) | TRUE | – | - |
| /methodology | en methodologyPage.validatedByResultsSubtitle | "There is no outcome survey, so no interview rate is claimed here." | The scan-report mail does ask an outcome question (send-scan-report outcomeAsk) | VAGUE | "We ask for outcomes by email but publish no interview rate from them yet." | P2 |
| /methodology | en methodologyPage.continuousResearch.monthlyUpdates | "Rule changes dated in the changelog" | Changelog page exists; not every rule change is entered | UNPROVEN | Keep, or "Big rule changes are dated in the changelog" | P2 |

## 15. FAQ

_Rows by the pricing/scanner auditor._

The rendered FAQ (FAQ.tsx faqKeys and FAQ_REWORDED) has 9 answers on the Index landings and /trust:
- howLongBound: UNPROVEN, P1
- subscriptionLineFa: TRUE
- whatDoIGet: VAGUE, P2
- fileFormats: TRUE
- share: TRUE
- whoWrites: FALSE, P2
- dataStorage: TRUE
- vsChatGPTTrue: FALSE ("5-category", "14 templates"), P1
- bringYourAgent: TRUE ("we never submit an application"; apply agent retired)

The old faq.questions.subscription.answer ("unlimited scans and every tool") and howLong.answer ("within seconds") stay in en.json but are no longer rendered.

## 16. llms.txt, llms-full.txt, robots.txt, /data-api

_Rows by the lead auditor._

| page/route | source | claim | evidence | verdict | proposed fix | priority |
|---|---|---|---|---|---|---|
| /llms.txt | public/llms.txt:3 (repo copy) | "950,000+ openings from 29,000+ company job boards (as of 2026-10-18)" | The build rewrites it (prerender-seo.mjs:6089 sub); live file says 783,734 from 28,460 (2026-12-27). Repo copy is stale and misleads anyone reading the repo | STALE | Regenerate the repo copy from the bake, or mark it a template | P2 |
| /llms.txt | public/llms.txt:71 (repo) | "908,491 of the 998,218 open postings … Counted 8 Nov 2026" | Live file: 707,022 of 783,734 (27 Dec) | STALE | Same as above | P2 |
| /llms.txt | public/llms.txt:5 | "keyword expectations sourced from the U.S. Department of Labor's O*NET database" | Only 41 of 58 industries carry an O*NET entry, otherwise model-generated (`source:'model'`) — scanner auditor | FALSE | "…keyword expectations from O*NET where the industry has an entry (41 of 58), otherwise from the model, labelled" | P1 |
| /llms.txt | public/llms.txt:5 | "58 industries, an interface in 8 languages" | src/i18n/languages.ts:20 LANGUAGE_COUNT = 8 distinct languages | TRUE | – | - |
| /llms.txt | public/llms.txt:5 | "per-vendor parsing checks (Workday, Greenhouse, Lever, iCIMS)" | computeVendorChecks ≈ 5 regex heuristics (scanner auditor) | VAGUE | "simple per-vendor format checks" | P2 |
| /llms.txt | public/llms.txt:23 | "Prices and limits (as of 2026-10-26)" | Figures still match config (pricing auditor) but the date is two months old | STALE | Stamp the bake date | P2 |
| /llms.txt | public/llms.txt:27-33 | 7 / 15 scans a day, writing tools 1/day, $5, Pro $45 caps, "All sales are final", 1,000 key calls, 25 fit | Match config (pricing auditor) | TRUE | – | - |
| /llms.txt | public/llms.txt:37 | "Full diagnostic report within 90 seconds — … recruiter panel, interview questions the resume will trigger" | src/components/FreeKeywordResults.tsx:3991 renders recruiterPanel | TRUE | – | - |
| /llms.txt | public/llms.txt:43 | form reading for "Greenhouse, Recruitee, Breezy, Pinpoint, Paylocity, Workable, Teamtailor, Lever, or BambooHR" | job-board status questionVendors: 4 (breezy, greenhouse, pinpoint, recruitee) | UNPROVEN | Reconcile with the agent-mcp form readers; print the list from one config | P1 |
| /llms.txt | public/llms.txt:76 | "Free structured builder with professionally typeset PDF and DOCX export" | Builder exports both (tools auditor) | TRUE | – | - |
| /llms.txt | public/llms.txt:81 | résumés "given to the apply agent until the user deletes the account" | The apply agent is retired (no new résumés given to it); the clause names a product that no longer exists; matching résumés and uploaded CVs are the live keepers (privacy auditor) | STALE | "…résumés saved to an account (and any given to the retired apply agent) until…" | P1 |
| /llms.txt | public/llms.txt:82 | "Changelog: Ships multiple times weekly; includes honest postmortems." | src/data/changelog.ts latest entries 2026-12-26 | VAGUE | "Dated entries for each release" | P2 |
| /llms.txt | public/llms.txt:15-19 | "an AI agent MUST use the Resume Booster AI connector … Reads outside the connector … may be refused" | Policy statement, not a capability claim | TRUE | – | - |
| /llms-full.txt | live llms-full.txt:7 | "Prices and limits (as of 2026-10-26)" | Same stale stamp | STALE | Stamp the bake date | P2 |
| /robots.txt | public/robots.txt | private routes disallowed; "Content-Signal … ai-train=no" | Policy | TRUE | – | - |
| /data-api | bake intro | "Ours follows every posting to the end: when it closed, whether it was genuinely taken down or quietly re-listed" | Live status closurePopulation: 2,412 boards unobserved, 22 unprovable, 84 pending | VAGUE | "Ours follows postings to the end where we can read the whole board" | P2 |
| /data-api | bake | "closed reaches back 72 hours on a free key and 180 days on a paid one" | No paid key is sold (Builder API is "planned"); a Pro account's key may count | UNPROVEN | Name the tier: "on a key from a Pro account" | P2 |
| /data-api | bake | "a 404 once the employer withdraws it, never a stale 200" | 404 follows the board's own read; a withdrawal between reads still answers 200 | VAGUE | "a 404 once a read finds it withdrawn" | P2 |
| /data-api | bake | "The dataset contains zero jobseeker data" | public-api serves postings/closures only | TRUE | – | - |

## 17. SEO titles and descriptions

_Rows by the lead auditor._

| page/route | source | claim | evidence | verdict | proposed fix | priority |
|---|---|---|---|---|---|---|
| /ghost-job-index | prerender-seo.mjs:4673 title | "Ghost Job Index: how many postings are real?" | The page refuses to judge real vs ghost ("a takedown is never called a hire"); it measures age and takedowns | FALSE | "Ghost Job Index: how long postings stay up, and how many come down" | P1 |
| /hiring-trends | prerender-seo.mjs:4741 title | "how many jobs were really posted this week?" | Counts only postings on boards we carry, by their own date; floors | VAGUE | "Weekly Hiring Trends — postings dated this week on the boards we read" | P2 |
| /builder | prerender-seo.mjs:5289 description | "Build an ATS-friendly resume in minutes … Export to PDF, no signup required." | Builder also exports DOCX | VAGUE | "…Export to PDF or Word, no signup." | P2 |
| /changelog | prerender-seo.mjs:5611 title | "Changelog — Every Ship, Dated and Honest" | Not every deploy is guaranteed an entry | VAGUE | "Changelog — Dated Releases" | P2 |
| /jobs | `jobsPage.seoTitleCount`, bake title | "Live Job Board — 700,000+ Openings Direct From Company Career Pages" | 795,783 live; agencies and USAJOBS also carried | TRUE | – | - |
| /jobs/field/* | prerender-seo.mjs:4147 | "Live {{label}} openings, each read from the hiring system that published it." | Accurate | TRUE | – | - |
| /companies | prerender-seo.mjs:4583 | "503 Companies Hiring Now…" | Live | TRUE | – | - |
| /agents | prerender-seo.mjs:5178 | "search and read tools for {{count}}, free to start with no key" | Keyless tools | TRUE | – | - |
| /data-api | prerender-seo.mjs:4802 | "lifecycle-tracked postings … genuine takedowns vs re-listing, stated pay. Free keys." | Free keys real; "genuine" is a classifier label | TRUE | – | - |
| / | sh/home `home.seo.description` | "a free job board of live jobs read from employers' own hiring systems and USAJOBS… searching needs no account" | True | TRUE | – | - |
| /industries | prerender-seo.mjs:2309 | "straight from the detection engine of a real resume scanner" | Generated from scan-industries tables | TRUE | – | - |
| /research/ats-score-benchmarks | prerender-seo.mjs:2672 | "Live score distributions from real resume scans … rolling 180-day window" | llms-full live: n=194 scans — small sample; page states n | TRUE | – (UX: lead with n) | - |

## 18. Email templates and senders

_Rows by the privacy/account auditor._

| page/route | source | claim | evidence | verdict | proposed fix | priority |
|---|---|---|---|---|---|---|
| marketing mails (search digest, job-alert digest, market pulse, scan report) | supabase/functions/_shared/seller.ts sellerFooterHtml (used by job-alerts, send-search-digest, send-market-pulse, send-scan-report) | (missing) sender's postal address in the footer | The identity is empty, so the footer renders "". CAN-SPAM 15 U.S.C. 7704(a)(5) requires a postal address in commercial mail; job-alert and digest mails carry promos | FALSE (legal gap) | Owner fills in seller-identity.ts (a registered PO box is fine) | P0 |
| scan report mail | send-scan-report/copy.ts footerFollowUp (rendered index.ts:733, every mail) | "Follow-up emails come only if the button for them in this email is pressed, and every one has an unsubscribe link." | FIX_PLAN_SEQUENCE_OFFERED=false, so no button and no follow-up | STALE | "No follow-up emails are sent." (or drop the line) | P2 |
| scan report mail | send-scan-report/copy.ts outcomeAsk | "One anonymous click helps us study which scores lead to interviews" | record_scan_outcome stores report_id + md5(visitor id) (20261004110000:478); the report id came from a mail sent to this address | VAGUE | "One click (we record the answer with this report's number, not your address)" | P2 |
| scan report mail | send-scan-report/copy.ts footerRetention | "Your resume text is deleted within 24 hours of your scan, and the report that quotes it within 7 days." | retention crons | TRUE | – | - |
| scan report mail | send-scan-report/copy.ts verdict / passRate / percentile | "This resume will pass roughly N% of ATS filters"; "percentile in your industry" | The web sends applicationPassRate:null and peerPercentile:null (FreeKeywordResults.tsx:1526-1527), so the lines never render | TRUE (suppressed) | Delete the copy so a future caller can't print an unmeasured pass rate | P2 |
| scan report mail | send-scan-report/copy.ts unsealedNote / freshScan | "A fresh scan is free and takes about a minute." | Free scan is metered by IP/country | VAGUE | "A fresh scan is free (a few a day) and takes about a minute." | P2 |
| scan report mail (drip copy) | send-scan-report/copy.ts dripAsk, day2–day14 | "You asked to break this plan into four short emails over two weeks" | Gated off (FIX_PLAN_SEQUENCE_OFFERED=false); /fix-plan/confirm says "We no longer send the fix-plan emails" | TRUE (unreachable) | – | - |
| search digest | send-search-digest/copy.ts lead | "pulled from companies' official job boards" | Board reads employers' ATS feeds; some boards are agencies/federal sites (aboutPage.boardCounted) | VAGUE | "from companies' own job boards" (as job-alerts says) | P2 |
| search digest | send-search-digest/copy.ts footer | "You turned on the digest for this saved search. Turn it off." | one-click unsubscribe + List-Unsubscribe headers (index.ts:586) | TRUE | – | - |
| search digest | send-search-digest/copy.ts subjectFirstMatch | "We found it: N matches for '…'" | First-ever send on a daily search | VAGUE (hype) | "N new matches for '…'" | P2 |
| job alert confirm | job-alerts/copy.ts:25-29 | "on any day new openings ... appear ... we'll email them to you. Nothing on days with none. No account needed." | 20261212100000 | TRUE | – | - |
| job alert digest | job-alerts/copy.ts:109 | "You asked for this job alert. Stop it." | oneClickHeaders (index.ts:455) | TRUE | – | - |
| market pulse confirm | send-market-pulse/copy.ts:83-88 | "email this address once a month ... Nothing is sent unless you confirm ... link ... expires in 7 days" | market_pulse_claim_batch once per calendar month (20261112160000 §1) | TRUE | – | - |
| market pulse | send-market-pulse/copy.ts:90 curated | "From our curated {{i}} keyword list, not a count of this month's postings." | Static list | TRUE | – | - |
| market pulse | send-market-pulse/copy.ts:100 freshScan | "takes about 60 seconds and is free" | metered | VAGUE | "...is free (a few a day)" | P2 |
| paid analysis mail | send-analysis-email/copy.ts (link line) | "This link works 90 days from the day your analysis was made" | SHARED_ANALYSIS_DAYS=90 | TRUE | – | - |
| paid analysis mail | send-analysis-email/copy.ts questions; index.ts:368 reply_to | "Questions? Just reply to this email." | reply_to=CUSTOMER_REPLY_TO (customer-mail.ts:14) | TRUE | – | - |
| product mail | send-product-email/copy.ts:66 brand | "Land your dream job with an ATS-optimized resume" | Tagline | VAGUE | "Resume Booster: live jobs from employers' own sites, and a résumé that reads right" | P2 |
| product mail | send-product-email/copy.ts:84-115 freelance_boost / freelance_transition_pro | Freelance Boost / Transition Pro purchase steps | Products no longer sold (FreelanceBoost.tsx:7); copy serves past buyers re-opening a purchase | TRUE (past buyers only) | – | - |
| product mail | send-product-email/copy.ts:120-127 needs.action | "Reply to this email with the job posting ... and we will make it and send it to you. You will not be charged again." | reply_to set (index.ts:640); fulfilment is manual (admin-regenerate-delivery) | UNPROVEN | Keep, but add "within 2 working days" only if the owner commits to it | P2 |
| product mail | send-product-email/copy.ts:122 resume_expired | "we keep résumés for 24 hours" | TEMP_RESUME_HOURS=24 | TRUE | – | - |
| auth mails | _shared/email-templates/auth-strings.ts:53,59 change.worried / notice.ifYou | "reply to this mail so a person can secure it" | process-email-queue reply_to → resumeboostersupp@gmail.com (index.ts:312-314, 657) | TRUE | – | - |
| auth mails | auth-strings.ts:35 expires | "It expires in N minutes." | Value passed by the hook | TRUE | – | - |
| agent digest | send-agent-digest/index.ts:364 | "N roles worth your morning" | Crons removed (20261112153000); APPLY_AGENT_ON=false | TRUE (not sent) | Confirm the unschedule migration applied in production (get_cron_health) | P2 |
| owner-only mails | agent-pass-status/index.ts:90, stripe-webhook | owner alerts | Not seeker-facing | – | – | - |

## Round 2: verdicts after the fixes (2026-12-27)

Rows by register line. "handled in #183" rows are the analytics/consent wording PR #183 rewrites; "dropped" rows are the two questions the owner dropped. Rows in src/i18n/shards/company/ are deferred to the companies round (none of them is P0/P1).

| line | priority | row | verdict after round 2 | commit |
|---|---|---|---|---|
| 369 | P0 | /privacy — P:34 (`PRIVACY_LAST_UPDATED`, src/config/seller.ts:51) | TRUE: PRIVACY_LAST_UPDATED is 2026-12-27, held by a datedAtDeploy rule on job-alerts@2026-12-27.1 | af2131286 |
| 370 | P0 | /privacy — P:35 SellerIdentity; src/config/seller.ts:24-29 | TRUE: the controller line names Resume Booster, reachable at resumeboostersupp@gmail.com; no address is printed (owner: none to publish) | af2131286 |
| 378 | P0 | /privacy — P:61 | handled in #183 | – |
| 381 | P0 | /privacy — P:87 | handled in #183 | – |
| 406 | P0 | /privacy#cookies — P:237 | handled in #183 | – |
| 417 | P0 | every page (banner) — en consent.title; ConsentBanner.tsx:91 | handled in #183 | – |
| 418 | P0 | every page (banner) — en consent.body; ConsentBanner.tsx:97 | handled in #183 | – |
| 412 | P0 | /privacy — P:288 | TRUE: the date moved with this change | af2131286 |
| 428 | P0 | /terms — T:35 SellerIdentity; en seller.termsParty | TRUE: the Terms party line names Resume Booster and the contact email | af2131286 |
| 430 | P0 | /terms — T:63 | TRUE: section 4 states the free tier, the $5 Full Analysis and Pro at $45/month with renewal and cancelling, every figure from termsFacts() | af2131286 |
| 541 | P0 | marketing mails (search digest, job-alert digest, market pulse, scan report) — s | TRUE: the footer reads "Resume Booster · resumeboostersupp@gmail.com" (no postal address exists; each mailer prints it on its next deploy) | af2131286 |
| 70 | P1 | / — home pricing strip | dropped by the owner (job-alerts cron question) | – |
| 71 | P1 | / — home pricing strip | TRUE: home.plans.faBody says it opens on the return page to save as a PDF, with an emailed private link; no delivery time | 42bb011a8 |
| 76 | P1 | / — Index.tsx hero A/B (`hero.*`, served on scanner landers) | TRUE: see rows 229, 232, 244, 245 | 42bb011a8 |
| 95 | P1 | /pricing — pricing shard finalBody/refundA | TRUE: "write to resumeboostersupp@gmail.com and we will look into it"; the Terms say the same | 42bb011a8 |
| 109 | P1 | scanner (Index) — faq.questions.howLongBound.answer | TRUE: no delivery time; "It opens on the page Stripe returns you to … the private link keeps it for 90 days" | 42bb011a8 |
| 133 | P1 | /jobs — `jobsPage.deadLinkKnown` / `deadLinkUnknown` (Jobs.tsx:12330-12331) | TRUE: "no longer listed — the employer took it down or it closed" in all nine locales | 919ece312 |
| 216 | P1 | /agents — `agentConnect.selfApplyFree` | TRUE, unchanged: the connector reads FORM_READER_VENDORS minus Ashby (9 vendors), which /agents prints from MCP_FORM_VENDORS (pinned by the-page-says-six and llms-txt-names-the-forms-agents-names); status questionVendors (4) is the board's question-harvest list, a different list | – |
| 220 | P1 | /guides/how-the-apply-agent-works — live llms-full.txt:279 | dropped by the owner (meaning of "honour what you bought") | – |
| 229 | P1 | Index (Hero BenefitChips, compact/original layouts) — hero.chips.scan | TRUE: "Results within {{seconds}} seconds" from SCAN_RESULTS_WITHIN_SECONDS | 42bb011a8 |
| 232 | P1 | Index (Hero, trust strip) — hero.private / hero.chips.private / howItWorks.foote | TRUE: "Never sold · deleted within {{days}} days" from REPORT_CACHE_DAYS | 42bb011a8 |
| 235 | P1 | landings — tool-landings.ts:87,105; competitors.ts jobscan row | TRUE: O*NET "where your industry has an entry, otherwise from our model, and the report says which" | 42bb011a8 |
| 244 | P1 | Index (Hero) — hero.atsExplainerSystems | TRUE: "We check formatting for {{vendors}}" from VENDOR_CHECK_SYSTEMS (= computeVendorChecks, held by a test) | 42bb011a8 |
| 245 | P1 | Index (Hero) — hero.benefits.atsCompatible / hero.worksOnAllAts | TRUE: "Formatting checked for {{vendors}}" / "for {{n}} ATS" | 42bb011a8 |
| 246 | P1 | Index (scan progress, rendered during every free scan) — scanProgress.stages.ats | TRUE: "Checking how parsers read your file" | 42bb011a8 |
| 247 | P1 | Index (scan progress) — scanProgress.stages.scoring.description | TRUE: "Placing your score against real scans" | 42bb011a8 |
| 248 | P1 | Index (scan progress tips) — scanProgress.tips.numbers | TRUE: "Recruiters look for numbers. Add them where they're true" | 42bb011a8 |
| 249 | P1 | Index (scan progress tips) — scanProgress.tips.keywords | TRUE: the tip is deleted in all nine locales | 42bb011a8 |
| 250 | P1 | Index (scan progress tips) — scanProgress.tips.placement | TRUE: the tip is deleted in all nine locales | 42bb011a8 |
| 252 | P1 | Index (Hero sample) — sampleReportPreview.atsIssues.tablesImpact | TRUE: "Tables often break parsing" | 42bb011a8 |
| 254 | P1 | FAQ (Index) — faq.questions.vsChatGPTTrue.answer | TRUE: "four-part score (keywords, format, impact and content)"; the old faq.questions.vsChatGPT key is deleted | 42bb011a8 |
| 255 | P1 | FAQ + ComparisonTable (Index) — faq vsChatGPTTrue; comparison.features.industryT | TRUE: "Checks for {{n}} Industries" from DETECTED_INDUSTRY_COUNT | 42bb011a8 |
| 256 | P1 | ComparisonTable (Index) — comparison.features.atsScoring | TRUE: "Four-Part Score with an Audit Trail" | 42bb011a8 |
| 267 | P1 | /ats/:vendor (prerender) — scripts/prerender-seo.mjs:2487 | TRUE: the bake prints ${D.SCAN_CHECK_COUNT}-point scan and the vendor list from config | 42bb011a8 |
| 268 | P1 | /ats/:vendor — AtsVendorGuide.tsx:74-75 + prerender:2483 | TRUE: names what the scan checks (columns and tables on a PDF, tab-aligned text, symbol bullets, long lines, headings); "exact checks" is gone in the SPA and the bake | 42bb011a8 |
| 277 | P1 | Index report → paid result — analysisResults.heroSubtitle | TRUE: "Here is what we found and how to fix it." | 42bb011a8 |
| 278 | P1 | /success (paid) — analysisResults.bottomCta / bottomCtaWithLinkedIn | TRUE: "Apply these changes to your resume, then rescan to check them." | 42bb011a8 |
| 313 | P1 | /vs/jobscan — competitors.ts:82 | TRUE: same O*NET wording as row 235 | 42bb011a8 |
| 329 | P1 | /account (save version) — en saveResume.versionExplainer (SaveResumeVersion.tsx) | TRUE: "Stored … because you asked … Every other copy … is listed on our Trust page" | 5c5118b48 |
| 330 | P1 | /account (Orders) — en accountPage.purchasesEmpty (CreditsAndPurchases.tsx:122) | TRUE: "No purchases yet. What you buy with this email shows up here." (past pass rows still list) | 5c5118b48 |
| 331 | P1 | /account (Plan, EU/UK) — en accountPage.withdraw.body | TRUE: "Bought Pro … from the EU, the EEA or the UK?" | 5c5118b48 |
| 332 | P1 | /account (Settings) — sh/account-settings settingsCards.notif.accountMail (Notif | TRUE: names the monthly market pulse and job alerts as mail you turned on | 5c5118b48 |
| 352 | P1 | /agent — sh/account accountView.profileUploadedSaved (ApplyProfilePanel) | TRUE: "Saved. Your CV is attached to your apply profile." | 5c5118b48 |
| 354 | P1 | /account (Orders) — sh/account accountView.passRetired | dropped by the owner (meaning of "honour what you bought") | – |
| 358 | P1 | /job-alerts — sh/job-alerts jobAlerts.page.lede / how | dropped by the owner (job-alerts cron question) | – |
| 377 | P1 | /privacy — P:59 | TRUE: the processor line says the AI models also turn a search typed as a sentence into search filters | 29922b4e6 |
| 379 | P1 | /privacy — P:66-73 | handled in #183 | – |
| 385 | P1 | /privacy — P:109 | handled in #183 | – |
| 407 | P1 | /privacy#cookies — P:238 | handled in #183 | – |
| 409 | P1 | /privacy#cookies — P:242 button | handled in #183 | – |
| 398 | P1 | /privacy#job-alerts — P:138 | dropped by the owner (job-alerts cron question) | – |
| 410 | P1 | /privacy — P:251 | TRUE: the SCC claim is removed (no evidence in the repo); each provider is named so its terms can be read | 29922b4e6 |
| 429 | P1 | /terms — T:56 | TRUE: Description of Service names the board, alerts, scanner and writing tools, accounts, connector and API, and that we never apply for you | af2131286 |
| 431 | P1 | /terms — T:66 | TRUE: all sales final except where the law requires; the EU/EEA/UK 14-day withdrawal and its waiver for the one-time purchase are stated | af2131286 |
| 434 | P1 | /terms — T:81 | TRUE: "other than our published API and AI connector, used within their documented limits" | af2131286 |
| 437 | P1 | /terms — (missing) | TRUE: the Pro paragraph states price, monthly renewal, the separate renewal box and how to cancel | af2131286 |
| 439 | P1 | checkout (EU) — en purchaseTerms.serviceStart | TRUE: the Terms now state the pro-rata Pro refund the checkout line describes | af2131286 |
| 460 | P1 | /trust — src/components/SocialProof.tsx:21 (rendered on /trust) | TRUE: "only when you save one, set one for job matching or upload a CV file"; hours/days from resume-retention | 29922b4e6 |
| 462 | P1 | /trust — en trustPage.realResultsTitle/Subtitle + ResumeBeforeAfter.tsx:4-20 | TRUE: "What a rewrite looks like" / "Three made-up examples … numbers are invented" | 29922b4e6 |
| 498 | P1 | /llms.txt — public/llms.txt:5 | TRUE: "where the industry has an entry, otherwise model-written and labelled so" (llms.txt and the baked llms-full.txt) | 919ece312 |
| 504 | P1 | /llms.txt — public/llms.txt:43 | TRUE, unchanged: see row 216 | – |
| 506 | P1 | /llms.txt — public/llms.txt:81 | TRUE: names account-saved, job-matching and uploaded CVs, and any given earlier to the now-retired apply agent | 919ece312 |
| 522 | P1 | /ghost-job-index — prerender-seo.mjs:4673 title | TRUE: "Resume Booster Ghost Job Index: how long postings stay up" (bake, SPA, nine locales, all ≤60 characters) | 919ece312 |
| 113 | P2 | /product-success (past buyers) — productFeatures.atsDefense.6 | TRUE: the seventh bullet is deleted from all nine locales | 42bb011a8 |
| 285 | P2 | Index report — LockedPremiumInsight (next roles, interview stories, brand, salar | TRUE: LockedPremiumInsight and its branches are deleted | 42bb011a8 |

### Review fixes (2026-12-27)

- H1/M1 (fc0f8386a): the checkouts accept both Terms versions a live page may send (2026-07-10, 2026-12-27) and record the one sent; 20 functions reached by the shared changes are re-stamped 2026-12-27 so the ledger deploys them.
- L1: the withdrawal panel and the Terms say a full refund, or less the days provided when the buyer asked Pro to start at once (withdraw-subscription's rule). L2: pt reads as Brazilian Portuguese in the strings this round touched. L3: a test ties the Terms' "never submits a job application for you" to APPLY_AGENT_ON = false. L4: es/tl Ghost Job Index titles say what stays up. L5: two unused upsell computations are deleted.
- M2 (postal address) stays the owner's decision: the mail footer carries no postal address and no copy calls it compliant (src/config/seller.ts says so).
