import type { Order } from '../types';

/**
 * Escape a value for CSV format.
 *
 * Text that a spreadsheet could read as a formula gets an apostrophe in front, because sellers
 * choose the product titles. This also applies after a semicolon, which is the column separator of
 * Excel in Dutch. Example: "=1+1" becomes "'=1+1". Numbers such as "-5 | 10" stay unchanged.
 */
export function escapeCSVValue(value: string | number | null | undefined): string {
  if (value === undefined || value === null) return '';
  let str = String(value);
  if (!/^[-\d.| ]+$/.test(str)) {
    str = str.replace(/(^|[;\t\r\n])([\s"]*)(?=[=+\-@])/g, "$1$2'");
  }
  if (/[,"\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Convert orders to CSV with one row per item. An order without items gets one row.
 *
 * Values that belong to the whole order, such as the recipient and the charged amount, are only
 * written on the first row of the order, so that a column can be summed.
 *
 * @param orders - Orders to convert
 * @param getHeader - Returns the localized column name for a message key
 * @param includeTransactions - Whether to add the transaction date and amount columns
 */
export function convertOrdersToCSV(
  orders: Order[],
  getHeader: (key: string) => string,
  includeTransactions: boolean
): string {
  const headers = [
    'csvHeaderOrderId',
    'csvHeaderOrderDate',
    'csvHeaderTotalAmount',
    'csvHeaderCurrency',
    'csvHeaderTotalSavings',
    'csvHeaderStatus',
    'csvHeaderItemTitle',
    'csvHeaderItemAsin',
    'csvHeaderItemQuantity',
    'csvHeaderItemPrice',
    'csvHeaderItemDiscount',
    'csvHeaderPromotions',
    'csvHeaderItemUrl',
    'csvHeaderDetailsUrl',
    'csvHeaderRecipientName',
    'csvHeaderRecipientStreet',
    'csvHeaderRecipientCityPostal',
    'csvHeaderRecipientCountry',
    'csvHeaderChargedAmount',
    'csvHeaderGiftCardAmount',
    ...(includeTransactions ? ['csvHeaderTransactionDates', 'csvHeaderTransactionAmounts'] : []),
  ];
  const rows = [headers.map((key) => escapeCSVValue(getHeader(key)))];

  for (const order of orders) {
    const transactions = order.transactions ?? [];
    const items = order.items.length > 0 ? order.items : [undefined];
    items.forEach((item, index) => {
      const onFirstRow = <T>(value: T): T | undefined => (index === 0 ? value : undefined);
      const values = [
        order.orderId,
        order.orderDate,
        order.totalAmount,
        order.currency,
        onFirstRow(order.totalSavings),
        order.orderStatus,
        item?.title,
        item?.asin,
        item?.quantity,
        item?.price,
        item?.discount,
        onFirstRow(order.promotions.map((p) => `${p.description}: €${p.amount}`).join('; ')),
        item?.itemUrl,
        order.detailsUrl,
        onFirstRow(order.recipientName),
        onFirstRow(order.recipientStreet),
        onFirstRow(order.recipientCityPostal),
        onFirstRow(order.recipientCountry),
        onFirstRow(order.chargedAmount),
        onFirstRow(order.giftCardAmount),
      ];
      if (includeTransactions) {
        values.push(
          onFirstRow(transactions.map((transaction) => transaction.date).join(' | ')),
          onFirstRow(transactions.map((transaction) => transaction.amount).join(' | '))
        );
      }
      rows.push(values.map(escapeCSVValue));
    });
  }

  return rows.map((row) => row.join(',')).join('\n');
}
