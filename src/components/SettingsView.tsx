import type { MouseEvent } from 'react';
import { DRINK_TYPES, GOAL_PRESETS, INTERVAL_OPTIONS, WEATHER_PRESETS } from '../constants';
import type { ThemeMode, TimerState, Unit, WeatherPreset, WeatherState } from '../types';
import { formatGoal, formatTemp, getEffectiveIntervalMin } from '../utils';
import { DrinkIcon } from './Icons';

interface SettingsViewProps {
  userEmail: string;
  userName: string | null;
  goalMl: number;
  unit: Unit;
  theme: ThemeMode;
  useHydrationFactor: boolean;
  timer: TimerState;
  weather: WeatherState;
  slideClass: string;
  onGoalSliderInput: (ml: number) => void;
  onGoalSliderCommit: (ml: number) => void;
  onGoalPreset: (ml: number) => void;
  onToggleTimer: () => void;
  onSelectInterval: (mins: number) => void;
  onToggleWeather: () => void;
  onUseGpsWeather: () => void;
  onRefreshDefaultWeather: () => void;
  onSelectWeatherPreset: (preset: WeatherPreset) => void;
  onSelectTheme: (mode: ThemeMode, ev: MouseEvent<HTMLButtonElement>) => void;
  onSelectUnit: (unit: Unit) => void;
  onToggleHydrationFactors: () => void;
  onClearDay: () => void;
  onSignOut: () => void;
}

const SRC_MAP: Record<WeatherState['source'], string> = {
  'live-gps': 'Live GPS',
  'live-default': 'Live',
  preset: 'Preset',
};

const THEME_OPTIONS: Array<{ mode: ThemeMode; label: string }> = [
  { mode: 'system', label: 'Auto' },
  { mode: 'light', label: 'Light' },
  { mode: 'dark', label: 'Dark' },
];

export function SettingsView({
  userEmail,
  userName,
  goalMl,
  unit,
  theme,
  useHydrationFactor,
  timer,
  weather,
  slideClass,
  onGoalSliderInput,
  onGoalSliderCommit,
  onGoalPreset,
  onToggleTimer,
  onSelectInterval,
  onToggleWeather,
  onUseGpsWeather,
  onRefreshDefaultWeather,
  onSelectWeatherPreset,
  onSelectTheme,
  onSelectUnit,
  onToggleHydrationFactors,
  onClearDay,
  onSignOut,
}: SettingsViewProps) {
  const effIntMin = getEffectiveIntervalMin(timer, weather);
  const activeUnitClass = 'bg-[#0284c7] text-white shadow-sm';
  const idleUnitClass = 'text-[#486580] hover:text-[#0f1f30]';

  return (
    <section id="view-settings" className={`space-y-4 ${slideClass}`}>
      {/* Daily Goal Card */}
      <div className="card p-4 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#0f1f30]">Daily Hydration Goal</h2>
            <p className="text-xs text-[#587087] mt-0.5">Adjust your target intake for each day</p>
          </div>
          <div id="settings-goal-display" className="text-base font-bold text-[#0284c7] tabular-nums">
            {formatGoal(goalMl, unit)}
          </div>
        </div>

        <input
          id="goal-slider"
          type="range"
          className="ocean-range"
          min={1000}
          max={5000}
          step={100}
          value={goalMl}
          onChange={(e) => onGoalSliderInput(parseInt(e.target.value, 10))}
          onMouseUp={(e) => onGoalSliderCommit(parseInt(e.currentTarget.value, 10))}
          onTouchEnd={(e) => onGoalSliderCommit(parseInt(e.currentTarget.value, 10))}
          onKeyUp={(e) => onGoalSliderCommit(parseInt(e.currentTarget.value, 10))}
        />

        <div className="flex flex-wrap gap-2" id="goal-presets">
          {GOAL_PRESETS.map((ml) => {
            const active = Math.abs(goalMl - ml) < 10;
            return (
              <button
                key={ml}
                type="button"
                onClick={() => onGoalPreset(ml)}
                className={`pressable px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer tabular-nums ${
                  active
                    ? 'bg-[#0284c7] border-[#0284c7] text-white'
                    : 'bg-[#f8fbfd] border-[#dfeaf3] text-[#36516b] hover:border-[#7dd3fc]'
                }`}
              >
                {formatGoal(ml, unit)}
              </button>
            );
          })}
        </div>
      </div>

      {/* Reminders & Weather Card */}
      <div className="card p-4 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#0f1f30]">Drink Reminder Timer</h2>
            <p className="text-xs text-[#587087] mt-0.5">
              Resets automatically each time you log a drink
            </p>
          </div>
          <button
            id="toggle-timer"
            type="button"
            role="switch"
            aria-checked={timer.enabled}
            onClick={onToggleTimer}
            className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
              timer.enabled ? 'bg-[#0284c7]' : 'bg-[#cbd8e4]'
            }`}
          >
            <span
              id="toggle-timer-knob"
              className={`block w-5 h-5 rounded-full bg-white shadow transform transition-transform ${
                timer.enabled ? 'translate-x-5' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>

        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-[#587087]">Base interval</span>
            <span
              id="settings-effective-interval"
              className="text-xs font-semibold text-[#0284c7] tabular-nums"
            >
              Effective: {effIntMin}m
            </span>
          </div>
          <div className="flex flex-wrap gap-2" id="interval-presets">
            {INTERVAL_OPTIONS.map((mins) => {
              const active = Number(timer.baseIntervalMin) === mins;
              return (
                <button
                  key={mins}
                  type="button"
                  onClick={() => onSelectInterval(mins)}
                  className={`pressable px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer tabular-nums ${
                    active
                      ? 'bg-[#0284c7] border-[#0284c7] text-white'
                      : 'bg-[#f8fbfd] border-[#dfeaf3] text-[#36516b] hover:border-[#7dd3fc]'
                  }`}
                >
                  {mins}m
                </button>
              );
            })}
          </div>
        </div>

        <div className="border-t border-[#ebf2f8] pt-3.5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-semibold text-[#0f1f30]">Weather Awareness</div>
              <div className="text-xs text-[#587087] mt-0.5">
                Adjust goal & pace from temperature and humidity
              </div>
            </div>
            <button
              id="toggle-weather"
              type="button"
              role="switch"
              aria-checked={weather.autoAdjust}
              onClick={onToggleWeather}
              className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
                weather.autoAdjust ? 'bg-[#0284c7]' : 'bg-[#cbd8e4]'
              }`}
            >
              <span
                id="toggle-weather-knob"
                className={`block w-5 h-5 rounded-full bg-white shadow transform transition-transform ${
                  weather.autoAdjust ? 'translate-x-5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 text-xs bg-[#f0f7fc] border border-[#dfeaf3] rounded-xl px-3 py-2">
            <span id="settings-weather-summary" className="text-[#36516b] truncate">
              {weather.locationName || 'Kampala'} · {formatTemp(weather.tempC, unit)} ·{' '}
              {Math.round(weather.humidity ?? 55)}% humidity
            </span>
            <span id="settings-weather-source" className="font-semibold text-[#0369a1] shrink-0">
              {SRC_MAP[weather.source] || 'Preset'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              id="use-gps-weather-btn"
              type="button"
              onClick={onUseGpsWeather}
              className="pressable flex-1 py-2 px-3 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-semibold cursor-pointer"
            >
              Use live location
            </button>
            <button
              id="refresh-default-weather-btn"
              type="button"
              onClick={onRefreshDefaultWeather}
              className="pressable py-2 px-3 rounded-xl border border-[#dfeaf3] text-xs font-semibold text-[#36516b] hover:bg-[#f0f7fc] cursor-pointer"
            >
              Kampala
            </button>
          </div>

          <div>
            <div className="text-xs text-[#587087] mb-1.5">
              Manual weather presets (offline fallback)
            </div>
            <div className="grid grid-cols-4 gap-1.5" id="weather-presets">
              {WEATHER_PRESETS.map((p) => {
                const active = weather.source === 'preset' && Math.round(weather.tempC) === p.tempC;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSelectWeatherPreset(p)}
                    className={`pressable py-2 px-1 rounded-xl border text-center cursor-pointer ${
                      active
                        ? 'bg-[#e0f2fe] border-[#0284c7] text-[#0369a1]'
                        : 'bg-[#f8fbfd] border-[#dfeaf3] text-[#36516b] hover:border-[#7dd3fc]'
                    }`}
                  >
                    <div className="text-xs font-semibold">{p.label}</div>
                    <div className="text-xs opacity-80 tabular-nums">
                      {formatTemp(p.tempC, unit)}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Preferences Card */}
      <div className="card divide-y divide-[#ebf2f8]">
        <div className="p-4 flex items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-[#0f1f30]">Appearance</div>
            <div className="text-xs text-[#587087] mt-0.5">
              Match your device or pick light/dark
            </div>
          </div>
          <div
            className="flex bg-[#e8f2f9] p-1 rounded-full shrink-0"
            role="group"
            aria-label="Theme preference"
          >
            {THEME_OPTIONS.map((opt) => {
              const isActive = theme === opt.mode;
              return (
                <button
                  key={opt.mode}
                  type="button"
                  onClick={(e) => onSelectTheme(opt.mode, e)}
                  className={`theme-btn pressable px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer ${
                    isActive ? activeUnitClass : idleUnitClass
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-4 flex items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-[#0f1f30]">Display Units</div>
            <div className="text-xs text-[#587087] mt-0.5">
              Switch between metric (ml/L) and imperial (oz)
            </div>
          </div>
          <div className="flex bg-[#e8f2f9] p-1 rounded-full shrink-0">
            <button
              id="settings-unit-ml"
              type="button"
              onClick={() => onSelectUnit('ml')}
              className={`pressable px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer ${
                unit === 'ml' ? activeUnitClass : idleUnitClass
              }`}
            >
              ml
            </button>
            <button
              id="settings-unit-oz"
              type="button"
              onClick={() => onSelectUnit('oz')}
              className={`pressable px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer ${
                unit === 'oz' ? activeUnitClass : idleUnitClass
              }`}
            >
              oz
            </button>
          </div>
        </div>

        <div className="p-4 flex items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-[#0f1f30]">Hydration Factors</div>
            <div className="text-xs text-[#587087] mt-0.5">
              Weight drinks by water content (e.g., coffee 80%)
            </div>
          </div>
          <button
            id="toggle-factors"
            type="button"
            role="switch"
            aria-checked={useHydrationFactor}
            onClick={onToggleHydrationFactors}
            className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
              useHydrationFactor ? 'bg-[#0284c7]' : 'bg-[#cbd8e4]'
            }`}
          >
            <span
              id="toggle-factors-knob"
              className={`block w-5 h-5 rounded-full bg-white shadow transform transition-transform ${
                useHydrationFactor ? 'translate-x-5' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Hydration Reference */}
      <div className="card p-4">
        <h3 className="text-sm font-semibold text-[#0f1f30] mb-3">Beverage Hydration Factors</h3>
        <div id="factors-table" className="space-y-2.5">
          {DRINK_TYPES.map((dt) => (
            <div key={dt.id} className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2.5">
                <span
                  className="w-7 h-7 rounded-lg flex items-center justify-center"
                  style={{ background: dt.bg, color: dt.color }}
                >
                  <DrinkIcon id={dt.id} />
                </span>
                <span className="font-medium text-[#0f1f30]">{dt.name}</span>
              </div>
              <span className="font-semibold tabular-nums px-2 py-0.5 rounded-full bg-[#f0f7fc] text-[#0369a1]">
                {Math.round(dt.factor * 100)}%
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Account & Data Card */}
      <div className="card p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-full bg-[#e0f2fe] text-[#0284c7] flex items-center justify-center text-sm font-bold shrink-0">
              {(userName || userEmail || 'A').charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-[#0f1f30] truncate">
                {userName || 'AquaFlow Account'}
              </div>
              <div className="text-xs text-[#587087] truncate">{userEmail}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="pressable px-3 py-1.5 rounded-full border border-[#dfeaf3] text-xs font-semibold text-[#36516b] hover:bg-[#f0f7fc] cursor-pointer shrink-0"
          >
            Sign out
          </button>
        </div>

        <div className="border-t border-[#ebf2f8] pt-3 space-y-2.5">
          <h3 className="text-sm font-semibold text-[#0f1f30]">Manage Data</h3>
          <p className="text-xs text-[#587087]">
            Your drinks and preferences are saved securely to your account.
          </p>
          <button
            id="clear-day-btn"
            type="button"
            onClick={onClearDay}
            className="pressable w-full py-2.5 px-3 rounded-xl border border-[#fecaca] text-xs font-semibold text-[#dc2626] hover:bg-[#fef2f2] cursor-pointer"
          >
            Clear current day
          </button>
        </div>
      </div>
    </section>
  );
}
