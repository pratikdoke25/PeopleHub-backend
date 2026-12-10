import { z } from 'zod';
import { APP_MODULES } from '../rbac.constants';
import { ROLE_SCOPES } from '../entities/role.entity';

export const roleIdSchema = z.string().uuid('Invalid role ID format');

export const roleGrantInputSchema = z.object({
  module: z.enum(APP_MODULES),
  canView: z.boolean().default(false),
  canCreate: z.boolean().default(false),
  canEdit: z.boolean().default(false),
  canDelete: z.boolean().default(false),
});

export const createRoleSchema = {
  body: z
    .object({
      name: z.string().trim().min(2).max(80),
      code: z
        .string()
        .trim()
        .min(2)
        .max(80)
        .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Code must be lowercase kebab-case'),
      scope: z.enum(ROLE_SCOPES),
      grants: z.array(roleGrantInputSchema).default([]),
    })
    .meta({ id: 'CreateRoleRequest' }),
};

export const updateRoleSchema = {
  params: z.object({ id: roleIdSchema }),
  body: z
    .object({
      name: z.string().trim().min(2).max(80).optional(),
      scope: z.enum(ROLE_SCOPES).optional(),
      grants: z.array(roleGrantInputSchema).optional(),
    })
    .refine((d) => Object.keys(d).length > 0, {
      message: 'At least one field must be provided for update',
    })
    .meta({ id: 'UpdateRoleRequest', minProperties: 1 }),
};

export const roleIdParamSchema = {
  params: z.object({ id: roleIdSchema }),
};

export const replacePermissionOverridesSchema = {
  params: z.object({ id: z.string().uuid('Invalid user ID format') }),
  body: z
    .object({
      overrides: z.array(roleGrantInputSchema),
    })
    .meta({ id: 'ReplacePermissionOverridesRequest' }),
};

export type CreateRoleDto = z.infer<typeof createRoleSchema.body>;
export type UpdateRoleDto = z.infer<typeof updateRoleSchema.body>;
export type ReplacePermissionOverridesDto = z.infer<
  typeof replacePermissionOverridesSchema.body
>;
