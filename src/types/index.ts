interface OrderItem {
  title: string;
  /** Bol.com product id, e.g. "9300000000000001". The key name matches the Amazon exporter. */
  asin: string;
  quantity: number;
  price: number;
  discount: number;
  itemUrl: string;
}

interface Transaction {
  date: string;
  /** Positive for a charge, negative for a refund. */
  amount: number;
  currency: string;
}

interface Promotion {
  description: string;
  amount: number;
}

export interface Order {
  orderId: string;
  orderDate: string;
  /** Sum of the invoices if all were read, otherwise the sum of the items that are not cancelled. */
  totalAmount: number;
  currency: string;
  items: OrderItem[];
  orderStatus: string;
  detailsUrl: string;
  promotions: Promotion[];
  totalSavings: number;
  recipientName: string;
  recipientStreet: string;
  recipientCityPostal: string;
  recipientCountry: string;
  /** Amount charged to a payment method other than a gift card, or null if unknown. */
  chargedAmount: number | null;
  giftCardAmount: number;
  transactions?: Transaction[];
}

export interface ExportOptions {
  format: 'json' | 'csv';
  /** First order date to include (YYYY-MM-DD), or null for no lower limit. */
  startDate: string | null;
  /** Last order date to include (YYYY-MM-DD), or null for no upper limit. */
  endDate: string | null;
  includeDetails: boolean;
  includeTransactions: boolean;
  downloadInvoices: boolean;
}

export interface ExportStatus {
  state: 'idle' | 'running' | 'success' | 'warning' | 'error' | 'stopped';
  percent: number;
  message: string;
}

export interface DownloadFileData {
  content: string;
  fileName: string;
  mimeType: string;
}

interface DownloadUrlData {
  url: string;
  fileName: string;
}

export interface DownloadResponse {
  success: boolean;
  error?: string;
}

/** Messages sent from the popup to the content script. */
export type ContentMessage =
  | { action: 'exportOrders'; options: ExportOptions }
  | { action: 'getExportStatus' }
  | { action: 'stopExport' };

/** Messages sent from the content script to the background script and the popup. */
export type RuntimeMessage =
  | { action: 'downloadFile'; data: DownloadFileData }
  | { action: 'downloadUrl'; data: DownloadUrlData }
  | { action: 'setDownloadsUIEnabled'; enabled: boolean }
  | { action: 'exportStatus'; status: ExportStatus };
