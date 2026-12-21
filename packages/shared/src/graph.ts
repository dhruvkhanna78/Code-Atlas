import type { SymbolKind } from './symbols.js';

export type GraphNodeType = 'file' | 'symbol';

export type GraphEdgeType = 'imports' | 'contains' | 'calls';

export interface GraphNode {
  id: string;
  type: GraphNodeType;
  label: string;
  filePath: string;
  symbolKind?: SymbolKind;
  startLine?: number;
  endLine?: number;
  exported?: boolean;
  lineCount?: number;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  type: GraphEdgeType;
  line?: number;
}

export interface GraphSummary {
  fileCount: number;
  symbolCount: number;
  importEdgeCount: number;
  containsEdgeCount: number;
  callEdgeCount: number;
}

export interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
  summary: GraphSummary;
}
