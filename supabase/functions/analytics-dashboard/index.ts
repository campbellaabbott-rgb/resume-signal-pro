// analytics-dashboard: the server around ./handler.ts, gated like get-analytics.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { adminKeyAccepted } from "../_shared/admin-key.ts";
import { makeHandler } from "./handler.ts";

// Made on the first call that needs it, so a preflight never builds a client.
const makeClient = () => createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
  auth: { persistSession: false },
});
let made: ReturnType<typeof makeClient> | null = null;
const db = () => (made ??= makeClient());

const handle = makeHandler({
  accepted: (presented) => adminKeyAccepted(presented),
  rpc: async (fn, args) => {
    const { data, error } = await db().rpc(fn, args);
    return { data, error: error ? { message: error.message } : null };
  },
});

serve((req: Request) => handle(req));
