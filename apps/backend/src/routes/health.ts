import { Router, type Request, type Response } from 'express';
import type { HealthResponse } from '@code-atlas/shared';
import type { AppConfig } from '../config.js';

export function createHealthRouter(config: AppConfig): Router {
  const router = Router();

  router.get('/health', (_req: Request, res: Response<HealthResponse>) => {
    res.json({
      status: 'ok',
      service: 'code-atlas-backend',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      aiConfigured: Boolean(config.geminiApiKey),
    });
  });

  return router;
}
