import { UNIT_DEFINITIONS, type MeasurementUnit } from '@inventory/shared';

export function formatUnitSymbol(unit: MeasurementUnit): string {
  return UNIT_DEFINITIONS[unit].symbol;
}

export function formatUnitLabel(unit: MeasurementUnit): string {
  return UNIT_DEFINITIONS[unit].label;
}

/**
 * Formats an exact decimal string without converting to IEEE-754 floats.
 * Adds thousands separators to the integer part and trims trailing zeros after the decimal point.
 */
export function formatQuantity(value: string): string {
  const trimmed = value.trim();
  const isNegative = trimmed.startsWith('-');
  const unsigned = isNegative ? trimmed.slice(1) : trimmed;
  const [integerPart = '0', fractionalPart = ''] = unsigned.split('.');

  const withCommas = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const trimmedFraction = fractionalPart.replace(/0+$/, '');
  const formatted = trimmedFraction ? `${withCommas}.${trimmedFraction}` : withCommas;
  return isNegative ? `-${formatted}` : formatted;
}

/**
 * Formats an exact scale-2 monetary string without floating-point arithmetic.
 */
export function formatCurrency(value: string, currencyCode = 'INR'): string {
  const trimmed = value.trim();
  const [integerPart = '0', fractionalPart = '00'] = trimmed.split('.');
  const withCommas = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const paddedFraction = fractionalPart.padEnd(2, '0').slice(0, 2);
  const symbol = currencyCode === 'INR' ? '₹' : `${currencyCode} `;
  return `${symbol}${withCommas}.${paddedFraction}`;
}

/**
 * Formats an exact scale-4 unit cost string without floating-point math or truncation.
 * Always displays at least 2 decimal places and preserves up to 4 significant decimals.
 */
export function formatUnitCost(value: string, currencyCode = 'INR'): string {
  const trimmed = value.trim();
  const [integerPart = '0', fractionalPart = '00'] = trimmed.split('.');
  const withCommas = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const cleanFraction = fractionalPart.slice(0, 4).replace(/0+$/, '').padEnd(2, '0');
  const symbol = currencyCode === 'INR' ? '₹' : `${currencyCode} `;
  return `${symbol}${withCommas}.${cleanFraction}`;
}

export function formatDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  if (!year || !month || !day) return isoDate;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function formatDateTime(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return isoTimestamp;
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatEnumLabel(value: string): string {
  return value
    .toLowerCase()
    .split('_')
    .map((part) => (part ? part[0]!.toUpperCase() + part.slice(1) : ''))
    .join(' ');
}
