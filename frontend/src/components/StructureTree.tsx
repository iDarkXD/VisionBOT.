"use client";

import {
  Folder,
  GripVertical,
  Hash,
  Lock,
  Megaphone,
  MessageSquare,
  Plus,
  Radio,
  Volume2,
} from "lucide-react";
import { colorIntToHex } from "@/lib/permissions";
import type { CategoryNode, ChannelNode, ChannelType, GuildTree, RoleNode } from "@/types/visionbot";

export type Selection =
  | { kind: "category"; key: string }
  | { kind: "channel"; key: string }
  | { kind: "role"; key: string }
  | null;

export type DragPayload =
  | { kind: "category"; key: string }
  | { kind: "channel"; key: string }
  | { kind: "role"; key: string };

export function nodeKey(node: { id: string | null; temp_id: string | null }): string {
  return node.id ?? node.temp_id ?? "";
}

function ChannelIcon({ type }: { type: ChannelType }) {
  switch (type) {
    case "voice":
      return <Volume2 className="h-3.5 w-3.5 text-emerald-400" />;
    case "announcement":
      return <Megaphone className="h-3.5 w-3.5 text-amber-400" />;
    case "stage":
      return <Radio className="h-3.5 w-3.5 text-fuchsia-400" />;
    case "forum":
      return <MessageSquare className="h-3.5 w-3.5 text-sky-400" />;
    default:
      return <Hash className="h-3.5 w-3.5 text-slate-400" />;
  }
}

interface StructureTreeProps {
  mode: "structure" | "roles";
  tree: GuildTree;
  selection: Selection;
  dragged: DragPayload | null;
  multiCategoryKeys: Set<string>;
  multiChannelKeys: Set<string>;
  multiRoleKeys: Set<string>;
  onSelect: (sel: Selection) => void;
  onToggleMultiSelect: (kind: "category" | "channel" | "role", key: string) => void;
  onSelectAllKind: (kind: "category" | "channel" | "role") => void;
  onClearMultiSelect: (kind?: "category" | "channel" | "role") => void;
  onDragStart: (payload: DragPayload) => void;
  onDragEnd: () => void;
  onAddCategory: () => void;
  onAddChannel: (category: CategoryNode | null) => void;
  onAddRole: () => void;
  onDropCategoryOnCategory: (sourceKey: string, targetKey: string) => void;
  onDropChannelOnCategory: (channelKey: string, targetCategory: CategoryNode | null) => void;
  onDropChannelOnChannel: (sourceKey: string, targetKey: string) => void;
  onDropRoleOnRole: (sourceKey: string, targetKey: string) => void;
}

export function StructureTree({
  mode,
  tree,
  selection,
  dragged,
  multiCategoryKeys,
  multiChannelKeys,
  multiRoleKeys,
  onSelect,
  onToggleMultiSelect,
  onSelectAllKind,
  onClearMultiSelect,
  onDragStart,
  onDragEnd,
  onAddCategory,
  onAddChannel,
  onAddRole,
  onDropCategoryOnCategory,
  onDropChannelOnCategory,
  onDropChannelOnChannel,
  onDropRoleOnRole,
}: StructureTreeProps) {
  const uncategorizedChannels = tree.channels.filter(
    (ch) => ch.category_id === null && ch.category_temp_id === null,
  );
  const rolesDesc: RoleNode[] = [...tree.roles].sort((a, b) => b.position - a.position);

  if (mode === "roles") {
    return (
      <div className="space-y-3 rounded-xl border border-slate-800 bg-surface-900 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Role Hierarchy (Drag to Reorder)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                multiRoleKeys.size > 0 ? onClearMultiSelect("role") : onSelectAllKind("role")
              }
              className="rounded-lg border border-slate-700 bg-surface-950 px-2 py-1 text-[11px] text-slate-300 hover:bg-surface-800"
            >
              {multiRoleKeys.size > 0 ? `Clear (${multiRoleKeys.size})` : "Select All"}
            </button>
            <button
              type="button"
              onClick={onAddRole}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-surface-800 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-surface-700"
            >
              <Plus className="h-3 w-3" />
              Role
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          {rolesDesc.map((role) => {
            const rKey = nodeKey(role);
            const isSelected = selection?.kind === "role" && selection.key === rKey;
            const isChecked = multiRoleKeys.has(rKey);
            return (
              <div
                key={rKey}
                draggable={!role.is_default && !role.managed && !role.protected}
                onDragStart={() => onDragStart({ kind: "role", key: rKey })}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.stopPropagation();
                  if (dragged?.kind === "role") {
                    onDropRoleOnRole(dragged.key, rKey);
                    onDragEnd();
                  }
                }}
                onClick={() => onSelect({ kind: "role", key: rKey })}
                className={`flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-xs ${
                  isSelected
                    ? "bg-brand-500/20 text-white ring-1 ring-brand-500/60"
                    : isChecked
                      ? "bg-indigo-500/15 text-slate-100 ring-1 ring-indigo-500/40"
                      : "bg-surface-950/70 text-slate-300 hover:bg-surface-800"
                } ${role.delete ? "line-through opacity-50" : ""}`}
              >
                <div className="flex items-center gap-2">
                  {!role.is_default && !role.managed && (
                    <input
                      type="checkbox"
                      aria-label={`Select role ${role.name}`}
                      checked={isChecked}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => onToggleMultiSelect("role", rKey)}
                      className="h-3.5 w-3.5 rounded border-slate-600 bg-surface-950"
                    />
                  )}
                  {role.is_default ? (
                    <Lock className="h-3.5 w-3.5 text-slate-600" />
                  ) : (
                    <GripVertical className="h-3.5 w-3.5 cursor-grab text-slate-600" />
                  )}
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: colorIntToHex(role.color || 0x94a3b8) }}
                  />
                  <span className="font-medium">{role.name}</span>
                </div>
                <div className="flex items-center gap-1.5 text-[10px] text-slate-500">
                  <span>pos:{role.position}</span>
                  {role.id === null && (
                    <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300">
                      new
                    </span>
                  )}
                  {role.managed && (
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-400">
                      managed
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-xl border border-slate-800 bg-surface-900 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Drag &amp; Drop Tree
        </span>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() =>
              multiChannelKeys.size > 0
                ? onClearMultiSelect("channel")
                : onSelectAllKind("channel")
            }
            className="rounded-lg border border-slate-700 bg-surface-950 px-2 py-1 text-[11px] text-slate-300 hover:bg-surface-800"
          >
            {multiChannelKeys.size > 0
              ? `Clear Ch (${multiChannelKeys.size})`
              : "All Channels"}
          </button>
          <button
            type="button"
            onClick={() =>
              multiCategoryKeys.size > 0
                ? onClearMultiSelect("category")
                : onSelectAllKind("category")
            }
            className="rounded-lg border border-slate-700 bg-surface-950 px-2 py-1 text-[11px] text-slate-300 hover:bg-surface-800"
          >
            {multiCategoryKeys.size > 0
              ? `Clear Cat (${multiCategoryKeys.size})`
              : "All Cats"}
          </button>
          <button
            type="button"
            onClick={onAddCategory}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-surface-800 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-surface-700"
          >
            <Plus className="h-3 w-3" />
            Category
          </button>
          <button
            type="button"
            onClick={() => onAddChannel(null)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-surface-800 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-surface-700"
          >
            <Plus className="h-3 w-3" />
            Channel
          </button>
        </div>
      </div>

      {/* Uncategorized dropzone */}
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={() => {
          if (dragged?.kind === "channel") {
            onDropChannelOnCategory(dragged.key, null);
            onDragEnd();
          }
        }}
        className="space-y-1 rounded-lg border border-dashed border-slate-800 p-2"
      >
        <p className="px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          Uncategorized
        </p>
        {uncategorizedChannels.map((ch: ChannelNode) => {
          const key = nodeKey(ch);
          const isSelected = selection?.kind === "channel" && selection.key === key;
          const isChecked = multiChannelKeys.has(key);
          return (
            <div
              key={key}
              draggable
              onDragStart={() => onDragStart({ kind: "channel", key })}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.stopPropagation();
                if (dragged?.kind === "channel") {
                  onDropChannelOnChannel(dragged.key, key);
                  onDragEnd();
                }
              }}
              onClick={() => onSelect({ kind: "channel", key })}
              className={`flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition ${
                isSelected
                  ? "bg-brand-500/20 text-white ring-1 ring-brand-500/60"
                  : isChecked
                    ? "bg-indigo-500/15 text-slate-100 ring-1 ring-indigo-500/40"
                    : "bg-surface-950/60 text-slate-300 hover:bg-surface-800"
              } ${ch.delete ? "line-through opacity-50" : ""}`}
            >
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  aria-label={`Select channel ${ch.name}`}
                  checked={isChecked}
                  onClick={(e) => e.stopPropagation()}
                  onChange={() => onToggleMultiSelect("channel", key)}
                  className="h-3.5 w-3.5 rounded border-slate-600 bg-surface-950"
                />
                <GripVertical className="h-3.5 w-3.5 cursor-grab text-slate-600" />
                <ChannelIcon type={ch.type} />
                <span>{ch.name}</span>
              </div>
              {ch.id === null && (
                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                  new
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Categories + nested channels */}
      <div className="space-y-2.5">
        {tree.categories.map((cat) => {
          const catKey = nodeKey(cat);
          const isCatSelected = selection?.kind === "category" && selection.key === catKey;
          const isCatChecked = multiCategoryKeys.has(catKey);
          const childChannels = tree.channels.filter(
            (ch) =>
              (cat.id !== null && ch.category_id === cat.id) ||
              (cat.id === null && ch.category_temp_id === cat.temp_id),
          );

          return (
            <div
              key={catKey}
              draggable
              onDragStart={() => onDragStart({ kind: "category", key: catKey })}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.stopPropagation();
                if (dragged?.kind === "category") {
                  onDropCategoryOnCategory(dragged.key, catKey);
                } else if (dragged?.kind === "channel") {
                  onDropChannelOnCategory(dragged.key, cat);
                }
                onDragEnd();
              }}
              className={`rounded-lg border p-2 ${
                isCatChecked
                  ? "border-indigo-500/50 bg-indigo-950/20"
                  : "border-slate-800 bg-surface-950/70"
              } ${cat.delete ? "opacity-50" : ""}`}
            >
              <div
                onClick={() => onSelect({ kind: "category", key: catKey })}
                className={`mb-1.5 flex cursor-pointer items-center justify-between rounded px-2 py-1 text-xs font-semibold ${
                  isCatSelected
                    ? "bg-brand-500/20 text-white"
                    : "text-slate-200 hover:bg-surface-800"
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    aria-label={`Select category ${cat.name}`}
                    checked={isCatChecked}
                    onClick={(e) => e.stopPropagation()}
                    onChange={() => onToggleMultiSelect("category", catKey)}
                    className="h-3.5 w-3.5 rounded border-slate-600 bg-surface-950"
                  />
                  <GripVertical className="h-3.5 w-3.5 cursor-grab text-slate-600" />
                  <Folder className="h-3.5 w-3.5 text-brand-400" />
                  <span className={cat.delete ? "line-through" : ""}>{cat.name}</span>
                  {cat.id === null && (
                    <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-normal text-emerald-300">
                      new
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onAddChannel(cat);
                  }}
                  className="rounded p-0.5 text-slate-400 hover:bg-surface-700 hover:text-white"
                  title="Add channel to category"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="space-y-1 pl-4">
                {childChannels.map((ch) => {
                  const chKey = nodeKey(ch);
                  const isChSelected = selection?.kind === "channel" && selection.key === chKey;
                  const isChChecked = multiChannelKeys.has(chKey);
                  return (
                    <div
                      key={chKey}
                      draggable
                      onDragStart={(e) => {
                        e.stopPropagation();
                        onDragStart({ kind: "channel", key: chKey });
                      }}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.stopPropagation();
                        if (dragged?.kind === "channel") {
                          onDropChannelOnChannel(dragged.key, chKey);
                          onDragEnd();
                        }
                      }}
                      onClick={() => onSelect({ kind: "channel", key: chKey })}
                      className={`flex cursor-pointer items-center justify-between rounded px-2 py-1.5 text-xs ${
                        isChSelected
                          ? "bg-brand-500/20 text-white ring-1 ring-brand-500/60"
                          : isChChecked
                            ? "bg-indigo-500/15 text-slate-100 ring-1 ring-indigo-500/40"
                            : "text-slate-300 hover:bg-surface-800"
                      } ${ch.delete ? "line-through opacity-50" : ""}`}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          aria-label={`Select channel ${ch.name}`}
                          checked={isChChecked}
                          onClick={(e) => e.stopPropagation()}
                          onChange={() => onToggleMultiSelect("channel", chKey)}
                          className="h-3.5 w-3.5 rounded border-slate-600 bg-surface-950"
                        />
                        <GripVertical className="h-3 w-3 cursor-grab text-slate-600" />
                        <ChannelIcon type={ch.type} />
                        <span>{ch.name}</span>
                      </div>
                      {ch.id === null && (
                        <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                          new
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
