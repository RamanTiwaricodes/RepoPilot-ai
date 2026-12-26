import { ServerConfig } from '../config.js';
import { TTLCache } from '../lib/cache.js';
import { HttpError } from '../lib/httpError.js';
import { CommitInfo, FileEntry, GitHubRateLimit, RepoMetadata } from '../types.js';

const IGNORE_DIR_SEGMENTS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'out',
  '.next',
  '.nuxt',
  'coverage',
  '__pycache__',
  '.pytest_cache',
  '.venv',
  'venv',
  'vendor',
  'target',
  'bin',
  'obj',
  '.idea',
  '.vscode',
  '.cache',
  'Pods',
  'DerivedData',
]);

const IGNORE_FILENAMES = new Set([
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'bun.lockb',
  'poetry.lock',
  'Cargo.lock',
  'Gemfile.lock',
  'composer.lock',
  'go.sum',
]);

const SOURCE_EXTS = new Set([
  'ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'py', 'go', 'rs', 'java', 'kt',
  'swift', 'c', 'cc', 'cpp', 'h', 'hpp', 'cs', 'rb', 'php', 'scala', 'vue',
  'svelte', 'astro', 'sql', 'sh', 'ps1',
]);

const CONFIG_EXTS = new Set(['json', 'yaml', 'yml', 'toml', 'ini', 'cfg', 'env', 'xml']);
const DOCS_EXTS = new Set(['md', 'mdx', 'rst', 'txt', 'adoc']);
const STYLE_EXTS = new Set(['css', 'scss', 'sass', 'less']);
const ASSET_EXTS = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'ico', 'pdf', 'zip', 'tar', 'gz',
  'mp4', 'mp3', 'wav', 'woff', 'woff2', 'ttf', 'eot', 'otf', 'map', 'wasm',
]);

const PRIORITY_MANIFESTS = [
  'package.json',
  'requirements.txt',
  'pyproject.toml',
  'go.mod',
  'Cargo.toml',
  'Gemfile',
  'composer.json',
];

const PRIORITY_DOCS_CONFIG = [
  'README.md',
  'readme.md',
  'Dockerfile',
  'docker-compose.yml',
  'docker-compose.yaml',
  'netlify.toml',
  'vercel.json',
  'tsconfig.json',
  'vite.config.ts',
  'vite.config.js',
  'next.config.js',
  'next.config.mjs',
  'next.config.ts',
];

interface RawGitHubRepo {
  name: string;
  full_name: string;
  owner: { login: string };
  description: string | null;
  html_url: string;
  homepage: string | null;
  language: string | null;
  stargazers_count: number;
  forks_count: number;
  watchers_count: number;
  open_issues_count: number;
  size: number;
  default_branch: string;
  topics?: string[];
  license: { spdx_id?: string; name?: string } | null;
  fork: boolean;
  archived: boolean;
  created_at: string;
  updated_at: string;
  pushed_at: string;
}

interface RawTreeItem {
  path: string;
  type: 'blob' | 'tree' | 'commit';
  size?: number;
}

interface RawGitHubCommit {
  sha: string;
  html_url?: string;
  commit?: {
    message?: string;
    author?: { name?: string; date?: string };
    committer?: { name?: string; date?: string };
  };
  author?: { login?: string } | null;
}

export interface FetchedRepoBundle {
  metadata: RepoMetadata;
  commit: CommitInfo | null;
  latestCommitSha: string | null;
  allEntries: FileEntry[];
  filteredOutCount: number;
  treeTruncated: boolean;
  fileContents: Record<string, string>;
  sampledSourceFiles: string[];
  rateLimit: GitHubRateLimit;
}

export function getExtension(filePath: string): string {
  const base = filePath.split('/').pop() || '';
  const idx = base.lastIndexOf('.');
  if (idx <= 0) return '';
  return base.slice(idx + 1).toLowerCase();
}

export function shouldFilterPath(filePath: string): boolean {
  const parts = filePath.split('/');
  if (parts.some((seg) => IGNORE_DIR_SEGMENTS.has(seg))) return true;
  const base = parts[parts.length - 1] || '';
  if (IGNORE_FILENAMES.has(base)) return true;
  if (base.endsWith('.min.js') || base.endsWith('.min.css')) return true;
  if (base.endsWith('.d.ts') && parts.includes('types')) return false;
  return false;
}

export function categorizeFile(filePath: string): FileEntry['category'] {
  const lower = filePath.toLowerCase();
  const base = lower.split('/').pop() || '';
  const ext = getExtension(filePath);

  if (
    lower.includes('/test/') ||
    lower.includes('/tests/') ||
    lower.includes('/__tests__/') ||
    lower.startsWith('test/') ||
    lower.startsWith('tests/') ||
    /\.(test|spec)\.[a-z0-9]+$/.test(lower) ||
    base.startsWith('test_') ||
    base.endsWith('_test.go') ||
    base.endsWith('_test.py')
  ) {
    return 'test';
  }
  if (SOURCE_EXTS.has(ext)) return 'source';
  if (STYLE_EXTS.has(ext)) return 'style';
  if (DOCS_EXTS.has(ext) || base === 'license' || base === 'readme') return 'docs';
  if (ASSET_EXTS.has(ext)) return 'asset';
  if (
    CONFIG_EXTS.has(ext) ||
    base === 'dockerfile' ||
    base === 'makefile' ||
    base === 'gemfile' ||
    base.startsWith('.env') ||
    base.startsWith('.eslintrc') ||
    base.startsWith('.prettierrc')
  ) {
    return 'config';
  }
  return 'other';
}

export class GitHubService {
  private readonly token: string | undefined;
  private readonly fileCache = new TTLCache<string>(300);
  private lastRateLimit: GitHubRateLimit;

  constructor(config: ServerConfig) {
    this.token = config.githubToken;
    this.lastRateLimit = {
      limit: config.githubToken ? 5000 : 60,
      remaining: null,
      resetAt: null,
      authenticated: Boolean(config.githubToken),
    };
  }

  getRateLimit(): GitHubRateLimit {
    return { ...this.lastRateLimit };
  }

  private captureRateLimit(headers: Headers): void {
    const limit = headers.get('x-ratelimit-limit');
    const remaining = headers.get('x-ratelimit-remaining');
    const reset = headers.get('x-ratelimit-reset');
    if (limit !== null) this.lastRateLimit.limit = Number(limit);
    if (remaining !== null) this.lastRateLimit.remaining = Number(remaining);
    if (reset !== null) {
      const ms = Number(reset) * 1000;
      if (!Number.isNaN(ms)) this.lastRateLimit.resetAt = new Date(ms).toISOString();
    }
  }

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'RepoPilot-AI/2.0',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    if (this.token) {
      headers.Authorization = `Bearer ${this.token}`;
    }
    return headers;
  }

  private async requestJson<T>(apiPath: string): Promise<T> {
    const url = `https://api.github.com${apiPath}`;
    let res: Response;
    try {
      res = await fetch(url, {
        headers: this.buildHeaders(),
        signal: AbortSignal.timeout(12000),
      });
    } catch (err) {
      const msg = err instanceof Error && err.name === 'TimeoutError'
        ? 'GitHub API request timed out. Please try again.'
        : 'Unable to reach GitHub API. Check your network connection.';
      throw new HttpError(502, msg, 'GITHUB_NETWORK_ERROR');
    }

    this.captureRateLimit(res.headers);

    if (res.status === 404) {
      throw new HttpError(
        404,
        'Repository not found or is private. RepoPilot AI analyzes public GitHub repositories.',
        'GITHUB_NOT_FOUND',
      );
    }

    if (res.status === 409) {
      throw new HttpError(409, 'Repository is empty or has no commits yet.', 'GITHUB_EMPTY_REPO');
    }

    if (res.status === 422) {
      throw new HttpError(404, 'Requested Git commit or reference could not be found.', 'COMMIT_NOT_FOUND');
    }

    if (res.status === 403 || res.status === 429) {
      const remaining = res.headers.get('x-ratelimit-remaining');
      const reset = this.lastRateLimit.resetAt;
      if (remaining === '0' || res.status === 429) {
        const resetLabel = reset ? ` Resets at ${new Date(reset).toLocaleTimeString()}.` : '';
        const authHint = this.token
          ? ''
          : ' Add a server-side GITHUB_TOKEN in .env to increase the limit from 60 to 5,000 requests/hour.';
        throw new HttpError(
          429,
          `GitHub API rate limit reached.${resetLabel}${authHint}`,
          'GITHUB_RATE_LIMIT',
          { rateLimit: this.getRateLimit() },
        );
      }
      throw new HttpError(403, 'GitHub API denied access to this resource.', 'GITHUB_FORBIDDEN');
    }

    if (!res.ok) {
      throw new HttpError(
        502,
        `GitHub API returned status ${res.status}.`,
        'GITHUB_API_ERROR',
      );
    }

    return (await res.json()) as T;
  }

  async resolveCommit(
    owner: string,
    repo: string,
    ref: string,
    branchLabel: string,
  ): Promise<CommitInfo> {
    const raw = await this.requestJson<RawGitHubCommit>(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits/${encodeURIComponent(ref)}`,
    );
    const sha = raw.sha.toLowerCase();
    const messageLine = (raw.commit?.message ?? '').split(/\r?\n/)[0]?.trim() ?? '';
    return {
      sha,
      shortSha: sha.slice(0, 7),
      branch: branchLabel,
      message: messageLine.slice(0, 200),
      author: raw.author?.login || raw.commit?.author?.name || 'unknown',
      committedAt:
        raw.commit?.author?.date ||
        raw.commit?.committer?.date ||
        new Date().toISOString(),
      htmlUrl: raw.html_url || `https://github.com/${owner}/${repo}/commit/${sha}`,
    };
  }

  async fetchRawFile(
    owner: string,
    repo: string,
    branch: string,
    filePath: string,
    maxChars = 40000,
  ): Promise<{ content: string; truncated: boolean } | null> {
    const cacheKey = `${owner}/${repo}@${branch}:${filePath}`;
    const cached = this.fileCache.get(cacheKey);
    if (cached !== undefined) {
      return {
        content: cached.slice(0, maxChars),
        truncated: cached.length > maxChars,
      };
    }

    const encodedPath = filePath
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/');
    const url = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(branch)}/${encodedPath}`;

    try {
      const res = await fetch(url, {
        headers: this.token ? { Authorization: `Bearer ${this.token}` } : undefined,
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) return null;
      const text = await res.text();
      // Skip binary-like files
      if (text.includes('\0')) return null;
      this.fileCache.set(cacheKey, text.slice(0, 120000), 10 * 60 * 1000);
      return {
        content: text.slice(0, maxChars),
        truncated: text.length > maxChars,
      };
    } catch {
      return null;
    }
  }

  private selectFilesToSample(entries: FileEntry[], maxFilesToScan: number): {
    manifests: string[];
    docsAndConfig: string[];
    sources: string[];
  } {
    const manifests: string[] = [];
    for (const name of PRIORITY_MANIFESTS) {
      // Root manifest first
      const rootHit = entries.find((e) => e.path.toLowerCase() === name.toLowerCase());
      if (rootHit && !manifests.includes(rootHit.path)) manifests.push(rootHit.path);
      // Up to 1 nested manifest per type for monorepos
      const nestedHit = entries.find(
        (e) =>
          e.path.toLowerCase().endsWith(`/${name.toLowerCase()}`) &&
          e.path.split('/').length <= 3 &&
          !manifests.includes(e.path),
      );
      if (nestedHit && manifests.length < 8) manifests.push(nestedHit.path);
    }

    const docsAndConfig: string[] = [];
    for (const name of PRIORITY_DOCS_CONFIG) {
      const hit = entries.find((e) => e.path.toLowerCase() === name.toLowerCase());
      if (hit && !docsAndConfig.includes(hit.path) && !manifests.includes(hit.path)) {
        docsAndConfig.push(hit.path);
      }
    }

    // Score source files so we pick high-signal entry/core files over locales/fixtures/huge generated files
    const sourceCandidates = entries
      .filter((e) => e.category === 'source' && e.size > 0 && e.size < 180_000)
      .filter((e) => !/(locale|i18n|fixture|mock|snapshot|generated|migration|example)/i.test(e.path))
      .map((e) => {
        const lower = e.path.toLowerCase();
        const depth = e.path.split('/').length;
        let score = 0;
        if (/^(src|app|lib|server|api|core|packages\/[^/]+\/src)\//.test(lower)) score += 30;
        if (/(^|\/)(index|main|app|server|cli|routes|router|api|config|auth|db|database|client|core|settings|urls|views|models)\.[a-z0-9]+$/.test(lower)) {
          score += 28;
        }
        if (depth <= 2) score += 15;
        else if (depth === 3) score += 8;
        else if (depth >= 6) score -= 10;
        if (lower.endsWith('.d.ts')) score -= 25;
        if (e.size >= 400 && e.size <= 30_000) score += 10;
        return { path: e.path, score };
      })
      .sort((a, b) => b.score - a.score);

    // Ensure diversity across top directories
    const picked: string[] = [];
    const dirCounts = new Map<string, number>();
    for (const cand of sourceCandidates) {
      if (picked.length >= maxFilesToScan) break;
      const topDir = cand.path.includes('/') ? cand.path.split('/').slice(0, 2).join('/') : '__root__';
      const current = dirCounts.get(topDir) ?? 0;
      if (current >= 4 && sourceCandidates.length > maxFilesToScan * 2) continue;
      picked.push(cand.path);
      dirCounts.set(topDir, current + 1);
    }

    // Backfill if diversity cap left room
    if (picked.length < maxFilesToScan) {
      for (const cand of sourceCandidates) {
        if (picked.length >= maxFilesToScan) break;
        if (!picked.includes(cand.path)) picked.push(cand.path);
      }
    }

    return {
      manifests: manifests.slice(0, 6),
      docsAndConfig: docsAndConfig.slice(0, 6),
      sources: picked,
    };
  }

  async fetchRepositoryBundle(
    owner: string,
    repo: string,
    maxFilesToScan = 24,
    options?: { commitSha?: string; branch?: string },
  ): Promise<FetchedRepoBundle> {
    const rawRepo = await this.requestJson<RawGitHubRepo>(`/repos/${owner}/${repo}`);
    const branch = options?.branch || rawRepo.default_branch || 'main';

    // Capture exact immutable commit SHA for reproducible snapshots
    let commit: CommitInfo | null = null;
    let latestCommitSha: string | null = null;

    if (options?.commitSha) {
      try {
        commit = await this.resolveCommit(owner, repo, options.commitSha, branch);
      } catch (err) {
        if (err instanceof HttpError && (err.status === 404 || err.status === 422)) {
          throw new HttpError(
            404,
            `Commit "${options.commitSha}" was not found in ${owner}/${repo}.`,
            'COMMIT_NOT_FOUND',
          );
        }
        throw err;
      }
      try {
        const head = await this.resolveCommit(owner, repo, branch, branch);
        latestCommitSha = head.sha;
      } catch {
        latestCommitSha = null;
      }
    } else {
      try {
        commit = await this.resolveCommit(owner, repo, branch, branch);
        latestCommitSha = commit.sha;
      } catch (err) {
        // Gracefully handle empty repositories or missing Git commit metadata
        if (err instanceof HttpError && (err.code === 'GITHUB_EMPTY_REPO' || err.status === 409)) {
          commit = null;
          latestCommitSha = null;
        } else if (err instanceof HttpError && err.code === 'GITHUB_RATE_LIMIT') {
          throw err;
        } else {
          commit = null;
          latestCommitSha = null;
        }
      }
    }

    const treeRef = commit?.sha || branch;
    let rawTree: RawTreeItem[] = [];
    let treeTruncated = false;
    try {
      const treeRes = await this.requestJson<{ tree?: RawTreeItem[]; truncated?: boolean }>(
        `/repos/${owner}/${repo}/git/trees/${encodeURIComponent(treeRef)}?recursive=1`,
      );
      rawTree = (treeRes.tree ?? []).filter((item) => item.type === 'blob');
      treeTruncated = Boolean(treeRes.truncated);
    } catch {
      // Fallback to contents endpoint pinned to treeRef if tree endpoint fails
      try {
        const contents = await this.requestJson<Array<{ path: string; type: string; size?: number }>>(
          `/repos/${owner}/${repo}/contents?ref=${encodeURIComponent(treeRef)}`,
        );
        rawTree = contents
          .filter((item) => item.type === 'file')
          .map((item) => ({ path: item.path, type: 'blob', size: item.size }));
      } catch {
        rawTree = [];
      }
    }

    let filteredOutCount = 0;
    const allEntries: FileEntry[] = [];
    for (const item of rawTree) {
      if (shouldFilterPath(item.path)) {
        filteredOutCount += 1;
        continue;
      }
      allEntries.push({
        path: item.path,
        size: item.size ?? 0,
        category: categorizeFile(item.path),
        extension: getExtension(item.path),
      });
    }

    const selection = this.selectFilesToSample(allEntries, maxFilesToScan);
    const toFetch = Array.from(
      new Set([...selection.manifests, ...selection.docsAndConfig, ...selection.sources]),
    );

    const fileContents: Record<string, string> = {};
    // Controlled concurrency batches of 6, pinned to exact commit SHA when available
    const batchSize = 6;
    for (let i = 0; i < toFetch.length; i += batchSize) {
      const slice = toFetch.slice(i, i + batchSize);
      const results = await Promise.all(
        slice.map(async (filePath) => {
          const isDocOrManifest =
            selection.manifests.includes(filePath) || selection.docsAndConfig.includes(filePath);
          const fetched = await this.fetchRawFile(
            owner,
            repo,
            treeRef,
            filePath,
            isDocOrManifest ? 28000 : 18000,
          );
          return { filePath, content: fetched?.content ?? null };
        }),
      );
      for (const r of results) {
        if (r.content !== null) {
          fileContents[r.filePath] = r.content;
        }
      }
    }

    const metadata: RepoMetadata = {
      name: rawRepo.name,
      fullName: rawRepo.full_name,
      owner: rawRepo.owner.login,
      description: rawRepo.description ?? '',
      htmlUrl: rawRepo.html_url,
      homepage: rawRepo.homepage ?? '',
      language: rawRepo.language ?? 'Unknown',
      stars: rawRepo.stargazers_count ?? 0,
      forks: rawRepo.forks_count ?? 0,
      watchers: rawRepo.watchers_count ?? 0,
      openIssues: rawRepo.open_issues_count ?? 0,
      sizeKb: rawRepo.size ?? 0,
      defaultBranch: branch,
      topics: rawRepo.topics ?? [],
      license: rawRepo.license?.spdx_id || rawRepo.license?.name || '',
      isFork: Boolean(rawRepo.fork),
      isArchived: Boolean(rawRepo.archived),
      createdAt: rawRepo.created_at,
      updatedAt: rawRepo.updated_at,
      pushedAt: rawRepo.pushed_at,
    };

    return {
      metadata,
      commit,
      latestCommitSha,
      allEntries,
      filteredOutCount,
      treeTruncated,
      fileContents,
      sampledSourceFiles: selection.sources.filter((p) => fileContents[p] !== undefined),
      rateLimit: this.getRateLimit(),
    };
  }
}
