import { Router, type Request, type Response } from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { openApiDocument } from './openapi';

/**
 * Swagger UI and the raw OpenAPI document, mounted at /api/docs when SWAGGER_ENABLED=true (see
 * `app.factory.ts`). Served by swagger-ui-express directly on the Express instance.
 */
export const createDocsRouter = (): Router => {
  const router = Router();

  // Helmet's default CSP includes `upgrade-insecure-requests`, which makes browsers load the
  // Swagger UI assets over HTTPS. When the docs are served over plain HTTP on anything other than
  // localhost (e.g. http://192.168.x.x:5000 or an HTTP staging server) those requests fail and the
  // page renders blank. Drop only that directive for the docs; the rest of the policy still applies.
  router.use(helmet.contentSecurityPolicy({ directives: { upgradeInsecureRequests: null } }));

  // Raw OpenAPI spec (for Postman import, client code generation, etc.)
  router.get('/openapi.json', (_req: Request, res: Response) => {
    res.json(openApiDocument);
  });

  // Swagger UI
  router.use(swaggerUi.serve);
  router.get(
    '/',
    swaggerUi.setup(openApiDocument, {
      customSiteTitle: 'PeopleHub API Docs',
      swaggerOptions: {
        // Disable the external validator badge (it loads an image from validator.swagger.io,
        // which the Helmet Content-Security-Policy blocks).
        validatorUrl: null,
        // Keep the token entered via "Authorize" across page reloads.
        persistAuthorization: true,
      },
    }),
  );

  return router;
};
