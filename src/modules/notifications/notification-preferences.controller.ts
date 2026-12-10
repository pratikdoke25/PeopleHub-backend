import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { ValidateRequest } from '../../common/decorators/validate-request.decorator';
import type { ApiSuccessResponse } from '../../common/interfaces/api-response.interface';
import { ApiResponse } from '../../common/utils/api-response';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RequirePermission } from '../rbac/decorators/require-permission.decorator';
import { PermissionGuard } from '../rbac/guards/permission.guard';
import {
  updateNotificationPreferencesSchema,
  type UpdateNotificationPreferencesDto,
} from './dto/notification.dto';
import { NotificationService } from './notification.service';
import {
  notificationPreferenceView,
  type NotificationPreferenceView,
} from './notification.view';

@Controller('notification-preferences')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class NotificationPreferencesController {
  constructor(private readonly notificationService: NotificationService) {}

  @Get()
  @RequirePermission('notifications', 'view')
  public async getPreferences(
    @CurrentUser() actor: AuthUser,
  ): Promise<ApiSuccessResponse<NotificationPreferenceView>> {
    const pref = await this.notificationService.getPreferences(actor.id);
    return ApiResponse.success(
      notificationPreferenceView(pref),
      'Notification preferences retrieved successfully',
    );
  }

  @Patch()
  @RequirePermission('notifications', 'edit')
  @ValidateRequest(updateNotificationPreferencesSchema)
  public async updatePreferences(
    @CurrentUser() actor: AuthUser,
    @Body() body: UpdateNotificationPreferencesDto,
  ): Promise<ApiSuccessResponse<NotificationPreferenceView>> {
    const pref = await this.notificationService.updatePreferences(actor.id, body);
    return ApiResponse.success(
      notificationPreferenceView(pref),
      'Notification preferences updated successfully',
    );
  }
}
