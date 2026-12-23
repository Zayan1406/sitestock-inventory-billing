import { describe, expect, it } from 'vitest';
import { calculateLineTotal, parseMoney, sumMoneyTotals } from './money.js';

describe('money fixed-point helpers', () => {
  it('multiplies quantity and unit cost accurately without floating-point errors', () => {
    expect(calculateLineTotal('10', '0.1')).toBe('1.00');
    expect(calculateLineTotal('3', '0.1')).toBe('0.30');
    expect(calculateLineTotal('100.2500', '385.5000')).toBe('38646.38'); // 38646.375 half-up
    expect(calculateLineTotal('0.1', '0.2')).toBe('0.02');
    expect(calculateLineTotal('1.5000', '0')).toBe('0.00');
  });

  it('sums monetary strings accurately', () => {
    expect(sumMoneyTotals(['0.10', '0.20', '38646.38'])).toBe('38646.68');
    expect(sumMoneyTotals([])).toBe('0.00');
  });

  it('rejects negative or invalid monetary values', () => {
    expect(() => parseMoney('-1.00')).toThrow(RangeError);
    expect(() => parseMoney('10.123')).toThrow(RangeError);
    expect(() => calculateLineTotal('-1', '10')).toThrow(RangeError);
    expect(() => calculateLineTotal('1', '-10')).toThrow(RangeError);
  });
});
