import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { ListParams } from '../../common/decorators/list-params.decorator';
import { ValidateRequest } from '../../common/decorators/validate-request.decorator';
import type {
  ApiPaginatedResponse,
  ApiSuccessResponse,
} from '../../common/interfaces/api-response.interface';
import type { ListOptions } from '../../common/pagination/pagination';
import { ApiResponse } from '../../common/utils/api-response';
import { AuthService } from '../auth/auth.service';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { TenantId } from '../auth/decorators/tenant-id.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import {
  replacePermissionOverridesSchema,
  type ReplacePermissionOverridesDto,
} from '../rbac/dto/rbac.dto';
import { RbacService } from '../rbac/rbac.service';
import { roleGrantView, type RoleGrantView } from '../rbac/rbac.view';
import {
  createUserSchema,
  updateUserSchema,
  userIdParamSchema,
  type CreateUserDto,
  type UpdateUserDto,
} from './dto/user.dto';
import { UserService } from './user.service';
import { userListView, userView, type UserView } from './user.view';

/** User management: /api/v1/users. Every endpoint requires a valid access token. */
@Controller('users')
@UseGuards(JwtAuthGuard)
export class UserController {
  constructor(
    private readonly userService: UserService,
    private readonly authService: AuthService,
    private readonly rbacService: RbacService,
  ) {}

  /** Current user profile; accessible without an organization. Declared before `:id`. */
  @Get('me')
  public async me(@CurrentUser() user: AuthUser): Promise<ApiSuccessResponse<UserView>> {
    const currentUser = await this.authService.getCurrentUser(user.id);
    return ApiResponse.success(userView(currentUser), 'Current user retrieved successfully');
  }

  // The routes below are tenant-scoped.

  /** Lists users, paginated and searchable with `?page_no=&page_size=&search=`. */
  @Get()
  @UseGuards(TenantGuard)
  public async getAllUsers(
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @ListParams() list: ListOptions,
  ): Promise<ApiPaginatedResponse<UserView>> {
    const { items, total } = await this.userService.getAllUsers(actor, tenantId, list);
    return ApiResponse.paginated(userListView(items), total, list, 'Users retrieved successfully');
  }

  /** Same as `GET /users`, with `page_no`, `page_size` and `search` sent as request headers. */
  @Post('search')
  @HttpCode(HttpStatus.OK)
  @UseGuards(TenantGuard)
  public searchUsers(
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @ListParams() list: ListOptions,
  ): Promise<ApiPaginatedResponse<UserView>> {
    return this.getAllUsers(actor, tenantId, list);
  }

  @Post()
  @UseGuards(TenantGuard, RolesGuard)
  @Roles('super_admin', 'org_admin', 'admin')
  @ValidateRequest(createUserSchema)
  public async createUser(
    @Body() body: CreateUserDto,
    @CurrentUser() actor: AuthUser,
  ): Promise<ApiSuccessResponse<UserView>> {
    const user = await this.userService.createUser(body, actor);
    return ApiResponse.success(userView(user), 'User created successfully');
  }

  @Get(':id')
  @UseGuards(TenantGuard)
  @ValidateRequest(userIdParamSchema)
  public async getUserById(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
  ): Promise<ApiSuccessResponse<UserView>> {
    const user = await this.userService.getUserById(id, actor);
    return ApiResponse.success(userView(user), 'User retrieved successfully');
  }

  @Put(':id')
  @UseGuards(TenantGuard)
  @ValidateRequest(updateUserSchema)
  public async replaceUser(
    @Param('id') id: string,
    @Body() body: UpdateUserDto,
    @CurrentUser() actor: AuthUser,
  ): Promise<ApiSuccessResponse<UserView>> {
    const user = await this.userService.updateUser(actor, id, body);
    return ApiResponse.success(userView(user), 'User updated successfully');
  }

  /** Self-or-admin and role-change rules are enforced in UserService.updateUser. */
  @Patch(':id')
  @UseGuards(TenantGuard)
  @ValidateRequest(updateUserSchema)
  public async updateUser(
    @Param('id') id: string,
    @Body() body: UpdateUserDto,
    @CurrentUser() actor: AuthUser,
  ): Promise<ApiSuccessResponse<UserView>> {
    const user = await this.userService.updateUser(actor, id, body);
    return ApiResponse.success(userView(user), 'User updated successfully');
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(TenantGuard, RolesGuard)
  @Roles('super_admin', 'org_admin', 'admin')
  @ValidateRequest(userIdParamSchema)
  public async deleteUser(@Param('id') id: string, @CurrentUser() actor: AuthUser): Promise<void> {
    await this.userService.deleteUser(id, actor);
  }

  @Get(':id/permission-overrides')
  @UseGuards(TenantGuard, RolesGuard)
  @Roles('super_admin', 'org_admin', 'admin')
  @ValidateRequest(userIdParamSchema)
  public async getPermissionOverrides(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
  ): Promise<ApiSuccessResponse<RoleGrantView[]>> {
    const overrides = await this.rbacService.getUserOverrides(actor, id, tenantId);
    return ApiResponse.success(
      overrides.map(roleGrantView),
      'Permission overrides retrieved successfully',
    );
  }

  @Put(':id/permission-overrides')
  @UseGuards(TenantGuard)
  @ValidateRequest(replacePermissionOverridesSchema)
  public async replacePermissionOverrides(
    @Param('id') id: string,
    @Body() body: ReplacePermissionOverridesDto,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<RoleGrantView[]>> {
    const overrides = await this.rbacService.replaceUserOverrides(
      actor,
      id,
      body,
      tenantId,
      req.requestId,
    );
    return ApiResponse.success(
      overrides.map(roleGrantView),
      'Permission overrides updated successfully',
    );
  }
}
