import type { CompensationLine } from './entities/compensation-line.entity';
import type { Compensation } from './entities/compensation.entity';
import type { PayrollItem } from './entities/payroll-item.entity';
import type { PayrollLine } from './entities/payroll-line.entity';
import type { PayrollRun } from './entities/payroll-run.entity';

export interface MoneyLineView {
  id: string;
  label: string;
  kind: string;
  amount: string;
}

export interface CompensationView {
  id: string;
  organizationId: string;
  employeeId: string;
  effectiveFrom: string;
  currency: string;
  lines: MoneyLineView[];
  createdAt: string;
  updatedAt: string;
}

export interface PayrollRunView {
  id: string;
  organizationId: string;
  period: string;
  paymentDate: string;
  currency: string;
  status: string;
  finalizedById: string | null;
  finalizedAt: string | null;
  paidAt: string | null;
  paymentReference: string;
  createdAt: string;
  updatedAt: string;
}

export interface PayrollItemView {
  id: string;
  runId: string;
  employeeId: string;
  compensationId: string;
  employeeName: string;
  employeeCode: string;
  jobTitle: string;
  departmentName: string;
  gross: string;
  deductions: string;
  net: string;
  lines: MoneyLineView[];
  period?: string;
  paymentDate?: string;
  currency?: string;
  status?: string;
  createdAt: string;
  updatedAt: string;
}

const lineView = (l: CompensationLine | PayrollLine): MoneyLineView => ({
  id: l.id,
  label: l.label,
  kind: l.kind,
  amount: Number(l.amount).toFixed(2),
});

export const compensationView = (c: Compensation): CompensationView => ({
  id: c.id,
  organizationId: c.organizationId,
  employeeId: c.employeeId,
  effectiveFrom: c.effectiveFrom,
  currency: c.currency,
  lines: (c.lines ?? []).map(lineView),
  createdAt: c.createdAt.toISOString(),
  updatedAt: c.updatedAt.toISOString(),
});

export const payrollRunView = (r: PayrollRun): PayrollRunView => ({
  id: r.id,
  organizationId: r.organizationId,
  period: r.period,
  paymentDate: r.paymentDate,
  currency: r.currency,
  status: r.status,
  finalizedById: r.finalizedById ?? null,
  finalizedAt: r.finalizedAt ? r.finalizedAt.toISOString() : null,
  paidAt: r.paidAt ? r.paidAt.toISOString() : null,
  paymentReference: r.paymentReference,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});

export const payrollItemView = (item: PayrollItem): PayrollItemView => ({
  id: item.id,
  runId: item.runId,
  employeeId: item.employeeId,
  compensationId: item.compensationId,
  employeeName: item.employeeName,
  employeeCode: item.employeeCode,
  jobTitle: item.jobTitle,
  departmentName: item.departmentName,
  gross: Number(item.gross).toFixed(2),
  deductions: Number(item.deductions).toFixed(2),
  net: Number(item.net).toFixed(2),
  lines: (item.lines ?? []).map(lineView),
  ...(item.run && {
    period: item.run.period,
    paymentDate: item.run.paymentDate,
    currency: item.run.currency,
    status: item.run.status,
  }),
  createdAt: item.createdAt.toISOString(),
  updatedAt: item.updatedAt.toISOString(),
});
