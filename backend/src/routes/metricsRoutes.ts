import { Router, Request, Response, NextFunction } from 'express';
import { getDashboardMetrics } from '../services/incidentService';

export const metricsRouter = Router();

metricsRouter.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const metrics = await getDashboardMetrics();
    res.json({ data: metrics });
  } catch (error) {
    next(error);
  }
});
