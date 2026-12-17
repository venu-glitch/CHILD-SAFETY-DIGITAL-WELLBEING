import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const local = require("../classifier-local.js");

describe("Kids Safe ALGO Chrome Extension v2.5 local engine", () => {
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

  it("filters AI slop, brainrot, and multilingual horror/scam search queries", () => {
    const slop = local.classifyVideoLocal({
      title: "Skibidi Toilet 1000x Brainrot Gone Wrong!",
      ageBand: "5-8",
      filterAiSlop: true,
    });
    expect(slop.severity).toBe("block");
    expect(slop.risks).toContain("ai_slop_clickbait");

    const hiHorror = local.checkSearchQueryLocal("bhootiya chudail story", "5-8", true);
    expect(hiHorror.severity).toBe("age_restricted");

    const esScam = local.checkSearchQueryLocal("robux gratis 2026", "9-12", true);
    expect(esScam.severity).toBe("block");
  });

  it("enforces parent-blocked channels regardless of title", () => {
    const blocked = local.classifyVideoLocal({
      title: "Fun Science Experiments",
      channel: "Noisy Toy Unboxing TV",
      ageBand: "9-12",
      blockedChannels: ["Noisy Toy Unboxing"],
    });
    expect(blocked.severity).toBe("block");
    expect(blocked.risks).toContain("parent_blocked_channel");
  });

  it("evaluates overnight bedtime windows accurately", () => {
    expect(local.isBedtimeNow(true, "20:30", "07:00", new Date(2026, 0, 1, 21, 15))).toBe(true);
    expect(local.isBedtimeNow(true, "20:30", "07:00", new Date(2026, 0, 1, 2, 0))).toBe(true);
    expect(local.isBedtimeNow(true, "20:30", "07:00", new Date(2026, 0, 1, 14, 0))).toBe(false);
    expect(local.isBedtimeNow(false, "20:30", "07:00", new Date(2026, 0, 1, 22, 0))).toBe(false);
  });

  it("returns goal-aligned positive alternatives for blocked videos", () => {
    const alts = local.getPositiveAlternatives("5-8", ["creativity", "movement"], 3);
    expect(alts.length).toBe(3);
    expect(alts.some((a) => a.pillar === "movement" || a.pillar === "learning")).toBe(true);
    expect(alts.every((a) => Boolean(a.videoId && a.offlinePrompt))).toBe(true);

    const pool = [
      { videoId: "en1", title: "EN Vid", channel: "EnCh", pillar: "learning", lang: "en", minAge: 4 },
      { videoId: "hi1", title: "HI Vid", channel: "Khan Academy India - Hindi", pillar: "learning", lang: "hi", minAge: 6 },
      { videoId: "hi2", title: "Blocked HI", channel: "BadChannel", pillar: "learning", lang: "hi", minAge: 6 },
    ];
    const hiAlts = local.getPositiveAlternatives("9-12", ["learning"], 2, pool, {
      languages: ["hi"],
      blockedChannels: ["BadChannel"],
    });
    expect(hiAlts[0].videoId).toBe("hi1");
    expect(hiAlts.some((a) => a.channel === "BadChannel")).toBe(false);
  });

  it("rankSafeFeed enforces strict age windows (minAge/maxAge), language filter, goal-first ordering & channel diversity", () => {
    const sample = [
      { videoId: "t1", title: "Baby Songs", channel: "Super Simple", pillar: "music", lang: "en", minAge: 0, maxAge: 6 },
      { videoId: "t2", title: "Telugu Rhymes", channel: "ChuChuTV Telugu", pillar: "music", lang: "te", minAge: 0, maxAge: 7 },
      { videoId: "k1", title: "5th Grade Science", channel: "Crash Course Kids", pillar: "learning", lang: "en", minAge: 5, maxAge: 12 },
      { videoId: "c1", title: "Chess Opening 1", channel: "Chess.com", pillar: "chess", lang: "en", minAge: 7, maxAge: 17 },
      { videoId: "c2", title: "Chess Opening 2", channel: "Chess.com", pillar: "chess", lang: "en", minAge: 7, maxAge: 17 },
      { videoId: "c3", title: "Chess Tactics", channel: "GothamChess", pillar: "chess", lang: "en", minAge: 9, maxAge: 17 },
      { videoId: "p1", title: "Custom Parent Pick", channel: "MyFav", pillar: "coding", lang: "any", minAge: 0, maxAge: 17 },
    ];

    // 1. Toddler (0-4) + Telugu only -> ONLY Telugu toddler video + parent custom pick, ZERO 5th-grade or English videos!
    const toddlerTe = local.rankSafeFeed(sample, { ageBand: "0-4", languages: ["te"], learningGoals: ["music"] });
    expect(toddlerTe.map((v) => v.videoId)).toEqual(["t2", "p1"]);

    // 2. Teen (16-17) + English + Chess goal -> NO baby songs (maxAge 6), Chess ranked first & interleaved across Chess.com + GothamChess!
    const teenChess = local.rankSafeFeed(sample, { ageBand: "16-17", languages: ["en"], learningGoals: ["chess"] });
    expect(teenChess.some((v) => v.videoId === "t1")).toBe(false);
    expect(teenChess[0].pillar).toBe("chess");
    expect(teenChess[0].channel).not.toBe(teenChess[1].channel);

    // 3. goalsOnly mode returns strictly selected learningGoals
    const strictGoals = local.rankSafeFeed(sample, { ageBand: "16-17", languages: ["en"], learningGoals: ["chess"], goalsOnly: true });
    expect(strictGoals.every((v) => v.pillar === "chess")).toBe(true);
  });
});
