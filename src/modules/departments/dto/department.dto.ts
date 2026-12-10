import { z } from 'zod';

export const departmentIdSchema = z.string().uuid('Invalid department ID format');

export const createDepartmentSchema = {
  body: z
    .object({
      name: z.string().trim().min(2).max(80),
      description: z.string().trim().max(2000).default(''),
      headId: z.string().uuid().nullable().optional(),
      isActive: z.boolean().optional(),
    })
    .meta({ id: 'CreateDepartmentRequest' }),
};

export const updateDepartmentSchema = {
  params: z.object({ id: departmentIdSchema }),
  body: z
    .object({
      name: z.string().trim().min(2).max(80).optional(),
      description: z.string().trim().max(2000).optional(),
      headId: z.string().uuid().nullable().optional(),
      isActive: z.boolean().optional(),
    })
    .refine((d) => Object.keys(d).length > 0, {
      message: 'At least one field must be provided for update',
    })
    .meta({ id: 'UpdateDepartmentRequest', minProperties: 1 }),
};

export const departmentIdParamSchema = {
  params: z.object({ id: departmentIdSchema }),
};

export type CreateDepartmentDto = z.infer<typeof createDepartmentSchema.body>;
export type UpdateDepartmentDto = z.infer<typeof updateDepartmentSchema.body>;
