import { z } from 'zod';
import { ATTENDANCE_STATUSES } from '../entities/attendance-record.entity';

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const attendanceIdSchema = z.string().uuid('Invalid attendance ID format');

export const checkInSchema = {
  body: z
    .object({
      notes: z.string().trim().max(500).optional(),
    })
    .optional()
    .default({})
    .meta({ id: 'CheckInRequest' }),
};

export const checkOutSchema = {
  body: z
    .object({
      breakMinutes: z.number().int().min(0).max(480).optional(),
      notes: z.string().trim().max(500).optional(),
    })
    .optional()
    .default({})
    .meta({ id: 'CheckOutRequest' }),
};

export const createAttendanceSchema = {
  body: z
    .object({
      employeeId: z.string().uuid(),
      date: z.string().regex(dateRegex, 'date must be YYYY-MM-DD'),
      checkIn: z.string().datetime().nullable().optional(),
      checkOut: z.string().datetime().nullable().optional(),
      breakMinutes: z.number().int().min(0).max(480).default(0),
      status: z.enum(ATTENDANCE_STATUSES),
      notes: z.string().trim().max(500).default(''),
    })
    .refine((d) => !d.checkOut || (d.checkIn && new Date(d.checkOut) > new Date(d.checkIn)), {
      message: 'checkOut must be after checkIn',
      path: ['checkOut'],
    })
    .meta({ id: 'CreateAttendanceRequest' }),
};

export const updateAttendanceSchema = {
  params: z.object({ id: attendanceIdSchema }),
  body: z
    .object({
      checkIn: z.string().datetime().nullable().optional(),
      checkOut: z.string().datetime().nullable().optional(),
      breakMinutes: z.number().int().min(0).max(480).optional(),
      status: z.enum(ATTENDANCE_STATUSES).optional(),
      notes: z.string().trim().max(500).optional(),
    })
    .refine((d) => Object.keys(d).length > 0, {
      message: 'At least one field must be provided for update',
    })
    .meta({ id: 'UpdateAttendanceRequest', minProperties: 1 }),
};

export const attendanceIdParamSchema = {
  params: z.object({ id: attendanceIdSchema }),
};

export type CheckInDto = z.infer<typeof checkInSchema.body>;
export type CheckOutDto = z.infer<typeof checkOutSchema.body>;
export type CreateAttendanceDto = z.infer<typeof createAttendanceSchema.body>;
export type UpdateAttendanceDto = z.infer<typeof updateAttendanceSchema.body>;
