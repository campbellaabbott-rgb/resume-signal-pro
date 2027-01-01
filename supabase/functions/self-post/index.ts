/**
 * self-post — employers (and, for projects, individuals) post their own work
 * (self-post R2; design ~/.config/resumebooster/self-post-1231/design.md).
 *
 * Every action is in core/handler.ts; this file only binds the edge runtime:
 * the service-role client (core/db.ts), the anon auth client the session is
 * checked with, the fenced network (core/net-guard.ts via core/fetch-chain.ts)
 * and the clock. Behind the job_board_meta switch `self_post_open`, OFF until
 * the owner turns it on (design §2.1): closed, every poster action answers
 * 403 self_post_closed before a row is read.
 *
 * verify_jwt = false (supabase/config.toml): the function checks the session
 * itself with the auth server (websiteSessionOf), as every R1 caller does.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { stamped } from "../_shared/fn-build.ts";
import { corsHeaders, makeHandler } from "./core/handler.ts";
import { supabaseDb } from "./core/db.ts";
import { runtimeResolver } from "./core/net-guard.ts";
import { runtimeMx } from "./core/dns.ts";

/**
 * self-post.2026-12-31.1: first build (R2). Actions: status, me, accept-terms,
 * verify-request, verify-confirm, draft-save, submit, my-posts, get-post,
 * renew, close, withdraw; owner: admin-test-submit, admin-expire-sweep.
 * self-post.2026-12-31.2 (R7, the owner queue): owner actions admin-list,
 * admin-decide (one transaction through self_post_owner_decide), admin-remove,
 * admin-suspend, admin-ban, admin-employer, admin-report, admin-rules,
 * admin-recheck, admin-audit; a flagged submission notes the owner through
 * notify-owner.
 */
export const FN_BUILD = "self-post.2026-12-31.2";

const env = (k: string) => Deno.env.get(k);

/** Built on the first real request: the preflight needs no client, and the clients read the environment then. */
let served: ((req: Request) => Promise<Response>) | null = null;
function handler(): (req: Request) => Promise<Response> {
  if (served) return served;
  const url = env("SUPABASE_URL") ?? "";
  const admin = createClient(url, env("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false, autoRefreshToken: false } });
  const anon = createClient(url, env("SUPABASE_ANON_KEY") ?? "", { auth: { persistSession: false, autoRefreshToken: false } });
  served = makeHandler({
    db: supabaseDb(admin),
    now: () => new Date(),
    env,
    fetch: (u, init) => fetch(u, init),
    resolve: runtimeResolver((u, init) => fetch(u, init)),
    mx: runtimeMx((u, init) => fetch(u, init)),
    auth: { getUser: (jwt: string) => anon.auth.getUser(jwt) as never },
    userEmail: async (id: string) => {
      const { data, error } = await admin.auth.admin.getUserById(id);
      return error ? null : ((data?.user?.email as string | undefined) ?? null);
    },
  });
  return served;
}

Deno.serve(stamped(FN_BUILD, (req) => (req.method === "OPTIONS" ? new Response(null, { headers: corsHeaders }) : handler()(req))));
