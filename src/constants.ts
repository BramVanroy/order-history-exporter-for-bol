/** Folder inside the browser's Downloads directory that receives the invoice PDFs. */
export const INVOICE_DOWNLOAD_SUBFOLDER = 'bol-invoices';

/**
 * Key in `storage.session` with the id of the tab that hid Chrome's download UI, so that the
 * background script can restore the UI if that tab disappears during an export.
 */
export const DOWNLOADS_UI_OWNER_KEY = 'bolExporterDownloadsUiOwnerTab';
