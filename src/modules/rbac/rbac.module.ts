import { forwardRef, Global, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PermissionGuard } from './guards/permission.guard';
import { PermissionService } from './permission.service';
import { PermissionsController } from './permissions.controller';
import { RbacRepository } from './rbac.repository';
import { RbacService } from './rbac.service';
import { RolesController } from './roles.controller';

@Global()
@Module({
  imports: [forwardRef(() => AuthModule)],
  controllers: [RolesController, PermissionsController],
  providers: [RbacRepository, PermissionService, RbacService, PermissionGuard],
  exports: [RbacRepository, PermissionService, RbacService, PermissionGuard],
})
export class RbacModule {}
