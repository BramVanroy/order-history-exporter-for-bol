const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 15_000;
const MAX_RETRY_DELAY_MS = 120_000;

/** Raised when bol.com refuses a request, so that the export stops sending more of them. */
export class AccessDeniedError extends Error {}

/** Wait for a fixed time. Rejects immediately when the signal is aborted. */
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/** Wait between 1.5 and 4 seconds, chosen at random, to keep the load on bol.com low. */
export function pauseBetweenRequests(signal: AbortSignal): Promise<void> {
  return sleep(1500 + Math.random() * 2500, signal);
}

function getRetryDelay(response: Response | null, attempt: number): number {
  const retryAfterSeconds = Number(response?.headers.get('Retry-After'));
  return Math.min(
    retryAfterSeconds > 0 ? retryAfterSeconds * 1000 : RETRY_DELAY_MS * attempt,
    MAX_RETRY_DELAY_MS
  );
}

/**
 * Fetch a bol.com page with the user's session and parse it.
 *
 * Network errors, rate limits (429) and server errors are retried after an increasing delay.
 *
 * @returns The parsed page, or null if it could not be loaded
 * @throws AccessDeniedError if bol.com answers with status 401 or 403
 */
export async function fetchPage(url: string, signal: AbortSignal): Promise<Document | null> {
  for (let attempt = 1; ; attempt++) {
    let response: Response | null = null;
    try {
      response = await fetch(url, { credentials: 'include', signal });
      if (response.ok) {
        return new DOMParser().parseFromString(await response.text(), 'text/html');
      }
    } catch (error) {
      signal.throwIfAborted();
      console.warn('[Bol Exporter] Request failed:', error);
    }

    const status = response?.status ?? 0;
    if (status === 401 || status === 403) {
      throw new AccessDeniedError(`bol.com refused the request (HTTP ${status})`);
    }
    const isTemporary = response === null || response.ok || status === 429 || status >= 500;
    if (!isTemporary || attempt === MAX_ATTEMPTS) return null;
    await sleep(getRetryDelay(response, attempt), signal);
  }
}
