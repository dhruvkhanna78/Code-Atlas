import { useEffect, useMemo, useState } from 'react';
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  type Edge,
  type Node,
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

/** Above this size, only the most connected nodes are shown at first. */
const LARGE_GRAPH = 80;
const OVERVIEW_SIZE = 40;
const MAX_ROWS = 12;
const COL_WIDTH = 260;
const ROW_HEIGHT = 80;

const labelOf = (node: Node) =>
  typeof node.data.label === 'string' ? node.data.label : node.id;

/** Places each group side by side, wrapping tall groups into several columns. */
function layoutColumns(groups: Node[][]): Node[] {
  let x = 0;
  return groups.flatMap((group) => {
    if (group.length === 0) return [];
    const placed = group.map((node, i) => ({
      ...node,
      position: {
        x: x + Math.floor(i / MAX_ROWS) * COL_WIDTH,
        y: (i % MAX_ROWS) * ROW_HEIGHT,
      },
    }));
    x += Math.ceil(group.length / MAX_ROWS) * COL_WIDTH + 120;
    return placed;
  });
}

/** Walks outwards from one node in one direction, returning one id list per step. */
function walk(
  start: string,
  edges: Edge[],
  direction: 'in' | 'out',
  depth: number,
  seen: Set<string>,
): string[][] {
  const levels: string[][] = [];
  let frontier = new Set([start]);
  for (let step = 0; step < depth; step++) {
    const next = new Set<string>();
    for (const e of edges) {
      const from = direction === 'out' ? e.source : e.target;
      const to = direction === 'out' ? e.target : e.source;
      if (frontier.has(from) && !seen.has(to)) next.add(to);
    }
    next.forEach((id) => seen.add(id));
    levels.push([...next]);
    frontier = next;
  }
  return levels;
}

export function GraphView({
  graph,
  viewMode,
  onViewModeChange,
  impactResult,
}: GraphViewProps) {
  const [focusId, setFocusId] = useState<string | null>(null);
  const [depth, setDepth] = useState(1);
  const [showAll, setShowAll] = useState(false);
  const [query, setQuery] = useState('');

  // A new graph or a new impact analysis starts from a clean view.
  useEffect(() => {
    setFocusId(null);
    setShowAll(false);
    setQuery('');
  }, [graph, impactResult]);

  const highlight: HighlightSets | undefined = useMemo(() => {
    if (!impactResult) return undefined;
    return {
      roots: new Set(impactResult.roots.map((n) => n.id)),
      direct: new Set(impactResult.direct.map((n) => n.id)),
      transitive: new Set(impactResult.transitive.map((n) => n.id)),
    };
  }, [impactResult]);

  const full = useMemo(() => {
    if (!graph) return { nodes: [] as Node[], edges: [] as Edge[] };
    return buildFlowElements(graph, highlight);
  }, [graph, highlight]);

  const byId = useMemo(
    () => new Map<string, Node>(full.nodes.map((n) => [n.id, n])),
    [full],
  );
  const focused = focusId ? byId.get(focusId) : undefined;
  const isLarge = full.nodes.length > LARGE_GRAPH;

  const { nodes, edges, hint } = useMemo(() => {
    const pick = (ids: Iterable<string>) =>
      [...ids].flatMap((id) => byId.get(id) ?? []);

    let shown: Node[];
    let text = '';

    if (focused) {
      const seen = new Set([focused.id]);
      const usedBy = walk(focused.id, full.edges, 'in', depth, seen);
      const uses = walk(focused.id, full.edges, 'out', depth, seen);
      const center = {
        ...focused,
        style: { ...focused.style, outline: '3px solid #38bdf8' },
      };
      shown = layoutColumns([
        ...usedBy.reverse().map(pick),
        [center],
        ...uses.map(pick),
      ]);
      text = 'Left: what uses it. Right: what it uses.';
    } else if (showAll) {
      shown = full.nodes;
    } else if (highlight) {
      shown = layoutColumns([
        pick(highlight.roots),
        pick(highlight.direct),
        pick(highlight.transitive),
      ]);
      text = 'Showing only affected nodes.';
    } else if (isLarge) {
      const degree = new Map<string, number>();
      for (const e of full.edges) {
        degree.set(e.source, (degree.get(e.source) ?? 0) + 1);
        degree.set(e.target, (degree.get(e.target) ?? 0) + 1);
      }
      const top = [...full.nodes]
        .sort((a, b) => (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0))
        .slice(0, OVERVIEW_SIZE);
      const columns = Math.ceil(top.length / MAX_ROWS);
      shown = top.map((node, i) => ({
        ...node,
        position: {
          x: (i % columns) * COL_WIDTH,
          y: Math.floor(i / columns) * ROW_HEIGHT,
        },
      }));
      text = `Showing the ${top.length} most connected nodes. Search or click one to explore.`;
    } else {
      shown = full.nodes;
    }

    const ids = new Set(shown.map((n) => n.id));
    return {
      nodes: shown,
      edges: full.edges.filter((e) => ids.has(e.source) && ids.has(e.target)),
      hint: text,
    };
  }, [full, byId, focused, depth, showAll, highlight, isLarge]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return full.nodes
      .filter((n) => labelOf(n).toLowerCase().includes(q) || n.id.toLowerCase().includes(q))
      .slice(0, 8);
  }, [full, query]);

  const focusOn = (id: string) => {
    setFocusId(id);
    setQuery('');
  };

  const tab = (active: boolean) =>
    `rounded-md px-2.5 py-1 ${active ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-slate-200'
    }`;
  const group =
    'flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 p-0.5 text-xs';

  return (
    <div className="flex flex-col h-full rounded-xl border border-slate-800 bg-slate-900 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-2.5">
        <div className="text-sm font-medium text-slate-200">
          Dependency Graph
          {graph && (
            <span className="ml-2 text-xs font-normal text-slate-400">
              {nodes.length} of {full.nodes.length} nodes · {edges.length} links
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {graph && (
            <div className="relative">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && matches[0]) focusOn(matches[0].id);
                  if (e.key === 'Escape') setQuery('');
                }}
                placeholder="Search files or symbols…"
                aria-label="Search files or symbols"
                className="w-56 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-200 outline-none focus:border-sky-500"
              />
              {query.trim() && (
                <ul className="absolute right-0 z-20 mt-1 max-h-64 w-80 overflow-auto rounded-lg border border-slate-700 bg-slate-950 py-1 text-xs shadow-xl">
                  {matches.map((n) => (
                    <li key={n.id}>
                      <button
                        type="button"
                        onClick={() => focusOn(n.id)}
                        title={n.id}
                        className="block w-full truncate px-3 py-1.5 text-left text-slate-300 hover:bg-slate-800"
                      >
                        {labelOf(n)}
                      </button>
                    </li>
                  ))}
                  {matches.length === 0 && (
                    <li className="px-3 py-1.5 text-slate-500">No matches</li>
                  )}
                </ul>
              )}
            </div>
          )}

          <div className={group}>
            <button type="button" onClick={() => onViewModeChange('file')} className={tab(viewMode === 'file')}>
              Files
            </button>
            <button type="button" onClick={() => onViewModeChange('all')} className={tab(viewMode === 'all')}>
              Files + Symbols
            </button>
          </div>
        </div>
      </div>

      {graph && (focused || isLarge || impactResult) && (
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-800 px-4 py-2 text-xs text-slate-400">
          {focused ? (
            <>
              <button type="button" onClick={() => setFocusId(null)} className="text-sky-400 hover:text-sky-300">
                ← Back
              </button>
              <span className="max-w-xs truncate font-medium text-slate-200" title={focused.id}>
                {labelOf(focused)}
              </span>
              <div className={group}>
                {[1, 2, 3].map((d) => (
                  <button key={d} type="button" onClick={() => setDepth(d)} className={tab(depth === d)}>
                    {d} {d === 1 ? 'step' : 'steps'}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <button type="button" onClick={() => setShowAll((v) => !v)} className="text-sky-400 hover:text-sky-300">
              {showAll ? 'Simplify view' : 'Show everything'}
            </button>
          )}
          <span>{hint}</span>
        </div>
      )}

      <div className="flex-1 min-h-[420px]">
        {graph ? (
          <ReactFlow
            // Remounting re-runs fitView whenever the visible set changes.
            key={`${viewMode}-${focused?.id}-${depth}-${showAll}-${full.nodes.length}-${Boolean(impactResult)}`}
            nodes={nodes}
            edges={edges}
            onNodeClick={(_, node) => focusOn(node.id)}
            nodesConnectable={false}
            onlyRenderVisibleElements
            minZoom={0.1}
            fitView
            colorMode="dark"
          >
            <Background color="#1e293b" gap={20} />
            <Controls showInteractive={false} />
            <MiniMap
              pannable
              zoomable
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
