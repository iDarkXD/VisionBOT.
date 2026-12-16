"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowRight, Loader2, Save, ShieldAlert, ShieldCheck, Siren } from "lucide-react";
import { AntiRaidDefenseView } from "@/components/AntiRaidDefenseView";
import { ModerationDefenseView } from "@/components/ModerationDefenseView";
import { ApiClientError, fetchGuildSettings, updateGuildSettings } from "@/lib/api";
import type {
  AntiNukeSettings,
  AntiRaidSettings,
  ChannelNode,
  ModerationSettings,
  RoleNode,
} from "@/types/visionbot";

interface ServerDefensePanelProps {
  guildId: string;
  backendToken: string;
  channels: ChannelNode[];
  roles: RoleNode[];
  onTokenRefreshed: (token: string) => void;
  onFeedback: (msg: { kind: "info" | "error"; text: string }) => void;
}

type DefenseMenu = "hub" | "antiraid" | "moderation";

const DEFAULT_MODERATION: ModerationSettings = {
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
};

const DEFAULT_ANTIRAID: AntiRaidSettings = {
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
};

const DEFAULT_ANTINUKE: AntiNukeSettings = {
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
};

export function ServerDefensePanel({
  guildId,
  backendToken,
  channels,
  roles,
  onTokenRefreshed,
  onFeedback,
}: ServerDefensePanelProps) {
  const [menu, setMenu] = useState<DefenseMenu>("hub");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [antiRaid, setAntiRaid] = useState<AntiRaidSettings>(DEFAULT_ANTIRAID);
  const [antiNuke, setAntiNuke] = useState<AntiNukeSettings>(DEFAULT_ANTINUKE);
  const [moderation, setModeration] = useState<ModerationSettings>(DEFAULT_MODERATION);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const loaded = await fetchGuildSettings(guildId, backendToken, onTokenRefreshed);
      setAntiRaid(loaded.antiraid);
      setAntiNuke(loaded.antinuke);
      setModeration(loaded.moderation);
    } catch (err) {
      onFeedback({
        kind: "error",
        text: err instanceof ApiClientError ? err.message : "Failed to load defense settings.",
      });
    } finally {
      setLoading(false);
    }
  }, [guildId, backendToken, onTokenRefreshed, onFeedback]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const saved = await updateGuildSettings(
        guildId,
        {
          antiraid: antiRaid,
          antinuke: antiNuke,
          moderation,
        },
        backendToken,
        onTokenRefreshed,
      );
      setAntiRaid(saved.antiraid);
      setAntiNuke(saved.antinuke);
      setModeration(saved.moderation);
      onFeedback({
        kind: "info",
        text: "Server Defense settings (Anti-Raid, Anti-Nuke & Moderation) saved.",
      });
    } catch (err) {
      onFeedback({
        kind: "error",
        text: err instanceof ApiClientError ? err.message : "Failed to save defense settings.",
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-800 bg-surface-900 py-14 text-xs text-slate-400">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>Loading Server Defense configuration...</span>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Persistent Defense Header & Save Action */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-surface-900 p-4">
        <div className="flex items-center gap-2.5">
          <ShieldAlert className="h-5 w-5 text-rose-400" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-white">Server Defense</h2>
              {antiRaid.panic_active && (
                <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-rose-300">
                  Lockdown Active
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400">
              Modular security center split into Wick-style Anti-Raid / Anti-Nuke and specialized
              Moderation engines.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
        >
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          Save Defense Settings
        </button>
      </section>

      {menu === "hub" && (
        <section className="grid gap-4 md:grid-cols-2">
          <button
            type="button"
            onClick={() => setMenu("antiraid")}
            className="group flex flex-col justify-between rounded-2xl border border-rose-500/30 bg-surface-900/90 p-6 text-left transition hover:-translate-y-0.5 hover:border-rose-400/60"
          >
            <div>
              <div className="flex items-center justify-between">
                <div className="rounded-xl bg-rose-500/15 p-3 text-rose-300">
                  <Siren className="h-6 w-6" />
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 group-hover:text-white">
                  Open Anti-Raid &amp; Anti-Nuke
                  <ArrowRight className="h-4 w-4" />
                </span>
              </div>
              <h3 className="mt-4 text-lg font-bold text-white">Anti-Raid &amp; Anti-Nuke</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                Wick-inspired protection with 4 dedicated modules: Panic &amp; Lockdown, Join Gate
                &amp; Clones, Anti-Nuke Audit Limits, and Whitelist &amp; Quarantine.
              </p>
            </div>
            <div className="mt-4 flex flex-wrap gap-1.5 border-t border-slate-800 pt-3">
              <span className="rounded bg-surface-950 px-2 py-0.5 text-[10px] text-slate-300">
                Join Shield: {antiRaid.enabled ? "ON" : "OFF"}
              </span>
              <span className="rounded bg-surface-950 px-2 py-0.5 text-[10px] text-slate-300">
                Anti-Nuke: {antiNuke.enabled ? "ON" : "OFF"}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setMenu("moderation")}
            className="group flex flex-col justify-between rounded-2xl border border-amber-500/30 bg-surface-900/90 p-6 text-left transition hover:-translate-y-0.5 hover:border-amber-400/60"
          >
            <div>
              <div className="flex items-center justify-between">
                <div className="rounded-xl bg-amber-500/15 p-3 text-amber-300">
                  <ShieldCheck className="h-6 w-6" />
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 group-hover:text-white">
                  Open Moderation &amp; AutoMod
                  <ArrowRight className="h-4 w-4" />
                </span>
              </div>
              <h3 className="mt-4 text-lg font-bold text-white">Moderation &amp; AutoMod</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                Focused rule engines for Word Anti-Evasion, Links &amp; Phishing, Spam/Heat Flood,
                and numbered Cases with Strike Escalation.
              </p>
            </div>
            <div className="mt-4 flex flex-wrap gap-1.5 border-t border-slate-800 pt-3">
              <span className="rounded bg-surface-950 px-2 py-0.5 text-[10px] text-slate-300">
                AutoMod: {moderation.enabled ? "ON" : "OFF"}
              </span>
              <span className="rounded bg-surface-950 px-2 py-0.5 text-[10px] text-slate-300">
                {moderation.escalation_rules.length} Strike Rule(s)
              </span>
            </div>
          </button>
        </section>
      )}

      {menu === "antiraid" && (
        <AntiRaidDefenseView
          guildId={guildId}
          backendToken={backendToken}
          channels={channels}
          roles={roles}
          antiRaid={antiRaid}
          antiNuke={antiNuke}
          onChangeAntiRaid={setAntiRaid}
          onChangeAntiNuke={setAntiNuke}
          onBackToDefenseHub={() => setMenu("hub")}
          onTokenRefreshed={onTokenRefreshed}
          onFeedback={onFeedback}
        />
      )}

      {menu === "moderation" && (
        <ModerationDefenseView
          guildId={guildId}
          backendToken={backendToken}
          channels={channels}
          roles={roles}
          moderation={moderation}
          onChangeModeration={setModeration}
          onBackToDefenseHub={() => setMenu("hub")}
          onTokenRefreshed={onTokenRefreshed}
          onFeedback={onFeedback}
        />
      )}
    </div>
  );
}
