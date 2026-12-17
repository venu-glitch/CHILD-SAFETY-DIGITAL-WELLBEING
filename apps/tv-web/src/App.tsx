import React, { useEffect, useRef, useState } from "react";

interface BoundProfile {
  profile_id: string;
  display_name: string;
  age_band: string;
  access_mode: string;
  is_active: number;
}

interface TvItem {
  id: string;
  title: string;
  channel: string;
  channel_id: string;
  youtube_embed_id: string;
  pillar: string;
  skill_badge: string;
  duration_minutes: number;
  offline_activity: string;
}

const API_BASE = import.meta.env.VITE_API_BASE ?? "";

const PILLARS = [
  { id: "all", label: "For You" },
  { id: "learning", label: "Learning" },
  { id: "creativity", label: "Creativity" },
  { id: "confidence", label: "Confidence" },
  { id: "movement", label: "Movement" },
  { id: "tech", label: "Tech & Coding" },
] as const;

export default function App() {
  const [deviceId, setDeviceId] = useState<string | null>(() => localStorage.getItem("ksa_tv_device_id"));
  const [deviceToken, setDeviceToken] = useState<string | null>(() => localStorage.getItem("ksa_tv_device_token"));
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<string | null>(null);

  const [paused, setPaused] = useState(false);
  const [activeProfile, setActiveProfile] = useState<{
    id: string;
    display_name: string;
    age_band: string;
    access_mode: string;
  } | null>(null);
  const [boundProfiles, setBoundProfiles] = useState<BoundProfile[]>([]);
  const [dailyLimit, setDailyLimit] = useState(60);

  const [pillar, setPillar] = useState("all");
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<TvItem[]>([]);
  const [breakPrompt, setBreakPrompt] = useState("");
  const [focusedIdx, setFocusedIdx] = useState(0);
  const [playing, setPlaying] = useState<TvItem | null>(null);
  const [blockedItem, setBlockedItem] = useState<{ item: TvItem; decision: string; message: string } | null>(null);

  const [pinTarget, setPinTarget] = useState<BoundProfile | null>(null);
  const [pin, setPin] = useState("");

  const cardRefs = useRef<Array<HTMLButtonElement | null>>([]);

  async function loadFeed(ageBand: string, activePillar: string) {
    const qs = new URLSearchParams({ age_band: ageBand, limit: "8" });
    if (activePillar !== "all") qs.set("pillar", activePillar);
    const res = await fetch(`${API_BASE}/v1/discovery/feed?${qs.toString()}`);
    if (!res.ok) return;
    const data = (await res.json()) as {
      items: Array<{ item: TvItem }>;
      healthy_break_prompt: string;
    };
    setItems(data.items.map((x) => x.item));
    setBreakPrompt(data.healthy_break_prompt);
    setFocusedIdx(0);
  }

  async function sync(devId: string, token: string) {
    const res = await fetch(`${API_BASE}/v1/devices/${devId}/policy`, {
      headers: { "x-device-token": token },
    });
    if (!res.ok) return;
    const data = await res.json();
    setPaused(Boolean(data.device_paused));
    setActiveProfile(data.active_profile);
    setBoundProfiles(data.bound_profiles ?? []);
    setDailyLimit(data.signed_bundle.payload.schedule.daily_limit_minutes);
    loadFeed(data.active_profile.age_band, pillar);
  }

  useEffect(() => {
    if (!deviceId || !deviceToken) return;
    sync(deviceId, deviceToken);
    const id = setInterval(() => sync(deviceId, deviceToken), 6000);
    return () => clearInterval(id);
  }, [deviceId, deviceToken]);

  useEffect(() => {
    if (activeProfile) loadFeed(activeProfile.age_band, pillar);
  }, [pillar]);

  const filteredItems = items.filter((it) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return it.title.toLowerCase().includes(q) || it.channel.toLowerCase().includes(q) || it.pillar.toLowerCase().includes(q);
  });

  // D-pad / Remote-control keyboard navigation (Arrow keys + Enter + Escape)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (document.activeElement?.tagName === "INPUT") return;
      if (e.key === "Escape" && (playing || blockedItem)) {
        setPlaying(null);
        setBlockedItem(null);
        return;
      }
      if (playing || blockedItem || filteredItems.length === 0) return;

      if (e.key === "ArrowRight") {
        e.preventDefault();
        setFocusedIdx((i) => Math.min(filteredItems.length - 1, i + 1));
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setFocusedIdx((i) => Math.max(0, i - 1));
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setFocusedIdx((i) => Math.min(filteredItems.length - 1, i + 3));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setFocusedIdx((i) => Math.max(0, i - 3));
      } else if (e.key === "Enter") {
        const target = filteredItems[focusedIdx];
        if (target) openTvVideo(target);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [filteredItems, focusedIdx, playing, blockedItem, activeProfile, deviceToken]);

  async function openTvVideo(item: TvItem) {
    if (!deviceToken || !activeProfile) return;
    setBlockedItem(null);
    const res = await fetch(`${API_BASE}/v1/decisions/evaluate`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-device-token": deviceToken },
      body: JSON.stringify({
        profile_id: activeProfile.id,
        input: {
          platform: "android_tv",
          surface: "watch",
          channel_id: item.channel_id,
          video_id: item.id,
          topics: [item.pillar],
          is_educational: true,
          now_utc: new Date().toISOString(),
          local_hour: new Date().getHours(),
          minutes_used_today: 0,
        },
      }),
    });
    const data = await res.json();
    if (data.result?.decision === "allow") {
      setPlaying(item);
    } else {
      setPlaying(null);
      setBlockedItem({
        item,
        decision: data.result?.decision ?? "hold_for_parent",
        message: "This video isn't on your approved TV list yet — ask a parent to unlock it!",
      });
    }
  }

  async function askParentTv(item: TvItem) {
    if (!deviceToken || !activeProfile) return;
    const res = await fetch(`${API_BASE}/v1/approval-requests`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-device-token": deviceToken },
      body: JSON.stringify({
        profile_id: activeProfile.id,
        dimension: "channel",
        resource_reference: item.channel_id,
        minimal_context: `${activeProfile.display_name} asked to watch "${item.title}" on Living Room TV`,
      }),
    });
    if (res.ok) {
      setStatus("Asked your parent! They can allow it from their Parent Widget.");
    }
  }

  useEffect(() => {
    cardRefs.current[focusedIdx]?.focus();
  }, [focusedIdx]);

  async function handleDemoTv() {
    const res = await fetch(`${API_BASE}/v1/dev/seed-demo`, { method: "POST" });
    const data = await res.json();
    if (data.demo_device_id && data.demo_device_token) {
      localStorage.setItem("ksa_tv_device_id", data.demo_device_id);
      localStorage.setItem("ksa_tv_device_token", data.demo_device_token);
      setDeviceId(data.demo_device_id);
      setDeviceToken(data.demo_device_token);
    }
  }

  async function handlePair(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch(`${API_BASE}/v1/devices/enrol`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: code.trim(), display_name: "Living Room TV", platform: "android_tv" }),
    });
    const data = await res.json();
    if (!res.ok) return setStatus(data.error ?? "Invalid code");
    localStorage.setItem("ksa_tv_device_id", data.device_id);
    localStorage.setItem("ksa_tv_device_token", data.device_token);
    setDeviceId(data.device_id);
    setDeviceToken(data.device_token);
  }

  async function switchProfile(target: BoundProfile, enteredPin?: string) {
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
    if (!res.ok) return;
    setPinTarget(null);
    setPin("");
    setPlaying(null);
    await sync(deviceId, deviceToken);
  }

  if (!deviceId || !deviceToken) {
    return (
      <div className="tv-shell tv-center">
        <div className="tv-setup">
          <div className="tv-badge">Android TV · Google TV · Smart TV</div>
          <h1>Kids Safe ALGO TV</h1>
          <p>Calm, age-aware living-room discovery. Navigate with TV remote arrows or click.</p>
          <button className="tv-btn primary" onClick={handleDemoTv}>
            Connect Living Room TV Demo
          </button>
          <form className="tv-pair-row" onSubmit={handlePair}>
            <input
              className="tv-input"
              placeholder="6-digit parent code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              maxLength={6}
              required
            />
            <button className="tv-btn" type="submit">Pair TV</button>
          </form>
          {status && <div className="tv-note">{status}</div>}
        </div>
      </div>
    );
  }

  if (paused) {
    return (
      <div className="tv-shell tv-center">
        <div className="tv-setup">
          <div className="tv-badge">Paused by Parent</div>
          <h1>Time for a Screen Break!</h1>
          <p>{breakPrompt || "Stretch, draw, or grab a glass of water. Your parent can resume TV anytime from their widget."}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="tv-shell">
      <header className="tv-header">
        <div>
          <div className="tv-brand">Kids Safe ALGO TV</div>
          <div className="tv-sub">
            {activeProfile ? `${activeProfile.display_name} · Ages ${activeProfile.age_band} · ${dailyLimit} min/day` : "Connecting..."} · Use Arrow Keys + Enter
          </div>
        </div>

        <div className="tv-profiles">
          {boundProfiles.map((bp) => (
            <button
              key={bp.profile_id}
              className={`tv-pill ${bp.profile_id === activeProfile?.id ? "active" : ""}`}
              onClick={() => switchProfile(bp)}
            >
              {bp.display_name} ({bp.age_band})
            </button>
          ))}
        </div>
      </header>

      {pinTarget && (
        <div className="tv-pin-bar">
          <span>Parent PIN required for {pinTarget.display_name} (demo: 1234):</span>
          <input
            className="tv-input"
            style={{ width: 120 }}
            type="password"
            placeholder="PIN"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
          />
          <button className="tv-btn primary" onClick={() => switchProfile(pinTarget, pin)}>Unlock</button>
          <button className="tv-btn" onClick={() => { setPinTarget(null); setPin(""); }}>Cancel</button>
        </div>
      )}

      {blockedItem ? (
        <div className="tv-setup" style={{ margin: "24px auto" }}>
          <div className="tv-badge">Parent Approval Needed</div>
          <h1>{blockedItem.item.title}</h1>
          <p>{blockedItem.message}</p>
          <div className="tv-pair-row">
            {blockedItem.decision === "hold_for_parent" && (
              <button className="tv-btn primary" onClick={() => askParentTv(blockedItem.item)}>
                Ask Parent to Unlock
              </button>
            )}
            <button className="tv-btn" onClick={() => { setBlockedItem(null); setStatus(null); }}>
              ← Back to Shelf (Esc)
            </button>
          </div>
          {status && <div className="tv-activity" style={{ marginTop: 14 }}>{status}</div>}
        </div>
      ) : playing ? (
        <div className="tv-player-stage">
          <div className="tv-player-top">
            <div>
              <h2>{playing.title}</h2>
              <div className="tv-sub">{playing.channel} · {playing.skill_badge} · {playing.duration_minutes} min</div>
            </div>
            <button className="tv-btn" onClick={() => setPlaying(null)}>← Back to Shelf (Esc)</button>
          </div>
          <iframe
            className="tv-frame"
            src={`https://www.youtube-nocookie.com/embed/${playing.youtube_embed_id}?rel=0&modestbranding=1&autoplay=0`}
            title={playing.title}
            sandbox="allow-scripts allow-same-origin allow-presentation"
            allow="encrypted-media; picture-in-picture"
            allowFullScreen
          />
          <div className="tv-activity">
            <strong>After this video:</strong> {playing.offline_activity}
          </div>
        </div>
      ) : (
        <>
          <div className="tv-controls">
            <div className="tv-pillars">
              {PILLARS.map((p) => (
                <button
                  key={p.id}
                  className={`tv-pill ${pillar === p.id ? "active" : ""}`}
                  onClick={() => setPillar(p.id)}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <input
              className="tv-input"
              style={{ maxWidth: 260 }}
              placeholder="Safe search approved videos..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="tv-grid">
            {filteredItems.map((it, idx) => (
              <button
                key={it.id}
                ref={(el) => { cardRefs.current[idx] = el; }}
                className={`tv-card ${idx === focusedIdx ? "focused" : ""}`}
                onFocus={() => setFocusedIdx(idx)}
                onClick={() => openTvVideo(it)}
              >
                <div className="tv-card-tag">{it.skill_badge} · {it.duration_minutes}m</div>
                <div className="tv-card-title">{it.title}</div>
                <div className="tv-card-sub">{it.channel}</div>
              </button>
            ))}
          </div>

          {breakPrompt && <footer className="tv-footer">{breakPrompt}</footer>}
        </>
      )}
    </div>
  );
}
