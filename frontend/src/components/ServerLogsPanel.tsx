"use client";

import { useCallback, useEffect, useState } from "react";
import { ClipboardList, Loader2, RefreshCw, Save, Search, Sliders } from "lucide-react";
import {
  ApiClientError,
  fetchGuildAuditLogs,
  fetchGuildSettings,
  updateGuildSettings,
} from "@/lib/api";
import type { AuditLogEntry, ChannelNode, GuildSettings, LogsSettings } from "@/types/visionbot";

interface ServerLogsPanelProps {
  guildId: string;
  backendToken: string;
  channels: ChannelNode[];
  onTokenRefreshed: (token: string) => void;
  onFeedback: (msg: { kind: "info" | "error"; text: string }) => void;
}

const DEFAULT_LOGS: LogsSettings = {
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
};

const ACTION_OPTIONS = [
  { value: "", label: "All Events" },
  { value: "log_message_send", label: "Message Sent" },
  { value: "log_message_edit", label: "Message Edited" },
  { value: "log_message_delete", label: "Message Deleted" },
  { value: "log_message_bulk_delete", label: "Bulk Messages Deleted" },
  { value: "log_member_join", label: "Member Joined" },
  { value: "log_member_remove", label: "Member Left" },
  { value: "log_member_update", label: "Member Updated" },
  { value: "log_member_ban", label: "Member Banned" },
  { value: "log_member_unban", label: "Member Unbanned" },
  { value: "log_channel_create", label: "Channel Created" },
  { value: "log_channel_update", label: "Channel Updated" },
  { value: "log_channel_delete", label: "Channel Deleted" },
  { value: "log_role_create", label: "Role Created" },
  { value: "log_role_update", label: "Role Updated" },
  { value: "log_role_delete", label: "Role Deleted" },
  { value: "log_voice_state", label: "Voice Activity" },
  { value: "log_interaction", label: "Interactions & Commands" },
  { value: "moderation_automod", label: "Auto-Moderation" },
  { value: "antiraid_triggered", label: "Anti-Raid Trigger" },
  { value: "reconcile_deploy", label: "Structure Deploy" },
  { value: "member_roles_update", label: "Member Roles Changed" },
  { value: "member_timeout", label: "Member Timeout" },
  { value: "settings_update", label: "Settings Updated" },
];

const PAGE_SIZE = 30;

export function ServerLogsPanel({
  guildId,
  backendToken,
  channels,
  onTokenRefreshed,
  onFeedback,
}: ServerLogsPanelProps) {
  const [subTab, setSubTab] = useState<"stream" | "routing">("stream");
  const [entries, setEntries] = useState<AuditLogEntry[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);

  const [actionFilter, setActionFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [searchFilter, setSearchFilter] = useState("");

  const [fullSettings, setFullSettings] = useState<GuildSettings | null>(null);
  const [logsConfig, setLogsConfig] = useState<LogsSettings>(DEFAULT_LOGS);
  const [savingConfig, setSavingConfig] = useState(false);

  const textChannels = channels.filter(
    (c) => c.id !== null && !c.delete && (c.type === "text" || c.type === "announcement"),
  );

  const loadLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const rows = await fetchGuildAuditLogs(guildId, backendToken, {
        limit: PAGE_SIZE,
        offset: 0,
        action: actionFilter || undefined,
        status: statusFilter || undefined,
        search: searchFilter || undefined,
        onTokenRefreshed,
      });
      setEntries(rows);
      setHasMore(rows.length === PAGE_SIZE);
    } catch (err) {
      onFeedback({
        kind: "error",
        text: err instanceof ApiClientError ? err.message : "Failed to load server logs.",
      });
    } finally {
      setLoadingLogs(false);
    }
  }, [guildId, backendToken, actionFilter, statusFilter, searchFilter, onTokenRefreshed, onFeedback]);

  const loadSettings = useCallback(async () => {
    try {
      const loaded = await fetchGuildSettings(guildId, backendToken, onTokenRefreshed);
      setFullSettings(loaded);
      setLogsConfig(loaded.logs);
    } catch (err) {
      onFeedback({
        kind: "error",
        text: err instanceof ApiClientError ? err.message : "Failed to load logging settings.",
      });
    }
  }, [guildId, backendToken, onTokenRefreshed, onFeedback]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const rows = await fetchGuildAuditLogs(guildId, backendToken, {
        limit: PAGE_SIZE,
        offset: entries.length,
        action: actionFilter || undefined,
        status: statusFilter || undefined,
        search: searchFilter || undefined,
        onTokenRefreshed,
      });
      setEntries((prev) => [...prev, ...rows]);
      setHasMore(rows.length === PAGE_SIZE);
    } catch (err) {
      onFeedback({
        kind: "error",
        text: err instanceof ApiClientError ? err.message : "Failed to load older logs.",
      });
    } finally {
      setLoadingMore(false);
    }
  };

  const saveRoutingSettings = async () => {
    setSavingConfig(true);
    try {
      const saved = await updateGuildSettings(
        guildId,
        { logs: logsConfig },
        backendToken,
        onTokenRefreshed,
      );
      setFullSettings(saved);
      setLogsConfig(saved.logs);
      onFeedback({ kind: "info", text: "Saved Server Logs routing and event trackers." });
    } catch (err) {
      onFeedback({
        kind: "error",
        text: err instanceof ApiClientError ? err.message : "Failed to update log settings.",
      });
    } finally {
      setSavingConfig(false);
    }
  };

  const renderChannelSelect = (
    label: string,
    value: string | null,
    onChange: (next: string | null) => void,
    fallbackLabel: string,
  ) => (
    <div>
      <label className="mb-1 block text-xs text-slate-400">{label}</label>
      <select
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value || null)}
        className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
      >
        <option value="">{fallbackLabel}</option>
        {textChannels.map((ch) => (
          <option key={ch.id} value={ch.id ?? ""}>
            #{ch.name}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-surface-900 p-4">
        <div className="flex items-center gap-2.5">
          <ClipboardList className="h-5 w-5 text-sky-400" />
          <div>
            <h2 className="text-base font-bold text-white">Server Logs</h2>
            <p className="text-xs text-slate-400">
              Complete message, member, voice, structure, and interaction event logs.
            </p>
          </div>
        </div>

        <div className="inline-flex rounded-lg border border-slate-700 bg-surface-950 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setSubTab("stream")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition ${
              subTab === "stream" ? "bg-sky-500 text-white" : "text-slate-400 hover:text-white"
            }`}
          >
            <ClipboardList className="h-3.5 w-3.5" />
            Log Stream
          </button>
          <button
            type="button"
            onClick={() => setSubTab("routing")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition ${
              subTab === "routing" ? "bg-sky-500 text-white" : "text-slate-400 hover:text-white"
            }`}
          >
            <Sliders className="h-3.5 w-3.5" />
            Channels &amp; Trackers
          </button>
        </div>
      </div>

      {subTab === "stream" ? (
        <section className="rounded-xl border border-slate-800 bg-surface-900 p-4 space-y-4">
          <div className="grid gap-2.5 sm:grid-cols-4">
            <select
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="rounded-lg border border-slate-700 bg-surface-950 px-3 py-1.5 text-xs text-white"
            >
              {ACTION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-700 bg-surface-950 px-3 py-1.5 text-xs text-white"
            >
              <option value="">All Statuses</option>
              <option value="logged">logged</option>
              <option value="enforced">enforced</option>
              <option value="flagged">flagged</option>
              <option value="alert">alert</option>
              <option value="success">success</option>
              <option value="failed">failed</option>
            </select>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                placeholder="Filter summary text..."
                className="w-full rounded-lg border border-slate-700 bg-surface-950 py-1.5 pl-8 pr-3 text-xs text-white"
              />
            </div>
            <button
              type="button"
              disabled={loadingLogs}
              onClick={() => void loadLogs()}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-surface-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-surface-700 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingLogs ? "animate-spin" : ""}`} />
              Refresh Stream
            </button>
          </div>

          {loadingLogs ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Loading guild event stream...</span>
            </div>
          ) : entries.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-500">
              No logs matched your filters yet.
            </p>
          ) : (
            <div className="max-h-[32rem] space-y-2 overflow-y-auto pr-1">
              {entries.map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-lg border border-slate-800 bg-surface-950/70 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-sky-300">
                        {entry.action}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                          entry.status === "failed" || entry.status === "alert"
                            ? "bg-rose-500/20 text-rose-300"
                            : entry.status === "enforced"
                              ? "bg-amber-500/20 text-amber-300"
                              : "bg-emerald-500/20 text-emerald-300"
                        }`}
                      >
                        {entry.status}
                      </span>
                      {entry.actor_id && (
                        <span className="font-mono text-[10px] text-slate-500">
                          actor:{entry.actor_id}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-500">
                      {new Date(entry.created_at).toLocaleString()}
                    </span>
                  </div>
                  {entry.summary && (
                    <p className="mt-1.5 whitespace-pre-wrap text-slate-200">{entry.summary}</p>
                  )}
                </div>
              ))}
              {hasMore && (
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => void loadMore()}
                  className="w-full rounded-lg border border-slate-700 bg-surface-950 py-2 text-xs text-slate-300 hover:bg-surface-800"
                >
                  {loadingMore ? "Loading older events..." : "Load More Events"}
                </button>
              )}
            </div>
          )}
        </section>
      ) : (
        <section className="rounded-xl border border-slate-800 bg-surface-900 p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <label className="inline-flex items-center gap-2 text-sm font-semibold text-white">
              <input
                type="checkbox"
                checked={logsConfig.enabled}
                onChange={(e) => setLogsConfig({ ...logsConfig, enabled: e.target.checked })}
              />
              Enable Discord Event Logging
            </label>
            <button
              type="button"
              disabled={savingConfig || !fullSettings}
              onClick={() => void saveRoutingSettings()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-400 disabled:opacity-50"
            >
              {savingConfig ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Save Log Configuration
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {renderChannelSelect(
              "Default / Fallback Log Channel",
              logsConfig.log_channel_id,
              (val) => setLogsConfig({ ...logsConfig, log_channel_id: val }),
              "Disabled (PostgreSQL only)",
            )}
            {renderChannelSelect(
              "Messages Log Channel",
              logsConfig.message_log_channel_id,
              (val) => setLogsConfig({ ...logsConfig, message_log_channel_id: val }),
              "Use Default Log Channel",
            )}
            {renderChannelSelect(
              "Members & Bans Log Channel",
              logsConfig.member_log_channel_id,
              (val) => setLogsConfig({ ...logsConfig, member_log_channel_id: val }),
              "Use Default Log Channel",
            )}
            {renderChannelSelect(
              "Server Structure & Interactions Channel",
              logsConfig.server_log_channel_id,
              (val) => setLogsConfig({ ...logsConfig, server_log_channel_id: val }),
              "Use Default Log Channel",
            )}
            {renderChannelSelect(
              "Voice Activity Log Channel",
              logsConfig.voice_log_channel_id,
              (val) => setLogsConfig({ ...logsConfig, voice_log_channel_id: val }),
              "Use Default Log Channel",
            )}
          </div>

          <div className="space-y-2 border-t border-slate-800 pt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Tracked Event Types
            </h3>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 text-xs text-slate-200">
              {(
                [
                  ["track_messages", "Message Edits & Deletions"],
                  ["track_message_sends", "All Sent Messages (High Volume)"],
                  ["track_message_bulk_delete", "Bulk Message Purges"],
                  ["track_members", "Member Joins & Leaves"],
                  ["track_member_updates", "Nickname / Role / Timeout Changes"],
                  ["track_bans", "Member Bans & Unbans"],
                  ["track_channels", "Channel Create / Update / Delete"],
                  ["track_roles", "Role Create / Update / Delete"],
                  ["track_voice", "Voice Join / Leave / Move"],
                  ["track_interactions", "Slash Commands & UI Interactions"],
                ] as const
              ).map(([field, label]) => (
                <label
                  key={field}
                  className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-800 bg-surface-950/70 px-3 py-2"
                >
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={logsConfig[field]}
                    onChange={(e) =>
                      setLogsConfig({ ...logsConfig, [field]: e.target.checked })
                    }
                  />
                </label>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
