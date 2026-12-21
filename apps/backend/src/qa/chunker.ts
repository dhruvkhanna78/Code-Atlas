import type { ParsedFile, RepoFile } from '@code-atlas/shared';

export interface CodeChunk {
  id: string;
  filePath: string;
  startLine: number;
  endLine: number;
  symbolName?: string;
  content: string;
  embedding?: number[];
}

const MAX_CHUNK_LINES = 80;
const WINDOW_SIZE = 60;
const WINDOW_OVERLAP = 10;

function sliceLines(lines: string[], startLine: number, endLine: number): string {
  const s = Math.max(1, startLine);
  const e = Math.min(lines.length, endLine);
  if (e < s) return '';
  return lines.slice(s - 1, e).join('\n');
}

function pushWindowChunks(
  chunks: CodeChunk[],
  filePath: string,
  lines: string[],
  rangeStart: number,
  rangeEnd: number,
  symbolName?: string,
): void {
  const s = Math.max(1, rangeStart);
  const e = Math.min(lines.length, rangeEnd);
  if (e < s) return;

  if (e - s + 1 <= MAX_CHUNK_LINES) {
    const content = sliceLines(lines, s, e);
    if (content.trim().length === 0) return;
    chunks.push({
      id: `${filePath}:${s}-${e}`,
      filePath,
      startLine: s,
      endLine: e,
      symbolName,
      content,
    });
    return;
  }

  let cursor = s;
  while (cursor <= e) {
    const winEnd = Math.min(e, cursor + WINDOW_SIZE - 1);
    const content = sliceLines(lines, cursor, winEnd);
    if (content.trim().length > 0) {
      chunks.push({
        id: `${filePath}:${cursor}-${winEnd}`,
        filePath,
        startLine: cursor,
        endLine: winEnd,
        symbolName,
        content,
      });
    }
    if (winEnd === e) break;
    cursor = winEnd - WINDOW_OVERLAP + 1;
  }
}

/**
 * Splits repository files into symbol-aligned code chunks with exact line ranges.
 * Uncovered files or top-level regions fall back to overlapping line windows.
 */
export function chunkRepositoryFiles(
  files: RepoFile[],
  parsedFiles: ParsedFile[],
): CodeChunk[] {
  const parsedByPath = new Map(parsedFiles.map((p) => [p.path, p]));
  const chunks: CodeChunk[] = [];

  for (const file of files) {
    const lines = file.content.split(/\r?\n/);
    if (lines.length === 0 || file.content.trim().length === 0) continue;

    const parsed = parsedByPath.get(file.path);
    const topLevelSymbols = (parsed?.symbols ?? [])
      .filter((s) => !s.parentSymbolId)
      .sort((a, b) => a.startLine - b.startLine);

    if (topLevelSymbols.length === 0) {
      pushWindowChunks(chunks, file.path, lines, 1, lines.length);
      continue;
    }

    // Track covered lines to avoid duplicating symbol bodies while keeping headers/imports
    const covered = new Array<boolean>(lines.length + 1).fill(false);

    for (const sym of topLevelSymbols) {
      pushWindowChunks(chunks, file.path, lines, sym.startLine, sym.endLine, sym.name);
      for (let ln = Math.max(1, sym.startLine); ln <= Math.min(lines.length, sym.endLine); ln += 1) {
        covered[ln] = true;
      }
    }

    // Capture uncovered contiguous regions (imports, top-level wiring, exports)
    let gapStart: number | null = null;
    for (let ln = 1; ln <= lines.length; ln += 1) {
      const hasContent = lines[ln - 1].trim().length > 0;
      if (!covered[ln] && hasContent) {
        if (gapStart === null) gapStart = ln;
      } else if (gapStart !== null && covered[ln]) {
        pushWindowChunks(chunks, file.path, lines, gapStart, ln - 1);
        gapStart = null;
      }
    }
    if (gapStart !== null) {
      pushWindowChunks(chunks, file.path, lines, gapStart, lines.length);
    }
  }

  return chunks;
}
