import { SetMetadata } from '@nestjs/common';
import type { AppModuleName, ModuleAction } from '../rbac.constants';

export const PERMISSION_KEY = 'required_permission';

export interface RequiredPermission {
  module: AppModuleName;
  action: ModuleAction;
}

export const RequirePermission = (
  module: AppModuleName,
  action: ModuleAction,
): MethodDecorator & ClassDecorator => SetMetadata(PERMISSION_KEY, { module, action });
