import { useMemo } from 'react';
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type { GraphData, ImpactResult } from '@code-atlas/shared';
import type { GraphViewMode } from '../state/useRepo.ts';
import { buildFlowElements, type HighlightSets } from '../lib/gridLayout.ts';

interface GraphViewProps {
  graph: GraphData | null;
  viewMode: GraphViewMode;
  onViewModeChange: (mode: GraphViewMode) => void;
  impactResult: ImpactResult | null;
}

export function GraphView({
  graph,
  viewMode,
  onViewModeChange,
  impactResult,
}: GraphViewProps) {
  const highlight: HighlightSets | undefined = useMemo(() => {
    if (!impactResult) return undefined;
    return {
      roots: new Set(impactResult.roots.map((n) => n.id)),
      direct: new Set(impactResult.direct.map((n) => n.id)),
      transitive: new Set(impactResult.transitive.map((n) => n.id)),
    };
  }, [impactResult]);

  const { nodes, edges } = useMemo(() => {
    if (!graph) return { nodes: [], edges: [] };
    return buildFlowElements(graph, highlight);
  }, [graph, highlight]);

  return (
    <div className="flex flex-col h-full rounded-xl border border-slate-800 bg-slate-900 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-2.5">
        <div className="text-sm font-medium text-slate-200">
          Dependency Graph
          {graph && (
            <span className="ml-2 text-xs font-normal text-slate-400">
              {graph.nodes.length} nodes · {graph.edges.length} edges
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => onViewModeChange('file')}
            className={`rounded-md px-2.5 py-1 ${
              viewMode === 'file'
                ? 'bg-sky-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Files
          </button>
          <button
            type="button"
            onClick={() => onViewModeChange('all')}
            className={`rounded-md px-2.5 py-1 ${
              viewMode === 'all'
                ? 'bg-sky-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Files + Symbols
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-[420px]">
        {graph ? (
          <ReactFlow nodes={nodes} edges={edges} fitView colorMode="dark">
            <Background color="#1e293b" gap={20} />
            <Controls />
            <MiniMap
              nodeColor="#334155"
              maskColor="rgba(2, 6, 23, 0.7)"
              style={{ background: '#0f172a' }}
            />
          </ReactFlow>
        ) : (
          <div className="flex h-full items-center justify-center p-6 text-sm text-slate-500">
            Ingest a public GitHub repository to explore its dependency graph.
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-4 border-t border-slate-800 px-4 py-2 text-[11px] text-slate-400">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-sky-400" /> imports
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-amber-400" /> calls
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-slate-500" /> contains
        </span>
        {impactResult && (
          <>
            <span className="text-slate-600">|</span>
            <span className="text-rose-300">Red: root</span>
            <span className="text-amber-300">Amber: direct</span>
            <span className="text-blue-300">Blue: transitive</span>
          </>
        )}
      </div>
    </div>
  );
}
