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
import type { AuthUser } from '../auth/auth.types';
import { Employee } from '../employees/entities/employee.entity';
import { PermissionService } from '../rbac/permission.service';
import type { CreateDepartmentDto, UpdateDepartmentDto } from './dto/department.dto';
import type { Department } from './entities/department.entity';
import { DepartmentRepository } from './department.repository';

@Injectable()
export class DepartmentService {
  constructor(
    private readonly departments: DepartmentRepository,
    private readonly permissions: PermissionService,
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  private async requireOrgId(actor: AuthUser, tenantId?: string): Promise<string> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }
    return ctx.organizationId;
  }

  public async list(
    actor: AuthUser,
    tenantId: string | undefined,
    list: ListOptions,
  ): Promise<Page<Department>> {
    const orgId = await this.requireOrgId(actor, tenantId);
    return this.departments.findPage(orgId, list);
  }

  public async getById(
    actor: AuthUser,
    id: string,
    tenantId?: string,
  ): Promise<Department> {
    const orgId = await this.requireOrgId(actor, tenantId);
    const dept = await this.departments.findById(id, orgId);
    if (!dept) {
      throw new NotFoundError(`Department with id '${id}' not found`);
    }
    return dept;
  }

  public async create(
    actor: AuthUser,
    input: CreateDepartmentDto,
    tenantId?: string,
    requestId?: string,
  ): Promise<Department> {
    const orgId = await this.requireOrgId(actor, tenantId);

    if (await this.departments.findByLowerName(orgId, input.name)) {
      throw new ConflictError(`Department '${input.name}' already exists in this organization`);
    }

    if (input.headId) {
      await this.assertValidHead(orgId, input.headId);
    }

    try {
      const created = await this.departments.create({
        organizationId: orgId,
        name: input.name,
        description: input.description ?? '',
        headId: input.headId ?? null,
        isActive: input.isActive ?? true,
      });

      await this.audit.record({
        organizationId: orgId,
        actorId: actor.id,
        action: 'department.created',
        targetType: 'department',
        targetId: created.id,
        details: { name: created.name },
        requestId,
      });

      return created;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError(`Department '${input.name}' already exists in this organization`);
      }
      throw error;
    }
  }

  public async update(
    actor: AuthUser,
    id: string,
    input: UpdateDepartmentDto,
    tenantId?: string,
    requestId?: string,
  ): Promise<Department> {
    const orgId = await this.requireOrgId(actor, tenantId);
    const existing = await this.departments.findById(id, orgId);
    if (!existing) {
      throw new NotFoundError(`Department with id '${id}' not found`);
    }

    if (input.name !== undefined && input.name.toLowerCase() !== existing.name.toLowerCase()) {
      const conflict = await this.departments.findByLowerName(orgId, input.name);
      if (conflict && conflict.id !== existing.id) {
        throw new ConflictError(`Department '${input.name}' already exists in this organization`);
      }
    }

    if (input.isActive === false && existing.isActive) {
      const activeCount = await this.departments.countActiveEmployees(existing.id);
      if (activeCount > 0) {
        throw new ConflictError('Cannot deactivate department while active employees are assigned');
      }
    }

    if (input.headId) {
      await this.assertValidHead(orgId, input.headId);
    }

    try {
      const updated = await this.departments.update(existing.id, {
        ...(input.name !== undefined && { name: input.name }),
        ...(input.description !== undefined && { description: input.description }),
        ...(input.headId !== undefined && { headId: input.headId }),
        ...(input.isActive !== undefined && { isActive: input.isActive }),
      });

      await this.audit.record({
        organizationId: orgId,
        actorId: actor.id,
        action: 'department.updated',
        targetType: 'department',
        targetId: existing.id,
        details: { updatedFields: Object.keys(input) },
        requestId,
      });

      return updated!;
    } catch (error) {
      if (isUniqueViolation(error) && input.name) {
        throw new ConflictError(`Department '${input.name}' already exists in this organization`);
      }
      throw error;
    }
  }

  public async listEmployees(
    actor: AuthUser,
    departmentId: string,
    tenantId: string | undefined,
    list: ListOptions,
  ): Promise<Page<Employee>> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }
    const dept = await this.departments.findById(departmentId, ctx.organizationId);
    if (!dept) {
      throw new NotFoundError(`Department with id '${departmentId}' not found`);
    }

    const qb = this.dataSource
      .getRepository(Employee)
      .createQueryBuilder('e')
      .where('e.organization_id = :orgId', { orgId: ctx.organizationId })
      .andWhere('e.department_id = :departmentId', { departmentId })
      .andWhere('e.archived_at IS NULL');

    if (ctx.scope === 'self') {
      if (!ctx.employee) return { items: [], total: 0 };
      qb.andWhere('e.id = :selfId', { selfId: ctx.employee.id });
    } else if (ctx.scope === 'team') {
      if (!ctx.employee) return { items: [], total: 0 };
      if (dept.headId !== ctx.employee.id && ctx.employee.departmentId !== departmentId) {
        qb.andWhere('e.manager_id = :mgrId', { mgrId: ctx.employee.id });
      }
    }

    if (list.search) {
      qb.andWhere(
        '(e.first_name ILIKE :q OR e.last_name ILIKE :q OR e.email ILIKE :q OR e.employee_code ILIKE :q)',
        { q: `%${list.search}%` },
      );
    }

    qb.orderBy('e.first_name', 'ASC').addOrderBy('e.id', 'ASC');
    if (list.page) {
      qb.skip((list.page.no - 1) * list.page.size).take(list.page.size);
    }
    const [items, total] = await qb.getManyAndCount();
    return { items, total };
  }

  private async assertValidHead(organizationId: string, employeeId: string): Promise<void> {
    const emp = await this.dataSource.getRepository(Employee).findOne({
      where: { id: employeeId, organizationId, archivedAt: IsNull(), status: 'active' },
    });
    if (!emp) {
      throw new BadRequestError(
        `Department head '${employeeId}' must be an active employee in the organization`,
      );
    }
  }
}
