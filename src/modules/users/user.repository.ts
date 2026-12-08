import { Injectable } from '@nestjs/common';
import { DataSource, IsNull, type FindOptionsWhere, type Repository } from 'typeorm';
import { User } from './entities/user.entity';

export type NewUser = Pick<User, 'name' | 'email' | 'passwordHash' | 'role'> & {
  organizationId?: string | null;
  ssoSubject?: string | null;
};
export type UserChanges = Partial<NewUser>;

@Injectable()
export class UserRepository {
  constructor(private readonly dataSource: DataSource) {}

  // Resolved on each call: entity metadata only exists once the data source is initialized.
  private get repository(): Repository<User> {
    return this.dataSource.getRepository(User);
  }

  public findAll(organizationId?: string): Promise<User[]> {
    const where: FindOptionsWhere<User> = organizationId ? { organizationId } : {};
    return this.repository.find({ where, order: { createdAt: 'ASC' } });
  }

  public findById(id: string, organizationId?: string): Promise<User | null> {
    const where: FindOptionsWhere<User> = organizationId ? { id, organizationId } : { id };
    return this.repository.findOneBy(where);
  }

  public findByEmail(email: string): Promise<User | null> {
    return this.repository.findOneBy({ email });
  }

  /** Finds the user linked to an identity provider account (OIDC `sub` claim). */
  public findBySsoSubject(ssoSubject: string): Promise<User | null> {
    return this.repository.findOneBy({ ssoSubject });
  }

  /**
   * Links a user that isn't linked yet to an SSO account and removes their password, so they sign
   * in through SSO only. A single conditional update, so two concurrent links can't both win.
   * Returns null if the user doesn't exist or is already linked.
   */
  public async linkSsoSubject(id: string, ssoSubject: string): Promise<User | null> {
    const { affected } = await this.repository.update(
      { id, ssoSubject: IsNull() },
      { ssoSubject, passwordHash: null },
    );
    return affected ? this.findById(id) : null;
  }

  /** Inserts the user and returns it with its generated id and timestamps. */
  public create(data: NewUser): Promise<User> {
    return this.repository.save(this.repository.create(data));
  }

  /** Returns the updated user, or null if no user has this id. */
  public async update(
    id: string,
    changes: UserChanges,
    organizationId?: string,
  ): Promise<User | null> {
    const where: FindOptionsWhere<User> = organizationId ? { id, organizationId } : { id };
    const { affected } = await this.repository.update(where, changes);
    return affected ? this.findById(id, organizationId) : null;
  }

  /** Returns true when a user was deleted. Their refresh tokens are removed by cascade. */
  public async delete(id: string, organizationId?: string): Promise<boolean> {
    const where: FindOptionsWhere<User> = organizationId ? { id, organizationId } : { id };
    const { affected } = await this.repository.delete(where);
    return Boolean(affected);
  }
}
