import { Body, Controller, Get, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ValidateRequest } from '../../common/decorators/validate-request.decorator';
import type { ApiSuccessResponse } from '../../common/interfaces/api-response.interface';
import { ApiResponse } from '../../common/utils/api-response';
import { userView, type UserView } from '../users/user.view';
import { AuthService } from './auth.service';
import type { AuthUser } from './auth.types';
import {
  loginView,
  mfaRequiredView,
  tokensView,
  type LoginView,
  type MfaRequiredView,
  type TokensView,
} from './auth.view';
import { CurrentUser } from './decorators/current-user.decorator';
import {
  loginSchema,
  logoutSchema,
  refreshTokenSchema,
  registerSchema,
  resendOtpSchema,
  verifyOtpSchema,
  type LoginDto,
  type LogoutDto,
  type RefreshTokenDto,
  type RegisterDto,
  type ResendOtpDto,
  type VerifyOtpDto,
} from './dto/auth.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';

/** Registration, login (with email OTP), token refresh and logout: /api/v1/auth. */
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
  ): Promise<ApiSuccessResponse<LoginView | MfaRequiredView>> {
    const result = await this.authService.login(body);
    if (result.mfaRequired) {
      return ApiResponse.success(
        mfaRequiredView(result),
        'OTP verification code sent to your email',
      );
    }
    return ApiResponse.success(loginView(result), 'Login successful');
  }

  @Post('verify-otp')
  @HttpCode(HttpStatus.OK)
  @ValidateRequest(verifyOtpSchema)
  public async verifyOtp(@Body() body: VerifyOtpDto): Promise<ApiSuccessResponse<LoginView>> {
    const result = await this.authService.verifyOtp(body);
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
}
