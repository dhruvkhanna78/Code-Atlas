import type { ImpactNode, ImpactResult } from '@code-atlas/shared';

interface ImpactResultsProps {
  result: ImpactResult;
}

function NodeList({
  title,
  nodes,
  tone,
}: {
  title: string;
  nodes: ImpactNode[];
  tone: 'rose' | 'amber' | 'blue';
}) {
  const toneClass =
    tone === 'rose'
      ? 'border-rose-900/70 text-rose-300'
      : tone === 'amber'
        ? 'border-amber-900/70 text-amber-300'
        : 'border-blue-900/70 text-blue-300';

  return (
    <div className={`rounded-lg border bg-slate-950 p-2.5 ${toneClass}`}>
      <div className="text-xs font-medium">
        {title} ({nodes.length})
      </div>
      {nodes.length === 0 ? (
        <div className="mt-1 text-xs text-slate-500">None</div>
      ) : (
        <ul className="mt-1.5 max-h-36 space-y-1 overflow-auto text-xs">
          {nodes.map((n) => (
            <li
              key={n.id}
              className="flex items-center justify-between gap-2 text-slate-200"
            >
              <span className="truncate font-mono">{n.label}</span>
              <span className="shrink-0 text-[10px] text-slate-400">
                {n.type} · d{n.depth}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ImpactResults({ result }: ImpactResultsProps) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>
          Total affected:{' '}
          <strong className="text-slate-100">{result.totalAffected}</strong>
        </span>
        <span>Type: {result.targetType}</span>
      </div>

      {result.summaryAvailable && result.summary && (
        <div className="rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-xs leading-relaxed text-slate-200">
          <div className="mb-1 font-medium text-sky-400">AI Summary</div>
          <p className="whitespace-pre-wrap">{result.summary}</p>
        </div>
      )}

      {!result.summaryAvailable && result.summaryError && (
        <div className="rounded-lg border border-amber-900/70 bg-amber-950/40 p-2 text-[11px] text-amber-200">
          AI summary unavailable ({result.summaryError}). Structured results below are unaffected.
        </div>
      )}

      <NodeList title="Changed Roots" nodes={result.roots} tone="rose" />
      <NodeList title="Direct Impact" nodes={result.direct} tone="amber" />
      <NodeList title="Transitive Impact" nodes={result.transitive} tone="blue" />

      {result.unresolvedTargets.length > 0 && (
        <div className="text-[11px] text-amber-400">
          Unresolved: {result.unresolvedTargets.join(', ')}
        </div>
      )}
    </div>
  );
}
