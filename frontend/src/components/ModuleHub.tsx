"use client";

import {
  ArrowRight,
  ClipboardList,
  DatabaseBackup,
  Palette,
  Settings2,
  ShieldAlert,
  Sparkles,
} from "lucide-react";

export type WorkspaceModuleId =
  | "hub"
  | "design"
  | "config"
  | "logs"
  | "defense"
  | "management";

interface ModuleHubProps {
  guildName: string;
  categoriesCount: number;
  channelsCount: number;
  rolesCount: number;
  snapshotsCount: number;
  unsavedChangesCount: number;
  selectedMultiCount: number;
  onSelectModule: (module: Exclude<WorkspaceModuleId, "hub">) => void;
}

interface ModuleCardDef {
  id: Exclude<WorkspaceModuleId, "hub">;
  title: string;
  subtitle: string;
  highlights: string[];
  accentClass: string;
  badgeClass: string;
  Icon: typeof Palette;
}

const CORE_MODULES: readonly ModuleCardDef[] = [
  {
    id: "design",
    title: "Server Design",
    subtitle:
      "Unicode typography, UniversoCraft frames, LetrasBonitas borders, auto-emojis, and theme presets.",
    highlights: ["14 Unicode Fonts", "Theme Presets", "Live Tree Preview"],
    accentClass: "border-fuchsia-500/30 hover:border-fuchsia-400/60",
    badgeClass: "bg-fuchsia-500/15 text-fuchsia-300",
    Icon: Palette,
  },
  {
    id: "config",
    title: "Server Configuration",
    subtitle:
      "Drag-and-drop channels & categories, multi-select bulk actions, 49 permissions, and live members.",
    highlights: ["Multi-Select Bulk", "49 Permissions", "Member Roles & Timeout"],
    accentClass: "border-brand-500/30 hover:border-brand-400/60",
    badgeClass: "bg-brand-500/15 text-brand-300",
    Icon: Settings2,
  },
  {
    id: "logs",
    title: "Server Logs",
    subtitle:
      "Full activity audit trail and per-category Discord log channels for messages, voice, members, and commands.",
    highlights: ["Searchable History", "Per-Category Channels", "All Event Trackers"],
    accentClass: "border-sky-500/30 hover:border-sky-400/60",
    badgeClass: "bg-sky-500/15 text-sky-300",
    Icon: ClipboardList,
  },
  {
    id: "defense",
    title: "Server Defense",
    subtitle:
      "Dual security console featuring Anti-Raid join-burst shields and dynamic Auto-Moderation.",
    highlights: ["Anti-Raid Tab", "Moderation Tab", "Spam & Link Shields"],
    accentClass: "border-rose-500/30 hover:border-rose-400/60",
    badgeClass: "bg-rose-500/15 text-rose-300",
    Icon: ShieldAlert,
  },
  {
    id: "management",
    title: "Server Management",
    subtitle:
      "Snapshot backups, full tree inspection, JSON export, draft restore, rollbacks, and live deploy console.",
    highlights: ["Backup & Restore", "Inspect / Export", "Live Deploy Stream"],
    accentClass: "border-emerald-500/30 hover:border-emerald-400/60",
    badgeClass: "bg-emerald-500/15 text-emerald-300",
    Icon: DatabaseBackup,
  },
] as const;

export function ModuleHub({
  guildName,
  categoriesCount,
  channelsCount,
  rolesCount,
  snapshotsCount,
  unsavedChangesCount,
  selectedMultiCount,
  onSelectModule,
}: ModuleHubProps) {
  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-800 bg-gradient-to-br from-surface-900 via-surface-900 to-brand-950/30 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-500/30 bg-brand-500/10 px-2.5 py-0.5 text-[11px] font-medium text-brand-300">
              <Sparkles className="h-3 w-3" />
              Modular Control Plane
            </span>
            <h2 className="text-xl font-bold text-white">{guildName} — Control Modules</h2>
            <p className="max-w-2xl text-xs text-slate-400">
              Choose a module to customize visual styling, configure roles/channels/members, inspect
              complete server logs, harden Anti-Raid &amp; Moderation, or manage backups.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-800 bg-surface-950/70 px-3.5 py-2.5">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Categories</p>
              <p className="mt-0.5 text-base font-bold text-white">{categoriesCount}</p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-surface-950/70 px-3.5 py-2.5">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Channels</p>
              <p className="mt-0.5 text-base font-bold text-white">{channelsCount}</p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-surface-950/70 px-3.5 py-2.5">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Roles</p>
              <p className="mt-0.5 text-base font-bold text-white">{rolesCount}</p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-surface-950/70 px-3.5 py-2.5">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Backups</p>
              <p className="mt-0.5 text-base font-bold text-sky-300">{snapshotsCount}</p>
            </div>
          </div>
        </div>

        {(unsavedChangesCount > 0 || selectedMultiCount > 0) && (
          <div className="mt-4 flex flex-wrap gap-2 text-[11px]">
            {unsavedChangesCount > 0 && (
              <span className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-amber-200">
                {unsavedChangesCount} pending draft change{unsavedChangesCount === 1 ? "" : "s"}{" "}
                ready to deploy
              </span>
            )}
            {selectedMultiCount > 0 && (
              <span className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1 text-indigo-200">
                {selectedMultiCount} item{selectedMultiCount === 1 ? "" : "s"} in bulk selection
              </span>
            )}
          </div>
        )}
      </section>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {CORE_MODULES.map((mod) => {
          const Icon = mod.Icon;
          return (
            <button
              key={mod.id}
              type="button"
              onClick={() => onSelectModule(mod.id)}
              className={`group flex flex-col justify-between rounded-2xl border bg-surface-900/90 p-5 text-left transition hover:-translate-y-0.5 hover:bg-surface-900 ${mod.accentClass}`}
            >
              <div>
                <div className="flex items-center justify-between gap-3">
                  <div className={`rounded-xl p-2.5 ${mod.badgeClass}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 transition group-hover:text-white">
                    Open Module
                    <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                  </span>
                </div>

                <h3 className="mt-4 text-base font-bold text-white">{mod.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{mod.subtitle}</p>
              </div>

              <div className="mt-4 flex flex-wrap gap-1.5 border-t border-slate-800/80 pt-3">
                {mod.highlights.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-md border border-slate-800 bg-surface-950 px-2 py-0.5 text-[10px] font-medium text-slate-300"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </button>
          );
        })}

        <div className="flex flex-col justify-between rounded-2xl border border-dashed border-slate-800 bg-surface-900/40 p-5 text-left">
          <div>
            <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Roadmap
            </span>
            <h3 className="mt-3 text-base font-semibold text-slate-300">More Modules Coming</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
              VisionBOT&apos;s workspace is built for upcoming modules such as Tickets, Welcome
              Banners, Reaction Roles, and Leveling.
            </p>
          </div>
          <p className="mt-4 text-[11px] text-slate-600">Extensible module slot</p>
        </div>
      </section>
    </div>
  );
}
