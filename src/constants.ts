import type { DrinkTypeMeta, QuickPreset, TabId, WeatherPreset } from './types';

export const ML_PER_OZ = 29.5735296;
export const RING_CIRCUMFERENCE = 2 * Math.PI * 94;

export const DEFAULT_LOCATION = { name: 'Kampala', lat: 0.3476, lon: 32.5825 };

export const TAB_ORDER: TabId[] = ['today', 'history', 'settings'];

export const GOAL_PRESETS = [2000, 2500, 3000, 3500];

export const INTERVAL_OPTIONS = [30, 45, 60, 90, 120];

export const DRINK_TYPES: DrinkTypeMeta[] = [
  {
    id: 'water',
    name: 'Water',
    factor: 1.0,
    color: '#0284c7',
    bg: '#e0f2fe',
  },
  {
    id: 'sparkling',
    name: 'Sparkling',
    factor: 1.0,
    color: '#0ea5e9',
    bg: '#e0f7ff',
  },
  {
    id: 'tea',
    name: 'Tea',
    factor: 0.95,
    color: '#0d9488',
    bg: '#ccfbf1',
  },
  {
    id: 'electrolyte',
    name: 'Electrolyte',
    factor: 1.1,
    color: '#0369a1',
    bg: '#dbeafe',
  },
  {
    id: 'juice',
    name: 'Juice',
    factor: 0.85,
    color: '#d97706',
    bg: '#fef3c7',
  },
  {
    id: 'coffee',
    name: 'Coffee',
    factor: 0.8,
    color: '#7c4a2d',
    bg: '#f5e8df',
  },
];

export const QUICK_PRESETS: QuickPreset[] = [
  {
    id: 'glass',
    label: 'Glass',
    ml: 250,
    ozLabel: '8 oz',
  },
  {
    id: 'mug',
    label: 'Mug',
    ml: 350,
    ozLabel: '12 oz',
  },
  {
    id: 'bottle',
    label: 'Bottle',
    ml: 500,
    ozLabel: '17 oz',
  },
];

export const WEATHER_PRESETS: WeatherPreset[] = [
  { id: 'rain', label: 'Rain', tempC: 22, humidity: 82, condition: 'Light rain', code: 61 },
  { id: 'cool', label: 'Cool', tempC: 18, humidity: 58, condition: 'Cool & crisp', code: 3 },
  { id: 'warm', label: 'Warm', tempC: 28, humidity: 65, condition: 'Partly cloudy', code: 2 },
  { id: 'hot', label: 'Hot', tempC: 34, humidity: 48, condition: 'Hot & sunny', code: 0 },
];
