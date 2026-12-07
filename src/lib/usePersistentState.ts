'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';

type Listener = () => void;
const listenersByKey: Record<string, Listener[]> = {};

function subscribeKey(key: string, listener: Listener) {
  if (!listenersByKey[key]) {
    listenersByKey[key] = [];
  }
  listenersByKey[key].push(listener);

  const handleStorage = (e: StorageEvent) => {
    if (e.key === key) listener();
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorage);
  }

  return () => {
    const list = listenersByKey[key];
    if (list) {
      listenersByKey[key] = list.filter((fn) => fn !== listener);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', handleStorage);
    }
  };
}

function notifyKey(key: string) {
  const list = listenersByKey[key];
  if (!list) return;
  for (const fn of list) {
    fn();
  }
}

export function usePersistentState<T>(
  storageKey: string,
  defaultValue: T
): [T, (next: T | ((prev: T) => T)) => void] {
  const subscribe = useCallback(
    (listener: Listener) => subscribeKey(storageKey, listener),
    [storageKey]
  );

  const getSnapshot = useCallback(() => {
    if (typeof window === 'undefined') return null;
    try {
      return window.localStorage.getItem(storageKey);
    } catch {
      return null;
    }
  }, [storageKey]);

  const getServerSnapshot = useCallback(() => null, []);

  const rawValue = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot
  );

  const value = useMemo<T>(() => {
    if (rawValue === null) return defaultValue;
    try {
      return JSON.parse(rawValue) as T;
    } catch {
      return defaultValue;
    }
  }, [rawValue, defaultValue]);

  const setValue = useCallback(
    (next: T | ((prev: T) => T)) => {
      if (typeof window === 'undefined') return;
      try {
        const currentRaw = window.localStorage.getItem(storageKey);
        let currentVal = defaultValue;
        if (currentRaw !== null) {
          try {
            currentVal = JSON.parse(currentRaw) as T;
          } catch {
            currentVal = defaultValue;
          }
        }
        const resolved =
          typeof next === 'function'
            ? (next as (prev: T) => T)(currentVal)
            : next;
        window.localStorage.setItem(storageKey, JSON.stringify(resolved));
        notifyKey(storageKey);
      } catch {
        // 스토리지 제한 환경 무시
      }
    },
    [storageKey, defaultValue]
  );

  return [value, setValue];
}