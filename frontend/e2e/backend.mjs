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
  response.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  response.setHeader("Content-Type", "application/json");
  function reply(status, payload) {
    response.writeHead(status).end(JSON.stringify(payload));
  }
  if (request.method === "OPTIONS" || request.url === "/health") {
    return reply(200, {});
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
  if (request.url === `/guilds/${guildId}/snapshots`) {
    return reply(200, [{
      id: snapshotId, guild_id: guildId, kind: "manual", label: "<b>QA snapshot</b>",
      created_by: null, created_at: publishedAt,
    }]);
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
