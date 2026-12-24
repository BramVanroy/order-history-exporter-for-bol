import { describe, expect, it } from 'vitest';
import { parseDutchDate } from '../src/utils/dateUtils';
import { parseEuroAmount, sumAmounts } from '../src/utils/priceUtils';
import { buildInvoiceFileName, extractProductId, isOrderOverviewPage } from '../src/utils/urlUtils';

describe('parseDutchDate', () => {
  const today = new Date(2026, 0, 1);

  it.each([
    ['januari', '01'],
    ['februari', '02'],
    ['maart', '03'],
    ['april', '04'],
    ['mei', '05'],
    ['juni', '06'],
    ['juli', '07'],
    ['augustus', '08'],
    ['september', '09'],
    ['oktober', '10'],
    ['november', '11'],
    ['december', '12'],
  ])('reads the month %s', (name, month) => {
    expect(parseDutchDate(`3 ${name} 2025 - Bestelnummer C000000001`)).toBe(`2025-${month}-03`);
  });

  it.each([
    ['Vandaag', '2026-01-01'],
    ['Gisteren', '2025-12-31'],
    ['Eergisteren', '2025-12-30'],
  ])('resolves %s against the current day', (text, expected) => {
    expect(parseDutchDate(`${text} - Bestelnummer C000000001`, today)).toBe(expected);
  });

  it('returns an empty string without a date', () => {
    expect(parseDutchDate('Bestelnummer C000000001')).toBe('');
  });
});

describe('parseEuroAmount', () => {
  it.each([
    ['4 x €\u00a011,11', 11.11],
    ['€ 1.234,56', 1234.56],
    ['€ 12.345.678,90', 12345678.9],
    ['- € 12,34', 12.34],
    ['€ 0,00', 0],
    ['€ 99,-', 99],
    ['€ 1250', 1250],
  ])('reads %s', (text, expected) => {
    expect(parseEuroAmount(text)).toBe(expected);
  });

  it('returns null without a euro amount', () => {
    expect(parseEuroAmount('Gratis')).toBeNull();
  });
});

it('sumAmounts rounds to cents', () => {
  expect(sumAmounts([0.1, 0.2])).toBe(0.3);
});

describe('isOrderOverviewPage', () => {
  it.each([
    ['https://www.bol.com/be/nl/account/bestellingen/overzicht/', true],
    ['https://www.bol.com/nl/nl/account/bestellingen/overzicht?page=1', true],
    ['https://www.bol.com/be/nl/account/bestellingen/details/C000000001/', false],
    ['https://www.bol.com.example.org/be/nl/account/bestellingen/overzicht/', false],
    ['', false],
  ])('%s -> %s', (url, expected) => {
    expect(isOrderOverviewPage(url)).toBe(expected);
  });
});

it('extractProductId reads the id after the title', () => {
  expect(extractProductId('/be/nl/p/3-in-1-kabel-2/9300000000000001/?x=1')).toBe(
    '9300000000000001'
  );
  expect(extractProductId('/be/nl/v/partner/123/')).toBe('');
});

it('buildInvoiceFileName numbers the files only when there are several', () => {
  expect(buildInvoiceFileName('invoices', 'C000000001', 0, 1)).toBe('invoices/C000000001.pdf');
  expect(buildInvoiceFileName('invoices', 'C000000001', 1, 2)).toBe('invoices/C000000001_2.pdf');
  expect(buildInvoiceFileName('invoices', '../x', 0, 1)).toBe('invoices/___x.pdf');
});
