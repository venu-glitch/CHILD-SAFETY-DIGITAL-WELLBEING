import { describe, expect, it } from "vitest";
import type { DiscoveryCatalogItem } from "@csdw/policy-schema";
import {
  buildPositiveDiscoveryFeed,
  classifyContentContextual,
  findSafeAlternatives,
} from "../src/index.js";

const SAMPLE_CATALOG: DiscoveryCatalogItem[] = [
  {
    id: "v-rainbows",
    title: "How Rainbows Form — Science for Kids",
    channel: "Peekaboo Kidz",
    channel_id: "UC_PEEKABOO_KIDZ",
    video_id: "vid_rainbows",
    description: "Fun science lesson explaining how sunlight and raindrops create rainbows.",
    pillar: "learning",
    topics: ["science", "nature"],
    min_age: 4,
    max_age: 10,
    difficulty: "starter",
    duration_minutes: 5,
    language: "English",
    skill_badge: "Curious Scientist",
    offline_activity: "Spot 3 colors of the rainbow around your room!",
    safety_categories: [],
    disclosed_ai: false,
    surface: "watch",
    source: "curated",
  },
  {
    id: "v-draw",
    title: "Easy Cartoon Rocket Drawing Step by Step",
    channel: "Art Hub Kids",
    channel_id: "UC_ART_HUB",
    video_id: "vid_draw",
    description: "Creative drawing tutorial to sketch and color a space rocket.",
    pillar: "creativity",
    topics: ["drawing", "art"],
    min_age: 4,
    max_age: 12,
    difficulty: "starter",
    duration_minutes: 7,
    language: "English",
    skill_badge: "Young Artist",
    offline_activity: "Grab paper and draw your own planet next to the rocket!",
    safety_categories: [],
    disclosed_ai: false,
    surface: "watch",
    source: "curated",
  },
  {
    id: "v-confidence",
    title: "Storytelling & Public Speaking Confidence for Kids",
    channel: "Brave Voices Club",
    channel_id: "UC_BRAVE_VOICES",
    video_id: "vid_confidence",
    description: "Build confidence, communication skills, and empathy through short stories.",
    pillar: "confidence",
    topics: ["communication", "storytelling"],
    min_age: 5,
    max_age: 13,
    difficulty: "explorer",
    duration_minutes: 6,
    language: "English",
    skill_badge: "Confident Speaker",
    offline_activity: "Tell a 1-minute story to someone in your family.",
    safety_categories: [],
    disclosed_ai: false,
    surface: "watch",
    source: "curated",
  },
  {
    id: "v-coding",
    title: "Build Your First Scratch Game — Coding & Robotics",
    channel: "Code Builders Lab",
    channel_id: "UC_CODE_BUILDERS",
    video_id: "vid_coding",
    description: "Beginner Scratch programming and problem-solving for kids.",
    pillar: "tech",
    topics: ["coding", "robotics"],
    min_age: 8,
    max_age: 15,
    difficulty: "builder",
    duration_minutes: 10,
    language: "English",
    skill_badge: "Future Builder",
    offline_activity: "Write 3 step-by-step instructions for a friend like a robot!",
    safety_categories: [],
    disclosed_ai: false,
    surface: "watch",
    source: "curated",
  },
  {
    id: "v-yoga",
    title: "5-Minute Animal Stretch & Calm Yoga for Kids",
    channel: "Move & Grow Kids",
    channel_id: "UC_MOVE_GROW",
    video_id: "vid_yoga",
    description: "Healthy movement, balance, and breathing exercises.",
    pillar: "movement",
    topics: ["yoga", "healthy_habits"],
    min_age: 2,
    max_age: 10,
    difficulty: "starter",
    duration_minutes: 5,
    language: "English",
    skill_badge: "Healthy Mover",
    offline_activity: "Try standing like a flamingo for 10 seconds!",
    safety_categories: [],
    disclosed_ai: false,
    surface: "watch",
    source: "curated",
  },
  {
    id: "v-zombie-unsafe",
    title: "Scary Zombie Apocalypse Jumpscare Blood Challenge",
    channel: "Horror Clicks",
    channel_id: "UC_HORROR",
    video_id: "vid_zombie",
    description: "Terrifying zombie jumpscares and gore.",
    pillar: "learning",
    topics: ["horror"],
    min_age: 0,
    max_age: 17,
    difficulty: "starter",
    duration_minutes: 8,
    language: "English",
    skill_badge: "None",
    offline_activity: "None",
    safety_categories: ["violence_graphic"],
    disclosed_ai: false,
    surface: "watch",
    source: "curated",
  },
];

describe("Kids Safe ALGO — Contextual Classifier & Positive Discovery", () => {
  it("blocks graphic violence and horror zombies with a friendly child message", () => {
    const res = classifyContentContextual({
      title: "Scary Zombie Massacre Blood & Jumpscare Prank",
      description: "Horror torture gameplay",
      channel: "Nightmare Clips",
      tags: ["zombie", "horror"],
      captions: "",
      age_band: "5-8",
      surface: "watch",
    });
    expect(res.severity).toBe("block");
    expect(res.dimensions.violence_disturbing).toBeGreaterThanOrEqual(80);
    expect(res.friendly_child_message).toContain("Here's something else you might enjoy");
    expect(res.friendly_child_message.toLowerCase()).not.toContain("gore");
  });

  it("distinguishes educational history discussion of weapons from violence glorification", () => {
    const historyDoc = classifyContentContextual({
      title: "How Medieval Castles, Shields & Swords Worked — Museum History Explained",
      description: "Educational history documentary for students.",
      channel: "World History Museum",
      tags: ["history", "educational"],
      captions: "",
      age_band: "9-12",
      surface: "watch",
    });
    expect(historyDoc.severity).toBe("safe");
    expect(historyDoc.dimensions.violence_disturbing).toBeLessThan(30);
    expect(historyDoc.educational_score).toBeGreaterThanOrEqual(75);
  });

  it("applies age-band differentiation between 0-4 and 9-12", () => {
    const mildToy = classifyContentContextual({
      title: "Cardboard Sword Craft & Foam Shield DIY",
      description: "Fun craft project",
      channel: "Maker Kids",
      tags: ["craft"],
      captions: "",
      age_band: "0-4",
      surface: "watch",
    });
    const olderKid = classifyContentContextual({
      title: "Cardboard Sword Craft & Foam Shield DIY",
      description: "Fun craft project",
      channel: "Maker Kids",
      tags: ["craft"],
      captions: "",
      age_band: "9-12",
      surface: "watch",
    });
    expect(mildToy.severity).toBe("age_restricted");
    expect(olderKid.severity).toBe("safe");
  });

  it("builds a diverse, non-addictive Positive Discovery feed excluding unsafe items", () => {
    const feed = buildPositiveDiscoveryFeed({
      catalog: SAMPLE_CATALOG,
      age_band: "5-8",
      learning_goals: ["learning", "creativity", "confidence"],
      limit: 4,
    });
    expect(feed.items.length).toBeGreaterThanOrEqual(3);
    expect(feed.items.some((i) => i.item.id === "v-zombie-unsafe")).toBe(false);
    expect(feed.pillars_covered.length).toBeGreaterThanOrEqual(3);
    expect(feed.healthy_break_prompt.length).toBeGreaterThan(10);
  });

  it("returns friendly safe alternatives whenever a video is blocked", () => {
    const alts = findSafeAlternatives({
      blocked_title: "Scary Zombie Apocalypse Jumpscare Blood Challenge",
      blocked_video_id: "vid_zombie",
      catalog: SAMPLE_CATALOG,
      age_band: "5-8",
      learning_goals: ["learning", "creativity"],
      limit: 3,
    });
    expect(alts.length).toBe(3);
    expect(alts.every((a) => a.item.id !== "v-zombie-unsafe")).toBe(true);
    expect(alts.every((a) => a.severity === "safe" || a.severity === "caution")).toBe(true);
  });
});
