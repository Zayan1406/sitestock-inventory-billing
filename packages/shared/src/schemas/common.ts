import { z } from 'zod';
import { SORT_ORDERS } from '../constants/enums.js';

export const uuidSchema = z.string().uuid();

export const uuidParamSchema = z.object({
  id: uuidSchema,
});

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.string().trim().min(1).max(64).optional(),
  order: z.enum(SORT_ORDERS).default('desc'),
  q: z.string().trim().max(120).optional(),
});

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export const decimalStringSchema = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,4})?$/, 'Must be a valid decimal number with up to 4 decimal places');

export const phoneSchema = z
  .string()
  .trim()
  .regex(
    /^[+]?[\d\s().-]{7,20}$/,
    'Must be a valid phone number (7 to 20 characters using digits, spaces, +, -, ., or parentheses)',
  );

export const isoDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be a valid date in YYYY-MM-DD format')
  .refine((value) => {
    const parts = value.split('-').map(Number);
    const year = parts[0];
    const month = parts[1];
    const day = parts[2];
    if (year === undefined || month === undefined || day === undefined) return false;
    const date = new Date(Date.UTC(year, month - 1, day));
    return (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    );
  }, 'Must be a real calendar date');

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.record(z.string(), z.unknown()).optional(),
    requestId: z.string().optional(),
  }),
});

export const healthResponseSchema = z.object({
  status: z.literal('ok'),
  service: z.string(),
  timestamp: z.string(),
});

export const signedDecimalStringSchema = z
  .string()
  .trim()
  .regex(
    /^-?\d+(\.\d{1,4})?$/,
    'Must be a valid signed decimal number with up to 4 decimal places',
  );

export const storeStatusResponseSchema = z.object({
  storageMode: z.literal('in-memory'),
  persistent: z.literal(false),
  demoDataLoaded: z.boolean(),
  initializedAt: z.string().nullable(),
  notice: z.string(),
  collections: z.object({
    materialCategories: z.number().int().nonnegative(),
    materials: z.number().int().nonnegative(),
    suppliers: z.number().int().nonnegative(),
    warehouses: z.number().int().nonnegative(),
    sites: z.number().int().nonnegative(),
    stockBalances: z.number().int().nonnegative(),
    stockMovements: z.number().int().nonnegative(),
    stockTransfers: z.number().int().nonnegative(),
    purchaseOrders: z.number().int().nonnegative(),
    goodsReceipts: z.number().int().nonnegative(),
    materialConsumptions: z.number().int().nonnegative(),
    materialReturns: z.number().int().nonnegative(),
    materialWastages: z.number().int().nonnegative(),
    bills: z.number().int().nonnegative(),
    billingMachines: z.number().int().nonnegative(),
    printJobs: z.number().int().nonnegative(),
  }),
});

export type StoreStatusResponse = z.infer<typeof storeStatusResponseSchema>;
