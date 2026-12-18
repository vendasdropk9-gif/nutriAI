import { openDB, IDBPDatabase } from 'idb';
import { UserProfile } from '../types';
import { safeGet, safeRemove, safeSet } from './storage';

const DB_NAME = 'NutriAIProfileSettingsDB';
const STORE_NAME = 'user_data';
const DB_VERSION = 1;
const LEGACY_STORAGE_KEY = 'nutriai_offline_profile_backup';
const CACHE_META_KEY = 'nutriai_offline_profile_meta';

export interface ProfileCacheMetadata {
  userId?: string;
  cachedAt: string;
  hasGoals: boolean;
  hasMealPlan: boolean;
}

let dbPromise: Promise<IDBPDatabase> | null = null;

export function getProfileDB(): Promise<IDBPDatabase> | null {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') return null;
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      },
    });
  }
  return dbPromise;
}

function getUserStorageKey(uid?: string): string {
  return uid ? `${LEGACY_STORAGE_KEY}_${uid}` : LEGACY_STORAGE_KEY;
}

/**
 * Clears unscoped profile caches on logout or account switch so data never leaks between accounts.
 */
export function clearUnscopedProfileCache(): void {
  try {
    safeRemove('nutri-profile');
    safeRemove('nutri_saved_recipes');
    safeRemove(LEGACY_STORAGE_KEY);
    safeRemove(CACHE_META_KEY);
  } catch {}
  try {
    const dbP = getProfileDB();
    if (dbP) {
      dbP.then((db) => db.delete(STORE_NAME, 'current_profile')).catch(() => {});
    }
  } catch {}
}

/**
 * Synchronously caches user profile (including goals and mealPlan) into durable browser storage
 * for zero-latency offline startup reads.
 */
export function saveCachedProfileSync(profile: UserProfile, uid?: string): void {
  const targetUid = uid || profile.id;
  const cachedPayload: UserProfile = {
    ...profile,
    id: targetUid || profile.id,
    updatedAt: profile.updatedAt || new Date().toISOString(),
  };

  try {
    const serialized = JSON.stringify(cachedPayload);
    if (targetUid) {
      safeSet(getUserStorageKey(targetUid), serialized);
    } else {
      safeSet(LEGACY_STORAGE_KEY, serialized);
    }

    const meta: ProfileCacheMetadata = {
      userId: targetUid,
      cachedAt: new Date().toISOString(),
      hasGoals: Boolean(profile.goals),
      hasMealPlan: Boolean(profile.mealPlan && Object.keys(profile.mealPlan).length > 0),
    };
    safeSet(CACHE_META_KEY, JSON.stringify(meta));
  } catch (err) {
    console.warn('[ProfileStorageIDB] Failed synchronous profile cache write:', err);
  }
}

/**
 * Synchronously loads cached user profile (including goals and mealPlan) for immediate offline availability.
 */
export function loadCachedProfileSync(uid?: string): UserProfile | null {
  try {
    if (uid) {
      const userRaw = safeGet(getUserStorageKey(uid));
      if (userRaw) {
        const parsedUser = JSON.parse(userRaw) as UserProfile;
        if (parsedUser && parsedUser.id === uid) {
          return parsedUser;
        }
      }
      const raw = safeGet(LEGACY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as UserProfile;
        if (parsed && parsed.id === uid) {
          return parsed;
        }
      }
      return null;
    }
    const raw = safeGet(LEGACY_STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as UserProfile;
    }
  } catch {
    // ignore malformed storage entry
  }
  return null;
}

export function getProfileCacheMetadata(): ProfileCacheMetadata | null {
  try {
    const raw = safeGet(CACHE_META_KEY);
    return raw ? (JSON.parse(raw) as ProfileCacheMetadata) : null;
  } catch {
    return null;
  }
}

/**
 * Saves NutriAI profile settings, goals, mealPlan, and history to IndexedDB & persistent fallback storage.
 */
export async function saveProfileToIndexedDB(profile: UserProfile, uid?: string): Promise<void> {
  const targetUid = uid || profile.id;
  saveCachedProfileSync(profile, targetUid);

  try {
    const db = await getProfileDB();
    if (db) {
      if (targetUid) {
        await db.put(STORE_NAME, { ...profile, id: targetUid }, `profile_${targetUid}`);
      } else {
        await db.put(STORE_NAME, profile, 'current_profile');
      }
    }
  } catch (err) {
    console.warn('[ProfileStorageIDB] Failed to save profile to IndexedDB:', err);
  }
}

/**
 * Loads NutriAI profile settings, goals, and mealPlan from IndexedDB with per-user & localStorage fallback.
 */
export async function loadProfileFromIndexedDB(uid?: string): Promise<UserProfile | null> {
  try {
    const db = await getProfileDB();
    if (db) {
      if (uid) {
        const userProfile = await db.get(STORE_NAME, `profile_${uid}`);
        if (userProfile && userProfile.id === uid) return userProfile;
        const legacyProfile = await db.get(STORE_NAME, 'current_profile');
        if (legacyProfile && legacyProfile.id === uid) {
          return legacyProfile;
        }
        return loadCachedProfileSync(uid);
      }
      const profile = await db.get(STORE_NAME, 'current_profile');
      if (profile) {
        return profile;
      }
    }
  } catch (err) {
    console.warn('[ProfileStorageIDB] Failed to load profile from IndexedDB:', err);
  }

  return loadCachedProfileSync(uid);
}
