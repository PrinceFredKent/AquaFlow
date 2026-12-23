import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type Response } from 'express';
import {
  clearDrinkLogsForDate,
  createDrinkLog,
  deleteDrinkLog,
  getLogsForUserDate,
  getOrCreatePreferences,
  getOrCreateUser,
  restoreDrinkLogs,
  updateDrinkLog,
  updatePreferences,
  type DrinkLogRow,
  type PreferencesPatch,
  type PreferencesRow,
} from './src/db/queries.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const VALID_UNITS = new Set(['ml', 'oz']);
const VALID_THEMES = new Set(['system', 'light', 'dark']);
const VALID_DRINK_TYPES = new Set([
  'water',
  'sparkling',
  'tea',
  'electrolyte',
  'juice',
  'coffee',
]);
const VALID_WEATHER_SOURCES = new Set(['preset', 'live-default', 'live-gps']);
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;
const ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;

function serializePreferences(row: PreferencesRow) {
  return {
    unit: VALID_UNITS.has(row.unit) ? row.unit : 'ml',
    goalMl: row.goalMl,
    useHydrationFactor: row.useHydrationFactor,
    selectedDrinkType: VALID_DRINK_TYPES.has(row.selectedDrinkType)
      ? row.selectedDrinkType
      : 'water',
    theme: VALID_THEMES.has(row.theme) ? row.theme : 'system',
    weather: {
      autoAdjust: row.weatherAutoAdjust,
      source: VALID_WEATHER_SOURCES.has(row.weatherSource) ? row.weatherSource : 'preset',
      locationName: row.weatherLocationName,
      lat: row.weatherLat,
      lon: row.weatherLon,
      tempC: row.weatherTempC,
      humidity: row.weatherHumidity,
      condition: row.weatherCondition,
      code: row.weatherCode,
      updatedAt: row.updatedAt ? new Date(row.updatedAt).getTime() : Date.now(),
    },
    timer: {
      enabled: row.timerEnabled,
      baseIntervalMin: row.timerBaseIntervalMin,
      intervalMs: row.timerIntervalMs,
      lastDrinkAt: row.timerLastDrinkAt ?? null,
      nextDrinkAt: row.timerNextDrinkAt ?? null,
      paused: row.timerPaused,
      pausedRemainingMs: row.timerPausedRemainingMs ?? null,
      notifiedForTarget: null,
    },
  };
}

function serializeLog(row: DrinkLogRow) {
  return {
    id: row.id,
    dateKey: row.dateKey,
    type: row.type,
    amountMl: row.amountMl,
    time: row.time,
    note: row.note,
  };
}

function parsePreferencesPatch(body: unknown): PreferencesPatch {
  if (!body || typeof body !== 'object') return {};
  const b = body as Record<string, unknown>;
  const patch: PreferencesPatch = {};

  if (typeof b.unit === 'string' && VALID_UNITS.has(b.unit)) {
    patch.unit = b.unit;
  }
  if (typeof b.goalMl === 'number' && Number.isFinite(b.goalMl)) {
    patch.goalMl = Math.min(5000, Math.max(1000, Math.round(b.goalMl)));
  }
  if (typeof b.useHydrationFactor === 'boolean') {
    patch.useHydrationFactor = b.useHydrationFactor;
  }
  if (typeof b.selectedDrinkType === 'string' && VALID_DRINK_TYPES.has(b.selectedDrinkType)) {
    patch.selectedDrinkType = b.selectedDrinkType;
  }
  if (typeof b.theme === 'string' && VALID_THEMES.has(b.theme)) {
    patch.theme = b.theme;
  }

  if (b.weather && typeof b.weather === 'object') {
    const w = b.weather as Record<string, unknown>;
    if (typeof w.autoAdjust === 'boolean') patch.weatherAutoAdjust = w.autoAdjust;
    if (typeof w.source === 'string' && VALID_WEATHER_SOURCES.has(w.source)) {
      patch.weatherSource = w.source;
    }
    if (typeof w.locationName === 'string') {
      patch.weatherLocationName = w.locationName.trim().slice(0, 80) || 'Kampala';
    }
    if (typeof w.lat === 'number' && Number.isFinite(w.lat)) {
      patch.weatherLat = Math.max(-90, Math.min(90, w.lat));
    }
    if (typeof w.lon === 'number' && Number.isFinite(w.lon)) {
      patch.weatherLon = Math.max(-180, Math.min(180, w.lon));
    }
    if (typeof w.tempC === 'number' && Number.isFinite(w.tempC)) {
      patch.weatherTempC = Math.max(-60, Math.min(65, w.tempC));
    }
    if (typeof w.humidity === 'number' && Number.isFinite(w.humidity)) {
      patch.weatherHumidity = Math.max(0, Math.min(100, Math.round(w.humidity)));
    }
    if (typeof w.condition === 'string') {
      patch.weatherCondition = w.condition.trim().slice(0, 60) || 'Fair';
    }
    if (typeof w.code === 'number' && Number.isFinite(w.code)) {
      patch.weatherCode = Math.max(0, Math.min(99, Math.round(w.code)));
    }
  }

  if (b.timer && typeof b.timer === 'object') {
    const t = b.timer as Record<string, unknown>;
    if (typeof t.enabled === 'boolean') patch.timerEnabled = t.enabled;
    if (typeof t.baseIntervalMin === 'number' && Number.isFinite(t.baseIntervalMin)) {
      patch.timerBaseIntervalMin = Math.max(15, Math.min(180, Math.round(t.baseIntervalMin)));
    }
    if (typeof t.intervalMs === 'number' && Number.isFinite(t.intervalMs)) {
      patch.timerIntervalMs = Math.max(60000, Math.min(21600000, Math.round(t.intervalMs)));
    }
    if (t.lastDrinkAt === null) {
      patch.timerLastDrinkAt = null;
    } else if (typeof t.lastDrinkAt === 'number' && Number.isFinite(t.lastDrinkAt)) {
      patch.timerLastDrinkAt = Math.round(t.lastDrinkAt);
    }
    if (t.nextDrinkAt === null) {
      patch.timerNextDrinkAt = null;
    } else if (typeof t.nextDrinkAt === 'number' && Number.isFinite(t.nextDrinkAt)) {
      patch.timerNextDrinkAt = Math.round(t.nextDrinkAt);
    }
    if (typeof t.paused === 'boolean') patch.timerPaused = t.paused;
    if (t.pausedRemainingMs === null) {
      patch.timerPausedRemainingMs = null;
    } else if (
      typeof t.pausedRemainingMs === 'number' &&
      Number.isFinite(t.pausedRemainingMs)
    ) {
      patch.timerPausedRemainingMs = Math.max(0, Math.round(t.pausedRemainingMs));
    }
  }

  return patch;
}

function sendServerError(res: Response, error: unknown, fallback: string) {
  console.error(fallback, error);
  const message = error instanceof Error ? error.message : fallback;
  res.status(500).json({ error: message });
}

async function resolveUser(req: AuthRequest) {
  const uid = req.user!.uid;
  const email = req.user!.email ?? '';
  const displayName = typeof req.user!.name === 'string' ? req.user!.name : null;
  return getOrCreateUser(uid, email, displayName);
}

const app = express();
app.use(express.json({ limit: '256kb' }));

app.get('/api/bootstrap', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dateParam = typeof req.query.date === 'string' ? req.query.date : '';
    if (!DATE_KEY_RE.test(dateParam)) {
      res.status(400).json({ error: 'Invalid date parameter' });
      return;
    }
    const user = await resolveUser(req);
    const [prefs, logs] = await Promise.all([
      getOrCreatePreferences(user.id),
      getLogsForUserDate(user.id, dateParam),
    ]);
    res.json({
      preferences: serializePreferences(prefs),
      dateKey: dateParam,
      logs: logs.map(serializeLog),
    });
  } catch (error) {
    sendServerError(res, error, 'Failed to load hydration data.');
  }
});

app.get('/api/logs', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dateParam = typeof req.query.date === 'string' ? req.query.date : '';
    if (!DATE_KEY_RE.test(dateParam)) {
      res.status(400).json({ error: 'Invalid date parameter' });
      return;
    }
    const user = await resolveUser(req);
    const logs = await getLogsForUserDate(user.id, dateParam);
    res.json({ dateKey: dateParam, logs: logs.map(serializeLog) });
  } catch (error) {
    sendServerError(res, error, 'Failed to load drinks.');
  }
});

app.post('/api/logs', requireAuth, async (req: AuthRequest, res) => {
  try {
    const b = (req.body || {}) as Record<string, unknown>;
    const dateKey = typeof b.dateKey === 'string' ? b.dateKey : '';
    const type = typeof b.type === 'string' ? b.type : '';
    const amountMl =
      typeof b.amountMl === 'number' && Number.isFinite(b.amountMl)
        ? Math.round(b.amountMl)
        : NaN;
    const time = typeof b.time === 'string' ? b.time : '';
    const note = typeof b.note === 'string' ? b.note.trim().slice(0, 60) : '';
    const providedId = typeof b.id === 'string' && ID_RE.test(b.id) ? b.id : null;

    if (!DATE_KEY_RE.test(dateKey)) {
      res.status(400).json({ error: 'Invalid date.' });
      return;
    }
    if (!VALID_DRINK_TYPES.has(type)) {
      res.status(400).json({ error: 'Invalid drink type.' });
      return;
    }
    if (!Number.isFinite(amountMl) || amountMl < 1 || amountMl > 5000) {
      res.status(400).json({ error: 'Amount must be between 1 and 5000 ml.' });
      return;
    }
    if (!TIME_RE.test(time)) {
      res.status(400).json({ error: 'Invalid time format.' });
      return;
    }

    const user = await resolveUser(req);
    const created = await createDrinkLog(user.id, {
      id: providedId || crypto.randomUUID(),
      dateKey,
      type,
      amountMl,
      time,
      note,
    });

    const prefsPatch = parsePreferencesPatch({
      selectedDrinkType: type,
      timer: b.timer,
    });
    if (Object.keys(prefsPatch).length > 0) {
      await updatePreferences(user.id, prefsPatch);
    }

    res.status(201).json({ log: serializeLog(created) });
  } catch (error) {
    sendServerError(res, error, 'Failed to save drink.');
  }
});

app.post('/api/logs/restore', requireAuth, async (req: AuthRequest, res) => {
  try {
    const b = (req.body || {}) as Record<string, unknown>;
    if (!Array.isArray(b.entries) || b.entries.length > 200) {
      res.status(400).json({ error: 'Invalid restore payload.' });
      return;
    }
    const validEntries: Array<{
      id: string;
      dateKey: string;
      type: string;
      amountMl: number;
      time: string;
      note: string;
    }> = [];
    for (const raw of b.entries) {
      if (!raw || typeof raw !== 'object') continue;
      const item = raw as Record<string, unknown>;
      const id = typeof item.id === 'string' && ID_RE.test(item.id) ? item.id : null;
      const dateKey = typeof item.dateKey === 'string' ? item.dateKey : '';
      const type = typeof item.type === 'string' ? item.type : '';
      const amountMl =
        typeof item.amountMl === 'number' && Number.isFinite(item.amountMl)
          ? Math.round(item.amountMl)
          : NaN;
      const time = typeof item.time === 'string' ? item.time : '';
      const note = typeof item.note === 'string' ? item.note.trim().slice(0, 60) : '';
      if (
        id &&
        DATE_KEY_RE.test(dateKey) &&
        VALID_DRINK_TYPES.has(type) &&
        Number.isFinite(amountMl) &&
        amountMl >= 1 &&
        amountMl <= 5000 &&
        TIME_RE.test(time)
      ) {
        validEntries.push({ id, dateKey, type, amountMl, time, note });
      }
    }

    const user = await resolveUser(req);
    const restored = await restoreDrinkLogs(user.id, validEntries);
    res.json({ logs: restored.map(serializeLog) });
  } catch (error) {
    sendServerError(res, error, 'Failed to restore drinks.');
  }
});

app.put('/api/logs/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id || '');
    if (!ID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid entry ID.' });
      return;
    }
    const b = (req.body || {}) as Record<string, unknown>;
    const type = typeof b.type === 'string' ? b.type : '';
    const amountMl =
      typeof b.amountMl === 'number' && Number.isFinite(b.amountMl)
        ? Math.round(b.amountMl)
        : NaN;
    const time = typeof b.time === 'string' ? b.time : '';
    const note = typeof b.note === 'string' ? b.note.trim().slice(0, 60) : '';

    if (!VALID_DRINK_TYPES.has(type)) {
      res.status(400).json({ error: 'Invalid drink type.' });
      return;
    }
    if (!Number.isFinite(amountMl) || amountMl < 1 || amountMl > 5000) {
      res.status(400).json({ error: 'Amount must be between 1 and 5000 ml.' });
      return;
    }
    if (!TIME_RE.test(time)) {
      res.status(400).json({ error: 'Invalid time format.' });
      return;
    }

    const user = await resolveUser(req);
    const updated = await updateDrinkLog(user.id, id, { type, amountMl, time, note });
    if (!updated) {
      res.status(404).json({ error: 'Drink entry not found.' });
      return;
    }
    res.json({ log: serializeLog(updated) });
  } catch (error) {
    sendServerError(res, error, 'Failed to update drink.');
  }
});

app.delete('/api/logs/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id || '');
    if (!ID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid entry ID.' });
      return;
    }
    const user = await resolveUser(req);
    const deleted = await deleteDrinkLog(user.id, id);
    if (!deleted) {
      res.status(404).json({ error: 'Drink entry not found.' });
      return;
    }
    if (req.body && typeof req.body === 'object' && 'timer' in req.body) {
      const patch = parsePreferencesPatch({ timer: (req.body as Record<string, unknown>).timer });
      if (Object.keys(patch).length > 0) {
        await updatePreferences(user.id, patch);
      }
    }
    res.json({ deleted: serializeLog(deleted) });
  } catch (error) {
    sendServerError(res, error, 'Failed to delete drink.');
  }
});

app.delete('/api/logs', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dateParam = typeof req.query.date === 'string' ? req.query.date : '';
    if (!DATE_KEY_RE.test(dateParam)) {
      res.status(400).json({ error: 'Invalid date parameter' });
      return;
    }
    const user = await resolveUser(req);
    const removed = await clearDrinkLogsForDate(user.id, dateParam);
    res.json({ deleted: removed.map(serializeLog) });
  } catch (error) {
    sendServerError(res, error, 'Failed to clear day.');
  }
});

app.patch('/api/preferences', requireAuth, async (req: AuthRequest, res) => {
  try {
    const patch = parsePreferencesPatch(req.body);
    if (Object.keys(patch).length === 0) {
      res.status(400).json({ error: 'No valid preference fields provided.' });
      return;
    }
    const user = await resolveUser(req);
    const updated = await updatePreferences(user.id, patch);
    res.json({ preferences: serializePreferences(updated) });
  } catch (error) {
    sendServerError(res, error, 'Failed to update preferences.');
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT || 3000);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`AquaFlow server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
