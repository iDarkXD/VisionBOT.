"use client";

import { useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowLeftRight,
  BookmarkPlus,
  Check,
  Copy,
  Eraser,
  FlipHorizontal2,
  Frame,
  ListChecks,
  Plus,
  Sparkles,
  Type,
  Wand2,
} from "lucide-react";
import { StyleGridSlider } from "@/components/StyleGridSlider";
import {
  DECO_SYMBOL_CATEGORIES,
  MIRROR_PAIR_PALETTE,
  UNICODE_FONT_STYLES,
  WORD_SEPARATOR_OPTIONS,
  formatCustomStyledName,
  mirrorPrefixToSuffix,
  normalizeToPlainText,
  type CustomStyleSpec,
  type DecoSymbolCategoryId,
  type DecoratorDef,
  type TextCaseMode,
  type UnicodeFontId,
} from "@/lib/textStyles";
import type { CategoryNode, ChannelType } from "@/types/visionbot";

export interface DesignWorkbenchItem {
  key: string;
  currentName: string;
  badge?: string;
}

interface CustomStyleWorkbenchProps {
  kind: "category" | "channel" | "role";
  title: string;
  subtitle: string;
  spec: CustomStyleSpec;
  onSpecChange: (next: CustomStyleSpec) => void;
  decorators: readonly DecoratorDef[];
  items: readonly DesignWorkbenchItem[];
  selectedMultiKeys: Set<string>;
  categories?: readonly CategoryNode[];
  onBack: () => void;
  onApplySingle: (key: string, nextName: string) => void;
  onApplyBulk: (updates: Array<{ key: string; nextName: string }>) => void;
  onCreateNewItem: (
    styledName: string,
    opts?: { channelType?: ChannelType; categoryKey?: string },
  ) => void;
  onSaveCustomPreset: (name: string) => void;
  onFeedback: (msg: { kind: "info" | "error"; text: string }) => void;
}

type ToolTab = "fonts" | "symbols" | "frames" | "apply";
type InsertTargetSide = "left" | "right" | "both";
type SymbolCategoryTab = DecoSymbolCategoryId | "pairs";

export function CustomStyleWorkbench({
  kind,
  title,
  subtitle,
  spec,
  onSpecChange,
  decorators,
  items,
  selectedMultiKeys,
  categories = [],
  onBack,
  onApplySingle,
  onApplyBulk,
  onCreateNewItem,
  onSaveCustomPreset,
  onFeedback,
}: CustomStyleWorkbenchProps) {
  const defaultPlaceholder =
    kind === "category"
      ? "Information"
      : kind === "channel"
        ? "general chat"
        : "Staff Member";

  const [toolTab, setToolTab] = useState<ToolTab>("fonts");
  const [symbolTab, setSymbolTab] = useState<SymbolCategoryTab>("stars");
  const [insertSide, setInsertSide] = useState<InsertTargetSide>("left");

  const [composerText, setComposerText] = useState<string>(defaultPlaceholder);
  const [newChannelType, setNewChannelType] = useState<ChannelType>("text");
  const [newChannelCategoryKey, setNewChannelCategoryKey] = useState<string>("");
  const [scope, setScope] = useState<"all" | "selected">(
    selectedMultiKeys.size > 0 ? "selected" : "all",
  );
  const [customBaseNames, setCustomBaseNames] = useState<Record<string, string>>({});
  const [presetNameInput, setPresetNameInput] = useState("");
  const [copiedPreview, setCopiedPreview] = useState(false);

  const sampleBase = composerText.trim() || defaultPlaceholder;
  const liveComposerPreview = useMemo(
    () => formatCustomStyledName(sampleBase, spec, true),
    [sampleBase, spec],
  );

  const fontItems = useMemo(
    () =>
      UNICODE_FONT_STYLES.map((font) => ({
        id: font.id,
        label: font.label,
        preview: formatCustomStyledName(sampleBase, { ...spec, font: font.id }, true),
      })),
    [sampleBase, spec],
  );

  const decoratorItems = useMemo(
    () =>
      decorators.map((dec) => ({
        id: dec.id,
        label: dec.label,
        preview: formatCustomStyledName(
          sampleBase,
          {
            ...spec,
            prefix: dec.prefix,
            suffix: dec.suffix,
            caseMode: dec.uppercaseInner ? "upper" : spec.caseMode,
          },
          true,
        ),
      })),
    [decorators, sampleBase, spec],
  );

  const activeDecoratorId = useMemo(() => {
    const match = decorators.find(
      (dec) => dec.prefix === spec.prefix && dec.suffix === spec.suffix,
    );
    return match?.id ?? null;
  }, [decorators, spec.prefix, spec.suffix]);

  const useSelectedOnly = scope === "selected" && selectedMultiKeys.size > 0;

  const targetRows = useMemo(() => {
    return items
      .filter((item) => !useSelectedOnly || selectedMultiKeys.has(item.key))
      .map((item) => {
        const editedBase = customBaseNames[item.key];
        const hasEditedBase = editedBase !== undefined && editedBase.trim().length > 0;
        const preview = hasEditedBase
          ? formatCustomStyledName(editedBase, spec, true)
          : formatCustomStyledName(item.currentName, spec, false);
        return {
          ...item,
          baseName: editedBase ?? normalizeToPlainText(item.currentName),
          preview,
          changed: preview !== item.currentName,
        };
      });
  }, [items, useSelectedOnly, selectedMultiKeys, customBaseNames, spec]);

  const changedRows = targetRows.filter((row) => row.changed);

  const handleInsertSymbol = (sym: string) => {
    if (insertSide === "left") {
      onSpecChange({ ...spec, prefix: `${spec.prefix}${sym}` });
    } else if (insertSide === "right") {
      onSpecChange({ ...spec, suffix: `${spec.suffix}${sym}` });
    } else {
      const nextPrefix = `${spec.prefix}${sym}`;
      onSpecChange({
        ...spec,
        prefix: nextPrefix,
        suffix: mirrorPrefixToSuffix(nextPrefix),
      });
    }
  };

  const handleCopyPreview = async () => {
    try {
      await navigator.clipboard.writeText(liveComposerPreview);
      setCopiedPreview(true);
      setTimeout(() => setCopiedPreview(false), 1500);
    } catch {
      onFeedback({ kind: "error", text: "Clipboard access was blocked by the browser." });
    }
  };

  const handleSavePreset = () => {
    const trimmed = presetNameInput.trim();
    if (!trimmed) return;
    onSaveCustomPreset(trimmed);
    setPresetNameInput("");
  };

  const activeCategories = categories.filter((c) => !c.delete);
  const currentSymbolGroup = DECO_SYMBOL_CATEGORIES.find((cat) => cat.id === symbolTab);

  return (
    <div className="space-y-4">
      {/* Focused Header with Back to Design Hub */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-surface-900 p-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-surface-950 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-surface-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Design Hub
          </button>
          <div>
            <h3 className="text-sm font-bold text-white">{title}</h3>
            <p className="text-xs text-slate-400">{subtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={presetNameInput}
            onChange={(e) => setPresetNameInput(e.target.value)}
            placeholder="Save custom preset..."
            maxLength={40}
            className="w-40 rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-fuchsia-500 focus:outline-none"
          />
          <button
            type="button"
            disabled={!presetNameInput.trim()}
            onClick={handleSavePreset}
            className="inline-flex items-center gap-1 rounded-lg border border-fuchsia-500/40 bg-fuchsia-500/15 px-3 py-1.5 text-xs font-medium text-fuchsia-200 hover:bg-fuchsia-500/25 disabled:opacity-40"
          >
            <BookmarkPlus className="h-3.5 w-3.5" />
            Save Style
          </button>
        </div>
      </section>

      {/* Compact Live Composer & Left/Right Edge Strip */}
      <section className="rounded-xl border border-fuchsia-500/30 bg-gradient-to-br from-surface-900 to-fuchsia-950/20 p-4 space-y-3">
        <div className="grid gap-3 lg:grid-cols-12">
          <div className="space-y-1 lg:col-span-5">
            <label
              htmlFor={`composer-input-${kind}`}
              className="block text-[11px] font-semibold uppercase tracking-wider text-fuchsia-300"
            >
              Write Name &amp; Live Output ({liveComposerPreview.length}/100)
            </label>
            <input
              id={`composer-input-${kind}`}
              type="text"
              value={composerText}
              onChange={(e) => setComposerText(e.target.value)}
              placeholder={`Write any ${kind} name...`}
              maxLength={80}
              className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-fuchsia-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 self-end rounded-lg border border-slate-700 bg-surface-950 px-3.5 py-2 lg:col-span-7">
            <span className="min-w-0 truncate text-sm font-semibold text-fuchsia-200">
              {liveComposerPreview}
            </span>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleCopyPreview()}
                className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-surface-900 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-surface-800"
              >
                {copiedPreview ? (
                  <Check className="h-3 w-3 text-emerald-400" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                {copiedPreview ? "Copied" : "Copy"}
              </button>

              {kind === "channel" && (
                <>
                  <select
                    aria-label="New channel type"
                    value={newChannelType}
                    onChange={(e) => setNewChannelType(e.target.value as ChannelType)}
                    className="rounded-md border border-slate-700 bg-surface-900 px-2 py-1 text-[11px] text-slate-200"
                  >
                    <option value="text">Text</option>
                    <option value="voice">Voice</option>
                    <option value="announcement">Announcement</option>
                    <option value="stage">Stage</option>
                    <option value="forum">Forum</option>
                  </select>
                  <select
                    aria-label="New channel parent category"
                    value={newChannelCategoryKey}
                    onChange={(e) => setNewChannelCategoryKey(e.target.value)}
                    className="max-w-[130px] rounded-md border border-slate-700 bg-surface-900 px-2 py-1 text-[11px] text-slate-200"
                  >
                    <option value="">Uncategorized</option>
                    {activeCategories.map((cat) => {
                      const cKey = cat.id ?? cat.temp_id ?? "";
                      return (
                        <option key={cKey} value={cKey}>
                          {cat.name}
                        </option>
                      );
                    })}
                  </select>
                </>
              )}

              <button
                type="button"
                onClick={() =>
                  onCreateNewItem(liveComposerPreview, {
                    channelType: kind === "channel" ? newChannelType : undefined,
                    categoryKey: kind === "channel" ? newChannelCategoryKey || undefined : undefined,
                  })
                }
                className="inline-flex items-center gap-1 rounded-md bg-fuchsia-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-fuchsia-500"
              >
                <Plus className="h-3 w-3" />
                Add {kind} to Draft
              </button>
            </div>
          </div>
        </div>

        {/* Left / Right Manual Edge Strip */}
        <div className="grid gap-2 border-t border-fuchsia-500/20 pt-2.5 sm:grid-cols-12">
          <div className="sm:col-span-4">
            <label
              htmlFor={`left-prefix-${kind}`}
              className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-400"
            >
              Left Characters (Prefix)
            </label>
            <input
              id={`left-prefix-${kind}`}
              type="text"
              value={spec.prefix}
              onChange={(e) => onSpecChange({ ...spec, prefix: e.target.value })}
              placeholder="Left edge symbols..."
              maxLength={30}
              className="w-full rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1.5 font-mono text-xs text-white focus:border-fuchsia-500 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-4">
            <label
              htmlFor={`right-suffix-${kind}`}
              className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-400"
            >
              Right Characters (Suffix)
            </label>
            <input
              id={`right-suffix-${kind}`}
              type="text"
              value={spec.suffix}
              onChange={(e) => onSpecChange({ ...spec, suffix: e.target.value })}
              placeholder="Right edge symbols..."
              maxLength={30}
              className="w-full rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1.5 font-mono text-xs text-white focus:border-fuchsia-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-end gap-1.5 sm:col-span-4">
            <button
              type="button"
              onClick={() => onSpecChange({ ...spec, suffix: mirrorPrefixToSuffix(spec.prefix) })}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1.5 text-[11px] text-slate-200 hover:border-fuchsia-500/50"
            >
              <FlipHorizontal2 className="h-3 w-3" />
              Mirror L&rarr;R
            </button>
            <button
              type="button"
              onClick={() => onSpecChange({ ...spec, prefix: spec.suffix, suffix: spec.prefix })}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1.5 text-[11px] text-slate-200 hover:border-slate-500"
            >
              <ArrowLeftRight className="h-3 w-3" />
              Swap
            </button>
            <button
              type="button"
              onClick={() => onSpecChange({ ...spec, prefix: "", suffix: "" })}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1.5 text-[11px] text-slate-400 hover:text-rose-300"
            >
              <Eraser className="h-3 w-3" />
              Clear
            </button>
          </div>
        </div>
      </section>

      {/* Focused 4-Tool Switcher (Only ONE tool panel open at a time) */}
      <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-800 bg-surface-900 p-1.5 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => setToolTab("fonts")}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
            toolTab === "fonts"
              ? "bg-fuchsia-600 text-white"
              : "text-slate-400 hover:bg-surface-800 hover:text-white"
          }`}
        >
          <Type className="h-3.5 w-3.5" />
          Fonts (18)
        </button>
        <button
          type="button"
          onClick={() => setToolTab("symbols")}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
            toolTab === "symbols"
              ? "bg-fuchsia-600 text-white"
              : "text-slate-400 hover:bg-surface-800 hover:text-white"
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          Deco Symbols
        </button>
        <button
          type="button"
          onClick={() => setToolTab("frames")}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
            toolTab === "frames"
              ? "bg-fuchsia-600 text-white"
              : "text-slate-400 hover:bg-surface-800 hover:text-white"
          }`}
        >
          <Frame className="h-3.5 w-3.5" />
          Quick Frames
        </button>
        <button
          type="button"
          onClick={() => setToolTab("apply")}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
            toolTab === "apply"
              ? "bg-brand-500 text-white"
              : "text-slate-400 hover:bg-surface-800 hover:text-white"
          }`}
        >
          <ListChecks className="h-3.5 w-3.5" />
          Apply to Server ({changedRows.length})
        </button>
      </div>

      {/* Active Tool View */}
      {toolTab === "fonts" && (
        <div className="space-y-4">
          <StyleGridSlider
            title="Unicode Fonts"
            subtitle="Showing 9 live font tiles at a time. Drag the slider to browse all 18."
            items={fontItems}
            selectedId={spec.font}
            onSelect={(fontId) => onSpecChange({ ...spec, font: fontId as UnicodeFontId })}
          />

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-surface-900 px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Case:
              </span>
              {(
                [
                  { id: "keep", label: "Keep" },
                  { id: "upper", label: "UPPER" },
                  { id: "lower", label: "lower" },
                  { id: "title", label: "Title" },
                ] as const
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => onSpecChange({ ...spec, caseMode: mode.id as TextCaseMode })}
                  className={`rounded border px-2.5 py-1 text-[11px] ${
                    spec.caseMode === mode.id
                      ? "border-fuchsia-500 bg-fuchsia-500/20 text-fuchsia-200"
                      : "border-slate-800 bg-surface-950 text-slate-300"
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-4 text-slate-300">
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={spec.spacedLetters}
                  onChange={(e) => onSpecChange({ ...spec, spacedLetters: e.target.checked })}
                />
                Spaced Letters
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={spec.includeEmoji}
                  onChange={(e) => onSpecChange({ ...spec, includeEmoji: e.target.checked })}
                />
                Auto-Emoji
              </label>
            </div>
          </div>
        </div>
      )}

      {toolTab === "symbols" && (
        <section className="rounded-xl border border-slate-800 bg-surface-900 p-4 space-y-4">
          {/* Insert Side Selector + Category Filter Pills */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Insert into:
              </span>
              {(
                [
                  { id: "left", label: "Left Side" },
                  { id: "right", label: "Right Side" },
                  { id: "both", label: "Both Mirrored (L+R)" },
                ] as const
              ).map((target) => (
                <button
                  key={target.id}
                  type="button"
                  onClick={() => setInsertSide(target.id)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                    insertSide === target.id
                      ? "bg-fuchsia-600 text-white"
                      : "border border-slate-700 bg-surface-950 text-slate-300 hover:text-white"
                  }`}
                >
                  {target.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => handleInsertSymbol(" ")}
              className="rounded-md border border-slate-700 bg-surface-950 px-2.5 py-1 text-[11px] text-slate-300 hover:border-fuchsia-500/60"
            >
              + Add Space
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {DECO_SYMBOL_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSymbolTab(cat.id)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                  symbolTab === cat.id
                    ? "bg-brand-500 text-white"
                    : "border border-slate-800 bg-surface-950 text-slate-400 hover:text-white"
                }`}
              >
                {cat.label} ({cat.symbols.length})
              </button>
            ))}
            <button
              type="button"
              onClick={() => setSymbolTab("pairs")}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                symbolTab === "pairs"
                  ? "bg-brand-500 text-white"
                  : "border border-slate-800 bg-surface-950 text-slate-400 hover:text-white"
              }`}
            >
              Paired Wraps ({MIRROR_PAIR_PALETTE.length})
            </button>
          </div>

          {symbolTab === "pairs" ? (
            <div className="flex flex-wrap gap-1.5">
              {MIRROR_PAIR_PALETTE.map((pair) => (
                <button
                  key={pair.label}
                  type="button"
                  onClick={() =>
                    onSpecChange({ ...spec, prefix: pair.left, suffix: pair.right })
                  }
                  className="rounded-lg border border-slate-800 bg-surface-950 px-3 py-1.5 text-xs text-slate-200 hover:border-fuchsia-500/60 hover:bg-fuchsia-500/10"
                >
                  {pair.label}
                </button>
              ))}
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {currentSymbolGroup?.symbols.map((sym) => (
                <button
                  key={sym}
                  type="button"
                  aria-label={`Add symbol ${sym}`}
                  onClick={() => handleInsertSymbol(sym)}
                  className="min-w-[2.25rem] rounded-lg border border-slate-800 bg-surface-950 px-2.5 py-1.5 text-sm text-slate-100 transition hover:border-fuchsia-500/60 hover:bg-fuchsia-500/15"
                >
                  {sym}
                </button>
              ))}
            </div>
          )}

          {/* Word Separators */}
          <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-800 pt-3">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Word Separator:
            </span>
            {WORD_SEPARATOR_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSpecChange({ ...spec, wordSeparator: opt.value })}
                className={`rounded border px-2.5 py-1 text-[11px] transition ${
                  spec.wordSeparator === opt.value
                    ? "border-fuchsia-500 bg-fuchsia-500/20 text-fuchsia-200"
                    : "border-slate-800 bg-surface-950 text-slate-300 hover:border-slate-600"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </section>
      )}

      {toolTab === "frames" && (
        <StyleGridSlider
          title="Frame & Border Bases"
          subtitle="9 style tiles at a time. Loads edges into your Left/Right inputs so you can tweak them."
          items={decoratorItems}
          selectedId={activeDecoratorId}
          onSelect={(decId) => {
            const dec = decorators.find((item) => item.id === decId);
            if (!dec) return;
            onSpecChange({
              ...spec,
              prefix: dec.prefix,
              suffix: dec.suffix,
              caseMode: dec.uppercaseInner ? "upper" : spec.caseMode,
            });
          }}
        />
      )}

      {toolTab === "apply" && (
        <section className="rounded-xl border border-slate-800 bg-surface-900 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Server{" "}
                {kind === "category" ? "Categories" : kind === "channel" ? "Channels" : "Roles"} (
                {targetRows.length})
              </h4>
              <p className="text-[11px] text-slate-500">
                Edit base names inline if desired, then apply individually or in bulk.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-slate-700 bg-surface-950 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setScope("all")}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    scope === "all" ? "bg-brand-500 text-white" : "text-slate-400 hover:text-white"
                  }`}
                >
                  All ({items.length})
                </button>
                <button
                  type="button"
                  disabled={selectedMultiKeys.size === 0}
                  onClick={() => setScope("selected")}
                  className={`rounded-md px-2.5 py-1 font-medium transition disabled:opacity-40 ${
                    useSelectedOnly
                      ? "bg-indigo-500 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  Selected ({selectedMultiKeys.size})
                </button>
              </div>

              <button
                type="button"
                disabled={changedRows.length === 0}
                onClick={() =>
                  onApplyBulk(changedRows.map((row) => ({ key: row.key, nextName: row.preview })))
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-fuchsia-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-fuchsia-500 disabled:opacity-40"
              >
                <Wand2 className="h-3.5 w-3.5" />
                Apply to Draft ({changedRows.length})
              </button>
            </div>
          </div>

          <div className="max-h-80 divide-y divide-slate-800/80 overflow-y-auto rounded-lg border border-slate-800 bg-surface-950/60">
            {targetRows.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500">
                No active items found in the selected scope.
              </p>
            ) : (
              targetRows.map((row) => (
                <div
                  key={row.key}
                  className="grid grid-cols-12 items-center gap-2 px-3 py-2 text-xs"
                >
                  <div className="col-span-4 min-w-0">
                    <div className="flex items-center gap-1.5">
                      {row.badge && (
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                          {row.badge}
                        </span>
                      )}
                      <span className="truncate text-slate-400" title={row.currentName}>
                        {row.currentName}
                      </span>
                    </div>
                  </div>

                  <div className="col-span-3">
                    <input
                      type="text"
                      value={customBaseNames[row.key] ?? row.baseName}
                      onChange={(e) =>
                        setCustomBaseNames((prev) => ({
                          ...prev,
                          [row.key]: e.target.value,
                        }))
                      }
                      aria-label={`Base name for ${row.currentName}`}
                      className="w-full rounded border border-slate-800 bg-surface-900 px-2 py-1 text-[11px] text-slate-200 focus:border-fuchsia-500 focus:outline-none"
                    />
                  </div>

                  <span
                    className="col-span-4 truncate font-medium text-fuchsia-200"
                    title={row.preview}
                  >
                    {row.preview}
                  </span>

                  <div className="col-span-1 text-right">
                    <button
                      type="button"
                      disabled={!row.changed}
                      onClick={() => onApplySingle(row.key, row.preview)}
                      className="rounded border border-slate-700 bg-surface-900 px-2 py-1 text-[10px] font-semibold text-slate-200 hover:border-fuchsia-500 disabled:opacity-35"
                    >
                      Apply
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}
    </div>
  );
}
