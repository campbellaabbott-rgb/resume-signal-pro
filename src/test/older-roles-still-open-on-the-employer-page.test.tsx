/**
 * OLDER ROLES STILL OPEN, ON THE EMPLOYER PAGE (job-board .112, lane longopen-1219).
 *
 * The employer page's own list of roles the employer dated 31-90 days ago that
 * its board still lists: its own heading that says how old they are, each
 * row's age, the sentence that they are kept out of the 30-day search, a link
 * to the employer's own posting only when it is https, and nothing at all when
 * the board answers no rows. The page mounts it only on an employer page.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import { OlderRolesView, type OlderRole } from "@/components/jobs/OlderRolesStillOpen";

const NOW = Date.now();
const role = (i: number, over: Partial<OlderRole> = {}): OlderRole => ({
  id: `greenhouse:acme:${i}`, title: `Registered Nurse ${i}`, location: "Chicago, IL", postedAt: new Date(NOW - 45 * 86_400_000).toISOString(),
  ageDays: 45, applyUrl: `https://boards.greenhouse.io/acme/jobs/${i}`, checkedAt: new Date(NOW - 3 * 3_600_000).toISOString(), ...over,
});

describe("the employer page's older roles", () => {
  it("renders nothing when the board answers no rows", () => {
    const { container } = render(<OlderRolesView rows={[]} />);
    expect(container.innerHTML).toBe("");
  });

  it("says what they are: its own heading with the age span, the 30-day search apart, each row's age, the employer's own link", () => {
    render(<OlderRolesView rows={[role(1), role(2, { applyUrl: "javascript:alert(1)", ageDays: 88 })]} />);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Older roles still open (posted 31-90 days ago)");
    const lead = screen.getByText(/kept out of the job search/);
    expect(lead.textContent).toMatch(/31 to 90 days ago/);
    expect(lead.textContent).toMatch(/only roles dated in the last 30 days/);
    expect(lead.textContent).toMatch(/when we last read it, 3 hr ago/);
    expect(screen.getByText(/posted 45 days ago/)).toBeTruthy();
    expect(screen.getByText(/posted 88 days ago/)).toBeTruthy();
    const links = screen.getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["https://boards.greenhouse.io/acme/jobs/1"]);
    expect(links[0].getAttribute("rel")).toMatch(/noopener/);
  });

  it("shows ten, then all on a press", () => {
    render(<OlderRolesView rows={Array.from({ length: 14 }, (_, i) => role(i))} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(10);
    screen.getByRole("button", { name: "Show all 14 older roles" }).click();
  });

  it("the page mounts it only on an employer page that is not a shared board name", () => {
    const src = readFileSync(resolve(__dirname, "../pages/Jobs.tsx"), "utf8");
    expect(src).toMatch(/\{landerCompany && !landerCollision && <OlderRolesStillOpen companyToken=\{landerCompany\} \/>\}/);
    expect([...src.matchAll(/<OlderRolesStillOpen /g)]).toHaveLength(1);
  });
});
