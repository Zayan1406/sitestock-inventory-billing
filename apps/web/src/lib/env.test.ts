import { describe, expect, it } from 'vitest';
import { PERMISSIONS } from '@inventory/shared';
import { parseWebEnv } from './env.js';

describe('@inventory/web environment', () => {
  it('defaults to relative /api/v1 and accepts absolute URLs', () => {
    expect(parseWebEnv({}).VITE_API_BASE_URL).toBe('/api/v1');
    expect(
      parseWebEnv({ VITE_API_BASE_URL: 'http://localhost:4000/api/v1' }).VITE_API_BASE_URL,
    ).toBe('http://localhost:4000/api/v1');
    expect(() => parseWebEnv({ VITE_API_BASE_URL: 'not-a-url' })).toThrow();
    expect(() => parseWebEnv({ VITE_API_BASE_URL: '//evil.example.com/api' })).toThrow();
  });

  it('resolves @inventory/shared exports', () => {
    expect(PERMISSIONS.MATERIALS_READ).toBe('materials:read');
  });
});
