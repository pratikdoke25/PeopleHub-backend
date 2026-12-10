import { z } from 'zod';
import { PAYROLL_LINE_KINDS } from '../entities/compensation-line.entity';

const firstOfMonthRegex = /^\d{4}-\d{2}-01$/;
const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

const moneySchema = z
  .union([z.number(), z.string()])
  .transform((v) => Number(v))
  .refine((v) => Number.isFinite(v) && v >= 0, {
    message: 'Amount must be a non-negative number',
  })
  .refine((v) => Math.round(v * 100) === Number((v * 100).toFixed(6)), {
    message: 'Amount can have at most 2 decimal places',
  });

export const uuidParamSchema = {
  params: z.object({ id: z.string().uuid('Invalid ID format') }),
};

export const createCompensationSchema = {
  body: z
    .object({
      employeeId: z.string().uuid(),
      effectiveFrom: z
        .string()
        .regex(firstOfMonthRegex, 'effectiveFrom must be the first day of a month (YYYY-MM-01)'),
      currency: z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z]{3}$/, 'currency must be a 3-letter ISO code')
        .optional(),
      lines: z
        .array(
          z.object({
            label: z.string().trim().min(1).max(100),
            kind: z.enum(PAYROLL_LINE_KINDS),
            amount: moneySchema,
          }),
        )
        .min(1, 'At least one compensation line is required'),
    })
    .meta({ id: 'CreateCompensationRequest' }),
};

export const createPayrollRunSchema = {
  body: z
    .object({
      period: z
        .string()
        .regex(firstOfMonthRegex, 'period must be the first day of a month (YYYY-MM-01)'),
      paymentDate: z.string().regex(dateRegex, 'paymentDate must be YYYY-MM-DD'),
      currency: z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z]{3}$/, 'currency must be a 3-letter ISO code')
        .optional(),
    })
    .meta({ id: 'CreatePayrollRunRequest' }),
};

export const recordPaymentSchema = {
  params: z.object({ id: z.string().uuid('Invalid payroll run ID format') }),
  body: z
    .object({
      paymentReference: z.string().trim().min(1).max(150),
    })
    .meta({ id: 'RecordPaymentRequest' }),
};

export type CreateCompensationDto = z.infer<typeof createCompensationSchema.body>;
export type CreatePayrollRunDto = z.infer<typeof createPayrollRunSchema.body>;
export type RecordPaymentDto = z.infer<typeof recordPaymentSchema.body>;
