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

export class GeminiTextClient implements TextGenerator {
  private readonly ai: GoogleGenAI;
  public readonly model: string;

  constructor(apiKey: string, model: string = 'gemini-2.5-flash') {
    this.ai = new GoogleGenAI({ apiKey });
    this.model = model;
  }

  public async generate(options: GenerateTextOptions): Promise<string> {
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
  }
}
