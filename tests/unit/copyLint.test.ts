import { describe, expect, it } from "vitest";
import { copy } from "@/shared/copy";

const FORBIDDEN = [
  "bet now",
  "place a bet",
  "wager",
  "win big",
  "odds of winning",
  "chance it will",
  "will happen",
  "guaranteed",
  "sure thing",
  "hot streak",
  "because of",
  "caused",
  "why it moved",
  "driven by",
  "trade now",
  "deposit",
  "sign up",
  "referral",
  "oops",
  "awesome",
  "let's",
  "get started",
  "unlock",
  "discover",
  "seamless",
  "powerful",
  "supercharge",
  "journey",
  "magic",
  "effortless",
  "revolutionary",
  "✨",
  "!",
];

describe("copy lint (§7.4)", () => {
  it("contains no forbidden phrases, exclamation marks, or hype", () => {
    const entries: Array<[string, string]> = [];
    for (const [key, val] of Object.entries(copy)) {
      if (typeof val === "string") {
        entries.push([key, val]);
      } else if (typeof val === "function") {
        entries.push([key, val("Example")]);
      }
    }

    for (const [key, text] of entries) {
      const lower = text.toLowerCase();
      for (const bad of FORBIDDEN) {
        expect(lower, `copy.${key} ("${text}") contains forbidden "${bad}"`).not.toContain(bad);
      }
    }
  });
});
