"use client";

import { useState } from "react";
import { ShieldAlert, Plus, Search, Trash2 } from "lucide-react";
import {
  OVERWRITE_PERMISSION_FLAGS,
  PERMISSION_CATEGORIES,
  getOverwriteState,
  setOverwriteState,
  type OverwriteState,
} from "@/lib/permissions";
import type { PermissionOverwriteNode, RoleNode } from "@/types/visionbot";

interface OverwriteEditorProps {
  overwrites: PermissionOverwriteNode[];
  roles: RoleNode[];
  onChange: (next: PermissionOverwriteNode[]) => void;
}

function overwriteKey(ow: PermissionOverwriteNode): string {
  return `${ow.target_type}:${ow.target_id ?? ow.target_temp_id ?? ""}`;
}

export function OverwriteEditor({ overwrites, roles, onChange }: OverwriteEditorProps) {
  const [selectedRoleKey, setSelectedRoleKey] = useState<string>("");
  const [permQuery, setPermQuery] = useState("");

  const activeRoles = roles.filter((r) => !r.delete);
  const existingKeys = new Set(overwrites.map(overwriteKey));

  const availableRoles = activeRoles.filter((role) => {
    const key = `role:${role.id ?? role.temp_id ?? ""}`;
    return !existingKeys.has(key);
  });

  const handleAddRoleOverwrite = () => {
    const role = activeRoles.find((r) => (r.id ?? r.temp_id) === selectedRoleKey);
    if (!role) return;

    const newOverwrite: PermissionOverwriteNode = {
      target_type: "role",
      target_id: role.id,
      target_temp_id: role.id === null ? role.temp_id : null,
      allow: "0",
      deny: "0",
    };
    onChange([...overwrites, newOverwrite]);
    setSelectedRoleKey("");
  };

  const handleRemoveOverwrite = (index: number) => {
    onChange(overwrites.filter((_, idx) => idx !== index));
  };

  const handleStateChange = (index: number, bit: bigint, state: OverwriteState) => {
    const updated = overwrites.map((ow, idx) => {
      if (idx !== index) return ow;
      const next = setOverwriteState(ow.allow, ow.deny, bit, state);
      return { ...ow, allow: next.allow, deny: next.deny };
    });
    onChange(updated);
  };

  const resolveLabel = (ow: PermissionOverwriteNode): string => {
    if (ow.target_type === "member") {
      return `Member ${ow.target_id ?? "unknown"}`;
    }
    const role = roles.find(
      (r) =>
        (ow.target_id !== null && r.id === ow.target_id) ||
        (ow.target_temp_id !== null && r.temp_id === ow.target_temp_id),
    );
    return role ? `@${role.name}` : `Role ${ow.target_id ?? ow.target_temp_id ?? "unknown"}`;
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
          <ShieldAlert className="h-3.5 w-3.5 text-brand-400" />
          Permission Overwrites (BigInt)
        </h4>
      </div>

      <div className="flex gap-2">
        <select
          value={selectedRoleKey}
          onChange={(e) => setSelectedRoleKey(e.target.value)}
          className="flex-1 rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1.5 text-xs text-slate-200 focus:border-brand-500 focus:outline-none"
        >
          <option value="">Add role overwrite...</option>
          {availableRoles.map((role) => {
            const key = role.id ?? role.temp_id ?? "";
            return (
              <option key={key} value={key}>
                {role.name} {role.id === null ? "(new)" : ""}
              </option>
            );
          })}
        </select>
        <button
          type="button"
          onClick={handleAddRoleOverwrite}
          disabled={!selectedRoleKey}
          className="inline-flex items-center gap-1 rounded-lg bg-brand-500 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-brand-400 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" />
          Add
        </button>
      </div>

      {overwrites.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-800 p-3 text-center text-xs text-slate-500">
          No explicit permission overwrites configured.
        </p>
      ) : (
        <div className="space-y-3">
          {overwrites.map((ow, index) => (
            <div
              key={overwriteKey(ow)}
              className="rounded-lg border border-slate-800 bg-surface-950/80 p-3"
            >
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200">{resolveLabel(ow)}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveOverwrite(index)}
                  className="text-slate-500 hover:text-rose-400"
                  title="Remove overwrite"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="mb-2 flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    value={permQuery}
                    onChange={(e) => setPermQuery(e.target.value)}
                    placeholder="Filter overwrite permissions..."
                    className="w-full rounded border border-slate-800 bg-surface-900 py-1 pl-6 pr-2 text-[11px] text-slate-200 placeholder:text-slate-500 focus:border-brand-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
                {PERMISSION_CATEGORIES.map((cat) => {
                  const needle = permQuery.trim().toLowerCase();
                  const flags = OVERWRITE_PERMISSION_FLAGS.filter(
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
                      {flags.map((flag) => {
                        const current = getOverwriteState(ow.allow, ow.deny, flag.bit);
                        return (
                          <div
                            key={flag.key}
                            className="flex items-center justify-between gap-2 text-[11px]"
                            title={flag.description}
                          >
                            <span className="text-slate-300">{flag.label}</span>
                            <div className="inline-flex overflow-hidden rounded border border-slate-700">
                              {(["deny", "inherit", "allow"] as const).map((state) => (
                                <button
                                  key={state}
                                  type="button"
                                  onClick={() => handleStateChange(index, flag.bit, state)}
                                  className={`px-2 py-0.5 uppercase transition ${
                                    current === state
                                      ? state === "allow"
                                        ? "bg-emerald-600 text-white"
                                        : state === "deny"
                                          ? "bg-rose-600 text-white"
                                          : "bg-slate-600 text-white"
                                      : "bg-surface-900 text-slate-400 hover:bg-surface-800"
                                  }`}
                                >
                                  {state === "inherit" ? "/" : state === "allow" ? "✓" : "✕"}
                                </button>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
