import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldCheck, Layers, GitBranch, Zap } from "lucide-react";
import { auth, signIn } from "@/lib/auth";

export default async function LoginPage() {
  const session = await auth();
  if (session?.backendToken) {
    redirect("/dashboard");
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6 py-12">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-surface-900 p-8 shadow-2xl">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-500/20 text-brand-400">
            <Layers className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">VisionBOT</h1>
            <p className="text-xs text-slate-400">Discord Infrastructure-as-Code</p>
          </div>
        </div>

        <p className="mb-6 text-sm leading-relaxed text-slate-300">
          Visualize, edit, and deploy Discord server structures with Zero-Trust role hierarchy
          checks, automatic pre-deploy snapshots, and live 6-phase DAG telemetry.
        </p>

        <div className="mb-8 space-y-3 rounded-xl border border-slate-800/80 bg-surface-950/60 p-4 text-xs text-slate-300">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <span>Zero-Trust Administrator &amp; Manage Guild verification</span>
          </div>
          <div className="flex items-center gap-2.5">
            <GitBranch className="h-4 w-4 text-sky-400" />
            <span>Automatic PostgreSQL snapshots before deployment</span>
          </div>
          <div className="flex items-center gap-2.5">
            <Zap className="h-4 w-4 text-amber-400" />
            <span>Real-time WebSocket progress streaming over Redis Pub/Sub</span>
          </div>
        </div>

        <form
          action={async () => {
            "use server";
            await signIn("discord", { redirectTo: "/dashboard" });
          }}
        >
          <button
            type="submit"
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-500 px-4 py-3 text-sm font-semibold text-white transition hover:bg-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-400 focus:ring-offset-2 focus:ring-offset-surface-900"
          >
            Continue with Discord OAuth2
          </button>
        </form>

        <footer className="mt-6 flex items-center justify-center gap-4 border-t border-slate-800/80 pt-4 text-xs text-slate-400">
          <Link href="/terms" className="transition hover:text-slate-200">
            Condiciones del Servicio
          </Link>
          <span aria-hidden="true" className="text-slate-700">
            •
          </span>
          <Link href="/privacy" className="transition hover:text-slate-200">
            Política de Privacidad
          </Link>
        </footer>
      </div>
    </main>
  );
}
