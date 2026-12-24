import {
  getSavedOverview,
  getSavedPage,
  isPdfDownloaded,
  isUsable,
  markPdfDownloaded,
  saveOverview,
  savePage,
  type SavedOverview,
} from '../savedData';
import type { ExportOptions } from '../types';
import { sumAmounts } from '../utils/priceUtils';
import { AccessDeniedError, fetchPage, pauseBetweenRequests } from '../utils/requestUtils';
import type { Invoice, ScrapedOrder } from './parsers';
import { getListedOrderIds, parseInvoice, parseItemDetails, parseOverview } from './parsers';

const LOAD_MORE_TIMEOUT_MS = 20_000;
const BUTTON_TIMEOUT_MS = 4000;
const MAX_CONSECUTIVE_FAILURES = 3;

/** Raised when "Toon meer" stops working, so that a partial list is never exported as complete. */
export class OrderLoadingError extends Error {}

function getShowMoreButton(): HTMLButtonElement | null {
  return document.querySelector<HTMLButtonElement>('[data-testid="show-more-button"]');
}

/** Check if a search limits the overview to a part of the orders. */
function isOverviewFiltered(): boolean {
  const input = document.querySelector<HTMLInputElement>('[data-testid="search-order-input"]');
  return Boolean(input?.value) || document.querySelector('[role="search"] + p') !== null;
}

/** Resolve with true as soon as the condition holds for the page, or with false after a timeout. */
function waitFor(
  condition: () => boolean,
  timeoutMs: number,
  signal: AbortSignal
): Promise<boolean> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    if (condition()) {
      resolve(true);
      return;
    }
    const finish = (settle: () => void): void => {
      observer.disconnect();
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
      settle();
    };
    const onAbort = (): void => finish(() => reject(signal.reason));
    const observer = new MutationObserver(() => {
      if (condition()) finish(() => resolve(true));
    });
    const timer = setTimeout(() => finish(() => resolve(false)), timeoutMs);
    signal.addEventListener('abort', onAbort, { once: true });
    observer.observe(document.body, { childList: true, subtree: true });
  });
}

/**
 * Get the saved orders that are older than the listed orders.
 *
 * @returns The older orders, or null if the lists have no order in common. There can then be a gap
 * between them, or the saved orders belong to another account.
 */
function getOlderSavedOrders(
  listed: ScrapedOrder[],
  saved: SavedOverview | null
): SavedOverview['orders'] | null {
  if (!saved) return null;
  const listedIds = new Set(listed.map(({ order }) => order.orderId));
  const lastIndex = saved.orders
    .map(({ data }) => listedIds.has(data.order.orderId))
    .lastIndexOf(true);
  return lastIndex === -1 ? null : saved.orders.slice(lastIndex + 1);
}

/**
 * Load the overview until the date range is covered and return the orders inside the range.
 *
 * Bol.com lists the newest orders first, so loading stops at the first order before `startDate`.
 * It also stops when the orders of an earlier export cover the rest of the range. Orders without a
 * readable date are always included.
 *
 * @throws OrderLoadingError if the button is still there but no longer loads orders
 */
export async function collectOrders(
  startDate: string | null,
  endDate: string | null,
  signal: AbortSignal,
  onProgress: (orderCount: number) => void
): Promise<ScrapedOrder[]> {
  const isFiltered = isOverviewFiltered();
  const saved = isFiltered ? null : await getSavedOverview();
  const isBeforeStart = ({ order }: ScrapedOrder): boolean =>
    startDate !== null && order.orderDate !== '' && order.orderDate < startDate;
  let listed: ScrapedOrder[];
  let older: SavedOverview['orders'] | null;

  for (;;) {
    listed = parseOverview(document);
    older = getOlderSavedOrders(listed, saved);
    onProgress(listed.length);

    if (listed.some(isBeforeStart) || !getShowMoreButton()) break;
    const isCoveredBySaved =
      older?.every(({ data, savedAt }) => isUsable(savedAt, data.order.orderDate)) &&
      (saved?.isComplete || older.some(({ data }) => isBeforeStart(data)));
    if (isCoveredBySaved) break;

    await pauseBetweenRequests(signal);
    const knownIds = getListedOrderIds(document);
    // The button only disappears after a click that finds no more orders.
    const loaded = waitFor(
      () => getListedOrderIds(document).length > knownIds.length || !getShowMoreButton(),
      LOAD_MORE_TIMEOUT_MS,
      signal
    );
    getShowMoreButton()?.click();
    const hasLoaded = await loaded;
    // Bol.com replaces the list by an error message when loading fails.
    const currentIds = new Set(getListedOrderIds(document));
    if (!hasLoaded || knownIds.some((id) => !currentIds.has(id))) {
      throw new OrderLoadingError('No new orders appeared');
    }
    if (currentIds.size > knownIds.length) {
      // The button can be rendered later than the orders.
      await waitFor(() => getShowMoreButton() !== null, BUTTON_TIMEOUT_MS, signal);
    }
  }

  const reachedEnd = !getShowMoreButton();
  if (reachedEnd) older = null;
  const savedAt = Date.now();
  const orders = [...listed.map((data) => ({ data, savedAt })), ...(older ?? [])];
  // Without a common order, a short new list must not replace a long saved one.
  const isWorthSaving = reachedEnd || older || orders.length >= (saved?.orders.length ?? 0);
  if (!isFiltered && isWorthSaving) {
    await saveOverview({
      orders,
      isComplete: reachedEnd || (older !== null && saved?.isComplete === true),
    });
  }

  return orders
    .map(({ data }) => data)
    .filter(
      (scraped) =>
        !isBeforeStart(scraped) &&
        (!endDate || !scraped.order.orderDate || scraped.order.orderDate <= endDate)
    );
}

/** Set the totals, payments and transactions of an order from all of its invoices. */
function applyInvoices(scraped: ScrapedOrder, invoices: Invoice[]): void {
  const { order } = scraped;
  order.totalAmount = sumAmounts(invoices.map((invoice) => invoice.total));

  const charges = invoices
    .flatMap((invoice) => invoice.payments)
    .filter(({ amount }) => amount > 0);
  if (charges.length === 0) return;
  const sumCharges = (isGiftCard: boolean): number =>
    sumAmounts(charges.filter((c) => c.isGiftCard === isGiftCard).map((c) => c.amount));
  order.giftCardAmount = sumCharges(true);
  order.chargedAmount = sumCharges(false);
}

/**
 * Add the data from the item pages, and from the invoice pages if the options need them.
 *
 * Pages are fetched one at a time with a random pause. Fetching stops when bol.com refuses access
 * or when several pages in a row cannot be read. The orders then keep their overview data. Every
 * page is saved after it is read, and usable saved pages are not fetched again.
 *
 * @param onProgress - Called with the number of handled items and the total number of items
 * @param downloadInvoice - Downloads one PDF of an order and returns whether that succeeded
 * @returns The number of items, invoices and PDFs that could not be read or downloaded
 */
export async function addOrderDetails(
  scrapedOrders: ScrapedOrder[],
  options: Pick<ExportOptions, 'includeTransactions' | 'downloadInvoices'>,
  signal: AbortSignal,
  onProgress: (current: number, total: number) => void,
  downloadInvoice: (orderId: string, index: number, count: number, url: string) => Promise<boolean>
): Promise<number> {
  const itemCount = scrapedOrders.reduce((sum, { itemPages }) => sum + itemPages.length, 0);
  const needsInvoices = options.includeTransactions || options.downloadInvoices;
  let handledItems = 0;
  let failures = 0;
  let consecutiveFailures = 0;
  let isBlocked = false;

  const readPage = async <T extends object>(
    url: string,
    orderDate: string,
    parse: (doc: Document) => T | null,
    useSaved = true
  ): Promise<T | null> => {
    signal.throwIfAborted();
    const saved = useSaved ? await getSavedPage<T>(url, orderDate) : null;
    if (saved) return saved;

    let result: T | null = null;
    if (!isBlocked) {
      await pauseBetweenRequests(signal);
      try {
        const page = await fetchPage(url, signal);
        result = page && parse(page);
      } catch (error) {
        if (!(error instanceof AccessDeniedError)) throw error;
        console.warn('[Bol Exporter]', error.message);
        isBlocked = true;
      }
    }
    if (result === null) {
      failures++;
      consecutiveFailures++;
      if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) isBlocked = true;
    } else {
      consecutiveFailures = 0;
      signal.throwIfAborted();
      // A signed PDF link is not saved, because every download uses the link of a fresh page.
      await savePage(url, 'pdfUrl' in result ? { ...result, pdfUrl: '' } : result);
    }
    return result;
  };

  for (const scraped of scrapedOrders) {
    const { order, itemPages } = scraped;
    const invoiceUrls = new Set<string>();
    const activeItemCount = itemPages.filter((page) => !page.isCancelled).length;
    let invoicedItemCount = 0;
    let giftCardItemCount = 0;

    for (const [index, itemPage] of itemPages.entries()) {
      onProgress(++handledItems, itemCount);
      const details = await readPage(itemPage.url, order.orderDate, parseItemDetails);
      const item = order.items[index];
      if (!details || !item) continue;

      item.asin = details.asin;
      item.itemUrl = details.itemUrl;
      order.orderDate = details.orderDate || order.orderDate;
      if (!order.recipientStreet) {
        order.recipientStreet = details.street;
        order.recipientCityPostal = details.city;
      }
      details.invoiceUrls.forEach((url) => invoiceUrls.add(url));
      if (!itemPage.isCancelled) {
        if (details.invoiceUrls.length > 0) invoicedItemCount++;
        if (details.isPaidWithGiftCard) giftCardItemCount++;
      }
    }

    if (activeItemCount === 0) {
      order.chargedAmount = 0;
    } else if (giftCardItemCount === activeItemCount) {
      order.giftCardAmount = order.totalAmount;
      order.chargedAmount = 0;
    }

    if (!needsInvoices) continue;
    const invoices: Invoice[] = [];
    for (const [index, url] of [...invoiceUrls].entries()) {
      const needsPdf = options.downloadInvoices && !(await isPdfDownloaded(url));
      // PDF links are signed and can expire, so a download needs a link from a fresh page.
      const invoice = await readPage(url, order.orderDate, parseInvoice, !needsPdf);
      if (!invoice) continue;
      invoices.push(invoice);
      if (!needsPdf) continue;
      if (
        invoice.pdfUrl &&
        (await downloadInvoice(order.orderId, index, invoiceUrls.size, invoice.pdfUrl))
      ) {
        await markPdfDownloaded(url);
      } else {
        failures++;
      }
    }

    const hasAllInvoices = invoices.length === invoiceUrls.size;
    if (activeItemCount > 0 && invoicedItemCount === activeItemCount && hasAllInvoices) {
      applyInvoices(scraped, invoices);
    }
    if (options.includeTransactions) {
      order.transactions = invoices
        .flatMap((invoice) => invoice.payments)
        .filter((payment) => !payment.isGiftCard)
        .map(({ date, amount }) => ({ date, amount, currency: order.currency }))
        .sort((a, b) => a.date.localeCompare(b.date));
    }
  }

  return failures;
}
