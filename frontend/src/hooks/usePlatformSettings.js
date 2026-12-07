import { useEffect, useState } from 'react';
import api from '@/services/api';
import { DEFAULT_SETTINGS } from '@/utils/platformSettings';

let cached = null;
let pending = null;

export function clearPlatformSettingsCache() {
  cached = null;
  pending = null;
}

function fetchSettings() {
  if (!pending) {
    pending = api.get('/settings')
      .then((response) => {
        cached = response.data;
        return cached;
      })
      .catch(() => {
        pending = null;
        return DEFAULT_SETTINGS;
      });
  }
  return pending;
}

/** Admin feature toggles and limits; defaults until the server answers or if it fails. */
export default function usePlatformSettings() {
  const [settings, setSettings] = useState(cached || DEFAULT_SETTINGS);
  useEffect(() => {
    let active = true;
    if (!cached) fetchSettings().then((data) => { if (active) setSettings(data); });
    return () => { active = false; };
  }, []);
  return settings;
}
