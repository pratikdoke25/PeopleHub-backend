import { z } from 'zod';
import type { PaginationMeta } from '../common/pagination/pagination';
import type { HealthStatus } from '../modules/health/health.service';
import type { AuthTokens } from '../modules/auth/auth.types';
import type { LoginView, MfaRequiredView, TokensView } from '../modules/auth/auth.view';
import type { LocationView } from '../modules/locations/location.view';
import type { OrganizationView } from '../modules/organizations/organization.view';
import type { UserView } from '../modules/users/user.view';
import { locationIdSchema, locationNameSchema } from '../modules/locations/dto/location.dto';
import {
  organizationIdSchema,
  organizationNameSchema,
  organizationSlugSchema,
} from '../modules/organizations/dto/organization.dto';
import {
  userEmailSchema,
  userIdSchema,
  userNameSchema,
  userRoleSchema,
} from '../modules/users/dto/user.dto';

/**
 * Response schemas used only for OpenAPI documentation.
 *
 * `satisfies z.ZodType<...>` makes the TypeScript build fail if a documented schema drifts
 * from the view it describes (e.g. a field is added to `UserView` but not documented here).
 */

const timestamp = z.iso
  .datetime()
  .meta({ description: 'ISO 8601 timestamp', example: '2026-11-20T09:30:00.000Z' });

export const userSchema = z
  .object({
    id: userIdSchema,
    name: userNameSchema,
    email: userEmailSchema,
    role: userRoleSchema,
    organizationId: organizationIdSchema.nullable(),
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  .meta({ id: 'User' }) satisfies z.ZodType<UserView>;

export const organizationSchema = z
  .object({
    id: organizationIdSchema,
    name: organizationNameSchema,
    slug: organizationSlugSchema,
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  .meta({ id: 'Organization' }) satisfies z.ZodType<OrganizationView>;

export const locationSchema = z
  .object({
    id: locationIdSchema,
    organizationId: organizationIdSchema,
    name: locationNameSchema,
    address: z.string().nullable(),
    city: z.string().nullable(),
    state: z.string().nullable(),
    country: z.string(),
    postalCode: z.string().nullable(),
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  .meta({ id: 'Location' }) satisfies z.ZodType<LocationView>;

export const healthStatusSchema = z
  .object({
    status: z.enum(['healthy', 'unhealthy']).meta({ example: 'healthy' }),
    uptime: z.int().nonnegative().meta({ description: 'Process uptime in seconds', example: 120 }),
    environment: z.string().meta({ example: 'development' }),
    timestamp,
    memory: z.object({
      rss: z.string().meta({ example: '96 MB' }),
      heapTotal: z.string().meta({ example: '32 MB' }),
      heapUsed: z.string().meta({ example: '16 MB' }),
    }),
  })
  .meta({ id: 'HealthStatus' }) satisfies z.ZodType<HealthStatus>;

/** Wraps a payload schema in the standard `ApiSuccessResponse` envelope. */
const successEnvelope = <T extends z.ZodType>(data: T, exampleMessage: string) =>
  z.object({
    success: z.literal(true),
    message: z.string().meta({ example: exampleMessage }),
    data,
    timestamp,
  });

const paginationSchema = z
  .object({
    pageNo: z.int().positive().meta({ description: 'Page returned', example: 1 }),
    pageSize: z.int().nonnegative().meta({
      description: 'Records per page (all matching records when no page was requested)',
      example: 20,
    }),
    totalItems: z.int().nonnegative().meta({ description: 'Records matching', example: 42 }),
    totalPages: z.int().nonnegative().meta({ example: 3 }),
  })
  .meta({ id: 'Pagination' }) satisfies z.ZodType<PaginationMeta>;

/** The `ApiPaginatedResponse` envelope: a page of `item` records plus `pagination`. */
const paginatedEnvelope = <T extends z.ZodType>(item: T, exampleMessage: string) =>
  z.object({
    success: z.literal(true),
    message: z.string().meta({ example: exampleMessage }),
    data: z.array(item),
    pagination: paginationSchema,
    timestamp,
  });

export const healthResponseSchema = successEnvelope(healthStatusSchema, 'Service is healthy').meta({
  id: 'HealthResponse',
});

export const userResponseSchema = successEnvelope(userSchema, 'User retrieved successfully').meta({
  id: 'UserResponse',
});

export const userListResponseSchema = paginatedEnvelope(
  userSchema,
  'Users retrieved successfully',
).meta({ id: 'UserListResponse' });

export const organizationResponseSchema = successEnvelope(
  organizationSchema,
  'Organization retrieved successfully',
).meta({ id: 'OrganizationResponse' });

export const organizationListResponseSchema = paginatedEnvelope(
  organizationSchema,
  'Organizations retrieved successfully',
).meta({ id: 'OrganizationListResponse' });

export const locationResponseSchema = successEnvelope(
  locationSchema,
  'Location retrieved successfully',
).meta({ id: 'LocationResponse' });

export const locationListResponseSchema = paginatedEnvelope(
  locationSchema,
  'Locations retrieved successfully',
).meta({ id: 'LocationListResponse' });

export const validationIssueSchema = z
  .object({
    field: z
      .string()
      .meta({ description: 'Dot-separated path of the invalid field', example: 'email' }),
    message: z.string().meta({ example: 'Must be a valid email address' }),
  })
  .meta({ id: 'ValidationIssue' });

export const errorResponseSchema = z
  .object({
    success: z.literal(false),
    message: z.string().meta({ example: 'Validation failed' }),
    errors: z.array(validationIssueSchema).optional().meta({
      description: 'Field-level validation errors (present on 400 validation failures)',
    }),
    stack: z.string().optional().meta({ description: 'Stack trace (omitted in production)' }),
    timestamp,
  })
  .meta({ id: 'ErrorResponse' });

export const authTokensSchema = z
  .object({
    tokenType: z.literal('Bearer'),
    accessToken: z.string().meta({
      description: 'JWT to send as `Authorization: Bearer <accessToken>`',
      example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
    }),
    accessTokenExpiresIn: z
      .int()
      .positive()
      .meta({ description: 'Access token lifetime in seconds', example: 900 }),
    refreshToken: z.string().meta({
      description: 'Single-use token for POST /api/v1/auth/refresh; replaced on every refresh',
      example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
    }),
    refreshTokenExpiresIn: z
      .int()
      .positive()
      .meta({ description: 'Refresh token lifetime in seconds', example: 604800 }),
  })
  .meta({ id: 'AuthTokens' }) satisfies z.ZodType<AuthTokens>;

export const loginResponseSchema = successEnvelope(
  z.object({ user: userSchema, tokens: authTokensSchema }) satisfies z.ZodType<LoginView>,
  'Login successful',
).meta({ id: 'LoginResponse' });

export const mfaRequiredSchema = z
  .object({
    mfaRequired: z.literal(true),
    tempToken: z.string().meta({
      description:
        'Temporary token to pass to POST /api/v1/auth/verify-otp alongside the 6-digit OTP',
      example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
    }),
    expiresIn: z
      .int()
      .positive()
      .meta({ description: 'OTP validity lifetime in seconds', example: 300 }),
  })
  .meta({ id: 'MfaRequiredResponse' }) satisfies z.ZodType<MfaRequiredView>;

export const mfaChallengeResponseSchema = successEnvelope(
  mfaRequiredSchema,
  'OTP verification code sent to your email',
).meta({ id: 'MfaChallengeResponse' });

export const resendOtpResponseSchema = successEnvelope(
  z.object({
    expiresIn: z
      .int()
      .positive()
      .meta({ description: 'OTP validity lifetime in seconds', example: 300 }),
  }),
  'New verification code sent',
).meta({ id: 'ResendOtpResponse' });

export const tokenResponseSchema = successEnvelope(
  z.object({ tokens: authTokensSchema }) satisfies z.ZodType<TokensView>,
  'Tokens refreshed successfully',
).meta({ id: 'TokenResponse' });

export const genericSuccessSchema = successEnvelope(
  z.record(z.string(), z.unknown()),
  'Success',
).meta({ id: 'GenericSuccessResponse' });

export const genericListSuccessSchema = paginatedEnvelope(
  z.record(z.string(), z.unknown()),
  'Retrieved successfully',
).meta({ id: 'GenericListResponse' });
