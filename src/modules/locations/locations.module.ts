import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { OrganizationsModule } from '../organizations/organizations.module';
import { LocationController } from './location.controller';
import { LocationRepository } from './location.repository';
import { LocationService } from './location.service';

/** Locations, scoped to an organization (tenant). */
@Module({
  imports: [AuthModule, OrganizationsModule],
  controllers: [LocationController],
  providers: [LocationRepository, LocationService],
})
export class LocationsModule {}
