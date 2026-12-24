import { addMessageListener, extensionApi, getMessage } from '../browserApi';
import { INVOICE_DOWNLOAD_SUBFOLDER } from '../constants';
import type {
  ContentMessage,
  DownloadResponse,
  ExportOptions,
  ExportStatus,
  Order,
  RuntimeMessage,
} from '../types';
import { convertOrdersToCSV } from '../utils/csvUtils';
import { toIsoDate } from '../utils/dateUtils';
import { buildInvoiceFileName } from '../utils/urlUtils';
import { addOrderDetails, collectOrders, OrderLoadingError } from './exporter';

let abortController: AbortController | null = null;
let status: ExportStatus = { state: 'idle', percent: 0, message: '' };

function sendToBackground(message: RuntimeMessage): Promise<DownloadResponse> {
  return extensionApi.runtime.sendMessage(message);
}

function reportStatus(state: ExportStatus['state'], percent: number, message: string): void {
  status = { state, percent, message };
  extensionApi.runtime.sendMessage({ action: 'exportStatus', status }).catch(() => {
    // The popup is closed. It asks for the current status when it opens again.
  });
}

async function downloadInvoice(
  orderId: string,
  index: number,
  count: number,
  url: string
): Promise<boolean> {
  const fileName = buildInvoiceFileName(INVOICE_DOWNLOAD_SUBFOLDER, orderId, index, count);
  const response = await sendToBackground({ action: 'downloadUrl', data: { url, fileName } });
  if (!response.success) console.warn('[Bol Exporter] Invoice download failed:', response.error);
  return response.success;
}

async function downloadOrders(orders: Order[], options: ExportOptions): Promise<void> {
  const isJson = options.format === 'json';
  const response = await sendToBackground({
    action: 'downloadFile',
    data: {
      content: isJson
        ? JSON.stringify(orders, null, 2)
        : convertOrdersToCSV(orders, getMessage, options.includeTransactions),
      fileName: `bol-orders-${toIsoDate(new Date())}.${options.format}`,
      mimeType: isJson ? 'application/json' : 'text/csv',
    },
  });
  if (!response.success) throw new Error(response.error);
}

async function runExport(options: ExportOptions, signal: AbortSignal): Promise<void> {
  reportStatus('running', 0, getMessage('preparingExport'));
  const scraped = await collectOrders(options.startDate, options.endDate, signal, (count) =>
    reportStatus('running', 5, getMessage('loadingOrders', [String(count)]))
  );
  if (scraped.length === 0) {
    reportStatus('error', 0, getMessage('errorNoOrders'));
    return;
  }

  const stopped = new Promise<false>((resolve) =>
    signal.addEventListener('abort', () => resolve(false), { once: true })
  );
  let failures = 0;
  if (options.includeDetails || options.includeTransactions || options.downloadInvoices) {
    if (options.downloadInvoices) {
      await sendToBackground({ action: 'setDownloadsUIEnabled', enabled: false });
    }
    try {
      failures = await addOrderDetails(
        scraped,
        options,
        signal,
        (current, total) =>
          reportStatus(
            'running',
            10 + (current / total) * 85,
            getMessage('fetchingDetails', [String(current), String(total)])
          ),
        (...invoice) => Promise.race([downloadInvoice(...invoice), stopped])
      );
    } finally {
      if (options.downloadInvoices) {
        await sendToBackground({ action: 'setDownloadsUIEnabled', enabled: true });
      }
    }
  }

  signal.throwIfAborted();
  await downloadOrders(
    scraped.map(({ order }) => order),
    options
  );
  if (failures > 0) {
    reportStatus(
      'warning',
      100,
      getMessage('exportIncomplete', [String(scraped.length), String(failures)])
    );
  } else {
    reportStatus('success', 100, getMessage('exportComplete', [String(scraped.length)]));
  }
}

async function startExport(options: ExportOptions): Promise<void> {
  const controller = new AbortController();
  abortController = controller;
  try {
    await runExport(options, controller.signal);
  } catch (error) {
    if (controller.signal.aborted) {
      reportStatus('stopped', 0, getMessage('exportStopped'));
    } else {
      console.error('[Bol Exporter] Export failed:', error);
      const key = error instanceof OrderLoadingError ? 'errorLoadingOrders' : 'exportFailed';
      reportStatus('error', 0, getMessage(key));
    }
  } finally {
    abortController = null;
  }
}

addMessageListener((message, _sender, sendResponse) => {
  const request = message as ContentMessage;
  if (request.action === 'exportOrders' && !abortController) {
    void startExport(request.options);
  } else if (request.action === 'stopExport') {
    abortController?.abort();
  }
  sendResponse(status);
});
