import { DEFAULT_LOCATION, DRINK_TYPES, ML_PER_OZ } from './constants';
import type {
  AppState,
  DayStats,
  DrinkEntry,
  DrinkTypeId,
  DrinkTypeMeta,
  ThemeMode,
  TimerState,
  Unit,
  WeatherAdjustment,
  WeatherState,
} from './types';

export function todayKey(offsetDays = 0): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

export function nowTimeStr(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function uid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

export function getDrinkMeta(id: DrinkTypeId | string): DrinkTypeMeta {
  return DRINK_TYPES.find((t) => t.id === id) || DRINK_TYPES[0];
}

export function defaultWeatherState(): WeatherState {
  return {
    autoAdjust: true,
    source: 'preset',
    locationName: DEFAULT_LOCATION.name,
    lat: DEFAULT_LOCATION.lat,
    lon: DEFAULT_LOCATION.lon,
    tempC: 22,
    humidity: 82,
    condition: 'Light rain',
    code: 61,
    updatedAt: Date.now(),
  };
}

export function defaultTimerState(): TimerState {
  return {
    enabled: true,
    baseIntervalMin: 60,
    intervalMs: 50 * 60 * 1000,
    lastDrinkAt: null,
    nextDrinkAt: null,
    paused: false,
    pausedRemainingMs: null,
    notifiedForTarget: null,
  };
}

export function createEmptyState(): AppState {
  return {
    unit: 'ml',
    goalMl: 2500,
    useHydrationFactor: true,
    selectedDrinkType: 'water',
    theme: 'system',
    weather: defaultWeatherState(),
    timer: defaultTimerState(),
    logsByDate: {},
  };
}

export function resolveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'system') {
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return 'light';
  }
  return mode;
}

export function applyThemeAttribute(mode: ThemeMode): void {
  document.documentElement.setAttribute('data-theme', resolveTheme(mode));
}

export function weatherLabelFromCode(code: number): string {
  if (code === 0) return 'Clear sky';
  if (code === 1) return 'Mostly clear';
  if (code === 2) return 'Partly cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Misty';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'Rainy';
  if (code >= 95) return 'Thunderstorm';
  return 'Fair';
}

export function getWeatherAdjustment(weather?: WeatherState): WeatherAdjustment {
  const tempC = Number(weather?.tempC ?? 24);
  const humidity = Number(weather?.humidity ?? 55);
  let goalPct = 0;
  let intervalDeltaMin = 0;
  let tier = 'Mild';

  if (tempC >= 35) {
    goalPct = 32;
    intervalDeltaMin = -25;
    tier = 'Very hot';
  } else if (tempC >= 30) {
    goalPct = 22;
    intervalDeltaMin = -20;
    tier = 'Hot';
  } else if (tempC >= 25) {
    goalPct = 12;
    intervalDeltaMin = -10;
    tier = 'Warm';
  } else if (tempC < 20) {
    goalPct = 0;
    intervalDeltaMin = 10;
    tier = 'Cool';
  }

  if (humidity >= 75 && tempC >= 25) {
    goalPct += 5;
    intervalDeltaMin -= 5;
  } else if (humidity < 30) {
    goalPct += 5;
  }

  return { goalPct, intervalDeltaMin, tier };
}

export function getEffectiveGoalMl(goalMl: number, weather: WeatherState): number {
  if (!weather || !weather.autoAdjust) return goalMl;
  const { goalPct } = getWeatherAdjustment(weather);
  return Math.round((goalMl * (1 + goalPct / 100)) / 50) * 50;
}

export function getEffectiveIntervalMin(timer: TimerState, weather: WeatherState): number {
  const base = Number(timer?.baseIntervalMin || 60);
  if (!weather || !weather.autoAdjust) return base;
  const { intervalDeltaMin } = getWeatherAdjustment(weather);
  return Math.min(150, Math.max(15, base + intervalDeltaMin));
}

export function mlToOz(ml: number): number {
  return ml / ML_PER_OZ;
}

export function ozToMl(oz: number): number {
  return Math.round(oz * ML_PER_OZ);
}

export function formatVolume(ml: number, unit: Unit, compact = false): string {
  if (unit === 'oz') {
    const oz = mlToOz(ml);
    const rounded = oz >= 10 ? Math.round(oz) : Math.round(oz * 10) / 10;
    return `${rounded} oz`;
  }
  if (compact && ml >= 1000) {
    const l = Math.round((ml / 1000) * 100) / 100;
    return `${l} L`;
  }
  return `${Math.round(ml).toLocaleString()} ml`;
}

export function formatGoal(ml: number, unit: Unit): string {
  if (unit === 'oz') {
    return `${Math.round(mlToOz(ml))} oz`;
  }
  const liters = ml / 1000;
  return `${liters % 1 === 0 ? liters.toFixed(1) : liters.toFixed(2).replace(/0$/, '')} L`;
}

export function formatTemp(tempC: number, unit: Unit): string {
  if (unit === 'oz') {
    return `${Math.round((tempC * 9) / 5 + 32)}°F`;
  }
  return `${Math.round(tempC)}°C`;
}

export function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatClockTime(epochMs: number | null | undefined): string {
  if (!epochMs) return '—';
  const d = new Date(epochMs);
  let h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${m} ${ampm}`;
}

export function formatRelativeTime(epochMs: number | null | undefined, nowMs: number): string {
  if (!epochMs) return '—';
  const diffSec = Math.max(0, Math.floor((nowMs - epochMs) / 1000));
  if (diffSec < 60) return 'just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  const remM = mins % 60;
  return remM > 0 ? `${hrs}h ${remM}m ago` : `${hrs}h ago`;
}

export function formatTime12h(hhmm: string): string {
  if (!hhmm || !hhmm.includes(':')) return hhmm || '';
  const [hStr, mStr] = hhmm.split(':');
  let h = parseInt(hStr, 10);
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${mStr} ${ampm}`;
}

export function getEffectiveEntryMl(entry: DrinkEntry, useHydrationFactor: boolean): number {
  if (!useHydrationFactor) return entry.amountMl;
  const meta = getDrinkMeta(entry.type);
  return Math.round(entry.amountMl * meta.factor);
}

export function computeDayStats(
  entries: DrinkEntry[],
  goalMl: number,
  weather: WeatherState,
  useHydrationFactor: boolean
): DayStats {
  let raw = 0;
  let eff = 0;
  for (const e of entries) {
    raw += e.amountMl;
    eff += getEffectiveEntryMl(e, useHydrationFactor);
  }
  const goal = getEffectiveGoalMl(goalMl, weather);
  const pct = goal > 0 ? Math.round((eff / goal) * 100) : 0;
  const clampedPct = Math.min(100, Math.max(0, pct));
  const remaining = Math.max(0, goal - eff);
  return { entries, raw, eff, pct, clampedPct, remaining, goal };
}
