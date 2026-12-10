import { Controller, Get } from '@nestjs/common';
import type { ApiSuccessResponse } from '../../common/interfaces/api-response.interface';
import { ApiResponse } from '../../common/utils/api-response';
import { HealthService, type HealthStatus } from './health.service';

/** Health check: /api/health, /api/health/live, /api/health/ready. */
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  public getHealth(): ApiSuccessResponse<HealthStatus> {
    const health = this.healthService.getHealthStatus();
    return ApiResponse.success(health, 'Service is healthy');
  }

  @Get('live')
  public getLiveness(): ApiSuccessResponse<{ status: 'live' }> {
    return ApiResponse.success({ status: 'live' }, 'Service is live');
  }

  @Get('ready')
  public async getReadiness(): Promise<
    ApiSuccessResponse<{ status: 'ready'; database: 'connected' }>
  > {
    const ready = await this.healthService.checkReadiness();
    return ApiResponse.success(ready, 'Service is ready');
  }
}
