import type { ImpactTargetType } from '@code-atlas/shared';
import type { StoredRepo } from '../store/repoStore.js';
import { fileNodeId } from '../graph/resolveCalls.js';
import { diffToImpactRoots } from './diffToRoots.js';

export interface ResolvedTargets {
  rootIds: string[];
  unresolvedTargets: string[];
}

function normalizePath(input: string): string {
  return input
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/^\/+/, '');
}

export function resolveFileTarget(
  record: StoredRepo,
  rawTarget: string,
): ResolvedTargets {
  const normalized = normalizePath(rawTarget);
  if (!normalized || !record.graph) {
    return { rootIds: [], unresolvedTargets: [rawTarget] };
  }

  const exactId = fileNodeId(normalized);
  if (record.graph.hasNode(exactId)) {
    return { rootIds: [exactId], unresolvedTargets: [] };
  }

  // Fallback: unique suffix match (e.g., "math.ts" -> "src/utils/math.ts")
  const matches = record.files
    .map((f) => f.path)
    .filter((p) => p.endsWith(`/${normalized}`) || p === normalized);
  if (matches.length === 1) {
    return { rootIds: [fileNodeId(matches[0])], unresolvedTargets: [] };
  }

  return { rootIds: [], unresolvedTargets: [rawTarget] };
}

export function resolveSymbolTarget(
  record: StoredRepo,
  rawTarget: string,
): ResolvedTargets {
  const trimmed = rawTarget.trim();
  if (!trimmed || !record.graph) {
    return { rootIds: [], unresolvedTargets: [rawTarget] };
  }

  // Exact node ID (e.g. "src/math.ts#add")
  if (record.graph.hasNode(trimmed)) {
    return { rootIds: [trimmed], unresolvedTargets: [] };
  }

  const allSymbols = record.parsedFiles.flatMap((p) => p.symbols);

  // Check "path#symbol" with normalized path
  if (trimmed.includes('#')) {
    const [rawPath, symName] = trimmed.split('#');
    const normalizedPath = normalizePath(rawPath);
    const matches = allSymbols.filter(
      (s) => s.filePath === normalizedPath && s.name === symName,
    );
    if (matches.length > 0) {
      return { rootIds: matches.map((s) => s.id), unresolvedTargets: [] };
    }
  }

  // Check exact symbol name match
  const exactByName = allSymbols.filter(
    (s) => s.name === trimmed || s.id.endsWith(`#${trimmed}`),
  );
  if (exactByName.length > 0) {
    return {
      rootIds: exactByName.map((s) => s.id),
      unresolvedTargets: [],
    };
  }

  // Case-insensitive exact name match
  const lower = trimmed.toLowerCase();
  const ciMatches = allSymbols.filter((s) => s.name.toLowerCase() === lower);
  if (ciMatches.length > 0) {
    return {
      rootIds: ciMatches.map((s) => s.id),
      unresolvedTargets: [],
    };
  }

  return { rootIds: [], unresolvedTargets: [rawTarget] };
}

export function resolveImpactTargets(
  record: StoredRepo,
  type: ImpactTargetType,
  target: string,
): ResolvedTargets {
  switch (type) {
    case 'file':
      return resolveFileTarget(record, target);
    case 'symbol':
      return resolveSymbolTarget(record, target);
    case 'diff':
      return diffToImpactRoots(record, target);
  }
}
