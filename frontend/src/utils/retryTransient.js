const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Run `operation`, retrying after each delay in `delays` while it fails with a
 * temporary error. `isFinal(error)` marks errors that must not be retried (for
 * example a rejected session). Rethrows the last error when retries run out.
 */
export const retryTransient = async (
  operation,
  { delays = [3000, 8000, 15000], isFinal = () => false, sleep = wait } = {},
) => {
  let lastError;
  for (let attempt = 0; attempt <= delays.length; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (isFinal(error) || attempt === delays.length) break;
      await sleep(delays[attempt]);
    }
  }
  throw lastError;
};
