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

const CURATED_CATALOG: CatalogItem[] = [
  {
    id: "vid_pbs_1",
    title: "How Rainbows Form — Nature Walk",
    channel_id: "UC_PBS_KIDS",
    channel_name: "PBS KIDS",
    youtube_embed_id: "nCPPLhPTAIk",
    topic: "nature",
    is_educational: true,
  },
  {
    id: "vid_khan_1",
    title: "Counting & Shapes Adventure",
    channel_id: "UC_KHAN_ACADEMY_KIDS",
    channel_name: "Khan Academy Kids",
    youtube_embed_id: "D0Ajq682yrA",
    topic: "math",
    is_educational: true,
  },
  {
    id: "vid_natgeo_1",
    title: "Amazing Ocean Animals",
    channel_id: "UC_NATGEO_KIDS",
    channel_name: "National Geographic Kids",
    youtube_embed_id: "JO634272560",
    topic: "science",
    is_educational: true,
  },
  {
    id: "vid_scishow_1",
    title: "Volcanoes! (Requires Parent Approval in Strict Mode)",
    channel_id: "UC_SCISHOW_KIDS",
    channel_name: "SciShow Kids",
    youtube_embed_id: "lAmqsMQG3RM",
    topic: "science",
    is_educational: true,
  },
  {
    id: "vid_ai_disclosed",
    title: "Synthetic Cartoon Story (Tier 1 Disclosed AI)",
    channel_id: "UC_PBS_KIDS",
    channel_name: "Disclosed AI Creator",
    youtube_embed_id: "nCPPLhPTAIk",
    topic: "stories",
    disclosed_ai_origin: true,
    is_educational: false,
  },
  {
    id: "vid_slop_farm",
    title: "100x Fast-Cut AI Toy Spam (Tier 2 Synthetic Spam)",
    channel_id: "UC_AI_SLOP_FARM",
    channel_name: "AutoSlop Kids 99",
    youtube_embed_id: "nCPPLhPTAIk",
    topic: "entertainment",
    is_educational: false,
  },
  {
    id: "vid_shorts_test",
    title: "Endless Shorts Feed (Calm Mode Test)",
    channel_id: "UC_PBS_KIDS",
    channel_name: "Shorts Surface",
    youtube_embed_id: "nCPPLhPTAIk",
    topic: "stories",
    surface: "shorts",
  },
];

const API_BASE = import.meta.env.VITE_API_BASE ?? "";

export default function App() {
  const [deviceId, setDeviceId] = useState<string | null>(() => localStorage.getItem("csdw_device_id"));
  const [deviceToken, setDeviceToken] = useState<string | null>(() => localStorage.getItem("csdw_device_token"));
  const [pairingCode, setPairingCode] = useState("");
  const [deviceName, setDeviceName] = useState("Living Room Tablet");

  const [activeProfile, setActiveProfile] = useState<{
    id: string;
    display_name: string;
    age_band: string;
    access_mode: string;
  } | null>(null);
  const [boundProfiles, setBoundProfiles] = useState<BoundProfile[]>([]);
  const [policyVersion, setPolicyVersion] = useState<number>(0);
  const [dailyLimit, setDailyLimit] = useState<number>(60);
  const [breakInterval, setBreakInterval] = useState<number>(20);
  const [minutesUsed, setMinutesUsed] = useState<number>(0);

  const [selectedVideo, setSelectedVideo] = useState<CatalogItem | null>(null);
  const [evalResult, setEvalResult] = useState<{
    decision: string;
    reason_codes: string[];
    explanation_key: string;
    origin_label: string;
  } | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [pinPromptProfile, setPinPromptProfile] = useState<BoundProfile | null>(null);
  const [pinInput, setPinInput] = useState("");

  async function syncPolicy(devId: string, token: string) {
    const res = await fetch(`${API_BASE}/v1/devices/${devId}/policy`, {
      headers: { "x-device-token": token },
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error ?? "Failed to sync signed policy");
    }
    setActiveProfile(data.active_profile);
    setBoundProfiles(data.bound_profiles ?? []);
    setPolicyVersion(data.signed_bundle.payload.version);
    setDailyLimit(data.signed_bundle.payload.schedule.daily_limit_minutes);
    setBreakInterval(data.signed_bundle.payload.schedule.break_interval_minutes);
  }

  useEffect(() => {
    if (deviceId && deviceToken) {
      syncPolicy(deviceId, deviceToken).catch((e) => setStatusMsg((e as Error).message));
    }
  }, [deviceId, deviceToken]);

  useEffect(() => {
    if (!selectedVideo || evalResult?.decision !== "allow") return;
    const timer = setInterval(() => setMinutesUsed((m) => m + 1), 60_000);
    return () => clearInterval(timer);
  }, [selectedVideo, evalResult]);

  async function handlePair(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg(null);
    const res = await fetch(`${API_BASE}/v1/devices/enrol`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        code: pairingCode.trim(),
        display_name: deviceName,
        platform: "child_web_player",
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusMsg(data.error ?? "Pairing failed");
      return;
    }
    localStorage.setItem("csdw_device_id", data.device_id);
    localStorage.setItem("csdw_device_token", data.device_token);
    setDeviceId(data.device_id);
    setDeviceToken(data.device_token);
  }

  async function handleDemoPair() {
    setStatusMsg(null);
    const res = await fetch(`${API_BASE}/v1/dev/seed-demo`, { method: "POST" });
    const data = await res.json();
    if (data.demo_device_id && data.demo_device_token) {
      localStorage.setItem("csdw_device_id", data.demo_device_id);
      localStorage.setItem("csdw_device_token", data.demo_device_token);
      setDeviceId(data.demo_device_id);
      setDeviceToken(data.demo_device_token);
      setStatusMsg("Connected to Maple Family Shared Tablet (Tamper PIN: 1234).");
    } else {
      setStatusMsg("Demo already seeded — generate a 6-digit pairing code in Parent Dashboard.");
    }
  }

  async function handleSelectVideo(item: CatalogItem) {
    if (!deviceToken || !activeProfile) return;
    setStatusMsg(null);
    setSelectedVideo(item);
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
          topics: [item.topic],
          disclosed_ai_origin: Boolean(item.disclosed_ai_origin),
          is_educational: Boolean(item.is_educational),
          now_utc: new Date().toISOString(),
          local_hour: new Date().getHours(),
          minutes_used_today: minutesUsed,
        },
      }),
    });
    const data = await res.json();
    setEvalResult(data.result);

    // Record minimal privacy-safe telemetry (no raw URL or video title)
    await fetch(`${API_BASE}/v1/events/batch`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-device-token": deviceToken },
      body: JSON.stringify({
        events: [
          {
            profile_id: activeProfile.id,
            adapter_id: "child_web_player",
            policy_version: policyVersion,
            decision: data.result.decision,
            reason_codes: data.result.reason_codes,
            origin_label: data.result.origin_label,
            occurred_at: new Date().toISOString(),
          },
        ],
      }),
    });
  }

  async function handleAskParent(item: CatalogItem) {
    if (!deviceToken || !activeProfile) return;
    const res = await fetch(`${API_BASE}/v1/approval-requests`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-device-token": deviceToken },
      body: JSON.stringify({
        profile_id: activeProfile.id,
        dimension: "channel",
        resource_reference: item.channel_id,
        minimal_context: `${activeProfile.display_name} asked for ${item.channel_name} (${item.topic})`,
      }),
    });
    if (res.ok) {
      setStatusMsg("Request sent to your parent! Once approved, tap Refresh Policy.");
    }
  }

  async function handleSwitchProfile(target: BoundProfile, pin?: string) {
    if (!deviceId || !deviceToken) return;
    const res = await fetch(`${API_BASE}/v1/devices/${deviceId}/switch-profile`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-device-token": deviceToken },
      body: JSON.stringify({ profile_id: target.profile_id, tamper_pin: pin }),
    });
    const data = await res.json();
    if (res.status === 403) {
      setPinPromptProfile(target);
      setStatusMsg(data.error);
      return;
    }
    if (!res.ok) {
      setStatusMsg(data.error ?? "Switch failed");
      return;
    }
    setPinPromptProfile(null);
    setPinInput("");
    setStatusMsg(null);
    setSelectedVideo(null);
    setEvalResult(null);
    await syncPolicy(deviceId, deviceToken);
  }

  if (!deviceId || !deviceToken) {
    return (
      <div className="container" style={{ maxWidth: 460, marginTop: 60 }}>
        <div className="card">
          <div className="brand" style={{ marginBottom: 6 }}>CalmGuard Curated Child Player</div>
          <p className="muted">
            Calm, allowlist-first watching — no Shorts, no autoplay, no endless scrolling. Pair this device with a 6-digit code from the Parent Dashboard.
          </p>
          {statusMsg && <div className="notice">{statusMsg}</div>}
          <form onSubmit={handlePair} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <input
              placeholder="Device name (e.g. Living Room Tablet)"
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
              required
            />
            <input
              placeholder="6-digit pairing code"
              value={pairingCode}
              onChange={(e) => setPairingCode(e.target.value)}
              maxLength={6}
              required
            />
            <button type="submit">Pair Child Device</button>
          </form>
          <div style={{ marginTop: 12 }}>
            <button className="secondary" type="button" onClick={handleDemoPair}>
              Connect Demo Shared Tablet
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <header className="topbar">
        <div className="row">
          <span className="brand">CalmGuard Kids</span>
          {activeProfile && (
            <span className="pill">
              {activeProfile.display_name} · Ages {activeProfile.age_band} · {activeProfile.access_mode.toUpperCase()} · Policy v{policyVersion}
            </span>
          )}
        </div>
        <div className="row">
          <span className="muted">
            Session: {minutesUsed}/{dailyLimit} min (break every {breakInterval}m)
          </span>
          <button
            className="secondary"
            onClick={() => syncPolicy(deviceId, deviceToken).then(() => setStatusMsg("Signed policy synced."))}
          >
            Refresh Policy
          </button>
          <button
            className="secondary"
            onClick={() => {
              localStorage.removeItem("csdw_device_id");
              localStorage.removeItem("csdw_device_token");
              setDeviceId(null);
              setDeviceToken(null);
            }}
          >
            Unpair
          </button>
        </div>
      </header>

      <main className="container">
        <div className="notice">
          <strong>Protection Active (Visible, Never Secret):</strong> Shorts and autoplay are turned off. No streaks or rewards.
        </div>

        {statusMsg && <div className="notice">{statusMsg}</div>}

        {boundProfiles.length > 1 && (
          <div className="card">
            <div className="row">
              <strong>Shared Device — Switch Profile:</strong>
              {boundProfiles.map((bp) => (
                <button
                  key={bp.profile_id}
                  className={bp.is_active ? "" : "secondary"}
                  onClick={() => handleSwitchProfile(bp)}
                >
                  {bp.display_name} ({bp.age_band})
                </button>
              ))}
            </div>
            {pinPromptProfile && (
              <div className="row" style={{ marginTop: 12 }}>
                <input
                  type="password"
                  placeholder={`Parent Tamper PIN for ${pinPromptProfile.display_name}`}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                />
                <button onClick={() => handleSwitchProfile(pinPromptProfile, pinInput)}>Unlock Profile</button>
              </div>
            )}
          </div>
        )}

        {selectedVideo && evalResult && (
          <div className="card">
            <div className="row" style={{ justifyContent: "space-between", marginBottom: 10 }}>
              <strong>{selectedVideo.title}</strong>
              <span
                className={`pill ${
                  evalResult.decision === "allow"
                    ? ""
                    : evalResult.decision === "block"
                      ? "danger"
                      : "warn"
                }`}
              >
                {evalResult.decision.toUpperCase()} · {evalResult.origin_label}
              </span>
            </div>

            {evalResult.decision === "allow" || evalResult.decision === "warn" ? (
              <>
                {evalResult.decision === "warn" && (
                  <div className="notice">
                    Label: This video is marked <strong>{evalResult.origin_label}</strong>.
                  </div>
                )}
                <iframe
                  className="player-frame"
                  src={`https://www.youtube-nocookie.com/embed/${selectedVideo.youtube_embed_id}?rel=0&modestbranding=1&autoplay=0`}
                  title={selectedVideo.title}
                  sandbox="allow-scripts allow-same-origin allow-presentation"
                  allow="encrypted-media; picture-in-picture"
                  allowFullScreen
                />
              </>
            ) : (
              <div>
                <p>
                  This video is paused by your family safety policy (
                  <code>{evalResult.reason_codes.join(", ")}</code>).
                </p>
                {evalResult.decision === "hold_for_parent" && (
                  <button onClick={() => handleAskParent(selectedVideo)}>
                    Ask Parent for Access
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        <h3>Explore Calm Videos</h3>
        <div className="grid">
          {CURATED_CATALOG.map((item) => (
            <div className="video-card" key={item.id}>
              <div>
                <span className="pill">{item.topic}</span>
                {item.disclosed_ai_origin && (
                  <span className="pill warn" style={{ marginLeft: 6 }}>
                    Disclosed AI
                  </span>
                )}
                {item.surface === "shorts" && (
                  <span className="pill danger" style={{ marginLeft: 6 }}>
                    Shorts Surface
                  </span>
                )}
                <h4 style={{ margin: "10px 0 4px" }}>{item.title}</h4>
                <div className="muted">{item.channel_name}</div>
              </div>
              <button onClick={() => handleSelectVideo(item)}>Open in Calm Player</button>
            </div>
          ))}
        </div>
      </main>
    </>
  );
}
