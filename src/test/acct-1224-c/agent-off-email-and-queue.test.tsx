/**
 * WHILE THE APPLY AGENT IS SWITCHED OFF (2026-12-24, B10 and B14).
 *  - B10: the morning-email checkbox wrote agent_mandates.email_opt_in, which
 *    nothing acts on. Off, it is neither read nor shown.
 *  - B14: the prepared-applications panel read agent_submissions on every
 *    open. Off, it reads once per session and renders nothing with no rows.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const world = vi.hoisted(() => ({
  reads: [] as string[],
  writes: [] as string[],
  tables: {} as Record<string, unknown[]>,
  fail: false,
}));

vi.mock("../../../supabase/functions/_shared/apply-agent-switch", () => ({ APPLY_AGENT_ON: false, AGENT_PRODUCTS_ON_SALE: false, APPLY_ASSISTANT_ON_SALE: false }));
vi.mock("@/components/account/SavedSearchesCard", () => ({ SavedSearchesCard: () => null }));
vi.mock("@/lib/client-crash-report", () => ({ reportClientCrash: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => {
  const from = (table: string) => {
    let write = false;
    const chain: Record<string, unknown> = {};
    const done = () => {
      if (write) world.writes.push(table); else world.reads.push(table);
      if (world.fail && !write) return { data: null, error: { message: "down" } };
      const rows = world.tables[table] ?? [];
      return { data: rows, error: null };
    };
    for (const m of ["select", "eq", "order", "limit"]) chain[m] = () => chain;
    chain.update = () => { write = true; return chain; };
    chain.maybeSingle = async () => { const r = done(); return { ...r, data: (r.data as unknown[] | null)?.[0] ?? null }; };
    chain.then = (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(done()).then(ok, bad);
    return chain;
  };
  return { supabase: { from, rpc: async () => ({ data: null, error: null }), functions: { invoke: async () => ({ data: null, error: null }) } } };
});

import { NotificationsPanel } from "@/components/account/NotificationsPanel";
import { ApplyQueuePanel, resetApplyQueueCache } from "@/components/account/ApplyQueuePanel";

const settle = () => act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); });

beforeEach(() => {
  world.reads = []; world.writes = []; world.tables = {}; world.fail = false;
  resetApplyQueueCache();
  sessionStorage.clear();
});
afterEach(() => cleanup());

describe("B10: the Apply Agent morning email while the agent is off", () => {
  it("an account with a mandate sees no checkbox, and agent_mandates is never read or written", async () => {
    world.tables.agent_mandates = [{ user_id: "u1", active: true, email_opt_in: true }];
    render(<NotificationsPanel />);
    await settle();
    expect(document.querySelector("[data-notif-agent]")).toBeNull();
    expect(screen.queryByText(/morning shortlist email/i)).toBeNull();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(world.reads).not.toContain("agent_mandates");
    expect(world.writes).toEqual([]);
  });
});

describe("B14: the prepared-applications panel while the agent is off", () => {
  it("with no past rows it renders nothing and reads once for the whole session", async () => {
    const first = render(<MemoryRouter><ApplyQueuePanel userId="u1" /></MemoryRouter>);
    await settle();
    expect(first.container.textContent).toBe("");
    first.unmount();
    // A reload in the same tab session: the module cache is gone, sessionStorage remembers "none".
    resetApplyQueueCache();
    for (let i = 0; i < 3; i++) {
      const again = render(<MemoryRouter><ApplyQueuePanel userId="u1" /></MemoryRouter>);
      await settle();
      expect(again.container.textContent).toBe("");
      again.unmount();
    }
    expect(world.reads.filter((t) => t === "agent_submissions")).toHaveLength(1);
  });

  it("a past buyer's rows are read once and shown again from memory on the next open", async () => {
    world.tables.agent_submissions = [{
      id: 7, posting_id: "p", title: "Staff Nurse", company: "Acme Health", apply_url: "https://acme.example/p",
      source: "greenhouse", status: "submitted", fields: {}, questions: [], questions_are_real: true, blockers: [],
      fit_pct: 70, prepared_at: "2026-10-01T00:00:00Z", submitted_at: "2026-10-02T00:00:00Z", submitted_via: "manual",
      release_refusal: null, attempts: 1, claimed_at: null, released_at: null, sent_answers: null, sent_evidence: null,
    }];
    const a = render(<MemoryRouter><ApplyQueuePanel userId="u2" /></MemoryRouter>);
    await screen.findAllByText("Staff Nurse");
    a.unmount();
    render(<MemoryRouter><ApplyQueuePanel userId="u2" /></MemoryRouter>);
    expect(screen.getAllByText("Staff Nurse").length).toBeGreaterThan(0);
    await settle();
    expect(world.reads.filter((t) => t === "agent_submissions")).toHaveLength(1);
    expect(sessionStorage.getItem("rb:agent-subs-none:u2")).toBeNull();
  });

  it("a failed read is not remembered as none: the next open asks again", async () => {
    world.fail = true;
    const a = render(<MemoryRouter><ApplyQueuePanel userId="u3" /></MemoryRouter>);
    await settle();
    a.unmount();
    world.fail = false;
    render(<MemoryRouter><ApplyQueuePanel userId="u3" /></MemoryRouter>);
    await settle();
    expect(world.reads.filter((t) => t === "agent_submissions")).toHaveLength(2);
  });
});
