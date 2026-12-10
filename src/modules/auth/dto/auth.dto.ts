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
      email: userEmailSchema.optional(),
      username: z.string().trim().min(1).max(80).optional(),
      password: z
        .string()
        .min(1, 'Password is required')
        .max(1024)
        .meta({ example: 'S3cure-Passw0rd', format: 'password' }),
      rememberMe: z.boolean().optional(),
    })
    .refine((d) => Boolean(d.email || d.username), {
      message: 'Email or username is required',
      path: ['email'],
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

export const updateProfileSchema = {
  body: z
    .object({
      name: userNameSchema.optional(),
      displayName: z.string().trim().min(2).max(150).optional(),
      phone: z.string().trim().max(30).optional(),
    })
    .refine((d) => Object.keys(d).length > 0, {
      message: 'At least one field must be provided for update',
    })
    .meta({ id: 'UpdateProfileRequest', minProperties: 1 }),
};

export const forgotPasswordSchema = {
  body: z
    .object({
      email: userEmailSchema,
    })
    .meta({ id: 'ForgotPasswordRequest' }),
};

export const resetPasswordSchema = {
  body: z
    .object({
      token: z.string().min(1, 'Reset token is required'),
      password: passwordSchema,
    })
    .meta({ id: 'ResetPasswordRequest' }),
};

export const changePasswordSchema = {
  body: z
    .object({
      currentPassword: z.string().min(1, 'Current password is required').max(1024),
      newPassword: passwordSchema,
    })
    .meta({ id: 'ChangePasswordRequest' }),
};

export const sessionIdParamSchema = {
  params: z.object({
    id: z.string().uuid('Invalid session ID format'),
  }),
};

export const mfaConfirmSchema = {
  body: z
    .object({
      code: z.string().regex(/^\d{6}$/, 'Code must be a 6-digit TOTP code'),
    })
    .meta({ id: 'MfaConfirmRequest' }),
};

export const mfaDisableSchema = {
  body: z
    .object({
      password: z.string().min(1).max(1024).optional(),
      code: z.string().trim().min(1).max(32).optional(),
    })
    .refine((d) => Boolean(d.password || d.code), {
      message: 'Password or MFA code is required to disable MFA',
    })
    .meta({ id: 'MfaDisableRequest' }),
};

export const mfaVerifySchema = {
  body: z
    .object({
      challengeId: z.string().uuid().optional(),
      tempToken: z.string().min(1).optional(),
      code: z.string().trim().min(1).max(32),
    })
    .refine((d) => Boolean(d.challengeId || d.tempToken), {
      message: 'challengeId or tempToken is required',
      path: ['challengeId'],
    })
    .meta({ id: 'MfaVerifyRequest' }),
};

export type RegisterDto = z.infer<typeof registerSchema.body>;
export type LoginDto = z.infer<typeof loginSchema.body>;
export type VerifyOtpDto = z.infer<typeof verifyOtpSchema.body>;
export type ResendOtpDto = z.infer<typeof resendOtpSchema.body>;
export type RefreshTokenDto = z.infer<typeof refreshTokenSchema.body>;
export type LogoutDto = z.infer<typeof logoutSchema.body>;
export type UpdateProfileDto = z.infer<typeof updateProfileSchema.body>;
export type ForgotPasswordDto = z.infer<typeof forgotPasswordSchema.body>;
export type ResetPasswordDto = z.infer<typeof resetPasswordSchema.body>;
export type ChangePasswordDto = z.infer<typeof changePasswordSchema.body>;
export type MfaConfirmDto = z.infer<typeof mfaConfirmSchema.body>;
export type MfaDisableDto = z.infer<typeof mfaDisableSchema.body>;
export type MfaVerifyDto = z.infer<typeof mfaVerifySchema.body>;
