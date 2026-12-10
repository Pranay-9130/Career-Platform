// Remembers whether an admin folded the desktop sidebar down to icons.
export const SIDEBAR_COLLAPSED_KEY = 'aspirepath.adminSidebarCollapsed';

export function readSidebarCollapsed(storage) {
  try {
    return storage?.getItem(SIDEBAR_COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeSidebarCollapsed(storage, collapsed) {
  try {
    storage?.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? '1' : '0');
  } catch {
    // Private mode or blocked storage: the choice just lasts for this visit.
  }
}

export function browserStorage() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}
