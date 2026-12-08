import { Injectable } from '@nestjs/common';
import { DataSource, type FindOptionsWhere, type Repository } from 'typeorm';
import { Location } from './entities/location.entity';

export type NewLocation = Pick<
  Location,
  'name' | 'organizationId' | 'address' | 'city' | 'state' | 'country' | 'postalCode'
>;
export type LocationChanges = Partial<Omit<NewLocation, 'organizationId'>>;

@Injectable()
export class LocationRepository {
  constructor(private readonly dataSource: DataSource) {}

  private get repository(): Repository<Location> {
    return this.dataSource.getRepository(Location);
  }

  public findAll(organizationId?: string): Promise<Location[]> {
    const where: FindOptionsWhere<Location> = organizationId ? { organizationId } : {};
    return this.repository.find({ where, order: { createdAt: 'ASC' } });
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
