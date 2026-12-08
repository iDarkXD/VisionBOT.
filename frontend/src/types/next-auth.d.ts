import "next-auth";
import "next-auth/jwt";

declare module "next-auth" {
  interface Session {
    backendToken?: string;
    discordUserId?: string;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    discordAccessToken?: string;
    discordUserId?: string;
    backendToken?: string;
    backendTokenExpiresAt?: number;
  }
}
