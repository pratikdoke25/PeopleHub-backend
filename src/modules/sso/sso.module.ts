import { Module, type MiddlewareConsumer, type NestModule } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import { appConfig, type AppConfig } from '../../config/app.config';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { OidcService, type OidcSettings } from './oidc.service';
import { OneTimeStore } from './one-time-store.service';
import { OIDC_SETTINGS, SSO_OPTIONS } from './sso.constants';
import { SsoController } from './sso.controller';
import { SsoService, type SsoOptions } from './sso.service';

/**
 * Single sign-on through an OpenID Connect provider (e.g. Keycloak). Only imported when
 * SSO_ENABLED=true (see AppModule).
 */
@Module({
  imports: [AuthModule, UsersModule],
  controllers: [SsoController],
  providers: [
    SsoService,
    OidcService,
    OneTimeStore,
    {
      provide: OIDC_SETTINGS,
      inject: [appConfig.KEY],
      useFactory: (config: AppConfig): OidcSettings => ({
        issuerUrl: config.SSO_ISSUER_URL,
        clientId: config.SSO_CLIENT_ID,
        clientSecret: config.SSO_CLIENT_SECRET,
        redirectUri: config.SSO_REDIRECT_URI,
        postLogoutRedirectUri: config.SSO_POST_LOGOUT_REDIRECT_URI,
      }),
    },
    {
      provide: SSO_OPTIONS,
      inject: [appConfig.KEY],
      useFactory: (config: AppConfig): SsoOptions => ({ autoRegister: config.SSO_AUTO_REGISTER }),
    },
  ],
})
export class SsoModule implements NestModule {
  public configure(consumer: MiddlewareConsumer): void {
    // The login cookie is the only cookie the API reads.
    consumer.apply(cookieParser()).forRoutes(SsoController);
  }
}
