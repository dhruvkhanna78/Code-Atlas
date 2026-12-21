import { GoogleGenAI } from '@google/genai';

export interface GenerateTextOptions {
  systemInstruction: string;
  userPrompt: string;
  jsonMode?: boolean;
}

export interface TextGenerator {
  readonly model: string;
  generate(options: GenerateTextOptions): Promise<string>;
}

function isTransientGeminiError(err: unknown): boolean {
  const anyErr = err as {
    status?: unknown;
    code?: unknown;
    message?: unknown;
    error?: { code?: unknown; message?: unknown };
  };
  const status = anyErr?.status ?? anyErr?.code ?? anyErr?.error?.code;
  const msg = String(anyErr?.message ?? anyErr?.error?.message ?? err ?? '');

  if (status === 503 || status === 429 || status === 'UNAVAILABLE' || status === 'RESOURCE_EXHAUSTED') {
    return true;
  }
  return /503|429|UNAVAILABLE|high demand|overloaded|try again|temporarily|RESOURCE_EXHAUSTED/i.test(
    msg,
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class GeminiTextClient implements TextGenerator {
  private readonly ai: GoogleGenAI;
  public readonly model: string;

  constructor(apiKey: string, model: string = 'gemini-3.5-flash-lite') {
    this.ai = new GoogleGenAI({ apiKey });
    this.model = model;
  }

  public async generate(options: GenerateTextOptions): Promise<string> {
    const retryDelays = [700, 1600, 3000];
    let lastError: unknown;

    for (let attempt = 0; attempt <= retryDelays.length; attempt += 1) {
      try {
        const response = await this.ai.models.generateContent({
          model: this.model,
          contents: options.userPrompt,
          config: {
            systemInstruction: options.systemInstruction,
            ...(options.jsonMode ? { responseMimeType: 'application/json' } : {}),
            temperature: 0.2,
          },
        });

        const text = response.text?.trim();
        if (!text) {
          throw new Error('Gemini returned an empty response.');
        }
        return text;
      } catch (err) {
        lastError = err;
        const canRetry =
          attempt < retryDelays.length && isTransientGeminiError(err);
        if (!canRetry) break;
        await sleep(retryDelays[attempt]);
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error(String(lastError));
  }
}