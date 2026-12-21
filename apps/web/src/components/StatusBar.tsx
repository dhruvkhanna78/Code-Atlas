import type { HealthResponse, RepoSummary } from '@code-atlas/shared';

interface StatusBarProps {
  health: HealthResponse | null;
  repo: RepoSummary | null;
  error: string | null;
}

export function StatusBar({ health, repo, error }: StatusBarProps) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
        <span>
          Backend:{' '}
          <strong className={health ? 'text-emerald-400' : 'text-rose-400'}>
            {health ? 'online' : 'unreachable'}
          </strong>
        </span>
        <span>
          Gemini AI:{' '}
          <strong className={health?.aiConfigured ? 'text-emerald-400' : 'text-amber-400'}>
            {health?.aiConfigured ? 'configured' : 'not configured (graph & impact active)'}
          </strong>
        </span>
        {repo && (
          <>
            <span>
              Repo: <strong className="text-slate-200">{repo.owner}/{repo.name}</strong>
            </span>
            <span>Files: {repo.fileCount}</span>
            {repo.graphSummary && (
              <>
                <span>Symbols: {repo.graphSummary.symbolCount}</span>
                <span>Imports: {repo.graphSummary.importEdgeCount}</span>
                <span>Calls: {repo.graphSummary.callEdgeCount}</span>
              </>
            )}
            {repo.parseErrorCount > 0 && (
              <span className="text-amber-400">
                Parse errors: {repo.parseErrorCount}
              </span>
            )}
          </>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-800 bg-rose-950/60 px-3 py-2 text-xs text-rose-200"
        >
          {error}
        </div>
      )}
    </div>
  );
}
