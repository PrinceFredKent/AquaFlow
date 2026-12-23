import { DRINK_TYPES } from '../constants';
import type { DayStats, DrinkEntry, DrinkTypeId, Unit } from '../types';
import { formatGoal, formatVolume, getDrinkMeta } from '../utils';
import { EntryRow } from './EntryRow';

interface HistoryViewProps {
  stats: DayStats;
  unit: Unit;
  useHydrationFactor: boolean;
  historyFilter: 'all' | DrinkTypeId;
  slideClass: string;
  onChangeFilter: (filter: 'all' | DrinkTypeId) => void;
  onOpenAdd: () => void;
  onEditEntry: (entry: DrinkEntry) => void;
  onDeleteEntry: (id: string) => void;
}

export function HistoryView({
  stats,
  unit,
  useHydrationFactor,
  historyFilter,
  slideClass,
  onChangeFilter,
  onOpenAdd,
  onEditEntry,
  onDeleteEntry,
}: HistoryViewProps) {
  const { entries, eff, goal } = stats;

  const usedTypes = new Set(entries.map((e) => e.type));
  const activeFilter =
    historyFilter !== 'all' && !usedTypes.has(historyFilter) ? 'all' : historyFilter;

  const pills: Array<{ id: 'all' | DrinkTypeId; name: string }> = [
    { id: 'all', name: `All (${entries.length})` },
  ];
  DRINK_TYPES.forEach((dt) => {
    const cnt = entries.filter((e) => e.type === dt.id).length;
    if (cnt > 0) pills.push({ id: dt.id, name: `${dt.name} (${cnt})` });
  });

  const totalsByType: Partial<Record<DrinkTypeId, number>> = {};
  let totalRaw = 0;
  entries.forEach((e) => {
    totalsByType[e.type] = (totalsByType[e.type] || 0) + e.amountMl;
    totalRaw += e.amountMl;
  });
  const sortedMix = (Object.entries(totalsByType) as Array<[DrinkTypeId, number]>).sort(
    (a, b) => b[1] - a[1]
  );

  const filtered = entries
    .filter((e) => activeFilter === 'all' || e.type === activeFilter)
    .sort((a, b) => (b.time || '').localeCompare(a.time || ''));

  return (
    <section id="view-history" className={`space-y-4 ${slideClass}`}>
      {/* Summary Bar */}
      <div className="card p-4 flex items-center justify-between gap-3">
        <div>
          <div className="text-xs text-[#587087]">Logged hydration</div>
          <div className="flex items-baseline gap-1.5 mt-0.5">
            <span id="history-total" className="text-xl font-bold text-[#0f1f30] tabular-nums">
              {formatVolume(eff, unit)}
            </span>
            <span id="history-goal-sub" className="text-xs text-[#587087] tabular-nums">
              / {formatGoal(goal, unit)}
            </span>
          </div>
        </div>
        <button
          id="history-add-btn"
          type="button"
          onClick={onOpenAdd}
          className="pressable bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-semibold px-3.5 py-2 rounded-full flex items-center gap-1.5 cursor-pointer shadow-sm"
        >
          <svg
            className="w-3.5 h-3.5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
          Log drink
        </button>
      </div>

      {/* Filter Pills */}
      <div id="history-filters" className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {pills.map((p) => {
          const active = activeFilter === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onChangeFilter(p.id)}
              className={`pressable shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer ${
                active
                  ? 'bg-[#0284c7] border-[#0284c7] text-white'
                  : 'bg-white border-[#dfeaf3] text-[#4b6781] hover:border-[#7dd3fc]'
              }`}
            >
              {p.name}
            </button>
          );
        })}
      </div>

      {/* Breakdown Mini Bar */}
      {entries.length > 0 && (
        <div id="breakdown-card" className="card p-3.5">
          <div className="text-xs font-medium text-[#587087] mb-2">Drink mix</div>
          <div
            id="breakdown-bar"
            className="w-full h-2.5 rounded-full overflow-hidden flex bg-[#edf4f9] gap-0.5"
          >
            {sortedMix.map(([type, vol]) => {
              const meta = getDrinkMeta(type);
              const pct = totalRaw > 0 ? (vol / totalRaw) * 100 : 0;
              return (
                <div
                  key={type}
                  style={{ width: `${pct}%`, background: meta.color }}
                  title={`${meta.name}: ${formatVolume(vol, unit)}`}
                />
              );
            })}
          </div>
          <div
            id="breakdown-legend"
            className="flex flex-wrap gap-x-3 gap-y-1.5 mt-2.5 text-xs text-[#3b556e]"
          >
            {sortedMix.map(([type, vol]) => {
              const meta = getDrinkMeta(type);
              return (
                <span key={type} className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ background: meta.color }}
                  />
                  <span>{meta.name}</span>
                  <span className="font-semibold text-[#0f1f30] tabular-nums">
                    {formatVolume(vol, unit, true)}
                  </span>
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* Full Log List */}
      <div id="history-list" className="space-y-2.5">
        {filtered.length === 0 ? (
          <div className="card p-8 text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#e6f3fb] text-[#0284c7] flex items-center justify-center mx-auto mb-3">
              <svg className="w-6 h-6" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
              </svg>
            </div>
            <div className="text-sm font-semibold text-[#0f1f30]">No entries for this day</div>
            <p className="text-xs text-[#587087] mt-1">
              Log a drink to build your hydration history.
            </p>
          </div>
        ) : (
          <div className="card p-3 space-y-2">
            {filtered.map((e) => (
              <EntryRow
                key={e.id}
                entry={e}
                unit={unit}
                useHydrationFactor={useHydrationFactor}
                compact={false}
                onEdit={onEditEntry}
                onDelete={onDeleteEntry}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
