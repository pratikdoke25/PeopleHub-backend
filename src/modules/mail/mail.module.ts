import { Module } from '@nestjs/common';
import { MailService } from './mail.service';

/** Outgoing email (SMTP). */
@Module({
  providers: [MailService],
  exports: [MailService],
})
export class MailModule {}
