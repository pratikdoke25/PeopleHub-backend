import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { OrganizationSettingsController } from './organization-settings.controller';
import { OrganizationController } from './organization.controller';
import { OrganizationRepository } from './organization.repository';
import { OrganizationService } from './organization.service';

/** Organizations (tenants). */
@Module({
  imports: [AuthModule],
  controllers: [OrganizationController, OrganizationSettingsController],
  providers: [OrganizationRepository, OrganizationService],
  exports: [OrganizationRepository, OrganizationService],
})
export class OrganizationsModule {}
