import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ListParams } from '../../common/decorators/list-params.decorator';
import { ValidateRequest } from '../../common/decorators/validate-request.decorator';
import type {
  ApiPaginatedResponse,
  ApiSuccessResponse,
} from '../../common/interfaces/api-response.interface';
import type { ListOptions } from '../../common/pagination/pagination';
import { ApiResponse } from '../../common/utils/api-response';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RequirePermission } from '../rbac/decorators/require-permission.decorator';
import { PermissionGuard } from '../rbac/guards/permission.guard';
import { notificationIdParamSchema } from './dto/notification.dto';
import { NotificationService } from './notification.service';
import {
  notificationListView,
  notificationView,
  type NotificationView,
} from './notification.view';

@Controller('notifications')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class NotificationsController {
  constructor(private readonly notificationService: NotificationService) {}

  @Get()
  @RequirePermission('notifications', 'view')
  public async list(
    @CurrentUser() actor: AuthUser,
    @ListParams() list: ListOptions,
    @Query('unreadOnly') unreadOnly?: string,
  ): Promise<ApiPaginatedResponse<NotificationView>> {
    const { items, total } = await this.notificationService.listNotifications(
      actor.id,
      list,
      unreadOnly === 'true',
    );
    return ApiResponse.paginated(
      notificationListView(items),
      total,
      list,
      'Notifications retrieved successfully',
    );
  }

  @Post('read-all')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('notifications', 'edit')
  public async markAllRead(
    @CurrentUser() actor: AuthUser,
  ): Promise<ApiSuccessResponse<{ updated: number }>> {
    const updated = await this.notificationService.markAllRead(actor.id);
    return ApiResponse.success({ updated }, 'All notifications marked as read');
  }

  @Get(':id')
  @RequirePermission('notifications', 'view')
  @ValidateRequest(notificationIdParamSchema)
  public async getById(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
  ): Promise<ApiSuccessResponse<NotificationView>> {
    const item = await this.notificationService.getNotification(actor.id, id);
    return ApiResponse.success(notificationView(item), 'Notification retrieved successfully');
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('notifications', 'edit')
  @ValidateRequest(notificationIdParamSchema)
  public async markRead(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
  ): Promise<ApiSuccessResponse<NotificationView>> {
    const item = await this.notificationService.markRead(actor.id, id);
    return ApiResponse.success(notificationView(item), 'Notification marked as read');
  }
}
