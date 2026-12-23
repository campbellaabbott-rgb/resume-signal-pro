# Your account in Claude and ChatGPT: design (2026-12-19)

Status: DESIGN ONLY. Nothing here is built. It needs the owner decisions in section 7 first.

Goal (owner 2026-12-19, north star "a platform that helps people get jobs"): a person who has signed in can ask Claude or ChatGPT things like "which of my saved jobs should I apply to first?", "what's new at the companies I follow?" or "match me against my résumé". The answer comes from their own Resume Booster account, with their consent, through the connector we already run (`supabase/functions/agent-mcp`).

## 1. What exists today (read from the code, this branch)

- **Three ways in.** agent-mcp accepts no credential (the keyless tools), a pasted `rb_live_` key, or an OAuth bearer.
  - Where the credential is read: `agent-mcp/index.ts` ~6333–6405.
  - How the bearer is checked: `verifyOAuthBearer` in `agent-mcp/oauth.ts` ~339–365. It checks iss, aud = `MCP_URL`, client_id, the sub uuid, exp and nbf, and the signature: GoTrue `/auth/v1/user` for HS256, or JWKS.
  - What a valid bearer becomes: `subToKeyHash` (oauth.ts ~402–437) maps the person to their one live `api_keys` row, or mints one with `p_via 'oauth'`. After that it is metered exactly like a pasted key.
- **The authorization server** is Supabase Auth's built-in OAuth 2.1 server, and it is **off**.
  - Consent page: `src/pages/OAuthConsent.tsx` (`/oauth/consent`).
  - The only scope is `email` (`CONNECTOR_SCOPES`; `OAUTH_SCOPE` in oauth.ts).
  - The wording of the grant never mentions account data.
- **Connector tokens are fenced.**
  - The access-token hook rebinds a connector token to `aud = MCP_URL` and role `mcp_client` (migrations `20261103160000`).
  - The restrictive policy `a_connector_token_reaches_no_row` covers every RLS table (migration `20261103161000`).
  - Site functions refuse connector tokens with `websiteTokenRefusal`.
  - agent-mcp reads with the service role only.
- **Open hole S9-001.** GoTrue `/auth/v1/user` accepts a connector token, so a connector could read or change the account's email or password. This is why sign-in stays off.
- **No tool reads the account data in question.** No agent-mcp file reads `user_applications`, `user_profiles.matching_resume_text`, `user_scans` or `user_job_searches`.
  - `ACCOUNT_TOOLS = []` (index.ts ~2241) is an empty slot ready for them.
  - The only per-user reads today are account standing (Pro / plan) through `keyOwner()`.
- **Revoking is half done.** The Connected AIs card revokes the `api_keys` row (`account-settings` `revoke_connector`), but nothing revokes the Supabase OAuth grant. A still-valid token plus a revoked key makes `subToKeyHash` mint a **new** key. This has to be fixed before any account data is exposed (section 5, R2).
- **Owner decisions already recorded** (`~/.config/resumebooster/agent-first-2026-11-21/plan-v2-resolutions-2026-11-21.json`):
  - D-26: after sign-in, matching uses the saved profile and the Found list is readable in Claude, gated on S9-001 and the privacy row.
  - D-09 / PL-08: tracker writes are cut from that program and held for the sign-in security review.
  - C1: a signed-in tracker row is stamped with which AI app wrote it.
  - D-05: no directory submission before sign-in works.

## 2. Flows

### 2.1 Connect (one time)
1. The person adds the connector in Claude or ChatGPT. Both are marked `oauth: true` in `src/config/mcp-tools.ts`.
2. The host discovers the protected-resource metadata (oauth.ts) and sends the person to the Supabase authorization endpoint. The person signs in on **our own address**.
3. `/oauth/consent` shows the client name, the redirect host and **each requested scope as a plain sentence** (section 3), each one with its own checkbox. Only `email` is preselected. Account scopes are opt-in, one by one.
4. Approve. The token carries the granted scopes. agent-mcp maps sub to the account's key row, as it does today, and also reads the granted scopes from the token.

### 2.2 Use
- `tools/list` for a token lists only the account tools its scopes allow. Without a scope the tool is not listed. If it is called anyway, the answer is a refusal that names the scope and links `/account#connected`.
- Every account tool reads with the service role, filtered by `user_id = sub`, **inside one SECURITY DEFINER reader per tool** that takes the user id from the verified token and never from the request body. The tool body never builds a query from caller input.
- Each answer ends with a provenance line, for example "From your Resume Booster account, read <time>". It never includes another person's data.

### 2.3 See and revoke
- The Connected AIs card (`#connected`) lists each connected app with its scopes, when it was granted and when it was last used, plus a Revoke button.
- Revoke must do all three of these:
  - revoke the Supabase OAuth grant (needs an Auth admin call; to be verified);
  - revoke the key row;
  - stop `subToKeyHash` re-minting for that client until the person connects again. A tombstone keyed on (user, client_id) does this.
- Deleting the account revokes everything. The data export lists the connections.

## 3. Scopes (proposed)

| Scope | Sentence on the consent screen | Tools it opens |
|---|---|---|
| `email` (exists) | See your email address and your daily allowance | key_status |
| `tracker:read` | See the jobs you saved and applied to: company, role, stage, dates, and what happened to each posting | `my_tracker`, `my_closing_soon` |
| `resume:read` | Use your matching résumé to rank jobs for you. The text is read for the answer and not stored by the app | `match_my_resume` (fit_resume with no pasted text) |
| `searches:read` | See your saved searches and the companies you follow, and what is new in them | `my_searches`, `my_companies` |
| `tracker:write` (LATER, not in this design's first cut) | Save a job to your tracker and move it between stages | `track_application` (D-09/PL-08 hold) |

No scope ever sends mail, applies, deletes or changes account settings. Any of those stays on the website.

## 4. What is exposed, per tool (first cut, all read-only)

| Tool | Returns | Never returns |
|---|---|---|
| `my_tracker` | Up to 100 rows, newest first: company, role, status, applied_at, status_changed_at, job_id, apply_url, the lifecycle outcome (get_application_lifecycle's own answer), fit_pct | `job_posting` text, notes, kit, interview_at (unless the owner agrees), scan ids |
| `my_closing_soon` | The account's "Closing soon" rows, using the same rule as the page (`src/lib/closing-window.ts`: the gated fill median with its sample, age from the employer's own date) | Any window the employer page would withhold |
| `match_my_resume` | The board matches scored against the matching résumé, like fit_resume | The résumé text itself (it is read inside the function and never echoed). Owner decision O3 |
| `my_searches` | Saved search names, filters, whether email is on, and new-since counts | The digest's unsubscribe tokens and locale internals |
| `my_companies` | Followed employers: the board's hiring verdict (positive only), open roles in the résumé's title, new since last look, any layoff filing in the last 90 days with its source link | Nothing beyond what /account shows |

Every figure obeys the page's rules: hiringRecordGate, "unknown is never no", the employer's own date as a posting's age, and filings printed as filings. One module serves both the page and agent-mcp, as `hiring-record-gate.ts` already does across the two runtimes. `closing-window.ts` would get a `_shared` twin held equal by a test.

## 5. Risks and their answers

- **R1, S9-001 (blocking).** A connector token can change the account's email or password through GoTrue. Nothing in this design ships until a probe shows `/auth/v1/user` refuses connector tokens (401/403), as the existing plan requires.
- **R2, revoke that does not revoke.** Today a revoked key gets re-minted from a live token. This must be fixed (section 2.3) before the first account scope. Otherwise "Revoke" on the account page is false.
- **R3, the scope claim.** Supabase's OAuth server may not support custom scopes or put them on the token.
  - Fallback: store the person's per-client choices in a small grants table (user_id, client_id, scopes, granted_at, revoked_at) written by the consent page, and read by agent-mcp.
  - **That needs a migration and a change to agent-mcp**, so per the brief it is reported here and not built.
- **R4, data leaving for the host.** Whatever a tool returns enters the Claude or ChatGPT conversation and that host's retention policy. The consent sentence must say so. The privacy page (`src/config/mcp-privacy.ts`, a draft awaiting counsel) needs a row per scope before launch. That fits "lawful, not paranoid": the line is the law and explicit access controls.
- **R5, the résumé.** It is the most sensitive field. Default: `resume:read` is used for scoring inside the function and the text is never returned. Returning the text, so the AI could rewrite it, is a separate owner decision (O3).
- **R6, the wrong person.** Every reader takes the user id only from the verified `sub`. A test must show that a body naming another user id is ignored, and that a token for user A cannot reach a row for user B.
- **R7, cost and abuse.** Account tools are keyed (the mapped key row's 1,000 a day and 60 a minute). The reads are small and per user. `match_my_resume` spends the existing fit allowance and no new paid gate.
- **R8, directory policy.** Claude's directory and the ChatGPT app guidelines restrict which personal data a connector may return and require disclosure. The tool descriptions and the privacy row must be checked against both before submission (D-05).
- **R9, stale tokens.** The token lifetime is the Auth JWT expiry. No repo config sets it, so the default applies. Each account read is logged as last_used, so the Connected AIs card can show it.

## 6. Build order (once decided)

1. Close S9-001 and verify it live.
2. Fix revoke: revoke the grant, add the re-mint tombstone. Test that revoke means no further reads.
3. Scopes on the consent page. Use the grants table (R3) if the token cannot carry them.
4. Shared readers (SECURITY DEFINER, `user_id` from the token), plus the `_shared` twins of `closing-window.ts` and the follow helpers.
5. `my_tracker` and `my_closing_soon`, then `my_searches` and `my_companies`, then `match_my_resume`.
6. The privacy page rows, the consent wording in 9 locales, and the Connected AIs card showing scopes.
7. Turn the OAuth server on: an owner dashboard step, with dynamic client registration limited to allowlisted redirect hosts (docs/wave3/agents-api.md owner step 1).

## 7. Owner decisions needed

- **O1.** Turn on Supabase's OAuth 2.1 server once S9-001 is closed, with registration limited to the Claude and ChatGPT redirect hosts. Yes or no.
- **O2.** The first-cut scopes: `tracker:read`, `resume:read`, `searches:read`. Is each one opt-in (unticked) on the consent screen?
- **O3.** Résumé text: scoring only (recommended), or may the AI see the text itself?
- **O4.** Which tracker fields leave: include interview dates? fit_missing keywords? The saved posting text (recommended: no)?
- **O5.** Writes (`tracker:write`, following a company from the AI): stay held under D-09 / PL-08, or open after the security review?
- **O6.** If the token cannot carry scopes, approve a small grants table (a new migration) and the agent-mcp change it needs.
- **O7.** Claude and ChatGPT both at launch, or Claude first (in line with D-10's Claude-only matching)?
- **O8.** Who signs off the privacy rows (counsel), and is that sign-off a launch gate?
