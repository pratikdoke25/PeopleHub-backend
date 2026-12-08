import { forwardRef, Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module';
import { UsersModule } from '../users/users.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { OtpService } from './otp.service';
import { RefreshTokenRepository } from './refresh-token.repository';
import { TokenService } from './token.service';

/**
 * Authentication: password login with email OTP, JWT access tokens and rotating refresh tokens.
 *
 * Exports `TokenService` (needed by `JwtAuthGuard` in other modules) and `AuthService` (used by
 * `GET /users/me` and SSO). `UsersModule` and this module depend on each other, hence `forwardRef`.
 */
@Module({
  imports: [forwardRef(() => UsersModule), MailModule],
  controllers: [AuthController],
  providers: [AuthService, OtpService, RefreshTokenRepository, TokenService],
  exports: [AuthService, TokenService],
})
export class AuthModule {}
