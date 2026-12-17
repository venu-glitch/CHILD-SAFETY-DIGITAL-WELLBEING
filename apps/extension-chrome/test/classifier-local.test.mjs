import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const local = require("../classifier-local.js");

describe("Kids Safe ALGO Chrome Extension local classifier", () => {
  it("blocks graphic violence, scams, and horror for ages 5-8", () => {
    const horror = local.classifyVideoLocal({
      title: "Scary Zombie Jumpscare Prank at 3AM",
      ageBand: "5-8",
      filterAiSlop: true,
    });
    expect(["block", "age_restricted"]).toContain(horror.severity);
    expect(horror.friendlyMessage.length).toBeGreaterThan(10);

    const scam = local.classifyVideoLocal({
      title: "FREE ROBUX Generator Glitch 2026",
      ageBand: "9-12",
    });
    expect(scam.severity).toBe("block");
    expect(scam.risks).toContain("scam_gambling");
  });

  it("allows educational history and benign craft context while holding for ages 0-4", () => {
    const history9 = local.classifyVideoLocal({
      title: "How Medieval Castles & Sword Fighting Worked — History Documentary",
      channel: "Smithsonian Channel",
      ageBand: "9-12",
    });
    expect(history9.severity).toBe("safe");
    expect(history9.contextNote).toMatch(/educational|historical/i);

    const craft7 = local.classifyVideoLocal({
      title: "DIY Cardboard Sword Craft for Kids",
      ageBand: "5-8",
    });
    expect(craft7.severity).toBe("safe");

    const toddler = local.classifyVideoLocal({
      title: "Medieval Sword Fight Explained — History",
      ageBand: "0-4",
    });
    expect(toddler.severity).toBe("age_restricted");
  });

  it("filters AI slop & brainrot for kids when enabled", () => {
    const slop = local.classifyVideoLocal({
      title: "Skibidi Toilet 1000x Brainrot Gone Wrong!",
      ageBand: "5-8",
      filterAiSlop: true,
    });
    expect(slop.severity).toBe("block");
    expect(slop.risks).toContain("ai_slop_clickbait");
  });

  it("returns goal-aligned positive alternatives for blocked videos", () => {
    const alts = local.getPositiveAlternatives("5-8", ["creativity", "movement"], 3);
    expect(alts.length).toBe(3);
    expect(alts.some((a) => a.pillar === "creativity" || a.pillar === "movement")).toBe(true);
    expect(alts.every((a) => Boolean(a.searchQuery && a.offlinePrompt))).toBe(true);
  });
});
