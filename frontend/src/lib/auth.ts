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

export const { handlers, auth, signIn, signOut } = NextAuth(() => ({
  secret: authSecret(),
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
        if (profile && typeof profile === "object" && "id" in profile) {
          token.discordUserId = String(profile.id);
        }
        token.backendToken = undefined;
        token.backendTokenExpiresAt = undefined;
      }
      if (
        typeof token.discordAccessToken === "string" &&
        (!token.backendTokenExpiresAt || Date.now() >= token.backendTokenExpiresAt)
      ) {
        const refreshed = await exchangeDiscordTokenForBackendJwt(token.discordAccessToken);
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
