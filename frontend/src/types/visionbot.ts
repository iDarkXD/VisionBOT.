export type ChannelType = "text" | "voice" | "announcement" | "stage" | "forum";
export type OverwriteTargetType = "role" | "member";
export type ReconcileEventLevel = "info" | "warning" | "error" | "success";

export interface PermissionOverwriteNode {
  target_type: OverwriteTargetType;
  target_id: string | null;
  target_temp_id: string | null;
  allow: string;
  deny: string;
}

export interface RoleNode {
  id: string | null;
  temp_id: string | null;
  name: string;
  color: number;
  permissions: string;
  hoist: boolean;
  mentionable: boolean;
  position: number;
  is_default: boolean;
  managed: boolean;
  protected: boolean;
  delete: boolean;
}

export interface CategoryNode {
  id: string | null;
  temp_id: string | null;
  name: string;
  position: number;
  overwrites: PermissionOverwriteNode[];
  protected: boolean;
  delete: boolean;
}

export interface ChannelNode {
  id: string | null;
  temp_id: string | null;
  name: string;
  type: ChannelType;
  position: number;
  category_id: string | null;
  category_temp_id: string | null;
  topic: string | null;
  nsfw: boolean;
  slowmode_delay: number;
  bitrate: number | null;
  user_limit: number | null;
  overwrites: PermissionOverwriteNode[];
  protected: boolean;
  delete: boolean;
}

export interface GuildTree {
  schema_version: "1.0";
  guild_id: string;
  guild_name: string;
  captured_at: string;
  roles: RoleNode[];
  categories: CategoryNode[];
  channels: ChannelNode[];
}

export interface GuildSummary {
  id: string;
  name: string;
  icon: string | null;
  owner: boolean;
  permissions: string;
}

export interface SnapshotSummary {
  id: string;
  guild_id: string;
  kind: string;
  label: string | null;
  created_by: string | null;
  created_at: string;
}

export interface DeployAcceptedResponse {
  job_id: string;
  guild_id: string;
  pre_deploy_snapshot_id: string;
  status: "queued";
  ws_url: string;
}

export interface ReconcileEvent {
  job_id: string;
  guild_id: string;
  phase: number;
  level: ReconcileEventLevel;
  message: string;
  timestamp: string;
  terminal: boolean;
}
