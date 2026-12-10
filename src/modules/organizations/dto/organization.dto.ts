import { z } from 'zod';

export const organizationIdSchema = z.string().uuid('Invalid organization ID format').meta({
  description: 'Unique organization identifier (UUID)',
  example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
});

export const organizationNameSchema = z
  .string()
  .min(2, 'Name must be at least 2 characters')
  .max(100)
  .meta({ description: 'Name of the organization', example: 'Acme Corporation' });

export const organizationSlugSchema = z
  .string()
  .min(2, 'Slug must be at least 2 characters')
  .max(100)
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    'Slug must consist of lowercase alphanumeric words separated by hyphens',
  )
  .meta({ description: 'URL-friendly slug (unique)', example: 'acme-corp' });

export const createOrganizationSchema = {
  body: z
    .object({
      name: organizationNameSchema,
      slug: organizationSlugSchema.optional(),
    })
    .meta({ id: 'CreateOrganizationRequest' }),
};

export const updateOrganizationSchema = {
  params: z.object({
    id: organizationIdSchema,
  }),
  body: z
    .object({
      name: organizationNameSchema.optional(),
      slug: organizationSlugSchema.optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update',
    })
    .meta({ id: 'UpdateOrganizationRequest', minProperties: 1 }),
};

export const organizationIdParamSchema = {
  params: z.object({
    id: organizationIdSchema,
  }),
};

export const updateOrganizationSettingsSchema = {
  body: z
    .object({
      name: z.string().trim().min(2).max(150).optional(),
      industry: z.string().trim().max(100).optional(),
      email: z.union([z.string().trim().email().max(254), z.literal('')]).optional(),
      phone: z.string().trim().max(30).optional(),
      address: z.string().trim().max(2000).optional(),
      timezone: z.string().trim().min(1).max(80).optional(),
      managerScope: z.enum(['department', 'direct_reports']).optional(),
      shiftStart: z
        .string()
        .regex(/^\d{2}:\d{2}(?::\d{2})?$/, 'shiftStart must be HH:MM or HH:MM:SS')
        .optional(),
      shiftEnd: z
        .string()
        .regex(/^\d{2}:\d{2}(?::\d{2})?$/, 'shiftEnd must be HH:MM or HH:MM:SS')
        .optional(),
      breakMinutes: z.number().int().min(0).max(480).optional(),
      lateGraceMinutes: z.number().int().min(0).max(240).optional(),
      workingDays: z
        .array(z.number().int().min(0).max(6))
        .min(1)
        .max(7)
        .refine((days) => new Set(days).size === days.length, {
          message: 'workingDays must not contain duplicates',
        })
        .optional(),
      payrollCurrency: z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z]{3}$/, 'payrollCurrency must be a 3-letter ISO currency code')
        .optional(),
    })
    .refine((d) => Object.keys(d).length > 0, {
      message: 'At least one field must be provided for update',
    })
    .meta({ id: 'UpdateOrganizationSettingsRequest', minProperties: 1 }),
};

export type CreateOrganizationDto = z.infer<typeof createOrganizationSchema.body>;
export type UpdateOrganizationDto = z.infer<typeof updateOrganizationSchema.body>;
export type UpdateOrganizationSettingsDto = z.infer<
  typeof updateOrganizationSettingsSchema.body
>;
