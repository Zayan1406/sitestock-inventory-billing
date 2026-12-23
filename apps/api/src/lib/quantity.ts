/**
 * Exact fixed-point decimal quantity helpers backed by BigInt (scale = 4 decimals).
 * Matches future PostgreSQL NUMERIC(14, 4) storage and prevents IEEE-754 float errors.
 */

export const QUANTITY_SCALE = 4;
const SCALE_FACTOR = 10n ** BigInt(QUANTITY_SCALE);
const SIGNED_DECIMAL_REGEX = /^(-)?(\d+)(?:\.(\d{1,4}))?$/;

export type ScaledQuantity = bigint;

export function parseDecimalQuantity(input: string): ScaledQuantity {
  const trimmed = input.trim();
  const match = SIGNED_DECIMAL_REGEX.exec(trimmed);
  if (!match) {
    throw new RangeError(
      `Invalid decimal quantity "${input}". Expected a numeric string with up to ${QUANTITY_SCALE} decimal places.`,
    );
  }

  const isNegative = match[1] === '-';
  const integerPart = match[2] ?? '0';
  const fractionalRaw = match[3] ?? '';
  const fractionalPadded = fractionalRaw.padEnd(QUANTITY_SCALE, '0');

  const magnitude = BigInt(integerPart) * SCALE_FACTOR + BigInt(fractionalPadded);
  return isNegative && magnitude !== 0n ? -magnitude : magnitude;
}

export function formatDecimalQuantity(scaled: ScaledQuantity): string {
  const isNegative = scaled < 0n;
  const abs = isNegative ? -scaled : scaled;
  const integerPart = abs / SCALE_FACTOR;
  const fractionalPart = (abs % SCALE_FACTOR).toString().padStart(QUANTITY_SCALE, '0');
  return `${isNegative ? '-' : ''}${integerPart.toString()}.${fractionalPart}`;
}

export function addQuantities(left: string, right: string): string {
  return formatDecimalQuantity(parseDecimalQuantity(left) + parseDecimalQuantity(right));
}

export function subtractQuantities(left: string, right: string): string {
  return formatDecimalQuantity(parseDecimalQuantity(left) - parseDecimalQuantity(right));
}

export function assertNonNegativeQuantity(input: string): string {
  const scaled = parseDecimalQuantity(input);
  if (scaled < 0n) {
    throw new RangeError(`Quantity cannot be negative: "${input}".`);
  }
  return formatDecimalQuantity(scaled);
}

export function assertPositiveQuantity(input: string): string {
  const scaled = parseDecimalQuantity(input);
  if (scaled <= 0n) {
    throw new RangeError(`Quantity must be greater than zero: "${input}".`);
  }
  return formatDecimalQuantity(scaled);
}

/**
 * Pure BigInt weighted average unit cost calculation rounded half-up to scale 4.
 * Avoids all IEEE-754 floating-point arithmetic.
 */
export function calculateWeightedAverageCost(
  currentQty: string,
  currentAvgCost: string,
  incomingQty: string,
  incomingUnitCost: string,
): string {
  const qty0 = parseDecimalQuantity(currentQty);
  const cost0 = parseDecimalQuantity(currentAvgCost);
  const qty1 = parseDecimalQuantity(incomingQty);
  const cost1 = parseDecimalQuantity(incomingUnitCost);

  if (qty0 < 0n || cost0 < 0n || qty1 <= 0n || cost1 < 0n) {
    throw new RangeError('Weighted average cost inputs must be non-negative (incoming qty > 0).');
  }

  const totalQty = qty0 + qty1;
  const totalValue = qty0 * cost0 + qty1 * cost1;
  const rounded = (totalValue + totalQty / 2n) / totalQty;
  return formatDecimalQuantity(rounded);
}

export function compareQuantities(left: string, right: string): -1 | 0 | 1 {
  const a = parseDecimalQuantity(left);
  const b = parseDecimalQuantity(right);
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}
