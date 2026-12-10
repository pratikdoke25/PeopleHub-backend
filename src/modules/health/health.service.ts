import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { appConfig, type AppConfig } from '../../config/app.config';

export interface HealthStatus {
  status: 'healthy' | 'unhealthy';
  uptime: number;
  environment: string;
  timestamp: string;
  memory: {
    rss: string;
    heapTotal: string;
    heapUsed: string;
  };
}

@Injectable()
export class HealthService {
  constructor(
    @Inject(appConfig.KEY) private readonly config: AppConfig,
    private readonly dataSource: DataSource,
  ) {}

  public getHealthStatus(): HealthStatus {
    const memoryUsage = process.memoryUsage();

    return {
      status: 'healthy',
      uptime: Math.floor(process.uptime()),
      environment: this.config.NODE_ENV,
      timestamp: new Date().toISOString(),
      memory: {
        rss: `${Math.round(memoryUsage.rss / 1024 / 1024)} MB`,
        heapTotal: `${Math.round(memoryUsage.heapTotal / 1024 / 1024)} MB`,
        heapUsed: `${Math.round(memoryUsage.heapUsed / 1024 / 1024)} MB`,
      },
    };
  }

  public async checkReadiness(): Promise<{ status: 'ready'; database: 'connected' }> {
    await this.dataSource.query('SELECT 1');
    return { status: 'ready', database: 'connected' };
  }
}
