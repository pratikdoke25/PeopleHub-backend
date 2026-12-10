import { Injectable } from '@nestjs/common';
import { DataSource, IsNull, type Repository } from 'typeorm';
import type { ListOptions, Page } from '../../common/pagination/pagination';
import { findPage } from '../../database/find-page';
import { User } from './entities/user.entity';

export type NewUser = Pick<User, 'name' | 'email' | 'passwordHash' | 'role'> & {
  organizationId?: string | null;
  roleId?: string | null;
  username?: string | null;
  displayName?: string;
  phone?: string;
  isActive?: boolean;
  isStaff?: boolean;
  isSuperuser?: boolean;
  ssoSubject?: string | null;
};
type UserChanges = Partial<NewUser> & {
  lastLogin?: Date | null;
  tokenVersion?: number;
  mfaSecret?: string;
  mfaPendingSecret?: string;
  mfaEnabled?: boolean;
  mfaLastCounter?: string;
  recoveryCodes?: string[];
};

@Injectable()
export class UserRepository {
  constructor(private readonly dataSource: DataSource) {}

  // Resolved on each call: entity metadata only exists once the data source is initialized.
  private get repository(): Repository<User> {
    return this.dataSource.getRepository(User);
  }

  /** Users, optionally of one organization, oldest first; `search` matches name and email. */
  public findPage(organizationId?: string, list: ListOptions = {}): Promise<Page<User>> {
    return findPage(
      this.repository,
      {
        where: organizationId ? { organizationId } : {},
        order: { createdAt: 'ASC', id: 'ASC' },
        searchIn: ['name', 'email'],
      },
      list,
    );
  }

  public findById(id: string): Promise<User | null> {
    return this.repository.findOneBy({ id });
  }

  public findByEmail(email: string): Promise<User | null> {
    return this.repository.findOneBy({ email: email.trim().toLowerCase() });
  }

  public findByUsername(username: string): Promise<User | null> {
    return this.repository
      .createQueryBuilder('u')
      .where('lower(u.username) = lower(:username)', { username: username.trim() })
      .getOne();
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
    return this.repository.save(
      this.repository.create({
        ...data,
        displayName: data.displayName ?? data.name,
      }),
    );
  }

  /** Returns the updated user, or null if no user has this id. */
  public async update(id: string, changes: UserChanges): Promise<User | null> {
    const { affected } = await this.repository.update({ id }, changes);
    return affected ? this.findById(id) : null;
  }

  /** Returns true when a user was deleted. Their refresh tokens are removed by cascade. */
  public async delete(id: string): Promise<boolean> {
    const { affected } = await this.repository.delete({ id });
    return Boolean(affected);
  }
}
