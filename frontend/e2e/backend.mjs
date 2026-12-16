import { createServer } from "node:http";
import {
  apiOrigin, backendToken, categoryId, channelId, discordGrant,
  guildId, jobId, jobPath, roleId, snapshotId, webOrigin,
} from "./settings.ts";

const guildName = "VisionBOT QA server";
const publishedAt = "2026-12-08T00:00:00Z";
const role = {
  id: roleId, temp_id: null, name: "QA Role", permissions: "18014398509481984",
  color: 0, hoist: false, mentionable: false, position: 1,
  is_default: false, managed: false, protected: false, delete: false,
};
const tree = {
  schema_version: "1.0", guild_id: guildId, guild_name: guildName, captured_at: publishedAt,
  roles: [role],
  categories: [{
    id: categoryId, temp_id: null, name: "QA Category", position: 0,
    overwrites: [], protected: false, delete: false,
  }],
  channels: [{
    id: channelId, temp_id: null, name: "qa-channel", type: "text", position: 0,
    category_id: null, category_temp_id: null, topic: null, nsfw: false,
    slowmode_delay: 0, bitrate: null, user_limit: null,
    overwrites: [], protected: false, delete: false,
  }],
};

const server = createServer(async (request, response) => {
  response.setHeader("Access-Control-Allow-Origin", webOrigin);
  response.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  response.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
  response.setHeader("Content-Type", "application/json");
  function reply(status, payload) {
    response.writeHead(status).end(JSON.stringify(payload));
  }
  if (request.method === "OPTIONS" || request.url === "/health" || request.url === "/ready") {
    return reply(200, { status: "ok" });
  }
  if (request.url === "/auth/discord/session") {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString());
    if (body.discord_access_token !== discordGrant) return reply(401, {});
    return reply(200, { access_token: backendToken, token_type: "bearer", expires_in: 3600 });
  }
  if (request.headers.authorization !== `Bearer ${backendToken}`) {
    return reply(401, { detail: "Invalid QA bearer" });
  }
  if (request.url === "/auth/guilds") {
    if (request.headers["x-discord-access-token"] !== discordGrant) {
      return reply(403, { detail: "Invalid QA Discord grant" });
    }
    return reply(200, [{ id: guildId, name: guildName, icon: null, owner: true, permissions: "8" }]);
  }
  if (request.url === `/guilds/${guildId}/tree`) return reply(200, tree);
  if (request.url === `/guilds/${guildId}/snapshots` && request.method === "GET") {
    return reply(200, [{
      id: snapshotId, guild_id: guildId, kind: "manual", label: "<b>QA snapshot</b>",
      created_by: null, created_at: publishedAt,
    }]);
  }
  if (request.url === `/guilds/${guildId}/snapshots` && request.method === "POST") {
    request.resume();
    return reply(201, {
      id: snapshotId, guild_id: guildId, kind: "manual", label: "Manual dashboard snapshot",
      created_by: null, created_at: publishedAt,
    });
  }
  if (request.url === `/guilds/${guildId}/snapshots/${snapshotId}` && request.method === "GET") {
    return reply(200, {
      id: snapshotId, guild_id: guildId, created_by: "200", label: "<b>QA snapshot</b>",
      created_at: publishedAt, tree,
    });
  }
  if (request.url === `/guilds/${guildId}/snapshots/${snapshotId}` && request.method === "DELETE") {
    response.writeHead(204).end();
    return;
  }
  if (request.url?.startsWith(`/guilds/${guildId}/members`) && request.method === "GET") {
    return reply(200, [{
      user_id: "777", username: "qa_member", display_name: "QA Member",
      avatar: null, bot: false, role_ids: [roleId],
      joined_at: publishedAt, communication_disabled_until: null,
    }]);
  }
  if (request.url?.startsWith(`/guilds/${guildId}/cases`) && request.method === "GET") {
    return reply(200, []);
  }
  if (request.url === `/guilds/${guildId}/defense/lockdown` && request.method === "POST") {
    request.resume();
    return reply(200, { panic_active: true, channels_updated: 1, slowmode_seconds: 15, message: "Locked." });
  }
  if (request.url === `/guilds/${guildId}/settings`) {
    request.resume();
    return reply(200, {
      moderation: {
        enabled: false, log_channel_id: null, blocked_words: [], severe_blocked_words: [],
        anti_evasion_enabled: true, block_invites: false, block_links: false,
        allowed_link_domains: [], block_url_shorteners: false, block_phishing_domains: false,
        blocked_file_extensions: [], max_mentions: 0, spam_max_messages: 0,
        spam_window_seconds: 5, block_duplicate_messages: false, max_caps_percent: 0,
        max_emojis: 0, max_newlines: 0, block_zalgo: false, auto_delete_violations: true,
        auto_timeout_minutes: 0, word_action: "delete_warn", link_action: "delete_warn",
        spam_action: "delete_warn", strike_expiry_days: 30, escalation_rules: [],
        exempt_role_ids: [], exempt_channel_ids: [],
      },
      antiraid: {
        enabled: false, log_channel_id: null, quarantine_role_id: null,
        verified_role_id: null, verification_channel_id: null, join_threshold: 6,
        join_window_seconds: 10, min_account_age_hours: 0, block_no_avatar: false,
        detect_username_clones: false, clone_threshold: 3, action: "alert",
        lockdown_slowmode_seconds: 15, panic_active: false, panic_pause_invites: true,
        panic_lock_channels: true, panic_auto_unlock_minutes: 15, exempt_role_ids: [],
      },
      antinuke: {
        enabled: false, log_channel_id: null, quarantine_role_id: null,
        punishment: "quarantine", window_seconds: 60, max_channel_deletes: 2,
        max_channel_creates: 4, max_role_deletes: 2, max_bans: 3, max_kicks: 3,
        max_webhooks: 2, block_unauthorized_bots: true, block_dangerous_role_grants: true,
        auto_panic_on_nuke: true, trusted_user_ids: [], trusted_role_ids: [],
        trusted_bot_ids: [],
      },
      logs: {
        enabled: false, log_channel_id: null,
        message_log_channel_id: null, member_log_channel_id: null,
        server_log_channel_id: null, voice_log_channel_id: null,
        track_messages: true, track_message_sends: false, track_message_bulk_delete: true,
        track_members: true, track_member_updates: true, track_bans: true,
        track_channels: true, track_roles: true, track_voice: true, track_interactions: true,
      },
    });
  }
  if (request.url?.startsWith(`/guilds/${guildId}/audit-logs`)) {
    return reply(200, []);
  }
  if (request.url === `/guilds/${guildId}/deploy` ||
      request.url === `/guilds/${guildId}/rollback/${snapshotId}`) {
    request.resume();
    return reply(202, {
      job_id: jobId, guild_id: guildId, pre_deploy_snapshot_id: snapshotId,
      status: "queued", ws_url: jobPath,
    });
  }
  return reply(404, { detail: "Unknown QA route" });
});

const address = new URL(apiOrigin);
server.listen(Number(address.port), address.hostname);
