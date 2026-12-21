import { AppError } from '../errors.js';

export interface ValidatedGitHubUrl {
  owner: string;
  repo: string;
  cloneUrl: string;
  displayUrl: string;
}

const GITHUB_SEGMENT_RE = /^[A-Za-z0-9_.-]+$/;

/**
 * Strictly validates that the input is a public GitHub HTTPS repository URL.
 */
export function validateGitHubUrl(rawUrl: unknown): ValidatedGitHubUrl {
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0) {
    throw new AppError(
      'INVALID_URL',
      400,
      'A public GitHub repository URL is required.',
    );
  }

  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new AppError(
      'INVALID_URL',
      400,
      'Invalid URL format. Expected https://github.com/<owner>/<repo>.',
    );
  }

  if (parsed.protocol !== 'https:') {
    throw new AppError(
      'INVALID_URL',
      400,
      'Only HTTPS GitHub repository URLs are allowed.',
    );
  }

  if (parsed.username || parsed.password) {
    throw new AppError(
      'INVALID_URL',
      400,
      'Repository URLs must not contain credentials.',
    );
  }

  if (parsed.hostname.toLowerCase() !== 'github.com' || parsed.port !== '') {
    throw new AppError(
      'INVALID_URL',
      400,
      'Only public github.com repositories are supported.',
    );
  }

  if (parsed.search || parsed.hash) {
    throw new AppError(
      'INVALID_URL',
      400,
      'Repository URL must not include query parameters or fragments.',
    );
  }

  const normalizedPath = parsed.pathname.replace(/\/+$/, '');
  const segments = normalizedPath.split('/').filter(Boolean);

  if (segments.length !== 2) {
    throw new AppError(
      'INVALID_URL',
      400,
      'Expected repository URL in the form https://github.com/<owner>/<repo>.',
    );
  }

  const owner = segments[0];
  let repo = segments[1];
  if (repo.endsWith('.git')) {
    repo = repo.slice(0, -4);
  }

  if (
    !owner ||
    !repo ||
    owner === '.' ||
    owner === '..' ||
    repo === '.' ||
    repo === '..' ||
    !GITHUB_SEGMENT_RE.test(owner) ||
    !GITHUB_SEGMENT_RE.test(repo)
  ) {
    throw new AppError(
      'INVALID_URL',
      400,
      'Invalid GitHub owner or repository name.',
    );
  }

  return {
    owner,
    repo,
    cloneUrl: `https://github.com/${owner}/${repo}.git`,
    displayUrl: `https://github.com/${owner}/${repo}`,
  };
}
