// @vitest-environment node
/**
 * AN AGENT SIGN-UP FOR ALERTS HAS ITS OWN LIMIT (2026-12-12: a person in Claude
 * or ChatGPT asks for a job alert through the connector). Those calls all come
 * from the connector, so the per-network figure would refuse all but eight an
 * hour. The agent channel is open only to the service key, counts by the
 * caller's hashed allowance bucket (5 an hour) and the whole channel (60 an
 * hour), and keeps the double opt-in: the same pending insert, the same one
 * confirmation mail.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const src = readFileSync("supabase/functions/job-alerts/index.ts", "utf8");
const sub = src.slice(src.indexOf('if (body.action === "subscribe")'), src.indexOf('if (body.action === "confirm")'));

describe("the agent channel", () => {
  it("is refused without the service key, and takes only a hex bucket", () => {
    expect(sub).toMatch(/if \(!serviceKey \|\| !sameSecret\(bearer, serviceKey\)\) return json\(\{ error: "The agent channel is for the connector only\." \}, 401\);/);
    expect(src).toContain("const AGENT_BUCKET = /^[0-9a-f]{16,64}$/;");
    expect(sub.indexOf("sameSecret(bearer, serviceKey)")).toBeLessThan(sub.indexOf("const ipHash"));
  });
  it("counts by the bucket and by the whole channel, not by the network", () => {
    expect(src).toContain("const PER_AGENT_BUCKET_HOUR = 5;");
    expect(src).toContain("const PER_AGENT_CHANNEL_HOUR = 60;");
    expect(src).toContain("const PER_NETWORK_HOUR = 8;");
    expect(sub).toContain('const ipHash = agent ? `agent:${body.agentBucket}` : await networkBucket(req.headers, serviceKey, "job-alerts");');
    expect(sub).toContain("const shared = agent && body.agentShared === true;");
    expect(sub).toContain("if (!shared && (fromNet ?? 0) >= (agent ? PER_AGENT_BUCKET_HOUR : PER_NETWORK_HOUR))");
    expect(sub).toMatch(/\.like\("ip_hash", "agent:%"\)[\s\S]{0,400}>= PER_AGENT_CHANNEL_HOUR\) return json\([^)]*\}, 429\)/);
  });
  it("keeps the browser path and the double opt-in as they were", () => {
    expect(sub.match(/\.insert\(\{ email, params, alert_key: key, label, page, locale, confirm_token_hash: tokenHash, confirm_sent_at: now, ip_hash: ipHash \}\)/g)).toHaveLength(1);
    expect(sub).not.toMatch(/status: "active"/);
    expect(src).toMatch(/const FN_BUILD = "job-alerts\.2026-12-(?:19|2\d|3[01])\.\d+";/);
  });
});
