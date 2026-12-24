// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://www.bol.com/be/nl/account/bestellingen/overzicht/" }
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSavedData } from '../src/savedData';
import { addOrderDetails, collectOrders, OrderLoadingError } from '../src/content/exporter';
import { parseOverview, type ScrapedOrder } from '../src/content/parsers';
import {
  invoicePage,
  itemPage,
  overviewOrder,
  overviewPage,
  paymentEvent,
  type ItemFixture,
} from './fixtures';

const storage = vi.hoisted(() => new Map<string, string>());

vi.mock('../src/browserApi', () => ({
  extensionApi: {
    storage: {
      local: {
        get: async (key: string | null) =>
          Object.fromEntries(
            [...storage]
              .filter(([name]) => key === null || name === key)
              .map(([name, value]) => [name, JSON.parse(value)])
          ),
        set: async (values: Record<string, unknown>) =>
          Object.entries(values).forEach(([name, value]) =>
            storage.set(name, JSON.stringify(value))
          ),
        remove: async (names: string[]) => names.forEach((name) => storage.delete(name)),
      },
    },
  },
}));

const signal = (): AbortSignal => new AbortController().signal;

beforeEach(() => {
  storage.clear();
  vi.useFakeTimers({ now: new Date('2026-03-06T12:00:00Z') });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('collectOrders', () => {
  const orders = ['5 maart 2026', '4 maart 2026', '3 maart 2026', '2 maart 2026'].map((date, i) =>
    overviewOrder(`C00000000${i + 1}`, date, [{ id: String(i) }])
  );

  /** Show the first order and add one order per click. The button disappears after the last one. */
  function showOrders(): { clicks: () => number } {
    let clicks = 0;
    const render = (): void => {
      document.body.innerHTML = overviewPage(
        orders.slice(0, clicks + 1),
        clicks + 1 < orders.length
      );
      document.querySelector('button')?.addEventListener('click', () => {
        clicks++;
        setTimeout(render, 500);
      });
    };
    render();
    return { clicks: () => clicks };
  }

  const collect = async (start: string | null, end: string | null): Promise<string[]> => {
    const result = collectOrders(start, end, signal(), () => {});
    await vi.runAllTimersAsync();
    return (await result).map(({ order }) => order.orderDate);
  };

  it('clicks until the button is gone', async () => {
    showOrders();
    expect(await collect(null, null)).toEqual([
      '2026-03-05',
      '2026-03-04',
      '2026-03-03',
      '2026-03-02',
    ]);
  });

  it('stops after the first order before the range and includes both limits', async () => {
    const page = showOrders();
    expect(await collect('2026-03-04', '2026-03-04')).toEqual(['2026-03-04']);
    expect(page.clicks()).toBe(2);
  });

  it('uses saved orders for the rest of the list', async () => {
    showOrders();
    const allDates = await collect(null, null);
    const page = showOrders();
    expect(await collect(null, null)).toEqual(allDates);
    expect(page.clicks()).toBe(0);
  });

  it('loads recent orders again after a day, and old orders after 60 days only once', async () => {
    showOrders();
    await collect(null, null);
    vi.setSystemTime(new Date('2026-03-08T12:00:00Z'));
    const recent = showOrders();
    await collect(null, null);
    expect(recent.clicks()).toBe(3);

    vi.setSystemTime(new Date('2026-06-01T12:00:00Z'));
    const settled = showOrders();
    await collect(null, null);
    expect(settled.clicks()).toBe(3);

    vi.setSystemTime(new Date('2027-06-01T12:00:00Z'));
    const old = showOrders();
    expect(await collect(null, null)).toHaveLength(4);
    expect(old.clicks()).toBe(0);
  });

  it('continues loading when the saved orders do not reach the start date', async () => {
    showOrders();
    await collect('2026-03-05', null);
    const page = showOrders();
    expect(await collect(null, null)).toHaveLength(4);
    expect(page.clicks()).toBe(3);
  });

  it('keeps older saved orders after an export of a short range', async () => {
    showOrders();
    await collect(null, null);
    showOrders();
    await collect('2026-03-05', null);
    const page = showOrders();
    expect(await collect(null, null)).toHaveLength(4);
    expect(page.clicks()).toBe(0);
  });

  it('does not combine the orders of two accounts', async () => {
    showOrders();
    await collect(null, null);
    document.body.innerHTML = overviewPage([
      overviewOrder('C000000099', '1 maart 2026', [{ id: '99' }]),
    ]);
    expect(await collect(null, null)).toEqual(['2026-03-01']);
  });

  it('does not save search results', async () => {
    document.body.innerHTML = `<input data-testid="search-order-input">${overviewPage(orders.slice(0, 1))}`;
    document.querySelector('input')!.value = 'boek';
    expect(await collect(null, null)).toHaveLength(1);
    expect(storage.size).toBe(0);
  });

  it('finishes when the last click finds no more orders', async () => {
    document.body.innerHTML = overviewPage(orders, true);
    document.querySelector('button')?.addEventListener('click', (event) => {
      setTimeout(() => (event.target as Element).remove(), 500);
    });
    expect(await collect(null, null)).toHaveLength(4);
  });

  it('fails when an error message replaces the list', async () => {
    document.body.innerHTML = overviewPage(orders, true);
    document.querySelector('button')?.addEventListener('click', () => {
      setTimeout(() => (document.body.innerHTML = '<p>Er gaat iets mis</p>'), 500);
    });
    const result = expect(collectOrders(null, null, signal(), () => {})).rejects.toThrow(
      OrderLoadingError
    );
    await vi.runAllTimersAsync();
    await result;
    expect(storage.size).toBe(0);
  });

  it('fails when the button no longer loads orders', async () => {
    document.body.innerHTML = overviewPage(orders.slice(0, 1), true);
    const result = expect(collectOrders(null, null, signal(), () => {})).rejects.toThrow(
      OrderLoadingError
    );
    await vi.runAllTimersAsync();
    await result;
  });

  it('stops when the export is cancelled', async () => {
    showOrders();
    const controller = new AbortController();
    const result = expect(
      collectOrders(null, null, controller.signal, () => {})
    ).rejects.toMatchObject({ name: 'AbortError' });
    await vi.advanceTimersByTimeAsync(1000);
    controller.abort();
    await result;
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('addOrderDetails', () => {
  const scrape = (items: ItemFixture[]): ScrapedOrder[] =>
    parseOverview(
      new DOMParser().parseFromString(
        overviewPage([overviewOrder('C000000001', 'Gisteren', items)]),
        'text/html'
      )
    );

  /** Answer requests with the page or status whose key occurs in the URL. */
  function stubPages(pages: Record<string, string | number>): ReturnType<typeof vi.fn> {
    const fetchMock = vi.fn(async (url: string) => {
      const page = Object.entries(pages).find(([key]) => url.endsWith(key))?.[1] ?? 404;
      return typeof page === 'number' ? new Response('', { status: page }) : new Response(page);
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  const run = async (
    scraped: ScrapedOrder[],
    { includeTransactions = false, downloadInvoices = false } = {},
    download = vi.fn(async () => true)
  ): Promise<number> => {
    const result = addOrderDetails(
      scraped,
      { includeTransactions, downloadInvoices },
      signal(),
      () => {},
      download
    );
    await vi.runAllTimersAsync();
    return result;
  };

  it('adds the product, date and address', async () => {
    const scraped = scrape([{ id: '1' }]);
    stubPages({ 'item_id=1': itemPage({ invoiceIds: ['11'] }) });
    expect(await run(scraped)).toBe(0);
    expect(scraped[0]?.order).toMatchObject({
      orderDate: '2026-03-03',
      recipientStreet: 'Kerkstraat 1',
      recipientCityPostal: 'Gent',
      chargedAmount: null,
      items: [{ asin: '9300000000000001' }],
    });
    expect(scraped[0]?.order.transactions).toBeUndefined();
  });

  it('combines the invoices of an order', async () => {
    const scraped = scrape([{ id: '1' }, { id: '2' }, { id: '3' }]);
    const fetchMock = stubPages({
      'item_id=1': itemPage({ invoiceIds: ['11'] }),
      'item_id=2': itemPage({ invoiceIds: ['11'] }),
      'item_id=3': itemPage({ invoiceIds: ['12'] }),
      'details/11': invoicePage('11', '€ 23,45', [
        paymentEvent('Betaald met Bancontact', '- € 23,45', '4 maart 2026'),
      ]),
      'details/12': invoicePage('12', '€ 10,00', [
        paymentEvent('Betaald met cadeaubon', '- € 4,00', '3 maart 2026'),
        paymentEvent('Betaald met Bancontact', '- € 6,00', '3 maart 2026'),
      ]),
    });
    const download = vi.fn(async () => true);

    expect(
      await run(scraped, { includeTransactions: true, downloadInvoices: true }, download)
    ).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(scraped[0]?.order).toMatchObject({
      totalAmount: 33.45,
      chargedAmount: 29.45,
      giftCardAmount: 4,
      transactions: [
        { date: '2026-03-03', amount: 6, currency: 'EUR' },
        { date: '2026-03-04', amount: 23.45, currency: 'EUR' },
      ],
    });
    expect(download.mock.calls).toEqual([
      ['C000000001', 0, 2, 'https://www.bol.com/downloads/invoices/files/11?sig=abc'],
      ['C000000001', 1, 2, 'https://www.bol.com/downloads/invoices/files/12?sig=abc'],
    ]);
  });

  it('keeps the item total when one invoice cannot be read', async () => {
    const scraped = scrape([{ id: '1' }, { id: '2' }]);
    stubPages({
      'item_id=1': itemPage({ invoiceIds: ['11'] }),
      'item_id=2': itemPage({ invoiceIds: ['12'] }),
      'details/11': invoicePage('11', '€ 13,00', []),
      'details/12': 404,
    });
    expect(await run(scraped, { includeTransactions: true })).toBe(1);
    expect(scraped[0]?.order).toMatchObject({ totalAmount: 20, chargedAmount: null });
  });

  it('sets the payment of gift card and cancelled orders without invoices', async () => {
    const paid = scrape([{ id: '1' }]);
    const cancelled = scrape([{ id: '1', status: 'Geannuleerd' }]);
    stubPages({ 'item_id=1': itemPage({ payment: 'Je hebt betaald met cadeaubon' }) });
    await run([...paid, ...cancelled]);
    expect(paid[0]?.order).toMatchObject({ giftCardAmount: 10, chargedAmount: 0 });
    expect(cancelled[0]?.order).toMatchObject({
      totalAmount: 0,
      giftCardAmount: 0,
      chargedAmount: 0,
    });
  });

  it('only fetches what an earlier export did not read', async () => {
    const pages = {
      'item_id=1': itemPage({ invoiceIds: ['11'] }),
      'details/11': invoicePage('11', '€ 10,00', [
        paymentEvent('Betaald met Bancontact', '- € 10,00', '3 maart 2026'),
      ]),
    };
    const requests = (mock: ReturnType<typeof vi.fn>): string[] =>
      mock.mock.calls.map(([url]) => String(url).split('/').at(-1) ?? '');

    stubPages(pages);
    await run(scrape([{ id: '1' }]));

    const withTransactions = scrape([{ id: '1' }]);
    const second = stubPages(pages);
    expect(await run(withTransactions, { includeTransactions: true })).toBe(0);
    expect(requests(second)).toEqual(['11']);
    expect(withTransactions[0]?.order).toMatchObject({
      recipientCityPostal: 'Gent',
      transactions: [{ date: '2026-03-03', amount: 10, currency: 'EUR' }],
    });

    // A PDF needs a new signed link. A failed download is tried again, a finished one is not.
    const third = stubPages(pages);
    const failing = vi.fn(async () => false);
    expect(await run(scrape([{ id: '1' }]), { downloadInvoices: true }, failing)).toBe(1);
    expect(requests(third)).toEqual(['11']);
    const working = vi.fn(async () => true);
    await run(scrape([{ id: '1' }]), { downloadInvoices: true }, working);
    await run(scrape([{ id: '1' }]), { downloadInvoices: true }, working);
    expect(working).toHaveBeenCalledTimes(1);
    expect([...storage.values()].join()).not.toContain('sig=');
  });

  it('reads the pages again after the saved data is cleared, but keeps the settings', async () => {
    const fetchMock = stubPages({ 'item_id=1': itemPage() });
    storage.set('includeDetails', 'true');
    await run(scrape([{ id: '1' }]));
    await clearSavedData();
    await run(scrape([{ id: '1' }]));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(storage.get('includeDetails')).toBe('true');
  });

  it('keeps finished pages when the export is stopped', async () => {
    const fetchMock = stubPages({ 'item_id=1': itemPage(), 'item_id=2': itemPage() });
    const controller = new AbortController();
    const stopped = expect(
      addOrderDetails(
        scrape([{ id: '1' }, { id: '2' }]),
        { includeTransactions: false, downloadInvoices: false },
        controller.signal,
        (current) => current === 2 && controller.abort(),
        async () => true
      )
    ).rejects.toMatchObject({ name: 'AbortError' });
    await vi.runAllTimersAsync();
    await stopped;
    expect(await run(scrape([{ id: '1' }, { id: '2' }]))).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('retries a rate limit and respects Retry-After', async () => {
    const scraped = scrape([{ id: '1' }]);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('', { status: 429, headers: { 'Retry-After': '60' } }))
      .mockResolvedValueOnce(new Response(itemPage()));
    vi.stubGlobal('fetch', fetchMock);
    const result = addOrderDetails(
      scraped,
      { includeTransactions: false, downloadInvoices: false },
      signal(),
      () => {},
      async () => true
    );
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.runAllTimersAsync();
    expect(await result).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('sends no more requests after access is refused', async () => {
    const fetchMock = stubPages({ 'item_id=1': 403 });
    expect(await run(scrape([{ id: '1' }, { id: '2' }, { id: '3' }]))).toBe(3);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('sends no more requests after three unreadable pages in a row', async () => {
    const pages = ['1', '2', '3', '4', '5'].map((id) => [`item_id=${id}`, '<h1>Inloggen</h1>']);
    const fetchMock = stubPages(Object.fromEntries(pages));
    expect(await run(scrape(['1', '2', '3', '4', '5'].map((id) => ({ id }))))).toBe(5);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
