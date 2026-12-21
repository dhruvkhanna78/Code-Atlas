import { DirectedGraph } from 'graphology';
import type {
  GraphData,
  GraphEdge,
  GraphEdgeType,
  GraphNode,
  ParsedFile,
  RepoFile,
} from '@code-atlas/shared';
import { fileNodeId, resolveCalls } from './resolveCalls.js';

export type AtlasGraph = DirectedGraph<GraphNode, GraphEdge>;

export interface BuildGraphResult {
  graph: AtlasGraph;
  graphData: GraphData;
}

export function buildDependencyGraph(
  repoFiles: RepoFile[],
  parsedFiles: ParsedFile[],
): BuildGraphResult {
  const graph = new DirectedGraph<GraphNode, GraphEdge>({
    multi: false,
    allowSelfLoops: false,
  });

  const lineCountByPath = new Map(repoFiles.map((f) => [f.path, f.lineCount]));

  let fileCount = 0;
  let symbolCount = 0;
  let importEdgeCount = 0;
  let containsEdgeCount = 0;
  let callEdgeCount = 0;

  const addEdgeSafe = (edge: GraphEdge): boolean => {
    if (edge.source === edge.target) return false;
    if (!graph.hasNode(edge.source) || !graph.hasNode(edge.target)) return false;
    if (graph.hasDirectedEdge(edge.source, edge.target)) return false;
    graph.addDirectedEdgeWithKey(edge.id, edge.source, edge.target, edge);
    return true;
  };

  // 1. Add file nodes and symbol nodes + contains edges
  for (const parsed of parsedFiles) {
    const fId = fileNodeId(parsed.path);
    graph.addNode(fId, {
      id: fId,
      type: 'file',
      label: parsed.path,
      filePath: parsed.path,
      lineCount: lineCountByPath.get(parsed.path) ?? 0,
    });
    fileCount += 1;

    for (const sym of parsed.symbols) {
      graph.addNode(sym.id, {
        id: sym.id,
        type: 'symbol',
        label: sym.name,
        filePath: sym.filePath,
        symbolKind: sym.kind,
        startLine: sym.startLine,
        endLine: sym.endLine,
        exported: sym.exported,
      });
      symbolCount += 1;
    }

    for (const sym of parsed.symbols) {
      const parentId = sym.parentSymbolId ?? fId;
      if (
        addEdgeSafe({
          id: `contains:${parentId}->${sym.id}`,
          source: parentId,
          target: sym.id,
          type: 'contains',
        })
      ) {
        containsEdgeCount += 1;
      }
    }
  }

  // 2. Add internal import edges (file -> file)
  for (const parsed of parsedFiles) {
    const fromId = fileNodeId(parsed.path);
    for (const imp of parsed.imports) {
      if (!imp.resolvedPath) continue;
      const toId = fileNodeId(imp.resolvedPath);
      if (
        addEdgeSafe({
          id: `imports:${fromId}->${toId}`,
          source: fromId,
          target: toId,
          type: 'imports',
          line: imp.line,
        })
      ) {
        importEdgeCount += 1;
      }
    }
  }

  // 3. Add resolved call edges (symbol|file -> symbol)
  const resolvedCalls = resolveCalls(parsedFiles);
  for (const callEdge of resolvedCalls) {
    if (
      addEdgeSafe({
        id: `calls:${callEdge.sourceNodeId}->${callEdge.targetSymbolId}`,
        source: callEdge.sourceNodeId,
        target: callEdge.targetSymbolId,
        type: 'calls',
        line: callEdge.line,
      })
    ) {
      callEdgeCount += 1;
    }
  }

  const graphData: GraphData = {
    nodes: graph.mapNodes((_key, attrs) => attrs),
    edges: graph.mapEdges((_key, attrs) => attrs),
    summary: {
      fileCount,
      symbolCount,
      importEdgeCount,
      containsEdgeCount,
      callEdgeCount,
    },
  };

  return { graph, graphData };
}

export function filterGraphData(
  graphData: GraphData,
  options: {
    nodeType?: 'file' | 'symbol';
    edgeTypes?: GraphEdgeType[];
  },
): GraphData {
  const allowedNodes = options.nodeType
    ? graphData.nodes.filter((n) => n.type === options.nodeType)
    : graphData.nodes;
  const nodeIds = new Set(allowedNodes.map((n) => n.id));
  const edgeTypeSet = options.edgeTypes ? new Set(options.edgeTypes) : undefined;

  const allowedEdges = graphData.edges.filter(
    (e) =>
      nodeIds.has(e.source) &&
      nodeIds.has(e.target) &&
      (!edgeTypeSet || edgeTypeSet.has(e.type)),
  );

  return {
    nodes: allowedNodes,
    edges: allowedEdges,
    summary: {
      fileCount: allowedNodes.filter((n) => n.type === 'file').length,
      symbolCount: allowedNodes.filter((n) => n.type === 'symbol').length,
      importEdgeCount: allowedEdges.filter((e) => e.type === 'imports').length,
      containsEdgeCount: allowedEdges.filter((e) => e.type === 'contains').length,
      callEdgeCount: allowedEdges.filter((e) => e.type === 'calls').length,
    },
  };
}
