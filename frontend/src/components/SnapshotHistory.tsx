"use client";

import { History, RotateCcw, Loader2, Camera } from "lucide-react";
import type { SnapshotSummary } from "@/types/visionbot";

interface SnapshotHistoryProps {
  snapshots: SnapshotSummary[];
  disabled: boolean;
  busySnapshotId: string | null;
  creatingSnapshot?: boolean;
  onRollback: (snapshotId: string) => void;
  onCreateSnapshot?: () => void;
}

export function SnapshotHistory({
  snapshots,
  disabled,
  busySnapshotId,
  creatingSnapshot = false,
  onRollback,
  onCreateSnapshot,
}: SnapshotHistoryProps) {
  return (
    <section className="rounded-xl border border-slate-800 bg-surface-900">
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-sky-400" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Snapshot History
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-slate-500">{snapshots.length} saved</span>
          {onCreateSnapshot && (
            <button
              type="button"
              disabled={disabled || creatingSnapshot}
              onClick={onCreateSnapshot}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-surface-950 px-2 py-1 text-[11px] font-medium text-slate-200 transition hover:border-sky-500/60 hover:text-sky-300 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {creatingSnapshot ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Camera className="h-3 w-3" />
              )}
              Backup Now
            </button>
          )}
        </div>
      </div>

      <div className="max-h-64 divide-y divide-slate-800/80 overflow-y-auto">
        {snapshots.length === 0 ? (
          <p className="p-4 text-center text-xs text-slate-500">
            No snapshots stored yet. Deploying automatically creates a pre_deploy backup.
          </p>
        ) : (
          snapshots.map((snap) => {
            const isBusy = busySnapshotId === snap.id;
            return (
              <div
                key={snap.id}
                className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-surface-800/50"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium uppercase text-sky-300">
                      {snap.kind}
                    </span>
                    <span className="truncate text-xs font-medium text-slate-200">
                      {snap.label ?? snap.id.slice(0, 8)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {new Date(snap.created_at).toLocaleString()}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onRollback(snap.id)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 transition hover:border-sky-500/60 hover:text-sky-300 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {isBusy ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <RotateCcw className="h-3 w-3" />
                  )}
                  Rollback
                </button>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
