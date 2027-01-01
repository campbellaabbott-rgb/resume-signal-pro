/**
 * THE self-post FUNCTION'S FRONT DOOR (self-post R2): one POST with
 * { action, ... }, the actions src/lib/self-post/api.ts names, its error
 * codes, its answer shapes.
 *
 * The order every request goes through, so nothing leaks when closed:
 *   1. OPTIONS → CORS, no body.
 *   2. Not POST / not JSON / too large / unknown action → 400 bad_request.
 *   3. status → { open, projectsOpen, termsVersion }, always (the pages ask it to draw).
 *   4. Owner actions (x-admin-key): the test path, the expiry sweep and the
 *      owner's queue (core/admin.ts, self-post R7). The key is checked the way
 *      every owner dashboard checks it: the lock-out first (adminKeyRefusal),
 *      then the constant-time match; no key or a wrong one is 401 before any
 *      row is read. They work while closed (the smoke test and the queue are
 *      the owner's before the switch is flipped).
 *   5. No website session → 401 (connector tokens are refused: websiteSessionOf).
 *   6. Switch off → 403 self_post_closed, before a single row is read.
 *   7. The action.
 * A Refusal answers { code, ...detail } with its status; Unavailable answers
 * 503 { code: "unavailable" } (retry); anything else 500 with no detail.
 */
import { type Caller, type Deps, Refusal, Unavailable, secretOf } from "./ctx.ts";
import { FLAG_PROJECTS, FLAG_ROLES, MAX_BODY_BYTES, SELF_POST_TERMS_VERSION } from "./config.ts";
import type { Row } from "./db.ts";
import { acceptTerms, adminTestSubmit, close, draftSave, getPost, me, myPosts, renew, submit, sweepExpire, withdraw } from "./posts.ts";
import { verifyConfirmDomain, verifyConfirmIndividual, verifyRequestDomain, verifyRequestIndividual } from "./verify.ts";
import { websiteSessionOf } from "../../_shared/website-session.ts";
import { networkBucket } from "../../_shared/network-bucket.ts";
import { adminKeyAcceptedWith, adminKeyRefusal } from "../../_shared/admin-key.ts";
import { take, LIMITS } from "./ctx.ts";
import { ADMIN_ACTIONS, type AdminAction, adminAction, ownerOf } from "./admin.ts";

export const POSTER_ACTIONS = [
  "me", "accept-terms", "verify-request", "verify-confirm", "draft-save", "submit", "my-posts", "get-post", "renew", "close", "withdraw",
] as const;
export const OWNER_ACTIONS = ["admin-test-submit", "admin-expire-sweep", ...ADMIN_ACTIONS] as const;

export const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-admin-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "7200",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" } });

export interface Flags { open: boolean; projectsOpen: boolean }

const on = (v: unknown) => v === true || (!!v && typeof v === "object" && (v as Row).open === true);

/** The two switches; a read that fails is CLOSED. Projects need both. */
export async function readFlags(deps: Deps): Promise<Flags> {
  try {
    const rows = await deps.db.select("job_board_meta", "k, v", [["k", "in", [FLAG_ROLES, FLAG_PROJECTS]]]);
    const open = on(rows.find((r) => r.k === FLAG_ROLES)?.v);
    return { open, projectsOpen: open && on(rows.find((r) => r.k === FLAG_PROJECTS)?.v) };
  } catch {
    return { open: false, projectsOpen: false };
  }
}

async function readBody(req: Request): Promise<Row | null> {
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > MAX_BODY_BYTES) return null;
  const text = await req.text().catch(() => "");
  if (!text || text.length > MAX_BODY_BYTES) return null;
  try {
    const b = JSON.parse(text);
    return b && typeof b === "object" && !Array.isArray(b) ? b : null;
  } catch {
    return null;
  }
}

export function makeHandler(deps: Deps): (req: Request) => Promise<Response> {
  return async (req: Request) => {
    if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
    if (req.method !== "POST") return json({ code: "bad_request" }, 405);
    try {
      const body = await readBody(req);
      if (!body || typeof body.action !== "string") return json({ code: "bad_request" }, 400);
      const action = body.action;
      const known = action === "status" || (POSTER_ACTIONS as readonly string[]).includes(action) || (OWNER_ACTIONS as readonly string[]).includes(action);
      if (!known) return json({ code: "bad_request" }, 400);

      if (action === "status") {
        const f = await readFlags(deps);
        return json({ open: f.open, projectsOpen: f.projectsOpen, termsVersion: SELF_POST_TERMS_VERSION });
      }

      const network = await networkBucket(req.headers, secretOf(deps), "self-post");

      if ((OWNER_ACTIONS as readonly string[]).includes(action)) {
        const presented = req.headers.get("x-admin-key") ?? "";
        const refused = await adminKeyRefusal(req.headers, presented, deps.env);
        if (refused) return json({ code: refused.status === 429 ? "rate_limited" : "unavailable", error: refused.error }, refused.status);
        if (!presented || !adminKeyAcceptedWith(presented, deps.env)) return json({ code: "unauthorized" }, 401);
        if (action === "admin-test-submit") return json(await adminTestSubmit(deps, body, network));
        if (action === "admin-expire-sweep") return json(await sweepExpire(deps));
        return json(await adminAction(deps, await ownerOf(presented), action as AdminAction, body));
      }

      // Every poster action: a website session first, then the switch.
      const s = await websiteSessionOf(req.headers, deps.auth as never);
      if (!s.ok) return json({ code: "signed_out", reason: (s as { reason: string }).reason }, 401);
      const flags = await readFlags(deps);
      if (!flags.open) return json({ code: "self_post_closed" }, 403);

      await take(deps, LIMITS.callsPerNetwork, network);
      const u = s.session.user;
      const caller: Caller = {
        user: { id: u.id, email: (u.email as string | null | undefined) ?? null, identities: u.identities ?? null },
        jwt: s.session.jwt, network, headers: req.headers,
      };
      return json(await route(deps, caller, action, body, flags));
    } catch (e) {
      if (e instanceof Refusal) return json({ code: e.code, ...e.detail }, e.status);
      if (e instanceof Unavailable) {
        console.error(`[SELF-POST] unavailable: ${e.what}`);
        return json({ code: "unavailable" }, 503);
      }
      console.error("[SELF-POST] failed:", String((e as Error)?.message ?? e).slice(0, 300));
      return json({ code: "server_error" }, 500);
    }
  };
}

async function route(deps: Deps, caller: Caller, action: string, body: Row, flags: Flags): Promise<Row> {
  switch (action) {
    case "me": return await me(deps, caller);
    case "accept-terms": return await acceptTerms(deps, caller, body);
    case "verify-request":
      if (body.purpose === "domain") return await verifyRequestDomain(deps, caller, body);
      if (body.purpose === "individual") {
        if (!flags.projectsOpen) throw new Refusal(403, "projects_closed");
        return await verifyRequestIndividual(deps, caller, body);
      }
      throw new Refusal(400, "bad_request", { field: "purpose" });
    case "verify-confirm":
      if (body.purpose === "domain") return await verifyConfirmDomain(deps, caller, body);
      if (body.purpose === "individual") {
        if (!flags.projectsOpen) throw new Refusal(403, "projects_closed");
        return await verifyConfirmIndividual(deps, caller, body);
      }
      throw new Refusal(400, "bad_request", { field: "purpose" });
    case "draft-save": return await draftSave(deps, caller, body, flags);
    case "submit": return await submit(deps, caller, body, flags);
    case "my-posts": return await myPosts(deps, caller);
    case "get-post": return await getPost(deps, caller, body);
    case "renew": return await renew(deps, caller, body, flags);
    case "close": return await close(deps, caller, body);
    case "withdraw": return await withdraw(deps, caller, body);
  }
  throw new Refusal(400, "bad_request");
}
