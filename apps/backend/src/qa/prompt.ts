import type { AskLanguage } from '@code-atlas/shared';
import type { RetrievedChunk } from './retrieval.js';
import { getLanguageInstruction } from './language.js';

export function buildQaPrompt(
  repoLabel: string,
  question: string,
  language: AskLanguage,
  retrieved: RetrievedChunk[],
): { systemInstruction: string; userPrompt: string } {
  const contextBlocks = retrieved.map((item, idx) => {
    const c = item.chunk;
    const header = `[Chunk ${idx + 1}] filePath="${c.filePath}" startLine=${c.startLine} endLine=${c.endLine}${c.symbolName ? ` symbol="${c.symbolName}"` : ''}`;
    const numbered = c.content
      .split('\n')
      .map((line, offset) => `${c.startLine + offset}: ${line}`)
      .join('\n');
    return `${header}\n${numbered}`;
  });

  const systemInstruction = [
    `You are Code Atlas, an expert assistant answering questions about the repository "${repoLabel}".`,
    getLanguageInstruction(language),
    'Answer strictly using the provided code chunks. If the answer is not supported by the chunks, clearly say so.',
    'Return ONLY valid JSON matching this schema:',
    '{"answer": string, "citations": [{"filePath": string, "startLine": number, "endLine": number, "symbolName"?: string}]}',
    'Every citation MUST stay strictly inside the exact filePath and [startLine, endLine] boundaries of one of the provided chunks.',
  ].join('\n');

  const userPrompt = [
    'Code context:',
    contextBlocks.join('\n\n'),
    '',
    `Question: ${question}`,
  ].join('\n');

  return { systemInstruction, userPrompt };
}
