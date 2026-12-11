import { z } from 'zod';
import { CATEGORIES, INTEGRATION_PROVIDERS, URGENCIES } from '../types/triage';

export const incomingWebhookSchema = z.object({
  message_id: z
    .string({ required_error: 'message_id is required' })
    .trim()
    .min(1, 'message_id cannot be empty')
    .max(128, 'message_id is too long'),
  sender_phone: z
    .string({ required_error: 'sender_phone is required' })
    .trim()
    .regex(/^\+?[0-9\s-]{8,20}$/, 'sender_phone must be a valid phone number'),
  customer_name: z
    .string({ required_error: 'customer_name is required' })
    .trim()
    .min(1, 'customer_name cannot be empty')
    .max(120, 'customer_name is too long'),
  message_text: z
    .string({ required_error: 'message_text is required' })
    .trim()
    .min(1, 'message_text cannot be empty')
    .max(5000, 'message_text is too long'),
  timestamp: z
    .string({ required_error: 'timestamp is required' })
    .trim()
    .refine((value) => !Number.isNaN(Date.parse(value)), {
      message: 'timestamp must be a valid ISO-8601 date string',
    }),
});

export type IncomingWebhookPayload = z.infer<typeof incomingWebhookSchema>;

export const overrideCategorySchema = z.object({
  category: z.enum(CATEGORIES, {
    errorMap: () => ({
      message: `category must be one of: ${CATEGORIES.join(', ')}`,
    }),
  }),
});

export const retrySyncSchema = z.object({
  provider: z.enum(INTEGRATION_PROVIDERS).optional(),
});

export const listIncidentsQuerySchema = z.object({
  urgency: z.enum(URGENCIES).optional(),
});
