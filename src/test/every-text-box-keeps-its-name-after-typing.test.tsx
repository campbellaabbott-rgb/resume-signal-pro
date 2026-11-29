/**
 * EVERY TEXT BOX KEEPS ITS NAME AFTER TYPING (SH-07, the 2026-11-18 sweep).
 *
 * Three boxes a job seeker types into were named only by their hint: the
 * posting box under the free report ("check it against a real opening"),
 * the answer box in the interview coach, and the label box for saving a
 * résumé version. A hint is not a name. It disappears the moment the reader
 * types, and a screen reader then announces a bare "edit text" with nothing
 * to say what goes in it. The version box's hint was also English in every
 * language.
 *
 * WHAT HOLDS NOW:
 *   - each box, rendered with text typed into it and its hint gone, has an
 *     accessible name, and that name is the hint's own words in the reader's
 *     language (English and German are both checked);
 *   - read from the source with comments stripped, every input or textarea
 *     in the three files that carries a hint is named by the same
 *     translation key its hint reads, so a box added later cannot slip by.
 *
 * On origin/main every box's name is empty, and the version box's hint is
 * an English literal, so both checks fail there.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { codeOf } from "./helpers/strip-comments";

const auth = vi.hoisted(() => ({ user: { id: "u1" } as null | { id: string } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: auth.user }) }));
vi.mock("@/hooks/use-board-totals", async (orig) => {
  const real = await orig<typeof import("@/hooks/use-board-totals")>();
  return { ...real, useBoardTotals: () => null };
});
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({ insert: async () => ({ error: null }) }),
    functions: { invoke: vi.fn(async () => ({ data: null, error: null })) },
    rpc: vi.fn(async () => ({ data: null, error: null })),
    auth: { getSession: async () => ({ data: { session: null } }) },
  },
}));

import i18n, { loadLocale } from "@/i18n";
import { CheckAgainstPostingCard } from "@/components/RoleTargeting";
import { InterviewCoach } from "@/components/InterviewCoach";
import { SaveResumeVersion } from "@/components/SaveResumeVersion";

const RESUME = "Senior engineer with ten years of payments work at Acme. ".repeat(4);
const SAVED_SET = {
  interviewProfile: { targetRole: "Engineer", difficulty: "Medium", interviewType: "Mixed" },
  questions: [
    {
      id: 1, category: "Behavioral", question: "Tell me about a conflict.", whyAsked: "To see how you work with others",
      strongAnswerTips: [], redFlags: [], sampleOpener: "When I", timeLimit: "2 min", difficulty: "Medium",
    },
  ],
  interviewTips: { beforeInterview: [], duringInterview: [], closingQuestions: [] },
};

type Box = { name: string; file: string; key: string; mount: () => void };
const BOXES: Box[] = [
  {
    name: "the posting box under the free report",
    file: "src/components/RoleTargeting.tsx",
    key: "freeResults.posting.placeholder",
    mount: () => { render(<CheckAgainstPostingCard onScanWithPosting={() => {}} />); },
  },
  {
    name: "the interview coach's answer box",
    file: "src/components/InterviewCoach.tsx",
    key: "interviewCoach.answerPlaceholder",
    mount: () => {
      render(<InterviewCoach resumeText={RESUME} savedCopy={SAVED_SET} />);
      fireEvent.click(screen.getByText("Tell me about a conflict."));
    },
  },
  {
    name: "the label box for saving a résumé version",
    file: "src/components/SaveResumeVersion.tsx",
    key: "accountPage.namePlaceholder",
    mount: () => { render(<MemoryRouter><SaveResumeVersion resumeText="Jane Doe, engineer." score={71} /></MemoryRouter>); },
  },
];

beforeAll(async () => {
  await loadLocale("de");
});

afterEach(async () => {
  cleanup();
  await act(async () => { await i18n.changeLanguage("en"); });
});

describe("each box, typed into and with its hint gone, still says what goes in it", () => {
  for (const lng of ["en", "de"] as const) {
    for (const box of BOXES) {
      it(`${box.name} (${lng})`, async () => {
        await act(async () => { await i18n.changeLanguage(lng); });
        const words = i18n.t(box.key);
        expect(words, "the key has words in this language").not.toBe(box.key);
        if (lng === "de") expect(words, "the German page reads German, not the English fallback").not.toBe(i18n.getFixedT("en")(box.key));

        box.mount();
        const boxes = screen.getAllByRole("textbox");
        expect(boxes.length).toBeGreaterThan(0);
        for (const el of boxes) {
          fireEvent.change(el, { target: { value: "Typed by the reader" } });
          el.removeAttribute("placeholder");
        }
        expect(screen.queryAllByRole("textbox", { name: "" }), "a box with no name once its hint is gone").toEqual([]);
        expect(screen.getByRole("textbox", { name: words })).toBeTruthy();
      });
    }
  }
});

/** Every opening input or textarea tag in `code`, attributes and all. */
function textBoxTags(code: string): string[] {
  const out: string[] = [];
  for (const m of code.matchAll(/<(input|textarea|Input|Textarea)\b/g)) {
    let depth = 0;
    let quote: string | null = null;
    let i = m.index! + m[0].length;
    for (; i < code.length; i++) {
      const c = code[i];
      if (quote) {
        if (c === "\\") i++;
        else if (c === quote) quote = null;
        continue;
      }
      if (c === '"' || c === "'" || c === "`") quote = c;
      else if (c === "{") depth++;
      else if (c === "}") depth--;
      else if (c === ">" && depth === 0) break;
    }
    out.push(code.slice(m.index!, i + 1));
  }
  return out;
}

const keyIn = (tag: string, attr: string): string | null =>
  tag.match(new RegExp(String.raw`\s${attr}=\{t\(\s*["']([\w.-]+)["']`))?.[1] ?? null;

const SAMPLE_TAG = `<textarea onChange={(e) => go(e)} placeholder={t('a.b', "it's")} rows={4} />`;

describe("the source names every hinted box by its hint's own key", () => {
  for (const box of BOXES) {
    it(box.file, () => {
      expect(textBoxTags(`${SAMPLE_TAG}<p>x</p>`), "the tag reader stops at the tag's own end").toEqual([SAMPLE_TAG]);
      const code = codeOf(readFileSync(resolve(__dirname, "../..", box.file), "utf8"));
      const hinted = textBoxTags(code).filter((tag) => /\splaceholder=/.test(tag));
      expect(hinted.length, "the file's hinted boxes").toBeGreaterThan(0);
      for (const tag of hinted) {
        const hintKey = keyIn(tag, "placeholder");
        expect(hintKey, `the hint is a translation key, not an English literal: ${tag.slice(0, 120)}`).not.toBeNull();
        expect(keyIn(tag, "aria-label"), `the box is named by its hint's key: ${tag.slice(0, 120)}`).toBe(hintKey);
      }
      expect(hinted.map((tag) => keyIn(tag, "placeholder"))).toContain(box.key);
    });
  }
});
