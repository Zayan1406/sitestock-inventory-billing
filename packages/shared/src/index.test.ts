import { describe, expect, it } from 'vitest';
import {
  PERMISSIONS,
  ROLE_PERMISSIONS,
  STOCK_MOVEMENT_TYPES,
  USER_ROLES,
  decimalStringSchema,
  paginationQuerySchema,
  roleHasPermission,
} from './index.js';

describe('@inventory/shared foundation', () => {
  it('exports baseline enums, role mappings, and permission keys', () => {
    expect(USER_ROLES).toEqual([
      'ADMIN',
      'INVENTORY_MANAGER',
      'WAREHOUSE_MANAGER',
      'SITE_SUPERVISOR',
      'VIEWER',
    ]);
    expect(ROLE_PERMISSIONS.ADMIN).toContain(PERMISSIONS.USERS_MANAGE);
    expect(roleHasPermission('VIEWER', PERMISSIONS.USERS_MANAGE)).toBe(false);
    expect(roleHasPermission('VIEWER', PERMISSIONS.REPORTS_EXPORT)).toBe(false);
    expect(roleHasPermission('SITE_SUPERVISOR', PERMISSIONS.SCOPE_ALL_SITES)).toBe(false);
    expect(roleHasPermission('WAREHOUSE_MANAGER', PERMISSIONS.SCOPE_ALL_SITES)).toBe(false);
    expect(roleHasPermission('VIEWER', PERMISSIONS.SCOPE_ALL_SITES)).toBe(false);
    expect(roleHasPermission('INVENTORY_MANAGER', PERMISSIONS.SITES_WRITE)).toBe(true);
    expect(roleHasPermission('WAREHOUSE_MANAGER', PERMISSIONS.GRN_POST)).toBe(true);
    expect(roleHasPermission('WAREHOUSE_MANAGER', PERMISSIONS.PO_CREATE)).toBe(false);
    expect(roleHasPermission('ADMIN', PERMISSIONS.STOCK_ISSUE)).toBe(true);
    expect(STOCK_MOVEMENT_TYPES).toContain('GRN_IN');
    expect(PERMISSIONS.STOCK_ISSUE).toBe('stock:issue');
  });

  it('validates pagination query defaults and bounds', () => {
    const parsed = paginationQuerySchema.parse({});
    expect(parsed).toEqual({ page: 1, limit: 20, order: 'desc' });
    expect(() => paginationQuerySchema.parse({ limit: 101 })).toThrow();
  });

  it('validates decimal quantity strings with up to 4 fractional digits', () => {
    expect(decimalStringSchema.parse('125.5000')).toBe('125.5000');
    expect(() => decimalStringSchema.parse('12.12345')).toThrow();
    expect(() => decimalStringSchema.parse('-5')).toThrow();
  });
});
