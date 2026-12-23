import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { accountViewOf } from "@/lib/account-views";

/** Plain /account opens on Today, so a link sent out has to name its section. */
const read = (p: string) => readFileSync(`supabase/functions/${p}`, "utf8");
const viewOfUrl = (u: string) => accountViewOf(new URL(u).search, new URL(u).hash);

describe("a link to the account page lands on what the message talks about", () => {
  it.each(["stripe-webhook/index.ts", "withdraw-subscription/index.ts"])("%s: the plan", (file) => {
    const urls = [...read(file).matchAll(/accountUrl: "([^"]+)"/g)].map((m) => m[1]);
    expect(urls.length).toBeGreaterThan(0);
    for (const u of urls) expect(viewOfUrl(u)).toBe("settings");
  });

  it("agent-mcp: the free tracker", () => {
    const url = /TRACKER_URL = "([^"]+)"/.exec(read("agent-mcp/apply-myself.ts"))?.[1] ?? "";
    expect(viewOfUrl(url)).toBe("applications");
  });
});
