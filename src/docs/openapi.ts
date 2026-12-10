import { z } from 'zod';
import {
  createDocument,
  type ZodOpenApiOperationObject,
  type ZodOpenApiResponseObject,
} from 'zod-openapi';
import { listParamsSchema } from '../common/pagination/pagination';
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
  updateProfileSchema,
  verifyOtpSchema,
} from '../modules/auth/dto/auth.dto';
import {
  createDepartmentSchema,
  updateDepartmentSchema,
} from '../modules/departments/dto/department.dto';
import {
  createEmployeeSchema,
  updateEmployeeSchema,
} from '../modules/employees/dto/employee.dto';
import {
  checkInSchema,
  checkOutSchema,
  createAttendanceSchema,
  updateAttendanceSchema,
} from '../modules/attendance/dto/attendance.dto';
import {
  createLeaveBalanceSchema,
  createLeaveRequestSchema,
  createLeaveTypeSchema,
  reviewLeaveRequestSchema,
  updateLeaveBalanceSchema,
  updateLeaveTypeSchema,
} from '../modules/leaves/dto/leaves.dto';
import { updateNotificationPreferencesSchema } from '../modules/notifications/dto/notification.dto';
import {
  createCompensationSchema,
  createPayrollRunSchema,
  recordPaymentSchema,
} from '../modules/payroll/dto/payroll.dto';
import {
  createRoleSchema,
  replacePermissionOverridesSchema,
  updateRoleSchema,
} from '../modules/rbac/dto/rbac.dto';
import { ssoExchangeSchema } from '../modules/sso/dto/sso.dto';
import {
  createLocationSchema,
  locationIdParamSchema,
  updateLocationSchema,
} from '../modules/locations/dto/location.dto';
import {
  createOrganizationSchema,
  organizationIdParamSchema,
  updateOrganizationSchema,
  updateOrganizationSettingsSchema,
} from '../modules/organizations/dto/organization.dto';
import {
  createUserSchema,
  updateUserSchema,
  userIdParamSchema,
} from '../modules/users/dto/user.dto';
import {
  errorResponseSchema,
  genericListSuccessSchema,
  genericSuccessSchema,
  healthResponseSchema,
  locationListResponseSchema,
  locationResponseSchema,
  loginResponseSchema,
  mfaChallengeResponseSchema,
  organizationListResponseSchema,
  organizationResponseSchema,
  resendOtpResponseSchema,
  tokenResponseSchema,
  userListResponseSchema,
  userResponseSchema,
} from './schemas';

/**
 * OpenAPI 3.1 document, generated from the same Zod schemas the routes use for validation,
 * so request docs can't drift from what the API actually accepts.
 *
 * When adding a route, add its operation here as well.
 */

const errorResponse = (description: string): ZodOpenApiResponseObject => ({
  description,
  content: { 'application/json': { schema: errorResponseSchema } },
});

const json = <T>(schema: T) => ({ 'application/json': { schema } });

/** Marks an operation as requiring `Authorization: Bearer <accessToken>`. */
const bearerAuth = [{ bearerAuth: [] }];

const unauthorized = errorResponse('Access token is missing, invalid or expired');
const forbidden = errorResponse('Authenticated, but not allowed to perform this action');

/**
 * A list endpoint's two operations: `GET` takes `page_no`, `page_size` and `search` in the query
 * string, its `POST .../search` twin takes them as request headers. Both answer the same way.
 */
const listOperations = (
  operation: Pick<ZodOpenApiOperationObject, 'tags' | 'operationId' | 'summary'> & {
    searchIn: string;
    response: z.ZodType;
  },
): { list: ZodOpenApiOperationObject; search: ZodOpenApiOperationObject } => {
  const { searchIn, response, ...common } = operation;
  const description =
    `Without \`page_no\` and \`page_size\` every matching record is returned. ` +
    `\`search\` matches ${searchIn} (case-insensitive).`;
  const responses = {
    200: { description: 'One page of records', content: json(response) },
    400: errorResponse('Invalid pagination or search parameters'),
    401: unauthorized,
    403: forbidden,
  };
  return {
    list: {
      ...common,
      description,
      security: bearerAuth,
      requestParams: { query: listParamsSchema },
      responses,
    },
    search: {
      ...common,
      operationId: `${common.operationId}Search`,
      summary: `${common.summary} (parameters in headers)`,
      description,
      security: bearerAuth,
      requestParams: { header: listParamsSchema },
      responses,
    },
  };
};

const organizationList = listOperations({
  tags: ['Organizations'],
  operationId: 'listOrganizations',
  summary: 'List all organizations (Super Admin only)',
  searchIn: 'name and slug',
  response: organizationListResponseSchema,
});

const locationList = listOperations({
  tags: ['Locations'],
  operationId: 'listLocations',
  summary: 'List locations for current organization',
  searchIn: 'name, address, city, state, country and postal code',
  response: locationListResponseSchema,
});

const userList = listOperations({
  tags: ['Users'],
  operationId: 'listUsers',
  summary: 'List users in organization',
  searchIn: 'name and email',
  response: userListResponseSchema,
});

export const openApiDocument = createDocument({
  openapi: '3.1.0',
  info: {
    title: 'PeopleHub Backend API',
    version: '1.0.0',
    description:
      'REST API for PeopleHub multi-tenant platform. All responses use a standard envelope: ' +
      '`{ success, message, data, timestamp }` on success and ' +
      '`{ success: false, message, errors?, timestamp }` on failure.\n\n' +
      '**Authentication:** call `POST /api/v1/auth/login`, then click **Authorize** and paste ' +
      'the `accessToken`. When it expires, exchange the `refreshToken` at ' +
      '`POST /api/v1/auth/refresh` for a new pair (each refresh token can be used only once).',
  },
  tags: [
    { name: 'Health', description: 'Service health and status' },
    { name: 'Auth', description: 'Registration, login, token refresh and logout' },
    {
      name: 'SSO',
      description:
        'Single sign-on with an OpenID Connect provider such as Keycloak. Available when ' +
        '`SSO_ENABLED=true`. The GET endpoints are browser redirects: open them in the browser.',
    },
    { name: 'Organizations', description: 'Organization management (Super Admin only)' },
    { name: 'Locations', description: 'Multi-tenant location management' },
    { name: 'Users', description: 'User management (requires authentication)' },
    { name: 'RBAC', description: 'Roles, grants, permissions and user overrides' },
    { name: 'Departments', description: 'Department directory' },
    { name: 'Employees', description: 'Employee directory and private documents' },
    { name: 'Attendance', description: 'Clock-in/out and manual attendance management' },
    { name: 'Leaves', description: 'Leave types, balances, requests and approvals' },
    { name: 'Payroll', description: 'Compensations, payroll runs and payslip PDFs' },
    { name: 'Reporting', description: 'Scoped dashboard and CSV exports' },
    { name: 'Notifications', description: 'In-app notifications and email preferences' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Access token from `POST /api/v1/auth/login` or `/refresh`',
      },
    },
  },
  paths: {
    '/api/health': {
      get: {
        tags: ['Health'],
        operationId: 'getHealth',
        summary: 'Health check',
        description: 'Returns service health, uptime, memory usage and environment.',
        responses: {
          200: { description: 'Service is healthy', content: json(healthResponseSchema) },
        },
      },
    },

    '/api/v1/auth/register': {
      post: {
        tags: ['Auth'],
        operationId: 'register',
        summary: 'Register a new account',
        description: 'Creates a user with the `user` role. Does not log in; call `/login` next.',
        requestBody: { required: true, content: json(registerSchema.body) },
        responses: {
          201: { description: 'User registered', content: json(userResponseSchema) },
          400: errorResponse('Validation failed or malformed JSON'),
          409: errorResponse('A user with this email already exists'),
        },
      },
    },

    '/api/v1/auth/login': {
      post: {
        tags: ['Auth'],
        operationId: 'login',
        summary: 'Log in with email and password',
        description:
          'Verifies credentials and issues a 6-digit OTP to the user email for 2FA. ' +
          'Returns a temporary token (`tempToken`) needed to verify the OTP.',
        requestBody: { required: true, content: json(loginSchema.body) },
        responses: {
          200: {
            description: 'OTP challenge initiated; check email / Mailpit',
            content: json(mfaChallengeResponseSchema),
          },
          400: errorResponse('Validation failed or malformed JSON'),
          401: errorResponse('Invalid email or password'),
        },
      },
    },

    '/api/v1/auth/verify-otp': {
      post: {
        tags: ['Auth'],
        operationId: 'verifyOtp',
        summary: 'Verify 2FA OTP code',
        description:
          'Validates the 6-digit OTP using the temporary token received from `/login`. ' +
          'On success, issues the access token and single-use refresh token.',
        requestBody: { required: true, content: json(verifyOtpSchema.body) },
        responses: {
          200: {
            description: 'OTP verified; tokens issued',
            content: json(loginResponseSchema),
          },
          400: errorResponse('Validation failed or malformed JSON'),
          401: errorResponse('Invalid or expired OTP / temporary token'),
        },
      },
    },

    '/api/v1/auth/resend-otp': {
      post: {
        tags: ['Auth'],
        operationId: 'resendOtp',
        summary: 'Resend OTP verification code',
        description: 'Generates and sends a new OTP using the existing temporary token.',
        requestBody: { required: true, content: json(resendOtpSchema.body) },
        responses: {
          200: {
            description: 'New OTP sent to email',
            content: json(resendOtpResponseSchema),
          },
          400: errorResponse('Validation failed or malformed JSON'),
          401: errorResponse('Invalid or expired temporary token'),
        },
      },
    },

    '/api/v1/auth/refresh': {
      post: {
        tags: ['Auth'],
        operationId: 'refreshToken',
        summary: 'Rotate refresh token',
        description:
          'Exchanges a valid refresh token for a fresh access/refresh token pair. ' +
          'The old refresh token is invalidated immediately.',
        requestBody: { required: true, content: json(refreshTokenSchema.body) },
        responses: {
          200: { description: 'Tokens rotated', content: json(tokenResponseSchema) },
          400: errorResponse('Validation failed or malformed JSON'),
          401: unauthorized,
        },
      },
    },

    '/api/v1/auth/logout': {
      post: {
        tags: ['Auth'],
        operationId: 'logout',
        summary: 'Log out',
        description:
          'Invalidates the supplied refresh token. Safe to call with an invalid or ' +
          'already-used token (always succeeds).',
        requestBody: { required: true, content: json(logoutSchema.body) },
        responses: {
          200: {
            description: 'Logged out',
            content: json(
              z.object({
                success: z.literal(true),
                message: z.string().meta({ example: 'Logged out successfully' }),
              }),
            ),
          },
          400: errorResponse('Validation failed or malformed JSON'),
        },
      },
    },

    '/api/v1/auth/sso/login': {
      get: {
        tags: ['SSO'],
        operationId: 'ssoLogin',
        summary: 'Start single sign-on (browser redirect)',
        description:
          'Redirects the browser to the identity provider login page. After sign-in, the browser ' +
          'comes back to `/sso/callback` and then to the frontend at `SSO_FRONTEND_CALLBACK_URL` ' +
          'with `?code=` (or `?error=`).',
        responses: { 302: { description: 'Redirect to the identity provider' } },
      },
    },

    '/api/v1/auth/sso/callback': {
      get: {
        tags: ['SSO'],
        operationId: 'ssoCallback',
        summary: 'Identity provider callback (browser redirect)',
        description:
          'Called by the identity provider, not by clients. Verifies the sign-in, then redirects ' +
          'to the frontend with a one-time `code` (valid 60 seconds) or an `error` message.',
        responses: { 302: { description: 'Redirect to the frontend SSO page' } },
      },
    },

    '/api/v1/auth/sso/exchange': {
      post: {
        tags: ['SSO'],
        operationId: 'ssoExchange',
        summary: 'Exchange the one-time SSO code for tokens',
        description:
          'Returns the same user and tokens as a password login. Each code works only once, and ' +
          'only from the browser that signed in: call it with credentials (cookies) included, ' +
          "e.g. `fetch(url, { credentials: 'include' })`.",
        requestBody: { required: true, content: json(ssoExchangeSchema.body) },
        responses: {
          200: { description: 'Signed in; tokens issued', content: json(loginResponseSchema) },
          400: errorResponse('Validation failed or malformed JSON'),
          401: errorResponse('Invalid, expired or already used code'),
        },
      },
    },

    '/api/v1/auth/sso/logout': {
      get: {
        tags: ['SSO'],
        operationId: 'ssoLogout',
        summary: 'End the identity provider session (browser redirect)',
        description:
          'Call `POST /auth/logout` first to revoke the PeopleHub refresh token, then open this ' +
          'URL to sign out of the identity provider too.',
        responses: { 302: { description: 'Redirect to the identity provider logout page' } },
      },
    },

    '/api/v1/organizations': {
      get: organizationList.list,
      post: {
        tags: ['Organizations'],
        operationId: 'createOrganization',
        summary: 'Create a new organization (Super Admin only)',
        security: bearerAuth,
        requestBody: { required: true, content: json(createOrganizationSchema.body) },
        responses: {
          201: { description: 'Organization created', content: json(organizationResponseSchema) },
          400: errorResponse('Validation failed or malformed JSON'),
          401: unauthorized,
          403: forbidden,
          409: errorResponse('Organization with slug already exists'),
        },
      },
    },

    '/api/v1/organizations/search': { post: organizationList.search },
    '/api/v1/organizations/{id}': {
      get: {
        tags: ['Organizations'],
        operationId: 'getOrganizationById',
        summary: 'Get organization by ID',
        security: bearerAuth,
        requestParams: { path: organizationIdParamSchema.params },
        responses: {
          200: { description: 'Organization retrieved', content: json(organizationResponseSchema) },
          400: errorResponse('Invalid organization ID format'),
          401: unauthorized,
          404: errorResponse('Organization not found'),
        },
      },
      patch: {
        tags: ['Organizations'],
        operationId: 'updateOrganization',
        summary: 'Update organization',
        security: bearerAuth,
        requestParams: { path: updateOrganizationSchema.params },
        requestBody: { required: true, content: json(updateOrganizationSchema.body) },
        responses: {
          200: { description: 'Organization updated', content: json(organizationResponseSchema) },
          400: errorResponse('Validation failed or malformed JSON'),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Organization not found'),
          409: errorResponse('Organization with slug already exists'),
        },
      },
      delete: {
        tags: ['Organizations'],
        operationId: 'deleteOrganization',
        summary: 'Delete organization (Super Admin only)',
        security: bearerAuth,
        requestParams: { path: organizationIdParamSchema.params },
        responses: {
          204: { description: 'Organization deleted' },
          400: errorResponse('Invalid organization ID format'),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Organization not found'),
        },
      },
    },

    '/api/v1/locations': {
      get: locationList.list,
      post: {
        tags: ['Locations'],
        operationId: 'createLocation',
        summary: 'Create a location for current organization',
        security: bearerAuth,
        requestBody: { required: true, content: json(createLocationSchema.body) },
        responses: {
          201: { description: 'Location created', content: json(locationResponseSchema) },
          400: errorResponse('Validation failed or malformed JSON'),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Organization not found'),
        },
      },
    },

    '/api/v1/locations/search': { post: locationList.search },
    '/api/v1/locations/{id}': {
      get: {
        tags: ['Locations'],
        operationId: 'getLocationById',
        summary: 'Get location by ID',
        security: bearerAuth,
        requestParams: { path: locationIdParamSchema.params },
        responses: {
          200: { description: 'Location retrieved', content: json(locationResponseSchema) },
          400: errorResponse('Invalid location ID format'),
          401: unauthorized,
          404: errorResponse('Location not found'),
        },
      },
      patch: {
        tags: ['Locations'],
        operationId: 'updateLocation',
        summary: 'Update location',
        security: bearerAuth,
        requestParams: { path: updateLocationSchema.params },
        requestBody: { required: true, content: json(updateLocationSchema.body) },
        responses: {
          200: { description: 'Location updated', content: json(locationResponseSchema) },
          400: errorResponse('Validation failed or malformed JSON'),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Location not found'),
        },
      },
      delete: {
        tags: ['Locations'],
        operationId: 'deleteLocation',
        summary: 'Delete location',
        security: bearerAuth,
        requestParams: { path: locationIdParamSchema.params },
        responses: {
          204: { description: 'Location deleted' },
          400: errorResponse('Invalid location ID format'),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Location not found'),
        },
      },
    },

    '/api/v1/users/me': {
      get: {
        tags: ['Users'],
        operationId: 'getCurrentUser',
        summary: 'Get current user profile',
        security: bearerAuth,
        responses: {
          200: { description: 'Current user profile', content: json(userResponseSchema) },
          401: unauthorized,
        },
      },
    },

    '/api/v1/users': {
      get: userList.list,
      post: {
        tags: ['Users'],
        operationId: 'createUser',
        summary: 'Create a user (Org Admin or Super Admin)',
        security: bearerAuth,
        requestBody: { required: true, content: json(createUserSchema.body) },
        responses: {
          201: { description: 'User created', content: json(userResponseSchema) },
          400: errorResponse('Validation failed or malformed JSON'),
          401: unauthorized,
          403: forbidden,
          409: errorResponse('A user with this email already exists'),
        },
      },
    },
    '/api/v1/users/search': { post: userList.search },
    '/api/v1/users/{id}': {
      get: {
        tags: ['Users'],
        operationId: 'getUserById',
        summary: 'Get a user by ID',
        security: bearerAuth,
        requestParams: { path: userIdParamSchema.params },
        responses: {
          200: { description: 'User found', content: json(userResponseSchema) },
          400: errorResponse('Invalid user ID format'),
          401: unauthorized,
          404: errorResponse('User not found'),
        },
      },
      patch: {
        tags: ['Users'],
        operationId: 'updateUser',
        summary: 'Update a user',
        description:
          'Users can update their own profile; admins can update anyone. Only admins can ' +
          'change `role`.',
        security: bearerAuth,
        requestParams: { path: updateUserSchema.params },
        requestBody: { required: true, content: json(updateUserSchema.body) },
        responses: {
          200: { description: 'User updated', content: json(userResponseSchema) },
          400: errorResponse('Validation failed or invalid user ID format'),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('User not found'),
          409: errorResponse('A user with this email already exists'),
        },
      },
      delete: {
        tags: ['Users'],
        operationId: 'deleteUser',
        summary: 'Delete a user (admin only)',
        security: bearerAuth,
        requestParams: { path: userIdParamSchema.params },
        responses: {
          204: { description: 'User deleted' },
          400: errorResponse('Invalid user ID format'),
          401: unauthorized,
          403: forbidden,
          404: errorResponse('User not found'),
        },
      },
    },
    '/api/v1/users/{id}/permission-overrides': {
      put: {
        tags: ['RBAC'],
        operationId: 'replaceUserPermissionOverrides',
        summary: 'Replace user module permission overrides (Super Admin only)',
        security: bearerAuth,
        requestParams: { path: replacePermissionOverridesSchema.params },
        requestBody: { required: true, content: json(replacePermissionOverridesSchema.body) },
        responses: {
          200: { description: 'Overrides updated', content: json(genericSuccessSchema) },
          401: unauthorized,
          403: forbidden,
        },
      },
    },
    '/api/v1/auth/profile': {
      get: {
        tags: ['Auth'],
        operationId: 'getProfile',
        summary: 'Get current user profile',
        security: bearerAuth,
        responses: { 200: { description: 'Profile', content: json(userResponseSchema) }, 401: unauthorized },
      },
      patch: {
        tags: ['Auth'],
        operationId: 'updateProfile',
        summary: 'Update safe profile fields',
        security: bearerAuth,
        requestBody: { required: true, content: json(updateProfileSchema.body) },
        responses: { 200: { description: 'Profile updated', content: json(userResponseSchema) }, 401: unauthorized },
      },
    },
    '/api/v1/auth/password/forgot': {
      post: {
        tags: ['Auth'],
        operationId: 'forgotPassword',
        summary: 'Request password reset email',
        requestBody: { required: true, content: json(forgotPasswordSchema.body) },
        responses: { 200: { description: 'Accepted', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/auth/password/reset': {
      post: {
        tags: ['Auth'],
        operationId: 'resetPassword',
        summary: 'Reset password using token',
        requestBody: { required: true, content: json(resetPasswordSchema.body) },
        responses: { 200: { description: 'Password reset', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/auth/password/change': {
      post: {
        tags: ['Auth'],
        operationId: 'changePassword',
        summary: 'Change current password',
        security: bearerAuth,
        requestBody: { required: true, content: json(changePasswordSchema.body) },
        responses: { 200: { description: 'Password changed', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/auth/sessions': {
      get: {
        tags: ['Auth'],
        operationId: 'listSessions',
        summary: 'List own auth sessions',
        security: bearerAuth,
        responses: { 200: { description: 'Sessions', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/auth/sessions/{id}': {
      delete: {
        tags: ['Auth'],
        operationId: 'revokeSession',
        summary: 'Revoke one own auth session',
        security: bearerAuth,
        responses: { 204: { description: 'Session revoked' } },
      },
    },
    '/api/v1/auth/mfa/setup': {
      post: {
        tags: ['Auth'],
        operationId: 'setupMfa',
        summary: 'Initiate TOTP MFA enrollment',
        security: bearerAuth,
        responses: { 200: { description: 'TOTP secret + otpauth URI', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/auth/mfa/confirm': {
      post: {
        tags: ['Auth'],
        operationId: 'confirmMfa',
        summary: 'Confirm TOTP MFA enrollment and receive recovery codes',
        security: bearerAuth,
        requestBody: { required: true, content: json(mfaConfirmSchema.body) },
        responses: { 200: { description: 'MFA confirmed', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/auth/mfa/disable': {
      post: {
        tags: ['Auth'],
        operationId: 'disableMfa',
        summary: 'Disable TOTP MFA',
        security: bearerAuth,
        requestBody: { required: true, content: json(mfaDisableSchema.body) },
        responses: { 200: { description: 'MFA disabled', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/auth/mfa/verify': {
      post: {
        tags: ['Auth'],
        operationId: 'verifyMfa',
        summary: 'Verify TOTP MFA challenge',
        requestBody: { required: true, content: json(mfaVerifySchema.body) },
        responses: { 200: { description: 'Authenticated', content: json(loginResponseSchema) } },
      },
    },
    '/api/v1/organization': {
      get: {
        tags: ['Organizations'],
        operationId: 'getOrganizationSettings',
        summary: 'Get current organization settings',
        security: bearerAuth,
        responses: { 200: { description: 'Organization settings', content: json(genericSuccessSchema) } },
      },
      patch: {
        tags: ['Organizations'],
        operationId: 'updateOrganizationSettings',
        summary: 'Update current organization settings',
        security: bearerAuth,
        requestBody: { required: true, content: json(updateOrganizationSettingsSchema.body) },
        responses: { 200: { description: 'Settings updated', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/permissions': {
      get: {
        tags: ['RBAC'],
        operationId: 'getPermissionCatalogue',
        summary: 'Get module permission catalogue',
        security: bearerAuth,
        responses: { 200: { description: 'Catalogue', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/roles': {
      get: {
        tags: ['RBAC'],
        operationId: 'listRoles',
        summary: 'List roles for current organization',
        security: bearerAuth,
        responses: { 200: { description: 'Roles', content: json(genericSuccessSchema) } },
      },
      post: {
        tags: ['RBAC'],
        operationId: 'createRole',
        summary: 'Create a custom role',
        security: bearerAuth,
        requestBody: { required: true, content: json(createRoleSchema.body) },
        responses: { 201: { description: 'Role created', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/roles/{id}': {
      get: {
        tags: ['RBAC'],
        operationId: 'getRole',
        summary: 'Get role by ID',
        security: bearerAuth,
        responses: { 200: { description: 'Role', content: json(genericSuccessSchema) } },
      },
      patch: {
        tags: ['RBAC'],
        operationId: 'updateRole',
        summary: 'Update custom role',
        security: bearerAuth,
        requestBody: { required: true, content: json(updateRoleSchema.body) },
        responses: { 200: { description: 'Role updated', content: json(genericSuccessSchema) } },
      },
      delete: {
        tags: ['RBAC'],
        operationId: 'deleteRole',
        summary: 'Delete unused custom role',
        security: bearerAuth,
        responses: { 204: { description: 'Role deleted' } },
      },
    },
    '/api/v1/departments': {
      get: {
        tags: ['Departments'],
        operationId: 'listDepartments',
        summary: 'List departments',
        security: bearerAuth,
        responses: { 200: { description: 'Departments', content: json(genericListSuccessSchema) } },
      },
      post: {
        tags: ['Departments'],
        operationId: 'createDepartment',
        summary: 'Create department',
        security: bearerAuth,
        requestBody: { required: true, content: json(createDepartmentSchema.body) },
        responses: { 201: { description: 'Created', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/departments/{id}': {
      get: {
        tags: ['Departments'],
        operationId: 'getDepartment',
        summary: 'Get department',
        security: bearerAuth,
        responses: { 200: { description: 'Department', content: json(genericSuccessSchema) } },
      },
      patch: {
        tags: ['Departments'],
        operationId: 'updateDepartment',
        summary: 'Update department',
        security: bearerAuth,
        requestBody: { required: true, content: json(updateDepartmentSchema.body) },
        responses: { 200: { description: 'Updated', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/departments/{id}/employees': {
      get: {
        tags: ['Departments'],
        operationId: 'listDepartmentEmployees',
        summary: 'List employees in department',
        security: bearerAuth,
        responses: { 200: { description: 'Employees', content: json(genericListSuccessSchema) } },
      },
    },
    '/api/v1/employees/me': {
      get: {
        tags: ['Employees'],
        operationId: 'getMyEmployeeProfile',
        summary: 'Get own employee profile',
        security: bearerAuth,
        responses: { 200: { description: 'Employee profile', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/employees': {
      get: {
        tags: ['Employees'],
        operationId: 'listEmployees',
        summary: 'List employees within scope',
        security: bearerAuth,
        responses: { 200: { description: 'Employees', content: json(genericListSuccessSchema) } },
      },
      post: {
        tags: ['Employees'],
        operationId: 'createEmployee',
        summary: 'Create employee',
        security: bearerAuth,
        requestBody: { required: true, content: json(createEmployeeSchema.body) },
        responses: { 201: { description: 'Created', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/employees/{id}': {
      get: {
        tags: ['Employees'],
        operationId: 'getEmployee',
        summary: 'Get employee by ID',
        security: bearerAuth,
        responses: { 200: { description: 'Employee', content: json(genericSuccessSchema) } },
      },
      patch: {
        tags: ['Employees'],
        operationId: 'updateEmployee',
        summary: 'Update employee',
        security: bearerAuth,
        requestBody: { required: true, content: json(updateEmployeeSchema.body) },
        responses: { 200: { description: 'Updated', content: json(genericSuccessSchema) } },
      },
      delete: {
        tags: ['Employees'],
        operationId: 'archiveEmployee',
        summary: 'Archive employee and disable linked access',
        security: bearerAuth,
        responses: { 204: { description: 'Archived' } },
      },
    },
    '/api/v1/attendance': {
      get: {
        tags: ['Attendance'],
        operationId: 'listAttendance',
        summary: 'List attendance records within scope',
        security: bearerAuth,
        responses: { 200: { description: 'Records', content: json(genericListSuccessSchema) } },
      },
      post: {
        tags: ['Attendance'],
        operationId: 'createManualAttendance',
        summary: 'Create manual attendance record',
        security: bearerAuth,
        requestBody: { required: true, content: json(createAttendanceSchema.body) },
        responses: { 201: { description: 'Created', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/attendance/check-in': {
      post: {
        tags: ['Attendance'],
        operationId: 'attendanceCheckIn',
        summary: 'Clock in',
        security: bearerAuth,
        requestBody: { required: false, content: json(checkInSchema.body) },
        responses: { 201: { description: 'Checked in', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/attendance/check-out': {
      post: {
        tags: ['Attendance'],
        operationId: 'attendanceCheckOut',
        summary: 'Clock out',
        security: bearerAuth,
        requestBody: { required: false, content: json(checkOutSchema.body) },
        responses: { 200: { description: 'Checked out', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/attendance/summary': {
      get: {
        tags: ['Attendance'],
        operationId: 'attendanceSummary',
        summary: 'Attendance summary',
        security: bearerAuth,
        responses: { 200: { description: 'Summary', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/attendance/{id}': {
      patch: {
        tags: ['Attendance'],
        operationId: 'updateManualAttendance',
        summary: 'Correct attendance record',
        security: bearerAuth,
        requestBody: { required: true, content: json(updateAttendanceSchema.body) },
        responses: { 200: { description: 'Updated', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/leave-types': {
      get: {
        tags: ['Leaves'],
        operationId: 'listLeaveTypes',
        summary: 'List leave types',
        security: bearerAuth,
        responses: { 200: { description: 'Leave types', content: json(genericListSuccessSchema) } },
      },
      post: {
        tags: ['Leaves'],
        operationId: 'createLeaveType',
        summary: 'Create leave type',
        security: bearerAuth,
        requestBody: { required: true, content: json(createLeaveTypeSchema.body) },
        responses: { 201: { description: 'Created', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/leave-types/{id}': {
      patch: {
        tags: ['Leaves'],
        operationId: 'updateLeaveType',
        summary: 'Update leave type',
        security: bearerAuth,
        requestBody: { required: true, content: json(updateLeaveTypeSchema.body) },
        responses: { 200: { description: 'Updated', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/leave-balances': {
      get: {
        tags: ['Leaves'],
        operationId: 'listLeaveBalances',
        summary: 'List leave balances',
        security: bearerAuth,
        responses: { 200: { description: 'Leave balances', content: json(genericListSuccessSchema) } },
      },
      post: {
        tags: ['Leaves'],
        operationId: 'createLeaveBalance',
        summary: 'Create leave balance allocation',
        security: bearerAuth,
        requestBody: { required: true, content: json(createLeaveBalanceSchema.body) },
        responses: { 201: { description: 'Allocated', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/leave-balances/{id}': {
      patch: {
        tags: ['Leaves'],
        operationId: 'updateLeaveBalance',
        summary: 'Update leave balance allocation',
        security: bearerAuth,
        requestBody: { required: true, content: json(updateLeaveBalanceSchema.body) },
        responses: { 200: { description: 'Updated', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/leave-requests': {
      get: {
        tags: ['Leaves'],
        operationId: 'listLeaveRequests',
        summary: 'List leave requests',
        security: bearerAuth,
        responses: { 200: { description: 'Requests', content: json(genericListSuccessSchema) } },
      },
      post: {
        tags: ['Leaves'],
        operationId: 'createLeaveRequest',
        summary: 'Submit leave request',
        security: bearerAuth,
        requestBody: { required: true, content: json(createLeaveRequestSchema.body) },
        responses: { 201: { description: 'Submitted', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/leave-requests/{id}/approve': {
      post: {
        tags: ['Leaves'],
        operationId: 'approveLeaveRequest',
        summary: 'Approve leave request',
        security: bearerAuth,
        requestBody: { required: false, content: json(reviewLeaveRequestSchema.body) },
        responses: { 200: { description: 'Approved', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/leave-requests/{id}/reject': {
      post: {
        tags: ['Leaves'],
        operationId: 'rejectLeaveRequest',
        summary: 'Reject leave request',
        security: bearerAuth,
        requestBody: { required: false, content: json(reviewLeaveRequestSchema.body) },
        responses: { 200: { description: 'Rejected', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/leave-requests/{id}/cancel': {
      post: {
        tags: ['Leaves'],
        operationId: 'cancelLeaveRequest',
        summary: 'Cancel own pending leave request',
        security: bearerAuth,
        responses: { 200: { description: 'Cancelled', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/compensations': {
      get: {
        tags: ['Payroll'],
        operationId: 'listCompensations',
        summary: 'List effective-dated compensations',
        security: bearerAuth,
        responses: { 200: { description: 'Compensations', content: json(genericListSuccessSchema) } },
      },
      post: {
        tags: ['Payroll'],
        operationId: 'createCompensation',
        summary: 'Create effective-dated compensation',
        security: bearerAuth,
        requestBody: { required: true, content: json(createCompensationSchema.body) },
        responses: { 201: { description: 'Created', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/payroll-runs': {
      get: {
        tags: ['Payroll'],
        operationId: 'listPayrollRuns',
        summary: 'List payroll runs',
        security: bearerAuth,
        responses: { 200: { description: 'Payroll runs', content: json(genericListSuccessSchema) } },
      },
      post: {
        tags: ['Payroll'],
        operationId: 'createPayrollRun',
        summary: 'Create draft payroll run',
        security: bearerAuth,
        requestBody: { required: true, content: json(createPayrollRunSchema.body) },
        responses: { 201: { description: 'Created', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/payroll-runs/{id}/calculate': {
      post: {
        tags: ['Payroll'],
        operationId: 'calculatePayrollRun',
        summary: 'Calculate payroll run',
        security: bearerAuth,
        responses: { 200: { description: 'Calculated', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/payroll-runs/{id}/finalize': {
      post: {
        tags: ['Payroll'],
        operationId: 'finalizePayrollRun',
        summary: 'Finalize payroll run',
        security: bearerAuth,
        responses: { 200: { description: 'Finalized', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/payroll-runs/{id}/record-payment': {
      post: {
        tags: ['Payroll'],
        operationId: 'recordPayrollPayment',
        summary: 'Record payroll payment',
        security: bearerAuth,
        requestBody: { required: true, content: json(recordPaymentSchema.body) },
        responses: { 200: { description: 'Paid', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/payslips': {
      get: {
        tags: ['Payroll'],
        operationId: 'listPayslips',
        summary: 'List finalized/paid payslips',
        security: bearerAuth,
        responses: { 200: { description: 'Payslips', content: json(genericListSuccessSchema) } },
      },
    },
    '/api/v1/payslips/{id}/download': {
      get: {
        tags: ['Payroll'],
        operationId: 'downloadPayslipPdf',
        summary: 'Download payslip PDF',
        security: bearerAuth,
        responses: { 200: { description: 'PDF file' } },
      },
    },
    '/api/v1/dashboard': {
      get: {
        tags: ['Reporting'],
        operationId: 'getDashboard',
        summary: 'Get scoped dashboard metrics',
        security: bearerAuth,
        responses: { 200: { description: 'Dashboard', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/reports/{kind}': {
      get: {
        tags: ['Reporting'],
        operationId: 'getReport',
        summary: 'Generate scoped report',
        security: bearerAuth,
        responses: { 200: { description: 'Report', content: json(genericSuccessSchema) } },
      },
    },
    '/api/v1/reports/{kind}/export': {
      get: {
        tags: ['Reporting'],
        operationId: 'exportReportCsv',
        summary: 'Export scoped report as CSV',
        security: bearerAuth,
        responses: { 200: { description: 'CSV file' } },
      },
    },
    '/api/v1/notifications': {
      get: {
        tags: ['Notifications'],
        operationId: 'listNotifications',
        summary: 'List own notifications',
        security: bearerAuth,
        responses: { 200: { description: 'Notifications', content: json(genericListSuccessSchema) } },
      },
    },
    '/api/v1/notification-preferences': {
      get: {
        tags: ['Notifications'],
        operationId: 'getNotificationPreferences',
        summary: 'Get own notification preferences',
        security: bearerAuth,
        responses: { 200: { description: 'Preferences', content: json(genericSuccessSchema) } },
      },
      patch: {
        tags: ['Notifications'],
        operationId: 'updateNotificationPreferences',
        summary: 'Update own notification preferences',
        security: bearerAuth,
        requestBody: { required: true, content: json(updateNotificationPreferencesSchema.body) },
        responses: { 200: { description: 'Updated', content: json(genericSuccessSchema) } },
      },
    },
  },
});
