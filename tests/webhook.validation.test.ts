import request from 'supertest';
import { createApp } from '../backend/src/app';
import * as incidentService from '../backend/src/services/incidentService';

describe('Webhook Payload Validation (POST /api/webhooks/incoming-message)', () => {
  const validPayload = {
    message_id: 'MSG-2026-001',
    sender_phone: '+6281234567890',
    customer_name: 'Budi Santoso',
    message_text: 'Aplikasi selalu force close saat saya klik tombol bayar!',
    timestamp: '2026-11-30T10:00:00Z',
  };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('accepts a valid webhook payload and returns 201', async () => {
    const spy = jest.spyOn(incidentService, 'processIncomingWebhook').mockResolvedValue({
      duplicate: false,
      incident: {
        id: 'inc_001',
        messageId: validPayload.message_id,
        senderPhone: validPayload.sender_phone,
        customerName: validPayload.customer_name,
        messageText: validPayload.message_text,
        messageTimestamp: new Date(validPayload.timestamp),
        rawPayload: validPayload,
        category: 'Bug/Technical Issue',
        sentiment: 'Negative',
        urgency: 'Critical',
        summary: 'Investigasi crash pada tombol pembayaran.',
        aiProvider: 'mock',
        isCategoryOverridden: false,
        createdAt: new Date(),
        updatedAt: new Date(),
        syncs: [],
      },
    });

    const app = createApp();
    const res = await request(app).post('/api/webhooks/incoming-message').send(validPayload);

    expect(res.status).toBe(201);
    expect(res.body.duplicate).toBe(false);
    expect(res.body.data.messageId).toBe('MSG-2026-001');
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('returns 200 with duplicate=true when message_id was already processed', async () => {
    jest.spyOn(incidentService, 'processIncomingWebhook').mockResolvedValue({
      duplicate: true,
      incident: {
        id: 'inc_001',
        messageId: validPayload.message_id,
        senderPhone: validPayload.sender_phone,
        customerName: validPayload.customer_name,
        messageText: validPayload.message_text,
        messageTimestamp: new Date(validPayload.timestamp),
        rawPayload: validPayload,
        category: 'Bug/Technical Issue',
        sentiment: 'Negative',
        urgency: 'Critical',
        summary: 'Investigasi crash pada tombol pembayaran.',
        aiProvider: 'mock',
        isCategoryOverridden: false,
        createdAt: new Date(),
        updatedAt: new Date(),
        syncs: [],
      },
    });

    const app = createApp();
    const res = await request(app).post('/api/webhooks/incoming-message').send(validPayload);

    expect(res.status).toBe(200);
    expect(res.body.duplicate).toBe(true);
  });

  it('rejects payload with missing required fields (400)', async () => {
    const spy = jest.spyOn(incidentService, 'processIncomingWebhook');
    const app = createApp();

    const res = await request(app).post('/api/webhooks/incoming-message').send({
      message_id: 'MSG-2026-002',
      customer_name: 'Anonim',
    });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid webhook payload');
    expect(Array.isArray(res.body.details)).toBe(true);
    expect(res.body.details.length).toBeGreaterThanOrEqual(3);
    expect(spy).not.toHaveBeenCalled();
  });

  it('rejects payload with invalid phone number and invalid timestamp (400)', async () => {
    const app = createApp();

    const res = await request(app).post('/api/webhooks/incoming-message').send({
      ...validPayload,
      sender_phone: 'abc-not-a-phone',
      timestamp: 'not-a-valid-date',
    });

    expect(res.status).toBe(400);
    const fields = res.body.details.map((d: { field: string }) => d.field);
    expect(fields).toContain('sender_phone');
    expect(fields).toContain('timestamp');
  });

  it('rejects malformed JSON request body with 400', async () => {
    const app = createApp();

    const res = await request(app)
      .post('/api/webhooks/incoming-message')
      .set('Content-Type', 'application/json')
      .send('{"message_id": "broken-json"');

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Malformed JSON request body');
  });
});
