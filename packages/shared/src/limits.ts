/**
 * Approved MVP constraints shared between backend and frontend.
 */
export const CODE_ATLAS_LIMITS = {
  MAX_FILES: 500,
  MAX_REPO_BYTES: 100 * 1024 * 1024,
  MAX_FILE_BYTES: 1 * 1024 * 1024,
  CLONE_TIMEOUT_MS: 30_000,
  DEFAULT_TTL_MS: 30 * 60 * 1000,
  EMBEDDING_DIMENSIONS: 768,
  SUPPORTED_EXTENSIONS: ['.js', '.jsx', '.ts', '.tsx'] as const,
} as const;

export type SupportedExtension =
  (typeof CODE_ATLAS_LIMITS.SUPPORTED_EXTENSIONS)[number];
