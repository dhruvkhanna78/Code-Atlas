import path from 'node:path';
import dotenv from 'dotenv';
import { CODE_ATLAS_LIMITS } from '@code-atlas/shared';

// Support both monorepo-root .env and workspace-local .env without overriding shell env
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export interface AppConfig {
  port: number;
  corsOrigin: string;
  repoTtlMs: number;
  geminiApiKey: string | undefined;
  geminiModel: string;
}

export function loadConfig(): AppConfig {
  const geminiApiKey = process.env.GEMINI_API_KEY?.trim() || undefined;
  return {
    port: parsePositiveInt(process.env.PORT, 3001),
    corsOrigin: process.env.CORS_ORIGIN?.trim() || 'http://localhost:5173',
    repoTtlMs: parsePositiveInt(
      process.env.REPO_TTL_MS,
      CODE_ATLAS_LIMITS.DEFAULT_TTL_MS,
    ),
    geminiApiKey,
    geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash',
  };
}
