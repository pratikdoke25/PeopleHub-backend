import { Controller, Get, Inject } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { ApiSuccessResponse } from './common/interfaces/api-response.interface';
import { ApiResponse } from './common/utils/api-response';
import { appConfig, type AppConfig } from './config/app.config';

/** Root endpoint (`GET /`): API name, version, health probes and docs. */
@Controller()
export class AppController {
  constructor(
    @Inject(appConfig.KEY) private readonly config: AppConfig,
    private readonly dataSource: DataSource,
  ) {}

  @Get()
  public getInfo(): Record<string, string> {
    return {
      name: 'PeopleHub Backend API',
      version: '1.0.0',
      health: '/api/health',
      ...(this.config.SWAGGER_ENABLED && { docs: '/api/docs' }),
      timestamp: new Date().toISOString(),
    };
  }

  @Get('health/live')
  public getLiveness(): ApiSuccessResponse<{ status: 'live' }> {
    return ApiResponse.success({ status: 'live' }, 'Service is live');
  }

  @Get('health/ready')
  public async getReadiness(): Promise<
    ApiSuccessResponse<{ status: 'ready'; database: 'connected' }>
  > {
    await this.dataSource.query('SELECT 1');
    return ApiResponse.success({ status: 'ready', database: 'connected' }, 'Service is ready');
  }
}
