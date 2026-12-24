const DUTCH_MONTHS = [
  'januari',
  'februari',
  'maart',
  'april',
  'mei',
  'juni',
  'juli',
  'augustus',
  'september',
  'oktober',
  'november',
  'december',
];

const RELATIVE_DAYS: Record<string, number> = { vandaag: 0, gisteren: 1, eergisteren: 2 };

/** Format a date as YYYY-MM-DD in the local time zone. */
export function toIsoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * Find the first Dutch date in a text and return it as YYYY-MM-DD.
 *
 * Example: "3 maart 2026 - Bestelnummer C000000001" gives "2026-03-03", and "Gisteren" gives
 * the day before `today`. Returns an empty string if the text has no date.
 */
export function parseDutchDate(text: string, today: Date = new Date()): string {
  const absolute = text.match(
    new RegExp(`(\\d{1,2})\\s+(${DUTCH_MONTHS.join('|')})\\s+(\\d{4})`, 'i')
  );
  if (absolute?.[1] && absolute[2] && absolute[3]) {
    const month = DUTCH_MONTHS.indexOf(absolute[2].toLowerCase()) + 1;
    return `${absolute[3]}-${String(month).padStart(2, '0')}-${absolute[1].padStart(2, '0')}`;
  }

  const relative = text.match(/\b(vandaag|eergisteren|gisteren)\b/i)?.[1];
  const daysAgo = relative ? RELATIVE_DAYS[relative.toLowerCase()] : undefined;
  if (daysAgo === undefined) return '';
  return toIsoDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysAgo));
}
