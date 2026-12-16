"use client";

import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Unlock,
  UserCheck,
  Users,
} from "lucide-react";
import { toggleGuildLockdown, ApiClientError } from "@/lib/api";
import type {
  AntiNukePunishment,
  AntiNukeSettings,
  AntiRaidAction,
  AntiRaidSettings,
  ChannelNode,
  RoleNode,
} from "@/types/visionbot";

export type AntiRaidSection = "hub" | "panic" | "join_gate" | "antinuke" | "whitelist";

interface AntiRaidDefenseViewProps {
  guildId: string;
  backendToken: string;
  channels: ChannelNode[];
  roles: RoleNode[];
  antiRaid: AntiRaidSettings;
  antiNuke: AntiNukeSettings;
  onChangeAntiRaid: (next: AntiRaidSettings) => void;
  onChangeAntiNuke: (next: AntiNukeSettings) => void;
  onBackToDefenseHub: () => void;
  onTokenRefreshed: (token: string) => void;
  onFeedback: (msg: { kind: "info" | "error"; text: string }) => void;
}

export function AntiRaidDefenseView({
  guildId,
  backendToken,
  channels,
  roles,
  antiRaid,
  antiNuke,
  onChangeAntiRaid,
  onChangeAntiNuke,
  onBackToDefenseHub,
  onTokenRefreshed,
  onFeedback,
}: AntiRaidDefenseViewProps) {
  const [section, setSection] = useState<AntiRaidSection>("hub");
  const [togglingLockdown, setTogglingLockdown] = useState(false);
  const [trustedUserInput, setTrustedUserInput] = useState(antiNuke.trusted_user_ids.join(", "));
  const [trustedBotInput, setTrustedBotInput] = useState(antiNuke.trusted_bot_ids.join(", "));

  const textChannels = channels.filter(
    (c) => c.id !== null && !c.delete && (c.type === "text" || c.type === "announcement"),
  );
  const selectableRoles = roles.filter((r) => r.id !== null && !r.is_default && !r.delete);

  const handleToggleLockdown = async (enable: boolean) => {
    setTogglingLockdown(true);
    try {
      const res = await toggleGuildLockdown(
        guildId,
        enable,
        backendToken,
        antiRaid.lockdown_slowmode_seconds,
        onTokenRefreshed,
      );
      onChangeAntiRaid({ ...antiRaid, panic_active: res.panic_active });
      onFeedback({ kind: "info", text: res.message });
    } catch (err) {
      onFeedback({
        kind: "error",
        text: err instanceof ApiClientError ? err.message : "Failed to toggle lockdown.",
      });
    } finally {
      setTogglingLockdown(false);
    }
  };

  const toggleRoleInList = (list: string[], roleId: string): string[] => {
    const set = new Set(list);
    if (set.has(roleId)) set.delete(roleId);
    else set.add(roleId);
    return Array.from(set);
  };

  const parseSnowflakes = (raw: string): string[] =>
    raw
      .split(/[\s,]+/)
      .map((item) => item.trim())
      .filter((item) => /^\d{15,22}$/.test(item));

  if (section === "hub") {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-surface-900 p-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBackToDefenseHub}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-surface-950 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-surface-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Defense Hub
            </button>
            <div>
              <h3 className="text-base font-bold text-white">
                Anti-Raid &amp; Anti-Nuke Suite (Wick-Style)
              </h3>
              <p className="text-xs text-slate-400">
                Choose a specialized defense segment: emergency lockdown, join gate, anti-nuke
                limits, or whitelist &amp; quarantine.
              </p>
            </div>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <button
            type="button"
            onClick={() => setSection("panic")}
            className="group flex flex-col justify-between rounded-2xl border border-rose-500/30 bg-surface-900/90 p-5 text-left transition hover:-translate-y-0.5 hover:border-rose-400/60"
          >
            <div>
              <div className="flex items-center justify-between">
                <div className="rounded-xl bg-rose-500/15 p-2.5 text-rose-300">
                  {antiRaid.panic_active ? <Lock className="h-5 w-5" /> : <Siren className="h-5 w-5" />}
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 group-hover:text-white">
                  Open Panic &amp; Lockdown
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>
              <h4 className="mt-4 text-base font-bold text-white">Panic &amp; Lockdown</h4>
              <p className="mt-1 text-xs text-slate-400">
                One-click reversible channel slowmode lockdown saving original channel state.
              </p>
            </div>
            <span
              className={`mt-4 inline-flex w-fit rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase ${
                antiRaid.panic_active
                  ? "bg-rose-500/20 text-rose-200"
                  : "bg-slate-800 text-slate-300"
              }`}
            >
              Status: {antiRaid.panic_active ? "LOCKDOWN ACTIVE" : "Standby"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSection("join_gate")}
            className="group flex flex-col justify-between rounded-2xl border border-amber-500/30 bg-surface-900/90 p-5 text-left transition hover:-translate-y-0.5 hover:border-amber-400/60"
          >
            <div>
              <div className="flex items-center justify-between">
                <div className="rounded-xl bg-amber-500/15 p-2.5 text-amber-300">
                  <Users className="h-5 w-5" />
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 group-hover:text-white">
                  Open Join Gate
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>
              <h4 className="mt-4 text-base font-bold text-white">Join Gate &amp; Verification</h4>
              <p className="mt-1 text-xs text-slate-400">
                Burst protection, minimum account age, no-avatar filter, username clones, and
                quarantine.
              </p>
            </div>
            <span className="mt-4 inline-flex w-fit rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
              {antiRaid.enabled ? `Active (${antiRaid.action})` : "Disabled"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSection("antinuke")}
            className="group flex flex-col justify-between rounded-2xl border border-fuchsia-500/30 bg-surface-900/90 p-5 text-left transition hover:-translate-y-0.5 hover:border-fuchsia-400/60"
          >
            <div>
              <div className="flex items-center justify-between">
                <div className="rounded-xl bg-fuchsia-500/15 p-2.5 text-fuchsia-300">
                  <ShieldAlert className="h-5 w-5" />
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 group-hover:text-white">
                  Open Anti-Nuke Limits
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>
              <h4 className="mt-4 text-base font-bold text-white">Anti-Nuke Limits</h4>
              <p className="mt-1 text-xs text-slate-400">
                Guard channel/role deletions, mass bans/kicks, webhooks, rogue bots, and admin
                grants.
              </p>
            </div>
            <span className="mt-4 inline-flex w-fit rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
              {antiNuke.enabled ? `Active (${antiNuke.punishment})` : "Disabled"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSection("whitelist")}
            className="group flex flex-col justify-between rounded-2xl border border-emerald-500/30 bg-surface-900/90 p-5 text-left transition hover:-translate-y-0.5 hover:border-emerald-400/60"
          >
            <div>
              <div className="flex items-center justify-between">
                <div className="rounded-xl bg-emerald-500/15 p-2.5 text-emerald-300">
                  <UserCheck className="h-5 w-5" />
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 group-hover:text-white">
                  Open Whitelist &amp; Quarantine
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>
              <h4 className="mt-4 text-base font-bold text-white">Whitelist &amp; Quarantine</h4>
              <p className="mt-1 text-xs text-slate-400">
                Configure Wick trusted admins, trusted bots, trusted roles, and quarantine role.
              </p>
            </div>
            <span className="mt-4 inline-flex w-fit rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
              {antiNuke.trusted_user_ids.length + antiNuke.trusted_bot_ids.length} trusted IDs
            </span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-surface-900 p-4">
        <button
          type="button"
          onClick={() => setSection("hub")}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-surface-950 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-surface-800"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Anti-Raid Menu
        </button>
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          {section === "panic"
            ? "Panic & Lockdown"
            : section === "join_gate"
              ? "Join Gate & Verification"
              : section === "antinuke"
                ? "Anti-Nuke Limits"
                : "Whitelist & Quarantine"}
        </span>
      </div>

      {section === "panic" && (
        <section className="rounded-xl border border-slate-800 bg-surface-900 p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
            <div>
              <h4 className="text-sm font-bold text-white">Reversible Panic Lockdown</h4>
              <p className="text-xs text-slate-400">
                Instantly applies lockdown slowmode across public text channels and saves original
                per-channel values so lifting lockdown restores them cleanly.
              </p>
            </div>

            <div className="flex gap-2">
              {antiRaid.panic_active ? (
                <button
                  type="button"
                  disabled={togglingLockdown}
                  onClick={() => void handleToggleLockdown(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  <Unlock className="h-3.5 w-3.5" />
                  Lift Lockdown &amp; Restore
                </button>
              ) : (
                <button
                  type="button"
                  disabled={togglingLockdown}
                  onClick={() => void handleToggleLockdown(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                >
                  <Lock className="h-3.5 w-3.5" />
                  Activate Panic Lockdown
                </button>
              )}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-400">
                Lockdown Slowmode (seconds)
              </label>
              <input
                type="number"
                min={5}
                max={21600}
                value={antiRaid.lockdown_slowmode_seconds}
                onChange={(e) =>
                  onChangeAntiRaid({
                    ...antiRaid,
                    lockdown_slowmode_seconds: Math.max(5, Number(e.target.value) || 15),
                  })
                }
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">
                Auto-Unlock Timer (minutes, 0 = manual)
              </label>
              <input
                type="number"
                min={0}
                max={1440}
                value={antiRaid.panic_auto_unlock_minutes}
                onChange={(e) =>
                  onChangeAntiRaid({
                    ...antiRaid,
                    panic_auto_unlock_minutes: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
              />
            </div>
          </div>
        </section>
      )}

      {section === "join_gate" && (
        <section className="rounded-xl border border-slate-800 bg-surface-900 p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div>
              <h4 className="text-sm font-bold text-white">Join Gate &amp; Raid Shield</h4>
              <p className="text-xs text-slate-400">
                Multi-signal detection for raid bursts, young accounts, missing avatars, and clone
                usernames.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-surface-950 px-3 py-1.5 text-xs font-semibold text-white">
              <input
                type="checkbox"
                checked={antiRaid.enabled}
                onChange={(e) => onChangeAntiRaid({ ...antiRaid, enabled: e.target.checked })}
              />
              Enable Join Shield
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs text-slate-400">Alert Channel</label>
              <select
                value={antiRaid.log_channel_id ?? ""}
                onChange={(e) =>
                  onChangeAntiRaid({ ...antiRaid, log_channel_id: e.target.value || null })
                }
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
              >
                <option value="">None (Audit Log only)</option>
                {textChannels.map((ch) => (
                  <option key={ch.id} value={ch.id ?? ""}>
                    #{ch.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Response Action</label>
              <select
                value={antiRaid.action}
                onChange={(e) =>
                  onChangeAntiRaid({ ...antiRaid, action: e.target.value as AntiRaidAction })
                }
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
              >
                <option value="alert">Alert Only</option>
                <option value="quarantine">Assign Quarantine Role</option>
                <option value="kick">Auto-Kick</option>
                <option value="ban">Auto-Ban</option>
                <option value="lockdown">Slowmode Lockdown</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Verified Role</label>
              <select
                value={antiRaid.verified_role_id ?? ""}
                onChange={(e) =>
                  onChangeAntiRaid({ ...antiRaid, verified_role_id: e.target.value || null })
                }
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
              >
                <option value="">Not set</option>
                {selectableRoles.map((r) => (
                  <option key={r.id} value={r.id ?? ""}>
                    @{r.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Join Burst Threshold</label>
              <input
                type="number"
                min={2}
                max={100}
                value={antiRaid.join_threshold}
                onChange={(e) =>
                  onChangeAntiRaid({
                    ...antiRaid,
                    join_threshold: Math.max(2, Number(e.target.value) || 6),
                  })
                }
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Window (seconds)</label>
              <input
                type="number"
                min={2}
                max={300}
                value={antiRaid.join_window_seconds}
                onChange={(e) =>
                  onChangeAntiRaid({
                    ...antiRaid,
                    join_window_seconds: Math.max(2, Number(e.target.value) || 10),
                  })
                }
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">
                Min Account Age (hours, 0 = off)
              </label>
              <input
                type="number"
                min={0}
                max={8760}
                value={antiRaid.min_account_age_hours}
                onChange={(e) =>
                  onChangeAntiRaid({
                    ...antiRaid,
                    min_account_age_hours: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs text-slate-200">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={antiRaid.block_no_avatar}
                onChange={(e) =>
                  onChangeAntiRaid({ ...antiRaid, block_no_avatar: e.target.checked })
                }
              />
              Flag Accounts Without Avatar
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={antiRaid.detect_username_clones}
                onChange={(e) =>
                  onChangeAntiRaid({ ...antiRaid, detect_username_clones: e.target.checked })
                }
              />
              Detect Username Clone Bursts (threshold: {antiRaid.clone_threshold})
            </label>
          </div>
        </section>
      )}

      {section === "antinuke" && (
        <section className="rounded-xl border border-slate-800 bg-surface-900 p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div>
              <h4 className="text-sm font-bold text-white">Wick-Style Anti-Nuke Protection</h4>
              <p className="text-xs text-slate-400">
                Monitors destructive Discord Audit Log bursts by untrusted staff, compromised tokens,
                or unauthorized bots.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-surface-950 px-3 py-1.5 text-xs font-semibold text-white">
              <input
                type="checkbox"
                checked={antiNuke.enabled}
                onChange={(e) => onChangeAntiNuke({ ...antiNuke, enabled: e.target.checked })}
              />
              Enable Anti-Nuke
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs text-slate-400">Punishment</label>
              <select
                value={antiNuke.punishment}
                onChange={(e) =>
                  onChangeAntiNuke({
                    ...antiNuke,
                    punishment: e.target.value as AntiNukePunishment,
                  })
                }
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
              >
                <option value="quarantine">Strip Roles + Quarantine</option>
                <option value="strip_roles">Strip Admin Roles Only</option>
                <option value="kick">Kick Perpetrator</option>
                <option value="ban">Ban Perpetrator</option>
                <option value="alert">Alert Only</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Log Channel</label>
              <select
                value={antiNuke.log_channel_id ?? ""}
                onChange={(e) =>
                  onChangeAntiNuke({ ...antiNuke, log_channel_id: e.target.value || null })
                }
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
              >
                <option value="">None (Audit Log only)</option>
                {textChannels.map((ch) => (
                  <option key={ch.id} value={ch.id ?? ""}>
                    #{ch.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Window (seconds)</label>
              <input
                type="number"
                min={10}
                max={600}
                value={antiNuke.window_seconds}
                onChange={(e) =>
                  onChangeAntiNuke({
                    ...antiNuke,
                    window_seconds: Math.max(10, Number(e.target.value) || 60),
                  })
                }
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Max Channel Deletes</label>
              <input
                type="number"
                min={1}
                max={50}
                value={antiNuke.max_channel_deletes}
                onChange={(e) =>
                  onChangeAntiNuke({
                    ...antiNuke,
                    max_channel_deletes: Math.max(1, Number(e.target.value) || 2),
                  })
                }
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Max Channel Creates</label>
              <input
                type="number"
                min={1}
                max={50}
                value={antiNuke.max_channel_creates}
                onChange={(e) =>
                  onChangeAntiNuke({
                    ...antiNuke,
                    max_channel_creates: Math.max(1, Number(e.target.value) || 4),
                  })
                }
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Max Role Deletes</label>
              <input
                type="number"
                min={1}
                max={50}
                value={antiNuke.max_role_deletes}
                onChange={(e) =>
                  onChangeAntiNuke({
                    ...antiNuke,
                    max_role_deletes: Math.max(1, Number(e.target.value) || 2),
                  })
                }
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Max Bans / Kicks</label>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={antiNuke.max_bans}
                  onChange={(e) =>
                    onChangeAntiNuke({
                      ...antiNuke,
                      max_bans: Math.max(1, Number(e.target.value) || 3),
                    })
                  }
                  className="w-full rounded-lg border border-slate-700 bg-surface-950 px-2 py-2 text-xs text-white"
                />
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={antiNuke.max_kicks}
                  onChange={(e) =>
                    onChangeAntiNuke({
                      ...antiNuke,
                      max_kicks: Math.max(1, Number(e.target.value) || 3),
                    })
                  }
                  className="w-full rounded-lg border border-slate-700 bg-surface-950 px-2 py-2 text-xs text-white"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Max Webhooks Created</label>
              <input
                type="number"
                min={1}
                max={50}
                value={antiNuke.max_webhooks}
                onChange={(e) =>
                  onChangeAntiNuke({
                    ...antiNuke,
                    max_webhooks: Math.max(1, Number(e.target.value) || 2),
                  })
                }
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-5 text-xs text-slate-200">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={antiNuke.block_unauthorized_bots}
                onChange={(e) =>
                  onChangeAntiNuke({ ...antiNuke, block_unauthorized_bots: e.target.checked })
                }
              />
              Auto-Kick Unauthorized Bots
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={antiNuke.block_dangerous_role_grants}
                onChange={(e) =>
                  onChangeAntiNuke({ ...antiNuke, block_dangerous_role_grants: e.target.checked })
                }
              />
              Revert Unauthorized Admin/Ban Grants
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={antiNuke.auto_panic_on_nuke}
                onChange={(e) =>
                  onChangeAntiNuke({ ...antiNuke, auto_panic_on_nuke: e.target.checked })
                }
              />
              Trigger Panic Flag on Nuke Detection
            </label>
          </div>
        </section>
      )}

      {section === "whitelist" && (
        <section className="rounded-xl border border-slate-800 bg-surface-900 p-5 space-y-5">
          <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <h4 className="text-sm font-bold text-white">
              Wick Whitelist &amp; Quarantine Role
            </h4>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-400">
                Anti-Raid &amp; Anti-Nuke Quarantine Role
              </label>
              <select
                value={antiRaid.quarantine_role_id ?? antiNuke.quarantine_role_id ?? ""}
                onChange={(e) => {
                  const val = e.target.value || null;
                  onChangeAntiRaid({ ...antiRaid, quarantine_role_id: val });
                  onChangeAntiNuke({ ...antiNuke, quarantine_role_id: val });
                }}
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
              >
                <option value="">None</option>
                {selectableRoles.map((r) => (
                  <option key={r.id} value={r.id ?? ""}>
                    @{r.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">
                Trusted Bot IDs (comma or space separated Discord IDs)
              </label>
              <input
                type="text"
                value={trustedBotInput}
                onChange={(e) => {
                  setTrustedBotInput(e.target.value);
                  onChangeAntiNuke({
                    ...antiNuke,
                    trusted_bot_ids: parseSnowflakes(e.target.value),
                  });
                }}
                placeholder="1579729103420919930, ..."
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 font-mono text-xs text-white"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs text-slate-400">
                Trusted User IDs (immune to Anti-Nuke thresholds)
              </label>
              <input
                type="text"
                value={trustedUserInput}
                onChange={(e) => {
                  setTrustedUserInput(e.target.value);
                  onChangeAntiNuke({
                    ...antiNuke,
                    trusted_user_ids: parseSnowflakes(e.target.value),
                  });
                }}
                placeholder="Enter trusted staff Discord User IDs..."
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 font-mono text-xs text-white"
              />
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs text-slate-400">Anti-Nuke Trusted Roles</p>
            <div className="flex flex-wrap gap-1.5">
              {selectableRoles.map((role) => {
                const rid = role.id ?? "";
                const active = antiNuke.trusted_role_ids.includes(rid);
                return (
                  <button
                    key={rid}
                    type="button"
                    onClick={() =>
                      onChangeAntiNuke({
                        ...antiNuke,
                        trusted_role_ids: toggleRoleInList(antiNuke.trusted_role_ids, rid),
                      })
                    }
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                      active
                        ? "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-500/50"
                        : "border border-slate-800 bg-surface-950 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    @{role.name}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
