# PeopleHub Backend

A clean, scalable, and production-ready backend built with **TypeScript**, **NestJS** (on Express), and **TypeORM** (PostgreSQL), organized as **feature modules** with dependency injection.

---

## 🚀 Features

- **Modular NestJS architecture**: one module per feature (auth, SSO, users, organizations, locations, health, mail), each with its controller, service, repository, entities, DTOs and views. Dependencies are injected through constructors.
- **TypeORM + PostgreSQL**: Decorator-based entities, repositories, transactions, and versioned migrations generated from the entities.
- **Single Sign-On (SSO)**: OpenID Connect login (Authorization Code + PKCE) with Keycloak or any OIDC provider, via [`openid-client`](https://github.com/panva/openid-client). See [Single Sign-On](#-single-sign-on-sso-with-keycloak).
- **Guards and decorators**: `JwtAuthGuard`, `TenantGuard` and `RolesGuard` with `@Roles()`, `@CurrentUser()` and `@TenantId()`.
- **Testable app factory**: `createApp()` builds the configured application without connecting to the database or listening, for fast, isolated integration tests.
- **Strict TypeScript**: Configured with strict compiler settings (`strict: true`, `noImplicitAny`, `noUncheckedIndexedAccess`).
- **Runtime Validation**: Type-safe request payload and environment variable validation powered by [Zod](https://zod.dev/), applied with `@ValidateRequest(schema)`.
- **Centralized configuration**: Zod-validated environment variables exposed through `@nestjs/config`.
- **API Documentation**: Interactive [Swagger UI](https://swagger.io/tools/swagger-ui/) at `/api/docs`, with an OpenAPI 3.1 spec generated from the same Zod schemas used for request validation.
- **Testing Suite**: Fast unit and integration tests powered by [Vitest](https://vitest.dev/) and [Supertest](https://github.com/ladjs/supertest). Integration tests run against a real, in-process PostgreSQL ([PGlite](https://pglite.dev/)) with the migrations applied. No Docker needed.
- **Centralized Error Handling**: Custom `AppError` hierarchy, a global exception filter with structured HTTP responses, and safe error masking in production.
- **Security & Best Practices**: Includes [Helmet](https://helmetjs.github.io/) security headers, CORS, payload limits, and graceful shutdown handlers (`SIGTERM`/`SIGINT`).
- **Code Quality**: Pre-configured [ESLint](https://eslint.org/) (Flat Config) and [Prettier](https://prettier.io/).

---

## 📁 Project Structure

```text
├── src/
│   ├── main.ts                  # Entry point: connects the database, listens, graceful shutdown
│   ├── app.factory.ts           # createApp(): NestJS app + global middleware (Helmet, CORS, body limits, logging, docs)
│   ├── app.module.ts            # Root module: imports feature modules, mounts /api and /api/v1 routes
│   ├── app.controller.ts        # GET / (API info)
│   ├── config/                  # Zod-validated environment (env.ts) exposed via @nestjs/config (appConfig)
│   ├── common/                  # Shared, feature-independent building blocks
│   │   ├── decorators/          # @ValidateRequest(schema), @ListParams() (pagination + search)
│   │   ├── errors/              # AppError hierarchy (BadRequestError, NotFoundError, ...)
│   │   ├── filters/             # AllExceptionsFilter: the standard error response
│   │   ├── interceptors/        # ZodValidationInterceptor (request validation)
│   │   ├── interfaces/          # Response envelope types
│   │   ├── logger/              # Application logger + adapter for NestJS's own logs
│   │   ├── pagination/          # page_no / page_size / search parameters and the pagination summary
│   │   ├── middleware/          # HTTP request logger
│   │   ├── types/               # Express request augmentation (req.user, req.tenantId)
│   │   └── utils/               # Response envelope builder, durations, password hashing
│   ├── modules/
│   │   ├── auth/                # Register, login + email OTP, refresh tokens, /auth/me
│   │   │   ├── decorators/      # @CurrentUser(), @TenantId(), @Roles()
│   │   │   ├── guards/          # JwtAuthGuard, TenantGuard, RolesGuard
│   │   │   ├── dto/             # Zod request schemas and DTO types
│   │   │   ├── entities/        # RefreshToken entity
│   │   │   ├── auth.controller.ts, auth.service.ts, token.service.ts, otp.service.ts
│   │   │   ├── refresh-token.repository.ts
│   │   │   └── auth.view.ts     # Login / token responses
│   │   ├── sso/                 # OIDC single sign-on (/auth/sso/*, when SSO_ENABLED=true)
│   │   ├── users/               # User management (+ GET /users/me)
│   │   ├── organizations/       # Organizations (tenants)
│   │   ├── locations/           # Tenant-scoped locations
│   │   ├── health/              # GET /api/health
│   │   └── mail/                # SMTP mail (OTP emails)
│   ├── database/                # TypeORM setup
│   │   ├── data-source.ts       # DataSource config (used by the app, the TypeORM CLI and tests)
│   │   ├── database.module.ts   # Makes the DataSource injectable; closes it on shutdown
│   │   ├── entities.ts          # Every entity registered with the data source
│   │   ├── index.ts             # connectDatabase / closeDatabase / error helpers
│   │   ├── find-page.ts         # findPage(): one page of records + total, with text search
│   │   ├── migrate.ts           # Applies pending migrations (npm run db:migrate)
│   │   └── migrations/          # Versioned schema migrations + index.ts registry
│   ├── docs/                    # OpenAPI document, response schemas, Swagger UI router
│   └── scripts/                 # One-off CLI scripts (create admin)
├── tests/
│   ├── helpers/             # Test app, test database (PGlite), factories, auth helpers
│   ├── integration/         # API + database tests (Supertest, real PostgreSQL)
│   └── unit/                # Services, views, guards, utilities
├── keycloak/                # Local Keycloak realm (client + test user) for SSO
├── .env.example             # Example environment variables
├── Dockerfile               # Multi-stage build (development / production)
├── docker-compose-local.yml # Local stack: API + PostgreSQL + Redis
├── eslint.config.mjs
├── nest-cli.json            # NestJS CLI (build / watch) settings
├── tsconfig.json            # Base TypeScript config (decorators + decorator metadata)
├── tsconfig.build.json      # Production build config
└── vitest.config.mts        # Vitest (compiles with SWC so decorator metadata is emitted)
```

Each feature module follows the same layout: `<feature>.module.ts`, a controller, a service
(business rules), a repository (TypeORM access), `entities/`, `dto/` (Zod schemas + DTO types),
optionally `<feature>.types.ts` (shared types) and `<feature>.view.ts` (response shapes).

### How a request flows

```text
HTTP request
  -> global middleware   Helmet, CORS, body parsing (10kb limit), request logging
  -> guards              JwtAuthGuard -> TenantGuard -> RolesGuard (per route)
  -> @ValidateRequest    Zod validation of body / query / params (400 on failure)
  -> controller          read params/body, call the service
  -> service             apply business rules, call repositories
  -> repository          query PostgreSQL through TypeORM, return entities
  <- view                controller renders the entity into the response shape
HTTP response            { success, message, data, timestamp }
errors                   AllExceptionsFilter -> { success: false, message, errors?, timestamp }
```

Services return **entities**, not JSON. Only views decide what leaves the API, picking fields
explicitly, so a column added to an entity (like `passwordHash`) is never exposed by accident.

---

## 🛠️ Prerequisites

- **Node.js**: `v20.19+` or `v22.13+` (required by TypeORM 1.x; tested on Node v22.x)
- **npm**: `v9.x` or later
- **PostgreSQL**: `v13+` (or run it with Docker via `docker-compose-local.yml`). Tests don't need it.

---

## 🚦 Getting Started

### 1. Clone & Install Dependencies

```bash
git clone <repository-url>
cd "PeopleHub Backend"
npm install
```

### 2. Configure Environment Variables

Copy the example `.env.example` file to `.env`:

```bash
cp .env.example .env
```

Available environment variables:

| Variable | Description | Default |
| :--- | :--- | :--- |
| `NODE_ENV` | Application environment (`development`, `production`, `test`) | `development` |
| `PORT` | Port number for the HTTP server | `5000` |
| `HOST` | Host address to bind the server | `0.0.0.0` |
| `CORS_ORIGIN`| Allowed CORS origins (comma-separated or `*`) | `*` |
| `LOG_LEVEL` | Logging level (`debug`, `info`, `warn`, `error`) | `info` |
| `SWAGGER_ENABLED` | Serve API docs at `/api/docs` (`true` / `false`) | `true`, except `false` when `NODE_ENV=production` |
| `DATABASE_URL` | PostgreSQL connection string (required outside tests) | none |
| `DB_LOGGING` | Log every SQL query TypeORM runs (`true` / `false`) | `false` |
| `SMTP_HOST` | SMTP server host (Mailpit in Docker or external) | `localhost` (`mailpit` in Docker) |
| `SMTP_PORT` | SMTP server port | `1025` |
| `MAILPIT_WEB_PORT` | Web UI for viewing emails in browser | `8025` (`http://localhost:8025`) |
| `MFA_ENABLED` | Enable 2FA Email OTP on login (`true` / `false`) | `true` |
| `OTP_EXPIRES_IN` | 6-digit OTP validity duration (e.g. `5m`, `300s`) | `5m` |
| `OTP_MAX_ATTEMPTS` | Max allowed OTP verification attempts before session invalidation | `5` |

### 3. Start Infrastructure (PostgreSQL, Redis & Mailpit) and apply migrations

```bash
docker compose -f docker-compose-local.yml up -d db redis mailpit
npm run db:migrate
npm run dev
```

Or run the whole stack (API with hot reload + PostgreSQL + Redis + Mailpit); it applies migrations on start:

```bash
docker compose -f docker-compose-local.yml up -d
# View Mailpit web inbox at: http://localhost:8025
```

---

## 🗄️ Database & Migrations (TypeORM)

The schema is defined by the entities in `src/modules/*/entities/` and changed **only through migrations**
(`synchronize` is off, so TypeORM never alters tables on its own).

**To change the schema:**

1. Edit or add an entity in its module's `entities/` folder (register new ones in `src/database/entities.ts`).
2. With your local database migrated to the latest version, generate the migration:
   ```bash
   npm run db:migration:generate -- src/database/migrations/AddDepartments
   ```
3. Review the generated SQL, then register the class in `src/database/migrations/index.ts`.
4. Run `npm run format`, then `npm run db:migrate`.

`npm test` guards this workflow: it fails if an entity changed without a migration, or if a
migration file isn't registered.

**Entity conventions:**

- Give every `@Column` an explicit `type` (e.g. `{ type: 'varchar', length: 100 }`). The TypeORM
  CLI and the migration script run under tsx, which can't emit decorator metadata, so TypeORM
  can't infer types from TypeScript there.
- Map camelCase properties to snake_case columns with `name` (e.g. `{ name: 'created_at' }`).
- Type relation properties as `Relation<T>` to avoid circular-import problems between entities.

---

## 🔐 Single Sign-On (SSO with Keycloak)

SSO uses **OpenID Connect** (Authorization Code flow with PKCE). The API is a confidential client
of the identity provider; it works with Keycloak and any other OIDC provider (Microsoft Entra ID,
Google Workspace, Okta, Auth0).

### How it works

```text
Frontend            PeopleHub API                         Keycloak
   |  open /api/v1/auth/sso/login  |                          |
   |------------------------------>| set login cookie          |
   |<------ 302 to Keycloak -------|                          |
   |--------------------------- user signs in --------------->|
   |<------------- 302 /api/v1/auth/sso/callback?code&state ---|
   |------------------------------>| verify state + PKCE,     |
   |                               | exchange code, verify ID |
   |                               | token, read profile ---->|
   |                               | find/link/create user    |
   |<- 302 SSO_FRONTEND_CALLBACK_URL?code=<one-time code> ----|
   |  POST /api/v1/auth/sso/exchange { code }                 |
   |------------------------------>|                          |
   |<---- { user, tokens } (same as password login) ---------|
```

After the exchange the user has a normal PeopleHub session: `authenticate`, roles, tenancy,
`/auth/refresh` and `/auth/logout` work unchanged. Tokens never appear in a URL; the browser only
sees a one-time code that expires after 60 seconds.

**Which account signs in:**

1. The user already linked to this Keycloak account (`users.sso_subject`).
2. Otherwise, an existing user with the same email gets linked, but **only if Keycloak marks the
   email as verified**. Because PeopleHub doesn't verify the emails people register with, linking
   makes the account **SSO-only**: its password is removed and all its existing sessions end. So
   someone who registered (or switched to) that email before the real owner keeps no access.
3. Otherwise a new account with role `user` is created (`SSO_AUTO_REGISTER=false` turns this off,
   so only invited users can sign in).

Email OTP (`MFA_ENABLED`) applies to password logins only. For SSO users, enforce MFA in Keycloak
(Authentication → Required actions → *Configure OTP*, or WebAuthn).

The whole sign-in is tied to the browser that started it by an HttpOnly cookie: the callback and
the code exchange both check it, so a code can't be used from another browser (this blocks
attackers from signing a victim into the attacker's account with a planted link).

### Run it locally

1. Map the `keycloak` hostname once, so your browser and the API container use the same issuer URL:
   ```bash
   echo "127.0.0.1 keycloak" | sudo tee -a /etc/hosts
   ```
2. Start Keycloak (imports `keycloak/peoplehub-realm.json`: client `peoplehub-api`, user
   `jane` / `jane-password`):
   ```bash
   docker compose -f docker-compose-local.yml --profile sso up -d keycloak
   ```
3. Copy the `SSO_*` values from `.env.example` into `.env`, set `SSO_ENABLED=true`, and restart the API.
4. Open <http://localhost:5000/api/v1/auth/sso/login> in the browser. You'll land on
   `SSO_FRONTEND_CALLBACK_URL?code=...`.

### Frontend integration

```ts
// "Sign in with SSO" button: a full-page navigation, not fetch()
window.location.href = `${API_URL}/api/v1/auth/sso/login`;

// On the page at SSO_FRONTEND_CALLBACK_URL (e.g. /sso/callback):
const params = new URLSearchParams(window.location.search);
history.replaceState(null, '', window.location.pathname); // drop the code from the URL
if (params.has('error')) {
  showError(params.get('error'));
} else {
  const res = await fetch(`${API_URL}/api/v1/auth/sso/exchange`, {
    method: 'POST',
    credentials: 'include', // required: sends the sign-in cookie that proves it's the same browser
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: params.get('code') }),
  });
  const { data } = await res.json(); // { user, tokens }, same as POST /auth/login
}

// Logout: revoke the PeopleHub session, then end the Keycloak session too
await fetch(`${API_URL}/api/v1/auth/logout`, { method: 'POST', /* { refreshToken } */ });
window.location.href = `${API_URL}/api/v1/auth/sso/logout`;
```

### Production checklist

- Use `https` for the issuer, callback and frontend URLs (enforced when `NODE_ENV=production`) and
  a strong client secret.
- Serve the frontend and API on the same site (e.g. `app.example.com` and `api.example.com`) and
  list the frontend origin in `CORS_ORIGIN` (not `*`): the code exchange relies on the sign-in
  cookie, which browsers only send to same-site APIs.
- Register the exact `SSO_REDIRECT_URI` in Keycloak (no wildcards) and keep PKCE set to `S256`.
- Run Redis 6.2+ (for `GETDEL`): login attempts and one-time codes are stored there so any API
  instance can finish a login. Without Redis they fall back to process memory, which only works
  with one instance.
- Enable brute-force detection in the Keycloak realm (on in the dev realm) and rate-limit the
  `/auth` routes at your proxy or with a rate limiter such as `@nestjs/throttler`.
- With providers that don't send `email_verified` (e.g. Microsoft Entra ID), pre-link users or
  adjust the linking rule in `src/modules/sso/sso.service.ts`.

---

## 📜 Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Starts dev server with live auto-reload via `nest start --watch` |
| `npm run build` | Cleans `dist/` and compiles TypeScript with `nest build` (`tsconfig.build.json`) |
| `npm start` | Runs the compiled production code from `dist/main.js` |
| `npm test` | Runs all unit and integration tests with Vitest |
| `npm run test:watch`| Runs Vitest in interactive watch mode |
| `npm run test:unit` | Runs only unit tests (`tests/unit`) |
| `npm run test:integration` | Runs only integration tests (`tests/integration`) |
| `npm run test:coverage` | Generates test coverage report |
| `npm run lint` | Lints TypeScript files using ESLint |
| `npm run lint:fix` | Lints and auto-fixes issues where possible |
| `npm run format` | Formats code with Prettier |
| `npm run format:check`| Checks if code matches Prettier style rules |
| `npm run db:migrate` | Applies pending migrations (`node dist/database/migrate.js` in production) |
| `npm run db:migrate:revert` | Reverts the most recently applied migration |
| `npm run db:migrate:status` | Lists migrations and whether each one has been applied |
| `npm run db:migration:generate -- src/database/migrations/<Name>` | Generates a migration from the difference between the entities and the database |
| `npm run db:migration:create -- src/database/migrations/<Name>` | Creates an empty migration to write by hand |
| `npm run db:create-admin` | Creates (or promotes) an admin user from `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NAME` (`node dist/scripts/create-admin.js` in production) |
| `npm run typeorm -- <command>` | Runs any other [TypeORM CLI](https://typeorm.io/docs/advanced-topics/using-cli) command |

---

## 📡 API Endpoints

### API Documentation (Swagger)

| URL | Description |
| :--- | :--- |
| `/api/docs` | Interactive Swagger UI: browse endpoints and send requests with **Try it out** |
| `/api/docs/openapi.json` | Raw OpenAPI 3.1 spec (import into Postman, Insomnia, or client code generators) |

With the default settings, open <http://localhost:5000/api/docs>. The docs are disabled in production unless `SWAGGER_ENABLED=true`.

The spec is generated with [`zod-openapi`](https://github.com/samchungy/zod-openapi) from the Zod schemas in `src/modules/*/dto/*.dto.ts`, so request docs always match what the API validates. To document a new endpoint:

1. Add descriptions/examples to its Zod schemas with `.meta({ description, example })` (add `id` to make it a named schema in the docs).
2. Add the operation to `paths` in `src/docs/openapi.ts`, referencing those schemas for `requestParams`, `requestBody`, and `responses`.
3. For response bodies, add a schema in `src/docs/schemas.ts` with `satisfies z.ZodType<YourView>` so the build fails if the docs drift from what the module's view returns.

### Health Check

- **`GET /api/health`**
  - **Description**: Returns system health, uptime, memory usage, and environment.
  - **Response (`200 OK`)**:
    ```json
    {
      "success": true,
      "message": "Service is healthy",
      "data": {
        "status": "healthy",
        "uptime": 12,
        "environment": "development",
        "timestamp": "2026-11-20T14:00:00.000Z",
        "memory": {
          "rss": "65 MB",
          "heapTotal": "14 MB",
          "heapUsed": "11 MB"
        }
      },
      "timestamp": "2026-11-20T14:00:00.000Z"
    }
    ```

### User Management (`/api/v1/users`)

| Method | Endpoint | Description | Status Code |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/users` | List users (paginated, searchable) | `200 OK` |
| `POST` | `/api/v1/users/search` | Same list, parameters in headers | `200 OK` |
| `GET` | `/api/v1/users/:id` | Get user by UUID | `200 OK` / `404 Not Found` |
| `POST` | `/api/v1/users` | Create user with validated body | `201 Created` / `400 Bad Request` |
| `PATCH`| `/api/v1/users/:id` | Update user fields | `200 OK` / `400 Bad Request` |
| `DELETE`| `/api/v1/users/:id` | Remove user | `204 No Content` / `404 Not Found` |

#### Sample Create User Request:

```http
POST /api/v1/users
Authorization: Bearer <admin access token>
Content-Type: application/json

{
  "name": "Jane Doe",
  "email": "jane.doe@example.com",
  "password": "S3cure-Passw0rd",
  "role": "manager"
}
```

### Pagination & Search

Every list endpoint (`/users`, `/organizations`, `/locations`) takes the same parameters, handled
in one place (`@ListParams()` and `findPage()`):

| Parameter | Description |
| :--- | :--- |
| `page_no` | Page number, from 1 |
| `page_size` | Records per page, 1–100 (default 20 when `page_no` is given) |
| `search` | Case-insensitive text matched against the resource's searchable fields |

- `GET /api/v1/<resource>` reads them from the **query string**.
- `POST /api/v1/<resource>/search` reads them from **request headers** (no body needed).
- Without `page_no` and `page_size`, every matching record is returned, as before.
- Searchable fields: users — name, email; organizations — name, slug; locations — name, address,
  city, state, country, postal code.

```http
POST /api/v1/users/search
Authorization: Bearer <access token>
page_no: 2
page_size: 10
search: jane
```

Responses keep `data` as an array and add a `pagination` summary:

```json
{
  "success": true,
  "message": "Users retrieved successfully",
  "data": [ ... ],
  "pagination": { "pageNo": 2, "pageSize": 10, "totalItems": 42, "totalPages": 5 },
  "timestamp": "2026-11-20T14:00:00.000Z"
}
```

> Header names contain underscores. Nginx drops such headers unless `underscores_in_headers on;`
> is set; check any proxy in front of the API.

To make a new list endpoint paginated: give the repository method a `findPage()` call (its
`searchIn` columns and an order ending in a unique column), add `@ListParams() list: ListOptions`
to the controller method and answer with `ApiResponse.paginated(...)`.

---

## 🛡️ Standardized Error Response

All errors return a consistent JSON response:

```json
{
  "success": false,
  "message": "Validation failed",
  "errors": [
    {
      "field": "email",
      "message": "Must be a valid email address"
    }
  ],
  "timestamp": "2026-11-20T14:00:00.000Z"
}
```

---

## 🏛️ Architecture & Design Decisions

1. **Feature modules with separation of concerns**:
   - **Entities** (`modules/*/entities`): TypeORM entities describing tables, columns, and relations. No business logic.
   - **Views** (`modules/*/*.view.ts`): Pure functions that turn entities into response payloads (the API contract).
   - **Controllers**: HTTP-specific logic: read params/body, call a service, return a view inside the standard response envelope (`ApiResponse.success`).
   - **Services**: Business rules, independent of HTTP (throwing domain errors like `NotFoundError`, `ConflictError`).
   - **Repositories**: The only layer that talks to TypeORM. Everything is wired with NestJS dependency injection, so unit tests construct services with mocks.
   - **DTOs** (`modules/*/dto`): Zod schemas that validate input (via `@ValidateRequest`) and document it (OpenAPI).
   - **Guards** (`modules/auth/guards`): Authentication (`JwtAuthGuard`), tenant resolution (`TenantGuard`) and role checks (`RolesGuard` + `@Roles()`).
   - **Exception filter** (`common/filters`): Turns every error into the standard error response.

2. **App factory vs entry point (`src/app.factory.ts` vs `src/main.ts`)**:
   - `createApp()` builds the configured NestJS application without connecting to the database or binding to a port.
   - Integration tests build it once per file (`tests/helpers/app.ts`) and send requests to its Express instance with Supertest, without port collisions.
   - `src/main.ts` is the single entry point responsible for connecting to the database (failing fast), network listening, and graceful shutdown (closing the HTTP server and the TypeORM connection pool).

3. **Type-Safe Validation**:
   - Zod schemas validate both runtime environment variables on startup and incoming request payloads (`body`, `query`, `params`).
