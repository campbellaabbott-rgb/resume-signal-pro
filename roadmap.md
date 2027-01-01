# Deployment checklist 1cc38f146 — 2026-12-31
- [x] Checkout started exactly at 1cc38f1461b2ee5a509fa0386f7058dcbb37a475; no ledger re-run needed.
- [x] Applied all fifteen initial migrations individually in the requested order as drizzle 0308–0322. Applied the gated remote-title migration as 0323 only after verifying job-board.2026-09-09.126. All sixteen copies are byte-identical to their source files. Never-apply files untouched.
- [x] Deployed all twenty-eight requested functions; each live OPTIONS returned the exact requested x-fn-build. Stripe webhook returned 405 with its correct marker; the other twenty-seven returned 200.
- [x] Fresh security scan completed with five warnings, two informational findings, and no critical findings in that scan. Publishing separately reports the older critical paid pitch-writing finding, left unchanged.
- [x] Frontend publishing requested for resumebooster.work.
- [x] Published homepage answers HTTP 200 and data-commit-sha 1cc38f1461b2ee5a509fa0386f7058dcbb37a475. /build.json remains HTTP 200 with sha null. Private analytics tables deny anon/member reads; analytics-dashboard and get-account-data refuse unauthenticated requests with 401. Latest preview build OK.
- [x] Selected existing regression checks passed: 237 tests across 22 files, covering analytics accuracy, landing paths and weekly comparisons, account activity privacy and deletion, degree requirements, employer outlook, and bundled catalogue parity.

# Deployment checklist 98f6c2d29 — 2026-12-27
- [x] Checkout is exactly 98f6c2d294f092258be9dd47918101508d0be64c and clean; no ledger re-run needed. No migrations applied; all never-apply files untouched.
- [x] Fresh security scan completed at 18:59:08 UTC with five warnings and two informational findings, and no critical findings in that scan. Publishing still reports the older critical paid pitch-writing finding, left open and unchanged.
- [x] Frontend publish requested for resumebooster.work. /build.json answers HTTP 200 but still has sha null and source none; the homepage answers HTTP 200 and serves data-commit-sha 98f6c2d294f092258be9dd47918101508d0be64c.

# Deployment checklist bbc577ea8 — 2026-12-27
- [x] Checkout is exactly bbc577ea8; integration ledger reports zero code differences and zero violations.
- [x] Applied 20261227120000_admin_key_lockout.sql unchanged as drizzle 0307; byte equality confirmed. Live table has RLS enabled, with no anonymous or member read access. Never-apply files untouched.
- [x] Deployed all 19 requested functions; every live OPTIONS response is 200 and returns its exact requested x-fn-build.
- [x] Existing admin-lockout and owner-password regression tests passed: 33 tests across five files. Latest preview build OK.
- [x] Frontend publishing requested for resumebooster.work. Completion not yet verified; older critical paid pitch-writing finding remains open and unchanged.

# Admin password for the owner's dashboards — 2026-12-27
- [x] Saved ADMIN_DASHBOARD_PASSWORD as a server secret (value never in the code or the repo).
- [x] _shared/admin-key.ts now has adminKeyAccepted / adminKeyAcceptedWith: either ADMIN_API_KEY or ADMIN_DASHBOARD_PASSWORD opens the door, an empty secret never does.
- [x] Every owner-key door switched to it: admin-ops, get-analytics, get-error-telemetry, check-alerts, check-error-spikes, scan-heartbeat, warm-up, test-ai-fallback, reconcile-stripe, admin-regenerate-delivery, employer-profiles, company-claim, generate-cohort-report, create-test-coupon, health-check, scheduled-health-probe, create-checkout's owner rehearsal.
- [x] Deployed all seventeen; fourteen answer their new 2026-12-27.1 marker, scan-heartbeat / reconcile-stripe / create-checkout keep their own markers (their stamp lines were not the changed code).
- [x] Requirement test src/test/the-owners-password-opens-the-admin-dashboards.requirement.test.ts (5 tests) plus the admin-key, health-page and build-stamp files: 49 tests passed. Live admin-ops still 401s a wrong key and a missing key.
- [x] AdminAuthGate now asks for "your admin password" instead of naming the old key.

# Deployment checklist 180d463bb — 2026-12-26
- [x] Checkout is exactly 180d463bb399ea8e482ac61f9ea01c3e8414a6fb; no ledger re-run needed. No migrations applied; all never-apply files untouched.
- [x] Deployed job-alerts, job-fit and send-search-digest. Every live OPTIONS response returned 200 with the exact requested x-fn-build: job-alerts.2026-12-25.1, job-fit.2026-12-26.1 and send-search-digest.2026-12-25.1.
- [x] Publish settings confirmed the automatic frontend publication was already at the exact requested commit. Explicit frontend publish then scheduled successfully for resumebooster.work. Older critical paid pitch-writing finding remains open and unchanged.

# Deployment checklist 82ad765b2 — 2026-12-25
- [x] Checkout is exactly 82ad765b2; no ledger re-run needed. Never-apply files untouched.
- [x] Applied 20261225100000 unchanged as drizzle 0306; byte-exact copy and self-check passed. Live read-back confirms nullable text notes, 2,000-character bound, RLS enabled, no anonymous read and member update privileges.
- [x] Deployed all nine requested functions; all live OPTIONS responses return 200 and the exact requested x-fn-build.
- [x] Frontend publish requested for resumebooster.work. Publication scheduled successfully; subsequent homepage check serves 82ad765b27ae0d2c035f80fa4d81bb5aa00b8ea4.
- [x] Existing tracker/account regression file passed all 21 tests; latest preview build OK. Owner confirmed deployment only; older critical pitch-writing finding left unchanged.

# Deployment checklist 12ed70e2c — 2026-12-21
- [x] Checkout is exactly 12ed70e2c; no ledger re-run needed. No migrations in this round; never-apply files untouched.
- [x] Deployed all 10 listed functions; every OPTIONS response answers the exact requested x-fn-build (stripe-webhook OPTIONS is 405 with the correct build marker, the other nine are 200).
- [x] Live homepage serves data-commit-sha 12ed70e2ccf6a8ef8fd93ee9d0f1d201b30c4e3d; no redundant frontend publish. /build.json still names no commit.

# Deployment checklist 06b7e9797 — 2026-12-20
- [x] Checkout is exactly 06b7e9797; no ledger re-run needed.
- [x] Applied 20261219210000_older_roles_still_open unchanged as drizzle 0305 (byte-exact with source, MD5 ca30bf4ef2c4130b48f528dfdcc86eae). Live read-back: RLS on, anon has no access, service_role does. No failure, no retry.
- [x] Deployed the 12 listed functions; all 12 OPTIONS responses answer the exact requested x-fn-build. Function sources untouched.
- [x] Live homepage serves data-commit-sha 06b7e9797539536fb2f838d4cacd07d319525135; no redundant frontend publish. /build.json still names no commit.
- [x] Never-apply files excluded.

# Deployment checklist 7d2212c55 — 2026-12-20
- [x] Checkout is 69da4a36f, two merges past 7d2212c55 (frontend and tests only). Re-ran the ledger against 7d2212c55: contained, zero function-code differences, zero violations. No migrations in this round; never-apply files untouched.
- [x] Deployed agent-mcp, job-board, job-fit and public-api; every OPTIONS answers 200 with the exact requested x-fn-build (agent-mcp.2026-12-19.1, job-board.2026-09-09.110, job-fit.2026-12-19.1, public-api.2026-12-19.1).
- [x] Live homepage serves data-commit-sha 69da4a36f5c47e3fe18e998ab1939f786c9b8741, the exact checkout; no redundant frontend publish. /build.json still names no commit.

# Deployment checklist 8887098b5 / 15ada5bbf — 2026-12-14
- [x] Retried unchanged 20261119110000 successfully, then applied the remaining 15 pre-publication updates individually in order (drizzle 0288–0303). All copies are byte-exact; live read-back confirms federal eligibility, original posting date, refund tier, private alert tables and daily alert claim window. Previously applied 0287 remains in place.
- [x] Re-ran the ledger integration check against both requested commits: both are contained in HEAD, with zero function-code differences and zero violations.
- [x] Deployed 19 of 20 requested functions and verified exact requested OPTIONS build headers. Stripe webhook returns 405 with its correct marker; the other 18 return 200.
- [x] Owner approved the packaging-only fix: job-alerts now imports byte-identical local copies (digest-copy.ts, digest-posted.ts) pinned by the copy-drift test; deployed, OPTIONS 200 with job-alerts.2026-12-12.4. No other function imports a sibling function's folder.
- [x] Publish requested; live site serves 83a57d762, which contains both requested commits. Then applied unchanged 20261207150000 as drizzle 0304 (byte-exact). Never-apply files untouched.
- [x] Existing regression checks passed: 84 tests across nine files. Latest preview build OK. Live schema read-back also confirms tracker protection, atomic request counting and preserved webhook completion.

# Open tasks — 2026-12-05
- [x] Googlebot 403s checked in Cloudflare (Nov 28–Dec 5): Google addresses had 332 successful job-page requests and zero 403s; 2,215 refusals came from other addresses (2,206 from two US ISP addresses). Both job rules already exempt verified bots. No rule changed.
- [x] Owner confirmed the $45/month subscription; renewal cancelled in Stripe and verified by read-back. Paid access ends January 4, 2027 at 16:07 UTC; no refund or immediate termination requested.

# Deployment checklist 55ea9bc59 — 2026-11-22
- [x] Synced checkout is exactly 55ea9bc59120d189b1e1fbdb6c6d85501da81ff2; all requested source files are present.
- [x] Applied 20261121130000, 20261206100000, 20261206110000, and 20261206130000 unchanged, individually in that order as drizzle 0283–0286; all byte-exact, all self-checks passed, live database read-back confirmed. No failures, retries, staging, or never-apply files touched.
- [x] Deployed all eight requested functions; every OPTIONS response returned 200 and the exact requested x-fn-build. Generated the deployment ledger record; 62 connector regression tests passed.
- [x] Homepage initially served older 043571bb; requested frontend publish, then one subsequent fetch confirmed HTTP 200 and exact commit 55ea9bc59120d189b1e1fbdb6c6d85501da81ff2. Latest preview build OK; function and source migration folders unchanged. Older critical pitch-writing scan finding disclosed; no security code changed.

# Deployment checklist dce1abd09
- [x] Apply eight unchanged migrations in uploaded order (drizzle 0275–0282); all self-checks passed, every copy byte-exact, no retries or staging. Never-apply list untouched.
- [x] Deploy all 14 functions and verify every requested OPTIONS build (all 200, all exact matches).
- [x] Status first reported sliceStats.build 2026-09-09.103 at 16:33 UTC; applied unchanged data-only 20261117110000 through the data query tool and recorded it in appliedOutsideDrizzle. Live read-back: catalogSize = catalogHighwater = 44163, orphanPruneBlocked = false.
- [x] Live homepage serves dce1abd09b80f9a0c5ae9c5165cd6a08eac90511; no redundant frontend publish. Checkout started at exactly requested commit; no fetch or pull needed.
- [x] Resolve carried-over preview test typing error; upload test passed 7 tests, six existing deployment-rule test files passed 39 tests. Latest preview build OK. Function and source migration folders unchanged.

# Previous deployment checklist 9c9234e9a — resumed round A
- [x] Confirm requested commit is included; re-run deployment ledger on HEAD 66f895a6. Ledger agrees with all 29 pre-deploy migrations, 64 functions and four gated migrations; no order, late-migration, unreachable or build conflicts.
- [x] Apply first 14 pre-deploy migrations individually in uploaded order (drizzle 0244–0257); source files untouched. Applied 0245 differs from source by two indentation spaces on one self-check line, with no SQL behavior difference; every other applied copy is byte-identical.
- [x] Confirm HEAD is exactly requested commit 9c9234e9a; corrected unapplied source now names scan_industry_known. Owner accepts applied 0245 whitespace difference.
- [x] Apply steps 1.1–1.7 in order: 20261112170000, 180000, 181000, 182000, 190000, 191000, 191500. Six schema migrations applied as drizzle 0258–0263, all byte-exact against source. Data-only 20261112190000 ran unchanged through the data query tool, passed its self-check, and is recorded in appliedOutsideDrizzle. Live read-back confirmed scan refund/helper, four refused wage tokens, retention, first-read preservation, revenue corrections, and both trend watch gates.
- [x] Continue at 1.8 through 20261112211000 under uploaded 2026-11-18 continuation, HEAD 4fe791740. Eight unchanged files applied individually as drizzle 0264–0271. Staged lengths and MD5 values matched every source byte, including both owner-specified large-file fingerprints. No failures or retries; live catalogue confirms returned-role rules, ghost window columns, scan floor, staffing exclusion, fit refund table and shortlist deletion functions.
- [x] Deploy all 64 listed functions in four batches; all 64 OPTIONS responses answer the exact requested x-fn-build. Stripe webhook OPTIONS is 405 with the correct build marker; other 63 are 200. Function source files untouched.
- [x] Apply four gated updates in order after required build verification: affiliate migrations as drizzle 0272–0274; data-only 20261112163000 executed unchanged through the data query tool and recorded in appliedOutsideDrizzle. All staged gated files match their source bytes, including affiliate sign-in length 39180 and MD5 f3fd812dedf9347deb8a9ef81f0216d4. Self-checks passed.
- [x] Live homepage serves data-commit-sha 4fe7917403ff8e1ce4ec468fdf2d3114d7cee40c; no redundant frontend publish.
- [x] Previous-turn preview test typing fix retained; current preview build OK. The previously refused give_back_scan_day function now exists, confirmed by live read-back this turn.
- [x] Never-apply files excluded; preserve migration files and function sources.

# Deployment checklist 28dfff716
- [x] HEAD is exactly 28dfff716; five migrations applied unchanged in order as drizzle 0324–0328, each byte-identical to its source. 20261231081000 stopped three times with 55P03 while the hourly refresh-stats-cache job held job_board_closures, then applied on the retry its note allows.
- [x] account-settings 2026-12-30.1, agent-mcp 2026-12-31.2, job-alerts 2026-12-30.1, layoff-filings 2026-12-30.7, nl-search 2026-12-31.1 deployed; live OPTIONS match.
- [ ] job-board .130 NOT deployed: refused as too large (4.5 MB upload: job-board 3.02 MB incl. sources.ts 1.77 MB, plus _shared 1.30 MB). Live stays at .126. Waits on the owner trimming the source in the repository; function sources left untouched.
- [x] Live homepage already serves data-commit-sha 28dfff716; no redundant frontend publish.
- [x] Never-apply files excluded.
