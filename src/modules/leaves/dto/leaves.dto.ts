import { z } from 'zod';

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const uuidParamSchema = {
  params: z.object({ id: z.string().uuid('Invalid ID format') }),
};

export const createLeaveTypeSchema = {
  body: z
    .object({
      name: z.string().trim().min(1).max(80),
      code: z.string().trim().min(1).max(30),
      description: z.string().trim().max(500).default(''),
      isPaid: z.boolean().default(true),
      isActive: z.boolean().default(true),
      requiresBalance: z.boolean().default(true),
    })
    .meta({ id: 'CreateLeaveTypeRequest' }),
};

export const updateLeaveTypeSchema = {
  params: z.object({ id: z.string().uuid('Invalid leave type ID format') }),
  body: z
    .object({
      name: z.string().trim().min(1).max(80).optional(),
      description: z.string().trim().max(500).optional(),
      isPaid: z.boolean().optional(),
      isActive: z.boolean().optional(),
      requiresBalance: z.boolean().optional(),
    })
    .refine((d) => Object.keys(d).length > 0, {
      message: 'At least one field must be provided for update',
    })
    .meta({ id: 'UpdateLeaveTypeRequest', minProperties: 1 }),
};

export const createLeaveBalanceSchema = {
  body: z
    .object({
      employeeId: z.string().uuid(),
      leaveTypeId: z.string().uuid(),
      year: z.number().int().min(2000).max(2100),
      allocated: z.number().int().min(0).max(366),
    })
    .meta({ id: 'CreateLeaveBalanceRequest' }),
};

export const updateLeaveBalanceSchema = {
  params: z.object({ id: z.string().uuid('Invalid leave balance ID format') }),
  body: z
    .object({
      allocated: z.number().int().min(0).max(366),
    })
    .meta({ id: 'UpdateLeaveBalanceRequest' }),
};

export const createLeaveRequestSchema = {
  body: z
    .object({
      employeeId: z.string().uuid().optional(),
      leaveTypeId: z.string().uuid(),
      startDate: z.string().regex(dateRegex, 'startDate must be YYYY-MM-DD'),
      endDate: z.string().regex(dateRegex, 'endDate must be YYYY-MM-DD'),
      reason: z.string().trim().min(1).max(1000),
    })
    .refine((d) => d.endDate >= d.startDate, {
      message: 'endDate must be on or after startDate',
      path: ['endDate'],
    })
    .refine((d) => d.startDate.slice(0, 4) === d.endDate.slice(0, 4), {
      message: 'Cross-year leave requests must be split into separate requests per year',
      path: ['endDate'],
    })
    .meta({ id: 'CreateLeaveRequestRequest' }),
};

export const reviewLeaveRequestSchema = {
  params: z.object({ id: z.string().uuid('Invalid leave request ID format') }),
  body: z
    .object({
      reviewNote: z.string().trim().max(1000).optional(),
    })
    .optional()
    .default({})
    .meta({ id: 'ReviewLeaveRequestRequest' }),
};

export type CreateLeaveTypeDto = z.infer<typeof createLeaveTypeSchema.body>;
export type UpdateLeaveTypeDto = z.infer<typeof updateLeaveTypeSchema.body>;
export type CreateLeaveBalanceDto = z.infer<typeof createLeaveBalanceSchema.body>;
export type UpdateLeaveBalanceDto = z.infer<typeof updateLeaveBalanceSchema.body>;
export type CreateLeaveRequestDto = z.infer<typeof createLeaveRequestSchema.body>;
export type ReviewLeaveRequestDto = z.infer<typeof reviewLeaveRequestSchema.body>;
