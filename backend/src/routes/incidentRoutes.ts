import { Router, Request, Response, NextFunction } from 'express';
import {
  getIncidentById,
  listIncidents,
  overrideIncidentCategory,
  retryIncidentSync,
} from '../services/incidentService';
import { parseSimulationMode } from '../services/integrations';
import { SimulationOptions } from '../types/triage';
import {
  listIncidentsQuerySchema,
  overrideCategorySchema,
  retrySyncSchema,
} from '../validators/webhook';

export const incidentRouter = Router();

incidentRouter.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsedQuery = listIncidentsQuerySchema.safeParse({
      urgency: typeof req.query.urgency === 'string' && req.query.urgency ? req.query.urgency : undefined,
    });

    if (!parsedQuery.success) {
      res.status(400).json({
        error: 'Invalid query parameters',
        details: parsedQuery.error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
        })),
      });
      return;
    }

    const incidents = await listIncidents(parsedQuery.data.urgency);
    res.json({ data: incidents });
  } catch (error) {
    next(error);
  }
});

incidentRouter.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const incident = await getIncidentById(String(req.params.id));
    if (!incident) {
      res.status(404).json({ error: 'Incident not found' });
      return;
    }
    res.json({ data: incident });
  } catch (error) {
    next(error);
  }
});

incidentRouter.patch('/:id/category', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = overrideCategorySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid category',
        details: parsed.error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
        })),
      });
      return;
    }

    const updated = await overrideIncidentCategory(String(req.params.id), parsed.data.category);
    if (!updated) {
      res.status(404).json({ error: 'Incident not found' });
      return;
    }

    res.json({
      message: 'Category updated successfully',
      data: updated,
    });
  } catch (error) {
    next(error);
  }
});

incidentRouter.post('/:id/retry-sync', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = retrySyncSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid retry payload',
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

    const result = await retryIncidentSync(
      String(req.params.id),
      parsed.data.provider,
      headerSimulation
    );

    if (!result) {
      res.status(404).json({ error: 'Incident not found' });
      return;
    }

    res.json({
      message:
        result.retriedProviders.length > 0
          ? `Retried sync for: ${result.retriedProviders.join(', ')}`
          : 'No failed integrations to retry',
      retriedProviders: result.retriedProviders,
      data: result.incident,
    });
  } catch (error) {
    next(error);
  }
});
