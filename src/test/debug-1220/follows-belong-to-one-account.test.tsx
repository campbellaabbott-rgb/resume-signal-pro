/**
 * ONE PERSON'S FOLLOWED COMPANIES NEVER SHOW TO THE NEXT (debug 2026-12-20).
 * The follows live in one module-level store. Signing out and signing in with
 * a password never reloads the page, so on a shared computer the second
 * person saw the first one's companies until something else changed a search.
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";

const h = vi.hoisted(() => ({ who: "a", inserts: [] as unknown[] }));
vi.mock("@/integrations/supabase/client", () => {
  const rows: Record<string, unknown[]> = {
    a: [{ id: "f1", name: "Acme", params: { company: "acme" }, last_seen_at: null }],
    b: [{ id: "f2", name: "Beta", params: { company: "beta" }, last_seen_at: null }],
  };
  const q: Record<string, unknown> = {};
  q.select = () => q; q.order = () => q;
  q.limit = async () => ({ data: rows[h.who], error: null });
  q.insert = async (r: unknown) => { h.inserts.push(r); return { error: null }; };
  return { supabase: { from: () => q } };
});

import { followCompany, resetFollows, useFollows } from "@/lib/company-follows";

const frames: string[] = [];
function Card({ userId }: { userId: string }) {
  const { status, rows } = useFollows(userId);
  const text = `${status}:${rows.map((r) => r.name).join(",")}`;
  frames.push(text);
  return <p data-testid="card">{text}</p>;
}
const settle = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });

beforeEach(() => { h.who = "a"; h.inserts = []; frames.length = 0; resetFollows(); });
afterEach(cleanup);

it("a second account on the same page load reads its own follows and never shows the first one's", async () => {
  const first = render(<Card userId="user-a" />);
  await settle();
  expect(screen.getByTestId("card").textContent).toBe("ok:Acme");
  first.unmount();

  h.who = "b"; frames.length = 0;
  render(<Card userId="user-b" />);
  await settle();
  expect(screen.getByTestId("card").textContent).toBe("ok:Beta");
  expect(frames.join(" ")).not.toContain("Acme");
});

it("a company the first account followed can be followed by the second", async () => {
  const first = render(<Card userId="user-a" />);
  await settle();
  first.unmount();
  h.who = "b";
  expect(await followCompany("user-b", "acme", "Acme", "en")).toBe("followed");
  expect(h.inserts).toHaveLength(1);
});
