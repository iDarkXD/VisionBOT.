import type {
  AuditLogEntry,
  AuditLogFilters,
  DeployAcceptedResponse,
  GuildMemberSummary,
  GuildSettings,
  GuildSettingsUpdate,
  GuildSummary,
  GuildTree,
  ModerationCase,
  PanicLockdownResponse,
  SnapshotDetail,
  SnapshotSummary,
} from "@/types/visionbot";

function getApiBaseUrl(): string {
  if (typeof window === "undefined") {
    return (
      process.env.INTERNAL_API_URL ??
      process.env.NEXT_PUBLIC_API_URL ??
      "http://localhost:8000"
    );
  }
  return process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
}

export function getWsBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_WS_URL;
  if (configured) {
    return configured.replace(/\/$/, "");
  }
  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
  return apiUrl.replace(/^http/i, "ws").replace(/\/$/, "");
}

export function buildWsProtocols(backendToken: string): string[] {
  return ["visionbot", `bearer.${backendToken}`];
}

export class ApiClientError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function refreshClientBackendToken(): Promise<string | null> {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const response = await fetch("/api/auth/session", { cache: "no-store" });
    if (!response.ok) {
      return null;
    }
    const session = (await response.json()) as { backendToken?: unknown };
    return typeof session.backendToken === "string" && session.backendToken.length > 0
      ? session.backendToken
      : null;
  } catch {
    return null;
  }
}

async function apiFetch<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    backendToken: string;
    extraHeaders?: Record<string, string>;
    body?: unknown;
    onTokenRefreshed?: (nextToken: string) => void;
  },
): Promise<T> {
  const send = (token: string) =>
    fetch(`${getApiBaseUrl()}${path}`, {
      method: options.method ?? "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...options.extraHeaders,
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
    });

  let response = await send(options.backendToken);

  if (response.status === 401 && typeof window !== "undefined") {
    const refreshedToken = await refreshClientBackendToken();
    if (refreshedToken && refreshedToken !== options.backendToken) {
      options.onTokenRefreshed?.(refreshedToken);
      response = await send(refreshedToken);
    }
  }

  if (!response.ok) {
    let detail = `Request failed with status ${response.status}`;
    try {
      const parsed = (await response.json()) as { detail?: unknown };
      if (typeof parsed.detail === "string") {
        detail = parsed.detail;
      } else if (Array.isArray(parsed.detail)) {
        const messages = parsed.detail.slice(0, 3).flatMap((issue: unknown) => {
          if (!issue || typeof issue !== "object" || !("msg" in issue) ||
            typeof issue.msg !== "string") return [];
          const pathLoc = "loc" in issue && Array.isArray(issue.loc) ? issue.loc.join(".") : "";
          return [pathLoc ? `${issue.msg} (${pathLoc})` : issue.msg];
        });
        if (messages.length) detail = messages.join(" · ");
      }
    } catch {
      // Keep default HTTP status message
    }
    throw new ApiClientError(response.status, detail);
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export async function fetchManageableGuilds(
  backendToken: string,
  discordAccessToken: string,
): Promise<GuildSummary[]> {
  return apiFetch<GuildSummary[]>("/auth/guilds", {
    backendToken,
    extraHeaders: { "X-Discord-Access-Token": discordAccessToken },
  });
}

export async function fetchGuildTree(
  guildId: string,
  backendToken: string,
  onTokenRefreshed?: (nextToken: string) => void,
): Promise<GuildTree> {
  return apiFetch<GuildTree>(`/guilds/${encodeURIComponent(guildId)}/tree`, {
    backendToken,
    onTokenRefreshed,
  });
}

export async function fetchGuildSnapshots(
  guildId: string,
  backendToken: string,
  onTokenRefreshed?: (nextToken: string) => void,
): Promise<SnapshotSummary[]> {
  return apiFetch<SnapshotSummary[]>(`/guilds/${encodeURIComponent(guildId)}/snapshots`, {
    backendToken,
    onTokenRefreshed,
  });
}

export async function createGuildSnapshot(
  guildId: string,
  backendToken: string,
  label?: string,
  onTokenRefreshed?: (nextToken: string) => void,
): Promise<SnapshotSummary> {
  return apiFetch<SnapshotSummary>(`/guilds/${encodeURIComponent(guildId)}/snapshots`, {
    method: "POST",
    backendToken,
    body: label ? { label } : {},
    onTokenRefreshed,
  });
}

export async function fetchGuildSnapshotDetail(
  guildId: string,
  snapshotId: string,
  backendToken: string,
  onTokenRefreshed?: (nextToken: string) => void,
): Promise<SnapshotDetail> {
  return apiFetch<SnapshotDetail>(
    `/guilds/${encodeURIComponent(guildId)}/snapshots/${encodeURIComponent(snapshotId)}`,
    {
      backendToken,
      onTokenRefreshed,
    },
  );
}

export async function deleteGuildSnapshot(
  guildId: string,
  snapshotId: string,
  backendToken: string,
  onTokenRefreshed?: (nextToken: string) => void,
): Promise<void> {
  return apiFetch<void>(
    `/guilds/${encodeURIComponent(guildId)}/snapshots/${encodeURIComponent(snapshotId)}`,
    {
      method: "DELETE",
      backendToken,
      onTokenRefreshed,
    },
  );
}

export async function deployGuildTree(
  guildId: string,
  plan: GuildTree,
  backendToken: string,
  label?: string,
  onTokenRefreshed?: (nextToken: string) => void,
): Promise<DeployAcceptedResponse> {
  return apiFetch<DeployAcceptedResponse>(`/guilds/${encodeURIComponent(guildId)}/deploy`, {
    method: "POST",
    backendToken,
    body: {
      plan,
      ...(label ? { label } : {}),
    },
    onTokenRefreshed,
  });
}

export async function rollbackGuildSnapshot(
  guildId: string,
  snapshotId: string,
  backendToken: string,
  label?: string,
  onTokenRefreshed?: (nextToken: string) => void,
): Promise<DeployAcceptedResponse> {
  return apiFetch<DeployAcceptedResponse>(
    `/guilds/${encodeURIComponent(guildId)}/rollback/${encodeURIComponent(snapshotId)}`,
    {
      method: "POST",
      backendToken,
      body: label ? { label } : {},
      onTokenRefreshed,
    },
  );
}

export async function fetchGuildSettings(
  guildId: string,
  backendToken: string,
  onTokenRefreshed?: (nextToken: string) => void,
): Promise<GuildSettings> {
  return apiFetch<GuildSettings>(`/guilds/${encodeURIComponent(guildId)}/settings`, {
    backendToken,
    onTokenRefreshed,
  });
}

export async function updateGuildSettings(
  guildId: string,
  payload: GuildSettingsUpdate,
  backendToken: string,
  onTokenRefreshed?: (nextToken: string) => void,
): Promise<GuildSettings> {
  return apiFetch<GuildSettings>(`/guilds/${encodeURIComponent(guildId)}/settings`, {
    method: "PATCH",
    backendToken,
    body: payload,
    onTokenRefreshed,
  });
}

export async function fetchGuildAuditLogs(
  guildId: string,
  backendToken: string,
  options?: AuditLogFilters & { onTokenRefreshed?: (nextToken: string) => void },
): Promise<AuditLogEntry[]> {
  const params = new URLSearchParams();
  if (options?.limit !== undefined) params.set("limit", String(options.limit));
  if (options?.offset !== undefined) params.set("offset", String(options.offset));
  if (options?.action?.trim()) params.set("action", options.action.trim());
  if (options?.status?.trim()) params.set("status", options.status.trim());
  if (options?.actor_id?.trim()) params.set("actor_id", options.actor_id.trim());
  if (options?.search?.trim()) params.set("search", options.search.trim());
  const query = params.toString();
  return apiFetch<AuditLogEntry[]>(
    `/guilds/${encodeURIComponent(guildId)}/audit-logs${query ? `?${query}` : ""}`,
    {
      backendToken,
      onTokenRefreshed: options?.onTokenRefreshed,
    },
  );
}

export async function fetchGuildMembers(
  guildId: string,
  backendToken: string,
  options?: { limit?: number; search?: string; onTokenRefreshed?: (nextToken: string) => void },
): Promise<GuildMemberSummary[]> {
  const params = new URLSearchParams();
  if (options?.limit !== undefined) params.set("limit", String(options.limit));
  if (options?.search?.trim()) params.set("search", options.search.trim());
  const query = params.toString();
  return apiFetch<GuildMemberSummary[]>(
    `/guilds/${encodeURIComponent(guildId)}/members${query ? `?${query}` : ""}`,
    {
      backendToken,
      onTokenRefreshed: options?.onTokenRefreshed,
    },
  );
}

export async function updateGuildMemberRoles(
  guildId: string,
  memberId: string,
  roleIds: string[],
  backendToken: string,
  reason?: string,
  onTokenRefreshed?: (nextToken: string) => void,
): Promise<GuildMemberSummary> {
  return apiFetch<GuildMemberSummary>(
    `/guilds/${encodeURIComponent(guildId)}/members/${encodeURIComponent(memberId)}/roles`,
    {
      method: "PATCH",
      backendToken,
      body: { role_ids: roleIds, ...(reason ? { reason } : {}) },
      onTokenRefreshed,
    },
  );
}

export async function timeoutGuildMember(
  guildId: string,
  memberId: string,
  durationMinutes: number,
  backendToken: string,
  reason?: string,
  onTokenRefreshed?: (nextToken: string) => void,
): Promise<GuildMemberSummary> {
  return apiFetch<GuildMemberSummary>(
    `/guilds/${encodeURIComponent(guildId)}/members/${encodeURIComponent(memberId)}/timeout`,
    {
      method: "POST",
      backendToken,
      body: { duration_minutes: durationMinutes, ...(reason ? { reason } : {}) },
      onTokenRefreshed,
    },
  );
}

export async function fetchGuildCases(
  guildId: string,
  backendToken: string,
  options?: {
    target_user_id?: string;
    active_only?: boolean;
    limit?: number;
    onTokenRefreshed?: (nextToken: string) => void;
  },
): Promise<ModerationCase[]> {
  const params = new URLSearchParams();
  if (options?.target_user_id?.trim()) params.set("target_user_id", options.target_user_id.trim());
  if (options?.active_only) params.set("active_only", "true");
  if (options?.limit !== undefined) params.set("limit", String(options.limit));
  const query = params.toString();
  return apiFetch<ModerationCase[]>(
    `/guilds/${encodeURIComponent(guildId)}/cases${query ? `?${query}` : ""}`,
    {
      backendToken,
      onTokenRefreshed: options?.onTokenRefreshed,
    },
  );
}

export async function createGuildCase(
  guildId: string,
  payload: {
    target_user_id: string;
    action: "warn" | "timeout" | "quarantine" | "kick" | "ban" | "unquarantine" | "unban";
    reason?: string;
    strikes?: number;
    duration_minutes?: number;
    execute_action?: boolean;
  },
  backendToken: string,
  onTokenRefreshed?: (nextToken: string) => void,
): Promise<ModerationCase> {
  return apiFetch<ModerationCase>(`/guilds/${encodeURIComponent(guildId)}/cases`, {
    method: "POST",
    backendToken,
    body: payload,
    onTokenRefreshed,
  });
}

export async function updateGuildCase(
  guildId: string,
  caseId: string,
  payload: { active?: boolean; reason?: string },
  backendToken: string,
  onTokenRefreshed?: (nextToken: string) => void,
): Promise<ModerationCase> {
  return apiFetch<ModerationCase>(
    `/guilds/${encodeURIComponent(guildId)}/cases/${encodeURIComponent(caseId)}`,
    {
      method: "PATCH",
      backendToken,
      body: payload,
      onTokenRefreshed,
    },
  );
}

export async function toggleGuildLockdown(
  guildId: string,
  enable: boolean,
  backendToken: string,
  slowmodeSeconds?: number,
  onTokenRefreshed?: (nextToken: string) => void,
): Promise<PanicLockdownResponse> {
  return apiFetch<PanicLockdownResponse>(
    `/guilds/${encodeURIComponent(guildId)}/defense/lockdown`,
    {
      method: "POST",
      backendToken,
      body: { enable, ...(slowmodeSeconds !== undefined ? { slowmode_seconds: slowmodeSeconds } : {}) },
      onTokenRefreshed,
    },
  );
}
