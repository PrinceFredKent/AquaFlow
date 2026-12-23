import { onAuthStateChanged, type User } from 'firebase/auth';
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import { EntryModal } from './components/EntryModal';
import { HistoryView } from './components/HistoryView';
import { SettingsView } from './components/SettingsView';
import { TodayView } from './components/TodayView';
import { DEFAULT_LOCATION, TAB_ORDER } from './constants';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase';
import type {
  AppState,
  DrinkEntry,
  DrinkTypeId,
  TabId,
  ThemeMode,
  TimerState,
  Unit,
  WeatherPreset,
  WeatherSource,
  WeatherState,
} from './types';
import {
  applyThemeAttribute,
  computeDayStats,
  createEmptyState,
  formatGoal,
  formatTemp,
  formatVolume,
  getDrinkMeta,
  getEffectiveIntervalMin,
  nowTimeStr,
  resolveTheme,
  todayKey,
  uid,
  weatherLabelFromCode,
} from './utils';

interface ToastState {
  visible: boolean;
  message: string;
  hasUndo: boolean;
}

type ViewTransitionDoc = Document & {
  startViewTransition?: (cb: () => void) => { ready: Promise<void> };
};

interface PreferencesPatchPayload {
  unit?: Unit;
  goalMl?: number;
  useHydrationFactor?: boolean;
  selectedDrinkType?: DrinkTypeId;
  theme?: ThemeMode;
  weather?: Partial<WeatherState>;
  timer?: Partial<Omit<TimerState, 'notifiedForTarget'>>;
}

interface BootstrapResponse {
  preferences: Omit<AppState, 'logsByDate'>;
  dateKey: string;
  logs: Array<DrinkEntry & { dateKey: string }>;
}

function stripLogDateKey(item: DrinkEntry & { dateKey?: string }): DrinkEntry {
  return {
    id: item.id,
    type: item.type,
    amountMl: item.amountMl,
    time: item.time,
    note: item.note || '',
  };
}

export default function App() {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [signingIn, setSigningIn] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [state, setState] = useState<AppState>(() => createEmptyState());
  const [dataLoading, setDataLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadedDates, setLoadedDates] = useState<Record<string, boolean>>({});

  const [currentTab, setCurrentTab] = useState<TabId>('today');
  const [tabDirection, setTabDirection] = useState<number>(0);
  const [tabAnimKey, setTabAnimKey] = useState<number>(0);
  const [activeDateOffset, setActiveDateOffset] = useState<number>(0);
  const [historyFilter, setHistoryFilter] = useState<'all' | DrinkTypeId>('all');
  const [weatherLoading, setWeatherLoading] = useState<boolean>(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [goalPulseNonce, setGoalPulseNonce] = useState<number>(0);

  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [editingEntry, setEditingEntry] = useState<DrinkEntry | null>(null);

  const [toast, setToast] = useState<ToastState>({ visible: false, message: '', hasUndo: false });
  const toastTimerRef = useRef<number | null>(null);
  const pendingUndoRef = useRef<(() => void) | null>(null);
  const weatherLoadingRef = useRef<boolean>(false);
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const stateRef = useRef<AppState>(state);
  const authUserRef = useRef<User | null>(authUser);
  const loadedDatesRef = useRef<Record<string, boolean>>(loadedDates);
  const weatherFetchedForUserRef = useRef<string | null>(null);

  stateRef.current = state;
  authUserRef.current = authUser;
  loadedDatesRef.current = loadedDates;

  // Apply theme attribute & listen to OS preference changes
  useEffect(() => {
    applyThemeAttribute(state.theme);
    const mq =
      typeof window !== 'undefined' && window.matchMedia
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;
    if (!mq || typeof mq.addEventListener !== 'function') return;
    const handleChange = () => {
      if ((stateRef.current.theme || 'system') === 'system') {
        applyThemeAttribute('system');
      }
    };
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, [state.theme]);

  // Listen to Firebase auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
      if (!user) {
        setState(createEmptyState());
        setLoadedDates({});
        setActiveDateOffset(0);
        setHistoryFilter('all');
        setLoadError(null);
        weatherFetchedForUserRef.current = null;
      }
    });
    return () => unsub();
  }, []);

  const showToast = useCallback((message: string, undoCallback?: () => void) => {
    pendingUndoRef.current = undoCallback ?? null;
    setToast({ visible: true, message, hasUndo: Boolean(undoCallback) });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast((prev) => ({ ...prev, visible: false }));
      pendingUndoRef.current = null;
    }, 3800);
  }, []);

  const handleToastUndo = useCallback(() => {
    if (typeof pendingUndoRef.current === 'function') {
      const fn = pendingUndoRef.current;
      pendingUndoRef.current = null;
      fn();
    }
    setToast((prev) => ({ ...prev, visible: false }));
  }, []);

  const persistPreferences = useCallback(
    async (patch: PreferencesPatchPayload, showErrorToast = true) => {
      if (!authUserRef.current) return;
      try {
        const res = await authFetch('/api/preferences', {
          method: 'PATCH',
          body: JSON.stringify(patch),
        });
        if (!res.ok) {
          throw new Error('Failed to save settings.');
        }
      } catch (err) {
        console.error('Preference save failed:', err);
        if (showErrorToast) {
          showToast('Could not save your changes. Please try again.');
        }
      }
    },
    [showToast]
  );

  // Weather fetcher (saves live weather to user preferences when signed in)
  const fetchWeatherAt = useCallback(
    async (lat: number, lon: number, label: string, sourceTag: WeatherSource, silent = false) => {
      if (weatherLoadingRef.current) return;
      weatherLoadingRef.current = true;
      setWeatherLoading(true);
      try {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&current=temperature_2m,relative_humidity_2m,weather_code&timezone=auto`;
        const res = await fetch(url);
        if (!res.ok) throw new Error('Weather API error');
        const data = await res.json();
        const cur = data && data.current;
        if (!cur || typeof cur.temperature_2m !== 'number') {
          throw new Error('Malformed weather payload');
        }
        const code = typeof cur.weather_code === 'number' ? cur.weather_code : 2;
        const tempC = Math.round(cur.temperature_2m * 10) / 10;
        const humidity = Math.round(cur.relative_humidity_2m ?? 55);
        const condition = weatherLabelFromCode(code);
        const updatedWeather: WeatherState = {
          ...stateRef.current.weather,
          source: sourceTag,
          locationName: label,
          lat,
          lon,
          tempC,
          humidity,
          condition,
          code,
          updatedAt: Date.now(),
        };
        setState((prev) => ({
          ...prev,
          weather: updatedWeather,
        }));
        void persistPreferences(
          {
            weather: {
              source: sourceTag,
              locationName: label,
              lat,
              lon,
              tempC,
              humidity,
              condition,
              code,
            },
          },
          !silent
        );
        if (!silent) {
          showToast(
            `Live weather updated · ${formatTemp(tempC, stateRef.current.unit)} in ${label}`
          );
        }
      } catch {
        if (!silent) {
          showToast('Live weather unavailable — using saved/preset weather');
        }
      } finally {
        weatherLoadingRef.current = false;
        setWeatherLoading(false);
      }
    },
    [persistPreferences, showToast]
  );

  // Load user preferences & today's logs on sign-in
  const loadBootstrap = useCallback(async () => {
    const user = authUserRef.current;
    if (!user) return;
    const key = todayKey(0);
    setDataLoading(true);
    setLoadError(null);
    try {
      const res = await authFetch(`/api/bootstrap?date=${encodeURIComponent(key)}`);
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || 'Could not load your hydration log.');
      }
      const data = (await res.json()) as BootstrapResponse;
      setState({
        ...data.preferences,
        logsByDate: {
          [data.dateKey]: data.logs.map(stripLogDateKey),
        },
      });
      setLoadedDates({ [data.dateKey]: true });
      if (weatherFetchedForUserRef.current !== user.uid) {
        weatherFetchedForUserRef.current = user.uid;
        const w = data.preferences.weather;
        void fetchWeatherAt(
          w.lat ?? DEFAULT_LOCATION.lat,
          w.lon ?? DEFAULT_LOCATION.lon,
          w.locationName || DEFAULT_LOCATION.name,
          w.source === 'live-gps' ? 'live-gps' : 'live-default',
          true
        );
      }
    } catch (err) {
      console.error('Failed to bootstrap AquaFlow data:', err);
      setLoadError(err instanceof Error ? err.message : 'Could not load your hydration log.');
    } finally {
      setDataLoading(false);
    }
  }, [fetchWeatherAt]);

  useEffect(() => {
    if (!authReady || !authUser) return;
    void loadBootstrap();
  }, [authReady, authUser, loadBootstrap]);

  // Fetch logs for navigated date if not yet loaded
  const activeKey = todayKey(activeDateOffset);

  useEffect(() => {
    if (!authReady || !authUser || dataLoading) return;
    if (loadedDatesRef.current[activeKey]) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await authFetch(`/api/logs?date=${encodeURIComponent(activeKey)}`);
        if (!res.ok) {
          throw new Error('Could not load drinks for this day.');
        }
        const data = (await res.json()) as {
          dateKey: string;
          logs: Array<DrinkEntry & { dateKey: string }>;
        };
        if (cancelled) return;
        setState((prev) => ({
          ...prev,
          logsByDate: {
            ...prev.logsByDate,
            [data.dateKey]: data.logs.map(stripLogDateKey),
          },
        }));
        setLoadedDates((prev) => ({ ...prev, [data.dateKey]: true }));
      } catch (err) {
        console.error('Failed to fetch date logs:', err);
        if (!cancelled) {
          showToast('Could not load drinks for this day.');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authReady, authUser, dataLoading, activeKey, showToast]);

  // Timer tick (1s) + visibilitychange sync
  useEffect(() => {
    if (!authUser) return;
    const tick = () => {
      const now = Date.now();
      setNowMs(now);
      const t = stateRef.current.timer;
      if (t.enabled && !t.paused && t.nextDrinkAt) {
        const remainingMs = t.nextDrinkAt - now;
        if (remainingMs <= 0 && t.notifiedForTarget !== t.nextDrinkAt) {
          setState((prev) => ({
            ...prev,
            timer: { ...prev.timer, notifiedForTarget: prev.timer.nextDrinkAt },
          }));
          showToast('Time to hydrate! Log a drink to reset the timer.');
        }
      }
    };
    const intervalId = window.setInterval(tick, 1000);
    const onVisibility = () => {
      if (!document.hidden) tick();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [authUser, showToast]);

  const activeEntries = state.logsByDate[activeKey] || [];
  const dayStats = useMemo(
    () => computeDayStats(activeEntries, state.goalMl, state.weather, state.useHydrationFactor),
    [activeEntries, state.goalMl, state.weather, state.useHydrationFactor]
  );

  const dateHeading = useMemo(() => {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + activeDateOffset);
    const title =
      activeDateOffset === 0
        ? 'Today'
        : activeDateOffset === -1
          ? 'Yesterday'
          : d.toLocaleDateString(undefined, { weekday: 'long' });
    const subtitle = d.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
    return { title, subtitle };
  }, [activeDateOffset]);

  const switchTab = useCallback(
    (targetTab: TabId) => {
      if (targetTab === currentTab) return;
      const fromIdx = TAB_ORDER.indexOf(currentTab);
      const toIdx = TAB_ORDER.indexOf(targetTab);
      setTabDirection(toIdx >= fromIdx ? 1 : -1);
      setTabAnimKey((k) => k + 1);
      setCurrentTab(targetTab);
      if (mainScrollRef.current) {
        mainScrollRef.current.scrollTop = 0;
      }
    },
    [currentTab]
  );

  const slideClass =
    tabDirection === 0 ? '' : tabDirection > 0 ? 'slide-from-right' : 'slide-from-left';

  const setUnit = useCallback(
    (unit: Unit) => {
      if (stateRef.current.unit === unit) return;
      setState((prev) => ({ ...prev, unit }));
      void persistPreferences({ unit });
    },
    [persistPreferences]
  );

  const resetDrinkTimer = useCallback(
    (lastDrinkEpoch = Date.now(), silent = false) => {
      const intervalMin = getEffectiveIntervalMin(
        stateRef.current.timer,
        stateRef.current.weather
      );
      const intervalMs = intervalMin * 60 * 1000;
      const nextTimer: TimerState = {
        ...stateRef.current.timer,
        lastDrinkAt: lastDrinkEpoch,
        intervalMs,
        nextDrinkAt: lastDrinkEpoch + intervalMs,
        paused: false,
        pausedRemainingMs: null,
        notifiedForTarget: null,
      };
      setState((prev) => ({ ...prev, timer: nextTimer }));
      setNowMs(Date.now());
      void persistPreferences({
        timer: {
          lastDrinkAt: nextTimer.lastDrinkAt,
          intervalMs: nextTimer.intervalMs,
          nextDrinkAt: nextTimer.nextDrinkAt,
          paused: nextTimer.paused,
          pausedRemainingMs: nextTimer.pausedRemainingMs,
        },
      });
      if (!silent) {
        showToast(`Countdown reset · next drink in ${intervalMin}m`);
      }
    },
    [persistPreferences, showToast]
  );

  const snoozeDrinkTimer = useCallback(
    (extraMin = 10) => {
      const extraMs = extraMin * 60 * 1000;
      const now = Date.now();
      const prevTimer = stateRef.current.timer;
      const nextTimer: TimerState = prevTimer.paused
        ? {
            ...prevTimer,
            pausedRemainingMs: (prevTimer.pausedRemainingMs || 0) + extraMs,
          }
        : {
            ...prevTimer,
            nextDrinkAt: Math.max(now, prevTimer.nextDrinkAt || now) + extraMs,
            notifiedForTarget: null,
          };
      setState((prev) => ({ ...prev, timer: nextTimer }));
      setNowMs(now);
      void persistPreferences({
        timer: {
          nextDrinkAt: nextTimer.nextDrinkAt,
          pausedRemainingMs: nextTimer.pausedRemainingMs,
        },
      });
      showToast(`Snoozed +${extraMin}m`);
    },
    [persistPreferences, showToast]
  );

  const toggleTimerPause = useCallback(() => {
    const now = Date.now();
    const prevTimer = stateRef.current.timer;
    let nextTimer: TimerState;
    if (!prevTimer.paused) {
      nextTimer = {
        ...prevTimer,
        pausedRemainingMs: prevTimer.nextDrinkAt
          ? Math.max(0, prevTimer.nextDrinkAt - now)
          : getEffectiveIntervalMin(prevTimer, stateRef.current.weather) * 60 * 1000,
        paused: true,
      };
    } else {
      const rem =
        typeof prevTimer.pausedRemainingMs === 'number'
          ? prevTimer.pausedRemainingMs
          : getEffectiveIntervalMin(prevTimer, stateRef.current.weather) * 60 * 1000;
      nextTimer = {
        ...prevTimer,
        nextDrinkAt: now + rem,
        paused: false,
        pausedRemainingMs: null,
      };
    }
    setState((prev) => ({ ...prev, timer: nextTimer }));
    setNowMs(now);
    void persistPreferences({
      timer: {
        nextDrinkAt: nextTimer.nextDrinkAt,
        paused: nextTimer.paused,
        pausedRemainingMs: nextTimer.pausedRemainingMs,
      },
    });
  }, [persistPreferences]);

  const addDrink = useCallback(
    async (type: DrinkTypeId, amountMl: number, time = nowTimeStr(), note = '') => {
      const prev = stateRef.current;
      const dateKey = todayKey(activeDateOffset);
      const currentList = prev.logsByDate[dateKey] || [];
      const beforeStats = computeDayStats(
        currentList,
        prev.goalMl,
        prev.weather,
        prev.useHydrationFactor
      );
      const prevTimerSnapshot = { ...prev.timer };
      const entry: DrinkEntry = {
        id: uid(),
        type,
        amountMl: Math.round(amountMl),
        time,
        note: note.trim().slice(0, 60),
      };
      const nextList = [...currentList, entry];
      const afterStats = computeDayStats(
        nextList,
        prev.goalMl,
        prev.weather,
        prev.useHydrationFactor
      );
      const didResetTimer = activeDateOffset === 0 && prev.timer.enabled;
      const effIntMin = getEffectiveIntervalMin(prev.timer, prev.weather);
      const now = Date.now();
      const nextTimer: TimerState = didResetTimer
        ? {
            ...prev.timer,
            lastDrinkAt: now,
            intervalMs: effIntMin * 60 * 1000,
            nextDrinkAt: now + effIntMin * 60 * 1000,
            paused: false,
            pausedRemainingMs: null,
            notifiedForTarget: null,
          }
        : prev.timer;

      // Optimistic update
      setState((p) => ({
        ...p,
        selectedDrinkType: type,
        timer: nextTimer,
        logsByDate: {
          ...p.logsByDate,
          [dateKey]: [...(p.logsByDate[dateKey] || []), entry],
        },
      }));
      setNowMs(now);

      try {
        const res = await authFetch('/api/logs', {
          method: 'POST',
          body: JSON.stringify({
            id: entry.id,
            dateKey,
            type: entry.type,
            amountMl: entry.amountMl,
            time: entry.time,
            note: entry.note,
            ...(didResetTimer
              ? {
                  timer: {
                    lastDrinkAt: nextTimer.lastDrinkAt,
                    intervalMs: nextTimer.intervalMs,
                    nextDrinkAt: nextTimer.nextDrinkAt,
                    paused: nextTimer.paused,
                    pausedRemainingMs: nextTimer.pausedRemainingMs,
                  },
                }
              : {}),
          }),
        });
        if (!res.ok) {
          throw new Error('Could not save drink.');
        }
      } catch (err) {
        console.error('Add drink failed:', err);
        setState((p) => ({
          ...p,
          timer: prevTimerSnapshot,
          logsByDate: {
            ...p.logsByDate,
            [dateKey]: (p.logsByDate[dateKey] || []).filter((x) => x.id !== entry.id),
          },
        }));
        showToast('Could not save drink. Please try again.');
        return;
      }

      if (beforeStats.eff < beforeStats.goal && afterStats.eff >= afterStats.goal) {
        setGoalPulseNonce((n) => n + 1);
      }

      const meta = getDrinkMeta(type);
      const timerSuffix = didResetTimer ? ` · timer reset (${effIntMin}m)` : '';
      showToast(
        `Added ${formatVolume(entry.amountMl, prev.unit)} ${meta.name}${timerSuffix}`,
        () => {
          setState((p) => ({
            ...p,
            timer: didResetTimer ? prevTimerSnapshot : p.timer,
            logsByDate: {
              ...p.logsByDate,
              [dateKey]: (p.logsByDate[dateKey] || []).filter((x) => x.id !== entry.id),
            },
          }));
          void authFetch(`/api/logs/${encodeURIComponent(entry.id)}`, {
            method: 'DELETE',
            body: didResetTimer
              ? JSON.stringify({
                  timer: {
                    lastDrinkAt: prevTimerSnapshot.lastDrinkAt,
                    intervalMs: prevTimerSnapshot.intervalMs,
                    nextDrinkAt: prevTimerSnapshot.nextDrinkAt,
                    paused: prevTimerSnapshot.paused,
                    pausedRemainingMs: prevTimerSnapshot.pausedRemainingMs,
                  },
                })
              : undefined,
          }).catch(() => {
            showToast('Could not undo drink.');
          });
        }
      );
    },
    [activeDateOffset, showToast]
  );

  const deleteEntry = useCallback(
    async (id: string) => {
      const dateKey = todayKey(activeDateOffset);
      const currentList = stateRef.current.logsByDate[dateKey] || [];
      const removed = currentList.find((x) => x.id === id);
      if (!removed) return;

      setState((prev) => ({
        ...prev,
        logsByDate: {
          ...prev.logsByDate,
          [dateKey]: (prev.logsByDate[dateKey] || []).filter((x) => x.id !== id),
        },
      }));

      try {
        const res = await authFetch(`/api/logs/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        });
        if (!res.ok) {
          throw new Error('Could not remove drink.');
        }
      } catch (err) {
        console.error('Delete drink failed:', err);
        setState((prev) => ({
          ...prev,
          logsByDate: {
            ...prev.logsByDate,
            [dateKey]: [...(prev.logsByDate[dateKey] || []), removed],
          },
        }));
        showToast('Could not remove drink. Please try again.');
        return;
      }

      const meta = getDrinkMeta(removed.type);
      showToast(
        `Removed ${formatVolume(removed.amountMl, stateRef.current.unit)} ${meta.name}`,
        () => {
          setState((prev) => ({
            ...prev,
            logsByDate: {
              ...prev.logsByDate,
              [dateKey]: [...(prev.logsByDate[dateKey] || []), removed],
            },
          }));
          void authFetch('/api/logs/restore', {
            method: 'POST',
            body: JSON.stringify({ entries: [{ ...removed, dateKey }] }),
          }).catch(() => {
            showToast('Could not restore drink.');
          });
        }
      );
    },
    [activeDateOffset, showToast]
  );

  const handleOpenAddModal = useCallback(() => {
    setEditingEntry(null);
    setModalOpen(true);
  }, []);

  const handleOpenEditModal = useCallback((entry: DrinkEntry) => {
    setEditingEntry(entry);
    setModalOpen(true);
  }, []);

  const handleCloseModal = useCallback(() => {
    setModalOpen(false);
    setEditingEntry(null);
  }, []);

  const handleSaveModal = useCallback(
    async (data: { type: DrinkTypeId; amountMl: number; time: string; note: string }) => {
      if (editingEntry) {
        const targetId = editingEntry.id;
        const previousItem = editingEntry;
        const dateKey = todayKey(activeDateOffset);
        setState((prev) => ({
          ...prev,
          logsByDate: {
            ...prev.logsByDate,
            [dateKey]: (prev.logsByDate[dateKey] || []).map((item) =>
              item.id === targetId
                ? {
                    ...item,
                    type: data.type,
                    amountMl: data.amountMl,
                    time: data.time,
                    note: data.note,
                  }
                : item
            ),
          },
        }));
        setModalOpen(false);
        setEditingEntry(null);

        try {
          const res = await authFetch(`/api/logs/${encodeURIComponent(targetId)}`, {
            method: 'PUT',
            body: JSON.stringify({
              type: data.type,
              amountMl: data.amountMl,
              time: data.time,
              note: data.note,
            }),
          });
          if (!res.ok) {
            throw new Error('Could not update drink.');
          }
          showToast('Drink updated');
        } catch (err) {
          console.error('Update drink failed:', err);
          setState((prev) => ({
            ...prev,
            logsByDate: {
              ...prev.logsByDate,
              [dateKey]: (prev.logsByDate[dateKey] || []).map((item) =>
                item.id === targetId ? previousItem : item
              ),
            },
          }));
          showToast('Could not update drink. Please try again.');
        }
      } else {
        setModalOpen(false);
        setEditingEntry(null);
        void addDrink(data.type, data.amountMl, data.time, data.note);
      }
    },
    [editingEntry, activeDateOffset, addDrink, showToast]
  );

  const handleDeleteFromModal = useCallback(
    (id: string) => {
      setModalOpen(false);
      setEditingEntry(null);
      void deleteEntry(id);
    },
    [deleteEntry]
  );

  const handleSelectTheme = useCallback(
    (nextMode: ThemeMode, ev: MouseEvent<HTMLButtonElement>) => {
      const prevResolved = document.documentElement.getAttribute('data-theme');
      const nextResolved = resolveTheme(nextMode);
      const update = () => {
        flushSync(() => {
          setState((prev) => ({ ...prev, theme: nextMode }));
        });
        applyThemeAttribute(nextMode);
      };

      void persistPreferences({ theme: nextMode });

      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const doc = document as ViewTransitionDoc;
      if (!doc.startViewTransition || prefersReduced || prevResolved === nextResolved) {
        update();
        return;
      }

      const rect = ev.currentTarget.getBoundingClientRect();
      const x = ev.clientX && ev.clientX > 0 ? ev.clientX : rect.left + rect.width / 2;
      const y = ev.clientY && ev.clientY > 0 ? ev.clientY : rect.top + rect.height / 2;
      const endRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
      );

      const transition = doc.startViewTransition(() => {
        update();
      });
      transition.ready
        .then(() => {
          document.documentElement.animate(
            {
              clipPath: [
                `circle(0px at ${x}px ${y}px)`,
                `circle(${endRadius}px at ${x}px ${y}px)`,
              ],
            },
            {
              duration: 480,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
              pseudoElement: '::view-transition-new(root)',
            }
          );
        })
        .catch(() => {});
    },
    [persistPreferences]
  );

  const fetchLiveGpsWeather = useCallback(() => {
    if (!navigator.geolocation) {
      showToast('Geolocation not supported — refreshing Kampala');
      void fetchWeatherAt(
        DEFAULT_LOCATION.lat,
        DEFAULT_LOCATION.lon,
        DEFAULT_LOCATION.name,
        'live-default'
      );
      return;
    }
    weatherLoadingRef.current = true;
    setWeatherLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        weatherLoadingRef.current = false;
        setWeatherLoading(false);
        const { latitude, longitude } = pos.coords;
        void fetchWeatherAt(latitude, longitude, 'Current location', 'live-gps');
      },
      () => {
        weatherLoadingRef.current = false;
        setWeatherLoading(false);
        showToast('Location denied — fetching Kampala weather');
        void fetchWeatherAt(
          DEFAULT_LOCATION.lat,
          DEFAULT_LOCATION.lon,
          DEFAULT_LOCATION.name,
          'live-default'
        );
      },
      { timeout: 7000, maximumAge: 300000 }
    );
  }, [fetchWeatherAt, showToast]);

  const handleSelectWeatherPreset = useCallback(
    (preset: WeatherPreset) => {
      setState((prev) => ({
        ...prev,
        weather: {
          ...prev.weather,
          source: 'preset',
          tempC: preset.tempC,
          humidity: preset.humidity,
          condition: preset.condition,
          code: preset.code,
          updatedAt: Date.now(),
        },
      }));
      void persistPreferences({
        weather: {
          source: 'preset',
          tempC: preset.tempC,
          humidity: preset.humidity,
          condition: preset.condition,
          code: preset.code,
        },
      });
      showToast(
        `Weather preset: ${preset.label} (${formatTemp(preset.tempC, stateRef.current.unit)})`
      );
    },
    [persistPreferences, showToast]
  );

  const handleClearDay = useCallback(async () => {
    const dateKey = todayKey(activeDateOffset);
    const backup = [...(stateRef.current.logsByDate[dateKey] || [])];
    if (backup.length === 0) return;

    setState((prev) => ({
      ...prev,
      logsByDate: {
        ...prev.logsByDate,
        [dateKey]: [],
      },
    }));

    try {
      const res = await authFetch(`/api/logs?date=${encodeURIComponent(dateKey)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        throw new Error('Could not clear day.');
      }
    } catch (err) {
      console.error('Clear day failed:', err);
      setState((prev) => ({
        ...prev,
        logsByDate: {
          ...prev.logsByDate,
          [dateKey]: backup,
        },
      }));
      showToast('Could not clear drinks for this day.');
      return;
    }

    showToast('Cleared drinks for this day', () => {
      setState((prev) => ({
        ...prev,
        logsByDate: {
          ...prev.logsByDate,
          [dateKey]: backup,
        },
      }));
      void authFetch('/api/logs/restore', {
        method: 'POST',
        body: JSON.stringify({
          entries: backup.map((item) => ({ ...item, dateKey })),
        }),
      }).catch(() => {
        showToast('Could not restore drinks.');
      });
    });
  }, [activeDateOffset, showToast]);

  const handleSignIn = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      console.error('Sign-in failed:', err);
      setAuthError('Sign-in was cancelled or failed. Please try again.');
    } finally {
      setSigningIn(false);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    try {
      await logOut();
    } catch (err) {
      console.error('Sign-out failed:', err);
      showToast('Could not sign out. Please try again.');
    }
  }, [showToast]);

  if (!authReady) {
    return (
      <div className="app-shell items-center justify-center p-6">
        <span className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#0ea5e9] to-[#0284c7] flex items-center justify-center text-white shadow-md animate-pulse">
          <svg className="w-6 h-6" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
          </svg>
        </span>
      </div>
    );
  }

  if (!authUser) {
    return (
      <div className="app-shell items-center justify-center p-6">
        <div className="card w-full max-w-sm p-6 text-center space-y-5">
          <div className="flex flex-col items-center gap-3">
            <span className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#0ea5e9] to-[#0284c7] flex items-center justify-center text-white shadow-sm">
              <svg className="w-7 h-7" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
              </svg>
            </span>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-[#0f1f30]">AquaFlow</h1>
              <p className="text-sm text-[#587087] mt-1">
                Sign in to track your daily hydration, goals, and beverage history.
              </p>
            </div>
          </div>

          {authError && (
            <div className="text-xs text-[#dc2626] bg-[#fef2f2] border border-[#fecaca] rounded-xl px-3 py-2">
              {authError}
            </div>
          )}

          <button
            type="button"
            disabled={signingIn}
            onClick={handleSignIn}
            className="pressable w-full py-3 px-4 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-60 text-white text-sm font-semibold shadow-sm cursor-pointer flex items-center justify-center gap-2"
          >
            {signingIn ? 'Signing in...' : 'Continue with Google'}
          </button>
        </div>
      </div>
    );
  }

  const activeUnitClass = 'bg-[#0284c7] text-white shadow-sm';
  const idleUnitClass = 'text-[#486580] hover:text-[#0f1f30]';

  return (
    <div className="app-shell" id="app">
      {/* Top Header */}
      <header className="px-5 pt-5 pb-3 flex items-center justify-between gap-3 bg-[#f8fbfd]/90 backdrop-blur-sm z-20">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-xl bg-gradient-to-br from-[#0ea5e9] to-[#0284c7] flex items-center justify-center text-white shadow-sm shrink-0">
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
              </svg>
            </span>
            <h1 className="text-[17px] font-semibold tracking-tight text-[#0f1f30] truncate">
              AquaFlow
            </h1>
          </div>
        </div>

        {/* Unit Toggle */}
        <div
          className="flex items-center bg-[#e8f2f9] p-1 rounded-full border border-[#d6e7f2] shrink-0"
          role="group"
          aria-label="Unit toggle"
        >
          <button
            id="unit-ml"
            type="button"
            onClick={() => setUnit('ml')}
            className={`pressable px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
              state.unit === 'ml' ? activeUnitClass : idleUnitClass
            }`}
          >
            ml
          </button>
          <button
            id="unit-oz"
            type="button"
            onClick={() => setUnit('oz')}
            className={`pressable px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
              state.unit === 'oz' ? activeUnitClass : idleUnitClass
            }`}
          >
            oz
          </button>
        </div>
      </header>

      {/* Date Switcher */}
      <div className="px-5 pb-3 flex items-center justify-between">
        <button
          id="prev-day"
          type="button"
          onClick={() => setActiveDateOffset((d) => d - 1)}
          className="pressable w-8 h-8 rounded-full bg-white border border-[#dfeaf3] flex items-center justify-center text-[#36516b] hover:border-[#0ea5e9] cursor-pointer"
          aria-label="Previous day"
        >
          <svg
            className="w-4 h-4"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m15 18-6-6 6-6" />
          </svg>
        </button>
        <button
          id="date-label-btn"
          type="button"
          onClick={() => {
            if (activeDateOffset !== 0) setActiveDateOffset(0);
          }}
          className="pressable text-center cursor-pointer px-3 py-1 rounded-full hover:bg-[#e8f2f9]/60"
        >
          <div id="date-title" className="text-sm font-semibold text-[#0f1f30]">
            {dateHeading.title}
          </div>
          <div id="date-subtitle" className="text-xs text-[#587087]">
            {dateHeading.subtitle}
          </div>
        </button>
        <button
          id="next-day"
          type="button"
          disabled={activeDateOffset >= 0}
          onClick={() => setActiveDateOffset((d) => (d < 0 ? d + 1 : d))}
          className="pressable w-8 h-8 rounded-full bg-white border border-[#dfeaf3] flex items-center justify-center text-[#36516b] hover:border-[#0ea5e9] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          aria-label="Next day"
        >
          <svg
            className="w-4 h-4"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m9 18 6-6-6-6" />
          </svg>
        </button>
      </div>

      {/* Main Scrollable Views */}
      <main className="app-scroll no-scrollbar" id="main-scroll" ref={mainScrollRef}>
        {loadError && (
          <div className="card p-4 mb-4 border-[#fecaca] text-center space-y-2">
            <div className="text-sm font-semibold text-[#dc2626]">{loadError}</div>
            <button
              type="button"
              onClick={() => void loadBootstrap()}
              className="pressable px-4 py-2 rounded-full bg-[#0284c7] text-white text-xs font-semibold cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {dataLoading ? (
          <div className="card p-10 text-center text-sm text-[#587087]">
            Loading your hydration log...
          </div>
        ) : (
          <>
            {currentTab === 'today' && (
              <TodayView
                key={`today-${tabAnimKey}`}
                stats={dayStats}
                unit={state.unit}
                useHydrationFactor={state.useHydrationFactor}
                selectedDrinkType={state.selectedDrinkType}
                timer={state.timer}
                weather={state.weather}
                weatherLoading={weatherLoading}
                nowMs={nowMs}
                goalPulseNonce={goalPulseNonce}
                slideClass={slideClass}
                onSelectDrinkType={(id) => {
                  setState((prev) => ({ ...prev, selectedDrinkType: id }));
                  void persistPreferences({ selectedDrinkType: id });
                }}
                onQuickAdd={(ml) => {
                  void addDrink(state.selectedDrinkType, ml);
                }}
                onOpenCustom={handleOpenAddModal}
                onSeeAllHistory={() => switchTab('history')}
                onEditEntry={handleOpenEditModal}
                onSnoozeTimer={() => snoozeDrinkTimer(10)}
                onToggleTimerPause={toggleTimerPause}
                onResetTimer={() => resetDrinkTimer(Date.now(), false)}
                onRefreshWeather={() => {
                  void fetchWeatherAt(
                    state.weather.lat ?? DEFAULT_LOCATION.lat,
                    state.weather.lon ?? DEFAULT_LOCATION.lon,
                    state.weather.locationName || DEFAULT_LOCATION.name,
                    state.weather.source === 'live-gps' ? 'live-gps' : 'live-default'
                  );
                }}
              />
            )}

            {currentTab === 'history' && (
              <HistoryView
                key={`history-${tabAnimKey}`}
                stats={dayStats}
                unit={state.unit}
                useHydrationFactor={state.useHydrationFactor}
                historyFilter={historyFilter}
                slideClass={slideClass}
                onChangeFilter={setHistoryFilter}
                onOpenAdd={handleOpenAddModal}
                onEditEntry={handleOpenEditModal}
                onDeleteEntry={(id) => {
                  void deleteEntry(id);
                }}
              />
            )}

            {currentTab === 'settings' && (
              <SettingsView
                key={`settings-${tabAnimKey}`}
                userEmail={authUser.email || ''}
                userName={authUser.displayName}
                goalMl={state.goalMl}
                unit={state.unit}
                theme={state.theme}
                useHydrationFactor={state.useHydrationFactor}
                timer={state.timer}
                weather={state.weather}
                slideClass={slideClass}
                onGoalSliderInput={(ml) => setState((prev) => ({ ...prev, goalMl: ml }))}
                onGoalSliderCommit={(ml) => {
                  void persistPreferences({ goalMl: ml });
                }}
                onGoalPreset={(ml) => {
                  setState((prev) => ({ ...prev, goalMl: ml }));
                  void persistPreferences({ goalMl: ml });
                  showToast(`Daily goal updated to ${formatGoal(ml, state.unit)}`);
                }}
                onToggleTimer={() => {
                  const now = Date.now();
                  const prevTimer = stateRef.current.timer;
                  const nextEnabled = !prevTimer.enabled;
                  let nextTimer: TimerState = { ...prevTimer, enabled: nextEnabled };
                  if (nextEnabled && (!prevTimer.nextDrinkAt || prevTimer.nextDrinkAt < now)) {
                    const intervalMin = getEffectiveIntervalMin(
                      prevTimer,
                      stateRef.current.weather
                    );
                    const intervalMs = intervalMin * 60 * 1000;
                    nextTimer = {
                      ...nextTimer,
                      lastDrinkAt: now,
                      intervalMs,
                      nextDrinkAt: now + intervalMs,
                      paused: false,
                      pausedRemainingMs: null,
                      notifiedForTarget: null,
                    };
                  }
                  setState((prev) => ({ ...prev, timer: nextTimer }));
                  setNowMs(now);
                  void persistPreferences({
                    timer: {
                      enabled: nextTimer.enabled,
                      lastDrinkAt: nextTimer.lastDrinkAt,
                      intervalMs: nextTimer.intervalMs,
                      nextDrinkAt: nextTimer.nextDrinkAt,
                      paused: nextTimer.paused,
                      pausedRemainingMs: nextTimer.pausedRemainingMs,
                    },
                  });
                }}
                onSelectInterval={(mins) => {
                  const now = Date.now();
                  const nextTimerBase = { ...stateRef.current.timer, baseIntervalMin: mins };
                  const effMin = getEffectiveIntervalMin(nextTimerBase, stateRef.current.weather);
                  const intervalMs = effMin * 60 * 1000;
                  const nextTimer: TimerState = {
                    ...nextTimerBase,
                    lastDrinkAt: now,
                    intervalMs,
                    nextDrinkAt: now + intervalMs,
                    paused: false,
                    pausedRemainingMs: null,
                    notifiedForTarget: null,
                  };
                  setState((prev) => ({ ...prev, timer: nextTimer }));
                  setNowMs(now);
                  void persistPreferences({
                    timer: {
                      baseIntervalMin: mins,
                      lastDrinkAt: nextTimer.lastDrinkAt,
                      intervalMs: nextTimer.intervalMs,
                      nextDrinkAt: nextTimer.nextDrinkAt,
                      paused: nextTimer.paused,
                      pausedRemainingMs: nextTimer.pausedRemainingMs,
                    },
                  });
                  showToast(`Reminder pace updated · effective ${effMin}m`);
                }}
                onToggleWeather={() => {
                  const nextAuto = !stateRef.current.weather.autoAdjust;
                  setState((prev) => ({
                    ...prev,
                    weather: { ...prev.weather, autoAdjust: nextAuto },
                  }));
                  void persistPreferences({ weather: { autoAdjust: nextAuto } });
                  showToast(
                    nextAuto ? 'Weather adjustments enabled' : 'Weather adjustments disabled'
                  );
                }}
                onUseGpsWeather={fetchLiveGpsWeather}
                onRefreshDefaultWeather={() => {
                  void fetchWeatherAt(
                    DEFAULT_LOCATION.lat,
                    DEFAULT_LOCATION.lon,
                    DEFAULT_LOCATION.name,
                    'live-default'
                  );
                }}
                onSelectWeatherPreset={handleSelectWeatherPreset}
                onSelectTheme={handleSelectTheme}
                onSelectUnit={setUnit}
                onToggleHydrationFactors={() => {
                  const nextVal = !stateRef.current.useHydrationFactor;
                  setState((prev) => ({ ...prev, useHydrationFactor: nextVal }));
                  void persistPreferences({ useHydrationFactor: nextVal });
                }}
                onClearDay={() => {
                  void handleClearDay();
                }}
                onSignOut={() => {
                  void handleSignOut();
                }}
              />
            )}
          </>
        )}
      </main>

      {/* Floating Pill Bottom Navigation (Icon-only) */}
      <div className="pill-nav-wrap">
        <nav className="pill-nav" aria-label="Primary navigation">
          <button
            type="button"
            aria-label="Today"
            title="Today"
            aria-current={currentTab === 'today' ? 'page' : 'false'}
            onClick={() => switchTab('today')}
            className={`nav-btn pressable flex items-center justify-center w-14 h-11 rounded-full cursor-pointer ${
              currentTab === 'today'
                ? 'bg-[#0284c7] text-white shadow-sm'
                : 'text-[#5b748b] hover:text-[#0f1f30] hover:bg-[#f0f7fc]'
            }`}
          >
            <svg
              className="w-5 h-5 shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
            </svg>
          </button>
          <button
            type="button"
            aria-label="History"
            title="History"
            aria-current={currentTab === 'history' ? 'page' : 'false'}
            onClick={() => switchTab('history')}
            className={`nav-btn pressable flex items-center justify-center w-14 h-11 rounded-full cursor-pointer ${
              currentTab === 'history'
                ? 'bg-[#0284c7] text-white shadow-sm'
                : 'text-[#5b748b] hover:text-[#0f1f30] hover:bg-[#f0f7fc]'
            }`}
          >
            <svg
              className="w-5 h-5 shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <path d="M3 3v5h5" />
              <path d="M12 7v5l3 2" />
            </svg>
          </button>
          <button
            type="button"
            aria-label="Settings"
            title="Settings"
            aria-current={currentTab === 'settings' ? 'page' : 'false'}
            onClick={() => switchTab('settings')}
            className={`nav-btn pressable flex items-center justify-center w-14 h-11 rounded-full cursor-pointer ${
              currentTab === 'settings'
                ? 'bg-[#0284c7] text-white shadow-sm'
                : 'text-[#5b748b] hover:text-[#0f1f30] hover:bg-[#f0f7fc]'
            }`}
          >
            <svg
              className="w-5 h-5 shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.09a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.09a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </button>
        </nav>
      </div>

      {/* Toast Notification */}
      <div
        id="toast"
        className={`toast ${toast.visible ? 'show' : ''}`}
        role="status"
        aria-live="polite"
      >
        <span id="toast-msg" className="text-xs font-medium">
          {toast.message}
        </span>
        {toast.hasUndo && (
          <button
            id="toast-action"
            type="button"
            onClick={handleToastUndo}
            className="text-xs font-bold text-[#7dd3fc] hover:text-white cursor-pointer shrink-0"
          >
            Undo
          </button>
        )}
      </div>

      {/* Bottom Sheet Modal */}
      <EntryModal
        open={modalOpen}
        editingEntry={editingEntry}
        defaultDrinkType={state.selectedDrinkType}
        unit={state.unit}
        useHydrationFactor={state.useHydrationFactor}
        onClose={handleCloseModal}
        onSave={(data) => {
          void handleSaveModal(data);
        }}
        onDelete={handleDeleteFromModal}
      />
    </div>
  );
}
