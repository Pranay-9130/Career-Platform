/**
 * localStorage keys that hold one person's data are suffixed with the user id
 * (or "guest" when signed out), so a draft or bookmark list never shows up for
 * someone else on the same browser.
 */

export const PROJECT_DRAFT_KEY = 'student_project_draft';
export const SAVED_PROJECTS_KEY = 'student_saved_projects';
const LEGACY_KEYS = [PROJECT_DRAFT_KEY, SAVED_PROJECTS_KEY];

const defaultStorage = () => {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
};

export function scopedKey(base, userId) {
  const owner = userId === null || userId === undefined || userId === '' ? 'guest' : String(userId);
  return `${base}:${owner}`;
}

/** Drops the old unscoped keys, which cannot be attributed to anyone. */
export function removeLegacyScopedKeys(storage = defaultStorage()) {
  for (const key of LEGACY_KEYS) {
    try {
      storage?.removeItem(key);
    } catch {
      // ignore
    }
  }
}

export function readScoped(base, userId, storage = defaultStorage()) {
  removeLegacyScopedKeys(storage);
  try {
    const raw = storage?.getItem(scopedKey(base, userId));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function writeScoped(base, userId, value, storage = defaultStorage()) {
  try {
    storage?.setItem(scopedKey(base, userId), JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function removeScoped(base, userId, storage = defaultStorage()) {
  try {
    storage?.removeItem(scopedKey(base, userId));
  } catch {
    // ignore
  }
}

export function readSavedProjects(userId, storage = defaultStorage()) {
  const value = readScoped(SAVED_PROJECTS_KEY, userId, storage);
  return Array.isArray(value) ? value : [];
}

export function writeSavedProjects(list, userId, storage = defaultStorage()) {
  return writeScoped(SAVED_PROJECTS_KEY, userId, list, storage);
}

/** Called on logout: removes what belongs to the signed-in user. */
export function clearUserScopedData(userId, storage = defaultStorage()) {
  if (userId === null || userId === undefined || userId === '') return;
  removeScoped(PROJECT_DRAFT_KEY, userId, storage);
  removeScoped(SAVED_PROJECTS_KEY, userId, storage);
  removeLegacyScopedKeys(storage);
}
