import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';

const readMessages = (locale: string): Record<string, { message: string }> =>
  JSON.parse(readFileSync(`src/_locales/${locale}/messages.json`, 'utf8'));

const english = readMessages('en');

it.each(readdirSync('src/_locales'))(
  '%s has the same keys and placeholders as English',
  (locale) => {
    const messages = readMessages(locale);
    expect(Object.keys(messages).sort()).toEqual(Object.keys(english).sort());
    for (const [key, { message }] of Object.entries(messages)) {
      expect(message.match(/\$\d/g) ?? [], key).toEqual(english[key]?.message.match(/\$\d/g) ?? []);
    }
  }
);

it('defines every key that the popup markup uses', () => {
  const html = readFileSync('src/popup/popup.html', 'utf8');
  const keys = [...html.matchAll(/data-i18n="(\w+)"/g)].map((match) => match[1]);
  expect(Object.keys(english)).toEqual(expect.arrayContaining(keys));
});
