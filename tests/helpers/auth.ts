import request from 'supertest';
import type { AuthTokens } from '../../src/modules/auth/auth.types';
import { OtpService } from '../../src/modules/auth/otp.service';
import { OrganizationRepository } from '../../src/modules/organizations/organization.repository';
import { UserService } from '../../src/modules/users/user.service';
import type { UserRole } from '../../src/modules/users/user.types';
import type { UserView } from '../../src/modules/users/user.view';
import { app, nestApp } from './app';

const organizationRepository = nestApp.get(OrganizationRepository);
const otpService = nestApp.get(OtpService);
const userService = nestApp.get(UserService);

export const TEST_PASSWORD = 'S3cure-Passw0rd';

let counter = 0;

export const getOrCreateTestOrganization = async (): Promise<string> => {
  const existing = await organizationRepository.findBySlug('test-org');
  if (existing) return existing.id;
  const created = await organizationRepository.create({
    name: 'Test Organization',
    slug: 'test-org',
  });
  return created.id;
};

/** Creates a user directly (bypassing the API) and logs in through the API (completing 2FA OTP if required). */
export const createUserAndLogin = async (
  overrides: {
    name?: string;
    email?: string;
    role?: UserRole;
    organizationId?: string | null;
  } = {},
): Promise<{ user: UserView; tokens: AuthTokens; authHeader: string }> => {
  counter += 1;
  const email = overrides.email ?? `user${counter}@example.com`;

  let orgId = overrides.organizationId;
  if (orgId === undefined && overrides.role !== 'super_admin') {
    orgId = await getOrCreateTestOrganization();
  }

  const createdUser = await userService.createUser({
    name: overrides.name ?? `Test User ${counter}`,
    email,
    password: TEST_PASSWORD,
    role: overrides.role ?? 'user',
    organizationId: orgId ?? null,
  });

  const response = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: TEST_PASSWORD });

  if (response.status !== 200) {
    throw new Error(
      `Login failed in test helper: ${response.status} ${JSON.stringify(response.body)}`,
    );
  }

  // If 2FA is required, complete the OTP verification step
  if (response.body.data?.mfaRequired) {
    const { tempToken } = response.body.data as { tempToken: string };
    const otp = otpService.getLastOtpForUser(createdUser.id);
    if (!otp) {
      throw new Error(`OTP not found for test user ${createdUser.id}`);
    }

    const verifyResponse = await request(app)
      .post('/api/v1/auth/verify-otp')
      .send({ tempToken, otp });

    if (verifyResponse.status !== 200) {
      throw new Error(
        `OTP verification failed in test helper: ${verifyResponse.status} ${JSON.stringify(verifyResponse.body)}`,
      );
    }

    const { user, tokens } = verifyResponse.body.data as { user: UserView; tokens: AuthTokens };
    return { user, tokens, authHeader: `Bearer ${tokens.accessToken}` };
  }

  const { user, tokens } = response.body.data as { user: UserView; tokens: AuthTokens };
  return { user, tokens, authHeader: `Bearer ${tokens.accessToken}` };
};
