import { z } from 'zod';

export const notificationIdParamSchema = {
  params: z.object({
    id: z.string().uuid('Invalid notification ID format'),
  }),
};

export const updateNotificationPreferencesSchema = {
  body: z
    .object({
      emailEnabled: z.boolean().optional(),
      inAppEnabled: z.boolean().optional(),
      leaveUpdates: z.boolean().optional(),
      payrollUpdates: z.boolean().optional(),
      weeklyDigest: z.boolean().optional(),
    })
    .refine((d) => Object.keys(d).length > 0, {
      message: 'At least one preference field must be provided',
    })
    .meta({ id: 'UpdateNotificationPreferencesRequest', minProperties: 1 }),
};

export type UpdateNotificationPreferencesDto = z.infer<
  typeof updateNotificationPreferencesSchema.body
>;
