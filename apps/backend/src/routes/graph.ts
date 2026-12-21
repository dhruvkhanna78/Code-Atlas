import { Router, type NextFunction, type Request, type Response } from 'express';
import type { GraphEdgeType } from '@code-atlas/shared';
import { AppError } from '../errors.js';
import { RepoStore } from '../store/repoStore.js';
import { filterGraphData } from '../graph/buildGraph.js';

const VALID_EDGE_TYPES = new Set<GraphEdgeType>(['imports', 'contains', 'calls']);

export function createGraphRouter(store: RepoStore): Router {
  const router = Router();

  router.get(
    '/repos/:repoId/graph',
    (req: Request, res: Response, next: NextFunction) => {
      const record = store.get(req.params.repoId);
      if (!record || !record.graphData) {
        next(
          new AppError(
            'REPO_NOT_FOUND',
            404,
            `Graph for repository "${req.params.repoId}" was not found or has expired.`,
          ),
        );
        return;
      }

      const rawType = req.query.type;
      const nodeType =
        rawType === 'file' || rawType === 'symbol' ? rawType : undefined;

      let edgeTypes: GraphEdgeType[] | undefined;
      if (typeof req.query.edgeTypes === 'string' && req.query.edgeTypes.trim()) {
        edgeTypes = req.query.edgeTypes
          .split(',')
          .map((t) => t.trim() as GraphEdgeType)
          .filter((t) => VALID_EDGE_TYPES.has(t));
      }

      const graph = filterGraphData(record.graphData, { nodeType, edgeTypes });
      res.json({ graph });
    },
  );

  router.get(
    '/repos/:repoId/files',
    (req: Request, res: Response, next: NextFunction) => {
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

      res.json({
        files: record.files.map((f) => ({
          path: f.path,
          extension: f.extension,
          sizeBytes: f.sizeBytes,
          lineCount: f.lineCount,
        })),
      });
    },
  );

  router.get(
    '/repos/:repoId/symbols',
    (req: Request, res: Response, next: NextFunction) => {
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

      const query =
        typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
      const allSymbols = record.parsedFiles.flatMap((p) => p.symbols);
      const symbols = query
        ? allSymbols.filter(
            (s) =>
              s.name.toLowerCase().includes(query) ||
              s.filePath.toLowerCase().includes(query),
          )
        : allSymbols;

      res.json({ symbols });
    },
  );

  return router;
}
