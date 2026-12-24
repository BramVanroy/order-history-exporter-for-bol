import type { Order } from '../types';
import { parseDutchDate } from '../utils/dateUtils';
import { parseEuroAmount, sumAmounts } from '../utils/priceUtils';
import { extractProductId } from '../utils/urlUtils';

const GIFT_CARD_PATTERN = /cadeau(?:bon|kaart)/i;

export interface ScrapedOrder {
  order: Order;
  /** Detail page and status of each item, in the same order as `order.items`. */
  itemPages: { url: string; isCancelled: boolean }[];
}

export interface ItemDetails {
  asin: string;
  itemUrl: string;
  orderDate: string;
  street: string;
  city: string;
  isPaidWithGiftCard: boolean;
  invoiceUrls: string[];
}

interface Payment {
  date: string;
  /** Positive for a charge, negative for a refund. */
  amount: number;
  isGiftCard: boolean;
}

export interface Invoice {
  total: number;
  payments: Payment[];
  pdfUrl: string;
}

function getText(element: Element | null | undefined): string {
  return (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * Resolve a link against the current page, because parsed pages have no base URL of their own.
 *
 * @returns The absolute URL, or an empty string if the link does not lead to www.bol.com
 */
function getUrl(link: Element | null | undefined): string {
  const href = link?.getAttribute('href');
  if (!href) return '';
  const url = new URL(href, window.location.href);
  return url.origin === 'https://www.bol.com' ? url.href : '';
}

/** Read the ids of all orders that are listed on the overview. */
export function getListedOrderIds(root: ParentNode): string[] {
  return [...root.querySelectorAll('h2[id^="order-short-desc-"]')].map((heading) =>
    heading.id.replace('order-short-desc-', '')
  );
}

/** Read all orders that are listed on the overview. */
export function parseOverview(root: ParentNode): ScrapedOrder[] {
  const listItems = root.querySelectorAll(
    '[data-testid="order-overview-list-container"] [role="listitem"]'
  );
  return [...listItems].flatMap((listItem) => {
    const orderId = getListedOrderIds(listItem)[0];
    if (!orderId) return [];

    const statuses: string[] = [];
    const itemPages: ScrapedOrder['itemPages'] = [];
    const items = [...listItem.querySelectorAll('a[data-testid^="order-overview-card-"]')].map(
      (card) => {
        const description = getText(
          card.querySelector('[data-testid="order-overview-card-description"]')
        );
        const status = getText(card.querySelector('[data-testid="order-overview-card-status"]'));
        statuses.push(status);
        itemPages.push({ url: getUrl(card), isCancelled: /geannuleerd/i.test(status) });
        return {
          title: getText(card.querySelector('[data-testid="order-overview-card-product-title"]')),
          asin: '',
          quantity: Number(description.match(/^(\d+)\s*[x×]/i)?.[1] ?? 1),
          price: parseEuroAmount(description) ?? 0,
          discount: 0,
          itemUrl: '',
        };
      }
    );

    return {
      order: {
        orderId,
        orderDate: parseDutchDate(getText(listItem.querySelector('h2'))),
        totalAmount: sumAmounts(
          items.map((item, index) =>
            itemPages[index]?.isCancelled ? 0 : item.quantity * item.price
          )
        ),
        currency: 'EUR',
        items,
        orderStatus: [...new Set(statuses.filter(Boolean))].join('; '),
        detailsUrl: itemPages[0]?.url ?? '',
        promotions: [],
        totalSavings: 0,
        recipientName: '',
        recipientStreet: '',
        recipientCityPostal: '',
        recipientCountry: '',
        chargedAmount: null,
        giftCardAmount: 0,
      },
      itemPages,
    };
  });
}

/**
 * Read the detail page of one order item.
 *
 * @returns The details, or null if the page is not an item page (for example a login page)
 */
export function parseItemDetails(doc: Document): ItemDetails | null {
  const itemUrl = getUrl(doc.querySelector('[data-testid="product-information"] a[href*="/p/"]'));
  if (!itemUrl) return null;

  const texts = [...doc.querySelectorAll('span')].map(getText);
  // The digit distinguishes "Bezorgd op Kerkstraat 1, Gent" from a text such as "Bezorgd op tijd, ...".
  const address = [...doc.querySelectorAll('[data-testid="status-line"] span')]
    .map((span) => getText(span).match(/(?:bezorgd op|bezorgadres) (.*\d.*), ([^,\d]+)$/i))
    .find(Boolean);

  return {
    asin: extractProductId(itemUrl),
    itemUrl,
    orderDate: parseDutchDate(texts.find((text) => text.startsWith('Besteld op')) ?? ''),
    street: address?.[1] ?? '',
    city: address?.[2] ?? '',
    isPaidWithGiftCard: texts.some((text) =>
      /^Je hebt betaald met cadeau(?:bon|kaart)(?:nen|en)?\.?$/i.test(text)
    ),
    invoiceUrls: [
      ...new Set(
        [...doc.querySelectorAll('a[href*="/account/facturen/details/"]')]
          .map((link) => getUrl(link))
          .filter(Boolean)
      ),
    ],
  };
}

/**
 * Read an invoice ("factuur") or payment overview ("betaaloverzicht").
 *
 * The timeline shows a payment with a minus sign ("- € 12,34"). An amount without a minus sign is
 * read as a refund.
 *
 * @returns The invoice, or null if the page has no invoice total
 */
export function parseInvoice(doc: Document): Invoice | null {
  const totalLabel = [...doc.querySelectorAll('p')].find((p) => getText(p) === 'Totaal:');
  const total = parseEuroAmount(getText(totalLabel?.nextElementSibling));
  if (total === null) return null;

  const payments = [...doc.querySelectorAll('[data-type="PAYMENT_METHOD_EVENT"]')].flatMap(
    (event): Payment[] => {
      const texts = [...event.querySelectorAll('p')].map(getText);
      const amountText = texts.find((text) => text.includes('€')) ?? '';
      const amount = parseEuroAmount(amountText);
      if (!amount) return [];
      return [
        {
          date: texts.map((text) => parseDutchDate(text)).find(Boolean) ?? '',
          amount: /^[-−–]/.test(amountText) ? amount : -amount,
          isGiftCard: GIFT_CARD_PATTERN.test(texts[0] ?? ''),
        },
      ];
    }
  );

  return {
    total,
    payments,
    pdfUrl: getUrl(doc.querySelector('a[download][href*="/downloads/invoices/"]')),
  };
}
