import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { createApp } from '../server/src/index.js';
import { AnalysisDatabase } from '../server/src/services/database.js';
import { FetchedRepoBundle, GitHubService } from '../server/src/services/github.js';
import {
  buildGitHubBlobPermalink,
  validateCommitSha,
} from '../server/src/lib/validation.js';
import { HttpError } from '../server/src/lib/httpError.js';
import { AnalysisResponse, CommitInfo } from '../server/src/types.js';
import { loadConfig } from '../server/src/config.js';

const SHA_A = '1111111111111111111111111111111111111111';
const SHA_B = '2222222222222222222222222222222222222222';
const SHA_MISSING = 'deadbeefdeadbeefdeadbeefdeadbeefdeadbeef';

function makeCommit(sha: string, message: string, date: string): CommitInfo {
  return {
    sha,
    shortSha: sha.slice(0, 7),
    branch: 'main',
    message,
    author: 'octocat',
    committedAt: date,
    htmlUrl: `https://github.com/acme/sample/commit/${sha}`,
  };
}

class FakeVersionedGitHubService extends GitHubService {
  currentHeadSha = SHA_A;

  private readonly commits: Record<string, { info: CommitInfo; files: Record<string, string> }> = {
    [SHA_A]: {
      info: makeCommit(SHA_A, 'Initial commit with legacy.js and bug in app.js', '2026-01-01T10:00:00Z'),
      files: {
        'README.md': '# Sample v1\n',
        'package.json': JSON.stringify({ name: 'sample', dependencies: { express: '^5.1.0' } }),
        'src/app.js': "import './legacy.js';\ntry { work(); } catch {}\n",
        'src/legacy.js': 'export const legacyValue = 1;\n',
        'src/oldName.js': 'export function helper() { return "old"; }\n',
      },
    },
    [SHA_B]: {
      info: makeCommit(SHA_B, 'Fix catch block, delete legacy.js, rename oldName.js', '2026-01-02T10:00:00Z'),
      files: {
        'README.md': '# Sample v2\n',
        'package.json': JSON.stringify({ name: 'sample', dependencies: { express: '^5.1.0', zod: '^3.24.0' } }),
        'src/app.js': "import './newName.js';\ntry { work(); } catch (err) { console.error(err); }\n",
        'src/newName.js': 'export function helper() { return "renamed"; }\n',
      },
    },
  };

  constructor() {
    super(loadConfig());
  }

  override async resolveCommit(_owner: string, _repo: string, ref: string): Promise<CommitInfo> {
    const targetSha = ref === 'main' ? this.currentHeadSha : ref.toLowerCase();
    const record = this.commits[targetSha];
    if (!record) {
      throw new HttpError(404, `Commit "${ref}" not found`, 'COMMIT_NOT_FOUND');
    }
    return record.info;
  }

  override async fetchRawFile(
    _owner: string,
    _repo: string,
    ref: string,
    filePath: string,
  ): Promise<{ content: string; truncated: boolean } | null> {
    const targetSha = ref === 'main' ? this.currentHeadSha : ref.toLowerCase();
    const record = this.commits[targetSha];
    if (!record) return null;
    const content = record.files[filePath];
    if (content === undefined) return null;
    return { content, truncated: false };
  }

  override async fetchRepositoryBundle(
    owner: string,
    repo: string,
    _maxFilesToScan = 24,
    options?: { commitSha?: string; branch?: string },
  ): Promise<FetchedRepoBundle> {
    const targetSha = options?.commitSha ? options.commitSha.toLowerCase() : this.currentHeadSha;
    const record = this.commits[targetSha];
    if (!record) {
      throw new HttpError(404, `Commit "${options?.commitSha}" not found`, 'COMMIT_NOT_FOUND');
    }
    const entries = Object.entries(record.files).map(([filePath, content]) => ({
      path: filePath,
      size: Buffer.byteLength(content, 'utf8'),
      category: (filePath.endsWith('.md')
        ? 'docs'
        : filePath.endsWith('.json')
          ? 'config'
          : 'source') as 'docs' | 'config' | 'source',
      extension: filePath.split('.').pop() || '',
    }));
    return {
      metadata: {
        name: repo,
        fullName: `${owner}/${repo}`,
        owner,
        description: 'Versioned test repo',
        htmlUrl: `https://github.com/${owner}/${repo}`,
        homepage: '',
        language: 'JavaScript',
        stars: 12,
        forks: 3,
        watchers: 12,
        openIssues: 0,
        sizeKb: 25,
        defaultBranch: options?.branch || 'main',
        topics: [],
        license: 'MIT',
        isFork: false,
        isArchived: false,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-02T00:00:00Z',
        pushedAt: record.info.committedAt,
      },
      commit: record.info,
      latestCommitSha: this.currentHeadSha,
      allEntries: entries,
      filteredOutCount: 0,
      treeTruncated: false,
      fileContents: { ...record.files },
      sampledSourceFiles: Object.keys(record.files).filter((p) => p.endsWith('.js')),
      rateLimit: { limit: 5000, remaining: 4990, resetAt: null, authenticated: true },
    };
  }
}

async function req(server: http.Server, method: string, path: string, body?: unknown) {
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Invalid address');
  const res = await fetch(`http://127.0.0.1:${addr.port}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const json = (await res.json()) as Record<string, unknown>;
  return { status: res.status, json };
}

async function withVersionedApp(
  fn: (ctx: {
    server: http.Server;
    gh: FakeVersionedGitHubService;
    db: AnalysisDatabase;
  }) => Promise<void>,
) {
  const db = new AnalysisDatabase(':memory:');
  const gh = new FakeVersionedGitHubService();
  const app = createApp({ database: db, githubService: gh });
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((r) => server.once('listening', r));
  try {
    await fn({ server, gh, db });
  } finally {
    await new Promise<void>((r) => server.close(() => r()));
    db.close();
  }
}

describe('commit SHA validation and permalinks', () => {
  it('validates 7-40 char hex SHAs and rejects malformed ones', () => {
    assert.equal(validateCommitSha('ABCDEF1'), 'abcdef1');
    assert.equal(validateCommitSha(SHA_A), SHA_A);
    assert.throws(() => validateCommitSha('not-a-sha'), /hexadecimal/);
    assert.throws(() => validateCommitSha('../../etc'), /hexadecimal/);
    assert.throws(() => validateCommitSha('abc123'), /hexadecimal/);
  });

  it('builds reproducible GitHub blob permalinks pinned to commit SHA', () => {
    assert.equal(
      buildGitHubBlobPermalink('acme', 'sample', SHA_A, 'src/app.js', 2),
      `https://github.com/acme/sample/blob/${SHA_A}/src/app.js#L2`,
    );
    assert.equal(buildGitHubBlobPermalink('acme', 'sample', null, 'src/app.js', 2), null);
  });
});

describe('multi-commit analysis versioning', () => {
  it('tracks commit SHAs, detects HEAD changes, preserves deleted/modified snapshots, and keeps history immutable', async () => {
    await withVersionedApp(async ({ server, gh }) => {
      // 1. Analyze Commit A
      const r1 = await req(server, 'POST', '/api/analyze', {
        url: 'acme/sample',
        includeAI: false,
      });
      assert.equal(r1.status, 200);
      const a = r1.json as unknown as AnalysisResponse;
      assert.ok(a.analysisId);
      assert.equal(a.commit?.sha, SHA_A);
      assert.equal(a.isOutdated, false);
      assert.equal(a.bugFindings[0]?.commitSha, SHA_A);
      assert.equal(
        a.bugFindings[0]?.permalink,
        `https://github.com/acme/sample/blob/${SHA_A}/src/app.js#L2`,
      );

      // 2. Advance repo HEAD to Commit B (src/app.js modified, src/legacy.js deleted, oldName.js renamed -> newName.js)
      gh.currentHeadSha = SHA_B;

      // 3. Change detection flags Commit A analysis as outdated
      const statusCheck = await req(server, 'GET', `/api/analyses/${a.analysisId}/status`);
      assert.equal(statusCheck.status, 200);
      assert.equal(statusCheck.json.isOutdated, true);
      assert.equal(statusCheck.json.analyzedSha, SHA_A);
      assert.equal(statusCheck.json.latestSha, SHA_B);

      // 4. Reproducible file access: deleted file src/legacy.js STILL readable from Commit A snapshot!
      const deletedSnap = await req(server, 'POST', '/api/file/explain', {
        url: 'acme/sample',
        path: 'src/legacy.js',
        analysisId: a.analysisId,
        includeAI: false,
      });
      assert.equal(deletedSnap.status, 200);
      assert.equal(deletedSnap.json.source, 'snapshot');
      assert.equal(deletedSnap.json.commitSha, SHA_A);
      assert.equal(deletedSnap.json.content, 'export const legacyValue = 1;\n');

      // 5. Modified file src/app.js still returns Commit A content when accessed via analysisId A
      const modSnap = await req(server, 'POST', '/api/file/explain', {
        url: 'acme/sample',
        path: 'src/app.js',
        analysisId: a.analysisId,
        includeAI: false,
      });
      assert.equal(modSnap.status, 200);
      assert.ok(String(modSnap.json.content).includes('catch {}'));

      // 6. File introduced in Commit B (src/newName.js) returns 404 when queried against Commit A
      const futureFile = await req(server, 'POST', '/api/file/explain', {
        url: 'acme/sample',
        path: 'src/newName.js',
        analysisId: a.analysisId,
        includeAI: false,
      });
      assert.equal(futureFile.status, 404);
      assert.equal(futureFile.json.code, 'FILE_NOT_FOUND_AT_COMMIT');

      // 7. Run fresh analysis on Commit B -> new unique ID, Commit A preserved untouched!
      const r2 = await req(server, 'POST', '/api/analyze', {
        url: 'acme/sample',
        includeAI: false,
      });
      assert.equal(r2.status, 200);
      const b = r2.json as unknown as AnalysisResponse;
      assert.notEqual(b.analysisId, a.analysisId);
      assert.equal(b.commit?.sha, SHA_B);
      assert.equal(b.isOutdated, false);

      // 8. History lists both analyses, distinguishing historical/outdated vs latest
      const hist = await req(server, 'GET', '/api/analyses?repo=acme/sample');
      assert.equal(hist.status, 200);
      const items = hist.json.items as Array<Record<string, unknown>>;
      assert.equal(items.length, 2);
      const itemA = items.find((i) => i.id === a.analysisId);
      const itemB = items.find((i) => i.id === b.analysisId);
      assert.equal(itemA?.commitSha, SHA_A);
      assert.equal(itemA?.isOutdated, true);
      assert.equal(itemB?.commitSha, SHA_B);
      assert.equal(itemB?.isOutdated, false);

      // 9. References endpoint returns exact commit-pinned references for Commit A
      const refs = await req(server, 'GET', `/api/analyses/${a.analysisId}/references`);
      assert.equal(refs.status, 200);
      assert.equal(refs.json.commitSha, SHA_A);
      assert.ok((refs.json.references as Array<unknown>).length >= 1);
    });
  });

  it('supports backward-compatible legacy analysis records without commit SHA', async () => {
    await withVersionedApp(async ({ server, db }) => {
      const legacyId = crypto.randomUUID();
      const legacyRecord: AnalysisResponse = {
        analysisId: legacyId,
        commit: null,
        latestCommitSha: null,
        isOutdated: false,
        isHistorical: false,
        isLegacy: true,
        metadata: {
          name: 'legacy-repo',
          fullName: 'acme/legacy-repo',
          owner: 'acme',
          description: 'Pre-versioning record',
          htmlUrl: 'https://github.com/acme/legacy-repo',
          homepage: '',
          language: 'JavaScript',
          stars: 1,
          forks: 0,
          watchers: 1,
          openIssues: 0,
          sizeKb: 10,
          defaultBranch: 'main',
          topics: [],
          license: 'MIT',
          isFork: false,
          isArchived: false,
          createdAt: '2025-01-01T00:00:00Z',
          updatedAt: '2025-01-01T00:00:00Z',
          pushedAt: '2025-01-01T00:00:00Z',
        },
        stats: {
          totalFilesInTree: 1,
          analyzedTreeFiles: 1,
          filteredOutFiles: 0,
          sampledSourceFiles: 0,
          treeTruncated: false,
          sourceFiles: 1,
          testFiles: 0,
          configFiles: 0,
          docsFiles: 0,
          healthScore: 50,
          healthChecks: [],
        },
        languages: [],
        fileTree: [],
        sampleFiles: [],
        architecture: { nodes: [], edges: [], entryPoints: [], layers: [], mermaid: 'graph LR', scannedFiles: 0 },
        dependencies: { manifests: [], items: [] },
        bugFindings: [],
        securityFindings: [],
        securityScore: 100,
        aiInsights: null,
        aiStatus: { configured: false, provider: null, model: null },
        rateLimit: { limit: 60, remaining: 59, resetAt: null, authenticated: false },
        analyzedAt: '2025-06-01T00:00:00Z',
        cached: false,
        repoContextSummary: '',
      };
      db.saveAnalysis(legacyRecord, {}, [], { isLegacy: true });

      const fetched = await req(server, 'GET', `/api/analyses/${legacyId}`);
      assert.equal(fetched.status, 200);
      assert.equal(fetched.json.isLegacy, true);
      assert.equal(fetched.json.commit, null);
    });
  });

  it('rejects invalid commit SHAs, missing commits, and unknown analysis IDs cleanly', async () => {
    await withVersionedApp(async ({ server }) => {
      const badSha = await req(server, 'POST', '/api/analyze', {
        url: 'acme/sample',
        commitSha: 'not-hex!!',
      });
      assert.equal(badSha.status, 400);

      const missingCommit = await req(server, 'POST', '/api/analyze', {
        url: 'acme/sample',
        commitSha: SHA_MISSING,
      });
      assert.equal(missingCommit.status, 404);
      assert.equal(missingCommit.json.code, 'COMMIT_NOT_FOUND');

      const badUuid = await req(server, 'GET', '/api/analyses/not-a-uuid');
      assert.equal(badUuid.status, 400);

      const missingId = await req(server, 'GET', `/api/analyses/${crypto.randomUUID()}`);
      assert.equal(missingId.status, 404);
      assert.equal(missingId.json.code, 'ANALYSIS_NOT_FOUND');
    });
  });
});
