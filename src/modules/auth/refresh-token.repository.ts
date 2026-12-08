import { Injectable } from '@nestjs/common';
import { DataSource, IsNull, MoreThan, type Repository } from 'typeorm';
import { RefreshToken } from './entities/refresh-token.entity';

export type NewRefreshToken = Pick<
  RefreshToken,
  'id' | 'userId' | 'familyId' | 'tokenHash' | 'expiresAt'
>;

@Injectable()
export class RefreshTokenRepository {
  constructor(private readonly dataSource: DataSource) {}

  // Resolved on each call: entity metadata only exists once the data source is initialized.
  private get repository(): Repository<RefreshToken> {
    return this.dataSource.getRepository(RefreshToken);
  }

  public async create(data: NewRefreshToken): Promise<void> {
    await this.repository.insert(data);
  }

  public findById(id: string): Promise<RefreshToken | null> {
    return this.repository.findOneBy({ id });
  }

  /**
   * Atomically revokes `currentId` and stores its replacement. The revoke only succeeds while the
   * current token is still active (not revoked, not expired), so two concurrent refreshes with the
   * same token can't both succeed. Returns false if the current token was no longer active.
   */
  public rotate(currentId: string, next: NewRefreshToken): Promise<boolean> {
    return this.dataSource.transaction(async (manager) => {
      const now = new Date();
      const { affected } = await manager.update(
        RefreshToken,
        { id: currentId, revokedAt: IsNull(), expiresAt: MoreThan(now) },
        { revokedAt: now, replacedByTokenId: next.id },
      );

      if (!affected) {
        return false;
      }

      await manager.insert(RefreshToken, next);
      return true;
    });
  }

  /** Revokes every still-active token of a user, ending all of their sessions. */
  public async revokeAllForUser(userId: string): Promise<void> {
    await this.repository.update({ userId, revokedAt: IsNull() }, { revokedAt: new Date() });
  }

  /** Revokes every still-active token in a session (token family). */
  public async revokeFamily(familyId: string): Promise<void> {
    await this.repository.update({ familyId, revokedAt: IsNull() }, { revokedAt: new Date() });
  }
}
