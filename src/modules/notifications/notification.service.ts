import { Injectable } from '@nestjs/common';
import { DataSource, IsNull, LessThanOrEqual, type EntityManager } from 'typeorm';
import { NotFoundError } from '../../common/errors/app-error';
import type { ListOptions, Page } from '../../common/pagination/pagination';
import { isUniqueViolation } from '../../database';
import { MailService } from '../mail/mail.service';
import { User } from '../users/entities/user.entity';
import type { UpdateNotificationPreferencesDto } from './dto/notification.dto';
import { EmailMessage } from './entities/email-message.entity';
import { NotificationPreference } from './entities/notification-preference.entity';
import { Notification } from './entities/notification.entity';

const MAX_OUTBOX_ATTEMPTS = 5;

export interface NotifyUserInput {
  userId: string;
  category: 'leave' | 'payroll' | 'general';
  title: string;
  body: string;
  targetId?: string;
}

const isoWeekKey = (date: Date): string => {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
};

@Injectable()
export class NotificationService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly mail: MailService,
  ) {}

  public async listNotifications(
    userId: string,
    list: ListOptions = {},
    unreadOnly = false,
  ): Promise<Page<Notification>> {
    const qb = this.dataSource
      .getRepository(Notification)
      .createQueryBuilder('n')
      .where('n.user_id = :userId', { userId });

    if (unreadOnly) {
      qb.andWhere('n.read_at IS NULL');
    }
    if (list.search) {
      qb.andWhere('(n.title ILIKE :q OR n.body ILIKE :q OR n.category ILIKE :q)', {
        q: `%${list.search}%`,
      });
    }

    qb.orderBy('n.created_at', 'DESC').addOrderBy('n.id', 'DESC');
    if (list.page) {
      qb.skip((list.page.no - 1) * list.page.size).take(list.page.size);
    }
    const [items, total] = await qb.getManyAndCount();
    return { items, total };
  }

  public async getNotification(userId: string, id: string): Promise<Notification> {
    const item = await this.dataSource
      .getRepository(Notification)
      .findOne({ where: { id, userId } });
    if (!item) {
      throw new NotFoundError(`Notification with id '${id}' not found`);
    }
    return item;
  }

  public async markRead(userId: string, id: string): Promise<Notification> {
    const item = await this.getNotification(userId, id);
    if (!item.readAt) {
      await this.dataSource
        .getRepository(Notification)
        .update({ id: item.id, userId }, { readAt: new Date() });
    }
    return this.getNotification(userId, id);
  }

  public async markAllRead(userId: string): Promise<number> {
    const res = await this.dataSource
      .getRepository(Notification)
      .update({ userId, readAt: IsNull() }, { readAt: new Date() });
    return res.affected ?? 0;
  }

  public async getPreferences(
    userId: string,
    manager?: EntityManager,
  ): Promise<NotificationPreference> {
    const repo = (manager ?? this.dataSource.manager).getRepository(NotificationPreference);
    const existing = await repo.findOne({ where: { userId } });
    if (existing) return existing;

    try {
      return await repo.save(
        repo.create({
          userId,
          emailEnabled: true,
          inAppEnabled: true,
          leaveUpdates: true,
          payrollUpdates: true,
          weeklyDigest: false,
        }),
      );
    } catch (error) {
      if (isUniqueViolation(error)) {
        return (await repo.findOne({ where: { userId } }))!;
      }
      throw error;
    }
  }

  public async updatePreferences(
    userId: string,
    input: UpdateNotificationPreferencesDto,
  ): Promise<NotificationPreference> {
    const existing = await this.getPreferences(userId);
    await this.dataSource.getRepository(NotificationPreference).update(
      { id: existing.id },
      {
        ...(input.emailEnabled !== undefined && { emailEnabled: input.emailEnabled }),
        ...(input.inAppEnabled !== undefined && { inAppEnabled: input.inAppEnabled }),
        ...(input.leaveUpdates !== undefined && { leaveUpdates: input.leaveUpdates }),
        ...(input.payrollUpdates !== undefined && { payrollUpdates: input.payrollUpdates }),
        ...(input.weeklyDigest !== undefined && { weeklyDigest: input.weeklyDigest }),
      },
    );
    return this.getPreferences(userId);
  }

  public async notifyUser(
    input: NotifyUserInput,
    manager?: EntityManager,
  ): Promise<void> {
    const em = manager ?? this.dataSource.manager;
    const user = await em.getRepository(User).findOneBy({ id: input.userId });
    if (!user || !user.isActive) return;

    const pref = await this.getPreferences(user.id, em);
    const categoryEnabled =
      input.category === 'leave'
        ? pref.leaveUpdates
        : input.category === 'payroll'
          ? pref.payrollUpdates
          : true;

    if (!categoryEnabled) return;

    if (pref.inAppEnabled) {
      const notifRepo = em.getRepository(Notification);
      await notifRepo.save(
        notifRepo.create({
          userId: user.id,
          category: input.category,
          title: input.title.slice(0, 150),
          body: input.body,
          targetId: (input.targetId ?? '').slice(0, 80),
        }),
      );
    }

    if (pref.emailEnabled) {
      const emailRepo = em.getRepository(EmailMessage);
      await emailRepo.save(
        emailRepo.create({
          recipient: user.email,
          subject: input.title.slice(0, 200),
          body: input.body,
          nextAttemptAt: new Date(),
        }),
      );
    }
  }

  public async processOutboxBatch(limit = 50): Promise<{ sent: number; failed: number }> {
    const repo = this.dataSource.getRepository(EmailMessage);
    const due = await repo.find({
      where: {
        sentAt: IsNull(),
        nextAttemptAt: LessThanOrEqual(new Date()),
      },
      order: { nextAttemptAt: 'ASC', createdAt: 'ASC' },
      take: limit,
    });

    let sent = 0;
    let failed = 0;

    for (const msg of due) {
      if (msg.attempts >= MAX_OUTBOX_ATTEMPTS) continue;
      try {
        await this.mail.sendEmail({
          to: msg.recipient,
          subject: msg.subject,
          text: msg.body,
        });
        await repo.update(
          { id: msg.id },
          { sentAt: new Date(), body: '[delivered]', lastError: '' },
        );
        sent += 1;
      } catch (err) {
        const nextAttempts = msg.attempts + 1;
        const backoffMs = Math.min(60 * 60 * 1000, 30_000 * 2 ** (nextAttempts - 1));
        const errMsg = (err instanceof Error ? err.message : String(err)).slice(0, 100);
        await repo.update(
          { id: msg.id },
          {
            attempts: nextAttempts,
            lastError: errMsg,
            nextAttemptAt: new Date(Date.now() + backoffMs),
          },
        );
        failed += 1;
      }
    }

    return { sent, failed };
  }

  public async queueWeeklyDigest(now = new Date()): Promise<number> {
    const week = isoWeekKey(now);
    const prefs = await this.dataSource
      .getRepository(NotificationPreference)
      .find({ where: { weeklyDigest: true, emailEnabled: true } });

    let queued = 0;
    const emailRepo = this.dataSource.getRepository(EmailMessage);

    for (const pref of prefs) {
      const user = await this.dataSource.getRepository(User).findOneBy({ id: pref.userId });
      if (!user || !user.isActive) continue;

      const unreadCount = await this.dataSource
        .getRepository(Notification)
        .count({ where: { userId: user.id, readAt: IsNull() } });

      const deduplicationKey = `weekly-digest:${user.id}:${week}`;
      try {
        await emailRepo.save(
          emailRepo.create({
            recipient: user.email,
            subject: `PeopleHub Weekly Digest (${week})`,
            body: `Hello ${user.name},\n\nYou have ${unreadCount} unread notification(s) in PeopleHub.`,
            nextAttemptAt: now,
            deduplicationKey,
          }),
        );
        queued += 1;
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
      }
    }

    return queued;
  }
}
