import { z } from 'zod';
import { SITE_STATUSES } from '../constants/enums.js';
import { isoDateSchema, paginationQuerySchema, phoneSchema, uuidSchema } from './common.js';
import { paginationMetaSchema } from './categories.js';

export const siteStatusSchema = z.enum(SITE_STATUSES);

export const siteSchema = z.object({
  id: uuidSchema,
  siteCode: z.string(),
  name: z.string(),
  address: z.string(),
  city: z.string().optional(),
  state: z.string().optional(),
  pincode: z.string().optional(),
  siteManager: z.string().optional(),
  contactNumber: z.string().optional(),
  startDate: isoDateSchema.optional(),
  expectedEndDate: isoDateSchema.optional(),
  status: siteStatusSchema,
  description: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type SiteDto = z.infer<typeof siteSchema>;

export const createSiteSchema = z
  .object({
    siteCode: z.string().trim().min(1, 'Site code is required').max(50),
    name: z.string().trim().min(1, 'Site name is required').max(150),
    address: z.string().trim().min(1, 'Site address is required').max(300),
    city: z.string().trim().max(100).optional(),
    state: z.string().trim().max(100).optional(),
    pincode: z.string().trim().max(20).optional(),
    siteManager: z.string().trim().max(100).optional(),
    contactNumber: phoneSchema.optional(),
    startDate: isoDateSchema.optional(),
    expectedEndDate: isoDateSchema.optional(),
    status: siteStatusSchema.default('PLANNED'),
    description: z.string().trim().max(500).optional(),
  })
  .refine(
    (data) => !data.startDate || !data.expectedEndDate || data.expectedEndDate >= data.startDate,
    {
      message: 'expectedEndDate cannot be earlier than startDate',
      path: ['expectedEndDate'],
    },
  );

export type CreateSiteInput = z.infer<typeof createSiteSchema>;

export const updateSiteSchema = z
  .object({
    siteCode: z.string().trim().min(1, 'Site code cannot be empty').max(50).optional(),
    name: z.string().trim().min(1, 'Site name cannot be empty').max(150).optional(),
    address: z.string().trim().min(1, 'Site address cannot be empty').max(300).optional(),
    city: z.string().trim().max(100).optional(),
    state: z.string().trim().max(100).optional(),
    pincode: z.string().trim().max(20).optional(),
    siteManager: z.string().trim().max(100).optional(),
    contactNumber: phoneSchema.optional(),
    startDate: isoDateSchema.optional(),
    expectedEndDate: isoDateSchema.optional(),
    status: siteStatusSchema.optional(),
    description: z.string().trim().max(500).optional(),
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: 'At least one field must be provided for update',
  });

export type UpdateSiteInput = z.infer<typeof updateSiteSchema>;

export const SITE_SORT_FIELDS = ['name', 'siteCode', 'status', 'createdAt', 'updatedAt'] as const;

export const listSitesQuerySchema = paginationQuerySchema.extend({
  sort: z.enum(SITE_SORT_FIELDS).optional(),
  status: siteStatusSchema.optional(),
});

export type ListSitesQuery = z.infer<typeof listSitesQuerySchema>;

export const paginatedSitesResponseSchema = z.object({
  data: z.array(siteSchema),
  meta: paginationMetaSchema,
});
