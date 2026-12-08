import { expect, test, type BrowserContext, type WebSocketRoute } from "@playwright/test";
import { encode } from "next-auth/jwt";
import {
  apiOrigin, authSecret, backendToken, categoryId, channelId, discordGrant,
  guildId, jobId, jobPath, roleId, snapshotId, webOrigin,
} from "./settings";

async function signInFixture(context: BrowserContext, expired = false) {
  const name = "authjs.session-token";
  const value = await encode({
    salt: name,
    secret: authSecret,
    token: {
      name: "QA user",
      discordAccessToken: discordGrant,
      backendToken: expired ? "expired-fixture-token" : backendToken,
      backendTokenExpiresAt: expired ? 1 : Date.now() + 3_600_000,
    },
  });
  await context.addCookies([{ name, value, url: webOrigin, httpOnly: true, sameSite: "Lax" }]);
}

test("unauthenticated pages redirect and OAuth starts with a CSRF state", async ({ page }) => {
  await page.route("https://discord.com/**", (route) => route.fulfill({ body: "QA OAuth" }));
  await page.goto("/dashboard");
  await expect(page).toHaveURL("/login");
  const oauth = page.waitForRequest((request) =>
    request.url().startsWith("https://discord.com/") &&
    new URL(request.url()).pathname.endsWith("/oauth2/authorize"),
  );
  await page.getByRole("button", { name: "Continue with Discord OAuth2" }).click();
  const url = new URL((await oauth).url());
  expect(url.searchParams.get("state")).toBeTruthy();
  expect(url.searchParams.get("code_challenge")).toBeTruthy();
});

test("dashboard uses a refreshed backend token without exposing the Discord grant", async ({
  page, context,
}) => {
  await signInFixture(context, true);
  await page.goto("/dashboard");
  await expect(page.getByRole("link", { name: /VisionBOT QA server/ })).toBeVisible();
  const session = await (await page.request.get("/api/auth/session")).json();
  expect(session.backendToken).toBe(backendToken);
  expect(JSON.stringify(session)).not.toContain(discordGrant);
});

test("editor preserves IDs and BigInt permissions, and waits for a terminal event", async ({
  page, context,
}) => {
  await signInFixture(context);
  const socketReady = Promise.withResolvers<WebSocketRoute>();
  await page.routeWebSocket(`${apiOrigin.replace("http", "ws")}${jobPath}`, socketReady.resolve);
  await page.goto(`/dashboard/${guildId}`);
  await expect(page.getByText("<b>QA snapshot</b>", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Deploy Changes" })).toBeDisabled();
  await page.getByText("qa-channel", { exact: true }).dragTo(page.getByText("QA Category", { exact: true }));
  await page.getByRole("button", { name: /Roles Hierarchy/ }).click();
  await page.getByText("QA Role", { exact: true }).click();
  await page.getByRole("checkbox", { name: "Manage Channels" }).check();
  const request = page.waitForRequest((item) => item.url().endsWith("/deploy"));
  await page.getByRole("button", { name: "Deploy Changes" }).click();
  const body = (await request).postDataJSON();
  expect(body.plan.guild_id).toBe(guildId);
  expect(body.plan.channels.find((channel: { id: string }) => channel.id === channelId).category_id)
    .toBe(categoryId);
  expect(body.plan.roles.find((role: { id: string }) => role.id === roleId).permissions)
    .toBe(((1n << 54n) | 16n).toString());

  const socket = await socketReady.promise;
  const event = {
    job_id: jobId, guild_id: guildId, phase: 6, timestamp: "2026-12-08T00:00:00Z",
  };
  socket.send(JSON.stringify({ ...event, terminal: false, level: "warning", message: "Still running" }));
  await expect(page.getByText("Still running")).toBeVisible();
  await expect(page.getByRole("button", { name: "Rollback" })).toBeDisabled();
  await expect(page.getByText("Unsaved changes")).toBeVisible();
  socket.send(JSON.stringify({ ...event, terminal: true, level: "success", message: "QA finished" }));
  await expect(page.getByRole("button", { name: "Rollback" })).toBeEnabled();
  await expect(page.getByText("Unsaved changes")).toHaveCount(0);
});

test("snapshot action queues the selected snapshot and preserves the editor on failure", async ({
  page, context,
}) => {
  await signInFixture(context);
  await page.routeWebSocket(`${apiOrigin.replace("http", "ws")}${jobPath}`, (socket) => {
    socket.send(JSON.stringify({
      job_id: jobId, guild_id: guildId, phase: 0, level: "error",
      terminal: true, message: "QA rollback rejected", timestamp: "2026-12-08T00:00:00Z",
    }));
  });
  await page.goto(`/dashboard/${guildId}`);
  await page.getByRole("button", { name: "Category", exact: true }).click();
  await expect(page.getByText("Unsaved changes")).toBeVisible();
  const request = page.waitForRequest((item) => item.url().endsWith(`/rollback/${snapshotId}`));
  await page.getByRole("button", { name: "Rollback" }).click();
  expect((await request).method()).toBe("POST");
  await expect(page.getByText("QA rollback rejected").first()).toBeVisible();
  await expect(page.getByText("Unsaved changes")).toBeVisible();
  await expect(page.getByRole("button", { name: /Channels & Categories/ })).toBeEnabled();
});
