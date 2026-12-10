import { z } from 'zod';

export const REPORT_KINDS = ['employees', 'attendance', 'leave', 'payroll'] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

export const reportKindParamSchema = {
  params: z.object({
    kind: z.enum(REPORT_KINDS),
  }),
};
