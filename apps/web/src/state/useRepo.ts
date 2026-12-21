import { useCallback, useEffect, useState } from 'react';
import type {
  GraphData,
  HealthResponse,
  RepoSummary,
  SymbolRecord,
} from '@code-atlas/shared';
import { api, ApiClientError } from '../api/client.ts';

export type GraphViewMode = 'file' | 'all';

export function useRepo() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [repo, setRepo] = useState<RepoSummary | null>(null);
  const [graph, setGraph] = useState<GraphData | null>(null);
  const [files, setFiles] = useState<Array<{ path: string; lineCount: number }>>([]);
  const [symbols, setSymbols] = useState<SymbolRecord[]>([]);
  const [viewMode, setViewMode] = useState<GraphViewMode>('file');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .health()
      .then(setHealth)
      .catch(() => setHealth(null));
  }, []);

  const loadGraphData = useCallback(
    async (repoId: string, mode: GraphViewMode) => {
      const result = await api.getGraph(
        repoId,
        mode === 'file' ? { type: 'file', edgeTypes: ['imports'] } : undefined,
      );
      setGraph(result.graph);
    },
    [],
  );

  const ingest = useCallback(
    async (url: string) => {
      setLoading(true);
      setError(null);
      try {
        const { repo: summary } = await api.ingestRepo(url);
        setRepo(summary);
        const [graphRes, filesRes, symbolsRes] = await Promise.all([
          api.getGraph(
            summary.id,
            viewMode === 'file' ? { type: 'file', edgeTypes: ['imports'] } : undefined,
          ),
          api.getFiles(summary.id),
          api.getSymbols(summary.id),
        ]);
        setGraph(graphRes.graph);
        setFiles(filesRes.files);
        setSymbols(symbolsRes.symbols);
      } catch (err) {
        if (err instanceof ApiClientError) {
          setError(`${err.code}: ${err.message}`);
        } else {
          setError(err instanceof Error ? err.message : 'Failed to ingest repository.');
        }
      } finally {
        setLoading(false);
      }
    },
    [viewMode],
  );

  const changeViewMode = useCallback(
    async (mode: GraphViewMode) => {
      setViewMode(mode);
      if (!repo) return;
      try {
        await loadGraphData(repo.id, mode);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to reload graph.');
      }
    },
    [loadGraphData, repo],
  );

  const clearRepo = useCallback(async () => {
    if (repo) {
      await api.deleteRepo(repo.id).catch(() => {});
    }
    setRepo(null);
    setGraph(null);
    setFiles([]);
    setSymbols([]);
    setError(null);
  }, [repo]);

  return {
    health,
    repo,
    graph,
    files,
    symbols,
    viewMode,
    loading,
    error,
    ingest,
    changeViewMode,
    clearRepo,
    setError,
  };
}
