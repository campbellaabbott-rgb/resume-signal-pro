// @vitest-environment node
/**
 * EVERY ADMIN DOOR ASKS THE LOCKOUT FIRST (fix/1227-admin-lockout).
 *
 * A source scan: every edge function file that checks the owner's key with
 * adminKeyAccepted / adminKeyAcceptedWith also asks adminKeyRefusal (or, for
 * create-checkout's rehearsal, rehearsalRefusal) BEFORE that check, so no door
 * is left where wrong guesses go uncounted. The rehearsal's key check lives
 * in owner-rehearsal.ts and its refusal is asked in create-checkout/index.ts
 * before rehearsalKeyOf. The shared helper reads the address through
 * _shared/client-address.ts and never reads a forwarding header itself.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const FUNCTIONS = resolve(__dirname, "../../../supabase/functions");
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (n === "node_modules" || n === "job-board") return [];
    return statSync(p).isDirectory() ? walk(p) : p.endsWith(".ts") ? [p] : [];
  });
}

const files = walk(FUNCTIONS).map((p) => ({ rel: relative(FUNCTIONS, p), code: strip(readFileSync(p, "utf8")) }));
const checkers = files.filter((f) => f.rel !== "_shared/admin-key.ts" && /adminKeyAccepted(With)?\(/.test(f.code));

describe("every admin door asks the lockout first", () => {
  it("finds the doors it means to check", () => {
    const names = checkers.map((f) => f.rel).sort();
    for (const want of [
      "admin-ops/index.ts", "admin-regenerate-delivery/index.ts", "check-alerts/index.ts", "check-error-spikes/index.ts",
      "company-claim/index.ts", "create-checkout/owner-rehearsal.ts", "create-test-coupon/index.ts", "employer-profiles/index.ts",
      "generate-cohort-report/index.ts", "get-analytics/index.ts", "get-error-telemetry/index.ts", "reconcile-stripe/index.ts",
      "scan-heartbeat/index.ts", "test-ai-fallback/index.ts", "warm-up/index.ts", "_shared/probe-caller.ts",
    ]) expect(names).toContain(want);
  });

  it("each one asks adminKeyRefusal before its first key check", () => {
    const late = checkers.filter((f) => {
      const refusal = f.code.indexOf("adminKeyRefusal(");
      const check = f.code.search(/adminKeyAccepted(With)?\(/);
      return refusal < 0 || refusal > check;
    }).map((f) => f.rel);
    expect(late).toEqual([]);
  });

  it("create-checkout asks the rehearsal's refusal before it reads the rehearsal key", () => {
    const code = files.find((f) => f.rel === "create-checkout/index.ts")!.code;
    const refusal = code.indexOf("rehearsalRefusal(");
    expect(refusal).toBeGreaterThan(-1);
    expect(refusal).toBeLessThan(code.indexOf("rehearsalKeyOf("));
  });

  it("health-check and scheduled-health-probe reach the owner's key only through isProbeOperator", () => {
    for (const fn of ["health-check", "scheduled-health-probe"]) {
      const code = files.find((f) => f.rel === `${fn}/index.ts`)!.code;
      expect(code).toMatch(/isProbeOperator\(/);
      expect(code).not.toMatch(/keyMatches\(|ADMIN_API_KEY|ADMIN_DASHBOARD_PASSWORD/);
    }
  });

  it("employer-profiles' keyMatches is its cron key only, never the owner's secrets", () => {
    const code = files.find((f) => f.rel === "employer-profiles/index.ts")!.code;
    expect(code).not.toMatch(/keyMatches\([^)]*(ADMIN_API_KEY|ADMIN_DASHBOARD_PASSWORD)/);
  });

  it("the helper reads the address through the shared client-address rule, not a header of its own", () => {
    const code = files.find((f) => f.rel === "_shared/admin-key.ts")!.code;
    expect(code).toMatch(/from "\.\/client-address\.ts"/);
    expect(code).toMatch(/clientAddressOr\(h\)/);
    expect(code).not.toMatch(/x-forwarded-for|cf-connecting-ip|x-real-ip/);
    expect(code).toMatch(/"SHA-256"/);
    expect(code).toMatch(/"Too many wrong tries\. Try again in 15 minutes\."/);
  });
});
