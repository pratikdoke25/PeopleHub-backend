import type { LeaveBalance } from './entities/leave-balance.entity';
import type { LeaveRequest } from './entities/leave-request.entity';
import type { LeaveType } from './entities/leave-type.entity';

export interface LeaveTypeView {
  id: string;
  organizationId: string;
  name: string;
  code: string;
  description: string;
  isPaid: boolean;
  isActive: boolean;
  requiresBalance: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LeaveBalanceView {
  id: string;
  organizationId: string;
  employeeId: string;
  leaveTypeId: string;
  year: number;
  allocated: number;
  used: number;
  remaining: number;
  createdAt: string;
  updatedAt: string;
}

export interface LeaveRequestView {
  id: string;
  organizationId: string;
  employeeId: string;
  leaveTypeId: string;
  startDate: string;
  endDate: string;
  days: number;
  reason: string;
  status: string;
  reviewedById: string | null;
  reviewedAt: string | null;
  reviewNote: string;
  createdAt: string;
  updatedAt: string;
}

export const leaveTypeView = (lt: LeaveType): LeaveTypeView => ({
  id: lt.id,
  organizationId: lt.organizationId,
  name: lt.name,
  code: lt.code,
  description: lt.description,
  isPaid: lt.isPaid,
  isActive: lt.isActive,
  requiresBalance: lt.requiresBalance,
  createdAt: lt.createdAt.toISOString(),
  updatedAt: lt.updatedAt.toISOString(),
});

export const leaveBalanceView = (lb: LeaveBalance): LeaveBalanceView => ({
  id: lb.id,
  organizationId: lb.organizationId,
  employeeId: lb.employeeId,
  leaveTypeId: lb.leaveTypeId,
  year: lb.year,
  allocated: lb.allocated,
  used: lb.used,
  remaining: lb.allocated - lb.used,
  createdAt: lb.createdAt.toISOString(),
  updatedAt: lb.updatedAt.toISOString(),
});

export const leaveRequestView = (lr: LeaveRequest): LeaveRequestView => ({
  id: lr.id,
  organizationId: lr.organizationId,
  employeeId: lr.employeeId,
  leaveTypeId: lr.leaveTypeId,
  startDate: lr.startDate,
  endDate: lr.endDate,
  days: lr.days,
  reason: lr.reason,
  status: lr.status,
  reviewedById: lr.reviewedById ?? null,
  reviewedAt: lr.reviewedAt ? lr.reviewedAt.toISOString() : null,
  reviewNote: lr.reviewNote,
  createdAt: lr.createdAt.toISOString(),
  updatedAt: lr.updatedAt.toISOString(),
});
