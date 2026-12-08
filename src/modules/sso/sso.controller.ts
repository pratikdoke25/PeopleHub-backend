import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';
import { ValidateRequest } from '../../common/decorators/validate-request.decorator';
import { AppError } from '../../common/errors/app-error';
import type { ApiSuccessResponse } from '../../common/interfaces/api-response.interface';
import { logger } from '../../common/logger/logger';
import { ApiResponse } from '../../common/utils/api-response';
import { appConfig, type AppConfig } from '../../config/app.config';
import { loginView, type LoginView } from '../auth/auth.view';
import { ssoExchangeSchema, type SsoExchangeDto } from './dto/sso.dto';
import { SSO_LOGIN_TTL_SECONDS, SsoService } from './sso.service';

/**
 * Ties the whole sign-in to the browser that started it: the provider's callback and the code
 * exchange both require it, which prevents login CSRF (being signed into someone else's account).
 */
const LOGIN_COOKIE = 'peoplehub_sso_login';

/** Base path of the SSO routes, from the public callback URL (correct behind a path prefix). */
const ssoRoutesPath = (redirectUri: string | undefined): string => {
  const callbackPath = redirectUri ? new URL(redirectUri).pathname : '/';
  return callbackPath.slice(0, callbackPath.lastIndexOf('/')) || '/';
};

/**
 * Single sign-on: /api/v1/auth/sso (only when SSO_ENABLED=true).
 *
 * The GET endpoints are browser navigations, not API calls, so failures are shown on the frontend
 * page instead of as JSON. Expected failures (AppError) carry a user-facing message.
 */
@Controller('auth/sso')
export class SsoController {
  private readonly loginCookieOptions: CookieOptions;

  constructor(
    private readonly ssoService: SsoService,
    @Inject(appConfig.KEY) private readonly config: AppConfig,
  ) {
    this.loginCookieOptions = {
      httpOnly: true,
      secure: config.NODE_ENV === 'production',
      // Lax, not Strict: the cookie must be sent when the provider redirects the browser back here.
      sameSite: 'lax',
      path: ssoRoutesPath(config.SSO_REDIRECT_URI),
    };
  }

  /** Redirects the browser to the identity provider's login page. */
  @Get('login')
  public async login(@Res() res: Response): Promise<void> {
    try {
      const { authorizationUrl, loginId } = await this.ssoService.startLogin();
      res.cookie(LOGIN_COOKIE, loginId, {
        ...this.loginCookieOptions,
        maxAge: SSO_LOGIN_TTL_SECONDS * 1000,
      });
      res.redirect(authorizationUrl);
    } catch (error) {
      this.redirectWithError(
        res,
        error,
        'Single sign-on is unavailable right now. Please try again.',
      );
    }
  }

  /** The identity provider redirects here after sign-in; we then redirect to the frontend. */
  @Get('callback')
  public async callback(@Req() req: Request, @Res() res: Response): Promise<void> {
    try {
      const query = new URL(req.originalUrl, 'http://localhost').search;
      const code = await this.ssoService.finishLogin(query, req.cookies?.[LOGIN_COOKIE]);
      // The login cookie stays until the exchange, which checks it.
      this.redirectToFrontend(res, { code });
    } catch (error) {
      res.clearCookie(LOGIN_COOKIE, this.loginCookieOptions);
      this.redirectWithError(res, error, 'Single sign-on failed. Please try again.');
    }
  }

  /** Ends the user's session at the identity provider (single logout). */
  @Get('logout')
  public async logout(@Res() res: Response): Promise<void> {
    try {
      res.redirect(await this.ssoService.getLogoutUrl());
    } catch (error) {
      this.redirectWithError(
        res,
        error,
        'Could not sign you out of single sign-on. Please try again.',
      );
    }
  }

  /**
   * Trades the one-time code from the callback for PeopleHub tokens. The frontend must send this
   * request with credentials (cookies), so the login cookie proves it is the same browser.
   */
  @Post('exchange')
  @HttpCode(HttpStatus.OK)
  @ValidateRequest(ssoExchangeSchema)
  public async exchange(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() body: SsoExchangeDto,
  ): Promise<ApiSuccessResponse<LoginView>> {
    const loginId = req.cookies?.[LOGIN_COOKIE];
    res.clearCookie(LOGIN_COOKIE, this.loginCookieOptions);
    const result = await this.ssoService.exchangeCode(body.code, loginId);
    return ApiResponse.success(loginView(result), 'Login successful');
  }

  /** Sends the browser to the frontend's SSO page with `?code=...` or `?error=...`. */
  private redirectToFrontend(res: Response, params: Record<string, string>): void {
    const url = new URL(this.config.SSO_FRONTEND_CALLBACK_URL!);
    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, value);
    }
    res.redirect(url.href);
  }

  private redirectWithError(res: Response, error: unknown, fallbackMessage: string): void {
    if (!(error instanceof AppError)) {
      logger.error('SSO request failed:', error);
    }
    this.redirectToFrontend(res, {
      error: error instanceof AppError ? error.message : fallbackMessage,
    });
  }
}
