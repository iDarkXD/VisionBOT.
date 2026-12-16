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

  // Guild workspace lands on the 5-module Hub screen.
  await expect(page.getByRole("button", { name: /Server Design/ }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Server Logs/ }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Server Defense/ }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Server Management/ }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Deploy Changes" })).toBeDisabled();

  // Open Server Configuration for tree & roles editing.
  await page.getByRole("button", { name: /Server Configuration/ }).first().click();
  await page.getByText("qa-channel", { exact: true }).dragTo(page.getByText("QA Category", { exact: true }));
  await page.getByRole("button", { name: /Roles Hierarchy/ }).click();
  await page.getByText("QA Role", { exact: true }).click();
  await page.getByRole("checkbox", { name: "Manage Channels" }).check();
  const request = page.waitForRequest((item) => item.url().endsWith("/deploy"));
  await page.getByRole("button", { name: "Deploy Changes" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Confirm Deploy" }).click();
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
  await page.getByRole("button", { name: /Server Management/ }).first().click();
  await expect(page.getByRole("button", { name: "Rollback" })).toBeDisabled();
  await expect(page.getByText(/Unsaved changes/)).toBeVisible();
  socket.send(JSON.stringify({ ...event, terminal: true, level: "success", message: "QA finished" }));
  await expect(page.getByRole("button", { name: "Rollback" })).toBeEnabled();
  await expect(page.getByText(/Unsaved changes/)).toHaveCount(0);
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
  await page.getByRole("button", { name: /Server Configuration/ }).first().click();
  await page.getByRole("button", { name: "Category", exact: true }).click();
  await expect(page.getByText(/Unsaved changes/)).toBeVisible();
  await page.getByRole("button", { name: "Remove Draft" }).click();
  await expect(page.getByText(/Unsaved changes/)).toHaveCount(0);
  await page.getByRole("button", { name: "Category", exact: true }).click();
  await expect(page.getByText(/Unsaved changes/)).toBeVisible();

  await page.getByRole("button", { name: /Server Management/ }).first().click();
  await expect(page.getByText("<b>QA snapshot</b>", { exact: true })).toBeVisible();
  const request = page.waitForRequest((item) => item.url().endsWith(`/rollback/${snapshotId}`));
  await page.getByRole("button", { name: "Rollback" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Confirm Rollback" }).click();
  expect((await request).method()).toBe("POST");
  await expect(page.getByText("QA rollback rejected").first()).toBeVisible();
  await expect(page.getByText(/Unsaved changes/)).toBeVisible();
});

test("modules support bulk multi-select styling, server design presets, defense tabs, and logs", async ({
  page, context,
}) => {
  await signInFixture(context);
  await page.goto(`/dashboard/${guildId}`);

  // Server Configuration multi-select
  await page.getByRole("button", { name: /Server Configuration/ }).first().click();
  await page.getByRole("checkbox", { name: "Select channel qa-channel" }).check();
  await expect(page.getByText(/Bulk Selection:/)).toBeVisible();
  await expect(page.getByText("1 channel")).toBeVisible();

  // Open Server Design via Bulk Action Bar -> lands on clean Design Hub cards
  await page.getByRole("button", { name: "Open Design Studio" }).click();
  await expect(page.getByText(/Server Design — Choose a Studio Menu/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Open Categories Style/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Open Channels Style/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Open Roles Style/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Open Theme Presets/ })).toBeVisible();

  // Open Channels Style -> type name -> pick deduplicated symbol -> browse 9-tile fonts slider
  await page.getByRole("button", { name: /Open Channels Style/ }).click();
  await page.getByLabel(/Write Name & Live Output/).fill("vip lounge");
  await page.getByRole("button", { name: /Deco Symbols/ }).click();
  await page.getByRole("button", { name: "Add symbol ★" }).click();
  await expect(page.getByLabel("Left Characters (Prefix)")).toHaveValue(/★/);
  await page.getByRole("button", { name: /Fonts \(18\)/ }).click();
  await page.getByRole("button", { name: "Next Unicode Fonts" }).click();
  await expect(page.getByRole("button", { name: /Bold Gothic/ })).toBeVisible();

  // Return to Design Hub -> open Theme Presets -> apply UniversoCraft Network
  await page.getByRole("button", { name: /Design Hub/ }).click();
  await page.getByRole("button", { name: /Open Theme Presets/ }).click();
  await page.getByRole("button", { name: "Apply UniversoCraft Network" }).click();
  await expect(page.getByText(/Unsaved changes/)).toBeVisible();

  // Server Defense shows two-level Hub -> Anti-Raid & Anti-Nuke + Moderation & AutoMod
  await page.getByRole("button", { name: /Server Defense/ }).first().click();
  await page.getByRole("button", { name: /Open Anti-Raid & Anti-Nuke/ }).click();
  await page.getByRole("button", { name: /Open Anti-Nuke Limits/ }).click();
  await expect(page.getByRole("heading", { name: "Wick-Style Anti-Nuke Protection" })).toBeVisible();

  await page.getByRole("button", { name: /Anti-Raid Menu/ }).click();
  await page.getByRole("button", { name: /Defense Hub/ }).click();
  await page.getByRole("button", { name: /Open Moderation & AutoMod/ }).click();
  await page.getByRole("button", { name: /Open Cases & Escalation/ }).click();
  await expect(page.getByRole("heading", { name: /Numbered Moderation Cases/ })).toBeVisible();

  // Server Logs shows stream & routing tabs
  await page.getByRole("button", { name: /Server Logs/ }).first().click();
  await expect(page.getByRole("button", { name: /Refresh Stream/ })).toBeVisible();
  await page.getByRole("button", { name: /Channels & Trackers/ }).click();
  await expect(page.getByText("Enable Discord Event Logging")).toBeVisible();
});
