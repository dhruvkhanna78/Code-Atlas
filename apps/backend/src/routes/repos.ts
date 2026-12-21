import {
  Router,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import type { IngestRepoRequest, IngestRepoResponse } from '@code-atlas/shared';
import { AppError } from '../errors.js';
import { IngestService } from '../ingestion/ingestService.js';
import { RepoStore, toRepoSummary } from '../store/repoStore.js';

export function createReposRouter(
  store: RepoStore,
  ingestService: IngestService,
): Router {
  const router = Router();

  router.post(
    '/repos',
    async (
      req: Request<Record<string, never>, IngestRepoResponse, Partial<IngestRepoRequest>>,
      res: Response<IngestRepoResponse>,
      next: NextFunction,
    ) => {
      try {
        const repo = await ingestService.ingestFromUrl(req.body?.url);
        res.status(201).json({ repo });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get('/repos', (_req: Request, res: Response) => {
    const repos = store.list().map(toRepoSummary);
    res.json({ repos });
  });

  router.get('/repos/:repoId', (req: Request, res: Response, next: NextFunction) => {
    const record = store.get(req.params.repoId);
    if (!record) {
      next(
        new AppError(
          'REPO_NOT_FOUND',
          404,
          `Repository "${req.params.repoId}" was not found or has expired.`,
        ),
      );
      return;
    }
    res.json({ repo: toRepoSummary(record) });
  });

  router.delete(
    '/repos/:repoId',
    (req: Request, res: Response, next: NextFunction) => {
      const deleted = store.delete(req.params.repoId);
      if (!deleted) {
        next(
          new AppError(
            'REPO_NOT_FOUND',
            404,
            `Repository "${req.params.repoId}" was not found or has expired.`,
          ),
        );
        return;
      }
      res.status(204).send();
    },
  );

  return router;
}
