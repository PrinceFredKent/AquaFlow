import { DRINK_TYPES, QUICK_PRESETS, RING_CIRCUMFERENCE } from '../constants';
import type {
  DayStats,
  DrinkEntry,
  DrinkTypeId,
  TimerState,
  Unit,
  WeatherState,
} from '../types';
import {
  formatClockTime,
  formatCountdown,
  formatGoal,
  formatRelativeTime,
  formatTemp,
  formatVolume,
  getDrinkMeta,
  getEffectiveIntervalMin,
  getWeatherAdjustment,
  weatherLabelFromCode,
} from '../utils';
import { EntryRow } from './EntryRow';
import { DrinkIcon, PresetIcon, WeatherIcon } from './Icons';

interface TodayViewProps {
  stats: DayStats;
  unit: Unit;
  useHydrationFactor: boolean;
  selectedDrinkType: DrinkTypeId;
  timer: TimerState;
  weather: WeatherState;
  weatherLoading: boolean;
  nowMs: number;
  goalPulseNonce: number;
  slideClass: string;
  onSelectDrinkType: (id: DrinkTypeId) => void;
  onQuickAdd: (ml: number) => void;
  onOpenCustom: () => void;
  onSeeAllHistory: () => void;
  onEditEntry: (entry: DrinkEntry) => void;
  onSnoozeTimer: () => void;
  onToggleTimerPause: () => void;
  onResetTimer: () => void;
  onRefreshWeather: () => void;
}

export function TodayView({
  stats,
  unit,
  useHydrationFactor,
  selectedDrinkType,
  timer,
  weather,
  weatherLoading,
  nowMs,
  goalPulseNonce,
  slideClass,
  onSelectDrinkType,
  onQuickAdd,
  onOpenCustom,
  onSeeAllHistory,
  onEditEntry,
  onSnoozeTimer,
  onToggleTimerPause,
  onResetTimer,
  onRefreshWeather,
}: TodayViewProps) {
  const { entries, raw, eff, pct, clampedPct, remaining, goal } = stats;
  const visualLevel = Math.min(92, Math.max(0, clampedPct * 0.88));
  const strokeDashoffset = RING_CIRCUMFERENCE * (1 - clampedPct / 100);
  const diff = eff - raw;

  const adj = getWeatherAdjustment(weather);
  const effIntMin = getEffectiveIntervalMin(timer, weather);
  const baseIntMin = Number(timer.baseIntervalMin || 60);

  const intervalMs = Math.max(60000, timer.intervalMs || effIntMin * 60 * 1000);
  const remainingMs = timer.paused
    ? Math.max(0, timer.pausedRemainingMs ?? 0)
    : Math.max(0, (timer.nextDrinkAt || nowMs) - nowMs);
  const elapsedPct =
    timer.enabled && (timer.paused || timer.nextDrinkAt !== null)
      ? Math.min(100, Math.max(0, ((intervalMs - remainingMs) / intervalMs) * 100))
      : 0;

  let timerStatusLabel = 'Next drink in';
  let timerCountdownText = formatCountdown(remainingMs);
  let timerTargetText = `at ${formatClockTime(timer.nextDrinkAt)}`;
  let timerDotClass = 'w-2 h-2 rounded-full bg-[#0284c7] shrink-0';
  let timerBarClass = 'h-full rounded-full bg-[#0284c7] transition-[width] duration-500';
  let showPlayIcon = false;

  if (!timer.enabled) {
    timerStatusLabel = 'Reminders off';
    timerCountdownText = 'Paused';
    timerTargetText = 'Enable in Settings';
    timerDotClass = 'w-2 h-2 rounded-full bg-[#94a3b8] shrink-0';
  } else if (!timer.paused && !timer.nextDrinkAt) {
    timerStatusLabel = 'Ready to start';
    timerCountdownText = `${effIntMin}:00`;
    timerTargetText = 'log a drink to start';
    timerDotClass = 'w-2 h-2 rounded-full bg-[#0284c7] shrink-0';
  } else if (timer.paused) {
    timerStatusLabel = 'Timer paused';
    timerTargetText = 'tap play to resume';
    timerDotClass = 'w-2 h-2 rounded-full bg-[#d97706] shrink-0';
    timerBarClass = 'h-full rounded-full bg-[#d97706] transition-[width] duration-500';
    showPlayIcon = true;
  } else if (remainingMs <= 0) {
    timerStatusLabel = 'Time to hydrate!';
    timerTargetText = 'log a drink to reset';
    timerDotClass = 'w-2 h-2 rounded-full bg-[#0d9488] animate-pulse shrink-0';
    timerBarClass = 'h-full rounded-full bg-[#0d9488] transition-[width] duration-500';
  }

  const paceBadgeText =
    timer.enabled && weather.autoAdjust && effIntMin !== baseIntMin
      ? `${effIntMin}m (${adj.tier.toLowerCase()})`
      : `${effIntMin}m pace`;

  const srcLabel =
    weather.source === 'live-gps'
      ? 'Live GPS'
      : weather.source === 'live-default'
        ? 'Live'
        : 'Preset';

  let impactText = 'Normal';
  if (!weather.autoAdjust) {
    impactText = 'Off';
  } else if (adj.goalPct > 0) {
    impactText = `+${adj.goalPct}% goal`;
  } else if (adj.intervalDeltaMin > 0) {
    impactText = `+${adj.intervalDeltaMin}m pace`;
  }

  const selMeta = getDrinkMeta(selectedDrinkType);
  const sortedRecent = [...entries]
    .sort((a, b) => (b.time || '').localeCompare(a.time || ''))
    .slice(0, 3);

  return (
    <section id="view-today" className={`space-y-4 ${slideClass}`}>
      {/* Progress Ring Card */}
      <div className="card px-5 py-5 flex flex-col items-center">
        <div
          key={goalPulseNonce > 0 ? `pulse-${goalPulseNonce}` : 'ring'}
          className={`relative flex items-center justify-center ${goalPulseNonce > 0 ? 'goal-reached' : ''}`}
          id="ring-wrapper"
        >
          <svg width="212" height="212" viewBox="0 0 212 212" className="relative z-10">
            <defs>
              <linearGradient id="oceanRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#38bdf8" />
                <stop offset="100%" stopColor="#0284c7" />
              </linearGradient>
            </defs>
            <circle
              id="ring-track"
              cx="106"
              cy="106"
              r="94"
              fill="none"
              stroke="#e4f0f8"
              strokeWidth="12"
            />
            <circle
              id="progress-ring-circle"
              cx="106"
              cy="106"
              r="94"
              fill="none"
              stroke="#0284c7"
              strokeWidth="12"
              strokeLinecap="round"
              transform="rotate(-90 106 106)"
              className="ring-progress"
              style={{
                strokeDasharray: `${RING_CIRCUMFERENCE}`,
                strokeDashoffset: `${strokeDashoffset}`,
              }}
            />
          </svg>

          {/* Center Water Orb */}
          <div className="orb-container absolute flex flex-col items-center justify-center z-0">
            <div className="water-fill" id="water-orb-fill" style={{ height: `${visualLevel}%` }}>
              <svg className="wave-svg back" viewBox="0 0 400 20" preserveAspectRatio="none">
                <path d="M0,10 Q50,0 100,10 T200,10 T300,10 T400,10 L400,20 L0,20 Z" fill="#0ea5e9" />
              </svg>
              <svg className="wave-svg" viewBox="0 0 400 20" preserveAspectRatio="none">
                <path d="M0,10 Q50,20 100,10 T200,10 T300,10 T400,10 L400,20 L0,20 Z" fill="#0284c7" />
              </svg>
            </div>
            <div className="orb-readout relative z-10 text-center px-3 py-1.5 rounded-2xl bg-white/60 backdrop-blur-[2px]">
              <div
                id="ring-percent"
                className="text-[34px] leading-none font-bold tracking-tight text-[#0f1f30] tabular-nums"
              >
                {pct}%
              </div>
              <div
                id="ring-consumed"
                className="text-xs font-semibold text-[#0c4a6e] mt-1 tabular-nums"
              >
                {formatVolume(eff, unit)}
              </div>
              <div id="ring-goal" className="text-xs text-[#3b556e] tabular-nums">
                of {formatGoal(goal, unit)}
              </div>
            </div>
          </div>
        </div>

        {/* Compact Metrics Row */}
        <div className="w-full grid grid-cols-3 gap-2 mt-4 pt-4 border-t border-[#ebf2f8]">
          <div className="text-center">
            <div className="text-xs text-[#587087]">Remaining</div>
            <div
              id="stat-remaining"
              className={`text-sm font-semibold mt-0.5 tabular-nums ${
                remaining === 0 ? 'text-[#0d9488]' : 'text-[#0f1f30]'
              }`}
            >
              {remaining === 0 ? 'Goal met!' : formatVolume(remaining, unit)}
            </div>
          </div>
          <div className="text-center border-x border-[#ebf2f8]">
            <div className="text-xs text-[#587087]">Drinks</div>
            <div id="stat-count" className="text-sm font-semibold text-[#0f1f30] mt-0.5 tabular-nums">
              {entries.length}
            </div>
          </div>
          <div className="text-center">
            <div className="text-xs text-[#587087]">Raw Vol</div>
            <div id="stat-raw" className="text-sm font-semibold text-[#0f1f30] mt-0.5 tabular-nums">
              {formatVolume(raw, unit, true)}
            </div>
          </div>
        </div>

        {useHydrationFactor && raw !== eff && entries.length > 0 && (
          <div
            id="hydration-note"
            className="mt-2.5 text-xs text-[#0369a1] bg-[#edf7fd] px-3 py-1 rounded-full"
          >
            Hydration-adjusted: {diff > 0 ? '+' : ''}
            {formatVolume(diff, unit)} vs raw volume
          </div>
        )}
      </div>

      {/* Countdown Timer & Weather Card */}
      <div id="timer-weather-card" className="card p-4 space-y-3">
        <div id="timer-section" className={`space-y-2 ${!timer.enabled ? 'opacity-60' : ''}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span id="timer-dot" className={timerDotClass} />
                <span
                  id="timer-status-label"
                  className="text-xs font-semibold uppercase tracking-wider text-[#587087]"
                >
                  {timerStatusLabel}
                </span>
              </div>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span
                  id="timer-countdown"
                  className="text-2xl font-bold tracking-tight text-[#0f1f30] tabular-nums"
                >
                  {timerCountdownText}
                </span>
                <span id="timer-target-time" className="text-xs text-[#587087] tabular-nums">
                  {timerTargetText}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                id="timer-snooze-btn"
                type="button"
                onClick={onSnoozeTimer}
                title="Snooze 10 minutes"
                aria-label="Snooze 10 minutes"
                className="pressable px-2.5 h-8 rounded-full bg-[#f0f7fc] border border-[#dfeaf3] text-xs font-semibold text-[#0369a1] hover:border-[#7dd3fc] cursor-pointer tabular-nums"
              >
                +10m
              </button>
              <button
                id="timer-pause-btn"
                type="button"
                onClick={onToggleTimerPause}
                title="Pause or resume timer"
                aria-label="Pause or resume timer"
                className="pressable w-8 h-8 rounded-full bg-[#f0f7fc] border border-[#dfeaf3] flex items-center justify-center text-[#36516b] hover:border-[#7dd3fc] cursor-pointer"
              >
                {showPlayIcon ? (
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
                    <polygon points="6 4 20 12 6 20 6 4" />
                  </svg>
                ) : (
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
                    <rect x="6" y="4" width="4" height="16" rx="1" />
                    <rect x="14" y="4" width="4" height="16" rx="1" />
                  </svg>
                )}
              </button>
              <button
                id="timer-reset-btn"
                type="button"
                onClick={onResetTimer}
                title="Reset countdown"
                aria-label="Reset countdown"
                className="pressable w-8 h-8 rounded-full bg-[#f0f7fc] border border-[#dfeaf3] flex items-center justify-center text-[#36516b] hover:border-[#7dd3fc] cursor-pointer"
              >
                <svg
                  className="w-3.5 h-3.5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                  <path d="M3 3v5h5" />
                </svg>
              </button>
            </div>
          </div>
          <div className="w-full h-1.5 rounded-full bg-[#edf4f9] overflow-hidden">
            <div
              id="timer-progress-bar"
              className={timerBarClass}
              style={{ width: `${elapsedPct}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-xs text-[#587087]">
            <span id="timer-last-drink" className="tabular-nums">
              Last drink: {formatRelativeTime(timer.lastDrinkAt, nowMs)}
            </span>
            <span id="timer-interval-badge" className="font-medium text-[#0284c7] tabular-nums">
              {paceBadgeText}
            </span>
          </div>
        </div>

        <div className="border-t border-[#ebf2f8]" />

        {/* Weather Awareness Row */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              id="weather-icon-wrap"
              className="w-9 h-9 rounded-xl bg-[#e0f2fe] text-[#0284c7] flex items-center justify-center shrink-0"
            >
              <WeatherIcon code={weather.code} />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span id="weather-temp" className="text-sm font-bold text-[#0f1f30] tabular-nums">
                  {formatTemp(weather.tempC, unit)}
                </span>
                <span id="weather-cond" className="text-xs text-[#587087] truncate">
                  {weather.condition || weatherLabelFromCode(weather.code)}
                </span>
              </div>
              <div className="text-xs text-[#587087] truncate">
                <span id="weather-location">
                  {weather.locationName || 'Kampala'} ({srcLabel})
                </span>{' '}
                ·{' '}
                <span id="weather-humidity" className="tabular-nums">
                  {Math.round(weather.humidity ?? 55)}%
                </span>{' '}
                humidity
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span
              id="weather-impact-badge"
              className="text-xs font-semibold px-2.5 py-1 rounded-full bg-[#edf7fd] text-[#0369a1] tabular-nums"
            >
              {impactText}
            </span>
            <button
              id="weather-refresh-btn"
              type="button"
              onClick={onRefreshWeather}
              title="Refresh live weather"
              aria-label="Refresh live weather"
              className="pressable w-8 h-8 rounded-full bg-[#f0f7fc] border border-[#dfeaf3] flex items-center justify-center text-[#36516b] hover:border-[#7dd3fc] cursor-pointer"
            >
              <svg
                id="weather-refresh-icon"
                className={`w-3.5 h-3.5 ${weatherLoading ? 'animate-spin' : ''}`}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                <path d="M21 3v6h-6" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      {/* Drink Type Picker */}
      <div>
        <div className="flex items-center justify-between mb-2 px-0.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#587087]">Beverage</h2>
          <span id="selected-factor-badge" className="text-xs font-medium text-[#0284c7]">
            {useHydrationFactor
              ? `${Math.round(selMeta.factor * 100)}% hydration`
              : '100% (factors off)'}
          </span>
        </div>
        <div id="drink-type-strip" className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
          {DRINK_TYPES.map((dt) => {
            const active = selectedDrinkType === dt.id;
            return (
              <button
                key={dt.id}
                type="button"
                onClick={() => onSelectDrinkType(dt.id)}
                className={`pressable shrink-0 flex items-center gap-2 px-3 py-2 rounded-2xl border text-xs font-semibold cursor-pointer ${
                  active
                    ? 'bg-[#0284c7] border-[#0284c7] text-white shadow-sm'
                    : 'bg-white border-[#dfeaf3] text-[#36516b] hover:border-[#7dd3fc]'
                }`}
              >
                <span
                  className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
                  style={{
                    background: active ? 'rgba(255,255,255,0.2)' : dt.bg,
                    color: active ? '#ffffff' : dt.color,
                  }}
                >
                  <DrinkIcon id={dt.id} />
                </span>
                <span>{dt.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Quick Add Presets */}
      <div>
        <div className="flex items-center justify-between mb-2 px-0.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#587087]">
            Quick Add
          </h2>
          <button
            id="open-custom-btn"
            type="button"
            onClick={onOpenCustom}
            className="pressable text-xs font-semibold text-[#0284c7] hover:text-[#0369a1] cursor-pointer"
          >
            + Custom
          </button>
        </div>
        <div id="presets-grid" className="grid grid-cols-3 gap-2.5">
          {QUICK_PRESETS.map((p) => {
            const volLabel = unit === 'oz' ? p.ozLabel : `${p.ml} ml`;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onQuickAdd(p.ml)}
                className="card pressable py-3.5 px-2 flex flex-col items-center gap-1.5 hover:border-[#38bdf8] hover:bg-[#f4fafe] cursor-pointer"
              >
                <span
                  className="w-9 h-9 rounded-2xl flex items-center justify-center"
                  style={{ background: selMeta.bg, color: selMeta.color }}
                >
                  <PresetIcon id={p.id} />
                </span>
                <span className="text-xs font-semibold text-[#0f1f30]">{p.label}</span>
                <span className="text-xs font-medium text-[#0284c7] tabular-nums">+{volLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Recent Entries Preview */}
      <div className="card p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-[#0f1f30]">Recent Drinks</h2>
          <button
            id="see-all-history"
            type="button"
            onClick={onSeeAllHistory}
            className="pressable text-xs font-semibold text-[#0284c7] hover:text-[#0369a1] cursor-pointer"
          >
            See all
          </button>
        </div>
        <div id="recent-list" className="space-y-2">
          {sortedRecent.length === 0 ? (
            <div className="text-center py-6 text-xs text-[#647b91]">
              No drinks logged yet. Tap a quick-add button above to start!
            </div>
          ) : (
            sortedRecent.map((e) => (
              <EntryRow
                key={e.id}
                entry={e}
                unit={unit}
                useHydrationFactor={useHydrationFactor}
                compact
                onEdit={onEditEntry}
              />
            ))
          )}
        </div>
      </div>
    </section>
  );
}
