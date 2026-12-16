"use client";

import { useEffect, useRef, useState } from "react";
import { Radio, CheckCircle2, AlertTriangle, XCircle, Loader2, Unlock } from "lucide-react";
import { buildWsProtocols, getWsBaseUrl } from "@/lib/api";
import type { ReconcileEvent } from "@/types/visionbot";

interface DeployConsoleProps {
  guildId: string;
  jobId: string | null;
  wsPath: string | null;
  backendToken: string;
  onJobComplete?: (event: ReconcileEvent) => void;
  onUnlock?: () => void;
}

type ConnectionState = "idle" | "connecting" | "connected" | "closed" | "error";

function eventKey(ev: ReconcileEvent): string {
  return `${ev.timestamp}|${ev.phase}|${ev.level}|${ev.message}|${ev.terminal}`;
}

export function DeployConsole({
  guildId,
  jobId,
  wsPath,
  backendToken,
  onJobComplete,
  onUnlock,
}: DeployConsoleProps) {
  const [events, setEvents] = useState<ReconcileEvent[]>([]);
  const [status, setStatus] = useState<ConnectionState>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [finished, setFinished] = useState(false);

  const onJobCompleteRef = useRef(onJobComplete);
  onJobCompleteRef.current = onJobComplete;

  const prevJobIdRef = useRef<string | null>(null);
  const logContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [events]);

  useEffect(() => {
    if (!jobId || !wsPath) {
      prevJobIdRef.current = null;
      setStatus("idle");
      return;
    }

    if (prevJobIdRef.current !== jobId) {
      prevJobIdRef.current = jobId;
      setEvents([]);
      setFinished(false);
    }

    setErrorMessage(null);
    setStatus("connecting");

    const expectedPath = `/ws/guilds/${encodeURIComponent(guildId)}/jobs/${encodeURIComponent(jobId)}`;
    if (wsPath !== expectedPath) {
      setStatus("error");
      setErrorMessage("The job returned an invalid progress stream.");
      return;
    }
    let socket: WebSocket;
    try {
      socket = new WebSocket(`${getWsBaseUrl()}${expectedPath}`, buildWsProtocols(backendToken));
    } catch {
      setStatus("error");
      setErrorMessage("Could not open the progress stream.");
      return;
    }
    let completed = false;

    socket.onopen = () => {
      setStatus("connected");
    };

    socket.onmessage = (messageEvent) => {
      try {
        const parsed = JSON.parse(String(messageEvent.data)) as ReconcileEvent;
        if (
          parsed?.job_id !== jobId ||
          parsed.guild_id !== guildId ||
          typeof parsed.message !== "string"
        ) {
          return;
        }
        setEvents((prev) => {
          const incomingKey = eventKey(parsed);
          if (prev.some((existing) => eventKey(existing) === incomingKey)) {
            return prev;
          }
          return [...prev.slice(-199), parsed];
        });
        if (parsed.terminal === true && !completed) {
          completed = true;
          setFinished(true);
          socket.close(1000, "Job completed");
          onJobCompleteRef.current?.(parsed);
        }
      } catch {
        // Ignore malformed frames
      }
    };

    socket.onerror = () => {
      setStatus("error");
      setErrorMessage("WebSocket stream encountered a connection error.");
    };

    socket.onclose = (closeEvent) => {
      setStatus("closed");
      if (closeEvent.code === 4401 || closeEvent.code === 4403) {
        setErrorMessage(`Stream rejected (${closeEvent.code}): ${closeEvent.reason || "Denied"}`);
      }
    };

    return () => {
      socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null;
      if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
        socket.close(1000, "Component unmounted");
      }
    };
  }, [guildId, jobId, wsPath, backendToken, retry]);

  return (
    <section className="flex flex-col rounded-xl border border-slate-800 bg-surface-900">
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
        <div className="flex items-center gap-2">
          <Radio
            className={`h-4 w-4 ${
              status === "connected"
                ? "animate-pulse text-emerald-400"
                : status === "connecting"
                  ? "text-amber-400"
                  : "text-slate-500"
            }`}
          />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Live DAG Telemetry
          </h3>
        </div>
        <span className="font-mono text-[11px] text-slate-400">
          {jobId ? `job:${jobId.slice(0, 12)}` : "idle"}
        </span>
      </div>

      <div
        ref={logContainerRef}
        className="max-h-72 min-h-[160px] space-y-1.5 overflow-y-auto p-3 font-mono text-xs"
      >
        {status === "idle" && (
          <p className="py-8 text-center text-slate-500">
            Deploy a change or trigger a rollback to stream real-time 6-phase DAG logs.
          </p>
        )}

        {status === "connecting" && (
          <div className="flex items-center gap-2 text-amber-300">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>Connecting to Redis Pub/Sub stream...</span>
          </div>
        )}

        {errorMessage && (
          <div className="rounded border border-rose-500/40 bg-rose-950/30 p-2 text-rose-200">
            {errorMessage}
          </div>
        )}
        {!finished && jobId && (status === "closed" || status === "error") && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="rounded border border-slate-700 px-2.5 py-1 text-slate-200 hover:bg-surface-800"
              onClick={() => setRetry((value) => value + 1)}
            >
              Reconnect
            </button>
            {onUnlock && (
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded border border-amber-500/50 bg-amber-950/30 px-2.5 py-1 text-amber-200 hover:bg-amber-900/40"
                onClick={onUnlock}
              >
                <Unlock className="h-3 w-3" />
                Unlock Editor
              </button>
            )}
          </div>
        )}

        {events.map((ev, index) => (
          <div
            key={`${ev.timestamp}-${index}`}
            className="flex items-start gap-2 rounded bg-surface-950/70 px-2.5 py-1.5"
          >
            <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
              P{ev.phase}
            </span>
            {ev.level === "success" && (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
            )}
            {ev.level === "warning" && (
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
            )}
            {ev.level === "error" && (
              <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
            )}
            <span
              className={
                ev.level === "error"
                  ? "text-rose-300"
                  : ev.level === "warning"
                    ? "text-amber-200"
                    : ev.level === "success"
                      ? "text-emerald-300"
                      : "text-slate-300"
              }
            >
              {ev.message}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
