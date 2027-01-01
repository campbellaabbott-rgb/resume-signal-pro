/**
 * PROVING AN ACCOUNT MAY POST FOR AN EMPLOYER, OR AS ITSELF (self-post R2;
 * design §2.2, §12.1; review H1, H5, H6, L4).
 *
 * A WORK ADDRESS. The poster types name@acme.com, the organisation's name and
 * whether it is an agency. Before any mail:
 *   - the address parses (ASCII, RFC-shaped, ≤ 254) and has a registrable
 *     domain (the full Public Suffix List, domain-proof.ts);
 *   - disposable mail is refused, free webmail is refused;
 *   - an ATS/hosting vendor's mailbox (vendorHost) and resumebooster.work are
 *     refused: those mailboxes belong to the vendor, not the employer;
 *   - the MAIL HOST must BE the registrable domain (x@alumni.stanford.edu
 *     proves alumni.stanford.edu, which is refused here: review H5);
 *   - a domain under a private-section public suffix (herokuapp.com,
 *     vercel.app, github.io …) is refused (review L4);
 *   - the domain has an MX record (no A/AAAA fallback: L4).
 * Then a 6-digit code, hashed under the server's secret, valid 30 minutes,
 * 5 wrong tries, single use, is mailed to that address naming the account
 * that asked. Nothing else proves the address except a Google sign-in IN THIS
 * SESSION whose Workspace `hd` claim is the domain (review H6).
 *
 * AN INDIVIDUAL (projects only, owner answer Q6). The code goes to the
 * account's own address; free mail is allowed here, disposable mail is not.
 * The code and its tries are kept in the append-only audit trail (R1 gives an
 * individual no claim row), and the proven address's hash is written there on
 * success, so a later change of the account's address is not "proven".
 */
import { registrableDomain, vendorHost, publicSuffixLabels } from "./domain-proof.ts";
import { isDisposable, isFreeMail, isSharedMailbox } from "./free-mail.ts";
import { CODE_MINUTES, CODE_TRIES, PROOF_DAYS, RESEND_AFTER_SEC } from "./config.ts";
import { type Caller, type Deps, LIMITS, Refusal, Unavailable, giveBack, logEvent, mailFooter, nowIso, queueMail, refuse, secretOf, take } from "./ctx.ts";
import { codeMail, mailLocale } from "./mail-copy.ts";
import { DAY_MS, employerToken, hmacHex, individualToken, maskEmail, sameHex, sha256Hex, sixDigitCode } from "./util.ts";
import type { Row } from "./db.ts";
import { carriedCandidates } from "./carried.ts";
import { jwtClaims } from "../../_shared/website-session.ts";
import { rdapCreated } from "./fetch-chain.ts";

/** Second-level labels under a country code that the ICANN section uses (co.uk, com.au, gob.mx …). */
const ICANN_SLD = new Set(["co", "com", "org", "net", "ac", "gov", "edu", "ltd", "plc", "ne", "or", "gob", "nic", "mil", "sch", "gv", "go", "nhs", "gen", "ind", "firm", "biz", "info", "nom", "int", "web", "res", "tm", "mod", "police", "judiciary", "nhs", "ed", "lg", "gouv", "govt", "nz", "school", "kiwi", "iwi", "health", "maori", "cri", "geek", "parliament", "mus", "pro", "law", "med", "art", "per", "busan", "seoul", "edu", "or", "re", "ha", "hs", "kg", "ms", "es", "sc"]);

/** A domain whose public suffix comes from the list's PRIVATE section (a hosting platform's tenants). Approximate, by shape. */
export function underPrivateSuffix(registrable: string): boolean {
  const labels = registrable.split(".");
  const n = publicSuffixLabels(labels);
  if (n < 2) return false;
  const suffix = labels.slice(-n);
  const tld = suffix[suffix.length - 1];
  if (tld.length > 2) return true; // a multi-label suffix under a generic TLD: herokuapp.com, vercel.app, github.io
  if (n === 2) return !ICANN_SLD.has(suffix[0]) && suffix[0].length > 4;
  // Three or more labels under a country code: Japan's and the US's locality names are ICANN; the rest are platforms.
  if (tld === "jp" || tld === "us") return false;
  return true;
}

export type AddressVerdict = { ok: true; email: string; host: string; domain: string } | { ok: false; code: string };

/** Everything about a work address that needs no network (design §2.2 steps 3a-3d, H5, L4). */
export function judgeWorkAddress(raw: unknown): AddressVerdict {
  const email = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (!email || email.length > 254 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9.-]{3,253}$/.test(email)) return { ok: false, code: "bad_email" };
  const [local, host] = email.split("@");
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..") || host.includes("..") || host.startsWith(".") || host.endsWith(".") || host.startsWith("-")) return { ok: false, code: "bad_email" };
  const domain = registrableDomain(host);
  if (!domain) return { ok: false, code: "bad_email" };
  if (isDisposable(domain) || isDisposable(host)) return { ok: false, code: "disposable_mail" };
  if (isFreeMail(domain)) return { ok: false, code: "free_mail" };
  if (domain === "resumebooster.work") return { ok: false, code: "own_domain" };
  if (vendorHost(host)) return { ok: false, code: "vendor_domain" };
  if (host !== domain) return { ok: false, code: "mail_host_not_registrable" };
  if (underPrivateSuffix(domain)) return { ok: false, code: "psl_private" };
  return { ok: true, email, host, domain };
}

/**
 * The provider shortcut (review H6): this session was made by a Google
 * sign-in, the Google identity verified exactly this address, and its
 * Workspace hosted-domain claim is the domain. A stored proof never counts.
 */
export function googleWorkspaceProof(user: Caller["user"], jwt: string, email: string, domain: string): boolean {
  // The session's own amr (parsed, never a text search: user_metadata rides in the same token) says oauth,
  // and the Google identity was signed in to for THIS session (review 2): a stored identity from a job
  // left long ago never proves the address again.
  const claims = jwtClaims(jwt);
  const amr = Array.isArray(claims?.amr) ? claims!.amr as Array<{ method?: unknown }> : [];
  if (!amr.some((m) => m && typeof m === "object" && m.method === "oauth")) return false;
  const iat = Number(claims?.iat);
  if (!Number.isFinite(iat)) return false;
  return (user.identities ?? []).some((i) => {
    if (i?.provider !== "google") return false;
    const signedIn = Date.parse(String(i.last_sign_in_at ?? ""));
    if (!Number.isFinite(signedIn) || signedIn < (iat - 120) * 1000) return false;
    const d = (i.identity_data ?? {}) as Record<string, unknown>;
    const verified = d.email_verified === true || d.email_verified === "true";
    const claims = (d.custom_claims ?? {}) as Record<string, unknown>;
    const hd = String(claims.hd ?? d.hd ?? "").toLowerCase();
    return verified && String(d.email ?? "").toLowerCase() === email && hd === domain;
  });
}

const codeHash = (deps: Deps, scope: string, code: string) => hmacHex(secretOf(deps), `self-post-code:${scope}:${code}`);
/** An address's keyed fingerprint (never a plain hash a guess could be matched against). */
const emailKey = (deps: Deps, email: string) => hmacHex(secretOf(deps), `self-post-email:${email}`);

export const proofCurrent = (claim: Row | null | undefined, nowMs: number): boolean =>
  !!claim && claim.status === "verified" && !claim.anonymised_at && Number.isFinite(Date.parse(String(claim.verified_at ?? ""))) &&
  nowMs - Date.parse(String(claim.verified_at)) < PROOF_DAYS * DAY_MS;

/** Shared limits for any code mail: per account, per network, overall. */
async function codeLimits(deps: Deps, caller: Caller, addressKey: string): Promise<Array<[readonly [string, number, number], string]>> {
  const taken: Array<[readonly [string, number, number], string]> = [];
  const steps: Array<[readonly [string, number, number], string]> = [
    [LIMITS.codePerAddress, (await sha256Hex(`addr:${addressKey}`)).slice(0, 40)],
    [LIMITS.codePerAccount, caller.user.id],
    [LIMITS.codePerNetwork, caller.network],
    [LIMITS.codeOverall, "all"],
  ];
  try {
    for (const [lim, b] of steps) {
      await take(deps, lim, b);
      taken.push([lim, b]);
    }
  } catch (e) {
    for (const [lim, b] of taken) await giveBack(deps, lim, b);
    throw e;
  }
  return taken;
}

async function requirePoster(deps: Deps, userId: string): Promise<Row> {
  const [p] = await deps.db.select("self_post_posters", "*", [["user_id", "eq", userId]]);
  if (!p) throw refuse(403, "terms_required");
  if (p.status === "suspended") throw refuse(403, "poster_suspended");
  return p;
}

// ── domain ───────────────────────────────────────────────────────────────────

export async function verifyRequestDomain(deps: Deps, caller: Caller, body: Row): Promise<Row> {
  await requirePoster(deps, caller.user.id);
  const v = judgeWorkAddress(body.email);
  if (v.ok === false) throw refuse(400, v.code);
  const displayName = typeof body.displayName === "string" ? body.displayName.replace(/\s+/g, " ").trim() : "";
  if (displayName.length < 1 || displayName.length > 120 || /[<>]/.test(displayName)) throw refuse(400, "bad_request", { field: "displayName" });
  if (typeof body.isAgency !== "boolean") throw refuse(400, "bad_request", { field: "isAgency" });
  const loc = mailLocale(body.locale);

  const [employer] = await deps.db.select("self_post_employers", "domain, status", [["domain", "eq", v.domain]]);
  if (employer?.status === "banned") throw refuse(403, "domain_banned");

  const mx = await deps.mx(v.domain);
  if (mx === "unknown") throw new Unavailable("mx");
  if (mx === "none") throw refuse(400, "no_mx");

  const now = deps.now();
  const [claim] = await deps.db.select("self_post_domains", "*", [["user_id", "eq", caller.user.id], ["domain", "eq", v.domain]]);
  if (claim?.last_sent_at && claim.work_email === v.email) {
    const wait = RESEND_AFTER_SEC - Math.floor((now.getTime() - Date.parse(claim.last_sent_at)) / 1000);
    if (wait > 0) throw refuse(429, "resend_too_soon", { resendAfterSec: wait });
  }

  // The Workspace shortcut: verified at once, no code, no mail.
  if (googleWorkspaceProof(caller.user, caller.jwt, v.email, v.domain)) {
    const row = await upsertClaim(deps, caller.user.id, v, displayName, body.isAgency, { status: "verified", verified_at: nowIso(deps), verified_by: "provider", code_hash: null, code_expires_at: null, code_tries: 0 }, claim);
    await ensureEmployer(deps, v.domain, displayName, body.isAgency, caller.user.id);
    await logEvent(deps, { domain: v.domain, user_id: caller.user.id, actor: "poster", action: "domain_verified", reason_code: "provider" });
    return { sent: true, domain: v.domain, resendAfterSec: 0, codeExpiresInMin: 0, verified: true, claim: await claimView(deps, row) };
  }

  const taken = await codeLimits(deps, caller, v.email);
  const code = sixDigitCode();
  const expires = new Date(now.getTime() + CODE_MINUTES * 60_000).toISOString();
  const row = await upsertClaim(deps, caller.user.id, v, displayName, body.isAgency, {
    // A re-proof keeps a verified claim verified until the new code is typed.
    ...(claim?.status === "verified" ? {} : { status: "pending" }),
    code_expires_at: expires, code_tries: 0, last_sent_at: nowIso(deps),
  }, claim);
  await deps.db.update("self_post_domains", { code_hash: await codeHash(deps, row.id, code) }, [["id", "eq", row.id]]);
  const mail = codeMail(loc, { who: maskEmail(String(caller.user.email ?? "an account")), target: v.domain, code, minutes: CODE_MINUTES }, mailFooter());
  const queued = await queueMail(deps, { to: v.email, ...mail, label: "self-post-code", idempotencyKey: `sp-code:${row.id}:${expires}` });
  if (!queued) {
    for (const [lim, b] of taken) await giveBack(deps, lim, b);
    await deps.db.update("self_post_domains", { last_sent_at: claim?.last_sent_at ?? null }, [["id", "eq", row.id]]);
    throw new Unavailable("mail queue");
  }
  await logEvent(deps, { domain: v.domain, user_id: caller.user.id, actor: "poster", action: "domain_code_sent" });
  return { sent: true, domain: v.domain, resendAfterSec: RESEND_AFTER_SEC, codeExpiresInMin: CODE_MINUTES };
}


async function upsertClaim(deps: Deps, userId: string, v: { email: string; domain: string }, displayName: string, isAgency: boolean, patch: Row, existing: Row | undefined): Promise<Row> {
  const base = { work_email: v.email, requested_display_name: displayName, requested_is_agency: isAgency, updated_at: nowIso(deps), ...patch };
  if (existing) {
    // Changing the address of a verified claim re-opens it: the new address is unproven.
    const changed = existing.work_email !== v.email;
    const [row] = await deps.db.update("self_post_domains", { ...base, ...(changed && patch.status !== "verified" ? { status: "pending" } : {}), anonymised_at: null }, [["id", "eq", existing.id]]);
    return row;
  }
  const row = await deps.db.insert("self_post_domains", { user_id: userId, domain: v.domain, ...base, status: patch.status ?? "pending" });
  if (!row) throw new Unavailable("claim insert");
  return row;
}

export async function verifyConfirmDomain(deps: Deps, caller: Caller, body: Row): Promise<Row> {
  await requirePoster(deps, caller.user.id);
  const domain = typeof body.domain === "string" ? body.domain.trim().toLowerCase() : "";
  const code = typeof body.code === "string" ? body.code.trim() : "";
  if (!domain || !/^\d{6}$/.test(code)) throw refuse(400, !/^\d{6}$/.test(code) ? "code_wrong" : "bad_request");
  const [claim] = await deps.db.select("self_post_domains", "*", [["user_id", "eq", caller.user.id], ["domain", "eq", domain]]);
  if (claim && Number(claim.code_tries) >= CODE_TRIES) throw refuse(400, "code_tries");
  if (!claim || !claim.code_hash) throw refuse(400, "code_expired");
  if (!Number.isFinite(Date.parse(String(claim.code_expires_at))) || Date.parse(claim.code_expires_at) <= deps.now().getTime()) throw refuse(400, "code_expired");
  await take(deps, LIMITS.confirmPerAccount, caller.user.id);
  // The try is spent BEFORE the comparison, atomically (review 1): parallel guesses each take a count,
  // and the sixth is refused whatever the code_tries column was read as.
  try {
    await take(deps, LIMITS.domainTries, `${claim.id}:${Date.parse(claim.code_expires_at)}`);
  } catch (e) {
    if (e instanceof Refusal) {
      await deps.db.update("self_post_domains", { code_tries: CODE_TRIES, code_hash: null }, [["id", "eq", claim.id], ["code_hash", "eq", claim.code_hash]]);
      throw refuse(400, "code_tries");
    }
    throw e;
  }
  const want = await codeHash(deps, claim.id, code);
  if (!sameHex(want, String(claim.code_hash))) {
    // Counted only against the value read: two guesses racing cannot both be the "first".
    const tries = Number(claim.code_tries) + 1;
    await deps.db.update("self_post_domains", { code_tries: tries, ...(tries >= CODE_TRIES ? { code_hash: null } : {}) }, [["id", "eq", claim.id], ["code_tries", "eq", claim.code_tries]]);
    throw refuse(400, tries >= CODE_TRIES ? "code_tries" : "code_wrong", { triesLeft: Math.max(0, CODE_TRIES - tries) });
  }
  // Single use: only the row still holding this very hash is verified.
  const [row] = await deps.db.update("self_post_domains", {
    status: "verified", verified_at: nowIso(deps), verified_by: "code", code_hash: null, code_expires_at: null, code_tries: 0, updated_at: nowIso(deps),
  }, [["id", "eq", claim.id], ["code_hash", "eq", claim.code_hash]]);
  if (!row) throw refuse(400, "code_expired");
  const employer = await ensureEmployer(deps, domain, String(claim.requested_display_name ?? domain), claim.requested_is_agency === true, caller.user.id);
  await logEvent(deps, { domain, user_id: caller.user.id, actor: "poster", action: "domain_verified", reason_code: "code", note: employer.forcedAgency ? `agency label forced (${employer.row.agency_basis})` : null });
  return { domain: await claimView(deps, row) };
}

/** The staffing-vocabulary name screen (a copy of scripts/tag-agencies.mjs AGENCY_NAME). */
const AGENCY_NAME = /\b(staffing|recruit(ing|ment|er)?s?|headhunt|personnel|manpower|employment\s+(agency|services)|placements?\b|temp\s|outsourc|bpo\b|int[eé]rim|travail\s+temporaire|trabajo\s+temporal)\b|\b(uitzend|zeitarbeit|personaldienst|jobandtalent)/i;
export const agencyByName = (name: string, domain: string) => AGENCY_NAME.test(`${name} ${domain.replace(/[.-]/g, " ")} `);

/**
 * The employer row, made by the first verified poster (design §2.2: the first
 * proposes the name and the agency answer; later posters inherit both). The
 * agency label is forced on by a carried agency board at the domain or the
 * name screen. Its carried tokens, RDAP age and MX are read once here.
 */
export async function ensureEmployer(deps: Deps, domain: string, displayName: string, isAgency: boolean, _userId: string): Promise<{ row: Row; forcedAgency: boolean }> {
  const [have] = await deps.db.select("self_post_employers", "*", [["domain", "eq", domain]]);
  if (have) return { row: have, forcedAgency: false };
  const carried = await carriedCandidates(deps, { domain, displayName }).catch(() => null);
  const ownTokens = carried?.own ?? [];
  let basis: string = "declared";
  let agency = isAgency;
  if (!agency && carried?.ownAgency) { agency = true; basis = "catalogue"; }
  else if (!agency && agencyByName(displayName, domain)) { agency = true; basis = "name_screen"; }
  const created = await rdapCreated(domain, { fetch: deps.fetch, resolve: deps.resolve }).catch(() => null);
  const row = await deps.db.insert("self_post_employers", {
    domain, token: employerToken(domain), display_name: displayName.slice(0, 120), is_agency: agency, agency_basis: basis,
    carried_tokens: ownTokens, rdap_created: created, rdap_checked_at: nowIso(deps), mx_ok: true,
  }, { ignoreConflictOn: "domain" });
  if (row) return { row, forcedAgency: agency !== isAgency };
  const [again] = await deps.db.select("self_post_employers", "*", [["domain", "eq", domain]]);
  if (!again) throw new Unavailable("employer insert");
  return { row: again, forcedAgency: false };
}

export async function claimView(deps: Deps, claim: Row): Promise<Row> {
  const [e] = await deps.db.select("self_post_employers", "*", [["domain", "eq", claim.domain]]);
  const verifiedAt = claim.verified_at ? String(claim.verified_at) : null;
  return {
    domain: claim.domain,
    workEmailMasked: claim.work_email ? maskEmail(String(claim.work_email)) : "***",
    status: claim.status,
    displayName: e?.display_name ?? claim.requested_display_name ?? claim.domain,
    isAgency: e ? e.is_agency === true : claim.requested_is_agency === true,
    agencyBasis: e?.agency_basis ?? null,
    verifiedAt,
    proofExpiresAt: verifiedAt ? new Date(Date.parse(verifiedAt) + PROOF_DAYS * DAY_MS).toISOString() : null,
    employerStatus: e?.status ?? "active",
    sharedMailbox: isSharedMailbox(String(claim.domain)),
  };
}

// ── individual ───────────────────────────────────────────────────────────────

/** First name + last initial, the way it shows on every card ("Jane D."). */
export function individualName(raw: unknown): string | null {
  const s = typeof raw === "string" ? raw.normalize("NFKC").replace(/\s+/g, " ").trim() : "";
  if (s.length < 2 || s.length > 60 || /[<>@/\\:]|https?|www\./i.test(s) || /\d{3,}/.test(s)) return null;
  return s;
}

export function profileUrl(raw: unknown): string | null | "bad" {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw !== "string" || raw.length > 300) return "bad";
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443") || !u.hostname.includes(".")) return "bad";
    const s = u.toString();
    return /^https:\/\/[^\s/@]+(\/\S*)?$/.test(s) && s.length <= 300 ? s : "bad";
  } catch {
    return "bad";
  }
}

/** The account's own address, for an individual's code: proven at verify-confirm, never trusted before. */
function accountAddress(caller: Caller): { email: string; domain: string } {
  const email = String(caller.user.email ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw refuse(400, "bad_email");
  const domain = registrableDomain(email.split("@")[1]) || email.split("@")[1];
  if (isDisposable(domain)) throw refuse(400, "disposable_mail");
  return { email, domain };
}

export async function verifyRequestIndividual(deps: Deps, caller: Caller, body: Row): Promise<Row> {
  const poster = await requirePoster(deps, caller.user.id);
  const name = individualName(body.displayName);
  if (!name) throw refuse(400, "bad_request", { field: "displayName" });
  const profile = profileUrl(body.profileUrl);
  if (profile === "bad") throw refuse(400, "bad_request", { field: "profileUrl" });
  const { email } = accountAddress(caller);
  const loc = mailLocale(body.locale);

  const last = await lastEvent(deps, caller.user.id, "individual_code_sent");
  if (last) {
    const wait = RESEND_AFTER_SEC - Math.floor((deps.now().getTime() - Date.parse(last.created_at)) / 1000);
    if (wait > 0) throw refuse(429, "resend_too_soon", { resendAfterSec: wait });
  }
  const taken = await codeLimits(deps, caller, email);
  const code = sixDigitCode();
  const nonce = crypto.randomUUID();
  const expires = new Date(deps.now().getTime() + CODE_MINUTES * 60_000).toISOString();
  // Nothing personal goes in the append-only trail (review 5): the code's and the address's keyed hashes only.
  // The name and link wait on the poster row, whose columns delete-account clears; an individual who already
  // has a public name keeps it until the new code is typed.
  const pending = { n: nonce, h: await codeHash(deps, `ind:${caller.user.id}:${nonce}`, code), exp: expires, e: await emailKey(deps, email) };
  if (!poster.individual_token) {
    await deps.db.update("self_post_posters", { individual_name: name, individual_profile_url: profile, updated_at: nowIso(deps) }, [["user_id", "eq", caller.user.id]]);
  }
  const mail = codeMail(loc, { who: maskEmail(email), target: null, code, minutes: CODE_MINUTES }, mailFooter());
  const queued = await queueMail(deps, { to: email, ...mail, label: "self-post-code", idempotencyKey: `sp-ind:${nonce}` });
  if (!queued) {
    for (const [lim, b] of taken) await giveBack(deps, lim, b);
    throw new Unavailable("mail queue");
  }
  await logEvent(deps, { user_id: caller.user.id, actor: "poster", action: "individual_code_sent", note: JSON.stringify(pending) });
  void poster;
  return { sent: true, resendAfterSec: RESEND_AFTER_SEC, codeExpiresInMin: CODE_MINUTES, emailMasked: maskEmail(email) };
}

async function lastEvent(deps: Deps, userId: string, action: string): Promise<Row | null> {
  const [e] = await deps.db.select("self_post_events", "*", [["user_id", "eq", userId], ["action", "eq", action]], { order: { col: "id", asc: false }, limit: 1 });
  return e ?? null;
}

export async function verifyConfirmIndividual(deps: Deps, caller: Caller, body: Row): Promise<Row> {
  await requirePoster(deps, caller.user.id);
  const code = typeof body.code === "string" ? body.code.trim() : "";
  if (!/^\d{6}$/.test(code)) throw refuse(400, "code_wrong");
  const sent = await lastEvent(deps, caller.user.id, "individual_code_sent");
  if (!sent) throw refuse(400, "code_expired");
  let p: Row;
  try { p = JSON.parse(String(sent.note ?? "")); } catch { throw refuse(400, "code_expired"); }
  if (!p?.n || !p?.h || Date.parse(String(p.exp)) <= deps.now().getTime()) throw refuse(400, "code_expired");
  // Spent: a verification after this code was sent used it.
  const used = await deps.db.select("self_post_events", "id", [["user_id", "eq", caller.user.id], ["action", "in", ["individual_verified", "individual_code_spent"]], ["id", "gt", sent.id]], { limit: 1 });
  if (used.length) throw refuse(400, "code_expired");
  const { email } = accountAddress(caller);
  if (!sameHex(await emailKey(deps, email), String(p.e))) throw refuse(400, "code_expired");
  try {
    await take(deps, ["sp-ind-tries", CODE_TRIES, CODE_MINUTES], `${caller.user.id.slice(0, 36)}:${String(p.n).slice(0, 20)}`);
  } catch (e) {
    if (e instanceof Refusal) throw refuse(400, "code_tries");
    throw e;
  }
  const want = await codeHash(deps, `ind:${caller.user.id}:${p.n}`, code);
  if (!sameHex(want, String(p.h))) throw refuse(400, "code_wrong");

  const [poster] = await deps.db.select("self_post_posters", "*", [["user_id", "eq", caller.user.id]]);
  const now = nowIso(deps);
  let token = poster?.individual_token ?? null;
  let row: Row | undefined;
  for (let i = 0; i < 4 && !row; i++) {
    token = token ?? individualToken();
    try {
      [row] = await deps.db.update("self_post_posters", {
        individual_token: token, individual_name: poster?.individual_name ?? null, individual_profile_url: poster?.individual_profile_url ?? null,
        individual_email_proven_at: now, updated_at: now,
      }, [["user_id", "eq", caller.user.id]]);
    } catch (e) {
      if ((e as { code?: string }).code === "23505" && !poster?.individual_token) { token = null; continue; }
      throw e;
    }
  }
  if (!row) throw new Unavailable("individual token");
  await logEvent(deps, { user_id: caller.user.id, actor: "poster", action: "individual_verified", note: String(p.e) });
  return { individual: await individualView(deps, caller, row) };
}

/** The proven address of an individual: the account's address only while it is the one the last code proved. */
export async function individualProvenEmail(deps: Deps, caller: Caller): Promise<string | null> {
  const v = await lastEvent(deps, caller.user.id, "individual_verified");
  const email = String(caller.user.email ?? "").trim().toLowerCase();
  if (!v || !email) return null;
  return sameHex(await emailKey(deps, email), String(v.note ?? "")) ? email : null;
}

export async function individualView(deps: Deps, caller: Caller, poster: Row): Promise<Row> {
  const monthAgo = new Date(deps.now().getTime() - 30 * DAY_MS).toISOString();
  const mine = await deps.db.select("self_posts", "id, status, created_at, first_posted_at", [["author_user_id", "eq", caller.user.id], ["poster_kind", "eq", "individual"]]);
  return {
    displayName: poster.individual_name,
    profileUrl: poster.individual_profile_url ?? null,
    provenEmailMasked: maskEmail(String(caller.user.email ?? "")),
    status: poster.status,
    liveProjects: mine.filter((r) => r.status === "live").length,
    projectsThisMonth: mine.filter((r) => r.first_posted_at && String(r.first_posted_at) >= monthAgo).length,
  };
}
