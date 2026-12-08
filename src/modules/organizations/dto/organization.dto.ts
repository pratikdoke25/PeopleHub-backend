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

export type CreateOrganizationDto = z.infer<typeof createOrganizationSchema.body>;
export type UpdateOrganizationDto = z.infer<typeof updateOrganizationSchema.body>;
