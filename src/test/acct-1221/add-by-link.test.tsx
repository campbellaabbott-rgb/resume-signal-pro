/**
 * A JOB ADDED BY ITS LINK (2026-12-21). Pasting a posting's link fills in the
 * company and role from what already reads postings; a page we cannot read
 * keeps its link and asks for two words; nothing is added until Add is
 * pressed; only a web address is ever taken as a link.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({
  board: [] as Array<Record<string, unknown>>,
  fetched: [] as string[],
  resolved: null as string | null,
  boardDown: false,
  posting: null as null | Record<string, unknown>,
  hold: null as null | Promise<unknown>,
}));
vi.mock("@/lib/invoke-job-board", () => ({
  invokeJobBoard: vi.fn(async ({ body }: { body: Record<string, unknown> }) => {
    h.board.push(body);
    if (h.hold) await h.hold;
    if (h.boardDown) throw new Error("down");
    if (body.action === "resolve") return { data: { resolved: h.resolved ? { [(body.refs as string[])[0]]: { id: h.resolved } } : {} }, error: null };
    return { data: { job: { company: "Acme", title: "Data Analyst", location: "Austin, TX" }, description: "Build reports in SQL." }, error: null };
  }),
}));
vi.mock("@/lib/resilient-edge-function", () => ({
  resilientCallers: { fetchJobPosting: vi.fn(async ({ url }: { url: string }) => { h.fetched.push(url); return { data: h.posting }; }) },
}));

import { AddApplication, type NewApplication } from "@/components/account/AddApplication";
import { readLinkInput } from "@/lib/job-link";

const added: NewApplication[] = [];
let accept = true;
beforeEach(() => { h.board = []; h.fetched = []; h.resolved = null; h.boardDown = false; h.posting = null; h.hold = null; added.length = 0; accept = true; });
afterEach(cleanup);

const mount = () => render(<AddApplication onAdd={async (a) => { added.push(a); return accept; }} />);
const box = () => screen.getByRole("textbox", { name: /^(Job link or company|Company)$/ }) as HTMLInputElement;
const role = () => screen.getByRole("textbox", { name: "Role" }) as HTMLInputElement;
const note = () => document.querySelector("[data-add-note]")!.getAttribute("data-add-note");
const paste = (s: string) => fireEvent.paste(box(), { clipboardData: { getData: () => s } });
const add = async () => { await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Add" })); }); };
const LINK = "https://boards.greenhouse.io/acme/jobs/77";

describe("a link the board holds", () => {
  it("fills in company and role, asks no other reader, and adds only when Add is pressed", async () => {
    h.resolved = "greenhouse:acme:77";
    mount();
    paste(LINK);
    expect(note()).toBe("reading");
    await waitFor(() => expect(note()).toBe("filled"));
    expect([box().value, role().value]).toEqual(["Acme", "Data Analyst"]);
    expect(h.board).toEqual([{ action: "resolve", refs: [LINK] }, { action: "detail", id: "greenhouse:acme:77" }]);
    expect(h.fetched).toEqual([]);
    expect(added).toEqual([]);
    await add();
    expect(added).toEqual([{ company: "Acme", role: "Data Analyst", status: "applied", link: LINK,
      job: { company: "Acme", role: "Data Analyst", jobId: "greenhouse:acme:77", location: "Austin, TX", posting: "Build reports in SQL." } }]);
    expect(box().value).toBe("");
    expect(document.querySelector("[data-add-link]")).toBeNull();
  });

  it("typed and then Add: the first press reads the link, the second adds it", async () => {
    h.resolved = "greenhouse:acme:77";
    mount();
    fireEvent.change(box(), { target: { value: LINK } });
    await add();
    await waitFor(() => expect(note()).toBe("filled"));
    expect(added).toEqual([]);
    await add();
    expect(added).toHaveLength(1);
  });

  it("a refused add keeps the link and what was filled in", async () => {
    h.resolved = "greenhouse:acme:77"; accept = false;
    mount(); paste(LINK);
    await waitFor(() => expect(note()).toBe("filled"));
    await add();
    expect(box().value).toBe("Acme");
    expect(document.querySelector("[data-add-link]")!.textContent).toContain(LINK);
  });
});

describe("a link the board does not hold", () => {
  it.each([false, true])("is read by fetch-job-posting (board down: %s)", async (down) => {
    h.boardDown = down;
    h.posting = { ok: true, company: "Beta", title: "Nurse", text: "Ward nurse." };
    mount(); paste("https://jobs.lever.co/beta/1");
    await waitFor(() => expect(note()).toBe("filled"));
    expect([box().value, role().value]).toEqual(["Beta", "Nurse"]);
    await add();
    expect(added[0].job).toMatchObject({ jobId: null, posting: "Ward nurse." });
  });

  it("nobody can read keeps the link and asks for two words, with the cursor there", async () => {
    mount(); paste("https://careers.example.com/42");
    await waitFor(() => expect(note()).toBe("unread"));
    expect(screen.getByRole("status")).toHaveTextContent("The link is kept: type the company and role.");
    expect(box()).toHaveFocus();
    expect(box()).toHaveAccessibleName("Company");
    fireEvent.change(box(), { target: { value: "Example" } });
    fireEvent.change(role(), { target: { value: "Cook" } });
    await add();
    expect(added).toEqual([{ company: "Example", role: "Cook", status: "applied", link: "https://careers.example.com/42", job: null }]);
  });

  it.each(["https://www.linkedin.com/jobs/view/1", "https://uk.indeed.com/viewjob?jk=1", "https://www.glassdoor.co.uk/job/1"])("%s is never asked for", async (url) => {
    mount(); paste(url);
    await waitFor(() => expect(note()).toBe("unread"));
    expect(h.board).toEqual([]);
    expect(h.fetched).toEqual([]);
  });

  it("a late answer never overwrites what the person typed, and a removed link's answer is dropped", async () => {
    h.resolved = "greenhouse:acme:77";
    let go!: () => void; h.hold = new Promise<void>((r) => { go = r; });
    mount(); paste(LINK);
    fireEvent.change(box(), { target: { value: "My words" } });
    await act(async () => { go(); });
    await waitFor(() => expect(note()).toBe("filled"));
    expect(box().value).toBe("My words");
    fireEvent.click(screen.getByRole("button", { name: "Remove the link" }));
    let go2!: () => void; h.hold = new Promise<void>((r) => { go2 = r; });
    fireEvent.change(box(), { target: { value: "" } }); fireEvent.change(role(), { target: { value: "" } });
    paste(LINK);
    fireEvent.click(screen.getByRole("button", { name: "Remove the link" }));
    await act(async () => { go2(); await new Promise((r) => setTimeout(r, 5)); });
    expect([box().value, role().value, note()]).toEqual(["", "", "idle"]);
  });
});

describe("what counts as a link", () => {
  it.each(["javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "ftp://a.com/x", "https://user:pw@a.com/x", "http://localhost/x"])("refuses %s, and asks nobody", async (raw) => {
    expect(readLinkInput(raw).kind).toBe("bad");
    mount();
    fireEvent.change(box(), { target: { value: raw } });
    await add();
    expect(note()).toBe("bad");
    expect([added.length, h.board.length, h.fetched.length]).toEqual([0, 0, 0]);
  });
  it.each(["Acme", "St Mary's Hospital", "Acme: UK", "3M"])("%s is a company", (raw) => { expect(readLinkInput(raw).kind).toBe("text"); });
  it("a plain company is added at once", async () => {
    mount();
    fireEvent.change(box(), { target: { value: "Acme" } });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "saved" } });
    await add();
    expect(added).toEqual([{ company: "Acme", role: "", status: "saved", link: null, job: null }]);
  });
});
