import { describe, expect, it } from 'vitest';
import {
  addQuantities,
  calculateLineTotalPreview,
  compareQuantities,
  isPositiveQuantityString,
  subtractQuantities,
  sumMoneyTotalsPreview,
} from './decimal.js';

describe('decimal helpers (pure BigInt)', () => {
  it('calculates exact line totals with half-up rounding without float drift', () => {
    expect(calculateLineTotalPreview('0.1', '0.2')).toBe('0.02');
    expect(calculateLineTotalPreview('3', '100.335')).toBe('301.01');
    expect(calculateLineTotalPreview('12.5000', '420.50')).toBe('5256.25');
    expect(calculateLineTotalPreview('10.0005', '1.0000')).toBe('10.00');
    expect(calculateLineTotalPreview('abc', '10')).toBeNull();
  });

  it('sums exact monetary totals without floating-point rounding errors', () => {
    expect(sumMoneyTotalsPreview(['0.10', '0.20', null, '1250.75'])).toBe('1251.05');
    expect(sumMoneyTotalsPreview([])).toBe('0.00');
  });

  it('compares decimal quantities accurately and checks positivity', () => {
    expect(compareQuantities('10', '10.0000')).toBe(0);
    expect(compareQuantities('10.0001', '10')).toBe(1);
    expect(compareQuantities('9.9999', '10')).toBe(-1);
    expect(compareQuantities('invalid', '10')).toBeNull();

    expect(isPositiveQuantityString('0.0001')).toBe(true);
    expect(isPositiveQuantityString('0')).toBe(false);
    expect(isPositiveQuantityString('0.0000')).toBe(false);
    expect(isPositiveQuantityString('-1')).toBe(false);
  });

  it('adds and subtracts exact decimal quantities and detects negative results', () => {
    expect(addQuantities('0.1', '0.2')).toBe('0.3000');
    expect(addQuantities('12.5000', '7.2505')).toBe('19.7505');
    expect(subtractQuantities('10.0000', '4.2500')).toEqual({
      value: '5.7500',
      negative: false,
    });
    expect(subtractQuantities('3.0000', '3.0001')).toEqual({
      value: '-0.0001',
      negative: true,
    });
    expect(subtractQuantities('bad', '1')).toBeNull();
  });
});
