// analytics-dashboard: the server around ./handler.ts, gated like get-analytics.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { adminKeyAccepted, adminKeyRefusal } from "../_shared/admin-key.ts";
import { FN_BUILD, makeHandler } from "./handler.ts";

// The deploy ledger reads a function's build from its index.ts; this line names it and holds it to handler.ts.
if (FN_BUILD !== "analytics-dashboard.2026-12-28.1") throw new Error(`analytics-dashboard: index.ts names another build than handler.ts (${FN_BUILD})`);

// Made on the first call that needs it, so a preflight never builds a client.
const makeClient = () => createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
  auth: { persistSession: false },
});
let made: ReturnType<typeof makeClient> | null = null;
const db = () => (made ??= makeClient());

const handle = makeHandler({
  // The lockout is asked first, so wrong guesses here count like every admin door's.
  refused: (req, presented) => adminKeyRefusal(req.headers, presented),
  accepted: (presented) => adminKeyAccepted(presented),
  rpc: async (fn, args) => {
    const { data, error } = await db().rpc(fn, args);
    return { data, error: error ? { message: error.message } : null };
  },
});

serve(async (req: Request) => {
  try {
    return await handle(req);
  } catch (e) {
    console.error("[ANALYTICS-DASHBOARD] unexpected:", e instanceof Error ? e.message : e);
    return new Response(JSON.stringify({ error: "internal error", build: FN_BUILD }), {
      status: 500,
      headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*", "x-fn-build": FN_BUILD },
    });
  }
});
