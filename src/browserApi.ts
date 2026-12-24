import type { Browser, Runtime } from 'webextension-polyfill';

const globals = globalThis as unknown as { browser?: Browser; chrome: Browser };

/**
 * The promise-based extension API of the current browser.
 *
 * Firefox exposes it as `browser` and Chromium (Manifest V3) as `chrome`. Use
 * `addMessageListener` instead of `runtime.onMessage` directly.
 */
export const extensionApi: Browser = globals.browser ?? globals.chrome;

/**
 * Listen for extension messages.
 *
 * Answers go through `sendResponse`, because Chromium does not support returned promises in all
 * versions. A listener that answers asynchronously returns true.
 */
export function addMessageListener(
  listener: (
    message: unknown,
    sender: Runtime.MessageSender,
    sendResponse: (response: unknown) => void
  ) => true | void
): void {
  extensionApi.runtime.onMessage.addListener(listener as Runtime.OnMessageListener);
}

/** Get a localized message, or the key itself when the message does not exist. */
export function getMessage(key: string, substitutions?: string[]): string {
  return extensionApi.i18n.getMessage(key, substitutions) || key;
}
