import { describe, expect, it } from 'vitest';
import {
  addQuantities,
  assertNonNegativeQuantity,
  assertPositiveQuantity,
  calculateWeightedAverageCost,
  compareQuantities,
  parseDecimalQuantity,
  subtractQuantities,
} from './quantity.js';

describe('quantity fixed-point helpers', () => {
  it('avoids floating-point errors when adding and subtracting decimals', () => {
    expect(addQuantities('0.1', '0.2')).toBe('0.3000');
    expect(subtractQuantities('10.5000', '0.25')).toBe('10.2500');
    expect(addQuantities('12.3456', '-0.3456')).toBe('12.0000');
  });

  it('compares decimal strings accurately', () => {
    expect(compareQuantities('100.0001', '100.0000')).toBe(1);
    expect(compareQuantities('50', '50.0000')).toBe(0);
    expect(compareQuantities('12.5', '12.5001')).toBe(-1);
  });

  it('rejects invalid formats, excess decimals, and negative values where disallowed', () => {
    expect(() => parseDecimalQuantity('1.12345')).toThrow(RangeError);
    expect(() => parseDecimalQuantity('abc')).toThrow(RangeError);
    expect(() => assertNonNegativeQuantity('-0.0001')).toThrow(RangeError);
    expect(assertNonNegativeQuantity('0.0000')).toBe('0.0000');
    expect(() => assertPositiveQuantity('0')).toThrow(RangeError);
    expect(() => assertPositiveQuantity('-5')).toThrow(RangeError);
    expect(assertPositiveQuantity('12.5')).toBe('12.5000');
  });

  it('calculates weighted average unit cost using exact BigInt arithmetic', () => {
    expect(calculateWeightedAverageCost('0', '0', '100', '385')).toBe('385.0000');
    expect(calculateWeightedAverageCost('100', '100', '100', '200')).toBe('150.0000');
    expect(calculateWeightedAverageCost('2', '10', '1', '11')).toBe('10.3333');
  });
});
