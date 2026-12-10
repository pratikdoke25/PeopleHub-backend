import { Injectable } from '@nestjs/common';
import { DataSource, IsNull, type EntityManager, type Repository } from 'typeorm';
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
import { NotificationService } from '../notifications/notification.service';
import { PermissionService, type ResolvedActorContext } from '../rbac/permission.service';
import type {
  CreateLeaveBalanceDto,
  CreateLeaveRequestDto,
  CreateLeaveTypeDto,
  ReviewLeaveRequestDto,
  UpdateLeaveBalanceDto,
  UpdateLeaveTypeDto,
} from './dto/leaves.dto';
import { LeaveBalance } from './entities/leave-balance.entity';
import { LeaveRequest } from './entities/leave-request.entity';
import { LeaveType } from './entities/leave-type.entity';

const inclusiveDays = (startYmd: string, endYmd: string): number => {
  const [sy, sm, sd] = startYmd.split('-').map(Number);
  const [ey, em, ed] = endYmd.split('-').map(Number);
  const startMs = Date.UTC(sy!, sm! - 1, sd!);
  const endMs = Date.UTC(ey!, em! - 1, ed!);
  return Math.floor((endMs - startMs) / 86_400_000) + 1;
};

@Injectable()
export class LeavesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly permissions: PermissionService,
    private readonly employees: EmployeeRepository,
    private readonly notifications: NotificationService,
    private readonly audit: AuditService,
  ) {}

  private get typeRepo(): Repository<LeaveType> {
    return this.dataSource.getRepository(LeaveType);
  }

  private get balanceRepo(): Repository<LeaveBalance> {
    return this.dataSource.getRepository(LeaveBalance);
  }

  private get requestRepo(): Repository<LeaveRequest> {
    return this.dataSource.getRepository(LeaveRequest);
  }

  // ---- Leave Types ----

  public async listLeaveTypes(
    actor: AuthUser,
    tenantId: string | undefined,
    list: ListOptions = {},
  ): Promise<Page<LeaveType>> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }
    const qb = this.typeRepo
      .createQueryBuilder('lt')
      .where('lt.organization_id = :orgId', { orgId: ctx.organizationId });

    if (list.search) {
      qb.andWhere('(lt.name ILIKE :q OR lt.code ILIKE :q)', { q: `%${list.search}%` });
    }
    qb.orderBy('lt.name', 'ASC').addOrderBy('lt.id', 'ASC');
    if (list.page) {
      qb.skip((list.page.no - 1) * list.page.size).take(list.page.size);
    }
    const [items, total] = await qb.getManyAndCount();
    return { items, total };
  }

  public async getLeaveType(
    actor: AuthUser,
    id: string,
    tenantId?: string,
  ): Promise<LeaveType> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }
    const lt = await this.typeRepo.findOneBy({ id, organizationId: ctx.organizationId });
    if (!lt) throw new NotFoundError(`Leave type with id '${id}' not found`);
    return lt;
  }

  public async createLeaveType(
    actor: AuthUser,
    input: CreateLeaveTypeDto,
    tenantId?: string,
    requestId?: string,
  ): Promise<LeaveType> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }
    if (ctx.scope !== 'organization') {
      throw new ForbiddenError('Only organization administrators can configure leave types');
    }

    try {
      const created = await this.typeRepo.save(
        this.typeRepo.create({
          organizationId: ctx.organizationId,
          name: input.name,
          code: input.code,
          description: input.description,
          isPaid: input.isPaid,
          isActive: input.isActive,
          requiresBalance: input.requiresBalance,
        }),
      );
      await this.audit.record({
        organizationId: ctx.organizationId,
        actorId: actor.id,
        action: 'leave_type.created',
        targetType: 'leave_type',
        targetId: created.id,
        details: { code: created.code },
        requestId,
      });
      return created;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError(`Leave type with code '${input.code}' already exists`);
      }
      throw error;
    }
  }

  public async updateLeaveType(
    actor: AuthUser,
    id: string,
    input: UpdateLeaveTypeDto,
    tenantId?: string,
    requestId?: string,
  ): Promise<LeaveType> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }
    if (ctx.scope !== 'organization') {
      throw new ForbiddenError('Only organization administrators can update leave types');
    }

    const existing = await this.typeRepo.findOneBy({ id, organizationId: ctx.organizationId });
    if (!existing) throw new NotFoundError(`Leave type with id '${id}' not found`);

    await this.typeRepo.update(
      { id: existing.id },
      {
        ...(input.name !== undefined && { name: input.name }),
        ...(input.description !== undefined && { description: input.description }),
        ...(input.isPaid !== undefined && { isPaid: input.isPaid }),
        ...(input.isActive !== undefined && { isActive: input.isActive }),
        ...(input.requiresBalance !== undefined && { requiresBalance: input.requiresBalance }),
      },
    );

    const updated = (await this.typeRepo.findOneBy({ id: existing.id }))!;
    await this.audit.record({
      organizationId: ctx.organizationId,
      actorId: actor.id,
      action: 'leave_type.updated',
      targetType: 'leave_type',
      targetId: updated.id,
      details: { updatedFields: Object.keys(input) },
      requestId,
    });
    return updated;
  }

  // ---- Leave Balances ----

  public async listLeaveBalances(
    actor: AuthUser,
    tenantId: string | undefined,
    list: ListOptions = {},
    filters: { employeeId?: string; leaveTypeId?: string; year?: number } = {},
  ): Promise<Page<LeaveBalance>> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }

    const qb = this.balanceRepo
      .createQueryBuilder('lb')
      .where('lb.organization_id = :orgId', { orgId: ctx.organizationId });

    await this.applyEmployeeScope(qb, 'lb', ctx);

    if (filters.employeeId) qb.andWhere('lb.employee_id = :employeeId', { employeeId: filters.employeeId });
    if (filters.leaveTypeId) qb.andWhere('lb.leave_type_id = :leaveTypeId', { leaveTypeId: filters.leaveTypeId });
    if (filters.year !== undefined) qb.andWhere('lb.year = :year', { year: filters.year });

    qb.orderBy('lb.year', 'DESC').addOrderBy('lb.id', 'ASC');
    if (list.page) {
      qb.skip((list.page.no - 1) * list.page.size).take(list.page.size);
    }
    const [items, total] = await qb.getManyAndCount();
    return { items, total };
  }

  public async getLeaveBalance(
    actor: AuthUser,
    id: string,
    tenantId?: string,
  ): Promise<LeaveBalance> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }
    const lb = await this.balanceRepo.findOneBy({ id, organizationId: ctx.organizationId });
    if (!lb) throw new NotFoundError(`Leave balance with id '${id}' not found`);
    await this.assertEmployeeVisible(ctx, lb.employeeId, `Leave balance with id '${id}' not found`);
    return lb;
  }

  public async createLeaveBalance(
    actor: AuthUser,
    input: CreateLeaveBalanceDto,
    tenantId?: string,
    requestId?: string,
  ): Promise<LeaveBalance> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }
    if (ctx.scope !== 'organization') {
      throw new ForbiddenError('Only organization administrators can allocate leave balances');
    }

    const emp = await this.dataSource.getRepository(Employee).findOne({
      where: { id: input.employeeId, organizationId: ctx.organizationId, archivedAt: IsNull() },
    });
    if (!emp) throw new BadRequestError(`Employee '${input.employeeId}' not found in organization`);

    const lt = await this.typeRepo.findOneBy({
      id: input.leaveTypeId,
      organizationId: ctx.organizationId,
    });
    if (!lt) throw new BadRequestError(`Leave type '${input.leaveTypeId}' not found in organization`);

    try {
      const created = await this.balanceRepo.save(
        this.balanceRepo.create({
          organizationId: ctx.organizationId,
          employeeId: emp.id,
          leaveTypeId: lt.id,
          year: input.year,
          allocated: input.allocated,
          used: 0,
        }),
      );
      await this.audit.record({
        organizationId: ctx.organizationId,
        actorId: actor.id,
        action: 'leave_balance.created',
        targetType: 'leave_balance',
        targetId: created.id,
        details: { employeeId: emp.id, leaveTypeId: lt.id, year: input.year, allocated: input.allocated },
        requestId,
      });
      return created;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError('Leave balance already exists for this employee, leave type, and year');
      }
      throw error;
    }
  }

  public async updateLeaveBalance(
    actor: AuthUser,
    id: string,
    input: UpdateLeaveBalanceDto,
    tenantId?: string,
    requestId?: string,
  ): Promise<LeaveBalance> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }
    if (ctx.scope !== 'organization') {
      throw new ForbiddenError('Only organization administrators can update leave balances');
    }

    const existing = await this.balanceRepo.findOneBy({ id, organizationId: ctx.organizationId });
    if (!existing) throw new NotFoundError(`Leave balance with id '${id}' not found`);

    if (input.allocated < existing.used) {
      throw new BadRequestError(
        `Allocated days (${input.allocated}) cannot be less than already used days (${existing.used})`,
      );
    }

    await this.balanceRepo.update({ id: existing.id }, { allocated: input.allocated });
    const updated = (await this.balanceRepo.findOneBy({ id: existing.id }))!;

    await this.audit.record({
      organizationId: ctx.organizationId,
      actorId: actor.id,
      action: 'leave_balance.updated',
      targetType: 'leave_balance',
      targetId: updated.id,
      details: { allocated: input.allocated },
      requestId,
    });
    return updated;
  }

  // ---- Leave Requests ----

  public async listLeaveRequests(
    actor: AuthUser,
    tenantId: string | undefined,
    list: ListOptions = {},
    filters: { employeeId?: string; leaveTypeId?: string; status?: string; year?: number } = {},
  ): Promise<Page<LeaveRequest>> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }

    const qb = this.requestRepo
      .createQueryBuilder('lr')
      .where('lr.organization_id = :orgId', { orgId: ctx.organizationId });

    await this.applyEmployeeScope(qb, 'lr', ctx);

    if (filters.employeeId) qb.andWhere('lr.employee_id = :employeeId', { employeeId: filters.employeeId });
    if (filters.leaveTypeId) qb.andWhere('lr.leave_type_id = :leaveTypeId', { leaveTypeId: filters.leaveTypeId });
    if (filters.status) qb.andWhere('lr.status = :status', { status: filters.status });
    if (filters.year !== undefined) {
      qb.andWhere('lr.start_date >= :ys AND lr.start_date <= :ye', {
        ys: `${filters.year}-01-01`,
        ye: `${filters.year}-12-31`,
      });
    }
    if (list.search) {
      qb.andWhere('(lr.reason ILIKE :q OR lr.status ILIKE :q)', { q: `%${list.search}%` });
    }

    qb.orderBy('lr.created_at', 'DESC').addOrderBy('lr.id', 'ASC');
    if (list.page) {
      qb.skip((list.page.no - 1) * list.page.size).take(list.page.size);
    }
    const [items, total] = await qb.getManyAndCount();
    return { items, total };
  }

  public async getLeaveRequest(
    actor: AuthUser,
    id: string,
    tenantId?: string,
  ): Promise<LeaveRequest> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }
    const lr = await this.requestRepo.findOneBy({ id, organizationId: ctx.organizationId });
    if (!lr) throw new NotFoundError(`Leave request with id '${id}' not found`);
    await this.assertEmployeeVisible(ctx, lr.employeeId, `Leave request with id '${id}' not found`);
    return lr;
  }

  public async createLeaveRequest(
    actor: AuthUser,
    input: CreateLeaveRequestDto,
    tenantId?: string,
    requestId?: string,
  ): Promise<LeaveRequest> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }

    let applicant: Employee | null = ctx.employee;
    if (input.employeeId) {
      if (ctx.scope !== 'organization' && input.employeeId !== ctx.employee?.id) {
        throw new ForbiddenError('You can only submit leave requests for yourself');
      }
      applicant = await this.dataSource.getRepository(Employee).findOne({
        where: {
          id: input.employeeId,
          organizationId: ctx.organizationId,
          archivedAt: IsNull(),
        },
      });
    }

    if (!applicant || applicant.status !== 'active') {
      throw new BadRequestError('An active employee profile is required to submit leave');
    }

    const leaveType = await this.typeRepo.findOneBy({
      id: input.leaveTypeId,
      organizationId: ctx.organizationId,
    });
    if (!leaveType || !leaveType.isActive) {
      throw new BadRequestError('Leave type does not exist or is inactive');
    }

    const days = inclusiveDays(input.startDate, input.endDate);
    const year = Number(input.startDate.slice(0, 4));

    // Check overlapping pending/approved requests
    const overlap = await this.requestRepo
      .createQueryBuilder('lr')
      .where('lr.employee_id = :employeeId', { employeeId: applicant.id })
      .andWhere("lr.status IN ('pending', 'approved')")
      .andWhere('lr.start_date <= :endDate AND lr.end_date >= :startDate', {
        startDate: input.startDate,
        endDate: input.endDate,
      })
      .getOne();

    if (overlap) {
      throw new ConflictError('Employee already has an overlapping leave request for these dates');
    }

    if (leaveType.requiresBalance) {
      const balance = await this.balanceRepo.findOneBy({
        employeeId: applicant.id,
        leaveTypeId: leaveType.id,
        year,
      });
      if (!balance || balance.allocated - balance.used < days) {
        throw new ConflictError('Insufficient leave balance for this request');
      }
    }

    const created = await this.requestRepo.save(
      this.requestRepo.create({
        organizationId: ctx.organizationId,
        employeeId: applicant.id,
        leaveTypeId: leaveType.id,
        startDate: input.startDate,
        endDate: input.endDate,
        days,
        reason: input.reason,
        status: 'pending',
      }),
    );

    await this.audit.record({
      organizationId: ctx.organizationId,
      actorId: actor.id,
      action: 'leave_request.created',
      targetType: 'leave_request',
      targetId: created.id,
      details: { employeeId: applicant.id, days, startDate: input.startDate, endDate: input.endDate },
      requestId,
    });

    if (applicant.managerId) {
      const mgr = await this.dataSource
        .getRepository(Employee)
        .findOneBy({ id: applicant.managerId });
      if (mgr?.userId) {
        await this.notifications.notifyUser({
          userId: mgr.userId,
          category: 'leave',
          title: 'New leave request pending approval',
          body: `${applicant.firstName} ${applicant.lastName} requested ${days} day(s) of ${leaveType.name} (${input.startDate} to ${input.endDate}).`,
          targetId: created.id,
        });
      }
    }

    return created;
  }

  public async approveLeaveRequest(
    actor: AuthUser,
    id: string,
    input: ReviewLeaveRequestDto,
    tenantId?: string,
    requestId?: string,
  ): Promise<LeaveRequest> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }
    if (ctx.scope === 'self') {
      throw new ForbiddenError('Employees cannot approve leave requests');
    }

    const updated = await this.dataSource.transaction(async (em) => {
      const reqRepo = em.getRepository(LeaveRequest);
      const lr = await reqRepo
        .createQueryBuilder('lr')
        .setLock('pessimistic_write')
        .where('lr.id = :id AND lr.organization_id = :orgId', {
          id,
          orgId: ctx.organizationId,
        })
        .getOne();

      if (!lr) {
        throw new NotFoundError(`Leave request with id '${id}' not found`);
      }

      await this.assertEmployeeVisible(
        ctx,
        lr.employeeId,
        `Leave request with id '${id}' not found`,
        em,
      );

      const applicant = await em
        .getRepository(Employee)
        .createQueryBuilder('e')
        .setLock('pessimistic_write')
        .where('e.id = :empId', { empId: lr.employeeId })
        .getOne();

      if (applicant?.userId === actor.id) {
        throw new ForbiddenError('Self-approval of leave requests is not permitted');
      }

      if (lr.status !== 'pending') {
        throw new ConflictError(`Only pending leave requests can be approved (current: ${lr.status})`);
      }

      const leaveType = await em.getRepository(LeaveType).findOneBy({ id: lr.leaveTypeId });
      if (leaveType?.requiresBalance) {
        const year = Number(lr.startDate.slice(0, 4));
        const balance = await em
          .getRepository(LeaveBalance)
          .createQueryBuilder('lb')
          .setLock('pessimistic_write')
          .where(
            'lb.employee_id = :empId AND lb.leave_type_id = :ltId AND lb.year = :year',
            { empId: lr.employeeId, ltId: lr.leaveTypeId, year },
          )
          .getOne();

        if (!balance || balance.used + lr.days > balance.allocated) {
          throw new ConflictError('Insufficient leave balance at approval time');
        }

        await em
          .getRepository(LeaveBalance)
          .update({ id: balance.id }, { used: balance.used + lr.days });
      }

      await reqRepo.update(
        { id: lr.id },
        {
          status: 'approved',
          reviewedById: actor.id,
          reviewedAt: new Date(),
          reviewNote: input?.reviewNote ?? '',
        },
      );

      await this.audit.record(
        {
          organizationId: lr.organizationId,
          actorId: actor.id,
          action: 'leave_request.approved',
          targetType: 'leave_request',
          targetId: lr.id,
          details: { days: lr.days },
          requestId,
        },
        em,
      );

      if (applicant?.userId) {
        await this.notifications.notifyUser(
          {
            userId: applicant.userId,
            category: 'leave',
            title: 'Leave request approved',
            body: `Your leave request (${lr.startDate} to ${lr.endDate}) has been approved.`,
            targetId: lr.id,
          },
          em,
        );
      }

      return (await reqRepo.findOneBy({ id: lr.id }))!;
    });

    return updated;
  }

  public async rejectLeaveRequest(
    actor: AuthUser,
    id: string,
    input: ReviewLeaveRequestDto,
    tenantId?: string,
    requestId?: string,
  ): Promise<LeaveRequest> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }
    if (ctx.scope === 'self') {
      throw new ForbiddenError('Employees cannot reject leave requests');
    }

    return this.dataSource.transaction(async (em) => {
      const reqRepo = em.getRepository(LeaveRequest);
      const lr = await reqRepo
        .createQueryBuilder('lr')
        .setLock('pessimistic_write')
        .where('lr.id = :id AND lr.organization_id = :orgId', {
          id,
          orgId: ctx.organizationId,
        })
        .getOne();

      if (!lr) {
        throw new NotFoundError(`Leave request with id '${id}' not found`);
      }

      await this.assertEmployeeVisible(
        ctx,
        lr.employeeId,
        `Leave request with id '${id}' not found`,
        em,
      );

      const applicant = await em.getRepository(Employee).findOneBy({ id: lr.employeeId });
      if (applicant?.userId === actor.id) {
        throw new ForbiddenError('You cannot reject your own leave request');
      }

      if (lr.status !== 'pending') {
        throw new ConflictError(`Only pending leave requests can be rejected (current: ${lr.status})`);
      }

      await reqRepo.update(
        { id: lr.id },
        {
          status: 'rejected',
          reviewedById: actor.id,
          reviewedAt: new Date(),
          reviewNote: input?.reviewNote ?? '',
        },
      );

      await this.audit.record(
        {
          organizationId: lr.organizationId,
          actorId: actor.id,
          action: 'leave_request.rejected',
          targetType: 'leave_request',
          targetId: lr.id,
          details: { reviewNote: input?.reviewNote ?? '' },
          requestId,
        },
        em,
      );

      if (applicant?.userId) {
        await this.notifications.notifyUser(
          {
            userId: applicant.userId,
            category: 'leave',
            title: 'Leave request rejected',
            body: `Your leave request (${lr.startDate} to ${lr.endDate}) was rejected.`,
            targetId: lr.id,
          },
          em,
        );
      }

      return (await reqRepo.findOneBy({ id: lr.id }))!;
    });
  }

  public async cancelLeaveRequest(
    actor: AuthUser,
    id: string,
    tenantId?: string,
    requestId?: string,
  ): Promise<LeaveRequest> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }

    return this.dataSource.transaction(async (em) => {
      const reqRepo = em.getRepository(LeaveRequest);
      const lr = await reqRepo
        .createQueryBuilder('lr')
        .setLock('pessimistic_write')
        .where('lr.id = :id AND lr.organization_id = :orgId', {
          id,
          orgId: ctx.organizationId,
        })
        .getOne();

      if (!lr) {
        throw new NotFoundError(`Leave request with id '${id}' not found`);
      }

      const applicant = await em.getRepository(Employee).findOneBy({ id: lr.employeeId });
      if (!applicant || applicant.userId !== actor.id) {
        throw new ForbiddenError('Only the applicant can cancel a leave request');
      }

      if (lr.status !== 'pending') {
        throw new ConflictError(`Only pending leave requests can be cancelled (current: ${lr.status})`);
      }

      await reqRepo.update({ id: lr.id }, { status: 'cancelled' });

      await this.audit.record(
        {
          organizationId: lr.organizationId,
          actorId: actor.id,
          action: 'leave_request.cancelled',
          targetType: 'leave_request',
          targetId: lr.id,
          requestId,
        },
        em,
      );

      return (await reqRepo.findOneBy({ id: lr.id }))!;
    });
  }

  private async applyEmployeeScope(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    qb: any,
    alias: string,
    ctx: ResolvedActorContext,
  ): Promise<void> {
    if (ctx.scope === 'organization') return;
    if (ctx.scope === 'self') {
      if (!ctx.employee) {
        qb.andWhere('1 = 0');
        return;
      }
      qb.andWhere(`${alias}.employee_id = :selfEmpId`, { selfEmpId: ctx.employee.id });
      return;
    }
    const ids = await this.employees.getTeamEmployeeIds(ctx.organizationId!, ctx.employee);
    if (ids.length === 0) {
      qb.andWhere('1 = 0');
      return;
    }
    qb.andWhere(`${alias}.employee_id IN (:...teamIds)`, { teamIds: ids });
  }

  private async assertEmployeeVisible(
    ctx: ResolvedActorContext,
    employeeId: string,
    notFoundMsg: string,
    manager?: EntityManager,
  ): Promise<void> {
    if (ctx.scope === 'organization') return;
    if (ctx.scope === 'self') {
      if (ctx.employee?.id !== employeeId) throw new NotFoundError(notFoundMsg);
      return;
    }
    const ids = await this.employees.getTeamEmployeeIds(
      ctx.organizationId!,
      ctx.employee,
      manager,
    );
    if (!ids.includes(employeeId)) throw new NotFoundError(notFoundMsg);
  }
}
