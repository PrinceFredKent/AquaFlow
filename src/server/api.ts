import type { Express, NextFunction, Request, Response } from 'express';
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
  type AquaFlowDb,
  type DrinkLogRow,
  type PreferencesPatch,
  type PreferencesRow,
} from '../db/queries.ts';

export interface VerifiedUser {
  uid: string;
  email: string;
  name?: string | null;
}

export interface ApiDependencies {
  verifyToken: (token: string) => Promise<VerifiedUser>;
  withDb: <T>(fn: (db: AquaFlowDb) => Promise<T>) => Promise<T>;
}

interface VerifiedRequest extends Request {
  verifiedUser?: VerifiedUser;
}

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

function generateId(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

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

export function registerApiRoutes(app: Express, deps: ApiDependencies) {
  const requireVerifiedUser = async (
    req: VerifiedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Unauthorized: Missing token' });
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({ error: 'Unauthorized: Empty token' });
      return;
    }

    try {
      req.verifiedUser = await deps.verifyToken(token);
      next();
    } catch (error) {
      console.error('Error verifying Firebase ID token:', error);
      res.status(401).json({ error: 'Unauthorized: Invalid token' });
    }
  };

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/bootstrap', requireVerifiedUser, async (req: VerifiedRequest, res) => {
    try {
      const dateParam = typeof req.query.date === 'string' ? req.query.date : '';
      if (!DATE_KEY_RE.test(dateParam)) {
        res.status(400).json({ error: 'Invalid date parameter' });
        return;
      }
      const identity = req.verifiedUser!;
      const payload = await deps.withDb(async (database) => {
        const user = await getOrCreateUser(database, identity.uid, identity.email, identity.name);
        const [prefs, logs] = await Promise.all([
          getOrCreatePreferences(database, user.id),
          getLogsForUserDate(database, user.id, dateParam),
        ]);
        return {
          preferences: serializePreferences(prefs),
          dateKey: dateParam,
          logs: logs.map(serializeLog),
        };
      });
      res.json(payload);
    } catch (error) {
      sendServerError(res, error, 'Failed to load hydration data.');
    }
  });

  app.get('/api/logs', requireVerifiedUser, async (req: VerifiedRequest, res) => {
    try {
      const dateParam = typeof req.query.date === 'string' ? req.query.date : '';
      if (!DATE_KEY_RE.test(dateParam)) {
        res.status(400).json({ error: 'Invalid date parameter' });
        return;
      }
      const identity = req.verifiedUser!;
      const logs = await deps.withDb(async (database) => {
        const user = await getOrCreateUser(database, identity.uid, identity.email, identity.name);
        return getLogsForUserDate(database, user.id, dateParam);
      });
      res.json({ dateKey: dateParam, logs: logs.map(serializeLog) });
    } catch (error) {
      sendServerError(res, error, 'Failed to load drinks.');
    }
  });

  app.post('/api/logs', requireVerifiedUser, async (req: VerifiedRequest, res) => {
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

      const prefsPatch = parsePreferencesPatch({
        selectedDrinkType: type,
        timer: b.timer,
      });
      const identity = req.verifiedUser!;
      const created = await deps.withDb(async (database) => {
        const user = await getOrCreateUser(database, identity.uid, identity.email, identity.name);
        const log = await createDrinkLog(database, user.id, {
          id: providedId || generateId(),
          dateKey,
          type,
          amountMl,
          time,
          note,
        });
        if (Object.keys(prefsPatch).length > 0) {
          await updatePreferences(database, user.id, prefsPatch);
        }
        return log;
      });

      res.status(201).json({ log: serializeLog(created) });
    } catch (error) {
      sendServerError(res, error, 'Failed to save drink.');
    }
  });

  app.post('/api/logs/restore', requireVerifiedUser, async (req: VerifiedRequest, res) => {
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

      const identity = req.verifiedUser!;
      const restored = await deps.withDb(async (database) => {
        const user = await getOrCreateUser(database, identity.uid, identity.email, identity.name);
        return restoreDrinkLogs(database, user.id, validEntries);
      });
      res.json({ logs: restored.map(serializeLog) });
    } catch (error) {
      sendServerError(res, error, 'Failed to restore drinks.');
    }
  });

  app.put('/api/logs/:id', requireVerifiedUser, async (req: VerifiedRequest, res) => {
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

      const identity = req.verifiedUser!;
      const updated = await deps.withDb(async (database) => {
        const user = await getOrCreateUser(database, identity.uid, identity.email, identity.name);
        return updateDrinkLog(database, user.id, id, { type, amountMl, time, note });
      });
      if (!updated) {
        res.status(404).json({ error: 'Drink entry not found.' });
        return;
      }
      res.json({ log: serializeLog(updated) });
    } catch (error) {
      sendServerError(res, error, 'Failed to update drink.');
    }
  });

  app.delete('/api/logs/:id', requireVerifiedUser, async (req: VerifiedRequest, res) => {
    try {
      const id = String(req.params.id || '');
      if (!ID_RE.test(id)) {
        res.status(400).json({ error: 'Invalid entry ID.' });
        return;
      }
      const timerPatch =
        req.body && typeof req.body === 'object' && 'timer' in req.body
          ? parsePreferencesPatch({ timer: (req.body as Record<string, unknown>).timer })
          : {};
      const identity = req.verifiedUser!;
      const deleted = await deps.withDb(async (database) => {
        const user = await getOrCreateUser(database, identity.uid, identity.email, identity.name);
        const row = await deleteDrinkLog(database, user.id, id);
        if (row && Object.keys(timerPatch).length > 0) {
          await updatePreferences(database, user.id, timerPatch);
        }
        return row;
      });
      if (!deleted) {
        res.status(404).json({ error: 'Drink entry not found.' });
        return;
      }
      res.json({ deleted: serializeLog(deleted) });
    } catch (error) {
      sendServerError(res, error, 'Failed to delete drink.');
    }
  });

  app.delete('/api/logs', requireVerifiedUser, async (req: VerifiedRequest, res) => {
    try {
      const dateParam = typeof req.query.date === 'string' ? req.query.date : '';
      if (!DATE_KEY_RE.test(dateParam)) {
        res.status(400).json({ error: 'Invalid date parameter' });
        return;
      }
      const identity = req.verifiedUser!;
      const removed = await deps.withDb(async (database) => {
        const user = await getOrCreateUser(database, identity.uid, identity.email, identity.name);
        return clearDrinkLogsForDate(database, user.id, dateParam);
      });
      res.json({ deleted: removed.map(serializeLog) });
    } catch (error) {
      sendServerError(res, error, 'Failed to clear day.');
    }
  });

  app.patch('/api/preferences', requireVerifiedUser, async (req: VerifiedRequest, res) => {
    try {
      const patch = parsePreferencesPatch(req.body);
      if (Object.keys(patch).length === 0) {
        res.status(400).json({ error: 'No valid preference fields provided.' });
        return;
      }
      const identity = req.verifiedUser!;
      const updated = await deps.withDb(async (database) => {
        const user = await getOrCreateUser(database, identity.uid, identity.email, identity.name);
        return updatePreferences(database, user.id, patch);
      });
      res.json({ preferences: serializePreferences(updated) });
    } catch (error) {
      sendServerError(res, error, 'Failed to update preferences.');
    }
  });
}
