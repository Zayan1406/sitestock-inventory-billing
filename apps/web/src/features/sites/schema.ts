import { z } from 'zod';
import {
  SITE_STATUSES,
  isoDateSchema,
  phoneSchema,
  type CreateSiteInput,
  type SiteDto,
  type SiteStatus,
  type UpdateSiteInput,
} from '@inventory/shared';

export const siteFormSchema = z
  .object({
    siteCode: z
      .string()
      .trim()
      .min(1, 'Site code is required')
      .max(50, 'Site code must be 50 characters or fewer'),
    name: z
      .string()
      .trim()
      .min(1, 'Site name is required')
      .max(150, 'Site name must be 150 characters or fewer'),
    address: z
      .string()
      .trim()
      .min(1, 'Site address is required')
      .max(300, 'Site address must be 300 characters or fewer'),
    city: z.string().trim().max(100, 'City must be 100 characters or fewer'),
    state: z.string().trim().max(100, 'State must be 100 characters or fewer'),
    pincode: z.string().trim().max(20, 'Pincode must be 20 characters or fewer'),
    siteManager: z.string().trim().max(100, 'Site manager must be 100 characters or fewer'),
    contactNumber: z
      .string()
      .trim()
      .refine(
        (value) => value === '' || phoneSchema.safeParse(value).success,
        'Must be a valid phone number (7 to 20 characters using digits, spaces, +, -, ., or parentheses)',
      ),
    startDate: z
      .string()
      .trim()
      .refine(
        (value) => value === '' || isoDateSchema.safeParse(value).success,
        'Must be a valid date in YYYY-MM-DD format',
      ),
    expectedEndDate: z
      .string()
      .trim()
      .refine(
        (value) => value === '' || isoDateSchema.safeParse(value).success,
        'Must be a valid date in YYYY-MM-DD format',
      ),
    status: z.enum(SITE_STATUSES),
    description: z.string().trim().max(500, 'Description must be 500 characters or fewer'),
  })
  .refine(
    (data) => !data.startDate || !data.expectedEndDate || data.expectedEndDate >= data.startDate,
    {
      message: 'Expected end date cannot be earlier than start date',
      path: ['expectedEndDate'],
    },
  );

export type SiteFormValues = z.infer<typeof siteFormSchema>;

export function getSiteFormDefaults(site?: SiteDto): SiteFormValues {
  if (!site) {
    return {
      siteCode: '',
      name: '',
      address: '',
      city: '',
      state: '',
      pincode: '',
      siteManager: '',
      contactNumber: '',
      startDate: '',
      expectedEndDate: '',
      status: 'PLANNED',
      description: '',
    };
  }
  return {
    siteCode: site.siteCode,
    name: site.name,
    address: site.address,
    city: site.city ?? '',
    state: site.state ?? '',
    pincode: site.pincode ?? '',
    siteManager: site.siteManager ?? '',
    contactNumber: site.contactNumber ?? '',
    startDate: site.startDate ?? '',
    expectedEndDate: site.expectedEndDate ?? '',
    status: site.status,
    description: site.description ?? '',
  };
}

export function buildCreateSitePayload(values: SiteFormValues): CreateSiteInput {
  const city = values.city.trim();
  const state = values.state.trim();
  const pincode = values.pincode.trim();
  const siteManager = values.siteManager.trim();
  const contactNumber = values.contactNumber.trim();
  const startDate = values.startDate.trim();
  const expectedEndDate = values.expectedEndDate.trim();
  const description = values.description.trim();

  return {
    siteCode: values.siteCode.trim(),
    name: values.name.trim(),
    address: values.address.trim(),
    ...(city ? { city } : {}),
    ...(state ? { state } : {}),
    ...(pincode ? { pincode } : {}),
    ...(siteManager ? { siteManager } : {}),
    ...(contactNumber ? { contactNumber } : {}),
    ...(startDate ? { startDate } : {}),
    ...(expectedEndDate ? { expectedEndDate } : {}),
    status: values.status as SiteStatus,
    ...(description ? { description } : {}),
  };
}

/**
 * Returns only changed fields for PATCH /api/v1/sites/:id, or null if nothing changed.
 * Blank contactNumber, startDate, and expectedEndDate are omitted because backend validation
 * rejects empty strings for those fields.
 */
export function buildUpdateSitePayload(
  values: SiteFormValues,
  original: SiteDto,
): UpdateSiteInput | null {
  const payload: UpdateSiteInput = {};
  const siteCode = values.siteCode.trim();
  const name = values.name.trim();
  const address = values.address.trim();
  const city = values.city.trim();
  const state = values.state.trim();
  const pincode = values.pincode.trim();
  const siteManager = values.siteManager.trim();
  const contactNumber = values.contactNumber.trim();
  const startDate = values.startDate.trim();
  const expectedEndDate = values.expectedEndDate.trim();
  const description = values.description.trim();

  if (siteCode !== original.siteCode) payload.siteCode = siteCode;
  if (name !== original.name) payload.name = name;
  if (address !== original.address) payload.address = address;
  if (city !== (original.city ?? '')) payload.city = city;
  if (state !== (original.state ?? '')) payload.state = state;
  if (pincode !== (original.pincode ?? '')) payload.pincode = pincode;
  if (siteManager !== (original.siteManager ?? '')) payload.siteManager = siteManager;
  if (contactNumber !== '' && contactNumber !== (original.contactNumber ?? '')) {
    payload.contactNumber = contactNumber;
  }
  if (startDate !== '' && startDate !== (original.startDate ?? '')) {
    payload.startDate = startDate;
  }
  if (expectedEndDate !== '' && expectedEndDate !== (original.expectedEndDate ?? '')) {
    payload.expectedEndDate = expectedEndDate;
  }
  if (values.status !== original.status) payload.status = values.status as SiteStatus;
  if (description !== (original.description ?? '')) payload.description = description;

  return Object.keys(payload).length > 0 ? payload : null;
}
