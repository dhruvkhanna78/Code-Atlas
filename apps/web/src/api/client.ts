import type {
  ApiErrorResponse,
  AskRequest,
  AskResponse,
  GraphData,
  GraphEdgeType,
  HealthResponse,
  ImpactRequest,
  ImpactResult,
  IngestRepoResponse,
  RepoSummary,
  SymbolRecord,
} from '@code-atlas/shared';

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '';

export class ApiClientError extends Error {
  public readonly code: string;
  public readonly status: number;

  constructor(code: string, status: number, message: string) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...init?.headers,
    },
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const body = (await response.json().catch(() => null)) as
    | T
    | ApiErrorResponse
    | null;

  if (!response.ok) {
    const errBody = (body as ApiErrorResponse | null)?.error;
    throw new ApiClientError(
      errBody?.code ?? 'HTTP_ERROR',
      response.status,
      errBody?.message ?? `Request failed with status ${response.status}.`,
    );
  }

  return body as T;
}

export const api = {
  health(): Promise<HealthResponse> {
    return request<HealthResponse>('/api/health');
  },

  ingestRepo(url: string): Promise<IngestRepoResponse> {
    return request<IngestRepoResponse>('/api/repos', {
      method: 'POST',
      body: JSON.stringify({ url }),
    });
  },

  listRepos(): Promise<{ repos: RepoSummary[] }> {
    return request<{ repos: RepoSummary[] }>('/api/repos');
  },

  deleteRepo(repoId: string): Promise<void> {
    return request<void>(`/api/repos/${encodeURIComponent(repoId)}`, {
      method: 'DELETE',
    });
  },

  getGraph(
    repoId: string,
    options?: { type?: 'file' | 'symbol'; edgeTypes?: GraphEdgeType[] },
  ): Promise<{ graph: GraphData }> {
    const params = new URLSearchParams();
    if (options?.type) params.set('type', options.type);
    if (options?.edgeTypes?.length) {
      params.set('edgeTypes', options.edgeTypes.join(','));
    }
    const qs = params.toString();
    return request<{ graph: GraphData }>(
      `/api/repos/${encodeURIComponent(repoId)}/graph${qs ? `?${qs}` : ''}`,
    );
  },

  getFiles(
    repoId: string,
  ): Promise<{ files: Array<{ path: string; lineCount: number; extension: string }> }> {
    return request(
      `/api/repos/${encodeURIComponent(repoId)}/files`,
    );
  },

  getSymbols(
    repoId: string,
    query?: string,
  ): Promise<{ symbols: SymbolRecord[] }> {
    const qs = query ? `?q=${encodeURIComponent(query)}` : '';
    return request<{ symbols: SymbolRecord[] }>(
      `/api/repos/${encodeURIComponent(repoId)}/symbols${qs}`,
    );
  },

  ask(repoId: string, payload: AskRequest): Promise<AskResponse> {
    return request<AskResponse>(
      `/api/repos/${encodeURIComponent(repoId)}/ask`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  },

  analyzeImpact(repoId: string, payload: ImpactRequest): Promise<ImpactResult> {
    return request<ImpactResult>(
      `/api/repos/${encodeURIComponent(repoId)}/impact`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  },
};
