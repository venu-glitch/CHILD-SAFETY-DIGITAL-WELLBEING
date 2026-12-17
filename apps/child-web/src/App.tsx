import React, { useEffect, useState } from "react";

interface BoundProfile {
  profile_id: string;
  display_name: string;
  age_band: string;
  access_mode: string;
  is_active: number;
}

interface CatalogItem {
  id: string;
  title: string;
  channel_id: string;
  channel_name: string;
  youtube_embed_id: string;
  topic: string;
  pillar: string;
  skill_badge?: string;
  offline_activity?: string;
  disclosed_ai_origin?: boolean;
  is_educational?: boolean;
  surface?: "watch" | "shorts";
}

interface DiscoveryApiItem {
  item: {
    id: string;
    title: string;
    channel: string;
    channel_id: string;
    video_id: string;
    youtube_embed_id?: string;
    pillar: string;
    topics: string[];
    skill_badge: string;
    offline_activity: string;
    surface: "watch" | "shorts";
  };
  why_recommended: string;
}

const SAFETY_TEST_ITEMS: CatalogItem[] = [
  {
    id: "vid_scishow_volcano",
    title: "Volcanoes Explained!",
    channel_id: "UC_SCISHOW_KIDS",
    channel_name: "Peekaboo Kidz (Ask Parent)",
    youtube_embed_id: "lAmqsMQG3RM",
    topic: "science",
    pillar: "learning",
    skill_badge: "Earth Detective",
    offline_activity: "Sketch a volcano and label the magma chamber!",
    is_educational: true,
  },
  {
    id: "vid_slop_farm",
    title: "Fast-Cut AI Toy Spam",
    channel_id: "UC_AI_SLOP_FARM",
    channel_name: "Synthetic Channel",
    youtube_embed_id: "nCPPLhPTAIk",
    topic: "ai spam",
    pillar: "safety_test",
    is_educational: false,
  },
  {
    id: "vid_shorts_test",
    title: "Endless Shorts Feed",
    channel_id: "UC_PBS_KIDS",
    channel_name: "Shorts Test",
    youtube_embed_id: "nCPPLhPTAIk",
    topic: "shorts",
    pillar: "safety_test",
    surface: "shorts",
  },
];

const PILLARS = [
  { id: "all", label: "For You" },
  { id: "learning", label: "Learning" },
  { id: "creativity", label: "Creativity" },
  { id: "confidence", label: "Confidence" },
  { id: "movement", label: "Movement" },
  { id: "tech", label: "Tech" },
] as const;

function friendlyReason(codes: string[]): string {
  if (codes.includes("CALM_MODE_SHORTS_DISABLED")) {
    return "This video isn't part of your viewing choices — Shorts are paused to keep watching calm. Here's something else you might enjoy:";
  }
  if (codes.includes("AI_ORIGIN_SYNTHETIC_SPAM")) {
    return "This video isn't part of your viewing choices. Here's something else you might enjoy:";
  }
  if (codes.includes("SCHEDULE_BEDTIME_ACTIVE")) return "It's bedtime right now. See you tomorrow!";
  if (codes.includes("DAILY_LIMIT_REACHED")) return "Time's up for today! Great job taking a screen break.";
  return "This video isn't on your approved list yet — ask a parent, or pick one of these fun choices:";
}

const API_BASE = import.meta.env.VITE_API_BASE ?? "";

export default function App() {
  const [deviceId, setDeviceId] = useState<string | null>(() => localStorage.getItem("csdw_device_id"));
  const [deviceToken, setDeviceToken] = useState<string | null>(() => localStorage.getItem("csdw_device_token"));
  const [code, setCode] = useState("");

  const [activeProfile, setActiveProfile] = useState<{
    id: string;
    display_name: string;
    age_band: string;
    access_mode: string;
  } | null>(null);
  const [boundProfiles, setBoundProfiles] = useState<BoundProfile[]>([]);
  const [dailyLimit, setDailyLimit] = useState(60);
  const [policyVersion, setPolicyVersion] = useState(1);
  const [devicePaused, setDevicePaused] = useState(false);

  const [activePillar, setActivePillar] = useState<string>("all");
  const [discoveryItems, setDiscoveryItems] = useState<CatalogItem[]>([]);
  const [breakPrompt, setBreakPrompt] = useState<string>("");
  const [alternatives, setAlternatives] = useState<CatalogItem[]>([]);

  const [selected, setSelected] = useState<CatalogItem | null>(null);
  const [decision, setDecision] = useState<{ decision: string; reason_codes: string[] } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [pinTarget, setPinTarget] = useState<BoundProfile | null>(null);
  const [pin, setPin] = useState("");

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast((c) => (c === msg ? null : c)), 3500);
  }

  function mapApiItem(entry: DiscoveryApiItem): CatalogItem {
    return {
      id: entry.item.video_id,
      title: entry.item.title,
      channel_id: entry.item.channel_id,
      channel_name: entry.item.channel,
      youtube_embed_id: entry.item.youtube_embed_id ?? "nCPPLhPTAIk",
      topic: entry.item.topics[0] ?? entry.item.pillar,
      pillar: entry.item.pillar,
      skill_badge: entry.item.skill_badge,
      offline_activity: entry.item.offline_activity,
      is_educational: true,
      surface: entry.item.surface,
    };
  }

  async function loadDiscovery(ageBand: string, pillar: string) {
    try {
      const qs = new URLSearchParams({ age_band: ageBand, limit: "6" });
      if (pillar !== "all") qs.set("pillar", pillar);
      const res = await fetch(`${API_BASE}/v1/discovery/feed?${qs.toString()}`);
      if (!res.ok) return;
      const data = (await res.json()) as {
        items: DiscoveryApiItem[];
        healthy_break_prompt: string;
      };
      setDiscoveryItems(data.items.map(mapApiItem));
      setBreakPrompt(data.healthy_break_prompt);
    } catch {
      // keep existing items on transient error
    }
  }

  async function sync(devId: string, token: string) {
    const res = await fetch(`${API_BASE}/v1/devices/${devId}/policy`, {
      headers: { "x-device-token": token },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? "Sync failed");
    setActiveProfile(data.active_profile);
    setBoundProfiles(data.bound_profiles ?? []);
    setDailyLimit(data.signed_bundle.payload.schedule.daily_limit_minutes);
    setPolicyVersion(data.signed_bundle.payload.version);
    setDevicePaused(Boolean(data.device_paused));
    loadDiscovery(data.active_profile.age_band, activePillar);
  }

  useEffect(() => {
    if (deviceId && deviceToken) sync(deviceId, deviceToken).catch((e) => notify((e as Error).message));
  }, [deviceId, deviceToken]);

  useEffect(() => {
    if (activeProfile) loadDiscovery(activeProfile.age_band, activePillar);
  }, [activePillar]);

  async function handleDemo() {
    const res = await fetch(`${API_BASE}/v1/dev/seed-demo`, { method: "POST" });
    const data = await res.json();
    if (data.demo_device_id && data.demo_device_token) {
      localStorage.setItem("csdw_device_id", data.demo_device_id);
      localStorage.setItem("csdw_device_token", data.demo_device_token);
      setDeviceId(data.demo_device_id);
      setDeviceToken(data.demo_device_token);
      notify("Connected to Living Room Tablet");
    }
  }

  async function handlePair(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch(`${API_BASE}/v1/devices/enrol`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: code.trim(), display_name: "Kids Tablet", platform: "child_web_player" }),
    });
    const data = await res.json();
    if (!res.ok) return notify(data.error ?? "Invalid code");
    localStorage.setItem("csdw_device_id", data.device_id);
    localStorage.setItem("csdw_device_token", data.device_token);
    setDeviceId(data.device_id);
    setDeviceToken(data.device_token);
  }

  async function openVideo(item: CatalogItem) {
    if (!deviceToken || !activeProfile) return;
    setSelected(item);
    setAlternatives([]);
    const res = await fetch(`${API_BASE}/v1/decisions/evaluate`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-device-token": deviceToken },
      body: JSON.stringify({
        profile_id: activeProfile.id,
        input: {
          platform: "child_web_player",
          surface: item.surface ?? "watch",
          channel_id: item.channel_id,
          video_id: item.id,
          topics: [item.topic.toLowerCase()],
          disclosed_ai_origin: Boolean(item.disclosed_ai_origin),
          is_educational: Boolean(item.is_educational),
          now_utc: new Date().toISOString(),
          local_hour: new Date().getHours(),
          minutes_used_today: 0,
        },
      }),
    });
    const data = await res.json();
    setDecision(data.result);

    if (data.result?.decision !== "allow") {
      const altRes = await fetch(`${API_BASE}/v1/discovery/alternatives`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          blocked_title: item.title,
          blocked_video_id: item.id,
          age_band: activeProfile.age_band,
          limit: 3,
        }),
      });
      if (altRes.ok) {
        const altData = (await altRes.json()) as { alternatives: DiscoveryApiItem[] };
        setAlternatives(altData.alternatives.map(mapApiItem));
      }
    }
  }

  async function askParent(item: CatalogItem) {
    if (!deviceToken || !activeProfile) return;
    const res = await fetch(`${API_BASE}/v1/approval-requests`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-device-token": deviceToken },
      body: JSON.stringify({
        profile_id: activeProfile.id,
        dimension: "channel",
        resource_reference: item.channel_id,
        minimal_context: `${activeProfile.display_name} wants to watch "${item.title}" (${item.channel_name})`,
      }),
    });
    if (res.ok) notify("Asked your parent! They can allow it from their widget.");
  }

  async function switchProfile(target: BoundProfile, enteredPin?: string) {
    if (!deviceId || !deviceToken) return;
    const res = await fetch(`${API_BASE}/v1/devices/${deviceId}/switch-profile`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-device-token": deviceToken },
      body: JSON.stringify({ profile_id: target.profile_id, tamper_pin: enteredPin }),
    });
    const data = await res.json();
    if (res.status === 403) {
      setPinTarget(target);
      return;
    }
    if (!res.ok) return notify(data.error ?? "Could not switch");
    setPinTarget(null);
    setPin("");
    setSelected(null);
    setDecision(null);
    setAlternatives([]);
    await sync(deviceId, deviceToken);
    notify(`Switched to ${target.display_name}`);
  }

  if (!deviceId || !deviceToken) {
    return (
      <div className="widget" style={{ maxWidth: 400 }}>
        <div className="top-row">
          <div className="title">Kids Safe ALGO</div>
        </div>
        <p style={{ margin: "0 0 14px", fontSize: 13, color: "#4e6b5c" }}>
          Explore, learn &amp; grow with calm, age-aware videos — no Shorts, no autoplay.
        </p>
        <button className="btn" style={{ width: "100%", marginBottom: 12, padding: 11 }} onClick={handleDemo}>
          Connect Demo Shared Tablet
        </button>
        <form onSubmit={handlePair} style={{ display: "flex", gap: 8 }}>
          <input
            className="input"
            placeholder="6-digit parent code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            maxLength={6}
            required
          />
          <button className="btn ghost" type="submit">Pair</button>
        </form>
      </div>
    );
  }

  const visibleCards: CatalogItem[] = [
    ...discoveryItems.filter((d) => d.id !== "vid_scishow_volcano"),
    ...(activePillar === "all" ? SAFETY_TEST_ITEMS : []),
  ];

  return (
    <div className="widget">
      <div className="top-row">
        <div className="title">Kids Safe ALGO</div>
        <button className="btn ghost small" onClick={() => sync(deviceId, deviceToken)}>Refresh</button>
      </div>

      {toast && <div className="toast">{toast}</div>}

      {devicePaused && (
        <div className="blocked-box" style={{ marginBottom: 12 }}>
          <div className="blocked-title">Screen Time Paused</div>
          <div className="blocked-msg">Your parent paused this device for a quick break. Tap Refresh when they resume it!</div>
        </div>
      )}

      <div className="profile-bar">
        {boundProfiles.map((bp) => (
          <button
            key={bp.profile_id}
            className={`pill ${bp.profile_id === activeProfile?.id ? "active" : ""}`}
            onClick={() => switchProfile(bp)}
          >
            {bp.display_name} ({bp.age_band})
          </button>
        ))}
      </div>

      {pinTarget && (
        <div className="pin-box">
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>
            Parent PIN needed to switch to {pinTarget.display_name} (demo: 1234)
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <input
              className="input"
              type="password"
              placeholder="PIN"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
            />
            <button className="btn small" onClick={() => switchProfile(pinTarget, pin)}>Unlock</button>
            <button className="btn ghost small" onClick={() => { setPinTarget(null); setPin(""); }}>Cancel</button>
          </div>
        </div>
      )}

      {activeProfile && (
        <div className="calm-bar">
          <span>Calm Discovery · Ages {activeProfile.age_band}</span>
          <span>{dailyLimit} min/day · v{policyVersion}</span>
        </div>
      )}

      <div className="profile-bar" style={{ marginTop: 8 }}>
        {PILLARS.map((p) => (
          <button
            key={p.id}
            className={`pill ${activePillar === p.id ? "active" : ""}`}
            style={{ fontSize: 12, padding: "5px 10px" }}
            onClick={() => setActivePillar(p.id)}
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="video-grid">
        {visibleCards.map((v) => (
          <button
            key={v.id}
            className={`vid-card ${selected?.id === v.id ? "selected" : ""}`}
            onClick={() => openVideo(v)}
          >
            <div className="vid-topic">{v.skill_badge ?? v.topic}</div>
            <div className="vid-title">{v.title}</div>
            <div className="vid-sub">{v.channel_name}</div>
          </button>
        ))}
      </div>

      {selected && decision && (
        <div className="player-card">
          {decision.decision === "allow" ? (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{selected.title}</div>
                {selected.skill_badge && (
                  <span style={{ fontSize: 11, fontWeight: 700, color: "#0d6b47", background: "#e5f6ed", padding: "3px 8px", borderRadius: 99 }}>
                    {selected.skill_badge}
                  </span>
                )}
              </div>
              <iframe
                className="player-frame"
                src={`https://www.youtube-nocookie.com/embed/${selected.youtube_embed_id}?rel=0&modestbranding=1&autoplay=0`}
                title={selected.title}
                sandbox="allow-scripts allow-same-origin allow-presentation"
                allow="encrypted-media; picture-in-picture"
                allowFullScreen
              />
              {selected.offline_activity && (
                <div style={{ marginTop: 10, fontSize: 12, color: "#1d4f3a", background: "#eef8f2", padding: "8px 10px", borderRadius: 10 }}>
                  <strong>Try off-screen:</strong> {selected.offline_activity}
                </div>
              )}
            </>
          ) : (
            <div className="blocked-box">
              <div className="blocked-title">
                {decision.decision === "hold_for_parent" ? "Ask a Parent First" : "Let's Pick Something Better"}
              </div>
              <div className="blocked-msg">{friendlyReason(decision.reason_codes)}</div>
              {decision.decision === "hold_for_parent" && (
                <button className="btn small" style={{ marginBottom: 10 }} onClick={() => askParent(selected)}>
                  Ask Parent to Unlock
                </button>
              )}
              {alternatives.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 8, textAlign: "left" }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: "#0d6b47", textTransform: "uppercase" }}>
                    Recommended Instead
                  </div>
                  {alternatives.map((alt) => (
                    <button
                      key={alt.id}
                      className="vid-card"
                      style={{ padding: "8px 10px", background: "#ffffff" }}
                      onClick={() => openVideo(alt)}
                    >
                      <div className="vid-title" style={{ fontSize: 13 }}>{alt.title}</div>
                      <div className="vid-sub">{alt.channel_name} · {alt.skill_badge}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {breakPrompt && (
        <div style={{ marginTop: 12, fontSize: 12, color: "#456355", textAlign: "center", background: "#f4faf7", padding: "8px 10px", borderRadius: 10 }}>
          {breakPrompt}
        </div>
      )}
    </div>
  );
}
