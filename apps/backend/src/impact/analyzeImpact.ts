import type {
  ImpactNode,
  ImpactResult,
  ImpactTargetType,
} from '@code-atlas/shared';
import { AppError } from '../errors.js';
import type { StoredRepo } from '../store/repoStore.js';
import type { TextGenerator } from '../qa/geminiClient.js';
import {
  traverseReverseImpact,
  type TraversalResult,
} from '../graph/traversal.js';
import { resolveImpactTargets } from './resolveTarget.js';
import { summarizeImpact } from './summarize.js';

function reasonForEdge(via: TraversalResult['viaEdgeType']): string {
  switch (via) {
    case 'calls':
      return 'calls impacted symbol';
    case 'imports':
      return 'imports impacted file';
    case 'contains':
      return 'containment link';
    case 'root':
    default:
      return 'changed target';
  }
}

function toImpactNode(item: TraversalResult): ImpactNode {
  return {
    id: item.node.id,
    type: item.node.type,
    label: item.node.label,
    filePath: item.node.filePath,
    depth: item.depth,
    reason: reasonForEdge(item.viaEdgeType),
  };
}

export interface AnalyzeImpactOptions {
  type: ImpactTargetType;
  target: string;
  includeSummary?: boolean;
  textGenerator?: TextGenerator;
}

export async function analyzeImpact(
  record: StoredRepo,
  options: AnalyzeImpactOptions,
): Promise<ImpactResult> {
  if (!record.graph) {
    throw new AppError(
      'INTERNAL_ERROR',
      500,
      'Dependency graph has not been built for this repository.',
    );
  }

  if (typeof options.target !== 'string' || options.target.trim().length === 0) {
    throw new AppError('BAD_REQUEST', 400, 'Impact target is required.');
  }

  const { rootIds, unresolvedTargets } = resolveImpactTargets(
    record,
    options.type,
    options.target,
  );

  if (rootIds.length === 0) {
    throw new AppError(
      'TARGET_NOT_FOUND',
      404,
      `Could not resolve any matching ${options.type} target in the repository graph.`,
      { unresolvedTargets },
    );
  }

  const { roots, impacted } = traverseReverseImpact(record.graph, rootIds);
  const direct = impacted.filter((item) => item.depth === 1).map(toImpactNode);
  const transitive = impacted.filter((item) => item.depth >= 2).map(toImpactNode);

  const structured: Omit<
    ImpactResult,
    'summary' | 'summaryAvailable' | 'summaryError'
  > = {
    targetType: options.type,
    roots: roots.map(toImpactNode),
    direct,
    transitive,
    totalAffected: direct.length + transitive.length,
    unresolvedTargets,
  };

  if (options.includeSummary === false) {
    return {
      ...structured,
      summaryAvailable: false,
    };
  }

  const summaryResult = await summarizeImpact(
    `${record.owner}/${record.name}`,
    structured,
    options.textGenerator,
  );

  return {
    ...structured,
    ...summaryResult,
  };
}
