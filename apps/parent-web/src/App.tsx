import React, { useEffect, useState } from "react";
import { apiRequest } from "./api";

type AgeBand = "0-4" | "5-8" | "9-12" | "13-15" | "16-17" | "4-7" | "8-12" | "13-16";

interface Profile {
  id: string;
  display_name: string;
  age_band: AgeBand;
  access_mode: "strict" | "guided" | "flexible";
}

interface PolicyConfig {
  age_band: AgeBand;
  access_mode: "strict" | "guided" | "flexible";
  blocked_categories: string[];
  approved_topics: string[];
  rules: unknown[];
  schedule: {
    timezone: string;
    bedtime_start_hour: number;
    bedtime_end_hour: number;
    daily_limit_minutes: number;
    break_interval_minutes: number;
  };
  calm_mode: {
    disable_autoplay: boolean;
    hide_shorts: boolean;
    disable_infinite_scroll: boolean;
    suppress_non_essential_notifications: boolean;
  };
  ai_origin_policy: {
    disclosed_ai_action: "block" | "hold_for_parent" | "warn" | "allow";
    allow_approved_educational_exceptions: boolean;
    block_synthetic_spam_reputation: boolean;
    show_origin_labels: boolean;
  };
  approval_grants: unknown[];
  reputation_entries: unknown[];
}

interface ApprovalRequest {
  id: string;
  profile_name: string;
  resource_reference: string;
  minimal_context: string;
  status: string;
}

interface Device {
  id: string;
  display_name: string;
  capability_state: string;
  status: string;
}

interface ClassifyResult {
  severity: "safe" | "caution" | "age_restricted" | "block";
  recommended_min_age: number;
  educational_score: number;
  context_note: string;
}

const LEARNING_PILLARS = [
  { id: "learning", label: "Learning" },
  { id: "creativity", label: "Creativity" },
  { id: "confidence", label: "Confidence" },
  { id: "movement", label: "Movement" },
  { id: "tech", label: "Tech & Coding" },
] as const;

const MODE_HINTS: Record<"strict" | "guided" | "flexible", string> = {
  strict: "Only parent-approved channels. Everything else asks you first.",
  guided: "Safe topics & positive discovery allowed; unverified videos ask you.",
  flexible: "Broader teen access with contextual safety filters and calm limits.",
};

export default function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem("csdw_token"));
  const [familyName, setFamilyName] = useState("My Family");
  const [toast, setToast] = useState<{ text: string; err?: boolean } | null>(null);

  const [email, setEmail] = useState("parent@maplefamily.ca");
  const [password, setPassword] = useState("Password123!");

  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [policy, setPolicy] = useState<PolicyConfig | null>(null);
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [saving, setSaving] = useState(false);

  const [showMore, setShowMore] = useState(false);
  const [newKidName, setNewKidName] = useState("");
  const [newKidBand, setNewKidBand] = useState<AgeBand>("5-8");
  const [pairCode, setPairCode] = useState<string | null>(null);

  const [checkTitle, setCheckTitle] = useState("");
  const [checkResult, setCheckResult] = useState<ClassifyResult | null>(null);

  function notify(text: string, err = false) {
    setToast({ text, err });
    setTimeout(() => setToast((curr) => (curr?.text === text ? null : curr)), 3500);
  }

  async function refresh(activeToken: string) {
    try {
      const [me, profRes, aprRes, devRes] = await Promise.all([
        apiRequest<{ family: { name: string } }>("/v1/auth/me", { token: activeToken }),
        apiRequest<{ profiles: Profile[] }>("/v1/profiles", { token: activeToken }),
        apiRequest<{ approval_requests: ApprovalRequest[] }>("/v1/approval-requests", { token: activeToken }),
        apiRequest<{ devices: Device[] }>("/v1/devices", { token: activeToken }),
      ]);
      setFamilyName(me.family.name);
      setProfiles(profRes.profiles);
      setApprovals(aprRes.approval_requests);
      setDevices(devRes.devices);
      if (profRes.profiles.length > 0 && !selectedId) {
        setSelectedId(profRes.profiles[0]!.id);
      }
    } catch (e) {
      notify((e as Error).message, true);
    }
  }

  async function loadPolicy(profileId: string, activeToken: string) {
    if (!profileId) return;
    try {
      const res = await apiRequest<{ policy: { config: PolicyConfig } }>(
        `/v1/profiles/${profileId}/policies/current`,
        { token: activeToken }
      );
      setPolicy(res.policy.config);
    } catch (e) {
      notify((e as Error).message, true);
    }
  }

  useEffect(() => {
    if (token) refresh(token);
  }, [token]);

  useEffect(() => {
    if (token && selectedId) loadPolicy(selectedId, token);
  }, [token, selectedId]);

  useEffect(() => {
    if (!token) return;
    const id = setInterval(() => refresh(token), 8000);
    return () => clearInterval(id);
  }, [token, selectedId]);

  async function updatePolicy(next: PolicyConfig, label: string) {
    if (!token || !selectedId) return;
    setPolicy(next);
    setSaving(true);
    try {
      await apiRequest(`/v1/profiles/${selectedId}/policies`, {
        method: "POST",
        token,
        body: { config: next, activate: true },
      });
      notify(label);
      await refresh(token);
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setSaving(false);
    }
  }

  async function handleDemo() {
    try {
      const res = await apiRequest<{ access_token: string }>("/v1/dev/seed-demo", { method: "POST" });
      localStorage.setItem("csdw_token", res.access_token);
      setToken(res.access_token);
      notify("Maple Family loaded");
    } catch (e) {
      notify((e as Error).message, true);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiRequest<{ access_token: string }>("/v1/auth/login", {
        method: "POST",
        body: { email, password },
      });
      localStorage.setItem("csdw_token", res.access_token);
      setToken(res.access_token);
    } catch (err) {
      notify((err as Error).message, true);
    }
  }

  async function handleResolve(id: string, decision: "approved" | "denied") {
    if (!token) return;
    try {
      await apiRequest(`/v1/approval-requests/${id}/resolve`, {
        method: "POST",
        token,
        body: { decision, scope: "time_limited", duration_hours: 24, educational_exception: true },
      });
      notify(decision === "approved" ? "Allowed for 24 hours" : "Request declined");
      await refresh(token);
    } catch (e) {
      notify((e as Error).message, true);
    }
  }

  async function handleAddChild(e: React.FormEvent) {
    e.preventDefault();
    if (!token || !newKidName.trim()) return;
    try {
      const res = await apiRequest<{ profile: Profile }>("/v1/profiles", {
        method: "POST",
        token,
        body: { display_name: newKidName.trim(), age_band: newKidBand },
      });
      setNewKidName("");
      await refresh(token);
      setSelectedId(res.profile.id);
      notify(`Added ${res.profile.display_name} (Ages ${newKidBand})`);
    } catch (e) {
      notify((e as Error).message, true);
    }
  }

  async function handlePairCode() {
    if (!token || profiles.length === 0) return;
    try {
      const res = await apiRequest<{ code: string }>("/v1/devices/pairing-sessions", {
        method: "POST",
        token,
        body: { profile_ids: profiles.map((p) => p.id), tamper_pin: "1234" },
      });
      setPairCode(res.code);
      notify("Pairing code ready (PIN: 1234)");
    } catch (e) {
      notify((e as Error).message, true);
    }
  }

  async function handleClassifyTest(e: React.FormEvent) {
    e.preventDefault();
    if (!checkTitle.trim()) return;
    try {
      const res = await apiRequest<ClassifyResult>("/v1/classify", {
        method: "POST",
        body: {
          title: checkTitle.trim(),
          age_band: activeKid?.age_band ?? "5-8",
        },
      });
      setCheckResult(res);
    } catch (err) {
      notify((err as Error).message, true);
    }
  }

  async function handlePauseDevice(dev: Device) {
    if (!token) return;
    const nextPaused = dev.capability_state !== "paused";
    try {
      await apiRequest(`/v1/devices/${dev.id}/pause`, {
        method: "POST",
        token,
        body: { paused: nextPaused },
      });
      notify(nextPaused ? `${dev.display_name} paused` : `${dev.display_name} resumed`);
      await refresh(token);
    } catch (e) {
      notify((e as Error).message, true);
    }
  }

  async function handleFeedback(expected: "safe" | "block") {
    if (!token || !checkResult || !checkTitle.trim()) return;
    try {
      await apiRequest("/v1/classify/feedback", {
        method: "POST",
        token,
        body: {
          title: checkTitle.trim(),
          age_band: activeKid?.age_band ?? "5-8",
          reported_severity: checkResult.severity,
          parent_expected_severity: expected,
        },
      });
      notify("Feedback saved — thank you!");
    } catch (e) {
      notify((e as Error).message, true);
    }
  }

  async function handleExport() {
    if (!token) return;
    const data = await apiRequest<unknown>("/v1/privacy/export", { token });
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "kids-safe-algo-family-data.json";
    a.click();
    URL.revokeObjectURL(url);
    notify("Privacy export downloaded");
  }

  if (!token) {
    return (
      <div className="widget">
        <div className="w-header">
          <div className="brand-row">
            <div className="logo-dot">K</div>
            <div>
              <div className="brand-title">Kids Safe ALGO</div>
              <div className="brand-sub">A safer feed. A smarter childhood.</div>
            </div>
          </div>
        </div>
        {toast && <div className={`toast ${toast.err ? "err" : ""}`}>{toast.text}</div>}
        <button className="btn" style={{ width: "100%", marginBottom: 14, padding: 12 }} onClick={handleDemo}>
          Try Instant Family Demo
        </button>
        <form onSubmit={handleLogin} style={{ display: "flex", flexDirection: "column", gap: 9 }}>
          <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Parent email" required />
          <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" required />
          <button className="btn ghost" type="submit">Sign In</button>
        </form>
      </div>
    );
  }

  const activeKid = profiles.find((p) => p.id === selectedId);
  const pending = approvals.filter((a) => a.status === "pending");
  const activeDevices = devices.filter((d) => d.status === "active");
  const aiFiltered =
    policy ? policy.ai_origin_policy.block_synthetic_spam_reputation || policy.ai_origin_policy.disclosed_ai_action !== "allow" : true;

  function togglePillar(pillarId: string) {
    if (!policy) return;
    const exists = policy.approved_topics.includes(pillarId);
    const nextTopics = exists
      ? policy.approved_topics.filter((t) => t !== pillarId)
      : [...policy.approved_topics, pillarId];
    updatePolicy(
      { ...policy, approved_topics: nextTopics.length > 0 ? nextTopics : ["learning"] },
      exists ? `Removed ${pillarId} goal` : `Added ${pillarId} goal`
    );
  }

  return (
    <div className="widget">
      <div className="w-header">
        <div className="brand-row">
          <div className="logo-dot">K</div>
          <div>
            <div className="brand-title">Kids Safe ALGO</div>
            <div className="brand-sub">{familyName} · {activeDevices.length} device{activeDevices.length === 1 ? "" : "s"}</div>
          </div>
        </div>
        <div className="status-pill">
          <span className="status-dot" />
          {saving ? "Saving..." : "Protected"}
        </div>
      </div>

      {toast && <div className={`toast ${toast.err ? "err" : ""}`}>{toast.text}</div>}

      {pending.map((req) => (
        <div className="request-card" key={req.id}>
          <div className="request-title">{req.profile_name} is asking for access</div>
          <div className="request-sub">{req.minimal_context}</div>
          <div className="btn-row">
            <button className="btn small" onClick={() => handleResolve(req.id, "approved")}>Allow 24h</button>
            <button className="btn ghost small" onClick={() => handleResolve(req.id, "denied")}>Not Now</button>
          </div>
        </div>
      ))}

      <div className="kids-strip">
        {profiles.map((p) => (
          <button
            key={p.id}
            className={`kid-chip ${p.id === selectedId ? "active" : ""}`}
            onClick={() => setSelectedId(p.id)}
          >
            {p.display_name} <span>{p.age_band}</span>
          </button>
        ))}
      </div>

      {policy && activeKid && (
        <>
          <div className="section-label">Safety Level for {activeKid.display_name}</div>
          <div className="segmented">
            {(["strict", "guided", "flexible"] as const).map((mode) => (
              <button
                key={mode}
                className={`seg-btn ${policy.access_mode === mode ? "active" : ""}`}
                onClick={() =>
                  updatePolicy({ ...policy, access_mode: mode }, `${activeKid.display_name} set to ${mode}`)
                }
              >
                {mode.charAt(0).toUpperCase() + mode.slice(1)}
              </button>
            ))}
          </div>
          <div className="mode-hint">{MODE_HINTS[policy.access_mode]}</div>

          <div className="section-label">Positive Learning Goals</div>
          <div className="kids-strip" style={{ flexWrap: "wrap" }}>
            {LEARNING_PILLARS.map((pillar) => {
              const on = policy.approved_topics.includes(pillar.id);
              return (
                <button
                  key={pillar.id}
                  className={`kid-chip ${on ? "active" : ""}`}
                  style={{ fontSize: 12, padding: "5px 10px" }}
                  onClick={() => togglePillar(pillar.id)}
                >
                  {on ? "✓ " : "+ "}{pillar.label}
                </button>
              );
            })}
          </div>

          <div className="section-label">Calm Controls</div>
          <div className="toggle-list">
            <div className="toggle-row">
              <div>
                <div className="toggle-title">Hide Shorts</div>
                <div className="toggle-desc">Blocks endless short-form feeds</div>
              </div>
              <button
                aria-label="Hide Shorts"
                className={`switch ${policy.calm_mode.hide_shorts ? "on" : ""}`}
                onClick={() =>
                  updatePolicy(
                    { ...policy, calm_mode: { ...policy.calm_mode, hide_shorts: !policy.calm_mode.hide_shorts } },
                    policy.calm_mode.hide_shorts ? "Shorts allowed" : "Shorts hidden"
                  )
                }
              />
            </div>

            <div className="toggle-row">
              <div>
                <div className="toggle-title">No Autoplay</div>
                <div className="toggle-desc">Stops automatically after each video</div>
              </div>
              <button
                aria-label="No Autoplay"
                className={`switch ${policy.calm_mode.disable_autoplay ? "on" : ""}`}
                onClick={() =>
                  updatePolicy(
                    { ...policy, calm_mode: { ...policy.calm_mode, disable_autoplay: !policy.calm_mode.disable_autoplay } },
                    policy.calm_mode.disable_autoplay ? "Autoplay on" : "Autoplay off"
                  )
                }
              />
            </div>

            <div className="toggle-row">
              <div>
                <div className="toggle-title">Filter AI Slop</div>
                <div className="toggle-desc">Blocks synthetic spam & holds AI videos</div>
              </div>
              <button
                aria-label="Filter AI Slop"
                className={`switch ${aiFiltered ? "on" : ""}`}
                onClick={() => {
                  const nextOn = !aiFiltered;
                  updatePolicy(
                    {
                      ...policy,
                      ai_origin_policy: {
                        ...policy.ai_origin_policy,
                        block_synthetic_spam_reputation: nextOn,
                        disclosed_ai_action: nextOn ? "hold_for_parent" : "allow",
                      },
                    },
                    nextOn ? "AI slop filter enabled" : "AI slop filter paused"
                  );
                }}
              />
            </div>
          </div>

          <div className="section-label">Screen Time</div>
          <div className="time-grid">
            <div className="time-box">
              <label>Daily Limit</label>
              <select
                value={policy.schedule.daily_limit_minutes}
                onChange={(e) =>
                  updatePolicy(
                    { ...policy, schedule: { ...policy.schedule, daily_limit_minutes: Number(e.target.value) } },
                    `Daily limit: ${e.target.value} min`
                  )
                }
              >
                <option value={30}>30 min / day</option>
                <option value={45}>45 min / day</option>
                <option value={60}>1 hr / day</option>
                <option value={90}>1.5 hr / day</option>
                <option value={120}>2 hr / day</option>
              </select>
            </div>
            <div className="time-box">
              <label>Bedtime</label>
              <select
                value={policy.schedule.bedtime_start_hour}
                onChange={(e) =>
                  updatePolicy(
                    { ...policy, schedule: { ...policy.schedule, bedtime_start_hour: Number(e.target.value) } },
                    `Bedtime updated`
                  )
                }
              >
                <option value={19}>7:00 PM</option>
                <option value={20}>8:00 PM</option>
                <option value={21}>9:00 PM</option>
                <option value={22}>10:00 PM</option>
              </select>
            </div>
          </div>
        </>
      )}

      <button className="drawer-toggle" onClick={() => setShowMore(!showMore)}>
        {showMore ? "Hide Devices, Safety Check & Privacy" : "Devices, Safety Check, Add Child & Privacy"}
      </button>

      {showMore && (
        <div className="drawer">
          <form className="mini-card" onSubmit={handleClassifyTest} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div className="toggle-title">Contextual Video Safety Check</div>
            <div className="toggle-desc">Test how age-aware rules evaluate any title (e.g. history vs. zombie horror)</div>
            <div className="btn-row">
              <input
                className="input"
                placeholder="e.g. Medieval Castles History"
                value={checkTitle}
                onChange={(e) => setCheckTitle(e.target.value)}
              />
              <button className="btn small" type="submit" style={{ flex: "none" }}>Check</button>
            </div>
            {checkResult && (
              <div className="toggle-desc" style={{ background: "#f2f8f5", padding: 8, borderRadius: 8 }}>
                <strong>{checkResult.severity.toUpperCase()}</strong> · Min age {checkResult.recommended_min_age}+ · Edu {checkResult.educational_score}/100
                <div>{checkResult.context_note}</div>
                <div className="btn-row" style={{ marginTop: 6 }}>
                  <button type="button" className="btn ghost small" onClick={() => handleFeedback("safe")}>Actually Safe</button>
                  <button type="button" className="btn ghost small" onClick={() => handleFeedback("block")}>Should Block</button>
                </div>
              </div>
            )}
          </form>

          {activeDevices.length > 0 && (
            <div className="mini-card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div className="toggle-title">Remote Device Pause</div>
              {activeDevices.map((d) => (
                <div key={d.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{d.display_name}</div>
                    <div className="toggle-desc">{d.capability_state === "paused" ? "Paused remotely" : "Active"}</div>
                  </div>
                  <button
                    type="button"
                    className={`btn small ${d.capability_state === "paused" ? "" : "ghost"}`}
                    style={{ flex: "none" }}
                    onClick={() => handlePauseDevice(d)}
                  >
                    {d.capability_state === "paused" ? "Resume" : "Pause"}
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="mini-card">
            <div className="toggle-title" style={{ marginBottom: 6 }}>Pair a Kids Device</div>
            <div className="toggle-desc" style={{ marginBottom: 8 }}>
              Native mobile YouTube filtering is unsupported by iOS/Android — kids watch safely in Kids Safe ALGO Player.
            </div>
            <button className="btn small" style={{ width: "100%" }} onClick={handlePairCode}>
              Get 6-Digit Pairing Code
            </button>
            {pairCode && <div className="code-pill">{pairCode}</div>}
          </div>

          <form className="mini-card" onSubmit={handleAddChild} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div className="toggle-title">Add Child (5 Age Groups)</div>
            <input className="input" placeholder="Child's name" value={newKidName} onChange={(e) => setNewKidName(e.target.value)} required />
            <div className="btn-row">
              <select className="input" value={newKidBand} onChange={(e) => setNewKidBand(e.target.value as AgeBand)}>
                <option value="0-4">Ages 0–4</option>
                <option value="5-8">Ages 5–8</option>
                <option value="9-12">Ages 9–12</option>
                <option value="13-15">Ages 13–15</option>
                <option value="16-17">Ages 16–17</option>
              </select>
              <button className="btn small" type="submit">Add</button>
            </div>
          </form>

          <div className="mini-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <div className="toggle-title">Privacy-First (COPPA / PIPEDA)</div>
              <div className="toggle-desc">Zero raw browsing history stored</div>
            </div>
            <button className="btn ghost small" style={{ flex: "none" }} onClick={handleExport}>
              Export Data
            </button>
          </div>
        </div>
      )}

      <div className="footer-row">
        <span>No spying · Signed policy · Positive Discovery</span>
        <button
          className="link-btn"
          onClick={() => {
            localStorage.removeItem("csdw_token");
            setToken(null);
          }}
        >
          Sign out
        </button>
      </div>
    </div>
  );
}
