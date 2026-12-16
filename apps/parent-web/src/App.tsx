import React, { useEffect, useState } from "react";
import { apiRequest } from "./api";

interface Profile {
  id: string;
  display_name: string;
  age_band: "4-7" | "8-12" | "13-16";
  access_mode: "strict" | "guided" | "flexible";
  active_policy_id: string | null;
}

interface PolicyRule {
  id: string;
  dimension: "domain" | "channel" | "topic" | "app" | "surface" | "category";
  value: string;
  action: "hard_block" | "hold_for_parent" | "warn" | "allow";
  author_role: "owner" | "co_parent";
  owner_override: boolean;
  enabled: boolean;
  note?: string;
}

interface PolicyConfig {
  age_band: "4-7" | "8-12" | "13-16";
  access_mode: "strict" | "guided" | "flexible";
  blocked_categories: string[];
  approved_topics: string[];
  rules: PolicyRule[];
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

interface Device {
  id: string;
  display_name: string;
  platform: string;
  capability_state: string;
  capabilities: Record<string, string>;
  last_seen_at: string;
  last_policy_version: number;
  clock_tamper_flagged: boolean;
  status: string;
  bound_profiles: Array<{ profile_id: string; display_name: string; age_band: string; is_active: number }>;
}

interface ApprovalRequest {
  id: string;
  profile_name: string;
  age_band: string;
  dimension: string;
  resource_reference: string;
  minimal_context: string;
  status: string;
  grant_scope: string | null;
  created_at: string;
}

type Tab = "profiles" | "policy" | "devices" | "approvals" | "privacy";

export default function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem("csdw_token"));
  const [familyName, setFamilyName] = useState<string>("");
  const [tab, setTab] = useState<Tab>("profiles");
  const [banner, setBanner] = useState<{ kind: "info" | "error"; text: string } | null>(null);

  // Auth form
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("parent@maplefamily.ca");
  const [password, setPassword] = useState("Password123!");
  const [displayName, setDisplayName] = useState("Maya Chen");
  const [regFamily, setRegFamily] = useState("Maple Family");

  // Domain state
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [selectedProfileId, setSelectedProfileId] = useState<string>("");
  const [policyId, setPolicyId] = useState<string>("");
  const [policyVersion, setPolicyVersion] = useState<number>(1);
  const [policyHash, setPolicyHash] = useState<string>("");
  const [policyConfig, setPolicyConfig] = useState<PolicyConfig | null>(null);
  const [previewResults, setPreviewResults] = useState<
    Array<{ label: string; result: { decision: string; reason_codes: string[]; origin_label: string } }>
  >([]);

  const [devices, setDevices] = useState<Device[]>([]);
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [summary, setSummary] = useState<{
    privacy_note: string;
    pending_approvals: number;
    decision_counts: Array<{ decision: string; origin_label: string; count: number }>;
  } | null>(null);
  const [auditEvents, setAuditEvents] = useState<
    Array<{ id: string; action: string; target_type: string; target_id: string; occurred_at: string }>
  >([]);

  // Forms
  const [newChildName, setNewChildName] = useState("");
  const [newChildBand, setNewChildBand] = useState<"4-7" | "8-12" | "13-16">("4-7");
  const [newRuleDim, setNewRuleDim] = useState<PolicyRule["dimension"]>("channel");
  const [newRuleVal, setNewRuleVal] = useState("");
  const [newRuleAction, setNewRuleAction] = useState<PolicyRule["action"]>("allow");
  const [pairingPin, setPairingPin] = useState("1234");
  const [pairingCode, setPairingCode] = useState<string | null>(null);
  const [pairingProfiles, setPairingProfiles] = useState<string[]>([]);

  async function refreshAll(activeToken: string) {
    try {
      const [me, profRes, devRes, aprRes, sumRes, audRes] = await Promise.all([
        apiRequest<{ family: { name: string } }>("/v1/auth/me", { token: activeToken }),
        apiRequest<{ profiles: Profile[] }>("/v1/profiles", { token: activeToken }),
        apiRequest<{ devices: Device[] }>("/v1/devices", { token: activeToken }),
        apiRequest<{ approval_requests: ApprovalRequest[] }>("/v1/approval-requests", { token: activeToken }),
        apiRequest<{
          privacy_note: string;
          pending_approvals: number;
          decision_counts: Array<{ decision: string; origin_label: string; count: number }>;
        }>("/v1/reports/summary", { token: activeToken }),
        apiRequest<{
          audit_events: Array<{
            id: string;
            action: string;
            target_type: string;
            target_id: string;
            occurred_at: string;
          }>;
        }>("/v1/audit-events", { token: activeToken }),
      ]);
      setFamilyName(me.family.name);
      setProfiles(profRes.profiles);
      setDevices(devRes.devices);
      setApprovals(aprRes.approval_requests);
      setSummary(sumRes);
      setAuditEvents(audRes.audit_events);
      if (profRes.profiles.length > 0 && !selectedProfileId) {
        const firstId = profRes.profiles[0]!.id;
        setSelectedProfileId(firstId);
        setPairingProfiles(profRes.profiles.map((p) => p.id));
      }
    } catch (e) {
      setBanner({ kind: "error", text: (e as Error).message });
    }
  }

  async function loadPolicy(profileId: string, activeToken: string) {
    if (!profileId) return;
    try {
      const res = await apiRequest<{
        policy: { id: string; version: number; compiled_hash: string; config: PolicyConfig };
      }>(`/v1/profiles/${profileId}/policies/current`, { token: activeToken });
      setPolicyId(res.policy.id);
      setPolicyVersion(res.policy.version);
      setPolicyHash(res.policy.compiled_hash);
      setPolicyConfig(res.policy.config);
      setPreviewResults([]);
    } catch (e) {
      setBanner({ kind: "error", text: (e as Error).message });
    }
  }

  useEffect(() => {
    if (token) {
      refreshAll(token);
    }
  }, [token, tab]);

  useEffect(() => {
    if (token && selectedProfileId) {
      loadPolicy(selectedProfileId, token);
    }
  }, [token, selectedProfileId]);

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault();
    setBanner(null);
    try {
      const endpoint = authMode === "login" ? "/v1/auth/login" : "/v1/auth/register";
      const payload =
        authMode === "login"
          ? { email, password }
          : { email, password, display_name: displayName, family_name: regFamily, region: "CA" };
      const res = await apiRequest<{ access_token: string }>(endpoint, { method: "POST", body: payload });
      localStorage.setItem("csdw_token", res.access_token);
      setToken(res.access_token);
    } catch (err) {
      setBanner({ kind: "error", text: (err as Error).message });
    }
  }

  async function handleDemoSeed() {
    setBanner(null);
    try {
      const res = await apiRequest<{ access_token: string; demo_device_token?: string }>(
        "/v1/dev/seed-demo",
        { method: "POST" }
      );
      localStorage.setItem("csdw_token", res.access_token);
      setToken(res.access_token);
      setBanner({
        kind: "info",
        text: "Loaded Maple Family demo (Mia 4-7 Strict, Leo 8-12 Guided, Shared Tablet, pending approval).",
      });
    } catch (err) {
      setBanner({ kind: "error", text: (err as Error).message });
    }
  }

  async function handleCreateProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!token || !newChildName.trim()) return;
    try {
      await apiRequest("/v1/profiles", {
        method: "POST",
        token,
        body: { display_name: newChildName.trim(), age_band: newChildBand },
      });
      setNewChildName("");
      await refreshAll(token);
      setBanner({ kind: "info", text: "Child profile created with signed age-band policy." });
    } catch (err) {
      setBanner({ kind: "error", text: (err as Error).message });
    }
  }

  async function handleDeleteProfile(id: string) {
    if (!token) return;
    try {
      await apiRequest(`/v1/profiles/${id}`, { method: "DELETE", token });
      if (selectedProfileId === id) setSelectedProfileId("");
      await refreshAll(token);
      setBanner({ kind: "info", text: "Profile and associated records cascade-deleted." });
    } catch (err) {
      setBanner({ kind: "error", text: (err as Error).message });
    }
  }

  async function handlePreviewPolicy() {
    if (!token || !policyId) return;
    try {
      const res = await apiRequest<{
        preview_results: Array<{
          label: string;
          result: { decision: string; reason_codes: string[]; origin_label: string };
        }>;
      }>(`/v1/policies/${policyId}/preview`, { method: "POST", token, body: {} });
      setPreviewResults(res.preview_results);
    } catch (err) {
      setBanner({ kind: "error", text: (err as Error).message });
    }
  }

  async function handleSaveAndActivatePolicy() {
    if (!token || !selectedProfileId || !policyConfig) return;
    try {
      const res = await apiRequest<{ version: number; signed_bundle: { compiled_hash: string } }>(
        `/v1/profiles/${selectedProfileId}/policies`,
        { method: "POST", token, body: { config: policyConfig, activate: true } }
      );
      setBanner({
        kind: "info",
        text: `Policy v${res.version} compiled, Ed25519-signed (${res.signed_bundle.compiled_hash.slice(0, 12)}...), and activated.`,
      });
      await loadPolicy(selectedProfileId, token);
      await refreshAll(token);
    } catch (err) {
      setBanner({ kind: "error", text: (err as Error).message });
    }
  }

  async function handleGeneratePairingCode() {
    if (!token || pairingProfiles.length === 0) return;
    try {
      const res = await apiRequest<{ code: string; expires_at: string }>("/v1/devices/pairing-sessions", {
        method: "POST",
        token,
        body: { profile_ids: pairingProfiles, tamper_pin: pairingPin },
      });
      setPairingCode(res.code);
      setBanner({ kind: "info", text: `Pairing code ${res.code} active for 10 minutes.` });
    } catch (err) {
      setBanner({ kind: "error", text: (err as Error).message });
    }
  }

  async function handleRevokeDevice(id: string) {
    if (!token) return;
    try {
      await apiRequest(`/v1/devices/${id}/revoke`, { method: "POST", token });
      await refreshAll(token);
      setBanner({ kind: "info", text: "Device token revoked immediately." });
    } catch (err) {
      setBanner({ kind: "error", text: (err as Error).message });
    }
  }

  async function handleResolveApproval(
    id: string,
    decision: "approved" | "denied",
    scope: "one_time" | "time_limited" | "permanent" = "time_limited"
  ) {
    if (!token) return;
    try {
      await apiRequest(`/v1/approval-requests/${id}/resolve`, {
        method: "POST",
        token,
        body: { decision, scope, duration_hours: 24, educational_exception: true },
      });
      await refreshAll(token);
      if (selectedProfileId) await loadPolicy(selectedProfileId, token);
      setBanner({
        kind: "info",
        text:
          decision === "approved"
            ? `Approved (${scope}) and re-signed child policy bundle.`
            : "Request denied.",
      });
    } catch (err) {
      setBanner({ kind: "error", text: (err as Error).message });
    }
  }

  async function handleExportPrivacy() {
    if (!token) return;
    try {
      const data = await apiRequest<unknown>("/v1/privacy/export", { token });
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "family-privacy-export-pipeda.json";
      a.click();
      URL.revokeObjectURL(url);
      setBanner({ kind: "info", text: "PIPEDA / Quebec Law 25 family data export downloaded." });
    } catch (err) {
      setBanner({ kind: "error", text: (err as Error).message });
    }
  }

  if (!token) {
    return (
      <div className="container" style={{ maxWidth: 460, marginTop: 60 }}>
        <div className="card">
          <div className="brand" style={{ marginBottom: 6 }}>CalmGuard Family Safety</div>
          <p className="muted" style={{ marginTop: 0 }}>
            One age-aware family policy. Zero spying. Transparent protection coverage.
          </p>
          {banner && <div className={`alert ${banner.kind}`}>{banner.text}</div>}
          <form onSubmit={handleAuth} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {authMode === "register" && (
              <>
                <label>
                  Guardian Name
                  <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
                </label>
                <label>
                  Family Name
                  <input value={regFamily} onChange={(e) => setRegFamily(e.target.value)} required />
                </label>
              </>
            )}
            <label>
              Guardian Email
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </label>
            <label>
              Password
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </label>
            <button type="submit">{authMode === "login" ? "Sign In" : "Create Family Account"}</button>
          </form>
          <div className="row" style={{ marginTop: 14, justifyContent: "space-between" }}>
            <button
              className="secondary"
              type="button"
              onClick={() => setAuthMode(authMode === "login" ? "register" : "login")}
            >
              {authMode === "login" ? "Need an account? Register" : "Have an account? Sign in"}
            </button>
            <button className="secondary" type="button" onClick={handleDemoSeed}>
              Load Maple Family Demo
            </button>
          </div>
        </div>
      </div>
    );
  }

  const pendingCount = approvals.filter((a) => a.status === "pending").length;

  return (
    <>
      <header className="topbar">
        <div>
          <span className="brand">CalmGuard Parent Dashboard</span>{" "}
          <span className="muted">— {familyName} (Canada / PIPEDA Baseline)</span>
        </div>
        <button
          className="secondary"
          onClick={() => {
            localStorage.removeItem("csdw_token");
            setToken(null);
          }}
        >
          Sign Out
        </button>
      </header>

      <main className="container">
        {banner && <div className={`alert ${banner.kind}`}>{banner.text}</div>}

        <div className="tabs">
          <button className={`tab ${tab === "profiles" ? "active" : ""}`} onClick={() => setTab("profiles")}>
            Child Profiles ({profiles.length})
          </button>
          <button className={`tab ${tab === "policy" ? "active" : ""}`} onClick={() => setTab("policy")}>
            Policy Builder & Preview
          </button>
          <button className={`tab ${tab === "devices" ? "active" : ""}`} onClick={() => setTab("devices")}>
            Devices & Coverage ({devices.length})
          </button>
          <button className={`tab ${tab === "approvals" ? "active" : ""}`} onClick={() => setTab("approvals")}>
            Approval Inbox ({pendingCount})
          </button>
          <button className={`tab ${tab === "privacy" ? "active" : ""}`} onClick={() => setTab("privacy")}>
            Privacy & Audit
          </button>
        </div>

        {tab === "profiles" && (
          <>
            <div className="grid">
              {profiles.map((p) => (
                <div className="card" key={p.id}>
                  <div className="between">
                    <h3>{p.display_name}</h3>
                    <span className="badge active">Ages {p.age_band}</span>
                  </div>
                  <p className="muted">
                    Access mode: <strong>{p.access_mode.toUpperCase()}</strong> (no DOB collected)
                  </p>
                  <div className="row">
                    <button
                      onClick={() => {
                        setSelectedProfileId(p.id);
                        setTab("policy");
                      }}
                    >
                      Configure Policy
                    </button>
                    <button className="danger" onClick={() => handleDeleteProfile(p.id)}>
                      Cascade Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="card">
              <h3>Add Child Profile</h3>
              <form className="row" onSubmit={handleCreateProfile}>
                <input
                  placeholder="Child display name"
                  value={newChildName}
                  onChange={(e) => setNewChildName(e.target.value)}
                  required
                />
                <select
                  value={newChildBand}
                  onChange={(e) => setNewChildBand(e.target.value as "4-7" | "8-12" | "13-16")}
                >
                  <option value="4-7">4–7 (Early Explorer — Strict default)</option>
                  <option value="8-12">8–12 (Growing Explorer — Guided default)</option>
                  <option value="13-16">13–16 (Teen Explorer — Flexible default)</option>
                </select>
                <button type="submit">Add Profile</button>
              </form>
            </div>
          </>
        )}

        {tab === "policy" && policyConfig && (
          <>
            <div className="card">
              <div className="between">
                <div className="row">
                  <label>
                    Child Profile
                    <select value={selectedProfileId} onChange={(e) => setSelectedProfileId(e.target.value)}>
                      {profiles.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.display_name} (Ages {p.age_band})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Access Mode
                    <select
                      value={policyConfig.access_mode}
                      onChange={(e) =>
                        setPolicyConfig({
                          ...policyConfig,
                          access_mode: e.target.value as "strict" | "guided" | "flexible",
                        })
                      }
                    >
                      <option value="strict">Strict (Allowlist-first)</option>
                      <option value="guided">Guided (Approved topics + review)</option>
                      <option value="flexible">Flexible (Age-filtered + calm rules)</option>
                    </select>
                  </label>
                </div>
                <div className="muted">
                  Active v{policyVersion} · Ed25519 hash: <code>{policyHash.slice(0, 14)}...</code>
                </div>
              </div>
            </div>

            <div className="grid">
              <div className="card">
                <h3>3-Tier AI-Origin Policy (Deterministic)</h3>
                <label>
                  Tier 1 — Disclosed / C2PA AI Content
                  <select
                    value={policyConfig.ai_origin_policy.disclosed_ai_action}
                    onChange={(e) =>
                      setPolicyConfig({
                        ...policyConfig,
                        ai_origin_policy: {
                          ...policyConfig.ai_origin_policy,
                          disclosed_ai_action: e.target.value as "block" | "hold_for_parent" | "warn" | "allow",
                        },
                      })
                    }
                  >
                    <option value="hold_for_parent">Hold for Parent Review</option>
                    <option value="block">Block</option>
                    <option value="warn">Allow with Origin Label</option>
                    <option value="allow">Allow</option>
                  </select>
                </label>
                <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
                  <label className="inline">
                    <input
                      type="checkbox"
                      checked={policyConfig.ai_origin_policy.block_synthetic_spam_reputation}
                      onChange={(e) =>
                        setPolicyConfig({
                          ...policyConfig,
                          ai_origin_policy: {
                            ...policyConfig.ai_origin_policy,
                            block_synthetic_spam_reputation: e.target.checked,
                          },
                        })
                      }
                    />
                    Tier 2 — Block known synthetic-spam channels/domains
                  </label>
                  <label className="inline">
                    <input
                      type="checkbox"
                      checked={policyConfig.ai_origin_policy.allow_approved_educational_exceptions}
                      onChange={(e) =>
                        setPolicyConfig({
                          ...policyConfig,
                          ai_origin_policy: {
                            ...policyConfig.ai_origin_policy,
                            allow_approved_educational_exceptions: e.target.checked,
                          },
                        })
                      }
                    />
                    Permit parent-approved educational exceptions
                  </label>
                </div>
              </div>

              <div className="card">
                <h3>Calm Experience & Schedule</h3>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <label className="inline">
                    <input
                      type="checkbox"
                      checked={policyConfig.calm_mode.hide_shorts}
                      onChange={(e) =>
                        setPolicyConfig({
                          ...policyConfig,
                          calm_mode: { ...policyConfig.calm_mode, hide_shorts: e.target.checked },
                        })
                      }
                    />
                    Hide Shorts / short-form shelves
                  </label>
                  <label className="inline">
                    <input
                      type="checkbox"
                      checked={policyConfig.calm_mode.disable_autoplay}
                      onChange={(e) =>
                        setPolicyConfig({
                          ...policyConfig,
                          calm_mode: { ...policyConfig.calm_mode, disable_autoplay: e.target.checked },
                        })
                      }
                    />
                    Disable autoplay
                  </label>
                  <div className="row">
                    <label>
                      Daily Limit (min)
                      <input
                        type="number"
                        value={policyConfig.schedule.daily_limit_minutes}
                        onChange={(e) =>
                          setPolicyConfig({
                            ...policyConfig,
                            schedule: { ...policyConfig.schedule, daily_limit_minutes: Number(e.target.value) },
                          })
                        }
                        style={{ width: 90 }}
                      />
                    </label>
                    <label>
                      Bedtime Start (hr)
                      <input
                        type="number"
                        min={0}
                        max={23}
                        value={policyConfig.schedule.bedtime_start_hour}
                        onChange={(e) =>
                          setPolicyConfig({
                            ...policyConfig,
                            schedule: { ...policyConfig.schedule, bedtime_start_hour: Number(e.target.value) },
                          })
                        }
                        style={{ width: 80 }}
                      />
                    </label>
                  </div>
                </div>
              </div>
            </div>

            <div className="card">
              <h3>Allowlist & Hard-Block Rules (Strictest Co-Parent Rule Wins)</h3>
              <table className="table">
                <thead>
                  <tr>
                    <th>Dimension</th>
                    <th>Target</th>
                    <th>Action</th>
                    <th>Author</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {policyConfig.rules.map((r) => (
                    <tr key={r.id}>
                      <td>{r.dimension}</td>
                      <td><code>{r.value}</code></td>
                      <td><span className={`badge ${r.action}`}>{r.action}</span></td>
                      <td>{r.author_role}{r.owner_override ? " (override)" : ""}</td>
                      <td>
                        <button
                          className="secondary"
                          onClick={() =>
                            setPolicyConfig({
                              ...policyConfig,
                              rules: policyConfig.rules.filter((x) => x.id !== r.id),
                            })
                          }
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="row" style={{ marginTop: 12 }}>
                <select value={newRuleDim} onChange={(e) => setNewRuleDim(e.target.value as PolicyRule["dimension"])}>
                  <option value="channel">YouTube Channel ID</option>
                  <option value="domain">Web Domain</option>
                  <option value="app">App ID</option>
                  <option value="topic">Topic</option>
                </select>
                <input
                  placeholder="e.g. UC_SCISHOW_KIDS or khanacademy.org"
                  value={newRuleVal}
                  onChange={(e) => setNewRuleVal(e.target.value)}
                />
                <select value={newRuleAction} onChange={(e) => setNewRuleAction(e.target.value as PolicyRule["action"])}>
                  <option value="allow">Allow</option>
                  <option value="hard_block">Hard Block</option>
                  <option value="hold_for_parent">Hold for Parent</option>
                  <option value="warn">Warn</option>
                </select>
                <button
                  className="secondary"
                  type="button"
                  onClick={() => {
                    if (!newRuleVal.trim()) return;
                    setPolicyConfig({
                      ...policyConfig,
                      rules: [
                        ...policyConfig.rules,
                        {
                          id: `rul_${Date.now()}`,
                          dimension: newRuleDim,
                          value: newRuleVal.trim(),
                          action: newRuleAction,
                          author_role: "owner",
                          owner_override: false,
                          enabled: true,
                        },
                      ],
                    });
                    setNewRuleVal("");
                  }}
                >
                  + Add Rule
                </button>
              </div>
              <div className="row" style={{ marginTop: 16 }}>
                <button className="secondary" type="button" onClick={handlePreviewPolicy}>
                  Preview Policy Impact
                </button>
                <button type="button" onClick={handleSaveAndActivatePolicy}>
                  Compile, Sign (Ed25519) & Activate
                </button>
              </div>
            </div>

            {previewResults.length > 0 && (
              <div className="card">
                <h3>Policy Impact Preview</h3>
                <p className="muted">
                  Native iOS/Android YouTube in-app video filtering is explicitly Unsupported — route mobile kids to the Curated Child Player.
                </p>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Scenario</th>
                      <th>Decision</th>
                      <th>Origin Label</th>
                      <th>Reason Codes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewResults.map((pr, i) => (
                      <tr key={i}>
                        <td>{pr.label}</td>
                        <td><span className={`badge ${pr.result.decision}`}>{pr.result.decision}</span></td>
                        <td>{pr.result.origin_label}</td>
                        <td><code>{pr.result.reason_codes.join(", ")}</code></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {tab === "devices" && (
          <>
            <div className="card">
              <h3>Pair a Shared or Personal Child Device</h3>
              <p className="muted">
                Bind one or more child profiles to a shared tablet, Chromebook, or browser extension. Switching to an older age-band profile requires the Tamper PIN.
              </p>
              <div className="row" style={{ marginBottom: 10 }}>
                {profiles.map((p) => (
                  <label className="inline" key={p.id}>
                    <input
                      type="checkbox"
                      checked={pairingProfiles.includes(p.id)}
                      onChange={(e) =>
                        setPairingProfiles(
                          e.target.checked
                            ? [...pairingProfiles, p.id]
                            : pairingProfiles.filter((x) => x !== p.id)
                        )
                      }
                    />
                    {p.display_name} ({p.age_band})
                  </label>
                ))}
              </div>
              <div className="row">
                <label>
                  Guardian Tamper PIN (4–8 digits)
                  <input value={pairingPin} onChange={(e) => setPairingPin(e.target.value)} style={{ width: 140 }} />
                </label>
                <button style={{ marginTop: 18 }} onClick={handleGeneratePairingCode}>
                  Generate 6-Digit Pairing Code
                </button>
              </div>
              {pairingCode && (
                <div style={{ marginTop: 14 }}>
                  <div className="code-box">{pairingCode}</div>
                  <p className="muted">Enter this code in the Curated Child Player or Chrome Extension (valid 10 min).</p>
                </div>
              )}
            </div>

            {devices.map((d) => (
              <div className="card" key={d.id}>
                <div className="between">
                  <div>
                    <h3 style={{ marginBottom: 4 }}>{d.display_name}</h3>
                    <div className="muted">
                      Platform: <strong>{d.platform}</strong> · Policy v{d.last_policy_version} · Last sync:{" "}
                      {new Date(d.last_seen_at).toLocaleTimeString()}
                    </div>
                  </div>
                  <div className="row">
                    <span className={`badge ${d.capability_state}`}>{d.capability_state}</span>
                    {d.clock_tamper_flagged && <span className="badge error">Clock Tamper Alert</span>}
                    {d.status === "active" && (
                      <button className="danger" onClick={() => handleRevokeDevice(d.id)}>
                        Remote Revoke
                      </button>
                    )}
                  </div>
                </div>
                <div style={{ marginTop: 10 }}>
                  <strong style={{ fontSize: 12 }}>Observed Capabilities (Honest Coverage):</strong>
                  <div className="row" style={{ marginTop: 6 }}>
                    {Object.entries(d.capabilities).map(([k, v]) => (
                      <span key={k} className={`badge ${v}`}>
                        {k}: {v}
                      </span>
                    ))}
                  </div>
                </div>
                <div style={{ marginTop: 10 }}>
                  <strong style={{ fontSize: 12 }}>Bound Profiles (Shared Device):</strong>{" "}
                  {d.bound_profiles.map((bp) => (
                    <span key={bp.profile_id} className={`badge ${bp.is_active ? "active" : "unsupported"}`} style={{ marginRight: 6 }}>
                      {bp.display_name} ({bp.age_band}){bp.is_active ? " · Active" : ""}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </>
        )}

        {tab === "approvals" && (
          <div className="card">
            <h3>Child Approval Requests</h3>
            {approvals.length === 0 ? (
              <p className="muted">No approval requests yet.</p>
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>Child</th>
                    <th>Resource</th>
                    <th>Context</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {approvals.map((a) => (
                    <tr key={a.id}>
                      <td>{a.profile_name} ({a.age_band})</td>
                      <td><code>{a.dimension}: {a.resource_reference}</code></td>
                      <td>{a.minimal_context}</td>
                      <td><span className={`badge ${a.status === "approved" ? "active" : a.status === "denied" ? "block" : "hold_for_parent"}`}>{a.status}</span></td>
                      <td>
                        {a.status === "pending" ? (
                          <div className="row">
                            <button onClick={() => handleResolveApproval(a.id, "approved", "time_limited")}>
                              Approve 24h
                            </button>
                            <button className="secondary" onClick={() => handleResolveApproval(a.id, "approved", "permanent")}>
                              Allow Always
                            </button>
                            <button className="danger" onClick={() => handleResolveApproval(a.id, "denied")}>
                              Deny
                            </button>
                          </div>
                        ) : (
                          <span className="muted">{a.grant_scope ?? "Resolved"}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {tab === "privacy" && (
          <>
            <div className="card">
              <div className="between">
                <div>
                  <h3>Privacy Centre (PIPEDA / Quebec Law 25 / OPC 2026)</h3>
                  <p className="muted">{summary?.privacy_note}</p>
                  <p className="muted">
                    Retention: 30d aggregated summaries · 90d resolved approvals · 365d guardian audit logs · 0d raw media/URLs.
                  </p>
                </div>
                <button onClick={handleExportPrivacy}>Download Family Data Export (JSON)</button>
              </div>
              {summary && summary.decision_counts.length > 0 && (
                <table className="table" style={{ marginTop: 12 }}>
                  <thead>
                    <tr>
                      <th>Decision</th>
                      <th>AI Origin Tier</th>
                      <th>Aggregated Count</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.decision_counts.map((c, idx) => (
                      <tr key={idx}>
                        <td><span className={`badge ${c.decision}`}>{c.decision}</span></td>
                        <td>{c.origin_label}</td>
                        <td>{c.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="card">
              <h3>Immutable Guardian Audit Trail</h3>
              <table className="table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Action</th>
                    <th>Target</th>
                  </tr>
                </thead>
                <tbody>
                  {auditEvents.map((ev) => (
                    <tr key={ev.id}>
                      <td>{new Date(ev.occurred_at).toLocaleString()}</td>
                      <td><code>{ev.action}</code></td>
                      <td>{ev.target_type} / {ev.target_id}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </main>
    </>
  );
}
