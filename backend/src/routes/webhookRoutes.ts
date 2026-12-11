import { Router, Request, Response, NextFunction } from 'express';
import { processIncomingWebhook } from '../services/incidentService';
import { parseSimulationMode } from '../services/integrations';
import { SimulationOptions } from '../types/triage';
import { incomingWebhookSchema } from '../validators/webhook';

export const webhookRouter = Router();

webhookRouter.post(
  '/incoming-message',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = incomingWebhookSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Invalid webhook payload',
          details: parsed.error.issues.map((issue) => ({
            field: issue.path.join('.'),
            message: issue.message,
          })),
        });
        return;
      }

      const headerSimulation: SimulationOptions = {};
      const notionHeader = parseSimulationMode(req.header('x-simulate-notion-failure'));
      const waHeader = parseSimulationMode(req.header('x-simulate-whatsapp-failure'));
      const globalHeader = parseSimulationMode(req.header('x-simulate-failure'));

      if (notionHeader !== 'none') headerSimulation.notionFailure = notionHeader;
      else if (globalHeader !== 'none') headerSimulation.notionFailure = globalHeader;

      if (waHeader !== 'none') headerSimulation.whatsappFailure = waHeader;
      else if (globalHeader !== 'none') headerSimulation.whatsappFailure = globalHeader;

      const { duplicate, incident } = await processIncomingWebhook(parsed.data, headerSimulation);

      res.status(duplicate ? 200 : 201).json({
        message: duplicate
          ? 'Duplicate message_id ignored (idempotent response)'
          : 'Message received and processed successfully',
        duplicate,
        data: incident,
      });
    } catch (error) {
      next(error);
    }
  }
);
