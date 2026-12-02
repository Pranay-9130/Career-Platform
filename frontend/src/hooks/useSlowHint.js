import { useEffect, useState } from 'react';

/**
 * Returns true once `isActive` has stayed true for `delayMs`.
 * Used to tell students the server is waking up instead of leaving them guessing.
 */
export function useSlowHint(isActive, delayMs = 5000) {
  const [isSlow, setIsSlow] = useState(false);

  useEffect(() => {
    if (!isActive) {
      setIsSlow(false);
      return undefined;
    }
    const timer = setTimeout(() => setIsSlow(true), delayMs);
    return () => clearTimeout(timer);
  }, [isActive, delayMs]);

  return isSlow;
}

export const SLOW_SERVER_MESSAGE = 'The server is starting up. This can take up to 30 seconds, please keep this page open.';
