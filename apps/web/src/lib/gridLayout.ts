import { createElement } from 'react';
import { MarkerType, type Edge, type Node } from '@xyflow/react';
import type { GraphData, GraphEdgeType, GraphNode } from '@code-atlas/shared';

const FOLDER_COLORS: Record<string, string> = {
  routes: '#0c4a6e', api: '#0c4a6e', components: '#0c4a6e',
  services: '#1e3a8a', models: '#3730a3', repositories: '#3730a3',
  utils: '#581c87', middleware: '#7c2d12', config: '#134e4a',
  legacy: '#3f3f46', controllers: '#1e3a8a',
};

function folderOf(filePath: string): string {
  const parts = filePath.replace(/\\/g, '/').split('/').slice(0, -1);
  for (const p of parts) if (FOLDER_COLORS[p]) return p;
  return 'other';
}

function folderColor(filePath: string): string {
  return FOLDER_COLORS[folderOf(filePath)] ?? '#1e293b';
}

function getFileName(filePath: string): string {
  const n = filePath.replace(/\\/g, '/');
  const idx = n.lastIndexOf('/');
  return idx === -1 ? n : n.slice(idx + 1);
}

export interface HighlightSets {
  roots: Set<string>;
  direct: Set<string>;
  transitive: Set<string>;
}

const EDGE_COLORS: Record<GraphEdgeType, string> = {
  imports: '#38bdf8',
  calls: '#f59e0b',
  contains: '#64748b',
};

/** layer(file) = max(layer(importer)) + 1, capped iterations for cycles */
function computeFileLayers(graph: GraphData): Map<string, number> {
  const fileIds: string[] = [];
  const importers = new Map<string, string[]>();
  for (const n of graph.nodes) {
    if (n.type === 'file') { fileIds.push(n.id); importers.set(n.id, []); }
  }
  for (const e of graph.edges) {
    if (e.type === 'imports') importers.get(e.target)?.push(e.source);
  }
  const layer = new Map<string, number>();
  for (const f of fileIds) layer.set(f, 0);
  for (let iter = 0; iter < fileIds.length; iter++) {
    let changed = false;
    for (const f of fileIds) {
      const imps = importers.get(f) ?? [];
      if (imps.length === 0) continue;
      const m = Math.max(...imps.map(i => layer.get(i) ?? 0));
      if (m + 1 > (layer.get(f) ?? 0)) { layer.set(f, m + 1); changed = true; }
    }
    if (!changed) break;
  }
  return layer;
}

export function buildFlowElements(
  graph: GraphData,
  highlight?: HighlightSets,
): { nodes: Node[]; edges: Edge[] } {
  const fileNodes = graph.nodes.filter((n): n is GraphNode & { type: 'file' } => n.type === 'file');
  const symbolNodes = graph.nodes.filter(n => n.type === 'symbol');

  const fileLayers = computeFileLayers(graph);
  const maxLayer = Math.max(0, ...Array.from(fileLayers.values()));

  // Files per layer, sorted by path
  const filesByLayer = new Map<number, typeof fileNodes>();
  for (const f of fileNodes) {
    const l = fileLayers.get(f.id) ?? 0;
    if (!filesByLayer.has(l)) filesByLayer.set(l, []);
    filesByLayer.get(l)!.push(f);
  }
  for (const arr of filesByLayer.values()) arr.sort((a, b) => a.filePath.localeCompare(b.filePath));

  // Symbols per file path (NOT node id — keyed by filePath)
  const symbolsByFile = new Map<string, typeof symbolNodes>();
  for (const s of symbolNodes) {
    if (!symbolsByFile.has(s.filePath)) symbolsByFile.set(s.filePath, []);
    symbolsByFile.get(s.filePath)!.push(s);
  }
  for (const arr of symbolsByFile.values()) arr.sort((a, b) => (a.startLine ?? 0) - (b.startLine ?? 0));

  const xGap = 260;
  const symbolYGap = 80;
  const fileYBase = 80;
  const layerGap = 120;

  const layerHeight = new Map<number, number>();
  for (const [l, files] of filesByLayer) {
    const maxSyms = Math.max(0, ...files.map(f => symbolsByFile.get(f.filePath)?.length ?? 0));
    layerHeight.set(l, 100 + maxSyms * symbolYGap + layerGap);
  }

  const layerY = new Map<number, number>();
  let acc = fileYBase;
  for (let l = 0; l <= maxLayer; l++) {
    layerY.set(l, acc);
    acc += layerHeight.get(l) ?? layerGap;
  }

  const positions = new Map<string, { x: number; y: number }>();
  for (let l = 0; l <= maxLayer; l++) {
    const files = filesByLayer.get(l) ?? [];
    files.forEach((file, idx) => {
      const x = idx * xGap;
      const y = layerY.get(l) ?? 0;
      positions.set(file.id, { x, y });
      const syms = symbolsByFile.get(file.filePath) ?? [];
      syms.forEach((sym, sIdx) => {
        positions.set(sym.id, { x, y: y + 60 + sIdx * symbolYGap });
      });
    });
  }

  const nodes: Node[] = graph.nodes.map((node) => {
    const pos = positions.get(node.id) ?? { x: 0, y: 0 };

    let bg = node.type === 'file' ? folderColor(node.filePath) : '#1e293b';
    let border = node.type === 'file' ? '#64748b' : '#475569';
    let text = node.type === 'file' ? '#f1f5f9' : '#e2e8f0';

    if (highlight) {
      if (highlight.roots.has(node.id)) { bg = '#450a0a'; border = '#ef4444'; text = '#fecaca'; }
      else if (highlight.direct.has(node.id)) { bg = '#451a03'; border = '#f59e0b'; text = '#fde68a'; }
      else if (highlight.transitive.has(node.id)) { bg = '#172554'; border = '#3b82f6'; text = '#bfdbfe'; }
    }

    const displayLabel = node.type === 'file'
      ? getFileName(node.filePath)
      : `${node.label}${node.symbolKind ? ` (${node.symbolKind})` : ''}`;
    const title = node.type === 'file'
      ? node.filePath
      : (node.startLine ? `${node.filePath}:${node.startLine}` : node.filePath);

    return {
      id: node.id,
      position: pos,
      ariaLabel: title,
      data: {
        label: createElement('span', {
          title,
          style: { display: 'block', width: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
        }, displayLabel),
      },
      style: {
        background: bg, border: `1.5px solid ${border}`, color: text,
        borderRadius: node.type === 'file' ? 8 : 16,
        padding: '8px 12px', fontSize: 12, width: 220,
      },
    };
  });

  const edges: Edge[] = graph.edges.map(edge => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    animated: edge.type === 'calls',
    markerEnd: {
      type: MarkerType.ArrowClosed,
      color: EDGE_COLORS[edge.type] ?? '#64748b',
      width: 12, height: 12,
    },
    style: {
      stroke: EDGE_COLORS[edge.type] ?? '#64748b',
      strokeWidth: edge.type === 'contains' ? 1 : 1.75,
      opacity: edge.type === 'contains' ? 0.45 : 0.85,
    },
  }));

  return { nodes, edges };
}