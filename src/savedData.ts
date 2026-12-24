import { extensionApi } from './browserApi';
import type { ScrapedOrder } from './content/parsers';

const KEY_PREFIX = 'saved:';
const OVERVIEW_KEY = 'overview';
const DAY_MS = 24 * 60 * 60 * 1000;
const SETTLED_AFTER_MS = 60 * DAY_MS;

interface Saved<T> {
  data: T;
  savedAt: number;
}

/** The newest orders of an account without gaps, from new to old. */
export interface SavedOverview {
  orders: Saved<ScrapedOrder>[];
  /** Whether the list goes back to the very first order. */
  isComplete: boolean;
}

/**
 * Check if saved data of an order can be used instead of reading the page again.
 *
 * This is the case when the data is less than a day old, or when it was saved at least 60 days
 * after the order. Before that, a delivery, return or refund can still change the order.
 */
export function isUsable(savedAt: number, orderDate: string): boolean {
  return (
    Date.now() - savedAt < DAY_MS ||
    (orderDate !== '' && savedAt >= Date.parse(orderDate) + SETTLED_AFTER_MS)
  );
}

async function read<T>(key: string): Promise<T | null> {
  const storageKey = KEY_PREFIX + key;
  const stored = await extensionApi.storage.local.get(storageKey);
  return (stored[storageKey] as T | undefined) ?? null;
}

async function write(key: string, value: unknown): Promise<void> {
  try {
    await extensionApi.storage.local.set({ [KEY_PREFIX + key]: value });
  } catch (error) {
    // For example when the storage is full. The export itself does not depend on it.
    console.warn('[Bol Exporter] Could not save progress:', error);
  }
}

/** Get the saved data of an item or invoice page, or null if it has to be read again. */
export async function getSavedPage<T>(url: string, orderDate: string): Promise<T | null> {
  const saved = await read<Saved<T>>(`page:${url}`);
  return saved && isUsable(saved.savedAt, orderDate) ? saved.data : null;
}

export function savePage(url: string, data: unknown): Promise<void> {
  return write(`page:${url}`, { data, savedAt: Date.now() });
}

export function getSavedOverview(): Promise<SavedOverview | null> {
  return read<SavedOverview>(OVERVIEW_KEY);
}

export function saveOverview(overview: SavedOverview): Promise<void> {
  return write(OVERVIEW_KEY, overview);
}

/** Check if the PDF of an invoice page was downloaded before. */
export async function isPdfDownloaded(invoiceUrl: string): Promise<boolean> {
  return (await read<boolean>(`pdf:${invoiceUrl}`)) === true;
}

export function markPdfDownloaded(invoiceUrl: string): Promise<void> {
  return write(`pdf:${invoiceUrl}`, true);
}

/** Delete all saved orders, pages and PDF marks, but keep the settings of the popup. */
export async function clearSavedData(): Promise<void> {
  const keys = Object.keys(await extensionApi.storage.local.get(null));
  await extensionApi.storage.local.remove(keys.filter((key) => key.startsWith(KEY_PREFIX)));
}
