<img src="assets/icons/icon-96.png" alt="Order History Exporter for Bol" width="80">

# Order History Exporter for Bol

[![License: Unlicense](https://img.shields.io/badge/License-Unlicense-blue.svg)](LICENSE)

> [!CAUTION]
> Read this before you use the extension.
>
> 1. This project is heavily based on prior work: [Order History Exporter for Amazon](https://github.com/Xenolphthalein/order-history-exporter-for-amazon) by [Xenolphthalein](https://github.com/Xenolphthalein) and its contributors. The original idea, the project structure and the export format come from that project.
> 2. This version is vibe-coded. An AI wrote almost all of the changes for bol.com, and no professional has audited the code.
> 3. There are NO guarantees of any kind: not for safety, privacy, security, robustness, or the correctness and completeness of the exported data. The authors accept no liability for any damage, data loss, privacy breach, problem with your bol.com account or other consequence. You use this extension entirely at your own risk.
>
> If you do not accept this, do not use the extension. The legal text is in the [license](LICENSE).

This browser extension exports your bol.com order history to JSON or CSV. It works in Chromium-based browsers such as Chrome and Edge, and there is also a build for Firefox.

This is an unofficial project. It is not affiliated with, supported by or approved by bol.com. You are responsible for checking that your use is allowed by the terms of bol.com.

## Contents

- [Features](#features)
- [Installation](#installation)
- [Usage](#usage)
- [Continue an earlier export](#continue-an-earlier-export)
- [Exported data](#exported-data)
- [Privacy and permissions](#privacy-and-permissions)
- [Known limitations](#known-limitations)
- [Troubleshooting](#troubleshooting)
- [Development](#development)
- [Contributing](#contributing)
- [License and credits](#license-and-credits)

## Features

- Export all orders, or only the orders in a date range.
- Add product ids, links and the delivery address.
- Add payments, refunds and invoice totals.
- Download the invoice PDFs.
- Stop a running export at any time and continue later.

The extension works on the Dutch-language order pages of Belgium (`bol.com/be/nl`) and the Netherlands (`bol.com/nl/nl`). Its own texts are available in Dutch, English and French, and follow the language of your browser.

## Installation

The extension is only available as a download on GitHub. It is not in the Chrome Web Store, Edge Add-ons or Firefox Add-ons.

### Chrome, Edge and other Chromium-based browsers

1. Open the [latest release](https://github.com/BramVanroy/order-history-exporter-for-bol/releases/latest) and download the file that ends in `-chrome.zip` under "Assets". The "Source code" files do not contain a working extension.
2. Unzip the file into a folder that you will keep, for example `Documents/bol-exporter`. The browser loads the extension from this folder, so do not move or delete it.
3. Open `chrome://extensions` in Chrome or `edge://extensions` in Edge.
4. Enable "Developer mode".
5. Click "Load unpacked" and select the folder that contains the file `manifest.json`.

The browser can show a warning about extensions in developer mode, because the extension does not come from a store.

### Firefox

You need Firefox 142 or later. The extension is not signed by Mozilla, so Firefox can only load it temporarily and removes it when it closes.

1. Download the file that ends in `-firefox.zip` from the [latest release](https://github.com/BramVanroy/order-history-exporter-for-bol/releases/latest) and unzip it.
2. Open `about:debugging` and click "This Firefox".
3. Click "Load Temporary Add-on" and select the file `manifest.json` in the unzipped folder.

Repeat steps 2 and 3 after each restart of Firefox. The saved progress of earlier exports can be lost when Firefox removes the extension.

### Update to a new version

The extension does not update itself. To hear about new versions, click "Watch" > "Custom" > "Releases" on the GitHub page.

1. Download the new zip file.
2. Delete the files in the folder of the extension and unzip the new files into the same folder. In a different folder, the browser treats it as a new extension without your saved progress.
3. Click the reload button of the extension on the extensions page.
4. Refresh the bol.com tab.

### Build from the source code

You need [Git](https://git-scm.com/) and [Node.js](https://nodejs.org/) 22.22.2 or later in the 22.x series, or 24.15 or later in the 24.x series.

```bash
git clone https://github.com/BramVanroy/order-history-exporter-for-bol.git
cd order-history-exporter-for-bol
npm install
npm run build
```

Then load the folder `dist/chrome`, or the file `dist/firefox/manifest.json`, in the same way as above. To update, run `git pull`, `npm install` and `npm run build`, and reload the extension.

## Usage

1. Log in on bol.com and open your [order overview](https://www.bol.com/be/nl/account/bestellingen/overzicht/).
2. Click the extension icon and choose the date range, the file format and the options from the table below.
3. Click "Export orders" and keep the bol.com tab open. You can close the popup and open it again to see the progress or to stop.

The file is saved in your Downloads folder with the date of the export in its name, for example `bol-orders-2026-01-31.json`.

| Option | Extra pages | Adds |
|--------|-------------|------|
| Include item details (on by default) | One per item | `asin`, `itemUrl`, delivery address and gift card payments |
| Include transaction details | One per item and one per invoice | The item details, `transactions`, invoice totals and payment amounts |
| Download invoice PDFs | One per item and one per invoice | The item details, invoice totals, payment amounts, and the PDFs in the `bol-invoices` folder |

Without these options, the export contains only the data from the order overview: order number, date, status, titles, quantities and prices.

If you search in the order overview before you start, only the orders in the search results are exported.

### Duration

The extension opens one page at a time and waits 1.5 to 4 seconds (chosen at random) before each page, to keep the load on bol.com low. It waits in the same way before each click on "Toon meer" ("Show more"), which loads five orders. The loading time of the pages comes on top of that.

For example, a first export of 100 orders with one item each takes at least:

- About 1 minute to load the list (20 clicks).
- 4 to 5 minutes more with item details (100 pages).
- 4 to 5 minutes more with transaction details or PDFs, if each order has one invoice (100 pages).

If bol.com limits the number of requests or has a temporary problem, the extension waits and tries a page up to three times. It stops asking when bol.com refuses access or when three pages in a row cannot be read. It then exports what it has and shows how many pages or invoices are missing.

## Continue an earlier export

The extension saves the order list and every page it reads in the local storage of the browser. After a stop, a closed tab or an error, start the export again and it continues with the pages that are missing.

You can also turn on an option later. For example, if you exported the item details before and now turn on "Include transaction details", the extension opens the invoice pages and uses the saved item pages. It always writes a new, complete file, and it does not read or change earlier export files.

- The order list has to load completely once. If that first load is interrupted, it starts again from the newest order. Later exports only load the list until it reaches orders that were saved before.
- Saved data is used if it is less than a day old, or if it was saved at least 60 days after the order. Other pages are read again, because a delivery, return or refund can still change them. A refund after those 60 days is only found after you clear the saved data.
- An invoice PDF is downloaded once. To download the PDFs again, clear the saved data first.

To delete the saved data, click "Clear saved data" in the popup and click again to confirm. This works on any page, also when you are logged out, and it stops running exports. Your export files and the settings of the popup are not deleted.

## Exported data

The field names and columns are the same as in the Amazon exporter. Fields that bol.com does not show are kept, but they are always empty or 0.

### JSON format

The file is a list of orders. This is an example with invented data:

```json
[
  {
    "orderId": "C000000001",
    "orderDate": "2026-01-15",
    "totalAmount": 25,
    "currency": "EUR",
    "items": [
      {
        "title": "Example book",
        "asin": "9300000000000001",
        "quantity": 2,
        "price": 10,
        "discount": 0,
        "itemUrl": "https://www.bol.com/be/nl/p/example-book/9300000000000001/"
      }
    ],
    "orderStatus": "Bezorgd",
    "detailsUrl": "https://www.bol.com/be/nl/account/bestellingen/details/C000000001/?order_item_id=1",
    "promotions": [],
    "totalSavings": 0,
    "recipientName": "",
    "recipientStreet": "Kerkstraat 1",
    "recipientCityPostal": "Gent",
    "recipientCountry": "",
    "chargedAmount": 20,
    "giftCardAmount": 5,
    "transactions": [
      {
        "date": "2026-01-18",
        "amount": 20,
        "currency": "EUR"
      }
    ]
  }
]
```

Fields of an order:

| Field | Type | Meaning |
|-------|------|---------|
| `orderId` | string | Order number |
| `orderDate` | string | Order date as `YYYY-MM-DD`, or empty if it could not be read |
| `totalAmount` | number | Sum of the invoices if the extension read all invoices of the order. Otherwise the sum of quantity x price of the items that are not cancelled, without shipping costs or discounts |
| `currency` | string | Always `EUR` |
| `items` | array | Items of the order |
| `orderStatus` | string | All different statuses in the order, in Dutch, for example `Bezorgd; Geannuleerd` |
| `detailsUrl` | string | Page of the first item of the order |
| `promotions` | array | Always empty |
| `totalSavings` | number | Always 0 |
| `recipientName` | string | Always empty |
| `recipientStreet` | string | Street and house number of the delivery address. If items went to different addresses, only the first address |
| `recipientCityPostal` | string | City, without postal code |
| `recipientCountry` | string | Always empty |
| `chargedAmount` | number or null | Amount paid with a method other than a gift card, before refunds. `null` if the extension does not know it |
| `giftCardAmount` | number | Amount paid with a gift card, or 0 if the extension found no gift card payment |
| `transactions` | array | Payments and refunds, without gift card payments. Only present with "Include transaction details" |

Fields of an item:

| Field | Type | Meaning |
|-------|------|---------|
| `title` | string | Product title |
| `asin` | string | Product id of bol.com. The name comes from the Amazon exporter |
| `quantity` | number | Quantity |
| `price` | number | Price as shown in the order overview |
| `discount` | number | Always 0 |
| `itemUrl` | string | Product page |

Fields of a transaction:

| Field | Type | Meaning |
|-------|------|---------|
| `date` | string | Date as `YYYY-MM-DD` |
| `amount` | number | Positive for a charge, negative for a refund |
| `currency` | string | Always `EUR` |

### CSV format

The CSV file has one row per item and is separated by commas. The column names follow the language of your browser.

| Column (English) | JSON field | Rows |
|------------------|------------|------|
| Order ID | `orderId` | Every row |
| Order Date | `orderDate` | Every row |
| Total Amount | `totalAmount` | Every row |
| Currency | `currency` | Every row |
| Total Savings | `totalSavings` | First row of the order |
| Status | `orderStatus` | Every row |
| Item Title | `title` | Every row |
| Item ASIN | `asin` | Every row |
| Item Quantity | `quantity` | Every row |
| Item Price | `price` | Every row |
| Item Discount | `discount` | Every row |
| Promotions | `promotions` | First row of the order |
| Item URL | `itemUrl` | Every row |
| Details URL | `detailsUrl` | Every row |
| Recipient Name | `recipientName` | First row of the order |
| Recipient Street | `recipientStreet` | First row of the order |
| Recipient City / Postal | `recipientCityPostal` | First row of the order |
| Recipient Country | `recipientCountry` | First row of the order |
| Charged Amount | `chargedAmount` | First row of the order |
| Gift Card Amount | `giftCardAmount` | First row of the order |
| Transaction Dates | `date` of each transaction | First row of the order |
| Transaction Amounts | `amount` of each transaction | First row of the order |

- Total Amount is repeated on every row of an order. If you sum this column, orders with several items are counted more than once.
- The two transaction columns are only present with "Include transaction details". Several values are separated by ` | `, for example `2026-01-18 | 2026-01-30`.
- Text that a spreadsheet could read as a formula, for example a product title that starts with `=`, gets an apostrophe (`'`) in front.

### Invoice PDFs

The PDFs are saved in the `bol-invoices` folder inside your Downloads folder. The file name is the order number, for example `C000000001.pdf`. If an order has several invoices, they are numbered, for example `C000000001_1.pdf` and `C000000001_2.pdf`.

## Privacy and permissions

This section describes what the code is written to do. It is not a guarantee (see the top of this page).

- The extension only requests pages and PDFs from `www.bol.com`, with your own login session. It contains no analytics and sends no data to the authors.
- The saved data contains the orders and delivery addresses of every bol.com account that you export in this browser profile. It is not encrypted and does not expire. Anyone with access to your browser profile can read it. Delete it with "Clear saved data" or by removing the extension.
- The export files and PDFs contain personal data and are not encrypted. If your Downloads folder is synchronised with a cloud service, they are uploaded there too.
- The extension does not run in private windows, because the saved data would remain after the window is closed.

| Permission | Reason |
|------------|--------|
| Access to `www.bol.com` | Read the order, item and invoice pages |
| `downloads` | Save the export file and the PDFs |
| `downloads.ui` (Chromium only) | Hide the download bubble while many PDFs are downloaded |
| `storage` | Save the progress and the settings of the popup |

## Known limitations

- The extension reads the bol.com web pages. It can stop working, or read wrong values, when bol.com changes its site.
- The French-language pages of bol.com are not supported.
- Shipping costs and discounts are not exported separately. They are only part of `totalAmount` when all invoices could be read.
- How bol.com shows refunds on an invoice was not confirmed with a real example. Check negative amounts in `transactions` yourself.
- `price` is copied from the order overview and treated as the price of one unit. This was not confirmed for items with a quantity above 1.
- The automated tests use invented pages and do not contact bol.com.

Compare the export with your order overview before you use it for something important, such as your accounting.

## Troubleshooting

| Problem | What to do |
|---------|------------|
| "Open your order overview on bol.com to use this extension." | Open the Dutch-language order overview. Its address contains `/be/nl/account/bestellingen/overzicht` or `/nl/nl/account/bestellingen/overzicht` |
| "The page did not respond." | Refresh the order overview. This is needed after you install or reload the extension |
| "Bol.com stopped loading orders." | No file was saved. Refresh the page and try again later |
| "Exported ... orders, but ... pages or invoices could not be read." | Check that you are still logged in, wait a while and export again. Only the missing pages are read |
| The export starts from the beginning | The first load of the order list was interrupted, or the saved data was cleared |
| PDFs are missing after you deleted them | Click "Clear saved data" and export again |
| The CSV opens in one column | Excel uses the list separator of your system, which is `;` in Dutch. Import the file through "Data" > "From Text/CSV" and choose the comma as separator |

If the problem remains, [open an issue](https://github.com/BramVanroy/order-history-exporter-for-bol/issues). Issues are public, so do not add order numbers, addresses, export files or saved bol.com pages.

## Development

```bash
npm run build         # Type check, lint and build for both browsers
npm run build:chrome  # Build for Chromium-based browsers only
npm run build:firefox # Build for Firefox only
npm run typecheck     # Run the TypeScript type check
npm run test          # Run the tests
npm run lint          # Run ESLint
npm run format        # Format the code with Prettier
npm run format:check  # Check the formatting
npm run knip          # Find unused files, exports and dependencies
npm run bump -- minor # Update the version in all files (major, minor or bugfix)
```

The build output is in `dist/`. The `build:prod` commands create a smaller build without source maps. They set an environment variable in the syntax of Linux and macOS, so on Windows run them in WSL.

### How it works

| Part | Task |
|------|------|
| `src/popup/` | Shows the options and the progress, and sends the start and stop commands |
| `src/content/content.ts` | Runs in the bol.com tab and keeps the state of the export |
| `src/content/exporter.ts` | Loads the order list, reads the pages one at a time and combines the results |
| `src/content/parsers.ts` | Reads the data from the bol.com pages |
| `src/savedData.ts` | Saves the progress and decides which saved data can be used |
| `src/background/background.ts` | Downloads the files |
| `src/utils/` | Dates, prices, URLs, CSV and page requests |
| `src/_locales/` | Texts in Dutch, English and French |

An export has three steps:

1. Click "Toon meer" in the order overview until the date range is covered or the saved orders cover the rest.
2. Read the page of each item and, if needed, the pages of its invoices.
3. Convert the orders to JSON or CSV and send the result to the background script, which saves the file.

If bol.com changes its pages, the selectors in `src/content/parsers.ts` and the "show more" button in `src/content/exporter.ts` are the first places to check. More rules for the code are in [AGENTS.md](AGENTS.md).

### Releases

[Releases on GitHub](https://github.com/BramVanroy/order-history-exporter-for-bol/releases) are the only way in which this extension is published. Each release has a version number, a list of changes and one zip file per browser. GitHub Actions builds these files from the tagged source code.

To make a new release:

1. Run `npm run bump -- bugfix` (or `minor` or `major`) to update the version in `package.json`, `package-lock.json` and both manifests.
2. Commit the change and push it to `main`.
3. Create a tag with the same version and push it, for example `git tag v0.1.1` and `git push origin v0.1.1`.

The tag starts `.github/workflows/release.yml`. This workflow runs the checks and tests, builds the extension for both browsers, and creates the release with the zip files. It stops without a release if a check fails or if the tag does not match the version in the manifests. A tag with a suffix, such as `v0.2.0-beta.1`, creates a pre-release, which the "latest release" link skips.

## Contributing

Issues and pull requests are welcome.

- Use only invented data in code, tests, documentation, screenshots and issues. Never add a real order number, product id, address, amount or page of an account. If you save real pages to work with, put them in `info/` or `local-fixtures/`, which git ignores.
- Run `npm run lint`, `npm run format:check`, `npm run typecheck` and `npm run test` before you open a pull request. `npm install` installs a pre-commit hook that runs the first two.
- Add or change tests when the behaviour changes. `tests/fixtures.ts` builds invented bol.com pages.

## License and credits

This project is released into the public domain under the [Unlicense](LICENSE), like the original project. The software is provided "as is", without warranty of any kind.

Credits go to [Xenolphthalein](https://github.com/Xenolphthalein) and the contributors of [Order History Exporter for Amazon](https://github.com/Xenolphthalein/order-history-exporter-for-amazon).
