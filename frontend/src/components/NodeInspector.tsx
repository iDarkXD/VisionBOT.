"use client";

import { useState } from "react";
import { Search, Shield, Trash2 } from "lucide-react";
import { OverwriteEditor } from "@/components/OverwriteEditor";
import { nodeKey } from "@/components/StructureTree";
import {
  PERMISSION_CATEGORIES,
  PERMISSION_FLAGS,
  colorIntToHex,
  countGrantedBits,
  hasBit,
  hexToColorInt,
  toggleBit,
  type PermissionCategory,
} from "@/lib/permissions";
import type { CategoryNode, ChannelNode, ChannelType, RoleNode } from "@/types/visionbot";

interface NodeInspectorProps {
  selectedCategory: CategoryNode | null;
  selectedChannel: ChannelNode | null;
  selectedRole: RoleNode | null;
  roles: RoleNode[];
  onUpdateCategory: (key: string, updater: (c: CategoryNode) => CategoryNode) => void;
  onRemoveDraftCategory: (key: string) => void;
  onUpdateChannel: (key: string, updater: (ch: ChannelNode) => ChannelNode) => void;
  onRemoveDraftChannel: (key: string) => void;
  onUpdateRole: (key: string, updater: (r: RoleNode) => RoleNode) => void;
  onRemoveDraftRole: (key: string) => void;
}

export function NodeInspector({
  selectedCategory,
  selectedChannel,
  selectedRole,
  roles,
  onUpdateCategory,
  onRemoveDraftCategory,
  onUpdateChannel,
  onRemoveDraftChannel,
  onUpdateRole,
  onRemoveDraftRole,
}: NodeInspectorProps) {
  const [rolePermQuery, setRolePermQuery] = useState("");
  const [rolePermCategory, setRolePermCategory] = useState<PermissionCategory | "all">("all");
  const isVoiceLike =
    selectedChannel?.type === "voice" || selectedChannel?.type === "stage";

  return (
    <>
      {selectedCategory && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Category Inspector</h2>
            {selectedCategory.id === null ? (
              <button
                type="button"
                onClick={() => onRemoveDraftCategory(nodeKey(selectedCategory))}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove Draft
              </button>
            ) : (
              !selectedCategory.protected && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateCategory(nodeKey(selectedCategory), (c) => ({
                      ...c,
                      delete: !c.delete,
                    }))
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-950/40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {selectedCategory.delete ? "Undo Delete" : "Mark for Purge"}
                </button>
              )
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-400">Category Name</label>
            <input
              type="text"
              value={selectedCategory.name}
              onChange={(e) =>
                onUpdateCategory(nodeKey(selectedCategory), (c) => ({
                  ...c,
                  name: e.target.value,
                }))
              }
              className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white focus:border-brand-500 focus:outline-none"
            />
          </div>

          <OverwriteEditor
            overwrites={selectedCategory.overwrites}
            roles={roles}
            onChange={(next) =>
              onUpdateCategory(nodeKey(selectedCategory), (c) => ({
                ...c,
                overwrites: next,
              }))
            }
          />
        </div>
      )}

      {selectedChannel && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Channel Inspector</h2>
            {selectedChannel.id === null ? (
              <button
                type="button"
                onClick={() => onRemoveDraftChannel(nodeKey(selectedChannel))}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove Draft
              </button>
            ) : (
              !selectedChannel.protected && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateChannel(nodeKey(selectedChannel), (c) => ({
                      ...c,
                      delete: !c.delete,
                    }))
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-950/40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {selectedChannel.delete ? "Undo Delete" : "Mark for Purge"}
                </button>
              )
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-400">Channel Name</label>
              <input
                type="text"
                value={selectedChannel.name}
                onChange={(e) =>
                  onUpdateChannel(nodeKey(selectedChannel), (c) => ({
                    ...c,
                    name: e.target.value,
                  }))
                }
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white focus:border-brand-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Channel Type</label>
              <select
                value={selectedChannel.type}
                disabled={selectedChannel.id !== null}
                onChange={(e) => {
                  const nextType = e.target.value as ChannelType;
                  const nextIsVoice = nextType === "voice" || nextType === "stage";
                  onUpdateChannel(nodeKey(selectedChannel), (c) => ({
                    ...c,
                    type: nextType,
                    topic: nextIsVoice ? null : c.topic,
                    slowmode_delay: nextIsVoice ? 0 : c.slowmode_delay,
                    bitrate: nextIsVoice ? (c.bitrate ?? 64000) : null,
                    user_limit: nextIsVoice ? (c.user_limit ?? 0) : null,
                  }));
                }}
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white disabled:opacity-50"
              >
                <option value="text">Text</option>
                <option value="voice">Voice</option>
                <option value="announcement">Announcement</option>
                <option value="stage">Stage</option>
                <option value="forum">Forum</option>
              </select>
            </div>
          </div>

          {!isVoiceLike ? (
            <>
              <div>
                <label className="mb-1 block text-xs text-slate-400">Topic</label>
                <input
                  type="text"
                  value={selectedChannel.topic ?? ""}
                  onChange={(e) =>
                    onUpdateChannel(nodeKey(selectedChannel), (c) => ({
                      ...c,
                      topic: e.target.value || null,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white focus:border-brand-500 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="inline-flex items-center gap-2 text-slate-300">
                  <input
                    type="checkbox"
                    checked={selectedChannel.nsfw}
                    onChange={(e) =>
                      onUpdateChannel(nodeKey(selectedChannel), (c) => ({
                        ...c,
                        nsfw: e.target.checked,
                      }))
                    }
                  />
                  NSFW
                </label>
                <label className="inline-flex items-center gap-2 text-slate-300">
                  <span>Slowmode (s):</span>
                  <input
                    type="number"
                    min={0}
                    max={21600}
                    value={selectedChannel.slowmode_delay}
                    onChange={(e) =>
                      onUpdateChannel(nodeKey(selectedChannel), (c) => ({
                        ...c,
                        slowmode_delay: Math.min(21600, Math.max(0, Number(e.target.value) || 0)),
                      }))
                    }
                    className="w-20 rounded border border-slate-700 bg-surface-950 px-2 py-1 text-xs text-white"
                  />
                </label>
              </div>
            </>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs text-slate-400">
                <span>Bitrate (bps, 8000–384000)</span>
                <input
                  type="number"
                  min={8000}
                  max={384000}
                  step={1000}
                  value={selectedChannel.bitrate ?? 64000}
                  onChange={(e) => {
                    const parsed = Number(e.target.value);
                    const clamped = Number.isFinite(parsed)
                      ? Math.min(384000, Math.max(8000, Math.trunc(parsed)))
                      : 64000;
                    onUpdateChannel(nodeKey(selectedChannel), (c) => ({
                      ...c,
                      bitrate: clamped,
                    }));
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
                />
              </label>
              <label className="block text-xs text-slate-400">
                <span>User Limit (0 = unlimited, max 99)</span>
                <input
                  type="number"
                  min={0}
                  max={99}
                  value={selectedChannel.user_limit ?? 0}
                  onChange={(e) => {
                    const parsed = Number(e.target.value);
                    const clamped = Number.isFinite(parsed)
                      ? Math.min(99, Math.max(0, Math.trunc(parsed)))
                      : 0;
                    onUpdateChannel(nodeKey(selectedChannel), (c) => ({
                      ...c,
                      user_limit: clamped,
                    }));
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
                />
              </label>
            </div>
          )}

          <OverwriteEditor
            overwrites={selectedChannel.overwrites}
            roles={roles}
            onChange={(next) =>
              onUpdateChannel(nodeKey(selectedChannel), (c) => ({
                ...c,
                overwrites: next,
              }))
            }
          />
        </div>
      )}

      {selectedRole && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Shield className="h-4 w-4 text-brand-400" />
              Role Inspector
            </h2>
            {selectedRole.id === null ? (
              <button
                type="button"
                onClick={() => onRemoveDraftRole(nodeKey(selectedRole))}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove Draft
              </button>
            ) : (
              !selectedRole.is_default &&
              !selectedRole.managed &&
              !selectedRole.protected && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateRole(nodeKey(selectedRole), (r) => ({
                      ...r,
                      delete: !r.delete,
                    }))
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-950/40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {selectedRole.delete ? "Undo Delete" : "Mark for Purge"}
                </button>
              )
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-400">Role Name</label>
              <input
                type="text"
                disabled={selectedRole.is_default || selectedRole.managed}
                value={selectedRole.name}
                onChange={(e) =>
                  onUpdateRole(nodeKey(selectedRole), (r) => ({
                    ...r,
                    name: e.target.value,
                  }))
                }
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white disabled:opacity-50"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Color</label>
              <input
                type="color"
                disabled={selectedRole.is_default || selectedRole.managed}
                value={colorIntToHex(selectedRole.color)}
                onChange={(e) =>
                  onUpdateRole(nodeKey(selectedRole), (r) => ({
                    ...r,
                    color: hexToColorInt(e.target.value),
                  }))
                }
                className="h-9 w-full cursor-pointer rounded-lg border border-slate-700 bg-surface-950 p-1 disabled:opacity-50"
              />
            </div>
          </div>

          <div className="flex gap-5 text-xs text-slate-300">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                disabled={selectedRole.is_default || selectedRole.managed}
                checked={selectedRole.hoist}
                onChange={(e) =>
                  onUpdateRole(nodeKey(selectedRole), (r) => ({
                    ...r,
                    hoist: e.target.checked,
                  }))
                }
              />
              Display separately (Hoist)
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                disabled={selectedRole.is_default || selectedRole.managed}
                checked={selectedRole.mentionable}
                onChange={(e) =>
                  onUpdateRole(nodeKey(selectedRole), (r) => ({
                    ...r,
                    mentionable: e.target.checked,
                  }))
                }
              />
              Mentionable
            </label>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Role Permissions ({countGrantedBits(selectedRole.permissions)}/{PERMISSION_FLAGS.length})
              </h4>
              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={rolePermQuery}
                  onChange={(e) => setRolePermQuery(e.target.value)}
                  placeholder="Search permissions..."
                  className="w-full rounded-lg border border-slate-700 bg-surface-950 py-1.5 pl-8 pr-3 text-xs text-slate-200 placeholder:text-slate-500 focus:border-brand-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setRolePermCategory("all")}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                  rolePermCategory === "all"
                    ? "bg-brand-500/20 text-brand-300 ring-1 ring-brand-500/50"
                    : "border border-slate-800 bg-surface-950 text-slate-400 hover:text-slate-200"
                }`}
              >
                All ({PERMISSION_FLAGS.length})
              </button>
              {PERMISSION_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setRolePermCategory(cat.id)}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                    rolePermCategory === cat.id
                      ? "bg-brand-500/20 text-brand-300 ring-1 ring-brand-500/50"
                      : "border border-slate-800 bg-surface-950 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="max-h-96 space-y-3 overflow-y-auto pr-1">
              {PERMISSION_CATEGORIES.filter(
                (cat) => rolePermCategory === "all" || rolePermCategory === cat.id,
              ).map((cat) => {
                const needle = rolePermQuery.trim().toLowerCase();
                const flags = PERMISSION_FLAGS.filter(
                  (f) =>
                    f.category === cat.id &&
                    (!needle ||
                      f.label.toLowerCase().includes(needle) ||
                      f.description.toLowerCase().includes(needle)),
                );
                if (flags.length === 0) return null;
                return (
                  <div key={cat.id} className="space-y-1.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      {cat.label}
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {flags.map((flag) => {
                        const enabled = hasBit(selectedRole.permissions, flag.bit);
                        return (
                          <label
                            key={flag.key}
                            title={flag.description}
                            className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-800 bg-surface-950/70 px-3 py-2 text-xs"
                          >
                            <span className="text-slate-200">{flag.label}</span>
                            <input
                              type="checkbox"
                              disabled={selectedRole.managed}
                              checked={enabled}
                              onChange={() =>
                                onUpdateRole(nodeKey(selectedRole), (r) => ({
                                  ...r,
                                  permissions: toggleBit(r.permissions, flag.bit),
                                }))
                              }
                            />
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {!selectedCategory && !selectedChannel && !selectedRole && (
        <div className="py-10 text-center text-xs text-slate-500">
          Select any category, channel, or role from the left panel to inspect properties and edit
          BigInt permission overwrites.
        </div>
      )}
    </>
  );
}
