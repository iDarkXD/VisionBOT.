"use client";

import { useState } from "react";
import { Layers, Sparkles, Trash2, X } from "lucide-react";
import { nodeKey } from "@/components/StructureTree";
import {
  PERMISSION_FLAGS,
  grantBits,
  hexToColorInt,
  revokeBits,
} from "@/lib/permissions";
import {
  CATEGORY_DECORATORS,
  CHANNEL_DECORATORS,
  ROLE_DECORATORS,
  UNICODE_FONT_STYLES,
  formatStyledName,
  type UnicodeFontId,
} from "@/lib/textStyles";
import type { CategoryNode, GuildTree } from "@/types/visionbot";

interface BulkActionBarProps {
  tree: GuildTree;
  multiCategoryKeys: Set<string>;
  multiChannelKeys: Set<string>;
  multiRoleKeys: Set<string>;
  onUpdateTree: (updater: (prev: GuildTree) => GuildTree) => void;
  onClearAll: () => void;
  onOpenDesign?: () => void;
}

export function BulkActionBar({
  tree,
  multiCategoryKeys,
  multiChannelKeys,
  multiRoleKeys,
  onUpdateTree,
  onClearAll,
  onOpenDesign,
}: BulkActionBarProps) {
  const [targetCategoryKey, setTargetCategoryKey] = useState<string>("");
  const [bulkSlowmode, setBulkSlowmode] = useState<number>(0);
  const [bulkRoleColor, setBulkRoleColor] = useState<string>("#5865f2");
  const [bulkPermissionKey, setBulkPermissionKey] = useState<string>("SEND_MESSAGES");
  const [quickFont, setQuickFont] = useState<UnicodeFontId>("small_caps");

  const catCount = multiCategoryKeys.size;
  const chCount = multiChannelKeys.size;
  const roleCount = multiRoleKeys.size;
  const totalCount = catCount + chCount + roleCount;

  if (totalCount === 0) {
    return null;
  }

  const activeCategories = tree.categories.filter((c) => !c.delete);

  const handleMoveChannels = () => {
    const destCat: CategoryNode | null =
      targetCategoryKey === "__uncategorized__"
        ? null
        : tree.categories.find((c) => nodeKey(c) === targetCategoryKey) ?? null;
    if (targetCategoryKey === "") return;

    onUpdateTree((prev) => ({
      ...prev,
      channels: prev.channels.map((ch) => {
        if (!multiChannelKeys.has(nodeKey(ch))) return ch;
        return {
          ...ch,
          category_id: destCat ? destCat.id : null,
          category_temp_id: destCat && destCat.id === null ? destCat.temp_id : null,
        };
      }),
    }));
  };

  const handleSetChannelsNsfw = (nsfw: boolean) => {
    onUpdateTree((prev) => ({
      ...prev,
      channels: prev.channels.map((ch) =>
        multiChannelKeys.has(nodeKey(ch)) ? { ...ch, nsfw } : ch,
      ),
    }));
  };

  const handleApplySlowmode = () => {
    const clamped = Math.max(0, Math.min(21600, Number(bulkSlowmode) || 0));
    onUpdateTree((prev) => ({
      ...prev,
      channels: prev.channels.map((ch) =>
        multiChannelKeys.has(nodeKey(ch)) && ch.type !== "voice" && ch.type !== "stage"
          ? { ...ch, slowmode_delay: clamped }
          : ch,
      ),
    }));
  };

  const handleBulkRoleColor = () => {
    const color = hexToColorInt(bulkRoleColor);
    onUpdateTree((prev) => ({
      ...prev,
      roles: prev.roles.map((r) =>
        multiRoleKeys.has(nodeKey(r)) && !r.is_default && !r.managed ? { ...r, color } : r,
      ),
    }));
  };

  const handleBulkRoleHoist = (hoist: boolean) => {
    onUpdateTree((prev) => ({
      ...prev,
      roles: prev.roles.map((r) =>
        multiRoleKeys.has(nodeKey(r)) && !r.is_default && !r.managed ? { ...r, hoist } : r,
      ),
    }));
  };

  const handleBulkRolePermission = (mode: "grant" | "revoke") => {
    const flag = PERMISSION_FLAGS.find((f) => f.key === bulkPermissionKey);
    if (!flag) return;
    onUpdateTree((prev) => ({
      ...prev,
      roles: prev.roles.map((r) => {
        if (!multiRoleKeys.has(nodeKey(r)) || r.managed) return r;
        const permissions =
          mode === "grant"
            ? grantBits(r.permissions, [flag.bit])
            : revokeBits(r.permissions, [flag.bit]);
        return { ...r, permissions };
      }),
    }));
  };

  const handleQuickStyleSelected = () => {
    onUpdateTree((prev) => ({
      ...prev,
      categories: prev.categories.map((c) =>
        multiCategoryKeys.has(nodeKey(c))
          ? {
              ...c,
              name: formatStyledName(c.name, {
                font: quickFont,
                decoratorId: "none",
                decorators: CATEGORY_DECORATORS,
              }),
            }
          : c,
      ),
      channels: prev.channels.map((ch) =>
        multiChannelKeys.has(nodeKey(ch))
          ? {
              ...ch,
              name: formatStyledName(ch.name, {
                font: quickFont,
                decoratorId: "none",
                decorators: CHANNEL_DECORATORS,
              }),
            }
          : ch,
      ),
      roles: prev.roles.map((r) =>
        multiRoleKeys.has(nodeKey(r)) && !r.is_default && !r.managed
          ? {
              ...r,
              name: formatStyledName(r.name, {
                font: quickFont,
                decoratorId: "none",
                decorators: ROLE_DECORATORS,
              }),
            }
          : r,
      ),
    }));
  };

  const handleBulkToggleDelete = (markDelete: boolean) => {
    onUpdateTree((prev) => ({
      ...prev,
      categories: prev.categories.flatMap((c) => {
        if (!multiCategoryKeys.has(nodeKey(c))) return [c];
        if (c.id === null && markDelete) return [];
        if (c.protected) return [c];
        return [{ ...c, delete: markDelete }];
      }),
      channels: prev.channels.flatMap((ch) => {
        if (!multiChannelKeys.has(nodeKey(ch))) return [ch];
        if (ch.id === null && markDelete) return [];
        if (ch.protected) return [ch];
        return [{ ...ch, delete: markDelete }];
      }),
      roles: prev.roles.flatMap((r) => {
        if (!multiRoleKeys.has(nodeKey(r))) return [r];
        if (r.id === null && markDelete) return [];
        if (r.protected || r.is_default || r.managed) return [r];
        return [{ ...r, delete: markDelete }];
      }),
    }));
    if (markDelete) {
      onClearAll();
    }
  };

  return (
    <div className="rounded-xl border border-indigo-500/40 bg-indigo-950/30 p-3.5 shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-500/20 pb-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-200">
            <Layers className="h-4 w-4 text-indigo-400" />
            Bulk Selection:
          </span>
          {catCount > 0 && (
            <span className="rounded-md bg-indigo-500/20 px-2 py-0.5 text-[11px] text-indigo-200">
              {catCount} categor{catCount === 1 ? "y" : "ies"}
            </span>
          )}
          {chCount > 0 && (
            <span className="rounded-md bg-sky-500/20 px-2 py-0.5 text-[11px] text-sky-200">
              {chCount} channel{chCount === 1 ? "" : "s"}
            </span>
          )}
          {roleCount > 0 && (
            <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-[11px] text-emerald-200">
              {roleCount} role{roleCount === 1 ? "" : "s"}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={quickFont}
            onChange={(e) => setQuickFont(e.target.value as UnicodeFontId)}
            aria-label="Quick Unicode style"
            className="rounded-lg border border-slate-700 bg-surface-950 px-2 py-1 text-[11px] text-slate-200"
          >
            {UNICODE_FONT_STYLES.map((font) => (
              <option key={font.id} value={font.id}>
                {font.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleQuickStyleSelected}
            className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/20 px-2.5 py-1 text-[11px] font-medium text-indigo-200 hover:bg-indigo-500/30"
          >
            <Sparkles className="h-3 w-3" />
            Apply Font
          </button>
          {onOpenDesign && (
            <button
              type="button"
              onClick={onOpenDesign}
              className="rounded-lg border border-slate-700 bg-surface-900 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-surface-800"
            >
              Open Design Studio
            </button>
          )}
          <button
            type="button"
            onClick={() => handleBulkToggleDelete(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-[11px] text-rose-200 hover:bg-rose-500/25"
          >
            <Trash2 className="h-3 w-3" />
            Purge Selected
          </button>
          <button
            type="button"
            onClick={onClearAll}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-slate-400 hover:text-white"
          >
            <X className="h-3 w-3" />
            Clear
          </button>
        </div>
      </div>

      {chCount > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Channels:
          </span>
          <select
            value={targetCategoryKey}
            onChange={(e) => setTargetCategoryKey(e.target.value)}
            className="rounded-lg border border-slate-700 bg-surface-950 px-2 py-1 text-[11px] text-slate-200"
          >
            <option value="">Move to category...</option>
            <option value="__uncategorized__">Uncategorized</option>
            {activeCategories.map((cat) => (
              <option key={nodeKey(cat)} value={nodeKey(cat)}>
                {cat.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!targetCategoryKey}
            onClick={handleMoveChannels}
            className="rounded-lg border border-slate-700 bg-surface-800 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-surface-700 disabled:opacity-40"
          >
            Move
          </button>
          <button
            type="button"
            onClick={() => handleSetChannelsNsfw(true)}
            className="rounded-lg border border-slate-700 bg-surface-800 px-2 py-1 text-[11px] text-slate-200 hover:bg-surface-700"
          >
            NSFW On
          </button>
          <button
            type="button"
            onClick={() => handleSetChannelsNsfw(false)}
            className="rounded-lg border border-slate-700 bg-surface-800 px-2 py-1 text-[11px] text-slate-200 hover:bg-surface-700"
          >
            NSFW Off
          </button>
          <div className="inline-flex items-center gap-1">
            <input
              type="number"
              min={0}
              max={21600}
              value={bulkSlowmode}
              onChange={(e) => setBulkSlowmode(Number(e.target.value))}
              className="w-16 rounded-lg border border-slate-700 bg-surface-950 px-2 py-1 text-[11px] text-white"
            />
            <button
              type="button"
              onClick={handleApplySlowmode}
              className="rounded-lg border border-slate-700 bg-surface-800 px-2 py-1 text-[11px] text-slate-200 hover:bg-surface-700"
            >
              Set Slowmode (s)
            </button>
          </div>
        </div>
      )}

      {roleCount > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Roles:
          </span>
          <input
            type="color"
            value={bulkRoleColor}
            onChange={(e) => setBulkRoleColor(e.target.value)}
            className="h-7 w-9 cursor-pointer rounded border border-slate-700 bg-surface-950 p-0.5"
          />
          <button
            type="button"
            onClick={handleBulkRoleColor}
            className="rounded-lg border border-slate-700 bg-surface-800 px-2 py-1 text-[11px] text-slate-200 hover:bg-surface-700"
          >
            Set Color
          </button>
          <button
            type="button"
            onClick={() => handleBulkRoleHoist(true)}
            className="rounded-lg border border-slate-700 bg-surface-800 px-2 py-1 text-[11px] text-slate-200 hover:bg-surface-700"
          >
            Hoist On
          </button>
          <button
            type="button"
            onClick={() => handleBulkRoleHoist(false)}
            className="rounded-lg border border-slate-700 bg-surface-800 px-2 py-1 text-[11px] text-slate-200 hover:bg-surface-700"
          >
            Hoist Off
          </button>
          <select
            value={bulkPermissionKey}
            onChange={(e) => setBulkPermissionKey(e.target.value)}
            className="rounded-lg border border-slate-700 bg-surface-950 px-2 py-1 text-[11px] text-slate-200"
          >
            {PERMISSION_FLAGS.map((flag) => (
              <option key={flag.key} value={flag.key}>
                {flag.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => handleBulkRolePermission("grant")}
            className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2 py-1 text-[11px] text-emerald-200 hover:bg-emerald-500/25"
          >
            Grant
          </button>
          <button
            type="button"
            onClick={() => handleBulkRolePermission("revoke")}
            className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-2 py-1 text-[11px] text-rose-200 hover:bg-rose-500/25"
          >
            Revoke
          </button>
        </div>
      )}
    </div>
  );
}
