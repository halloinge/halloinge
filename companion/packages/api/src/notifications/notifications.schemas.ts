import { z } from 'zod';

/**
 * Notification response schema
 */
export const notificationResponseSchema = z.object({
  id: z.string().uuid().describe('Unique notification identifier'),
  userId: z.string().uuid().describe('ID of the user who owns this notification'),
  title: z.string().describe('Notification title'),
  message: z.string().describe('Notification body/message'),
  type: z.enum(['info', 'warning', 'error', 'success']).describe('Notification type'),
  read: z.boolean().describe('Has the notification been read?'),
  createdAt: z.string().datetime().describe('ISO timestamp when created'),
  updatedAt: z.string().datetime().optional().describe('ISO timestamp when last updated'),
});

export type NotificationResponse = z.infer<typeof notificationResponseSchema>;
