import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import cors from 'cors';
import type { ApiErrorResponse } from '@code-atlas/shared';
import type { AppConfig } from './config.js';
import { isAppError } from './errors.js';
import { RepoStore } from './store/repoStore.js';
import { IngestService } from './ingestion/ingestService.js';
import { AskService } from './qa/askService.js';
import type { TextGenerator } from './qa/geminiClient.js';
import { createHealthRouter } from './routes/health.js';
import { createReposRouter } from './routes/repos.js';
import { createGraphRouter } from './routes/graph.js';
import { createAskRouter } from './routes/ask.js';
import { createImpactRouter } from './routes/impact.js';

export interface AppDependencies {
  store?: RepoStore;
  ingestService?: IngestService;
  askService?: AskService;
  textGenerator?: TextGenerator;
}

export function createApp(
  config: AppConfig,
  deps: AppDependencies = {},
): express.Express {
  const app = express();
  const store = deps.store ?? new RepoStore(config.repoTtlMs);
  const ingestService =
    deps.ingestService ?? new IngestService({ store });
  const askService = deps.askService ?? new AskService({});

  app.use(
    cors({
      origin: config.corsOrigin,
    }),
  );
  app.use(express.json({ limit: '5mb' }));

  app.use('/api', createHealthRouter(config));
  app.use('/api', createReposRouter(store, ingestService));
  app.use('/api', createGraphRouter(store));
  app.use('/api', createAskRouter(store, askService));
  app.use('/api', createImpactRouter(store, deps.textGenerator));

  app.use((req: Request, res: Response<ApiErrorResponse>) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: `Route not found: ${req.method} ${req.path}`,
      },
    });
  });

  app.use(
    (
      err: unknown,
      _req: Request,
      res: Response<ApiErrorResponse>,
      _next: NextFunction,
    ) => {
      if (isAppError(err)) {
        res.status(err.statusCode).json({
          error: {
            code: err.code,
            message: err.message,
            ...(err.details !== undefined ? { details: err.details } : {}),
          },
        });
        return;
      }

      if (
        err instanceof SyntaxError &&
        'status' in err &&
        (err as { status?: number }).status === 400
      ) {
        res.status(400).json({
          error: {
            code: 'BAD_REQUEST',
            message: 'Invalid JSON request body.',
          },
        });
        return;
      }

      console.error('[code-atlas-backend] Unhandled error:', err);
      res.status(500).json({
        error: {
          code: 'INTERNAL_ERROR',
          message: 'An unexpected server error occurred.',
        },
      });
    },
  );

  return app;
}
