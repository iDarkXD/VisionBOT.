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

export interface SnapshotDetail {
  id: string;
  guild_id: string;
  created_by: string;
  label: string;
  created_at: string;
  tree: GuildTree;
}

export interface GuildMemberSummary {
  user_id: string;
  username: string;
  display_name: string;
  avatar: string | null;
  bot: boolean;
  role_ids: string[];
  joined_at: string | null;
  communication_disabled_until: string | null;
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

export type AntiRaidAction = "alert" | "quarantine" | "kick" | "ban" | "lockdown";
export type ModRuleAction =
  | "log"
  | "delete"
  | "delete_warn"
  | "timeout"
  | "quarantine"
  | "kick"
  | "ban";
export type EscalationAction = "timeout" | "quarantine" | "kick" | "ban";
export type AntiNukePunishment = "alert" | "strip_roles" | "quarantine" | "kick" | "ban";

export interface StrikeEscalationRule {
  threshold: number;
  action: EscalationAction;
  duration_minutes: number;
}

export interface ModerationSettings {
  enabled: boolean;
  log_channel_id: string | null;
  blocked_words: string[];
  severe_blocked_words: string[];
  anti_evasion_enabled: boolean;
  block_invites: boolean;
  block_links: boolean;
  allowed_link_domains: string[];
  block_url_shorteners: boolean;
  block_phishing_domains: boolean;
  blocked_file_extensions: string[];
  max_mentions: number;
  spam_max_messages: number;
  spam_window_seconds: number;
  block_duplicate_messages: boolean;
  max_caps_percent: number;
  max_emojis: number;
  max_newlines: number;
  block_zalgo: boolean;
  auto_delete_violations: boolean;
  auto_timeout_minutes: number;
  word_action: ModRuleAction;
  link_action: ModRuleAction;
  spam_action: ModRuleAction;
  strike_expiry_days: number;
  escalation_rules: StrikeEscalationRule[];
  exempt_role_ids: string[];
  exempt_channel_ids: string[];
}

export interface AntiRaidSettings {
  enabled: boolean;
  log_channel_id: string | null;
  quarantine_role_id: string | null;
  verified_role_id: string | null;
  verification_channel_id: string | null;
  join_threshold: number;
  join_window_seconds: number;
  min_account_age_hours: number;
  block_no_avatar: boolean;
  detect_username_clones: boolean;
  clone_threshold: number;
  action: AntiRaidAction;
  lockdown_slowmode_seconds: number;
  panic_active: boolean;
  panic_pause_invites: boolean;
  panic_lock_channels: boolean;
  panic_auto_unlock_minutes: number;
  exempt_role_ids: string[];
}

export interface AntiNukeSettings {
  enabled: boolean;
  log_channel_id: string | null;
  quarantine_role_id: string | null;
  punishment: AntiNukePunishment;
  window_seconds: number;
  max_channel_deletes: number;
  max_channel_creates: number;
  max_role_deletes: number;
  max_bans: number;
  max_kicks: number;
  max_webhooks: number;
  block_unauthorized_bots: boolean;
  block_dangerous_role_grants: boolean;
  auto_panic_on_nuke: boolean;
  trusted_user_ids: string[];
  trusted_role_ids: string[];
  trusted_bot_ids: string[];
}

export interface ModerationCase {
  id: string;
  guild_id: string;
  case_number: number;
  target_user_id: string;
  moderator_id: string | null;
  action: string;
  reason: string | null;
  strikes: number;
  active: boolean;
  expires_at: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface PanicLockdownResponse {
  panic_active: boolean;
  channels_updated: number;
  slowmode_seconds: number;
  message: string;
}

export interface LogsSettings {
  enabled: boolean;
  log_channel_id: string | null;
  message_log_channel_id: string | null;
  member_log_channel_id: string | null;
  server_log_channel_id: string | null;
  voice_log_channel_id: string | null;
  track_messages: boolean;
  track_message_sends: boolean;
  track_message_bulk_delete: boolean;
  track_members: boolean;
  track_member_updates: boolean;
  track_bans: boolean;
  track_channels: boolean;
  track_roles: boolean;
  track_voice: boolean;
  track_interactions: boolean;
}

export interface GuildSettings {
  moderation: ModerationSettings;
  antiraid: AntiRaidSettings;
  antinuke: AntiNukeSettings;
  logs: LogsSettings;
}

export interface GuildSettingsUpdate {
  moderation?: ModerationSettings;
  antiraid?: AntiRaidSettings;
  antinuke?: AntiNukeSettings;
  logs?: LogsSettings;
}

export interface AuditLogEntry {
  id: string;
  guild_id: string;
  actor_id: string | null;
  job_id: string | null;
  action: string;
  status: string;
  summary: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface AuditLogFilters {
  limit?: number;
  offset?: number;
  action?: string;
  status?: string;
  actor_id?: string;
  search?: string;
}
