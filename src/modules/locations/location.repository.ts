import { Injectable } from '@nestjs/common';
import { DataSource, type FindOptionsWhere, type Repository } from 'typeorm';
import type { ListOptions, Page } from '../../common/pagination/pagination';
import { findPage } from '../../database/find-page';
import { Location } from './entities/location.entity';

type NewLocation = Pick<
  Location,
  'name' | 'organizationId' | 'address' | 'city' | 'state' | 'country' | 'postalCode'
>;
type LocationChanges = Partial<Omit<NewLocation, 'organizationId'>>;

@Injectable()
export class LocationRepository {
  constructor(private readonly dataSource: DataSource) {}

  private get repository(): Repository<Location> {
    return this.dataSource.getRepository(Location);
  }

  /** Locations, optionally of one organization, oldest first; `search` matches the name and address. */
  public findPage(organizationId?: string, list: ListOptions = {}): Promise<Page<Location>> {
    return findPage(
      this.repository,
      {
        where: organizationId ? { organizationId } : {},
        order: { createdAt: 'ASC', id: 'ASC' },
        searchIn: ['name', 'address', 'city', 'state', 'country', 'postalCode'],
      },
      list,
    );
  }

  public findById(id: string, organizationId?: string): Promise<Location | null> {
    const where: FindOptionsWhere<Location> = organizationId ? { id, organizationId } : { id };
    return this.repository.findOneBy(where);
  }

  public create(data: NewLocation): Promise<Location> {
    return this.repository.save(this.repository.create(data));
  }

  public async update(
    id: string,
    changes: LocationChanges,
    organizationId?: string,
  ): Promise<Location | null> {
    const where: FindOptionsWhere<Location> = organizationId ? { id, organizationId } : { id };
    const { affected } = await this.repository.update(where, changes);
    return affected ? this.findById(id, organizationId) : null;
  }

  public async delete(id: string, organizationId?: string): Promise<boolean> {
    const where: FindOptionsWhere<Location> = organizationId ? { id, organizationId } : { id };
    const { affected } = await this.repository.delete(where);
    return Boolean(affected);
  }
}
