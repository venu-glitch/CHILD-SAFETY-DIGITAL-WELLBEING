import React, { useEffect, useState } from "react";

interface BoundProfile {
  profile_id: string;
  display_name: string;
  age_band: "4-7" | "8-12" | "13-16";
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
  disclosed_ai_origin?: boolean;
  is_educational?: boolean;
  surface?: "watch" | "shorts";
}

const VIDEOS: CatalogItem[] = [
  {
    id: "vid_pbs_1",
    title: "How Rainbows Form",
    channel_id: "UC_PBS_KIDS",
    channel_name: "Nature Kids",
    youtube_embed_id: "nCPPLhPTAIk",
    topic: "Nature",
    is_educational: true,
  },
  {
    id: "vid_khan_1",
    title: "Counting & Shapes",
    channel_id: "UC_KHAN_ACADEMY_KIDS",
    channel_name: "Khan Academy Kids",
    youtube_embed_id: "D0Ajq682yrA",
    topic: "Math",
    is_educational: true,
  },
  {
    id: "vid_scishow_1",
    title: "Volcanoes!",
    channel_id: "UC_SCISHOW_KIDS",
    channel_name: "SciShow Kids",
    youtube_embed_id: "lAmqsMQG3RM",
    topic: "Science",
    is_educational: true,
  },
  {
    id: "vid_slop_farm",
    title: "Fast-Cut AI Toy Spam",
    channel_id: "UC_AI_SLOP_FARM",
    channel_name: "Synthetic Channel",
    youtube_embed_id: "nCPPLhPTAIk",
    topic: "AI Spam Test",
    is_educational: false,
  },
  {
    id: "vid_shorts_test",
    title: "Endless Shorts Feed",
    channel_id: "UC_PBS_KIDS",
    channel_name: "Shorts Test",
    youtube_embed_id: "nCPPLhPTAIk",
    topic: "Shorts Test",
    surface: "shorts",
  },
];

function friendlyReason(codes: string[]): string {
  if (codes.includes("CALM_MODE_SHORTS_DISABLED")) return "Shorts are turned off to keep watching calm.";
  if (codes.includes("AI_ORIGIN_SYNTHETIC_SPAM")) return "Blocked because this channel posts synthetic AI spam.";
  if (codes.includes("AI_ORIGIN_DISCLOSED")) return "This is an AI-generated video — ask a parent first.";
  if (codes.includes("SCHEDULE_BEDTIME_ACTIVE")) return "It's bedtime right now. See you tomorrow!";
  if (codes.includes("DAILY_LIMIT_REACHED")) return "Time's up for today! Great job taking a break.";
  return "This channel isn't on your approved list yet — you can ask a parent.";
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

  const [selected, setSelected] = useState<CatalogItem | null>(null);
  const [decision, setDecision] = useState<{ decision: string; reason_codes: string[] } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [pinTarget, setPinTarget] = useState<BoundProfile | null>(null);
  const [pin, setPin] = useState("");

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast((c) => (c === msg ? null : c)), 3500);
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
  }

  useEffect(() => {
    if (deviceId && deviceToken) sync(deviceId, deviceToken).catch((e) => notify((e as Error).message));
  }, [deviceId, deviceToken]);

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
        minimal_context: `${activeProfile.display_name} wants to watch ${item.channel_name} (${item.title})`,
      }),
    });
    if (res.ok) notify("Sent to Parent! Approve it in the Parent Widget.");
  }

  async function switchKid(target: BoundProfile, enteredPin?: string) {
    if (!deviceId || !deviceToken) return;
    const res = await fetch(`${API_BASE}/v1/devices/${deviceId}/switch-profile`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-device-token": deviceToken },
      body: JSON.stringify({ profile_id: target.profile_id, tamper_pin: enteredPin }),
    });
    if (res.status === 403) {
      setPinTarget(target);
      return;
    }
    if (!res.ok) return notify("Incorrect PIN");
    setPinTarget(null);
    setPin("");
    setSelected(null);
    setDecision(null);
    await sync(deviceId, deviceToken);
    notify(`Switched to ${target.display_name}`);
  }

  if (!deviceId || !deviceToken) {
    return (
      <div className="widget" style={{ maxWidth: 400, margin: "0 auto" }}>
        <div className="brand" style={{ marginBottom: 4 }}>CalmGuard Kids</div>
        <div className="sub" style={{ marginBottom: 14 }}>Calm watching with no Shorts or autoplay.</div>
        {toast && <div className="toast">{toast}</div>}
        <button className="btn" style={{ width: "100%", marginBottom: 12, padding: 12 }} onClick={handleDemo}>
          Connect Demo Kids Tablet
        </button>
        <form onSubmit={handlePair} style={{ display: "flex", gap: 8 }}>
          <input className="input" maxLength={6} placeholder="6-digit parent code" value={code} onChange={(e) => setCode(e.target.value)} required />
          <button className="btn ghost" type="submit">Pair</button>
        </form>
      </div>
    );
  }

  return (
    <div className="widget">
      <div className="w-header">
        <div>
          <div className="brand">CalmGuard Kids</div>
          <div className="sub">{dailyLimit} min daily limit · Policy v{policyVersion}</div>
        </div>
        <button className="btn ghost" onClick={() => sync(deviceId, deviceToken).then(() => notify("Updated!"))}>
          Refresh
        </button>
      </div>

      {toast && <div className="toast">{toast}</div>}

      <div className="kids-row">
        {boundProfiles.map((bp) => (
          <button
            key={bp.profile_id}
            className={`kid-pill ${bp.is_active ? "active" : ""}`}
            onClick={() => switchKid(bp)}
          >
            {bp.display_name} ({bp.age_band})
          </button>
        ))}
      </div>

      {pinTarget && (
        <div className="pin-box">
          <input
            className="input"
            type="password"
            placeholder={`Parent PIN for ${pinTarget.display_name} (1234)`}
            value={pin}
            onChange={(e) => setPin(e.target.value)}
          />
          <button className="btn" onClick={() => switchKid(pinTarget, pin)}>Unlock</button>
        </div>
      )}

      <div className="calm-bar">
        <span>Calm Mode Active · No Shorts · No Autoplay</span>
        <span>{activeProfile?.access_mode.toUpperCase()}</span>
      </div>

      {selected && decision && (
        <div className="player-box">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <strong>{selected.title}</strong>
            <button className="btn ghost" style={{ padding: "4px 9px", fontSize: 12 }} onClick={() => setSelected(null)}>
              Close
            </button>
          </div>
          {decision.decision === "allow" || decision.decision === "warn" ? (
            <iframe
              className="player-frame"
              src={`https://www.youtube-nocookie.com/embed/${selected.youtube_embed_id}?rel=0&modestbranding=1&autoplay=0`}
              title={selected.title}
              sandbox="allow-scripts allow-same-origin allow-presentation"
              allow="encrypted-media; picture-in-picture"
              allowFullScreen
            />
          ) : (
            <div style={{ marginTop: 10 }}>
              <div style={{ fontSize: 13.5, marginBottom: 10 }}>{friendlyReason(decision.reason_codes)}</div>
              {decision.decision === "hold_for_parent" && (
                <button className="btn" onClick={() => askParent(selected)}>Ask Parent to Unlock</button>
              )}
            </div>
          )}
        </div>
      )}

      <div className="video-grid">
        {VIDEOS.map((v) => (
          <button className="vcard" key={v.id} onClick={() => openVideo(v)}>
            <span className={`vcard-tag ${v.surface === "shorts" || v.channel_id === "UC_AI_SLOP_FARM" ? "warn" : ""}`}>
              {v.topic}
            </span>
            <div className="vcard-title">{v.title}</div>
            <div className="vcard-chan">{v.channel_name}</div>
          </button>
        ))}
      </div>
    </div>
  );
}
