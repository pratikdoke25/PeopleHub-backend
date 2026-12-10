import { Injectable } from '@nestjs/common';
import { DataSource, IsNull, type EntityManager, type Repository } from 'typeorm';
import type { ListOptions, Page } from '../../common/pagination/pagination';
import type { RoleScope } from '../rbac/entities/role.entity';
import { Department } from '../departments/entities/department.entity';
import { Organization } from '../organizations/entities/organization.entity';
import { Employee } from './entities/employee.entity';

export interface EmployeeFilterOptions {
  organizationId: string;
  scope: RoleScope;
  actorEmployee: Employee | null;
  departmentId?: string;
  status?: string;
  employmentType?: string;
  includeArchived?: boolean;
}

@Injectable()
export class EmployeeRepository {
  constructor(private readonly dataSource: DataSource) {}

  private get repo(): Repository<Employee> {
    return this.dataSource.getRepository(Employee);
  }

  public findById(id: string, organizationId?: string): Promise<Employee | null> {
    return this.repo.findOneBy(organizationId ? { id, organizationId } : { id });
  }

  public findByUserId(userId: string, organizationId?: string): Promise<Employee | null> {
    return this.repo.findOneBy(
      organizationId
        ? { userId, organizationId, archivedAt: IsNull() }
        : { userId, archivedAt: IsNull() },
    );
  }

  public findByLowerCode(organizationId: string, employeeCode: string): Promise<Employee | null> {
    return this.repo
      .createQueryBuilder('e')
      .where('e.organization_id = :organizationId', { organizationId })
      .andWhere('lower(e.employee_code) = lower(:employeeCode)', { employeeCode })
      .getOne();
  }

  public findByLowerEmail(organizationId: string, email: string): Promise<Employee | null> {
    return this.repo
      .createQueryBuilder('e')
      .where('e.organization_id = :organizationId', { organizationId })
      .andWhere('lower(e.email) = lower(:email)', { email })
      .getOne();
  }

  public async getTeamEmployeeIds(
    organizationId: string,
    actorEmployee: Employee | null,
    manager?: EntityManager,
  ): Promise<string[]> {
    if (!actorEmployee) return [];
    const em = manager ?? this.dataSource.manager;
    const org = await em.getRepository(Organization).findOneBy({ id: organizationId });
    const managerScope = org?.managerScope ?? 'department';

    if (managerScope === 'direct_reports') {
      const rows = await em.getRepository(Employee).find({
        where: [
          { organizationId, managerId: actorEmployee.id, archivedAt: IsNull() },
          { id: actorEmployee.id, organizationId, archivedAt: IsNull() },
        ],
        select: { id: true },
      });
      return rows.map((r) => r.id);
    }

    // Department scope: same department as actor + any department headed by actor + direct reports
    const headedDepts = await em.getRepository(Department).find({
      where: { organizationId, headId: actorEmployee.id },
      select: { id: true },
    });
    const deptIds = Array.from(new Set([actorEmployee.departmentId, ...headedDepts.map((d) => d.id)]));

    const rows = await em
      .getRepository(Employee)
      .createQueryBuilder('e')
      .select('e.id', 'id')
      .where('e.organization_id = :organizationId', { organizationId })
      .andWhere('e.archived_at IS NULL')
      .andWhere('(e.department_id IN (:...deptIds) OR e.manager_id = :mgrId OR e.id = :selfId)', {
        deptIds,
        mgrId: actorEmployee.id,
        selfId: actorEmployee.id,
      })
      .getRawMany<{ id: string }>();

    return rows.map((r) => r.id);
  }

  public async findScopedPage(
    filter: EmployeeFilterOptions,
    list: ListOptions = {},
  ): Promise<Page<Employee>> {
    const qb = this.repo
      .createQueryBuilder('e')
      .where('e.organization_id = :organizationId', { organizationId: filter.organizationId });

    if (!filter.includeArchived) {
      qb.andWhere('e.archived_at IS NULL');
    }

    if (filter.scope === 'self') {
      if (!filter.actorEmployee) return { items: [], total: 0 };
      qb.andWhere('e.id = :selfId', { selfId: filter.actorEmployee.id });
    } else if (filter.scope === 'team') {
      const ids = await this.getTeamEmployeeIds(filter.organizationId, filter.actorEmployee);
      if (ids.length === 0) return { items: [], total: 0 };
      qb.andWhere('e.id IN (:...ids)', { ids });
    }

    if (filter.departmentId) {
      qb.andWhere('e.department_id = :departmentId', { departmentId: filter.departmentId });
    }
    if (filter.status) {
      qb.andWhere('e.status = :status', { status: filter.status });
    }
    if (filter.employmentType) {
      qb.andWhere('e.employment_type = :employmentType', {
        employmentType: filter.employmentType,
      });
    }

    if (list.search) {
      qb.andWhere(
        '(e.first_name ILIKE :q OR e.last_name ILIKE :q OR e.email ILIKE :q OR e.employee_code ILIKE :q OR e.job_title ILIKE :q)',
        { q: `%${list.search}%` },
      );
    }

    qb.orderBy('e.created_at', 'ASC').addOrderBy('e.id', 'ASC');
    if (list.page) {
      qb.skip((list.page.no - 1) * list.page.size).take(list.page.size);
    }

    const [items, total] = await qb.getManyAndCount();
    return { items, total };
  }

  public create(data: Partial<Employee>): Promise<Employee> {
    return this.repo.save(this.repo.create(data));
  }

  public async update(id: string, changes: Partial<Employee>): Promise<Employee | null> {
    const { affected } = await this.repo.update({ id }, changes);
    return affected ? this.findById(id) : null;
  }
}
