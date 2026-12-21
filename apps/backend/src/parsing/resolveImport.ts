import path from 'node:path/posix';
import { CODE_ATLAS_LIMITS } from '@code-atlas/shared';

const JS_TO_TS_EXT: Record<string, string[]> = {
  '.js': ['.ts', '.tsx'],
  '.jsx': ['.tsx', '.ts'],
  '.mjs': ['.mts'],
  '.cjs': ['.cts'],
};

/**
 * Resolves a relative import specifier to a POSIX path in the ingested repo.
 * External package specifiers return undefined.
 */
export function resolveImportPath(
  fromFilePath: string,
  specifier: string,
  knownFiles: Set<string>,
): string | undefined {
  if (!specifier.startsWith('./') && !specifier.startsWith('../') && specifier !== '.' && specifier !== '..') {
    return undefined;
  }

  const fromDir = path.dirname(fromFilePath);
  const rawJoined = path.normalize(path.join(fromDir, specifier));
  const candidateBase = rawJoined.startsWith('/') ? rawJoined.slice(1) : rawJoined;

  const candidates: string[] = [candidateBase];

  const ext = path.extname(candidateBase).toLowerCase();
  if (ext && JS_TO_TS_EXT[ext]) {
    const withoutExt = candidateBase.slice(0, -ext.length);
    for (const mappedExt of JS_TO_TS_EXT[ext]) {
      candidates.push(`${withoutExt}${mappedExt}`);
    }
  }

  for (const supportedExt of CODE_ATLAS_LIMITS.SUPPORTED_EXTENSIONS) {
    candidates.push(`${candidateBase}${supportedExt}`);
  }

  for (const supportedExt of CODE_ATLAS_LIMITS.SUPPORTED_EXTENSIONS) {
    candidates.push(path.join(candidateBase, `index${supportedExt}`));
  }

  for (const candidate of candidates) {
    const normalized = candidate.replace(/\\/g, '/');
    if (knownFiles.has(normalized)) {
      return normalized;
    }
  }

  return undefined;
}
