import { Controller, Get, Inject } from '@nestjs/common';
import { appConfig, type AppConfig } from './config/app.config';

/** Root endpoint (`GET /`): API name, version and where to find health and docs. */
@Controller()
export class AppController {
  constructor(@Inject(appConfig.KEY) private readonly config: AppConfig) {}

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
}
