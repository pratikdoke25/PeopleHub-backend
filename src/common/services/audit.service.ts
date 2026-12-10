import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager, type Repository } from 'typeorm';
import { AuditEvent } from '../entities/audit-event.entity';

export interface RecordAuditInput {
  organizationId: string;
  actorId?: string | null;
  action: string;
  targetType: string;
  targetId: string;
  details?: Record<string, unknown>;
  requestId?: string;
}

@Injectable()
export class AuditService {
  constructor(private readonly dataSource: DataSource) {}

  private repo(manager?: EntityManager): Repository<AuditEvent> {
    return (manager ?? this.dataSource.manager).getRepository(AuditEvent);
  }

  public async record(input: RecordAuditInput, manager?: EntityManager): Promise<AuditEvent> {
    const repo = this.repo(manager);
    return repo.save(
      repo.create({
        organizationId: input.organizationId,
        actorId: input.actorId ?? null,
        action: input.action,
        targetType: input.targetType,
        targetId: input.targetId,
        details: input.details ?? {},
        requestId: input.requestId ?? '',
      }),
    );
  }

  public async listRecentForOrganization(
    organizationId: string,
    limit = 20,
  ): Promise<AuditEvent[]> {
    return this.repo().find({
      where: { organizationId },
      order: { createdAt: 'DESC' },
      take: limit,
    });
  }
}
