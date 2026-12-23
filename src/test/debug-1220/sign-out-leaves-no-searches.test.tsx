/**
 * SIGN-OUT LEAVES NONE OF THIS PERSON'S SEARCHES OR OPENED JOBS (debug
 * 2026-12-20). The list says "nothing personal" stays, and the board's recent
 * searches, opened jobs, a save waiting for a sign-in, a paid rewrite on its
 * way to the builder and a kept report all did, for the next person to see.
 */
import { expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: {}, functions: {} } }));
import { clearPersonalBrowserData } from "@/contexts/AuthContext";

const LOCAL = { rb_recent_searches: "Jobs", rb_recent_jobs: "Jobs", rb_viewed_jobs: "Jobs", rb_board_pending_action: "Jobs" };
const SESSION = { rb_builder_seed: "ResumeBuilder", rb_pending_report: "Index" };
const page = (n: string) => readFileSync(resolve(__dirname, `../../pages/${n}.tsx`), "utf8");

it("clears them, and each is the key its writer uses", () => {
  for (const [k, n] of Object.entries({ ...LOCAL, ...SESSION })) expect(page(n), k).toContain(`"${k}"`);
  for (const k of Object.keys(LOCAL)) localStorage.setItem(k, "x");
  for (const k of Object.keys(SESSION)) sessionStorage.setItem(k, "x");
  localStorage.setItem("i18nextLng", "de");
  clearPersonalBrowserData();
  expect(Object.keys(LOCAL).filter((k) => localStorage.getItem(k) !== null)).toEqual([]);
  expect(Object.keys(SESSION).filter((k) => sessionStorage.getItem(k) !== null)).toEqual([]);
  expect(localStorage.getItem("i18nextLng")).toBe("de");
});
