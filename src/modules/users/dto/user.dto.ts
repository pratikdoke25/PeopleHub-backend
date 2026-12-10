import { z } from 'zod';
import { USER_ROLES } from '../user.types';

// Shared field schemas. `.meta()` only adds OpenAPI documentation (descriptions, examples,
// component ids); it does not change validation behaviour.
export const userRoleSchema = z
  .enum(USER_ROLES)
  .meta({ id: 'UserRole', description: 'Role assigned to the user', example: 'user' });

export const userIdSchema = z.string().uuid('Invalid user ID format').meta({
  description: 'Unique user identifier (UUID)',
  example: '3f1b2c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
});

export const userNameSchema = z
  .string()
  .min(2, 'Name must be at least 2 characters')
  .max(100)
  .meta({ description: 'Full name of the user', example: 'Jane Doe' });

export const userEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Must be a valid email address')
  .max(255)
  .meta({
    description: 'Email address (unique, case-insensitive; stored in lowercase)',
    example: 'jane.doe@example.com',
  });

// bcrypt only uses the first 72 bytes of a password, so longer ones are rejected rather than
// silently truncated.
export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters')
  .refine((value) => Buffer.byteLength(value, 'utf8') <= 72, {
    message: 'Password must be at most 72 bytes',
  })
  .meta({
    description: 'Password (8-72 characters)',
    example: 'S3cure-Passw0rd',
    format: 'password',
  });

export const createUserSchema = {
  body: z
    .object({
      name: userNameSchema,
      email: userEmailSchema,
      password: passwordSchema,
      role: userRoleSchema.optional(),
      roleId: z.string().uuid().optional().nullable(),
      username: z.string().trim().min(2).max(80).optional().nullable(),
      displayName: z.string().trim().min(2).max(150).optional(),
      phone: z.string().trim().max(30).optional(),
      isActive: z.boolean().optional(),
      organizationId: z.string().uuid().optional().nullable(),
    })
    .meta({
      id: 'CreateUserRequest',
      description: 'Payload for creating a user. `role` defaults to `user`.',
    }),
};

export const updateUserSchema = {
  params: z.object({
    id: userIdSchema,
  }),
  body: z
    .object({
      name: userNameSchema.optional(),
      email: userEmailSchema.optional(),
      role: userRoleSchema.optional(),
      roleId: z.string().uuid().optional().nullable(),
      username: z.string().trim().min(2).max(80).optional().nullable(),
      displayName: z.string().trim().min(2).max(150).optional(),
      phone: z.string().trim().max(30).optional(),
      isActive: z.boolean().optional(),
      organizationId: z.string().uuid().optional().nullable(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update',
    })
    .meta({
      id: 'UpdateUserRequest',
      description: 'Partial update. At least one field must be provided.',
      minProperties: 1,
    }),
};

export const userIdParamSchema = {
  params: z.object({
    id: userIdSchema,
  }),
};

export type CreateUserDto = z.infer<typeof createUserSchema.body>;
export type UpdateUserDto = z.infer<typeof updateUserSchema.body>;
