import { describe, expect, it } from 'vitest';
import {
  formatCurrency,
  formatEnumLabel,
  formatQuantity,
  formatUnitCost,
  formatUnitSymbol,
} from './format.js';

describe('format helpers', () => {
  it('formats exact decimal quantities without float rounding errors', () => {
    expect(formatQuantity('100.0000')).toBe('100');
    expect(formatQuantity('1234.5000')).toBe('1,234.5');
    expect(formatQuantity('0.0025')).toBe('0.0025');
    expect(formatQuantity('-45.2500')).toBe('-45.25');
  });

  it('formats exact monetary values and unit/status labels', () => {
    expect(formatCurrency('621600.00')).toBe('₹621,600.00');
    expect(formatCurrency('1250.50', 'USD')).toBe('USD 1,250.50');
    expect(formatUnitSymbol('metric_tonne')).toBe('MT');
    expect(formatEnumLabel('PARTIALLY_RECEIVED')).toBe('Partially Received');
  });

  it('preserves exact scale-4 unit costs without truncating sub-paise decimals', () => {
    expect(formatUnitCost('400.0000')).toBe('₹400.00');
    expect(formatUnitCost('385.9473')).toBe('₹385.9473');
    expect(formatUnitCost('385.9510')).toBe('₹385.951');
    expect(formatUnitCost('12.5')).toBe('₹12.50');
    expect(formatUnitCost('99.1234', 'USD')).toBe('USD 99.1234');
  });
});
