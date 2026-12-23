import { describe, expect, it } from 'vitest';
import type { SiteDto } from '@inventory/shared';
import {
  buildCreateSitePayload,
  buildUpdateSitePayload,
  getSiteFormDefaults,
  siteFormSchema,
} from './schema.js';

const sampleSite: SiteDto = {
  id: '33333333-3333-4333-8333-333333333333',
  siteCode: 'SITE-TOWER-A',
  name: 'Skyline Residency Tower A',
  address: 'Sector 45, Baner',
  city: 'Pune',
  state: 'Maharashtra',
  pincode: '411045',
  siteManager: 'Amit Joshi',
  contactNumber: '+91 98765 22222',
  startDate: '2026-01-15',
  expectedEndDate: '2027-06-30',
  status: 'ACTIVE',
  description: 'Residential high-rise',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};

describe('siteFormSchema & payload builders', () => {
  it('validates site statuses, dates, and expectedEndDate >= startDate', () => {
    expect(siteFormSchema.safeParse(getSiteFormDefaults(sampleSite)).success).toBe(true);

    expect(
      siteFormSchema.safeParse({
        ...getSiteFormDefaults(sampleSite),
        startDate: '2027-01-10',
        expectedEndDate: '2026-12-31',
      }).success,
    ).toBe(false);

    expect(
      siteFormSchema.safeParse({
        ...getSiteFormDefaults(sampleSite),
        startDate: '2026-02-30',
      }).success,
    ).toBe(false);

    expect(
      siteFormSchema.safeParse({
        ...getSiteFormDefaults(sampleSite),
        status: 'ARCHIVED',
      }).success,
    ).toBe(false);
  });

  it('builds create payload omitting blank optional fields', () => {
    expect(
      buildCreateSitePayload({
        siteCode: '  SITE-NEW  ',
        name: '  Metro Bridge  ',
        address: '  Station Road  ',
        city: '',
        state: '',
        pincode: '',
        siteManager: '',
        contactNumber: '',
        startDate: '',
        expectedEndDate: '',
        status: 'PLANNED',
        description: '',
      }),
    ).toEqual({
      siteCode: 'SITE-NEW',
      name: 'Metro Bridge',
      address: 'Station Road',
      status: 'PLANNED',
    });
  });

  it('builds minimal PATCH payload and omits blank validated optional fields', () => {
    expect(buildUpdateSitePayload(getSiteFormDefaults(sampleSite), sampleSite)).toBeNull();

    expect(
      buildUpdateSitePayload(
        {
          ...getSiteFormDefaults(sampleSite),
          contactNumber: '',
          startDate: '',
          expectedEndDate: '',
          description: '',
          status: 'ON_HOLD',
        },
        sampleSite,
      ),
    ).toEqual({
      status: 'ON_HOLD',
      description: '',
    });
  });
});
