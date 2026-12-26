import { z } from 'zod';
import { HttpError } from './httpError.js';

const SEGMENT_RE = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,99})$/;
const COMMIT_SHA_RE = /^[0-9a-fA-F]{7,40}$/;

export function validateCommitSha(sha: string): string {
  const trimmed = sha.trim().toLowerCase();
  if (!COMMIT_SHA_RE.test(trimmed)) {
    throw new HttpError(
      400,
      'Invalid Git commit SHA. Expected 7 to 40 hexadecimal characters.',
      'INVALID_COMMIT_SHA',
    );
  }
  return trimmed;
}

export function buildGitHubBlobPermalink(
  owner: string,
  repo: string,
  commitSha: string | null | undefined,
  filePath: string,
  line?: number | null,
): string | null {
  if (!commitSha || !COMMIT_SHA_RE.test(commitSha.trim())) return null;
  const encodedPath = filePath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const anchor = typeof line === 'number' && line > 0 ? `#L${line}` : '';
  return `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/blob/${commitSha.toLowerCase()}/${encodedPath}${anchor}`;
}

export interface ParsedGitHubRepo {
  owner: string;
  repo: string;
  normalizedUrl: string;
}

/**
 * Safely parses a GitHub repository URL or "owner/repo" shorthand.
 * Enforces strict host and segment validation to prevent SSRF.
 */
export function parseGitHubRepoUrl(input: string): ParsedGitHubRepo {
  const raw = input.trim().replace(/\.git$/i, '').replace(/\/+$/, '');
  if (!raw) {
    throw new HttpError(400, 'Please enter a GitHub repository URL or owner/repo.', 'INVALID_URL');
  }

  let owner = '';
  let repo = '';

  const shorthand = raw.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (shorthand) {
    owner = shorthand[1];
    repo = shorthand[2];
  } else {
    let parsed: URL;
    try {
      parsed = new URL(raw.startsWith('http://') || raw.startsWith('https://') ? raw : `https://${raw}`);
    } catch {
      throw new HttpError(
        400,
        'Invalid GitHub URL. Example: https://github.com/fastapi/fastapi or fastapi/fastapi',
        'INVALID_URL',
      );
    }

    const host = parsed.hostname.toLowerCase();
    if (host !== 'github.com' && host !== 'www.github.com') {
      throw new HttpError(400, 'Only public github.com repository URLs are supported.', 'INVALID_HOST');
    }

    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length < 2) {
      throw new HttpError(400, 'GitHub URL must include both owner and repository name.', 'INVALID_URL');
    }
    owner = parts[0];
    repo = parts[1].replace(/\.git$/i, '');
  }

  if (owner === '.' || owner === '..' || repo === '.' || repo === '..') {
    throw new HttpError(400, 'Invalid repository owner or name.', 'INVALID_REPO');
  }

  if (!SEGMENT_RE.test(owner) || !SEGMENT_RE.test(repo)) {
    throw new HttpError(400, 'Repository owner or name contains unsupported characters.', 'INVALID_REPO');
  }

  return {
    owner,
    repo,
    normalizedUrl: `https://github.com/${owner}/${repo}`,
  };
}

export function validateSafeRepoPath(filePath: string): string {
  const cleaned = filePath.trim().replace(/^\/+/, '');
  if (!cleaned || cleaned.length > 500) {
    throw new HttpError(400, 'Invalid file path.', 'INVALID_PATH');
  }
  if (cleaned.includes('..') || cleaned.includes('\0') || cleaned.includes('\\')) {
    throw new HttpError(400, 'File path contains disallowed characters.', 'INVALID_PATH');
  }
  return cleaned;
}

export const analyzeRequestSchema = z.object({
  url: z.string().min(3).max(300),
  maxFilesToScan: z.number().int().min(5).max(40).optional().default(24),
  includeAI: z.boolean().optional().default(true),
  forceRefresh: z.boolean().optional().default(false),
  commitSha: z.string().trim().regex(COMMIT_SHA_RE, 'Commit SHA must be 7-40 hex characters.').optional(),
  branch: z.string().trim().min(1).max(120).optional(),
});

export const explainFileSchema = z.object({
  url: z.string().min(3).max(300),
  path: z.string().min(1).max(500),
  branch: z.string().min(1).max(120).optional(),
  commitSha: z.string().trim().regex(COMMIT_SHA_RE, 'Commit SHA must be 7-40 hex characters.').optional(),
  analysisId: z.string().uuid().optional(),
  includeAI: z.boolean().optional().default(true),
});

export const chatRequestSchema = z.object({
  url: z.string().min(3).max(300),
  analysisId: z.string().uuid().optional(),
  message: z.string().min(1).max(4000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(8000),
      }),
    )
    .max(20)
    .optional()
    .default([]),
});

export const generateDocSchema = z.object({
  url: z.string().min(3).max(300),
  analysisId: z.string().uuid().optional(),
  type: z.enum(['onboarding', 'architecture', 'security', 'overview']),
  useAI: z.boolean().optional().default(true),
});

export const compareRequestSchema = z.object({
  leftUrl: z.string().min(3).max(300),
  rightUrl: z.string().min(3).max(300),
  includeAI: z.boolean().optional().default(true),
});

export const aiReviewSchema = z.object({
  url: z.string().min(3).max(300),
  analysisId: z.string().uuid().optional(),
  scope: z.enum(['bugs', 'security']),
});

export const analysisIdParamSchema = z.object({
  id: z.string().uuid('Invalid analysis ID format.'),
});
