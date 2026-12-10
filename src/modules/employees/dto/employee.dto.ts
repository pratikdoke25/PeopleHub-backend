import { z } from 'zod';
import { DOCUMENT_CATEGORIES } from '../entities/employee-document.entity';
import { EMPLOYEE_STATUSES, EMPLOYMENT_TYPES } from '../entities/employee.entity';

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const employeeIdSchema = z.string().uuid('Invalid employee ID format');
export const documentIdSchema = z.string().uuid('Invalid document ID format');

export const createEmployeeSchema = {
  body: z
    .object({
      employeeCode: z.string().trim().min(1).max(30),
      firstName: z.string().trim().min(1).max(80),
      lastName: z.string().trim().min(1).max(80),
      email: z.string().trim().toLowerCase().email().max(254),
      phone: z.string().trim().max(30).default(''),
      personalEmail: z.union([z.string().trim().toLowerCase().email().max(254), z.literal('')]).default(''),
      address: z.string().trim().max(2000).default(''),
      emergencyContactName: z.string().trim().max(150).default(''),
      emergencyContactPhone: z.string().trim().max(30).default(''),
      jobTitle: z.string().trim().min(1).max(120),
      departmentId: z.string().uuid(),
      managerId: z.string().uuid().nullable().optional(),
      userId: z.string().uuid().nullable().optional(),
      startDate: z.string().regex(dateRegex, 'startDate must be YYYY-MM-DD'),
      endDate: z.string().regex(dateRegex, 'endDate must be YYYY-MM-DD').nullable().optional(),
      employmentType: z.enum(EMPLOYMENT_TYPES).default('full_time'),
      status: z.enum(EMPLOYEE_STATUSES).default('active'),
      location: z.string().trim().max(120).default(''),
    })
    .refine((d) => !d.endDate || d.endDate >= d.startDate, {
      message: 'endDate must be on or after startDate',
      path: ['endDate'],
    })
    .meta({ id: 'CreateEmployeeRequest' }),
};

export const updateEmployeeSchema = {
  params: z.object({ id: employeeIdSchema }),
  body: z
    .object({
      employeeCode: z.string().trim().min(1).max(30).optional(),
      firstName: z.string().trim().min(1).max(80).optional(),
      lastName: z.string().trim().min(1).max(80).optional(),
      email: z.string().trim().toLowerCase().email().max(254).optional(),
      phone: z.string().trim().max(30).optional(),
      personalEmail: z
        .union([z.string().trim().toLowerCase().email().max(254), z.literal('')])
        .optional(),
      address: z.string().trim().max(2000).optional(),
      emergencyContactName: z.string().trim().max(150).optional(),
      emergencyContactPhone: z.string().trim().max(30).optional(),
      jobTitle: z.string().trim().min(1).max(120).optional(),
      departmentId: z.string().uuid().optional(),
      managerId: z.string().uuid().nullable().optional(),
      userId: z.string().uuid().nullable().optional(),
      startDate: z.string().regex(dateRegex, 'startDate must be YYYY-MM-DD').optional(),
      endDate: z.string().regex(dateRegex, 'endDate must be YYYY-MM-DD').nullable().optional(),
      employmentType: z.enum(EMPLOYMENT_TYPES).optional(),
      status: z.enum(EMPLOYEE_STATUSES).optional(),
      location: z.string().trim().max(120).optional(),
    })
    .refine((d) => Object.keys(d).length > 0, {
      message: 'At least one field must be provided for update',
    })
    .meta({ id: 'UpdateEmployeeRequest', minProperties: 1 }),
};

export const employeeIdParamSchema = {
  params: z.object({ id: employeeIdSchema }),
};

export const documentIdParamSchema = {
  params: z.object({ id: documentIdSchema }),
};

export const uploadDocumentBodySchema = z.object({
  title: z.string().trim().min(1).max(150),
  category: z.enum(DOCUMENT_CATEGORIES).default('other'),
});

export type CreateEmployeeDto = z.infer<typeof createEmployeeSchema.body>;
export type UpdateEmployeeDto = z.infer<typeof updateEmployeeSchema.body>;
export type UploadDocumentDto = z.infer<typeof uploadDocumentBodySchema>;
