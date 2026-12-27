// track-event: the server around ./handler.ts. See handler.ts for what it does.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { jwtClaims, websiteClaimsRefusal } from "../_shared/website-session.ts";
import { makeHandler } from "./handler.ts";

const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
// Made on the first call that needs it, so a preflight never builds a client.
const makeClient = () => createClient(Deno.env.get("SUPABASE_URL") ?? "", SERVICE_KEY, { auth: { persistSession: false } });
let made: ReturnType<typeof makeClient> | null = null;
const db = () => (made ??= makeClient());

/** The address counted under a keyed hash, so no address is stored. */
async function bucketOf(address: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${SERVICE_KEY}:track-event:${address}`));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

const handle = makeHandler({
  rpc: async (fn, args) => {
    const { data, error } = await db().rpc(fn, args);
    return { data, error: error ? { message: error.message } : null };
  },
  userOf: async (token) => {
    // A token issued to a connected app (client_id), or any other audience, never names a visitor here:
    // the auth server is asked only about a website session's token.
    const claims = jwtClaims(token);
    if (websiteClaimsRefusal(claims)) return null;
    const { data, error } = await db().auth.getUser(token);
    return error || data.user?.id !== claims?.sub ? null : data.user?.id ?? null;
  },
  bucketOf,
});

serve(async (req: Request) => {
  try {
    return await handle(req);
  } catch (e) {
    console.error("[TRACK-EVENT] unexpected:", e instanceof Error ? e.message : e);
    return new Response(JSON.stringify({ error: "internal error" }), {
      status: 500,
      headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*", "x-fn-build": "track-event.2026-12-28.1" },
    });
  }
});
