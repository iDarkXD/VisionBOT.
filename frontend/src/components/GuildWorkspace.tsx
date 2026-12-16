"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ClipboardList,
  DatabaseBackup,
  LayoutGrid,
  Palette,
  RefreshCw,
  Rocket,
  RotateCcw,
  Settings2,
  ShieldAlert,
} from "lucide-react";
import {
  ApiClientError,
  createGuildSnapshot,
  deployGuildTree,
  fetchGuildSnapshots,
  fetchGuildTree,
  refreshClientBackendToken,
  rollbackGuildSnapshot,
} from "@/lib/api";
import { computeTreeDiff, type TreeDiff } from "@/lib/treeDiff";
import { BulkActionBar } from "@/components/BulkActionBar";
import { ConfirmDeployModal } from "@/components/ConfirmDeployModal";
import { DeployConsole } from "@/components/DeployConsole";
import { MembersPanel } from "@/components/MembersPanel";
import { ModuleHub, type WorkspaceModuleId } from "@/components/ModuleHub";
import { NodeInspector } from "@/components/NodeInspector";
import { ServerDefensePanel } from "@/components/ServerDefensePanel";
import { ServerDesignPanel } from "@/components/ServerDesignPanel";
import { ServerLogsPanel } from "@/components/ServerLogsPanel";
import { ServerManagementPanel } from "@/components/ServerManagementPanel";
import {
  StructureTree,
  nodeKey,
  type DragPayload,
  type Selection,
} from "@/components/StructureTree";
import type {
  CategoryNode,
  ChannelNode,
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

type ConfigSubTab = "structure" | "roles" | "members";

const MODULE_NAV_ITEMS: readonly {
  id: Exclude<WorkspaceModuleId, "hub">;
  label: string;
  Icon: typeof Palette;
}[] = [
  { id: "design", label: "Server Design", Icon: Palette },
  { id: "config", label: "Server Configuration", Icon: Settings2 },
  { id: "logs", label: "Server Logs", Icon: ClipboardList },
  { id: "defense", label: "Server Defense", Icon: ShieldAlert },
  { id: "management", label: "Server Management", Icon: DatabaseBackup },
];

type PendingConfirmAction =
  | { kind: "deploy"; label?: string; diff: TreeDiff }
  | { kind: "rollback"; snapshot: SnapshotSummary };

function makeTempId(prefix: string): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${random}`;
}

function sameParent(
  a: { category_id: string | null; category_temp_id: string | null },
  b: { category_id: string | null; category_temp_id: string | null },
): boolean {
  return a.category_id === b.category_id && a.category_temp_id === b.category_temp_id;
}

function reindexAffectedParents(
  channels: ChannelNode[],
  parents: Array<{ category_id: string | null; category_temp_id: string | null }>,
): ChannelNode[] {
  const counters = new Map<string, number>();
  return channels.map((ch) => {
    const matches = parents.some((p) => sameParent(ch, p));
    if (!matches) return ch;
    const key = `${ch.category_id ?? ""}|${ch.category_temp_id ?? ""}`;
    const pos = counters.get(key) ?? 0;
    counters.set(key, pos + 1);
    return ch.position === pos ? ch : { ...ch, position: pos };
  });
}

export function GuildWorkspace({
  initialTree,
  initialSnapshots,
  backendToken,
}: GuildWorkspaceProps) {
  const [token, setToken] = useState(backendToken);
  const [tree, setTree] = useState<GuildTree>(initialTree);
  const [baseline, setBaseline] = useState<GuildTree>(initialTree);
  const [snapshots, setSnapshots] = useState<SnapshotSummary[]>(initialSnapshots);
  const [selection, setSelection] = useState<Selection>(null);
  const [activeModule, setActiveModule] = useState<WorkspaceModuleId>("hub");
  const [configTab, setConfigTab] = useState<ConfigSubTab>("structure");
  const [multiCategoryKeys, setMultiCategoryKeys] = useState<Set<string>>(() => new Set());
  const [multiChannelKeys, setMultiChannelKeys] = useState<Set<string>>(() => new Set());
  const [multiRoleKeys, setMultiRoleKeys] = useState<Set<string>>(() => new Set());
  const [dragged, setDragged] = useState<DragPayload | null>(null);

  const [deployLabel, setDeployLabel] = useState("");
  const [deploying, setDeploying] = useState(false);
  const [creatingSnapshot, setCreatingSnapshot] = useState(false);
  const [busySnapshotId, setBusySnapshotId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "error" | "info"; text: string } | null>(null);
  const [activeJob, setActiveJob] = useState<{ jobId: string; wsUrl: string } | null>(null);
  const [awaitingJob, setAwaitingJob] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmAction | null>(null);

  const diff = useMemo(() => computeTreeDiff(baseline, tree), [baseline, tree]);
  const isDirty = diff.hasChanges;
  const controlsLocked = deploying || busySnapshotId !== null || refreshing || awaitingJob;

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  const handleFeedback = useCallback((msg: { kind: "info" | "error"; text: string }) => {
    setFeedback(msg);
  }, []);

  const refreshLiveState = useCallback(async () => {
    setRefreshing(true);
    try {
      const [latestTree, latestSnapshots] = await Promise.all([
        fetchGuildTree(tree.guild_id, token, setToken),
        fetchGuildSnapshots(tree.guild_id, token, setToken),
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
  }, [tree.guild_id, token]);

  const handleJobComplete = useCallback(
    (event: ReconcileEvent) => {
      setAwaitingJob(false);
      if (event.level === "success") {
        setFeedback({ kind: "info", text: event.message });
        void refreshLiveState();
      } else {
        setFeedback({ kind: "error", text: event.message });
      }
    },
    [refreshLiveState],
  );

  const ensureFreshWsToken = useCallback(async () => {
    const fresh = await refreshClientBackendToken();
    if (fresh) {
      setToken(fresh);
    }
  }, []);

  const executeDeploy = async (label?: string) => {
    setDeploying(true);
    setFeedback(null);
    try {
      await ensureFreshWsToken();
      const accepted = await deployGuildTree(
        tree.guild_id,
        tree,
        token,
        label,
        setToken,
      );
      setPendingConfirm(null);
      setActiveJob({ jobId: accepted.job_id, wsUrl: accepted.ws_url });
      setAwaitingJob(true);
      setDeployLabel("");
      setFeedback({
        kind: "info",
        text: `Deployment queued (job ${accepted.job_id.slice(0, 10)}). Pre-deploy backup saved.`,
      });
    } catch (err) {
      setPendingConfirm(null);
      setFeedback({
        kind: "error",
        text: err instanceof ApiClientError ? err.message : "Deployment request failed.",
      });
    } finally {
      setDeploying(false);
    }
  };

  const executeRollback = async (snapshotId: string) => {
    setBusySnapshotId(snapshotId);
    setFeedback(null);
    try {
      await ensureFreshWsToken();
      const accepted = await rollbackGuildSnapshot(
        tree.guild_id,
        snapshotId,
        token,
        undefined,
        setToken,
      );
      setPendingConfirm(null);
      setActiveJob({ jobId: accepted.job_id, wsUrl: accepted.ws_url });
      setAwaitingJob(true);
      setFeedback({
        kind: "info",
        text: `Rollback queued (job ${accepted.job_id.slice(0, 10)}). Streaming live progress.`,
      });
    } catch (err) {
      setPendingConfirm(null);
      setFeedback({
        kind: "error",
        text: err instanceof ApiClientError ? err.message : "Rollback request failed.",
      });
    } finally {
      setBusySnapshotId(null);
    }
  };

  const handleCreateSnapshot = async (label?: string) => {
    setCreatingSnapshot(true);
    setFeedback(null);
    try {
      const created = await createGuildSnapshot(tree.guild_id, token, label, setToken);
      setSnapshots((prev) => [created, ...prev]);
      setFeedback({ kind: "info", text: "Manual snapshot captured in PostgreSQL." });
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof ApiClientError ? err.message : "Failed to create snapshot.",
      });
    } finally {
      setCreatingSnapshot(false);
    }
  };

  const toggleMultiSelect = useCallback(
    (kind: "category" | "channel" | "role", key: string) => {
      const toggle = (prev: Set<string>) => {
        const next = new Set(prev);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      };
      if (kind === "category") setMultiCategoryKeys(toggle);
      else if (kind === "channel") setMultiChannelKeys(toggle);
      else setMultiRoleKeys(toggle);
    },
    [],
  );

  const selectAllKind = useCallback(
    (kind: "category" | "channel" | "role") => {
      if (kind === "category") {
        setMultiCategoryKeys(new Set(tree.categories.map((c) => nodeKey(c))));
      } else if (kind === "channel") {
        setMultiChannelKeys(new Set(tree.channels.map((c) => nodeKey(c))));
      } else {
        setMultiRoleKeys(
          new Set(
            tree.roles
              .filter((r) => !r.is_default && !r.managed)
              .map((r) => nodeKey(r)),
          ),
        );
      }
    },
    [tree.categories, tree.channels, tree.roles],
  );

  const clearMultiSelect = useCallback((kind?: "category" | "channel" | "role") => {
    if (!kind || kind === "category") setMultiCategoryKeys(new Set());
    if (!kind || kind === "channel") setMultiChannelKeys(new Set());
    if (!kind || kind === "role") setMultiRoleKeys(new Set());
  }, []);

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

  const removeDraftCategory = (key: string) => {
    setTree((prev) => ({
      ...prev,
      categories: prev.categories
        .filter((c) => !(c.id === null && nodeKey(c) === key))
        .map((c, idx) => ({ ...c, position: idx })),
      channels: prev.channels.map((ch) =>
        ch.category_temp_id === key ? { ...ch, category_temp_id: null } : ch,
      ),
    }));
    setSelection((prev) => (prev?.kind === "category" && prev.key === key ? null : prev));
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
    const parentRef = {
      category_id: category?.id ?? null,
      category_temp_id: category && category.id === null ? category.temp_id : null,
    };
    const siblingCount = tree.channels.filter((ch) => sameParent(ch, parentRef)).length;
    const created: ChannelNode = {
      id: null,
      temp_id: tempId,
      name: "new-channel",
      type: "text",
      position: siblingCount,
      ...parentRef,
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

  const removeDraftChannel = (key: string) => {
    setTree((prev) => {
      const target = prev.channels.find((ch) => ch.id === null && nodeKey(ch) === key);
      const remaining = prev.channels.filter((ch) => !(ch.id === null && nodeKey(ch) === key));
      return {
        ...prev,
        channels: target
          ? reindexAffectedParents(remaining, [
              { category_id: target.category_id, category_temp_id: target.category_temp_id },
            ])
          : remaining,
      };
    });
    setSelection((prev) => (prev?.kind === "channel" && prev.key === key ? null : prev));
  };

  const dropChannelOnCategory = (channelKey: string, targetCategory: CategoryNode | null) => {
    setTree((prev) => {
      const source = prev.channels.find((ch) => nodeKey(ch) === channelKey);
      if (!source) return prev;
      const sourceParent = {
        category_id: source.category_id,
        category_temp_id: source.category_temp_id,
      };
      const targetParent = {
        category_id: targetCategory?.id ?? null,
        category_temp_id:
          targetCategory && targetCategory.id === null ? targetCategory.temp_id : null,
      };
      const updated = prev.channels.map((ch) =>
        nodeKey(ch) === channelKey ? { ...ch, ...targetParent } : ch,
      );
      return {
        ...prev,
        channels: reindexAffectedParents(updated, [sourceParent, targetParent]),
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
      const sourceParent = {
        category_id: moved.category_id,
        category_temp_id: moved.category_temp_id,
      };
      const targetParent = {
        category_id: target.category_id,
        category_temp_id: target.category_temp_id,
      };
      const reassigned: ChannelNode = { ...moved, ...targetParent };
      list.splice(toIdx, 0, reassigned);
      return {
        ...prev,
        channels: reindexAffectedParents(list, [sourceParent, targetParent]),
      };
    });
  };

  // --- Mutations: Roles ---
  const addRole = () => {
    const tempId = makeTempId("role");
    const eligiblePositions = tree.roles
      .filter((r) => !r.is_default && !r.managed && !r.protected)
      .map((r) => r.position);
    const nextPosition = eligiblePositions.length > 0 ? Math.max(...eligiblePositions) + 1 : 1;
    const created: RoleNode = {
      id: null,
      temp_id: tempId,
      name: "New Role",
      color: 0x5865f2,
      permissions: "0",
      hoist: false,
      mentionable: false,
      position: nextPosition,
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

  const removeDraftRole = (key: string) => {
    setTree((prev) => ({
      ...prev,
      roles: prev.roles.filter((r) => !(r.id === null && nodeKey(r) === key)),
      categories: prev.categories.map((c) => ({
        ...c,
        overwrites: c.overwrites.filter((ow) => ow.target_temp_id !== key),
      })),
      channels: prev.channels.map((ch) => ({
        ...ch,
        overwrites: ch.overwrites.filter((ow) => ow.target_temp_id !== key),
      })),
    }));
    setSelection((prev) => (prev?.kind === "role" && prev.key === key ? null : prev));
  };

  const dropRoleOnRole = (sourceKey: string, targetKey: string) => {
    if (sourceKey === targetKey) return;
    setTree((prev) => {
      const eligible = prev.roles
        .filter((role) => !role.is_default && !role.managed && !role.protected)
        .sort((a, b) => b.position - a.position);
      const rawPositions = eligible.map((role) => role.position);
      const hasDuplicates = new Set(rawPositions).size !== rawPositions.length;
      const positions = hasDuplicates
        ? eligible.map((_, idx) => Math.max(1, eligible.length - idx))
        : rawPositions;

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
                    Unsaved changes ({diff.totalChanges})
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
              onClick={() =>
                setPendingConfirm({
                  kind: "deploy",
                  label: deployLabel.trim() || undefined,
                  diff,
                })
              }
              disabled={controlsLocked || !isDirty}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-500 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-brand-400 disabled:opacity-50"
            >
              <Rocket className="h-3.5 w-3.5" />
              {deploying ? "Enqueuing..." : "Deploy Changes"}
            </button>
          </div>
        </div>

        {/* Persistent 5-Module Navigation Strip */}
        <div className="border-t border-slate-800/80 bg-surface-950/60">
          <nav
            aria-label="Server Modules"
            className="mx-auto flex max-w-7xl items-center gap-1.5 overflow-x-auto px-6 py-2"
          >
            <button
              type="button"
              onClick={() => setActiveModule("hub")}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeModule === "hub"
                  ? "bg-white/15 text-white ring-1 ring-white/25"
                  : "text-slate-400 hover:bg-surface-800 hover:text-white"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Modules Hub
            </button>
            <span className="h-4 w-px bg-slate-800" />
            {MODULE_NAV_ITEMS.map(({ id, label, Icon }) => {
              const active = activeModule === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveModule(id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-brand-500 text-white"
                      : "text-slate-400 hover:bg-surface-800 hover:text-white"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-6 py-6">
        {feedback && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs ${
              feedback.kind === "error"
                ? "border-rose-500/40 bg-rose-950/30 text-rose-200"
                : "border-emerald-500/40 bg-emerald-950/30 text-emerald-200"
            }`}
          >
            {feedback.text}
          </div>
        )}

        {activeModule === "hub" && (
          <ModuleHub
            guildName={tree.guild_name}
            categoriesCount={tree.categories.length}
            channelsCount={tree.channels.length}
            rolesCount={tree.roles.length}
            snapshotsCount={snapshots.length}
            unsavedChangesCount={diff.totalChanges}
            selectedMultiCount={
              multiCategoryKeys.size + multiChannelKeys.size + multiRoleKeys.size
            }
            onSelectModule={(mod) => setActiveModule(mod)}
          />
        )}

        {activeModule === "design" && (
          <ServerDesignPanel
            tree={tree}
            multiCategoryKeys={multiCategoryKeys}
            multiChannelKeys={multiChannelKeys}
            multiRoleKeys={multiRoleKeys}
            onUpdateTree={setTree}
            onFeedback={handleFeedback}
          />
        )}

        {activeModule === "config" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-surface-900 p-2">
              <div className="grid flex-1 grid-cols-3 gap-1 sm:max-w-xl">
                <button
                  type="button"
                  onClick={() => setConfigTab("structure")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    configTab === "structure"
                      ? "bg-brand-500 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  Channels &amp; Categories ({tree.categories.length}/{tree.channels.length})
                </button>
                <button
                  type="button"
                  onClick={() => setConfigTab("roles")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    configTab === "roles"
                      ? "bg-brand-500 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  Roles Hierarchy ({tree.roles.length})
                </button>
                <button
                  type="button"
                  onClick={() => setConfigTab("members")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    configTab === "members"
                      ? "bg-brand-500 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  Members &amp; Timeouts
                </button>
              </div>
            </div>

            {configTab !== "members" && (
              <BulkActionBar
                tree={tree}
                multiCategoryKeys={multiCategoryKeys}
                multiChannelKeys={multiChannelKeys}
                multiRoleKeys={multiRoleKeys}
                onUpdateTree={setTree}
                onClearAll={() => clearMultiSelect()}
                onOpenDesign={() => setActiveModule("design")}
              />
            )}

            {configTab === "members" ? (
              <MembersPanel
                guildId={tree.guild_id}
                backendToken={token}
                roles={tree.roles}
                onTokenRefreshed={setToken}
                onFeedback={handleFeedback}
              />
            ) : (
              <div className="grid gap-6 lg:grid-cols-12">
                <div inert={controlsLocked} className="lg:col-span-5">
                  <StructureTree
                    mode={configTab}
                    tree={tree}
                    selection={selection}
                    dragged={dragged}
                    multiCategoryKeys={multiCategoryKeys}
                    multiChannelKeys={multiChannelKeys}
                    multiRoleKeys={multiRoleKeys}
                    onSelect={setSelection}
                    onToggleMultiSelect={toggleMultiSelect}
                    onSelectAllKind={selectAllKind}
                    onClearMultiSelect={clearMultiSelect}
                    onDragStart={setDragged}
                    onDragEnd={() => setDragged(null)}
                    onAddCategory={addCategory}
                    onAddChannel={addChannel}
                    onAddRole={addRole}
                    onDropCategoryOnCategory={dropCategoryOnCategory}
                    onDropChannelOnCategory={dropChannelOnCategory}
                    onDropChannelOnChannel={dropChannelOnChannel}
                    onDropRoleOnRole={dropRoleOnRole}
                  />
                </div>

                <div inert={controlsLocked} className="lg:col-span-7">
                  <section className="rounded-xl border border-slate-800 bg-surface-900 p-5">
                    <NodeInspector
                      selectedCategory={selectedCategory}
                      selectedChannel={selectedChannel}
                      selectedRole={selectedRole}
                      roles={tree.roles}
                      onUpdateCategory={updateCategory}
                      onRemoveDraftCategory={removeDraftCategory}
                      onUpdateChannel={updateChannel}
                      onRemoveDraftChannel={removeDraftChannel}
                      onUpdateRole={updateRole}
                      onRemoveDraftRole={removeDraftRole}
                    />
                  </section>
                </div>
              </div>
            )}
          </div>
        )}

        {activeModule === "logs" && (
          <ServerLogsPanel
            guildId={tree.guild_id}
            backendToken={token}
            channels={tree.channels}
            onTokenRefreshed={setToken}
            onFeedback={handleFeedback}
          />
        )}

        {activeModule === "defense" && (
          <ServerDefensePanel
            guildId={tree.guild_id}
            backendToken={token}
            channels={tree.channels}
            roles={tree.roles}
            onTokenRefreshed={setToken}
            onFeedback={handleFeedback}
          />
        )}

        {activeModule === "management" && (
          <ServerManagementPanel
            guildId={tree.guild_id}
            backendToken={token}
            snapshots={snapshots}
            disabled={controlsLocked}
            busySnapshotId={busySnapshotId}
            creatingSnapshot={creatingSnapshot}
            onTokenRefreshed={setToken}
            onCreateSnapshot={handleCreateSnapshot}
            onRollback={(snap) => setPendingConfirm({ kind: "rollback", snapshot: snap })}
            onSnapshotDeleted={(snapshotId) =>
              setSnapshots((prev) => prev.filter((s) => s.id !== snapshotId))
            }
            onLoadSnapshotToDraft={(loadedTree, label) => {
              setTree(loadedTree);
              setSelection(null);
              setActiveModule("config");
              setFeedback({
                kind: "info",
                text: `Loaded backup '${label}' into your draft. Review and click Deploy Changes to apply.`,
              });
            }}
            onFeedback={handleFeedback}
          />
        )}

        <div className={activeModule === "management" || activeJob ? "block" : "hidden"}>
          <DeployConsole
            guildId={tree.guild_id}
            jobId={activeJob?.jobId ?? null}
            wsPath={activeJob?.wsUrl ?? null}
            backendToken={token}
            onJobComplete={handleJobComplete}
            onUnlock={() => setAwaitingJob(false)}
          />
        </div>
      </main>

      <ConfirmDeployModal
        action={pendingConfirm}
        busy={deploying || busySnapshotId !== null}
        onCancel={() => setPendingConfirm(null)}
        onConfirm={() => {
          if (!pendingConfirm) return;
          if (pendingConfirm.kind === "deploy") {
            void executeDeploy(pendingConfirm.label);
          } else {
            void executeRollback(pendingConfirm.snapshot.id);
          }
        }}
      />
    </div>
  );
}
