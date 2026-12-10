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
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { ValidateRequest } from '../../common/decorators/validate-request.decorator';
import type { ApiSuccessResponse } from '../../common/interfaces/api-response.interface';
import { ApiResponse } from '../../common/utils/api-response';
import { userView, type UserView } from '../users/user.view';
import { AuthService } from './auth.service';
import type { AuthUser } from './auth.types';
import {
  authSessionView,
  loginView,
  mfaRequiredView,
  tokensView,
  type AuthSessionView,
  type LoginView,
  type MfaRequiredView,
  type TokensView,
} from './auth.view';
import { CurrentUser } from './decorators/current-user.decorator';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  logoutSchema,
  mfaConfirmSchema,
  mfaDisableSchema,
  mfaVerifySchema,
  refreshTokenSchema,
  registerSchema,
  resendOtpSchema,
  resetPasswordSchema,
  sessionIdParamSchema,
  updateProfileSchema,
  verifyOtpSchema,
  type ChangePasswordDto,
  type ForgotPasswordDto,
  type LoginDto,
  type LogoutDto,
  type MfaConfirmDto,
  type MfaDisableDto,
  type MfaVerifyDto,
  type RefreshTokenDto,
  type RegisterDto,
  type ResendOtpDto,
  type ResetPasswordDto,
  type UpdateProfileDto,
  type VerifyOtpDto,
} from './dto/auth.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';

const clientMeta = (req: Request) => ({
  userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '',
  ipAddress: req.ip,
});

/** Registration, login (email OTP & TOTP MFA), sessions, password resets: /api/v1/auth. */
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @ValidateRequest(registerSchema)
  public async register(@Body() body: RegisterDto): Promise<ApiSuccessResponse<UserView>> {
    const user = await this.authService.register(body);
    return ApiResponse.success(userView(user), 'User registered successfully');
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ValidateRequest(loginSchema)
  public async login(
    @Body() body: LoginDto,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<LoginView | MfaRequiredView>> {
    const result = await this.authService.login(body, clientMeta(req));
    if (result.mfaRequired) {
      return ApiResponse.success(
        mfaRequiredView(result),
        result.mfaMethod === 'totp'
          ? 'MFA verification code required'
          : 'OTP verification code sent to your email',
      );
    }
    return ApiResponse.success(loginView(result), 'Login successful');
  }

  @Post('verify-otp')
  @HttpCode(HttpStatus.OK)
  @ValidateRequest(verifyOtpSchema)
  public async verifyOtp(
    @Body() body: VerifyOtpDto,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<LoginView>> {
    const result = await this.authService.verifyOtp(body, clientMeta(req));
    return ApiResponse.success(loginView(result), 'Authentication successful');
  }

  @Post('resend-otp')
  @HttpCode(HttpStatus.OK)
  @ValidateRequest(resendOtpSchema)
  public async resendOtp(
    @Body() body: ResendOtpDto,
  ): Promise<ApiSuccessResponse<{ expiresIn: number }>> {
    const result = await this.authService.resendOtp(body);
    return ApiResponse.success(result, 'New verification code sent');
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ValidateRequest(refreshTokenSchema)
  public async refresh(@Body() body: RefreshTokenDto): Promise<ApiSuccessResponse<TokensView>> {
    const tokens = await this.authService.refresh(body.refreshToken);
    return ApiResponse.success(tokensView(tokens), 'Tokens refreshed successfully');
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ValidateRequest(logoutSchema)
  public async logout(@Body() body: LogoutDto): Promise<void> {
    await this.authService.logout(body.refreshToken);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  public async me(@CurrentUser() user: AuthUser): Promise<ApiSuccessResponse<UserView>> {
    const currentUser = await this.authService.getCurrentUser(user.id);
    return ApiResponse.success(userView(currentUser), 'Current user retrieved successfully');
  }

  @Patch('me')
  @UseGuards(JwtAuthGuard)
  @ValidateRequest(updateProfileSchema)
  public async updateMe(
    @CurrentUser() user: AuthUser,
    @Body() body: UpdateProfileDto,
  ): Promise<ApiSuccessResponse<UserView>> {
    const updated = await this.authService.updateProfile(user.id, body);
    return ApiResponse.success(userView(updated), 'Profile updated successfully');
  }

  @Get('profile')
  @UseGuards(JwtAuthGuard)
  public async profile(@CurrentUser() user: AuthUser): Promise<ApiSuccessResponse<UserView>> {
    const currentUser = await this.authService.getCurrentUser(user.id);
    return ApiResponse.success(userView(currentUser), 'Profile retrieved successfully');
  }

  @Patch('profile')
  @UseGuards(JwtAuthGuard)
  @ValidateRequest(updateProfileSchema)
  public async updateProfile(
    @CurrentUser() user: AuthUser,
    @Body() body: UpdateProfileDto,
  ): Promise<ApiSuccessResponse<UserView>> {
    const updated = await this.authService.updateProfile(user.id, body);
    return ApiResponse.success(userView(updated), 'Profile updated successfully');
  }

  @Post('password/forgot')
  @HttpCode(HttpStatus.OK)
  @ValidateRequest(forgotPasswordSchema)
  public async forgotPassword(
    @Body() body: ForgotPasswordDto,
  ): Promise<ApiSuccessResponse<{ sent: true }>> {
    await this.authService.forgotPassword(body.email);
    return ApiResponse.success({ sent: true }, 'If the email exists, reset instructions were sent');
  }

  @Post('password/reset')
  @HttpCode(HttpStatus.OK)
  @ValidateRequest(resetPasswordSchema)
  public async resetPassword(
    @Body() body: ResetPasswordDto,
  ): Promise<ApiSuccessResponse<{ reset: true }>> {
    await this.authService.resetPassword(body.token, body.password);
    return ApiResponse.success({ reset: true }, 'Password reset successfully');
  }

  @Post('password/change')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ValidateRequest(changePasswordSchema)
  public async changePassword(
    @CurrentUser() user: AuthUser,
    @Body() body: ChangePasswordDto,
  ): Promise<ApiSuccessResponse<{ changed: true }>> {
    await this.authService.changePassword(user.id, body.currentPassword, body.newPassword);
    return ApiResponse.success({ changed: true }, 'Password changed successfully');
  }

  @Get('sessions')
  @UseGuards(JwtAuthGuard)
  public async listSessions(
    @CurrentUser() user: AuthUser,
  ): Promise<ApiSuccessResponse<AuthSessionView[]>> {
    const sessions = await this.authService.listSessions(user.id);
    return ApiResponse.success(
      sessions.map(authSessionView),
      'Sessions retrieved successfully',
    );
  }

  @Delete('sessions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard)
  @ValidateRequest(sessionIdParamSchema)
  public async revokeSession(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<void> {
    await this.authService.revokeSession(user.id, id);
  }

  @Post('mfa/setup')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  public async setupMfa(
    @CurrentUser() user: AuthUser,
  ): Promise<ApiSuccessResponse<{ secret: string; otpauthUri: string }>> {
    const data = await this.authService.setupMfa(user.id);
    return ApiResponse.success(data, 'MFA setup initiated');
  }

  @Post('mfa/confirm')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ValidateRequest(mfaConfirmSchema)
  public async confirmMfa(
    @CurrentUser() user: AuthUser,
    @Body() body: MfaConfirmDto,
  ): Promise<ApiSuccessResponse<{ recoveryCodes: string[] }>> {
    const data = await this.authService.confirmMfa(user.id, body.code);
    return ApiResponse.success(data, 'MFA enabled successfully');
  }

  @Post('mfa/disable')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ValidateRequest(mfaDisableSchema)
  public async disableMfa(
    @CurrentUser() user: AuthUser,
    @Body() body: MfaDisableDto,
  ): Promise<ApiSuccessResponse<{ enabled: false }>> {
    await this.authService.disableMfa(user.id, body);
    return ApiResponse.success({ enabled: false }, 'MFA disabled successfully');
  }

  @Post('mfa/verify')
  @HttpCode(HttpStatus.OK)
  @ValidateRequest(mfaVerifySchema)
  public async verifyMfa(
    @Body() body: MfaVerifyDto,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<LoginView>> {
    const result = await this.authService.verifyMfaChallenge(body, clientMeta(req));
    return ApiResponse.success(loginView(result), 'Authentication successful');
  }
}
