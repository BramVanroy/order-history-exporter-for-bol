import { addMessageListener, extensionApi } from '../browserApi';
import { DOWNLOADS_UI_OWNER_KEY } from '../constants';
import type { DownloadFileData, DownloadResponse, RuntimeMessage } from '../types';
import { createDownloadsUiGuard } from '../utils/downloadsUiGuard';

const DOWNLOAD_TIMEOUT_MS = 30_000;

const downloadsUiGuard = createDownloadsUiGuard({
  /** Toggle Chrome's download UI. Firefox does not have this API. */
  async setUiEnabled(enabled) {
    const api = extensionApi.downloads as typeof extensionApi.downloads & {
      setUiOptions?: (options: { enabled: boolean }) => Promise<void>;
    };
    await api.setUiOptions?.({ enabled });
  },
  async getOwnerTabId() {
    const stored = await extensionApi.storage.session.get(DOWNLOADS_UI_OWNER_KEY);
    const tabId = stored[DOWNLOADS_UI_OWNER_KEY];
    return typeof tabId === 'number' ? tabId : undefined;
  },
  async setOwnerTabId(tabId) {
    if (tabId === undefined) {
      await extensionApi.storage.session.remove(DOWNLOADS_UI_OWNER_KEY);
    } else {
      await extensionApi.storage.session.set({ [DOWNLOADS_UI_OWNER_KEY]: tabId });
    }
  },
});

function restoreDownloadsUi(tabId: number): void {
  downloadsUiGuard.handleTabGone(tabId).catch((error: unknown) => {
    console.warn('[Bol Exporter] Failed to restore the downloads UI:', error);
  });
}

extensionApi.tabs.onRemoved.addListener(restoreDownloadsUi);
extensionApi.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'loading') restoreDownloadsUi(tabId);
});

async function downloadFile({ content, fileName, mimeType }: DownloadFileData): Promise<void> {
  // Chrome's service worker has no object URLs, so it needs a data URL.
  if (!URL.createObjectURL) {
    const binary = Array.from(new TextEncoder().encode(content), (byte) =>
      String.fromCharCode(byte)
    ).join('');
    const url = `data:${mimeType};base64,${btoa(binary)}`;
    await extensionApi.downloads.download({ url, filename: fileName });
    return;
  }
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  await extensionApi.downloads.download({ url, filename: fileName });
}

/** Resolve when a download is complete. Rejects when it fails or takes longer than 30 seconds. */
function waitForDownload(id: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const check = async (): Promise<void> => {
      const [download] = await extensionApi.downloads.search({ id });
      if (download?.state === 'complete') finish(resolve);
      if (download?.state === 'interrupted') finish(() => reject(new Error(download.error)));
    };
    const onChanged = (delta: { id: number }): void => {
      if (delta.id === id) check().catch(reject);
    };
    const finish = (settle: () => void): void => {
      clearTimeout(timer);
      extensionApi.downloads.onChanged.removeListener(onChanged);
      settle();
    };
    const timer = setTimeout(
      () => finish(() => reject(new Error('The download timed out'))),
      DOWNLOAD_TIMEOUT_MS
    );
    extensionApi.downloads.onChanged.addListener(onChanged);
    // The download can be complete before the listener is added.
    check().catch(reject);
  });
}

async function handleMessage(message: RuntimeMessage, tabId: number | undefined): Promise<void> {
  switch (message.action) {
    case 'downloadFile':
      return downloadFile(message.data);
    case 'downloadUrl':
      return waitForDownload(
        await extensionApi.downloads.download({
          url: message.data.url,
          filename: message.data.fileName,
          conflictAction: 'uniquify',
        })
      );
    case 'setDownloadsUIEnabled':
      return message.enabled ? downloadsUiGuard.restore() : downloadsUiGuard.suppress(tabId);
  }
}

addMessageListener((message, sender, sendResponse) => {
  const request = message as RuntimeMessage;
  if (request.action === 'exportStatus') return;

  const respond = sendResponse as (response: DownloadResponse) => void;
  handleMessage(request, sender.tab?.id).then(
    () => respond({ success: true }),
    (error: unknown) => respond({ success: false, error: String(error) })
  );
  // Keeps the message channel open until the asynchronous response is sent.
  return true;
});
