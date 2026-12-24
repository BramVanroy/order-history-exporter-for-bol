import { addMessageListener, extensionApi, getMessage } from '../browserApi';
import { clearSavedData } from '../savedData';
import type { ContentMessage, ExportStatus, RuntimeMessage } from '../types';
import { toIsoDate } from '../utils/dateUtils';
import { isOrderOverviewPage } from '../utils/urlUtils';

const CHECKBOX_DEFAULTS = {
  includeDetails: true,
  includeTransactions: false,
  downloadInvoices: false,
};

function getElement<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

function getSelectedValue(name: string): string {
  return document.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)?.value ?? '';
}

function showStatus(status: ExportStatus): void {
  const isRunning = status.state === 'running';
  getElement('settings-section').classList.toggle('hidden', isRunning);
  getElement('saved-data-section').classList.toggle('hidden', isRunning);
  getElement('exportBtn').classList.toggle('hidden', isRunning);
  getElement('stopBtn').classList.toggle('hidden', !isRunning);
  getElement('progress-section').classList.toggle('hidden', !isRunning);
  getElement('progressFill').style.width = `${status.percent}%`;
  getElement('progressText').textContent = status.message;

  const statusMessage = getElement('status-message');
  statusMessage.textContent = isRunning ? getMessage('keepTabOpen') : status.message;
  statusMessage.className = `status-message ${isRunning ? 'info' : status.state}`;
  statusMessage.classList.toggle('hidden', status.state === 'idle');
}

function showError(messageKey: string): void {
  showStatus({ state: 'error', percent: 0, message: getMessage(messageKey) });
}

async function restoreCheckboxes(): Promise<void> {
  const stored = await extensionApi.storage.local.get(CHECKBOX_DEFAULTS);
  for (const id of Object.keys(CHECKBOX_DEFAULTS)) {
    const checkbox = getElement<HTMLInputElement>(id);
    checkbox.checked = stored[id] === true;
    checkbox.addEventListener('change', () => {
      void extensionApi.storage.local.set({ [id]: checkbox.checked });
    });
  }
}

/** Stop the exports in all bol.com tabs, because a running export keeps saving pages. */
async function stopAllExports(): Promise<void> {
  const message: ContentMessage = { action: 'stopExport' };
  const tabs = await extensionApi.tabs.query({ url: 'https://www.bol.com/*' });
  await Promise.all(
    tabs.map(({ id }) =>
      // Tabs without the content script do not answer.
      id === undefined ? undefined : extensionApi.tabs.sendMessage(id, message).catch(() => {})
    )
  );
}

/** Clear the saved data on the second click, because reading it again can take hours. */
function setUpClearButton(): void {
  const button = getElement('clearBtn');
  let isConfirming = false;
  button.addEventListener('click', () => {
    if (!isConfirming) {
      isConfirming = true;
      button.textContent = getMessage('clearSavedDataConfirm');
      return;
    }
    isConfirming = false;
    button.textContent = getMessage('clearSavedData');
    stopAllExports()
      .then(clearSavedData)
      .then(
        () => showStatus({ state: 'success', percent: 0, message: getMessage('savedDataCleared') }),
        (error: unknown) => {
          console.error('[Bol Exporter] Could not clear the saved data:', error);
          showError('clearSavedDataFailed');
        }
      );
  });
}

async function initialize(): Promise<void> {
  document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((element) => {
    element.textContent = getMessage(element.dataset['i18n'] ?? '');
  });

  setUpClearButton();

  const [tab] = await extensionApi.tabs.query({ active: true, currentWindow: true });
  const tabId = tab?.id;
  if (tabId === undefined || !isOrderOverviewPage(tab?.url ?? '')) {
    getElement('wrong-page').classList.remove('hidden');
    return;
  }

  const sendToTab = async (message: ContentMessage): Promise<void> => {
    try {
      showStatus(await extensionApi.tabs.sendMessage(tabId, message));
    } catch (error) {
      console.error('[Bol Exporter] The order page did not respond:', error);
      showError('errorRefreshPage');
    }
  };

  const startDate = getElement<HTMLInputElement>('startDate');
  const endDate = getElement<HTMLInputElement>('endDate');
  const today = new Date();
  startDate.value = toIsoDate(new Date(today.getFullYear() - 1, today.getMonth(), today.getDate()));
  endDate.value = toIsoDate(today);

  document.querySelectorAll('input[name="exportRange"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      const isDateRange = getSelectedValue('exportRange') === 'dateRange';
      getElement('date-range-inputs').classList.toggle('hidden', !isDateRange);
    });
  });

  getElement('exportBtn').addEventListener('click', () => {
    const isDateRange = getSelectedValue('exportRange') === 'dateRange';
    if (isDateRange && (!startDate.value || !endDate.value)) {
      showError('errorSelectDates');
      return;
    }
    if (isDateRange && startDate.value > endDate.value) {
      showError('errorDateOrder');
      return;
    }
    void sendToTab({
      action: 'exportOrders',
      options: {
        format: getSelectedValue('exportFormat') === 'csv' ? 'csv' : 'json',
        startDate: isDateRange ? startDate.value : null,
        endDate: isDateRange ? endDate.value : null,
        includeDetails: getElement<HTMLInputElement>('includeDetails').checked,
        includeTransactions: getElement<HTMLInputElement>('includeTransactions').checked,
        downloadInvoices: getElement<HTMLInputElement>('downloadInvoices').checked,
      },
    });
  });
  getElement('stopBtn').addEventListener('click', () => void sendToTab({ action: 'stopExport' }));

  addMessageListener((message, sender) => {
    const update = message as RuntimeMessage;
    if (update.action === 'exportStatus' && sender.tab?.id === tabId) showStatus(update.status);
  });

  await restoreCheckboxes();
  getElement('main-content').classList.remove('hidden');
  await sendToTab({ action: 'getExportStatus' });
}

void initialize();
