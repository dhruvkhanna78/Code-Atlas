import {
  Router,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import type {
  ImpactRequest,
  ImpactResult,
  ImpactTargetType,
} from '@code-atlas/shared';
import { AppError } from '../errors.js';
import { RepoStore } from '../store/repoStore.js';
import type { TextGenerator } from '../qa/geminiClient.js';
import { analyzeImpact } from '../impact/analyzeImpact.js';

const VALID_TYPES = new Set<ImpactTargetType>(['file', 'symbol', 'diff']);

export function createImpactRouter(
  store: RepoStore,
  textGenerator?: TextGenerator,
): Router {
  const router = Router();

  router.post(
    '/repos/:repoId/impact',
    async (
      req: Request<{ repoId: string }, ImpactResult, Partial<ImpactRequest>>,
      res: Response<ImpactResult>,
      next: NextFunction,
    ) => {
      try {
        const record = store.get(req.params.repoId);
        if (!record) {
          throw new AppError(
            'REPO_NOT_FOUND',
            404,
            `Repository "${req.params.repoId}" was not found or has expired.`,
          );
        }

        const type = req.body?.type;
        if (!type || !VALID_TYPES.has(type)) {
          throw new AppError(
            'BAD_REQUEST',
            400,
            'Impact request "type" must be one of: "file", "symbol", "diff".',
          );
        }

        const result = await analyzeImpact(record, {
          type,
          target: req.body?.target ?? '',
          includeSummary: req.body?.includeSummary,
          textGenerator,
        });

        res.json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
