import { parseDecimalQuantity, QUANTITY_SCALE } from './quantity.js';

/**
 * Exact fixed-point monetary helpers backed by BigInt (scale = 2 decimals).
 * Matches future PostgreSQL NUMERIC(14, 2) columns and avoids IEEE-754 floats.
 */

export const MONEY_SCALE = 2;
const MONEY_SCALE_FACTOR = 10n ** BigInt(MONEY_SCALE);
const PRODUCT_TO_MONEY_DIVISOR = 10n ** BigInt(QUANTITY_SCALE * 2 - MONEY_SCALE);
const NON_NEGATIVE_MONEY_REGEX = /^(\d+)(?:\.(\d{1,2}))?$/;

export type ScaledMoney = bigint;

export function parseMoney(input: string): ScaledMoney {
  const trimmed = input.trim();
  const match = NON_NEGATIVE_MONEY_REGEX.exec(trimmed);
  if (!match) {
    throw new RangeError(
      `Invalid monetary value "${input}". Expected a non-negative decimal with up to ${MONEY_SCALE} decimal places.`,
    );
  }

  const integerPart = match[1] ?? '0';
  const fractionalRaw = match[2] ?? '';
  const fractionalPadded = fractionalRaw.padEnd(MONEY_SCALE, '0');
  return BigInt(integerPart) * MONEY_SCALE_FACTOR + BigInt(fractionalPadded);
}

export function formatMoney(scaled: ScaledMoney): string {
  if (scaled < 0n) {
    throw new RangeError(`Monetary total cannot be negative: ${scaled.toString()}`);
  }
  const integerPart = scaled / MONEY_SCALE_FACTOR;
  const fractionalPart = (scaled % MONEY_SCALE_FACTOR).toString().padStart(MONEY_SCALE, '0');
  return `${integerPart.toString()}.${fractionalPart}`;
}

/**
 * Multiplies a positive/non-negative quantity (scale 4) by a non-negative unit cost (scale 4)
 * using pure BigInt math and rounds half-up to 2 decimal places.
 */
export function calculateLineTotal(orderedQuantity: string, unitCost: string): string {
  const qtyScaled = parseDecimalQuantity(orderedQuantity);
  const costScaled = parseDecimalQuantity(unitCost);
  if (qtyScaled < 0n || costScaled < 0n) {
    throw new RangeError('Quantity and unit cost must be non-negative for line total calculation.');
  }

  const productScale8 = qtyScaled * costScaled;
  const roundedMoney = (productScale8 + PRODUCT_TO_MONEY_DIVISOR / 2n) / PRODUCT_TO_MONEY_DIVISOR;
  return formatMoney(roundedMoney);
}

export function sumMoneyTotals(totals: readonly string[]): string {
  const total = totals.reduce<bigint>((acc, value) => acc + parseMoney(value), 0n);
  return formatMoney(total);
}
