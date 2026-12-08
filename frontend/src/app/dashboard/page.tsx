import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Layers, LogOut, Shield, Server } from "lucide-react";
import { auth, getServerDiscordAccessToken, signOut } from "@/lib/auth";
import { ApiClientError, fetchManageableGuilds } from "@/lib/api";
import type { GuildSummary } from "@/types/visionbot";

export default async function DashboardPage() {
  const session = await auth();
  const discordAccessToken = await getServerDiscordAccessToken();

  if (!session?.backendToken || !discordAccessToken) {
    redirect("/login");
  }

  let guilds: GuildSummary[] = [];
  let loadError: string | null = null;

  try {
    guilds = await fetchManageableGuilds(session.backendToken, discordAccessToken);
  } catch (err) {
    loadError =
      err instanceof ApiClientError
        ? err.message
        : "Unable to load your administrable Discord servers.";
  }

  return (
    <div className="min-h-screen bg-surface-950">
      <header className="border-b border-slate-800 bg-surface-900/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-500/20 text-brand-400">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <span className="text-lg font-bold text-white">VisionBOT</span>
              <span className="ml-2 rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                Control Plane
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <span className="text-sm text-slate-300">{session.user?.name ?? "Admin"}</span>
            <form
              action={async () => {
                "use server";
                await signOut({ redirectTo: "/login" });
              }}
            >
              <button
                type="submit"
                className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-surface-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-surface-700"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-10">
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-white">Select a Discord Server</h1>
          <p className="mt-1 text-sm text-slate-400">
            Showing servers where you hold <strong className="text-slate-200">Administrator</strong>{" "}
            or <strong className="text-slate-200">Manage Guild</strong> permissions.
          </p>
        </div>

        {loadError ? (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-5 text-sm text-rose-200">
            {loadError}
          </div>
        ) : guilds.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-surface-900 p-10 text-center">
            <Server className="mx-auto mb-3 h-8 w-8 text-slate-500" />
            <p className="text-sm font-medium text-slate-200">No administrable servers found</p>
            <p className="mt-1 text-xs text-slate-400">
              Make sure you have Administrator or Manage Guild permissions on at least one server.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {guilds.map((guild) => (
              <Link
                key={guild.id}
                href={`/dashboard/${guild.id}`}
                className="group flex flex-col justify-between rounded-xl border border-slate-800 bg-surface-900 p-5 transition hover:border-brand-500/60 hover:bg-surface-800"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-semibold text-white group-hover:text-brand-400">
                      {guild.name}
                    </h2>
                    <p className="mt-0.5 font-mono text-xs text-slate-500">{guild.id}</p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                    <Shield className="h-3 w-3" />
                    {guild.owner ? "Owner" : "Manager"}
                  </span>
                </div>

                <div className="mt-6 flex items-center justify-between text-xs text-slate-400">
                  <span>Open IaC Studio</span>
                  <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5 group-hover:text-brand-400" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
