"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Ban,
  Flame,
  Gavel,
  Link2,
  Loader2,
  MessageSquareWarning,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import {
  ApiClientError,
  createGuildCase,
  fetchGuildCases,
  updateGuildCase,
} from "@/lib/api";
import type {
  ChannelNode,
  EscalationAction,
  ModRuleAction,
  ModerationCase,
  ModerationSettings,
  RoleNode,
  StrikeEscalationRule,
} from "@/types/visionbot";

export type ModerationSection = "hub" | "words" | "links" | "spam" | "cases";

interface ModerationDefenseViewProps {
  guildId: string;
  backendToken: string;
  channels: ChannelNode[];
  roles: RoleNode[];
  moderation: ModerationSettings;
  onChangeModeration: (next: ModerationSettings) => void;
  onBackToDefenseHub: () => void;
  onTokenRefreshed: (token: string) => void;
  onFeedback: (msg: { kind: "info" | "error"; text: string }) => void;
}

const RULE_ACTION_OPTIONS: readonly { value: ModRuleAction; label: string }[] = [
  { value: "log", label: "Log Only" },
  { value: "delete", label: "Delete Message" },
  { value: "delete_warn", label: "Delete + Issue Strike" },
  { value: "timeout", label: "Delete + Strike + Timeout" },
  { value: "quarantine", label: "Delete + Strike + Quarantine" },
  { value: "kick", label: "Delete + Kick" },
  { value: "ban", label: "Delete + Ban" },
];

export function ModerationDefenseView({
  guildId,
  backendToken,
  channels,
  roles,
  moderation,
  onChangeModeration,
  onBackToDefenseHub,
  onTokenRefreshed,
  onFeedback,
}: ModerationDefenseViewProps) {
  const [section, setSection] = useState<ModerationSection>("hub");
  const [wordsInput, setWordsInput] = useState(moderation.blocked_words.join(", "));
  const [severeInput, setSevereInput] = useState(moderation.severe_blocked_words.join(", "));
  const [domainsInput, setDomainsInput] = useState(moderation.allowed_link_domains.join(", "));
  const [extensionsInput, setExtensionsInput] = useState(
    moderation.blocked_file_extensions.join(", "),
  );

  const [cases, setCases] = useState<ModerationCase[]>([]);
  const [loadingCases, setLoadingCases] = useState(false);
  const [caseTargetId, setCaseTargetId] = useState("");
  const [caseAction, setCaseAction] = useState<
    "warn" | "timeout" | "quarantine" | "kick" | "ban"
  >("warn");
  const [caseReason, setCaseReason] = useState("");
  const [caseDuration, setCaseDuration] = useState(10);
  const [creatingCase, setCreatingCase] = useState(false);

  const [newThreshold, setNewThreshold] = useState(3);
  const [newEscAction, setNewEscAction] = useState<EscalationAction>("timeout");
  const [newEscMinutes, setNewEscMinutes] = useState(15);

  const textChannels = channels.filter(
    (c) => c.id !== null && !c.delete && (c.type === "text" || c.type === "announcement"),
  );
  const selectableRoles = roles.filter((r) => r.id !== null && !r.is_default && !r.delete);

  const parseCsv = (raw: string): string[] =>
    raw
      .split(/[\n,]/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

  const loadCases = useCallback(async () => {
    setLoadingCases(true);
    try {
      const list = await fetchGuildCases(guildId, backendToken, {
        limit: 50,
        onTokenRefreshed,
      });
      setCases(list);
    } catch (err) {
      onFeedback({
        kind: "error",
        text: err instanceof ApiClientError ? err.message : "Failed to load moderation cases.",
      });
    } finally {
      setLoadingCases(false);
    }
  }, [guildId, backendToken, onTokenRefreshed, onFeedback]);

  useEffect(() => {
    if (section === "cases") {
      void loadCases();
    }
  }, [section, loadCases]);

  const handleCreateCase = async () => {
    if (!/^\d{15,22}$/.test(caseTargetId.trim())) {
      onFeedback({ kind: "error", text: "Enter a valid Discord User ID (15-22 digits)." });
      return;
    }
    setCreatingCase(true);
    try {
      const created = await createGuildCase(
        guildId,
        {
          target_user_id: caseTargetId.trim(),
          action: caseAction,
          reason: caseReason.trim() || undefined,
          strikes: caseAction === "warn" || caseAction === "timeout" ? 1 : 2,
          duration_minutes: caseAction === "timeout" ? caseDuration : undefined,
          execute_action: true,
        },
        backendToken,
        onTokenRefreshed,
      );
      setCases((prev) => [created, ...prev]);
      setCaseReason("");
      onFeedback({
        kind: "info",
        text: `Issued Case #${created.case_number} (${created.action}).`,
      });
    } catch (err) {
      onFeedback({
        kind: "error",
        text: err instanceof ApiClientError ? err.message : "Failed to create case.",
      });
    } finally {
      setCreatingCase(false);
    }
  };

  const handleRevokeCase = async (item: ModerationCase) => {
    try {
      const updated = await updateGuildCase(
        guildId,
        item.id,
        { active: !item.active },
        backendToken,
        onTokenRefreshed,
      );
      setCases((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    } catch (err) {
      onFeedback({
        kind: "error",
        text: err instanceof ApiClientError ? err.message : "Failed to update case.",
      });
    }
  };

  const addEscalationRule = () => {
    const rule: StrikeEscalationRule = {
      threshold: Math.max(1, Math.min(50, newThreshold)),
      action: newEscAction,
      duration_minutes: newEscAction === "timeout" ? Math.max(1, newEscMinutes) : 0,
    };
    const filtered = moderation.escalation_rules.filter((r) => r.threshold !== rule.threshold);
    onChangeModeration({
      ...moderation,
      escalation_rules: [...filtered, rule].sort((a, b) => a.threshold - b.threshold),
    });
  };

  if (section === "hub") {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-surface-900 p-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBackToDefenseHub}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-surface-950 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-surface-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Defense Hub
            </button>
            <div>
              <h3 className="text-base font-bold text-white">Moderation &amp; AutoMod Suite</h3>
              <p className="text-xs text-slate-400">
                Choose a specialized moderation engine: word evasion, links/phishing, flood/heat,
                or numbered cases &amp; strike escalation.
              </p>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-surface-950 px-3 py-1.5 text-xs font-semibold text-white">
            <input
              type="checkbox"
              checked={moderation.enabled}
              onChange={(e) => onChangeModeration({ ...moderation, enabled: e.target.checked })}
            />
            Master AutoMod Enabled
          </label>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <button
            type="button"
            onClick={() => setSection("words")}
            className="group flex flex-col justify-between rounded-2xl border border-rose-500/30 bg-surface-900/90 p-5 text-left transition hover:-translate-y-0.5 hover:border-rose-400/60"
          >
            <div>
              <div className="flex items-center justify-between">
                <div className="rounded-xl bg-rose-500/15 p-2.5 text-rose-300">
                  <MessageSquareWarning className="h-5 w-5" />
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 group-hover:text-white">
                  Open Word Filter
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>
              <h4 className="mt-4 text-base font-bold text-white">Word &amp; Evasion Filter</h4>
              <p className="mt-1 text-xs text-slate-400">
                Standard &amp; severe word lists with leetspeak/accent anti-evasion matching.
              </p>
            </div>
            <span className="mt-4 inline-flex w-fit rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
              {moderation.blocked_words.length + moderation.severe_blocked_words.length} terms ·
              action: {moderation.word_action}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSection("links")}
            className="group flex flex-col justify-between rounded-2xl border border-sky-500/30 bg-surface-900/90 p-5 text-left transition hover:-translate-y-0.5 hover:border-sky-400/60"
          >
            <div>
              <div className="flex items-center justify-between">
                <div className="rounded-xl bg-sky-500/15 p-2.5 text-sky-300">
                  <Link2 className="h-5 w-5" />
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 group-hover:text-white">
                  Open Link Shield
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>
              <h4 className="mt-4 text-base font-bold text-white">
                Links, Invites &amp; Phishing
              </h4>
              <p className="mt-1 text-xs text-slate-400">
                Block invites, external URLs, shorteners, phishing lookalikes, and dangerous files.
              </p>
            </div>
            <span className="mt-4 inline-flex w-fit rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
              Action: {moderation.link_action}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSection("spam")}
            className="group flex flex-col justify-between rounded-2xl border border-amber-500/30 bg-surface-900/90 p-5 text-left transition hover:-translate-y-0.5 hover:border-amber-400/60"
          >
            <div>
              <div className="flex items-center justify-between">
                <div className="rounded-xl bg-amber-500/15 p-2.5 text-amber-300">
                  <Flame className="h-5 w-5" />
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 group-hover:text-white">
                  Open Spam &amp; Heat
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>
              <h4 className="mt-4 text-base font-bold text-white">Spam, Heat &amp; Flood</h4>
              <p className="mt-1 text-xs text-slate-400">
                Flood window, duplicate spam, CAPS %, emojis, newlines, Zalgo, and max mentions.
              </p>
            </div>
            <span className="mt-4 inline-flex w-fit rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
              Action: {moderation.spam_action}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSection("cases")}
            className="group flex flex-col justify-between rounded-2xl border border-emerald-500/30 bg-surface-900/90 p-5 text-left transition hover:-translate-y-0.5 hover:border-emerald-400/60"
          >
            <div>
              <div className="flex items-center justify-between">
                <div className="rounded-xl bg-emerald-500/15 p-2.5 text-emerald-300">
                  <Gavel className="h-5 w-5" />
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 group-hover:text-white">
                  Open Cases &amp; Escalation
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>
              <h4 className="mt-4 text-base font-bold text-white">
                Cases &amp; Strike Escalation
              </h4>
              <p className="mt-1 text-xs text-slate-400">
                Strike ladder rules plus numbered moderation cases (#ID), warn, timeout, kick &amp;
                ban.
              </p>
            </div>
            <span className="mt-4 inline-flex w-fit rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
              {moderation.escalation_rules.length} escalation rule(s)
            </span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-surface-900 p-4">
        <button
          type="button"
          onClick={() => setSection("hub")}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-surface-950 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-surface-800"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Moderation Menu
        </button>
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          {section === "words"
            ? "Word & Evasion Filter"
            : section === "links"
              ? "Links, Invites & Phishing"
              : section === "spam"
                ? "Spam, Heat & Flood"
                : "Cases & Strike Escalation"}
        </span>
      </div>

      {section === "words" && (
        <section className="rounded-xl border border-slate-800 bg-surface-900 p-5 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-400">
                Blocked Words (comma or newline)
              </label>
              <textarea
                rows={3}
                value={wordsInput}
                onChange={(e) => {
                  setWordsInput(e.target.value);
                  onChangeModeration({ ...moderation, blocked_words: parseCsv(e.target.value) });
                }}
                placeholder="spam, scam..."
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">
                Severe Blocked Words (zero-tolerance list)
              </label>
              <textarea
                rows={3}
                value={severeInput}
                onChange={(e) => {
                  setSevereInput(e.target.value);
                  onChangeModeration({
                    ...moderation,
                    severe_blocked_words: parseCsv(e.target.value),
                  });
                }}
                placeholder="dox, slur..."
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-400">Word Violation Action</label>
              <select
                value={moderation.word_action}
                onChange={(e) =>
                  onChangeModeration({ ...moderation, word_action: e.target.value as ModRuleAction })
                }
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
              >
                {RULE_ACTION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end pb-2 text-xs text-slate-200">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={moderation.anti_evasion_enabled}
                  onChange={(e) =>
                    onChangeModeration({ ...moderation, anti_evasion_enabled: e.target.checked })
                  }
                />
                Anti-Evasion Normalization (defeats l33tspeak &amp; f.r.e.e punctuation bypass)
              </label>
            </div>
          </div>
        </section>
      )}

      {section === "links" && (
        <section className="rounded-xl border border-slate-800 bg-surface-900 p-5 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-400">Link Rule Action</label>
              <select
                value={moderation.link_action}
                onChange={(e) =>
                  onChangeModeration({ ...moderation, link_action: e.target.value as ModRuleAction })
                }
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
              >
                {RULE_ACTION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col justify-center gap-2 text-xs text-slate-200">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={moderation.block_invites}
                  onChange={(e) =>
                    onChangeModeration({ ...moderation, block_invites: e.target.checked })
                  }
                />
                Block Discord Invites
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={moderation.block_links}
                  onChange={(e) =>
                    onChangeModeration({ ...moderation, block_links: e.target.checked })
                  }
                />
                Block External URLs (except allowlist)
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={moderation.block_url_shorteners}
                  onChange={(e) =>
                    onChangeModeration({ ...moderation, block_url_shorteners: e.target.checked })
                  }
                />
                Block URL Shorteners (bit.ly, tinyurl...)
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={moderation.block_phishing_domains}
                  onChange={(e) =>
                    onChangeModeration({ ...moderation, block_phishing_domains: e.target.checked })
                  }
                />
                Block Phishing Lookalikes (dlscord, nitro-gift...)
              </label>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-400">Allowed Link Domains</label>
              <textarea
                rows={2}
                value={domainsInput}
                onChange={(e) => {
                  setDomainsInput(e.target.value);
                  onChangeModeration({
                    ...moderation,
                    allowed_link_domains: parseCsv(e.target.value),
                  });
                }}
                placeholder="youtube.com, roblox.com, github.com"
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">
                Blocked File Extensions (comma separated)
              </label>
              <textarea
                rows={2}
                value={extensionsInput}
                onChange={(e) => {
                  setExtensionsInput(e.target.value);
                  onChangeModeration({
                    ...moderation,
                    blocked_file_extensions: parseCsv(e.target.value),
                  });
                }}
                placeholder="exe, bat, scr, msi, cmd"
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
              />
            </div>
          </div>
        </section>
      )}

      {section === "spam" && (
        <section className="rounded-xl border border-slate-800 bg-surface-900 p-5 space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs text-slate-400">Spam Rule Action</label>
              <select
                value={moderation.spam_action}
                onChange={(e) =>
                  onChangeModeration({ ...moderation, spam_action: e.target.value as ModRuleAction })
                }
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
              >
                {RULE_ACTION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">
                Flood Limit (msgs, 0 = off)
              </label>
              <input
                type="number"
                min={0}
                max={50}
                value={moderation.spam_max_messages}
                onChange={(e) =>
                  onChangeModeration({
                    ...moderation,
                    spam_max_messages: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Flood Window (s)</label>
              <input
                type="number"
                min={2}
                max={60}
                value={moderation.spam_window_seconds}
                onChange={(e) =>
                  onChangeModeration({
                    ...moderation,
                    spam_window_seconds: Math.max(2, Number(e.target.value) || 5),
                  })
                }
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">
                Max CAPS % (min 15 chars, 0 = off)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={moderation.max_caps_percent}
                onChange={(e) =>
                  onChangeModeration({
                    ...moderation,
                    max_caps_percent: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                  })
                }
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Max Emojis (0 = off)</label>
              <input
                type="number"
                min={0}
                max={50}
                value={moderation.max_emojis}
                onChange={(e) =>
                  onChangeModeration({
                    ...moderation,
                    max_emojis: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Max Newlines / Mentions</label>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="number"
                  min={0}
                  max={40}
                  value={moderation.max_newlines}
                  onChange={(e) =>
                    onChangeModeration({
                      ...moderation,
                      max_newlines: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full rounded-lg border border-slate-700 bg-surface-950 px-2 py-2 text-xs text-white"
                />
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={moderation.max_mentions}
                  onChange={(e) =>
                    onChangeModeration({
                      ...moderation,
                      max_mentions: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full rounded-lg border border-slate-700 bg-surface-950 px-2 py-2 text-xs text-white"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-5 text-xs text-slate-200">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={moderation.block_duplicate_messages}
                onChange={(e) =>
                  onChangeModeration({ ...moderation, block_duplicate_messages: e.target.checked })
                }
              />
              Block Repeated Duplicate Messages
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={moderation.block_zalgo}
                onChange={(e) =>
                  onChangeModeration({ ...moderation, block_zalgo: e.target.checked })
                }
              />
              Block Zalgo / Corrupt Diacritics
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={moderation.auto_delete_violations}
                onChange={(e) =>
                  onChangeModeration({ ...moderation, auto_delete_violations: e.target.checked })
                }
              />
              Auto-Delete Violating Messages
            </label>
          </div>

          <div>
            <p className="mb-1.5 text-xs text-slate-400">Exempt Channels</p>
            <div className="flex flex-wrap gap-1.5">
              {textChannels.map((ch) => {
                const cid = ch.id ?? "";
                const active = moderation.exempt_channel_ids.includes(cid);
                return (
                  <button
                    key={cid}
                    type="button"
                    onClick={() => {
                      const next = new Set(moderation.exempt_channel_ids);
                      if (next.has(cid)) next.delete(cid);
                      else next.add(cid);
                      onChangeModeration({
                        ...moderation,
                        exempt_channel_ids: Array.from(next),
                      });
                    }}
                    className={`rounded-md px-2 py-1 text-[11px] transition ${
                      active
                        ? "bg-amber-500/20 text-amber-200 ring-1 ring-amber-500/50"
                        : "border border-slate-800 bg-surface-950 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    #{ch.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-xs text-slate-400">Exempt Roles</p>
            <div className="flex flex-wrap gap-1.5">
              {selectableRoles.map((role) => {
                const rid = role.id ?? "";
                const active = moderation.exempt_role_ids.includes(rid);
                return (
                  <button
                    key={rid}
                    type="button"
                    onClick={() => {
                      const next = new Set(moderation.exempt_role_ids);
                      if (next.has(rid)) next.delete(rid);
                      else next.add(rid);
                      onChangeModeration({ ...moderation, exempt_role_ids: Array.from(next) });
                    }}
                    className={`rounded-md px-2 py-1 text-[11px] transition ${
                      active
                        ? "bg-rose-500/20 text-rose-200 ring-1 ring-rose-500/50"
                        : "border border-slate-800 bg-surface-950 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    @{role.name}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {section === "cases" && (
        <div className="space-y-5">
          {/* Strike Ladder Config */}
          <section className="rounded-xl border border-slate-800 bg-surface-900 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Automatic Strike Ladder
                </h4>
                <p className="text-[11px] text-slate-500">
                  Escalate sanctions automatically as active non-expired strikes accumulate.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-400">Strike expiry (days):</span>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={moderation.strike_expiry_days}
                  onChange={(e) =>
                    onChangeModeration({
                      ...moderation,
                      strike_expiry_days: Math.max(1, Number(e.target.value) || 30),
                    })
                  }
                  className="w-16 rounded-lg border border-slate-700 bg-surface-950 px-2 py-1 text-xs text-white"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <input
                type="number"
                min={1}
                max={50}
                value={newThreshold}
                onChange={(e) => setNewThreshold(Number(e.target.value))}
                className="w-20 rounded-lg border border-slate-700 bg-surface-950 px-2 py-1.5 text-white"
              />
              <span className="text-slate-400">strikes &rarr;</span>
              <select
                value={newEscAction}
                onChange={(e) => setNewEscAction(e.target.value as EscalationAction)}
                className="rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1.5 text-white"
              >
                <option value="timeout">Timeout</option>
                <option value="quarantine">Quarantine</option>
                <option value="kick">Kick</option>
                <option value="ban">Ban</option>
              </select>
              {newEscAction === "timeout" && (
                <input
                  type="number"
                  min={1}
                  max={40320}
                  value={newEscMinutes}
                  onChange={(e) => setNewEscMinutes(Number(e.target.value))}
                  className="w-20 rounded-lg border border-slate-700 bg-surface-950 px-2 py-1.5 text-white"
                />
              )}
              <button
                type="button"
                onClick={addEscalationRule}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Rule
              </button>
            </div>

            {moderation.escalation_rules.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {moderation.escalation_rules.map((rule) => (
                  <span
                    key={rule.threshold}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1 text-xs text-slate-200"
                  >
                    <strong>{rule.threshold} strikes</strong> &rarr; {rule.action}
                    {rule.action === "timeout" ? ` (${rule.duration_minutes}m)` : ""}
                    <button
                      type="button"
                      onClick={() =>
                        onChangeModeration({
                          ...moderation,
                          escalation_rules: moderation.escalation_rules.filter(
                            (r) => r.threshold !== rule.threshold,
                          ),
                        })
                      }
                      className="text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </section>

          {/* Create Case + Numbered Cases Ledger */}
          <section className="rounded-xl border border-slate-800 bg-surface-900 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Numbered Moderation Cases ({cases.length})
              </h4>
              <button
                type="button"
                disabled={loadingCases}
                onClick={() => void loadCases()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-surface-800"
              >
                <RefreshCw className={`h-3 w-3 ${loadingCases ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>

            <div className="grid gap-2 sm:grid-cols-12">
              <input
                type="text"
                value={caseTargetId}
                onChange={(e) => setCaseTargetId(e.target.value)}
                placeholder="Target Discord User ID..."
                className="rounded-lg border border-slate-700 bg-surface-950 px-3 py-1.5 font-mono text-xs text-white sm:col-span-3"
              />
              <select
                value={caseAction}
                onChange={(e) =>
                  setCaseAction(
                    e.target.value as "warn" | "timeout" | "quarantine" | "kick" | "ban",
                  )
                }
                className="rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1.5 text-xs text-white sm:col-span-2"
              >
                <option value="warn">Warn (+1 strike)</option>
                <option value="timeout">Timeout</option>
                <option value="quarantine">Quarantine</option>
                <option value="kick">Kick</option>
                <option value="ban">Ban</option>
              </select>
              {caseAction === "timeout" && (
                <input
                  type="number"
                  min={1}
                  max={40320}
                  value={caseDuration}
                  onChange={(e) => setCaseDuration(Number(e.target.value))}
                  className="rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1.5 text-xs text-white sm:col-span-1"
                />
              )}
              <input
                type="text"
                value={caseReason}
                onChange={(e) => setCaseReason(e.target.value)}
                placeholder="Reason..."
                className={`rounded-lg border border-slate-700 bg-surface-950 px-3 py-1.5 text-xs text-white ${
                  caseAction === "timeout" ? "sm:col-span-4" : "sm:col-span-5"
                }`}
              />
              <button
                type="button"
                disabled={creatingCase}
                onClick={() => void handleCreateCase()}
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50 sm:col-span-2"
              >
                {creatingCase ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Ban className="h-3.5 w-3.5" />
                )}
                Execute Case
              </button>
            </div>

            {loadingCases ? (
              <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Loading cases...</span>
              </div>
            ) : cases.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                No moderation cases recorded yet.
              </p>
            ) : (
              <div className="max-h-72 divide-y divide-slate-800/80 overflow-y-auto rounded-lg border border-slate-800 bg-surface-950/60">
                {cases.map((c) => (
                  <div
                    key={c.id}
                    className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs ${
                      !c.active ? "opacity-50" : ""
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-white">#{c.case_number}</span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-rose-300">
                          {c.action}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">
                          user:{c.target_user_id}
                        </span>
                        <span className="text-[11px] text-amber-300">{c.strikes} strike(s)</span>
                      </div>
                      {c.reason && <p className="mt-0.5 text-slate-300">{c.reason}</p>}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRevokeCase(c)}
                      className="rounded border border-slate-700 bg-surface-900 px-2.5 py-1 text-[11px] text-slate-200 hover:border-slate-500"
                    >
                      {c.active ? "Revoke" : "Restore"}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
