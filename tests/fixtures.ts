/** Synthetic pages with the same structure and attributes as the pages on bol.com. */

export interface ItemFixture {
  id: string;
  title?: string;
  description?: string;
  status?: string;
}

export function overviewOrder(orderId: string, date: string, items: ItemFixture[]): string {
  const cards = items.map(
    ({ id, title = 'Boek', description = '1 x €&nbsp;10,00', status = 'Bezorgd' }) => `
      <a href="/be/nl/account/bestellingen/details/${orderId}/?order_item_id=${id}"
         data-testid="order-overview-card-${id}">
        <img data-testid="order-overview-card-image">
        <h2 data-testid="order-overview-card-product-title">${title}</h2>
        <p data-testid="order-overview-card-description">${description}</p>
        <span data-testid="order-overview-card-status">${status}</span>
      </a>`
  );
  return `<div role="listitem">
    <h2 id="order-short-desc-${orderId}">${date} - Bestelnummer ${orderId}</h2>${cards.join('')}
  </div>`;
}

export function overviewPage(orders: string[], hasMore = false): string {
  return `<div role="list" data-testid="order-overview-list-container">${orders.join('')}</div>
    ${hasMore ? '<button data-testid="show-more-button">Toon meer</button>' : ''}`;
}

export function itemPage({
  productId = '9300000000000001',
  date = '3 maart 2026',
  addressLine = 'Bezorgd op Kerkstraat 1, Gent',
  payment = 'Je hebt betaald met Bancontact',
  invoiceIds = [] as string[],
} = {}): string {
  return `<div>
    <span>Besteld op<!-- --> <!-- -->${date}</span>
    <div data-testid="product-information"><a href="/be/nl/p/boek/${productId}/">Boek</a></div>
    <div data-testid="status-line">
      <span><span>Bezorgd</span></span><span><span>${addressLine}</span></span>
    </div>
    <span>${payment}</span>
    ${invoiceIds.map((id) => `<a href="/be/nl/account/facturen/details/${id}">Bekijk factuur</a>`).join('')}
  </div>`;
}

export function paymentEvent(label: string, amount: string, date: string): string {
  return `<li data-testid="timeline-event" data-type="PAYMENT_METHOD_EVENT">
    <p>${label}</p><p>${amount}</p><p>${date}</p></li>`;
}

export function invoicePage(id: string, total: string, events: string[]): string {
  return `<div>
    <p>Totaal:</p><p>${total}</p>
    <a href="https://www.bol.com/downloads/invoices/files/${id}?sig=abc" download="${id}.pdf">Factuur</a>
    <ol data-testid="invoice-time-line">
      <li data-type="START_EVENT"><p>Factuur gekregen</p><p>${total}</p><p>1 maart 2026</p></li>
      ${events.join('')}
    </ol>
  </div>`;
}
