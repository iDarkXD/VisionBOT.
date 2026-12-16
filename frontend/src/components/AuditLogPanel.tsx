"use client";

import { useCallback, useEffect, useState } from "react";
import { ClipboardList, Loader2, RefreshCw } from "lucide-react";
import { ApiClientError, fetchGuildAuditLogs } from "@/lib/api";
import type { AuditLogEntry } from "@/types/visionbot";

interface AuditLogPanelProps {
  guildId: string;
  backendToken: string;
  onTokenRefreshed: (token: string) => void;
  onFeedback: (msg: { kind: "info" | "error"; text: string }) => void;
}

const PAGE_SIZE = 25;

export function AuditLogPanel({
  guildId,
  backendToken,
  onTokenRefreshed,
  onFeedback,
}: AuditLogPanelProps) {
  const [entries, setEntries] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await fetchGuildAuditLogs(guildId, backendToken, {
        limit: PAGE_SIZE,
        offset: 0,
        onTokenRefreshed,
      });
      setEntries(rows);
      setHasMore(rows.length === PAGE_SIZE);
    } catch (err) {
      onFeedback({
        kind: "error",
        text: err instanceof ApiClientError ? err.message : "Failed to load audit logs.",
      });
    } finally {
      setLoading(false);
    }
  }, [guildId, backendToken, onTokenRefreshed, onFeedback]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const rows = await fetchGuildAuditLogs(guildId, backendToken, {
        limit: PAGE_SIZE,
        offset: entries.length,
        onTokenRefreshed,
      });
      setEntries((prev) => [...prev, ...rows]);
      setHasMore(rows.length === PAGE_SIZE);
    } catch (err) {
      onFeedback({
        kind: "error",
        text: err instanceof ApiClientError ? err.message : "Failed to load more audit logs.",
      });
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-slate-800 bg-surface-900 p-4">
      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          <ClipboardList className="h-4 w-4 text-sky-400" />
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            PostgreSQL Audit Trail
          </span>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadInitial()}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-surface-800 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-surface-700 disabled:opacity-50"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Loading audit trail...</span>
        </div>
      ) : entries.length === 0 ? (
        <p className="py-8 text-center text-xs text-slate-500">
          No audit log entries recorded for this server yet.
        </p>
      ) : (
        <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
          {entries.map((entry) => (
            <div
              key={entry.id}
              className="rounded-lg border border-slate-800 bg-surface-950/70 p-2.5 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-sky-300">
                    {entry.action}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-medium uppercase ${
                      entry.status === "success" || entry.status === "logged"
                        ? "bg-emerald-500/15 text-emerald-300"
                        : entry.status === "denied" || entry.status === "dlq"
                          ? "bg-rose-500/15 text-rose-300"
                          : "bg-amber-500/15 text-amber-300"
                    }`}
                  >
                    {entry.status}
                  </span>
                </div>
                <span className="text-[10px] text-slate-500">
                  {new Date(entry.created_at).toLocaleString()}
                </span>
              </div>
              {entry.summary && <p className="mt-1.5 text-slate-300">{entry.summary}</p>}
              {(entry.actor_id || entry.job_id) && (
                <p className="mt-1 font-mono text-[10px] text-slate-500">
                  {entry.actor_id ? `actor:${entry.actor_id}` : ""}
                  {entry.actor_id && entry.job_id ? " · " : ""}
                  {entry.job_id ? `job:${entry.job_id.slice(0, 10)}` : ""}
                </p>
              )}
            </div>
          ))}

          {hasMore && (
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void loadMore()}
              className="w-full rounded-lg border border-slate-700 bg-surface-800 py-1.5 text-xs text-slate-300 hover:bg-surface-700 disabled:opacity-50"
            >
              {loadingMore ? "Loading..." : "Load older entries"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
