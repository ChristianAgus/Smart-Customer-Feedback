import crypto from 'crypto';
import { env } from '../config/env';
import { FailureSimulationMode, SimulationOptions } from '../types/triage';
import { executeWithRetry, IntegrationError, RetryOptions, RetryResult } from '../utils/retry';

export interface IncidentDispatchPayload {
  incidentId: string;
  messageId: string;
  customerName: string;
  senderPhone: string;
  messageText: string;
  category: string;
  sentiment: string;
  urgency: string;
  summary: string;
}

export interface IntegrationDispatchOutput {
  externalId: string;
  provider: 'notion' | 'whatsapp';
}

export function parseSimulationMode(value: unknown): FailureSimulationMode {
  if (typeof value !== 'string') return 'none';
  const normalized = value.trim().toLowerCase();
  if (normalized === '429' || normalized === '500' || normalized === 'timeout') {
    return normalized;
  }
  return 'none';
}

/**
 * Extracts optional failure simulation directives from message text for easy
 * live demos and automated tests (e.g., [SIMULATE_429], [SIMULATE_NOTION_500]).
 */
export function extractSimulationFromMessage(messageText: string): SimulationOptions {
  const upper = messageText.toUpperCase();
  const options: SimulationOptions = {};

  if (upper.includes('[SIMULATE_NOTION_429]')) options.notionFailure = '429';
  else if (upper.includes('[SIMULATE_NOTION_500]')) options.notionFailure = '500';
  else if (upper.includes('[SIMULATE_NOTION_TIMEOUT]')) options.notionFailure = 'timeout';

  if (upper.includes('[SIMULATE_WA_429]')) options.whatsappFailure = '429';
  else if (upper.includes('[SIMULATE_WA_500]')) options.whatsappFailure = '500';
  else if (upper.includes('[SIMULATE_WA_TIMEOUT]')) options.whatsappFailure = 'timeout';

  if (upper.includes('[SIMULATE_429]')) {
    options.notionFailure ??= '429';
    options.whatsappFailure ??= '429';
  } else if (upper.includes('[SIMULATE_500]')) {
    options.notionFailure ??= '500';
    options.whatsappFailure ??= '500';
  } else if (upper.includes('[SIMULATE_TIMEOUT]')) {
    options.notionFailure ??= 'timeout';
    options.whatsappFailure ??= 'timeout';
  }

  return options;
}

async function simulateFailureIfRequested(
  provider: 'notion' | 'whatsapp',
  mode: FailureSimulationMode,
  timeoutMs: number
): Promise<void> {
  if (mode === '429') {
    throw new IntegrationError(`${provider.toUpperCase()} API rate limited (HTTP 429)`, {
      statusCode: 429,
      retryable: true,
    });
  }
  if (mode === '500') {
    throw new IntegrationError(`${provider.toUpperCase()} API internal server error (HTTP 500)`, {
      statusCode: 500,
      retryable: true,
    });
  }
  if (mode === 'timeout') {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, timeoutMs + 250);
      timer.unref?.();
    });
  }
}

export async function createNotionTicket(
  payload: IncidentDispatchPayload,
  simulateFailure: FailureSimulationMode = 'none',
  retryOverrides?: Partial<RetryOptions>
): Promise<RetryResult<IntegrationDispatchOutput>> {
  const retryOptions: RetryOptions = {
    maxAttempts: retryOverrides?.maxAttempts ?? env.integrationMaxRetries,
    timeoutMs: retryOverrides?.timeoutMs ?? env.integrationTimeoutMs,
    baseDelayMs: retryOverrides?.baseDelayMs ?? env.integrationRetryBaseMs,
    sleepFn: retryOverrides?.sleepFn,
  };

  return executeWithRetry(async () => {
    await simulateFailureIfRequested('notion', simulateFailure, retryOptions.timeoutMs);

    if (env.notionMode === 'live' && env.notionApiKey && env.notionDatabaseId) {
      const response = await fetch('https://api.notion.com/v1/pages', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.notionApiKey}`,
          'Notion-Version': '2022-06-28',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          parent: { database_id: env.notionDatabaseId },
          properties: {
            Name: {
              title: [{ text: { content: `[${payload.urgency}] ${payload.category} - ${payload.customerName}` } }],
            },
          },
        }),
      });

      if (!response.ok) {
        throw new IntegrationError(`Notion API failed with HTTP ${response.status}`, {
          statusCode: response.status,
        });
      }

      const data = (await response.json()) as { id?: string };
      return {
        provider: 'notion',
        externalId: data.id ?? `notion_${crypto.randomUUID().slice(0, 8)}`,
      };
    }

    // Structured mock response
    return {
      provider: 'notion',
      externalId: `NOTION-${payload.messageId}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    };
  }, retryOptions);
}

export async function sendWhatsAppAutoReply(
  payload: IncidentDispatchPayload,
  simulateFailure: FailureSimulationMode = 'none',
  retryOverrides?: Partial<RetryOptions>
): Promise<RetryResult<IntegrationDispatchOutput>> {
  const retryOptions: RetryOptions = {
    maxAttempts: retryOverrides?.maxAttempts ?? env.integrationMaxRetries,
    timeoutMs: retryOverrides?.timeoutMs ?? env.integrationTimeoutMs,
    baseDelayMs: retryOverrides?.baseDelayMs ?? env.integrationRetryBaseMs,
    sleepFn: retryOverrides?.sleepFn,
  };

  const replyText = `Halo ${payload.customerName}, laporan Anda (${payload.messageId}) dengan prioritas ${payload.urgency} telah kami terima dan sedang ditangani tim kami.`;

  return executeWithRetry(async () => {
    await simulateFailureIfRequested('whatsapp', simulateFailure, retryOptions.timeoutMs);

    if (env.whatsappMode === 'live' && env.whatsappApiUrl && env.whatsappApiToken) {
      const response = await fetch(env.whatsappApiUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.whatsappApiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          to: payload.senderPhone,
          message: replyText,
        }),
      });

      if (!response.ok) {
        throw new IntegrationError(`WhatsApp API failed with HTTP ${response.status}`, {
          statusCode: response.status,
        });
      }

      const data = (await response.json()) as { id?: string };
      return {
        provider: 'whatsapp',
        externalId: data.id ?? `wa_${crypto.randomUUID().slice(0, 8)}`,
      };
    }

    // Structured mock response
    return {
      provider: 'whatsapp',
      externalId: `WA-${payload.senderPhone.replace(/\D/g, '').slice(-6)}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    };
  }, retryOptions);
}
