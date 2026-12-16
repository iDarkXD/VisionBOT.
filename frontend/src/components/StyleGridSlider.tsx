"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export interface StyleGridItem {
  id: string;
  label: string;
  preview: string;
}

interface StyleGridSliderProps {
  title: string;
  subtitle?: string;
  items: readonly StyleGridItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  pageSize?: number;
  accentClass?: string;
}

export function StyleGridSlider({
  title,
  subtitle,
  items,
  selectedId,
  onSelect,
  pageSize = 9,
  accentClass = "border-fuchsia-500 bg-fuchsia-500/15 ring-1 ring-fuchsia-500/50",
}: StyleGridSliderProps) {
  const [offset, setOffset] = useState(0);
  const maxOffset = Math.max(0, items.length - pageSize);
  const clampedOffset = Math.min(offset, maxOffset);
  const visible = items.slice(clampedOffset, clampedOffset + pageSize);
  const rangeEnd = clampedOffset + visible.length;

  return (
    <div className="space-y-3 rounded-xl border border-slate-800 bg-surface-900 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            {title}
          </h4>
          {subtitle && <p className="text-[11px] text-slate-500">{subtitle}</p>}
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] text-slate-400">
            {items.length === 0 ? "0" : `${clampedOffset + 1}-${rangeEnd} / ${items.length}`}
          </span>
          {maxOffset > 0 && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label={`Previous ${title}`}
                disabled={clampedOffset === 0}
                onClick={() => setOffset((prev) => Math.max(0, Math.min(prev, maxOffset) - 3))}
                className="rounded-md border border-slate-700 bg-surface-950 p-1 text-slate-300 hover:bg-surface-800 disabled:opacity-35"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label={`Next ${title}`}
                disabled={clampedOffset >= maxOffset}
                onClick={() =>
                  setOffset((prev) => Math.min(maxOffset, Math.min(prev, maxOffset) + 3))
                }
                className="rounded-md border border-slate-700 bg-surface-950 p-1 text-slate-300 hover:bg-surface-800 disabled:opacity-35"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        {visible.map((item) => {
          const active = selectedId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              className={`flex min-w-0 flex-col justify-between rounded-lg border px-3 py-2.5 text-left transition ${
                active
                  ? accentClass
                  : "border-slate-800 bg-surface-950/70 hover:border-slate-600 hover:bg-surface-950"
              }`}
            >
              <span className="truncate text-[10px] font-medium text-slate-400">
                {item.label}
              </span>
              <span className="mt-1 truncate text-xs font-semibold text-white">
                {item.preview}
              </span>
            </button>
          );
        })}
      </div>

      {maxOffset > 0 && (
        <div className="flex items-center gap-3 pt-1">
          <span className="text-[10px] uppercase tracking-wider text-slate-500">Browse</span>
          <input
            type="range"
            aria-label={`${title} slider`}
            min={0}
            max={maxOffset}
            step={1}
            value={clampedOffset}
            onChange={(e) => setOffset(Number(e.target.value))}
            className="h-1.5 w-full cursor-pointer accent-fuchsia-500"
          />
        </div>
      )}
    </div>
  );
}
