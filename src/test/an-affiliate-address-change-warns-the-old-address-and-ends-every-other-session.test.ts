// @vitest-environment node
/**
 * AN AFFILIATE ADDRESS CHANGE WARNS THE OLD ADDRESS AND ENDS EVERY OTHER
 * SESSION (AUTH-RLS-01, the bug sweep of 2026-11-18).
 *
 * WHAT WAS WRONG. affiliate-account's email-confirm spent the link and moved
 * the account to the new address, and that was all: affiliate_link_use
 * answers the address it replaced ("previous") and the handler dropped it.
 * So a stolen session could ask for a change to an address the thief reads,
 * confirm it there, and the owner heard nothing, while every device signed
 * in to the account (the thief's included) stayed signed in.
 *
 * WHAT HOLDS NOW, by running the shipped handler against the real affiliate
 * SQL (pglite; only the mail transport and the HTTP client are faked):
 *   - a confirmed change mails the old address a transactional notice that
 *     names the new address masked (n***@domain) and says to reply to undo;
 *   - every session of the account ends, so a session taken before the
 *     change can no longer read or change the account;
 *   - the confirming browser keeps its own session when it sends it, and only
 *     when that session is this account's: another affiliate's session is
 *     neither kept for this account nor touched;
 *   - the notice says what was done to the sessions and nothing more: every
 *     device when none was kept, every other device (and that the confirming
 *     one is still signed in) when one was, and no sign-out at all when
 *     ending them failed. A thief who confirms with a stolen session stays
 *     signed in, so a notice that said "every device" would tell the owner
 *     the account was safe when it was not;
 *   - a link that is refused (expired, or an address another affiliate
 *     took) mails nobody and ends nothing;
 *   - the function answers its preflight at 2026-11-21.2 or later.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { loadEdgeHandler, type EdgeHandler } from "./helpers/edge-harness";
import { PgSupabase } from "./helpers/pglite-supabase";
import { bootAffiliateDb, fromAddress, one, q } from "./helpers/affiliate-db";
import { buildIsAtLeast } from "./helpers/fn-build";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

type Mail = { to: string; subject: string; html: string; text?: string; kind: string; cls: string; replyTo?: string; from: string };
const mail: Mail[] = [];
let db: PGlite;
let handler: EdgeHandler;

const DOOR = `
  CREATE TABLE public.mail_door_counts (door text, bucket text, n int, PRIMARY KEY (door, bucket));
  CREATE FUNCTION public.mail_door_take(p_door text, p_bucket text, p_max int, p_window_minutes int) RETURNS boolean LANGUAGE sql AS $$
    INSERT INTO public.mail_door_counts AS c VALUES (p_door, p_bucket, 1)
    ON CONFLICT (door, bucket) DO UPDATE SET n = c.n + 1 RETURNING n <= p_max $$;
`;

beforeAll(async () => {
  db = await bootAffiliateDb({ round: true });
  await db.exec(DOOR);
  const g = globalThis as Record<string, unknown>;
  const env: Record<string, string> = { SUPABASE_URL: "https://harness.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "service_role_key_for_the_harness_0123456789abcdef", RESEND_API_KEY: "re_harness" };
  g.__addrMail = mail;
  g.__addrPg = new PgSupabase(db);
  g.Deno = { env: { get: (k: string) => env[k] }, serve: (h: unknown) => { g.__edgeHandler = h; } };
  handler = await loadEdgeHandler("affiliate-account", {
    "https://esm.sh/@supabase/supabase-js@2": "export const createClient = () => globalThis.__addrPg;",
    "_shared/send-mail.ts": "export async function sendMail(m) { globalThis.__addrMail.push(m); return { ok: true, id: 'em', status: 200, error: null }; }",
  });
}, 180_000);
afterAll(async () => { try { await db.close(); } catch { /* best effort */ } });
beforeEach(() => { mail.length = 0; });

let ipSeq = 0;
const post = async (body: unknown) => {
  const res = await handler(new Request("https://harness.supabase.co/functions/v1/affiliate-account", {
    method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": `10.${(ipSeq++ % 250) + 1}.0.9` }, body: JSON.stringify(body),
  }));
  return { status: res.status, body: await res.json() as Record<string, unknown> };
};
const register = async (email: string) => {
  await fromAddress(db, `172.20.${(ipSeq++ % 250) + 1}.1`);
  return (await one<{ j: { session_token: string } }>(db, "SELECT public.register_affiliate($1, 'correct horse 1') AS j", [email])).j.session_token;
};
const signIn = async (email: string) => {
  await fromAddress(db, `198.51.100.${(ipSeq++ % 250) + 1}`);
  const j = (await one<{ j: { success: boolean; session_token?: string } }>(db, "SELECT public.login_affiliate($1, 'correct horse 1') AS j", [email])).j;
  expect(j.success, `sign-in as ${email}`).toBe(true);
  return String(j.session_token);
};
const alive = async (session: string) =>
  !String(await q(db, "SELECT public.get_affiliate_dashboard($1)", [session]).then(() => "ok", (e) => String(e.message))).match(/Invalid or expired session/);
const changeLink = async (session: string, to: string) => {
  expect((await post({ action: "email-change-request", sessionToken: session, newEmail: to })).body).toEqual({ status: "sent" });
  const m = mail.find((x) => x.to === to);
  const hit = /https:\/\/resumebooster\.work\/affiliates#email=([0-9a-f]{64})/.exec(m?.html ?? "");
  expect(hit, `no change link reached ${to}`).not.toBeNull();
  mail.length = 0;
  return hit![1];
};

describe("the preflight", () => {
  it("answers affiliate-account at 2026-11-21.2 or later", async () => {
    const res = await handler(new Request("https://harness.supabase.co/functions/v1/affiliate-account", { method: "OPTIONS" }));
    expect(buildIsAtLeast(res.headers.get("x-fn-build"), "affiliate-account", "2026-11-21", 2), String(res.headers.get("x-fn-build"))).toBe(true);
  });
});

describe("a confirmed address change", () => {
  it("mails the old address, with the new one masked, and says to reply to undo", async () => {
    const t = await register("owner-one@example.com");
    const token = await changeLink(t, "new-place@elsewhere.example");
    expect((await post({ action: "email-confirm", token })).body).toEqual({ status: "changed" });

    const notice = mail.filter((m) => m.to === "owner-one@example.com");
    expect(notice, "the address the account left was told nothing").toHaveLength(1);
    const n = notice[0];
    expect(n).toMatchObject({ cls: "transactional", replyTo: "resumeboostersupp@gmail.com" });
    expect(n.from).toMatch(/@resumebooster\.work>$/);
    expect(n.subject).toMatch(/address was changed/i);
    for (const body of [n.html, n.text ?? ""]) {
      expect(body).toContain("n***@elsewhere.example");
      expect(body, "the notice printed the new address whole").not.toContain("new-place@");
      expect(body).toMatch(/reply to this mail and we will undo/i);
      expect(body).toMatch(/signed out/i);
    }
    expect(mail.map((m) => m.to), "the notice went somewhere else as well").toEqual(["owner-one@example.com"]);
  });

  it("ends every session of the account, the one that asked for the change and any taken before it", async () => {
    const asked = await register("owner-two@example.com");
    const taken = await signIn("owner-two@example.com");
    const phone = await signIn("owner-two@example.com");
    for (const s of [asked, taken, phone]) expect(await alive(s)).toBe(true);
    const token = await changeLink(taken, "thief@attacker.example");
    expect((await post({ action: "email-confirm", token })).body).toEqual({ status: "changed" });
    for (const [name, s] of [["the session that asked", asked], ["a session taken before the change", taken], ["another device", phone]] as const) {
      expect(await alive(s), `${name} still reads the account after its address moved`).toBe(false);
    }
    const [{ n }] = await q<{ n: number }>(db, "SELECT count(*)::int AS n FROM public.affiliate_sessions s JOIN public.affiliates a ON a.id = s.affiliate_id WHERE a.email = 'thief@attacker.example'");
    expect(n).toBe(0);
  });

  it("keeps the confirming browser's own session when it sends it, and ends the rest", async () => {
    const here = await register("owner-three@example.com");
    const other = await signIn("owner-three@example.com");
    const token = await changeLink(here, "moved-three@example.com");
    expect((await post({ action: "email-confirm", token, sessionToken: here })).body).toEqual({ status: "changed" });
    expect(await alive(here), "the browser that confirmed was signed out").toBe(true);
    expect(await alive(other), "another device kept its session after the change").toBe(false);
  });

  it("tells the old address that every device was signed out when none was kept", async () => {
    await register("owner-seven@example.com");
    const t = await signIn("owner-seven@example.com");
    const token = await changeLink(t, "moved-seven@example.com");
    expect((await post({ action: "email-confirm", token })).body).toEqual({ status: "changed" });
    const [n] = mail.filter((m) => m.to === "owner-seven@example.com");
    for (const body of [n.html, n.text ?? ""]) {
      expect(body).toContain("Every device signed in to the account was signed out.");
      expect(body).not.toMatch(/still signed in/i);
    }
  });

  it("tells the old address that the device that confirmed is still signed in when its session was kept", async () => {
    const here = await register("owner-eight@example.com");
    await signIn("owner-eight@example.com");
    const token = await changeLink(here, "moved-eight@example.com");
    expect((await post({ action: "email-confirm", token, sessionToken: here })).body).toEqual({ status: "changed" });
    expect(await alive(here)).toBe(true);
    const notice = mail.filter((m) => m.to === "owner-eight@example.com");
    expect(notice).toHaveLength(1);
    for (const body of [notice[0].html, notice[0].text ?? ""]) {
      expect(body, "the notice said every device was signed out while the confirming one was still in").not.toContain("Every device signed in to the account was signed out");
      expect(body).toContain("Every other device signed in to the account was signed out");
      expect(body).toMatch(/the one that confirmed the change is still signed in/);
      expect(body).toMatch(/reply to this mail and we will undo/i);
    }
  });

  it("makes no sign-out claim when ending the sessions failed, and still tells the old address", async () => {
    await register("owner-nine@example.com");
    const t = await signIn("owner-nine@example.com");
    const token = await changeLink(t, "moved-nine@example.com");
    await db.exec("ALTER FUNCTION public.affiliate_sign_out_everywhere(uuid) RENAME TO affiliate_sign_out_everywhere_gone");
    try {
      expect((await post({ action: "email-confirm", token })).body).toEqual({ status: "changed" });
    } finally {
      await db.exec("ALTER FUNCTION public.affiliate_sign_out_everywhere_gone(uuid) RENAME TO affiliate_sign_out_everywhere");
    }
    expect(await alive(t), "the harness did not make ending the sessions fail").toBe(true);
    const notice = mail.filter((m) => m.to === "owner-nine@example.com");
    expect(notice, "a failed sign-out kept the old address from hearing of the change").toHaveLength(1);
    for (const body of [notice[0].html, notice[0].text ?? ""]) {
      expect(body).toContain("m***@example.com");
      expect(body, "the notice claimed a sign-out that did not happen").not.toMatch(/signed out/i);
      expect(body).toMatch(/reply to this mail and we will undo/i);
    }
  });

  it("keeps no session of another affiliate for this account, and leaves that affiliate signed in", async () => {
    const mine = await register("owner-four@example.com");
    const mine2 = await signIn("owner-four@example.com");
    const stranger = await register("someone-else@example.com");
    const token = await changeLink(mine, "moved-four@example.com");
    expect((await post({ action: "email-confirm", token, sessionToken: stranger })).body).toEqual({ status: "changed" });
    expect(await alive(mine)).toBe(false);
    expect(await alive(mine2), "a stranger's session kept this account's sessions alive").toBe(false);
    expect(await alive(stranger), "another affiliate was signed out by this account's change").toBe(true);
  });
});

describe("a change that does not happen", () => {
  it("an expired link mails nobody and ends nothing", async () => {
    const t = await register("owner-five@example.com");
    const token = await changeLink(t, "late-five@example.com");
    await q(db, "UPDATE public.affiliate_account_links SET expires_at = now() - interval '1 minute' WHERE used_at IS NULL AND new_email = 'late-five@example.com'");
    expect((await post({ action: "email-confirm", token })).body).toEqual({ status: "expired" });
    expect(mail).toEqual([]);
    expect(await alive(t)).toBe(true);
  });

  it("an address another affiliate took in the meantime mails nobody and ends nothing", async () => {
    const t = await register("owner-six@example.com");
    const token = await changeLink(t, "contested@example.com");
    await register("contested@example.com");
    expect((await post({ action: "email-confirm", token })).body).toEqual({ status: "taken" });
    expect(mail).toEqual([]);
    expect(await alive(t)).toBe(true);
  });
});
