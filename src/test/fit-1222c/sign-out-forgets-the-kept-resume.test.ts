/**
 * SIGNING OUT FORGETS THE KEPT RÉSUMÉ (Check fit round 3).
 *
 * "Keep it for next time" keeps the résumé in this browser for 7 days
 * (rb_board_resume_kept). A deliberate sign-out promises to leave nothing
 * personal for the next person at this computer, and it left that copy, so the
 * next visitor's Check fit scored against the last person's résumé. It now
 * goes with the tab's copy (rb_board_resume) and the Check fit answer and
 * tailor press that wait for a sign-in.
 */
import { expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: {}, functions: {} } }));
import { clearPersonalBrowserData, PERSONAL_LOCAL_KEYS, PERSONAL_SESSION_KEYS } from "@/contexts/AuthContext";
import { BOARD_RESUME_KEY, FIT_RETURN_KEY, KEPT_RESUME_KEY, PENDING_TAILOR_KEY, heldBoardResume, keepOnDevice, keptResume } from "@/components/jobs/fit/fit-check";

const RESUME = "Jordan Rivera, RN. Registered nurse, BSN. Telemetry, cardiac monitoring, medication administration, Epic EHR. ".repeat(2).trim();

it("the sign-out's lists name the keys the fit panel writes", () => {
  expect(PERSONAL_LOCAL_KEYS).toContain(KEPT_RESUME_KEY);
  expect(PERSONAL_SESSION_KEYS as readonly string[]).toEqual(expect.arrayContaining([BOARD_RESUME_KEY, FIT_RETURN_KEY, PENDING_TAILOR_KEY]));
});

it("a sign-out leaves no résumé for the next person's Check fit", () => {
  expect(keepOnDevice(RESUME)).toBe(true);
  sessionStorage.setItem(BOARD_RESUME_KEY, RESUME);
  sessionStorage.setItem(FIT_RETURN_KEY, "{}");
  sessionStorage.setItem(PENDING_TAILOR_KEY, "{}");
  localStorage.setItem("i18nextLng", "de");
  expect(heldBoardResume()).toBe(RESUME);
  clearPersonalBrowserData();
  expect(keptResume()).toBeNull();
  expect(heldBoardResume()).toBeNull();
  for (const k of [BOARD_RESUME_KEY, FIT_RETURN_KEY, PENDING_TAILOR_KEY]) expect(sessionStorage.getItem(k), k).toBeNull();
  expect(localStorage.getItem(KEPT_RESUME_KEY)).toBeNull();
  expect(localStorage.getItem("i18nextLng")).toBe("de");
});
