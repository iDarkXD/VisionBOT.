"use client";

import { useEffect, useState } from "react";
import { Loader2, Save, ShieldAlert, ScrollText } from "lucide-react";
import { ApiClientError, fetchGuildSettings, updateGuildSettings } from "@/lib/api";
import type { ChannelNode, GuildSettings, RoleNode } from "@/types/visionbot";

interface GuildSettingsPanelProps {
  guildId: string;
  backendToken: string;
  channels: ChannelNode[];
  roles: RoleNode[];
  onTokenRefreshed: (token: string) => void;
  onFeedback: (msg: { kind: "info" | "error"; text: string }) => void;
}

const DEFAULT_SETTINGS: GuildSettings = {
  moderation: {
    enabled: false,
    log_channel_id: null,
    blocked_words: [],
    severe_blocked_words: [],
    anti_evasion_enabled: true,
    block_invites: false,
    block_links: false,
    allowed_link_domains: [],
    block_url_shorteners: false,
    block_phishing_domains: false,
    blocked_file_extensions: [],
    max_mentions: 0,
    spam_max_messages: 0,
    spam_window_seconds: 5,
    block_duplicate_messages: false,
    max_caps_percent: 0,
    max_emojis: 0,
    max_newlines: 0,
    block_zalgo: false,
    auto_delete_violations: true,
    auto_timeout_minutes: 0,
    word_action: "delete_warn",
    link_action: "delete_warn",
    spam_action: "delete_warn",
    strike_expiry_days: 30,
    escalation_rules: [],
    exempt_role_ids: [],
    exempt_channel_ids: [],
  },
  antiraid: {
    enabled: false,
    log_channel_id: null,
    quarantine_role_id: null,
    verified_role_id: null,
    verification_channel_id: null,
    join_threshold: 6,
    join_window_seconds: 10,
    min_account_age_hours: 0,
    block_no_avatar: false,
    detect_username_clones: false,
    clone_threshold: 3,
    action: "alert",
    lockdown_slowmode_seconds: 15,
    panic_active: false,
    panic_pause_invites: true,
    panic_lock_channels: true,
    panic_auto_unlock_minutes: 15,
    exempt_role_ids: [],
  },
  antinuke: {
    enabled: false,
    log_channel_id: null,
    quarantine_role_id: null,
    punishment: "quarantine",
    window_seconds: 60,
    max_channel_deletes: 2,
    max_channel_creates: 4,
    max_role_deletes: 2,
    max_bans: 3,
    max_kicks: 3,
    max_webhooks: 2,
    block_unauthorized_bots: true,
    block_dangerous_role_grants: true,
    auto_panic_on_nuke: true,
    trusted_user_ids: [],
    trusted_role_ids: [],
    trusted_bot_ids: [],
  },
  logs: {
    enabled: false,
    log_channel_id: null,
    message_log_channel_id: null,
    member_log_channel_id: null,
    server_log_channel_id: null,
    voice_log_channel_id: null,
    track_messages: true,
    track_message_sends: false,
    track_message_bulk_delete: true,
    track_members: true,
    track_member_updates: true,
    track_bans: true,
    track_channels: true,
    track_roles: true,
    track_voice: true,
    track_interactions: true,
  },
};

export function GuildSettingsPanel({
  guildId,
  backendToken,
  channels,
  roles,
  onTokenRefreshed,
  onFeedback,
}: GuildSettingsPanelProps) {
  const [settings, setSettings] = useState<GuildSettings>(DEFAULT_SETTINGS);
  const [blockedWordsText, setBlockedWordsText] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const textChannels = channels.filter(
    (ch) => ch.id !== null && !ch.delete && (ch.type === "text" || ch.type === "announcement"),
  );
  const existingRoles = roles.filter((r) => r.id !== null && !r.delete && !r.is_default);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchGuildSettings(guildId, backendToken, onTokenRefreshed)
      .then((loaded) => {
        if (!active) return;
        setSettings(loaded);
        setBlockedWordsText(loaded.moderation.blocked_words.join(", "));
      })
      .catch((err) => {
        if (!active) return;
        onFeedback({
          kind: "error",
          text: err instanceof ApiClientError ? err.message : "Failed to load module settings.",
        });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [guildId, backendToken, onTokenRefreshed, onFeedback]);

  const handleSave = async () => {
    setSaving(true);
    const parsedWords = blockedWordsText
      .split(/[\n,]/)
      .map((w) => w.trim())
      .filter(Boolean);
    const payload: GuildSettings = {
      ...settings,
      moderation: {
        ...settings.moderation,
        blocked_words: parsedWords,
      },
    };
    try {
      const updated = await updateGuildSettings(guildId, payload, backendToken, onTokenRefreshed);
      setSettings(updated);
      setBlockedWordsText(updated.moderation.blocked_words.join(", "));
      onFeedback({ kind: "info", text: "Dynamic moderation & logs settings saved." });
    } catch (err) {
      onFeedback({
        kind: "error",
        text: err instanceof ApiClientError ? err.message : "Failed to save module settings.",
      });
    } finally {
      setSaving(false);
    }
  };

  const toggleExemptRole = (roleId: string) => {
    setSettings((prev) => {
      const exists = prev.moderation.exempt_role_ids.includes(roleId);
      const nextIds = exists
        ? prev.moderation.exempt_role_ids.filter((id) => id !== roleId)
        : [...prev.moderation.exempt_role_ids, roleId];
      return {
        ...prev,
        moderation: { ...prev.moderation, exempt_role_ids: nextIds },
      };
    });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-800 bg-surface-900 p-8 text-xs text-slate-400">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>Loading module settings...</span>
      </div>
    );
  }

  return (
    <div className="space-y-4 rounded-xl border border-slate-800 bg-surface-900 p-4">
      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
          Dynamic Guild Modules
        </span>
        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="inline-flex items-center gap-1.5 rounded-lg bg-brand-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-brand-400 disabled:opacity-50"
        >
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          Save Settings
        </button>
      </div>

      {/* Auto-Moderation */}
      <div className="space-y-3 rounded-lg border border-slate-800 bg-surface-950/70 p-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <ShieldAlert className="h-4 w-4 text-rose-400" />
            <span>Auto-Moderation</span>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={settings.moderation.enabled}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  moderation: { ...prev.moderation, enabled: e.target.checked },
                }))
              }
            />
            Enabled
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs text-slate-400">
            <span>Moderation Log Channel</span>
            <select
              value={settings.moderation.log_channel_id ?? ""}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  moderation: {
                    ...prev.moderation,
                    log_channel_id: e.target.value || null,
                  },
                }))
              }
              className="mt-1 w-full rounded-lg border border-slate-700 bg-surface-900 px-2.5 py-1.5 text-xs text-white"
            >
              <option value="">None</option>
              {textChannels.map((ch) => (
                <option key={ch.id} value={ch.id ?? ""}>
                  #{ch.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-xs text-slate-400">
            <span>Max Mentions (0 = disabled)</span>
            <input
              type="number"
              min={0}
              max={50}
              value={settings.moderation.max_mentions}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  moderation: {
                    ...prev.moderation,
                    max_mentions: Math.min(50, Math.max(0, Number(e.target.value) || 0)),
                  },
                }))
              }
              className="mt-1 w-full rounded-lg border border-slate-700 bg-surface-900 px-2.5 py-1.5 text-xs text-white"
            />
          </label>
        </div>

        <div className="flex flex-wrap gap-4 text-xs text-slate-300">
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={settings.moderation.block_invites}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  moderation: { ...prev.moderation, block_invites: e.target.checked },
                }))
              }
            />
            Block Discord Invites
          </label>
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={settings.moderation.auto_delete_violations}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  moderation: { ...prev.moderation, auto_delete_violations: e.target.checked },
                }))
              }
            />
            Auto-Delete Violations
          </label>
        </div>

        <label className="block text-xs text-slate-400">
          <span>Blocked Words (comma or newline separated)</span>
          <textarea
            rows={2}
            value={blockedWordsText}
            onChange={(e) => setBlockedWordsText(e.target.value)}
            placeholder="spam, scam, ..."
            className="mt-1 w-full rounded-lg border border-slate-700 bg-surface-900 px-2.5 py-1.5 text-xs text-white placeholder-slate-500"
          />
        </label>

        {existingRoles.length > 0 && (
          <div>
            <p className="mb-1.5 text-xs text-slate-400">Exempt Roles</p>
            <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
              {existingRoles.map((role) => {
                const rid = role.id!;
                const active = settings.moderation.exempt_role_ids.includes(rid);
                return (
                  <button
                    key={rid}
                    type="button"
                    onClick={() => toggleExemptRole(rid)}
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] transition ${
                      active
                        ? "border-brand-400 bg-brand-500/20 text-white"
                        : "border-slate-700 bg-surface-900 text-slate-400 hover:text-white"
                    }`}
                  >
                    @{role.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Audit Logs Cog */}
      <div className="space-y-3 rounded-lg border border-slate-800 bg-surface-950/70 p-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <ScrollText className="h-4 w-4 text-sky-400" />
            <span>Discord Event Logging</span>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={settings.logs.enabled}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  logs: { ...prev.logs, enabled: e.target.checked },
                }))
              }
            />
            Enabled
          </label>
        </div>

        <label className="block text-xs text-slate-400">
          <span>Audit Log Channel</span>
          <select
            value={settings.logs.log_channel_id ?? ""}
            onChange={(e) =>
              setSettings((prev) => ({
                ...prev,
                logs: { ...prev.logs, log_channel_id: e.target.value || null },
              }))
            }
            className="mt-1 w-full rounded-lg border border-slate-700 bg-surface-900 px-2.5 py-1.5 text-xs text-white"
          >
            <option value="">PostgreSQL only (no Discord channel)</option>
            {textChannels.map((ch) => (
              <option key={ch.id} value={ch.id ?? ""}>
                #{ch.name}
              </option>
            ))}
          </select>
        </label>

        <div className="grid grid-cols-2 gap-2 text-xs text-slate-300">
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={settings.logs.track_messages}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  logs: { ...prev.logs, track_messages: e.target.checked },
                }))
              }
            />
            Track Messages
          </label>
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={settings.logs.track_members}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  logs: { ...prev.logs, track_members: e.target.checked },
                }))
              }
            />
            Track Members
          </label>
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={settings.logs.track_channels}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  logs: { ...prev.logs, track_channels: e.target.checked },
                }))
              }
            />
            Track Channels
          </label>
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={settings.logs.track_roles}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  logs: { ...prev.logs, track_roles: e.target.checked },
                }))
              }
            />
            Track Roles
          </label>
        </div>
      </div>
    </div>
  );
}
