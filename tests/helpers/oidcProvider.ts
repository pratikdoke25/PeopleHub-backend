import { createServer } from 'http';
import type { AddressInfo } from 'net';
import Provider from 'oidc-provider';
import type { OidcSettings } from '../../src/modules/sso/oidc.service';

/**
 * A real OpenID Connect provider for tests: `oidc-provider` (OpenID Certified, by the author of
 * `openid-client`) running in-process. Stands in for Keycloak, so the actual protocol checks
 * (state, nonce, PKCE, ID token signature, single-use codes) run in the tests.
 */

export const TEST_ACCOUNT = {
  id: 'provider-user-1',
  claims: { email: 'Jane.SSO@Example.com', email_verified: true, name: 'Jane SSO' },
};

const REDIRECT_URI = 'http://localhost:5000/api/v1/auth/sso/callback';
const POST_LOGOUT_REDIRECT_URI = 'http://localhost:5173/login';
const CLIENT = { clientId: 'peoplehub-api', clientSecret: 'oidc-test-client-secret' };

export interface TestProvider {
  issuerUrl: string;
  /** Settings for an OidcService that is registered with this provider. */
  settings: Required<OidcSettings>;
  close: () => Promise<void>;
}

/** Starts the provider on `port` (a random free port by default). */
export const startTestProvider = async (port = 0): Promise<TestProvider> => {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  const issuerUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const provider = new Provider(issuerUrl, {
    clients: [
      {
        client_id: CLIENT.clientId,
        client_secret: CLIENT.clientSecret,
        redirect_uris: [REDIRECT_URI],
        post_logout_redirect_uris: [POST_LOGOUT_REDIRECT_URI],
        response_types: ['code'],
        grant_types: ['authorization_code'],
        token_endpoint_auth_method: 'client_secret_post',
      },
    ],
    claims: { openid: ['sub'], email: ['email', 'email_verified'], profile: ['name'] },
    findAccount: async (_ctx, id) => ({
      accountId: id,
      claims: async () => ({ sub: id, ...TEST_ACCOUNT.claims }),
    }),
    features: { devInteractions: { enabled: true }, rpInitiatedLogout: { enabled: true } },
    pkce: { required: () => true },
  });
  server.on('request', provider.callback());

  return {
    issuerUrl,
    settings: {
      issuerUrl,
      ...CLIENT,
      redirectUri: REDIRECT_URI,
      postLogoutRedirectUri: POST_LOGOUT_REDIRECT_URI,
    },
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
};

/** A port with nothing listening on it (for "provider is down" scenarios). */
export const getFreePort = async (): Promise<number> => {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
};

/**
 * Acts like the user's browser at the provider: follows redirects, keeps cookies and submits the
 * login and consent pages (or cancels). Returns the query string the provider sends to the
 * redirect URI, i.e. what the API's /sso/callback receives.
 */
export const signInAtProvider = async (
  authorizationUrl: string,
  options: { cancel?: boolean } = {},
): Promise<string> => {
  const cookies = new Map<string, string>();
  const go = async (url: string, init: RequestInit = {}): Promise<Response> => {
    const cookie = [...cookies].map(([name, value]) => `${name}=${value}`).join('; ');
    const res = await fetch(url, {
      ...init,
      redirect: 'manual',
      headers: { ...init.headers, cookie },
    });
    for (const setCookie of res.headers.getSetCookie()) {
      const [pair = ''] = setCookie.split(';');
      const separator = pair.indexOf('=');
      cookies.set(pair.slice(0, separator), pair.slice(separator + 1));
    }
    return res;
  };

  let location = authorizationUrl;
  for (let step = 0; step < 15; step += 1) {
    if (location.startsWith(REDIRECT_URI)) {
      return new URL(location).search;
    }
    let res = await go(location);
    if (res.status === 200) {
      // The provider's login or consent page.
      const html = await res.text();
      const action = new URL(html.match(/action="([^"]+)"/)![1]!, location).href;
      const prompt = html.match(/name="prompt" value="(\w+)"/)?.[1];
      res = options.cancel
        ? await go(`${action}/abort`)
        : await go(action, {
            method: 'POST',
            headers: { 'content-type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams(
              prompt === 'login'
                ? { prompt, login: TEST_ACCOUNT.id, password: 'any' }
                : { prompt: prompt ?? 'consent' },
            ),
          });
    }
    location = new URL(res.headers.get('location')!, location).href;
  }
  throw new Error('Too many redirects at the test identity provider');
};
