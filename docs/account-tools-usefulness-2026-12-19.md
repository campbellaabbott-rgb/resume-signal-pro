# Account tools: do they help someone get a job? (audit 2026-12-19)

Owner, 2026-12-19: "A lot of hr tools are bs. Make sure these are actually usable and add value."
Owner, later the same day: "upgrade the existing account tools … make sure they all provide value and are easy to use."
North star: "a platform that helps people get jobs."

## Method

We used five fictional job seekers. Their résumés are in `src/test/fixtures/account-tools-usefulness-2026-12-19/resumes.json`:

- a registered nurse in Columbus, OH, with 6 years' experience
- a staff accountant in Chicago, IL, with 3–4 years
- a senior software engineer working remote in the US, with 9 years
- a warehouse shift lead in Dallas, TX, with 7 years
- a new-graduate marketing coordinator in Austin, TX

Each persona got five tracker rows (two Saved, one Applied, one Interviewing, one Offer). Every row was built from a real posting that the board listed for that persona's own search. Each posting's full text came from the board's `detail` call.

We read 77 public calls once, with the publishable key and `x-rb-budget: probe`. They were all answered with no 429 or challenge, and the answers are stored in `responses.json`:

- 10 `list` calls
- 25 `detail` calls
- 5 `verify` calls
- 12 `fit-batch` calls
- 5 `application-fit` calls
- 5 `get_company_fill_curve` calls

`fit-terms` is pure CPU, so it was answered by this branch's job-fit code. That code reads the résumé's place and years. The deployed copy answered only `terms` on 2026-12-19, and so it searched nationwide.

`src/test/account-tools-usefulness.harness.test.ts` runs each tool's own lib on that data, with the network replaced by the recorded answers. It also holds the fixed outputs as assertions. `HARNESS_OUT=… npx vitest run` writes what each persona sees.

What we judged:

- **Value:** is the output specific to this person and this posting? Would they act on it? Is it correct? Could it mislead?
- **Ease of use:** can a first-timer tell in 5 seconds what the tool does and what to press? Is the main action one tap? Does it use jargon? How many cards come before the first useful result? Does it work at 360 px?

Verdicts are **keep**, **fix** or **cut**.

Many files on the page are held by `acct-debug2-1219` (`fix/1219-account-debug2`): `src/pages/Account.tsx`, nearly every `src/components/account/*`, `YourMarketCard.tsx`, `InterviewPrepPanel.tsx` and `src/i18n/shards/account/`. I did not edit those. Changes they need are listed under "Owed by the holder of …".

## Summary table

| Tool / feature | Value verdict | Ease-of-use verdict | Done here |
|---|---|---|---|
| Jobs for you | keep, fix owed (match lane) | **fixed** | one filled button per card |
| Your market: live count, top employers, work mode | keep | keep | — |
| Your market: pay range | **fixed** | **fixed** | same-level filter, floor 8; says how many other-level postings it set aside |
| Your market: "what these postings ask for" | **fixed** | fix owed (copy) | noise filter, 20 % share floor, plain-language limit copy |
| Interview prep: must/nice checklist with résumé evidence | **fixed** | keep (collapsed by default) | headings, paragraphs, credentials, degrees, years |
| Interview prep: questions | **fixed** (was cut-grade) | **fixed** | skill terms only, gap first, years only when short (reads fit-terms years); hidden when only "why us" |
| Know your number (negotiation) | **fixed**; mounted by round2 | keep | same-level sample, no invented ask, posting floor, ask ≤ posting top |
| Apply before it closes → **How fast this employer moves** | **replaced** (median censored for 46 of 47 employers) | **fixed** | window line, "Apply this week" and Closing soon strip cut; a 14-day pace line or a stays-up-past-a-month line where the record supports it |
| Companies you follow | keep | **fixed** | the empty text says what following does and how |
| Application insights | **fixed** | keep | tallies wait for the floor, role labels |
| Weekly goal | keep (low value) | **fixed** | hidden until the first application |
| Follow-up nudges | keep | keep | — |
| Gap report / skill gaps | keep one, cut two | **fixed** | the tracker's inline list and the HQ "top gap" cut; GapReport is the one list |
| Matching résumé | keep (vital) | **fixed** | the welcome card carries the résumé box and "Show my jobs": one tap to the first result |
| Score tiles / Target score / Score history | keep history; cut target | **fixed** | Target score cut; score tiles only with a scan; one stat-tile set (HQ tiles cut); tiles, tracker strip and history rows wrap at 360px |
| Saved searches / Emails & alerts / Email preferences | keep one, merge | **left** | not merged: three write paths, a rewrite rather than an ease fix |
| Apply kit / Apply co-pilot | keep both | **left** | not redundant: the kit is per row, the co-pilot writes owed letters across saved jobs |
| Agent surfaces (bridge, queue, status, profile, questions, morning queue) | dormant (APPLY_AGENT_ON=false) | n/a | — |
| Pro card, credits, security, connected AIs, your data | keep | keep | stay visible; every other tool folds for a new account behind "Show all account tools" |

## Tool by tool: real output before and after

### 1. Your market: pay range (fix, done)

**Before (engineer, 9 years, remote US).** The card read: "Most fall between $107,500 and $165,000 a year. Lowest to highest stated: **$52,999 to $290,000**. From the 29 of 50 postings that state pay." That sample mixed "Software Engineer (Early Career)", "Software Engineer II" and "Principal" postings. The accountant's range ran from $50,000 to $169,060 across "Accountant I" and "Senior Accountant" postings.

**What changed (`src/lib/title-level.ts`, `src/lib/market-sample.ts`):**

- Pay is read only from postings whose title states the résumé's level (from fit-terms' years), or states no level. Untitled postings are always kept.
- A level word that is part of the searched role is treated as the role: "lead" in "shift lead", "manager" in "marketing manager".
- The range is withheld below `PAY_MIN_STATED = 8` same-level stating rows (it was 5).
- The summary carries `payLevel: { level, leftOut, min }`.

**After:**

| Persona | Pay range after the change |
|---|---|
| Engineer (senior) | 21 stating rows; lowest $70,000; middle half $107,500–$166,900 |
| Accountant (mid) | 13 stating rows; middle half $73,150–$97,944 (was $82,500–$101,000, with senior roles in it) |
| Nurse | 2 stating → "too few" |
| Marketing | 2 stating → "too few" |

**Owed by the holder of `YourMarketCard.tsx`:** print `payLevel.leftOut` with copy like `negLevelLeftOut`. Today "Only 6 of 50 postings state pay" does not say that the others were left out for level.

### 2. Your market: what these postings ask for (fix, done)

**Before:**

| Persona | Terms shown before |
|---|---|
| Nurse | patient care 40, **education 39**, **patients 39**, assessment 30, **requirements 29**, medications 28, **documentation 22**, **development 17** |
| Engineer | **design 26**, architecture 23, kubernetes 16, python 15, infrastructure 14, distributed systems 13, **education 13**, **software 12** |
| Marketing (9 postings) | included "canva 2 of 9", "customer service 2 of 9" |

**What changed (`src/lib/term-noise.ts`, `topTerms`):**

- Generic words are dropped: parts of a posting, or words too broad to act on. Skills such as excel, gaap, kubernetes, forklift and safety stay.
- A term is listed only when at least `max(3, 20 %)` of the readable postings name it.

**After:**

| Persona | Terms shown after |
|---|---|
| Nurse | patient care, assessment, medications, **discharge planning (17 of 49, not on résumé)** |
| Engineer | architecture, kubernetes, python, infrastructure, distributed systems |
| Accountant | excel, financial reporting, financial statements, process improvement, gaap, general ledger, microsoft office, audit |
| Marketing | social media 5, campaigns 4, project management 4 |

**Ease of use.** The copy for a spent allowance said "The fit-scoring allowance is used up". It now says "You've matched a lot of jobs to your résumé this hour, so what these postings ask for will show again within the hour" (CV in en-GB, 9 locales, in `src/i18n/shards/account-tools/`).

**Owed:** the t() fallback text in `YourMarketCard.tsx` still has the old wording. The shard wins at runtime, but the defaults should match.

### 3. Interview prep (fix, done; the questions were cut-grade)

**Before, nurse (Christ Hospital RN).**

- "What they require" had exactly one item: **"LICENSES & CERTIFICATIONS:"**. Its "evidence" was the résumé heading "LICENSES AND CERTIFICATIONS".
- The questions were "Tell me about a time you worked with **lICENSES & CERTIFICATIONS**" and "Why …".

**Before, engineer (clearance role).**

- Questions: "Tell me about a time you worked with **education**", "This role asks for **the following qualifications are mandatory for this position**", "How have you used **shall be a U.S. citizen holding no citizenship of any other country**…".

**Before, accountant.**

- Benefits were listed as requirements: "Why Join LG Group?", "Medical, Dental, and Vision coverage", "401(k) with employer match". "Bonus opportunities" was read as a "Bonus" heading.
- A false gap on "2–3+ years", although the résumé dates 2022–present.

**Before, marketing.**

- The degree item was "evidenced" by the Skills line.
- "3–5 years" was read as 5.

**What changed (`src/lib/interview-prep.ts`):**

- Lead-in lines ending in ":" ("The following qualifications are mandatory…:") are read as headings.
- "Why Join X?", "What we offer", physical demands and work environment are "other" sections. "Bonus" is a heading only as "bonus points/skills".
- New must headings: licences/certifications, education, knowledge and skills, years of experience.
- An all-caps "HEADING:" is never an item. Form text ("Please describe…") and "None required" are not items.
- Paragraphs over 160 characters are read sentence by sentence. Each sentence is classed must or nice on its own, so "Membership is desirable" no longer turns "BLS is required" into a nice-to-have.
- Generic fit terms are neither evidence nor a topic.
- A credential written in capitals (BLS, ACLS, CPA, SQL) counts as a term when matching.
- A degree requirement is matched only against education lines.
- Years: a range states its lower end. A deadline ("within 5 years of the date of hire") is not a requirement, and neither is "more than 20 years … permitted".
- The résumé's own dated span (`datedSpan`) evidences a met years requirement with the dated line.
- Questions are built only from recognised, non-generic terms: the first gap (named by its missing term), then an evidenced skill. The years question is asked only when the résumé's dates fall short or date nothing. Then come more gaps, depth and nice-to-haves, with "why us" last. A requirement naming no term gives no question; the old code cut it into half a sentence.
- `buildPrep` takes an optional `resumeYears` as its 4th argument.

**After:**

| Persona | Questions now asked |
|---|---|
| Nurse | gap **confidentiality**, evidence **patient care**, gap **ICU**, depth **ACLS**, why |
| Accountant | gap **financial statements**, evidence **general ledger**, gap **sage 300**, depth **quickbooks**, why |
| Engineer | gap **powerpoint**, nice **comptia security**, nice **logistics**, why |
| Warehouse | gap **manufacturing**, gap **specifications**, nice **electrical**, nice **production**, why |
| Marketing (new grad) | gap **stakeholders**, evidence **copywriting**, **years 3** (no dated job), gap **microsoft office**, why |

Evidence is now right in these cases:

- Nurse: "BLS certification is required…" → "BLS and ACLS, American Heart Association". "Holds a current licensure… in Ohio" → "Registered Nurse, Ohio Board of Nursing, active".
- Accountant: "2–3+ years…" → "Midwest Supply Partners, Chicago, IL | 2022 - Present". CPA preferred → "CPA candidate: passed FAR and AUD".
- Marketing: the degree → "B.B.A. Marketing, The University of Texas at Austin".
- Engineer: citizenship and "Investigative Requirement" are listed as must-haves marked "Not on your résumé yet". That is the most useful screen in that sheet.

**Owed by the holder of `InterviewPrepPanel.tsx`:**

1. Hide "Questions to expect" when the only question is "why us".
2. Pass fit-terms `years` as `buildPrep`'s 4th argument. Until then, the in-lib date span is used.

### 4. Know your number (fix, done; NOT ON THE PAGE)

`NegotiationPanel` is not rendered anywhere. `<NegotiationPanel` appears only in its test. Account.tsx, which is held, needs to mount it under rows at Offer (and Interviewing as a preview). Until then this tool helps nobody.

**Before:**

- **Engineer**, Ford "Software Engineer", Dearborn, offer $175k. The range came from 6 stating rows of mixed level ($84k–$193k). The offer was said to sit "in the top quarter". The ask was **$195,000**, rounded *above* the posting's own stated top of $192,925.
- **Warehouse**, offer $21/h, over the posting's $15–17. The ask was **$22.50**, labelled "a modest 5 % over your offer". The figure was invented.
- **Accountant**, Caterpillar posting $112,710–$169,060, offer $68,000. The ask was **$82,000**: the 20 % cap, below the employer's own published floor.

**What changed (`src/lib/negotiation.ts`, `NegotiationPanel.tsx`):**

- The sample keeps only rows at the role's own stated level. A plain title is compared with plain and mid-level titles.
- `PAY_MIN_STATED = 8`.
- The panel says "N more postings name a different level in their title… and are left out".
- `counterAsk` returns `ask: null` when nothing supports a figure. The panel then says no figure is suggested, and the note asks "is there room to improve the base pay?" without a number.
- An offer under the posting's own floor asks at least that floor, past the 20 % cap. The panel says "Your offer is below the lowest pay this posting itself states. That is the strongest fact to raise."
- The rounded ask is never above the posting's stated top.

**After:**

| Persona | Ask after the change |
|---|---|
| Engineer | range withheld (4 at level, 2 left out); ask **$190,000**, below the posting's top |
| Warehouse | **no figure**; neutral note |
| Accountant | ask **$115,000**; "below the lowest pay this posting states" |
| Nurse | offer $38/h, posting $40–44.50 → ask $44.50, plus the posting-floor line |
| Marketing | posting "$30.32–$41.68" (no period; the board's parser annualised it to $63k–87k), offer $46k → ask $64,000 |

The marketing case leans on the parser's annualisation and is worth a check by the salary-extract owner.

### 5. Apply before it closes → How fast this employer moves (replaced)

The first read: for all 10 Saved-row employers, `get_company_fill_curve` returned `median_days_to_fill: null` and `median_censored: true`. A later read of 47 employers (fix/1219-fill-curve, `src/test/closing-window-real-curves.test.ts`) found the median censored for 46 of them: half of most employers' postings are still up at day 30. So the window line, the "Apply this week" marker and the Closing soon strip had nothing true to say. They are cut.

What the closure log does support, read for five employers on 2026-12-19 (`src/test/fixtures/fill-curves-2026-12-19.json`):

| Employer | Record | Line now |
|---|---|---|
| Toast | 14-day share 25% [22.7%, 27.4%] over 398 | "Toast takes down about 1 in 4 of its postings within 14 days — this one is 6 days old." (postings under 14 days old) |
| Canva | 35% [28.3%, 42.6%] over 78 | "about 1 in 3" |
| Stripe | 11% at 14 days; 73% [69.5%, 76.5%] still up at day 30 | "Most of Stripe's postings stay up past a month — no rush, but don't wait for it." |
| Target, CVS | read in laps | nothing |

Each line's basis ("Over M postings Toast dated itself, last 90 days.") sits in its title. The 14-day line needs the share's own gate, a lower bound of at least 20%, a posting under 14 days old by the employer's date, and a "1 in N" that falls inside the interval. The month line needs the 30-day gate, at least 60% still up, and a lower bound above one half. Otherwise nothing prints.

### 6. Application insights (fix, done)

**Before** (every persona, 3 applications):

- The rate and median were correctly withheld ("Shown from 5 applications").
- But "What got replies" printed **"Painter Lead - 2nd Shift: 1 of 1 replied"** and "Shift Lead 1: 1 of 1 replied" for the warehouse lead.
- For the accountant it printed **"Sr. Accountant: 2 of 3 replied"** over rows titled "Accountant", "Senior Staff Accountant" and "Sr. Accountant". The label was whichever row came first.

**What changed (`src/lib/application-insights.ts`):**

- Source and role tallies wait for `RATE_MIN_APPLICATIONS` (5).
- A role needs `ROLE_MIN_APPLIED = 3` applications, both for the list and for the "roleEdge" next step. The old code allowed "Nurse 2 of 2".
- A group is named by its most common title.

**After:** no tally. "Log 2 more applications and the reply rate appears." The panel's own "after N more" copy already existed.

### 7. Jobs for you (keep; fixes owed; files held)

This is the most useful card. Nurse: six Ohio RN postings, fit 36–50. Accountant: Optiver "Accountant", $95–115k, fit 42. Warehouse: "Warehouse Lead 2nd Shift", Atkore, $26.26/h. These are specific and actionable.

Problems seen:

- **Seniority, both ways.** The 9-year engineer's top six include "Software Engineer (Early Career)", "II" and plain roles, because fit-terms drops "senior" from the query and `seniorityOff` doesn't know "early career".
  - Owed to `match/1219-resume-place` (LiveMatches.tsx): add "early career" to ENTRY_TITLE. Demote a "II" or "I" for a résumé with 6+ years.
- **Place is the state, not the metro.** The Columbus nurse sees Dayton, Montgomery and Beachwood. The Dallas lead's Offer row is in Humble, TX. The branch's resume-place reads "Ohio" and "Texas".
  - Owed to the match lane: a metro or radius filter when the header names a city.
- **Deployed fit-terms answers no place yet.** Today every list is nationwide. That clears when the match lane deploys.
- **Ease of use.** Each row has a "Save to tracker" primary and the footer has two more primaries. Make "Save to tracker" the only filled button.
  - Owed: `JobsForYouCard.tsx`, held.

### 8. Companies you follow (keep)

Specific when used. For a new account, the empty state ("Follow one from a job in your tracker or in Jobs for you") points at cards the new account cannot see.

Owed (`CompaniesYouFollow.tsx`, held): hide the card until the account has a tracker row or a résumé, or change the empty copy to the search box only.

### 9. Weekly goal (keep, low value)

"0 applied this week · goal 5" is correct but generic. For a new account it is the first thing inside the tracker.

Owed (`WeeklyGoal.tsx` / Account.tsx): hide it until the first application.

### 10. Follow-up nudges (keep)

For each persona's Applied row (12 days quiet), the nudge said "quiet for 12 days · Follow up", with a draft to copy. Saved, Interviewing and Offer rows are not nudged. Correct and actionable.

The same action also appears in "Do next". Owed: keep it in one place, the row.

### 11. Gap report / skill gaps (keep one)

The same `skillGap.top` is printed three times:

- the HQ line "Top gap across your applications"
- the tracker's "Your skill gaps, from your own applications"
- GapReport "What to fix next"

Your market's "Add this if it's true" is a fourth gap list.

Owed (Account.tsx): keep GapReport, with its one action "Work these into my résumé in the builder". Cut the other two.

## Ease of use: the page for a brand-new account

These counts come from reading the code (see the inventory below).

**Before (unchanged; the files are held).** A brand-new account faces about **16 sections and no result at all**. They are, in order:

1. Header
2. Nav (11 pills)
3. Welcome
4. Tracker with weekly goal
5. Companies you follow
6. Emails & alerts
7. Matching résumé
8. Score tiles "? / ? / 0"
9. Target score
10. Score history
11. Pro card
12. Credits + Purchases
13. Security
14. Connected AIs
15. Email preferences
16. Your data

"Jobs for you" is hidden until a résumé exists. The Welcome card's step 1 points at "Matching résumé", the 7th section, whose actions are 11-px text links and which takes 3 taps (open, paste, save).

**Recommended after state (owed by the holder of Account.tsx, `fix/1219-account-debug2`, and by `ux/1219-account-jobs-first`):**

1. Welcome, with the résumé box **inline**: one big "Paste your résumé" textarea and a "Show my jobs" button. That is one tap to the first result. Keep "Scan my résumé free" as the secondary action.
2. Jobs for you, as soon as the résumé is saved.
3. Collapse everything else under "Your account" until the account has a résumé or a tracker row:
   - Companies you follow, Emails & alerts, score tiles, Target score, Score history, Pro, Credits, Security, Connected AIs, Email preferences, Your data.
4. Cut these, or fold them into what they duplicate:
   - Target score, which is a raw number field with no action.
   - The "?" score tiles.
   - Two of the three skill-gap lists.
   - One of HQ tiles / lower stat tiles / ApplicationInsights. "Applied this week" and "Interviewing" are each printed twice.
   - Apply kit vs Apply co-pilot: keep the per-row kit.
   - The three email-control surfaces: SavedSearches, Emails & alerts, Email preferences.
5. Plain words, in the `account` shard (held):

| Old | Plain replacement |
|---|---|
| "résumé-fit bar (scored against your latest scan)" | "only jobs that match your résumé well" |
| "Matching résumé" | "Your résumé" |
| "Pin a scan" / "pin for matching" | "use this one" |
| "Pipeline" (nav) | "Applications" |
| "mandate paused" | "agent off" |
| "ATS score" | "résumé score" |
| "proven" address | "confirmed" email |
| "Agent Passes" | remove: it is a retired product |
| "Deterministic, no AI." | remove |

6. 360 px:
   - The tracker row's control strip (Account.tsx:1363, `flex items-center gap-2`, no wrap, five `shrink-0` controls) squeezes the company and role to nothing. Wrap the controls under the title on small screens.
   - The interview-outcome line (1651) has no wrap.
   - The score tiles are `grid-cols-3` with `text-3xl` and no `sm:`.
   - The score-history rows have no wrap.

**Ease of use for the tools changed here:**

| Tool | Before | After |
|---|---|---|
| Your market terms | "fit-scoring allowance" jargon; 8 terms, half generic | plain "you've matched a lot of jobs…"; only terms ≥ 20 % name |
| Interview prep | collapsed (good); questions unreadable ("lICENSES & CERTIFICATIONS") | collapsed; questions name a skill; "We have no hiring record for this employer yet" (was "No hiring signal on record") |
| Know your number | not reachable; when tested, an invented "modest 5 %" figure | still not reachable (owed); no invented figure; one plain line on the strongest fact |
| Insights | "1 of 1 replied" | "Log 2 more applications…" |

## Inventory of every other card (code read, new-account state)

| Card | New account sees it? | Value | Ease | Verdict |
|---|---|---|---|---|
| AccountNav (11 pills) | yes; "Jobs for you" anchor is broken for a new account | nav | scrolls at 360 px | fix: hide pills for absent cards |
| Welcome | yes, first | high | one primary, one tap | keep; inline the résumé box |
| HQ tiles / lower stat tiles | after the first row | duplicate | fine at 360 px | keep one |
| Do next | after rows | high (follow-ups, interviews) | one tap | keep; drop duplicates from the rows |
| InterviewsHub | after an interview row | medium | fine | keep |
| Tracker | yes | core | primary ambiguous ("Add" vs "Browse" vs goal); row strip breaks at 360 px | fix (held) |
| ClosedReplacementsPanel | after closures | high (fresh openings) | one tap "Apply" | keep |
| SavedSearchesCard | after the first search | medium | jargon "fit bar", "digest" | merge with Emails & alerts |
| NotificationsPanel | yes | low for new | informational | collapse until a search exists |
| Matching résumé | yes | vital | tiny text links, 3 taps, "Pin a scan" | fix (main blocker) |
| LocalHistoryOffer | only after scanning signed out | high | two clear choices | keep |
| SetupChecklist | after the first scan | medium | fine | keep; merge with Welcome |
| Score tiles / Target score | yes, "? / ? / 0" | none for new | no action | cut or collapse |
| Your fix checklist | after a scan | high | one action | keep |
| Score history | yes | medium | one primary "Scan my resume" | keep; wrap rows at 360 px |
| Agent bridge / morning queue / status / profile / questions / apply queue | no (APPLY_AGENT_ON=false in supabase/functions/_shared/apply-agent-switch.ts) | dormant | — | leave dormant |
| Apply co-pilot / Apply kit | Pro, with saved postings | duplicate | — | keep the per-row kit |
| Pro card | yes | sales | two taps (terms box) | keep, lower on the page |
| Credits + Purchases | yes | low for new | "Agent Passes" is retired | collapse; drop the retired wording |
| Security | yes, both forms open | needed | expanded forms are heavy | collapse forms behind "Change password" / "Change address" |
| Connected AIs / Email preferences | yes | medium | "key", "Market pulse" | collapse |
| Your data | yes | needed | fine | keep, collapsed |

## Changed here

- `src/lib/title-level.ts` (new): a title's stated level, a résumé's level from years, and same-level filtering.
- `src/lib/term-noise.ts` (new): generic requirement terms.
- `src/lib/market-sample.ts`: same-level pay, `PAY_MIN_STATED`, `payLevel`, the noise and share floor on terms, `years` from fit-terms.
- `src/lib/negotiation.ts`: the same-level sample, `ask: null` with no basis, the posting-floor ask, the ask capped at the posting's top.
- `src/components/account-tools/NegotiationPanel.tsx`: a neutral note, "no figure" copy, the level-left-out line, the offer-under-posting line.
- `src/lib/interview-prep.ts`: requirement reading, evidence, years, and term-only questions.
- `src/lib/application-insights.ts`: tally floors, `ROLE_MIN_APPLIED`, role labels.
- `src/i18n/shards/account-tools/*.json` (9 locales, en-GB says CV):
  - new keys: `negNoteAskNeutral`, `negAskNone`, `negLevelLeftOut`, `negOfferUnderPosting`
  - plain-language rewrites: `mktTermsLimit`, `mktTermsLimitDay`, `mktTermsPartial`, `prepFitLimit`, `prepNoSignal`
- Tests:
  - new: `src/test/account-tools-usefulness-fixes.test.ts`, `src/test/account-tools-usefulness.harness.test.ts` (real-data assertions)
  - updated: `interview-prep`, `market-sample`, `negotiation-1219`, `negotiation-panel-1219`, `account-tools-1219`, `account-value-1219`

## Ease round 2 (files debug2 held, now in round2)

- `src/pages/Account.tsx`:
  - The welcome card has a labelled résumé box and one "Show my jobs" button. It saves the matching résumé and scrolls to Jobs for you, which answers. That is one tap from paste to the first result.
  - A new account (no résumé text anywhere and no tracker row) sees the welcome card, the matching résumé, local history and the account's settings. Everything else waits behind "Show all account tools". Any in-page link (the nav) opens it.
  - Cut: Target score with its goal line, the "? / ? / 0" score tiles (they now need a scan), the HQ Saved/Applied/Interviewing/Offers tiles (they duplicated the stat tiles), the tracker's inline skill-gap list and the HQ "top gap" (GapReport is the one list), and the Closing soon strip.
  - The weekly goal waits for the first application.
  - The tracker row strip, the score tiles and the score-history rows wrap at 360px.
- `src/components/account/JobsForYouCard.tsx`: each row's Save is outlined, so "See all on the board" is the card's one filled button. The allowance line is in plain words.
- `src/components/account/CompaniesYouFollow.tsx`: the empty text says what following does.
- `src/components/account/ClosingSoon.tsx` and `src/lib/closing-window.ts`: `employerPace` and the pace line replace the window.
- `src/components/account-tools/InterviewPrepPanel.tsx`: reads the résumé's years (fit-terms, unmetered, cached per résumé) and hides a questions list that holds only "why us".
- `src/components/account-tools/YourMarketCard.tsx`: prints `payLevel.leftOut`.
- `src/i18n/shards/account/*.json` (9 locales, es/fr/pt with `_many`):
  - new: `welcome*`, `quietTools*`, `pace*`
  - rewritten: `jfyFitLimited`, `followEmpty`
  - removed: `closeWindow*`, `closeAge*`, `closingSoon*`, `applyThisWeek`
- `src/i18n/shards/account-tools/*.json`: `mktPayLevelLeftOut`.
- Left as they are, with the reasons:
  - The three email cards (Saved searches, Emails & alerts, Email preferences) are not merged. Each has its own write path, so a merge would be a rewrite rather than an ease fix. It was not attempted.
  - The apply co-pilot is not redundant with the per-row apply kit. The co-pilot writes the letters still owed across saved jobs; the kit works on one row.
  - "Agent Pass" wording stays only where it tells past buyers what happens to what they paid for (`passRetired`, `queueGivenBack`), which is still true. The mandate seed link already renders only while `APPLY_AGENT_ON`.
- Tests: `src/test/acct-audit-1219/new-account-one-thing-to-do.test.tsx` (mounted page) and `src/test/employer-pace-real-curves.test.tsx` (real rows). Updated: `closing-window`, `company-follows`, `account-unique-robust`, `account-unique-1219`, and the harness.
