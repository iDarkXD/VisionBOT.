"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Folder,
  GripVertical,
  Hash,
  Volume2,
  Megaphone,
  Radio,
  MessageSquare,
  Plus,
  Rocket,
  RotateCcw,
  RefreshCw,
  Shield,
  Trash2,
  Lock,
} from "lucide-react";
import {
  ApiClientError,
  deployGuildTree,
  fetchGuildSnapshots,
  fetchGuildTree,
  rollbackGuildSnapshot,
} from "@/lib/api";
import {
  PERMISSION_FLAGS,
  colorIntToHex,
  hasBit,
  hexToColorInt,
  toggleBit,
} from "@/lib/permissions";
import { DeployConsole } from "@/components/DeployConsole";
import { OverwriteEditor } from "@/components/OverwriteEditor";
import { SnapshotHistory } from "@/components/SnapshotHistory";
import type {
  CategoryNode,
  ChannelNode,
  ChannelType,
  GuildTree,
  ReconcileEvent,
  RoleNode,
  SnapshotSummary,
} from "@/types/visionbot";

interface GuildWorkspaceProps {
  initialTree: GuildTree;
  initialSnapshots: SnapshotSummary[];
  backendToken: string;
}

type Selection =
  | { kind: "category"; key: string }
  | { kind: "channel"; key: string }
  | { kind: "role"; key: string }
  | null;

type DragPayload =
  | { kind: "category"; key: string }
  | { kind: "channel"; key: string }
  | { kind: "role"; key: string };

function nodeKey(node: { id: string | null; temp_id: string | null }): string {
  return node.id ?? node.temp_id ?? "";
}

function makeTempId(prefix: string): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${random}`;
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

export function GuildWorkspace({
  initialTree,
  initialSnapshots,
  backendToken,
}: GuildWorkspaceProps) {
  const [tree, setTree] = useState<GuildTree>(initialTree);
  const [baseline, setBaseline] = useState<GuildTree>(initialTree);
  const [snapshots, setSnapshots] = useState<SnapshotSummary[]>(initialSnapshots);
  const [selection, setSelection] = useState<Selection>(null);
  const [activeTab, setActiveTab] = useState<"structure" | "roles">("structure");
  const [dragged, setDragged] = useState<DragPayload | null>(null);

  const [deployLabel, setDeployLabel] = useState("");
  const [deploying, setDeploying] = useState(false);
  const [busySnapshotId, setBusySnapshotId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "error" | "info"; text: string } | null>(null);
  const [activeJob, setActiveJob] = useState<{ jobId: string; wsUrl: string } | null>(null);
  const [awaitingJob, setAwaitingJob] = useState(false);

  const isDirty = JSON.stringify(tree) !== JSON.stringify(baseline);
  const controlsLocked = deploying || busySnapshotId !== null || refreshing || awaitingJob;

  const refreshLiveState = useCallback(async () => {
    setRefreshing(true);
    try {
      const [latestTree, latestSnapshots] = await Promise.all([
        fetchGuildTree(tree.guild_id, backendToken),
        fetchGuildSnapshots(tree.guild_id, backendToken),
      ]);
      setTree(latestTree);
      setBaseline(latestTree);
      setSnapshots(latestSnapshots);
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof ApiClientError ? err.message : "Failed to refresh guild state.",
      });
    } finally {
      setRefreshing(false);
    }
  }, [tree.guild_id, backendToken]);

  const handleJobComplete = useCallback((event: ReconcileEvent) => {
    setAwaitingJob(false);
    if (event.level === "success") {
      setFeedback({ kind: "info", text: event.message });
      void refreshLiveState();
    } else {
      setFeedback({ kind: "error", text: event.message });
    }
  }, [refreshLiveState]);

  const handleDeploy = async () => {
    setDeploying(true);
    setFeedback(null);
    try {
      const accepted = await deployGuildTree(
        tree.guild_id,
        tree,
        backendToken,
        deployLabel.trim() || undefined,
      );
      setActiveJob({ jobId: accepted.job_id, wsUrl: accepted.ws_url });
      setAwaitingJob(true);
      setDeployLabel("");
      setFeedback({
        kind: "info",
        text: `Deployment queued (job ${accepted.job_id.slice(0, 10)}). Pre-deploy backup saved.`,
      });
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof ApiClientError ? err.message : "Deployment request failed.",
      });
    } finally {
      setDeploying(false);
    }
  };

  const handleRollback = async (snapshotId: string) => {
    setBusySnapshotId(snapshotId);
    setFeedback(null);
    try {
      const accepted = await rollbackGuildSnapshot(tree.guild_id, snapshotId, backendToken);
      setActiveJob({ jobId: accepted.job_id, wsUrl: accepted.ws_url });
      setAwaitingJob(true);
      setFeedback({
        kind: "info",
        text: `Rollback queued (job ${accepted.job_id.slice(0, 10)}). Streaming live progress.`,
      });
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof ApiClientError ? err.message : "Rollback request failed.",
      });
    } finally {
      setBusySnapshotId(null);
    }
  };

  // --- Mutations: Categories ---
  const addCategory = () => {
    const tempId = makeTempId("cat");
    const nextPos = tree.categories.length;
    const created: CategoryNode = {
      id: null,
      temp_id: tempId,
      name: "New Category",
      position: nextPos,
      overwrites: [],
      protected: false,
      delete: false,
    };
    setTree((prev) => ({ ...prev, categories: [...prev.categories, created] }));
    setSelection({ kind: "category", key: tempId });
  };

  const updateCategory = (key: string, updater: (c: CategoryNode) => CategoryNode) => {
    setTree((prev) => ({
      ...prev,
      categories: prev.categories.map((c) => (nodeKey(c) === key ? updater(c) : c)),
    }));
  };

  const dropCategoryOnCategory = (sourceKey: string, targetKey: string) => {
    if (sourceKey === targetKey) return;
    setTree((prev) => {
      const list = [...prev.categories];
      const fromIdx = list.findIndex((c) => nodeKey(c) === sourceKey);
      const toIdx = list.findIndex((c) => nodeKey(c) === targetKey);
      if (fromIdx === -1 || toIdx === -1) return prev;
      const [moved] = list.splice(fromIdx, 1);
      list.splice(toIdx, 0, moved);
      return {
        ...prev,
        categories: list.map((c, idx) => ({ ...c, position: idx })),
      };
    });
  };

  // --- Mutations: Channels ---
  const addChannel = (category: CategoryNode | null) => {
    const tempId = makeTempId("ch");
    const created: ChannelNode = {
      id: null,
      temp_id: tempId,
      name: "new-channel",
      type: "text",
      position: tree.channels.length,
      category_id: category?.id ?? null,
      category_temp_id: category && category.id === null ? category.temp_id : null,
      topic: null,
      nsfw: false,
      slowmode_delay: 0,
      bitrate: null,
      user_limit: null,
      overwrites: [],
      protected: false,
      delete: false,
    };
    setTree((prev) => ({ ...prev, channels: [...prev.channels, created] }));
    setSelection({ kind: "channel", key: tempId });
  };

  const updateChannel = (key: string, updater: (ch: ChannelNode) => ChannelNode) => {
    setTree((prev) => ({
      ...prev,
      channels: prev.channels.map((ch) => (nodeKey(ch) === key ? updater(ch) : ch)),
    }));
  };

  const dropChannelOnCategory = (channelKey: string, targetCategory: CategoryNode | null) => {
    setTree((prev) => {
      const updated = prev.channels.map((ch) => {
        if (nodeKey(ch) !== channelKey) return ch;
        return {
          ...ch,
          category_id: targetCategory?.id ?? null,
          category_temp_id:
            targetCategory && targetCategory.id === null ? targetCategory.temp_id : null,
        };
      });
      return {
        ...prev,
        channels: updated.map((ch, idx) => ({ ...ch, position: idx })),
      };
    });
  };

  const dropChannelOnChannel = (sourceKey: string, targetKey: string) => {
    if (sourceKey === targetKey) return;
    setTree((prev) => {
      const list = [...prev.channels];
      const fromIdx = list.findIndex((c) => nodeKey(c) === sourceKey);
      const toIdx = list.findIndex((c) => nodeKey(c) === targetKey);
      if (fromIdx === -1 || toIdx === -1) return prev;
      const target = list[toIdx];
      const [moved] = list.splice(fromIdx, 1);
      const reassigned: ChannelNode = {
        ...moved,
        category_id: target.category_id,
        category_temp_id: target.category_temp_id,
      };
      list.splice(toIdx, 0, reassigned);
      return {
        ...prev,
        channels: list.map((c, idx) => ({ ...c, position: idx })),
      };
    });
  };

  // --- Mutations: Roles ---
  const addRole = () => {
    const tempId = makeTempId("role");
    const created: RoleNode = {
      id: null,
      temp_id: tempId,
      name: "New Role",
      color: 0x5865f2,
      permissions: "0",
      hoist: false,
      mentionable: false,
      position: 1,
      is_default: false,
      managed: false,
      protected: false,
      delete: false,
    };
    setTree((prev) => ({ ...prev, roles: [...prev.roles, created] }));
    setSelection({ kind: "role", key: tempId });
  };

  const updateRole = (key: string, updater: (r: RoleNode) => RoleNode) => {
    setTree((prev) => ({
      ...prev,
      roles: prev.roles.map((r) => (nodeKey(r) === key ? updater(r) : r)),
    }));
  };

  const dropRoleOnRole = (sourceKey: string, targetKey: string) => {
    if (sourceKey === targetKey) return;
    setTree((prev) => {
      const eligible = prev.roles
        .filter((role) => !role.is_default && !role.managed && !role.protected)
        .sort((a, b) => b.position - a.position);
      const positions = eligible.map((role) => role.position);
      const sourceIndex = eligible.findIndex((role) => nodeKey(role) === sourceKey);
      const targetIndex = eligible.findIndex((role) => nodeKey(role) === targetKey);
      if (sourceIndex === -1 || targetIndex === -1) return prev;
      const [movedRole] = eligible.splice(sourceIndex, 1);
      eligible.splice(targetIndex, 0, movedRole);
      const reordered = new Map(
        eligible.map((role, index) => [nodeKey(role), { ...role, position: positions[index] }]),
      );
      return { ...prev, roles: prev.roles.map((role) => reordered.get(nodeKey(role)) ?? role) };
    });
  };

  // --- Selected Node Lookup ---
  const selectedCategory =
    selection?.kind === "category"
      ? tree.categories.find((c) => nodeKey(c) === selection.key) ?? null
      : null;
  const selectedChannel =
    selection?.kind === "channel"
      ? tree.channels.find((c) => nodeKey(c) === selection.key) ?? null
      : null;
  const selectedRole =
    selection?.kind === "role"
      ? tree.roles.find((r) => nodeKey(r) === selection.key) ?? null
      : null;

  const uncategorizedChannels = tree.channels.filter(
    (ch) => ch.category_id === null && ch.category_temp_id === null,
  );
  const rolesDesc = [...tree.roles].sort((a, b) => b.position - a.position);

  return (
    <div className="min-h-screen bg-surface-950 text-slate-100">
      <header className="sticky top-0 z-20 border-b border-slate-800 bg-surface-900/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-6 py-3.5">
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard"
              className="rounded-lg border border-slate-700 bg-surface-800 p-1.5 text-slate-300 hover:text-white"
              title="Back to servers"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold text-white">{tree.guild_name}</h1>
                {isDirty && (
                  <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                    Unsaved changes
                  </span>
                )}
              </div>
              <p className="font-mono text-[11px] text-slate-500">Guild ID: {tree.guild_id}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={deployLabel}
              onChange={(e) => setDeployLabel(e.target.value)}
              placeholder="Optional release note..."
              maxLength={120}
              className="w-44 rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:border-brand-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setTree(baseline)}
              disabled={controlsLocked || !isDirty}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-surface-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-surface-700 disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
            <button
              type="button"
              onClick={refreshLiveState}
              disabled={controlsLocked}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-surface-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-surface-700"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
              Sync
            </button>
            <button
              type="button"
              onClick={handleDeploy}
              disabled={controlsLocked || !isDirty}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-500 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-brand-400 disabled:opacity-50"
            >
              <Rocket className="h-3.5 w-3.5" />
              {deploying ? "Enqueuing..." : "Deploy Changes"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-6">
        {feedback && (
          <div
            className={`mb-5 rounded-xl border px-4 py-3 text-xs ${
              feedback.kind === "error"
                ? "border-rose-500/40 bg-rose-950/30 text-rose-200"
                : "border-emerald-500/40 bg-emerald-950/30 text-emerald-200"
            }`}
          >
            {feedback.text}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left Panel: Drag & Drop Structure / Roles */}
          <div inert={controlsLocked} className="space-y-4 lg:col-span-5">
            <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-surface-900 p-1.5">
              <button
                type="button"
                onClick={() => setActiveTab("structure")}
                className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  activeTab === "structure"
                    ? "bg-brand-500 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Channels &amp; Categories ({tree.categories.length}/{tree.channels.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("roles")}
                className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  activeTab === "roles"
                    ? "bg-brand-500 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Roles Hierarchy ({tree.roles.length})
              </button>
            </div>

            {activeTab === "structure" ? (
              <div className="space-y-3 rounded-xl border border-slate-800 bg-surface-900 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Drag &amp; Drop Tree
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={addCategory}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-surface-800 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-surface-700"
                    >
                      <Plus className="h-3 w-3" />
                      Category
                    </button>
                    <button
                      type="button"
                      onClick={() => addChannel(null)}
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
                      dropChannelOnCategory(dragged.key, null);
                      setDragged(null);
                    }
                  }}
                  className="space-y-1 rounded-lg border border-dashed border-slate-800 p-2"
                >
                  <p className="px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Uncategorized
                  </p>
                  {uncategorizedChannels.map((ch) => {
                    const key = nodeKey(ch);
                    const isSelected = selection?.kind === "channel" && selection.key === key;
                    return (
                      <div
                        key={key}
                        draggable
                        onDragStart={() => setDragged({ kind: "channel", key })}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.stopPropagation();
                          if (dragged?.kind === "channel") {
                            dropChannelOnChannel(dragged.key, key);
                            setDragged(null);
                          }
                        }}
                        onClick={() => setSelection({ kind: "channel", key })}
                        className={`flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition ${
                          isSelected
                            ? "bg-brand-500/20 text-white ring-1 ring-brand-500/60"
                            : "bg-surface-950/60 text-slate-300 hover:bg-surface-800"
                        } ${ch.delete ? "line-through opacity-50" : ""}`}
                      >
                        <div className="flex items-center gap-2">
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
                    const isCatSelected =
                      selection?.kind === "category" && selection.key === catKey;
                    const childChannels = tree.channels.filter(
                      (ch) =>
                        (cat.id !== null && ch.category_id === cat.id) ||
                        (cat.id === null && ch.category_temp_id === cat.temp_id),
                    );

                    return (
                      <div
                        key={catKey}
                        draggable
                        onDragStart={() => setDragged({ kind: "category", key: catKey })}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.stopPropagation();
                          if (dragged?.kind === "category") {
                            dropCategoryOnCategory(dragged.key, catKey);
                          } else if (dragged?.kind === "channel") {
                            dropChannelOnCategory(dragged.key, cat);
                          }
                          setDragged(null);
                        }}
                        className={`rounded-lg border border-slate-800 bg-surface-950/70 p-2 ${
                          cat.delete ? "opacity-50" : ""
                        }`}
                      >
                        <div
                          onClick={() => setSelection({ kind: "category", key: catKey })}
                          className={`mb-1.5 flex cursor-pointer items-center justify-between rounded px-2 py-1 text-xs font-semibold ${
                            isCatSelected
                              ? "bg-brand-500/20 text-white"
                              : "text-slate-200 hover:bg-surface-800"
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            <GripVertical className="h-3.5 w-3.5 cursor-grab text-slate-600" />
                            <Folder className="h-3.5 w-3.5 text-brand-400" />
                            <span className={cat.delete ? "line-through" : ""}>{cat.name}</span>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              addChannel(cat);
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
                            const isChSelected =
                              selection?.kind === "channel" && selection.key === chKey;
                            return (
                              <div
                                key={chKey}
                                draggable
                                onDragStart={(e) => {
                                  e.stopPropagation();
                                  setDragged({ kind: "channel", key: chKey });
                                }}
                                onDragOver={(e) => e.preventDefault()}
                                onDrop={(e) => {
                                  e.stopPropagation();
                                  if (dragged?.kind === "channel") {
                                    dropChannelOnChannel(dragged.key, chKey);
                                    setDragged(null);
                                  }
                                }}
                                onClick={() => setSelection({ kind: "channel", key: chKey })}
                                className={`flex cursor-pointer items-center justify-between rounded px-2 py-1.5 text-xs ${
                                  isChSelected
                                    ? "bg-brand-500/20 text-white ring-1 ring-brand-500/60"
                                    : "text-slate-300 hover:bg-surface-800"
                                } ${ch.delete ? "line-through opacity-50" : ""}`}
                              >
                                <div className="flex items-center gap-2">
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
            ) : (
              <div className="space-y-3 rounded-xl border border-slate-800 bg-surface-900 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Role Hierarchy (Drag to Reorder)
                  </span>
                  <button
                    type="button"
                    onClick={addRole}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-surface-800 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-surface-700"
                  >
                    <Plus className="h-3 w-3" />
                    Role
                  </button>
                </div>

                <div className="space-y-1.5">
                  {rolesDesc.map((role) => {
                    const rKey = nodeKey(role);
                    const isSelected = selection?.kind === "role" && selection.key === rKey;
                    return (
                      <div
                        key={rKey}
                        draggable={!role.is_default && !role.managed && !role.protected}
                        onDragStart={() => setDragged({ kind: "role", key: rKey })}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.stopPropagation();
                          if (dragged?.kind === "role") {
                            dropRoleOnRole(dragged.key, rKey);
                            setDragged(null);
                          }
                        }}
                        onClick={() => setSelection({ kind: "role", key: rKey })}
                        className={`flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-xs ${
                          isSelected
                            ? "bg-brand-500/20 text-white ring-1 ring-brand-500/60"
                            : "bg-surface-950/70 text-slate-300 hover:bg-surface-800"
                        } ${role.delete ? "line-through opacity-50" : ""}`}
                      >
                        <div className="flex items-center gap-2">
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
            )}
          </div>

          {/* Right Panel: Inspector + Live Deploy Console + Snapshots */}
          <div className="space-y-5 lg:col-span-7">
            <section inert={controlsLocked} className="rounded-xl border border-slate-800 bg-surface-900 p-5">
              {selectedCategory && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-white">Category Inspector</h2>
                    {selectedCategory.id !== null && !selectedCategory.protected && (
                      <button
                        type="button"
                        onClick={() =>
                          updateCategory(nodeKey(selectedCategory), (c) => ({
                            ...c,
                            delete: !c.delete,
                          }))
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {selectedCategory.delete ? "Undo Delete" : "Mark for Purge"}
                      </button>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block text-xs text-slate-400">Category Name</label>
                    <input
                      type="text"
                      value={selectedCategory.name}
                      onChange={(e) =>
                        updateCategory(nodeKey(selectedCategory), (c) => ({
                          ...c,
                          name: e.target.value,
                        }))
                      }
                      className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white focus:border-brand-500 focus:outline-none"
                    />
                  </div>

                  <OverwriteEditor
                    overwrites={selectedCategory.overwrites}
                    roles={tree.roles}
                    onChange={(next) =>
                      updateCategory(nodeKey(selectedCategory), (c) => ({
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
                    {selectedChannel.id !== null && !selectedChannel.protected && (
                      <button
                        type="button"
                        onClick={() =>
                          updateChannel(nodeKey(selectedChannel), (c) => ({
                            ...c,
                            delete: !c.delete,
                          }))
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {selectedChannel.delete ? "Undo Delete" : "Mark for Purge"}
                      </button>
                    )}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs text-slate-400">Channel Name</label>
                      <input
                        type="text"
                        value={selectedChannel.name}
                        onChange={(e) =>
                          updateChannel(nodeKey(selectedChannel), (c) => ({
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
                        onChange={(e) =>
                          updateChannel(nodeKey(selectedChannel), (c) => ({
                            ...c,
                            type: e.target.value as ChannelType,
                          }))
                        }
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

                  <div>
                    <label className="mb-1 block text-xs text-slate-400">Topic</label>
                    <input
                      type="text"
                      value={selectedChannel.topic ?? ""}
                      onChange={(e) =>
                        updateChannel(nodeKey(selectedChannel), (c) => ({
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
                          updateChannel(nodeKey(selectedChannel), (c) => ({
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
                          updateChannel(nodeKey(selectedChannel), (c) => ({
                            ...c,
                            slowmode_delay: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                        className="w-20 rounded border border-slate-700 bg-surface-950 px-2 py-1 text-xs text-white"
                      />
                    </label>
                  </div>

                  <OverwriteEditor
                    overwrites={selectedChannel.overwrites}
                    roles={tree.roles}
                    onChange={(next) =>
                      updateChannel(nodeKey(selectedChannel), (c) => ({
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
                    {selectedRole.id !== null &&
                      !selectedRole.is_default &&
                      !selectedRole.managed &&
                      !selectedRole.protected && (
                        <button
                          type="button"
                          onClick={() =>
                            updateRole(nodeKey(selectedRole), (r) => ({
                              ...r,
                              delete: !r.delete,
                            }))
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          {selectedRole.delete ? "Undo Delete" : "Mark for Purge"}
                        </button>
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
                          updateRole(nodeKey(selectedRole), (r) => ({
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
                          updateRole(nodeKey(selectedRole), (r) => ({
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
                          updateRole(nodeKey(selectedRole), (r) => ({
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
                          updateRole(nodeKey(selectedRole), (r) => ({
                            ...r,
                            mentionable: e.target.checked,
                          }))
                        }
                      />
                      Mentionable
                    </label>
                  </div>

                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Role Permissions (BigInt Bitmask)
                    </h4>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {PERMISSION_FLAGS.map((flag) => {
                        const enabled = hasBit(selectedRole.permissions, flag.bit);
                        return (
                          <label
                            key={flag.key}
                            className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-800 bg-surface-950/70 px-3 py-2 text-xs"
                          >
                            <span className="text-slate-200">{flag.label}</span>
                            <input
                              type="checkbox"
                              disabled={selectedRole.managed}
                              checked={enabled}
                              onChange={() =>
                                updateRole(nodeKey(selectedRole), (r) => ({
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
                </div>
              )}

              {!selectedCategory && !selectedChannel && !selectedRole && (
                <div className="py-10 text-center text-xs text-slate-500">
                  Select any category, channel, or role from the left panel to inspect properties
                  and edit BigInt permission overwrites.
                </div>
              )}
            </section>

            <DeployConsole
              guildId={tree.guild_id}
              jobId={activeJob?.jobId ?? null}
              wsPath={activeJob?.wsUrl ?? null}
              backendToken={backendToken}
              onJobComplete={handleJobComplete}
            />

            <SnapshotHistory
              snapshots={snapshots}
              disabled={controlsLocked}
              busySnapshotId={busySnapshotId}
              onRollback={handleRollback}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
