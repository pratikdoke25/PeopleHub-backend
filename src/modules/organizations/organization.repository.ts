import { Injectable } from '@nestjs/common';
import { DataSource, type Repository } from 'typeorm';
import { Organization } from './entities/organization.entity';

export type NewOrganization = Pick<Organization, 'name' | 'slug'>;
export type OrganizationChanges = Partial<NewOrganization>;

@Injectable()
export class OrganizationRepository {
  constructor(private readonly dataSource: DataSource) {}

  private get repository(): Repository<Organization> {
    return this.dataSource.getRepository(Organization);
  }

  public findAll(): Promise<Organization[]> {
    return this.repository.find({ order: { createdAt: 'ASC' } });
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
