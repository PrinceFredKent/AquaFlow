import type { DrinkEntry, Unit } from '../types';
import { formatTime12h, formatVolume, getDrinkMeta, getEffectiveEntryMl } from '../utils';
import { DrinkIcon } from './Icons';

interface EntryRowProps {
  entry: DrinkEntry;
  unit: Unit;
  useHydrationFactor: boolean;
  compact?: boolean;
  onEdit: (entry: DrinkEntry) => void;
  onDelete?: (id: string) => void;
}

export function EntryRow({
  entry,
  unit,
  useHydrationFactor,
  compact = false,
  onEdit,
  onDelete,
}: EntryRowProps) {
  const meta = getDrinkMeta(entry.type);
  const eff = getEffectiveEntryMl(entry, useHydrationFactor);
  const showEff = useHydrationFactor && eff !== entry.amountMl;
  const notePart = entry.note ? ` · ${entry.note}` : '';

  return (
    <div className="flex items-center gap-3 p-2.5 rounded-2xl bg-[#f7fbfe] border border-[#e7f0f7] hover:border-[#cce4f5] transition-colors">
      <span
        className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
        style={{ background: meta.bg, color: meta.color }}
      >
        <DrinkIcon id={meta.id} />
      </span>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="text-sm font-semibold text-[#0f1f30] truncate">{meta.name}</span>
          <span className="text-xs text-[#587087] shrink-0 tabular-nums">
            {formatTime12h(entry.time)}
          </span>
        </div>
        <div className="text-xs text-[#587087] truncate">
          {showEff ? `Counts as ${formatVolume(eff, unit)}` : 'Full hydration'}
          {notePart}
        </div>
      </div>
      <div className="text-right shrink-0 flex items-center gap-1.5">
        <span className="text-sm font-bold text-[#0f1f30] tabular-nums mr-0.5">
          {formatVolume(entry.amountMl, unit)}
        </span>
        <button
          type="button"
          onClick={() => onEdit(entry)}
          className="pressable w-7 h-7 rounded-lg bg-white border border-[#dfeaf3] flex items-center justify-center text-[#587087] hover:text-[#0284c7] hover:border-[#7dd3fc] cursor-pointer"
          aria-label="Edit entry"
        >
          <svg
            className="w-3.5 h-3.5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
          </svg>
        </button>
        {!compact && onDelete && (
          <button
            type="button"
            onClick={() => onDelete(entry.id)}
            className="pressable w-7 h-7 rounded-lg bg-white border border-[#dfeaf3] flex items-center justify-center text-[#587087] hover:text-[#dc2626] hover:border-[#fecaca] cursor-pointer"
            aria-label="Delete entry"
          >
            <svg
              className="w-3.5 h-3.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3 6h18" />
              <path d="M8 6V4h8v2" />
              <path d="M19 6l-1 14H6L5 6" />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}
