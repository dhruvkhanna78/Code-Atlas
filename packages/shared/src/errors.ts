export type ErrorCode =
  | 'BAD_REQUEST'
  | 'INVALID_URL'
  | 'NOT_FOUND'
  | 'REPO_NOT_FOUND'
  | 'REPO_NOT_ACCESSIBLE'
  | 'INGESTION_IN_PROGRESS'
  | 'REPO_TOO_LARGE'
  | 'TOO_MANY_FILES'
  | 'FILE_TOO_LARGE'
  | 'NO_SUPPORTED_FILES'
  | 'CLONE_TIMEOUT'
  | 'CLONE_FAILED'
  | 'INVALID_DIFF'
  | 'TARGET_NOT_FOUND'
  | 'AI_UNAVAILABLE'
  | 'INTERNAL_ERROR';

export interface ApiErrorBody {
  code: ErrorCode;
  message: string;
  details?: unknown;
}

export interface ApiErrorResponse {
  error: ApiErrorBody;
}
