import cors from 'cors';
import express, { NextFunction, Request, Response } from 'express';
import { env } from './config/env';
import { incidentRouter } from './routes/incidentRoutes';
import { metricsRouter } from './routes/metricsRoutes';
import { webhookRouter } from './routes/webhookRoutes';

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin: env.corsOrigin,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'incident-triage-backend' });
  });

  app.use('/api/webhooks', webhookRouter);
  app.use('/api/incidents', incidentRouter);
  app.use('/api/metrics', metricsRouter);

  // 404 handler for unknown routes
  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint not found' });
  });

  // Global error handler (including malformed JSON syntax errors)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
      res.status(400).json({ error: 'Malformed JSON request body' });
      return;
    }

    console.error('[backend] unhandled error:', err);
    res.status(500).json({
      error: 'Internal server error',
    });
  });

  return app;
}
