# UX notes — round 1 (2026-12-27)

The 20 highest-value UI/UX problems seen in passing during the round-1 copy audit, ranked by how much they cost a job seeker. These seed the UX rounds. Each item gives the page, the problem, why it hurts a seeker and a suggested change. No code was changed in this round.

1. **Scanner landings, Hero (A/B `hero_layout`):** a visitor sees one of three hero layouts, each with its own claims ("30-second scan", "Works on all ATS … 50+ more", "100% private", "Explore Resume Packages"). The same page lower down says 90 seconds, 4 vendors, and has no packages. A seeker who sees "30 seconds" and then waits 80 thinks the scan broke. *Change:* retire the A/B test, keep one hero, and read every number from scan-timing and site-facts.

2. **Scan progress screen:** for the whole wait (up to 90 s) the screen rotates unsourced statistics ("40% more callbacks", "3x") and fake stages ("Testing against 50+ ATS systems"). It's the one screen every scanner sees, and it costs trust once they read the methodology. *Change:* show the real stages (parsing → checks → AI pass → report), with the honest countdown that's already there, and drop the tips.

3. **/jobs and /explore open with walls of method prose.** The /jobs bake and /explore lead with paragraphs of several hundred words on predicates, floors and sweeps before the first job or field. A seeker came for jobs and has to scroll past a methods essay; on a phone the first posting is screens down. *Change:* one dated count line above the results, and the method text behind a "How we count" disclosure (keep it in the HTML for crawlers).

4. **Raw ATS location strings on cards.** The homepage and /jobs show locations such as "FXE-EU/FRA/DCMA/DCMA/TLS", "CA.ON.Mississauga.2251 Speakman Drive", "Store1332 Tukwila WA", "JYSK, Lelystad, FL, Netherlands". A seeker can't tell where the job is, and a wrong state (FL for a Dutch town) reads as bad data. *Change:* show the parsed city, region and country when the parser is confident and keep the raw string in a tooltip; flag impossible region/country pairs to the location parser.

5. **Free report vs the paid result page:** the free side carefully says "we don't estimate anyone's chances", while the paid AnalysisResults ends "watch your interview rate improve!". The tone change right after payment reads like a sales script and undoes the honesty positioning. *Change:* reuse the /pricing FAQ wording on the paid page.

6. **/agents repeats itself and talks in tool names.** The same "Claude and ChatGPT have no field for a key…" paragraph and the list of 12 raw tool names (board_stats, search_jobs, get_jobs, make_job_board_widget…) appear once per app tab. Seekers (the page's audience) read it as a developer page. *Change:* each tab shows three steps and one test prompt; tool names, keys and curl lines move to a collapsed "For developers" section.

7. **The consent banner is the first thing on every page, including the job board.** The board is what seekers came for. Once the analytics change ships, show the banner only in the EU/EEA/UK/CH. Elsewhere use a one-line dismissible notice at the bottom with "No thanks" kept, so nobody gets a modal-sized ask before they see any jobs.

8. **Index landings, below the scanner:** the page stacks SampleReportPreview, AnalysisPreview, ComparisonTable, WhyNotChatGPT, FAQ, a landing FAQ, ValueComparison and FinalCTA. That makes three comparison tables (vs ChatGPT twice, vs a "traditional writer") and two FAQs before the footer. The scan result gets buried, and a phone user scrolls past roughly 8 sections of selling. *Change:* keep one comparison (WhyNotChatGPT) and one FAQ, and merge the landing FAQ into it.

9. **/pricing:** the Pro unit is "5 packages a day" in the card and "5 of each a day" in the table, and the FAQ explains "package" only at the bottom. A seeker comparing free (1 of each) with Pro (5 packages) has to guess that these are the same kind of unit. *Change:* one noun, defined inline the first time ("a package = a tailored résumé + letter + prep for one job").

10. **"Feed read" / "feed re-read" jargon on every card.** Cards and the board header say "feed re-read 3 h ago" and "median feed re-checked 164 min ago". Seekers don't know what a feed is, and "164 min" is harder to read than "about 3 hours". *Change:* "Employer's board checked about 3 hours ago", with the feed explanation in the tooltip; round minutes to hours past 90.

11. **/privacy is 17 sections of dense legal prose.** The answers people actually look for ("what do you keep from my résumé, and for how long", "who sees it") sit in §6. Add a five-line summary box at the top that links to /trust#retention, and put the jump links in a sticky table of contents on desktop.

12. **Terms opens with "costs $5.00 per analysis" and a dispute clause written in capitals.** A seeker checking whether Pro auto-renews can't find it. Add a plain "Prices and subscriptions" box (Free / $5 / Pro $45 a month, how to cancel, all sales final, the EU/UK 14-day right) near the top of /terms.

13. **Sample reports (Hero sample + AnalysisPreview):** the two samples show different score categories from each other and from the real report (keywords/format/impact/content), and mix paid-only blocks with free ones. After scanning, a seeker can't find the sections the sample promised. *Change:* render the sample from a fixture run through the real FreeKeywordResults, and tag paid blocks "Full Analysis".

14. **"See All Packages" CTAs (sticky bar, FinalCTA, Hero):** they lead to /pricing, where nothing is called a package. Copy built for a 12-SKU catalogue now leads to a 2-option page. *Change:* "See pricing" or "Compare free and Pro".

15. **Job alerts and saved-search alerts are two separate systems.** One is email-only from /job-alerts, the other is saved searches in an account, and the Settings card says the first kind is "not listed here". A seeker who signed up both ways can't see or stop everything in one place. When the address is proven, list email-only alerts on the account too, with a stop button.

16. **/account, Settings → "Emails & alerts" and "Email preferences" are two cards.** The market pulse lives on one card and saved searches on the other, and one card says "Every email we may send" while leaving the pulse out. A job seeker who wants fewer emails has to find two cards. Merge them into one list, with one row per email type showing its cadence, its status and an off switch.

17. **The account Orders empty state and the withdrawal card name Agent Pass and Morning Queue.** New users don't know these products, and the names suggest something is missing from their account. Remove the retired names. Show the retired-pass line only to accounts that actually hold a pass (it already does, but the empty state doesn't).

18. **/account's "Delete my account" lists Deleted / Kept / Cancelled in three long run-on sentences.** On a phone that is a wall of text right before an irreversible action. Make each one a short bulleted list and keep the "This cannot be undone" line next to the button.

19. **Counts and lists that disagree between pages.** The homepage says 17 hiring systems, /jobs, /about and llms.txt list 19; /explore says the facet sweep runs "four times an hour" and the panel says "hourly". Small mismatches on a site that sells exact counts make a careful seeker doubt all the numbers. *Change:* every list and cadence read from one config, with a cross-page test.

20. **/trust pairs "Your Resume Is Safe With Us" and "Real Results" with made-up before/after examples.** Next to a precise retention table, the marketing blocks undercut its credibility. Lead with the retention table and the "data fence", label the examples as examples, and move the CTA below.
