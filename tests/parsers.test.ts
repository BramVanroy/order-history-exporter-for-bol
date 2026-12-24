// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://www.bol.com/be/nl/account/bestellingen/overzicht/" }
import { describe, expect, it } from 'vitest';
import { parseInvoice, parseItemDetails, parseOverview } from '../src/content/parsers';
import { invoicePage, itemPage, overviewOrder, overviewPage, paymentEvent } from './fixtures';

const parse = (html: string): Document => new DOMParser().parseFromString(html, 'text/html');

describe('parseOverview', () => {
  it('reads an order with several items', () => {
    const [scraped] = parseOverview(
      parse(
        overviewPage([
          overviewOrder('C000000001', '3 maart 2026', [
            { id: '1', title: 'Boek &amp; kaft', description: '2 x €&nbsp;11,11' },
            {
              id: '2',
              title: 'Televisie',
              description: '1 x €&nbsp;1.234,56',
              status: 'Verzonden',
            },
          ]),
        ])
      )
    );

    expect(scraped?.order).toMatchObject({
      orderId: 'C000000001',
      orderDate: '2026-03-03',
      totalAmount: 1256.78,
      currency: 'EUR',
      orderStatus: 'Bezorgd; Verzonden',
      detailsUrl:
        'https://www.bol.com/be/nl/account/bestellingen/details/C000000001/?order_item_id=1',
      chargedAmount: null,
    });
    expect(scraped?.order.items).toMatchObject([
      { title: 'Boek & kaft', quantity: 2, price: 11.11 },
      { title: 'Televisie', quantity: 1, price: 1234.56 },
    ]);
  });

  it('leaves cancelled items out of the total', () => {
    const [scraped] = parseOverview(
      parse(
        overviewPage([
          overviewOrder('C000000001', '3 maart 2026', [
            { id: '1' },
            { id: '2', status: 'Geannuleerd' },
          ]),
        ])
      )
    );
    expect(scraped?.order.totalAmount).toBe(10);
    expect(scraped?.order.items).toHaveLength(2);
    expect(scraped?.itemPages.map((page) => page.isCancelled)).toEqual([false, true]);
  });
});

describe('parseItemDetails', () => {
  it('reads the product, date, address and invoices', () => {
    expect(parseItemDetails(parse(itemPage({ invoiceIds: ['11', '11'] })))).toEqual({
      asin: '9300000000000001',
      itemUrl: 'https://www.bol.com/be/nl/p/boek/9300000000000001/',
      orderDate: '2026-03-03',
      street: 'Kerkstraat 1',
      city: 'Gent',
      isPaidWithGiftCard: false,
      invoiceUrls: ['https://www.bol.com/be/nl/account/facturen/details/11'],
    });
  });

  it.each([
    ['Jouw bezorgadres Kerkstraat 1, bus 2, Gent', 'Kerkstraat 1, bus 2', 'Gent'],
    ['Bezorgd op tijd, bedankt', '', ''],
    ['Bezorgd', '', ''],
  ])('reads the address from "%s"', (addressLine, street, city) => {
    expect(parseItemDetails(parse(itemPage({ addressLine })))).toMatchObject({ street, city });
  });

  it.each([
    ['Je hebt betaald met cadeaubon', true],
    ['Je hebt betaald met cadeaubon en Bancontact', false],
  ])('"%s" is fully paid with a gift card: %s', (payment, expected) => {
    expect(parseItemDetails(parse(itemPage({ payment })))?.isPaidWithGiftCard).toBe(expected);
  });

  it('returns null for a page without a product', () => {
    expect(parseItemDetails(parse('<h1>Inloggen</h1>'))).toBeNull();
  });
});

describe('parseInvoice', () => {
  it('reads the total, the signed payments and the PDF link', () => {
    const html = invoicePage('11', '€&nbsp;30,00', [
      paymentEvent('Betaald met cadeaubon', '- €&nbsp;10,00', '1 maart 2026'),
      paymentEvent('Betaald met Bancontact', '- €&nbsp;20,00', '2 maart 2026'),
      paymentEvent('Terugbetaald', '€&nbsp;5,00', '9 maart 2026'),
    ]);
    expect(parseInvoice(parse(html))).toEqual({
      total: 30,
      payments: [
        { date: '2026-03-01', amount: 10, isGiftCard: true },
        { date: '2026-03-02', amount: 20, isGiftCard: false },
        { date: '2026-03-09', amount: -5, isGiftCard: false },
      ],
      pdfUrl: 'https://www.bol.com/downloads/invoices/files/11?sig=abc',
    });
  });

  it('ignores a PDF link to another site', () => {
    const html = invoicePage('11', '€ 10,00', []).replace('www.bol.com', 'www.example.com');
    expect(parseInvoice(parse(html))?.pdfUrl).toBe('');
  });

  it('returns null for a page without an invoice total', () => {
    expect(parseInvoice(parse('<h1>Inloggen</h1>'))).toBeNull();
  });
});
