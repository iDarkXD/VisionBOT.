import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, AlertTriangle } from "lucide-react";
import { auth } from "@/lib/auth";
import { ApiClientError, fetchGuildSnapshots, fetchGuildTree } from "@/lib/api";
import { GuildWorkspace } from "@/components/GuildWorkspace";

const SNOWFLAKE_RE = /^\d{15,22}$/;

export default async function GuildDashboardPage({
  params,
}: {
  params: Promise<{ guildId: string }>;
}) {
  const { guildId } = await params;
  const session = await auth();

  if (!session?.backendToken) {
    redirect("/login");
  }

  if (!SNOWFLAKE_RE.test(guildId)) {
    redirect("/dashboard");
  }

  try {
    const [tree, snapshots] = await Promise.all([
      fetchGuildTree(guildId, session.backendToken),
      fetchGuildSnapshots(guildId, session.backendToken),
    ]);

    return (
      <GuildWorkspace
        initialTree={tree}
        initialSnapshots={snapshots}
        backendToken={session.backendToken}
      />
    );
  } catch (err) {
    const message =
      err instanceof ApiClientError
        ? err.message
        : "Unable to load guild structure. Ensure VisionBOT is invited to this server.";

    return (
      <main className="mx-auto max-w-2xl px-6 py-16">
        <Link
          href="/dashboard"
          className="mb-6 inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to server selector
        </Link>
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 p-6">
          <div className="flex items-center gap-2 text-amber-300">
            <AlertTriangle className="h-5 w-5" />
            <h1 className="text-base font-semibold">Cannot open server {guildId}</h1>
          </div>
          <p className="mt-2 text-sm text-slate-300">{message}</p>
        </div>
      </main>
    );
  }
}
