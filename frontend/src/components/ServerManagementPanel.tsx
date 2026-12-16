"use client";

import { useState } from "react";
import {
  Camera,
  DatabaseBackup,
  Download,
  Eye,
  FileUp,
  Loader2,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { ApiClientError, deleteGuildSnapshot, fetchGuildSnapshotDetail } from "@/lib/api";
import type {
  GuildTree,
  SnapshotDetail,
  SnapshotSummary,
} from "@/types/visionbot";

interface ServerManagementPanelProps {
  guildId: string;
  backendToken: string;
  snapshots: SnapshotSummary[];
  disabled: boolean;
  busySnapshotId: string | null;
  creatingSnapshot: boolean;
  onTokenRefreshed: (token: string) => void;
  onCreateSnapshot: (label?: string) => Promise<void>;
  onRollback: (snapshot: SnapshotSummary) => void;
  onSnapshotDeleted: (snapshotId: string) => void;
  onLoadSnapshotToDraft: (tree: GuildTree, label: string) => void;
  onFeedback: (msg: { kind: "info" | "error"; text: string }) => void;
}

export function ServerManagementPanel({
  guildId,
  backendToken,
  snapshots,
  disabled,
  busySnapshotId,
  creatingSnapshot,
  onTokenRefreshed,
  onCreateSnapshot,
  onRollback,
  onSnapshotDeleted,
  onLoadSnapshotToDraft,
  onFeedback,
}: ServerManagementPanelProps) {
  const [backupLabel, setBackupLabel] = useState("");
  const [inspected, setInspected] = useState<SnapshotDetail | null>(null);
  const [inspectingId, setInspectingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleInspect = async (snapshotId: string) => {
    setInspectingId(snapshotId);
    try {
      const detail = await fetchGuildSnapshotDetail(
        guildId,
        snapshotId,
        backendToken,
        onTokenRefreshed,
      );
      setInspected(detail);
    } catch (err) {
      onFeedback({
        kind: "error",
        text: err instanceof ApiClientError ? err.message : "Failed to inspect backup snapshot.",
      });
    } finally {
      setInspectingId(null);
    }
  };

  const handleDownloadJson = async (snapshotId: string) => {
    try {
      const detail =
        inspected?.id === snapshotId
          ? inspected
          : await fetchGuildSnapshotDetail(guildId, snapshotId, backendToken, onTokenRefreshed);
      const blob = new Blob([JSON.stringify(detail.tree, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `visionbot-${guildId}-${snapshotId.slice(0, 8)}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      onFeedback({
        kind: "error",
        text: err instanceof ApiClientError ? err.message : "Failed to export snapshot JSON.",
      });
    }
  };

  const handleDelete = async (snapshotId: string) => {
    setDeletingId(snapshotId);
    try {
      await deleteGuildSnapshot(guildId, snapshotId, backendToken, onTokenRefreshed);
      if (inspected?.id === snapshotId) {
        setInspected(null);
      }
      onSnapshotDeleted(snapshotId);
      onFeedback({ kind: "info", text: "Backup snapshot deleted." });
    } catch (err) {
      onFeedback({
        kind: "error",
        text: err instanceof ApiClientError ? err.message : "Failed to delete snapshot.",
      });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Create Backup */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-surface-900 p-4">
        <div className="flex items-center gap-2.5">
          <DatabaseBackup className="h-5 w-5 text-emerald-400" />
          <div>
            <h2 className="text-base font-bold text-white">Server Management — Backups</h2>
            <p className="text-xs text-slate-400">
              Capture snapshots, inspect stored server trees, export JSON, or rollback your live
              server.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={backupLabel}
            onChange={(e) => setBackupLabel(e.target.value)}
            placeholder="Backup label (optional)..."
            maxLength={100}
            className="w-52 rounded-lg border border-slate-700 bg-surface-950 px-3 py-1.5 text-xs text-white placeholder:text-slate-500"
          />
          <button
            type="button"
            disabled={disabled || creatingSnapshot}
            onClick={() => {
              const label = backupLabel.trim() || undefined;
              setBackupLabel("");
              void onCreateSnapshot(label);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
          >
            {creatingSnapshot ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Camera className="h-3.5 w-3.5" />
            )}
            Backup Now
          </button>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Backups Table */}
        <div className="rounded-xl border border-slate-800 bg-surface-900 lg:col-span-6">
          <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Stored Backups ({snapshots.length})
            </h3>
          </div>

          <div className="max-h-[30rem] divide-y divide-slate-800/80 overflow-y-auto">
            {snapshots.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-500">
                No backups stored yet. Click Backup Now or deploy changes to create one.
              </p>
            ) : (
              snapshots.map((snap) => {
                const isBusy = busySnapshotId === snap.id;
                const isInspecting = inspectingId === snap.id;
                const isDeleting = deletingId === snap.id;
                return (
                  <div key={snap.id} className="space-y-2 p-4 hover:bg-surface-800/30">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium uppercase text-sky-300">
                            {snap.kind}
                          </span>
                          <span className="truncate text-xs font-semibold text-white">
                            {snap.label ?? snap.id.slice(0, 8)}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {new Date(snap.created_at).toLocaleString()}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={isInspecting}
                        onClick={() => void handleInspect(snap.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1 text-[11px] text-slate-200 hover:border-sky-500/50"
                      >
                        {isInspecting ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Eye className="h-3 w-3" />
                        )}
                        Inspect
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDownloadJson(snap.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1 text-[11px] text-slate-200 hover:border-slate-500"
                      >
                        <Download className="h-3 w-3" />
                        JSON
                      </button>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => onRollback(snap)}
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-medium text-sky-200 hover:bg-sky-500/25 disabled:opacity-40"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <RotateCcw className="h-3 w-3" />
                        )}
                        Rollback
                      </button>
                      <button
                        type="button"
                        disabled={disabled || isDeleting}
                        onClick={() => void handleDelete(snap.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-[11px] text-rose-300 hover:bg-rose-500/20 disabled:opacity-40"
                      >
                        {isDeleting ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Trash2 className="h-3 w-3" />
                        )}
                        Delete
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Snapshot Inspector */}
        <div className="lg:col-span-6">
          <div className="rounded-xl border border-slate-800 bg-surface-900 p-4">
            {!inspected ? (
              <div className="py-12 text-center text-xs text-slate-500">
                Click <strong>Inspect</strong> on any backup to preview its categories, channels,
                and roles or load it into your working draft.
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-white">{inspected.label}</h3>
                    <p className="text-[11px] text-slate-500">
                      {inspected.tree.categories.length} categories ·{" "}
                      {inspected.tree.channels.length} channels · {inspected.tree.roles.length}{" "}
                      roles
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onLoadSnapshotToDraft(inspected.tree, inspected.label)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-brand-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-400"
                  >
                    <FileUp className="h-3.5 w-3.5" />
                    Load into Draft
                  </button>
                </div>

                <div className="grid max-h-64 gap-3 overflow-y-auto pr-1 sm:grid-cols-2 text-xs">
                  <div className="space-y-1.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Categories &amp; Channels
                    </p>
                    {inspected.tree.categories.map((cat) => (
                      <div key={cat.id ?? cat.temp_id} className="rounded bg-surface-950 p-2">
                        <p className="font-semibold text-slate-200">{cat.name}</p>
                        <ul className="mt-1 space-y-0.5 pl-2 text-[11px] text-slate-400">
                          {inspected.tree.channels
                            .filter((ch) => ch.category_id === cat.id)
                            .map((ch) => (
                              <li key={ch.id ?? ch.temp_id}>#{ch.name}</li>
                            ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                  <div className="space-y-1">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Roles
                    </p>
                    {inspected.tree.roles.map((r) => (
                      <div
                        key={r.id ?? r.temp_id}
                        className="rounded bg-surface-950 px-2 py-1 text-[11px] text-slate-300"
                      >
                        @{r.name}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
