import { Controller, Get } from '@nestjs/common';
import type { ApiSuccessResponse } from '../../common/interfaces/api-response.interface';
import { ApiResponse } from '../../common/utils/api-response';
import { HealthService, type HealthStatus } from './health.service';

/** Health check: /api/health. */
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  public getHealth(): ApiSuccessResponse<HealthStatus> {
    const health = this.healthService.getHealthStatus();
    return ApiResponse.success(health, 'Service is healthy');
  }
}
