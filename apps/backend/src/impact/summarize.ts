import type { ImpactNode, ImpactResult } from '@code-atlas/shared';
import type { TextGenerator } from '../qa/geminiClient.js';

export async function summarizeImpact(
  repoLabel: string,
  result: Omit<ImpactResult, 'summary' | 'summaryAvailable' | 'summaryError'>,
  textGenerator?: TextGenerator,
): Promise<{
  summary?: string;
  summaryAvailable: boolean;
  summaryError?: string;
}> {
  if (!textGenerator) {
    return { summaryAvailable: false };
  }

  const formatNodes = (nodes: ImpactNode[]) =>
    nodes
      .slice(0, 25)
      .map((n) => `- [${n.type}] ${n.label} (${n.filePath}, depth ${n.depth}${n.reason ? `, ${n.reason}` : ''})`)
      .join('\n') || '(none)';

  try {
    const summary = await textGenerator.generate({
      systemInstruction:
        'You are Code Atlas. Write a concise, practical engineering change-impact summary (3-5 sentences) strictly from the provided graph traversal results. Highlight risk areas and what to test first.',
      userPrompt: [
        `Repository: ${repoLabel}`,
        `Change target type: ${result.targetType}`,
        '',
        'Roots:',
        formatNodes(result.roots),
        '',
        `Direct impact (${result.direct.length}):`,
        formatNodes(result.direct),
        '',
        `Transitive impact (${result.transitive.length}):`,
        formatNodes(result.transitive),
      ].join('\n'),
    });

    return { summary, summaryAvailable: true };
  } catch (err) {
    // Gemini failure must NEVER disable structured impact output.
    return {
      summaryAvailable: false,
      summaryError: err instanceof Error ? err.message : String(err),
    };
  }
}
