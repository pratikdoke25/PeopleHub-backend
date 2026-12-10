import { Injectable } from '@nestjs/common';
import { DataSource, IsNull, type Repository } from 'typeorm';
import type { ListOptions, Page } from '../../common/pagination/pagination';
import { findPage } from '../../database/find-page';
import { Employee } from '../employees/entities/employee.entity';
import { Department } from './entities/department.entity';

@Injectable()
export class DepartmentRepository {
  constructor(private readonly dataSource: DataSource) {}

  private get repo(): Repository<Department> {
    return this.dataSource.getRepository(Department);
  }

  public findPage(organizationId: string, list: ListOptions = {}): Promise<Page<Department>> {
    return findPage(
      this.repo,
      {
        where: { organizationId },
        order: { name: 'ASC', id: 'ASC' },
        searchIn: ['name', 'description'],
      },
      list,
    );
  }

  public findById(id: string, organizationId?: string): Promise<Department | null> {
    return this.repo.findOneBy(organizationId ? { id, organizationId } : { id });
  }

  public findByLowerName(organizationId: string, name: string): Promise<Department | null> {
    return this.repo
      .createQueryBuilder('d')
      .where('d.organization_id = :organizationId', { organizationId })
      .andWhere('lower(d.name) = lower(:name)', { name })
      .getOne();
  }

  public async countActiveEmployees(departmentId: string): Promise<number> {
    return this.dataSource.getRepository(Employee).count({
      where: { departmentId, status: 'active', archivedAt: IsNull() },
    });
  }

  public create(data: Partial<Department>): Promise<Department> {
    return this.repo.save(this.repo.create(data));
  }

  public async update(id: string, changes: Partial<Department>): Promise<Department | null> {
    const { affected } = await this.repo.update({ id }, changes);
    return affected ? this.findById(id) : null;
  }
}
