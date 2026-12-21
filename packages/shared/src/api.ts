import type { GraphSummary } from './graph.js';

export interface HealthResponse {
  status: 'ok';
  service: 'code-atlas-backend';
  timestamp: string;
  uptimeSeconds: number;
  aiConfigured: boolean;
}

export type RepoStatus = 'ingested' | 'ready';

export interface RepoSummary {
  id: string;
  owner: string;
  name: string;
  url: string;
  status: RepoStatus;
  fileCount: number;
  totalBytes: number;
  skippedCount: number;
  warnings: string[];
  graphSummary?: GraphSummary;
  parseErrorCount: number;
  createdAt: string;
  expiresAt: string;
}

export interface IngestRepoRequest {
  url: string;
}

export interface IngestRepoResponse {
  repo: RepoSummary;
}

export type AskLanguage = 'en' | 'hi' | 'hinglish';

export interface AskHistoryItem {
  role: 'user' | 'assistant';
  content: string;
  citedFiles?: string[];
}

export interface AskRequest {
  question: string;
  language?: AskLanguage;
  history?: AskHistoryItem[];
}

export interface Citation {
  filePath: string;
  startLine: number;
  endLine: number;
  symbolName?: string;
  snippet?: string;
}

export interface AskResponse {
  answer: string;
  language: AskLanguage;
  citations: Citation[];
  invalidCitationCount: number;
  retrievedChunkCount: number;
  model: string;
}

export type ImpactTargetType = 'file' | 'symbol' | 'diff';

export interface ImpactRequest {
  type: ImpactTargetType;
  target: string;
  includeSummary?: boolean;
}

export interface ImpactNode {
  id: string;
  type: 'file' | 'symbol';
  label: string;
  filePath: string;
  depth: number;
  reason?: string;
}

export interface ImpactResult {
  targetType: ImpactTargetType;
  roots: ImpactNode[];
  direct: ImpactNode[];
  transitive: ImpactNode[];
  totalAffected: number;
  unresolvedTargets: string[];
  summary?: string;
  summaryAvailable: boolean;
  summaryError?: string;
}