import parseDiff from 'parse-diff';
import { AppError } from '../errors.js';
import type { StoredRepo } from '../store/repoStore.js';
import { fileNodeId } from '../graph/resolveCalls.js';
import type { ResolvedTargets } from './resolveTarget.js';

function cleanDiffPath(raw: string | undefined): string | undefined {
  if (!raw || raw === '/dev/null') return undefined;
  return raw
    .replace(/\\/g, '/')
    .replace(/^[ab]\//, '')
    .replace(/^\.\//, '')
    .replace(/^\/+/, '');
}

/**
 * Maps pasted unified diff text (NOT git ref ranges) into precise graph root IDs.
 * Changed lines inside symbols map directly to those symbol nodes; changes outside
 * any symbol fall back to the containing file node.
 */
export function diffToImpactRoots(
  record: StoredRepo,
  diffText: string,
): ResolvedTargets {
  const trimmed = diffText.trim();
  if (!trimmed) {
    throw new AppError('INVALID_DIFF', 400, 'Unified diff text cannot be empty.');
  }

  const parsedFiles = parseDiff(trimmed);
  if (!parsedFiles || parsedFiles.length === 0) {
    throw new AppError(
      'INVALID_DIFF',
      400,
      'Could not parse unified diff text. Ensure input includes standard diff headers (--- / +++ / @@).',
    );
  }

  const parsedByPath = new Map(record.parsedFiles.map((p) => [p.path, p]));
  const rootIds = new Set<string>();
  const unresolvedTargets: string[] = [];

  for (const diffFile of parsedFiles) {
    const filePath =
      cleanDiffPath(diffFile.to) ?? cleanDiffPath(diffFile.from);
    if (!filePath) continue;

    const fNodeId = fileNodeId(filePath);
    if (!record.graph?.hasNode(fNodeId)) {
      unresolvedTargets.push(filePath);
      continue;
    }

    const parsed = parsedByPath.get(filePath);
    const symbols = parsed?.symbols ?? [];
    const changedLines: number[] = [];

    for (const chunk of diffFile.chunks) {
      for (const change of chunk.changes) {
        if (change.type === 'add') {
          changedLines.push(change.ln);
        } else if (change.type === 'del') {
          // Approximate deletion location in the file coordinates
          changedLines.push(change.ln);
        }
      }
    }

    if (changedLines.length === 0 || symbols.length === 0) {
      rootIds.add(fNodeId);
      continue;
    }

    let matchedAnySymbol = false;
    let hasTopLevelChangeOutsideSymbol = false;

    for (const ln of changedLines) {
      // Pick the most specific symbol (e.g. method over enclosing class)
      const overlapping = symbols
        .filter((s) => ln >= s.startLine && ln <= s.endLine)
        .sort((a, b) => a.endLine - a.startLine - (b.endLine - b.startLine));

      if (overlapping.length > 0) {
        rootIds.add(overlapping[0].id);
        matchedAnySymbol = true;
      } else {
        hasTopLevelChangeOutsideSymbol = true;
      }
    }

    if (!matchedAnySymbol || hasTopLevelChangeOutsideSymbol) {
      rootIds.add(fNodeId);
    }
  }

  return {
    rootIds: Array.from(rootIds),
    unresolvedTargets,
  };
}
