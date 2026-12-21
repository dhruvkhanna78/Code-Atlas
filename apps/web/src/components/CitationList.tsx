import type { Citation } from '@code-atlas/shared';

interface CitationListProps {
  citations: Citation[];
  invalidCitationCount: number;
}

export function CitationList({
  citations,
  invalidCitationCount,
}: CitationListProps) {
  if (citations.length === 0 && invalidCitationCount === 0) {
    return null;
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span className="font-medium text-slate-300">
          Verified Citations ({citations.length})
        </span>
        {invalidCitationCount > 0 && (
          <span className="text-amber-400">
            {invalidCitationCount} out-of-bounds dropped
          </span>
        )}
      </div>

      {citations.map((c, idx) => (
        <div
          key={`${c.filePath}:${c.startLine}-${c.endLine}:${idx}`}
          className="rounded-lg border border-slate-800 bg-slate-950 p-2.5 text-xs"
        >
          <div className="flex items-center justify-between gap-2 font-mono text-sky-400">
            <span className="truncate">
              {c.filePath}:{c.startLine}-{c.endLine}
            </span>
            {c.symbolName && (
              <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                {c.symbolName}
              </span>
            )}
          </div>
          {c.snippet && (
            <pre className="mt-1.5 max-h-32 overflow-auto rounded bg-slate-900 p-2 font-mono text-[11px] text-slate-300">
              {c.snippet}
            </pre>
          )}
        </div>
      ))}
    </div>
  );
}
