import { useState, useEffect, useRef } from 'react';
import { safeGet, safeSet } from '../lib/storage';

export function useLocalStorage<T>(key: string, initialValue: T) {
  const [storedValue, setStoredValue] = useState<T>(() => {
    try {
      const item = safeGet(key);
      if (item !== null && item !== undefined) {
        return JSON.parse(item) as T;
      }
    } catch {}
    return initialValue;
  });
  const isMountedRef = useRef(false);
  const lastLoadedKeyRef = useRef<string>(key);

  // Read stored value on client after initial hydration mount or key change
  useEffect(() => {
    lastLoadedKeyRef.current = key;
    try {
      const item = safeGet(key);
      if (item !== null && item !== undefined) {
        setStoredValue(JSON.parse(item));
      } else {
        setStoredValue(initialValue);
      }
    } catch (error) {
      setStoredValue(initialValue);
    }
  }, [key]);

  // Sync state changes back to localStorage
  useEffect(() => {
    if (!isMountedRef.current) {
      isMountedRef.current = true;
      return;
    }
    if (lastLoadedKeyRef.current !== key) {
      return;
    }
    try {
      safeSet(key, JSON.stringify(storedValue));
    } catch (error) {
      // Handled inside safeSet
    }
  }, [key, storedValue]);

  return [storedValue, setStoredValue] as const;
}
