"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Clock, Loader2, RefreshCw, Search, Shield, Users } from "lucide-react";
import {
  ApiClientError,
  fetchGuildMembers,
  timeoutGuildMember,
  updateGuildMemberRoles,
} from "@/lib/api";
import { colorIntToHex } from "@/lib/permissions";
import type { GuildMemberSummary, RoleNode } from "@/types/visionbot";

interface MembersPanelProps {
  guildId: string;
  backendToken: string;
  roles: RoleNode[];
  onTokenRefreshed: (token: string) => void;
  onFeedback: (msg: { kind: "info" | "error"; text: string }) => void;
}

export function MembersPanel({
  guildId,
  backendToken,
  roles,
  onTokenRefreshed,
  onFeedback,
}: MembersPanelProps) {
  const [members, setMembers] = useState<GuildMemberSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [draftRoleIds, setDraftRoleIds] = useState<Set<string>>(new Set());
  const [savingRoles, setSavingRoles] = useState(false);
  const [timeoutMinutes, setTimeoutMinutes] = useState<number>(10);
  const [reason, setReason] = useState<string>("");
  const [savingTimeout, setSavingTimeout] = useState(false);

  const loadMembers = useCallback(
    async (query?: string) => {
      setLoading(true);
      try {
        const list = await fetchGuildMembers(guildId, backendToken, {
          limit: 100,
          search: query,
          onTokenRefreshed,
        });
        setMembers(list);
      } catch (err) {
        onFeedback({
          kind: "error",
          text: err instanceof ApiClientError ? err.message : "Failed to load guild members.",
        });
      } finally {
        setLoading(false);
      }
    },
    [guildId, backendToken, onTokenRefreshed, onFeedback],
  );

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  const roleMap = useMemo(() => {
    const map = new Map<string, RoleNode>();
    for (const r of roles) {
      if (r.id) map.set(r.id, r);
    }
    return map;
  }, [roles]);

  const assignableRoles = useMemo(
    () =>
      [...roles]
        .filter((r) => r.id !== null && !r.is_default && !r.delete)
        .sort((a, b) => b.position - a.position),
    [roles],
  );

  const selectedMember =
    members.find((m) => m.user_id === selectedMemberId) ?? null;

  const selectMember = (member: GuildMemberSummary) => {
    setSelectedMemberId(member.user_id);
    setDraftRoleIds(new Set(member.role_ids));
  };

  const toggleDraftRole = (roleId: string) => {
    setDraftRoleIds((prev) => {
      const next = new Set(prev);
      if (next.has(roleId)) {
        next.delete(roleId);
      } else {
        next.add(roleId);
      }
      return next;
    });
  };

  const handleSaveRoles = async () => {
    if (!selectedMember) return;
    setSavingRoles(true);
    try {
      const updated = await updateGuildMemberRoles(
        guildId,
        selectedMember.user_id,
        Array.from(draftRoleIds),
        backendToken,
        reason.trim() || undefined,
        onTokenRefreshed,
      );
      setMembers((prev) => prev.map((m) => (m.user_id === updated.user_id ? updated : m)));
      setDraftRoleIds(new Set(updated.role_ids));
      onFeedback({
        kind: "info",
        text: `Updated roles for ${updated.display_name} (@${updated.username}).`,
      });
    } catch (err) {
      onFeedback({
        kind: "error",
        text: err instanceof ApiClientError ? err.message : "Failed to update member roles.",
      });
    } finally {
      setSavingRoles(false);
    }
  };

  const handleApplyTimeout = async (minutes: number) => {
    if (!selectedMember) return;
    setSavingTimeout(true);
    try {
      const updated = await timeoutGuildMember(
        guildId,
        selectedMember.user_id,
        minutes,
        backendToken,
        reason.trim() || undefined,
        onTokenRefreshed,
      );
      setMembers((prev) => prev.map((m) => (m.user_id === updated.user_id ? updated : m)));
      onFeedback({
        kind: "info",
        text:
          minutes === 0
            ? `Cleared timeout for ${updated.display_name}.`
            : `Timed out ${updated.display_name} for ${minutes} minute(s).`,
      });
    } catch (err) {
      onFeedback({
        kind: "error",
        text: err instanceof ApiClientError ? err.message : "Failed to timeout member.",
      });
    } finally {
      setSavingTimeout(false);
    }
  };

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.username.toLowerCase().includes(q) ||
        m.display_name.toLowerCase().includes(q) ||
        m.user_id.includes(q),
    );
  }, [members, search]);

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="rounded-xl border border-slate-800 bg-surface-900 p-4 space-y-3 lg:col-span-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-brand-400" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Live Guild Members ({filteredMembers.length})
            </h3>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadMembers(search)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-surface-800 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-surface-700 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search username, display name, or Discord ID..."
            className="w-full rounded-lg border border-slate-700 bg-surface-950 py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-brand-500 focus:outline-none"
          />
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Loading members...</span>
          </div>
        ) : filteredMembers.length === 0 ? (
          <p className="py-10 text-center text-xs text-slate-500">No members matched your query.</p>
        ) : (
          <div className="max-h-[28rem] space-y-1.5 overflow-y-auto pr-1">
            {filteredMembers.map((member) => {
              const isSelected = selectedMemberId === member.user_id;
              const isTimedOut =
                member.communication_disabled_until &&
                new Date(member.communication_disabled_until).getTime() > Date.now();
              return (
                <button
                  key={member.user_id}
                  type="button"
                  onClick={() => selectMember(member)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition ${
                    isSelected
                      ? "border-brand-500/60 bg-brand-500/15 text-white"
                      : "border-slate-800 bg-surface-950/70 text-slate-300 hover:bg-surface-800"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-semibold">{member.display_name}</span>
                      <span className="truncate text-[11px] text-slate-500">
                        @{member.username}
                      </span>
                      {member.bot && (
                        <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-indigo-300">
                          bot
                        </span>
                      )}
                      {isTimedOut && (
                        <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-rose-300">
                          muted
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {member.role_ids.slice(0, 4).map((rid) => {
                        const r = roleMap.get(rid);
                        return (
                          <span
                            key={rid}
                            className="inline-flex items-center gap-1 rounded border border-slate-800 bg-surface-900 px-1.5 py-0.5 text-[10px] text-slate-300"
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{
                                backgroundColor: colorIntToHex(r?.color || 0x94a3b8),
                              }}
                            />
                            {r?.name ?? rid}
                          </span>
                        );
                      })}
                      {member.role_ids.length > 4 && (
                        <span className="text-[10px] text-slate-500">
                          +{member.role_ids.length - 4} more
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Right panel: Selected Member Roles + Timeout */}
      <div className="rounded-xl border border-slate-800 bg-surface-900 p-5 lg:col-span-6">
        {!selectedMember ? (
          <div className="py-16 text-center text-xs text-slate-500">
            Select a guild member from the left to manage roles or apply a moderation timeout.
          </div>
        ) : (
          <div className="space-y-5">
            <div className="border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-white">{selectedMember.display_name}</h3>
              <p className="font-mono text-[11px] text-slate-500">
                @{selectedMember.username} · ID: {selectedMember.user_id}
              </p>
            </div>

            <div>
              <label className="mb-1 block text-[11px] text-slate-400">
                Audit Log Reason (optional)
              </label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason logged to Discord & VisionBOT Audit Log..."
                maxLength={200}
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-1.5 text-xs text-white"
              />
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <Shield className="h-3.5 w-3.5 text-brand-400" />
                  Assigned Roles ({draftRoleIds.size})
                </span>
                <button
                  type="button"
                  disabled={savingRoles}
                  onClick={() => void handleSaveRoles()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-400 disabled:opacity-50"
                >
                  {savingRoles && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save Member Roles
                </button>
              </div>

              <div className="grid max-h-56 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
                {assignableRoles.map((role) => {
                  const rid = role.id ?? "";
                  const checked = draftRoleIds.has(rid);
                  return (
                    <label
                      key={rid}
                      className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs ${
                        role.managed
                          ? "cursor-not-allowed border-slate-800/60 bg-surface-950/40 opacity-50"
                          : "cursor-pointer border-slate-800 bg-surface-950/80 hover:border-slate-700"
                      }`}
                    >
                      <span className="flex items-center gap-1.5 truncate text-slate-200">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: colorIntToHex(role.color || 0x94a3b8) }}
                        />
                        <span className="truncate">{role.name}</span>
                      </span>
                      <input
                        type="checkbox"
                        disabled={role.managed}
                        checked={checked}
                        onChange={() => toggleDraftRole(rid)}
                      />
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2.5 border-t border-slate-800 pt-4">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                <Clock className="h-3.5 w-3.5 text-amber-400" />
                Communication Timeout
              </span>
              <div className="flex flex-wrap gap-2">
                {[
                  { label: "Clear", minutes: 0 },
                  { label: "5m", minutes: 5 },
                  { label: "10m", minutes: 10 },
                  { label: "1h", minutes: 60 },
                  { label: "24h", minutes: 1440 },
                ].map((preset) => (
                  <button
                    key={preset.minutes}
                    type="button"
                    disabled={savingTimeout}
                    onClick={() => void handleApplyTimeout(preset.minutes)}
                    className="rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-amber-500/60 disabled:opacity-40"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={40320}
                  value={timeoutMinutes}
                  onChange={(e) => setTimeoutMinutes(Number(e.target.value))}
                  className="w-28 rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1.5 text-xs text-white"
                />
                <button
                  type="button"
                  disabled={savingTimeout}
                  onClick={() => void handleApplyTimeout(Math.max(0, Math.min(40320, timeoutMinutes)))}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/25 disabled:opacity-40"
                >
                  Apply Custom Minutes
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
