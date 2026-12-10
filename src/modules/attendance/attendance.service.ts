import { Injectable } from '@nestjs/common';
import { DataSource, IsNull, Not, type Repository } from 'typeorm';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors/app-error';
import type { ListOptions, Page } from '../../common/pagination/pagination';
import { AuditService } from '../../common/services/audit.service';
import { isUniqueViolation } from '../../database';
import type { AuthUser } from '../auth/auth.types';
import { Employee } from '../employees/entities/employee.entity';
import { EmployeeRepository } from '../employees/employee.repository';
import { Organization } from '../organizations/entities/organization.entity';
import { PermissionService, type ResolvedActorContext } from '../rbac/permission.service';
import type {
  CheckInDto,
  CheckOutDto,
  CreateAttendanceDto,
  UpdateAttendanceDto,
} from './dto/attendance.dto';
import { AttendanceRecord, type AttendanceStatus } from './entities/attendance-record.entity';
import { computeWorkedMinutes } from './attendance.view';

const formatDateInTimeZone = (date: Date, timeZone: string): { ymd: string; minutes: number } => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hour = Number(map.hour === '24' ? '0' : map.hour);
  const minute = Number(map.minute);
  return {
    ymd: `${map.year}-${map.month}-${map.day}`,
    minutes: hour * 60 + minute,
  };
};

const timeToMinutes = (t: string): number => {
  const [h = '0', m = '0'] = t.split(':');
  return Number(h) * 60 + Number(m);
};

export interface AttendanceSummary {
  totalRecords: number;
  totalWorkedMinutes: number;
  byStatus: Record<AttendanceStatus, number>;
}

@Injectable()
export class AttendanceService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly permissions: PermissionService,
    private readonly employees: EmployeeRepository,
    private readonly audit: AuditService,
  ) {}

  private get repo(): Repository<AttendanceRecord> {
    return this.dataSource.getRepository(AttendanceRecord);
  }

  public async list(
    actor: AuthUser,
    tenantId: string | undefined,
    list: ListOptions,
    filters: { employeeId?: string; dateFrom?: string; dateTo?: string; status?: string } = {},
  ): Promise<Page<AttendanceRecord>> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }

    const qb = this.repo
      .createQueryBuilder('a')
      .where('a.organization_id = :orgId', { orgId: ctx.organizationId });

    await this.applyScope(qb, ctx);

    if (filters.employeeId) {
      qb.andWhere('a.employee_id = :employeeId', { employeeId: filters.employeeId });
    }
    if (filters.dateFrom) {
      qb.andWhere('a.date >= :dateFrom', { dateFrom: filters.dateFrom });
    }
    if (filters.dateTo) {
      qb.andWhere('a.date <= :dateTo', { dateTo: filters.dateTo });
    }
    if (filters.status) {
      qb.andWhere('a.status = :status', { status: filters.status });
    }
    if (list.search) {
      qb.andWhere('(a.notes ILIKE :q OR a.status ILIKE :q)', { q: `%${list.search}%` });
    }

    qb.orderBy('a.date', 'DESC').addOrderBy('a.id', 'ASC');
    if (list.page) {
      qb.skip((list.page.no - 1) * list.page.size).take(list.page.size);
    }

    const [items, total] = await qb.getManyAndCount();
    return { items, total };
  }

  public async getSummary(
    actor: AuthUser,
    tenantId: string | undefined,
    filters: { employeeId?: string; dateFrom?: string; dateTo?: string } = {},
  ): Promise<AttendanceSummary> {
    const { items } = await this.list(actor, tenantId, {}, filters);
    const byStatus: Record<AttendanceStatus, number> = {
      present: 0,
      late: 0,
      absent: 0,
      leave: 0,
      half_day: 0,
    };
    let totalWorkedMinutes = 0;

    for (const rec of items) {
      byStatus[rec.status] = (byStatus[rec.status] ?? 0) + 1;
      totalWorkedMinutes += computeWorkedMinutes(rec) ?? 0;
    }

    return {
      totalRecords: items.length,
      totalWorkedMinutes,
      byStatus,
    };
  }

  public async getById(
    actor: AuthUser,
    id: string,
    tenantId?: string,
  ): Promise<AttendanceRecord> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }

    const record = await this.repo.findOneBy({ id, organizationId: ctx.organizationId });
    if (!record) {
      throw new NotFoundError(`Attendance record with id '${id}' not found`);
    }

    if (ctx.scope === 'self') {
      if (ctx.employee?.id !== record.employeeId) {
        throw new NotFoundError(`Attendance record with id '${id}' not found`);
      }
    } else if (ctx.scope === 'team') {
      const ids = await this.employees.getTeamEmployeeIds(ctx.organizationId, ctx.employee);
      if (!ids.includes(record.employeeId)) {
        throw new NotFoundError(`Attendance record with id '${id}' not found`);
      }
    }

    return record;
  }

  public async checkIn(
    actor: AuthUser,
    input: CheckInDto,
    tenantId?: string,
    requestId?: string,
  ): Promise<AttendanceRecord> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId || !ctx.employee || ctx.employee.status !== 'active') {
      throw new ForbiddenError('An active linked employee profile is required to check in');
    }

    const org = await this.dataSource
      .getRepository(Organization)
      .findOneBy({ id: ctx.organizationId });
    const tz = org?.timezone ?? 'Asia/Kolkata';
    const now = new Date();
    const { ymd, minutes } = formatDateInTimeZone(now, tz);

    const open = await this.repo.findOne({
      where: { employeeId: ctx.employee.id, checkIn: Not(IsNull()), checkOut: IsNull() },
    });
    if (open) {
      throw new ConflictError('You already have an open attendance check-in');
    }

    const existingToday = await this.repo.findOneBy({ employeeId: ctx.employee.id, date: ymd });
    if (existingToday) {
      throw new ConflictError(`Attendance record already exists for ${ymd}`);
    }

    const shiftStartMinutes = timeToMinutes(org?.shiftStart ?? '09:00:00');
    const grace = org?.lateGraceMinutes ?? 0;
    const status: AttendanceStatus = minutes > shiftStartMinutes + grace ? 'late' : 'present';

    try {
      const created = await this.repo.save(
        this.repo.create({
          organizationId: ctx.organizationId,
          employeeId: ctx.employee.id,
          date: ymd,
          checkIn: now,
          checkOut: null,
          breakMinutes: 0,
          status,
          source: 'clock',
          notes: input?.notes ?? '',
        }),
      );

      await this.audit.record({
        organizationId: ctx.organizationId,
        actorId: actor.id,
        action: 'attendance.checked_in',
        targetType: 'attendance_record',
        targetId: created.id,
        details: { date: ymd, status },
        requestId,
      });

      return created;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError('An attendance record or open check-in already exists');
      }
      throw error;
    }
  }

  public async checkOut(
    actor: AuthUser,
    input: CheckOutDto,
    tenantId?: string,
    requestId?: string,
  ): Promise<AttendanceRecord> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId || !ctx.employee) {
      throw new ForbiddenError('An active linked employee profile is required to check out');
    }

    const open = await this.repo.findOne({
      where: {
        organizationId: ctx.organizationId,
        employeeId: ctx.employee.id,
        checkIn: Not(IsNull()),
        checkOut: IsNull(),
      },
    });
    if (!open || !open.checkIn) {
      throw new ConflictError('No open check-in found to check out');
    }

    const now = new Date();
    if (now <= open.checkIn) {
      throw new BadRequestError('Check-out time must be after check-in time');
    }

    const org = await this.dataSource
      .getRepository(Organization)
      .findOneBy({ id: ctx.organizationId });
    const elapsedMinutes = Math.floor((now.getTime() - open.checkIn.getTime()) / 60_000);
    const defaultBreak = Math.min(org?.breakMinutes ?? 0, elapsedMinutes);
    const breakMinutes = input?.breakMinutes ?? defaultBreak;

    await this.repo.update(
      { id: open.id },
      {
        checkOut: now,
        breakMinutes,
        ...(input?.notes !== undefined && { notes: input.notes }),
      },
    );

    const updated = (await this.repo.findOneBy({ id: open.id }))!;

    await this.audit.record({
      organizationId: ctx.organizationId,
      actorId: actor.id,
      action: 'attendance.checked_out',
      targetType: 'attendance_record',
      targetId: updated.id,
      details: { date: updated.date, breakMinutes },
      requestId,
    });

    return updated;
  }

  public async createManual(
    actor: AuthUser,
    input: CreateAttendanceDto,
    tenantId?: string,
    requestId?: string,
  ): Promise<AttendanceRecord> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }
    if (ctx.scope !== 'organization') {
      throw new ForbiddenError('Only organization administrators can create manual attendance records');
    }

    const emp = await this.dataSource.getRepository(Employee).findOne({
      where: { id: input.employeeId, organizationId: ctx.organizationId, archivedAt: IsNull() },
    });
    if (!emp) {
      throw new BadRequestError(`Employee '${input.employeeId}' not found in organization`);
    }

    const checkIn = input.checkIn ? new Date(input.checkIn) : null;
    const checkOut = input.checkOut ? new Date(input.checkOut) : null;
    if (checkOut && (!checkIn || checkOut <= checkIn)) {
      throw new BadRequestError('checkOut requires checkIn and must be after checkIn');
    }

    try {
      const created = await this.repo.save(
        this.repo.create({
          organizationId: ctx.organizationId,
          employeeId: emp.id,
          date: input.date,
          checkIn,
          checkOut,
          breakMinutes: input.breakMinutes,
          status: input.status,
          source: 'manual',
          notes: input.notes ?? '',
        }),
      );

      await this.audit.record({
        organizationId: ctx.organizationId,
        actorId: actor.id,
        action: 'attendance.manual_created',
        targetType: 'attendance_record',
        targetId: created.id,
        details: { employeeId: emp.id, date: created.date, status: created.status },
        requestId,
      });

      return created;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError(
          'An attendance record for this employee on that date or an open check-in already exists',
        );
      }
      throw error;
    }
  }

  public async updateManual(
    actor: AuthUser,
    id: string,
    input: UpdateAttendanceDto,
    tenantId?: string,
    requestId?: string,
  ): Promise<AttendanceRecord> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }
    if (ctx.scope !== 'organization') {
      throw new ForbiddenError('Only organization administrators can modify attendance records');
    }

    const existing = await this.repo.findOneBy({ id, organizationId: ctx.organizationId });
    if (!existing) {
      throw new NotFoundError(`Attendance record with id '${id}' not found`);
    }

    const nextCheckIn =
      input.checkIn !== undefined ? (input.checkIn ? new Date(input.checkIn) : null) : existing.checkIn;
    const nextCheckOut =
      input.checkOut !== undefined
        ? input.checkOut
          ? new Date(input.checkOut)
          : null
        : existing.checkOut;

    if (nextCheckOut && (!nextCheckIn || nextCheckOut <= nextCheckIn)) {
      throw new BadRequestError('checkOut requires checkIn and must be after checkIn');
    }

    try {
      await this.repo.update(
        { id: existing.id },
        {
          checkIn: nextCheckIn,
          checkOut: nextCheckOut,
          ...(input.breakMinutes !== undefined && { breakMinutes: input.breakMinutes }),
          ...(input.status !== undefined && { status: input.status }),
          ...(input.notes !== undefined && { notes: input.notes }),
          source: 'manual',
        },
      );
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError('Employee already has another open attendance record');
      }
      throw error;
    }

    const updated = (await this.repo.findOneBy({ id: existing.id }))!;

    await this.audit.record({
      organizationId: ctx.organizationId,
      actorId: actor.id,
      action: 'attendance.manual_corrected',
      targetType: 'attendance_record',
      targetId: updated.id,
      details: { updatedFields: Object.keys(input) },
      requestId,
    });

    return updated;
  }

  private async applyScope(
    qb: ReturnType<Repository<AttendanceRecord>['createQueryBuilder']>,
    ctx: ResolvedActorContext,
  ): Promise<void> {
    if (ctx.scope === 'organization') return;
    if (ctx.scope === 'self') {
      if (!ctx.employee) {
        qb.andWhere('1 = 0');
        return;
      }
      qb.andWhere('a.employee_id = :selfEmpId', { selfEmpId: ctx.employee.id });
      return;
    }
    const ids = await this.employees.getTeamEmployeeIds(ctx.organizationId!, ctx.employee);
    if (ids.length === 0) {
      qb.andWhere('1 = 0');
      return;
    }
    qb.andWhere('a.employee_id IN (:...teamIds)', { teamIds: ids });
  }
}
