import { Injectable } from '@nestjs/common';
import { DataSource, IsNull } from 'typeorm';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors/app-error';
import type { ListOptions, Page } from '../../common/pagination/pagination';
import { AuditService } from '../../common/services/audit.service';
import { isUniqueViolation } from '../../database';
import { AttendanceRecord } from '../attendance/entities/attendance-record.entity';
import type { AuthUser } from '../auth/auth.types';
import { AuthSession } from '../auth/entities/auth-session.entity';
import { RefreshToken } from '../auth/entities/refresh-token.entity';
import { Department } from '../departments/entities/department.entity';
import { LeaveRequest } from '../leaves/entities/leave-request.entity';
import { PermissionService, type ResolvedActorContext } from '../rbac/permission.service';
import { User } from '../users/entities/user.entity';
import type { CreateEmployeeDto, UpdateEmployeeDto } from './dto/employee.dto';
import { Employee } from './entities/employee.entity';
import { EmployeeRepository } from './employee.repository';

const SELF_EDITABLE_FIELDS = new Set<string>([
  'phone',
  'personalEmail',
  'address',
  'emergencyContactName',
  'emergencyContactPhone',
]);

@Injectable()
export class EmployeeService {
  constructor(
    private readonly employees: EmployeeRepository,
    private readonly permissions: PermissionService,
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  public async getMyProfile(actor: AuthUser, tenantId?: string): Promise<Employee> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.employee) {
      throw new NotFoundError('No employee profile linked to the current user');
    }
    return ctx.employee;
  }

  public async list(
    actor: AuthUser,
    tenantId: string | undefined,
    list: ListOptions,
    queryFilters: {
      departmentId?: string;
      status?: string;
      employmentType?: string;
      includeArchived?: boolean;
    } = {},
  ): Promise<{ page: Page<Employee>; ctx: ResolvedActorContext }> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }

    const page = await this.employees.findScopedPage(
      {
        organizationId: ctx.organizationId,
        scope: ctx.scope,
        actorEmployee: ctx.employee,
        ...queryFilters,
      },
      list,
    );
    return { page, ctx };
  }

  public async getById(
    actor: AuthUser,
    id: string,
    tenantId?: string,
  ): Promise<{ employee: Employee; ctx: ResolvedActorContext }> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }

    const employee = await this.employees.findById(id, ctx.organizationId);
    if (!employee) {
      throw new NotFoundError(`Employee with id '${id}' not found`);
    }

    await this.assertWithinScope(ctx, employee);
    return { employee, ctx };
  }

  public async create(
    actor: AuthUser,
    input: CreateEmployeeDto,
    tenantId?: string,
    requestId?: string,
  ): Promise<Employee> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }
    const orgId = ctx.organizationId;

    if (await this.employees.findByLowerCode(orgId, input.employeeCode)) {
      throw new ConflictError(`Employee code '${input.employeeCode}' already exists`);
    }
    if (await this.employees.findByLowerEmail(orgId, input.email)) {
      throw new ConflictError(`Employee email '${input.email}' already exists`);
    }

    await this.assertDepartmentValid(orgId, input.departmentId);

    if (input.managerId) {
      await this.assertValidManager(orgId, input.managerId);
    }

    if (input.userId) {
      await this.assertValidLinkedUser(orgId, input.userId);
    }

    try {
      const created = await this.employees.create({
        organizationId: orgId,
        userId: input.userId ?? null,
        employeeCode: input.employeeCode,
        firstName: input.firstName,
        lastName: input.lastName,
        email: input.email.trim().toLowerCase(),
        phone: input.phone ?? '',
        personalEmail: input.personalEmail ?? '',
        address: input.address ?? '',
        emergencyContactName: input.emergencyContactName ?? '',
        emergencyContactPhone: input.emergencyContactPhone ?? '',
        jobTitle: input.jobTitle,
        departmentId: input.departmentId,
        managerId: input.managerId ?? null,
        startDate: input.startDate,
        endDate: input.endDate ?? null,
        employmentType: input.employmentType ?? 'full_time',
        status: input.status ?? 'active',
        location: input.location ?? '',
      });

      await this.audit.record({
        organizationId: orgId,
        actorId: actor.id,
        action: 'employee.created',
        targetType: 'employee',
        targetId: created.id,
        details: { employeeCode: created.employeeCode },
        requestId,
      });

      return created;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError('Employee code, email, or linked user already exists');
      }
      throw error;
    }
  }

  public async update(
    actor: AuthUser,
    id: string,
    input: UpdateEmployeeDto,
    tenantId?: string,
    requestId?: string,
  ): Promise<{ employee: Employee; ctx: ResolvedActorContext }> {
    const { employee: existing, ctx } = await this.getById(actor, id, tenantId);
    const orgId = existing.organizationId;

    if (existing.archivedAt) {
      throw new ConflictError('Archived employees cannot be modified');
    }

    if (ctx.scope !== 'organization') {
      if (ctx.employee?.id !== existing.id) {
        throw new ForbiddenError('You can only update your own contact details');
      }
      const forbiddenFields = Object.keys(input).filter((k) => !SELF_EDITABLE_FIELDS.has(k));
      if (forbiddenFields.length > 0) {
        throw new ForbiddenError(
          `Employees can only update contact details; forbidden fields: ${forbiddenFields.join(', ')}`,
        );
      }
    }

    const nextStart = input.startDate ?? existing.startDate;
    const nextEnd = input.endDate !== undefined ? input.endDate : existing.endDate;
    if (nextEnd && nextEnd < nextStart) {
      throw new BadRequestError('endDate must be on or after startDate');
    }

    if (
      input.employeeCode !== undefined &&
      input.employeeCode.toLowerCase() !== existing.employeeCode.toLowerCase()
    ) {
      const dup = await this.employees.findByLowerCode(orgId, input.employeeCode);
      if (dup && dup.id !== existing.id) {
        throw new ConflictError(`Employee code '${input.employeeCode}' already exists`);
      }
    }

    if (input.email !== undefined && input.email.toLowerCase() !== existing.email.toLowerCase()) {
      const dup = await this.employees.findByLowerEmail(orgId, input.email);
      if (dup && dup.id !== existing.id) {
        throw new ConflictError(`Employee email '${input.email}' already exists`);
      }
    }

    if (input.departmentId !== undefined) {
      await this.assertDepartmentValid(orgId, input.departmentId);
    }

    if (input.managerId !== undefined && input.managerId !== null) {
      await this.assertValidManager(orgId, input.managerId, existing.id);
    }

    if (input.userId !== undefined && input.userId !== null && input.userId !== existing.userId) {
      await this.assertValidLinkedUser(orgId, input.userId, existing.id);
    }

    const updated = await this.employees.update(existing.id, {
      ...(input.employeeCode !== undefined && { employeeCode: input.employeeCode }),
      ...(input.firstName !== undefined && { firstName: input.firstName }),
      ...(input.lastName !== undefined && { lastName: input.lastName }),
      ...(input.email !== undefined && { email: input.email.trim().toLowerCase() }),
      ...(input.phone !== undefined && { phone: input.phone }),
      ...(input.personalEmail !== undefined && { personalEmail: input.personalEmail }),
      ...(input.address !== undefined && { address: input.address }),
      ...(input.emergencyContactName !== undefined && {
        emergencyContactName: input.emergencyContactName,
      }),
      ...(input.emergencyContactPhone !== undefined && {
        emergencyContactPhone: input.emergencyContactPhone,
      }),
      ...(input.jobTitle !== undefined && { jobTitle: input.jobTitle }),
      ...(input.departmentId !== undefined && { departmentId: input.departmentId }),
      ...(input.managerId !== undefined && { managerId: input.managerId }),
      ...(input.userId !== undefined && { userId: input.userId }),
      ...(input.startDate !== undefined && { startDate: input.startDate }),
      ...(input.endDate !== undefined && { endDate: input.endDate }),
      ...(input.employmentType !== undefined && { employmentType: input.employmentType }),
      ...(input.status !== undefined && { status: input.status }),
      ...(input.location !== undefined && { location: input.location }),
    });

    await this.audit.record({
      organizationId: orgId,
      actorId: actor.id,
      action: 'employee.updated',
      targetType: 'employee',
      targetId: existing.id,
      details: { updatedFields: Object.keys(input) },
      requestId,
    });

    return { employee: updated!, ctx };
  }

  /**
   * Archives the employee and disables linked login access; blocks if unresolved manager,
   * department head, open attendance, or pending leave dependencies exist.
   */
  public async archive(
    actor: AuthUser,
    id: string,
    tenantId?: string,
    requestId?: string,
  ): Promise<void> {
    const { employee: existing } = await this.getById(actor, id, tenantId);
    if (existing.archivedAt) {
      throw new ConflictError('Employee is already archived');
    }

    const directReportsCount = await this.dataSource.getRepository(Employee).count({
      where: { managerId: existing.id, archivedAt: IsNull() },
    });
    if (directReportsCount > 0) {
      throw new ConflictError(
        'Cannot archive employee who still has active direct reports',
      );
    }

    const headedDeptsCount = await this.dataSource.getRepository(Department).count({
      where: { headId: existing.id, isActive: true },
    });
    if (headedDeptsCount > 0) {
      throw new ConflictError(
        'Cannot archive employee who is assigned as head of an active department',
      );
    }

    const openAttendanceCount = await this.dataSource
      .getRepository(AttendanceRecord)
      .createQueryBuilder('a')
      .where('a.employee_id = :id', { id: existing.id })
      .andWhere('a.check_in IS NOT NULL AND a.check_out IS NULL')
      .getCount();
    if (openAttendanceCount > 0) {
      throw new ConflictError('Cannot archive employee with an open attendance check-in');
    }

    const pendingLeaveCount = await this.dataSource.getRepository(LeaveRequest).count({
      where: { employeeId: existing.id, status: 'pending' },
    });
    if (pendingLeaveCount > 0) {
      throw new ConflictError('Cannot archive employee with pending leave requests');
    }

    await this.dataSource.transaction(async (em) => {
      await em.getRepository(Employee).update(
        { id: existing.id },
        { archivedAt: new Date(), status: 'inactive' },
      );

      if (existing.userId) {
        const userRepo = em.getRepository(User);
        const linkedUser = await userRepo.findOneBy({ id: existing.userId });
        if (linkedUser) {
          await userRepo.update(
            { id: linkedUser.id },
            { isActive: false, tokenVersion: (linkedUser.tokenVersion ?? 0) + 1 },
          );
          await em
            .getRepository(AuthSession)
            .update({ userId: linkedUser.id, revokedAt: IsNull() }, { revokedAt: new Date() });
          await em
            .getRepository(RefreshToken)
            .update({ userId: linkedUser.id, revokedAt: IsNull() }, { revokedAt: new Date() });
        }
      }

      await this.audit.record(
        {
          organizationId: existing.organizationId,
          actorId: actor.id,
          action: 'employee.archived',
          targetType: 'employee',
          targetId: existing.id,
          details: { employeeCode: existing.employeeCode },
          requestId,
        },
        em,
      );
    });
  }

  public async assertWithinScope(
    ctx: ResolvedActorContext,
    employee: Employee,
  ): Promise<void> {
    if (ctx.scope === 'organization') return;
    if (ctx.scope === 'self') {
      if (ctx.employee?.id !== employee.id) {
        throw new NotFoundError(`Employee with id '${employee.id}' not found`);
      }
      return;
    }
    // team scope
    const ids = await this.employees.getTeamEmployeeIds(
      employee.organizationId,
      ctx.employee,
    );
    if (!ids.includes(employee.id)) {
      throw new NotFoundError(`Employee with id '${employee.id}' not found`);
    }
  }

  private async assertDepartmentValid(organizationId: string, departmentId: string): Promise<void> {
    const dept = await this.dataSource.getRepository(Department).findOne({
      where: { id: departmentId, organizationId },
    });
    if (!dept || !dept.isActive) {
      throw new BadRequestError(`Department '${departmentId}' does not exist or is inactive`);
    }
  }

  private async assertValidManager(
    organizationId: string,
    managerId: string,
    selfEmployeeId?: string,
  ): Promise<void> {
    if (selfEmployeeId && managerId === selfEmployeeId) {
      throw new BadRequestError('An employee cannot be their own manager');
    }

    const repo = this.dataSource.getRepository(Employee);
    let currentId: string | null | undefined = managerId;
    const visited = new Set<string>();

    while (currentId) {
      if (selfEmployeeId && currentId === selfEmployeeId) {
        throw new BadRequestError('Manager assignment would create a reporting cycle');
      }
      if (visited.has(currentId)) {
        throw new BadRequestError('Reporting hierarchy contains a cycle');
      }
      visited.add(currentId);

      const mgr = await repo.findOne({
        where: { id: currentId, organizationId, archivedAt: IsNull() },
        select: { id: true, managerId: true },
      });
      if (!mgr) {
        if (currentId === managerId) {
          throw new BadRequestError(`Manager '${managerId}' not found in organization`);
        }
        break;
      }
      currentId = mgr.managerId;
    }
  }

  private async assertValidLinkedUser(
    organizationId: string,
    userId: string,
    ignoreEmployeeId?: string,
  ): Promise<void> {
    const user = await this.dataSource.getRepository(User).findOne({
      where: { id: userId, organizationId },
    });
    if (!user) {
      throw new BadRequestError(`User '${userId}' does not belong to organization`);
    }
    const existing = await this.dataSource.getRepository(Employee).findOne({
      where: { userId },
    });
    if (existing && existing.id !== ignoreEmployeeId) {
      throw new ConflictError('User is already linked to another employee');
    }
  }
}
