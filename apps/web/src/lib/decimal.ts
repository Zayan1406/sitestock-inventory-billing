/**
 * Pure BigInt fixed-point decimal helpers matching backend quantity (scale 4)
 * and money (scale 2, half-up rounding) math. Never uses IEEE-754 floats.
 */

const QUANTITY_SCALE = 4;
const QUANTITY_FACTOR = 10n ** BigInt(QUANTITY_SCALE);
const MONEY_SCALE = 2;
const MONEY_FACTOR = 10n ** BigInt(MONEY_SCALE);
const PRODUCT_TO_MONEY_DIVISOR = 10n ** BigInt(QUANTITY_SCALE * 2 - MONEY_SCALE);

const NON_NEGATIVE_QTY_RE = /^(\d+)(?:\.(\d{1,4}))?$/;
const NON_NEGATIVE_MONEY_RE = /^(\d+)(?:\.(\d{1,2}))?$/;

export function parseScaledQuantity(input: string): bigint | null {
  const match = NON_NEGATIVE_QTY_RE.exec(input.trim());
  if (!match) return null;
  const intPart = match[1] ?? '0';
  const fracPart = (match[2] ?? '').padEnd(QUANTITY_SCALE, '0');
  return BigInt(intPart) * QUANTITY_FACTOR + BigInt(fracPart);
}

export function compareQuantities(left: string, right: string): number | null {
  const a = parseScaledQuantity(left);
  const b = parseScaledQuantity(right);
  if (a === null || b === null) return null;
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function isPositiveQuantityString(input: string): boolean {
  const parsed = parseScaledQuantity(input);
  return parsed !== null && parsed > 0n;
}

export function formatScaledQuantity(scaled: bigint): string {
  const isNegative = scaled < 0n;
  const abs = isNegative ? -scaled : scaled;
  const integerPart = abs / QUANTITY_FACTOR;
  const fractionalPart = (abs % QUANTITY_FACTOR).toString().padStart(QUANTITY_SCALE, '0');
  const formatted = `${integerPart.toString()}.${fractionalPart}`;
  return isNegative ? `-${formatted}` : formatted;
}

export function addQuantities(left: string, right: string): string | null {
  const a = parseScaledQuantity(left);
  const b = parseScaledQuantity(right);
  if (a === null || b === null) return null;
  return formatScaledQuantity(a + b);
}

export function subtractQuantities(
  left: string,
  right: string,
): { value: string; negative: boolean } | null {
  const a = parseScaledQuantity(left);
  const b = parseScaledQuantity(right);
  if (a === null || b === null) return null;
  const diff = a - b;
  return { value: formatScaledQuantity(diff), negative: diff < 0n };
}

export function parseScaledMoney(input: string): bigint | null {
  const match = NON_NEGATIVE_MONEY_RE.exec(input.trim());
  if (!match) return null;
  const intPart = match[1] ?? '0';
  const fracPart = (match[2] ?? '').padEnd(MONEY_SCALE, '0');
  return BigInt(intPart) * MONEY_FACTOR + BigInt(fracPart);
}

export function formatScaledMoney(scaled: bigint): string {
  const integerPart = scaled / MONEY_FACTOR;
  const fractionalPart = (scaled % MONEY_FACTOR).toString().padStart(MONEY_SCALE, '0');
  return `${integerPart.toString()}.${fractionalPart}`;
}

/**
 * Exact half-up preview of line total (qty scale 4 * unitCost scale 4 -> money scale 2).
 * Matches backend calculateLineTotal() in apps/api/src/lib/money.ts.
 */
export function calculateLineTotalPreview(
  orderedQuantity: string,
  unitCost: string,
): string | null {
  const qty = parseScaledQuantity(orderedQuantity);
  const cost = parseScaledQuantity(unitCost);
  if (qty === null || cost === null) return null;

  const productScale8 = qty * cost;
  const roundedMoney = (productScale8 + PRODUCT_TO_MONEY_DIVISOR / 2n) / PRODUCT_TO_MONEY_DIVISOR;
  return formatScaledMoney(roundedMoney);
}

export function sumMoneyTotalsPreview(totals: readonly (string | null)[]): string {
  let sum = 0n;
  for (const total of totals) {
    if (!total) continue;
    const parsed = parseScaledMoney(total);
    if (parsed !== null) {
      sum += parsed;
    }
  }
  return formatScaledMoney(sum);
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function generateIdempotencyKey(prefix = 'grn'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}
