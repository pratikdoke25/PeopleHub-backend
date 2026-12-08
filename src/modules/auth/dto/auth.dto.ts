import { z } from 'zod';
import { passwordSchema, userEmailSchema, userNameSchema } from '../../users/dto/user.dto';

const refreshTokenBody = z
  .object({
    refreshToken: z
      .string()
      .min(1, 'Refresh token is required')
      .meta({ description: 'Refresh token returned by login or refresh' }),
  })
  .meta({ id: 'RefreshTokenRequest' });

export const registerSchema = {
  body: z
    .object({
      name: userNameSchema,
      email: userEmailSchema,
      password: passwordSchema,
    })
    .meta({ id: 'RegisterRequest' }),
};

export const loginSchema = {
  body: z
    .object({
      email: userEmailSchema,
      password: z
        .string()
        .min(1, 'Password is required')
        .max(1024)
        .meta({ example: 'S3cure-Passw0rd', format: 'password' }),
    })
    .meta({ id: 'LoginRequest' }),
};

export const refreshTokenSchema = { body: refreshTokenBody };

export const logoutSchema = { body: refreshTokenBody };

export const verifyOtpSchema = {
  body: z
    .object({
      tempToken: z
        .string()
        .min(1, 'Temporary token is required')
        .meta({ description: 'Temporary token received from /login' }),
      otp: z
        .string()
        .regex(/^\d{6}$/, 'OTP must be a 6-digit number')
        .meta({ example: '123456', description: '6-digit verification code' }),
    })
    .meta({ id: 'VerifyOtpRequest' }),
};

export const resendOtpSchema = {
  body: z
    .object({
      tempToken: z
        .string()
        .min(1, 'Temporary token is required')
        .meta({ description: 'Temporary token received from /login' }),
    })
    .meta({ id: 'ResendOtpRequest' }),
};

export type RegisterDto = z.infer<typeof registerSchema.body>;
export type LoginDto = z.infer<typeof loginSchema.body>;
export type VerifyOtpDto = z.infer<typeof verifyOtpSchema.body>;
export type ResendOtpDto = z.infer<typeof resendOtpSchema.body>;
export type RefreshTokenDto = z.infer<typeof refreshTokenSchema.body>;
export type LogoutDto = z.infer<typeof logoutSchema.body>;
