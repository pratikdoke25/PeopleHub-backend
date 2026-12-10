import { Controller, Get, UseGuards } from '@nestjs/common';
import type { ApiSuccessResponse } from '../../common/interfaces/api-response.interface';
import { ApiResponse } from '../../common/utils/api-response';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RbacService } from './rbac.service';

@Controller('permissions')
@UseGuards(JwtAuthGuard)
export class PermissionsController {
  constructor(private readonly rbacService: RbacService) {}

  @Get()
  public getCatalogue(): ApiSuccessResponse<ReturnType<RbacService['getCatalogue']>> {
    return ApiResponse.success(
      this.rbacService.getCatalogue(),
      'Permission catalogue retrieved successfully',
    );
  }
}
