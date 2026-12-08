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
  UseGuards,
} from '@nestjs/common';
import { ValidateRequest } from '../../common/decorators/validate-request.decorator';
import type { ApiSuccessResponse } from '../../common/interfaces/api-response.interface';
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
  ) {}

  /** Current user profile; accessible without an organization. Declared before `:id`. */
  @Get('me')
  public async me(@CurrentUser() user: AuthUser): Promise<ApiSuccessResponse<UserView>> {
    const currentUser = await this.authService.getCurrentUser(user.id);
    return ApiResponse.success(userView(currentUser), 'Current user retrieved successfully');
  }

  // The routes below are tenant-scoped.

  @Get()
  @UseGuards(TenantGuard)
  public async getAllUsers(
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
  ): Promise<ApiSuccessResponse<UserView[]>> {
    const users = await this.userService.getAllUsers(actor, tenantId);
    return ApiResponse.success(userListView(users), 'Users retrieved successfully');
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
}
