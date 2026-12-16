"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookmarkCheck,
  Folder,
  Hash,
  Palette,
  Shield,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import {
  CustomStyleWorkbench,
  type DesignWorkbenchItem,
} from "@/components/CustomStyleWorkbench";
import { nodeKey } from "@/components/StructureTree";
import {
  CATEGORY_DECORATORS,
  CHANNEL_DECORATORS,
  DESIGN_THEME_PRESETS,
  ROLE_DECORATORS,
  formatCustomStyledName,
  type CustomStyleSpec,
  type DesignThemePreset,
} from "@/lib/textStyles";
import type { CategoryNode, ChannelNode, GuildTree, RoleNode } from "@/types/visionbot";

interface ServerDesignPanelProps {
  tree: GuildTree;
  multiCategoryKeys: Set<string>;
  multiChannelKeys: Set<string>;
  multiRoleKeys: Set<string>;
  onUpdateTree: (updater: (prev: GuildTree) => GuildTree) => void;
  onFeedback: (msg: { kind: "info" | "error"; text: string }) => void;
}

type DesignMenuTab = "hub" | "categories" | "channels" | "roles" | "presets";

interface SavedCustomPreset {
  id: string;
  name: string;
  categorySpec: CustomStyleSpec;
  channelSpec: CustomStyleSpec;
  roleSpec: CustomStyleSpec;
}

const STORAGE_KEY = "visionbot:custom_design_presets_v1";

const DEFAULT_CATEGORY_SPEC: CustomStyleSpec = {
  font: "small_caps",
  prefix: "═══❖「 ",
  suffix: " 」❖═══",
  wordSeparator: " ",
  caseMode: "upper",
  includeEmoji: false,
  spacedLetters: false,
};

const DEFAULT_CHANNEL_SPEC: CustomStyleSpec = {
  font: "small_caps",
  prefix: "┃・",
  suffix: "",
  wordSeparator: "・",
  caseMode: "keep",
  includeEmoji: true,
  spacedLetters: false,
};

const DEFAULT_ROLE_SPEC: CustomStyleSpec = {
  font: "bold_sans",
  prefix: "✦「 ",
  suffix: " 」",
  wordSeparator: " ",
  caseMode: "keep",
  includeEmoji: false,
  spacedLetters: false,
};

function makeDraftId(prefix: string): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${random}`;
}

function presetToSpecs(preset: DesignThemePreset): {
  categorySpec: CustomStyleSpec;
  channelSpec: CustomStyleSpec;
  roleSpec: CustomStyleSpec;
} {
  const catDec =
    CATEGORY_DECORATORS.find((d) => d.id === preset.categoryDecorator) ?? CATEGORY_DECORATORS[0];
  const chDec =
    CHANNEL_DECORATORS.find((d) => d.id === preset.channelDecorator) ?? CHANNEL_DECORATORS[0];
  const roleDec =
    ROLE_DECORATORS.find((d) => d.id === preset.roleDecorator) ?? ROLE_DECORATORS[0];

  return {
    categorySpec: {
      font: preset.categoryFont,
      prefix: catDec.prefix,
      suffix: catDec.suffix,
      wordSeparator: " ",
      caseMode: catDec.uppercaseInner ? "upper" : "keep",
      includeEmoji: false,
      spacedLetters: false,
    },
    channelSpec: {
      font: preset.channelFont,
      prefix: chDec.prefix,
      suffix: chDec.suffix,
      wordSeparator: preset.channelFont === "plain" && chDec.id === "none" ? "-" : "・",
      caseMode: chDec.uppercaseInner ? "upper" : "keep",
      includeEmoji: preset.channelAutoEmoji,
      spacedLetters: false,
    },
    roleSpec: {
      font: preset.roleFont,
      prefix: roleDec.prefix,
      suffix: roleDec.suffix,
      wordSeparator: " ",
      caseMode: roleDec.uppercaseInner ? "upper" : "keep",
      includeEmoji: preset.roleAutoEmoji,
      spacedLetters: false,
    },
  };
}

export function ServerDesignPanel({
  tree,
  multiCategoryKeys,
  multiChannelKeys,
  multiRoleKeys,
  onUpdateTree,
  onFeedback,
}: ServerDesignPanelProps) {
  const [designTab, setDesignTab] = useState<DesignMenuTab>("hub");
  const [categorySpec, setCategorySpec] = useState<CustomStyleSpec>(DEFAULT_CATEGORY_SPEC);
  const [channelSpec, setChannelSpec] = useState<CustomStyleSpec>(DEFAULT_CHANNEL_SPEC);
  const [roleSpec, setRoleSpec] = useState<CustomStyleSpec>(DEFAULT_ROLE_SPEC);

  const [savedPresets, setSavedPresets] = useState<SavedCustomPreset[]>([]);
  const [presetScope, setPresetScope] = useState<"all" | "selected">(
    multiCategoryKeys.size + multiChannelKeys.size + multiRoleKeys.size > 0 ? "selected" : "all",
  );

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedCustomPreset[];
        if (Array.isArray(parsed)) {
          setSavedPresets(parsed);
        }
      }
    } catch {
      // Ignore invalid localStorage state
    }
  }, []);

  const persistPresets = (next: SavedCustomPreset[]) => {
    setSavedPresets(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  };

  const categoryItems: DesignWorkbenchItem[] = useMemo(
    () =>
      tree.categories
        .filter((c) => !c.delete)
        .map((c) => ({ key: nodeKey(c), currentName: c.name })),
    [tree.categories],
  );

  const channelItems: DesignWorkbenchItem[] = useMemo(
    () =>
      tree.channels
        .filter((ch) => !ch.delete)
        .map((ch) => ({ key: nodeKey(ch), currentName: ch.name, badge: ch.type })),
    [tree.channels],
  );

  const roleItems: DesignWorkbenchItem[] = useMemo(
    () =>
      tree.roles
        .filter((r) => !r.delete && !r.is_default && !r.managed)
        .map((r) => ({ key: nodeKey(r), currentName: r.name })),
    [tree.roles],
  );

  const applyCategoryUpdates = (updates: Array<{ key: string; nextName: string }>) => {
    const map = new Map(updates.map((u) => [u.key, u.nextName]));
    onUpdateTree((prev) => ({
      ...prev,
      categories: prev.categories.map((cat) => {
        const nextName = map.get(nodeKey(cat));
        return nextName !== undefined ? { ...cat, name: nextName } : cat;
      }),
    }));
    onFeedback({
      kind: "info",
      text: `Updated ${updates.length} category name(s) in your draft.`,
    });
  };

  const applyChannelUpdates = (updates: Array<{ key: string; nextName: string }>) => {
    const map = new Map(updates.map((u) => [u.key, u.nextName]));
    onUpdateTree((prev) => ({
      ...prev,
      channels: prev.channels.map((ch) => {
        const nextName = map.get(nodeKey(ch));
        return nextName !== undefined ? { ...ch, name: nextName } : ch;
      }),
    }));
    onFeedback({
      kind: "info",
      text: `Updated ${updates.length} channel name(s) in your draft.`,
    });
  };

  const applyRoleUpdates = (updates: Array<{ key: string; nextName: string }>) => {
    const map = new Map(updates.map((u) => [u.key, u.nextName]));
    onUpdateTree((prev) => ({
      ...prev,
      roles: prev.roles.map((r) => {
        const nextName = map.get(nodeKey(r));
        return nextName !== undefined ? { ...r, name: nextName } : r;
      }),
    }));
    onFeedback({
      kind: "info",
      text: `Updated ${updates.length} role name(s) in your draft.`,
    });
  };

  const handleSaveCurrentAsPreset = (name: string) => {
    const created: SavedCustomPreset = {
      id: makeDraftId("preset"),
      name,
      categorySpec,
      channelSpec,
      roleSpec,
    };
    persistPresets([created, ...savedPresets]);
    onFeedback({
      kind: "info",
      text: `Saved custom style '${name}' to the Theme Presets menu.`,
    });
  };

  const handleApplySpecsToTree = (
    specs: {
      categorySpec: CustomStyleSpec;
      channelSpec: CustomStyleSpec;
      roleSpec: CustomStyleSpec;
    },
    label: string,
  ) => {
    const totalSelected =
      multiCategoryKeys.size + multiChannelKeys.size + multiRoleKeys.size;
    const useSelected = presetScope === "selected" && totalSelected > 0;
    let updatedCount = 0;

    onUpdateTree((prev) => ({
      ...prev,
      categories: prev.categories.map((cat) => {
        if (cat.delete || (useSelected && !multiCategoryKeys.has(nodeKey(cat)))) return cat;
        const nextName = formatCustomStyledName(cat.name, specs.categorySpec);
        if (nextName !== cat.name) updatedCount += 1;
        return { ...cat, name: nextName };
      }),
      channels: prev.channels.map((ch) => {
        if (ch.delete || (useSelected && !multiChannelKeys.has(nodeKey(ch)))) return ch;
        const nextName = formatCustomStyledName(ch.name, specs.channelSpec);
        if (nextName !== ch.name) updatedCount += 1;
        return { ...ch, name: nextName };
      }),
      roles: prev.roles.map((role) => {
        if (
          role.delete ||
          role.is_default ||
          role.managed ||
          (useSelected && !multiRoleKeys.has(nodeKey(role)))
        ) {
          return role;
        }
        const nextName = formatCustomStyledName(role.name, specs.roleSpec);
        if (nextName !== role.name) updatedCount += 1;
        return { ...role, name: nextName };
      }),
    }));

    onFeedback({
      kind: "info",
      text: `Applied preset '${label}' to ${updatedCount} item(s) in your draft.`,
    });
  };

  const totalSelected =
    multiCategoryKeys.size + multiChannelKeys.size + multiRoleKeys.size;

  if (designTab === "hub") {
    return (
      <div className="space-y-6">
        <section className="rounded-2xl border border-slate-800 bg-gradient-to-br from-surface-900 via-surface-900 to-fuchsia-950/25 p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-fuchsia-500/30 bg-fuchsia-500/10 px-2.5 py-0.5 text-[11px] font-medium text-fuchsia-300">
                <Palette className="h-3 w-3" />
                Server Design Hub
              </span>
              <h2 className="text-xl font-bold text-white">
                Server Design — Choose a Studio Menu
              </h2>
              <p className="max-w-2xl text-xs text-slate-400">
                Open a dedicated designer for categories, channels, or roles to write custom names,
                combine deduplicated decoration symbols, browse 18 Unicode fonts, or apply full
                theme presets.
              </p>
            </div>
            {totalSelected > 0 && (
              <span className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-3 py-1.5 text-xs text-indigo-200">
                {totalSelected} selected item{totalSelected === 1 ? "" : "s"} ready to style
              </span>
            )}
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-2">
          <button
            type="button"
            onClick={() => setDesignTab("categories")}
            className="group flex flex-col justify-between rounded-2xl border border-fuchsia-500/30 bg-surface-900/90 p-5 text-left transition hover:-translate-y-0.5 hover:border-fuchsia-400/60"
          >
            <div>
              <div className="flex items-center justify-between">
                <div className="rounded-xl bg-fuchsia-500/15 p-2.5 text-fuchsia-300">
                  <Folder className="h-5 w-5" />
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 transition group-hover:text-white">
                  Open Categories Style
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>
              <h3 className="mt-4 text-base font-bold text-white">Categories Style</h3>
              <p className="mt-1 text-xs text-slate-400">
                Write custom category titles, combine left/right borders, and browse fonts ({categoryItems.length} categories).
              </p>
            </div>
            <div className="mt-4 truncate rounded-lg border border-slate-800 bg-surface-950 px-3 py-2 font-mono text-xs text-fuchsia-200">
              {formatCustomStyledName("Information", categorySpec, true)}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setDesignTab("channels")}
            className="group flex flex-col justify-between rounded-2xl border border-sky-500/30 bg-surface-900/90 p-5 text-left transition hover:-translate-y-0.5 hover:border-sky-400/60"
          >
            <div>
              <div className="flex items-center justify-between">
                <div className="rounded-xl bg-sky-500/15 p-2.5 text-sky-300">
                  <Hash className="h-5 w-5" />
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 transition group-hover:text-white">
                  Open Channels Style
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>
              <h3 className="mt-4 text-base font-bold text-white">Channels Style</h3>
              <p className="mt-1 text-xs text-slate-400">
                Compose styled channel names with quick symbols, separators, and fonts ({channelItems.length} channels).
              </p>
            </div>
            <div className="mt-4 truncate rounded-lg border border-slate-800 bg-surface-950 px-3 py-2 font-mono text-xs text-sky-200">
              {formatCustomStyledName("general chat", channelSpec, true)}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setDesignTab("roles")}
            className="group flex flex-col justify-between rounded-2xl border border-emerald-500/30 bg-surface-900/90 p-5 text-left transition hover:-translate-y-0.5 hover:border-emerald-400/60"
          >
            <div>
              <div className="flex items-center justify-between">
                <div className="rounded-xl bg-emerald-500/15 p-2.5 text-emerald-300">
                  <Shield className="h-5 w-5" />
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 transition group-hover:text-white">
                  Open Roles Style
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>
              <h3 className="mt-4 text-base font-bold text-white">Roles Style</h3>
              <p className="mt-1 text-xs text-slate-400">
                Create custom rank badges, ornate wraps, and role typography ({roleItems.length} editable roles).
              </p>
            </div>
            <div className="mt-4 truncate rounded-lg border border-slate-800 bg-surface-950 px-3 py-2 font-mono text-xs text-emerald-200">
              {formatCustomStyledName("Staff Member", roleSpec, true)}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setDesignTab("presets")}
            className="group flex flex-col justify-between rounded-2xl border border-brand-500/30 bg-surface-900/90 p-5 text-left transition hover:-translate-y-0.5 hover:border-brand-400/60"
          >
            <div>
              <div className="flex items-center justify-between">
                <div className="rounded-xl bg-brand-500/15 p-2.5 text-brand-300">
                  <Sparkles className="h-5 w-5" />
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 transition group-hover:text-white">
                  Open Theme Presets
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>
              <h3 className="mt-4 text-base font-bold text-white">Theme Presets</h3>
              <p className="mt-1 text-xs text-slate-400">
                Separate library with ready-to-apply themes and your own saved custom styles.
              </p>
            </div>
            <div className="mt-4 flex items-center justify-between rounded-lg border border-slate-800 bg-surface-950 px-3 py-2 text-xs text-slate-300">
              <span>{DESIGN_THEME_PRESETS.length} built-in themes</span>
              <span>{savedPresets.length} custom saved</span>
            </div>
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {designTab === "categories" && (
        <CustomStyleWorkbench
          kind="category"
          title="Categories Style"
          subtitle="Type category names, pick deduplicated symbols for both sides, or browse 18 fonts."
          spec={categorySpec}
          onSpecChange={setCategorySpec}
          decorators={CATEGORY_DECORATORS}
          items={categoryItems}
          selectedMultiKeys={multiCategoryKeys}
          onBack={() => setDesignTab("hub")}
          onApplySingle={(key, nextName) => applyCategoryUpdates([{ key, nextName }])}
          onApplyBulk={applyCategoryUpdates}
          onCreateNewItem={(styledName) => {
            onUpdateTree((prev) => {
              const created: CategoryNode = {
                id: null,
                temp_id: makeDraftId("cat"),
                name: styledName,
                position: prev.categories.length,
                overwrites: [],
                protected: false,
                delete: false,
              };
              return { ...prev, categories: [...prev.categories, created] };
            });
            onFeedback({
              kind: "info",
              text: `Added category '${styledName}' to your draft.`,
            });
          }}
          onSaveCustomPreset={handleSaveCurrentAsPreset}
          onFeedback={onFeedback}
        />
      )}

      {designTab === "channels" && (
        <CustomStyleWorkbench
          kind="channel"
          title="Channels Style"
          subtitle="Type channel names, add symbols left/right, pick word separators, and browse 18 fonts."
          spec={channelSpec}
          onSpecChange={setChannelSpec}
          decorators={CHANNEL_DECORATORS}
          items={channelItems}
          selectedMultiKeys={multiChannelKeys}
          categories={tree.categories}
          onBack={() => setDesignTab("hub")}
          onApplySingle={(key, nextName) => applyChannelUpdates([{ key, nextName }])}
          onApplyBulk={applyChannelUpdates}
          onCreateNewItem={(styledName, opts) => {
            onUpdateTree((prev) => {
              const parentCat = opts?.categoryKey
                ? prev.categories.find((c) => nodeKey(c) === opts.categoryKey) ?? null
                : null;
              const siblingCount = prev.channels.filter((ch) =>
                parentCat
                  ? ch.category_id === parentCat.id && ch.category_temp_id === parentCat.temp_id
                  : ch.category_id === null && ch.category_temp_id === null,
              ).length;
              const created: ChannelNode = {
                id: null,
                temp_id: makeDraftId("ch"),
                name: styledName,
                type: opts?.channelType ?? "text",
                position: siblingCount,
                category_id: parentCat ? parentCat.id : null,
                category_temp_id: parentCat && parentCat.id === null ? parentCat.temp_id : null,
                topic: null,
                nsfw: false,
                slowmode_delay: 0,
                bitrate:
                  opts?.channelType === "voice" || opts?.channelType === "stage" ? 64000 : null,
                user_limit: null,
                overwrites: [],
                protected: false,
                delete: false,
              };
              return { ...prev, channels: [...prev.channels, created] };
            });
            onFeedback({
              kind: "info",
              text: `Added channel '${styledName}' to your draft.`,
            });
          }}
          onSaveCustomPreset={handleSaveCurrentAsPreset}
          onFeedback={onFeedback}
        />
      )}

      {designTab === "roles" && (
        <CustomStyleWorkbench
          kind="role"
          title="Roles Style"
          subtitle="Design custom badges, ornate wraps, and typography for your server roles."
          spec={roleSpec}
          onSpecChange={setRoleSpec}
          decorators={ROLE_DECORATORS}
          items={roleItems}
          selectedMultiKeys={multiRoleKeys}
          onBack={() => setDesignTab("hub")}
          onApplySingle={(key, nextName) => applyRoleUpdates([{ key, nextName }])}
          onApplyBulk={applyRoleUpdates}
          onCreateNewItem={(styledName) => {
            onUpdateTree((prev) => {
              const maxPos = prev.roles.reduce((acc, r) => Math.max(acc, r.position), 0);
              const created: RoleNode = {
                id: null,
                temp_id: makeDraftId("role"),
                name: styledName,
                color: 0x5865f2,
                permissions: "0",
                hoist: false,
                mentionable: false,
                position: maxPos + 1,
                is_default: false,
                managed: false,
                protected: false,
                delete: false,
              };
              return { ...prev, roles: [...prev.roles, created] };
            });
            onFeedback({
              kind: "info",
              text: `Added role '${styledName}' to your draft.`,
            });
          }}
          onSaveCustomPreset={handleSaveCurrentAsPreset}
          onFeedback={onFeedback}
        />
      )}

      {designTab === "presets" && (
        <div className="space-y-5">
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-surface-900 p-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setDesignTab("hub")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-surface-950 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-surface-800"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Design Hub
              </button>
              <div>
                <h3 className="text-sm font-bold text-white">Theme Presets Library</h3>
                <p className="text-xs text-slate-400">
                  Apply a full theme immediately or load it into Categories/Channels/Roles to tweak
                  characters freely.
                </p>
              </div>
            </div>

            <div className="inline-flex rounded-lg border border-slate-700 bg-surface-950 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setPresetScope("all")}
                className={`rounded-md px-3 py-1 font-medium transition ${
                  presetScope === "all"
                    ? "bg-brand-500 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                All Active Items
              </button>
              <button
                type="button"
                disabled={totalSelected === 0}
                onClick={() => setPresetScope("selected")}
                className={`rounded-md px-3 py-1 font-medium transition disabled:opacity-40 ${
                  presetScope === "selected" && totalSelected > 0
                    ? "bg-indigo-500 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Selected Only ({totalSelected})
              </button>
            </div>
          </section>

          {savedPresets.length > 0 && (
            <section className="rounded-xl border border-slate-800 bg-surface-900 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <BookmarkCheck className="h-4 w-4 text-fuchsia-400" />
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Your Saved Custom Styles ({savedPresets.length})
                </h4>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {savedPresets.map((custom) => (
                  <div
                    key={custom.id}
                    className="flex flex-col justify-between rounded-xl border border-slate-800 bg-surface-950/70 p-3.5"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-white">{custom.name}</p>
                        <button
                          type="button"
                          aria-label={`Delete custom preset ${custom.name}`}
                          onClick={() =>
                            persistPresets(savedPresets.filter((p) => p.id !== custom.id))
                          }
                          className="text-slate-500 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="mt-2 space-y-1 rounded-lg border border-slate-800 bg-surface-900/70 p-2 font-mono text-[11px] text-fuchsia-200">
                        <div className="truncate">
                          {formatCustomStyledName("Information", custom.categorySpec, true)}
                        </div>
                        <div className="truncate text-slate-300">
                          {formatCustomStyledName("general chat", custom.channelSpec, true)}
                        </div>
                      </div>
                    </div>
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setCategorySpec(custom.categorySpec);
                          setChannelSpec(custom.channelSpec);
                          setRoleSpec(custom.roleSpec);
                          setDesignTab("categories");
                          onFeedback({
                            kind: "info",
                            text: `Loaded '${custom.name}' into Categories Style.`,
                          });
                        }}
                        className="flex-1 rounded-lg border border-slate-700 bg-surface-900 px-2.5 py-1.5 text-[11px] text-slate-200 hover:bg-surface-800"
                      >
                        Load into Studio
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleApplySpecsToTree(
                            {
                              categorySpec: custom.categorySpec,
                              channelSpec: custom.channelSpec,
                              roleSpec: custom.roleSpec,
                            },
                            custom.name,
                          )
                        }
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-fuchsia-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-fuchsia-500"
                      >
                        <Wand2 className="h-3 w-3" />
                        Apply Preset
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="rounded-xl border border-slate-800 bg-surface-900 p-4 space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Built-In Server Themes
            </h4>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {DESIGN_THEME_PRESETS.map((preset) => {
                const specs = presetToSpecs(preset);
                return (
                  <div
                    key={preset.id}
                    className="flex flex-col justify-between rounded-xl border border-slate-800 bg-surface-950/70 p-3.5"
                  >
                    <div>
                      <p className="text-xs font-bold text-white">{preset.name}</p>
                      <p className="mt-1 text-[11px] text-slate-400">{preset.tagline}</p>
                      <div className="mt-3 space-y-1 rounded-lg border border-slate-800/80 bg-surface-900/70 p-2 font-mono text-[11px] text-fuchsia-200">
                        <div className="truncate">
                          {formatCustomStyledName("Information", specs.categorySpec, true)}
                        </div>
                        <div className="truncate text-slate-300">
                          {formatCustomStyledName("general chat", specs.channelSpec, true)}
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setCategorySpec(specs.categorySpec);
                          setChannelSpec(specs.channelSpec);
                          setRoleSpec(specs.roleSpec);
                          setDesignTab("categories");
                          onFeedback({
                            kind: "info",
                            text: `Loaded '${preset.name}' into Categories Style.`,
                          });
                        }}
                        className="flex-1 rounded-lg border border-slate-700 bg-surface-900 px-2.5 py-1.5 text-[11px] text-slate-200 hover:bg-surface-800"
                      >
                        Load into Studio
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApplySpecsToTree(specs, preset.name)}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-fuchsia-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-fuchsia-500"
                      >
                        <Wand2 className="h-3 w-3" />
                        Apply {preset.name}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
