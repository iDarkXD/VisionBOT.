import type {
  DeployAcceptedResponse,
  GuildSummary,
  GuildTree,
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

async function apiFetch<T>(
  path: string,
  options: {
    method?: "GET" | "POST";
    backendToken: string;
    extraHeaders?: Record<string, string>;
    body?: unknown;
  },
): Promise<T> {
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    method: options.method ?? "GET",
    headers: {
      Authorization: `Bearer ${options.backendToken}`,
      ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...options.extraHeaders,
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
  });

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
          const path = "loc" in issue && Array.isArray(issue.loc) ? issue.loc.join(".") : "";
          return [path ? `${issue.msg} (${path})` : issue.msg];
        });
        if (messages.length) detail = messages.join(" · ");
      }
    } catch {
      // Keep default HTTP status message
    }
    throw new ApiClientError(response.status, detail);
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
): Promise<GuildTree> {
  return apiFetch<GuildTree>(`/guilds/${encodeURIComponent(guildId)}/tree`, {
    backendToken,
  });
}

export async function fetchGuildSnapshots(
  guildId: string,
  backendToken: string,
): Promise<SnapshotSummary[]> {
  return apiFetch<SnapshotSummary[]>(`/guilds/${encodeURIComponent(guildId)}/snapshots`, {
    backendToken,
  });
}

export async function deployGuildTree(
  guildId: string,
  plan: GuildTree,
  backendToken: string,
  label?: string,
): Promise<DeployAcceptedResponse> {
  return apiFetch<DeployAcceptedResponse>(`/guilds/${encodeURIComponent(guildId)}/deploy`, {
    method: "POST",
    backendToken,
    body: {
      plan,
      ...(label ? { label } : {}),
    },
  });
}

export async function rollbackGuildSnapshot(
  guildId: string,
  snapshotId: string,
  backendToken: string,
  label?: string,
): Promise<DeployAcceptedResponse> {
  return apiFetch<DeployAcceptedResponse>(
    `/guilds/${encodeURIComponent(guildId)}/rollback/${encodeURIComponent(snapshotId)}`,
    {
      method: "POST",
      backendToken,
      body: label ? { label } : {},
    },
  );
}
