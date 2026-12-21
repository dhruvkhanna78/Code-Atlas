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

/**
 * Cycle-safe hierarchical layering via BFS from entry files (no incoming imports).
 * Depth is capped so huge chains / cycles never inflate the canvas height.
 */
function computeFileLayers(graph: GraphData): Map<string, number> {
  const fileIds: string[] = [];
  const targets = new Map<string, string[]>();
  const importers = new Map<string, string[]>();

  for (const n of graph.nodes) {
    if (n.type === 'file') {
      fileIds.push(n.id);
      targets.set(n.id, []);
      importers.set(n.id, []);
    }
  }

  for (const e of graph.edges) {
    if (e.type !== 'imports') continue;
    if (targets.has(e.source) && targets.has(e.target)) {
      targets.get(e.source)!.push(e.target);
      importers.get(e.target)!.push(e.source);
    }
  }

  const layer = new Map<string, number>();
  const queue: string[] = [];

  // Entry files: nobody imports them -> layer 0
  for (const f of fileIds) {
    if ((importers.get(f) ?? []).length === 0) {
      layer.set(f, 0);
      queue.push(f);
    }
  }

  // Pure cycles (no roots) -> seed first file at 0
  if (queue.length === 0 && fileIds.length > 0) {
    layer.set(fileIds[0], 0);
    queue.push(fileIds[0]);
  }

  // BFS forward: importer -> imported
  while (queue.length > 0) {
    const curr = queue.shift()!;
    const currLayer = layer.get(curr)!;
    for (const next of targets.get(curr) ?? []) {
      if (!layer.has(next)) {
        layer.set(next, currLayer + 1);
        queue.push(next);
      }
    }
  }

  // Disconnected / unvisited cycle components
  for (const f of fileIds) {
    if (!layer.has(f)) {
      layer.set(f, 0);
      const q2 = [f];
      while (q2.length > 0) {
        const c = q2.shift()!;
        const cl = layer.get(c)!;
        for (const nxt of targets.get(c) ?? []) {
          if (!layer.has(nxt)) {
            layer.set(nxt, cl + 1);
            q2.push(nxt);
          }
        }
      }
    }
  }

  // Cap depth so very deep chains don't become 50 rows tall
  const MAX_LAYER = 6;
  for (const [id, l] of layer.entries()) {
    if (l > MAX_LAYER) layer.set(id, MAX_LAYER);
  }

  return layer;
}

export function buildFlowElements(
  graph: GraphData,
  highlight?: HighlightSets,
): { nodes: Node[]; edges: Edge[] } {
  const fileNodes = graph.nodes.filter(
    (n): n is GraphNode & { type: 'file' } => n.type === 'file',
  );
  const symbolNodes = graph.nodes.filter((n) => n.type === 'symbol');

  const fileLayers = computeFileLayers(graph);
  const maxLayer = Math.max(0, ...Array.from(fileLayers.values()));

  const filesByLayer = new Map<number, typeof fileNodes>();
  for (const f of fileNodes) {
    const l = fileLayers.get(f.id) ?? 0;
    if (!filesByLayer.has(l)) filesByLayer.set(l, []);
    filesByLayer.get(l)!.push(f);
  }

  const priority = (id: string): number => {
    if (!highlight) return 0;
    if (highlight.roots.has(id)) return 1;
    if (highlight.direct.has(id)) return 2;
    if (highlight.transitive.has(id)) return 3;
    return 4;
  };

  for (const arr of filesByLayer.values()) {
    arr.sort((a, b) => {
      const pa = priority(a.id);
      const pb = priority(b.id);
      if (pa !== pb) return pa - pb;
      return a.filePath.localeCompare(b.filePath);
    });
  }

  const symbolsByFile = new Map<string, typeof symbolNodes>();
  for (const s of symbolNodes) {
    if (!symbolsByFile.has(s.filePath)) symbolsByFile.set(s.filePath, []);
    symbolsByFile.get(s.filePath)!.push(s);
  }
  for (const arr of symbolsByFile.values()) {
    arr.sort((a, b) => {
      const pa = priority(a.id);
      const pb = priority(b.id);
      if (pa !== pb) return pa - pb;
      return (a.startLine ?? 0) - (b.startLine ?? 0);
    });
  }

  // Compact cell / spacing constants
  const cellWidth = 200;
  const gapX = 22;
  const maxColsPerLayer = 6;
  const symbolOffsetY = 40;
  const symbolStepY = 28;
  const rowInnerGap = 26;
  const layerGap = 44;

  const positions = new Map<string, { x: number; y: number }>();
  let currentY = 20;

  for (let l = 0; l <= maxLayer; l++) {
    const files = filesByLayer.get(l) ?? [];
    if (files.length === 0) continue;

    const cols = Math.min(files.length, maxColsPerLayer);

    for (let i = 0; i < files.length; i += cols) {
      const chunk = files.slice(i, i + cols);

      let maxSymsInRow = 0;
      for (const f of chunk) {
        const count = symbolsByFile.get(f.filePath)?.length ?? 0;
        if (count > maxSymsInRow) maxSymsInRow = count;
      }

      const rowHeight = Math.max(
        74,
        symbolOffsetY + maxSymsInRow * symbolStepY + 18,
      );

      chunk.forEach((file, idx) => {
        const x = 20 + idx * (cellWidth + gapX);
        const y = currentY;
        positions.set(file.id, { x, y });

        const syms = symbolsByFile.get(file.filePath) ?? [];
        syms.forEach((sym, sIdx) => {
          positions.set(sym.id, {
            x: x + 10,
            y: y + symbolOffsetY + sIdx * symbolStepY,
          });
        });
      });

      currentY += rowHeight + rowInnerGap;
    }

    currentY += layerGap;
  }

  // Orphan symbols fallback
  let orphanX = 20;
  for (const s of symbolNodes) {
    if (!positions.has(s.id)) {
      positions.set(s.id, { x: orphanX, y: currentY });
      orphanX += cellWidth;
    }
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
        background: bg,
        border: `1.5px solid ${border}`,
        color: text,
        borderRadius: node.type === 'file' ? 8 : 12,
        padding: node.type === 'file' ? '6px 10px' : '2px 6px',
        fontSize: node.type === 'file' ? 11 : 9,
        width: node.type === 'file' ? 190 : 168,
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
      width: 10,
      height: 10,
    },
    style: {
      stroke: EDGE_COLORS[edge.type] ?? '#64748b',
      strokeWidth: edge.type === 'contains' ? 1 : 1.5,
      opacity: edge.type === 'contains' ? 0.25 : 0.8,
    },
  }));

  return { nodes, edges };
}