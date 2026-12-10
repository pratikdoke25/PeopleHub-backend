import { Injectable } from '@nestjs/common';
import { DataSource, type Repository } from 'typeorm';
import type { ListOptions, Page } from '../../common/pagination/pagination';
import { findPage } from '../../database/find-page';
import { Organization } from './entities/organization.entity';

type NewOrganization = Pick<Organization, 'name' | 'slug'>;
type OrganizationChanges = Partial<
  Pick<
    Organization,
    | 'name'
    | 'slug'
    | 'industry'
    | 'email'
    | 'phone'
    | 'address'
    | 'timezone'
    | 'isActive'
    | 'managerScope'
    | 'shiftStart'
    | 'shiftEnd'
    | 'breakMinutes'
    | 'lateGraceMinutes'
    | 'workingDays'
    | 'payrollCurrency'
  >
>;

@Injectable()
export class OrganizationRepository {
  constructor(private readonly dataSource: DataSource) {}

  private get repository(): Repository<Organization> {
    return this.dataSource.getRepository(Organization);
  }

  /** Organizations, oldest first; `search` matches name and slug. */
  public findPage(list: ListOptions = {}): Promise<Page<Organization>> {
    return findPage(
      this.repository,
      { order: { createdAt: 'ASC', id: 'ASC' }, searchIn: ['name', 'slug'] },
      list,
    );
  }

  public findById(id: string): Promise<Organization | null> {
    return this.repository.findOneBy({ id });
  }

  public findBySlug(slug: string): Promise<Organization | null> {
    return this.repository.findOneBy({ slug });
  }

  public create(data: NewOrganization): Promise<Organization> {
    return this.repository.save(this.repository.create(data));
  }

  public async update(id: string, changes: OrganizationChanges): Promise<Organization | null> {
    const { affected } = await this.repository.update({ id }, changes);
    return affected ? this.findById(id) : null;
  }

  public async delete(id: string): Promise<boolean> {
    const { affected } = await this.repository.delete({ id });
    return Boolean(affected);
  }
}
