/**
 * Read the first euro amount in a text, without its sign.
 *
 * Example: "1 x € 1.234,56" gives 1234.56. Returns null if the text has no euro amount.
 */
export function parseEuroAmount(text: string): number | null {
  const match = text.match(/€\s*(\d+(?:\.\d{3})*)(?:,(\d{2}))?/);
  if (!match?.[1]) return null;
  return Number(`${match[1].replace(/\./g, '')}.${match[2] ?? '00'}`);
}

/** Add amounts and round the result to cents. */
export function sumAmounts(amounts: number[]): number {
  return Math.round(amounts.reduce((sum, amount) => sum + amount, 0) * 100) / 100;
}
