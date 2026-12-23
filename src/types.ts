export type Unit = 'ml' | 'oz';

export type ThemeMode = 'system' | 'light' | 'dark';

export type TabId = 'today' | 'history' | 'settings';

export type DrinkTypeId = 'water' | 'sparkling' | 'tea' | 'electrolyte' | 'juice' | 'coffee';

export type WeatherSource = 'preset' | 'live-default' | 'live-gps';

export interface DrinkTypeMeta {
  id: DrinkTypeId;
  name: string;
  factor: number;
  color: string;
  bg: string;
}

export interface QuickPreset {
  id: 'glass' | 'mug' | 'bottle';
  label: string;
  ml: number;
  ozLabel: string;
}

export interface WeatherPreset {
  id: string;
  label: string;
  tempC: number;
  humidity: number;
  condition: string;
  code: number;
}

export interface DrinkEntry {
  id: string;
  type: DrinkTypeId;
  amountMl: number;
  time: string;
  note: string;
}

export interface WeatherState {
  autoAdjust: boolean;
  source: WeatherSource;
  locationName: string;
  lat: number;
  lon: number;
  tempC: number;
  humidity: number;
  condition: string;
  code: number;
  updatedAt: number;
}

export interface TimerState {
  enabled: boolean;
  baseIntervalMin: number;
  intervalMs: number;
  lastDrinkAt: number | null;
  nextDrinkAt: number | null;
  paused: boolean;
  pausedRemainingMs: number | null;
  notifiedForTarget: number | null;
}

export interface AppState {
  unit: Unit;
  goalMl: number;
  useHydrationFactor: boolean;
  selectedDrinkType: DrinkTypeId;
  theme: ThemeMode;
  weather: WeatherState;
  timer: TimerState;
  logsByDate: Record<string, DrinkEntry[]>;
}

export interface WeatherAdjustment {
  goalPct: number;
  intervalDeltaMin: number;
  tier: string;
}

export interface DayStats {
  entries: DrinkEntry[];
  raw: number;
  eff: number;
  pct: number;
  clampedPct: number;
  remaining: number;
  goal: number;
}
