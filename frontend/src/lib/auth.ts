import NextAuth from "next-auth";
import Discord from "next-auth/providers/discord";
import { getToken } from "next-auth/jwt";
import { cookies } from "next/headers";

const INTERNAL_API_URL =
  process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

function authSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.trim().length < 32 || secret.startsWith("replace_with_")) {
    throw new Error("Configure AUTH_SECRET with a strong, environment-specific key.");
  }
  return secret;
}

interface BackendAuthResponse {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  user: {
    user_id: string;
    username: string;
    avatar: string | null;
  };
}

async function exchangeDiscordTokenForBackendJwt(
  discordAccessToken: string,
): Promise<{ token: string; expiresAt: number } | null> {
  try {
    const response = await fetch(`${INTERNAL_API_URL}/auth/discord/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ discord_access_token: discordAccessToken }),
      cache: "no-store",
    });
    if (!response.ok) {
      return null;
    }
    const data = (await response.json()) as BackendAuthResponse;
    return {
      token: data.access_token,
      expiresAt: Date.now() + Math.max(60, data.expires_in - 30) * 1000,
    };
  } catch {
    return null;
  }
}

interface DiscordRefreshResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
}

async function refreshDiscordAccessToken(
  refreshToken: string,
): Promise<{ accessToken: string; refreshToken?: string; expiresAt: number } | null> {
  const clientId = process.env.AUTH_DISCORD_ID ?? process.env.DISCORD_CLIENT_ID ?? "";
  const clientSecret = process.env.AUTH_DISCORD_SECRET ?? process.env.DISCORD_CLIENT_SECRET ?? "";
  if (!clientId || !clientSecret) {
    return null;
  }
  try {
    const body = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    });
    const response = await fetch("https://discord.com/api/v10/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      cache: "no-store",
    });
    if (!response.ok) {
      return null;
    }
    const data = (await response.json()) as DiscordRefreshResponse;
    if (!data.access_token) {
      return null;
    }
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: Date.now() + Math.max(60, (data.expires_in ?? 3600) - 60) * 1000,
    };
  } catch {
    return null;
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth(() => ({
  secret: authSecret(),
  trustHost: true,
  providers: [
    Discord({
      clientId: process.env.AUTH_DISCORD_ID ?? process.env.DISCORD_CLIENT_ID ?? "",
      clientSecret: process.env.AUTH_DISCORD_SECRET ?? process.env.DISCORD_CLIENT_SECRET ?? "",
      issuer: "https://discord.com",
      checks: ["pkce", "state"],
      authorization: {
        params: {
          scope: "identify guilds",
        },
      },
    }),
  ],
  pages: {
    signIn: "/login",
  },
  session: {
    strategy: "jwt",
  },
  callbacks: {
    async jwt({ token, account, profile }) {
      if (account?.access_token) {
        token.discordAccessToken = account.access_token;
        if (typeof account.refresh_token === "string") {
          token.discordRefreshToken = account.refresh_token;
        }
        if (typeof account.expires_at === "number") {
          token.discordExpiresAt = account.expires_at * 1000;
        }
        if (profile && typeof profile === "object" && "id" in profile) {
          token.discordUserId = String(profile.id);
        }
        token.backendToken = undefined;
        token.backendTokenExpiresAt = undefined;
      }

      if (
        typeof token.discordRefreshToken === "string" &&
        typeof token.discordExpiresAt === "number" &&
        Date.now() >= token.discordExpiresAt - 60_000
      ) {
        const refreshedDiscord = await refreshDiscordAccessToken(token.discordRefreshToken);
        if (refreshedDiscord) {
          token.discordAccessToken = refreshedDiscord.accessToken;
          if (refreshedDiscord.refreshToken) {
            token.discordRefreshToken = refreshedDiscord.refreshToken;
          }
          token.discordExpiresAt = refreshedDiscord.expiresAt;
          token.backendToken = undefined;
          token.backendTokenExpiresAt = undefined;
        }
      }

      if (
        typeof token.discordAccessToken === "string" &&
        (!token.backendTokenExpiresAt || Date.now() >= token.backendTokenExpiresAt)
      ) {
        let refreshed = await exchangeDiscordTokenForBackendJwt(token.discordAccessToken);
        if (!refreshed && typeof token.discordRefreshToken === "string") {
          const refreshedDiscord = await refreshDiscordAccessToken(token.discordRefreshToken);
          if (refreshedDiscord) {
            token.discordAccessToken = refreshedDiscord.accessToken;
            if (refreshedDiscord.refreshToken) {
              token.discordRefreshToken = refreshedDiscord.refreshToken;
            }
            token.discordExpiresAt = refreshedDiscord.expiresAt;
            refreshed = await exchangeDiscordTokenForBackendJwt(token.discordAccessToken);
          }
        }
        if (refreshed) {
          token.backendToken = refreshed.token;
          token.backendTokenExpiresAt = refreshed.expiresAt;
        } else {
          token.backendToken = undefined;
          token.backendTokenExpiresAt = undefined;
        }
      }
      return token;
    },
    async session({ session, token }) {
      // Never expose discordAccessToken to client-side session; only pass short-lived VisionBOT JWT.
      session.backendToken =
        typeof token.backendToken === "string" ? token.backendToken : undefined;
      session.discordUserId =
        typeof token.discordUserId === "string" ? token.discordUserId : undefined;
      return session;
    },
  },
}));

export async function getServerDiscordAccessToken(): Promise<string | null> {
  const cookieStore = await cookies();
  const cookieHeader = cookieStore
    .getAll()
    .map((c) => `${c.name}=${c.value}`)
    .join("; ");

  const req = new Request("http://localhost", {
    headers: { cookie: cookieHeader },
  });

  const secureCookie = (process.env.AUTH_URL ?? process.env.NEXTAUTH_URL)?.startsWith("https://");
  const jwtPayload = await getToken({ req, secret: authSecret(), secureCookie });
  return typeof jwtPayload?.discordAccessToken === "string" ? jwtPayload.discordAccessToken : null;
}
