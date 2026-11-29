/**
 * THE HELP BUTTON DOES NOT COVER THE AGENT CONSOLE'S LAST TAB (S10-152).
 *
 * WHAT WAS WRONG. On a phone the /agent console has a tab bar fixed along the
 * bottom (src/pages/Agent.tsx: 56px tabs, a 1px top border, the
 * home-indicator inset, z-40). The help button rests 24px up (bottom-6, 44px
 * tall, z-help 45), so it was drawn over the right end of the last tab,
 * Settings: at 390px wide, about x 330-374 and 24-56px from the bottom. A
 * tap there opened Help instead.
 *
 * WHAT HOLDS NOW, with the real button inside a router:
 *   - on /agent at a phone's width the button is lifted above the bar, by a
 *     transform (no layout shift), clear of the bar's top with a gap;
 *   - the lift adds to the analytics banner's, as the sticky bar's does;
 *   - anywhere else, and on /agent at a desktop width, it rests where it did;
 *   - the bar it clears is still the one described: fixed to the bottom on
 *     phones only, with 56px tabs.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { codeOf } from "./helpers/strip-comments";
import { AGENT_NAV_LIFT, FloatingHelpButton, helpButtonLift } from "@/components/FloatingHelpButton";

const RESTING = "translateY(calc(-1 * (var(--consent-banner-h, 0px) + 0px)))";
const realWidth = window.innerWidth;
const atWidth = (w: number) => Object.defineProperty(window, "innerWidth", { value: w, configurable: true, writable: true });

const liftAt = (path: string, width: number) => {
  atWidth(width);
  const { container } = render(<MemoryRouter initialEntries={[path]}><FloatingHelpButton /></MemoryRouter>);
  return container.querySelector<HTMLElement>("[data-floating-help]")!.style.transform;
};

afterEach(() => {
  cleanup();
  atWidth(realWidth);
});

/** The lift in px with no inset: AGENT_NAV_LIFT's rem term at 16px a rem. */
const liftPx = () => {
  const m = /^([\d.]+)rem \+ env\(safe-area-inset-bottom, 0px\)$/.exec(AGENT_NAV_LIFT);
  expect(m, `the lift (${AGENT_NAV_LIFT}) is a rem step plus the home-indicator inset`).not.toBeNull();
  return Number(m![1]) * 16;
};

describe("on the agent console at a phone's width", () => {
  it("the help button is lifted above the tab bar", () => {
    const lifted = liftAt("/agent", 390);
    expect(lifted, "the button still rests over the last tab").not.toBe(RESTING);
    expect(lifted).toBe(helpButtonLift(false, true));
    expect(lifted).toContain(AGENT_NAV_LIFT);
    expect(liftAt("/agent/", 390), "a trailing slash is the same console").toBe(lifted);
  });

  it("clears the bar's top with a gap: resting 24px up, plus the lift, is above 56px of tabs and the border", () => {
    const BUTTON_REST = 24; // bottom-6
    const BAR = 56 + 1; // min-h-[56px] tabs and border-t
    expect(BUTTON_REST + liftPx() - BAR, "the button's bottom edge sits on or inside the bar").toBeGreaterThanOrEqual(8);
  });

  it("adds to the analytics banner's lift, inside the one transform", () => {
    expect(helpButtonLift(false, true)).toBe(`translateY(calc(-1 * (var(--consent-banner-h, 0px) + 0px + ${AGENT_NAV_LIFT})))`);
  });
});

describe("everywhere else", () => {
  it("rests where it did: another page on a phone, and the console on a desktop", () => {
    expect(liftAt("/jobs", 390)).toBe(RESTING);
    expect(liftAt("/agents", 390), "the connect page has no tab bar").toBe(RESTING);
    expect(liftAt("/agent", 1280)).toBe(RESTING);
  });

  it("drawn outside a router, it rests and does not throw", () => {
    const { container } = render(<FloatingHelpButton />);
    expect(container.querySelector<HTMLElement>("[data-floating-help]")!.style.transform).toBe(RESTING);
  });
});

describe("the bar it clears", () => {
  it("is the console's phone-only bar, fixed to the bottom, with 56px tabs", () => {
    const agent = codeOf(readFileSync(resolve(__dirname, "../pages/Agent.tsx"), "utf8"));
    const nav = /\{isMobile && \(\s*<nav\s+className="([^"]*)"/.exec(agent);
    expect(nav, "Agent.tsx no longer draws its tab bar under isMobile").not.toBeNull();
    expect(nav![1]).toMatch(/\bfixed\b/);
    expect(nav![1]).toMatch(/\bbottom-0\b/);
    expect(nav![1]).toMatch(/\bborder-t\b/);
    expect(agent).toContain("min-h-[56px]");
  });
});
