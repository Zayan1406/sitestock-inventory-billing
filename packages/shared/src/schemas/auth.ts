import { z } from 'zod';
import { USER_ROLES } from '../constants/enums.js';
import { paginationQuerySchema, uuidSchema } from './common.js';
import { paginationMetaSchema } from './categories.js';

export const userRoleSchema = z.enum(USER_ROLES);

export const normalizedEmailSchema = z
  .string()
  .trim()
  .min(3, 'Email is required')
  .max(150, 'Email cannot exceed 150 characters')
  .email('Must be a valid email address')
  .transform((value) => value.toLowerCase());

export const passwordPolicySchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long')
  .max(128, 'Password cannot exceed 128 characters')
  .refine((v) => /[a-z]/.test(v), 'Password must contain at least one lowercase letter')
  .refine((v) => /[A-Z]/.test(v), 'Password must contain at least one uppercase letter')
  .refine((v) => /\d/.test(v), 'Password must contain at least one digit')
  .refine((v) => /[^A-Za-z0-9]/.test(v), 'Password must contain at least one special character');

export const assignedSiteIdsSchema = z
  .array(uuidSchema)
  .default([])
  .refine((ids) => new Set(ids).size === ids.length, {
    message: 'Duplicate site IDs are not allowed in assignedSiteIds',
  });

export const publicUserSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  email: z.string().email(),
  role: userRoleSchema,
  assignedSiteIds: z.array(uuidSchema),
  isActive: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type PublicUserDto = z.infer<typeof publicUserSchema>;

export const loginRequestSchema = z.object({
  email: normalizedEmailSchema,
  password: z.string().min(1, 'Password is required').max(128),
});

export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const authSessionResponseSchema = z.object({
  user: publicUserSchema,
  permissions: z.array(z.string()),
  sessionExpiresAt: z.string(),
});

export type AuthSessionResponse = z.infer<typeof authSessionResponseSchema>;

export const logoutResponseSchema = z.object({
  success: z.literal(true),
});

export const createUserSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: normalizedEmailSchema,
  password: passwordPolicySchema,
  role: userRoleSchema,
  assignedSiteIds: assignedSiteIdsSchema.optional(),
  isActive: z.boolean().default(true),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserSchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100).optional(),
    email: normalizedEmailSchema.optional(),
    role: userRoleSchema.optional(),
    assignedSiteIds: assignedSiteIdsSchema.optional(),
    password: passwordPolicySchema.optional(),
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: 'At least one field must be provided for update',
  });

export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const updateUserStatusSchema = z.object({
  isActive: z.boolean(),
});

export type UpdateUserStatusInput = z.infer<typeof updateUserStatusSchema>;

export const USER_SORT_FIELDS = ['name', 'email', 'role', 'createdAt'] as const;

export const listUsersQuerySchema = paginationQuerySchema.extend({
  sort: z.enum(USER_SORT_FIELDS).optional(),
  role: userRoleSchema.optional(),
  isActive: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
});

export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;

export const paginatedUsersResponseSchema = z.object({
  data: z.array(publicUserSchema),
  meta: paginationMetaSchema,
});
