import { z } from 'zod';

export const ssoExchangeSchema = {
  body: z
    .object({
      code: z.string().min(1, 'Code is required').max(200).meta({
        description:
          'One-time code from the SSO callback redirect (`?code=`); valid for 60 seconds',
      }),
    })
    .meta({ id: 'SsoExchangeRequest' }),
};

export type SsoExchangeDto = z.infer<typeof ssoExchangeSchema.body>;
