import {
  createNotionTicket,
  IncidentDispatchPayload,
  sendWhatsAppAutoReply,
} from '../backend/src/services/integrations';
import { executeWithRetry, IntegrationError } from '../backend/src/utils/retry';

const sampleDispatchPayload: IncidentDispatchPayload = {
  incidentId: 'inc_test_1',
  messageId: 'MSG-2026-999',
  customerName: 'Budi Santoso',
  senderPhone: '+6281234567890',
  messageText: 'Aplikasi force close saat bayar!',
  category: 'Bug/Technical Issue',
  sentiment: 'Negative',
  urgency: 'Critical',
  summary: 'Investigasi crash pada alur pembayaran.',
};

const instantSleep = async () => Promise.resolve();

describe('External Integration Retry & Fallback Handling', () => {
  it('retries on HTTP 429 with exponential backoff and succeeds when external API recovers', async () => {
    const backoffDelays: number[] = [];
    let callCount = 0;

    const result = await executeWithRetry(
      async () => {
        callCount += 1;
        if (callCount < 3) {
          throw new IntegrationError('Rate limited', { statusCode: 429 });
        }
        return { externalId: 'NOTION-OK' };
      },
      {
        maxAttempts: 3,
        timeoutMs: 1000,
        baseDelayMs: 100,
        sleepFn: async (ms) => {
          backoffDelays.push(ms);
        },
      }
    );

    expect(result.success).toBe(true);
    expect(result.attempts).toBe(3);
    expect(result.data).toEqual({ externalId: 'NOTION-OK' });
    expect(backoffDelays).toEqual([100, 200]);
  });

  it('returns failed result after exhausting retries on persistent HTTP 500', async () => {
    const result = await executeWithRetry(
      async () => {
        throw new IntegrationError('Upstream 500', { statusCode: 500 });
      },
      {
        maxAttempts: 3,
        timeoutMs: 1000,
        baseDelayMs: 50,
        sleepFn: instantSleep,
      }
    );

    expect(result.success).toBe(false);
    expect(result.attempts).toBe(3);
    expect(result.error).toContain('Upstream 500');
  });

  it('does not retry non-retryable 400 client errors', async () => {
    const result = await executeWithRetry(
      async () => {
        throw new IntegrationError('Bad Request', { statusCode: 400 });
      },
      {
        maxAttempts: 3,
        timeoutMs: 1000,
        baseDelayMs: 50,
        sleepFn: instantSleep,
      }
    );

    expect(result.success).toBe(false);
    expect(result.attempts).toBe(1);
    expect(result.error).toContain('Bad Request');
  });

  it('handles simulated Notion HTTP 429 failure gracefully after 3 attempts', async () => {
    const result = await createNotionTicket(sampleDispatchPayload, '429', {
      maxAttempts: 3,
      timeoutMs: 200,
      baseDelayMs: 10,
      sleepFn: instantSleep,
    });

    expect(result.success).toBe(false);
    expect(result.attempts).toBe(3);
    expect(result.error).toContain('429');
  });

  it('handles simulated WhatsApp timeout failure gracefully after 3 attempts', async () => {
    const result = await sendWhatsAppAutoReply(sampleDispatchPayload, 'timeout', {
      maxAttempts: 3,
      timeoutMs: 30,
      baseDelayMs: 10,
      sleepFn: instantSleep,
    });

    expect(result.success).toBe(false);
    expect(result.attempts).toBe(3);
    expect(result.error).toContain('timed out');
  });

  it('succeeds on first attempt in normal mock mode for both Notion and WhatsApp', async () => {
    const [notionRes, waRes] = await Promise.all([
      createNotionTicket(sampleDispatchPayload, 'none', { sleepFn: instantSleep }),
      sendWhatsAppAutoReply(sampleDispatchPayload, 'none', { sleepFn: instantSleep }),
    ]);

    expect(notionRes.success).toBe(true);
    expect(notionRes.attempts).toBe(1);
    expect(notionRes.data?.externalId).toMatch(/^NOTION-/);

    expect(waRes.success).toBe(true);
    expect(waRes.attempts).toBe(1);
    expect(waRes.data?.externalId).toMatch(/^WA-/);
  });
});
