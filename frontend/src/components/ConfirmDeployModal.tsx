"use client";

import { AlertTriangle, Rocket, RotateCcw, X } from "lucide-react";
import type { TreeDiff } from "@/lib/treeDiff";
import type { SnapshotSummary } from "@/types/visionbot";

type PendingAction =
  | { kind: "deploy"; label?: string; diff: TreeDiff }
  | { kind: "rollback"; snapshot: SnapshotSummary };

interface ConfirmDeployModalProps {
  action: PendingAction | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDeployModal({
  action,
  busy,
  onCancel,
  onConfirm,
}: ConfirmDeployModalProps) {
  if (!action) {
    return null;
  }

  const isRollback = action.kind === "rollback";
  const isDestructive = isRollback || action.diff.hasDestructiveChanges;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-action-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-surface-900 p-6 shadow-2xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                isDestructive
                  ? "bg-rose-500/20 text-rose-400"
                  : "bg-brand-500/20 text-brand-400"
              }`}
            >
              {isDestructive ? (
                <AlertTriangle className="h-5 w-5" />
              ) : (
                <Rocket className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2 id="confirm-action-title" className="text-base font-bold text-white">
                {isRollback ? "Confirm Snapshot Rollback" : "Confirm Plan Deployment"}
              </h2>
              <p className="text-xs text-slate-400">
                An automatic pre-deploy backup will be saved in PostgreSQL.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-lg p-1 text-slate-400 hover:bg-surface-800 hover:text-white disabled:opacity-40"
            aria-label="Close confirmation dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {action.kind === "deploy" ? (
          <div className="space-y-3 rounded-xl border border-slate-800 bg-surface-950/80 p-4 text-xs">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border border-slate-800 bg-surface-900 p-2">
                <p className="text-[10px] uppercase text-slate-400">Roles</p>
                <p className="mt-1 font-mono text-slate-200">
                  +{action.diff.rolesCreated} / ~{action.diff.rolesUpdated} / -
                  {action.diff.rolesDeleted}
                </p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-surface-900 p-2">
                <p className="text-[10px] uppercase text-slate-400">Categories</p>
                <p className="mt-1 font-mono text-slate-200">
                  +{action.diff.categoriesCreated} / ~{action.diff.categoriesUpdated} / -
                  {action.diff.categoriesDeleted}
                </p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-surface-900 p-2">
                <p className="text-[10px] uppercase text-slate-400">Channels</p>
                <p className="mt-1 font-mono text-slate-200">
                  +{action.diff.channelsCreated} / ~{action.diff.channelsUpdated} / -
                  {action.diff.channelsDeleted}
                </p>
              </div>
            </div>
            {action.label && (
              <p className="text-slate-300">
                <span className="text-slate-500">Release note:</span> {action.label}
              </p>
            )}
            {action.diff.hasDestructiveChanges && (
              <p className="rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-rose-200">
                Warning: this plan marks existing Discord resources for permanent deletion in Phase
                6.
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-2 rounded-xl border border-slate-800 bg-surface-950/80 p-4 text-xs text-slate-300">
            <p>
              Restoring snapshot{" "}
              <strong className="text-white">
                {action.snapshot.label ?? action.snapshot.id.slice(0, 8)}
              </strong>{" "}
              ({action.snapshot.kind}).
            </p>
            <p className="text-slate-400">
              Captured: {new Date(action.snapshot.created_at).toLocaleString()}
            </p>
            <p className="rounded-lg border border-amber-500/30 bg-amber-950/30 px-3 py-2 text-amber-200">
              Unprotected resources created after this snapshot will be purged during rollback.
            </p>
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-lg border border-slate-700 bg-surface-800 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-surface-700 disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white transition disabled:opacity-50 ${
              isDestructive
                ? "bg-rose-600 hover:bg-rose-500"
                : "bg-brand-500 hover:bg-brand-400"
            }`}
          >
            {isRollback ? <RotateCcw className="h-3.5 w-3.5" /> : <Rocket className="h-3.5 w-3.5" />}
            {isRollback ? "Confirm Rollback" : "Confirm Deploy"}
          </button>
        </div>
      </div>
    </div>
  );
}
