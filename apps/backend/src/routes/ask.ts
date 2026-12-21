import {
  Router,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import type { AskRequest, AskResponse } from '@code-atlas/shared';
import { AppError } from '../errors.js';
import { RepoStore } from '../store/repoStore.js';
import { AskService } from '../qa/askService.js';

export function createAskRouter(
  store: RepoStore,
  askService: AskService,
): Router {
  const router = Router();

  router.post(
    '/repos/:repoId/ask',
    async (
      req: Request<{ repoId: string }, AskResponse, Partial<AskRequest>>,
      res: Response<AskResponse>,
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

        const result = await askService.ask(
          record,
          req.body?.question,
          req.body?.language,
          req.body?.history,
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}