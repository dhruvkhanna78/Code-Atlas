import type { GraphEdgeType, GraphNode } from '@code-atlas/shared';
import type { AtlasGraph } from './buildGraph.js';

export interface TraversalResult {
  nodeId: string;
  node: GraphNode;
  depth: number;
  viaEdgeType: GraphEdgeType | 'root';
}

/**
 * Forward traversal: nodes that `startId` depends on (follows outgoing edges).
 */
export function getDependencies(
  graph: AtlasGraph,
  startId: string,
  allowedEdgeTypes: GraphEdgeType[] = ['imports', 'calls'],
  maxDepth: number = 10,
): TraversalResult[] {
  if (!graph.hasNode(startId)) return [];
  const allowed = new Set(allowedEdgeTypes);
  const visited = new Set<string>([startId]);
  const queue: Array<{ id: string; depth: number }> = [{ id: startId, depth: 0 }];
  const results: TraversalResult[] = [];

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current.depth >= maxDepth) continue;

    graph.forEachOutEdge(current.id, (_edgeKey, attrs, _src, target) => {
      if (!allowed.has(attrs.type) || visited.has(target)) return;
      visited.add(target);
      const nextDepth = current.depth + 1;
      results.push({
        nodeId: target,
        node: graph.getNodeAttributes(target),
        depth: nextDepth,
        viaEdgeType: attrs.type,
      });
      queue.push({ id: target, depth: nextDepth });
    });
  }

  return results;
}

/**
 * Reverse impact traversal with strict `contains`-edge asymmetry:
 *
 * 1. Explicit file roots are expanded downward once via `contains` edges so
 *    callers of symbols declared inside a changed file are discovered.
 * 2. During reverse propagation, we follow incoming `calls`, `imports`, and
 *    `contains` (child symbol -> parent container) edges.
 * 3. We NEVER traverse forward `contains` from an indirectly reached container
 *    back down into sibling symbols, avoiding false-positive blast-radius
 *    explosion across unrelated exports in the same file.
 */
export function traverseReverseImpact(
  graph: AtlasGraph,
  rootIds: string[],
  maxDepth: number = 10,
): {
  roots: TraversalResult[];
  impacted: TraversalResult[];
} {
  const validRoots = Array.from(new Set(rootIds)).filter((id) => graph.hasNode(id));
  const visited = new Set<string>(validRoots);
  const queue: Array<{ id: string; depth: number; isSeedFile: boolean }> = [];
  const roots: TraversalResult[] = [];
  const impacted: TraversalResult[] = [];

  for (const id of validRoots) {
    const node = graph.getNodeAttributes(id);
    roots.push({ nodeId: id, node, depth: 0, viaEdgeType: 'root' });
    queue.push({ id, depth: 0, isSeedFile: node.type === 'file' });
  }

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current.depth >= maxDepth) continue;

    // Seed explicit file roots downward through `contains` (recursively for class -> method)
    if (current.isSeedFile) {
      graph.forEachOutEdge(current.id, (_edgeKey, attrs, _src, target) => {
        if (attrs.type !== 'contains' || visited.has(target)) return;
        visited.add(target);
        const childNode = graph.getNodeAttributes(target);
        // Contained symbols of an explicitly changed file are treated as direct impact (depth 1)
        const nextDepth = 1;
        impacted.push({
          nodeId: target,
          node: childNode,
          depth: nextDepth,
          viaEdgeType: 'contains',
        });
        queue.push({
          id: target,
          depth: nextDepth,
          isSeedFile: childNode.type === 'symbol' && childNode.symbolKind === 'class',
        });
      });
    }

    // Reverse edges: callers (`calls`), importers (`imports`), and parent containers (`contains`)
    graph.forEachInEdge(current.id, (_edgeKey, attrs, source) => {
      if (visited.has(source)) return;
      visited.add(source);
      const nextDepth = current.depth + 1;
      impacted.push({
        nodeId: source,
        node: graph.getNodeAttributes(source),
        depth: nextDepth,
        viaEdgeType: attrs.type,
      });
      queue.push({ id: source, depth: nextDepth, isSeedFile: false });
    });
  }

  return { roots, impacted };
}
