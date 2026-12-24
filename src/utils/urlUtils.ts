/** Check if a URL is the Dutch-language order overview on bol.com (Belgium or the Netherlands). */
export function isOrderOverviewPage(url: string): boolean {
  return /^https:\/\/www\.bol\.com\/(?:be|nl)\/nl\/account\/bestellingen\/overzicht(?:[/?#]|$)/.test(
    url
  );
}

/** Extract the product id from a bol.com product URL such as "/be/nl/p/some-title/9300000000000001/". */
export function extractProductId(url: string): string {
  return url.match(/\/p\/[^/]+\/(\d+)/)?.[1] ?? '';
}

/**
 * Build the file name of an invoice PDF, relative to the Downloads directory.
 *
 * Example: "bol-invoices/C000000001.pdf", or "bol-invoices/C000000001_2.pdf" for the second of
 * several invoices.
 */
export function buildInvoiceFileName(
  subfolder: string,
  orderId: string,
  index: number,
  total: number
): string {
  const safeOrderId = orderId.replace(/[^\w-]/g, '_');
  return `${subfolder}/${safeOrderId}${total > 1 ? `_${index + 1}` : ''}.pdf`;
}
