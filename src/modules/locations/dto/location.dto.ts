import { z } from 'zod';
import { organizationIdSchema } from '../../organizations/dto/organization.dto';

export const locationIdSchema = z.string().uuid('Invalid location ID format').meta({
  description: 'Unique location identifier (UUID)',
  example: 'a3bb189e-8bf9-4888-9912-ace4e6543002',
});

export const locationNameSchema = z
  .string()
  .min(2, 'Location name must be at least 2 characters')
  .max(100)
  .meta({ description: 'Name of the location', example: 'Downtown Office' });

export const createLocationSchema = {
  body: z
    .object({
      name: locationNameSchema,
      organizationId: organizationIdSchema.optional(),
      address: z.string().max(255).optional().nullable(),
      city: z.string().max(100).optional().nullable(),
      state: z.string().max(100).optional().nullable(),
      country: z.string().max(100).default('US'),
      postalCode: z.string().max(20).optional().nullable(),
    })
    .meta({ id: 'CreateLocationRequest' }),
};

export const updateLocationSchema = {
  params: z.object({
    id: locationIdSchema,
  }),
  body: z
    .object({
      name: locationNameSchema.optional(),
      address: z.string().max(255).optional().nullable(),
      city: z.string().max(100).optional().nullable(),
      state: z.string().max(100).optional().nullable(),
      country: z.string().max(100).optional(),
      postalCode: z.string().max(20).optional().nullable(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update',
    })
    .meta({ id: 'UpdateLocationRequest', minProperties: 1 }),
};

export const locationIdParamSchema = {
  params: z.object({
    id: locationIdSchema,
  }),
};

export type CreateLocationDto = z.infer<typeof createLocationSchema.body>;
export type UpdateLocationDto = z.infer<typeof updateLocationSchema.body>;
