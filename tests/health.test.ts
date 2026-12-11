import request from 'supertest';
import { createApp } from '../backend/src/app';

describe('Health Check', () => {
  it('returns 200 OK on GET /health', async () => {
    const app = createApp();
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: 'ok',
      service: 'incident-triage-backend',
    });
  });
});
