import { z } from 'zod';
import {
  createDocument,
  type ZodOpenApiOperationObject,
  type ZodOpenApiResponseObject,
} from 'zod-openapi';
import { listParamsSchema } from '../common/pagination/pagination';
import {
  loginSchema,
  logoutSchema,
  refreshTokenSchema,
  registerSchema,
  resendOtpSchema,
  verifyOtpSchema,
} from '../modules/auth/dto/auth.dto';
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
} from '../modules/organizations/dto/organization.dto';
import {
  createUserSchema,
  updateUserSchema,
  userIdParamSchema,
} from '../modules/users/dto/user.dto';
import {
  errorResponseSchema,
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
  },
});
